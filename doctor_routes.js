const express = require('express');
const { createAuthMiddleware, requireRole } = require('./auth_middleware');

function initDoctorRoutes(app, getDb) {
    const router = express.Router();
    const db = () => getDb();

    const auth = createAuthMiddleware(db);
    const doctorOnly = requireRole(['Doctor', 'doctor', 'Physician', 'Consultant', 'Administrator', 'admin']);
    const staffOrDoctor = requireRole(['Doctor', 'doctor', 'Physician', 'Consultant', 'Administrator', 'admin', 'Receptionist', 'reception', 'Nurse', 'nurse', 'Staff', 'staff']);

    // Helper: Generate unique sequence numbers using pharmacy_sequences
    async function getNextDoctorNumber(prefix, key) {
        const d = db();
        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        const dateStr = `${yyyy}${mm}${dd}`;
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
    async function logAudit(username, action, entityType, entityId, refNo, details) {
        try {
            await db().run(`
                INSERT INTO doctor_audit_logs (username, action, entity_type, entity_id, reference_no, details)
                VALUES (?, ?, ?, ?, ?, ?)
            `, [username || 'DOCTOR', action, entityType, String(entityId || ''), refNo || '', typeof details === 'object' ? JSON.stringify(details) : String(details || '')]);
        } catch (e) {
            console.error("Doctor Audit Log Error:", e.message);
        }
    }

    // Date Range & Filtering Helper (Hospital Local Timezone)
    const pad = n => String(n).padStart(2, '0');
    const getHospitalLocalDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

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

    // =========================================================================
    // 1. DOCTOR DASHBOARD APIS
    // =========================================================================

    router.get('/dashboard/stats', async (req, res) => {
        try {
            const d = db();
            const doctorId = req.query.doctor_id ? parseInt(req.query.doctor_id, 10) : null;

            // Target date in hospital local time (defaults to today)
            const targetDateStr = (req.query.date && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date))
                ? req.query.date
                : getHospitalLocalDate(new Date());

            const todayDateStr = getHospitalLocalDate(new Date());
            const isToday = (targetDateStr === todayDateStr);

            // Inclusive start-of-day and exclusive start-of-next-day
            const startOfTarget = `${targetDateStr} 00:00:00`;
            const nextDayObj = new Date(`${targetDateStr}T12:00:00`);
            nextDayObj.setDate(nextDayObj.getDate() + 1);
            const nextDayStr = getHospitalLocalDate(nextDayObj);
            const startOfNextDay = `${nextDayStr} 00:00:00`;

            // 1. OPD Patients registered on the selected date
            const opdTodayRow = await d.get(`
                SELECT COUNT(*) as cnt 
                FROM opd_visits 
                WHERE visit_date = ? 
                   OR (created_at >= ? AND created_at < ?)
            `, [targetDateStr, startOfTarget, startOfNextDay]);
            const todayOpdCount = opdTodayRow ? opdTodayRow.cnt : 0;

            // 2. Doctor Consultations on the selected date
            let myConsultationsRow;
            if (doctorId) {
                myConsultationsRow = await d.get(`
                    SELECT COUNT(*) as cnt 
                    FROM doctor_consultations 
                    WHERE doctor_id = ? 
                      AND (consultation_date = ? OR (created_at >= ? AND created_at < ?))
                `, [doctorId, targetDateStr, startOfTarget, startOfNextDay]);
            } else {
                myConsultationsRow = await d.get(`
                    SELECT COUNT(*) as cnt 
                    FROM doctor_consultations 
                    WHERE consultation_date = ? 
                       OR (created_at >= ? AND created_at < ?)
                `, [targetDateStr, startOfTarget, startOfNextDay]);
            }
            const myConsultationsCount = myConsultationsRow ? myConsultationsRow.cnt : 0;

            // 3. Pending Consultations (OPD visits on the selected date without a submitted consultation)
            let pendingConRow;
            if (doctorId) {
                pendingConRow = await d.get(`
                    SELECT COUNT(*) as cnt 
                    FROM opd_visits ov
                    LEFT JOIN doctor_consultations dc ON ov.opd_number = dc.opd_number AND dc.status = 'Submitted'
                    WHERE (ov.visit_date = ? OR (ov.created_at >= ? AND ov.created_at < ?))
                      AND (ov.doctor_id = ? OR ov.doctor_id IS NULL)
                      AND dc.id IS NULL
                `, [targetDateStr, startOfTarget, startOfNextDay, doctorId]);
            } else {
                pendingConRow = await d.get(`
                    SELECT COUNT(*) as cnt 
                    FROM opd_visits ov
                    LEFT JOIN doctor_consultations dc ON ov.opd_number = dc.opd_number AND dc.status = 'Submitted'
                    WHERE (ov.visit_date = ? OR (ov.created_at >= ? AND ov.created_at < ?))
                      AND dc.id IS NULL
                `, [targetDateStr, startOfTarget, startOfNextDay]);
            }
            const pendingConsultationsCount = pendingConRow ? pendingConRow.cnt : 0;

            // 4. IPD Inpatients:
            // When Today: currently admitted patients.
            // When Historical Date: patients admitted before end of target date who had not been discharged before end of target date.
            let ipdRow;
            if (isToday) {
                ipdRow = await d.get(`SELECT COUNT(*) as cnt FROM ipd_admissions WHERE status = 'Admitted'`);
            } else {
                ipdRow = await d.get(`
                    SELECT COUNT(*) as cnt 
                    FROM ipd_admissions 
                    WHERE admission_date < ? 
                      AND (discharge_date IS NULL OR discharge_date >= ? OR status = 'Admitted')
                `, [startOfNextDay, startOfNextDay]);
            }
            const currentIpdCount = ipdRow ? ipdRow.cnt : 0;

            // 5. Pending Clinical Reviews from Nursing:
            // Retains outstanding unresolved requests, or shows pending requests due on or before target date
            let pendingReviewsRow;
            if (isToday) {
                pendingReviewsRow = await d.get(`SELECT COUNT(*) as cnt FROM nursing_doctor_review_requests WHERE status = 'Pending'`);
            } else {
                pendingReviewsRow = await d.get(`
                    SELECT COUNT(*) as cnt 
                    FROM nursing_doctor_review_requests 
                    WHERE (status = 'Pending' AND requested_at < ?)
                       OR (attended_at >= ? AND requested_at < ?)
                `, [startOfNextDay, startOfNextDay, startOfNextDay]);
            }
            const pendingReviewsCount = pendingReviewsRow ? pendingReviewsRow.cnt : 0;

            // 6. IPD Rounds on the selected date
            let todayRoundsRow;
            if (doctorId) {
                todayRoundsRow = await d.get(`
                    SELECT COUNT(*) as cnt 
                    FROM doctor_progress_notes 
                    WHERE doctor_id = ? 
                      AND (round_date = ? OR (created_at >= ? AND created_at < ?))
                `, [doctorId, targetDateStr, startOfTarget, startOfNextDay]);
            } else {
                todayRoundsRow = await d.get(`
                    SELECT COUNT(*) as cnt 
                    FROM doctor_progress_notes 
                    WHERE round_date = ? 
                       OR (created_at >= ? AND created_at < ?)
                `, [targetDateStr, startOfTarget, startOfNextDay]);
            }
            const todayRoundsCount = todayRoundsRow ? todayRoundsRow.cnt : 0;

            // 7. Draft Prescriptions created on the selected date that remain in draft status
            let draftRxRow;
            if (isToday) {
                draftRxRow = await d.get(`
                    SELECT COUNT(*) as cnt 
                    FROM doctor_prescriptions 
                    WHERE status = 'Draft' 
                      AND (prescription_date = ? OR (created_at >= ? AND created_at < ?))
                `, [targetDateStr, startOfTarget, startOfNextDay]);
            } else {
                draftRxRow = await d.get(`
                    SELECT COUNT(*) as cnt 
                    FROM doctor_prescriptions 
                    WHERE status = 'Draft' 
                      AND (prescription_date = ? OR (created_at >= ? AND created_at < ?))
                `, [targetDateStr, startOfTarget, startOfNextDay]);
            }
            const draftRxCount = draftRxRow ? draftRxRow.cnt : 0;

            // 8. Submitted Prescriptions on the selected date (Submitted, Fully Dispensed, Partially Dispensed)
            const subRxRow = await d.get(`
                SELECT COUNT(*) as cnt 
                FROM doctor_prescriptions 
                WHERE status IN ('Submitted', 'Fully Dispensed', 'Partially Dispensed')
                  AND (prescription_date = ? OR (created_at >= ? AND created_at < ?))
            `, [targetDateStr, startOfTarget, startOfNextDay]);
            const subRxCount = subRxRow ? subRxRow.cnt : 0;

            // 9. Pending Nurse Medicine Requests:
            // Existing nurse-request workflow retains older unresolved requests from pending workload
            let pendingMedReqRow;
            if (isToday) {
                pendingMedReqRow = await d.get(`SELECT COUNT(*) as cnt FROM nursing_medicine_requests WHERE status = 'Submitted'`);
            } else {
                pendingMedReqRow = await d.get(`
                    SELECT COUNT(*) as cnt 
                    FROM nursing_medicine_requests 
                    WHERE (status = 'Submitted' AND (request_date <= ? OR created_at < ?))
                       OR (reviewed_at >= ? AND (request_date <= ? OR created_at < ?))
                `, [targetDateStr, startOfNextDay, startOfNextDay, targetDateStr, startOfNextDay]);
            }
            const pendingMedReqCount = pendingMedReqRow ? pendingMedReqRow.cnt : 0;

            // 10. Completed Consultations on the selected date
            const compConRow = await d.get(`
                SELECT COUNT(*) as cnt 
                FROM doctor_consultations 
                WHERE status = 'Submitted'
                  AND (consultation_date = ? OR (created_at >= ? AND created_at < ?))
            `, [targetDateStr, startOfTarget, startOfNextDay]);
            const completedConsultationsCount = compConRow ? compConRow.cnt : 0;

            res.json({
                success: true,
                date: targetDateStr,
                is_today: isToday,
                stats: {
                    today_opd_patients: todayOpdCount,
                    my_opd_consultations: myConsultationsCount,
                    pending_consultations: pendingConsultationsCount,
                    current_ipd_patients: currentIpdCount,
                    pending_patient_reviews: pendingReviewsCount,
                    today_ipd_rounds: todayRoundsCount,
                    draft_prescriptions: draftRxCount,
                    submitted_prescriptions: subRxCount,
                    pending_nurse_requests: pendingMedReqCount,
                    completed_consultations: completedConsultationsCount
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/dashboard/charts', async (req, res) => {
        try {
            const d = db();
            const targetDateStr = (req.query.date && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date))
                ? req.query.date
                : getHospitalLocalDate(new Date());

            const startOfTarget = `${targetDateStr} 00:00:00`;
            const nextDayObj = new Date(`${targetDateStr}T12:00:00`);
            nextDayObj.setDate(nextDayObj.getDate() + 1);
            const nextDayStr = getHospitalLocalDate(nextDayObj);
            const startOfNextDay = `${nextDayStr} 00:00:00`;

            // 1. OPD Consultations by Department for the selected date
            const deptDist = await d.all(`
                SELECT COALESCE(NULLIF(TRIM(c.department_name), ''), dept.name, ov_dept.name, 'General Medicine') as department,
                       COUNT(c.id) as patient_count
                FROM doctor_consultations c
                LEFT JOIN departments dept ON c.department_id = dept.id
                LEFT JOIN opd_visits ov ON c.opd_number = ov.opd_number
                LEFT JOIN departments ov_dept ON ov.department_id = ov_dept.id
                WHERE c.consultation_date = ? 
                   OR (c.created_at >= ? AND c.created_at < ?)
                GROUP BY department
                ORDER BY patient_count DESC LIMIT 8
            `, [targetDateStr, startOfTarget, startOfNextDay]);

            // 2. Prescription Distribution for the selected date
            const rxDist = await d.all(`
                SELECT status, COUNT(*) as count
                FROM doctor_prescriptions
                WHERE prescription_date = ? 
                   OR (created_at >= ? AND created_at < ?)
                GROUP BY status
                ORDER BY count DESC
            `, [targetDateStr, startOfTarget, startOfNextDay]);

            // 3. Recent Consultations & Rounds (7 days up to selected date)
            const recentActivity = await d.all(`
                SELECT consultation_date as act_date, COUNT(*) as consultations, 0 as rounds
                FROM doctor_consultations
                WHERE consultation_date <= ?
                GROUP BY consultation_date
                ORDER BY consultation_date DESC LIMIT 7
            `, [targetDateStr]);

            res.json({
                success: true,
                date: targetDateStr,
                charts: {
                    department_distribution: deptDist,
                    prescription_distribution: rxDist,
                    recent_activity: recentActivity
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 2. DOCTOR PATIENT LISTS (OPD & IPD)
    // =========================================================================

    // OPD Patient Queue for Doctor
    router.get('/patients/opd', async (req, res) => {
        try {
            const d = db();
            const { search, department_id, department, unit, doctor_id, visit_date, consultation_status, date_preset, from_date, to_date, startDate, endDate, page = 1, limit = 50 } = req.query;
            const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);

            const dateRange = computeDateRange(date_preset, from_date || startDate, to_date || endDate);
            if (dateRange.isInverted) {
                return res.json({
                    success: true,
                    patients: [],
                    pagination: { total: 0, page: parseInt(page, 10), limit: parseInt(limit, 10), pages: 0 }
                });
            }

            let whereClauses = ['1=1'];
            let params = [];

            if (search && search.trim() !== '') {
                whereClauses.push('(ov.opd_number LIKE ? OR ov.uhid LIKE ? OR p.patient_name LIKE ? OR p.phone LIKE ?)');
                const term = `%${search.trim()}%`;
                params.push(term, term, term, term);
            }
            if (department_id && department_id !== 'All Departments' && department_id !== 'ALL') {
                whereClauses.push('(ov.department_id = ? OR dept.name = ?)');
                params.push(department_id, department_id);
            } else if (department && department !== 'All Departments' && department !== 'ALL') {
                whereClauses.push('(ov.department_id = ? OR dept.name = ?)');
                params.push(department, department);
            }
            if (unit && unit !== 'All Units' && unit !== 'ALL') {
                whereClauses.push('(ov.unit = ? OR ov.unit = REPLACE(?, " ", "-") OR REPLACE(ov.unit, "-", " ") = ?)');
                params.push(unit, unit, unit);
            }
            if (doctor_id) {
                whereClauses.push('ov.doctor_id = ?');
                params.push(doctor_id);
            }
            if (visit_date) {
                whereClauses.push('ov.visit_date = ?');
                params.push(visit_date);
            } else {
                if (dateRange.from) {
                    whereClauses.push('ov.visit_date >= ?');
                    params.push(dateRange.from);
                }
                if (dateRange.to) {
                    whereClauses.push('ov.visit_date <= ?');
                    params.push(dateRange.to);
                }
            }
            if (consultation_status === 'Completed') {
                whereClauses.push('dc.id IS NOT NULL');
            } else if (consultation_status === 'Pending') {
                whereClauses.push('dc.id IS NULL');
            }

            const whereSql = whereClauses.join(' AND ');

            const countRow = await d.get(`
                SELECT COUNT(*) as total
                FROM opd_visits ov
                JOIN patients p ON ov.uhid = p.uhid
                LEFT JOIN departments dept ON ov.department_id = dept.id
                LEFT JOIN doctors doc ON ov.doctor_id = doc.id
                LEFT JOIN doctor_consultations dc ON ov.opd_number = dc.opd_number AND dc.status = 'Submitted'
                WHERE ${whereSql}
            `, params);

            const patients = await d.all(`
                SELECT ov.opd_number, ov.uhid, ov.visit_date, ov.visit_time, ov.unit, ov.payment_mode,
                       p.patient_name, p.age, p.gender, p.phone,
                       dept.name as department_name, doc.name as doctor_name,
                       CASE WHEN dc.id IS NOT NULL THEN 'Completed' ELSE 'Pending' END as consultation_status,
                       dc.consultation_no, dc.id as consultation_id
                FROM opd_visits ov
                JOIN patients p ON ov.uhid = p.uhid
                LEFT JOIN departments dept ON ov.department_id = dept.id
                LEFT JOIN doctors doc ON ov.doctor_id = doc.id
                LEFT JOIN doctor_consultations dc ON ov.opd_number = dc.opd_number AND dc.status = 'Submitted'
                WHERE ${whereSql}
                ORDER BY ov.visit_date DESC, ov.visit_time DESC
                LIMIT ? OFFSET ?
            `, [...params, parseInt(limit, 10), offset]);

            res.json({
                success: true,
                patients,
                pagination: {
                    total: countRow ? countRow.total : 0,
                    page: parseInt(page, 10),
                    limit: parseInt(limit, 10),
                    pages: Math.ceil((countRow ? countRow.total : 0) / parseInt(limit, 10))
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 2. DOCTOR PATIENT LISTS (OPD & IPD) & FILTER METADATA
    // =========================================================================

    // Available Departments for Doctor Module Filtering
    router.get('/departments', async (req, res) => {
        try {
            const d = db();
            const departments = await d.all('SELECT id, name FROM departments ORDER BY name ASC');
            res.json({ success: true, departments, data: departments });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Available Units for Doctor OPD Module (Optionally filtered by department_id or department name)
    router.get('/units', async (req, res) => {
        try {
            const d = db();
            const { department_id, department } = req.query;

            let query = `
                SELECT DISTINCT u.unit 
                FROM (
                    SELECT ov.unit, ov.department_id FROM opd_visits ov WHERE ov.unit IS NOT NULL AND TRIM(ov.unit) != ''
                    UNION
                    SELECT ia.unit, ia.department_id FROM ipd_admissions ia WHERE ia.unit IS NOT NULL AND TRIM(ia.unit) != ''
                ) u
                LEFT JOIN departments dept ON u.department_id = dept.id 
                WHERE 1=1
            `;
            let params = [];

            if (department_id && department_id !== 'All Departments' && department_id !== 'ALL') {
                query += ` AND (u.department_id = ? OR dept.name = ?)`;
                params.push(department_id, department_id);
            } else if (department && department !== 'All Departments' && department !== 'ALL') {
                query += ` AND (u.department_id = ? OR dept.name = ?)`;
                params.push(department, department);
            }

            query += ` ORDER BY u.unit ASC`;

            const rows = await d.all(query, params);
            const units = rows.map(r => r.unit).filter(Boolean);
            res.json({ success: true, units, data: units });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Available Wards (Optionally filtered by department_id or department name)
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
                query += ` WHERE department_id = ? OR department_id = (SELECT id FROM departments WHERE name = ?)`;
                params.push(department_id, department_id);
            } else if (department && department !== 'All Departments' && department !== 'ALL') {
                query += ` WHERE department_id = (SELECT id FROM departments WHERE name = ?) OR department_id = ?`;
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

    // IPD Patients for Doctor Rounds
    router.get('/patients/ipd', async (req, res) => {
        try {
            const d = db();
            const { search, ward, department_id, department, doctor_id, status = 'Admitted', date_preset, from_date, to_date, startDate, endDate, page = 1, limit = 20 } = req.query;
            const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);

            const dateRange = computeDateRange(date_preset, from_date || startDate, to_date || endDate);
            if (dateRange.isInverted) {
                return res.json({
                    success: true,
                    patients: [],
                    pagination: { total: 0, page: parseInt(page, 10), limit: parseInt(limit, 10), pages: 0 }
                });
            }

            let whereClauses = ['1=1'];
            let params = [];

            if (status && status !== 'all') {
                whereClauses.push('ia.status = ?');
                params.push(status);
            }
            if (search && search.trim() !== '') {
                whereClauses.push('(ia.ipd_number LIKE ? OR ia.uhid LIKE ? OR p.patient_name LIKE ?)');
                const term = `%${search.trim()}%`;
                params.push(term, term, term);
            }
            if (ward && ward !== 'All Wards' && ward !== 'ALL') {
                whereClauses.push('ia.ward = ?');
                params.push(ward);
            }
            if (department_id && department_id !== 'All Departments' && department_id !== 'ALL') {
                whereClauses.push('(ia.department_id = ? OR dpt.name = ?)');
                params.push(department_id, department_id);
            } else if (department && department !== 'All Departments' && department !== 'ALL') {
                whereClauses.push('(ia.department_id = ? OR dpt.name = ?)');
                params.push(department, department);
            }
            if (doctor_id) {
                whereClauses.push('ia.doctor_id = ?');
                params.push(doctor_id);
            }
            if (dateRange.from) {
                whereClauses.push('date(ia.admission_date) >= date(?)');
                params.push(dateRange.from);
            }
            if (dateRange.to) {
                whereClauses.push('date(ia.admission_date) <= date(?)');
                params.push(dateRange.to);
            }

            const whereSql = whereClauses.join(' AND ');

            const countRow = await d.get(`
                SELECT COUNT(*) as total
                FROM ipd_admissions ia
                JOIN patients p ON ia.uhid = p.uhid
                LEFT JOIN departments dpt ON ia.department_id = dpt.id
                LEFT JOIN doctors doc ON ia.doctor_id = doc.id
                WHERE ${whereSql}
            `, params);

            const patients = await d.all(`
                SELECT ia.ipd_number, ia.uhid, ia.admission_date, substr(ia.admission_date, 12) as admission_time, ia.status as admission_status,
                       ia.provisional_diagnosis as admission_diagnosis,
                       p.patient_name, p.age, p.gender, p.phone,
                       ia.ward, ia.bed_number,
                       ia.department_id,
                       dpt.name as department, dpt.name as department_name,
                       ia.doctor_id,
                       doc.name as attending_doctor, doc.name as doctor_name,
                       (SELECT round_date || ' ' || round_time FROM doctor_progress_notes WHERE ipd_number = ia.ipd_number ORDER BY round_date DESC, round_time DESC LIMIT 1) as last_round_time,
                       (SELECT clinical_status FROM doctor_progress_notes WHERE ipd_number = ia.ipd_number ORDER BY round_date DESC, round_time DESC LIMIT 1) as latest_clinical_status,
                       (SELECT status FROM ipd_discharge_summaries WHERE ipd_number = ia.ipd_number ORDER BY id DESC LIMIT 1) as discharge_summary_status,
                       (SELECT advice_status FROM ipd_discharge_advices WHERE ipd_number = ia.ipd_number ORDER BY id DESC LIMIT 1) as discharge_advice_status,
                       (SELECT advice_no FROM ipd_discharge_advices WHERE ipd_number = ia.ipd_number ORDER BY id DESC LIMIT 1) as discharge_advice_no
                FROM ipd_admissions ia
                JOIN patients p ON ia.uhid = p.uhid
                LEFT JOIN departments dpt ON ia.department_id = dpt.id
                LEFT JOIN doctors doc ON ia.doctor_id = doc.id
                WHERE ${whereSql}
                ORDER BY ia.admission_date DESC
                LIMIT ? OFFSET ?
            `, [...params, parseInt(limit, 10), offset]);

            res.json({
                success: true,
                patients,
                pagination: {
                    total: countRow ? countRow.total : 0,
                    page: parseInt(page, 10),
                    limit: parseInt(limit, 10),
                    pages: Math.ceil((countRow ? countRow.total : 0) / parseInt(limit, 10))
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Patient Comprehensive Clinical History
    router.get('/patients/:uhid/history', async (req, res) => {
        try {
            const d = db();
            const uhid = req.params.uhid;

            const patient = await d.get('SELECT * FROM patients WHERE uhid = ?', [uhid]);
            if (!patient) return res.status(404).json({ success: false, message: 'Patient not found' });

            const consultations = await d.all('SELECT * FROM doctor_consultations WHERE uhid = ? ORDER BY consultation_date DESC, consultation_time DESC', [uhid]);
            const progressNotes = await d.all('SELECT * FROM doctor_progress_notes WHERE uhid = ? ORDER BY round_date DESC, round_time DESC', [uhid]);
            const vitals = await d.all('SELECT * FROM nursing_vital_signs WHERE uhid = ? ORDER BY recorded_date DESC, recorded_time DESC LIMIT 20', [uhid]);
            const assessments = await d.all('SELECT * FROM nursing_assessments WHERE uhid = ? ORDER BY assessment_date DESC LIMIT 10', [uhid]);
            const prescriptions = await d.all(`
                SELECT dp.*, 
                       (SELECT COUNT(*) FROM doctor_prescription_items WHERE prescription_id = dp.id) as item_count
                FROM doctor_prescriptions dp 
                WHERE dp.uhid = ? 
                ORDER BY dp.prescription_date DESC
            `, [uhid]);

            res.json({
                success: true,
                patient,
                history: {
                    consultations,
                    progress_notes: progressNotes,
                    vital_signs: vitals,
                    nursing_assessments: assessments,
                    prescriptions
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 3. DOCTOR CONSULTATIONS (OPD & Encounters)
    // =========================================================================

    router.get('/consultations', async (req, res) => {
        try {
            const d = db();
            const { uhid, opd_number, doctor_id, status, search, department_id, department, ward, date_preset, from_date, to_date, startDate, endDate, page = 1, limit = 20 } = req.query;
            const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);

            const dateRange = computeDateRange(date_preset, from_date || startDate, to_date || endDate);
            if (dateRange.isInverted) {
                return res.json({
                    success: true,
                    consultations: [],
                    pagination: { total: 0, page: parseInt(page, 10), limit: parseInt(limit, 10), pages: 0 }
                });
            }

            let whereClauses = ['1=1'];
            let params = [];

            if (uhid) { whereClauses.push('dc.uhid = ?'); params.push(uhid); }
            if (opd_number) { whereClauses.push('dc.opd_number = ?'); params.push(opd_number); }
            if (doctor_id) { whereClauses.push('dc.doctor_id = ?'); params.push(doctor_id); }
            if (status) { whereClauses.push('dc.status = ?'); params.push(status); }
            if (search && search.trim() !== '') {
                whereClauses.push('(dc.consultation_no LIKE ? OR dc.uhid LIKE ? OR p.patient_name LIKE ? OR dc.diagnosis_description LIKE ?)');
                const term = `%${search.trim()}%`;
                params.push(term, term, term, term);
            }
            if (department_id && department_id !== 'All Departments' && department_id !== 'ALL') {
                whereClauses.push('(dept.id = ? OR dc.department_id = ? OR ov.department_id = ? OR ia.department_id = ? OR dept.name = ? OR dc.department_name = ?)');
                params.push(department_id, department_id, department_id, department_id, department_id, department_id);
            } else if (department && department !== 'All Departments' && department !== 'ALL') {
                whereClauses.push('(dept.name = ? OR dc.department_name = ?)');
                params.push(department, department);
            }
            if (ward && ward !== 'All Wards' && ward !== 'ALL') {
                whereClauses.push('ia.ward = ?');
                params.push(ward);
            }
            if (dateRange.from) {
                whereClauses.push('dc.consultation_date >= ?');
                params.push(dateRange.from);
            }
            if (dateRange.to) {
                whereClauses.push('dc.consultation_date <= ?');
                params.push(dateRange.to);
            }

            const whereSql = whereClauses.join(' AND ');

            const countRow = await d.get(`
                SELECT COUNT(*) as total 
                FROM doctor_consultations dc
                JOIN patients p ON dc.uhid = p.uhid
                LEFT JOIN opd_visits ov ON dc.opd_number = ov.opd_number
                LEFT JOIN ipd_admissions ia ON (
                    (dc.ipd_number IS NOT NULL AND dc.ipd_number = ia.ipd_number)
                    OR (dc.patient_type = 'IPD' AND dc.ipd_number IS NULL AND dc.uhid = ia.uhid AND ia.status = 'Admitted')
                )
                LEFT JOIN departments dept ON (
                    dept.id = COALESCE(dc.department_id, ov.department_id, ia.department_id)
                    OR (COALESCE(dc.department_id, ov.department_id, ia.department_id) IS NULL AND dept.name = dc.department_name)
                )
                WHERE ${whereSql}
            `, params);

            const consultations = await d.all(`
                SELECT dc.*, p.patient_name, p.age, p.gender, p.phone,
                       COALESCE(dept.name, dc.department_name) as department_name,
                       COALESCE(dept.id, dc.department_id, ov.department_id, ia.department_id) as department_id,
                       ia.ward as ward
                FROM doctor_consultations dc
                JOIN patients p ON dc.uhid = p.uhid
                LEFT JOIN opd_visits ov ON dc.opd_number = ov.opd_number
                LEFT JOIN ipd_admissions ia ON (
                    (dc.ipd_number IS NOT NULL AND dc.ipd_number = ia.ipd_number)
                    OR (dc.patient_type = 'IPD' AND dc.ipd_number IS NULL AND dc.uhid = ia.uhid AND ia.status = 'Admitted')
                )
                LEFT JOIN departments dept ON (
                    dept.id = COALESCE(dc.department_id, ov.department_id, ia.department_id)
                    OR (COALESCE(dc.department_id, ov.department_id, ia.department_id) IS NULL AND dept.name = dc.department_name)
                )
                WHERE ${whereSql}
                ORDER BY dc.consultation_date DESC, dc.consultation_time DESC
                LIMIT ? OFFSET ?
            `, [...params, parseInt(limit, 10), offset]);

            res.json({
                success: true,
                consultations,
                pagination: {
                    total: countRow ? countRow.total : 0,
                    page: parseInt(page, 10),
                    limit: parseInt(limit, 10),
                    pages: Math.ceil((countRow ? countRow.total : 0) / parseInt(limit, 10))
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/consultations/:id', async (req, res) => {
        try {
            const d = db();
            const con = await d.get(`
                SELECT dc.*, p.patient_name, p.age, p.gender, p.phone, p.address
                FROM doctor_consultations dc
                JOIN patients p ON dc.uhid = p.uhid
                WHERE dc.id = ? OR dc.consultation_no = ?
            `, [req.params.id, req.params.id]);

            if (!con) return res.status(404).json({ success: false, message: 'Consultation record not found' });
            res.json({ success: true, consultation: con });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/consultations', async (req, res) => {
        try {
            const d = db();
            const b = req.body;

            // Validate mandatory fields
            if (!b.uhid) return res.status(400).json({ success: false, message: 'Patient UHID is required' });
            if (!b.chief_complaint) return res.status(400).json({ success: false, message: 'Chief Complaint is required' });
            if (!b.diagnosis_description) return res.status(400).json({ success: false, message: 'Diagnosis description is required' });

            const doctorName = b.doctor_name || 'Dr. Consultant';
            const doctorId = b.doctor_id ? parseInt(b.doctor_id, 10) : 1;
            const now = new Date();
            const conDate = b.consultation_date || now.toISOString().split('T')[0];
            const conTime = b.consultation_time || now.toTimeString().split(' ')[0];
            const status = b.status === 'Draft' ? 'Draft' : 'Submitted';

            const conNo = await getNextDoctorNumber('MGU-DOC-CON-', 'doctor_consultation');

            const insRes = await d.run(`
                INSERT INTO doctor_consultations (
                    consultation_no, patient_type, opd_number, ipd_number, uhid,
                    doctor_id, doctor_name, department_id, department_name,
                    consultation_date, consultation_time, chief_complaint, history_present_illness,
                    past_medical_history, allergies, clinical_examination, vitals_review,
                    diagnosis_code, diagnosis_description, treatment_plan, investigation_advice,
                    doctor_advice, follow_up_date, additional_notes, status, created_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                conNo, b.patient_type || 'OPD', b.opd_number || null, b.ipd_number || null, b.uhid,
                doctorId, doctorName, b.department_id || null, b.department_name || '',
                conDate, conTime, b.chief_complaint, b.history_present_illness || '',
                b.past_medical_history || '', b.allergies || '', b.clinical_examination || '', b.vitals_review || '',
                b.diagnosis_code || '', b.diagnosis_description, b.treatment_plan || '', b.investigation_advice || '',
                b.doctor_advice || '', b.follow_up_date || null, b.additional_notes || '', status, doctorName
            ]);

            // If follow-up date is provided, auto-create follow up reminder
            if (b.follow_up_date) {
                try {
                    await d.run(`
                        INSERT INTO doctor_follow_ups (uhid, opd_number, ipd_number, doctor_id, doctor_name, follow_up_date, instructions, status)
                        VALUES (?, ?, ?, ?, ?, ?, ?, 'Scheduled')
                    `, [b.uhid, b.opd_number || null, b.ipd_number || null, doctorId, doctorName, b.follow_up_date, b.doctor_advice || '']);
                } catch (fuErr) {
                    console.error("Auto follow-up creation error:", fuErr.message);
                }
            }

            await logAudit(doctorName, 'CREATE_CONSULTATION', 'CONSULTATION', insRes.lastID, conNo, `Consultation ${conNo} for patient ${b.uhid} (${status})`);

            res.json({
                success: true,
                message: `Consultation record ${status.toLowerCase()} successfully`,
                consultation_no: conNo,
                id: insRes.lastID
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.put('/consultations/:id', async (req, res) => {
        try {
            const d = db();
            const b = req.body;
            const conId = req.params.id;

            const existing = await d.get('SELECT * FROM doctor_consultations WHERE id = ?', [conId]);
            if (!existing) return res.status(404).json({ success: false, message: 'Consultation not found' });

            const status = b.status || existing.status;
            const doctorName = b.doctor_name || existing.doctor_name;

            await d.run(`
                UPDATE doctor_consultations SET
                    chief_complaint = COALESCE(?, chief_complaint),
                    history_present_illness = COALESCE(?, history_present_illness),
                    past_medical_history = COALESCE(?, past_medical_history),
                    allergies = COALESCE(?, allergies),
                    clinical_examination = COALESCE(?, clinical_examination),
                    vitals_review = COALESCE(?, vitals_review),
                    diagnosis_code = COALESCE(?, diagnosis_code),
                    diagnosis_description = COALESCE(?, diagnosis_description),
                    treatment_plan = COALESCE(?, treatment_plan),
                    investigation_advice = COALESCE(?, investigation_advice),
                    doctor_advice = COALESCE(?, doctor_advice),
                    follow_up_date = COALESCE(?, follow_up_date),
                    additional_notes = COALESCE(?, additional_notes),
                    status = ?,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [
                b.chief_complaint, b.history_present_illness, b.past_medical_history, b.allergies,
                b.clinical_examination, b.vitals_review, b.diagnosis_code, b.diagnosis_description,
                b.treatment_plan, b.investigation_advice, b.doctor_advice, b.follow_up_date,
                b.additional_notes, status, conId
            ]);

            await logAudit(doctorName, 'UPDATE_CONSULTATION', 'CONSULTATION', conId, existing.consultation_no, `Updated consultation ${existing.consultation_no}`);

            res.json({ success: true, message: 'Consultation updated successfully' });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 4. DOCTOR IPD DAILY ROUNDS & PROGRESS NOTES
    // =========================================================================

    router.get('/progress-notes', async (req, res) => {
        try {
            const d = db();
            const { ipd_number, uhid, doctor_id, round_date, page = 1, limit = 20 } = req.query;
            const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);

            let whereClauses = ['1=1'];
            let params = [];

            if (ipd_number) { whereClauses.push('dpn.ipd_number = ?'); params.push(ipd_number); }
            if (uhid) { whereClauses.push('dpn.uhid = ?'); params.push(uhid); }
            if (doctor_id) { whereClauses.push('dpn.doctor_id = ?'); params.push(doctor_id); }
            if (round_date) { whereClauses.push('dpn.round_date = ?'); params.push(round_date); }

            const whereSql = whereClauses.join(' AND ');

            const countRow = await d.get(`
                SELECT COUNT(*) as total 
                FROM doctor_progress_notes dpn
                JOIN patients p ON dpn.uhid = p.uhid
                WHERE ${whereSql}
            `, params);

            const notes = await d.all(`
                SELECT dpn.*, p.patient_name, p.age, p.gender,
                       w.name as ward, b.bed_number
                FROM doctor_progress_notes dpn
                JOIN patients p ON dpn.uhid = p.uhid
                LEFT JOIN ipd_admissions ia ON dpn.ipd_number = ia.ipd_number
                LEFT JOIN wards w ON ia.ward_id = w.id
                LEFT JOIN beds b ON ia.bed_id = b.id
                WHERE ${whereSql}
                ORDER BY dpn.round_date DESC, dpn.round_time DESC
                LIMIT ? OFFSET ?
            `, [...params, parseInt(limit, 10), offset]);

            res.json({
                success: true,
                progress_notes: notes,
                pagination: {
                    total: countRow ? countRow.total : 0,
                    page: parseInt(page, 10),
                    limit: parseInt(limit, 10),
                    pages: Math.ceil((countRow ? countRow.total : 0) / parseInt(limit, 10))
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/progress-notes/:id', async (req, res) => {
        try {
            const d = db();
            const note = await d.get(`
                SELECT dpn.*, p.patient_name, p.age, p.gender, p.phone,
                w.name as ward, b.bed_number, ia.admission_date
                FROM doctor_progress_notes dpn
                JOIN patients p ON dpn.uhid = p.uhid
                LEFT JOIN ipd_admissions ia ON dpn.ipd_number = ia.ipd_number
                LEFT JOIN wards w ON ia.ward_id = w.id
                LEFT JOIN beds b ON ia.bed_id = b.id
                WHERE dpn.id = ? OR dpn.round_no = ?
            `, [req.params.id, req.params.id]);

            if (!note) return res.status(404).json({ success: false, message: 'Progress note not found' });
            res.json({ success: true, progress_note: note });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/progress-notes', async (req, res) => {
        try {
            const d = db();
            const b = req.body;

            if (!b.ipd_number) return res.status(400).json({ success: false, message: 'IPD Number is required' });
            if (!b.uhid) return res.status(400).json({ success: false, message: 'Patient UHID is required' });
            if (!b.assessment_diagnosis) return res.status(400).json({ success: false, message: 'Clinical assessment / diagnosis is required' });

            const doctorName = b.doctor_name || 'Dr. Attending';
            const doctorId = b.doctor_id ? parseInt(b.doctor_id, 10) : 1;
            const now = new Date();
            const roundDate = b.round_date || now.toISOString().split('T')[0];
            const roundTime = b.round_time || now.toTimeString().split(' ')[0];
            const status = b.status === 'Draft' ? 'Draft' : 'Submitted';

            const roundNo = await getNextDoctorNumber('MGU-DOC-RND-', 'doctor_round');

            const insRes = await d.run(`
                INSERT INTO doctor_progress_notes (
                    round_no, ipd_number, uhid, doctor_id, doctor_name,
                    round_date, round_time, clinical_status, subjective_findings,
                    objective_findings, vitals_summary, assessment_diagnosis,
                    treatment_plan, instructions_for_nurse, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                roundNo, b.ipd_number, b.uhid, doctorId, doctorName,
                roundDate, roundTime, b.clinical_status || 'Stable', b.subjective_findings || '',
                b.objective_findings || '', b.vitals_summary || '', b.assessment_diagnosis,
                b.treatment_plan || '', b.instructions_for_nurse || '', status
            ]);

            // If special instructions for nurse are included, also create a nursing task
            if (b.instructions_for_nurse && status === 'Submitted') {
                try {
                    const taskNo = await getNextDoctorNumber('MGU-NUR-TSK-', 'nursing_task');
                    await d.run(`
                        INSERT INTO nursing_tasks (
                            task_no, ipd_number, uhid, ward, bed_number,
                            task_type, task_description, priority, due_date,
                            due_time, assigned_nurse, status, created_by
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?)
                    `, [
                        taskNo, b.ipd_number, b.uhid, b.ward || '', b.bed_number || '',
                        'Doctor Round Order', b.instructions_for_nurse, 'High',
                        roundDate, roundTime, 'Duty Nurse', doctorName
                    ]);
                } catch (taskErr) {
                    console.error("Auto nurse task creation error:", taskErr.message);
                }
            }

            await logAudit(doctorName, 'CREATE_PROGRESS_NOTE', 'PROGRESS_NOTE', insRes.lastID, roundNo, `Daily round note ${roundNo} for ${b.ipd_number}`);

            res.json({
                success: true,
                message: `Progress note ${status.toLowerCase()} successfully`,
                round_no: roundNo,
                id: insRes.lastID
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 5. DOCTOR PRESCRIPTION MANAGEMENT
    // =========================================================================

    router.get('/prescriptions', async (req, res) => {
        try {
            const d = db();
            const { uhid, encounter_type, doctor_id, status, search, department_id, department, ward, date_preset, from_date, to_date, startDate, endDate, page = 1, limit = 20 } = req.query;
            const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);

            const dateRange = computeDateRange(date_preset, from_date || startDate, to_date || endDate);
            if (dateRange.isInverted) {
                return res.json({
                    success: true,
                    prescriptions: [],
                    pagination: { total: 0, page: parseInt(page, 10), limit: parseInt(limit, 10), pages: 0 }
                });
            }

            let whereClauses = ['1=1'];
            let params = [];

            if (uhid) { whereClauses.push('dp.uhid = ?'); params.push(uhid); }
            if (encounter_type) { whereClauses.push('dp.encounter_type = ?'); params.push(encounter_type); }
            if (doctor_id) { whereClauses.push('dp.doctor_id = ?'); params.push(doctor_id); }
            if (status && status !== 'All Statuses' && status !== 'ALL') { whereClauses.push('dp.status = ?'); params.push(status); }
            if (search && search.trim() !== '') {
                whereClauses.push('(dp.prescription_number LIKE ? OR dp.uhid LIKE ? OR dp.patient_name LIKE ? OR dp.diagnosis LIKE ?)');
                const term = `%${search.trim()}%`;
                params.push(term, term, term, term);
            }
            if (department_id && department_id !== 'All Departments' && department_id !== 'ALL') {
                whereClauses.push('(dept.id = ? OR dp.department_id = ? OR ov.department_id = ? OR ia.department_id = ? OR dept.name = ? OR dp.department_name = ?)');
                params.push(department_id, department_id, department_id, department_id, department_id, department_id);
            } else if (department && department !== 'All Departments' && department !== 'ALL') {
                whereClauses.push('(dept.name = ? OR dp.department_name = ?)');
                params.push(department, department);
            }
            if (ward && ward !== 'All Wards' && ward !== 'ALL') {
                whereClauses.push('ia.ward = ?');
                params.push(ward);
            }
            if (dateRange.from) {
                whereClauses.push('dp.prescription_date >= ?');
                params.push(dateRange.from);
            }
            if (dateRange.to) {
                whereClauses.push('dp.prescription_date <= ?');
                params.push(dateRange.to);
            }

            const whereSql = whereClauses.join(' AND ');

            const countRow = await d.get(`
                SELECT COUNT(*) as total 
                FROM doctor_prescriptions dp
                LEFT JOIN opd_visits ov ON dp.opd_number = ov.opd_number
                LEFT JOIN ipd_admissions ia ON (
                    (dp.ipd_number IS NOT NULL AND dp.ipd_number = ia.ipd_number)
                    OR (dp.encounter_type = 'IPD' AND dp.ipd_number IS NULL AND dp.uhid = ia.uhid AND ia.status = 'Admitted')
                )
                LEFT JOIN departments dept ON (
                    dept.id = COALESCE(dp.department_id, ov.department_id, ia.department_id)
                    OR (COALESCE(dp.department_id, ov.department_id, ia.department_id) IS NULL AND dept.name = dp.department_name)
                )
                WHERE ${whereSql}
            `, params);

            const prescriptions = await d.all(`
                SELECT dp.*, 
                       COALESCE(dept.name, dp.department_name) as department_name,
                       COALESCE(dept.id, dp.department_id, ov.department_id, ia.department_id) as department_id,
                       ia.ward as ward,
                       (SELECT COUNT(*) FROM doctor_prescription_items WHERE prescription_id = dp.id) as item_count
                FROM doctor_prescriptions dp
                LEFT JOIN opd_visits ov ON dp.opd_number = ov.opd_number
                LEFT JOIN ipd_admissions ia ON (
                    (dp.ipd_number IS NOT NULL AND dp.ipd_number = ia.ipd_number)
                    OR (dp.encounter_type = 'IPD' AND dp.ipd_number IS NULL AND dp.uhid = ia.uhid AND ia.status = 'Admitted')
                )
                LEFT JOIN departments dept ON (
                    dept.id = COALESCE(dp.department_id, ov.department_id, ia.department_id)
                    OR (COALESCE(dp.department_id, ov.department_id, ia.department_id) IS NULL AND dept.name = dp.department_name)
                )
                WHERE ${whereSql}
                ORDER BY dp.prescription_date DESC, dp.id DESC
                LIMIT ? OFFSET ?
            `, [...params, parseInt(limit, 10), offset]);

            res.json({
                success: true,
                prescriptions,
                pagination: {
                    total: countRow ? countRow.total : 0,
                    page: parseInt(page, 10),
                    limit: parseInt(limit, 10),
                    pages: Math.ceil((countRow ? countRow.total : 0) / parseInt(limit, 10))
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/prescriptions/:id', async (req, res) => {
        try {
            const d = db();
            const rx = await d.get(`
                SELECT dp.*, 
                       COALESCE(dept.name, dp.department_name) as department_name,
                       COALESCE(dept.id, dp.department_id, ov.department_id, ia.department_id) as department_id,
                       ia.ward as ward,
                       p.age, p.gender, p.phone
                FROM doctor_prescriptions dp
                JOIN patients p ON dp.uhid = p.uhid
                LEFT JOIN opd_visits ov ON dp.opd_number = ov.opd_number
                LEFT JOIN ipd_admissions ia ON (
                    (dp.ipd_number IS NOT NULL AND dp.ipd_number = ia.ipd_number)
                    OR (dp.encounter_type = 'IPD' AND dp.ipd_number IS NULL AND dp.uhid = ia.uhid AND ia.status = 'Admitted')
                )
                LEFT JOIN departments dept ON (
                    dept.id = COALESCE(dp.department_id, ov.department_id, ia.department_id)
                    OR (COALESCE(dp.department_id, ov.department_id, ia.department_id) IS NULL AND dept.name = dp.department_name)
                )
                WHERE dp.id = ? OR dp.prescription_number = ?
            `, [req.params.id, req.params.id]);

            if (!rx) return res.status(404).json({ success: false, message: 'Prescription not found' });

            const items = await d.all('SELECT * FROM doctor_prescription_items WHERE prescription_id = ? ORDER BY id ASC', [rx.id]);

            res.json({
                success: true,
                prescription: {
                    ...rx,
                    items
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Create Doctor Prescription Transactionally
    router.post('/prescriptions', async (req, res) => {
        try {
            const d = db();
            const b = req.body;

            if (!b.uhid) return res.status(400).json({ success: false, message: 'Patient UHID is required' });
            if (!b.items || !Array.isArray(b.items) || b.items.length === 0) {
                return res.status(400).json({ success: false, message: 'At least one medicine item is required' });
            }

            const doctorName = b.doctor_name || 'Dr. Consultant';
            const doctorId = b.doctor_id ? parseInt(b.doctor_id, 10) : 1;
            const rxDate = b.prescription_date || new Date().toISOString().split('T')[0];
            const status = b.status === 'Draft' ? 'Draft' : 'Submitted';

            // Fetch patient name if missing
            let patientName = b.patient_name;
            if (!patientName) {
                const patRow = await d.get('SELECT patient_name FROM patients WHERE uhid = ?', [b.uhid]);
                patientName = patRow ? patRow.patient_name : 'Unknown Patient';
            }

            const rxNo = await getNextDoctorNumber('MGU-DOC-RX-', 'doctor_prescription');

            await d.run('BEGIN TRANSACTION');

            try {
                const insHeader = await d.run(`
                    INSERT INTO doctor_prescriptions (
                        prescription_number, encounter_type, opd_number, ipd_number,
                        uhid, patient_name, doctor_id, doctor_name, department_id,
                        department_name, prescription_date, diagnosis, advice_instructions,
                        status, created_by
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `, [
                    rxNo, b.encounter_type || 'OPD', b.opd_number || null, b.ipd_number || null,
                    b.uhid, patientName, doctorId, doctorName, b.department_id || null,
                    b.department_name || '', rxDate, b.diagnosis || '', b.advice_instructions || '',
                    status, doctorName
                ]);

                const rxId = insHeader.lastID;

                for (const itm of b.items) {
                    await d.run(`
                        INSERT INTO doctor_prescription_items (
                            prescription_id, medicine_id, medicine_name, generic_name,
                            strength, dosage_form, dose, route, frequency,
                            duration, quantity, special_instructions, status
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
                    `, [
                        rxId, itm.medicine_id || null, itm.medicine_name, itm.generic_name || '',
                        itm.strength || '', itm.dosage_form || 'Tablet', itm.dose || '1 Tablet',
                        itm.route || 'Oral', itm.frequency || 'TDS', itm.duration || '5 Days',
                        parseInt(itm.quantity, 10) || 10, itm.special_instructions || ''
                    ]);
                }

                await d.run('COMMIT');

                await logAudit(doctorName, 'CREATE_PRESCRIPTION', 'PRESCRIPTION', rxId, rxNo, `Created prescription ${rxNo} with ${b.items.length} medicines for ${b.uhid}`);

                res.json({
                    success: true,
                    message: `Prescription ${status.toLowerCase()} successfully`,
                    prescription_number: rxNo,
                    id: rxId
                });
            } catch (txErr) {
                await d.run('ROLLBACK');
                throw txErr;
            }
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Cancel / Discontinue Prescription
    router.post('/prescriptions/:id/cancel', async (req, res) => {
        try {
            const d = db();
            const { reason, cancelled_by } = req.body;
            const rxId = req.params.id;

            const existing = await d.get('SELECT * FROM doctor_prescriptions WHERE id = ?', [rxId]);
            if (!existing) return res.status(404).json({ success: false, message: 'Prescription not found' });

            const doctor = cancelled_by || 'DOCTOR';
            await d.run(`
                UPDATE doctor_prescriptions SET
                    status = 'Cancelled',
                    cancellation_reason = ?
                WHERE id = ?
            `, [reason || 'Clinical adjustment', rxId]);

            await logAudit(doctor, 'CANCEL_PRESCRIPTION', 'PRESCRIPTION', rxId, existing.prescription_number, `Cancelled prescription: ${reason || 'N/A'}`);

            res.json({ success: true, message: 'Prescription cancelled successfully' });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 6. NURSING REQUEST REVIEW & APPROVAL BY DOCTOR
    // =========================================================================

    // List Nursing Medicine Requests for Doctor Review
    router.get('/nursing-requests', async (req, res) => {
        try {
            const d = db();
            const { status, ward, search, date_preset, from_date, to_date, startDate, endDate, page = 1, limit = 20 } = req.query;
            const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);

            const dateRange = computeDateRange(date_preset, from_date || startDate, to_date || endDate);
            if (dateRange.isInverted) {
                return res.json({
                    success: true,
                    requests: [],
                    pagination: { total: 0, page: parseInt(page, 10), limit: parseInt(limit, 10), pages: 0 }
                });
            }

            let whereClauses = ['1=1'];
            let params = [];

            if (status) {
                whereClauses.push('nmr.status = ?');
                params.push(status);
            }
            if (ward) {
                whereClauses.push('nmr.ward = ?');
                params.push(ward);
            }
            if (search) {
                whereClauses.push('(nmr.request_number LIKE ? OR nmr.uhid LIKE ? OR nmr.patient_name LIKE ?)');
                const term = `%${search}%`;
                params.push(term, term, term);
            }
            if (dateRange.from) {
                whereClauses.push('nmr.request_date >= ?');
                params.push(dateRange.from);
            }
            if (dateRange.to) {
                whereClauses.push('nmr.request_date <= ?');
                params.push(dateRange.to);
            }

            const whereSql = whereClauses.join(' AND ');

            const countRow = await d.get(`SELECT COUNT(*) as total FROM nursing_medicine_requests nmr WHERE ${whereSql}`, params);

            const requests = await d.all(`
                SELECT nmr.*,
                       (SELECT COUNT(*) FROM nursing_medicine_request_items WHERE request_id = nmr.id) as item_count
                FROM nursing_medicine_requests nmr
                WHERE ${whereSql}
                ORDER BY CASE WHEN nmr.status = 'Submitted' THEN 0 ELSE 1 END, nmr.request_date DESC, nmr.id DESC
                LIMIT ? OFFSET ?
            `, [...params, parseInt(limit, 10), offset]);

            res.json({
                success: true,
                requests,
                pagination: {
                    total: countRow ? countRow.total : 0,
                    page: parseInt(page, 10),
                    limit: parseInt(limit, 10),
                    pages: Math.ceil((countRow ? countRow.total : 0) / parseInt(limit, 10))
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Detailed Nursing Medicine Request
    router.get('/nursing-requests/:id', async (req, res) => {
        try {
            const d = db();
            const request = await d.get('SELECT * FROM nursing_medicine_requests WHERE id = ? OR request_number = ?', [req.params.id, req.params.id]);
            if (!request) return res.status(404).json({ success: false, message: 'Medicine request not found' });

            const items = await d.all('SELECT * FROM nursing_medicine_request_items WHERE request_id = ?', [request.id]);

            res.json({
                success: true,
                request: {
                    ...request,
                    items
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Review / Approve / Reject Nursing Medicine Request
    router.post('/nursing-requests/:id/review', async (req, res) => {
        try {
            const d = db();
            const { action, doctor_name, doctor_id, notes } = req.body;
            const reqId = req.params.id;

            if (!['Approve', 'Reject', 'Clarification Requested'].includes(action)) {
                return res.status(400).json({ success: false, message: 'Invalid action. Must be Approve, Reject, or Clarification Requested' });
            }

            const existing = await d.get('SELECT * FROM nursing_medicine_requests WHERE id = ?', [reqId]);
            if (!existing) return res.status(404).json({ success: false, message: 'Nursing medicine request not found' });

            const doctor = doctor_name || 'Dr. Reviewer';
            const newStatus = action === 'Approve' ? 'Approved' : (action === 'Reject' ? 'Rejected' : 'Clarification Requested');
            const now = new Date().toISOString();

            await d.run(`
                UPDATE nursing_medicine_requests SET
                    status = ?,
                    reviewed_by_doctor_name = ?,
                    reviewed_by_doctor_id = ?,
                    reviewed_at = ?,
                    doctor_review_notes = ?
                WHERE id = ?
            `, [newStatus, doctor, parseInt(doctor_id, 10) || 1, now, notes || '', reqId]);

            // Log in both Doctor and Nursing audit trails
            await logAudit(doctor, `REVIEW_${action.toUpperCase()}`, 'MEDICINE_REQUEST', reqId, existing.request_number, `Action: ${action}. Notes: ${notes || 'N/A'}`);
            try {
                await d.run(`
                    INSERT INTO nursing_audit_logs (username, action, entity_type, entity_id, reference_no, details)
                    VALUES (?, ?, ?, ?, ?, ?)
                `, [doctor, `DOCTOR_${action.toUpperCase()}`, 'MEDICINE_REQUEST', String(reqId), existing.request_number, `Doctor ${action}: ${notes || ''}`]);
            } catch (ae) {}

            res.json({
                success: true,
                message: `Medicine request has been ${newStatus.toLowerCase()} successfully`,
                status: newStatus
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 7. PATIENT FOLLOW-UPS
    // =========================================================================

    router.get('/follow-ups', async (req, res) => {
        try {
            const d = db();
            const { doctor_id, follow_up_date, status, search, department_id, department, unit, date_preset, from_date, to_date, startDate, endDate, page = 1, limit = 100 } = req.query;

            const dateRange = computeDateRange(date_preset, from_date || startDate, to_date || endDate, { futureMonth: true });
            if (dateRange.isInverted) {
                return res.json({ success: true, follow_ups: [] });
            }

            let whereClauses = ['1=1'];
            let params = [];

            if (doctor_id) { whereClauses.push('df.doctor_id = ?'); params.push(doctor_id); }
            if (status && status !== 'All Statuses' && status !== 'ALL') { whereClauses.push('df.status = ?'); params.push(status); }
            if (search && search.trim() !== '') {
                whereClauses.push('(df.uhid LIKE ? OR p.patient_name LIKE ?)');
                const term = `%${search.trim()}%`;
                params.push(term, term);
            }
            if (department_id && department_id !== 'All Departments' && department_id !== 'ALL') {
                whereClauses.push('(dept.id = ? OR ov.department_id = ? OR ia.department_id = ? OR dept.name = ?)');
                params.push(department_id, department_id, department_id, department_id);
            } else if (department && department !== 'All Departments' && department !== 'ALL') {
                whereClauses.push('dept.name = ?');
                params.push(department);
            }
            if (unit && unit !== 'All Units' && unit !== 'ALL') {
                whereClauses.push('(COALESCE(ov.unit, ia.unit) = ? OR COALESCE(ov.unit, ia.unit) = REPLACE(?, " ", "-") OR REPLACE(COALESCE(ov.unit, ia.unit), "-", " ") = ?)');
                params.push(unit, unit, unit);
            }
            if (follow_up_date) {
                whereClauses.push('df.follow_up_date = ?');
                params.push(follow_up_date);
            } else {
                if (dateRange.from) {
                    whereClauses.push('df.follow_up_date >= ?');
                    params.push(dateRange.from);
                }
                if (dateRange.to) {
                    whereClauses.push('df.follow_up_date <= ?');
                    params.push(dateRange.to);
                }
            }

            const whereSql = whereClauses.join(' AND ');

            const followUps = await d.all(`
                SELECT df.*, p.patient_name, p.phone, p.gender, p.age,
                       COALESCE(dept.name, '') as department_name,
                       COALESCE(dept.id, ov.department_id, ia.department_id) as department_id,
                       COALESCE(ov.unit, ia.unit, '') as unit
                FROM doctor_follow_ups df
                JOIN patients p ON df.uhid = p.uhid
                LEFT JOIN opd_visits ov ON (df.opd_number IS NOT NULL AND df.opd_number = ov.opd_number)
                LEFT JOIN ipd_admissions ia ON (df.ipd_number IS NOT NULL AND df.ipd_number = ia.ipd_number)
                LEFT JOIN departments dept ON (dept.id = COALESCE(ov.department_id, ia.department_id))
                WHERE ${whereSql}
                ORDER BY df.follow_up_date ASC, df.id ASC
                LIMIT ?
            `, [...params, parseInt(limit, 10) || 100]);

            res.json({ success: true, follow_ups: followUps });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/follow-ups', async (req, res) => {
        try {
            const d = db();
            const b = req.body;

            if (!b.uhid) return res.status(400).json({ success: false, message: 'Patient UHID is required' });
            if (!b.follow_up_date) return res.status(400).json({ success: false, message: 'Follow-up date is required' });

            const doctorName = b.doctor_name || 'Dr. Consultant';
            const doctorId = b.doctor_id ? parseInt(b.doctor_id, 10) : 1;

            const insRes = await d.run(`
                INSERT INTO doctor_follow_ups (
                    uhid, opd_number, ipd_number, doctor_id, doctor_name,
                    follow_up_date, instructions, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Scheduled')
            `, [b.uhid, b.opd_number || null, b.ipd_number || null, doctorId, doctorName, b.follow_up_date, b.instructions || '']);

            await logAudit(doctorName, 'CREATE_FOLLOW_UP', 'FOLLOW_UP', insRes.lastID, '', `Scheduled follow up for ${b.uhid} on ${b.follow_up_date}`);

            res.json({ success: true, message: 'Follow-up scheduled successfully', id: insRes.lastID });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.put('/follow-ups/:id/status', async (req, res) => {
        try {
            const d = db();
            const { status } = req.body;
            if (!['Scheduled', 'Attended', 'Missed', 'Rescheduled'].includes(status)) {
                return res.status(400).json({ success: false, message: 'Invalid status' });
            }

            await d.run('UPDATE doctor_follow_ups SET status = ? WHERE id = ?', [status, req.params.id]);
            res.json({ success: true, message: 'Follow-up status updated' });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 8. DOCTOR REPORTS APIS
    // =========================================================================

    router.get('/reports/consultations', async (req, res) => {
        try {
            const d = db();
            const { date_preset, from_date, to_date, startDate, endDate } = req.query;

            const dateRange = computeDateRange(date_preset, from_date || startDate, to_date || endDate);
            if (dateRange.isInverted) {
                return res.json({ success: true, report: [], consultations: [] });
            }

            let whereClauses = ['1=1'];
            let params = [];
            if (dateRange.from) { whereClauses.push('dc.consultation_date >= ?'); params.push(dateRange.from); }
            if (dateRange.to) { whereClauses.push('dc.consultation_date <= ?'); params.push(dateRange.to); }

            const whereSql = whereClauses.join(' AND ');

            const summary = await d.all(`
                SELECT dc.doctor_name, dc.department_name, COUNT(*) as total_consultations,
                       COUNT(DISTINCT dc.uhid) as unique_patients
                FROM doctor_consultations dc
                WHERE ${whereSql}
                GROUP BY dc.doctor_name, dc.department_name
                ORDER BY total_consultations DESC
            `, params);

            const detailed = await d.all(`
                SELECT dc.*, p.patient_name, p.gender, p.age, p.phone
                FROM doctor_consultations dc
                JOIN patients p ON dc.uhid = p.uhid
                WHERE ${whereSql}
                ORDER BY dc.consultation_date DESC, dc.consultation_time DESC
                LIMIT 200
            `, params);

            res.json({ success: true, report: summary, consultations: detailed, rows: detailed });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/reports/prescriptions', async (req, res) => {
        try {
            const d = db();
            const { date_preset, from_date, to_date, startDate, endDate } = req.query;

            const dateRange = computeDateRange(date_preset, from_date || startDate, to_date || endDate);
            if (dateRange.isInverted) {
                return res.json({ success: true, top_medicines: [], prescriptions: [] });
            }

            let whereClauses = ['1=1'];
            let params = [];
            if (dateRange.from) { whereClauses.push('dp.prescription_date >= ?'); params.push(dateRange.from); }
            if (dateRange.to) { whereClauses.push('dp.prescription_date <= ?'); params.push(dateRange.to); }

            const whereSql = whereClauses.join(' AND ');

            const topMeds = await d.all(`
                SELECT dpi.medicine_name, dpi.dosage_form, COUNT(*) as prescription_count
                FROM doctor_prescription_items dpi
                JOIN doctor_prescriptions dp ON dpi.prescription_id = dp.id
                WHERE ${whereSql}
                GROUP BY dpi.medicine_name, dpi.dosage_form
                ORDER BY prescription_count DESC LIMIT 20
            `, params);

            const detailed = await d.all(`
                SELECT dp.*, 
                       (SELECT COUNT(*) FROM doctor_prescription_items WHERE prescription_id = dp.id) as item_count
                FROM doctor_prescriptions dp
                WHERE ${whereSql}
                ORDER BY dp.prescription_date DESC, dp.id DESC
                LIMIT 200
            `, params);

            res.json({ success: true, top_medicines: topMeds, prescriptions: detailed, rows: detailed });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/reports/action-types', async (req, res) => {
        try {
            const d = db();
            const rows = await d.all('SELECT DISTINCT action FROM doctor_audit_logs WHERE action IS NOT NULL AND TRIM(action) != "" ORDER BY action ASC');
            const actionTypes = rows.map(r => r.action);
            res.json({ success: true, action_types: actionTypes, data: actionTypes });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/reports/activity', async (req, res) => {
        try {
            const d = db();
            const { date_preset, from_date, to_date, startDate, endDate, action_type, action, search, department_id, department, unit, limit = 500 } = req.query;

            const dateRange = computeDateRange(date_preset, from_date || startDate, to_date || endDate);
            if (dateRange.isInverted) {
                return res.json({ success: true, activities: [], rows: [] });
            }

            let whereClauses = ['1=1'];
            let params = [];

            if (dateRange.from) {
                whereClauses.push('date(created_at) >= date(?)');
                params.push(dateRange.from);
            }
            if (dateRange.to) {
                whereClauses.push('date(created_at) <= date(?)');
                params.push(dateRange.to);
            }

            const effAction = action_type || action;
            if (effAction && effAction !== 'All Actions' && effAction !== 'ALL' && effAction !== 'all') {
                whereClauses.push('action = ?');
                params.push(effAction);
            }

            if (department_id && department_id !== 'All Departments' && department_id !== 'ALL' && department_id !== 'all') {
                whereClauses.push('(CAST(department_id AS TEXT) = ? OR department_name = ?)');
                params.push(String(department_id), String(department_id));
            } else if (department && department !== 'All Departments' && department !== 'ALL' && department !== 'all') {
                whereClauses.push('(CAST(department_id AS TEXT) = ? OR department_name = ?)');
                params.push(String(department), String(department));
            }

            if (unit && unit !== 'All Units' && unit !== 'ALL' && unit !== 'all') {
                whereClauses.push('(REPLACE(LOWER(unit), " ", "-") = REPLACE(LOWER(?), " ", "-") OR unit = ?)');
                params.push(unit, unit);
            }

            if (search && search.trim() !== '') {
                const term = `%${search.trim()}%`;
                whereClauses.push('(doctor_name LIKE ? OR reference_no LIKE ? OR uhid LIKE ? OR details LIKE ?)');
                params.push(term, term, term, term);
            }

            const whereSql = whereClauses.join(' AND ');

            const query = `
                WITH enriched_audit AS (
                  SELECT 
                    al.id, al.username as doctor_name, al.action, al.entity_type, al.reference_no, al.details, al.created_at,
                    COALESCE(dc.uhid, dp.uhid, dpn.uhid, da.uhid, ds.uhid, mr.uhid, ia_ref.uhid) as uhid,
                    COALESCE(
                      dc.department_id, 
                      dp.department_id, 
                      da.department_id, 
                      ds.department_id, 
                      ia_pn.department_id, 
                      ia_mr.department_id,
                      ov_con.department_id,
                      ov_rx.department_id,
                      ia_ref.department_id
                    ) as department_id,
                    COALESCE(
                      dept_con.name,
                      dept_rx.name,
                      dept_da.name,
                      dept_ds.name,
                      dept_iapn.name,
                      dept_iamr.name,
                      dept_ovcon.name,
                      dept_ovrx.name,
                      dept_iaref.name,
                      dc.department_name,
                      dp.department_name,
                      da.department_name,
                      ds.department_name
                    ) as department_name,
                    COALESCE(
                      ds.unit,
                      ov_con.unit,
                      ov_rx.unit,
                      ia_pn.unit,
                      ia_mr.unit,
                      ia_da.unit,
                      ia_con.unit,
                      ia_rx.unit,
                      ia_ref.unit
                    ) as unit
                  FROM doctor_audit_logs al
                  LEFT JOIN ipd_admissions ia_ref ON (al.entity_type LIKE 'IPD%' OR al.action LIKE 'DISCHARGE%') AND al.reference_no = ia_ref.ipd_number
                  LEFT JOIN departments dept_iaref ON ia_ref.department_id = dept_iaref.id

                  LEFT JOIN doctor_consultations dc ON al.entity_type = 'CONSULTATION' AND (al.entity_id = CAST(dc.id AS TEXT) OR al.reference_no = dc.consultation_no)
                  LEFT JOIN opd_visits ov_con ON dc.opd_number = ov_con.opd_number
                  LEFT JOIN ipd_admissions ia_con ON dc.ipd_number = ia_con.ipd_number
                  LEFT JOIN departments dept_con ON dc.department_id = dept_con.id
                  LEFT JOIN departments dept_ovcon ON ov_con.department_id = dept_ovcon.id

                  LEFT JOIN doctor_prescriptions dp ON al.entity_type = 'PRESCRIPTION' AND (al.entity_id = CAST(dp.id AS TEXT) OR al.reference_no = dp.prescription_number)
                  LEFT JOIN opd_visits ov_rx ON dp.opd_number = ov_rx.opd_number
                  LEFT JOIN ipd_admissions ia_rx ON dp.ipd_number = ia_rx.ipd_number
                  LEFT JOIN departments dept_rx ON dp.department_id = dept_rx.id
                  LEFT JOIN departments dept_ovrx ON ov_rx.department_id = dept_ovrx.id

                  LEFT JOIN doctor_progress_notes dpn ON al.entity_type = 'PROGRESS_NOTE' AND al.entity_id = CAST(dpn.id AS TEXT)
                  LEFT JOIN ipd_admissions ia_pn ON dpn.ipd_number = ia_pn.ipd_number
                  LEFT JOIN departments dept_iapn ON ia_pn.department_id = dept_iapn.id

                  LEFT JOIN ipd_discharge_advices da ON al.entity_type = 'IPD_DISCHARGE_ADVICE' AND (al.entity_id = da.advice_no OR al.reference_no = da.ipd_number)
                  LEFT JOIN ipd_admissions ia_da ON da.ipd_number = ia_da.ipd_number
                  LEFT JOIN departments dept_da ON COALESCE(da.department_id, ia_da.department_id) = dept_da.id

                  LEFT JOIN ipd_discharge_summaries ds ON al.entity_type = 'IPD_DISCHARGE_SUMMARY' AND (al.entity_id = CAST(ds.id AS TEXT) OR al.reference_no = ds.ipd_number)
                  LEFT JOIN departments dept_ds ON ds.department_id = dept_ds.id

                  LEFT JOIN nursing_medicine_requests mr ON al.entity_type = 'MEDICINE_REQUEST' AND (al.entity_id = CAST(mr.id AS TEXT) OR al.reference_no = mr.request_number)
                  LEFT JOIN ipd_admissions ia_mr ON mr.ipd_number = ia_mr.ipd_number
                  LEFT JOIN departments dept_iamr ON ia_mr.department_id = dept_iamr.id
                )
                SELECT * FROM enriched_audit
                WHERE ${whereSql}
                ORDER BY created_at DESC, id DESC
                LIMIT ?
            `;
            params.push(parseInt(limit, 10) || 500);

            const rows = await d.all(query, params);
            res.json({ success: true, activities: rows, rows: rows });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/reports/nursing-requests', async (req, res) => {
        try {
            const d = db();
            const { date_preset, from_date, to_date, startDate, endDate } = req.query;

            const dateRange = computeDateRange(date_preset, from_date || startDate, to_date || endDate);
            if (dateRange.isInverted) {
                return res.json({ success: true, requests: [] });
            }

            let whereClauses = ['1=1'];
            let params = [];
            if (dateRange.from) { whereClauses.push('nmr.request_date >= ?'); params.push(dateRange.from); }
            if (dateRange.to) { whereClauses.push('nmr.request_date <= ?'); params.push(dateRange.to); }

            const whereSql = whereClauses.join(' AND ');

            const detailed = await d.all(`
                SELECT nmr.*,
                       (SELECT COUNT(*) FROM nursing_medicine_request_items WHERE request_id = nmr.id) as item_count
                FROM nursing_medicine_requests nmr
                WHERE ${whereSql}
                ORDER BY nmr.request_date DESC, nmr.id DESC
                LIMIT 200
            `, params);

            res.json({ success: true, requests: detailed, rows: detailed });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/reports/follow-ups', async (req, res) => {
        try {
            const d = db();
            const { date_preset, from_date, to_date, startDate, endDate } = req.query;

            const dateRange = computeDateRange(date_preset, from_date || startDate, to_date || endDate);
            if (dateRange.isInverted) {
                return res.json({ success: true, follow_ups: [] });
            }

            let whereClauses = ['1=1'];
            let params = [];
            if (dateRange.from) { whereClauses.push('df.follow_up_date >= ?'); params.push(dateRange.from); }
            if (dateRange.to) { whereClauses.push('df.follow_up_date <= ?'); params.push(dateRange.to); }

            const whereSql = whereClauses.join(' AND ');

            const detailed = await d.all(`
                SELECT df.*, p.patient_name, p.phone, p.gender, p.age
                FROM doctor_follow_ups df
                JOIN patients p ON df.uhid = p.uhid
                WHERE ${whereSql}
                ORDER BY df.follow_up_date ASC
                LIMIT 200
            `, params);

            res.json({ success: true, follow_ups: detailed, rows: detailed });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/reports/discharge-activity', async (req, res) => {
        try {
            const d = db();
            const { date_preset, from_date, to_date, startDate, endDate } = req.query;

            const dateRange = computeDateRange(date_preset, from_date || startDate, to_date || endDate);
            if (dateRange.isInverted) {
                return res.json({ success: true, discharge_activities: [] });
            }

            let whereClauses = ["(action LIKE '%DISCHARGE%' OR entity_type = 'DISCHARGE_SUMMARY' OR entity_type = 'DISCHARGE_ADVICE')"];
            let params = [];

            if (dateRange.from) {
                whereClauses.push('date(created_at) >= date(?)');
                params.push(dateRange.from);
            }
            if (dateRange.to) {
                whereClauses.push('date(created_at) <= date(?)');
                params.push(dateRange.to);
            }

            const whereSql = whereClauses.join(' AND ');

            const detailed = await d.all(`
                SELECT username as doctor_name, action, entity_type, reference_no, details, created_at
                FROM doctor_audit_logs
                WHERE ${whereSql}
                ORDER BY created_at DESC
                LIMIT 200
            `, params);

            res.json({ success: true, discharge_activities: detailed, rows: detailed });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Helper: Search Medicines Master for Prescribing Autocomplete
    router.get('/medicines/search', async (req, res) => {
        try {
            const d = db();
            const { q } = req.query;
            if (!q || q.length < 1) {
                const recent = await d.all('SELECT id, medicine_code, name, generic_name, strength, dosage_form FROM pharmacy_medicines LIMIT 20');
                return res.json({ success: true, medicines: recent });
            }
            const term = `%${q}%`;
            const meds = await d.all(`
                SELECT id, medicine_code, name, generic_name, strength, dosage_form
                FROM pharmacy_medicines
                WHERE name LIKE ? OR generic_name LIKE ? OR medicine_code LIKE ?
                ORDER BY name ASC LIMIT 25
            `, [term, term, term]);

            res.json({ success: true, medicines: meds });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 9. IPD DISCHARGE SUMMARY & DISCHARGE ADVICE APIS
    // =========================================================================

    // GET Discharge Summary & Admission Details for Doctor
    router.get('/discharge-summary/:ipd_number', auth, staffOrDoctor, async (req, res) => {
        try {
            const d = db();
            const ipdNumber = req.params.ipd_number;

            const admission = await d.get(`
                SELECT ia.ipd_number, ia.uhid, ia.department_id, ia.doctor_id, ia.ward, ia.bed_number,
                       ia.admission_date, ia.discharge_date, ia.status as admission_status, ia.unit,
                       ia.provisional_diagnosis,
                       p.patient_name, p.age, p.gender, p.guardian_name, p.address, p.city, p.state, p.phone, '' as email,
                       dept.name as department_name,
                       doc.name as doctor_name, '' as doctor_email
                FROM ipd_admissions ia
                JOIN patients p ON ia.uhid = p.uhid
                LEFT JOIN departments dept ON ia.department_id = dept.id
                LEFT JOIN doctors doc ON ia.doctor_id = doc.id
                WHERE ia.ipd_number = ?
            `, [ipdNumber]);

            if (!admission) {
                return res.status(404).json({ success: false, message: 'IPD Admission record not found' });
            }

            // Check existing discharge summary
            const summary = await d.get(`
                SELECT * FROM ipd_discharge_summaries WHERE ipd_number = ? ORDER BY id DESC LIMIT 1
            `, [ipdNumber]);

            // Check existing discharge advice
            const advice = await d.get(`
                SELECT * FROM ipd_discharge_advices WHERE ipd_number = ? ORDER BY id DESC LIMIT 1
            `, [ipdNumber]);

            // Check OT records if any
            const otRecord = await d.get(`
                SELECT ot.*, op.operation_name,
                       (SELECT name FROM doctors WHERE id = (SELECT doctor_id FROM ot_surgeons WHERE id = ot.surgeon_id)) as surgeon_name,
                       (SELECT name FROM doctors WHERE id = (SELECT doctor_id FROM ot_anaesthetists WHERE id = ot.anaesthetist_id)) as anaesthetist_name
                FROM ot_registrations ot
                LEFT JOIN ot_operations op ON ot.operation_id = op.id
                WHERE ot.ipd_number = ? ORDER BY ot.rowid DESC LIMIT 1
            `, [ipdNumber]);

            // Check recent consultations or progress notes for diagnosis fallback
            let recentDiagnosis = admission.provisional_diagnosis || '';
            if (!recentDiagnosis) {
                const lastProg = await d.get(`
                    SELECT assessment_diagnosis FROM doctor_progress_notes WHERE ipd_number = ? ORDER BY round_date DESC, round_time DESC LIMIT 1
                `, [ipdNumber]);
                if (lastProg && lastProg.assessment_diagnosis) recentDiagnosis = lastProg.assessment_diagnosis;
            }

            res.json({
                success: true,
                admission,
                summary: summary || null,
                advice: advice || null,
                otRecord: otRecord || null,
                suggested_diagnosis: recentDiagnosis
            });
        } catch (e) {
            console.error("Get Discharge Summary Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // POST / Save Discharge Summary (Draft / Saved / Reviewed)
    router.post('/discharge-summary', auth, doctorOnly, async (req, res) => {
        try {
            const d = db();
            const {
                ipd_number, uhid, reg_no, patient_name, age, gender, relation,
                address, address_2, res_address, department_id, department_name, unit,
                contact_no, email, date_admission, date_operation, date_discharge,
                consultants, consultant_email, resident_doctors,
                diagnosis, history_complaints, physical_exam, invest_results,
                procedure_performed, surgeon_name, anaesthesiologist_name,
                postop_convalescence, biopsy_details, treatment_given,
                treatment_advised, follow_up_details, emergency_notes,
                status = 'Saved', doctor_id, doctor_name
            } = req.body;

            if (!ipd_number || !uhid) {
                return res.status(400).json({ success: false, message: 'IPD Number and UHID are required' });
            }

            // Server-side whitelist for discharge summary status
            const allowedStatuses = ['Draft', 'Saved', 'Reviewed', 'Issued'];
            if (status && !allowedStatuses.includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid summary status '${status}'. Allowed values: ${allowedStatuses.join(', ')}`
                });
            }

            const authUsername = req.user.username;

            const effDiagnosis = diagnosis || req.body.final_diagnosis || '';
            const effFollowUp = follow_up_details || req.body.follow_up_advice || '';
            const effHistory = history_complaints || req.body.history_summary || '';

            // Verify admission exists
            const admission = await d.get('SELECT * FROM ipd_admissions WHERE ipd_number = ?', [ipd_number]);
            if (!admission) {
                return res.status(404).json({ success: false, message: 'IPD Admission not found' });
            }
            if (admission.uhid !== uhid) {
                return res.status(400).json({ success: false, message: 'Patient UHID does not match admission record' });
            }

            const effDoctorId = doctor_id || admission.doctor_id || null;
            let effDoctorName = doctor_name || '';
            if (!effDoctorName && effDoctorId) {
                const docRow = await d.get('SELECT name FROM doctors WHERE id = ?', [effDoctorId]);
                effDoctorName = docRow ? docRow.name : '';
            }
            const effDepartmentId = department_id || admission.department_id || null;
            let effDepartmentName = department_name || '';
            if (!effDepartmentName && effDepartmentId) {
                const deptRow = await d.get('SELECT name FROM departments WHERE id = ?', [effDepartmentId]);
                effDepartmentName = deptRow ? deptRow.name : '';
            }

            const existing = await d.get('SELECT id, status FROM ipd_discharge_summaries WHERE ipd_number = ?', [ipd_number]);
            let summaryId;

            if (existing) {
                summaryId = existing.id;
                await d.run(`
                    UPDATE ipd_discharge_summaries SET
                        reg_no = ?, patient_name = ?, age = ?, gender = ?, relation = ?,
                        address = ?, address_2 = ?, res_address = ?, department_id = ?, department_name = ?,
                        unit = ?, contact_no = ?, email = ?, date_admission = ?, date_operation = ?,
                        date_discharge = ?, consultants = ?, consultant_email = ?, resident_doctors = ?,
                        diagnosis = ?, history_complaints = ?, physical_exam = ?, invest_results = ?,
                        procedure_performed = ?, surgeon_name = ?, anaesthesiologist_name = ?,
                        postop_convalescence = ?, biopsy_details = ?, treatment_given = ?,
                        treatment_advised = ?, follow_up_details = ?, emergency_notes = ?,
                        status = ?, doctor_id = ?, doctor_name = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                `, [
                    reg_no || '', patient_name || '', age || '', gender || '', relation || '',
                    address || '', address_2 || '', res_address || '', effDepartmentId, effDepartmentName,
                    unit || '', contact_no || '', email || '', date_admission || '', date_operation || '',
                    date_discharge || '', consultants || '', consultant_email || '', resident_doctors || '',
                    effDiagnosis, effHistory, physical_exam || '', invest_results || '',
                    procedure_performed || '', surgeon_name || '', anaesthesiologist_name || '',
                    postop_convalescence || '', biopsy_details || '', treatment_given || '',
                    treatment_advised || '', effFollowUp, emergency_notes || '',
                    status, effDoctorId, effDoctorName, summaryId
                ]);
            } else {
                const insertRes = await d.run(`
                    INSERT INTO ipd_discharge_summaries (
                        ipd_number, uhid, reg_no, patient_name, age, gender, relation,
                        address, address_2, res_address, department_id, department_name, unit,
                        contact_no, email, date_admission, date_operation, date_discharge,
                        consultants, consultant_email, resident_doctors,
                        diagnosis, history_complaints, physical_exam, invest_results,
                        procedure_performed, surgeon_name, anaesthesiologist_name,
                        postop_convalescence, biopsy_details, treatment_given,
                        treatment_advised, follow_up_details, emergency_notes,
                        status, created_by, doctor_id, doctor_name
                    ) VALUES (
                        ?, ?, ?, ?, ?, ?, ?,
                        ?, ?, ?, ?, ?, ?,
                        ?, ?, ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, ?, ?
                    )
                `, [
                    ipd_number, uhid, reg_no || '', patient_name || '', age || '', gender || '', relation || '',
                    address || '', address_2 || '', res_address || '', effDepartmentId, effDepartmentName, unit || '',
                    contact_no || '', email || '', date_admission || '', date_operation || '', date_discharge || '',
                    consultants || '', consultant_email || '', resident_doctors || '',
                    effDiagnosis, effHistory, physical_exam || '', invest_results || '',
                    procedure_performed || '', surgeon_name || '', anaesthesiologist_name || '',
                    postop_convalescence || '', biopsy_details || '', treatment_given || '',
                    treatment_advised || '', effFollowUp, emergency_notes || '',
                    status, authUsername, effDoctorId, effDoctorName
                ]);
                summaryId = insertRes.lastID;
            }

            await logAudit(authUsername, `DISCHARGE_SUMMARY_${status.toUpperCase()}`, 'IPD_DISCHARGE_SUMMARY', summaryId, ipd_number, {
                status,
                patient_name,
                doctor_name
            });

            res.json({
                success: true,
                summary_id: summaryId,
                status: status,
                message: `Discharge summary successfully saved as ${status}.`
            });
        } catch (e) {
            console.error("Save Discharge Summary Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // POST / Issue Discharge Advice / Order
    router.post('/discharge-advice/issue', auth, doctorOnly, async (req, res) => {
        const d = db();
        let inTransaction = false;
        try {
            const {
                ipd_number, uhid, doctor_id, doctor_name,
                department_id, department_name, advice_notes,
                summary_data
            } = req.body;

            const authUsername = req.user.username;

            if (!ipd_number || !uhid) {
                return res.status(400).json({ success: false, message: 'IPD Number and UHID are required' });
            }

            // 1. Verify patient is currently admitted
            const admission = await d.get('SELECT * FROM ipd_admissions WHERE ipd_number = ?', [ipd_number]);
            if (!admission) {
                return res.status(404).json({ success: false, message: 'IPD Admission record not found' });
            }
            if (admission.status === 'Discharged') {
                return res.status(400).json({ success: false, message: 'Patient is already discharged. Cannot issue discharge advice.' });
            }
            if (admission.uhid !== uhid) {
                return res.status(400).json({ success: false, message: 'Patient UHID does not match admission record' });
            }

            // 2. Validate mandatory summary clinical fields
            const existingSummary = await d.get('SELECT * FROM ipd_discharge_summaries WHERE ipd_number = ?', [ipd_number]);
            const merged = {
                ...(existingSummary || {}),
                ...(summary_data || {}),
                ...req.body
            };
            const effDiagnosis = merged.diagnosis || merged.final_diagnosis || '';
            const effTreatmentAdvised = merged.treatment_advised || merged.treatment || '';
            const effFollowUp = merged.follow_up_details || merged.follow_up_advice || '';

            const missingFields = [];
            if (!String(effDiagnosis).trim()) {
                missingFields.push('Diagnosis');
            }
            if (!String(effTreatmentAdvised).trim()) {
                missingFields.push('Treatment Advised (Discharge Medications)');
            }
            if (!String(effFollowUp).trim()) {
                missingFields.push('Follow-up Details');
            }

            if (missingFields.length > 0) {
                return res.status(400).json({
                    success: false,
                    message: `Mandatory clinical fields missing before issuing discharge advice: ${missingFields.join(', ')}. Please complete these fields.`,
                    missing_fields: missingFields
                });
            }

            // Begin atomic database transaction for multi-table writes
            await d.run('BEGIN TRANSACTION');
            inTransaction = true;

            // 3. Persist or update the summary with status 'Issued'
            let summaryId;
            const s = summary_data || req.body;
            if (existingSummary) {
                summaryId = existingSummary.id;
                await d.run(`
                    UPDATE ipd_discharge_summaries SET
                        reg_no = COALESCE(?, reg_no), patient_name = COALESCE(?, patient_name),
                        age = COALESCE(?, age), gender = COALESCE(?, gender), relation = COALESCE(?, relation),
                        address = COALESCE(?, address), address_2 = COALESCE(?, address_2), res_address = COALESCE(?, res_address),
                        department_id = COALESCE(?, department_id), department_name = COALESCE(?, department_name),
                        unit = COALESCE(?, unit), contact_no = COALESCE(?, contact_no), email = COALESCE(?, email),
                        date_admission = COALESCE(?, date_admission), date_operation = COALESCE(?, date_operation),
                        date_discharge = COALESCE(?, date_discharge), consultants = COALESCE(?, consultants),
                        consultant_email = COALESCE(?, consultant_email), resident_doctors = COALESCE(?, resident_doctors),
                        diagnosis = ?, history_complaints = COALESCE(?, history_complaints),
                        physical_exam = COALESCE(?, physical_exam), invest_results = COALESCE(?, invest_results),
                        procedure_performed = COALESCE(?, procedure_performed), surgeon_name = COALESCE(?, surgeon_name),
                        anaesthesiologist_name = COALESCE(?, anaesthesiologist_name),
                        postop_convalescence = COALESCE(?, postop_convalescence), biopsy_details = COALESCE(?, biopsy_details),
                        treatment_given = COALESCE(?, treatment_given), treatment_advised = ?,
                        follow_up_details = ?, emergency_notes = COALESCE(?, emergency_notes),
                        status = 'Issued', doctor_id = COALESCE(?, doctor_id), doctor_name = COALESCE(?, doctor_name),
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                `, [
                    s.reg_no || null, s.patient_name || null, s.age || null, s.gender || null, s.relation || null,
                    s.address || null, s.address_2 || null, s.res_address || null, s.department_id || department_id || null, s.department_name || department_name || null,
                    s.unit || null, s.contact_no || null, s.email || null, s.date_admission || null, s.date_operation || null,
                    s.date_discharge || null, s.consultants || null, s.consultant_email || null, s.resident_doctors || null,
                    effDiagnosis, s.history_complaints || s.history_summary || null, s.physical_exam || null, s.invest_results || null,
                    s.procedure_performed || null, s.surgeon_name || null, s.anaesthesiologist_name || null,
                    s.postop_convalescence || null, s.biopsy_details || null, s.treatment_given || null,
                    effTreatmentAdvised, effFollowUp, s.emergency_notes || null,
                    doctor_id || null, doctor_name || null, summaryId
                ]);
            } else {
                const insRes = await d.run(`
                    INSERT INTO ipd_discharge_summaries (
                        ipd_number, uhid, reg_no, patient_name, age, gender, relation,
                        address, address_2, res_address, department_id, department_name, unit,
                        contact_no, email, date_admission, date_operation, date_discharge,
                        consultants, consultant_email, resident_doctors,
                        diagnosis, history_complaints, physical_exam, invest_results,
                        procedure_performed, surgeon_name, anaesthesiologist_name,
                        postop_convalescence, biopsy_details, treatment_given,
                        treatment_advised, follow_up_details, emergency_notes,
                        status, created_by, doctor_id, doctor_name
                    ) VALUES (
                        ?, ?, ?, ?, ?, ?, ?,
                        ?, ?, ?, ?, ?, ?,
                        ?, ?, ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, ?,
                        ?, ?, ?,
                        'Issued', ?, ?, ?
                    )
                `, [
                    ipd_number, uhid, s.reg_no || '', s.patient_name || '', s.age || '', s.gender || '', s.relation || '',
                    s.address || '', s.address_2 || '', s.res_address || '', s.department_id || department_id || null, s.department_name || department_name || '', s.unit || '',
                    s.contact_no || '', s.email || '', s.date_admission || '', s.date_operation || '', s.date_discharge || '',
                    s.consultants || '', s.consultant_email || '', s.resident_doctors || '',
                    effDiagnosis, s.history_complaints || s.history_summary || '', s.physical_exam || '', s.invest_results || '',
                    s.procedure_performed || '', s.surgeon_name || '', s.anaesthesiologist_name || '',
                    s.postop_convalescence || '', s.biopsy_details || '', s.treatment_given || '',
                    effTreatmentAdvised, effFollowUp, s.emergency_notes || '',
                    authUsername, doctor_id || null, doctor_name || ''
                ]);
                summaryId = insRes.lastID;
            }

            // 4. Create or update discharge advice (Idempotent: prevents duplicates on multiple clicks)
            const existingAdvice = await d.get('SELECT id, advice_no FROM ipd_discharge_advices WHERE ipd_number = ?', [ipd_number]);
            let adviceNo;
            const now = new Date();
            const issueDate = now.toISOString().split('T')[0];
            const issueTime = now.toTimeString().split(' ')[0];

            const effectiveDocId = doctor_id || admission.doctor_id || null;
            const effectiveDocName = doctor_name || admission.doctor_name || '';
            const effectiveDeptId = department_id || admission.department_id || null;
            const effectiveDeptName = department_name || admission.department_name || '';

            if (existingAdvice) {
                adviceNo = existingAdvice.advice_no;
                await d.run(`
                    UPDATE ipd_discharge_advices SET
                        summary_id = ?, doctor_id = ?, doctor_name = ?,
                        department_id = ?, department_name = ?, issue_date = ?, issue_time = ?,
                        advice_notes = ?, advice_status = 'ISSUED', created_by = ?
                    WHERE id = ?
                `, [
                    summaryId || null, effectiveDocId, effectiveDocName,
                    effectiveDeptId, effectiveDeptName, issueDate, issueTime,
                    advice_notes || '', authUsername, existingAdvice.id
                ]);
            } else {
                adviceNo = await getNextDoctorNumber('DA', 'DISCHARGE_ADVICE');
                await d.run(`
                    INSERT INTO ipd_discharge_advices (
                        advice_no, ipd_number, uhid, summary_id, doctor_id, doctor_name,
                        department_id, department_name, issue_date, issue_time,
                        advice_notes, advice_status, created_by
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ISSUED', ?)
                `, [
                    adviceNo, ipd_number, uhid, summaryId || null, effectiveDocId, effectiveDocName,
                    effectiveDeptId, effectiveDeptName, issueDate, issueTime,
                    advice_notes || '', authUsername
                ]);
            }

            // Note: Admission status remains 'Admitted' until reception executes final discharge
            await logAudit(authUsername, 'DISCHARGE_ADVICE_ISSUED', 'IPD_DISCHARGE_ADVICE', adviceNo, ipd_number, {
                advice_no: adviceNo,
                doctor_name: effectiveDocName,
                department_name: effectiveDeptName,
                issue_date: issueDate
            });

            await d.run('COMMIT');
            inTransaction = false;

            res.json({
                success: true,
                advice_no: adviceNo,
                advice_status: 'ISSUED',
                summary_id: summaryId,
                message: `Discharge advice ${adviceNo} issued successfully. Reception can now proceed with discharge.`
            });
        } catch (e) {
            if (inTransaction) {
                try { await d.run('ROLLBACK'); } catch (rbErr) {}
            }
            console.error("Issue Discharge Advice Error:", e);
            if (e.message && e.message.includes('UNIQUE constraint failed')) {
                return res.status(409).json({
                    success: false,
                    message: "A discharge advice order has already been issued for this admission."
                });
            }
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // GET / Discharge Advice details
    router.get('/discharge-advice/:ipd_number', auth, staffOrDoctor, async (req, res) => {
        try {
            const d = db();
            const advice = await d.get(`
                SELECT da.*, ds.status as summary_status, ds.diagnosis, ds.treatment_advised, ds.follow_up_details
                FROM ipd_discharge_advices da
                LEFT JOIN ipd_discharge_summaries ds ON da.ipd_number = ds.ipd_number
                WHERE da.ipd_number = ?
                ORDER BY da.id DESC LIMIT 1
            `, [req.params.ipd_number]);

            if (!advice) {
                return res.json({ success: false, message: 'No discharge advice found for this IPD admission.' });
            }
            res.json({ success: true, advice });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Mount Router
    app.use('/api/doctor', router);
    console.log("✅ Doctor API routes mounted on /api/doctor");
}

module.exports = { initDoctorRoutes };
