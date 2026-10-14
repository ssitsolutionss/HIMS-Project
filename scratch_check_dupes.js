const sqlite3 = require('sqlite3');
const db = new sqlite3.Database('hims.db');

db.all("SELECT sql FROM sqlite_master WHERE name = 'ipd_admissions'", (err, rows) => {
    if (err) console.error(err);
    else console.log("ipd_admissions schema:\n", rows[0]?.sql);
    
    // Check if any ipd_number in ipd_discharges has duplicates
    db.all("SELECT ipd_number, COUNT(*) as cnt FROM ipd_discharges GROUP BY ipd_number HAVING cnt > 1", (err2, dupes) => {
        if (err2) console.error(err2);
        else console.log("Duplicate ipd_number in ipd_discharges:", dupes);
        
        // Check if any active discharge has duplicates
        db.all("SELECT ipd_number, COUNT(*) as cnt FROM ipd_discharges WHERE discharge_status != 'Cancelled' GROUP BY ipd_number HAVING cnt > 1", (err3, activeDupes) => {
            if (err3) console.error(err3);
            else console.log("Duplicate active discharges:", activeDupes);
            db.close();
        });
    });
});
