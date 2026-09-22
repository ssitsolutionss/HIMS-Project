const fs = require('fs');

let serverJS = fs.readFileSync('server.js', 'utf8');

// Strategy: Replace all occurrences of date(v.created_at) with v.visit_date
// But ONLY in the OPD report APIs.
// To be safe, let's just globally replace `date(v.created_at)` with `v.visit_date` in the whole file because `v` is always `opd_visits` in `server.js`.
// Wait, replacing `date(v.created_at) >= date(?)` with `v.visit_date >= date(?)` is correct.

serverJS = serverJS.replace(/date\(v\.created_at\)/g, 'v.visit_date');
serverJS = serverJS.replace(/time\(v\.created_at\)/g, 'v.visit_time');

// Replace date(m.created_at) with date(m.created_at) -> no, the MLC schema doesn't have mlc_date unless it does.
// Let's assume emr_mlc_entries created_at is fine for mlc_date.

// Let's ensure the patient detail report has visit_date in SELECT.
// Currently it's:
/*
            SELECT 
                p.uhid as cr_no, 
                p.name_title, 
*/
// It doesn't select visit_date, which is fine since the HTML doesn't ask for it.

fs.writeFileSync('server.js', serverJS);
console.log('Fixed server.js dates.');
