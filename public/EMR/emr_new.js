
function formatGlobalDate(dateInput) {
    if (!dateInput) return '';
    if (window.GlobalDateUtils && typeof window.GlobalDateUtils.formatDate === 'function') {
        const res = window.GlobalDateUtils.formatDate(dateInput);
        return res === 'INVALID DATE' ? dateInput : res;
    }
    const clean = String(dateInput).trim().split('T')[0].split(' ')[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
        const p = clean.split('-');
        return `${p[2]}-${p[1]}-${p[0]}`;
    }
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return dateInput;
    return String(d.getDate()).padStart(2, '0') + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + d.getFullYear();
}

// EMR Frontend Logic for 4 Sub-modules

function openEMRWindow(id) {
    const target = document.getElementById(id);
    if (!target) return;
    
    // Multi-Window Architecture: Do not close other open windows!
    if (window.HimsWindowManager) {
        window.HimsWindowManager.open(id, {
            title: target.querySelector('.window-title, .emr-modal-header h3, h3, span') ? target.querySelector('.window-title, .emr-modal-header h3, h3, span').innerText.trim() : id,
            defaultWidth: 960,
            defaultHeight: 550
        });
    } else {
        target.style.display = 'block';
    }
}

function closeEMRWindow(id) {
    if (window.HimsWindowManager) {
        window.HimsWindowManager.close(id);
    }
    if (window.HimsPageStateManager) {
        window.HimsPageStateManager.trackModalClose(id);
    }
    const target = document.getElementById(id);
    if (target) {
        target.style.display = 'none';
    }
}

// Ensure patient search hits the backend API or finds from IPD admissions
async function searchPatientForEMR(modulePrefix) {
    const searchInput = document.getElementById(modulePrefix + '_search_ipd');
    const ipdOrUhid = searchInput.value.trim();
    
    if (!ipdOrUhid) {
        alert("Please enter IPD No. / UHID");
        return;
    }
    
    try {
        const response = await fetch(`/api/search-patient?q=${encodeURIComponent(ipdOrUhid)}`);
        const data = await response.json();
        
        if (data.success && data.patient) {
            const p = data.patient;
            
            // Populate fields dynamically based on the prefix (icd_, icmp_, mlc_)
            if(document.getElementById(modulePrefix + '_crno')) document.getElementById(modulePrefix + '_crno').value = p.uhid || '';
            if(document.getElementById(modulePrefix + '_name')) document.getElementById(modulePrefix + '_name').value = p.patient_name || '';
            if(document.getElementById(modulePrefix + '_age')) document.getElementById(modulePrefix + '_age').value = (p.age ? p.age + ' ' + (p.age_unit || 'Yrs') : '');
            if(document.getElementById(modulePrefix + '_sex')) document.getElementById(modulePrefix + '_sex').value = p.gender || '';
            if(document.getElementById(modulePrefix + '_guardian')) document.getElementById(modulePrefix + '_guardian').value = p.guardian_name || '';
            
            // For IPD specific fields (simulate for now if api doesn't return them directly)
            if(document.getElementById(modulePrefix + '_adm_date')) document.getElementById(modulePrefix + '_adm_date').value = p.admission_date ? p.admission_date.split('T')[0] : '';
            if(document.getElementById(modulePrefix + '_dis_date')) document.getElementById(modulePrefix + '_dis_date').value = p.discharge_date ? p.discharge_date.split('T')[0] : '';
            if(document.getElementById(modulePrefix + '_dis_status')) document.getElementById(modulePrefix + '_dis_status').value = p.discharge_status || 'Admitted';
            
            if(document.getElementById(modulePrefix + '_pid')) document.getElementById(modulePrefix + '_pid').value = p.uhid || '';
            
        } else {
            alert("Patient/IPD record not found.");
        }
    } catch (err) {
        console.error(err);
        alert("Error searching patient.");
    }
}

// Register Receiving
async function saveRegisterReceiving(e) {
    e.preventDefault();
    const data = {
        department: document.getElementById('rr_department').value,
        register_name: document.getElementById('rr_name').value,
        register_type: document.getElementById('rr_type').value,
        register_code: document.getElementById('rr_code').value,
        from_page: document.getElementById('rr_from_page').value,
        to_page: document.getElementById('rr_to_page').value,
        start_date: document.getElementById('rr_start_date').value,
        end_date: document.getElementById('rr_end_date').value,
        submit_by: document.getElementById('rr_submit_by').value,
        received_by: document.getElementById('rr_received_by').value,
        condition: document.getElementById('rr_condition').value,
        rack_no: document.getElementById('rr_rack_no').value,
        part_no: document.getElementById('rr_part_no').value,
        remark: document.getElementById('rr_remark').value
    };
    
    try {
        const response = await fetch('/api/emr/register-receiving', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        const result = await response.json();
        if (result.success) {
            alert("Register receiving saved successfully!");
            document.getElementById('frmRegisterReceiving').reset();
            closeEMRWindow('registerReceivingWindow');
        } else {
            alert("Error: " + result.error);
        }
    } catch (err) {
        alert("Server error");
    }
}

// ICD Grid Logic
let icdList = [];
function addICDEntry() {
    const diag = document.getElementById('icd_final_diag').value;
    const code = document.getElementById('icd_code').value;
    
    if(!diag) {
        alert("Please select Final Diagnosis.");
        return;
    }
    
    icdList.push({ diagnosis: diag, code: code });
    renderICDGrid();
}

function removeICD(index) {
    icdList.splice(index, 1);
    renderICDGrid();
}

function renderICDGrid() {
    const tbody = document.querySelector('#icdGrid tbody');
    tbody.innerHTML = '';
    icdList.forEach((item, index) => {
        tbody.innerHTML += `
            <tr>
                <td>${index + 1}</td>
                <td>${item.diagnosis}</td>
                <td>${item.code}</td>
                <td><button type="button" class="emr-btn emr-btn-close" onclick="removeICD(${index})"><i class="fa-solid fa-trash"></i></button></td>
            </tr>
        `;
    });
}

async function saveICDEntries() {
    const ipd = document.getElementById('icd_search_ipd').value;
    if(!ipd || !document.getElementById('icd_crno').value) {
        alert("Please search and load a valid patient IPD No.");
        return;
    }
    
    if(icdList.length === 0) {
        alert("Please add at least one ICD diagnosis.");
        return;
    }
    
    try {
        const response = await fetch('/api/emr/icd-diagnosis', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ipd_number: ipd, diagnoses: icdList.map(i => ({ final_diagnosis: i.diagnosis, icd_code: i.code })) })
        });
        const result = await response.json();
        if (result.success) {
            alert("ICD Diagnosis saved successfully!");
            icdList = [];
            renderICDGrid();
            closeEMRWindow('icdDiagnosisWindow');
        } else {
            alert("Error: " + result.error);
        }
    } catch(err) {
        alert("Server error");
    }
}

// ICMP Grid Logic
let icmpList = [];
function addICMPEntry() {
    const sel = document.getElementById('icmp_code_sel');
    const code = sel.value;
    const desc = sel.options[sel.selectedIndex].text.split(' - ')[1] || '';
    
    if(!code) {
        alert("Please select ICMP Code.");
        return;
    }
    
    icmpList.push({ code: code, description: desc });
    renderICMPGrid();
}

function removeICMP(index) {
    icmpList.splice(index, 1);
    renderICMPGrid();
}

function renderICMPGrid() {
    const tbody = document.querySelector('#icmpGrid tbody');
    tbody.innerHTML = '';
    icmpList.forEach((item, index) => {
        tbody.innerHTML += `
            <tr>
                <td>${index + 1}</td>
                <td>${item.code}</td>
                <td>${item.description}</td>
                <td><button type="button" class="emr-btn emr-btn-close" onclick="removeICMP(${index})"><i class="fa-solid fa-trash"></i></button></td>
            </tr>
        `;
    });
}

async function saveICMPEntries() {
    const ipd = document.getElementById('icmp_search_ipd').value;
    if(!ipd || !document.getElementById('icmp_crno').value) {
        alert("Please search and load a valid patient IPD No.");
        return;
    }
    
    if(icmpList.length === 0) {
        alert("Please add at least one ICMP code.");
        return;
    }
    
    try {
        const response = await fetch('/api/emr/icmp-code', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ipd_number: ipd, codes: icmpList.map(i => ({ icmp_code: i.code, description: i.description })) })
        });
        const result = await response.json();
        if (result.success) {
            alert("ICMP Codes saved successfully!");
            icmpList = [];
            renderICMPGrid();
            closeEMRWindow('icmpCodeWindow');
        } else {
            alert("Error: " + result.error);
        }
    } catch(err) {
        alert("Server error");
    }
}


