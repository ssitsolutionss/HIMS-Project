const sqlite3 = require('sqlite3').verbose();

const spec = [
    ['Dermatology', [['FDM-W1', 5], ['MDM-W1', 5]]],
    ['ENT', [['FENT-W1', 15], ['MENT-W1', 15]]],
    ['General Medicine', [['FGM-W1', 30], ['FGM-W2', 30], ['FGM-W3', 15], ['FGM-W4', 30], ['MGM-W1', 30], ['MGM-W2', 30], ['MGM-W3', 30], ['MGM-W4', 30]]],
    ['General Surgery', [['FGS-W1', 30], ['FGS-W2', 30], ['FGS-W3', 20], ['MGS-W1', 30], ['MGS-W2', 30], ['MGS-W3', 30], ['MGS-W4', 30]]],
    ['Gynaecology', [['Gynae.-W1', 30], ['Gynae.-W2', 20]]],
    ['Obstetrics', [['Obst.-W1', 30], ['Obst.-W2', 15], ['Obst.-W3', 30]]],
    ['Ophthalmology', [['FOPTAL-W1', 15], ['MOPTAL-W1', 15]]],
    ['Orthopedics', [['FORTHO-W1', 20], ['FORTHO-W2', 20], ['MORTHO-W1', 30], ['MORTHO-W2', 30]]],
    ['Paediatrics', [['PEAD-W1', 30], ['PEAD-W2', 20], ['PEAD-W3', 30], ['PEAD-W4', 30], ['PEAD-W5', 15]]],
    ['Psychiatry', [['FPSHY-W1', 12], ['MPSHY-W1', 13]]]
];

const depts = spec.map(s => s[0]);
const db = new sqlite3.Database('hims.db');

db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS chfm_beds (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        floor TEXT DEFAULT '',
        department TEXT DEFAULT '',
        ward TEXT DEFAULT '',
        bed_no TEXT NOT NULL,
        bed_charge REAL DEFAULT 0,
        start_from TEXT DEFAULT '',
        close_from TEXT DEFAULT '2900-01-01',
        order_no TEXT DEFAULT '',
        allocated TEXT DEFAULT 'No',
        status TEXT DEFAULT 'Available',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    db.run('DELETE FROM chfm_beds');
    const ph = depts.map(() => '?').join(',');
    db.run(`DELETE FROM departments WHERE name NOT IN (${ph})`, depts);
    depts.forEach(d => {
        db.run('INSERT INTO departments (name) SELECT ? WHERE NOT EXISTS (SELECT 1 FROM departments WHERE name = ?)', [d, d]);
    });
    const stmt = db.prepare(`INSERT INTO chfm_beds (floor, department, ward, bed_no, bed_charge, start_from, close_from, allocated, status) VALUES ('', ?, ?, ?, 0, '2026-01-01', '2900-01-01', 'No', 'Available')`);
    for (const [dept, wards] of spec) {
        for (const [ward, count] of wards) {
            for (let i = 1; i <= count; i++) {
                stmt.run(dept, ward, `${ward}-${i}`);
            }
        }
    }
    stmt.finalize(() => {
        db.get('SELECT COUNT(*) AS c FROM chfm_beds', (e, r) => {
            db.get('SELECT COUNT(*) AS d FROM departments', (e2, r2) => {
                console.log('Imported beds:', r.c, 'Active departments:', r2.d);
                db.close();
            });
        });
    });
});
