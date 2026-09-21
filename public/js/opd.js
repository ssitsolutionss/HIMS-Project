// Initialize Desktop-style OPD module
document.addEventListener('DOMContentLoaded', () => {
    
    // Status Bar Clock & Form Date
    function updateClock() {
        const now = new Date();
        const options = { year: 'numeric', month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' };
        const dayStr = now.toLocaleDateString('en-US', { weekday: 'long' });
        
        // Status Bar
        const statusEl = document.getElementById('statusDateTime');
        if(statusEl) {
            statusEl.innerText = `Date/Time :- ${now.toLocaleString('en-IN', options)} | Day :- ${dayStr} |`;
        }
        
        // Form specific yellow boxes
        const displayDate = document.getElementById('displayDate');
        if(displayDate && !displayDate.value) {
            displayDate.value = now.toLocaleDateString('en-IN').replace(/\//g, '-');
        }
        const displayDay = document.getElementById('displayDay');
        if(displayDay && !displayDay.value) {
            displayDay.value = dayStr;
        }
    }
    setInterval(updateClock, 1000);
    updateClock();

    // User display from localStorage
    const userDataStr = localStorage.getItem('himsUser');
    if (userDataStr) {
        try {
            const user = JSON.parse(userDataStr);
            document.getElementById('displayUser').innerText = user.username;
        } catch(e){}
    }

    // Keyboard Shortcuts (F1, F2)
    document.addEventListener('keydown', (e) => {
        if (e.key === 'F1') {
            e.preventDefault();
            openWindow('registrationWindow', 'Out Patient Registration');
        } else if (e.key === 'F2') {
            e.preventDefault();
            openWindow('registrationWindow', 'Out Patient Revisit');
        } else if (e.key === 'Escape') {
            // Close topmost window
            const openWindows = document.querySelectorAll('.modal-overlay[style*="display: flex"]');
            if(openWindows.length > 0) {
                openWindows[openWindows.length-1].style.display = 'none';
            }
        }
    });

    // Load static data
    loadDepartments();

    // Unified Registration & Visit Form Submit
    const regForm = document.getElementById('regForm');
    if (regForm) {
        regForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const formData = new FormData(e.target);
            const data = Object.fromEntries(formData.entries());

            // Handle checkboxes
            data.is_mlc = formData.get('is_mlc') ? 'on' : 'off';
            data.sms_alert = formData.get('sms_alert') ? 'on' : 'off';

            try {
                const res = await fetch('/api/register_visit', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data)
                });
                const result = await res.json();
                
                if (result.success) {
                    alert(`Saved Successfully!\n\nUHID: ${result.uhid}\nOPD No: ${result.opd_number}\nToken: ${result.token_number}`);
                    e.target.reset();
                    updateClock(); // reset dates
                    // Keep window open as per classic software for continuous entry, or close if preferred.
                    // closeWindow('registrationWindow');
                } else {
                    alert('Error: ' + result.message);
                }
            } catch (err) {
                alert('Failed to connect to server.');
            }
        });
    }
});

// Window Management
function openWindow(id, title) {
    document.querySelectorAll('.modal-overlay').forEach(el => el.style.display = 'none');
    document.getElementById(id).style.display = 'block'; // Changed to block from flex
    
    if (title && document.getElementById('regWindowTitle')) {
        document.getElementById('regWindowTitle').innerText = title;
    }

    // Dynamic UI switching for Registration vs Revisit
    if (id === 'registrationWindow') {
        const rowUhid = document.getElementById('row_uhid');
        const formCol = rowUhid.parentElement;
        const uhidInput = document.getElementById('reg_uhid');
        const searchBtn = document.getElementById('btn_search_uhid');
        const rowSource = document.getElementById('row_source');

        if (title === 'Out Patient Revisit') {
            formCol.prepend(rowUhid); // Move to top
            uhidInput.placeholder = "Enter old UHID here...";
            uhidInput.style.fontWeight = "bold";
            uhidInput.style.color = "blue";
            uhidInput.style.backgroundColor = '';
            uhidInput.readOnly = false;
            uhidInput.value = '';
            searchBtn.style.display = "inline-block";
        } else {
            // New Registration - Move below source
            rowSource.after(rowUhid);
            uhidInput.style.fontWeight = "bold";
            uhidInput.style.color = "#333";
            uhidInput.style.backgroundColor = '#e2e8f0';
            uhidInput.readOnly = true;
            searchBtn.style.display = "none";
            // Clear form just in case
            document.getElementById('regForm').reset();
            
            // Fetch next UHID
            fetch('/api/next_uhid')
                .then(r => r.json())
                .then(data => {
                    if(data.success) {
                        uhidInput.value = data.next_uhid;
                    }
                })
                .catch(e => console.error("Failed to fetch next UHID", e));
        }
    }

    // Reset window position
    const win = document.querySelector(`#${id} .modern-window`);
    if (win) {
        win.style.top = '50px';
        win.style.left = '50%';
        win.style.transform = 'translateX(-50%)';
    }
}

