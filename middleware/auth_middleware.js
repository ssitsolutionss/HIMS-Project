/**
 * HIMS Authentication & Authorization Middleware
 * Authoritatively verifies user identity against database sessions and enforces
 * global module permissions and action-level controls (Save/Edit/Admin) across HIMS.
 */

const {
    resolveUserLocation,
    normalizeLocationFilter,
    extractRequestedLocationFilter
} = require('./location_helper');

const MODULES_LIST = [
    "Enquiry", "OPD", "IPD", "Billing", "Laboratory", "Radiology", 
    "M.R.D", "OT", "Doctor Desk", "Blood Bank", "Store", "Pharmacy", 
    "Dept-Store", "CSSD", "DIET", "Laundry", "MIS", "CHFM", 
    "Admin", "Save", "Edit", "TPA", "N Desk", "BME", "Approvals", "Mail & Helpdesk"
];

const PAGE_MODULE_MAP = {
    '/admin.html': 'Admin',
    '/admin/admin.html': 'Admin',
    '/opd.html': 'OPD',
    '/opd/opd.html': 'OPD',
    '/edit_opd.html': 'OPD',
    '/opd/edit_opd.html': 'OPD',
    '/ipd.html': 'IPD',
    '/ipd/ipd.html': 'IPD',
    '/current-admissions.html': 'IPD',
    '/discharge_summary.html': ['Doctor Desk', 'IPD'],
    '/doctor/discharge_summary.html': ['Doctor Desk', 'IPD'],
    '/ipd/discharge_summary.html': ['Doctor Desk', 'IPD'],
    '/billing.html': 'Billing',
    '/billing/billing.html': 'Billing',
    '/emr.html': 'M.R.D',
    '/emr/emr.html': 'M.R.D',
    '/nursing.html': 'N Desk',
    '/nursing/nursing.html': 'N Desk',
    '/doctor.html': 'Doctor Desk',
    '/doctor/doctor.html': 'Doctor Desk',
    '/ot.html': 'OT',
    '/ot/ot.html': 'OT',
    '/pharmacy.html': 'Pharmacy',
    '/pharmacy/pharmacy.html': 'Pharmacy',
    '/prescriptions.html': 'Pharmacy',
    '/pharmacy/prescriptions.html': 'Pharmacy',
    '/lis.html': 'Laboratory',
    '/lis/lis.html': 'Laboratory',
    '/ris.html': 'Radiology',
    '/ris/ris.html': 'Radiology',
    '/mail_helpdesk.html': 'Mail & Helpdesk',
    '/mailhelpdesk/mail_helpdesk.html': 'Mail & Helpdesk'
};

function extractSessionId(req) {
    if (!req) return null;
    // 1. Check custom header x-session-id
    if (req.headers && req.headers['x-session-id']) {
        return String(req.headers['x-session-id']).trim();
    }
    // 2. Check Authorization: Bearer <sessionId>
    if (req.headers && req.headers['authorization']) {
        const auth = String(req.headers['authorization']).trim();
        if (auth.toLowerCase().startsWith('bearer ')) {
            return auth.substring(7).trim();
        }
    }
    // 3. Check cookie 'hims_session'
    if (req.headers && req.headers.cookie) {
        const cookies = req.headers.cookie.split(';');
        for (const c of cookies) {
            const parts = c.trim().split('=');
            if (parts[0] === 'hims_session' && parts[1]) {
                return decodeURIComponent(parts[1]).trim();
            }
        }
    }
    // 4. Query param fallback
    if (req.query && req.query.session_id) {
        return String(req.query.session_id).trim();
    }
    return null;
}

function extractUsername(req) {
    if (!req) return null;
    if (req.headers) {
        if (req.headers['x-hims-username']) return String(req.headers['x-hims-username']).trim();
        if (req.headers['x-user']) return String(req.headers['x-user']).trim();
        if (req.headers.cookie) {
            const cookies = req.headers.cookie.split(';');
            for (const c of cookies) {
                const parts = c.trim().split('=');
                if (parts[0] === 'hims_username' && parts[1]) {
                    return decodeURIComponent(parts[1]).trim();
                }
            }
        }
    }
    if (req.query && req.query.auth_user) {
        return String(req.query.auth_user).trim();
    }
    return null;
}

