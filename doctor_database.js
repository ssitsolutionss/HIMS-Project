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

    // 7. Investigation Master (Central Hospital Lab, Radiology & Diagnostic Catalog)
    await db.exec(`
        CREATE TABLE IF NOT EXISTS investigation_master (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            test_code TEXT NOT NULL UNIQUE,
            test_name TEXT NOT NULL,
            category TEXT NOT NULL, -- 'Laboratory', 'Radiology', 'Cardiology', 'Other'
            sub_category TEXT,       -- 'Haematology', 'Biochemistry', 'X-Ray', 'Ultrasound', 'CT Scan', 'MRI'
            standard_rate REAL NOT NULL DEFAULT 0,
            sample_type TEXT,        -- 'Blood', 'Urine', 'N/A'
            turnaround_time TEXT,    -- '2 Hours', 'Same Day', '24 Hours'
            status TEXT NOT NULL DEFAULT 'Active',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_inv_master_code ON investigation_master(test_code);
        CREATE INDEX IF NOT EXISTS idx_inv_master_cat ON investigation_master(category);
        CREATE INDEX IF NOT EXISTS idx_inv_master_name ON investigation_master(test_name);

        -- 8. Doctor Test Orders (Orders placed by Doctor from OPD Queue or Inpatient desk)
        CREATE TABLE IF NOT EXISTS doctor_test_orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_number TEXT NOT NULL UNIQUE,
            encounter_type TEXT NOT NULL DEFAULT 'OPD', -- 'OPD', 'IPD'
            opd_number TEXT,
            ipd_number TEXT,
            uhid TEXT NOT NULL,
            patient_name TEXT NOT NULL,
            age TEXT,
            gender TEXT,
            department_id INTEGER,
            department_name TEXT,
            doctor_id INTEGER NOT NULL,
            doctor_name TEXT NOT NULL,
            order_date DATE NOT NULL,
            order_time TIME NOT NULL,
            clinical_notes TEXT,
            status TEXT NOT NULL DEFAULT 'Pending Billing', -- 'Pending Billing', 'Partially Billed', 'Billed', 'Cancelled'
            cancellation_reason TEXT,
            total_amount REAL DEFAULT 0,
            created_by TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (uhid) REFERENCES patients(uhid),
            FOREIGN KEY (doctor_id) REFERENCES doctors(id)
        );
        CREATE INDEX IF NOT EXISTS idx_doc_order_no ON doctor_test_orders(order_number);
        CREATE INDEX IF NOT EXISTS idx_doc_order_uhid ON doctor_test_orders(uhid);
        CREATE INDEX IF NOT EXISTS idx_doc_order_opd ON doctor_test_orders(opd_number);
        CREATE INDEX IF NOT EXISTS idx_doc_order_status ON doctor_test_orders(status);

        -- 9. Doctor Test Order Items (Individual tests ordered with line-level billing status)
        CREATE TABLE IF NOT EXISTS doctor_test_order_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_id INTEGER NOT NULL,
            order_number TEXT NOT NULL,
            test_id INTEGER NOT NULL,
            test_code TEXT NOT NULL,
            test_name TEXT NOT NULL,
            category TEXT NOT NULL,
            rate REAL NOT NULL DEFAULT 0,
            instructions TEXT,
            billing_status TEXT NOT NULL DEFAULT 'Pending Billing', -- 'Pending Billing', 'Billed', 'Cancelled'
            bill_id INTEGER,
            bill_number TEXT,
            billed_at DATETIME,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (order_id) REFERENCES doctor_test_orders(id) ON DELETE CASCADE,
            FOREIGN KEY (test_id) REFERENCES investigation_master(id)
        );
        CREATE INDEX IF NOT EXISTS idx_doc_order_items_oid ON doctor_test_order_items(order_id);
        CREATE INDEX IF NOT EXISTS idx_doc_order_items_ordno ON doctor_test_order_items(order_number);
        CREATE INDEX IF NOT EXISTS idx_doc_order_items_status ON doctor_test_order_items(billing_status);

        -- 10. Investigation Bills (Generated at Patient Billing counter for ordered tests)
        CREATE TABLE IF NOT EXISTS investigation_bills (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            bill_number TEXT NOT NULL UNIQUE,
            bill_date DATE NOT NULL,
            bill_time TIME NOT NULL,
            uhid TEXT NOT NULL,
            patient_name TEXT NOT NULL,
            patient_type TEXT NOT NULL DEFAULT 'OPD', -- 'OPD', 'IPD'
            opd_number TEXT,
            ipd_number TEXT,
            age TEXT,
            gender TEXT,
            phone TEXT,
            doctor_id INTEGER,
            doctor_name TEXT,
            department_name TEXT,
            gross_amount REAL NOT NULL DEFAULT 0,
            discount_amount REAL NOT NULL DEFAULT 0,
            net_amount REAL NOT NULL DEFAULT 0,
            paid_amount REAL NOT NULL DEFAULT 0,
            due_amount REAL NOT NULL DEFAULT 0,
            payment_mode TEXT NOT NULL DEFAULT 'Cash', -- 'Cash', 'Card', 'UPI', 'Net Banking'
            payment_status TEXT NOT NULL DEFAULT 'Paid', -- 'Paid', 'Partial', 'Unpaid'
            remarks TEXT,
            cashier_username TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Completed', -- 'Completed', 'Cancelled'
            cancellation_reason TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (uhid) REFERENCES patients(uhid)
        );
        CREATE INDEX IF NOT EXISTS idx_inv_bill_no ON investigation_bills(bill_number);
        CREATE INDEX IF NOT EXISTS idx_inv_bill_uhid ON investigation_bills(uhid);
        CREATE INDEX IF NOT EXISTS idx_inv_bill_date ON investigation_bills(bill_date);

        -- 11. Investigation Bill Items (Line items linked to original test order items)
        CREATE TABLE IF NOT EXISTS investigation_bill_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            bill_id INTEGER NOT NULL,
            bill_number TEXT NOT NULL,
            order_id INTEGER,
            order_item_id INTEGER,
            order_number TEXT,
            test_id INTEGER,
            test_code TEXT,
            test_name TEXT NOT NULL,
            category TEXT,
            rate REAL NOT NULL DEFAULT 0,
            quantity INTEGER DEFAULT 1,
            amount REAL NOT NULL DEFAULT 0,
            discount REAL DEFAULT 0,
            net_amount REAL NOT NULL DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (bill_id) REFERENCES investigation_bills(id) ON DELETE CASCADE,
            FOREIGN KEY (order_item_id) REFERENCES doctor_test_order_items(id)
        );
        CREATE INDEX IF NOT EXISTS idx_inv_bill_items_bid ON investigation_bill_items(bill_id);
        CREATE INDEX IF NOT EXISTS idx_inv_bill_items_oiid ON investigation_bill_items(order_item_id);
    `);

    // Seed Investigation Master with standard hospital tests across categories
    await db.exec(`
        INSERT OR IGNORE INTO investigation_master (test_code, test_name, category, sub_category, standard_rate, sample_type, turnaround_time) VALUES
        -- Laboratory: Haematology
        ('LAB-CBC', 'Complete Blood Count (CBC)', 'Laboratory', 'Haematology', 350, 'Whole Blood EDTA', '2 Hours'),
        ('LAB-HB', 'Hemoglobin (Hb)', 'Laboratory', 'Haematology', 120, 'Whole Blood EDTA', '1 Hour'),
        ('LAB-ESR', 'Erythrocyte Sedimentation Rate (ESR)', 'Laboratory', 'Haematology', 100, 'Whole Blood EDTA', '1 Hour'),
        ('LAB-BTCT', 'Bleeding Time & Clotting Time (BT/CT)', 'Laboratory', 'Haematology', 150, 'Capillary Blood', '30 Mins'),
        ('LAB-HEMO', 'Complete Haemogram & Iron Profile', 'Laboratory', 'Haematology', 550, 'Whole Blood / Serum', '6 Hours'),
        ('LAB-BG', 'Blood Group & Rh Typing', 'Laboratory', 'Haematology', 150, 'Whole Blood EDTA', '30 Mins'),

        -- Laboratory: Biochemistry
        ('LAB-LFT', 'Liver Function Test (LFT)', 'Laboratory', 'Biochemistry', 500, 'Serum', '4 Hours'),
        ('LAB-KFT', 'Kidney Function Test (KFT / RFT)', 'Laboratory', 'Biochemistry', 550, 'Serum', '4 Hours'),
        ('LAB-LIPID', 'Lipid Profile', 'Laboratory', 'Biochemistry', 600, 'Serum Fasting', '4 Hours'),
        ('LAB-FBS', 'Blood Sugar Fasting (FBS)', 'Laboratory', 'Biochemistry', 100, 'Fluoride Plasma', '1 Hour'),
        ('LAB-PPBS', 'Blood Sugar Post Prandial (PPBS)', 'Laboratory', 'Biochemistry', 100, 'Fluoride Plasma', '1 Hour'),
        ('LAB-RBS', 'Blood Sugar Random (RBS)', 'Laboratory', 'Biochemistry', 100, 'Fluoride Plasma', '1 Hour'),
        ('LAB-HBA1C', 'HbA1c & Fasting Glucose', 'Laboratory', 'Biochemistry', 450, 'Whole Blood EDTA', '3 Hours'),
        ('LAB-ELEC', 'Serum Electrolytes (Na, K, Cl)', 'Laboratory', 'Biochemistry', 400, 'Serum', '2 Hours'),
        ('LAB-CALC', 'Serum Calcium & Glucose', 'Laboratory', 'Biochemistry', 350, 'Serum', '2 Hours'),
        ('LAB-URIC', 'Serum Uric Acid', 'Laboratory', 'Biochemistry', 180, 'Serum', '2 Hours'),
        ('LAB-THY', 'Thyroid Profile (T3, T4, TSH)', 'Laboratory', 'Biochemistry', 650, 'Serum', '6 Hours'),

        -- Laboratory: Clinical Pathology & Microbiology
        ('LAB-URINE', 'Urine Routine & Microscopy', 'Laboratory', 'Clinical Pathology', 200, 'Urine (Mid-stream)', '1 Hour'),
        ('LAB-STOOL', 'Stool Routine & Occult Blood', 'Laboratory', 'Clinical Pathology', 200, 'Stool Sample', '2 Hours'),
        ('LAB-THROAT', 'Throat Swab Examination', 'Laboratory', 'Microbiology', 300, 'Throat Swab', '24 Hours'),
        ('LAB-KOH', 'Skin Scraping for KOH Examination', 'Laboratory', 'Microbiology', 250, 'Skin Scraping', '2 Hours'),
        ('LAB-WIDAL', 'Widal Test (Typhoid)', 'Laboratory', 'Serology', 250, 'Serum', '2 Hours'),
        ('LAB-DENG', 'Dengue NS1 Antigen & IgG/IgM', 'Laboratory', 'Serology', 750, 'Serum', '2 Hours'),
        ('LAB-HIV', 'HIV I & II Rapid Screening', 'Laboratory', 'Serology', 300, 'Serum', '1 Hour'),
        ('LAB-HBSAG', 'HBsAg (Hepatitis B Surface Antigen)', 'Laboratory', 'Serology', 300, 'Serum', '1 Hour'),

        -- Radiology: X-Ray
        ('RAD-XR-CHEST', 'Chest X-Ray PA View', 'Radiology', 'X-Ray', 400, 'N/A', '30 Mins'),
        ('RAD-XR-KNEE', 'X-Ray Knee Bilateral AP/Lat', 'Radiology', 'X-Ray', 450, 'N/A', '30 Mins'),
        ('RAD-XR-SPINE', 'X-Ray LS Spine AP/Lat', 'Radiology', 'X-Ray', 500, 'N/A', '30 Mins'),
        ('RAD-XR-ARM', 'X-Ray Forearm with Wrist', 'Radiology', 'X-Ray', 400, 'N/A', '30 Mins'),
        ('RAD-XR-PELV', 'X-Ray Pelvis AP View', 'Radiology', 'X-Ray', 400, 'N/A', '30 Mins'),
        ('RAD-XR-CERV', 'X-Ray Cervical Spine AP/Lat', 'Radiology', 'X-Ray', 450, 'N/A', '30 Mins'),

        -- Radiology: Ultrasound (USG)
        ('RAD-USG-ABD', 'Ultrasound Whole Abdomen', 'Radiology', 'Ultrasound', 800, 'N/A', '1 Hour'),
        ('RAD-USG-MSK', 'Ultrasound Musculoskeletal', 'Radiology', 'Ultrasound', 800, 'N/A', '1 Hour'),
        ('RAD-USG-OBS', 'Obstetric Ultrasound (USG OBS)', 'Radiology', 'Ultrasound', 700, 'N/A', '1 Hour'),
        ('RAD-USG-PELV', 'Pelvic Ultrasound (TVS / Pelvis)', 'Radiology', 'Ultrasound', 800, 'N/A', '1 Hour'),
        ('RAD-USG-KUB', 'Ultrasound Lower Abdomen / KUB', 'Radiology', 'Ultrasound', 650, 'N/A', '1 Hour'),
        ('RAD-USG-NECK', 'Ultrasound Neck / Thyroid', 'Radiology', 'Ultrasound', 750, 'N/A', '1 Hour'),

        -- Radiology: CT Scan
        ('RAD-CT-BRAIN', 'CT Brain Plain', 'Radiology', 'CT Scan', 1500, 'N/A', '2 Hours'),
        ('RAD-CT-CECT-ABD', 'CT Abdomen & Pelvis (CECT)', 'Radiology', 'CT Scan', 3500, 'N/A', '4 Hours'),
        ('RAD-CT-CHEST', 'HRCT Chest (High Resolution)', 'Radiology', 'CT Scan', 2500, 'N/A', '2 Hours'),

        -- Radiology: MRI
        ('RAD-MRI-BRAIN', 'MRI Brain Plain', 'Radiology', 'MRI', 4500, 'N/A', '3 Hours'),
        ('RAD-MRI-BRAIN-C', 'MRI Brain with Contrast', 'Radiology', 'MRI', 5500, 'N/A', '4 Hours'),
        ('RAD-MRI-LSPINE', 'MRI Lumbar Spine', 'Radiology', 'MRI', 4500, 'N/A', '3 Hours'),
        ('RAD-MRI-KNEE', 'MRI Knee Joint', 'Radiology', 'MRI', 4500, 'N/A', '3 Hours'),

        -- Radiology: Mammography
        ('RAD-MAMMO', 'Digital Mammography Bilateral', 'Radiology', 'Mammography', 1800, 'N/A', '1 Hour'),

        -- Cardiology & Other Special Investigations
        ('CAR-ECG', 'ECG 12 Leads', 'Cardiology', 'ECG', 200, 'N/A', '15 Mins'),
        ('CAR-ECHO', 'Echocardiography (2D Echo)', 'Cardiology', 'Echo', 1500, 'N/A', '1 Hour'),
        ('CAR-TMT', 'Treadmill Test (TMT)', 'Cardiology', 'TMT', 1200, 'N/A', '1 Hour'),
        ('OTH-AUDIO', 'Pure Tone Audiometry', 'Other', 'ENT', 500, 'N/A', '1 Hour'),
        ('OTH-SLIT', 'Slit Lamp & Visual Acuity', 'Other', 'Ophthalmology', 300, 'N/A', '30 Mins'),
        ('OTH-EMERG', 'Emergency Profile & X-Ray', 'Other', 'Emergency', 1000, 'N/A', '30 Mins');
    `);

    // Synchronize any configured tests from opd_bulk_config into investigation_master if missing
    try {
        await db.exec(`
            INSERT OR IGNORE INTO investigation_master (test_code, test_name, category, sub_category, standard_rate, sample_type, turnaround_time)
            SELECT 
                'CFG-' || UPPER(SUBSTR(REPLACE(investigation_name, ' ', ''), 1, 8)) || '-' || id,
                investigation_name,
                CASE 
                    WHEN investigation_name LIKE '%X-Ray%' OR investigation_name LIKE '%Ultrasound%' OR investigation_name LIKE '%CT %' OR investigation_name LIKE '%MRI%' OR investigation_name LIKE '%Mammography%' THEN 'Radiology'
                    WHEN investigation_name LIKE '%ECG%' OR investigation_name LIKE '%Echo%' THEN 'Cardiology'
                    WHEN investigation_name LIKE '%Audiometry%' OR investigation_name LIKE '%Slit Lamp%' THEN 'Other'
                    ELSE 'Laboratory'
                END,
                'Configured',
                default_amount,
                'Standard',
                'Same Day'
            FROM opd_bulk_config
            WHERE investigation_name NOT IN (SELECT test_name FROM investigation_master);
        `);
    } catch (e) {
        // Safe to ignore if opd_bulk_config is not ready yet
    }

    console.log("✅ Doctor Management System database schema initialized successfully.");
}

module.exports = { initDoctorDB };

