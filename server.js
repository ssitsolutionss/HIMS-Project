const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');
const { initDB } = require('./database');

let db;
initDB().then(database => {
    db = database;
}).catch(err => {
    console.error("Failed to initialize DB:", err);
});

const app = express();
const PORT = process.env.PORT || 8080;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// Dummy user permission mapping by user ID.
const users = {
    USER: {
        username: 'user',
        name: 'USER',
        role: 'doctor',
        permissions: ['opd', 'ipd', 'emr', 'billing']
    },
    ADMIN: {
        username: 'admin',
        name: 'ADMIN',
        role: 'admin',
        permissions: ['opd', 'ipd', 'emr', 'billing', 'pharmacy', 'reports']
    }
};

// Routes
// Serve Dashboard directly for testing without login
app.get('/', (req, res) => {
    res.sendFile('dashboard.html', { root: path.join(__dirname, 'public') });
});

// Dummy Login API (Bypassed for Development)
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    
    // Accept any username/password during development
    const loginUser = username ? String(username).trim() : 'Developer';
    
    const user = {
        username: loginUser,
        name: loginUser.toUpperCase(),
        role: 'admin',
        permissions: ['opd', 'ipd', 'emr', 'billing', 'pharmacy', 'reports']
    };

    console.log(`[AUTH-DEV] Any-login bypass used by: '${user.username}'`);

    setTimeout(() => {
        res.json({ success: true, redirect: '/dashboard.html', user });
    }, 500);
});

// ==========================================
// Phase 1 OPD API Routes
// ==========================================

