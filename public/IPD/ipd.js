
function formatIpdDateTime(dtStr) {
    if (!dtStr) return '';
    // Expected format from sqlite: YYYY-MM-DD HH:MM:SS
    const parts = dtStr.split(/[- :T]/);
    if (parts.length >= 3) {
        const year = parts[0];
        const month = parts[1];
        const day = parts[2];
        if (parts.length >= 6) {
            let h = parseInt(parts[3], 10);
            const m = parts[4];
            const s = parts[5];
            const ampm = h >= 12 ? 'PM' : 'AM';
            h = h % 12;
            if (h === 0) h = 12;
            const hStr = h.toString().padStart(2, '0');
            return `${day}/${month}/${year} ${hStr}:${m}:${s} ${ampm}`;
        } else {
            return `${day}/${month}/${year}`;
        }
    }
    return dtStr;
}
let ipdBulkWaitTimeout = null;
let ipdBulkWaitInterval = null;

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

// ===============================================================
// REUSABLE MOVABLE, DRAGGABLE & RESIZABLE IPD REPORT SYSTEM
// ===============================================================
const IPD_REPORT_WINDOW_IDS = [
    'dateWiseAdmissionReportWindow',
    'departmentWiseAdmissionReportWindow',
    'timeWiseAdmissionReportWindow',
    'maleFemaleAdmissionReportWindow',
    'patientAdmitReportWindow',
    'patientTransferReportWindow',
    'patientDischargeReportWindow',
    'departmentCensusReportWindow',
    'departmentOccupancyReportWindow',
    'wardOccupancyReportWindow',
    'patientAvgRateReportWindow',
    'patientAvgRateWardReportWindow',
    'patientMonthRateWindow',
    'patientDeathReportWindow',
    'icdReportWindow',
    'icdCensusReportWindow',
    'diagnosisWiseReportWindow'
];

let highestReportZIndex = 1100;

function setupMovableResizableReportWindow(winOrId) {
    const win = (typeof winOrId === 'string') ? document.getElementById(winOrId) : winOrId;
    if (!win) return null;

    if (!win.classList.contains('ipd-report-window')) {
        win.classList.add('ipd-report-window');
    }

    if (win._initializedMovableResizable) return win;
    win._initializedMovableResizable = true;

    // 1. Bring active window to front on mousedown
    win.addEventListener('mousedown', () => {
        highestReportZIndex++;
        win.style.zIndex = highestReportZIndex;
    });

    // 2. Ensure 8-direction resizer elements exist
    if (!win.querySelector('.ipd-resizer') && !win.querySelector('.dor-resizer')) {
        const resizerDirections = [
            { dir: 'top', cls: 'ipd-resizer-t' },
            { dir: 'right', cls: 'ipd-resizer-r' },
            { dir: 'bottom', cls: 'ipd-resizer-b' },
            { dir: 'left', cls: 'ipd-resizer-l' },
            { dir: 'top-left', cls: 'ipd-resizer-tl' },
            { dir: 'top-right', cls: 'ipd-resizer-tr' },
            { dir: 'bottom-left', cls: 'ipd-resizer-bl' },
            { dir: 'bottom-right', cls: 'ipd-resizer-br' }
        ];
        resizerDirections.forEach(rd => {
            const rDiv = document.createElement('div');
            rDiv.className = `ipd-resizer ${rd.cls}`;
            rDiv.setAttribute('data-direction', rd.dir);
            win.appendChild(rDiv);
        });
    }

    // 3. Title bar dragging logic
    const header = win.querySelector('.window-header');
    if (header) {
        header.style.cursor = 'move';
        header.style.userSelect = 'none';

        let isDragging = false;
        let dragStartX = 0;
        let dragStartY = 0;
        let winStartLeft = 0;
        let winStartTop = 0;

        header.addEventListener('mousedown', (e) => {
            // Prevent drag on buttons, inputs, selects, links
            if (e.target.closest('button, input, select, textarea, a, .win-btn, .f-btn, .btn')) return;

            isDragging = true;
            dragStartX = e.clientX;
            dragStartY = e.clientY;

            highestReportZIndex++;
            win.style.zIndex = highestReportZIndex;

            const rect = win.getBoundingClientRect();
            winStartLeft = rect.left;
            winStartTop = rect.top;

            win.style.left = winStartLeft + 'px';
            win.style.top = winStartTop + 'px';
            win.style.right = 'auto';
            win.style.bottom = 'auto';
            win.style.transform = 'none';
            win.style.transition = 'none';

            e.preventDefault();
        });

        document.addEventListener('mousemove', (e) => {
            if (!isDragging) return;

            const dx = e.clientX - dragStartX;
            const dy = e.clientY - dragStartY;

            let newLeft = winStartLeft + dx;
            let newTop = winStartTop + dy;

            // Keep strictly within visible viewport
            const maxLeft = Math.max(0, window.innerWidth - win.offsetWidth);
            const maxTop = Math.max(0, window.innerHeight - win.offsetHeight);

            newLeft = Math.max(0, Math.min(newLeft, maxLeft));
            newTop = Math.max(0, Math.min(newTop, maxTop));

            win.style.left = newLeft + 'px';
            win.style.top = newTop + 'px';
        });

        document.addEventListener('mouseup', () => {
            isDragging = false;
        });
    }

    // 4. 8-direction resizing logic
    const resizers = win.querySelectorAll('.ipd-resizer, .dor-resizer');
    resizers.forEach((resizer) => {
        resizer.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();

            const direction = resizer.getAttribute('data-direction');
            const startMouseX = e.clientX;
            const startMouseY = e.clientY;

            highestReportZIndex++;
            win.style.zIndex = highestReportZIndex;

            const rect = win.getBoundingClientRect();
            const startWidth = rect.width;
            const startHeight = rect.height;
            const startLeft = rect.left;
            const startTop = rect.top;

            const minWidth = Math.min(520, window.innerWidth * 0.95);
            const minHeight = Math.min(280, window.innerHeight * 0.85);
            const maxViewportWidth = window.innerWidth;
            const maxViewportHeight = window.innerHeight;

            win.style.left = startLeft + 'px';
            win.style.top = startTop + 'px';
            win.style.right = 'auto';
            win.style.bottom = 'auto';
            win.style.transform = 'none';
            win.style.transition = 'none';

            function onMouseMove(e) {
                const dx = e.clientX - startMouseX;
                const dy = e.clientY - startMouseY;

                let newWidth = startWidth;
                let newHeight = startHeight;
                let newLeft = startLeft;
                let newTop = startTop;

                if (direction.includes('right')) {
                    newWidth = Math.max(minWidth, Math.min(startWidth + dx, maxViewportWidth - startLeft));
                }
                if (direction.includes('bottom')) {
                    newHeight = Math.max(minHeight, Math.min(startHeight + dy, maxViewportHeight - startTop));
                }
                if (direction.includes('left')) {
                    const maxDx = startWidth - minWidth;
                    const minDx = -startLeft;
                    const clampedDx = Math.max(minDx, Math.min(dx, maxDx));
                    newLeft = startLeft + clampedDx;
                    newWidth = startWidth - clampedDx;
                }
                if (direction.includes('top')) {
                    const maxDy = startHeight - minHeight;
                    const minDy = -startTop;
                    const clampedDy = Math.max(minDy, Math.min(dy, maxDy));
                    newTop = startTop + clampedDy;
                    newHeight = startHeight - clampedDy;
                }

                win.style.width = Math.round(newWidth) + 'px';
                win.style.height = Math.round(newHeight) + 'px';
                win.style.left = Math.round(newLeft) + 'px';
                win.style.top = Math.round(newTop) + 'px';
            }

            function onMouseUp() {
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
            }

            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        });
    });

    return win;
}

function centerAndOpenReportWindow(winOrId, defaultWidth = 950, defaultHeight = 520) {
    const win = setupMovableResizableReportWindow(winOrId);
    if (!win) return;

    highestReportZIndex++;
    win.style.zIndex = highestReportZIndex;

    const initialWidth = Math.min(defaultWidth, Math.floor(window.innerWidth * 0.95));
    const initialHeight = Math.min(defaultHeight, Math.floor(window.innerHeight * 0.85));
    const left = Math.max(0, Math.floor((window.innerWidth - initialWidth) / 2));
    const top = Math.max(0, Math.floor((window.innerHeight - initialHeight) / 2));

    win.style.width = initialWidth + 'px';
    win.style.height = initialHeight + 'px';
    win.style.left = left + 'px';
    win.style.top = top + 'px';
    win.style.right = 'auto';
    win.style.bottom = 'auto';
    win.style.transform = 'none';
    win.style.display = 'flex';
}

function openWindow(id) {
    try {
        let openWins = JSON.parse(sessionStorage.getItem('hims_ipd_open_windows') || '[]');
        if (!openWins.includes(id)) {
            openWins.push(id);
            sessionStorage.setItem('hims_ipd_open_windows', JSON.stringify(openWins));
        }
    } catch (e) {}

    if (IPD_REPORT_WINDOW_IDS.includes(id)) {
        centerAndOpenReportWindow(id);
    } else {
        const el = document.getElementById(id);
        if (el) el.style.display = 'flex';
    }
}

function closeWindow(id) {
    try {
        let openWins = JSON.parse(sessionStorage.getItem('hims_ipd_open_windows') || '[]');
        openWins = openWins.filter(wId => wId !== id);
        if (openWins.length === 0) {
            sessionStorage.removeItem('hims_ipd_open_windows');
        } else {
            sessionStorage.setItem('hims_ipd_open_windows', JSON.stringify(openWins));
        }
    } catch (e) {}

    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
}

function restoreIpdState() {
    try {
        let openWins = JSON.parse(sessionStorage.getItem('hims_ipd_open_windows') || '[]');
        if (Array.isArray(openWins) && openWins.length > 0) {
            openWins.forEach(id => {
                if (document.getElementById(id)) {
                    openWindow(id);
                }
            });
        }
    } catch (e) {
        console.warn('IPD restoreState error:', e);
    }
}
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(restoreIpdState, 80));
} else {
    setTimeout(restoreIpdState, 80);
}

// Window resize listener to keep open report windows bounded inside viewport
window.addEventListener('resize', () => {
    IPD_REPORT_WINDOW_IDS.forEach(id => {
        const win = document.getElementById(id);
        if (!win || win.style.display === 'none') return;

        const rect = win.getBoundingClientRect();
        let width = rect.width;
        let height = rect.height;

        if (width > window.innerWidth * 0.96) {
            width = Math.max(Math.min(520, window.innerWidth), window.innerWidth * 0.96);
            win.style.width = width + 'px';
        }
        if (height > window.innerHeight * 0.86) {
            height = Math.max(Math.min(280, window.innerHeight), window.innerHeight * 0.86);
            win.style.height = height + 'px';
        }

        const maxLeft = Math.max(0, window.innerWidth - width);
        const maxTop = Math.max(0, window.innerHeight - height);
        let left = Math.max(0, Math.min(rect.left, maxLeft));
        let top = Math.max(0, Math.min(rect.top, maxTop));

        win.style.left = left + 'px';
        win.style.top = top + 'px';
    });
});

function notifyIpdLiveChange(type, ipdNumber) {
    try {
        localStorage.setItem('hims_ipd_updated', JSON.stringify({ type, ipdNumber, timestamp: Date.now() }));
        if (typeof BroadcastChannel !== 'undefined') {
            const bc = new BroadcastChannel('hims_ipd_channel');
            bc.postMessage({ type, ipdNumber, timestamp: Date.now() });
            setTimeout(() => bc.close(), 100);
        }
    } catch (e) {}
}

function updateClock() {
    document.getElementById('clock').innerText = new Date().toLocaleTimeString();
}
setInterval(updateClock, 1000);
updateClock();

// Edit Registration Logic

async function searchEditPatient(type) {
    const ipd_number = document.getElementById('search_ipd_number').value;
    const uhid = document.getElementById('search_edit_uhid').value;
    
    let queryParams = '';
    if (type === 'ipd' && ipd_number) {
        queryParams = `ipd_number=${encodeURIComponent(ipd_number)}`;
    } else if (type === 'uhid' && uhid) {
        queryParams = `uhid=${encodeURIComponent(uhid)}`;
    } else {
        alert("Please enter a valid Patient ID or UHID.");
        return;
    }

    try {
        const res = await fetch(`/api/ipd/patient/search?${queryParams}`);
        const result = await res.json();
        
        if (result.success && result.data) {
            const p = result.data;
            document.getElementById('edit_ipd_number').value = p.ipd_number || '';
            document.getElementById('edit_uhid').value = p.uhid || '';
            document.getElementById('edit_patientName').value = p.patient_name || '';
            document.getElementById('edit_guardianName').value = p.guardian_name || '';
            document.getElementById('edit_address').value = p.address || '';
            document.getElementById('edit_city').value = p.city || '';
            document.getElementById('edit_state').value = p.state || '';
            document.getElementById('edit_phone').value = p.phone || '';
            document.getElementById('edit_gender').value = p.gender || 'M';
            document.getElementById('edit_age').value = p.age || '';
            document.getElementById('edit_age_unit').value = p.age_unit || 'Year';
            document.getElementById('edit_date_of_visit').value = p.admission_date || '';
            document.getElementById('edit_department_id').value = p.department_id || '';
            document.getElementById('edit_doctor_id').value = p.doctor_id || '';
            document.getElementById('edit_ward').value = p.ward || '';
            document.getElementById('edit_bed_number').value = p.bed_number || '';
            
            // Update Grid
            const deptSelect = document.getElementById('edit_department_id');
            const deptText = deptSelect.options[deptSelect.selectedIndex]?.text || '';
            document.getElementById('edit_dept_text').value = deptText;
            document.getElementById('e_grid_dept').innerText = deptText;
            document.getElementById('e_grid_ward').innerText = p.ward || '';
            document.getElementById('e_grid_bed').innerText = p.bed_number || '';
            document.getElementById('e_grid_charge').innerText = '0.00';
            document.getElementById('e_grid_alloc').innerText = 'Allocated';
            
            // Highlight department list
            document.querySelectorAll('#edit_dept_list .dept-item').forEach(el => {
                el.style.background = 'white';
                el.style.color = '#333';
            });
            const selectedItem = document.getElementById(`dept_item_${p.department_id}`);
            if (selectedItem) {
                selectedItem.style.background = '#2563eb';
                selectedItem.style.color = 'white';
            }

        } else {
            alert('Patient not found.');
            document.getElementById('ipdEditForm').reset();
            document.querySelectorAll('#edit_dept_list .dept-item').forEach(el => {
                el.style.background = 'white';
                el.style.color = '#333';
            });
            document.getElementById('e_grid_dept').innerText = '';
            document.getElementById('e_grid_ward').innerText = '';
            document.getElementById('e_grid_bed').innerText = '';
            document.getElementById('e_grid_charge').innerText = '';
            document.getElementById('e_grid_alloc').innerText = '';
        }
    } catch (e) {
        console.error("Failed to search patient", e);
        alert('Failed to connect to server.');
    }
}

