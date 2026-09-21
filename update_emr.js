const fs = require('fs');

let emr = fs.readFileSync('public/emr.html', 'utf8');

// 1. Remove the injected modals
let startIndex = emr.indexOf('<!-- INJECTED OPD MODALS -->');
let endIndex = emr.indexOf('<script src="js/opd.js"></script>');
if (startIndex !== -1 && endIndex !== -1) {
    emr = emr.substring(0, startIndex) + '\n    ' + emr.substring(endIndex);
}

// 2. Add id="emrWatermark" and id="emrReportContainer"
emr = emr.replace('<div class="watermark">', '<div class="watermark" id="emrWatermark">\n          <i class="fa-solid fa-notes-medical" style="font-size: 4rem; display: block; margin-bottom: 10px;"></i>\n          Electronic Medical Record (EMR)\n      </div>\n      <div id="emrReportContainer" style="width: 100%; height: 100%; display: flex; flex-direction: column;"></div>\n      <!--');
emr = emr.replace(/Electronic Medical Record \(EMR\)[\s\S]*?<\/div>[\s\S]*?<!--/, '');

// 3. Add script tag for emr_reports.js
emr = emr.replace('<script src="js/emr.js"></script>', '<script src="js/emr_reports.js"></script>\n    <script src="js/emr.js"></script>');

// 4. Update onclicks
// OPD
emr = emr.replace(/openWindow\('([^']+)',\s*'[^']+'\)/g, "openEMRReport('')");
// IPD
emr = emr.replace(/openDateWiseAdmissionReport\(\)/g, "openEMRReport('dateWiseAdmissionReportWindow')");
emr = emr.replace(/openDepartmentWiseAdmissionReport\(\)/g, "openEMRReport('departmentWiseAdmissionReportWindow')");
emr = emr.replace(/openTimeWiseAdmissionReport\(\)/g, "openEMRReport('timeWiseAdmissionReportWindow')");
emr = emr.replace(/openMaleFemaleAdmissionReport\(\)/g, "openEMRReport('maleFemaleAdmissionReportWindow')");
emr = emr.replace(/openPatientAdmitReport\(\)/g, "openEMRReport('patientAdmitReportWindow')");
emr = emr.replace(/openPatientDischargeReport\(\)/g, "openEMRReport('patientDischargeReportWindow')");
emr = emr.replace(/openDepartmentCensusReport\(\)/g, "openEMRReport('departmentCensusReportWindow')");
emr = emr.replace(/openDepartmentOccupancyReport\(\)/g, "openEMRReport('departmentOccupancyReportWindow')");
emr = emr.replace(/openWardOccupancyReport\(\)/g, "openEMRReport('wardOccupancyReportWindow')");
emr = emr.replace(/openPatientAvgRateReport\(\)/g, "openEMRReport('patientAvgRateReportWindow')");
emr = emr.replace(/openPatientMonthRateReport\(\)/g, "openEMRReport('patientMonthRateWindow')");
emr = emr.replace(/openPatientDeathReport\(\)/g, "openEMRReport('patientDeathReportWindow2')");
emr = emr.replace(/openIcdReport\(\)/g, "openEMRReport('icdReportWindow')");
emr = emr.replace(/openIcdCensusReport\(\)/g, "openEMRReport('icdCensusReportWindow')");
emr = emr.replace(/openDiagnosisWiseReport\(\)/g, "openEMRReport('diagnosisWiseReportWindow')");

fs.writeFileSync('public/emr.html', emr);
console.log('emr.html updated!');
