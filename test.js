const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./database.sqlite');
db.all("PRAGMA table_info(ipd_admissions)", [], (err, rows) => {
    console.log("SCHEMA:");
    if (err) console.error(err);
    console.log(rows);
});
db.all("SELECT id, status, error_message FROM ipd_bulk_queue_items WHERE status = 'Failed' LIMIT 5", [], (err, rows) => {
    console.log("FAILED ITEMS:");
    if (err) console.error(err);
    console.log(rows);
});
