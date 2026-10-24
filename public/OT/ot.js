// OT JS Logic

function openWindow(id, title) {
    const win = document.getElementById(id);
    if (!win) return;
    
    // Multi-Window Architecture: Do not close existing windows!
    if (window.HimsWindowManager) {
        window.HimsWindowManager.open(id, {
            title: title || (win.querySelector('.title, .window-title') ? win.querySelector('.title, .window-title').innerText.trim() : id),
            defaultWidth: 920,
            defaultHeight: 560
        });
    } else {
        win.style.display = 'flex';
    }
        if (title) {
            if (id === 'otRegistrationWindow' && document.getElementById('otRegWindowTitle')) {
                document.getElementById('otRegWindowTitle').innerText = title;
            } else if (id === 'deliveryEntryWindow' && document.getElementById('deliveryWindowTitle')) {
                document.getElementById('deliveryWindowTitle').innerText = title;
                const saveBtn = document.getElementById('delSaveBtn');
                if (saveBtn) {
                    if (title === 'Edit Delivery') {
                        saveBtn.innerHTML = '<i class="fa-solid fa-edit"></i> Update';
                    } else {
                        saveBtn.innerHTML = '<i class="fa-solid fa-save"></i> Save';
                    }
                }
            }
        }
        // Auto focus search box if OT registration
        if (id === 'otRegistrationWindow') {
            const modalHeight = Math.floor(window.innerHeight * 0.85);
            const topPos = Math.max(50, Math.floor((window.innerHeight - modalHeight) / 2));
            const leftPos = Math.max(10, Math.floor((window.innerWidth - 850) / 2));
            
            win.style.position = 'fixed';
            win.style.width = '850px';
            win.style.height = '85vh';
            win.style.maxHeight = '90vh';
            win.style.top = topPos + 'px';
            win.style.left = leftPos + 'px';
            win.style.transform = 'none';
            win.style.margin = '0';
            win.style.right = 'auto';
            win.style.bottom = 'auto';

            setTimeout(() => {
                const searchBox = document.getElementById('otSearchRegNo');
                if (searchBox) searchBox.focus();
            }, 100);
            
            // Set today's date
            const today = new Date().toISOString().split('T')[0];
            document.getElementById('ot_op_date').value = today;
        } else if (id === 'otUpdateWindow') {
            const modalHeight = Math.floor(window.innerHeight * 0.85);
            const topPos = Math.max(50, Math.floor((window.innerHeight - modalHeight) / 2));
            const leftPos = Math.max(10, Math.floor((window.innerWidth - 850) / 2));
            
            win.style.position = 'fixed';
            win.style.width = '850px';
            win.style.height = '85vh';
            win.style.maxHeight = '90vh';
            win.style.top = topPos + 'px';
            win.style.left = leftPos + 'px';
            win.style.transform = 'none';
            win.style.margin = '0';
            win.style.right = 'auto';
            win.style.bottom = 'auto';

            setTimeout(() => {
                const searchBox = document.getElementById('edit_opd_search_reg');
                if (searchBox) searchBox.focus();
            }, 100);
        } else if (id === 'deliveryEntryWindow') {
            // Position Delivery Entry modal safely below header, centered horizontally
            const modalWidth = Math.min(880, Math.floor(window.innerWidth * 0.9));
            win.style.position = 'fixed';
            win.style.width = modalWidth + 'px';
            win.style.maxWidth = '90vw';
            win.style.maxHeight = '88vh';
            win.style.top = '70px';
            win.style.left = Math.max(10, Math.floor((window.innerWidth - modalWidth) / 2)) + 'px';
            win.style.transform = 'none';
            win.style.margin = '0';
            win.style.right = 'auto';
            win.style.bottom = 'auto';
            
            // Auto focus IPD search box
            setTimeout(() => {
                const searchBox = document.getElementById('del_search_ipd');
                if (searchBox) searchBox.focus();
            }, 100);
            
            // Ensure delivery date is set to today if blank
            const dateInput = document.getElementById('del_date');
            if (dateInput && !dateInput.value) {
                dateInput.value = new Date().toISOString().split('T')[0];
            }
        } else if (id === 'operationDetailReportWindow') {
            const modalWidth = Math.min(1320, Math.floor(window.innerWidth * 0.96));
            const modalHeight = Math.floor(window.innerHeight * 0.88);
            const topPos = Math.max(35, Math.floor((window.innerHeight - modalHeight) / 2));
            const leftPos = Math.max(10, Math.floor((window.innerWidth - modalWidth) / 2));
            win.style.position = 'fixed';
            win.style.width = modalWidth + 'px';
            win.style.maxWidth = '96vw';
            win.style.height = '88vh';
            win.style.maxHeight = '92vh';
            win.style.top = topPos + 'px';
            win.style.left = leftPos + 'px';
            win.style.transform = 'none';
            win.style.margin = '0';
            win.style.right = 'auto';
            win.style.bottom = 'auto';
        } else if (id === 'operationCensusReportWindow') {
            const modalWidth = Math.min(1080, Math.floor(window.innerWidth * 0.95));
            const modalHeight = Math.floor(window.innerHeight * 0.86);
            const topPos = Math.max(35, Math.floor((window.innerHeight - modalHeight) / 2));
            const leftPos = Math.max(10, Math.floor((window.innerWidth - modalWidth) / 2));
            win.style.position = 'fixed';
            win.style.width = modalWidth + 'px';
            win.style.maxWidth = '95vw';
            win.style.height = '86vh';
            win.style.maxHeight = '90vh';
            win.style.top = topPos + 'px';
            win.style.left = leftPos + 'px';
            win.style.transform = 'none';
            win.style.margin = '0';
            win.style.right = 'auto';
            win.style.bottom = 'auto';
        } else if (id.toLowerCase().includes('reportwindow')) {
            const modalWidth = Math.min(980, Math.floor(window.innerWidth * 0.95));
            win.style.position = 'fixed';
            win.style.width = modalWidth + 'px';
            win.style.maxWidth = '95vw';
            win.style.maxHeight = '88vh';
            win.style.top = '55px';
            win.style.left = Math.max(10, Math.floor((window.innerWidth - modalWidth) / 2)) + 'px';
            win.style.transform = 'none';
            win.style.margin = '0';
            win.style.right = 'auto';
            win.style.bottom = 'auto';
        }
    } else if (id === 'otReportWindow') {
        if (typeof openOperationDetailReport === 'function') {
            openOperationDetailReport();
        }
    } else {
        alert("Module " + title + " is under construction.");
    }
}

