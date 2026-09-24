const fs = require('fs');
const path = require('path');

const otHtmlPath = path.join(__dirname, 'public', 'ot.html');
let otHtml = fs.readFileSync(otHtmlPath, 'utf8');

const otRegistrationModal = `
    <!-- OT Registration Window -->
    <div class="modal-overlay" id="otRegistrationWindow" style="display: none;">
        <div class="window-header-modern">
            <div class="title"><i class="fa-solid fa-bed-pulse"></i> <span id="otRegWindowTitle">OT Registration</span></div>
            <div class="controls">
                <button onclick="closeWindow('otRegistrationWindow')"><i class="fa-solid fa-xmark"></i></button>
            </div>
        </div>
        <div class="modal-body" style="background: #f4f8fb; padding: 20px;">
            <style>
                .ot-form-section { background: white; border: 1px solid #c0d8f0; padding: 15px; margin-bottom: 15px; border-radius: 5px; box-shadow: 0 2px 5px rgba(0,0,0,0.05); }
                .ot-form-section h3 { margin-top: 0; color: #1a4980; font-size: 14px; border-bottom: 1px solid #eee; padding-bottom: 5px; margin-bottom: 15px; }
                .ot-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
                .ot-grid.cols-3 { grid-template-columns: repeat(3, 1fr); }
                .ot-grid.cols-2 { grid-template-columns: repeat(2, 1fr); }
                .form-group { display: flex; flex-direction: column; }
                .form-group label { font-size: 11px; font-weight: bold; color: #555; margin-bottom: 3px; }
                .form-group input, .form-group select { padding: 5px; border: 1px solid #ccc; border-radius: 3px; font-size: 12px; }
                .form-group input[readonly] { background-color: #e9ecef; border-color: #d0d0d0; }
                .search-bar { display: flex; gap: 10px; align-items: flex-end; background: #e6f0fa; padding: 15px; border-radius: 5px; border: 1px solid #b3d4f5; margin-bottom: 15px; }
                .btn-primary { background: #0056b3; color: white; border: none; padding: 6px 15px; cursor: pointer; border-radius: 3px; font-weight: bold; }
                .btn-secondary { background: #6c757d; color: white; border: none; padding: 6px 15px; cursor: pointer; border-radius: 3px; font-weight: bold; }
                .action-buttons { display: flex; gap: 10px; justify-content: flex-end; margin-top: 15px; }
            </style>

            <div class="search-bar">
                <div class="form-group" style="width: 250px;">
                    <label>Patient Registration No. (OPD/IPD No.)</label>
                    <input type="text" id="otSearchRegNo" placeholder="Enter OPD No. or IPD No." onkeypress="if(event.key === 'Enter') fetchPatientForOT()">
                </div>
                <button class="btn-primary" onclick="fetchPatientForOT()"><i class="fa-solid fa-search"></i> Search</button>
            </div>

            <div class="ot-form-section">
                <h3>Patient Details (Auto-fetched)</h3>
                <div class="ot-grid">
                    <div class="form-group"><label>UHID / C.R. No.</label><input type="text" id="ot_uhid" readonly></div>
                    <div class="form-group"><label>OPD/IPD No.</label><input type="text" id="ot_reg_no" readonly></div>
                    <div class="form-group"><label>Patient Name</label><input type="text" id="ot_patient_name" readonly></div>
                    <div class="form-group"><label>Guardian Name</label><input type="text" id="ot_guardian" readonly></div>
                    
                    <div class="form-group"><label>Age</label><input type="text" id="ot_age" readonly></div>
                    <div class="form-group"><label>Sex</label><input type="text" id="ot_sex" readonly></div>
                    <div class="form-group"><label>Address</label><input type="text" id="ot_address" readonly></div>
                    <div class="form-group"><label>City / State</label><input type="text" id="ot_city_state" readonly></div>
                    
                    <div class="form-group"><label>Department</label><input type="text" id="ot_patient_dept" readonly></div>
                    <div class="form-group"><label>Unit</label><input type="text" id="ot_patient_unit" readonly></div>
                    <div class="form-group"><label>Consultant</label><input type="text" id="ot_consultant" readonly></div>
                    <div class="form-group"><label>Admission / Reg Date</label><input type="text" id="ot_adm_date" readonly></div>
                    
                    <div class="form-group"><label>Bed / Ward</label><input type="text" id="ot_bed_ward" readonly></div>
                    <div class="form-group"><label>Patient Type</label><input type="text" id="ot_patient_type" readonly></div>
                </div>
            </div>

            <div class="ot-form-section">
                <h3>OT Registration Details</h3>
                <div class="ot-grid cols-3">
                    <div class="form-group"><label>Diagnosis <span style="color:red">*</span></label><input type="text" id="ot_diagnosis"></div>
                    <div class="form-group"><label>Operation / Procedure <span style="color:red">*</span></label><input type="text" id="ot_procedure"></div>
                    <div class="form-group"><label>Operation Date <span style="color:red">*</span></label><input type="date" id="ot_op_date"></div>
                    
                    <div class="form-group"><label>Start Time</label><input type="time" id="ot_start_time"></div>
                    <div class="form-group"><label>Duration (mins)</label><input type="number" id="ot_duration"></div>
                    <div class="form-group"><label>Operation Department</label>
                        <select id="ot_op_dept">
                            <option value="">Select Department</option>
                            <option value="General Surgery">General Surgery</option>
                            <option value="Orthopedics">Orthopedics</option>
                            <option value="Obstetrics & Gynecology">Obstetrics & Gynecology</option>
                            <option value="Ophthalmology">Ophthalmology</option>
                            <option value="ENT">ENT</option>
                        </select>
                    </div>
                    
                    <div class="form-group"><label>Operating Doctor <span style="color:red">*</span></label><input type="text" id="ot_surgeon" placeholder="Type doctor name..."></div>
                    <div class="form-group"><label>Anaesthetist <span style="color:red">*</span></label><input type="text" id="ot_anaesthetist" placeholder="Type anaesthetist name..."></div>
                    <div class="form-group"><label>Type of Anaesthesia</label>
                        <select id="ot_anaesthesia_type">
                            <option value="">Select</option>
                            <option value="General">General</option>
                            <option value="Local">Local</option>
                            <option value="Spinal">Spinal</option>
                            <option value="Epidural">Epidural</option>
                        </select>
                    </div>
                    
                    <div class="form-group"><label>Type of Surgery</label>
                        <select id="ot_surgery_type">
                            <option value="">Select</option>
                            <option value="Major">Major</option>
                            <option value="Minor">Minor</option>
                        </select>
                    </div>
                    <div class="form-group"><label>OT Source</label>
                        <select id="ot_source">
                            <option value="">Select</option>
                            <option value="Emergency">Emergency</option>
                            <option value="Routine">Routine</option>
                        </select>
                    </div>
                    <div class="form-group"><label>Remarks</label><input type="text" id="ot_remarks"></div>
                </div>
            </div>

            <div class="action-buttons">
                <button class="btn-primary" onclick="saveOTRegistration()"><i class="fa-solid fa-save"></i> Save</button>
                <button class="btn-secondary" onclick="clearOTForm()"><i class="fa-solid fa-eraser"></i> Clear</button>
                <button class="btn-secondary" onclick="closeWindow('otRegistrationWindow')"><i class="fa-solid fa-times"></i> Close</button>
            </div>
        </div>
    </div>
`;

