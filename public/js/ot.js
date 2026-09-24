// OT JS Logic

function openWindow(id, title) {
    document.querySelectorAll('.modal-overlay').forEach(el => el.style.display = 'none');
    const win = document.getElementById(id);
    if (win) {
        win.style.display = 'flex';
        if (title && document.getElementById('otRegWindowTitle')) {
            document.getElementById('otRegWindowTitle').innerText = title;
        }
        
        // Auto focus search box if OT registration
        if(id === 'otRegistrationWindow') {
            setTimeout(() => {
                const searchBox = document.getElementById('otSearchRegNo');
                if(searchBox) searchBox.focus();
            }, 100);
            
            // Set today's date
            const today = new Date().toISOString().split('T')[0];
            document.getElementById('ot_op_date').value = today;
        }
    } else {
        alert("Module " + title + " is under construction.");
    }
}

function closeWindow(id) {
    const win = document.getElementById(id);
    if (win) win.style.display = 'none';
}

function clearOTForm() {
    // Clear only OT fields and search, NOT the layout
    document.getElementById('otSearchRegNo').value = '';
    
    const fields = ['ot_uhid', 'ot_reg_no', 'ot_patient_name', 'ot_guardian', 'ot_age', 'ot_sex', 'ot_address', 'ot_city_state', 'ot_patient_dept', 'ot_patient_unit', 'ot_consultant', 'ot_adm_date', 'ot_bed_ward', 'ot_patient_type', 'ot_diagnosis', 'ot_procedure', 'ot_op_dept', 'ot_op_unit', 'ot_surgeon', 'ot_anaesthetist', 'ot_anaesthesia_type', 'ot_surgery_type', 'ot_source', 'ot_remarks', 'ot_asst_surgeon', 'ot_asst_anaesthetist', 'ot_hpe', 'ot_surgical_type'];
    
    fields.forEach(f => {
        const el = document.getElementById(f);
        if(el) el.value = '';
    });
    
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('ot_op_date').value = today;
    document.getElementById('otSearchRegNo').focus();
}

async function fetchPatientForOT() {
    const regNo = document.getElementById('otSearchRegNo').value.trim();
    if (!regNo) {
        alert("Please enter OPD or IPD Registration Number");
        return;
    }
    
    try {
        const response = await fetch('/api/patient/search_reg_for_ot?regNo=' + encodeURIComponent(regNo));
        const data = await response.json();
        
        if (data.success && data.patient) {
            const p = data.patient;
            document.getElementById('ot_uhid').value = p.uhid || p.cr_no || '';
            document.getElementById('ot_reg_no').value = regNo;
            document.getElementById('ot_patient_name').value = p.patient_name || '';
            document.getElementById('ot_guardian').value = p.guardian_name || p.care_of || '';
            document.getElementById('ot_age').value = p.age || '';
            document.getElementById('ot_sex').value = p.gender || p.sex || '';
            document.getElementById('ot_address').value = p.address || p.village || '';
            document.getElementById('ot_city_state').value = (p.district || p.city || '') + (p.state ? ', ' + p.state : '');
            document.getElementById('ot_patient_dept').value = p.department || '';
            document.getElementById('ot_patient_unit').value = p.unit || '';
            document.getElementById('ot_consultant').value = p.consultant || p.doctor_name || '';
            document.getElementById('ot_adm_date').value = p.admission_date || p.registration_date || p.opd_date || '';
            document.getElementById('ot_bed_ward').value = (p.ward || '') + (p.bed_no ? ' / ' + p.bed_no : '');
            document.getElementById('ot_patient_type').value = regNo.toUpperCase().startsWith('IP') ? 'IPD' : 'OPD';
            
            // Focus next logical field
            document.getElementById('ot_diagnosis').focus();
        } else {
            alert("Patient not found with registration number: " + regNo);
            clearOTForm();
            document.getElementById('otSearchRegNo').value = regNo;
        }
    } catch (error) {
        console.error("Error fetching patient:", error);
        alert("An error occurred while fetching patient details.");
    }
}

