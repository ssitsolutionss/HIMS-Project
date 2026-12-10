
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

// Ensure RIS starts fresh without re-opening windows or tabs on Chrome refresh
try {
    sessionStorage.removeItem('hims_wm_ris');
    sessionStorage.removeItem('hims_state_ris_open_modals');
    sessionStorage.removeItem('hims_state_ris_open_tabs');
    sessionStorage.removeItem('hims_state_ris_active_tab');
    sessionStorage.removeItem('hims_state_ris_active_subtab');
} catch (e) {}

if (window.HimsWindowManager) {
    window.HimsWindowManager.enableTabBar = false;
    window.HimsWindowManager.disableAutoRestore = true;
}
if (window.HimsPageStateManager) {
    window.HimsPageStateManager.clearOpenModals();
    window.HimsPageStateManager.clearActiveTab();
}

document.addEventListener('DOMContentLoaded', () => {
    try {
        sessionStorage.removeItem('hims_wm_ris');
        sessionStorage.removeItem('hims_state_ris_open_modals');
        sessionStorage.removeItem('hims_state_ris_open_tabs');
        sessionStorage.removeItem('hims_state_ris_active_tab');
    } catch (e) {}

    if (window.HimsWindowManager) {
        window.HimsWindowManager.enableTabBar = false;
        window.HimsWindowManager.disableAutoRestore = true;
    }
    if (window.HimsPageStateManager) {
        window.HimsPageStateManager.clearOpenModals();
        window.HimsPageStateManager.clearActiveTab();
    }
    const existingTabBar = document.getElementById('himsWindowTabBar');
    if (existingTabBar) existingTabBar.remove();

    // Ensure all RIS modality windows and modals are closed on page load / Chrome refresh
    if (typeof closeAllRISWindows === 'function') {
        closeAllRISWindows();
    }
});

// RIS Shell Logic

function updateClock() {
    const now = new Date();
    const clockEl = document.getElementById('clock');
    if (clockEl) {
        clockEl.innerText = now.toLocaleString();
    }
}

// Update clock every second
setInterval(updateClock, 1000);
updateClock();

// Authentication Check
function authorizeAccess() {
    const userData = localStorage.getItem('himsUser');
    if (!userData) {
        window.location.href = 'login.html';
        return;
    }
    const user = JSON.parse(userData);
    if (!user.permissions.includes('ris') && user.role !== 'admin') {
        alert("You do not have permission to access the RIS module.");
        window.location.href = 'dashboard.html';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    authorizeAccess();
});

// Handler for Create Report modality selection
function selectRadiologyModality(modality) {
    console.log("Selected modality:", modality);
    if (modality === 'X-Ray Report' || modality === 'X-Ray') {
        openXRayReportWindow();
    } else if (modality === 'USG Report' || modality === 'USG') {
        openUSGReportWindow();
    } else if (modality === 'CT Report' || modality === 'CT' || modality === 'CT Scan') {
        openCTReportWindow();
    } else if (modality === 'MRI Report' || modality === 'MRI' || modality === 'MR Scan') {
        openMRIReportWindow();
    } else {
        alert(`Create Report (${modality.toUpperCase()}) - Module will open according to configuration.`);
    }
}

// ==========================================
// X-RAY REPORT TEMPLATES DICTIONARY
// ==========================================
const XRAY_TEMPLATES = {
    'CHEST_PA': `EXAMINATION: DIGITAL X-RAY CHEST PA VIEW

CLINICAL INDICATION: Routine pre-operative / health checkup / Cough evaluation.

FINDINGS:
- Trachea is midline in position.
- Bony thorax, thoracic cage, and soft tissues of the chest wall appear normal.
- Cardiac silhouette is normal in size, shape, and configuration. Cardiothoracic ratio is within normal limits (< 50%).
- Aortic arch and mediastinal contours appear normal.
- Both lung fields are clear and normally aerated without evidence of focal consolidations, active parenchymal lesions, masses, or cavitation.
- Bronchovascular markings appear normal.
- Both costophrenic angles and cardiophrenic angles are sharp and clear.
- Both hemidiaphragms are smooth and normal in position and contour.
- Visualized bones show no focal lytic or sclerotic lesions.

IMPRESSION:
NORMAL STUDY OF THE CHEST. NO ACTIVE PULMONARY PARENCHYMAL LESION SEEN.`,

    'CHEST_AP': `EXAMINATION: PORTABLE X-RAY CHEST AP VIEW (BEDSIDE)

CLINICAL INDICATION: Inpatient monitoring / acute respiratory distress.

FINDINGS:
- Portable AP supine/semi-erect view obtained at bedside.
- Endotracheal tube / central venous line / nasogastric tube tip noted in satisfactory position (if applicable).
- Mild magnification of cardiac silhouette noted due to AP projection.
- Trachea is centrally placed.
- Both lung fields show mild increased bronchovascular markings, more in bilateral lower zones.
- No significant pneumothorax or major pleural effusion visualized.
- Bilateral costophrenic sulci appear gross normal.
- Visualized ribs and shoulder girdle are grossly intact.

IMPRESSION:
NO DEFINITE LARGE GROSS CONSOLIDATION OR PNEUMOTHORAX DETECTED ON PORTABLE BED-SIDE AP VIEW.`,

    'KNEE_AP_LAT': `EXAMINATION: DIGITAL X-RAY OF BOTH KNEE JOINTS (AP & LATERAL VIEWS)

CLINICAL INDICATION: Joint pain, crepitus, walking difficulty.

FINDINGS:
- Evaluation of bilateral knee joints reveals maintained bone density.
- Joint space in medial and lateral compartments is symmetrically preserved.
- Mild marginal osteophytes noted along the articular margins of bilateral patellofemoral joints.
- No evidence of cortical break, fracture, or dislocation.
- Patella is normally situated in the trochlear groove.
- Intercondylar eminence and spines are intact and sharp.
- Surrounding periarticular soft tissues appear normal.

IMPRESSION:
MILD DEGENERATIVE OSTEOARTHRITIC CHANGES (GRADE I-II) OF BILATERAL KNEES. NO EVIDENCE OF RECENT FRACTURE.`,

    'LS_SPINE': `EXAMINATION: DIGITAL X-RAY LUMBO-SACRAL (LS) SPINE (AP & LATERAL VIEWS)

CLINICAL INDICATION: Low back pain, radiating numbness.

FINDINGS:
- Normal lordotic curvature of lumbar spine is preserved / mildly straightened due to muscular spasm.
- Vertebral body heights are maintained without signs of anterior wedge collapse or compression fracture.
- Intervertebral disc spaces at L1-L2, L2-L3, L3-L4 are preserved.
- Mild reduction of L4-L5 and L5-S1 intervertebral disc spaces noted.
- Mild anterior and lateral marginal osteophytes seen at L4-L5 vertebral bodies.
- Pedicles, spinous processes, and transverse processes are intact.
- Both sacroiliac joints appear normal.
- Psoas shadows are symmetrically delineated.

IMPRESSION:
MILD LUMBAR SPONDYLOSIS WITH L4-L5, L5-S1 DISC DEGENERATION. NO FRACTURE OR LISTHESIS.`,

    'CERVICAL_SPINE': `EXAMINATION: DIGITAL X-RAY CERVICAL SPINE (AP & LATERAL VIEWS)

CLINICAL INDICATION: Neck pain, cervical radiculopathy.

FINDINGS:
- Normal cervical lordosis is mildly straightened, likely secondary to paraspinal muscle spasm.
- Vertebral bodies show normal alignment and contour.
- No evidence of bony erosion, collapse, or dislocation.
- Mild narrowing of C5-C6 and C6-C7 intervertebral spaces with minimal anterior osteophytosis.
- Atlantoaxial distance and prevertebral soft tissue shadows are within normal limits.
- Neural foramina and facet joints appear grossly unremarkable.

IMPRESSION:
CERVICAL SPONDYLOTIC CHANGES AT C5-C6 AND C6-C7 LEVELS. NO FRACTURE OR SUBLUXATION SEEN.`,

    'ABDOMEN_ERECT': `EXAMINATION: DIGITAL X-RAY ABDOMEN ERECT (PLAIN VIEW)

CLINICAL INDICATION: Acute abdomen, pain, vomiting, suspected obstruction.

FINDINGS:
- Plain radiograph of the abdomen taken in erect posture.
- Normal bowel gas pattern is seen in the stomach and colon.
- No abnormally dilated small or large bowel loops seen.
- No significant air-fluid levels identified.
- No free gas under either dome of the diaphragm (no evidence of pneumoperitoneum).
- Renal and psoas outlines are bilaterally appreciated.
- No radio-opaque calculus or abnormal calcification noted in the urinary tract or pelvic cavity.
- Visualized bony skeleton shows no gross focal pathology.

IMPRESSION:
NO RADIOLOGICAL EVIDENCE OF MECHANICAL BOWEL OBSTRUCTION OR PNEUMOPERITONEUM (PERFORATION).`,

    'PELVIS_HIPS': `EXAMINATION: DIGITAL X-RAY PELVIS WITH BOTH HIPS (AP VIEW)

CLINICAL INDICATION: Hip joint pain / trauma check.

FINDINGS:
- Both femoral heads are spherical and well seated within the acetabular cavities.
- Shenton's lines are continuous and symmetrical bilaterally.
- Joint spaces of both hip joints are well maintained without narrowing.
- Bilateral sacroiliac joints and symphysis pubis show normal articular alignment.
- Iliac blades, ischial tuberosities, and superior/inferior pubic rami are intact with no fracture lines.
- No focal osteolytic or osteoblastic lesions detected.

IMPRESSION:
NORMAL STUDY OF THE PELVIS WITH BOTH HIPS. NO EVIDENCE OF FRACTURE OR AVASCULAR NECROSIS (AVN).`,

    'PNS': `EXAMINATION: DIGITAL X-RAY PARA NASAL SINUSES (WATER'S VIEW)

CLINICAL INDICATION: Facial pain, headache, chronic sinusitis.

FINDINGS:
- Both maxillary antra show normal aeration with no mucosal thickening or air-fluid level.
- Frontal and ethmoidal sinuses appear normally pneumatized.
- Nasal septum appears central / mildly deviated.
- Orbits and orbital margins appear intact.
- Facial bones show no focal fracture or bony pathology.

IMPRESSION:
NORMAL PARANASAL SINUSES. NO EVIDENCE OF ACTIVE SINUSITIS OR AIR-FLUID LEVEL.`
};

// Undo / Redo history stack for the findings editor
let editorHistory = [];
let editorHistoryIndex = -1;

function pushEditorHistory(text) {
    if (editorHistory[editorHistoryIndex] === text) return;
    editorHistory = editorHistory.slice(0, editorHistoryIndex + 1);
    editorHistory.push(text);
    editorHistoryIndex = editorHistory.length - 1;
}

// ==========================================
// X-RAY REPORT WINDOW CONTROLLER FUNCTIONS
// ==========================================

async function openXRayReportWindow() {
    closeAllRISWindows();
    const modal = document.getElementById('xrayReportWindow');
    if (!modal) return;
    
    if (window.HimsWindowManager) {
        window.HimsWindowManager.open('xrayReportWindow', { defaultWidth: 980, defaultHeight: 600, title: 'X-Ray Report', showTabBar: false, showControls: false });
        const existingTabBar = document.getElementById('himsWindowTabBar');
        if (existingTabBar) existingTabBar.remove();
    } else {
        modal.style.display = 'flex';
    }
    
    // Set current date & time
    setLiveDateTime();
    
    // Clear / focus R. No. for user to type Bill No.
    const rNoInput = document.getElementById('xr_r_no');
    if (rNoInput && !rNoInput.value) {
        rNoInput.placeholder = "Enter Bill No...";
    }
    
    // Initialize editor history
    const editor = document.getElementById('xrayFindingsText');
    if (editor) {
        editor.addEventListener('input', () => {
            pushEditorHistory(editor.value);
        });
        if (editorHistory.length === 0) {
            pushEditorHistory(editor.value);
        }
    }
}

function closeXRayReportWindow() {
    if (window.HimsWindowManager) window.HimsWindowManager.close('xrayReportWindow');
    if (window.HimsPageStateManager) window.HimsPageStateManager.trackModalClose('xrayReportWindow');
    const modal = document.getElementById('xrayReportWindow');
    if (modal) {
        modal.style.display = 'none';
    }
}

function setLiveDateTime() {
    const now = new Date();
    const d = String(now.getDate()).padStart(2, '0');
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const y = now.getFullYear();
    const dateFormatted = `${d}-${m}-${y}`;
    
    let hours = now.getHours();
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12; // 0 becomes 12
    const timeFormatted = `${String(hours).padStart(2, '0')}:${minutes} ${ampm}`;
    
    const dateInput = document.getElementById('xr_date');
    const timeInput = document.getElementById('xr_time');
    if (dateInput) dateInput.value = dateFormatted;
    if (timeInput) timeInput.value = timeFormatted;
}

async function fetchNextReportNo() {
    try {
        const res = await fetch('/api/ris/next-report-no?modality=XR');
        const data = await res.json();
        if (data.success && data.report_no) {
            document.getElementById('xr_r_no').value = data.report_no;
        } else {
            const yr = new Date().getFullYear();
            document.getElementById('xr_r_no').value = `XR-${yr}-00001`;
        }
    } catch (e) {
        console.error("Error fetching next report number:", e);
        const yr = new Date().getFullYear();
        document.getElementById('xr_r_no').value = `XR-${yr}-00001`;
    }
}

// Search patient by Bill No (entered in R. No. field) or UHID / OPD / IPD
async function searchPatientByBillNo(billNo) {
    if (!billNo || !billNo.trim()) return;
    
    try {
        const res = await fetch(`/api/ris/search-patient?query=${encodeURIComponent(billNo.trim())}`);
        const data = await res.json();
        
        if (data.success && data.patient) {
            const p = data.patient;
            if (p.name) document.getElementById('xr_name').value = p.name;
            if (p.guardian) document.getElementById('xr_guardian').value = p.guardian;
            if (p.ip_no) document.getElementById('xr_ip_no').value = p.ip_no;
            if (p.address) document.getElementById('xr_address').value = p.address;
            if (p.state) document.getElementById('xr_state').value = p.state;
            if (p.room_no) document.getElementById('xr_room_no').value = p.room_no;
            if (p.age) document.getElementById('xr_age').value = p.age;
            if (p.sex) document.getElementById('xr_sex').value = p.sex;
            if (p.contact) document.getElementById('xr_contact').value = p.contact;
            if (p.dept) document.getElementById('xr_dept').value = p.dept;
            if (p.ref_by) document.getElementById('xr_ref_by').value = p.ref_by;
            
            // Set UHID in C.R.No. box
            const uhidVal = p.uhid || p.cr_no || '';
            document.getElementById('xr_cr_no').value = uhidVal;

            // Set Patient From box (OPD or IPD)
            const fromBox = document.getElementById('xr_patient_from');
            if (fromBox) {
                fromBox.value = p.patient_from === 'IPD' ? 'IPD' : 'OPD';
            }
        } else {
            alert(`No patient record found for Bill / Reference No: ${billNo}`);
        }
    } catch (e) {
        console.error("Error searching patient by bill no:", e);
    }
}

// Search patient by CR.No / UHID
async function searchPatientByCRNo(crNo) {
    if (!crNo || !crNo.trim()) {
        alert("Please enter a C.R. No. or UHID to search.");
        return;
    }
    
    try {
        const res = await fetch(`/api/ris/search-patient?query=${encodeURIComponent(crNo.trim())}`);
        const data = await res.json();
        
        if (data.success && data.patient) {
            const p = data.patient;
            if (p.name) document.getElementById('xr_name').value = p.name;
            if (p.guardian) document.getElementById('xr_guardian').value = p.guardian;
            if (p.ip_no) document.getElementById('xr_ip_no').value = p.ip_no;
            if (p.address) document.getElementById('xr_address').value = p.address;
            if (p.state) document.getElementById('xr_state').value = p.state;
            if (p.room_no) document.getElementById('xr_room_no').value = p.room_no;
            if (p.age) document.getElementById('xr_age').value = p.age;
            if (p.sex) document.getElementById('xr_sex').value = p.sex;
            if (p.contact) document.getElementById('xr_contact').value = p.contact;
            if (p.dept) document.getElementById('xr_dept').value = p.dept;
            if (p.ref_by) document.getElementById('xr_ref_by').value = p.ref_by;
            
            // Set UHID in C.R.No. box
            const uhidVal = p.uhid || p.cr_no || '';
            document.getElementById('xr_cr_no').value = uhidVal;

            // Set Patient From box (OPD or IPD)
            const fromBox = document.getElementById('xr_patient_from');
            if (fromBox) {
                fromBox.value = p.patient_from === 'IPD' ? 'IPD' : 'OPD';
            }
        } else {
            alert(`No patient found matching C.R. No.: ${crNo}. You can enter details manually.`);
        }
    } catch (e) {
        console.error("Error searching patient:", e);
        alert("Error connecting to server to search patient.");
    }
}

function searchPatientLookup() {
    const billOrCr = document.getElementById('xr_r_no').value || document.getElementById('xr_cr_no').value;
    if (!billOrCr) {
        const val = prompt("Enter Bill No. / UHID / CR No. / Mobile Number:");
        if (val) {
            document.getElementById('xr_r_no').value = val.trim();
            searchPatientByBillNo(val.trim());
        }
    } else {
        searchPatientByBillNo(billOrCr);
    }
}

// Template selection handler
function applyXRayTemplate(templateKey) {
    if (!templateKey) return;
    const templateText = XRAY_TEMPLATES[templateKey];
    if (templateText) {
        const editor = document.getElementById('xrayFindingsText');
        if (editor.value.trim() && !confirm("Replace current findings text with this template?")) {
            return;
        }
        editor.value = templateText;
        pushEditorHistory(editor.value);
        editor.focus();
    }
}

// Group filter handler
function applyXRayGroup(groupKey) {
    const templateSelect = document.getElementById('xr_select_template');
    if (!templateSelect) return;
    
    // Auto-select most appropriate template based on group
    if (groupKey === 'CHEST') {
        templateSelect.value = 'CHEST_PA';
        applyXRayTemplate('CHEST_PA');
    } else if (groupKey === 'SKELETAL') {
        templateSelect.value = 'KNEE_AP_LAT';
        applyXRayTemplate('KNEE_AP_LAT');
    } else if (groupKey === 'SPINE') {
        templateSelect.value = 'LS_SPINE';
        applyXRayTemplate('LS_SPINE');
    } else if (groupKey === 'ABDOMEN') {
        templateSelect.value = 'ABDOMEN_ERECT';
        applyXRayTemplate('ABDOMEN_ERECT');
    } else if (groupKey === 'SKULL') {
        templateSelect.value = 'PNS';
        applyXRayTemplate('PNS');
    }
}

// Toolbar action functions
function newXRayReport() {
    if (confirm("Create a new X-Ray report? Current unsaved inputs will be cleared.")) {
        document.getElementById('xr_name').value = '';
        document.getElementById('xr_guardian').value = '';
        document.getElementById('xr_ip_no').value = '';
        document.getElementById('xr_address').value = '';
        document.getElementById('xr_room_no').value = '';
        document.getElementById('xr_age').value = '';
        document.getElementById('xr_sex').value = '';
        document.getElementById('xr_contact').value = '';
        document.getElementById('xr_cr_no').value = '';
        document.getElementById('xr_ref_by').value = '';
        document.getElementById('xr_select_template').value = '';
        document.getElementById('xr_select_group').value = '';
        document.getElementById('xrayFindingsText').value = '';
        setLiveDateTime();
        fetchNextReportNo();
        editorHistory = [];
        editorHistoryIndex = -1;
    }
}

function clearEditor() {
    if (confirm("Clear editor findings?")) {
        const editor = document.getElementById('xrayFindingsText');
        editor.value = '';
        pushEditorHistory('');
    }
}

function undoEditor() {
    if (editorHistoryIndex > 0) {
        editorHistoryIndex--;
        document.getElementById('xrayFindingsText').value = editorHistory[editorHistoryIndex];
    }
}

function redoEditor() {
    if (editorHistoryIndex < editorHistory.length - 1) {
        editorHistoryIndex++;
        document.getElementById('xrayFindingsText').value = editorHistory[editorHistoryIndex];
    }
}

function copyEditorText() {
    const text = document.getElementById('xrayFindingsText').value;
    if (!text) {
        alert("Editor is empty.");
        return;
    }
    navigator.clipboard.writeText(text).then(() => {
        alert("Report findings copied to clipboard!");
    }).catch(() => {
        alert("Could not copy automatically. You can copy using Ctrl+C.");
    });
}

function formatEditorBullet() {
    const editor = document.getElementById('xrayFindingsText');
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    const selectedText = editor.value.substring(start, end);
    const replacement = selectedText ? selectedText.split('\n').map(l => '• ' + l).join('\n') : '• ';
    editor.setRangeText(replacement, start, end, 'end');
    pushEditorHistory(editor.value);
}

function formatEditorIndent() {
    const editor = document.getElementById('xrayFindingsText');
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    editor.setRangeText('    ', start, end, 'end');
    pushEditorHistory(editor.value);
}

function editXRayReport() {
    const editor = document.getElementById('xrayFindingsText');
    editor.focus();
}

// Save Report Function
async function saveXRayReport() {
    const r_no = document.getElementById('xr_r_no').value;
    const name = document.getElementById('xr_name').value.trim();
    const findings = document.getElementById('xrayFindingsText').value.trim();
    
    if (!r_no) {
        alert("Report Number (R. No.) is missing.");
        return;
    }
    if (!name) {
        alert("Please enter patient name before saving.");
        document.getElementById('xr_name').focus();
        return;
    }
    if (!findings) {
        alert("Report findings cannot be empty.");
        document.getElementById('xrayFindingsText').focus();
        return;
    }
    
    const payload = {
        report_no: r_no,
        modality: 'X-Ray',
        patient_from: document.getElementById('xr_patient_from').value,
        cr_no: document.getElementById('xr_cr_no').value,
        uhid: document.getElementById('xr_cr_no').value,
        report_date: document.getElementById('xr_date').value,
        report_time: document.getElementById('xr_time').value,
        patient_name: name,
        guardian_name: document.getElementById('xr_guardian').value,
        ip_no: document.getElementById('xr_ip_no').value,
        address: document.getElementById('xr_address').value,
        state: document.getElementById('xr_state').value,
        room_no: document.getElementById('xr_room_no').value,
        age: document.getElementById('xr_age').value,
        sex: document.getElementById('xr_sex').value,
        contact: document.getElementById('xr_contact').value,
        source: document.getElementById('xr_source').value,
        ref_by: document.getElementById('xr_ref_by').value,
        dept: document.getElementById('xr_dept').value,
        cons_by: document.getElementById('xr_cons_by').value,
        study_name: document.getElementById('xr_select_template').options[document.getElementById('xr_select_template').selectedIndex]?.text || 'X-Ray Examination',
        group_name: document.getElementById('xr_select_group').value,
        findings: findings,
        impression: findings.includes('IMPRESSION:') ? findings.split('IMPRESSION:')[1].trim() : '',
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
            alert(`Report [${r_no}] saved successfully!`);
        } else {
            alert(`Failed to save report: ${result.message}`);
        }
    } catch (e) {
        console.error("Save report error:", e);
        alert("Network or server error occurred while saving report.");
    }
}

