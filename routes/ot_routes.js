const { requirePermission } = require('../middleware/auth_middleware');

function pad(n) {
    return String(n).padStart(2, '0');
}

function initOtRoutes(app, { getDb, beginTx, commitTx, rollbackTx }) {
    const db = () => getDb();

    // Protect all OT, Delivery, Patient OT Search, and OT Report endpoints
    const otGuard = requirePermission(() => getDb(), 'OT');
    app.use([
        '/api/ot',
        '/api/patient/search_reg_for_ot',
        '/api/delivery',
        '/api/reports/operation_details',
        '/api/reports/operation_census',
        '/api/reports/birth_summary',
        '/api/reports/delivery_census'
    ], otGuard);

    app.use(['/api/ot', '/api/delivery'], (req, res, next) => {
        if (['POST'].includes(req.method) && req.user && !req.user.permissions['Save']) {
            return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Save' permission for OT operations." });
        }
        if (['PUT', 'PATCH', 'DELETE'].includes(req.method) && req.user && !req.user.permissions['Edit']) {
            return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Edit' permission for OT operations." });
        }
        next();
    });

    async function getNextOtNumber() {
        const d = db();
        const now = new Date();
        const dateStr = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
        const seqKey = `OT_NO_${dateStr}`;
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
            seqVal = (row ? row.current_value : 0) + 1;
            await d.run(`
                INSERT INTO pharmacy_sequences (sequence_key, current_value)
                VALUES (?, ?)
                ON CONFLICT(sequence_key) DO UPDATE SET current_value = ?
            `, [seqKey, seqVal, seqVal]);
        }
        let candidate = `OT-${dateStr}-${String(seqVal).padStart(4, '0')}`;
        while (await d.get('SELECT 1 FROM ot_registrations WHERE ot_no = ?', [candidate])) {
            seqVal++;
            candidate = `OT-${dateStr}-${String(seqVal).padStart(4, '0')}`;
        }
        await d.run('UPDATE pharmacy_sequences SET current_value = ? WHERE sequence_key = ?', [seqVal, seqKey]);
        return candidate;
    }

    // Patient lookup for OT & Delivery (uses real patients, ipd_admissions, opd_visits)
    app.get('/api/patient/search_reg_for_ot', async (req, res) => {
        try {
            const d = db();
            const regNo = (req.query.regNo || '').trim();
            if (!regNo) return res.json({ success: false, message: 'Registration number required' });

            let record = null;

            // 1. Check IPD Admissions (by ipd_number or uhid)
            const ipdRow = await d.get(`
                SELECT
                    p.uhid, p.patient_name, p.guardian_name, p.guardian_relation, p.age, p.age_unit,
                    p.gender, p.address, p.city, p.state, p.phone,
                    a.ipd_number, a.ward, a.bed_number, a.unit, a.admission_date, a.status as ipd_status,
                    dep.name as department_name, doc.name as doctor_name
                FROM ipd_admissions a
                JOIN patients p ON a.uhid = p.uhid
                LEFT JOIN departments dep ON a.department_id = dep.id
                LEFT JOIN doctors doc ON a.doctor_id = doc.id
                WHERE UPPER(a.ipd_number) = UPPER(?)
                ORDER BY a.created_at DESC LIMIT 1
            `, [regNo]);

            if (ipdRow) {
                record = {
                    ...ipdRow,
                    cr_no: ipdRow.uhid,
                    reg_no: ipdRow.ipd_number,
                    pi_no: ipdRow.ipd_number,
                    sex: ipdRow.gender,
                    department: ipdRow.department_name || '',
                    consultant: ipdRow.doctor_name || '',
                    bed_no: ipdRow.bed_number || '',
                    registration_date: ipdRow.admission_date || '',
                    patient_type: 'IPD'
                };
            }

            // 2. Check OPD Visits (by opd_number or uhid)
            if (!record) {
                const opdRow = await d.get(`
                    SELECT
                        p.uhid, p.patient_name, p.guardian_name, p.guardian_relation, p.age, p.age_unit,
                        p.gender, p.address, p.city, p.state, p.phone,
                        v.opd_number, v.unit, v.visit_date, v.visit_time, v.created_at,
                        dep.name as department_name, doc.name as doctor_name
                    FROM opd_visits v
                    JOIN patients p ON v.uhid = p.uhid
                    LEFT JOIN departments dep ON v.department_id = dep.id
                    LEFT JOIN doctors doc ON v.doctor_id = doc.id
                    WHERE v.opd_number = ? OR p.uhid = ?
                    ORDER BY v.created_at DESC LIMIT 1
                `, [regNo, regNo]);

                if (opdRow) {
                    record = {
                        ...opdRow,
                        cr_no: opdRow.uhid,
                        reg_no: opdRow.opd_number,
                        sex: opdRow.gender,
                        department: opdRow.department_name || '',
                        consultant: opdRow.doctor_name || '',
                        opd_date: opdRow.visit_date || '',
                        registration_date: opdRow.visit_date || '',
                        patient_type: 'OPD'
                    };
                }
            }

            // 3. Fallback: Direct patients lookup by UHID
            if (!record) {
                const pt = await d.get(`SELECT * FROM patients WHERE uhid = ?`, [regNo]);
                if (pt) {
                    record = {
                        ...pt,
                        cr_no: pt.uhid,
                        reg_no: pt.uhid,
                        sex: pt.gender,
                        department: '',
                        department_name: '',
                        unit: '',
                        consultant: '',
                        doctor_name: '',
                        patient_type: 'OPD'
                    };
                }
            }

            if (record) {
                res.json({ success: true, patient: record, data: record });
            } else {
                res.json({ success: false, message: 'Patient not found' });
            }
        } catch (err) {
            console.error("Error in search_reg_for_ot:", err);
            res.status(500).json({ success: false, message: 'Server error: ' + err.message });
        }
    });

    // Save OT Registration
    app.post('/api/ot/save_registration', async (req, res) => {
        await beginTx();
        try {
            const d = db();
            const data = req.body || {};
            if (!data.uhid || !data.reg_no || !data.op_date) {
                await rollbackTx();
                return res.status(400).json({ success: false, message: 'UHID, Registration No., and Operation Date are required.' });
            }

            const existing = await d.get(
                'SELECT rowid as id, ot_no FROM ot_registrations WHERE reg_no = ? AND COALESCE(op_date, ot_date) = ?',
                [data.reg_no, data.op_date]
            );
            if (existing) {
                await rollbackTx();
                return res.json({ success: false, duplicate: true, message: 'OT registration already exists for this patient and operation date.' });
            }

            const otNo = await getNextOtNumber();
            let deptId = null;
            if (data.op_dept) {
                const dep = await d.get('SELECT id FROM departments WHERE LOWER(name) = LOWER(?) LIMIT 1', [data.op_dept.trim()]);
                if (dep) deptId = dep.id;
            }
            const ipdMatch = (data.patient_type === 'IPD' || String(data.reg_no).toUpperCase().startsWith('IP'))
                ? await d.get('SELECT ipd_number FROM ipd_admissions WHERE UPPER(ipd_number) = UPPER(?)', [data.reg_no])
                : null;

            const result = await d.run(`
                INSERT INTO ot_registrations (
                    ot_no, ot_reg_id, uhid, ipd_number, reg_no, patient_name, patient_type,
                    department_id, unit, op_dept, op_unit, diagnosis, procedure,
                    ot_date, op_date, start_time, duration,
                    surgeon, asst_surgeon, anaesthetist, asst_anaesthetist,
                    anaesthesia_type, surgical_type, hpe, operation_type, surgery_type,
                    planned_emergency, ot_source, special_instructions, remarks, created_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                otNo, otNo, data.uhid, ipdMatch ? ipdMatch.ipd_number : null, data.reg_no, data.patient_name || '', data.patient_type || 'OPD',
                deptId, data.op_unit || '', data.op_dept || '', data.op_unit || '', data.diagnosis || '', data.procedure || '',
                data.op_date, data.op_date, data.start_time || null, data.duration || null,
                data.surgeon || '', data.asst_surgeon || null, data.anaesthetist || '', data.asst_anaesthetist || null,
                data.anaesthesia_type || '', data.surgical_type || null, data.hpe || null, data.surgery_type || '', data.surgery_type || '',
                data.ot_source || '', data.ot_source || '', data.remarks || '', data.remarks || '', data.created_by || (req.user && req.user.username) || 'System'
            ]);

            await commitTx();
            res.json({ success: true, id: result.lastID, ot_id: otNo, ot_no: otNo });
        } catch (err) {
            await rollbackTx();
            console.error("Error in save_registration:", err);
            res.status(500).json({ success: false, message: 'Server error: ' + err.message });
        }
    });

    // Search OT Registrations for Edit Registration
    app.get('/api/ot/search_registrations', async (req, res) => {
        try {
            const d = db();
            const { query, from_date, to_date } = req.query;
            let sql = `
                SELECT r.rowid as id, r.*, p.age, p.gender as sex, p.address, p.guardian_name
                FROM ot_registrations r
                LEFT JOIN patients p ON r.uhid = p.uhid
                WHERE 1=1
            `;
            const params = [];

            if (query) {
                sql += ' AND (r.reg_no LIKE ? OR r.uhid LIKE ? OR r.ot_no LIKE ? OR r.patient_name LIKE ?)';
                const q = `%${query.trim()}%`;
                params.push(q, q, q, q);
            }
            if (from_date) {
                sql += ' AND date(COALESCE(r.op_date, r.ot_date)) >= date(?)';
                params.push(from_date);
            }
            if (to_date) {
                sql += ' AND date(COALESCE(r.op_date, r.ot_date)) <= date(?)';
                params.push(to_date);
            }

            sql += ' ORDER BY r.rowid DESC LIMIT 100';
            const results = await d.all(sql, params);
            res.json({ success: true, results });
        } catch (err) {
            console.error("Error searching OT registrations:", err);
            res.status(500).json({ success: false, message: err.message });
        }
    });

    // Update OT Registration
    app.put('/api/ot/update_registration', async (req, res) => {
        await beginTx();
        try {
            const d = db();
            const data = req.body || {};
            const editId = data.ot_id;
            if (!editId) {
                await rollbackTx();
                return res.status(400).json({ success: false, message: 'OT ID missing.' });
            }

            const target = await d.get('SELECT rowid as id, ot_no, reg_no FROM ot_registrations WHERE rowid = ? OR ot_no = ?', [editId, editId]);
            if (!target) {
                await rollbackTx();
                return res.status(404).json({ success: false, message: 'OT Registration record not found.' });
            }

            const existing = await d.get(
                'SELECT rowid as id FROM ot_registrations WHERE reg_no = ? AND COALESCE(op_date, ot_date) = ? AND rowid != ?',
                [data.reg_no || target.reg_no, data.op_date, target.id]
            );
            if (existing) {
                await rollbackTx();
                return res.json({ success: false, message: 'Another OT registration already exists for this patient on this date.' });
            }

            let deptId = null;
            if (data.op_dept) {
                const dep = await d.get('SELECT id FROM departments WHERE LOWER(name) = LOWER(?) LIMIT 1', [data.op_dept.trim()]);
                if (dep) deptId = dep.id;
            }

            await d.run(`
                UPDATE ot_registrations SET
                    diagnosis = ?, procedure = ?, ot_date = ?, op_date = ?,
                    department_id = COALESCE(?, department_id), op_dept = ?, unit = ?, op_unit = ?,
                    surgeon = ?, asst_surgeon = ?, anaesthetist = ?, asst_anaesthetist = ?,
                    anaesthesia_type = ?, surgical_type = ?, hpe = ?,
                    operation_type = COALESCE(?, operation_type), surgery_type = COALESCE(?, surgery_type),
                    planned_emergency = COALESCE(?, planned_emergency), ot_source = COALESCE(?, ot_source),
                    special_instructions = COALESCE(?, special_instructions), remarks = COALESCE(?, remarks)
                WHERE rowid = ?
            `, [
                data.diagnosis, data.procedure, data.op_date, data.op_date,
                deptId, data.op_dept, data.op_unit || '', data.op_unit || '',
                data.surgeon, data.asst_surgeon || null, data.anaesthetist, data.asst_anaesthetist || null,
                data.anaesthesia_type || '', data.surgical_type || null, data.hpe || null,
                data.surgery_type || null, data.surgery_type || null,
                data.ot_source || null, data.ot_source || null,
                data.remarks || null, data.remarks || null,
                target.id
            ]);

            await commitTx();
            res.json({ success: true });
        } catch (err) {
            await rollbackTx();
            console.error("Error updating OT registration:", err);
            res.status(500).json({ success: false, message: 'Server error: ' + err.message });
        }
    });

    // OT Patient Search Window endpoint
    app.get('/api/ot/search', async (req, res) => {
        try {
            const d = db();
            const { from_date, to_date, ipd_no, cr_no, patient_name, department, surgery_type, ot_source } = req.query;
            let sql = `
                SELECT
                    r.rowid as id, r.ot_no, r.uhid, COALESCE(r.reg_no, r.ipd_number) as reg_no,
                    COALESCE(r.patient_name, p.patient_name) as patient_name,
                    p.age, p.gender as sex, p.guardian_name as guardian,
                    COALESCE(r.op_dept, dep.name) as op_dept,
                    COALESCE(r.op_unit, r.unit) as op_unit,
                    COALESCE(r.op_date, r.ot_date) as op_date,
                    COALESCE(r.ot_source, r.planned_emergency) as ot_source,
                    COALESCE(r.surgery_type, r.operation_type) as type,
                    r.diagnosis, r.procedure, r.surgeon as consultant, r.anaesthetist,
                    r.anaesthesia_type, r.surgical_type, r.hpe
                FROM ot_registrations r
                LEFT JOIN patients p ON r.uhid = p.uhid
                LEFT JOIN departments dep ON r.department_id = dep.id
                WHERE 1=1
            `;
            const params = [];

            if (from_date) { sql += ` AND date(COALESCE(r.op_date, r.ot_date)) >= date(?)`; params.push(from_date); }
            if (to_date) { sql += ` AND date(COALESCE(r.op_date, r.ot_date)) <= date(?)`; params.push(to_date); }
            if (ipd_no) { sql += ` AND COALESCE(r.reg_no, r.ipd_number, '') LIKE ?`; params.push(`%${ipd_no}%`); }
            if (cr_no) { sql += ` AND r.uhid LIKE ?`; params.push(`%${cr_no}%`); }
            if (patient_name) { sql += ` AND COALESCE(r.patient_name, p.patient_name, '') LIKE ?`; params.push(`%${patient_name}%`); }
            if (department) { sql += ` AND LOWER(COALESCE(r.op_dept, dep.name, '')) = LOWER(?)`; params.push(department); }
            if (surgery_type) { sql += ` AND LOWER(COALESCE(r.surgery_type, r.operation_type, '')) = LOWER(?)`; params.push(surgery_type); }
            if (ot_source) { sql += ` AND LOWER(COALESCE(r.ot_source, r.planned_emergency, '')) = LOWER(?)`; params.push(ot_source); }

            sql += ` ORDER BY COALESCE(r.op_date, r.ot_date) DESC, r.rowid DESC LIMIT 500`;
            const rows = await d.all(sql, params);
            res.json({ success: true, data: rows });
        } catch (err) {
            console.error("Error in /api/ot/search:", err);
            res.status(500).json({ success: false, message: err.message });
        }
    });

    // Delivery Entry Endpoints
    app.get('/api/delivery/search_entry', async (req, res) => {
        try {
            const d = db();
            const ipdNo = (req.query.ipd_no || '').trim();
            if (!ipdNo) return res.json({ success: false, message: 'IPD No. required' });
            const entry = await d.get(`SELECT * FROM ot_deliveries WHERE UPPER(ipd_no) = UPPER(?) ORDER BY id DESC LIMIT 1`, [ipdNo]);
            if (!entry) return res.json({ success: true, data: null, children: [] });
            const children = await d.all(`SELECT * FROM ot_delivery_children WHERE delivery_id = ? ORDER BY id ASC`, [entry.id]);
            res.json({ success: true, data: entry, children });
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    });

    app.post('/api/delivery/save_entry', async (req, res) => {
        await beginTx();
        try {
            const d = db();
            const b = req.body || {};
            if (!b.ipd_no || !b.delivery_date || !b.delivery_type) {
                await rollbackTx();
                return res.status(400).json({ success: false, message: 'IPD No., Delivery Date, and Delivery Type are required.' });
            }

            const children = Array.isArray(b.children) ? b.children : [];
            const bornCount = children.length || parseInt(b.born_child, 10) || 1;
            const aliveCount = children.length || parseInt(b.alive_child, 10) || 1;
            const deadCount = parseInt(b.dead_child, 10) || 0;

            let entryId = b.id ? parseInt(b.id, 10) : null;
            if (entryId) {
                await d.run(`
                    UPDATE ot_deliveries SET
                        cr_no = ?, source = ?, patient_status = ?, diagnosis = ?,
                        surgeon1 = ?, surgeon2 = ?, anaesthetist = ?, asst_anaesthetist = ?,
                        born_child = ?, alive_child = ?, dead_child = ?,
                        delivery_date = ?, delivery_time = ?, delivery_type = ?,
                        remark = ?, updated_at = datetime('now')
                    WHERE id = ?
                `, [
                    b.cr_no || '', b.source || '', b.patient_status || 'Delivered', b.diagnosis || '',
                    b.surgeon1 || '', b.surgeon2 || '', b.anaesthetist || '', b.asst_anaesthetist || '',
                    bornCount, aliveCount, deadCount,
                    b.delivery_date, b.delivery_time || '', b.delivery_type,
                    b.remark || '', entryId
                ]);
                await d.run(`DELETE FROM ot_delivery_children WHERE delivery_id = ?`, [entryId]);
            } else {
                const ins = await d.run(`
                    INSERT INTO ot_deliveries (
                        ipd_no, cr_no, source, patient_status, diagnosis,
                        surgeon1, surgeon2, anaesthetist, asst_anaesthetist,
                        born_child, alive_child, dead_child, last_child_age,
                        delivery_date, delivery_time, delivery_type, remark
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `, [
                    b.ipd_no, b.cr_no || '', b.source || '', b.patient_status || 'Delivered', b.diagnosis || '',
                    b.surgeon1 || '', b.surgeon2 || '', b.anaesthetist || '', b.asst_anaesthetist || '',
                    bornCount, aliveCount, deadCount, b.last_child_age || '',
                    b.delivery_date, b.delivery_time || '', b.delivery_type, b.remark || ''
                ]);
                entryId = ins.lastID;
            }

            for (const ch of children) {
                await d.run(`INSERT INTO ot_delivery_children (delivery_id, sex, weight) VALUES (?, ?, ?)`, [entryId, ch.sex || 'Other', ch.weight || '']);
            }

            await commitTx();
            res.json({ success: true, id: entryId });
        } catch (err) {
            await rollbackTx();
            console.error('Error saving delivery entry:', err);
            res.status(500).json({ success: false, message: err.message });
        }
    });

    app.delete('/api/delivery/delete_entry', async (req, res) => {
        await beginTx();
        try {
            const d = db();
            const id = parseInt(req.query.id, 10);
            if (!id) {
                await rollbackTx();
                return res.status(400).json({ success: false, message: 'Delivery Entry ID required' });
            }
            await d.run(`DELETE FROM ot_delivery_children WHERE delivery_id = ?`, [id]);
            await d.run(`DELETE FROM ot_deliveries WHERE id = ?`, [id]);
            await commitTx();
            res.json({ success: true });
        } catch (err) {
            await rollbackTx();
            res.status(500).json({ success: false, message: err.message });
        }
    });

    app.get('/api/delivery/report', async (req, res) => {
        try {
            const d = db();
            const { from_date, to_date, delivery_type, search } = req.query;
            let sql = `
                SELECT
                    del.id, del.ipd_no, del.cr_no, del.diagnosis, del.surgeon1, del.delivery_date, del.delivery_type,
                    p.patient_name, p.age, p.guardian_name as father_name,
                    COALESCE(p.address, p.city, '') as address,
                    a.admission_date,
                    GROUP_CONCAT(ch.sex, ', ') as baby_sex,
                    GROUP_CONCAT(ch.weight, ', ') as baby_weight
                FROM ot_deliveries del
                LEFT JOIN patients p ON del.cr_no = p.uhid
                LEFT JOIN ipd_admissions a ON del.ipd_no = a.ipd_number
                LEFT JOIN ot_delivery_children ch ON del.id = ch.delivery_id
                WHERE 1=1
            `;
            const params = [];
            if (from_date) { sql += ` AND date(del.delivery_date) >= date(?)`; params.push(from_date); }
            if (to_date) { sql += ` AND date(del.delivery_date) <= date(?)`; params.push(to_date); }
            if (delivery_type) { sql += ` AND del.delivery_type = ?`; params.push(delivery_type); }
            if (search) {
                sql += ` AND (del.ipd_no LIKE ? OR p.patient_name LIKE ? OR del.diagnosis LIKE ?)`;
                const s = `%${search}%`;
                params.push(s, s, s);
            }
            sql += ` GROUP BY del.id ORDER BY del.delivery_date DESC, del.id DESC`;
            const data = await d.all(sql, params);
            res.json({ success: true, data });
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    });

    // OT & Delivery Reports Endpoints
    app.get('/api/reports/operation_details', async (req, res) => {
        try {
            const d = db();
            const { from_date, to_date, dept, surgery_type, search_cr, search_ip } = req.query;
            let sql = `
                SELECT
                    r.rowid as id, r.uhid, COALESCE(r.reg_no, r.ipd_number) as reg_no,
                    COALESCE(r.patient_name, p.patient_name) as patient_name,
                    p.age, p.gender as sex, p.address, p.city, p.state,
                    COALESCE(r.op_dept, dep.name) as op_dept,
                    COALESCE(r.op_date, r.ot_date) as op_date,
                    COALESCE(r.ot_source, r.planned_emergency) as ot_source,
                    COALESCE(r.surgery_type, r.operation_type) as surgery_type,
                    r.diagnosis, r.procedure, r.surgeon, r.anaesthetist,
                    r.anaesthesia_type, r.surgical_type, r.hpe
                FROM ot_registrations r
                LEFT JOIN patients p ON r.uhid = p.uhid
                LEFT JOIN departments dep ON r.department_id = dep.id
                WHERE 1=1
            `;
            const params = [];
            if (from_date) { sql += ` AND date(COALESCE(r.op_date, r.ot_date)) >= date(?)`; params.push(from_date); }
            if (to_date) { sql += ` AND date(COALESCE(r.op_date, r.ot_date)) <= date(?)`; params.push(to_date); }
            if (dept && dept !== 'All') { sql += ` AND LOWER(COALESCE(r.op_dept, dep.name, '')) LIKE LOWER(?)`; params.push(`%${dept}%`); }
            if (surgery_type && surgery_type !== 'All') { sql += ` AND LOWER(COALESCE(r.surgery_type, r.operation_type, '')) = LOWER(?)`; params.push(surgery_type); }
            if (search_cr) { sql += ` AND r.uhid LIKE ?`; params.push(`%${search_cr}%`); }
            if (search_ip) { sql += ` AND COALESCE(r.reg_no, r.ipd_number, '') LIKE ?`; params.push(`%${search_ip}%`); }

            sql += ` ORDER BY COALESCE(r.op_date, r.ot_date) DESC, r.rowid DESC`;
            const data = await d.all(sql, params);
            res.json({ success: true, data });
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    });

    app.get('/api/reports/operation_census', async (req, res) => {
        try {
            const d = db();
            const { from_date, to_date, op_type } = req.query;
            let sql = `
                SELECT
                    COALESCE(r.op_dept, dep.name) as op_dept,
                    r.diagnosis, r.procedure,
                    COALESCE(r.ot_source, r.planned_emergency) as ot_source,
                    r.patient_type, COALESCE(r.reg_no, r.ipd_number) as reg_no,
                    COALESCE(r.surgery_type, r.operation_type) as surgery_type
                FROM ot_registrations r
                LEFT JOIN departments dep ON r.department_id = dep.id
                WHERE 1=1
            `;
            const params = [];
            if (from_date) { sql += ` AND date(COALESCE(r.op_date, r.ot_date)) >= date(?)`; params.push(from_date); }
            if (to_date) { sql += ` AND date(COALESCE(r.op_date, r.ot_date)) <= date(?)`; params.push(to_date); }
            if (op_type && op_type !== 'All') { sql += ` AND LOWER(COALESCE(r.surgery_type, r.operation_type, '')) = LOWER(?)`; params.push(op_type); }

            const data = await d.all(sql, params);
            res.json({ success: true, data });
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    });

    app.get('/api/reports/birth_summary', async (req, res) => {
        try {
            const d = db();
            const { from_date, to_date } = req.query;
            let where = ` WHERE 1=1`;
            const params = [];
            if (from_date) { where += ` AND date(delivery_date) >= date(?)`; params.push(from_date); }
            if (to_date) { where += ` AND date(delivery_date) <= date(?)`; params.push(to_date); }

            const totals = await d.get(`
                SELECT
                    COUNT(*) as total_deliveries,
                    COALESCE(SUM(born_child), 0) as total_born,
                    COALESCE(SUM(alive_child), 0) as total_alive,
                    COALESCE(SUM(dead_child), 0) as total_dead
                FROM ot_deliveries ${where}
            `, params);

            const deliveries = await d.all(`
                SELECT delivery_type, COUNT(*) as count
                FROM ot_deliveries ${where}
                GROUP BY delivery_type
            `, params);

            const children = await d.all(`
                SELECT ch.sex, COUNT(*) as count
                FROM ot_delivery_children ch
                JOIN ot_deliveries del ON ch.delivery_id = del.id
                ${where.replace(/delivery_date/g, 'del.delivery_date')}
                GROUP BY ch.sex
            `, params);

            res.json({ success: true, data: { deliveries, children, totals: totals || {} } });
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    });

    app.get('/api/reports/delivery_census', async (req, res) => {
        try {
            const d = db();
            const { from_date, to_date, delivery_type } = req.query;
            let where = ` WHERE 1=1`;
            const params = [];
            if (from_date) { where += ` AND date(del.delivery_date) >= date(?)`; params.push(from_date); }
            if (to_date) { where += ` AND date(del.delivery_date) <= date(?)`; params.push(to_date); }
            if (delivery_type) { where += ` AND del.delivery_type = ?`; params.push(delivery_type); }

            const data = await d.all(`
                SELECT
                    del.delivery_date,
                    COUNT(DISTINCT del.id) as total_deliveries,
                    SUM(CASE WHEN del.delivery_type = 'Normal' THEN 1 ELSE 0 END) as normal_count,
                    SUM(CASE WHEN del.delivery_type = 'LSCS' THEN 1 ELSE 0 END) as lscs_count,
                    SUM(CASE WHEN del.delivery_type NOT IN ('Normal', 'LSCS') THEN 1 ELSE 0 END) as other_count,
                    SUM(CASE WHEN LOWER(COALESCE(ch.sex, '')) = 'male' THEN 1 ELSE 0 END) as male_count,
                    SUM(CASE WHEN LOWER(COALESCE(ch.sex, '')) = 'female' THEN 1 ELSE 0 END) as female_count
                FROM ot_deliveries del
                LEFT JOIN ot_delivery_children ch ON del.id = ch.delivery_id
                ${where}
                GROUP BY del.delivery_date
                ORDER BY del.delivery_date DESC
            `, params);

            res.json({ success: true, data });
        } catch (err) {
            res.status(500).json({ success: false, message: err.message });
        }
    });
}

module.exports = { initOtRoutes };
