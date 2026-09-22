const fs = require('fs');

const originalOpd = fs.readFileSync('public/js/opd.js', 'utf8');
const brokenOpd = fs.readFileSync('opd_original.js', 'utf8');

// In brokenOpd, everything from start up to "const openWindowOpdReportHooks" is the new reports logic!
const endOfReportsIdx = brokenOpd.indexOf('const openWindowOpdReportHooks = window.openWindow;');

if (endOfReportsIdx === -1) {
    console.log("Could not find end of reports in brokenOpd");
    process.exit(1);
}

let reportsLogic = brokenOpd.substring(0, endOfReportsIdx);

// The reportsLogic contains the duplicated and broken loadOPDPatientDeathReport
// Let's find it.
const badStart = "async function loadOPDPatientDeathReport() {";
const badEnd = "const result = await res.json();"; // the line right after the syntax error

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

// Ensure the printReport map logic is intact
// Just to be sure, print out a snippet of the fixed area
const testIdx = reportsLogic.indexOf('fetchPatientDeathReport');
console.log(reportsLogic.substring(testIdx, testIdx + 300));

fs.writeFileSync('public/js/opd.js', originalOpd + '\n\n' + reportsLogic);
console.log("Successfully appended reports to opd.js");
