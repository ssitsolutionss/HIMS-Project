const sqlite3 = require('sqlite3');
const db = new sqlite3.Database('hims.db');
db.all("PRAGMA table_info(opd_visits);", [], (err, rows) => {
    console.log('opd_visits:', rows.map(r => r.name));
});
db.all("PRAGMA table_info(patients);", [], (err, rows) => {
    console.log('patients:', rows.map(r => r.name));
});
