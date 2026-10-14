/**
 * MGU Hospital HIMS — Doctor Management System Frontend Logic
 */

let currentSelectedOpd = null;
let currentSelectedIpd = null;
let currentReviewingReqId = null;
let deptChartInstance = null;
let rxChartInstance = null;

// Clock Display
function updateClock() {
    const el = document.getElementById('liveClockDisplay');
    if (el) {
        const now = new Date();
        el.innerText = now.toLocaleString('en-IN', {
            day: '2-digit', month: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
        });
    }
}
setInterval(updateClock, 1000);
updateClock();

// Toast Notifications
function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    let icon = 'info-circle';
    if (type === 'success') icon = 'check-circle';
    if (type === 'error') icon = 'exclamation-circle';
    toast.innerHTML = `<i class="fas fa-${icon}"></i> <span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

// Navigation Tabs
function switchTab(viewId) {
    document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-tab-btn').forEach(b => b.classList.remove('active'));

    const targetView = document.getElementById(viewId);
    if (targetView) targetView.classList.add('active');

    const btn = Array.from(document.querySelectorAll('.nav-tab-btn')).find(b => b.getAttribute('onclick')?.includes(viewId));
    if (btn) btn.classList.add('active');

    // Trigger data fetch based on tab
    if (viewId === 'dashboardView') loadDashboardStats();
    else if (viewId === 'opdQueueView') loadOpdPatients();
    else if (viewId === 'ipdPatientsView') loadIpdPatients();
    else if (viewId === 'consultationsView') loadConsultations();
    else if (viewId === 'prescriptionsView') loadPrescriptions();
    else if (viewId === 'nursingRequestsView') loadDoctorNursingRequests();
    else if (viewId === 'followUpsView') loadFollowUps();
    else if (viewId === 'reportsView') loadDoctorReports();
}

// Modal Helpers
function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'flex';
}
function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
}

// ============================================================================
// 1. DOCTOR DASHBOARD APIS
// ============================================================================
async function loadDashboardStats() {
    try {
        const res = await fetch('/api/doctor/dashboard/stats');
        const data = await res.json();
        if (data.success && data.stats) {
            const s = data.stats;
            document.getElementById('kpiTodayOpd').innerText = s.today_opd_patients ?? 0;
            document.getElementById('kpiMyConsultations').innerText = s.my_opd_consultations ?? 0;
            document.getElementById('kpiPendingConsultations').innerText = s.pending_consultations ?? 0;
            document.getElementById('kpiCurrentIpd').innerText = s.current_ipd_patients ?? 0;
            document.getElementById('kpiPendingReviews').innerText = s.pending_patient_reviews ?? 0;
            document.getElementById('kpiTodayRounds').innerText = s.today_ipd_rounds ?? 0;
            document.getElementById('kpiDraftRx').innerText = s.draft_prescriptions ?? 0;
            document.getElementById('kpiSubmittedRx').innerText = s.submitted_prescriptions ?? 0;
            document.getElementById('kpiPendingNurseReq').innerText = s.pending_nurse_requests ?? 0;
            document.getElementById('kpiCompletedConsultations').innerText = s.completed_consultations ?? 0;
        }

        // Load charts
        const chartRes = await fetch('/api/doctor/dashboard/charts');
        const chartData = await chartRes.json();
        if (chartData.success && chartData.charts) {
            renderDeptChart(chartData.charts.department_distribution || []);
            renderRxChart(chartData.charts.prescription_distribution || []);
        }
    } catch (e) {
        console.error("Dashboard Stats Error:", e);
    }
}

function renderDeptChart(deptDist) {
    const ctx = document.getElementById('deptChart');
    if (!ctx) return;

    const labels = deptDist.map(d => d.department);
    const data = deptDist.map(d => d.patient_count);

    if (deptChartInstance) deptChartInstance.destroy();

    deptChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels.length ? labels : ['General Medicine', 'Orthopaedics', 'Paediatrics'],
            datasets: [{
                label: 'Patients',
                data: data.length ? data : [120, 85, 45],
                backgroundColor: '#16a34a',
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: { y: { beginAtZero: true } }
        }
    });
}

function renderRxChart(rxDist) {
    const ctx = document.getElementById('rxChart');
    if (!ctx) return;

    const labels = rxDist.map(r => r.status);
    const data = rxDist.map(r => r.count);

    if (rxChartInstance) rxChartInstance.destroy();

    rxChartInstance = new Chart(ctx, {
        type: 'pie',
        data: {
            labels: labels.length ? labels : ['Submitted', 'Draft', 'Cancelled'],
            datasets: [{
                data: data.length ? data : [10, 2, 1],
                backgroundColor: ['#16a34a', '#f59e0b', '#dc2626']
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false
        }
    });
}

// ============================================================================
// 2. OPD PATIENT QUEUE
// ============================================================================
async function loadOpdPatients() {
    try {
        const tbody = document.getElementById('opdQueueTableBody');
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:15px;">Loading OPD queue...</td></tr>';

        const search = document.getElementById('opdSearchInput')?.value || '';
        const dept = document.getElementById('opdDeptFilter')?.value || '';
        const status = document.getElementById('opdStatusFilter')?.value || '';

        const url = `/api/doctor/patients/opd?search=${encodeURIComponent(search)}&department_id=${encodeURIComponent(dept)}&consultation_status=${encodeURIComponent(status)}&limit=50`;
        const res = await fetch(url);
        const data = await res.json();

        if (data.success && data.patients && data.patients.length > 0) {
            tbody.innerHTML = data.patients.map(p => `
                <tr>
                    <td><strong>${p.opd_number}</strong></td>
                    <td>${p.uhid}</td>
                    <td><strong>${p.patient_name}</strong></td>
                    <td>${p.age || '--'} / ${p.gender || '--'}</td>
                    <td>${p.phone || '--'}</td>
                    <td>${p.visit_date} ${p.visit_time || ''}</td>
                    <td>${p.department_name || '--'}</td>
                    <td>${p.doctor_name || '--'}</td>
                    <td>
                        <span class="badge ${p.consultation_status === 'Completed' ? 'badge-success' : 'badge-warning'}">
                            ${p.consultation_status}
                        </span>
                    </td>
                    <td>
                        <div style="display:flex; gap:4px;">
                            <button class="btn-action" style="padding:3px 7px; font-size:11px;" title="Start Consultation" onclick="selectOpdForConsultation('${p.opd_number}', '${p.uhid}', '${escapeHtml(p.patient_name)}', '${p.department_name || ''}')">
                                <i class="fas fa-stethoscope"></i> Consult
                            </button>
                            <button class="btn-action btn-blue" style="padding:3px 7px; font-size:11px;" title="Prescribe" onclick="selectOpdForPrescription('${p.opd_number}', '${p.uhid}', '${escapeHtml(p.patient_name)}')">
                                <i class="fas fa-prescription"></i> Rx
                            </button>
                        </div>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#64748b;">No OPD patients found matching filter</td></tr>';
        }
    } catch (e) {
        console.error("Load OPD Patients Error:", e);
    }
}

