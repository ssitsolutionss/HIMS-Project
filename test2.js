const sqlite3 = require('sqlite3');
const db = new sqlite3.Database('hims.db');
const uhid = '000001';
const from_date = '2026-07-31';
const to_date = '2026-07-31';
const query = "SELECT v.created_at as visit_date, p.uhid FROM opd_visits v JOIN patients p ON v.uhid = p.uhid WHERE 1=1 AND p.uhid LIKE ? AND date(v.created_at) >= date(?) AND date(v.created_at) <= date(?)";
db.all(query, ['%' + uhid + '%', from_date, to_date], (err, rows) => {
    console.log(err || rows);
});
