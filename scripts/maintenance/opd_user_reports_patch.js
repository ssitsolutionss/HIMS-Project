const fs = require('fs');

const originalOpd = fs.readFileSync('public/js/opd.js', 'utf8');
const userReports = fs.readFileSync('user_reports.js', 'utf8');

// The userReports contains the duplicated and broken loadOPDPatientDeathReport
// Let's find it.
const badStart = "async function loadOPDPatientDeathReport() {";
const badEnd = "const result = await res.json();"; // the line right after the syntax error

let reportsLogic = userReports;

const startIdx = reportsLogic.indexOf(badStart);
const endIdx = reportsLogic.indexOf(badEnd, startIdx);

if (startIdx !== -1 && endIdx !== -1) {
    const fixedDeathReport = `async function fetchPatientDeathReport() {
    const fromDate = document.getElementById('pdw_from_date').value;
    const toDate = document.getElementById('pdw_to_date').value;
    
    if (!fromDate || !toDate) { alert("Please select both dates."); return; }
    if (fromDate > toDate) { alert("From Date cannot be greater than To Date."); return; }
    
    try {
        const res = await fetch(\`/api/reports/opd/patient-death?from_date=\${fromDate}&to_date=\${toDate}\`);
        `;
        
    reportsLogic = reportsLogic.substring(0, startIdx) + fixedDeathReport + reportsLogic.substring(endIdx);
} else {
    console.log("Could not find bad block to fix");
}

fs.writeFileSync('public/js/opd.js', originalOpd + '\n\n' + reportsLogic);
console.log("Successfully appended reports to opd.js");
