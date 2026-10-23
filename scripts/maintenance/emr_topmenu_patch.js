const fs = require('fs');
let emr = fs.readFileSync('public/emr.html', 'utf8');

const startIdx = emr.indexOf('<div class="top-menu">');
const endIdx = emr.indexOf('<!-- Main Workspace -->');

let newMenu =     <div class="top-menu">
        <div class="menu-item dropdown">
            <i class="fa-solid fa-folder"></i> File
            <div class="dropdown-content">
                <a href="#">Setup</a>
                <a href="#">Print</a>
                <a href="login.html">Exit</a>
            </div>
        </div>
        <span class="menu-separator" style="color:#aaa; display:flex; align-items:center; padding: 0 5px;">|</span>
        <div class="menu-item dropdown">
            <i class="fa-solid fa-file-medical"></i> Out Patient
            <div class="dropdown-content">
                <div onclick="openWindow('patientDetailReportWindow', 'Patient Detail Report')">Patient Detail Report</div>
                <div onclick="openWindow('departmentWiseReportWindow', 'Department Wise Report')">Department Wise Report</div>
                <div onclick="openWindow('newOldWiseReportWindow', 'New/Old Wise Report')">New/Old Wise Report</div>
                <div onclick="openWindow('maleFemaleWiseReportWindow', 'Male/Female Wise Report')">Male/Female Wise Report</div>
                <div onclick="openWindow('areaWiseReportWindow', 'Area Wise Report')">Area Wise Report</div>
                <div onclick="openWindow('timeWiseReportWindow', 'Time Wise Report')">Time Wise Report</div>
                <div onclick="openWindow('mlcReportWindow', 'MLC Report')">MLC Report</div>
                <div onclick="openWindow('patientDeathReportWindow', 'Patient Death Report')">Patient Death Report</div>
                <div onclick="openWindow('statisticsWindow', 'Outdoor Statistics Report')">Statistics Report</div>
            </div>
        </div>
        <span class="menu-separator" style="color:#aaa; display:flex; align-items:center; padding: 0 5px;">|</span>
        <div class="menu-item dropdown">
            <i class="fa-solid fa-bed-pulse"></i> In Patient
            <div class="dropdown-content">
                <div onclick="openWindow('dateWiseAdmissionReportWindow', 'Date Wise Admission')">Date Wise Admission</div>
                <div onclick="openWindow('departmentWiseAdmissionReportWindow', 'Department Wise Admission')">Department Wise Admission</div>
                <div onclick="openWindow('timeWiseAdmissionReportWindow', 'Time Wise Admission')">Time Wise Admission</div>
                <div onclick="openWindow('maleFemaleAdmissionReportWindow', 'Male/Female Admission')">Male/Female Admission</div>
                <div onclick="openWindow('patientAdmitReportWindow', 'Patient Admit Report')">Patient Admit Report</div>
                <div onclick="openWindow('patientDischargeReportWindow', 'Patient Discharge')">Patient Discharge</div>
                <div onclick="openWindow('departmentCensusReportWindow', 'Department Census Report')">Department Census Report</div>
                <div onclick="openWindow('departmentOccupancyReportWindow', 'Department Occupancy Rate')">Department Occupancy Rate</div>
                <div onclick="openWindow('wardOccupancyReportWindow', 'Ward/Bed Occupancy Rate')">Ward/Bed Occupancy Rate</div>
                <div onclick="openWindow('patientAvgRateReportWindow', 'Patient Avg Rate')">Patient Avg Rate</div>
                <div onclick="openWindow('patientMonthRateWindow', 'Patient Month Rate')">Patient Month Rate</div>
                <div onclick="openWindow('patientDeathReportWindow2', 'Patient Death Report')">Patient Death Report</div>
                <div onclick="openWindow('icdReportWindow', 'ICD Report')">ICD Report</div>
                <div onclick="openWindow('icdCensusReportWindow', 'ICD Census Report')">ICD Census Report</div>
                <div onclick="openWindow('diagnosisWiseReportWindow', 'Diagnosis Wise Report')">Diagnosis Wise Report</div>
            </div>
        </div>
        <span class="menu-separator" style="color:#aaa; display:flex; align-items:center; padding: 0 5px;">|</span>
        <div class="menu-item dropdown">
            <i class="fa-solid fa-flask"></i> Laboratory
            <div class="dropdown-content">
                <div onclick="alert('Laboratory reporting coming soon')">Lab Reports</div>
            </div>
        </div>
        <div style="flex-grow: 1;"></div>
        <div class="menu-item" onclick="window.location.href='dashboard.html'" style="color: red; font-weight: bold;">
            <i class="fa-solid fa-xmark"></i> Close EMR
        </div>
    </div>
;

if (startIdx !== -1 && endIdx !== -1) {
    emr = emr.substring(0, startIdx) + newMenu + '\n    ' + emr.substring(endIdx);
    fs.writeFileSync('public/emr.html', emr);
    console.log("emr.html top menu replaced.");
} else {
    console.log("Could not find boundaries.");
}
