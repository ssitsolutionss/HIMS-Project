const fs = require('fs');

const opd = fs.readFileSync('public/opd.html', 'utf8');

// Replace title
let emr = opd.replace('<title>Out Patient Department (OPD)</title>', '<title>Electronic Medical Record (EMR)</title>');

// Replace header
emr = emr.replace('<i class="fa-solid fa-stethoscope" style="margin-right: 8px;"></i> OPD Module', '<i class="fa-solid fa-notes-medical" style="margin-right: 8px;"></i> EMR Module');

// Dropdowns - replace the EMR specific ones.
// In Out Patient:
let outPatientDropdown = 
              <div class="dropdown-content">
                  <div onclick="openEMRReport('patientDetailReportWindow')">Patient Detail Report</div>
                  <div onclick="openEMRReport('departmentWiseReportWindow')">Department Wise Report</div>
                  <div onclick="openEMRReport('newOldWiseReportWindow')">New/Old Wise Report</div>
                  <div onclick="openEMRReport('maleFemaleWiseReportWindow')">Male/Female Wise Report</div>
                  <div onclick="openEMRReport('areaWiseReportWindow')">Area Wise Report</div>
                  <div onclick="openEMRReport('timeWiseReportWindow')">Time Wise Report</div>
                  <div onclick="openEMRReport('mlcReportWindow')">MLC Report</div>
                  <div onclick="openEMRReport('patientDeathReportWindow')">Patient Death Report</div>
                  <div onclick="openEMRReport('statisticsReportWindow')">Statistics Report</div>
              </div>
;

let inPatientDropdown = 
              <div class="dropdown-content">
                  <div onclick="openEMRReport('dateWiseAdmissionReportWindow')">Date Wise Admission</div>
                  <div onclick="openEMRReport('departmentWiseAdmissionReportWindow')">Department Wise Admission</div>
                  <div onclick="openEMRReport('timeWiseAdmissionReportWindow')">Time Wise Admission</div>
                  <div onclick="openEMRReport('maleFemaleAdmissionReportWindow')">Male/Female Admission</div>
                  <div onclick="openEMRReport('patientAdmitReportWindow')">Patient Admit Report</div>
                  <div onclick="openEMRReport('patientDischargeReportWindow')">Patient Discharge</div>
                  <div onclick="openEMRReport('departmentCensusReportWindow')">Department Census Report</div>
                  <div onclick="openEMRReport('departmentOccupancyReportWindow')">Department Occupancy Rate</div>
                  <div onclick="openEMRReport('wardOccupancyReportWindow')">Ward/Bed Occupancy Rate</div>
                  <div onclick="openEMRReport('patientAvgRateReportWindow')">Patient Avg Rate</div>
                  <div onclick="openEMRReport('patientMonthRateWindow')">Patient Month Rate</div>
                  <div onclick="openEMRReport('patientDeathReportWindow2')">Patient Death Report</div>
                  <div onclick="openEMRReport('icdReportWindow')">ICD Report</div>
                  <div onclick="openEMRReport('icdCensusReportWindow')">ICD Census Report</div>
                  <div onclick="openEMRReport('diagnosisWiseReportWindow')">Diagnosis Wise Report</div>
              </div>
;

// Replace Out Patient dropdown
let opdStartIndex = emr.indexOf('<i class="fa-solid fa-stethoscope" style="color: #1565c0;"></i> Out Patient');
let opdEndIndex = emr.indexOf('<span class="menu-separator">|</span>', opdStartIndex);
let opdPart = emr.substring(opdStartIndex, opdEndIndex);
let newOpdPart = '<i class="fa-solid fa-stethoscope" style="color: #1565c0;"></i> Out Patient\n' + outPatientDropdown + '          </div>\n          ';
emr = emr.replace(opdPart, newOpdPart);

// Replace In Patient dropdown
let ipdStartIndex = emr.indexOf('<i class="fa-solid fa-bed-pulse" style="color: #1565c0;"></i> In Patient');
let ipdEndIndex = emr.indexOf('<span class="menu-separator">|</span>', ipdStartIndex);
let ipdPart = emr.substring(ipdStartIndex, ipdEndIndex);
let newIpdPart = '<i class="fa-solid fa-bed-pulse" style="color: #1565c0;"></i> In Patient\n' + inPatientDropdown + '          </div>\n          ';
emr = emr.replace(ipdPart, newIpdPart);

// Replace workspace content
let wsStart = emr.indexOf('<!-- Workspace -->');
let wsEnd = emr.indexOf('<!-- Footer Status Bar -->');

let newWs = <!-- Workspace -->
      <div class="workspace">
          <div class="watermark" id="emrWatermark">
              <i class="fa-solid fa-notes-medical" style="font-size: 4rem; display: block; margin-bottom: 10px;"></i>
              Electronic Medical Record (EMR)
          </div>
          <div id="emrReportContainer" style="width: 100%; height: 100%; display: flex; flex-direction: column;"></div>
      </div>
      
      <!-- Scripts -->
      <script src="js/emr_reports.js"></script>
      <script src="js/opd.js"></script>
      <script src="js/ipd.js"></script>
      <script src="js/emr.js"></script>
      
      ;

emr = emr.substring(0, wsStart) + newWs + emr.substring(wsEnd);

fs.writeFileSync('public/emr.html', emr);
console.log('emr.html reconstructed!');
