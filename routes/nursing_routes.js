const express = require('express');
const { getPatientClinicalSummary } = require('../services/clinical_summary_service');
const { requirePermission } = require('../middleware/auth_middleware');
const { getReqLocationId, isAllLocationMode, resolveWriteLocationId, sqlLocWhere, buildReportLocationFilter, isSameLocationRecord } = require('../middleware/location_helper');

function initNursingRoutes(app, getDb) {
    const router = express.Router();
    const db = () => getDb();

    // Module-level and action-level permission enforcement
    router.use(requirePermission(db, 'N Desk'));
    router.use((req, res, next) => {
        if (['POST'].includes(req.method) && req.user && !req.user.permissions['Save']) {
            return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Save' permission in Nursing Desk." });
        }
        if (['PUT', 'PATCH'].includes(req.method) && req.user && !req.user.permissions['Edit']) {
            return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Edit' permission in Nursing Desk." });
        }
        next();
    });

    // Helper: Local Hospital Date & Time (prevents UTC off-by-one errors in IST/local time)
    const pad = n => String(n).padStart(2, '0');
    const getHospitalLocalDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const getHospitalLocalTime = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    const getHospitalLocalDateTime = (d = new Date()) => `${getHospitalLocalDate(d)} ${getHospitalLocalTime(d)}`;

    // Helper: Centralized Date Range & Filtering Helper (Hospital Local Timezone)
    function computeDateRange(preset, fromDate, toDate, options = {}) {
        const now = new Date();
        const todayStr = getHospitalLocalDate(now);
        const yDate = new Date(now);
        yDate.setDate(yDate.getDate() - 1);
        const yesterdayStr = getHospitalLocalDate(yDate);

        // If Custom Date Range was explicitly selected or custom dates passed
        if (preset === 'Custom Date Range' || (!preset && (fromDate || toDate))) {
            return {
                from: fromDate || null,
                to: toDate || null,
                isInverted: !!(fromDate && toDate && fromDate > toDate)
            };
        }

        const effectivePreset = preset || 'Today';

        let computedFrom = todayStr;
        let computedTo = todayStr;

        if (effectivePreset === 'Today') {
            computedFrom = todayStr;
            computedTo = todayStr;
        } else if (effectivePreset === 'Tomorrow') {
            const tmr = new Date(now);
            tmr.setDate(tmr.getDate() + 1);
            const tmrStr = getHospitalLocalDate(tmr);
            computedFrom = tmrStr;
            computedTo = tmrStr;
        } else if (effectivePreset === 'Yesterday') {
            computedFrom = yesterdayStr;
            computedTo = yesterdayStr;
        } else if (effectivePreset === 'Next 7 Days') {
            const n7 = new Date(now);
            n7.setDate(n7.getDate() + 6);
            computedFrom = todayStr;
            computedTo = getHospitalLocalDate(n7);
        } else if (effectivePreset === 'Last 7 Days') {
            const d7 = new Date(now);
            d7.setDate(d7.getDate() - 6);
            computedFrom = getHospitalLocalDate(d7);
            computedTo = todayStr;
        } else if (effectivePreset === 'Last 30 Days') {
            const d30 = new Date(now);
            d30.setDate(d30.getDate() - 29);
            computedFrom = getHospitalLocalDate(d30);
            computedTo = todayStr;
        } else if (effectivePreset === 'Current Month') {
            computedFrom = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
            if (options.futureMonth) {
                const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
                computedTo = getHospitalLocalDate(endOfMonth);
            } else {
                computedTo = todayStr;
            }
        } else if (effectivePreset === 'All Dates' || effectivePreset === 'All' || effectivePreset === 'ALL') {
            // "All Dates" is removed per standardization rules. Default to Today.
            computedFrom = todayStr;
            computedTo = todayStr;
        } else {
            // Default to Today for any unspecified preset
            computedFrom = todayStr;
            computedTo = todayStr;
        }

        const isInverted = !!(computedFrom && computedTo && computedFrom > computedTo);

        return {
            from: computedFrom,
            to: computedTo,
            isInverted
        };
    }

    // Helper: Generate unique sequence numbers
    async function getNextNursingNumber(prefix, key) {
        const d = db();
        const now = new Date();
        const dateStr = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
        const seqKey = `${key}_${dateStr}`;

        let seqVal = 1;
        try {
            const res = await d.get(`
                INSERT INTO pharmacy_sequences (sequence_key, current_value)
                VALUES (?, 1)
                ON CONFLICT(sequence_key) DO UPDATE SET current_value = current_value + 1
                RETURNING current_value
            `, [seqKey]);
            if (res && res.current_value) seqVal = res.current_value;
        } catch (e) {
            const row = await d.get('SELECT current_value FROM pharmacy_sequences WHERE sequence_key = ?', [seqKey]);
            seqVal = row ? row.current_value + 1 : 1;
            await d.run(`
                INSERT INTO pharmacy_sequences (sequence_key, current_value)
                VALUES (?, ?)
                ON CONFLICT(sequence_key) DO UPDATE SET current_value = ?
            `, [seqKey, seqVal, seqVal]);
        }

        return `${prefix}${dateStr}-${String(seqVal).padStart(5, '0')}`;
    }

    // Audit Log Helper
    async function logAudit(username, action, entityType, entityId, refNo, details, locationId = null) {
        try {
            await db().run(`
                INSERT INTO nursing_audit_logs (username, action, entity_type, entity_id, reference_no, details, location_id)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `, [username || 'NURSE', action, entityType, String(entityId || ''), refNo || '', typeof details === 'object' ? JSON.stringify(details) : String(details || ''), locationId]);
        } catch (e) {
            console.error("Nursing Audit Log Error:", e.message);
        }
    }

    // Helper: Determine abnormal vital signs
    function evaluateVitals(v) {
        const flags = [];
        const sys = parseInt(v.blood_pressure_systolic, 10);
        const dia = parseInt(v.blood_pressure_diastolic, 10);
        const pulse = parseInt(v.pulse_rate, 10);
        const temp = parseFloat(v.temperature);
        const rr = parseInt(v.respiratory_rate, 10);
        const spo2 = parseInt(v.spo2, 10);
        const sugar = parseFloat(v.blood_sugar);

        if (!isNaN(sys)) {
            if (sys > 140) flags.push(`High BP Systolic (${sys} mmHg)`);
            if (sys < 90) flags.push(`Low BP Systolic (${sys} mmHg)`);
        }
        if (!isNaN(dia)) {
            if (dia > 90) flags.push(`High BP Diastolic (${dia} mmHg)`);
            if (dia < 60) flags.push(`Low BP Diastolic (${dia} mmHg)`);
        }
        if (!isNaN(pulse)) {
            if (pulse > 100) flags.push(`Tachycardia Pulse (${pulse} bpm)`);
            if (pulse < 60) flags.push(`Bradycardia Pulse (${pulse} bpm)`);
        }
        if (!isNaN(temp)) {
            if (temp > 100.4) flags.push(`Fever Temp (${temp} °F)`);
            if (temp < 96.0) flags.push(`Hypothermia Temp (${temp} °F)`);
        }
        if (!isNaN(rr)) {
            if (rr > 24) flags.push(`Tachypnea RR (${rr}/min)`);
            if (rr < 12) flags.push(`Bradypnea RR (${rr}/min)`);
        }
        if (!isNaN(spo2)) {
            if (spo2 < 94) flags.push(`Hypoxia SpO2 (${spo2}%)`);
        }
        if (!isNaN(sugar)) {
            if (sugar > 200) flags.push(`High Blood Sugar (${sugar} mg/dL)`);
            if (sugar < 70) flags.push(`Low Blood Sugar (${sugar} mg/dL)`);
        }

        return {
            is_abnormal: flags.length > 0 ? 1 : 0,
            abnormal_flags: flags.join(', ')
        };
    }

    // Helper: Authoritatively validate admitted inpatient identity, status, and location
    async function validateAdmittedPatient(d, ipdNumber, uhid = null, req = null) {
        if (!ipdNumber || !String(ipdNumber).trim()) {
            return { valid: false, status: 400, message: 'IPD Number is required' };
        }
        const cleanIpd = String(ipdNumber).trim();
        const adm = await d.get(`
            SELECT a.ipd_number, a.uhid, a.ward, a.bed_number, a.status as admission_status, a.doctor_id, a.department_id,
                   a.location_id, a.admission_date, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                   d.name as department_name, doc.name as doctor_name
            FROM ipd_admissions a
            JOIN patients p ON a.uhid = p.uhid
            LEFT JOIN departments d ON a.department_id = d.id
            LEFT JOIN doctors doc ON a.doctor_id = doc.id
            WHERE UPPER(TRIM(a.ipd_number)) = UPPER(TRIM(?))
        `, [cleanIpd]);

        if (!adm) {
            return {
                valid: false,
                status: 404,
                message: 'No admitted patient found for this IPD Number. Please verify the IPD Number and try again.'
            };
        }
        if (req && !isSameLocationRecord(req, adm.location_id)) {
            return {
                valid: false,
                status: 403,
                message: `Access Denied: Admission ${adm.ipd_number} belongs to another hospital location.`
            };
        }
        if (uhid && String(uhid).trim() && adm.uhid !== String(uhid).trim()) {
            return {
                valid: false,
                status: 400,
                message: `Patient identity mismatch: UHID ${uhid} does not match admission ${adm.ipd_number} (${adm.uhid}).`
            };
        }
        if (adm.admission_status !== 'Admitted') {
            return {
                valid: false,
                status: 400,
                discharged: true,
                message: `Patient ${adm.patient_name} (${adm.ipd_number}) has status "${adm.admission_status}". Active admission is required for this nursing task.`
            };
        }
        return { valid: true, admission: adm };
    }

    // =========================================================================
    // 1. NURSING DASHBOARD APIS
    // =========================================================================

    router.get('/dashboard/stats', async (req, res) => {
        try {
            const d = db();
            const locPlain = sqlLocWhere(req);
            const locA = sqlLocWhere(req, 'a');
            const nurseName = req.query.nurse_name || 'NURSE';

            const targetDateStr = (req.query.date && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date))
                ? req.query.date
                : getHospitalLocalDate(new Date());

            const startOfToday = `${targetDateStr} 00:00:00`;
            const nextDayObj = new Date(`${targetDateStr}T12:00:00`);
            nextDayObj.setDate(nextDayObj.getDate() + 1);
            const nextDayStr = getHospitalLocalDate(nextDayObj);
            const startOfNextDay = `${nextDayStr} 00:00:00`;

            const admRes = await d.get(`
                SELECT COUNT(*) as c 
                FROM ipd_admissions 
                WHERE 1=1 ${locPlain.clause}
                  AND status = 'Admitted'
                  AND (discharge_date IS NULL OR discharge_date = '')
                  AND bed_number IS NOT NULL AND TRIM(bed_number) != '' AND TRIM(bed_number) != '--'
            `, locPlain.params);
            const totalAdmitted = admRes ? admRes.c : 0;

            const assignRes = await d.get(`
                SELECT COUNT(DISTINCT npa.ipd_number) as c 
                FROM nursing_patient_assignments npa
                JOIN ipd_admissions a ON npa.ipd_number = a.ipd_number
                WHERE 1=1 ${locA.clause}
                  AND npa.status = 'Active' 
                  AND a.status = 'Admitted'
                  AND (a.discharge_date IS NULL OR a.discharge_date = '')
                  AND a.bed_number IS NOT NULL AND TRIM(a.bed_number) != '' AND TRIM(a.bed_number) != '--'
                  AND (npa.nurse_name = ? OR npa.nurse_name LIKE ?)
            `, [...locA.params, nurseName, `%${nurseName}%`]);
            const myAssigned = assignRes && assignRes.c > 0 ? assignRes.c : (totalAdmitted > 0 ? Math.min(totalAdmitted, 8) : 0);

            const wardBreakdown = await d.all(`
                SELECT TRIM(COALESCE(ward, 'General Ward')) as ward, COUNT(*) as count 
                FROM ipd_admissions 
                WHERE 1=1 ${locPlain.clause}
                  AND status = 'Admitted'
                  AND (discharge_date IS NULL OR discharge_date = '')
                  AND bed_number IS NOT NULL AND TRIM(bed_number) != '' AND TRIM(bed_number) != '--'
                  AND ward IS NOT NULL AND TRIM(ward) != ''
                GROUP BY TRIM(COALESCE(ward, 'General Ward')) 
                ORDER BY count DESC LIMIT 6
            `, locPlain.params);

            const todayAsmRes = await d.get(`
                SELECT COUNT(*) as c 
                FROM nursing_assessments asm
                JOIN ipd_admissions a ON asm.ipd_number = a.ipd_number
                WHERE 1=1 ${locA.clause}
                  AND a.status = 'Admitted'
                  AND (a.discharge_date IS NULL OR a.discharge_date = '')
                  AND a.bed_number IS NOT NULL AND TRIM(a.bed_number) != '' AND TRIM(a.bed_number) != '--'
                  AND (
                      asm.assessment_date = ? 
                      OR (asm.created_at >= ? AND asm.created_at < ?)
                  )
            `, [...locA.params, targetDateStr, startOfToday, startOfNextDay]);
            const todayAssessments = todayAsmRes ? todayAsmRes.c : 0;

            const pendingAsmRes = await d.get(`
                SELECT COUNT(*) as c 
                FROM ipd_admissions a
                WHERE 1=1 ${locA.clause}
                  AND a.status = 'Admitted'
                  AND (a.discharge_date IS NULL OR a.discharge_date = '')
                  AND a.bed_number IS NOT NULL AND TRIM(a.bed_number) != '' AND TRIM(a.bed_number) != '--'
                  AND a.ipd_number NOT IN (
                      SELECT asm.ipd_number 
                      FROM nursing_assessments asm
                      WHERE asm.assessment_date = ? 
                         OR (asm.created_at >= ? AND asm.created_at < ?)
                  )
            `, [...locA.params, targetDateStr, startOfToday, startOfNextDay]);
            const pendingAssessments = pendingAsmRes ? pendingAsmRes.c : Math.max(0, totalAdmitted - todayAssessments);

            const pendingTasksRes = await d.get(`
                SELECT COUNT(*) as c 
                FROM nursing_tasks t
                JOIN ipd_admissions a ON t.ipd_number = a.ipd_number
                WHERE 1=1 ${locA.clause}
                  AND a.status = 'Admitted' 
                  AND (a.discharge_date IS NULL OR a.discharge_date = '')
                  AND a.bed_number IS NOT NULL AND TRIM(a.bed_number) != '' AND TRIM(a.bed_number) != '--'
                  AND t.status IN ('Pending', 'In Progress')
                  AND (
                      t.due_date = ? 
                      OR (t.due_date IS NULL AND t.created_at >= ? AND t.created_at < ?)
                  )
            `, [...locA.params, targetDateStr, startOfToday, startOfNextDay]);
            const pendingTasks = pendingTasksRes ? pendingTasksRes.c : 0;

            const completedTasksRes = await d.get(`
                SELECT COUNT(*) as c 
                FROM nursing_tasks t
                JOIN ipd_admissions a ON t.ipd_number = a.ipd_number
                WHERE 1=1 ${locA.clause}
                  AND a.status = 'Admitted' 
                  AND (a.discharge_date IS NULL OR a.discharge_date = '')
                  AND a.bed_number IS NOT NULL AND TRIM(a.bed_number) != '' AND TRIM(a.bed_number) != '--'
                  AND t.status = 'Completed' 
                  AND (
                      (t.completed_at IS NOT NULL AND (DATE(t.completed_at) = ? OR (t.completed_at >= ? AND t.completed_at < ?)))
                      OR (t.completed_at IS NULL AND t.due_date = ?)
                  )
            `, [...locA.params, targetDateStr, startOfToday, startOfNextDay, targetDateStr]);
            const completedTasks = completedTasksRes ? completedTasksRes.c : 0;

            const medReqRes = await d.get(`
                SELECT COUNT(*) as c 
                FROM nursing_medicine_requests r
                JOIN ipd_admissions a ON r.ipd_number = a.ipd_number
                WHERE 1=1 ${locA.clause}
                  AND a.status = 'Admitted'
                  AND (a.discharge_date IS NULL OR a.discharge_date = '')
                  AND a.bed_number IS NOT NULL AND TRIM(a.bed_number) != '' AND TRIM(a.bed_number) != '--'
                  AND r.status = 'Submitted'
                  AND (
                      r.request_date = ?
                      OR (r.created_at >= ? AND r.created_at < ?)
                  )
            `, [...locA.params, targetDateStr, startOfToday, startOfNextDay]);
            const pendingMedRequests = medReqRes ? medReqRes.c : 0;

            const docRevRes = await d.get(`
                SELECT COUNT(*) as c 
                FROM nursing_doctor_review_requests dr
                JOIN ipd_admissions a ON dr.ipd_number = a.ipd_number
                WHERE 1=1 ${locA.clause}
                  AND a.status = 'Admitted'
                  AND (a.discharge_date IS NULL OR a.discharge_date = '')
                  AND a.bed_number IS NOT NULL AND TRIM(a.bed_number) != '' AND TRIM(a.bed_number) != '--'
                  AND dr.status = 'Pending'
                  AND (
                      DATE(dr.requested_at) = ?
                      OR (dr.requested_at >= ? AND dr.requested_at < ?)
                  )
            `, [...locA.params, targetDateStr, startOfToday, startOfNextDay]);
            const pendingDoctorReviews = docRevRes ? docRevRes.c : 0;

            const todayVitals = await d.all(`
                SELECT v.*, p.patient_name, a.ward, a.bed_number
                FROM nursing_vital_signs v
                JOIN patients p ON v.uhid = p.uhid
                JOIN ipd_admissions a ON v.ipd_number = a.ipd_number
                WHERE 1=1 ${locA.clause}
                  AND a.status = 'Admitted'
                  AND (a.discharge_date IS NULL OR a.discharge_date = '')
                  AND a.bed_number IS NOT NULL AND TRIM(a.bed_number) != '' AND TRIM(a.bed_number) != '--'
                  AND (
                      v.reading_date = ? 
                      OR (v.created_at >= ? AND v.created_at < ?)
                  )
                ORDER BY v.id DESC LIMIT 10
            `, [...locA.params, targetDateStr, startOfToday, startOfNextDay]);

            const todayVitalsCountRes = await d.get(`
                SELECT COUNT(*) as c
                FROM nursing_vital_signs v
                JOIN ipd_admissions a ON v.ipd_number = a.ipd_number
                WHERE 1=1 ${locA.clause}
                  AND a.status = 'Admitted'
                  AND (a.discharge_date IS NULL OR a.discharge_date = '')
                  AND a.bed_number IS NOT NULL AND TRIM(a.bed_number) != '' AND TRIM(a.bed_number) != '--'
                  AND (
                      v.reading_date = ? 
                      OR (v.created_at >= ? AND v.created_at < ?)
                  )
            `, [...locA.params, targetDateStr, startOfToday, startOfNextDay]);
            const recentObservationsCount = todayVitalsCountRes ? todayVitalsCountRes.c : 0;

            res.json({
                success: true,
                date: targetDateStr,
                stats: {
                    total_admitted: totalAdmitted,
                    total_admitted_patients: totalAdmitted,
                    my_assigned: myAssigned,
                    my_assigned_patients: myAssigned,
                    ward_breakdown: wardBreakdown,
                    pending_assessments: pendingAssessments,
                    today_assessments: todayAssessments,
                    pending_tasks: pendingTasks,
                    pending_nursing_tasks: pendingTasks,
                    completed_tasks: completedTasks,
                    completed_nursing_tasks: completedTasks,
                    pending_med_requests: pendingMedRequests,
                    pending_medicine_requests: pendingMedRequests,
                    pending_doctor_reviews: pendingDoctorReviews,
                    recent_observations: todayVitals,
                    recent_patient_observations: recentObservationsCount
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/dashboard/charts', async (req, res) => {
        try {
            const d = db();
            const locPlain = sqlLocWhere(req);
            const targetDateStr = (req.query.date && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date))
                ? req.query.date
                : getHospitalLocalDate(new Date());

            const startOfToday = `${targetDateStr} 00:00:00`;
            const nextDayObj = new Date(`${targetDateStr}T12:00:00`);
            nextDayObj.setDate(nextDayObj.getDate() + 1);
            const nextDayStr = getHospitalLocalDate(nextDayObj);
            const startOfNextDay = `${nextDayStr} 00:00:00`;

            // 1. Ward-wise Admitted Patients in authorized scope
            const wardRows = await d.all(`
                SELECT TRIM(COALESCE(ward, 'General Ward')) as ward,
                       TRIM(COALESCE(ward, 'General Ward')) as label,
                       COUNT(*) as patient_count,
                       COUNT(*) as count 
                FROM ipd_admissions 
                WHERE 1=1 ${locPlain.clause}
                  AND status = 'Admitted'
                  AND (discharge_date IS NULL OR discharge_date = '')
                  AND bed_number IS NOT NULL AND TRIM(bed_number) != '' AND TRIM(bed_number) != '--'
                  AND ward IS NOT NULL AND TRIM(ward) != ''
                GROUP BY TRIM(COALESCE(ward, 'General Ward'))
                HAVING TRIM(COALESCE(ward, 'General Ward')) != ''
                ORDER BY count DESC LIMIT 8
            `, locPlain.params);

            // 2. Task Status Distribution
            const taskRows = await d.all(`
                SELECT status as label, COUNT(*) as count 
                FROM nursing_tasks 
                WHERE 1=1 ${locPlain.clause}
                GROUP BY status
            `, locPlain.params);

            // 3. Vitals Trends
            const vitalsRows = await d.all(`
                SELECT reading_time, blood_pressure_systolic, pulse_rate, spo2 
                FROM nursing_vital_signs 
                WHERE 1=1 ${locPlain.clause}
                ORDER BY id DESC LIMIT 10
            `, locPlain.params);

            // 4. Assessment Types
            const asmTypeRows = await d.all(`
                SELECT assessment_type as label, COUNT(*) as count 
                FROM nursing_assessments 
                WHERE 1=1 ${locPlain.clause}
                GROUP BY assessment_type
            `, locPlain.params);

            res.json({
                success: true,
                charts: {
                    ward_distribution: wardRows,
                    task_status: taskRows,
                    vitals_trends: vitalsRows.reverse(),
                    assessment_types: asmTypeRows
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 2. PATIENTS & ADMISSIONS APIS
    // =========================================================================

    // Departments list for Nursing filters
    router.get('/departments', async (req, res) => {
        try {
            const d = db();
            const rows = await d.all(`
                SELECT id, name 
                FROM departments 
                ORDER BY name ASC
            `);
            res.json({ success: true, departments: rows, data: rows });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Wards list for Nursing filters (optionally filtered by department_id or department name)
    router.get('/wards', async (req, res) => {
        try {
            const d = db();
            const { department_id, department } = req.query;

            let query = `
                SELECT DISTINCT ward 
                FROM (
                    SELECT department_id, ward FROM ipd_admissions WHERE ward IS NOT NULL AND TRIM(ward) != ''
                    UNION
                    SELECT new_department_id as department_id, new_ward as ward FROM ipd_transfer_history WHERE new_ward IS NOT NULL AND TRIM(new_ward) != ''
                )
            `;
            let params = [];

            if (department_id && department_id !== 'All Departments' && department_id !== 'ALL') {
                query = `
                    SELECT DISTINCT w.ward
                    FROM (
                        SELECT department_id, ward FROM ipd_admissions WHERE ward IS NOT NULL AND TRIM(ward) != ''
                        UNION
                        SELECT new_department_id as department_id, new_ward as ward FROM ipd_transfer_history WHERE new_ward IS NOT NULL AND TRIM(new_ward) != ''
                    ) w
                    LEFT JOIN departments d ON w.department_id = d.id
                    WHERE (w.department_id = ? OR d.name = ?)
                `;
                params.push(department_id, department_id);
            } else if (department && department !== 'All Departments' && department !== 'ALL') {
                query = `
                    SELECT DISTINCT w.ward
                    FROM (
                        SELECT department_id, ward FROM ipd_admissions WHERE ward IS NOT NULL AND TRIM(ward) != ''
                        UNION
                        SELECT new_department_id as department_id, new_ward as ward FROM ipd_transfer_history WHERE new_ward IS NOT NULL AND TRIM(new_ward) != ''
                    ) w
                    LEFT JOIN departments d ON w.department_id = d.id
                    WHERE (w.department_id = ? OR d.name = ?)
                `;
                params.push(department, department);
            }

            query += ` ORDER BY ward ASC`;

            const rows = await d.all(query, params);
            const wards = rows.map(r => r.ward).filter(Boolean);
            res.json({ success: true, wards, data: wards });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/patients', async (req, res) => {
        try {
            const d = db();
            const locA = sqlLocWhere(req, 'a');
            const { search, ward, department_id, department, status = 'Admitted', page = 1, limit = 100 } = req.query;

            let query = `
                SELECT a.ipd_number, a.uhid, a.ward, a.bed_number, a.admission_date, a.status as admission_status,
                       a.doctor_id, a.department_id, a.location_id,
                       p.patient_name, p.gender, p.age, p.age_unit, p.phone,
                       d.name as department_name, d.name as department,
                       doc.name as doctor_name, doc.name as attending_doctor,
                       npa.nurse_name as assigned_nurse
                FROM ipd_admissions a
                JOIN patients p ON a.uhid = p.uhid
                LEFT JOIN departments d ON a.department_id = d.id
                LEFT JOIN doctors doc ON a.doctor_id = doc.id
                LEFT JOIN nursing_patient_assignments npa ON a.ipd_number = npa.ipd_number AND npa.status = 'Active'
                WHERE 1=1 ${locA.clause}
            `;
            const params = [...locA.params];

            if (status && status !== 'All') {
                query += ` AND a.status = ?`;
                params.push(status);
            }

            if (ward && ward !== 'All Wards' && ward !== 'ALL') {
                query += ` AND a.ward = ?`;
                params.push(ward);
            }

            if (department_id && department_id !== 'All Departments' && department_id !== 'ALL') {
                query += ` AND (a.department_id = ? OR d.name = ?)`;
                params.push(department_id, department_id);
            } else if (department && department !== 'All Departments' && department !== 'ALL') {
                query += ` AND (a.department_id = ? OR d.name = ?)`;
                params.push(department, department);
            }

            if (search && search.trim()) {
                const s = `%${search.trim()}%`;
                query += ` AND (p.patient_name LIKE ? OR a.uhid LIKE ? OR a.ipd_number LIKE ? OR a.bed_number LIKE ?)`;
                params.push(s, s, s, s);
            }

            query += ` ORDER BY a.admission_date DESC, a.ipd_number DESC`;
            const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);
            query += ` LIMIT ${parseInt(limit, 10)} OFFSET ${offset}`;

            const rows = await d.all(query, params);
            res.json({ success: true, patients: rows });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Centralized Patient Lookup for Nursing Tasks (Exact IPD Number, UHID, or Search query)
    const handlePatientLookup = async (req, res) => {
        try {
            const d = db();
            const locA = sqlLocWhere(req, 'a');
            const rawQuery = (req.query.ipd_number || req.query.ipd || req.query.uhid || req.query.q || req.query.search || '').trim();
            if (!rawQuery) {
                return res.status(400).json({ success: false, message: 'Please enter an IPD Number to search.' });
            }

            const cleanQuery = rawQuery.replace(/\s+/g, ' ');

            let patient = await d.get(`
                SELECT a.ipd_number, a.uhid, a.ward, a.bed_number, a.admission_date, a.status as admission_status,
                       a.doctor_id, a.department_id, a.location_id,
                       p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                       d.name as department_name, doc.name as doctor_name
                FROM ipd_admissions a
                JOIN patients p ON a.uhid = p.uhid
                LEFT JOIN departments d ON a.department_id = d.id
                LEFT JOIN doctors doc ON a.doctor_id = doc.id
                WHERE (UPPER(TRIM(a.ipd_number)) = UPPER(TRIM(?)) OR UPPER(TRIM(a.uhid)) = UPPER(TRIM(?))) ${locA.clause}
                ORDER BY CASE WHEN UPPER(TRIM(a.ipd_number)) = UPPER(TRIM(?)) THEN 1 ELSE 2 END, a.admission_date DESC
                LIMIT 1
            `, [cleanQuery, cleanQuery, ...locA.params, cleanQuery]);

            if (!patient && cleanQuery.length >= 3) {
                patient = await d.get(`
                    SELECT a.ipd_number, a.uhid, a.ward, a.bed_number, a.admission_date, a.status as admission_status,
                           a.doctor_id, a.department_id, a.location_id,
                           p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                           d.name as department_name, doc.name as doctor_name
                    FROM ipd_admissions a
                    JOIN patients p ON a.uhid = p.uhid
                    LEFT JOIN departments d ON a.department_id = d.id
                    LEFT JOIN doctors doc ON a.doctor_id = doc.id
                    WHERE (a.ipd_number LIKE ? OR a.uhid LIKE ?) ${locA.clause}
                    ORDER BY a.admission_date DESC
                    LIMIT 1
                `, [`%${cleanQuery}%`, `%${cleanQuery}%`, ...locA.params]);
            }

            if (!patient) {
                return res.status(404).json({
                    success: false,
                    message: 'No admitted patient found for this IPD Number. Please verify the IPD Number and try again.'
                });
            }

            if (patient.admission_status !== 'Admitted') {
                return res.status(400).json({
                    success: false,
                    discharged: true,
                    status: patient.admission_status,
                    patient: {
                        ...patient,
                        attending_doctor: patient.doctor_name || '',
                        department: patient.department_name || ''
                    },
                    message: `Patient ${patient.patient_name} (${patient.ipd_number}) has status "${patient.admission_status}". Active admission is required for this nursing task.`
                });
            }

            res.json({
                success: true,
                patient: {
                    ...patient,
                    attending_doctor: patient.doctor_name || '',
                    department: patient.department_name || ''
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    };


    // Centralized Patient Clinical Summary Aggregator
    const handlePatientClinicalSummary = async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const rawQuery = (req.query.ipd_number || req.query.ipd || req.query.uhid || req.query.q || req.query.search || '').trim();
            const fromDate = (req.query.from_date || '').trim() || null;
            const toDate = (req.query.to_date || '').trim() || null;

            const result = await getPatientClinicalSummary(d, rawQuery, fromDate, toDate, 'ALL', null, true, locId);
            if (result.error) {
                return res.status(result.status || 400).json({ success: false, message: result.error });
            }
            res.json(result);
        } catch (err) {
            console.error("Clinical Summary Error:", err);
            res.status(500).json({ success: false, message: 'Server error compiling clinical summary: ' + err.message });
        }
    };

    router.get('/patient-clinical-summary', handlePatientClinicalSummary);
    router.get('/clinical-summary', handlePatientClinicalSummary);


    router.get('/patient/lookup', handlePatientLookup);
    router.get('/patients/lookup', handlePatientLookup);

    router.get('/patients/:ipd_number', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const ipdNo = req.params.ipd_number;

            const patient = await d.get(`
                SELECT a.*, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                       p.guardian_name, p.guardian_relation,
                       d.name as department_name, doc.name as doctor_name
                FROM ipd_admissions a
                JOIN patients p ON a.uhid = p.uhid
                LEFT JOIN departments d ON a.department_id = d.id
                LEFT JOIN doctors doc ON a.doctor_id = doc.id
                WHERE UPPER(TRIM(a.ipd_number)) = UPPER(TRIM(?))
            `, [ipdNo]);

            if (!patient) return res.status(404).json({ success: false, message: 'Admitted patient not found' });
            if (!isSameLocationRecord(req, patient.location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Patient belongs to another hospital location.' });
            }
            const patLocId = patient.location_id || getReqLocationId(req);

            // Fetch latest vitals, care plan, tasks, assessments
            const vitals = await d.all(`SELECT * FROM nursing_vital_signs WHERE ipd_number = ? AND location_id = ? ORDER BY id DESC LIMIT 10`, [ipdNo, patLocId]);
            const assessments = await d.all(`SELECT * FROM nursing_assessments WHERE ipd_number = ? AND location_id = ? ORDER BY id DESC LIMIT 5`, [ipdNo, patLocId]);
            const carePlans = await d.all(`SELECT * FROM nursing_care_plans WHERE ipd_number = ? AND location_id = ? ORDER BY id DESC`, [ipdNo, patLocId]);
            const tasks = await d.all(`SELECT * FROM nursing_tasks WHERE ipd_number = ? AND location_id = ? ORDER BY id DESC`, [ipdNo, patLocId]);
            const medRequests = await d.all(`SELECT * FROM nursing_medicine_requests WHERE ipd_number = ? AND location_id = ? ORDER BY id DESC`, [ipdNo, patLocId]);

            res.json({
                success: true,
                patient,
                vitals,
                assessments,
                care_plans: carePlans,
                tasks,
                medicine_requests: medRequests
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 3. NURSING ASSESSMENTS APIS
    // =========================================================================

    router.get('/assessments', async (req, res) => {
        try {
            const d = db();
            const {
                ipd_number,
                uhid,
                search,
                status,
                department_id,
                department,
                ward,
                date_preset,
                from_date,
                to_date,
                limit = 200
            } = req.query;

            const locId = getReqLocationId(req);
            let query = `
                SELECT asm.*, p.patient_name, a.ward, a.bed_number, a.department_id,
                       d.name as department_name, d.name as department
                FROM nursing_assessments asm
                JOIN ipd_admissions a ON asm.ipd_number = a.ipd_number
                JOIN patients p ON asm.uhid = p.uhid
                LEFT JOIN departments d ON a.department_id = d.id
                WHERE COALESCE(asm.location_id, a.location_id) = ?
            `;
            const params = [locId];

            if (ipd_number) {
                query += ` AND asm.ipd_number = ?`;
                params.push(ipd_number);
            }
            if (uhid) {
                query += ` AND asm.uhid = ?`;
                params.push(uhid);
            }
            if (status && status !== 'All Statuses' && status !== 'All' && status !== '') {
                query += ` AND asm.status = ?`;
                params.push(status);
            }

            // Department filter
            if (department_id && department_id !== 'All Departments' && department_id !== 'ALL' && department_id !== '') {
                query += ` AND (a.department_id = ? OR d.name = ?)`;
                params.push(department_id, department_id);
            } else if (department && department !== 'All Departments' && department !== 'ALL' && department !== '') {
                query += ` AND (d.name = ? OR a.department_id = ?)`;
                params.push(department, department);
            }

            // Ward filter
            if (ward && ward !== 'All Wards' && ward !== 'ALL' && ward !== '') {
                query += ` AND a.ward = ?`;
                params.push(ward);
            }

            // Date Preset & Custom Date Range filtering (hospital local time)
            const dateRange = computeDateRange(date_preset, from_date, to_date);
            if (dateRange.isInverted) {
                return res.json({ success: true, count: 0, total: 0, assessments: [] });
            }
            const computedFrom = dateRange.from;
            const computedTo = dateRange.to;

            if (computedFrom) {
                query += ` AND date(COALESCE(asm.assessment_date, asm.created_at)) >= date(?)`;
                params.push(computedFrom);
            }
            if (computedTo) {
                query += ` AND date(COALESCE(asm.assessment_date, asm.created_at)) <= date(?)`;
                params.push(computedTo);
            }

            if (search && search.trim()) {
                const s = `%${search.trim()}%`;
                query += ` AND (p.patient_name LIKE ? OR asm.assessment_no LIKE ? OR asm.uhid LIKE ? OR asm.ipd_number LIKE ? OR asm.chief_complaint LIKE ?)`;
                params.push(s, s, s, s, s);
            }

            query += ` ORDER BY asm.assessment_date DESC, COALESCE(asm.assessment_time, '00:00') DESC, asm.id DESC LIMIT ?`;
            params.push(parseInt(limit, 10) || 200);

            const rows = await d.all(query, params);
            res.json({ success: true, count: rows.length, total: rows.length, assessments: rows });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/assessments', async (req, res) => {
        try {
            const d = db();
            const b = req.body;

            if (!b.ipd_number || !b.uhid) {
                return res.status(400).json({ success: false, message: 'IPD number and UHID are required' });
            }

            const validation = await validateAdmittedPatient(d, b.ipd_number, b.uhid, req);
            if (!validation.valid) {
                return res.status(validation.status).json({ success: false, message: validation.message });
            }
            const adm = validation.admission;
            const locId = getReqLocationId(req);

            const asmNo = b.assessment_no || await getNextNursingNumber('MGU-NUR-ASM-', 'nursing_asm');
            const now = new Date();
            const asmDate = b.assessment_date || getHospitalLocalDate(now);
            const asmTime = b.assessment_time || getHospitalLocalTime(now);
            const nurse = b.nurse_name || 'STAFF NURSE';
            const status = b.status || 'Submitted';

            if (b.id) {
                const existingAsm = await d.get('SELECT location_id FROM nursing_assessments WHERE id = ?', [b.id]);
                if (existingAsm && !isSameLocationRecord(req, existingAsm.location_id)) {
                    return res.status(403).json({ success: false, message: 'Access Denied: Assessment belongs to another location.' });
                }
                await d.run(`
                    UPDATE nursing_assessments SET
                        assessment_type = ?, chief_complaint = ?, nursing_history = ?, pain_score = ?,
                        pain_location = ?, mobility_status = ?, fall_risk_level = ?, allergies = ?,
                        nutrition_hydration_notes = ?, skin_wound_notes = ?, nursing_care_notes = ?,
                        status = ?, location_id = COALESCE(location_id, ?), updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                `, [
                    b.assessment_type || 'Initial', b.chief_complaint || '', b.nursing_history || '',
                    parseInt(b.pain_score, 10) || 0, b.pain_location || '', b.mobility_status || 'Independent',
                    b.fall_risk_level || 'Low', b.allergies || '', b.nutrition_hydration_notes || '',
                    b.skin_wound_notes || '', b.nursing_care_notes || '', status, locId, b.id
                ]);

                await logAudit(nurse, 'UPDATE_ASSESSMENT', 'ASSESSMENT', b.id, asmNo, `Updated assessment status: ${status}`, locId);
                return res.json({ success: true, message: 'Assessment updated successfully', assessment_no: asmNo });
            }

            const resIns = await d.run(`
                INSERT INTO nursing_assessments (
                    assessment_no, ipd_number, uhid, assessment_date, assessment_time, assessment_type,
                    chief_complaint, nursing_history, pain_score, pain_location, mobility_status,
                    fall_risk_level, allergies, nutrition_hydration_notes, skin_wound_notes,
                    nursing_care_notes, status, nurse_name, location_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                asmNo, b.ipd_number, b.uhid, asmDate, asmTime, b.assessment_type || 'Initial',
                b.chief_complaint || '', b.nursing_history || '', parseInt(b.pain_score, 10) || 0,
                b.pain_location || '', b.mobility_status || 'Independent', b.fall_risk_level || 'Low',
                b.allergies || '', b.nutrition_hydration_notes || '', b.skin_wound_notes || '',
                b.nursing_care_notes || '', status, nurse, locId
            ]);

            await logAudit(nurse, 'CREATE_ASSESSMENT', 'ASSESSMENT', resIns.lastID, asmNo, `Logged ${b.assessment_type || 'Initial'} assessment for ${b.ipd_number}`, locId);

            res.json({
                success: true,
                message: `Assessment ${status === 'Draft' ? 'saved as Draft' : 'submitted successfully'}`,
                assessment_id: resIns.lastID,
                assessment_no: asmNo
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 4. VITAL SIGNS APIS (WITH ABNORMAL DETECTION ALERTS)
    // =========================================================================

    const handleGetVitals = async (req, res) => {
        try {
            const d = db();
            const {
                ipd_number,
                uhid,
                is_abnormal,
                search,
                department_id,
                department,
                ward,
                date_preset,
                from_date,
                to_date,
                limit = 200
            } = req.query;

            const locId = getReqLocationId(req);
            let query = `
                SELECT v.*, p.patient_name, a.ward, a.bed_number, a.department_id,
                       d.name as department_name, d.name as department
                FROM nursing_vital_signs v
                JOIN patients p ON v.uhid = p.uhid
                LEFT JOIN ipd_admissions a ON v.ipd_number = a.ipd_number
                LEFT JOIN departments d ON a.department_id = d.id
                WHERE COALESCE(v.location_id, a.location_id, p.location_id) = ?
            `;
            const params = [locId];

            if (ipd_number) {
                query += ` AND v.ipd_number = ?`;
                params.push(ipd_number);
            }
            if (uhid) {
                query += ` AND v.uhid = ?`;
                params.push(uhid);
            }
            if (is_abnormal !== undefined && is_abnormal !== '' && is_abnormal !== 'All' && is_abnormal !== 'All Readings') {
                query += ` AND v.is_abnormal = ?`;
                params.push(parseInt(is_abnormal, 10));
            }

            // Department filter
            if (department_id && department_id !== 'All Departments' && department_id !== 'ALL' && department_id !== '') {
                query += ` AND (a.department_id = ? OR d.name = ?)`;
                params.push(department_id, department_id);
            } else if (department && department !== 'All Departments' && department !== 'ALL' && department !== '') {
                query += ` AND (d.name = ? OR a.department_id = ?)`;
                params.push(department, department);
            }

            // Ward filter
            if (ward && ward !== 'All Wards' && ward !== 'ALL' && ward !== '') {
                query += ` AND a.ward = ?`;
                params.push(ward);
            }

            // Date Preset & Custom Date Range filtering (hospital local time)
            const dateRange = computeDateRange(date_preset, from_date, to_date);
            if (dateRange.isInverted) {
                return res.json({ success: true, count: 0, total: 0, vitals: [], vital_signs: [] });
            }
            const computedFrom = dateRange.from;
            const computedTo = dateRange.to;

            if (computedFrom) {
                query += ` AND date(COALESCE(v.reading_date, v.created_at)) >= date(?)`;
                params.push(computedFrom);
            }
            if (computedTo) {
                query += ` AND date(COALESCE(v.reading_date, v.created_at)) <= date(?)`;
                params.push(computedTo);
            }

            if (search && search.trim()) {
                const s = `%${search.trim()}%`;
                query += ` AND (p.patient_name LIKE ? OR v.uhid LIKE ? OR v.ipd_number LIKE ? OR v.abnormal_flags LIKE ? OR v.recorded_by LIKE ?)`;
                params.push(s, s, s, s, s);
            }

            query += ` ORDER BY COALESCE(v.reading_date, date(v.created_at)) DESC, COALESCE(v.reading_time, '00:00') DESC, v.id DESC LIMIT ?`;
            params.push(parseInt(limit, 10) || 200);

            const rows = await d.all(query, params);
            res.json({ success: true, count: rows.length, total: rows.length, vitals: rows, vital_signs: rows });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    };
    router.get('/vitals', handleGetVitals);
    router.get('/vital-signs', handleGetVitals);

    const handlePostVitals = async (req, res) => {
        try {
            const d = db();
            const b = req.body;

            if (!b.uhid && !b.ipd_number) {
                return res.status(400).json({ success: false, message: 'Patient UHID or IPD number is required' });
            }

            let validatedIpd = b.ipd_number || null;
            let validatedUhid = b.uhid;
            const locId = getReqLocationId(req);
            if (b.ipd_number) {
                const validation = await validateAdmittedPatient(d, b.ipd_number, b.uhid, req);
                if (!validation.valid) {
                    return res.status(validation.status).json({ success: false, message: validation.message });
                }
                validatedIpd = validation.admission.ipd_number;
                validatedUhid = validation.admission.uhid;
            } else if (b.uhid) {
                const pt = await d.get('SELECT location_id FROM patients WHERE uhid = ?', [b.uhid]);
                if (!pt) return res.status(404).json({ success: false, message: 'Patient UHID not found.' });
                if (!isSameLocationRecord(req, pt.location_id)) {
                    return res.status(403).json({ success: false, message: 'Access Denied: Patient UHID belongs to another hospital location.' });
                }
            }

            const now = new Date();
            const readDate = b.reading_date || getHospitalLocalDate(now);
            const readTime = b.reading_time || getHospitalLocalTime(now);
            const nurse = b.recorded_by || 'STAFF NURSE';

            const evalResult = evaluateVitals(b);

            const insRes = await d.run(`
                INSERT INTO nursing_vital_signs (
                    ipd_number, opd_number, uhid, reading_date, reading_time,
                    blood_pressure_systolic, blood_pressure_diastolic, pulse_rate,
                    temperature, respiratory_rate, spo2, weight_kg, height_cm, blood_sugar,
                    is_abnormal, abnormal_flags, clinical_notes, recorded_by, location_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                validatedIpd, b.opd_number || null, validatedUhid, readDate, readTime,
                b.blood_pressure_systolic ? parseInt(b.blood_pressure_systolic, 10) : null,
                b.blood_pressure_diastolic ? parseInt(b.blood_pressure_diastolic, 10) : null,
                b.pulse_rate ? parseInt(b.pulse_rate, 10) : null,
                b.temperature ? parseFloat(b.temperature) : null,
                b.respiratory_rate ? parseInt(b.respiratory_rate, 10) : null,
                b.spo2 ? parseInt(b.spo2, 10) : null,
                b.weight_kg ? parseFloat(b.weight_kg) : null,
                b.height_cm ? parseFloat(b.height_cm) : null,
                b.blood_sugar ? parseFloat(b.blood_sugar) : null,
                evalResult.is_abnormal, evalResult.abnormal_flags,
                b.clinical_notes || '', nurse, locId
            ]);

            await logAudit(nurse, 'RECORD_VITALS', 'VITALS', insRes.lastID, b.ipd_number || b.uhid, `Recorded vitals. Abnormal: ${evalResult.is_abnormal ? evalResult.abnormal_flags : 'Normal'}`, locId);

            // Automatic Task Completion: check whether this reading satisfies an associated task
            let completedTask = null;
            try {
                let candidateTask = null;
                if (b.task_id) {
                    candidateTask = await d.get(`
                        SELECT id, task_no, task_type, ipd_number, status
                        FROM nursing_tasks
                        WHERE id = ? AND ipd_number = ? AND status != 'Completed'
                          AND (
                              LOWER(task_type) LIKE '%vital%' OR
                              LOWER(task_description) LIKE '%vital%'
                          )
                    `, [b.task_id, validatedIpd]);
                } else if (validatedIpd) {
                    // Match earliest pending vitals task for this patient encounter
                    candidateTask = await d.get(`
                        SELECT id, task_no, task_type, ipd_number, status
                        FROM nursing_tasks
                        WHERE ipd_number = ?
                          AND status = 'Pending'
                          AND (
                              LOWER(task_type) LIKE '%vital%' OR
                              LOWER(task_description) LIKE '%vital%'
                          )
                        ORDER BY due_date ASC, COALESCE(due_time, '00:00') ASC, id ASC
                        LIMIT 1
                    `, [validatedIpd]);
                }

                if (candidateTask) {
                    const completedTimestamp = getHospitalLocalDateTime();
                    const autoNote = `Automatically completed upon recording vital signs (Vitals ID: ${insRes.lastID})`;
                    await d.run(`
                        UPDATE nursing_tasks SET
                            status = 'Completed',
                            completed_at = COALESCE(completed_at, ?),
                            completed_by = COALESCE(completed_by, ?),
                            completion_notes = CASE 
                                WHEN completion_notes IS NOT NULL AND completion_notes != '' 
                                THEN completion_notes || '; ' || ? 
                                ELSE ? 
                            END,
                            related_record_id = ?,
                            related_record_type = 'VITALS'
                        WHERE id = ? AND status != 'Completed'
                    `, [
                        completedTimestamp, nurse, autoNote, autoNote, insRes.lastID, candidateTask.id
                    ]);

                    await logAudit(nurse, 'AUTO_COMPLETE_TASK', 'TASK', candidateTask.id, candidateTask.task_no,
                        `Task auto-completed by vital signs record #${insRes.lastID}`, locId);

                    completedTask = {
                        id: candidateTask.id,
                        task_no: candidateTask.task_no,
                        task_type: candidateTask.task_type
                    };
                }
            } catch (taskErr) {
                console.error("Auto-complete task error on vitals save:", taskErr.message);
            }

            res.json({
                success: true,
                message: evalResult.is_abnormal ? `Vital signs recorded. ⚠️ ALERT: ${evalResult.abnormal_flags}` : 'Vital signs recorded successfully',
                id: insRes.lastID,
                is_abnormal: evalResult.is_abnormal,
                abnormal_flags: evalResult.abnormal_flags,
                task_completed: !!completedTask,
                completed_task: completedTask
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    };
    router.post('/vitals', handlePostVitals);
    router.post('/vital-signs', handlePostVitals);

    // =========================================================================
    // 5. NURSING CARE PLANS APIS
    // =========================================================================

    router.get('/care-plans', async (req, res) => {
        try {
            const d = db();
            const {
                ipd_number,
                uhid,
                status,
                search,
                department_id,
                department,
                ward,
                date_preset,
                from_date,
                to_date,
                limit = 200
            } = req.query;

            const locId = getReqLocationId(req);
            let query = `
                SELECT cp.*, p.patient_name, a.ward, a.bed_number, a.department_id,
                       d.name as department_name, d.name as department
                FROM nursing_care_plans cp
                JOIN ipd_admissions a ON cp.ipd_number = a.ipd_number
                JOIN patients p ON cp.uhid = p.uhid
                LEFT JOIN departments d ON a.department_id = d.id
                WHERE COALESCE(cp.location_id, a.location_id) = ?
            `;
            const params = [locId];

            if (ipd_number) {
                query += ` AND cp.ipd_number = ?`;
                params.push(ipd_number);
            }
            if (uhid) {
                query += ` AND cp.uhid = ?`;
                params.push(uhid);
            }
            if (status && status !== 'All' && status !== 'All Statuses' && status !== '') {
                query += ` AND cp.status = ?`;
                params.push(status);
            }

            // Department filter
            if (department_id && department_id !== 'All Departments' && department_id !== 'ALL' && department_id !== '') {
                query += ` AND (a.department_id = ? OR d.name = ?)`;
                params.push(department_id, department_id);
            } else if (department && department !== 'All Departments' && department !== 'ALL' && department !== '') {
                query += ` AND (d.name = ? OR a.department_id = ?)`;
                params.push(department, department);
            }

            // Ward filter
            if (ward && ward !== 'All Wards' && ward !== 'ALL' && ward !== '') {
                query += ` AND a.ward = ?`;
                params.push(ward);
            }

            // Date Preset & Custom Date Range filtering (hospital local time)
            const dateRange = computeDateRange(date_preset, from_date, to_date, { futureMonth: true });
            if (dateRange.isInverted) {
                return res.json({ success: true, count: 0, total: 0, care_plans: [] });
            }
            const computedFrom = dateRange.from;
            const computedTo = dateRange.to;

            if (computedFrom) {
                query += ` AND date(COALESCE(cp.start_date, cp.created_at)) >= date(?)`;
                params.push(computedFrom);
            }
            if (computedTo) {
                query += ` AND date(COALESCE(cp.start_date, cp.created_at)) <= date(?)`;
                params.push(computedTo);
            }

            if (search && search.trim()) {
                const s = `%${search.trim()}%`;
                query += ` AND (cp.care_plan_no LIKE ? OR p.patient_name LIKE ? OR cp.uhid LIKE ? OR cp.ipd_number LIKE ? OR cp.identified_need LIKE ? OR cp.goal LIKE ? OR cp.planned_intervention LIKE ?)`;
                params.push(s, s, s, s, s, s, s);
            }

            query += ` ORDER BY COALESCE(cp.start_date, date(cp.created_at)) DESC, cp.id DESC LIMIT ?`;
            params.push(parseInt(limit, 10) || 200);

            const rows = await d.all(query, params);
            res.json({ success: true, count: rows.length, total: rows.length, care_plans: rows });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/care-plans', async (req, res) => {
        try {
            const d = db();
            const b = req.body;
            const need = b.identified_need || b.nursing_need;
            if (!b.ipd_number || !b.uhid || !need || !b.goal) {
                return res.status(400).json({ success: false, message: 'Patient, Identified Need, and Goal are required' });
            }

            const validation = await validateAdmittedPatient(d, b.ipd_number, b.uhid, req);
            if (!validation.valid) {
                return res.status(validation.status).json({ success: false, message: validation.message });
            }
            const adm = validation.admission;
            const locId = getReqLocationId(req);

            const cpNo = await getNextNursingNumber('MGU-NUR-CP-', 'nursing_cp');
            const nowStr = getHospitalLocalDate();
            const nurse = b.created_by || 'STAFF NURSE';

            const insRes = await d.run(`
                INSERT INTO nursing_care_plans (
                    care_plan_no, ipd_number, uhid, identified_need, goal, planned_intervention,
                    frequency, responsible_staff, start_date, review_date, status, evaluation_notes, created_by, location_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                cpNo, b.ipd_number, b.uhid, need, b.goal, b.planned_intervention || '',
                b.frequency || 'Every 4 Hours', b.responsible_staff || nurse,
                b.start_date || nowStr, b.review_date || null, b.status || 'Active',
                b.evaluation_notes || '', nurse, locId
            ]);

            await logAudit(nurse, 'CREATE_CARE_PLAN', 'CARE_PLAN', insRes.lastID, cpNo, `Created care plan for ${b.ipd_number}`, locId);

            res.json({ success: true, message: 'Nursing Care Plan created successfully', care_plan_no: cpNo, id: insRes.lastID });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    const handleCarePlanStatusUpdate = async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const { status, evaluation_notes, username } = req.body;
            const existing = await d.get('SELECT location_id FROM nursing_care_plans WHERE id = ?', [req.params.id]);
            if (!existing) return res.status(404).json({ success: false, message: 'Care Plan not found' });
            if (!isSameLocationRecord(req, existing.location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Care plan belongs to another location.' });
            }
            await d.run(`
                UPDATE nursing_care_plans 
                SET status = ?, evaluation_notes = COALESCE(?, evaluation_notes)
                WHERE id = ?
            `, [status, evaluation_notes, req.params.id]);

            await logAudit(username, 'UPDATE_CARE_PLAN_STATUS', 'CARE_PLAN', req.params.id, '', `Status changed to ${status}`, locId);
            res.json({ success: true, message: `Care Plan status updated to ${status}` });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    };
    router.put('/care-plans/:id/status', handleCarePlanStatusUpdate);
    router.put('/care-plans/:id', handleCarePlanStatusUpdate);

    // =========================================================================
    // 6. NURSING TASKS APIS
    // =========================================================================

    router.get('/task-types', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const rows = await d.all(`
                SELECT DISTINCT task_type 
                FROM nursing_tasks 
                WHERE task_type IS NOT NULL AND TRIM(task_type) != '' AND (location_id = ? OR location_id IS NULL)
                ORDER BY task_type ASC
            `, [locId]);
            const defaultTypes = [
                'Vitals Monitoring',
                'Medication Administration',
                'Wound Dressing',
                'Doctor Round Order',
                'IV Cannula Care',
                'Catheter Care',
                'Hygiene / Sponge',
                'Specimen Collection',
                'Patient Positioning'
            ];
            const existing = rows.map(r => r.task_type);
            const allTypes = [...new Set([...existing, ...defaultTypes])].sort();
            res.json({ success: true, task_types: allTypes });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/tasks', async (req, res) => {
        try {
            const d = db();
            const {
                ipd_number, status, assigned_nurse, priority,
                task_type, search,
                date_preset, from_date, to_date,
                scope = 'active', // 'active' (currently admitted) or 'all' (history)
                patient_status,
                include_discharged,
                limit = 200
            } = req.query;

            const locId = getReqLocationId(req);
            let query = `
                SELECT t.*, p.patient_name, a.ward, a.bed_number, a.status as admission_status
                FROM nursing_tasks t
                JOIN ipd_admissions a ON t.ipd_number = a.ipd_number
                JOIN patients p ON t.uhid = p.uhid
                WHERE COALESCE(t.location_id, a.location_id) = ?
            `;
            const params = [locId];

            // 1. Admission Status Filter: Default to active (currently admitted) patients
            const showAllAdmissions = (scope === 'all' || patient_status === 'all' || include_discharged === 'true');
            if (!showAllAdmissions) {
                query += ` AND a.status = 'Admitted'`;
            }

            // 2. Specific IPD Number
            if (ipd_number) {
                query += ` AND t.ipd_number = ?`;
                params.push(ipd_number);
            }

            // 3. Status Filter
            if (status && status !== 'All' && status !== 'All Statuses' && status !== '') {
                if (status === 'Overdue') {
                    // Task is overdue if not completed or cancelled, and due date/time is in the past
                    query += `
                        AND t.status NOT IN ('Completed', 'Cancelled')
                        AND (
                            date(t.due_date) < date('now', 'localtime')
                            OR (date(t.due_date) = date('now', 'localtime') AND time(COALESCE(t.due_time, '23:59')) < time('now', 'localtime'))
                        )
                    `;
                } else {
                    query += ` AND t.status = ?`;
                    params.push(status);
                }
            }

            // 4. Task Type Filter
            if (task_type && task_type !== 'All' && task_type !== 'All Task Types' && task_type !== '') {
                query += ` AND t.task_type = ?`;
                params.push(task_type);
            }

            // 5. Date Preset & Date Range Filter (using local hospital time)
            const dateRange = computeDateRange(date_preset, from_date, to_date);
            if (dateRange.isInverted) {
                return res.json({ success: true, count: 0, total: 0, tasks: [] });
            }
            const computedFrom = dateRange.from;
            const computedTo = dateRange.to;

            const allowedDateFields = ['due_date', 'created_at', 'completed_at'];
            const targetDateField = allowedDateFields.includes(req.query.date_field) ? req.query.date_field : 'due_date';

            if (computedFrom) {
                query += ` AND date(t.${targetDateField}) >= date(?)`;
                params.push(computedFrom);
            }
            if (computedTo) {
                query += ` AND date(t.${targetDateField}) <= date(?)`;
                params.push(computedTo);
            }

            // 6. Assigned Nurse Filter
            if (assigned_nurse) {
                query += ` AND (t.assigned_nurse = ? OR t.assigned_nurse LIKE ?)`;
                params.push(assigned_nurse, `%${assigned_nurse}%`);
            }

            // 7. Priority Filter
            if (priority) {
                query += ` AND t.priority = ?`;
                params.push(priority);
            }

            // 8. Search query (IPD No / Patient Name / UHID / Task No / Description)
            if (search && search.trim()) {
                const s = `%${search.trim()}%`;
                query += ` AND (t.ipd_number LIKE ? OR t.uhid LIKE ? OR p.patient_name LIKE ? OR t.task_no LIKE ? OR t.task_description LIKE ?)`;
                params.push(s, s, s, s, s);
            }

            query += ` ORDER BY CASE t.priority WHEN 'Urgent' THEN 1 WHEN 'High' THEN 2 WHEN 'Normal' THEN 3 ELSE 4 END, t.due_date ASC, COALESCE(t.due_time, '00:00') ASC, t.id DESC LIMIT ?`;
            params.push(parseInt(limit, 10) || 200);

            const rows = await d.all(query, params);
            res.json({ success: true, tasks: rows });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/tasks', async (req, res) => {
        try {
            const d = db();
            const b = req.body;

            if (!b.ipd_number || !b.task_type || !b.task_description) {
                return res.status(400).json({ success: false, message: 'Patient, task type and description are required' });
            }

            const validation = await validateAdmittedPatient(d, b.ipd_number, b.uhid, req);
            if (!validation.valid) {
                return res.status(validation.status).json({ success: false, message: validation.message });
            }
            const patient = validation.admission;
            const locId = getReqLocationId(req);

            const taskNo = await getNextNursingNumber('MGU-NUR-TSK-', 'nursing_task');
            const nowStr = getHospitalLocalDate();
            const nurse = b.created_by || 'STAFF NURSE';

            const insRes = await d.run(`
                INSERT INTO nursing_tasks (
                    task_no, ipd_number, uhid, ward, bed_number, task_type, task_description,
                    assigned_nurse, due_date, due_time, priority, status, created_by, location_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)
            `, [
                taskNo, b.ipd_number, patient.uhid, patient.ward || '', patient.bed_number || '',
                b.task_type, b.task_description, b.assigned_nurse || nurse,
                b.due_date || nowStr, b.due_time || '12:00', b.priority || 'Normal', nurse, locId
            ]);

            await logAudit(nurse, 'CREATE_TASK', 'TASK', insRes.lastID, taskNo, `Created task ${b.task_type} for ${b.ipd_number}`, locId);

            res.json({ success: true, message: 'Nursing task scheduled successfully', task_no: taskNo, id: insRes.lastID });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.put('/tasks/:id/status', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const { status, completion_notes, completed_by } = req.body;
            const now = getHospitalLocalDateTime();
            const existing = await d.get('SELECT location_id FROM nursing_tasks WHERE id = ?', [req.params.id]);
            if (!existing) return res.status(404).json({ success: false, message: 'Nursing task not found' });
            if (!isSameLocationRecord(req, existing.location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Nursing task belongs to another location.' });
            }

            await d.run(`
                UPDATE nursing_tasks SET
                    status = ?,
                    completion_notes = COALESCE(?, completion_notes),
                    completed_by = CASE WHEN ? = 'Completed' THEN COALESCE(completed_by, ?) ELSE completed_by END,
                    completed_at = CASE WHEN ? = 'Completed' THEN COALESCE(completed_at, ?) ELSE completed_at END
                WHERE id = ?
            `, [
                status, completion_notes || null, status, completed_by || 'STAFF NURSE',
                status, now, req.params.id
            ]);

            await logAudit(completed_by, 'UPDATE_TASK_STATUS', 'TASK', req.params.id, '', `Task status changed to ${status}`, locId);
            res.json({ success: true, message: `Task status updated to ${status}` });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 7. NURSING MEDICINE REQUESTS APIS (DOCTOR REVIEW BRIDGE)
    // =========================================================================

    router.get('/medicine-requests', async (req, res) => {
        try {
            const d = db();
            const {
                search,
                department_id,
                department,
                ward,
                date_preset,
                from_date,
                to_date,
                startDate,
                endDate,
                ipd_number,
                status,
                limit = 200
            } = req.query;

            // Date computation using hospital local time
            const dateRange = computeDateRange(date_preset, from_date || startDate, to_date || endDate);
            if (dateRange.isInverted) {
                return res.json({ success: true, count: 0, total: 0, requests: [] });
            }
            const computedFrom = dateRange.from;
            const computedTo = dateRange.to;

            const locId = getReqLocationId(req);
            let query = `
                SELECT r.*,
                       COALESCE(r.reviewed_by_doctor_name, '') as approved_by,
                       p.patient_name,
                       a.department_id,
                       d.name as department_name,
                       d.name as department
                FROM nursing_medicine_requests r
                JOIN patients p ON r.uhid = p.uhid
                LEFT JOIN ipd_admissions a ON r.ipd_number = a.ipd_number
                LEFT JOIN departments d ON a.department_id = d.id
                WHERE COALESCE(r.location_id, a.location_id, p.location_id) = ?
            `;
            const params = [locId];

            if (ipd_number) {
                query += ` AND r.ipd_number = ?`;
                params.push(ipd_number);
            }

            if (status && status !== 'All' && status !== 'All Statuses' && status !== '') {
                query += ` AND r.status = ?`;
                params.push(status);
            }

            // Department filter
            const deptParam = (department_id || department || '').trim();
            if (deptParam && deptParam !== 'All Departments' && deptParam !== 'ALL' && deptParam !== '') {
                query += ` AND (a.department_id = ? OR d.name = ?)`;
                params.push(deptParam, deptParam);
            }

            // Ward filter
            if (ward && ward !== 'All Wards' && ward !== 'ALL' && ward !== '') {
                query += ` AND (r.ward = ? OR a.ward = ?)`;
                params.push(ward, ward);
            }

            // Date filter
            if (computedFrom) {
                query += ` AND date(COALESCE(r.request_date, r.created_at)) >= date(?)`;
                params.push(computedFrom);
            }
            if (computedTo) {
                query += ` AND date(COALESCE(r.request_date, r.created_at)) <= date(?)`;
                params.push(computedTo);
            }

            // Search filter (Request No, Patient Name, UHID, IPD Number, Medicine Name)
            const searchTerm = (search || '').trim();
            if (searchTerm) {
                const sLike = `%${searchTerm}%`;
                query += ` AND (
                    r.request_number LIKE ? OR
                    p.patient_name LIKE ? OR
                    r.uhid LIKE ? OR
                    r.ipd_number LIKE ? OR
                    r.id IN (SELECT request_id FROM nursing_medicine_request_items WHERE medicine_name LIKE ?)
                )`;
                params.push(sLike, sLike, sLike, sLike, sLike);
            }

            query += ` ORDER BY r.request_date DESC, r.id DESC LIMIT ?`;
            params.push(parseInt(limit, 10) || 200);

            const rows = await d.all(query, params);

            // Attach item counts and items
            for (const r of rows) {
                const items = await d.all(`SELECT * FROM nursing_medicine_request_items WHERE request_id = ?`, [r.id]);
                r.items = items;
                r.item_count = items.length;
            }

            res.json({
                success: true,
                count: rows.length,
                total: rows.length,
                requests: rows
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/medicine-requests/:id', async (req, res) => {
        try {
            const d = db();
            const reqRow = await d.get(`
                SELECT r.*,
                       COALESCE(r.location_id, p.location_id) as effective_location_id,
                       COALESCE(r.reviewed_by_doctor_name, '') as approved_by,
                       r.reviewed_at as approval_date,
                       r.doctor_review_notes as approval_notes,
                       p.patient_name, p.gender, p.age
                FROM nursing_medicine_requests r
                JOIN patients p ON r.uhid = p.uhid
                WHERE r.id = ?
            `, [req.params.id]);

            if (!reqRow) return res.status(404).json({ success: false, message: 'Request not found' });
            if (!isSameLocationRecord(req, reqRow.effective_location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Medicine request belongs to another hospital location.' });
            }

            const items = await d.all(`SELECT * FROM nursing_medicine_request_items WHERE request_id = ?`, [reqRow.id]);
            res.json({ success: true, request: reqRow, items });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Autocomplete Medicine Search with Authoritative Pharmacy Stock Availability
    router.get('/medicines/search', async (req, res) => {
        try {
            const d = db();
            const q = (req.query.q || '').trim();
            const limit = Math.min(parseInt(req.query.limit, 10) || 25, 50);

            let query = `
                SELECT 
                    m.id as medicine_id,
                    m.medicine_code,
                    m.name,
                    m.generic_name,
                    m.category_name,
                    m.manufacturer_name as brand_name,
                    m.strength,
                    m.dosage_form,
                    COALESCE(m.issue_unit, 'Tablet') as stock_unit,
                    COALESCE(SUM(
                        CASE 
                            WHEN b.status = 'Active' 
                                 AND date(b.expiry_date) >= date('now', 'localtime') 
                            THEN MAX(0, b.current_stock - COALESCE(b.reserved_stock, 0))
                            ELSE 0 
                        END
                    ), 0) as available_stock,
                    COUNT(CASE 
                        WHEN b.status = 'Active' 
                             AND date(b.expiry_date) >= date('now', 'localtime') 
                             AND b.current_stock > 0 
                        THEN b.id 
                    END) as active_batch_count,
                    MIN(CASE 
                        WHEN b.status = 'Active' 
                             AND date(b.expiry_date) >= date('now', 'localtime') 
                             AND b.current_stock > 0 
                        THEN b.expiry_date 
                    END) as nearest_expiry
                FROM pharmacy_medicines m
                LEFT JOIN pharmacy_batches b ON m.id = b.medicine_id
                WHERE m.status = 'Active'
            `;
            const params = [];

            if (q) {
                const pattern = `%${q.toLowerCase()}%`;
                const prefix = `${q.toLowerCase()}%`;
                query += `
                    AND (
                        LOWER(m.name) LIKE ? 
                        OR LOWER(m.generic_name) LIKE ? 
                        OR LOWER(m.medicine_code) LIKE ? 
                        OR LOWER(m.manufacturer_name) LIKE ? 
                        OR LOWER(m.strength) LIKE ? 
                        OR LOWER(m.dosage_form) LIKE ?
                    )
                    GROUP BY m.id
                    ORDER BY 
                        CASE 
                            WHEN LOWER(m.name) LIKE ? THEN 1
                            WHEN LOWER(m.name) LIKE ? THEN 2
                            WHEN LOWER(m.generic_name) LIKE ? THEN 3
                            ELSE 4
                        END,
                        m.name ASC
                    LIMIT ?
                `;
                params.push(pattern, pattern, pattern, pattern, pattern, pattern, prefix, pattern, prefix, limit);
            } else {
                query += `
                    GROUP BY m.id
                    ORDER BY m.name ASC
                    LIMIT ?
                `;
                params.push(limit);
            }

            const rows = await d.all(query, params);

            const items = rows.map(r => ({
                medicineId: r.medicine_id,
                medicine_id: r.medicine_id,
                medicineCode: r.medicine_code,
                medicine_code: r.medicine_code,
                name: r.name,
                brandName: r.brand_name || '',
                brand_name: r.brand_name || '',
                genericName: r.generic_name || '',
                generic_name: r.generic_name || '',
                strength: r.strength || '',
                dosageForm: r.dosage_form || 'Tablet',
                dosage_form: r.dosage_form || 'Tablet',
                availableStock: r.available_stock,
                available_stock: r.available_stock,
                stockUnit: r.stock_unit,
                stock_unit: r.stock_unit,
                status: r.available_stock > 0 ? 'Available' : 'Out of Stock',
                activeBatchCount: r.active_batch_count,
                nearestExpiry: r.nearest_expiry || null
            }));

            res.json({
                success: true,
                items,
                total: items.length
            });
        } catch (e) {
            console.error("Nursing medicine search error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/medicine-requests', async (req, res) => {
        try {
            const d = db();
            const b = req.body;

            if (!b.ipd_number || !b.items || !b.items.length) {
                return res.status(400).json({ success: false, message: 'IPD admission and at least one medicine item required' });
            }

            const validation = await validateAdmittedPatient(d, b.ipd_number, b.uhid, req);
            if (!validation.valid) {
                return res.status(validation.status).json({ success: false, message: validation.message });
            }
            const adm = validation.admission;
            const locId = getReqLocationId(req);

            const status = b.status || 'Submitted'; // 'Draft' or 'Submitted'

            // Validate all medicine items
            const validatedItems = [];
            const seenMedIds = new Set();
            for (let i = 0; i < b.items.length; i++) {
                const item = b.items[i];
                if (!item.medicine_name || !item.medicine_name.trim()) {
                    return res.status(400).json({ success: false, message: `Item #${i + 1} has no medicine name specified` });
                }

                const rawQty = item.requested_quantity;
                const qty = Number(rawQty);
                if (!Number.isFinite(qty) || qty <= 0) {
                    return res.status(400).json({ 
                        success: false, 
                        message: `Invalid requested quantity for "${item.medicine_name}". Quantity must be a valid number greater than zero.` 
                    });
                }

                // Integer validation for discrete units
                const discreteForms = ['Tablet', 'Capsule', 'Ampoule', 'Vial', 'Bottle'];
                if (item.dosage_form && discreteForms.includes(item.dosage_form) && !Number.isInteger(qty)) {
                    return res.status(400).json({ 
                        success: false, 
                        message: `Requested quantity for "${item.medicine_name}" (${item.dosage_form}) must be a whole unit (integer).` 
                    });
                }

                // Revalidate medicine against Pharmacy Medicine Master
                let med = null;
                if (item.medicine_id) {
                    med = await d.get('SELECT * FROM pharmacy_medicines WHERE id = ?', [item.medicine_id]);
                }
                if (!med && item.medicine_name) {
                    med = await d.get('SELECT * FROM pharmacy_medicines WHERE name = ? COLLATE NOCASE', [item.medicine_name.trim()]);
                }
                if (!med && item.medicine_name) {
                    med = await d.get('SELECT * FROM pharmacy_medicines WHERE name LIKE ? COLLATE NOCASE', [`%${item.medicine_name.trim()}%`]);
                }

                if (!med) {
                    return res.status(400).json({ 
                        success: false, 
                        message: `Medicine "${item.medicine_name}" was not found in the Pharmacy Medicine Master. Please select a valid medicine from autocomplete suggestions.` 
                    });
                }

                // Check for duplicate medicine in request
                if (seenMedIds.has(med.id)) {
                    return res.status(400).json({
                        success: false,
                        message: `Duplicate medicine detected in request: "${med.name}" is already included. Please combine the quantities into a single item.`
                    });
                }
                seenMedIds.add(med.id);

                // Revalidate real-time eligible stock
                const stockRow = await d.get(`
                    SELECT COALESCE(SUM(
                        CASE 
                            WHEN status = 'Active' AND date(expiry_date) >= date('now', 'localtime') 
                            THEN MAX(0, current_stock - COALESCE(reserved_stock, 0)) 
                            ELSE 0 
                        END
                    ), 0) as available_stock
                    FROM pharmacy_batches 
                    WHERE medicine_id = ?
                `, [med.id]);

                const availableStock = stockRow ? stockRow.available_stock : 0;

                // For Submitted requests, validate that stock is sufficient
                if (status === 'Submitted' && qty > availableStock) {
                    return res.status(400).json({
                        success: false,
                        message: `Available stock has changed or is insufficient for ${med.name}. Current available stock: ${availableStock}. Requested quantity: ${qty}. Please revise the request.`
                    });
                }

                validatedItems.push({
                    medicine_id: med.id,
                    medicine_name: med.name,
                    medicine_code: med.medicine_code,
                    strength: item.strength || med.strength || '',
                    dosage_form: item.dosage_form || med.dosage_form || 'Tablet',
                    requested_quantity: qty,
                    unit: item.unit || med.issue_unit || 'Tablet',
                    instructions: (item.instructions || '').trim(),
                    available_stock: availableStock
                });
            }

            const reqNo = await getNextNursingNumber('MGU-MED-REQ-', 'med_req');
            const now = new Date();
            const reqDate = getHospitalLocalDate(now);
            const reqTime = getHospitalLocalTime(now);
            const nurse = b.requested_by || 'STAFF NURSE';

            await d.run('BEGIN TRANSACTION');
            let reqId = null;
            try {
                const insRes = await d.run(`
                    INSERT INTO nursing_medicine_requests (
                        request_number, ipd_number, uhid, ward, bed_number,
                        attending_doctor_id, attending_doctor_name, request_date, request_time,
                        requested_by, priority, reason_notes, status, location_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `, [
                    reqNo, b.ipd_number, adm.uhid, adm.ward || '', adm.bed_number || '',
                    adm.doctor_id || null, adm.doctor_name || 'Attending Physician',
                    reqDate, reqTime, nurse, b.priority || 'Routine', b.reason_notes || '', status, locId
                ]);

                reqId = insRes.lastID;

                for (const item of validatedItems) {
                    await d.run(`
                        INSERT INTO nursing_medicine_request_items (
                            request_id, medicine_id, medicine_name, medicine_code,
                            strength, dosage_form, requested_quantity, unit, instructions
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    `, [
                        reqId, item.medicine_id, item.medicine_name, item.medicine_code,
                        item.strength, item.dosage_form, item.requested_quantity,
                        item.unit, item.instructions
                    ]);
                }

                await d.run('COMMIT');
            } catch (txErr) {
                try { await d.run('ROLLBACK'); } catch(rbErr) {}
                throw txErr;
            }

            await logAudit(nurse, 'CREATE_MED_REQUEST', 'MED_REQUEST', reqId, reqNo, `Submitted medicine request for ${b.ipd_number} (${validatedItems.length} items)`, locId);

            res.json({
                success: true,
                message: `Medicine request ${status === 'Draft' ? 'saved as Draft' : 'submitted for Doctor review'}`,
                id: reqId,
                request_id: reqId,
                request_number: reqNo,
                items_count: validatedItems.length
            });
        } catch (e) {
            console.error("Save medicine request error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 8. DOCTOR REVIEW REQUESTS APIS
    // =========================================================================

    router.get('/doctor-reviews', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const { ipd_number, status } = req.query;

            let query = `
                SELECT r.*, p.patient_name
                FROM nursing_doctor_review_requests r
                JOIN patients p ON r.uhid = p.uhid
                WHERE COALESCE(r.location_id, p.location_id) = ?
            `;
            const params = [locId];

            if (ipd_number) {
                query += ` AND r.ipd_number = ?`;
                params.push(ipd_number);
            }
            if (status) {
                query += ` AND r.status = ?`;
                params.push(status);
            }

            query += ` ORDER BY r.id DESC LIMIT 50`;
            const rows = await d.all(query, params);
            res.json({ success: true, reviews: rows });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/doctor-reviews', async (req, res) => {
        try {
            const d = db();
            const b = req.body;

            if (!b.ipd_number || !b.reason) {
                return res.status(400).json({ success: false, message: 'IPD number and reason required' });
            }

            const validation = await validateAdmittedPatient(d, b.ipd_number, b.uhid, req);
            if (!validation.valid) {
                return res.status(validation.status).json({ success: false, message: validation.message });
            }
            const adm = validation.admission;
            const locId = getReqLocationId(req);

            const reqNo = await getNextNursingNumber('MGU-DOC-REV-', 'doc_rev');
            const nurse = b.requested_by || 'STAFF NURSE';

            const insRes = await d.run(`
                INSERT INTO nursing_doctor_review_requests (
                    request_no, ipd_number, uhid, doctor_id, doctor_name, ward, bed_number,
                    urgency, reason, status, requested_by, location_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)
            `, [
                reqNo, b.ipd_number, adm.uhid, adm.doctor_id || null, adm.doctor_name || 'Attending Physician',
                adm.ward || '', adm.bed_number || '', b.urgency || 'Routine', b.reason, nurse, locId
            ]);

            await logAudit(nurse, 'REQUEST_DOCTOR_REVIEW', 'DOCTOR_REVIEW', insRes.lastID, reqNo, `Requested doctor review for ${b.ipd_number}. Reason: ${b.reason}`, locId);

            res.json({ success: true, message: 'Doctor review requested successfully', request_no: reqNo, id: insRes.lastID });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 9. SHIFT HANDOVER APIS
    // =========================================================================

    router.get('/handovers', async (req, res) => {
        try {
            const d = db();
            const {
                department_id,
                department,
                ward,
                date_preset,
                from_date,
                to_date,
                startDate,
                endDate,
                date,
                limit = 200
            } = req.query;

            // Date computation using hospital local time
            const dateRange = computeDateRange(date_preset, from_date || startDate || date, to_date || endDate || date);
            if (dateRange.isInverted) {
                return res.json({ success: true, count: 0, total: 0, handovers: [] });
            }
            const computedFrom = dateRange.from;
            const computedTo = dateRange.to;

            const locWhere = sqlLocWhere(req);
            let query = `SELECT * FROM nursing_shift_handovers WHERE 1=1 ${locWhere.clause}`;
            const params = [...locWhere.params];

            const deptParam = (department_id || department || '').trim();
            if (deptParam && deptParam !== 'All Departments' && deptParam !== 'ALL' && deptParam !== '') {
                query += ` AND ward IN (
                    SELECT DISTINCT w.ward
                    FROM (
                        SELECT department_id, ward FROM ipd_admissions WHERE ward IS NOT NULL AND TRIM(ward) != '' ${locWhere.clause}
                        UNION
                        SELECT new_department_id as department_id, new_ward as ward FROM ipd_transfer_history WHERE new_ward IS NOT NULL AND TRIM(new_ward) != '' ${locWhere.clause}
                    ) w
                    LEFT JOIN departments d ON w.department_id = d.id
                    WHERE (w.department_id = ? OR d.name = ?)
                )`;
                params.push(...locWhere.params, ...locWhere.params, deptParam, deptParam);
            }

            // Ward filter
            if (ward && ward !== 'All Wards' && ward !== 'ALL' && ward !== '') {
                query += ` AND ward = ?`;
                params.push(ward);
            }

            // Date filtering
            if (computedFrom) {
                query += ` AND date(COALESCE(handover_date, created_at)) >= date(?)`;
                params.push(computedFrom);
            }
            if (computedTo) {
                query += ` AND date(COALESCE(handover_date, created_at)) <= date(?)`;
                params.push(computedTo);
            }

            query += ` ORDER BY handover_date DESC, id DESC LIMIT ?`;
            params.push(parseInt(limit, 10) || 200);

            const rows = await d.all(query, params);
            res.json({
                success: true,
                count: rows.length,
                total: rows.length,
                handovers: rows
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/handovers', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const b = req.body;

            if (!b.ward || !b.outgoing_shift || !b.incoming_shift) {
                return res.status(400).json({ success: false, message: 'Ward and shifts are required' });
            }

            const hoNo = await getNextNursingNumber('MGU-SFT-HO-', 'shift_ho');
            const nowStr = getHospitalLocalDate();
            const nurse = b.handed_over_by || 'STAFF NURSE';

            const insRes = await d.run(`
                INSERT INTO nursing_shift_handovers (
                    handover_number, handover_date, outgoing_shift, incoming_shift, ward,
                    patient_count, critical_patients_count, general_observations,
                    pending_tasks_summary, pending_reviews_summary, handed_over_by, status, location_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted', ?)
            `, [
                hoNo, b.handover_date || nowStr, b.outgoing_shift, b.incoming_shift, b.ward,
                parseInt(b.patient_count, 10) || 0, parseInt(b.critical_patients_count, 10) || 0,
                b.general_observations || '', b.pending_tasks_summary || '',
                b.pending_reviews_summary || '', nurse, locId
            ]);

            await logAudit(nurse, 'SUBMIT_SHIFT_HANDOVER', 'HANDOVER', insRes.lastID, hoNo, `Submitted handover for ${b.ward} (${b.outgoing_shift} to ${b.incoming_shift})`, locId);

            res.json({ success: true, message: 'Shift handover submitted successfully', handover_number: hoNo, id: insRes.lastID });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/handovers/:id/acknowledge', async (req, res) => {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const existing = await d.get('SELECT location_id FROM nursing_shift_handovers WHERE id = ?', [req.params.id]);
            if (!existing) return res.status(404).json({ success: false, message: 'Shift handover not found' });
            if (!isSameLocationRecord(req, existing.location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Shift handover belongs to another hospital location.' });
            }
            const nurse = req.body.received_by || 'INCOMING NURSE';
            const now = new Date().toISOString();

            await d.run(`
                UPDATE nursing_shift_handovers SET
                    status = 'Acknowledged',
                    received_by = ?,
                    received_at = ?
                WHERE id = ?
            `, [nurse, now, req.params.id]);

            await logAudit(nurse, 'ACKNOWLEDGE_HANDOVER', 'HANDOVER', req.params.id, '', `Acknowledged shift handover`, locId);
            res.json({ success: true, message: 'Shift handover acknowledged successfully' });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 10. NURSING REPORTS APIS
    // =========================================================================

    router.get('/reports/activity', async (req, res) => {
        try {
            const d = db();
            const {
                date_preset,
                from_date,
                to_date,
                startDate,
                endDate,
                activity_type,
                type,
                ward,
                limit = 500
            } = req.query;

            // Date computation using hospital local time
            const dateRange = computeDateRange(date_preset, from_date || startDate, to_date || endDate);
            if (dateRange.isInverted) {
                return res.json({ success: true, count: 0, total: 0, activities: [] });
            }
            const computedFrom = dateRange.from;
            const computedTo = dateRange.to;

            const requestedType = (activity_type || type || '').trim();
            const typeNorm = requestedType.toLowerCase();

            const includeAssessments = !requestedType || typeNorm === 'all' || typeNorm === 'all activities' || typeNorm === 'assessment';
            const includeTasks = !requestedType || typeNorm === 'all' || typeNorm === 'all activities' || typeNorm === 'nursing task' || typeNorm === 'task';
            const includeMedRequests = !requestedType || typeNorm === 'all' || typeNorm === 'all activities' || typeNorm === 'medicine request' || typeNorm === 'medicine_request';

            const subqueries = [];
            const params = [];
            const locFilter = buildReportLocationFilter(req, '', req.query.location_scope);

            if (includeAssessments) {
                let q = `
                    SELECT 'Assessment' as activity_type,
                           assessment_no as ref_no,
                           assessment_date as activity_date,
                           assessment_time as activity_time,
                           nurse_name as staff_name,
                           ipd_number,
                           status,
                           chief_complaint as summary,
                           location_id
                    FROM nursing_assessments
                    WHERE 1=1 ${locFilter.clause}
                `;
                params.push(...locFilter.params);
                if (computedFrom) {
                    q += ` AND date(COALESCE(assessment_date, created_at)) >= date(?)`;
                    params.push(computedFrom);
                }
                if (computedTo) {
                    q += ` AND date(COALESCE(assessment_date, created_at)) <= date(?)`;
                    params.push(computedTo);
                }
                subqueries.push(q);
            }

            if (includeTasks) {
                let q = `
                    SELECT 'Nursing Task' as activity_type,
                           task_no as ref_no,
                           due_date as activity_date,
                           due_time as activity_time,
                           assigned_nurse as staff_name,
                           ipd_number,
                           status,
                           task_description as summary,
                           location_id
                    FROM nursing_tasks
                    WHERE 1=1 ${locFilter.clause}
                `;
                params.push(...locFilter.params);
                if (computedFrom) {
                    q += ` AND date(COALESCE(due_date, created_at)) >= date(?)`;
                    params.push(computedFrom);
                }
                if (computedTo) {
                    q += ` AND date(COALESCE(due_date, created_at)) <= date(?)`;
                    params.push(computedTo);
                }
                subqueries.push(q);
            }

            if (includeMedRequests) {
                let q = `
                    SELECT 'Medicine Request' as activity_type,
                           request_number as ref_no,
                           request_date as activity_date,
                           request_time as activity_time,
                           requested_by as staff_name,
                           ipd_number,
                           status,
                           reason_notes as summary,
                           location_id
                    FROM nursing_medicine_requests
                    WHERE 1=1 ${locFilter.clause}
                `;
                params.push(...locFilter.params);
                if (computedFrom) {
                    q += ` AND date(COALESCE(request_date, created_at)) >= date(?)`;
                    params.push(computedFrom);
                }
                if (computedTo) {
                    q += ` AND date(COALESCE(request_date, created_at)) <= date(?)`;
                    params.push(computedTo);
                }
                subqueries.push(q);
            }

            if (subqueries.length === 0) {
                return res.json({ success: true, count: 0, total: 0, activities: [] });
            }

            let fullQuery = subqueries.join(' UNION ALL ') + ` ORDER BY activity_date DESC, ref_no DESC LIMIT ?`;
            params.push(parseInt(limit, 10) || 500);

            const rows = await d.all(fullQuery, params);
            res.json({
                success: true,
                location_scope: locFilter.effectiveScope,
                count: rows.length,
                total: rows.length,
                activities: rows
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 9. NURSING TEST ORDERS & INVESTIGATION MASTER INTEGRATION
    // =========================================================================

    // GET /api/nursing/investigation-master - Catalog of available hospital tests
    router.get('/investigation-master', async (req, res) => {
        try {
            const d = db();
            const { category, search } = req.query;
            let query = `SELECT * FROM investigation_master WHERE status = 'Active'`;
            const params = [];
            if (category && category !== 'All' && category !== '' && category !== 'Investigation') {
                query += ` AND category = ?`;
                params.push(category);
            }
            if (search) {
                query += ` AND (test_name LIKE ? OR test_code LIKE ? OR sub_category LIKE ?)`;
                params.push(`%${search}%`, `%${search}%`, `%${search}%`);
            }
            query += ` ORDER BY category ASC, test_name ASC`;
            const items = await d.all(query, params);
            const categories = ['Investigation', 'Procedure'];
            res.json({ success: true, investigations: items, categories });
        } catch (e) {
            console.error("Fetch Nursing Investigation Master Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // GET /api/nursing/procedure-master - Catalog of available hospital procedures
    router.get('/procedure-master', async (req, res) => {
        try {
            const d = db();
            const { search } = req.query;
            let query = `SELECT id, procedure_code as test_code, procedure_name as test_name, rate as standard_rate, 'Procedure' as category FROM billing_procedure_master WHERE status = 'Active'`;
            const params = [];
            if (search) {
                query += ` AND (procedure_name LIKE ? OR procedure_code LIKE ?)`;
                params.push(`%${search}%`, `%${search}%`);
            }
            query += ` ORDER BY procedure_name ASC`;
            const items = await d.all(query, params);
            res.json({ success: true, procedures: items });
        } catch (e) {
            console.error("Fetch Nursing Procedure Master Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // POST /api/nursing/test-orders - Submit nursing-originated investigation order for admitted inpatient
    router.post('/test-orders', async (req, res) => {
        try {
            const d = db();
            const body = req.body;

            if (!body.uhid || !body.ipd_number) {
                return res.status(400).json({ success: false, message: 'Patient UHID and IPD Admission Number are required.' });
            }
            if (!Array.isArray(body.items) || body.items.length === 0) {
                return res.status(400).json({ success: false, message: 'At least one investigation must be selected.' });
            }

            // Validate that the patient has an active inpatient admission
            const validation = await validateAdmittedPatient(d, body.ipd_number, body.uhid, req);
            if (!validation.valid) {
                return res.status(validation.status).json({ success: false, message: validation.message });
            }
            const admission = validation.admission;
            const locId = getReqLocationId(req);

            // Generate unique test order number using hospital sequence standard
            const orderNo = await getNextNursingNumber('MGU-ORD-', 'test_order');
            const now = new Date();
            const todayStr = getHospitalLocalDate(now);
            const timeStr = getHospitalLocalTime(now);

            // Ordering Nurse details
            const nurseUsername = req.user?.username || body.ordering_nurse || 'Staff Nurse';
            
            // Resolve a valid doctor ID to ensure FOREIGN KEY (doctor_id) REFERENCES doctors(id) is satisfied
            let docRecord = null;
            if (admission.doctor_id) {
                docRecord = await d.get(`SELECT id, name FROM doctors WHERE id = ?`, [admission.doctor_id]);
            }
            if (!docRecord && body.doctor_id) {
                docRecord = await d.get(`SELECT id, name FROM doctors WHERE id = ?`, [body.doctor_id]);
            }
            if (!docRecord && (admission.doctor_name || body.doctor_name)) {
                const docName = admission.doctor_name || body.doctor_name;
                docRecord = await d.get(`SELECT id, name FROM doctors WHERE name LIKE ?`, [`%${docName}%`]);
            }
            if (!docRecord) {
                docRecord = await d.get(`SELECT id, name FROM doctors ORDER BY id ASC LIMIT 1`);
            }
            const doctorId = docRecord ? docRecord.id : (parseInt(admission.doctor_id, 10) || 1);
            const doctorName = admission.doctor_name || body.doctor_name || docRecord?.name || 'Dr. Attending';

            let totalAmount = 0;
            for (const item of body.items) {
                totalAmount += parseFloat(item.rate || 0);
            }

            try { await d.run("ALTER TABLE doctor_test_orders ADD COLUMN order_source TEXT DEFAULT 'Doctor'"); } catch(e) {}

            const resOrder = await d.run(`
                INSERT INTO doctor_test_orders (
                    order_number, encounter_type, opd_number, ipd_number, uhid, patient_name,
                    age, gender, department_id, department_name, doctor_id, doctor_name,
                    order_date, order_time, clinical_notes, status, total_amount, created_by, order_source, location_id
                ) VALUES (?, 'IPD', NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending Billing', ?, ?, 'Nursing', ?)
            `, [
                orderNo,
                body.ipd_number,
                body.uhid,
                admission.patient_name || body.patient_name || '',
                admission.age || body.age || '',
                admission.gender || admission.sex || body.gender || '',
                admission.department_id || null,
                admission.department_name || body.department_name || '',
                doctorId,
                doctorName,
                todayStr,
                timeStr,
                body.clinical_notes || '',
                totalAmount,
                nurseUsername,
                locId
            ]);

            const orderId = resOrder.lastID;

            for (const item of body.items) {
                await d.run(`
                    INSERT INTO doctor_test_order_items (
                        order_id, order_number, test_id, test_code, test_name,
                        category, rate, instructions, billing_status, location_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending Billing', ?)
                `, [
                    orderId,
                    orderNo,
                    parseInt(item.test_id, 10) || 0,
                    item.test_code || '',
                    item.test_name || '',
                    item.category || 'Laboratory',
                    parseFloat(item.rate || 0),
                    item.instructions || body.clinical_notes || '',
                    locId
                ]);
            }

            await logAudit(
                nurseUsername,
                'CREATE_NURSING_TEST_ORDER',
                'TEST_ORDER',
                orderId,
                orderNo,
                `Nurse ${nurseUsername} ordered ${body.items.length} investigation(s) for inpatient ${admission.patient_name} (${body.uhid}, IPD: ${body.ipd_number})`,
                locId
            );

            res.json({
                success: true,
                order_id: orderId,
                order_number: orderNo,
                message: `Nursing Investigation Order ${orderNo} created successfully with ${body.items.length} investigation(s).`
            });
        } catch (e) {
            console.error("Submit Nursing Test Order Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Mount Router
    app.use('/api/nursing', router);
    console.log("✅ Nursing API routes mounted on /api/nursing");
}

module.exports = { initNursingRoutes };
