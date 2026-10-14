/**
 * Migration: Recreate ipd_discharges table to remove legacy column-level UNIQUE constraint on ipd_number.
 * Preserves all existing records, foreign keys, and indexes.
 * Enforces partial uniqueness via idx_unique_active_ipd_discharge (discharge_status != 'Cancelled').
 */

const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');

const dbPath = 'hims.db';
const backupPath = `hims.db.bak_migration_${Date.now()}`;
fs.copyFileSync(dbPath, backupPath);
console.log(`Database backed up to ${backupPath}`);

const db = new sqlite3.Database(dbPath);

db.serialize(() => {
    db.run("PRAGMA foreign_keys = OFF");

    db.run("BEGIN TRANSACTION");

    // 1. Create new table without column-level UNIQUE on ipd_number
    db.run(`
        CREATE TABLE ipd_discharges_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            discharge_no TEXT,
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
        )
    `);

    // 2. Copy all records
    db.run(`
        INSERT INTO ipd_discharges_new (
            id, discharge_no, ipd_number, uhid, discharge_date, discharge_time,
            discharge_status, icd_code, final_diagnosis, remark, created_at
        )
        SELECT 
            id, discharge_no, ipd_number, uhid, discharge_date, discharge_time,
            discharge_status, icd_code, final_diagnosis, remark, created_at
        FROM ipd_discharges
    `);

    // 3. Drop old table
    db.run("DROP TABLE ipd_discharges");

    // 4. Rename new table
    db.run("ALTER TABLE ipd_discharges_new RENAME TO ipd_discharges");

    // 5. Recreate partial unique index and discharge_no unique index
    db.run("CREATE UNIQUE INDEX idx_ipd_discharges_discharge_no ON ipd_discharges(discharge_no)");
    db.run("CREATE UNIQUE INDEX idx_unique_active_ipd_discharge ON ipd_discharges(ipd_number) WHERE discharge_status != 'Cancelled'");

    db.run("COMMIT", (err) => {
        if (err) {
            console.error("Migration failed:", err);
            db.run("ROLLBACK");
            process.exit(1);
        } else {
            console.log("✅ ipd_discharges successfully migrated without legacy column UNIQUE constraint.");
            db.run("PRAGMA foreign_keys = ON", () => {
                db.close();
                process.exit(0);
            });
        }
    });
});
