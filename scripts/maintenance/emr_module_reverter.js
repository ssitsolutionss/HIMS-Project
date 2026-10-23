const fs = require('fs');

const opd = fs.readFileSync('public/opd.html', 'utf8');
const ipd = fs.readFileSync('public/ipd.html', 'utf8');

// Start from a fresh copy of opd.html
let emr = opd;

// Change title
emr = emr.replace('<title>Out Patient Department (OPD)</title>', '<title>Electronic Medical Record (EMR)</title>');

// Change header
emr = emr.replace('<i class="fa-solid fa-stethoscope" style="margin-right: 8px;"></i> OPD Module', '<i class="fa-solid fa-notes-medical" style="margin-right: 8px;"></i> EMR Module');
emr = emr.replace('<i class="fa-solid fa-stethoscope" style="color: #1565c0;"></i> Out Patient', '<i class="fa-solid fa-notes-medical" style="color: #1565c0;"></i> Out Patient');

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
        if (startIndex === -1) continue;
        let depth = 0;
        let endIndex = startIndex;
        let i = startIndex;
        while (i < html.length) {
            if (html.substring(i, i+4) === '<div') depth++;
            else if (html.substring(i, i+5) === '</div') {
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
    'mlcReportWindow', 'patientDeathReportWindow', 'statisticsReportWindow'
];
const ipdIds = [
    'dateWiseAdmissionReportWindow', 'departmentWiseAdmissionReportWindow', 'timeWiseAdmissionReportWindow',
    'maleFemaleAdmissionReportWindow', 'patientAdmitReportWindow', 'patientDischargeReportWindow',
    'departmentCensusReportWindow', 'departmentOccupancyReportWindow', 'wardOccupancyReportWindow',
    'patientAvgRateReportWindow', 'patientAvgRateWindow', 'patientMonthRateWindow', 'patientDeathReportWindow2',
    'icdReportWindow', 'icdCensusReportWindow', 'diagnosisWiseReportWindow'
];

const opdModals = extractModals(opd, opdIds);
const ipdModals = extractModals(ipd, ipdIds);
const statMatch = extractModals(opd, ['statisticsWindow']);

// Make sure we remove existing injected modals from opd (since we copied opd)
const opdBodyEnd = emr.indexOf('<!-- End of Workspace -->');
if (opdBodyEnd !== -1) {
    // Keep everything up to End of Workspace
    // Note: opd.html has its own modals. We will replace them.
    const opdModalsStart = emr.indexOf('<!-- 1. Register Receiving Modal -->');
    if (opdModalsStart !== -1) {
        emr = emr.substring(0, opdModalsStart) + 
    <!-- INJECTED OPD MODALS -->
    
    
    <!-- INJECTED IPD MODALS -->
    
    
    <script src="js/opd.js"></script>
    <script src="js/ipd.js"></script>
    <script src="js/emr.js"></script>
</body>
</html>;
    }
}

fs.writeFileSync('public/emr.html', emr);
console.log('emr.html reverted completely to IPD state');
