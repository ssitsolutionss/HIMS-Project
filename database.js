const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');
const path = require('path');

let dbInstance = null;

async function initDB() {
    if (dbInstance) return dbInstance;

    const dbPath = path.resolve(__dirname, 'hims.db');
    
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
            ipd_number TEXT NOT NULL UNIQUE,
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

        CREATE TABLE IF NOT EXISTS ipd_discharge_cancellations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ipd_number TEXT NOT NULL,
            discharge_id INTEGER NOT NULL,
            cancellation_reason TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(ipd_number) REFERENCES ipd_admissions(ipd_number),
            FOREIGN KEY(discharge_id) REFERENCES ipd_discharges(id)
        );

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
    `);

    // Seed Demo Data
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
    `);

    console.log("Database initialized successfully with updated schema.");
    return dbInstance;
}

module.exports = { initDB };
