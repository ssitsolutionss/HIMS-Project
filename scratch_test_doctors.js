const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('hims.db');

db.all("PRAGMA table_info(doctors)", [], (err, rows) => {
    if (err) console.error(err);
    else console.log("Columns of doctors:", rows.map(r => r.name));
    db.close();
});
