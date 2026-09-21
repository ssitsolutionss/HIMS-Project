const fs = require('fs');

const opd = fs.readFileSync('public/opd.html', 'utf8');
const ipd = fs.readFileSync('public/ipd.html', 'utf8');
let emr = fs.readFileSync('public/emr.html', 'utf8');

function extractModals(html, ids) {
    let result = '';
    for (const id of ids) {
        // Find <div id="id" class="modal-overlay"
        const regex = new RegExp(\<div id="\".*?class="modal-overlay".*?>\, 'i');
        const match = html.match(regex);
        if (!match) continue;
        
        let startIndex = match.index;
        let depth = 0;
        let endIndex = startIndex;
        
        // simple parsing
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

const opdIds = [
    'patientDetailReportWindow', 'departmentWiseReportWindow', 'newOldWiseReportWindow',
    'maleFemaleWiseReportWindow', 'areaWiseReportWindow', 'timeWiseReportWindow',
    'mlcReportWindow', 'patientDeathReportWindow', 'statisticsWindow', 'statisticsReportWindow'
];
const ipdIds = [
    'dateWiseAdmissionReportWindow', 'departmentWiseAdmissionReportWindow', 'timeWiseAdmissionReportWindow',
    'maleFemaleAdmissionReportWindow', 'patientAdmitReportWindow', 'patientDischargeReportWindow',
    'departmentCensusReportWindow', 'departmentOccupancyReportWindow', 'wardOccupancyReportWindow',
    'patientAvgRateWindow', 'patientMonthRateWindow', 'patientDeathReportWindow2',
    'icdReportWindow', 'icdCensusReportWindow', 'diagnosisWiseReportWindow'
];

const opdModals = extractModals(opd, opdIds);
const ipdModals = extractModals(ipd, ipdIds);

// Append to emr.html before </body>
emr = emr.replace('</body>', \
    <!-- INJECTED OPD MODALS -->
    \
    <!-- INJECTED IPD MODALS -->
    \
    
    <script src="js/opd.js"></script>
    <script src="js/ipd.js"></script>
</body>\);

fs.writeFileSync('public/emr.html', emr);
console.log('Modals injected!');
