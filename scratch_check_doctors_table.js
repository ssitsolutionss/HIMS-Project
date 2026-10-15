const sqlite3 = require('sqlite3');
const db = new sqlite3.Database('hims.db');

db.all("SELECT id, name, department_id, department_name, status FROM doctors LIMIT 10", (err, rows) => {
    if (err) console.error(err);
    else {
        console.log("Doctors in DB:", rows);
    }
    db.close();
});
