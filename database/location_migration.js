/**
 * Safe Additive Location Migration for HIMS (Location 1 = REAL, Location 2 = DUMMY)
 * - Adds location_id columns across clinical, administrative, pharmacy, and billing tables.
 * - Conservatively migrates legacy rows using verifiable provenance (source_type / excel_meta / parent links).
 * - Leaves truly unattributable legacy rows (e.g., anonymous walk-in counter sales) with NULL rather than guessing.
 */

async function ensureLocationSchemaAndBackfill(db) {
    if (!db) throw new Error('Database instance required for location migration');

    const safeAddColumn = async (table, colDef) => {
        const colName = colDef.trim().split(/\s+/)[0];
        try {
            const cols = await db.all(`PRAGMA table_info(${table})`);
            if (!Array.isArray(cols) || cols.length === 0) return false;
            const exists = cols.some(c => String(c.name).toLowerCase() === colName.toLowerCase());
            if (!exists) {
                await db.run(`ALTER TABLE ${table} ADD COLUMN ${colDef}`);
            }
            return true;
        } catch (e) {
            if (!String(e.message || '').toLowerCase().includes('duplicate column')) {
                console.warn(`Location migration column skipped (${table}.${colName}):`, e.message);
            }
            return false;
        }
    };

    const safeRun = async (sql, params = []) => {
        try {
            await db.run(sql, params);
        } catch (e) {
            console.warn(`Location migration statement skipped (${sql.slice(0, 65)}...):`, e.message);
        }
    };

    // 1. Add location_id (and session user_loc) cleanly across existing tables
    const tablesNeedingLocationId = [
        'users',
        'user_login_sessions',
        'patients',
        'opd_visits',
        'opd_tokens',
        'opd_patient_services',
        'opd_scheduled_tasks',
        'opd_death_registrations',
        'opd_bulk_jobs',
        'opd_bulk_queue_items',
        'ipd_admissions',
        'ipd_transfer_history',
        'ipd_patient_services',
        'ipd_scheduled_tasks',
        'ipd_discharges',
        'ipd_discharge_advices',
        'ipd_discharge_summaries',
        'ipd_discharge_cancellations',
        'ipd_bulk_jobs',
        'ipd_bulk_queue_items',
        'doctor_consultations',
        'doctor_follow_ups',
        'doctor_prescriptions',
        'doctor_progress_notes',
        'doctor_test_orders',
        'doctor_test_order_items',
        'doctor_admission_advices',
        'doctor_audit_logs',
        'investigation_bills',
        'radiology_reports',
        'ris_reports',
        'ot_registrations',
        'nursing_assessments',
        'nursing_vital_signs',
        'nursing_care_plans',
        'nursing_tasks',
        'nursing_medicine_requests',
        'nursing_doctor_review_requests',
        'nursing_shift_handovers',
        'pharmacy_sales',
        'pharmacy_payments',
        'pharmacy_sales_returns',
        'pharmacy_prescriptions',
        'billing_procedure_receipts',
        'billing_investigation_receipts',
        'billing_final_bills',
        'billing_final_bill_payments',
        'billing_patient_advances',
        'billing_final_bill_advance_adjustments',
        'billing_final_bill_refunds',
        'billing_audit_logs',
        'emr_icd_diagnosis',
        'emr_icmp_codes',
        'emr_mlc_entries',
        'emr_register_receiving',
        'emr_audit_logs'
    ];

    for (const tbl of tablesNeedingLocationId) {
        await safeAddColumn(tbl, 'location_id INTEGER');
    }
    await safeAddColumn('user_login_sessions', 'user_loc TEXT');
    await safeAddColumn('user_login_sessions', 'active_location_id INTEGER');
    await safeAddColumn('user_login_sessions', 'active_location_scope TEXT');
    await safeAddColumn('billing_investigation_refunds', 'location_id INTEGER');
    await safeAddColumn('billing_procedure_refunds', 'location_id INTEGER');
    await safeAddColumn('user_login_sessions', 'active_location_id INTEGER');
    await safeAddColumn('billing_investigation_refunds', 'location_id INTEGER');
    await safeAddColumn('billing_procedure_refunds', 'location_id INTEGER');

    // 2. Deterministic Provenance Backfill (only sets location_id WHERE location_id IS NULL)

    // A. Users (preserve descriptive legacy user_loc room strings without overwriting)
    await safeRun(`UPDATE users SET location_id = 1 WHERE location_id IS NULL AND LOWER(TRIM(COALESCE(user_loc,''))) = 'location 1'`);
    await safeRun(`UPDATE users SET location_id = 2 WHERE location_id IS NULL AND LOWER(TRIM(COALESCE(user_loc,''))) = 'location 2'`);

    // B. Primary Encounters (source_type already cleanly separates MANUAL vs EXCEL_BULK)
    await safeRun(`UPDATE opd_visits SET location_id = 2 WHERE location_id IS NULL AND UPPER(COALESCE(source_type,'')) = 'EXCEL_BULK'`);
    await safeRun(`UPDATE opd_visits SET location_id = 1 WHERE location_id IS NULL AND UPPER(COALESCE(source_type,'')) = 'MANUAL'`);

    await safeRun(`UPDATE ipd_admissions SET location_id = 2 WHERE location_id IS NULL AND UPPER(COALESCE(source_type,'')) = 'EXCEL_BULK'`);
    await safeRun(`UPDATE ipd_admissions SET location_id = 1 WHERE location_id IS NULL AND UPPER(COALESCE(source_type,'')) = 'MANUAL'`);

    // Bulk simulation job tables inherently belong to Location 2
    await safeRun(`UPDATE opd_bulk_jobs SET location_id = 2 WHERE location_id IS NULL`);
    await safeRun(`UPDATE opd_bulk_queue_items SET location_id = 2 WHERE location_id IS NULL`);
    await safeRun(`UPDATE ipd_bulk_jobs SET location_id = 2 WHERE location_id IS NULL`);
    await safeRun(`UPDATE ipd_bulk_queue_items SET location_id = 2 WHERE location_id IS NULL`);

    // C. Master Patients (UHIDs imported from excel_patients simulation vs manual real registrations)
    await safeRun(`
        UPDATE patients SET location_id = 1
        WHERE location_id IS NULL
          AND source_excel_sno IS NULL
          AND import_batch_id IS NULL
          AND uhid NOT LIKE 'UHID-TEST-%'
          AND NOT EXISTS (SELECT 1 FROM opd_visits v WHERE v.uhid = patients.uhid AND v.source_type = 'EXCEL_BULK'
                          AND NOT EXISTS (SELECT 1 FROM opd_visits v2 WHERE v2.uhid = patients.uhid AND v2.source_type = 'MANUAL'))
    `);
    await safeRun(`
        UPDATE patients SET location_id = 2
        WHERE location_id IS NULL
          AND (source_excel_sno IS NOT NULL OR import_batch_id IS NOT NULL OR uhid LIKE 'UHID-TEST-%')
    `);

    // D. Child encounter & clinical tables inherit strictly from parent IPD -> OPD -> Patient
    await safeRun(`
        UPDATE opd_tokens SET location_id = COALESCE(
            (SELECT v.location_id FROM opd_visits v WHERE v.opd_number = opd_tokens.opd_number LIMIT 1),
            (SELECT p.location_id FROM patients p WHERE p.uhid = opd_tokens.uhid LIMIT 1)
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE opd_patient_services SET location_id = COALESCE(
            (SELECT v.location_id FROM opd_visits v WHERE v.opd_number = opd_patient_services.opd_number LIMIT 1),
            (SELECT p.location_id FROM patients p WHERE p.uhid = opd_patient_services.uhid LIMIT 1)
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE opd_scheduled_tasks SET location_id = COALESCE(
            (SELECT v.location_id FROM opd_visits v WHERE v.opd_number = opd_scheduled_tasks.opd_number LIMIT 1),
            2
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE opd_death_registrations SET location_id = (
            SELECT p.location_id FROM patients p WHERE p.uhid = opd_death_registrations.uhid LIMIT 1
        ) WHERE location_id IS NULL
    `);

    for (const ipdChild of [
        'ipd_transfer_history',
        'ipd_patient_services',
        'ipd_scheduled_tasks',
        'ipd_discharges',
        'ipd_discharge_advices',
        'ipd_discharge_summaries',
        'ipd_discharge_cancellations'
    ]) {
        await safeRun(`
            UPDATE ${ipdChild} SET location_id = (
                SELECT a.location_id FROM ipd_admissions a WHERE a.ipd_number = ${ipdChild}.ipd_number LIMIT 1
            ) WHERE location_id IS NULL
        `);
    }

    // E. Doctor Desk tables (IPD -> OPD -> Patient)
    for (const docTbl of ['doctor_consultations', 'doctor_follow_ups', 'doctor_prescriptions', 'doctor_test_orders']) {
        await safeRun(`
            UPDATE ${docTbl} SET location_id = COALESCE(
                (SELECT a.location_id FROM ipd_admissions a WHERE a.ipd_number = ${docTbl}.ipd_number LIMIT 1),
                (SELECT v.location_id FROM opd_visits v WHERE v.opd_number = ${docTbl}.opd_number LIMIT 1),
                (SELECT p.location_id FROM patients p WHERE p.uhid = ${docTbl}.uhid LIMIT 1)
            ) WHERE location_id IS NULL
        `);
    }
    await safeRun(`
        UPDATE doctor_test_order_items SET location_id = (
            SELECT o.location_id FROM doctor_test_orders o WHERE o.id = doctor_test_order_items.order_id LIMIT 1
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE doctor_progress_notes SET location_id = (
            SELECT a.location_id FROM ipd_admissions a WHERE a.ipd_number = doctor_progress_notes.ipd_number LIMIT 1
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE doctor_admission_advices SET location_id = COALESCE(
            (SELECT a.location_id FROM ipd_admissions a WHERE a.ipd_number = doctor_admission_advices.admitted_ipd_number LIMIT 1),
            (SELECT v.location_id FROM opd_visits v WHERE v.opd_number = doctor_admission_advices.opd_number LIMIT 1),
            (SELECT p.location_id FROM patients p WHERE p.uhid = doctor_admission_advices.uhid LIMIT 1)
        ) WHERE location_id IS NULL
    `);

    // F. Nursing tables
    for (const nTbl of ['nursing_assessments', 'nursing_vital_signs', 'nursing_care_plans', 'nursing_tasks', 'nursing_medicine_requests', 'nursing_doctor_review_requests']) {
        await safeRun(`
            UPDATE ${nTbl} SET location_id = COALESCE(
                (SELECT a.location_id FROM ipd_admissions a WHERE a.ipd_number = ${nTbl}.ipd_number LIMIT 1),
                (SELECT p.location_id FROM patients p WHERE p.uhid = ${nTbl}.uhid LIMIT 1)
            ) WHERE location_id IS NULL
        `);
    }

    // G. Pharmacy tables (only attributable patient/encounter sales; unlinked walk-in counter rows stay NULL per safety rule)
    await safeRun(`
        UPDATE pharmacy_sales SET location_id = COALESCE(
            (SELECT a.location_id FROM ipd_admissions a WHERE a.ipd_number = pharmacy_sales.ipd_number LIMIT 1),
            (SELECT v.location_id FROM opd_visits v WHERE v.opd_number = pharmacy_sales.opd_number LIMIT 1),
            CASE WHEN pharmacy_sales.uhid LIKE 'UHID-TEST-%' THEN 2 ELSE NULL END,
            (SELECT p.location_id FROM patients p WHERE p.uhid = pharmacy_sales.uhid LIMIT 1)
        ) WHERE location_id IS NULL
          AND (ipd_number IS NOT NULL OR opd_number IS NOT NULL OR (uhid IS NOT NULL AND TRIM(uhid) != ''))
    `);
    await safeRun(`
        UPDATE pharmacy_sales_returns SET location_id = (
            SELECT ps.location_id FROM pharmacy_sales ps WHERE ps.id = pharmacy_sales_returns.sale_id LIMIT 1
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE pharmacy_payments SET location_id = (
            SELECT ps.location_id FROM pharmacy_sales ps WHERE ps.id = pharmacy_payments.reference_id LIMIT 1
        ) WHERE location_id IS NULL AND party_type = 'PATIENT' AND reference_id IS NOT NULL
    `);

    // H. Billing, Lab Bills, Radiology, OT & EMR
    await safeRun(`
        UPDATE billing_procedure_receipts SET location_id = COALESCE(
            (SELECT a.location_id FROM ipd_admissions a WHERE a.ipd_number = COALESCE(billing_procedure_receipts.ipd_number, billing_procedure_receipts.registration_no) LIMIT 1),
            (SELECT v.location_id FROM opd_visits v WHERE v.opd_number = billing_procedure_receipts.registration_no LIMIT 1),
            (SELECT p.location_id FROM patients p WHERE p.uhid = billing_procedure_receipts.uhid LIMIT 1)
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE billing_investigation_receipts SET location_id = COALESCE(
            (SELECT a.location_id FROM ipd_admissions a WHERE a.ipd_number = COALESCE(billing_investigation_receipts.ipd_number, billing_investigation_receipts.registration_no) LIMIT 1),
            (SELECT v.location_id FROM opd_visits v WHERE v.opd_number = billing_investigation_receipts.registration_no LIMIT 1),
            (SELECT p.location_id FROM patients p WHERE p.uhid = billing_investigation_receipts.uhid LIMIT 1)
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE investigation_bills SET location_id = COALESCE(
            (SELECT a.location_id FROM ipd_admissions a WHERE a.ipd_number = investigation_bills.ipd_number LIMIT 1),
            (SELECT v.location_id FROM opd_visits v WHERE v.opd_number = investigation_bills.opd_number LIMIT 1),
            (SELECT p.location_id FROM patients p WHERE p.uhid = investigation_bills.uhid LIMIT 1)
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE billing_final_bills SET location_id = COALESCE(
            CASE WHEN COALESCE(is_simulation, 0) = 1 THEN 2 ELSE NULL END,
            (SELECT a.location_id FROM ipd_admissions a WHERE a.ipd_number = billing_final_bills.ipd_number LIMIT 1),
            (SELECT v.location_id FROM opd_visits v WHERE v.opd_number = billing_final_bills.opd_number LIMIT 1),
            (SELECT p.location_id FROM patients p WHERE p.uhid = billing_final_bills.uhid LIMIT 1)
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE billing_patient_advances SET location_id = COALESCE(
            CASE WHEN COALESCE(is_simulation, 0) = 1 THEN 2 ELSE NULL END,
            (SELECT a.location_id FROM ipd_admissions a WHERE a.ipd_number = billing_patient_advances.ipd_number LIMIT 1),
            (SELECT p.location_id FROM patients p WHERE p.uhid = billing_patient_advances.uhid LIMIT 1)
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE radiology_reports SET location_id = (
            SELECT p.location_id FROM patients p WHERE p.uhid = radiology_reports.uhid LIMIT 1
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE ris_reports SET location_id = COALESCE(
            (SELECT a.location_id FROM ipd_admissions a WHERE a.ipd_number = ris_reports.ip_no LIMIT 1),
            (SELECT p.location_id FROM patients p WHERE p.uhid = COALESCE(ris_reports.uhid, ris_reports.cr_no) LIMIT 1)
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE billing_final_bill_payments SET location_id = COALESCE(
            CASE WHEN COALESCE(is_simulation, 0) = 1 THEN 2 ELSE NULL END,
            (SELECT fb.location_id FROM billing_final_bills fb WHERE fb.id = billing_final_bill_payments.bill_id LIMIT 1),
            (SELECT p.location_id FROM patients p WHERE p.uhid = billing_final_bill_payments.uhid LIMIT 1)
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE billing_final_bill_advance_adjustments SET location_id = COALESCE(
            CASE WHEN COALESCE(is_simulation, 0) = 1 THEN 2 ELSE NULL END,
            (SELECT fb.location_id FROM billing_final_bills fb WHERE fb.id = billing_final_bill_advance_adjustments.bill_id LIMIT 1),
            (SELECT a.location_id FROM billing_patient_advances a WHERE a.id = billing_final_bill_advance_adjustments.advance_id LIMIT 1)
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE billing_final_bill_refunds SET location_id = COALESCE(
            CASE WHEN COALESCE(is_simulation, 0) = 1 THEN 2 ELSE NULL END,
            (SELECT fb.location_id FROM billing_final_bills fb WHERE fb.id = billing_final_bill_refunds.bill_id LIMIT 1),
            (SELECT a.location_id FROM billing_patient_advances a WHERE a.id = billing_final_bill_refunds.advance_id LIMIT 1),
            (SELECT p.location_id FROM patients p WHERE p.uhid = billing_final_bill_refunds.uhid LIMIT 1)
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE emr_icd_diagnosis SET location_id = (
            SELECT a.location_id FROM ipd_admissions a WHERE a.ipd_number = emr_icd_diagnosis.ipd_number LIMIT 1
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE emr_icmp_codes SET location_id = (
            SELECT a.location_id FROM ipd_admissions a WHERE a.ipd_number = emr_icmp_codes.ipd_number LIMIT 1
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE emr_mlc_entries SET location_id = (
            SELECT p.location_id FROM patients p WHERE p.uhid = emr_mlc_entries.uhid LIMIT 1
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE billing_investigation_refunds SET location_id = (
            SELECT r.location_id FROM billing_investigation_receipts r WHERE r.id = billing_investigation_refunds.receipt_id LIMIT 1
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE billing_procedure_refunds SET location_id = (
            SELECT r.location_id FROM billing_procedure_receipts r WHERE r.id = billing_procedure_refunds.receipt_id LIMIT 1
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE user_login_sessions SET active_location_id = COALESCE(location_id, 1)
        WHERE active_location_id IS NULL
    `);
    await safeRun(`
        UPDATE user_login_sessions
        SET active_location_scope = 'ALL', active_location_id = 0
        WHERE active_location_scope IS NULL
          AND user_id IN (
              SELECT u.id
              FROM users u
              JOIN user_permissions pa ON pa.user_id = u.id AND pa.module_name = 'Admin' AND pa.has_permission = 1
              JOIN user_permissions pm ON pm.user_id = u.id AND pm.module_name = 'MIS' AND pm.has_permission = 1
              WHERE LOWER(COALESCE(u.authentication, '')) LIKE '%admin%'
                 OR LOWER(COALESCE(u.authentication, '')) LIKE '%management%'
          )
    `);
    await safeRun(`
        UPDATE user_login_sessions
        SET active_location_scope = CASE WHEN COALESCE(active_location_id, location_id, 1) = 2 THEN '2' ELSE '1' END
        WHERE active_location_scope IS NULL
    `);
    await safeRun(`
        UPDATE billing_investigation_refunds SET location_id = (
            SELECT r.location_id FROM billing_investigation_receipts r WHERE r.id = billing_investigation_refunds.receipt_id LIMIT 1
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE billing_procedure_refunds SET location_id = (
            SELECT r.location_id FROM billing_procedure_receipts r WHERE r.id = billing_procedure_refunds.receipt_id LIMIT 1
        ) WHERE location_id IS NULL
    `);
    await safeRun(`
        UPDATE user_login_sessions SET active_location_id = COALESCE(location_id, 1)
        WHERE active_location_id IS NULL
    `);
    await safeRun(`
        UPDATE user_login_sessions
        SET active_location_scope = 'ALL', active_location_id = 0
        WHERE active_location_scope IS NULL
          AND user_id IN (
              SELECT u.id
              FROM users u
              JOIN user_permissions pa ON pa.user_id = u.id AND pa.module_name = 'Admin' AND pa.has_permission = 1
              JOIN user_permissions pm ON pm.user_id = u.id AND pm.module_name = 'MIS' AND pm.has_permission = 1
              WHERE LOWER(COALESCE(u.authentication, '')) LIKE '%admin%'
                 OR LOWER(COALESCE(u.authentication, '')) LIKE '%management%'
          )
    `);
    await safeRun(`
        UPDATE user_login_sessions
        SET active_location_scope = CASE WHEN COALESCE(active_location_id, location_id, 1) = 2 THEN '2' ELSE '1' END
        WHERE active_location_scope IS NULL
    `);

    // 3. Indexes for location-filtered queries across modules
    for (const [tbl, col] of [
        ['patients', 'location_id'],
        ['opd_visits', 'location_id'],
        ['ipd_admissions', 'location_id'],
        ['doctor_test_orders', 'location_id'],
        ['doctor_consultations', 'location_id'],
        ['doctor_prescriptions', 'location_id'],
        ['nursing_assessments', 'location_id'],
        ['pharmacy_sales', 'location_id'],
        ['billing_procedure_receipts', 'location_id'],
        ['billing_investigation_receipts', 'location_id'],
        ['billing_final_bills', 'location_id'],
        ['billing_patient_advances', 'location_id'],
        ['ris_reports', 'location_id']
    ]) {
        await safeRun(`CREATE INDEX IF NOT EXISTS idx_${tbl}_${col} ON ${tbl}(${col})`);
    }
}

module.exports = { ensureLocationSchemaAndBackfill };
