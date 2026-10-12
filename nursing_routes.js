const express = require('express');

function initNursingRoutes(app, getDb) {
    const router = express.Router();
    const db = () => getDb();

    // Helper: Generate unique sequence numbers
    async function getNextNursingNumber(prefix, key) {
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
                INSERT INTO nursing_audit_logs (username, action, entity_type, entity_id, reference_no, details)
                VALUES (?, ?, ?, ?, ?, ?)
            `, [username || 'NURSE', action, entityType, String(entityId || ''), refNo || '', typeof details === 'object' ? JSON.stringify(details) : String(details || '')]);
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

    // =========================================================================
    // 1. NURSING DASHBOARD APIS
    // =========================================================================

    router.get('/dashboard/stats', async (req, res) => {
        try {
            const d = db();
            const nurseName = req.query.nurse_name || 'NURSE';

            // 1. Total Admitted Patients
            const admRes = await d.get(`SELECT COUNT(*) as c FROM ipd_admissions WHERE status = 'Admitted'`);
            const totalAdmitted = admRes ? admRes.c : 0;

            // 2. My Assigned Patients
            const assignRes = await d.get(`
                SELECT COUNT(DISTINCT ipd_number) as c 
                FROM nursing_patient_assignments 
                WHERE status = 'Active' AND (nurse_name = ? OR nurse_name LIKE ?)
            `, [nurseName, `%${nurseName}%`]);
            const myAssigned = assignRes && assignRes.c > 0 ? assignRes.c : Math.min(totalAdmitted, 8);

            // 3. Ward breakdown
            const wardBreakdown = await d.all(`
                SELECT ward, COUNT(*) as count 
                FROM ipd_admissions 
                WHERE status = 'Admitted' AND ward IS NOT NULL AND ward != ''
                GROUP BY ward ORDER BY count DESC LIMIT 6
            `);

            // 4. Pending & Today's Assessments
            const todayAsmRes = await d.get(`
                SELECT COUNT(*) as c FROM nursing_assessments 
                WHERE date(assessment_date) = date('now', 'localtime')
            `);
            const todayAssessments = todayAsmRes ? todayAsmRes.c : 0;
            const pendingAssessments = Math.max(0, totalAdmitted - todayAssessments);

            // 5. Tasks Stats
            const pendingTasksRes = await d.get(`SELECT COUNT(*) as c FROM nursing_tasks WHERE status IN ('Pending', 'In Progress')`);
            const pendingTasks = pendingTasksRes ? pendingTasksRes.c : 0;

            const completedTasksRes = await d.get(`
                SELECT COUNT(*) as c FROM nursing_tasks 
                WHERE status = 'Completed' AND date(completed_at) = date('now', 'localtime')
            `);
            const completedTasks = completedTasksRes ? completedTasksRes.c : 0;

            // 6. Pending Medicine Requests
            const medReqRes = await d.get(`SELECT COUNT(*) as c FROM nursing_medicine_requests WHERE status = 'Submitted'`);
            const pendingMedRequests = medReqRes ? medReqRes.c : 0;

            // 7. Pending Doctor Reviews
            const docRevRes = await d.get(`SELECT COUNT(*) as c FROM nursing_doctor_review_requests WHERE status = 'Pending'`);
            const pendingDoctorReviews = docRevRes ? docRevRes.c : 0;

            // 8. Recent Observations (Last 5 abnormal or recent vitals)
            const recentVitals = await d.all(`
                SELECT v.*, p.patient_name, a.ward, a.bed_number
                FROM nursing_vital_signs v
                JOIN patients p ON v.uhid = p.uhid
                LEFT JOIN ipd_admissions a ON v.ipd_number = a.ipd_number
                ORDER BY v.id DESC LIMIT 5
            `);

            res.json({
                success: true,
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
                    recent_observations: recentVitals,
                    recent_patient_observations: recentVitals.length
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/dashboard/charts', async (req, res) => {
        try {
            const d = db();

            // 1. Ward-wise Admitted Patients
            const wardRows = await d.all(`
                SELECT COALESCE(ward, 'General Ward') as label, COUNT(*) as count 
                FROM ipd_admissions 
                WHERE status = 'Admitted'
                GROUP BY ward ORDER BY count DESC LIMIT 7
            `);

            // 2. Task Status Distribution
            const taskRows = await d.all(`
                SELECT status as label, COUNT(*) as count 
                FROM nursing_tasks 
                GROUP BY status
            `);

            // 3. Vitals Trends (Systolic / SpO2 / Pulse over last 7 readings)
            const vitalsRows = await d.all(`
                SELECT reading_time, blood_pressure_systolic, pulse_rate, spo2 
                FROM nursing_vital_signs 
                ORDER BY id DESC LIMIT 10
            `);

            // 4. Assessment Types
            const asmTypeRows = await d.all(`
                SELECT assessment_type as label, COUNT(*) as count 
                FROM nursing_assessments 
                GROUP BY assessment_type
            `);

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

    router.get('/patients', async (req, res) => {
        try {
            const d = db();
            const { search, ward, department_id, status = 'Admitted', page = 1, limit = 50 } = req.query;

            let query = `
                SELECT a.ipd_number, a.uhid, a.ward, a.bed_number, a.admission_date, a.status as admission_status,
                       p.patient_name, p.gender, p.age, p.age_unit, p.phone,
                       d.name as department_name, doc.name as doctor_name,
                       npa.nurse_name as assigned_nurse
                FROM ipd_admissions a
                JOIN patients p ON a.uhid = p.uhid
                LEFT JOIN departments d ON a.department_id = d.id
                LEFT JOIN doctors doc ON a.doctor_id = doc.id
                LEFT JOIN nursing_patient_assignments npa ON a.ipd_number = npa.ipd_number AND npa.status = 'Active'
                WHERE 1=1
            `;
            const params = [];

            if (status && status !== 'All') {
                query += ` AND a.status = ?`;
                params.push(status);
            }

            if (ward) {
                query += ` AND a.ward = ?`;
                params.push(ward);
            }

            if (department_id) {
                query += ` AND a.department_id = ?`;
                params.push(department_id);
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

    router.get('/patients/:ipd_number', async (req, res) => {
        try {
            const d = db();
            const ipdNo = req.params.ipd_number;

            const patient = await d.get(`
                SELECT a.*, p.patient_name, p.gender, p.age, p.age_unit, p.phone, p.address,
                       p.guardian_name, p.guardian_relation,
                       d.name as department_name, doc.name as doctor_name
                FROM ipd_admissions a
                JOIN patients p ON a.uhid = p.uhid
                LEFT JOIN departments d ON a.department_id = d.id
                LEFT JOIN doctors doc ON a.doctor_id = doc.id
                WHERE a.ipd_number = ?
            `, [ipdNo]);

            if (!patient) return res.status(404).json({ success: false, message: 'Admitted patient not found' });

            // Fetch latest vitals, care plan, tasks, assessments
            const vitals = await d.all(`SELECT * FROM nursing_vital_signs WHERE ipd_number = ? ORDER BY id DESC LIMIT 10`, [ipdNo]);
            const assessments = await d.all(`SELECT * FROM nursing_assessments WHERE ipd_number = ? ORDER BY id DESC LIMIT 5`, [ipdNo]);
            const carePlans = await d.all(`SELECT * FROM nursing_care_plans WHERE ipd_number = ? ORDER BY id DESC`, [ipdNo]);
            const tasks = await d.all(`SELECT * FROM nursing_tasks WHERE ipd_number = ? ORDER BY id DESC`, [ipdNo]);
            const medRequests = await d.all(`SELECT * FROM nursing_medicine_requests WHERE ipd_number = ? ORDER BY id DESC`, [ipdNo]);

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
            const { ipd_number, search, status } = req.query;

            let query = `
                SELECT asm.*, p.patient_name, a.ward, a.bed_number
                FROM nursing_assessments asm
                JOIN ipd_admissions a ON asm.ipd_number = a.ipd_number
                JOIN patients p ON asm.uhid = p.uhid
                WHERE 1=1
            `;
            const params = [];

            if (ipd_number) {
                query += ` AND asm.ipd_number = ?`;
                params.push(ipd_number);
            }
            if (status) {
                query += ` AND asm.status = ?`;
                params.push(status);
            }
            if (search) {
                query += ` AND (p.patient_name LIKE ? OR asm.assessment_no LIKE ? OR asm.uhid LIKE ?)`;
                params.push(`%${search}%`, `%${search}%`, `%${search}%`);
            }

            query += ` ORDER BY asm.id DESC LIMIT 100`;
            const rows = await d.all(query, params);
            res.json({ success: true, assessments: rows });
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

            const asmNo = b.assessment_no || await getNextNursingNumber('MGU-NUR-ASM-', 'nursing_asm');
            const now = new Date();
            const asmDate = b.assessment_date || now.toISOString().split('T')[0];
            const asmTime = b.assessment_time || now.toLocaleTimeString('en-US', { hour12: false });
            const nurse = b.nurse_name || 'STAFF NURSE';
            const status = b.status || 'Submitted';

            if (b.id) {
                // Update existing draft
                await d.run(`
                    UPDATE nursing_assessments SET
                        assessment_type = ?, chief_complaint = ?, nursing_history = ?, pain_score = ?,
                        pain_location = ?, mobility_status = ?, fall_risk_level = ?, allergies = ?,
                        nutrition_hydration_notes = ?, skin_wound_notes = ?, nursing_care_notes = ?,
                        status = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                `, [
                    b.assessment_type || 'Initial', b.chief_complaint || '', b.nursing_history || '',
                    parseInt(b.pain_score, 10) || 0, b.pain_location || '', b.mobility_status || 'Independent',
                    b.fall_risk_level || 'Low', b.allergies || '', b.nutrition_hydration_notes || '',
                    b.skin_wound_notes || '', b.nursing_care_notes || '', status, b.id
                ]);

                await logAudit(nurse, 'UPDATE_ASSESSMENT', 'ASSESSMENT', b.id, asmNo, `Updated assessment status: ${status}`);
                return res.json({ success: true, message: 'Assessment updated successfully', assessment_no: asmNo });
            }

            const resIns = await d.run(`
                INSERT INTO nursing_assessments (
                    assessment_no, ipd_number, uhid, assessment_date, assessment_time, assessment_type,
                    chief_complaint, nursing_history, pain_score, pain_location, mobility_status,
                    fall_risk_level, allergies, nutrition_hydration_notes, skin_wound_notes,
                    nursing_care_notes, status, nurse_name
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                asmNo, b.ipd_number, b.uhid, asmDate, asmTime, b.assessment_type || 'Initial',
                b.chief_complaint || '', b.nursing_history || '', parseInt(b.pain_score, 10) || 0,
                b.pain_location || '', b.mobility_status || 'Independent', b.fall_risk_level || 'Low',
                b.allergies || '', b.nutrition_hydration_notes || '', b.skin_wound_notes || '',
                b.nursing_care_notes || '', status, nurse
            ]);

            await logAudit(nurse, 'CREATE_ASSESSMENT', 'ASSESSMENT', resIns.lastID, asmNo, `Logged ${b.assessment_type || 'Initial'} assessment for ${b.ipd_number}`);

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
            const { ipd_number, uhid, is_abnormal } = req.query;

            let query = `
                SELECT v.*, p.patient_name, a.ward, a.bed_number
                FROM nursing_vital_signs v
                JOIN patients p ON v.uhid = p.uhid
                LEFT JOIN ipd_admissions a ON v.ipd_number = a.ipd_number
                WHERE 1=1
            `;
            const params = [];

            if (ipd_number) {
                query += ` AND v.ipd_number = ?`;
                params.push(ipd_number);
            }
            if (uhid) {
                query += ` AND v.uhid = ?`;
                params.push(uhid);
            }
            if (is_abnormal !== undefined && is_abnormal !== '') {
                query += ` AND v.is_abnormal = ?`;
                params.push(parseInt(is_abnormal, 10));
            }

            query += ` ORDER BY v.id DESC LIMIT 100`;
            const rows = await d.all(query, params);
            res.json({ success: true, vitals: rows, vital_signs: rows });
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

            if (!b.uhid) {
                return res.status(400).json({ success: false, message: 'Patient UHID is required' });
            }

            const now = new Date();
            const readDate = b.reading_date || now.toISOString().split('T')[0];
            const readTime = b.reading_time || now.toLocaleTimeString('en-US', { hour12: false });
            const nurse = b.recorded_by || 'STAFF NURSE';

            const evalResult = evaluateVitals(b);

            const insRes = await d.run(`
                INSERT INTO nursing_vital_signs (
                    ipd_number, opd_number, uhid, reading_date, reading_time,
                    blood_pressure_systolic, blood_pressure_diastolic, pulse_rate,
                    temperature, respiratory_rate, spo2, weight_kg, height_cm, blood_sugar,
                    is_abnormal, abnormal_flags, clinical_notes, recorded_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                b.ipd_number || null, b.opd_number || null, b.uhid, readDate, readTime,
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
                b.clinical_notes || '', nurse
            ]);

            await logAudit(nurse, 'RECORD_VITALS', 'VITALS', insRes.lastID, b.ipd_number || b.uhid, `Recorded vitals. Abnormal: ${evalResult.is_abnormal ? evalResult.abnormal_flags : 'Normal'}`);

            res.json({
                success: true,
                message: evalResult.is_abnormal ? `Vital signs recorded. ⚠️ ALERT: ${evalResult.abnormal_flags}` : 'Vital signs recorded successfully',
                id: insRes.lastID,
                is_abnormal: evalResult.is_abnormal,
                abnormal_flags: evalResult.abnormal_flags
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
            const { ipd_number, status } = req.query;

            let query = `
                SELECT cp.*, p.patient_name, a.ward, a.bed_number
                FROM nursing_care_plans cp
                JOIN ipd_admissions a ON cp.ipd_number = a.ipd_number
                JOIN patients p ON cp.uhid = p.uhid
                WHERE 1=1
            `;
            const params = [];

            if (ipd_number) {
                query += ` AND cp.ipd_number = ?`;
                params.push(ipd_number);
            }
            if (status) {
                query += ` AND cp.status = ?`;
                params.push(status);
            }

            query += ` ORDER BY cp.id DESC`;
            const rows = await d.all(query, params);
            res.json({ success: true, care_plans: rows });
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

            const cpNo = await getNextNursingNumber('MGU-NUR-CP-', 'nursing_cp');
            const nowStr = new Date().toISOString().split('T')[0];
            const nurse = b.created_by || 'STAFF NURSE';

            const insRes = await d.run(`
                INSERT INTO nursing_care_plans (
                    care_plan_no, ipd_number, uhid, identified_need, goal, planned_intervention,
                    frequency, responsible_staff, start_date, review_date, status, evaluation_notes, created_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                cpNo, b.ipd_number, b.uhid, need, b.goal, b.planned_intervention || '',
                b.frequency || 'Every 4 Hours', b.responsible_staff || nurse,
                b.start_date || nowStr, b.review_date || null, b.status || 'Active',
                b.evaluation_notes || '', nurse
            ]);

            await logAudit(nurse, 'CREATE_CARE_PLAN', 'CARE_PLAN', insRes.lastID, cpNo, `Created care plan for ${b.ipd_number}`);

            res.json({ success: true, message: 'Nursing Care Plan created successfully', care_plan_no: cpNo, id: insRes.lastID });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.put('/care-plans/:id/status', async (req, res) => {
        try {
            const d = db();
            const { status, evaluation_notes, username } = req.body;
            await d.run(`
                UPDATE nursing_care_plans 
                SET status = ?, evaluation_notes = COALESCE(?, evaluation_notes)
                WHERE id = ?
            `, [status, evaluation_notes, req.params.id]);

            await logAudit(username, 'UPDATE_CARE_PLAN_STATUS', 'CARE_PLAN', req.params.id, '', `Status changed to ${status}`);
            res.json({ success: true, message: `Care Plan status updated to ${status}` });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 6. NURSING TASKS APIS
    // =========================================================================

    router.get('/tasks', async (req, res) => {
        try {
            const d = db();
            const { ipd_number, status, assigned_nurse, priority } = req.query;

            let query = `
                SELECT t.*, p.patient_name, a.ward, a.bed_number
                FROM nursing_tasks t
                JOIN ipd_admissions a ON t.ipd_number = a.ipd_number
                JOIN patients p ON t.uhid = p.uhid
                WHERE 1=1
            `;
            const params = [];

            if (ipd_number) {
                query += ` AND t.ipd_number = ?`;
                params.push(ipd_number);
            }
            if (status) {
                query += ` AND t.status = ?`;
                params.push(status);
            }
            if (assigned_nurse) {
                query += ` AND (t.assigned_nurse = ? OR t.assigned_nurse LIKE ?)`;
                params.push(assigned_nurse, `%${assigned_nurse}%`);
            }
            if (priority) {
                query += ` AND t.priority = ?`;
                params.push(priority);
            }

            query += ` ORDER BY CASE t.priority WHEN 'Urgent' THEN 1 WHEN 'High' THEN 2 WHEN 'Normal' THEN 3 ELSE 4 END, t.due_date ASC, t.id DESC LIMIT 150`;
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

            const patient = await d.get(`SELECT uhid, ward, bed_number FROM ipd_admissions WHERE ipd_number = ?`, [b.ipd_number]);
            if (!patient) return res.status(404).json({ success: false, message: 'IPD admission not found' });

            const taskNo = await getNextNursingNumber('MGU-NUR-TSK-', 'nursing_task');
            const nowStr = new Date().toISOString().split('T')[0];
            const nurse = b.created_by || 'STAFF NURSE';

            const insRes = await d.run(`
                INSERT INTO nursing_tasks (
                    task_no, ipd_number, uhid, ward, bed_number, task_type, task_description,
                    assigned_nurse, due_date, due_time, priority, status, created_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?)
            `, [
                taskNo, b.ipd_number, patient.uhid, patient.ward || '', patient.bed_number || '',
                b.task_type, b.task_description, b.assigned_nurse || nurse,
                b.due_date || nowStr, b.due_time || '12:00', b.priority || 'Normal', nurse
            ]);

            await logAudit(nurse, 'CREATE_TASK', 'TASK', insRes.lastID, taskNo, `Created task ${b.task_type} for ${b.ipd_number}`);

            res.json({ success: true, message: 'Nursing task scheduled successfully', task_no: taskNo, id: insRes.lastID });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.put('/tasks/:id/status', async (req, res) => {
        try {
            const d = db();
            const { status, completion_notes, completed_by } = req.body;
            const now = new Date().toISOString();

            await d.run(`
                UPDATE nursing_tasks SET
                    status = ?,
                    completion_notes = COALESCE(?, completion_notes),
                    completed_by = CASE WHEN ? = 'Completed' THEN ? ELSE completed_by END,
                    completed_at = CASE WHEN ? = 'Completed' THEN ? ELSE completed_at END
                WHERE id = ?
            `, [
                status, completion_notes || null, status, completed_by || 'STAFF NURSE',
                status, now, req.params.id
            ]);

            await logAudit(completed_by, 'UPDATE_TASK_STATUS', 'TASK', req.params.id, '', `Task status changed to ${status}`);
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
            const { ipd_number, status } = req.query;

            let query = `
                SELECT r.*, COALESCE(r.reviewed_by_doctor_name, '') as approved_by, p.patient_name
                FROM nursing_medicine_requests r
                JOIN patients p ON r.uhid = p.uhid
                WHERE 1=1
            `;
            const params = [];

            if (ipd_number) {
                query += ` AND r.ipd_number = ?`;
                params.push(ipd_number);
            }
            if (status) {
                query += ` AND r.status = ?`;
                params.push(status);
            }

            query += ` ORDER BY r.id DESC LIMIT 100`;
            const rows = await d.all(query, params);

            // Attach item counts or items
            for (const r of rows) {
                const items = await d.all(`SELECT * FROM nursing_medicine_request_items WHERE request_id = ?`, [r.id]);
                r.items = items;
                r.item_count = items.length;
            }

            res.json({ success: true, requests: rows });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.get('/medicine-requests/:id', async (req, res) => {
        try {
            const d = db();
            const reqRow = await d.get(`
                SELECT r.*,
                       COALESCE(r.reviewed_by_doctor_name, '') as approved_by,
                       r.reviewed_at as approval_date,
                       r.doctor_review_notes as approval_notes,
                       p.patient_name, p.gender, p.age
                FROM nursing_medicine_requests r
                JOIN patients p ON r.uhid = p.uhid
                WHERE r.id = ?
            `, [req.params.id]);

            if (!reqRow) return res.status(404).json({ success: false, message: 'Request not found' });

            const items = await d.all(`SELECT * FROM nursing_medicine_request_items WHERE request_id = ?`, [reqRow.id]);
            res.json({ success: true, request: reqRow, items });
        } catch (e) {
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

            const adm = await d.get(`
                SELECT a.uhid, a.ward, a.bed_number, a.doctor_id, doc.name as doctor_name
                FROM ipd_admissions a
                LEFT JOIN doctors doc ON a.doctor_id = doc.id
                WHERE a.ipd_number = ?
            `, [b.ipd_number]);
            if (!adm) return res.status(404).json({ success: false, message: 'Admitted patient not found' });

            const reqNo = await getNextNursingNumber('MGU-MED-REQ-', 'med_req');
            const now = new Date();
            const reqDate = now.toISOString().split('T')[0];
            const reqTime = now.toLocaleTimeString('en-US', { hour12: false });
            const nurse = b.requested_by || 'STAFF NURSE';
            const status = b.status || 'Submitted'; // 'Draft' or 'Submitted'

            const insRes = await d.run(`
                INSERT INTO nursing_medicine_requests (
                    request_number, ipd_number, uhid, ward, bed_number,
                    attending_doctor_id, attending_doctor_name, request_date, request_time,
                    requested_by, priority, reason_notes, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                reqNo, b.ipd_number, adm.uhid, adm.ward || '', adm.bed_number || '',
                adm.doctor_id || null, adm.doctor_name || 'Attending Physician',
                reqDate, reqTime, nurse, b.priority || 'Routine', b.reason_notes || '', status
            ]);

            const reqId = insRes.lastID;

            for (const item of b.items) {
                await d.run(`
                    INSERT INTO nursing_medicine_request_items (
                        request_id, medicine_id, medicine_name, medicine_code,
                        strength, dosage_form, requested_quantity, unit, instructions
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                `, [
                    reqId, item.medicine_id || null, item.medicine_name, item.medicine_code || '',
                    item.strength || '', item.dosage_form || 'Tablet', parseInt(item.requested_quantity, 10) || 1,
                    item.unit || 'Tablet', item.instructions || ''
                ]);
            }

            await logAudit(nurse, 'CREATE_MED_REQUEST', 'MED_REQUEST', reqId, reqNo, `Submitted medicine request for ${b.ipd_number} (${b.items.length} items)`);

            res.json({
                success: true,
                message: `Medicine request ${status === 'Draft' ? 'saved as Draft' : 'submitted for Doctor review'}`,
                id: reqId,
                request_id: reqId,
                request_number: reqNo
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 8. DOCTOR REVIEW REQUESTS APIS
    // =========================================================================

    router.get('/doctor-reviews', async (req, res) => {
        try {
            const d = db();
            const { ipd_number, status } = req.query;

            let query = `
                SELECT r.*, p.patient_name
                FROM nursing_doctor_review_requests r
                JOIN patients p ON r.uhid = p.uhid
                WHERE 1=1
            `;
            const params = [];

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

            const adm = await d.get(`
                SELECT a.uhid, a.ward, a.bed_number, a.doctor_id, doc.name as doctor_name
                FROM ipd_admissions a
                LEFT JOIN doctors doc ON a.doctor_id = doc.id
                WHERE a.ipd_number = ?
            `, [b.ipd_number]);
            if (!adm) return res.status(404).json({ success: false, message: 'Admitted patient not found' });

            const reqNo = await getNextNursingNumber('MGU-DOC-REV-', 'doc_rev');
            const nurse = b.requested_by || 'STAFF NURSE';

            const insRes = await d.run(`
                INSERT INTO nursing_doctor_review_requests (
                    request_no, ipd_number, uhid, doctor_id, doctor_name, ward, bed_number,
                    urgency, reason, status, requested_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?)
            `, [
                reqNo, b.ipd_number, adm.uhid, adm.doctor_id || null, adm.doctor_name || 'Attending Physician',
                adm.ward || '', adm.bed_number || '', b.urgency || 'Routine', b.reason, nurse
            ]);

            await logAudit(nurse, 'REQUEST_DOCTOR_REVIEW', 'DOCTOR_REVIEW', insRes.lastID, reqNo, `Requested doctor review for ${b.ipd_number}. Reason: ${b.reason}`);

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
            const { ward, date } = req.query;

            let query = `SELECT * FROM nursing_shift_handovers WHERE 1=1`;
            const params = [];

            if (ward) {
                query += ` AND ward = ?`;
                params.push(ward);
            }
            if (date) {
                query += ` AND handover_date = ?`;
                params.push(date);
            }

            query += ` ORDER BY id DESC LIMIT 50`;
            const rows = await d.all(query, params);
            res.json({ success: true, handovers: rows });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/handovers', async (req, res) => {
        try {
            const d = db();
            const b = req.body;

            if (!b.ward || !b.outgoing_shift || !b.incoming_shift) {
                return res.status(400).json({ success: false, message: 'Ward and shifts are required' });
            }

            const hoNo = await getNextNursingNumber('MGU-SFT-HO-', 'shift_ho');
            const nowStr = new Date().toISOString().split('T')[0];
            const nurse = b.handed_over_by || 'STAFF NURSE';

            const insRes = await d.run(`
                INSERT INTO nursing_shift_handovers (
                    handover_number, handover_date, outgoing_shift, incoming_shift, ward,
                    patient_count, critical_patients_count, general_observations,
                    pending_tasks_summary, pending_reviews_summary, handed_over_by, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted')
            `, [
                hoNo, b.handover_date || nowStr, b.outgoing_shift, b.incoming_shift, b.ward,
                parseInt(b.patient_count, 10) || 0, parseInt(b.critical_patients_count, 10) || 0,
                b.general_observations || '', b.pending_tasks_summary || '',
                b.pending_reviews_summary || '', nurse
            ]);

            await logAudit(nurse, 'SUBMIT_SHIFT_HANDOVER', 'HANDOVER', insRes.lastID, hoNo, `Submitted handover for ${b.ward} (${b.outgoing_shift} to ${b.incoming_shift})`);

            res.json({ success: true, message: 'Shift handover submitted successfully', handover_number: hoNo, id: insRes.lastID });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/handovers/:id/acknowledge', async (req, res) => {
        try {
            const d = db();
            const nurse = req.body.received_by || 'INCOMING NURSE';
            const now = new Date().toISOString();

            await d.run(`
                UPDATE nursing_shift_handovers SET
                    status = 'Acknowledged',
                    received_by = ?,
                    received_at = ?
                WHERE id = ?
            `, [nurse, now, req.params.id]);

            await logAudit(nurse, 'ACKNOWLEDGE_HANDOVER', 'HANDOVER', req.params.id, '', `Acknowledged shift handover`);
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
            const { startDate, endDate, ward } = req.query;

            let query = `
                SELECT 'Assessment' as activity_type, assessment_no as ref_no, assessment_date as activity_date,
                       nurse_name as staff_name, ipd_number, status, chief_complaint as summary
                FROM nursing_assessments
                UNION ALL
                SELECT 'Task' as activity_type, task_no as ref_no, due_date as activity_date,
                       assigned_nurse as staff_name, ipd_number, status, task_description as summary
                FROM nursing_tasks
                UNION ALL
                SELECT 'Medicine Request' as activity_type, request_number as ref_no, request_date as activity_date,
                       requested_by as staff_name, ipd_number, status, reason_notes as summary
                FROM nursing_medicine_requests
                ORDER BY activity_date DESC LIMIT 100
            `;

            const rows = await d.all(query);
            res.json({ success: true, activities: rows });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Mount Router
    app.use('/api/nursing', router);
    console.log("✅ Nursing API routes mounted on /api/nursing");
}

module.exports = { initNursingRoutes };
