const fs = require('fs');

let content = fs.readFileSync('public/js/opd.js', 'utf8');

// 1. Fix the syntax error in loadOPDPatientDeathReport
const badStart = "async function loadOPDPatientDeathReport() {";
const badEnd = "const result = await res.json();";

const startIdx = content.indexOf(badStart);
const endIdx = content.indexOf(badEnd, startIdx);

if (startIdx !== -1 && endIdx !== -1) {
    const fixedDeathReport = `async function fetchPatientDeathReport() {
    const fromDate = document.getElementById('pdw_from_date').value;
    const toDate = document.getElementById('pdw_to_date').value;
    
    if (!fromDate || !toDate) { alert("Please select both dates."); return; }
    if (fromDate > toDate) { alert("From Date cannot be greater than To Date."); return; }
    
    try {
        const res = await fetch(\`/api/reports/opd/patient-death?from_date=\${fromDate}&to_date=\${toDate}\`);
        `;
    content = content.substring(0, startIdx) + fixedDeathReport + content.substring(endIdx);
    console.log("Fixed syntax error");
} else {
    console.log("Could not find syntax error block");
}

// 2. Fix the Shift+O to Shift+A shortcut
const oldShortcut = `document.addEventListener('keydown', function(e) {
    if (e.shiftKey && e.key.toLowerCase() === 'o') {`;
const newShortcut = `document.addEventListener('keydown', function(e) {
    if (e.shiftKey && e.key.toLowerCase() === 'a') {`;

if (content.includes(oldShortcut)) {
    content = content.replace(oldShortcut, newShortcut);
    console.log("Fixed Shift+A shortcut");
} else {
    console.log("Could not find Shift+O shortcut");
    
    // Let's try replacing just the 'o' line if there are line ending differences
    const oldLine = "if (e.shiftKey && e.key.toLowerCase() === 'o') {";
    const newLine = "if (e.shiftKey && e.key.toLowerCase() === 'a') {";
    
    // Find the OPD BULK ENTRY AUTOMATION LOGIC block to restrict replacement
    const bulkIdx = content.indexOf("OPD BULK ENTRY AUTOMATION LOGIC");
    if (bulkIdx !== -1) {
        const afterBulk = content.substring(bulkIdx);
        if (afterBulk.includes(oldLine)) {
            const fixedAfterBulk = afterBulk.replace(oldLine, newLine);
            content = content.substring(0, bulkIdx) + fixedAfterBulk;
            console.log("Fixed Shift+A shortcut (fallback)");
        }
    }
}

fs.writeFileSync('public/js/opd.js', content);
console.log("All fixes applied");