function closeWindow(id) {
    document.getElementById(id).style.display = 'none';
}

// API Calls
async function loadDepartments() {
    try {
        const res = await fetch('/api/departments');
        const result = await res.json();
        if (result.success) {
            const select = document.getElementById('v_department');
            if (select) {
                select.innerHTML = '<option value="">Select Department</option>';
                result.data.forEach(d => {
                    select.innerHTML += `<option value="${d.id}">${d.name}</option>`;
                });
            }
        }
    } catch (e) {
        console.error(e);
    }
}

async function loadDoctors() {
    const deptId = document.getElementById('v_department').value;
    const select = document.getElementById('v_doctor');
    if (!select) return;

    select.innerHTML = '<option value="">Select Doctor</option>';
    if (!deptId) return;

    try {
        const res = await fetch(`/api/doctors?department_id=${deptId}`);
        const result = await res.json();
        if (result.success) {
            result.data.forEach(d => {
                select.innerHTML += `<option value="${d.id}">${d.name}</option>`;
            });
        }
    } catch (e) {
        console.error(e);
    }
}

// UHID Lookup feature (for Revisit)
const uhidInput = document.getElementById('reg_uhid');
if (uhidInput) {
    const fetchPatientData = async (e) => {
        const q = e.target.value.trim();
        if (!q) return;

        try {
            const res = await fetch(`/api/patients/search?q=${encodeURIComponent(q)}`);
            const result = await res.json();
            
            if (result.success && result.data.length > 0) {
                const p = result.data[0]; 
                
                // Auto-fill form
                const form = document.getElementById('regForm');
                
                // Set values if the elements exist
                const setVal = (name, val) => {
                    if (form.elements[name] && val != null) {
                        form.elements[name].value = val;
                        form.elements[name].disabled = true; // Lock field
                        form.elements[name].style.backgroundColor = '#e2e8f0'; // Gray out
                    }
                };

                // Helper to lock checkboxes specifically
                const setCheck = (name, val) => {
                    if (form.elements[name]) {
                        form.elements[name].checked = val;
                        form.elements[name].disabled = true;
                    }
                }

                setVal('patient_type', p.patient_type);
                setVal('source', p.source);
                setVal('name_title', p.name_title);
                setVal('patient_name', p.patient_name);
                setVal('gender', p.gender);
                setVal('city', p.city);
                setVal('address', p.address);
                setVal('state', p.state);
                setVal('age', p.age);
                setVal('age_unit', p.age_unit);
                setVal('phone', p.phone);
                setCheck('sms_alert', p.sms_alert === 1);
                setVal('id_proof_type', p.id_proof_type);
                setVal('id_proof_no', p.id_proof_no);
                
                // Focus on department selection to speed up workflow
                const deptSelect = document.getElementById('v_department');
                if (deptSelect) deptSelect.focus();

                // Show brief success toast instead of blocking alert
                const alertBox = document.createElement('div');
                alertBox.innerText = `Patient ${p.patient_name} loaded for Revisit!`;
                alertBox.style.cssText = 'position:fixed; top:20px; right:20px; background:#4CAF50; color:white; padding:10px 20px; border-radius:4px; z-index:9999;';
                document.body.appendChild(alertBox);
                setTimeout(() => alertBox.remove(), 3000);
            }
        } catch (e) {
            console.error(e);
        }
    };

    uhidInput.addEventListener('blur', fetchPatientData);
    uhidInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault(); // Prevent form submission
            fetchPatientData({ target: uhidInput });
        }
    });

    const searchBtn = document.getElementById('btn_search_uhid');
    if (searchBtn) {
        searchBtn.addEventListener('click', () => {
            fetchPatientData({ target: uhidInput });
        });
    }
}

