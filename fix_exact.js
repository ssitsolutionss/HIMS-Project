const fs = require('fs');

let content = fs.readFileSync('public/js/opd.js', 'utf8');

// The problematic block that throws the syntax error:
// }
// `);
//         const result = await res.json();

// We will find the EXACT string and replace it.
const badBlock = `}
\`);
        const result = await res.json();`;

const goodBlock = `        const result = await res.json();`;

if (content.includes(badBlock)) {
    content = content.replace(badBlock, goodBlock);
    console.log("Fixed backtick syntax error");
} else {
    // try with \r\n
    const badBlockCRLF = `}\r\n\`);\r\n        const result = await res.json();`;
    if (content.includes(badBlockCRLF)) {
        content = content.replace(badBlockCRLF, goodBlock);
        console.log("Fixed backtick syntax error (CRLF)");
    } else {
        console.log("Could not find backtick syntax error");
    }
}

// And also the shortcut:
const oldShortcut = `if (e.shiftKey && e.key.toLowerCase() === 'o') {`;
const newShortcut = `if (e.shiftKey && e.key.toLowerCase() === 'a') {`;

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
}

fs.writeFileSync('public/js/opd.js', content);
console.log("Done");
