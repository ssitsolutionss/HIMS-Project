const sqlite3 = require('sqlite3');
const db = new sqlite3.Database('hims.db');

db.all("SELECT type, name, sql FROM sqlite_master WHERE name LIKE 'ipd_discharge%' OR tbl_name LIKE 'ipd_discharge%'", (err, rows) => {
    if (err) {
        console.error(err);
    } else {
        rows.forEach(r => {
            console.log(`[${r.type}] ${r.name}:\n${r.sql}\n`);
        });
    }
    db.close();
});
