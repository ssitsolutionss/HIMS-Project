const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');
const path = require('path');

let dbInstance = null;

async function initDB() {
    if (dbInstance) return dbInstance;

    const fs = require('fs');
    const rootDbPath = path.resolve(__dirname, '..', 'hims.db');
    const localDbPath = path.resolve(__dirname, 'hims.db');
    const dbPath = process.env.HIMS_DB_PATH || (fs.existsSync(rootDbPath) ? rootDbPath : localDbPath);
    
    dbInstance = await open({
        filename: dbPath,
        driver: sqlite3.Database
    });

    
    // Try to alter users table if it exists to add the new columns
    try {
        await dbInstance.exec("ALTER TABLE users ADD COLUMN start_date TEXT;");
    } catch(e) { /* ignore if exists */ }
    
    try {
        await dbInstance.exec("ALTER TABLE users ADD COLUMN end_date TEXT;");
    } catch(e) { /* ignore if exists */ }

    try {
        await dbInstance.exec("ALTER TABLE ipd_discharges ADD COLUMN discharge_no TEXT;");
    } catch(e) { /* ignore if exists */ }

    try {
        await dbInstance.exec("ALTER TABLE ipd_admissions ADD COLUMN admission_advice_number TEXT;");
    } catch(e) { /* ignore if exists */ }

    // Enable foreign keys
    await dbInstance.exec('PRAGMA foreign_keys = ON;');

    // Data persistence enabled. We no longer drop tables on restart.

    // Create Tables with Extended Schema
    await dbInstance.exec(`
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            billing_summary TEXT,
            authentication TEXT,
            user_level TEXT,
            user_loc TEXT,
            user_type TEXT,
            department_id INTEGER,
            start_date TEXT,
            end_date TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (department_id) REFERENCES departments(id)
        );

        CREATE TABLE IF NOT EXISTS user_permissions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            module_name TEXT NOT NULL,
            has_permission BOOLEAN NOT NULL DEFAULT 0,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS user_laboratory (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            lab_print BOOLEAN DEFAULT 0,
            lab_save BOOLEAN DEFAULT 0,
            lab_edit BOOLEAN DEFAULT 0,
            lab_type TEXT,
            lab_designation TEXT,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS departments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS doctors (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            department_id INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(department_id) REFERENCES departments(id)
        );

        
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS patients (
            uhid TEXT PRIMARY KEY,
            patient_category TEXT,
            patient_type TEXT,
            panel TEXT,
            source TEXT,
            name_title TEXT,
            patient_name TEXT NOT NULL,
            gender TEXT,
            guardian_relation TEXT,
            guardian_name TEXT,
            city TEXT,
            area_village TEXT,
            address TEXT,
            state TEXT,
            age INTEGER,
            age_unit TEXT,
            phone TEXT,
            sms_alert BOOLEAN DEFAULT 0,
            id_proof_type TEXT,
            id_proof_no TEXT,
            abha_no TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS opd_visits (
            opd_number TEXT PRIMARY KEY,
            uhid TEXT NOT NULL,
            is_mlc BOOLEAN DEFAULT 0,
            department_id INTEGER,
            unit TEXT,
            doctor_id INTEGER,
            specialties TEXT,
            registration_fee REAL,
            payment_mode TEXT,
            visit_date DATE,
            visit_time TIME,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(uhid) REFERENCES patients(uhid),
            FOREIGN KEY(department_id) REFERENCES departments(id),
            FOREIGN KEY(doctor_id) REFERENCES doctors(id)
        );

        CREATE TABLE IF NOT EXISTS opd_tokens (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            opd_number TEXT NOT NULL UNIQUE,
            uhid TEXT NOT NULL,
            department_id INTEGER,
            doctor_id INTEGER,
            token_number INTEGER NOT NULL,
            status TEXT DEFAULT 'Waiting',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(opd_number) REFERENCES opd_visits(opd_number),
            FOREIGN KEY(uhid) REFERENCES patients(uhid),
            FOREIGN KEY(department_id) REFERENCES departments(id),
            FOREIGN KEY(doctor_id) REFERENCES doctors(id)
        );

        CREATE TABLE IF NOT EXISTS ipd_admissions (
            ipd_number TEXT PRIMARY KEY,
            uhid TEXT NOT NULL,
            department_id INTEGER,
            doctor_id INTEGER,
            ward TEXT,
            bed_number TEXT,
            admission_date DATETIME DEFAULT CURRENT_TIMESTAMP,
            status TEXT DEFAULT 'Admitted',
            discharge_date DATETIME,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(uhid) REFERENCES patients(uhid),
            FOREIGN KEY(department_id) REFERENCES departments(id),
            FOREIGN KEY(doctor_id) REFERENCES doctors(id)
        );

        CREATE TABLE IF NOT EXISTS ipd_transfer_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ipd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            old_department_id INTEGER,
            new_department_id INTEGER,
            old_doctor_id INTEGER,
            new_doctor_id INTEGER,
            old_ward TEXT,
            new_ward TEXT,
            old_bed_number TEXT,
            new_bed_number TEXT,
            comment TEXT,
            transfer_date DATETIME DEFAULT CURRENT_TIMESTAMP,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(ipd_number) REFERENCES ipd_admissions(ipd_number),
            FOREIGN KEY(uhid) REFERENCES patients(uhid)
        );

        CREATE TABLE IF NOT EXISTS ipd_discharges (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            discharge_no TEXT UNIQUE,
            ipd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            discharge_date TEXT,
            discharge_time TEXT,
            discharge_status TEXT,
            icd_code TEXT,
            final_diagnosis TEXT,
            remark TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(ipd_number) REFERENCES ipd_admissions(ipd_number),
            FOREIGN KEY(uhid) REFERENCES patients(uhid)
        );
        CREATE UNIQUE INDEX IF NOT EXISTS idx_ipd_discharges_discharge_no ON ipd_discharges(discharge_no);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_ipd_discharge ON ipd_discharges(ipd_number) WHERE discharge_status != 'Cancelled';

        CREATE TABLE IF NOT EXISTS ipd_discharge_cancellations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ipd_number TEXT NOT NULL,
            discharge_id INTEGER NOT NULL,
            cancellation_reason TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(ipd_number) REFERENCES ipd_admissions(ipd_number),
            FOREIGN KEY(discharge_id) REFERENCES ipd_discharges(id)
        );

        CREATE TABLE IF NOT EXISTS ipd_discharge_summaries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ipd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            reg_no TEXT,
            patient_name TEXT,
            age TEXT,
            gender TEXT,
            relation TEXT,
            address TEXT,
            address_2 TEXT,
            res_address TEXT,
            department_id INTEGER,
            department_name TEXT,
            unit TEXT,
            contact_no TEXT,
            email TEXT,
            date_admission TEXT,
            date_operation TEXT,
            date_discharge TEXT,
            consultants TEXT,
            consultant_email TEXT,
            resident_doctors TEXT,
            diagnosis TEXT,
            history_complaints TEXT,
            physical_exam TEXT,
            invest_results TEXT,
            procedure_performed TEXT,
            surgeon_name TEXT,
            anaesthesiologist_name TEXT,
            postop_convalescence TEXT,
            biopsy_details TEXT,
            treatment_given TEXT,
            treatment_advised TEXT,
            follow_up_details TEXT,
            emergency_notes TEXT,
            status TEXT DEFAULT 'Draft',
            created_by TEXT,
            doctor_id INTEGER,
            doctor_name TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(ipd_number) REFERENCES ipd_admissions(ipd_number),
            FOREIGN KEY(uhid) REFERENCES patients(uhid)
        );
        CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_ipd_discharge_summary ON ipd_discharge_summaries(ipd_number);
        CREATE INDEX IF NOT EXISTS idx_discharge_summary_uhid ON ipd_discharge_summaries(uhid);

        CREATE TABLE IF NOT EXISTS ipd_discharge_advices (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            advice_no TEXT NOT NULL UNIQUE,
            ipd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            summary_id INTEGER,
            doctor_id INTEGER,
            doctor_name TEXT,
            department_id INTEGER,
            department_name TEXT,
            issue_date DATE,
            issue_time TIME,
            advice_notes TEXT,
            advice_status TEXT DEFAULT 'ISSUED',
            created_by TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(ipd_number) REFERENCES ipd_admissions(ipd_number),
            FOREIGN KEY(uhid) REFERENCES patients(uhid),
            FOREIGN KEY(summary_id) REFERENCES ipd_discharge_summaries(id)
        );
        CREATE INDEX IF NOT EXISTS idx_discharge_advice_ipd ON ipd_discharge_advices(ipd_number);
        CREATE INDEX IF NOT EXISTS idx_discharge_advice_uhid ON ipd_discharge_advices(uhid);
        CREATE INDEX IF NOT EXISTS idx_discharge_advice_status ON ipd_discharge_advices(advice_status);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_ipd_discharge_advice ON ipd_discharge_advices(ipd_number) WHERE advice_status = 'ISSUED';

        CREATE TABLE IF NOT EXISTS doctor_admission_advices (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            advice_number TEXT NOT NULL UNIQUE,
            uhid TEXT NOT NULL,
            opd_number TEXT,
            patient_name TEXT NOT NULL,
            gender TEXT,
            age TEXT,
            phone TEXT,
            doctor_id INTEGER,
            doctor_name TEXT NOT NULL,
            department_id INTEGER,
            department_name TEXT NOT NULL,
            provisional_diagnosis TEXT,
            admission_reason TEXT NOT NULL,
            clinical_notes TEXT,
            priority TEXT DEFAULT 'Routine',
            status TEXT DEFAULT 'Pending Reception',
            admitted_ipd_number TEXT,
            admitted_at DATETIME,
            admitted_by TEXT,
            cancelled_at DATETIME,
            cancelled_reason TEXT,
            cancelled_by TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(uhid) REFERENCES patients(uhid),
            FOREIGN KEY(doctor_id) REFERENCES doctors(id),
            FOREIGN KEY(department_id) REFERENCES departments(id)
        );
        CREATE INDEX IF NOT EXISTS idx_adm_adv_uhid ON doctor_admission_advices(uhid);
        CREATE INDEX IF NOT EXISTS idx_adm_adv_status ON doctor_admission_advices(status);
        CREATE INDEX IF NOT EXISTS idx_adm_adv_dept ON doctor_admission_advices(department_id);

        CREATE TABLE IF NOT EXISTS ipd_patient_services (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ipd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            service_name TEXT,
            service_date DATE,
            service_type TEXT,
            amount REAL DEFAULT 0,
            discount REAL DEFAULT 0,
            paid_amount REAL DEFAULT 0,
            status TEXT DEFAULT 'Unpaid',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(ipd_number) REFERENCES ipd_admissions(ipd_number),
            FOREIGN KEY(uhid) REFERENCES patients(uhid)
        );
        CREATE TABLE IF NOT EXISTS opd_death_registrations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uhid TEXT NOT NULL,
            department_id INTEGER,
            doctor_id INTEGER,
            death_date DATE,
            death_time TIME,
            type_of_death TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(uhid) REFERENCES patients(uhid),
            FOREIGN KEY(department_id) REFERENCES departments(id),
            FOREIGN KEY(doctor_id) REFERENCES doctors(id)
        );

        CREATE TABLE IF NOT EXISTS emr_register_receiving (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            department TEXT,
            register_name TEXT,
            register_type TEXT,
            register_code TEXT,
            from_page INTEGER,
            to_page INTEGER,
            start_date DATE,
            end_date DATE,
            submit_by TEXT,
            received_by TEXT,
            condition TEXT,
            rack_no TEXT,
            part_no TEXT,
            remark TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS emr_icd_diagnosis (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ipd_number TEXT NOT NULL,
            final_diagnosis TEXT,
            icd_code TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(ipd_number) REFERENCES ipd_admissions(ipd_number)
        );

        CREATE TABLE IF NOT EXISTS emr_icmp_codes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ipd_number TEXT NOT NULL,
            icmp_code TEXT,
            description TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(ipd_number) REFERENCES ipd_admissions(ipd_number)
        );

        CREATE TABLE IF NOT EXISTS emr_mlc_entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uhid TEXT NOT NULL,
            mlc_no TEXT NOT NULL UNIQUE,
            pi_no TEXT,
            mlc_doctor_id INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(uhid) REFERENCES patients(uhid)
        );

        CREATE TABLE IF NOT EXISTS emr_audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT,
            action TEXT NOT NULL,
            encounter_type TEXT,
            encounter_no TEXT,
            uhid TEXT,
            patient_name TEXT,
            details TEXT,
            ip_address TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_emr_audit_uhid ON emr_audit_logs(uhid);
        CREATE INDEX IF NOT EXISTS idx_emr_audit_action ON emr_audit_logs(action);

        CREATE TABLE IF NOT EXISTS ot_rooms (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            room_name TEXT NOT NULL UNIQUE,
            location TEXT,
            status TEXT DEFAULT 'Active'
        );

        CREATE TABLE IF NOT EXISTS ot_operations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            operation_name TEXT NOT NULL,
            category TEXT,
            type TEXT,
            estimated_duration INTEGER,
            status TEXT DEFAULT 'Active'
        );

        CREATE TABLE IF NOT EXISTS ot_surgeons (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            doctor_id INTEGER NOT NULL,
            specialization TEXT,
            mobile TEXT,
            status TEXT DEFAULT 'Active',
            FOREIGN KEY(doctor_id) REFERENCES doctors(id)
        );

        CREATE TABLE IF NOT EXISTS ot_anaesthetists (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            doctor_id INTEGER NOT NULL,
            specialization TEXT,
            mobile TEXT,
            status TEXT DEFAULT 'Active',
            FOREIGN KEY(doctor_id) REFERENCES doctors(id)
        );

        CREATE TABLE IF NOT EXISTS ot_registrations (
            ot_no TEXT PRIMARY KEY,
            uhid TEXT NOT NULL,
            ipd_number TEXT,
            department_id INTEGER,
            unit TEXT,
            diagnosis TEXT,
            ot_date DATE,
            ot_time TIME,
            room_id INTEGER,
            operation_id INTEGER,
            operation_type TEXT,
            planned_emergency TEXT,
            anaesthesia_type TEXT,
            surgeon_id INTEGER,
            assistant_surgeon_id INTEGER,
            anaesthetist_id INTEGER,
            status TEXT DEFAULT 'Scheduled',
            start_time TIME,
            end_time TIME,
            special_instructions TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(uhid) REFERENCES patients(uhid),
            FOREIGN KEY(ipd_number) REFERENCES ipd_admissions(ipd_number),
            FOREIGN KEY(department_id) REFERENCES departments(id),
            FOREIGN KEY(room_id) REFERENCES ot_rooms(id),
            FOREIGN KEY(operation_id) REFERENCES ot_operations(id),
            FOREIGN KEY(surgeon_id) REFERENCES ot_surgeons(id),
            FOREIGN KEY(assistant_surgeon_id) REFERENCES ot_surgeons(id),
            FOREIGN KEY(anaesthetist_id) REFERENCES ot_anaesthetists(id)
        );

        CREATE TABLE IF NOT EXISTS ot_deliveries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ipd_no TEXT NOT NULL,
            cr_no TEXT,
            source TEXT,
            patient_status TEXT DEFAULT 'Delivered',
            diagnosis TEXT,
            surgeon1 TEXT,
            surgeon2 TEXT,
            anaesthetist TEXT,
            asst_anaesthetist TEXT,
            born_child INTEGER DEFAULT 1,
            alive_child INTEGER DEFAULT 1,
            dead_child INTEGER DEFAULT 0,
            last_child_age TEXT,
            delivery_date DATE NOT NULL,
            delivery_time TEXT,
            delivery_type TEXT NOT NULL,
            father_name TEXT,
            father_age TEXT,
            father_nationality TEXT,
            father_religion TEXT,
            father_qualification TEXT,
            mother_nationality TEXT,
            mother_religion TEXT,
            mother_qualification TEXT,
            remark TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_ot_deliveries_ipd ON ot_deliveries(ipd_no);
        CREATE INDEX IF NOT EXISTS idx_ot_deliveries_date ON ot_deliveries(delivery_date);

        CREATE TABLE IF NOT EXISTS ot_delivery_children (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            delivery_id INTEGER NOT NULL,
            sex TEXT,
            weight TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(delivery_id) REFERENCES ot_deliveries(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_ot_del_children_did ON ot_delivery_children(delivery_id);

        CREATE TABLE IF NOT EXISTS ipd_bulk_config (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            department_id INTEGER NOT NULL,
            unit TEXT NOT NULL,
            diagnosis TEXT NOT NULL,
            investigation_name TEXT NOT NULL,
            default_amount REAL DEFAULT 500,
            FOREIGN KEY(department_id) REFERENCES departments(id),
            UNIQUE(department_id, unit)
        );

        CREATE TABLE IF NOT EXISTS ipd_scheduled_tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            task_type TEXT NOT NULL,
            ipd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            investigation_name TEXT NOT NULL,
            scheduled_time DATETIME NOT NULL,
            status TEXT DEFAULT 'Pending',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        -- Excel Source Patient Pool
        CREATE TABLE IF NOT EXISTS excel_patients (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source_excel_sno INTEGER,
            name_title TEXT,
            patient_name TEXT NOT NULL,
            age INTEGER,
            age_unit TEXT DEFAULT 'Years',
            gender TEXT,
            guardian_relation TEXT,
            guardian_name TEXT,
            address TEXT,
            city TEXT,
            state TEXT DEFAULT 'MADHYA PRADESH',
            phone TEXT,
            import_batch_id TEXT,
            status TEXT DEFAULT 'Unassigned', -- 'Unassigned', 'Assigned', 'Registered'
            uhid TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_excel_patients_status ON excel_patients(status, gender);

        -- OPD Bulk Configuration (Department & Unit -> Diagnosis, Investigation)
        CREATE TABLE IF NOT EXISTS opd_bulk_config (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            department_id INTEGER NOT NULL,
            unit TEXT NOT NULL,
            diagnosis TEXT NOT NULL,
            investigation_name TEXT NOT NULL,
            default_amount REAL DEFAULT 500,
            FOREIGN KEY(department_id) REFERENCES departments(id),
            UNIQUE(department_id, unit)
        );

        -- OPD Scheduled Delayed Billing Tasks (30-90 min window)
        CREATE TABLE IF NOT EXISTS opd_scheduled_tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            task_type TEXT NOT NULL,
            opd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            investigation_name TEXT NOT NULL,
            scheduled_time DATETIME NOT NULL,
            status TEXT DEFAULT 'Pending',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        -- OPD Billed Patient Services
        CREATE TABLE IF NOT EXISTS opd_patient_services (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            opd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            service_name TEXT NOT NULL,
            service_date DATE NOT NULL,
            service_type TEXT DEFAULT 'Investigation',
            amount REAL DEFAULT 500,
            paid_amount REAL DEFAULT 0,
            status TEXT DEFAULT 'Unpaid',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        -- OPD Bulk Jobs (Persistent Automation Sessions)
        CREATE TABLE IF NOT EXISTS opd_bulk_jobs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            status TEXT DEFAULT 'Pending',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        -- OPD Bulk Queue Items (Per-patient rows for persistent processing)
        CREATE TABLE IF NOT EXISTS opd_bulk_queue_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            job_id INTEGER NOT NULL,
            sno INTEGER NOT NULL,
            patient_name TEXT,
            age INTEGER,
            gender TEXT,
            guardian_name TEXT,
            guardian_relation TEXT,
            address TEXT,
            city TEXT,
            state TEXT,
            mobile TEXT,
            dept_id INTEGER,
            dept_name TEXT,
            unit TEXT,
            visit_type TEXT,
            real_uhid TEXT,
            excel_id TEXT,
            excel_sno TEXT,
            diagnosis TEXT,
            investigation TEXT,
            inv_test_code TEXT,
            inv_amount REAL DEFAULT 300,
            diag_enabled INTEGER DEFAULT 1,
            selected INTEGER DEFAULT 1,
            status TEXT DEFAULT 'Pending',
            result_uhid TEXT,
            result_opd_number TEXT,
            error_message TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(job_id) REFERENCES opd_bulk_jobs(id)
        );

        
        -- IPD Bulk Jobs (Persistent Automation Sessions)
        CREATE TABLE IF NOT EXISTS ipd_bulk_jobs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            status TEXT DEFAULT 'Pending',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        -- IPD Bulk Queue Items
        CREATE TABLE IF NOT EXISTS ipd_bulk_queue_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            job_id INTEGER NOT NULL,
            sno INTEGER NOT NULL,
            patient_name TEXT,
            age INTEGER,
            gender TEXT,
            dept_id INTEGER,
            dept_name TEXT,
            unit TEXT,
            uhid TEXT,
            doctor_id INTEGER,
            diagnosis TEXT,
            investigation TEXT,
            diag_enabled INTEGER DEFAULT 1,
            inv_enabled INTEGER DEFAULT 1,
            selected INTEGER DEFAULT 1,
            status TEXT DEFAULT 'Pending',
            result_ipd_number TEXT,
            error_message TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(job_id) REFERENCES ipd_bulk_jobs(id)
        );

        -- User Login Sessions
        CREATE TABLE IF NOT EXISTS user_login_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            username TEXT,
            authentication TEXT,
            login_date TEXT,
            login_time TEXT,
            logout_date TEXT,
            logout_time TEXT,
            machine_name TEXT,
            session_id TEXT UNIQUE,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        -- Radiology Reports
        CREATE TABLE IF NOT EXISTS radiology_reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            report_no TEXT UNIQUE NOT NULL,
            uhid TEXT NOT NULL,
            patient_name TEXT NOT NULL,
            age INTEGER,
            gender TEXT,
            modality TEXT NOT NULL,
            study_name TEXT NOT NULL,
            referring_doctor TEXT,
            radiologist TEXT,
            findings TEXT,
            impression TEXT,
            clinical_history TEXT,
            report_date TEXT NOT NULL,
            status TEXT DEFAULT 'Completed',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
    `);

    // Safe column additions for source tracking & diagnosis
    const safeAddColumn = async (table, colDef) => {
        try {
            await dbInstance.exec(`ALTER TABLE ${table} ADD COLUMN ${colDef};`);
        } catch (e) {
            // Column already exists, safe to ignore
        }
    };
    await safeAddColumn('patients', 'source_excel_sno INTEGER');
    await safeAddColumn('patients', 'import_batch_id TEXT');
    await safeAddColumn('opd_visits', 'diagnosis TEXT');
    await safeAddColumn('opd_visits', 'investigation TEXT');
    await safeAddColumn('opd_visits', 'source_excel_sno INTEGER');
    await safeAddColumn('opd_visits', 'import_batch_id TEXT');
    await safeAddColumn('opd_visits', 'source_type TEXT DEFAULT "MANUAL"');
    // IPD Admissions: add missing columns needed by reports and bulk entry
    await safeAddColumn('ipd_admissions', 'unit TEXT');
    await safeAddColumn('ipd_admissions', 'admission_type TEXT DEFAULT "Normal"');
    await safeAddColumn('ipd_admissions', 'provisional_diagnosis TEXT');
    await safeAddColumn('ipd_admissions', 'source_type TEXT DEFAULT "MANUAL"');
    await safeAddColumn('ipd_admissions', 'opd_number TEXT');
    await safeAddColumn('ipd_admissions', 'is_simulated INTEGER DEFAULT 0');
    await safeAddColumn('ipd_bulk_queue_items', 'opd_number TEXT');
    await safeAddColumn('ipd_bulk_queue_items', 'opd_visit_date TEXT');
    try {
        await dbInstance.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_ipd_admissions_unique_opd ON ipd_admissions(opd_number) WHERE opd_number IS NOT NULL;`);
        await dbInstance.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_ipd_bulk_job_opd ON ipd_bulk_queue_items(job_id, opd_number) WHERE opd_number IS NOT NULL;`);
    } catch (e) { /* Ignore index creation warnings if pre-existing data conflicts */ }
    await safeAddColumn('ipd_transfer_history', 'transfer_time TEXT');
    // Investigation Billing safe columns
    await safeAddColumn('billing_investigation_receipts', 'panel_name TEXT');
    await safeAddColumn('billing_investigation_receipts', 'patient_from TEXT');
    await safeAddColumn('billing_investigation_receipts', 'guardian_name TEXT');
    await safeAddColumn('billing_investigation_receipts', 'room_number TEXT');
    await safeAddColumn('billing_investigation_receipts', 'unit_name TEXT');
    await safeAddColumn('billing_investigation_receipts', 'city TEXT');
    await safeAddColumn('billing_investigation_receipts', 'address TEXT');
    await safeAddColumn('billing_investigation_receipts', 'source TEXT');
    await safeAddColumn('billing_investigation_receipts', 'provisional_diagnosis TEXT');
    await safeAddColumn('billing_investigation_receipts', 'discount_by TEXT');
    await safeAddColumn('billing_investigation_receipts', 'discount_remarks TEXT');
    await safeAddColumn('billing_investigation_receipts', 'balance_amount REAL DEFAULT 0.0');
    await safeAddColumn('billing_investigation_receipts', 'order_id INTEGER');
    await safeAddColumn('billing_investigation_receipts', 'order_number TEXT');
    await safeAddColumn('billing_investigation_receipts', 'ref_by TEXT');
    await safeAddColumn('billing_investigation_receipts', 'state TEXT');
    await safeAddColumn('billing_investigation_receipt_details', 'sub_category TEXT');
    // OT Registrations safe columns for OT module compatibility
    const otCols = [
        'ot_reg_id TEXT',
        'reg_no TEXT',
        'patient_name TEXT',
        'patient_type TEXT',
        'procedure TEXT',
        'op_date TEXT',
        'duration TEXT',
        'op_dept TEXT',
        'op_unit TEXT',
        'surgeon TEXT',
        'asst_surgeon TEXT',
        'anaesthetist TEXT',
        'asst_anaesthetist TEXT',
        'surgical_type TEXT',
        'hpe TEXT',
        'surgery_type TEXT',
        'ot_source TEXT',
        'remarks TEXT',
        'created_by TEXT'
    ];
    for (const col of otCols) {
        await safeAddColumn('ot_registrations', col);
    }

    // Seed Demo Data only when departments table is empty
    const deptCnt = await dbInstance.get('SELECT COUNT(*) AS c FROM departments');
    if (!deptCnt || deptCnt.c === 0) {
    await dbInstance.exec(`
        INSERT OR IGNORE INTO departments (name) VALUES 
        ('General Medicine'), ('Orthopaedics'), ('Paediatrics'), 
        ('Obstetrics & Gynaecology'), ('ENT'), ('Ophthalmology'), 
        ('Dermatology'), ('Cardiology'), ('Neurology'), ('Emergency');
        
        INSERT OR IGNORE INTO doctors (name, department_id) VALUES 
        ('Dr. Rajesh Kumar', 1), ('Dr. Priya Sharma', 1),
        ('Dr. Amit Singh', 2), ('Dr. Neha Gupta', 3),
        ('Dr. Kavita Verma', 4), ('Dr. Sanjay Patel', 8),
        ('Dr. Anil Desai', 10);

        INSERT OR IGNORE INTO ipd_bulk_config (department_id, unit, diagnosis, investigation_name, default_amount) VALUES 
        (1, 'Unit-1', 'Fever', 'CBC', 500),
        (1, 'Unit-2', 'Viral Infection', 'LFT', 600),
        (2, 'Unit-1', 'Fracture', 'X-Ray', 1200),
        (3, 'Unit-1', 'URTI', 'Blood Test', 400);

        -- Seed OPD Bulk Configuration for all 10 departments
        INSERT OR IGNORE INTO opd_bulk_config (department_id, unit, diagnosis, investigation_name, default_amount) VALUES 
        (1, 'Unit-1', 'Acute Febrile Illness', 'Complete Blood Count (CBC)', 350),
        (1, 'Unit-2', 'Viral Gastroenteritis', 'Liver Function Test (LFT)', 500),
        (1, 'Unit-3', 'Hypertension', 'Lipid Profile', 600),
        (1, 'Unit-4', 'Type 2 Diabetes Mellitus', 'HbA1c & Fasting Glucose', 450),
        (1, 'Unit-5', 'Upper Respiratory Tract Infection', 'Complete Blood Count (CBC)', 350),
        (1, 'Unit-6', 'Urinary Tract Infection', 'Urine Routine & Microscopy', 200),
        (1, 'Unit-7', 'Acid Peptic Disease', 'Ultrasound Whole Abdomen', 800),
        (1, 'Unit-8', 'Chronic Bronchitis', 'Chest X-Ray PA View', 400),
        (2, 'Unit-1', 'Osteoarthritis Knee', 'X-Ray Knee Bilateral AP/Lat', 450),
        (2, 'Unit-2', 'Lumbar Spondylosis', 'X-Ray LS Spine AP/Lat', 500),
        (2, 'Unit-3', 'Fracture Shaft of Radius', 'X-Ray Forearm with Wrist', 400),
        (2, 'Unit-4', 'Ligament Sprain / Soft Tissue Injury', 'Ultrasound Musculoskeletal', 800),
        (3, 'Unit-1', 'Acute Bronchiolitis', 'Complete Blood Count (CBC)', 350),
        (3, 'Unit-2', 'Paediatric Gastroenteritis', 'Serum Electrolytes', 400),
        (3, 'Unit-3', 'Tonsillopharyngitis', 'Throat Swab Examination', 300),
        (3, 'Unit-4', 'Febrile Seizure Evaluation', 'Serum Calcium & Glucose', 350),
        (3, 'Unit-5', 'Nutritional Anaemia', 'Complete Haemogram & Iron', 550),
        (4, 'Unit-1', 'Antenatal Routine Checkup', 'Obstetric Ultrasound', 700),
        (4, 'Unit-2', 'Pelvic Inflammatory Disease', 'Urine Routine & Micro', 200),
        (4, 'Unit-3', 'Dysfunctional Uterine Bleeding', 'Pelvic Ultrasound (TVS)', 800),
        (4, 'Unit-4', 'Ovarian Cyst', 'Ultrasound Lower Abdomen', 650),
        (4, 'Unit-5', 'Fibroid Uterus', 'Pelvic Ultrasound', 700),
        (5, 'Unit-1', 'Chronic Suppurative Otitis Media', 'Pure Tone Audiometry', 500),
        (6, 'Unit-1', 'Immature Senile Cataract', 'Slit Lamp & Visual Acuity', 300),
        (7, 'Unit-1', 'Tinea Corporis (Fungal Infection)', 'Skin Scraping for KOH', 250),
        (8, 'Unit-1', 'Ischemic Heart Disease', 'ECG 12 Leads', 200),
        (9, 'Unit-1', 'Migraine with Aura', 'CT Brain Plain', 1500),
        (10, 'Unit-1', 'Polytrauma / Emergency Evaluation', 'Emergency Profile & X-Ray', 1000);
    `);
    }

    // Initialize Pharmacy System Database
    try {
        const { initPharmacyDB } = require('./pharmacy_database');
        await initPharmacyDB(dbInstance);
    } catch (pharmErr) {
        console.error("Error initializing Pharmacy DB:", pharmErr);
    }

    // Initialize Nursing Management Database
    try {
        const { initNursingDB } = require('./nursing_database');
        await initNursingDB(dbInstance);
    } catch (nursingErr) {
        console.error("Error initializing Nursing DB:", nursingErr);
    }

    // Initialize Doctor Management Database
    try {
        const { initDoctorDB } = require('./doctor_database');
        await initDoctorDB(dbInstance);
    } catch (doctorErr) {
        console.error("Error initializing Doctor DB:", doctorErr);
    }

    // Initialize Mail & Helpdesk Database
    try {
        const { initMailHelpdeskDB } = require('./mail_helpdesk_database');
        await initMailHelpdeskDB(dbInstance);
    } catch (mhErr) {
        console.error("Error initializing Mail & Helpdesk DB:", mhErr);
    }

    // Initialize Final Bill, Advances, Tax/Tariff Config & Audit Schema (safe additive migrations)
    try {
        const { ensureFinalBillSchema } = require('./final_bill_schema');
        await ensureFinalBillSchema(dbInstance, true);
    } catch (fbErr) {
        console.error("Error initializing Final Bill Schema:", fbErr);
    }

    // Initialize Global Location 1 (REAL) & Location 2 (DUMMY) Schema & Provenance Migration
    try {
        const { ensureLocationSchemaAndBackfill } = require('./location_migration');
        await ensureLocationSchemaAndBackfill(dbInstance);
        console.log("✅ Location-based data isolation schema & backfill verified.");
    } catch (locErr) {
        console.error("Error running Location Schema Migration:", locErr);
    }

    console.log("Database initialized successfully with updated schema.");
    return dbInstance;
}

module.exports = { initDB };
