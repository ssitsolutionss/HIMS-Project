const fs = require('fs');

function checkIdsMatch(jsFile, htmlFile) {
    const js = fs.readFileSync(jsFile, 'utf8');
    const html = fs.readFileSync(htmlFile, 'utf8');

    const htmlIds = new Set();
    const htmlRegex = /id=["']([^"']+)["']/g;
    let m;
    while ((m = htmlRegex.exec(html)) !== null) {
        htmlIds.add(m[1]);
    }

    const jsIds = new Set();
    const jsRegex = /getElementById\(["']([^"']+)["']\)/g;
    while ((m = jsRegex.exec(js)) !== null) {
        jsIds.add(m[1]);
    }

    const missing = [];
    for (const id of jsIds) {
        if (!htmlIds.has(id)) {
            missing.push(id);
        }
    }

    console.log(`=== ${jsFile} vs ${htmlFile} ===`);
    console.log('Total IDs referenced in JS:', jsIds.size);
    console.log('Missing IDs in HTML:', missing.length);
    if (missing.length > 0) {
        console.log('Missing list:', missing);
    }
}

checkIdsMatch('public/js/doctor.js', 'public/doctor.html');
const dsPath = fs.existsSync('public/Doctor/discharge_summary.html') ? 'public/Doctor/discharge_summary.html' : 'public/discharge_summary.html';
checkIdsMatch(dsPath, dsPath);

// For ipd.js, check discharge-related IDs
const ipdJs = fs.readFileSync('public/js/ipd.js', 'utf8');
const ipdHtml = fs.readFileSync('public/ipd.html', 'utf8');
const htmlIds = new Set();
const htmlRegex = /id=["']([^"']+)["']/g;
let m;
while ((m = htmlRegex.exec(ipdHtml)) !== null) {
    htmlIds.add(m[1]);
}
const daJsIds = new Set();
const daJsRegex = /getElementById\(["'](d_[^"']+|da[^"']+|slip[^"']+|viewDischarge[^"']+|discharge[^"']+)["']\)/g;
while ((m = daJsRegex.exec(ipdJs)) !== null) {
    daJsIds.add(m[1]);
}
const daMissing = [];
for (const id of daJsIds) {
    if (!htmlIds.has(id)) {
        daMissing.push(id);
    }
}
console.log('=== Discharge-related IDs in public/js/ipd.js vs public/ipd.html ===');
console.log('Total discharge IDs in ipd.js:', daJsIds.size);
console.log('Missing in ipd.html:', daMissing.length, daMissing);