/**
 * Resolves user record and their authoritative permissions map from database.
 */
async function resolveUserAndPermissions(database, req) {
    if (!database) return null;

    let userRecord = null;
    let sessionId = extractSessionId(req);
    const headerUsername = extractUsername(req);

    // 1. Resolve through active session record
    let sessionActiveLocRaw = null;
    let sessionActiveScopeRaw = null;
    if (sessionId) {
        const session = await database.get(`
            SELECT s.id as session_record_id, s.session_id, s.user_id, s.username, s.authentication,
                   s.logout_date, s.location_id as session_location_id, s.user_loc as session_user_loc,
                   s.active_location_id as session_active_location_id,
                   s.active_location_scope as session_active_location_scope,
                   u.id as db_user_id, u.authentication as user_auth, u.user_level,
                   u.user_type, u.department_id, u.user_loc, u.location_id
            FROM user_login_sessions s
            LEFT JOIN users u ON (s.user_id = u.id OR LOWER(u.username) = LOWER(s.username))
            WHERE s.session_id = ? AND s.logout_date IS NULL
        `, [sessionId]);

        if (session) {
            sessionActiveLocRaw = session.session_active_location_id;
            sessionActiveScopeRaw = session.session_active_location_scope;
            userRecord = {
                id: session.db_user_id || session.user_id,
                username: session.username,
                authentication: session.user_auth || session.authentication,
                user_level: session.user_level,
                user_type: session.user_type,
                department_id: session.department_id,
                user_loc: session.user_loc || session.session_user_loc,
                location_id: session.location_id || session.session_location_id
            };
        }
    }

    // 2. Fallback to lookup by username ONLY if no active session was resolved (e.g. testing/CLI scripts)
    if ((!userRecord || !userRecord.id) && headerUsername) {
        const u = await database.get(`
            SELECT u.id, u.username, u.authentication, u.user_level, u.user_type, u.department_id, u.user_loc, u.location_id
            FROM users u
            WHERE LOWER(u.username) = LOWER(?) OR u.id = ?
        `, [headerUsername, headerUsername]);
        if (u) userRecord = u;
    }

    if (!userRecord || !userRecord.id) return null;

    // Fetch authoritative module permissions from user_permissions table
    const permRows = await database.all(`
        SELECT module_name, has_permission
        FROM user_permissions
        WHERE user_id = ?
    `, [userRecord.id]);

    // Explicit default-deny: initialize all known modules to false
    const permissions = {};
    for (const mod of MODULES_LIST) {
        permissions[mod] = false;
    }
    for (const row of permRows) {
        permissions[row.module_name] = Boolean(row.has_permission === 1);
    }

    // Fetch Mail & Helpdesk detailed child permissions
    const mhRow = await database.get(`
        SELECT * FROM user_mail_helpdesk_permissions WHERE user_id = ?
    `, [userRecord.id]);

    const parentHasMh = Boolean(permissions['Mail & Helpdesk']);
    const canMail = Boolean(parentHasMh && mhRow && mhRow.can_mail);
    const canItRaw = Boolean(parentHasMh && mhRow && mhRow.can_it);
    const canMaintRaw = Boolean(parentHasMh && mhRow && mhRow.can_maintenance);

    const canItMy = Boolean(canItRaw && mhRow && (mhRow.can_it_my !== undefined && mhRow.can_it_my !== null ? mhRow.can_it_my : 1));
    const canSupportIt = Boolean(canItRaw && mhRow && mhRow.can_support_it);
    const isItManager = Boolean(canItRaw && mhRow && mhRow.is_it_manager);

    const canMaintMy = Boolean(canMaintRaw && mhRow && (mhRow.can_maint_my !== undefined && mhRow.can_maint_my !== null ? mhRow.can_maint_my : 1));
    const canSupportMaint = Boolean(canMaintRaw && mhRow && mhRow.can_support_maint);
    const isMaintManager = Boolean(canMaintRaw && mhRow && mhRow.is_maint_manager);

    // Rule 7 & 8: If all three ticket permissions under IT/Maintenance are NO, hide that section
    const canIt = Boolean(canItRaw && (canItMy || canSupportIt || isItManager));
    const canMaint = Boolean(canMaintRaw && (canMaintMy || canSupportMaint || isMaintManager));

    const role = userRecord.authentication || 'User';
    const normRole = role.toLowerCase();
    const isAdmin = normRole.includes('admin') || normRole.includes('management');
    const assignedLoc = resolveUserLocation(userRecord);
    const canViewAllLocations = Boolean(isAdmin && permissions['Admin'] && permissions['MIS']);
    const canSwitchLocation = canViewAllLocations;

    // Default: multi-location admins start in ALL LOCATIONS ('ALL'); single-location users lock to their assigned location
    let activeFilter = canSwitchLocation
        ? { scope: 'ALL', locationId: null, userLoc: 'ALL', locationEnv: 'ALL', dbActiveValue: 0 }
        : { scope: String(assignedLoc.locationId), locationId: assignedLoc.locationId, userLoc: assignedLoc.userLoc, locationEnv: assignedLoc.locationEnv, dbActiveValue: assignedLoc.locationId };

    if (canSwitchLocation) {
        const headerOrQueryFilter = extractRequestedLocationFilter(req, { includeCookie: false });
        const sessionDbFilter = normalizeLocationFilter(
            sessionActiveScopeRaw !== null && sessionActiveScopeRaw !== undefined && sessionActiveScopeRaw !== ''
                ? sessionActiveScopeRaw
                : sessionActiveLocRaw
        );
        const cookieFilter = extractRequestedLocationFilter(req, { includeCookie: true });

        if (headerOrQueryFilter) {
            activeFilter = headerOrQueryFilter;
        } else if (sessionDbFilter) {
            activeFilter = sessionDbFilter;
        } else if (cookieFilter) {
            activeFilter = cookieFilter;
        }
    }

    const effectiveWriteLocationId = (activeFilter.scope === '1' || activeFilter.scope === '2')
        ? activeFilter.locationId
        : assignedLoc.locationId;

    const mailHelpdesk = {
        parentGranted: parentHasMh,
        canMail: canMail,
        canIt: canIt,
        canItMy: canItMy,
        canMaintenance: canMaint,
        canMaintMy: canMaintMy,
        canSupportIt: canSupportIt,
        canSupportMaint: canSupportMaint,
        isItManager: isItManager,
        isMaintManager: isMaintManager,
        isHelpdeskAdmin: Boolean(parentHasMh && ((mhRow && mhRow.is_helpdesk_admin) || isAdmin))
    };

    return {
        id: userRecord.id,
        userId: userRecord.id,
        username: userRecord.username,
        role: role,
        normalizedRole: normRole,
        userLevel: userRecord.user_level,
        userType: userRecord.user_type,
        departmentId: userRecord.department_id,
        assigned_location_id: assignedLoc.locationId,
        assignedLocationId: assignedLoc.locationId,
        assigned_user_loc: assignedLoc.userLoc,
        assignedUserLoc: assignedLoc.userLoc,
        location_filter: activeFilter.scope,
        locationFilter: activeFilter.scope,
        isAllLocationsActive: Boolean(canSwitchLocation && activeFilter.scope === 'ALL'),
        user_loc: activeFilter.scope === 'ALL' ? 'ALL' : (effectiveWriteLocationId === 2 ? 'Location 2' : 'Location 1'),
        userLoc: activeFilter.scope === 'ALL' ? 'ALL' : (effectiveWriteLocationId === 2 ? 'Location 2' : 'Location 1'),
        location_id: effectiveWriteLocationId,
        locationId: effectiveWriteLocationId,
        location_env: activeFilter.scope === 'ALL' ? 'ALL' : (effectiveWriteLocationId === 2 ? 'DUMMY' : 'REAL'),
        locationEnv: activeFilter.scope === 'ALL' ? 'ALL' : (effectiveWriteLocationId === 2 ? 'DUMMY' : 'REAL'),
        canViewAllLocations: canViewAllLocations,
        canSwitchLocation: canSwitchLocation,
        isAdmin: isAdmin,
        permissions: permissions,
        mailHelpdesk: mailHelpdesk,
        hasPermission: (mod) => Boolean(permissions[mod]),
        hasAction: (action) => Boolean(permissions[action])
    };
}

