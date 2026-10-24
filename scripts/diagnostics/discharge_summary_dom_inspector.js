const dsPath = fs.existsSync('public/Doctor/discharge_summary.html') ? 'public/Doctor/discharge_summary.html' : 'public/discharge_summary.html';
const html = fs.readFileSync(dsPath, 'utf8');
console.log('Total characters:', html.length);

// Extract form elements and IDs
const idMatches = [];
const regex = /id=["']([^"']+)["']/g;
let match;
while ((match = regex.exec(html)) !== null) {
    idMatches.push(match[1]);
}

console.log('Total IDs found:', idMatches.length);
console.log('Unique IDs:', [...new Set(idMatches)]);

// Find demo data function
const demoMatch = html.match(/function\s+fillDemoData[\s\S]*?}/);
if (demoMatch) {
    console.log('fillDemoData found: length =', demoMatch[0].length);
    console.log(demoMatch[0].substring(0, 300));
}
