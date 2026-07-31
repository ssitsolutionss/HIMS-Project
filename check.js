const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('hims.db');

db.all("SELECT * FROM patients", (err, rows) => {
    if(err) console.error(err);
    else console.log(JSON.stringify(rows, null, 2));
});
