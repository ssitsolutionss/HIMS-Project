/**
 * OPD Complete Simulation Engine — Database Schema, Safe Migrations,
 * Database-Driven Configuration Seeding & 60,000 Synthetic Patient Master Dataset.
 */

const FIRST_NAMES_MALE = [
    'Aarav', 'Aditya', 'Ajay', 'Akash', 'Alok', 'Amit', 'Anand', 'Anil', 'Ankit', 'Anurag',
    'Arjun', 'Arun', 'Ashish', 'Ashok', 'Avinash', 'Balram', 'Bharat', 'Bhupendra', 'Brijesh', 'Chandan',
    'Chetan', 'Deepak', 'Devendra', 'Dharmendra', 'Dheeraj', 'Dilip', 'Dinesh', 'Gajendra', 'Ganesh', 'Gaurav',
    'Gopal', 'Govind', 'Harish', 'Harsh', 'Hemant', 'Himanshu', 'Ishaan', 'Jagdish', 'Jitendra', 'Kailash',
    'Kamal', 'Kamlesh', 'Karan', 'Kartik', 'Kishan', 'Kishore', 'Krishna', 'Kuldeep', 'Lalit', 'Laxman',
    'Lokesh', 'Mahendra', 'Mahesh', 'Manish', 'Manoj', 'Mayank', 'Mohan', 'Mohit', 'Mukesh', 'Narendra',
    'Naresh', 'Naveen', 'Neeraj', 'Nikhil', 'Nilesh', 'Nitin', 'Omprakash', 'Pankaj', 'Pawan', 'Pradeep',
    'Prakash', 'Pramod', 'Prashant', 'Praveen', 'Prem', 'Pushpendra', 'Rahul', 'Raj', 'Rajan', 'Rajendra',
    'Rajesh', 'Rajeev', 'Rakesh', 'Ram', 'Ramesh', 'Randhir', 'Ranjit', 'Ravi', 'Ravindra', 'Rishabh',
    'Ritesh', 'Rohit', 'Sachin', 'Sandeep', 'Sanjay', 'Sanjeev', 'Santosh', 'Satish', 'Saurabh', 'Shailendra',
    'Shankar', 'Sharad', 'Shashank', 'Shiv', 'Shivam', 'Shubham', 'Siddharth', 'Sohan', 'Sourabh', 'Subhash',
    'Sudhir', 'Sujit', 'Sumit', 'Sunil', 'Suraj', 'Surendra', 'Suresh', 'Sushil', 'Tarun', 'Uday',
    'Umesh', 'Upendra', 'Varun', 'Vikas', 'Vikram', 'Vimal', 'Vinay', 'Vinod', 'Vipin', 'Virendra',
    'Vishal', 'Vivek', 'Yash', 'Yogendra', 'Yogesh', 'Imran', 'Irfan', 'Farhan', 'Salman', 'Tariq',
    'Arif', 'Wasim', 'Javed', 'Nadeem', 'Sohail', 'Sameer', 'Faisal', 'Danish', 'Rizwan', 'Zafar'
];