async function saveOrUpdateOTRegistration() {
    const regNo = document.getElementById('ot_reg_no').value;
    if (!regNo) {
        alert("Please fetch patient details first by entering OPD/IPD number.");
        return;
    }
    
    const diagnosis = document.getElementById('ot_diagnosis').value.trim();
    const procedure = document.getElementById('ot_procedure').value.trim();
    const opDate = document.getElementById('ot_op_date').value;
    const surgeon = document.getElementById('ot_surgeon').value.trim();
    const anaesthetist = document.getElementById('ot_anaesthetist').value.trim();
    
    if (!diagnosis) { alert("Please enter Diagnosis."); document.getElementById('ot_diagnosis').focus(); return; }
    if (!procedure) { alert("Please enter Operation / Procedure."); document.getElementById('ot_procedure').focus(); return; }
    if (!opDate) { alert("Please select Operation Date."); document.getElementById('ot_op_date').focus(); return; }
    if (!surgeon) { alert("Please select Operating Doctor."); document.getElementById('ot_surgeon').focus(); return; }
    if (!anaesthetist) { alert("Please select Anaesthetist."); document.getElementById('ot_anaesthetist').focus(); return; }
    
    const editId = document.getElementById('ot_edit_id') ? document.getElementById('ot_edit_id').value : '';
    
    const payload = {
        ot_id: editId,
        uhid: document.getElementById('ot_uhid').value,
        reg_no: regNo,
        patient_name: document.getElementById('ot_patient_name').value,
        patient_type: document.getElementById('ot_patient_type').value,
        diagnosis: diagnosis,
        procedure: procedure,
        op_date: opDate,
        op_dept: document.getElementById('ot_op_dept').value,
        op_unit: document.getElementById('ot_op_unit') ? document.getElementById('ot_op_unit').value : '',
        surgeon: surgeon,
        asst_surgeon: document.getElementById('ot_asst_surgeon') ? document.getElementById('ot_asst_surgeon').value : null,
        anaesthetist: anaesthetist,
        asst_anaesthetist: document.getElementById('ot_asst_anaesthetist') ? document.getElementById('ot_asst_anaesthetist').value : null,
        anaesthesia_type: document.getElementById('ot_anaesthesia_type').value,
        surgical_type: document.getElementById('ot_surgical_type') ? document.getElementById('ot_surgical_type').value : null,
        hpe: document.getElementById('ot_hpe') ? document.getElementById('ot_hpe').value : null,
        surgery_type: document.getElementById('ot_surgery_type').value,
        ot_source: document.getElementById('ot_source').value,
        remarks: document.getElementById('ot_remarks').value,
        created_by: document.getElementById('displayUser') ? document.getElementById('displayUser').innerText : 'System'
    };
    
    const endpoint = editId ? '/api/ot/update_registration' : '/api/ot/save_registration';
    
    try {
        const response = await fetch(endpoint, {
            method: editId ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        
        const data = await response.json();
        
        if (data.success) {
            alert(editId ? "OT Registration updated successfully." : "OT Registration Saved Successfully.\\nRegistration ID: " + (data.ot_id || ''));
            clearOTForm();
            closeWindow('otRegistrationWindow');
            if (editId && document.getElementById('otUpdateWindow').style.display === 'flex') {
                searchEditOTRegistrations();
            }
        } else if (data.duplicate) {
            if (confirm("OT registration already exists for this patient and operation date.\\nDo you want to edit the existing record?")) {
                closeWindow('otRegistrationWindow');
                openWindow('otUpdateWindow', 'Edit Registration');
            }
        } else {
            alert("Failed to save/update OT Registration: " + (data.message || 'Unknown error'));
        }
    } catch (error) {
        console.error("Error saving OT registration:", error);
        alert("An error occurred while saving the registration.");
    }
}

// Drag functionality for modal windows
function makeDraggable(modalId, headerId) {
    const modal = document.getElementById(modalId);
    const header = document.getElementById(headerId);
    
    if (!modal || !header) return;

    let isDragging = false;
    let startX, startY, initialX, initialY;

    header.addEventListener('mousedown', (e) => {
        // Prevent drag when clicking buttons in header
        if (e.target.tagName.toLowerCase() === 'button' || e.target.closest('button')) return;
        
        isDragging = true;
        
        // Calculate initial offset and size
        const rect = modal.getBoundingClientRect();
        initialX = rect.left;
        initialY = rect.top;
        
        // Change modal positioning for dragging
        modal.style.position = 'fixed';
        modal.style.left = initialX + 'px';
        modal.style.top = initialY + 'px';
        modal.style.width = rect.width + 'px';
        modal.style.height = rect.height + 'px';
        modal.style.right = 'auto';
        modal.style.bottom = 'auto';
        // Remove margin/transform that might interfere
        modal.style.transform = 'none';
        modal.style.margin = '0';
        
        startX = e.clientX;
        startY = e.clientY;
        
        document.body.style.userSelect = 'none'; // Prevent text selection
    });

    document.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        
        let dx = e.clientX - startX;
        let dy = e.clientY - startY;
        
        let newLeft = initialX + dx;
        let newTop = initialY + dy;
        
        // Viewport bounds checking
        const maxLeft = window.innerWidth - modal.offsetWidth;
        const maxTop = window.innerHeight - modal.offsetHeight;
        
        if (newLeft < 0) newLeft = 0;
        if (newTop < 0) newTop = 0;
        if (newLeft > maxLeft && maxLeft > 0) newLeft = maxLeft;
        if (newTop > maxTop && maxTop > 0) newTop = maxTop;
        
        modal.style.left = newLeft + 'px';
        modal.style.top = newTop + 'px';
    });

    document.addEventListener('mouseup', () => {
        isDragging = false;
        document.body.style.userSelect = '';
    });
}

