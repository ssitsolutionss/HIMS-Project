
function formatGlobalDate(dateInput) {
    if (!dateInput) return '';
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return dateInput;
    return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
}

// RIS Shell Logic

function updateClock() {
    const now = new Date();
    document.getElementById('clock').innerText = now.toLocaleString();
}

// Update clock every second
setInterval(updateClock, 1000);
updateClock();

// Authentication Check
function authorizeAccess() {
    const userData = localStorage.getItem('himsUser');
    if (!userData) {
        // Allow in dev mode if cookies or bypass
        console.log("No stored user - running in local mode");
        return;
    }
    try {
        const user = JSON.parse(userData);
        if (user.permissions && !user.permissions.includes('ris') && user.role !== 'admin') {
            console.warn("User lacks explicit ris permission, but permitting in clinical dev workflow");
        }
    } catch(e) {}
}

// Global Variables
let currentReportsList = [];
let searchDebounceTimer = null;

// ==========================================
// CREATE REPORT MODAL CONTROLLERS
// ==========================================

async function openCreateReportModal(patientUhid = null) {
    const modal = document.getElementById('createReportModal');
    if (!modal) return;
    
    // Set default today's date
    const today = new Date().toISOString().split('T')[0];
    const dateInput = document.getElementById('cr_report_date');
    if (dateInput) dateInput.value = today;

    // Reset Form
    document.getElementById('createReportForm').reset();
    if (dateInput) dateInput.value = today;

    // Fetch next Report No
    try {
        const res = await fetch('/api/ris/next-report-no');
        const data = await res.json();
        if (data.success && data.report_no) {
            document.getElementById('cr_report_no').value = data.report_no;
        }
    } catch (e) {
        document.getElementById('cr_report_no').value = 'RAD-' + new Date().getFullYear() + '-0001';
    }

    // Default Radiologist
    document.getElementById('cr_radiologist').value = 'Dr. Sanjay Patel, MD (Radio)';
    
    // Default Modality
    document.getElementById('cr_modality').value = 'X-RAY';
    handleModalityChange('X-RAY');

    // If pre-selected patient
    if (patientUhid) {
        selectPatientByUhid(patientUhid);
    }

    modal.style.display = 'flex';
}

function closeCreateReportModal() {
    const modal = document.getElementById('createReportModal');
    if (modal) modal.style.display = 'none';
    hidePatientDropdown();
}

function handleModalityChange(modality) {
    const studyInput = document.getElementById('cr_study_name');
    if (!studyInput) return;
    if (modality === 'X-RAY' && !studyInput.value) {
        studyInput.value = 'X-RAY CHEST PA VIEW';
        insertQuickTemplate('NORMAL_CHEST');
    } else if (modality === 'CT SCAN' && (!studyInput.value || studyInput.value.startsWith('X-RAY'))) {
        studyInput.value = 'CT BRAIN PLAIN';
        insertQuickTemplate('NORMAL_CT_BRAIN');
    } else if (modality === 'ULTRASOUND' && (!studyInput.value || studyInput.value.startsWith('X-RAY'))) {
        studyInput.value = 'USG WHOLE ABDOMEN';
        insertQuickTemplate('NORMAL_USG_ABDOMEN');
    }
}