const FIRST_NAMES_FEMALE = [
    'Aarti', 'Aasha', 'Aditi', 'Akanksha', 'Alka', 'Ananya', 'Anchal', 'Anjali', 'Anju', 'Ankita',
    'Annapurna', 'Anshu', 'Anupama', 'Anuradha', 'Aparna', 'Archana', 'Arti', 'Arundhati', 'Asha', 'Babita',
    'Bharti', 'Bhavna', 'Bimla', 'Chanda', 'Chandni', 'Chitra', 'Deepa', 'Deepika', 'Deepti', 'Devika',
    'Diksha', 'Divya', 'Durga', 'Ekta', 'Farida', 'Fatima', 'Ganga', 'Garima', 'Gayatri', 'Geeta',
    'Gita', 'Gudiya', 'Harsha', 'Hema', 'Hemlata', 'Indira', 'Indu', 'Isha', 'Jaya', 'Jayanti',
    'Jyoti', 'Kajal', 'Kalpana', 'Kamla', 'Kamlesh', 'Kanchan', 'Kanta', 'Karishma', 'Kaveri', 'Kavita',
    'Kiran', 'Kirti', 'Komal', 'Krishna', 'Kunti', 'Kusum', 'Lakshmi', 'Lalita', 'Lata', 'Laxmi',
    'Leela', 'Madhu', 'Madhuri', 'Mala', 'Mamta', 'Mandakini', 'Manisha', 'Manju', 'Manjula', 'Maya',
    'Meena', 'Meenakshi', 'Meera', 'Monika', 'Munni', 'Nandini', 'Neelam', 'Neelu', 'Neerja', 'Neetu',
    'Neha', 'Nidhi', 'Nikita', 'Nirmala', 'Nisha', 'Nitu', 'Padma', 'Pallavi', 'Pankaja', 'Parvati',
    'Payal', 'Pinky', 'Pooja', 'Poonam', 'Prabha', 'Pragya', 'Pratibha', 'Preeti', 'Prema', 'Priya',
    'Priyanka', 'Pushpa', 'Rachna', 'Radha', 'Radhika', 'Ragini', 'Rajani', 'Rajeshwari', 'Rajkumari', 'Rajni',
    'Rakhi', 'Rama', 'Ranjana', 'Rashmi', 'Rekha', 'Renu', 'Renuka', 'Richa', 'Ritu', 'Riya',
    'Rohini', 'Roshni', 'Rubi', 'Ruchi', 'Rukhsar', 'Rupa', 'Rupali', 'Sadhna', 'Sangeeta', 'Sanjana',
    'Santosh', 'Sapna', 'Sarita', 'Sarla', 'Saroj', 'Savita', 'Seema', 'Shabnam', 'Shahnaz', 'Shakuntala',
    'Shalini', 'Shanti', 'Sharda', 'Shashi', 'Sheetal', 'Shikha', 'Shilpa', 'Shivani', 'Shobha', 'Shraddha',
    'Shreya', 'Shweta', 'Sita', 'Smita', 'Sneha', 'Sonia', 'Sonu', 'Subhadra', 'Sudha', 'Suman',
    'Sumitra', 'Sunita', 'Supriya', 'Sushila', 'Sushma', 'Swati', 'Tara', 'Tripti', 'Uma', 'Urmila',
    'Usha', 'Vandana', 'Varsha', 'Vasundhara', 'Veena', 'Vibha', 'Vidya', 'Vijaya', 'Vimla', 'Vineeta',
    'Yasmin', 'Zainab', 'Nargis', 'Ruksana', 'Sana'
];

const LAST_NAMES = [
    'Sharma', 'Verma', 'Gupta', 'Patel', 'Singh', 'Yadav', 'Tiwari', 'Mishra', 'Dubey', 'Shukla',
    'Pandey', 'Tripathi', 'Chaturvedi', 'Dwivedi', 'Joshi', 'Kulkarni', 'Deshmukh', 'Saxena', 'Srivastava', 'Agarwal',
    'Bansal', 'Jain', 'Garg', 'Mittal', 'Chauhan', 'Rathore', 'Tomar', 'Bundela', 'Solanki', 'Parmar',
    'Pawar', 'Thakur', 'Rajput', 'Kushwaha', 'Maurya', 'Lodhi', 'Kurmi', 'Ahirwar', 'Choudhary', 'Jat',
    'Sahu', 'Soni', 'Khandelwal', 'Bhatt', 'Nagar', 'Malviya', 'Chouhan', 'Patidar', 'Meena', 'Bhargava',
    'Dangi', 'Baghel', 'Bisht', 'Rawat', 'Rana', 'Khatri', 'Kapoor', 'Malhotra', 'Khanna', 'Bhatia',
    'Khan', 'Ansari', 'Siddiqui', 'Qureshi', 'Pathan', 'Shaikh', 'Mansoori', 'Mirza', 'Beg', 'Ali'
];

const MP_LOCATIONS = [
    { city: 'Bhopal', areas: ['Kolar Road', 'Arera Colony', 'MP Nagar', 'Shahpura', 'Bairagarh', 'Govindpura', 'TT Nagar', 'Habibganj', 'Ayodhya Nagar', 'Jahangirabad', 'Karond', 'Ashoka Garden', 'Awadhpuri', 'Indrapuri', 'Piplani'] },
    { city: 'Sehore', areas: ['Station Road', 'Ganj', 'Chhawni', 'Mandi', 'Bhopal Naka', 'Ashta Road', 'Kothri'] },
    { city: 'Raisen', areas: ['Sagar Road', 'Ward 4', 'Goharganj', 'Obedullaganj', 'Mandideep', 'Sultanpur', 'Bareli'] },
    { city: 'Vidisha', areas: ['Civil Lines', 'Sherpura', 'Ramleela Maidan', 'Durga Nagar', 'Sanchi Road', 'Ganj Basoda'] },
    { city: 'Hoshangabad', areas: ['Meenakshi Chowk', 'Kothi Bazar', 'Malakhedi', 'Itarsi Road', 'Gwaltoli'] },
    { city: 'Betul', areas: ['Ganj', 'Kothi Bazar', 'Sadar', 'Padhar', 'Multai Road'] },
    { city: 'Rajgarh', areas: ['Biaora Road', 'Narsinghgarh', 'Sarangpur', 'Pachore', 'Khilchipur'] },
    { city: 'Dewas', areas: ['AB Road', 'Vikas Nagar', 'Gomti Nagar', 'Moti Bungalow', 'Sonkatch'] },
    { city: 'Ujjain', areas: ['Freeganj', 'Nanakheda', 'Rishi Nagar', 'Dewas Gate', 'Mahananda Nagar'] },
    { city: 'Indore', areas: ['Vijay Nagar', 'Palasia', 'Rajwada', 'Bhawarkua', 'Rau', 'Annapurna'] }
];

