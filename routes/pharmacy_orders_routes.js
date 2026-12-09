/**
 * MGU HOSPITAL HIMS - PHARMACY MEDICINE ORDERS & PRESCRIPTION INTEGRATION API ROUTES
 * Full integration between Ward Nurse Orders, Doctor Prescriptions, and Pharmacy Management System.
 * Supports unified order listing, detail receipts, doctor approval, and atomic FEFO dispensing.
 */

const express = require('express');
const { requirePermission } = require('../middleware/auth_middleware');
const { getReqLocationId, isSameLocationRecord } = require('../middleware/location_helper');

function initPharmacyOrdersRoutes(app, getDb) {
    const router = express.Router();

    // Module-level and action-level permission enforcement
    router.use(requirePermission(getDb, 'Pharmacy'));
    router.use((req, res, next) => {
        if (['POST'].includes(req.method) && req.user && !req.user.permissions['Save']) {
            return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Save' permission in Pharmacy." });
        }
        if (['PUT', 'PATCH'].includes(req.method) && req.user && !req.user.permissions['Edit']) {
            return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Edit' permission in Pharmacy." });
        }
        next();
    });

    const db = () => {
        const d = getDb();
        if (!d) throw new Error("Database not initialized");
        return d;
    };

    // Helper: Safe Schema Migrations
    async function ensureSchema() {
        const d = getDb();
        if (!d) return;
        try {
            await d.run('ALTER TABLE nursing_medicine_request_items ADD COLUMN issued_quantity INTEGER DEFAULT 0');
        } catch (e) {}
        try {
            await d.run('ALTER TABLE doctor_prescription_items ADD COLUMN issued_quantity INTEGER DEFAULT 0');
        } catch (e) {}
        try {
            await d.run('ALTER TABLE pharmacy_sales ADD COLUMN order_source TEXT');
        } catch (e) {}
        try {
            await d.run('ALTER TABLE pharmacy_sales ADD COLUMN order_id INTEGER');
        } catch (e) {}
        try {
            await d.run('ALTER TABLE pharmacy_sales ADD COLUMN order_number TEXT');
        } catch (e) {}
    }
    setTimeout(() => { ensureSchema().catch(() => {}); }, 1500);

    // Helper: Audit Logger
    async function logAudit(username, action, entityType, entityId, refNo, details) {
        try {
            await db().run(`
                INSERT INTO pharmacy_audit_logs (user_id, username, action, entity_type, entity_id, reference_no, details)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `, [username || 'PHARMACIST', username || 'PHARMACIST', action, entityType, String(entityId || ''), refNo || '', typeof details === 'object' ? JSON.stringify(details) : String(details || '')]);
        } catch (e) {
            console.error("Audit log error:", e.message);
        }
    }

    // Sequence Generator for Receipts & Invoices
    async function getNextReceiptNumber(type = 'PATIENT_SALE') {
        const d = db();
        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        const dateStr = `${yyyy}${mm}${dd}`;
        const prefix = 'MGU-PH-RCP-';
        const seqKey = `RCP_${type}_${dateStr}`;

        let attempts = 0;
        while (attempts < 50) {
            attempts++;
            let seqVal = 1;
            try {
                const res = await d.get(`
                    INSERT INTO pharmacy_sequences (sequence_key, current_value)
                    VALUES (?, 1)
                    ON CONFLICT(sequence_key) DO UPDATE SET current_value = current_value + 1
                    RETURNING current_value
                `, [seqKey]);
                if (res && res.current_value) seqVal = res.current_value;
            } catch (seqErr) {
                const row = await d.get('SELECT current_value FROM pharmacy_sequences WHERE sequence_key = ?', [seqKey]);
                seqVal = row ? row.current_value + 1 : 1;
                await d.run(`
                    INSERT INTO pharmacy_sequences (sequence_key, current_value)
                    VALUES (?, ?)
                    ON CONFLICT(sequence_key) DO UPDATE SET current_value = ?
                `, [seqKey, seqVal, seqVal]);
            }

            const candidate = `${prefix}${dateStr}-${String(seqVal).padStart(6, '0')}`;
            const existing = await d.get('SELECT id FROM pharmacy_payments WHERE receipt_number = ?', [candidate]);
            if (!existing) return candidate;
        }
        return `${prefix}${dateStr}-${Date.now().toString().slice(-6)}`;
    }

    async function getNextInvoiceNumber() {
        const d = db();
        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        const dateStr = `${yyyy}${mm}${dd}`;
        const seqKey = `INV_${dateStr}`;

        let attempts = 0;
        while (attempts < 50) {
            attempts++;
            let seqVal = 1;
            try {
                const res = await d.get(`
                    INSERT INTO pharmacy_sequences (sequence_key, current_value)
                    VALUES (?, 1)
                    ON CONFLICT(sequence_key) DO UPDATE SET current_value = current_value + 1
                    RETURNING current_value
                `, [seqKey]);
                if (res && res.current_value) seqVal = res.current_value;
            } catch (seqErr) {
                const row = await d.get('SELECT current_value FROM pharmacy_sequences WHERE sequence_key = ?', [seqKey]);
                seqVal = row ? row.current_value + 1 : 1;
                await d.run(`
                    INSERT INTO pharmacy_sequences (sequence_key, current_value)
                    VALUES (?, ?)
                    ON CONFLICT(sequence_key) DO UPDATE SET current_value = ?
                `, [seqKey, seqVal, seqVal]);
            }

            const candidate = `PH-INV-${dateStr}-${String(seqVal).padStart(5, '0')}`;
            const existing = await d.get('SELECT id FROM pharmacy_sales WHERE invoice_number = ?', [candidate]);
            if (!existing) return candidate;
        }
        return `PH-INV-${dateStr}-${Date.now().toString().slice(-5)}`;
    }

    // Helper: Estimate amount for medicines using real batch/formulary rates
    async function calculateOrderEstimate(medicinesList) {
        const d = db();
        let gross = 0;
        let taxable = 0;
        let cgst = 0;
        let sgst = 0;
        let total = 0;
        let pricedItems = 0;

        for (const item of medicinesList) {
            let medRate = 0;
            let medGst = 12.0;

            if (item.medicine_id) {
                const med = await d.get('SELECT * FROM pharmacy_medicines WHERE id = ?', [item.medicine_id]);
                if (med) {
                    if (med.gst_rate !== undefined && med.gst_rate !== null) medGst = med.gst_rate;
                    const batch = await d.get(`
                        SELECT sale_rate_per_unit as sale_price FROM pharmacy_batches 
                        WHERE medicine_id = ? AND current_stock > 0 AND expiry_date >= date('now') AND status = 'Active'
                        ORDER BY expiry_date ASC LIMIT 1
                    `, [item.medicine_id]);
                    if (batch && batch.sale_price) {
                        medRate = batch.sale_price;
                    }
                }
            } else if (item.medicine_name) {
                const med = await d.get('SELECT * FROM pharmacy_medicines WHERE name = ? COLLATE NOCASE', [item.medicine_name]);
                if (med) {
                    if (med.gst_rate !== undefined && med.gst_rate !== null) medGst = med.gst_rate;
                    const batch = await d.get(`
                        SELECT sale_rate_per_unit as sale_price FROM pharmacy_batches 
                        WHERE medicine_id = ? AND current_stock > 0 AND expiry_date >= date('now') AND status = 'Active'
                        ORDER BY expiry_date ASC LIMIT 1
                    `, [med.id]);
                    if (batch && batch.sale_price) {
                        medRate = batch.sale_price;
                    }
                }
            }

            const qty = item.requested_quantity || item.quantity || 1;
            if (medRate > 0) {
                pricedItems++;
                const lineGross = medRate * qty;
                const taxPart = (lineGross * medGst) / (100 + medGst);
                const lineTaxable = lineGross - taxPart;
                gross += lineGross;
                taxable += lineTaxable;
                cgst += taxPart / 2;
                sgst += taxPart / 2;
                total += lineGross;
            }
        }

        return {
            gross_amount: Math.round(gross * 100) / 100,
            taxable_amount: Math.round(taxable * 100) / 100,
            cgst_amount: Math.round(cgst * 100) / 100,
            sgst_amount: Math.round(sgst * 100) / 100,
            igst_amount: 0,
            net_amount: Math.round(total * 100) / 100,
            net_payable: Math.round(total * 100) / 100,
            priced_items: pricedItems,
            total_items: medicinesList.length
        };
    }

    // =========================================================================
    // 1. GET ALL ORDERS (UNIFIED VIEW FOR PHARMACY)
    // =========================================================================
    router.get('/orders', async (req, res) => {
        try {
            await ensureSchema();
            const d = db();
            const locId = getReqLocationId(req);
            const {
                source,       // 'ALL', 'WARD_NURSE', 'DOCTOR_RX'
                status,       // 'Pending Approval', 'Approved', 'Pending Dispensing', 'Partially Dispensed', 'Fully Dispensed', 'Cancelled'
                ward,
                bed,
                doctor,
                nurse,
                search,
                date: queryDate,
                startDate,
                endDate
            } = req.query;

            const effStartDate = queryDate || startDate || null;
            const effEndDate = queryDate || endDate || null;

            const orders = [];

            // A. Fetch Ward Nurse Orders (from nursing_medicine_requests)
            if (!source || source === 'ALL' || source === 'WARD_NURSE') {
                let nurseQuery = `
                    SELECT r.id, r.request_number as order_number, r.ipd_number, r.uhid,
                           r.ward, r.bed_number, r.attending_doctor_id as doctor_id,
                           r.attending_doctor_name as doctor_name, r.request_date as order_date,
                           r.request_time as order_time, r.requested_by, r.priority,
                           r.status, r.doctor_review_notes, r.reviewed_by_doctor_name,
                           r.reviewed_at, r.created_at,
                           p.patient_name, p.gender, p.age,
                           'WARD_NURSE' as order_source,
                           'Ward Nurse Order' as order_source_label,
                           'IPD' as patient_type,
                           dpt.name as department_name
                    FROM nursing_medicine_requests r
                    JOIN patients p ON r.uhid = p.uhid
                    LEFT JOIN ipd_admissions a ON r.ipd_number = a.ipd_number
                    LEFT JOIN departments dpt ON a.department_id = dpt.id
                    WHERE COALESCE(r.location_id, a.location_id, p.location_id) = ?
                `;
                const nurseParams = [locId];

                if (ward) {
                    nurseQuery += ` AND (r.ward = ? OR r.ward LIKE ?)`;
                    nurseParams.push(ward, `%${ward}%`);
                }
                if (bed) {
                    nurseQuery += ` AND r.bed_number = ?`;
                    nurseParams.push(bed);
                }
                if (nurse) {
                    nurseQuery += ` AND (r.requested_by = ? OR r.requested_by LIKE ?)`;
                    nurseParams.push(nurse, `%${nurse}%`);
                }
                if (doctor) {
                    nurseQuery += ` AND (r.attending_doctor_name = ? OR r.attending_doctor_name LIKE ?)`;
                    nurseParams.push(doctor, `%${doctor}%`);
                }
                if (effStartDate && effEndDate && effStartDate === effEndDate) {
                    nurseQuery += ` AND date(COALESCE(r.request_date, r.created_at)) = date(?)`;
                    nurseParams.push(effStartDate);
                } else {
                    if (effStartDate) {
                        nurseQuery += ` AND date(COALESCE(r.request_date, r.created_at)) >= date(?)`;
                        nurseParams.push(effStartDate);
                    }
                    if (effEndDate) {
                        nurseQuery += ` AND date(COALESCE(r.request_date, r.created_at)) <= date(?)`;
                        nurseParams.push(effEndDate);
                    }
                }
                if (search) {
                    nurseQuery += ` AND (r.request_number LIKE ? OR r.uhid LIKE ? OR r.ipd_number LIKE ? OR p.patient_name LIKE ?)`;
                    const sTerm = `%${search}%`;
                    nurseParams.push(sTerm, sTerm, sTerm, sTerm);
                }

                // Status mapping for nurse requests
                if (status && status !== 'ALL') {
                    if (status === 'Pending Approval') {
                        nurseQuery += ` AND r.status IN ('Submitted', 'Pending Approval')`;
                    } else if (status === 'Pending Dispensing') {
                        nurseQuery += ` AND r.status = 'Approved'`;
                    } else {
                        nurseQuery += ` AND r.status = ?`;
                        nurseParams.push(status);
                    }
                }

                nurseQuery += ` ORDER BY r.id DESC LIMIT 300`;
                const nurseRows = await d.all(nurseQuery, nurseParams);

                for (const row of nurseRows) {
                    const items = await d.all('SELECT * FROM nursing_medicine_request_items WHERE request_id = ?', [row.id]);
                    row.items = items;
                    row.total_medicines = items.length;
                    row.issued_items_count = items.filter(it => (it.issued_quantity || 0) > 0).length;
                    row.ordered_by = row.requested_by || 'Staff Nurse';
                    row.opd_number = null;

                    // Compute estimated amount
                    const est = await calculateOrderEstimate(items);
                    row.estimated_amount = est.net_amount;
                    row.estimate_summary = est;

                    // Display status mapping
                    if (row.status === 'Submitted') {
                        row.display_status = 'Pending Approval';
                    } else if (row.status === 'Approved') {
                        row.display_status = 'Pending Dispensing';
                    } else {
                        row.display_status = row.status;
                    }

                    orders.push(row);
                }
            }

            // B. Fetch Doctor Prescriptions (from doctor_prescriptions)
            if (!source || source === 'ALL' || source === 'DOCTOR_RX') {
                let rxQuery = `
                    SELECT dp.id, dp.prescription_number as order_number, dp.encounter_type,
                           dp.opd_number, dp.ipd_number, dp.uhid, dp.patient_name,
                           dp.doctor_id, dp.doctor_name, dp.department_id, dp.department_name,
                           dp.prescription_date as order_date, dp.diagnosis, dp.advice_instructions,
                           dp.status, dp.created_by, dp.created_at,
                           p.gender, p.age,
                           'DOCTOR_RX' as order_source,
                           CASE WHEN dp.encounter_type = 'IPD' THEN 'IPD Prescription' ELSE 'Doctor Prescription' END as order_source_label,
                           dp.encounter_type as patient_type
                    FROM doctor_prescriptions dp
                    JOIN patients p ON dp.uhid = p.uhid
                    WHERE COALESCE(dp.location_id, p.location_id) = ?
                `;
                const rxParams = [locId];

                if (doctor) {
                    rxQuery += ` AND (dp.doctor_name = ? OR dp.doctor_name LIKE ?)`;
                    rxParams.push(doctor, `%${doctor}%`);
                }
                if (nurse) {
                    // Doctor prescriptions don't have a nurse requester; exclude when nurse filter is active
                    rxQuery += ` AND 1=0`;
                }
                if (effStartDate && effEndDate && effStartDate === effEndDate) {
                    rxQuery += ` AND date(COALESCE(dp.prescription_date, dp.created_at)) = date(?)`;
                    rxParams.push(effStartDate);
                } else {
                    if (effStartDate) {
                        rxQuery += ` AND date(COALESCE(dp.prescription_date, dp.created_at)) >= date(?)`;
                        rxParams.push(effStartDate);
                    }
                    if (effEndDate) {
                        rxQuery += ` AND date(COALESCE(dp.prescription_date, dp.created_at)) <= date(?)`;
                        rxParams.push(effEndDate);
                    }
                }
                if (search) {
                    rxQuery += ` AND (dp.prescription_number LIKE ? OR dp.uhid LIKE ? OR dp.opd_number LIKE ? OR dp.ipd_number LIKE ? OR dp.patient_name LIKE ?)`;
                    const sTerm = `%${search}%`;
                    rxParams.push(sTerm, sTerm, sTerm, sTerm, sTerm);
                }

                // Exclude Drafts from active pharmacy dispensing queue unless explicitly requested
                if (status && status !== 'ALL') {
                    if (status === 'Pending Dispensing') {
                        rxQuery += ` AND dp.status = 'Submitted'`;
                    } else {
                        rxQuery += ` AND dp.status = ?`;
                        rxParams.push(status);
                    }
                } else {
                    rxQuery += ` AND dp.status != 'Draft'`;
                }

                rxQuery += ` ORDER BY dp.id DESC LIMIT 300`;
                const rxRows = await d.all(rxQuery, rxParams);

                for (const row of rxRows) {
                    // Enrich IPD ward/bed if IPD
                    if (row.encounter_type === 'IPD' && row.ipd_number) {
                        const adm = await d.get('SELECT ward, bed_number FROM ipd_admissions WHERE ipd_number = ? AND location_id = ?', [row.ipd_number, locId]);
                        row.ward = adm ? adm.ward : '';
                        row.bed_number = adm ? adm.bed_number : '';
                    } else {
                        row.ward = '';
                        row.bed_number = '';
                    }

                    // Apply ward filter if specified
                    if (ward && (!row.ward || !row.ward.toLowerCase().includes(ward.toLowerCase()))) {
                        continue;
                    }
                    if (bed && (!row.bed_number || row.bed_number.toLowerCase() !== bed.toLowerCase())) {
                        continue;
                    }

                    const items = await d.all('SELECT * FROM doctor_prescription_items WHERE prescription_id = ?', [row.id]);
                    row.items = items;
                    row.total_medicines = items.length;
                    row.issued_items_count = items.filter(it => (it.issued_quantity || 0) > 0).length;
                    row.ordered_by = row.doctor_name;
                    row.priority = 'Routine';
                    row.order_time = row.created_at ? (row.created_at.split(' ')[1] || '10:00:00') : '10:00:00';
                    row.reviewed_by_doctor_name = row.doctor_name;
                    row.reviewed_at = row.created_at;

                    // Compute estimated amount
                    const est = await calculateOrderEstimate(items);
                    row.estimated_amount = est.net_amount;
                    row.estimate_summary = est;

                    // Display status mapping
                    if (row.status === 'Submitted') {
                        row.display_status = 'Pending Dispensing';
                    } else {
                        row.display_status = row.status;
                    }

                    orders.push(row);
                }
            }

            // Sort merged list by order date DESC, id DESC
            orders.sort((a, b) => {
                const dateA = a.order_date || a.created_at || '';
                const dateB = b.order_date || b.created_at || '';
                return dateB.localeCompare(dateA);
            });

            // Compute Daily Summary Stats for the selected date range
            let statsNurseQuery = `
                SELECT 
                    COUNT(*) as total_nurse,
                    SUM(CASE WHEN r.status IN ('Submitted', 'Pending Approval') THEN 1 ELSE 0 END) as pending_approval,
                    SUM(CASE WHEN r.status = 'Approved' THEN 1 ELSE 0 END) as pending_dispensing,
                    SUM(CASE WHEN r.status = 'Partially Dispensed' THEN 1 ELSE 0 END) as partially_dispensed,
                    SUM(CASE WHEN r.status IN ('Fully Dispensed', 'Completed') THEN 1 ELSE 0 END) as fully_dispensed
                FROM nursing_medicine_requests r
                JOIN patients p ON r.uhid = p.uhid
                WHERE COALESCE(r.location_id, p.location_id) = ?
            `;
            const statsNurseParams = [locId];
            if (effStartDate && effEndDate && effStartDate === effEndDate) {
                statsNurseQuery += ` AND date(COALESCE(r.request_date, r.created_at)) = date(?)`;
                statsNurseParams.push(effStartDate);
            } else {
                if (effStartDate) {
                    statsNurseQuery += ` AND date(COALESCE(r.request_date, r.created_at)) >= date(?)`;
                    statsNurseParams.push(effStartDate);
                }
                if (effEndDate) {
                    statsNurseQuery += ` AND date(COALESCE(r.request_date, r.created_at)) <= date(?)`;
                    statsNurseParams.push(effEndDate);
                }
            }
            const nurseStats = (await d.get(statsNurseQuery, statsNurseParams)) || {};

            let statsRxQuery = `
                SELECT 
                    COUNT(*) as total_doctor,
                    SUM(CASE WHEN dp.status = 'Submitted' THEN 1 ELSE 0 END) as pending_dispensing,
                    SUM(CASE WHEN dp.status = 'Partially Dispensed' THEN 1 ELSE 0 END) as partially_dispensed,
                    SUM(CASE WHEN dp.status IN ('Fully Dispensed', 'Completed') THEN 1 ELSE 0 END) as fully_dispensed
                FROM doctor_prescriptions dp
                JOIN patients p ON dp.uhid = p.uhid
                WHERE dp.status != 'Draft' AND COALESCE(dp.location_id, p.location_id) = ?
            `;
            const statsRxParams = [locId];
            if (effStartDate && effEndDate && effStartDate === effEndDate) {
                statsRxQuery += ` AND date(COALESCE(dp.prescription_date, dp.created_at)) = date(?)`;
                statsRxParams.push(effStartDate);
            } else {
                if (effStartDate) {
                    statsRxQuery += ` AND date(COALESCE(dp.prescription_date, dp.created_at)) >= date(?)`;
                    statsRxParams.push(effStartDate);
                }
                if (effEndDate) {
                    statsRxQuery += ` AND date(COALESCE(dp.prescription_date, dp.created_at)) <= date(?)`;
                    statsRxParams.push(effEndDate);
                }
            }
            const rxStats = (await d.get(statsRxQuery, statsRxParams)) || {};

            const nurseTotal = Number(nurseStats.total_nurse || 0);
            const doctorTotal = Number(rxStats.total_doctor || 0);
            const pendingApp = Number(nurseStats.pending_approval || 0);
            const pendingDisp = Number(nurseStats.pending_dispensing || 0) + Number(rxStats.pending_dispensing || 0);
            const partDisp = Number(nurseStats.partially_dispensed || 0) + Number(rxStats.partially_dispensed || 0);
            const fullDisp = Number(nurseStats.fully_dispensed || 0) + Number(rxStats.fully_dispensed || 0);
            const totalOrders = nurseTotal + doctorTotal;

            const stats = {
                total_orders: totalOrders,
                ward_nurse_orders: nurseTotal,
                doctor_prescriptions: doctorTotal,
                pending_approval: pendingApp,
                pending_dispensing: pendingDisp,
                partially_dispensed: partDisp,
                fully_dispensed: fullDisp
            };

            res.json({
                success: true,
                count: orders.length,
                orders,
                stats,
                date: effStartDate === effEndDate ? effStartDate : null
            });
        } catch (e) {
            console.error("GET /api/pharmacy/orders error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 2. GET ORDER DETAIL (BY SOURCE AND ID)
    // =========================================================================
    router.get('/orders/:source/:id', async (req, res) => {
        try {
            await ensureSchema();
            const d = db();
            const locId = getReqLocationId(req);
            const { source, id } = req.params;

            if (source === 'WARD_NURSE') {
                const header = await d.get(`
                    SELECT r.*, COALESCE(r.location_id, a.location_id, p.location_id) as effective_location_id,
                           r.request_number as order_number, r.request_date as order_date, r.request_time as order_time,
                           p.patient_name, p.gender, p.age, p.phone,
                           'WARD_NURSE' as order_source, 'Ward Nurse Order' as order_source_label,
                           'IPD' as patient_type,
                           dpt.name as department_name, doc.name as doc_full_name
                    FROM nursing_medicine_requests r
                    JOIN patients p ON r.uhid = p.uhid
                    LEFT JOIN ipd_admissions a ON r.ipd_number = a.ipd_number
                    LEFT JOIN departments dpt ON a.department_id = dpt.id
                    LEFT JOIN doctors doc ON a.doctor_id = doc.id
                    WHERE r.id = ? OR r.request_number = ?
                `, [id, id]);

                if (!header) return res.status(404).json({ success: false, message: 'Ward Nurse Order not found' });
                if (!isSameLocationRecord(req, header.effective_location_id)) {
                    return res.status(403).json({ success: false, message: 'Access Denied: Order belongs to a different environment/location.' });
                }

                const rawItems = await d.all('SELECT * FROM nursing_medicine_request_items WHERE request_id = ?', [header.id]);
                const items = [];

                for (const it of rawItems) {
                    const reqQty = it.requested_quantity || 1;
                    const issQty = it.issued_quantity || 0;
                    const pendingQty = Math.max(0, reqQty - issQty);

                    let medId = it.medicine_id;
                    let gstRate = 12.0;

                    if (medId) {
                        const med = await d.get('SELECT * FROM pharmacy_medicines WHERE id = ?', [medId]);
                        if (med && med.gst_rate !== null && med.gst_rate !== undefined) gstRate = med.gst_rate;
                    } else {
                        const med = await d.get('SELECT * FROM pharmacy_medicines WHERE name = ? COLLATE NOCASE', [it.medicine_name]);
                        if (med) {
                            medId = med.id;
                            if (med.gst_rate !== null && med.gst_rate !== undefined) gstRate = med.gst_rate;
                        }
                    }

                    // Available batches (FEFO)
                    let availableBatches = [];
                    if (medId) {
                        availableBatches = await d.all(`
                            SELECT id as batch_id, batch_number, expiry_date, current_stock as available_stock,
                                   mrp_per_unit as mrp, sale_rate_per_unit as sale_price, purchase_rate_per_unit
                            FROM pharmacy_batches
                            WHERE medicine_id = ? AND current_stock > 0 AND expiry_date >= date('now') AND status = 'Active'
                            ORDER BY expiry_date ASC
                        `, [medId]);
                    }

                    const totalStock = availableBatches.reduce((acc, b) => acc + (b.available_stock || 0), 0);
                    const bestPrice = availableBatches.length > 0 ? (availableBatches[0].sale_price || 0) : 0;

                    items.push({
                        id: it.id,
                        medicine_id: medId,
                        medicine_name: it.medicine_name,
                        medicine_code: it.medicine_code,
                        strength: it.strength,
                        dosage_form: it.dosage_form,
                        requested_quantity: reqQty,
                        issued_quantity: issQty,
                        pending_quantity: pendingQty,
                        unit: it.unit || 'Tablet',
                        instructions: it.instructions,
                        available_stock: totalStock,
                        available_batches: availableBatches,
                        rate: bestPrice,
                        mrp: availableBatches.length > 0 ? availableBatches[0].mrp : 0,
                        gst_rate: gstRate,
                        is_stocked: totalStock > 0
                    });
                }

                // Check for linked sales/invoices
                const sales = await d.all(`
                    SELECT * FROM pharmacy_sales
                    WHERE order_source = 'WARD_NURSE' AND order_id = ? AND location_id = ?
                    ORDER BY id DESC
                `, [header.id, locId]);

                const est = await calculateOrderEstimate(rawItems);

                res.json({
                    success: true,
                    order: {
                        ...header,
                        ordered_by: header.requested_by,
                        doctor_name: header.attending_doctor_name,
                        items,
                        sales,
                        financial_summary: est,
                        estimated_financials: est
                    }
                });

            } else if (source === 'DOCTOR_RX') {
                const header = await d.get(`
                    SELECT dp.*, COALESCE(dp.location_id, p.location_id) as effective_location_id,
                           dp.prescription_number as order_number, dp.prescription_date as order_date,
                           p.gender, p.age, p.phone,
                           'DOCTOR_RX' as order_source,
                           CASE WHEN dp.encounter_type = 'IPD' THEN 'IPD Prescription' ELSE 'Doctor Prescription' END as order_source_label,
                           dp.encounter_type as patient_type
                    FROM doctor_prescriptions dp
                    JOIN patients p ON dp.uhid = p.uhid
                    WHERE dp.id = ? OR dp.prescription_number = ?
                `, [id, id]);

                if (!header) return res.status(404).json({ success: false, message: 'Doctor Prescription not found' });
                if (!isSameLocationRecord(req, header.effective_location_id)) {
                    return res.status(403).json({ success: false, message: 'Access Denied: Order belongs to a different environment/location.' });
                }

                // Enrich IPD ward/bed
                if (header.encounter_type === 'IPD' && header.ipd_number) {
                    const adm = await d.get('SELECT ward, bed_number FROM ipd_admissions WHERE ipd_number = ? AND location_id = ?', [header.ipd_number, locId]);
                    header.ward = adm ? adm.ward : '';
                    header.bed_number = adm ? adm.bed_number : '';
                } else {
                    header.ward = '';
                    header.bed_number = '';
                }

                const rawItems = await d.all('SELECT * FROM doctor_prescription_items WHERE prescription_id = ?', [header.id]);
                const items = [];

                for (const it of rawItems) {
                    const reqQty = it.quantity || 1;
                    const issQty = it.issued_quantity || 0;
                    const pendingQty = Math.max(0, reqQty - issQty);

                    let medId = it.medicine_id;
                    let gstRate = 12.0;

                    if (medId) {
                        const med = await d.get('SELECT * FROM pharmacy_medicines WHERE id = ?', [medId]);
                        if (med && med.gst_rate !== null && med.gst_rate !== undefined) gstRate = med.gst_rate;
                    } else {
                        const med = await d.get('SELECT * FROM pharmacy_medicines WHERE name = ? COLLATE NOCASE', [it.medicine_name]);
                        if (med) {
                            medId = med.id;
                            if (med.gst_rate !== null && med.gst_rate !== undefined) gstRate = med.gst_rate;
                        }
                    }

                    // Available batches (FEFO)
                    let availableBatches = [];
                    if (medId) {
                        availableBatches = await d.all(`
                            SELECT id as batch_id, batch_number, expiry_date, current_stock as available_stock,
                                   mrp_per_unit as mrp, sale_rate_per_unit as sale_price, purchase_rate_per_unit
                            FROM pharmacy_batches
                            WHERE medicine_id = ? AND current_stock > 0 AND expiry_date >= date('now') AND status = 'Active'
                            ORDER BY expiry_date ASC
                        `, [medId]);
                    }

                    const totalStock = availableBatches.reduce((acc, b) => acc + (b.available_stock || 0), 0);
                    const bestPrice = availableBatches.length > 0 ? (availableBatches[0].sale_price || 0) : 0;

                    items.push({
                        id: it.id,
                        medicine_id: medId,
                        medicine_name: it.medicine_name,
                        generic_name: it.generic_name,
                        strength: it.strength,
                        dosage_form: it.dosage_form,
                        dose: it.dose,
                        route: it.route,
                        frequency: it.frequency,
                        duration: it.duration,
                        requested_quantity: reqQty,
                        issued_quantity: issQty,
                        pending_quantity: pendingQty,
                        unit: 'Unit',
                        instructions: it.special_instructions,
                        available_stock: totalStock,
                        available_batches: availableBatches,
                        rate: bestPrice,
                        mrp: availableBatches.length > 0 ? availableBatches[0].mrp : 0,
                        gst_rate: gstRate,
                        is_stocked: totalStock > 0
                    });
                }

                // Check for linked sales/invoices
                const sales = await d.all(`
                    SELECT * FROM pharmacy_sales
                    WHERE order_source = 'DOCTOR_RX' AND order_id = ? AND location_id = ?
                    ORDER BY id DESC
                `, [header.id, locId]);

                const est = await calculateOrderEstimate(rawItems);

                res.json({
                    success: true,
                    order: {
                        ...header,
                        ordered_by: header.doctor_name,
                        priority: 'Routine',
                        items,
                        sales,
                        financial_summary: est,
                        estimated_financials: est
                    }
                });

            } else {
                return res.status(400).json({ success: false, message: 'Invalid order source. Must be WARD_NURSE or DOCTOR_RX' });
            }

        } catch (e) {
            console.error("GET /api/pharmacy/orders/:source/:id error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 3. GET AVAILABLE BATCHES FOR AN ORDER'S MEDICINES
    // =========================================================================
    router.get('/orders/:source/:id/batches', async (req, res) => {
        try {
            const d = db();
            const { source, id } = req.params;
            let medicineIds = [];

            if (source === 'WARD_NURSE') {
                const hdr = await d.get('SELECT COALESCE(r.location_id, p.location_id) as effective_location_id FROM nursing_medicine_requests r LEFT JOIN patients p ON r.uhid = p.uhid WHERE r.id = ?', [id]);
                if (hdr && !isSameLocationRecord(req, hdr.effective_location_id)) {
                    return res.status(403).json({ success: false, message: 'Access Denied: Order belongs to a different environment/location.' });
                }
                const items = await d.all('SELECT medicine_id, medicine_name FROM nursing_medicine_request_items WHERE request_id = ?', [id]);
                for (const it of items) {
                    if (it.medicine_id) {
                        medicineIds.push(it.medicine_id);
                    } else {
                        const m = await d.get('SELECT id FROM pharmacy_medicines WHERE name = ? COLLATE NOCASE', [it.medicine_name]);
                        if (m) medicineIds.push(m.id);
                    }
                }
            } else if (source === 'DOCTOR_RX') {
                const hdr = await d.get('SELECT COALESCE(dp.location_id, p.location_id) as effective_location_id FROM doctor_prescriptions dp LEFT JOIN patients p ON dp.uhid = p.uhid WHERE dp.id = ?', [id]);
                if (hdr && !isSameLocationRecord(req, hdr.effective_location_id)) {
                    return res.status(403).json({ success: false, message: 'Access Denied: Prescription belongs to a different environment/location.' });
                }
                const items = await d.all('SELECT medicine_id, medicine_name FROM doctor_prescription_items WHERE prescription_id = ?', [id]);
                for (const it of items) {
                    if (it.medicine_id) {
                        medicineIds.push(it.medicine_id);
                    } else {
                        const m = await d.get('SELECT id FROM pharmacy_medicines WHERE name = ? COLLATE NOCASE', [it.medicine_name]);
                        if (m) medicineIds.push(m.id);
                    }
                }
            }

            if (!medicineIds.length) {
                return res.json({ success: true, batches: [] });
            }

            const placeholders = medicineIds.map(() => '?').join(',');
            const batches = await d.all(`
                SELECT b.id as batch_id, b.id, b.medicine_id, b.batch_number, b.expiry_date,
                       b.current_stock, b.current_stock as available_stock,
                       b.mrp_per_unit, b.mrp_per_unit as mrp,
                       b.sale_rate_per_unit, b.sale_rate_per_unit as sale_price,
                       b.purchase_rate_per_unit, b.status,
                       m.name as medicine_name, m.medicine_code, m.gst_rate
                FROM pharmacy_batches b
                JOIN pharmacy_medicines m ON b.medicine_id = m.id
                WHERE b.medicine_id IN (${placeholders})
                  AND b.current_stock > 0
                  AND b.expiry_date >= date('now')
                  AND b.status = 'Active'
                ORDER BY b.medicine_id, b.expiry_date ASC
            `, medicineIds);

            res.json({ success: true, batches });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 4. ATOMIC MEDICINE DISPENSING & INVOICE GENERATION
    // =========================================================================
    router.post('/orders/:source/:id/dispense', async (req, res) => {
        try {
            await ensureSchema();
            const d = db();
            const locId = getReqLocationId(req);
            const { source, id } = req.params;
            const {
                items,              // array of { item_id, medicine_id, batch_id, issue_quantity, rate, discount_percent }
                payment_mode = 'Cash',
                paid_amount = 0,
                billed_by = 'PHARMACIST',
                notes = ''
            } = req.body;

            if (!items || !Array.isArray(items) || items.length === 0) {
                return res.status(400).json({ success: false, message: 'At least one medicine must be selected for dispensing' });
            }

            // 1. Fetch Order Header & Validate Status
            let order = null;
            let orderNumber = '';
            let patientName = '';
            let uhid = '';
            let opdNumber = null;
            let ipdNumber = null;
            let doctorId = null;
            let doctorName = '';
            let wardBed = '';
            let patientType = 'COUNTER';

            if (source === 'WARD_NURSE') {
                order = await d.get(`
                    SELECT r.*, COALESCE(r.location_id, p.location_id) as effective_location_id
                    FROM nursing_medicine_requests r
                    LEFT JOIN patients p ON r.uhid = p.uhid
                    WHERE r.id = ?
                `, [id]);
                if (!order) return res.status(404).json({ success: false, message: 'Ward Nurse Order not found' });
                if (!isSameLocationRecord(req, order.effective_location_id)) {
                    return res.status(403).json({ success: false, message: 'Access Denied: Order belongs to a different environment/location.' });
                }

                // RULE: Enforce Doctor Approval for Ward Nurse Order!
                if (order.status !== 'Approved' && order.status !== 'Partially Dispensed') {
                    return res.status(403).json({
                        success: false,
                        message: `Cannot dispense order in '${order.status}' status. Ward nurse medicine orders require Doctor Approval before dispensing.`
                    });
                }

                if (order.status === 'Fully Dispensed' || order.status === 'Cancelled' || order.status === 'Rejected') {
                    return res.status(400).json({ success: false, message: `Cannot dispense order with status '${order.status}'` });
                }

                orderNumber = order.request_number;
                uhid = order.uhid;
                ipdNumber = order.ipd_number;
                patientType = 'IPD';
                doctorId = order.attending_doctor_id;
                doctorName = order.attending_doctor_name || '';
                wardBed = `${order.ward || ''} / ${order.bed_number || ''}`.trim();

                const pRow = await d.get('SELECT patient_name FROM patients WHERE uhid = ?', [uhid]);
                patientName = pRow ? pRow.patient_name : 'Inpatient';

            } else if (source === 'DOCTOR_RX') {
                order = await d.get(`
                    SELECT dp.*, COALESCE(dp.location_id, p.location_id) as effective_location_id
                    FROM doctor_prescriptions dp
                    LEFT JOIN patients p ON dp.uhid = p.uhid
                    WHERE dp.id = ?
                `, [id]);
                if (!order) return res.status(404).json({ success: false, message: 'Doctor Prescription not found' });
                if (!isSameLocationRecord(req, order.effective_location_id)) {
                    return res.status(403).json({ success: false, message: 'Access Denied: Prescription belongs to a different environment/location.' });
                }

                if (order.status === 'Draft') {
                    return res.status(403).json({ success: false, message: 'Draft prescriptions cannot be dispensed. Prescribing doctor must submit/authorize first.' });
                }

                if (order.status === 'Fully Dispensed' || order.status === 'Cancelled' || order.status === 'Discontinued') {
                    return res.status(400).json({ success: false, message: `Cannot dispense prescription with status '${order.status}'` });
                }

                orderNumber = order.prescription_number;
                uhid = order.uhid;
                patientName = order.patient_name;
                opdNumber = order.opd_number;
                ipdNumber = order.ipd_number;
                patientType = order.encounter_type || 'OPD';
                doctorId = order.doctor_id;
                doctorName = order.doctor_name;

                if (ipdNumber) {
                    const adm = await d.get('SELECT ward, bed_number FROM ipd_admissions WHERE ipd_number = ? AND location_id = ?', [ipdNumber, locId]);
                    if (adm) wardBed = `${adm.ward || ''} / ${adm.bed_number || ''}`.trim();
                }
            } else {
                return res.status(400).json({ success: false, message: 'Invalid order source' });
            }

            // 2. Validate Items & Check Stock
            const validatedDispenseItems = [];
            for (const itm of items) {
                const issueQty = parseInt(itm.issue_quantity, 10);
                if (isNaN(issueQty) || issueQty <= 0) continue;

                const batch = await d.get(`
                    SELECT *, current_stock as available_stock, sale_rate_per_unit as sale_price, mrp_per_unit as mrp 
                    FROM pharmacy_batches WHERE id = ?
                `, [itm.batch_id]);

                if (!batch) {
                    return res.status(400).json({ success: false, message: `Batch ID ${itm.batch_id} not found` });
                }

                if (batch.status !== 'Active') {
                    return res.status(400).json({ success: false, message: `Batch ${batch.batch_number} is blocked/inactive and cannot be dispensed.` });
                }

                // Check expiry
                const expDate = new Date(batch.expiry_date);
                const today = new Date();
                today.setHours(0,0,0,0);
                if (expDate < today) {
                    return res.status(400).json({ success: false, message: `Batch ${batch.batch_number} has EXPIRED (${batch.expiry_date}) and cannot be dispensed!` });
                }

                // Check available stock
                if (batch.current_stock < issueQty) {
                    return res.status(400).json({
                        success: false,
                        message: `Insufficient stock in batch ${batch.batch_number}. Available: ${batch.current_stock}, Requested to issue: ${issueQty}`
                    });
                }

                // Validate against pending quantity in order
                let pendingQty = 0;
                let medName = '';
                let medCode = '';
                let unit = 'Tablet';

                if (source === 'WARD_NURSE') {
                    const reqItem = await d.get('SELECT * FROM nursing_medicine_request_items WHERE id = ?', [itm.item_id]);
                    if (!reqItem) return res.status(400).json({ success: false, message: `Order item ${itm.item_id} not found` });
                    pendingQty = (reqItem.requested_quantity || 0) - (reqItem.issued_quantity || 0);
                    medName = reqItem.medicine_name;
                    medCode = reqItem.medicine_code;
                    unit = reqItem.unit || 'Tablet';
                } else {
                    const rxItem = await d.get('SELECT * FROM doctor_prescription_items WHERE id = ?', [itm.item_id]);
                    if (!rxItem) return res.status(400).json({ success: false, message: `Prescription item ${itm.item_id} not found` });
                    pendingQty = (rxItem.quantity || 0) - (rxItem.issued_quantity || 0);
                    medName = rxItem.medicine_name;
                    unit = 'Unit';
                }

                if (issueQty > pendingQty) {
                    return res.status(400).json({
                        success: false,
                        message: `Cannot issue ${issueQty} units of ${medName}. Only ${pendingQty} units are pending in this order.`
                    });
                }

                const med = await d.get('SELECT * FROM pharmacy_medicines WHERE id = ?', [batch.medicine_id]);
                const gstRate = (med && med.gst_rate !== null && med.gst_rate !== undefined) ? med.gst_rate : 12.0;
                const rate = parseFloat(itm.rate) || batch.sale_rate_per_unit || batch.mrp_per_unit || 0;
                const discPct = parseFloat(itm.discount_percent) || 0;

                const lineGross = rate * issueQty;
                const lineDisc = (lineGross * discPct) / 100;
                const afterDisc = lineGross - lineDisc;
                const taxPart = (afterDisc * gstRate) / (100 + gstRate);
                const lineTaxable = afterDisc - taxPart;
                const cgst = taxPart / 2;
                const sgst = taxPart / 2;
                const lineTotal = afterDisc;

                validatedDispenseItems.push({
                    item_id: itm.item_id,
                    medicine_id: batch.medicine_id,
                    medicine_code: medCode || (med ? med.medicine_code : ''),
                    medicine_name: medName || (med ? med.name : 'Medicine'),
                    batch_id: batch.id,
                    batch_number: batch.batch_number,
                    expiry_date: batch.expiry_date,
                    quantity: issueQty,
                    unit: unit,
                    rate: rate,
                    mrp: batch.mrp_per_unit,
                    discount_percent: discPct,
                    discount_amount: Math.round(lineDisc * 100) / 100,
                    taxable_amount: Math.round(lineTaxable * 100) / 100,
                    gst_rate: gstRate,
                    cgst_amount: Math.round(cgst * 100) / 100,
                    sgst_amount: Math.round(sgst * 100) / 100,
                    igst_amount: 0,
                    line_total: Math.round(lineTotal * 100) / 100,
                    current_batch_stock: batch.current_stock
                });
            }

            if (validatedDispenseItems.length === 0) {
                return res.status(400).json({ success: false, message: 'Please specify an issue quantity greater than 0 for at least one item.' });
            }

            // 3. Compute Invoice Totals
            let grossAmount = 0;
            let discountAmount = 0;
            let taxableAmount = 0;
            let cgstAmount = 0;
            let sgstAmount = 0;
            let igstAmount = 0;
            let netAmount = 0;

            for (const v of validatedDispenseItems) {
                grossAmount += (v.rate * v.quantity);
                discountAmount += v.discount_amount;
                taxableAmount += v.taxable_amount;
                cgstAmount += v.cgst_amount;
                sgstAmount += v.sgst_amount;
                netAmount += v.line_total;
            }

            grossAmount = Math.round(grossAmount * 100) / 100;
            discountAmount = Math.round(discountAmount * 100) / 100;
            taxableAmount = Math.round(taxableAmount * 100) / 100;
            cgstAmount = Math.round(cgstAmount * 100) / 100;
            sgstAmount = Math.round(sgstAmount * 100) / 100;
            netAmount = Math.round(netAmount * 100) / 100;

            const paid = parseFloat(paid_amount) || 0;
            const balanceAmount = Math.max(0, Math.round((netAmount - paid) * 100) / 100);
            const paymentStatus = balanceAmount === 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Pending');

            // 4. ATOMIC DATABASE TRANSACTION
            await d.run('BEGIN TRANSACTION');

            try {
                const invoiceNumber = await getNextInvoiceNumber();
                const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);

                // Insert into pharmacy_sales
                const saleRes = await d.run(`
                    INSERT INTO pharmacy_sales (
                        invoice_number, sale_date, patient_type, uhid, patient_name,
                        opd_number, ipd_number, doctor_id, doctor_name, ward_bed,
                        prescription_no, gross_amount, discount_amount, taxable_amount,
                        cgst_amount, sgst_amount, igst_amount, round_off, net_amount,
                        paid_amount, balance_amount, payment_mode, payment_status,
                        status, billed_by, order_source, order_id, order_number, location_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Completed', ?, ?, ?, ?, ?)
                `, [
                    invoiceNumber, nowStr, patientType, uhid, patientName,
                    opdNumber, ipdNumber, doctorId, doctorName, wardBed,
                    orderNumber, grossAmount, discountAmount, taxableAmount,
                    cgstAmount, sgstAmount, igstAmount, 0, netAmount,
                    paid, balanceAmount, payment_mode, paymentStatus,
                    billed_by, source, order.id, orderNumber, locId
                ]);

                const saleId = saleRes.lastID;

                // Insert pharmacy_sale_items and update stock
                for (const v of validatedDispenseItems) {
                    await d.run(`
                        INSERT INTO pharmacy_sale_items (
                            sale_id, medicine_id, medicine_code, medicine_name,
                            batch_id, batch_number, expiry_date, quantity, unit,
                            rate, mrp, discount_percent, discount_amount, taxable_amount,
                            gst_rate, cgst_amount, sgst_amount, igst_amount, line_total
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    `, [
                        saleId, v.medicine_id, v.medicine_code, v.medicine_name,
                        v.batch_id, v.batch_number, v.expiry_date, v.quantity, v.unit,
                        v.rate, v.mrp, v.discount_percent, v.discount_amount, v.taxable_amount,
                        v.gst_rate, v.cgst_amount, v.sgst_amount, v.igst_amount, v.line_total
                    ]);

                    // Deduct stock from pharmacy_batches
                    await d.run(`
                        UPDATE pharmacy_batches
                        SET current_stock = current_stock - ?, updated_at = CURRENT_TIMESTAMP
                        WHERE id = ?
                    `, [v.quantity, v.batch_id]);

                    // Record in pharmacy_inventory_ledger
                    const newBal = v.current_batch_stock - v.quantity;
                    await d.run(`
                        INSERT INTO pharmacy_inventory_ledger (
                            medicine_id, batch_id, transaction_type, reference_type, reference_no,
                            reference_id, qty_change, balance_after, unit_rate, notes, created_by
                        ) VALUES (?, ?, 'SALE', 'SALE_INVOICE', ?, ?, ?, ?, ?, ?, ?)
                    `, [
                        v.medicine_id, v.batch_id, invoiceNumber, saleId,
                        -v.quantity, newBal, v.rate, `Dispensed for Order ${orderNumber}`, billed_by
                    ]);

                    // Update issued quantity in the source item table
                    if (source === 'WARD_NURSE') {
                        await d.run(`
                            UPDATE nursing_medicine_request_items
                            SET issued_quantity = COALESCE(issued_quantity, 0) + ?
                            WHERE id = ?
                        `, [v.quantity, v.item_id]);
                    } else {
                        await d.run(`
                            UPDATE doctor_prescription_items
                            SET issued_quantity = COALESCE(issued_quantity, 0) + ?
                            WHERE id = ?
                        `, [v.quantity, v.item_id]);
                    }
                }

                // If paid amount > 0, record in pharmacy_payments with unique receipt_number
                if (paid > 0) {
                    const rcpNo = await getNextReceiptNumber('PATIENT_SALE');
                    await d.run(`
                        INSERT INTO pharmacy_payments (
                            receipt_number, payment_type, reference_type, reference_no, reference_id,
                            party_type, party_id, party_name, amount, payment_mode, transaction_ref,
                            payment_date, notes, received_by, location_id
                        ) VALUES (?, 'PATIENT_SALE', 'SALE_INVOICE', ?, ?, 'PATIENT', ?, ?, ?, ?, '', date('now', 'localtime'), 'Order dispensing invoice payment', ?, ?)
                    `, [rcpNo, invoiceNumber, saleId, uhid || '', patientName, paid, payment_mode, billed_by, locId]);
                }

                // 5. Check if all items in order are now fully dispensed or partially dispensed
                let allFullyIssued = true;
                let anyIssued = false;

                if (source === 'WARD_NURSE') {
                    const allItems = await d.all('SELECT requested_quantity, issued_quantity FROM nursing_medicine_request_items WHERE request_id = ?', [order.id]);
                    for (const ai of allItems) {
                        const req = ai.requested_quantity || 0;
                        const iss = ai.issued_quantity || 0;
                        if (iss < req) allFullyIssued = false;
                        if (iss > 0) anyIssued = true;
                    }

                    const nextStatus = allFullyIssued ? 'Fully Dispensed' : (anyIssued ? 'Partially Dispensed' : order.status);
                    await d.run('UPDATE nursing_medicine_requests SET status = ? WHERE id = ?', [nextStatus, order.id]);

                } else {
                    const allItems = await d.all('SELECT quantity, issued_quantity FROM doctor_prescription_items WHERE prescription_id = ?', [order.id]);
                    for (const ai of allItems) {
                        const req = ai.quantity || 0;
                        const iss = ai.issued_quantity || 0;
                        if (iss < req) allFullyIssued = false;
                        if (iss > 0) anyIssued = true;
                    }

                    const nextStatus = allFullyIssued ? 'Fully Dispensed' : (anyIssued ? 'Partially Dispensed' : order.status);
                    await d.run('UPDATE doctor_prescriptions SET status = ? WHERE id = ?', [nextStatus, order.id]);
                }

                await d.run('COMMIT');

                await logAudit(billed_by, 'DISPENSE_MEDICINE', 'PHARMACY_SALE', saleId, invoiceNumber, `Dispensed ${validatedDispenseItems.length} items for ${orderNumber} (${allFullyIssued ? 'Fully Dispensed' : 'Partially Dispensed'})`);

                res.json({
                    success: true,
                    message: `Medicines dispensed successfully. Invoice ${invoiceNumber} created.`,
                    sale_id: saleId,
                    invoice_number: invoiceNumber,
                    order_status: allFullyIssued ? 'Fully Dispensed' : 'Partially Dispensed',
                    net_amount: netAmount,
                    paid_amount: paid,
                    balance_amount: balanceAmount
                });

            } catch (txErr) {
                await d.run('ROLLBACK');
                throw txErr;
            }

        } catch (e) {
            console.error("POST /api/pharmacy/orders/:source/:id/dispense error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 5. DOCTOR APPROVE / REJECT FROM PHARMACY (WITH DOCTOR CREDENTIALS)
    // =========================================================================
    router.post('/orders/:source/:id/approve', async (req, res) => {
        try {
            const d = db();
            const { source, id } = req.params;
            const { doctor_name = 'Dr. Consultant', doctor_id = 1, notes = 'Approved by Doctor' } = req.body;

            if (source !== 'WARD_NURSE') {
                return res.status(400).json({ success: false, message: 'Doctor prescriptions are already authorized by the prescribing doctor' });
            }

            const reqRow = await d.get(`
                SELECT r.*, COALESCE(r.location_id, p.location_id) as effective_location_id
                FROM nursing_medicine_requests r
                LEFT JOIN patients p ON r.uhid = p.uhid
                WHERE r.id = ?
            `, [id]);
            if (!reqRow) return res.status(404).json({ success: false, message: 'Ward Nurse Order not found' });
            if (!isSameLocationRecord(req, reqRow.effective_location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Order belongs to a different environment/location.' });
            }

            const nowStr = new Date().toISOString();
            await d.run(`
                UPDATE nursing_medicine_requests SET
                    status = 'Approved',
                    reviewed_by_doctor_name = ?,
                    reviewed_by_doctor_id = ?,
                    reviewed_at = ?,
                    doctor_review_notes = ?
                WHERE id = ?
            `, [doctor_name, doctor_id, nowStr, notes, id]);

            await logAudit(doctor_name, 'APPROVE_WARD_ORDER', 'MED_REQUEST', id, reqRow.request_number, `Approved order: ${notes}`);

            res.json({ success: true, message: 'Order approved successfully for pharmacy dispensing', status: 'Approved' });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/orders/:source/:id/reject', async (req, res) => {
        try {
            const d = db();
            const { source, id } = req.params;
            const { doctor_name = 'Dr. Consultant', doctor_id = 1, reason } = req.body;

            if (!reason) {
                return res.status(400).json({ success: false, message: 'Rejection reason is mandatory' });
            }

            if (source !== 'WARD_NURSE') {
                return res.status(400).json({ success: false, message: 'Only Ward Nurse Orders can be rejected via approval workflow' });
            }

            const reqRow = await d.get(`
                SELECT r.*, COALESCE(r.location_id, p.location_id) as effective_location_id
                FROM nursing_medicine_requests r
                LEFT JOIN patients p ON r.uhid = p.uhid
                WHERE r.id = ?
            `, [id]);
            if (!reqRow) return res.status(404).json({ success: false, message: 'Ward Nurse Order not found' });
            if (!isSameLocationRecord(req, reqRow.effective_location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Order belongs to a different environment/location.' });
            }

            const nowStr = new Date().toISOString();
            await d.run(`
                UPDATE nursing_medicine_requests SET
                    status = 'Rejected',
                    reviewed_by_doctor_name = ?,
                    reviewed_by_doctor_id = ?,
                    reviewed_at = ?,
                    doctor_review_notes = ?
                WHERE id = ?
            `, [doctor_name, doctor_id, nowStr, reason, id]);

            await logAudit(doctor_name, 'REJECT_WARD_ORDER', 'MED_REQUEST', id, reqRow.request_number, `Rejected order: ${reason}`);

            res.json({ success: true, message: 'Order rejected', status: 'Rejected' });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Mount on /api/pharmacy
    app.use('/api/pharmacy', router);
    console.log("✅ Pharmacy Orders Integration API routes mounted on /api/pharmacy");
}

module.exports = { initPharmacyOrdersRoutes };