// Dragging Logic for Windows
document.querySelectorAll('.window-header-modern').forEach(header => {
    let isDragging = false;
    let offsetX, offsetY;
    let windowEl = header.closest('.modern-window');

    header.addEventListener('mousedown', (e) => {
        isDragging = true;
        header.style.cursor = 'grabbing';
        
        const rect = windowEl.getBoundingClientRect();
        offsetX = e.clientX - rect.left;
        offsetY = e.clientY - rect.top;
        
        // Remove centering transform to allow absolute drag
        windowEl.style.transform = 'none';
        windowEl.style.left = rect.left + 'px';
        windowEl.style.top = rect.top + 'px';
    });

    document.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        windowEl.style.left = (e.clientX - offsetX) + 'px';
        windowEl.style.top = (e.clientY - offsetY) + 'px';
    });

    document.addEventListener('mouseup', () => {
        isDragging = false;
        header.style.cursor = 'grab';
    });
});

// Unlock fields when the form is cleared
const rForm = document.getElementById('regForm');
if (rForm) {
    rForm.addEventListener('reset', () => {
        const fields = ['patient_type', 'source', 'name_title', 'patient_name', 'gender', 'city', 'address', 'state', 'age', 'age_unit', 'phone', 'sms_alert', 'id_proof_type', 'id_proof_no'];
        fields.forEach(f => {
            if (rForm.elements[f]) {
                rForm.elements[f].disabled = false;
                rForm.elements[f].style.backgroundColor = '';
            }
        });

        // Ensure UHID stays locked and populated if it's New Registration
        setTimeout(() => {
            const title = document.getElementById('regWindowTitle').innerText;
            if (title === 'Out Patient Registration') {
                const uhidInput = document.getElementById('reg_uhid');
                uhidInput.readOnly = true;
                uhidInput.style.backgroundColor = '#e2e8f0';
                fetch('/api/next_uhid').then(r=>r.json()).then(data => {
                    if(data.success) uhidInput.value = data.next_uhid;
                });
            }
        }, 10);
    });
}

// ----------------------------------------------------
// Outdoor Patient Search Module Logic
// ----------------------------------------------------

let searchChartInstance = null;

async function loadSearchSummary() {
    try {
        const res = await fetch('/api/daily_summary');
        const data = await res.json();
        
        if (data.success) {
            document.getElementById('summary_total_reg').innerText = data.data.totalRegistrations;
            document.getElementById('summary_total_fees').innerText = '₹ ' + data.data.totalFees;
            document.getElementById('summary_new_count').innerText = data.data.newPatients;
            document.getElementById('summary_revisit_count').innerText = data.data.revisitPatients;
            
            // Render Chart
            const ctx = document.getElementById('newRevisitChart');
            if (ctx) {
                if (searchChartInstance) searchChartInstance.destroy();
                searchChartInstance = new Chart(ctx, {
                    type: 'pie',
                    data: {
                        labels: ['New', 'Revisit'],
                        datasets: [{
                            data: [data.data.newPatients, data.data.revisitPatients],
                            backgroundColor: ['#4ade80', '#3b82f6'],
                            borderWidth: 0
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: { display: false }
                        }
                    }
                });
            }
        }
    } catch (e) {
        console.error("Error loading summary:", e);
    }
}

async function performPatientSearch() {
    try {
        const fromDate = document.getElementById('search_from_date').value;
        const toDate = document.getElementById('search_to_date').value;
        const uhid = document.getElementById('search_uhid_filter').value;
        const name = document.getElementById('search_name_filter').value;
        const aadhaar = document.getElementById('search_aadhaar_filter').value;
        const mobile = document.getElementById('search_mobile_filter').value;
        
        let url = '/api/search_visits?';
        if (fromDate) url += `from_date=${fromDate}&`;
        if (toDate) url += `to_date=${toDate}&`;
        if (uhid) url += `uhid=${encodeURIComponent(uhid)}&`;
        if (name) url += `name=${encodeURIComponent(name)}&`;
        if (aadhaar) url += `aadhaar=${encodeURIComponent(aadhaar)}&`;
        if (mobile) url += `mobile=${encodeURIComponent(mobile)}&`;
        
        const res = await fetch(url);
        const data = await res.json();
        
        if (data.success) {
            const tbody = document.getElementById('search_results_body');
            tbody.innerHTML = '';
            
            data.data.forEach(v => {
                const dateObj = new Date(v.visit_date);
                const dateStr = dateObj.toLocaleDateString('en-IN').replace(/\//g, '-');
                const timeStr = dateObj.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
                
                const tr = document.createElement('tr');
                tr.style.borderBottom = '1px solid #f0f0f0';
                tr.innerHTML = `
                    <td style="padding: 8px;">${dateStr}</td>
                    <td style="padding: 8px;">${timeStr}</td>
                    <td style="padding: 8px;">${v.uhid}</td>
                    <td style="padding: 8px;">${v.patient_name || ''}</td>
                    <td style="padding: 8px;">${v.address || ''}</td>
                    <td style="padding: 8px;">${v.city || ''}</td>
                    <td style="padding: 8px;">${v.state || ''}</td>
                    <td style="padding: 8px;">${v.age} ${v.age_unit} / ${v.gender}</td>
                `;
                tbody.appendChild(tr);
            });
            
            if (data.data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="8" style="padding: 15px; text-align: center; color: #888;">No records found</td></tr>';
            }
        }
    } catch (e) {
        console.error("Error searching visits:", e);
    }
}

// Bind search window events
const btnExecuteSearch = document.getElementById('btn_execute_search');
if (btnExecuteSearch) {
    btnExecuteSearch.addEventListener('click', performPatientSearch);
}

// Trigger search on Enter key press
['search_uhid_filter', 'search_name_filter', 'search_aadhaar_filter', 'search_mobile_filter', 'search_from_date', 'search_to_date'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
        el.addEventListener('keypress', function (e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                performPatientSearch();
            }
        });
    }
});