function closeWindow(id) {
    if (window.HimsWindowManager) {
        window.HimsWindowManager.close(id);
    }
    if (window.HimsPageStateManager) {
        window.HimsPageStateManager.trackModalClose(id);
    }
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
    if (header.dataset.draggableInitialized === 'true') return;
    header.dataset.draggableInitialized = 'true';

    let isDragging = false;
    let startX = 0, startY = 0, initialX = 0, initialY = 0;

    header.addEventListener('mousedown', (e) => {
        // Prevent drag when clicking buttons/inputs/controls in header
        if (e.target.tagName.toLowerCase() === 'button' || e.target.closest('button') || 
            e.target.tagName.toLowerCase() === 'input' || e.target.tagName.toLowerCase() === 'select') {
            return;
        }
        
        isDragging = true;
        
        // Calculate initial offset and size based on actual rendered position
        const rect = modal.getBoundingClientRect();
        initialX = rect.left;
        initialY = rect.top;
        
        // Switch to fixed positioning at current rendered coordinates to prevent jumping
        modal.style.position = 'fixed';
        modal.style.left = initialX + 'px';
        modal.style.top = initialY + 'px';
        modal.style.right = 'auto';
        modal.style.bottom = 'auto';
        modal.style.transform = 'none';
        modal.style.margin = '0';
        
        startX = e.clientX;
        startY = e.clientY;
        
        document.body.style.userSelect = 'none'; // Prevent text selection
        document.body.style.cursor = 'move';
        header.style.cursor = 'move';
        e.preventDefault();
    });

    document.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        
        let newLeft = initialX + dx;
        let newTop = initialY + dy;
        
        // Viewport boundaries:
        // 1. Header must NOT disappear above viewport (keep top >= 0 so header is always accessible)
        // 2. Header must NOT disappear below viewport (keep top <= window.innerHeight - 45)
        // 3. Modal must stay visible horizontally (keep at least 150px on screen)
        const minTop = 0;
        const maxTop = Math.max(0, window.innerHeight - 45);
        const minLeft = -(modal.offsetWidth - 150);
        const maxLeft = window.innerWidth - 150;
        
        if (newTop < minTop) newTop = minTop;
        if (newTop > maxTop) newTop = maxTop;
        if (newLeft < minLeft) newLeft = minLeft;
        if (newLeft > maxLeft) newLeft = maxLeft;
        
        modal.style.left = newLeft + 'px';
        modal.style.top = newTop + 'px';
    });

    const stopDragging = () => {
        if (isDragging) {
            isDragging = false;
            document.body.style.userSelect = '';
            document.body.style.cursor = '';
            header.style.cursor = 'move';
        }
    };

    document.addEventListener('mouseup', stopDragging);
    window.addEventListener('blur', stopDragging);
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

