const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('hims.db');

db.all("SELECT ia.ipd_number, ia.uhid, ia.ward, ia.bed_number, ia.status, p.patient_name, ia.admission_date FROM ipd_admissions ia JOIN patients p ON ia.uhid = p.uhid LIMIT 5", [], (err, rows) => {
    if (err) console.error(err);
    else console.log("Admitted patients count:", rows.length, rows);
    db.close();
});
