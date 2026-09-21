const express = require('express');
const crypto = require('crypto');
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

  // OPD Statistics Report API
  app.get('/api/reports/opd/statistics', async (req, res) => {
      try {
          let { from_date, to_date } = req.query;
          if (!from_date) from_date = new Date().toISOString().split('T')[0];
          if (!to_date) to_date = new Date().toISOString().split('T')[0];
          
          let query = `
              SELECT 
                  d.name as department,
                  SUM(CASE WHEN UPPER(p.patient_type) = 'NEW' THEN 1 ELSE 0 END) as new_visits,
                  SUM(CASE WHEN UPPER(p.patient_type) != 'NEW' THEN 1 ELSE 0 END) as old_visits,
                  SUM(CASE WHEN UPPER(p.gender) = 'MALE' THEN 1 ELSE 0 END) as male_count,
                  SUM(CASE WHEN UPPER(p.gender) = 'FEMALE' THEN 1 ELSE 0 END) as female_count,
                  COUNT(v.id) as total_visits
              FROM departments d
              LEFT JOIN opd_visits v ON d.id = v.department_id AND date(v.created_at) >= date(?) AND date(v.created_at) <= date(?)
              LEFT JOIN patients p ON v.uhid = p.uhid
              GROUP BY d.id
              ORDER BY d.id ASC
          `;
          
          const rows = await db.all(query, [from_date, to_date]);
          res.json({ success: true, data: rows });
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


// Patient Detail Report
app.get('/api/patient_detail_report', async (req, res) => {
    try {
        let { from_date, to_date } = req.query;
        if (!from_date) from_date = new Date().toISOString().split('T')[0];
        if (!to_date) to_date = new Date().toISOString().split('T')[0];
        
        let query = `
            SELECT 
                p.uhid as cr_no, 
                p.name_title, 
                p.patient_name, 
                p.age, 
                p.age_unit, 
                p.gender as sex, 
                p.guardian_relation, 
                p.guardian_name, 
                p.address, 
                p.city, 
                v.unit, 
                p.patient_type as type, 
                p.phone as mobile_no
            FROM opd_visits v
            JOIN patients p ON v.uhid = p.uhid
            WHERE date(v.created_at) >= date(?) AND date(v.created_at) <= date(?)
            ORDER BY v.created_at ASC
        `;
        
        const rows = await db.all(query, [from_date, to_date]);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Department Wise Report
app.get('/api/department_wise_report', async (req, res) => {
    try {
        let { from_date, to_date, department_id } = req.query;
        if (!from_date) from_date = new Date().toISOString().split('T')[0];
        if (!to_date) to_date = new Date().toISOString().split('T')[0];
        
        let query = `
            SELECT 
                date(v.created_at) as visit_date,
                p.uhid as cr_no, 
                p.name_title, 
                p.patient_name, 
                p.age, 
                p.age_unit, 
                p.gender as sex, 
                p.guardian_relation, 
                p.guardian_name, 
                p.address, 
                p.city, 
                v.unit, 
                p.patient_type as type
            FROM opd_visits v
            JOIN patients p ON v.uhid = p.uhid
            WHERE date(v.created_at) >= date(?) AND date(v.created_at) <= date(?)
        `;
        let params = [from_date, to_date];

        if (department_id && department_id !== 'all') {
            query += ` AND v.department_id = ?`;
            params.push(department_id);
        }

        query += ` ORDER BY v.created_at ASC`;
        
        const rows = await db.all(query, params);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// New/Old Wise Report
app.get('/api/reports/opd/new-old-wise', async (req, res) => {
    try {
        let { from_date, to_date, department_id, patient_type } = req.query;
        if (!from_date) from_date = new Date().toISOString().split('T')[0];
        if (!to_date) to_date = new Date().toISOString().split('T')[0];
        
        let query = `
            SELECT 
                date(v.created_at) as visit_date,
                p.uhid as cr_no, 
                p.patient_name, 
                p.age, 
                p.gender as sex, 
                p.guardian_name, 
                p.address, 
                d.name as department_name, 
                p.patient_type as type
            FROM opd_visits v
            JOIN patients p ON v.uhid = p.uhid
            LEFT JOIN departments d ON v.department_id = d.id
            WHERE date(v.created_at) >= date(?) AND date(v.created_at) <= date(?)
        `;
        let params = [from_date, to_date];

        if (department_id && department_id !== 'all') {
            query += ` AND v.department_id = ?`;
            params.push(department_id);
        }
        if (patient_type && patient_type !== 'all') {
            query += ` AND p.patient_type = ?`;
            params.push(patient_type);
        }

        query += ` ORDER BY v.created_at ASC`;
        
        const rows = await db.all(query, params);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Male/Female Wise Report
app.get('/api/reports/opd/male-female-wise', async (req, res) => {
    try {
        let { from_date, to_date, department_id, gender } = req.query;
        if (!from_date) from_date = new Date().toISOString().split('T')[0];
        if (!to_date) to_date = new Date().toISOString().split('T')[0];
        
        let query = `
            SELECT 
                p.uhid as cr_no, 
                p.patient_name, 
                p.age, 
                p.gender as sex, 
                p.guardian_name, 
                p.address, 
                d.name as department_name, 
                p.patient_type as type
            FROM opd_visits v
            JOIN patients p ON v.uhid = p.uhid
            LEFT JOIN departments d ON v.department_id = d.id
            WHERE date(v.created_at) >= date(?) AND date(v.created_at) <= date(?)
        `;
        let params = [from_date, to_date];

        if (department_id && department_id !== 'all') {
            query += ` AND v.department_id = ?`;
            params.push(department_id);
        }
        if (gender && gender !== 'all') {
            query += ` AND p.gender = ?`;
            params.push(gender);
        }

        query += ` ORDER BY v.created_at ASC`;
        
        const rows = await db.all(query, params);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Area Wise Report
app.get('/api/reports/opd/area-wise', async (req, res) => {
    try {
        let { from_date, to_date, area } = req.query;
        if (!from_date) from_date = new Date().toISOString().split('T')[0];
        if (!to_date) to_date = new Date().toISOString().split('T')[0];
        
        let query = `
            SELECT 
                date(v.created_at) as visit_date,
                p.uhid as cr_no, 
                p.patient_name, 
                p.age, 
                p.gender as sex, 
                p.guardian_name, 
                p.address, 
                p.area_village,
                d.name as department_name, 
                p.patient_type as type,
                p.phone as mobile_no
            FROM opd_visits v
            JOIN patients p ON v.uhid = p.uhid
            LEFT JOIN departments d ON v.department_id = d.id
            WHERE date(v.created_at) >= date(?) AND date(v.created_at) <= date(?)
        `;
        let params = [from_date, to_date];

        if (area && area.trim() !== '') {
            query += ` AND (p.area_village LIKE ? OR p.address LIKE ? OR p.city LIKE ?)`;
            params.push(`%${area}%`, `%${area}%`, `%${area}%`);
        }

        query += ` ORDER BY v.created_at ASC`;
        
        const rows = await db.all(query, params);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Time Wise Report
app.get('/api/reports/opd/time-wise', async (req, res) => {
    try {
        let { from_date, to_date, department_id } = req.query;
        if (!from_date) from_date = new Date().toISOString().split('T')[0];
        if (!to_date) to_date = new Date().toISOString().split('T')[0];
        
        let query = `
            SELECT 
                date(v.created_at) as visit_date,
                time(v.created_at) as visit_time,
                p.uhid as cr_no, 
                p.patient_name, 
                p.age, 
                p.gender as sex, 
                p.guardian_name, 
                d.name as department_name, 
                v.specialties as specialty,
                p.patient_type as type
            FROM opd_visits v
            JOIN patients p ON v.uhid = p.uhid
            LEFT JOIN departments d ON v.department_id = d.id
            WHERE date(v.created_at) >= date(?) AND date(v.created_at) <= date(?)
        `;
        let params = [from_date, to_date];

        if (department_id && department_id !== 'all') {
            query += ` AND v.department_id = ?`;
            params.push(department_id);
        }

        query += ` ORDER BY v.created_at ASC, time(v.created_at) ASC`;
        
        const rows = await db.all(query, params);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// MLC Report
app.get('/api/reports/opd/mlc', async (req, res) => {
    try {
        let { from_date, to_date } = req.query;
        if (!from_date) from_date = new Date().toISOString().split('T')[0];
        if (!to_date) to_date = new Date().toISOString().split('T')[0];
        
        let query = `
            SELECT 
                p.uhid as cr_no, 
                m.mlc_no,
                date(m.created_at) as mlc_date,
                p.patient_name, 
                p.guardian_name, 
                p.address,
                p.age, 
                p.gender as sex, 
                m.pi_no,
                doc.name as doctor_name,
                ipd.ipd_number
            FROM emr_mlc_entries m
            JOIN patients p ON m.uhid = p.uhid
            LEFT JOIN doctors doc ON m.mlc_doctor_id = doc.id
            LEFT JOIN ipd_admissions ipd ON m.uhid = ipd.uhid
            WHERE date(m.created_at) >= date(?) AND date(m.created_at) <= date(?)
            ORDER BY m.created_at ASC
        `;
        let params = [from_date, to_date];
        
        const rows = await db.all(query, params);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Patient Death Report
app.get('/api/reports/opd/patient-death', async (req, res) => {
    try {
        let { from_date, to_date } = req.query;
        if (!from_date) from_date = new Date().toISOString().split('T')[0];
        if (!to_date) to_date = new Date().toISOString().split('T')[0];
        
        let query = `
            SELECT 
                p.uhid as cr_no, 
                p.patient_name, 
                p.age, 
                p.gender as sex, 
                p.guardian_name, 
                p.address,
                d.name as department_name,
                doc.name as doctor_name,
                odr.death_date,
                odr.death_time,
                odr.type_of_death
            FROM opd_death_registrations odr
            JOIN patients p ON odr.uhid = p.uhid
            LEFT JOIN departments d ON odr.department_id = d.id
            LEFT JOIN doctors doc ON odr.doctor_id = doc.id
            WHERE date(odr.death_date) >= date(?) AND date(odr.death_date) <= date(?)
            ORDER BY odr.death_date ASC, odr.death_time ASC
        `;
        let params = [from_date, to_date];
        
        const rows = await db.all(query, params);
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

// Death Registration API
app.post('/api/death_registration', async (req, res) => {
    try {
        const p = req.body;
        if (!p.uhid || !p.department_id || !p.doctor_id || !p.death_date || !p.death_time || !p.type_of_death) {
            return res.status(400).json({ success: false, message: 'Missing required fields' });
        }

        // Validate patient exists
        const patient = await db.get('SELECT uhid FROM patients WHERE uhid = ?', [p.uhid.trim()]);
        if (!patient) {
            return res.status(404).json({ success: false, message: 'Patient ID not found' });
        }

        // Check for duplicate death registration for safety
        const existingDeath = await db.get('SELECT id FROM opd_death_registrations WHERE uhid = ?', [p.uhid.trim()]);
        if (existingDeath) {
            return res.status(400).json({ success: false, message: 'Death registration already exists for this patient' });
        }

        await db.run(`
            INSERT INTO opd_death_registrations (
                uhid, department_id, doctor_id, death_date, death_time, type_of_death
            ) VALUES (?, ?, ?, ?, ?, ?)
        `, [
            p.uhid.trim(), p.department_id, p.doctor_id, p.death_date, p.death_time, p.type_of_death
        ]);

        res.json({ success: true, message: 'Death registration saved successfully' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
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

// Search IPD Patient for editing
app.get('/api/ipd/patient/search', async (req, res) => {
    try {
        const { ipd_number, uhid } = req.query;
        let query = `
            SELECT 
                i.ipd_number, i.uhid, i.department_id, i.doctor_id, i.ward, i.bed_number, i.status, i.admission_date,
                p.patient_name, p.guardian_name, p.address, p.city, p.state, p.phone, p.gender, p.age, p.age_unit, p.patient_type
            FROM ipd_admissions i
            JOIN patients p ON i.uhid = p.uhid
            WHERE 1=1
        `;
        let params = [];
        
        if (ipd_number) {
            query += ` AND i.ipd_number = ?`;
            params.push(ipd_number);
        } else if (uhid) {
            query += ` AND i.uhid = ?`;
            params.push(uhid);
        } else {
            return res.status(400).json({ success: false, error: "Missing search criteria" });
        }
        
        query += ` ORDER BY i.created_at DESC LIMIT 1`;
        
        const row = await db.get(query, params);
        if (row) {
            res.json({ success: true, data: row });
        } else {
            res.json({ success: false, message: "Patient not found." });
        }
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Update IPD Patient
app.put('/api/ipd/admit/:ipd_number', async (req, res) => {
    try {
        const ipd_number = req.params.ipd_number;
        const { uhid, department_id, doctor_id, ward, bed_number, patient_name, guardian_name, address, city, state, phone, gender, age, age_unit, patient_type } = req.body;
        
        // Use a transaction if supported, else sequential
        await db.run('BEGIN TRANSACTION');
        
        // Update patient demographics
        await db.run(`
            UPDATE patients
            SET patient_name = ?, guardian_name = ?, address = ?, city = ?, state = ?, phone = ?, gender = ?, age = ?, age_unit = ?, patient_type = ?
            WHERE uhid = ?
        `, [patient_name, guardian_name, address, city, state, phone, gender, age, age_unit, patient_type, uhid]);
        
        // Update IPD admission
        await db.run(`
            UPDATE ipd_admissions
            SET department_id = ?, doctor_id = ?, ward = ?, bed_number = ?
            WHERE ipd_number = ?
        `, [department_id, doctor_id, ward, bed_number, ipd_number]);
        
        await db.run('COMMIT');
        
        res.json({ success: true, message: "Patient details updated successfully." });
    } catch (e) {
        await db.run('ROLLBACK');
        res.status(500).json({ success: false, error: e.message });
    }
});

// Transfer IPD Patient
app.post('/api/ipd/transfer', async (req, res) => {
    try {
        const { ipd_number, new_department_id, new_doctor_id, new_ward, new_bed_number, comment } = req.body;
        
        await db.run('BEGIN TRANSACTION');
        
        // 1. Get current admission to save to history
        const currentAdmission = await db.get(`SELECT * FROM ipd_admissions WHERE ipd_number = ? AND status = 'Admitted'`, [ipd_number]);
        if (!currentAdmission) {
            await db.run('ROLLBACK');
            return res.status(400).json({ success: false, error: "Active IPD Patient not found or already discharged." });
        }
        
        if (currentAdmission.department_id == new_department_id) {
            await db.run('ROLLBACK');
            return res.status(400).json({ success: false, error: "Patient is already in this department." });
        }
        
        // 2. Check if new bed is available (if new bed is specified)
        if (new_bed_number) {
            const bedOccupied = await db.get(`SELECT ipd_number FROM ipd_admissions WHERE department_id = ? AND ward = ? AND bed_number = ? AND status = 'Admitted'`, [new_department_id, new_ward, new_bed_number]);
            if (bedOccupied) {
                await db.run('ROLLBACK');
                return res.status(400).json({ success: false, error: "Selected bed is already allocated." });
            }
        }
        
        // 3. Save to Transfer History
        await db.run(`
            INSERT INTO ipd_transfer_history (
                ipd_number, uhid, old_department_id, new_department_id, old_doctor_id, new_doctor_id, old_ward, new_ward, old_bed_number, new_bed_number, comment
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            ipd_number, currentAdmission.uhid, currentAdmission.department_id, new_department_id, currentAdmission.doctor_id, new_doctor_id, currentAdmission.ward, new_ward, currentAdmission.bed_number, new_bed_number, comment
        ]);
        
        // 4. Update IPD Admission
        await db.run(`
            UPDATE ipd_admissions 
            SET department_id = ?, doctor_id = ?, ward = ?, bed_number = ? 
            WHERE ipd_number = ?
        `, [new_department_id, new_doctor_id, new_ward, new_bed_number, ipd_number]);
        
        await db.run('COMMIT');
        res.json({ success: true, message: "Patient transferred successfully." });
    } catch (e) {
        await db.run('ROLLBACK');
        res.status(500).json({ success: false, error: e.message });
    }
});

// Get Transfer History
app.get('/api/ipd/transfer_history/:ipd_number', async (req, res) => {
    try {
        const rows = await db.all(`
            SELECT 
                h.*,
                od.name as old_dept_name,
                nd.name as new_dept_name
            FROM ipd_transfer_history h
            LEFT JOIN departments od ON h.old_department_id = od.id
            LEFT JOIN departments nd ON h.new_department_id = nd.id
            WHERE h.ipd_number = ?
            ORDER BY h.transfer_date ASC
        `, [req.params.ipd_number]);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// In Patient Search (by UHID)
app.get('/api/ipd/patient_search/:uhid', async (req, res) => {
    try {
        const uhid = req.params.uhid;
        
        // Find latest admission
        const admission = await db.get(`
            SELECT 
                i.ipd_number, i.status, i.admission_date, i.department_id, i.ward, i.bed_number,
                p.patient_name, p.guardian_name, p.age, p.age_unit, p.gender, p.city, p.state, p.address, p.patient_type as source,
                d.name as department_name
            FROM ipd_admissions i
            JOIN patients p ON i.uhid = p.uhid
            LEFT JOIN departments d ON i.department_id = d.id
            WHERE i.uhid = ?
            ORDER BY i.created_at DESC LIMIT 1
        `, [uhid]);
        
        if (!admission) {
            return res.json({ success: false, message: "Patient not found." });
        }
        
        // Fetch Bed History
        const bedHistory = await db.all(`
            SELECT 
                h.new_dept_name as dept, h.new_ward as ward, h.transfer_date as date, h.new_bed_number as bed_no, 'Transferred' as status
            FROM (
                SELECT t.*, d.name as new_dept_name 
                FROM ipd_transfer_history t 
                LEFT JOIN departments d ON t.new_department_id = d.id 
                WHERE t.ipd_number = ?
            ) h
            ORDER BY date ASC
        `, [admission.ipd_number]);
        
        // Push the current bed state
        bedHistory.push({
            dept: admission.department_name,
            ward: admission.ward,
            date: admission.admission_date, // Simplify by showing admission date or current time if needed
            bed_no: admission.bed_number,
            status: admission.status === 'Discharged' ? 'Discharged' : 'Allocated'
        });
        
        // Fetch Service History
        const serviceHistory = await db.all(`
            SELECT service_name, service_date, service_type
            FROM ipd_patient_services
            WHERE ipd_number = ?
            ORDER BY service_date DESC
        `, [admission.ipd_number]);
        
        res.json({
            success: true,
            data: {
                patient: admission,
                bed_history: bedHistory,
                service_history: serviceHistory
            }
        });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Date Wise Admission Report
app.get('/api/ipd/reports/date-wise-admission', async (req, res) => {
    try {
        const { from_date, to_date, patient_id, patient_name } = req.query;
        
        let query = `
            SELECT 
                i.ipd_number, i.uhid, i.admission_type,
                DATE(i.admission_date) as admission_date, TIME(i.admission_date) as admission_time,
                i.ward, i.bed_number as bed_no, i.provisional_diagnosis, i.unit,
                p.cr_no, p.patient_name, p.age, p.gender, p.guardian_name, p.address,
                d.name as department,
                doc.name as doctor
            FROM ipd_admissions i
            JOIN patients p ON i.uhid = p.uhid
            LEFT JOIN departments d ON i.department_id = d.id
            LEFT JOIN doctors doc ON i.doctor_id = doc.id
            WHERE 1=1
        `;
        let params = [];
        
        if (from_date) {
            query += ` AND DATE(i.admission_date) >= DATE(?)`;
            params.push(from_date);
        }
        if (to_date) {
            query += ` AND DATE(i.admission_date) <= DATE(?)`;
            params.push(to_date);
        }
        if (patient_id) {
            query += ` AND (i.uhid LIKE ? OR i.ipd_number LIKE ?)`;
            params.push(`%${patient_id}%`, `%${patient_id}%`);
        }
        if (patient_name) {
            query += ` AND p.patient_name LIKE ?`;
            params.push(`%${patient_name}%`);
        }
        
        query += ` ORDER BY i.admission_date ASC`;
        
        const rows = await db.all(query, params);
        
        // Format the output
        const data = rows.map((r, index) => ({
            s_no: index + 1,
            uhid: r.uhid,
            ipd_no: r.ipd_number,
            pt_name: r.patient_name,
            age_sex: `${r.age || ''} ${r.age_unit || ''} / ${r.gender || ''}`,
            guardian: r.guardian_name || '',
            address: `${r.address || ''}, ${r.city || ''}, ${r.state || ''}`.replace(/^, | , | $/g, '').replace(/, $/, ''),
            adm_date_time: r.admission_date,
            bed_no: r.bed_number || '',
            unit: '', // Not available in schema
            consultant: r.doctor_name || '',
            pro_diag: '', // Not available in schema
            type: r.type || 'Normal',
            dept: r.department_name || ''
        }));
        
        res.json({ success: true, data });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Department Wise Admission Report
app.get('/api/ipd/reports/department-wise-admission', async (req, res) => {
    try {
        const { from_date, to_date, department, ward } = req.query;
        
        let query = `
            SELECT 
                i.ipd_number, i.uhid, i.admission_type,
                DATE(i.admission_date) as admission_date, TIME(i.admission_date) as admission_time,
                i.ward, i.bed_number as bed_no, i.provisional_diagnosis, i.unit,
                p.cr_no, p.patient_name, p.age, p.gender, p.guardian_name, p.address, p.panel,
                d.name as department,
                doc.name as doctor,
                DATE(dis.discharge_date) as discharge_date, TIME(dis.discharge_date) as discharge_time, dis.final_diagnosis
            FROM ipd_admissions i
            JOIN patients p ON i.uhid = p.uhid
            LEFT JOIN departments d ON i.department_id = d.id
            LEFT JOIN doctors doc ON i.doctor_id = doc.id
            LEFT JOIN ipd_discharges dis ON i.ipd_number = dis.ipd_number
            WHERE 1=1
        `;
        let params = [];
        
        if (from_date) {
            query += ` AND DATE(i.admission_date) >= DATE(?)`;
            params.push(from_date);
        }
        if (to_date) {
            query += ` AND DATE(i.admission_date) <= DATE(?)`;
            params.push(to_date);
        }
        if (department) {
            query += ` AND d.name = ?`;
            params.push(department);
        }
        if (ward) {
            query += ` AND i.ward = ?`;
            params.push(ward);
        }
        
        query += ` ORDER BY i.admission_date ASC`;
        
        const rows = await db.all(query, params);
        
        // Format the output
        const data = rows.map((r, index) => ({
            s_no: index + 1,
            uhid: r.uhid,
            ipd_no: r.ipd_number,
            pt_name: r.patient_name,
            age_sex: `${r.age || ''} ${r.age_unit || ''}/${r.gender || ''}`,
            address: `${r.address || ''}, ${r.city || ''}, ${r.state || ''}`.replace(/^, | , | $/g, '').replace(/, $/, ''),
            adm_date_time: r.admission_date,
            dis_date_time: (r.discharge_date && r.discharge_time) ? `${r.discharge_date} / ${r.discharge_time}` : '--',
            ward: r.ward || '',
            bed_no: r.bed_number || '',
            unit: '', // Not in schema explicitly
            consultant: r.doctor_name || '',
            final_diag: r.final_diagnosis || '-',
            type: r.type || 'Normal',
            panel: r.panel || '-'
        }));
        
        res.json({ success: true, data });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Male/Female Admission Report
app.get('/api/ipd/reports/male-female-admission', async (req, res) => {
    try {
        const { from_date, to_date, gender } = req.query;
        
        let query = `
            SELECT 
                i.ipd_number, i.uhid, i.admission_date, i.bed_number,
                p.patient_name, p.age, p.age_unit, p.gender, p.guardian_name, p.address, p.city, p.state, p.source,
                d.name as department_name,
                dis.discharge_date, dis.discharge_time
            FROM ipd_admissions i
            JOIN patients p ON i.uhid = p.uhid
            LEFT JOIN departments d ON i.department_id = d.id
            LEFT JOIN ipd_discharges dis ON i.ipd_number = dis.ipd_number
            WHERE 1=1
        `;
        let params = [];
        
        if (from_date) {
            query += ` AND DATE(i.admission_date) >= DATE(?)`;
            params.push(from_date);
        }
        if (to_date) {
            query += ` AND DATE(i.admission_date) <= DATE(?)`;
            params.push(to_date);
        }
        if (gender && gender !== 'ALL') {
            // Depending on how gender is stored, e.g., 'Male' / 'Female' or 'M' / 'F'
            // We use LIKE to handle variations just in case, or exact match if preferred.
            query += ` AND UPPER(p.gender) LIKE ?`;
            params.push(gender === 'MALE' ? 'M%' : 'F%');
        }
        
        query += ` ORDER BY i.admission_date ASC`;
        
        const rows = await db.all(query, params);
        
        // Format the output
        const data = rows.map((r, index) => ({
            s_no: index + 1,
            uhid: r.uhid,
            ipd_no: r.ipd_number,
            pt_name: r.patient_name,
            guardian: r.guardian_name || '',
            address: `${r.address || ''}, ${r.city || ''}, ${r.state || ''}`.replace(/^, | , | $/g, '').replace(/, $/, ''),
            age_sex: `${r.age || ''} ${r.age_unit || ''}/${r.gender || ''}`,
            adm_date_time: r.admission_date,
            dis_date_time: (r.discharge_date && r.discharge_time) ? `${r.discharge_date} / ${r.discharge_time}` : '--',
            bed_no: r.bed_number || '',
            department: r.department_name || '',
            source: r.source || 'Normal'
        }));
        
        res.json({ success: true, data });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Patient Admit Report
app.get('/api/ipd/reports/patient-admit-report', async (req, res) => {
    try {
        const { selected_date, department, ward, patient_id, patient_name } = req.query;
        
        let query = `
            SELECT 
                i.ipd_number, i.uhid, i.admission_date, i.bed_number, i.ward, i.status,
                p.patient_name, p.age, p.age_unit, p.gender, p.guardian_name, p.address, p.city, p.state,
                d.name as department_name,
                dis.discharge_date, dis.discharge_status
            FROM ipd_admissions i
            JOIN patients p ON i.uhid = p.uhid
            LEFT JOIN departments d ON i.department_id = d.id
            LEFT JOIN ipd_discharges dis ON i.ipd_number = dis.ipd_number AND dis.discharge_status != 'Cancelled'
            WHERE DATE(i.admission_date) <= DATE(?)
            AND (
                i.status = 'Admitted'
                OR (i.status = 'Discharged' AND DATE(i.discharge_date) > DATE(?))
            )
        `;
        let params = [selected_date, selected_date];
        
        if (department && department !== 'All Departments') {
            query += ` AND d.name = ?`;
            params.push(department);
        }
        if (ward && ward !== 'All Wards') {
            query += ` AND i.ward = ?`;
            params.push(ward);
        }
        if (patient_id) {
            query += ` AND i.ipd_number LIKE ?`;
            params.push(`%${patient_id}%`);
        }
        if (patient_name) {
            query += ` AND p.patient_name LIKE ?`;
            params.push(`%${patient_name}%`);
        }
        
        query += ` ORDER BY i.admission_date ASC`;
        
        const rows = await db.all(query, params);
        
        // Format the output
        const data = rows.map((r, index) => ({
            s_no: index + 1,
            cr_no: r.uhid,
            patient_id: r.ipd_number,
            name_co_address: `${r.patient_name}\n${r.guardian_name ? 'C/O ' + r.guardian_name : ''}\n${r.address || ''} ${r.city || ''}`.trim(),
            age: `${r.age || ''} ${r.age_unit || ''}`.trim(),
            sex: (r.gender || '').charAt(0).toUpperCase(),
            admit_date: (r.admission_date || '').replace('T', ' ').substring(0, 10),
            dept: r.department_name || '',
            unit: '',
            ward: r.ward || '',
            bed_no: r.bed_number || '',
            pro_diag: '-'
        }));
        
        res.json({ success: true, data });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Patient Transfer Report
app.get('/api/ipd/reports/patient-transfer-report', async (req, res) => {
    try {
        const { start_date, department, ward } = req.query;
        
        // 1. Find all patients that had a transfer matching the criteria
        let baseQuery = `
            SELECT DISTINCT t.ipd_number 
            FROM ipd_transfer_history t
            LEFT JOIN departments nd ON t.new_department_id = nd.id
            LEFT JOIN departments od ON t.old_department_id = od.id
            WHERE DATE(t.transfer_date) >= DATE(?)
        `;
        let params = [start_date];
        
        if (department && department !== 'All Departments') {
            baseQuery += ` AND (nd.name = ? OR od.name = ?)`;
            params.push(department, department);
        }
        if (ward && ward !== 'All Wards') {
            baseQuery += ` AND (t.new_ward = ? OR t.old_ward = ?)`;
            params.push(ward, ward);
        }
        
        const matchingPatients = await db.all(baseQuery, params);
        
        if (matchingPatients.length === 0) {
            return res.json({ success: true, data: [] });
        }
        
        const ipdNumbers = matchingPatients.map(p => p.ipd_number);
        const placeholders = ipdNumbers.map(() => '?').join(',');
        
        // 2. Fetch admission details for those patients
        const admissions = await db.all(`
            SELECT 
                i.ipd_number, i.uhid, i.admission_date, i.bed_number, i.ward, i.status,
                p.patient_name, p.age, p.age_unit, p.gender,
                d.name as department_name,
                dis.discharge_date
            FROM ipd_admissions i
            JOIN patients p ON i.uhid = p.uhid
            LEFT JOIN departments d ON i.department_id = d.id
            LEFT JOIN ipd_discharges dis ON i.ipd_number = dis.ipd_number AND dis.discharge_status != 'Cancelled'
            WHERE i.ipd_number IN (${placeholders})
        `, ipdNumbers);
        
        // 3. Fetch full transfer history for those patients
        const transfers = await db.all(`
            SELECT 
                t.ipd_number, t.transfer_date,
                t.old_ward, t.new_ward,
                t.old_bed_number, t.new_bed_number,
                od.name as old_department_name,
                nd.name as new_department_name
            FROM ipd_transfer_history t
            LEFT JOIN departments od ON t.old_department_id = od.id
            LEFT JOIN departments nd ON t.new_department_id = nd.id
            WHERE t.ipd_number IN (${placeholders})
            ORDER BY t.transfer_date ASC
        `, ipdNumbers);
        
        // Build nested response
        const data = admissions.map((adm, index) => {
            const patientTransfers = transfers.filter(t => t.ipd_number === adm.ipd_number);
            
            // Reconstruct the original admission by looking at the oldest transfer's "old" values, or the current values if no transfer
            let origDept = adm.department_name;
            let origWard = adm.ward;
            let origBed = adm.bed_number;
            
            if (patientTransfers.length > 0) {
                origDept = patientTransfers[0].old_department_name || origDept;
                origWard = patientTransfers[0].old_ward || origWard;
                origBed = patientTransfers[0].old_bed_number || origBed;
            }
            
            return {
                s_no: index + 1,
                cr_no: adm.uhid,
                ipd_no: adm.ipd_number,
                pt_name: adm.patient_name,
                age_sex: `${adm.age || ''} ${adm.age_unit || ''}/${(adm.gender || '').charAt(0).toUpperCase()}`,
                adm_date: (adm.admission_date || '').replace('T', ' ').substring(0, 10),
                adm_time: (adm.admission_date || '').replace('T', ' ').substring(11, 16),
                orig_dept: origDept || '',
                orig_unit: '',
                orig_ward: origWard || '',
                orig_bed: origBed || '',
                status: 'Admission',
                transfers: patientTransfers.map(t => ({
                    transfer_date: (t.transfer_date || '').replace('T', ' ').substring(0, 10),
                    transfer_time: (t.transfer_date || '').replace('T', ' ').substring(11, 16),
                    dept: t.new_department_name || '',
                    unit: '',
                    ward: t.new_ward || '',
                    bed_no: t.new_bed_number || '',
                    status: 'T'
                }))
            };
        });
        
        res.json({ success: true, data });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Patient Discharge Report
app.get('/api/ipd/reports/patient-discharge-report', async (req, res) => {
    try {
        const { from_date, to_date, department, ward } = req.query;
        
        let query = `
            SELECT 
                dis.ipd_number, dis.discharge_date, dis.discharge_time, dis.discharge_status, dis.final_diagnosis,
                i.uhid, i.admission_date, i.bed_number, i.ward,
                p.patient_name, p.guardian_name, p.age, p.age_unit, p.gender, p.patient_type,
                d.name as department_name,
                doc.name as doctor_name
            FROM ipd_discharges dis
            JOIN ipd_admissions i ON dis.ipd_number = i.ipd_number
            JOIN patients p ON dis.uhid = p.uhid
            LEFT JOIN departments d ON i.department_id = d.id
            LEFT JOIN doctors doc ON i.doctor_id = doc.id
            WHERE dis.discharge_status != 'Cancelled'
            AND DATE(dis.discharge_date) BETWEEN DATE(?) AND DATE(?)
        `;
        let params = [from_date, to_date];
        
        if (department && department !== 'All Departments') {
            query += ` AND d.name = ?`;
            params.push(department);
        }
        if (ward && ward !== 'All Wards') {
            query += ` AND i.ward = ?`;
            params.push(ward);
        }
        
        query += ` ORDER BY DATE(dis.discharge_date) ASC, dis.discharge_time ASC`;
        
        const rows = await db.all(query, params);
        
        const data = rows.map((r, index) => ({
            s_no: index + 1,
            cr_no: r.uhid,
            ipd_no: r.ipd_number,
            pt_name: r.patient_name || '',
            guardian: r.guardian_name || '',
            age_sex: `${r.age || ''} ${r.age_unit || ''}/${(r.gender || '').charAt(0).toUpperCase()}`,
            adm_date: (r.admission_date || '').replace('T', ' ').substring(0, 10),
            dis_date: (r.discharge_date || '').replace('T', ' ').substring(0, 10),
            d_time: r.discharge_time || '',
            bed_no: r.bed_number || '',
            ward: r.ward || '',
            department: r.department_name || '',
            unit: '',
            diag: r.final_diagnosis || '-',
            status: r.discharge_status || '',
            type: r.patient_type || '',
            consultant: r.doctor_name || '-',
            user: '-' // Native schema lacks tracking
        }));
        
        res.json({ success: true, data });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Department Occupancy Rate Report
app.get('/api/ipd/reports/department-occupancy-rate', async (req, res) => {
    try {
        const { to_date } = req.query;
        
        let query = `
            WITH ActivePatients AS (
                SELECT 
                    a.ipd_number,
                    a.uhid,
                    p.gender,
                    COALESCE(
                        (SELECT new_department_id FROM ipd_transfer_history th 
                         WHERE th.ipd_number = a.ipd_number AND DATE(th.transfer_date) <= DATE(?)
                         ORDER BY transfer_date DESC, transfer_time DESC LIMIT 1),
                        a.department_id
                    ) as current_department_id
                FROM ipd_admissions a
                JOIN patients p ON a.uhid = p.uhid
                WHERE DATE(a.admission_date) <= DATE(?)
                AND (
                    a.ipd_number NOT IN (SELECT ipd_number FROM ipd_discharges WHERE DATE(discharge_date) <= DATE(?))
                )
            )
            SELECT 
                d.name as department_name,
                CASE d.name
                    WHEN 'General Medicine' THEN 225
                    WHEN 'Dermatology' THEN 20
                    WHEN 'Psychiatry' THEN 30
                    WHEN 'Paediatrics' THEN 50
                    WHEN 'General Surgery' THEN 150
                    WHEN 'Orthopedics' THEN 90
                    WHEN 'Ophthalmology' THEN 30
                    WHEN 'ENT' THEN 30
                    WHEN 'Gynaecology' THEN 50
                    WHEN 'Obstetrics' THEN 100
                    WHEN 'Respiratory Medicine' THEN 40
                    ELSE 50
                END as available_beds,
                SUM(CASE WHEN ap.gender = 'Male' THEN 1 ELSE 0 END) as male_occupied,
                SUM(CASE WHEN ap.gender = 'Female' THEN 1 ELSE 0 END) as female_occupied
            FROM departments d
            LEFT JOIN ActivePatients ap ON d.id = ap.current_department_id
            GROUP BY d.id, d.name
            ORDER BY d.id ASC
        `;
        let params = [to_date, to_date, to_date];
        
        const rows = await db.all(query, params);
        
        const data = rows.map((r, index) => {
            const male_occ = r.male_occupied || 0;
            const female_occ = r.female_occupied || 0;
            const occupied = male_occ + female_occ;
            const available = r.available_beds || 0;
            let occupancy = 0;
            if (available > 0) {
                occupancy = Math.round((occupied / available) * 100);
            }
            return {
                s_no: index + 1,
                service: r.department_name,
                available_beds: available,
                male_occupied: male_occ,
                female_occupied: female_occ,
                occupied_beds: occupied,
                occupancy: occupancy
            };
        });
        
        res.json({ success: true, data });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Ward Occupancy Rate Report
app.get('/api/ipd/reports/ward-occupancy-rate', async (req, res) => {
    try {
        const { to_date } = req.query;
        
        let query = `
            WITH ActivePatients AS (
                SELECT 
                    a.ipd_number,
                    COALESCE(
                        (SELECT new_department_id FROM ipd_transfer_history th 
                         WHERE th.ipd_number = a.ipd_number AND DATE(th.transfer_date) <= DATE(?)
                         ORDER BY transfer_date DESC, transfer_time DESC LIMIT 1),
                        a.department_id
                    ) as current_department_id,
                    COALESCE(
                        (SELECT new_ward FROM ipd_transfer_history th 
                         WHERE th.ipd_number = a.ipd_number AND DATE(th.transfer_date) <= DATE(?)
                         ORDER BY transfer_date DESC, transfer_time DESC LIMIT 1),
                        a.ward
                    ) as current_ward
                FROM ipd_admissions a
                WHERE DATE(a.admission_date) <= DATE(?)
                AND (
                    a.ipd_number NOT IN (SELECT ipd_number FROM ipd_discharges WHERE DATE(discharge_date) <= DATE(?))
                )
            ),
            WardBeds AS (
                SELECT ward, COUNT(DISTINCT bed_number) as total_beds
                FROM (
                    SELECT ward, bed_number FROM ipd_admissions WHERE ward IS NOT NULL AND bed_number IS NOT NULL
                    UNION
                    SELECT new_ward as ward, new_bed_number as bed_number FROM ipd_transfer_history WHERE new_ward IS NOT NULL AND new_bed_number IS NOT NULL
                )
                GROUP BY ward
            )
            SELECT 
                d.name as department_name,
                wb.ward,
                wb.total_beds as available_beds,
                COUNT(ap.ipd_number) as occupied_beds
            FROM WardBeds wb
            LEFT JOIN ActivePatients ap ON wb.ward = ap.current_ward
            LEFT JOIN departments d ON ap.current_department_id = d.id OR (ap.current_department_id IS NULL AND d.id = (SELECT department_id FROM ipd_admissions WHERE ward = wb.ward LIMIT 1))
            GROUP BY wb.ward
            ORDER BY d.name ASC, wb.ward ASC
        `;
        let params = [to_date, to_date, to_date, to_date];
        
        const rows = await db.all(query, params);
        
        const data = rows.map((r, index) => {
            const available = r.available_beds || 0;
            const occupied = r.occupied_beds || 0;
            let occupancy = 0;
            if (available > 0) {
                occupancy = Math.round((occupied / available) * 100);
            }
            return {
                s_no: index + 1,
                department: r.department_name || '-',
                ward: r.ward || '-',
                available_beds: available,
                occupied_beds: occupied,
                occupancy: occupancy
            };
        });
        
        res.json({ success: true, data });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Patient Avg Rate Report
app.get('/api/ipd/reports/patient-avg-rate', async (req, res) => {
    try {
        const { from_date, to_date } = req.query;
        
        let query = `
            WITH Admissions AS (
                SELECT department_id, COUNT(*) as adm_count
                FROM ipd_admissions
                WHERE DATE(admission_date) >= DATE(?) AND DATE(admission_date) <= DATE(?)
                GROUP BY department_id
            ),
            Discharges AS (
                SELECT 
                    COALESCE(
                        (SELECT new_department_id FROM ipd_transfer_history th 
                         WHERE th.ipd_number = d.ipd_number AND DATE(th.transfer_date) <= DATE(d.discharge_date)
                         ORDER BY transfer_date DESC, transfer_time DESC LIMIT 1),
                        a.department_id
                    ) as current_department_id,
                    COUNT(*) as dis_count
                FROM ipd_discharges d
                JOIN ipd_admissions a ON d.ipd_number = a.ipd_number
                WHERE DATE(d.discharge_date) >= DATE(?) AND DATE(d.discharge_date) <= DATE(?)
                AND d.ipd_number NOT IN (SELECT ipd_number FROM ipd_discharge_cancellations)
                GROUP BY current_department_id
            )
            SELECT 
                d.name as department_name,
                COALESCE(a.adm_count, 0) as admissions,
                COALESCE(dis.dis_count, 0) as discharges
            FROM departments d
            LEFT JOIN Admissions a ON d.id = a.department_id
            LEFT JOIN Discharges dis ON d.id = dis.current_department_id
            WHERE COALESCE(a.adm_count, 0) > 0 OR COALESCE(dis.dis_count, 0) > 0 OR 1=1
            ORDER BY d.id ASC
        `;
        let params = [from_date, to_date, from_date, to_date];
        
        const rows = await db.all(query, params);
        
        const data = rows.map((r, index) => {
            return {
                s_no: index + 1,
                department: r.department_name,
                admission: r.admissions,
                discharge: r.discharges
            };
        });
        
        res.json({ success: true, data });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Patient Avg Rate - Ward Report
app.get('/api/ipd/reports/patient-avg-rate-ward', async (req, res) => {
    try {
        const { from_date, to_date } = req.query;
        
        let query = `
            WITH WardMaster AS (
                SELECT DISTINCT 
                    COALESCE(th.new_department_id, a.department_id) as department_id, 
                    COALESCE(th.new_ward, a.ward) as ward
                FROM ipd_admissions a
                LEFT JOIN ipd_transfer_history th ON a.ipd_number = th.ipd_number
                WHERE COALESCE(th.new_ward, a.ward) IS NOT NULL
            ),
            Admissions AS (
                SELECT department_id, ward, COUNT(*) as adm_count
                FROM ipd_admissions
                WHERE DATE(admission_date) >= DATE(?) AND DATE(admission_date) <= DATE(?)
                AND ward IS NOT NULL
                GROUP BY department_id, ward
            ),
            Discharges AS (
                SELECT 
                    COALESCE(
                        (SELECT new_department_id FROM ipd_transfer_history th 
                         WHERE th.ipd_number = d.ipd_number AND DATE(th.transfer_date) <= DATE(d.discharge_date)
                         ORDER BY transfer_date DESC, transfer_time DESC LIMIT 1),
                        a.department_id
                    ) as current_department_id,
                    COALESCE(
                        (SELECT new_ward FROM ipd_transfer_history th 
                         WHERE th.ipd_number = d.ipd_number AND DATE(th.transfer_date) <= DATE(d.discharge_date)
                         ORDER BY transfer_date DESC, transfer_time DESC LIMIT 1),
                        a.ward
                    ) as current_ward,
                    COUNT(*) as dis_count
                FROM ipd_discharges d
                JOIN ipd_admissions a ON d.ipd_number = a.ipd_number
                WHERE DATE(d.discharge_date) >= DATE(?) AND DATE(d.discharge_date) <= DATE(?)
                AND d.ipd_number NOT IN (SELECT ipd_number FROM ipd_discharge_cancellations)
                GROUP BY current_department_id, current_ward
            )
            SELECT 
                d.name as department_name,
                wm.ward,
                COALESCE(a.adm_count, 0) as admissions,
                COALESCE(dis.dis_count, 0) as discharges
            FROM WardMaster wm
            LEFT JOIN departments d ON wm.department_id = d.id
            LEFT JOIN Admissions a ON wm.department_id = a.department_id AND wm.ward = a.ward
            LEFT JOIN Discharges dis ON wm.department_id = dis.current_department_id AND wm.ward = dis.current_ward
            ORDER BY d.name ASC, wm.ward ASC
        `;
        let params = [from_date, to_date, from_date, to_date];
        
        const rows = await db.all(query, params);
        
        const data = rows.map((r, index) => {
            return {
                s_no: index + 1,
                department: r.department_name || '-',
                ward: r.ward || '-',
                admission: r.admissions,
                discharge: r.discharges
            };
        });
        
        res.json({ success: true, data });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Patient Death Report
app.get('/api/ipd/reports/patient-death', async (req, res) => {
    try {
        const { from_date, to_date } = req.query;
        
        let query = `
            SELECT 
                i.ipd_number,
                i.uhid,
                p.patient_name,
                p.age,
                p.age_unit,
                p.gender,
                p.guardian_name,
                p.address,
                i.admission_date,
                d.discharge_date as death_date,
                d.discharge_time as death_time,
                d.final_diagnosis as diagnosis,
                COALESCE(
                    (SELECT new_ward FROM ipd_transfer_history th 
                     WHERE th.ipd_number = d.ipd_number AND DATE(th.transfer_date) <= DATE(d.discharge_date)
                     ORDER BY transfer_date DESC, transfer_time DESC LIMIT 1),
                    i.ward
                ) as final_ward,
                i.unit,
                COALESCE(
                    (SELECT new_department_id FROM ipd_transfer_history th 
                     WHERE th.ipd_number = d.ipd_number AND DATE(th.transfer_date) <= DATE(d.discharge_date)
                     ORDER BY transfer_date DESC, transfer_time DESC LIMIT 1),
                    i.department_id
                ) as final_department_id,
                dept.name as department_name,
                doc.name as doctor_name
            FROM ipd_discharges d
            JOIN ipd_admissions i ON d.ipd_number = i.ipd_number
            JOIN patients p ON i.uhid = p.uhid
            LEFT JOIN departments dept ON 
                COALESCE(
                    (SELECT new_department_id FROM ipd_transfer_history th 
                     WHERE th.ipd_number = d.ipd_number AND DATE(th.transfer_date) <= DATE(d.discharge_date)
                     ORDER BY transfer_date DESC, transfer_time DESC LIMIT 1),
                    i.department_id
                ) = dept.id
            LEFT JOIN doctors doc ON i.doctor_id = doc.id
            WHERE d.discharge_status = 'Death'
            AND DATE(d.discharge_date) >= DATE(?) AND DATE(d.discharge_date) <= DATE(?)
            AND d.ipd_number NOT IN (SELECT ipd_number FROM ipd_discharge_cancellations)
            ORDER BY DATE(d.discharge_date) DESC, d.discharge_time DESC
        `;
        let params = [from_date, to_date];
        
        const rows = await db.all(query, params);
        
        const data = rows.map((r, index) => {
            let admitDate = r.admission_date ? r.admission_date.replace('T', ' ').substring(0, 16) : '-'; // Basic format if stored as ISO
            
            // Format admit_date
            if (r.admission_date && r.admission_date.includes('-')) {
                try {
                    const dt = new Date(r.admission_date);
                    if (!isNaN(dt)) {
                        const dd = String(dt.getDate()).padStart(2, '0');
                        const mm = String(dt.getMonth() + 1).padStart(2, '0');
                        const yyyy = dt.getFullYear();
                        let hh = dt.getHours();
                        let min = String(dt.getMinutes()).padStart(2, '0');
                        let ampm = hh >= 12 ? 'PM' : 'AM';
                        hh = hh % 12;
                        hh = hh ? hh : 12; 
                        hh = String(hh).padStart(2, '0');
                        admitDate = `${dd}-${mm}-${yyyy} / ${hh}:${min} ${ampm}`;
                    }
                } catch(e){}
            }

            // Format death_date
            let deathDate = '-';
            if (r.death_date) {
                const dtStr = r.death_date;
                const tmStr = r.death_time || '00:00';
                try {
                    const dParts = dtStr.split('-'); // YYYY-MM-DD
                    if (dParts.length === 3) {
                        let hh = 0, min = '00';
                        if (tmStr.includes(':')) {
                            const tParts = tmStr.split(':');
                            hh = parseInt(tParts[0], 10);
                            min = tParts[1].padStart(2, '0');
                        }
                        let ampm = hh >= 12 ? 'PM' : 'AM';
                        let hForm = hh % 12;
                        hForm = hForm ? hForm : 12; 
                        hForm = String(hForm).padStart(2, '0');
                        
                        deathDate = `${dParts[2]}-${dParts[1]}-${dParts[0]} / ${hForm}:${min} ${ampm}`;
                    }
                } catch(e){}
            }

            return {
                s_no: index + 1,
                uhid: r.uhid,
                ipd_number: r.ipd_number,
                patient_name: r.patient_name,
                age_sex: `${r.age} ${r.age_unit} / ${r.gender}`,
                guardian: r.guardian_name || '-',
                address: r.address || '-',
                admit_date: admitDate,
                death_date: deathDate,
                ward: r.final_ward || '-',
                unit: r.unit || '-',
                doctor_name: r.doctor_name || '-',
                diagnosis: r.diagnosis || '-',
                department_name: r.department_name || '-'
            };
        });
        
        res.json({ success: true, data });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});


// ==========================================
// NEW IPD REPORT ENDPOINTS
// ==========================================

app.get('/api/ipd/reports/time-wise-admission', async (req, res) => {
    try {
        const { from_date, to_date, department_id } = req.query;
        let query = `
            SELECT 
                a.admission_date, a.ipd_number, a.ward, a.bed_number,
                p.uhid, p.patient_name, p.age, p.gender, p.guardian_name,
                d.name as department_name, doc.name as consultant_name
            FROM ipd_admissions a
            JOIN patients p ON a.uhid = p.uhid
            LEFT JOIN departments d ON a.department_id = d.id
            LEFT JOIN doctors doc ON a.doctor_id = doc.id
            WHERE date(a.admission_date) >= date(?) 
              AND date(a.admission_date) <= date(?)
        `;
        const params = [from_date, to_date];
        if (department_id && department_id !== 'all') {
            query += ' AND a.department_id = ?';
            params.push(department_id);
        }
        query += ' ORDER BY time(a.admission_date) ASC';
        
        const db = await initDB();
        const records = await db.all(query, params);
        res.json({ success: true, data: records });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.get('/api/ipd/reports/patient-month-rate', async (req, res) => {
    try {
        const { year, department_id } = req.query;
        let query = `
            SELECT 
                strftime('%m', a.admission_date) as month,
                d.name as department_name,
                COUNT(a.ipd_number) as admissions,
                SUM(CASE WHEN a.status = 'Discharged' THEN 1 ELSE 0 END) as discharges,
                SUM(CASE WHEN julianday(IFNULL(a.discharge_date, CURRENT_TIMESTAMP)) - julianday(a.admission_date) > 0 
                     THEN CAST(julianday(IFNULL(a.discharge_date, CURRENT_TIMESTAMP)) - julianday(a.admission_date) AS INTEGER) 
                     ELSE 1 END) as total_days
            FROM ipd_admissions a
            LEFT JOIN departments d ON a.department_id = d.id
            WHERE strftime('%Y', a.admission_date) = ?
        `;
        const params = [year];
        if (department_id && department_id !== 'all') {
            query += ' AND a.department_id = ?';
            params.push(department_id);
        }
        query += ' GROUP BY month, department_name ORDER BY month ASC';
        
        // Also fetch deaths per month for the same criteria
        let deathQuery = `
            SELECT 
                strftime('%m', dr.death_date) as month,
                d.name as department_name,
                COUNT(dr.id) as deaths
            FROM opd_death_registrations dr
            LEFT JOIN departments d ON dr.department_id = d.id
            WHERE strftime('%Y', dr.death_date) = ?
        `;
        const deathParams = [year];
        if (department_id && department_id !== 'all') {
            deathQuery += ' AND dr.department_id = ?';
            deathParams.push(department_id);
        }
        deathQuery += ' GROUP BY month, department_name';
        
        const db = await initDB();
        const records = await db.all(query, params);
        const deathRecords = await db.all(deathQuery, deathParams);
        
        // Merge deaths into records
        records.forEach(r => {
            const match = deathRecords.find(dr => dr.month === r.month && dr.department_name === r.department_name);
            r.deaths = match ? match.deaths : 0;
            // Days in month approx 30 for avg daily
            r.avg_daily = (r.total_days / 30.0).toFixed(2); 
        });
        
        res.json({ success: true, data: records });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.get('/api/ipd/reports/department-census', async (req, res) => {
    try {
        const { from_date, to_date } = req.query;
        // A robust census requires historical tracking which is complex. 
        // We will approximate it based on admissions, discharges, and deaths within the period.
        const db = await initDB();
        
        const query = `
            SELECT 
                d.id as department_id,
                d.name as department_name,
                (SELECT COUNT(*) FROM ipd_admissions WHERE department_id = d.id AND date(admission_date) < date(?)) as historical_admissions,
                (SELECT COUNT(*) FROM ipd_admissions WHERE department_id = d.id AND status = 'Discharged' AND date(discharge_date) < date(?)) as historical_discharges,
                (SELECT COUNT(*) FROM ipd_admissions WHERE department_id = d.id AND date(admission_date) >= date(?) AND date(admission_date) <= date(?)) as period_admissions,
                (SELECT COUNT(*) FROM ipd_admissions WHERE department_id = d.id AND status = 'Discharged' AND date(discharge_date) >= date(?) AND date(discharge_date) <= date(?)) as period_discharges,
                (SELECT COUNT(*) FROM ipd_transfer_history WHERE new_department_id = d.id AND date(transfer_date) >= date(?) AND date(transfer_date) <= date(?)) as transfer_in,
                (SELECT COUNT(*) FROM ipd_transfer_history WHERE old_department_id = d.id AND date(transfer_date) >= date(?) AND date(transfer_date) <= date(?)) as transfer_out,
                (SELECT COUNT(*) FROM opd_death_registrations WHERE department_id = d.id AND date(death_date) >= date(?) AND date(death_date) <= date(?)) as deaths
            FROM departments d
            ORDER BY d.name ASC
        `;
        
        const params = [from_date, from_date, from_date, to_date, from_date, to_date, from_date, to_date, from_date, to_date, from_date, to_date];
        const records = await db.all(query, params);
        
        const processed = records.map(r => {
            const opening = r.historical_admissions - r.historical_discharges; // simplified
            const closing = opening + r.period_admissions + r.transfer_in - r.transfer_out - r.period_discharges - r.deaths;
            const total = r.period_admissions + r.transfer_in;
            return {
                department_name: r.department_name,
                opening: opening > 0 ? opening : 0,
                admission: r.period_admissions,
                transfer_in: r.transfer_in,
                transfer_out: r.transfer_out,
                discharge: r.period_discharges,
                death: r.deaths,
                closing: closing > 0 ? closing : 0,
                total: total
            };
        });
        
        res.json({ success: true, data: processed });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.get('/api/ipd/reports/icd-report', async (req, res) => {
    try {
        const { from_date, to_date, icd_code, department_id } = req.query;
        let query = `
            SELECT 
                icd.icd_code, icd.final_diagnosis,
                a.ipd_number, a.admission_date, a.discharge_date,
                p.uhid, p.patient_name,
                d.name as department_name, doc.name as consultant_name
            FROM emr_icd_diagnosis icd
            JOIN ipd_admissions a ON icd.ipd_number = a.ipd_number
            JOIN patients p ON a.uhid = p.uhid
            LEFT JOIN departments d ON a.department_id = d.id
            LEFT JOIN doctors doc ON a.doctor_id = doc.id
            WHERE date(a.admission_date) >= date(?) AND date(a.admission_date) <= date(?)
        `;
        const params = [from_date, to_date];
        if (department_id && department_id !== 'all') {
            query += ' AND a.department_id = ?';
            params.push(department_id);
        }
        if (icd_code && icd_code.trim() !== '') {
            query += ' AND icd.icd_code LIKE ?';
            params.push('%' + icd_code + '%');
        }
        query += ' ORDER BY a.admission_date ASC';
        
        const db = await initDB();
        const records = await db.all(query, params);
        res.json({ success: true, data: records });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.get('/api/ipd/reports/icd-census', async (req, res) => {
    try {
        const { from_date, to_date, icd_code, department_id } = req.query;
        let query = `
            SELECT 
                icd.icd_code, icd.final_diagnosis,
                d.name as department_name,
                SUM(CASE WHEN p.gender = 'M' THEN 1 ELSE 0 END) as male,
                SUM(CASE WHEN p.gender = 'F' THEN 1 ELSE 0 END) as female,
                COUNT(icd.id) as total
            FROM emr_icd_diagnosis icd
            JOIN ipd_admissions a ON icd.ipd_number = a.ipd_number
            JOIN patients p ON a.uhid = p.uhid
            LEFT JOIN departments d ON a.department_id = d.id
            WHERE date(a.admission_date) >= date(?) AND date(a.admission_date) <= date(?)
        `;
        const params = [from_date, to_date];
        if (department_id && department_id !== 'all') {
            query += ' AND a.department_id = ?';
            params.push(department_id);
        }
        if (icd_code && icd_code.trim() !== '') {
            query += ' AND icd.icd_code LIKE ?';
            params.push('%' + icd_code + '%');
        }
        query += ' GROUP BY icd.icd_code, icd.final_diagnosis, d.name ORDER BY total DESC';
        
        const db = await initDB();
        const records = await db.all(query, params);
        res.json({ success: true, data: records });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

app.get('/api/ipd/reports/diagnosis-wise', async (req, res) => {
    try {
        const { from_date, to_date, diagnosis, department_id } = req.query;
        let query = `
            SELECT 
                icd.final_diagnosis, icd.icd_code,
                a.ipd_number, a.admission_date, a.discharge_date,
                p.uhid, p.patient_name, p.age, p.gender,
                d.name as department_name, doc.name as consultant_name
            FROM emr_icd_diagnosis icd
            JOIN ipd_admissions a ON icd.ipd_number = a.ipd_number
            JOIN patients p ON a.uhid = p.uhid
            LEFT JOIN departments d ON a.department_id = d.id
            LEFT JOIN doctors doc ON a.doctor_id = doc.id
            WHERE date(a.admission_date) >= date(?) AND date(a.admission_date) <= date(?)
        `;
        const params = [from_date, to_date];
        if (department_id && department_id !== 'all') {
            query += ' AND a.department_id = ?';
            params.push(department_id);
        }
        if (diagnosis && diagnosis.trim() !== '') {
            query += ' AND icd.final_diagnosis LIKE ?';
            params.push('%' + diagnosis + '%');
        }
        query += ' ORDER BY a.admission_date ASC';
        
        const db = await initDB();
        const records = await db.all(query, params);
        res.json({ success: true, data: records });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// Get Discharge Search
app.get('/api/ipd/discharge/search/:ipd_number', async (req, res) => {
    try {
        const row = await db.get(`
            SELECT 
                i.ipd_number, i.uhid, i.department_id, i.doctor_id, i.ward, i.bed_number, i.status, i.admission_date,
                p.patient_name, p.guardian_name, p.address, p.city, p.state, p.phone, p.gender, p.age, p.age_unit,
                d.discharge_date, d.discharge_time, d.discharge_status, d.icd_code, d.final_diagnosis, d.remark,
                dept.name as department
            FROM ipd_admissions i
            JOIN patients p ON i.uhid = p.uhid
            LEFT JOIN departments dept ON i.department_id = dept.id
            LEFT JOIN ipd_discharges d ON i.ipd_number = d.ipd_number AND d.discharge_status != 'Cancelled'
            WHERE i.ipd_number = ?
        `, [req.params.ipd_number]);
        
        if (row) {
            res.json({ success: true, data: row });
        } else {
            res.json({ success: false, message: "Patient not found." });
        }
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Post Discharge
app.post('/api/ipd/discharge', async (req, res) => {
    try {
        const { ipd_number, discharge_date, discharge_time, discharge_status, icd_code, final_diagnosis, remark } = req.body;
        await db.run('BEGIN TRANSACTION');
        
        const admission = await db.get(`SELECT * FROM ipd_admissions WHERE ipd_number = ?`, [ipd_number]);
        if (!admission || admission.status === 'Discharged') {
            await db.run('ROLLBACK');
            return res.status(400).json({ success: false, error: "Patient is not admitted or already discharged." });
        }
        
        await db.run(`
            INSERT INTO ipd_discharges (ipd_number, uhid, discharge_date, discharge_time, discharge_status, icd_code, final_diagnosis, remark)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `, [ipd_number, admission.uhid, discharge_date, discharge_time, discharge_status, icd_code, final_diagnosis, remark]);
        
        await db.run(`
            UPDATE ipd_admissions 
            SET status = 'Discharged', discharge_date = CURRENT_TIMESTAMP
            WHERE ipd_number = ?
        `, [ipd_number]);
        
        await db.run('COMMIT');
        res.json({ success: true, message: "Patient discharged successfully." });
    } catch (e) {
        await db.run('ROLLBACK');
        res.status(500).json({ success: false, error: e.message });
    }
});

// Update Discharge
app.put('/api/ipd/discharge/:ipd_number', async (req, res) => {
    try {
        const { discharge_date, discharge_time, discharge_status, icd_code, final_diagnosis, remark } = req.body;
        await db.run(`
            UPDATE ipd_discharges 
            SET discharge_date = ?, discharge_time = ?, discharge_status = ?, icd_code = ?, final_diagnosis = ?, remark = ?
            WHERE ipd_number = ? AND discharge_status != 'Cancelled'
        `, [discharge_date, discharge_time, discharge_status, icd_code, final_diagnosis, remark, req.params.ipd_number]);
        res.json({ success: true, message: "Discharge details updated successfully." });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Cancel Discharge
app.post('/api/ipd/discharge/cancel', async (req, res) => {
    try {
        const { ipd_number, cancellation_reason } = req.body;
        if (!cancellation_reason) return res.status(400).json({ success: false, error: "Cancellation reason required." });
        
        await db.run('BEGIN TRANSACTION');
        
        const discharge = await db.get(`SELECT id FROM ipd_discharges WHERE ipd_number = ? AND discharge_status != 'Cancelled' ORDER BY id DESC LIMIT 1`, [ipd_number]);
        if (!discharge) {
            await db.run('ROLLBACK');
            return res.status(400).json({ success: false, error: "Discharge record not found." });
        }
        
        const admission = await db.get(`SELECT * FROM ipd_admissions WHERE ipd_number = ?`, [ipd_number]);
        
        // Check if original bed is available
        const bedOccupied = await db.get(`SELECT ipd_number FROM ipd_admissions WHERE department_id = ? AND ward = ? AND bed_number = ? AND status = 'Admitted'`, [admission.department_id, admission.ward, admission.bed_number]);
        if (bedOccupied) {
            await db.run('ROLLBACK');
            return res.status(400).json({ success: false, error: "The original bed is currently occupied. Please manually re-admit or transfer the patient to a new bed." });
        }
        
        // Cancel discharge record
        await db.run(`UPDATE ipd_discharges SET discharge_status = 'Cancelled' WHERE id = ?`, [discharge.id]);
        
        // Insert cancellation audit
        await db.run(`INSERT INTO ipd_discharge_cancellations (ipd_number, discharge_id, cancellation_reason) VALUES (?, ?, ?)`, [ipd_number, discharge.id, cancellation_reason]);
        
        // Restore admission
        await db.run(`UPDATE ipd_admissions SET status = 'Admitted', discharge_date = NULL WHERE ipd_number = ?`, [ipd_number]);
        
        await db.run('COMMIT');
        res.json({ success: true, message: "Discharge cancelled successfully." });
    } catch (e) {
        await db.run('ROLLBACK');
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

// ================= EMR API =====================
app.post('/api/emr/register-receiving', async (req, res) => {
    try {
        const { department, register_name, register_type, register_code, from_page, to_page, start_date, end_date, submit_by, received_by, condition, rack_no, part_no, remark } = req.body;
        
        await db.run(`
            INSERT INTO emr_register_receiving (
                department, register_name, register_type, register_code, from_page, to_page, start_date, end_date, submit_by, received_by, condition, rack_no, part_no, remark
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [department, register_name, register_type, register_code, from_page, to_page, start_date, end_date, submit_by, received_by, condition, rack_no, part_no, remark]);
        
        res.json({ success: true, message: 'Register Receiving Entry saved successfully' });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/emr/icd-diagnosis', async (req, res) => {
    try {
        const { ipd_number, diagnoses } = req.body;
        
        if (!diagnoses || !diagnoses.length) {
            return res.status(400).json({ success: false, error: 'No diagnoses provided' });
        }
        
        await db.run('BEGIN TRANSACTION');
        
        for (const diag of diagnoses) {
            await db.run(`
                INSERT INTO emr_icd_diagnosis (ipd_number, final_diagnosis, icd_code)
                VALUES (?, ?, ?)
            `, [ipd_number, diag.final_diagnosis, diag.icd_code]);
        }
        
        await db.run('COMMIT');
        res.json({ success: true, message: 'ICD Diagnosis saved successfully' });
    } catch (e) {
        await db.run('ROLLBACK');
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/emr/icmp-code', async (req, res) => {
    try {
        const { ipd_number, codes } = req.body;
        
        if (!codes || !codes.length) {
            return res.status(400).json({ success: false, error: 'No ICMP codes provided' });
        }
        
        await db.run('BEGIN TRANSACTION');
        
        for (const code of codes) {
            await db.run(`
                INSERT INTO emr_icmp_codes (ipd_number, icmp_code, description)
                VALUES (?, ?, ?)
            `, [ipd_number, code.icmp_code, code.description]);
        }
        
        await db.run('COMMIT');
        res.json({ success: true, message: 'ICMP Codes saved successfully' });
    } catch (e) {
        await db.run('ROLLBACK');
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/emr/mlc', async (req, res) => {
    try {
        const { uhid, mlc_no, pi_no, mlc_doctor_id } = req.body;
        
        const existingMLC = await db.get('SELECT mlc_no FROM emr_mlc_entries WHERE mlc_no = ?', [mlc_no]);
        if (existingMLC) {
            return res.status(400).json({ success: false, error: 'MLC Number already exists' });
        }
        
        await db.run(`
            INSERT INTO emr_mlc_entries (uhid, mlc_no, pi_no, mlc_doctor_id)
            VALUES (?, ?, ?, ?)
        `, [uhid, mlc_no, pi_no, mlc_doctor_id]);
        
        res.json({ success: true, message: 'MLC Entry saved successfully' });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});


// 16. Old Bed Occupancy
app.get('/api/ipd/reports/old-bed-occupancy', async (req, res) => {
    try {
        let { from_date, to_date } = req.query;
        if (!from_date) from_date = new Date().toISOString().split('T')[0];
        if (!to_date) to_date = new Date().toISOString().split('T')[0];
        
        // This simulates historical bed occupancy by showing patients who were discharged in the period
        let query = `
            SELECT 
                date(i.discharge_date) as date,
                w.name as ward,
                b.bed_number as bed_no,
                p.patient_name,
                i.ipd_number,
                date(i.admission_date) as admission_date,
                date(i.discharge_date) as discharge_date,
                'Discharged' as bed_status
            FROM ipd_admissions i
            JOIN patients p ON i.uhid = p.uhid
            LEFT JOIN beds b ON i.bed_id = b.id
            LEFT JOIN wards w ON b.ward_id = w.id
            WHERE i.status = 'discharged'
            AND date(i.discharge_date) >= date(?) AND date(i.discharge_date) <= date(?)
            ORDER BY date(i.discharge_date) DESC
        `;
        
        const rows = await db.all(query, [from_date, to_date]);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// 17. Old Admit Report
app.get('/api/ipd/reports/old-admit-report', async (req, res) => {
    try {
        let { from_date, to_date } = req.query;
        if (!from_date) from_date = new Date().toISOString().split('T')[0];
        if (!to_date) to_date = new Date().toISOString().split('T')[0];
        
        // Historical admissions (discharged patients)
        let query = `
            SELECT 
                date(i.admission_date) as admission_date,
                time(i.admission_date) as admission_time,
                p.uhid,
                i.ipd_number,
                p.patient_name,
                p.age,
                p.gender,
                p.guardian_name,
                d.name as department,
                w.name as ward,
                b.bed_number,
                u.username as doctor,
                i.admission_type
            FROM ipd_admissions i
            JOIN patients p ON i.uhid = p.uhid
            LEFT JOIN departments d ON i.department_id = d.id
            LEFT JOIN beds b ON i.bed_id = b.id
            LEFT JOIN wards w ON b.ward_id = w.id
            LEFT JOIN users u ON i.doctor_id = u.id
            WHERE i.status = 'discharged'
            AND date(i.admission_date) >= date(?) AND date(i.admission_date) <= date(?)
            ORDER BY i.admission_date DESC
        `;
        
        const rows = await db.all(query, [from_date, to_date]);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});


// Admin - Create User
app.post('/api/admin/users', async (req, res) => {
    try {
        const p = req.body;
        
        if (!p.username || !p.password) {
            return res.status(400).json({ success: false, message: 'Username and Password are required' });
        }

        const password_hash = crypto.createHash('sha256').update(p.password).digest('hex');

        // Check duplicate
        const existing = await db.get('SELECT id FROM users WHERE username = ?', [p.username]);
        if (existing) {
            return res.status(400).json({ success: false, message: 'User Name already exists' });
        }

        await db.run('BEGIN TRANSACTION');

        const insertUser = await db.run(`
            INSERT INTO users (
                username, password_hash, billing_summary, authentication, user_level, user_loc, user_type, department_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            p.username,
            password_hash,
            p.billing_summary,
            p.authentication,
            p.user_level,
            p.user_loc,
            p.user_type,
            p.department_id || null
        ]);

        const userId = insertUser.lastID;

        // Insert permissions
        if (p.permissions && Array.isArray(p.permissions)) {
            for (const perm of p.permissions) {
                await db.run(`
                    INSERT INTO user_permissions (user_id, module_name, has_permission)
                    VALUES (?, ?, ?)
                `, [userId, perm.module_name, perm.has_permission ? 1 : 0]);
            }
        }

        // Insert laboratory settings
        await db.run(`
            INSERT INTO user_laboratory (user_id, lab_print, lab_save, lab_edit, lab_type, lab_designation)
            VALUES (?, ?, ?, ?, ?, ?)
        `, [
            userId,
            p.lab_print ? 1 : 0,
            p.lab_save ? 1 : 0,
            p.lab_edit ? 1 : 0,
            p.lab_type,
            p.lab_designation
        ]);

        await db.run('COMMIT');
        res.json({ success: true, message: 'User created successfully', user_id: userId });

    } catch (err) {
        await db.run('ROLLBACK').catch(()=>{});
        console.error(err);
        res.status(500).json({ success: false, message: 'Server error: ' + err.message });
    }
});


// Admin - Get All Users
app.get('/api/admin/users', async (req, res) => {
    try {
        const users = await db.all('SELECT id, username FROM users ORDER BY username ASC');
        res.json({ success: true, data: users });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// Admin - Get User Details
app.get('/api/admin/users/:id', async (req, res) => {
    try {
        const userId = req.params.id;
        const user = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
        if (!user) return res.status(404).json({ success: false, message: 'User not found' });
        
        const perms = await db.all('SELECT module_name, has_permission FROM user_permissions WHERE user_id = ?', [userId]);
        const lab = await db.get('SELECT * FROM user_laboratory WHERE user_id = ?', [userId]);
        
        res.json({ success: true, user, permissions: perms, laboratory: lab });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// Admin - Update User
app.put('/api/admin/users/:id', async (req, res) => {
    try {
        const userId = req.params.id;
        const p = req.body;
        
        await db.run('BEGIN TRANSACTION');

        await db.run(`
            UPDATE users SET 
                billing_summary = ?, authentication = ?, user_level = ?, user_loc = ?, 
                user_type = ?, department_id = ?, start_date = ?, end_date = ?
            WHERE id = ?
        `, [
            p.billing_summary, p.authentication, p.user_level, p.user_loc, 
            p.user_type, p.department_id || null, p.start_date, p.end_date, userId
        ]);

        // Update permissions
        if (p.permissions && Array.isArray(p.permissions)) {
            // Simplest way is delete and re-insert for permissions
            await db.run('DELETE FROM user_permissions WHERE user_id = ?', [userId]);
            for (const perm of p.permissions) {
                await db.run(`
                    INSERT INTO user_permissions (user_id, module_name, has_permission)
                    VALUES (?, ?, ?)
                `, [userId, perm.module_name, perm.has_permission ? 1 : 0]);
            }
        }

        // Update lab settings
        await db.run('DELETE FROM user_laboratory WHERE user_id = ?', [userId]);
        await db.run(`
            INSERT INTO user_laboratory (user_id, lab_print, lab_save, lab_edit, lab_type, lab_designation)
            VALUES (?, ?, ?, ?, ?, ?)
        `, [
            userId, p.lab_print ? 1 : 0, p.lab_save ? 1 : 0, p.lab_edit ? 1 : 0, 
            p.lab_type, p.lab_designation
        ]);

        await db.run('COMMIT');
        res.json({ success: true, message: 'User details updated successfully.' });

    } catch (err) {
        await db.run('ROLLBACK').catch(()=>{});
        console.error(err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// Admin - Reset Password
app.post('/api/admin/users/:id/reset-password', async (req, res) => {
    try {
        const userId = req.params.id;
        const { password } = req.body;
        
        if (!password) return res.status(400).json({ success: false, message: 'Password is required' });
        
        const password_hash = crypto.createHash('sha256').update(password).digest('hex');
        
        await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [password_hash, userId]);
        res.json({ success: true, message: 'Password reset successfully.' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// Start Server
app.listen(PORT, () => {
    console.log(`\n=================================================`);
    console.log(`🚀 HIMS Server is running on http://localhost:${PORT}`);
    console.log(`=================================================\n`);
});
