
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

// Disable workspace extra tab strip for OPD forms; OPD windows use internal window headers
if (window.HimsWindowManager) {
    window.HimsWindowManager.enableTabBar = false;
}

// Initialize Desktop-style OPD module
document.addEventListener('DOMContentLoaded', () => {
    if (window.HimsWindowManager) {
        window.HimsWindowManager.enableTabBar = false;
        const existingTabBar = document.getElementById('himsWindowTabBar');
        if (existingTabBar) existingTabBar.remove();
    }
    initOpdDropdowns();
    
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
            displayDate.value = formatGlobalDate(now);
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

    // Keyboard Shortcuts (Ctrl+S, Ctrl+P, Esc)
    document.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.key === 's') {
            e.preventDefault();
            const btn = document.querySelector('button[type="submit"]');
            if(btn) btn.click();
        } else if (e.ctrlKey && e.key === 'p') {
            e.preventDefault();
            printOPDSlip();
        } else if (e.key === 'Escape') {
            document.querySelectorAll('.top-menu .dropdown-content').forEach(menu => {
                menu.classList.add('force-hide');
                menu.classList.remove('show');
            });
            // Close topmost window
            if (window.HimsWindowManager) {
                window.HimsWindowManager.closeActive();
            } else {
                const openWindows = document.querySelectorAll('.modal-overlay[style*="display: block"]');
                if(openWindows.length > 0) {
                    openWindows[openWindows.length-1].style.display = 'none';
                }
            }
        }
    });

    // Load static data
    loadDepartments();

    // Auto-open Edit window
    openWindow('registrationWindow', 'Edit Patient Registration');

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

            if(!data.uhid || !data.opd_number) {
                alert("Please search for a patient first before updating.");
                return;
            }

            if(!confirm("Are you sure you want to update this patient registration?")) {
                return;
            }

            try {
                // Show loading placeholder
                document.body.style.cursor = 'wait';
                
                const res = await fetch('/api/edit_patient/update', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data)
                });
                const result = await res.json();
                
                document.body.style.cursor = 'default';

                if (result.success) {
                    alert('Registration Updated Successfully!');
                } else {
                    alert('Error: ' + result.message);
                }
            } catch (err) {
                document.body.style.cursor = 'default';
                alert('Failed to connect to server.');
            }
        });
    }
});

// Dropdown Menu Handlers for OPD Top Navigation Bar
function initOpdDropdowns() {
    const dropdownItems = document.querySelectorAll('.top-menu .menu-item.dropdown');
    if (!dropdownItems.length) return;

    dropdownItems.forEach(item => {
        const menu = item.querySelector('.dropdown-content');
        if (!menu) return;

        item.addEventListener('mouseenter', () => {
            menu.classList.remove('force-hide');
        });

        item.addEventListener('mouseleave', () => {
            menu.classList.remove('force-hide');
            menu.classList.remove('show');
        });

        item.addEventListener('click', (e) => {
            if (!e.target.closest('.dropdown-content')) {
                dropdownItems.forEach(other => {
                    if (other !== item) {
                        const otherMenu = other.querySelector('.dropdown-content');
                        if (otherMenu) {
                            otherMenu.classList.add('force-hide');
                            otherMenu.classList.remove('show');
                        }
                    }
                });
                menu.classList.remove('force-hide');
                menu.classList.toggle('show');
            }
        });

        menu.addEventListener('click', () => {
            menu.classList.add('force-hide');
            menu.classList.remove('show');
            setTimeout(() => {
                menu.classList.remove('force-hide');
            }, 300);
        });
    });

    document.addEventListener('click', (e) => {
        if (!e.target.closest('.top-menu .menu-item.dropdown')) {
            dropdownItems.forEach(item => {
                const menu = item.querySelector('.dropdown-content');
                if (menu) {
                    menu.classList.add('force-hide');
                    menu.classList.remove('show');
                    setTimeout(() => {
                        menu.classList.remove('force-hide');
                    }, 300);
                }
            });
        }
    });
}

// Window Management
function openWindow(id, title) {
    // Close any open navigation dropdowns when opening a window
    document.querySelectorAll('.top-menu .dropdown-content').forEach(menu => {
        menu.classList.add('force-hide');
        menu.classList.remove('show');
    });
    setTimeout(() => {
        document.querySelectorAll('.top-menu .dropdown-content').forEach(menu => {
            menu.classList.remove('force-hide');
        });
    }, 300);

    const targetEl = document.getElementById(id);
    if (!targetEl) return;

    if (window.HimsWindowManager) {
        window.HimsWindowManager.open(id, {
            title: title || (targetEl.querySelector('.title span, .window-title, #regWindowTitle') ? targetEl.querySelector('.title span, .window-title, #regWindowTitle').innerText.trim() : id),
            defaultWidth: (id === 'registrationWindow') ? 1120 : 1000,
            defaultHeight: (id === 'registrationWindow') ? 620 : 560,
            showTabBar: true,
            showControls: (id !== 'searchWindow' && id !== 'statisticsWindow')
        });
    } else {
        targetEl.style.display = 'block';
    }

    if (title && document.getElementById('regWindowTitle')) {
        document.getElementById('regWindowTitle').innerText = title;
    }
}