// Print Current Report
function printCurrentXRayReport() {
    const r_no = document.getElementById('xr_r_no').value;
    const name = document.getElementById('xr_name').value;
    const date = document.getElementById('xr_date').value;
    const time = document.getElementById('xr_time').value;
    const age = document.getElementById('xr_age').value;
    const sex = document.getElementById('xr_sex').value;
    const guardian = document.getElementById('xr_guardian').value;
    const cr_no = document.getElementById('xr_cr_no').value;
    const ip_no = document.getElementById('xr_ip_no').value;
    const ref_by = document.getElementById('xr_ref_by').value;
    const dept = document.getElementById('xr_dept').value;
    const cons_by = document.getElementById('xr_cons_by').value;
    const findings = document.getElementById('xrayFindingsText').value;

    if (!name || !findings) {
        alert("Please ensure patient name and findings are entered before printing.");
        return;
    }

    const printWin = window.open('', '_blank', 'width=850,height=950');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>X-Ray Report - ${r_no}</title>
            <style>
                body {
                    font-family: Cambria, Georgia, "Times New Roman", serif;
                    padding: 24px;
                    color: #111;
                    font-size: 13px;
                }
                .hospital-header {
                    text-align: center;
                    border-bottom: 2px solid #1a4980;
                    padding-bottom: 8px;
                    margin-bottom: 14px;
                }
                .hospital-title {
                    font-size: 20px;
                    font-weight: bold;
                    color: #1a4980;
                    text-transform: uppercase;
                }
                .dept-title {
                    font-size: 14px;
                    font-weight: bold;
                    color: #444;
                    margin-top: 3px;
                }
                .patient-table {
                    width: 100%;
                    border-collapse: collapse;
                    margin-bottom: 16px;
                }
                .patient-table td {
                    padding: 4px 6px;
                    vertical-align: top;
                }
                .patient-table .label {
                    font-weight: bold;
                    color: #333;
                    width: 15%;
                }
                .findings-area {
                    margin-top: 15px;
                    min-height: 480px;
                    white-space: pre-wrap;
                    line-height: 1.5;
                    font-size: 13px;
                    font-family: Cambria, Georgia, "Times New Roman", serif;
                }
                .signature-area {
                    margin-top: 40px;
                    display: flex;
                    justify-content: space-between;
                    border-top: 1px solid #ccc;
                    padding-top: 15px;
                }
                .sig-box {
                    text-align: center;
                    width: 250px;
                }
                @media print {
                    body { padding: 0; }
                }
            </style>
        </head>
        <body>
            <div class="hospital-header">
                <div class="hospital-title">City General Hospital & Research Centre</div>
                <div class="dept-title">DEPARTMENT OF RADIODIAGNOSIS & IMAGING</div>
                <div style="font-size: 11px; color: #666; margin-top: 2px;">DIGITAL RADIOGRAPHY (X-RAY) REPORT</div>
            </div>

            <table class="patient-table">
                <tr>
                    <td class="label">R. No.:</td>
                    <td style="font-weight: bold;">${r_no}</td>
                    <td class="label">Date / Time:</td>
                    <td>${date} ${time}</td>
                </tr>
                <tr>
                    <td class="label">Patient Name:</td>
                    <td style="font-weight: bold;">${name}</td>
                    <td class="label">Age / Sex:</td>
                    <td>${age ? age + ' Y' : ''} / ${sex || ''}</td>
                </tr>
                <tr>
                    <td class="label">Guardian:</td>
                    <td>${guardian || '-'}</td>
                    <td class="label">C.R. / UHID:</td>
                    <td>${cr_no || '-'}</td>
                </tr>
                <tr>
                    <td class="label">I.P. No.:</td>
                    <td>${ip_no || '-'}</td>
                    <td class="label">Department:</td>
                    <td>${dept || '-'}</td>
                </tr>
                <tr>
                    <td class="label">Ref. By:</td>
                    <td>${ref_by || '-'}</td>
                    <td class="label">Consultant:</td>
                    <td>${cons_by || '-'}</td>
                </tr>
            </table>

            <hr style="border: 0.5px solid #aaa; margin: 10px 0;">

            <div class="findings-area">${findings.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>

            <div class="signature-area">
                <div class="sig-box">
                    <br><br>
                    <strong>Radiology Technologist</strong>
                </div>
                <div class="sig-box">
                    <br><br>
                    <strong>${cons_by || 'Consultant Radiologist'}</strong><br>
                    <span style="font-size: 11px; color: #555;">MD (Radiodiagnosis)</span>
                </div>
            </div>

            <script>
                window.onload = function() {
                    window.print();
                };
            </script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// ========================================================
// ULTRASOUND (USG) REPORT SYSTEM IMPLEMENTATION
// ========================================================

const USG_TEMPLATES = {
    'USG_WHOLE_ABDOMEN_MALE': `ULTRASOUND EXAMINATION OF WHOLE ABDOMEN (MALE)

CLINICAL INDICATION: Abdominal pain / Routine checkup / Dyspeptic symptoms evaluation.

FINDINGS:

• LIVER:
- Liver is normal in size (approx. 13.8 cm) with smooth and regular capsular margins.
- Parenchymal echogenicity is uniform and homogeneous. No focal intrahepatic solid or cystic lesion seen.
- Intrahepatic biliary radicles (IHBR) are not dilated.
- Portal vein is normal in caliber (10.5 mm) with normal hepatopetal flow.

• GALL BLADDER:
- Well-distended with thin, smooth, and uniform walls (< 3.0 mm).
- Lumen is clear and anechoic. No evidence of cholelithiasis, sludge, or polyps.
- Common Bile Duct (CBD) is normal in caliber (< 5.5 mm).

• PANCREAS:
- Visualized head, body, and tail of pancreas show normal size, contour, and homogeneous parenchymal echotexture.
- Main pancreatic duct (MPD) is not dilated. Peripancreatic areas are clear.

• SPLEEN:
- Normal in size (approx. 10.2 cm) with smooth contours and uniform parenchymal echogenicity.
- Splenic vein caliber is normal. No focal splenic lesion seen.

• BOTH KIDNEYS:
- Bilateral kidneys are orthotopic, normal in size, shape, and position.
- Right Kidney measures approx. 10.4 x 4.2 cm; Cortical thickness: 14 mm.
- Left Kidney measures approx. 10.7 x 4.5 cm; Cortical thickness: 15 mm.
- Corticomedullary differentiation is well preserved in both kidneys.
- No evidence of calculus, hydronephrosis, or focal renal mass lesion.
- Bilateral perinephric spaces are unremarkable.

• URINARY BLADDER:
- Adequately distended with normal thin, smooth wall outline.
- Lumen is clear without calculus, diverticulum, or mucosal mass lesion.

• PROSTATE:
- Normal in size and configuration with homogeneous echotexture.
- Approximate prostate volume is ~ 18 cc. No significant median lobe hypertrophy.

• RETROPERITONEUM & PERITONEAL CAVITY:
- Abdominal aorta and IVC are normal in caliber and course.
- No evidence of retroperitoneal, mesenteric, or para-aortic lymphadenopathy.
- No free fluid (ascites) detected in Morrison's pouch, bilateral paracolic gutters, or pelvis.

IMPRESSION:
NORMAL ULTRASONOGRAPHIC STUDY OF WHOLE ABDOMEN. NO SIGNIFICANT ORGANOMEGALY, CALCULUS, OR FOCAL LESION DETECTED.`,

    'USG_WHOLE_ABDOMEN_FEMALE': `ULTRASOUND EXAMINATION OF WHOLE ABDOMEN AND PELVIS (FEMALE)

CLINICAL INDICATION: Lower abdominal pain / Pelvic evaluation / Routine screening.

FINDINGS:

• LIVER:
- Normal in size, contour, and parenchymal echotexture. No focal lesion seen.
- Intrahepatic biliary radicles are not dilated. Portal vein is normal.

• GALL BLADDER & CBD:
- Well-distended, thin-walled, and acalculous. Common bile duct is normal in caliber.

• PANCREAS & SPLEEN:
- Pancreas is normal in size and echotexture; MPD is normal.
- Spleen is normal in size and homogeneous. No focal splenic lesion.

• BOTH KIDNEYS:
- Bilateral kidneys are normal in size, shape, and cortical thickness.
- Corticomedullary differentiation is well maintained.
- No calculus, hydronephrosis, or focal mass lesion visualized in either kidney.

• URINARY BLADDER:
- Well-distended with thin, smooth walls. Lumen is clear without calculus or mass.

• UTERUS:
- Normal anteverted position, measuring approx. 7.6 x 4.4 x 3.2 cm.
- Myometrium exhibits homogeneous echotexture. No focal leiomyoma or adenomyosis seen.
- Endometrial cavity is central and regular. Endometrial thickness measures: 6.8 mm.

• BILATERAL OVARIES & ADNEXA:
- Right Ovary measures approx. 2.8 x 1.7 cm with normal parenchymal stroma and physiological follicles.
- Left Ovary measures approx. 2.7 x 1.8 cm with normal physiological follicular pattern.
- No cystic or solid adnexal mass lesion seen on either side.
- Pouch of Douglas (POD) is clear with no free fluid or collection.

• PERITONEAL CAVITY:
- No ascites or significant intra-abdominal lymphadenopathy.

IMPRESSION:
NORMAL ULTRASONOGRAPHIC STUDY OF WHOLE ABDOMEN AND PELVIS. NO MASS OR PATHOLOGY IDENTIFIED.`,

    'USG_KUB': `ULTRASOUND EXAMINATION OF KIDNEYS, URETERS AND URINARY BLADDER (KUB)

CLINICAL INDICATION: Flank pain / Dysuria / Hematuria evaluation.

FINDINGS:

• RIGHT KIDNEY:
- Normal in size (approx. 10.3 x 4.2 cm), shape, and anatomical location.
- Renal cortex is normal in echogenicity with preserved corticomedullary differentiation.
- Cortical thickness is maintained (approx. 14 mm).
- No evidence of nephrolithiasis, mass, or pelvicalyceal dilatation (No hydronephrosis).

• LEFT KIDNEY:
- Normal in size (approx. 10.6 x 4.4 cm), shape, and anatomical location.
- Renal cortex is normal in echogenicity with preserved corticomedullary differentiation.
- Cortical thickness is maintained (approx. 15 mm).
- No evidence of nephrolithiasis, mass, or pelvicalyceal dilatation (No hydronephrosis).

• URETERS:
- Bilateral visualized proximal and distal ureters are not dilated.
- No obstructive ureteric calculus detected along the visualized course.
- Bilateral ureteric jets identified entering the bladder lumen.

• URINARY BLADDER:
- Well-distended with regular, smooth contours and normal wall thickness.
- Lumen is clear and anechoic. No intravesical calculus, mass, or diverticulum.
- Pre-void bladder volume: approx. 280 ml.
- Post-void residual urine volume (PVRU): approx. 12 ml (Insignificant).

• PROSTATE (If applicable):
- Normal in size (~ 17 cc) and homogeneous parenchymal echotexture.

IMPRESSION:
NORMAL STUDY OF THE KUB REGION. NO EVIDENCE OF RENAL CALCULUS, HYDRONEPHROSIS, OR VESICAL PATHOLOGY.`,

    'USG_OBS_1ST_TRIMESTER': `ULTRASOUND EXAMINATION: OBSTETRIC (FIRST TRIMESTER / EARLY PREGNANCY)

CLINICAL INDICATION: Amenorrhea / Confirmation of pregnancy / Dating scan.

FINDINGS:
- Examination reveals a single well-defined intrauterine gestational sac with regular margins.
- Sac exhibits good, bright, uniform trophoblastic / choriodecidual reaction.
- Fetal pole / embryo is clearly identified within the gestational sac.
- Active fetal cardiac pulsations are visualized.
- Fetal Heart Rate (FHR): 146 bpm, regular.
- Crown-Rump Length (CRL): measures 22 mm, corresponding to 8 weeks 6 days of gestation.
- Mean Sac Diameter (MSD): 28 mm, concordant with CRL.
- Yolk sac: Normal in size (4.0 mm), round, and well-circumscribed.
- Internal cervical os is closed. Cervix measures: 3.6 cm in length.
- Bilateral ovaries and adnexal regions appear normal. No adnexal mass.
- No evidence of subchorionic hemorrhage or free fluid in the pelvic cavity.

IMPRESSION:
SINGLE LIVE INTRAUTERINE PREGNANCY OF APPROX. [ 8-9 ] WEEKS GESTATIONAL AGE.
EXPECTED DATE OF DELIVERY (EDD): BY CRL DATING.`,

    'USG_OBS_2ND_3RD_TRIMESTER': `ULTRASOUND EXAMINATION: OBSTETRIC (2nd / 3rd TRIMESTER ROUTINE & GROWTH)

CLINICAL INDICATION: Antenatal evaluation / Fetal well-being and growth monitoring.

FINDINGS:

• GENERAL FETAL PARAMETERS:
- Gravid uterus with single live intrauterine fetus in Cephalic presentation.
- Active fetal body and limb movements noted during scan.
- Fetal cardiac activity is present and regular; Fetal Heart Rate (FHR): 142 bpm.

• FETAL BIOMETRY:
- Biparietal Diameter (BPD) : 78 mm (corresponds to ~ 31 wks 2 days)
- Head Circumference (HC)   : 285 mm (corresponds to ~ 31 wks 4 days)
- Abdominal Circumf. (AC)   : 272 mm (corresponds to ~ 31 wks 1 day)
- Femur Length (FL)         : 60 mm (corresponds to ~ 31 wks 3 days)
- Composite Average GA      : ~ 31 weeks 2 days (+/- 10 days)
- Estimated Fetal Weight    : approx. 1750 grams (+/- 10%)

• AMNIOTIC FLUID:
- Liquor amnii is adequate in volume.
- Amniotic Fluid Index (AFI): 13.5 cm (Normal range: 8-18 cm). Single deepest pocket: 4.8 cm.

• PLACENTA:
- Placenta is Fundal / Anterior in location, Grade II maturity.
- Lower placental margin is well clear of internal cervical os (> 4.0 cm). No retroplacental clot.

• FETAL ANATOMY SURVEY:
- Fetal skull is oval and intact; midline falx, cavum septum pellucidum, and lateral ventricles normal.
- Face: Normal orbital distance and intact upper lip profile.
- Thorax: Normal lung echogenicity. 4-chamber cardiac view and outflow tracts normal.
- Abdomen: Stomach bubble, intact anterior abdominal wall, bilateral kidneys, and bladder seen.
- Spine: Normal vertebral alignment and intact skin covering.
- Extremities: Both upper and lower limbs visualized with normal segments.

• CERVIX:
- Internal os is closed. Cervical canal is competent and measures: 3.5 cm.

IMPRESSION:
SINGLE LIVE INTRAUTERINE FETUS IN CEPHALIC PRESENTATION OF APPROX. [ 31-32 ] WEEKS GESTATION WITH ADEQUATE LIQUOR AND APPROPRIATE FETAL GROWTH PARAMETERS.`,

    'USG_PELVIS': `ULTRASOUND EXAMINATION OF PELVIS (GYNAECOLOGICAL / NON-GRAVID)

CLINICAL INDICATION: Menstrual irregularities / Dysmenorrhea / Pelvic ache.

FINDINGS:

• UTERUS:
- Uterus is Anteverted, normal in size, measuring approx. 7.8 x 4.2 x 3.2 cm.
- Outer serosal contours are smooth and regular.
- Myometrium demonstrates normal uniform parenchymal echotexture. No focal fibroid seen.
- Endometrial echo is centrally placed, regular, with a thickness of approx. 7.2 mm.

• RIGHT OVARY:
- Normal in size and anatomical position (approx. 3.0 x 1.8 cm).
- Normal stromal echogenicity with peripheral physiological follicular activity.
- No cystic or solid adnexal mass.

• LEFT OVARY:
- Normal in size and anatomical position (approx. 2.9 x 1.9 cm).
- Normal stromal echogenicity with physiological follicles.
- No cyst, mass, or adnexal pathology seen.

• CUL-DE-SAC (POUCH OF DOUGLAS):
- Completely clear. No free fluid, collection, or mass lesion in the pelvic cavity.

IMPRESSION:
NORMAL ULTRASOUND EVALUATION OF FEMALE PELVIS. NO EVIDENCE OF FIBROID, OVARIAN CYST, OR PELVIC MASS.`,

    'USG_SCROTUM': `ULTRASOUND EXAMINATION OF SCROTUM AND TESTES (WITH COLOR DOPPLER)

CLINICAL INDICATION: Scrotal pain / Swelling / Palpable mass evaluation.

FINDINGS:

• RIGHT TESTIS:
- Normal in size (approx. 4.1 x 2.4 x 2.8 cm), shape, and position in the hemiscrotum.
- Testicular parenchyma is homogeneous in echotexture. No focal lytic, cystic, or solid lesion.
- Right epididymis head, body, and tail are normal in size and echogenicity.

• LEFT TESTIS:
- Normal in size (approx. 4.0 x 2.5 x 2.7 cm), shape, and position in the hemiscrotum.
- Testicular parenchyma is homogeneous in echotexture. No focal lytic, cystic, or solid lesion.
- Left epididymis head, body, and tail are normal in size and echogenicity.

• SCROTAL WALL & SAC:
- Scrotal skin and subcutaneous layers are normal in thickness.
- No hydrocele, pyocele, or hematocele seen in either hemiscrotum.
- Pampiniform plexus veins show normal caliber (< 1.8 mm) without varicocele on Valsalva maneuver.

• COLOR DOPPLER EVALUATION:
- Symmetrical normal intra-testicular vascularity noted bilaterally with low-resistance arterial waveforms.
- No evidence of torsion, hypervascularity, or infarction.

IMPRESSION:
NORMAL ULTRASOUND AND COLOR DOPPLER STUDY OF BILATERAL SCROTUM AND TESTES.`,

    'USG_THYROID': `HIGH-RESOLUTION ULTRASOUND OF NECK AND THYROID GLAND

CLINICAL INDICATION: Neck fullness / Thyroid swelling / Thyroid function check.

FINDINGS:

• RIGHT THYROID LOBE:
- Measures approx. 4.2 x 1.4 x 1.5 cm.
- Parenchyma shows homogeneous, normal ground-glass echotexture.
- No focal solid, cystic, or calcified nodule detected.

• LEFT THYROID LOBE:
- Measures approx. 4.1 x 1.3 x 1.4 cm.
- Parenchyma shows uniform echotexture with no focal nodular lesion.

• THYROID ISTHMUS:
- Thin and uniform, measuring approx. 2.8 mm in AP diameter. Unremarkable.

• SURROUNDING STRUCTURES:
- Trachea is midline in position.
- Bilateral common carotid arteries and internal jugular veins are patent with normal Doppler flows.
- No pathologically enlarged cervical lymph nodes noted along levels I to VI bilaterally.

IMPRESSION:
NORMAL HIGH-RESOLUTION ULTRASOUND STUDY OF THE THYROID GLAND AND NECK. NO GOITER OR FOCAL THYROID NODULE SEEN.`,

    'USG_BREAST': `HIGH-RESOLUTION BILATERAL BREAST ULTRASOUND (SONOMAMMOGRAPHY)

CLINICAL INDICATION: Breast pain / Screening / Palpable lump evaluation.

FINDINGS:
- High-frequency linear transducer ultrasound examination of both breasts performed in radial and antiradial planes.
- Both breasts demonstrate normal symmetric fibro-glandular and subcutaneous fatty tissue architecture.
- No well-defined cystic or solid discreet focal mass lesion seen in either breast.
- Ductal architecture is normal without ductal dilatation or intraductal echo.
- Cooper's ligaments, retromammary space, and pectoralis major muscle planes are intact.
- Skin thickness and nipple-areola complexes appear normal bilaterally.
- Bilateral axillary regions show no suspicious or pathological lymphadenopathy.

IMPRESSION:
NORMAL BILATERAL BREAST ULTRASOUND STUDY.
BI-RADS CATEGORY 1: NEGATIVE (ROUTINE ANNUAL SCREENING RECOMMENDED).`,

    'USG_HEPATOBILIARY': `ULTRASOUND EXAMINATION OF HEPATOBILIARY SYSTEM (LIVER & GALL BLADDER)

CLINICAL INDICATION: Right upper quadrant pain / Jaundice / Post-prandial fullness.

FINDINGS:

• LIVER:
- Liver is normal in size (measuring 13.6 cm in mid-clavicular line).
- Hepatic surface is smooth and regular.
- Parenchymal echotexture is uniform and normal. No focal hepatic space-occupying lesion (SOL) seen.
- Intrahepatic biliary radicles (IHBR) are not dilated.
- Main portal vein caliber is normal (10.2 mm) with normal hepatopetal flow.
- Hepatic veins are patent with normal triphasic flow.

• GALL BLADDER:
- Well-distended with regular thin walls (< 2.8 mm).
- Lumen is completely clear and anechoic. No calculus, sludge, or mass seen.
- Murphy's sign is sonographically negative.

• COMMON BILE DUCT (CBD):
- Visualized proximal and mid CBD show normal caliber (4.8 mm). No intraductal calculus or dilatation.

• VISUALIZED PANCREATIC HEAD & DUODENUM:
- Unremarkable.

IMPRESSION:
NORMAL STUDY OF HEPATOBILIARY SYSTEM. NO EVIDENCE OF CHOLELITHIASIS, CHOLECYSTITIS, OR BILIARY DILATATION.`,

    'USG_SWELLING': `HIGH-RESOLUTION ULTRASOUND OF LOCAL SOFT TISSUE SWELLING

CLINICAL INDICATION: Palpable superficial soft tissue swelling / localized lump.

FINDINGS:
- Targeted high-frequency linear ultrasound evaluation performed over the indicated site of swelling.
- Visualized skin, subcutaneous adipose tissue, and muscular fascia studied.
- Findings: Soft tissue planes appear preserved without focal hypoechoic collection, hematoma, or abscess.
- No solid or cystic soft tissue mass identified in the region of interest.
- Color Doppler examination shows normal vascularity without abnormal neovascularization.
- Underlying bony cortex (where visualized) is smooth and intact.

IMPRESSION:
NO SIGNIFICANT CYSTIC OR SOLID SOFT TISSUE MASS OR FLUID COLLECTION DETECTED AT THE EXAMINED SITE.`
};

// Undo / Redo history stack for USG findings editor
let usgEditorHistory = [];
let usgEditorHistoryIndex = -1;

function pushUSGEditorHistory(text) {
    if (usgEditorHistory[usgEditorHistoryIndex] === text) return;
    usgEditorHistory = usgEditorHistory.slice(0, usgEditorHistoryIndex + 1);
    usgEditorHistory.push(text);
    usgEditorHistoryIndex = usgEditorHistory.length - 1;
}

// Open USG Report Window
async function openUSGReportWindow() {
    closeAllRISWindows();
    const modal = document.getElementById('usgReportWindow');
    if (!modal) return;
    
    if (window.HimsWindowManager) {
        window.HimsWindowManager.open('usgReportWindow', { defaultWidth: 980, defaultHeight: 600, title: 'USG Report', showTabBar: false, showControls: false });
        const existingTabBar = document.getElementById('himsWindowTabBar');
        if (existingTabBar) existingTabBar.remove();
    } else {
        modal.style.display = 'flex';
    }
    setLiveUSGDateTime();

    const rNoInput = document.getElementById('usg_r_no');
    if (rNoInput && !rNoInput.value) {
        await fetchNextUSGReportNo();
    }

    const editor = document.getElementById('usgFindingsText');
    if (editor) {
        editor.addEventListener('input', () => {
            pushUSGEditorHistory(editor.value);
        });
        if (usgEditorHistory.length === 0) {
            pushUSGEditorHistory(editor.value);
        }
    }
}

// Close USG Report Window
function closeUSGReportWindow() {
    if (window.HimsWindowManager) window.HimsWindowManager.close('usgReportWindow');
    if (window.HimsPageStateManager) window.HimsPageStateManager.trackModalClose('usgReportWindow');
    const modal = document.getElementById('usgReportWindow');
    if (modal) {
        modal.style.display = 'none';
    }
}

// Set live date and time for USG
function setLiveUSGDateTime() {
    const now = new Date();
    const d = String(now.getDate()).padStart(2, '0');
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const y = now.getFullYear();
    const dateFormatted = `${d}-${m}-${y}`;
    
    let hours = now.getHours();
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const timeFormatted = `${String(hours).padStart(2, '0')}:${minutes} ${ampm}`;
    
    const dateInput = document.getElementById('usg_date');
    const timeInput = document.getElementById('usg_time');
    if (dateInput) dateInput.value = dateFormatted;
    if (timeInput) timeInput.value = timeFormatted;
}

// Fetch Next USG Report Number (USG-YYYY-XXXXX)
async function fetchNextUSGReportNo() {
    try {
        const res = await fetch('/api/ris/next-report-no?modality=USG');
        const data = await res.json();
        if (data.success && data.report_no) {
            document.getElementById('usg_r_no').value = data.report_no;
        } else {
            const yr = new Date().getFullYear();
            document.getElementById('usg_r_no').value = `USG-${yr}-00001`;
        }
    } catch (e) {
        console.error("Error fetching next USG report number:", e);
        const yr = new Date().getFullYear();
        document.getElementById('usg_r_no').value = `USG-${yr}-00001`;
    }
}

// Search patient by Bill No / UHID / OPD / IPD
async function searchUSGPatientByBillNo(billNo) {
    if (!billNo || !billNo.trim()) return;
    
    try {
        const res = await fetch(`/api/ris/search-patient?query=${encodeURIComponent(billNo.trim())}`);
        const data = await res.json();
        
        if (data.success && data.patient) {
            const p = data.patient;
            if (p.name) document.getElementById('usg_name').value = p.name;
            if (p.guardian) document.getElementById('usg_guardian').value = p.guardian;
            if (p.ip_no) document.getElementById('usg_ip_no').value = p.ip_no;
            if (p.address) document.getElementById('usg_address').value = p.address;
            if (p.state) document.getElementById('usg_state').value = p.state;
            if (p.room_no) document.getElementById('usg_room_no').value = p.room_no;
            if (p.age) document.getElementById('usg_age').value = p.age;
            if (p.sex) {
                const s = String(p.sex).toLowerCase();
                document.getElementById('usg_sex').value = s.startsWith('f') ? 'Female' : 'Male';
            }
            if (p.contact) document.getElementById('usg_contact').value = p.contact;
            if (p.dept) {
                const deptEl = document.getElementById('usg_dept');
                if ([...deptEl.options].some(o => o.value === p.dept)) deptEl.value = p.dept;
            }
            if (p.ref_by) {
                const refEl = document.getElementById('usg_ref_by');
                if ([...refEl.options].some(o => o.value === p.ref_by)) refEl.value = p.ref_by;
            }
            
            // Set UHID in C.R.No. box
            const uhidVal = p.uhid || p.cr_no || '';
            document.getElementById('usg_cr_no').value = uhidVal;

            // Set Patient From box (OPD or IPD)
            const fromBox = document.getElementById('usg_patient_from');
            if (fromBox) {
                fromBox.value = p.patient_from === 'IPD' ? 'IPD' : 'OPD';
            }
        } else {
            alert(`No patient record found for Bill / Reference No: ${billNo}`);
        }
    } catch (e) {
        console.error("Error searching patient for USG:", e);
    }
}

// Search patient lookup prompt for USG
function searchUSGPatientLookup() {
    const billOrCr = document.getElementById('usg_r_no').value || document.getElementById('usg_cr_no').value;
    if (!billOrCr) {
        const val = prompt("Enter Bill No. / UHID / CR No. / Mobile Number:");
        if (val) {
            document.getElementById('usg_r_no').value = val.trim();
            searchUSGPatientByBillNo(val.trim());
        }
    } else {
        searchUSGPatientByBillNo(billOrCr);
    }
}

// Apply USG Template
function applyUSGTemplate(templateKey) {
    if (!templateKey) return;
    const templateText = USG_TEMPLATES[templateKey];
    if (templateText) {
        const editor = document.getElementById('usgFindingsText');
        if (editor.value.trim() && !confirm("Replace current findings text with this ultrasound template?")) {
            return;
        }
        editor.value = templateText;
        pushUSGEditorHistory(editor.value);
        editor.focus();
    }
}

// Create new USG Report
function newUSGReport() {
    if (confirm("Create a new Ultra Sound report? Current unsaved inputs will be cleared.")) {
        document.getElementById('usg_name').value = '';
        document.getElementById('usg_guardian').value = '';
        document.getElementById('usg_ip_no').value = '';
        document.getElementById('usg_address').value = '';
        document.getElementById('usg_room_no').value = '';
        document.getElementById('usg_age').value = '';
        document.getElementById('usg_sex').value = 'Female';
        document.getElementById('usg_contact').value = '';
        document.getElementById('usg_cr_no').value = '';
        document.getElementById('usg_select_template').value = '';
        document.getElementById('usgFindingsText').value = '';
        setLiveUSGDateTime();
        fetchNextUSGReportNo();
        usgEditorHistory = [];
        usgEditorHistoryIndex = -1;
    }
}

// Editor Controls
function clearUSGEditor() {
    if (confirm("Clear ultrasound editor findings?")) {
        const editor = document.getElementById('usgFindingsText');
        editor.value = '';
        pushUSGEditorHistory('');
    }
}

function undoUSGEditor() {
    if (usgEditorHistoryIndex > 0) {
        usgEditorHistoryIndex--;
        document.getElementById('usgFindingsText').value = usgEditorHistory[usgEditorHistoryIndex];
    }
}

function redoUSGEditor() {
    if (usgEditorHistoryIndex < usgEditorHistory.length - 1) {
        usgEditorHistoryIndex++;
        document.getElementById('usgFindingsText').value = usgEditorHistory[usgEditorHistoryIndex];
    }
}

function copyUSGEditorText() {
    const text = document.getElementById('usgFindingsText').value;
    if (!text) {
        alert("Editor is empty.");
        return;
    }
    navigator.clipboard.writeText(text).then(() => {
        alert("Ultrasound findings copied to clipboard!");
    }).catch(() => {
        alert("Could not copy automatically. You can copy using Ctrl+C.");
    });
}

function formatUSGEditorBullet() {
    const editor = document.getElementById('usgFindingsText');
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    const selectedText = editor.value.substring(start, end);
    const replacement = selectedText ? selectedText.split('\n').map(l => '• ' + l).join('\n') : '• ';
    editor.setRangeText(replacement, start, end, 'end');
    pushUSGEditorHistory(editor.value);
}

function formatUSGEditorIndent() {
    const editor = document.getElementById('usgFindingsText');
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    editor.setRangeText('    ', start, end, 'end');
    pushUSGEditorHistory(editor.value);
}

function editUSGReport() {
    const editor = document.getElementById('usgFindingsText');
    editor.focus();
}

// Save USG Report
async function saveUSGReport() {
    const r_no = document.getElementById('usg_r_no').value;
    const name = document.getElementById('usg_name').value.trim();
    const findings = document.getElementById('usgFindingsText').value.trim();
    
    if (!r_no) {
        alert("Report Number (R. No.) is missing.");
        return;
    }
    if (!name) {
        alert("Please enter patient name before saving.");
        document.getElementById('usg_name').focus();
        return;
    }
    if (!findings) {
        alert("Ultrasound findings cannot be empty.");
        document.getElementById('usgFindingsText').focus();
        return;
    }

    const templateSelect = document.getElementById('usg_select_template');
    const selectedText = templateSelect.options[templateSelect.selectedIndex]?.text;
    const studyName = (selectedText && selectedText !== 'Select') ? selectedText : 'Ultrasound Examination';
    
    const payload = {
        report_no: r_no,
        modality: 'USG',
        patient_from: document.getElementById('usg_patient_from').value,
        cr_no: document.getElementById('usg_cr_no').value,
        uhid: document.getElementById('usg_cr_no').value,
        report_date: document.getElementById('usg_date').value,
        report_time: document.getElementById('usg_time').value,
        patient_name: name,
        guardian_name: document.getElementById('usg_guardian').value,
        ip_no: document.getElementById('usg_ip_no').value,
        address: document.getElementById('usg_address').value,
        state: document.getElementById('usg_state').value,
        room_no: document.getElementById('usg_room_no').value,
        age: document.getElementById('usg_age').value,
        sex: document.getElementById('usg_sex').value,
        contact: document.getElementById('usg_contact').value,
        source: document.getElementById('usg_source').value,
        ref_by: document.getElementById('usg_ref_by').value,
        dept: document.getElementById('usg_dept').value,
        cons_by: document.getElementById('usg_cons_by').value,
        study_name: studyName,
        group_name: 'Ultrasound (USG)',
        findings: findings,
        impression: findings.includes('IMPRESSION:') ? findings.split('IMPRESSION:')[1].trim() : '',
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
            alert(`Ultra Sound Report [${r_no}] saved successfully!`);
        } else {
            alert(`Failed to save report: ${result.message}`);
        }
    } catch (e) {
        console.error("Save USG report error:", e);
        alert("Network or server error occurred while saving report.");
    }
}

// Print Current USG Report
function printCurrentUSGReport() {
    const r_no = document.getElementById('usg_r_no').value;
    const name = document.getElementById('usg_name').value;
    const date = document.getElementById('usg_date').value;
    const time = document.getElementById('usg_time').value;
    const age = document.getElementById('usg_age').value;
    const sex = document.getElementById('usg_sex').value;
    const guardian = document.getElementById('usg_guardian').value;
    const cr_no = document.getElementById('usg_cr_no').value;
    const ip_no = document.getElementById('usg_ip_no').value;
    const ref_by = document.getElementById('usg_ref_by').value;
    const dept = document.getElementById('usg_dept').value;
    const cons_by = document.getElementById('usg_cons_by').value;
    const templateSelect = document.getElementById('usg_select_template');
    const selectedText = templateSelect.options[templateSelect.selectedIndex]?.text;
    const studyName = (selectedText && selectedText !== 'Select') ? selectedText : 'ULTRASONOGRAPHY REPORT';
    const findings = document.getElementById('usgFindingsText').value;

    if (!name || !findings) {
        alert("Please ensure patient name and ultrasound findings are entered before printing.");
        return;
    }

    const printWin = window.open('', '_blank', 'width=850,height=950');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>USG Report - ${r_no}</title>
            <style>
                body {
                    font-family: Cambria, Georgia, "Times New Roman", serif;
                    padding: 24px;
                    color: #111;
                    font-size: 13px;
                }
                .hospital-header {
                    text-align: center;
                    border-bottom: 2px solid #2e7d32;
                    padding-bottom: 8px;
                    margin-bottom: 14px;
                }
                .hospital-title {
                    font-size: 20px;
                    font-weight: bold;
                    color: #1a4980;
                    text-transform: uppercase;
                }
                .dept-title {
                    font-size: 14px;
                    font-weight: bold;
                    color: #2e7d32;
                    margin-top: 3px;
                }
                .report-study-title {
                    font-size: 13px;
                    font-weight: bold;
                    color: #333;
                    text-align: center;
                    margin-top: 5px;
                    text-decoration: underline;
                }
                .patient-table {
                    width: 100%;
                    border-collapse: collapse;
                    margin-bottom: 14px;
                    border: 1px solid #ddd;
                }
                .patient-table td {
                    padding: 4px 8px;
                    vertical-align: top;
                    font-size: 12.5px;
                }
                .patient-table .label {
                    font-weight: bold;
                    color: #333;
                    width: 15%;
                    background: #f7f9fa;
                }
                .findings-area {
                    margin-top: 15px;
                    min-height: 480px;
                    white-space: pre-wrap;
                    line-height: 1.55;
                    font-size: 13px;
                    font-family: Cambria, Georgia, "Times New Roman", serif;
                }
                .signature-area {
                    margin-top: 40px;
                    display: flex;
                    justify-content: space-between;
                    border-top: 1px solid #ccc;
                    padding-top: 15px;
                }
                .sig-box {
                    text-align: center;
                    width: 260px;
                }
                @media print {
                    body { padding: 0; }
                }
            </style>
        </head>
        <body>
            <div class="hospital-header">
                <div class="hospital-title">City General Hospital & Research Centre</div>
                <div class="dept-title">DEPARTMENT OF RADIODIAGNOSIS & ULTRASONOGRAPHY</div>
                <div class="report-study-title">${studyName}</div>
            </div>

            <table class="patient-table">
                <tr>
                    <td class="label">R. No.:</td>
                    <td style="font-weight: bold; color: #2e7d32;">${r_no}</td>
                    <td class="label">Date / Time:</td>
                    <td>${date} ${time}</td>
                </tr>
                <tr>
                    <td class="label">Patient Name:</td>
                    <td style="font-weight: bold;">${name}</td>
                    <td class="label">Age / Sex:</td>
                    <td>${age ? age + ' Y' : ''} / ${sex || ''}</td>
                </tr>
                <tr>
                    <td class="label">Guardian:</td>
                    <td>${guardian || '-'}</td>
                    <td class="label">C.R. / UHID:</td>
                    <td>${cr_no || '-'}</td>
                </tr>
                <tr>
                    <td class="label">I.P. No.:</td>
                    <td>${ip_no || '-'}</td>
                    <td class="label">Department:</td>
                    <td>${dept || '-'}</td>
                </tr>
                <tr>
                    <td class="label">Ref. By:</td>
                    <td>${ref_by || '-'}</td>
                    <td class="label">Consultant:</td>
                    <td>${cons_by || '-'}</td>
                </tr>
            </table>

            <hr style="border: 0.5px solid #aaa; margin: 8px 0 14px 0;">

            <div class="findings-area">${findings.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>

            <div class="signature-area">
                <div class="sig-box">
                    <br><br>
                    <strong>Sonology Technologist</strong>
                </div>
                <div class="sig-box">
                    <br><br>
                    <strong>${cons_by || 'Dr. Sanjay Patel'}</strong><br>
                    <span style="font-size: 11px; color: #555;">MD (Radiodiagnosis), Consultant Sonologist</span>
                </div>
            </div>

            <script>
                window.onload = function() {
                    window.print();
                };
            </script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// ========================================================
// ========================================================
// PATIENT REPORTS ARCHIVE & UTILITY CONTROLLERS (SECTION 7)
// ========================================================

// Pagination states for all report modals
const patientReportsState = { data: [], currentPage: 1, pageSize: 10, currentModality: 'X-RAY' };
const usgPatientReportsState = { data: [], currentPage: 1, pageSize: 10, currentModality: 'ULTRA' };
const ctPatientReportsState = { data: [], currentPage: 1, pageSize: 10, currentModality: 'CT-SCAN' };
const mriPatientReportsState = { data: [], currentPage: 1, pageSize: 10, currentModality: 'MRI' };
const ecgPatientReportsState = { data: [], currentPage: 1, pageSize: 10, currentModality: 'ECG' };
const mammoPatientReportsState = { data: [], currentPage: 1, pageSize: 10, currentModality: 'MEMMO' };
const dateWiseSummaryState = { data: [], currentPage: 1, pageSize: 10 };
const censusReportState = { data: [], currentPage: 1, pageSize: 10 };
const testStatusState = { data: [], currentPage: 1, pageSize: 10, currentTab: '' };

// Date formatter ensuring strict DD-MM-YYYY output
function formatDisplayDate(val) {
    if (!val) return '-';
    val = String(val).trim();
    if (/^\d{2}-\d{2}-\d{4}$/.test(val)) return val;
    if (/^\d{4}-\d{2}-\d{2}/.test(val)) {
        const parts = val.substring(0, 10).split('-');
        return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
    const d = new Date(val);
    if (!isNaN(d.getTime())) {
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const yyyy = d.getFullYear();
        return `${dd}-${mm}-${yyyy}`;
    }
    return val;
}

// Format UHID and IPD together cleanly without trailing slashes
function formatUhidIpd(r) {
    const uhid = (r.uhid || r.cr_no || '').trim();
    const ipd = (r.ip_no || '').trim();
    if (uhid && ipd) return `${uhid} / ${ipd}`;
    if (uhid) return uhid;
    if (ipd) return ipd;
    return '-';
}

// Format Age and Sex cleanly
function formatAgeSex(r) {
    const age = r.age ? `${r.age} Y` : '';
    const sex = r.sex || '';
    if (age && sex) return `${age} / ${sex}`;
    if (age) return age;
    if (sex) return sex;
    return '-';
}

// Return standardized Status Badge HTML
function getStatusBadge(status) {
    const st = (status || 'Pending').toLowerCase();
    if (st === 'completed') {
        return `<span class="badge-status-completed"><i class="fa-solid fa-circle-check"></i> Completed</span>`;
    } else if (st === 'in progress' || st === 'inprogress') {
        return `<span class="badge-status-inprogress"><i class="fa-solid fa-spinner fa-spin"></i> In Progress</span>`;
    } else {
        return `<span class="badge-status-pending"><i class="fa-solid fa-clock"></i> Pending</span>`;
    }
}

// Modality badge generator
function getModalityBadge(modality, reportNo) {
    const m = (modality || '').toUpperCase();
    const r = (reportNo || '').toUpperCase();
    if (m.includes('ECG') || r.startsWith('ECG')) return `<span class="badge-modality badge-ecg">ECG</span>`;
    if (m.includes('MAMMO') || r.startsWith('MAM')) return `<span class="badge-modality badge-mammo">MAMMO</span>`;
    if (m.includes('MRI') || r.startsWith('MRI')) return `<span class="badge-modality badge-mri">MRI</span>`;
    if (m.includes('CT') || r.startsWith('CT')) return `<span class="badge-modality badge-ct">CT Scan</span>`;
    if (m.includes('USG') || r.startsWith('USG')) return `<span class="badge-modality badge-usg">USG</span>`;
    return `<span class="badge-modality badge-xr">X-Ray</span>`;
}

// Reusable pagination bar renderer
function renderPaginationBar(containerId, state, changeHandlerName) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const total = (state.data || []).length;
    const pageSize = state.pageSize || 10;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    state.currentPage = Math.min(Math.max(1, state.currentPage || 1), totalPages);
    const currentPage = state.currentPage;

    const startIdx = total === 0 ? 0 : (currentPage - 1) * pageSize + 1;
    const endIdx = Math.min(total, currentPage * pageSize);

    let pageButtonsHtml = '';
    const maxButtons = 5;
    let startPage = Math.max(1, currentPage - Math.floor(maxButtons / 2));
    let endPage = Math.min(totalPages, startPage + maxButtons - 1);
    if (endPage - startPage + 1 < maxButtons) {
        startPage = Math.max(1, endPage - maxButtons + 1);
    }

    for (let p = startPage; p <= endPage; p++) {
        pageButtonsHtml += `<button type="button" class="pag-btn ${p === currentPage ? 'active' : ''}" onclick="${changeHandlerName}(${p})">${p}</button>`;
    }

    container.innerHTML = `
        <div class="pagination-info">
            Showing <strong>${startIdx}</strong> to <strong>${endIdx}</strong> of <strong>${total}</strong> records
        </div>
        <div class="pagination-controls">
            <button type="button" class="pag-btn" ${currentPage === 1 ? 'disabled' : ''} onclick="${changeHandlerName}(1)" title="First Page"><i class="fa-solid fa-angles-left"></i></button>
            <button type="button" class="pag-btn" ${currentPage === 1 ? 'disabled' : ''} onclick="${changeHandlerName}(${currentPage - 1})" title="Previous Page"><i class="fa-solid fa-chevron-left"></i> Prev</button>
            <span class="pag-pages" style="display: inline-flex; gap: 3px;">${pageButtonsHtml}</span>
            <button type="button" class="pag-btn" ${currentPage === totalPages || total === 0 ? 'disabled' : ''} onclick="${changeHandlerName}(${currentPage + 1})" title="Next Page">Next <i class="fa-solid fa-chevron-right"></i></button>
            <button type="button" class="pag-btn" ${currentPage === totalPages || total === 0 ? 'disabled' : ''} onclick="${changeHandlerName}(${totalPages})" title="Last Page"><i class="fa-solid fa-angles-right"></i></button>
            <select class="pag-select" onchange="${changeHandlerName}(1, parseInt(this.value, 10))" title="Rows per page">
                <option value="10" ${pageSize === 10 ? 'selected' : ''}>10 / page</option>
                <option value="25" ${pageSize === 25 ? 'selected' : ''}>25 / page</option>
                <option value="50" ${pageSize === 50 ? 'selected' : ''}>50 / page</option>
                <option value="100" ${pageSize === 100 ? 'selected' : ''}>100 / page</option>
            </select>
        </div>
    `;
}

// Close all RIS popup windows and modals
function closeAllRISWindows() {
    ['xrayReportWindow', 'usgReportWindow', 'ctReportWindow', 'mriReportWindow', 
     'patientReportsModal', 'usgPatientReportsModal', 'ctPatientReportsModal',
     'mriPatientReportsModal', 'ecgPatientReportsModal', 'mammoPatientReportsModal',
     'dateWiseSummaryModal', 'radiologyCensusModal', 'testReportStatusModal'].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.style.display = 'none';
            el.classList.remove('active');
        }
        if (window.HimsWindowManager && window.HimsWindowManager.windows.has(id)) {
            window.HimsWindowManager.close(id);
        }
        if (window.HimsPageStateManager) {
            window.HimsPageStateManager.trackModalClose(id);
        }
    });
    const existingTabBar = document.getElementById('himsWindowTabBar');
    if (existingTabBar) existingTabBar.remove();
}