// MLC Entry Logic
async function saveMLCEntry(e) {
    e.preventDefault();
    const uhid = document.getElementById('mlc_crno').value;
    if(!uhid) {
        alert("Patient record not found. Please search first.");
        return;
    }
    
    const data = {
        uhid: uhid,
        mlc_no: document.getElementById('mlc_no').value,
        pi_no: document.getElementById('mlc_pi_no').value,
        mlc_doctor_id: document.getElementById('mlc_doctor_id').value
    };
    
    try {
        const response = await fetch('/api/emr/mlc', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });
        const result = await response.json();
        if (result.success) {
            alert("MLC Entry saved successfully!");
            document.getElementById('frmMlcEntry').reset();
            closeEMRWindow('mlcEntryWindow');
        } else {
            alert("Error: " + result.error);
        }
    } catch(err) {
        alert("Server error");
    }
}

// Initialization
document.addEventListener('DOMContentLoaded', async () => {
    // Populate doctors and departments
    try {
        const docRes = await fetch('/api/doctors');
        const docData = await docRes.json();
        const mlcDoc = document.getElementById('mlc_doctor_id');
        if(docData.success && mlcDoc) {
            docData.doctors.forEach(d => {
                mlcDoc.innerHTML += `<option value="${d.id}">${d.name}</option>`;
            });
        }
        
        const depRes = await fetch('/api/departments');
        const depData = await depRes.json();
        const rrDep = document.getElementById('rr_department');
        if(depData.success && rrDep) {
            depData.departments.forEach(d => {
                rrDep.innerHTML += `<option value="${d.name}">${d.name}</option>`;
            });
        }
    
        const dwrDep = document.getElementById('dwr_department');
        if(depData.success && dwrDep) {
            depData.departments.forEach(d => {
                dwrDep.innerHTML += `<option value="${d.id}">${d.name}</option>`;
            });
        }
} catch(e) {}
});

// ==========================================
// Patient Detail Report Logic
// ==========================================

