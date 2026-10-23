const fs = require('fs');
const ipd = fs.readFileSync('public/ipd.html', 'utf8');
let emr = fs.readFileSync('public/emr.html', 'utf8');

function extractModals(html, ids) {
    let result = '';
    for (const id of ids) {
        const regex = new RegExp('<div[^>]*id="' + id + '"[^>]*class="modal-overlay"[^>]*>', 'i');
        const match = html.match(regex);
        let startIndex = match ? match.index : -1;
        if (startIndex === -1) {
            const regex2 = new RegExp('<div[^>]*class="modal-overlay"[^>]*id="' + id + '"[^>]*>', 'i');
            const match2 = html.match(regex2);
            if (match2) startIndex = match2.index;
        }
        if (startIndex === -1) { continue; }
        let depth = 0;
        let endIndex = startIndex;
        let i = startIndex;
        while (i < html.length) {
            if (html.substring(i, i+4) === '<div') {
                depth++;
            } else if (html.substring(i, i+5) === '</div') {
                depth--;
                if (depth === 0) {
                    endIndex = i + 6;
                    break;
                }
            }
            i++;
        }
        result += html.substring(startIndex, endIndex) + '\n\n';
    }
    return result;
}

const missingIds = ['patientAvgRateReportWindow', 'patientDeathReportWindow'];
const missingModals = extractModals(ipd, missingIds);

emr = emr.replace('<!-- INJECTED IPD MODALS -->', '<!-- INJECTED IPD MODALS -->\n' + missingModals);
fs.writeFileSync('public/emr.html', emr);
console.log('Missing injected!');
