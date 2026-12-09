/**
 * Final Bill, Advances, Tax/Tariff Configuration, Refunds, Cancellations & Audit Schema
 * Uses strictly additive, non-destructive SQLite migrations so existing HIMS data is never touched.
 */

let schemaInitializedPromise = null;

async function ensureFinalBillSchema(db, force = false) {
    if (!db) throw new Error('Database instance is required for ensureFinalBillSchema');
    if (schemaInitializedPromise && !force) {
        return schemaInitializedPromise;
    }

    schemaInitializedPromise = (async () => {
        const safeAddColumn = async (table, colDef) => {
            const colName = colDef.trim().split(/\s+/)[0];
            try {
                const cols = await db.all(`PRAGMA table_info(${table})`);
                const exists = Array.isArray(cols) && cols.some(c => String(c.name).toLowerCase() === colName.toLowerCase());
                if (!exists) {
                    await db.run(`ALTER TABLE ${table} ADD COLUMN ${colDef}`);
                }
            } catch (e) {
                if (!String(e.message || '').toLowerCase().includes('duplicate column')) {
                    console.warn(`Safe migration skipped (${table}.${colName}):`, e.message);
                }
            }
        };

        // 1. Formalize & ensure core dormant Final Bill tables exist
        await db.run(`
            CREATE TABLE IF NOT EXISTS billing_final_bills (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                bill_no TEXT NOT NULL UNIQUE,
                bill_date DATE NOT NULL,
                bill_time TIME NOT NULL,
                uhid TEXT NOT NULL,
                ipd_number TEXT,
                opd_number TEXT,
                patient_name TEXT NOT NULL,
                gender TEXT,
                age INTEGER,
                mobile_no TEXT,
                admission_date DATETIME,
                discharge_date DATETIME,
                doctor_id INTEGER,
                doctor_name TEXT,
                department_name TEXT,
                ward_bed TEXT,
                registration_charges REAL NOT NULL DEFAULT 0.0,
                consultation_charges REAL NOT NULL DEFAULT 0.0,
                procedure_charges REAL NOT NULL DEFAULT 0.0,
                investigation_charges REAL NOT NULL DEFAULT 0.0,
                medicine_charges REAL NOT NULL DEFAULT 0.0,
                room_charges REAL NOT NULL DEFAULT 0.0,
                nursing_charges REAL NOT NULL DEFAULT 0.0,
                operation_charges REAL NOT NULL DEFAULT 0.0,
                miscellaneous_charges REAL NOT NULL DEFAULT 0.0,
                gross_amount REAL NOT NULL DEFAULT 0.0,
                discount_amount REAL NOT NULL DEFAULT 0.0,
                discount_reason TEXT,
                tax_amount REAL NOT NULL DEFAULT 0.0,
                net_payable REAL NOT NULL DEFAULT 0.0,
                advance_adjusted REAL NOT NULL DEFAULT 0.0,
                paid_amount REAL NOT NULL DEFAULT 0.0,
                refund_amount REAL NOT NULL DEFAULT 0.0,
                balance_amount REAL NOT NULL DEFAULT 0.0,
                payment_mode TEXT NOT NULL DEFAULT 'Cash',
                payment_breakdown TEXT,
                transaction_ref_no TEXT,
                insurance_company TEXT,
                tpa_claim_no TEXT,
                status TEXT NOT NULL DEFAULT 'Draft',
                cancellation_reason TEXT,
                cancelled_by TEXT,
                cancelled_at DATETIME,
                created_by TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (uhid) REFERENCES patients(uhid)
            )
        `);

        // Additive columns on billing_final_bills
        const finalBillCols = [
            "patient_from TEXT DEFAULT 'OPD'",
            "encounter_type TEXT DEFAULT 'OPD'",
            "guardian_name TEXT",
            "address TEXT",
            "unit_name TEXT",
            "patient_category TEXT",
            "registration_date TEXT",
            "radiology_charges REAL NOT NULL DEFAULT 0.0",
            "discount_type TEXT DEFAULT 'AMOUNT'",
            "discount_percent REAL NOT NULL DEFAULT 0.0",
            "discount_approved_by TEXT",
            "discount_approved_at DATETIME",
            "taxable_amount REAL NOT NULL DEFAULT 0.0",
            "cgst_amount REAL NOT NULL DEFAULT 0.0",
            "sgst_amount REAL NOT NULL DEFAULT 0.0",
            "igst_amount REAL NOT NULL DEFAULT 0.0",
            "total_advance REAL NOT NULL DEFAULT 0.0",
            "previously_adjusted_advance REAL NOT NULL DEFAULT 0.0",
            "previous_payments REAL NOT NULL DEFAULT 0.0",
            "settled_by TEXT",
            "finalized_at DATETIME",
            "is_simulation INTEGER NOT NULL DEFAULT 0",
            "data_source TEXT NOT NULL DEFAULT 'REAL'",
            "remarks TEXT"
        ];
        for (const colDef of finalBillCols) {
            await safeAddColumn('billing_final_bills', colDef);
        }

        // 2. Final Bill Line Items
        await db.run(`
            CREATE TABLE IF NOT EXISTS billing_final_bill_details (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                bill_id INTEGER NOT NULL,
                charge_category TEXT NOT NULL,
                item_code TEXT,
                item_name TEXT NOT NULL,
                service_date DATE,
                rate REAL NOT NULL,
                quantity REAL NOT NULL DEFAULT 1,
                total_amount REAL NOT NULL,
                FOREIGN KEY (bill_id) REFERENCES billing_final_bills(id) ON DELETE CASCADE
            )
        `);

        const detailCols = [
            "department_name TEXT",
            "gross_amount REAL NOT NULL DEFAULT 0.0",
            "discount_type TEXT DEFAULT 'AMOUNT'",
            "discount_percent REAL NOT NULL DEFAULT 0.0",
            "discount_amount REAL NOT NULL DEFAULT 0.0",
            "taxable_amount REAL NOT NULL DEFAULT 0.0",
            "tax_rate REAL NOT NULL DEFAULT 0.0",
            "tax_amount REAL NOT NULL DEFAULT 0.0",
            "net_amount REAL NOT NULL DEFAULT 0.0",
            "previous_paid REAL NOT NULL DEFAULT 0.0",
            "source_module TEXT",
            "source_table TEXT",
            "source_record_id TEXT",
            "billing_status TEXT DEFAULT 'Pending'",
            "is_cancelled INTEGER NOT NULL DEFAULT 0",
            "is_manual INTEGER NOT NULL DEFAULT 0",
            "cancelled_reason TEXT",
            "cancelled_by TEXT",
            "cancelled_at DATETIME"
        ];
        for (const colDef of detailCols) {
            await safeAddColumn('billing_final_bill_details', colDef);
        }

        // Database-level duplicate source prevention across active (non-cancelled) Final Bill items
        await db.run(`
            CREATE UNIQUE INDEX IF NOT EXISTS idx_fb_details_unique_active_source
            ON billing_final_bill_details(source_table, source_record_id)
            WHERE source_table IS NOT NULL AND TRIM(source_table) != ''
              AND source_record_id IS NOT NULL AND TRIM(source_record_id) != ''
              AND is_cancelled = 0
        `);
        await db.run(`CREATE INDEX IF NOT EXISTS idx_fb_details_bill_id ON billing_final_bill_details(bill_id)`);

        // 3. Advances table (reuse + migrate cleanly)
        await db.run(`
            CREATE TABLE IF NOT EXISTS billing_patient_advances (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                advance_no TEXT NOT NULL UNIQUE,
                uhid TEXT NOT NULL,
                ipd_number TEXT,
                patient_name TEXT NOT NULL,
                advance_date DATE NOT NULL,
                amount REAL NOT NULL,
                adjusted_amount REAL NOT NULL DEFAULT 0.0,
                balance_amount REAL NOT NULL,
                payment_mode TEXT NOT NULL DEFAULT 'Cash',
                reference_no TEXT,
                status TEXT NOT NULL DEFAULT 'Active',
                created_by TEXT NOT NULL,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);
        await safeAddColumn('billing_patient_advances', "opd_number TEXT");
        await safeAddColumn('billing_patient_advances', "refunded_amount REAL NOT NULL DEFAULT 0.0");
        await safeAddColumn('billing_patient_advances', "remarks TEXT");
        await safeAddColumn('billing_patient_advances', "is_simulation INTEGER NOT NULL DEFAULT 0");
        await safeAddColumn('billing_patient_advances', "data_source TEXT NOT NULL DEFAULT 'REAL'");

        // 4. Payment Modes (seed requested modes safely)
        await db.run(`
            CREATE TABLE IF NOT EXISTS billing_payment_modes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                mode_code TEXT NOT NULL UNIQUE,
                mode_name TEXT NOT NULL,
                is_active INTEGER NOT NULL DEFAULT 1
            )
        `);
        const requiredModes = [
            ['CASH', 'Cash'],
            ['UPI', 'UPI / QR Code'],
            ['CARD', 'Debit / Credit Card'],
            ['DEBIT_CARD', 'Debit Card'],
            ['CREDIT_CARD', 'Credit Card'],
            ['BANK_TRANSFER', 'Bank Transfer (NEFT / RTGS / IMPS)'],
            ['CHEQUE', 'Cheque / DD'],
            ['INSURANCE', 'TPA / Health Insurance'],
            ['MIXED', 'Split / Mixed Payment']
        ];
        for (const [code, name] of requiredModes) {
            await db.run(
                `INSERT OR IGNORE INTO billing_payment_modes (mode_code, mode_name, is_active) VALUES (?, ?, 1)`,
                [code, name]
            );
        }

        // 5. Final Bill Payments (granular multi-payment + partial settlement ledger)
        await db.run(`
            CREATE TABLE IF NOT EXISTS billing_final_bill_payments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                txn_no TEXT NOT NULL UNIQUE,
                bill_id INTEGER NOT NULL,
                bill_no TEXT NOT NULL,
                uhid TEXT NOT NULL,
                payment_date DATE NOT NULL,
                payment_time TIME NOT NULL,
                amount REAL NOT NULL,
                payment_mode TEXT NOT NULL,
                transaction_ref_no TEXT,
                received_by TEXT NOT NULL,
                remarks TEXT,
                idempotency_key TEXT UNIQUE,
                is_reversed INTEGER NOT NULL DEFAULT 0,
                reversed_by TEXT,
                reversed_at DATETIME,
                is_simulation INTEGER NOT NULL DEFAULT 0,
                data_source TEXT NOT NULL DEFAULT 'REAL',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (bill_id) REFERENCES billing_final_bills(id) ON DELETE CASCADE,
                FOREIGN KEY (uhid) REFERENCES patients(uhid)
            )
        `);

        // 6. Advance Adjustments against Final Bills
        await db.run(`
            CREATE TABLE IF NOT EXISTS billing_final_bill_advance_adjustments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                bill_id INTEGER NOT NULL,
                bill_no TEXT NOT NULL,
                advance_id INTEGER NOT NULL,
                advance_no TEXT NOT NULL,
                uhid TEXT NOT NULL,
                adjusted_amount REAL NOT NULL,
                is_reversed INTEGER NOT NULL DEFAULT 0,
                reversed_by TEXT,
                reversed_at DATETIME,
                adjusted_by TEXT NOT NULL,
                is_simulation INTEGER NOT NULL DEFAULT 0,
                data_source TEXT NOT NULL DEFAULT 'REAL',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (bill_id) REFERENCES billing_final_bills(id) ON DELETE CASCADE,
                FOREIGN KEY (advance_id) REFERENCES billing_patient_advances(id)
            )
        `);

        // 7. Discount Approval & Audit History
        await db.run(`
            CREATE TABLE IF NOT EXISTS billing_final_bill_discounts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                bill_id INTEGER NOT NULL,
                bill_no TEXT NOT NULL,
                scope TEXT NOT NULL DEFAULT 'BILL',
                target_ref TEXT,
                discount_type TEXT NOT NULL DEFAULT 'AMOUNT',
                discount_percent REAL NOT NULL DEFAULT 0.0,
                discount_amount REAL NOT NULL DEFAULT 0.0,
                reason TEXT,
                approved_by TEXT NOT NULL,
                approved_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (bill_id) REFERENCES billing_final_bills(id) ON DELETE CASCADE
            )
        `);

        // 8. Refunds (Final Bill Payment Refunds & Advance Deposit Refunds)
        await db.run(`
            CREATE TABLE IF NOT EXISTS billing_final_bill_refunds (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                refund_no TEXT NOT NULL UNIQUE,
                refund_type TEXT NOT NULL DEFAULT 'BILL_PAYMENT',
                bill_id INTEGER,
                bill_no TEXT,
                payment_id INTEGER,
                advance_id INTEGER,
                uhid TEXT NOT NULL,
                refund_amount REAL NOT NULL,
                refund_mode TEXT NOT NULL DEFAULT 'Cash',
                reason TEXT NOT NULL,
                approved_by TEXT NOT NULL,
                refund_date DATETIME DEFAULT CURRENT_TIMESTAMP,
                idempotency_key TEXT UNIQUE,
                is_simulation INTEGER NOT NULL DEFAULT 0,
                data_source TEXT NOT NULL DEFAULT 'REAL',
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (bill_id) REFERENCES billing_final_bills(id),
                FOREIGN KEY (payment_id) REFERENCES billing_final_bill_payments(id),
                FOREIGN KEY (advance_id) REFERENCES billing_patient_advances(id)
            )
        `);

        // 9. Cancellations (Bill-level or Service-level reversal records)
        await db.run(`
            CREATE TABLE IF NOT EXISTS billing_final_bill_cancellations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                bill_id INTEGER NOT NULL,
                bill_no TEXT NOT NULL,
                cancellation_type TEXT NOT NULL DEFAULT 'BILL',
                item_id INTEGER,
                previous_status TEXT,
                reason TEXT NOT NULL,
                cancelled_by TEXT NOT NULL,
                cancelled_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (bill_id) REFERENCES billing_final_bills(id) ON DELETE CASCADE
            )
        `);

        // 10. Audit Logs (reuse existing + add old/new value snapshot & simulation marker)
        await db.run(`
            CREATE TABLE IF NOT EXISTS billing_audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL,
                action TEXT NOT NULL,
                entity_type TEXT NOT NULL,
                entity_id TEXT,
                reference_no TEXT,
                details TEXT,
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);
        await safeAddColumn('billing_audit_logs', "old_values TEXT");
        await safeAddColumn('billing_audit_logs', "new_values TEXT");
        await safeAddColumn('billing_audit_logs', "is_simulation INTEGER NOT NULL DEFAULT 0");

        // 11. Editable GST / Tax Configuration (never hardcoded in calculation paths)
        await db.run(`
            CREATE TABLE IF NOT EXISTS billing_tax_config (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                charge_category TEXT NOT NULL UNIQUE,
                tax_name TEXT NOT NULL DEFAULT 'GST',
                gst_rate REAL NOT NULL DEFAULT 0.0,
                cgst_rate REAL NOT NULL DEFAULT 0.0,
                sgst_rate REAL NOT NULL DEFAULT 0.0,
                is_active INTEGER NOT NULL DEFAULT 1,
                updated_by TEXT,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);

        const taxCountRow = await db.get(`SELECT COUNT(*) AS cnt FROM billing_tax_config`);
        if (!taxCountRow || Number(taxCountRow.cnt) === 0) {
            let pharmacyDefaultGst = 0;
            try {
                const phGst = await db.get(`SELECT value FROM pharmacy_settings WHERE key = 'default_gst_rate'`);
                if (phGst && Number.isFinite(parseFloat(phGst.value))) {
                    pharmacyDefaultGst = parseFloat(phGst.value);
                }
            } catch (_) {
                pharmacyDefaultGst = 0;
            }
            const defaultTaxCategories = [
                ['Registration', 'Healthcare Exempt (0%)', 0.0, 0.0, 0.0],
                ['Consultation', 'Healthcare Exempt (0%)', 0.0, 0.0, 0.0],
                ['Room', 'Ward / Bed Tariff GST', 0.0, 0.0, 0.0],
                ['Nursing', 'Nursing Services GST', 0.0, 0.0, 0.0],
                ['Procedure', 'Procedure Services GST', 0.0, 0.0, 0.0],
                ['Laboratory', 'Pathology / Lab GST', 0.0, 0.0, 0.0],
                ['Radiology', 'Radiology / Imaging GST', 0.0, 0.0, 0.0],
                ['OT', 'Operation Theatre GST', 0.0, 0.0, 0.0],
                ['Pharmacy', 'Pharmacy GST (Fallback if line GST absent)', pharmacyDefaultGst, pharmacyDefaultGst / 2, pharmacyDefaultGst / 2],
                ['Other', 'Miscellaneous Hospital Services GST', 0.0, 0.0, 0.0]
            ];
            for (const [cat, name, gst, cgst, sgst] of defaultTaxCategories) {
                await db.run(
                    `INSERT OR IGNORE INTO billing_tax_config (charge_category, tax_name, gst_rate, cgst_rate, sgst_rate, is_active, updated_by)
                     VALUES (?, ?, ?, ?, ?, 1, 'SYSTEM')`,
                    [cat, name, gst, cgst, sgst]
                );
            }
        }

        // 12. Admin-Editable Tariff Schedule (no hardcoded sample fees injected!)
        await db.run(`
            CREATE TABLE IF NOT EXISTS billing_tariff_config (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                charge_category TEXT NOT NULL,
                service_code TEXT NOT NULL UNIQUE,
                service_name TEXT NOT NULL,
                unit_label TEXT DEFAULT 'Per Unit',
                default_rate REAL NOT NULL DEFAULT 0.0,
                tax_rate REAL NOT NULL DEFAULT 0.0,
                is_active INTEGER NOT NULL DEFAULT 1,
                updated_by TEXT,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // 13. Idempotency Guard Table
        await db.run(`
            CREATE TABLE IF NOT EXISTS billing_idempotency_keys (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                idempotency_key TEXT NOT NULL UNIQUE,
                operation_type TEXT NOT NULL,
                entity_id TEXT,
                response_json TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Performance Indexes across Final Bill & Reporting tables
        await db.run(`CREATE INDEX IF NOT EXISTS idx_fb_bills_uhid ON billing_final_bills(uhid)`);
        await db.run(`CREATE INDEX IF NOT EXISTS idx_fb_bills_opd ON billing_final_bills(opd_number)`);
        await db.run(`CREATE INDEX IF NOT EXISTS idx_fb_bills_ipd ON billing_final_bills(ipd_number)`);
        await db.run(`CREATE INDEX IF NOT EXISTS idx_fb_bills_date ON billing_final_bills(bill_date)`);
        await db.run(`CREATE INDEX IF NOT EXISTS idx_fb_bills_status_sim ON billing_final_bills(status, is_simulation, data_source)`);
        await db.run(`CREATE INDEX IF NOT EXISTS idx_fb_payments_bill ON billing_final_bill_payments(bill_id)`);
        await db.run(`CREATE INDEX IF NOT EXISTS idx_fb_advances_uhid ON billing_patient_advances(uhid, ipd_number, status)`);
        await db.run(`CREATE INDEX IF NOT EXISTS idx_fb_audit_entity ON billing_audit_logs(entity_type, entity_id, timestamp)`);
    })().catch(err => {
        schemaInitializedPromise = null;
        throw err;
    });

    return schemaInitializedPromise;
}

module.exports = { ensureFinalBillSchema };