async function loadPatientDetailReport() {
    const fromDate = document.getElementById('pdr_from_date').value;
    const toDate = document.getElementById('pdr_to_date').value;
    
    if (!fromDate || !toDate) {
        alert("Please select both From Date and To Date.");
        return;
    }
    
    try {
        const response = await fetch(`/api/patient_detail_report?from_date=${fromDate}&to_date=${toDate}`);
        const result = await response.json();
        
        const tbody = document.getElementById('pdr_tbody');
        const countSpan = document.getElementById('pdr_total_count');
        
        tbody.innerHTML = '';
        
        if (result.success && result.data) {
            countSpan.innerText = result.data.length;
            
            result.data.forEach((row, index) => {
                const age = row.age ? (row.age + ' ' + (row.age_unit || 'Yrs')) : '-';
                const pName = (row.name_title ? row.name_title + ' ' : '') + (row.patient_name || '-');
                const gName = (row.guardian_relation ? row.guardian_relation + ' ' : '') + (row.guardian_name || '-');
                const address = (row.address ? row.address + ' ' : '') + (row.city || '');
                
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.cr_no || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${pName}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${age}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.sex || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${gName}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${address || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.unit || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.type || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.mobile_no || '-'}</td>
                `;
                tbody.appendChild(tr);
            });
            
        } else {
            countSpan.innerText = '0';
            console.error("Error loading report data");
        }
    } catch (e) {
        console.error(e);
        document.getElementById('pdr_total_count').innerText = '0';
    }
}

function printPatientDetailReport() {
    const fromDate = document.getElementById('pdr_from_date').value;
    const toDate = document.getElementById('pdr_to_date').value;
    const count = document.getElementById('pdr_total_count').innerText;
    
    // Create a new window for printing
    const printWindow = window.open('', '', 'height=600,width=800');
    const tableHTML = document.getElementById('pdr_printable_area').innerHTML;
    
    const html = `
    <html>
    <head>
        <title>Patient Detail Report</title>
        <style>
            body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 20px; }
            h2 { text-align: center; margin-bottom: 5px; }
            .meta { text-align: center; margin-bottom: 20px; font-size: 14px; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; }
            th, td { border: 1px solid #000; padding: 5px; text-align: left; }
            th { background-color: #f2f2f2; }
            @media print {
                @page { margin: 1cm; size: landscape; }
                body { padding: 0; }
            }
        </style>
    </head>
    <body>
        <h2>Patient Detail Report</h2>
        <div class="meta">
            From Date: <b>${fromDate}</b> &nbsp;&nbsp;&nbsp; To Date: <b>${toDate}</b> <br>
            Total No. of Patient: <b>${count}</b>
        </div>
        ${tableHTML}
    </body>
    </html>
    `;
    
    printWindow.document.write(html);
    printWindow.document.close();
    
    printWindow.onload = function() {
        printWindow.focus();
        printWindow.print();
        printWindow.close();
    };
}

// Set default dates when opening the report
document.addEventListener('DOMContentLoaded', () => {
    // If we want to set today's date automatically
    const today = new Date().toISOString().split('T')[0];
    const fromEl = document.getElementById('pdr_from_date');
    const toEl = document.getElementById('pdr_to_date');
    if(fromEl) fromEl.value = today;
    if(toEl) toEl.value = today;

    const dwrFromEl = document.getElementById('dwr_from_date');
    const dwrToEl = document.getElementById('dwr_to_date');
    if(dwrFromEl) dwrFromEl.value = today;
    if(dwrToEl) dwrToEl.value = today;

    const nowrFromEl = document.getElementById('nowr_from_date');
    const nowrToEl = document.getElementById('nowr_to_date');
    if(nowrFromEl) nowrFromEl.value = today;
    if(nowrToEl) nowrToEl.value = today;

    const mfwrFromEl = document.getElementById('mfwr_from_date');
    const mfwrToEl = document.getElementById('mfwr_to_date');
    if(mfwrFromEl) mfwrFromEl.value = today;
    if(mfwrToEl) mfwrToEl.value = today;

    const twrFromEl = document.getElementById('twr_from_date');
    const twrToEl = document.getElementById('twr_to_date');
    if(twrFromEl) twrFromEl.value = today;
    if(twrToEl) twrToEl.value = today;

    const mlcFromEl = document.getElementById('mlc_from_date');
    const mlcToEl = document.getElementById('mlc_to_date');
    if(mlcFromEl) mlcFromEl.value = today;
    if(mlcToEl) mlcToEl.value = today;

    const statFromEl = document.getElementById('stat_from_date');
    const statToEl = document.getElementById('stat_to_date');
    if(statFromEl) statFromEl.value = today;
    if(statToEl) statToEl.value = today;

    const ipdDateFrom = document.getElementById('ipd_date_from');
    const ipdDateTo = document.getElementById('ipd_date_to');
    if(ipdDateFrom) ipdDateFrom.value = today;
    if(ipdDateTo) ipdDateTo.value = today;
    
    const ipdDeptFrom = document.getElementById('ipd_dept_from');
    const ipdDeptTo = document.getElementById('ipd_dept_to');
    if(ipdDeptFrom) ipdDeptFrom.value = today;
    if(ipdDeptTo) ipdDeptTo.value = today;
    
    const ipdTimeFrom = document.getElementById('ipd_time_from');
    const ipdTimeTo = document.getElementById('ipd_time_to');
    if(ipdTimeFrom) ipdTimeFrom.value = today;
    if(ipdTimeTo) ipdTimeTo.value = today;
    
    const ipdMfFrom = document.getElementById('ipd_mf_from');
    const ipdMfTo = document.getElementById('ipd_mf_to');
    if(ipdMfFrom) ipdMfFrom.value = today;
    if(ipdMfTo) ipdMfTo.value = today;
    
    const ipdAdmitFrom = document.getElementById('ipd_admit_from');
    const ipdAdmitTo = document.getElementById('ipd_admit_to');
    if(ipdAdmitFrom) ipdAdmitFrom.value = today;
    if(ipdAdmitTo) ipdAdmitTo.value = today;
    
    const ipdDischargeFrom = document.getElementById('ipd_discharge_from');
    const ipdDischargeTo = document.getElementById('ipd_discharge_to');
    if(ipdDischargeFrom) ipdDischargeFrom.value = today;
    if(ipdDischargeTo) ipdDischargeTo.value = today;

    const ipdCensusDate = document.getElementById('ipd_census_date');
    if(ipdCensusDate) ipdCensusDate.value = today;
    
    const ipdOccFrom = document.getElementById('ipd_occ_from');
    const ipdOccTo = document.getElementById('ipd_occ_to');
    if(ipdOccFrom) ipdOccFrom.value = today;
    if(ipdOccTo) ipdOccTo.value = today;
    
    const ipdWardoccFrom = document.getElementById('ipd_wardocc_from');
    const ipdWardoccTo = document.getElementById('ipd_wardocc_to');
    if(ipdWardoccFrom) ipdWardoccFrom.value = today;
    if(ipdWardoccTo) ipdWardoccTo.value = today;
    
    const ipdOldoccFrom = document.getElementById('ipd_oldocc_from');
    const ipdOldoccTo = document.getElementById('ipd_oldocc_to');
    if(ipdOldoccFrom) ipdOldoccFrom.value = today;
    if(ipdOldoccTo) ipdOldoccTo.value = today;
    
    const ipdOldadmFrom = document.getElementById('ipd_oldadm_from');
    const ipdOldadmTo = document.getElementById('ipd_oldadm_to');
    if(ipdOldadmFrom) ipdOldadmFrom.value = today;
    if(ipdOldadmTo) ipdOldadmTo.value = today;

    const ipdAvgFrom = document.getElementById('ipd_avg_from');
    const ipdAvgTo = document.getElementById('ipd_avg_to');
    if(ipdAvgFrom) ipdAvgFrom.value = today;
    if(ipdAvgTo) ipdAvgTo.value = today;
    
    const ipdDeathFrom = document.getElementById('ipd_death_from');
    const ipdDeathTo = document.getElementById('ipd_death_to');
    if(ipdDeathFrom) ipdDeathFrom.value = today;
    if(ipdDeathTo) ipdDeathTo.value = today;
    
    const ipdIcdFrom = document.getElementById('ipd_icd_from');
    const ipdIcdTo = document.getElementById('ipd_icd_to');
    if(ipdIcdFrom) ipdIcdFrom.value = today;
    if(ipdIcdTo) ipdIcdTo.value = today;
    
    const ipdIcdcFrom = document.getElementById('ipd_icdc_from');
    const ipdIcdcTo = document.getElementById('ipd_icdc_to');
    if(ipdIcdcFrom) ipdIcdcFrom.value = today;
    if(ipdIcdcTo) ipdIcdcTo.value = today;
    
    const ipdDiagFrom = document.getElementById('ipd_diag_from');
    const ipdDiagTo = document.getElementById('ipd_diag_to');
    if(ipdDiagFrom) ipdDiagFrom.value = today;
    if(ipdDiagTo) ipdDiagTo.value = today;


    
    // Fetch departments for department-wise IPD dropdown
    fetch('/api/departments')
        .then(response => response.json())
        .then(data => {
            const select = document.getElementById('ipd_dept_select');
            if (select && data.success) {
                data.data.forEach(dept => {
                    const opt = document.createElement('option');
                    opt.value = dept.id;
                    opt.textContent = dept.name;
                    select.appendChild(opt);
                });
            }
        }).catch(err => console.error(err));







    
    // We can also override the openEMRWindow if we need to hook specifically for patientDetailReportWindow,
    // but doing it on DOMContentLoaded is safe enough since the fields exist in the DOM.
});


// ==========================================
// Department Wise Report Logic
// ==========================================

async function loadDepartmentWiseReport() {
    const fromDate = document.getElementById('dwr_from_date').value;
    const toDate = document.getElementById('dwr_to_date').value;
    const deptId = document.getElementById('dwr_department').value;
    
    if (!fromDate || !toDate) {
        alert("Please select both From Date and To Date.");
        return;
    }
    
    try {
        const response = await fetch(`/api/department_wise_report?from_date=${fromDate}&to_date=${toDate}&department_id=${deptId}`);
        const result = await response.json();
        
        const tbody = document.getElementById('dwr_tbody');
        const countSpan = document.getElementById('dwr_total_count');
        
        tbody.innerHTML = '';
        
        if (result.success && result.data) {
            countSpan.innerText = result.data.length;
            
            result.data.forEach((row, index) => {
                const visitDate = row.visit_date ? row.visit_date : '-';
                const age = row.age ? (row.age + ' ' + (row.age_unit || 'Yrs')) : '-';
                const pName = (row.name_title ? row.name_title + ' ' : '') + (row.patient_name || '-');
                const gName = (row.guardian_relation ? row.guardian_relation + ' ' : '') + (row.guardian_name || '-');
                const address = (row.address ? row.address + ' ' : '') + (row.city || '');
                
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${visitDate}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.cr_no || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${pName}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${age}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.sex || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${gName}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${address || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.unit || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.type || '-'}</td>
                `;
                tbody.appendChild(tr);
            });
            
        } else {
            countSpan.innerText = '0';
            console.error("Error loading report data");
        }
    } catch (e) {
        console.error(e);
        document.getElementById('dwr_total_count').innerText = '0';
    }
}

function printDepartmentWiseReport() {
    const fromDate = document.getElementById('dwr_from_date').value;
    const toDate = document.getElementById('dwr_to_date').value;
    const deptDropdown = document.getElementById('dwr_department');
    const selectedDeptName = deptDropdown.options[deptDropdown.selectedIndex].text;
    const count = document.getElementById('dwr_total_count').innerText;
    
    // Create a new window for printing
    const printWindow = window.open('', '', 'height=600,width=800');
    const tableHTML = document.getElementById('dwr_printable_area').innerHTML;
    
    const html = `
    <html>
    <head>
        <title>Department Wise Report</title>
        <style>
            body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 20px; }
            h2 { text-align: center; margin-bottom: 5px; }
            .meta { text-align: center; margin-bottom: 20px; font-size: 14px; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; }
            th, td { border: 1px solid #000; padding: 5px; text-align: left; }
            th { background-color: #f2f2f2; }
            @media print {
                @page { margin: 1cm; size: landscape; }
                body { padding: 0; }
            }
        </style>
    </head>
    <body>
        <h2>Department Wise Report</h2>
        <div class="meta">
            From Date: <b>${fromDate}</b> &nbsp;&nbsp;&nbsp; To Date: <b>${toDate}</b> &nbsp;&nbsp;&nbsp; Department: <b>${selectedDeptName}</b><br><br>
            Total No. of Patient: <b>${count}</b>
        </div>
        ${tableHTML}
    </body>
    </html>
    `;
    
    printWindow.document.write(html);
    printWindow.document.close();
    
    printWindow.onload = function() {
        printWindow.focus();
        printWindow.print();
        printWindow.close();
    };
}

// ==========================================
// New/Old Wise Report Logic
// ==========================================

async function loadNewOldWiseReport() {
    const fromDate = document.getElementById('nowr_from_date').value;
    const toDate = document.getElementById('nowr_to_date').value;
    const pType = document.getElementById('nowr_patient_type').value;
    
    if (!fromDate || !toDate) {
        alert("Please select both From Date and To Date.");
        return;
    }
    
    try {
        const response = await fetch(`/api/reports/opd/new-old-wise?from_date=${fromDate}&to_date=${toDate}&patient_type=${pType}`);
        const result = await response.json();
        
        const tbody = document.getElementById('nowr_tbody');
        const countSpan = document.getElementById('nowr_total_count');
        
        tbody.innerHTML = '';
        
        if (result.success && result.data) {
            countSpan.innerText = result.data.length;
            
            result.data.forEach((row, index) => {
                const visitDate = row.visit_date ? row.visit_date : '-';
                const ageUnit = row.age_unit || 'Year';
                const ageStr = row.age ? (row.age + ' ' + ageUnit) : '-';
                const sexStr = row.sex ? (row.sex.charAt(0).toUpperCase()) : '-';
                const ageSex = `${ageStr}/${sexStr}`;
                
                const pName = (row.name_title ? row.name_title + ' ' : '') + (row.patient_name || '-');
                const gName = (row.guardian_relation ? row.guardian_relation + ' ' : '') + (row.guardian_name || '-');
                const address = (row.address ? row.address + ' ' : '') + (row.city || '');
                
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${visitDate}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.cr_no || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${pName}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${ageSex}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${gName}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${address || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.department_name || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.type || '-'}</td>
                `;
                tbody.appendChild(tr);
            });
            
        } else {
            countSpan.innerText = '0';
            console.error("Error loading report data:", result.error);
        }
    } catch (e) {
        console.error(e);
        document.getElementById('nowr_total_count').innerText = '0';
    }
}

function printNewOldWiseReport() {
    const fromDate = document.getElementById('nowr_from_date').value;
    const toDate = document.getElementById('nowr_to_date').value;
    const pType = document.getElementById('nowr_patient_type').value;
    const count = document.getElementById('nowr_total_count').innerText;
    
    const printWindow = window.open('', '', 'height=600,width=800');
    const tableHTML = document.getElementById('nowr_printable_area').innerHTML;
    
    const html = `
    <html>
    <head>
        <title>New/Old Wise Report</title>
        <style>
            body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 20px; }
            h2 { text-align: center; margin-bottom: 5px; }
            .meta { text-align: center; margin-bottom: 20px; font-size: 14px; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; }
            th, td { border: 1px solid #000; padding: 5px; text-align: left; }
            th { background-color: #f2f2f2; }
            @media print {
                @page { margin: 1cm; size: landscape; }
                body { padding: 0; }
            }
        </style>
    </head>
    <body>
        <h2>New/Old Wise Report</h2>
        <div class="meta">
            From Date: <b>${fromDate}</b> &nbsp;&nbsp;&nbsp; To Date: <b>${toDate}</b> &nbsp;&nbsp;&nbsp; Patient Type: <b>${pType}</b><br><br>
            Total No. of Patient: <b>${count}</b>
        </div>
        ${tableHTML}
    </body>
    </html>
    `;
    
    printWindow.document.write(html);
    printWindow.document.close();
    
    printWindow.onload = function() {
        printWindow.focus();
        printWindow.print();
        printWindow.close();
    };
}

// ==========================================
// Male/Female Wise Report Logic
// ==========================================

async function loadMaleFemaleWiseReport() {
    const fromDate = document.getElementById('mfwr_from_date').value;
    const toDate = document.getElementById('mfwr_to_date').value;
    const gender = document.getElementById('mfwr_gender').value;
    
    if (!fromDate || !toDate) {
        alert("Please select both From Date and To Date.");
        return;
    }
    
    try {
        const response = await fetch(`/api/reports/opd/male-female-wise?from_date=${fromDate}&to_date=${toDate}&gender=${gender}`);
        const result = await response.json();
        
        const tbody = document.getElementById('mfwr_tbody');
        const countSpan = document.getElementById('mfwr_total_count');
        
        tbody.innerHTML = '';
        
        if (result.success && result.data) {
            countSpan.innerText = result.data.length;
            
            result.data.forEach((row, index) => {
                const ageUnit = row.age_unit || 'Year';
                const ageStr = row.age ? (row.age + ' ' + ageUnit) : '-';
                const sexStr = row.sex ? (row.sex.charAt(0).toUpperCase()) : '-';
                const ageSex = `${ageStr}/${sexStr}`;
                
                const pName = (row.name_title ? row.name_title + ' ' : '') + (row.patient_name || '-');
                const gName = (row.guardian_relation ? row.guardian_relation + ' ' : '') + (row.guardian_name || '-');
                const address = (row.address ? row.address + ' ' : '') + (row.city || '');
                
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.cr_no || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${pName}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${ageSex}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${gName}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${address || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.department_name || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.type || '-'}</td>
                `;
                tbody.appendChild(tr);
            });
            
        } else {
            countSpan.innerText = '0';
            console.error("Error loading report data:", result.error);
        }
    } catch (e) {
        console.error(e);
        document.getElementById('mfwr_total_count').innerText = '0';
    }
}

function printMaleFemaleWiseReport() {
    const fromDate = document.getElementById('mfwr_from_date').value;
    const toDate = document.getElementById('mfwr_to_date').value;
    const gender = document.getElementById('mfwr_gender').value;
    const count = document.getElementById('mfwr_total_count').innerText;
    
    const printWindow = window.open('', '', 'height=600,width=800');
    const tableHTML = document.getElementById('mfwr_printable_area').innerHTML;
    
    const html = `
    <html>
    <head>
        <title>Male/Female Wise Report</title>
        <style>
            body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 20px; }
            h2 { text-align: center; margin-bottom: 5px; }
            .meta { text-align: center; margin-bottom: 20px; font-size: 14px; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; }
            th, td { border: 1px solid #000; padding: 5px; text-align: left; }
            th { background-color: #f2f2f2; }
            @media print {
                @page { margin: 1cm; size: landscape; }
                body { padding: 0; }
            }
        </style>
    </head>
    <body>
        <h2>Male/Female Wise Report</h2>
        <div class="meta">
            From Date: <b>${fromDate}</b> &nbsp;&nbsp;&nbsp; To Date: <b>${toDate}</b> &nbsp;&nbsp;&nbsp; Gender: <b>${gender}</b><br><br>
            Total No. of Patient: <b>${count}</b>
        </div>
        ${tableHTML}
    </body>
    </html>
    `;
    
    printWindow.document.write(html);
    printWindow.document.close();
    
    printWindow.onload = function() {
        printWindow.focus();
        printWindow.print();
        printWindow.close();
    };
}

// ==========================================
// Time Wise Report Logic
// ==========================================
let twrReportDataCache = [];

function formatTime12(timeStr) {
    if (!timeStr) return '-';
    // timeStr is usually "HH:MM:SS"
    const parts = timeStr.split(':');
    if (parts.length < 2) return timeStr;
    let h = parseInt(parts[0], 10);
    const m = parts[1];
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    if (h === 0) h = 12;
    return h + ':' + m + ' ' + ampm;
}

async function loadTimeWiseReport() {
    const fromDate = document.getElementById('twr_from_date').value;
    const toDate = document.getElementById('twr_to_date').value;
    const timeFilter = document.getElementById('twr_time').value;
    
    if (!fromDate || !toDate) {
        alert("Please select both From Date and To Date.");
        return;
    }
    
    try {
        const response = await fetch(`/api/reports/opd/time-wise?from_date=${fromDate}&to_date=${toDate}`);
        const result = await response.json();
        
        const tbody = document.getElementById('twr_tbody');
        const countSpan = document.getElementById('twr_total_count');
        
        tbody.innerHTML = '';
        twrReportDataCache = [];
        
        if (result.success && result.data) {
            // Apply time filter
            let filteredData = result.data;
            if (timeFilter !== 'All') {
                const [startStr, endStr] = timeFilter.split('-');
                let startLimit = startStr + ':00';
                let endLimit = endStr + ':00';
                if (endStr === '24:00') endLimit = '23:59:59';
                
                filteredData = result.data.filter(row => {
                    const vt = row.visit_time || '';
                    if (!vt) return false;
                    return vt >= startLimit && vt <= endLimit;
                });
            }
            
            countSpan.innerText = filteredData.length;
            
            filteredData.forEach((row, index) => {
                const ageUnit = row.age_unit || 'Year';
                const ageStr = row.age ? (row.age + ' ' + ageUnit) : '-';
                const sexStr = row.sex ? (row.sex.charAt(0).toUpperCase()) : '-';
                const ageSex = `${ageStr}/${sexStr}`;
                
                const visitDate = row.visit_date || '-';
                const visitTime = formatTime12(row.visit_time);
                
                const pName = (row.name_title ? row.name_title + ' ' : '') + (row.patient_name || '-');
                const address = (row.address ? row.address + ' ' : '') + (row.city || '');
                const dept = row.department_name || '-';
                const spec = row.specialty || dept; // if specialty missing, fallback to dept
                const type = row.type || '-';
                const crNo = row.cr_no || '-';
                
                // Save to cache for export
                twrReportDataCache.push({
                    s_no: index + 1,
                    date: visitDate,
                    time: visitTime,
                    cr_no: crNo,
                    pt_name: pName,
                    age_sex: ageSex,
                    address: address,
                    dept: dept,
                    speciality: spec,
                    type: type
                });
                
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${visitDate}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${visitTime}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${crNo}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${pName}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${ageSex}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${address || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${dept}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${spec}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${type}</td>
                `;
                tbody.appendChild(tr);
            });
            
        } else {
            countSpan.innerText = '0';
            console.error("Error loading report data:", result.error);
        }
    } catch (e) {
        console.error(e);
        document.getElementById('twr_total_count').innerText = '0';
    }
}

function printTimeWiseReport() {
    const fromDate = document.getElementById('twr_from_date').value;
    const toDate = document.getElementById('twr_to_date').value;
    const timeFilter = document.getElementById('twr_time').value;
    const count = document.getElementById('twr_total_count').innerText;
    
    const printWindow = window.open('', '', 'height=600,width=800');
    const tableHTML = document.getElementById('twr_printable_area').innerHTML;
    
    const html = `
    <html>
    <head>
        <title>Time Wise Report</title>
        <style>
            body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 20px; }
            h2 { text-align: center; margin-bottom: 5px; }
            .meta { text-align: center; margin-bottom: 20px; font-size: 14px; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; }
            th, td { border: 1px solid #000; padding: 5px; text-align: left; }
            th { background-color: #f2f2f2; }
            @media print {
                @page { margin: 1cm; size: landscape; }
                body { padding: 0; }
            }
        </style>
    </head>
    <body>
        <h2>Time Wise Report</h2>
        <div class="meta">
            From Date: <b>${fromDate}</b> &nbsp;&nbsp;&nbsp; To Date: <b>${toDate}</b> &nbsp;&nbsp;&nbsp; Time: <b>${timeFilter}</b><br><br>
            Total No. of Patient: <b>${count}</b>
        </div>
        ${tableHTML}
    </body>
    </html>
    `;
    
    printWindow.document.write(html);
    printWindow.document.close();
    
    printWindow.onload = function() {
        printWindow.focus();
        printWindow.print();
        printWindow.close();
    };
}

function exportTimeWiseReport() {
    if (twrReportDataCache.length === 0) {
        alert("No data to export.");
        return;
    }
    
    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "S.No.,Date,Time,UHID/C.R. No.,Patient Name,Age/Sex,Address,Department,Speciality,N/O\n";
    
    twrReportDataCache.forEach(r => {
        const row = [
            r.s_no,
            `"${r.date}"`,
            `"${r.time}"`,
            `"${r.cr_no}"`,
            `"${(r.pt_name || '').replace(/"/g, '""')}"`,
            `"${(r.age_sex || '').replace(/"/g, '""')}"`,
            `"${(r.address || '').replace(/"/g, '""')}"`,
            `"${(r.dept || '').replace(/"/g, '""')}"`,
            `"${(r.speciality || '').replace(/"/g, '""')}"`,
            `"${(r.type || '').replace(/"/g, '""')}"`
        ];
        csvContent += row.join(",") + "\n";
    });
    
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "time_wise_report.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// ==========================================
// MLC Report Logic
// ==========================================

async function loadMLCReport() {
    const fromDate = document.getElementById('mlc_from_date').value;
    const toDate = document.getElementById('mlc_to_date').value;
    
    if (!fromDate || !toDate) {
        alert("Please select both From Date and To Date.");
        return;
    }
    
    if (fromDate > toDate) {
        alert("From Date cannot be greater than To Date.");
        return;
    }
    
    try {
        const response = await fetch(`/api/reports/opd/mlc?from_date=${fromDate}&to_date=${toDate}`);
        const result = await response.json();
        
        const tbody = document.getElementById('mlc_tbody');
        const countSpan = document.getElementById('mlc_total_count');
        
        tbody.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            countSpan.innerText = result.data.length;
            
            result.data.forEach((row, index) => {
                const ageUnit = row.age_unit || 'Year';
                const ageStr = row.age ? (row.age + ' ' + ageUnit) : '-';
                const sexStr = row.sex ? (row.sex.charAt(0).toUpperCase()) : '-';
                const ageSex = `${ageStr}/${sexStr}`;
                
                const pName = (row.name_title ? row.name_title + ' ' : '') + (row.patient_name || '-');
                const gName = (row.guardian_relation ? row.guardian_relation + ' ' : '') + (row.guardian_name || '-');
                const address = (row.address ? row.address + ' ' : '') + (row.city || '');
                
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.cr_no || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.ipd_number || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.mlc_no || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.mlc_date || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${pName}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${gName}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${address || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${ageSex}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.pi_no || '-'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.doctor_name || '-'}</td>
                `;
                tbody.appendChild(tr);
            });
            
        } else {
            countSpan.innerText = '0';
            const tr = document.createElement('tr');
            tr.innerHTML = `<td colspan="11" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No MLC records found for the selected date range.</td>`;
            tbody.appendChild(tr);
        }
    } catch (e) {
        console.error(e);
        document.getElementById('mlc_total_count').innerText = '0';
        const tbody = document.getElementById('mlc_tbody');
        tbody.innerHTML = `<tr><td colspan="11" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching records.</td></tr>`;
    }
}

function printMLCReport() {
    const fromDate = document.getElementById('mlc_from_date').value;
    const toDate = document.getElementById('mlc_to_date').value;
    const count = document.getElementById('mlc_total_count').innerText;
    
    const printWindow = window.open('', '', 'height=600,width=800');
    const tableHTML = document.getElementById('mlc_printable_area').innerHTML;
    
    const html = `
    <html>
    <head>
        <title>MLC Reports</title>
        <style>
            body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 20px; }
            h2 { text-align: center; margin-bottom: 5px; }
            .meta { text-align: center; margin-bottom: 20px; font-size: 14px; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; }
            th, td { border: 1px solid #000; padding: 5px; text-align: left; }
            th { background-color: #f2f2f2; }
            @media print {
                @page { margin: 1cm; size: landscape; }
                body { padding: 0; }
            }
        </style>
    </head>
    <body>
        <h2>MLC Reports</h2>
        <div class="meta">
            From Date: <b>${fromDate}</b> &nbsp;&nbsp;&nbsp; To Date: <b>${toDate}</b><br><br>
            Total No. of MLC Patient: <b>${count}</b>
        </div>
        ${tableHTML}
    </body>
    </html>
    `;
    
    printWindow.document.write(html);
    printWindow.document.close();
    
    printWindow.onload = function() {
        printWindow.focus();
        printWindow.print();
        printWindow.close();
    };
}

// ==========================================
// Statistics Report Logic
// ==========================================

async function loadStatisticsReport() {
    const fromDate = document.getElementById('stat_from_date').value;
    const toDate = document.getElementById('stat_to_date').value;
    
    if (!fromDate || !toDate) {
        alert("Please select both From Date and To Date.");
        return;
    }
    
    if (fromDate > toDate) {
        alert("From Date cannot be greater than To Date.");
        return;
    }
    
    // Calculate number of days
    const d1 = new Date(fromDate);
    const d2 = new Date(toDate);
    const timeDiff = d2.getTime() - d1.getTime();
    const daysDiff = Math.floor(timeDiff / (1000 * 3600 * 24)) + 1;
    
    try {
        const response = await fetch(`/api/reports/opd/statistics?from_date=${fromDate}&to_date=${toDate}`);
        const result = await response.json();
        
        const tbody = document.getElementById('stat_tbody');
        const tfoot = document.getElementById('stat_tfoot');
        
        tbody.innerHTML = '';
        tfoot.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            
            let gNew = 0, gOld = 0, gMale = 0, gFemale = 0, gTotal = 0;
            let weNew = 0, weOld = 0, weMale = 0, weFemale = 0, weTotal = 0;
            
            result.data.forEach((row, index) => {
                const dept = row.department || 'Unknown';
                const newV = parseInt(row.new_visits || 0);
                const oldV = parseInt(row.old_visits || 0);
                const mal = parseInt(row.male_count || 0);
                const fem = parseInt(row.female_count || 0);
                const tot = parseInt(row.total_visits || 0); // or newV + oldV
                
                const avg = (tot / daysDiff).toFixed(2);
                
                // Grand Totals
                gNew += newV;
                gOld += oldV;
                gMale += mal;
                gFemale += fem;
                gTotal += tot;
                
                // Without Emergency Totals
                if (dept.toLowerCase() !== 'emergency' && dept.toLowerCase() !== 'emergency medicine') {
                    weNew += newV;
                    weOld += oldV;
                    weMale += mal;
                    weFemale += fem;
                    weTotal += tot;
                }
                
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${dept}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${newV}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${oldV}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${mal}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${fem}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">${tot}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${avg}</td>
                `;
                tbody.appendChild(tr);
            });
            
            // Render Without Emergency
            const weAvg = (weTotal / daysDiff).toFixed(2);
            const trWE = document.createElement('tr');
            trWE.style.background = '#a2d246';
            trWE.innerHTML = `
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">-</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: left; font-weight: bold;">Total(Without Emergency)</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">${weNew}</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">${weOld}</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">${weMale}</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">${weFemale}</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">${weTotal}</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">${weAvg}</td>
            `;
            tfoot.appendChild(trWE);
            
            // Render Grand Total
            const gAvg = (gTotal / daysDiff).toFixed(2);
            const trG = document.createElement('tr');
            trG.style.background = '#a2d246';
            trG.innerHTML = `
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">-</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: left; font-weight: bold;">Grand Total :</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">${gNew}</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">${gOld}</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">${gMale}</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">${gFemale}</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">${gTotal}</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">${gAvg}</td>
            `;
            tfoot.appendChild(trG);
            
        } else {
            const tr = document.createElement('tr');
            tr.innerHTML = `<td colspan="8" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No OPD records found for the selected date range.</td>`;
            tbody.appendChild(tr);
        }
    } catch (e) {
        console.error(e);
        const tbody = document.getElementById('stat_tbody');
        tbody.innerHTML = `<tr><td colspan="8" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching statistics.</td></tr>`;
    }
}

function printStatisticsReport() {
    const fromDate = document.getElementById('stat_from_date').value;
    const toDate = document.getElementById('stat_to_date').value;
    
    const printWindow = window.open('', '', 'height=600,width=800');
    const tableHTML = document.getElementById('stat_printable_area').innerHTML;
    
    const html = `
    <html>
    <head>
        <title>Outdoor Statistics Report</title>
        <style>
            body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 20px; }
            h2 { text-align: center; margin-bottom: 5px; }
            .meta { text-align: center; margin-bottom: 20px; font-size: 14px; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; }
            th, td { border: 1px solid #000; padding: 5px; text-align: left; }
            th { background-color: #f2f2f2; }
            @media print {
                @page { margin: 1cm; size: landscape; }
                body { padding: 0; }
            }
        </style>
    </head>
    <body>
        <h2>Outdoor Statistics Report</h2>
        <div class="meta">
            From Date: <b>${fromDate}</b> &nbsp;&nbsp;&nbsp; To Date: <b>${toDate}</b>
        </div>
        ${tableHTML}
    </body>
    </html>
    `;
    
    printWindow.document.write(html);
    printWindow.document.close();
    
    printWindow.onload = function() {
        printWindow.focus();
        printWindow.print();
        printWindow.close();
    };
}

// ==========================================
// PHASE 1: IN PATIENT REPORTS LOGIC
// ==========================================

// 1. Date Wise Admission

let currentDataDateWise = [];

async function loadDateWiseAdmission() {
    const from = document.getElementById('ipd_date_from').value;
    const to = document.getElementById('ipd_date_to').value;
    if (!from || !to) return alert("Select both dates");
    if (from > to) return alert("From Date cannot be greater than To Date.");
    
    try {
        const response = await fetch(`/api/ipd/reports/date-wise-admission?from_date=${from}&to_date=${to}`);
        const result = await response.json();
        
        if (result.success) {
            currentDataDateWise = result.data || [];
            applyDateWiseFilters();
        } else {
            document.getElementById('ipd_date_tbody').innerHTML = '<tr><td colspan="14" style="text-align: center; color: red;">Error loading data.</td></tr>';
            document.getElementById('ipd_date_count').textContent = '0';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_date_tbody').innerHTML = '<tr><td colspan="14" style="text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}

function applyDateWiseSorts() {
    applyDateWiseFilters(); // Sorting and filtering will happen together
}

function applyDateWiseFilters() {
    const searchId = document.getElementById('ipd_date_search_id').value.toLowerCase();
    const searchName = document.getElementById('ipd_date_search_name').value.toLowerCase();
    
    const sortDept = document.getElementById('ipd_date_sort_dept').value;
    const sortWard = document.getElementById('ipd_date_sort_ward').value;

    let filtered = currentDataDateWise.filter(row => {
        const idMatch = (row.uhid && row.uhid.toLowerCase().includes(searchId)) || 
                        (row.ipd_number && row.ipd_number.toLowerCase().includes(searchId)) ||
                        (row.cr_no && row.cr_no.toLowerCase().includes(searchId));
                        
        const nameMatch = (row.patient_name && row.patient_name.toLowerCase().includes(searchName));
        
        return idMatch && nameMatch;
    });

    if (sortDept) {
        filtered.sort((a, b) => {
            const deptA = (a.department || '').toLowerCase();
            const deptB = (b.department || '').toLowerCase();
            if (deptA < deptB) return sortDept === 'asc' ? -1 : 1;
            if (deptA > deptB) return sortDept === 'asc' ? 1 : -1;
            return 0;
        });
    } else if (sortWard) {
        filtered.sort((a, b) => {
            const wardA = (a.ward || '').toLowerCase();
            const wardB = (b.ward || '').toLowerCase();
            if (wardA < wardB) return sortWard === 'asc' ? -1 : 1;
            if (wardA > wardB) return sortWard === 'asc' ? 1 : -1;
            return 0;
        });
    }

    renderDateWiseTable(filtered);
}

function renderDateWiseTable(data) {
    const tbody = document.getElementById('ipd_date_tbody');
    tbody.innerHTML = '';
    
    document.getElementById('ipd_date_count').textContent = data.length;
    
    if (data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="14" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No admission records found for the selected criteria.</td></tr>';
        return;
    }

    data.forEach((row, i) => {
        const ageSex = (row.age && row.gender) ? `${row.age}/${row.gender}` : (row.age || row.gender || '');
        const admDateTime = (row.admission_date && row.admission_time) ? `${row.admission_date} / ${row.admission_time}` : (row.admission_date || '');
        
        // Handling possible missing fields by leaving them blank if not provided by backend
        const guardian = row.guardian_name || '';
        const address = row.address || '';
        const unit = row.unit || '';
        const diag = row.provisional_diagnosis || row.diagnosis || '';

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${i+1}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.uhid || ''}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.ipd_number || ''}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.patient_name || ''}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${ageSex}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${guardian}</td>
            <td style="border: 1px solid #ccc; padding: 5px; white-space: normal; max-width: 150px;">${address}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${admDateTime}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.bed_number || row.bed_no || ''}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${unit}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.doctor || ''}</td>
            <td style="border: 1px solid #ccc; padding: 5px; white-space: normal; max-width: 150px;">${diag}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.admission_type || ''}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.department || ''}</td>
        `;
        tbody.appendChild(tr);
    });
}

// 2. Department Wise Admission

let currentDataDeptWise = [];

async function loadDeptWiseAdmission() {
    const from = document.getElementById('ipd_dept_from').value;
    const to = document.getElementById('ipd_dept_to').value;
    if (!from || !to) return alert("Select both dates");
    if (from > to) return alert("From Date cannot be greater than To Date.");
    
    try {
        const response = await fetch(`/api/ipd/reports/department-wise-admission?from_date=${from}&to_date=${to}`);
        const result = await response.json();
        
        if (result.success) {
            currentDataDeptWise = result.data || [];
            populateDeptWardDropdowns(currentDataDeptWise);
            applyDeptWiseFilters();
        } else {
            document.getElementById('ipd_dept_tbody').innerHTML = '<tr><td colspan="15" style="text-align: center; color: red;">Error loading data.</td></tr>';
            document.getElementById('ipd_dept_count').textContent = '0';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_dept_tbody').innerHTML = '<tr><td colspan="15" style="text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}

function populateDeptWardDropdowns(data) {
    const deptSelect = document.getElementById('ipd_dept_select');
    const wardSelect = document.getElementById('ipd_dept_ward_select');
    
    const currentDept = deptSelect.value;
    const currentWard = wardSelect.value;
    
    const depts = new Set();
    const wards = new Set();
    
    data.forEach(row => {
        if(row.department) depts.add(row.department);
        if(row.ward) wards.add(row.ward);
    });
    
    let deptOptions = '<option value="all">All Departments</option>';
    Array.from(depts).sort().forEach(d => {
        deptOptions += `<option value="${d}">${d}</option>`;
    });
    deptSelect.innerHTML = deptOptions;
    if(depts.has(currentDept)) deptSelect.value = currentDept;
    
    let wardOptions = '<option value="all">All Wards</option>';
    Array.from(wards).sort().forEach(w => {
        wardOptions += `<option value="${w}">${w}</option>`;
    });
    wardSelect.innerHTML = wardOptions;
    if(wards.has(currentWard)) wardSelect.value = currentWard;
}

function applyDeptWiseFilters() {
    const sortDept = document.getElementById('ipd_dept_select').value;
    const sortWard = document.getElementById('ipd_dept_ward_select').value;

    let filtered = currentDataDeptWise;
    
    if (sortDept && sortDept !== 'all') {
        filtered = filtered.filter(row => row.department === sortDept);
    }
    
    if (sortWard && sortWard !== 'all') {
        filtered = filtered.filter(row => row.ward === sortWard);
    }

    renderDeptWiseTable(filtered);
}

function renderDeptWiseTable(data) {
    const tbody = document.getElementById('ipd_dept_tbody');
    tbody.innerHTML = '';
    
    document.getElementById('ipd_dept_count').textContent = data.length;
    
    if (data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="15" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No records found</td></tr>';
        return;
    }

    data.forEach((row, i) => {
        const ageSex = (row.age && row.gender) ? `${row.age}/${row.gender}` : (row.age || row.gender || '');
        const admDateTime = (row.admission_date && row.admission_time) ? `${row.admission_date} / ${row.admission_time}` : (row.admission_date || '');
        const disDateTime = (row.discharge_date && row.discharge_time) ? `${row.discharge_date} / ${row.discharge_time}` : (row.discharge_date || '-');
        
        const finalDiag = row.final_diagnosis || row.provisional_diagnosis || '-';

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${i+1}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.uhid || ''}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.ipd_number || ''}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.patient_name || ''}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${ageSex}</td>
            <td style="border: 1px solid #ccc; padding: 5px; white-space: normal; max-width: 150px;">${row.address || ''}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${admDateTime}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${disDateTime}</td>
            <td style="border: 1px solid #ccc; padding: 5px; white-space: normal; max-width: 120px;">${row.ward || ''}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.bed_no || ''}</td>
            <td style="border: 1px solid #ccc; padding: 5px; white-space: normal; max-width: 100px;">${row.unit || ''}</td>
            <td style="border: 1px solid #ccc; padding: 5px; white-space: normal; max-width: 120px;">${row.doctor || ''}</td>
            <td style="border: 1px solid #ccc; padding: 5px; white-space: normal; max-width: 150px;">${finalDiag}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.admission_type || ''}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.panel || ''}</td>
        `;
        tbody.appendChild(tr);
    });
}