function closeWindow(id) {
    if (window.HimsWindowManager) {
        window.HimsWindowManager.close(id);
    } else {
        const targetEl = document.getElementById(id);
        if (targetEl) targetEl.style.display = 'none';
    }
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

// Edit Registration Specific Logic
async function searchEditPatient() {
    const uhid = document.getElementById('search_uhid').value.trim();
    const opd = document.getElementById('search_opd').value.trim();
    const mobile = document.getElementById('search_mobile').value.trim();
    const aadhaar = document.getElementById('search_aadhaar').value.trim();

    if(!uhid && !opd && !mobile && !aadhaar) {
        alert("Please enter at least one search criteria.");
        return;
    }

    document.body.style.cursor = 'wait';
    try {
        const queryParams = new URLSearchParams();
        if(uhid) queryParams.append('uhid', uhid);
        if(opd) queryParams.append('opd', opd);
        if(mobile) queryParams.append('mobile', mobile);
        if(aadhaar) queryParams.append('aadhaar', aadhaar);

        const res = await fetch(`/api/edit_patient/search?${queryParams.toString()}`);
        const result = await res.json();
        
        if (result.success && result.data) {
            populateEditForm(result.data);
            highlightFields(false); // Reset highlights on load
        } else {
            alert("No patient found matching these details.");
        }
    } catch(e) {
        console.error(e);
        alert("Failed to search patient.");
    }
    document.body.style.cursor = 'default';
}

function clearEditSearch() {
    document.getElementById('search_uhid').value = '';
    document.getElementById('search_opd').value = '';
    document.getElementById('search_mobile').value = '';
    document.getElementById('search_aadhaar').value = '';
    document.getElementById('regForm').reset();
}

function refreshPage() {
    location.reload();
}

function populateEditForm(data) {
    const form = document.getElementById('regForm');
    
    // Patient Table Data
    if(form.patient_type) form.patient_type.value = data.patient_type || 'General';
    if(form.source) form.source.value = data.source || 'General';
    document.getElementById('reg_uhid').value = data.uhid || '';
    if(form.name_title) form.name_title.value = data.name_title || 'MR.';
    if(form.patient_name) form.patient_name.value = data.patient_name || '';
    if(form.guardian_name) form.guardian_name.value = data.guardian_name || '';
    if(form.gender) form.gender.value = data.gender || 'Male';
    if(form.city) form.city.value = data.city || 'Bhopal';
    if(form.address) form.address.value = data.address || '';
    if(form.state) form.state.value = data.state || 'MADHYA PRADESH';
    if(form.age) form.age.value = data.age || '';
    if(form.age_unit) form.age_unit.value = data.age_unit || 'Years';
    if(form.phone) form.phone.value = data.phone || '';
    if(form.sms_alert) form.sms_alert.checked = (data.sms_alert == 1 || data.sms_alert == 'true' || data.sms_alert == 'on');
    if(form.id_proof_type) form.id_proof_type.value = data.id_proof_type || 'Aadhar';
    if(form.id_proof_no) form.id_proof_no.value = data.id_proof_no || '';

    // OPD Visit Table Data
    document.getElementById('reg_opd_number').value = data.opd_number || '';
    
    if(data.visit_date) {
        document.getElementById('displayDate').value = data.visit_date;
        const d = new Date(data.visit_date.split('-').reverse().join('-')); // assuming DD-MM-YYYY
        if(!isNaN(d)) {
            document.getElementById('displayDay').value = d.toLocaleDateString('en-US', { weekday: 'long' });
        }
    }
    
    if(form.department_id) form.department_id.value = data.department_id || '';
    loadDoctors().then(() => {
        if(form.doctor_id) form.doctor_id.value = data.doctor_id || '';
    });
    if(form.unit) form.unit.value = data.unit || 'Unit-1';
    if(form.registration_fee) form.registration_fee.value = data.registration_fee || '500';
    if(form.payment_mode) form.payment_mode.value = data.payment_mode || 'Cash';

    // Add change listeners for highlighting
    addHighlightListeners();
}

function addHighlightListeners() {
    const inputs = document.getElementById('regForm').querySelectorAll('input, select');
    inputs.forEach(input => {
        if(!input.readOnly) {
            // Store original value
            input.dataset.original = input.type === 'checkbox' ? input.checked : input.value;
            input.addEventListener('change', function() {
                const current = this.type === 'checkbox' ? this.checked : this.value;
                if(current.toString() !== this.dataset.original.toString()) {
                    this.style.border = '2px solid #3b82f6';
                } else {
                    this.style.border = '';
                }
            });
        }
    });
}

function highlightFields(reset = false) {
    const inputs = document.getElementById('regForm').querySelectorAll('input, select');
    inputs.forEach(input => {
        input.style.border = '';
    });
}

function printOPDSlip() {
    alert("Printing OPD Slip...");
}

function showPreviousVisits() {
    alert("Showing previous visits functionality not implemented yet.");
}

function clearForm() {
    document.getElementById('regForm').reset();
    highlightFields(true);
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
                const dateStr = formatGlobalDate(dateObj);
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

const btnExportSearch = document.getElementById('btn_export_search');
if (btnExportSearch) {
    btnExportSearch.addEventListener('click', () => {
        const tbody = document.getElementById('search_results_body');
        if (!tbody) return;
        const rows = tbody.querySelectorAll('tr');
        if (rows.length === 0 || (rows.length === 1 && rows[0].innerText.includes('No records found'))) {
            alert('No records found to export.');
            return;
        }

        const headers = ['Visit Date', 'Time', 'UHID/C.R.', 'Patient Name', 'Address', 'City/Village', 'State', 'Age/Sex'];
        const csvLines = [headers.join(',')];

        rows.forEach(tr => {
            const cols = tr.querySelectorAll('td');
            if (cols.length >= 8) {
                const values = Array.from(cols).map(td => `"${td.innerText.replace(/"/g, '""').trim()}"`);
                csvLines.push(values.join(','));
            }
        });

        const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const todayStr = new Date().toISOString().split('T')[0];
        a.download = `Outdoor_Patient_Search_${todayStr}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    });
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
    if (displayDate) displayDate.value = formatGlobalDate(now);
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
