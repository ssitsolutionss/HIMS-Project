const fs = require('fs');
let server = fs.readFileSync('server.js', 'utf8');

// Add guardian_relation to all OPD reports that have guardian_name but not guardian_relation.
// Reports already have guardian_relation in patient_detail_report and department_wise_report.
// Add it to new_old_wise, male_female_wise, area_wise, time_wise, mlc reports.

const missing = [
    { before: 'p.guardian_name,\n                d.name as department_name, \n                p.patient_type as type\n            FROM opd_visits v\n            JOIN patients p ON v.uhid = p.uhid\n            LEFT JOIN departments d ON v.department_id = d.id\n            WHERE v.visit_date >= date(?) AND v.visit_date <= date(?)\n        `;\n        let params = [from_date, to_date];\n\n        if (department_id && department_id !== \'all\') {\n            query += ` AND v.department_id = ?`;\n            params.push(department_id);\n        }\n        if (patient_type && patient_type !== \'all\') {' },
];

// This is complex with many variants. Let's just globally add p.guardian_relation wherever p.guardian_name appears in SELECT clauses but not yet paired.
// Simpler approach: add guardian_relation to all report SELECT statements that have guardian_name

// find all SELECT blocks in the OPD report APIs only (not IPD)
// Actually best approach: just ensure all occurrences of `p.guardian_name,` in OPD reports
// are preceded by `p.guardian_relation,`

// Count occurrences where p.guardian_name appears without p.guardian_relation nearby
const checkPatterns = [
    // new-old-wise
    {
        from: `                p.guardian_name, \n                p.address, \n                d.name as department_name, \n                p.patient_type as type\n            FROM opd_visits v\n            JOIN patients p ON v.uhid = p.uhid\n            LEFT JOIN departments d ON v.department_id = d.id\n            WHERE v.visit_date >= date(?) AND v.visit_date <= date(?)\n        \`;\n        let params = [from_date, to_date];\n\n        if (department_id && department_id !== 'all') {\n            query += \` AND v.department_id = ?\`;\n            params.push(department_id);\n        }\n        if (patient_type && patient_type !== 'all') {`,
        to:   `                p.guardian_relation, \n                p.guardian_name, \n                p.address, \n                d.name as department_name, \n                p.patient_type as type\n            FROM opd_visits v\n            JOIN patients p ON v.uhid = p.uhid\n            LEFT JOIN departments d ON v.department_id = d.id\n            WHERE v.visit_date >= date(?) AND v.visit_date <= date(?)\n        \`;\n        let params = [from_date, to_date];\n\n        if (department_id && department_id !== 'all') {\n            query += \` AND v.department_id = ?\`;\n            params.push(department_id);\n        }\n        if (patient_type && patient_type !== 'all') {`
    },
    // male-female-wise
    {
        from: `                p.guardian_name, \n                p.address, \n                d.name as department_name, \n                p.patient_type as type\n            FROM opd_visits v\n            JOIN patients p ON v.uhid = p.uhid\n            LEFT JOIN departments d ON v.department_id = d.id\n            WHERE v.visit_date >= date(?) AND v.visit_date <= date(?)\n        \`;\n        let params = [from_date, to_date];\n\n        if (department_id && department_id !== 'all') {\n            query += \` AND v.department_id = ?\`;\n            params.push(department_id);\n        }\n        if (gender && gender !== 'all') {`,
        to:   `                p.guardian_relation, \n                p.guardian_name, \n                p.address, \n                d.name as department_name, \n                p.patient_type as type\n            FROM opd_visits v\n            JOIN patients p ON v.uhid = p.uhid\n            LEFT JOIN departments d ON v.department_id = d.id\n            WHERE v.visit_date >= date(?) AND v.visit_date <= date(?)\n        \`;\n        let params = [from_date, to_date];\n\n        if (department_id && department_id !== 'all') {\n            query += \` AND v.department_id = ?\`;\n            params.push(department_id);\n        }\n        if (gender && gender !== 'all') {`
    }
];

checkPatterns.forEach(p => {
    if (server.includes(p.from)) {
        server = server.replace(p.from, p.to);
        console.log('Replaced a pattern.');
    } else {
        console.log('Pattern not found: ' + p.from.substring(0, 60));
    }
});

// For area-wise, mlc - check and add guardian_relation
// area-wise has guardian_name in select
const areaFrom = `                p.guardian_name, \n                p.address, \n                p.area_village,`;
const areaTo   = `                p.guardian_relation, \n                p.guardian_name, \n                p.address, \n                p.area_village,`;
if (server.includes(areaFrom)) {
    server = server.replace(areaFrom, areaTo);
    console.log('Replaced area-wise pattern.');
} else {
    console.log('area-wise pattern not found');
}

// mlc has guardian_name
const mlcFrom = `                p.guardian_name, \n                p.address,\n                p.age, `;
const mlcTo   = `                p.guardian_relation, \n                p.guardian_name, \n                p.address,\n                p.age, `;
if (server.includes(mlcFrom)) {
    server = server.replace(mlcFrom, mlcTo);
    console.log('Replaced mlc pattern.');
} else {
    console.log('mlc pattern not found');
}

fs.writeFileSync('server.js', server);
console.log('Done patching server.js guardian_relation in SELECTs.');
