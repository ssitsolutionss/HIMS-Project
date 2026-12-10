
function formatGlobalDate(dateInput) {
    if (!dateInput) return '';
    if (typeof window.formatDate === 'function') {
        const res = window.formatDate(dateInput);
        return res === '--' ? '' : res;
    }
    const str = String(dateInput).trim();
    const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (isoMatch) {
        return `${String(isoMatch[3]).padStart(2, '0')}-${String(isoMatch[2]).padStart(2, '0')}-${isoMatch[1]}`;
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
    restoreActiveJobIfAny();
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

        const revisitDisplayDate = document.getElementById('revisit_displayDate');
        if(revisitDisplayDate && !revisitDisplayDate.value) {
            revisitDisplayDate.value = formatGlobalDate(now);
        }
        const revisitDisplayDay = document.getElementById('revisit_displayDay');
        if(revisitDisplayDay && !revisitDisplayDay.value) {
            revisitDisplayDay.value = dayStr;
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

    // Keyboard Shortcuts (F1, F2, Escape)
    document.addEventListener('keydown', (e) => {
        if (e.key === 'F1') {
            e.preventDefault();
            openWindow('registrationWindow', 'Out Patient Registration');
        } else if (e.key === 'F2') {
            e.preventDefault();
            openWindow('revisitWindow', 'Out Patient Revisit');
        } else if (e.key === 'Escape') {
            document.querySelectorAll('.top-menu .dropdown-content').forEach(menu => {
                menu.classList.add('force-hide');
                menu.classList.remove('show');
            });
            if (window.HimsWindowManager && window.HimsWindowManager.activeWindowId) {
                window.HimsWindowManager.closeActive();
            } else {
                const bulkWin = document.getElementById('bulkEntryWindow');
                if (bulkWin && bulkWin.style.display !== 'none') {
                    closeBulkEntryWindow();
                    return;
                }
                const openWindows = document.querySelectorAll('.modal-overlay:not([style*="display: none"])');
                if (openWindows.length > 0) {
                    openWindows[openWindows.length - 1].style.display = 'none';
                }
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

            // Frontend validation for Pediatrics age restriction (< 18 years)
            const deptSelect = document.getElementById('v_department');
            const selectedDeptText = deptSelect ? (deptSelect.options[deptSelect.selectedIndex]?.text || '').toLowerCase() : '';
            const ageVal = parseInt(data.age) || 0;
            const ageUnitVal = (data.age_unit || 'Years').toLowerCase();
            if ((selectedDeptText.includes('paediatric') || selectedDeptText.includes('pediatric') || String(data.department_id) === '3') && ageUnitVal === 'years' && ageVal >= 18) {
                alert("Pediatrics patients must be below 18 years of age.");
                return;
            }

            try {
                const res = await fetch('/api/register_visit', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data)
                });
                const result = await res.json();
                
                if (result.success) {
                    alert(`Saved Successfully!\n\nUHID No.: ${result.uhid}\nToken: ${result.token_number}`);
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

    // Revisit Form Submit
    const revisitForm = document.getElementById('revisitForm');
    if (revisitForm) {
        revisitForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const formData = new FormData(e.target);
            const data = Object.fromEntries(formData.entries());

            // Handle checkboxes
            data.is_mlc = formData.get('is_mlc') ? 'on' : 'off';
            data.sms_alert = formData.get('sms_alert') ? 'on' : 'off';

            // Frontend validation for Pediatrics age restriction (< 18 years)
            const deptSelect = document.getElementById('revisit_v_department');
            const selectedDeptText = deptSelect ? (deptSelect.options[deptSelect.selectedIndex]?.text || '').toLowerCase() : '';
            const ageVal = parseInt(data.age) || 0;
            const ageUnitVal = (data.age_unit || 'Years').toLowerCase();
            if ((selectedDeptText.includes('paediatric') || selectedDeptText.includes('pediatric') || String(data.department_id) === '3') && ageUnitVal === 'years' && ageVal >= 18) {
                alert("Pediatrics patients must be below 18 years of age.");
                return;
            }

            try {
                const res = await fetch('/api/register_visit', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data)
                });
                const result = await res.json();
                
                if (result.success) {
                    alert(`Saved Successfully!\n\nUHID No.: ${result.uhid}\nToken: ${result.token_number}`);
                    e.target.reset();
                    updateClock();
                } else {
                    alert('Error: ' + result.message);
                }
            } catch (err) {
                alert('Failed to connect to server.');
            }
        });
    }

    // Auto-open OPD Bulk Entry ONLY if a backend job is actively Running.
    (async () => {
        try {
            const res = await fetch('/api/opd/bulk_job/active');
            const data = await res.json();
            if (data.success && data.active && data.job && data.job.status === 'Running') {
                openBulkEntryWindow();
            }
        } catch (e) { /* ignore */ }
    })();

    // Open appropriate window ONLY if explicitly requested via URL query params (e.g. ?action=revisit)
    const urlParams = new URLSearchParams(window.location.search);
    const reqAction = (urlParams.get('action') || urlParams.get('mode') || '').toLowerCase();
    if (reqAction === 'revisit') {
        openWindow('revisitWindow', 'Out Patient Revisit');
    } else if (reqAction === 'edit') {
        openWindow('editRegistrationWindow', 'Edit Patient Registration');
    } else if (reqAction === 'death') {
        openWindow('deathRegistrationWindow', 'Out Patient Death Registration');
    } else if (reqAction === 'register' || reqAction === 'registration' || reqAction === 'new') {
        openWindow('registrationWindow', 'Out Patient Registration');
    }
    // When no explicit action is specified in the URL (such as on normal page refresh/load),
    // no registration window is opened automatically. The user sees the clean OPD main page with its menu.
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

        item.addEventListener('mousemove', () => {
            if (menu.classList.contains('force-hide')) {
                menu.classList.remove('force-hide');
            }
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

    // Support separate Out Patient Revisit window
    if (id === 'registrationWindow' && title === 'Out Patient Revisit') {
        id = 'revisitWindow';
    }

    const targetEl = document.getElementById(id);
    if (!targetEl) return;

    const isAlreadyOpen = window.HimsWindowManager && window.HimsWindowManager.windows.has(id);
    
    // Auto-fetch next UHID for fresh Out Patient Registration
    if (id === 'registrationWindow' && !isAlreadyOpen) {
        const uhidInput = document.getElementById('reg_uhid');
        if (uhidInput && !uhidInput.value) {
            fetch('/api/next_uhid')
                .then(r => r.json())
                .then(data => {
                    if (data.success && !uhidInput.value) {
                        uhidInput.value = data.next_uhid;
                    }
                })
                .catch(e => console.error("Failed to fetch next UHID", e));
        }
    }

    const isReportWindow = [
        'patientDetailReportWindow', 'unitWiseReportWindow', 'departmentWiseReportWindow',
        'newOldWiseReportWindow', 'maleFemaleWiseReportWindow', 'areaWiseReportWindow',
        'timeWiseReportWindow', 'mlcReportWindow', 'patientDeathReportWindow', 'statisticsWindow'
    ].includes(id);

    if (window.HimsWindowManager) {
        window.HimsWindowManager.open(id, {
            title: title || (targetEl.querySelector('.title span, .window-title, #regWindowTitle, #revisitWindowTitle, #editRegWindowTitle, #deathRegWindowTitle') ? targetEl.querySelector('.title span, .window-title, #regWindowTitle, #revisitWindowTitle, #editRegWindowTitle, #deathRegWindowTitle').innerText.trim() : id),
            defaultWidth: (id === 'registrationWindow' || id === 'revisitWindow' || id === 'editRegistrationWindow' || id === 'deathRegistrationWindow' || id === 'bulkEntryWindow') ? 1120 : ((id === 'searchWindow' || isReportWindow) ? 1060 : 980),
            defaultHeight: (id === 'registrationWindow' || id === 'revisitWindow' || id === 'editRegistrationWindow' || id === 'deathRegistrationWindow' || id === 'bulkEntryWindow') ? 600 : (id === 'searchWindow' ? 580 : 560),
            showTabBar: true,
            showControls: false
        });
    } else {
        targetEl.style.display = 'block';
    }
    
    if (title && document.getElementById('regWindowTitle') && id === 'registrationWindow') {
        document.getElementById('regWindowTitle').innerText = title;
    }

    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const todayLocal = `${year}-${month}-${day}`;

    const reportDateFields = {
        'patientDetailReportWindow': ['pdr_from_date', 'pdr_to_date'],
        'departmentWiseReportWindow': ['dwr_from_date', 'dwr_to_date'],
        'unitWiseReportWindow': ['uwr_from_date', 'uwr_to_date'],
        'newOldWiseReportWindow': ['nowr_from_date', 'nowr_to_date'],
        'maleFemaleWiseReportWindow': ['mfwr_from_date', 'mfwr_to_date'],
        'areaWiseReportWindow': ['awr_from_date', 'awr_to_date'],
        'timeWiseReportWindow': ['twr_from_date', 'twr_to_date'],
        'mlcReportWindow': ['mlcw_from_date', 'mlcw_to_date'],
        'patientDeathReportWindow': ['pdw_from_date', 'pdw_to_date'],
        'statisticsWindow': ['stat_from_date', 'stat_to_date']
    };

    if (reportDateFields[id]) {
        const [fromId, toId] = reportDateFields[id];
        const fromEl = document.getElementById(fromId);
        const toEl = document.getElementById(toId);
        if (fromEl && !fromEl.value) {
            if (fromEl._flatpickr) fromEl._flatpickr.setDate(todayLocal);
            else fromEl.value = todayLocal;
        }
        if (toEl && !toEl.value) {
            if (toEl._flatpickr) toEl._flatpickr.setDate(todayLocal);
            else toEl.value = todayLocal;
        }
    }
}

function closeWindow(id) {
    if (window.HimsWindowManager) {
        window.HimsWindowManager.close(id);
    } else {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    }
}

// API Calls
async function loadDepartments() {
    try {
        const res = await fetch('/api/departments');
        const result = await res.json();
        if (result.success) {
            ['v_department', 'v_death_department', 'edit_v_department', 'revisit_v_department', 'dwr_department', 'uwr_department', 'twr_department'].forEach(selId => {
                const select = document.getElementById(selId);
                if (select) {
                    const isFilter = selId.includes('wr_');
                    select.innerHTML = isFilter ? '<option value="all">All Departments</option>' : '<option value="">Select Department</option>';
                    result.data.forEach(d => {
                        select.innerHTML += `<option value="${d.id}">${d.name}</option>`;
                    });
                }
            });
        }
    } catch (e) {
        console.error(e);
    }
}

async function loadDoctors(prefix = '') {
    const deptSelect = document.getElementById(prefix === 'death_' ? 'v_death_department' : (prefix ? prefix + 'v_department' : 'v_department'));
    const docSelect = document.getElementById(prefix === 'death_' ? 'v_death_doctor' : (prefix ? prefix + 'v_doctor' : 'v_doctor'));
    if (!deptSelect || !docSelect) return;

    const deptId = deptSelect.value;
    docSelect.innerHTML = '<option value="">Select Doctor</option>';
    if (!deptId) return;

    try {
        const res = await fetch(`/api/doctors?department_id=${deptId}`);
        const result = await res.json();
        if (result.success) {
            result.data.forEach(d => {
                docSelect.innerHTML += `<option value="${d.id}">${d.name}</option>`;
            });
        }
    } catch (e) {
        console.error(e);
    }
}

// Edit Patient Registration Logic (when opened from OPD module)
async function searchEditPatient() {
    const uhid = (document.getElementById('edit_search_uhid')?.value || '').trim();
    const opd = (document.getElementById('edit_search_opd')?.value || '').trim();
    const mobile = (document.getElementById('edit_search_mobile')?.value || '').trim();
    const aadhaar = (document.getElementById('edit_search_aadhaar')?.value || '').trim();

    if (!uhid && !opd && !mobile && !aadhaar) {
        alert("Please enter at least one search criteria.");
        return;
    }

    document.body.style.cursor = 'wait';
    try {
        const queryParams = new URLSearchParams();
        if (uhid) queryParams.append('uhid', uhid);
        if (opd) queryParams.append('opd', opd);
        if (mobile) queryParams.append('mobile', mobile);
        if (aadhaar) queryParams.append('aadhaar', aadhaar);

        const res = await fetch(`/api/edit_patient/search?${queryParams.toString()}`);
        const result = await res.json();
        
        if (result.success && result.data) {
            populateEditForm(result.data);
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
    const sUhid = document.getElementById('edit_search_uhid');
    const sOpd = document.getElementById('edit_search_opd');
    const sMobile = document.getElementById('edit_search_mobile');
    const sAadhaar = document.getElementById('edit_search_aadhaar');
    const form = document.getElementById('editRegForm');
    if (sUhid) sUhid.value = '';
    if (sOpd) sOpd.value = '';
    if (sMobile) sMobile.value = '';
    if (sAadhaar) sAadhaar.value = '';
    if (form) form.reset();
}

function populateEditForm(data) {
    const form = document.getElementById('editRegForm');
    if (!form) return;
    
    if (form.patient_type) form.patient_type.value = data.patient_type || 'General';
    if (form.source) form.source.value = data.source || 'General';
    const regUhid = document.getElementById('edit_reg_uhid');
    if (regUhid) regUhid.value = data.uhid || '';
    if (form.name_title) form.name_title.value = data.name_title || 'MR.';
    if (form.patient_name) form.patient_name.value = data.patient_name || '';
    if (form.guardian_name) form.guardian_name.value = data.guardian_name || '';
    if (form.gender) form.gender.value = data.gender || 'Male';
    if (form.city) form.city.value = data.city || 'Bhopal';
    if (form.address) form.address.value = data.address || '';
    if (form.state) form.state.value = data.state || 'MADHYA PRADESH';
    if (form.age) form.age.value = data.age || '';
    if (form.age_unit) form.age_unit.value = data.age_unit || 'Years';
    if (form.phone) form.phone.value = data.phone || '';
    if (form.sms_alert) form.sms_alert.checked = (data.sms_alert == 1 || data.sms_alert == 'true' || data.sms_alert == 'on');
    if (form.id_proof_type) form.id_proof_type.value = data.id_proof_type || 'Aadhar';
    if (form.id_proof_no) form.id_proof_no.value = data.id_proof_no || '';

    const opdNum = document.getElementById('edit_reg_opd_number');
    if (opdNum) opdNum.value = data.opd_number || '';
    
    if (data.visit_date) {
        const dDate = document.getElementById('edit_displayDate');
        if (dDate) dDate.value = data.visit_date;
        const d = new Date(data.visit_date.split('-').reverse().join('-'));
        const dDay = document.getElementById('edit_displayDay');
        if (!isNaN(d) && dDay) {
            dDay.value = d.toLocaleDateString('en-US', { weekday: 'long' });
        }
    }
    
    if (form.department_id) {
        form.department_id.value = data.department_id || '';
        loadDoctors('edit_').then(() => {
            if (form.doctor_id) form.doctor_id.value = data.doctor_id || '';
        });
    }
    if (form.unit) form.unit.value = data.unit || 'Unit-1';
    if (form.registration_fee) form.registration_fee.value = data.registration_fee || '500';
    if (form.payment_mode) form.payment_mode.value = data.payment_mode || 'Cash';
}

// Bind editRegForm submit handler
document.addEventListener('DOMContentLoaded', () => {
    const editForm = document.getElementById('editRegForm');
    if (editForm) {
        editForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const formData = new FormData(e.target);
            const data = Object.fromEntries(formData.entries());

            data.is_mlc = formData.get('is_mlc') ? 'on' : 'off';
            data.sms_alert = formData.get('sms_alert') ? 'on' : 'off';

            if (!data.uhid || !data.opd_number) {
                alert("Please search for a patient first before updating.");
                return;
            }

            if (!confirm("Are you sure you want to update this patient registration?")) {
                return;
            }

            try {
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

// UHID Lookup feature (for Registration & Revisit)
function setupUhidLookup(inputId, formId, deptId, searchBtnId) {
    const inputEl = document.getElementById(inputId);
    if (!inputEl) return;

    const fetchPatientData = async (e) => {
        const q = (e && e.target ? e.target.value : inputEl.value).trim();
        if (!q) return;

        try {
            const res = await fetch(`/api/patients/search?q=${encodeURIComponent(q)}`);
            const result = await res.json();
            
            if (result.success && result.data.length > 0) {
                const p = result.data[0]; 
                
                // Auto-fill form
                const form = document.getElementById(formId);
                if (!form) return;
                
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
                };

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
                const deptSelect = document.getElementById(deptId);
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

    inputEl.addEventListener('blur', fetchPatientData);
    inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            fetchPatientData({ target: inputEl });
        }
    });

    const searchBtn = document.getElementById(searchBtnId);
    if (searchBtn) {
        searchBtn.addEventListener('click', () => {
            fetchPatientData({ target: inputEl });
        });
    }
}

setupUhidLookup('reg_uhid', 'regForm', 'v_department', 'btn_search_uhid');
setupUhidLookup('revisit_reg_uhid', 'revisitForm', 'revisit_v_department', 'btn_search_uhid_revisit');

// Robust Desktop Window Dragging Logic for Modern Windows (OPD Registration, Death Registration)
let highestModernWinZIndex = 1050;

document.querySelectorAll('.modern-window').forEach(windowEl => {
    // Bring to front on any click inside the window
    windowEl.addEventListener('mousedown', () => {
        highestModernWinZIndex++;
        windowEl.style.zIndex = highestModernWinZIndex;
    });

    const header = windowEl.querySelector('.window-header-modern');
    if (!header) return;

    header.style.cursor = 'move';
    header.style.userSelect = 'none';

    header.addEventListener('mousedown', (e) => {
        // Prevent unwanted dragging when interacting with form controls, buttons, links, etc.
        if (e.target.closest('button, input, select, textarea, a, .win-btn, .btn, .btn-small, [role="button"], label, input[type="checkbox"]')) {
            return;
        }
        if (e.button !== 0) return; // Only drag on primary left click
        e.preventDefault();

        highestModernWinZIndex++;
        windowEl.style.zIndex = highestModernWinZIndex;

        // Obtain exact current bounding rect relative to viewport
        const rect = windowEl.getBoundingClientRect();
        windowEl.style.position = 'fixed';
        windowEl.style.transform = 'none';
        windowEl.style.left = rect.left + 'px';
        windowEl.style.top = rect.top + 'px';
        windowEl.style.right = 'auto';
        windowEl.style.bottom = 'auto';

        const startX = e.clientX;
        const startY = e.clientY;
        const startLeft = rect.left;
        const startTop = rect.top;

        header.style.cursor = 'grabbing';

        function onMouseMove(moveEvent) {
            const dx = moveEvent.clientX - startX;
            const dy = moveEvent.clientY - startY;

            let newLeft = startLeft + dx;
            let newTop = startTop + dy;

            // Clamping within visible workspace bounds so window is never lost
            const topMenu = document.querySelector('.top-menu');
            const minTop = topMenu ? topMenu.offsetHeight : 0;
            const statusBar = document.querySelector('.status-bar');
            const maxTop = window.innerHeight - (statusBar ? statusBar.offsetHeight : 0) - 40;

            const minLeft = -(windowEl.offsetWidth - 100);
            const maxLeft = window.innerWidth - 100;

            newTop = Math.max(minTop, Math.min(newTop, maxTop));
            newLeft = Math.max(minLeft, Math.min(newLeft, maxLeft));

            windowEl.style.left = newLeft + 'px';
            windowEl.style.top = newTop + 'px';
        }

        function onMouseUp() {
            header.style.cursor = 'move';
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
        }

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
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

        const headers = ['Visit Date', 'Time', 'UHID No.', 'Patient Name', 'Address', 'City/Village', 'State', 'Age/Sex'];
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
    if (id === 'patientDetailReportWindow') {
        const today = new Date().toISOString().split('T')[0];
        const f = document.getElementById('pdr_from_date');
        const t = document.getElementById('pdr_to_date');
        if (f && !f.value) f.value = today;
        if (t && !t.value) t.value = today;
        if (typeof loadPatientDetailReport === 'function') {
            loadPatientDetailReport();
        }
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
            const form = document.getElementById('editRegForm');
            form.elements['uhid'].value = p.uhid || '';
            form.elements['opd_number'].value = p.opd_number || '';
            form.elements['patient_type'].value = p.patient_type || 'General';
            form.elements['source'].value = p.source || 'General';
            form.elements['name_title'].value = p.name_title || 'MR.';
            form.elements['patient_name'].value = p.patient_name || '';
            form.elements['guardian_relation'].value = p.guardian_relation || 'W/o';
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
    if (!form.checkValidity()) { form.reportValidity(); return; }
    const formData = new FormData(form);
    const data = Object.fromEntries(formData.entries());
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
            loadSummary();
        } else {
            alert('Failed to update: ' + result.error);
        }
    } catch (e) {
        console.error('Error updating registration', e);
        alert('An error occurred while updating the registration.');
    }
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
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 12px; margin: 20px; }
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

const openWindowOpdReportHooks = window.openWindow;
window.openWindow = function(id, title) {
    if (openWindowOpdReportHooks) openWindowOpdReportHooks(id, title);
    
    const now = new Date();
    const isoDate = now.toISOString().split('T')[0];
    
    const map = {
        'unitWiseReportWindow': { f: 'uwr_from_date', t: 'uwr_to_date', tbody: 'uwr_tbody', c: 'uwr_total_count' },
        'newOldWiseReportWindow': { f: 'nowr_from_date', t: 'nowr_to_date', tbody: 'nowr_tbody', c: 'nowr_total_count' },
        'maleFemaleWiseReportWindow': { f: 'mfwr_from_date', t: 'mfwr_to_date', tbody: 'mfwr_tbody', c: 'mfwr_total_count' },
        'areaWiseReportWindow': { f: 'awr_from_date', t: 'awr_to_date', tbody: 'awr_tbody', c: 'awr_total_count' },
        'timeWiseReportWindow': { f: 'twr_from_date', t: 'twr_to_date', tbody: 'twr_tbody', c: 'twr_total_count' },
        'mlcReportWindow': { f: 'mlcw_from_date', t: 'mlcw_to_date', tbody: 'mlcw_tbody', c: 'mlcw_total_count' },
        'opdPatientDeathReportWindow': { f: 'opd_death_from', t: 'opd_death_to', tbody: 'opd_death_tbody', c: 'opd_death_count' }
    };
    
    if(map[id]) {
        const fEl = document.getElementById(map[id].f);
        const tEl = document.getElementById(map[id].t);
        if (fEl) {
            if (fEl._flatpickr) fEl._flatpickr.setDate(isoDate);
            else fEl.value = isoDate;
        }
        if (tEl) {
            if (tEl._flatpickr) tEl._flatpickr.setDate(isoDate);
            else tEl.value = isoDate;
        }
        document.getElementById(map[id].tbody).innerHTML = '';
        document.getElementById(map[id].c).innerText = '0';
        
        if(id === 'timeWiseReportWindow' && typeof loadDepartmentsForDropdown === 'function') {
            loadDepartmentsForDropdown('twr_department');
        }
        if(id === 'unitWiseReportWindow' && typeof loadDepartmentsForDropdown === 'function') {
            loadDepartmentsForDropdown('uwr_department').then(() => {
                onUnitWiseDepartmentChange();
                // Auto-load today's report
                setTimeout(() => loadUnitWiseReport(), 200);
            });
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



// ==========================================
// OPD BULK ENTRY AUTOMATION LOGIC
// ==========================================

document.addEventListener('keydown', function(e) {
    if (e.shiftKey && e.key.toLowerCase() === 'a') {
        const activeNode = document.activeElement ? document.activeElement.nodeName.toLowerCase() : '';
        if (['input', 'textarea', 'select'].includes(activeNode)) {
            return; // Ignore if typing
        }
        e.preventDefault();
        openBulkEntryWindow();
    }
});

let bulkDepartmentsData = [];
let automationRunning = false;
let automationStopRequested = false;

function openBulkEntryWindow() {
    // Hide other modal windows
    document.querySelectorAll('.modal-overlay').forEach(el => el.style.display = 'none');
    const win = document.getElementById('bulkEntryWindow');
    if (!win) return;
    win.style.display = 'block';

    // Fetch and load departments for bulk entry
    fetch('/api/departments')
        .then(r => r.json())
        .then(res => {
            if (res.success) {
                bulkDepartmentsData = res.data;
                populateBulkSummaryTables(bulkDepartmentsData);
            }
        }).catch(e => console.error("Error loading departments for bulk entry", e));
        
    fetchExistingOPDData();
    updateExcelStatusBadge();
    updateOpdNextRegistrationId();

    // Restore any active/running job from backend (persists across browser close/refresh)
    restoreActiveJobIfAny();
}

let lastKnownNextUhid = '--';
async function updateOpdNextRegistrationId() {
    try {
        const res = await fetch('/api/next_uhid');
        const data = await res.json();
        if (data.success && data.next_uhid) {
            lastKnownNextUhid = data.next_uhid;
            const el = document.getElementById('bulkNextTimerText');
            if (el && !automationRunning) {
                el.innerText = `Next Registration ID: ${data.next_uhid}`;
            }
        }
    } catch (e) {}
}

async function updateExcelStatusBadge() {
    try {
        const res = await fetch('/api/bulk/excel_status');
        const data = await res.json();
        if (data.success) {
            const badge = document.getElementById('excelAvailableBadge');
            if (badge) {
                const availMale = data.availableMale ?? data.unassigned_male ?? 0;
                const availFemale = data.availableFemale ?? data.unassigned_female ?? 0;
                badge.innerText = `${data.unassigned} Avail (${data.total} Total)`;
                badge.title = `Unassigned: ${data.unassigned} (Male: ${availMale}, Female: ${availFemale}) | Total: ${data.total}`;
            }
        }
    } catch (e) {
        console.error("Failed to fetch excel status", e);
    }
}

async function triggerExcelImportPrompt() {
    const confirmImport = confirm("Load patient data from 'OPD bulk entry data.xlsx' into the database Excel Pool?\n\nThis will validate records, map all demographics, and assign a unique import batch ID.");
    if (!confirmImport) return;
    try {
        const res = await fetch('/api/bulk/import_excel', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ maxRows: 5000 })
        });
        const data = await res.json();
        if (data.success) {
            alert(`Excel Import Succeeded!\n\nBatch ID: ${data.batchId || '--'}\nImported: ${data.importedCount ?? 0}\nSkipped: ${data.skippedCount ?? 0}\nTotal Rows in Excel: ${data.totalRowsInExcel ?? 0}`);
            updateExcelStatusBadge();
        } else {
            alert(`Import Failed: ${data.message || data.error}`);
        }
    } catch (e) {
        alert("Failed to connect to backend for Excel import: " + e.message);
    }
}

function closeBulkEntryWindow() {
    // Backend job continues running even after window is closed.
    // Stop frontend polling to save resources, but do NOT stop the backend job.
    stopPolling();
    automationRunning = false;
    document.getElementById('bulkEntryWindow').style.display = 'none';
}

async function populateBulkSummaryTables(departments) {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const today = `${year}-${month}-${day}`;
    
    const tbodyLeft = document.getElementById('bulkSummaryBodyLeft');
    tbodyLeft.innerHTML = '';
    const seen = new Set();
    let uniqueDepts = (departments || []).filter(dept => {
        if (!dept || !dept.name) return false;
        
        let dName = dept.name.trim();
        
        // Filter out Cardiology and Neurology
        const lowerName = dName.toLowerCase();
        if (lowerName === 'cardiology' || lowerName === 'neurology') {
            return false;
        }

        // Rename Emergency to Emergency Medicine
        if (lowerName === 'emergency') {
            dName = 'Emergency Medicine';
            dept.name = 'Emergency Medicine';
        }

        if (seen.has(dName)) return false;
        seen.add(dName);
        return true;
    });

    // Custom sort order for Left Panel
    const order = [
        "Emergency Medicine",
        "General Medicine",
        "General Surgery",
        "Orthopaedics",
        "Paediatrics",
        "Obstetrics & Gynaecology",
        "ENT",
        "Ophthalmology",
        "Dermatology"
    ];

    uniqueDepts.sort((a, b) => {
        const indexA = order.indexOf(a.name.trim());
        const indexB = order.indexOf(b.name.trim());
        
        if (indexA !== -1 && indexB !== -1) return indexA - indexB;
        if (indexA !== -1) return -1;
        if (indexB !== -1) return 1;
        
        return a.name.localeCompare(b.name);
    });

    for (const dept of uniqueDepts) {
        let unitOptions = getDepartmentUnitOptions(dept.name);

        tbodyLeft.innerHTML += `
            <tr data-dept-id="${dept.id}" data-dept-name="${dept.name}">
                <td style="padding: 3px 5px; border: 1px solid #ccc; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${dept.name}">${dept.name}</td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;">
                    <select class="b-unit" style="width: 100%; box-sizing: border-box; font-size: 11px;">${unitOptions}</select>
                </td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="b-new-m" min="0" value="0" style="width: 100%; text-align: center; box-sizing: border-box; font-size: 11px;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="b-new-f" min="0" value="0" style="width: 100%; text-align: center; box-sizing: border-box; font-size: 11px;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="b-rev-m" min="0" value="0" style="width: 100%; text-align: center; box-sizing: border-box; font-size: 11px;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="b-rev-f" min="0" value="0" style="width: 100%; text-align: center; box-sizing: border-box; font-size: 11px;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="date" class="b-date-from" value="${today}" style="width: 100%; border: 1px solid #ddd; box-sizing: border-box; font-size: 10px;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="date" class="b-date-to" value="${today}" style="width: 100%; border: 1px solid #ddd; box-sizing: border-box; font-size: 10px;"></td>
            </tr>
        `;
    }
}

function fetchExistingOPDData() {
    const tbodyRight = document.getElementById('bulkExistingDataBody');
    tbodyRight.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 10px;">Loading...</td></tr>';
    
    const today = new Date().toISOString().split('T')[0];
    
    fetch(`/api/bulk_entry_summary?from_date=${today}&to_date=${today}`)
        .then(r => r.json())
        .then(res => {
            if (res.success && res.data.length > 0) {
                tbodyRight.innerHTML = '';
                let gNewMale = 0, gNewFemale = 0, gRevisitMale = 0, gRevisitFemale = 0, gTotal = 0;
                
                const grouped = {};
                res.data.forEach((row) => {
                    const dept = row.department_name || 'N/A';
                    if (!grouped[dept]) {
                        grouped[dept] = {
                            department_name: dept,
                            new_male: 0, new_female: 0,
                            revisit_male: 0, revisit_female: 0,
                            total: 0
                        };
                    }
                    grouped[dept].new_male += row.new_male || 0;
                    grouped[dept].new_female += row.new_female || 0;
                    grouped[dept].revisit_male += row.revisit_male || 0;
                    grouped[dept].revisit_female += row.revisit_female || 0;
                    grouped[dept].total += row.total || 0;
                });

                const groupedData = Object.values(grouped);
                groupedData.sort((a, b) => a.department_name.localeCompare(b.department_name));

                groupedData.forEach((row) => {
                    gNewMale += row.new_male;
                    gNewFemale += row.new_female;
                    gRevisitMale += row.revisit_male;
                    gRevisitFemale += row.revisit_female;
                    gTotal += row.total;
                    
                    tbodyRight.innerHTML += `
                        <tr style="background: #eaeaea; color: #333;">
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: left;">${row.department_name}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">${row.new_male}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">${row.new_female}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">${row.revisit_male}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">${row.revisit_female}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center; font-weight: bold;">${row.total}</td>
                        </tr>
                    `;
                });
                
                // Add Grand Total Row
                tbodyRight.innerHTML += `
                    <tr style="background: #d0d0d0; color: #000; font-weight: bold;">
                        <td style="padding: 5px; border: 1px solid #bbb; text-align: right;">GRAND TOTAL:</td>
                        <td style="padding: 5px; border: 1px solid #bbb; text-align: center;">${gNewMale}</td>
                        <td style="padding: 5px; border: 1px solid #bbb; text-align: center;">${gNewFemale}</td>
                        <td style="padding: 5px; border: 1px solid #bbb; text-align: center;">${gRevisitMale}</td>
                        <td style="padding: 5px; border: 1px solid #bbb; text-align: center;">${gRevisitFemale}</td>
                        <td style="padding: 5px; border: 1px solid #bbb; text-align: center;">${gTotal}</td>
                    </tr>
                `;
            } else {
                tbodyRight.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 10px;">No records found today.</td></tr>';
            }
        }).catch(e => {
            tbodyRight.innerHTML = '<tr><td colspan="6" style="text-align: center; padding: 10px;">Ready. (Data fetch error)</td></tr>';
        });
}

async function generateBulkDataRows() {
    if (automationRunning) {
        alert("Automation is currently running.");
        return;
    }
    const bulkBody = document.getElementById('bulkPatientBody');
    bulkBody.innerHTML = ''; 
    let sno = 1;
    let hasValidationErrors = false;

    const rows = document.getElementById('bulkSummaryBodyLeft').querySelectorAll('tr');
    
    for (const row of rows) {
        const deptId = row.dataset.deptId;
        const deptName = row.dataset.deptName;
        const unit = row.querySelector('.b-unit').value;
        
        const newM = parseInt(row.querySelector('.b-new-m').value) || 0;
        const newF = parseInt(row.querySelector('.b-new-f').value) || 0;
        const revM = parseInt(row.querySelector('.b-rev-m').value) || 0;
        const revF = parseInt(row.querySelector('.b-rev-f').value) || 0;
        const dateFrom = row.querySelector('.b-date-from').value;
        const dateTo = row.querySelector('.b-date-to').value;
        
        if (newM > 0 || newF > 0 || revM > 0 || revF > 0) {
            if (!unit) {
                alert(`Please select Unit for ${deptName}.`);
                hasValidationErrors = true;
                break;
            }
        }

        if (newM < 0 || newF < 0 || revM < 0 || revF < 0) {
            alert(`Quantities cannot be negative for ${deptName}.`);
            hasValidationErrors = true;
            break;
        }

        if ((revM > 0 || revF > 0)) {
            if (!dateFrom || !dateTo) {
                alert(`Please select Date From and Date To for Revisit patients in ${deptName}.`);
                hasValidationErrors = true;
                break;
            }
            if (dateFrom > dateTo) {
                alert(`Date From cannot be greater than Date To in ${deptName}.`);
                hasValidationErrors = true;
                break;
            }
        }

        // Fetch department/unit clinical configuration (Diagnosis & Mapped Investigations)
        let config = {
            diagnosis: 'General Health Checkup',
            investigation_name: 'Complete Blood Count (CBC)',
            inv_test_code: 'LAB-CBC',
            inv_amount: 350,
            investigations: []
        };
        if (newM > 0 || newF > 0 || revM > 0 || revF > 0) {
            try {
                const confRes = await fetch(`/api/opd/bulk/config?department_id=${deptId}&unit=${unit}`);
                const confData = await confRes.json();
                if (confData.success) {
                    const src = confData.data || confData;
                    config = {
                        diagnosis: src.diagnosis || config.diagnosis,
                        investigation_name: src.investigation_name || src.investigation || config.investigation_name,
                        inv_test_code: src.inv_test_code || config.inv_test_code,
                        inv_amount: src.default_amount || src.inv_amount || src.amount || config.inv_amount,
                        investigations: Array.isArray(src.investigations) ? src.investigations : (Array.isArray(confData.investigations) ? confData.investigations : [])
                    };
                }
            } catch (err) {
                console.warn("Could not fetch clinical config for dept/unit", err);
            }
        }

        // Helper to pick department-mapped investigation(s) for a patient row
        const pickDeptInvestigations = () => {
            const pool = config.investigations || [];
            if (pool.length === 0) {
                const fallbackName = config.investigation_name || config.investigation || 'Complete Blood Count (CBC)';
                return [{
                    investigation_id: 1,
                    test_code: config.inv_test_code || 'LAB-CBC',
                    test_name: fallbackName,
                    category: /x-?ray|usg|ultrasound|ct |mri/i.test(fallbackName) ? 'Radiology' : 'Laboratory',
                    sub_category: '',
                    sample_type: 'Blood',
                    charge: parseFloat(config.inv_amount || 350) || 350
                }];
            }
            const totalW = pool.reduce((s, t) => s + (parseFloat(t.selection_percentage) || 10), 0);
            const pickWeighted = (list) => {
                let r = Math.random() * list.reduce((s, t) => s + (parseFloat(t.selection_percentage) || 10), 0);
                for (const t of list) {
                    r -= (parseFloat(t.selection_percentage) || 10);
                    if (r <= 0) return t;
                }
                return list[0];
            };
            const first = totalW > 0 ? pickWeighted(pool) : pool[0];
            const selectedList = [first];
            if (pool.length >= 2 && Math.random() < 0.25) {
                const rest = pool.filter(t => t.test_code !== first.test_code);
                if (rest.length > 0) {
                    selectedList.push(pickWeighted(rest));
                }
            }
            return selectedList;
        };

        // Helper to append a patient row to the queue
        const appendQueueRow = (p, visitType) => {
            const assignedTests = pickDeptInvestigations();
            const invText = assignedTests.map(t => t.test_name).join(', ') || '-';
            const primaryTest = assignedTests[0] || {};
            const totalInvAmount = assignedTests.reduce((s, t) => s + (parseFloat(t.charge) || 0), 0) || config.inv_amount || 300;

            const tr = document.createElement('tr');
            tr.className = 'queue-row';
            tr.dataset.deptId = deptId;
            tr.dataset.deptName = deptName;
            tr.dataset.unit = unit;
            tr.dataset.visitType = visitType;
            tr.dataset.status = 'Pending';
            tr.dataset.excelId = p.id || '';
            tr.dataset.excelSno = p.source_excel_sno || '';
            tr.dataset.address = p.address || '';
            tr.dataset.city = p.city || 'Bhopal';
            tr.dataset.state = p.state || 'MADHYA PRADESH';
            tr.dataset.mobile = p.mobile || p.phone || '';
            tr.dataset.guardianRelation = p.guardian_relation || '';
            tr.dataset.guardianName = p.guardian_name || '';
            tr.dataset.invTestCode = primaryTest.test_code || config.inv_test_code || 'LAB-001';
            tr.dataset.invAmount = totalInvAmount;
            tr.dataset.invTestsJson = JSON.stringify(assignedTests);
            tr.dataset.realUhid = p.uhid || '';

            const gPrefix = p.guardian_relation ? p.guardian_relation + " " : "";
            const gName = p.guardian_name || "";
            const guardianDisplay = (gPrefix + gName).trim() || "N/A";

            tr.innerHTML = `
                <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">${sno++}</td>
                <td style="padding: 5px; text-align: left; border: 1px solid #ccc;">
                    <span class="q-name q-name-text">${p.patient_name || p.name}</span>
                    <span class="q-status" style="display:none;">Pending</span>
                    <span class="q-uhid" style="display:none;">Pending</span>
                </td>
                <td style="padding: 5px; text-align: center; border: 1px solid #ccc;" class="q-age">${p.age}</td>
                <td style="padding: 5px; text-align: center; border: 1px solid #ccc;" class="q-sex">${p.gender || p.sex}</td>
                <td style="padding: 5px; text-align: left; border: 1px solid #ccc;">${guardianDisplay}</td>
                <td style="padding: 5px; text-align: left; border: 1px solid #ccc;">
                    ${deptName} - ${unit}
                    <input type="hidden" class="q-unit" value="${unit}">
                </td>
                <td style="padding: 5px; text-align: left; border: 1px solid #ccc; font-size: 10.5px; color: #334155;">
                    <label style="display: inline-flex; align-items: flex-start; gap: 5px; cursor: pointer; margin: 0;">
                        <input type="checkbox" class="bp-inv-select" checked onchange="syncBulkRowInvSelection(this)" style="margin-top: 2px; cursor: pointer;">
                        <span class="q-inv-text">${invText}</span>
                    </label>
                </td>
                <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">
                    <span class="q-status-badge" style="font-weight: bold; color: #2563eb;">Pending</span>
                </td>
                <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">
                    <input type="checkbox" class="bp-select" checked onchange="checkIndeterminate()">
                </td>
            `;
            bulkBody.appendChild(tr);
        };

        // Fetch real NEW patients from Excel pool
        const isPediatrics = (deptName && (deptName.toLowerCase().includes('paediatric') || deptName.toLowerCase().includes('pediatric'))) || String(deptId) === '3';

        const fetchNewExcelPatients = async (count, gender) => {
            if (count === 0 || hasValidationErrors) return;
            try {
                let url = `/api/bulk/available_excel_patients?gender=${gender}&limit=${count}`;
                if (isPediatrics) {
                    url += `&max_age=17`;
                }
                const res = await fetch(url);
                const data = await res.json();
                if (res.status === 403 || !data.success) {
                    alert(data.message || 'OPD Bulk Simulation is restricted to Location 2 (DUMMY) users.');
                    hasValidationErrors = true;
                    return;
                }
                if (data.success && data.data) {
                    if (data.data.length < count) {
                        if (isPediatrics) {
                            alert(`Notice: Only ${data.data.length} unassigned ${gender} patients below 18 years of age are available in Excel pool for Pediatrics (Requested: ${count}). Please import more pediatric records if needed.`);
                        } else {
                            alert(`Notice: Only ${data.data.length} unassigned ${gender} patients available in Excel pool (Requested: ${count}). Please click 'Excel Pool' to import more if needed.`);
                        }
                    }
                    data.data.forEach(p => appendQueueRow(p, 'NEW'));
                }
            } catch (e) {
                console.error(`Failed to fetch Excel patients for ${gender}`, e);
            }
        };

        await fetchNewExcelPatients(newM, 'Male');
        await fetchNewExcelPatients(newF, 'Female');

        // Fetch REVISIT patients
        const fetchRevisit = async (count, gender) => {
            if (count === 0 || hasValidationErrors) return;
            try {
                const res = await fetch(`/api/bulk/eligible_revisits?department_id=${deptId}&unit=${unit}&from_date=${dateFrom}&to_date=${dateTo}&gender=${gender}&limit=${count}`);
                const data = await res.json();
                if (res.status === 403 || !data.success) {
                    alert(data.message || 'OPD Bulk Simulation is restricted to Location 2 (DUMMY) users.');
                    hasValidationErrors = true;
                    return;
                }
                if (data.success && data.data) {
                    if (data.data.length < count) {
                        alert(`Only ${data.data.length} eligible ${gender} revisit patients are available for ${deptName} / ${unit} in the selected date range. Required: ${count}. Processing available ones...`);
                    }
                    data.data.forEach(p => appendQueueRow(p, 'REVISIT'));
                }
            } catch (e) {
                console.error('Failed to fetch revisits', e);
            }
        };

        await fetchRevisit(revM, 'Male');
        await fetchRevisit(revF, 'Female');
    }

    if (hasValidationErrors) {
        bulkBody.innerHTML = '';
        return;
    }

    // Shuffle the generated elements to strictly randomize Department and Unit order while keeping quantities intact
    const rowsArray = Array.from(bulkBody.children);
    for (let i = rowsArray.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rowsArray[i], rowsArray[j]] = [rowsArray[j], rowsArray[i]];
    }
    bulkBody.innerHTML = '';
    rowsArray.forEach((row, index) => {
        row.children[0].innerText = index + 1; // Update UI sno
        row.dataset.sno = String(index + 1);
        bulkBody.appendChild(row);
    });

    if (sno === 1) {
        alert('Please enter at least one patient count in the summary table before creating data.');
    } else {
        document.getElementById('bulkSelectAll').checked = true;
        updateProgress();
        // Persist queue to backend DB
        await persistQueueToBackend();
    }
}

// Persist current UI queue rows to backend as a new bulk job
async function persistQueueToBackend() {
    const rows = document.querySelectorAll('.queue-row');
    if (rows.length === 0) return;
    const items = [];
    let sno = 1;
    rows.forEach(row => {
        const invText = row.querySelector('.q-inv-text')?.innerText || '';
        const selected = row.querySelector('.bp-select')?.checked ? true : false;
        const invEnabled = row.querySelector('.bp-inv-select')?.checked !== false;
        row.dataset.sno = String(sno);
        items.push({
            sno: sno++,
            patient_name: row.querySelector('.q-name-text')?.innerText || '',
            age: parseInt(row.querySelector('.q-age')?.innerText) || 0,
            gender: row.querySelector('.q-sex')?.innerText || '',
            guardian_name: row.dataset.guardianName || '',
            guardian_relation: row.dataset.guardianRelation || '',
            address: row.dataset.address || '',
            city: row.dataset.city || 'Bhopal',
            state: row.dataset.state || 'MADHYA PRADESH',
            mobile: row.dataset.mobile || '',
            dept_id: row.dataset.deptId,
            dept_name: row.dataset.deptName,
            unit: row.dataset.unit,
            visit_type: row.dataset.visitType || 'NEW',
            real_uhid: row.dataset.realUhid || null,
            excel_id: row.dataset.excelId || null,
            excel_sno: row.dataset.excelSno || null,
            investigation: invText,
            inv_test_code: row.dataset.invTestCode || 'LAB-001',
            inv_amount: parseFloat(row.dataset.invAmount) || 300,
            inv_enabled: invEnabled,
            inv_tests_json: row.dataset.invTestsJson || '[]',
            selected: selected
        });
    });
    try {
        const res = await fetch('/api/opd/bulk_job/create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items })
        });
        const data = await res.json();
        if (data.success) {
            rows.forEach(row => { row.dataset.jobId = String(data.job_id); });
            console.log(`[BulkJob] Queue persisted to backend. Job ID: ${data.job_id}, Items: ${data.total_items}`);
        } else {
            console.warn('[BulkJob] Failed to persist queue:', data.message || data.error);
            if (res.status === 403) alert(data.message || 'OPD Bulk Simulation is restricted to Location 2 (DUMMY) users.');
        }
    } catch (e) {
        console.error('[BulkJob] Failed to persist queue to backend:', e);
    }
}

// Synchronize individual investigation checkbox toggle with backend immediately
async function syncBulkRowInvSelection(checkbox) {
    const row = checkbox.closest('tr');
    if (!row) return;
    if (row.dataset.status !== 'Pending') {
        checkbox.checked = !checkbox.checked;
        return;
    }
    try {
        await fetch('/api/opd/bulk_job/update_item_selection', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                item_id: row.dataset.itemId ? parseInt(row.dataset.itemId) : undefined,
                job_id: row.dataset.jobId ? parseInt(row.dataset.jobId) : undefined,
                sno: parseInt(row.dataset.sno || row.children[0]?.innerText) || undefined,
                inv_enabled: checkbox.checked
            })
        });
    } catch (e) {
        console.warn('[BulkJob] Failed to sync investigation checkbox:', e);
    }
}

function toggleBulkSelectAll(checkbox) {
    if (automationRunning) return;
    const rowCheckboxes = document.querySelectorAll('.bp-select');
    rowCheckboxes.forEach(cb => {
        const row = cb.closest('tr');
        if(row.dataset.status === 'Pending') cb.checked = checkbox.checked;
    });
}

function checkIndeterminate() {
    const all = document.querySelectorAll('.bp-select').length;
    const checked = document.querySelectorAll('.bp-select:checked').length;
    const selectAll = document.getElementById('bulkSelectAll');
    if (checked === 0) {
        selectAll.checked = false;
        selectAll.indeterminate = false;
    } else if (checked === all) {
        selectAll.checked = true;
        selectAll.indeterminate = false;
    } else {
        selectAll.checked = false;
        selectAll.indeterminate = true;
    }
}

function updateProgress() {
    const rows = document.querySelectorAll('.queue-row');
    const totalSelected = Array.from(rows).filter(r => r.querySelector('.bp-select').checked).length;
    const completed = Array.from(rows).filter(r => r.dataset.status === 'Completed').length;
    const remaining = Math.max(0, totalSelected - completed);
    
    const el = document.getElementById('bulkProgressText');
    if (el) {
        el.innerText = `Automation ${automationRunning ? 'Running' : 'Ready'} | Processed: ${completed} / ${totalSelected} | Remaining: ${remaining}`;
    }
}

// ==============================================
// BACKEND-DRIVEN AUTOMATION (Persistent Queue)
// ==============================================

let bulkPollInterval = null;

async function startAutomation() {
    if (automationRunning) return;

    const hasPending = Array.from(document.querySelectorAll('.queue-row')).some(
        r => r.querySelector('.bp-select')?.checked && r.dataset.status === 'Pending'
    );
    if (!hasPending) {
        alert('No pending selected records in the queue.');
        return;
    }

    try {
        const allRows = Array.from(document.querySelectorAll('.queue-row'));
        const hasCompletedRows = allRows.some(r => r.dataset.status === 'Completed');
        // Only recreate backend job when starting a fresh queue; resuming a Stopped job preserves completed items
        if (!hasCompletedRows) {
            await persistQueueToBackend();
        }

        const res = await fetch('/api/opd/bulk_job/run', { method: 'POST' });
        const data = await res.json();
        if (!data.success) {
            alert('Could not start job: ' + (data.message || data.error));
            return;
        }
        automationRunning = true;
        automationStopRequested = false;
        document.getElementById('btnRunBulk').disabled = true;
        document.getElementById('btnStopBulk').disabled = false;
        document.getElementById('btnStopBulk').innerHTML = '<i class="fa-solid fa-stop"></i> STOP';
        const resetBtn = document.getElementById('btnResetBulk');
        if (resetBtn) resetBtn.disabled = true;
        document.querySelectorAll('#bulkSummaryTableLeft input, #bulkSummaryTableLeft select').forEach(el => el.disabled = true);
        document.querySelectorAll('.bp-select, .bp-inv-select').forEach(el => el.disabled = true);
        document.getElementById('bulkSelectAll').disabled = true;
        updateProgress();
        startPolling();
    } catch (e) {
        alert('Failed to start automation: ' + e.message);
    }
}

async function stopAutomation() {
    if (!automationRunning) return;
    const stopBtn = document.getElementById('btnStopBulk');
    try {
        if (stopBtn) {
            stopBtn.disabled = true;
            stopBtn.innerHTML = '<i class="fa-solid fa-stop"></i> Stopping...';
        }
        const res = await fetch('/api/opd/bulk_job/stop', { method: 'POST' });
        const data = await res.json();
        if (!data.success) {
            alert('Could not stop job: ' + (data.message || data.error || 'Unknown error'));
            if (stopBtn) {
                stopBtn.disabled = false;
                stopBtn.innerHTML = '<i class="fa-solid fa-stop"></i> STOP';
            }
            return;
        }
        stopPolling();
        await restoreActiveJobIfAny();
        unlockUI();
        const progressEl = document.getElementById('bulkProgressText');
        if (progressEl) {
            progressEl.innerText = progressEl.innerText.replace('Automation Ready', 'Automation Stopped').replace('Automation Running', 'Automation Stopped');
        }
    } catch (e) {
        console.error('Failed to stop job:', e);
        if (stopBtn) {
            stopBtn.disabled = false;
            stopBtn.innerHTML = '<i class="fa-solid fa-stop"></i> STOP';
        }
        alert('Failed to stop job: ' + e.message);
    }
}

async function resetQueue() {
    if (automationRunning) {
        alert('Cannot reset while automation is running. Please click STOP first.');
        return;
    }
    if (confirm('Are you sure you want to clear the generated OPD queue?')) {
        try {
            const res = await fetch('/api/opd/bulk_job/reset', { method: 'POST' });
            const data = await res.json();
            if (!data.success) {
                alert('Could not reset queue: ' + (data.message || data.error || 'Unknown error'));
                return;
            }
        } catch (e) {
            console.warn('Could not reset backend job:', e);
        }
        document.getElementById('bulkPatientBody').innerHTML = '';
        updateProgress();
        document.querySelectorAll('#bulkSummaryTableLeft input, #bulkSummaryTableLeft select').forEach(el => el.disabled = false);
        document.querySelectorAll('.bp-select').forEach(el => el.disabled = false);
        const selectAll = document.getElementById('bulkSelectAll');
        if (selectAll) {
            selectAll.disabled = false;
            selectAll.checked = true;
            selectAll.indeterminate = false;
        }
        document.getElementById('btnRunBulk').disabled = false;
        document.getElementById('btnStopBulk').disabled = true;
        document.getElementById('btnStopBulk').innerHTML = '<i class="fa-solid fa-stop"></i> STOP';
        const resetBtn = document.getElementById('btnResetBulk');
        if (resetBtn) resetBtn.disabled = false;
        const el = document.getElementById('bulkProgressText');
        if (el) el.innerText = 'Automation Ready | Processed: 0 / 0 | Remaining: 0';
        updateOpdNextRegistrationId();
    }
}

function unlockUI() {
    automationRunning = false;
    document.getElementById('btnRunBulk').disabled = false;
    document.getElementById('btnStopBulk').disabled = true;
    document.getElementById('btnStopBulk').innerHTML = '<i class="fa-solid fa-stop"></i> STOP';
    const resetBtn = document.getElementById('btnResetBulk');
    if (resetBtn) resetBtn.disabled = false;
    document.querySelectorAll('#bulkSummaryTableLeft input, #bulkSummaryTableLeft select').forEach(el => el.disabled = false);
    document.querySelectorAll('.queue-row').forEach(r => {
        const isPending = r.dataset.status === 'Pending';
        const selCb = r.querySelector('.bp-select');
        const invCb = r.querySelector('.bp-inv-select');
        if (selCb) selCb.disabled = !isPending;
        if (invCb) invCb.disabled = !isPending;
    });
    document.getElementById('bulkSelectAll').disabled = false;
    updateProgress();
    updateOpdNextRegistrationId();
    fetchExistingOPDData();
    updateExcelStatusBadge();
}

// Poll backend for job status and update UI rows
function startPolling() {
    stopPolling(); // clear any existing interval
    bulkPollInterval = setInterval(async () => {
        try {
            const res = await fetch('/api/opd/bulk_job/status');
            const data = await res.json();
            if (!data.success || !data.job) { stopPolling(); unlockUI(); return; }

            const job = data.job;
            const items = data.items || [];
            const stats = data.stats || {};

            // Update row statuses in UI
            const uiRows = document.querySelectorAll('.queue-row');
            uiRows.forEach((row, idx) => {
                const item = items[idx];
                if (!item) return;
                const badge = row.querySelector('.q-status-badge');
                const statusText = item.status;
                row.dataset.status = statusText;
                if (badge) {
                    badge.innerText = statusText === 'Failed' && item.error_message ? `Failed: ${item.error_message}` : statusText;
                    badge.style.color = statusText === 'Completed' ? 'green' :
                                        statusText === 'Failed' ? 'red' :
                                        statusText === 'Processing' ? 'orange' : '#2563eb';
                }
                if (statusText !== 'Pending') {
                    const invCb = row.querySelector('.bp-inv-select');
                    const selCb = row.querySelector('.bp-select');
                    if (invCb) invCb.disabled = true;
                    if (selCb) selCb.disabled = true;
                }
                if (item.result_opd_number) {
                    const uhidSpan = row.querySelector('.q-uhid');
                    if (uhidSpan) uhidSpan.innerText = item.result_uhid || 'Done';
                }
            });

            // Update progress bar
            const total = stats.total || 0;
            const completed = stats.completed || 0;
            const failed = stats.failed || 0;
            const done = completed + failed;
            const remaining = Math.max(0, total - done);
            const progressEl = document.getElementById('bulkProgressText');
            if (progressEl) {
                const label = job.status === 'Running' ? 'Running' :
                              job.status === 'Stopped' ? 'Stopped' :
                              job.status === 'Completed' ? 'Completed' : 'Ready';
                progressEl.innerText = `Automation ${label} | Processed: ${done} / ${total} | Remaining: ${remaining}`;
            }

            updateOpdNextRegistrationId();

            // Stop polling when job finishes
            if (job.status === 'Completed' || job.status === 'Stopped') {
                stopPolling();
                unlockUI();
                
                if (job.status === 'Completed') {
                    if (stats.completed === stats.total && stats.failed === 0 && stats.pending === 0 && stats.total > 0) {
                        // Archive job in backend to prevent reload
                        fetch('/api/opd/bulk_job/archive', { method: 'POST' }).catch(console.error);
                        
                        // Clear the UI Queue
                        document.getElementById('bulkPatientBody').innerHTML = '';
                        
                        // Update UI statuses
                        const progressEl = document.getElementById('bulkProgressText');
                        if (progressEl) {
                            progressEl.innerText = `Automation Completed | Processed: ${stats.total} / ${stats.total} | Remaining: 0`;
                        }
                        
                        updateOpdNextRegistrationId();

                        const selectAllCb = document.getElementById('bulkSelectAll');
                        if (selectAllCb) {
                            selectAllCb.checked = false;
                            selectAllCb.disabled = true;
                        }
                    } else {
                        alert('Automation Completed (some items failed). Please review the queue.');
                    }
                } else {
                    alert('Automation Stopped.');
                }
            }
        } catch (e) {
            console.error('[Polling] Error fetching job status:', e);
        }
    }, 3000); // Poll every 3 seconds
}

function stopPolling() {
    if (bulkPollInterval) {
        clearInterval(bulkPollInterval);
        bulkPollInterval = null;
    }
}

// Restore active job into UI when window is opened
async function restoreActiveJobIfAny() {
    try {
        const res = await fetch('/api/opd/bulk_job/status');
        const data = await res.json();
        if (!data.success || !data.job) return;
        const job = data.job;
        const items = data.items || [];
        if (items.length === 0) return;

        // Rebuild table from backend state
        const bulkBody = document.getElementById('bulkPatientBody');
        bulkBody.innerHTML = '';
        items.forEach(item => {
            const gDisplay = ((item.guardian_relation ? item.guardian_relation + ' ' : '') + (item.guardian_name || '')).trim() || 'N/A';
            const statusColor = item.status === 'Completed' ? 'green' :
                                item.status === 'Failed' ? 'red' :
                                item.status === 'Processing' ? 'orange' : '#2563eb';
            const tr = document.createElement('tr');
            tr.className = 'queue-row';
            tr.dataset.itemId = item.id || '';
            tr.dataset.jobId = item.job_id || job.id || '';
            tr.dataset.sno = item.sno || '';
            tr.dataset.deptId = item.dept_id;
            tr.dataset.deptName = item.dept_name;
            tr.dataset.unit = item.unit;
            tr.dataset.visitType = item.visit_type;
            tr.dataset.status = item.status;
            tr.dataset.excelId = item.excel_id || '';
            tr.dataset.excelSno = item.excel_sno || '';
            tr.dataset.address = item.address || '';
            tr.dataset.city = item.city || 'Bhopal';
            tr.dataset.state = item.state || 'MADHYA PRADESH';
            tr.dataset.mobile = item.mobile || '';
            tr.dataset.guardianRelation = item.guardian_relation || '';
            tr.dataset.guardianName = item.guardian_name || '';
            tr.dataset.invTestCode = item.inv_test_code || 'LAB-001';
            tr.dataset.invAmount = item.inv_amount || 300;
            tr.dataset.invTestsJson = item.inv_tests_json || '[]';
            tr.dataset.realUhid = item.real_uhid || '';
            const invText = item.investigation || '-';
            const invChecked = (item.inv_enabled === undefined || item.inv_enabled === null)
                ? true
                : (Number(item.inv_enabled) === 1);
            const isCompleted = item.status === 'Completed' || item.status === 'Failed';
            const displayStatus = item.status === 'Failed' && item.error_message ? `Failed: ${item.error_message}` : item.status;
            tr.innerHTML = `
                <td style="padding:5px;text-align:center;border:1px solid #ccc;">${item.sno}</td>
                <td style="padding:5px;text-align:left;border:1px solid #ccc;">
                    <span class="q-name q-name-text">${item.patient_name}</span>
                    <span class="q-status" style="display:none;">${item.status}</span>
                    <span class="q-uhid" style="display:none;">${item.result_uhid || 'Pending'}</span>
                </td>
                <td style="padding:5px;text-align:center;border:1px solid #ccc;" class="q-age">${item.age}</td>
                <td style="padding:5px;text-align:center;border:1px solid #ccc;" class="q-sex">${item.gender}</td>
                <td style="padding:5px;text-align:left;border:1px solid #ccc;">${gDisplay}</td>
                <td style="padding:5px;text-align:left;border:1px solid #ccc;">
                    ${item.dept_name} - ${item.unit}
                    <input type="hidden" class="q-unit" value="${item.unit}">
                </td>
                <td style="padding:5px;text-align:left;border:1px solid #ccc;font-size:10.5px;color:#334155;">
                    <label style="display:inline-flex;align-items:flex-start;gap:5px;cursor:pointer;margin:0;">
                        <input type="checkbox" class="bp-inv-select" ${invChecked ? 'checked' : ''} ${isCompleted ? 'disabled' : ''} onchange="syncBulkRowInvSelection(this)" style="margin-top:2px;cursor:pointer;">
                        <span class="q-inv-text">${invText}</span>
                    </label>
                </td>
                <td style="padding:5px;text-align:center;border:1px solid #ccc;">
                    <span class="q-status-badge" style="font-weight:bold;color:${statusColor};">${displayStatus}</span>
                </td>
                <td style="padding:5px;text-align:center;border:1px solid #ccc;">
                    <input type="checkbox" class="bp-select" ${item.selected ? 'checked' : ''} ${isCompleted ? 'disabled' : ''} onchange="checkIndeterminate()">
                </td>
            `;
            bulkBody.appendChild(tr);
        });

        document.getElementById('bulkSelectAll').checked = true;
        checkIndeterminate();

        // Show REAL progress immediately (don't wait for first poll)
        const stats = data.stats || {};
        const total = stats.total || 0;
        const completed = stats.completed || 0;
        const failed = stats.failed || 0;
        const done = completed + failed;
        const remaining = Math.max(0, total - done);
        const progressEl = document.getElementById('bulkProgressText');
        if (progressEl) {
            const label = job.status === 'Running' ? 'Running (Resumed)' :
                          job.status === 'Stopped' ? 'Stopped' :
                          job.status === 'Completed' ? 'Completed' : 'Ready';
            progressEl.innerText = `Automation ${label} | Processed: ${done} / ${total} | Remaining: ${remaining}`;
        }
        updateOpdNextRegistrationId();

        // If job is still Running, lock UI and resume polling immediately
        if (job.status === 'Running') {
            automationRunning = true;
            document.getElementById('btnRunBulk').disabled = true;
            document.getElementById('btnStopBulk').disabled = false;
            document.getElementById('btnStopBulk').innerHTML = '<i class="fa-solid fa-stop"></i> STOP';
            const resetBtn = document.getElementById('btnResetBulk');
            if (resetBtn) resetBtn.disabled = true;
            document.querySelectorAll('#bulkSummaryTableLeft input, #bulkSummaryTableLeft select').forEach(el => el.disabled = true);
            document.querySelectorAll('.bp-select, .bp-inv-select').forEach(el => el.disabled = true);
            document.getElementById('bulkSelectAll').disabled = true;
            startPolling();
        } else if (job.status === 'Completed' || job.status === 'Stopped') {
            // Already done — just show final state, no polling needed
            automationRunning = false;
            document.getElementById('btnRunBulk').disabled = false;
            document.getElementById('btnStopBulk').disabled = true;
            document.getElementById('btnStopBulk').innerHTML = '<i class="fa-solid fa-stop"></i> STOP';
            const resetBtn = document.getElementById('btnResetBulk');
            if (resetBtn) resetBtn.disabled = false;
        } else {
            automationRunning = false;
            document.getElementById('btnRunBulk').disabled = false;
            document.getElementById('btnStopBulk').disabled = true;
            document.getElementById('btnStopBulk').innerHTML = '<i class="fa-solid fa-stop"></i> STOP';
            const resetBtn = document.getElementById('btnResetBulk');
            if (resetBtn) resetBtn.disabled = false;
        }
    } catch (e) {
        console.warn('[BulkJob] Could not restore active job:', e);
    }
}


// --- BEGIN NEW REPORT FUNCTIONS ---

async function loadPatientDetailReport() {
    const fromDate = document.getElementById('pdr_from_date').value;
    const toDate = document.getElementById('pdr_to_date').value;
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    if (fromDate > toDate) { alert("From Date cannot be greater than To Date"); return; }
    try {
        const res = await fetch(`/api/patient_detail_report?from_date=${fromDate}&to_date=${toDate}`);
        const result = await res.json();
        if (result.success) {
            const tbody = document.getElementById('pdr_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('pdr_total_count').innerText = data.length;
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                const age = row.age ? row.age + (row.age_unit ? ' ' + row.age_unit : '') : '';
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${age}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${[row.guardian_relation, row.guardian_name].filter(Boolean).join(' ') || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.department_name ? row.department_name + ' / ' : ''}${row.unit || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.type || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.mobile_no || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

function printPatientDetailReport() {
    const fromDate = document.getElementById('pdr_from_date').value;
    const toDate = document.getElementById('pdr_to_date').value;
    const count = document.getElementById('pdr_total_count').innerText;
    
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
                button { display: none; }
            }
        </style>
    </head>
    <body>
        <h2>Patient Detail Report</h2>
        <div class="meta">
            From: <b>${fromDate}</b> &nbsp;&nbsp;&nbsp; To: <b>${toDate}</b> &nbsp;&nbsp;&nbsp; Total Patients: <b>${count}</b>
        </div>
        ${tableHTML}
        <script>
            window.onload = function() {
                window.print();
                window.close();
            }
        </script>
    </body>
    </html>
    `;
    printWindow.document.write(html);
    printWindow.document.close();
}

async function loadDepartmentWiseReport() {
    const fromDate = document.getElementById('dwr_from_date').value;
    const toDate = document.getElementById('dwr_to_date').value;
    const deptId = document.getElementById('dwr_department').value;
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    if (fromDate > toDate) { alert("From Date cannot be greater than To Date"); return; }
    try {
        const res = await fetch(`/api/department_wise_report?from_date=${fromDate}&to_date=${toDate}&department_id=${deptId}`);
        const result = await res.json();
        if (result.success) {
            const tbody = document.getElementById('dwr_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('dwr_total_count').innerText = data.length;
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                const age = row.age ? row.age + (row.age_unit ? ' ' + row.age_unit : '') : '';
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${formatGlobalDate(row.visit_date)}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${age}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${[row.guardian_relation, row.guardian_name].filter(Boolean).join(' ') || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.unit || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.type || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

function onUnitWiseDepartmentChange() {
    const deptSelect = document.getElementById('uwr_department');
    const unitSelect = document.getElementById('uwr_unit');
    const deptId = deptSelect.value;
    
    unitSelect.innerHTML = '<option value="all">All Units</option>';
    if (deptId === 'all' || !deptId) {
        return;
    }
    
    const deptName = deptSelect.options[deptSelect.selectedIndex].text;
    // First try static mapping for immediate response
    if (typeof getDepartmentUnitOptions === 'function') {
        const optionsHTML = getDepartmentUnitOptions(deptName);
        unitSelect.innerHTML = '<option value="all">All Units</option>' + optionsHTML.replace('<option value="">Select Unit</option>', '');
    }
    // Then also fetch from API to get units that were actually used
    fetch('/api/departments/' + deptId + '/units')
        .then(r => r.json())
        .then(result => {
            if (result.success && result.data && result.data.length > 0) {
                // Build from API data - these are unit values stored in opd_visits.unit
                unitSelect.innerHTML = '<option value="all">All Units</option>';
                result.data.forEach(unitVal => {
                    const label = unitVal.startsWith(deptName) ? unitVal : deptName + ' / ' + unitVal;
                    unitSelect.innerHTML += '<option value="' + unitVal + '">' + label + '</option>';
                });
            }
        })
        .catch(() => {}); // Keep static mapping as fallback
}

async function loadUnitWiseReport() {
    const fromDate = document.getElementById('uwr_from_date').value;
    const toDate = document.getElementById('uwr_to_date').value;
    const deptId = document.getElementById('uwr_department').value;
    const unit = document.getElementById('uwr_unit').value;
    
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    if (fromDate > toDate) { alert("From Date cannot be greater than To Date"); return; }
    
    try {
        const res = await fetch(`/api/unit_wise_report?from_date=${fromDate}&to_date=${toDate}&department_id=${deptId}&unit=${encodeURIComponent(unit)}`);
        const result = await res.json();
        if (result.success) {
            const tbody = document.getElementById('uwr_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('uwr_total_count').innerText = data.length;
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                const age = row.age ? row.age + (row.age_unit ? ' ' + row.age_unit : '') : '';
                const visitDateDisplay = row.visit_date ? formatGlobalDate(new Date(row.visit_date)) : '';
                const deptUnitDisplay = row.department_unit || (row.department_name ? row.department_name + (row.unit ? ' / ' + row.unit : '') : (row.unit || ''));
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${visitDateDisplay}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.time || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${[row.guardian_relation, row.guardian_name].filter(Boolean).join(' ') || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${age} / ${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.consultant_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${deptUnitDisplay}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.type || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

function printUnitWiseReport() {
    const fromDate = document.getElementById('uwr_from_date').value;
    const toDate = document.getElementById('uwr_to_date').value;
    const count = document.getElementById('uwr_total_count').innerText;
    
    const printWindow = window.open('', '', 'height=600,width=800');
    const tableHTML = document.getElementById('uwr_printable_area').innerHTML;
    
    const html = `
    <html>
    <head>
        <title>Unit Wise Report</title>
        <style>
            body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 20px; }
            h2 { text-align: center; margin-bottom: 5px; }
            .meta { text-align: center; margin-bottom: 20px; font-size: 14px; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; }
            th, td { border: 1px solid #000; padding: 5px; text-align: left; }
            th { background-color: #f2f2f2; }
            @media print {
                button { display: none; }
            }
        </style>
    </head>
    <body>
        <h2>Unit Wise Report</h2>
        <div class="meta">
            From: <b>${fromDate}</b> &nbsp;&nbsp;&nbsp; To: <b>${toDate}</b> &nbsp;&nbsp;&nbsp; Total Patients: <b>${count}</b>
        </div>
        ${tableHTML}
        <script>
            window.onload = function() {
                window.print();
                window.close();
            }
        </script>
    </body>
    </html>
    `;
    printWindow.document.write(html);
    printWindow.document.close();
}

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
                tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${formatGlobalDate(row.visit_date)}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.age || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${[row.guardian_relation, row.guardian_name].filter(Boolean).join(' ') || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.department_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.type || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

async function loadMaleFemaleWiseReport() {
    const fromDate = document.getElementById('mfwr_from_date').value;
    const toDate = document.getElementById('mfwr_to_date').value;
    const gender = document.getElementById('mfwr_gender').value;
    const deptId = document.getElementById('mfwr_department').value;
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    try {
        const res = await fetch(`/api/reports/opd/male-female-wise?from_date=${fromDate}&to_date=${toDate}&gender=${gender}&department_id=${deptId}`);
        const result = await res.json();
        if (result.success) {
            const tbody = document.getElementById('mfwr_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('mfwr_total_count').innerText = data.length;
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${formatGlobalDate(row.visit_date)}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.age || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${[row.guardian_relation, row.guardian_name].filter(Boolean).join(' ') || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.department_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.unit || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.type || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

async function loadAreaWiseReport() {
    const fromDate = document.getElementById('awr_from_date').value;
    const toDate = document.getElementById('awr_to_date').value;
    const area = document.getElementById('awr_area').value;
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    try {
        const res = await fetch(`/api/reports/opd/area-wise?from_date=${fromDate}&to_date=${toDate}&area=${area}`);
        const result = await res.json();
        if (result.success) {
            const tbody = document.getElementById('awr_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('awr_total_count').innerText = data.length;
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="12" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            data.forEach((row, index) => {
                const areaCityVillage = [row.area_village, row.city].filter(Boolean).join(', ');
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${formatGlobalDate(row.visit_date)}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.age || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${[row.guardian_relation, row.guardian_name].filter(Boolean).join(' ') || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${areaCityVillage || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.department_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.unit || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.type || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

async function loadTimeWiseReport() {
    const fromDate = document.getElementById('twr_from_date').value;
    const toDate = document.getElementById('twr_to_date').value;
    const deptId = document.getElementById('twr_department').value;
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    try {
        const res = await fetch(`/api/reports/opd/time-wise?from_date=${fromDate}&to_date=${toDate}&department_id=${deptId}`);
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
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${formatGlobalDate(row.visit_date)}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.visit_time || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.age || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.department_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.specialty || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.type || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

async function loadMlcReport() {
    const fromDate = document.getElementById('mlcw_from_date').value;
    const toDate = document.getElementById('mlcw_to_date').value;
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    try {
        const res = await fetch(`/api/reports/opd/mlc?from_date=${fromDate}&to_date=${toDate}`);
        const result = await res.json();
        if (result.success) {
            const tbody = document.getElementById('mlcw_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('mlcw_total_count').innerText = data.length;
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.mlc_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.mlc_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.age || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${[row.guardian_relation, row.guardian_name].filter(Boolean).join(' ') || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.pi_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.doctor_name || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

async function loadPatientDeathReport() {
    const fromDate = document.getElementById('pdw_from_date').value;
    const toDate = document.getElementById('pdw_to_date').value;
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    try {
        const res = await fetch(`/api/reports/opd/patient-death?from_date=${fromDate}&to_date=${toDate}`);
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
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.age || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.department_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.doctor_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.death_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">${row.death_time || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">${row.type_of_death || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

// --- END NEW REPORT FUNCTIONS ---