// Initialize dragging on load
document.addEventListener('DOMContentLoaded', () => {
    makeDraggable('otRegistrationWindow', 'otRegistrationWindowHeader');
    makeDraggable('otUpdateWindow', 'otUpdateWindowHeader');
    makeDraggable('otMultiSearchWindow', 'otMultiSearchWindowHeader');
});

// Edit Registration Logic
async function searchForEditOT() {
    const opdNo = document.getElementById('edit_opd_search_reg').value.trim();
    
    if (!opdNo) {
        alert("Please enter Patient Registration No. (OPD/IPD No.) to search.");
        return;
    }
    
    let url = `/api/ot/search_registrations?query=${encodeURIComponent(opdNo)}`;
    
    try {
        const res = await fetch(url);
        const data = await res.json();
        
        if (data.success) {
            if (data.results.length === 0) {
                alert("No OT record found for this OPD/IPD No.");
            } else if (data.results.length === 1) {
                populateEditOTForm(data.results[0]);
            } else {
                // Show Multi-Search Window
                const tbody = document.getElementById('otMultiSearchResults');
                tbody.innerHTML = '';
                data.results.forEach((r, idx) => {
                    const tr = document.createElement('tr');
                    tr.style.borderBottom = '1px solid #eee';
                    tr.innerHTML = `
                        <td style="padding: 5px;">${idx + 1}</td>
                        <td style="padding: 5px;">${r.reg_no || ''}</td>
                        <td style="padding: 5px;">${r.patient_name || ''}</td>
                        <td style="padding: 5px;">${r.op_date || ''}</td>
                        <td style="padding: 5px;">${r.procedure || ''}</td>
                        <td style="padding: 5px;">${r.surgeon || ''}</td>
                        <td style="padding: 5px;">${r.anaesthetist || ''}</td>
                        <td style="padding: 5px;">
                            <button class="btn-primary" style="padding: 3px 6px; font-size: 11px;" onclick='populateEditOTForm(${JSON.stringify(r).replace(/'/g, "&#39;")}); closeWindow("otMultiSearchWindow");'><i class="fa-solid fa-pen"></i> Edit</button>
                        </td>
                    `;
                    tbody.appendChild(tr);
                });
                openWindow('otMultiSearchWindow');
            }
        }
    } catch (error) {
        console.error("Error searching OT:", error);
        alert("Database/API failure while searching.");
    }
}

function populateEditOTForm(record) {
    document.getElementById('edit_ot_id_pk').value = record.id;
    
    // Read-only Patient Fields
    document.getElementById('edit_ot_uhid').value = record.uhid || '';
    document.getElementById('edit_ot_reg_no').value = record.reg_no || '';
    document.getElementById('edit_ot_patient_name').value = record.patient_name || '';
    
    // Usually these come from patient master, but since they might not be saved in OT reg directly,
    // we fetch them to be safe if they are missing in the OT record.
    if (!record.age || !record.sex) {
        fetch('/api/patient/search_reg_for_ot?regNo=' + encodeURIComponent(record.reg_no))
        .then(res => res.json())
        .then(pdata => {
            if (pdata.success) {
                document.getElementById('edit_ot_age').value = pdata.data.age || '';
                document.getElementById('edit_ot_sex').value = pdata.data.sex || '';
                document.getElementById('edit_ot_address').value = pdata.data.address || '';
                document.getElementById('edit_ot_guardian').value = pdata.data.guardian_name || '';
                document.getElementById('edit_ot_patient_dept').value = pdata.data.department_name || '';
                document.getElementById('edit_ot_patient_type').value = pdata.data.pi_no ? 'IPD' : 'OPD';
                if(document.getElementById('edit_ot_consultant')) document.getElementById('edit_ot_consultant').value = pdata.data.doctor_name || '';
                if(document.getElementById('edit_ot_adm_date')) document.getElementById('edit_ot_adm_date').value = pdata.data.mlc_date || pdata.data.created_at || '';
            }
        });
    } else {
        document.getElementById('edit_ot_age').value = record.age || '';
        document.getElementById('edit_ot_sex').value = record.sex || '';
        document.getElementById('edit_ot_patient_dept').value = record.op_dept || '';
        document.getElementById('edit_ot_patient_type').value = record.patient_type || '';
    }
    
    // Editable OT Fields
    document.getElementById('edit_ot_op_date').value = record.op_date || '';
    document.getElementById('edit_ot_op_dept').value = record.op_dept || '';
    document.getElementById('edit_ot_op_unit').value = record.op_unit || '';
    document.getElementById('edit_ot_diagnosis').value = record.diagnosis || '';
    document.getElementById('edit_ot_procedure').value = record.procedure || '';
    document.getElementById('edit_ot_anaesthetist').value = record.anaesthetist || '';
    document.getElementById('edit_ot_asst_anaesthetist').value = record.asst_anaesthetist || '';
    document.getElementById('edit_ot_surgeon').value = record.surgeon || '';
    document.getElementById('edit_ot_asst_surgeon').value = record.asst_surgeon || '';
    document.getElementById('edit_ot_anaesthesia_type').value = record.anaesthesia_type || '';
    document.getElementById('edit_ot_surgical_type').value = record.surgical_type || '';
    document.getElementById('edit_ot_hpe').value = record.hpe || '';
}

