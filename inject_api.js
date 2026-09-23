const fs = require('fs');
const path = require('path');

const endpointStr = `
// ==========================================
// DASHBOARD STATS API
// ==========================================
app.get('/api/dashboard/stats', async (req, res) => {
    try {
        const queryDate = req.query.date || new Date().toISOString().split('T')[0];
        
        // 1. Total OPD Stats (New/Old, Male/Female, Emergency)
        const opdQuery = \`
            SELECT 
                SUM(CASE WHEN p.patient_type = 'New' AND p.gender = 'Male' THEN 1 ELSE 0 END) as new_male,
                SUM(CASE WHEN p.patient_type = 'New' AND p.gender = 'Female' THEN 1 ELSE 0 END) as new_female,
                SUM(CASE WHEN p.patient_type != 'New' AND p.gender = 'Male' THEN 1 ELSE 0 END) as old_male,
                SUM(CASE WHEN p.patient_type != 'New' AND p.gender = 'Female' THEN 1 ELSE 0 END) as old_female,
                SUM(CASE WHEN d.name LIKE '%Emergency%' THEN 1 ELSE 0 END) as emergency,
                COUNT(v.opd_number) as total
            FROM opd_visits v
            JOIN patients p ON v.uhid = p.uhid
            JOIN departments d ON v.department_id = d.id
            WHERE date(v.visit_date) = date(?)
        \`;
        const opdStats = await db.get(opdQuery, [queryDate]);

        // 2. Admissions and Discharges
        const admStats = await db.get(\`SELECT COUNT(*) as total FROM ipd_admissions WHERE date(admission_date) = date(?)\`, [queryDate]);
        const disStats = await db.get(\`SELECT COUNT(*) as total FROM ipd_admissions WHERE status = 'Discharged' AND date(discharge_date) = date(?)\`, [queryDate]);

        // 3. Births (assuming Obstetrics/Delivery in admissions or services, here we fallback to sample logic if empty)
        // Let's count admissions in Obstetrics for LSCS/ND approximation, or return 0 if unsupported to let the UI handle it cleanly.
        const birthStats = { lscs: 0, nd: 0, total: 0 };
        
        // 4. Deaths
        const deathStats = await db.get(\`SELECT COUNT(*) as total FROM opd_death_registrations WHERE date(death_date) = date(?)\`, [queryDate]);

        // 5. Total Lab Tests
        // Group by generic service name prefixes or categories
        const labQuery = \`
            SELECT service_name, COUNT(*) as count 
            FROM (
                SELECT service_name FROM opd_patient_services WHERE date(service_date) = date(?) AND (service_type = 'Lab' OR service_name LIKE '%Pathology%' OR service_name LIKE '%ology%')
                UNION ALL
                SELECT service_name FROM ipd_patient_services WHERE date(service_date) = date(?) AND (service_type = 'Lab' OR service_name LIKE '%Pathology%' OR service_name LIKE '%ology%')
            )
            GROUP BY service_name
        \`;
        const labData = await db.all(labQuery, [queryDate, queryDate]);

        // 6. Total Radiology Tests
        const radQuery = \`
            SELECT service_name, COUNT(*) as count 
            FROM (
                SELECT service_name FROM opd_patient_services WHERE date(service_date) = date(?) AND (service_type = 'Radiology' OR service_name LIKE '%X-Ray%' OR service_name LIKE '%Scan%' OR service_name LIKE '%MRI%' OR service_name LIKE '%Ultrasound%')
                UNION ALL
                SELECT service_name FROM ipd_patient_services WHERE date(service_date) = date(?) AND (service_type = 'Radiology' OR service_name LIKE '%X-Ray%' OR service_name LIKE '%Scan%' OR service_name LIKE '%MRI%' OR service_name LIKE '%Ultrasound%')
            )
            GROUP BY service_name
        \`;
        const radData = await db.all(radQuery, [queryDate, queryDate]);

        res.json({
            success: true,
            opd: {
                new_male: opdStats.new_male || 0,
                new_female: opdStats.new_female || 0,
                old_male: opdStats.old_male || 0,
                old_female: opdStats.old_female || 0,
                emergency: opdStats.emergency || 0,
                total: opdStats.total || 0
            },
            admissions: admStats.total || 0,
            discharges: disStats.total || 0,
            births: birthStats,
            deaths: deathStats.total || 0,
            labTests: labData,
            radiologyTests: radData
        });
    } catch (err) {
        console.error("Dashboard API Error:", err);
        res.status(500).json({ success: false, error: err.message });
    }
});

// Start Server
`;

const serverPath = path.join(__dirname, 'server.js');
let content = fs.readFileSync(serverPath, 'utf8');
content = content.replace('// Start Server', endpointStr);
fs.writeFileSync(serverPath, content, 'utf8');
console.log("Injected API endpoint.");
