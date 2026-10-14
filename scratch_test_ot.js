const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('hims.db');

db.all("PRAGMA table_info(ot_surgeons)", [], (err, rows) => {
    console.log("ot_surgeons:", rows?.map(r => r.name));
    db.all("PRAGMA table_info(ot_operations)", [], (err2, rows2) => {
        console.log("ot_operations:", rows2?.map(r => r.name));
        db.close();
    });
});
