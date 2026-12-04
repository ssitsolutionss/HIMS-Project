const express = require('express');
const fs = require('fs');
const crypto = require('crypto');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');

// ===============================================================
// HIMS GLOBAL CONFIGURATION
// ===============================================================
const DEVELOPMENT_MODE = false;
// ===============================================================

// --- DB MUTEX FOR CONCURRENCY ---
const dbTransactionMutex = {
    locked: false,
    queue: [],
    acquire: function() {
        return new Promise(resolve => {
            if (!this.locked) {
                this.locked = true;
                resolve();
            } else {
                this.queue.push(resolve);
            }
        });
    },
    release: function() {
        if (this.queue.length > 0) {
            const next = this.queue.shift();
            next();
        } else {
            this.locked = false;
        }
    }
};

async function beginTx() {
    await dbTransactionMutex.acquire();
    try { await db.run('BEGIN TRANSACTION'); } catch(e) { /* ignore if already in tx */ }
}
async function commitTx() {
    try { await db.run('COMMIT'); } catch(e) {}
    dbTransactionMutex.release();
}
async function rollbackTx() {
    try { await db.run('ROLLBACK'); } catch(e) {}
    dbTransactionMutex.release();
}
// ---------------------------------

const xlsx = require('xlsx');
const { initDB } = require('./database/database');
const { createOpdSimulationEngine } = require('./services/opd_sim_engine');
const { initOpdSimulationRoutes } = require('./routes/opd_sim_routes');

let db;
const opdSimEngine = createOpdSimulationEngine({
    getDb: () => db,
    beginTx,
    commitTx,
    rollbackTx,
    getNextUhidNumber: () => getNextUhidNumber(),
    getNextOpdNumber: (d) => getNextOpdNumber(d)
});

initDB().then(database => {
    db = database;
    opdSimEngine.startWorker();
}).catch(err => {
    console.error("Failed to initialize DB:", err);
});

const app = express();
const PORT = process.env.PORT || 8080;

// Middleware
app.use(cors());
app.use(bodyParser.json({ limit: '10mb' }));
app.use(bodyParser.urlencoded({ limit: '10mb', extended: true }));

// DEV MODE OVERRIDE MIDDLEWARE (CENTRAL)
app.use((req, res, next) => {
    res.cookie('DEV_MODE', 'false');
    next();
});

// Auth & Authorization Middleware
const {
    createAuthMiddleware,
    requirePermission,
    requireAdmin,
    requireRole,
    createPageGateMiddleware,
    resolveUserAndPermissions,
    MODULES_LIST
} = require('./middleware/auth_middleware');

// ===============================================================
// MODULE & LEGACY ASSET RESOLUTION MIDDLEWARE
// Transparently maps legacy flat URLs, module-relative URLs, and assets
// to their reorganized module locations without breaking any client references.
// ===============================================================
const LEGACY_PATH_MAP = {
    // Top-Level Pages
    '/': '/Dashboard/dashboard.html',
    '/dashboard.html': '/Dashboard/dashboard.html',
    '/dashboard': '/Dashboard/dashboard.html',
    '/login.html': '/Shared/login.html',
    '/login': '/Shared/login.html',
    '/opd.html': '/OPD/opd.html',
    '/opd': '/OPD/opd.html',
    '/edit_opd.html': '/OPD/edit_opd.html',
    '/edit_opd': '/OPD/edit_opd.html',
    '/ipd.html': '/IPD/ipd.html',
    '/ipd': '/IPD/ipd.html',
    '/current-admissions.html': '/IPD/current-admissions.html',
    '/current-admissions': '/IPD/current-admissions.html',
    '/discharge_summary.html': '/Doctor/discharge_summary.html',
    '/discharge_summary': '/Doctor/discharge_summary.html',
    '/doctor/discharge_summary.html': '/Doctor/discharge_summary.html',
    '/doctor/discharge_summary': '/Doctor/discharge_summary.html',
    '/ipd/discharge_summary.html': '/Doctor/discharge_summary.html',
    '/ipd/discharge_summary': '/Doctor/discharge_summary.html',
    '/billing.html': '/Billing/billing.html',
    '/billing': '/Billing/billing.html',
    '/emr.html': '/EMR/emr.html',
    '/emr': '/EMR/emr.html',
    '/nursing.html': '/Nursing/nursing.html',
    '/nursing': '/Nursing/nursing.html',
    '/doctor.html': '/Doctor/doctor.html',
    '/doctor': '/Doctor/doctor.html',
    '/ot.html': '/OT/ot.html',
    '/ot': '/OT/ot.html',
    '/pharmacy.html': '/Pharmacy/pharmacy.html',
    '/pharmacy': '/Pharmacy/pharmacy.html',
    '/prescriptions.html': '/Pharmacy/prescriptions.html',
    '/prescriptions': '/Pharmacy/prescriptions.html',
    '/lis.html': '/LIS/lis.html',
    '/lis': '/LIS/lis.html',
    '/ris.html': '/RIS/ris.html',
    '/ris': '/RIS/ris.html',
    '/admin.html': '/Admin/admin.html',
    '/admin': '/Admin/admin.html',
    '/mail_helpdesk.html': '/MailHelpdesk/mail_helpdesk.html',
    '/mail_helpdesk': '/MailHelpdesk/mail_helpdesk.html',

    // Shared CSS & JS
    '/css/global.css': '/Shared/css/global.css',
    '/js/global_date.js': '/Shared/js/global_date.js',
    '/js/hims_window_manager.js': '/Shared/js/hims_window_manager.js',
    '/js/hims_state_manager.js': '/Shared/js/hims_state_manager.js',
    '/js/unit_mapping.js': '/Shared/js/unit_mapping.js',

    // Module scripts (legacy flat /js/... paths)
    '/js/opd.js': '/OPD/opd.js',
    '/js/opd_sim.js': '/OPD/opd_sim.js',
    '/js/edit_opd.js': '/OPD/edit_opd.js',
    '/js/billing.js': '/Billing/billing.js',
    '/js/ipd.js': '/IPD/ipd.js',
    '/js/doctor.js': '/Doctor/doctor.js',
    '/js/nursing.js': '/Nursing/nursing.js',
    '/js/pharmacy.js': '/Pharmacy/pharmacy.js',
    '/js/emr_clinical_summary.js': '/EMR/emr_clinical_summary.js',
    '/js/emr_new.js': '/EMR/emr_new.js',
    '/js/ot.js': '/OT/ot.js',
    '/js/delivery.js': '/OT/delivery.js',
    '/js/reports.js': '/OT/reports.js',
    '/js/lis.js': '/LIS/lis.js',
    '/js/ris.js': '/RIS/ris.js',
    '/js/admin.js': '/Admin/admin.js',
    '/js/admin_users.js': '/Admin/admin_users.js',
    '/js/admin_update_user.js': '/Admin/admin_update_user.js',
    '/js/mail_helpdesk.js': '/MailHelpdesk/mail_helpdesk.js',

    // Assets & Images
    '/images/desktop-bg.jpg': '/Dashboard/assets/desktop-bg.jpg',
    '/images/dashboard-bg.png': '/Dashboard/assets/dashboard-bg.png',
    '/images/hims_hospital_hero.jpg': '/Dashboard/assets/hims_hospital_hero.jpg',
    '/images/hims_ref_mockup.png': '/Dashboard/assets/hims_ref_mockup.png',
    '/images/hospital_building.jpg': '/Dashboard/assets/hospital_building.jpg',
    '/images/emr-bg.png': '/EMR/assets/emr-bg.png',
    '/images/ot-bg.jpg': '/OT/assets/ot-bg.jpg'
};

// Page Gate Middleware: intercepts .html requests and denies unpermitted direct URL access
app.use(createPageGateMiddleware(() => db));

// URL Fallback & Module Asset Routing Middleware
app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();

    const [cleanPath, queryString] = req.url.split('?');
    const queryPart = queryString ? `?${queryString}` : '';

    // 1. Direct exact map lookup
    const mapped = LEGACY_PATH_MAP[cleanPath.toLowerCase()];
    if (mapped) {
        req.url = mapped + queryPart;
        return next();
    }

    // 2. Relative shared asset requests from within a module directory
    if (cleanPath.endsWith('/css/global.css')) {
        req.url = '/Shared/css/global.css' + queryPart;
        return next();
    }
    if (cleanPath.endsWith('/js/global_date.js') || cleanPath.endsWith('/global_date.js')) {
        req.url = '/Shared/js/global_date.js' + queryPart;
        return next();
    }
    if (cleanPath.endsWith('/js/hims_window_manager.js') || cleanPath.endsWith('/hims_window_manager.js')) {
        req.url = '/Shared/js/hims_window_manager.js' + queryPart;
        return next();
    }
    if (cleanPath.endsWith('/js/hims_state_manager.js') || cleanPath.endsWith('/hims_state_manager.js')) {
        req.url = '/Shared/js/hims_state_manager.js' + queryPart;
        return next();
    }
    if (cleanPath.endsWith('/js/unit_mapping.js') || cleanPath.endsWith('/unit_mapping.js')) {
        req.url = '/Shared/js/unit_mapping.js' + queryPart;
        return next();
    }

    // 3. Module-relative scripts (e.g. /OPD/js/opd.js -> /OPD/opd.js)
    const m = cleanPath.match(/^\/([a-zA-Z0-9_-]+)\/js\/([a-zA-Z0-9_.-]+)$/);
    if (m) {
        const [, modName, fileName] = m;
        const candidate = path.join(__dirname, 'public', modName, fileName);
        if (fs.existsSync(candidate)) {
            req.url = `/${modName}/${fileName}${queryPart}`;
            return next();
        }
    }

    // 4. Module-relative images / assets
    if (cleanPath.includes('/images/')) {
        const imgName = path.basename(cleanPath);
        for (const dir of ['Dashboard', 'EMR', 'OT', 'Shared']) {
            const candidate = path.join(__dirname, 'public', dir, 'assets', imgName);
            if (fs.existsSync(candidate)) {
                req.url = `/${dir}/assets/${imgName}${queryPart}`;
                return next();
            }
        }
    }

    next();
});

app.use(express.static(path.join(__dirname, 'public')));

// Dummy user permission mapping by user ID.
const users = {
    USER: {
        username: 'user',
        name: 'USER',
        role: 'doctor',
        permissions: ['opd', 'ipd', 'emr', 'billing', 'pharmacy', 'nursing', 'doctor']
    },
    ADMIN: {
        username: 'admin',
        name: 'ADMIN',
        role: 'admin',
        permissions: ['opd', 'ipd', 'emr', 'billing', 'pharmacy', 'reports', 'nursing', 'doctor']
    }
};

// Initialize Pharmacy Module API Routes
const { initPharmacyRoutes } = require('./routes/pharmacy_routes');
initPharmacyRoutes(app, () => db);

const { initPharmacyOrdersRoutes } = require('./routes/pharmacy_orders_routes');
initPharmacyOrdersRoutes(app, () => db);

// Initialize Nursing & Doctor Module API Routes
const { initNursingRoutes } = require('./routes/nursing_routes');
initNursingRoutes(app, () => db);

const { initDoctorRoutes } = require('./routes/doctor_routes');
initDoctorRoutes(app, () => db);

// Initialize Billing Module API Routes (Investigation Bills & Doctor Orders)
const { initBillingRoutes } = require('./routes/billing_routes');
initBillingRoutes(app, () => db);

// Initialize Mail & Helpdesk Module API Routes
const { initMailHelpdeskRoutes } = require('./routes/mail_helpdesk_routes');
initMailHelpdeskRoutes(app, () => db);

// Initialize OPD Complete Simulation Engine API Routes
initOpdSimulationRoutes(app, { getDb: () => db, engine: opdSimEngine });

// Auth Middleware & Role Guards for IPD Discharge
const authenticateSession = createAuthMiddleware(() => db);
const allowStaffOrDoctor = requireRole(['Doctor', 'doctor', 'Physician', 'Consultant', 'Administrator', 'admin', 'Receptionist', 'reception', 'Staff', 'staff', 'Nurse', 'nurse']);
const allowDischargeAdmin = requireRole(['Administrator', 'admin', 'Receptionist', 'reception', 'Staff', 'staff']);

// Sequence Helper for Unique Discharge Numbers (DISYY-XXXXX)
async function getNextDischargeNumber() {
    const yr = String(new Date().getFullYear()).slice(-2);
    const seqKey = `DISCHARGE_${yr}`;
    let seqVal = 1;
    try {
        const res = await db.get(`
            INSERT INTO pharmacy_sequences (sequence_key, current_value)
            VALUES (?, 1)
            ON CONFLICT(sequence_key) DO UPDATE SET current_value = current_value + 1
            RETURNING current_value
        `, [seqKey]);
        if (res && res.current_value) seqVal = res.current_value;
    } catch (e) {
        const row = await db.get('SELECT current_value FROM pharmacy_sequences WHERE sequence_key = ?', [seqKey]);
        seqVal = row ? row.current_value + 1 : 1;
        await db.run(`
            INSERT INTO pharmacy_sequences (sequence_key, current_value)
            VALUES (?, ?)
            ON CONFLICT(sequence_key) DO UPDATE SET current_value = ?
        `, [seqKey, seqVal, seqVal]);
    }

    let candidate = `DIS${yr}-${String(seqVal).padStart(5, '0')}`;
    let existing = await db.get('SELECT id FROM ipd_discharges WHERE discharge_no = ?', [candidate]);
    while (existing) {
        seqVal++;
        candidate = `DIS${yr}-${String(seqVal).padStart(5, '0')}`;
        existing = await db.get('SELECT id FROM ipd_discharges WHERE discharge_no = ?', [candidate]);
    }
    await db.run(`UPDATE pharmacy_sequences SET current_value = ? WHERE sequence_key = ?`, [seqVal, seqKey]);
    return candidate;
}

// Routes

app.get('/api/env', (req, res) => {
    res.json({ success: true, DEVELOPMENT_MODE: DEVELOPMENT_MODE });
});

// --- OT MODULE APIS ---
const { initOtRoutes } = require('./routes/ot_routes');
initOtRoutes(app, { getDb: () => db, beginTx, commitTx, rollbackTx });
// --- END OT MODULE APIS ---

// Root dashboard route with authentication check
app.get('/', async (req, res) => {
    try {
        const user = db ? await resolveUserAndPermissions(db, req) : null;
        if (!user) {
            return res.redirect('/login.html');
        }
        res.sendFile(path.join(__dirname, 'public', 'Dashboard', 'dashboard.html'));
    } catch (e) {
        res.redirect('/login.html');
    }
});