document.getElementById('ipdEditForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ipd_number = document.getElementById('edit_ipd_number').value;
    if (!ipd_number) {
        alert("Please load a patient first.");
        return;
    }
    
    const formData = new FormData(e.target);
    const payload = Object.fromEntries(formData.entries());

    try {
        const res = await fetch(`/api/ipd/admit/${ipd_number}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        
        if (data.success) {
            alert(data.message || 'Patient details updated successfully.');
            closeWindow('editAdmissionWindow');
        } else {
            alert('Error updating patient: ' + data.error);
        }
    } catch (err) {
        console.error("Failed to update patient", err);
        alert('Failed to connect to server.');
    }
});

// Dept Transfer Logic

async function searchTransferPatient() {
    const ipd_number = document.getElementById('t_search_ipd_number').value;
    if (!ipd_number) {
        alert("Please enter a valid Patient ID.");
        return;
    }

    try {
        const res = await fetch(`/api/ipd/patient/search?ipd_number=${encodeURIComponent(ipd_number)}`);
        const result = await res.json();
        
        if (result.success && result.data) {
            const p = result.data;
            if (p.status !== 'Admitted') {
                alert("Discharged patients cannot be transferred.");
                return;
            }
            
            document.getElementById('t_ipd_number').value = p.ipd_number || '';
            document.getElementById('t_uhid').value = p.uhid || '';
            document.getElementById('t_patientName').value = p.patient_name || '';
            document.getElementById('t_guardianName').value = p.guardian_name || '';
            document.getElementById('t_address').value = p.address || '';
            document.getElementById('t_city').value = p.city || '';
            document.getElementById('t_state').value = p.state || '';
            document.getElementById('t_phone').value = p.phone || '';
            document.getElementById('t_gender').value = p.gender || 'M';
            document.getElementById('t_age').value = p.age ? `${p.age} ${p.age_unit}` : '';
            
            document.getElementById('t_source').value = 'Normal';
            document.getElementById('t_patient_type').value = p.patient_type || 'General';
            
            const now = new Date();
            document.getElementById('t_date_of_transfer').value = now.toLocaleString();
            
            // Set current dept text
            const deptSelect = document.getElementById('t_new_department_id');
            let currentDeptName = '';
            for (let i = 0; i < deptSelect.options.length; i++) {
                if (deptSelect.options[i].value == p.department_id) {
                    currentDeptName = deptSelect.options[i].text;
                    break;
                }
            }
            document.getElementById('t_current_dept').value = currentDeptName;
            document.getElementById('t_current_dept_id').value = p.department_id || '';
            
            // Highlight current dept in list
            document.querySelectorAll('#t_dept_list .dept-item').forEach(el => {
                el.style.background = 'white';
                el.style.color = '#333';
            });
            const selectedItem = document.getElementById(`t_dept_item_${p.department_id}`);
            if (selectedItem) {
                selectedItem.style.background = '#e57373';
                selectedItem.style.color = 'white';
            }
            
            // Load transfer history
            loadTransferHistory(p.ipd_number);

        } else {
            alert('IPD Patient not found.');
            document.getElementById('ipdTransferForm').reset();
            document.getElementById('t_history_table').getElementsByTagName('tbody')[0].innerHTML = '';
        }
    } catch (e) {
        console.error("Failed to search transfer patient", e);
        alert('Failed to connect to server.');
    }
}

async function loadTransferHistory(ipd_number) {
    try {
        const res = await fetch(`/api/ipd/transfer_history/${encodeURIComponent(ipd_number)}`);
        const result = await res.json();
        
        const tbody = document.getElementById('t_history_table').getElementsByTagName('tbody')[0];
        tbody.innerHTML = '';
        
        if (result.success && result.data) {
            result.data.forEach(h => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>-</td>
                    <td>${h.new_dept_name || ''}</td>
                    <td>${h.new_ward || ''}</td>
                    <td>${h.new_bed_number || ''}</td>
                    <td>Transferred</td>
                    <td>${h.comment || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch (e) {
        console.error("Failed to load transfer history", e);
    }
}

// Department dropdown listener to simulate bed availability (simplified for frontend)
document.getElementById('t_new_department_id').addEventListener('change', (e) => {
    const selectedDeptId = e.target.value;
    const selectedDeptText = e.target.options[e.target.selectedIndex]?.text || '';
    document.getElementById('t_grid_dept').innerText = selectedDeptText;
    
    // Highlight list
    document.querySelectorAll('#t_dept_list .dept-item').forEach(el => {
        if(el.style.background === 'rgb(229, 115, 115)') return; // keep current red
        el.style.background = 'white';
        el.style.color = '#333';
    });
    const selectedItem = document.getElementById(`t_dept_item_${selectedDeptId}`);
    if (selectedItem && selectedItem.style.background !== 'rgb(229, 115, 115)') {
        selectedItem.style.background = '#2563eb';
        selectedItem.style.color = 'white';
    }
});

document.getElementById('ipdTransferForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ipd_number = document.getElementById('t_ipd_number').value;
    if (!ipd_number) {
        alert("Please search and load an IPD patient first.");
        return;
    }
    
    const formData = new FormData(e.target);
    const payload = Object.fromEntries(formData.entries());
    
    // Add ipd_number just in case disabled/readonly fields aren't caught
    payload.ipd_number = ipd_number;

    try {
        const res = await fetch(`/api/ipd/transfer`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        
        if (data.success) {
            notifyIpdLiveChange('TRANSFER', payload.ipd_number);
            alert('Patient transferred successfully.');
            // Reload patient details to show updated data
            searchTransferPatient();
        } else {
            alert(data.error);
        }
    } catch (err) {
        console.error("Failed to transfer patient", err);
        alert('Failed to connect to server.');
    }
});

function printTransferCasePaper() {
    const ipd_number = document.getElementById('t_ipd_number').value;
    if (!ipd_number) {
        alert("Please search and load an IPD patient first.");
        return;
    }
    
    const printWindow = window.open('', '_blank', 'width=800,height=600');
    
    const html = `
        <html>
        <head>
            <title>Patient Transfer Case Paper</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 20px; }
                h1 { text-align: center; }
                table { width: 100%; border-collapse: collapse; margin-top: 20px; }
                th, td { border: 1px solid #000; padding: 8px; text-align: left; }
                th { background-color: #f2f2f2; }
            </style>
        </head>
        <body>
            <h1>Hospital Name</h1>
            <h2 style="text-align:center;">Patient Transfer Case Paper</h2>
            
            <table>
                <tr>
                    <th>IPD No</th>
                    <td>${ipd_number}</td>
                    <th>UHID</th>
                    <td>${document.getElementById('t_uhid').value}</td>
                </tr>
                <tr>
                    <th>Patient Name</th>
                    <td>${document.getElementById('t_patientName').value}</td>
                    <th>Age / Sex</th>
                    <td>${document.getElementById('t_age').value} / ${document.getElementById('t_gender').value}</td>
                </tr>
                <tr>
                    <th>Guardian</th>
                    <td colspan="3">${document.getElementById('t_guardianName').value}</td>
                </tr>
            </table>

            <h3>Transfer Details</h3>
            <table>
                <tr>
                    <th>From Department</th>
                    <td>${document.getElementById('t_current_dept').value}</td>
                    <th>To Department</th>
                    <td>${document.getElementById('t_new_department_id').options[document.getElementById('t_new_department_id').selectedIndex]?.text || ''}</td>
                </tr>
                <tr>
                    <th>From Ward/Bed</th>
                    <td>-</td>
                    <th>To Ward/Bed</th>
                    <td>${document.getElementById('t_new_ward').value} / ${document.getElementById('t_new_bed_number').value}</td>
                </tr>
                <tr>
                    <th>Date of Transfer</th>
                    <td colspan="3">${document.getElementById('t_date_of_transfer').value}</td>
                </tr>
            </table>
            
            <br><br><br>
            <div style="display:flex; justify-content:space-between;">
                <div><strong>Signature of Authorized Signatory</strong></div>
                <div><strong>Transferred By</strong></div>
            </div>
            
            <script>
                window.onload = function() { window.print(); window.close(); }
            </script>
        </body>
        </html>
    `;
    printWindow.document.write(html);
    printWindow.document.close();
}

// Discharge Logic - Secure Authentication Helper
function getDischargeAuthHeaders(extraHeaders = {}) {
    const headers = { ...extraHeaders };
    try {
        const u = JSON.parse(localStorage.getItem('himsUser') || '{}');
        if (u.session_id) {
            headers['x-session-id'] = u.session_id;
            headers['Authorization'] = 'Bearer ' + u.session_id;
        }
    } catch (e) {}
    return headers;
}

async function searchDischargePatient(mode) {
    const ipd_number = mode === 'discharge' 
        ? document.getElementById('d_search_ipd_number').value 
        : document.getElementById('cd_search_ipd_number').value;

    if (!ipd_number) {
        alert("Please enter a valid Patient IPD No.");
        return;
    }

    try {
        const res = await fetch(`/api/ipd/discharge/search/${encodeURIComponent(ipd_number)}`, {
            headers: getDischargeAuthHeaders()
        });
        const result = await res.json();
        
        if (result.success && result.data) {
            const p = result.data;
            
            if (mode === 'discharge') {
                if (p.status === 'Discharged') {
                    showDischargeErrorModal('Patient is already discharged.');
                    return;
                }
                
                document.getElementById('d_ipd_number').value = p.ipd_number || '';
                document.getElementById('d_uhid').value = p.uhid || '';
                document.getElementById('d_adm_date').value = (p.admission_date || '').split(' ')[0] || '';
                document.getElementById('d_adm_time').value = (p.admission_date || '').split(' ')[1] || '';
                document.getElementById('d_patientName').value = p.patient_name || '';
                document.getElementById('d_guardianName').value = p.guardian_name || '';
                document.getElementById('d_age_sex').value = `${p.age || ''} ${p.age_unit || ''} / ${p.gender || ''}`;
                document.getElementById('d_address').value = p.address || '';
                document.getElementById('d_city').value = p.city || '';
                document.getElementById('d_state').value = p.state || '';
                document.getElementById('d_department').value = p.department || '';
                document.getElementById('d_bed_detail').value = `${p.ward || ''} / ${p.bed_number || ''}`;
                
                // Set default discharge date/time
                const now = new Date();
                document.getElementById('d_discharge_date').value = now.toISOString().split('T')[0];
                document.getElementById('d_discharge_time').value = now.toTimeString().substring(0, 5);
                
                // If existing discharge info exists (for update mode)
                if (p.discharge_date) document.getElementById('d_discharge_date').value = p.discharge_date;
                if (p.discharge_time) document.getElementById('d_discharge_time').value = p.discharge_time;
                if (p.discharge_status) document.getElementById('d_discharge_status').value = p.discharge_status;
                if (p.icd_code) document.getElementById('d_icd_code').value = p.icd_code;
                if (p.final_diagnosis) {
                    document.getElementById('d_final_diagnosis').value = p.final_diagnosis;
                } else if (p.summary_diagnosis) {
                    document.getElementById('d_final_diagnosis').value = p.summary_diagnosis;
                }
                if (p.remark) document.getElementById('d_remark').value = p.remark;

                // Update Advice Status Banner in Discharge Window
                const adviceBanner = document.getElementById('d_advice_status_banner');
                if (adviceBanner) {
                    if (p.advice_status === 'ISSUED') {
                        adviceBanner.style.display = 'block';
                        adviceBanner.style.background = '#dcfce7';
                        adviceBanner.style.color = '#15803d';
                        adviceBanner.style.border = '1px solid #bbf7d0';
                        adviceBanner.innerHTML = `<i class="fa-solid fa-circle-check"></i> <strong>Doctor Discharge Advice Issued:</strong> #${p.advice_no || ''} (${p.advice_date || ''}) | Summary Status: ${p.summary_status || 'Issued'}`;
                    } else {
                        adviceBanner.style.display = 'block';
                        adviceBanner.style.background = '#fef3c7';
                        adviceBanner.style.color = '#92400e';
                        adviceBanner.style.border = '1px solid #fde68a';
                        adviceBanner.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> <strong>Notice:</strong> No doctor discharge advice has been issued for this admission yet. An authorized doctor must first issue discharge advice in Doctor Management System.`;
                    }
                }
                
                // Load history grid
                const tbody = document.getElementById('d_history_table').getElementsByTagName('tbody')[0];
                tbody.innerHTML = `<tr>
                    <td>${p.department || ''}</td>
                    <td>${p.ward || ''}</td>
                    <td>${formatGlobalDate(p.admission_date)}</td>
                    <td>${p.bed_number || ''}</td>
                    <td>${p.status || ''}</td>
                </tr>`;
                
            } else if (mode === 'cancel') {
                if (p.status !== 'Discharged') {
                    alert('Patient is not discharged. Discharge cancellation is not required.');
                    return;
                }
                
                document.getElementById('cd_ipd_number').value = p.ipd_number || '';
                document.getElementById('cd_uhid').value = p.uhid || '';
                document.getElementById('cd_patientName').value = p.patient_name || '';
                document.getElementById('cd_guardianName').value = p.guardian_name || '';
                document.getElementById('cd_adm_date').value = p.admission_date || '';
                document.getElementById('cd_department').value = p.department || '';
                document.getElementById('cd_bed_detail').value = `${p.ward || ''} / ${p.bed_number || ''}`;
                document.getElementById('cd_discharge_date').value = p.discharge_date || '';
                document.getElementById('cd_discharge_time').value = p.discharge_time || '';
                document.getElementById('cd_discharge_status').value = p.discharge_status || '';
                document.getElementById('cd_final_diagnosis').value = p.final_diagnosis || '';
                document.getElementById('cd_remark').value = p.remark || '';
            }

        } else {
            alert('IPD Patient not found.');
        }
    } catch (e) {
        console.error("Failed to search patient", e);
        alert('Failed to connect to server.');
    }
}

async function submitDischarge(method) {
    const ipd_number = document.getElementById('d_ipd_number')?.value;
    if (!ipd_number) {
        showDischargeErrorModal("Please load a patient first.");
        return;
    }
    
    const formData = new FormData(document.getElementById('ipdDischargeForm'));
    const payload = Object.fromEntries(formData.entries());
    payload.ipd_number = ipd_number;

    try {
        const url = method === 'POST' ? '/api/ipd/discharge' : `/api/ipd/discharge/${encodeURIComponent(ipd_number)}`;
        const res = await fetch(url, {
            method: method,
            headers: getDischargeAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        
        if (data.success) {
            notifyIpdLiveChange('DISCHARGE', ipd_number);
            if (typeof loadDischargeAdviceList === 'function') {
                loadDischargeAdviceList();
            }
            if (typeof loadIPDPatients === 'function') {
                loadIPDPatients();
            }
            const title = method === 'PUT' ? 'Discharge Updated Successfully' : 'Patient Discharged Successfully';
            const msg = method === 'PUT' ? (data.message || 'Discharge details updated successfully.') : 'Patient has been discharged successfully.';
            showDischargeSuccessModal(title, msg);
        } else {
            showDischargeErrorModal(data.error || data.message || 'Failed to discharge patient.');
        }
    } catch (err) {
        console.error("Failed to process discharge", err);
        showDischargeErrorModal('Failed to connect to server.');
    }
}

function showDischargeSuccessModal(title = 'Patient Discharged Successfully', message = 'Patient has been discharged successfully.') {
    const titleEl = document.getElementById('ipdDischargeSuccessTitle');
    const msgEl = document.getElementById('ipdDischargeSuccessMessage');
    if (titleEl) titleEl.innerText = title;
    if (msgEl) msgEl.innerText = message;

    const modal = document.getElementById('ipdDischargeSuccessModal');
    if (modal) {
        modal.style.display = 'flex';
        setTimeout(() => {
            const btn = document.getElementById('btnDischargeSuccessOk');
            if (btn) btn.focus();
        }, 50);
    }
}

function closeDischargeSuccessModal() {
    const modal = document.getElementById('ipdDischargeSuccessModal');
    if (modal) modal.style.display = 'none';
    closeWindow('dischargeWindow');
}

function showDischargeErrorModal(message) {
    const msgEl = document.getElementById('ipdDischargeErrorMessage');
    if (msgEl) msgEl.innerText = message || 'An error occurred during discharge.';

    const modal = document.getElementById('ipdDischargeErrorModal');
    if (modal) {
        modal.style.display = 'flex';
        setTimeout(() => {
            const btn = document.getElementById('btnDischargeErrorOk');
            if (btn) btn.focus();
        }, 50);
    }
}

function closeDischargeErrorModal() {
    const modal = document.getElementById('ipdDischargeErrorModal');
    if (modal) modal.style.display = 'none';
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.key === 'Enter') {
        const successModal = document.getElementById('ipdDischargeSuccessModal');
        if (successModal && successModal.style.display === 'flex') {
            closeDischargeSuccessModal();
            return;
        }
        const errModal = document.getElementById('ipdDischargeErrorModal');
        if (errModal && errModal.style.display === 'flex') {
            closeDischargeErrorModal();
            return;
        }
    }
});

async function submitCancelDischarge() {
    const ipd_number = document.getElementById('cd_ipd_number').value;
    const reason = document.getElementById('cd_cancellation_reason').value;
    
    if (!ipd_number) {
        alert("Please load a discharged patient first.");
        return;
    }
    if (!reason.trim()) {
        alert("Cancellation reason is mandatory.");
        return;
    }
    
    if (!confirm("Are you sure you want to cancel this discharge?")) {
        return;
    }

    try {
        const res = await fetch('/api/ipd/discharge/cancel', {
            method: 'POST',
            headers: getDischargeAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ ipd_number, cancellation_reason: reason })
        });
        const data = await res.json();
        
        if (data.success) {
            notifyIpdLiveChange('CANCEL_DISCHARGE', ipd_number);
            alert(data.message || 'Discharge cancelled successfully.');
            closeWindow('cancelDischargeWindow');
            if (typeof loadDischargeAdviceList === 'function') {
                loadDischargeAdviceList();
            }
            if (typeof loadIPDPatients === 'function') {
                loadIPDPatients();
            }
        } else {
            alert('Error: ' + data.error);
        }
    } catch (err) {
        console.error("Failed to cancel discharge", err);
        alert('Failed to connect to server.');
    }
}

function printDischargeSummary() {
    const ipd_number = document.getElementById('d_ipd_number').value;
    if (!ipd_number) {
        alert("Please load a patient first.");
        return;
    }
    
    const printWin = window.open(`/Doctor/discharge_summary.html?ipd_number=${encodeURIComponent(ipd_number)}&mode=readonly`, '_blank');
    if (printWin) {
        printWin.focus();
    }
}

// In Patient Search Logic
async function executeInPatientSearch() {
    const uhid = document.getElementById('ips_uhid').value;
    if (!uhid) {
        alert("Please enter UHID/C.R.No.");
        return;
    }

    try {
        const res = await fetch(`/api/ipd/patient_search/${encodeURIComponent(uhid)}`);
        const result = await res.json();
        
        const bedTbody = document.getElementById('ips_bed_history').getElementsByTagName('tbody')[0];
        const serviceTbody = document.getElementById('ips_service_history').getElementsByTagName('tbody')[0];
        
        // Clear previous data
        bedTbody.innerHTML = '';
        serviceTbody.innerHTML = '';
        document.getElementById('ips_ipd_number').value = '';
        document.getElementById('ips_patient_name').value = '';
        document.getElementById('ips_guardian').value = '';
        document.getElementById('ips_age').value = '';
        document.getElementById('ips_sex').value = '';
        document.getElementById('ips_city').value = '';
        document.getElementById('ips_state').value = '';
        document.getElementById('ips_address').value = '';
        document.getElementById('ips_source').value = '';

        if (result.success && result.data && result.data.patient) {
            const p = result.data.patient;
            const beds = result.data.bed_history || [];
            const services = result.data.service_history || [];
            
            // Set basic details
            document.getElementById('ips_ipd_number').value = p.ipd_number || '';
            document.getElementById('ips_patient_name').value = p.patient_name || '';
            document.getElementById('ips_guardian').value = p.guardian_name || '';
            document.getElementById('ips_age').value = `${p.age || ''} ${p.age_unit || ''}`;
            document.getElementById('ips_sex').value = p.gender || '';
            document.getElementById('ips_city').value = p.city || '';
            document.getElementById('ips_state').value = p.state || '';
            document.getElementById('ips_address').value = p.address || '';
            document.getElementById('ips_source').value = p.source || 'Normal';
            
            // Set Bed History
            if (beds.length > 0) {
                beds.forEach(b => {
                    const tr = document.createElement('tr');
                    tr.innerHTML = `
                        <td style="text-align:center;">-</td>
                        <td style="text-align:left;">${b.dept || ''}</td>
                        <td style="text-align:left;">${b.ward || ''}</td>
                        <td style="text-align:center;">${(b.date || '').split(' ')[0] || ''}</td>
                        <td style="text-align:center;">${b.bed_no || ''}</td>
                        <td style="text-align:center;">${b.status || ''}</td>
                    `;
                    bedTbody.appendChild(tr);
                });
            } else {
                bedTbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:#888;">No bed history found</td></tr>`;
            }
            
            // Set Service History
            if (services.length > 0) {
                services.forEach(s => {
                    const tr = document.createElement('tr');
                    tr.innerHTML = `
                        <td style="text-align:left;">${s.service_name || ''}</td>
                        <td style="text-align:center;">${s.service_date || ''}</td>
                        <td style="text-align:left;">${s.service_type || ''}</td>
                    `;
                    serviceTbody.appendChild(tr);
                });
            } else {
                serviceTbody.innerHTML = `<tr><td colspan="3" style="text-align:center; color:#888;">No service history found</td></tr>`;
            }
            
        } else {
            alert('Patient not found.');
        }
    } catch (e) {
        console.error("Failed to execute patient search", e);
        alert('Failed to connect to server.');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    pollIpdBulkJobStatus(); // Auto resume on load

    loadDepartments();
    loadDoctors();
    loadNextIPDNumber();
});

async function loadDepartments() {
    try {
        const res = await fetch('/api/departments');
        const data = await res.json();
        if (data.success && Array.isArray(data.data)) {
            const selects = [document.getElementById('department_id'), document.getElementById('edit_department_id'), document.getElementById('t_new_department_id')].filter(Boolean);
            const deptList = document.getElementById('edit_dept_list');
            const tDeptList = document.getElementById('t_dept_list');

            const optionsHtml = '<option value="">Select Department</option>' +
                data.data.map(d => `<option value="${d.id}">${d.name}</option>`).join('');

            selects.forEach(select => {
                select.innerHTML = optionsHtml;
            });

            if (deptList) {
                deptList.innerHTML = data.data.map(d => `<div class="dept-item" id="dept_item_${d.id}">${d.name}</div>`).join('');
            }
            if (tDeptList) {
                tDeptList.innerHTML = data.data.map(d => `<div class="dept-item" id="t_dept_item_${d.id}">${d.name}</div>`).join('');
            }
            const newRegDeptList = document.getElementById('new_reg_dept_list');
            if (newRegDeptList) {
                newRegDeptList.innerHTML = `<h4>Department</h4>` + data.data.map(d => `<div class="dept-item" id="reg_dept_item_${d.id}" data-dept-id="${d.id}" onclick="selectRegistrationDept(${d.id})">${d.name}</div>`).join('');
            }
        }
    } catch (e) {
        console.error("Failed to load departments", e);
    }
}

function selectRegistrationDept(deptId) {
    const deptInput = document.getElementById('department_id');
    if (deptInput) deptInput.value = deptId || '';
    const items = document.querySelectorAll('#new_reg_dept_list .dept-item');
    items.forEach(it => {
        if (it.getAttribute('data-dept-id') == String(deptId)) {
            it.classList.add('selected');
            it.style.background = '#004080';
            it.style.color = '#fff';
        } else {
            it.classList.remove('selected');
            it.style.background = '';
            it.style.color = '';
        }
    });
}

async function loadDoctors() {
    try {
        const res = await fetch('/api/doctors');
        const data = await res.json();
        if (data.success && Array.isArray(data.data)) {
            const selects = [document.getElementById('doctor_id'), document.getElementById('edit_doctor_id'), document.getElementById('t_new_doctor_id')].filter(Boolean);
            const optionsHtml = '<option value="">Select Doctor</option>' +
                data.data.map(d => `<option value="${d.id}">${d.name} (${d.department})</option>`).join('');

            selects.forEach(select => {
                select.innerHTML = optionsHtml;
            });
        }
    } catch (e) {
        console.error("Failed to load doctors", e);
    }
}

async function fetchPatientDetails() {
    const uhid = document.getElementById('uhid').value;
    if (!uhid) return;
    
    try {
        const res = await fetch(`/api/patients/${uhid}`);
        const data = await res.json();
        if (data.success && data.data) {
            const p = data.data;
            document.getElementById('patientName').value = p.patient_name || '';
            document.getElementById('guardianName').value = p.guardian_name || '';
            document.getElementById('address').value = p.address || '';
            document.getElementById('state').value = p.state || '';
            document.getElementById('phone').value = p.phone || '';
            document.getElementById('gender').value = p.gender || '';
            document.getElementById('age').value = p.age ? `${p.age} ${p.age_unit}` : '';
        } else {
            alert('Patient not found. Please register the patient in OPD first.');
            document.getElementById('patientName').value = '';
            document.getElementById('guardianName').value = '';
            document.getElementById('address').value = '';
            document.getElementById('state').value = '';
            document.getElementById('phone').value = '';
            document.getElementById('gender').value = '';
            document.getElementById('age').value = '';
        }
    } catch (e) {
        console.error("Failed to fetch patient details", e);
    }
}