if (!otHtml.includes('id="otRegistrationWindow"')) {
    otHtml = otHtml.replace('<!-- Bottom Status Bar -->', otRegistrationModal + '\n    <!-- Bottom Status Bar -->');
    fs.writeFileSync(otHtmlPath, otHtml);
    console.log("otRegistrationWindow injected.");
}

const otJsPath = path.join(__dirname, 'public', 'js', 'ot.js');
const otJsContent = \`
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
    
    const fields = ['ot_uhid', 'ot_reg_no', 'ot_patient_name', 'ot_guardian', 'ot_age', 'ot_sex', 'ot_address', 'ot_city_state', 'ot_patient_dept', 'ot_patient_unit', 'ot_consultant', 'ot_adm_date', 'ot_bed_ward', 'ot_patient_type', 'ot_diagnosis', 'ot_procedure', 'ot_start_time', 'ot_duration', 'ot_op_dept', 'ot_surgeon', 'ot_anaesthetist', 'ot_anaesthesia_type', 'ot_surgery_type', 'ot_source', 'ot_remarks'];
    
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

async function saveOTRegistration() {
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
    
    const payload = {
        uhid: document.getElementById('ot_uhid').value,
        reg_no: regNo,
        patient_name: document.getElementById('ot_patient_name').value,
        patient_type: document.getElementById('ot_patient_type').value,
        diagnosis: diagnosis,
        procedure: procedure,
        op_date: opDate,
        start_time: document.getElementById('ot_start_time').value,
        duration: document.getElementById('ot_duration').value,
        op_dept: document.getElementById('ot_op_dept').value,
        surgeon: surgeon,
        anaesthetist: anaesthetist,
        anaesthesia_type: document.getElementById('ot_anaesthesia_type').value,
        surgery_type: document.getElementById('ot_surgery_type').value,
        ot_source: document.getElementById('ot_source').value,
        remarks: document.getElementById('ot_remarks').value,
        created_by: document.getElementById('displayUser') ? document.getElementById('displayUser').innerText : 'System'
    };
    
    try {
        const response = await fetch('/api/ot/save_registration', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        
        const data = await response.json();
        
        if (data.success) {
            alert("OT Registration Saved Successfully.\\nRegistration ID: " + (data.ot_id || ''));
            clearOTForm();
            closeWindow('otRegistrationWindow');
        } else if (data.duplicate) {
            if (confirm("OT registration already exists for this patient and operation date.\\nDo you want to edit the existing record?")) {
                // Future integration for Edit window
                closeWindow('otRegistrationWindow');
                openWindow('otUpdateWindow', 'Edit Registration');
                // Fill search reg no in edit window logic...
            }
        } else {
            alert("Failed to save OT Registration: " + (data.message || 'Unknown error'));
        }
    } catch (error) {
        console.error("Error saving OT registration:", error);
        alert("An error occurred while saving the registration.");
    }
}
\`;

fs.writeFileSync(otJsPath, otJsContent);
console.log("ot.js created.");

// Also we need to inject the server APIs to server.js
const serverJsPath = path.join(__dirname, 'server.js');
let serverJs = fs.readFileSync(serverJsPath, 'utf8');

const newApis = \`
// --- OT MODULE APIS ---
app.get('/api/patient/search_reg_for_ot', async (req, res) => {
    try {
        const regNo = req.query.regNo;
        if (!regNo) return res.json({ success: false, message: 'Registration number required' });
        
        const isIPD = regNo.toUpperCase().startsWith('IP');
        let patient = null;
        
        if (isIPD) {
            patient = await db.get('SELECT * FROM ipd_patients WHERE ipd_no = ?', [regNo.toUpperCase()]);
        } else {
            patient = await db.get('SELECT * FROM opd_patients WHERE opd_no = ?', [regNo]);
            // Attempt to get by UHID if not found by OPD
            if (!patient) {
                patient = await db.get('SELECT * FROM opd_patients WHERE uhid = ? ORDER BY id DESC LIMIT 1', [regNo]);
            }
        }
        
        if (patient) {
            res.json({ success: true, patient: patient });
        } else {
            res.json({ success: false, message: 'Patient not found' });
        }
    } catch (err) {
        console.error("Error in search_reg_for_ot:", err);
        res.json({ success: false, message: 'Server error' });
    }
});

app.post('/api/ot/save_registration', async (req, res) => {
    await beginTx();
    try {
        const data = req.body;
        
        // Ensure table exists
        await db.run(\\\`CREATE TABLE IF NOT EXISTS ot_registrations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ot_reg_id TEXT,
            uhid TEXT,
            reg_no TEXT,
            patient_name TEXT,
            patient_type TEXT,
            diagnosis TEXT,
            procedure TEXT,
            op_date TEXT,
            start_time TEXT,
            duration TEXT,
            op_dept TEXT,
            surgeon TEXT,
            anaesthetist TEXT,
            anaesthesia_type TEXT,
            surgery_type TEXT,
            ot_source TEXT,
            remarks TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            created_by TEXT
        )\\\`);
        
        // Duplicate protection: Same patient, same date
        const existing = await db.get('SELECT id FROM ot_registrations WHERE reg_no = ? AND op_date = ?', [data.reg_no, data.op_date]);
        if (existing) {
            await rollbackTx();
            return res.json({ success: false, duplicate: true, message: 'OT registration already exists for this patient and operation date.' });
        }
        
        const result = await db.run(\\\`
            INSERT INTO ot_registrations (
                uhid, reg_no, patient_name, patient_type, diagnosis, procedure, op_date, start_time, duration, op_dept, surgeon, anaesthetist, anaesthesia_type, surgery_type, ot_source, remarks, created_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        \\\`, [
            data.uhid, data.reg_no, data.patient_name, data.patient_type, data.diagnosis, data.procedure, data.op_date, data.start_time, data.duration, data.op_dept, data.surgeon, data.anaesthetist, data.anaesthesia_type, data.surgery_type, data.ot_source, data.remarks, data.created_by
        ]);
        
        const newId = result.lastID;
        // Generate a simple OT ID
        const otId = "OT-" + new Date().getFullYear() + "-" + newId.toString().padStart(4, '0');
        await db.run('UPDATE ot_registrations SET ot_reg_id = ? WHERE id = ?', [otId, newId]);
        
        await commitTx();
        res.json({ success: true, ot_id: otId });
    } catch (err) {
        await rollbackTx();
        console.error("Error in save_registration:", err);
        res.json({ success: false, message: 'Server error: ' + err.message });
    }
});
// --- END OT MODULE APIS ---
\`;

if (!serverJs.includes('/api/ot/save_registration')) {
    serverJs = serverJs.replace('// Routes', '// Routes\\n' + newApis);
    fs.writeFileSync(serverJsPath, serverJs);
    console.log("Server APIs injected.");
}

console.log("Setup complete!");