const MASTER_TARGET_COUNT = 60000;

async function safeAddColumn(db, table, colDef) {
    try {
        await db.exec(`ALTER TABLE ${table} ADD COLUMN ${colDef};`);
    } catch (e) {
        // Column already exists or table not created yet
    }
}

async function initOpdSimulationSchema(db) {
    // 1. Safe columns on existing tables for strict data separation (is_simulated / simulation_run_id)
    const migrationColumns = [
        ['patients', 'is_simulated INTEGER DEFAULT 0'],
        ['patients', 'simulation_run_id INTEGER'],
        ['opd_visits', 'is_simulated INTEGER DEFAULT 0'],
        ['opd_visits', 'simulation_run_id INTEGER'],
        ['opd_visits', 'is_casualty INTEGER DEFAULT 0'],
        ['opd_visits', 'visit_type TEXT DEFAULT "NEW"'],
        ['opd_tokens', 'is_simulated INTEGER DEFAULT 0'],
        ['opd_tokens', 'simulation_run_id INTEGER'],
        ['opd_patient_services', 'is_simulated INTEGER DEFAULT 0'],
        ['opd_patient_services', 'simulation_run_id INTEGER'],
        ['doctor_test_orders', 'is_simulated INTEGER DEFAULT 0'],
        ['doctor_test_orders', 'simulation_run_id INTEGER'],
        ['doctor_test_order_items', 'is_simulated INTEGER DEFAULT 0'],
        ['doctor_test_order_items', 'simulation_run_id INTEGER'],
        ['investigation_bills', 'is_simulated INTEGER DEFAULT 0'],
        ['investigation_bills', 'simulation_run_id INTEGER'],
        ['investigation_bill_items', 'is_simulated INTEGER DEFAULT 0'],
        ['investigation_bill_items', 'simulation_run_id INTEGER'],
        ['opd_bulk_queue_items', 'inv_enabled INTEGER DEFAULT 1'],
        ['opd_bulk_queue_items', 'inv_tests_json TEXT']
    ];
    for (const [tbl, col] of migrationColumns) {
        await safeAddColumn(db, tbl, col);
    }

    // 2. Create Simulation Engine Tables
    await db.exec(`
        -- Master Synthetic Patient Dataset (50,000 - 100,000 synthetic profiles; NO UHID or OPD Number)
        CREATE TABLE IF NOT EXISTS synthetic_patient_master (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name_title TEXT NOT NULL,
            patient_name TEXT NOT NULL,
            age INTEGER NOT NULL,
            age_unit TEXT DEFAULT 'Years',
            gender TEXT NOT NULL,
            guardian_relation TEXT NOT NULL,
            guardian_name TEXT NOT NULL,
            address TEXT NOT NULL,
            city TEXT NOT NULL,
            state TEXT DEFAULT 'MADHYA PRADESH',
            phone TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_syn_pat_gender_age ON synthetic_patient_master(gender, age);

        -- Database-driven OPD Simulation Global Configuration
        CREATE TABLE IF NOT EXISTS opd_sim_config (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            daily_target INTEGER NOT NULL DEFAULT 2200,
            enable_investigation_sim INTEGER NOT NULL DEFAULT 1,
            casualty_percent REAL NOT NULL DEFAULT 8.0,
            new_patient_percent REAL NOT NULL DEFAULT 65.0,
            revisit_patient_percent REAL NOT NULL DEFAULT 35.0,
            male_percent REAL NOT NULL DEFAULT 54.0,
            female_percent REAL NOT NULL DEFAULT 46.0,
            billing_target_min INTEGER NOT NULL DEFAULT 340,
            billing_target_max INTEGER NOT NULL DEFAULT 370,
            billing_pct_min REAL NOT NULL DEFAULT 15.45,
            billing_pct_max REAL NOT NULL DEFAULT 16.82,
            bill_delay_min_minutes INTEGER NOT NULL DEFAULT 60,
            sample_collect_min_minutes INTEGER NOT NULL DEFAULT 10,
            sample_collect_max_minutes INTEGER NOT NULL DEFAULT 30,
            lab_report_delay_minutes INTEGER NOT NULL DEFAULT 150,
            rad_schedule_delay_minutes INTEGER NOT NULL DEFAULT 15,
            rad_complete_delay_minutes INTEGER NOT NULL DEFAULT 25,
            rad_report_delay_minutes INTEGER NOT NULL DEFAULT 45,
            simulation_speed_multiplier REAL NOT NULL DEFAULT 60.0,
            slot_targets_json TEXT NOT NULL,
            dept_distribution_json TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        -- Department-wise Investigation Simulation Config (linked to existing departments & investigation_master)
        CREATE TABLE IF NOT EXISTS opd_sim_dept_investigations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            department_id INTEGER NOT NULL,
            investigation_id INTEGER NOT NULL,
            enabled INTEGER NOT NULL DEFAULT 1,
            selection_percentage REAL NOT NULL DEFAULT 25.0,
            custom_charge REAL,
            classification TEXT NOT NULL DEFAULT 'Laboratory', -- 'Laboratory' | 'Radiology' | 'Cardiology' | 'Other'
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(department_id) REFERENCES departments(id),
            FOREIGN KEY(investigation_id) REFERENCES investigation_master(id),
            UNIQUE(department_id, investigation_id)
        );
        CREATE INDEX IF NOT EXISTS idx_sim_dept_inv_dept ON opd_sim_dept_investigations(department_id, enabled);

        -- Simulation Runs
        CREATE TABLE IF NOT EXISTS opd_sim_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sim_date TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Pending', -- 'Pending' | 'Running' | 'Paused' | 'Stopped' | 'Completed'
            target_count INTEGER NOT NULL DEFAULT 2200,
            speed_multiplier REAL NOT NULL DEFAULT 60.0,
            enable_investigations INTEGER NOT NULL DEFAULT 1,
            stop_at_cutoff_hour INTEGER NOT NULL DEFAULT 15,
            config_snapshot_json TEXT,
            started_at DATETIME,
            paused_at DATETIME,
            completed_at DATETIME,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_sim_runs_status ON opd_sim_runs(status);

        -- Planned & Generated Synthetic Patients per Simulation Run
        CREATE TABLE IF NOT EXISTS opd_sim_patients (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id INTEGER NOT NULL,
            sno INTEGER NOT NULL,
            master_patient_id INTEGER,
            slot_code TEXT NOT NULL, -- '09_11', '11_13', '13_14', '14_15'
            scheduled_opd_at TEXT NOT NULL,
            dept_id INTEGER NOT NULL,
            dept_name TEXT NOT NULL,
            unit TEXT NOT NULL,
            doctor_id INTEGER,
            visit_type TEXT NOT NULL DEFAULT 'NEW', -- 'NEW' | 'REVISIT'
            is_casualty INTEGER NOT NULL DEFAULT 0,
            name_title TEXT,
            patient_name TEXT NOT NULL,
            age INTEGER NOT NULL,
            age_unit TEXT DEFAULT 'Years',
            gender TEXT NOT NULL,
            guardian_relation TEXT,
            guardian_name TEXT,
            address TEXT,
            city TEXT,
            state TEXT,
            phone TEXT,
            selected_for_billing INTEGER NOT NULL DEFAULT 0,
            investigations_json TEXT, -- array of selected investigation configs
            uhid TEXT,
            opd_number TEXT,
            status TEXT NOT NULL DEFAULT 'Pending', -- 'Pending' | 'Processing' | 'Registered' | 'Failed'
            error_message TEXT,
            registered_at DATETIME,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(run_id) REFERENCES opd_sim_runs(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_sim_patients_run_status ON opd_sim_patients(run_id, status, scheduled_opd_at);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_sim_patients_run_master_day ON opd_sim_patients(run_id, master_patient_id) WHERE master_patient_id IS NOT NULL;

        -- Persistent Independent Workflow Tasks per Simulated Patient
        CREATE TABLE IF NOT EXISTS opd_sim_tasks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id INTEGER NOT NULL,
            sim_patient_id INTEGER NOT NULL,
            task_type TEXT NOT NULL,
            -- 'OPD_REGISTER', 'INVESTIGATION_BILL', 'SAMPLE_COLLECT', 'SAMPLE_RECEIVE', 'LAB_REPORT',
            -- 'RAD_SCHEDULE', 'RAD_COMPLETE', 'RAD_REPORT'
            depends_on_task_id INTEGER,
            due_at TEXT NOT NULL,
            payload_json TEXT,
            status TEXT NOT NULL DEFAULT 'Pending', -- 'Pending' | 'Processing' | 'Completed' | 'Failed' | 'Cancelled'
            retry_count INTEGER NOT NULL DEFAULT 0,
            max_retries INTEGER NOT NULL DEFAULT 3,
            last_error TEXT,
            started_at DATETIME,
            completed_at DATETIME,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(run_id) REFERENCES opd_sim_runs(id) ON DELETE CASCADE,
            FOREIGN KEY(sim_patient_id) REFERENCES opd_sim_patients(id) ON DELETE CASCADE,
            UNIQUE(sim_patient_id, task_type)
        );
        CREATE INDEX IF NOT EXISTS idx_sim_tasks_due ON opd_sim_tasks(run_id, status, due_at);

        -- Isolated Simulated Laboratory Samples (never touches clinical lab queues)
        CREATE TABLE IF NOT EXISTS sim_lab_samples (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id INTEGER NOT NULL,
            sim_patient_id INTEGER NOT NULL,
            sample_barcode TEXT NOT NULL UNIQUE,
            bill_id INTEGER,
            bill_number TEXT NOT NULL,
            order_id INTEGER,
            opd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            patient_name TEXT NOT NULL,
            age INTEGER,
            gender TEXT,
            department_name TEXT,
            test_id INTEGER,
            test_code TEXT NOT NULL,
            test_name TEXT NOT NULL,
            sample_type TEXT,
            status TEXT NOT NULL DEFAULT 'Pending Collection', -- 'Pending Collection' | 'Collected' | 'Received' | 'Processing' | 'Report Generated'
            collected_at TEXT,
            received_at TEXT,
            report_due_at TEXT,
            is_simulated INTEGER NOT NULL DEFAULT 1,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_sim_lab_samples_run ON sim_lab_samples(run_id, status);

        -- Isolated Simulated Laboratory Reports (with explicit SIMULATED watermark)
        CREATE TABLE IF NOT EXISTS sim_lab_reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id INTEGER NOT NULL,
            sim_patient_id INTEGER NOT NULL,
            sample_id INTEGER NOT NULL,
            report_no TEXT NOT NULL UNIQUE,
            bill_number TEXT NOT NULL,
            opd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            patient_name TEXT NOT NULL,
            age INTEGER,
            gender TEXT,
            department_name TEXT,
            test_code TEXT NOT NULL,
            test_name TEXT NOT NULL,
            parameters_json TEXT NOT NULL,
            watermark TEXT NOT NULL DEFAULT 'SIMULATED - NOT FOR CLINICAL USE',
            clinical_validity TEXT NOT NULL DEFAULT 'SYNTHETIC_SIMULATION_ONLY',
            status TEXT NOT NULL DEFAULT 'Generated (Simulated)',
            generated_at TEXT NOT NULL,
            is_simulated INTEGER NOT NULL DEFAULT 1,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_sim_lab_reports_run ON sim_lab_reports(run_id, opd_number);

        -- Isolated Simulated Radiology Procedure Orders
        CREATE TABLE IF NOT EXISTS sim_radiology_orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id INTEGER NOT NULL,
            sim_patient_id INTEGER NOT NULL,
            rad_order_no TEXT NOT NULL UNIQUE,
            bill_id INTEGER,
            bill_number TEXT NOT NULL,
            opd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            patient_name TEXT NOT NULL,
            age INTEGER,
            gender TEXT,
            department_name TEXT,
            test_code TEXT NOT NULL,
            study_name TEXT NOT NULL,
            modality TEXT NOT NULL, -- 'X-Ray' | 'USG' | 'CT Scan' | 'MRI' | 'ECG'
            status TEXT NOT NULL DEFAULT 'Procedure Scheduled', -- 'Procedure Scheduled' | 'Examination Completed' | 'Radiology Report Generated'
            scheduled_at TEXT,
            completed_at TEXT,
            report_generated_at TEXT,
            is_simulated INTEGER NOT NULL DEFAULT 1,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_sim_rad_orders_run ON sim_radiology_orders(run_id, status);

        -- Isolated Simulated Radiology Reports (never contaminates clinical ris_reports)
        CREATE TABLE IF NOT EXISTS sim_radiology_reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id INTEGER NOT NULL,
            sim_patient_id INTEGER NOT NULL,
            rad_order_id INTEGER NOT NULL,
            report_no TEXT NOT NULL UNIQUE,
            bill_number TEXT NOT NULL,
            opd_number TEXT NOT NULL,
            uhid TEXT NOT NULL,
            patient_name TEXT NOT NULL,
            age INTEGER,
            gender TEXT,
            department_name TEXT,
            modality TEXT NOT NULL,
            study_name TEXT NOT NULL,
            findings TEXT NOT NULL,
            impression TEXT NOT NULL,
            watermark TEXT NOT NULL DEFAULT 'SIMULATED - NOT FOR CLINICAL USE',
            clinical_validity TEXT NOT NULL DEFAULT 'SYNTHETIC_SIMULATION_ONLY',
            status TEXT NOT NULL DEFAULT 'Generated (Simulated)',
            generated_at TEXT NOT NULL,
            is_simulated INTEGER NOT NULL DEFAULT 1,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_sim_rad_reports_run ON sim_radiology_reports(run_id, opd_number);

        -- Simulation Audit Log
        CREATE TABLE IF NOT EXISTS opd_sim_audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id INTEGER,
            entity_type TEXT NOT NULL,
            entity_id TEXT,
            action TEXT NOT NULL,
            details TEXT,
            level TEXT DEFAULT 'INFO',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_sim_audit_run ON opd_sim_audit_logs(run_id, id DESC);
    `);

    // 3. Seed default simulation configuration if not present
    await seedDefaultSimulationConfig(db);

    // 4. Seed default department-wise investigation selections from investigation_master
    await seedDepartmentInvestigations(db);

    // 5. Ensure at least 60,000 synthetic patient profiles exist in synthetic_patient_master
    await ensureSyntheticPatientMaster(db, MASTER_TARGET_COUNT);
}