document.getElementById('ipdAdmissionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    const payload = Object.fromEntries(formData.entries());

    // Synchronize ward and bed if user filled the visual inputs
    const uiWard = document.getElementById('ui_ward_input');
    const uiBed = document.getElementById('ui_bed_input');
    if (uiWard && uiWard.value && !payload.ward) payload.ward = uiWard.value.trim();
    if (uiBed && uiBed.value && !payload.bed_number) payload.bed_number = uiBed.value.trim();

    try {
        const res = await fetch('/api/ipd/admit', {
            method: 'POST',
            headers: { 
                'Content-Type': 'application/json',
                ...getDischargeAuthHeaders()
            },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        
        if (data.success) {
            notifyIpdLiveChange('ADMIT', data.ipd_number);
            alert(`Patient admitted successfully! IPD Number: ${data.ipd_number}`);
            e.target.reset();
            document.getElementById('patientName').value = '';
            document.getElementById('gender').value = '';
            document.getElementById('age').value = '';
            document.getElementById('guardianName').value = '';
            document.getElementById('address').value = '';
            document.getElementById('state').value = '';
            document.getElementById('phone').value = '';
            if (document.getElementById('admission_advice_number')) {
                document.getElementById('admission_advice_number').value = '';
            }
            if (document.getElementById('department_id')) {
                document.getElementById('department_id').value = '';
            }
            selectRegistrationDept(null);
            if (uiWard) uiWard.value = '';
            if (uiBed) uiBed.value = '';
            closeWindow('admissionWindow');
            loadIPDPatients();
            if (typeof loadAdmissionAdviceList === 'function') {
                loadAdmissionAdviceList();
            }
        } else {
            alert("Error admitting patient: " + data.error);
        }
    } catch (err) {
        alert("Server error: " + err.message);
    }
});

async function loadIPDPatients() {
    try {
        const res = await fetch('/api/ipd/patients');
        const data = await res.json();
        const tbody = document.querySelector('#ipdTable tbody');
        tbody.innerHTML = '';
        
        if (data.success) {
            data.data.forEach(p => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${p.ipd_number}</td>
                    <td>${p.uhid}</td>
                    <td>${p.patient_name}</td>
                    <td>${p.department}</td>
                    <td>${p.doctor}</td>
                    <td>${p.ward}</td>
                    <td>${p.bed_number || '-'}</td>
                    <td>${formatGlobalDate(p.admission_date)}</td>
                    <td>
                        <span style="background-color: ${p.status === 'Admitted' ? '#e6ffe6' : '#ffe6e6'}; padding: 2px 5px; border-radius: 3px; font-weight: bold; color: ${p.status === 'Admitted' ? 'green' : 'red'};">
                            ${p.status}
                        </span>
                    </td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch (e) {
        console.error("Failed to load IPD patients", e);
    }
}

// Load Next IPD Number for Registration Form
async function loadNextIPDNumber() {
    try {
        const res = await fetch('/api/ipd/next-id');
        const data = await res.json();
        if (data.success && data.ipd_number) {
            const ipdInput = document.getElementById('ipd_number');
            ipdInput.value = data.ipd_number;
        }
    } catch (e) {
        console.error("Failed to fetch next IPD Number", e);
    }
}

// Drag Modal Logic
function makeDraggable(modalId, headerId) {
    const modal = document.getElementById(modalId);
    const header = document.getElementById(headerId);
    if (!modal || !header) return;

    let isDragging = false;
    let initialMouseX;
    let initialMouseY;

    header.addEventListener('mousedown', (e) => {
        isDragging = true;
        initialMouseX = e.clientX;
        initialMouseY = e.clientY;
        
        modal.style.transition = 'none'; // Disable transition for smooth dragging
        
        // Calculate the current exact pixel position relative to the offset parent
        const rect = modal.getBoundingClientRect();
        const parentRect = modal.parentElement.getBoundingClientRect();
        
        // Lock it in place with exact pixels and remove transform to prevent jumping
        modal.style.left = (rect.left - parentRect.left) + 'px';
        modal.style.top = (rect.top - parentRect.top) + 'px';
        modal.style.transform = 'none';
    });

    document.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        
        const dx = e.clientX - initialMouseX;
        const dy = e.clientY - initialMouseY;
        
        initialMouseX = e.clientX;
        initialMouseY = e.clientY;
        
        // Move by delta
        modal.style.left = (parseFloat(modal.style.left) + dx) + 'px';
        modal.style.top = (parseFloat(modal.style.top) + dy) + 'px';
    });

    document.addEventListener('mouseup', () => {
        isDragging = false;
    });
}

// Date Wise Admission Logic
let dwaDataCache = [];

function openDateWiseAdmissionReport() {
    openWindow('dateWiseAdmissionReportWindow');
    // Set default dates to current date
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('dwa_from_date').value = today;
    document.getElementById('dwa_to_date').value = today;
    document.getElementById('dwa_search_id').value = '';
    document.getElementById('dwa_search_name').value = '';
    document.getElementById('dwa_sort_dept').value = '';
    document.getElementById('dwa_sort_ward').value = '';
    
    // Clear grid
    const tbody = document.getElementById('dwa_table').getElementsByTagName('tbody')[0];
    tbody.innerHTML = '';
    document.getElementById('dwa_total_count').innerText = '0';
}

async function fetchDateWiseAdmissions() {
    const from_date = document.getElementById('dwa_from_date').value;
    const to_date = document.getElementById('dwa_to_date').value;
    const patient_id = document.getElementById('dwa_search_id').value;
    const patient_name = document.getElementById('dwa_search_name').value;
    const sortDept = document.getElementById('dwa_sort_dept').value;
    const sortWard = document.getElementById('dwa_sort_ward').value;

    if (from_date && to_date && from_date > to_date) {
        alert("From date cannot be greater than To date.");
        return;
    }

    try {
        let url = `/api/ipd/reports/date-wise-admission?`;
        if (from_date) url += `from_date=${encodeURIComponent(from_date)}&`;
        if (to_date) url += `to_date=${encodeURIComponent(to_date)}&`;
        if (patient_id) url += `patient_id=${encodeURIComponent(patient_id)}&`;
        if (patient_name) url += `patient_name=${encodeURIComponent(patient_name)}&`;

        const res = await fetch(url);
        const result = await res.json();

        if (result.success) {
            let data = result.data || [];
            
            // Client-side sorting based on dropdowns
            if (sortDept) {
                data.sort((a, b) => {
                    if (a.dept < b.dept) return sortDept === 'ASC' ? -1 : 1;
                    if (a.dept > b.dept) return sortDept === 'ASC' ? 1 : -1;
                    return 0;
                });
            }
            // Sort by ward if selected (using bed_no as proxy for ward info, assuming bed_no contains ward info or ward could be added to schema later)
            // But we can sort by bed_no field directly since it often contains Ward ID like "E. Medicine-W1..."
            if (sortWard) {
                data.sort((a, b) => {
                    if (a.bed_no < b.bed_no) return sortWard === 'ASC' ? -1 : 1;
                    if (a.bed_no > b.bed_no) return sortWard === 'ASC' ? 1 : -1;
                    return 0;
                });
            }

            // Renumber S.No after sorting
            data.forEach((r, i) => r.s_no = i + 1);
            
            dwaDataCache = data;
            renderDateWiseAdmissions(data);
        } else {
            console.error(result.error);
            alert("Failed to fetch records.");
        }
    } catch (e) {
        console.error("Error fetching date wise admissions", e);
    }
}

function renderDateWiseAdmissions(data) {
    const tbody = document.getElementById('dwa_table').getElementsByTagName('tbody')[0];
    tbody.innerHTML = '';
    
    if (data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="14" style="text-align:center; padding: 20px;">No admission records found for the selected criteria.</td></tr>`;
        document.getElementById('dwa_total_count').innerText = '0';
        return;
    }

    data.forEach(r => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="text-align:center;">${r.s_no}</td>
            <td style="text-align:center;">${r.uhid || ''}</td>
            <td style="text-align:center;">${r.ipd_no || ''}</td>
            <td>${r.pt_name || ''}</td>
            <td style="text-align:center;">${r.age_sex || ''}</td>
            <td>${r.guardian || ''}</td>
            <td>${r.address || ''}</td>
            <td style="text-align:center;">${formatIpdDateTime(r.adm_date_time)}</td>
            <td style="text-align:center;">${r.bed_no || ''}</td>
            <td>${r.unit || ''}</td>
            <td>${r.consultant || ''}</td>
            <td>${r.pro_diag || ''}</td>
            <td style="text-align:center;">${r.type || ''}</td>
            <td>${r.dept || ''}</td>
        `;
        tbody.appendChild(tr);
    });

    document.getElementById('dwa_total_count').innerText = data.length;
}

function printDateWiseAdmissions() {
    if (dwaDataCache.length === 0) {
        alert("No data to print.");
        return;
    }
    const from_date = document.getElementById('dwa_from_date').value;
    const to_date = document.getElementById('dwa_to_date').value;
    
    let html = `
        <html>
        <head>
            <title>Date Wise Admission</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 12px; margin: 20px; }
                h2 { text-align: center; margin-bottom: 5px; }
                h3 { text-align: center; margin-top: 0; margin-bottom: 20px; }
                .meta { display: flex; justify-content: space-between; margin-bottom: 10px; font-weight: bold; }
                table { width: 100%; border-collapse: collapse; }
                th, td { border: 1px solid #000; padding: 5px; text-align: left; }
                th { background-color: #f0f0f0; }
                .center { text-align: center; }
            </style>
        </head>
        <body>
            <h2>Hospital Name</h2>
            <h3>Date Wise Admission</h3>
            
            <div class="meta">
                <div>From Date: ${from_date} <span style="margin-left: 20px;">To Date: ${to_date}</span></div>
                <div>Total Patients: ${dwaDataCache.length}</div>
            </div>
            
            <table>
                <thead>
                    <tr>
                        <th class="center">S.No</th>
                        <th class="center">UHID/C.R.No</th>
                        <th class="center">I.P. No</th>
                        <th>Pt.Name</th>
                        <th class="center">Age/Sex</th>
                        <th>Guardian</th>
                        <th>Address</th>
                        <th class="center">Adm. date/Time</th>
                        <th class="center">Bed no</th>
                        <th>Unit</th>
                        <th>Consultant</th>
                        <th>Pro. Diag.</th>
                        <th class="center">Type</th>
                        <th>Dept</th>
                    </tr>
                </thead>
                <tbody>
    `;
    
    dwaDataCache.forEach(r => {
        html += `
            <tr>
                <td class="center">${r.s_no}</td>
                <td class="center">${r.uhid || ''}</td>
                <td class="center">${r.ipd_no || ''}</td>
                <td>${r.pt_name || ''}</td>
                <td class="center">${r.age_sex || ''}</td>
                <td>${r.guardian || ''}</td>
                <td>${r.address || ''}</td>
                <td class="center">${formatIpdDateTime(r.adm_date_time)}</td>
                <td class="center">${r.bed_no || ''}</td>
                <td>${r.unit || ''}</td>
                <td>${r.consultant || ''}</td>
                <td>${r.pro_diag || ''}</td>
                <td class="center">${r.type || ''}</td>
                <td>${r.dept || ''}</td>
            </tr>
        `;
    });
    
    html += `
                </tbody>
            </table>
            
            <script>
                window.onload = function() { window.print(); window.close(); }
            </script>
        </body>
        </html>
    `;
    
    const printWin = window.open('', '_blank');
    printWin.document.write(html);
    printWin.document.close();
}

// Department Wise Admission Logic
let deptReportDataCache = [];

async function openDepartmentWiseAdmissionReport() {
    openWindow('departmentWiseAdmissionReportWindow');
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('dept_from_date').value = today;
    document.getElementById('dept_to_date').value = today;
    
    // Clear grid
    document.getElementById('dept_table').getElementsByTagName('tbody')[0].innerHTML = '';
    document.getElementById('dept_total_count').innerText = '0';
    
    // Populate departments and wards
    try {
        const dRes = await fetch('/api/departments');
        const dData = await dRes.json();
        const dSelect = document.getElementById('dept_sort_dept');
        if(dData.success && Array.isArray(dData.data)) {
            dSelect.innerHTML = '<option value="">All Departments</option>' + dData.data.map(d => `<option value="${d.name}">${d.name}</option>`).join('');
        } else {
            dSelect.innerHTML = '<option value="">All Departments</option>';
        }

        // To populate wards, ideally we hit an endpoint. Since we don't have a /api/wards, we will hit /api/beds to extract unique wards.
        const bRes = await fetch('/api/beds');
        const bData = await bRes.json();
        const wSelect = document.getElementById('dept_sort_ward');
        if(bData.success && Array.isArray(bData.data)) {
            const uniqueWards = [...new Set(bData.data.map(b => b.ward_name).filter(Boolean))];
            wSelect.innerHTML = '<option value="">All Wards</option>' + uniqueWards.map(w => `<option value="${w}">${w}</option>`).join('');
        } else {
            wSelect.innerHTML = '<option value="">All Wards</option>';
        }
    } catch(e) {
        console.error("Error populating dropdowns", e);
    }
}

async function fetchDepartmentWiseAdmissions() {
    const from_date = document.getElementById('dept_from_date').value;
    const to_date = document.getElementById('dept_to_date').value;
    const department = document.getElementById('dept_sort_dept').value;
    const ward = document.getElementById('dept_sort_ward').value;

    if (from_date && to_date && from_date > to_date) {
        alert("From date cannot be greater than To date.");
        return;
    }

    try {
        let url = `/api/ipd/reports/department-wise-admission?`;
        if (from_date) url += `from_date=${encodeURIComponent(from_date)}&`;
        if (to_date) url += `to_date=${encodeURIComponent(to_date)}&`;
        if (department) url += `department=${encodeURIComponent(department)}&`;
        if (ward) url += `ward=${encodeURIComponent(ward)}&`;

        const res = await fetch(url);
        const result = await res.json();

        if (result.success) {
            deptReportDataCache = result.data || [];
            renderDepartmentWiseAdmissions(deptReportDataCache);
        } else {
            console.error(result.error);
            alert("Failed to fetch records.");
        }
    } catch (e) {
        console.error("Error fetching department wise admissions", e);
    }
}

function renderDepartmentWiseAdmissions(data) {
    const tbody = document.getElementById('dept_table').getElementsByTagName('tbody')[0];
    tbody.innerHTML = '';
    
    if (data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="15" style="text-align:center; padding: 20px;">No admission records found for the selected criteria.</td></tr>`;
        document.getElementById('dept_total_count').innerText = '0';
        return;
    }

    data.forEach(r => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="text-align:center;">${r.s_no}</td>
            <td style="text-align:center;">${r.uhid || ''}</td>
            <td style="text-align:center;">${r.ipd_no || ''}</td>
            <td>${r.pt_name || ''}</td>
            <td style="text-align:center;">${r.age_sex || ''}</td>
            <td>${r.address || ''}</td>
            <td style="text-align:center;">${formatIpdDateTime(r.adm_date_time)}</td>
            <td style="text-align:center;">${r.dis_date_time || '--'}</td>
            <td style="text-align:center;">${r.ward || ''}</td>
            <td style="text-align:center;">${r.bed_no || ''}</td>
            <td>${r.unit || ''}</td>
            <td>${r.consultant || ''}</td>
            <td>${r.final_diag || '-'}</td>
            <td style="text-align:center;">${r.type || ''}</td>
            <td style="text-align:center;">${r.panel || '-'}</td>
        `;
        tbody.appendChild(tr);
    });

    document.getElementById('dept_total_count').innerText = data.length;
}

function printDepartmentWiseAdmissions() {
    if (deptReportDataCache.length === 0) {
        alert("No data to print.");
        return;
    }
    const from_date = document.getElementById('dept_from_date').value;
    const to_date = document.getElementById('dept_to_date').value;
    const dept = document.getElementById('dept_sort_dept').value || 'All Departments';
    const ward = document.getElementById('dept_sort_ward').value || 'All Wards';
    
    let html = `
        <html>
        <head>
            <title>Department Wise Admission</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 12px; margin: 20px; }
                h2 { text-align: center; margin-bottom: 5px; }
                h3 { text-align: center; margin-top: 0; margin-bottom: 20px; }
                .meta { display: flex; justify-content: space-between; margin-bottom: 10px; font-weight: bold; }
                table { width: 100%; border-collapse: collapse; }
                th, td { border: 1px solid #000; padding: 5px; text-align: left; }
                th { background-color: #f0f0f0; }
                .center { text-align: center; }
            </style>
        </head>
        <body>
            <h2>Hospital Name</h2>
            <h3>Department Wise Admission</h3>
            
            <div class="meta">
                <div>From Date: ${from_date} <span style="margin-left: 20px;">To Date: ${to_date}</span></div>
                <div>Department: ${dept} <span style="margin-left: 20px;">Ward: ${ward}</span></div>
                <div>Total Patients: ${deptReportDataCache.length}</div>
            </div>
            
            <table>
                <thead>
                    <tr>
                        <th class="center">S.No</th>
                        <th class="center">UHID/C.R.No</th>
                        <th class="center">I.P. No</th>
                        <th>Pt.Name</th>
                        <th class="center">Age/Sex</th>
                        <th>Address</th>
                        <th class="center">Adm. date/Time</th>
                        <th class="center">Dis. date/Time</th>
                        <th class="center">Ward</th>
                        <th class="center">Bed no</th>
                        <th>Unit</th>
                        <th>Consultant</th>
                        <th>Final Diag</th>
                        <th class="center">Type</th>
                        <th class="center">Panel</th>
                    </tr>
                </thead>
                <tbody>
    `;
    
    deptReportDataCache.forEach(r => {
        html += `
            <tr>
                <td class="center">${r.s_no}</td>
                <td class="center">${r.uhid || ''}</td>
                <td class="center">${r.ipd_no || ''}</td>
                <td>${r.pt_name || ''}</td>
                <td class="center">${r.age_sex || ''}</td>
                <td>${r.address || ''}</td>
                <td class="center">${formatIpdDateTime(r.adm_date_time)}</td>
                <td class="center">${r.dis_date_time || '--'}</td>
                <td class="center">${r.ward || ''}</td>
                <td class="center">${r.bed_no || ''}</td>
                <td>${r.unit || ''}</td>
                <td>${r.consultant || ''}</td>
                <td>${r.final_diag || '-'}</td>
                <td class="center">${r.type || ''}</td>
                <td class="center">${r.panel || '-'}</td>
            </tr>
        `;
    });
    
    html += `
                </tbody>
            </table>
            
            <script>
                window.onload = function() { window.print(); window.close(); }
            </script>
        </body>
        </html>
    `;
    
    const printWin = window.open('', '_blank');
    printWin.document.write(html);
    printWin.document.close();
}