function exportTableToCSV(containerId, filename) {
    const container = document.getElementById(containerId);
    if(!container) return;
    const table = container.querySelector('table');
    if(!table) return;
    
    let csv = [];
    const rows = table.querySelectorAll('tr');
    
    for (let i = 0; i < rows.length; i++) {
        let row = [], cols = rows[i].querySelectorAll('td, th');
        
        for (let j = 0; j < cols.length; j++) {
            let data = cols[j].innerText.replace(/(\r\n|\n|\r)/gm, '').replace(/("|,)/g, '');
            row.push(data);
        }
        csv.push(row.join(','));
    }
    
    const csvFile = new Blob([csv.join('\n')], {type: 'text/csv'});
    const downloadLink = document.createElement('a');
    downloadLink.download = filename;
    downloadLink.href = window.URL.createObjectURL(csvFile);
    downloadLink.style.display = 'none';
    document.body.appendChild(downloadLink);
    downloadLink.click();
    document.body.removeChild(downloadLink);
}

// 3. Time Wise Admission
async function loadTimeWiseAdmission() {
    const from = document.getElementById('ipd_time_from').value;
    const to = document.getElementById('ipd_time_to').value;
    if (!from || !to) return alert("Select both dates");
    if (from > to) return alert("From Date cannot be greater than To Date.");
    
    try {
        const response = await fetch(`/api/ipd/reports/time-wise-admission?from_date=${from}&to_date=${to}`);
        const result = await response.json();
        
        const tbody = document.getElementById('ipd_time_tbody');
        tbody.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            document.getElementById('ipd_time_count').textContent = result.data.length;
            result.data.forEach((row, i) => {
                const tr = document.createElement('tr');
                const ageSex = (row.age && row.gender) ? `${row.age}/${row.gender}` : (row.age || row.gender || '');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px;">${i+1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.admission_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.admission_time || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.ipd_number || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.uhid || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${ageSex}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.guardian_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.department || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.ward || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.bed_number || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            document.getElementById('ipd_time_count').textContent = '0';
            tbody.innerHTML = '<tr><td colspan="11" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No admission records found for the selected date range.</td></tr>';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_time_tbody').innerHTML = '<tr><td colspan="11" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}

// 4. Male/Female Admission
async function loadMfwAdmission() {
    const from = document.getElementById('ipd_mf_from').value;
    const to = document.getElementById('ipd_mf_to').value;
    const gender = document.getElementById('ipd_mf_select').value;
    if (!from || !to) return alert("Select both dates");
    if (from > to) return alert("From Date cannot be greater than To Date.");
    
    try {
        const response = await fetch(`/api/ipd/reports/male-female-admission?from_date=${from}&to_date=${to}&gender=${gender}`);
        const result = await response.json();
        
        const tbody = document.getElementById('ipd_mf_tbody');
        tbody.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            document.getElementById('ipd_mf_count').textContent = result.data.length;
            result.data.forEach((row, i) => {
                const tr = document.createElement('tr');
                const ageSex = (row.age && row.gender) ? `${row.age}/${row.gender}` : (row.age || row.gender || '');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px;">${i+1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.admission_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.ipd_number || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${ageSex}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.guardian_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.department || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.ward || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.bed_number || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            document.getElementById('ipd_mf_count').textContent = '0';
            tbody.innerHTML = '<tr><td colspan="9" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No admission records found for the selected criteria.</td></tr>';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_mf_tbody').innerHTML = '<tr><td colspan="9" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}

// 5. Patient Admit Report
async function loadPatientAdmitReport() {
    const from = document.getElementById('ipd_admit_from').value;
    const to = document.getElementById('ipd_admit_to').value;
    if (!from || !to) return alert("Select both dates");
    if (from > to) return alert("From Date cannot be greater than To Date.");
    
    try {
        const response = await fetch(`/api/ipd/reports/patient-admit-report?from_date=${from}&to_date=${to}`);
        const result = await response.json();
        
        const tbody = document.getElementById('ipd_admit_tbody');
        tbody.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            document.getElementById('ipd_admit_count').textContent = result.data.length;
            result.data.forEach((row, i) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px;">${i+1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.admission_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.admission_time || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.uhid || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.ipd_number || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.age || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.gender || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.guardian_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.department || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.ward || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.bed_number || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.doctor || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.admission_type || 'Routine'}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            document.getElementById('ipd_admit_count').textContent = '0';
            tbody.innerHTML = '<tr><td colspan="15" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No records found.</td></tr>';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_admit_tbody').innerHTML = '<tr><td colspan="15" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}

// 6. Patient Discharge Report
async function loadDischargeReport() {
    const from = document.getElementById('ipd_discharge_from').value;
    const to = document.getElementById('ipd_discharge_to').value;
    if (!from || !to) return alert("Select both dates");
    if (from > to) return alert("From Date cannot be greater than To Date.");
    
    try {
        const response = await fetch(`/api/ipd/reports/patient-discharge-report?from_date=${from}&to_date=${to}`);
        const result = await response.json();
        
        const tbody = document.getElementById('ipd_discharge_tbody');
        tbody.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            document.getElementById('ipd_discharge_count').textContent = result.data.length;
            result.data.forEach((row, i) => {
                const tr = document.createElement('tr');
                const ageSex = (row.age && row.gender) ? `${row.age}/${row.gender}` : (row.age || row.gender || '');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px;">${i+1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.discharge_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.discharge_time || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.ipd_number || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.uhid || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${ageSex}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.guardian_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.department || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.ward || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.bed_number || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.admission_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.doctor || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.discharge_type || 'Normal'}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            document.getElementById('ipd_discharge_count').textContent = '0';
            tbody.innerHTML = '<tr><td colspan="14" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No discharge records found.</td></tr>';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_discharge_tbody').innerHTML = '<tr><td colspan="14" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}

// ==========================================
// PHASE 2: OCCUPANCY & CENSUS REPORTS LOGIC
// ==========================================

// 7. Department Census Report
async function loadDeptCensus() {
    const date = document.getElementById('ipd_census_date').value;
    if (!date) return alert("Select a date");
    
    try {
        const response = await fetch(`/api/ipd/reports/department-census?date=${date}`);
        const result = await response.json();
        
        const tbody = document.getElementById('ipd_census_tbody');
        const tfoot = document.getElementById('ipd_census_tfoot');
        tbody.innerHTML = '';
        tfoot.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            let totalM = 0, totalF = 0, gTotal = 0;
            result.data.forEach((row, i) => {
                totalM += (row.male_count || 0);
                totalF += (row.female_count || 0);
                gTotal += (row.total || 0);
                
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${i+1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.department || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.male_count || 0}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.female_count || 0}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">${row.total || 0}</td>
                `;
                tbody.appendChild(tr);
            });
            
            const trF = document.createElement('tr');
            trF.innerHTML = `
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center;"></td>
                <td style="border: 1px solid #ccc; padding: 5px;">Grand Total</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${totalM}</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${totalF}</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${gTotal}</td>
            `;
            tfoot.appendChild(trF);
        } else {
            tbody.innerHTML = '<tr><td colspan="5" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No census data found.</td></tr>';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_census_tbody').innerHTML = '<tr><td colspan="5" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}

// 8. Department Occupancy Rate
async function loadDeptOccupancy() {
    const from = document.getElementById('ipd_occ_from').value;
    const to = document.getElementById('ipd_occ_to').value;
    if (!from || !to) return alert("Select both dates");
    
    try {
        const response = await fetch(`/api/ipd/reports/department-occupancy-rate?from_date=${from}&to_date=${to}`);
        const result = await response.json();
        
        const tbody = document.getElementById('ipd_occ_tbody');
        tbody.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            result.data.forEach((row, i) => {
                const tr = document.createElement('tr');
                const occRate = (row.total_beds && row.total_beds > 0) ? ((row.occupied_beds / row.total_beds) * 100).toFixed(2) + '%' : '0.00%';
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${i+1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.department || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.total_beds || 0}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.occupied_beds || 0}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.available_beds || 0}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${occRate}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            tbody.innerHTML = '<tr><td colspan="6" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No occupancy data found.</td></tr>';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_occ_tbody').innerHTML = '<tr><td colspan="6" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}

// 9. Ward/Bed Occupancy Rate
async function loadWardOccupancy() {
    const from = document.getElementById('ipd_wardocc_from').value;
    const to = document.getElementById('ipd_wardocc_to').value;
    if (!from || !to) return alert("Select both dates");
    
    try {
        const response = await fetch(`/api/ipd/reports/ward-occupancy-rate?from_date=${from}&to_date=${to}`);
        const result = await response.json();
        
        const tbody = document.getElementById('ipd_wardocc_tbody');
        tbody.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            result.data.forEach((row, i) => {
                const tr = document.createElement('tr');
                const occRate = (row.total_beds && row.total_beds > 0) ? ((row.occupied_beds / row.total_beds) * 100).toFixed(2) + '%' : '0.00%';
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${i+1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.ward || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.total_beds || 0}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.occupied_beds || 0}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.available_beds || 0}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${occRate}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            tbody.innerHTML = '<tr><td colspan="6" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No occupancy data found.</td></tr>';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_wardocc_tbody').innerHTML = '<tr><td colspan="6" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}

// 16. Old Bed Occupancy
async function loadOldBedOccupancy() {
    const from = document.getElementById('ipd_oldocc_from').value;
    const to = document.getElementById('ipd_oldocc_to').value;
    if (!from || !to) return alert("Select both dates");
    
    try {
        const response = await fetch(`/api/ipd/reports/old-bed-occupancy?from_date=${from}&to_date=${to}`);
        const result = await response.json();
        
        const tbody = document.getElementById('ipd_oldocc_tbody');
        tbody.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            result.data.forEach((row, i) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${i+1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.ward || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.bed_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.ipd_number || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.admission_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.discharge_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.bed_status || 'Discharged'}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            tbody.innerHTML = '<tr><td colspan="9" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No old bed occupancy data found.</td></tr>';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_oldocc_tbody').innerHTML = '<tr><td colspan="9" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}

// 17. Old Admit Report
async function loadOldAdmitReport() {
    const from = document.getElementById('ipd_oldadm_from').value;
    const to = document.getElementById('ipd_oldadm_to').value;
    if (!from || !to) return alert("Select both dates");
    
    try {
        const response = await fetch(`/api/ipd/reports/old-admit-report?from_date=${from}&to_date=${to}`);
        const result = await response.json();
        
        const tbody = document.getElementById('ipd_oldadm_tbody');
        tbody.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            document.getElementById('ipd_oldadm_count').textContent = result.data.length;
            result.data.forEach((row, i) => {
                const tr = document.createElement('tr');
                const ageSex = (row.age && row.gender) ? `${row.age}/${row.gender}` : (row.age || row.gender || '');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px;">${i+1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.admission_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.admission_time || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.uhid || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.ipd_number || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${ageSex}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.guardian_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.department || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.ward || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.bed_number || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.doctor || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.admission_type || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            document.getElementById('ipd_oldadm_count').textContent = '0';
            tbody.innerHTML = '<tr><td colspan="13" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No old admission data found.</td></tr>';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_oldadm_tbody').innerHTML = '<tr><td colspan="13" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}

// ==========================================
// PHASE 3: ANALYTICS & MEDICAL REPORTS LOGIC
// ==========================================

// 10. Patient Avg Rate
async function loadPatientAvgRate() {
    const from = document.getElementById('ipd_avg_from').value;
    const to = document.getElementById('ipd_avg_to').value;
    if (!from || !to) return alert("Select both dates");
    
    try {
        const response = await fetch(`/api/ipd/reports/patient-avg-rate?from_date=${from}&to_date=${to}`);
        const result = await response.json();
        
        const tbody = document.getElementById('ipd_avg_tbody');
        tbody.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            result.data.forEach((row, i) => {
                const tr = document.createElement('tr');
                const avg = row.patient_count > 0 ? (row.total_amount / row.patient_count).toFixed(2) : '0.00';
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${i+1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.department || 'Unknown'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.patient_count || 0}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: right;">${row.total_amount ? row.total_amount.toFixed(2) : '0.00'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: right;">${avg}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            tbody.innerHTML = '<tr><td colspan="5" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No average rate data found.</td></tr>';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_avg_tbody').innerHTML = '<tr><td colspan="5" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}

// 11. Patient Month Rate
async function loadPatientMonthRate() {
    const year = document.getElementById('ipd_month_year').value;
    if (!year) return alert("Select a year");
    
    try {
        const response = await fetch(`/api/ipd/reports/patient-month-rate?year=${year}`);
        const result = await response.json();
        
        const tbody = document.getElementById('ipd_month_tbody');
        tbody.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            result.data.forEach((row) => {
                const tr = document.createElement('tr');
                const avg = row.patient_count > 0 ? (row.total_amount / row.patient_count).toFixed(2) : '0.00';
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.month || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.patient_count || 0}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: right;">${row.total_amount ? row.total_amount.toFixed(2) : '0.00'}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: right;">${avg}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            tbody.innerHTML = '<tr><td colspan="4" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No monthly rate data found.</td></tr>';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_month_tbody').innerHTML = '<tr><td colspan="4" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}

// 12. Patient Death Report
async function loadPatientDeathReport() {
    const from = document.getElementById('ipd_death_from').value;
    const to = document.getElementById('ipd_death_to').value;
    if (!from || !to) return alert("Select both dates");
    
    try {
        const response = await fetch(`/api/ipd/reports/patient-death?from_date=${from}&to_date=${to}`);
        const result = await response.json();
        
        const tbody = document.getElementById('ipd_death_tbody');
        tbody.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            document.getElementById('ipd_death_count').textContent = result.data.length;
            result.data.forEach((row, i) => {
                const tr = document.createElement('tr');
                const ageSex = (row.age && row.gender) ? `${row.age}/${row.gender}` : (row.age || row.gender || '');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${i+1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.ipd_number || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.uhid || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${ageSex}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.guardian_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.department || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.ward || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.bed_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.admission_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.death_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.death_time || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.doctor || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.cause || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            document.getElementById('ipd_death_count').textContent = '0';
            tbody.innerHTML = '<tr><td colspan="15" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No patient death records found.</td></tr>';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_death_tbody').innerHTML = '<tr><td colspan="15" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}

// 13. ICD Report
async function loadIcdReport() {
    const from = document.getElementById('ipd_icd_from').value;
    const to = document.getElementById('ipd_icd_to').value;
    const code = document.getElementById('ipd_icd_code').value;
    if (!from || !to) return alert("Select both dates");
    
    try {
        let url = `/api/ipd/reports/icd-report?from_date=${from}&to_date=${to}`;
        if (code) url += `&code=${code}`;
        const response = await fetch(url);
        const result = await response.json();
        
        const tbody = document.getElementById('ipd_icd_tbody');
        tbody.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            document.getElementById('ipd_icd_count').textContent = result.data.length;
            result.data.forEach((row, i) => {
                const tr = document.createElement('tr');
                const ageSex = (row.age && row.gender) ? `${row.age}/${row.gender}` : (row.age || row.gender || '');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${i+1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.ipd_number || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.uhid || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${ageSex}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.department || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.diagnosis || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.icd_code || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.admission_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.discharge_date || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            document.getElementById('ipd_icd_count').textContent = '0';
            tbody.innerHTML = '<tr><td colspan="10" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No ICD records found.</td></tr>';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_icd_tbody').innerHTML = '<tr><td colspan="10" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}

// 14. ICD Census Report
async function loadIcdCensus() {
    const from = document.getElementById('ipd_icdc_from').value;
    const to = document.getElementById('ipd_icdc_to').value;
    if (!from || !to) return alert("Select both dates");
    
    try {
        const response = await fetch(`/api/ipd/reports/icd-census?from_date=${from}&to_date=${to}`);
        const result = await response.json();
        
        const tbody = document.getElementById('ipd_icdc_tbody');
        const tfoot = document.getElementById('ipd_icdc_tfoot');
        tbody.innerHTML = '';
        tfoot.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            let totalM = 0, totalF = 0, gTotal = 0;
            result.data.forEach((row, i) => {
                totalM += (row.male_count || 0);
                totalF += (row.female_count || 0);
                gTotal += (row.total || 0);
                
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${i+1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.icd_code || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.diagnosis || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.male_count || 0}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.female_count || 0}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">${row.total || 0}</td>
                `;
                tbody.appendChild(tr);
            });
            
            const trF = document.createElement('tr');
            trF.innerHTML = `
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center;"></td>
                <td style="border: 1px solid #ccc; padding: 5px;" colspan="2">Grand Total</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${totalM}</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${totalF}</td>
                <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${gTotal}</td>
            `;
            tfoot.appendChild(trF);
        } else {
            tbody.innerHTML = '<tr><td colspan="6" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No ICD census data found.</td></tr>';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_icdc_tbody').innerHTML = '<tr><td colspan="6" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}

// 15. Diagnosis Wise Report
async function loadDiagnosisWise() {
    const from = document.getElementById('ipd_diag_from').value;
    const to = document.getElementById('ipd_diag_to').value;
    const code = document.getElementById('ipd_diag_code').value;
    if (!from || !to) return alert("Select both dates");
    
    try {
        let url = `/api/ipd/reports/diagnosis-wise?from_date=${from}&to_date=${to}`;
        if (code) url += `&diagnosis=${code}`;
        const response = await fetch(url);
        const result = await response.json();
        
        const tbody = document.getElementById('ipd_diag_tbody');
        tbody.innerHTML = '';
        
        if (result.success && result.data && result.data.length > 0) {
            result.data.forEach((row, i) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${i+1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px;">${row.diagnosis || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.male_count || 0}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.female_count || 0}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center; font-weight: bold;">${row.total || 0}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            tbody.innerHTML = '<tr><td colspan="5" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">No diagnosis data found.</td></tr>';
        }
    } catch(e) {
        console.error(e);
        document.getElementById('ipd_diag_tbody').innerHTML = '<tr><td colspan="5" style="border: 1px solid #ccc; padding: 10px; text-align: center; color: red;">Error fetching data.</td></tr>';
    }
}
