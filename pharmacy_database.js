/**
 * MGU HOSPITAL HIMS - PHARMACY DATABASE MODULE
 * Database tables, indexes, and initial seeds for Pharmacy Management System.
 */

async function initPharmacyDB(db) {
    if (!db) throw new Error("Database instance required");

    // 1. Medicine Categories
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_categories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            description TEXT,
            status TEXT DEFAULT 'Active',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
    `);

    // 2. Medicine Manufacturers
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_manufacturers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            contact_person TEXT,
            phone TEXT,
            email TEXT,
            address TEXT,
            status TEXT DEFAULT 'Active',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
    `);

    // 3. Medicine Units
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_units (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            short_name TEXT,
            status TEXT DEFAULT 'Active',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
    `);

    // 4. Salt / Generic Master
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_generics (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            generic_name TEXT NOT NULL UNIQUE,
            therapeutic_class TEXT,
            side_effects TEXT,
            precautions TEXT,
            status TEXT DEFAULT 'Active',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
    `);

    // 5. Medicine Master
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_medicines (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            medicine_code TEXT NOT NULL UNIQUE,
            barcode TEXT UNIQUE,
            name TEXT NOT NULL,
            generic_id INTEGER,
            generic_name TEXT,
            composition TEXT,
            category_id INTEGER,
            category_name TEXT,
            manufacturer_id INTEGER,
            manufacturer_name TEXT,
            strength TEXT,
            dosage_form TEXT,
            pack_size INTEGER DEFAULT 10,
            purchase_unit TEXT DEFAULT 'Strip',
            issue_unit TEXT DEFAULT 'Tablet',
            conversion_factor INTEGER DEFAULT 10,
            hsn_code TEXT DEFAULT '3004',
            gst_rate REAL DEFAULT 12.0,
            min_stock INTEGER DEFAULT 30,
            max_stock INTEGER DEFAULT 1000,
            reorder_level INTEGER DEFAULT 60,
            rack_number TEXT,
            storage_instructions TEXT,
            prescription_required INTEGER DEFAULT 1,
            status TEXT DEFAULT 'Active',
            created_by TEXT DEFAULT 'SYSTEM',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (generic_id) REFERENCES pharmacy_generics(id),
            FOREIGN KEY (category_id) REFERENCES pharmacy_categories(id),
            FOREIGN KEY (manufacturer_id) REFERENCES pharmacy_manufacturers(id)
        );
        CREATE INDEX IF NOT EXISTS idx_pharm_med_code ON pharmacy_medicines(medicine_code);
        CREATE INDEX IF NOT EXISTS idx_pharm_med_barcode ON pharmacy_medicines(barcode);
        CREATE INDEX IF NOT EXISTS idx_pharm_med_name ON pharmacy_medicines(name);
    `);

    // 6. Suppliers Master
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_suppliers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            supplier_code TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            contact_person TEXT,
            mobile TEXT,
            email TEXT,
            address TEXT,
            city TEXT,
            state TEXT DEFAULT 'MADHYA PRADESH',
            pincode TEXT,
            gstin TEXT,
            dl_number TEXT,
            opening_balance REAL DEFAULT 0,
            current_balance REAL DEFAULT 0,
            payment_terms TEXT DEFAULT 'Net 30',
            bank_name TEXT,
            account_number TEXT,
            ifsc_code TEXT,
            status TEXT DEFAULT 'Active',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_pharm_sup_code ON pharmacy_suppliers(supplier_code);
    `);

    // 7. Supplier Ledger
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_supplier_ledger (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            supplier_id INTEGER NOT NULL,
            entry_date DATE NOT NULL,
            transaction_type TEXT NOT NULL, -- 'PURCHASE', 'PAYMENT', 'RETURN_CREDIT', 'OPENING_BAL'
            reference_no TEXT,
            reference_id INTEGER,
            description TEXT,
            debit_amount REAL DEFAULT 0,
            credit_amount REAL DEFAULT 0,
            balance REAL DEFAULT 0,
            created_by TEXT DEFAULT 'SYSTEM',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (supplier_id) REFERENCES pharmacy_suppliers(id)
        );
        CREATE INDEX IF NOT EXISTS idx_pharm_sup_ledger ON pharmacy_supplier_ledger(supplier_id, entry_date);
    `);

    // 8. Batch-wise Inventory (FEFO Core)
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_batches (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            medicine_id INTEGER NOT NULL,
            batch_number TEXT NOT NULL,
            mfg_date DATE,
            expiry_date DATE NOT NULL,
            purchase_rate_per_unit REAL NOT NULL DEFAULT 0,
            mrp_per_unit REAL NOT NULL DEFAULT 0,
            sale_rate_per_unit REAL NOT NULL DEFAULT 0,
            current_stock INTEGER NOT NULL DEFAULT 0,
            reserved_stock INTEGER DEFAULT 0,
            location_rack TEXT,
            status TEXT DEFAULT 'Active', -- 'Active', 'Quarantine', 'Expired', 'Blocked'
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (medicine_id) REFERENCES pharmacy_medicines(id),
            UNIQUE(medicine_id, batch_number)
        );
        CREATE INDEX IF NOT EXISTS idx_pharm_batch_med ON pharmacy_batches(medicine_id, expiry_date);
        CREATE INDEX IF NOT EXISTS idx_pharm_batch_exp ON pharmacy_batches(expiry_date);
    `);

    // 9. Inventory Ledger (Signed Stock Audit)
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_inventory_ledger (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            medicine_id INTEGER NOT NULL,
            batch_id INTEGER NOT NULL,
            transaction_type TEXT NOT NULL, -- 'PURCHASE', 'SALE_DISPENSE', 'SALE_RETURN', 'PURCHASE_RETURN', 'STOCK_ADJUSTMENT', 'STOCK_TRANSFER'
            reference_type TEXT, -- 'PURCHASE_INVOICE', 'PHARMACY_SALE', 'SALES_RETURN', 'PURCHASE_RETURN', 'ADJUSTMENT'
            reference_no TEXT,
            reference_id INTEGER,
            qty_change INTEGER NOT NULL, -- signed change (+ve for add, -ve for deduct)
            balance_after INTEGER NOT NULL,
            unit_rate REAL DEFAULT 0,
            notes TEXT,
            created_by TEXT DEFAULT 'SYSTEM',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (medicine_id) REFERENCES pharmacy_medicines(id),
            FOREIGN KEY (batch_id) REFERENCES pharmacy_batches(id)
        );
        CREATE INDEX IF NOT EXISTS idx_pharm_inv_ledger ON pharmacy_inventory_ledger(medicine_id, batch_id);
    `);

    // 10. Purchase Headers
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_purchases (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            purchase_number TEXT NOT NULL UNIQUE,
            purchase_date DATE NOT NULL,
            supplier_id INTEGER NOT NULL,
            supplier_name TEXT,
            supplier_invoice_no TEXT NOT NULL,
            supplier_invoice_date DATE,
            store_location TEXT DEFAULT 'Main Pharmacy',
            payment_terms TEXT,
            payment_status TEXT DEFAULT 'Unpaid', -- 'Paid', 'Partial', 'Unpaid'
            gross_amount REAL DEFAULT 0,
            item_discount REAL DEFAULT 0,
            invoice_discount REAL DEFAULT 0,
            taxable_amount REAL DEFAULT 0,
            cgst_amount REAL DEFAULT 0,
            sgst_amount REAL DEFAULT 0,
            igst_amount REAL DEFAULT 0,
            round_off REAL DEFAULT 0,
            net_amount REAL NOT NULL DEFAULT 0,
            paid_amount REAL DEFAULT 0,
            balance_amount REAL DEFAULT 0,
            payment_mode TEXT DEFAULT 'Credit',
            notes TEXT,
            created_by TEXT DEFAULT 'SYSTEM',
            status TEXT DEFAULT 'Posted',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (supplier_id) REFERENCES pharmacy_suppliers(id)
        );
        CREATE INDEX IF NOT EXISTS idx_pharm_purch_no ON pharmacy_purchases(purchase_number);
    `);

    // 11. Purchase Line Items
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_purchase_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            purchase_id INTEGER NOT NULL,
            medicine_id INTEGER NOT NULL,
            medicine_name TEXT NOT NULL,
            medicine_code TEXT,
            batch_number TEXT NOT NULL,
            mfg_date DATE,
            expiry_date DATE NOT NULL,
            pack_qty INTEGER NOT NULL DEFAULT 0,
            free_qty INTEGER DEFAULT 0,
            pack_conversion INTEGER DEFAULT 1,
            total_unit_qty INTEGER NOT NULL DEFAULT 0,
            purchase_rate_per_pack REAL DEFAULT 0,
            purchase_rate_per_unit REAL NOT NULL DEFAULT 0,
            mrp_per_unit REAL DEFAULT 0,
            sale_rate_per_unit REAL DEFAULT 0,
            discount_percent REAL DEFAULT 0,
            discount_amount REAL DEFAULT 0,
            taxable_amount REAL DEFAULT 0,
            gst_rate REAL DEFAULT 12.0,
            cgst_amount REAL DEFAULT 0,
            sgst_amount REAL DEFAULT 0,
            igst_amount REAL DEFAULT 0,
            line_total REAL NOT NULL DEFAULT 0,
            FOREIGN KEY (purchase_id) REFERENCES pharmacy_purchases(id) ON DELETE CASCADE,
            FOREIGN KEY (medicine_id) REFERENCES pharmacy_medicines(id)
        );
        CREATE INDEX IF NOT EXISTS idx_pharm_purch_item_pid ON pharmacy_purchase_items(purchase_id);
    `);

    // 12. Purchase Returns
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_purchase_returns (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            return_number TEXT NOT NULL UNIQUE,
            purchase_id INTEGER,
            supplier_id INTEGER NOT NULL,
            return_date DATE NOT NULL,
            supplier_credit_note TEXT,
            reason TEXT,
            total_amount REAL DEFAULT 0,
            status TEXT DEFAULT 'Posted',
            created_by TEXT DEFAULT 'SYSTEM',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (supplier_id) REFERENCES pharmacy_suppliers(id)
        );
    `);

    // 13. Purchase Return Items
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_purchase_return_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            return_id INTEGER NOT NULL,
            medicine_id INTEGER NOT NULL,
            batch_id INTEGER NOT NULL,
            batch_number TEXT NOT NULL,
            quantity INTEGER NOT NULL,
            unit_rate REAL NOT NULL,
            tax_amount REAL DEFAULT 0,
            total_amount REAL NOT NULL,
            FOREIGN KEY (return_id) REFERENCES pharmacy_purchase_returns(id) ON DELETE CASCADE
        );
    `);

    // 14. Pharmacy Sales / Invoices
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_sales (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            invoice_number TEXT NOT NULL UNIQUE,
            sale_date DATETIME NOT NULL,
            patient_type TEXT NOT NULL DEFAULT 'COUNTER', -- 'OPD', 'IPD', 'COUNTER', 'EMERGENCY'
            uhid TEXT,
            patient_name TEXT NOT NULL,
            patient_phone TEXT,
            patient_gender TEXT,
            patient_age TEXT,
            opd_number TEXT,
            ipd_number TEXT,
            doctor_id INTEGER,
            doctor_name TEXT,
            department_id INTEGER,
            department_name TEXT,
            ward_bed TEXT,
            prescription_no TEXT,
            gross_amount REAL DEFAULT 0,
            discount_amount REAL DEFAULT 0,
            taxable_amount REAL DEFAULT 0,
            cgst_amount REAL DEFAULT 0,
            sgst_amount REAL DEFAULT 0,
            igst_amount REAL DEFAULT 0,
            round_off REAL DEFAULT 0,
            net_amount REAL NOT NULL DEFAULT 0,
            paid_amount REAL DEFAULT 0,
            balance_amount REAL DEFAULT 0,
            payment_mode TEXT DEFAULT 'Cash',
            payment_status TEXT DEFAULT 'Paid',
            status TEXT DEFAULT 'Completed', -- 'Completed', 'Cancelled', 'Returned'
            cancellation_reason TEXT,
            cancelled_by TEXT,
            cancelled_at DATETIME,
            billed_by TEXT NOT NULL DEFAULT 'PHARMACIST',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_pharm_sale_inv ON pharmacy_sales(invoice_number);
        CREATE INDEX IF NOT EXISTS idx_pharm_sale_uhid ON pharmacy_sales(uhid);
        CREATE INDEX IF NOT EXISTS idx_pharm_sale_date ON pharmacy_sales(sale_date);
    `);

    // 15. Pharmacy Sale Items
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_sale_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sale_id INTEGER NOT NULL,
            medicine_id INTEGER NOT NULL,
            medicine_code TEXT,
            medicine_name TEXT NOT NULL,
            batch_id INTEGER NOT NULL,
            batch_number TEXT NOT NULL,
            expiry_date DATE NOT NULL,
            quantity INTEGER NOT NULL,
            unit TEXT DEFAULT 'Tablet',
            rate REAL NOT NULL,
            mrp REAL DEFAULT 0,
            discount_percent REAL DEFAULT 0,
            discount_amount REAL DEFAULT 0,
            taxable_amount REAL DEFAULT 0,
            gst_rate REAL DEFAULT 12.0,
            cgst_amount REAL DEFAULT 0,
            sgst_amount REAL DEFAULT 0,
            igst_amount REAL DEFAULT 0,
            line_total REAL NOT NULL,
            returned_qty INTEGER DEFAULT 0,
            FOREIGN KEY (sale_id) REFERENCES pharmacy_sales(id) ON DELETE CASCADE,
            FOREIGN KEY (medicine_id) REFERENCES pharmacy_medicines(id),
            FOREIGN KEY (batch_id) REFERENCES pharmacy_batches(id)
        );
        CREATE INDEX IF NOT EXISTS idx_pharm_sale_item_sid ON pharmacy_sale_items(sale_id);
    `);

    // 16. Sales Returns
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_sales_returns (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            return_number TEXT NOT NULL UNIQUE,
            sale_id INTEGER NOT NULL,
            invoice_number TEXT NOT NULL,
            return_date DATETIME NOT NULL,
            patient_name TEXT,
            uhid TEXT,
            refund_amount REAL NOT NULL DEFAULT 0,
            refund_mode TEXT DEFAULT 'Cash',
            reason TEXT,
            stock_action TEXT DEFAULT 'Restock', -- 'Restock', 'Quarantine', 'Discard'
            created_by TEXT DEFAULT 'PHARMACIST',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (sale_id) REFERENCES pharmacy_sales(id)
        );
    `);

    // 17. Sales Return Items
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_sales_return_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            return_id INTEGER NOT NULL,
            sale_item_id INTEGER NOT NULL,
            medicine_id INTEGER NOT NULL,
            batch_id INTEGER NOT NULL,
            batch_number TEXT NOT NULL,
            quantity INTEGER NOT NULL,
            refund_rate REAL NOT NULL,
            tax_refund REAL DEFAULT 0,
            total_refund REAL NOT NULL,
            FOREIGN KEY (return_id) REFERENCES pharmacy_sales_returns(id) ON DELETE CASCADE
        );
    `);

    // 18. Pharmacy Payments & Dues
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_payments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            receipt_number TEXT NOT NULL UNIQUE,
            payment_type TEXT NOT NULL, -- 'PATIENT_SALE', 'PATIENT_DUES', 'SUPPLIER_PAYMENT', 'REFUND'
            reference_type TEXT, -- 'SALE_INVOICE', 'PURCHASE_INVOICE', 'SALES_RETURN'
            reference_no TEXT,
            reference_id INTEGER,
            party_type TEXT NOT NULL, -- 'PATIENT', 'SUPPLIER'
            party_id TEXT, -- uhid or supplier_id
            party_name TEXT,
            amount REAL NOT NULL,
            payment_mode TEXT NOT NULL DEFAULT 'Cash',
            transaction_ref TEXT,
            payment_date DATE NOT NULL,
            notes TEXT,
            received_by TEXT DEFAULT 'PHARMACIST',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_pharm_pay_ref ON pharmacy_payments(reference_no);
        CREATE INDEX IF NOT EXISTS idx_pharm_pay_date ON pharmacy_payments(payment_date);
    `);

    // 19. Stock Adjustments
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_stock_adjustments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            adjustment_number TEXT NOT NULL UNIQUE,
            adjustment_date DATE NOT NULL,
            medicine_id INTEGER NOT NULL,
            batch_id INTEGER NOT NULL,
            adjustment_type TEXT NOT NULL, -- 'ADD', 'DEDUCT', 'WRITE_OFF', 'EXPIRY_DISCARD'
            quantity INTEGER NOT NULL,
            reason TEXT NOT NULL,
            authorized_by TEXT NOT NULL DEFAULT 'ADMIN',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (medicine_id) REFERENCES pharmacy_medicines(id),
            FOREIGN KEY (batch_id) REFERENCES pharmacy_batches(id)
        );
    `);

    // 20. Stock Transfers
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_stock_transfers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            transfer_number TEXT NOT NULL UNIQUE,
            transfer_date DATE NOT NULL,
            from_location TEXT NOT NULL,
            to_location TEXT NOT NULL,
            notes TEXT,
            status TEXT DEFAULT 'Completed',
            created_by TEXT DEFAULT 'PHARMACIST',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS pharmacy_stock_transfer_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            transfer_id INTEGER NOT NULL,
            medicine_id INTEGER NOT NULL,
            batch_id INTEGER NOT NULL,
            quantity INTEGER NOT NULL,
            FOREIGN KEY (transfer_id) REFERENCES pharmacy_stock_transfers(id) ON DELETE CASCADE
        );
    `);

    // 21. Pharmacy Prescriptions & Dispensing Register
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_prescriptions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            prescription_number TEXT NOT NULL UNIQUE,
            patient_type TEXT NOT NULL, -- 'OPD', 'IPD'
            uhid TEXT NOT NULL,
            patient_name TEXT NOT NULL,
            opd_number TEXT,
            ipd_number TEXT,
            doctor_id INTEGER,
            doctor_name TEXT,
            prescription_date DATE NOT NULL,
            status TEXT DEFAULT 'Pending', -- 'Pending', 'Partially Dispensed', 'Dispensed', 'Cancelled'
            notes TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS pharmacy_prescription_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            prescription_id INTEGER NOT NULL,
            medicine_id INTEGER,
            medicine_name TEXT NOT NULL,
            dosage TEXT, -- '1-0-1'
            duration TEXT, -- '5 Days'
            prescribed_qty INTEGER NOT NULL,
            dispensed_qty INTEGER DEFAULT 0,
            status TEXT DEFAULT 'Pending',
            FOREIGN KEY (prescription_id) REFERENCES pharmacy_prescriptions(id) ON DELETE CASCADE
        );
    `);

    // 22. Pharmacy Settings & Configuration
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
    `);

    // 23. Pharmacy Audit Logs
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_audit_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT,
            username TEXT,
            action TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            entity_id TEXT,
            reference_no TEXT,
            details TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX IF NOT EXISTS idx_pharm_audit_action ON pharmacy_audit_logs(action, entity_type);
    `);

    // 24. Concurrency-Safe Pharmacy Sequences
    await db.exec(`
        CREATE TABLE IF NOT EXISTS pharmacy_sequences (
            sequence_key TEXT PRIMARY KEY,
            current_value INTEGER NOT NULL
        );
    `);

    // Seed default settings if not exists
    const defaultSettings = [
        ['pharmacy_name', 'MGU Hospital Central Pharmacy'],
        ['hospital_name', 'MGU HOSPITAL'],
        ['address', 'Campus Road, Medical City, M.P. - 482001'],
        ['phone', '+91 761 2456789'],
        ['dl_number', '20B/21B-MP-2024-99881'],
        ['gstin', '23AAACH1234F1Z5'],
        ['tax_mode', 'EXCLUSIVE'], // or INCLUSIVE
        ['default_gst_rate', '12'],
        ['fefo_enabled', '1'],
        ['low_stock_threshold', '50'],
        ['near_expiry_days', '90'],
        ['invoice_prefix', 'PH-INV-'],
        ['invoice_next_number', '1001'],
        ['purchase_prefix', 'PUR-'],
        ['purchase_next_number', '101'],
        ['return_prefix', 'SR-'],
        ['return_next_number', '101'],
        ['receipt_prefix', 'MGU-PH-RCP-'],
        ['receipt_next_number', '1001'],
        ['pr_prefix', 'PR-'],
        ['pr_next_number', '101'],
        ['adj_prefix', 'ADJ-'],
        ['adj_next_number', '101'],
        ['rx_prefix', 'RX-'],
        ['rx_next_number', '101'],
        ['allow_negative_stock', '0'],
        ['auto_ipd_charge_post', '1']
    ];

    for (const [k, v] of defaultSettings) {
        await db.run('INSERT OR IGNORE INTO pharmacy_settings (key, value) VALUES (?, ?)', [k, v]);
    }

    // Seed Categories
    const categories = [
        ['Tablet', 'Oral solid dosage forms'],
        ['Capsule', 'Gelatin encased medication'],
        ['Syrup / Suspension', 'Oral liquid dosage form'],
        ['Injection', 'Parenteral liquid / lyophilized powder'],
        ['IV Fluids', 'Intravenous infusion solutions'],
        ['Ointment / Gel', 'Topical dermatological preparations'],
        ['Eye / Ear Drops', 'Sterile ophthalmic / otic solutions'],
        ['Inhaler / Respules', 'Respiratory dosage forms'],
        ['Surgical / Consumables', 'Bandages, cannulas, disposable syringes']
    ];
    for (const [cat, desc] of categories) {
        await db.run('INSERT OR IGNORE INTO pharmacy_categories (name, description) VALUES (?, ?)', [cat, desc]);
    }

    // Seed Manufacturers
    const manufacturers = [
        ['Cipla Ltd.', 'A. K. Sharma', '9827011223', 'sales@cipla.com', 'Mumbai, India'],
        ['Sun Pharma Industries', 'Vikram Patel', '9893044556', 'orders@sunpharma.com', 'Vadodara, Gujarat'],
        ['Dr. Reddy\'s Laboratories', 'S. Narayanan', '9755033441', 'supply@drreddys.com', 'Hyderabad, India'],
        ['Mankind Pharma Ltd.', 'Rajesh Verma', '9425088991', 'support@mankind.com', 'New Delhi, India'],
        ['Abbott Healthcare', 'Pooja Nair', '9826077889', 'care@abbott.in', 'Mumbai, India'],
        ['Lupin Pharmaceuticals', 'Manish Dave', '9893122334', 'info@lupin.com', 'Mumbai, India'],
        ['Alkem Laboratories', 'Rohan Sethi', '9406011228', 'dist@alkem.com', 'Mumbai, India'],
        ['Torrent Pharmaceuticals', 'Hitesh Modi', '9826044332', 'sales@torrentpharma.com', 'Ahmedabad, Gujarat']
    ];
    for (const [name, cp, ph, em, addr] of manufacturers) {
        await db.run('INSERT OR IGNORE INTO pharmacy_manufacturers (name, contact_person, phone, email, address) VALUES (?, ?, ?, ?, ?)', [name, cp, ph, em, addr]);
    }

    // Seed Units
    const units = [
        ['Tablet', 'Tab'], ['Capsule', 'Cap'], ['Strip', 'Str'],
        ['Bottle', 'Btl'], ['Vial', 'Vial'], ['Ampoule', 'Amp'],
        ['Tube', 'Tube'], ['Box', 'Box'], ['Piece', 'Pcs'], ['Kit', 'Kit']
    ];
    for (const [name, sn] of units) {
        await db.run('INSERT OR IGNORE INTO pharmacy_units (name, short_name) VALUES (?, ?)', [name, sn]);
    }

    // Seed Generics
    const generics = [
        ['Paracetamol', 'Analgesic & Antipyretic', 'Rare nausea', 'Avoid in severe hepatic impairment'],
        ['Amoxicillin + Clavulanic Acid', 'Broad-Spectrum Antibiotic', 'Diarrhea, loose stools', 'Penicillin allergy check'],
        ['Pantoprazole', 'Proton Pump Inhibitor (PPI)', 'Headache, flatulence', 'Take before food'],
        ['Azithromycin', 'Macrolide Antibiotic', 'Abdominal cramps', 'Monitor QT prolongation'],
        ['Ceftriaxone', 'Cephalosporin Antibiotic', 'Injection site pain', 'Test dose recommended'],
        ['Metformin Hydrochloride', 'Biguanide Anti-Diabetic', 'GI upset, metallic taste', 'Take with meals'],
        ['Ondansetron', '5-HT3 Antiemetic', 'Constipation, headache', 'Common antiemetic'],
        ['Diclofenac Sodium', 'NSAID Analgesic', 'Gastric irritation', 'Avoid in active peptic ulcer'],
        ['Normal Saline 0.9%', 'Electrolyte Solution', 'Fluid overload if rapid', 'Sterile IV infusion'],
        ['Ringer Lactate', 'Balanced IV Infusion', 'Hyperkalemia risk in renal failure', 'Hypovolemia / Resuscitation'],
        ['Cetirizine Hydrochloride', 'Second-Generation Antihistamine', 'Mild drowsiness', 'Take at bedtime'],
        ['Atorvastatin', 'HMG-CoA Reductase Inhibitor', 'Myalgia', 'Monitor liver enzymes'],
        ['Amlodipine', 'Calcium Channel Blocker', 'Peripheral edema', 'Antihypertensive'],
        ['Insulin Regular Human', 'Pancreatic Hormone', 'Hypoglycemia', 'Rotate injection sites']
    ];
    for (const [gn, tc, se, pr] of generics) {
        await db.run('INSERT OR IGNORE INTO pharmacy_generics (generic_name, therapeutic_class, side_effects, precautions) VALUES (?, ?, ?, ?)', [gn, tc, se, pr]);
    }

    // Seed Suppliers
    const suppliers = [
        ['SUP001', 'Apex Medico Distributors', 'Suresh Jain', '9827012345', 'apex@medico.com', '14, Phadnis Complex', 'Jabalpur', 'MADHYA PRADESH', '482002', '23AABCA1122B1Z4', 'MP-JB-2023-1102', 15000, 15000, 'Net 30', 'HDFC Bank', '50200012345678', 'HDFC0000123'],
        ['SUP002', 'Central Surgical & Pharma Hub', 'Mahesh Agarwal', '9893054321', 'hub@surgical.com', 'Shop 8, Gol Bazar', 'Jabalpur', 'MADHYA PRADESH', '482001', '23AACCS9988C1Z8', 'MP-JB-2022-9842', 28000, 28000, 'Net 15', 'State Bank of India', '3001234567890', 'SBIN0001234'],
        ['SUP003', 'LifeLine Drug Agency', 'Ramesh Gupta', '9425067890', 'lifeline@drugs.com', '45, Napier Town', 'Jabalpur', 'MADHYA PRADESH', '482001', '23AADCL5566D1Z1', 'MP-JB-2024-5412', 0, 0, 'Net 30', 'ICICI Bank', '001205001234', 'ICIC0000012']
    ];
    for (const [code, name, cp, mob, em, addr, city, st, pin, gst, dl, opb, cb, pt, bn, acc, ifsc] of suppliers) {
        await db.run(`
            INSERT OR IGNORE INTO pharmacy_suppliers 
            (supplier_code, name, contact_person, mobile, email, address, city, state, pincode, gstin, dl_number, opening_balance, current_balance, payment_terms, bank_name, account_number, ifsc_code)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [code, name, cp, mob, em, addr, city, st, pin, gst, dl, opb, cb, pt, bn, acc, ifsc]);
    }

    // Seed Standard Medicines
    const medicines = [
        ['MED0001', '8901001001', 'Augmentin 625 Duo', 'Amoxicillin + Clavulanic Acid', 'Tablet', 'Cipla Ltd.', '625 mg', 'Tablet', 10, 'Strip', 'Tablet', 10, '3004', 12.0, 50, 500, 100, 'Rack-A1', 'Store in cool dry place', 1],
        ['MED0002', '8901001002', 'Dolo 650', 'Paracetamol', 'Tablet', 'Sun Pharma Industries', '650 mg', 'Tablet', 15, 'Strip', 'Tablet', 15, '3004', 12.0, 100, 1500, 200, 'Rack-A2', 'Store below 25°C', 0],
        ['MED0003', '8901001003', 'Pan 40', 'Pantoprazole', 'Tablet', 'Alkem Laboratories', '40 mg', 'Tablet', 15, 'Strip', 'Tablet', 15, '3004', 12.0, 60, 800, 120, 'Rack-A3', 'Protect from moisture', 0],
        ['MED0004', '8901001004', 'Azithral 500', 'Azithromycin', 'Tablet', 'Alembic / Sun Pharma', '500 mg', 'Tablet', 5, 'Strip', 'Tablet', 5, '3004', 12.0, 30, 400, 60, 'Rack-B1', 'Store in cool place', 1],
        ['MED0005', '8901001005', 'Monocef 1g Inj', 'Ceftriaxone', 'Injection', 'Aristo / Cipla Ltd.', '1000 mg', 'Vial', 1, 'Vial', 'Vial', 1, '3004', 12.0, 40, 600, 80, 'Rack-INJ1', 'Reconstitute before use', 1],
        ['MED0006', '8901001006', 'Glycomet 500 SR', 'Metformin Hydrochloride', 'Tablet', 'Dr. Reddy\'s Laboratories', '500 mg', 'Tablet', 20, 'Strip', 'Tablet', 20, '3004', 12.0, 50, 800, 100, 'Rack-B2', 'Store below 30°C', 1],
        ['MED0007', '8901001007', 'Emset 4mg Inj', 'Ondansetron', 'Injection', 'Cipla Ltd.', '4 mg / 2ml', 'Ampoule', 1, 'Ampoule', 'Ampoule', 1, '3004', 12.0, 50, 400, 100, 'Rack-INJ2', 'Do not freeze', 1],
        ['MED0008', '8901001008', 'Dynapar AQ Inj', 'Diclofenac Sodium', 'Injection', 'Troikaa / Alkem', '75 mg / 1ml', 'Ampoule', 1, 'Ampoule', 'Ampoule', 1, '3004', 12.0, 40, 500, 80, 'Rack-INJ3', 'Protect from light', 1],
        ['MED0009', '8901001009', 'Normal Saline 500ml', 'Normal Saline 0.9%', 'IV Fluids', 'Albert David / Abbott', '0.9% w/v', 'Bottle', 1, 'Bottle', 'Bottle', 1, '3004', 12.0, 100, 1000, 150, 'Rack-IV1', 'Single dose container', 1],
        ['MED0010', '8901001010', 'Ringer Lactate 500ml', 'Ringer Lactate', 'IV Fluids', 'Baxter / Abbott', '500 ml', 'Bottle', 1, 'Bottle', 'Bottle', 1, '3004', 12.0, 80, 800, 120, 'Rack-IV2', 'Single dose container', 1],
        ['MED0011', '8901001011', 'Cetzine 10', 'Cetirizine Hydrochloride', 'Tablet', 'Dr. Reddy\'s Laboratories', '10 mg', 'Tablet', 10, 'Strip', 'Tablet', 10, '3004', 12.0, 40, 600, 80, 'Rack-C1', 'Store in dry place', 0],
        ['MED0012', '8901001012', 'Atorva 10', 'Atorvastatin', 'Tablet', 'Zydus / Sun Pharma', '10 mg', 'Tablet', 15, 'Strip', 'Tablet', 15, '3004', 12.0, 30, 400, 60, 'Rack-C2', 'Store below 25°C', 1],
        ['MED0013', '8901001013', 'Amlong 5', 'Amlodipine', 'Tablet', 'Micro Labs / Cipla', '5 mg', 'Tablet', 15, 'Strip', 'Tablet', 15, '3004', 12.0, 30, 400, 60, 'Rack-C3', 'Store below 25°C', 1],
        ['MED0014', '8901001014', 'Human Actrapid 100IU', 'Insulin Regular Human', 'Injection', 'Novo Nordisk / Abbott', '100 IU/ml', 'Vial', 1, 'Vial', 'Vial', 1, '3004', 5.0, 20, 200, 40, 'Fridge-F1', 'Store between 2°C to 8°C', 1],
        ['MED0015', '8901001015', 'Tramadol 50mg Injection', 'Tramadol', 'Injection', 'Cipla Ltd.', '50 mg / 1ml', 'Ampoule', 1, 'Ampoule', 'Ampoule', 1, '3004', 12.0, 20, 300, 50, 'Rack-INJ4', 'Store below 25°C', 1],
        ['MED0016', '8901001016', 'Paracetamol 650 mg', 'Paracetamol', 'Tablet', 'Apex Laboratories', '650 mg', 'Tablet', 10, 'Strip', 'Tablet', 10, '3004', 12.0, 100, 1200, 200, 'Rack-A4', 'Store in cool dry place', 0],
        ['MED0017', '8901001017', 'Paracetamol 500mg', 'Paracetamol', 'Tablet', 'Cipla Ltd.', '500 mg', 'Tablet', 10, 'Strip', 'Tablet', 10, '3004', 12.0, 100, 1000, 200, 'Rack-A5', 'Store in cool dry place', 0]
    ];

    for (const [code, bar, name, gen, cat, mfg, str, dose, psize, pu, iu, conv, hsn, gst, min, max, reorder, rack, stor, rx] of medicines) {
        await db.run(`
            INSERT OR IGNORE INTO pharmacy_medicines
            (medicine_code, barcode, name, generic_name, category_name, manufacturer_name, strength, dosage_form, pack_size, purchase_unit, issue_unit, conversion_factor, hsn_code, gst_rate, min_stock, max_stock, reorder_level, rack_number, storage_instructions, prescription_required, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active')
        `, [code, bar, name, gen, cat, mfg, str, dose, psize, pu, iu, conv, hsn, gst, min, max, reorder, rack, stor, rx]);
    }

    // Ensure batches for standard medicines exist
    const extraBatches = [
        { code: 'MED0015', batch: 'TRA-101', exp: '2028-12-31', pr: 15.00, mrp: 28.00, sale: 25.00, stock: 150 },
        { code: 'MED0016', batch: 'PCM-650', exp: '2028-12-31', pr: 1.20, mrp: 2.20, sale: 2.00, stock: 300 },
        { code: 'MED0017', batch: 'PCM-500', exp: '2028-12-31', pr: 1.00, mrp: 1.80, sale: 1.60, stock: 250 }
    ];
    for (const eb of extraBatches) {
        const mRow = await db.get('SELECT id FROM pharmacy_medicines WHERE medicine_code = ?', [eb.code]);
        if (mRow) {
            const bRow = await db.get('SELECT id FROM pharmacy_batches WHERE medicine_id = ? AND batch_number = ?', [mRow.id, eb.batch]);
            if (!bRow) {
                await db.run(`
                    INSERT INTO pharmacy_batches
                    (medicine_id, batch_number, mfg_date, expiry_date, purchase_rate_per_unit, mrp_per_unit, sale_rate_per_unit, current_stock, status)
                    VALUES (?, ?, '2024-05-01', ?, ?, ?, ?, ?, 'Active')
                `, [mRow.id, eb.batch, eb.exp, eb.pr, eb.mrp, eb.sale, eb.stock]);
            }
        }
    }

    // Seed Batches and Stock if none exist
    const batchCountRes = await db.get('SELECT COUNT(*) as count FROM pharmacy_batches');
    if (batchCountRes.count === 0) {
        const meds = await db.all('SELECT id, name, medicine_code, conversion_factor FROM pharmacy_medicines');
        
        // Setup initial batches for each seeded medicine
        const sampleBatches = [
            // id, batch_no, mfg, exp, pr_unit, mrp_unit, sale_unit, stock
            { medIdx: 0, batch: 'AUG-26A', exp: '2027-08-31', pr: 14.50, mrp: 21.00, sale: 19.50, stock: 350 },
            { medIdx: 0, batch: 'AUG-25B', exp: '2026-11-30', pr: 14.00, mrp: 20.50, sale: 19.00, stock: 120 }, // Near expiry
            { medIdx: 1, batch: 'DOL-901', exp: '2028-04-30', pr: 1.20, mrp: 2.10, sale: 2.00, stock: 1200 },
            { medIdx: 1, batch: 'DOL-882', exp: '2026-12-15', pr: 1.10, mrp: 2.00, sale: 1.90, stock: 250 }, // Near expiry
            { medIdx: 2, batch: 'PAN-441', exp: '2027-10-31', pr: 6.80, mrp: 11.50, sale: 10.50, stock: 450 },
            { medIdx: 3, batch: 'AZI-102', exp: '2027-06-30', pr: 18.00, mrp: 27.50, sale: 25.00, stock: 180 },
            { medIdx: 4, batch: 'MON-771', exp: '2027-09-30', pr: 42.00, mrp: 68.00, sale: 62.00, stock: 320 },
            { medIdx: 4, batch: 'MON-650', exp: '2026-11-20', pr: 40.00, mrp: 65.00, sale: 60.00, stock: 80 }, // Near expiry
            { medIdx: 5, batch: 'GLY-331', exp: '2028-01-31', pr: 1.80, mrp: 3.20, sale: 3.00, stock: 600 },
            { medIdx: 6, batch: 'EMS-092', exp: '2027-05-31', pr: 9.50, mrp: 16.00, sale: 14.50, stock: 240 },
            { medIdx: 7, batch: 'DYN-551', exp: '2027-07-31', pr: 12.00, mrp: 22.00, sale: 20.00, stock: 300 },
            { medIdx: 8, batch: 'NS-8841', exp: '2028-06-30', pr: 22.00, mrp: 45.00, sale: 40.00, stock: 500 },
            { medIdx: 9, batch: 'RL-9921', exp: '2028-05-31', pr: 25.00, mrp: 50.00, sale: 45.00, stock: 450 },
            { medIdx: 10, batch: 'CET-211', exp: '2027-11-30', pr: 1.40, mrp: 2.50, sale: 2.30, stock: 400 },
            { medIdx: 11, batch: 'ATO-701', exp: '2027-12-31', pr: 4.50, mrp: 8.50, sale: 7.80, stock: 250 },
            { medIdx: 12, batch: 'AML-112', exp: '2027-08-31', pr: 1.60, mrp: 3.00, sale: 2.70, saleRate: 2.70, stock: 280 },
            { medIdx: 13, batch: 'INS-004', exp: '2027-03-31', pr: 110.00, mrp: 180.00, sale: 165.00, stock: 45 }
        ];

        for (const item of sampleBatches) {
            const med = meds[item.medIdx];
            if (med) {
                const res = await db.run(`
                    INSERT OR IGNORE INTO pharmacy_batches
                    (medicine_id, batch_number, mfg_date, expiry_date, purchase_rate_per_unit, mrp_per_unit, sale_rate_per_unit, current_stock, status)
                    VALUES (?, ?, '2024-05-01', ?, ?, ?, ?, ?, 'Active')
                `, [med.id, item.batch, item.exp, item.pr, item.mrp, item.sale, item.stock]);

                if (res.lastID) {
                    await db.run(`
                        INSERT INTO pharmacy_inventory_ledger
                        (medicine_id, batch_id, transaction_type, reference_type, reference_no, qty_change, balance_after, unit_rate, notes)
                        VALUES (?, ?, 'STOCK_ADJUSTMENT', 'OPENING_STOCK', 'INIT-STOCK', ?, ?, ?, 'Initial system seed stock')
                    `, [med.id, res.lastID, item.stock, item.stock, item.pr]);
                }
            }
        }
    }

    console.log("✅ Pharmacy Management System database initialized successfully.");
}

module.exports = { initPharmacyDB };
