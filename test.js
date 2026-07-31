const sqlite3 = require('sqlite3');
const db = new sqlite3.Database('hims.db');
const uhid = '000001';
const query = "SELECT v.created_at as visit_date, p.uhid FROM opd_visits v JOIN patients p ON v.uhid = p.uhid WHERE 1=1 AND p.uhid LIKE ?";
db.all(query, ['%' + uhid + '%'], (err, rows) => {
    console.log(err || rows);
});