// Get all departments
app.get('/api/departments', async (req, res) => {
    try {
        const departments = await db.all('SELECT * FROM departments');
        res.json({ success: true, data: departments });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// Get doctors (optionally filtered by department)
app.get('/api/doctors', async (req, res) => {
    try {
        const { department_id } = req.query;
        let query = 'SELECT * FROM doctors';
        let params = [];
        if (department_id) {
            query += ' WHERE department_id = ?';
            params.push(department_id);
        }
        const doctors = await db.all(query, params);
        res.json({ success: true, data: doctors });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// Search patients
app.get('/api/patients/search', async (req, res) => {
    try {
        const { q } = req.query;
        if (!q) return res.json({ success: true, data: [] });

        const searchStr = `%${q}%`;
        const patients = await db.all(`
            SELECT * FROM patients 
            WHERE uhid LIKE ? OR phone LIKE ? OR patient_name LIKE ?
            LIMIT 10
        `, [searchStr, searchStr, searchStr]);

        res.json({ success: true, data: patients });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// Advanced Visit Search
app.get('/api/search_visits', async (req, res) => {
    try {
        let { from_date, to_date, uhid, name, aadhaar, abha, mobile } = req.query;
        let query = `
            SELECT v.created_at as visit_date, v.opd_number, v.registration_fee,
                   p.uhid, p.patient_name, p.address, p.city, p.state, p.age, p.age_unit, p.gender, p.phone, p.id_proof_no
            FROM opd_visits v
            JOIN patients p ON v.uhid = p.uhid
            WHERE 1=1
        `;
        let params = [];
        
        if (from_date) {
            query += ` AND date(v.created_at) >= date(?)`;
            params.push(from_date);
        }
        if (to_date) {
            query += ` AND date(v.created_at) <= date(?)`;
            params.push(to_date);
        }
        if (uhid && uhid.trim() !== '') {
            query += ` AND p.uhid LIKE ?`;
            params.push(`%${uhid.trim()}%`);
        }
        if (name && name.trim() !== '') {
            query += ` AND p.patient_name LIKE ?`;
            params.push(`%${name.trim()}%`);
        }
        if (aadhaar && aadhaar.trim() !== '') {
            query += ` AND p.id_proof_no LIKE ? AND p.id_proof_type = 'Aadhar'`;
            params.push(`%${aadhaar.trim()}%`);
        }
        if (mobile && mobile.trim() !== '') {
            query += ` AND p.phone LIKE ?`;
            params.push(`%${mobile.trim()}%`);
        }
        
        query += ` ORDER BY v.created_at DESC LIMIT 50`;
        const visits = await db.all(query, params);
        res.json({ success: true, data: visits });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});
// Statistics Report
app.get('/api/statistics_report', async (req, res) => {
    try {
        let { from_date, to_date } = req.query;
        if (!from_date) from_date = new Date().toISOString().split('T')[0];
        if (!to_date) to_date = new Date().toISOString().split('T')[0];
        
        let query = `
            SELECT 
                d.name as department,
                SUM(CASE WHEN date(p.created_at) >= date(?) AND date(p.created_at) <= date(?) THEN 1 ELSE 0 END) as new_visits,
                SUM(CASE WHEN date(p.created_at) < date(?) THEN 1 ELSE 0 END) as old_visits,
                SUM(CASE WHEN p.gender = 'Male' THEN 1 ELSE 0 END) as male_count,
                SUM(CASE WHEN p.gender = 'Female' THEN 1 ELSE 0 END) as female_count,
                COUNT(v.opd_number) as total_visits
            FROM departments d
            LEFT JOIN opd_visits v ON d.id = v.department_id AND date(v.created_at) >= date(?) AND date(v.created_at) <= date(?)
            LEFT JOIN patients p ON v.uhid = p.uhid
            GROUP BY d.id
            ORDER BY CASE WHEN d.name = 'Emergency' THEN 0 ELSE 1 END, d.id ASC
        `;
        
        const rows = await db.all(query, [from_date, to_date, from_date, from_date, to_date]);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});


// Daily Summary
app.get('/api/daily_summary', async (req, res) => {
    try {
        let { date } = req.query;
        if (!date) date = new Date().toISOString().split('T')[0];

        // Total Registrations and Fees
        const totalVisitsRes = await db.get(`SELECT COUNT(*) as count, SUM(registration_fee) as total_fee FROM opd_visits WHERE date(created_at) = date(?)`, [date]);
        
        // Total New Patients today
        const newPatientsRes = await db.get(`SELECT COUNT(*) as count FROM patients WHERE date(created_at) = date(?)`, [date]);
        
        const totalRegistrations = totalVisitsRes.count || 0;
        const totalFees = totalVisitsRes.total_fee || 0;
        const newPatients = newPatientsRes.count || 0;
        // Revisit is total visits minus new patients (approximation for today's data)
        let revisitPatients = totalRegistrations - newPatients;
        if (revisitPatients < 0) revisitPatients = 0;

        res.json({
            success: true,
            data: {
                totalRegistrations,
                totalFees,
                newPatients,
                revisitPatients
            }
        });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Get next UHID
app.get('/api/next_uhid', async (req, res) => {
    try {
        const countRes = await db.get('SELECT COUNT(*) as count FROM patients');
        const uhid = (countRes.count + 1).toString().padStart(6, '0');
        res.json({ success: true, next_uhid: uhid });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Unified Patient Registration & Visit Generation
app.post('/api/register_visit', async (req, res) => {
    try {
        const p = req.body;
        
        let uhid = p.uhid;
        let isNewPatient = false;

        let existingPatient = null;
        if (uhid && uhid.trim() !== '') {
            existingPatient = await db.get('SELECT uhid FROM patients WHERE uhid = ?', [uhid.trim()]);
        }

        // If patient does not exist in DB, treat as New Registration
        if (!existingPatient) {
            isNewPatient = true;
            
            if (!uhid || uhid.trim() === '') {
                const countRes = await db.get('SELECT COUNT(*) as count FROM patients');
                uhid = (countRes.count + 1).toString().padStart(6, '0');
            }

            await db.run(`
                INSERT INTO patients (
                    uhid, patient_category, patient_type, panel, source, name_title, patient_name,
                    gender, guardian_relation, guardian_name, city, area_village, address, state,
                    age, age_unit, phone, sms_alert, id_proof_type, id_proof_no, abha_no
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            `, [
                uhid, p.patient_category, p.patient_type, p.panel, p.source, p.name_title, p.patient_name,
                p.gender, p.guardian_relation, p.guardian_name, p.city, p.area_village, p.address, p.state,
                p.age, p.age_unit, p.phone, p.sms_alert === 'on' ? 1 : 0, p.id_proof_type, p.id_proof_no, p.abha_no
            ]);
        }

        // Generate OPD Number (Terminal Digit Filing Format: XXXXXX)
        const countRes = await db.get('SELECT COUNT(*) as count FROM opd_visits');
        const opdNumber = (countRes.count + 1).toString().padStart(6, '0');

        // Get token number
        const tokenRes = await db.get('SELECT MAX(token_number) as max_token FROM opd_tokens WHERE date(created_at) = date("now") AND department_id = ? AND doctor_id = ?', [p.department_id, p.doctor_id]);
        const tokenNumber = (tokenRes.max_token || 0) + 1;

        await db.exec('BEGIN TRANSACTION');

        await db.run(`
            INSERT INTO opd_visits (
                opd_number, uhid, is_mlc, department_id, unit, doctor_id, specialties,
                registration_fee, payment_mode, visit_date, visit_time
            ) VALUES (?,?,?,?,?,?,?,?,?,date('now'),time('now','localtime'))
        `, [
            opdNumber, uhid, p.is_mlc === 'on' ? 1 : 0, p.department_id, p.unit, p.doctor_id, p.specialties,
            p.registration_fee, p.payment_mode
        ]);

        await db.run(`
            INSERT INTO opd_tokens (
                opd_number, uhid, department_id, doctor_id, token_number
            ) VALUES (?,?,?,?,?)
        `, [
            opdNumber, uhid, p.department_id, p.doctor_id, tokenNumber
        ]);

        await db.exec('COMMIT');

        res.json({ success: true, uhid, opd_number: opdNumber, token_number: tokenNumber, message: 'Registration & Visit successful' });
    } catch (err) {
        await db.exec('ROLLBACK');
        res.status(500).json({ success: false, message: err.message });
    }
});

// Fetch Patient by UHID or OPD Number
app.get('/api/patients/:id', async (req, res) => {
    try {
        const id = req.params.id.trim();
        
        // Check if the id provided is an OPD Number
        const opdVisit = await db.get(`SELECT uhid FROM opd_visits WHERE opd_number = ?`, [id]);
        const targetUhid = opdVisit ? opdVisit.uhid : id;
        
        // Fetch Patient details
        const patient = await db.get(`SELECT * FROM patients WHERE uhid = ?`, [targetUhid]);
        
        if (patient) {
            res.json({ success: true, data: patient });
        } else {
            res.json({ success: false, message: 'Patient not found' });
        }
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Edit Patient Registration: Search API
app.get('/api/edit_patient/search', async (req, res) => {
    try {
        const { uhid, opd, mobile, aadhaar } = req.query;
        let query = `
            SELECT p.*, v.opd_number, v.department_id, v.unit, v.doctor_id, 
                   v.registration_fee, v.payment_mode, v.visit_date
            FROM patients p
            LEFT JOIN opd_visits v ON p.uhid = v.uhid
            WHERE 1=1
        `;
        const params = [];

        if (opd) {
            query += ` AND v.opd_number = ?`;
            params.push(opd.trim());
        } else if (uhid) {
            query += ` AND p.uhid = ?`;
            params.push(uhid.trim());
        } else if (mobile) {
            query += ` AND p.phone = ?`;
            params.push(mobile.trim());
        } else if (aadhaar) {
            query += ` AND p.id_proof_no = ? AND p.id_proof_type = 'Aadhar'`;
            params.push(aadhaar.trim());
        }

        // Get the most recent visit matching criteria
        query += ` ORDER BY v.created_at DESC LIMIT 1`;

        const data = await db.get(query, params);
        if (data) {
            res.json({ success: true, data: data });
        } else {
            res.json({ success: false, message: 'No patient found' });
        }
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Edit Patient Registration: Update API
app.put('/api/edit_patient/update', async (req, res) => {
    const data = req.body;
    try {
        await db.exec('BEGIN TRANSACTION');

        // Update patients table
        await db.run(`
            UPDATE patients SET 
                name_title = ?, patient_name = ?, guardian_name = ?, gender = ?,
                city = ?, address = ?, state = ?, age = ?, age_unit = ?, 
                phone = ?, sms_alert = ?, id_proof_type = ?, id_proof_no = ?,
                patient_type = ?, source = ?, updated_at = CURRENT_TIMESTAMP
            WHERE uhid = ?
        `, [
            data.name_title, data.patient_name, data.guardian_name, data.gender,
            data.city, data.address, data.state, data.age, data.age_unit,
            data.phone, data.sms_alert === 'on' ? 1 : 0, data.id_proof_type, data.id_proof_no,
            data.patient_type, data.source,
            data.uhid
        ]);

        // Update opd_visits table
        if (data.opd_number) {
            await db.run(`
                UPDATE opd_visits SET 
                    department_id = ?, unit = ?, doctor_id = ?, 
                    registration_fee = ?, payment_mode = ?
                WHERE opd_number = ?
            `, [
                data.department_id, data.unit, data.doctor_id,
                data.registration_fee, data.payment_mode,
                data.opd_number
            ]);
        }

        await db.exec('COMMIT');
        res.json({ success: true, message: 'Patient updated successfully' });
    } catch (e) {
        await db.exec('ROLLBACK');
        res.status(500).json({ success: false, error: e.message });
    }
});

// ================= IPD API =====================
// Helper for IPD Number
async function getNextIPDNumber() {
    const today = new Date();
    const yy = String(today.getFullYear()).slice(-2);
    const dd = String(today.getDate()).padStart(2, '0');
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const prefix = `IP${yy}-${dd}${mm}`;
    
    const result = await db.get(`SELECT ipd_number FROM ipd_admissions WHERE ipd_number LIKE ? ORDER BY ipd_number DESC LIMIT 1`, [`${prefix}%`]);
    
    let nextSerial = 1;
    if (result && result.ipd_number) {
        const currentSerialStr = result.ipd_number.replace(prefix, '');
        const currentSerial = parseInt(currentSerialStr, 10);
        if (!isNaN(currentSerial)) {
            nextSerial = currentSerial + 1;
        }
    }
    return `${prefix}${String(nextSerial).padStart(2, '0')}`;
}

app.get('/api/ipd/next-id', async (req, res) => {
    try {
        const nextId = await getNextIPDNumber();
        res.json({ success: true, ipd_number: nextId });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/ipd/admit', async (req, res) => {
    try {
        const { uhid, department_id, doctor_id, ward, bed_number } = req.body;
        const ipd_number = await getNextIPDNumber();
        
        await db.run(`
            INSERT INTO ipd_admissions (ipd_number, uhid, department_id, doctor_id, ward, bed_number)
            VALUES (?, ?, ?, ?, ?, ?)
        `, [ipd_number, uhid, department_id, doctor_id, ward, bed_number]);
        
        res.json({ success: true, ipd_number });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

app.get('/api/ipd/patients', async (req, res) => {
    try {
        const rows = await db.all(`
            SELECT 
                i.ipd_number,
                i.uhid,
                p.patient_name,
                d.name as department,
                doc.name as doctor,
                i.ward,
                i.bed_number,
                i.admission_date,
                i.status
            FROM ipd_admissions i
            JOIN patients p ON i.uhid = p.uhid
            LEFT JOIN departments d ON i.department_id = d.id
            LEFT JOIN doctors doc ON i.doctor_id = doc.id
            ORDER BY i.admission_date DESC
        `);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Start Server
app.listen(PORT, () => {
    console.log(`\n=================================================`);
    console.log(`🚀 HIMS Server is running on http://localhost:${PORT}`);
    console.log(`=================================================\n`);
});
