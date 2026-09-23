const sqlite3 = require('sqlite3');
const db = new sqlite3.Database('hims.db');

db.all("SELECT name FROM sqlite_master WHERE type='table';", (err, rows) => {
    if (err) console.error(err);
    console.log(rows.map(r => r.name).join(', '));
});