// Authoritative Login API
app.post('/api/login', async (req, res) => {
    try {
        const { username, password } = req.body;
        const loginUser = username ? String(username).trim() : '';
        if (!loginUser) {
            return res.status(400).json({ success: false, message: 'Username is required' });
        }

        const dbUser = await db.get(
            `SELECT id, username, password_hash, authentication, user_level, user_type, department_id 
             FROM users WHERE LOWER(username) = LOWER(?)`,
            [loginUser]
        );

        if (!dbUser) {
            return res.status(401).json({ success: false, message: 'Invalid username or password' });
        }

        // Verify password hash if set
        if (dbUser.password_hash && password) {
            const hash = crypto.createHash('sha256').update(password).digest('hex');
            if (hash !== dbUser.password_hash && password !== dbUser.password_hash) {
                return res.status(401).json({ success: false, message: 'Invalid username or password' });
            }
        }

        // Authoritatively query permissions for user
        const permRows = await db.all(
            `SELECT module_name, has_permission FROM user_permissions WHERE user_id = ?`,
            [dbUser.id]
        );

        // Explicit default-deny: initialize all 26 modules to false
        const permissions = {};
        for (const m of MODULES_LIST) {
            permissions[m] = false;
        }
        for (const r of permRows) {
            permissions[r.module_name] = Boolean(r.has_permission === 1);
        }

        // Child Mail & Helpdesk permissions
        const mhRow = await db.get(`SELECT * FROM user_mail_helpdesk_permissions WHERE user_id = ?`, [dbUser.id]);
        const parentHasMh = Boolean(permissions['Mail & Helpdesk']);
        const canMail = Boolean(parentHasMh && mhRow && mhRow.can_mail);
        const canIt = Boolean(parentHasMh && mhRow && mhRow.can_it);
        const canMaint = Boolean(parentHasMh && mhRow && mhRow.can_maintenance);
        const canItMy = Boolean(canIt && mhRow && (mhRow.can_it_my !== undefined && mhRow.can_it_my !== null ? mhRow.can_it_my : 1));
        const canMaintMy = Boolean(canMaint && mhRow && (mhRow.can_maint_my !== undefined && mhRow.can_maint_my !== null ? mhRow.can_maint_my : 1));

        const role = dbUser.authentication || 'User';
        const normRole = role.toLowerCase();
        const isAdmin = normRole.includes('admin') || normRole.includes('management');

        const mailHelpdesk = {
            parentGranted: parentHasMh,
            canMail: canMail,
            canIt: canIt,
            canItMy: canItMy,
            canMaintenance: canMaint,
            canMaintMy: canMaintMy,
            canSupportIt: Boolean(canIt && mhRow && mhRow.can_support_it),
            canSupportMaint: Boolean(canMaint && mhRow && mhRow.can_support_maint),
            isItManager: Boolean(canIt && mhRow && mhRow.is_it_manager),
            isMaintManager: Boolean(canMaint && mhRow && mhRow.is_maint_manager),
            isHelpdeskAdmin: Boolean(parentHasMh && ((mhRow && mhRow.is_helpdesk_admin) || isAdmin))
        };

        // Create authoritative session record
        const sessionId = crypto.randomUUID();
        const now = new Date();
        const loginDate = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
        const loginTime = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
        const machineName = req.ip || 'Unknown';

        await db.run(
            `INSERT INTO user_login_sessions (user_id, username, authentication, login_date, login_time, machine_name, session_id) 
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [dbUser.id, dbUser.username, role, loginDate, loginTime, machineName, sessionId]
        );

        // Set authoritative cookies
        res.cookie('hims_session', sessionId, { path: '/', httpOnly: false, maxAge: 24 * 60 * 60 * 1000 });
        res.cookie('hims_username', dbUser.username, { path: '/', httpOnly: false, maxAge: 24 * 60 * 60 * 1000 });

        const user = {
            id: dbUser.id,
            userId: dbUser.id,
            username: dbUser.username,
            name: dbUser.username.toUpperCase(),
            role: role,
            isAdmin: isAdmin,
            permissions: permissions,
            mailHelpdesk: mailHelpdesk,
            session_id: sessionId
        };

        res.json({ success: true, redirect: '/dashboard.html', user });
    } catch (e) {
        console.error("Login Error:", e);
        res.status(500).json({ success: false, message: 'Authentication error' });
    }
});

// Logout API
app.post('/api/logout', async (req, res) => {
    const { session_id } = req.body;
    const cookieSession = req.headers.cookie ? req.headers.cookie.split(';').map(c => c.trim().split('=')).find(([k]) => k === 'hims_session')?.[1] : null;
    const headerSession = req.headers['x-session-id'] || (req.headers['authorization']?.startsWith('Bearer ') ? req.headers['authorization'].substring(7).trim() : null);
    const effSessionId = session_id || cookieSession || headerSession;
    if (effSessionId) {
        try {
            let now = new Date();
            let logoutDate = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
            let logoutTime = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
            await db.run(`UPDATE user_login_sessions SET logout_date = ?, logout_time = ? WHERE session_id = ?`,
                [logoutDate, logoutTime, effSessionId]);
        } catch(e) {
            console.error("Error updating logout session", e);
        }
    }
    res.clearCookie('hims_session');
    res.clearCookie('hims_username');
    res.json({ success: true });
});

// User Authoritative Permissions API Endpoint
app.get('/api/user/permissions', async (req, res) => {
    try {
        const user = await resolveUserAndPermissions(db, req);
        if (!user) {
            return res.status(401).json({ success: false, message: "Unauthenticated" });
        }
        res.json({
            success: true,
            user: {
                id: user.id,
                username: user.username,
                role: user.role,
                isAdmin: user.isAdmin,
                permissions: user.permissions,
                mailHelpdesk: user.mailHelpdesk
            }
        });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// User Change Password API Endpoint (Authenticated Self-Service)
app.post('/api/user/change-password', async (req, res) => {
    try {
        const user = await resolveUserAndPermissions(db, req);
        if (!user || !user.id) {
            return res.status(401).json({ success: false, message: "Authentication required. Please log in." });
        }

        const { currentPassword, newPassword, confirmPassword } = req.body;

        if (!currentPassword || !newPassword || !confirmPassword) {
            return res.status(400).json({ success: false, message: "All password fields are required." });
        }

        if (newPassword !== confirmPassword) {
            return res.status(400).json({ success: false, message: "New password and confirm password do not match." });
        }

        if (newPassword.length < 4) {
            return res.status(400).json({ success: false, message: "New password must be at least 4 characters long." });
        }

        if (currentPassword === newPassword) {
            return res.status(400).json({ success: false, message: "New password cannot be the same as current password." });
        }

        const dbUser = await db.get("SELECT id, username, password_hash FROM users WHERE id = ?", [user.id]);
        if (!dbUser) {
            return res.status(404).json({ success: false, message: "User account not found." });
        }

        if (dbUser.password_hash) {
            const currentHash = crypto.createHash('sha256').update(currentPassword).digest('hex');
            const isMatch = (currentHash.toLowerCase() === dbUser.password_hash.toLowerCase()) || (currentPassword === dbUser.password_hash);
            if (!isMatch) {
                return res.status(400).json({ success: false, message: "Incorrect current password." });
            }
        }

        // Store new password strictly as SHA-256 hash
        const newPasswordHash = crypto.createHash('sha256').update(newPassword).digest('hex');
        await db.run("UPDATE users SET password_hash = ? WHERE id = ?", [newPasswordHash, user.id]);

        res.json({ success: true, message: "Password changed successfully." });
    } catch (e) {
        console.error("Change Password Error:", e);
        res.status(500).json({ success: false, message: "Internal server error while changing password." });
    }
});

// ===============================================================
// ADMIN MANAGEMENT SYSTEM AUTHORIZATION GUARDS
// ===============================================================
app.use('/api/admin', requireAdmin(() => db));
app.use('/api/admin', (req, res, next) => {
    if (['POST'].includes(req.method) && req.user && !req.user.permissions['Save']) {
        return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Save' permission in Admin." });
    }
    if (['PUT', 'PATCH'].includes(req.method) && req.user && !req.user.permissions['Edit']) {
        return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Edit' permission in Admin." });
    }
    next();
});

// Admin Login Information API
app.get('/api/admin/login-info', async (req, res) => {
    try {
        const { from_date, to_date } = req.query;
        let query = `SELECT username, authentication, login_date, login_time, logout_date, logout_time, machine_name FROM user_login_sessions WHERE 1=1`;
        let params = [];
        
        if (from_date) {
            query += ` AND login_date >= ?`;
            params.push(from_date);
        }
        if (to_date) {
            query += ` AND login_date <= ?`;
            params.push(to_date);
        }
        
        query += ` ORDER BY login_date DESC, login_time DESC`;
        
        let records = await db.all(query, params);
        
        // Format dates to DD/MM/YYYY for the frontend
        records = records.map(r => {
            const formatDDMMYYYY = (yyyyMMdd) => {
                if (!yyyyMMdd) return '--';
                const parts = yyyMMdd.split('-');
                if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
                return yyyMMdd;
            };
            return {
                ...r,
                login_date_fmt: formatDDMMYYYY(r.login_date),
                logout_date_fmt: formatDDMMYYYY(r.logout_date),
                logout_time_fmt: r.logout_time || '--'
            };
        });

        res.json({ success: true, data: records });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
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

// Get units for a specific department (derived from past opd visits)
app.get('/api/departments/:id/units', async (req, res) => {
    try {
        const deptId = req.params.id;
        const rows = await db.all('SELECT DISTINCT unit FROM opd_visits WHERE department_id = ? AND unit IS NOT NULL AND unit != ""', [deptId]);
        let units = rows.map(r => r.unit);
        if (units.length === 0) {
            units = ['Unit-1', 'Unit-2']; // Fallback for new departments
        }
        res.json({ success: true, data: units });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ===============================================================
// OPD MODULE AUTHORIZATION GUARDS
// ===============================================================
const opdRoutes = [
    '/api/register_visit',
    '/api/register_patient_only',
    '/api/search_visits',
    '/api/bulk/eligible_revisits',
    '/api/bulk_entry_summary',
    '/api/statistics_report',
    '/api/patient_detail_report',
    '/api/department_wise_report',
    '/api/unit_wise_report',
    '/api/reports/opd',
    '/api/daily_summary',
    '/api/death_registration',
    '/api/edit_patient',
    '/api/next_uhid'
];
app.use(opdRoutes, requirePermission(() => db, 'OPD'));
app.use(['/api/register_visit', '/api/register_patient_only', '/api/death_registration'], (req, res, next) => {
    if (['POST'].includes(req.method) && req.user && !req.user.permissions['Save']) {
        return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Save' permission for OPD registrations." });
    }
    next();
});
app.use(['/api/edit_patient'], (req, res, next) => {
    if (['PUT', 'PATCH', 'POST'].includes(req.method) && req.user && !req.user.permissions['Edit']) {
        return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Edit' permission for OPD patient updates." });
    }
    next();
});

// Get eligible revisit patients for bulk entry
app.get('/api/bulk/eligible_revisits', async (req, res) => {
    try {
        const { department_id, unit, from_date, to_date, gender, limit } = req.query;
        if (!department_id || !unit || !from_date || !to_date || !gender || !limit) {
            return res.json({ success: false, message: 'Missing parameters' });
        }
        
        const dept = await db.get("SELECT name FROM departments WHERE id = ?", [department_id]);
        const isPediatrics = (dept && (dept.name.toLowerCase().includes('paediatric') || dept.name.toLowerCase().includes('pediatric'))) || String(department_id) === '3';

        let query = `
            SELECT p.*
            FROM patients p
            WHERE p.gender = ? 
              AND p.uhid IN (
                  SELECT DISTINCT v.uhid 
                  FROM opd_visits v 
                  WHERE v.department_id = ? 
                    AND v.unit = ? 
                    AND v.visit_date >= date(?) 
                    AND v.visit_date <= date(?)
              )
        `;
        let params = [gender, department_id, unit, from_date, to_date];

        if (isPediatrics) {
            query += ` AND (p.age_unit != 'Years' OR CAST(p.age AS INTEGER) < 18)`;
        }

        query += ` LIMIT ?`;
        params.push(limit);

        const patients = await db.all(query, params);
        res.json({ success: true, data: patients });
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
            query += ` AND v.visit_date >= date(?)`;
            params.push(from_date);
        }
        if (to_date) {
            query += ` AND v.visit_date <= date(?)`;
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


// API for OPD Bulk Entry Automation Right Panel
app.get('/api/bulk_entry_summary', async (req, res) => {
    try {
        let { from_date, to_date } = req.query;
        if (!from_date) from_date = new Date().toISOString().split('T')[0];
        if (!to_date) to_date = new Date().toISOString().split('T')[0];
        
        let query = `
            SELECT 
                d.name as department_name,
                v.unit,
                SUM(CASE WHEN (UPPER(COALESCE(v.visit_type, '')) = 'NEW' OR (v.visit_type IS NULL AND p.patient_type = 'New')) AND p.gender = 'Male' THEN 1 ELSE 0 END) as new_male,
                SUM(CASE WHEN (UPPER(COALESCE(v.visit_type, '')) = 'NEW' OR (v.visit_type IS NULL AND p.patient_type = 'New')) AND p.gender = 'Female' THEN 1 ELSE 0 END) as new_female,
                SUM(CASE WHEN (UPPER(COALESCE(v.visit_type, '')) = 'REVISIT' OR (v.visit_type IS NULL AND p.patient_type != 'New')) AND p.gender = 'Male' THEN 1 ELSE 0 END) as revisit_male,
                SUM(CASE WHEN (UPPER(COALESCE(v.visit_type, '')) = 'REVISIT' OR (v.visit_type IS NULL AND p.patient_type != 'New')) AND p.gender = 'Female' THEN 1 ELSE 0 END) as revisit_female,
                COUNT(v.opd_number) as total
            FROM opd_visits v
            JOIN patients p ON v.uhid = p.uhid
            LEFT JOIN departments d ON v.department_id = d.id
            WHERE v.visit_date >= date(?) AND v.visit_date <= date(?)
            GROUP BY d.name, v.unit
            ORDER BY d.name, v.unit
        `;
        
        const rows = await db.all(query, [from_date, to_date]);
        res.json({ success: true, data: rows });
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
              LEFT JOIN opd_visits v ON d.id = v.department_id AND v.visit_date >= date(?) AND v.visit_date <= date(?)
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
            LEFT JOIN opd_visits v ON d.id = v.department_id AND v.visit_date >= date(?) AND v.visit_date <= date(?)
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
                p.phone as mobile_no,
                d.name as department_name
            FROM opd_visits v
            JOIN patients p ON v.uhid = p.uhid
            LEFT JOIN departments d ON v.department_id = d.id
            WHERE v.visit_date >= date(?) AND v.visit_date <= date(?)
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
                v.visit_date as visit_date,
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
            WHERE v.visit_date >= date(?) AND v.visit_date <= date(?)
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

// Unit Wise Report
app.get('/api/unit_wise_report', async (req, res) => {
    try {
        let { from_date, to_date, department_id, unit } = req.query;
        if (!from_date) from_date = new Date().toISOString().split('T')[0];
        if (!to_date) to_date = new Date().toISOString().split('T')[0];
        
        let query = `
            SELECT 
                v.visit_date as visit_date,
                v.visit_time as time,
                p.uhid as cr_no, 
                p.name_title, 
                p.patient_name, 
                p.age, 
                p.age_unit, 
                p.gender as sex, 
                p.guardian_relation, 
                p.guardian_name, 
                d.name as department_name,
                v.unit,
                CASE 
                    WHEN d.name IS NOT NULL AND v.unit IS NOT NULL AND v.unit != ''
                    THEN d.name || ' / ' || v.unit
                    WHEN d.name IS NOT NULL THEN d.name
                    ELSE COALESCE(v.unit, '')
                END as department_unit,
                CASE 
                    WHEN f.first_visit = date(v.visit_date) THEN 'New'
                    ELSE 'Old'
                END as type,
                u.username as consultant_name
            FROM opd_visits v
            JOIN patients p ON v.uhid = p.uhid
            LEFT JOIN departments d ON v.department_id = d.id
            LEFT JOIN users u ON v.doctor_id = u.id
            JOIN (
                SELECT uhid, MIN(date(visit_date)) as first_visit
                FROM opd_visits
                GROUP BY uhid
            ) f ON f.uhid = v.uhid
            WHERE v.visit_date >= date(?) AND v.visit_date <= date(?)
        `;
        let params = [from_date, to_date];

        if (department_id && department_id !== 'all') {
            query += ` AND v.department_id = ?`;
            params.push(department_id);
        }

        if (unit && unit !== 'all') {
            query += ` AND v.unit = ?`;
            params.push(unit);
        }

        query += ` ORDER BY v.visit_date ASC, v.created_at ASC`;
        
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
                v.visit_date as visit_date,
                p.uhid as cr_no, 
                p.patient_name, 
                p.age, 
                p.gender as sex, 
                p.guardian_relation, 
                p.guardian_name, 
                p.address, 
                d.name as department_name, 
                p.patient_type as type
            FROM opd_visits v
            JOIN patients p ON v.uhid = p.uhid
            LEFT JOIN departments d ON v.department_id = d.id
            WHERE v.visit_date >= date(?) AND v.visit_date <= date(?)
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
                v.visit_date as visit_date,
                p.uhid as cr_no, 
                p.patient_name, 
                p.age, 
                p.gender as sex, 
                p.guardian_relation, 
                p.guardian_name, 
                p.address, 
                d.name as department_name, 
                v.unit as unit,
                p.patient_type as type
            FROM opd_visits v
            JOIN patients p ON v.uhid = p.uhid
            LEFT JOIN departments d ON v.department_id = d.id
            WHERE v.visit_date >= date(?) AND v.visit_date <= date(?)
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
                v.visit_date as visit_date,
                p.uhid as cr_no, 
                p.patient_name, 
                p.age, 
                p.gender as sex, 
                p.guardian_relation, 
                p.guardian_name, 
                p.address, 
                p.city,
                p.area_village,
                d.name as department_name, 
                v.unit as unit,
                p.patient_type as type,
                p.phone as mobile_no
            FROM opd_visits v
            JOIN patients p ON v.uhid = p.uhid
            LEFT JOIN departments d ON v.department_id = d.id
            WHERE v.visit_date >= date(?) AND v.visit_date <= date(?)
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
                v.visit_date as visit_date,
                v.visit_time as visit_time,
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
            WHERE v.visit_date >= date(?) AND v.visit_date <= date(?)
        `;
        let params = [from_date, to_date];

        if (department_id && department_id !== 'all') {
            query += ` AND v.department_id = ?`;
            params.push(department_id);
        }

        query += ` ORDER BY v.created_at ASC, v.visit_time ASC`;
        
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
                p.guardian_relation, 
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
        await beginTx();
        const countRes = await db.get('SELECT COUNT(*) as count FROM patients');
        const uhid = (countRes.count + 1).toString().padStart(6, '0');
        await commitTx();
        res.json({ success: true, next_uhid: uhid });
    } catch (e) {
        await rollbackTx();
        res.status(500).json({ success: false, error: e.message });
    }
});

// Unified Patient Registration & Visit Generation
app.post('/api/register_visit', async (req, res) => {
    try {
        const p = req.body;

        // Pediatrics Age Restriction: ONLY patients below 18 years of age are allowed
        let dept = null;
        if (p.department_id) {
            dept = await db.get('SELECT id, name FROM departments WHERE id = ?', [p.department_id]);
        }
        const deptName = (dept ? dept.name : (p.department_name || '')).toLowerCase();
        const isPediatrics = deptName.includes('paediatric') || deptName.includes('pediatric') || String(p.department_id) === '3';
        
        let ageNum = 0;
        let ageUnit = 'years';
        let patientGender = (p.gender || '').trim();
        if (p.uhid && p.uhid.trim() !== '') {
            const pt = await db.get('SELECT gender, age, age_unit FROM patients WHERE uhid = ?', [p.uhid.trim()]);
            if (pt) {
                ageNum = parseInt(pt.age) || 0;
                ageUnit = (pt.age_unit || 'Years').toLowerCase();
                if (!patientGender) patientGender = (pt.gender || '').trim();
            } else {
                ageNum = parseInt(p.age) || 0;
                ageUnit = (p.age_unit || 'Years').toLowerCase();
            }
        } else {
            ageNum = parseInt(p.age) || 0;
            ageUnit = (p.age_unit || 'Years').toLowerCase();
        }

        if (isPediatrics && ageUnit === 'years' && ageNum >= 18) {
            return res.status(400).json({
                success: false,
                message: "Pediatrics patients must be below 18 years of age."
            });
        }

        // Obstetrics & Gynaecology Gender Restriction: ONLY Female patients are allowed
        const isObGyn = deptName.includes('obstetric') || deptName.includes('gynaecolog') || deptName.includes('gynecolog') || String(p.department_id) === '4';
        if (isObGyn) {
            const g = patientGender.toLowerCase();
            if (g !== 'female' && g !== 'f') {
                return res.status(400).json({
                    success: false,
                    message: "Obstetrics & Gynaecology is available only for Female patients."
                });
            }
        }
        
        let uhid = p.uhid;
        let isNewPatient = false;

        await beginTx();

        let existingPatient = null;
        if (uhid && uhid.trim() !== '') {
            existingPatient = await db.get('SELECT uhid FROM patients WHERE uhid = ?', [uhid.trim()]);
        }

        // If patient does not exist in DB, treat as New Registration
        if (!existingPatient) {
            isNewPatient = true;
            
            if (!uhid || uhid.trim() === '') {
                uhid = await getNextUhidNumber();
            }

            await db.run(`
                INSERT INTO patients (
                    uhid, patient_category, patient_type, panel, source, name_title, patient_name,
                    gender, guardian_relation, guardian_name, city, area_village, address, state,
                    age, age_unit, phone, sms_alert, id_proof_type, id_proof_no, abha_no,
                    source_excel_sno, import_batch_id
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            `, [
                uhid, p.patient_category, p.patient_type, p.panel, p.source, p.name_title, p.patient_name,
                p.gender, p.guardian_relation, p.guardian_name, p.city, p.area_village, p.address, p.state,
                p.age, p.age_unit, p.phone, p.sms_alert === 'on' ? 1 : 0, p.id_proof_type, p.id_proof_no, p.abha_no,
                p.source_excel_sno || null, p.import_batch_id || null
            ]);
        }

        // Generate OPD Number (DDMMYY + Daily Serial)
        const opdNumber = await getNextOpdNumber();

        // Get token number
        const tokenRes = await db.get('SELECT MAX(token_number) as max_token FROM opd_tokens WHERE date(created_at) = date("now") AND department_id = ? AND doctor_id = ?', [p.department_id, p.doctor_id]);
        const tokenNumber = (tokenRes.max_token || 0) + 1;

        await db.run(`
            INSERT INTO opd_visits (
                opd_number, uhid, is_mlc, department_id, unit, doctor_id, specialties,
                registration_fee, payment_mode, visit_date, visit_time,
                diagnosis, investigation, source_excel_sno, import_batch_id, source_type, visit_type
            ) VALUES (?,?,?,?,?,?,?,?,?,date('now','localtime'),time('now','localtime'),?,?,?,?,?,?)
        `, [
            opdNumber, uhid, p.is_mlc === 'on' ? 1 : 0, p.department_id, p.unit, p.doctor_id, p.specialties,
            p.registration_fee, p.payment_mode,
            p.diagnosis || '', p.investigation || '', p.source_excel_sno || null, p.import_batch_id || null,
            p.source_type || (p.source_excel_sno ? 'EXCEL_BULK' : 'MANUAL'),
            isNewPatient ? 'NEW' : 'REVISIT'
        ]);

        await db.run(`
            INSERT INTO opd_tokens (
                opd_number, uhid, department_id, doctor_id, token_number
            ) VALUES (?,?,?,?,?)
        `, [
            opdNumber, uhid, p.department_id, p.doctor_id, tokenNumber
        ]);

        // If diagnosis is supplied, also persist to EMR diagnosis for cross-module integration
        if (p.diagnosis) {
            try {
                await db.run(`INSERT INTO emr_icd_diagnosis (uhid, final_diagnosis) VALUES (?, ?)`, [uhid, p.diagnosis]);
            } catch(e) {}
        }

        // If registered from Excel patient pool, mark record as Registered
        if (p.excel_patient_id || p.source_excel_sno) {
            try {
                await db.run(`UPDATE excel_patients SET status = 'Registered', uhid = ? WHERE id = ? OR source_excel_sno = ?`, [uhid, p.excel_patient_id || null, p.source_excel_sno || null]);
            } catch(e) {}
        }

        await commitTx();

        res.json({ success: true, uhid, opd_number: opdNumber, token_number: tokenNumber, message: 'Registration & Visit successful' });
    } catch (err) {
        await rollbackTx();
        res.status(500).json({ success: false, message: err.message });
    }
});

// Register Patient Only (No OPD Visit) — Used by IPD Bulk Entry
// Creates patient record and returns UHID without any OPD side effects
app.post('/api/register_patient_only', async (req, res) => {
    try {
        const p = req.body;
        let uhid = p.uhid;

        // Check if patient already exists
        let existingPatient = null;
        if (uhid && uhid.trim() !== '') {
            existingPatient = await db.get('SELECT uhid FROM patients WHERE uhid = ?', [uhid.trim()]);
        }

        if (!existingPatient) {
            // Generate new UHID
            if (!uhid || uhid.trim() === '') {
                uhid = await getNextUhidNumber();
            }

            await db.run(`
                INSERT INTO patients (
                    uhid, patient_category, patient_type, panel, source, name_title, patient_name,
                    gender, guardian_relation, guardian_name, city, area_village, address, state,
                    age, age_unit, phone, sms_alert
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)
            `, [
                uhid, p.patient_category || 'General', p.patient_type || 'General',
                p.panel || null, p.source || 'General',
                p.name_title || (p.gender === 'Female' ? 'MS.' : 'MR.'),
                p.patient_name, p.gender,
                p.guardian_relation || null, p.guardian_name || null,
                p.city || 'Bhopal', p.area_village || null,
                p.address || null, p.state || 'MADHYA PRADESH',
                p.age, p.age_unit || 'Years',
                p.phone || null
            ]);
        }

        res.json({ success: true, uhid });
    } catch (err) {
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
        await beginTx();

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

        await commitTx();
        res.json({ success: true, message: 'Patient updated successfully' });
    } catch (e) {
        await rollbackTx();
        res.status(500).json({ success: false, error: e.message });
    }
});

// ================= IPD API =====================
// Helper for IPD Number


async function getNextIPDNumber() {
    await db.run("INSERT INTO settings (key, value) VALUES ('ipd_next_number', '1000') ON CONFLICT(key) DO NOTHING");
    const prefixRes = await db.get("SELECT value FROM settings WHERE key = 'ipd_prefix'");
    const prefix = prefixRes ? prefixRes.value : 'IPD-';
    
    
    
    try {
        const numRes = await db.get("SELECT value FROM settings WHERE key = 'ipd_next_number'");
        let n = parseInt(numRes ? numRes.value : '1000');
        const ipd_number = prefix + String(n).padStart(4, '0');
        await db.run("UPDATE settings SET value = ? WHERE key = 'ipd_next_number'", [(n + 1).toString()]);
        
        return ipd_number;
    } catch(e) {
        
        throw e;
    }
}

async function getNextUhidNumber() {
    await db.run("INSERT INTO settings (key, value) VALUES ('uhid_next_number', '1000') ON CONFLICT(key) DO NOTHING");
    
    
    try {
        const numRes = await db.get("SELECT value FROM settings WHERE key = 'uhid_next_number'");
        let n = parseInt(numRes ? numRes.value : '1000');
        
        if (n === 1000) {
            const countRes = await db.get('SELECT COUNT(*) as count FROM patients');
            const maxUhidRes = await db.get('SELECT MAX(CAST(uhid AS INTEGER)) as max_uhid FROM patients');
            n = Math.max(countRes.count || 0, maxUhidRes.max_uhid || 0) + 1;
            n = Math.max(n, 1000);
        }
        
        const uhid = n.toString().padStart(6, '0');
        await db.run("UPDATE settings SET value = ? WHERE key = 'uhid_next_number'", [(n + 1).toString()]);
        
        return uhid;
    } catch(e) {
        
        throw e;
    }
}

async function getNextOpdNumber(dateObj = new Date()) {
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yy = String(d.getFullYear()).slice(-2);
    const prefix = `${dd}${mm}${yy}`;
    const seqKey = `OPD_DAILY_SEQ_${prefix}`;

    try {
        // Ensure sequence key exists; seed from max existing daily serial if any
        const existingSeq = await db.get('SELECT current_value FROM pharmacy_sequences WHERE sequence_key = ?', [seqKey]);
        if (!existingSeq) {
            const maxRow = await db.get(
                `SELECT MAX(CAST(SUBSTR(opd_number, 7) AS INTEGER)) as max_serial
                 FROM opd_visits
                 WHERE opd_number LIKE ? AND LENGTH(opd_number) > 6 AND SUBSTR(opd_number, 7) GLOB '[0-9]*'`,
                [`${prefix}%`]
            );
            const initialVal = (maxRow && maxRow.max_serial) ? parseInt(maxRow.max_serial, 10) : 0;
            await db.run(
                `INSERT OR IGNORE INTO pharmacy_sequences (sequence_key, current_value) VALUES (?, ?)`,
                [seqKey, initialVal]
            );
        }

        let seqVal = 1;
        try {
            const res = await db.get(
                `INSERT INTO pharmacy_sequences (sequence_key, current_value)
                 VALUES (?, 1)
                 ON CONFLICT(sequence_key) DO UPDATE SET current_value = current_value + 1
                 RETURNING current_value`,
                [seqKey]
            );
            if (res && res.current_value) seqVal = res.current_value;
        } catch (err) {
            const row = await db.get('SELECT current_value FROM pharmacy_sequences WHERE sequence_key = ?', [seqKey]);
            seqVal = (row ? row.current_value : 0) + 1;
            await db.run(
                `INSERT INTO pharmacy_sequences (sequence_key, current_value)
                 VALUES (?, ?)
                 ON CONFLICT(sequence_key) DO UPDATE SET current_value = ?`,
                [seqKey, seqVal, seqVal]
            );
        }

        let candidate = `${prefix}${seqVal}`;
        let collision = await db.get('SELECT 1 FROM opd_visits WHERE opd_number = ?', [candidate]);
        while (collision) {
            seqVal++;
            candidate = `${prefix}${seqVal}`;
            collision = await db.get('SELECT 1 FROM opd_visits WHERE opd_number = ?', [candidate]);
        }
        await db.run('UPDATE pharmacy_sequences SET current_value = ? WHERE sequence_key = ?', [seqVal, seqKey]);
        return candidate;
    } catch (e) {
        throw e;
    }
}

// ===============================================================
// IPD MODULE AUTHORIZATION GUARDS
// ===============================================================
app.use('/api/ipd', requirePermission(() => db, 'IPD'));
app.use('/api/ipd', (req, res, next) => {
    if (['POST'].includes(req.method) && req.user && !req.user.permissions['Save']) {
        return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Save' permission for IPD operations." });
    }
    if (['PUT', 'PATCH'].includes(req.method) && req.user && !req.user.permissions['Edit']) {
        return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Edit' permission for IPD operations." });
    }
    next();
});

app.get('/api/ipd/next-id', async (req, res) => {
    try {
        await beginTx();
        const nextId = await getNextIPDNumber();
        await commitTx();
        res.json({ success: true, ipd_number: nextId });
    } catch (e) {
        await rollbackTx();
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/ipd/admit', async (req, res) => {
    try {
        const { uhid, department_id, doctor_id, ward, bed_number, diagnosis, unit, admission_advice_number, advice_number } = req.body;
        const advNo = admission_advice_number || advice_number || null;

        if (!uhid) {
            return res.status(400).json({ success: false, error: "UHID No. is required for admission." });
        }

        await beginTx();

        // 1. Prevent duplicate active IPD admission for the same patient
        const activeAdmission = await db.get(
            `SELECT ipd_number, ward, bed_number, admission_date FROM ipd_admissions WHERE uhid = ? AND status = 'Admitted'`,
            [uhid]
        );
        if (activeAdmission) {
            await rollbackTx();
            return res.status(400).json({
                success: false,
                error: `Patient is already actively admitted under IPD No: ${activeAdmission.ipd_number} (${activeAdmission.ward || 'General'} / Bed ${activeAdmission.bed_number || '--'}). Duplicate active admission is not permitted.`
            });
        }

        // 2. Validate admission advice if provided
        let adviceRecord = null;
        if (advNo) {
            adviceRecord = await db.get(`SELECT * FROM doctor_admission_advices WHERE advice_number = ?`, [advNo]);
            if (!adviceRecord) {
                await rollbackTx();
                return res.status(404).json({
                    success: false,
                    error: `Admission advice '${advNo}' not found.`
                });
            }
            if (adviceRecord.status === 'Admitted') {
                await rollbackTx();
                return res.status(400).json({
                    success: false,
                    error: `Admission advice '${advNo}' has already been processed and admitted under IPD No: ${adviceRecord.admitted_ipd_number}.`
                });
            }
            if (adviceRecord.status === 'Cancelled') {
                await rollbackTx();
                return res.status(400).json({
                    success: false,
                    error: `Admission advice '${advNo}' was cancelled and cannot be admitted.`
                });
            }
        }

        let dept = null;
        if (department_id) {
            dept = await db.get('SELECT id, name FROM departments WHERE id = ?', [department_id]);
        }
        const deptName = (dept ? dept.name : '').toLowerCase();
        const patient = uhid ? await db.get('SELECT gender, age, age_unit FROM patients WHERE uhid = ?', [uhid]) : null;

        // Obstetrics & Gynaecology: Female only
        const isObGyn = deptName.includes('obstetric') || deptName.includes('gynaecolog') || deptName.includes('gynecolog') || String(department_id) === '4';
        if (isObGyn && patient) {
            const g = (patient.gender || '').toLowerCase();
            if (g !== 'female' && g !== 'f') {
                await rollbackTx();
                return res.status(400).json({
                    success: false,
                    error: "Obstetrics & Gynaecology is available only for Female patients."
                });
            }
        }

        // Pediatrics: Age < 18 only
        const isPediatrics = deptName.includes('paediatric') || deptName.includes('pediatric') || String(department_id) === '3';
        if (isPediatrics && patient) {
            const ageNum = parseInt(patient.age) || 0;
            const ageUnit = (patient.age_unit || 'Years').toLowerCase();
            if (ageUnit === 'years' && ageNum >= 18) {
                await rollbackTx();
                return res.status(400).json({
                    success: false,
                    error: "Pediatrics patients must be below 18 years of age."
                });
            }
        }

        const ipd_number = await getNextIPDNumber();
        
        await db.run(`
            INSERT INTO ipd_admissions (ipd_number, uhid, department_id, doctor_id, ward, bed_number, unit, provisional_diagnosis, admission_advice_number, admission_date)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime'))
        `, [ipd_number, uhid, department_id, doctor_id, ward, bed_number, unit || null, diagnosis || null, advNo]);

        if (diagnosis) {
            await db.run(`
                INSERT INTO emr_icd_diagnosis (ipd_number, final_diagnosis)
                VALUES (?, ?)
            `, [ipd_number, diagnosis]);
        }

        if (advNo) {
            const admittedBy = req.user ? (req.user.name || req.user.username) : 'RECEPTION';
            await db.run(`
                UPDATE doctor_admission_advices
                SET status = 'Admitted',
                    admitted_ipd_number = ?,
                    admitted_at = datetime('now', 'localtime'),
                    admitted_by = ?
                WHERE advice_number = ?
            `, [ipd_number, admittedBy, advNo]);
        }

        await commitTx();
        res.json({ success: true, ipd_number });
    } catch (e) {
        await rollbackTx();
        res.status(500).json({ success: false, error: e.message });
    }
});

// GET /api/ipd/admission-advices - List doctor admission advice awaiting reception admission
app.get('/api/ipd/admission-advices', async (req, res) => {
    try {
        const { search, status, from_date, to_date, department_id } = req.query;

        let query = `
            SELECT 
                a.*,
                p.patient_name as master_patient_name,
                p.phone as master_phone,
                p.guardian_name,
                p.address,
                p.city,
                p.state
            FROM doctor_admission_advices a
            LEFT JOIN patients p ON a.uhid = p.uhid
            WHERE 1=1
        `;
        const params = [];

        if (search) {
            query += ` AND (a.advice_number LIKE ? OR a.uhid LIKE ? OR a.patient_name LIKE ? OR a.opd_number LIKE ? OR p.patient_name LIKE ?)`;
            const s = `%${search.trim()}%`;
            params.push(s, s, s, s, s);
        }
        if (status && status !== 'all' && status !== 'All') {
            query += ` AND a.status = ?`;
            params.push(status);
        } else if (!status) {
            // Default: show Pending Reception
            query += ` AND a.status = 'Pending Reception'`;
        }
        if (department_id && department_id !== 'all' && department_id !== 'All') {
            query += ` AND (a.department_id = ? OR a.department_name = ?)`;
            params.push(department_id, department_id);
        }
        if (from_date) {
            query += ` AND date(a.created_at) >= date(?)`;
            params.push(from_date);
        }
        if (to_date) {
            query += ` AND date(a.created_at) <= date(?)`;
            params.push(to_date);
        }

        query += ` ORDER BY a.created_at DESC LIMIT 150`;

        const rows = await db.all(query, params);
        res.json({ success: true, count: rows.length, data: rows });
    } catch (e) {
        console.error("Fetch IPD Admission Advices Error:", e);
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

        let dept = null;
        if (department_id) {
            dept = await db.get('SELECT id, name FROM departments WHERE id = ?', [department_id]);
        }
        const deptName = (dept ? dept.name : '').toLowerCase();

        // Ob/Gyn check
        const isObGyn = deptName.includes('obstetric') || deptName.includes('gynaecolog') || deptName.includes('gynecolog') || String(department_id) === '4';
        if (isObGyn) {
            const g = (gender || '').toLowerCase();
            if (g !== 'female' && g !== 'f') {
                return res.status(400).json({
                    success: false,
                    error: "Obstetrics & Gynaecology is available only for Female patients."
                });
            }
        }

        // Pediatrics check
        const isPediatrics = deptName.includes('paediatric') || deptName.includes('pediatric') || String(department_id) === '3';
        if (isPediatrics) {
            const ageNum = parseInt(age) || 0;
            const unit = (age_unit || 'Years').toLowerCase();
            if (unit === 'years' && ageNum >= 18) {
                return res.status(400).json({
                    success: false,
                    error: "Pediatrics patients must be below 18 years of age."
                });
            }
        }
        
        // Use a transaction if supported, else sequential
        await beginTx();
        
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
        
        await commitTx();
        
        res.json({ success: true, message: "Patient details updated successfully." });
    } catch (e) {
        await rollbackTx();
        res.status(500).json({ success: false, error: e.message });
    }
});

// Transfer IPD Patient
app.post('/api/ipd/transfer', async (req, res) => {
    try {
        const { ipd_number, new_department_id, new_doctor_id, new_ward, new_bed_number, comment } = req.body;
        
        await beginTx();
        
        // 1. Get current admission to save to history
        const currentAdmission = await db.get(`SELECT * FROM ipd_admissions WHERE ipd_number = ? AND status = 'Admitted'`, [ipd_number]);
        if (!currentAdmission) {
            await rollbackTx();
            return res.status(400).json({ success: false, error: "Active IPD Patient not found or already discharged." });
        }
        
        if (currentAdmission.department_id == new_department_id) {
            await rollbackTx();
            return res.status(400).json({ success: false, error: "Patient is already in this department." });
        }

        let newDept = null;
        if (new_department_id) {
            newDept = await db.get('SELECT id, name FROM departments WHERE id = ?', [new_department_id]);
        }
        const newDeptName = (newDept ? newDept.name : '').toLowerCase();
        const patient = currentAdmission.uhid ? await db.get('SELECT gender, age, age_unit FROM patients WHERE uhid = ?', [currentAdmission.uhid]) : null;

        const isObGyn = newDeptName.includes('obstetric') || newDeptName.includes('gynaecolog') || newDeptName.includes('gynecolog') || String(new_department_id) === '4';
        if (isObGyn && patient) {
            const g = (patient.gender || '').toLowerCase();
            if (g !== 'female' && g !== 'f') {
                await rollbackTx();
                return res.status(400).json({
                    success: false,
                    error: "Obstetrics & Gynaecology is available only for Female patients."
                });
            }
        }

        const isPediatrics = newDeptName.includes('paediatric') || newDeptName.includes('pediatric') || String(new_department_id) === '3';
        if (isPediatrics && patient) {
            const ageNum = parseInt(patient.age) || 0;
            const ageUnit = (patient.age_unit || 'Years').toLowerCase();
            if (ageUnit === 'years' && ageNum >= 18) {
                await rollbackTx();
                return res.status(400).json({
                    success: false,
                    error: "Pediatrics patients must be below 18 years of age."
                });
            }
        }
        
        // 2. Check if new bed is available (if new bed is specified)
        if (new_bed_number) {
            const bedOccupied = await db.get(`SELECT ipd_number FROM ipd_admissions WHERE department_id = ? AND ward = ? AND bed_number = ? AND status = 'Admitted'`, [new_department_id, new_ward, new_bed_number]);
            if (bedOccupied) {
                await rollbackTx();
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
        
        await commitTx();
        res.json({ success: true, message: "Patient transferred successfully." });
    } catch (e) {
        await rollbackTx();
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
                i.ipd_number, i.uhid, i.unit,
                DATE(i.admission_date) as admission_date, TIME(i.admission_date) as admission_time,
                i.ward, i.bed_number,
                p.patient_name, p.age, p.age_unit, p.gender, p.guardian_name, p.address, p.city, p.state,
                d.name as department_name,
                doc.name as doctor_name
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
        
        const data = rows.map((r, index) => ({
            s_no: index + 1,
            uhid: r.uhid,
            ipd_no: r.ipd_number,
            pt_name: r.patient_name,
            age_sex: `${r.age || ''} ${r.age_unit || ''} / ${r.gender || ''}`,
            guardian: r.guardian_name || '',
            address: [r.address, r.city, r.state].filter(Boolean).join(', '),
            adm_date_time: r.admission_time ? `${r.admission_date} ${r.admission_time}` : r.admission_date,
            bed_no: r.bed_number || '',
            unit: r.unit || '-',
            consultant: r.doctor_name || '',
            pro_diag: '-',
            type: 'Normal',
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
                i.ipd_number, i.uhid, i.unit,
                DATE(i.admission_date) as admission_date, TIME(i.admission_date) as admission_time,
                i.ward, i.bed_number,
                p.patient_name, p.age, p.age_unit, p.gender, p.guardian_name, p.address, p.city, p.state, p.panel,
                d.name as department_name,
                doc.name as doctor_name,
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
        if (department && department !== 'All Departments') {
            query += ` AND d.name = ?`;
            params.push(department);
        }
        if (ward && ward !== 'All Wards' && ward !== 'Search By Ward') {
            query += ` AND i.ward = ?`;
            params.push(ward);
        }
        
        query += ` ORDER BY i.admission_date ASC`;
        
        const rows = await db.all(query, params);
        
        const data = rows.map((r, index) => ({
            s_no: index + 1,
            uhid: r.uhid,
            ipd_no: r.ipd_number,
            pt_name: r.patient_name,
            age_sex: `${r.age || ''} ${r.age_unit || ''}/${r.gender || ''}`,
            address: [r.address, r.city, r.state].filter(Boolean).join(', '),
            adm_date_time: `${r.admission_date || ''} ${r.admission_time || ''}`.trim(),
            dis_date_time: (r.discharge_date) ? `${r.discharge_date} ${r.discharge_time || ''}`.trim() : '--',
            ward: r.ward || '',
            bed_no: r.bed_number || '',
            unit: r.unit || '-',
            consultant: r.doctor_name || '',
            final_diag: r.final_diagnosis || '-',
            type: 'Normal',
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
                i.ipd_number, i.uhid, i.admission_date, i.bed_number, i.ward, i.status, i.unit,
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
        
        const data = rows.map((r, index) => ({
            s_no: index + 1,
            cr_no: r.uhid,
            patient_id: r.ipd_number,
            name_co_address: `${r.patient_name}\n${r.guardian_name ? 'C/O ' + r.guardian_name : ''}\n${r.address || ''} ${r.city || ''}`.trim(),
            age: `${r.age || ''} ${r.age_unit || ''}`.trim(),
            sex: (r.gender || '').charAt(0).toUpperCase(),
            admit_date: (r.admission_date || '').replace('T', ' ').substring(0, 10),
            dept: r.department_name || '',
            unit: r.unit || '-',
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
                         ORDER BY transfer_date DESC, id DESC LIMIT 1),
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
                         ORDER BY transfer_date DESC, id DESC LIMIT 1),
                        a.department_id
                    ) as current_department_id,
                    COALESCE(
                        (SELECT new_ward FROM ipd_transfer_history th 
                         WHERE th.ipd_number = a.ipd_number AND DATE(th.transfer_date) <= DATE(?)
                         ORDER BY transfer_date DESC, id DESC LIMIT 1),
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
                         ORDER BY transfer_date DESC, id DESC LIMIT 1),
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
                         ORDER BY transfer_date DESC, id DESC LIMIT 1),
                        a.department_id
                    ) as current_department_id,
                    COALESCE(
                        (SELECT new_ward FROM ipd_transfer_history th 
                         WHERE th.ipd_number = d.ipd_number AND DATE(th.transfer_date) <= DATE(d.discharge_date)
                         ORDER BY transfer_date DESC, id DESC LIMIT 1),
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
                     ORDER BY transfer_date DESC, id DESC LIMIT 1),
                    i.ward
                ) as final_ward,
                i.unit,
                COALESCE(
                    (SELECT new_department_id FROM ipd_transfer_history th 
                     WHERE th.ipd_number = d.ipd_number AND DATE(th.transfer_date) <= DATE(d.discharge_date)
                     ORDER BY transfer_date DESC, id DESC LIMIT 1),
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
                     ORDER BY transfer_date DESC, id DESC LIMIT 1),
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
app.get('/api/ipd/discharge/search/:ipd_number', authenticateSession, allowStaffOrDoctor, async (req, res) => {
    try {
        const row = await db.get(`
            SELECT 
                i.ipd_number, i.uhid, i.department_id, i.doctor_id, i.ward, i.bed_number, i.status, i.admission_date,
                p.patient_name, p.guardian_name, p.address, p.city, p.state, p.phone, p.gender, p.age, p.age_unit,
                d.discharge_no, d.discharge_date, d.discharge_time, d.discharge_status, d.icd_code, d.final_diagnosis, d.remark,
                dept.name as department,
                da.advice_no, da.advice_status, da.issue_date as advice_date,
                ds.status as summary_status, ds.diagnosis as summary_diagnosis
            FROM ipd_admissions i
            JOIN patients p ON i.uhid = p.uhid
            LEFT JOIN departments dept ON dept.id = i.department_id
            LEFT JOIN ipd_discharges d ON i.ipd_number = d.ipd_number AND d.discharge_status != 'Cancelled'
            LEFT JOIN ipd_discharge_advices da ON i.ipd_number = da.ipd_number
            LEFT JOIN ipd_discharge_summaries ds ON i.ipd_number = ds.ipd_number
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

// Post Final Discharge (Admin / Staff execution)
app.post('/api/ipd/discharge', authenticateSession, allowStaffOrDoctor, async (req, res) => {
    try {
        const { ipd_number, discharge_date, discharge_time, discharge_status, icd_code, final_diagnosis, remark } = req.body;
        if (!ipd_number) {
            return res.status(400).json({ success: false, error: "IPD number is required." });
        }

        await beginTx();
        
        const admission = await db.get(`SELECT * FROM ipd_admissions WHERE ipd_number = ?`, [ipd_number]);
        if (!admission || admission.status === 'Discharged') {
            await rollbackTx();
            return res.status(400).json({ success: false, error: "Patient is not admitted or already discharged." });
        }

        // Prevent duplicate active discharge at database/service layer
        const existingActive = await db.get(`
            SELECT id, discharge_no FROM ipd_discharges 
            WHERE ipd_number = ? AND discharge_status != 'Cancelled'
        `, [ipd_number]);
        if (existingActive) {
            await rollbackTx();
            return res.status(409).json({
                success: false,
                error: `A final discharge record (${existingActive.discharge_no || existingActive.id}) already exists for admission ${ipd_number}.`
            });
        }

        // Phase 9 Validation: Verify valid discharge advice exists
        const advice = await db.get(`SELECT * FROM ipd_discharge_advices WHERE ipd_number = ? AND advice_status = 'ISSUED'`, [ipd_number]);
        if (!advice) {
            await rollbackTx();
            return res.status(400).json({ success: false, error: "Cannot discharge patient: An authorized doctor must issue discharge advice before completing final discharge." });
        }

        // Phase 9 Validation: Verify discharge summary exists and is reviewed/issued
        const summary = await db.get(`SELECT * FROM ipd_discharge_summaries WHERE ipd_number = ?`, [ipd_number]);
        if (!summary || (summary.status !== 'Issued' && summary.status !== 'Reviewed')) {
            await rollbackTx();
            return res.status(400).json({ success: false, error: "Cannot discharge patient: Discharge summary is missing or still in unreviewed draft status." });
        }

        // Generate unique final discharge number (DISYY-XXXXX)
        const dischargeNo = await getNextDischargeNumber();
        
        await db.run(`
            INSERT INTO ipd_discharges (discharge_no, ipd_number, uhid, discharge_date, discharge_time, discharge_status, icd_code, final_diagnosis, remark)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [dischargeNo, ipd_number, admission.uhid, discharge_date, discharge_time, discharge_status, icd_code, final_diagnosis, remark]);
        
        await db.run(`
            UPDATE ipd_admissions 
            SET status = 'Discharged', discharge_date = CURRENT_TIMESTAMP
            WHERE ipd_number = ?
        `, [ipd_number]);

        // Sync final discharge date to discharge summary if one exists
        await db.run(`
            UPDATE ipd_discharge_summaries
            SET date_discharge = ?, updated_at = CURRENT_TIMESTAMP
            WHERE ipd_number = ?
        `, [discharge_date || new Date().toISOString().split('T')[0], ipd_number]);

        // Phase 13: Audit log the final discharge event using verified session identity
        const username = req.user ? req.user.username : 'STAFF';
        const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
        await db.run(`
            INSERT INTO emr_audit_logs (username, action, encounter_type, encounter_no, uhid, patient_name, details, ip_address)
            VALUES (?, 'FINAL_IPD_DISCHARGE', 'IPD', ?, ?, ?, ?, ?)
        `, [
            username,
            ipd_number,
            admission.uhid,
            admission.patient_name || '',
            `Discharge No: ${dischargeNo}, Discharged on ${discharge_date} ${discharge_time}, status: ${discharge_status}, advice_no: ${advice.advice_no}`,
            ip
        ]);
        
        await commitTx();
        res.json({ success: true, message: "Patient discharged successfully.", discharge_no: dischargeNo });
    } catch (e) {
        await rollbackTx();
        if (e.message && e.message.includes('UNIQUE constraint failed')) {
            return res.status(409).json({ success: false, error: "A final discharge record already exists for this admission." });
        }
        res.status(500).json({ success: false, error: e.message });
    }
});

// Update Discharge Details
app.put('/api/ipd/discharge/:ipd_number', authenticateSession, allowStaffOrDoctor, async (req, res) => {
    try {
        const { discharge_date, discharge_time, discharge_status, icd_code, final_diagnosis, remark } = req.body;
        const discharge = await db.get(`
            SELECT id FROM ipd_discharges 
            WHERE ipd_number = ? AND discharge_status != 'Cancelled'
        `, [req.params.ipd_number]);
        if (!discharge) {
            return res.status(404).json({ success: false, error: "Active discharge record not found for this admission." });
        }

        await db.run(`
            UPDATE ipd_discharges 
            SET discharge_date = ?, discharge_time = ?, discharge_status = ?, icd_code = ?, final_diagnosis = ?, remark = ?
            WHERE id = ?
        `, [discharge_date, discharge_time, discharge_status, icd_code, final_diagnosis, remark, discharge.id]);

        // Audit update event
        const username = req.user ? req.user.username : 'STAFF';
        const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
        await db.run(`
            INSERT INTO emr_audit_logs (username, action, encounter_type, encounter_no, details, ip_address)
            VALUES (?, 'UPDATE_IPD_DISCHARGE', 'IPD', ?, ?, ?)
        `, [username, req.params.ipd_number, `Updated discharge details`, ip]);

        res.json({ success: true, message: "Discharge details updated successfully." });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Cancel Discharge (Admin & Reception Staff only)
app.post('/api/ipd/discharge/cancel', authenticateSession, allowDischargeAdmin, async (req, res) => {
    try {
        const { ipd_number, cancellation_reason } = req.body;
        if (!cancellation_reason) return res.status(400).json({ success: false, error: "Cancellation reason required." });
        
        await beginTx();
        
        const discharge = await db.get(`SELECT id FROM ipd_discharges WHERE ipd_number = ? AND discharge_status != 'Cancelled' ORDER BY id DESC LIMIT 1`, [ipd_number]);
        if (!discharge) {
            await rollbackTx();
            return res.status(400).json({ success: false, error: "Discharge record not found." });
        }
        
        const admission = await db.get(`SELECT * FROM ipd_admissions WHERE ipd_number = ?`, [ipd_number]);
        
        // Check if original bed is available
        const bedOccupied = await db.get(`SELECT ipd_number FROM ipd_admissions WHERE department_id = ? AND ward = ? AND bed_number = ? AND status = 'Admitted'`, [admission.department_id, admission.ward, admission.bed_number]);
        if (bedOccupied) {
            await rollbackTx();
            return res.status(400).json({ success: false, error: "The original bed is currently occupied. Please manually re-admit or transfer the patient to a new bed." });
        }
        
        // Cancel discharge record
        await db.run(`UPDATE ipd_discharges SET discharge_status = 'Cancelled' WHERE id = ?`, [discharge.id]);
        
        // Insert cancellation audit
        await db.run(`INSERT INTO ipd_discharge_cancellations (ipd_number, discharge_id, cancellation_reason) VALUES (?, ?, ?)`, [ipd_number, discharge.id, cancellation_reason]);
        
        // Restore admission
        await db.run(`UPDATE ipd_admissions SET status = 'Admitted', discharge_date = NULL WHERE ipd_number = ?`, [ipd_number]);
        
        // Audit log cancellation
        const username = req.user ? req.user.username : 'ADMIN';
        const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
        await db.run(`
            INSERT INTO emr_audit_logs (username, action, encounter_type, encounter_no, uhid, patient_name, details, ip_address)
            VALUES (?, 'CANCEL_IPD_DISCHARGE', 'IPD', ?, ?, ?, ?, ?)
        `, [
            username,
            ipd_number,
            admission.uhid,
            admission.patient_name || '',
            `Discharge cancelled: ${cancellation_reason}`,
            ip
        ]);

        await commitTx();
        res.json({ success: true, message: "Discharge cancelled successfully." });
    } catch (e) {
        await rollbackTx();
        res.status(500).json({ success: false, error: e.message });
    }
});

// =========================================================================
// IPD DISCHARGE ADVICE APIS (RECEPTION / IPD MODULE)
// =========================================================================

// List Discharge Advices with Filtering & Pagination (14 required columns)
app.get('/api/ipd/discharge-advices', authenticateSession, allowStaffOrDoctor, async (req, res) => {
    try {
        const { search, department_id, status = 'pending', from_date, to_date, page = 1, limit = 50 } = req.query;
        let whereClauses = ['1=1'];
        let params = [];

        if (status === 'pending') {
            whereClauses.push("da.advice_status = 'ISSUED' AND ia.status = 'Admitted'");
        } else if (status === 'discharged') {
            whereClauses.push("ia.status = 'Discharged'");
        } else if (status === 'cancelled') {
            whereClauses.push("da.advice_status = 'CANCELLED'");
        } // 'all' includes everything

        if (search) {
            whereClauses.push('(da.ipd_number LIKE ? OR da.uhid LIKE ? OR p.patient_name LIKE ? OR da.advice_no LIKE ?)');
            const term = `%${search}%`;
            params.push(term, term, term, term);
        }

        if (department_id) {
            whereClauses.push('(da.department_id = ? OR ia.department_id = ?)');
            params.push(department_id, department_id);
        }

        if (from_date) {
            whereClauses.push('DATE(da.issue_date) >= DATE(?)');
            params.push(from_date);
        }

        if (to_date) {
            whereClauses.push('DATE(da.issue_date) <= DATE(?)');
            params.push(to_date);
        }

        const whereSql = whereClauses.join(' AND ');

        const countRow = await db.get(`
            SELECT COUNT(*) as total
            FROM ipd_discharge_advices da
            JOIN ipd_admissions ia ON da.ipd_number = ia.ipd_number
            JOIN patients p ON da.uhid = p.uhid
            LEFT JOIN departments dept ON dept.id = COALESCE(da.department_id, ia.department_id)
            LEFT JOIN doctors doc ON doc.id = COALESCE(da.doctor_id, ia.doctor_id)
            WHERE ${whereSql}
        `, params);

        const offset = (Math.max(1, parseInt(page, 10)) - 1) * parseInt(limit, 10);

        const rows = await db.all(`
            SELECT 
                da.id as advice_id,
                da.advice_no,
                da.ipd_number,
                da.uhid,
                p.patient_name,
                p.age,
                p.gender,
                ia.ward,
                ia.bed_number,
                COALESCE(dept.name, da.department_name, '') as department_name,
                da.department_id,
                COALESCE(doc.name, da.doctor_name, '') as doctor_name,
                da.doctor_id,
                da.issue_date,
                da.issue_time,
                da.advice_status,
                da.advice_notes,
                ia.status as admission_status,
                ia.admission_date,
                dis.discharge_no as final_discharge_no,
                dis.discharge_date as final_discharge_date,
                dis.discharge_time as final_discharge_time,
                dis.discharge_status as final_discharge_type,
                ds.id as summary_id,
                COALESCE(ds.status, 'None') as summary_status,
                ds.diagnosis,
                ds.treatment_advised,
                ds.follow_up_details
            FROM ipd_discharge_advices da
            JOIN ipd_admissions ia ON da.ipd_number = ia.ipd_number
            JOIN patients p ON da.uhid = p.uhid
            LEFT JOIN departments dept ON dept.id = COALESCE(da.department_id, ia.department_id)
            LEFT JOIN doctors doc ON doc.id = COALESCE(da.doctor_id, ia.doctor_id)
            LEFT JOIN ipd_discharge_summaries ds ON da.ipd_number = ds.ipd_number
            LEFT JOIN ipd_discharges dis ON da.ipd_number = dis.ipd_number AND dis.discharge_status != 'Cancelled'
            WHERE ${whereSql}
            ORDER BY da.issue_date DESC, da.issue_time DESC
            LIMIT ? OFFSET ?
        `, [...params, parseInt(limit, 10), offset]);

        res.json({
            success: true,
            advices: rows,
            pagination: {
                total: countRow ? countRow.total : 0,
                page: parseInt(page, 10),
                limit: parseInt(limit, 10),
                pages: Math.ceil((countRow ? countRow.total : 0) / parseInt(limit, 10))
            }
        });
    } catch (e) {
        console.error("Discharge Advices Fetch Error:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// GET single Discharge Advice by advice_no
app.get('/api/ipd/discharge-advice/:advice_no', authenticateSession, allowStaffOrDoctor, async (req, res) => {
    try {
        const row = await db.get(`
            SELECT 
                da.*,
                p.patient_name, p.age, p.gender, p.phone, p.address, p.city, p.state, p.guardian_name,
                ia.ward, ia.bed_number, ia.admission_date, ia.status as admission_status,
                COALESCE(dept.name, da.department_name) as department_name,
                COALESCE(doc.name, da.doctor_name) as doctor_name,
                '' as doctor_designation,
                ds.id as summary_id, ds.status as summary_status, ds.diagnosis, ds.treatment_given,
                ds.treatment_advised, ds.follow_up_details, ds.emergency_notes, ds.invest_results,
                ds.procedure_performed, ds.surgeon_name, ds.anaesthesiologist_name
            FROM ipd_discharge_advices da
            JOIN ipd_admissions ia ON da.ipd_number = ia.ipd_number
            JOIN patients p ON da.uhid = p.uhid
            LEFT JOIN departments dept ON dept.id = COALESCE(da.department_id, ia.department_id)
            LEFT JOIN doctors doc ON doc.id = COALESCE(da.doctor_id, ia.doctor_id)
            LEFT JOIN ipd_discharge_summaries ds ON da.ipd_number = ds.ipd_number
            WHERE da.advice_no = ?
        `, [req.params.advice_no]);

        if (!row) {
            return res.status(404).json({ success: false, message: 'Discharge advice not found' });
        }
        res.json({ success: true, advice: row });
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

// ===============================================================
// EMR / M.R.D. MODULE AUTHORIZATION GUARDS
// ===============================================================
app.use('/api/emr', requirePermission(() => db, 'M.R.D'));
app.use('/api/emr', (req, res, next) => {
    if (['POST'].includes(req.method) && req.user && !req.user.permissions['Save']) {
        return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Save' permission in M.R.D." });
    }
    if (['PUT', 'PATCH'].includes(req.method) && req.user && !req.user.permissions['Edit']) {
        return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Edit' permission in M.R.D." });
    }
    next();
});

// ================= EMR API =====================
// Patient Clinical Summary & Complete EMR Report for EMR
app.get(['/api/emr/patient-clinical-summary', '/api/emr/patient-summary'], async (req, res) => {
    try {
        // Role & permission check if user header or query is supplied
        const authUser = req.headers['x-user'] || req.query.user;
        if (authUser && users[authUser]) {
            const hasPerm = users[authUser].permissions.includes('emr');
            if (!hasPerm) {
                return res.status(403).json({ success: false, message: 'Unauthorized: EMR module access denied for user.' });
            }
        }

        const query = req.query.ipd || req.query.ipdNo || req.query.opd || req.query.opdNo || req.query.uhid || req.query.query;
        const fromDate = req.query.from_date || req.query.fromDate || null;
        const toDate = req.query.to_date || req.query.toDate || null;
        const searchType = req.query.type || req.query.search_type || 'ALL';
        const encounterNo = req.query.encounter || req.query.encounter_no || null;
        const includePrevOpd = req.query.include_prev_opd !== 'false';
        const { getPatientClinicalSummary } = require('./services/clinical_summary_service');
        const summary = await getPatientClinicalSummary(db, query, fromDate, toDate, searchType, encounterNo, includePrevOpd);
        if (summary.error) {
            return res.status(summary.status || 400).json({ success: false, message: summary.error });
        }

        // Asynchronously audit log patient medical record access
        try {
            const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
            const logUser = authUser || req.headers['x-username'] || 'Admin';
            await db.run(`
                INSERT INTO emr_audit_logs (username, action, encounter_type, encounter_no, uhid, patient_name, details, ip_address)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                logUser,
                'VIEW_PATIENT_EMR',
                summary.encounterType || 'UNKNOWN',
                summary.encounterType === 'IPD' ? summary.admission?.ipd_number : summary.opdVisit?.opd_number,
                summary.patient?.uhid,
                summary.patient?.patient_name,
                `Search query: ${query}, SearchType: ${searchType}`,
                ip
            ]);
        } catch(logErr) {
            // Non-blocking audit error
        }

        res.json({ success: true, ...summary });
    } catch (err) {
        console.error("EMR Clinical Summary API Error:", err);
        res.status(500).json({ success: false, message: "Internal server error retrieving clinical summary: " + err.message });
    }
});

// Audit logging endpoint for report generation and PDF exports
app.post('/api/emr/audit-log', async (req, res) => {
    try {
        const { action, uhid, encounterType, encounterNo, patientName, details } = req.body;
        const username = req.headers['x-user'] || req.headers['x-username'] || 'Admin';
        const ip = req.ip || req.connection?.remoteAddress || '127.0.0.1';
        await db.run(`
            INSERT INTO emr_audit_logs (username, action, encounter_type, encounter_no, uhid, patient_name, details, ip_address)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            username,
            action || 'ACCESS_EMR',
            encounterType || 'UNKNOWN',
            encounterNo || 'N/A',
            uhid || 'N/A',
            patientName || 'N/A',
            typeof details === 'object' ? JSON.stringify(details) : String(details || ''),
            ip
        ]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});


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
        
        await beginTx();
        
        for (const diag of diagnoses) {
            await db.run(`
                INSERT INTO emr_icd_diagnosis (ipd_number, final_diagnosis, icd_code)
                VALUES (?, ?, ?)
            `, [ipd_number, diag.final_diagnosis, diag.icd_code]);
        }
        
        await commitTx();
        res.json({ success: true, message: 'ICD Diagnosis saved successfully' });
    } catch (e) {
        await rollbackTx();
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/emr/icmp-code', async (req, res) => {
    try {
        const { ipd_number, codes } = req.body;
        
        if (!codes || !codes.length) {
            return res.status(400).json({ success: false, error: 'No ICMP codes provided' });
        }
        
        await beginTx();
        
        for (const code of codes) {
            await db.run(`
                INSERT INTO emr_icmp_codes (ipd_number, icmp_code, description)
                VALUES (?, ?, ?)
            `, [ipd_number, code.icmp_code, code.description]);
        }
        
        await commitTx();
        res.json({ success: true, message: 'ICMP Codes saved successfully' });
    } catch (e) {
        await rollbackTx();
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


// ==========================================
// IPD BULK ENTRY AUTOMATION API
// ==========================================

function getHospitalLocalToday(now = new Date()) {
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const yy = String(yyyy).slice(-2);
    return {
        isoDate: `${yyyy}-${mm}-${dd}`,
        opdPrefix: `${dd}${mm}${yy}`
    };
}

function buildTodayDummyOpdEligibilityClause(todayCtx, options = {}) {
    const opdLike = `${todayCtx.opdPrefix}%`;
    const allowJobId = options.allowJobId || null;
    const allowItemId = options.allowItemId || null;

    let queueExcludeSql = `
        NOT EXISTS (
            SELECT 1 FROM ipd_bulk_queue_items ibq
            JOIN ipd_bulk_jobs ibj ON ibq.job_id = ibj.id
            WHERE (ibq.opd_number = v.opd_number OR ibq.uhid = v.uhid)
              AND ibj.status != 'Archived'
              AND (
                  ibq.status IN ('Processing', 'Completed')
                  OR (ibq.status = 'Pending' AND ibj.status = 'Running')
              )
    `;
    const params = [todayCtx.isoDate, todayCtx.isoDate, opdLike];
    if (allowItemId) {
        queueExcludeSql += ` AND ibq.id != ?`;
        params.push(allowItemId);
    }
    if (allowJobId) {
        queueExcludeSql += ` AND ibq.job_id != ?`;
        params.push(allowJobId);
    }
    queueExcludeSql += `)`;

    const sql = `
        date(v.visit_date) = ?
        AND (p.created_at IS NULL OR date(p.created_at, 'localtime') = ?)
        AND v.opd_number IS NOT NULL
        AND TRIM(v.opd_number) != ''
        AND v.opd_number LIKE ?
        AND LENGTH(v.opd_number) > 6
        AND SUBSTR(v.opd_number, 7) GLOB '[0-9]*'
        AND CAST(SUBSTR(v.opd_number, 7) AS INTEGER) >= 1
        AND (v.source_type IN ('EXCEL_BULK', 'OPD_SIMULATION') OR COALESCE(v.is_simulated, 0) = 1)
        AND NOT (COALESCE(v.source_type, 'MANUAL') = 'MANUAL' AND COALESCE(v.is_simulated, 0) = 0)
        AND p.patient_name NOT LIKE 'IPD Auto%'
        AND NOT EXISTS (
            SELECT 1 FROM opd_bulk_queue_items obq
            WHERE obq.result_opd_number = v.opd_number
              AND obq.status != 'Completed'
        )
        AND NOT EXISTS (
            SELECT 1 FROM opd_sim_patients osp
            WHERE osp.opd_number = v.opd_number
              AND osp.status != 'Registered'
        )
        AND NOT EXISTS (
            SELECT 1 FROM ipd_admissions ia
            WHERE ia.uhid = v.uhid OR ia.opd_number = v.opd_number
        )
        AND ${queueExcludeSql}
    `;

    return { sql, params };
}

async function validateTodayDummyOpdForIpd({ opdNumber, uhid, allowItemId = null, allowJobId = null }) {
    const todayCtx = getHospitalLocalToday();
    const trimmedOpd = opdNumber ? String(opdNumber).trim() : '';
    const trimmedUhid = uhid ? String(uhid).trim() : '';

    if (!trimmedOpd || !trimmedUhid) {
        return { valid: false, reason: 'Missing UHID or OPD Registration Number.' };
    }

    if (!trimmedOpd.startsWith(todayCtx.opdPrefix) || !/^\d+$/.test(trimmedOpd.slice(6))) {
        return {
            valid: false,
            reason: `OPD Number '${trimmedOpd}' is not a valid today OPD Registration Number (expected prefix ${todayCtx.opdPrefix}).`
        };
    }

    const row = await db.get(`
        SELECT v.opd_number, v.uhid, v.visit_date, v.department_id, v.unit, v.doctor_id,
               v.source_type, COALESCE(v.is_simulated, 0) as v_is_sim,
               p.patient_name, p.gender, p.age, p.age_unit, p.created_at,
               COALESCE(p.is_simulated, 0) as p_is_sim,
               date(p.created_at, 'localtime') as patient_created_local
        FROM opd_visits v
        JOIN patients p ON v.uhid = p.uhid
        WHERE v.opd_number = ? AND v.uhid = ?
        LIMIT 1
    `, [trimmedOpd, trimmedUhid]);

    if (!row) {
        return { valid: false, reason: `OPD Registration '${trimmedOpd}' for UHID '${trimmedUhid}' does not exist.` };
    }

    if (String(row.visit_date || '').slice(0, 10) !== todayCtx.isoDate) {
        return { valid: false, reason: `OPD Registration '${trimmedOpd}' is from ${row.visit_date}, not today (${todayCtx.isoDate}).` };
    }

    if (row.patient_created_local && row.patient_created_local !== todayCtx.isoDate) {
        return { valid: false, reason: `Patient '${trimmedUhid}' is a historical patient (created ${row.patient_created_local}) and cannot enter IPD simulation.` };
    }

    const isDummyVisit = ['EXCEL_BULK', 'OPD_SIMULATION'].includes(row.source_type) || Number(row.v_is_sim) === 1;
    if (!isDummyVisit) {
        return { valid: false, reason: `OPD Registration '${trimmedOpd}' belongs to real patient workflow and is excluded from IPD simulation.` };
    }

    const incompleteBulk = await db.get(
        `SELECT id FROM opd_bulk_queue_items WHERE result_opd_number = ? AND status != 'Completed' LIMIT 1`,
        [trimmedOpd]
    );
    const incompleteSim = await db.get(
        `SELECT id FROM opd_sim_patients WHERE opd_number = ? AND status != 'Registered' LIMIT 1`,
        [trimmedOpd]
    );
    if (incompleteBulk || incompleteSim) {
        return { valid: false, reason: `OPD Registration '${trimmedOpd}' has not completed OPD registration.` };
    }

    const existingIpd = await db.get(
        `SELECT ipd_number FROM ipd_admissions WHERE uhid = ? OR opd_number = ? LIMIT 1`,
        [trimmedUhid, trimmedOpd]
    );
    if (existingIpd) {
        return { valid: false, reason: `Patient '${trimmedUhid}' / OPD '${trimmedOpd}' already has IPD admission (${existingIpd.ipd_number}).` };
    }

    let dupQueueSql = `
        SELECT ibq.id, ibq.job_id FROM ipd_bulk_queue_items ibq
        JOIN ipd_bulk_jobs ibj ON ibq.job_id = ibj.id
        WHERE (ibq.opd_number = ? OR ibq.uhid = ?)
          AND ibj.status != 'Archived'
          AND (ibq.status IN ('Processing', 'Completed') OR (ibq.status = 'Pending' AND ibj.status = 'Running'))
    `;
    const dupParams = [trimmedOpd, trimmedUhid];
    if (allowItemId) {
        dupQueueSql += ` AND ibq.id != ?`;
        dupParams.push(allowItemId);
    }
    if (allowJobId) {
        dupQueueSql += ` AND ibq.job_id != ?`;
        dupParams.push(allowJobId);
    }
    const dupQueue = await db.get(dupQueueSql + ` LIMIT 1`, dupParams);
    if (dupQueue) {
        return { valid: false, reason: `OPD '${trimmedOpd}' / UHID '${trimmedUhid}' is already queued in IPD simulation job #${dupQueue.job_id}.` };
    }

    return { valid: true, record: row, todayCtx };
}

// Get eligible TODAY's simulated OPD patients for IPD bulk admission
app.get('/api/ipd/bulk/eligible_opd_patients', async (req, res) => {
    try {
        const { department_id, unit, gender, limit, exclude_uhids, exclude_opd_numbers } = req.query;
        if (!department_id || !gender) {
            return res.json({ success: false, error: "Missing department_id or gender" });
        }

        const maxCount = parseInt(limit) || 10;
        let excludedUhids = [];
        if (exclude_uhids) {
            excludedUhids = String(exclude_uhids).split(',').map(s => s.trim()).filter(Boolean);
        }
        let excludedOpds = [];
        if (exclude_opd_numbers) {
            excludedOpds = String(exclude_opd_numbers).split(',').map(s => s.trim()).filter(Boolean);
        }

        // Department check
        const dept = await db.get("SELECT id, name FROM departments WHERE id = ?", [department_id]);
        const deptName = (dept ? dept.name : '').toLowerCase();
        const isPediatrics = deptName.includes('paediatric') || deptName.includes('pediatric') || String(department_id) === '3';
        const isObGyn = deptName.includes('obstetric') || deptName.includes('gynaecolog') || deptName.includes('gynecolog') || String(department_id) === '4';

        if (isObGyn && gender === 'Male') {
            return res.json({ success: true, data: [] });
        }

        const todayCtx = getHospitalLocalToday();
        const elig = buildTodayDummyOpdEligibilityClause(todayCtx);

        let baseWhere = `
            WHERE ${elig.sql}
              AND v.department_id = ?
              AND p.gender = ?
        `;
        let params = [...elig.params, department_id, gender];

        if (isPediatrics) {
            baseWhere += ` AND (p.age_unit != 'Years' OR CAST(p.age AS INTEGER) < 18)`;
        }

        if (excludedUhids.length > 0) {
            baseWhere += ` AND p.uhid NOT IN (${excludedUhids.map(() => '?').join(',')})`;
            params.push(...excludedUhids);
        }
        if (excludedOpds.length > 0) {
            baseWhere += ` AND v.opd_number NOT IN (${excludedOpds.map(() => '?').join(',')})`;
            params.push(...excludedOpds);
        }

        // Try with exact unit match first if unit is provided
        let patients = [];
        if (unit) {
            let unitWhere = baseWhere + ` AND v.unit = ?`;
            let unitParams = [...params, unit];
            patients = await db.all(`
                SELECT
                    v.opd_number,
                    v.visit_date,
                    v.source_type as opd_source_type,
                    p.uhid,
                    p.patient_name,
                    p.gender,
                    p.age,
                    p.age_unit,
                    p.guardian_relation,
                    p.guardian_name,
                    p.address,
                    p.city,
                    p.state,
                    p.phone,
                    v.department_id,
                    d.name as department_name,
                    v.unit,
                    v.doctor_id
                FROM opd_visits v
                JOIN patients p ON v.uhid = p.uhid
                JOIN departments d ON v.department_id = d.id
                ${unitWhere}
                GROUP BY p.uhid
                ORDER BY v.visit_time DESC, v.opd_number DESC
                LIMIT ?
            `, [...unitParams, maxCount]);
        }

        // Fallback within SAME department (strictly enforcing the same today dummy OPD eligibility)
        if (patients.length < maxCount) {
            const needed = maxCount - patients.length;
            const currentUhidList = [...excludedUhids, ...patients.map(p => p.uhid)];
            const currentOpdList = [...excludedOpds, ...patients.map(p => p.opd_number)];

            let fallbackWhere = `
                WHERE ${elig.sql}
                  AND v.department_id = ?
                  AND p.gender = ?
            `;
            let fallbackParams = [...elig.params, department_id, gender];

            if (isPediatrics) {
                fallbackWhere += ` AND (p.age_unit != 'Years' OR CAST(p.age AS INTEGER) < 18)`;
            }

            if (currentUhidList.length > 0) {
                fallbackWhere += ` AND p.uhid NOT IN (${currentUhidList.map(() => '?').join(',')})`;
                fallbackParams.push(...currentUhidList);
            }
            if (currentOpdList.length > 0) {
                fallbackWhere += ` AND v.opd_number NOT IN (${currentOpdList.map(() => '?').join(',')})`;
                fallbackParams.push(...currentOpdList);
            }

            const extra = await db.all(`
                SELECT
                    v.opd_number,
                    v.visit_date,
                    v.source_type as opd_source_type,
                    p.uhid,
                    p.patient_name,
                    p.gender,
                    p.age,
                    p.age_unit,
                    p.guardian_relation,
                    p.guardian_name,
                    p.address,
                    p.city,
                    p.state,
                    p.phone,
                    v.department_id,
                    d.name as department_name,
                    v.unit,
                    v.doctor_id
                FROM opd_visits v
                JOIN patients p ON v.uhid = p.uhid
                JOIN departments d ON v.department_id = d.id
                ${fallbackWhere}
                GROUP BY p.uhid
                ORDER BY v.visit_time DESC, v.opd_number DESC
                LIMIT ?
            `, [...fallbackParams, needed]);

            patients.push(...extra);
        }

        res.json({ success: true, data: patients, today: todayCtx.isoDate });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

app.get('/api/ipd/bulk/config', async (req, res) => {
    try {
        const { department_id, unit } = req.query;
        if (!department_id || !unit) {
            return res.json({ success: false, error: "Missing department or unit" });
        }
        const config = await db.get(`SELECT diagnosis, investigation_name, default_amount FROM ipd_bulk_config WHERE department_id = ? AND unit = ?`, [department_id, unit]);
        if (config) {
            res.json({ success: true, diagnosis: config.diagnosis, investigation: config.investigation_name, amount: config.default_amount });
        } else {
            res.json({ success: false, error: "No config mapped" });
        }
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/ipd/bulk/schedule_investigation', async (req, res) => {
    try {
        const { ipd_number, uhid, investigation_name } = req.body;
        
        // Between 30 and 90 mins (1800000 ms to 5400000 ms)
        const delayMs = Math.floor(Math.random() * (5400000 - 1800000 + 1) + 1800000);
        const scheduledTime = new Date(Date.now() + delayMs).toISOString();

        await db.run(`INSERT INTO ipd_scheduled_tasks (task_type, ipd_number, uhid, investigation_name, scheduled_time, status) VALUES (?, ?, ?, ?, ?, ?)`,
            ['investigation_bill', ipd_number, uhid, investigation_name, scheduledTime, 'Pending']);
            
        res.json({ success: true, message: "Scheduled successfully", scheduledTime });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Background Worker to Process IPD Scheduled Tasks
setInterval(async () => {
    try {
        if (!db) return;
        const now = new Date().toISOString();
        const pendingTasks = await db.all(`SELECT id, ipd_number, uhid, investigation_name FROM ipd_scheduled_tasks WHERE status = 'Pending' AND scheduled_time <= ?`, [now]);
        
        for (const task of pendingTasks) {
            // Check if service already generated (to avoid duplication)
            const exists = await db.get(`SELECT id FROM ipd_patient_services WHERE ipd_number = ? AND service_name = ?`, [task.ipd_number, task.investigation_name]);
            if (!exists) {
                // Get config amount to bill
                let amount = 500;
                // Assuming department config could be derived, but we just fall back if we don't have it
                const configAmt = await db.get(`SELECT default_amount FROM ipd_bulk_config WHERE investigation_name = ?`, [task.investigation_name]);
                if (configAmt && configAmt.default_amount) amount = configAmt.default_amount;

                await db.run(`
                    INSERT INTO ipd_patient_services (ipd_number, uhid, service_name, service_date, service_type, amount, paid_amount, status)
                    VALUES (?, ?, ?, date('now','localtime'), 'Investigation', ?, 0, 'Unpaid')
                `, [task.ipd_number, task.uhid, task.investigation_name, amount]);
            }
            await db.run(`UPDATE ipd_scheduled_tasks SET status = 'Completed' WHERE id = ?`, [task.id]);
        }
    } catch (e) {
        console.error("Error in IPD Scheduled Tasks Background Worker:", e);
    }
}, 60000); // Check every minute

// ==========================================
// OPD Bulk Entry & Excel Integration APIs
// ==========================================

// Import Excel Patients API
app.post('/api/bulk/import_excel', async (req, res) => {
    try {
        const defaultExcelPaths = [
            path.join(__dirname, 'public', 'OPD', 'OPD bulk entry data.xlsx'),
            path.join(__dirname, 'public', 'js', 'OPD bulk entry data.xlsx'),
            path.join(__dirname, 'public', 'OPD bulk entry data.xlsx')
        ];
        let filePath = req.body.filePath;
        if (!filePath) {
            filePath = defaultExcelPaths.find(p => fs.existsSync(p)) || defaultExcelPaths[0];
        }
        const maxRows = parseInt(req.body.maxRows) || 10000; // Default import up to 10,000 per request, or custom
        const offset = parseInt(req.body.offset) || 0;

        if (!fs.existsSync(filePath)) {
            return res.status(404).json({ success: false, message: `Excel file not found at: ${filePath}` });
        }

        const workbook = xlsx.readFile(filePath);
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const rows = xlsx.utils.sheet_to_json(sheet);

        if (!rows || rows.length === 0) {
            return res.json({ success: false, message: 'Excel file is empty' });
        }

        const batchId = `OPD-EXCEL-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-001`;
        let importedCount = 0;
        let skippedCount = 0;
        let failedCount = 0;
        let errors = [];

        // Process in chunked transactions for high performance
        const targetRows = rows.slice(offset, offset + maxRows);
        const chunkSize = 500;

        for (let i = 0; i < targetRows.length; i += chunkSize) {
            const chunk = targetRows.slice(i, i + chunkSize);
            await beginTx();

            for (const row of chunk) {
                try {
                    const sNo = row['S.No'] != null ? parseInt(row['S.No']) : null;
                    const rawName = (row['Name'] || row['name'] || '').toString().trim();
                    if (!rawName) {
                        skippedCount++;
                        continue;
                    }

                    // Duplicate check by sourceExcelSNo
                    if (sNo != null) {
                        const existing = await db.get('SELECT id FROM excel_patients WHERE source_excel_sno = ?', [sNo]);
                        if (existing) {
                            skippedCount++;
                            continue;
                        }
                    }

                    // Normalize Title & Name
                    let nameTitle = 'MR.';
                    let patientName = rawName;
                    const titleMatch = rawName.match(/^(MR\.|MRS\.|MS\.|MASTER|DR\.)\s*(.*)$/i);
                    if (titleMatch) {
                        nameTitle = titleMatch[1].toUpperCase();
                        patientName = titleMatch[2].trim();
                    }

                    // Normalize Age
                    const rawAge = (row['Age'] || row['age'] || '').toString().trim();
                    let age = parseInt(rawAge) || 30;
                    let ageUnit = 'Years';
                    if (/month/i.test(rawAge)) ageUnit = 'Months';
                    else if (/day/i.test(rawAge)) ageUnit = 'Days';

                    // Department & Pediatrics Age Restriction Check
                    const rawDept = (row['Department'] || row['department'] || '').toString().trim().toLowerCase();
                    const isDeptPediatrics = rawDept.includes('paediatric') || rawDept.includes('pediatric');
                    if (isDeptPediatrics && ageUnit === 'Years' && age >= 18) {
                        skippedCount++;
                        errors.push({
                            row: sNo || (i + 1),
                            patient: patientName,
                            reason: "Pediatrics patients must be below 18 years of age."
                        });
                        continue;
                    }

                    // Normalize Gender
                    const rawSex = (row['Sex'] || row['sex'] || row['Gender'] || '').toString().trim().toUpperCase();
                    let gender = 'Male';
                    if (rawSex.startsWith('F')) gender = 'Female';
                    else if (rawSex.startsWith('M')) gender = 'Male';

                    // Obstetrics & Gynaecology Gender Restriction Check
                    const isDeptObGyn = rawDept.includes('obstetric') || rawDept.includes('gynaecolog') || rawDept.includes('gynecolog');
                    if (isDeptObGyn && gender !== 'Female') {
                        skippedCount++;
                        errors.push({
                            row: sNo || (i + 1),
                            patient: patientName,
                            reason: "Obstetrics & Gynaecology is available only for Female patients."
                        });
                        continue;
                    }

                    // Normalize Guardian
                    const rawCO = (row['C/O'] || row['c/o'] || row['Guardian'] || '').toString().trim();
                    let guardianRelation = 'S/O';
                    let guardianName = rawCO;
                    const coMatch = rawCO.match(/^(W\/O|S\/O|D\/O|C\/O)\s*(.*)$/i);
                    if (coMatch) {
                        guardianRelation = coMatch[1].toUpperCase();
                        guardianName = coMatch[2].trim();
                    }

                    // Normalize Address & City
                    const rawAddress = (row['Address'] || row['address'] || '').toString().trim();
                    let address = rawAddress;
                    let city = 'Bhopal';
                    if (rawAddress.includes(',')) {
                        const parts = rawAddress.split(',');
                        city = parts[parts.length - 1].trim();
                    }

                    // Normalize Phone
                    const rawPhone = (row['Mobile No.'] || row['Mobile'] || row['Phone'] || '').toString().trim();
                    let phone = (rawPhone && rawPhone !== '0') ? rawPhone : '';

                    await db.run(`
                        INSERT INTO excel_patients (
                            source_excel_sno, name_title, patient_name, age, age_unit, gender,
                            guardian_relation, guardian_name, address, city, state, phone,
                            import_batch_id, status
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MADHYA PRADESH', ?, ?, 'Unassigned')
                    `, [sNo, nameTitle, patientName, age, ageUnit, gender, guardianRelation, guardianName, address, city, phone, batchId]);

                    importedCount++;
                } catch (rowErr) {
                    failedCount++;
                }
            }

            await commitTx();
        }

        res.json({
            success: true,
            message: `Excel import processed successfully.`,
            batchId,
            totalRowsInExcel: rows.length,
            processedRows: targetRows.length,
            importedCount,
            skippedCount,
            failedCount,
            errors
        });
    } catch (e) {
        console.error("Error in Excel Import:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// Excel Import Status API
app.get('/api/bulk/excel_status', async (req, res) => {
    try {
        const total = await db.get('SELECT COUNT(*) as c FROM excel_patients');
        const unassigned = await db.get("SELECT COUNT(*) as c FROM excel_patients WHERE status = 'Unassigned'");
        const registered = await db.get("SELECT COUNT(*) as c FROM excel_patients WHERE status = 'Registered'");
        const maleCount = await db.get("SELECT COUNT(*) as c FROM excel_patients WHERE status = 'Unassigned' AND gender = 'Male'");
        const femaleCount = await db.get("SELECT COUNT(*) as c FROM excel_patients WHERE status = 'Unassigned' AND gender = 'Female'");
        const batches = await db.all("SELECT DISTINCT import_batch_id, COUNT(*) as count FROM excel_patients GROUP BY import_batch_id");

        res.json({
            success: true,
            total: total.c,
            unassigned: unassigned.c,
            registered: registered.c,
            availableMale: maleCount.c,
            availableFemale: femaleCount.c,
            batches
        });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Get Available Excel Patients (with Synthetic Master fallback) for Queue
app.get('/api/bulk/available_excel_patients', async (req, res) => {
    try {
        const gender = req.query.gender || 'Male';
        const limit = parseInt(req.query.limit) || 10;

        let query = `
            SELECT id, source_excel_sno, name_title, patient_name, age, age_unit, gender,
                   guardian_relation, guardian_name, address, city, state, phone
            FROM excel_patients
            WHERE status = 'Unassigned' AND gender = ?
        `;
        let params = [gender];

        if (req.query.max_age !== undefined && req.query.max_age !== '') {
            query += ` AND age <= ?`;
            params.push(parseInt(req.query.max_age));
        }
        if (req.query.min_age !== undefined && req.query.min_age !== '') {
            query += ` AND age >= ?`;
            params.push(parseInt(req.query.min_age));
        }

        query += ` ORDER BY id ASC LIMIT ?`;
        params.push(limit);

        const patients = await db.all(query, params);

        // Apply controlled randomization for OPD Bulk Entry excel pool
        const MALE_NAMES = ["MANISH", "ROHIT", "ARJUN", "RAHUL", "AMIT", "SURESH", "RAJESH", "VIKAS", "DEEPAK", "SANDEEP", "ANIL", "SUNIL", "VIJAY", "AJAY", "RAMESH", "MAHESH", "DINESH", "PRAKASH", "RAVI", "MUKESH", "ASHOK", "SANJAY", "RAJU", "VINOD", "PRAMOD", "SANTOSH", "SACHIN"];
        const FEMALE_NAMES = ["POOJA", "NEHA", "PRIYA", "KAVITA", "SUNITA", "ANITA", "REKHA", "MEENA", "GAYATRI", "URMILA", "RITA", "SITA", "GEETA", "LATA", "ASHA", "USHA", "MAMTA", "SAROJ", "KAMLA", "VIMLA", "KIRAN", "SUMAN", "POONAM", "SEEMA", "MEENAKSHI", "SUSHMA", "ARTI"];
        const GUARDIAN_NAMES = ["PANNALAL", "RAJESH", "MAHENDRA", "SURESH", "RAMESH", "RAM SWARUP", "SHYAM LAL", "ISHWAR SINGH", "RAJESH SHARMA", "MOHAN", "SOHAN", "GOVIND", "GOPAL", "HARI", "KISHAN", "OM PRAKASH", "SHIV", "SHANKAR", "BHAGWAN", "NARAYAN", "KRISHNA", "RAM", "LAKSHMAN", "BHARAT"];
        const LOCATIONS = ["Bhopal", "Sehore", "Indore", "Vidisha", "Raisen", "Hoshangabad", "Ujjain", "Dewas", "Ratlam", "Khandwa", "Burhanpur", "Mandsaur", "Neemuch", "Dhar", "Jhabua", "Khargone", "Barwani", "Rajgarh", "Shajapur", "Guna", "Ashoknagar", "Shivpuri", "Gwalior", "Morena"];
        const MALE_RELATIONS = ["S/O", "C/O"];
        const FEMALE_RELATIONS = ["D/O", "W/O", "C/O"];

        const getRandomItem = (arr) => arr[Math.floor(Math.random() * arr.length)];

        const randomizedPatients = patients.map(p => {
            let rp = { ...p };
            
            // Randomize Name and Title
            if (rp.gender === 'Male' || rp.gender === 'M') {
                rp.name_title = 'MR.';
                rp.patient_name = getRandomItem(MALE_NAMES);
                rp.guardian_relation = getRandomItem(MALE_RELATIONS);
            } else if (rp.gender === 'Female' || rp.gender === 'F') {
                rp.name_title = (rp.age && parseInt(rp.age) >= 20) ? 'MRS.' : 'MISS';
                rp.patient_name = getRandomItem(FEMALE_NAMES);
                rp.guardian_relation = getRandomItem(FEMALE_RELATIONS);
            }

            // Randomize Guardian Name and Location
            rp.guardian_name = getRandomItem(GUARDIAN_NAMES);
            rp.address = getRandomItem(LOCATIONS);
            rp.city = rp.address; // Keep city same as address for consistency
            
            return rp;
        });

        // If Excel pool has fewer rows than requested, seamlessly draw synthetic profiles from synthetic_patient_master
        if (randomizedPatients.length < limit) {
            const needed = limit - randomizedPatients.length;
            let synSql = `
                SELECT name_title, patient_name, age, age_unit, gender,
                       guardian_relation, guardian_name, address, city, state, phone
                FROM synthetic_patient_master
                WHERE gender = ?
            `;
            const synParams = [gender];
            if (req.query.max_age !== undefined && req.query.max_age !== '') {
                synSql += ` AND age <= ?`;
                synParams.push(parseInt(req.query.max_age));
            }
            if (req.query.min_age !== undefined && req.query.min_age !== '') {
                synSql += ` AND age >= ?`;
                synParams.push(parseInt(req.query.min_age));
            }
            synSql += ` ORDER BY RANDOM() LIMIT ?`;
            synParams.push(needed);

            const synRows = await db.all(synSql, synParams);
            for (const sp of synRows) {
                randomizedPatients.push({
                    id: null,
                    source_excel_sno: null,
                    name_title: sp.name_title,
                    patient_name: sp.patient_name,
                    age: sp.age,
                    age_unit: sp.age_unit || 'Years',
                    gender: sp.gender,
                    guardian_relation: sp.guardian_relation,
                    guardian_name: sp.guardian_name,
                    address: sp.address,
                    city: sp.city || 'Bhopal',
                    state: sp.state || 'MADHYA PRADESH',
                    phone: sp.phone || ''
                });
            }
        }

        res.json({ success: true, data: randomizedPatients });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Get OPD Bulk Configuration (Department-wise Diagnosis & Mapped Investigations)
app.get('/api/opd/bulk/config', async (req, res) => {
    try {
        const { department_id, unit } = req.query;
        if (!department_id) {
            return res.json({ success: false, error: "Missing department_id" });
        }

        let config = null;
        if (unit) {
            config = await db.get(`SELECT diagnosis, investigation_name, default_amount FROM opd_bulk_config WHERE department_id = ? AND unit = ?`, [department_id, unit]);
        }
        if (!config) {
            config = await db.get(`SELECT diagnosis, investigation_name, default_amount FROM opd_bulk_config WHERE department_id = ? LIMIT 1`, [department_id]);
        }

        const deptInvs = await db.all(`
            SELECT di.investigation_id, di.selection_percentage, di.classification,
                   COALESCE(di.custom_charge, im.standard_rate, 300) as charge,
                   im.test_code, im.test_name, im.category, im.sub_category, im.sample_type
            FROM opd_sim_dept_investigations di
            JOIN investigation_master im ON di.investigation_id = im.id
            WHERE di.department_id = ? AND di.enabled = 1 AND im.status = 'Active'
            ORDER BY di.selection_percentage DESC, im.id ASC
        `, [department_id]);

        const primaryInv = deptInvs.length > 0 ? deptInvs[0] : null;
        const diagnosis = (config && config.diagnosis) || 'General Clinical Evaluation';
        const investigationName = primaryInv
            ? primaryInv.test_name
            : ((config && config.investigation_name) || 'Complete Blood Count (CBC)');
        const testCode = primaryInv ? primaryInv.test_code : 'LAB-001';
        const amount = primaryInv
            ? primaryInv.charge
            : ((config && config.default_amount) || 350);

        const payloadData = {
            diagnosis,
            investigation_name: investigationName,
            inv_test_code: testCode,
            default_amount: amount,
            inv_amount: amount,
            investigations: deptInvs
        };

        res.json({
            success: true,
            diagnosis,
            investigation: investigationName,
            amount,
            investigations: deptInvs,
            data: payloadData
        });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Schedule Delayed OPD Investigation Billing (30 to 90 mins)
app.post('/api/opd/bulk/schedule_investigation', async (req, res) => {
    try {
        const { opd_number, uhid, investigation_name } = req.body;
        if (!opd_number || !uhid || !investigation_name) {
            return res.status(400).json({ success: false, message: "Missing required fields (opd_number, uhid, investigation_name)" });
        }

        // Delay between 30 and 90 mins (1800000 ms to 5400000 ms)
        const delayMs = Math.floor(Math.random() * (5400000 - 1800000 + 1) + 1800000);
        const scheduledTime = new Date(Date.now() + delayMs).toISOString();

        await db.run(`
            INSERT INTO opd_scheduled_tasks (task_type, opd_number, uhid, investigation_name, scheduled_time, status)
            VALUES (?, ?, ?, ?, ?, 'Pending')
        `, ['investigation_bill', opd_number, uhid, investigation_name, scheduledTime]);

        res.json({ success: true, message: "Investigation billing scheduled successfully", scheduledTime, delayMinutes: Math.round(delayMs / 60000) });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Background Worker to Process OPD Scheduled Investigation Tasks
setInterval(async () => {
    try {
        if (!db) return;
        const now = new Date().toISOString();
        const pendingTasks = await db.all(`SELECT id, opd_number, uhid, investigation_name FROM opd_scheduled_tasks WHERE status = 'Pending' AND scheduled_time <= ?`, [now]);

        for (const task of pendingTasks) {
            // Check if service already generated for this OPD visit to prevent duplicate billing
            const exists = await db.get(`SELECT id FROM opd_patient_services WHERE opd_number = ? AND service_name = ?`, [task.opd_number, task.investigation_name]);
            if (!exists) {
                let amount = 350;
                const configAmt = await db.get(`SELECT default_amount FROM opd_bulk_config WHERE investigation_name = ?`, [task.investigation_name]);
                if (configAmt && configAmt.default_amount) amount = configAmt.default_amount;

                await db.run(`
                    INSERT INTO opd_patient_services (opd_number, uhid, service_name, service_date, service_type, amount, paid_amount, status)
                    VALUES (?, ?, ?, date('now','localtime'), 'Investigation', ?, 0, 'Unpaid')
                `, [task.opd_number, task.uhid, task.investigation_name, amount]);
            }
            await db.run(`UPDATE opd_scheduled_tasks SET status = 'Completed' WHERE id = ?`, [task.id]);
        }
    } catch (e) {
        console.error("Error in OPD Scheduled Tasks Background Worker:", e);
    }
}, 60000); // Check every minute

// ============================================================
// OPD PERSISTENT BULK JOB QUEUE APIs
// ============================================================

// POST /api/opd/bulk_job/create — Create a new job with queue items
app.post('/api/opd/bulk_job/create', async (req, res) => {
    try {
        const { items } = req.body;
        if (!items || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ success: false, message: 'No items provided' });
        }

        const activeJob = await db.get(`SELECT id FROM opd_bulk_jobs WHERE status = 'Running' LIMIT 1`);
        if (activeJob) {
            return res.status(400).json({ success: false, message: 'A bulk job is currently running. Please stop it before creating a new queue.' });
        }

        // Cancel any existing non-completed job first
        await db.run(`UPDATE opd_bulk_jobs SET status = 'Stopped', updated_at = datetime('now') WHERE status IN ('Pending', 'Running')`);

        // Create new job
        const jobRes = await db.run(`INSERT INTO opd_bulk_jobs (status, created_at, updated_at) VALUES ('Pending', datetime('now'), datetime('now'))`);
        const jobId = jobRes.lastID;

        // Insert all queue items
        const stmt = await db.prepare(`
            INSERT INTO opd_bulk_queue_items (
                job_id, sno, patient_name, age, gender, guardian_name, guardian_relation,
                address, city, state, mobile, dept_id, dept_name, unit, visit_type,
                real_uhid, excel_id, excel_sno, diagnosis, investigation,
                inv_test_code, inv_amount, diag_enabled, inv_enabled, inv_tests_json, selected, status
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'Pending')
        `);

        for (const item of items) {
            const invFlag = (item.inv_enabled === false || item.inv_enabled === 0) ? 0 : 1;
            const invTestsJson = typeof item.inv_tests_json === 'string'
                ? item.inv_tests_json
                : JSON.stringify(Array.isArray(item.inv_tests) ? item.inv_tests : []);
            await stmt.run([
                jobId, item.sno, item.patient_name, item.age, item.gender,
                item.guardian_name || '', item.guardian_relation || '',
                item.address || '', item.city || 'Bhopal', item.state || 'MADHYA PRADESH',
                item.mobile || '', item.dept_id, item.dept_name, item.unit,
                item.visit_type || 'NEW', item.real_uhid || null,
                item.excel_id || null, item.excel_sno || null,
                '', item.investigation || '',
                item.inv_test_code || 'LAB-001', item.inv_amount || 300,
                invFlag,
                invFlag,
                invTestsJson,
                item.selected !== false ? 1 : 0
            ]);
        }
        await stmt.finalize();

        res.json({ success: true, job_id: jobId, total_items: items.length });
    } catch (e) {
        console.error('Error creating bulk job:', e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// POST /api/opd/bulk_job/update_item_selection — Sync investigation checkbox or row selection with backend
app.post('/api/opd/bulk_job/update_item_selection', async (req, res) => {
    try {
        const { item_id, job_id, sno, inv_enabled, selected } = req.body;
        let targetJobId = job_id;
        if (!item_id && !targetJobId) {
            const latestJob = await db.get(`SELECT id FROM opd_bulk_jobs WHERE status != 'Archived' ORDER BY id DESC LIMIT 1`);
            targetJobId = latestJob ? latestJob.id : null;
        }
        if (!item_id && (!targetJobId || sno === undefined)) {
            return res.status(400).json({ success: false, message: 'Missing item_id or sno' });
        }

        const updates = [];
        const params = [];
        if (inv_enabled !== undefined) {
            const flag = (inv_enabled === true || inv_enabled === 1 || inv_enabled === '1') ? 1 : 0;
            updates.push('inv_enabled = ?', 'diag_enabled = ?');
            params.push(flag, flag);
        }
        if (selected !== undefined) {
            const selFlag = (selected === true || selected === 1 || selected === '1') ? 1 : 0;
            updates.push('selected = ?');
            params.push(selFlag);
        }
        if (updates.length === 0) {
            return res.json({ success: true, changes: 0 });
        }

        updates.push(`updated_at = datetime('now')`);
        let sql = `UPDATE opd_bulk_queue_items SET ${updates.join(', ')} WHERE status = 'Pending' AND `;
        if (item_id) {
            sql += `id = ?`;
            params.push(item_id);
        } else {
            sql += `job_id = ? AND sno = ?`;
            params.push(targetJobId, sno);
        }
        const r = await db.run(sql, params);
        res.json({ success: true, changes: r.changes });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// POST /api/opd/bulk_job/run — Start or Resume the current Pending job
app.post('/api/opd/bulk_job/run', async (req, res) => {
    try {
        const job = await db.get(`SELECT id, status FROM opd_bulk_jobs WHERE status IN ('Pending', 'Stopped') ORDER BY id DESC LIMIT 1`);
        if (!job) {
            return res.status(400).json({ success: false, message: 'No pending job found. Please create a queue first.' });
        }
        await db.run(`UPDATE opd_bulk_jobs SET status = 'Running', updated_at = datetime('now') WHERE id = ?`, [job.id]);
        res.json({ success: true, job_id: job.id, message: 'Job started' });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// POST /api/opd/bulk_job/stop — Stop the currently running job
app.post('/api/opd/bulk_job/stop', async (req, res) => {
    try {
        const result = await db.run(`UPDATE opd_bulk_jobs SET status = 'Stopped', updated_at = datetime('now') WHERE status = 'Running'`);
        // Also un-stall any item stuck in 'Processing' state (e.g. if server crashed mid-item)
        await db.run(`UPDATE opd_bulk_queue_items SET status = 'Pending', updated_at = datetime('now') WHERE status = 'Processing'`);
        res.json({ success: true, message: 'Job stopped', changes: result.changes });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// POST /api/opd/bulk_job/reset — Delete all items and the job
app.post('/api/opd/bulk_job/reset', async (req, res) => {
    try {
        const activeJob = await db.get(`SELECT id FROM opd_bulk_jobs WHERE status = 'Running' LIMIT 1`);
        if (activeJob) {
            return res.status(400).json({ success: false, message: 'A bulk job is currently running. Please stop it first.' });
        }
        
        // Stop any running job first (safety fallback)
        await db.run(`UPDATE opd_bulk_jobs SET status = 'Stopped', updated_at = datetime('now') WHERE status = 'Running'`);
        // Delete all queue items and jobs
        await db.run(`DELETE FROM opd_bulk_queue_items`);
        await db.run(`DELETE FROM opd_bulk_jobs`);
        res.json({ success: true, message: 'Queue reset' });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// POST /api/opd/bulk_job/archive — Mark job as archived to clear UI
app.post('/api/opd/bulk_job/archive', async (req, res) => {
    try {
        await db.run(`UPDATE opd_bulk_jobs SET status = 'Archived', updated_at = datetime('now') WHERE status = 'Completed'`);
        res.json({ success: true, message: 'Queue archived' });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// GET /api/opd/bulk_job/status — Get current job status + all items
app.get('/api/opd/bulk_job/status', async (req, res) => {
    try {
        const job = await db.get(`SELECT * FROM opd_bulk_jobs WHERE status != 'Archived' ORDER BY id DESC LIMIT 1`);
        if (!job) {
            return res.json({ success: true, job: null, items: [] });
        }
        const items = await db.all(`SELECT * FROM opd_bulk_queue_items WHERE job_id = ? ORDER BY sno ASC`, [job.id]);
        const total = items.length;
        const completed = items.filter(i => i.status === 'Completed').length;
        const failed = items.filter(i => i.status === 'Failed').length;
        const pending = items.filter(i => i.status === 'Pending').length;
        res.json({ success: true, job, items, stats: { total, completed, failed, pending } });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// GET /api/opd/bulk_job/active — Check if there is an active (Running) job
app.get('/api/opd/bulk_job/active', async (req, res) => {
    try {
        const job = await db.get(`SELECT id, status FROM opd_bulk_jobs WHERE status IN ('Running', 'Pending') ORDER BY id DESC LIMIT 1`);
        res.json({ success: true, active: !!job, job: job || null });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ============================================================
// BACKGROUND WORKER — Persistent OPD Bulk Job Processor
// Runs every 3 seconds. Processes ONE item per tick.
// Investigation billing is always scheduled automatically.
// STOP = set job status to 'Stopped' via the API above.
// ============================================================
let bulkJobWorkerRunning = false;
let opdJobState = { jobId: null, startTime: null, initialProcessed: 0, lastProcessedTime: 0 };

setInterval(async () => {
    if (!db) return;
    if (bulkJobWorkerRunning) return; // Prevent overlapping ticks
    bulkJobWorkerRunning = true;
    try {
        // Find a Running job
        const job = await db.get(`SELECT id FROM opd_bulk_jobs WHERE status = 'Running' ORDER BY id DESC LIMIT 1`);
        if (!job) { bulkJobWorkerRunning = false; return; }

        // Strict 10-second real-time rate limit between OPDs
        if (Date.now() - opdJobState.lastProcessedTime < 10000) {
            bulkJobWorkerRunning = false;
            return;
        }

        

        // Atomically claim one Pending item for this job (prevents race conditions)
        const item = await db.get(`
            SELECT * FROM opd_bulk_queue_items
            WHERE job_id = ? AND status = 'Pending' AND selected = 1
            ORDER BY sno ASC LIMIT 1
        `, [job.id]);

        if (!item) {
            // No more pending items — mark job as Completed
            await db.run(`UPDATE opd_bulk_jobs SET status = 'Completed', updated_at = datetime('now') WHERE id = ?`, [job.id]);
            console.log(`[BulkJob] Job ${job.id} completed.`);
            bulkJobWorkerRunning = false;
            return;
        }

        // Mark item as Processing (atomic claim)
        await db.run(`UPDATE opd_bulk_queue_items SET status = 'Processing', updated_at = datetime('now') WHERE id = ? AND status = 'Pending'`, [item.id]);

        // Re-read to confirm we claimed it (race-condition safety)
        const claimed = await db.get(`SELECT * FROM opd_bulk_queue_items WHERE id = ? AND status = 'Processing'`, [item.id]);
        if (!claimed) { bulkJobWorkerRunning = false; return; }

        opdJobState.lastProcessedTime = Date.now();

        try {
            // Determine gender-based title
            const title = claimed.gender === 'Female' ? 'MS.' : 'MR.';
            const isRevisit = claimed.visit_type === 'REVISIT';

            // --- Validate Pediatrics Age Rule ---
            const isPediatrics = (claimed.dept_name || '').toLowerCase().includes('paediatric') ||
                                  (claimed.dept_name || '').toLowerCase().includes('pediatric') ||
                                  String(claimed.dept_id) === '3';
            const ageNum = parseInt(claimed.age) || 0;
            if (isPediatrics && ageNum >= 18) {
                await db.run(`UPDATE opd_bulk_queue_items SET status='Failed', error_message=?, updated_at=datetime('now') WHERE id=?`,
                    ['Pediatrics patients must be below 18 years of age.', claimed.id]);
                bulkJobWorkerRunning = false;
                return;
            }

            // --- Validate Ob/Gyn Gender Rule ---
            const isObGyn = (claimed.dept_name || '').toLowerCase().includes('obstetric') ||
                             (claimed.dept_name || '').toLowerCase().includes('gynaecolog') ||
                             (claimed.dept_name || '').toLowerCase().includes('gynecolog') ||
                             String(claimed.dept_id) === '4';
            if (isObGyn && (claimed.gender || '').toLowerCase() !== 'female') {
                await db.run(`UPDATE opd_bulk_queue_items SET status='Failed', error_message=?, updated_at=datetime('now') WHERE id=?`,
                    ['Obstetrics & Gynaecology is available only for Female patients.', claimed.id]);
                bulkJobWorkerRunning = false;
                return;
            }

            // --- Handle UHID (New vs Revisit) ---
            let uhid = isRevisit ? claimed.real_uhid : null;
            let existingPatient = null;
            if (uhid) {
                existingPatient = await db.get('SELECT uhid FROM patients WHERE uhid = ?', [uhid.trim()]);
            }

            await beginTx();

            if (!existingPatient) {
                // New patient registration
                uhid = await getNextUhidNumber();

                await db.run(`
                    INSERT INTO patients (
                        uhid, patient_category, patient_type, panel, source, name_title, patient_name,
                        gender, guardian_relation, guardian_name, city, address, state,
                        age, age_unit, phone, source_excel_sno
                    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                `, [
                    uhid, 'General', 'General', null, 'General', title, claimed.patient_name,
                    claimed.gender, claimed.guardian_relation || null, claimed.guardian_name || null,
                    claimed.city || 'Bhopal', claimed.address || null, claimed.state || 'MADHYA PRADESH',
                    claimed.age, 'Years', claimed.mobile || null, claimed.excel_sno || null
                ]);
            }

            // --- Generate OPD Number ---
            const opdNumber = await getNextOpdNumber();

            const invEnabled = claimed.inv_enabled !== undefined && claimed.inv_enabled !== null
                ? Number(claimed.inv_enabled) === 1
                : (claimed.diag_enabled !== undefined ? Number(claimed.diag_enabled) === 1 : true);
            const visitInvText = invEnabled ? (claimed.investigation || '') : '';

            await db.run(`
                INSERT INTO opd_visits (
                    opd_number, uhid, is_mlc, department_id, unit, doctor_id,
                    registration_fee, payment_mode, visit_date, visit_time,
                    diagnosis, investigation, source_type, visit_type
                ) VALUES (?,?,0,?,?,NULL,?,?,date('now','localtime'),time('now','localtime'),?,?,'EXCEL_BULK',?)
            `, [
                opdNumber, uhid, claimed.dept_id, claimed.unit,
                isRevisit ? '0' : '500', 'Cash',
                '', visitInvText, claimed.visit_type || 'NEW'
            ]);

            // Token number
            const tokenRes = await db.get('SELECT MAX(token_number) as max_token FROM opd_tokens WHERE date(created_at) = date("now") AND department_id = ?', [claimed.dept_id]);
            const tokenNumber = (tokenRes.max_token || 0) + 1;
            await db.run(`INSERT INTO opd_tokens (opd_number, uhid, department_id, doctor_id, token_number) VALUES (?,?,?,NULL,?)`,
                [opdNumber, uhid, claimed.dept_id, tokenNumber]);

            // Mark Excel patient as Registered
            if (claimed.excel_id || claimed.excel_sno) {
                try { await db.run(`UPDATE excel_patients SET status='Registered', uhid=? WHERE id=? OR source_excel_sno=?`,
                    [uhid, claimed.excel_id || null, claimed.excel_sno || null]); } catch(e) {}
            }

            await commitTx();

            // Mark item as Completed
            await db.run(`UPDATE opd_bulk_queue_items SET status='Completed', result_uhid=?, result_opd_number=?, updated_at=datetime('now') WHERE id=?`,
                [uhid, opdNumber, claimed.id]);

            // Trigger full simulation investigation pipeline (Billing -> Sample Collection -> Receiving -> Lab/Radiology Report)
            // ONLY if the queue item's Investigation checkbox is checked
            if (invEnabled && claimed.investigation && claimed.investigation !== '-' && claimed.investigation.trim() !== '') {
                try {
                    let parsedTests = [];
                    if (claimed.inv_tests_json) {
                        try { parsedTests = JSON.parse(claimed.inv_tests_json); } catch (_) { parsedTests = []; }
                    }
                    await opdSimEngine.scheduleBulkPatientInvestigations({
                        uhid,
                        opdNumber,
                        patientName: claimed.patient_name,
                        age: claimed.age,
                        gender: claimed.gender,
                        guardianRelation: claimed.guardian_relation,
                        guardianName: claimed.guardian_name,
                        address: claimed.address,
                        city: claimed.city,
                        state: claimed.state,
                        phone: claimed.mobile,
                        deptId: claimed.dept_id,
                        deptName: claimed.dept_name,
                        unit: claimed.unit,
                        visitType: claimed.visit_type || 'NEW',
                        investigations: parsedTests,
                        invNamesText: claimed.investigation,
                        invTestCode: claimed.inv_test_code || 'LAB-001',
                        invAmount: claimed.inv_amount || 300
                    });
                } catch(e) { console.error('[BulkJob] Failed to schedule simulation investigation pipeline:', e.message); }
            }

            console.log(`[BulkJob] Item ${claimed.id} (sno:${claimed.sno}) Completed → OPD: ${opdNumber}, UHID: ${uhid}`);

        } catch (itemErr) {
            await db.run(`ROLLBACK`).catch(() => {});
            console.error(`[BulkJob] Item ${claimed.id} Failed:`, itemErr.message);
            await db.run(`UPDATE opd_bulk_queue_items SET status='Failed', error_message=?, updated_at=datetime('now') WHERE id=?`,
                [itemErr.message, claimed.id]);
        }

    } catch (e) {
        console.error('[BulkJob] Worker error:', e.message);
    } finally {
        bulkJobWorkerRunning = false;
    }
}, 500); // Process queue with 0.5s precision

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

        await beginTx();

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

        // Insert Mail & Helpdesk detailed role-based permissions
        const mh = p.mail_helpdesk_permissions || {};
        const parentHasMh = (p.permissions || []).some(perm => perm.module_name === 'Mail & Helpdesk' && perm.has_permission);

        let canMail = 0, canIt = 0, canMaint = 0;
        let canItMy = 0, canMaintMy = 0;
        let canSupportIt = 0, canSupportMaint = 0;
        let isItMgr = 0, isMaintMgr = 0;

        if (parentHasMh) {
            canMail = mh.can_mail ? 1 : 0;
            const canItRaw = mh.can_it ? 1 : 0;
            const canMaintRaw = mh.can_maintenance ? 1 : 0;

            canItMy = canItRaw ? (mh.can_it_my !== undefined ? (mh.can_it_my ? 1 : 0) : 1) : 0;
            canSupportIt = canItRaw ? (mh.can_support_it ? 1 : 0) : 0;
            isItMgr = canItRaw ? (mh.is_it_manager ? 1 : 0) : 0;

            canMaintMy = canMaintRaw ? (mh.can_maint_my !== undefined ? (mh.can_maint_my ? 1 : 0) : 1) : 0;
            canSupportMaint = canMaintRaw ? (mh.can_support_maint ? 1 : 0) : 0;
            isMaintMgr = canMaintRaw ? (mh.is_maint_manager ? 1 : 0) : 0;

            // Rule 7 & 8: If all three ticket permissions under IT/Maintenance are NO, hide that section
            canIt = (canItRaw && (canItMy || canSupportIt || isItMgr)) ? 1 : 0;
            canMaint = (canMaintRaw && (canMaintMy || canSupportMaint || isMaintMgr)) ? 1 : 0;
        }

        // Rule 1: If Mail Access = NO: Block direct access to mail_helpdesk.html and its internal functionality.
        const hasEffectiveAccess = parentHasMh && canMail;
        const accessLevel = hasEffectiveAccess ? 'Granted' : 'No Access';
        const isHdAdmin = (parentHasMh && hasEffectiveAccess) ? (mh.is_helpdesk_admin ? 1 : 0) : 0;

        await db.run(`
            INSERT INTO user_mail_helpdesk_permissions (
                user_id, access_level, can_mail, can_it, can_it_my, can_maintenance, can_maint_my,
                can_support_it, can_support_maint,
                is_it_manager, is_maint_manager, is_helpdesk_admin, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(user_id) DO UPDATE SET
                access_level = excluded.access_level,
                can_mail = excluded.can_mail,
                can_it = excluded.can_it,
                can_it_my = excluded.can_it_my,
                can_maintenance = excluded.can_maintenance,
                can_maint_my = excluded.can_maint_my,
                can_support_it = excluded.can_support_it,
                can_support_maint = excluded.can_support_maint,
                is_it_manager = excluded.is_it_manager,
                is_maint_manager = excluded.is_maint_manager,
                is_helpdesk_admin = excluded.is_helpdesk_admin,
                updated_at = CURRENT_TIMESTAMP
        `, [userId, accessLevel, canMail, canIt, canItMy, canMaint, canMaintMy, canSupportIt, canSupportMaint, isItMgr, isMaintMgr, isHdAdmin]);

        await commitTx();
        res.json({ success: true, message: 'User created successfully', user_id: userId });

    } catch (err) {
        await rollbackTx();
        console.error(err);
        res.status(500).json({ success: false, message: 'Server error: ' + err.message });
    }
});


// Protect all Admin API routes with requireAdmin
app.use('/api/admin', requireAdmin(() => db));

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
        
        let mailHelpdeskPerms = await db.get('SELECT * FROM user_mail_helpdesk_permissions WHERE user_id = ?', [userId]);
        if (!mailHelpdeskPerms) {
            const hasParent = perms.some(p => p.module_name === 'Mail & Helpdesk' && p.has_permission === 1);
            mailHelpdeskPerms = {
                user_id: parseInt(userId, 10),
                access_level: hasParent ? 'Granted' : 'No Access',
                can_mail: hasParent ? 1 : 0,
                can_it: 0,
                can_it_my: 0,
                can_maintenance: 0,
                can_maint_my: 0,
                can_support_it: 0,
                can_support_maint: 0,
                is_it_manager: 0,
                is_maint_manager: 0,
                is_helpdesk_admin: 0
            };
        } else {
            if (mailHelpdeskPerms.can_it_my === undefined || mailHelpdeskPerms.can_it_my === null) {
                mailHelpdeskPerms.can_it_my = mailHelpdeskPerms.can_it ? 1 : 0;
            }
            if (mailHelpdeskPerms.can_maint_my === undefined || mailHelpdeskPerms.can_maint_my === null) {
                mailHelpdeskPerms.can_maint_my = mailHelpdeskPerms.can_maintenance ? 1 : 0;
            }
        }

        res.json({ success: true, user, permissions: perms, laboratory: lab, mail_helpdesk_permissions: mailHelpdeskPerms });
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
        
        await beginTx();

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

        // Update Mail & Helpdesk permissions
        const mh = p.mail_helpdesk_permissions || {};
        const parentHasMh = (p.permissions || []).some(perm => perm.module_name === 'Mail & Helpdesk' && perm.has_permission);

        let canMail = 0, canIt = 0, canMaint = 0;
        let canItMy = 0, canMaintMy = 0;
        let canSupportIt = 0, canSupportMaint = 0;
        let isItMgr = 0, isMaintMgr = 0;

        const currentPermRow = await db.get('SELECT * FROM user_mail_helpdesk_permissions WHERE user_id = ?', [userId]);

        if (parentHasMh) {
            canMail = mh.can_mail !== undefined ? (mh.can_mail ? 1 : 0) : 0;
            const canItRaw = mh.can_it !== undefined ? (mh.can_it ? 1 : 0) : 0;
            const canMaintRaw = mh.can_maintenance !== undefined ? (mh.can_maintenance ? 1 : 0) : 0;

            canItMy = canItRaw ? (mh.can_it_my !== undefined ? (mh.can_it_my ? 1 : 0) : (currentPermRow?.can_it_my ?? 1)) : 0;
            canSupportIt = canItRaw ? (mh.can_support_it !== undefined ? (mh.can_support_it ? 1 : 0) : (currentPermRow?.can_support_it || 0)) : 0;
            isItMgr = canItRaw ? (mh.is_it_manager !== undefined ? (mh.is_it_manager ? 1 : 0) : (currentPermRow?.is_it_manager || 0)) : 0;

            canMaintMy = canMaintRaw ? (mh.can_maint_my !== undefined ? (mh.can_maint_my ? 1 : 0) : (currentPermRow?.can_maint_my ?? 1)) : 0;
            canSupportMaint = canMaintRaw ? (mh.can_support_maint !== undefined ? (mh.can_support_maint ? 1 : 0) : (currentPermRow?.can_support_maint || 0)) : 0;
            isMaintMgr = canMaintRaw ? (mh.is_maint_manager !== undefined ? (mh.is_maint_manager ? 1 : 0) : (currentPermRow?.is_maint_manager || 0)) : 0;

            // Rule 7 & 8: If all three ticket permissions under IT/Maintenance are NO, hide that section
            canIt = (canItRaw && (canItMy || canSupportIt || isItMgr)) ? 1 : 0;
            canMaint = (canMaintRaw && (canMaintMy || canSupportMaint || isMaintMgr)) ? 1 : 0;
        }

        // Rule 1: If Mail Access = NO: Block direct access to mail_helpdesk.html and its internal functionality.
        const hasEffectiveAccess = parentHasMh && canMail;
        const accessLevel = hasEffectiveAccess ? 'Granted' : 'No Access';

        const targetUser = await db.get('SELECT authentication FROM users WHERE id = ?', [userId]);
        const targetIsAdmin = targetUser && (targetUser.authentication || '').toLowerCase().includes('admin');
        const isHdAdmin = (parentHasMh && hasEffectiveAccess) ? (mh.is_helpdesk_admin !== undefined ? (mh.is_helpdesk_admin ? 1 : 0) : (targetIsAdmin ? 1 : (currentPermRow?.is_helpdesk_admin || 0))) : 0;

        await db.run(`
            INSERT INTO user_mail_helpdesk_permissions (
                user_id, access_level, can_mail, can_it, can_it_my, can_maintenance, can_maint_my,
                can_support_it, can_support_maint,
                is_it_manager, is_maint_manager, is_helpdesk_admin, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(user_id) DO UPDATE SET
                access_level = excluded.access_level,
                can_mail = excluded.can_mail,
                can_it = excluded.can_it,
                can_it_my = excluded.can_it_my,
                can_maintenance = excluded.can_maintenance,
                can_maint_my = excluded.can_maint_my,
                can_support_it = excluded.can_support_it,
                can_support_maint = excluded.can_support_maint,
                is_it_manager = excluded.is_it_manager,
                is_maint_manager = excluded.is_maint_manager,
                is_helpdesk_admin = excluded.is_helpdesk_admin,
                updated_at = CURRENT_TIMESTAMP
        `, [userId, accessLevel, canMail, canIt, canItMy, canMaint, canMaintMy, canSupportIt, canSupportMaint, isItMgr, isMaintMgr, isHdAdmin]);

        await commitTx();
        res.json({ success: true, message: 'User details updated successfully.' });

    } catch (err) {
        await rollbackTx();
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


// ==========================================
// DASHBOARD STATS API
// ==========================================
app.get('/api/dashboard/stats', async (req, res) => {
    try {
        const queryDate = req.query.date || new Date().toISOString().split('T')[0];
        
        // Resolve caller permissions authoritatively
        const user = await resolveUserAndPermissions(db, req);
        const perms = user ? user.permissions : {};

        // 1. Total OPD Stats (only if OPD is permitted)
        let opdStats = { new_male: 0, new_female: 0, old_male: 0, old_female: 0, emergency: 0, total: 0 };
        if (perms['OPD']) {
            const opdQuery = `
                SELECT 
                    SUM(CASE WHEN f.first_visit = date(v.visit_date) AND p.gender = 'Male' THEN 1 ELSE 0 END) as new_male,
                    SUM(CASE WHEN f.first_visit = date(v.visit_date) AND p.gender = 'Female' THEN 1 ELSE 0 END) as new_female,
                    SUM(CASE WHEN f.first_visit != date(v.visit_date) AND p.gender = 'Male' THEN 1 ELSE 0 END) as old_male,
                    SUM(CASE WHEN f.first_visit != date(v.visit_date) AND p.gender = 'Female' THEN 1 ELSE 0 END) as old_female,
                    SUM(CASE WHEN d.name LIKE '%Emergency%' THEN 1 ELSE 0 END) as emergency,
                    COUNT(v.opd_number) as total
                FROM opd_visits v
                JOIN patients p ON v.uhid = p.uhid
                JOIN departments d ON v.department_id = d.id
                JOIN (
                    SELECT uhid, MIN(date(visit_date)) as first_visit
                    FROM opd_visits
                    GROUP BY uhid
                ) f ON f.uhid = v.uhid
                WHERE date(v.visit_date) = date(?)
            `;
            const row = await db.get(opdQuery, [queryDate]);
            if (row) {
                opdStats = {
                    new_male: row.new_male || 0,
                    new_female: row.new_female || 0,
                    old_male: row.old_male || 0,
                    old_female: row.old_female || 0,
                    emergency: row.emergency || 0,
                    total: row.total || 0
                };
            }
        }

        // 2. Admissions and Discharges (only if IPD is permitted)
        let admTotal = 0;
        let disTotal = 0;
        let birthStats = { lscs: 0, nd: 0, total: 0 };
        if (perms['IPD']) {
            const adm = await db.get(`SELECT COUNT(*) as total FROM ipd_admissions WHERE date(admission_date) = date(?)`, [queryDate]);
            const dis = await db.get(`SELECT COUNT(*) as total FROM ipd_admissions WHERE status = 'Discharged' AND date(discharge_date) = date(?)`, [queryDate]);
            admTotal = adm?.total || 0;
            disTotal = dis?.total || 0;
        }

        // 3. Deaths (OPD death registrations)
        let deathTotal = 0;
        if (perms['OPD']) {
            const death = await db.get(`SELECT COUNT(*) as total FROM opd_death_registrations WHERE date(death_date) = date(?)`, [queryDate]);
            deathTotal = death?.total || 0;
        }

        // 4. Lab Tests (only if Laboratory is permitted)
        let labData = [];
        if (perms['Laboratory']) {
            const labQuery = `
                SELECT service_name, COUNT(*) as count 
                FROM (
                    SELECT service_name FROM opd_patient_services WHERE date(service_date) = date(?) AND (service_type = 'Lab' OR service_name LIKE '%Pathology%' OR service_name LIKE '%ology%')
                    UNION ALL
                    SELECT service_name FROM ipd_patient_services WHERE date(service_date) = date(?) AND (service_type = 'Lab' OR service_name LIKE '%Pathology%' OR service_name LIKE '%ology%')
                )
                GROUP BY service_name
            `;
            labData = await db.all(labQuery, [queryDate, queryDate]);
        }

        // 5. Radiology Tests (only if Radiology is permitted)
        let radData = [];
        if (perms['Radiology']) {
            const radQuery = `
                SELECT service_name, COUNT(*) as count 
                FROM (
                    SELECT service_name FROM opd_patient_services WHERE date(service_date) = date(?) AND (service_type = 'Radiology' OR service_name LIKE '%X-Ray%' OR service_name LIKE '%Scan%' OR service_name LIKE '%MRI%' OR service_name LIKE '%Ultrasound%')
                    UNION ALL
                    SELECT service_name FROM ipd_patient_services WHERE date(service_date) = date(?) AND (service_type = 'Radiology' OR service_name LIKE '%X-Ray%' OR service_name LIKE '%Scan%' OR service_name LIKE '%MRI%' OR service_name LIKE '%Ultrasound%')
                )
                GROUP BY service_name
            `;
            radData = await db.all(radQuery, [queryDate, queryDate]);
        }

        res.json({
            success: true,
            opd: opdStats,
            admissions: admTotal,
            discharges: disTotal,
            births: birthStats,
            deaths: deathTotal,
            labTests: labData,
            radiologyTests: radData
        });
    } catch (err) {
        console.error("Dashboard API Error:", err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// (RIS Radiology & Ultrasound API routes are defined in the canonical section below)

// Start Server

app.listen(PORT, () => {
    console.log(`\n=================================================`);
    console.log(`🚀 HIMS Server is running on http://localhost:${PORT}`);
    console.log(`=================================================\n`);
});


// ============================================================
// IPD BULK JOB APIs
// ============================================================

app.post('/api/ipd/bulk_job/create', async (req, res) => {
    try {
        const { items } = req.body;
        if (!items || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ success: false, message: 'No items to process' });
        }

        const activeJob = await db.get(`SELECT id FROM ipd_bulk_jobs WHERE status = 'Running' LIMIT 1`);
        if (activeJob) {
            return res.status(400).json({ success: false, message: 'An IPD bulk job is currently running. Please stop it before creating a new queue.' });
        }

        await beginTx();
        // Supersede previous unstarted/stopped queues so re-creating doesn't collide cleanly
        await db.run(`UPDATE ipd_bulk_jobs SET status = 'Archived', updated_at = datetime('now') WHERE status IN ('Pending', 'Stopped')`);

        const validatedItems = [];
        const rejectedItems = [];
        const seenOpds = new Set();
        const seenUhids = new Set();

        for (const item of items) {
            const uhid = item.uhid ? String(item.uhid).trim() : '';
            const opdNumber = item.opd_number ? String(item.opd_number).trim() : '';

            if (!opdNumber) {
                rejectedItems.push({ sno: item.sno, uhid, reason: 'Missing OPD Registration Number.' });
                continue;
            }
            if (seenOpds.has(opdNumber) || (uhid && seenUhids.has(uhid))) {
                rejectedItems.push({ sno: item.sno, uhid, opd_number: opdNumber, reason: 'Duplicate patient/OPD Number in submitted IPD queue.' });
                continue;
            }

            const check = await validateTodayDummyOpdForIpd({ opdNumber, uhid });
            if (!check.valid) {
                rejectedItems.push({ sno: item.sno, uhid, opd_number: opdNumber, reason: check.reason });
                continue;
            }

            seenOpds.add(opdNumber);
            seenUhids.add(uhid);
            validatedItems.push({
                ...item,
                uhid: check.record.uhid,
                opd_number: check.record.opd_number,
                opd_visit_date: check.record.visit_date
            });
        }

        if (rejectedItems.length > 0) {
            await rollbackTx();
            return res.status(400).json({
                success: false,
                message: `Rejected ${rejectedItems.length} ineligible patient(s): ${rejectedItems[0].reason}`,
                rejected_items: rejectedItems
            });
        }

        const jobRes = await db.run(`INSERT INTO ipd_bulk_jobs (status) VALUES ('Pending')`);
        const jobId = jobRes.lastID;

        for (const item of validatedItems) {
            await db.run(`
                INSERT INTO ipd_bulk_queue_items 
                (job_id, sno, patient_name, age, gender, dept_id, dept_name, unit, uhid, opd_number, opd_visit_date, doctor_id, diagnosis, investigation, diag_enabled, inv_enabled, selected, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                jobId, item.sno, item.patient_name, item.age, item.gender, item.dept_id, item.dept_name, item.unit,
                item.uhid, item.opd_number, item.opd_visit_date,
                item.doctor_id, item.diagnosis, item.investigation, item.diag_enabled ? 1 : 0, item.inv_enabled ? 1 : 0,
                item.selected ? 1 : 0, item.selected ? 'Pending' : 'Skipped'
            ]);
        }
        await commitTx();
        res.json({ success: true, job_id: jobId, total_items: validatedItems.length });
    } catch (e) {
        await rollbackTx();
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/ipd/bulk_job/run', async (req, res) => {
    try {
        const job = await db.get(`SELECT id FROM ipd_bulk_jobs WHERE status IN ('Pending', 'Stopped') ORDER BY id DESC LIMIT 1`);
        if (!job) return res.json({ success: false, message: 'No valid job to run' });
        await db.run(`UPDATE ipd_bulk_jobs SET status = 'Running', updated_at = datetime('now') WHERE id = ?`, [job.id]);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/ipd/bulk_job/stop', async (req, res) => {
    try {
        await db.run(`UPDATE ipd_bulk_jobs SET status = 'Stopped', updated_at = datetime('now') WHERE status = 'Running'`);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/ipd/bulk_job/reset', async (req, res) => {
    try {
        await beginTx();
        const activeJob = await db.get(`SELECT id FROM ipd_bulk_jobs WHERE status = 'Running' LIMIT 1`);
        if (activeJob) {
            await rollbackTx();
            return res.status(400).json({ success: false, message: 'A bulk job is currently running. Please stop it first.' });
        }
        await db.run(`DELETE FROM ipd_bulk_queue_items WHERE job_id IN (SELECT id FROM ipd_bulk_jobs WHERE status != 'Archived')`);
        await db.run(`DELETE FROM ipd_bulk_jobs WHERE status != 'Archived'`);
        await commitTx();
        res.json({ success: true });
    } catch (e) {
        await rollbackTx();
        console.error("IPD RESET ERROR:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/ipd/bulk_job/archive', async (req, res) => {
    try {
        await db.run(`UPDATE ipd_bulk_jobs SET status = 'Archived' WHERE status IN ('Completed', 'Stopped')`);
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

app.get('/api/ipd/bulk_job/status', async (req, res) => {
    try {
        const job = await db.get(`SELECT * FROM ipd_bulk_jobs WHERE status != 'Archived' ORDER BY id DESC LIMIT 1`);
        if (!job) return res.json({ success: true, exists: false });
        const items = await db.all(`SELECT * FROM ipd_bulk_queue_items WHERE job_id = ? ORDER BY sno ASC`, [job.id]);
        res.json({ success: true, exists: true, job, items });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

app.get('/api/ipd/bulk_job/active', async (req, res) => {
    try {
        const job = await db.get(`SELECT * FROM ipd_bulk_jobs WHERE status = 'Running' ORDER BY id DESC LIMIT 1`);
        res.json({ success: true, active: !!job });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ============================================================
// BACKGROUND WORKER — Persistent IPD Bulk Job Processor
// Rate limit: 20/hour -> floor(elapsedMs / 3600000 * 20)
// ============================================================
let ipdBulkJobWorkerRunning = false;
let ipdJobStateBg = { jobId: null, startTime: null, initialProcessed: 0 };

setInterval(async () => {
    if (!db) return;
    if (ipdBulkJobWorkerRunning) return;
    ipdBulkJobWorkerRunning = true;
    try {
        const job = await db.get(`SELECT id FROM ipd_bulk_jobs WHERE status = 'Running' ORDER BY id DESC LIMIT 1`);
        if (!job) { ipdBulkJobWorkerRunning = false; return; }

        if (ipdJobStateBg.jobId !== job.id) {
            const processedRes = await db.get(`SELECT COUNT(*) as count FROM ipd_bulk_queue_items WHERE job_id = ? AND status IN ('Completed', 'Failed')`, [job.id]);
            ipdJobStateBg = {
                jobId: job.id,
                startTime: Date.now(),
                initialProcessed: processedRes.count || 0
            };
        }

        const elapsedMs = Date.now() - ipdJobStateBg.startTime;
        const allowedCount = Math.floor(elapsedMs / 3600000 * 20); // NO +1 for IPD as per user
        
        const currentProcessedRes = await db.get(`SELECT COUNT(*) as count FROM ipd_bulk_queue_items WHERE job_id = ? AND status IN ('Completed', 'Failed')`, [job.id]);
        const totalProcessed = currentProcessedRes.count || 0;
        const processedInThisRun = totalProcessed - ipdJobStateBg.initialProcessed;

        if (processedInThisRun >= allowedCount) {
            ipdBulkJobWorkerRunning = false;
            return;
        }

        const item = await db.get(`
            SELECT * FROM ipd_bulk_queue_items
            WHERE job_id = ? AND status = 'Pending' AND selected = 1
            ORDER BY sno ASC LIMIT 1
        `, [job.id]);

        if (!item) {
            await db.run(`UPDATE ipd_bulk_jobs SET status = 'Completed', updated_at = datetime('now') WHERE id = ?`, [job.id]);
            ipdBulkJobWorkerRunning = false;
            return;
        }

        await db.run(`UPDATE ipd_bulk_queue_items SET status = 'Processing', updated_at = datetime('now') WHERE id = ? AND status = 'Pending'`, [item.id]);
        
        const claimed = await db.get(`SELECT * FROM ipd_bulk_queue_items WHERE id = ? AND status = 'Processing'`, [item.id]);
        if (!claimed) { ipdBulkJobWorkerRunning = false; return; }

        try {
            await beginTx();

            // Strictly validate OPD registration date (today), OPD number, dummy origin, and no prior admission
            const check = await validateTodayDummyOpdForIpd({
                opdNumber: claimed.opd_number,
                uhid: claimed.uhid,
                allowItemId: claimed.id,
                allowJobId: job.id
            });
            if (!check.valid) {
                throw new Error(check.reason);
            }

            // Generate next unique IPD number using existing HIMS generator
            const ipd_number = await getNextIPDNumber();

            await db.run(`
                INSERT INTO ipd_admissions (ipd_number, uhid, opd_number, department_id, doctor_id, ward, bed_number, unit, provisional_diagnosis, source_type, is_simulated, admission_date)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now', 'localtime'))
            `, [ipd_number, check.record.uhid, check.record.opd_number, claimed.dept_id, claimed.doctor_id, 'General Ward', 'AutoBed-' + Math.floor(Math.random() * 999), claimed.unit || null, claimed.diagnosis || null, 'EXCEL_BULK']);

            if (claimed.diagnosis) {
                await db.run(`
                    INSERT INTO emr_icd_diagnosis (ipd_number, final_diagnosis)
                    VALUES (?, ?)
                `, [ipd_number, claimed.diagnosis]);
            }

            await db.run(`UPDATE ipd_bulk_queue_items SET status='Completed', result_ipd_number=?, updated_at=datetime('now') WHERE id=?`, [ipd_number, claimed.id]);
            await commitTx();
            
            // Schedule investigation if needed (outside transaction)
            if (claimed.inv_enabled && claimed.investigation) {
                // Fetch patient data for scheduling
                const patient = await db.get('SELECT * FROM patients WHERE uhid = ?', [claimed.uhid]);
                if (patient) {
                    const amt = 300; // Default amount
                    await db.run(`
                        INSERT INTO patient_billing (uhid, patient_name, type, reference_number, department_id, doctor_id, amount, paid_amount, status)
                        VALUES (?, ?, 'INVESTIGATION', ?, ?, ?, ?, 0, 'Unpaid')
                    `, [claimed.uhid, patient.patient_name, ipd_number, claimed.dept_id, claimed.doctor_id, amt]);
                }
            }
            
        } catch (itemErr) {
            await rollbackTx();
            await db.run(`UPDATE ipd_bulk_queue_items SET status='Failed', error_message=?, updated_at=datetime('now') WHERE id=?`, [itemErr.message, claimed.id]);
        }
    } catch (e) {
        console.error('[IPDBulkJob] Worker error:', e.message);
    } finally {
        ipdBulkJobWorkerRunning = false;
    }
}, 1000);

// ==========================================
// RADIOLOGY / RIS MODULE ENDPOINTS
// ==========================================

// ===============================================================
// RADIOLOGY / RIS MODULE AUTHORIZATION GUARDS
// ===============================================================
app.use('/api/ris', requirePermission(() => db, 'Radiology'));
app.use('/api/ris', (req, res, next) => {
    if (['POST'].includes(req.method) && req.user && !req.user.permissions['Save']) {
        return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Save' permission in Radiology." });
    }
    if (['PUT', 'PATCH'].includes(req.method) && req.user && !req.user.permissions['Edit']) {
        return res.status(403).json({ success: false, message: "Access Denied: You do not have 'Edit' permission in Radiology." });
    }
    next();
});

// Get next R. No. (Radiology Report Number)
app.get('/api/ris/next-report-no', async (req, res) => {
    try {
        const modality = (req.query.modality || 'XR').toUpperCase();
        const prefix = modality.startsWith('XR') ? 'XR' : modality.substring(0, 3);
        const yr = new Date().getFullYear();
        
        await db.run(`CREATE TABLE IF NOT EXISTS ris_reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            report_no TEXT UNIQUE,
            modality TEXT,
            patient_from TEXT,
            cr_no TEXT,
            uhid TEXT,
            report_date TEXT,
            report_time TEXT,
            patient_name TEXT,
            guardian_name TEXT,
            ip_no TEXT,
            address TEXT,
            state TEXT,
            room_no TEXT,
            age TEXT,
            sex TEXT,
            contact TEXT,
            source TEXT,
            ref_by TEXT,
            dept TEXT,
            cons_by TEXT,
            study_name TEXT,
            group_name TEXT,
            findings TEXT,
            impression TEXT,
            status TEXT DEFAULT 'Completed',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            created_by TEXT
        )`);

        const lastRow = await db.get("SELECT report_no FROM ris_reports WHERE report_no LIKE ? ORDER BY id DESC LIMIT 1", [`${prefix}-${yr}-%`]);
        let nextSeq = 1;
        if (lastRow && lastRow.report_no) {
            const parts = lastRow.report_no.split('-');
            if (parts.length === 3) {
                const parsed = parseInt(parts[2], 10);
                if (!isNaN(parsed)) nextSeq = parsed + 1;
            }
        }
        const reportNo = `${prefix}-${yr}-${String(nextSeq).padStart(5, '0')}`;
        res.json({ success: true, report_no: reportNo });
    } catch (err) {
        console.error("Error generating RIS report number:", err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// Search Patient for RIS by Bill No / OPD No / IPD No / UHID / Mobile
app.get('/api/ris/search-patient', async (req, res) => {
    try {
        const query = (req.query.query || '').trim();
        if (!query) return res.json({ success: false, message: 'Query parameter required' });

        let patient = null;
        let activeIpd = null;
        let opdInfo = null;

        // 1. Search in opd_patient_services (OPD Investigation / Service Bill No / OPD No)
        const opdService = await db.get(`
            SELECT s.*, p.patient_name, p.guardian_name, p.age, p.gender as sex, p.phone as contact, p.address, p.state, p.area_village, p.source
            FROM opd_patient_services s
            LEFT JOIN patients p ON s.uhid = p.uhid
            WHERE s.id = ? OR s.opd_number = ? OR s.uhid = ?
            ORDER BY s.id DESC LIMIT 1
        `, [query, query, query]);

        // 2. Search in ipd_patient_services (IPD Investigation / Service Bill No / IPD No)
        const ipdService = await db.get(`
            SELECT s.*, p.patient_name, p.guardian_name, p.age, p.gender as sex, p.phone as contact, p.address, p.state, p.area_village, p.source,
                   a.ward, a.bed_number, a.department_id, a.doctor_id, a.status as ipd_status
            FROM ipd_patient_services s
            LEFT JOIN patients p ON s.uhid = p.uhid
            LEFT JOIN ipd_admissions a ON s.ipd_number = a.ipd_number
            WHERE s.id = ? OR s.ipd_number = ? OR s.uhid = ?
            ORDER BY s.id DESC LIMIT 1
        `, [query, query, query]);

        // 3. Search directly in opd_visits
        opdInfo = await db.get(`
            SELECT v.opd_number, v.uhid, v.unit, v.created_at,
                   d.name as dept_name, doc.name as doctor_name,
                   p.patient_name, p.guardian_name, p.age, p.gender as sex, p.phone as contact, p.address, p.state, p.area_village, p.source
            FROM opd_visits v
            LEFT JOIN patients p ON v.uhid = p.uhid
            LEFT JOIN departments d ON v.department_id = d.id
            LEFT JOIN doctors doc ON v.doctor_id = doc.id
            WHERE v.opd_number = ? OR v.uhid = ?
            ORDER BY v.created_at DESC LIMIT 1
        `, [query, query]);

        // 4. Search in ipd_admissions directly
        activeIpd = await db.get(`
            SELECT a.ipd_number, a.uhid, a.ward, a.bed_number, a.unit, a.status as ipd_status,
                   d.name as dept_name, doc.name as doctor_name,
                   p.patient_name, p.guardian_name, p.age, p.gender as sex, p.phone as contact, p.address, p.state, p.area_village, p.source
            FROM ipd_admissions a
            LEFT JOIN patients p ON a.uhid = p.uhid
            LEFT JOIN departments d ON a.department_id = d.id
            LEFT JOIN doctors doc ON a.doctor_id = doc.id
            WHERE a.ipd_number = ? OR a.uhid = ?
            ORDER BY a.created_at DESC LIMIT 1
        `, [query, query]);

        // 5. Search in patients table directly (by UHID, Phone, Name)
        if (!opdService && !ipdService && !opdInfo && !activeIpd) {
            patient = await db.get(`
                SELECT uhid, patient_name, guardian_name, age, gender as sex, phone as contact, address, state, area_village, source
                FROM patients
                WHERE uhid = ? OR phone = ? OR patient_name LIKE ?
                ORDER BY created_at DESC LIMIT 1
            `, [query, query, `%${query}%`]);
        }

        // Determine target UHID
        const targetUhid = (opdService && opdService.uhid) || 
                           (ipdService && ipdService.uhid) || 
                           (activeIpd && activeIpd.uhid) || 
                           (opdInfo && opdInfo.uhid) || 
                           (patient && patient.uhid);

        if (!targetUhid) {
            return res.json({ success: false, message: 'No patient record found for: ' + query });
        }

        // Fetch master patient record if needed
        const masterPatient = await db.get(`SELECT * FROM patients WHERE uhid = ?`, [targetUhid]) || {};

        // Check if patient currently has an active admission in IPD
        const currentIpd = await db.get(`
            SELECT a.ipd_number, a.ward, a.bed_number, a.unit, a.status,
                   d.name as dept_name, doc.name as doctor_name
            FROM ipd_admissions a
            LEFT JOIN departments d ON a.department_id = d.id
            LEFT JOIN doctors doc ON a.doctor_id = doc.id
            WHERE a.uhid = ? AND (a.status = 'Admitted' OR a.discharge_date IS NULL)
            ORDER BY a.created_at DESC LIMIT 1
        `, [targetUhid]);

        // If no active IPD, check any IPD admission
        const anyIpd = currentIpd || await db.get(`
            SELECT a.ipd_number, a.ward, a.bed_number, a.unit, a.status,
                   d.name as dept_name, doc.name as doctor_name
            FROM ipd_admissions a
            LEFT JOIN departments d ON a.department_id = d.id
            LEFT JOIN doctors doc ON a.doctor_id = doc.id
            WHERE a.uhid = ?
            ORDER BY a.created_at DESC LIMIT 1
        `, [targetUhid]);

        // Fetch latest OPD visit if available
        const latestOpd = opdInfo || await db.get(`
            SELECT v.opd_number, v.unit, d.name as dept_name, doc.name as doctor_name
            FROM opd_visits v
            LEFT JOIN departments d ON v.department_id = d.id
            LEFT JOIN doctors doc ON v.doctor_id = doc.id
            WHERE v.uhid = ?
            ORDER BY v.created_at DESC LIMIT 1
        `, [targetUhid]);

        // Determine whether patient is IPD or OPD:
        // If query was an IPD bill or patient is currently Admitted in IPD => 'IPD', else => 'OPD'
        let patientFrom = 'OPD';
        if (ipdService || (currentIpd && currentIpd.status === 'Admitted')) {
            patientFrom = 'IPD';
        } else if (anyIpd && (!latestOpd || anyIpd.ipd_number === query)) {
            patientFrom = 'IPD';
        }

        // Bill / Reference number
        let billNo = query;
        if (opdService) billNo = opdService.id;
        else if (ipdService) billNo = ipdService.id;

        const resolvedDept = (patientFrom === 'IPD' && anyIpd && anyIpd.dept_name) ? anyIpd.dept_name : ((latestOpd && latestOpd.dept_name) || 'General Medicine');
        const resolvedDoctor = (patientFrom === 'IPD' && anyIpd && anyIpd.doctor_name) ? anyIpd.doctor_name : ((latestOpd && latestOpd.doctor_name) || '');

        res.json({
            success: true,
            patient: {
                bill_no: billNo,
                uhid: targetUhid,
                cr_no: targetUhid,
                patient_from: patientFrom,
                name: masterPatient.patient_name || (opdInfo && opdInfo.patient_name) || (activeIpd && activeIpd.patient_name) || '',
                guardian: masterPatient.guardian_name || '',
                ip_no: (patientFrom === 'IPD' && anyIpd) ? anyIpd.ipd_number : '',
                room_no: (patientFrom === 'IPD' && anyIpd) ? `${anyIpd.ward || ''} / ${anyIpd.bed_number || ''}`.trim() : '',
                age: masterPatient.age || '',
                sex: masterPatient.gender || '',
                contact: masterPatient.phone || '',
                address: masterPatient.address || masterPatient.area_village || '',
                state: masterPatient.state || 'Madhya Pradesh',
                source: masterPatient.source || 'Hospital Direct',
                dept: resolvedDept,
                ref_by: resolvedDoctor
            }
        });
    } catch (err) {
        console.error("Error in RIS patient search:", err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// Save or Update Radiology Report
app.post('/api/ris/reports', async (req, res) => {
    try {
        const d = req.body;
        if (!d.report_no) {
            return res.status(400).json({ success: false, message: 'Report Number is required' });
        }

        await db.run(`CREATE TABLE IF NOT EXISTS ris_reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            report_no TEXT UNIQUE,
            modality TEXT,
            patient_from TEXT,
            cr_no TEXT,
            uhid TEXT,
            report_date TEXT,
            report_time TEXT,
            patient_name TEXT,
            guardian_name TEXT,
            ip_no TEXT,
            address TEXT,
            state TEXT,
            room_no TEXT,
            age TEXT,
            sex TEXT,
            contact TEXT,
            source TEXT,
            ref_by TEXT,
            dept TEXT,
            cons_by TEXT,
            study_name TEXT,
            group_name TEXT,
            findings TEXT,
            impression TEXT,
            clinical_history TEXT,
            protocol TEXT,
            advice TEXT,
            status TEXT DEFAULT 'Completed',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            created_by TEXT
        )`);

        try { await db.run('ALTER TABLE ris_reports ADD COLUMN clinical_history TEXT'); } catch(e){}
        try { await db.run('ALTER TABLE ris_reports ADD COLUMN protocol TEXT'); } catch(e){}
        try { await db.run('ALTER TABLE ris_reports ADD COLUMN advice TEXT'); } catch(e){}

        const existing = await db.get("SELECT id FROM ris_reports WHERE report_no = ?", [d.report_no]);
        if (existing) {
            await db.run(`
                UPDATE ris_reports SET
                    modality = ?, patient_from = ?, cr_no = ?, uhid = ?, report_date = ?, report_time = ?,
                    patient_name = ?, guardian_name = ?, ip_no = ?, address = ?, state = ?, room_no = ?,
                    age = ?, sex = ?, contact = ?, source = ?, ref_by = ?, dept = ?, cons_by = ?,
                    study_name = ?, group_name = ?, findings = ?, impression = ?,
                    clinical_history = ?, protocol = ?, advice = ?, status = ?
                WHERE report_no = ?
            `, [
                d.modality || 'X-Ray', d.patient_from, d.cr_no, d.uhid || d.cr_no, d.report_date, d.report_time,
                d.patient_name, d.guardian_name, d.ip_no, d.address, d.state, d.room_no,
                d.age, d.sex, d.contact, d.source, d.ref_by, d.dept, d.cons_by,
                d.study_name, d.group_name, d.findings, d.impression || '',
                d.clinical_history || '', d.protocol || '', d.advice || '', d.status || 'Completed',
                d.report_no
            ]);
            return res.json({ success: true, message: 'Report updated successfully', report_no: d.report_no });
        } else {
            await db.run(`
                INSERT INTO ris_reports (
                    report_no, modality, patient_from, cr_no, uhid, report_date, report_time,
                    patient_name, guardian_name, ip_no, address, state, room_no,
                    age, sex, contact, source, ref_by, dept, cons_by,
                    study_name, group_name, findings, impression,
                    clinical_history, protocol, advice, status, created_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                d.report_no, d.modality || 'X-Ray', d.patient_from, d.cr_no, d.uhid || d.cr_no, d.report_date, d.report_time,
                d.patient_name, d.guardian_name, d.ip_no, d.address, d.state, d.room_no,
                d.age, d.sex, d.contact, d.source, d.ref_by, d.dept, d.cons_by,
                d.study_name, d.group_name, d.findings, d.impression || '',
                d.clinical_history || '', d.protocol || '', d.advice || '', d.status || 'Completed', d.created_by || 'Radiologist'
            ]);
            return res.json({ success: true, message: 'Report saved successfully', report_no: d.report_no });
        }
    } catch (err) {
        console.error("Error saving RIS report:", err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// Get a single report by report_no
app.get('/api/ris/reports/:report_no', async (req, res) => {
    try {
        const report = await db.get("SELECT * FROM ris_reports WHERE report_no = ?", [req.params.report_no]);
        if (report) {
            res.json({ success: true, report });
        } else {
            res.status(404).json({ success: false, message: 'Report not found' });
        }
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// List reports with modality, date, status, dept, and search filters
app.get('/api/ris/reports', async (req, res) => {
    try {
        const { modality, from_date, to_date, status, dept, search } = req.query;
        const toIso = (str) => {
            if (!str) return null;
            str = String(str).trim();
            if (/^\d{2}-\d{2}-\d{4}$/.test(str)) {
                const p = str.split('-');
                return `${p[2]}-${p[1]}-${p[0]}`;
            }
            return str;
        };
        const isoDateCol = "CASE WHEN report_date LIKE '__-__-____' THEN substr(report_date, 7, 4) || '-' || substr(report_date, 4, 2) || '-' || substr(report_date, 1, 2) ELSE report_date END";

        let sql = 'SELECT * FROM ris_reports WHERE 1=1';
        const params = [];
        if (modality) {
            sql += ' AND modality = ?';
            params.push(modality);
        }
        if (status) {
            sql += ' AND status = ?';
            params.push(status);
        }
        if (dept) {
            sql += ' AND dept = ?';
            params.push(dept);
        }
        if (from_date) {
            sql += ` AND ${isoDateCol} >= ?`;
            params.push(toIso(from_date));
        }
        if (to_date) {
            sql += ` AND ${isoDateCol} <= ?`;
            params.push(toIso(to_date));
        }
        if (search) {
            sql += ' AND (report_no LIKE ? OR patient_name LIKE ? OR cr_no LIKE ? OR ip_no LIKE ?)';
            const q = `%${search}%`;
            params.push(q, q, q, q);
        }
        sql += ` ORDER BY ${isoDateCol} DESC, id DESC LIMIT 150`;
        const reports = await db.all(sql, params);
        res.json({ success: true, reports });
    } catch (err) {
        console.error("Error listing RIS reports:", err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// List booked radiology investigations and their unambiguously linked saved reports.
app.get('/api/ris/print-bookings', async (req, res) => {
    try {
        const receipts = await db.all(`
            SELECT
                ir.id AS receipt_id,
                ir.receipt_no,
                ir.receipt_date AS booking_date,
                ir.uhid AS cr_no,
                ir.registration_no,
                ir.patient_name,
                ir.patient_from,
                ir.source,
                ir.guardian_name,
                ir.age,
                ir.gender,
                ir.address,
                ir.city,
                ir.department_name,
                ir.unit_name,
                ir.room_number,
                detail.id AS investigation_id,
                detail.category AS test_group,
                detail.sub_category AS test_sub_group,
                detail.investigation_name AS test_name
            FROM billing_investigation_receipts ir
            JOIN billing_investigation_receipt_details detail ON detail.receipt_id = ir.id
            ORDER BY ir.id DESC, detail.id ASC
        `);

        const reportsTable = await db.get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'ris_reports'");
        const savedReports = reportsTable ? await db.all('SELECT * FROM ris_reports') : [];
        const normalize = value => String(value || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
        const categoryOf = booking => {
            const classification = normalize(`${booking.patient_from} ${booking.department_name} ${booking.source} ${booking.test_group} ${booking.test_sub_group}`);
            if (/\b(EMERGENCY|CASUALTY)\b/.test(classification)) return 'Emergency';
            const patientFrom = normalize(booking.patient_from);
            if (patientFrom === 'OPD') return 'OPD';
            if (patientFrom === 'IPD') return 'IPD';
            return '';
        };
        const modalityOf = value => {
            const text = normalize(value);
            if (/\b(MRI|MR SCAN|MAGNETIC RESONANCE)\b/.test(text)) return 'MRI';
            if (/\b(CT|CT SCAN|COMPUTED TOMOGRAPHY)\b/.test(text)) return 'CT-SCAN';
            if (/\b(USG|ULTRA|ULTRASOUND|ULTRASONOGRAPHY)\b/.test(text)) return 'ULTRA';
            if (/\b(MAMMO|MEMMO|MAMMOGRAPHY)\b/.test(text)) return 'MEMMO';
            if (/\b(ECG|EKG|ELECTROCARDIOGRAM|ELECTROCARDIOGRAPHY)\b/.test(text)) return 'ECG';
            if (/\b(X RAY|XRAY|RADIOGRAPHY)\b/.test(text)) return 'X-RAY';
            return '';
        };
        const normalizeStudy = value => normalize(value)
            .replace(/\b(X RAY|XRAY|RADIOGRAPHY|ULTRA|ULTRASOUND|ULTRASONOGRAPHY|USG|CT SCAN|CT|COMPUTED TOMOGRAPHY|MRI|MR SCAN|MAGNETIC RESONANCE|MAMMO|MEMMO|MAMMOGRAPHY|ECG|EKG|ELECTROCARDIOGRAM|REPORT|EXAMINATION|STUDY)\b/g, ' ')
            .replace(/\s+/g, ' ').trim();
        const matchesBooking = (booking, report) => {
            const bookingUhid = normalize(booking.cr_no);
            const reportUhid = normalize(report.uhid || report.cr_no);
            const study = normalizeStudy(booking.test_name);
            const reportStudy = normalizeStudy(report.study_name);
            const modality = modalityOf(`${booking.test_group} ${booking.test_sub_group} ${booking.test_name}`);
            const reportModality = modalityOf(report.modality);
            return bookingUhid && bookingUhid === reportUhid && study && study === reportStudy &&
                (!modality || !reportModality || modality === reportModality) &&
                (String(report.findings || '').trim() || String(report.impression || '').trim());
        };

        const reportCandidates = receipts.map(booking => savedReports.filter(report => matchesBooking(booking, report)));
        const reportBookingCounts = new Map();
        reportCandidates.forEach(matches => matches.forEach(report => {
            reportBookingCounts.set(report.id, (reportBookingCounts.get(report.id) || 0) + 1);
        }));

        let results = receipts.map((booking, index) => {
            const exactReceiptMatches = reportCandidates[index].filter(report => report.report_no === booking.receipt_no);
            const candidates = exactReceiptMatches.length ? exactReceiptMatches : reportCandidates[index];
            const report = candidates.length === 1 && reportBookingCounts.get(candidates[0].id) === 1 ? candidates[0] : null;
            return {
                ...booking,
                ipd_no: booking.patient_from === 'IPD' ? (booking.registration_no || booking.room_number || '') : '',
                patient_category: categoryOf(booking),
                full_address: [booking.address, booking.city].filter(Boolean).join(', '),
                report_no: report ? report.report_no : '',
                report_status: report ? 'ready' : 'pending'
            };
        }).filter(booking => ['X-RAY', 'ULTRA', 'CT-SCAN', 'MRI', 'MEMMO', 'ECG'].includes(
            modalityOf(`${booking.test_group} ${booking.test_sub_group} ${booking.test_name}`)
        ));

        const { from_date, to_date, modality, search, category } = req.query;
        const toIso = value => {
            const text = String(value || '').trim();
            if (/^\d{2}-\d{2}-\d{4}$/.test(text)) {
                const [day, month, year] = text.split('-');
                return `${year}-${month}-${day}`;
            }
            return text;
        };
        const isoDate = value => {
            const text = String(value || '').trim();
            if (/^\d{2}-\d{2}-\d{4}$/.test(text)) return toIso(text);
            return text.slice(0, 10);
        };
        if (from_date) results = results.filter(row => isoDate(row.booking_date) >= toIso(from_date));
        if (to_date) results = results.filter(row => isoDate(row.booking_date) <= toIso(to_date));
        if (modality) {
            let selectedModality = modality === 'MAMMO' ? 'MEMMO' : modality.toUpperCase();
            if (selectedModality === 'USG') selectedModality = 'ULTRA';
            if (selectedModality === 'CT') selectedModality = 'CT-SCAN';
            if (selectedModality === 'MAMMOGRAPHY') selectedModality = 'MEMMO';
            results = results.filter(row => modalityOf(`${row.test_group} ${row.test_sub_group} ${row.test_name}`) === selectedModality);
        }
        if (category) {
            if (category === 'Emergency' || category === 'CASUALTY') {
                results = results.filter(row => row.patient_category === 'Emergency' || row.patient_category === 'CASUALTY');
            } else {
                results = results.filter(row => row.patient_category === category);
            }
        }
        if (search) {
            const query = normalize(search);
            results = results.filter(row => normalize(row.receipt_no).includes(query));
        }

        res.json({ success: true, bookings: results });
    } catch (err) {
        console.error('Error listing RIS print bookings:', err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// Date Wise Summary Report Endpoint
app.get('/api/ris/summary-report', async (req, res) => {
    try {
        const { from_date, to_date, modality } = req.query;
        const toIso = (str) => {
            if (!str) return null;
            str = String(str).trim();
            if (/^\d{2}-\d{2}-\d{4}$/.test(str)) {
                const p = str.split('-');
                return `${p[2]}-${p[1]}-${p[0]}`;
            }
            return str;
        };
        const isoDateCol = "CASE WHEN report_date LIKE '__-__-____' THEN substr(report_date, 7, 4) || '-' || substr(report_date, 4, 2) || '-' || substr(report_date, 1, 2) ELSE report_date END";

        let sql = `
            SELECT 
                report_date,
                modality,
                COUNT(*) as total_investigations,
                SUM(CASE WHEN patient_from = 'OPD' THEN 1 ELSE 0 END) as opd_count,
                SUM(CASE WHEN patient_from = 'IPD' THEN 1 ELSE 0 END) as ipd_count,
                SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as completed_count,
                SUM(CASE WHEN status != 'Completed' THEN 1 ELSE 0 END) as pending_count
            FROM ris_reports
            WHERE 1=1
        `;
        const params = [];
        if (modality) {
            sql += ' AND modality = ?';
            params.push(modality);
        }
        if (from_date) {
            sql += ` AND ${isoDateCol} >= ?`;
            params.push(toIso(from_date));
        }
        if (to_date) {
            sql += ` AND ${isoDateCol} <= ?`;
            params.push(toIso(to_date));
        }
        sql += ` GROUP BY report_date, modality ORDER BY ${isoDateCol} DESC, modality ASC`;

        const summaryRows = await db.all(sql, params);

        let totalAll = 0, totalOpd = 0, totalIpd = 0, totalCompleted = 0, totalPending = 0;
        summaryRows.forEach(r => {
            totalAll += r.total_investigations;
            totalOpd += r.opd_count;
            totalIpd += r.ipd_count;
            totalCompleted += r.completed_count;
            totalPending += r.pending_count;
        });

        res.json({
            success: true,
            summary: summaryRows,
            totals: {
                total_investigations: totalAll,
                opd_count: totalOpd,
                ipd_count: totalIpd,
                completed_count: totalCompleted,
                pending_count: totalPending
            }
        });
    } catch (err) {
        console.error("Error generating RIS summary report:", err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// Radiology Patient Census Report Endpoint
app.get('/api/ris/census-report', async (req, res) => {
    try {
        const { from_date, to_date, dept, modality, search } = req.query;
        const toIso = (str) => {
            if (!str) return null;
            str = String(str).trim();
            if (/^\d{2}-\d{2}-\d{4}$/.test(str)) {
                const p = str.split('-');
                return `${p[2]}-${p[1]}-${p[0]}`;
            }
            return str;
        };
        const isoDateCol = "CASE WHEN report_date LIKE '__-__-____' THEN substr(report_date, 7, 4) || '-' || substr(report_date, 4, 2) || '-' || substr(report_date, 1, 2) ELSE report_date END";

        let baseFilter = ' WHERE 1=1';
        const baseParams = [];
        if (from_date) {
            baseFilter += ` AND ${isoDateCol} >= ?`;
            baseParams.push(toIso(from_date));
        }
        if (to_date) {
            baseFilter += ` AND ${isoDateCol} <= ?`;
            baseParams.push(toIso(to_date));
        }
        if (dept) {
            baseFilter += ' AND dept = ?';
            baseParams.push(dept);
        }
        if (modality) {
            baseFilter += ' AND modality = ?';
            baseParams.push(modality);
        }
        if (search) {
            baseFilter += ' AND (patient_name LIKE ? OR cr_no LIKE ? OR uhid LIKE ? OR report_no LIKE ? OR modality LIKE ?)';
            const q = `%${search}%`;
            baseParams.push(q, q, q, q, q);
        }

        const dateCensus = await db.all(`
            SELECT 
                report_date as investigation_date,
                modality as investigation_type,
                COUNT(DISTINCT COALESCE(NULLIF(cr_no, ''), NULLIF(uhid, ''), patient_name)) as total_patients,
                COUNT(*) as total_investigations,
                SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as reports_completed,
                SUM(CASE WHEN status != 'Completed' THEN 1 ELSE 0 END) as reports_pending
            FROM ris_reports
            ${baseFilter}
            GROUP BY report_date, modality
            ORDER BY ${isoDateCol} DESC, modality ASC
        `, baseParams);

        const modalityCensus = await db.all(`
            SELECT modality,
                   COUNT(*) as total,
                   SUM(CASE WHEN patient_from = 'OPD' THEN 1 ELSE 0 END) as opd_count,
                   SUM(CASE WHEN patient_from = 'IPD' THEN 1 ELSE 0 END) as ipd_count
            FROM ris_reports
            ${baseFilter}
            GROUP BY modality
            ORDER BY total DESC
        `, baseParams);

        const deptCensus = await db.all(`
            SELECT dept,
                   COUNT(*) as total,
                   COUNT(DISTINCT uhid) as unique_patients
            FROM ris_reports
            ${baseFilter}
            GROUP BY dept
            ORDER BY total DESC
        `, baseParams);

        const genderCensus = await db.all(`
            SELECT 
                CASE 
                    WHEN UPPER(sex) LIKE 'F%' THEN 'Female'
                    WHEN UPPER(sex) LIKE 'M%' THEN 'Male'
                    ELSE 'Other'
                END as gender,
                COUNT(*) as count
            FROM ris_reports
            ${baseFilter}
            GROUP BY gender
        `, baseParams);

        const ageCensus = await db.all(`
            SELECT 
                CASE 
                    WHEN CAST(age AS INTEGER) < 18 THEN 'Pediatric (<18y)'
                    WHEN CAST(age AS INTEGER) BETWEEN 18 AND 60 THEN 'Adult (18-60y)'
                    ELSE 'Senior (>60y)'
                END as age_group,
                COUNT(*) as count
            FROM ris_reports
            ${baseFilter}
            GROUP BY age_group
        `, baseParams);

        const wardCensus = await db.all(`
            SELECT room_no as ward_location,
                   COUNT(*) as count
            FROM ris_reports
            ${baseFilter} AND patient_from = 'IPD' AND room_no IS NOT NULL AND room_no != ''
            GROUP BY room_no
            ORDER BY count DESC
        `, baseParams);

        const overall = await db.get(`
            SELECT 
                COUNT(*) as total_investigations,
                COUNT(DISTINCT COALESCE(NULLIF(cr_no, ''), NULLIF(uhid, ''), patient_name)) as total_patients,
                SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) as reports_completed,
                SUM(CASE WHEN status != 'Completed' THEN 1 ELSE 0 END) as reports_pending
            FROM ris_reports 
            ${baseFilter}
        `, baseParams);

        res.json({
            success: true,
            total_patients: overall?.total_patients || 0,
            total_investigations: overall?.total_investigations || 0,
            reports_completed: overall?.reports_completed || 0,
            reports_pending: overall?.reports_pending || 0,
            date_census: dateCensus,
            modality_census: modalityCensus,
            department_census: deptCensus,
            gender_census: genderCensus,
            age_census: ageCensus,
            ward_census: wardCensus
        });
    } catch (err) {
        console.error("Error generating RIS census report:", err);
        res.status(500).json({ success: false, message: err.message });
    }
});

// Test Report Status Endpoint
app.get('/api/ris/test-status', async (req, res) => {
    try {
        const { from_date, to_date, status, modality, search } = req.query;
        const toIso = (str) => {
            if (!str) return null;
            str = String(str).trim();
            if (/^\d{2}-\d{2}-\d{4}$/.test(str)) {
                const p = str.split('-');
                return `${p[2]}-${p[1]}-${p[0]}`;
            }
            return str;
        };
        const isoDateCol = "CASE WHEN report_date LIKE '__-__-____' THEN substr(report_date, 7, 4) || '-' || substr(report_date, 4, 2) || '-' || substr(report_date, 1, 2) ELSE report_date END";

        let sql = 'SELECT * FROM ris_reports WHERE 1=1';
        const params = [];
        if (status) {
            sql += ' AND status = ?';
            params.push(status);
        }
        if (modality) {
            sql += ' AND modality = ?';
            params.push(modality);
        }
        if (from_date) {
            sql += ` AND ${isoDateCol} >= ?`;
            params.push(toIso(from_date));
        }
        if (to_date) {
            sql += ` AND ${isoDateCol} <= ?`;
            params.push(toIso(to_date));
        }
        if (search) {
            sql += ' AND (report_no LIKE ? OR patient_name LIKE ? OR cr_no LIKE ? OR ip_no LIKE ?)';
            const q = `%${search}%`;
            params.push(q, q, q, q);
        }
        sql += ` ORDER BY ${isoDateCol} DESC, id DESC LIMIT 150`;
        const tests = await db.all(sql, params);

        const counts = await db.all(`
            SELECT 
                status,
                COUNT(*) as count
            FROM ris_reports
            GROUP BY status
        `);

        let pendingCount = 0, inProgressCount = 0, completedCount = 0, totalCount = 0;
        counts.forEach(c => {
            totalCount += c.count;
            if (c.status === 'Pending') pendingCount += c.count;
            else if (c.status === 'In Progress') inProgressCount += c.count;
            else if (c.status === 'Completed') completedCount += c.count;
        });

        res.json({
            success: true,
            tests,
            counts: {
                total: totalCount,
                pending: pendingCount,
                in_progress: inProgressCount,
                completed: completedCount
            }
        });
    } catch (err) {
        console.error("Error fetching RIS test status:", err);
        res.status(500).json({ success: false, message: err.message });
    }
});

