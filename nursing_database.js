/**
 * MGU Hospital HIMS — Nursing Management System Database Schema & Initializer
 * Tables:
 * 1. nursing_patient_assignments
 * 2. nursing_assessments
 * 3. nursing_vital_signs
 * 4. nursing_care_plans
 * 5. nursing_tasks
 * 6. nursing_medicine_requests
 * 7. nursing_medicine_request_items
 * 8. nursing_shift_handovers
 * 9. nursing_doctor_review_requests
 * 10. nursing_audit_logs
 */

async function initNursingDB(db) {
    if (!db) throw new Error('Database instance required for Nursing DB initialization');

    // 1. Nursing Patient Assignments
    await db.exec(`
        CREATE TABLE IF NOT EXISTS nursing_patient_assignments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ipd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            nurse_id INTEGER,
            nurse_name TEXT NOT NULL,
            ward TEXT,
            bed_number TEXT,
            assigned_date DATE NOT NULL,
            shift TEXT NOT NULL DEFAULT 'Morning', -- 'Morning', 'Evening', 'Night'
            status TEXT NOT NULL DEFAULT 'Active', -- 'Active', 'Completed'
            notes TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (ipd_number) REFERENCES ipd_admissions(ipd_number),
            FOREIGN KEY (uhid) REFERENCES patients(uhid)
        );
        CREATE INDEX IF NOT EXISTS idx_nur_assign_ipd ON nursing_patient_assignments(ipd_number);
        CREATE INDEX IF NOT EXISTS idx_nur_assign_nurse ON nursing_patient_assignments(nurse_name);
    `);

    // 2. Nursing Assessments
    await db.exec(`
        CREATE TABLE IF NOT EXISTS nursing_assessments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            assessment_no TEXT NOT NULL UNIQUE,
            ipd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            assessment_date DATE NOT NULL,
            assessment_time TIME NOT NULL,
            assessment_type TEXT NOT NULL DEFAULT 'Initial', -- 'Initial', 'Routine', 'Shift', 'Pain', 'Fall Risk'
            chief_complaint TEXT,
            nursing_history TEXT,
            pain_score INTEGER DEFAULT 0, -- 0 to 10
            pain_location TEXT,
            mobility_status TEXT DEFAULT 'Independent', -- 'Independent', 'Assisted', 'Bedridden', 'Wheelchair'
            fall_risk_level TEXT DEFAULT 'Low', -- 'Low', 'Medium', 'High'
            allergies TEXT,
            nutrition_hydration_notes TEXT,
            skin_wound_notes TEXT,
            nursing_care_notes TEXT,
            status TEXT NOT NULL DEFAULT 'Submitted', -- 'Draft', 'Submitted'
            nurse_name TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (ipd_number) REFERENCES ipd_admissions(ipd_number),
            FOREIGN KEY (uhid) REFERENCES patients(uhid)
        );
        CREATE INDEX IF NOT EXISTS idx_nur_asm_ipd ON nursing_assessments(ipd_number);
        CREATE INDEX IF NOT EXISTS idx_nur_asm_date ON nursing_assessments(assessment_date);
    `);

    // 3. Nursing Vital Signs
    await db.exec(`
        CREATE TABLE IF NOT EXISTS nursing_vital_signs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ipd_number TEXT,
            opd_number TEXT,
            uhid TEXT NOT NULL,
            reading_date DATE NOT NULL,
            reading_time TIME NOT NULL,
            blood_pressure_systolic INTEGER,
            blood_pressure_diastolic INTEGER,
            pulse_rate INTEGER,
            temperature REAL, -- in Fahrenheit
            respiratory_rate INTEGER,
            spo2 INTEGER, -- in %
            weight_kg REAL,
            height_cm REAL,
            blood_sugar REAL,
            is_abnormal BOOLEAN DEFAULT 0,
            abnormal_flags TEXT,
            clinical_notes TEXT,
            recorded_by TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (uhid) REFERENCES patients(uhid)
        );
        CREATE INDEX IF NOT EXISTS idx_nur_vitals_ipd ON nursing_vital_signs(ipd_number);
        CREATE INDEX IF NOT EXISTS idx_nur_vitals_uhid ON nursing_vital_signs(uhid);
        CREATE INDEX IF NOT EXISTS idx_nur_vitals_date ON nursing_vital_signs(reading_date);
    `);

    // 4. Nursing Care Plans
    await db.exec(`
        CREATE TABLE IF NOT EXISTS nursing_care_plans (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            care_plan_no TEXT NOT NULL UNIQUE,
            ipd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            identified_need TEXT NOT NULL,
            goal TEXT NOT NULL,
            planned_intervention TEXT NOT NULL,
            frequency TEXT DEFAULT 'Every 4 Hours',
            responsible_staff TEXT,
            start_date DATE NOT NULL,
            review_date DATE,
            status TEXT NOT NULL DEFAULT 'Active', -- 'Active', 'Completed', 'Reviewed', 'Discontinued'
            evaluation_notes TEXT,
            created_by TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (ipd_number) REFERENCES ipd_admissions(ipd_number),
            FOREIGN KEY (uhid) REFERENCES patients(uhid)
        );
        CREATE INDEX IF NOT EXISTS idx_nur_cp_ipd ON nursing_care_plans(ipd_number);
    `);

    // 5. Nursing Tasks
    await db.exec(`
        CREATE TABLE IF NOT EXISTS nursing_tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            task_no TEXT NOT NULL UNIQUE,
            ipd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            ward TEXT,
            bed_number TEXT,
            task_type TEXT NOT NULL, -- 'Vitals Check', 'Wound Dressing', 'Medication Prep', 'Hygiene / Sponge', 'IV Cannula Care', 'Catheter Care', 'Specimen Collection', 'Patient Positioning'
            task_description TEXT NOT NULL,
            assigned_nurse TEXT NOT NULL,
            due_date DATE NOT NULL,
            due_time TIME,
            priority TEXT DEFAULT 'Normal', -- 'Low', 'Normal', 'High', 'Urgent'
            status TEXT DEFAULT 'Pending', -- 'Pending', 'In Progress', 'Completed', 'Cancelled'
            completion_notes TEXT,
            completed_at DATETIME,
            completed_by TEXT,
            created_by TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (ipd_number) REFERENCES ipd_admissions(ipd_number),
            FOREIGN KEY (uhid) REFERENCES patients(uhid)
        );
        CREATE INDEX IF NOT EXISTS idx_nur_task_ipd ON nursing_tasks(ipd_number);
        CREATE INDEX IF NOT EXISTS idx_nur_task_nurse ON nursing_tasks(assigned_nurse);
        CREATE INDEX IF NOT EXISTS idx_nur_task_status ON nursing_tasks(status);
    `);

    // Migration for nursing_tasks columns
    try {
        await db.exec(`ALTER TABLE nursing_tasks ADD COLUMN related_record_id INTEGER;`);
    } catch (e) {}
    try {
        await db.exec(`ALTER TABLE nursing_tasks ADD COLUMN related_record_type TEXT;`);
    } catch (e) {}

    // 6. Nursing Medicine Requests (Bridge to Doctor Approval & future Pharmacy)
    await db.exec(`
        CREATE TABLE IF NOT EXISTS nursing_medicine_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            request_number TEXT NOT NULL UNIQUE,
            ipd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            ward TEXT,
            bed_number TEXT,
            attending_doctor_id INTEGER,
            attending_doctor_name TEXT,
            request_date DATE NOT NULL,
            request_time TIME NOT NULL,
            requested_by TEXT NOT NULL,
            priority TEXT DEFAULT 'Routine', -- 'Routine', 'Urgent', 'STAT'
            reason_notes TEXT,
            status TEXT DEFAULT 'Submitted', -- 'Draft', 'Submitted', 'Approved', 'Rejected', 'Clarification Requested', 'Cancelled'
            doctor_review_notes TEXT,
            reviewed_by_doctor_id INTEGER,
            reviewed_by_doctor_name TEXT,
            reviewed_at DATETIME,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (ipd_number) REFERENCES ipd_admissions(ipd_number),
            FOREIGN KEY (uhid) REFERENCES patients(uhid)
        );
        CREATE INDEX IF NOT EXISTS idx_nur_med_req_ipd ON nursing_medicine_requests(ipd_number);
        CREATE INDEX IF NOT EXISTS idx_nur_med_req_status ON nursing_medicine_requests(status);
    `);

    // 7. Nursing Medicine Request Items
    await db.exec(`
        CREATE TABLE IF NOT EXISTS nursing_medicine_request_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            request_id INTEGER NOT NULL,
            medicine_id INTEGER,
            medicine_name TEXT NOT NULL,
            medicine_code TEXT,
            strength TEXT,
            dosage_form TEXT,
            requested_quantity INTEGER NOT NULL,
            unit TEXT DEFAULT 'Tablet',
            instructions TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (request_id) REFERENCES nursing_medicine_requests(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_nur_med_item_req ON nursing_medicine_request_items(request_id);
    `);

    // 8. Nursing Shift Handovers
    await db.exec(`
        CREATE TABLE IF NOT EXISTS nursing_shift_handovers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            handover_number TEXT NOT NULL UNIQUE,
            handover_date DATE NOT NULL,
            outgoing_shift TEXT NOT NULL, -- 'Morning', 'Evening', 'Night'
            incoming_shift TEXT NOT NULL,
            ward TEXT NOT NULL,
            patient_count INTEGER DEFAULT 0,
            critical_patients_count INTEGER DEFAULT 0,
            general_observations TEXT,
            pending_tasks_summary TEXT,
            pending_reviews_summary TEXT,
            handed_over_by TEXT NOT NULL,
            received_by TEXT,
            received_at DATETIME,
            status TEXT DEFAULT 'Submitted', -- 'Submitted', 'Acknowledged'
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_nur_ho_ward ON nursing_shift_handovers(ward);
        CREATE INDEX IF NOT EXISTS idx_nur_ho_date ON nursing_shift_handovers(handover_date);
    `);

    // 9. Doctor Review Requests from Nursing
    await db.exec(`
        CREATE TABLE IF NOT EXISTS nursing_doctor_review_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            request_no TEXT NOT NULL UNIQUE,
            ipd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            doctor_id INTEGER,
            doctor_name TEXT NOT NULL,
            ward TEXT,
            bed_number TEXT,
            urgency TEXT DEFAULT 'Routine', -- 'Routine', 'Urgent', 'Emergency'
            reason TEXT NOT NULL,
            status TEXT DEFAULT 'Pending', -- 'Pending', 'Attended', 'Cancelled'
            doctor_reply TEXT,
            requested_by TEXT NOT NULL,
            requested_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            attended_at DATETIME,
            FOREIGN KEY (ipd_number) REFERENCES ipd_admissions(ipd_number),
            FOREIGN KEY (uhid) REFERENCES patients(uhid)
        );
        CREATE INDEX IF NOT EXISTS idx_nur_rev_req_ipd ON nursing_doctor_review_requests(ipd_number);
        CREATE INDEX IF NOT EXISTS idx_nur_rev_req_status ON nursing_doctor_review_requests(status);
    `);

    // 10. Nursing Audit Logs
    await db.exec(`
        CREATE TABLE IF NOT EXISTS nursing_audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT,
            action TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            entity_id TEXT,
            reference_no TEXT,
            details TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_nur_audit_action ON nursing_audit_logs(action, entity_type);
    `);

    console.log("✅ Nursing Management System database schema initialized successfully.");
}

module.exports = { initNursingDB };