// ========================================================
// A - F: MODALITY PATIENT DETAILS (ECG, X-Ray, USG, CT, MRI, MAMMO)
// ========================================================

function openPatientReportsModal(modality) {
    if (modality === 'USG') {
        openUSGPatientReportsModal();
        return;
    }
    if (modality === 'CT') {
        openCTPatientReportsModal();
        return;
    }
    if (modality === 'MRI') {
        openMRIPatientReportsModal();
        return;
    }
    if (modality === 'ECG') {
        openECGPatientReportsModal();
        return;
    }
    if (modality === 'MAMMO') {
        openMAMMOPatientReportsModal();
        return;
    }
    const modal = document.getElementById('patientReportsModal');
    if (!modal) return;
    
    closeAllRISWindows();
    
    const modalityFilter = document.getElementById('reports_filter_modality');
    const titleEl = document.getElementById('patientReportsModalTitle');
    const modalityMap = { 'X-Ray': 'X-RAY', 'USG': 'ULTRA', 'CT': 'CT-SCAN', 'MRI': 'MRI', 'MAMMO': 'MEMMO' };
    patientReportsState.currentModality = modality ? (modalityMap[modality] || modality) : 'X-RAY';
    patientReportsState.currentPage = 1;
    if (modalityFilter) modalityFilter.value = patientReportsState.currentModality || 'X-RAY';
    const isXRay = patientReportsState.currentModality === 'X-RAY';
    toggleXrayPatientCategoryFilter();
    if (titleEl) {
        titleEl.innerHTML = isXRay
            ? `<i class="fa-solid fa-x-ray" style="color: #1565c0;"></i> X-Ray Patient Details`
            : `<i class="fa-solid fa-file-waveform" style="color: #1565c0;"></i> Radiology & Ultrasound Patient Reports`;
    }
    if (document.getElementById('reports_search_query')) document.getElementById('reports_search_query').value = '';

    modal.style.left = '';
    modal.style.top = '';
    modal.style.width = '';
    modal.style.height = '';
    modal.style.transform = '';
    
    modal.style.display = 'flex';
    const tbody = document.getElementById('reportsTableBody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; color: #777; padding: 25px;">Set the filters and click Show to load radiology bookings.</td></tr>';
}

function toggleXrayPatientCategoryFilter() {
    const categoryFilter = document.getElementById('xrayPatientCategoryFilter');
    const modality = document.getElementById('reports_filter_modality')?.value || patientReportsState.currentModality || 'X-RAY';
    const isXRay = modality === 'X-RAY';
    if (categoryFilter) categoryFilter.style.display = isXRay ? 'flex' : 'none';
    const titleEl = document.getElementById('patientReportsModalTitle');
    if (titleEl && isXRay) {
        titleEl.innerHTML = `<i class="fa-solid fa-x-ray" style="color: #1565c0;"></i> X-Ray Patient Details`;
    } else if (titleEl && !isXRay) {
        titleEl.innerHTML = `<i class="fa-solid fa-file-waveform" style="color: #1565c0;"></i> Radiology & Ultrasound Patient Reports`;
    }
}

function closePatientReportsModal() {
    if (window.HimsWindowManager) window.HimsWindowManager.close('patientReportsModal');
    if (window.HimsPageStateManager) window.HimsPageStateManager.trackModalClose('patientReportsModal');
    const modal = document.getElementById('patientReportsModal');
    if (modal) modal.style.display = 'none';
}

function resetReportsFilters() {
    if (document.getElementById('reports_filter_modality')) document.getElementById('reports_filter_modality').value = 'X-RAY';
    if (document.getElementById('reports_from_date')) document.getElementById('reports_from_date').value = '';
    if (document.getElementById('reports_to_date')) document.getElementById('reports_to_date').value = '';
    if (document.getElementById('reports_search_query')) document.getElementById('reports_search_query').value = '';
    patientReportsState.currentModality = 'X-RAY';
    patientReportsState.currentPage = 1;
    const tbody = document.getElementById('reportsTableBody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; color: #777; padding: 25px;">Set the filters and click Show to load radiology bookings.</td></tr>';
}

function renderPatientReportsHeaders() {
    const thead = document.getElementById('patientReportsThead');
    if (!thead) return;
    if (patientReportsState.currentModality === 'X-RAY') {
        thead.innerHTML = `<tr>
            <th style="width: 55px; text-align: center;">S.No.</th>
            <th style="width: 125px; text-align: center;">Lab No./Receipt No.</th>
            <th style="width: 105px;">C.R. No.</th>
            <th style="width: 105px;">OPD/IPD No.</th>
            <th style="width: 95px;">Patient Type</th>
            <th>Patient Name</th>
            <th>Guardian</th>
            <th style="width: 95px;">Age/Sex</th>
            <th>Address</th>
            <th>Department</th>
            <th style="width: 80px;">Unit</th>
            <th>Test</th>
            <th style="width: 105px; text-align: center;">Billing Date</th>
            <th style="width: 145px; text-align: center;">Report Status</th>
            <th style="width: 180px; text-align: center;">Action</th>
        </tr>`;
        return;
    }
    thead.innerHTML = `<tr>
        <th style="width: 55px; text-align: center;">S.No.</th>
        <th style="width: 105px; text-align: center;">Receipt No.</th>
        <th style="width: 120px;">C.R. No.</th>
        <th style="width: 100px;">IPD No.</th>
        <th>Patient Name</th>
        <th>Test Group</th>
        <th>Test Name</th>
        <th style="width: 105px; text-align: center;">Booking Date</th>
        <th style="width: 145px; text-align: center;">Report Status</th>
        <th style="width: 180px; text-align: center;">Action</th>
    </tr>`;
}

async function loadPatientReportsList() {
    const tbody = document.getElementById('reportsTableBody');
    if (!tbody) return;

    const modality = document.getElementById('reports_filter_modality')?.value || patientReportsState.currentModality || 'X-RAY';
    patientReportsState.currentModality = modality;
    renderPatientReportsHeaders();

    const isXRay = modality === 'X-RAY';
    const colCount = isXRay ? 15 : 10;
    tbody.innerHTML = `<tr><td colspan="${colCount}" style="text-align: center; color: #777; padding: 25px;"><i class="fa-solid fa-spinner fa-spin"></i> Loading records...</td></tr>`;
    const from_date = document.getElementById('reports_from_date')?.value || '';
    const to_date = document.getElementById('reports_to_date')?.value || '';
    const search = document.getElementById('reports_search_query')?.value || '';
    const params = new URLSearchParams();
    if (modality) params.set('modality', modality);
    if (from_date) params.set('from_date', from_date);
    if (to_date) params.set('to_date', to_date);
    if (search.trim()) params.set('search', search.trim());
    if (isXRay) {
        params.set('category', document.getElementById('xray_patient_category')?.value || 'OPD');
    }

    try {
        const res = await fetch(`/api/ris/print-bookings?${params.toString()}`);
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.message || 'Unable to load radiology bookings.');
        patientReportsState.data = Array.isArray(data.bookings) ? data.bookings : [];
        patientReportsState.currentPage = 1;
        renderPatientReportsPage();
    } catch (e) {
        console.error("Error loading patient reports list:", e);
        tbody.innerHTML = `<tr><td colspan="${colCount}" style="text-align: center; color: #c62828; padding: 25px;">Error loading radiology bookings.</td></tr>`;
    }
}

function renderPatientReportsPage() {
    const tbody = document.getElementById('reportsTableBody');
    if (!tbody) return;

    const isXRay = patientReportsState.currentModality === 'X-RAY';
    const colCount = isXRay ? 15 : 10;
    const reports = patientReportsState.data || [];

    if (reports.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="${colCount}" style="text-align: center; color: #888; padding: 35px 20px;">
                    <i class="fa-solid fa-folder-open" style="font-size: 28px; color: #b0bec5; display: block; margin-bottom: 8px;"></i>
                    <div style="font-size: 13px; font-weight: 600; color: #546e7a;">No booked investigations found matching the selected filters.</div>
                </td>
            </tr>
        `;
        renderPaginationBar('patientReportsPaginationBar', patientReportsState, 'changePatientReportsPage');
        return;
    }

    const pageSize = patientReportsState.pageSize || 10;
    const start = (patientReportsState.currentPage - 1) * pageSize;
    const paged = reports.slice(start, start + pageSize);

    const escapeText = value => String(value || '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
    tbody.innerHTML = paged.map((r, idx) => {
        const sNo = start + idx + 1;
        const ready = r.report_status === 'ready' && r.report_no;
        const status = ready
            ? '<span class="badge-status-completed"><i class="fa-solid fa-circle-check"></i> Saved / Ready to Print</span>'
            : '<span class="badge-status-pending"><i class="fa-solid fa-clock"></i> Pending</span>';
        const action = ready
            ? `<button type="button" class="xray-tool-btn saved-report-preview" data-report-no="${escapeText(r.report_no)}" style="border: 1px solid #99c2a6; background: #eefbf1;" title="View and print the saved report"><i class="fa-solid fa-print"></i> View / Print Report</button>`
            : '<span style="color: #777;">Report not saved</span>';
        if (isXRay) {
            const ageSex = [r.age, r.gender].filter(value => value !== null && value !== undefined && String(value).trim()).join(' / ') || '-';
            return `<tr>
                <td style="text-align: center; font-weight: 600; color: #555;">${sNo}</td>
                <td style="text-align: center;">${escapeText(r.receipt_no || '-')}</td>
                <td>${escapeText(r.cr_no || '-')}</td>
                <td>${escapeText(r.registration_no || '-')}</td>
                <td>${escapeText(r.patient_category || '-')}</td>
                <td><strong>${escapeText(r.patient_name || '-')}</strong></td>
                <td>${escapeText(r.guardian_name || '-')}</td>
                <td>${escapeText(ageSex)}</td>
                <td>${escapeText(r.full_address || '-')}</td>
                <td>${escapeText(r.department_name || '-')}</td>
                <td>${escapeText(r.unit_name || '-')}</td>
                <td>${escapeText(r.test_name || '-')}</td>
                <td style="text-align: center;">${escapeText(formatDisplayDate(r.booking_date))}</td>
                <td style="text-align: center;">${status}</td>
                <td style="text-align: center; white-space: nowrap;">${action}</td>
            </tr>`;
        }
        return `<tr>
            <td style="text-align: center; font-weight: 600; color: #555;">${sNo}</td>
            <td style="text-align: center;">${escapeText(r.receipt_no || '-')}</td>
            <td>${escapeText(r.cr_no || '-')}</td>
            <td>${escapeText(r.ipd_no || '-')}</td>
            <td><strong>${escapeText(r.patient_name || '-')}</strong></td>
            <td>${escapeText(r.test_group || r.test_sub_group || '-')}</td>
            <td>${escapeText(r.test_name || '-')}</td>
            <td style="text-align: center;">${escapeText(formatDisplayDate(r.booking_date))}</td>
            <td style="text-align: center;">${status}</td>
            <td style="text-align: center; white-space: nowrap;">${action}</td>
        </tr>`;
    }).join('');

    tbody.querySelectorAll('.saved-report-preview').forEach(button => {
        button.addEventListener('click', () => previewSavedRisReport(button.dataset.reportNo));
    });

    renderPaginationBar('patientReportsPaginationBar', patientReportsState, 'changePatientReportsPage');
}

function changePatientReportsPage(newPage, newSize) {
    if (newSize) patientReportsState.pageSize = newSize;
    if (newPage) patientReportsState.currentPage = newPage;
    renderPatientReportsPage();
}

function printPatientReportsTable() {
    const tableHtml = document.getElementById('reportsTableBody')?.parentElement?.outerHTML;
    const modality = document.getElementById('reports_filter_modality')?.value || patientReportsState.currentModality || 'All Modalities';
    const dept = document.getElementById('reports_filter_dept')?.value || 'All Departments';
    const fromDate = document.getElementById('reports_from_date')?.value || 'Start';
    const toDate = document.getElementById('reports_to_date')?.value || 'Present';
    
    const printWin = window.open('', '_blank', 'width=950,height=900');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>${modality} Patient Reports List</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 25px; color: #111; font-size: 12px; }
                .hospital-header { text-align: center; border-bottom: 2px solid #1565c0; padding-bottom: 8px; margin-bottom: 12px; }
                .hospital-title { font-size: 20px; font-weight: bold; color: #1a4980; text-transform: uppercase; }
                .dept-title { font-size: 14px; font-weight: bold; color: #1565c0; margin-top: 2px; }
                .filter-info { margin-bottom: 12px; font-size: 11.5px; color: #444; background: #f0f7fd; padding: 6px 10px; border-left: 3px solid #1565c0; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; }
                th { background: #dbe8f5; color: #1a4980; padding: 6px 8px; border: 1px solid #b6ccdf; text-align: left; }
                td { padding: 6px 8px; border: 1px solid #ddd; }
                button { display: none !important; }
                .badge-modality { font-weight: bold; }
                @media print { body { padding: 0; } }
            </style>
        </head>
        <body>
            <div class="hospital-header">
                <div class="hospital-title">City General Hospital & Research Centre</div>
                <div class="dept-title">DEPARTMENT OF RADIODIAGNOSIS - ${modality.toUpperCase()} PATIENT RECORDS</div>
            </div>
            <div class="filter-info">
                <strong>Modality:</strong> ${modality} &nbsp;|&nbsp; <strong>Department:</strong> ${dept} &nbsp;|&nbsp; <strong>Period:</strong> ${fromDate} to ${toDate} &nbsp;|&nbsp; <strong>Generated On:</strong> ${new Date().toLocaleString()}
            </div>
            ${tableHtml}
            <script>window.onload = function() { window.print(); };</script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// ========================================================
// USG PATIENT DETAILS CONTROLLERS
// ========================================================

function openUSGPatientReportsModal() {
    const modal = document.getElementById('usgPatientReportsModal');
    if (!modal) return;

    closeAllRISWindows();

    usgPatientReportsState.currentModality = 'ULTRA';
    usgPatientReportsState.currentPage = 1;

    const today = new Date().toISOString().split('T')[0];
    const fromEl = document.getElementById('usg_reports_from_date');
    const toEl = document.getElementById('usg_reports_to_date');
    if (fromEl && !fromEl.value) fromEl.value = today;
    if (toEl && !toEl.value) toEl.value = today;
    if (document.getElementById('usg_reports_search_query')) {
        document.getElementById('usg_reports_search_query').value = '';
    }

    modal.style.left = '';
    modal.style.top = '';
    modal.style.width = '';
    modal.style.height = '';
    modal.style.transform = '';

    modal.style.display = 'flex';
    const tbody = document.getElementById('usgReportsTableBody');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="13" style="text-align: center; color: #777; padding: 25px;">Set the filters and click Show to load ultrasound bookings.</td></tr>';
    }
}

function closeUSGPatientReportsModal() {
    if (window.HimsWindowManager) window.HimsWindowManager.close('usgPatientReportsModal');
    if (window.HimsPageStateManager) window.HimsPageStateManager.trackModalClose('usgPatientReportsModal');
    const modal = document.getElementById('usgPatientReportsModal');
    if (modal) modal.style.display = 'none';
}

function resetUSGReportsFilters() {
    const today = new Date().toISOString().split('T')[0];
    if (document.getElementById('usg_reports_from_date')) document.getElementById('usg_reports_from_date').value = today;
    if (document.getElementById('usg_reports_to_date')) document.getElementById('usg_reports_to_date').value = today;
    if (document.getElementById('usg_patient_category')) document.getElementById('usg_patient_category').value = 'OPD';
    if (document.getElementById('usg_reports_search_query')) document.getElementById('usg_reports_search_query').value = '';
    usgPatientReportsState.currentModality = 'ULTRA';
    usgPatientReportsState.currentPage = 1;
    const tbody = document.getElementById('usgReportsTableBody');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="13" style="text-align: center; color: #777; padding: 25px;">Set the filters and click Show to load ultrasound bookings.</td></tr>';
    }
}

async function loadUSGPatientReportsList() {
    const tbody = document.getElementById('usgReportsTableBody');
    if (!tbody) return;

    const colCount = 13;
    tbody.innerHTML = `<tr><td colspan="${colCount}" style="text-align: center; color: #777; padding: 25px;"><i class="fa-solid fa-spinner fa-spin"></i> Loading ultrasound records...</td></tr>`;

    const from_date = document.getElementById('usg_reports_from_date')?.value || '';
    const to_date = document.getElementById('usg_reports_to_date')?.value || '';
    const search = document.getElementById('usg_reports_search_query')?.value || '';
    const category = document.getElementById('usg_patient_category')?.value || 'OPD';

    const params = new URLSearchParams();
    params.set('modality', 'ULTRA');
    if (from_date) params.set('from_date', from_date);
    if (to_date) params.set('to_date', to_date);
    if (search.trim()) params.set('search', search.trim());
    if (category) params.set('category', category);

    try {
        const res = await fetch(`/api/ris/print-bookings?${params.toString()}`);
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.message || 'Unable to load ultrasound bookings.');
        usgPatientReportsState.data = Array.isArray(data.bookings) ? data.bookings : [];
        usgPatientReportsState.currentPage = 1;
        renderUSGPatientReportsPage();
    } catch (e) {
        console.error("Error loading USG patient reports list:", e);
        tbody.innerHTML = `<tr><td colspan="${colCount}" style="text-align: center; color: #c62828; padding: 25px;">Error loading ultrasound bookings.</td></tr>`;
    }
}

function renderUSGPatientReportsPage() {
    const tbody = document.getElementById('usgReportsTableBody');
    if (!tbody) return;

    const colCount = 13;
    const reports = usgPatientReportsState.data || [];

    if (reports.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="${colCount}" style="text-align: center; color: #888; padding: 35px 20px;">
                    <i class="fa-solid fa-folder-open" style="font-size: 28px; color: #b0bec5; display: block; margin-bottom: 8px;"></i>
                    <div style="font-size: 13px; font-weight: 600; color: #546e7a;">No booked ultrasound investigations found matching the selected filters.</div>
                </td>
            </tr>
        `;
        renderPaginationBar('usgPatientReportsPaginationBar', usgPatientReportsState, 'changeUSGPatientReportsPage');
        return;
    }

    const pageSize = usgPatientReportsState.pageSize || 10;
    const start = (usgPatientReportsState.currentPage - 1) * pageSize;
    const paged = reports.slice(start, start + pageSize);

    const escapeText = value => String(value || '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
    tbody.innerHTML = paged.map((r, idx) => {
        const sNo = start + idx + 1;
        const ready = r.report_status === 'ready' && r.report_no;
        const status = ready
            ? '<span class="badge-status-completed"><i class="fa-solid fa-circle-check"></i> Saved / Ready to Print</span>'
            : '<span class="badge-status-pending"><i class="fa-solid fa-clock"></i> Pending</span>';
        const action = ready
            ? `<button type="button" class="xray-tool-btn saved-report-preview" data-report-no="${escapeText(r.report_no)}" style="border: 1px solid #99c2a6; background: #eefbf1;" title="View and print the saved report"><i class="fa-solid fa-print"></i> View / Print Report</button>`
            : '<span style="color: #777;">Report not saved</span>';

        const ageSex = [r.age, r.gender].filter(value => value !== null && value !== undefined && String(value).trim()).join(' / ') || '-';
        const labCrDisplay = `<div><strong>${escapeText(r.receipt_no || '-')}</strong></div>${r.cr_no ? `<div style="font-size: 11px; color: #555;">${escapeText(r.cr_no)}</div>` : ''}`;
        const ipNoDisplay = escapeText(r.ipd_no || r.registration_no || '-');

        return `<tr>
            <td style="text-align: center; font-weight: 600; color: #555;">${sNo}</td>
            <td style="text-align: center;">${labCrDisplay}</td>
            <td style="text-align: center;">${ipNoDisplay}</td>
            <td><strong>${escapeText(r.patient_name || '-')}</strong></td>
            <td>${escapeText(r.guardian_name || '-')}</td>
            <td style="text-align: center;">${escapeText(ageSex)}</td>
            <td>${escapeText(r.full_address || '-')}</td>
            <td>${escapeText(r.department_name || '-')}</td>
            <td style="text-align: center;">${escapeText(r.unit_name || '-')}</td>
            <td>${escapeText(r.test_name || '-')}</td>
            <td style="text-align: center;">${escapeText(formatDisplayDate(r.booking_date))}</td>
            <td style="text-align: center;">${status}</td>
            <td style="text-align: center; white-space: nowrap;">${action}</td>
        </tr>`;
    }).join('');

    tbody.querySelectorAll('.saved-report-preview').forEach(button => {
        button.addEventListener('click', () => previewSavedRisReport(button.dataset.reportNo));
    });

    renderPaginationBar('usgPatientReportsPaginationBar', usgPatientReportsState, 'changeUSGPatientReportsPage');
}

function changeUSGPatientReportsPage(newPage, newSize) {
    if (newSize) usgPatientReportsState.pageSize = newSize;
    if (newPage) usgPatientReportsState.currentPage = newPage;
    renderUSGPatientReportsPage();
}

function printUSGPatientReportsTable() {
    const tableHtml = document.getElementById('usgReportsTableBody')?.parentElement?.outerHTML;
    const fromDate = document.getElementById('usg_reports_from_date')?.value || 'Start';
    const toDate = document.getElementById('usg_reports_to_date')?.value || 'Present';
    const cat = document.getElementById('usg_patient_category')?.value || 'All';
    
    const printWin = window.open('', '_blank', 'width=950,height=900');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>USG Patient Reports List</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 25px; color: #111; font-size: 12px; }
                .hospital-header { text-align: center; border-bottom: 2px solid #2e7d32; padding-bottom: 8px; margin-bottom: 12px; }
                .hospital-title { font-size: 20px; font-weight: bold; color: #1a4980; text-transform: uppercase; }
                .dept-title { font-size: 14px; font-weight: bold; color: #2e7d32; margin-top: 2px; }
                .filter-info { margin-bottom: 12px; font-size: 11.5px; color: #444; background: #f0fdf4; padding: 6px 10px; border-left: 3px solid #2e7d32; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; }
                th { background: #e8f5e9; color: #1b5e20; padding: 6px 8px; border: 1px solid #c8e6c9; text-align: left; }
                td { padding: 6px 8px; border: 1px solid #ddd; }
                button { display: none !important; }
                @media print { body { padding: 0; } }
            </style>
        </head>
        <body>
            <div class="hospital-header">
                <div class="hospital-title">City General Hospital & Research Centre</div>
                <div class="dept-title">DEPARTMENT OF RADIODIAGNOSIS - ULTRASOUND (USG) PATIENT RECORDS</div>
            </div>
            <div class="filter-info">
                <strong>Modality:</strong> USG &nbsp;|&nbsp; <strong>Category:</strong> ${cat} &nbsp;|&nbsp; <strong>Period:</strong> ${fromDate} to ${toDate} &nbsp;|&nbsp; <strong>Generated On:</strong> ${new Date().toLocaleString()}
            </div>
            ${tableHtml}
            <script>window.onload = function() { window.print(); };<\/script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// ========================================================
// CT PATIENT DETAILS CONTROLLERS
// ========================================================

function openCTPatientReportsModal() {
    const modal = document.getElementById('ctPatientReportsModal');
    if (!modal) return;

    closeAllRISWindows();

    ctPatientReportsState.currentModality = 'CT-SCAN';
    ctPatientReportsState.currentPage = 1;

    const today = new Date().toISOString().split('T')[0];
    const fromEl = document.getElementById('ct_reports_from_date');
    const toEl = document.getElementById('ct_reports_to_date');
    if (fromEl && !fromEl.value) fromEl.value = today;
    if (toEl && !toEl.value) toEl.value = today;
    if (document.getElementById('ct_reports_search_query')) {
        document.getElementById('ct_reports_search_query').value = '';
    }

    modal.style.left = '';
    modal.style.top = '';
    modal.style.width = '';
    modal.style.height = '';
    modal.style.transform = '';

    modal.style.display = 'flex';
    const tbody = document.getElementById('ctReportsTableBody');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="13" style="text-align: center; color: #777; padding: 25px;">Set the filters and click Show to load CT scan bookings.</td></tr>';
    }
}

function closeCTPatientReportsModal() {
    if (window.HimsWindowManager) window.HimsWindowManager.close('ctPatientReportsModal');
    if (window.HimsPageStateManager) window.HimsPageStateManager.trackModalClose('ctPatientReportsModal');
    const modal = document.getElementById('ctPatientReportsModal');
    if (modal) modal.style.display = 'none';
}

function resetCTReportsFilters() {
    const today = new Date().toISOString().split('T')[0];
    if (document.getElementById('ct_reports_from_date')) document.getElementById('ct_reports_from_date').value = today;
    if (document.getElementById('ct_reports_to_date')) document.getElementById('ct_reports_to_date').value = today;
    if (document.getElementById('ct_patient_category')) document.getElementById('ct_patient_category').value = 'OPD';
    if (document.getElementById('ct_reports_search_query')) document.getElementById('ct_reports_search_query').value = '';
    ctPatientReportsState.currentModality = 'CT-SCAN';
    ctPatientReportsState.currentPage = 1;
    const tbody = document.getElementById('ctReportsTableBody');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="13" style="text-align: center; color: #777; padding: 25px;">Set the filters and click Show to load CT scan bookings.</td></tr>';
    }
}

async function loadCTPatientReportsList() {
    const tbody = document.getElementById('ctReportsTableBody');
    if (!tbody) return;

    const colCount = 13;
    tbody.innerHTML = `<tr><td colspan="${colCount}" style="text-align: center; color: #777; padding: 25px;"><i class="fa-solid fa-spinner fa-spin"></i> Loading CT scan records...</td></tr>`;

    const from_date = document.getElementById('ct_reports_from_date')?.value || '';
    const to_date = document.getElementById('ct_reports_to_date')?.value || '';
    const search = document.getElementById('ct_reports_search_query')?.value || '';
    const category = document.getElementById('ct_patient_category')?.value || 'OPD';

    const params = new URLSearchParams();
    params.set('modality', 'CT-SCAN');
    if (from_date) params.set('from_date', from_date);
    if (to_date) params.set('to_date', to_date);
    if (search.trim()) params.set('search', search.trim());
    if (category) params.set('category', category);

    try {
        const res = await fetch(`/api/ris/print-bookings?${params.toString()}`);
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.message || 'Unable to load CT scan bookings.');
        ctPatientReportsState.data = Array.isArray(data.bookings) ? data.bookings : [];
        ctPatientReportsState.currentPage = 1;
        renderCTPatientReportsPage();
    } catch (e) {
        console.error("Error loading CT patient reports list:", e);
        tbody.innerHTML = `<tr><td colspan="${colCount}" style="text-align: center; color: #c62828; padding: 25px;">Error loading CT scan bookings.</td></tr>`;
    }
}

function renderCTPatientReportsPage() {
    const tbody = document.getElementById('ctReportsTableBody');
    if (!tbody) return;

    const colCount = 13;
    const reports = ctPatientReportsState.data || [];

    if (reports.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="${colCount}" style="text-align: center; color: #888; padding: 35px 20px;">
                    <i class="fa-solid fa-folder-open" style="font-size: 28px; color: #b0bec5; display: block; margin-bottom: 8px;"></i>
                    <div style="font-size: 13px; font-weight: 600; color: #546e7a;">No booked CT scan investigations found matching the selected filters.</div>
                </td>
            </tr>
        `;
        renderPaginationBar('ctPatientReportsPaginationBar', ctPatientReportsState, 'changeCTPatientReportsPage');
        return;
    }

    const pageSize = ctPatientReportsState.pageSize || 10;
    const start = (ctPatientReportsState.currentPage - 1) * pageSize;
    const paged = reports.slice(start, start + pageSize);

    const escapeText = value => String(value || '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
    tbody.innerHTML = paged.map((r, idx) => {
        const sNo = start + idx + 1;
        const ready = r.report_status === 'ready' && r.report_no;
        const status = ready
            ? '<span class="badge-status-completed"><i class="fa-solid fa-circle-check"></i> Saved / Ready to Print</span>'
            : '<span class="badge-status-pending"><i class="fa-solid fa-clock"></i> Pending</span>';
        const action = ready
            ? `<button type="button" class="xray-tool-btn saved-report-preview" data-report-no="${escapeText(r.report_no)}" style="border: 1px solid #99c2a6; background: #eefbf1;" title="View and print the saved report"><i class="fa-solid fa-print"></i> View / Print Report</button>`
            : '<span style="color: #777;">Report not saved</span>';

        const ageSex = [r.age, r.gender].filter(value => value !== null && value !== undefined && String(value).trim()).join(' / ') || '-';
        const labCrDisplay = `<div><strong>${escapeText(r.receipt_no || '-')}</strong></div>${r.cr_no ? `<div style="font-size: 11px; color: #555;">${escapeText(r.cr_no)}</div>` : ''}`;
        const ipNoDisplay = escapeText(r.ipd_no || r.registration_no || '-');

        return `<tr>
            <td style="text-align: center; font-weight: 600; color: #555;">${sNo}</td>
            <td style="text-align: center;">${labCrDisplay}</td>
            <td style="text-align: center;">${ipNoDisplay}</td>
            <td><strong>${escapeText(r.patient_name || '-')}</strong></td>
            <td>${escapeText(r.guardian_name || '-')}</td>
            <td style="text-align: center;">${escapeText(ageSex)}</td>
            <td>${escapeText(r.full_address || '-')}</td>
            <td>${escapeText(r.department_name || '-')}</td>
            <td style="text-align: center;">${escapeText(r.unit_name || '-')}</td>
            <td>${escapeText(r.test_name || '-')}</td>
            <td style="text-align: center;">${escapeText(formatDisplayDate(r.booking_date))}</td>
            <td style="text-align: center;">${status}</td>
            <td style="text-align: center; white-space: nowrap;">${action}</td>
        </tr>`;
    }).join('');

    tbody.querySelectorAll('.saved-report-preview').forEach(button => {
        button.addEventListener('click', () => previewSavedRisReport(button.dataset.reportNo));
    });

    renderPaginationBar('ctPatientReportsPaginationBar', ctPatientReportsState, 'changeCTPatientReportsPage');
}

function changeCTPatientReportsPage(newPage, newSize) {
    if (newSize) ctPatientReportsState.pageSize = newSize;
    if (newPage) ctPatientReportsState.currentPage = newPage;
    renderCTPatientReportsPage();
}

function printCTPatientReportsTable() {
    const tableHtml = document.getElementById('ctReportsTableBody')?.parentElement?.outerHTML;
    const fromDate = document.getElementById('ct_reports_from_date')?.value || 'Start';
    const toDate = document.getElementById('ct_reports_to_date')?.value || 'Present';
    const cat = document.getElementById('ct_patient_category')?.value || 'All';
    
    const printWin = window.open('', '_blank', 'width=950,height=900');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>CT Scan Patient Reports List</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 25px; color: #111; font-size: 12px; }
                .hospital-header { text-align: center; border-bottom: 2px solid #ed6c02; padding-bottom: 8px; margin-bottom: 12px; }
                .hospital-title { font-size: 20px; font-weight: bold; color: #1a4980; text-transform: uppercase; }
                .dept-title { font-size: 14px; font-weight: bold; color: #ed6c02; margin-top: 2px; }
                .filter-info { margin-bottom: 12px; font-size: 11.5px; color: #444; background: #fff8f0; padding: 6px 10px; border-left: 3px solid #ed6c02; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; }
                th { background: #ffe0b2; color: #e65100; padding: 6px 8px; border: 1px solid #ffcc80; text-align: left; }
                td { padding: 6px 8px; border: 1px solid #ddd; }
                button { display: none !important; }
                @media print { body { padding: 0; } }
            </style>
        </head>
        <body>
            <div class="hospital-header">
                <div class="hospital-title">City General Hospital & Research Centre</div>
                <div class="dept-title">DEPARTMENT OF RADIODIAGNOSIS - CT SCAN PATIENT RECORDS</div>
            </div>
            <div class="filter-info">
                <strong>Modality:</strong> CT Scan &nbsp;|&nbsp; <strong>Category:</strong> ${cat} &nbsp;|&nbsp; <strong>Period:</strong> ${fromDate} to ${toDate} &nbsp;|&nbsp; <strong>Generated On:</strong> ${new Date().toLocaleString()}
            </div>
            ${tableHtml}
            <script>window.onload = function() { window.print(); };<\/script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// ========================================================
// MRI PATIENT DETAILS CONTROLLERS
// ========================================================

function openMRIPatientReportsModal() {
    const modal = document.getElementById('mriPatientReportsModal');
    if (!modal) return;

    closeAllRISWindows();

    mriPatientReportsState.currentModality = 'MRI';
    mriPatientReportsState.currentPage = 1;

    const today = new Date().toISOString().split('T')[0];
    const fromEl = document.getElementById('mri_reports_from_date');
    const toEl = document.getElementById('mri_reports_to_date');
    if (fromEl && !fromEl.value) fromEl.value = today;
    if (toEl && !toEl.value) toEl.value = today;
    if (document.getElementById('mri_reports_search_query')) {
        document.getElementById('mri_reports_search_query').value = '';
    }

    modal.style.left = '';
    modal.style.top = '';
    modal.style.width = '';
    modal.style.height = '';
    modal.style.transform = '';

    modal.style.display = 'flex';
    const tbody = document.getElementById('mriReportsTableBody');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; color: #777; padding: 25px;">Set the filters and click Show to load MRI bookings.</td></tr>';
    }
}

function closeMRIPatientReportsModal() {
    if (window.HimsWindowManager) window.HimsWindowManager.close('mriPatientReportsModal');
    if (window.HimsPageStateManager) window.HimsPageStateManager.trackModalClose('mriPatientReportsModal');
    const modal = document.getElementById('mriPatientReportsModal');
    if (modal) modal.style.display = 'none';
}

function resetMRIReportsFilters() {
    const today = new Date().toISOString().split('T')[0];
    if (document.getElementById('mri_reports_from_date')) document.getElementById('mri_reports_from_date').value = today;
    if (document.getElementById('mri_reports_to_date')) document.getElementById('mri_reports_to_date').value = today;
    if (document.getElementById('mri_patient_category')) document.getElementById('mri_patient_category').value = 'OPD';
    if (document.getElementById('mri_reports_search_query')) document.getElementById('mri_reports_search_query').value = '';
    mriPatientReportsState.currentModality = 'MRI';
    mriPatientReportsState.currentPage = 1;
    const tbody = document.getElementById('mriReportsTableBody');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; color: #777; padding: 25px;">Set the filters and click Show to load MRI bookings.</td></tr>';
    }
}

async function loadMRIPatientReportsList() {
    const tbody = document.getElementById('mriReportsTableBody');
    if (!tbody) return;

    const colCount = 10;
    tbody.innerHTML = `<tr><td colspan="${colCount}" style="text-align: center; color: #777; padding: 25px;"><i class="fa-solid fa-spinner fa-spin"></i> Loading MRI records...</td></tr>`;

    const from_date = document.getElementById('mri_reports_from_date')?.value || '';
    const to_date = document.getElementById('mri_reports_to_date')?.value || '';
    const search = document.getElementById('mri_reports_search_query')?.value || '';
    const category = document.getElementById('mri_patient_category')?.value || 'OPD';

    const params = new URLSearchParams();
    params.set('modality', 'MRI');
    if (from_date) params.set('from_date', from_date);
    if (to_date) params.set('to_date', to_date);
    if (search.trim()) params.set('search', search.trim());
    if (category) params.set('category', category);

    try {
        const res = await fetch(`/api/ris/print-bookings?${params.toString()}`);
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.message || 'Unable to load MRI bookings.');
        mriPatientReportsState.data = Array.isArray(data.bookings) ? data.bookings : [];
        mriPatientReportsState.currentPage = 1;
        renderMRIPatientReportsPage();
    } catch (e) {
        console.error("Error loading MRI patient reports list:", e);
        tbody.innerHTML = `<tr><td colspan="${colCount}" style="text-align: center; color: #c62828; padding: 25px;">Error loading MRI bookings.</td></tr>`;
    }
}

function renderMRIPatientReportsPage() {
    const tbody = document.getElementById('mriReportsTableBody');
    if (!tbody) return;

    const colCount = 10;
    const reports = mriPatientReportsState.data || [];

    if (reports.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="${colCount}" style="text-align: center; color: #888; padding: 35px 20px;">
                    <i class="fa-solid fa-folder-open" style="font-size: 28px; color: #b0bec5; display: block; margin-bottom: 8px;"></i>
                    <div style="font-size: 13px; font-weight: 600; color: #546e7a;">No booked MRI investigations found matching the selected filters.</div>
                </td>
            </tr>
        `;
        renderPaginationBar('mriPatientReportsPaginationBar', mriPatientReportsState, 'changeMRIPatientReportsPage');
        return;
    }

    const pageSize = mriPatientReportsState.pageSize || 10;
    const start = (mriPatientReportsState.currentPage - 1) * pageSize;
    const paged = reports.slice(start, start + pageSize);

    const escapeText = value => String(value || '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
    tbody.innerHTML = paged.map((r, idx) => {
        const sNo = start + idx + 1;
        const ready = r.report_status === 'ready' && r.report_no;
        const status = ready
            ? '<span class="badge-status-completed"><i class="fa-solid fa-circle-check"></i> Saved / Ready to Print</span>'
            : '<span class="badge-status-pending"><i class="fa-solid fa-clock"></i> Pending</span>';
        const action = ready
            ? `<button type="button" class="xray-tool-btn saved-report-preview" data-report-no="${escapeText(r.report_no)}" style="border: 1px solid #99c2a6; background: #eefbf1;" title="View and print the saved report"><i class="fa-solid fa-print"></i> View / Print Report</button>`
            : '<span style="color: #777;">Report not saved</span>';

        return `<tr>
            <td style="text-align: center; font-weight: 600; color: #555;">${sNo}</td>
            <td style="text-align: center;">${escapeText(r.receipt_no || '-')}</td>
            <td>${escapeText(r.cr_no || '-')}</td>
            <td>${escapeText(r.ipd_no || r.registration_no || '-')}</td>
            <td><strong>${escapeText(r.patient_name || '-')}</strong></td>
            <td>${escapeText(r.test_group || r.test_sub_group || '-')}</td>
            <td>${escapeText(r.test_name || '-')}</td>
            <td style="text-align: center;">${escapeText(formatDisplayDate(r.booking_date))}</td>
            <td style="text-align: center;">${status}</td>
            <td style="text-align: center; white-space: nowrap;">${action}</td>
        </tr>`;
    }).join('');

    tbody.querySelectorAll('.saved-report-preview').forEach(button => {
        button.addEventListener('click', () => previewSavedRisReport(button.dataset.reportNo));
    });

    renderPaginationBar('mriPatientReportsPaginationBar', mriPatientReportsState, 'changeMRIPatientReportsPage');
}

function changeMRIPatientReportsPage(newPage, newSize) {
    if (newSize) mriPatientReportsState.pageSize = newSize;
    if (newPage) mriPatientReportsState.currentPage = newPage;
    renderMRIPatientReportsPage();
}

function printMRIPatientReportsTable() {
    const tableHtml = document.getElementById('mriReportsTableBody')?.parentElement?.outerHTML;
    const fromDate = document.getElementById('mri_reports_from_date')?.value || 'Start';
    const toDate = document.getElementById('mri_reports_to_date')?.value || 'Present';
    const cat = document.getElementById('mri_patient_category')?.value || 'All';
    
    const printWin = window.open('', '_blank', 'width=950,height=900');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>MRI Patient Reports List</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 25px; color: #111; font-size: 12px; }
                .hospital-header { text-align: center; border-bottom: 2px solid #9c27b0; padding-bottom: 8px; margin-bottom: 12px; }
                .hospital-title { font-size: 20px; font-weight: bold; color: #1a4980; text-transform: uppercase; }
                .dept-title { font-size: 14px; font-weight: bold; color: #9c27b0; margin-top: 2px; }
                .filter-info { margin-bottom: 12px; font-size: 11.5px; color: #444; background: #fbf5fc; padding: 6px 10px; border-left: 3px solid #9c27b0; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; }
                th { background: #f3e5f5; color: #4a148c; padding: 6px 8px; border: 1px solid #e1bee7; text-align: left; }
                td { padding: 6px 8px; border: 1px solid #ddd; }
                button { display: none !important; }
                @media print { body { padding: 0; } }
            </style>
        </head>
        <body>
            <div class="hospital-header">
                <div class="hospital-title">City General Hospital & Research Centre</div>
                <div class="dept-title">DEPARTMENT OF RADIODIAGNOSIS - MRI PATIENT RECORDS</div>
            </div>
            <div class="filter-info">
                <strong>Modality:</strong> MRI &nbsp;|&nbsp; <strong>Category:</strong> ${cat} &nbsp;|&nbsp; <strong>Period:</strong> ${fromDate} to ${toDate} &nbsp;|&nbsp; <strong>Generated On:</strong> ${new Date().toLocaleString()}
            </div>
            ${tableHtml}
            <script>window.onload = function() { window.print(); };<\/script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// ========================================================
// ECG PATIENT DETAILS CONTROLLERS
// ========================================================

function openECGPatientReportsModal() {
    const modal = document.getElementById('ecgPatientReportsModal');
    if (!modal) return;

    closeAllRISWindows();

    ecgPatientReportsState.currentModality = 'ECG';
    ecgPatientReportsState.currentPage = 1;

    const today = new Date().toISOString().split('T')[0];
    const fromEl = document.getElementById('ecg_reports_from_date');
    const toEl = document.getElementById('ecg_reports_to_date');
    if (fromEl && !fromEl.value) fromEl.value = today;
    if (toEl && !toEl.value) toEl.value = today;
    if (document.getElementById('ecg_reports_search_query')) {
        document.getElementById('ecg_reports_search_query').value = '';
    }

    modal.style.left = '';
    modal.style.top = '';
    modal.style.width = '';
    modal.style.height = '';
    modal.style.transform = '';

    modal.style.display = 'flex';
    const tbody = document.getElementById('ecgReportsTableBody');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; color: #777; padding: 25px;">Set the filters and click Show to load ECG bookings.</td></tr>';
    }
}

function closeECGPatientReportsModal() {
    if (window.HimsWindowManager) window.HimsWindowManager.close('ecgPatientReportsModal');
    if (window.HimsPageStateManager) window.HimsPageStateManager.trackModalClose('ecgPatientReportsModal');
    const modal = document.getElementById('ecgPatientReportsModal');
    if (modal) modal.style.display = 'none';
}

function resetECGReportsFilters() {
    const today = new Date().toISOString().split('T')[0];
    if (document.getElementById('ecg_reports_from_date')) document.getElementById('ecg_reports_from_date').value = today;
    if (document.getElementById('ecg_reports_to_date')) document.getElementById('ecg_reports_to_date').value = today;
    if (document.getElementById('ecg_patient_category')) document.getElementById('ecg_patient_category').value = 'OPD';
    if (document.getElementById('ecg_reports_search_query')) document.getElementById('ecg_reports_search_query').value = '';
    ecgPatientReportsState.currentModality = 'ECG';
    ecgPatientReportsState.currentPage = 1;
    const tbody = document.getElementById('ecgReportsTableBody');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; color: #777; padding: 25px;">Set the filters and click Show to load ECG bookings.</td></tr>';
    }
}

async function loadECGPatientReportsList() {
    const tbody = document.getElementById('ecgReportsTableBody');
    if (!tbody) return;

    const colCount = 10;
    tbody.innerHTML = `<tr><td colspan="${colCount}" style="text-align: center; color: #777; padding: 25px;"><i class="fa-solid fa-spinner fa-spin"></i> Loading ECG records...</td></tr>`;

    const from_date = document.getElementById('ecg_reports_from_date')?.value || '';
    const to_date = document.getElementById('ecg_reports_to_date')?.value || '';
    const search = document.getElementById('ecg_reports_search_query')?.value || '';
    const category = document.getElementById('ecg_patient_category')?.value || 'OPD';

    const params = new URLSearchParams();
    params.set('modality', 'ECG');
    if (from_date) params.set('from_date', from_date);
    if (to_date) params.set('to_date', to_date);
    if (search.trim()) params.set('search', search.trim());
    if (category) params.set('category', category);

    try {
        const res = await fetch(`/api/ris/print-bookings?${params.toString()}`);
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.message || 'Unable to load ECG bookings.');
        ecgPatientReportsState.data = Array.isArray(data.bookings) ? data.bookings : [];
        ecgPatientReportsState.currentPage = 1;
        renderECGPatientReportsPage();
    } catch (e) {
        console.error("Error loading ECG patient reports list:", e);
        tbody.innerHTML = `<tr><td colspan="${colCount}" style="text-align: center; color: #c62828; padding: 25px;">Error loading ECG bookings.</td></tr>`;
    }
}

function renderECGPatientReportsPage() {
    const tbody = document.getElementById('ecgReportsTableBody');
    if (!tbody) return;

    const colCount = 10;
    const reports = ecgPatientReportsState.data || [];

    if (reports.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="${colCount}" style="text-align: center; color: #888; padding: 35px 20px;">
                    <i class="fa-solid fa-folder-open" style="font-size: 28px; color: #b0bec5; display: block; margin-bottom: 8px;"></i>
                    <div style="font-size: 13px; font-weight: 600; color: #546e7a;">No booked ECG investigations found matching the selected filters.</div>
                </td>
            </tr>
        `;
        renderPaginationBar('ecgPatientReportsPaginationBar', ecgPatientReportsState, 'changeECGPatientReportsPage');
        return;
    }

    const pageSize = ecgPatientReportsState.pageSize || 10;
    const start = (ecgPatientReportsState.currentPage - 1) * pageSize;
    const paged = reports.slice(start, start + pageSize);

    const escapeText = value => String(value || '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
    tbody.innerHTML = paged.map((r, idx) => {
        const sNo = start + idx + 1;
        const ready = r.report_status === 'ready' && r.report_no;
        const status = ready
            ? '<span class="badge-status-completed"><i class="fa-solid fa-circle-check"></i> Saved / Ready to Print</span>'
            : '<span class="badge-status-pending"><i class="fa-solid fa-clock"></i> Pending</span>';
        const action = ready
            ? `<button type="button" class="xray-tool-btn saved-report-preview" data-report-no="${escapeText(r.report_no)}" style="border: 1px solid #99c2a6; background: #eefbf1;" title="View and print the saved report"><i class="fa-solid fa-print"></i> View / Print Report</button>`
            : '<span style="color: #777;">Report not saved</span>';

        return `<tr>
            <td style="text-align: center; font-weight: 600; color: #555;">${sNo}</td>
            <td style="text-align: center;">${escapeText(r.receipt_no || '-')}</td>
            <td>${escapeText(r.cr_no || '-')}</td>
            <td>${escapeText(r.ipd_no || r.registration_no || '-')}</td>
            <td><strong>${escapeText(r.patient_name || '-')}</strong></td>
            <td>${escapeText(r.test_group || r.test_sub_group || '-')}</td>
            <td>${escapeText(r.test_name || '-')}</td>
            <td style="text-align: center;">${escapeText(formatDisplayDate(r.booking_date))}</td>
            <td style="text-align: center;">${status}</td>
            <td style="text-align: center; white-space: nowrap;">${action}</td>
        </tr>`;
    }).join('');

    tbody.querySelectorAll('.saved-report-preview').forEach(button => {
        button.addEventListener('click', () => previewSavedRisReport(button.dataset.reportNo));
    });

    renderPaginationBar('ecgPatientReportsPaginationBar', ecgPatientReportsState, 'changeECGPatientReportsPage');
}

function changeECGPatientReportsPage(newPage, newSize) {
    if (newSize) ecgPatientReportsState.pageSize = newSize;
    if (newPage) ecgPatientReportsState.currentPage = newPage;
    renderECGPatientReportsPage();
}

function printECGPatientReportsTable() {
    const tableHtml = document.getElementById('ecgReportsTableBody')?.parentElement?.outerHTML;
    const fromDate = document.getElementById('ecg_reports_from_date')?.value || 'Start';
    const toDate = document.getElementById('ecg_reports_to_date')?.value || 'Present';
    const cat = document.getElementById('ecg_patient_category')?.value || 'All';
    
    const printWin = window.open('', '_blank', 'width=950,height=900');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>ECG Patient Reports List</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 25px; color: #111; font-size: 12px; }
                .hospital-header { text-align: center; border-bottom: 2px solid #d32f2f; padding-bottom: 8px; margin-bottom: 12px; }
                .hospital-title { font-size: 20px; font-weight: bold; color: #1a4980; text-transform: uppercase; }
                .dept-title { font-size: 14px; font-weight: bold; color: #d32f2f; margin-top: 2px; }
                .filter-info { margin-bottom: 12px; font-size: 11.5px; color: #444; background: #fff5f5; padding: 6px 10px; border-left: 3px solid #d32f2f; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; }
                th { background: #ffebee; color: #b71c1c; padding: 6px 8px; border: 1px solid #ffcdd2; text-align: left; }
                td { padding: 6px 8px; border: 1px solid #ddd; }
                button { display: none !important; }
                @media print { body { padding: 0; } }
            </style>
        </head>
        <body>
            <div class="hospital-header">
                <div class="hospital-title">City General Hospital & Research Centre</div>
                <div class="dept-title">DEPARTMENT OF CARDIOLOGY - ECG PATIENT RECORDS</div>
            </div>
            <div class="filter-info">
                <strong>Modality:</strong> ECG &nbsp;|&nbsp; <strong>Category:</strong> ${cat} &nbsp;|&nbsp; <strong>Period:</strong> ${fromDate} to ${toDate} &nbsp;|&nbsp; <strong>Generated On:</strong> ${new Date().toLocaleString()}
            </div>
            ${tableHtml}
            <script>window.onload = function() { window.print(); };<\/script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// ========================================================
// MAMMO PATIENT DETAILS CONTROLLERS
// ========================================================

function openMAMMOPatientReportsModal() {
    const modal = document.getElementById('mammoPatientReportsModal');
    if (!modal) return;

    closeAllRISWindows();

    mammoPatientReportsState.currentModality = 'MEMMO';
    mammoPatientReportsState.currentPage = 1;

    const today = new Date().toISOString().split('T')[0];
    const fromEl = document.getElementById('mammo_reports_from_date');
    const toEl = document.getElementById('mammo_reports_to_date');
    if (fromEl && !fromEl.value) fromEl.value = today;
    if (toEl && !toEl.value) toEl.value = today;
    if (document.getElementById('mammo_reports_search_query')) {
        document.getElementById('mammo_reports_search_query').value = '';
    }

    modal.style.left = '';
    modal.style.top = '';
    modal.style.width = '';
    modal.style.height = '';
    modal.style.transform = '';

    modal.style.display = 'flex';
    const tbody = document.getElementById('mammoReportsTableBody');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; color: #777; padding: 25px;">Set the filters and click Show to load Mammography bookings.</td></tr>';
    }
}

function closeMAMMOPatientReportsModal() {
    if (window.HimsWindowManager) window.HimsWindowManager.close('mammoPatientReportsModal');
    if (window.HimsPageStateManager) window.HimsPageStateManager.trackModalClose('mammoPatientReportsModal');
    const modal = document.getElementById('mammoPatientReportsModal');
    if (modal) modal.style.display = 'none';
}

function resetMAMMOReportsFilters() {
    const today = new Date().toISOString().split('T')[0];
    if (document.getElementById('mammo_reports_from_date')) document.getElementById('mammo_reports_from_date').value = today;
    if (document.getElementById('mammo_reports_to_date')) document.getElementById('mammo_reports_to_date').value = today;
    if (document.getElementById('mammo_patient_category')) document.getElementById('mammo_patient_category').value = 'OPD';
    if (document.getElementById('mammo_reports_search_query')) document.getElementById('mammo_reports_search_query').value = '';
    mammoPatientReportsState.currentModality = 'MEMMO';
    mammoPatientReportsState.currentPage = 1;
    const tbody = document.getElementById('mammoReportsTableBody');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; color: #777; padding: 25px;">Set the filters and click Show to load Mammography bookings.</td></tr>';
    }
}

async function loadMAMMOPatientReportsList() {
    const tbody = document.getElementById('mammoReportsTableBody');
    if (!tbody) return;

    const colCount = 10;
    tbody.innerHTML = `<tr><td colspan="${colCount}" style="text-align: center; color: #777; padding: 25px;"><i class="fa-solid fa-spinner fa-spin"></i> Loading Mammography records...</td></tr>`;

    const from_date = document.getElementById('mammo_reports_from_date')?.value || '';
    const to_date = document.getElementById('mammo_reports_to_date')?.value || '';
    const search = document.getElementById('mammo_reports_search_query')?.value || '';
    const category = document.getElementById('mammo_patient_category')?.value || 'OPD';

    const params = new URLSearchParams();
    params.set('modality', 'MEMMO');
    if (from_date) params.set('from_date', from_date);
    if (to_date) params.set('to_date', to_date);
    if (search.trim()) params.set('search', search.trim());
    if (category) params.set('category', category);

    try {
        const res = await fetch(`/api/ris/print-bookings?${params.toString()}`);
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.message || 'Unable to load Mammography bookings.');
        mammoPatientReportsState.data = Array.isArray(data.bookings) ? data.bookings : [];
        mammoPatientReportsState.currentPage = 1;
        renderMAMMOPatientReportsPage();
    } catch (e) {
        console.error("Error loading MAMMO patient reports list:", e);
        tbody.innerHTML = `<tr><td colspan="${colCount}" style="text-align: center; color: #c62828; padding: 25px;">Error loading Mammography bookings.</td></tr>`;
    }
}

function renderMAMMOPatientReportsPage() {
    const tbody = document.getElementById('mammoReportsTableBody');
    if (!tbody) return;

    const colCount = 10;
    const reports = mammoPatientReportsState.data || [];

    if (reports.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="${colCount}" style="text-align: center; color: #888; padding: 35px 20px;">
                    <i class="fa-solid fa-folder-open" style="font-size: 28px; color: #b0bec5; display: block; margin-bottom: 8px;"></i>
                    <div style="font-size: 13px; font-weight: 600; color: #546e7a;">No booked Mammography investigations found matching the selected filters.</div>
                </td>
            </tr>
        `;
        renderPaginationBar('mammoPatientReportsPaginationBar', mammoPatientReportsState, 'changeMAMMOPatientReportsPage');
        return;
    }

    const pageSize = mammoPatientReportsState.pageSize || 10;
    const start = (mammoPatientReportsState.currentPage - 1) * pageSize;
    const paged = reports.slice(start, start + pageSize);

    const escapeText = value => String(value || '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
    tbody.innerHTML = paged.map((r, idx) => {
        const sNo = start + idx + 1;
        const ready = r.report_status === 'ready' && r.report_no;
        const status = ready
            ? '<span class="badge-status-completed"><i class="fa-solid fa-circle-check"></i> Saved / Ready to Print</span>'
            : '<span class="badge-status-pending"><i class="fa-solid fa-clock"></i> Pending</span>';
        const action = ready
            ? `<button type="button" class="xray-tool-btn saved-report-preview" data-report-no="${escapeText(r.report_no)}" style="border: 1px solid #99c2a6; background: #eefbf1;" title="View and print the saved report"><i class="fa-solid fa-print"></i> View / Print Report</button>`
            : '<span style="color: #777;">Report not saved</span>';

        return `<tr>
            <td style="text-align: center; font-weight: 600; color: #555;">${sNo}</td>
            <td style="text-align: center;">${escapeText(r.receipt_no || '-')}</td>
            <td>${escapeText(r.cr_no || '-')}</td>
            <td>${escapeText(r.ipd_no || r.registration_no || '-')}</td>
            <td><strong>${escapeText(r.patient_name || '-')}</strong></td>
            <td>${escapeText(r.test_group || r.test_sub_group || '-')}</td>
            <td>${escapeText(r.test_name || '-')}</td>
            <td style="text-align: center;">${escapeText(formatDisplayDate(r.booking_date))}</td>
            <td style="text-align: center;">${status}</td>
            <td style="text-align: center; white-space: nowrap;">${action}</td>
        </tr>`;
    }).join('');

    tbody.querySelectorAll('.saved-report-preview').forEach(button => {
        button.addEventListener('click', () => previewSavedRisReport(button.dataset.reportNo));
    });

    renderPaginationBar('mammoPatientReportsPaginationBar', mammoPatientReportsState, 'changeMAMMOPatientReportsPage');
}

function changeMAMMOPatientReportsPage(newPage, newSize) {
    if (newSize) mammoPatientReportsState.pageSize = newSize;
    if (newPage) mammoPatientReportsState.currentPage = newPage;
    renderMAMMOPatientReportsPage();
}

function printMAMMOPatientReportsTable() {
    const tableHtml = document.getElementById('mammoReportsTableBody')?.parentElement?.outerHTML;
    const fromDate = document.getElementById('mammo_reports_from_date')?.value || 'Start';
    const toDate = document.getElementById('mammo_reports_to_date')?.value || 'Present';
    const cat = document.getElementById('mammo_patient_category')?.value || 'All';
    
    const printWin = window.open('', '_blank', 'width=950,height=900');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Mammography Patient Reports List</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 25px; color: #111; font-size: 12px; }
                .hospital-header { text-align: center; border-bottom: 2px solid #e91e63; padding-bottom: 8px; margin-bottom: 12px; }
                .hospital-title { font-size: 20px; font-weight: bold; color: #1a4980; text-transform: uppercase; }
                .dept-title { font-size: 14px; font-weight: bold; color: #e91e63; margin-top: 2px; }
                .filter-info { margin-bottom: 12px; font-size: 11.5px; color: #444; background: #fdf2f6; padding: 6px 10px; border-left: 3px solid #e91e63; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; }
                th { background: #fce4ec; color: #880e4f; padding: 6px 8px; border: 1px solid #f8bbd0; text-align: left; }
                td { padding: 6px 8px; border: 1px solid #ddd; }
                button { display: none !important; }
                @media print { body { padding: 0; } }
            </style>
        </head>
        <body>
            <div class="hospital-header">
                <div class="hospital-title">City General Hospital & Research Centre</div>
                <div class="dept-title">DEPARTMENT OF RADIODIAGNOSIS - MAMMOGRAPHY PATIENT RECORDS</div>
            </div>
            <div class="filter-info">
                <strong>Modality:</strong> Mammography &nbsp;|&nbsp; <strong>Category:</strong> ${cat} &nbsp;|&nbsp; <strong>Period:</strong> ${fromDate} to ${toDate} &nbsp;|&nbsp; <strong>Generated On:</strong> ${new Date().toLocaleString()}
            </div>
            ${tableHtml}
            <script>window.onload = function() { window.print(); };<\/script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// Open report in editor
async function openReportInEditor(reportNo, modality) {
    try {
        const res = await fetch(`/api/ris/reports/${encodeURIComponent(reportNo)}`);
        const data = await res.json();
        if (!data.success || !data.report) {
            alert(`Report [${reportNo}] could not be found.`);
            return;
        }
        const r = data.report;
        const isECG = modality === 'ECG' || (r.modality && r.modality.toUpperCase().includes('ECG')) || reportNo.startsWith('ECG');
        const isMRI = modality === 'MRI' || (r.modality && r.modality.toUpperCase().includes('MRI')) || reportNo.startsWith('MRI');
        const isCT = modality === 'CT' || (r.modality && r.modality.toUpperCase().includes('CT')) || reportNo.startsWith('CT');
        const isUSG = modality === 'USG' || (r.modality && r.modality.toUpperCase().includes('USG')) || reportNo.startsWith('USG');
        const isMAMMO = modality === 'MAMMO' || (r.modality && r.modality.toUpperCase().includes('MAMMO')) || reportNo.startsWith('MAM');

        closePatientReportsModal();
        closeUSGPatientReportsModal();
        closeCTPatientReportsModal();
        closeMRIPatientReportsModal();
        closeECGPatientReportsModal();
        closeMAMMOPatientReportsModal();
        closeTestReportStatusModal();

        if (isMRI) {
            await openMRIReportWindow();
            document.getElementById('mri_r_no').value = r.report_no || '';
            document.getElementById('mri_patient_from').value = r.patient_from || 'OPD';
            document.getElementById('mri_cr_no').value = r.uhid || r.cr_no || '';
            document.getElementById('mri_date').value = r.report_date || '';
            document.getElementById('mri_time').value = r.report_time || '';
            document.getElementById('mri_name').value = r.patient_name || '';
            document.getElementById('mri_guardian').value = r.guardian_name || '';
            document.getElementById('mri_ip_no').value = r.ip_no || '';
            document.getElementById('mri_address').value = r.address || '';
            if (r.state) document.getElementById('mri_state').value = r.state;
            document.getElementById('mri_room_no').value = r.room_no || '';
            document.getElementById('mri_age').value = r.age || '';
            if (r.sex) document.getElementById('mri_sex').value = r.sex.toLowerCase().startsWith('f') ? 'Female' : 'Male';
            document.getElementById('mri_contact').value = r.contact || '';
            if (r.source) document.getElementById('mri_source').value = r.source;
            if (r.ref_by) document.getElementById('mri_ref_by').value = r.ref_by;
            if (r.dept) document.getElementById('mri_dept').value = r.dept;
            if (r.cons_by) document.getElementById('mri_cons_by').value = r.cons_by;
            document.getElementById('mriFindingsText').value = r.findings || '';
            pushMRIEditorHistory(r.findings || '');
        } else if (isCT) {
            await openCTReportWindow();
            document.getElementById('ct_r_no').value = r.report_no || '';
            document.getElementById('ct_patient_from').value = r.patient_from || 'OPD';
            document.getElementById('ct_cr_no').value = r.uhid || r.cr_no || '';
            document.getElementById('ct_date').value = r.report_date || '';
            document.getElementById('ct_time').value = r.report_time || '';
            document.getElementById('ct_name').value = r.patient_name || '';
            document.getElementById('ct_guardian').value = r.guardian_name || '';
            document.getElementById('ct_ip_no').value = r.ip_no || '';
            document.getElementById('ct_address').value = r.address || '';
            if (r.state) document.getElementById('ct_state').value = r.state;
            document.getElementById('ct_room_no').value = r.room_no || '';
            document.getElementById('ct_age').value = r.age || '';
            if (r.sex) document.getElementById('ct_sex').value = r.sex.toLowerCase().startsWith('f') ? 'Female' : 'Male';
            document.getElementById('ct_contact').value = r.contact || '';
            if (r.source) document.getElementById('ct_source').value = r.source;
            if (r.ref_by) document.getElementById('ct_ref_by').value = r.ref_by;
            if (r.dept) document.getElementById('ct_dept').value = r.dept;
            if (r.cons_by) document.getElementById('ct_cons_by').value = r.cons_by;
            document.getElementById('ctFindingsText').value = r.findings || '';
            pushCTEditorHistory(r.findings || '');
        } else if (isUSG || isMAMMO) {
            await openUSGReportWindow();
            document.getElementById('usg_r_no').value = r.report_no || '';
            document.getElementById('usg_patient_from').value = r.patient_from || 'OPD';
            document.getElementById('usg_cr_no').value = r.uhid || r.cr_no || '';
            document.getElementById('usg_date').value = r.report_date || '';
            document.getElementById('usg_time').value = r.report_time || '';
            document.getElementById('usg_name').value = r.patient_name || '';
            document.getElementById('usg_guardian').value = r.guardian_name || '';
            document.getElementById('usg_ip_no').value = r.ip_no || '';
            document.getElementById('usg_address').value = r.address || '';
            if (r.state) document.getElementById('usg_state').value = r.state;
            document.getElementById('usg_room_no').value = r.room_no || '';
            document.getElementById('usg_age').value = r.age || '';
            if (r.sex) document.getElementById('usg_sex').value = r.sex.toLowerCase().startsWith('f') ? 'Female' : 'Male';
            document.getElementById('usg_contact').value = r.contact || '';
            if (r.source) document.getElementById('usg_source').value = r.source;
            if (r.ref_by) document.getElementById('usg_ref_by').value = r.ref_by;
            if (r.dept) document.getElementById('usg_dept').value = r.dept;
            if (r.cons_by) document.getElementById('usg_cons_by').value = r.cons_by;
            document.getElementById('usgFindingsText').value = r.findings || '';
            pushUSGEditorHistory(r.findings || '');
        } else {
            await openXRayReportWindow();
            document.getElementById('xr_r_no').value = r.report_no || '';
            document.getElementById('xr_patient_from').value = r.patient_from || 'OPD';
            document.getElementById('xr_cr_no').value = r.uhid || r.cr_no || '';
            document.getElementById('xr_date').value = r.report_date || '';
            document.getElementById('xr_time').value = r.report_time || '';
            document.getElementById('xr_name').value = r.patient_name || '';
            document.getElementById('xr_guardian').value = r.guardian_name || '';
            document.getElementById('xr_ip_no').value = r.ip_no || '';
            document.getElementById('xr_address').value = r.address || '';
            if (r.state) document.getElementById('xr_state').value = r.state;
            document.getElementById('xr_room_no').value = r.room_no || '';
            document.getElementById('xr_age').value = r.age || '';
            document.getElementById('xr_sex').value = r.sex || '';
            document.getElementById('xr_contact').value = r.contact || '';
            if (r.source) document.getElementById('xr_source').value = r.source;
            if (r.ref_by) document.getElementById('xr_ref_by').value = r.ref_by;
            if (r.dept) document.getElementById('xr_dept').value = r.dept;
            if (r.cons_by) document.getElementById('xr_cons_by').value = r.cons_by;
            document.getElementById('xrayFindingsText').value = r.findings || '';
            pushEditorHistory(r.findings || '');
        }
    } catch (e) {
        console.error("Error opening report in editor:", e);
        alert("Error loading report details.");
    }
}

async function previewSavedRisReport(reportNo) {
    return printReportByNo(reportNo, true);
}

// Render a saved report by its unique report number.
async function printReportByNo(reportNo, showPreview) {
    const printWin = window.open('', '_blank', 'width=850,height=950');
    if (!printWin) {
        alert('Please allow pop-ups to view and print saved reports.');
        return;
    }
    try {
        const res = await fetch(`/api/ris/reports/${encodeURIComponent(reportNo)}`);
        const data = await res.json();
        if (!data.success || !data.report) {
            printWin.close();
            alert(`Report [${reportNo}] could not be found for printing.`);
            return;
        }
        const r = data.report;
        const findings = String(r.findings || '').trim();
        const impression = String(r.impression || '').trim();
        if (!findings && !impression) {
            printWin.close();
            alert(`Report [${reportNo}] has no saved findings and cannot be printed.`);
            return;
        }
        const escapeHtml = value => String(value || '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
        const reportContent = impression && !/\bIMPRESSION\s*:/i.test(findings)
            ? `${findings}${findings ? '\n\n' : ''}IMPRESSION:\n${impression}`
            : findings;
        const isECG = (r.modality || '').toUpperCase().includes('ECG') || reportNo.startsWith('ECG');
        const isMAMMO = (r.modality || '').toUpperCase().includes('MAMMO') || reportNo.startsWith('MAM');
        const isMRI = (r.modality || '').toUpperCase().includes('MRI') || reportNo.startsWith('MRI');
        const isCT = (r.modality || '').toUpperCase().includes('CT') || reportNo.startsWith('CT');
        const isUSG = (r.modality || '').toUpperCase().includes('USG') || reportNo.startsWith('USG');
        
        let deptTitle = 'DEPARTMENT OF RADIODIAGNOSIS & IMAGING';
        let studyTitle = r.study_name || 'DIGITAL RADIOGRAPHY (X-RAY) REPORT';
        let doctorTitle = 'MD (Radiodiagnosis), Consultant Radiologist';
        let techTitle = 'Radiology Technologist';
        let themeColor = '#1a4980';
        let reportTitle = 'X-Ray';

        if (isECG) {
            deptTitle = 'DEPARTMENT OF CARDIOLOGY & ELECTROCARDIOGRAPHY (ECG)';
            studyTitle = r.study_name || '12-LEAD ELECTROCARDIOGRAM (ECG) EXAMINATION';
            doctorTitle = 'MD (Cardiology / Medicine), Consultant Physician';
            techTitle = 'ECG Technician';
            themeColor = '#c62828';
            reportTitle = 'ECG';
        } else if (isMAMMO) {
            deptTitle = 'DEPARTMENT OF RADIODIAGNOSIS & MAMMOGRAPHY';
            studyTitle = r.study_name || 'DIGITAL MAMMOGRAPHY (MAMMO) REPORT';
            doctorTitle = 'MD (Radiodiagnosis), Consultant Radiologist';
            techTitle = 'Mammography Technologist';
            themeColor = '#ad1457';
            reportTitle = 'MAMMO';
        } else if (isMRI) {
            deptTitle = 'DEPARTMENT OF RADIODIAGNOSIS & MAGNETIC RESONANCE IMAGING (MRI)';
            studyTitle = r.study_name || 'MAGNETIC RESONANCE IMAGING (MRI) REPORT';
            techTitle = 'MRI Technologist';
            themeColor = '#9c27b0';
            reportTitle = 'MRI';
        } else if (isCT) {
            deptTitle = 'DEPARTMENT OF RADIODIAGNOSIS & COMPUTED TOMOGRAPHY (CT SCAN)';
            studyTitle = r.study_name || 'COMPUTED TOMOGRAPHY (CT) SCAN REPORT';
            techTitle = 'CT Technologist';
            themeColor = '#ed6c02';
            reportTitle = 'CT';
        } else if (isUSG) {
            deptTitle = 'DEPARTMENT OF RADIODIAGNOSIS & ULTRASONOGRAPHY';
            studyTitle = r.study_name || 'ULTRASONOGRAPHY REPORT';
            doctorTitle = 'MD (Radiodiagnosis), Consultant Sonologist';
            techTitle = 'Sonology Technologist';
            themeColor = '#2e7d32';
            reportTitle = 'USG';
        }

        printWin.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>${reportTitle} Report - ${r.report_no}</title>
                <style>
                    body {
                        font-family: Cambria, Georgia, "Times New Roman", serif;
                        padding: 24px;
                        color: #111;
                        font-size: 13px;
                    }
                    .hospital-header {
                        text-align: center;
                        border-bottom: 2px solid ${themeColor};
                        padding-bottom: 8px;
                        margin-bottom: 14px;
                    }
                    .hospital-title {
                        font-size: 20px;
                        font-weight: bold;
                        color: #1a4980;
                        text-transform: uppercase;
                    }
                    .dept-title {
                        font-size: 14px;
                        font-weight: bold;
                        color: ${themeColor};
                        margin-top: 3px;
                    }
                    .study-title {
                        font-size: 13px;
                        font-weight: bold;
                        color: #333;
                        margin-top: 4px;
                        text-decoration: underline;
                    }
                    .patient-table {
                        width: 100%;
                        border-collapse: collapse;
                        margin-bottom: 14px;
                        border: 1px solid #ddd;
                    }
                    .patient-table td {
                        padding: 4px 8px;
                        vertical-align: top;
                        font-size: 12.5px;
                    }
                    .patient-table .label {
                        font-weight: bold;
                        color: #333;
                        width: 15%;
                        background: #f7f9fa;
                    }
                    .findings-area {
                        margin-top: 15px;
                        min-height: 480px;
                        white-space: pre-wrap;
                        line-height: 1.55;
                        font-size: 13px;
                        font-family: Cambria, Georgia, "Times New Roman", serif;
                    }
                    .signature-area {
                        margin-top: 40px;
                        display: flex;
                        justify-content: space-between;
                        border-top: 1px solid #ccc;
                        padding-top: 15px;
                    }
                    .sig-box {
                        text-align: center;
                        width: 260px;
                    }
                    .preview-toolbar {
                        display: flex;
                        justify-content: flex-end;
                        gap: 8px;
                        margin-bottom: 16px;
                    }
                    .preview-toolbar button {
                        padding: 6px 12px;
                        border: 1px solid #7f9db9;
                        background: #eef5fb;
                        color: #1a4980;
                        cursor: pointer;
                        font: inherit;
                    }
                    @media print {
                        body { padding: 0; }
                        .preview-toolbar { display: none; }
                    }
                </style>
            </head>
            <body>
                ${showPreview ? '<div class="preview-toolbar"><button type="button" onclick="window.print()"><i class="fa-solid fa-print"></i> Print</button><button type="button" onclick="window.close()">Close</button></div>' : ''}
                <div class="hospital-header">
                    <div class="hospital-title">City General Hospital & Research Centre</div>
                    <div class="dept-title">${escapeHtml(deptTitle)}</div>
                    <div class="study-title">${escapeHtml(studyTitle)}</div>
                </div>

                <table class="patient-table">
                    <tr>
                        <td class="label">R. No.:</td>
                        <td style="font-weight: bold; color: ${themeColor};">${escapeHtml(r.report_no)}</td>
                        <td class="label">Date / Time:</td>
                        <td>${escapeHtml(formatDisplayDate(r.report_date))} ${escapeHtml(r.report_time)}</td>
                    </tr>
                    <tr>
                        <td class="label">Patient Name:</td>
                        <td style="font-weight: bold;">${escapeHtml(r.patient_name || '-')}</td>
                        <td class="label">Age / Sex:</td>
                        <td>${escapeHtml(formatAgeSex(r))}</td>
                    </tr>
                    <tr>
                        <td class="label">Guardian:</td>
                        <td>${escapeHtml(r.guardian_name || '-')}</td>
                        <td class="label">C.R. / UHID:</td>
                        <td>${escapeHtml(r.cr_no || r.uhid || '-')}</td>
                    </tr>
                    <tr>
                        <td class="label">I.P. No.:</td>
                        <td>${escapeHtml(r.ip_no || '-')}</td>
                        <td class="label">Department:</td>
                        <td>${escapeHtml(r.dept || '-')}</td>
                    </tr>
                    <tr>
                        <td class="label">Ref. By:</td>
                        <td>${escapeHtml(r.ref_by || '-')}</td>
                        <td class="label">Consultant:</td>
                        <td>${escapeHtml(r.cons_by || r.created_by || '-')}</td>
                    </tr>
                </table>

                <hr style="border: 0.5px solid #aaa; margin: 8px 0 14px 0;">

                <div class="findings-area">${escapeHtml(reportContent)}</div>

                <div class="signature-area">
                    <div class="sig-box">
                        <br><br>
                        <strong>${techTitle}</strong>
                    </div>
                    <div class="sig-box">
                        <br><br>
                        <strong>${escapeHtml(r.cons_by || r.created_by || 'Reporting Radiologist')}</strong><br>
                        <span style="font-size: 11px; color: #555;">${doctorTitle}</span>
                    </div>
                </div>

                <script>
                    window.onload = function() {
                        if (${showPreview ? 'false' : 'true'}) window.print();
                    };
                </script>
            </body>
            </html>
        `);
        printWin.document.close();
    } catch (e) {
        if (!printWin.closed) printWin.close();
        console.error("Print report error:", e);
        alert("Error printing report.");
    }
}

// ========================================================
// G: DATE WISE SUMMARY REPORT (Option 7)
// Exact columns: S.No., Date, ECG Count, X-Ray Count, USG Count, CT Count, MRI Count, MAMMO Count, Total Investigations
// ========================================================

function openDateWiseSummaryReport() {
    closeAllRISWindows();
    const modal = document.getElementById('dateWiseSummaryModal');
    if (modal) {
        modal.style.display = 'flex';
        fetchDateWiseSummary();
    }
}

function closeDateWiseSummaryReport() {
    if (window.HimsWindowManager) window.HimsWindowManager.close('dateWiseSummaryModal');
    if (window.HimsPageStateManager) window.HimsPageStateManager.trackModalClose('dateWiseSummaryModal');
    const modal = document.getElementById('dateWiseSummaryModal');
    if (modal) modal.style.display = 'none';
}

function resetSummaryFilters() {
    if (document.getElementById('summary_from_date')) document.getElementById('summary_from_date').value = '';
    if (document.getElementById('summary_to_date')) document.getElementById('summary_to_date').value = '';
    if (document.getElementById('summary_filter_modality')) document.getElementById('summary_filter_modality').value = '';
    dateWiseSummaryState.currentPage = 1;
    fetchDateWiseSummary();
}

async function fetchDateWiseSummary() {
    const tbody = document.getElementById('summaryTableBody');
    if (!tbody) return;
    
    tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: #777; padding: 25px;"><i class="fa-solid fa-spinner fa-spin"></i> Generating Date Wise Summary...</td></tr>`;
    
    const fromDate = document.getElementById('summary_from_date')?.value || '';
    const toDate = document.getElementById('summary_to_date')?.value || '';
    const modality = document.getElementById('summary_filter_modality')?.value || '';
    
    let url = `/api/ris/summary-report?`;
    if (fromDate) url += `from_date=${encodeURIComponent(fromDate)}&`;
    if (toDate) url += `to_date=${encodeURIComponent(toDate)}&`;
    if (modality) url += `modality=${encodeURIComponent(modality)}&`;
    
    try {
        const res = await fetch(url);
        const data = await res.json();
        
        if (!data.success) {
            tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: #c62828; padding: 25px;">${data.message || 'Failed to generate summary report'}</td></tr>`;
            return;
        }
        
        // Update KPI metrics
        const t = data.totals || {};
        const totalAll = t.total_investigations || t.total_studies || 0;
        if (document.getElementById('kpi_total_studies')) document.getElementById('kpi_total_studies').textContent = totalAll;
        if (document.getElementById('kpi_opd_studies')) document.getElementById('kpi_opd_studies').textContent = t.opd_count || 0;
        if (document.getElementById('kpi_ipd_studies')) document.getElementById('kpi_ipd_studies').textContent = t.ipd_count || 0;
        if (document.getElementById('kpi_completed_studies')) document.getElementById('kpi_completed_studies').textContent = t.completed_count || 0;
        if (document.getElementById('kpi_pending_studies')) document.getElementById('kpi_pending_studies').textContent = (t.pending_count || 0);
        
        const rawRows = data.summary || data.date_summaries || [];
        if (rawRows.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="9" style="text-align: center; color: #888; padding: 35px 20px;">
                        <i class="fa-solid fa-calendar-xmark" style="font-size: 28px; color: #b0bec5; display: block; margin-bottom: 8px;"></i>
                        <div style="font-size: 13px; font-weight: 600; color: #546e7a;">No investigation records found for the selected date range.</div>
                    </td>
                </tr>
            `;
            dateWiseSummaryState.data = [];
            renderPaginationBar('dateWiseSummaryPaginationBar', dateWiseSummaryState, 'changeDateWiseSummaryPage');
            return;
        }

        // Aggregate by date
        const dateMap = {};
        rawRows.forEach(r => {
            const d = r.report_date || 'Unknown';
            if (!dateMap[d]) {
                dateMap[d] = {
                    date: d,
                    total: 0,
                    ecg: 0,
                    xray: 0,
                    usg: 0,
                    ct: 0,
                    mri: 0,
                    mammo: 0
                };
            }
            const count = r.total_investigations || r.total || 0;
            dateMap[d].total += count;

            const m = (r.modality || '').toUpperCase();
            if (m.includes('ECG')) dateMap[d].ecg += count;
            else if (m.includes('MAMMO')) dateMap[d].mammo += count;
            else if (m.includes('USG')) dateMap[d].usg += count;
            else if (m.includes('CT')) dateMap[d].ct += count;
            else if (m.includes('MRI')) dateMap[d].mri += count;
            else if (m.includes('X-RAY') || m.includes('XR')) dateMap[d].xray += count;
        });

        dateWiseSummaryState.data = Object.values(dateMap);
        dateWiseSummaryState.currentPage = 1;
        dateWiseSummaryState.overallTotals = t;
        renderDateWiseSummaryPage();
    } catch (e) {
        console.error("fetchDateWiseSummary error:", e);
        tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: #c62828; padding: 25px;">Network or database error loading summary.</td></tr>`;
    }
}

function renderDateWiseSummaryPage() {
    const tbody = document.getElementById('summaryTableBody');
    if (!tbody) return;

    const list = dateWiseSummaryState.data || [];
    if (list.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" style="text-align: center; color: #888; padding: 30px;">No summary records found.</td></tr>`;
        renderPaginationBar('dateWiseSummaryPaginationBar', dateWiseSummaryState, 'changeDateWiseSummaryPage');
        return;
    }

    const pageSize = dateWiseSummaryState.pageSize || 10;
    const start = (dateWiseSummaryState.currentPage - 1) * pageSize;
    const paged = list.slice(start, start + pageSize);

    let totEcg = 0, totXr = 0, totUsg = 0, totCt = 0, totMri = 0, totMammo = 0, totAll = 0;
    list.forEach(s => {
        totEcg += s.ecg;
        totXr += s.xray;
        totUsg += s.usg;
        totCt += s.ct;
        totMri += s.mri;
        totMammo += s.mammo;
        totAll += s.total;
    });

    tbody.innerHTML = paged.map((s, idx) => {
        const sNo = start + idx + 1;
        const displayDate = formatDisplayDate(s.date);
        return `
            <tr>
                <td style="text-align: center; font-weight: 600; color: #555;">${sNo}</td>
                <td style="text-align: center; font-weight: 600;">${displayDate}</td>
                <td style="text-align: center; color: #c62828; font-weight: 600;">${s.ecg || 0}</td>
                <td style="text-align: center; color: #1565c0; font-weight: 600;">${s.xray || 0}</td>
                <td style="text-align: center; color: #2e7d32; font-weight: 600;">${s.usg || 0}</td>
                <td style="text-align: center; color: #e65100; font-weight: 600;">${s.ct || 0}</td>
                <td style="text-align: center; color: #7b1fa2; font-weight: 600;">${s.mri || 0}</td>
                <td style="text-align: center; color: #ad1457; font-weight: 600;">${s.mammo || 0}</td>
                <td style="text-align: center; font-weight: bold; color: #1a4980;">${s.total || 0}</td>
            </tr>
        `;
    }).join('') + `
        <tr style="background: #e9f2fa; font-weight: bold; border-top: 2px solid #90b8de;">
            <td style="text-align: center;">-</td>
            <td style="text-align: center; color: #1a4980;">TOTAL</td>
            <td style="text-align: center; color: #c62828;">${totEcg}</td>
            <td style="text-align: center; color: #1565c0;">${totXr}</td>
            <td style="text-align: center; color: #2e7d32;">${totUsg}</td>
            <td style="text-align: center; color: #e65100;">${totCt}</td>
            <td style="text-align: center; color: #7b1fa2;">${totMri}</td>
            <td style="text-align: center; color: #ad1457;">${totMammo}</td>
            <td style="text-align: center; color: #1a4980; font-size: 13px;">${totAll}</td>
        </tr>
    `;

    renderPaginationBar('dateWiseSummaryPaginationBar', dateWiseSummaryState, 'changeDateWiseSummaryPage');
}

function changeDateWiseSummaryPage(newPage, newSize) {
    if (newSize) dateWiseSummaryState.pageSize = newSize;
    if (newPage) dateWiseSummaryState.currentPage = newPage;
    renderDateWiseSummaryPage();
}

function printDateWiseSummary() {
    const tableHtml = document.getElementById('summaryTableBody')?.parentElement?.outerHTML;
    const fromDate = document.getElementById('summary_from_date')?.value || 'All Dates';
    const toDate = document.getElementById('summary_to_date')?.value || 'Present';
    const modality = document.getElementById('summary_filter_modality')?.value || 'All Modalities';
    
    const printWin = window.open('', '_blank', 'width=950,height=900');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Radiology Date Wise Summary Report</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 25px; color: #111; font-size: 12px; }
                .hospital-header { text-align: center; border-bottom: 2px solid #0288d1; padding-bottom: 8px; margin-bottom: 12px; }
                .hospital-title { font-size: 20px; font-weight: bold; color: #1a4980; text-transform: uppercase; }
                .dept-title { font-size: 14px; font-weight: bold; color: #0288d1; margin-top: 2px; }
                .filter-info { margin-bottom: 12px; font-size: 11.5px; color: #444; background: #f0f7fd; padding: 6px 10px; border-left: 3px solid #0288d1; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; }
                th { background: #dbe8f5; color: #1a4980; padding: 6px 8px; border: 1px solid #b6ccdf; text-align: left; }
                td { padding: 6px 8px; border: 1px solid #ddd; }
                @media print { body { padding: 0; } }
            </style>
        </head>
        <body>
            <div class="hospital-header">
                <div class="hospital-title">City General Hospital & Research Centre</div>
                <div class="dept-title">DEPARTMENT OF RADIODIAGNOSIS - DATE WISE INVESTIGATION SUMMARY</div>
            </div>
            <div class="filter-info">
                <strong>Period:</strong> ${fromDate} to ${toDate} &nbsp;|&nbsp; <strong>Modality:</strong> ${modality} &nbsp;|&nbsp; <strong>Generated On:</strong> ${new Date().toLocaleString()}
            </div>
            ${tableHtml}
            <script>window.onload = function() { window.print(); };</script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// ========================================================
// H: RADIOLOGY PATIENT CENSUS REPORT (Option 8)
// Exact columns: S.No., Investigation Date, Investigation Type, Total Patients, Total Investigations, Reports Completed, Reports Pending
// ========================================================

function openPatientCensusReport() {
    closeAllRISWindows();
    const modal = document.getElementById('radiologyCensusModal');
    if (modal) {
        modal.style.display = 'flex';
        fetchPatientCensus();
    }
}

function closePatientCensusReport() {
    if (window.HimsWindowManager) window.HimsWindowManager.close('radiologyCensusModal');
    if (window.HimsPageStateManager) window.HimsPageStateManager.trackModalClose('radiologyCensusModal');
    const modal = document.getElementById('radiologyCensusModal');
    if (modal) modal.style.display = 'none';
}

function resetCensusFilters() {
    if (document.getElementById('census_from_date')) document.getElementById('census_from_date').value = '';
    if (document.getElementById('census_to_date')) document.getElementById('census_to_date').value = '';
    if (document.getElementById('census_filter_dept')) document.getElementById('census_filter_dept').value = '';
    if (document.getElementById('census_filter_modality')) document.getElementById('census_filter_modality').value = '';
    if (document.getElementById('census_search_query')) document.getElementById('census_search_query').value = '';
    censusReportState.currentPage = 1;
    fetchPatientCensus();
}

function toggleCensusBreakdowns() {
    const el = document.getElementById('censusDetailedBreakdowns');
    const btn = document.getElementById('toggleBreakdownBtn');
    if (!el) return;
    if (el.style.display === 'none' || el.style.display === '') {
        el.style.display = 'grid';
        if (btn) btn.innerHTML = `<i class="fa-solid fa-angle-up"></i> Hide Breakdown`;
    } else {
        el.style.display = 'none';
        if (btn) btn.innerHTML = `<i class="fa-solid fa-chart-pie"></i> Detailed Breakdown`;
    }
}

async function fetchPatientCensus() {
    const tbody = document.getElementById('censusTableBody');
    if (!tbody) return;

    tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #777; padding: 25px;"><i class="fa-solid fa-spinner fa-spin"></i> Generating Patient Census Report...</td></tr>`;

    const fromDate = document.getElementById('census_from_date')?.value || '';
    const toDate = document.getElementById('census_to_date')?.value || '';
    const dept = document.getElementById('census_filter_dept')?.value || '';
    const modality = document.getElementById('census_filter_modality')?.value || '';
    const search = document.getElementById('census_search_query')?.value || '';
    
    let url = `/api/ris/census-report?`;
    if (fromDate) url += `from_date=${encodeURIComponent(fromDate)}&`;
    if (toDate) url += `to_date=${encodeURIComponent(toDate)}&`;
    if (dept) url += `dept=${encodeURIComponent(dept)}&`;
    if (modality) url += `modality=${encodeURIComponent(modality)}&`;
    if (search) url += `search=${encodeURIComponent(search)}&`;
    
    try {
        const res = await fetch(url);
        const data = await res.json();
        
        if (!data.success) {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #c62828; padding: 25px;">${data.message || 'Failed to load census data'}</td></tr>`;
            return;
        }
        
        // Overview KPIs
        const totalPatients = data.total_patients || 0;
        const totalInvestigations = data.total_investigations || 0;
        const reportsCompleted = data.reports_completed || 0;
        const reportsPending = data.reports_pending || 0;
        const mods = data.modality_census || data.by_modality || [];
        const depts = data.department_census || data.by_dept || [];
        const genders = data.gender_census || data.by_gender || [];
        const ageGroups = data.age_census || data.by_age_group || [];
        const wards = data.ward_census || data.by_ward || [];
        
        let mCount = 0, fCount = 0;
        genders.forEach(g => {
            const sex = (g.gender || g.sex || '').toUpperCase();
            if (sex.startsWith('M')) mCount += g.count;
            else if (sex.startsWith('F')) fCount += g.count;
        });
        
        if (document.getElementById('census_total_patients')) document.getElementById('census_total_patients').textContent = totalPatients;
        if (document.getElementById('census_total_investigations')) document.getElementById('census_total_investigations').textContent = totalInvestigations;
        if (document.getElementById('census_reports_completed')) document.getElementById('census_reports_completed').textContent = reportsCompleted;
        if (document.getElementById('census_reports_pending')) document.getElementById('census_reports_pending').textContent = reportsPending;
        if (document.getElementById('census_gender_ratio')) document.getElementById('census_gender_ratio').textContent = `${mCount} M / ${fCount} F`;
        
        // Update Primary Table Data (Section H)
        censusReportState.data = data.date_census || [];
        censusReportState.currentPage = 1;
        censusReportState.overallTotals = {
            patients: totalPatients,
            investigations: totalInvestigations,
            completed: reportsCompleted,
            pending: reportsPending
        };
        renderPatientCensusPage();

        // Modality breakdown table
        const modBody = document.getElementById('censusModalityBody');
        if (modBody) {
            if (mods.length === 0) {
                modBody.innerHTML = `<tr><td colspan="3" style="text-align:center; color:#888; padding: 15px;">No records</td></tr>`;
            } else {
                modBody.innerHTML = mods.map(m => {
                    const count = m.total !== undefined ? m.total : (m.count || 0);
                    const pct = totalInvestigations > 0 ? ((count / totalInvestigations) * 100).toFixed(1) : 0;
                    return `
                        <tr>
                            <td><strong>${m.modality}</strong></td>
                            <td style="text-align: center; font-weight: bold; color: #1a4980;">${count}</td>
                            <td style="text-align: center;">${pct}%</td>
                        </tr>
                    `;
                }).join('');
            }
        }
        
        // Department breakdown table
        const deptBody = document.getElementById('censusDeptBody');
        if (deptBody) {
            if (depts.length === 0) {
                deptBody.innerHTML = `<tr><td colspan="3" style="text-align:center; color:#888; padding: 15px;">No records</td></tr>`;
            } else {
                deptBody.innerHTML = depts.map(d => {
                    const count = d.total !== undefined ? d.total : (d.count || 0);
                    const pct = totalInvestigations > 0 ? ((count / totalInvestigations) * 100).toFixed(1) : 0;
                    return `
                        <tr>
                            <td><strong>${d.dept || 'Direct / OPD'}</strong></td>
                            <td style="text-align: center; font-weight: bold; color: #2e7d32;">${count}</td>
                            <td style="text-align: center;">${pct}%</td>
                        </tr>
                    `;
                }).join('');
            }
        }
        
        // Demographics table
        const demoBody = document.getElementById('censusDemographicsBody');
        if (demoBody) {
            const rows = [];
            genders.forEach(g => {
                const pct = totalPatients > 0 ? ((g.count / totalPatients) * 100).toFixed(1) : 0;
                rows.push(`
                    <tr>
                        <td>Gender: <strong>${g.gender || g.sex || 'Unknown'}</strong></td>
                        <td style="text-align: center; font-weight: bold;">${g.count}</td>
                        <td style="text-align: center;">${pct}%</td>
                    </tr>
                `);
            });
            ageGroups.forEach(a => {
                const pct = totalPatients > 0 ? ((a.count / totalPatients) * 100).toFixed(1) : 0;
                rows.push(`
                    <tr>
                        <td>Age: <strong>${a.age_group || a.group_name}</strong></td>
                        <td style="text-align: center; font-weight: bold;">${a.count}</td>
                        <td style="text-align: center;">${pct}%</td>
                    </tr>
                `);
            });
            demoBody.innerHTML = rows.length > 0 ? rows.join('') : `<tr><td colspan="3" style="text-align:center; color:#888; padding: 15px;">No demographic data</td></tr>`;
        }
        
        // Ward table
        const wardBody = document.getElementById('censusWardBody');
        if (wardBody) {
            if (wards.length === 0) {
                wardBody.innerHTML = `<tr><td colspan="3" style="text-align:center; color:#888; padding: 15px;">No IPD ward admissions recorded</td></tr>`;
            } else {
                const ipdTotal = wards.reduce((sum, w) => sum + (w.count || 0), 0);
                wardBody.innerHTML = wards.map(w => {
                    const count = w.count || 0;
                    const pct = ipdTotal > 0 ? ((count / ipdTotal) * 100).toFixed(1) : 0;
                    const loc = w.ward_location || w.ward || 'General';
                    return `
                        <tr>
                            <td><strong>${loc}</strong></td>
                            <td style="text-align: center; font-weight: bold; color: #6a1b9a;">${count}</td>
                            <td style="text-align: center;">${pct}%</td>
                        </tr>
                    `;
                }).join('');
            }
        }
    } catch (e) {
        console.error("fetchPatientCensus error:", e);
        tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #c62828; padding: 25px;">Network or database error loading census.</td></tr>`;
    }
}

function renderPatientCensusPage() {
    const tbody = document.getElementById('censusTableBody');
    if (!tbody) return;

    const list = censusReportState.data || [];
    if (list.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align: center; color: #888; padding: 35px 20px;">
                    <i class="fa-solid fa-users-slash" style="font-size: 28px; color: #b0bec5; display: block; margin-bottom: 8px;"></i>
                    <div style="font-size: 13px; font-weight: 600; color: #546e7a;">No patient census records found matching the filter criteria.</div>
                </td>
            </tr>
        `;
        renderPaginationBar('censusPaginationBar', censusReportState, 'changeCensusReportPage');
        return;
    }

    const pageSize = censusReportState.pageSize || 10;
    const start = (censusReportState.currentPage - 1) * pageSize;
    const paged = list.slice(start, start + pageSize);

    let totPatients = 0, totInvestigations = 0, totCompleted = 0, totPending = 0;
    list.forEach(c => {
        totPatients += (c.total_patients || 0);
        totInvestigations += (c.total_investigations || 0);
        totCompleted += (c.reports_completed || 0);
        totPending += (c.reports_pending || 0);
    });

    tbody.innerHTML = paged.map((c, idx) => {
        const sNo = start + idx + 1;
        const invDate = formatDisplayDate(c.investigation_date);
        const invType = getModalityBadge(c.investigation_type);

        return `
            <tr>
                <td style="text-align: center; font-weight: 600; color: #555;">${sNo}</td>
                <td style="text-align: center; font-weight: 600;">${invDate}</td>
                <td style="text-align: center;">${invType}</td>
                <td style="text-align: center; font-weight: bold; color: #1565c0;">${c.total_patients || 0}</td>
                <td style="text-align: center; font-weight: bold; color: #1a4980;">${c.total_investigations || 0}</td>
                <td style="text-align: center;"><span class="badge-status-completed"><i class="fa-solid fa-circle-check"></i> ${c.reports_completed || 0}</span></td>
                <td style="text-align: center;"><span class="badge-status-pending"><i class="fa-solid fa-clock"></i> ${c.reports_pending || 0}</span></td>
            </tr>
        `;
    }).join('') + `
        <tr style="background: #ede7f6; font-weight: bold; border-top: 2px solid #b39ddb;">
            <td style="text-align: center;">-</td>
            <td style="text-align: center; color: #512da8;">TOTAL</td>
            <td style="text-align: center;">All Modalities</td>
            <td style="text-align: center; color: #1565c0;">${totPatients}</td>
            <td style="text-align: center; color: #1a4980; font-size: 13px;">${totInvestigations}</td>
            <td style="text-align: center; color: #2e7d32;">${totCompleted}</td>
            <td style="text-align: center; color: #d84315;">${totPending}</td>
        </tr>
    `;

    renderPaginationBar('censusPaginationBar', censusReportState, 'changeCensusReportPage');
}

function changeCensusReportPage(newPage, newSize) {
    if (newSize) censusReportState.pageSize = newSize;
    if (newPage) censusReportState.currentPage = newPage;
    renderPatientCensusPage();
}

function printPatientCensus() {
    const totalPatients = document.getElementById('census_total_patients')?.textContent || '0';
    const totalInv = document.getElementById('census_total_investigations')?.textContent || '0';
    const completed = document.getElementById('census_reports_completed')?.textContent || '0';
    const pending = document.getElementById('census_reports_pending')?.textContent || '0';
    const tableHtml = document.getElementById('censusTableBody')?.parentElement?.outerHTML;
    
    const printWin = window.open('', '_blank', 'width=950,height=900');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Radiology Patient Census Report</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 25px; color: #111; font-size: 12px; }
                .hospital-header { text-align: center; border-bottom: 2px solid #512da8; padding-bottom: 8px; margin-bottom: 12px; }
                .hospital-title { font-size: 20px; font-weight: bold; color: #1a4980; text-transform: uppercase; }
                .dept-title { font-size: 14px; font-weight: bold; color: #512da8; margin-top: 2px; }
                .summary-bar { display: flex; justify-content: space-around; background: #ede7f6; padding: 10px; margin-bottom: 15px; border-radius: 4px; font-size: 13px; font-weight: bold; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; }
                th { background: #f0f4f9; padding: 6px 8px; border: 1px solid #ddd; text-align: left; }
                td { padding: 6px 8px; border: 1px solid #eee; }
                @media print { body { padding: 0; } }
            </style>
        </head>
        <body>
            <div class="hospital-header">
                <div class="hospital-title">City General Hospital & Research Centre</div>
                <div class="dept-title">DEPARTMENT OF RADIODIAGNOSIS - RADIOLOGY PATIENT CENSUS REPORT</div>
            </div>
            <div class="summary-bar">
                <span>Total Patients: ${totalPatients}</span>
                <span>Total Investigations: ${totalInv}</span>
                <span>Reports Completed: ${completed}</span>
                <span>Reports Pending: ${pending}</span>
            </div>
            ${tableHtml}
            <script>window.onload = function() { window.print(); };</script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// ========================================================
// I: TEST REPORT STATUS TRACKER (Option 9)
// Exact columns: S.No., Investigation Date, Patient Name, UHID / IPD No., Investigation Type, Examination Name, Referred By, Report Status, Report Date, Action
// ========================================================

function openTestReportStatusModal(statusFilter) {
    closeAllRISWindows();
    const modal = document.getElementById('testReportStatusModal');
    if (modal) {
        modal.style.display = 'flex';
        filterTestStatusByTab(statusFilter || '');
    }
}

function closeTestReportStatusModal() {
    if (window.HimsWindowManager) window.HimsWindowManager.close('testReportStatusModal');
    if (window.HimsPageStateManager) window.HimsPageStateManager.trackModalClose('testReportStatusModal');
    const modal = document.getElementById('testReportStatusModal');
    if (modal) modal.style.display = 'none';
}

function filterTestStatusByTab(status) {
    testStatusState.currentTab = status;
    testStatusState.currentPage = 1;
    
    const tabs = {
        '': 'tab_status_all',
        'Pending': 'tab_status_pending',
        'In Progress': 'tab_status_inprogress',
        'Completed': 'tab_status_completed'
    };
    
    Object.keys(tabs).forEach(k => {
        const btn = document.getElementById(tabs[k]);
        if (btn) {
            if (k === status) btn.classList.add('active');
            else btn.classList.remove('active');
        }
    });
    
    loadTestReportStatusList();
}

function resetTestStatusFilters() {
    if (document.getElementById('status_filter_modality')) document.getElementById('status_filter_modality').value = '';
    if (document.getElementById('status_from_date')) document.getElementById('status_from_date').value = '';
    if (document.getElementById('status_to_date')) document.getElementById('status_to_date').value = '';
    if (document.getElementById('status_search_query')) document.getElementById('status_search_query').value = '';
    filterTestStatusByTab('');
}

async function loadTestReportStatusList() {
    const tbody = document.getElementById('testStatusTableBody');
    if (!tbody) return;
    
    tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: #777; padding: 25px;"><i class="fa-solid fa-spinner fa-spin"></i> Loading test report status tracker...</td></tr>`;
    
    const modality = document.getElementById('status_filter_modality')?.value || '';
    const fromDate = document.getElementById('status_from_date')?.value || '';
    const toDate = document.getElementById('status_to_date')?.value || '';
    const search = document.getElementById('status_search_query')?.value || '';
    
    let url = `/api/ris/test-status?status=${encodeURIComponent(testStatusState.currentTab)}&`;
    if (modality) url += `modality=${encodeURIComponent(modality)}&`;
    if (fromDate) url += `from_date=${encodeURIComponent(fromDate)}&`;
    if (toDate) url += `to_date=${encodeURIComponent(toDate)}&`;
    if (search) url += `search=${encodeURIComponent(search)}&`;
    
    try {
        const res = await fetch(url);
        const data = await res.json();
        
        if (!data.success) {
            tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: #c62828; padding: 25px;">${data.message || 'Error loading report status'}</td></tr>`;
            return;
        }
        
        const counts = data.counts || {};
        if (document.getElementById('count_status_all')) document.getElementById('count_status_all').textContent = counts.total || 0;
        if (document.getElementById('count_status_pending')) document.getElementById('count_status_pending').textContent = counts.pending || 0;
        if (document.getElementById('count_status_inprogress')) document.getElementById('count_status_inprogress').textContent = counts.in_progress || 0;
        if (document.getElementById('count_status_completed')) document.getElementById('count_status_completed').textContent = counts.completed || 0;
        
        testStatusState.data = data.tests || data.reports || [];
        testStatusState.currentPage = 1;
        renderTestReportStatusPage();
    } catch (e) {
        console.error("loadTestReportStatusList error:", e);
        tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: #c62828; padding: 25px;">Network or database error loading status tracker.</td></tr>`;
    }
}

function renderTestReportStatusPage() {
    const tbody = document.getElementById('testStatusTableBody');
    if (!tbody) return;

    const reports = testStatusState.data || [];
    if (reports.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="10" style="text-align: center; color: #888; padding: 35px 20px;">
                    <i class="fa-solid fa-clipboard-question" style="font-size: 28px; color: #b0bec5; display: block; margin-bottom: 8px;"></i>
                    <div style="font-size: 13px; font-weight: 600; color: #546e7a;">No investigation records found for this status.</div>
                </td>
            </tr>
        `;
        renderPaginationBar('testStatusPaginationBar', testStatusState, 'changeTestStatusPage');
        return;
    }

    const pageSize = testStatusState.pageSize || 10;
    const start = (testStatusState.currentPage - 1) * pageSize;
    const paged = reports.slice(start, start + pageSize);

    tbody.innerHTML = paged.map((r, idx) => {
        const sNo = start + idx + 1;
        const invDate = formatDisplayDate(r.report_date);
        const reportDate = formatDisplayDate(r.report_date);
        const invType = getModalityBadge(r.modality, r.report_no);
        const examName = r.study_name || '-';
        const refBy = r.ref_by || '-';
        const statusBadge = getStatusBadge(r.status);
        const escapedReportNo = (r.report_no || '').replace(/'/g, "\\'");
        const escapedModality = (r.modality || 'X-Ray').replace(/'/g, "\\'");

        const actions = `
            <div style="display: inline-flex; align-items: center; gap: 4px;">
                <button type="button" class="xray-tool-btn" style="border: 1px solid #7faad4; background: #eef5fb; display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px;" onclick="openReportInEditor('${escapedReportNo}', '${escapedModality}')" title="View or edit this report">
                    <i class="fa-solid fa-pen-to-square"></i> View / Edit
                </button>
                <button type="button" class="xray-tool-btn" style="border: 1px solid #99c2a6; background: #eefbf1; display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px;" onclick="printReportByNo('${escapedReportNo}')" title="Print this report">
                    <i class="fa-solid fa-print"></i> Print
                </button>
            </div>
        `;

        return `
            <tr>
                <td style="text-align: center; font-weight: 600; color: #555;">${sNo}</td>
                <td style="text-align: center; font-weight: 600;">${invDate}</td>
                <td><strong>${r.patient_name || '-'}</strong></td>
                <td>${formatUhidIpd(r)}</td>
                <td style="text-align: center;">${invType}</td>
                <td style="max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${examName}">${examName}</td>
                <td>${refBy}</td>
                <td style="text-align: center;">${statusBadge}</td>
                <td style="text-align: center;">${reportDate}</td>
                <td style="text-align: center; white-space: nowrap;">${actions}</td>
            </tr>
        `;
    }).join('');

    renderPaginationBar('testStatusPaginationBar', testStatusState, 'changeTestStatusPage');
}

function changeTestStatusPage(newPage, newSize) {
    if (newSize) testStatusState.pageSize = newSize;
    if (newPage) testStatusState.currentPage = newPage;
    renderTestReportStatusPage();
}

function printTestReportStatusList() {
    const tableHtml = document.getElementById('testStatusTableBody')?.parentElement?.outerHTML;
    const filterTab = testStatusState.currentTab || 'All Reports';
    const modality = document.getElementById('status_filter_modality')?.value || 'All Modalities';
    
    const printWin = window.open('', '_blank', 'width=950,height=900');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Radiology Test Report Status Tracker</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 25px; color: #111; font-size: 12px; }
                .hospital-header { text-align: center; border-bottom: 2px solid #2e7d32; padding-bottom: 8px; margin-bottom: 12px; }
                .hospital-title { font-size: 20px; font-weight: bold; color: #1a4980; text-transform: uppercase; }
                .dept-title { font-size: 14px; font-weight: bold; color: #2e7d32; margin-top: 2px; }
                .filter-info { margin-bottom: 12px; font-size: 11.5px; color: #444; background: #f0f7fd; padding: 6px 10px; border-left: 3px solid #2e7d32; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; }
                th { background: #dbe8f5; color: #1a4980; padding: 6px 8px; border: 1px solid #b6ccdf; text-align: left; }
                td { padding: 6px 8px; border: 1px solid #ddd; }
                button { display: none !important; }
                @media print { body { padding: 0; } }
            </style>
        </head>
        <body>
            <div class="hospital-header">
                <div class="hospital-title">City General Hospital & Research Centre</div>
                <div class="dept-title">DEPARTMENT OF RADIODIAGNOSIS - TEST REPORT STATUS TRACKER</div>
            </div>
            <div class="filter-info">
                <strong>Status Filter:</strong> ${filterTab} &nbsp;|&nbsp; <strong>Modality:</strong> ${modality} &nbsp;|&nbsp; <strong>Generated On:</strong> ${new Date().toLocaleString()}
            </div>
            ${tableHtml}
            <script>window.onload = function() { window.print(); };</script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// Global search prompt from top navigation bar
function searchPatientLookupPrompt() {
    const val = prompt("Search RIS Database\nEnter Patient Name, UHID, Bill No, or Mobile Number:");
    if (val && val.trim()) {
        openPatientReportsModal();
        const searchInput = document.getElementById('reports_search_query');
        if (searchInput) {
            searchInput.value = val.trim();
            loadPatientReportsList();
        }
    }
}

// ========================================================
// COMPUTED TOMOGRAPHY (CT SCAN) SYSTEM IMPLEMENTATION
// ========================================================

const CT_TEMPLATES = {
    'NCCT_HEAD_NORMAL': `EXAMINATION: NON-CONTRAST COMPUTED TOMOGRAPHY (NCCT) OF HEAD / BRAIN

CLINICAL HISTORY: Headache / Dizziness / Screening evaluation.

TECHNIQUE & PROTOCOL:
- Serial 5mm contiguous axial sections obtained from skull base to vertex on a Multidetector CT scanner without intravenous contrast.
- Bone and soft tissue window algorithms reviewed with multiplanar reconstructions (MPR).

FINDINGS:
- Bilateral cerebral and cerebellar hemispheres show normal morphology and attenuation values.
- Normal gray-white matter differentiation is preserved bilaterally.
- No evidence of acute intra-axial or extra-axial hemorrhage, hematoma, or focal contusion.
- No focal territorial infarction or mass effect visualized.
- The ventricular system (lateral, third, and fourth ventricles) is normal in size, shape, and anatomical configuration.
- Basal cisterns, cortical sulci, and Sylvian fissures are symmetric and age-appropriate.
- Midline structures are central; no midline shift or herniation noted.
- Brainstem and posterior fossa structures appear unremarkable.
- Sella, suprasellar cistern, and bilateral cerebellopontine angles are clear.
- Visualized bony calvarium, skull base, and paranasal sinuses show no fracture line or bony erosion.

IMPRESSION:
NORMAL NCCT STUDY OF THE HEAD / BRAIN.
NO EVIDENCE OF ACUTE INTRACRANIAL HEMORRHAGE, MASS LESION, EDEMA, OR TERRITORIAL INFARCT.

ADVICE:
Clinical correlation and review if symptoms persist.`,

    'NCCT_HEAD_TRAUMA': `EXAMINATION: NON-CONTRAST COMPUTED TOMOGRAPHY (NCCT) OF HEAD (ACUTE TRAUMA PROTOCOL)

CLINICAL HISTORY: History of acute head injury / RTA / Fall / Loss of consciousness.

TECHNIQUE & PROTOCOL:
- Unenhanced volumetric MDCT brain scan with high-resolution bone window reconstruction and 3D volume rendering.

FINDINGS:
- No evidence of acute extradural hematoma (EDH) or acute subdural hematoma (SDH) along cerebral convexities or interhemispheric fissure.
- No hyperdense traumatic subarachnoid hemorrhage (tSAH) in sulcal spaces or basal cisterns.
- Cerebral parenchyma shows preserved gray-white matter junction without focal hemorrhagic contusion, shear injury, or diffuse axonal injury (DAI).
- Ventricles and basal cisterns are symmetric, non-compressed, and patent.
- Midline structures are normal with no midline shift (< 1 mm).
- Brainstem, basilar cisterns, and cerebellar hemispheres appear intact.
- Bone Windows: Visualized frontal, parietal, temporal, and occipital bones show intact inner and outer tables without fracture lines.
- Base of skull (cribriform plate, petrous pyramids, sphenoid wings, and clivus) is intact. No hemosinus in sphenoid or maxillary sinuses.

IMPRESSION:
NO EVIDENCE OF ACUTE INTRACRANIAL HEMORRHAGE, CEREBRAL CONTUSION, MASS EFFECT, OR CALVARIAL FRACTURE ON PRESENT NCCT HEAD STUDY.

ADVICE:
Close neurological monitoring (GCS score observation). Immediate review if vomiting, severe headache, or altered sensorium occurs.`,

    'HRCT_CHEST_NORMAL': `EXAMINATION: HIGH RESOLUTION COMPUTED TOMOGRAPHY (HRCT) OF THORAX / CHEST

CLINICAL HISTORY: Chronic cough evaluation / Pre-operative respiratory assessment.

TECHNIQUE & PROTOCOL:
- High-resolution volumetric scan obtained in deep inspiratory breath-hold with 1.0 mm slice thickness and high spatial frequency (sharp) reconstruction kernel.

FINDINGS:
- Trachea and main bronchi are central, patent, and of normal caliber with no endobronchial lesion.
- Both lung fields demonstrate normal aeration and parenchymal attenuation.
- Bronchovascular markings show normal branching pattern and taper toward the periphery.
- No evidence of ground-glass opacification (GGO), consolidation, or active air-space opacities.
- No centrilobular nodules, tree-in-bud appearance, cavitary lesions, or interlobular septal thickening seen.
- No traction bronchiectasis, honeycombing, or architectural distortion (No evidence of ILD).
- Mediastinum is central; no pathologically enlarged mediastinal or hilar lymph nodes identified.
- Cardiac size is within normal limits. Major thoracic vascular structures appear unremarkable.
- Bilateral pleural spaces are clear with no pleural effusion or thickening.
- Visualized chest wall musculature, ribs, and thoracic spine are intact.

IMPRESSION:
NORMAL HIGH-RESOLUTION CT (HRCT) EXAMINATION OF THE THORAX.
NO EVIDENCE OF ACTIVE PARENCHYMAL INFILTRATE, PNEUMONIA, BRONCHIECTASIS, OR INTERSTITIAL LUNG DISEASE (ILD).

ADVICE:
Routine clinical follow-up.`,

    'HRCT_CHEST_ILD_INFECTION': `EXAMINATION: HIGH RESOLUTION COMPUTED TOMOGRAPHY (HRCT) OF THORAX

CLINICAL HISTORY: Progressive breathlessness / Desaturation / Suspected ILD vs Atypical Infection.

TECHNIQUE & PROTOCOL:
- HRCT Chest performed on Multidetector CT scanner with thin 1.0mm axial slices and coronal/sagittal MPR.

FINDINGS:
- Tracheobronchial Tree: Trachea and central bronchi are patent. Subsegmental bronchial wall thickening noted.
- Lung Parenchyma:
  * Bilateral lung fields show patchy areas of ground-glass haziness with superimposed fine reticular opacities.
  * Changes are predominantly peripheral and subpleural in distribution, more pronounced in bilateral lower lobes.
  * Mild traction bronchiolectasis noted within the areas of fibrosis.
  * No definite honeycombing or macroscopic cystic air spaces seen.
  * No dense lobar consolidation, cavitation, or pleural-based mass lesion identified.
- Mediastinum & Hila: Subcentimetric pretracheal and subcarinal lymph nodes seen (likely reactive).
- Pleura: Bilateral pleural surfaces are smooth; no pleural effusion or pneumothorax.
- Bones: Degenerative changes of dorsal spine.

IMPRESSION:
BILATERAL SUBPLEURAL GROUND-GLASS OPACITIES AND FINE RETICULATION WITH TRACTION BRONCHIOLECTASIS, PREDOMINANTLY INVOLVING LOWER ZONES.
FEATURES ARE COMPATIBLE WITH INTERSTITIAL LUNG DISEASE (NSIP PATTERN) / POST-INFECTIVE RESOLVING SEQUELAE.

ADVICE:
Pulmonology consultation, Pulmonary Function Tests (PFTs) with DLCO, and clinical correlation.`,

    'CECT_CHEST_MEDIASTINUM': `EXAMINATION: CONTRAST ENHANCED COMPUTED TOMOGRAPHY (CECT) OF CHEST

CLINICAL HISTORY: Persistent cough / Chest pain / Mediastinal evaluation.

TECHNIQUE & PROTOCOL:
- Helical CT of thorax performed following intravenous injection of 60ml non-ionic iodinated contrast medium at 2.5 ml/sec with automated tracking.

FINDINGS:
- Trachea and major central bronchi appear patent.
- Mediastinal Compartments:
  * Anterior mediastinum: Prevascular space is clear with normal residual thymic fatty tissue.
  * Middle mediastinum: Heart, pericardium, aorta, and superior vena cava appear unremarkable.
  * Posterior mediastinum: Esophagus, descending thoracic aorta, and paraspinal regions are normal.
- No significant pathological mediastinal or hilar lymphadenopathy (all lymph nodes < 10 mm in short axis).
- Pulmonary Vasculature: Main, right, and left pulmonary arteries are well opacified with contrast; no filling defects detected.
- Lung Parenchyma: Bilateral lung fields reveal no focal parenchymal mass, consolidation, or active infection.
- Pleura: No pleural effusion or abnormal pleural nodularity/enhancement bilaterally.
- Visualized upper abdomen: Liver, spleen, and adrenal glands appear grossly unremarkable.

IMPRESSION:
NO SIGNIFICANT ABNORMALITY DETECTED ON CECT CHEST.
NO PATHOLOGICAL MEDIASTINAL / HILAR LYMPHADENOPATHY OR FOCAL PULMONARY MASS LESION.

ADVICE:
Clinical correlation.`,

    'CECT_ABDOMEN_PELVIS': `EXAMINATION: CONTRAST ENHANCED COMPUTED TOMOGRAPHY (CECT) OF WHOLE ABDOMEN & PELVIS

CLINICAL HISTORY: Abdominal pain / Suspected intra-abdominal pathology / Staging evaluation.

TECHNIQUE & PROTOCOL:
- Multiphase contrast-enhanced MDCT of abdomen and pelvis performed following administration of oral and intravenous non-ionic iodinated contrast medium.

FINDINGS:
• LIVER: Normal in size and contour with uniform parenchymal enhancement in the portovenous phase. No focal hypo- or hyper-attenuating lesion. Intrahepatic biliary radicles are not dilated. Main portal vein and hepatic veins are patent.
• GALL BLADDER & CBD: Gall bladder is distended with normal enhancing thin walls. No radiopaque calculus or intraluminal mass. Common bile duct is normal in caliber (< 6 mm).
• PANCREAS: Normal in size, parenchymal density, and enhancement pattern. Main pancreatic duct is not dilated. Peripancreatic fat planes are clean.
• SPLEEN: Normal in size and parenchymal attenuation. No focal splenic lesion seen.
• ADRENALS: Bilateral adrenal glands show normal shape, limb thickness, and enhancement.
• KIDNEYS: Bilateral kidneys are normal in size, position, and parenchymal enhancement with symmetrical excretion of contrast. No calculus, hydronephrosis, or focal renal mass lesion.
• BOWEL & MESENTERY: Stomach and small bowel loops show normal contrast transit and wall thickness. Large bowel appears unremarkable. Appendix (where visualized) is normal.
• PELVIS: Urinary bladder is well distended with normal wall thickness. Prostate / Uterus & Adnexa appear normal for age. Pouch of Douglas is clear.
• VASCULAR & PERITONEUM: Abdominal aorta and IVC are normal. No significant retroperitoneal or mesenteric lymphadenopathy. No free fluid (ascites) in peritoneal cavity.

IMPRESSION:
NORMAL CONTRAST-ENHANCED CT STUDY OF WHOLE ABDOMEN AND PELVIS.
NO EVIDENCE OF FOCAL MASS, ORGANOMEGALY, CALCULUS, OR LYMPHADENOPATHY.

ADVICE:
Clinical correlation.`,

    'NCCT_KUB_STONES': `EXAMINATION: NON-CONTRAST COMPUTED TOMOGRAPHY (NCCT) OF KUB (STONE PROTOCOL)

CLINICAL HISTORY: Severe acute flank pain radiating to groin / Suspected renal or ureteric calculus.

TECHNIQUE & PROTOCOL:
- Low-dose volumetric unenhanced CT from superior poles of kidneys through symphysis pubis using thin 1.25mm collimation with coronal/sagittal MPR.

FINDINGS:
• RIGHT KIDNEY: Normal in size, contour, and attenuation. Corticomedullary differentiation is appreciated. No renal calculus seen. No hydronephrosis or perinephric fat stranding.
• LEFT KIDNEY: Normal in size, contour, and attenuation. No renal parenchymal or pelvicalyceal calculus. No hydronephrosis or perinephric fluid collection.
• URETERS:
- Bilateral ureters traced along their entire retroperitoneal and pelvic course.
- No dense radio-opaque calculus identified in the proximal, mid, or distal ureters.
- No hydroureter or periureteric edema detected.
- Vesicoureteric junctions (VUJs) are bilaterally clear without impacted calculus.
• URINARY BLADDER: Adequately distended with thin, smooth walls. Lumen is clear without intravesical calculus or growth.
• OTHER ORGANS: Visualized abdominal and pelvic organs reveal no gross incidental abnormality.

IMPRESSION:
NO RADIO-OPAQUE OR DENSE CALCULUS DETECTED IN BILATERAL URINARY TRACTS.
NO HYDRONEPHROSIS, HYPO-URETER, OR PERIRENAL FAT STRANDING.

ADVICE:
Clinical evaluation and urine microscopy.`,

    'CT_CERVICAL_SPINE': `EXAMINATION: MULTIDETECTOR CT (MDCT) OF CERVICAL SPINE

CLINICAL HISTORY: Neck pain / Trauma evaluation / Cervical radiculopathy.

TECHNIQUE & PROTOCOL:
- High-resolution volumetric thin-slice MDCT of the cervical spine from skull base (occiput) to D1 with sagittal, coronal, and 3D surface reconstructions.

FINDINGS:
- Normal cervical lordosis is preserved / mildly straightened due to paraspinal muscle spasm.
- Cranio-vertebral junction is intact; atlanto-dental interval (ADI) is normal (< 3.0 mm).
- Atlanto-axial and atlanto-occipital joints demonstrate normal articular congruity.
- Vertebral body heights from C1 through C7 are well maintained with no compression fracture or collapse.
- Posterior elements (pedicles, laminae, spinous processes, facet joints) are intact bilaterally.
- Mild marginal osteophytes noted along C5-C6 and C6-C7 vertebral body endplates.
- Intervertebral disc space heights at C5-C6 and C6-C7 show mild narrowing.
- Spinal canal and bilateral neural exit foramina dimensions are adequate with no bony encroachment.
- Prevertebral and retropharyngeal soft tissues show normal thickness without hematoma.

IMPRESSION:
MILD CERVICAL SPONDYLOTIC CHANGES AT C5-C6 AND C6-C7 LEVELS.
NO EVIDENCE OF CERVICAL VERTEBRAL FRACTURE, DISLOCATION, OR TRAUMATIC LISTHESIS.

ADVICE:
Physiotherapy and conservative clinical management.`,

    'CT_LS_SPINE': `EXAMINATION: COMPUTED TOMOGRAPHY (CT) OF LUMBO-SACRAL (LS) SPINE

CLINICAL HISTORY: Low backache / Radiating sciatica pain.

TECHNIQUE & PROTOCOL:
- Thin-section helical CT of lumbar spine (L1 through S1) with sagittal, coronal, and 3D volume reconstructions.

FINDINGS:
- Lumbar lordosis is preserved. Vertebral alignment is maintained without spondylolisthesis.
- Vertebral bodies show normal density and trabecular pattern; no wedge compression or fracture lines.
- Intervertebral Disc Levels:
  * L1-L2, L2-L3, L3-L4: Disc heights and contours are normal. Bilateral neural foramina are patent.
  * L4-L5: Mild diffuse disc bulge noted with minimal indentation on the anterior thecal sac. Bilateral neural exit foramina appear adequate.
  * L5-S1: Preserved disc height. No significant posterior disc extrusion or migration.
- Posterior Elements: Laminae, pedicles, and spinous processes appear intact. Bilateral facet joints and sacroiliac joints show maintained joint spaces.
- Thecal sac and canal dimensions are within normal limits (AP canal diameter: > 14 mm).
- Psoas muscle shadows and paraspinal soft tissues appear symmetrical.

IMPRESSION:
MILD L4-L5 DIFFUSE DISC BULGE WITHOUT SIGNIFICANT CANAL STENOSIS.
NO EVIDENCE OF RECENT FRACTURE, LISTHESIS, OR BONY DESTRUCTION.

ADVICE:
Orthopaedic / Physiotherapy evaluation.`,

    'CT_PNS_SINUSITIS': `EXAMINATION: COMPUTED TOMOGRAPHY OF PARANASAL SINUSES (CT PNS)

CLINICAL HISTORY: Facial pain / Headache / Nasal congestion / Chronic sinusitis evaluation.

TECHNIQUE & PROTOCOL:
- High-resolution unenhanced MDCT of paranasal sinuses acquired in axial plane and reconstructed in coronal plane at 1.0mm slice thickness (Bone & Soft Tissue algorithms).

FINDINGS:
• MAXILLARY SINUSES: Bilateral maxillary antra are normally aerated with no mucosal thickening, polyp, or air-fluid level.
• FRONTAL SINUSES: Normally pneumatized and clear bilaterally.
• ETHMOID SINUSES: Anterior and posterior ethmoidal air cells show clear aeration without mucosal disease.
• SPHENOID SINUS: Well aerated and clear bilaterally.
• OSTEO-MEATAL COMPLEXES (OMC): Bilateral infundibula, hiatus semilunaris, and maxillary ostia are patent.
• NASAL CAVITY: Nasal septum is midline / shows mild deviation towards the left side without spur. Bilateral inferior and middle turbinates appear unremarkable.
• BONY MARGINS: Cribriform plate, lamina papyracea, and skull base show intact bony architecture with no erosion.
• Visualized orbits and retrobulbar soft tissues appear normal.

IMPRESSION:
NORMAL CT STUDY OF THE PARANASAL SINUSES.
NO EVIDENCE OF ACTIVE SINUSITIS, MUCOSAL THICKENING, OR OMC OBSTRUCTION.

ADVICE:
Clinical correlation.`,

    'CT_ANGIO_PULMONARY': `EXAMINATION: CT PULMONARY ANGIOGRAPHY (CTPA)

CLINICAL HISTORY: Sudden onset chest pain / Dyspnea / Suspected acute pulmonary thromboembolism.

TECHNIQUE & PROTOCOL:
- Dedicated CT pulmonary angiography performed with automated bolus tracking over main pulmonary trunk following injection of 70ml non-ionic contrast at 4.0 ml/sec.

FINDINGS:
- Main pulmonary trunk is well opacified with contrast (normal caliber: 25 mm).
- Right and left main pulmonary arteries show uniform luminal contrast opacification.
- Lobar, segmental, and subsegmental branches of bilateral pulmonary arteries demonstrate complete contrast filling without filling defect.
- No evidence of eccentric, saddle, or occlusive thrombus identified in the pulmonary arterial tree.
- Right ventricle (RV) to left ventricle (LV) diameter ratio is normal (< 1.0); no signs of acute right heart strain.
- Interventricular septum is normal in contour.
- Bilateral lung fields show no focal wedge-shaped peripheral infarcts or consolidation.
- No pleural effusion or pericardial collection noted.

IMPRESSION:
NEGATIVE CT PULMONARY ANGIOGRAM (CTPA).
NO EVIDENCE OF ACUTE PULMONARY THROMBOEMBOLISM IN VISUALIZED PULMONARY VASCULATURE.

ADVICE:
Cardiology / Pulmonology review for other causes of chest symptoms.`,

    'CECT_NECK': `EXAMINATION: CONTRAST ENHANCED COMPUTED TOMOGRAPHY (CECT) OF NECK

CLINICAL HISTORY: Neck swelling / Pain on swallowing / Palpable cervical lymph node evaluation.

TECHNIQUE & PROTOCOL:
- MDCT of neck from skull base to thoracic inlet performed with 60ml intravenous non-ionic iodinated contrast with multiplanar reformations.

FINDINGS:
- Nasopharynx, oropharynx, and hypopharynx show symmetric mucosal surfaces and normal air-lumen contours.
- Larynx: True and false vocal cords, arytenoids, and epiglottis are normal in symmetry and appearance. Pre-epiglottic and paralaryngeal fat planes are preserved.
- Thyroid Gland: Both lobes and isthmus demonstrate normal size and uniform parenchymal enhancement. No focal nodular lesion.
- Major Salivary Glands: Bilateral parotid and submandibular glands appear normal in size, attenuation, and enhancement.
- Vascular Structures: Bilateral common, internal, and external carotid arteries and internal jugular veins are patent with normal contrast enhancement.
- Deep Neck Spaces: Parapharyngeal, masticator, and retropharyngeal spaces show preserved fat planes without mass or fluid collection.
- Lymph Nodes: Few subcentimetric non-necrotic reactive lymph nodes noted in bilateral levels II and III (short axis < 9 mm). No pathological cervical lymphadenopathy.
- Visualized bony structures (cervical spine, mandible, hyoid) are intact.

IMPRESSION:
NORMAL CECT STUDY OF THE NECK.
NO PATHOLOGICAL ENLARGED CERVICAL LYMPHADENOPATHY OR FOCAL NECK MASS DETECTED.

ADVICE:
Clinical correlation.`
};

// Undo / Redo history stack for CT findings editor
let ctEditorHistory = [];
let ctEditorHistoryIndex = -1;

function pushCTEditorHistory(text) {
    if (ctEditorHistory[ctEditorHistoryIndex] === text) return;
    ctEditorHistory = ctEditorHistory.slice(0, ctEditorHistoryIndex + 1);
    ctEditorHistory.push(text);
    ctEditorHistoryIndex = ctEditorHistory.length - 1;
}

// Open CT Report Window
async function openCTReportWindow() {
    closeAllRISWindows();
    const modal = document.getElementById('ctReportWindow');
    if (!modal) return;
    
    if (window.HimsWindowManager) {
        window.HimsWindowManager.open('ctReportWindow', { defaultWidth: 980, defaultHeight: 600, title: 'CT Scan Report', showTabBar: false, showControls: false });
        const existingTabBar = document.getElementById('himsWindowTabBar');
        if (existingTabBar) existingTabBar.remove();
    } else {
        modal.style.display = 'flex';
    }
    setLiveCTDateTime();

    const rNoInput = document.getElementById('ct_r_no');
    if (rNoInput && !rNoInput.value) {
        await fetchNextCTReportNo();
    }

    const editor = document.getElementById('ctFindingsText');
    if (editor) {
        editor.addEventListener('input', () => {
            pushCTEditorHistory(editor.value);
        });
        if (ctEditorHistory.length === 0) {
            pushCTEditorHistory(editor.value);
        }
    }
}

// Close CT Report Window
function closeCTReportWindow() {
    if (window.HimsWindowManager) window.HimsWindowManager.close('ctReportWindow');
    if (window.HimsPageStateManager) window.HimsPageStateManager.trackModalClose('ctReportWindow');
    const modal = document.getElementById('ctReportWindow');
    if (modal) {
        modal.style.display = 'none';
    }
}

// Set live date and time for CT (in global DD-MM-YYYY format)
function setLiveCTDateTime() {
    const now = new Date();
    const d = String(now.getDate()).padStart(2, '0');
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const y = now.getFullYear();
    const dateFormatted = `${d}-${m}-${y}`;
    
    let hours = now.getHours();
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const timeFormatted = `${String(hours).padStart(2, '0')}:${minutes} ${ampm}`;
    
    const dateInput = document.getElementById('ct_date');
    const timeInput = document.getElementById('ct_time');
    if (dateInput) dateInput.value = dateFormatted;
    if (timeInput) timeInput.value = timeFormatted;
}

// Fetch Next CT Report Number (CT-YYYY-XXXXX)
async function fetchNextCTReportNo() {
    try {
        const res = await fetch('/api/ris/next-report-no?modality=CT');
        const data = await res.json();
        if (data.success && data.report_no) {
            document.getElementById('ct_r_no').value = data.report_no;
        } else {
            const yr = new Date().getFullYear();
            document.getElementById('ct_r_no').value = `CT-${yr}-00001`;
        }
    } catch (e) {
        console.error("Error fetching next CT report number:", e);
        const yr = new Date().getFullYear();
        document.getElementById('ct_r_no').value = `CT-${yr}-00001`;
    }
}

// Search patient by Bill No / UHID / OPD / IPD for CT
async function searchCTPatientByBillNo(billNo) {
    if (!billNo || !billNo.trim()) return;
    
    try {
        const res = await fetch(`/api/ris/search-patient?query=${encodeURIComponent(billNo.trim())}`);
        const data = await res.json();
        
        if (data.success && data.patient) {
            const p = data.patient;
            if (p.name) document.getElementById('ct_name').value = p.name;
            if (p.guardian) document.getElementById('ct_guardian').value = p.guardian;
            if (p.ip_no) document.getElementById('ct_ip_no').value = p.ip_no;
            if (p.address) document.getElementById('ct_address').value = p.address;
            if (p.state) document.getElementById('ct_state').value = p.state;
            if (p.room_no) document.getElementById('ct_room_no').value = p.room_no;
            if (p.age) document.getElementById('ct_age').value = p.age;
            if (p.sex) {
                const s = String(p.sex).toLowerCase();
                document.getElementById('ct_sex').value = s.startsWith('f') ? 'Female' : 'Male';
            }
            if (p.contact) document.getElementById('ct_contact').value = p.contact;
            if (p.dept) {
                const deptEl = document.getElementById('ct_dept');
                if ([...deptEl.options].some(o => o.value === p.dept)) deptEl.value = p.dept;
            }
            if (p.ref_by) {
                const refEl = document.getElementById('ct_ref_by');
                if ([...refEl.options].some(o => o.value === p.ref_by)) refEl.value = p.ref_by;
            }
            
            // Set UHID in C.R.No. box
            const uhidVal = p.uhid || p.cr_no || '';
            document.getElementById('ct_cr_no').value = uhidVal;

            // Set Patient From box (OPD or IPD)
            const fromBox = document.getElementById('ct_patient_from');
            if (fromBox) {
                fromBox.value = p.patient_from === 'IPD' ? 'IPD' : 'OPD';
            }
        } else {
            alert(`No patient record found for Bill / Reference No: ${billNo}`);
        }
    } catch (e) {
        console.error("Error searching patient for CT:", e);
    }
}

// Search patient lookup prompt for CT
function searchCTPatientLookup() {
    const billOrCr = document.getElementById('ct_r_no').value || document.getElementById('ct_cr_no').value;
    if (!billOrCr) {
        const val = prompt("Enter Bill No. / UHID / CR No. / Mobile Number:");
        if (val) {
            document.getElementById('ct_r_no').value = val.trim();
            searchCTPatientByBillNo(val.trim());
        }
    } else {
        searchCTPatientByBillNo(billOrCr);
    }
}

// Apply CT Template
function applyCTTemplate(templateKey) {
    if (!templateKey) return;
    const templateText = CT_TEMPLATES[templateKey];
    if (templateText) {
        const editor = document.getElementById('ctFindingsText');
        if (editor.value.trim() && !confirm("Replace current findings text with this CT template?")) {
            return;
        }
        editor.value = templateText;
        pushCTEditorHistory(editor.value);
        editor.focus();
    }
}

// Apply CT Protocol
function applyCTProtocol(protocolKey) {
    if (!protocolKey) return;
    const protocolNames = {
        'NCCT': 'Non-Contrast Computed Tomography (NCCT - Plain)',
        'CECT': 'Contrast Enhanced Computed Tomography (CECT with IV Contrast)',
        'HRCT': 'High Resolution Computed Tomography (HRCT - Thin 1.0mm Collimation)',
        'MULTIPHASE': 'Multiphasic CT (Arterial, Portovenous, and Delayed Phases)',
        'CTA': 'CT Angiography (CTA with Bolus Tracking)',
        '3D_RECON': '3D Volume Rendering & Multiplanar Reconstruction (MPR)'
    };
    const protocolTitle = protocolNames[protocolKey] || protocolKey;
    const editor = document.getElementById('ctFindingsText');
    if (!editor.value.trim()) {
        editor.value = `TECHNIQUE & PROTOCOL:\n- Examination performed using ${protocolTitle}.\n\nFINDINGS:\n-\n\nIMPRESSION:\n-\n\nADVICE:\n-`;
        pushCTEditorHistory(editor.value);
        editor.focus();
    }
}

// Create new CT Report
function newCTReport() {
    if (confirm("Create a new CT Scan report? Current unsaved inputs will be cleared.")) {
        document.getElementById('ct_name').value = '';
        document.getElementById('ct_guardian').value = '';
        document.getElementById('ct_ip_no').value = '';
        document.getElementById('ct_address').value = '';
        document.getElementById('ct_room_no').value = '';
        document.getElementById('ct_age').value = '';
        document.getElementById('ct_sex').value = 'Male';
        document.getElementById('ct_contact').value = '';
        document.getElementById('ct_cr_no').value = '';
        document.getElementById('ct_select_protocol').value = '';
        document.getElementById('ct_select_template').value = '';
        document.getElementById('ctFindingsText').value = '';
        setLiveCTDateTime();
        fetchNextCTReportNo();
        ctEditorHistory = [];
        ctEditorHistoryIndex = -1;
    }
}

// Editor Controls for CT
function clearCTEditor() {
    if (confirm("Clear CT editor findings?")) {
        const editor = document.getElementById('ctFindingsText');
        editor.value = '';
        pushCTEditorHistory('');
    }
}

function undoCTEditor() {
    if (ctEditorHistoryIndex > 0) {
        ctEditorHistoryIndex--;
        document.getElementById('ctFindingsText').value = ctEditorHistory[ctEditorHistoryIndex];
    }
}

function redoCTEditor() {
    if (ctEditorHistoryIndex < ctEditorHistory.length - 1) {
        ctEditorHistoryIndex++;
        document.getElementById('ctFindingsText').value = ctEditorHistory[ctEditorHistoryIndex];
    }
}

function copyCTEditorText() {
    const text = document.getElementById('ctFindingsText').value;
    if (!text) {
        alert("Editor is empty.");
        return;
    }
    navigator.clipboard.writeText(text).then(() => {
        alert("CT findings copied to clipboard!");
    }).catch(() => {
        alert("Could not copy automatically. You can copy using Ctrl+C.");
    });
}

function formatCTEditorBullet() {
    const editor = document.getElementById('ctFindingsText');
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    const selectedText = editor.value.substring(start, end);
    const replacement = selectedText ? selectedText.split('\n').map(l => '• ' + l).join('\n') : '• ';
    editor.setRangeText(replacement, start, end, 'end');
    pushCTEditorHistory(editor.value);
}

function formatCTEditorIndent() {
    const editor = document.getElementById('ctFindingsText');
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    editor.setRangeText('    ', start, end, 'end');
    pushCTEditorHistory(editor.value);
}

function editCTReport() {
    const editor = document.getElementById('ctFindingsText');
    editor.focus();
}

// PACS / DICOM Viewer Hook (Requirement 6)
function viewCTImagesPrompt() {
    const rNo = document.getElementById('ct_r_no').value || 'New Study';
    const patientName = document.getElementById('ct_name').value || 'Selected Patient';
    const crNo = document.getElementById('ct_cr_no').value || 'N/A';
    alert(`PACS / DICOM Web Viewer\n\nStudy: ${rNo}\nPatient: ${patientName} (UHID: ${crNo})\nModality: Computed Tomography (CT)\n\nSystem Note: The CT console is PACS-ready. Web viewer hook is prepared for Orthanc / DCM4CHEE DICOM PACS server connection.`);
}

// Save CT Report
async function saveCTReport() {
    const r_no = document.getElementById('ct_r_no').value;
    const name = document.getElementById('ct_name').value.trim();
    const findings = document.getElementById('ctFindingsText').value.trim();
    
    if (!r_no) {
        alert("Report Number (R. No.) is missing.");
        return;
    }
    if (!name) {
        alert("Please enter patient name before saving.");
        document.getElementById('ct_name').focus();
        return;
    }
    if (!findings) {
        alert("CT findings cannot be empty.");
        document.getElementById('ctFindingsText').focus();
        return;
    }

    const templateSelect = document.getElementById('ct_select_template');
    const selectedText = templateSelect.options[templateSelect.selectedIndex]?.text;
    const studyName = (selectedText && selectedText !== 'Select Template / Study') ? selectedText : 'CT Scan Examination';
    const protocolVal = document.getElementById('ct_select_protocol').value || '';
    
    // Parse clinical history, impression, advice from findings if formatted
    let clinicalHistory = '';
    if (findings.includes('CLINICAL HISTORY:')) {
        const after = findings.split('CLINICAL HISTORY:')[1];
        clinicalHistory = after.split('\n\n')[0].trim();
    }
    let impression = '';
    if (findings.includes('IMPRESSION:')) {
        const afterImp = findings.split('IMPRESSION:')[1];
        impression = (afterImp.includes('ADVICE:') ? afterImp.split('ADVICE:')[0] : afterImp).trim();
    }
    let advice = '';
    if (findings.includes('ADVICE:')) {
        advice = findings.split('ADVICE:')[1].trim();
    }

    const payload = {
        report_no: r_no,
        modality: 'CT',
        patient_from: document.getElementById('ct_patient_from').value,
        cr_no: document.getElementById('ct_cr_no').value,
        uhid: document.getElementById('ct_cr_no').value,
        report_date: document.getElementById('ct_date').value,
        report_time: document.getElementById('ct_time').value,
        patient_name: name,
        guardian_name: document.getElementById('ct_guardian').value,
        ip_no: document.getElementById('ct_ip_no').value,
        address: document.getElementById('ct_address').value,
        state: document.getElementById('ct_state').value,
        room_no: document.getElementById('ct_room_no').value,
        age: document.getElementById('ct_age').value,
        sex: document.getElementById('ct_sex').value,
        contact: document.getElementById('ct_contact').value,
        source: document.getElementById('ct_source').value,
        ref_by: document.getElementById('ct_ref_by').value,
        dept: document.getElementById('ct_dept').value,
        cons_by: document.getElementById('ct_cons_by').value,
        study_name: studyName,
        group_name: 'Computed Tomography (CT)',
        findings: findings,
        impression: impression,
        clinical_history: clinicalHistory,
        protocol: protocolVal,
        advice: advice,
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
            alert(`CT Scan Report [${r_no}] saved successfully!`);
        } else {
            alert(`Failed to save report: ${result.message}`);
        }
    } catch (e) {
        console.error("Save CT report error:", e);
        alert("Network or server error occurred while saving report.");
    }
}

// Print Current CT Report
function printCurrentCTReport() {
    const r_no = document.getElementById('ct_r_no').value;
    const name = document.getElementById('ct_name').value;
    const date = document.getElementById('ct_date').value;
    const time = document.getElementById('ct_time').value;
    const age = document.getElementById('ct_age').value;
    const sex = document.getElementById('ct_sex').value;
    const guardian = document.getElementById('ct_guardian').value;
    const cr_no = document.getElementById('ct_cr_no').value;
    const ip_no = document.getElementById('ct_ip_no').value;
    const ref_by = document.getElementById('ct_ref_by').value;
    const dept = document.getElementById('ct_dept').value;
    const cons_by = document.getElementById('ct_cons_by').value;
    const templateSelect = document.getElementById('ct_select_template');
    const selectedText = templateSelect.options[templateSelect.selectedIndex]?.text;
    const studyName = (selectedText && selectedText !== 'Select Template / Study') ? selectedText : 'COMPUTED TOMOGRAPHY (CT SCAN) REPORT';
    const findings = document.getElementById('ctFindingsText').value;

    if (!name || !findings) {
        alert("Please ensure patient name and CT findings are entered before printing.");
        return;
    }

    const printWin = window.open('', '_blank', 'width=850,height=950');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>CT Report - ${r_no}</title>
            <style>
                body {
                    font-family: Cambria, Georgia, "Times New Roman", serif;
                    padding: 24px;
                    color: #111;
                    font-size: 13px;
                }
                .hospital-header {
                    text-align: center;
                    border-bottom: 2px solid #ed6c02;
                    padding-bottom: 8px;
                    margin-bottom: 14px;
                }
                .hospital-title {
                    font-size: 20px;
                    font-weight: bold;
                    color: #1a4980;
                    text-transform: uppercase;
                }
                .dept-title {
                    font-size: 14px;
                    font-weight: bold;
                    color: #ed6c02;
                    margin-top: 3px;
                }
                .report-study-title {
                    font-size: 13px;
                    font-weight: bold;
                    color: #333;
                    text-align: center;
                    margin-top: 5px;
                    text-decoration: underline;
                }
                .patient-table {
                    width: 100%;
                    border-collapse: collapse;
                    margin-bottom: 14px;
                    border: 1px solid #ddd;
                }
                .patient-table td {
                    padding: 4px 8px;
                    vertical-align: top;
                    font-size: 12.5px;
                }
                .patient-table .label {
                    font-weight: bold;
                    color: #333;
                    width: 15%;
                    background: #f7f9fa;
                }
                .findings-area {
                    margin-top: 15px;
                    min-height: 480px;
                    white-space: pre-wrap;
                    line-height: 1.55;
                    font-size: 13px;
                    font-family: Cambria, Georgia, "Times New Roman", serif;
                }
                .signature-area {
                    margin-top: 40px;
                    display: flex;
                    justify-content: space-between;
                    border-top: 1px solid #ccc;
                    padding-top: 15px;
                }
                .sig-box {
                    text-align: center;
                    width: 260px;
                }
                @media print {
                    body { padding: 0; }
                }
            </style>
        </head>
        <body>
            <div class="hospital-header">
                <div class="hospital-title">City General Hospital & Research Centre</div>
                <div class="dept-title">DEPARTMENT OF RADIODIAGNOSIS & COMPUTED TOMOGRAPHY (CT SCAN)</div>
                <div class="report-study-title">${studyName}</div>
            </div>

            <table class="patient-table">
                <tr>
                    <td class="label">R. No.:</td>
                    <td style="font-weight: bold; color: #ed6c02;">${r_no}</td>
                    <td class="label">Date / Time:</td>
                    <td>${date} ${time}</td>
                </tr>
                <tr>
                    <td class="label">Patient Name:</td>
                    <td style="font-weight: bold;">${name}</td>
                    <td class="label">Age / Sex:</td>
                    <td>${age ? age + ' Y' : ''} / ${sex || ''}</td>
                </tr>
                <tr>
                    <td class="label">Guardian:</td>
                    <td>${guardian || '-'}</td>
                    <td class="label">C.R. / UHID:</td>
                    <td>${cr_no || '-'}</td>
                </tr>
                <tr>
                    <td class="label">I.P. No.:</td>
                    <td>${ip_no || '-'}</td>
                    <td class="label">Department:</td>
                    <td>${dept || '-'}</td>
                </tr>
                <tr>
                    <td class="label">Ref. By:</td>
                    <td>${ref_by || '-'}</td>
                    <td class="label">Consultant:</td>
                    <td>${cons_by || '-'}</td>
                </tr>
            </table>

            <hr style="border: 0.5px solid #aaa; margin: 8px 0 14px 0;">

            <div class="findings-area">${findings.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>

            <div class="signature-area">
                <div class="sig-box">
                    <br><br>
                    <strong>CT Technologist</strong>
                </div>
                <div class="sig-box">
                    <br><br>
                    <strong>${cons_by || 'Dr. Sanjay Patel'}</strong><br>
                    <span style="font-size: 11px; color: #555;">MD (Radiodiagnosis), Consultant Radiologist</span>
                </div>
            </div>

            <script>
                window.onload = function() {
                    window.print();
                };
            </script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// ========================================================
// MAGNETIC RESONANCE IMAGING (MRI) REPORT SYSTEM
// ========================================================

const MRI_TEMPLATES = {
    'MRI_BRAIN_NORMAL': `EXAMINATION: MAGNETIC RESONANCE IMAGING (MRI) OF BRAIN (PLAIN STUDY)

CLINICAL HISTORY: Headache / Dizziness / Episodic vertigo / Screening evaluation.

TECHNIQUE & PROTOCOL:
- Multiplanar, multisequence MRI of the brain performed on high-field system.
- Sequences obtained:
  * Axial T1 WI, T2 WI, FLAIR, and Gradient Echo (GRE) / SWI
  * Sagittal T1 WI
  * Coronal T2 WI
  * Diffusion Weighted Imaging (DWI) with ADC maps

FINDINGS:
- Cerebral Hemispheres: Bilateral cerebral hemispheres show normal gyral and sulcal patterns.
- Gray-White Differentiation: Normal gray-white matter differentiation is preserved across both hemispheres.
- Ventricular System: Lateral, third, and fourth ventricles are normal in size, shape, and configuration with no evidence of hydrocephalus or midline shift.
- Basal Ganglia & Thalami: Bilateral basal ganglia, internal capsules, and thalami reveal normal signal characteristics on all pulse sequences.
- Posterior Fossa: Brainstem (midbrain, pons, medulla) and cerebellum appear unremarkable with normal fourth ventricle.
- Diffusion Imaging: DWI and ADC maps show no areas of restricted diffusion to suggest acute or hyperacute ischemic infarct.
- Susceptibility: GRE/SWI sequences reveal no focal areas of blooming / signal drop to suggest acute hemorrhage or cavernoma.
- Sella & Pituitary: Sellar and parasellar regions are unremarkable with normal pituitary gland.
- Cranio-vertebral Junction: Normal; cerebellar tonsils lie well above the level of the foramen magnum.
- Major Intracranial Vessels: Major intracranial flow voids of Circle of Willis are maintained.
- Paranasal Sinuses & Orbits: Visualized paranasal sinuses and orbits are grossly unremarkable.

IMPRESSION:
NORMAL MRI STUDY OF THE BRAIN.
NO EVIDENCE OF ACUTE INFARCT, INTRACRANIAL HEMORRHAGE, SPACE OCCUPYING LESION, OR MASS EFFECT.

ADVICE:
Clinical correlation.`,

    'MRI_BRAIN_STROKE_ISCHEMIA': `EXAMINATION: MRI BRAIN WITH DIFFUSION WEIGHTED IMAGING (DWI) - STROKE PROTOCOL

CLINICAL HISTORY: Sudden onset focal neurological deficit / Right-sided hemiparesis / Dysarthria / Acute CVA evaluation.

TECHNIQUE & PROTOCOL:
- Dedicated acute stroke MRI protocol: Axial DWI (b=0, b=1000) with calculated ADC maps, Axial FLAIR, T2 WI, T1 WI, and GRE.

FINDINGS:
- Diffusion Restriction:
  * Well-defined area of bright signal hyperintensity is noted on Diffusion Weighted Imaging (DWI, b=1000) in the left middle cerebral artery (MCA) vascular territory (involving left fronto-parietal cortex and subcortical white matter).
  * Corresponding low signal / hypointensity confirmed on ADC map, consistent with true cytotoxic edema / acute cellular swelling.
- Conventional Sequences:
  * Subtle mild hyperintensity on T2/FLAIR sequences in the corresponding area with effacement of overlying cortical sulci.
  * No significant hemorrhagic transformation seen on Gradient Echo (GRE / SWI) sequence.
- Mass Effect: Mild local mass effect with partial compression of the left lateral ventricle anterior horn; no gross midline shift.
- Other Parenchyma: Right cerebral hemisphere, bilateral thalami, and brainstem appear normal.
- Periventricular White Matter: Mild age-related deep white matter ischemic demyelination changes (Fazekas Grade 1).
- Basilar & Carotid Flow Voids: Present; normal intracranial vascular flow signals.

IMPRESSION:
ACUTE NON-HEMORRHAGIC ISCHEMIC INFARCT INVOLVING THE LEFT MCA TERRITORY (FRONTO-PARIETAL CORTEX & SUBCORTICAL WHITE MATTER).
RESTRICTED DIFFUSION ON DWI/ADC CONFIRMS CYTOTOXIC EDEMA. NO EVIDENCE OF ACUTE INTRACRANIAL HEMORRHAGE.

ADVICE:
Immediate Neurology review, stroke unit admission, and emergency management. Follow-up Carotid Doppler & MR Angiography recommended.`,

    'MRI_BRAIN_CONTRAST_TUMOR': `EXAMINATION: CONTRAST ENHANCED MRI OF THE BRAIN

CLINICAL HISTORY: Progressive headache / Seizures / Papilledema / Suspected intracranial mass lesion.

TECHNIQUE & PROTOCOL:
- Multiplanar MRI brain performed before and after intravenous administration of 0.1 mmol/kg Gadolinium-DTPA contrast.
- Pre-contrast: T1, T2, FLAIR, DWI, GRE.
- Post-contrast: Volumetric T1 Fat-Suppressed axial, coronal, and sagittal sequences.

FINDINGS:
- Focal Lesion:
  * Well-defined to lobulated intra-axial focal lesion noted in the right temporal lobe, measuring approximately 3.4 x 2.8 x 3.1 cm.
  * The lesion is hypointense on T1 WI, heterogeneously hyperintense on T2 WI and FLAIR.
  * Significant perilesional vasogenic edema is seen extending into the adjacent temporal and parietal white matter with finger-like projections.
- Post-Contrast Enhancement:
  * Administration of IV Gadolinium reveals prominent heterogeneous nodular / peripheral ring-like enhancement with central non-enhancing necrotic / cystic component.
- Mass Effect:
  * Causes compression of the temporal horn of the right lateral ventricle.
  * Midline shift of approximately 4.5 mm towards the left side.
  * No transtentorial or uncal herniation at present.
- Surrounding Structures:
  * Rest of the bilateral cerebral and cerebellar hemispheres appear normal.
  * Major intracranial vascular structures are intact with no encasement.

IMPRESSION:
HETEROGENEOUSLY ENHANCING RIGHT TEMPORAL INTRA-AXIAL MASS LESION WITH CENTRAL NECROSIS, SURROUNDING VASOGENIC EDEMA, AND MILD MIDLINE SHIFT.
FEATURES ARE STRONGLY SUSPICIOUS OF HIGH-GRADE GLIOMA (GLIOBLASTOMA) VS SOLITARY METASTASIS.

ADVICE:
Urgent Neurosurgery consultation, MR Spectroscopy (MRS) / Perfusion MRI, and histopathological evaluation.`,

    'MRI_CERVICAL_SPINE': `EXAMINATION: MRI OF THE CERVICAL SPINE

CLINICAL HISTORY: Neck pain radiating to bilateral upper limbs / Paresthesias / Cervical radiculopathy.

TECHNIQUE & PROTOCOL:
- Sagittal T1 WI, Sagittal T2 WI, Sagittal STIR, and thin-slice Axial T2 WI through the cervical disc spaces (C2 through D1).

FINDINGS:
- Alignment: Cervical lordosis is straightened, likely secondary to paraspinal muscle spasm. No spondylolisthesis.
- Vertebral Bodies: Normal vertebral body height and marrow signal on T1 and T2 sequences. No collapse, wedging, or bone marrow edema.
- Intervertebral Discs:
  * C3-C4: Mild diffuse disc bulge without significant canal or exit foraminal narrowing.
  * C4-C5: Posterior diffuse disc bulge causing minimal indentation on anterior thecal sac; exit foramina are patent.
  * C5-C6: Broad-based posterior disc-osteophyte complex with left paracentral protrusion measuring ~3.2 mm. It indents the anterior thecal sac and causes moderate left neural foraminal narrowing with impingement of traversing left C6 nerve root.
  * C6-C7: Mild posterior disc bulge with bilateral uncovertebral arthrosis; mild bilateral exit foraminal compromise.
  * C7-D1: Disc height and signal intensity are preserved.
- Spinal Cord: Cervical spinal cord is normal in caliber, contour, and intrinsic signal intensity. No cord edema, myelomalacia, or syrinx.
- Canal Diameter: The AP diameter of the osseous spinal canal at C5-C6 is mildly reduced (~10.5 mm); no compressive myelopathy.
- Paraspinal Soft Tissues: Unremarkable.

IMPRESSION:
CERVICAL SPONDYLOSIS WITH C5-C6 POSTERIOR PARACENTRAL DISC HERNIATION PRODUCING LEFT NEURAL FORAMINAL STENOSIS AND LEFT C6 NERVE ROOT IMPINGEMENT.
NO INTRINIC SPINAL CORD SIGNAL ABNORMALITY OR MYELOMALACIA.

ADVICE:
Orthopaedic / Spine Specialist consultation and conservative physical therapy.`,

    'MRI_LS_SPINE': `EXAMINATION: MRI OF THE LUMBO-SACRAL (LS) SPINE

CLINICAL HISTORY: Chronic low back pain with radiculopathy radiating down left leg (L5-S1 dermatome) / Sciatica.

TECHNIQUE & PROTOCOL:
- Sagittal T1 WI, T2 WI, STIR, and dedicated high-resolution Axial T2 WI angled along the intervertebral disc planes (L1-S1).

FINDINGS:
- Alignment: Normal lumbar lordosis is preserved. Vertebral bodies show normal alignment without listhesis.
- Vertebral Bodies: Vertebral body heights and marrow signals are preserved. No compression fracture or destructive bone lesion.
- Intervertebral Discs:
  * L1-L2 & L2-L3: Normal disc height and hydration signal. Posterior margins are concave; neural exit foramina are patent.
  * L3-L4: Mild symmetric disc bulge. Bilateral exiting and traversing nerve roots are free.
  * L4-L5: Diffuse posterior disc bulge with bilateral ligamentum flavum thickening causing mild anterior thecal sac indentation and bilateral lateral recess narrowing.
  * L5-S1: Marked desiccation (loss of T2 hyperintensity) with intervertebral disc height reduction. Large posterior and left paracentral / extruded disc herniation noted, extending into the left lateral recess and impinging upon the traversing left S1 nerve root. Associated annular tear seen as high-intensity zone (HIZ) on T2/STIR.
- Spinal Canal: AP diameter of the central spinal canal is adequate at all other levels.
- Conus Medullaris: Conus terminates normally at the L1-L2 interspace with normal signal. Cauda equina nerve roots are normal in distribution.
- Sacroiliac & Facet Joints: Mild bilateral facet arthropathy noted at L4-L5 and L5-S1.
- Pre- and Paravertebral Tissues: Unremarkable.

IMPRESSION:
1. L5-S1 POSTERIOR AND LEFT PARACENTRAL EXTRUDED DISC HERNIATION WITH MARKED COMPRESSION OF THE TRAVERSING LEFT S1 NERVE ROOT AND ASSOCIATED ANNULAR TEAR.
2. L4-L5 DIFFUSE DISC BULGE WITH MILD CANAL & LATERAL RECESS NARROWING.
3. CONUS MEDULLARIS AND CAUDA EQUINA APPEAR UNREMARKABLE.

ADVICE:
Spine Surgery / Neurosurgery consultation.`,

    'MRI_DORSAL_SPINE': `EXAMINATION: MRI OF THE DORSAL / THORACIC SPINE

CLINICAL HISTORY: Upper backache / Mid-thoracic tenderness / Lower limb weakness / Suspected Koch's spine vs myelopathy.

TECHNIQUE & PROTOCOL:
- Sagittal T1 WI, Sagittal T2 WI, Sagittal STIR, and targeted Axial T2 WI from D1 through D12 vertebrae.

FINDINGS:
- Alignment: Normal thoracic kyphosis is maintained. No vertebral subluxation or dislocation.
- Vertebrae & Discs:
  * Vertebral body contours and heights are preserved throughout the thoracic spine.
  * Normal T1 and T2 marrow signal pattern; no focal destructive bone erosion, pathological collapse, or marrow edema on STIR.
  * D6-D7 and D7-D8 intervertebral discs show mild dehydration with tiny central disc bulges without thecal sac or cord compression.
  * No evidence of prevertebral, paravertebral, or anterior epidural soft tissue collection / abscess (No Koch's spine).
- Thoracic Spinal Cord:
  * Dorsal cord shows normal caliber, contour, and signal intensity throughout its length.
  * No focal hyperintensity on T2/STIR sequences to suggest demyelinating plaque (MS), transverse myelitis, or cord ischemia.
- Posterior Elements: Laminae, spinous processes, and costovertebral joints appear normal.

IMPRESSION:
NORMAL MRI STUDY OF THE DORSAL SPINE.
NO EVIDENCE OF INFECTIVE SPONDYLODISCITIS (POTT'S SPINE), COMPRESSIVE MYELOPATHY, OR INTRINIC CORD LESION.

ADVICE:
Clinical correlation and conservative management.`,

    'MRI_KNEE_JOINT': `EXAMINATION: HIGH RESOLUTION MRI OF THE KNEE JOINT

CLINICAL HISTORY: Twisting injury to knee during sports / Joint pain / Swelling / Locking sensation.

TECHNIQUE & PROTOCOL:
- High-resolution dedicated knee coil imaging:
  * Sagittal Proton Density Fat-Suppressed (PDFS) & T2 WI
  * Coronal PDFS, T1 WI, and T2 WI
  * Axial PDFS

FINDINGS:
- Menisci:
  * Medial Meniscus: Linear hyperintense signal on PD and T2 images traversing the posterior horn and reaching both superior and inferior articular surfaces, consistent with a complex / horizontal cleavage tear. Body and anterior horn appear intact.
  * Lateral Meniscus: Normal size, triangular configuration, and homogeneous low signal on all sequences without tear.
- Cruciate Ligaments:
  * Anterior Cruciate Ligament (ACL): Continuity of fibers is disrupted with abnormal high T2/PDFS signal, fiber discontinuity, and laxity, consistent with a Complete / High-Grade ACL Tear.
  * Posterior Cruciate Ligament (PCL): Normal contour, uniform low signal, and continuous fiber orientation without tear.
- Collateral Ligaments:
  * Medial Collateral Ligament (MCL): Surrounding soft tissue edema noted; fibers are stretched with mild hyperintensity, consistent with Grade I sprain.
  * Lateral Collateral Ligament (LCL) Complex: Intact with normal signal and continuity.
- Extensor Mechanism: Quadriceps tendon, patellar tendon, and patellar retinacula are intact.
- Articular Cartilage: Mild chondromalacia patellae (Grade I); femorotibial joint cartilage is preserved.
- Bone & Marrow: Bone contusions / trabecular microfractures noted involving the lateral femoral condyle and posterior lateral tibial plateau (pivot shift contusion pattern).
- Joint Effusion: Moderate joint effusion with fluid extending into the suprapatellar bursa.

IMPRESSION:
1. COMPLETE / HIGH-GRADE ANTERIOR CRUCIATE LIGAMENT (ACL) TEAR.
2. POSTERIOR HORN MEDIAL MENISCAL TEAR.
3. TYPICAL PIVOT-SHIFT BONE CONTUSIONS INVOLVING LATERAL FEMORAL CONDYLE AND TIBIAL PLATEAU.
4. GRADE I MCL SPRAIN WITH MODERATE JOINT EFFUSION.

ADVICE:
Orthopaedic / Arthroscopy consultation.`,

    'MRI_SHOULDER_JOINT': `EXAMINATION: HIGH RESOLUTION MRI OF THE SHOULDER JOINT

CLINICAL HISTORY: Chronic shoulder pain / Inability to abduct arm / Suspected rotator cuff tear.

TECHNIQUE & PROTOCOL:
- Dedicated shoulder coil multiplanar sequences: Coronal oblique PDFS & T1 WI, Sagittal oblique T2 WI & PDFS, and Axial PDFS.

FINDINGS:
- Rotator Cuff Tendons:
  * Supraspinatus Tendon: Disruption of fibers noted at the insertional footprint on greater tuberosity measuring ~1.2 cm in AP dimension with retraction of tendon edge by ~0.8 cm, compatible with a Full-Thickness Tear.
  * Infraspinatus Tendon: Mild tendinosis with intrasubstance PDFS hyperintensity; no full-thickness tear.
  * Subscapularis Tendon: Normal course, low signal intensity, and intact insertion on lesser tuberosity.
  * Teres Minor: Intact with normal signal.
- Long Head of Biceps Tendon: Centrally located within the bicipital groove with mild fluid in biceps tendon sheath; tendon fibers are intact.
- Glenoid Labrum: Normal triangular low signal intensity; no SLAP lesion or Bankart tear identified.
- Acromioclavicular (AC) Joint: Mild hypertrophic arthrosis with inferior osteophytic projection causing mild subacromial space narrowing.
- Subacromial-Subdeltoid Bursa: Fluid distension noted, indicative of subacromial-subdeltoid bursitis.
- Glenohumeral Articular Cartilage: Preserved with no significant joint effusion.

IMPRESSION:
1. FULL-THICKNESS SUPRASPINATUS TENDON TEAR WITH MILD TENDON RETRACTION.
2. ASSOCIATED SUBACROMIAL-SUBDELTOID BURSITIS AND AC JOINT HYPERTROPHIC ARTHROSIS.
3. INFRASPINATUS, SUBSCAPULARIS, BICEPS TENDON, AND GLENOID LABRUM ARE INTACT.

ADVICE:
Orthopaedic review for rotator cuff repair / management.`,

    'MRI_MRCP_BILIARY': `EXAMINATION: MR CHOLANGIOPANCREATOGRAPHY (MRCP)

CLINICAL HISTORY: Obstructive jaundice / Epigastric pain / Suspected choledocholithiasis vs stricture.

TECHNIQUE & PROTOCOL:
- Dedicated high-field MRCP: Thin-slice multislice heavily T2-weighted breath-hold coronal and axial images, followed by 3D thick-slab radial MRCP reconstruction projections. Additional Axial T1, T2, and Fat-Suppressed sequences through the upper abdomen.

FINDINGS:
- Intrahepatic Biliary Radicles (IHBR): Moderate dilatation of bilateral intrahepatic biliary ducts is noted.
- Common Hepatic Duct (CHD): Dilated, measuring approximately 11.2 mm in diameter.
- Common Bile Duct (CBD):
  * Dilated in its upper and mid portions (maximum caliber: ~12.5 mm).
  * A well-defined round to oval signal void / filling defect measuring ~8.5 x 7.0 mm is identified in the distal intrapancreatic portion of the CBD with abrupt cutoff.
  * No shoulder or irregular stricture around the distal CBD cutoff.
- Gall Bladder: Distended with thin walls. Multiple small intraluminal calculi / sludge noted within the body and fundus.
- Pancreatic Duct (MPD): Main pancreatic duct is smooth, non-dilated, measuring ~2.2 mm in the pancreatic body; no intraductal stone or stricture.
- Pancreas: Normal parenchymal size and signal intensity throughout head, body, and tail.
- Liver & Spleen: Normal liver parenchymal signal; portal vein is patent. Spleen appears normal.

IMPRESSION:
1. DISTAL COMMON BILE DUCT (CBD) CALCULUS (CHOLEDOCHOLITHIASIS) CAUSING UPSTREAM CBD, CHD, AND MODERATE BILATERAL INTRAHEPATIC BILIARY DILATATION.
2. CHOLELITHIASIS.
3. NORMAL UNREMARKABLE MAIN PANCREATIC DUCT (MPD).

ADVICE:
Gastroenterology / GI Surgery review for ERCP and stone extraction.`,

    'MRI_PELVIS_UTERUS_ADNEXA': `EXAMINATION: HIGH RESOLUTION MRI OF THE FEMALE PELVIS

CLINICAL HISTORY: Menorrhagia / Pelvic pain / Dysmenorrhea / Fibroid uterus vs adenomyosis evaluation.

TECHNIQUE & PROTOCOL:
- Multiplanar pelvic MRI: Sagittal T2, Axial T1, Axial T2 High-Res (thin 3mm), Coronal T2, and Axial PDFS sequences.

FINDINGS:
- Uterus:
  * Uterus is anteverted, enlarged in size, measuring approx. 11.4 x 6.8 x 7.5 cm.
  * Myometrium: Multiple well-defined, round, intramural and subserosal hypointense lesions on T2 WI noted in the anterior and posterior uterine body, largest measuring 4.2 x 3.8 cm in posterior myometrium, consistent with Uterine Leiomyomas (Fibroids).
  * Junctional Zone (JZ): Diffusely thickened measuring up to 14.5 mm (normal < 12 mm) with tiny hyperintense foci on T2, consistent with Adenomyosis.
- Endometrium: Central, regular, measuring approx. 7.5 mm in thickness with intact junctional zone interface.
- Cervix: Normal zonal anatomy; Nabothian cysts noted.
- Bilateral Ovaries:
  * Right Ovary: Normal in size and follicular pattern.
  * Left Ovary: Normal size and stroma. No complex adnexal mass, dermoid, or endometrioma.
- Pouch of Douglas: Clear with no free fluid or peritoneal deposits.
- Urinary Bladder & Rectum: Normal wall thickness; clean intervening fat planes.

IMPRESSION:
1. ENLARGED UTERUS WITH MULTIPLE UTERINE LEIOMYOMAS (FIBROIDS) - LARGEST POSTERIOR INTRAMURAL/SUBSEROSAL FIBROID MEASURING ~4.2 CM.
2. DIFFUSE UTERINE ADENOMYOSIS.
3. BILATERAL OVARIES AND ADNEXAL REGIONS ARE UNREMARKABLE.

ADVICE:
Gynaecology consultation.`,

    'MRI_HIP_AVN': `EXAMINATION: MRI OF BILATERAL HIP JOINTS (AVN PROTOCOL)

CLINICAL HISTORY: Bilateral groin pain / History of steroid usage / Suspected Avascular Necrosis (AVN).

TECHNIQUE & PROTOCOL:
- High-resolution bilateral hip protocol: Coronal T1 WI, Coronal PDFS / STIR, Coronal T2 WI, Axial T1 & PDFS, and Sagittal T2 WI.

FINDINGS:
- Right Femoral Head:
  * Demonstrates a well-defined serpentine / geographic line of low signal on T1 WI and a classic "double-line sign" on T2/PDFS (inner hyperintense hyperemic granulation tissue and outer hypointense sclerotic rim) in the anterosuperior weight-bearing subchondral region.
  * Extent of involvement: ~25% of the femoral head volume.
  * Femoral head articular contour is smooth and spherical with NO evidence of subchondral collapse, crescent sign, or flattening (Ficat & Arlet Stage II AVN).
- Left Femoral Head:
  * Smooth, spherical contour with normal, uniform T1 and T2 marrow signal intensity. No geographic lesion, edema, or AVN.
- Acetabula: Bilateral acetabular articular cartilage and subchondral bone appear unremarkable.
- Joint Spaces & Synovium: Mild reactive effusion in right hip joint. Left hip joint is clear.
- Surrounding Musculature: Gluteal muscles and abductors appear symmetrical with no tears.

IMPRESSION:
1. AVASCULAR NECROSIS (AVN) OF THE RIGHT FEMORAL HEAD (FICAT & ARLET STAGE II - PRE-COLLAPSE STAGE).
2. NORMAL LEFT FEMORAL HEAD WITH NO EVIDENCE OF AVASCULAR NECROSIS.

ADVICE:
Orthopaedic consultation for early hip-preservation management (Core decompression vs medical therapy).`,

    'MRI_SI_JOINTS_ANKYLOSING': `EXAMINATION: HIGH RESOLUTION MRI OF SACROILIAC (SI) JOINTS

CLINICAL HISTORY: Inflammatory lower back / buttock pain / Morning stiffness / HLA-B27 positive / Suspected Ankylosing Spondylitis.

TECHNIQUE & PROTOCOL:
- Dedicated sacroiliac joint protocol: Coronal oblique (parallel to long axis of sacrum) T1 WI, T2 WI, and STIR / PDFS sequences, plus Axial oblique T1 & STIR.

FINDINGS:
- Bone Marrow Edema (Active Sacroiliitis):
  * Prominent subchondral bone marrow edema / high signal intensity noted on STIR/PDFS sequences involving the iliac and sacral margins of the bilateral sacroiliac joints (right > left).
- Structural Changes:
  * Subchondral sclerosis (low signal on T1 and T2) noted along bilateral iliac articular margins.
  * Subchondral cortical bone erosions noted in the cartilaginous compartment of both SI joints.
  * No bony ankylosis or bridging osteophytes noted across the joint spaces.
- Joint Space & Synovium: Joint spaces are preserved with mild synovial hyperintensity on STIR.
- Surrounding Soft Tissues: Piriformis and iliopsoas muscles are normal bilaterally.

IMPRESSION:
BILATERAL ACTIVE SACROILIITIS WITH MARKED SUBCHONDRAL BONE MARROW EDEMA AND EROSIONS (ASAS CRITERIA POSITIVE).
FEATURES ARE CONSISTENT WITH AXIAL SPONDYLOARTHRITIS / ANKYLOSING SPONDYLITIS.

ADVICE:
Rheumatology consultation and initiation of therapy.`
};

// Undo / Redo history stack for MRI findings editor
let mriEditorHistory = [];
let mriEditorHistoryIndex = -1;

function pushMRIEditorHistory(text) {
    if (mriEditorHistory[mriEditorHistoryIndex] === text) return;
    mriEditorHistory = mriEditorHistory.slice(0, mriEditorHistoryIndex + 1);
    mriEditorHistory.push(text);
    mriEditorHistoryIndex = mriEditorHistory.length - 1;
}

// Open MRI Report Window
async function openMRIReportWindow() {
    closeAllRISWindows();
    const modal = document.getElementById('mriReportWindow');
    if (!modal) return;
    
    if (window.HimsWindowManager) {
        window.HimsWindowManager.open('mriReportWindow', { defaultWidth: 980, defaultHeight: 600, title: 'MRI Report', showTabBar: false, showControls: false });
        const existingTabBar = document.getElementById('himsWindowTabBar');
        if (existingTabBar) existingTabBar.remove();
    } else {
        modal.style.display = 'flex';
    }
    setLiveMRIDateTime();

    const rNoInput = document.getElementById('mri_r_no');
    if (rNoInput && !rNoInput.value) {
        await fetchNextMRIReportNo();
    }

    const editor = document.getElementById('mriFindingsText');
    if (editor) {
        editor.addEventListener('input', () => {
            pushMRIEditorHistory(editor.value);
        });
        if (mriEditorHistory.length === 0) {
            pushMRIEditorHistory(editor.value);
        }
    }
}

// Close MRI Report Window
function closeMRIReportWindow() {
    if (window.HimsWindowManager) window.HimsWindowManager.close('mriReportWindow');
    if (window.HimsPageStateManager) window.HimsPageStateManager.trackModalClose('mriReportWindow');
    const modal = document.getElementById('mriReportWindow');
    if (modal) {
        modal.style.display = 'none';
    }
}

// Set live date and time for MRI (in global DD-MM-YYYY format)
function setLiveMRIDateTime() {
    const now = new Date();
    const d = String(now.getDate()).padStart(2, '0');
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const y = now.getFullYear();
    const dateFormatted = `${d}-${m}-${y}`;
    
    let hours = now.getHours();
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    const timeFormatted = `${String(hours).padStart(2, '0')}:${minutes} ${ampm}`;
    
    const dateInput = document.getElementById('mri_date');
    const timeInput = document.getElementById('mri_time');
    if (dateInput) dateInput.value = dateFormatted;
    if (timeInput) timeInput.value = timeFormatted;
}

// Fetch Next MRI Report Number (MRI-YYYY-XXXXX)
async function fetchNextMRIReportNo() {
    try {
        const res = await fetch('/api/ris/next-report-no?modality=MRI');
        const data = await res.json();
        if (data.success && data.report_no) {
            document.getElementById('mri_r_no').value = data.report_no;
        } else {
            const yr = new Date().getFullYear();
            document.getElementById('mri_r_no').value = `MRI-${yr}-00001`;
        }
    } catch (e) {
        console.error("Error fetching next MRI report number:", e);
        const yr = new Date().getFullYear();
        document.getElementById('mri_r_no').value = `MRI-${yr}-00001`;
    }
}

// Search patient by Bill No / UHID / OPD / IPD for MRI
async function searchMRIPatientByBillNo(billNo) {
    if (!billNo || !billNo.trim()) return;
    
    try {
        const res = await fetch(`/api/ris/search-patient?query=${encodeURIComponent(billNo.trim())}`);
        const data = await res.json();
        
        if (data.success && data.patient) {
            const p = data.patient;
            if (p.name) document.getElementById('mri_name').value = p.name;
            if (p.guardian) document.getElementById('mri_guardian').value = p.guardian;
            if (p.ip_no) document.getElementById('mri_ip_no').value = p.ip_no;
            if (p.address) document.getElementById('mri_address').value = p.address;
            if (p.state) document.getElementById('mri_state').value = p.state;
            if (p.room_no) document.getElementById('mri_room_no').value = p.room_no;
            if (p.age) document.getElementById('mri_age').value = p.age;
            if (p.sex) {
                const s = String(p.sex).toLowerCase();
                document.getElementById('mri_sex').value = s.startsWith('f') ? 'Female' : 'Male';
            }
            if (p.contact) document.getElementById('mri_contact').value = p.contact;
            if (p.dept) {
                const deptEl = document.getElementById('mri_dept');
                if ([...deptEl.options].some(o => o.value === p.dept)) deptEl.value = p.dept;
            }
            if (p.ref_by) {
                const refEl = document.getElementById('mri_ref_by');
                if ([...refEl.options].some(o => o.value === p.ref_by)) refEl.value = p.ref_by;
            }
            
            // Set UHID in C.R.No. box
            const uhidVal = p.uhid || p.cr_no || '';
            document.getElementById('mri_cr_no').value = uhidVal;

            // Set Patient From box (OPD or IPD)
            const fromBox = document.getElementById('mri_patient_from');
            if (fromBox) {
                fromBox.value = p.patient_from === 'IPD' ? 'IPD' : 'OPD';
            }
        } else {
            alert(`No patient record found for Bill / Reference No: ${billNo}`);
        }
    } catch (e) {
        console.error("Error searching patient for MRI:", e);
    }
}

// Search patient lookup prompt for MRI
function searchMRIPatientLookup() {
    const billOrCr = document.getElementById('mri_r_no').value || document.getElementById('mri_cr_no').value;
    if (!billOrCr) {
        const val = prompt("Enter Bill No. / UHID / CR No. / Mobile Number:");
        if (val) {
            document.getElementById('mri_r_no').value = val.trim();
            searchMRIPatientByBillNo(val.trim());
        }
    } else {
        searchMRIPatientByBillNo(billOrCr);
    }
}

// Apply MRI Template
function applyMRITemplate(templateKey) {
    if (!templateKey) return;
    const templateText = MRI_TEMPLATES[templateKey];
    if (templateText) {
        const editor = document.getElementById('mriFindingsText');
        if (editor.value.trim() && !confirm("Replace current findings text with this MRI template?")) {
            return;
        }
        editor.value = templateText;
        pushMRIEditorHistory(editor.value);
        editor.focus();
    }
}

// Apply MRI Protocol
function applyMRIProtocol(protocolKey) {
    if (!protocolKey) return;
    const protocolNames = {
        'BRAIN_AXIAL_SAG_COR': 'Multiplanar Plain Brain Protocol (Axial T1/T2, FLAIR, Sag T1, Cor T2, DWI/ADC)',
        'CONTRAST_STUDY': 'Contrast-Enhanced MRI Protocol (Pre & Post IV Gadolinium-DTPA with Fat-Saturation)',
        'SPINE_ROUTINE': 'High-Resolution Spine Protocol (Sagittal T1/T2, STIR, Axial T2 Through Disc Planes)',
        'MSK_JOINT_PD_FS': 'MSK Dedicated Joint Protocol (PD Fat-Suppressed, Coronal T1, Sagittal T2 High-Res)',
        'MRCP_3D_BILIARY': 'MRCP Heavily T2-Weighted Thin-Slices & 3D Thick-Slab Projection Protocol',
        'MRA_ANGIO_TOF': 'MR Angiography Protocol (3D Time-of-Flight Non-Contrast / Contrast-Enhanced MRA)',
        'PELVIS_HIGHRES': 'High-Resolution Pelvic Protocol (Small FOV T2 Fast Spin Echo with Fat Suppression)'
    };
    const protocolTitle = protocolNames[protocolKey] || protocolKey;
    const editor = document.getElementById('mriFindingsText');
    if (!editor.value.trim()) {
        editor.value = `TECHNIQUE & PROTOCOL:\n- Examination performed using ${protocolTitle}.\n\nFINDINGS:\n-\n\nIMPRESSION:\n-\n\nADVICE:\n-`;
        pushMRIEditorHistory(editor.value);
        editor.focus();
    }
}

// Create new MRI Report
function newMRIReport() {
    if (confirm("Create a new MRI report? Current unsaved inputs will be cleared.")) {
        document.getElementById('mri_name').value = '';
        document.getElementById('mri_guardian').value = '';
        document.getElementById('mri_ip_no').value = '';
        document.getElementById('mri_address').value = '';
        document.getElementById('mri_room_no').value = '';
        document.getElementById('mri_age').value = '';
        document.getElementById('mri_sex').value = 'Male';
        document.getElementById('mri_contact').value = '';
        document.getElementById('mri_cr_no').value = '';
        document.getElementById('mri_select_protocol').value = '';
        document.getElementById('mri_select_template').value = '';
        document.getElementById('mriFindingsText').value = '';
        setLiveMRIDateTime();
        fetchNextMRIReportNo();
        mriEditorHistory = [];
        mriEditorHistoryIndex = -1;
    }
}

// Editor Controls for MRI
function clearMRIEditor() {
    if (confirm("Clear MRI editor findings?")) {
        const editor = document.getElementById('mriFindingsText');
        editor.value = '';
        pushMRIEditorHistory('');
    }
}

function undoMRIEditor() {
    if (mriEditorHistoryIndex > 0) {
        mriEditorHistoryIndex--;
        document.getElementById('mriFindingsText').value = mriEditorHistory[mriEditorHistoryIndex];
    }
}

function redoMRIEditor() {
    if (mriEditorHistoryIndex < mriEditorHistory.length - 1) {
        mriEditorHistoryIndex++;
        document.getElementById('mriFindingsText').value = mriEditorHistory[mriEditorHistoryIndex];
    }
}

function copyMRIEditorText() {
    const text = document.getElementById('mriFindingsText').value;
    if (!text) {
        alert("Editor is empty.");
        return;
    }
    navigator.clipboard.writeText(text).then(() => {
        alert("MRI findings copied to clipboard!");
    }).catch(() => {
        alert("Could not copy automatically. You can copy using Ctrl+C.");
    });
}

function formatMRIEditorBullet() {
    const editor = document.getElementById('mriFindingsText');
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    const selectedText = editor.value.substring(start, end);
    const replacement = selectedText ? selectedText.split('\n').map(l => '• ' + l).join('\n') : '• ';
    editor.setRangeText(replacement, start, end, 'end');
    pushMRIEditorHistory(editor.value);
}

function formatMRIEditorIndent() {
    const editor = document.getElementById('mriFindingsText');
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    editor.setRangeText('    ', start, end, 'end');
    pushMRIEditorHistory(editor.value);
}

function editMRIReport() {
    const editor = document.getElementById('mriFindingsText');
    editor.focus();
}

// PACS / DICOM Viewer Hook (Requirement 7)
function viewMRIImagesPrompt() {
    const rNo = document.getElementById('mri_r_no').value || 'New Study';
    const patientName = document.getElementById('mri_name').value || 'Selected Patient';
    const crNo = document.getElementById('mri_cr_no').value || 'N/A';
    alert(`PACS / DICOM Web Viewer\n\nStudy: ${rNo}\nPatient: ${patientName} (UHID: ${crNo})\nModality: Magnetic Resonance Imaging (MRI)\n\nSystem Note: The MRI console is PACS-ready. Web viewer hook is prepared for Orthanc / DCM4CHEE DICOM PACS server connection.`);
}

// Save MRI Report
async function saveMRIReport() {
    const r_no = document.getElementById('mri_r_no').value;
    const name = document.getElementById('mri_name').value.trim();
    const findings = document.getElementById('mriFindingsText').value.trim();
    
    if (!r_no) {
        alert("Report Number (R. No.) is missing.");
        return;
    }
    if (!name) {
        alert("Please enter patient name before saving.");
        document.getElementById('mri_name').focus();
        return;
    }
    if (!findings) {
        alert("MRI findings cannot be empty.");
        document.getElementById('mriFindingsText').focus();
        return;
    }

    const templateSelect = document.getElementById('mri_select_template');
    const selectedText = templateSelect.options[templateSelect.selectedIndex]?.text;
    const studyName = (selectedText && selectedText !== 'Select Template / Study') ? selectedText : 'MRI Examination';
    const protocolVal = document.getElementById('mri_select_protocol').value || '';
    
    // Parse clinical history, impression, advice from findings if formatted
    let clinicalHistory = '';
    if (findings.includes('CLINICAL HISTORY:')) {
        const after = findings.split('CLINICAL HISTORY:')[1];
        clinicalHistory = after.split('\n\n')[0].trim();
    }
    let impression = '';
    if (findings.includes('IMPRESSION:')) {
        const afterImp = findings.split('IMPRESSION:')[1];
        impression = (afterImp.includes('ADVICE:') ? afterImp.split('ADVICE:')[0] : afterImp).trim();
    }
    let advice = '';
    if (findings.includes('ADVICE:')) {
        advice = findings.split('ADVICE:')[1].trim();
    }

    const payload = {
        report_no: r_no,
        modality: 'MRI',
        patient_from: document.getElementById('mri_patient_from').value,
        cr_no: document.getElementById('mri_cr_no').value,
        uhid: document.getElementById('mri_cr_no').value,
        report_date: document.getElementById('mri_date').value,
        report_time: document.getElementById('mri_time').value,
        patient_name: name,
        guardian_name: document.getElementById('mri_guardian').value,
        ip_no: document.getElementById('mri_ip_no').value,
        address: document.getElementById('mri_address').value,
        state: document.getElementById('mri_state').value,
        room_no: document.getElementById('mri_room_no').value,
        age: document.getElementById('mri_age').value,
        sex: document.getElementById('mri_sex').value,
        contact: document.getElementById('mri_contact').value,
        source: document.getElementById('mri_source').value,
        ref_by: document.getElementById('mri_ref_by').value,
        dept: document.getElementById('mri_dept').value,
        cons_by: document.getElementById('mri_cons_by').value,
        study_name: studyName,
        group_name: 'Magnetic Resonance Imaging (MRI)',
        findings: findings,
        impression: impression,
        clinical_history: clinicalHistory,
        protocol: protocolVal,
        advice: advice,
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
            alert(`MRI Report [${r_no}] saved successfully!`);
        } else {
            alert(`Failed to save report: ${result.message}`);
        }
    } catch (e) {
        console.error("Save MRI report error:", e);
        alert("Network or server error occurred while saving report.");
    }
}

// Print Current MRI Report
function printCurrentMRIReport() {
    const r_no = document.getElementById('mri_r_no').value;
    const name = document.getElementById('mri_name').value;
    const date = document.getElementById('mri_date').value;
    const time = document.getElementById('mri_time').value;
    const age = document.getElementById('mri_age').value;
    const sex = document.getElementById('mri_sex').value;
    const guardian = document.getElementById('mri_guardian').value;
    const cr_no = document.getElementById('mri_cr_no').value;
    const ip_no = document.getElementById('mri_ip_no').value;
    const ref_by = document.getElementById('mri_ref_by').value;
    const dept = document.getElementById('mri_dept').value;
    const cons_by = document.getElementById('mri_cons_by').value;
    const templateSelect = document.getElementById('mri_select_template');
    const selectedText = templateSelect.options[templateSelect.selectedIndex]?.text;
    const studyName = (selectedText && selectedText !== 'Select Template / Study') ? selectedText : 'MAGNETIC RESONANCE IMAGING (MRI) REPORT';
    const findings = document.getElementById('mriFindingsText').value;

    if (!name || !findings) {
        alert("Please ensure patient name and MRI findings are entered before printing.");
        return;
    }

    const printWin = window.open('', '_blank', 'width=850,height=950');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>MRI Report - ${r_no}</title>
            <style>
                body {
                    font-family: Cambria, Georgia, "Times New Roman", serif;
                    padding: 24px;
                    color: #111;
                    font-size: 13px;
                }
                .hospital-header {
                    text-align: center;
                    border-bottom: 2px solid #9c27b0;
                    padding-bottom: 8px;
                    margin-bottom: 14px;
                }
                .hospital-title {
                    font-size: 20px;
                    font-weight: bold;
                    color: #1a4980;
                    text-transform: uppercase;
                }
                .dept-title {
                    font-size: 14px;
                    font-weight: bold;
                    color: #9c27b0;
                    margin-top: 3px;
                }
                .report-study-title {
                    font-size: 13px;
                    font-weight: bold;
                    color: #333;
                    text-align: center;
                    margin-top: 5px;
                    text-decoration: underline;
                }
                .patient-table {
                    width: 100%;
                    border-collapse: collapse;
                    margin-bottom: 14px;
                    border: 1px solid #ddd;
                }
                .patient-table td {
                    padding: 4px 8px;
                    vertical-align: top;
                    font-size: 12.5px;
                }
                .patient-table .label {
                    font-weight: bold;
                    color: #333;
                    width: 15%;
                    background: #f7f9fa;
                }
                .findings-area {
                    margin-top: 15px;
                    min-height: 480px;
                    white-space: pre-wrap;
                    line-height: 1.55;
                    font-size: 13px;
                    font-family: Cambria, Georgia, "Times New Roman", serif;
                }
                .signature-area {
                    margin-top: 40px;
                    display: flex;
                    justify-content: space-between;
                    border-top: 1px solid #ccc;
                    padding-top: 15px;
                }
                .sig-box {
                    text-align: center;
                    width: 260px;
                }
                @media print {
                    body { padding: 0; }
                }
            </style>
        </head>
        <body>
            <div class="hospital-header">
                <div class="hospital-title">City General Hospital & Research Centre</div>
                <div class="dept-title">DEPARTMENT OF RADIODIAGNOSIS & MAGNETIC RESONANCE IMAGING (MRI)</div>
                <div class="report-study-title">${studyName}</div>
            </div>

            <table class="patient-table">
                <tr>
                    <td class="label">R. No.:</td>
                    <td style="font-weight: bold; color: #9c27b0;">${r_no}</td>
                    <td class="label">Date / Time:</td>
                    <td>${date} ${time}</td>
                </tr>
                <tr>
                    <td class="label">Patient Name:</td>
                    <td style="font-weight: bold;">${name}</td>
                    <td class="label">Age / Sex:</td>
                    <td>${age ? age + ' Y' : ''} / ${sex || ''}</td>
                </tr>
                <tr>
                    <td class="label">Guardian:</td>
                    <td>${guardian || '-'}</td>
                    <td class="label">C.R. / UHID:</td>
                    <td>${cr_no || '-'}</td>
                </tr>
                <tr>
                    <td class="label">I.P. No.:</td>
                    <td>${ip_no || '-'}</td>
                    <td class="label">Department:</td>
                    <td>${dept || '-'}</td>
                </tr>
                <tr>
                    <td class="label">Ref. By:</td>
                    <td>${ref_by || '-'}</td>
                    <td class="label">Consultant:</td>
                    <td>${cons_by || '-'}</td>
                </tr>
            </table>

            <hr style="border: 0.5px solid #aaa; margin: 8px 0 14px 0;">

            <div class="findings-area">${findings.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>

            <div class="signature-area">
                <div class="sig-box">
                    <br><br>
                    <strong>MRI Technologist</strong>
                </div>
                <div class="sig-box">
                    <br><br>
                    <strong>${cons_by || 'Dr. Sanjay Patel'}</strong><br>
                    <span style="font-size: 11px; color: #555;">MD (Radiodiagnosis), Consultant Radiologist</span>
                </div>
            </div>

            <script>
                window.onload = function() {
                    window.print();
                };
            </script>
        </body>
        </html>
    `);
    printWin.document.close();
}

