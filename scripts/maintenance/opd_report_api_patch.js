const fs = require('fs');
let serverJS = fs.readFileSync('server.js', 'utf8');

const targetStr = "  // OPD Statistics Report API";
const newApi = `
// API for OPD Bulk Entry Automation Right Panel
app.get('/api/bulk_entry_summary', async (req, res) => {
    try {
        let { from_date, to_date } = req.query;
        if (!from_date) from_date = new Date().toISOString().split('T')[0];
        if (!to_date) to_date = new Date().toISOString().split('T')[0];
        
        let query = \`
            SELECT 
                d.name as department_name,
                v.unit,
                SUM(CASE WHEN p.patient_type = 'New' AND p.gender = 'Male' THEN 1 ELSE 0 END) as new_male,
                SUM(CASE WHEN p.patient_type = 'New' AND p.gender = 'Female' THEN 1 ELSE 0 END) as new_female,
                SUM(CASE WHEN p.patient_type != 'New' AND p.gender = 'Male' THEN 1 ELSE 0 END) as revisit_male,
                SUM(CASE WHEN p.patient_type != 'New' AND p.gender = 'Female' THEN 1 ELSE 0 END) as revisit_female,
                COUNT(v.opd_number) as total
            FROM opd_visits v
            JOIN patients p ON v.uhid = p.uhid
            LEFT JOIN departments d ON v.department_id = d.id
            WHERE v.visit_date >= date(?) AND v.visit_date <= date(?)
            GROUP BY d.name, v.unit
            ORDER BY d.name, v.unit
        \`;
        
        const rows = await db.all(query, [from_date, to_date]);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

`;

serverJS = serverJS.replace(targetStr, newApi + targetStr);
fs.writeFileSync('server.js', serverJS);
console.log('Added /api/bulk_entry_summary API');
