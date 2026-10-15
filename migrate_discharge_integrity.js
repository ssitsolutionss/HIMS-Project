const sqlite3 = require('sqlite3');
const db = new sqlite3.Database('hims.db');

db.serialize(async () => {
    // 1. Check if discharge_no column exists in ipd_discharges
    db.all("PRAGMA table_info(ipd_discharges)", (err, columns) => {
        if (err) {
            console.error("Error inspecting ipd_discharges:", err);
            return;
        }
        
        const hasDischargeNo = columns.some(c => c.name === 'discharge_no');
        console.log("hasDischargeNo:", hasDischargeNo);
        
        if (!hasDischargeNo) {
            db.run("ALTER TABLE ipd_discharges ADD COLUMN discharge_no TEXT", (alterErr) => {
                if (alterErr) console.error("Error adding discharge_no:", alterErr);
                else {
                    console.log("discharge_no column added successfully.");
                    backfillDischargeNumbers();
                }
            });
        } else {
            backfillDischargeNumbers();
        }
    });
});

function backfillDischargeNumbers() {
    db.all("SELECT id, ipd_number, discharge_date FROM ipd_discharges WHERE discharge_no IS NULL OR discharge_no = '' ORDER BY id ASC", (err, rows) => {
        if (err) {
            console.error("Error fetching unassigned discharges:", err);
            return;
        }
        
        console.log(`Found ${rows.length} discharges without discharge_no to backfill.`);
        let stmt = db.prepare("UPDATE ipd_discharges SET discharge_no = ? WHERE id = ?");
        rows.forEach((r, idx) => {
            const no = `DIS26-` + String(r.id).padStart(5, '0');
            stmt.run(no, r.id, (uErr) => {
                if (uErr) console.error(`Error updating id ${r.id}:`, uErr);
                else console.log(`Backfilled id ${r.id} (${r.ipd_number}) -> ${no}`);
            });
        });
        stmt.finalize(() => {
            createIndexes();
        });
    });
}

function createIndexes() {
    // Unique index on discharge_no
    db.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_ipd_discharges_discharge_no ON ipd_discharges(discharge_no)", (err) => {
        if (err) console.error("Error creating idx_ipd_discharges_discharge_no:", err);
        else console.log("Created UNIQUE index idx_ipd_discharges_discharge_no");
    });
    
    // Unique index on active discharge per ipd_number
    db.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_ipd_discharge ON ipd_discharges(ipd_number) WHERE discharge_status != 'Cancelled'", (err) => {
        if (err) console.error("Error creating idx_unique_active_ipd_discharge:", err);
        else console.log("Created UNIQUE index idx_unique_active_ipd_discharge (active discharges)");
    });
    
    // Unique index on active discharge advice per ipd_number
    db.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_ipd_discharge_advice ON ipd_discharge_advices(ipd_number) WHERE advice_status = 'ISSUED'", (err) => {
        if (err) console.error("Error creating idx_unique_active_ipd_discharge_advice:", err);
        else console.log("Created UNIQUE index idx_unique_active_ipd_discharge_advice (active advices)");
        
        // Ensure default users
        ensureUsers();
    });
}

function ensureUsers() {
    // Check doctor user
    db.get("SELECT id FROM users WHERE username = 'doctor'", (err, row) => {
        if (!row) {
            db.run(`INSERT INTO users (username, password_hash, authentication, user_level, user_type, department_id)
                    VALUES ('doctor', 'a665a45920422f9d417e4867efdc4fb8a04a1f3fff1fa07e998e86f7f7a27ae3', 'Doctor', 'High', 'Doctor', 1)`, (iErr) => {
                if (iErr) console.error("Error inserting doctor user:", iErr);
                else console.log("Standard doctor user created in database.");
            });
        }
    });

    // Check reception user
    db.get("SELECT id FROM users WHERE username = 'reception'", (err, row) => {
        if (!row) {
            db.run(`INSERT INTO users (username, password_hash, authentication, user_level, user_type, department_id)
                    VALUES ('reception', 'a665a45920422f9d417e4867efdc4fb8a04a1f3fff1fa07e998e86f7f7a27ae3', 'Receptionist', 'Standard', 'Staff', 1)`, (iErr) => {
                if (iErr) console.error("Error inserting reception user:", iErr);
                else console.log("Standard reception user created in database.");
                db.close();
            });
        } else {
            db.close();
        }
    });
}