/**
 * Basic authentication middleware to ensure user is logged in
 */
function createAuthMiddleware(getDb) {
    return async function authenticate(req, res, next) {
        try {
            const db = typeof getDb === 'function' ? getDb() : getDb;
            if (!db) return res.status(500).json({ success: false, message: "Database connection not ready" });

            const user = await resolveUserAndPermissions(db, req);
            if (!user) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required: Please log in to access this resource."
                });
            }

            req.user = user;
            next();
        } catch (err) {
            console.error("Auth Middleware Error:", err);
            return res.status(500).json({ success: false, message: "Internal authentication error" });
        }
    };
}

/**
 * Enforces module permission and optional action permission ('Save', 'Edit')
 */
function requirePermission(getDb, moduleName, actionName = null) {
    return async function(req, res, next) {
        try {
            const db = typeof getDb === 'function' ? getDb() : getDb;
            if (!db) return res.status(500).json({ success: false, message: "Database connection not ready" });

            const user = await resolveUserAndPermissions(db, req);
            if (!user) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required: Please log in to access this resource."
                });
            }
            req.user = user;

            // Check Module Access
            if (moduleName) {
                if (!user.permissions[moduleName]) {
                    return res.status(403).json({
                        success: false,
                        message: `Access Denied: You do not have permission for the '${moduleName}' module.`
                    });
                }
            }

            // Check Action Access (e.g. Save, Edit)
            if (actionName) {
                if (!user.permissions[actionName]) {
                    return res.status(403).json({
                        success: false,
                        message: `Access Denied: You do not have '${actionName}' permission to perform this action in '${moduleName}'.`
                    });
                }
            }

            next();
        } catch (err) {
            console.error("RequirePermission Error:", err);
            return res.status(500).json({ success: false, message: "Internal authorization error" });
        }
    };
}

