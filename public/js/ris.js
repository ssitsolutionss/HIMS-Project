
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
    if (modality === 'X-Ray Report') {
        openXRayReportWindow();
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
    const modal = document.getElementById('xrayReportWindow');
    if (!modal) return;
    
    modal.style.display = 'flex';
    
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
                    font-family: Arial, sans-serif;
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
                    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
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
