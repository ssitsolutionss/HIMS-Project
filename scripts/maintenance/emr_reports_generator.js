const fs = require('fs');

const opd = fs.readFileSync('public/opd.html', 'utf8');
const ipd = fs.readFileSync('public/ipd.html', 'utf8');

function extractModalsAsMap(html, ids) {
    let map = {};
    for (const id of ids) {
        let regex = new RegExp('<div[^>]*id="' + id + '"[^>]*class="modal-overlay"[^>]*>', 'i');
        let match = html.match(regex);
        let startIndex = match ? match.index : -1;
        
        if (startIndex === -1) {
            regex = new RegExp('<div[^>]*class="modal-overlay"[^>]*id="' + id + '"[^>]*>', 'i');
            match = html.match(regex);
            if (match) startIndex = match.index;
        }

        if (startIndex === -1) {
            console.log('Could not find: ' + id);
            continue;
        }
        
        let depth = 0;
        let endIndex = startIndex;
        
        // Find closing div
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
        
        let modalHtml = html.substring(startIndex, endIndex);
        
        // We want to strip the outer .modal-overlay wrapper, 
        // OR we can just inject it but remove absolute positioning and display: none.
        // Actually, replacing class="modal-overlay" with class="emr-active-report" is easiest.
        modalHtml = modalHtml.replace(/class="modal-overlay"/i, 'class="emr-active-report"');
        modalHtml = modalHtml.replace(/style="display:\s*none;?/ig, 'style="');
        
        // Replace closeWindow(...) with closeEMRReport()
        modalHtml = modalHtml.replace(/closeWindow\('[^']+'\)/g, 'closeEMRReport()');
        
        map[id] = modalHtml;
    }
    return map;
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
    'patientAvgRateReportWindow', 'patientMonthRateWindow', 'patientDeathReportWindow',
    'icdReportWindow', 'icdCensusReportWindow', 'diagnosisWiseReportWindow'
];

// Combine them
let templates = {};
Object.assign(templates, extractModalsAsMap(opd, opdIds));
Object.assign(templates, extractModalsAsMap(ipd, ipdIds));

// Special handling for missing ones if any
if (!templates['statisticsReportWindow']) {
    Object.assign(templates, extractModalsAsMap(opd, ['statisticsWindow']));
}

let jsCode = \
const emrReportTemplates = \;

let currentReport = null;

function destroyCurrentReport() {
    const container = document.getElementById('emrReportContainer');
    if (container) {
        container.innerHTML = '';
    }
    currentReport = null;
    document.getElementById('emrWatermark').style.display = 'flex';
}

function closeEMRReport() {
    destroyCurrentReport();
}

function openEMRReport(reportId) {
    destroyCurrentReport();
    
    document.getElementById('emrWatermark').style.display = 'none';
    const container = document.getElementById('emrReportContainer');
    
    // Fallbacks for naming mismatches
    if (reportId === 'statisticsReportWindow' && !emrReportTemplates[reportId]) {
        reportId = 'statisticsWindow';
    }
    
    if (emrReportTemplates[reportId]) {
        container.innerHTML = emrReportTemplates[reportId];
        currentReport = reportId;
        
        // Initialize dates to today
        const today = new Date().toISOString().split('T')[0];
        
        // Find all date inputs in the active report and set them to today
        const dateInputs = container.querySelectorAll('input[type="date"]');
        dateInputs.forEach(input => {
            if (!input.value) {
                input.value = today;
            }
        });
        
        // Auto-load data if function exists
        setTimeout(() => {
            // Check what fetch function corresponds to this report by looking at input handlers or standard names
            // For example, trigger the "Show" button automatically
            const showBtn = container.querySelector('.toolbar button[onclick^="fetch"]');
            if (showBtn) {
                // showBtn.click(); // optional: auto load
            }
        }, 100);
        
    } else {
        console.error('Template not found for ' + reportId);
        alert('Report module not found: ' + reportId);
    }
}
\;

fs.writeFileSync('public/js/emr_reports.js', jsCode);
console.log('emr_reports.js generated!');