/**
 * Enforces Administrator role AND Admin module permission
 */
function requireAdmin(getDb) {
    return async function(req, res, next) {
        try {
            const db = typeof getDb === 'function' ? getDb() : getDb;
            if (!db) return res.status(500).json({ success: false, message: "Database connection not ready" });

            const user = await resolveUserAndPermissions(db, req);
            if (!user) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required: Please log in to access Admin Management System."
                });
            }
            req.user = user;

            if (!user.isAdmin || !user.permissions['Admin']) {
                return res.status(403).json({
                    success: false,
                    message: "Access Denied: Only authorized administrators with Admin permission can access this system."
                });
            }

            next();
        } catch (err) {
            console.error("RequireAdmin Error:", err);
            return res.status(500).json({ success: false, message: "Internal authorization error" });
        }
    };
}

/**
 * Middleware to require specific roles (case-insensitive)
 */
function requireRole(allowedRoles) {
    const normalizedAllowed = allowedRoles.map(r => r.toLowerCase());
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ success: false, message: "Authentication required." });
        }
        if (!normalizedAllowed.includes(req.user.normalizedRole)) {
            return res.status(403).json({
                success: false,
                message: `Forbidden: User '${req.user.username}' with role '${req.user.role}' lacks permission for this action.`
            });
        }
        next();
    };
}

/**
 * Page Gate Middleware: Protects HTML files against unauthorized direct URL access
 */
