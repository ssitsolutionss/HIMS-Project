const fs = require('fs');
let content = fs.readFileSync('public/js/ipd.js', 'utf8');

// Insert formatter function
const formatterCode = `
function formatIpdDateTime(dtStr) {
    if (!dtStr) return '';
    // Expected format from sqlite: YYYY-MM-DD HH:MM:SS
    const parts = dtStr.split(/[- :T]/);
    if (parts.length >= 3) {
        const year = parts[0];
        const month = parts[1];
        const day = parts[2];
        if (parts.length >= 6) {
            let h = parseInt(parts[3], 10);
            const m = parts[4];
            const s = parts[5];
            const ampm = h >= 12 ? 'PM' : 'AM';
            h = h % 12;
            if (h === 0) h = 12;
            const hStr = h.toString().padStart(2, '0');
            return \`\${day}/\${month}/\${year} \${hStr}:\${m}:\${s} \${ampm}\`;
        } else {
            return \`\${day}/\${month}/\${year}\`;
        }
    }
    return dtStr;
}
`;

if (!content.includes('function formatIpdDateTime')) {
    content = formatterCode + content;
}

// Replace the substring logic
content = content.replace(/\$\{\(r\.adm_date_time \|\| ''\)\.replace\('T', ' '\)\.substring\(0, 16\)\}/g, '${formatIpdDateTime(r.adm_date_time)}');

fs.writeFileSync('public/js/ipd.js', content, 'utf8');
console.log('Updated ipd.js successfully.');
