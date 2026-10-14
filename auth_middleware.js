/**
 * HIMS Authentication & Authorization Middleware
 * Verifies session tokens against the database `user_login_sessions` table.
 * Enforces role-based permissions without trusting client-supplied usernames.
 */

function extractSessionId(req) {
    // 1. Check custom header x-session-id
    if (req.headers['x-session-id']) {
        return String(req.headers['x-session-id']).trim();
    }
    // 2. Check Authorization: Bearer <sessionId>
    if (req.headers['authorization']) {
        const auth = String(req.headers['authorization']).trim();
        if (auth.toLowerCase().startsWith('bearer ')) {
            return auth.substring(7).trim();
        }
    }
    // 3. Check cookie 'hims_session'
    if (req.headers.cookie) {
        const cookies = req.headers.cookie.split(';');
        for (const c of cookies) {
            const parts = c.trim().split('=');
            if (parts[0] === 'hims_session' && parts[1]) {
                return decodeURIComponent(parts[1]).trim();
            }
        }
    }
    return null;
}

function createAuthMiddleware(getDb) {
    return async function authenticate(req, res, next) {
        try {
            const db = typeof getDb === 'function' ? getDb() : getDb;
            if (!db) {
                return res.status(500).json({ success: false, message: "Database connection not ready" });
            }

            const sessionId = extractSessionId(req);
            if (!sessionId) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication required: No valid session token provided. Please log in."
                });
            }

            // Verify session in user_login_sessions
            const session = await db.get(`
                SELECT s.id as session_record_id, s.session_id, s.user_id, s.username, s.authentication,
                       s.logout_date, u.authentication as user_auth, u.user_level, u.user_type, u.department_id
                FROM user_login_sessions s
                LEFT JOIN users u ON s.user_id = u.id
                WHERE s.session_id = ? AND s.logout_date IS NULL
            `, [sessionId]);

            if (!session) {
                return res.status(401).json({
                    success: false,
                    message: "Authentication failed: Session is invalid, expired, or logged out. Please log in again."
                });
            }

            // Resolve effective role and username from database records
            const rawRole = session.user_auth || session.authentication || 'User';
            const normalizedRole = rawRole.toLowerCase();

            req.user = {
                userId: session.user_id,
                username: session.username,
                role: rawRole,
                normalizedRole: normalizedRole,
                departmentId: session.department_id,
                sessionId: session.session_id
            };

            next();
        } catch (err) {
            console.error("Auth Middleware Error:", err);
            return res.status(500).json({ success: false, message: "Internal authentication verification error" });
        }
    };
}

/**
 * Middleware to require specific roles (case-insensitive)
 * E.g. requireRole(['doctor', 'admin', 'administrator'])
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

module.exports = {
    extractSessionId,
    createAuthMiddleware,
    requireRole
};
