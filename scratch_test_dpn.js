const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('hims.db');

db.all("PRAGMA table_info(doctor_progress_notes)", [], (err, rows) => {
    console.log("doctor_progress_notes:", rows?.map(r => r.name));
    db.close();
});
