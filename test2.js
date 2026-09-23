const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const dbPath = path.join(__dirname, 'database.sqlite');
const db = new sqlite3.Database(dbPath);
db.all("SELECT id, status, error_message FROM ipd_bulk_queue_items WHERE status = 'Failed' LIMIT 10", [], (err, rows) => {
    console.log("FAILED ITEMS:");
    if (err) console.error(err);
    console.log(rows);
});