async function seedDefaultSimulationConfig(db) {
    const existing = await db.get('SELECT id FROM opd_sim_config WHERE id = 1');
    if (existing) return;

    const depts = await db.all('SELECT id, name FROM departments ORDER BY id ASC');
    const defaultWeights = {
        'General Medicine': 26,
        'Orthopaedics': 14,
        'General Surgery': 13,
        'Paediatrics': 11,
        'Obstetrics & Gynaecology': 11,
        'ENT': 7,
        'Ophthalmology': 6,
        'Dermatology': 6,
        'Emergency': 6
    };
    const deptDistribution = [];
    for (const d of depts) {
        const lower = (d.name || '').toLowerCase();
        if (['mrd', 'maintenance', 'radiology', 'cardiology', 'neurology'].includes(lower)) continue;
        deptDistribution.push({
            department_id: d.id,
            department_name: d.name === 'Emergency' ? 'Emergency Medicine' : d.name,
            weight_percent: defaultWeights[d.name] || 5,
            is_casualty: lower.includes('emergency')
        });
    }

    const slotTargets = [
        { code: '09_11', label: '09:00 AM - 11:00 AM', startHour: 9, endHour: 11, cumulativeMin: 600, cumulativeMax: 700, defaultCumulative: 650 },
        { code: '11_13', label: '11:00 AM - 01:00 PM', startHour: 11, endHour: 13, cumulativeMin: 1500, cumulativeMax: 1500, defaultCumulative: 1500 },
        { code: '13_14', label: '01:00 PM - 02:00 PM', startHour: 13, endHour: 14, cumulativeMin: 1800, cumulativeMax: 1800, defaultCumulative: 1800 },
        { code: '14_15', label: '02:00 PM - 03:00 PM', startHour: 14, endHour: 15, cumulativeMin: 2200, cumulativeMax: 2200, defaultCumulative: 2200 }
    ];

    await db.run(`
        INSERT INTO opd_sim_config (
            id, daily_target, enable_investigation_sim, casualty_percent,
            new_patient_percent, revisit_patient_percent, male_percent, female_percent,
            billing_target_min, billing_target_max, billing_pct_min, billing_pct_max,
            bill_delay_min_minutes, sample_collect_min_minutes, sample_collect_max_minutes,
            lab_report_delay_minutes, rad_schedule_delay_minutes, rad_complete_delay_minutes, rad_report_delay_minutes,
            simulation_speed_multiplier, slot_targets_json, dept_distribution_json
        ) VALUES (1, 2200, 1, 8.0, 65.0, 35.0, 54.0, 46.0, 340, 370, 15.45, 16.82, 60, 10, 30, 150, 15, 25, 45, 60.0, ?, ?)
    `, [JSON.stringify(slotTargets), JSON.stringify(deptDistribution)]);
}

