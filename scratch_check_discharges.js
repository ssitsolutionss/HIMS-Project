const sqlite3 = require('sqlite3');
const db = new sqlite3.Database('hims.db');

db.all("SELECT id, ipd_number, uhid, discharge_date, discharge_status FROM ipd_discharges", (err, rows) => {
    if (err) console.error(err);
    else {
        console.log(`Total ipd_discharges records: ${rows.length}`);
        console.log(rows);
    }
    db.close();
});