function escapeHtml(text) {
    if (!text) return '';
    return text.replace(/'/g, "\\'");
}

// ============================================================================
// 3. IPD INPATIENTS & DAILY ROUNDS
// ============================================================================
async function loadIpdPatients() {
    try {
        const tbody = document.getElementById('ipdPatientsTableBody');
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:15px;">Loading IPD patients...</td></tr>';

        const search = document.getElementById('ipdSearchInput')?.value || '';
        const ward = document.getElementById('ipdWardFilter')?.value || '';

        const url = `/api/doctor/patients/ipd?search=${encodeURIComponent(search)}&ward=${encodeURIComponent(ward)}&limit=50`;
        const res = await fetch(url);
        const data = await res.json();

        if (data.success && data.patients && data.patients.length > 0) {
            tbody.innerHTML = data.patients.map(p => `
                <tr>
                    <td><strong>${p.ipd_number}</strong></td>
                    <td>${p.uhid}</td>
                    <td><strong>${p.patient_name}</strong></td>
                    <td>${p.age || '--'} / ${p.gender || '--'}</td>
                    <td><span class="badge badge-info">${p.ward || 'General'}</span></td>
                    <td><strong>${p.bed_number || '--'}</strong></td>
                    <td>${p.admission_date}</td>
                    <td>
                        <span class="badge ${p.latest_clinical_status === 'Critical' ? 'badge-danger' : (p.latest_clinical_status === 'Serious' ? 'badge-warning' : 'badge-success')}">
                            ${p.latest_clinical_status || 'Stable'}
                        </span>
                    </td>
                    <td>
                        ${p.discharge_advice_status === 'ISSUED'
                            ? `<span class="badge badge-warning" style="font-size:10.5px; background:#fef3c7; color:#b45309; border:1px solid #fde68a;" title="Advice #${p.discharge_advice_no || ''}"><i class="fas fa-file-signature"></i> Advice Issued</span>`
                            : (p.discharge_summary_status && p.discharge_summary_status !== 'None'
                                ? `<span class="badge badge-info" style="font-size:10.5px;"><i class="fas fa-file-alt"></i> ${p.discharge_summary_status}</span>`
                                : `<span class="badge badge-secondary" style="font-size:10.5px; color:#64748b;">Not Issued</span>`
                              )
                        }
                    </td>
                    <td>
                        <div style="display:flex; gap:4px;">
                            <button class="btn-action" style="padding:3px 7px; font-size:11px;" title="Daily Round" onclick="selectIpdForRound('${p.ipd_number}', '${p.uhid}', '${escapeHtml(p.patient_name)}', '${p.ward || ''}', '${p.bed_number || ''}')">
                                <i class="fas fa-notes-medical"></i> Round
                            </button>
                            <button class="btn-action btn-blue" style="padding:3px 7px; font-size:11px;" title="Prescribe" onclick="selectIpdForPrescription('${p.ipd_number}', '${p.uhid}', '${escapeHtml(p.patient_name)}')">
                                <i class="fas fa-prescription"></i> Rx
                            </button>
                            <button class="btn-action btn-purple" style="padding:3px 7px; font-size:11px; background:#8b5cf6; color:white; border-color:#8b5cf6;" title="Discharge Summary & Advice" onclick="openDoctorDischargeSummaryModal('${p.ipd_number}', '${p.uhid}', '${p.doctor_id || ''}', '${escapeHtml(p.doctor_name || '')}')">
                                <i class="fas fa-file-medical-alt"></i> Discharge
                            </button>
                        </div>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#64748b;">No admitted patients found</td></tr>';
        }
    } catch (e) {
        console.error("Load IPD Patients Error:", e);
    }
}

// ============================================================================
// 4. OPD CONSULTATION WORKFLOW
// ============================================================================
function selectOpdForConsultation(opdNo, uhid, patientName, deptName) {
    document.getElementById('conPatName').innerText = patientName;
    document.getElementById('conPatUHID').innerText = uhid;
    document.getElementById('conPatOPD').innerText = opdNo;
    document.getElementById('conPatDept').innerText = deptName || 'General Medicine';

    document.getElementById('conUHID').value = uhid;
    document.getElementById('conOPD').value = opdNo;

    openModal('consultationModal');
}

async function saveConsultation(status) {
    const uhid = document.getElementById('conUHID').value;
    const opd = document.getElementById('conOPD').value;
    const complaint = document.getElementById('conChiefComplaint').value.trim();
    const diagnosis = document.getElementById('conDiagnosis').value.trim();

    if (!complaint) {
        showToast('Chief Complaints are required', 'error');
        document.getElementById('conChiefComplaint').focus();
        return;
    }
    if (!diagnosis) {
        showToast('Diagnosis Description is required', 'error');
        document.getElementById('conDiagnosis').focus();
        return;
    }

    const payload = {
        uhid,
        opd_number: opd,
        patient_type: 'OPD',
        doctor_id: parseInt(document.getElementById('conDoctorId').value, 10) || 1,
        doctor_name: document.getElementById('conDoctorName').value,
        department_name: document.getElementById('conPatDept').innerText,
        chief_complaint: complaint,
        history_present_illness: document.getElementById('conHPI').value,
        past_medical_history: document.getElementById('conPastHistory').value,
        allergies: document.getElementById('conAllergies').value,
        clinical_examination: document.getElementById('conExam').value,
        vitals_review: document.getElementById('conVitals').value,
        diagnosis_description: diagnosis,
        diagnosis_code: document.getElementById('conDiagCode').value,
        treatment_plan: document.getElementById('conTreatment').value,
        investigation_advice: document.getElementById('conInvestigation').value,
        doctor_advice: document.getElementById('conAdvice').value,
        follow_up_date: document.getElementById('conFollowUpDate').value,
        status: status
    };

    try {
        const res = await fetch('/api/doctor/consultations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const d = await res.json();
        if (d.success) {
            showToast(`Consultation ${d.consultation_no} ${status.toLowerCase()} successfully!`, 'success');
            closeModal('consultationModal');
            document.getElementById('consultationForm').reset();
            loadOpdPatients();
            loadDashboardStats();
            loadConsultations();
        } else {
            showToast(`Failed: ${d.message}`, 'error');
        }
    } catch (e) {
        showToast(`Server error: ${e.message}`, 'error');
    }
}

async function loadConsultations() {
    try {
        const tbody = document.getElementById('consultationsTableBody');
        tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;">Loading consultations...</td></tr>';

        const search = document.getElementById('conSearchInput')?.value || '';
        const url = `/api/doctor/consultations?search=${encodeURIComponent(search)}&limit=50`;
        const res = await fetch(url);
        const data = await res.json();

        if (data.success && data.consultations && data.consultations.length > 0) {
            tbody.innerHTML = data.consultations.map(c => `
                <tr>
                    <td><strong>${c.consultation_no}</strong></td>
                    <td>${c.consultation_date} ${c.consultation_time}</td>
                    <td>${c.patient_name}</td>
                    <td>${c.uhid}</td>
                    <td><span class="badge badge-info">${c.patient_type}</span></td>
                    <td><strong>${c.diagnosis_description}</strong></td>
                    <td>${c.chief_complaint?.substring(0, 30) || ''}...</td>
                    <td>${c.treatment_plan?.substring(0, 30) || ''}...</td>
                    <td>${c.doctor_name}</td>
                    <td><span class="badge badge-success">${c.status}</span></td>
                    <td>
                        <button class="btn-action btn-secondary" style="padding:2px 6px; font-size:11px;" onclick="window.print()"><i class="fas fa-print"></i></button>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; color:#64748b;">No consultations recorded yet</td></tr>';
        }
    } catch (e) {
        console.error("Load Consultations Error:", e);
    }
}

// ============================================================================
// 5. IPD DAILY ROUNDS WORKFLOW
// ============================================================================
function selectIpdForRound(ipdNo, uhid, patientName, ward, bed) {
    document.getElementById('rndPatName').innerText = patientName;
    document.getElementById('rndPatUHID').innerText = uhid;
    document.getElementById('rndPatIPD').innerText = ipdNo;
    document.getElementById('rndPatWardBed').innerText = `${ward} - Bed ${bed}`;

    document.getElementById('rndUHID').value = uhid;
    document.getElementById('rndIPD').value = ipdNo;
    document.getElementById('rndWard').value = ward;
    document.getElementById('rndBed').value = bed;
    document.getElementById('rndDate').value = new Date().toISOString().split('T')[0];

    openModal('roundModal');
}

async function saveRoundNote() {
    const uhid = document.getElementById('rndUHID').value;
    const ipd = document.getElementById('rndIPD').value;
    const assessment = document.getElementById('rndAssessment').value.trim();

    if (!assessment) {
        showToast('Clinical Assessment is required', 'error');
        document.getElementById('rndAssessment').focus();
        return;
    }

    const payload = {
        uhid,
        ipd_number: ipd,
        doctor_id: 1,
        doctor_name: 'Dr. Consultant',
        clinical_status: document.getElementById('rndClinicalStatus').value,
        round_date: document.getElementById('rndDate').value,
        subjective_findings: document.getElementById('rndSubjective').value,
        objective_findings: document.getElementById('rndObjective').value,
        assessment_diagnosis: assessment,
        treatment_plan: document.getElementById('rndPlan').value,
        instructions_for_nurse: document.getElementById('rndNurseInstructions').value,
        ward: document.getElementById('rndWard').value,
        bed_number: document.getElementById('rndBed').value,
        status: 'Submitted'
    };

    try {
        const res = await fetch('/api/doctor/progress-notes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const d = await res.json();
        if (d.success) {
            showToast(`Daily round note ${d.round_no} recorded!`, 'success');
            closeModal('roundModal');
            document.getElementById('roundForm').reset();
            loadIpdPatients();
            loadDashboardStats();
        } else {
            showToast(`Failed: ${d.message}`, 'error');
        }
    } catch (e) {
        showToast(`Server error: ${e.message}`, 'error');
    }
}

// ============================================================================
// 6. DOCTOR PRESCRIPTION WORKFLOW
// ============================================================================
function selectOpdForPrescription(opdNo, uhid, patientName) {
    currentSelectedOpd = { opdNo, uhid, patientName };
    currentSelectedIpd = null;

    document.getElementById('rxPatName').innerText = patientName;
    document.getElementById('rxPatUHID').innerText = uhid;
    document.getElementById('rxPatEncounter').innerText = `OPD: ${opdNo}`;

    document.getElementById('rxItemsTableBody').innerHTML = '';
    addRxItemRow('Amoxicillin 500mg', 'Tablet', '1 Tab', 'Oral', 'TDS', '5 Days', 15, 'After meals');

    openModal('prescriptionModal');
}

function selectIpdForPrescription(ipdNo, uhid, patientName) {
    currentSelectedIpd = { ipdNo, uhid, patientName };
    currentSelectedOpd = null;

    document.getElementById('rxPatName').innerText = patientName;
    document.getElementById('rxPatUHID').innerText = uhid;
    document.getElementById('rxPatEncounter').innerText = `IPD: ${ipdNo}`;

    document.getElementById('rxItemsTableBody').innerHTML = '';
    addRxItemRow('Pantoprazole 40mg', 'Injection', '40 mg', 'IV', 'OD', '3 Days', 3, 'Slow IV push in morning');

    openModal('prescriptionModal');
}

function openNewPrescriptionModal() {
    if (!currentSelectedOpd && !currentSelectedIpd) {
        // Default to first OPD patient if none selected
        loadOpdPatients();
        showToast('Please select a patient from the OPD Queue or IPD list first', 'info');
        switchTab('opdQueueView');
        return;
    }
    openModal('prescriptionModal');
}

function addRxItemRow(name = '', form = 'Tablet', dose = '1 Tablet', route = 'Oral', freq = 'TDS', dur = '5 Days', qty = 10, inst = 'After food') {
    const tbody = document.getElementById('rxItemsTableBody');
    const row = document.createElement('tr');
    row.innerHTML = `
        <td><input type="text" class="rx-name" value="${name}" style="width:180px; padding:4px;" placeholder="Medicine Name" required></td>
        <td>
            <select class="rx-form" style="padding:4px;">
                <option value="Tablet" ${form === 'Tablet' ? 'selected' : ''}>Tablet</option>
                <option value="Capsule" ${form === 'Capsule' ? 'selected' : ''}>Capsule</option>
                <option value="Injection" ${form === 'Injection' ? 'selected' : ''}>Injection</option>
                <option value="Syrup" ${form === 'Syrup' ? 'selected' : ''}>Syrup</option>
                <option value="Inhalation" ${form === 'Inhalation' ? 'selected' : ''}>Inhalation</option>
            </select>
        </td>
        <td><input type="text" class="rx-dose" value="${dose}" style="width:75px; padding:4px;"></td>
        <td>
            <select class="rx-route" style="padding:4px;">
                <option value="Oral" ${route === 'Oral' ? 'selected' : ''}>Oral</option>
                <option value="IV" ${route === 'IV' ? 'selected' : ''}>IV</option>
                <option value="IM" ${route === 'IM' ? 'selected' : ''}>IM</option>
                <option value="SC" ${route === 'SC' ? 'selected' : ''}>SC</option>
                <option value="Topical" ${route === 'Topical' ? 'selected' : ''}>Topical</option>
            </select>
        </td>
        <td>
            <select class="rx-freq" style="padding:4px;">
                <option value="OD (Once Daily)" ${freq === 'OD' ? 'selected' : ''}>OD</option>
                <option value="BD (Twice Daily)" ${freq === 'BD' ? 'selected' : ''}>BD</option>
                <option value="TDS (Three Times Daily)" ${freq === 'TDS' ? 'selected' : ''}>TDS</option>
                <option value="QID (Four Times Daily)" ${freq === 'QID' ? 'selected' : ''}>QID</option>
                <option value="SOS (As needed)" ${freq === 'SOS' ? 'selected' : ''}>SOS</option>
                <option value="STAT (Immediately)" ${freq === 'STAT' ? 'selected' : ''}>STAT</option>
            </select>
        </td>
        <td><input type="text" class="rx-dur" value="${dur}" style="width:70px; padding:4px;"></td>
        <td><input type="number" class="rx-qty" value="${qty}" min="1" style="width:60px; padding:4px;"></td>
        <td><input type="text" class="rx-inst" value="${inst}" style="width:130px; padding:4px;"></td>
        <td><button type="button" class="btn-action btn-danger" style="padding:2px 6px;" onclick="this.closest('tr').remove()"><i class="fas fa-trash"></i></button></td>
    `;
    tbody.appendChild(row);
}

async function savePrescription(status) {
    const isOpd = !!currentSelectedOpd;
    const uhid = isOpd ? currentSelectedOpd.uhid : (currentSelectedIpd ? currentSelectedIpd.uhid : '');
    const patientName = isOpd ? currentSelectedOpd.patientName : (currentSelectedIpd ? currentSelectedIpd.patientName : '');
    const opdNo = isOpd ? currentSelectedOpd.opdNo : null;
    const ipdNo = !isOpd && currentSelectedIpd ? currentSelectedIpd.ipdNo : null;

    if (!uhid) {
        showToast('Please select a patient first', 'error');
        return;
    }

    const rows = document.querySelectorAll('#rxItemsTableBody tr');
    if (rows.length === 0) {
        showToast('At least one medicine must be prescribed', 'error');
        return;
    }

    const items = [];
    rows.forEach(r => {
        const name = r.querySelector('.rx-name').value.trim();
        if (name) {
            items.push({
                medicine_name: name,
                dosage_form: r.querySelector('.rx-form').value,
                dose: r.querySelector('.rx-dose').value,
                route: r.querySelector('.rx-route').value,
                frequency: r.querySelector('.rx-freq').value,
                duration: r.querySelector('.rx-dur').value,
                quantity: parseInt(r.querySelector('.rx-qty').value, 10) || 1,
                special_instructions: r.querySelector('.rx-inst').value
            });
        }
    });

    if (items.length === 0) {
        showToast('Please specify medicine names', 'error');
        return;
    }

    const payload = {
        encounter_type: isOpd ? 'OPD' : 'IPD',
        opd_number: opdNo,
        ipd_number: ipdNo,
        uhid: uhid,
        patient_name: patientName,
        doctor_id: 1,
        doctor_name: 'Dr. Consultant',
        diagnosis: document.getElementById('rxDiagnosis').value,
        advice_instructions: document.getElementById('rxAdvice').value,
        status: status,
        items: items
    };

    try {
        const res = await fetch('/api/doctor/prescriptions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const d = await res.json();
        if (d.success) {
            showToast(`Prescription ${d.prescription_number} ${status.toLowerCase()} successfully!`, 'success');
            closeModal('prescriptionModal');
            loadPrescriptions();
            loadDashboardStats();
        } else {
            showToast(`Failed: ${d.message}`, 'error');
        }
    } catch (e) {
        showToast(`Server error: ${e.message}`, 'error');
    }
}

async function loadPrescriptions() {
    try {
        const tbody = document.getElementById('prescriptionsTableBody');
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;">Loading prescriptions...</td></tr>';

        const search = document.getElementById('rxSearchInput')?.value || '';
        const status = document.getElementById('rxStatusFilter')?.value || '';

        const url = `/api/doctor/prescriptions?search=${encodeURIComponent(search)}&status=${encodeURIComponent(status)}&limit=50`;
        const res = await fetch(url);
        const data = await res.json();

        if (data.success && data.prescriptions && data.prescriptions.length > 0) {
            tbody.innerHTML = data.prescriptions.map(p => `
                <tr>
                    <td><strong>${p.prescription_number}</strong></td>
                    <td>${p.prescription_date}</td>
                    <td><strong>${p.patient_name}</strong></td>
                    <td>${p.uhid}</td>
                    <td><span class="badge badge-info">${p.encounter_type}</span></td>
                    <td>${p.doctor_name}</td>
                    <td>${p.diagnosis || '--'}</td>
                    <td><span class="badge badge-success">${p.item_count || 1} Meds</span></td>
                    <td><span class="badge ${p.status === 'Submitted' ? 'badge-success' : (p.status === 'Cancelled' ? 'badge-danger' : 'badge-warning')}">${p.status}</span></td>
                    <td>
                        <button class="btn-action btn-secondary" style="padding:2px 7px; font-size:11px;" onclick="viewPrescriptionDetail(${p.id})"><i class="fas fa-eye"></i> View</button>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#64748b;">No prescriptions found</td></tr>';
        }
    } catch (e) {
        console.error("Load Prescriptions Error:", e);
    }
}

async function viewPrescriptionDetail(id) {
    try {
        const res = await fetch(`/api/doctor/prescriptions/${id}`);
        const d = await res.json();
        if (d.success && d.prescription) {
            const rx = d.prescription;
            let medList = (rx.items || []).map(i => `• ${i.medicine_name} (${i.dosage_form}) - Dose: ${i.dose}, Route: ${i.route}, Freq: ${i.frequency}, Dur: ${i.duration}, Qty: ${i.quantity}\n  Instructions: ${i.special_instructions || 'None'}`).join('\n');
            alert(`PRESCRIPTION: ${rx.prescription_number}\nPatient: ${rx.patient_name} (${rx.uhid})\nDiagnosis: ${rx.diagnosis || 'None'}\nDoctor: ${rx.doctor_name}\n\nPrescribed Medicines:\n${medList}\n\nAdvice: ${rx.advice_instructions || 'None'}`);
        }
    } catch (e) {
        showToast(e.message, 'error');
    }
}

// ============================================================================
// 7. NURSING REQUEST REVIEW & APPROVAL WORKFLOW
// ============================================================================
async function loadDoctorNursingRequests() {
    try {
        const tbody = document.getElementById('nurseRequestsTableBody');
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;">Loading nursing requests...</td></tr>';

        const status = document.getElementById('nurseReqStatusFilter')?.value || '';
        const url = `/api/doctor/nursing-requests?status=${encodeURIComponent(status)}&limit=50`;
        const res = await fetch(url);
        const data = await res.json();

        if (data.success && data.requests && data.requests.length > 0) {
            tbody.innerHTML = data.requests.map(r => `
                <tr>
                    <td><strong>${r.request_number}</strong></td>
                    <td>${r.request_date}</td>
                    <td><strong>${r.patient_name}</strong></td>
                    <td>${r.ipd_number}</td>
                    <td>${r.ward || ''} - ${r.bed_number || ''}</td>
                    <td>${r.requested_by}</td>
                    <td><span class="badge badge-info">${r.item_count || 1} Meds</span></td>
                    <td><span class="badge ${r.priority === 'STAT' ? 'badge-danger' : (r.priority === 'Urgent' ? 'badge-warning' : 'badge-info')}">${r.priority}</span></td>
                    <td><span class="badge ${r.status === 'Approved' ? 'badge-success' : (r.status === 'Rejected' ? 'badge-danger' : 'badge-warning')}">${r.status}</span></td>
                    <td>
                        <button class="btn-action" style="padding:2px 8px; font-size:11px;" onclick="openNurseReqReviewModal(${r.id})">
                            <i class="fas fa-clipboard-check"></i> Review
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#64748b;">No nursing medicine requests awaiting review</td></tr>';
        }
    } catch (e) {
        console.error("Load Nurse Requests Error:", e);
    }
}

async function openNurseReqReviewModal(id) {
    try {
        currentReviewingReqId = id;
        const res = await fetch(`/api/doctor/nursing-requests/${id}`);
        const d = await res.json();
        if (d.success && d.request) {
            const req = d.request;
            document.getElementById('revReqNo').innerText = req.request_number;
            document.getElementById('revPatName').innerText = req.patient_name;
            document.getElementById('revUHID').innerText = req.uhid;
            document.getElementById('revWard').innerText = `${req.ward} - Bed ${req.bed_number}`;
            document.getElementById('revDoctorNotes').value = '';

            const listEl = document.getElementById('revMedicineList');
            if (req.items && req.items.length > 0) {
                listEl.innerHTML = req.items.map(i => `
                    <div style="padding:5px 0; border-bottom:1px solid #e2e8f0; display:flex; justify-content:space-between;">
                        <div>
                            <strong>${i.medicine_name}</strong> (${i.dosage_form} ${i.strength || ''})<br>
                            <span style="color:#64748b; font-size:12px;">Instructions: ${i.instructions || 'N/A'}</span>
                        </div>
                        <div style="font-weight:bold; color:#0284c7;">Qty: ${i.requested_quantity}</div>
                    </div>
                `).join('');
            } else {
                listEl.innerText = 'No medicine details found';
            }

            openModal('nurseReqReviewModal');
        }
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function submitNurseReqReview(action) {
    if (!currentReviewingReqId) return;

    const notes = document.getElementById('revDoctorNotes').value.trim();
    if ((action === 'Reject' || action === 'Clarification Requested') && !notes) {
        showToast(`Doctor notes are required when choosing ${action}`, 'error');
        document.getElementById('revDoctorNotes').focus();
        return;
    }

    const payload = {
        action: action,
        doctor_name: 'Dr. Consultant',
        doctor_id: 1,
        notes: notes || 'Clinically verified and authorized'
    };

    try {
        const res = await fetch(`/api/doctor/nursing-requests/${currentReviewingReqId}/review`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const d = await res.json();
        if (d.success) {
            showToast(`Request ${action === 'Approve' ? 'approved' : action.toLowerCase()} successfully!`, 'success');
            closeModal('nurseReqReviewModal');
            loadDoctorNursingRequests();
            loadDashboardStats();
        } else {
            showToast(`Failed: ${d.message}`, 'error');
        }
    } catch (e) {
        showToast(`Server error: ${e.message}`, 'error');
    }
}

// ============================================================================
// 8. PATIENT FOLLOW-UPS & REPORTS
// ============================================================================
async function loadFollowUps() {
    try {
        const tbody = document.getElementById('followUpsTableBody');
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;">Loading follow-ups...</td></tr>';

        const res = await fetch('/api/doctor/follow-ups');
        const data = await res.json();

        if (data.success && data.follow_ups && data.follow_ups.length > 0) {
            tbody.innerHTML = data.follow_ups.map(f => `
                <tr>
                    <td><strong>${f.patient_name || 'N/A'}</strong></td>
                    <td>${f.uhid}</td>
                    <td><strong>${f.follow_up_date}</strong></td>
                    <td>${f.doctor_name}</td>
                    <td>${f.instructions || '--'}</td>
                    <td><span class="badge ${f.status === 'Attended' ? 'badge-success' : 'badge-info'}">${f.status}</span></td>
                    <td>
                        <button class="btn-action btn-success" style="padding:2px 7px; font-size:11px;" onclick="updateFollowUpStatus(${f.id}, 'Attended')"><i class="fas fa-check"></i> Attended</button>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b;">No scheduled follow-ups found</td></tr>';
        }
    } catch (e) {
        console.error("Load Follow-ups Error:", e);
    }
}

async function updateFollowUpStatus(id, st) {
    try {
        const res = await fetch(`/api/doctor/follow-ups/${id}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: st })
        });
        const d = await res.json();
        if (d.success) {
            showToast(`Follow-up marked as ${st}`, 'success');
            loadFollowUps();
        }
    } catch (e) {
        showToast(e.message, 'error');
    }
}

async function loadDoctorReports() {
    try {
        const tbody = document.getElementById('activityReportTableBody');
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;">Loading doctor activity...</td></tr>';

        const res = await fetch('/api/doctor/reports/activity');
        const data = await res.json();

        if (data.success && data.activities && data.activities.length > 0) {
            tbody.innerHTML = data.activities.map(a => `
                <tr>
                    <td><strong>${a.doctor_name}</strong></td>
                    <td><span class="badge badge-info">${a.action}</span></td>
                    <td>${a.entity_type}</td>
                    <td>${a.reference_no}</td>
                    <td>${a.created_at}</td>
                    <td>${a.details}</td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:#64748b;">No doctor activity logged yet</td></tr>';
        }
    } catch (e) {
        console.error("Load Doctor Reports Error:", e);
    }
}

// Auto Initialize
document.addEventListener('DOMContentLoaded', () => {
    loadDashboardStats();
    loadOpdPatients();
});

// ============================================================================
// 10. DOCTOR IPD DISCHARGE SUMMARY & ADVICE INTEGRATION
// ============================================================================
function openDoctorDischargeSummaryModal(ipdNumber, uhid, doctorId, doctorName) {
    const modal = document.getElementById('doctorDischargeSummaryModal');
    const iframe = document.getElementById('doctorDischargeIframe');
    if (!modal || !iframe) return;

    let url = `/discharge_summary.html?ipd_number=${encodeURIComponent(ipdNumber)}&uhid=${encodeURIComponent(uhid)}`;
    if (doctorId) url += `&doctor_id=${encodeURIComponent(doctorId)}`;
    if (doctorName) url += `&doctor_name=${encodeURIComponent(doctorName)}`;

    iframe.src = url;
    modal.style.display = 'flex';
}

function closeDoctorDischargeSummaryModal() {
    const modal = document.getElementById('doctorDischargeSummaryModal');
    const iframe = document.getElementById('doctorDischargeIframe');
    if (modal) modal.style.display = 'none';
    if (iframe) iframe.src = 'about:blank';
    loadIpdPatients();
}

function printDoctorDischargeSummaryIframe() {
    const iframe = document.getElementById('doctorDischargeIframe');
    if (iframe && iframe.contentWindow) {
        iframe.contentWindow.print();
    }
}

window.addEventListener('message', (event) => {
    if (event.data && typeof event.data === 'object') {
        if (event.data.action === 'closeDischargeModal' || event.data.action === 'dischargeAdviceIssued' || event.data.action === 'dischargeSummaryUpdated') {
            closeDoctorDischargeSummaryModal();
            loadIpdPatients();
        }
    }
});
