const path = require('path');
const fs = require('fs');

/**
 * Initializes database tables and default configuration for HIMS Mail & Helpdesk module.
 * Reuses the existing hims.db SQLite database and existing users/departments schema.
 */
async function initMailHelpdeskDB(db) {
    if (!db) {
        throw new Error("Database instance must be provided to initMailHelpdeskDB");
    }

    // 1. Ensure storage directory exists for secure attachment files
    const storageDir = path.resolve(__dirname, '..', 'storage', 'attachments');
    if (!fs.existsSync(storageDir)) {
        fs.mkdirSync(storageDir, { recursive: true });
    }

    // 2. Enable Foreign Keys
    await db.exec('PRAGMA foreign_keys = ON;');

    // Safe schema migration for existing databases: ensure domain and assigned_team columns exist
    try {
        await db.exec("ALTER TABLE helpdesk_categories ADD COLUMN domain TEXT DEFAULT 'IT';");
    } catch (e) {}
    try {
        await db.exec("ALTER TABLE helpdesk_tickets ADD COLUMN domain TEXT DEFAULT 'IT';");
    } catch (e) {}
    try {
        await db.exec("ALTER TABLE helpdesk_tickets ADD COLUMN assigned_team TEXT DEFAULT 'IT';");
    } catch (e) {}
    try {
        const catTable = await db.get("SELECT sql FROM sqlite_master WHERE type='table' AND name='helpdesk_categories'");
        if (catTable && catTable.sql && catTable.sql.includes('name TEXT NOT NULL UNIQUE')) {
            await db.exec(`
                PRAGMA foreign_keys = OFF;
                CREATE TABLE helpdesk_categories_migrated (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    domain TEXT NOT NULL DEFAULT 'IT',
                    description TEXT,
                    is_active BOOLEAN DEFAULT 1,
                    display_order INTEGER DEFAULT 0,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(name, domain)
                );
                INSERT INTO helpdesk_categories_migrated (id, name, domain, description, is_active, display_order, created_at)
                SELECT id, name, domain, description, is_active, display_order, created_at FROM helpdesk_categories;
                DROP TABLE helpdesk_categories;
                ALTER TABLE helpdesk_categories_migrated RENAME TO helpdesk_categories;
                PRAGMA foreign_keys = ON;
            `);
        }
    } catch (e) {}

    // 3. Create Mail & Helpdesk Tables
    await db.exec(`
        -- Internal Mail Messages
        CREATE TABLE IF NOT EXISTS mail_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            thread_id TEXT NOT NULL,
            sender_id INTEGER NOT NULL,
            sender_username TEXT NOT NULL,
            sender_name TEXT,
            subject TEXT NOT NULL,
            body TEXT NOT NULL,
            is_draft BOOLEAN DEFAULT 0,
            priority TEXT DEFAULT 'Normal',
            has_attachments BOOLEAN DEFAULT 0,
            parent_message_id INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            sent_at DATETIME,
            FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (parent_message_id) REFERENCES mail_messages(id) ON DELETE SET NULL
        );

        -- Per-user Message States (Sender & Recipients each have isolated state for folder/trash/archive)
        CREATE TABLE IF NOT EXISTS mail_user_states (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            message_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            participant_role TEXT NOT NULL, -- 'sender', 'recipient'
            recipient_type TEXT,            -- 'TO', 'CC', 'BCC' or NULL for sender
            is_read BOOLEAN DEFAULT 0,
            read_at DATETIME,
            is_starred BOOLEAN DEFAULT 0,
            is_archived BOOLEAN DEFAULT 0,
            is_trashed BOOLEAN DEFAULT 0,
            trashed_at DATETIME,
            is_deleted BOOLEAN DEFAULT 0,   -- permanently hidden from view
            folder TEXT DEFAULT 'INBOX',    -- 'INBOX', 'SENT', 'DRAFTS', 'ARCHIVE', 'TRASH'
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(message_id, user_id, participant_role),
            FOREIGN KEY (message_id) REFERENCES mail_messages(id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        -- Attachments for Mails, Tickets and Comments
        CREATE TABLE IF NOT EXISTS mail_attachments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            message_id INTEGER,
            ticket_id INTEGER,
            ticket_activity_id INTEGER,
            original_filename TEXT NOT NULL,
            stored_filename TEXT NOT NULL,
            file_path TEXT NOT NULL,
            file_size INTEGER NOT NULL,
            mime_type TEXT NOT NULL,
            uploaded_by INTEGER NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (message_id) REFERENCES mail_messages(id) ON DELETE CASCADE,
            FOREIGN KEY (ticket_id) REFERENCES helpdesk_tickets(id) ON DELETE CASCADE,
            FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE CASCADE
        );

        -- Configurable IT & Maintenance Helpdesk Categories
        CREATE TABLE IF NOT EXISTS helpdesk_categories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            domain TEXT NOT NULL DEFAULT 'IT', -- 'IT' or 'Maintenance'
            description TEXT,
            is_active BOOLEAN DEFAULT 1,
            display_order INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(name, domain)
        );

        -- IT & Maintenance Complaints & Service Request Tickets
        CREATE TABLE IF NOT EXISTS helpdesk_tickets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket_no TEXT NOT NULL UNIQUE,
            domain TEXT NOT NULL DEFAULT 'IT', -- 'IT' or 'Maintenance'
            requested_by INTEGER NOT NULL,
            department_id INTEGER,
            category_id INTEGER,
            category_name TEXT NOT NULL,
            priority TEXT NOT NULL DEFAULT 'Normal', -- 'Low', 'Normal', 'High', 'Critical'
            status TEXT NOT NULL DEFAULT 'Open',     -- 'Open', 'Assigned', 'In Progress', 'On Hold', 'Resolved', 'Closed', 'Reopened'
            subject TEXT NOT NULL,
            description TEXT NOT NULL,
            assigned_team TEXT DEFAULT 'IT',        -- 'IT' or 'Maintenance'
            assigned_to INTEGER,
            assigned_at DATETIME,
            resolution_notes TEXT,
            resolved_by INTEGER,
            resolved_at DATETIME,
            closed_by INTEGER,
            closed_at DATETIME,
            reopened_by INTEGER,
            reopened_at DATETIME,
            reopened_count INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
            FOREIGN KEY (category_id) REFERENCES helpdesk_categories(id) ON DELETE SET NULL,
            FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL,
            FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL,
            FOREIGN KEY (closed_by) REFERENCES users(id) ON DELETE SET NULL,
            FOREIGN KEY (reopened_by) REFERENCES users(id) ON DELETE SET NULL
        );

        -- Chronological Activity History & Comments
        CREATE TABLE IF NOT EXISTS helpdesk_ticket_activities (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            activity_type TEXT NOT NULL, -- 'created', 'assigned', 'status_change', 'comment', 'resolved', 'closed', 'reopened', 'priority_change'
            old_value TEXT,
            new_value TEXT,
            comment TEXT,
            is_internal BOOLEAN DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (ticket_id) REFERENCES helpdesk_tickets(id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        -- In-App Notifications
        CREATE TABLE IF NOT EXISTS in_app_notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            type TEXT NOT NULL, -- 'mail', 'ticket_assigned', 'ticket_status', 'ticket_comment', 'ticket_resolved', 'ticket_closed'
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            link_type TEXT,     -- 'mail', 'ticket'
            link_id INTEGER,
            is_read BOOLEAN DEFAULT 0,
            read_at DATETIME,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        -- Module Settings Table
        CREATE TABLE IF NOT EXISTS mail_helpdesk_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        -- User Mail & Helpdesk Detailed Role-Based Permissions
        CREATE TABLE IF NOT EXISTS user_mail_helpdesk_permissions (
            user_id INTEGER PRIMARY KEY,
            access_level TEXT DEFAULT 'No Access', -- 'No Access', 'Mail Only', 'IT', 'Maintenance', 'IT + Maintenance', 'Full Access'
            can_mail BOOLEAN DEFAULT 0,
            can_it BOOLEAN DEFAULT 0,
            can_it_my BOOLEAN DEFAULT 1,
            can_maintenance BOOLEAN DEFAULT 0,
            can_maint_my BOOLEAN DEFAULT 1,
            can_support_it BOOLEAN DEFAULT 0,
            can_support_maint BOOLEAN DEFAULT 0,
            is_it_manager BOOLEAN DEFAULT 0,
            is_maint_manager BOOLEAN DEFAULT 0,
            is_helpdesk_admin BOOLEAN DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        -- Indexes for high performance queries
        CREATE INDEX IF NOT EXISTS idx_mail_user_states_user_folder ON mail_user_states(user_id, folder, is_trashed, is_archived, is_deleted);
        CREATE INDEX IF NOT EXISTS idx_mail_user_states_message ON mail_user_states(message_id);
        CREATE INDEX IF NOT EXISTS idx_mail_messages_thread ON mail_messages(thread_id);
        CREATE INDEX IF NOT EXISTS idx_helpdesk_tickets_req ON helpdesk_tickets(requested_by);
        CREATE INDEX IF NOT EXISTS idx_helpdesk_tickets_assign ON helpdesk_tickets(assigned_to);
        CREATE INDEX IF NOT EXISTS idx_helpdesk_tickets_status ON helpdesk_tickets(status);
        CREATE INDEX IF NOT EXISTS idx_helpdesk_tickets_domain ON helpdesk_tickets(domain);
        CREATE INDEX IF NOT EXISTS idx_helpdesk_tickets_created ON helpdesk_tickets(created_at);
        CREATE INDEX IF NOT EXISTS idx_ticket_activities_ticket ON helpdesk_ticket_activities(ticket_id, created_at);
        CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON in_app_notifications(user_id, is_read);
    `);

    // Dynamic Alter Tables for existing databases
    try {
        await db.exec("ALTER TABLE helpdesk_categories ADD COLUMN domain TEXT DEFAULT 'IT';");
    } catch (e) {}
    try {
        await db.exec("ALTER TABLE helpdesk_tickets ADD COLUMN domain TEXT DEFAULT 'IT';");
    } catch (e) {}
    try {
        await db.exec("ALTER TABLE helpdesk_tickets ADD COLUMN assigned_team TEXT DEFAULT 'IT';");
    } catch (e) {}
    try {
        await db.exec("ALTER TABLE user_mail_helpdesk_permissions ADD COLUMN can_support_it BOOLEAN DEFAULT 0;");
    } catch (e) {}
    try {
        await db.exec("ALTER TABLE user_mail_helpdesk_permissions ADD COLUMN can_support_maint BOOLEAN DEFAULT 0;");
    } catch (e) {}
    try {
        await db.exec("ALTER TABLE user_mail_helpdesk_permissions ADD COLUMN can_it_my BOOLEAN DEFAULT 1;");
    } catch (e) {}
    try {
        await db.exec("ALTER TABLE user_mail_helpdesk_permissions ADD COLUMN can_maint_my BOOLEAN DEFAULT 1;");
    } catch (e) {}

    // Ensure legacy categories have domain='IT'
    await db.run("UPDATE helpdesk_categories SET domain = 'IT' WHERE domain IS NULL OR domain = ''");

    // 4. Seed Default IT & Maintenance Helpdesk Categories
    const itCategories = [
        { name: 'Hardware / Printer', desc: 'Printers, barcode scanners, monitors, keyboards, workstations', domain: 'IT', order: 1 },
        { name: 'Software / HIMS Issue', desc: 'OPD, IPD, EMR, Billing, Pharmacy, Nursing or Doctor module bugs', domain: 'IT', order: 2 },
        { name: 'Login / Access Issue', desc: 'Account lockouts, password resets, expired sessions, credential errors', domain: 'IT', order: 3 },
        { name: 'Network / Internet', desc: 'Hospital LAN connectivity, Wi-Fi drops, switch/router issues', domain: 'IT', order: 4 },
        { name: 'Report / Printing Issue', desc: 'Discharge summary printouts, barcode slips, prescription generation', domain: 'IT', order: 5 },
        { name: 'Data Entry / Correction Request', desc: 'Patient name typo correction, UHID merge, bill recalculation approval', domain: 'IT', order: 6 },
        { name: 'User Account / Permission', desc: 'New staff profile request, role elevation, module access modification', domain: 'IT', order: 7 },
        { name: 'Other IT Request', desc: 'General hospital IT assistance and miscellaneous service requests', domain: 'IT', order: 8 }
    ];

    const maintenanceCategories = [
        { name: 'Electrical Issue', desc: 'Lighting, switchboards, power sockets, UPS backup, generator supply', domain: 'Maintenance', order: 1 },
        { name: 'Plumbing Issue', desc: 'Water leakage, tap repair, washroom drainage, sink blockage, pipelines', domain: 'Maintenance', order: 2 },
        { name: 'Furniture Repair', desc: 'Hospital beds, wheelchairs, stretchers, doctor chairs, examination tables', domain: 'Maintenance', order: 3 },
        { name: 'Air Conditioning / HVAC', desc: 'AC cooling issue, thermostat, central HVAC ducting, ICU ventilation', domain: 'Maintenance', order: 4 },
        { name: 'Building / Infrastructure Repair', desc: 'Door locks, windows, civil masonry, ceiling tiles, paint peeling', domain: 'Maintenance', order: 5 },
        { name: 'Other Maintenance Request', desc: 'General hospital facility and physical maintenance requests', domain: 'Maintenance', order: 6 }
    ];

    for (const cat of itCategories) {
        await db.run(
            'INSERT OR IGNORE INTO helpdesk_categories (name, description, domain, display_order) VALUES (?, ?, ?, ?)',
            [cat.name, cat.desc, cat.domain, cat.order]
        );
    }

    for (const cat of maintenanceCategories) {
        await db.run(
            'INSERT OR IGNORE INTO helpdesk_categories (name, description, domain, display_order) VALUES (?, ?, ?, ?)',
            [cat.name, cat.desc, cat.domain, cat.order]
        );
    }

    // 5. Seed Default Settings if empty
    const settingCount = await db.get('SELECT COUNT(*) as cnt FROM mail_helpdesk_settings');
    if (settingCount.cnt === 0) {
        const defaultSettings = [
            { key: 'max_upload_size_mb', value: '10' },
            { key: 'allowed_file_extensions', value: 'jpg,jpeg,png,gif,webp,pdf,doc,docx,xls,xlsx,csv,txt,zip' },
            { key: 'auto_refresh_seconds', value: '25' },
            { key: 'ticket_prefix', value: 'TKT' },
            { key: 'enable_in_app_notifications', value: 'true' }
        ];

        for (const s of defaultSettings) {
            await db.run(
                'INSERT INTO mail_helpdesk_settings (key, value) VALUES (?, ?)',
                [s.key, s.value]
            );
        }
    }

    // 6. Seed Standard Hospital Staff Accounts if only 'admin' exists
    // This allows realistic internal mailing and ticket routing between doctors, nurses, IT support, etc.
    const userCount = await db.get('SELECT COUNT(*) as cnt FROM users');
    if (userCount.cnt <= 1) {
        const sampleStaff = [
            {
                username: 'it.support',
                password_hash: 'itsupport123',
                billing_summary: 'NONE',
                authentication: 'Technical Support',
                user_level: 'High',
                user_loc: 'IT Department',
                user_type: 'Support',
                department_id: 1 // General Medicine or IT
            },
            {
                username: 'dr.rajesh',
                password_hash: 'rajesh123',
                billing_summary: 'NONE',
                authentication: 'Doctor',
                user_level: 'Medium',
                user_loc: 'OPD Block A',
                user_type: 'Medical Staff',
                department_id: 1 // General Medicine
            },
            {
                username: 'dr.priya',
                password_hash: 'priya123',
                billing_summary: 'NONE',
                authentication: 'Doctor',
                user_level: 'Medium',
                user_loc: 'OPD Block B',
                user_type: 'Medical Staff',
                department_id: 1 // General Medicine
            },
            {
                username: 'nurse.sarah',
                password_hash: 'sarah123',
                billing_summary: 'NONE',
                authentication: 'Nurse',
                user_level: 'Standard',
                user_loc: 'Emergency Ward',
                user_type: 'Nursing Staff',
                department_id: 10 // Emergency
            },
            {
                username: 'reception1',
                password_hash: 'recep123',
                billing_summary: 'OPD Billing',
                authentication: 'Receptionist',
                user_level: 'Standard',
                user_loc: 'Main Reception',
                user_type: 'Front Desk',
                department_id: 1
            }
        ];

        for (const staff of sampleStaff) {
            try {
                const ins = await db.run(`
                    INSERT OR IGNORE INTO users (username, password_hash, billing_summary, authentication, user_level, user_loc, user_type, department_id)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                `, [
                    staff.username,
                    staff.password_hash,
                    staff.billing_summary,
                    staff.authentication,
                    staff.user_level,
                    staff.user_loc,
                    staff.user_type,
                    staff.department_id
                ]);

                if (ins.lastID) {
                    // Give Mail & Helpdesk permission
                    await db.run(`
                        INSERT OR IGNORE INTO user_permissions (user_id, module_name, has_permission)
                        VALUES (?, 'Mail & Helpdesk', 1)
                    `, [ins.lastID]);
                }
            } catch (e) {
                // Ignore duplicates
            }
        }
    }

    // Ensure MRD and Radiology departments exist for private inter-departmental communication
    let mrdDept = await db.get("SELECT id FROM departments WHERE name = 'MRD'");
    if (!mrdDept) {
        const insMrd = await db.run("INSERT INTO departments (name) VALUES ('MRD')");
        mrdDept = { id: insMrd.lastID };
    }
    let radDept = await db.get("SELECT id FROM departments WHERE name = 'Radiology'");
    if (!radDept) {
        const insRad = await db.run("INSERT INTO departments (name) VALUES ('Radiology')");
        radDept = { id: insRad.lastID };
    }

    let maintDept = await db.get("SELECT id FROM departments WHERE name = 'Maintenance'");
    if (!maintDept) {
        const insMaint = await db.run("INSERT INTO departments (name) VALUES ('Maintenance')");
        maintDept = { id: insMaint.lastID };
    }

    // Ensure sourabh (MRD), anuj (Radiology) and maint.manager (Maintenance) users exist
    const sourabhUser = await db.get("SELECT id FROM users WHERE username = 'sourabh'");
    if (!sourabhUser) {
        const insS = await db.run(`
            INSERT INTO users (username, password_hash, billing_summary, authentication, user_level, user_loc, user_type, department_id)
            VALUES ('sourabh', 'sourabh123', 'NONE', 'MRD Officer', 'Standard', 'MRD Office Room 104', 'Administrative Staff', ?)
        `, [mrdDept.id]);
        if (insS.lastID) {
            await db.run("INSERT OR IGNORE INTO user_permissions (user_id, module_name, has_permission) VALUES (?, 'Mail & Helpdesk', 1)", [insS.lastID]);
        }
    }
    const anujUser = await db.get("SELECT id FROM users WHERE username = 'anuj'");
    if (!anujUser) {
        const insA = await db.run(`
            INSERT INTO users (username, password_hash, billing_summary, authentication, user_level, user_loc, user_type, department_id)
            VALUES ('anuj', 'anuj123', 'NONE', 'Radiologist', 'Standard', 'Radiology Scanning Wing', 'Diagnostic Staff', ?)
        `, [radDept.id]);
        if (insA.lastID) {
            await db.run("INSERT OR IGNORE INTO user_permissions (user_id, module_name, has_permission) VALUES (?, 'Mail & Helpdesk', 1)", [insA.lastID]);
        }
    }
    const maintMgr = await db.get("SELECT id FROM users WHERE username = 'maint.manager'");
    if (!maintMgr) {
        const insM = await db.run(`
            INSERT INTO users (username, password_hash, billing_summary, authentication, user_level, user_loc, user_type, department_id)
            VALUES ('maint.manager', 'maint123', 'NONE', 'Maintenance Manager', 'High', 'Facility Engineering Unit', 'Support', ?)
        `, [maintDept.id]);
        if (insM.lastID) {
            await db.run("INSERT OR IGNORE INTO user_permissions (user_id, module_name, has_permission) VALUES (?, 'Mail & Helpdesk', 1)", [insM.lastID]);
        }
    }

    // 7. Seed Explicit Role-Based Permissions in user_mail_helpdesk_permissions
    // Admin user: Full Access + all Manager roles
    const adminUser = await db.get("SELECT id FROM users WHERE username = 'admin'");
    if (adminUser) {
        await db.run(`
            INSERT OR IGNORE INTO user_mail_helpdesk_permissions (
                user_id, access_level, can_mail, can_it, can_maintenance,
                can_support_it, can_support_maint,
                is_it_manager, is_maint_manager, is_helpdesk_admin, updated_at
            ) VALUES (?, 'Full Access', 1, 1, 1, 1, 1, 1, 1, 1, CURRENT_TIMESTAMP)
        `, [adminUser.id]);
    }

    // it.support: Default seed if not existing
    const itUser = await db.get("SELECT id FROM users WHERE username = 'it.support'");
    if (itUser) {
        await db.run(`
            INSERT OR IGNORE INTO user_mail_helpdesk_permissions (
                user_id, access_level, can_mail, can_it, can_maintenance,
                can_support_it, can_support_maint,
                is_it_manager, is_maint_manager, is_helpdesk_admin, updated_at
            ) VALUES (?, 'Maintenance', 1, 0, 1, 1, 1, 0, 1, 0, CURRENT_TIMESTAMP)
        `, [itUser.id]);
    }

    // sourabh: IT only (Normal Requester)
    const sUser = await db.get("SELECT id FROM users WHERE username = 'sourabh'");
    if (sUser) {
        await db.run(`
            INSERT OR IGNORE INTO user_mail_helpdesk_permissions (
                user_id, access_level, can_mail, can_it, can_maintenance,
                can_support_it, can_support_maint,
                is_it_manager, is_maint_manager, is_helpdesk_admin, updated_at
            ) VALUES (?, 'IT', 1, 1, 0, 0, 0, 0, 0, 0, CURRENT_TIMESTAMP)
        `, [sUser.id]);
    }

    // anuj: IT + Maintenance (Normal Requester)
    const aUser = await db.get("SELECT id FROM users WHERE username = 'anuj'");
    if (aUser) {
        await db.run(`
            INSERT OR IGNORE INTO user_mail_helpdesk_permissions (
                user_id, access_level, can_mail, can_it, can_maintenance,
                can_support_it, can_support_maint,
                is_it_manager, is_maint_manager, is_helpdesk_admin, updated_at
            ) VALUES (?, 'IT + Maintenance', 1, 1, 1, 0, 0, 0, 0, 0, CURRENT_TIMESTAMP)
        `, [aUser.id]);
    }

    // maint.manager: Maintenance + Maintenance Manager
    const mMgr = await db.get("SELECT id FROM users WHERE username = 'maint.manager'");
    if (mMgr) {
        await db.run(`
            INSERT OR IGNORE INTO user_mail_helpdesk_permissions (
                user_id, access_level, can_mail, can_it, can_maintenance,
                can_support_it, can_support_maint,
                is_it_manager, is_maint_manager, is_helpdesk_admin, updated_at
            ) VALUES (?, 'Maintenance', 1, 0, 1, 0, 1, 0, 1, 0, CURRENT_TIMESTAMP)
        `, [mMgr.id]);
    }

    // Default remaining users who have Mail & Helpdesk = 1 to 'IT + Maintenance'
    await db.run(`
        INSERT OR IGNORE INTO user_mail_helpdesk_permissions (
            user_id, access_level, can_mail, can_it, can_maintenance, is_it_manager, is_maint_manager, is_helpdesk_admin
        )
        SELECT user_id, 'Granted', 1, 1, 1, 0, 0, 0
        FROM user_permissions
        WHERE module_name = 'Mail & Helpdesk' AND has_permission = 1
    `);

    // Users who have Mail & Helpdesk = 0 to 'No Access'
    await db.run(`
        INSERT OR IGNORE INTO user_mail_helpdesk_permissions (
            user_id, access_level, can_mail, can_it, can_maintenance, is_it_manager, is_maint_manager, is_helpdesk_admin
        )
        SELECT user_id, 'No Access', 0, 0, 0, 0, 0, 0
        FROM user_permissions
        WHERE module_name = 'Mail & Helpdesk' AND has_permission = 0
    `);

    console.log("✅ HIMS Mail & Helpdesk database initialized successfully.");
}

module.exports = {
    initMailHelpdeskDB
};