// Hook into openWindow to load summary when searchWindow is opened
const originalOpenWindow = window.openWindow;
window.openWindow = function(id, title) {
    if (originalOpenWindow) originalOpenWindow(id, title);
    if (id === 'searchWindow') {
        // Set dates to today by default
        const today = new Date().toISOString().split('T')[0];
        document.getElementById('search_from_date').value = today;
        document.getElementById('search_to_date').value = today;
        
        loadSearchSummary();
        performPatientSearch();
    }
    if (id === 'statisticsWindow') {
        const today = new Date().toISOString().split('T')[0];
        document.getElementById('stat_from_date').value = today;
        document.getElementById('stat_to_date').value = today;
        
        loadStatisticsReport();
    }
};

async function loadStatisticsReport() {
    const fromDate = document.getElementById('stat_from_date').value;
    const toDate = document.getElementById('stat_to_date').value;
    
    try {
        const res = await fetch(`/api/statistics_report?from_date=${fromDate}&to_date=${toDate}`);
        const data = await res.json();
        if (data.success) {
            renderStatisticsTable(data.data);
        } else {
            console.error("Failed to load statistics report", data.error);
        }
    } catch (e) {
        console.error("Error loading statistics report:", e);
    }
}

function renderStatisticsTable(rows) {
    const tbody = document.getElementById('stat_tbody');
    const tfoot = document.getElementById('stat_tfoot');
    tbody.innerHTML = '';
    
    let totalNew = 0, totalOld = 0, totalMale = 0, totalFemale = 0, grandTotal = 0, totalAvg = 0;
    
    // Calculate difference in days for avg calculation
    const fromDateStr = document.getElementById('stat_from_date').value;
    const toDateStr = document.getElementById('stat_to_date').value;
    const fromDate = new Date(fromDateStr);
    const toDate = new Date(toDateStr);
    let days = Math.floor((toDate - fromDate) / (1000 * 60 * 60 * 24)) + 1;
    if (days < 1 || isNaN(days)) days = 1;

    rows.forEach((row, index) => {
        totalNew += row.new_visits;
        totalOld += row.old_visits;
        totalMale += row.male_count;
        totalFemale += row.female_count;
        grandTotal += row.total_visits;
        
        const avg = Math.round(row.total_visits / days);
        totalAvg += avg;

        const tr = document.createElement('tr');
        // highlight every other row for table striping slightly? No, mockup shows white with specific selections
        
        tr.innerHTML = `
            <td style="border: 1px solid #ccc; padding: 5px;">${index + 1}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.department}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.new_visits}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.old_visits}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.male_count}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.female_count}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${row.total_visits}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${avg}</td>
        `;
        tbody.appendChild(tr);
    });

    // We do total without emergency (assuming emergency department name is "Emergency Medicine")
    let emergencyNew = 0, emergencyOld = 0, emergencyMale = 0, emergencyFemale = 0, emergencyTotal = 0, emergencyAvg = 0;
    const emergencyRow = rows.find(r => r.department.toLowerCase().includes('emergency'));
    if (emergencyRow) {
        emergencyNew = emergencyRow.new_visits;
        emergencyOld = emergencyRow.old_visits;
        emergencyMale = emergencyRow.male_count;
        emergencyFemale = emergencyRow.female_count;
        emergencyTotal = emergencyRow.total_visits;
        emergencyAvg = Math.round(emergencyRow.total_visits / days);
    }

    tfoot.innerHTML = `
        <tr style="background: #a3d95d;">
            <td style="border: 1px solid #ccc; padding: 5px;">-</td>
            <td style="border: 1px solid #ccc; padding: 5px;">Total(Without Emergency)</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${totalNew - emergencyNew}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${totalOld - emergencyOld}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${totalMale - emergencyMale}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${totalFemale - emergencyFemale}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${grandTotal - emergencyTotal}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${totalAvg - emergencyAvg}</td>
        </tr>
        <tr style="background: #a3d95d;">
            <td style="border: 1px solid #ccc; padding: 5px;"></td>
            <td style="border: 1px solid #ccc; padding: 5px;">Grand Total :</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${totalNew}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${totalOld}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${totalMale}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${totalFemale}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${grandTotal}</td>
            <td style="border: 1px solid #ccc; padding: 5px;">${totalAvg}</td>
        </tr>
    `;
}


