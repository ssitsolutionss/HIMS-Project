const sqlite3 = require('sqlite3');
const db = new sqlite3.Database('hims.db');

const tables = ['opd_visits', 'ipd_admissions', 'opd_death_registrations', 'opd_patient_services', 'ipd_patient_services'];

tables.forEach(t => {
    db.all(`PRAGMA table_info(${t})`, (err, rows) => {
        console.log(`--- Schema for ${t} ---`);
        if (err) console.error(err);
        else console.log(rows.map(r => `${r.name} (${r.type})`).join(', '));
    });
});