function exportDepartmentWiseAdmissions() {
    if (deptReportDataCache.length === 0) {
        alert("No data to export.");
        return;
    }
    
    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "S.No,UHID/C.R.No,I.P. No,Pt.Name,Age/Sex,Address,Adm. date/Time,Dis. date/Time,Ward,Bed no,Unit,Consultant,Final Diag,Type,Panel\n";
    
    deptReportDataCache.forEach(r => {
        // Escape quotes and wrap fields with commas in quotes
        const row = [
            r.s_no,
            r.uhid,
            r.ipd_no,
            `"${(r.pt_name || '').replace(/"/g, '""')}"`,
            `"${(r.age_sex || '').replace(/"/g, '""')}"`,
            `"${(r.address || '').replace(/"/g, '""')}"`,
            `"${formatIpdDateTime(r.adm_date_time)}"`,
            `"${(r.dis_date_time || '').replace(/"/g, '""')}"`,
            `"${(r.ward || '').replace(/"/g, '""')}"`,
            `"${(r.bed_no || '').replace(/"/g, '""')}"`,
            `"${(r.unit || '').replace(/"/g, '""')}"`,
            `"${(r.consultant || '').replace(/"/g, '""')}"`,
            `"${(r.final_diag || '').replace(/"/g, '""')}"`,
            `"${(r.type || '').replace(/"/g, '""')}"`,
            `"${(r.panel || '').replace(/"/g, '""')}"`
        ];
        csvContent += row.join(",") + "\n";
    });
    
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "Department_Wise_Admission.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// Male/Female Admission Logic
let mfReportDataCache = [];

function openMaleFemaleAdmissionReport() {
    openWindow('maleFemaleAdmissionReportWindow');
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('mf_from_date').value = today;
    document.getElementById('mf_to_date').value = today;
    document.getElementById('mf_gender').value = 'ALL';
    
    // Clear grid
    document.getElementById('mf_table').getElementsByTagName('tbody')[0].innerHTML = '';
    document.getElementById('mf_total_count').innerText = '0';
}

async function fetchMaleFemaleAdmissions() {
    const from_date = document.getElementById('mf_from_date').value;
    const to_date = document.getElementById('mf_to_date').value;
    const gender = document.getElementById('mf_gender').value;

    if (from_date && to_date && from_date > to_date) {
        alert("From date cannot be greater than To date.");
        return;
    }

    try {
        let url = `/api/ipd/reports/male-female-admission?`;
        if (from_date) url += `from_date=${encodeURIComponent(from_date)}&`;
        if (to_date) url += `to_date=${encodeURIComponent(to_date)}&`;
        if (gender) url += `gender=${encodeURIComponent(gender)}&`;

        const res = await fetch(url);
        const result = await res.json();

        if (result.success) {
            mfReportDataCache = result.data || [];
            renderMaleFemaleAdmissions(mfReportDataCache);
        } else {
            console.error(result.error);
            alert("Failed to fetch records.");
        }
    } catch (e) {
        console.error("Error fetching male/female admissions", e);
    }
}

function renderMaleFemaleAdmissions(data) {
    const tbody = document.getElementById('mf_table').getElementsByTagName('tbody')[0];
    tbody.innerHTML = '';
    
    if (data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding: 20px;">No admission records found for the selected criteria.</td></tr>`;
        document.getElementById('mf_total_count').innerText = '0';
        return;
    }

    data.forEach(r => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="text-align:center;">${r.s_no}</td>
            <td style="text-align:center;">${r.uhid || ''}</td>
            <td style="text-align:center;">${r.ipd_no || ''}</td>
            <td>${r.pt_name || ''}</td>
            <td>${r.guardian || ''}</td>
            <td>${r.address || ''}</td>
            <td style="text-align:center;">${r.age_sex || ''}</td>
            <td style="text-align:center;">${formatIpdDateTime(r.adm_date_time)}</td>
            <td style="text-align:center;">${r.dis_date_time || '--'}</td>
            <td style="text-align:center;">${r.bed_no || ''}</td>
            <td>${r.department || ''}</td>
            <td style="text-align:center;">${r.source || 'Normal'}</td>
        `;
        tbody.appendChild(tr);
    });

    document.getElementById('mf_total_count').innerText = data.length;
}

function printMaleFemaleAdmissions() {
    if (mfReportDataCache.length === 0) {
        alert("No data to print.");
        return;
    }
    const from_date = document.getElementById('mf_from_date').value;
    const to_date = document.getElementById('mf_to_date').value;
    const gender = document.getElementById('mf_gender').value;
    
    let html = `
        <html>
        <head>
            <title>Male/Female Admission</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 12px; margin: 20px; }
                h2 { text-align: center; margin-bottom: 5px; }
                h3 { text-align: center; margin-top: 0; margin-bottom: 20px; }
                .meta { display: flex; justify-content: space-between; margin-bottom: 10px; font-weight: bold; }
                table { width: 100%; border-collapse: collapse; }
                th, td { border: 1px solid #000; padding: 5px; text-align: left; }
                th { background-color: #f0f0f0; }
                .center { text-align: center; }
            </style>
        </head>
        <body>
            <h2>Hospital Name</h2>
            <h3>Male/Female Admission</h3>
            
            <div class="meta">
                <div>From Date: ${from_date} <span style="margin-left: 20px;">To Date: ${to_date}</span></div>
                <div>Gender: ${gender}</div>
                <div>No. of Patient: ${mfReportDataCache.length}</div>
            </div>
            
            <table>
                <thead>
                    <tr>
                        <th class="center">S.No</th>
                        <th class="center">UHID/C.R.N.</th>
                        <th class="center">I.P. No</th>
                        <th>Pt.Name</th>
                        <th>Guardian</th>
                        <th>Address</th>
                        <th class="center">Age/Sex</th>
                        <th class="center">Adm. date</th>
                        <th class="center">Dis. date</th>
                        <th class="center">Bed no</th>
                        <th>Department</th>
                        <th class="center">Source</th>
                    </tr>
                </thead>
                <tbody>
    `;
    
    mfReportDataCache.forEach(r => {
        html += `
            <tr>
                <td class="center">${r.s_no}</td>
                <td class="center">${r.uhid || ''}</td>
                <td class="center">${r.ipd_no || ''}</td>
                <td>${r.pt_name || ''}</td>
                <td>${r.guardian || ''}</td>
                <td>${r.address || ''}</td>
                <td class="center">${r.age_sex || ''}</td>
                <td class="center">${formatIpdDateTime(r.adm_date_time)}</td>
                <td class="center">${r.dis_date_time || '--'}</td>
                <td class="center">${r.bed_no || ''}</td>
                <td>${r.department || ''}</td>
                <td class="center">${r.source || 'Normal'}</td>
            </tr>
        `;
    });
    
    html += `
                </tbody>
            </table>
            
            <script>
                window.onload = function() { window.print(); window.close(); }
            </script>
        </body>
        </html>
    `;
    
    const printWin = window.open('', '_blank');
    printWin.document.write(html);
    printWin.document.close();
}

// Patient Admit Report Logic
let paReportDataCache = [];

async function openPatientAdmitReport() {
    openWindow('patientAdmitReportWindow');
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('pa_selected_date').value = today;
    
    document.getElementById('pa_search_id').value = '';
    document.getElementById('pa_search_name').value = '';
    document.getElementById('pa_search_id_check').checked = false;
    document.getElementById('pa_search_name_check').checked = false;
    togglePaSearch();
    
    // Clear grid
    document.getElementById('pa_table').getElementsByTagName('tbody')[0].innerHTML = '';
    document.getElementById('pa_total_count').innerText = '0';
    
    // Populate departments and wards
    try {
        const dRes = await fetch('/api/departments');
        const dData = await dRes.json();
        const dSelect = document.getElementById('pa_department');
        if(dData.success && Array.isArray(dData.data)) {
            dSelect.innerHTML = '<option value="All Departments">All Departments</option>' + dData.data.map(d => `<option value="${d.name}">${d.name}</option>`).join('');
        } else {
            dSelect.innerHTML = '<option value="All Departments">All Departments</option>';
        }

        const bRes = await fetch('/api/beds');
        const bData = await bRes.json();
        const wSelect = document.getElementById('pa_ward');
        if(bData.success && Array.isArray(bData.data)) {
            const uniqueWards = [...new Set(bData.data.map(b => b.ward_name).filter(Boolean))];
            wSelect.innerHTML = '<option value="All Wards">All Wards</option>' + uniqueWards.map(w => `<option value="${w}">${w}</option>`).join('');
        } else {
            wSelect.innerHTML = '<option value="All Wards">All Wards</option>';
        }
    } catch(e) {
        console.error("Error populating dropdowns", e);
    }
}

function togglePaSearch() {
    document.getElementById('pa_search_id').disabled = !document.getElementById('pa_search_id_check').checked;
    document.getElementById('pa_search_name').disabled = !document.getElementById('pa_search_name_check').checked;
    if(!document.getElementById('pa_search_id_check').checked) document.getElementById('pa_search_id').value = '';
    if(!document.getElementById('pa_search_name_check').checked) document.getElementById('pa_search_name').value = '';
}

async function fetchPatientAdmitReport() {
    const selected_date = document.getElementById('pa_selected_date').value;
    const department = document.getElementById('pa_department').value;
    const ward = document.getElementById('pa_ward').value;
    
    let patient_id = '';
    if(document.getElementById('pa_search_id_check').checked) {
        patient_id = document.getElementById('pa_search_id').value.trim();
    }
    let patient_name = '';
    if(document.getElementById('pa_search_name_check').checked) {
        patient_name = document.getElementById('pa_search_name').value.trim();
    }

    if (!selected_date) {
        alert("Please select a date.");
        return;
    }

    try {
        let url = `/api/ipd/reports/patient-admit-report?selected_date=${encodeURIComponent(selected_date)}`;
        if (department) url += `&department=${encodeURIComponent(department)}`;
        if (ward) url += `&ward=${encodeURIComponent(ward)}`;
        if (patient_id) url += `&patient_id=${encodeURIComponent(patient_id)}`;
        if (patient_name) url += `&patient_name=${encodeURIComponent(patient_name)}`;

        const res = await fetch(url);
        const result = await res.json();

        if (result.success) {
            paReportDataCache = result.data || [];
            renderPatientAdmitReport(paReportDataCache);
        } else {
            console.error(result.error);
            alert("Failed to fetch records.");
        }
    } catch (e) {
        console.error("Error fetching patient admit report", e);
    }
}

function renderPatientAdmitReport(data) {
    const tbody = document.getElementById('pa_table').getElementsByTagName('tbody')[0];
    tbody.innerHTML = '';
    
    if (data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding: 20px;">No currently admitted patients found.</td></tr>`;
        document.getElementById('pa_total_count').innerText = '0';
        return;
    }

    data.forEach((r, i) => {
        // Fix newline replacing for UI display
        const addressBlock = r.name_co_address.replace(/\n/g, '<br>');
        
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="text-align:center;">${i + 1}</td>
            <td style="text-align:center;">${r.cr_no || ''}</td>
            <td style="text-align:center;">${r.patient_id || ''}</td>
            <td>${addressBlock}</td>
            <td style="text-align:center;">${r.age || ''}</td>
            <td style="text-align:center;">${r.sex || ''}</td>
            <td style="text-align:center;">${r.admit_date || ''}</td>
            <td>${r.dept || ''}</td>
            <td>${r.unit || '-'}</td>
            <td>${r.ward || ''}</td>
            <td style="text-align:center;">${r.bed_no || ''}</td>
            <td>${r.pro_diag || '-'}</td>
        `;
        tbody.appendChild(tr);
    });

    document.getElementById('pa_total_count').innerText = data.length;
}

function printPatientAdmitReport(mode) {
    if (paReportDataCache.length === 0) {
        alert("No active patients to print.");
        return;
    }
    const selected_date = document.getElementById('pa_selected_date').value;
    
    let reportData = paReportDataCache;
    let title = "Patient Admit Report - All Departments";
    
    if (mode === 'DEPT') {
        const dept = document.getElementById('pa_department').value;
        if(dept && dept !== 'All Departments') {
            title = `Patient Admit Report - Department: ${dept}`;
        } else {
            title = `Patient Admit Report - Dept Wise`;
        }
    } else if (mode === 'WARD') {
        const ward = document.getElementById('pa_ward').value;
        if(ward && ward !== 'All Wards') {
            title = `Patient Admit Report - Ward: ${ward}`;
        } else {
            title = `Patient Admit Report - Ward Wise`;
        }
    }
    
    let html = `
        <html>
        <head>
            <title>${title}</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 12px; margin: 20px; }
                h2 { text-align: center; margin-bottom: 5px; }
                h3 { text-align: center; margin-top: 0; margin-bottom: 20px; }
                .meta { display: flex; justify-content: space-between; margin-bottom: 10px; font-weight: bold; }
                table { width: 100%; border-collapse: collapse; }
                th, td { border: 1px solid #000; padding: 5px; text-align: left; vertical-align: top; }
                th { background-color: #f0f0f0; }
                .center { text-align: center; }
            </style>
        </head>
        <body>
            <h2>Hospital Name</h2>
            <h3>${title}</h3>
            
            <div class="meta">
                <div>Selected Date: ${selected_date}</div>
                <div>Total Patients: ${reportData.length}</div>
            </div>
            
            <table>
                <thead>
                    <tr>
                        <th class="center">S.No</th>
                        <th class="center">CR_No</th>
                        <th class="center">Patient_id</th>
                        <th>Name, c/o, address</th>
                        <th class="center">Age</th>
                        <th class="center">Sex</th>
                        <th class="center">Admit_Date</th>
                        <th>Dept</th>
                        <th>Unit</th>
                        <th>Ward</th>
                        <th class="center">Bed No</th>
                        <th>Pro_Diag</th>
                    </tr>
                </thead>
                <tbody>
    `;
    
    reportData.forEach((r, i) => {
        const addressBlock = r.name_co_address.replace(/\n/g, '<br>');
        html += `
            <tr>
                <td class="center">${i + 1}</td>
                <td class="center">${r.cr_no || ''}</td>
                <td class="center">${r.patient_id || ''}</td>
                <td>${addressBlock}</td>
                <td class="center">${r.age || ''}</td>
                <td class="center">${r.sex || ''}</td>
                <td class="center">${r.admit_date || ''}</td>
                <td>${r.dept || ''}</td>
                <td>${r.unit || '-'}</td>
                <td>${r.ward || ''}</td>
                <td class="center">${r.bed_no || ''}</td>
                <td>${r.pro_diag || '-'}</td>
            </tr>
        `;
    });
    
    html += `
                </tbody>
            </table>
            
            <script>
                window.onload = function() { window.print(); window.close(); }
            </script>
        </body>
        </html>
    `;
    
    const printWin = window.open('', '_blank');
    printWin.document.write(html);
    printWin.document.close();
}

// Patient Transfer Report Logic
let ptrReportDataCache = [];

async function openPatientTransferReport() {
    openWindow('patientTransferReportWindow');
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('ptr_start_date').value = today;
    
    // Clear grid
    document.getElementById('ptr_table').getElementsByTagName('tbody')[0].innerHTML = '';
    document.getElementById('ptr_total_count').innerText = '0';
    
    // Populate departments and wards
    try {
        const dRes = await fetch('/api/departments');
        const dData = await dRes.json();
        const dSelect = document.getElementById('ptr_department');
        if(dData.success && Array.isArray(dData.data)) {
            dSelect.innerHTML = '<option value="All Departments">All Departments</option>' + dData.data.map(d => `<option value="${d.name}">${d.name}</option>`).join('');
        } else {
            dSelect.innerHTML = '<option value="All Departments">All Departments</option>';
        }

        const bRes = await fetch('/api/beds');
        const bData = await bRes.json();
        const wSelect = document.getElementById('ptr_ward');
        if(bData.success && Array.isArray(bData.data)) {
            const uniqueWards = [...new Set(bData.data.map(b => b.ward_name).filter(Boolean))];
            wSelect.innerHTML = '<option value="All Wards">All Wards</option>' + uniqueWards.map(w => `<option value="${w}">${w}</option>`).join('');
        } else {
            wSelect.innerHTML = '<option value="All Wards">All Wards</option>';
        }
    } catch(e) {
        console.error("Error populating dropdowns", e);
    }
}

async function fetchPatientTransferReport() {
    const start_date = document.getElementById('ptr_start_date').value;
    const department = document.getElementById('ptr_department').value;
    const ward = document.getElementById('ptr_ward').value;
    
    if (!start_date) {
        alert("Please select a start date.");
        return;
    }

    try {
        let url = `/api/ipd/reports/patient-transfer-report?start_date=${encodeURIComponent(start_date)}`;
        if (department) url += `&department=${encodeURIComponent(department)}`;
        if (ward) url += `&ward=${encodeURIComponent(ward)}`;

        const res = await fetch(url);
        const result = await res.json();

        if (result.success) {
            ptrReportDataCache = result.data || [];
            renderPatientTransferReport(ptrReportDataCache);
        } else {
            console.error(result.error);
            alert("Failed to fetch records.");
        }
    } catch (e) {
        console.error("Error fetching patient transfer report", e);
    }
}

function renderPatientTransferReport(data) {
    const tbody = document.getElementById('ptr_table').getElementsByTagName('tbody')[0];
    tbody.innerHTML = '';
    
    if (data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; padding: 20px;">No transfer records found.</td></tr>`;
        document.getElementById('ptr_total_count').innerText = '0';
        return;
    }

    data.forEach((patient, i) => {
        // Parent Admission Row
        const tr = document.createElement('tr');
        tr.style.backgroundColor = "#fdfdfd";
        tr.innerHTML = `
            <td style="text-align:center; font-weight:bold;">${patient.s_no}</td>
            <td style="text-align:center;">${patient.cr_no || ''}</td>
            <td style="text-align:center;">${patient.ipd_no || ''}</td>
            <td style="font-weight:bold;">${patient.pt_name || ''}</td>
            <td style="text-align:center;">${patient.age_sex || ''}</td>
            <td style="text-align:center;">${patient.adm_date || ''}</td>
            <td style="text-align:center;">${patient.adm_time || ''}</td>
            <td>${patient.orig_dept || ''}</td>
            <td>${patient.orig_unit || '-'}</td>
            <td style="text-align:center;">${patient.orig_bed || ''}</td>
            <td>${patient.orig_ward || ''}</td>
            <td style="text-align:center;">-</td>
            <td style="text-align:center;">${patient.status || ''}</td>
        `;
        tbody.appendChild(tr);
        
        // Child Transfer Rows
        if (patient.transfers && patient.transfers.length > 0) {
            patient.transfers.forEach(t => {
                const trChild = document.createElement('tr');
                trChild.style.backgroundColor = "#fff";
                trChild.innerHTML = `
                    <td></td>
                    <td></td>
                    <td></td>
                    <td style="padding-left: 20px; font-style: italic; color: #555;">↳ Transfer-to</td>
                    <td></td>
                    <td></td>
                    <td></td>
                    <td>${t.dept || ''}</td>
                    <td>${t.unit || '-'}</td>
                    <td style="text-align:center;">${t.bed_no || ''}</td>
                    <td>${t.ward || ''}</td>
                    <td style="text-align:center;">${t.transfer_date} ${t.transfer_time}</td>
                    <td style="text-align:center; color: #d32f2f; font-weight: bold;">${t.status || 'T'}</td>
                `;
                tbody.appendChild(trChild);
            });
        }
    });

    document.getElementById('ptr_total_count').innerText = data.length;
}

function printPatientTransferReport() {
    if (ptrReportDataCache.length === 0) {
        alert("No transfer records to print.");
        return;
    }
    const start_date = document.getElementById('ptr_start_date').value;
    const dept = document.getElementById('ptr_department').value;
    const ward = document.getElementById('ptr_ward').value;
    
    let html = `
        <html>
        <head>
            <title>Patient Transfer Report</title>
            <style>
                @page { size: landscape; margin: 10mm; }
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 11px; margin: 0; }
                h2 { text-align: center; margin-bottom: 5px; font-size: 16px; }
                h3 { text-align: center; margin-top: 0; margin-bottom: 15px; font-size: 14px; }
                .meta { display: flex; justify-content: space-between; margin-bottom: 10px; font-weight: bold; }
                table { width: 100%; border-collapse: collapse; }
                th, td { border: 1px solid #000; padding: 4px; text-align: left; vertical-align: middle; }
                th { background-color: #f0f0f0; }
                .center { text-align: center; }
                .transfer-row { background-color: #f9f9f9; }
                .transfer-label { padding-left: 15px; font-style: italic; color: #555; }
            </style>
        </head>
        <body>
            <h2>Hospital Name</h2>
            <h3>Patient Transfer Report</h3>
            
            <div class="meta">
                <div>Start Date: ${start_date} | Dept: ${dept} | Ward: ${ward}</div>
                <div>Total Patients: ${ptrReportDataCache.length}</div>
            </div>
            
            <table>
                <thead>
                    <tr>
                        <th class="center" style="width: 30px;">S.No</th>
                        <th class="center">C.R.No</th>
                        <th class="center">I.P. No</th>
                        <th>Pt.Name</th>
                        <th class="center">Age/Sex</th>
                        <th class="center">Adm. date</th>
                        <th class="center">Adm.In/T Time</th>
                        <th>Dept</th>
                        <th>Unit</th>
                        <th class="center">Bed No</th>
                        <th>Ward</th>
                        <th class="center">T/D/d-Time</th>
                        <th class="center">Status</th>
                    </tr>
                </thead>
                <tbody>
    `;
    
    ptrReportDataCache.forEach((patient) => {
        html += `
            <tr>
                <td class="center"><b>${patient.s_no}</b></td>
                <td class="center">${patient.cr_no || ''}</td>
                <td class="center">${patient.ipd_no || ''}</td>
                <td><b>${patient.pt_name || ''}</b></td>
                <td class="center">${patient.age_sex || ''}</td>
                <td class="center">${patient.adm_date || ''}</td>
                <td class="center">${patient.adm_time || ''}</td>
                <td>${patient.orig_dept || ''}</td>
                <td>${patient.orig_unit || '-'}</td>
                <td class="center">${patient.orig_bed || ''}</td>
                <td>${patient.orig_ward || ''}</td>
                <td class="center">-</td>
                <td class="center">${patient.status || ''}</td>
            </tr>
        `;
        
        if (patient.transfers && patient.transfers.length > 0) {
            patient.transfers.forEach(t => {
                html += `
                    <tr class="transfer-row">
                        <td></td>
                        <td></td>
                        <td></td>
                        <td class="transfer-label">↳ Transfer-to</td>
                        <td></td>
                        <td></td>
                        <td></td>
                        <td>${t.dept || ''}</td>
                        <td>${t.unit || '-'}</td>
                        <td class="center">${t.bed_no || ''}</td>
                        <td>${t.ward || ''}</td>
                        <td class="center">${t.transfer_date} ${t.transfer_time}</td>
                        <td class="center" style="font-weight:bold;">${t.status || 'T'}</td>
                    </tr>
                `;
            });
        }
    });
    
    html += `
                </tbody>
            </table>
            
            <script>
                window.onload = function() { window.print(); window.close(); }
            </script>
        </body>
        </html>
    `;
    
    const printWin = window.open('', '_blank');
    printWin.document.write(html);
    printWin.document.close();
}

// Patient Discharge Report Logic
let pdrReportDataCache = [];

async function openPatientDischargeReport() {
    openWindow('patientDischargeReportWindow');
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('pdr_from_date').value = today;
    document.getElementById('pdr_to_date').value = today;
    
    // Clear grid
    document.getElementById('pdr_table').getElementsByTagName('tbody')[0].innerHTML = '';
    document.getElementById('pdr_total_count').innerText = '0';
    
    // Populate departments and wards
    try {
        const dRes = await fetch('/api/departments');
        const dData = await dRes.json();
        const dSelect = document.getElementById('pdr_department');
        if(dData.success && Array.isArray(dData.data)) {
            dSelect.innerHTML = '<option value="All Departments">All Departments</option>' + dData.data.map(d => `<option value="${d.name}">${d.name}</option>`).join('');
        } else {
            dSelect.innerHTML = '<option value="All Departments">All Departments</option>';
        }

        const bRes = await fetch('/api/beds');
        const bData = await bRes.json();
        const wSelect = document.getElementById('pdr_ward');
        if(bData.success && Array.isArray(bData.data)) {
            const uniqueWards = [...new Set(bData.data.map(b => b.ward_name).filter(Boolean))];
            wSelect.innerHTML = '<option value="All Wards">All Wards</option>' + uniqueWards.map(w => `<option value="${w}">${w}</option>`).join('');
        } else {
            wSelect.innerHTML = '<option value="All Wards">All Wards</option>';
        }
    } catch(e) {
        console.error("Error populating dropdowns", e);
    }
}

async function fetchPatientDischargeReport() {
    const from_date = document.getElementById('pdr_from_date').value;
    const to_date = document.getElementById('pdr_to_date').value;
    const department = document.getElementById('pdr_department').value;
    const ward = document.getElementById('pdr_ward').value;
    
    if (!from_date || !to_date) {
        alert("Please select both From and To dates.");
        return;
    }

    try {
        let url = `/api/ipd/reports/patient-discharge-report?from_date=${encodeURIComponent(from_date)}&to_date=${encodeURIComponent(to_date)}`;
        if (department) url += `&department=${encodeURIComponent(department)}`;
        if (ward) url += `&ward=${encodeURIComponent(ward)}`;

        const res = await fetch(url);
        const result = await res.json();

        if (result.success) {
            pdrReportDataCache = result.data || [];
            renderPatientDischargeReport(pdrReportDataCache);
        } else {
            console.error(result.error);
            alert("Failed to fetch discharge records.");
        }
    } catch (e) {
        console.error("Error fetching patient discharge report", e);
    }
}

function renderPatientDischargeReport(data) {
    const tbody = document.getElementById('pdr_table').getElementsByTagName('tbody')[0];
    tbody.innerHTML = '';
    
    if (data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="18" style="text-align:center; padding: 20px;">No discharge records found.</td></tr>`;
        document.getElementById('pdr_total_count').innerText = '0';
        return;
    }

    data.forEach((r) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="text-align:center;">${r.s_no}</td>
            <td style="text-align:center;">${r.cr_no || ''}</td>
            <td style="text-align:center;">${r.ipd_no || ''}</td>
            <td>${r.pt_name || ''}</td>
            <td>${r.guardian || ''}</td>
            <td style="text-align:center;">${r.age_sex || ''}</td>
            <td style="text-align:center;">${r.adm_date || ''}</td>
            <td style="text-align:center;">${r.dis_date || ''}</td>
            <td style="text-align:center;">${r.d_time || ''}</td>
            <td>${r.bed_no || ''}</td>
            <td>${r.ward || ''}</td>
            <td>${r.department || ''}</td>
            <td>${r.unit || '-'}</td>
            <td>${r.diag || '-'}</td>
            <td style="text-align:center;">${r.status || ''}</td>
            <td style="text-align:center;">${r.type || ''}</td>
            <td>${r.consultant || '-'}</td>
            <td>${r.user || '-'}</td>
        `;
        tbody.appendChild(tr);
    });

    document.getElementById('pdr_total_count').innerText = data.length;
}

function printPatientDischargeReport() {
    if (pdrReportDataCache.length === 0) {
        alert("No discharge records to print.");
        return;
    }
    const from_date = document.getElementById('pdr_from_date').value;
    const to_date = document.getElementById('pdr_to_date').value;
    const dept = document.getElementById('pdr_department').value;
    const ward = document.getElementById('pdr_ward').value;
    
    let html = `
        <html>
        <head>
            <title>Patient Discharge Report</title>
            <style>
                @page { size: landscape; margin: 10mm; }
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 10px; margin: 0; }
                h2 { text-align: center; margin-bottom: 5px; font-size: 16px; }
                h3 { text-align: center; margin-top: 0; margin-bottom: 15px; font-size: 14px; }
                .meta { display: flex; justify-content: space-between; margin-bottom: 10px; font-weight: bold; }
                table { width: 100%; border-collapse: collapse; }
                th, td { border: 1px solid #000; padding: 4px; text-align: left; vertical-align: middle; }
                th { background-color: #f0f0f0; }
                .center { text-align: center; }
            </style>
        </head>
        <body>
            <h2>Hospital Name</h2>
            <h3>Patient Discharge Report</h3>
            
            <div class="meta">
                <div>From Date: ${from_date} &nbsp;&nbsp;&nbsp; To Date: ${to_date} &nbsp;&nbsp;&nbsp; Dept: ${dept} &nbsp;&nbsp;&nbsp; Ward: ${ward}</div>
                <div>Total Patients: ${pdrReportDataCache.length}</div>
            </div>
            
            <table>
                <thead>
                    <tr>
                        <th class="center">S.No.</th>
                        <th class="center">C.R.No</th>
                        <th class="center">I.P.No</th>
                        <th>Pt.Name</th>
                        <th>Guardian</th>
                        <th class="center">Age/Sex</th>
                        <th class="center">Adm. date</th>
                        <th class="center">Dis. date</th>
                        <th class="center">D.Time</th>
                        <th>Bed no</th>
                        <th>Ward</th>
                        <th>Department</th>
                        <th>Unit</th>
                        <th>Diag.</th>
                        <th class="center">Status</th>
                        <th class="center">Type</th>
                        <th>Consultant</th>
                        <th>User</th>
                    </tr>
                </thead>
                <tbody>
    `;
    
    pdrReportDataCache.forEach((r) => {
        html += `
            <tr>
                <td class="center">${r.s_no}</td>
                <td class="center">${r.cr_no || ''}</td>
                <td class="center">${r.ipd_no || ''}</td>
                <td>${r.pt_name || ''}</td>
                <td>${r.guardian || ''}</td>
                <td class="center">${r.age_sex || ''}</td>
                <td class="center">${r.adm_date || ''}</td>
                <td class="center">${r.dis_date || ''}</td>
                <td class="center">${r.d_time || ''}</td>
                <td>${r.bed_no || ''}</td>
                <td>${r.ward || ''}</td>
                <td>${r.department || ''}</td>
                <td>${r.unit || '-'}</td>
                <td>${r.diag || '-'}</td>
                <td class="center">${r.status || ''}</td>
                <td class="center">${r.type || ''}</td>
                <td>${r.consultant || '-'}</td>
                <td>${r.user || '-'}</td>
            </tr>
        `;
    });
    
    html += `
                </tbody>
            </table>
            
            <script>
                window.onload = function() { window.print(); window.close(); }
            </script>
        </body>
        </html>
    `;
    
    const printWin = window.open('', '_blank');
    printWin.document.write(html);
    printWin.document.close();
}

// Department Occupancy Report Logic
let dorReportDataCache = [];

function initDepartmentOccupancyReportWindow() {
    setupMovableResizableReportWindow('departmentOccupancyReportWindow');
}

function openDepartmentOccupancyReport() {
    centerAndOpenReportWindow('departmentOccupancyReportWindow', 900, 500);

    const today = new Date().toISOString().split('T')[0];
    document.getElementById('dor_from_date').value = today;
    document.getElementById('dor_to_date').value = today;
    
    // Clear grid
    document.getElementById('dor_table').getElementsByTagName('tbody')[0].innerHTML = '';
    
    // Clear totals
    document.getElementById('dor_total_available').innerText = '0';
    document.getElementById('dor_total_male').innerText = '0';
    document.getElementById('dor_total_female').innerText = '0';
    document.getElementById('dor_total_occupied').innerText = '0';
    document.getElementById('dor_total_percent').innerText = '0';
}

async function fetchDepartmentOccupancyReport() {
    // Only using to_date for snapshot calculation as per requirements
    const to_date = document.getElementById('dor_to_date').value;
    
    if (!to_date) {
        alert("Please select a To Date.");
        return;
    }

    try {
        let url = `/api/ipd/reports/department-occupancy-rate?to_date=${encodeURIComponent(to_date)}`;

        const res = await fetch(url);
        const result = await res.json();

        if (result.success) {
            dorReportDataCache = result.data || [];
            renderDepartmentOccupancyReport(dorReportDataCache);
        } else {
            console.error(result.error);
            alert("Failed to fetch occupancy records.");
        }
    } catch (e) {
        console.error("Error fetching department occupancy report", e);
    }
}

function renderDepartmentOccupancyReport(data) {
    const tbody = document.getElementById('dor_table').getElementsByTagName('tbody')[0];
    tbody.innerHTML = '';
    
    let totalAvail = 0;
    let totalMale = 0;
    let totalFemale = 0;
    
    if (data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding: 20px;">No occupancy records found.</td></tr>`;
    } else {
        data.forEach((r) => {
            totalAvail += r.available_beds;
            totalMale += r.male_occupied;
            totalFemale += r.female_occupied;
            
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="text-align:center;">${r.s_no}</td>
                <td>${r.service}</td>
                <td style="text-align:center;">${r.available_beds}</td>
                <td style="text-align:center;">${r.male_occupied}</td>
                <td style="text-align:center;">${r.female_occupied}</td>
                <td style="text-align:center;">${r.occupied_beds}</td>
                <td style="text-align:center;">${r.occupancy}</td>
            `;
            tbody.appendChild(tr);
        });
    }

    const totalOccupied = totalMale + totalFemale;
    let totalPercent = 0;
    if (totalAvail > 0) {
        totalPercent = Math.round((totalOccupied / totalAvail) * 100);
    }
    
    document.getElementById('dor_total_available').innerText = totalAvail;
    document.getElementById('dor_total_male').innerText = totalMale;
    document.getElementById('dor_total_female').innerText = totalFemale;
    document.getElementById('dor_total_occupied').innerText = totalOccupied;
    document.getElementById('dor_total_percent').innerText = totalPercent;
}

function printDepartmentOccupancyReport() {
    if (dorReportDataCache.length === 0) {
        alert("No occupancy records to print.");
        return;
    }
    const from_date = document.getElementById('dor_from_date').value;
    const to_date = document.getElementById('dor_to_date').value;
    
    let totalAvail = 0;
    let totalMale = 0;
    let totalFemale = 0;
    
    let rowsHtml = '';
    dorReportDataCache.forEach((r) => {
        totalAvail += r.available_beds;
        totalMale += r.male_occupied;
        totalFemale += r.female_occupied;
        rowsHtml += `
            <tr>
                <td class="center">${r.s_no}</td>
                <td>${r.service}</td>
                <td class="center">${r.available_beds}</td>
                <td class="center">${r.male_occupied}</td>
                <td class="center">${r.female_occupied}</td>
                <td class="center">${r.occupied_beds}</td>
                <td class="center">${r.occupancy}</td>
            </tr>
        `;
    });
    
    const totalOccupied = totalMale + totalFemale;
    let totalPercent = 0;
    if (totalAvail > 0) {
        totalPercent = Math.round((totalOccupied / totalAvail) * 100);
    }
    
    let html = `
        <html>
        <head>
            <title>Department Occupancy Rate</title>
            <style>
                @page { size: portrait; margin: 10mm; }
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 11px; margin: 0; }
                h2 { text-align: center; margin-bottom: 5px; font-size: 16px; }
                h3 { text-align: center; margin-top: 0; margin-bottom: 15px; font-size: 14px; }
                .meta { display: flex; justify-content: space-between; margin-bottom: 10px; font-weight: bold; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
                th, td { border: 1px solid #000; padding: 6px; text-align: left; vertical-align: middle; }
                th { background-color: #f0f0f0; }
                .center { text-align: center; }
                .grand-total { background-color: #e8f5e9; font-weight: bold; }
            </style>
        </head>
        <body>
            <h2>Hospital Name</h2>
            <h3>Department Occupancy Rate</h3>
            
            <div class="meta">
                <div>From Date: ${from_date} &nbsp;&nbsp;&nbsp; To Date: ${to_date}</div>
            </div>
            
            <table>
                <thead>
                    <tr>
                        <th class="center" style="width: 50px;">S.No.</th>
                        <th>Service</th>
                        <th class="center">Available beds</th>
                        <th class="center">Male Occupied</th>
                        <th class="center">Female Occupied</th>
                        <th class="center">Occupied beds</th>
                        <th class="center">Bed Occupancy (%)</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
                <tfoot>
                    <tr class="grand-total">
                        <td colspan="2" style="text-align: right; padding-right: 15px;">GRAND TOTAL</td>
                        <td class="center">${totalAvail}</td>
                        <td class="center">${totalMale}</td>
                        <td class="center">${totalFemale}</td>
                        <td class="center">${totalOccupied}</td>
                        <td class="center">${totalPercent}</td>
                    </tr>
                </tfoot>
            </table>
            
            <script>
                window.onload = function() { window.print(); window.close(); }
            </script>
        </body>
        </html>
    `;
    
    const printWin = window.open('', '_blank');
    printWin.document.write(html);
    printWin.document.close();
}

// Ward Occupancy Report Logic
let worReportDataCache = [];

function openWardOccupancyReport() {
    openWindow('wardOccupancyReportWindow');
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('wor_from_date').value = today;
    document.getElementById('wor_to_date').value = today;
    
    // Clear grid
    document.getElementById('wor_table').getElementsByTagName('tbody')[0].innerHTML = '';
    
    // Clear totals
    document.getElementById('wor_total_available').innerText = '0';
    document.getElementById('wor_total_occupied').innerText = '0';
    document.getElementById('wor_total_percent').innerText = '0';
}

async function fetchWardOccupancyReport() {
    // Only using to_date for snapshot calculation as per requirements
    const to_date = document.getElementById('wor_to_date').value;
    
    if (!to_date) {
        alert("Please select a To Date.");
        return;
    }

    try {
        let url = `/api/ipd/reports/ward-occupancy-rate?to_date=${encodeURIComponent(to_date)}`;

        const res = await fetch(url);
        const result = await res.json();

        if (result.success) {
            worReportDataCache = result.data || [];
            renderWardOccupancyReport(worReportDataCache);
        } else {
            console.error(result.error);
            alert("Failed to fetch occupancy records.");
        }
    } catch (e) {
        console.error("Error fetching ward occupancy report", e);
    }
}

function renderWardOccupancyReport(data) {
    const tbody = document.getElementById('wor_table').getElementsByTagName('tbody')[0];
    tbody.innerHTML = '';
    
    let totalAvail = 0;
    let totalOccupied = 0;
    
    if (data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 20px;">No ward/bed data available.</td></tr>`;
    } else {
        data.forEach((r) => {
            totalAvail += r.available_beds;
            totalOccupied += r.occupied_beds;
            
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="text-align:center;">${r.s_no}</td>
                <td>${r.department}</td>
                <td>${r.ward}</td>
                <td style="text-align:center;">${r.available_beds}</td>
                <td style="text-align:center;">${r.occupied_beds}</td>
                <td style="text-align:center;">${r.occupancy}</td>
            `;
            tbody.appendChild(tr);
        });
    }

    let totalPercent = 0;
    if (totalAvail > 0) {
        totalPercent = Math.round((totalOccupied / totalAvail) * 100);
    }
    
    document.getElementById('wor_total_available').innerText = totalAvail;
    document.getElementById('wor_total_occupied').innerText = totalOccupied;
    document.getElementById('wor_total_percent').innerText = totalPercent;
}

function printWardOccupancyReport() {
    if (worReportDataCache.length === 0) {
        alert("No occupancy records to print.");
        return;
    }
    const from_date = document.getElementById('wor_from_date').value;
    const to_date = document.getElementById('wor_to_date').value;
    
    let totalAvail = 0;
    let totalOccupied = 0;
    
    let rowsHtml = '';
    worReportDataCache.forEach((r) => {
        totalAvail += r.available_beds;
        totalOccupied += r.occupied_beds;
        rowsHtml += `
            <tr>
                <td class="center">${r.s_no}</td>
                <td>${r.department}</td>
                <td>${r.ward}</td>
                <td class="center">${r.available_beds}</td>
                <td class="center">${r.occupied_beds}</td>
                <td class="center">${r.occupancy}</td>
            </tr>
        `;
    });
    
    let totalPercent = 0;
    if (totalAvail > 0) {
        totalPercent = Math.round((totalOccupied / totalAvail) * 100);
    }
    
    let html = `
        <html>
        <head>
            <title>Ward/Bed Occupancy Rate</title>
            <style>
                @page { size: landscape; margin: 10mm; }
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 11px; margin: 0; }
                h2 { text-align: center; margin-bottom: 5px; font-size: 16px; }
                h3 { text-align: center; margin-top: 0; margin-bottom: 15px; font-size: 14px; }
                .meta { display: flex; justify-content: space-between; margin-bottom: 10px; font-weight: bold; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
                th, td { border: 1px solid #000; padding: 6px; text-align: left; vertical-align: middle; }
                th { background-color: #f0f0f0; }
                .center { text-align: center; }
                .grand-total { background-color: #e8f5e9; font-weight: bold; }
            </style>
        </head>
        <body>
            <h2>Hospital Name</h2>
            <h3>Ward/Bed Occupancy Rate</h3>
            
            <div class="meta">
                <div>From Date: ${from_date} &nbsp;&nbsp;&nbsp; To Date: ${to_date}</div>
            </div>
            
            <table>
                <thead>
                    <tr>
                        <th class="center" style="width: 50px;">S.No.</th>
                        <th>Department</th>
                        <th>Ward</th>
                        <th class="center">Available beds</th>
                        <th class="center">Occupied beds</th>
                        <th class="center">Bed Occupancy (%)</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
                <tfoot>
                    <tr class="grand-total">
                        <td colspan="3" style="text-align: right; padding-right: 15px;">GRAND TOTAL</td>
                        <td class="center">${totalAvail}</td>
                        <td class="center">${totalOccupied}</td>
                        <td class="center">${totalPercent}</td>
                    </tr>
                </tfoot>
            </table>
            
            <script>
                window.onload = function() { window.print(); window.close(); }
            </script>
        </body>
        </html>
    `;
    
    const printWin = window.open('', '_blank');
    printWin.document.write(html);
    printWin.document.close();
}

// Patient Avg Rate Report Logic
let parReportDataCache = [];
let parSelectedDays = 1;

function openPatientAvgRateReport() {
    openWindow('patientAvgRateReportWindow');
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('par_from_date').value = today;
    document.getElementById('par_to_date').value = today;
    
    // Clear grid
    document.getElementById('par_table').getElementsByTagName('tbody')[0].innerHTML = '';
    
    // Clear totals
    document.getElementById('par_total_adm').innerText = '0';
    document.getElementById('par_avg_adm').innerText = '0';
    document.getElementById('par_total_dis').innerText = '0';
    document.getElementById('par_avg_dis').innerText = '0';
}

async function fetchPatientAvgRateReport() {
    const from_date = document.getElementById('par_from_date').value;
    const to_date = document.getElementById('par_to_date').value;
    
    if (!from_date || !to_date) {
        alert("Please select both From Date and To Date.");
        return;
    }
    
    if (from_date > to_date) {
        alert("From Date cannot be greater than To Date.");
        return;
    }
    
    const d1 = new Date(from_date);
    const d2 = new Date(to_date);
    const diffTime = Math.abs(d2 - d1);
    parSelectedDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1; // Inclusive

    try {
        let url = `/api/ipd/reports/patient-avg-rate?from_date=${encodeURIComponent(from_date)}&to_date=${encodeURIComponent(to_date)}`;

        const res = await fetch(url);
        const result = await res.json();

        if (result.success) {
            parReportDataCache = result.data || [];
            renderPatientAvgRateReport(parReportDataCache);
        } else {
            console.error(result.error);
            alert("Failed to fetch avg rate records.");
        }
    } catch (e) {
        console.error("Error fetching patient avg rate report", e);
    }
}

function renderPatientAvgRateReport(data) {
    const tbody = document.getElementById('par_table').getElementsByTagName('tbody')[0];
    tbody.innerHTML = '';
    
    let totalAdm = 0;
    let totalDis = 0;
    
    if (data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 20px;">No records found.</td></tr>`;
    } else {
        data.forEach((r) => {
            totalAdm += r.admission;
            totalDis += r.discharge;
            
            const avgAdm = (r.admission / parSelectedDays).toFixed(2).replace(/\.00$/, '');
            const avgDis = (r.discharge / parSelectedDays).toFixed(2).replace(/\.00$/, '');
            
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="text-align:center;">${r.s_no}</td>
                <td>${r.department}</td>
                <td style="text-align:center;">${r.admission}</td>
                <td style="text-align:center;">${avgAdm}</td>
                <td style="text-align:center;">${r.discharge}</td>
                <td style="text-align:center;">${avgDis}</td>
            `;
            tbody.appendChild(tr);
        });
    }

    const totalAvgAdm = (totalAdm / parSelectedDays).toFixed(2).replace(/\.00$/, '');
    const totalAvgDis = (totalDis / parSelectedDays).toFixed(2).replace(/\.00$/, '');
    
    document.getElementById('par_total_adm').innerText = totalAdm;
    document.getElementById('par_avg_adm').innerText = totalAvgAdm;
    document.getElementById('par_total_dis').innerText = totalDis;
    document.getElementById('par_avg_dis').innerText = totalAvgDis;
}

function printPatientAvgRateReport() {
    if (parReportDataCache.length === 0) {
        alert("No records to print.");
        return;
    }
    const from_date = document.getElementById('par_from_date').value;
    const to_date = document.getElementById('par_to_date').value;
    
    let totalAdm = 0;
    let totalDis = 0;
    
    let rowsHtml = '';
    parReportDataCache.forEach((r) => {
        totalAdm += r.admission;
        totalDis += r.discharge;
        
        const avgAdm = (r.admission / parSelectedDays).toFixed(2).replace(/\.00$/, '');
        const avgDis = (r.discharge / parSelectedDays).toFixed(2).replace(/\.00$/, '');
            
        rowsHtml += `
            <tr>
                <td class="center">${r.s_no}</td>
                <td>${r.department}</td>
                <td class="center">${r.admission}</td>
                <td class="center">${avgAdm}</td>
                <td class="center">${r.discharge}</td>
                <td class="center">${avgDis}</td>
            </tr>
        `;
    });
    
    const totalAvgAdm = (totalAdm / parSelectedDays).toFixed(2).replace(/\.00$/, '');
    const totalAvgDis = (totalDis / parSelectedDays).toFixed(2).replace(/\.00$/, '');
    
    let html = `
        <html>
        <head>
            <title>Patient Avg. Rate</title>
            <style>
                @page { size: landscape; margin: 10mm; }
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 11px; margin: 0; }
                h2 { text-align: center; margin-bottom: 5px; font-size: 16px; }
                h3 { text-align: center; margin-top: 0; margin-bottom: 15px; font-size: 14px; }
                .meta { display: flex; justify-content: space-between; margin-bottom: 10px; font-weight: bold; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
                th, td { border: 1px solid #000; padding: 6px; text-align: left; vertical-align: middle; }
                th { background-color: #f0f0f0; }
                .center { text-align: center; }
                .grand-total { background-color: #e8f5e9; font-weight: bold; }
            </style>
        </head>
        <body>
            <h2>Hospital Name</h2>
            <h3>Patient Avg. Rate</h3>
            
            <div class="meta">
                <div>From Date: ${from_date} &nbsp;&nbsp;&nbsp; To Date: ${to_date}</div>
            </div>
            
            <table>
                <thead>
                    <tr>
                        <th class="center" style="width: 50px;">S.No.</th>
                        <th>Department</th>
                        <th class="center">Admission</th>
                        <th class="center">Avg/Day(Admission)</th>
                        <th class="center">Discharge</th>
                        <th class="center">Avg/Day(Discharge)</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
                <tfoot>
                    <tr class="grand-total">
                        <td colspan="2" style="text-align: right; padding-right: 15px;">GRAND TOTAL</td>
                        <td class="center">${totalAdm}</td>
                        <td class="center">${totalAvgAdm}</td>
                        <td class="center">${totalDis}</td>
                        <td class="center">${totalAvgDis}</td>
                    </tr>
                </tfoot>
            </table>
            
            <script>
                window.onload = function() { window.print(); window.close(); }
            </script>
        </body>
        </html>
    `;
    
    const printWin = window.open('', '_blank');
    printWin.document.write(html);
    printWin.document.close();
}

// Patient Avg Rate - Ward Report Logic
let parwReportDataCache = [];
let parwSelectedDays = 1;

function openPatientAvgRateWardReport() {
    openWindow('patientAvgRateWardReportWindow');
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('parw_from_date').value = today;
    document.getElementById('parw_to_date').value = today;
    
    // Clear grid
    document.getElementById('parw_table').getElementsByTagName('tbody')[0].innerHTML = '';
    
    // Clear totals
    document.getElementById('parw_total_adm').innerText = '0';
    document.getElementById('parw_avg_adm').innerText = '0';
    document.getElementById('parw_total_dis').innerText = '0';
    document.getElementById('parw_avg_dis').innerText = '0';
}

async function fetchPatientAvgRateWardReport() {
    const from_date = document.getElementById('parw_from_date').value;
    const to_date = document.getElementById('parw_to_date').value;
    
    if (!from_date || !to_date) {
        alert("Please select both From Date and To Date.");
        return;
    }
    
    if (from_date > to_date) {
        alert("From Date cannot be greater than To Date.");
        return;
    }
    
    const d1 = new Date(from_date);
    const d2 = new Date(to_date);
    const diffTime = Math.abs(d2 - d1);
    parwSelectedDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1; // Inclusive

    try {
        let url = `/api/ipd/reports/patient-avg-rate-ward?from_date=${encodeURIComponent(from_date)}&to_date=${encodeURIComponent(to_date)}`;

        const res = await fetch(url);
        const result = await res.json();

        if (result.success) {
            parwReportDataCache = result.data || [];
            renderPatientAvgRateWardReport(parwReportDataCache);
        } else {
            console.error(result.error);
            alert("Failed to fetch avg rate ward records.");
        }
    } catch (e) {
        console.error("Error fetching patient avg rate ward report", e);
    }
}

function renderPatientAvgRateWardReport(data) {
    const tbody = document.getElementById('parw_table').getElementsByTagName('tbody')[0];
    tbody.innerHTML = '';
    
    let totalAdm = 0;
    let totalDis = 0;
    
    if (data.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding: 20px;">No records found.</td></tr>`;
    } else {
        data.forEach((r) => {
            totalAdm += r.admission;
            totalDis += r.discharge;
            
            const avgAdm = (r.admission / parwSelectedDays).toFixed(2).replace(/\.00$/, '');
            const avgDis = (r.discharge / parwSelectedDays).toFixed(2).replace(/\.00$/, '');
            
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="text-align:center;">${r.s_no}</td>
                <td>${r.department}</td>
                <td>${r.ward}</td>
                <td style="text-align:center;">${r.admission}</td>
                <td style="text-align:center;">${avgAdm}</td>
                <td style="text-align:center;">${r.discharge}</td>
                <td style="text-align:center;">${avgDis}</td>
            `;
            tbody.appendChild(tr);
        });
    }

    const totalAvgAdm = (totalAdm / parwSelectedDays).toFixed(2).replace(/\.00$/, '');
    const totalAvgDis = (totalDis / parwSelectedDays).toFixed(2).replace(/\.00$/, '');
    
    document.getElementById('parw_total_adm').innerText = totalAdm;
    document.getElementById('parw_avg_adm').innerText = totalAvgAdm;
    document.getElementById('parw_total_dis').innerText = totalDis;
    document.getElementById('parw_avg_dis').innerText = totalAvgDis;
}

function printPatientAvgRateWardReport() {
    if (parwReportDataCache.length === 0) {
        alert("No records to print.");
        return;
    }
    const from_date = document.getElementById('parw_from_date').value;
    const to_date = document.getElementById('parw_to_date').value;
    
    let totalAdm = 0;
    let totalDis = 0;
    
    let rowsHtml = '';
    parwReportDataCache.forEach((r) => {
        totalAdm += r.admission;
        totalDis += r.discharge;
        
        const avgAdm = (r.admission / parwSelectedDays).toFixed(2).replace(/\.00$/, '');
        const avgDis = (r.discharge / parwSelectedDays).toFixed(2).replace(/\.00$/, '');
            
        rowsHtml += `
            <tr>
                <td class="center">${r.s_no}</td>
                <td>${r.department}</td>
                <td>${r.ward}</td>
                <td class="center">${r.admission}</td>
                <td class="center">${avgAdm}</td>
                <td class="center">${r.discharge}</td>
                <td class="center">${avgDis}</td>
            </tr>
        `;
    });
    
    const totalAvgAdm = (totalAdm / parwSelectedDays).toFixed(2).replace(/\.00$/, '');
    const totalAvgDis = (totalDis / parwSelectedDays).toFixed(2).replace(/\.00$/, '');
    
    let html = `
        <html>
        <head>
            <title>Patient Avg Rate-Ward</title>
            <style>
                @page { size: landscape; margin: 10mm; }
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 11px; margin: 0; }
                h2 { text-align: center; margin-bottom: 5px; font-size: 16px; }
                h3 { text-align: center; margin-top: 0; margin-bottom: 15px; font-size: 14px; }
                .meta { display: flex; justify-content: space-between; margin-bottom: 10px; font-weight: bold; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
                th, td { border: 1px solid #000; padding: 6px; text-align: left; vertical-align: middle; }
                th { background-color: #f0f0f0; }
                .center { text-align: center; }
                .grand-total { background-color: #e8f5e9; font-weight: bold; }
            </style>
        </head>
        <body>
            <h2>Hospital Name</h2>
            <h3>Patient Avg Rate-Ward</h3>
            
            <div class="meta">
                <div>From Date: ${from_date} &nbsp;&nbsp;&nbsp; To Date: ${to_date}</div>
            </div>
            
            <table>
                <thead>
                    <tr>
                        <th class="center" style="width: 50px;">S.No.</th>
                        <th>Department</th>
                        <th>Wards</th>
                        <th class="center">Admission</th>
                        <th class="center">Avg/Day(Admission)</th>
                        <th class="center">Discharge</th>
                        <th class="center">Avg/Day(Discharge)</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
                <tfoot>
                    <tr class="grand-total">
                        <td colspan="3" style="text-align: right; padding-right: 15px;">GRAND TOTAL</td>
                        <td class="center">${totalAdm}</td>
                        <td class="center">${totalAvgAdm}</td>
                        <td class="center">${totalDis}</td>
                        <td class="center">${totalAvgDis}</td>
                    </tr>
                </tfoot>
            </table>
            
            <script>
                window.onload = function() { window.print(); window.close(); }
            </script>
        </body>
        </html>
    `;
    
    const printWin = window.open('', '_blank');
    printWin.document.write(html);
    printWin.document.close();
}

// Patient Death Report Logic
let deathReportDataCache = [];

function openPatientDeathReport() {
    openWindow('patientDeathReportWindow');
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('pdth_from_date').value = today;
    document.getElementById('pdth_to_date').value = today;
    document.getElementById('pdth_sort_by').value = 'date';
    
    // Clear grid
    document.getElementById('pdth_table').getElementsByTagName('tbody')[0].innerHTML = '';
    
    // Clear totals
    document.getElementById('pdth_total_count').innerText = '0';
}

async function fetchPatientDeathReport() {
    const from_date = document.getElementById('pdth_from_date').value;
    const to_date = document.getElementById('pdth_to_date').value;
    
    if (!from_date || !to_date) {
        alert("Please select both From Date and To Date.");
        return;
    }
    
    if (from_date > to_date) {
        alert("From Date cannot be greater than To Date.");
        return;
    }

    try {
        let url = `/api/ipd/reports/patient-death?from_date=${encodeURIComponent(from_date)}&to_date=${encodeURIComponent(to_date)}`;

        const res = await fetch(url);
        const result = await res.json();

        if (result.success) {
            deathReportDataCache = result.data || [];
            renderPatientDeathReport();
        } else {
            console.error(result.error);
            alert("Failed to fetch patient death records.");
        }
    } catch (e) {
        console.error("Error fetching patient death report", e);
    }
}

function renderPatientDeathReport() {
    const sortBy = document.getElementById('pdth_sort_by').value;
    let dataToRender = [...deathReportDataCache];
    
    if (sortBy === 'dept') {
        dataToRender.sort((a, b) => {
            const deptComp = a.department_name.localeCompare(b.department_name);
            if (deptComp !== 0) return deptComp;
            
            // secondary sort by S.No (which correlates to death date descending)
            return a.s_no - b.s_no; 
        });
    } else {
        // default sort by date descending (already comes sorted from backend S.No)
        dataToRender.sort((a, b) => a.s_no - b.s_no);
    }

    const tbody = document.getElementById('pdth_table').getElementsByTagName('tbody')[0];
    tbody.innerHTML = '';
    
    if (dataToRender.length === 0) {
        tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; padding: 20px;">No death records found for the selected date range.</td></tr>`;
    } else {
        dataToRender.forEach((r, idx) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="text-align:center;">${idx + 1}</td>
                <td>${r.uhid}</td>
                <td>${r.ipd_number}</td>
                <td>${r.patient_name}</td>
                <td style="text-align:center;">${r.age_sex}</td>
                <td>${r.guardian}</td>
                <td>${r.address}</td>
                <td style="text-align:center;">${r.admit_date}</td>
                <td style="text-align:center;">${r.death_date}</td>
                <td>${r.ward}</td>
                <td>${r.unit}</td>
                <td>${r.doctor_name}</td>
                <td>${r.diagnosis}</td>
            `;
            tbody.appendChild(tr);
        });
    }
    
    document.getElementById('pdth_total_count').innerText = dataToRender.length;
}

function printPatientDeathReport() {
    if (deathReportDataCache.length === 0) {
        alert("No records to print.");
        return;
    }
    const from_date = document.getElementById('pdth_from_date').value;
    const to_date = document.getElementById('pdth_to_date').value;
    
    const sortBy = document.getElementById('pdth_sort_by').value;
    let dataToRender = [...deathReportDataCache];
    
    if (sortBy === 'dept') {
        dataToRender.sort((a, b) => {
            const deptComp = a.department_name.localeCompare(b.department_name);
            if (deptComp !== 0) return deptComp;
            return a.s_no - b.s_no; 
        });
    } else {
        dataToRender.sort((a, b) => a.s_no - b.s_no);
    }
    
    let rowsHtml = '';
    dataToRender.forEach((r, idx) => {
        rowsHtml += `
            <tr>
                <td class="center">${idx + 1}</td>
                <td>${r.uhid}</td>
                <td>${r.ipd_number}</td>
                <td>${r.patient_name}</td>
                <td class="center">${r.age_sex}</td>
                <td>${r.guardian}</td>
                <td>${r.address}</td>
                <td class="center">${r.admit_date}</td>
                <td class="center">${r.death_date}</td>
                <td>${r.ward}</td>
                <td>${r.unit}</td>
                <td>${r.doctor_name}</td>
                <td>${r.diagnosis}</td>
            </tr>
        `;
    });
    
    let html = `
        <html>
        <head>
            <title>Patient Death Report</title>
            <style>
                @page { size: landscape; margin: 10mm; }
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 10px; margin: 0; }
                h2 { text-align: center; margin-bottom: 5px; font-size: 16px; }
                h3 { text-align: center; margin-top: 0; margin-bottom: 15px; font-size: 14px; }
                .meta { display: flex; justify-content: space-between; margin-bottom: 10px; font-weight: bold; font-size: 12px; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 20px; table-layout: auto; }
                th, td { border: 1px solid #000; padding: 4px; text-align: left; vertical-align: middle; word-wrap: break-word; }
                th { background-color: #f0f0f0; }
                .center { text-align: center; }
            </style>
        </head>
        <body>
            <h2>Hospital Name</h2>
            <h3>Patient Death Report</h3>
            
            <div class="meta">
                <div>From Date: ${from_date} &nbsp;&nbsp;&nbsp; To Date: ${to_date}</div>
                <div>Total Deaths: ${dataToRender.length}</div>
            </div>
            
            <table>
                <thead>
                    <tr>
                        <th class="center" style="width: 30px;">S.No.</th>
                        <th>UHID/C.R.No</th>
                        <th>I.P. No</th>
                        <th>Pt.Name</th>
                        <th class="center">Age/Sex</th>
                        <th>Guardian</th>
                        <th>Address</th>
                        <th class="center">Admit date/time</th>
                        <th class="center">Death date/time</th>
                        <th>Ward</th>
                        <th>Unit</th>
                        <th>Dr. Name</th>
                        <th>Diagnose</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
            </table>
            
            <script>
                window.onload = function() { window.print(); window.close(); }
            </script>
        </body>
        </html>
    `;
    
    const printWin = window.open('', '_blank');
    printWin.document.write(html);
    printWin.document.close();
}

document.addEventListener('DOMContentLoaded', () => {
    makeDraggable('regModal', 'regHeader');
    IPD_REPORT_WINDOW_IDS.forEach(id => {
        setupMovableResizableReportWindow(id);
    });
});

// ==========================================
// NEW IPD REPORT FUNCTIONS
// ==========================================

function openTimeWiseAdmissionReport() {
    openWindow('timeWiseAdmissionReportWindow');
    document.getElementById('twa_from_date').value = new Date().toISOString().split('T')[0];
    document.getElementById('twa_to_date').value = new Date().toISOString().split('T')[0];
    loadDepartments('twa_department');
    fetchTimeWiseAdmissions();
}

async function fetchTimeWiseAdmissions() {
    const from = document.getElementById('twa_from_date').value;
    const to = document.getElementById('twa_to_date').value;
    const dept = document.getElementById('twa_department').value;
    
    try {
        const res = await fetch(`/api/ipd/reports/time-wise-admission?from_date=${from}&to_date=${to}&department_id=${dept}`);
        const result = await res.json();
        
        const tbody = document.querySelector('#twa_table tbody');
        tbody.innerHTML = '';
        
        if(result.success && result.data.length > 0) {
            document.getElementById('twa_total_count').textContent = result.data.length;
            result.data.forEach((r, i) => {
                const tr = document.createElement('tr');
                const d = new Date(r.admission_date);
                tr.innerHTML = `
                    <td>${i+1}</td>
                    <td>${formatGlobalDate(d)}</td>
                    <td>${d.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</td>
                    <td>${r.uhid || ''}</td>
                    <td>${r.ipd_number || ''}</td>
                    <td>${r.patient_name || ''}</td>
                    <td>${r.age || ''}/${r.gender || ''}</td>
                    <td>${r.guardian_name || ''}</td>
                    <td>${r.department_name || ''}</td>
                    <td>${r.consultant_name || ''}</td>
                    <td>${r.ward || ''}</td>
                    <td>${r.bed_number || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            document.getElementById('twa_total_count').textContent = '0';
            tbody.innerHTML = '<tr><td colspan="12" style="text-align:center;">No records found</td></tr>';
        }
    } catch (e) {
        console.error(e);
    }
}

function openPatientMonthRateReport() {
    openWindow('patientMonthRateWindow');
    document.getElementById('pmr_year').value = new Date().getFullYear();
    loadDepartments('pmr_department');
    fetchPatientMonthRate();
}

async function fetchPatientMonthRate() {
    const year = document.getElementById('pmr_year').value;
    const dept = document.getElementById('pmr_department').value;
    
    try {
        const res = await fetch(`/api/ipd/reports/patient-month-rate?year=${year}&department_id=${dept}`);
        const result = await res.json();
        
        const tbody = document.querySelector('#pmr_table tbody');
        tbody.innerHTML = '';
        
        if(result.success && result.data.length > 0) {
            result.data.forEach((r, i) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${i+1}</td>
                    <td>${r.month || ''}</td>
                    <td>${r.department_name || ''}</td>
                    <td style="text-align:right;">${r.admissions || 0}</td>
                    <td style="text-align:right;">${r.discharges || 0}</td>
                    <td style="text-align:right;">${r.deaths || 0}</td>
                    <td style="text-align:right;">${r.total_days || 0}</td>
                    <td style="text-align:right;">${r.avg_daily || 0}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;">No records found</td></tr>';
        }
    } catch (e) {
        console.error(e);
    }
}

function openDepartmentCensusReport() {
    openWindow('departmentCensusReportWindow');
    document.getElementById('dcr_from_date').value = new Date().toISOString().split('T')[0];
    document.getElementById('dcr_to_date').value = new Date().toISOString().split('T')[0];
    fetchDepartmentCensus();
}

async function fetchDepartmentCensus() {
    const from = document.getElementById('dcr_from_date').value;
    const to = document.getElementById('dcr_to_date').value;
    
    try {
        const res = await fetch(`/api/ipd/reports/department-census?from_date=${from}&to_date=${to}`);
        const result = await res.json();
        
        const tbody = document.querySelector('#dcr_table tbody');
        tbody.innerHTML = '';
        
        if(result.success && result.data.length > 0) {
            result.data.forEach((r, i) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${i+1}</td>
                    <td>${r.department_name || ''}</td>
                    <td style="text-align:right;">${r.opening || 0}</td>
                    <td style="text-align:right;">${r.admission || 0}</td>
                    <td style="text-align:right;">${r.transfer_in || 0}</td>
                    <td style="text-align:right;">${r.transfer_out || 0}</td>
                    <td style="text-align:right;">${r.discharge || 0}</td>
                    <td style="text-align:right;">${r.death || 0}</td>
                    <td style="text-align:right; font-weight:bold;">${r.closing || 0}</td>
                    <td style="text-align:right;">${r.total || 0}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;">No records found</td></tr>';
        }
    } catch (e) {
        console.error(e);
    }
}

function openIcdReport() {
    openWindow('icdReportWindow');
    document.getElementById('icdr_from_date').value = new Date().toISOString().split('T')[0];
    document.getElementById('icdr_to_date').value = new Date().toISOString().split('T')[0];
    loadDepartments('icdr_department');
    fetchIcdReport();
}

async function fetchIcdReport() {
    const from = document.getElementById('icdr_from_date').value;
    const to = document.getElementById('icdr_to_date').value;
    const dept = document.getElementById('icdr_department').value;
    const code = document.getElementById('icdr_code').value;
    
    try {
        const res = await fetch(`/api/ipd/reports/icd-report?from_date=${from}&to_date=${to}&department_id=${dept}&icd_code=${encodeURIComponent(code)}`);
        const result = await res.json();
        
        const tbody = document.querySelector('#icdr_table tbody');
        tbody.innerHTML = '';
        
        if(result.success && result.data.length > 0) {
            document.getElementById('icdr_total_count').textContent = result.data.length;
            result.data.forEach((r, i) => {
                const tr = document.createElement('tr');
                const ad = r.admission_date ? formatGlobalDate(r.admission_date) : '';
                const dd = r.discharge_date ? formatGlobalDate(r.discharge_date) : '';
                tr.innerHTML = `
                    <td>${i+1}</td>
                    <td>${r.uhid || ''}</td>
                    <td>${r.ipd_number || ''}</td>
                    <td>${r.patient_name || ''}</td>
                    <td>${ad}</td>
                    <td>${dd}</td>
                    <td>${r.department_name || ''}</td>
                    <td>${r.final_diagnosis || ''}</td>
                    <td>${r.icd_code || ''}</td>
                    <td>${r.consultant_name || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            document.getElementById('icdr_total_count').textContent = '0';
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;">No records found</td></tr>';
        }
    } catch (e) {
        console.error(e);
    }
}

function openIcdCensusReport() {
    openWindow('icdCensusReportWindow');
    document.getElementById('icdc_from_date').value = new Date().toISOString().split('T')[0];
    document.getElementById('icdc_to_date').value = new Date().toISOString().split('T')[0];
    loadDepartments('icdc_department');
    fetchIcdCensusReport();
}

async function fetchIcdCensusReport() {
    const from = document.getElementById('icdc_from_date').value;
    const to = document.getElementById('icdc_to_date').value;
    const dept = document.getElementById('icdc_department').value;
    const code = document.getElementById('icdc_code').value;
    
    try {
        const res = await fetch(`/api/ipd/reports/icd-census?from_date=${from}&to_date=${to}&department_id=${dept}&icd_code=${encodeURIComponent(code)}`);
        const result = await res.json();
        
        const tbody = document.querySelector('#icdc_table tbody');
        tbody.innerHTML = '';
        
        if(result.success && result.data.length > 0) {
            result.data.forEach((r, i) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${i+1}</td>
                    <td>${r.icd_code || ''}</td>
                    <td>${r.final_diagnosis || ''}</td>
                    <td>${r.department_name || ''}</td>
                    <td style="text-align:right;">${r.male || 0}</td>
                    <td style="text-align:right;">${r.female || 0}</td>
                    <td style="text-align:right; font-weight:bold;">${r.total || 0}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;">No records found</td></tr>';
        }
    } catch (e) {
        console.error(e);
    }
}

function openDiagnosisWiseReport() {
    openWindow('diagnosisWiseReportWindow');
    document.getElementById('dwr_from_date').value = new Date().toISOString().split('T')[0];
    document.getElementById('dwr_to_date').value = new Date().toISOString().split('T')[0];
    loadDepartments('dwr_department');
    fetchDiagnosisWiseReport();
}

async function fetchDiagnosisWiseReport() {
    const from = document.getElementById('dwr_from_date').value;
    const to = document.getElementById('dwr_to_date').value;
    const dept = document.getElementById('dwr_department').value;
    const diag = document.getElementById('dwr_diagnosis').value;
    
    try {
        const res = await fetch(`/api/ipd/reports/diagnosis-wise?from_date=${from}&to_date=${to}&department_id=${dept}&diagnosis=${encodeURIComponent(diag)}`);
        const result = await res.json();
        
        const tbody = document.querySelector('#dwr_table tbody');
        tbody.innerHTML = '';
        
        if(result.success && result.data.length > 0) {
            document.getElementById('dwr_total_count').textContent = result.data.length;
            result.data.forEach((r, i) => {
                const tr = document.createElement('tr');
                const ad = r.admission_date ? formatGlobalDate(r.admission_date) : '';
                const dd = r.discharge_date ? formatGlobalDate(r.discharge_date) : '';
                tr.innerHTML = `
                    <td>${i+1}</td>
                    <td>${r.uhid || ''}</td>
                    <td>${r.ipd_number || ''}</td>
                    <td>${r.patient_name || ''}</td>
                    <td>${r.age || ''}/${r.gender || ''}</td>
                    <td>${ad}</td>
                    <td>${dd}</td>
                    <td>${r.department_name || ''}</td>
                    <td>${r.final_diagnosis || ''}</td>
                    <td>${r.icd_code || ''}</td>
                    <td>${r.consultant_name || ''}</td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            document.getElementById('dwr_total_count').textContent = '0';
            tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;">No records found</td></tr>';
        }
    } catch (e) {
        console.error(e);
    }
}

// Ensure printReport exists for printing capability
function printReport(elementId) {
    const prtContent = document.getElementById(elementId);
    if (!prtContent) return;
    
    const WinPrint = window.open('', '', 'left=0,top=0,width=800,height=900,toolbar=0,scrollbars=0,status=0');
    WinPrint.document.write(`
        <html>
        <head>
            <title>Report Print</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 12px; }
                table { width: 100%; border-collapse: collapse; margin-top: 20px; }
                th, td { border: 1px solid #000; padding: 5px; text-align: left; }
                th { background-color: #f2f2f2; }
                @media print {
                    @page { size: landscape; margin: 10mm; }
                }
            </style>
        </head>
        <body>
            <h2 style="text-align:center;">HIMS REPORT</h2>
            ${prtContent.innerHTML}
        </body>
        </html>
    `);
    WinPrint.document.close();
    WinPrint.focus();
    WinPrint.print();
    // WinPrint.close(); // optional
}
const urlParams = new URLSearchParams(window.location.search);
const openReport = urlParams.get('open');
if (openReport) {
    setTimeout(() => {
        switch(openReport) {
            case 'dateWiseAdmission': openDateWiseAdmissionReport(); break;
            case 'departmentWiseAdmission': openDepartmentWiseAdmissionReport(); break;
            case 'timeWiseAdmission': openTimeWiseAdmissionReport(); break;
            case 'maleFemaleAdmission': openMaleFemaleAdmissionReport(); break;
            case 'patientAdmit': openPatientAdmitReport(); break;
            case 'patientDischarge': openPatientDischargeReport(); break;
            case 'departmentCensus': openDepartmentCensusReport(); break;
            case 'departmentOccupancy': openDepartmentOccupancyReport(); break;
            case 'wardOccupancy': openWardOccupancyReport(); break;
            case 'patientAvgRate': openPatientAvgRateReport(); break;
            case 'patientMonthRate': openPatientMonthRateReport(); break;
            case 'patientDeath': openPatientDeathReport(); break;
            case 'icdReport': openIcdReport(); break;
            case 'icdCensus': openIcdCensusReport(); break;
            case 'diagnosisWise': openDiagnosisWiseReport(); break;
        }
    }, 500);
}

// ==========================================
// IPD BULK ENTRY AUTOMATION LOGIC
// ==========================================

let ipdBulkDepartmentsData = [];
let ipdAutomationRunning = false;
let ipdAutomationStopRequested = false;
let ipdJobState = { startTime: null, initialProcessed: 0 };

document.addEventListener('keydown', (e) => {
    if (e.shiftKey && e.key.toUpperCase() === 'A') {
        const activeTag = document.activeElement ? document.activeElement.tagName.toLowerCase() : '';
        if (activeTag !== 'input' && activeTag !== 'textarea' && activeTag !== 'select') {
            e.preventDefault();
            openIPDBulkEntryWindow();
        }
    }
});

function openIPDBulkEntryWindow() {
    document.querySelectorAll('.modal-overlay').forEach(el => el.style.display = 'none');
    const win = document.getElementById('ipdBulkEntryWindow');
    if (!win) return;
    win.style.display = 'block';

    fetch('/api/departments')
        .then(r => r.json())
        .then(res => {
            if (res.success) {
                ipdBulkDepartmentsData = res.data;
                populateIPDBulkSummaryTable(ipdBulkDepartmentsData);
            }
        }).catch(e => console.error("Error loading departments for IPD bulk entry", e));

    updateIpdNextRegistrationId();
    pollIpdBulkJobStatus(); // Refresh state immediately on open
}

let lastKnownNextIpdNo = '--';
async function updateIpdNextRegistrationId() {
    try {
        const res = await fetch('/api/ipd/next-id');
        const data = await res.json();
        if (data.success && data.ipd_number) {
            lastKnownNextIpdNo = data.ipd_number;
            const el = document.getElementById('ipdBulkCurrentPatientText');
            if (el) {
                el.innerText = `Next Registration ID: ${data.ipd_number}`;
            }
        }
    } catch (e) {}
}

function closeIPDBulkEntryWindow() {
    document.getElementById('ipdBulkEntryWindow').style.display = 'none';
}

function populateIPDBulkSummaryTable(departments) {
    const tbody = document.getElementById('ipdBulkSummaryBody');
    tbody.innerHTML = '';
    
    const seen = new Set();
    let uniqueDepts = (departments || []).filter(dept => {
        if (!dept || !dept.name) return false;
        
        let dName = dept.name.trim();
        const lowerName = dName.toLowerCase();
        
        if (lowerName === 'cardiology' || lowerName === 'neurology') {
            return false;
        }
        
        if (lowerName === 'emergency') {
            dName = 'Emergency Medicine';
            dept.name = 'Emergency Medicine';
        }
        
        if (seen.has(dName)) return false;
        seen.add(dName);
        return true;
    });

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

    tbody.innerHTML = uniqueDepts.map((dept) => {
        let unitOptions = getDepartmentUnitOptions(dept.name);
        
        const isObGyn = (dept.name || '').toLowerCase().includes('obstetric') || (dept.name || '').toLowerCase().includes('gynaecolog') || (dept.name || '').toLowerCase().includes('gynecolog') || String(dept.id) === '4';

        return `
            <tr data-dept-id="${dept.id}" data-dept-name="${dept.name}">
                <td style="padding: 2px 5px; border: 1px solid #ccc;">${dept.name}</td>
                <td style="padding: 2px 5px; text-align: center; border: 1px solid #ccc;">
                    <select class="ib-unit" style="width: 100%; box-sizing: border-box;">${unitOptions}</select>
                </td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="ib-new-m" min="0" value="0" ${isObGyn ? 'disabled style="width: 100%; text-align: center; box-sizing: border-box; background: #e5e7eb; cursor: not-allowed;" title="Obstetrics & Gynaecology is available only for Female patients."' : 'style="width: 100%; text-align: center; box-sizing: border-box;"'}></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="ib-new-f" min="0" value="0" style="width: 100%; text-align: center; box-sizing: border-box;"></td>
            </tr>
        `;
    }).join('');
}

function toggleIpdBulkTopSelectAll(checkbox) {
    document.querySelectorAll('.ib-select').forEach(cb => cb.checked = checkbox.checked);
}

function checkIpdBulkTopIndeterminate() {
    const all = document.querySelectorAll('.ib-select').length;
    const checked = document.querySelectorAll('.ib-select:checked').length;
    const selectAll = document.getElementById('ipdBulkTopSelectAll');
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

async function assignIpdBulkConfig(btn, type) {
    const row = btn.closest('tr');
    const deptId = row.dataset.deptId;
    const unit = row.querySelector('.iq-unit').value;
    
    try {
        const res = await fetch(`/api/ipd/bulk/config?department_id=${deptId}&unit=${unit}`);
        const data = await res.json();
        
        if (data.success) {
            if (type === 'diagnosis') {
                row.querySelector('.iq-diagnosis').value = data.diagnosis;
                btn.innerText = `Assigned (${data.diagnosis})`;
                btn.style.backgroundColor = '#d4edda';
            } else if (type === 'investigation') {
                row.querySelector('.iq-investigation').value = data.investigation;
                btn.innerText = `Selected (${data.investigation})`;
                btn.style.backgroundColor = '#d4edda';
            }
        } else {
            alert('No configuration found for this Department and Unit.');
        }
    } catch (e) {
        console.error(e);
        alert('Error fetching configuration');
    }
}

async function generateIPDBulkRows() {
    if (ipdAutomationRunning) {
        alert("Automation is currently running.");
        return;
    }
    const bulkBody = document.getElementById('ipdBulkPatientBody');
    bulkBody.innerHTML = ''; 
    let sno = 1;
    const queuedUhids = new Set();
    const queuedOpdNumbers = new Set();

    const createBtn = document.querySelector("button[onclick='generateIPDBulkRows()']");
    const originalBtnHtml = createBtn ? createBtn.innerHTML : '';
    if (createBtn) {
        createBtn.disabled = true;
        createBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Fetching OPD Patients...';
    }

    try {
        const rows = document.getElementById('ipdBulkSummaryBody').querySelectorAll('tr');
        let validationFailed = false;

        // Check if any requirements are entered
        let hasAnyInput = false;
        rows.forEach(row => {
            const newM = parseInt(row.querySelector('.ib-new-m').value) || 0;
            const newF = parseInt(row.querySelector('.ib-new-f').value) || 0;
            if (newM > 0 || newF > 0) hasAnyInput = true;
        });

        if (!hasAnyInput) {
            alert('Please enter required patient count for at least one department.');
            if (createBtn) {
                createBtn.disabled = false;
                createBtn.innerHTML = originalBtnHtml;
            }
            return;
        }

        // Validate units
        for (const row of rows) {
            const deptName = row.dataset.deptName;
            const unit = row.querySelector('.ib-unit').value;
            let newM = parseInt(row.querySelector('.ib-new-m').value) || 0;
            const newF = parseInt(row.querySelector('.ib-new-f').value) || 0;
            if ((newM > 0 || newF > 0) && !unit) {
                alert(`Please select Unit for ${deptName}.`);
                validationFailed = true;
                break;
            }
        }

        if (validationFailed) {
            if (createBtn) {
                createBtn.disabled = false;
                createBtn.innerHTML = originalBtnHtml;
            }
            return;
        }

        const shortageMessages = [];

        // For each department row, fetch real OPD patients
        for (const row of rows) {
            const deptId = row.dataset.deptId;
            const deptName = row.dataset.deptName;
            const unit = row.querySelector('.ib-unit').value;
            let newM = parseInt(row.querySelector('.ib-new-m').value) || 0;
            const newF = parseInt(row.querySelector('.ib-new-f').value) || 0;

            const isObGyn = (deptName || '').toLowerCase().includes('obstetric') || (deptName || '').toLowerCase().includes('gynaecolog') || (deptName || '').toLowerCase().includes('gynecolog') || String(deptId) === '4';
            if (isObGyn) {
                newM = 0;
                row.querySelector('.ib-new-m').value = 0;
            }

            const fetchAndAppend = async (count, gender) => {
                if (count <= 0) return;
                try {
                    const excludeStr = Array.from(queuedUhids).join(',');
                    const excludeOpdStr = Array.from(queuedOpdNumbers).join(',');
                    const url = `/api/ipd/bulk/eligible_opd_patients?department_id=${deptId}&unit=${encodeURIComponent(unit)}&gender=${gender}&limit=${count}&exclude_uhids=${encodeURIComponent(excludeStr)}&exclude_opd_numbers=${encodeURIComponent(excludeOpdStr)}`;
                    const res = await fetch(url);
                    const json = await res.json();
                    if (res.status === 403 || (!json.success && json.message)) {
                        shortageMessages.push(json.message || 'IPD Bulk Simulation is restricted to Location 2 (DUMMY) same-day OPD patients.');
                        return;
                    }
                    
                    if (json.success && json.data && json.data.length > 0) {
                        if (json.data.length < count) {
                            shortageMessages.push(`${deptName} (${gender}): Requested ${count}, found ${json.data.length} today's eligible simulated OPD patient(s).`);
                        }
                        json.data.forEach(p => {
                            if (!p.opd_number) return;
                            queuedUhids.add(p.uhid);
                            queuedOpdNumbers.add(p.opd_number);
                            const tr = document.createElement('tr');
                            tr.className = 'ipd-queue-row';
                            tr.dataset.deptId = deptId;
                            tr.dataset.status = 'Pending';
                            tr.dataset.selected = 'true';
                            tr.dataset.diagnosisChecked = 'true';
                            tr.dataset.investigationChecked = 'true';
                            tr.dataset.uhid = p.uhid;
                            tr.dataset.opdNumber = p.opd_number;
                            tr.dataset.visitDate = p.visit_date || '';
                            tr.dataset.doctorId = p.doctor_id || 1;

                            tr.innerHTML = `
                                <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">${sno++}</td>
                                <td style="padding: 5px; text-align: left; border: 1px solid #ccc;" class="iq-name">
                                    <span style="font-weight: bold;">${p.patient_name}</span>
                                    <span style="font-size: 10px; color: #555; margin-left: 5px;">(CR: ${p.uhid})</span>
                                </td>
                                <td style="padding: 5px; text-align: center; border: 1px solid #ccc;" class="iq-age">${p.age}</td>
                                <td style="padding: 5px; text-align: center; border: 1px solid #ccc;" class="iq-sex">${p.gender}</td>
                                <td style="padding: 5px; text-align: left; border: 1px solid #ccc;">
                                    ${deptName} - ${unit}
                                    <input type="hidden" class="iq-unit" value="${unit}">
                                </td>
                                <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">
                                    <button type="button" class="f-btn light iq-btn-diag" style="font-size: 10px; padding: 2px 5px;" onclick="assignIpdBulkConfig(this, 'diagnosis')">Diagnosis</button>
                                    <input type="hidden" class="iq-diagnosis" value="">
                                </td>
                                <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">
                                    <input type="checkbox" class="iq-chk-diag" checked onchange="this.closest('tr').dataset.diagnosisChecked = this.checked;" style="cursor: pointer; vertical-align: middle;">
                                </td>
                                <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">
                                    <button type="button" class="f-btn light iq-btn-inv" style="font-size: 10px; padding: 2px 5px;" onclick="assignIpdBulkConfig(this, 'investigation')">Investigation</button>
                                    <input type="hidden" class="iq-investigation" value="">
                                </td>
                                <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">
                                    <input type="checkbox" class="iq-chk-inv" checked onchange="this.closest('tr').dataset.investigationChecked = this.checked;" style="cursor: pointer; vertical-align: middle;">
                                </td>
                                <td style="padding: 5px; text-align: center; border: 1px solid #ccc; font-weight: bold; position: sticky; right: 80px; background: white; z-index: 1;" class="iq-status">Pending</td>
                                <td style="padding: 5px; text-align: center; border: 1px solid #ccc; position: sticky; right: 0; background: white; z-index: 1;">
                                    <input type="checkbox" class="iq-select" checked onchange="this.closest('tr').dataset.selected = this.checked; updateIpdBulkBottomSelectAll();" style="cursor: pointer; vertical-align: middle;">
                                </td>
                            `;
                            bulkBody.appendChild(tr);
                        });
                    } else {
                        shortageMessages.push(`${deptName} (${gender}): 0 OPD patients available.`);
                    }
                } catch(e) {
                    console.error("Error fetching OPD patients:", e);
                }
            };

            if (!isObGyn && newM > 0) {
                await fetchAndAppend(newM, 'Male');
            }
            if (newF > 0) {
                await fetchAndAppend(newF, 'Female');
            }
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
            bulkBody.appendChild(row);
        });

        if (sno === 1) {
            alert('No eligible OPD patients found for the selected departments. Please ensure patients are registered in OPD first.');
        } else {
            if (shortageMessages.length > 0) {
                alert(`Queue generated with available OPD patients:\n${shortageMessages.join('\n')}`);
            }
            await persistIpdQueueToBackend();
        }

    } finally {
        if (createBtn) {
            createBtn.disabled = false;
            createBtn.innerHTML = originalBtnHtml;
        }
    }
}


// =========================================================
// IPD BULK JOB - PERSISTENT BACKGROUND AUTOMATION
// =========================================================
let ipdBulkPollInterval = null;

async function persistIpdQueueToBackend() {
    const rows = document.querySelectorAll('.ipd-queue-row');
    if (rows.length === 0) return;
    const items = [];
    let sno = 1;
    rows.forEach(row => {
        items.push({
            sno: sno++,
            patient_name: row.querySelector('.iq-name span') ? row.querySelector('.iq-name span').innerText : '',
            uhid: row.dataset.uhid,
            opd_number: row.dataset.opdNumber || '',
            opd_visit_date: row.dataset.visitDate || '',
            age: row.querySelector('.iq-age') ? parseInt(row.querySelector('.iq-age').innerText) : 0,
            gender: row.querySelector('.iq-sex') ? row.querySelector('.iq-sex').innerText : '',
            dept_id: row.dataset.deptId,
            dept_name: row.children[4].innerText.split('-')[0].trim(),
            unit: row.querySelector('.iq-unit') ? row.querySelector('.iq-unit').value : '',
            doctor_id: row.dataset.doctorId || 1,
            diagnosis: row.querySelector('.iq-diagnosis') ? row.querySelector('.iq-diagnosis').value : '',
            investigation: row.querySelector('.iq-investigation') ? row.querySelector('.iq-investigation').value : '',
            diag_enabled: row.querySelector('.iq-chk-diag') ? row.querySelector('.iq-chk-diag').checked : false,
            inv_enabled: row.querySelector('.iq-chk-inv') ? row.querySelector('.iq-chk-inv').checked : false,
            selected: row.querySelector('.iq-select') ? row.querySelector('.iq-select').checked : true
        });
    });

    try {
        const res = await fetch('/api/ipd/bulk_job/create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items })
        });
        const data = await res.json();
        if (data.success) {
            console.log(`[IPDBulkJob] Queue persisted to backend. Job ID: ${data.job_id}`);
            pollIpdBulkJobStatus();
        } else if (res.status === 403 || data.message) {
            alert(data.message || 'IPD Bulk Simulation is restricted to Location 2 (DUMMY) users.');
        }
    } catch(e) {
        console.error('[IPDBulkJob] Failed to persist queue to backend:', e);
    }
}

async function startIPDAutomation() {
    if (ipdAutomationRunning) return;
    try {
        const res = await fetch('/api/ipd/bulk_job/run', { method: 'POST' });
        const data = await res.json();
        if (data.success) {
            ipdAutomationRunning = true;
            document.getElementById('btnRunIpdBulk').disabled = true;
            document.getElementById('btnStopIpdBulk').disabled = false;
            document.querySelectorAll('#ipdBulkSummaryBody input').forEach(el => el.disabled = true);
            pollIpdBulkJobStatus();
        } else if (data.message) {
            alert(data.message);
        }
    } catch(e) { console.error(e); }
}

async function stopIPDAutomation() {
    document.getElementById('btnStopIpdBulk').innerHTML = '<i class="fa-solid fa-stop"></i> Stopping...';
    try {
        await fetch('/api/ipd/bulk_job/stop', { method: 'POST' });
        pollIpdBulkJobStatus();
    } catch(e) { console.error(e); }
}

async function resetIpdQueue() {
    if (ipdAutomationRunning) {
        alert("Cannot reset while automation is running.");
        return;
    }
    if (confirm("Are you sure you want to clear the generated IPD queue?")) {
        try {
            await fetch('/api/ipd/bulk_job/reset', { method: 'POST' });
            document.getElementById('ipdBulkPatientBody').innerHTML = '';
            updateIpdBulkProgressText('Automation Ready', 0, 0);
            
            document.querySelectorAll('#ipdBulkSummaryBody tr').forEach(row => {
                const deptName = (row.dataset.deptName || '').toLowerCase();
                const isObGyn = deptName.includes('obstetric') || deptName.includes('gynaecolog') || String(row.dataset.deptId) === '4';
                row.querySelectorAll('input').forEach(el => {
                    if (el.classList.contains('ib-new-m') && isObGyn) {
                        el.disabled = true;
                        el.value = 0;
                    } else {
                        el.disabled = false;
                    }
                });
            });
            pollIpdBulkJobStatus();
        } catch(e) { console.error(e); }
    }
}

function updateIpdBulkProgressText(statusText, processed, remaining) {
    const el = document.getElementById('ipdBulkProgressText');
    if (el) {
        el.innerText = `${statusText} | Processed: ${processed} / ${processed + remaining} | Remaining: ${remaining}`;
    }
}

async function pollIpdBulkJobStatus() {
    if (ipdBulkPollInterval) clearTimeout(ipdBulkPollInterval);
    try {
        const res = await fetch('/api/ipd/bulk_job/status');
        const data = await res.json();
        
        if (!data.exists) {
            ipdAutomationRunning = false;
            document.getElementById('btnRunIpdBulk').disabled = false;
            document.getElementById('btnStopIpdBulk').disabled = true;
            document.getElementById('btnStopIpdBulk').innerHTML = '<i class="fa-solid fa-stop"></i> STOP';
            return;
        }

        const job = data.job;
        const items = data.items;
        ipdAutomationRunning = (job.status === 'Running');

        if (ipdAutomationRunning) {
            document.getElementById('btnRunIpdBulk').disabled = true;
            document.getElementById('btnStopIpdBulk').disabled = false;
            document.getElementById('btnStopIpdBulk').innerHTML = '<i class="fa-solid fa-stop"></i> STOP';
            document.querySelectorAll('#ipdBulkSummaryBody input').forEach(el => el.disabled = true);
        } else {
            document.getElementById('btnRunIpdBulk').disabled = (job.status === 'Completed');
            document.getElementById('btnStopIpdBulk').disabled = true;
            document.getElementById('btnStopIpdBulk').innerHTML = '<i class="fa-solid fa-stop"></i> STOP';
        }

        let completed = 0;
        let selected = 0;
        
        // Render rows securely from backend
        const bulkBody = document.getElementById('ipdBulkPatientBody');
        if (items && items.length > 0) {
            bulkBody.innerHTML = '';
            items.forEach(item => {
                if (item.selected) selected++;
                if (item.status === 'Completed') completed++;
                
                const tr = document.createElement('tr');
                tr.className = 'ipd-queue-row';
                
                let statusColor = '#333';
                if (item.status === 'Completed') statusColor = 'green';
                else if (item.status === 'Processing') statusColor = 'orange';
                else if (item.status === 'Failed') statusColor = 'red';

                tr.innerHTML = `
                    <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">${item.sno}</td>
                    <td style="padding: 5px; text-align: left; border: 1px solid #ccc;" class="iq-name">
                        <span style="font-weight: bold;">${item.patient_name}</span>
                        <span style="font-size: 10px; color: #555; margin-left: 5px;">(CR: ${item.uhid})</span>
                    </td>
                    <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">${item.age}</td>
                    <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">${item.gender}</td>
                    <td style="padding: 5px; text-align: left; border: 1px solid #ccc;">${item.dept_name} - ${item.unit}</td>
                    <td style="padding: 5px; text-align: left; border: 1px solid #ccc;">${item.diagnosis || 'None'}</td>
                    <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">
                        <input type="checkbox" class="iq-chk-diag" disabled ${item.diag_enabled === 1 || item.diag_enabled === true || item.diag_enabled === 'true' ? 'checked' : ''}>
                    </td>
                    <td style="padding: 5px; text-align: left; border: 1px solid #ccc;">${item.investigation || 'None'}</td>
                    <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">
                        <input type="checkbox" class="iq-chk-inv" disabled ${item.inv_enabled === 1 || item.inv_enabled === true || item.inv_enabled === 'true' ? 'checked' : ''}>
                    </td>
                    <td style="padding: 5px; text-align: center; border: 1px solid #ccc; font-weight: bold; color: ${statusColor}; position: sticky; right: 80px; background: white; z-index: 1;">${item.status === 'Completed' ? 'Completed ('+item.result_ipd_number+')' : item.status}</td>
                    <td style="padding: 5px; text-align: center; border: 1px solid #ccc; position: sticky; right: 0; background: white; z-index: 1;"><input type="checkbox" class="iq-select" disabled ${item.selected ? 'checked' : ''}></td>
                `;
                bulkBody.appendChild(tr);
            });
        }
        
        let statusText = "Automation Ready";
        if (job.status === 'Running') statusText = "Automation Running";
        else if (job.status === 'Stopped') statusText = "Automation Stopped";
        else if (job.status === 'Completed') {
            statusText = "Automation Completed";
            fetch('/api/ipd/bulk_job/archive', {method:'POST'}); // Auto clear on next refresh
        }
        
        updateIpdBulkProgressText(statusText, completed, Math.max(0, selected - completed));

        if (job.status === 'Running' || job.status === 'Pending') {
            ipdBulkPollInterval = setTimeout(pollIpdBulkJobStatus, 2000);
        }

    } catch(e) {
        console.error("Poll Error:", e);
        ipdBulkPollInterval = setTimeout(pollIpdBulkJobStatus, 5000);
    }
}

function unlockIPDUI() {} // stub

// ============================================================================
// IPD DISCHARGE ADVICE MANAGEMENT MODULE (RECEPTION / IPD MODULE)
function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
window.escapeHtml = escapeHtml;

let daDepartmentsLoaded = false;
let currentLoadedAdvice = null;

async function loadDischargeAdviceList() {
    const tbody = document.getElementById('dischargeAdviceTableBody');
    const emptyState = document.getElementById('daEmptyState');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="14" style="text-align:center; padding:18px; color:#475569;">Loading discharge advice records...</td></tr>';
    if (emptyState) emptyState.style.display = 'none';

    // Populate department filter once
    if (!daDepartmentsLoaded) {
        try {
            const deptRes = await fetch('/api/departments');
            const deptData = await deptRes.json();
            const deptSelect = document.getElementById('daDeptFilter');
            const list = (deptData && (deptData.data || deptData.departments)) || [];
            if (Array.isArray(list) && list.length > 0 && deptSelect) {
                list.forEach(d => {
                    const opt = document.createElement('option');
                    opt.value = d.id;
                    opt.textContent = d.name;
                    deptSelect.appendChild(opt);
                });
                daDepartmentsLoaded = true;
            }
        } catch(e) {
            console.error("Dept load error:", e);
        }
    }

    const search = document.getElementById('daSearchInput')?.value.trim() || '';
    const deptId = document.getElementById('daDeptFilter')?.value || '';
    const status = document.getElementById('daStatusFilter')?.value || 'pending';
    const fromDate = document.getElementById('daFromDate')?.value || '';
    const toDate = document.getElementById('daToDate')?.value || '';

    try {
        const queryParams = new URLSearchParams({
            search,
            department_id: deptId,
            status,
            from_date: fromDate,
            to_date: toDate,
            limit: 100
        });

        const res = await fetch(`/api/ipd/discharge-advices?${queryParams.toString()}`, {
            headers: getDischargeAuthHeaders()
        });
        if (res.status === 401) {
            tbody.innerHTML = '<tr><td colspan="14" style="text-align:center; padding:18px; color:#dc2626; font-weight:bold;">Session expired or login required. Please <a href="/login.html" style="color:#2563eb; text-decoration:underline;">log in</a> to view discharge advice records.</td></tr>';
            return;
        }
        const data = await res.json();

        if (data.success && data.advices && data.advices.length > 0) {
            document.getElementById('daTotalCount').innerText = data.advices.length;
            tbody.innerHTML = data.advices.map((a, idx) => {
                const isAdmitted = (a.admission_status === 'Admitted');
                const adviceIssued = (a.advice_status === 'ISSUED');

                return `
                    <tr style="border-bottom:1px solid #e2e8f0; ${idx % 2 === 1 ? 'background:#f8fafc;' : ''}">
                        <td style="padding:6px 4px; text-align:center; font-weight:bold; color:#64748b;">${idx + 1}</td>
                        <td style="padding:6px 4px; font-weight:bold; color:#0f172a;">${a.ipd_number}</td>
                        <td style="padding:6px 4px; color:#475569;">${a.uhid}</td>
                        <td style="padding:6px 4px; font-weight:bold; color:#004080;">${escapeHtml(a.patient_name || '--')}</td>
                        <td style="padding:6px 4px;">${a.age || '--'} / ${a.gender || '--'}</td>
                        <td style="padding:6px 4px;"><span style="background:#e0f2fe; color:#0369a1; padding:2px 6px; border-radius:4px; font-size:11px;">${a.ward || 'General'}</span></td>
                        <td style="padding:6px 4px; font-weight:bold;">${a.bed_number || '--'}</td>
                        <td style="padding:6px 4px;">${a.department_name || '--'}</td>
                        <td style="padding:6px 4px; font-weight:bold; color:#1e293b;">${a.doctor_name || '--'}</td>
                        <td style="padding:6px 4px; font-size:11.5px;">${a.issue_date || '--'}<br><small style="color:#64748b;">${a.issue_time || ''}</small></td>
                        <td style="padding:6px 4px; text-align:center;">
                            <span style="display:inline-block; padding:2px 6px; border-radius:4px; font-size:10.5px; font-weight:bold; ${
                                a.summary_status === 'Issued' ? 'background:#dcfce7; color:#166534;' :
                                (a.summary_status === 'Reviewed' ? 'background:#fef3c7; color:#92400e;' : 'background:#f1f5f9; color:#475569;')
                            }">
                                ${a.summary_status || 'Draft'}
                            </span>
                        </td>
                        <td style="padding:6px 4px; text-align:center;">
                            <span style="display:inline-block; padding:2px 6px; border-radius:4px; font-size:10.5px; font-weight:bold; ${
                                a.advice_status === 'ISSUED' ? 'background:#dcfce7; color:#15803d; border:1px solid #bbf7d0;' : 'background:#fee2e2; color:#b91c1c;'
                            }">
                                ${a.advice_status || 'Pending'}
                            </span>
                        </td>
                        <td style="padding:6px 4px; text-align:center;">
                            <span style="display:inline-block; padding:2px 6px; border-radius:4px; font-size:10.5px; font-weight:bold; ${
                                isAdmitted ? 'background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe;' : 'background:#f1f5f9; color:#64748b;'
                            }">
                                ${a.admission_status || 'Admitted'}
                            </span>
                        </td>
                        <td style="padding:6px 4px; text-align:center;">
                            <div style="display:flex; flex-wrap:wrap; gap:3px; justify-content:center;">
                                <button type="button" class="f-btn" style="padding:2px 5px; font-size:10.5px;" title="View Doctor's Discharge Order Slip" onclick="viewDischargeAdvice('${a.advice_no}')">
                                    <i class="fa-solid fa-file-waveform"></i> Slip
                                </button>
                                <button type="button" class="f-btn" style="padding:2px 5px; font-size:10.5px; background:#0284c7;" title="View Full Discharge Summary" onclick="viewDischargeSummaryFromAdvice('${a.ipd_number}')">
                                    <i class="fa-solid fa-file-lines"></i> Summary
                                </button>
                                <button type="button" class="f-btn light" style="padding:2px 5px; font-size:10.5px;" title="Print Discharge Summary" onclick="printDischargeSummaryFromAdvice('${a.ipd_number}')">
                                    <i class="fa-solid fa-print"></i>
                                </button>
                                ${isAdmitted && adviceIssued ? `
                                    <button type="button" class="f-btn" style="padding:2px 6px; font-size:10.5px; background:#16a34a; font-weight:bold;" title="Proceed to Final Administrative IPD Discharge" onclick="proceedToDischargeFromAdvice('${a.ipd_number}')">
                                        <i class="fa-solid fa-arrow-right-from-bracket"></i> Discharge
                                    </button>
                                ` : ''}
                            </div>
                        </td>
                    </tr>
                `;
            }).join('');
        } else {
            document.getElementById('daTotalCount').innerText = '0';
            tbody.innerHTML = '';
            if (emptyState) emptyState.style.display = 'block';
        }
    } catch (e) {
        console.error("Load Discharge Advices Error:", e);
        tbody.innerHTML = `<tr><td colspan="14" style="text-align:center; padding:18px; color:red;">Failed to load discharge advices: ${e.message}</td></tr>`;
    }
}

function resetDischargeAdviceFilters() {
    const sInput = document.getElementById('daSearchInput');
    const dFilter = document.getElementById('daDeptFilter');
    const stFilter = document.getElementById('daStatusFilter');
    const fDate = document.getElementById('daFromDate');
    const tDate = document.getElementById('daToDate');

    if (sInput) sInput.value = '';
    if (dFilter) dFilter.value = '';
    if (stFilter) stFilter.value = 'pending';
    if (fDate) fDate.value = '';
    if (tDate) tDate.value = '';

    loadDischargeAdviceList();
}

async function viewDischargeAdvice(adviceNo) {
    try {
        const res = await fetch(`/api/ipd/discharge-advice/${encodeURIComponent(adviceNo)}`, {
            headers: getDischargeAuthHeaders()
        });
        const data = await res.json();
        if (!data.success || !data.advice) {
            alert('Discharge advice slip details not found.');
            return;
        }

        const a = data.advice;
        currentLoadedAdvice = a;

        document.getElementById('slipAdviceNo').innerText = a.advice_no || '--';
        document.getElementById('slipDateTime').innerText = a.issue_date ? `${formatGlobalDate(a.issue_date)} ${a.issue_time || ''}`.trim() : '--';
        document.getElementById('slipIpdNumber').innerText = a.ipd_number || '--';
        document.getElementById('slipUhid').innerText = a.uhid || '--';
        document.getElementById('slipPatientName').innerText = a.patient_name || '--';
        document.getElementById('slipAgeSex').innerText = `${a.age || '--'} / ${a.gender || '--'}`;
        document.getElementById('slipWardBed').innerText = `${a.ward || 'General'} / ${a.bed_number || '--'}`;
        document.getElementById('slipAdmDate').innerText = formatGlobalDate(a.admission_date);
        document.getElementById('slipDepartment').innerText = a.department_name || '--';
        document.getElementById('slipDoctor').innerText = a.doctor_name || '--';
        document.getElementById('slipDoctorSig').innerText = a.doctor_name || 'Authorized Doctor';

        document.getElementById('slipDiagnosis').innerText = a.diagnosis || 'Clinical evaluation completed.';
        document.getElementById('slipAdviceNotes').innerText = a.advice_notes || 'Patient clinically stable. Discharged on advised medications.';
        document.getElementById('slipTreatmentAdvised').innerText = a.treatment_advised || 'Continue medications as advised in discharge summary.';
        document.getElementById('slipFollowUp').innerText = a.follow_up_details || 'Review in OPD after 7 days or seek emergency care if warning signs appear.';

        openWindow('viewDischargeAdviceModal');
    } catch (e) {
        console.error("View Advice Error:", e);
        alert("Error loading advice slip: " + e.message);
    }
}

function printDischargeAdviceSlipDirect() {
    const slipArea = document.getElementById('printAdviceSlipArea');
    if (!slipArea) return;

    const printWin = window.open('', '_blank', 'width=800,height=900');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Discharge Advice Slip - MGU Hospital</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 20px; color: #000; line-height: 1.3; }
                table { border-collapse: collapse; width: 100%; margin-bottom: 12px; }
                td, th { padding: 4px 8px; font-size: 13px; }
                @media print {
                    @page { size: A4; margin: 0.3in; }
                }
            </style>
        </head>
        <body>
            ${slipArea.innerHTML}
            <script>
                window.onload = function() { window.print(); window.close(); };
            </script>
        </body>
        </html>
    `);
    printWin.document.close();
}

function printDischargeAdviceSlip(adviceNo) {
    viewDischargeAdvice(adviceNo).then(() => {
        setTimeout(printDischargeAdviceSlipDirect, 300);
    });
}

function viewDischargeSummaryFromAdvice(ipdNo) {
    const iframe = document.getElementById('viewDischargeSummaryIframe');
    if (iframe) {
        iframe.src = `/Doctor/discharge_summary.html?ipd_number=${encodeURIComponent(ipdNo)}&mode=readonly`;
    }
    openWindow('viewDischargeSummaryModal');
}

function printDischargeSummaryFromAdvice(ipdNo) {
    const printWin = window.open(`/Doctor/discharge_summary.html?ipd_number=${encodeURIComponent(ipdNo)}&mode=readonly`, '_blank');
    if (printWin) {
        printWin.focus();
    }
}

function printDischargeSummaryIframe() {
    const iframe = document.getElementById('viewDischargeSummaryIframe');
    if (iframe && iframe.contentWindow) {
        iframe.contentWindow.print();
    }
}

function proceedToDischargeFromAdvice(ipdNo) {
    // 1. Verify admission is current
    closeWindow('dischargeAdviceWindow');
    // 2. Open existing Discharge Window and pre-fill search IPD number
    openWindow('dischargeWindow');
    const inputSearch = document.getElementById('d_search_ipd_number');
    if (inputSearch) {
        inputSearch.value = ipdNo;
        // Trigger existing searchDischargePatient function
        if (typeof searchDischargePatient === 'function') {
            searchDischargePatient('discharge');
        }
    }
}

// ========================================================
// IPD ADMISSION ADVICE INTEGRATION (DOCTOR -> RECEPTION)
// ========================================================
let aaDepartmentsLoaded = false;
let currentAdmissionAdvices = [];

async function loadAdmissionAdviceList() {
    const tbody = document.getElementById('admissionAdviceTableBody');
    const emptyState = document.getElementById('aaEmptyState');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="14" style="text-align:center; padding:18px; color:#475569;">Loading doctor admission advice records...</td></tr>';
    if (emptyState) emptyState.style.display = 'none';

    // Populate department filter once
    if (!aaDepartmentsLoaded) {
        try {
            const deptRes = await fetch('/api/departments');
            const deptData = await deptRes.json();
            const deptSelect = document.getElementById('aaDeptFilter');
            const list = (deptData && (deptData.data || deptData.departments)) || [];
            if (Array.isArray(list) && list.length > 0 && deptSelect) {
                list.forEach(d => {
                    const opt = document.createElement('option');
                    opt.value = d.id;
                    opt.textContent = d.name;
                    deptSelect.appendChild(opt);
                });
                aaDepartmentsLoaded = true;
            }
        } catch(e) {
            console.error("Admission Advice dept load error:", e);
        }
    }

    const search = document.getElementById('aaSearchInput')?.value.trim() || '';
    const deptId = document.getElementById('aaDeptFilter')?.value || '';
    const status = document.getElementById('aaStatusFilter')?.value || 'Pending Reception';
    const fromDate = document.getElementById('aaFromDate')?.value || '';
    const toDate = document.getElementById('aaToDate')?.value || '';

    try {
        const queryParams = new URLSearchParams({
            search,
            department_id: deptId,
            status,
            from_date: fromDate,
            to_date: toDate
        });

        const res = await fetch(`/api/ipd/admission-advices?${queryParams.toString()}`, {
            headers: getDischargeAuthHeaders()
        });

        if (res.status === 401) {
            tbody.innerHTML = '<tr><td colspan="14" style="text-align:center; padding:18px; color:#dc2626; font-weight:bold;">Session expired or login required. Please <a href="/login.html" style="color:#2563eb; text-decoration:underline;">log in</a> to view admission advice records.</td></tr>';
            return;
        }

        const data = await res.json();
        if (data.success && Array.isArray(data.data) && data.data.length > 0) {
            currentAdmissionAdvices = data.data;
            document.getElementById('aaTotalCount').innerText = data.data.length;

            tbody.innerHTML = data.data.map((a, idx) => {
                const isPending = (a.status === 'Pending Reception' || a.status === 'Pending' || a.status === 'PENDING');
                const isAdmitted = (a.status === 'Admitted');
                const isCancelled = (a.status === 'Cancelled');

                const priorityBadge = (p) => {
                    const pr = (p || 'Routine').toLowerCase();
                    if (pr === 'emergency' || pr === 'urgent' || pr === 'stat') {
                        return `<span style="background:#fee2e2; color:#b91c1c; border:1px solid #fca5a5; padding:2px 6px; border-radius:4px; font-weight:bold; font-size:11px;"><i class="fa-solid fa-triangle-exclamation"></i> ${p || 'Emergency'}</span>`;
                    }
                    return `<span style="background:#f1f5f9; color:#475569; padding:2px 6px; border-radius:4px; font-size:11px;">${p || 'Routine'}</span>`;
                };

                const statusBadge = (st) => {
                    if (st === 'Admitted') {
                        return `<span style="background:#dcfce7; color:#15803d; border:1px solid #bbf7d0; padding:2px 6px; border-radius:4px; font-weight:bold; font-size:11px;"><i class="fa-solid fa-circle-check"></i> Admitted</span>`;
                    }
                    if (st === 'Cancelled') {
                        return `<span style="background:#f1f5f9; color:#64748b; padding:2px 6px; border-radius:4px; font-size:11px;">Cancelled</span>`;
                    }
                    return `<span style="background:#fef3c7; color:#92400e; border:1px solid #fde68a; padding:2px 6px; border-radius:4px; font-weight:bold; font-size:11px;"><i class="fa-solid fa-clock"></i> Pending</span>`;
                };

                // Advice Date / Time format
                let adviceDate = a.advice_date || '';
                let adviceTime = a.advice_time || '';
                if (!adviceDate && a.created_at) {
                    const parts = a.created_at.split(' ');
                    adviceDate = parts[0] || '';
                    adviceTime = parts[1] || '';
                }

                return `
                    <tr style="border-bottom:1px solid #e2e8f0; ${idx % 2 === 1 ? 'background:#f8fafc;' : ''}">
                        <td style="padding:6px 4px; text-align:center; font-weight:bold; color:#64748b;">${idx + 1}</td>
                        <td style="padding:6px 4px; font-weight:bold; color:#004080;">${escapeHtml(a.advice_number || '--')}</td>
                        <td style="padding:6px 4px; font-size:11.5px;">${formatGlobalDate(adviceDate)}</td>
                        <td style="padding:6px 4px; font-size:11.5px; color:#475569;">${escapeHtml(adviceTime || '--')}</td>
                        <td style="padding:6px 4px; font-weight:bold; color:#0f172a;">${escapeHtml(a.uhid || '--')}</td>
                        <td style="padding:6px 4px; font-weight:bold; color:#1e293b;">${escapeHtml(a.master_patient_name || a.patient_name || '--')}</td>
                        <td style="padding:6px 4px;">${escapeHtml(a.age || '--')} / ${escapeHtml(a.gender || '--')}</td>
                        <td style="padding:6px 4px;">${escapeHtml(a.department_name || '--')}</td>
                        <td style="padding:6px 4px; font-weight:bold; color:#1e293b;">${escapeHtml(a.doctor_name || '--')}</td>
                        <td style="padding:6px 4px; max-width:140px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${escapeHtml(a.provisional_diagnosis || '')}">${escapeHtml(a.provisional_diagnosis || '--')}</td>
                        <td style="padding:6px 4px; text-align:center;">${priorityBadge(a.priority)}</td>
                        <td style="padding:6px 4px; max-width:160px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${escapeHtml(a.admission_reason || '')}">${escapeHtml(a.admission_reason || '--')}</td>
                        <td style="padding:6px 4px; text-align:center;">${statusBadge(a.status)}</td>
                        <td style="padding:6px 4px; text-align:center;">
                            <div style="display:flex; flex-wrap:wrap; gap:4px; justify-content:center;">
                                <button type="button" class="f-btn" style="padding:2px 6px; font-size:11px;" title="View Doctor Admission Advice" onclick="viewAdmissionAdvice('${escapeHtml(a.advice_number)}')">
                                    <i class="fa-solid fa-eye"></i> View
                                </button>
                                ${isPending ? `
                                    <button type="button" class="f-btn" style="padding:2px 7px; font-size:11px; background:#16a34a; font-weight:bold; color:#fff;" title="Admit Patient into IPD using this Advice" onclick="admitPatientFromAdvice('${escapeHtml(a.advice_number)}')">
                                        <i class="fa-solid fa-user-check"></i> Admit Patient
                                    </button>
                                ` : (isAdmitted ? `<span style="font-size:10.5px; color:#166534; font-weight:bold; padding:2px 4px;" title="Admitted under IPD No: ${escapeHtml(a.admitted_ipd_number || '')}"><i class="fa-solid fa-bed"></i> ${escapeHtml(a.admitted_ipd_number || 'Admitted')}</span>` : '')}
                            </div>
                        </td>
                    </tr>
                `;
            }).join('');
        } else {
            currentAdmissionAdvices = [];
            document.getElementById('aaTotalCount').innerText = '0';
            tbody.innerHTML = '';
            if (emptyState) emptyState.style.display = 'block';
        }
    } catch (e) {
        console.error("Load Admission Advices Error:", e);
        tbody.innerHTML = `<tr><td colspan="14" style="text-align:center; padding:18px; color:red;">Failed to load admission advice records: ${e.message}</td></tr>`;
    }
}

function resetAdmissionAdviceFilters() {
    const sInput = document.getElementById('aaSearchInput');
    const dFilter = document.getElementById('aaDeptFilter');
    const stFilter = document.getElementById('aaStatusFilter');
    const fDate = document.getElementById('aaFromDate');
    const tDate = document.getElementById('aaToDate');

    if (sInput) sInput.value = '';
    if (dFilter) dFilter.value = '';
    if (stFilter) stFilter.value = 'Pending Reception';
    if (fDate) fDate.value = '';
    if (tDate) tDate.value = '';

    loadAdmissionAdviceList();
}

async function viewAdmissionAdvice(adviceNumber) {
    let advice = currentAdmissionAdvices.find(a => a.advice_number === adviceNumber);
    if (!advice) {
        try {
            const res = await fetch(`/api/ipd/admission-advices?search=${encodeURIComponent(adviceNumber)}&status=all`, {
                headers: getDischargeAuthHeaders()
            });
            const data = await res.json();
            if (data.success && data.data && data.data.length > 0) {
                advice = data.data.find(a => a.advice_number === adviceNumber) || data.data[0];
            }
        } catch(e) {
            console.error("Failed to fetch advice details", e);
        }
    }

    if (!advice) {
        alert("Admission advice details not found.");
        return;
    }

    document.getElementById('viewAdviceNo').innerText = advice.advice_number || '--';
    let dt = advice.advice_date ? `${formatGlobalDate(advice.advice_date)} ${advice.advice_time || ''}`.trim() : (advice.created_at || '--');
    document.getElementById('viewAdviceDateTime').innerText = dt;
    document.getElementById('viewAdviceUhid').innerText = advice.uhid || '--';
    document.getElementById('viewAdviceOpdNo').innerText = advice.opd_number || '--';
    document.getElementById('viewAdvicePatientName').innerText = advice.master_patient_name || advice.patient_name || '--';
    document.getElementById('viewAdviceAgeSex').innerText = `${advice.age || '--'} / ${advice.gender || '--'}`;
    document.getElementById('viewAdviceGuardian').innerText = advice.guardian_name || '--';
    document.getElementById('viewAdvicePhone').innerText = advice.master_phone || advice.phone || '--';
    document.getElementById('viewAdviceDept').innerText = advice.department_name || '--';
    document.getElementById('viewAdviceDoctor').innerText = advice.doctor_name || '--';
    document.getElementById('viewAdviceDoctorSig').innerText = advice.doctor_name || 'Attending Doctor';
    document.getElementById('viewAdvicePriority').innerText = advice.priority || 'Routine';
    document.getElementById('viewAdviceStatus').innerText = advice.status || 'Pending Reception';

    const admRow = document.getElementById('viewAdviceAdmittedRow');
    if (advice.status === 'Admitted' && advice.admitted_ipd_number) {
        if (admRow) admRow.style.display = 'table-row';
        document.getElementById('viewAdviceIpdNo').innerText = advice.admitted_ipd_number || '--';
        document.getElementById('viewAdviceAdmittedAt').innerText = advice.admitted_at || '--';
    } else {
        if (admRow) admRow.style.display = 'none';
    }

    document.getElementById('viewAdviceProvisionalDiagnosis').innerText = advice.provisional_diagnosis || 'None specified.';
    document.getElementById('viewAdviceClinicalReason').innerText = advice.admission_reason || 'None specified.';
    document.getElementById('viewAdviceClinicalNotes').innerText = advice.clinical_notes || 'None specified.';

    const slot = document.getElementById('viewAdviceActionSlot');
    if (slot) {
        if (advice.status === 'Pending Reception' || advice.status === 'Pending' || advice.status === 'PENDING') {
            slot.innerHTML = `
                <button type="button" class="f-btn" style="background:#16a34a; font-weight:bold; color:#fff;" onclick="closeWindow('viewAdmissionAdviceModal'); admitPatientFromAdvice('${escapeHtml(advice.advice_number)}')">
                    <i class="fa-solid fa-user-check"></i> Admit Patient
                </button>
            `;
        } else {
            slot.innerHTML = '';
        }
    }

    openWindow('viewAdmissionAdviceModal');
}

function printAdmissionAdviceOrderSlip() {
    const slipArea = document.getElementById('printAdmissionAdviceSlipArea');
    if (!slipArea) return;

    const printWin = window.open('', '_blank', 'width=900,height=950');
    if (!printWin) {
        alert('Please allow popups to print the admission advice slip.');
        return;
    }

    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Doctor Admission Advice Order - MGU Hospital</title>
            <style>
                * { box-sizing: border-box; }
                body { font-family: Cambria, Georgia, "Times New Roman", serif; padding: 25px; color: #000; line-height: 1.35; margin: 0; }
                table { border-collapse: collapse; width: 100%; margin-bottom: 14px; table-layout: fixed; }
                td, th { padding: 6px 10px; font-size: 13px; border: 1px solid #333; word-break: break-word; }
                .advice-label { font-weight: bold; background-color: #f1f5f9; }
                .clinical-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 12px; }
                .clinical-box { border: 1px solid #333; border-radius: 4px; overflow: hidden; margin-bottom: 12px; }
                .clinical-box-header { background: #eee; padding: 6px 10px; font-weight: bold; font-size: 12.5px; border-bottom: 1px solid #333; }
                .clinical-box-content { padding: 8px 10px; font-size: 13px; white-space: pre-wrap; word-break: break-word; }
                @media print {
                    @page { size: A4 portrait; margin: 0.4in; }
                    body { padding: 0; }
                }
            </style>
        </head>
        <body>
            ${slipArea.innerHTML}
            <script>
                window.onload = function() { window.print(); window.close(); };
            <\/script>
        </body>
        </html>
    `);
    printWin.document.close();
}

async function admitPatientFromAdvice(adviceNumber) {
    let advice = currentAdmissionAdvices.find(a => a.advice_number === adviceNumber);
    if (!advice) {
        try {
            const res = await fetch(`/api/ipd/admission-advices?search=${encodeURIComponent(adviceNumber)}&status=all`, {
                headers: getDischargeAuthHeaders()
            });
            const data = await res.json();
            if (data.success && data.data && data.data.length > 0) {
                advice = data.data.find(a => a.advice_number === adviceNumber) || data.data[0];
            }
        } catch(e) {
            console.error("Failed to load advice", e);
        }
    }

    if (!advice) {
        alert("Unable to locate Admission Advice: " + adviceNumber);
        return;
    }

    if (advice.status === 'Admitted') {
        alert(`This admission advice (${adviceNumber}) has already been admitted under IPD No: ${advice.admitted_ipd_number || '--'}.`);
        return;
    }

    if (advice.status === 'Cancelled') {
        alert(`This admission advice (${adviceNumber}) was cancelled by the doctor and cannot be admitted.`);
        return;
    }

    // Check whether the patient is already actively admitted in IPD
    try {
        const checkRes = await fetch(`/api/ipd/patient/search?uhid=${encodeURIComponent(advice.uhid)}`);
        const checkData = await checkRes.json();
        if (checkData.success && checkData.data) {
            const active = checkData.data.find(p => p.status === 'Admitted');
            if (active) {
                alert(`Warning: Patient ${active.patient_name} (UHID: ${active.uhid}) is already actively admitted in IPD under IPD No: ${active.ipd_number} (${active.ward || 'General'} / Bed ${active.bed_number || '--'}). Duplicate active IPD admission is prevented.`);
                return;
            }
        }
    } catch(err) {
        console.warn("Pre-check active admission error (proceeding to form):", err);
    }

    // 1. Close advice windows
    closeWindow('admissionAdviceWindow');
    closeWindow('viewAdmissionAdviceModal');

    // 2. Open admission registration form
    openWindow('admissionWindow');
    if (typeof loadNextIPDNumber === 'function') {
        loadNextIPDNumber();
    }

    // 3. Pre-fill UHID and fetch patient details
    const uhidInput = document.getElementById('uhid');
    if (uhidInput) {
        uhidInput.value = advice.uhid || '';
        if (typeof fetchPatientDetails === 'function') {
            await fetchPatientDetails();
        }
    }

    // 4. Fallback fill if fetchPatientDetails didn't populate completely
    if (advice.patient_name && !document.getElementById('patientName').value) {
        document.getElementById('patientName').value = advice.patient_name;
    }
    if (advice.gender && !document.getElementById('gender').value) {
        document.getElementById('gender').value = advice.gender;
    }
    if (advice.age && !document.getElementById('age').value) {
        document.getElementById('age').value = advice.age;
    }
    if (advice.phone && !document.getElementById('phone').value) {
        document.getElementById('phone').value = advice.phone;
    }

    // 5. Pre-fill Doctor
    const docSelect = document.getElementById('doctor_id');
    if (docSelect && advice.doctor_id) {
        docSelect.value = String(advice.doctor_id);
    }

    // 6. Pre-fill Department
    if (advice.department_id) {
        selectRegistrationDept(advice.department_id);
    }

    // 7. Pre-fill Diagnosis
    const diagInput = document.getElementById('diagnosis');
    if (diagInput) {
        diagInput.value = advice.provisional_diagnosis || advice.admission_reason || '';
    }

    // 8. Bind Admission Advice Number
    const advInput = document.getElementById('admission_advice_number');
    if (advInput) {
        advInput.value = advice.advice_number || '';
    }

    // Focus ward input for reception to assign bed
    const uiWard = document.getElementById('ui_ward_input');
    if (uiWard) {
        uiWard.focus();
    }
}