async function updateOTRegistrationRecord() {
    const editId = document.getElementById('edit_ot_id_pk').value;
    if (!editId) {
        alert("Please search and select an OT Registration first.");
        return;
    }
    
    const regNo = document.getElementById('edit_ot_reg_no').value;
    const opDate = document.getElementById('edit_ot_op_date').value;
    const opDept = document.getElementById('edit_ot_op_dept').value;
    const diagnosis = document.getElementById('edit_ot_diagnosis').value.trim();
    const procedure = document.getElementById('edit_ot_procedure').value.trim();
    const surgeon = document.getElementById('edit_ot_surgeon').value.trim();
    const anaesthetist = document.getElementById('edit_ot_anaesthetist').value.trim();
    
    // Validation
    if (!opDate) { alert("Operation Date is required."); return; }
    if (!opDept) { alert("Operation Department is required."); return; }
    if (!diagnosis) { alert("Diagnosis is required."); return; }
    if (!procedure) { alert("Operation / Procedure is required."); return; }
    if (!surgeon) { alert("Cons. Doctor is required."); return; }
    if (!anaesthetist) { alert("Anaesthetist is required."); return; }
    
    const payload = {
        ot_id: editId,
        reg_no: regNo,
        op_date: opDate,
        op_dept: opDept,
        op_unit: document.getElementById('edit_ot_op_unit').value,
        diagnosis: diagnosis,
        procedure: procedure,
        surgeon: surgeon,
        asst_surgeon: document.getElementById('edit_ot_asst_surgeon').value,
        anaesthetist: anaesthetist,
        asst_anaesthetist: document.getElementById('edit_ot_asst_anaesthetist').value,
        anaesthesia_type: document.getElementById('edit_ot_anaesthesia_type').value,
        surgical_type: document.getElementById('edit_ot_surgical_type').value,
        hpe: document.getElementById('edit_ot_hpe').value
    };
    
    try {
        const response = await fetch('/api/ot/update_registration', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        
        const data = await response.json();
        
        if (data.success) {
            alert("OT Registration updated successfully.");
        } else {
            alert("Update failed: " + (data.message || 'Unknown error'));
        }
    } catch (error) {
        console.error("Error updating OT:", error);
        alert("Database/API failure while updating.");
    }
}

function clearEditOTForm() {
    document.getElementById('edit_opd_search_reg').value = '';
    document.getElementById('edit_ot_id_pk').value = '';
    
    // Clear Patient Fields
    const patientFields = ['uhid', 'reg_no', 'patient_name', 'guardian', 'age', 'sex', 'address', 'city_state', 'patient_dept', 'patient_unit', 'consultant', 'adm_date', 'bed_ward', 'patient_type'];
    patientFields.forEach(f => {
        if(document.getElementById('edit_ot_' + f)) document.getElementById('edit_ot_' + f).value = '';
    });
    
    // Clear OT Fields
    const otFields = ['op_date', 'op_dept', 'op_unit', 'diagnosis', 'procedure', 'anaesthetist', 'asst_anaesthetist', 'surgeon', 'asst_surgeon', 'anaesthesia_type', 'surgical_type', 'hpe'];
    otFields.forEach(f => {
        if(document.getElementById('edit_ot_' + f)) document.getElementById('edit_ot_' + f).value = '';
    });
}