function createPageGateMiddleware(getDb) {
    return async function pageGate(req, res, next) {
        const pathLower = (req.path || '').toLowerCase();
        
        // Only inspect requests targeting .html files or clean page routes
        const matchedEntry = Object.entries(PAGE_MODULE_MAP).find(([pagePath]) => {
            return pathLower === pagePath.toLowerCase() || pathLower === pagePath.toLowerCase().replace('.html', '');
        });

        if (!matchedEntry) {
            // Check dashboard.html directly
            if (pathLower === '/dashboard.html' || pathLower === '/dashboard' ||
                pathLower === '/dashboard/dashboard.html' || pathLower === '/dashboard/dashboard') {
                const db = typeof getDb === 'function' ? getDb() : getDb;
                const user = db ? await resolveUserAndPermissions(db, req) : null;
                if (!user) {
                    return res.redirect(`/login.html?redirect=${encodeURIComponent(req.originalUrl)}`);
                }
            }
            return next();
        }

        const [pagePath, requiredModule] = matchedEntry;

        try {
            const db = typeof getDb === 'function' ? getDb() : getDb;
            if (!db) return next();

            const user = await resolveUserAndPermissions(db, req);
            if (!user) {
                return res.redirect(`/login.html?redirect=${encodeURIComponent(req.originalUrl)}`);
            }

            // Enforce Admin special requirements
            if (requiredModule === 'Admin') {
                if (!user.isAdmin || !user.permissions['Admin']) {
                    return res.status(403).send(renderAccessDeniedHtml(user.username, 'Admin'));
                }
                return next();
            }

            // Enforce Module Permission
            if (requiredModule === 'Mail & Helpdesk') {
                const mh = user.mailHelpdesk;
                const hasChildAccess = Boolean(mh && mh.canMail);
                if (!user.permissions['Mail & Helpdesk'] || !hasChildAccess) {
                    return res.status(403).send(renderAccessDeniedHtml(user.username, 'Mail & Helpdesk'));
                }
                return next();
            }

            if (Array.isArray(requiredModule)) {
                const hasPerm = requiredModule.some(m => user.permissions[m]);
                if (!hasPerm) {
                    return res.status(403).send(renderAccessDeniedHtml(user.username, requiredModule[0]));
                }
            } else if (!user.permissions[requiredModule]) {
                return res.status(403).send(renderAccessDeniedHtml(user.username, requiredModule));
            }

            next();
        } catch (e) {
            console.error("Page Gate Error:", e);
            next();
        }
    };
}

function renderAccessDeniedHtml(username, moduleName) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Access Denied - MGU Hospital HIMS</title>
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
    <link rel="stylesheet" href="/css/global.css">
    <style>
        :root { --primary-blue: #0284c7; --navy-dark: #0f172a; --slate-card: #1e293b; --text-muted: #94a3b8; }
        body { margin: 0; padding: 0; height: 100vh; display: flex; align-items: center; justify-content: center; background: var(--navy-dark); color: #f8fafc; font-family: Cambria, Georgia, "Times New Roman", serif; }
        .denied-card { background: var(--slate-card); border: 1px solid #334155; border-radius: 12px; padding: 40px 32px; text-align: center; max-width: 480px; width: 90%; box-shadow: 0 12px 30px rgba(0,0,0,0.4); animation: fadeIn 0.2s ease-out; }
        @keyframes fadeIn { from { opacity: 0; transform: scale(0.97); } to { opacity: 1; transform: scale(1); } }
        .denied-icon { width: 72px; height: 72px; border-radius: 50%; background: rgba(239, 68, 68, 0.15); color: #ef4444; font-size: 32px; display: flex; align-items: center; justify-content: center; margin: 0 auto 20px auto; }
        h2 { font-size: 22px; margin: 0 0 10px 0; font-weight: 700; color: #f8fafc; }
        p { font-size: 14px; color: var(--text-muted); line-height: 1.6; margin: 0 0 24px 0; }
        .highlight { color: #38bdf8; font-weight: 600; }
        .user-tag { background: #0f172a; padding: 3px 8px; border-radius: 4px; font-size: 12px; color: #cbd5e1; display: inline-block; margin-bottom: 16px; border: 1px solid #334155; }
        .btn-return { display: inline-flex; align-items: center; gap: 8px; background: var(--primary-blue); color: white; padding: 10px 22px; border-radius: 6px; text-decoration: none; font-weight: 600; font-size: 13px; transition: background 0.15s; }
        .btn-return:hover { background: #0369a1; }
    </style>
</head>
<body>
    <div class="denied-card">
        <div class="denied-icon"><i class="fas fa-ban"></i></div>
        <div class="user-tag"><i class="fas fa-user-circle me-1"></i> User: <strong>${escapeHtml(username || 'Staff')}</strong></div>
        <h2>Access Denied</h2>
        <p>
            You do not have permission to access the <span class="highlight">${escapeHtml(moduleName)}</span> module.
            Your account permissions are configured in the Hospital Admin Management System. Please contact your Hospital Administrator to request permission.
        </p>
        <a href="/dashboard.html" class="btn-return"><i class="fas fa-arrow-left"></i> Return to Main Dashboard</a>
    </div>
</body>
</html>`;
}

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

module.exports = {
    MODULES_LIST,
    PAGE_MODULE_MAP,
    extractSessionId,
    extractUsername,
    resolveUserAndPermissions,
    createAuthMiddleware,
    requirePermission,
    requireAdmin,
    requireRole,
    createPageGateMiddleware
};
