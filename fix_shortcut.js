const fs = require('fs');
let content = fs.readFileSync('public/js/opd.js', 'utf8');

const oldShortcut = "if (e.shiftKey && e.key.toLowerCase() === 'o') {";
const newShortcut = "if (e.shiftKey && e.key.toLowerCase() === 'a') {";

// Find the OPD BULK ENTRY AUTOMATION LOGIC block to restrict replacement
const bulkIdx = content.indexOf("OPD BULK ENTRY AUTOMATION LOGIC");
if (bulkIdx !== -1) {
    const afterBulk = content.substring(bulkIdx);
    if (afterBulk.includes(oldShortcut)) {
        const fixedAfterBulk = afterBulk.replace(oldShortcut, newShortcut);
        content = content.substring(0, bulkIdx) + fixedAfterBulk;
        console.log("Fixed Shift+A shortcut");
    } else {
        console.log("Could not find Shift+O shortcut in bulk block");
    }
} else {
    console.log("Could not find bulk block");
}

fs.writeFileSync('public/js/opd.js', content);