// Edit Registration Methods
function openEditRegistrationWindow() {
    document.getElementById('editRegForm').reset();
    document.getElementById('edit_uhid').value = '';
    document.getElementById('edit_opd_number').value = '';
    
    // Set current date
    const now = new Date();
    const displayDate = document.getElementById('editRegistrationWindow').querySelector('#displayDate');
    const displayDay = document.getElementById('editRegistrationWindow').querySelector('#displayDay');
    if (displayDate) displayDate.value = now.toLocaleDateString('en-IN').replace(/\//g, '-');
    if (displayDay) displayDay.value = now.toLocaleDateString('en-US', { weekday: 'long' });

    document.getElementById('editRegistrationWindow').style.display = 'flex';
}

async function fetchEditDetails() {
    const searchOpd = document.getElementById('edit_search_opd').value.trim();
    if (!searchOpd) {
        alert('Please enter an OPD number to search.');
        return;
    }

    try {
        const res = await fetch('/api/opd_edit/' + searchOpd);
        const data = await res.json();
        
        if (data.success && data.data) {
            const p = data.data;
            
            // Populate form fields
            const form = document.getElementById('editRegForm');
            
            form.elements['uhid'].value = p.uhid || '';
            form.elements['opd_number'].value = p.opd_number || '';
            
            form.elements['patient_type'].value = p.patient_type || 'General';
            form.elements['source'].value = p.source || 'General';
            
            form.elements['name_title'].value = p.name_title || 'MR.';
            form.elements['patient_name'].value = p.patient_name || '';
            form.elements['guardian_relation'].value = p.guardian_relation || 'S/O';
            form.elements['guardian_name'].value = p.guardian_name || '';
            form.elements['gender'].value = p.gender || 'Male';
            form.elements['city'].value = p.city || 'Bhopal';
            form.elements['address'].value = p.address || '';
            form.elements['state'].value = p.state || 'MADHYA PRADESH';
            
            form.elements['age'].value = p.age || '';
            form.elements['age_unit'].value = p.age_unit || 'Years';
            form.elements['phone'].value = p.phone || '';
            form.elements['sms_alert'].checked = (p.sms_alert === 1 || p.sms_alert === true);
            form.elements['id_proof_type'].value = p.id_proof_type || 'Aadhar';
            form.elements['id_proof_no'].value = p.id_proof_no || '';
            
            // Trigger department change to load doctors, then set doctor
            form.elements['department_id'].value = p.department_id || '';
            await loadDoctors('edit_');
            form.elements['doctor_id'].value = p.doctor_id || '';
            
            form.elements['unit'].value = p.unit || 'Unit-1';
            form.elements['registration_fee'].value = p.registration_fee || '500';
            form.elements['payment_mode'].value = p.payment_mode || 'Cash';
            
        } else {
            alert(data.message || 'OPD record not found.');
        }
    } catch (e) {
        console.error('Failed to fetch edit details', e);
        alert('Failed to connect to the server.');
    }
}

async function updateRegistration() {
    const opdNumber = document.getElementById('edit_opd_number').value;
    if (!opdNumber) {
        alert('No patient record loaded. Please search an OPD number first.');
        return;
    }

    const form = document.getElementById('editRegForm');
    if (!form.checkValidity()) {
        form.reportValidity();
        return;
    }

    const formData = new FormData(form);
    const data = Object.fromEntries(formData.entries());

    // Fix checkbox
    data.sms_alert = form.querySelector('[name="sms_alert"]').checked ? 'on' : 'off';

    try {
        const res = await fetch('/api/opd_edit/' + opdNumber, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        });

        const result = await res.json();
        if (result.success) {
            alert('Registration updated successfully!');
            closeWindow('editRegistrationWindow');
            loadSummary(); // Refresh summary if available
        } else {
            alert('Failed to update: ' + result.error);
        }
    } catch (e) {
        console.error('Error updating registration', e);
        alert('An error occurred while updating the registration.');
    }
}