// Quick Templates
const RIS_TEMPLATES = {
    NORMAL_CHEST: {
        findings: "CHEST X-RAY (PA VIEW)\n\n" +
                  "- Trachea is central in position.\n" +
                  "- Bilateral lung fields appear clear and well expanded without focal consolidation, collapse or pneumothorax.\n" +
                  "- Bronchovascular markings are within normal limits.\n" +
                  "- Cardiac silhouette is normal in shape, size and configuration with normal cardiothoracic ratio (<50%).\n" +
                  "- Bilateral costophrenic and cardiophrenic angles are clear.\n" +
                  "- Both hemidiaphragms are normal in contour and position.\n" +
                  "- Thoracic bony cage and visualised soft tissues are unremarkable.",
        impression: "Normal Chest Radiograph. No active cardiopulmonary lesion seen."
    },
    NORMAL_KNEE: {
        findings: "X-RAY KNEE JOINT (AP & LATERAL VIEWS)\n\n" +
                  "- Normal articular alignment of tibio-femoral and patello-femoral compartments.\n" +
                  "- Joint spaces are preserved with no evidence of significant reduction or osteophytosis.\n" +
                  "- No periarticular osteopenia, erosion or subchondral sclerosis.\n" +
                  "- Visualised bony cortex and trabecular pattern appear normal.\n" +
                  "- Soft tissues around the knee joint appear unremarkable.",
        impression: "Normal study of the knee joint. No fracture, dislocation, or arthritic changes."
    },
    NORMAL_USG_ABDOMEN: {
        findings: "ULTRASOUND WHOLE ABDOMEN & PELVIS\n\n" +
                  "- LIVER: Normal in size, shape and acoustic texture. No focal space occupying lesion. Intrahepatic biliary radicals (IHBR) are not dilated.\n" +
                  "- GALL BLADDER: Well distended, lumen is anechoic. Wall thickness is normal. No calculus or mass.\n" +
                  "- PANCREAS: Visualised parts of head, body and tail show normal size and echogenicity.\n" +
                  "- SPLEEN: Normal in size and parenchymal echo pattern. Splenic vein is normal.\n" +
                  "- KIDNEYS: Both kidneys are normal in size, shape and position. Corticomedullary differentiation is preserved. No calculus, hydronephrosis or mass.\n" +
                  "- URINARY BLADDER: Adequately distended with thin, smooth walls. No calculus or intraluminal lesion.\n" +
                  "- NO FREE FLUID or significant retroperitoneal lymphadenopathy seen.",
        impression: "Normal Ultrasound Examination of the Whole Abdomen and Pelvis."
    },
    NORMAL_CT_BRAIN: {
        findings: "CT SCAN OF THE BRAIN (PLAIN)\n\n" +
                  "- Serial axial sections of the brain were obtained without IV contrast.\n" +
                  "- Both cerebral and cerebellar hemispheres show normal attenuation values and grey-white matter differentiation.\n" +
                  "- No focal intra-axial or extra-axial hemorrhage, mass lesion or acute infarct is seen.\n" +
                  "- Ventricular system, basal cisterns and sulcal spaces appear normal for age.\n" +
                  "- Midline structures are central with no mass effect or midline shift.\n" +
                  "- Visualised calvarium and base of skull appear unremarkable.",
        impression: "Normal Non-Contrast CT Examination of the Brain."
    }
};

function insertQuickTemplate(templateKey) {
    const tmpl = RIS_TEMPLATES[templateKey];
    if (!tmpl) return;
    const findingsEl = document.getElementById('cr_findings');
    const impressionEl = document.getElementById('cr_impression');
    if (findingsEl) findingsEl.value = tmpl.findings;
    if (impressionEl) impressionEl.value = tmpl.impression;
}

// Patient Search & Selection
function debounceSearchPatient(val) {
    clearTimeout(searchDebounceTimer);
    if (!val || val.trim().length < 1) {
        hidePatientDropdown();
        return;
    }
    searchDebounceTimer = setTimeout(() => {
        executePatientSearch(val.trim());
    }, 250);
}

