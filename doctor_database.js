/**
 * MGU Hospital HIMS — Doctor Management System Database Schema & Initializer
 * Tables:
 * 1. doctor_consultations (OPD Clinical Notes, Diagnoses, Treatment Plans)
 * 2. doctor_progress_notes (IPD Daily Rounds & Clinical Status)
 * 3. doctor_prescriptions (Doctor Outpatient & Inpatient Prescriptions)
 * 4. doctor_prescription_items (Detailed medicines, route, frequency, duration)
 * 5. doctor_follow_ups (Follow-up scheduler & notes)
 * 6. doctor_audit_logs (Audit history for clinical actions)
 */

async function initDoctorDB(db) {
    if (!db) throw new Error('Database instance required for Doctor DB initialization');

    // 1. Doctor Consultations (OPD & IPD Encounters)
    await db.exec(`
        CREATE TABLE IF NOT EXISTS doctor_consultations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            consultation_no TEXT NOT NULL UNIQUE,
            patient_type TEXT NOT NULL DEFAULT 'OPD', -- 'OPD', 'IPD'
            opd_number TEXT,
            ipd_number TEXT,
            uhid TEXT NOT NULL,
            doctor_id INTEGER NOT NULL,
            doctor_name TEXT NOT NULL,
            department_id INTEGER,
            department_name TEXT,
            consultation_date DATE NOT NULL,
            consultation_time TIME NOT NULL,
            chief_complaint TEXT NOT NULL,
            history_present_illness TEXT,
            past_medical_history TEXT,
            allergies TEXT,
            clinical_examination TEXT,
            vitals_review TEXT,
            diagnosis_code TEXT,
            diagnosis_description TEXT NOT NULL,
            treatment_plan TEXT,
            investigation_advice TEXT,
            doctor_advice TEXT,
            follow_up_date DATE,
            additional_notes TEXT,
            status TEXT NOT NULL DEFAULT 'Submitted', -- 'Draft', 'Submitted'
            created_by TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (uhid) REFERENCES patients(uhid),
            FOREIGN KEY (doctor_id) REFERENCES doctors(id)
        );
        CREATE INDEX IF NOT EXISTS idx_doc_con_opd ON doctor_consultations(opd_number);
        CREATE INDEX IF NOT EXISTS idx_doc_con_uhid ON doctor_consultations(uhid);
        CREATE INDEX IF NOT EXISTS idx_doc_con_doctor ON doctor_consultations(doctor_id);
        CREATE INDEX IF NOT EXISTS idx_doc_con_date ON doctor_consultations(consultation_date);
    `);

    // 2. Doctor IPD Daily Rounds & Progress Notes
    await db.exec(`
        CREATE TABLE IF NOT EXISTS doctor_progress_notes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            round_no TEXT NOT NULL UNIQUE,
            ipd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            doctor_id INTEGER NOT NULL,
            doctor_name TEXT NOT NULL,
            round_date DATE NOT NULL,
            round_time TIME NOT NULL,
            clinical_status TEXT DEFAULT 'Stable', -- 'Critical', 'Serious', 'Guarded', 'Improving', 'Stable'
            subjective_findings TEXT,
            objective_findings TEXT,
            vitals_summary TEXT,
            assessment_diagnosis TEXT,
            treatment_plan TEXT,
            instructions_for_nurse TEXT,
            status TEXT DEFAULT 'Submitted', -- 'Draft', 'Submitted'
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (ipd_number) REFERENCES ipd_admissions(ipd_number),
            FOREIGN KEY (uhid) REFERENCES patients(uhid),
            FOREIGN KEY (doctor_id) REFERENCES doctors(id)
        );
        CREATE INDEX IF NOT EXISTS idx_doc_prog_ipd ON doctor_progress_notes(ipd_number);
        CREATE INDEX IF NOT EXISTS idx_doc_prog_date ON doctor_progress_notes(round_date);
    `);

    // 3. Doctor Prescriptions Header
    await db.exec(`
        CREATE TABLE IF NOT EXISTS doctor_prescriptions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            prescription_number TEXT NOT NULL UNIQUE,
            encounter_type TEXT NOT NULL DEFAULT 'OPD', -- 'OPD', 'IPD'
            opd_number TEXT,
            ipd_number TEXT,
            uhid TEXT NOT NULL,
            patient_name TEXT NOT NULL,
            doctor_id INTEGER NOT NULL,
            doctor_name TEXT NOT NULL,
            department_id INTEGER,
            department_name TEXT,
            prescription_date DATE NOT NULL,
            diagnosis TEXT,
            advice_instructions TEXT,
            status TEXT NOT NULL DEFAULT 'Submitted', -- 'Draft', 'Submitted', 'Discontinued', 'Cancelled'
            cancellation_reason TEXT,
            created_by TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (uhid) REFERENCES patients(uhid),
            FOREIGN KEY (doctor_id) REFERENCES doctors(id)
        );
        CREATE INDEX IF NOT EXISTS idx_doc_rx_uhid ON doctor_prescriptions(uhid);
        CREATE INDEX IF NOT EXISTS idx_doc_rx_doctor ON doctor_prescriptions(doctor_id);
        CREATE INDEX IF NOT EXISTS idx_doc_rx_date ON doctor_prescriptions(prescription_date);
    `);

    // 4. Doctor Prescription Items
    await db.exec(`
        CREATE TABLE IF NOT EXISTS doctor_prescription_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            prescription_id INTEGER NOT NULL,
            medicine_id INTEGER,
            medicine_name TEXT NOT NULL,
            generic_name TEXT,
            strength TEXT,
            dosage_form TEXT,
            dose TEXT, -- e.g. '1 Tablet', '5 ml', '100 mg'
            route TEXT DEFAULT 'Oral', -- 'Oral', 'IV', 'IM', 'SC', 'Topical', 'Inhalation'
            frequency TEXT DEFAULT 'TDS (Three Times Daily)', -- 'OD', 'BD', 'TDS', 'QID', 'SOS', 'STAT'
            duration TEXT DEFAULT '5 Days',
            quantity INTEGER DEFAULT 10,
            special_instructions TEXT, -- e.g. 'After Food', 'Before Sleep'
            status TEXT DEFAULT 'Active', -- 'Active', 'Discontinued'
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (prescription_id) REFERENCES doctor_prescriptions(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_doc_rx_item_pid ON doctor_prescription_items(prescription_id);
    `);

    // 5. Patient Follow-ups
    await db.exec(`
        CREATE TABLE IF NOT EXISTS doctor_follow_ups (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            uhid TEXT NOT NULL,
            opd_number TEXT,
            ipd_number TEXT,
            doctor_id INTEGER NOT NULL,
            doctor_name TEXT NOT NULL,
            follow_up_date DATE NOT NULL,
            instructions TEXT,
            status TEXT DEFAULT 'Scheduled', -- 'Scheduled', 'Attended', 'Missed', 'Rescheduled'
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (uhid) REFERENCES patients(uhid),
            FOREIGN KEY (doctor_id) REFERENCES doctors(id)
        );
        CREATE INDEX IF NOT EXISTS idx_doc_fu_date ON doctor_follow_ups(follow_up_date);
    `);

    // 6. Doctor Audit Logs
    await db.exec(`
        CREATE TABLE IF NOT EXISTS doctor_audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT,
            action TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            entity_id TEXT,
            reference_no TEXT,
            details TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_doc_audit_action ON doctor_audit_logs(action, entity_type);
    `);

    console.log("✅ Doctor Management System database schema initialized successfully.");
}

module.exports = { initDoctorDB };
