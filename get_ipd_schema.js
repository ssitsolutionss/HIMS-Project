const sqlite3 = require('sqlite3');
const db = new sqlite3.Database('hims.db');
db.get("SELECT sql FROM sqlite_master WHERE type='table' AND name='ipd_admissions'", (err, row) => {
    console.log(row ? row.sql : 'Table not found');
});
