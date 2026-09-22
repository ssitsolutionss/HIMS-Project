async function fetchPatientMLCReport() {
    if (fromDate > toDate) { alert("From Date cannot be greater than To Date."); return; }
        const res = await fetch(`/api/reports/opd/mlc-report?from_date=${fromDate}&to_date=${toDate}`);
async function fetchPatientDeathReport() {
    const fromDate = document.getElementById('pdw_from_date').value;
    const toDate = document.getElementById('pdw_to_date').value;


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
    document.getElementById('bulkEntryWindow').style.display = 'block';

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
}

function closeBulkEntryWindow() {
    if (automationRunning) {
        alert("Please stop automation before closing.");
        return;
    }
    document.getElementById('bulkEntryWindow').style.display = 'none';
}

async function populateBulkSummaryTables(departments) {
    const today = new Date().toISOString().split('T')[0];
    const tbodyLeft = document.getElementById('bulkSummaryBodyLeft');
    
    tbodyLeft.innerHTML = '';
    
    for (const dept of departments) {
        // Fetch specific units for this department
        let units = ['Unit-1'];
        try {
            const unitRes = await fetch(`/api/departments/${dept.id}/units`);
            const unitData = await unitRes.json();
            if (unitData.success && unitData.data.length > 0) {
                units = unitData.data;
            }
        } catch(e) {}
        
        let unitOptions = units.map(u => `<option value="${u}">${u}</option>`).join('');

        tbodyLeft.innerHTML += `
            <tr data-dept-id="${dept.id}" data-dept-name="${dept.name}">
                <td style="padding: 2px 5px; border: 1px solid #ccc;">${dept.name}</td>
                <td style="padding: 2px 5px; text-align: center; border: 1px solid #ccc;">
                    <select class="b-unit" style="width: 100%;">${unitOptions}</select>
                </td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="b-new-m" min="0" value="0" style="width: 50px; text-align: center;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="b-new-f" min="0" value="0" style="width: 50px; text-align: center;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="b-rev-m" min="0" value="0" style="width: 50px; text-align: center;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="number" class="b-rev-f" min="0" value="0" style="width: 50px; text-align: center;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="date" class="b-date-from" value="${today}" style="width: 80px;"></td>
                <td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="date" class="b-date-to" value="${today}" style="width: 80px;"></td>
            </tr>
        `;
    }
}

function fetchExistingOPDData() {
    const tbodyRight = document.getElementById('bulkExistingDataBody');
    tbodyRight.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 10px;">Loading...</td></tr>';
    
    const today = new Date().toISOString().split('T')[0];
    
    fetch(`/api/search_visits?from_date=${today}&to_date=${today}`)
        .then(r => r.json())
        .then(res => {
            if (res.success && res.data.length > 0) {
                tbodyRight.innerHTML = '';
                res.data.slice(0, 50).forEach((row, index) => {
                    tbodyRight.innerHTML += `
                        <tr style="background: #eaeaea; color: #666;">
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">${index + 1}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb;">${row.patient_name || 'N/A'}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">${row.uhid || 'N/A'}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">${row.age}/${row.gender}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb;">${row.department_name || row.department_id || 'N/A'}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">General</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">${row.visit_date ? row.visit_date.split('T')[0] : today}</td>
                        </tr>
                    `;
                });
            } else {
                tbodyRight.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 10px;">No recent records found.</td></tr>';
            }
        }).catch(e => {
            tbodyRight.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 10px;">Ready. (Data fetch error)</td></tr>';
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

    // We process the requirements sequentially since Revisit needs backend calls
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
        
        if (!unit) {
            alert(`Please select Unit for ${deptName}.`);
            hasValidationErrors = true;
            break;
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

        // Generate NEW patients (Local Synthetic)
        const generateNew = (count, gender) => {
            for (let i = 0; i < count; i++) {
                const tr = document.createElement('tr');
                tr.className = 'queue-row';
                tr.dataset.deptId = deptId;
                tr.dataset.visitType = 'NEW';
                tr.dataset.status = 'Pending';
                
                const randomId = Math.floor(Math.random() * 9000) + 1000;
                const patientName = `Auto ${gender === 'Male' ? 'M' : 'F'} ${randomId}`;
                const age = Math.floor(Math.random() * 60) + 18;

                tr.innerHTML = `
                    <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">${sno++}</td>
                    <td style="padding: 5px; text-align: left; border: 1px solid #ccc;" class="q-name">${patientName}</td>
                    <td style="padding: 5px; text-align: center; border: 1px solid #ccc;" class="q-age">${age}</td>
                    <td style="padding: 5px; text-align: center; border: 1px solid #ccc;" class="q-sex">${gender}</td>
                    <td style="padding: 5px; text-align: left; border: 1px solid #ccc;">
                        <span style="font-weight: bold;">${deptName}</span><br>
                        <span style="font-size: 10px; color: #555;">${unit}</span>
                        <input type="hidden" class="q-unit" value="${unit}">
                    </td>
                    <td style="padding: 5px; text-align: center; border: 1px solid #ccc; font-weight:bold; color:blue;">NEW</td>
                    <td style="padding: 5px; text-align: center; border: 1px solid #ccc;" class="q-uhid">Pending</td>
                    <td style="padding: 5px; text-align: center; border: 1px solid #ccc; font-weight: bold;" class="q-status">Pending</td>
                    <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">
                        <input type="checkbox" class="bp-select" checked onchange="checkIndeterminate()">
                    </td>
                `;
                bulkBody.appendChild(tr);
            }
        };

        generateNew(newM, 'Male');
        generateNew(newF, 'Female');

        // Generate REVISIT patients (Fetch Real)
        const fetchRevisit = async (count, gender) => {
            if(count === 0) return;
            try {
                const res = await fetch(`/api/bulk/eligible_revisits?department_id=${deptId}&unit=${unit}&from_date=${dateFrom}&to_date=${dateTo}&gender=${gender}&limit=${count}`);
                const data = await res.json();
                
                if (data.success) {
                    if (data.data.length < count) {
                        alert(`Only ${data.data.length} eligible ${gender} revisit patients are available for ${deptName} / ${unit} in the selected date range. Required: ${count}. Processing available ones...`);
                    }
                    data.data.forEach(p => {
                        const tr = document.createElement('tr');
                        tr.className = 'queue-row';
                        tr.dataset.deptId = deptId;
                        tr.dataset.visitType = 'REVISIT';
                        tr.dataset.status = 'Pending';
                        tr.dataset.realUhid = p.uhid;
                        
                        tr.innerHTML = `
                            <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">${sno++}</td>
                            <td style="padding: 5px; text-align: left; border: 1px solid #ccc;" class="q-name">${p.patient_name}</td>
                            <td style="padding: 5px; text-align: center; border: 1px solid #ccc;" class="q-age">${p.age}</td>
                            <td style="padding: 5px; text-align: center; border: 1px solid #ccc;" class="q-sex">${p.gender}</td>
                            <td style="padding: 5px; text-align: left; border: 1px solid #ccc;">
                                <span style="font-weight: bold;">${deptName}</span><br>
                                <span style="font-size: 10px; color: #555;">${unit}</span>
                                <input type="hidden" class="q-unit" value="${unit}">
                            </td>
                            <td style="padding: 5px; text-align: center; border: 1px solid #ccc; font-weight:bold; color:purple;">REVISIT</td>
                            <td style="padding: 5px; text-align: center; border: 1px solid #ccc;" class="q-uhid">${p.uhid}</td>
                            <td style="padding: 5px; text-align: center; border: 1px solid #ccc; font-weight: bold;" class="q-status">Pending</td>
                            <td style="padding: 5px; text-align: center; border: 1px solid #ccc;">
                                <input type="checkbox" class="bp-select" checked onchange="checkIndeterminate()">
                            </td>
                        `;
                        bulkBody.appendChild(tr);
                    });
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

    if (sno === 1) {
        alert('Please enter at least one patient count in the summary table before creating data.');
    } else {
        document.getElementById('bulkSelectAll').checked = true;
        updateProgress();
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
    
    document.getElementById('bulkProgressText').innerText = 
        `Automation ${automationRunning ? 'Running' : 'Ready'} | Processed: ${completed} / ${totalSelected} | Remaining: ${totalSelected - completed}`;
}

function startAutomation() {
    if (automationRunning) return;
    
    const rows = document.querySelectorAll('.queue-row');
    let queue = [];
    rows.forEach(row => {
        if (row.querySelector('.bp-select').checked && row.dataset.status === 'Pending') {
            queue.push(row);
        }
    });

    if (queue.length === 0) {
        alert("No pending selected records in the queue.");
        return;
    }

    automationRunning = true;
    automationStopRequested = false;
    document.getElementById('btnRunBulk').disabled = true;
    document.getElementById('btnStopBulk').disabled = false;
    
    // Lock inputs
    document.querySelectorAll('#bulkSummaryTableLeft input, #bulkSummaryTableLeft select').forEach(el => el.disabled = true);
    document.querySelectorAll('.bp-select').forEach(el => el.disabled = true);
    document.getElementById('bulkSelectAll').disabled = true;

    updateProgress();
    processNext(queue, 0);
}

function stopAutomation() {
    if (!automationRunning) return;
    automationStopRequested = true;
    document.getElementById('btnStopBulk').innerText = "Stopping...";
}

function resetQueue() {
    if (automationRunning) {
        alert("Cannot reset while automation is running.");
        return;
    }
    if(confirm("Are you sure you want to clear the generated OPD queue?")) {
        document.getElementById('bulkPatientBody').innerHTML = '';
        updateProgress();
        document.querySelectorAll('#bulkSummaryTableLeft input, #bulkSummaryTableLeft select').forEach(el => el.disabled = false);
        document.querySelectorAll('.bp-select').forEach(el => el.disabled = false);
        document.getElementById('bulkSelectAll').disabled = false;
    }
}

function unlockUI() {
    automationRunning = false;
    document.getElementById('btnRunBulk').disabled = false;
    document.getElementById('btnStopBulk').disabled = true;
    document.getElementById('btnStopBulk').innerHTML = '<i class="fa-solid fa-stop"></i> STOP';
    document.querySelectorAll('#bulkSummaryTableLeft input, #bulkSummaryTableLeft select').forEach(el => el.disabled = false);
    document.querySelectorAll('.bp-select').forEach(el => el.disabled = false);
    document.getElementById('bulkSelectAll').disabled = false;
    document.getElementById('bulkNextTimerText').innerText = "Next Registration In: --";
    updateProgress();
}

async function processNext(queue, index) {
    if (automationStopRequested) {
        alert("Automation Stopped.");
        unlockUI();
        return;
    }
    if (index >= queue.length) {
        alert("Automation Completed.");
        fetchExistingOPDData(); // refresh right panel
        unlockUI();
        return;
    }

    const row = queue[index];
    row.dataset.status = 'Processing';
    row.querySelector('.q-status').innerText = 'Processing...';
    row.querySelector('.q-status').style.color = 'orange';

    const isRevisit = row.dataset.visitType === 'REVISIT';
    
    // Use the existing register API. 
    // It accepts `uhid` and if it exists it creates an OPD revisit.
    const payload = {
        uhid: isRevisit ? row.dataset.realUhid : null,
        patient_type: 'General',
        source: 'General',
        name_title: row.querySelector('.q-sex').innerText === 'Male' ? 'MR.' : 'MS.',
        patient_name: row.querySelector('.q-name').innerText,
        gender: row.querySelector('.q-sex').innerText,
        city: 'Bhopal', 
        state: 'MADHYA PRADESH', 
        age: row.querySelector('.q-age').innerText,
        age_unit: 'Years',
        department_id: row.dataset.deptId,
        unit: row.querySelector('.q-unit').value,
        registration_fee: isRevisit ? '0' : '500',
        payment_mode: 'Cash'
    };

    try {
        const res = await fetch('/api/register_visit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const result = await res.json();
        if (result.success) {
            row.dataset.status = 'Completed';
            row.querySelector('.q-status').innerText = 'Completed';
            row.querySelector('.q-status').style.color = 'green';
            if (result.opd_number) row.querySelector('.q-uhid').innerText = result.uhid || (isRevisit ? row.dataset.realUhid : 'Done');
        } else {
            row.dataset.status = 'Failed';
            row.querySelector('.q-status').innerText = 'Failed';
            row.querySelector('.q-status').style.color = 'red';
        }
    } catch (e) {
        row.dataset.status = 'Failed';
        row.querySelector('.q-status').innerText = 'Failed';
        row.querySelector('.q-status').style.color = 'red';
    }

    updateProgress();

    if (index < queue.length - 1 && !automationStopRequested) {
        let timeLeft = 7;
        document.getElementById('bulkNextTimerText').innerText = `Next Registration In: 7s`;
        
        const countdownInt = setInterval(() => {
            timeLeft--;
            if(timeLeft > 0) {
                document.getElementById('bulkNextTimerText').innerText = `Next Registration In: ${timeLeft}s`;
            } else {
                clearInterval(countdownInt);
            }
        }, 1000);

        setTimeout(() => {
            clearInterval(countdownInt);
            processNext(queue, index + 1);
        }, 7500); // 7.5 seconds delay
    } else {
        processNext(queue, index + 1);
    }
}