// --- OT Patient Search Module ---
document.addEventListener('DOMContentLoaded', () => {
    // Populate departments on load
    fetch('/api/departments')
        .then(res => res.json())
        .then(data => {
            if(data.success) {
                const deptSelect = document.getElementById('search_department');
                if(deptSelect) {
                    data.data.forEach(d => {
                        const opt = document.createElement('option');
                        opt.value = d.name;
                        opt.textContent = d.name;
                        deptSelect.appendChild(opt);
                    });
                }
            }
        }).catch(err => console.log('Dept load error', err));
        
    // Set default dates
    const today = new Date().toISOString().split('T')[0];
    if(document.getElementById('search_from_date')) document.getElementById('search_from_date').value = today;
    if(document.getElementById('search_to_date')) document.getElementById('search_to_date').value = today;
    
    // Make OT Search Window Draggable
    makeDraggable('otSearchWindow', 'otSearchWindowHeader');
});

function makeDraggable(modalId, headerId) {
    const modal = document.getElementById(modalId);
    const header = document.getElementById(headerId);
    if(!modal || !header) return;
    
    let isDragging = false;
    let startX, startY, initialLeft, initialTop;

    header.onmousedown = function(e) {
        if(e.target.tagName === 'BUTTON' || e.target.closest('button')) return; // ignore clicks on buttons
        isDragging = true;
        startX = e.clientX;
        startY = e.clientY;
        
        const rect = modal.getBoundingClientRect();
        initialLeft = rect.left;
        initialTop = rect.top;
        
        modal.style.transition = 'none';
        modal.style.transform = 'none';
        modal.style.left = initialLeft + 'px';
        modal.style.top = initialTop + 'px';
        modal.style.margin = '0';
        
        document.onmousemove = mouseMove;
        document.onmouseup = mouseUp;
    };

    function mouseMove(e) {
        if (!isDragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        
        modal.style.left = (initialLeft + dx) + 'px';
        modal.style.top = (initialTop + dy) + 'px';
    }

    function mouseUp() {
        isDragging = false;
        document.onmousemove = null;
        document.onmouseup = null;
    }
}

async function searchOTPatients() {
    const fromDate = document.getElementById('search_from_date').value;
    const toDate = document.getElementById('search_to_date').value;
    const ipdNo = document.getElementById('search_ipd_no').value.trim();
    const crNo = document.getElementById('search_cr_no').value.trim();
    const patientName = document.getElementById('search_patient_name').value.trim();
    const dept = document.getElementById('search_department').value;
    const surgeryType = document.getElementById('search_surgery_type').value;
    const otSource = document.getElementById('search_ot_source').value;

    const query = new URLSearchParams({
        from_date: fromDate,
        to_date: toDate,
        ipd_no: ipdNo,
        cr_no: crNo,
        patient_name: patientName,
        department: dept,
        surgery_type: surgeryType,
        ot_source: otSource
    });

    const tbody = document.getElementById('otSearchTbody');
    const summary = document.getElementById('otSearchSummary');

    try {
        tbody.innerHTML = '<tr><td colspan="18" style="text-align: center; padding: 25px;"><i class="fa-solid fa-spinner fa-spin"></i> Loading...</td></tr>';
        
        const response = await fetch('/api/ot/search?' + query.toString());
        const result = await response.json();
        
        if (result.success && result.data.length > 0) {
            tbody.innerHTML = '';
            result.data.forEach((row, idx) => {
                const tr = document.createElement('tr');
                tr.style.cursor = 'pointer';
                tr.onmouseover = () => tr.style.background = '#f8f9fa';
                tr.onmouseout = () => tr.style.background = 'transparent';
                
                // Double click to edit
                tr.ondblclick = () => {
                    openWindow('editOTRegistrationWindow', 'Edit OT Registration');
                    document.getElementById('edit_opd_search_reg').value = row.reg_no || row.uhid;
                    searchEditOTPatient(); // Trigger the search in the edit module
                };
                
                const formattedDate = row.op_date ? row.op_date.split('-').reverse().join('-') : '-';
                
                tr.innerHTML = `
                    <td style="padding: 8px 10px; text-align: center; border-right: 1px solid #e1e8ed;">${idx + 1}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.uhid || '-'}</td>
                    <td style="padding: 8px 10px; font-weight: 600; color: #004080; border-right: 1px solid #e1e8ed;">${row.reg_no || '-'}</td>
                    <td style="padding: 8px 10px; font-weight: bold; border-right: 1px solid #e1e8ed;">${row.patient_name || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.age || '-'} / ${row.sex || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.guardian || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.op_dept || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.op_unit || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${formattedDate}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.ot_source || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.type || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.diagnosis || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.procedure || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.consultant || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.anaesthetist || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.anaesthesia_type || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.surgical_type || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.hpe || '-'}</td>
                `;
                tbody.appendChild(tr);
            });
            summary.innerText = `Total Patients: ${result.data.length}`;
        } else {
            tbody.innerHTML = `<tr><td colspan="18" style="text-align: center; padding: 25px; color: #777;">No OT patient records found for the selected criteria.</td></tr>`;
            summary.innerText = 'Total Patients: 0';
        }
    } catch (err) {
        console.error("Error loading OT search results:", err);
        tbody.innerHTML = `<tr><td colspan="18" style="text-align: center; padding: 25px; color: red;">Failed to load data.</td></tr>`;
    }
}

function clearOTSearch() {
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('search_from_date').value = today;
    document.getElementById('search_to_date').value = today;
    document.getElementById('search_ipd_no').value = '';
    document.getElementById('search_cr_no').value = '';
    document.getElementById('search_patient_name').value = '';
    document.getElementById('search_department').value = '';
    document.getElementById('search_surgery_type').value = '';
    document.getElementById('search_ot_source').value = '';
    
    document.getElementById('otSearchTbody').innerHTML = `<tr><td colspan="18" style="text-align: center; padding: 25px; color: #666;">Enter criteria and click Search to load OT Patients</td></tr>`;
    document.getElementById('otSearchSummary').innerText = 'Total Patients: 0';
}

function printOTSearch() {
    const tableHtml = document.getElementById('otSearchTable').outerHTML;
    const fDate = document.getElementById('search_from_date').value;
    const tDate = document.getElementById('search_to_date').value;
    const ipd = document.getElementById('search_ipd_no').value;
    const patientName = document.getElementById('search_patient_name').value;
    const total = document.getElementById('otSearchSummary').innerText;
    
    let filters = `From: <b>${fDate ? fDate.split('-').reverse().join('-') : 'All'}</b> &nbsp;&nbsp; To: <b>${tDate ? tDate.split('-').reverse().join('-') : 'All'}</b>`;
    if(ipd) filters += ` &nbsp;&nbsp; IPD: <b>${ipd}</b>`;
    if(patientName) filters += ` &nbsp;&nbsp; Name: <b>${patientName}</b>`;
    
    const printWin = window.open('', '_blank');
    printWin.document.write(`
        <html>
        <head>
            <title>OT Patient Search Report</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 12px; margin: 20px; }
                h2 { text-align: center; margin: 0; color: #004080; }
                h3 { text-align: center; margin: 5px 0 20px 0; color: #333; font-size: 14px; }
                .filters { margin-bottom: 15px; font-size: 13px; color: #444; border-bottom: 1px solid #ddd; padding-bottom: 10px; }
                table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 11px; }
                th, td { border: 1px solid #ccc; padding: 5px; text-align: left; }
                th { background: #e6f0fa; font-weight: bold; }
                .total { margin-top: 15px; font-weight: bold; font-size: 13px; }
            </style>
        </head>
        <body>
            <h2>HIMS Hospital - OT Department</h2>
            <h3>OT Patient Search Report</h3>
            <div class="filters">Filters Applied: <br>${filters}</div>
            ${tableHtml}
            <div class="total">${total}</div>
        </body>
        </html>
    `);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => { printWin.print(); printWin.close(); }, 500);
}

function exportOTSearch() {
    let table = document.getElementById("otSearchTable");
    let rows = table.querySelectorAll("tr");
    let csv = [];
    
    for (let i = 0; i < rows.length; i++) {
        let row = [], cols = rows[i].querySelectorAll("td, th");
        for (let j = 0; j < cols.length; j++) {
            let data = cols[j].innerText.replace(/(\r\n|\n|\r)/gm, "").replace(/"/g, '""');
            row.push('"' + data + '"');
        }
        csv.push(row.join(","));
    }
    
    let csvString = csv.join("\\n");
    let blob = new Blob([csvString], { type: "text/csv" });
    let a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "OT_Patient_Search.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}