// ==========================================
// RECONSTRUCTED OPD REPORTS
// ==========================================

// New/Old Wise Report Logic
async function loadNewOldWiseReport() {
    const fromDate = document.getElementById('nowr_from_date').value;
    const toDate = document.getElementById('nowr_to_date').value;
    const patientType = document.getElementById('nowr_type').value;
    
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    
    try {
        const res = await fetch(`/api/reports/opd/new-old-wise?from_date=${fromDate}&to_date=${toDate}&patient_type=${patientType}`);
        const result = await res.json();
        
        if (result.success) {
            const tbody = document.getElementById('nowr_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('nowr_total_count').innerText = data.length;
            
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.visit_date}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.age || ''}/${row.gender || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.uhid || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.department_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.doctor_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.patient_type || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.opd_number || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch (e) { console.error(e); }
}

// Male/Female Wise Report Logic
async function loadMaleFemaleWiseReport() {
    const fromDate = document.getElementById('mfwr_from_date').value;
    const toDate = document.getElementById('mfwr_to_date').value;
    const gender = document.getElementById('mfwr_gender').value;
    
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    
    try {
        const res = await fetch(`/api/reports/opd/male-female-wise?from_date=${fromDate}&to_date=${toDate}&gender=${gender}`);
        const result = await res.json();
        
        if (result.success) {
            const tbody = document.getElementById('mfwr_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('mfwr_total_count').innerText = data.length;
            
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.visit_date}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.age || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.gender || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.uhid || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.department_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.doctor_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.opd_number || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch (e) { console.error(e); }
}

// Area Wise Report Logic
async function loadAreaWiseReport() {
    const fromDate = document.getElementById('awr_from_date').value;
    const toDate = document.getElementById('awr_to_date').value;
    const area = document.getElementById('awr_area').value;
    
    if (!fromDate || !toDate) { alert("Please select both dates."); return; }
    
    try {
        const res = await fetch(`/api/reports/opd/area-wise?from_date=${fromDate}&to_date=${toDate}&area=${encodeURIComponent(area)}`);
        const result = await res.json();
        
        if (result.success) {
            const tbody = document.getElementById('awr_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('awr_total_count').innerText = data.length;
            
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.visit_date}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.uhid || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.age || ''}/${row.gender || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.phone || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.area_village || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.department_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.opd_number || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch (e) { console.error(e); }
}

// Time Wise Report Logic
async function loadTimeWiseReport() {
    const fromDate = document.getElementById('twr_from_date').value;
    const toDate = document.getElementById('twr_to_date').value;
    const departmentId = document.getElementById('twr_department').value;
    
    if (!fromDate || !toDate) { alert("Please select both dates."); return; }
    
    try {
        const res = await fetch(`/api/reports/opd/time-wise?from_date=${fromDate}&to_date=${toDate}&department_id=${departmentId}`);
        const result = await res.json();
        
        if (result.success) {
            const tbody = document.getElementById('twr_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('twr_total_count').innerText = data.length;
            
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.visit_date}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.visit_time || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.uhid || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.age || ''}/${row.gender || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.phone || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.department_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.opd_number || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch (e) { console.error(e); }
}

// MLC Report Logic
async function loadMlcReport() {
    const fromDate = document.getElementById('mlcw_from_date').value;
    const toDate = document.getElementById('mlcw_to_date').value;
    
    if (!fromDate || !toDate) { alert("Please select both dates."); return; }
    
    try {
        const res = await fetch(`/api/reports/opd/mlc?from_date=${fromDate}&to_date=${toDate}`);
        const result = await res.json();
        
        if (result.success) {
            const tbody = document.getElementById('mlcw_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('mlcw_total_count').innerText = data.length;
            
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.mlc_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.mlc_time || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.age || ''}/${row.gender || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.police_station || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.brought_by || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.remarks || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.uhid || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch (e) { console.error(e); }
}

// Patient Death Report Logic

async function loadOPDPatientDeathReport() {
    const fromDate = document.getElementById('opd_death_from').value;
    const toDate = document.getElementById('opd_death_to').value;
    
    if (!fromDate || !toDate) { alert("Please select both dates."); return; }
    if (fromDate > toDate) { alert("From Date cannot be greater than To Date."); return; }
    
    try {
        const res = await fetch(`/api/reports/opd/patient-death?from_date=${fromDate}&to_date=${toDate}`);
        const result = await res.json();
        
        if (result.success) {
            const tbody = document.getElementById('opd_death_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('opd_death_count').innerText = data.length;
            
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            
            let html = '';
            data.forEach((row, index) => {
                const ageSex = (row.age || '') + '/' + (row.gender || '');
                const deathDt = (row.death_date || '') + ' ' + (row.death_time || '');
                
                html += '<tr>' +
                    '<td style="border: 1px solid #ccc; padding: 5px; text-align:center;">' + (index + 1) + '</td>' +
                    '<td style="border: 1px solid #ccc; padding: 5px;">' + (row.uhid || '') + '</td>' +
                    '<td style="border: 1px solid #ccc; padding: 5px;">' + (row.patient_name || '') + '</td>' +
                    '<td style="border: 1px solid #ccc; padding: 5px;">' + ageSex + '</td>' +
                    '<td style="border: 1px solid #ccc; padding: 5px;">' + (row.guardian_name || '') + '</td>' +
                    '<td style="border: 1px solid #ccc; padding: 5px;">' + (row.address || '') + '</td>' +
                    '<td style="border: 1px solid #ccc; padding: 5px;">' + (row.department_name || '') + '</td>' +
                    '<td style="border: 1px solid #ccc; padding: 5px;">' + (row.doctor_name || '') + '</td>' +
                    '<td style="border: 1px solid #ccc; padding: 5px;">' + deathDt.trim() + '</td>' +
                    '<td style="border: 1px solid #ccc; padding: 5px;">' + (row.type_of_death || '') + '</td>' +
                '</tr>';
            });
            tbody.innerHTML = html;
        } else {
            alert('Error loading death report data');
        }
    } catch(e) {
        console.error(e);
        alert('Failed to fetch data');
    }
}
`);
        const result = await res.json();
        
        if (result.success) {
            const tbody = document.getElementById('pdw_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('pdw_total_count').innerText = data.length;
            
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.death_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.death_time || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.age || ''}/${row.gender || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.uhid || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.department_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.doctor_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.cause_of_death || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.remarks || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.informant_name || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch (e) { console.error(e); }
}

// Generic Print Report Function
function printReport(areaId) {
    const printableArea = document.getElementById(areaId).innerHTML;
    let title = "HIMS Report";
    let fromDate = "";
    let toDate = "";
    let totalCount = "0";
    
    const map = {
        'nowr_printable_area': { t: 'New/Old Wise Report', f: 'nowr_from_date', td: 'nowr_to_date', c: 'nowr_total_count' },
        'mfwr_printable_area': { t: 'Male/Female Wise Report', f: 'mfwr_from_date', td: 'mfwr_to_date', c: 'mfwr_total_count' },
        'awr_printable_area':  { t: 'Area Wise Report', f: 'awr_from_date', td: 'awr_to_date', c: 'awr_total_count' },
        'twr_printable_area':  { t: 'Time Wise Report', f: 'twr_from_date', td: 'twr_to_date', c: 'twr_total_count' },
        'mlcw_printable_area': { t: 'MLC Report', f: 'mlcw_from_date', td: 'mlcw_to_date', c: 'mlcw_total_count' },
        'pdw_printable_area':  { t: 'Patient Death Report', f: 'pdw_from_date', td: 'pdw_to_date', c: 'pdw_total_count' },
    };
    
    if(map[areaId]) {
        title = "HIMS - " + map[areaId].t;
        fromDate = document.getElementById(map[areaId].f).value;
        toDate = document.getElementById(map[areaId].td).value;
        totalCount = document.getElementById(map[areaId].c).innerText;
    }
    
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`
        <html>
        <head>
            <title>${title}</title>
            <style>
                body { font-family: Arial, sans-serif; font-size: 12px; margin: 20px; }
                table { width: 100%; border-collapse: collapse; }
                th, td { border: 1px solid #000; padding: 5px; text-align: left; }
                th { background-color: #f2f2f2; }
                .header { text-align: center; margin-bottom: 20px; }
                @page { size: landscape; }
            </style>
        </head>
        <body>
            <div class="header">
                <h2>${title}</h2>
                <p>From Date: <strong>${fromDate}</strong> &nbsp;&nbsp;|&nbsp;&nbsp; To Date: <strong>${toDate}</strong></p>
                <p>Total no. of patient: <strong>${totalCount}</strong></p>
            </div>
            ${printableArea}
            <script>
                window.onload = function() { window.print(); window.close(); }
            </script>
        </body>
        </html>
    `);
    printWindow.document.close();
}

// Hook into openWindow to initialize dates for new reports
const openWindowOpdReportHooks = window.openWindow;
window.openWindow = function(id, title) {
    if (openWindowOpdReportHooks) openWindowOpdReportHooks(id, title);
    
    const now = new Date();
    const dateStr = now.toLocaleDateString('en-CA');
    
    const map = {
        'newOldWiseReportWindow': { f: 'nowr_from_date', t: 'nowr_to_date', tbody: 'nowr_tbody', c: 'nowr_total_count' },
        'maleFemaleWiseReportWindow': { f: 'mfwr_from_date', t: 'mfwr_to_date', tbody: 'mfwr_tbody', c: 'mfwr_total_count' },
        'areaWiseReportWindow': { f: 'awr_from_date', t: 'awr_to_date', tbody: 'awr_tbody', c: 'awr_total_count' },
        'timeWiseReportWindow': { f: 'twr_from_date', t: 'twr_to_date', tbody: 'twr_tbody', c: 'twr_total_count' },
        'mlcReportWindow': { f: 'mlcw_from_date', t: 'mlcw_to_date', tbody: 'mlcw_tbody', c: 'mlcw_total_count' },
        'opdPatientDeathReportWindow': { f: 'opd_death_from', t: 'opd_death_to', tbody: 'opd_death_tbody', c: 'opd_death_count' }
    };
    
    if(map[id]) {
        document.getElementById(map[id].f).value = dateStr;
        document.getElementById(map[id].t).value = dateStr;
        document.getElementById(map[id].tbody).innerHTML = '';
        document.getElementById(map[id].c).innerText = '0';
        
        if(id === 'timeWiseReportWindow' && typeof loadDepartmentsForDropdown === 'function') {
            loadDepartmentsForDropdown('twr_department');
        }
    }
};

async function loadDepartmentsForDropdown(elementId) {
    try {
        const res = await fetch('/api/departments');
        const result = await res.json();
        if (result.success) {
            const select = document.getElementById(elementId);
            if(select) {
                select.innerHTML = '<option value="all">All Departments</option>';
                result.data.forEach(d => {
                    select.innerHTML += `<option value="${d.id}">${d.name}</option>`;
                });
            }
        }
    } catch (e) {
        console.error(e);
    }
}