async function seedDepartmentInvestigations(db) {
    const countRow = await db.get('SELECT COUNT(*) as c FROM opd_sim_dept_investigations');
    if (countRow && countRow.c > 0) return;

    const depts = await db.all('SELECT id, name FROM departments');
    const tests = await db.all("SELECT id, test_code, test_name, category, standard_rate FROM investigation_master WHERE status = 'Active'");
    if (!depts.length || !tests.length) return;

    const findTest = (codesOrPatterns) => {
        const matched = [];
        for (const p of codesOrPatterns) {
            const found = tests.find(t => t.test_code === p || t.test_name.toLowerCase().includes(p.toLowerCase()));
            if (found && !matched.some(m => m.id === found.id)) matched.push(found);
        }
        return matched;
    };

    const deptTestPresets = {
        'general medicine': [
            { codes: ['LAB-CBC'], pct: 35 },
            { codes: ['LAB-LFT'], pct: 20 },
            { codes: ['LAB-KFT'], pct: 20 },
            { codes: ['LAB-FBS', 'LAB-RBS'], pct: 25 },
            { codes: ['CAR-ECG'], pct: 15 },
            { codes: ['LAB-LIPID'], pct: 15 },
            { codes: ['RAD-XR-CHEST'], pct: 12 },
            { codes: ['RAD-USG-ABD'], pct: 10 }
        ],
        'orthopaedics': [
            { codes: ['RAD-XR-KNEE'], pct: 35 },
            { codes: ['RAD-XR-SPINE'], pct: 25 },
            { codes: ['RAD-XR-ARM'], pct: 20 },
            { codes: ['LAB-CALC'], pct: 25 },
            { codes: ['LAB-CBC'], pct: 20 },
            { codes: ['LAB-URIC'], pct: 15 },
            { codes: ['RAD-MRI-KNEE'], pct: 5 }
        ],
        'obstetrics & gynaecology': [
            { codes: ['LAB-CBC'], pct: 40 },
            { codes: ['LAB-THY'], pct: 25 },
            { codes: ['RAD-USG-PELV'], pct: 30 },
            { codes: ['RAD-USG-OBS'], pct: 25 },
            { codes: ['LAB-URINE'], pct: 25 },
            { codes: ['LAB-HB'], pct: 20 }
        ],
        'paediatrics': [
            { codes: ['LAB-CBC'], pct: 40 },
            { codes: ['LAB-ELEC'], pct: 20 },
            { codes: ['LAB-THROAT'], pct: 15 },
            { codes: ['LAB-CALC'], pct: 15 },
            { codes: ['RAD-XR-CHEST'], pct: 10 }
        ],
        'general surgery': [
            { codes: ['LAB-CBC'], pct: 35 },
            { codes: ['LAB-LFT'], pct: 20 },
            { codes: ['LAB-KFT'], pct: 20 },
            { codes: ['RAD-USG-ABD'], pct: 30 },
            { codes: ['RAD-XR-CHEST'], pct: 15 },
            { codes: ['LAB-BG'], pct: 15 }
        ],
        'ent': [
            { codes: ['LAB-CBC'], pct: 25 },
            { codes: ['OTH-AUDIO'], pct: 30 },
            { codes: ['LAB-THROAT'], pct: 20 },
            { codes: ['RAD-CT-BRAIN'], pct: 5 }
        ],
        'ophthalmology': [
            { codes: ['LAB-FBS'], pct: 30 },
            { codes: ['OTH-SLIT'], pct: 35 },
            { codes: ['LAB-CBC'], pct: 15 }
        ],
        'dermatology': [
            { codes: ['LAB-KOH'], pct: 35 },
            { codes: ['LAB-CBC'], pct: 25 },
            { codes: ['LAB-LFT'], pct: 15 }
        ],
        'emergency': [
            { codes: ['LAB-CBC'], pct: 45 },
            { codes: ['LAB-RBS'], pct: 35 },
            { codes: ['CAR-ECG'], pct: 30 },
            { codes: ['RAD-XR-CHEST'], pct: 30 },
            { codes: ['RAD-CT-BRAIN'], pct: 10 },
            { codes: ['LAB-ELEC'], pct: 25 }
        ]
    };

    const stmt = await db.prepare(`
        INSERT OR IGNORE INTO opd_sim_dept_investigations (
            department_id, investigation_id, enabled, selection_percentage, custom_charge, classification
        ) VALUES (?, ?, 1, ?, ?, ?)
    `);

    for (const dept of depts) {
        const lower = (dept.name || '').toLowerCase();
        const preset = deptTestPresets[lower];
        if (!preset) continue;
        for (const item of preset) {
            const found = findTest(item.codes);
            for (const test of found) {
                await stmt.run([
                    dept.id,
                    test.id,
                    item.pct,
                    test.standard_rate,
                    test.category || 'Laboratory'
                ]);
            }
        }
    }
    await stmt.finalize();
}