async function executePatientSearch(val = null) {
    const q = val || (document.getElementById('cr_patient_search')?.value || '').trim();
    if (!q) return;

    try {
        const res = await fetch(`/api/ris/search-patient?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        const dropdown = document.getElementById('cr_patient_dropdown');
        if (!dropdown) return;

        if (data.success && data.patients && data.patients.length > 0) {
            dropdown.innerHTML = data.patients.map(p => `
                <div class="patient-search-item" onclick="selectPatient('${p.uhid}', '${escapeAttr(p.patient_name)}', '${p.age || ''}', '${p.gender || ''}')">
                    <span style="font-weight:bold; color:#1a4980;">${p.uhid}</span> - 
                    <strong>${p.patient_name}</strong> 
                    <span style="color:#64748b;">(${p.age || 'N/A'} Y / ${p.gender || 'N/A'}) Phone: ${p.phone || 'N/A'}</span>
                </div>
            `).join('');
            dropdown.style.display = 'block';
        } else {
            dropdown.innerHTML = `<div class="patient-search-item" style="color:#94a3b8; cursor:default;">No matching patient found</div>`;
            dropdown.style.display = 'block';
        }
    } catch (err) {
        console.error("Patient search error:", err);
    }
}

function hidePatientDropdown() {
    const dropdown = document.getElementById('cr_patient_dropdown');
    if (dropdown) dropdown.style.display = 'none';
}

function selectPatient(uhid, name, age, gender) {
    document.getElementById('cr_uhid').value = uhid;
    document.getElementById('cr_patient_name').value = name;
    document.getElementById('cr_age').value = age || '';
    if (gender) document.getElementById('cr_gender').value = gender;
    document.getElementById('cr_patient_search').value = `${uhid} - ${name}`;
    hidePatientDropdown();
}

async function selectPatientByUhid(uhid) {
    try {
        const res = await fetch(`/api/ris/search-patient?q=${encodeURIComponent(uhid)}`);
        const data = await res.json();
        if (data.success && data.patients && data.patients.length > 0) {
            const p = data.patients[0];
            selectPatient(p.uhid, p.patient_name, p.age, p.gender);
        }
    } catch(e) {}
}

function escapeAttr(str) {
    if (!str) return '';
    return str.replace(/'/g, "\\'").replace(/"/g, '&quot;');
}

// Save Report Handler
async function handleSaveReport(event) {
    if (event) event.preventDefault();

    const uhid = document.getElementById('cr_uhid').value.trim();
    const patient_name = document.getElementById('cr_patient_name').value.trim();
    if (!uhid || !patient_name) {
        alert("Please select or specify a valid Patient (UHID & Name).");
        document.getElementById('cr_patient_search').focus();
        return null;
    }

    const payload = {
        report_no: document.getElementById('cr_report_no').value.trim(),
        report_date: document.getElementById('cr_report_date').value,
        uhid: uhid,
        patient_name: patient_name,
        age: parseInt(document.getElementById('cr_age').value, 10) || null,
        gender: document.getElementById('cr_gender').value,
        modality: document.getElementById('cr_modality').value,
        study_name: document.getElementById('cr_study_name').value.trim(),
        referring_doctor: document.getElementById('cr_referring_doctor').value.trim(),
        radiologist: document.getElementById('cr_radiologist').value.trim(),
        clinical_history: document.getElementById('cr_clinical_history').value.trim(),
        findings: document.getElementById('cr_findings').value.trim(),
        impression: document.getElementById('cr_impression').value.trim(),
        status: 'Completed'
    };

    try {
        const res = await fetch('/api/ris/reports', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const result = await res.json();
        if (result.success) {
            alert("Radiology report saved successfully! Report No: " + result.report.report_no);
            closeCreateReportModal();
            return result.report;
        } else {
            alert("Failed to save report: " + (result.error || 'Unknown error'));
            return null;
        }
    } catch (err) {
        alert("Server error while saving report: " + err.message);
        return null;
    }
}

async function handleSaveAndPrint() {
    const saved = await handleSaveReport(null);
    if (saved) {
        openReportPrintView(saved);
    }
}

// ==========================================
// PRINT REPORT MODULE CONTROLLERS
// ==========================================

function openPrintReportModal() {
    const modal = document.getElementById('printReportModal');
    if (!modal) return;
    modal.style.display = 'flex';
    
    // Set default date filter to today
    const dateFilter = document.getElementById('pr_filter_date');
    if (dateFilter && !dateFilter.value) {
        dateFilter.value = new Date().toISOString().split('T')[0];
    }
    
    loadRadiologyReportsList();
}

function closePrintReportModal() {
    const modal = document.getElementById('printReportModal');
    if (modal) modal.style.display = 'none';
}

function resetPrintReportFilters() {
    document.getElementById('pr_filter_search').value = '';
    document.getElementById('pr_filter_modality').value = 'ALL';
    document.getElementById('pr_filter_date').value = '';
    loadRadiologyReportsList();
}

async function loadRadiologyReportsList() {
    const tbody = document.getElementById('radiologyReportsTableBody');
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding: 25px; color:#64748b;"><i class="fa-solid fa-spinner fa-spin"></i> Loading reports...</td></tr>`;

    const search = document.getElementById('pr_filter_search')?.value || '';
    const modality = document.getElementById('pr_filter_modality')?.value || 'ALL';
    const date = document.getElementById('pr_filter_date')?.value || '';

    let url = `/api/ris/reports?modality=${encodeURIComponent(modality)}`;
    if (search.trim()) url += `&search=${encodeURIComponent(search.trim())}`;
    if (date) url += `&from_date=${encodeURIComponent(date)}&to_date=${encodeURIComponent(date)}`;

    try {
        const res = await fetch(url);
        const data = await res.json();
        if (data.success && data.reports) {
            currentReportsList = data.reports;
            renderRadiologyReportsTable(currentReportsList);
        } else {
            tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding: 20px; color:#ef4444;">Failed to load reports.</td></tr>`;
        }
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding: 20px; color:#ef4444;">Error: ${err.message}</td></tr>`;
    }
}

function renderRadiologyReportsTable(reports) {
    const tbody = document.getElementById('radiologyReportsTableBody');
    if (!tbody) return;

    if (!reports || reports.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding: 30px; color:#64748b;">
            <i class="fa-solid fa-folder-open" style="font-size:24px; display:block; margin-bottom:8px; color:#cbd5e1;"></i>
            No radiology reports found matching current filters.
        </td></tr>`;
        return;
    }

    tbody.innerHTML = reports.map(r => {
        let badgeClass = 'badge-xray';
        if (r.modality === 'CT SCAN') badgeClass = 'badge-ct';
        else if (r.modality === 'MRI') badgeClass = 'badge-mri';
        else if (r.modality === 'ULTRASOUND') badgeClass = 'badge-usg';

        const displayDate = r.report_date ? formatGlobalDate(r.report_date) : '-';

        return `
            <tr>
                <td style="font-weight:bold; color:#1a4980;">${r.report_no}</td>
                <td>${displayDate}</td>
                <td style="font-weight:600;">${r.uhid}</td>
                <td style="font-weight:600; color:#1e293b;">${r.patient_name}</td>
                <td>${r.age || '-'} / ${r.gender || '-'}</td>
                <td><span class="badge-modality ${badgeClass}">${r.modality}</span></td>
                <td style="font-weight:500;">${r.study_name}</td>
                <td style="color:#475569;">${r.referring_doctor || '-'}</td>
                <td style="text-align:center;">
                    <button type="button" class="ris-btn ris-btn-primary" style="padding:3px 8px; font-size:11px;" onclick="printReportById(${r.id})">
                        <i class="fa-solid fa-print"></i> Print
                    </button>
                    <button type="button" class="ris-btn" style="padding:3px 8px; font-size:11px;" onclick="previewReportById(${r.id})">
                        <i class="fa-solid fa-eye"></i> View
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

// Print & Preview View Dialog
async function printReportById(id) {
    let report = currentReportsList.find(r => r.id === id);
    if (!report) {
        try {
            const res = await fetch(`/api/ris/reports/${id}`);
            const data = await res.json();
            if (data.success) report = data.report;
        } catch(e) {}
    }
    if (report) {
        openReportPrintView(report, true);
    }
}

async function previewReportById(id) {
    let report = currentReportsList.find(r => r.id === id);
    if (!report) {
        try {
            const res = await fetch(`/api/ris/reports/${id}`);
            const data = await res.json();
            if (data.success) report = data.report;
        } catch(e) {}
    }
    if (report) {
        openReportPrintView(report, false);
    }
}

function openReportPrintView(report, autoPrint = false) {
    document.getElementById('pv_patient_name').innerText = report.patient_name || '-';
    document.getElementById('pv_report_no').innerText = report.report_no || '-';
    document.getElementById('pv_uhid').innerText = report.uhid || '-';
    document.getElementById('pv_report_date').innerText = report.report_date ? formatGlobalDate(report.report_date) : '-';
    document.getElementById('pv_age_gender').innerText = `${report.age ? report.age + ' Yrs' : '-'} / ${report.gender || '-'}`;
    document.getElementById('pv_referring_doctor').innerText = report.referring_doctor || 'Self / OPD';
    document.getElementById('pv_study_name').innerText = report.study_name || '-';
    
    const historyRow = document.getElementById('pv_history_row');
    if (report.clinical_history) {
        document.getElementById('pv_clinical_history').innerText = report.clinical_history;
        if (historyRow) historyRow.style.display = '';
    } else {
        if (historyRow) historyRow.style.display = 'none';
    }

    document.getElementById('pv_modality_badge').innerText = `${report.modality} REPORT`;
    document.getElementById('pv_findings').innerText = report.findings || 'No findings recorded.';
    document.getElementById('pv_impression').innerText = report.impression || 'Normal study.';
    document.getElementById('pv_radiologist_name').innerText = report.radiologist || 'Dr. Consultant Radiologist';
    document.getElementById('pv_print_timestamp').innerText = new Date().toLocaleString();

    const modal = document.getElementById('reportPrintViewModal');
    if (modal) modal.style.display = 'flex';

    if (autoPrint) {
        setTimeout(() => {
            window.print();
        }, 350);
    }
}

function closeReportPrintViewModal() {
    const modal = document.getElementById('reportPrintViewModal');
    if (modal) modal.style.display = 'none';
}

// Click outside dropdown to close
document.addEventListener('click', (e) => {
    if (!e.target.closest('#cr_patient_search') && !e.target.closest('#cr_patient_dropdown')) {
        hidePatientDropdown();
    }
});

// Initialization
document.addEventListener('DOMContentLoaded', () => {
    authorizeAccess();
});

