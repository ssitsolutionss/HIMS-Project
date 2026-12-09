const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { extractSessionId } = require('../middleware/auth_middleware');

/**
 * HIMS Mail & Helpdesk API Routes
 * Modular router providing internal messaging, ticket tracking,
 * notifications, dashboard metrics, and secure attachment management.
 */
function initMailHelpdeskRoutes(app, getDb) {
    const storageDir = path.resolve(__dirname, '..', 'storage', 'attachments');
    if (!fs.existsSync(storageDir)) {
        fs.mkdirSync(storageDir, { recursive: true });
    }

    // Helper to get active DB connection
    function db() {
        return typeof getDb === 'function' ? getDb() : getDb;
    }

    // Helper to resolve authenticated user securely
    // Helper to resolve authenticated user securely and attach role-based permissions
    async function resolveAndAttachPermissions(database, user) {
        if (!user) return null;
        let mhPerms = await database.get('SELECT * FROM user_mail_helpdesk_permissions WHERE user_id = ?', [user.id]);
        const parentPerm = await database.get('SELECT has_permission FROM user_permissions WHERE user_id = ? AND module_name = ?', [user.id, 'Mail & Helpdesk']);
        const parentGranted = parentPerm ? (parentPerm.has_permission === 1) : false;

        if (!mhPerms) {
            mhPerms = {
                access_level: parentGranted ? 'Granted' : 'No Access',
                can_mail: parentGranted ? 1 : 0,
                can_it: 0,
                can_maintenance: 0,
                can_support_it: 0,
                can_support_maint: 0,
                is_it_manager: 0,
                is_maint_manager: 0,
                is_helpdesk_admin: 0
            };
        }

        // If parent module permission is revoked (0) in user_permissions, all child access is denied
        if (!parentGranted) {
            mhPerms.access_level = 'No Access';
            mhPerms.can_mail = 0;
            mhPerms.can_it = 0;
            mhPerms.can_maintenance = 0;
            mhPerms.can_support_it = 0;
            mhPerms.can_support_maint = 0;
            mhPerms.is_it_manager = 0;
            mhPerms.is_maint_manager = 0;
            mhPerms.is_helpdesk_admin = 0;
        }

        const canMail = Boolean(parentGranted && mhPerms.can_mail);
        const canItRaw = Boolean(parentGranted && mhPerms.can_it);
        const canMaintRaw = Boolean(parentGranted && mhPerms.can_maintenance);

        // Individual ticket permissions: My Tickets, Assigned Tickets, All Tickets
        const canItMy = Boolean(canItRaw && (mhPerms.can_it_my !== undefined && mhPerms.can_it_my !== null ? mhPerms.can_it_my : 1));
        const canSupportIt = Boolean(canItRaw && mhPerms.can_support_it);
        const isItMgr = Boolean(canItRaw && mhPerms.is_it_manager);

        const canMaintMy = Boolean(canMaintRaw && (mhPerms.can_maint_my !== undefined && mhPerms.can_maint_my !== null ? mhPerms.can_maint_my : 1));
        const canSupportMaint = Boolean(canMaintRaw && mhPerms.can_support_maint);
        const isMaintMgr = Boolean(canMaintRaw && mhPerms.is_maint_manager);

        // Rule 7 & 8: If all three ticket permissions under IT/Maintenance are NO, hide that section
        const canIt = Boolean(canItRaw && (canItMy || canSupportIt || isItMgr));
        const canMaint = Boolean(canMaintRaw && (canMaintMy || canSupportMaint || isMaintMgr));

        const isHdAdmin = Boolean(parentGranted && (mhPerms.is_helpdesk_admin || user.isAdmin));

        // Rule 1: If Mail Access = NO: Block direct access to mail_helpdesk.html and its internal functionality.
        const hasEffectiveAccess = Boolean(parentGranted && canMail);
        const effectiveAccessLevel = hasEffectiveAccess ? 'Granted' : 'No Access';

        // Settings tab visibility condition: strictly requires BOTH Assigned Tickets = Yes AND All Tickets = Yes
        const hasAssignedTickets = Boolean((canIt && canSupportIt) || (canMaint && canSupportMaint));
        const hasAllTickets = Boolean((canIt && isItMgr) || (canMaint && isMaintMgr));
        const canSettings = Boolean(hasAssignedTickets && hasAllTickets);

        user.perms = {
            accessLevel: effectiveAccessLevel,
            canMail: canMail,
            canIt: canIt,
            canItMy: canItMy,
            canMaintenance: canMaint,
            canMaintMy: canMaintMy,
            canSupportIt: canSupportIt,
            canSupportMaint: canSupportMaint,
            isItManager: isItMgr,
            isMaintManager: isMaintMgr,
            isHelpdeskAdmin: isHdAdmin,
            hasAssignedTickets: hasAssignedTickets,
            hasAllTickets: hasAllTickets,
            canSettings: canSettings
        };

        return user;
    }

    async function getAuthUser(req) {
        const database = db();
        if (!database) return null;

        let rawUser = null;
        const allowDevelopmentIdentityFallback = process.env.NODE_ENV !== 'production';
        const headerUsername = req.headers['x-hims-username'] || req.headers['x-user'] || req.query.auth_user || (req.body && req.body.auth_username);

        // 1. Authoritative check via active database session
        const sessionId = extractSessionId(req);
        if (sessionId) {
            const session = await database.get(`
                SELECT s.session_id, s.user_id, s.username, s.authentication,
                       u.id as db_user_id, u.authentication as user_auth, u.user_level,
                       u.user_type, u.department_id, d.name as department_name
                FROM user_login_sessions s
                LEFT JOIN users u ON (s.user_id = u.id OR LOWER(u.username) = LOWER(s.username))
                LEFT JOIN departments d ON u.department_id = d.id
                WHERE s.session_id = ? AND s.logout_date IS NULL
            `, [sessionId]);

            if (session) {
                const role = session.user_auth || session.authentication || 'User';
                const normRole = role.toLowerCase();
                const normType = (session.user_type || '').toLowerCase();
                const normUser = (session.username || '').toLowerCase();
                const isAdmin = normRole.includes('admin') || normRole.includes('management');
                const isSupport = isAdmin || normRole.includes('support') || normRole.includes('technical') || normRole.includes('it') || normType.includes('support') || normUser.includes('support');

                rawUser = {
                    id: session.db_user_id || session.user_id,
                    username: session.username,
                    role: role,
                    normalizedRole: normRole,
                    departmentId: session.department_id,
                    departmentName: session.department_name || 'General',
                    isAdmin,
                    isSupport
                };
            }
        }

        // 2. Header-based or body-based fallback for Development Mode / Testing
        if (!rawUser && allowDevelopmentIdentityFallback) {
            if (headerUsername) {
                const user = await database.get(`
                    SELECT u.id, u.username, u.authentication, u.user_level, u.user_type, u.department_id, d.name as department_name
                    FROM users u
                    LEFT JOIN departments d ON u.department_id = d.id
                    WHERE LOWER(u.username) = LOWER(?) OR u.id = ?
                `, [headerUsername, headerUsername]);

                if (user) {
                    const role = user.authentication || 'User';
                    const normRole = role.toLowerCase();
                    const normType = (user.user_type || '').toLowerCase();
                    const normUser = (user.username || '').toLowerCase();
                    const isAdmin = normRole.includes('admin') || normRole.includes('management');
                    const isSupport = isAdmin || normRole.includes('support') || normRole.includes('technical') || normRole.includes('it') || normType.includes('support') || normUser.includes('support');

                    rawUser = {
                        id: user.id,
                        username: user.username,
                        role: role,
                        normalizedRole: normRole,
                        departmentId: user.department_id,
                        departmentName: user.department_name || 'General',
                        isAdmin,
                        isSupport
                    };
                }
            }
        }

        // 3. Fallback to default admin user in local development mode
        if (!rawUser && allowDevelopmentIdentityFallback) {
            const fallback = await database.get(`
                SELECT u.id, u.username, u.authentication, u.user_level, u.user_type, u.department_id, d.name as department_name
                FROM users u
                LEFT JOIN departments d ON u.department_id = d.id
                ORDER BY u.id ASC LIMIT 1
            `);

            if (fallback) {
                const role = fallback.authentication || 'Administrator';
                const normRole = role.toLowerCase();
                rawUser = {
                    id: fallback.id,
                    username: fallback.username,
                    role: role,
                    normalizedRole: normRole,
                    departmentId: fallback.department_id,
                    departmentName: fallback.department_name || 'General',
                    isAdmin: true,
                    isSupport: true
                };
            }
        }

        if (!rawUser) return null;
        return await resolveAndAttachPermissions(database, rawUser);
    }

    // Auth Middleware for Mail & Helpdesk routes
    async function requireAuth(req, res, next) {
        try {
            const user = await getAuthUser(req);
            if (!user) {
                return res.status(401).json({ success: false, message: "Authentication required to access HIMS Mail & Helpdesk." });
            }
            if (req.path !== '/api/mail-helpdesk/users' && user.perms && user.perms.accessLevel === 'No Access') {
                return res.status(403).json({
                    success: false,
                    message: "Access Denied: You do not have permission to access Mail & Helpdesk. Please contact an administrator."
                });
            }
            req.authUser = user;
            next();
        } catch (e) {
            console.error("Mail Helpdesk Auth Error:", e);
            res.status(500).json({ success: false, message: "Internal authentication error" });
        }
    }

    // Middleware to enforce Internal Mail access
    function requireMailAccess(req, res, next) {
        if (!req.authUser || !req.authUser.perms || !req.authUser.perms.canMail) {
            return res.status(403).json({ success: false, message: "Forbidden: Internal mail access is disabled for your account." });
        }
        next();
    }

    // Protect all Internal Mail routes with requireMailAccess
    app.use('/api/mail/messages', requireAuth, requireMailAccess);
    app.use('/api/mail/conversations', requireAuth, requireMailAccess);

    // Sequence Generator for Unique Ticket Numbers (TKT-YYYY-XXXXX)
    async function generateTicketNumber(database) {
        const year = new Date().getFullYear();
        const prefix = `TKT-${year}-`;
        const lastTicket = await database.get(`
            SELECT ticket_no FROM helpdesk_tickets 
            WHERE ticket_no LIKE ? 
            ORDER BY id DESC LIMIT 1
        `, [`${prefix}%`]);

        let nextSeq = 1;
        if (lastTicket && lastTicket.ticket_no) {
            const parts = lastTicket.ticket_no.split('-');
            const seqStr = parts[parts.length - 1];
            const parsed = parseInt(seqStr, 10);
            if (!isNaN(parsed)) nextSeq = parsed + 1;
        }

        return `${prefix}${String(nextSeq).padStart(5, '0')}`;
    }

    // Helper to send in-app notification
    async function createNotification(database, { userId, type, title, message, linkType, linkId }) {
        try {
            if (!userId) return;
            const userExists = await database.get('SELECT id FROM users WHERE id = ?', [userId]);
            if (!userExists) return;

            await database.run(`
                INSERT INTO in_app_notifications (user_id, type, title, message, link_type, link_id)
                VALUES (?, ?, ?, ?, ?, ?)
            `, [userId, type, title, message, linkType || null, linkId || null]);
        } catch (e) {
            console.error("Failed to create in-app notification:", e);
        }
    }

    // =========================================================================
    // 1. USER & RECIPIENT DISCOVERY
    // =========================================================================
    app.get('/api/mail-helpdesk/users', requireAuth, async (req, res) => {
        try {
            const database = db();
            const { q } = req.query;
            let query = `
                SELECT u.id, u.username, u.authentication as role, u.user_level, u.user_loc,
                       u.user_type, u.department_id, d.name as department_name,
                       p.can_it, p.can_maintenance, p.can_support_it, p.can_support_maint,
                       p.is_it_manager, p.is_maint_manager, p.is_helpdesk_admin
                FROM users u
                LEFT JOIN departments d ON u.department_id = d.id
                LEFT JOIN user_mail_helpdesk_permissions p ON u.id = p.user_id
                WHERE 1=1
            `;
            const params = [];
            if (q) {
                query += ` AND (u.username LIKE ? OR u.authentication LIKE ? OR d.name LIKE ?)`;
                const term = `%${q}%`;
                params.push(term, term, term);
            }
            query += ` ORDER BY u.username ASC`;

            const usersList = await database.all(query, params);
            res.json({
                success: true,
                currentUser: req.authUser,
                users: usersList.map(u => ({
                    id: u.id,
                    username: u.username,
                    displayName: `${u.username} (${u.role || 'Staff'}${u.department_name ? ' - ' + u.department_name : ''})`,
                    role: u.role || 'Staff',
                    department: u.department_name || 'Hospital Staff',
                    department_name: u.department_name || 'Hospital Staff',
                    departmentId: u.department_id,
                    location: u.user_loc || '',
                    canSupportIt: Boolean(u.can_support_it || u.is_it_manager || u.is_helpdesk_admin || (u.role && u.role.toLowerCase().includes('support'))),
                    canSupportMaint: Boolean(u.can_support_maint || u.is_maint_manager || u.is_helpdesk_admin || (u.role && u.role.toLowerCase().includes('support'))),
                    isItManager: Boolean(u.is_it_manager || u.is_helpdesk_admin),
                    isMaintManager: Boolean(u.is_maint_manager || u.is_helpdesk_admin)
                }))
            });
        } catch (e) {
            console.error("Error fetching users:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 2. MAIL FOLDER COUNTS
    // =========================================================================
    app.get('/api/mail/folders/counts', requireAuth, async (req, res) => {
        try {
            const database = db();
            const user = req.authUser;
            const userId = user.id;
            const canMail = Boolean(user.perms && user.perms.canMail);
            const canIt = Boolean(user.perms && user.perms.canIt);
            const canMaint = Boolean(user.perms && user.perms.canMaintenance);

            let inboxUnread = 0, inboxTotal = 0, sentTotal = 0, draftsTotal = 0, starredTotal = 0, archiveTotal = 0, trashTotal = 0;

            if (canMail) {
                // Unread messages in Inbox
                const unreadRow = await database.get(`
                    SELECT COUNT(*) as cnt 
                    FROM mail_user_states s
                    JOIN mail_messages m ON s.message_id = m.id
                    WHERE s.user_id = ? AND s.participant_role = 'recipient' 
                      AND s.folder = 'INBOX' AND s.is_trashed = 0 AND s.is_archived = 0 
                      AND s.is_deleted = 0 AND s.is_read = 0 AND m.is_draft = 0
                `, [userId]);
                inboxUnread = unreadRow ? unreadRow.cnt : 0;

                // Total messages in Inbox
                const totalRow = await database.get(`
                    SELECT COUNT(*) as cnt 
                    FROM mail_user_states s
                    JOIN mail_messages m ON s.message_id = m.id
                    WHERE s.user_id = ? AND s.participant_role = 'recipient' 
                      AND s.folder = 'INBOX' AND s.is_trashed = 0 AND s.is_archived = 0 
                      AND s.is_deleted = 0 AND m.is_draft = 0
                `, [userId]);
                inboxTotal = totalRow ? totalRow.cnt : 0;

                // Sent Messages
                const sentRow = await database.get(`
                    SELECT COUNT(*) as cnt 
                    FROM mail_user_states s
                    JOIN mail_messages m ON s.message_id = m.id
                    WHERE s.user_id = ? AND s.participant_role = 'sender' 
                      AND s.folder = 'SENT' AND s.is_trashed = 0 AND s.is_archived = 0 
                      AND s.is_deleted = 0 AND m.is_draft = 0
                `, [userId]);
                sentTotal = sentRow ? sentRow.cnt : 0;

                // Drafts
                const draftRow = await database.get(`
                    SELECT COUNT(*) as cnt 
                    FROM mail_user_states s
                    JOIN mail_messages m ON s.message_id = m.id
                    WHERE s.user_id = ? AND s.participant_role = 'sender' 
                      AND s.is_trashed = 0 AND s.is_deleted = 0 AND m.is_draft = 1
                `, [userId]);
                draftsTotal = draftRow ? draftRow.cnt : 0;

                // Starred
                const starRow = await database.get(`
                    SELECT COUNT(*) as cnt 
                    FROM mail_user_states s
                    JOIN mail_messages m ON s.message_id = m.id
                    WHERE s.user_id = ? AND s.is_starred = 1 
                      AND s.is_trashed = 0 AND s.is_deleted = 0
                `, [userId]);
                starredTotal = starRow ? starRow.cnt : 0;

                // Archive
                const arcRow = await database.get(`
                    SELECT COUNT(*) as cnt 
                    FROM mail_user_states s
                    JOIN mail_messages m ON s.message_id = m.id
                    WHERE s.user_id = ? AND s.is_archived = 1 
                      AND s.is_trashed = 0 AND s.is_deleted = 0
                `, [userId]);
                archiveTotal = arcRow ? arcRow.cnt : 0;

                // Trash
                const trashRow = await database.get(`
                    SELECT COUNT(*) as cnt 
                    FROM mail_user_states s
                    JOIN mail_messages m ON s.message_id = m.id
                    WHERE s.user_id = ? AND s.is_trashed = 1 AND s.is_deleted = 0
                `, [userId]);
                trashTotal = trashRow ? trashRow.cnt : 0;
            }

            // Helpdesk ticket stats for IT and Maintenance badges
            let itMyOpenCnt = 0, maintMyOpenCnt = 0;
            let itAllOpenCnt = 0, maintAllOpenCnt = 0;
            let itAssignedCnt = 0, maintAssignedCnt = 0;

            if (canIt) {
                const itMyOpen = await database.get(`
                    SELECT COUNT(*) as cnt FROM helpdesk_tickets 
                    WHERE requested_by = ? AND (domain = 'IT' OR domain IS NULL) AND status NOT IN ('Resolved', 'Closed')
                `, [userId]);
                itMyOpenCnt = itMyOpen ? itMyOpen.cnt : 0;

                const itAllOpen = await database.get(`
                    SELECT COUNT(*) as cnt FROM helpdesk_tickets 
                    WHERE (domain = 'IT' OR domain IS NULL) AND status NOT IN ('Resolved', 'Closed')
                `);
                itAllOpenCnt = itAllOpen ? itAllOpen.cnt : 0;

                const itAssigned = await database.get(`
                    SELECT COUNT(*) as cnt FROM helpdesk_tickets 
                    WHERE assigned_to = ? AND (domain = 'IT' OR domain IS NULL) AND status NOT IN ('Resolved', 'Closed')
                `, [userId]);
                itAssignedCnt = itAssigned ? itAssigned.cnt : 0;
            }

            if (canMaint) {
                const maintMyOpen = await database.get(`
                    SELECT COUNT(*) as cnt FROM helpdesk_tickets 
                    WHERE requested_by = ? AND domain = 'Maintenance' AND status NOT IN ('Resolved', 'Closed')
                `, [userId]);
                maintMyOpenCnt = maintMyOpen ? maintMyOpen.cnt : 0;

                const maintAllOpen = await database.get(`
                    SELECT COUNT(*) as cnt FROM helpdesk_tickets 
                    WHERE domain = 'Maintenance' AND status NOT IN ('Resolved', 'Closed')
                `);
                maintAllOpenCnt = maintAllOpen ? maintAllOpen.cnt : 0;

                const maintAssigned = await database.get(`
                    SELECT COUNT(*) as cnt FROM helpdesk_tickets 
                    WHERE assigned_to = ? AND domain = 'Maintenance' AND status NOT IN ('Resolved', 'Closed')
                `, [userId]);
                maintAssignedCnt = maintAssigned ? maintAssigned.cnt : 0;
            }

            const myOpenTickets = itMyOpenCnt + maintMyOpenCnt;
            const assignedTickets = itAssignedCnt + maintAssignedCnt;
            const allOpenTickets = itAllOpenCnt + maintAllOpenCnt;

            // Domain badge numbers: Managers see team-wide open count; My Tickets see own open count; Support sees assigned count
            const itBadge = canIt ? (user.perms.isItManager ? itAllOpenCnt : (user.perms.canItMy ? itMyOpenCnt : (user.perms.canSupportIt ? itAssignedCnt : 0))) : 0;
            const maintBadge = canMaint ? (user.perms.isMaintManager ? maintAllOpenCnt : (user.perms.canMaintMy ? maintMyOpenCnt : (user.perms.canSupportMaint ? maintAssignedCnt : 0))) : 0;

            res.json({
                success: true,
                counts: {
                    inboxUnread,
                    inboxTotal,
                    sentTotal,
                    draftsTotal,
                    starredTotal,
                    archiveTotal,
                    trashTotal,
                    myOpenTickets,
                    assignedTickets,
                    allOpenTickets,
                    itOpenTickets: itBadge,
                    maintOpenTickets: maintBadge,
                    itMyTickets: itMyOpenCnt,
                    maintMyTickets: maintMyOpenCnt,
                    itAssignedTickets: itAssignedCnt,
                    maintAssignedTickets: maintAssignedCnt,
                    itAllTickets: itAllOpenCnt,
                    maintAllTickets: maintAllOpenCnt
                }
            });
        } catch (e) {
            console.error("Error fetching folder counts:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 3. PRIVATE CONVERSATION LISTING BY FOLDER (GROUPED BY THREAD)
    // =========================================================================
    app.get('/api/mail/messages', requireAuth, async (req, res) => {
        try {
            const database = db();
            const userId = req.authUser.id;
            const folder = (req.query.folder || 'inbox').toLowerCase();
            const search = (req.query.search || '').trim();
            const filter = (req.query.filter || 'all').toLowerCase(); // 'all', 'unread', 'read', 'attachment'
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 20));
            const offset = (page - 1) * limit;

            // Strict privacy: user MUST have states in thread
            let folderCondition = '';
            if (folder === 'inbox') {
                // Must have received a non-draft message in this thread that is not trashed or archived
                folderCondition = `
                    AND m.thread_id IN (
                        SELECT mm.thread_id FROM mail_user_states ss
                        JOIN mail_messages mm ON ss.message_id = mm.id
                        WHERE ss.user_id = ? AND ss.participant_role = 'recipient'
                          AND ss.is_trashed = 0 AND ss.is_archived = 0 AND ss.is_deleted = 0 AND mm.is_draft = 0
                    )
                    AND s.is_trashed = 0 AND s.is_archived = 0 AND m.is_draft = 0
                `;
            } else if (folder === 'sent') {
                // Must have sent a non-draft message in this thread that is not trashed or archived
                folderCondition = `
                    AND m.thread_id IN (
                        SELECT mm.thread_id FROM mail_user_states ss
                        JOIN mail_messages mm ON ss.message_id = mm.id
                        WHERE ss.user_id = ? AND ss.participant_role = 'sender'
                          AND ss.is_trashed = 0 AND ss.is_archived = 0 AND ss.is_deleted = 0 AND mm.is_draft = 0
                    )
                    AND s.is_trashed = 0 AND s.is_archived = 0 AND m.is_draft = 0
                `;
            } else if (folder === 'drafts') {
                folderCondition = `
                    AND m.thread_id IN (
                        SELECT mm.thread_id FROM mail_user_states ss
                        JOIN mail_messages mm ON ss.message_id = mm.id
                        WHERE ss.user_id = ? AND ss.participant_role = 'sender'
                          AND ss.is_trashed = 0 AND ss.is_deleted = 0 AND mm.is_draft = 1
                    )
                    AND s.is_trashed = 0 AND m.is_draft = 1
                `;
            } else if (folder === 'starred') {
                folderCondition = `
                    AND m.thread_id IN (
                        SELECT mm.thread_id FROM mail_user_states ss
                        JOIN mail_messages mm ON ss.message_id = mm.id
                        WHERE ss.user_id = ? AND ss.is_starred = 1 AND ss.is_trashed = 0 AND ss.is_deleted = 0
                    )
                    AND s.is_trashed = 0
                `;
            } else if (folder === 'archive') {
                folderCondition = `
                    AND m.thread_id IN (
                        SELECT mm.thread_id FROM mail_user_states ss
                        JOIN mail_messages mm ON ss.message_id = mm.id
                        WHERE ss.user_id = ? AND ss.is_archived = 1 AND ss.is_trashed = 0 AND ss.is_deleted = 0
                    )
                `;
            } else if (folder === 'trash') {
                folderCondition = `
                    AND m.thread_id IN (
                        SELECT mm.thread_id FROM mail_user_states ss
                        JOIN mail_messages mm ON ss.message_id = mm.id
                        WHERE ss.user_id = ? AND ss.is_trashed = 1 AND ss.is_deleted = 0
                    )
                `;
            }

            const folderParams = [userId];

            let searchCondition = '';
            const searchParams = [];
            if (search) {
                searchCondition = `
                    AND (
                        m.subject LIKE ? OR m.body LIKE ? OR m.sender_username LIKE ?
                        OR m.thread_id IN (
                            SELECT mm.thread_id FROM mail_user_states ss
                            JOIN mail_messages mm ON ss.message_id = mm.id
                            JOIN users uu ON ss.user_id = uu.id
                            LEFT JOIN departments dd ON uu.department_id = dd.id
                            WHERE (uu.username LIKE ? OR dd.name LIKE ?)
                        )
                    )
                `;
                const term = `%${search}%`;
                searchParams.push(term, term, term, term, term);
            }

            // Quick filter having clause
            let havingClause = '';
            if (filter === 'unread') {
                havingClause = 'HAVING unread_count > 0';
            } else if (filter === 'read') {
                havingClause = 'HAVING unread_count = 0';
            } else if (filter === 'attachment') {
                havingClause = 'HAVING MAX(m.has_attachments) = 1';
            }

            // Fetch grouped threads
            const groupQuery = `
                SELECT 
                    m.thread_id,
                    MAX(m.id) as latest_message_id,
                    MAX(COALESCE(m.sent_at, m.created_at)) as latest_date,
                    COUNT(m.id) as total_messages,
                    SUM(CASE WHEN s.participant_role = 'recipient' AND s.is_read = 0 THEN 1 ELSE 0 END) as unread_count,
                    MAX(s.is_starred) as is_starred,
                    MAX(s.is_archived) as is_archived,
                    MAX(s.is_trashed) as is_trashed
                FROM mail_user_states s
                JOIN mail_messages m ON s.message_id = m.id
                WHERE s.user_id = ? AND s.is_deleted = 0
                ${folderCondition}
                ${searchCondition}
                GROUP BY m.thread_id
                ${havingClause}
                ORDER BY latest_date DESC
                LIMIT ? OFFSET ?
            `;
            const groupParams = [userId, ...folderParams, ...searchParams, limit, offset];
            const threadRows = await database.all(groupQuery, groupParams);

            // Count total
            const countQuery = `
                SELECT COUNT(*) as total FROM (
                    SELECT m.thread_id,
                           SUM(CASE WHEN s.participant_role = 'recipient' AND s.is_read = 0 THEN 1 ELSE 0 END) as unread_count,
                           MAX(m.has_attachments) as has_att
                    FROM mail_user_states s
                    JOIN mail_messages m ON s.message_id = m.id
                    WHERE s.user_id = ? AND s.is_deleted = 0
                    ${folderCondition}
                    ${searchCondition}
                    GROUP BY m.thread_id
                    ${havingClause}
                )
            `;
            const countParams = [userId, ...folderParams, ...searchParams];
            const countRow = await database.get(countQuery, countParams);
            const total = countRow ? countRow.total : 0;

            // Populate conversation details for each thread
            const conversations = [];
            for (const row of threadRows) {
                // Fetch latest message
                const latestMsg = await database.get(`
                    SELECT m.*, u.username as sender_username, u.authentication as sender_role,
                           d.name as sender_department
                    FROM mail_messages m
                    LEFT JOIN users u ON m.sender_id = u.id
                    LEFT JOIN departments d ON u.department_id = d.id
                    WHERE m.id = ?
                `, [row.latest_message_id]);

                // Check if any message in thread has attachments
                const attCheck = await database.get(`
                    SELECT COUNT(*) as att_count FROM mail_attachments 
                    WHERE message_id IN (SELECT id FROM mail_messages WHERE thread_id = ?)
                `, [row.thread_id]);
                const hasAttachments = (attCheck && attCheck.att_count > 0) || (latestMsg && latestMsg.has_attachments) ? 1 : 0;

                // Fetch other participants
                const otherParticipants = await database.all(`
                    SELECT DISTINCT u.id, u.username, u.authentication as role, d.name as department_name
                    FROM mail_user_states us
                    JOIN mail_messages mm ON us.message_id = mm.id
                    JOIN users u ON us.user_id = u.id
                    LEFT JOIN departments d ON u.department_id = d.id
                    WHERE mm.thread_id = ? AND u.id != ? AND us.is_deleted = 0
                `, [row.thread_id, userId]);

                let otherName = 'Self (Note / Draft)';
                let otherDept = req.authUser.departmentName || 'General';
                let otherRole = req.authUser.role || 'Staff';

                if (otherParticipants.length > 0) {
                    otherName = otherParticipants.map(p => p.username).join(', ');
                    otherDept = otherParticipants.map(p => p.department_name || 'Hospital').filter((v, i, a) => a.indexOf(v) === i).join(', ');
                    otherRole = otherParticipants.map(p => p.role || 'Staff').filter((v, i, a) => a.indexOf(v) === i).join(', ');
                }

                const snippet = latestMsg && latestMsg.body ? 
                    latestMsg.body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().substring(0, 100) : '';

                conversations.push({
                    thread_id: row.thread_id,
                    message_id: row.latest_message_id,
                    subject: latestMsg ? latestMsg.subject : 'No Subject',
                    snippet,
                    latest_date: row.latest_date,
                    sent_at: row.latest_date,
                    priority: latestMsg ? latestMsg.priority : 'Normal',
                    has_attachments: hasAttachments,
                    total_messages: row.total_messages,
                    unread_count: row.unread_count || 0,
                    is_read: (row.unread_count || 0) === 0 ? 1 : 0,
                    is_starred: row.is_starred ? 1 : 0,
                    is_archived: row.is_archived ? 1 : 0,
                    is_trashed: row.is_trashed ? 1 : 0,
                    other_participants: otherParticipants,
                    other_participant_name: otherName,
                    other_participant_dept: otherDept,
                    other_participant_role: otherRole,
                    sender_username: latestMsg ? latestMsg.sender_username : '',
                    sender_department: latestMsg ? latestMsg.sender_department : ''
                });
            }

            res.json({
                success: true,
                folder,
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit) || 1,
                conversations,
                messages: conversations // backward compatibility
            });
        } catch (e) {
            console.error("Error listing private conversations:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 4. PRIVATE CONVERSATION DETAILS (STRICT PARTICIPANT CHECK & TIMELINE)
    // =========================================================================
    async function handleGetConversation(req, res, threadIdOrMsgId) {
        try {
            const database = db();
            const userId = req.authUser.id;

            // 1. Resolve thread_id
            let threadId = threadIdOrMsgId;
            const isNumeric = /^\d+$/.test(String(threadIdOrMsgId).trim());
            if (isNumeric) {
                const row = await database.get('SELECT thread_id FROM mail_messages WHERE id = ?', [parseInt(threadIdOrMsgId, 10)]);
                if (row && row.thread_id) {
                    threadId = row.thread_id;
                }
            }

            // 2. STRICT PARTICIPANT AUTHORIZATION CHECK
            const participantCheck = await database.get(`
                SELECT 1 FROM mail_user_states s
                JOIN mail_messages m ON s.message_id = m.id
                WHERE m.thread_id = ? AND s.user_id = ? AND s.is_deleted = 0
                LIMIT 1
            `, [threadId, userId]);

            if (!participantCheck) {
                return res.status(403).json({
                    success: false,
                    message: "Forbidden: Access denied. You are not an authorized participant in this private conversation."
                });
            }

            // 3. Mark unread messages in this conversation as read for THIS user only
            await database.run(`
                UPDATE mail_user_states
                SET is_read = 1, read_at = CURRENT_TIMESTAMP
                WHERE user_id = ? AND is_read = 0 AND message_id IN (
                    SELECT id FROM mail_messages WHERE thread_id = ?
                )
            `, [userId, threadId]);

            // 4. Fetch all participants in this conversation
            const participants = await database.all(`
                SELECT DISTINCT u.id, u.username, u.authentication as role, d.name as department_name
                FROM mail_user_states s
                JOIN mail_messages m ON s.message_id = m.id
                JOIN users u ON s.user_id = u.id
                LEFT JOIN departments d ON u.department_id = d.id
                WHERE m.thread_id = ? AND s.is_deleted = 0
                ORDER BY u.id ASC
            `, [threadId]);

            // 5. Fetch full chronological message history in thread
            const messages = await database.all(`
                SELECT m.*, u.username as sender_username, u.authentication as sender_role,
                       d.name as sender_department,
                       s.is_read, s.read_at, s.is_starred, s.is_archived, s.is_trashed, s.participant_role
                FROM mail_messages m
                JOIN mail_user_states s ON m.id = s.message_id AND s.user_id = ?
                LEFT JOIN users u ON m.sender_id = u.id
                LEFT JOIN departments d ON u.department_id = d.id
                WHERE m.thread_id = ? AND s.is_deleted = 0
                ORDER BY COALESCE(m.created_at, m.sent_at) ASC, m.id ASC
            `, [userId, threadId]);

            // Attach attachments and recipients for each message
            for (const msg of messages) {
                msg.attachments = await database.all(`
                    SELECT id, original_filename, stored_filename, file_size, mime_type, created_at
                    FROM mail_attachments WHERE message_id = ?
                `, [msg.id]);

                msg.recipients = await database.all(`
                    SELECT s.recipient_type, u.id as user_id, u.username, u.authentication as role,
                           d.name as department_name
                    FROM mail_user_states s
                    JOIN users u ON s.user_id = u.id
                    LEFT JOIN departments d ON u.department_id = d.id
                    WHERE s.message_id = ? AND s.participant_role = 'recipient'
                `, [msg.id]);
            }

            const latestMsg = messages[messages.length - 1] || {};
            const firstMsg = messages[0] || {};

            res.json({
                success: true,
                threadId,
                subject: firstMsg.subject || latestMsg.subject || 'Private Conversation',
                participants,
                messages,
                message: latestMsg, // backward compatibility
                userState: { is_read: 1 },
                attachments: latestMsg.attachments || [],
                threadMessages: messages,
                canReply: true
            });
        } catch (e) {
            console.error("Error reading conversation:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    }

    app.get('/api/mail/conversations/:threadId', requireAuth, async (req, res) => {
        await handleGetConversation(req, res, req.params.threadId);
    });

    app.get('/api/mail/messages/:id', requireAuth, async (req, res) => {
        await handleGetConversation(req, res, req.params.id);
    });

    // =========================================================================
    // 5. PRIVATE CONVERSATION REPLY
    // =========================================================================
    app.post('/api/mail/conversations/:threadId/reply', requireAuth, async (req, res) => {
        try {
            const database = db();
            const threadId = req.params.threadId;
            const sender = req.authUser;
            const { body, attachmentIds = [], priority = 'Normal' } = req.body;

            if (!body || !body.trim()) {
                return res.status(400).json({ success: false, message: "Reply body is required." });
            }

            // 1. STRICT PARTICIPANT CHECK
            const isParticipant = await database.get(`
                SELECT 1 FROM mail_user_states s
                JOIN mail_messages m ON s.message_id = m.id
                WHERE m.thread_id = ? AND s.user_id = ? AND s.is_deleted = 0
                LIMIT 1
            `, [threadId, sender.id]);

            if (!isParticipant) {
                return res.status(403).json({
                    success: false,
                    message: "Forbidden: You are not authorized to reply to this conversation."
                });
            }

            // 2. Fetch all other participants in this thread
            const otherParticipants = await database.all(`
                SELECT DISTINCT u.id, u.username
                FROM mail_user_states s
                JOIN mail_messages m ON s.message_id = m.id
                JOIN users u ON s.user_id = u.id
                WHERE m.thread_id = ? AND u.id != ? AND s.is_deleted = 0
            `, [threadId, sender.id]);

            if (otherParticipants.length === 0) {
                return res.status(400).json({ success: false, message: "No other participants in conversation." });
            }

            // 3. Fetch latest message ID and base subject for threading
            const latestMsg = await database.get(`
                SELECT id, subject FROM mail_messages WHERE thread_id = ? ORDER BY id DESC LIMIT 1
            `, [threadId]);

            let replySubject = latestMsg ? latestMsg.subject : 'Conversation Reply';
            if (!replySubject.toLowerCase().startsWith('re:')) {
                replySubject = `Re: ${replySubject}`;
            }

            const hasAttachments = Array.isArray(attachmentIds) && attachmentIds.length > 0 ? 1 : 0;

            // 4. Insert new reply message into thread
            const ins = await database.run(`
                INSERT INTO mail_messages (
                    thread_id, sender_id, sender_username, sender_name,
                    subject, body, is_draft, priority, has_attachments,
                    parent_message_id, sent_at, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
            `, [
                threadId,
                sender.id,
                sender.username,
                sender.username.toUpperCase(),
                replySubject,
                body.trim(),
                priority,
                hasAttachments,
                latestMsg ? latestMsg.id : null
            ]);

            const messageId = ins.lastID;

            // 5. Insert sender state
            await database.run(`
                INSERT INTO mail_user_states (
                    message_id, user_id, participant_role, recipient_type,
                    is_read, folder, is_trashed, is_archived, is_deleted
                ) VALUES (?, ?, 'sender', NULL, 1, 'SENT', 0, 0, 0)
            `, [messageId, sender.id]);

            // 6. Insert recipient states & dispatch notifications ONLY to participants
            for (const p of otherParticipants) {
                await database.run(`
                    INSERT INTO mail_user_states (
                        message_id, user_id, participant_role, recipient_type,
                        is_read, folder, is_trashed, is_archived, is_deleted
                    ) VALUES (?, ?, 'recipient', 'TO', 0, 'INBOX', 0, 0, 0)
                `, [messageId, p.id]);

                await createNotification(database, {
                    userId: p.id,
                    type: 'mail',
                    title: `New Reply from ${sender.username}`,
                    message: `${sender.username}: ${replySubject}`,
                    linkType: 'mail',
                    linkId: messageId
                });
            }

            // Link attachments if any
            if (hasAttachments) {
                for (const attId of attachmentIds) {
                    await database.run(`
                        UPDATE mail_attachments SET message_id = ? WHERE id = ? AND uploaded_by = ?
                    `, [messageId, attId, sender.id]);
                }
            }

            res.json({
                success: true,
                message: "Reply sent successfully",
                messageId,
                threadId
            });
        } catch (e) {
            console.error("Error sending reply:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 5. COMPOSE & SEND INTERNAL MAIL / SAVE DRAFT
    // =========================================================================
    async function handleComposeMail(req, res) {
        try {
            const database = db();
            const sender = req.authUser;
            const {
                toUserIds = [],
                ccUserIds = [],
                subject,
                body,
                priority = 'Normal',
                attachmentIds = [],
                parentMessageId = null,
                draftId = null,
                isDraft = false
            } = req.body;

            if (!subject || !subject.trim()) {
                return res.status(400).json({ success: false, message: "Subject is required." });
            }

            const cleanTo = Array.isArray(toUserIds) ? toUserIds.map(id => parseInt(id, 10)).filter(id => !isNaN(id) && id > 0) : [];
            const cleanCc = Array.isArray(ccUserIds) ? ccUserIds.map(id => parseInt(id, 10)).filter(id => !isNaN(id) && id > 0 && !cleanTo.includes(id)) : [];

            if (!isDraft && cleanTo.length === 0) {
                return res.status(400).json({ success: false, message: "At least one recipient (To) is required to send mail." });
            }

            // Determine thread_id
            let threadId = crypto.randomUUID();
            if (parentMessageId) {
                const parent = await database.get('SELECT thread_id FROM mail_messages WHERE id = ?', [parentMessageId]);
                if (parent && parent.thread_id) {
                    threadId = parent.thread_id;
                }
            }

            const hasAttachments = Array.isArray(attachmentIds) && attachmentIds.length > 0 ? 1 : 0;
            let messageId = null;

            if (draftId) {
                // Update existing draft
                const existingDraft = await database.get(`
                    SELECT id FROM mail_messages WHERE id = ? AND sender_id = ? AND is_draft = 1
                `, [draftId, sender.id]);

                if (existingDraft) {
                    messageId = existingDraft.id;
                    await database.run(`
                        UPDATE mail_messages 
                        SET subject = ?, body = ?, priority = ?, has_attachments = ?,
                            is_draft = ?, sent_at = ${isDraft ? 'NULL' : 'CURRENT_TIMESTAMP'}
                        WHERE id = ?
                    `, [subject.trim(), body || '', priority, hasAttachments, isDraft ? 1 : 0, messageId]);

                    // Remove previous recipients states for draft
                    await database.run(`
                        DELETE FROM mail_user_states 
                        WHERE message_id = ? AND participant_role = 'recipient'
                    `, [messageId]);
                }
            }

            if (!messageId) {
                // Insert new message
                const insertResult = await database.run(`
                    INSERT INTO mail_messages (
                        thread_id, sender_id, sender_username, sender_name,
                        subject, body, is_draft, priority, has_attachments,
                        parent_message_id, sent_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${isDraft ? 'NULL' : 'CURRENT_TIMESTAMP'})
                `, [
                    threadId,
                    sender.id,
                    sender.username,
                    sender.username.toUpperCase(),
                    subject.trim(),
                    body || '',
                    isDraft ? 1 : 0,
                    priority,
                    hasAttachments,
                    parentMessageId || null
                ]);
                messageId = insertResult.lastID;
            }

            // Upsert sender user state
            const senderFolder = isDraft ? 'DRAFTS' : 'SENT';
            await database.run(`
                INSERT INTO mail_user_states (
                    message_id, user_id, participant_role, recipient_type,
                    is_read, folder, is_trashed, is_archived, is_deleted
                ) VALUES (?, ?, 'sender', NULL, 1, ?, 0, 0, 0)
                ON CONFLICT(message_id, user_id, participant_role) DO UPDATE SET
                    folder = excluded.folder,
                    is_trashed = 0,
                    is_archived = 0,
                    is_deleted = 0
            `, [messageId, sender.id, senderFolder]);

            // Link attachments if provided
            if (hasAttachments) {
                for (const attId of attachmentIds) {
                    await database.run(`
                        UPDATE mail_attachments SET message_id = ? WHERE id = ? AND uploaded_by = ?
                    `, [messageId, attId, sender.id]);
                }
            }

            // If sending (not a draft), create recipient states and notifications
            if (!isDraft) {
                for (const recipId of cleanTo) {
                    await database.run(`
                        INSERT INTO mail_user_states (
                            message_id, user_id, participant_role, recipient_type,
                            is_read, folder, is_trashed, is_archived, is_deleted
                        ) VALUES (?, ?, 'recipient', 'TO', 0, 'INBOX', 0, 0, 0)
                        ON CONFLICT(message_id, user_id, participant_role) DO UPDATE SET
                            recipient_type = 'TO',
                            is_read = 0,
                            folder = 'INBOX',
                            is_trashed = 0,
                            is_deleted = 0
                    `, [messageId, recipId]);

                    await createNotification(database, {
                        userId: recipId,
                        type: 'mail',
                        title: `New Mail: ${subject.trim()}`,
                        message: `From ${sender.username}: ${subject.trim()}`,
                        linkType: 'mail',
                        linkId: messageId
                    });
                }

                for (const recipId of cleanCc) {
                    await database.run(`
                        INSERT INTO mail_user_states (
                            message_id, user_id, participant_role, recipient_type,
                            is_read, folder, is_trashed, is_archived, is_deleted
                        ) VALUES (?, ?, 'recipient', 'CC', 0, 'INBOX', 0, 0, 0)
                        ON CONFLICT(message_id, user_id, participant_role) DO UPDATE SET
                            recipient_type = 'CC',
                            is_read = 0,
                            folder = 'INBOX',
                            is_trashed = 0,
                            is_deleted = 0
                    `, [messageId, recipId]);

                    await createNotification(database, {
                        userId: recipId,
                        type: 'mail',
                        title: `CC Mail: ${subject.trim()}`,
                        message: `From ${sender.username}: ${subject.trim()}`,
                        linkType: 'mail',
                        linkId: messageId
                    });
                }
            }

            res.json({
                success: true,
                message: isDraft ? "Draft saved successfully" : "Mail sent successfully",
                messageId,
                threadId,
                isDraft
            });
        } catch (e) {
            console.error("Error composing mail:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    }

    app.post('/api/mail/messages/compose', requireAuth, handleComposeMail);
    app.post('/api/mail/messages', requireAuth, handleComposeMail);

    // =========================================================================
    // 6. MAIL ACTIONS (STAR, ARCHIVE, TRASH, RESTORE, DELETE, BATCH)
    // =========================================================================
    app.post('/api/mail/messages/:id/star', requireAuth, async (req, res) => {
        try {
            const database = db();
            const messageId = parseInt(req.params.id, 10);
            const userId = req.authUser.id;

            const state = await database.get(`
                SELECT id, is_starred FROM mail_user_states 
                WHERE message_id = ? AND user_id = ? AND is_deleted = 0
            `, [messageId, userId]);

            if (!state) return res.status(404).json({ success: false, message: "Message not found." });

            const newStarred = state.is_starred ? 0 : 1;
            await database.run(`UPDATE mail_user_states SET is_starred = ? WHERE id = ?`, [newStarred, state.id]);

            res.json({ success: true, is_starred: newStarred });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    app.post('/api/mail/messages/:id/archive', requireAuth, async (req, res) => {
        try {
            const database = db();
            const messageId = parseInt(req.params.id, 10);
            const userId = req.authUser.id;

            const state = await database.get(`
                SELECT id, is_archived FROM mail_user_states 
                WHERE message_id = ? AND user_id = ? AND is_deleted = 0
            `, [messageId, userId]);

            if (!state) return res.status(404).json({ success: false, message: "Message not found." });

            const newArchived = state.is_archived ? 0 : 1;
            await database.run(`
                UPDATE mail_user_states 
                SET is_archived = ?, folder = ${newArchived ? "'ARCHIVE'" : "'INBOX'"}
                WHERE id = ?
            `, [newArchived, state.id]);

            res.json({ success: true, is_archived: newArchived });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    app.post('/api/mail/messages/:id/trash', requireAuth, async (req, res) => {
        try {
            const database = db();
            const messageId = parseInt(req.params.id, 10);
            const userId = req.authUser.id;
            const { action = 'trash' } = req.body; // 'trash', 'restore', 'permanent_delete'

            const state = await database.get(`
                SELECT id, is_trashed FROM mail_user_states 
                WHERE message_id = ? AND user_id = ?
            `, [messageId, userId]);

            if (!state) return res.status(404).json({ success: false, message: "Message not found." });

            if (action === 'permanent_delete') {
                // Permanently hide this user's copy
                await database.run(`UPDATE mail_user_states SET is_deleted = 1 WHERE id = ?`, [state.id]);
                return res.json({ success: true, action: 'deleted' });
            } else if (action === 'restore') {
                // Restore from trash
                await database.run(`
                    UPDATE mail_user_states 
                    SET is_trashed = 0, trashed_at = NULL, folder = 'INBOX' 
                    WHERE id = ?
                `, [state.id]);
                return res.json({ success: true, action: 'restored' });
            } else {
                // Move to trash
                await database.run(`
                    UPDATE mail_user_states 
                    SET is_trashed = 1, trashed_at = CURRENT_TIMESTAMP, folder = 'TRASH' 
                    WHERE id = ?
                `, [state.id]);
                return res.json({ success: true, action: 'trashed' });
            }
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    app.post('/api/mail/messages/batch', requireAuth, async (req, res) => {
        try {
            const database = db();
            const userId = req.authUser.id;
            const { messageIds = [], action } = req.body;

            if (!Array.isArray(messageIds) || messageIds.length === 0) {
                return res.status(400).json({ success: false, message: "No messages specified." });
            }

            const cleanIds = messageIds.map(id => parseInt(id, 10)).filter(id => !isNaN(id));

            if (action === 'mark_read') {
                await database.run(`
                    UPDATE mail_user_states 
                    SET is_read = 1, read_at = CURRENT_TIMESTAMP
                    WHERE user_id = ? AND message_id IN (${cleanIds.join(',')})
                `, [userId]);
            } else if (action === 'mark_unread') {
                await database.run(`
                    UPDATE mail_user_states 
                    SET is_read = 0, read_at = NULL
                    WHERE user_id = ? AND message_id IN (${cleanIds.join(',')})
                `, [userId]);
            } else if (action === 'trash') {
                await database.run(`
                    UPDATE mail_user_states 
                    SET is_trashed = 1, trashed_at = CURRENT_TIMESTAMP, folder = 'TRASH'
                    WHERE user_id = ? AND message_id IN (${cleanIds.join(',')})
                `, [userId]);
            } else if (action === 'restore') {
                await database.run(`
                    UPDATE mail_user_states 
                    SET is_trashed = 0, trashed_at = NULL, folder = 'INBOX'
                    WHERE user_id = ? AND message_id IN (${cleanIds.join(',')})
                `, [userId]);
            } else if (action === 'permanent_delete') {
                await database.run(`
                    UPDATE mail_user_states 
                    SET is_deleted = 1
                    WHERE user_id = ? AND message_id IN (${cleanIds.join(',')})
                `, [userId]);
            } else if (action === 'archive') {
                await database.run(`
                    UPDATE mail_user_states 
                    SET is_archived = 1, folder = 'ARCHIVE'
                    WHERE user_id = ? AND message_id IN (${cleanIds.join(',')})
                `, [userId]);
            }

            res.json({ success: true, count: cleanIds.length, action });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 7. HELPDESK CATEGORIES (CONFIGURABLE: IT & MAINTENANCE)
    // =========================================================================
    app.get('/api/helpdesk/categories', requireAuth, async (req, res) => {
        try {
            const database = db();
            const { domain, all } = req.query;
            let query = 'SELECT * FROM helpdesk_categories WHERE is_active = 1';
            const params = [];
            const canViewAll = Boolean(req.authUser.perms?.canSettings);

            if (all === 'true' && canViewAll) {
                query = 'SELECT * FROM helpdesk_categories WHERE 1=1';
            }
            if (domain && domain !== 'All') {
                const normDomain = (domain === 'Maintenance' || domain === 'Maintenance Helpdesk') ? 'Maintenance' : 'IT';
                query += ' AND domain = ?';
                params.push(normDomain);
            }
            query += ' ORDER BY display_order ASC, name ASC';

            const categories = await database.all(query, params);
            res.json({ success: true, categories });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    app.post('/api/helpdesk/categories', requireAuth, async (req, res) => {
        try {
            if (!req.authUser || !req.authUser.perms || !req.authUser.perms.canSettings) {
                return res.status(403).json({ 
                    success: false, 
                    message: "Forbidden: Configuring ticket categories requires both 'Assigned Tickets' and 'All Tickets' permissions." 
                });
            }

            const { name, description = '', domain = 'IT', display_order = 0 } = req.body;
            const normDomain = (domain === 'Maintenance' || domain === 'Maintenance Helpdesk') ? 'Maintenance' : 'IT';

            const isAuthorized = req.authUser.isAdmin || 
                req.authUser.perms?.isHelpdeskAdmin || 
                (normDomain === 'IT' && req.authUser.perms?.canSupportIt && req.authUser.perms?.isItManager) ||
                (normDomain === 'Maintenance' && req.authUser.perms?.canSupportMaint && req.authUser.perms?.isMaintManager);

            if (!isAuthorized) {
                return res.status(403).json({ 
                    success: false, 
                    message: `You do not have permission to configure ${normDomain} Helpdesk categories.` 
                });
            }

            if (!name || !name.trim()) {
                return res.status(400).json({ success: false, message: "Category name is required." });
            }

            const database = db();
            const existing = await database.get(
                'SELECT id FROM helpdesk_categories WHERE LOWER(name) = LOWER(?) AND domain = ?',
                [name.trim(), normDomain]
            );
            if (existing) {
                return res.status(400).json({ 
                    success: false, 
                    message: `Category "${name.trim()}" already exists in ${normDomain} Helpdesk.` 
                });
            }

            const ins = await database.run(`
                INSERT INTO helpdesk_categories (name, description, domain, display_order, is_active)
                VALUES (?, ?, ?, ?, 1)
            `, [name.trim(), description.trim(), normDomain, parseInt(display_order, 10) || 0]);

            res.json({ success: true, id: ins.lastID, message: "Category created successfully." });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    app.put('/api/helpdesk/categories/:id', requireAuth, async (req, res) => {
        try {
            const database = db();
            const catId = parseInt(req.params.id, 10);
            const current = await database.get('SELECT * FROM helpdesk_categories WHERE id = ?', [catId]);
            if (!current) {
                return res.status(404).json({ success: false, message: "Category not found." });
            }

            if (!req.authUser || !req.authUser.perms || !req.authUser.perms.canSettings) {
                return res.status(403).json({ 
                    success: false, 
                    message: "Forbidden: Modifying ticket categories requires both 'Assigned Tickets' and 'All Tickets' permissions." 
                });
            }

            const { name, description, domain, is_active, display_order } = req.body;
            const targetDomain = domain ? ((domain === 'Maintenance' || domain === 'Maintenance Helpdesk') ? 'Maintenance' : 'IT') : current.domain;

            const isAuthorized = req.authUser.isAdmin || 
                req.authUser.perms?.isHelpdeskAdmin || 
                (targetDomain === 'IT' && req.authUser.perms?.canSupportIt && req.authUser.perms?.isItManager) ||
                (targetDomain === 'Maintenance' && req.authUser.perms?.canSupportMaint && req.authUser.perms?.isMaintManager);

            if (!isAuthorized) {
                return res.status(403).json({ 
                    success: false, 
                    message: `You do not have permission to modify ${targetDomain} Helpdesk categories.` 
                });
            }

            const checkName = name ? name.trim() : current.name;
            const duplicate = await database.get(
                'SELECT id FROM helpdesk_categories WHERE LOWER(name) = LOWER(?) AND domain = ? AND id != ?',
                [checkName, targetDomain, catId]
            );
            if (duplicate) {
                return res.status(400).json({ 
                    success: false, 
                    message: `Category "${checkName}" already exists in ${targetDomain} Helpdesk.` 
                });
            }

            let isActiveVal = null;
            if (typeof is_active === 'boolean') isActiveVal = is_active ? 1 : 0;
            else if (is_active === 0 || is_active === 1 || is_active === '0' || is_active === '1') isActiveVal = parseInt(is_active, 10);

            await database.run(`
                UPDATE helpdesk_categories 
                SET name = COALESCE(?, name),
                    description = COALESCE(?, description),
                    domain = COALESCE(?, domain),
                    is_active = COALESCE(?, is_active),
                    display_order = COALESCE(?, display_order)
                WHERE id = ?
            `, [
                name ? name.trim() : null, 
                description !== undefined ? description.trim() : null, 
                targetDomain, 
                isActiveVal, 
                display_order !== undefined && display_order !== null ? parseInt(display_order, 10) : null, 
                catId
            ]);

            res.json({ success: true, message: "Category updated successfully." });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 8. TICKET CREATION & LISTING (MY, ASSIGNED, ALL)
    // =========================================================================
    app.post('/api/helpdesk/tickets', requireAuth, async (req, res) => {
        try {
            const database = db();
            const requester = req.authUser;
            const {
                categoryId,
                categoryName,
                subject,
                description,
                priority = 'Normal',
                attachmentIds = [],
                departmentId,
                domain: inputDomain
            } = req.body;

            if (!subject || !subject.trim()) {
                return res.status(400).json({ success: false, message: "Subject is required." });
            }
            if (!description || !description.trim()) {
                return res.status(400).json({ success: false, message: "Detailed description is required." });
            }

            // Resolve category and domain
            let catName = categoryName;
            let catId = categoryId;
            let tDomain = inputDomain;
            if (catId) {
                const c = await database.get('SELECT name, domain FROM helpdesk_categories WHERE id = ?', [catId]);
                if (c) {
                    if (!catName) catName = c.name;
                    if (!tDomain) tDomain = c.domain;
                }
            } else if (catName) {
                const c = await database.get('SELECT id, domain FROM helpdesk_categories WHERE name = ?', [catName]);
                if (c) {
                    if (!catId) catId = c.id;
                    if (!tDomain) tDomain = c.domain;
                }
            }
            if (!tDomain) tDomain = 'IT';
            if (!catName) catName = tDomain === 'Maintenance' ? 'Other Maintenance Request' : 'Other IT Request';

            // Strict Role-Based Ticket Creation Permission Check
            if (tDomain === 'IT' && (!requester.perms.canIt || !requester.perms.canItMy)) {
                return res.status(403).json({ success: false, message: "Forbidden: IT complaint access or My Tickets permission is disabled for your account." });
            }
            if (tDomain === 'Maintenance' && (!requester.perms.canMaintenance || !requester.perms.canMaintMy)) {
                return res.status(403).json({ success: false, message: "Forbidden: Maintenance complaint access or My Tickets permission is disabled for your account." });
            }

            const deptId = departmentId || requester.departmentId || null;
            const ticketNo = await generateTicketNumber(database);

            // Insert Ticket with explicit domain and assigned team
            const ins = await database.run(`
                INSERT INTO helpdesk_tickets (
                    ticket_no, domain, requested_by, department_id, category_id,
                    category_name, priority, status, subject, description, assigned_team
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Open', ?, ?, ?)
            `, [
                ticketNo,
                tDomain,
                requester.id,
                deptId,
                catId,
                catName,
                priority,
                subject.trim(),
                description.trim(),
                tDomain
            ]);

            const ticketId = ins.lastID;

            // Log Initial Activity
            await database.run(`
                INSERT INTO helpdesk_ticket_activities (
                    ticket_id, user_id, activity_type, new_value, comment
                ) VALUES (?, ?, 'created', 'Open', 'Ticket created by requester')
            `, [ticketId, requester.id]);

            // Link attachments if provided
            if (Array.isArray(attachmentIds) && attachmentIds.length > 0) {
                for (const attId of attachmentIds) {
                    await database.run(`
                        UPDATE mail_attachments SET ticket_id = ? WHERE id = ? AND uploaded_by = ?
                    `, [ticketId, attId, requester.id]);
                }
            }

            // Notify authorized managers/support for this specific domain
            let managerQuery = '';
            if (tDomain === 'IT') {
                managerQuery = `
                    SELECT u.id FROM users u
                    LEFT JOIN user_mail_helpdesk_permissions p ON u.id = p.user_id
                    WHERE p.is_it_manager = 1 OR p.can_support_it = 1 OR p.is_helpdesk_admin = 1
                       OR LOWER(u.authentication) LIKE '%admin%'
                `;
            } else {
                managerQuery = `
                    SELECT u.id FROM users u
                    LEFT JOIN user_mail_helpdesk_permissions p ON u.id = p.user_id
                    WHERE p.is_maint_manager = 1 OR p.can_support_maint = 1 OR p.is_helpdesk_admin = 1
                       OR LOWER(u.authentication) LIKE '%admin%'
                `;
            }

            const managersToNotify = await database.all(managerQuery);
            for (const su of managersToNotify) {
                if (su.id !== requester.id) {
                    await createNotification(database, {
                        userId: su.id,
                        type: 'ticket_created',
                        title: `New ${tDomain} Ticket: ${ticketNo}`,
                        message: `[${priority}] ${subject.trim()} by ${requester.username}`,
                        linkType: 'ticket',
                        linkId: ticketId
                    });
                }
            }

            res.json({
                success: true,
                message: `${tDomain} ticket created successfully.`,
                ticketNo,
                ticketId,
                domain: tDomain
            });
        } catch (e) {
            console.error("Error creating ticket:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // My Tickets View (Normal staff see ONLY their own submitted tickets in authorized domains)
    app.get('/api/helpdesk/tickets/my', requireAuth, async (req, res) => {
        try {
            const database = db();
            const user = req.authUser;
            const userId = user.id;
            const { status, priority, category, search, domain = 'IT', page = 1, limit = 20 } = req.query;
            const p = Math.max(1, parseInt(page, 10));
            const l = Math.max(1, Math.min(100, parseInt(limit, 10)));
            const offset = (p - 1) * l;

            // Authorization
            if (domain === 'IT' && (!user.perms.canIt || !user.perms.canItMy)) {
                return res.status(403).json({ success: false, message: "Forbidden: IT complaint access or My Tickets permission is disabled for your account." });
            }
            if (domain === 'Maintenance' && (!user.perms.canMaintenance || !user.perms.canMaintMy)) {
                return res.status(403).json({ success: false, message: "Forbidden: Maintenance complaint access or My Tickets permission is disabled for your account." });
            }

            // Normal user sees ONLY their own tickets
            let where = `WHERE t.requested_by = ? AND (t.domain = ? OR (t.domain IS NULL AND ? = 'IT'))`;
            const params = [userId, domain, domain];

            if (status) {
                where += ` AND t.status = ?`;
                params.push(status);
            }
            if (priority) {
                where += ` AND t.priority = ?`;
                params.push(priority);
            }
            if (category) {
                where += ` AND t.category_name = ?`;
                params.push(category);
            }
            if (search) {
                where += ` AND (t.ticket_no LIKE ? OR t.subject LIKE ? OR t.description LIKE ?)`;
                const term = `%${search.trim()}%`;
                params.push(term, term, term);
            }

            const countRow = await database.get(`SELECT COUNT(*) as total FROM helpdesk_tickets t ${where}`, params);
            const total = countRow ? countRow.total : 0;

            const tickets = await database.all(`
                SELECT t.*, u.username as requester_username,
                       a.username as assigned_username,
                       d.name as department_name,
                       (SELECT COUNT(*) FROM mail_attachments att WHERE att.ticket_id = t.id) as attachment_count
                FROM helpdesk_tickets t
                LEFT JOIN users u ON t.requested_by = u.id
                LEFT JOIN users a ON t.assigned_to = a.id
                LEFT JOIN departments d ON t.department_id = d.id
                ${where}
                ORDER BY t.created_at DESC
                LIMIT ? OFFSET ?
            `, [...params, l, offset]);

            res.json({
                success: true,
                page: p,
                limit: l,
                total,
                totalPages: Math.ceil(total / l) || 1,
                tickets,
                domain
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Assigned Tickets View (Only authorized support & managers for that domain)
    app.get('/api/helpdesk/tickets/assigned', requireAuth, async (req, res) => {
        try {
            const database = db();
            const user = req.authUser;
            const userId = user.id;
            const { status, priority, category, search, domain = 'IT', page = 1, limit = 20, unassignedOnly = 'false' } = req.query;
            const p = Math.max(1, parseInt(page, 10));
            const l = Math.max(1, Math.min(100, parseInt(limit, 10)));
            const offset = (p - 1) * l;

            if (domain === 'IT' && !user.perms.canIt) {
                return res.status(403).json({ success: false, message: "Forbidden: IT complaint access is disabled for your account." });
            }
            if (domain === 'Maintenance' && !user.perms.canMaintenance) {
                return res.status(403).json({ success: false, message: "Forbidden: Maintenance complaint access is disabled for your account." });
            }

            const isAuthorized = domain === 'IT' ? user.perms.canSupportIt : user.perms.canSupportMaint;

            if (!isAuthorized) {
                return res.status(403).json({ success: false, message: `Forbidden: Assigned tickets view is restricted to ${domain} Support and Managers.` });
            }

            const isDomainManager = domain === 'IT' ? user.perms.isItManager : user.perms.isMaintManager;
            let where = `WHERE (t.domain = ? OR (t.domain IS NULL AND ? = 'IT'))`;
            const params = [domain, domain];

            if (isDomainManager && req.query.assigned_to) {
                where += ` AND t.assigned_to = ?`;
                params.push(req.query.assigned_to);
            } else if (isDomainManager && unassignedOnly === 'true') {
                where += ` AND t.assigned_to IS NULL`;
            } else {
                where += ` AND t.assigned_to = ?`;
                params.push(userId);
            }

            if (status) {
                where += ` AND t.status = ?`;
                params.push(status);
            }
            if (priority) {
                where += ` AND t.priority = ?`;
                params.push(priority);
            }
            if (category) {
                where += ` AND t.category_name = ?`;
                params.push(category);
            }
            if (search) {
                where += ` AND (t.ticket_no LIKE ? OR t.subject LIKE ? OR u.username LIKE ?)`;
                const term = `%${search.trim()}%`;
                params.push(term, term, term);
            }

            const countRow = await database.get(`
                SELECT COUNT(*) as total 
                FROM helpdesk_tickets t 
                LEFT JOIN users u ON t.requested_by = u.id
                ${where}
            `, params);
            const total = countRow ? countRow.total : 0;

            const tickets = await database.all(`
                SELECT t.*, u.username as requester_username,
                       a.username as assigned_username,
                       d.name as department_name,
                       (SELECT COUNT(*) FROM mail_attachments att WHERE att.ticket_id = t.id) as attachment_count
                FROM helpdesk_tickets t
                LEFT JOIN users u ON t.requested_by = u.id
                LEFT JOIN users a ON t.assigned_to = a.id
                LEFT JOIN departments d ON t.department_id = d.id
                ${where}
                ORDER BY CASE t.priority WHEN 'Critical' THEN 1 WHEN 'High' THEN 2 WHEN 'Normal' THEN 3 ELSE 4 END, t.created_at DESC
                LIMIT ? OFFSET ?
            `, [...params, l, offset]);

            res.json({
                success: true,
                page: p,
                limit: l,
                total,
                totalPages: Math.ceil(total / l) || 1,
                tickets,
                domain
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // All Tickets View (Restricted by domain: IT Manager sees only IT; Maintenance Manager sees only Maintenance)
    app.get('/api/helpdesk/tickets/all', requireAuth, async (req, res) => {
        try {
            const database = db();
            const user = req.authUser;
            const {
                domain = 'IT',
                ticket_no,
                requester,
                department_id,
                category,
                priority,
                status,
                assigned_to,
                from_date,
                to_date,
                search,
                page = 1,
                limit = 20
            } = req.query;

            if (domain === 'IT' && !user.perms.canIt) {
                return res.status(403).json({ success: false, message: "Forbidden: IT complaint access is disabled for your account." });
            }
            if (domain === 'Maintenance' && !user.perms.canMaintenance) {
                return res.status(403).json({ success: false, message: "Forbidden: Maintenance complaint access is disabled for your account." });
            }

            // Strict domain separation: IT Manager can view only IT tickets; Maintenance Manager can view only Maintenance tickets.
            let isAllowed = false;
            if (domain === 'IT' && user.perms.isItManager) {
                isAllowed = true;
            } else if (domain === 'Maintenance' && user.perms.isMaintManager) {
                isAllowed = true;
            }

            if (!isAllowed) {
                return res.status(403).json({
                    success: false,
                    message: `Forbidden: Access to all ${domain} tickets is restricted to authorized ${domain} Managers and Administrators.`
                });
            }

            const p = Math.max(1, parseInt(page, 10));
            const l = Math.max(1, Math.min(100, parseInt(limit, 10)));
            const offset = (p - 1) * l;

            let where = `WHERE (t.domain = ? OR (t.domain IS NULL AND ? = 'IT'))`;
            const params = [domain, domain];

            if (ticket_no) {
                where += ` AND t.ticket_no LIKE ?`;
                params.push(`%${ticket_no.trim()}%`);
            }
            if (requester) {
                where += ` AND u.username LIKE ?`;
                params.push(`%${requester.trim()}%`);
            }
            if (department_id) {
                where += ` AND t.department_id = ?`;
                params.push(department_id);
            }
            if (category) {
                where += ` AND t.category_name = ?`;
                params.push(category);
            }
            if (priority) {
                where += ` AND t.priority = ?`;
                params.push(priority);
            }
            if (status) {
                where += ` AND t.status = ?`;
                params.push(status);
            }
            if (assigned_to) {
                where += ` AND t.assigned_to = ?`;
                params.push(assigned_to);
            }
            if (from_date) {
                where += ` AND date(t.created_at) >= date(?)`;
                params.push(from_date);
            }
            if (to_date) {
                where += ` AND date(t.created_at) <= date(?)`;
                params.push(to_date);
            }
            if (search) {
                where += ` AND (t.ticket_no LIKE ? OR t.subject LIKE ? OR t.description LIKE ? OR u.username LIKE ?)`;
                const term = `%${search.trim()}%`;
                params.push(term, term, term, term);
            }

            const countRow = await database.get(`
                SELECT COUNT(*) as total 
                FROM helpdesk_tickets t
                LEFT JOIN users u ON t.requested_by = u.id
                ${where}
            `, params);
            const total = countRow ? countRow.total : 0;

            const tickets = await database.all(`
                SELECT t.*, u.username as requester_username,
                       a.username as assigned_username,
                       d.name as department_name,
                       (SELECT COUNT(*) FROM mail_attachments att WHERE att.ticket_id = t.id) as attachment_count
                FROM helpdesk_tickets t
                LEFT JOIN users u ON t.requested_by = u.id
                LEFT JOIN users a ON t.assigned_to = a.id
                LEFT JOIN departments d ON t.department_id = d.id
                ${where}
                ORDER BY t.created_at DESC
                LIMIT ? OFFSET ?
            `, [...params, l, offset]);

            res.json({
                success: true,
                page: p,
                limit: l,
                total,
                totalPages: Math.ceil(total / l) || 1,
                tickets,
                domain
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Ticket Details (with domain authorization and hiding of internal staff-only notes for normal users)
    app.get('/api/helpdesk/tickets/:id', requireAuth, async (req, res) => {
        try {
            const database = db();
            const ticketId = parseInt(req.params.id, 10);
            const user = req.authUser;

            const ticket = await database.get(`
                SELECT t.*, 
                       u.username as requester_username, u.authentication as requester_role,
                       a.username as assigned_username, a.authentication as assigned_role,
                       d.name as department_name,
                       res_u.username as resolver_username,
                       cls_u.username as closer_username,
                       reop_u.username as reopener_username
                FROM helpdesk_tickets t
                LEFT JOIN users u ON t.requested_by = u.id
                LEFT JOIN users a ON t.assigned_to = a.id
                LEFT JOIN departments d ON t.department_id = d.id
                LEFT JOIN users res_u ON t.resolved_by = res_u.id
                LEFT JOIN users cls_u ON t.closed_by = cls_u.id
                LEFT JOIN users reop_u ON t.reopened_by = reop_u.id
                WHERE t.id = ?
            `, [ticketId]);

            if (!ticket) {
                return res.status(404).json({ success: false, message: "Ticket not found." });
            }

            const tDomain = ticket.domain || 'IT';
            if (tDomain === 'IT' && !user.perms.canIt) {
                return res.status(403).json({ success: false, message: "Forbidden: IT complaint access is disabled for your account." });
            }
            if (tDomain === 'Maintenance' && !user.perms.canMaintenance) {
                return res.status(403).json({ success: false, message: "Forbidden: Maintenance complaint access is disabled for your account." });
            }

            const hasMy = Boolean(tDomain === 'IT' ? user.perms.canItMy : user.perms.canMaintMy);
            const hasAssigned = Boolean(tDomain === 'IT' ? user.perms.canSupportIt : user.perms.canSupportMaint);
            const isDomainManager = Boolean((tDomain === 'IT' && user.perms.isItManager) ||
                                            (tDomain === 'Maintenance' && user.perms.isMaintManager));

            const isRequester = ticket.requested_by === user.id && hasMy;
            const isAssignee = ticket.assigned_to === user.id && hasAssigned;

            // Authorization: Requester with My Tickets, Assignee with Assigned Tickets, or Domain Manager with All Tickets
            if (!isRequester && !isAssignee && !isDomainManager) {
                return res.status(403).json({ success: false, message: `Forbidden: You are not authorized to view this ${tDomain} ticket.` });
            }

            // Chronological Activity History: Hide is_internal notes from normal requesters
            let actQuery = `
                SELECT a.*, u.username, u.authentication as role
                FROM helpdesk_ticket_activities a
                LEFT JOIN users u ON a.user_id = u.id
                WHERE a.ticket_id = ?
            `;
            const actParams = [ticketId];
            if (!isDomainManager) {
                actQuery += ` AND (a.is_internal = 0 OR a.is_internal IS NULL)`;
            }
            actQuery += ` ORDER BY a.created_at ASC`;

            const activities = await database.all(actQuery, actParams);

            // Ticket Attachments
            const attachments = await database.all(`
                SELECT id, original_filename, stored_filename, file_size, mime_type, created_at, uploaded_by
                FROM mail_attachments
                WHERE ticket_id = ?
            `, [ticketId]);

            res.json({
                success: true,
                ticket,
                activities,
                attachments,
                permissions: {
                    canAssign: isDomainManager,
                    canChangeStatus: isDomainManager || isRequester || isAssignee,
                    canClose: isDomainManager || isRequester,
                    canReopen: isDomainManager || isRequester,
                    canInternalNote: isDomainManager
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 9. TICKET ACTIONS: ASSIGN, STATUS CHANGE, COMMENT
    // =========================================================================
    app.put('/api/helpdesk/tickets/:id/assign', requireAuth, async (req, res) => {
        try {
            const database = db();
            const user = req.authUser;
            const ticketId = parseInt(req.params.id, 10);
            const { assignedToUserId, comment } = req.body;

            const ticket = await database.get('SELECT * FROM helpdesk_tickets WHERE id = ?', [ticketId]);
            if (!ticket) return res.status(404).json({ success: false, message: "Ticket not found." });

            const tDomain = ticket.domain || 'IT';
            if (tDomain === 'IT' && !user.perms.canIt) {
                return res.status(403).json({ success: false, message: "Forbidden: IT complaint access is disabled for your account." });
            }
            if (tDomain === 'Maintenance' && !user.perms.canMaintenance) {
                return res.status(403).json({ success: false, message: "Forbidden: Maintenance complaint access is disabled for your account." });
            }

            const isDomainManager = (tDomain === 'IT' && user.perms.isItManager) ||
                                    (tDomain === 'Maintenance' && user.perms.isMaintManager);

            if (!isDomainManager) {
                return res.status(403).json({ success: false, message: `Forbidden: Only authorized ${tDomain} Managers and Administrators can assign tickets.` });
            }

            const targetUser = await database.get('SELECT id, username FROM users WHERE id = ?', [assignedToUserId]);
            if (!targetUser) return res.status(400).json({ success: false, message: "Assigned user does not exist." });

            const oldAssignee = ticket.assigned_to ? await database.get('SELECT username FROM users WHERE id = ?', [ticket.assigned_to]) : null;
            const newStatus = ticket.status === 'Open' ? 'Assigned' : ticket.status;

            await database.run(`
                UPDATE helpdesk_tickets 
                SET assigned_to = ?, assigned_at = CURRENT_TIMESTAMP, status = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [targetUser.id, newStatus, ticketId]);

            // Log activity
            await database.run(`
                INSERT INTO helpdesk_ticket_activities (
                    ticket_id, user_id, activity_type, old_value, new_value, comment
                ) VALUES (?, ?, 'assigned', ?, ?, ?)
            `, [
                ticketId,
                user.id,
                oldAssignee ? oldAssignee.username : 'Unassigned',
                targetUser.username,
                comment || `Assigned to ${targetUser.username}`
            ]);

            // Notify assigned user
            await createNotification(database, {
                userId: targetUser.id,
                type: 'ticket_assigned',
                title: `${tDomain} Ticket Assigned: ${ticket.ticket_no}`,
                message: `You were assigned ticket ${ticket.ticket_no} - ${ticket.subject}`,
                linkType: 'ticket',
                linkId: ticketId
            });

            // Notify requester
            await createNotification(database, {
                userId: ticket.requested_by,
                type: 'ticket_assigned',
                title: `Ticket Update: ${ticket.ticket_no}`,
                message: `Your ticket has been assigned to ${targetUser.username}`,
                linkType: 'ticket',
                linkId: ticketId
            });

            res.json({ success: true, message: `Ticket assigned to ${targetUser.username}`, newStatus });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    app.put('/api/helpdesk/tickets/:id/status', requireAuth, async (req, res) => {
        try {
            const database = db();
            const ticketId = parseInt(req.params.id, 10);
            const user = req.authUser;
            const { status: newStatus, notes, resolutionNotes } = req.body;

            const allowedStatuses = ['Open', 'Assigned', 'In Progress', 'On Hold', 'Resolved', 'Closed', 'Reopened'];
            if (!allowedStatuses.includes(newStatus)) {
                return res.status(400).json({ success: false, message: `Invalid status: ${newStatus}` });
            }

            const ticket = await database.get('SELECT * FROM helpdesk_tickets WHERE id = ?', [ticketId]);
            if (!ticket) return res.status(404).json({ success: false, message: "Ticket not found." });

            const tDomain = ticket.domain || 'IT';
            if (tDomain === 'IT' && !user.perms.canIt) {
                return res.status(403).json({ success: false, message: "Forbidden: IT complaint access is disabled for your account." });
            }
            if (tDomain === 'Maintenance' && !user.perms.canMaintenance) {
                return res.status(403).json({ success: false, message: "Forbidden: Maintenance complaint access is disabled for your account." });
            }

            const oldStatus = ticket.status;
            const hasMy = Boolean(tDomain === 'IT' ? user.perms.canItMy : user.perms.canMaintMy);
            const hasAssigned = Boolean(tDomain === 'IT' ? user.perms.canSupportIt : user.perms.canSupportMaint);
            const isDomainManager = Boolean((tDomain === 'IT' && user.perms.isItManager) ||
                                            (tDomain === 'Maintenance' && user.perms.isMaintManager));

            const isRequester = ticket.requested_by === user.id && hasMy;
            const isAssignee = ticket.assigned_to === user.id && hasAssigned;

            // Permission checks
            if (newStatus === 'Closed' && !isDomainManager && !isRequester) {
                return res.status(403).json({ success: false, message: "Only the requester or authorized manager can close a ticket." });
            }
            if (newStatus === 'Reopened' && !isDomainManager && !isRequester) {
                return res.status(403).json({ success: false, message: "Only the requester or authorized manager can reopen a ticket." });
            }
            if (!isRequester && !isDomainManager && !isAssignee) {
                return res.status(403).json({ success: false, message: `Forbidden: You are not authorized to update this ${tDomain} ticket's status.` });
            }

            let updateSql = `UPDATE helpdesk_tickets SET status = ?, updated_at = CURRENT_TIMESTAMP`;
            const updateParams = [newStatus];

            if (newStatus === 'Resolved') {
                updateSql += `, resolution_notes = ?, resolved_by = ?, resolved_at = CURRENT_TIMESTAMP`;
                updateParams.push(resolutionNotes || notes || 'Resolved by support staff', user.id);
            } else if (newStatus === 'Closed') {
                updateSql += `, closed_by = ?, closed_at = CURRENT_TIMESTAMP`;
                updateParams.push(user.id);
            } else if (newStatus === 'Reopened') {
                updateSql += `, reopened_by = ?, reopened_at = CURRENT_TIMESTAMP, reopened_count = reopened_count + 1`;
                updateParams.push(user.id);
            }

            updateSql += ` WHERE id = ?`;
            updateParams.push(ticketId);

            await database.run(updateSql, updateParams);

            // Log activity
            await database.run(`
                INSERT INTO helpdesk_ticket_activities (
                    ticket_id, user_id, activity_type, old_value, new_value, comment
                ) VALUES (?, ?, 'status_change', ?, ?, ?)
            `, [
                ticketId,
                user.id,
                oldStatus,
                newStatus,
                resolutionNotes || notes || `Status changed from ${oldStatus} to ${newStatus}`
            ]);

            // Notify parties
            const notifyTarget = isRequester ? ticket.assigned_to : ticket.requested_by;
            if (notifyTarget) {
                await createNotification(database, {
                    userId: notifyTarget,
                    type: 'ticket_status',
                    title: `Ticket ${ticket.ticket_no}: ${newStatus}`,
                    message: `Status changed to ${newStatus} by ${user.username}`,
                    linkType: 'ticket',
                    linkId: ticketId
                });
            }

            res.json({ success: true, message: `Status updated to ${newStatus}`, oldStatus, newStatus });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    app.post('/api/helpdesk/tickets/:id/comments', requireAuth, async (req, res) => {
        try {
            const database = db();
            const ticketId = parseInt(req.params.id, 10);
            const user = req.authUser;
            const { comment, isInternal = false, attachmentIds = [] } = req.body;

            if (!comment || !comment.trim()) {
                return res.status(400).json({ success: false, message: "Comment cannot be empty." });
            }

            const ticket = await database.get('SELECT * FROM helpdesk_tickets WHERE id = ?', [ticketId]);
            if (!ticket) return res.status(404).json({ success: false, message: "Ticket not found." });

            const tDomain = ticket.domain || 'IT';
            if (tDomain === 'IT' && !user.perms.canIt) {
                return res.status(403).json({ success: false, message: "Forbidden: IT complaint access is disabled for your account." });
            }
            if (tDomain === 'Maintenance' && !user.perms.canMaintenance) {
                return res.status(403).json({ success: false, message: "Forbidden: Maintenance complaint access is disabled for your account." });
            }

            const hasMy = Boolean(tDomain === 'IT' ? user.perms.canItMy : user.perms.canMaintMy);
            const hasAssigned = Boolean(tDomain === 'IT' ? user.perms.canSupportIt : user.perms.canSupportMaint);
            const isDomainManager = Boolean((tDomain === 'IT' && user.perms.isItManager) ||
                                            (tDomain === 'Maintenance' && user.perms.isMaintManager));

            const isRequester = ticket.requested_by === user.id && hasMy;
            const isAssignee = ticket.assigned_to === user.id && hasAssigned;

            if (!isRequester && !isAssignee && !isDomainManager) {
                return res.status(403).json({ success: false, message: "Forbidden: You cannot comment on this ticket." });
            }

            // Internal notes can ONLY be added by authorized managers and admins
            const markInternal = (isInternal && isDomainManager) ? 1 : 0;

            const ins = await database.run(`
                INSERT INTO helpdesk_ticket_activities (
                    ticket_id, user_id, activity_type, comment, is_internal
                ) VALUES (?, ?, 'comment', ?, ?)
            `, [ticketId, user.id, comment.trim(), markInternal]);

            const activityId = ins.lastID;

            // Link attachments if provided
            if (Array.isArray(attachmentIds) && attachmentIds.length > 0) {
                for (const attId of attachmentIds) {
                    await database.run(`
                        UPDATE mail_attachments SET ticket_id = ?, ticket_activity_id = ? WHERE id = ?
                    `, [ticketId, activityId, attId]);
                }
            }

            // Update ticket updated_at
            await database.run('UPDATE helpdesk_tickets SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', [ticketId]);

            // Notify recipient if public comment
            if (!markInternal) {
                const notifyUser = isRequester ? ticket.assigned_to : ticket.requested_by;
                if (notifyUser && notifyUser !== user.id) {
                    await createNotification(database, {
                        userId: notifyUser,
                        type: 'ticket_comment',
                        title: `New Comment: ${ticket.ticket_no}`,
                        message: `${user.username}: ${comment.trim().substring(0, 100)}`,
                        linkType: 'ticket',
                        linkId: ticketId
                    });
                }
            }

            res.json({ success: true, message: "Comment added successfully.", activityId, isInternal: Boolean(markInternal) });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 10. DASHBOARD STATS & RECENT ACTIVITIES (REAL DATABASE DATA)
    // =========================================================================
    app.get('/api/mail-helpdesk/dashboard', requireAuth, async (req, res) => {
        try {
            const database = db();
            const user = req.authUser;
            const userId = user.id;

            let totalReceivedCnt = 0;
            let unreadMessagesCnt = 0;
            let sentMessagesCnt = 0;
            let recentMessages = [];

            if (user.perms.canMail) {
                // 1. Total Received Messages
                const totalReceived = await database.get(`
                    SELECT COUNT(*) as cnt FROM mail_user_states 
                    WHERE user_id = ? AND participant_role = 'recipient' AND is_deleted = 0
                `, [userId]);
                totalReceivedCnt = totalReceived ? totalReceived.cnt : 0;

                // 2. Unread Messages
                const unreadMessages = await database.get(`
                    SELECT COUNT(*) as cnt FROM mail_user_states s
                    JOIN mail_messages m ON s.message_id = m.id
                    WHERE s.user_id = ? AND s.participant_role = 'recipient' 
                      AND s.folder = 'INBOX' AND s.is_read = 0 AND s.is_deleted = 0 
                      AND s.is_trashed = 0 AND s.is_archived = 0 AND m.is_draft = 0
                `, [userId]);
                unreadMessagesCnt = unreadMessages ? unreadMessages.cnt : 0;

                // 3. Sent Messages
                const sentMessages = await database.get(`
                    SELECT COUNT(*) as cnt FROM mail_user_states s
                    JOIN mail_messages m ON s.message_id = m.id
                    WHERE s.user_id = ? AND s.participant_role = 'sender' 
                      AND s.folder = 'SENT' AND s.is_deleted = 0 
                      AND s.is_trashed = 0 AND m.is_draft = 0
                `, [userId]);
                sentMessagesCnt = sentMessages ? sentMessages.cnt : 0;

                // Recent Messages (top 5)
                recentMessages = await database.all(`
                    SELECT m.id, m.subject, m.sender_username, m.priority, m.has_attachments,
                           m.sent_at, m.created_at, s.is_read
                    FROM mail_user_states s
                    JOIN mail_messages m ON s.message_id = m.id
                    WHERE s.user_id = ? AND s.participant_role = 'recipient' 
                      AND s.is_trashed = 0 AND s.is_deleted = 0 AND m.is_draft = 0
                    ORDER BY COALESCE(m.sent_at, m.created_at) DESC
                    LIMIT 5
                `, [userId]);
            }

            // Ticket Stats & Feed strictly filtered by authorized domains
            let myOpenTicketsCnt = 0;
            let ticketsAssignedToMeCnt = 0;
            let ticketsInProgressCnt = 0;
            let resolvedTicketsCnt = 0;
            let criticalOpenTicketsCnt = 0;
            let recentTickets = [];

            const canIt = Boolean(user.perms && user.perms.canIt);
            const canMaint = Boolean(user.perms && user.perms.canMaintenance);

            const canItMy = Boolean(canIt && user.perms.canItMy);
            const canMaintMy = Boolean(canMaint && user.perms.canMaintMy);
            const canSupportIt = Boolean(canIt && user.perms.canSupportIt);
            const canSupportMaint = Boolean(canMaint && user.perms.canSupportMaint);

            if (canIt || canMaint) {
                let domainCondition = '';
                const domainParams = [];
                if (canIt && !canMaint) {
                    domainCondition = ` AND (t.domain = 'IT' OR t.domain IS NULL)`;
                } else if (!canIt && canMaint) {
                    domainCondition = ` AND t.domain = 'Maintenance'`;
                }

                // 4. My Open Tickets (strictly if My Tickets permitted)
                if (canItMy || canMaintMy) {
                    let myDomainCond = '';
                    const myDomainParams = [];
                    if (canItMy && !canMaintMy) {
                        myDomainCond = ` AND (t.domain = 'IT' OR t.domain IS NULL)`;
                    } else if (!canItMy && canMaintMy) {
                        myDomainCond = ` AND t.domain = 'Maintenance'`;
                    }
                    const myOpen = await database.get(`
                        SELECT COUNT(*) as cnt FROM helpdesk_tickets t
                        WHERE t.requested_by = ? AND t.status NOT IN ('Resolved', 'Closed') ${myDomainCond}
                    `, [userId, ...myDomainParams]);
                    myOpenTicketsCnt = myOpen ? myOpen.cnt : 0;
                }

                // 5. Tickets Assigned to Me (strictly if Assigned Tickets permitted)
                if (canSupportIt || canSupportMaint) {
                    let asgnDomainCond = '';
                    const asgnDomainParams = [];
                    if (canSupportIt && !canSupportMaint) {
                        asgnDomainCond = ` AND (t.domain = 'IT' OR t.domain IS NULL)`;
                    } else if (!canSupportIt && canSupportMaint) {
                        asgnDomainCond = ` AND t.domain = 'Maintenance'`;
                    }
                    const assigned = await database.get(`
                        SELECT COUNT(*) as cnt FROM helpdesk_tickets t
                        WHERE t.assigned_to = ? AND t.status NOT IN ('Closed') ${asgnDomainCond}
                    `, [userId, ...asgnDomainParams]);
                    ticketsAssignedToMeCnt = assigned ? assigned.cnt : 0;
                }

                // 6. Tickets In Progress
                let inProgSql = `SELECT COUNT(*) as cnt FROM helpdesk_tickets t WHERE t.status = 'In Progress' ${domainCondition}`;
                const inProgParams = [...domainParams];
                if (!user.isAdmin && !user.isSupport) {
                    inProgSql += ` AND t.requested_by = ?`;
                    inProgParams.push(userId);
                }
                const inProg = await database.get(inProgSql, inProgParams);
                ticketsInProgressCnt = inProg ? inProg.cnt : 0;

                // 7. Resolved Tickets
                let resSql = `SELECT COUNT(*) as cnt FROM helpdesk_tickets t WHERE t.status = 'Resolved' ${domainCondition}`;
                const resParams = [...domainParams];
                if (!user.isAdmin && !user.isSupport) {
                    resSql += ` AND t.requested_by = ?`;
                    resParams.push(userId);
                }
                const resRow = await database.get(resSql, resParams);
                resolvedTicketsCnt = resRow ? resRow.cnt : 0;

                // 8. Critical Priority Open Tickets
                let critSql = `SELECT COUNT(*) as cnt FROM helpdesk_tickets t WHERE t.priority = 'Critical' AND t.status NOT IN ('Resolved', 'Closed') ${domainCondition}`;
                const critParams = [...domainParams];
                if (!user.isAdmin && !user.isSupport) {
                    critSql += ` AND t.requested_by = ?`;
                    critParams.push(userId);
                }
                const crit = await database.get(critSql, critParams);
                criticalOpenTicketsCnt = crit ? crit.cnt : 0;

                // Recent Ticket Activity (top 6 accessible to user)
                let recentTicketsQuery = `
                    SELECT t.id, t.ticket_no, t.subject, t.priority, t.status, t.category_name, t.domain,
                           t.updated_at, t.created_at, u.username as requester_username,
                           a.username as assigned_username
                    FROM helpdesk_tickets t
                    LEFT JOIN users u ON t.requested_by = u.id
                    LEFT JOIN users a ON t.assigned_to = a.id
                    WHERE 1=1 ${domainCondition}
                `;
                const recentTicketParams = [...domainParams];
                if (!user.isAdmin && !user.isSupport) {
                    recentTicketsQuery += ` AND (t.requested_by = ? OR t.assigned_to = ?)`;
                    recentTicketParams.push(userId, userId);
                }
                recentTicketsQuery += ` ORDER BY t.updated_at DESC LIMIT 6`;
                recentTickets = await database.all(recentTicketsQuery, recentTicketParams);
            }

            res.json({
                success: true,
                stats: {
                    totalReceived: totalReceivedCnt,
                    unreadMessages: unreadMessagesCnt,
                    sentMessages: sentMessagesCnt,
                    myOpenTickets: myOpenTicketsCnt,
                    ticketsAssignedToMe: ticketsAssignedToMeCnt,
                    ticketsInProgress: ticketsInProgressCnt,
                    resolvedTickets: resolvedTicketsCnt,
                    criticalOpenTickets: criticalOpenTicketsCnt
                },
                recentMessages,
                recentTickets
            });
        } catch (e) {
            console.error("Dashboard Stats Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 11. IN-APP NOTIFICATIONS
    // =========================================================================
    app.get('/api/mail-helpdesk/notifications', requireAuth, async (req, res) => {
        try {
            const database = db();
            const userId = req.authUser.id;

            const unread = await database.get(`
                SELECT COUNT(*) as cnt FROM in_app_notifications
                WHERE user_id = ? AND is_read = 0
            `, [userId]);

            const list = await database.all(`
                SELECT * FROM in_app_notifications
                WHERE user_id = ?
                ORDER BY created_at DESC
                LIMIT 25
            `, [userId]);

            res.json({
                success: true,
                unreadCount: unread ? unread.cnt : 0,
                notifications: list
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    app.post('/api/mail-helpdesk/notifications/:id/read', requireAuth, async (req, res) => {
        try {
            const database = db();
            const notifId = parseInt(req.params.id, 10);
            await database.run(`
                UPDATE in_app_notifications 
                SET is_read = 1, read_at = CURRENT_TIMESTAMP
                WHERE id = ? AND user_id = ?
            `, [notifId, req.authUser.id]);
            res.json({ success: true });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    app.post('/api/mail-helpdesk/notifications/mark-all-read', requireAuth, async (req, res) => {
        try {
            const database = db();
            await database.run(`
                UPDATE in_app_notifications 
                SET is_read = 1, read_at = CURRENT_TIMESTAMP
                WHERE user_id = ? AND is_read = 0
            `, [req.authUser.id]);
            res.json({ success: true });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 12. SECURE ATTACHMENT UPLOAD & AUTHORIZED DOWNLOAD
    // =========================================================================
    app.post('/api/mail-helpdesk/attachments/upload', requireAuth, async (req, res) => {
        try {
            const database = db();
            const user = req.authUser;
            const { filename, mimeType, base64Data, messageId, ticketId } = req.body;

            if (!filename || !base64Data) {
                return res.status(400).json({ success: false, message: "Filename and file data are required." });
            }

            if (messageId || req.body.type === 'mail' || (!ticketId && !req.body.ticketId)) {
                if (!user.perms || !user.perms.canMail) {
                    return res.status(403).json({ success: false, message: "Forbidden: Internal mail access is disabled for your account." });
                }
            }

            // Clean & sanitize filename
            const cleanName = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
            const ext = path.extname(cleanName).toLowerCase().replace('.', '');

            // Dangerous extensions check
            const forbiddenExts = ['exe', 'bat', 'cmd', 'sh', 'vbs', 'js', 'msi', 'ps1', 'jar', 'scr', 'pif', 'com', 'hta', 'cpl'];
            if (forbiddenExts.includes(ext)) {
                return res.status(400).json({ success: false, message: `Uploading executable or script files (.${ext}) is prohibited for hospital security.` });
            }

            // Max size check (default 10MB)
            const settingRow = await database.get("SELECT value FROM mail_helpdesk_settings WHERE key = 'max_upload_size_mb'");
            const maxMb = settingRow ? parseFloat(settingRow.value) : 10;
            const maxBytes = maxMb * 1024 * 1024;

            // Strip data URL prefix if present
            const cleanBase64 = base64Data.replace(/^data:([A-Za-z-+\/]+);base64,/, '');
            const buffer = Buffer.from(cleanBase64, 'base64');

            if (buffer.length > maxBytes) {
                return res.status(400).json({ success: false, message: `File size (${(buffer.length / (1024 * 1024)).toFixed(2)} MB) exceeds allowed limit of ${maxMb} MB.` });
            }

            const storedFilename = `${Date.now()}_${crypto.randomUUID()}_${cleanName}`;
            const targetPath = path.join(storageDir, storedFilename);

            fs.writeFileSync(targetPath, buffer);

            const ins = await database.run(`
                INSERT INTO mail_attachments (
                    message_id, ticket_id, original_filename, stored_filename,
                    file_path, file_size, mime_type, uploaded_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                messageId || null,
                ticketId || null,
                cleanName,
                storedFilename,
                targetPath,
                buffer.length,
                mimeType || 'application/octet-stream',
                user.id
            ]);

            res.json({
                success: true,
                attachment: {
                    id: ins.lastID,
                    original_filename: cleanName,
                    file_size: buffer.length,
                    mime_type: mimeType || 'application/octet-stream'
                }
            });
        } catch (e) {
            console.error("Attachment upload error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    app.get('/api/mail-helpdesk/attachments/:id/download', requireAuth, async (req, res) => {
        try {
            const database = db();
            const attId = parseInt(req.params.id, 10);
            const user = req.authUser;

            const att = await database.get('SELECT * FROM mail_attachments WHERE id = ?', [attId]);
            if (!att) return res.status(404).json({ success: false, message: "Attachment not found." });

            // Authorization check
            let authorized = false;
            if (att.uploaded_by === user.id) {
                // The uploader can always download their uploaded file
                authorized = true;
            } else if (att.message_id) {
                // For mail attachments: Strictly verify user has Mail Access and is an active participant in the conversation thread.
                if (!user.perms || !user.perms.canMail) {
                    return res.status(403).json({ success: false, message: "Forbidden: Internal mail access is disabled for your account." });
                }
                // An administrator does NOT gain access to private mail attachments solely due to their admin role.
                const msgRow = await database.get('SELECT thread_id FROM mail_messages WHERE id = ?', [att.message_id]);
                if (msgRow && msgRow.thread_id) {
                    const perm = await database.get(`
                        SELECT 1 FROM mail_user_states s
                        JOIN mail_messages m ON s.message_id = m.id
                        WHERE m.thread_id = ? AND s.user_id = ? AND s.is_deleted = 0
                        LIMIT 1
                    `, [msgRow.thread_id, user.id]);
                    if (perm) authorized = true;
                }
            } else if (att.ticket_id) {
                // For helpdesk tickets: Requester, assignee, support staff, or manager (requiring active domain permission)
                const tkt = await database.get(`
                    SELECT domain, requested_by, assigned_to FROM helpdesk_tickets WHERE id = ?
                `, [att.ticket_id]);
                if (tkt) {
                    const tDomain = tkt.domain || 'IT';
                    const hasDomainAccess = (tDomain === 'IT' && user.perms.canIt) ||
                                            (tDomain === 'Maintenance' && user.perms.canMaintenance);
                    if (hasDomainAccess) {
                        const isDomainManager = (tDomain === 'IT' && user.perms.isItManager) ||
                                                (tDomain === 'Maintenance' && user.perms.isMaintManager);
                        const isDomainSupport = (tDomain === 'IT' && user.perms.canSupportIt) ||
                                                (tDomain === 'Maintenance' && user.perms.canSupportMaint);
                        if (tkt.requested_by === user.id || tkt.assigned_to === user.id || isDomainManager || isDomainSupport) {
                            authorized = true;
                        }
                    }
                }
            }

            if (!authorized) {
                return res.status(403).json({ success: false, message: "Forbidden: You are not authorized to download this attachment." });
            }

            if (!fs.existsSync(att.file_path)) {
                return res.status(404).json({ success: false, message: "Attachment file does not exist on disk." });
            }

            res.download(att.file_path, att.original_filename);
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // =========================================================================
    // 13. SETTINGS API
    // =========================================================================
    app.get('/api/mail-helpdesk/settings', requireAuth, async (req, res) => {
        try {
            if (!req.authUser || !req.authUser.perms || !req.authUser.perms.canSettings) {
                return res.status(403).json({ 
                    success: false, 
                    message: "Forbidden: Settings access requires both 'Assigned Tickets' and 'All Tickets' permissions." 
                });
            }
            const database = db();
            const rows = await database.all('SELECT key, value FROM mail_helpdesk_settings');
            const settings = {};
            for (const r of rows) settings[r.key] = r.value;
            res.json({ success: true, settings });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    app.post('/api/mail-helpdesk/settings', requireAuth, async (req, res) => {
        try {
            if (!req.authUser || !req.authUser.perms || !req.authUser.perms.canSettings) {
                return res.status(403).json({ 
                    success: false, 
                    message: "Forbidden: Modifying settings requires both 'Assigned Tickets' and 'All Tickets' permissions." 
                });
            }
            const database = db();
            const settings = req.body;

            for (const [key, value] of Object.entries(settings)) {
                await database.run(`
                    INSERT INTO mail_helpdesk_settings (key, value, updated_at)
                    VALUES (?, ?, CURRENT_TIMESTAMP)
                    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
                `, [key, String(value)]);
            }

            res.json({ success: true, message: "Settings saved successfully." });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    console.log("✅ HIMS Mail & Helpdesk routes registered successfully.");
}

module.exports = {
    initMailHelpdeskRoutes
};
