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

    // Enable foreign keys
    await dbInstance.exec('PRAGMA foreign_keys = ON;');

    // Data persistence enabled. We no longer drop tables on restart.

    // Create Tables with Extended Schema
    await dbInstance.exec(`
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