async function ensureSyntheticPatientMaster(db, targetCount = MASTER_TARGET_COUNT) {
    const row = await db.get('SELECT COUNT(*) as c FROM synthetic_patient_master');
    const existing = row ? row.c : 0;
    if (existing >= targetCount) return existing;

    const toCreate = targetCount - existing;
    console.log(`[OPD-Sim] Seeding ${toCreate} synthetic patient master records (target: ${targetCount})...`);

    const batchSize = 5000;
    let seed = existing + 104729;
    const nextRand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
    };

    for (let offset = 0; offset < toCreate; offset += batchSize) {
        const currentBatch = Math.min(batchSize, toCreate - offset);
        await db.run('BEGIN TRANSACTION');
        try {
            const stmt = await db.prepare(`
                INSERT INTO synthetic_patient_master (
                    name_title, patient_name, age, age_unit, gender,
                    guardian_relation, guardian_name, address, city, state, phone
                ) VALUES (?, ?, ?, 'Years', ?, ?, ?, ?, ?, 'MADHYA PRADESH', ?)
            `);

            for (let i = 0; i < currentBatch; i++) {
                const idx = existing + offset + i;
                const isFemale = (idx % 100) < 47;
                const gender = isFemale ? 'Female' : 'Male';
                const firstList = isFemale ? FIRST_NAMES_FEMALE : FIRST_NAMES_MALE;
                const firstName = firstList[(idx + Math.floor(nextRand() * firstList.length)) % firstList.length];
                const lastName = LAST_NAMES[(idx * 7 + Math.floor(nextRand() * LAST_NAMES.length)) % LAST_NAMES.length];
                const patientName = `${firstName} ${lastName}`.toUpperCase();

                // Realistic age distribution including pediatric (<18), adult (18-59), senior (60-85)
                const ageBucket = idx % 20;
                let age;
                if (ageBucket < 3) {
                    age = 1 + Math.floor(nextRand() * 17); // 15% pediatric (1-17)
                } else if (ageBucket < 16) {
                    age = 18 + Math.floor(nextRand() * 42); // 65% adult (18-59)
                } else {
                    age = 60 + Math.floor(nextRand() * 25); // 20% senior (60-84)
                }

                let nameTitle;
                if (gender === 'Male') {
                    nameTitle = age < 14 ? 'MASTER' : 'MR.';
                } else {
                    nameTitle = age >= 23 && nextRand() < 0.72 ? 'MRS.' : 'MS.';
                }

                // Consistent C/O relationship
                let guardianRelation = 'S/O';
                if (gender === 'Female') {
                    guardianRelation = (nameTitle === 'MRS.') ? 'W/O' : 'D/O';
                }
                const gFirst = FIRST_NAMES_MALE[(idx * 13 + Math.floor(nextRand() * FIRST_NAMES_MALE.length)) % FIRST_NAMES_MALE.length];
                const guardianName = `${gFirst} ${lastName}`.toUpperCase();

                const loc = MP_LOCATIONS[(idx + Math.floor(nextRand() * 3)) % MP_LOCATIONS.length];
                const area = loc.areas[(idx * 3 + Math.floor(nextRand() * loc.areas.length)) % loc.areas.length];
                const houseNo = 1 + ((idx * 17) % 450);
                const address = `H.NO. ${houseNo}, ${area}`;
                const phone = `9000${String(100000 + ((idx * 7919) % 899999)).padStart(6, '0')}`;

                await stmt.run([
                    nameTitle, patientName, age, gender,
                    guardianRelation, guardianName, address, loc.city, phone
                ]);
            }

            await stmt.finalize();
            await db.run('COMMIT');
        } catch (err) {
            await db.run('ROLLBACK').catch(() => {});
            throw err;
        }
    }

    console.log(`[OPD-Sim] Synthetic patient master dataset ready (${targetCount} profiles).`);
    return targetCount;
}

module.exports = {
    MASTER_TARGET_COUNT,
    initOpdSimulationSchema,
    seedDefaultSimulationConfig,
    seedDepartmentInvestigations,
    ensureSyntheticPatientMaster
};
