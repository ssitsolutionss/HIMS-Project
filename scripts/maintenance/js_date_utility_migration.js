const fs = require('fs');
const path = require('path');

const publicJsDir = path.join(__dirname, 'public', 'js');
const files = fs.readdirSync(publicJsDir).filter(f => f.endsWith('.js'));

const utilFunction = `
function formatGlobalDate(dateInput) {
    if (!dateInput) return '';
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return dateInput;
    return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
}
`;

for (const file of files) {
    const filePath = path.join(publicJsDir, file);
    let content = fs.readFileSync(filePath, 'utf8');
    let changed = false;

    if (!content.includes('function formatGlobalDate')) {
        content = utilFunction + '\n' + content;
        changed = true;
    }

    // Replace dateObj.toLocaleDateString('en-IN').replace(/\//g, '-')
    if (content.includes("toLocaleDateString('en-IN').replace(/\\//g, '-')")) {
        content = content.replace(/([a-zA-Z0-9_]+)\.toLocaleDateString\('en-IN'\)\.replace\(\/\\\\\/\/g, '-'\)/g, "formatGlobalDate($1)");
        changed = true;
    }
    
    // Some general toLocaleDateString() for presentation, e.g. in tables
    if (content.includes(".toLocaleDateString()")) {
        content = content.replace(/([a-zA-Z0-9_]+(?:\.admission_date|\.discharge_date)? ?\? ?new Date\([^)]+\) : '')\.toLocaleDateString\(\)/g, "formatGlobalDate($1)");
        content = content.replace(/new Date\(([^)]+)\)\.toLocaleDateString\(\)/g, "formatGlobalDate($1)");
        content = content.replace(/([a-zA-Z0-9_]+)\.toLocaleDateString\(\)/g, "formatGlobalDate($1)");
        changed = true;
    }
    
    // toLocaleString() inside ipd.js for presentation
    if (content.includes(".toLocaleString()")) {
        content = content.replace(/new Date\(([^)]+)\)\.toLocaleString\(\)/g, "formatGlobalDate($1)");
        changed = true;
    }

    if (changed) {
        fs.writeFileSync(filePath, content, 'utf8');
        console.log("Updated", file);
    }
}
