/**
 * MGU Hospital HIMS — Nursing Management System Frontend Logic
 */

let currentSelectedPatient = null;
let allIpdPatients = [];
let wardChartInstance = null;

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
    else if (viewId === 'patientsView') loadIpdPatients();
    else if (viewId === 'assessmentsView') loadAssessments();
    else if (viewId === 'vitalsView') loadVitals();
    else if (viewId === 'carePlansView') loadCarePlans();
    else if (viewId === 'tasksView') loadTasks();
    else if (viewId === 'medicineRequestsView') loadMedicineRequests();
    else if (viewId === 'shiftHandoverView') loadShiftHandovers();
    else if (viewId === 'reportsView') loadActivityReports();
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
// 1. DASHBOARD APIS
// ============================================================================
async function loadDashboardStats() {
    try {
        const res = await fetch('/api/nursing/dashboard/stats');
        const data = await res.json();
        if (data.success && data.stats) {
            const s = data.stats;
            document.getElementById('kpiTotalAdmitted').innerText = s.total_admitted_patients ?? 0;
            document.getElementById('kpiAssignedPatients').innerText = s.my_assigned_patients ?? 0;
            document.getElementById('kpiPendingAssessments').innerText = s.pending_assessments ?? 0;
            document.getElementById('kpiTodayAssessments').innerText = s.today_assessments ?? 0;
            document.getElementById('kpiPendingTasks').innerText = s.pending_nursing_tasks ?? 0;
            document.getElementById('kpiCompletedTasks').innerText = s.completed_nursing_tasks ?? 0;
            document.getElementById('kpiPendingMedRequests').innerText = s.pending_medicine_requests ?? 0;
            document.getElementById('kpiPendingDoctorReviews').innerText = s.pending_doctor_reviews ?? 0;
            document.getElementById('kpiRecentVitals').innerText = s.recent_patient_observations ?? 0;
        }

        // Load charts
        const chartRes = await fetch('/api/nursing/dashboard/charts');
        const chartData = await chartRes.json();
        if (chartData.success && chartData.charts) {
            renderWardChart(chartData.charts.ward_distribution || []);
        }

        // Load recent handovers into mini table
        const hoRes = await fetch('/api/nursing/handovers?limit=5');
        const hoData = await hoRes.json();
        const tbody = document.querySelector('#dashboardHandoverTable tbody');
        if (hoData.success && hoData.handovers && hoData.handovers.length > 0) {
            tbody.innerHTML = hoData.handovers.map(h => `
                <tr>
                    <td><strong>${h.handover_number}</strong></td>
                    <td>${h.handover_date}</td>
                    <td>${h.outgoing_shift}</td>
                    <td>${h.ward}</td>
                    <td><span class="badge ${h.status === 'Acknowledged' ? 'badge-success' : 'badge-warning'}">${h.status}</span></td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#64748b;">No handovers recorded yet</td></tr>';
        }
    } catch (e) {
        console.error("Dashboard Stats Error:", e);
    }
}

function renderWardChart(wardDist) {
    const ctx = document.getElementById('wardChart');
    if (!ctx) return;

    const labels = wardDist.map(w => w.ward || 'General');
    const counts = wardDist.map(w => w.patient_count || 0);

    if (wardChartInstance) wardChartInstance.destroy();

    wardChartInstance = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: labels.length ? labels : ['General Ward', 'ICU', 'Semi-Private'],
            datasets: [{
                data: counts.length ? counts : [15, 6, 8],
                backgroundColor: ['#0284c7', '#0ea5e9', '#38bdf8', '#7dd3fc', '#bae6fd', '#16a34a', '#f59e0b']
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'right' }
            }
        }
    });
}

// ============================================================================
// 2. INPATIENT MANAGEMENT
// ============================================================================
async function loadIpdPatients() {
    try {
        const tbody = document.getElementById('ipdPatientsTableBody');
        tbody.innerHTML = '<tr><td colspan="12" style="text-align:center; padding:15px;">Loading admitted patients...</td></tr>';

        const res = await fetch('/api/nursing/patients?limit=100');
        const data = await res.json();
        if (data.success && data.patients) {
            allIpdPatients = data.patients;
            populateFilterDropdowns(allIpdPatients);
            renderIpdPatientsTable(allIpdPatients);
        } else {
            tbody.innerHTML = '<tr><td colspan="12" style="text-align:center; color:#dc2626;">Failed to load patients</td></tr>';
        }
    } catch (e) {
        console.error("Load Patients Error:", e);
    }
}

function populateFilterDropdowns(patients) {
    const wardSelect = document.getElementById('patientWardFilter');
    const deptSelect = document.getElementById('patientDeptFilter');

    const wards = [...new Set(patients.map(p => p.ward).filter(Boolean))];
    const depts = [...new Set(patients.map(p => p.department).filter(Boolean))];

    wardSelect.innerHTML = '<option value="">All Wards</option>' + wards.map(w => `<option value="${w}">${w}</option>`).join('');
    deptSelect.innerHTML = '<option value="">All Departments</option>' + depts.map(d => `<option value="${d}">${d}</option>`).join('');
}

function filterPatients() {
    const search = document.getElementById('patientSearchInput').value.toLowerCase();
    const ward = document.getElementById('patientWardFilter').value;
    const dept = document.getElementById('patientDeptFilter').value;

    const filtered = allIpdPatients.filter(p => {
        const matchesSearch = !search ||
            (p.patient_name && p.patient_name.toLowerCase().includes(search)) ||
            (p.uhid && p.uhid.toLowerCase().includes(search)) ||
            (p.ipd_number && p.ipd_number.toLowerCase().includes(search));
        const matchesWard = !ward || p.ward === ward;
        const matchesDept = !dept || p.department === dept;
        return matchesSearch && matchesWard && matchesDept;
    });

    renderIpdPatientsTable(filtered);
}

function renderIpdPatientsTable(patients) {
    const tbody = document.getElementById('ipdPatientsTableBody');
    document.getElementById('patientRecordCount').innerText = `Showing ${patients.length} admitted patients`;

    if (!patients.length) {
        tbody.innerHTML = '<tr><td colspan="12" style="text-align:center; padding:20px; color:#64748b;">No admitted patients match your filter</td></tr>';
        return;
    }

    tbody.innerHTML = patients.map((p, idx) => `
        <tr>
            <td>${idx + 1}</td>
            <td><strong>${p.ipd_number}</strong></td>
            <td>${p.uhid}</td>
            <td><strong>${p.patient_name || 'N/A'}</strong></td>
            <td>${p.age || '--'} / ${p.gender || '--'}</td>
            <td>${p.department || '--'}</td>
            <td><span class="badge badge-info">${p.ward || 'General'}</span></td>
            <td><strong>${p.bed_number || '--'}</strong></td>
            <td>${p.admission_date || '--'}</td>
            <td>${p.attending_doctor || '--'}</td>
            <td><span class="badge badge-success">${p.admission_status || 'Admitted'}</span></td>
            <td>
                <div style="display:flex; gap:4px;">
                    <button class="btn-action" style="padding:3px 7px; font-size:11px;" title="New Assessment" onclick="selectPatientForAssessment('${p.ipd_number}')"><i class="fas fa-clipboard-check"></i></button>
                    <button class="btn-action btn-danger" style="padding:3px 7px; font-size:11px;" title="Record Vitals" onclick="selectPatientForVitals('${p.ipd_number}')"><i class="fas fa-heartbeat"></i></button>
                    <button class="btn-action btn-secondary" style="padding:3px 7px; font-size:11px;" title="Create Task" onclick="selectPatientForTask('${p.ipd_number}')"><i class="fas fa-tasks"></i></button>
                    <button class="btn-action" style="background:#7e22ce; padding:3px 7px; font-size:11px;" title="Medicine Request" onclick="selectPatientForMedRequest('${p.ipd_number}')"><i class="fas fa-pills"></i></button>
                </div>
            </td>
        </tr>
    `).join('');
}

// Select patient shortcut
function getPatientByIpd(ipd) {
    return allIpdPatients.find(p => p.ipd_number === ipd);
}

// ============================================================================
// 3. NURSING ASSESSMENTS
// ============================================================================
function selectPatientForAssessment(ipd) {
    const pat = getPatientByIpd(ipd);
    if (!pat) return;
    currentSelectedPatient = pat;

    document.getElementById('asmPatName').innerText = pat.patient_name;
    document.getElementById('asmPatUHID').innerText = pat.uhid;
    document.getElementById('asmPatIPD').innerText = pat.ipd_number;
    document.getElementById('asmPatWard').innerText = `${pat.ward || ''} (Bed ${pat.bed_number || ''})`;

    document.getElementById('asmUHID').value = pat.uhid;
    document.getElementById('asmIPD').value = pat.ipd_number;
    document.getElementById('asmDoctor').value = pat.attending_doctor || '';
    document.getElementById('asmDept').value = pat.department || '';
    document.getElementById('asmDate').value = new Date().toISOString().split('T')[0];

    openModal('assessmentModal');
}

function openNewAssessmentModal() {
    if (allIpdPatients.length > 0 && !currentSelectedPatient) {
        selectPatientForAssessment(allIpdPatients[0].ipd_number);
    } else if (currentSelectedPatient) {
        selectPatientForAssessment(currentSelectedPatient.ipd_number);
    } else {
        showToast('Please load patients first', 'error');
    }
}

async function saveAssessment(status) {
    const uhid = document.getElementById('asmUHID').value;
    const ipd = document.getElementById('asmIPD').value;
    const chiefComplaint = document.getElementById('asmChiefComplaint').value.trim();

    if (!uhid || !ipd) {
        showToast('Please select a patient first', 'error');
        return;
    }
    if (!chiefComplaint) {
        showToast('Chief Complaints are required', 'error');
        document.getElementById('asmChiefComplaint').focus();
        return;
    }

    const payload = {
        uhid,
        ipd_number: ipd,
        assessment_type: document.getElementById('asmType').value,
        assessment_date: document.getElementById('asmDate').value,
        chief_complaint: chiefComplaint,
        relevant_nursing_history: document.getElementById('asmNursingHistory').value,
        pain_score: parseInt(document.getElementById('asmPain').value, 10) || 0,
        mobility_status: document.getElementById('asmMobility').value,
        fall_risk_assessment: document.getElementById('asmFallRisk').value,
        allergy_information: document.getElementById('asmAllergies').value,
        nutrition_notes: document.getElementById('asmNutrition').value,
        hydration_notes: document.getElementById('asmHydration').value,
        care_notes: document.getElementById('asmCareNotes').value,
        status: status,
        nurse_name: 'Duty Nurse',
        attending_doctor: document.getElementById('asmDoctor').value,
        department: document.getElementById('asmDept').value
    };

    try {
        const res = await fetch('/api/nursing/assessments', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const d = await res.json();
        if (d.success) {
            showToast(`Assessment ${d.assessment_no} ${status.toLowerCase()} successfully!`, 'success');
            closeModal('assessmentModal');
            document.getElementById('assessmentForm').reset();
            loadAssessments();
            loadDashboardStats();
        } else {
            showToast(`Failed: ${d.message}`, 'error');
        }
    } catch (e) {
        showToast(`Server error: ${e.message}`, 'error');
    }
}

async function loadAssessments() {
    try {
        const tbody = document.getElementById('assessmentsTableBody');
        tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;">Loading assessments...</td></tr>';

        const search = document.getElementById('assessmentSearchInput')?.value || '';
        const status = document.getElementById('assessmentStatusFilter')?.value || '';

        const url = `/api/nursing/assessments?search=${encodeURIComponent(search)}&status=${encodeURIComponent(status)}&limit=50`;
        const res = await fetch(url);
        const data = await res.json();

        if (data.success && data.assessments && data.assessments.length > 0) {
            tbody.innerHTML = data.assessments.map(a => `
                <tr>
                    <td><strong>${a.assessment_no}</strong></td>
                    <td>${a.patient_name || 'N/A'}</td>
                    <td>${a.uhid}</td>
                    <td>${a.ipd_number}</td>
                    <td>${a.assessment_date} ${a.assessment_time}</td>
                    <td>${a.chief_complaint?.substring(0, 30) || '--'}...</td>
                    <td><span class="badge ${a.pain_score > 6 ? 'badge-danger' : (a.pain_score > 3 ? 'badge-warning' : 'badge-success')}">${a.pain_score}/10</span></td>
                    <td><span class="badge ${a.fall_risk_assessment === 'High Risk' ? 'badge-danger' : 'badge-info'}">${a.fall_risk_assessment || 'Low'}</span></td>
                    <td>${a.nurse_name}</td>
                    <td><span class="badge ${a.status === 'Submitted' ? 'badge-success' : 'badge-warning'}">${a.status}</span></td>
                    <td>
                        <button class="btn-action btn-secondary" style="padding:2px 6px; font-size:11px;" onclick="printAssessment('${a.id}')"><i class="fas fa-print"></i></button>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; color:#64748b;">No nursing assessments found</td></tr>';
        }
    } catch (e) {
        console.error("Load Assessments Error:", e);
    }
}

function printAssessment(id) {
    window.print();
}

// ============================================================================
// 4. VITAL SIGNS MANAGEMENT
// ============================================================================
function selectPatientForVitals(ipd) {
    const pat = getPatientByIpd(ipd);
    if (!pat) return;
    currentSelectedPatient = pat;

    document.getElementById('vitPatName').innerText = pat.patient_name;
    document.getElementById('vitPatUHID').innerText = pat.uhid;
    document.getElementById('vitPatIPD').innerText = pat.ipd_number;

    document.getElementById('vitUHID').value = pat.uhid;
    document.getElementById('vitIPD').value = pat.ipd_number;

    openModal('vitalsModal');
}

function openNewVitalsModal() {
    if (allIpdPatients.length > 0 && !currentSelectedPatient) {
        selectPatientForVitals(allIpdPatients[0].ipd_number);
    } else if (currentSelectedPatient) {
        selectPatientForVitals(currentSelectedPatient.ipd_number);
    } else {
        showToast('Please load patients first', 'error');
    }
}

async function saveVitalSigns() {
    const uhid = document.getElementById('vitUHID').value;
    const ipd = document.getElementById('vitIPD').value;

    if (!uhid || !ipd) {
        showToast('Patient selection missing', 'error');
        return;
    }

    const payload = {
        uhid,
        ipd_number: ipd,
        blood_pressure_systolic: document.getElementById('vitSys').value,
        blood_pressure_diastolic: document.getElementById('vitDia').value,
        pulse_rate: document.getElementById('vitPulse').value,
        temperature: document.getElementById('vitTemp').value,
        respiratory_rate: document.getElementById('vitRR').value,
        spo2: document.getElementById('vitSpO2').value,
        blood_sugar: document.getElementById('vitSugar').value,
        weight_kg: document.getElementById('vitWeight').value,
        notes: document.getElementById('vitNotes').value,
        recorded_by: 'Duty Nurse'
    };

    try {
        const res = await fetch('/api/nursing/vital-signs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const d = await res.json();
        if (d.success) {
            if (d.is_abnormal) {
                showToast(`Saved! Clinical Alert: ${d.abnormal_flags}`, 'error');
            } else {
                showToast('Vital signs recorded successfully!', 'success');
            }
            closeModal('vitalsModal');
            document.getElementById('vitalsForm').reset();
            loadVitals();
            loadDashboardStats();
        } else {
            showToast(`Failed: ${d.message}`, 'error');
        }
    } catch (e) {
        showToast(`Server error: ${e.message}`, 'error');
    }
}

async function loadVitals() {
    try {
        const tbody = document.getElementById('vitalsTableBody');
        tbody.innerHTML = '<tr><td colspan="12" style="text-align:center;">Loading vital signs...</td></tr>';

        const search = document.getElementById('vitalsSearchInput')?.value || '';
        const isAbnormal = document.getElementById('vitalsAlertFilter')?.value || '';

        const url = `/api/nursing/vital-signs?search=${encodeURIComponent(search)}&is_abnormal=${encodeURIComponent(isAbnormal)}&limit=50`;
        const res = await fetch(url);
        const data = await res.json();

        if (data.success && data.vital_signs && data.vital_signs.length > 0) {
            tbody.innerHTML = data.vital_signs.map(v => `
                <tr style="${v.is_abnormal ? 'background:#fff1f2;' : ''}">
                    <td><strong>${v.recorded_date} ${v.recorded_time}</strong></td>
                    <td>${v.patient_name || 'N/A'}</td>
                    <td>${v.uhid}</td>
                    <td>${v.ipd_number}</td>
                    <td>${v.blood_pressure_systolic ?? '--'} / ${v.blood_pressure_diastolic ?? '--'}</td>
                    <td>${v.pulse_rate ? v.pulse_rate + ' bpm' : '--'}</td>
                    <td>${v.temperature ? v.temperature + ' °F' : '--'}</td>
                    <td><strong>${v.spo2 ? v.spo2 + '%' : '--'}</strong></td>
                    <td>${v.respiratory_rate ? v.respiratory_rate + '/min' : '--'}</td>
                    <td>${v.blood_sugar ? v.blood_sugar + ' mg/dL' : '--'}</td>
                    <td>${v.is_abnormal ? `<span class="badge badge-danger">${v.abnormal_flags}</span>` : '<span class="badge badge-success">Normal</span>'}</td>
                    <td>${v.recorded_by}</td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="12" style="text-align:center; color:#64748b;">No vital sign records found</td></tr>';
        }
    } catch (e) {
        console.error("Load Vitals Error:", e);
    }
}

// ============================================================================
// 5. NURSING CARE PLANS
// ============================================================================
function selectPatientForCarePlan(ipd) {
    const pat = getPatientByIpd(ipd);
    if (!pat) return;
    currentSelectedPatient = pat;

    document.getElementById('cpPatName').innerText = pat.patient_name;
    document.getElementById('cpPatUHID').innerText = pat.uhid;
    document.getElementById('cpPatIPD').innerText = pat.ipd_number;

    document.getElementById('cpUHID').value = pat.uhid;
    document.getElementById('cpIPD').value = pat.ipd_number;
    document.getElementById('cpStartDate').value = new Date().toISOString().split('T')[0];

    openModal('carePlanModal');
}

function openNewCarePlanModal() {
    if (allIpdPatients.length > 0 && !currentSelectedPatient) {
        selectPatientForCarePlan(allIpdPatients[0].ipd_number);
    } else if (currentSelectedPatient) {
        selectPatientForCarePlan(currentSelectedPatient.ipd_number);
    } else {
        showToast('Please load patients first', 'error');
    }
}

async function saveCarePlan() {
    const uhid = document.getElementById('cpUHID').value;
    const ipd = document.getElementById('cpIPD').value;
    const need = document.getElementById('cpNeed').value.trim();
    const goal = document.getElementById('cpGoal').value.trim();
    const intervention = document.getElementById('cpIntervention').value.trim();

    if (!need || !goal || !intervention) {
        showToast('Please fill all mandatory fields for Care Plan', 'error');
        return;
    }

    const payload = {
        uhid,
        ipd_number: ipd,
        nursing_need: need,
        goal: goal,
        planned_intervention: intervention,
        frequency: document.getElementById('cpFrequency').value,
        responsible_staff: 'Duty Nurse',
        start_date: document.getElementById('cpStartDate').value,
        review_date: document.getElementById('cpReviewDate').value,
        status: 'Active'
    };

    try {
        const res = await fetch('/api/nursing/care-plans', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const d = await res.json();
        if (d.success) {
            showToast('Care plan created successfully!', 'success');
            closeModal('carePlanModal');
            document.getElementById('carePlanForm').reset();
            loadCarePlans();
        } else {
            showToast(`Failed: ${d.message}`, 'error');
        }
    } catch (e) {
        showToast(`Server error: ${e.message}`, 'error');
    }
}

async function loadCarePlans() {
    try {
        const tbody = document.getElementById('carePlansTableBody');
        tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;">Loading care plans...</td></tr>';

        const res = await fetch('/api/nursing/care-plans?limit=50');
        const data = await res.json();

        if (data.success && data.care_plans && data.care_plans.length > 0) {
            tbody.innerHTML = data.care_plans.map(cp => `
                <tr>
                    <td><strong>${cp.care_plan_no}</strong></td>
                    <td>${cp.patient_name || 'N/A'}</td>
                    <td>${cp.uhid}</td>
                    <td>${cp.ipd_number}</td>
                    <td><strong>${cp.nursing_need}</strong></td>
                    <td>${cp.goal}</td>
                    <td>${cp.planned_intervention}</td>
                    <td>${cp.frequency}</td>
                    <td>${cp.start_date}</td>
                    <td><span class="badge ${cp.status === 'Active' ? 'badge-success' : 'badge-secondary'}">${cp.status}</span></td>
                    <td>
                        <button class="btn-action btn-success" style="padding:2px 6px; font-size:11px;" title="Achieve" onclick="updateCarePlanStatus(${cp.id}, 'Achieved')"><i class="fas fa-check"></i></button>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; color:#64748b;">No active care plans</td></tr>';
        }
    } catch (e) {
        console.error("Load Care Plans Error:", e);
    }
}

async function updateCarePlanStatus(id, newStatus) {
    try {
        const res = await fetch(`/api/nursing/care-plans/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: newStatus })
        });
        const d = await res.json();
        if (d.success) {
            showToast(`Care plan marked as ${newStatus}`, 'success');
            loadCarePlans();
        }
    } catch (e) {
        showToast(e.message, 'error');
    }
}

// ============================================================================
// 6. NURSING TASKS
// ============================================================================
function selectPatientForTask(ipd) {
    const pat = getPatientByIpd(ipd);
    if (!pat) return;
    currentSelectedPatient = pat;

    document.getElementById('tskPatName').innerText = pat.patient_name;
    document.getElementById('tskPatIPD').innerText = pat.ipd_number;
    document.getElementById('tskPatWardBed').innerText = `${pat.ward || ''} - Bed ${pat.bed_number || ''}`;

    document.getElementById('tskUHID').value = pat.uhid;
    document.getElementById('tskIPD').value = pat.ipd_number;
    document.getElementById('tskWard').value = pat.ward || '';
    document.getElementById('tskBed').value = pat.bed_number || '';

    const now = new Date();
    document.getElementById('tskDueDate').value = now.toISOString().split('T')[0];
    document.getElementById('tskDueTime').value = now.toTimeString().split(' ')[0].substring(0, 5);

    openModal('taskModal');
}

function openNewTaskModal() {
    if (allIpdPatients.length > 0 && !currentSelectedPatient) {
        selectPatientForTask(allIpdPatients[0].ipd_number);
    } else if (currentSelectedPatient) {
        selectPatientForTask(currentSelectedPatient.ipd_number);
    } else {
        showToast('Please load patients first', 'error');
    }
}

async function saveTask() {
    const uhid = document.getElementById('tskUHID').value;
    const ipd = document.getElementById('tskIPD').value;
    const desc = document.getElementById('tskDesc').value.trim();

    if (!desc) {
        showToast('Task description is required', 'error');
        return;
    }

    const payload = {
        uhid,
        ipd_number: ipd,
        ward: document.getElementById('tskWard').value,
        bed_number: document.getElementById('tskBed').value,
        task_type: document.getElementById('tskType').value,
        task_description: desc,
        priority: document.getElementById('tskPriority').value,
        due_date: document.getElementById('tskDueDate').value,
        due_time: document.getElementById('tskDueTime').value,
        assigned_nurse: document.getElementById('tskNurse').value || 'Duty Nurse'
    };

    try {
        const res = await fetch('/api/nursing/tasks', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const d = await res.json();
        if (d.success) {
            showToast('Nursing task created successfully!', 'success');
            closeModal('taskModal');
            document.getElementById('taskForm').reset();
            loadTasks();
            loadDashboardStats();
        } else {
            showToast(`Failed: ${d.message}`, 'error');
        }
    } catch (e) {
        showToast(`Server error: ${e.message}`, 'error');
    }
}

async function loadTasks() {
    try {
        const tbody = document.getElementById('tasksTableBody');
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;">Loading tasks...</td></tr>';

        const status = document.getElementById('taskStatusFilter')?.value || '';
        const url = `/api/nursing/tasks?status=${encodeURIComponent(status)}&limit=50`;
        const res = await fetch(url);
        const data = await res.json();

        if (data.success && data.tasks && data.tasks.length > 0) {
            tbody.innerHTML = data.tasks.map(t => `
                <tr>
                    <td><strong>${t.task_no}</strong></td>
                    <td>${t.patient_name || 'N/A'}</td>
                    <td>${t.ward || ''} - ${t.bed_number || ''}</td>
                    <td><strong>${t.task_type}</strong></td>
                    <td>${t.task_description}</td>
                    <td><span class="badge ${t.priority === 'Urgent' ? 'badge-danger' : (t.priority === 'High' ? 'badge-warning' : 'badge-info')}">${t.priority}</span></td>
                    <td>${t.due_date} ${t.due_time}</td>
                    <td>${t.assigned_nurse}</td>
                    <td><span class="badge ${t.status === 'Completed' ? 'badge-success' : (t.status === 'In Progress' ? 'badge-warning' : 'badge-info')}">${t.status}</span></td>
                    <td>
                        ${t.status !== 'Completed' ? `
                            <button class="btn-action btn-success" style="padding:2px 7px; font-size:11px;" title="Complete Task" onclick="updateTaskStatus(${t.id}, 'Completed')"><i class="fas fa-check"></i> Complete</button>
                        ` : '<span style="color:#16a34a; font-weight:600;"><i class="fas fa-check-double"></i> Done</span>'}
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#64748b;">No tasks found for this status</td></tr>';
        }
    } catch (e) {
        console.error("Load Tasks Error:", e);
    }
}

async function updateTaskStatus(id, newStatus) {
    try {
        const res = await fetch(`/api/nursing/tasks/${id}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: newStatus, completion_notes: 'Completed by Duty Nurse' })
        });
        const d = await res.json();
        if (d.success) {
            showToast(`Task marked as ${newStatus}`, 'success');
            loadTasks();
            loadDashboardStats();
        }
    } catch (e) {
        showToast(e.message, 'error');
    }
}

// ============================================================================
// 7. MEDICINE REQUEST MANAGEMENT
// ============================================================================
function selectPatientForMedRequest(ipd) {
    const pat = getPatientByIpd(ipd);
    if (!pat) return;
    currentSelectedPatient = pat;

    document.getElementById('medPatName').innerText = pat.patient_name;
    document.getElementById('medPatUHID').innerText = pat.uhid;
    document.getElementById('medPatIPD').innerText = pat.ipd_number;
    document.getElementById('medPatWard').innerText = `${pat.ward || ''} - Bed ${pat.bed_number || ''}`;

    // Reset table rows
    document.getElementById('medItemsTableBody').innerHTML = '';
    addMedRow(); // Add first default row

    openModal('medRequestModal');
}

function openNewMedRequestModal() {
    if (allIpdPatients.length > 0 && !currentSelectedPatient) {
        selectPatientForMedRequest(allIpdPatients[0].ipd_number);
    } else if (currentSelectedPatient) {
        selectPatientForMedRequest(currentSelectedPatient.ipd_number);
    } else {
        showToast('Please load patients first', 'error');
    }
}

function addMedRow(name = 'Paracetamol 500mg', strength = '500 mg', form = 'Tablet', qty = 10, inst = '1 Tablet TDS after food') {
    const tbody = document.getElementById('medItemsTableBody');
    const row = document.createElement('tr');
    row.innerHTML = `
        <td><input type="text" class="med-name" value="${name}" style="width:100%; padding:4px 6px;" placeholder="Medicine Name" required></td>
        <td><input type="text" class="med-strength" value="${strength}" style="width:100px; padding:4px 6px;"></td>
        <td>
            <select class="med-form" style="padding:4px 6px;">
                <option value="Tablet" ${form === 'Tablet' ? 'selected' : ''}>Tablet</option>
                <option value="Capsule" ${form === 'Capsule' ? 'selected' : ''}>Capsule</option>
                <option value="Injection" ${form === 'Injection' ? 'selected' : ''}>Injection</option>
                <option value="Syrup" ${form === 'Syrup' ? 'selected' : ''}>Syrup</option>
                <option value="IV Fluid" ${form === 'IV Fluid' ? 'selected' : ''}>IV Fluid</option>
            </select>
        </td>
        <td><input type="number" class="med-qty" value="${qty}" min="1" style="width:70px; padding:4px 6px;"></td>
        <td><input type="text" class="med-inst" value="${inst}" style="width:100%; padding:4px 6px;"></td>
        <td><button type="button" class="btn-action btn-danger" style="padding:2px 6px;" onclick="this.closest('tr').remove()"><i class="fas fa-trash"></i></button></td>
    `;
    tbody.appendChild(row);
}

async function saveMedicineRequest(status) {
    if (!currentSelectedPatient) {
        showToast('Please select a patient', 'error');
        return;
    }

    const rows = document.querySelectorAll('#medItemsTableBody tr');
    if (rows.length === 0) {
        showToast('At least one medicine item is required', 'error');
        return;
    }

    const items = [];
    rows.forEach(r => {
        const name = r.querySelector('.med-name').value.trim();
        if (name) {
            items.push({
                medicine_name: name,
                strength: r.querySelector('.med-strength').value.trim(),
                dosage_form: r.querySelector('.med-form').value,
                requested_quantity: parseInt(r.querySelector('.med-qty').value, 10) || 1,
                instructions: r.querySelector('.med-inst').value.trim()
            });
        }
    });

    if (items.length === 0) {
        showToast('Please enter medicine names', 'error');
        return;
    }

    const payload = {
        uhid: currentSelectedPatient.uhid,
        ipd_number: currentSelectedPatient.ipd_number,
        patient_name: currentSelectedPatient.patient_name,
        ward: currentSelectedPatient.ward || '',
        bed_number: currentSelectedPatient.bed_number || '',
        attending_doctor: currentSelectedPatient.attending_doctor || '',
        priority: document.getElementById('medReqPriority').value,
        reason_notes: document.getElementById('medReqReason').value,
        status: status,
        requested_by: 'Duty Nurse',
        items: items
    };

    try {
        const res = await fetch('/api/nursing/medicine-requests', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const d = await res.json();
        if (d.success) {
            showToast(`Medicine request ${d.request_number} ${status.toLowerCase()} successfully!`, 'success');
            closeModal('medRequestModal');
            loadMedicineRequests();
            loadDashboardStats();
        } else {
            showToast(`Failed: ${d.message}`, 'error');
        }
    } catch (e) {
        showToast(`Server error: ${e.message}`, 'error');
    }
}

async function loadMedicineRequests() {
    try {
        const tbody = document.getElementById('medicineRequestsTableBody');
        tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;">Loading medicine requests...</td></tr>';

        const res = await fetch('/api/nursing/medicine-requests?limit=50');
        const data = await res.json();

        if (data.success && data.requests && data.requests.length > 0) {
            tbody.innerHTML = data.requests.map(r => `
                <tr>
                    <td><strong>${r.request_number}</strong></td>
                    <td>${r.request_date}</td>
                    <td>${r.patient_name}</td>
                    <td>${r.uhid}</td>
                    <td>${r.ipd_number}</td>
                    <td>${r.ward || ''} - ${r.bed_number || ''}</td>
                    <td><span class="badge badge-info">${r.item_count || 1} Meds</span></td>
                    <td><span class="badge ${r.priority === 'STAT' ? 'badge-danger' : (r.priority === 'Urgent' ? 'badge-warning' : 'badge-info')}">${r.priority}</span></td>
                    <td><span class="badge ${r.status === 'Approved' ? 'badge-success' : (r.status === 'Rejected' ? 'badge-danger' : 'badge-warning')}">${r.status}</span></td>
                    <td>${r.approved_by || '--'}</td>
                    <td>
                        <button class="btn-action btn-secondary" style="padding:2px 7px; font-size:11px;" onclick="viewMedRequestDetail('${r.id}')"><i class="fas fa-eye"></i> View</button>
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; color:#64748b;">No medicine requests found</td></tr>';
        }
    } catch (e) {
        console.error("Load Med Requests Error:", e);
    }
}

async function viewMedRequestDetail(id) {
    try {
        const res = await fetch(`/api/nursing/medicine-requests/${id}`);
        const d = await res.json();
        if (d.success && d.request) {
            const req = d.request;
            let medList = (req.items || []).map(i => `• ${i.medicine_name} (${i.strength || ''}) - Qty: ${i.requested_quantity} - ${i.instructions || ''}`).join('\n');
            alert(`MEDICINE REQUEST: ${req.request_number}\nPatient: ${req.patient_name} (${req.uhid})\nWard/Bed: ${req.ward} - ${req.bed_number}\nStatus: ${req.status}\nDoctor: ${req.approved_by || 'Awaiting Review'}\n\nMedicines:\n${medList}`);
        }
    } catch (e) {
        showToast(e.message, 'error');
    }
}

// ============================================================================
// 8. SHIFT HANDOVER
// ============================================================================
function openNewHandoverModal() {
    document.getElementById('hoDate').value = new Date().toISOString().split('T')[0];
    document.getElementById('hoPatCount').value = allIpdPatients.length;
    openModal('handoverModal');
}

async function saveShiftHandover() {
    const payload = {
        handover_date: document.getElementById('hoDate').value,
        ward: document.getElementById('hoWard').value,
        outgoing_shift: document.getElementById('hoOutShift').value,
        incoming_shift: document.getElementById('hoInShift').value,
        patient_count: parseInt(document.getElementById('hoPatCount').value, 10) || 0,
        critical_patients_count: parseInt(document.getElementById('hoCritCount').value, 10) || 0,
        general_observations: document.getElementById('hoObservations').value,
        pending_tasks_summary: document.getElementById('hoTasks').value,
        pending_reviews_summary: document.getElementById('hoReviews').value,
        handed_over_by: 'Duty Nurse'
    };

    if (!payload.general_observations) {
        showToast('General observations are required', 'error');
        return;
    }

    try {
        const res = await fetch('/api/nursing/handovers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const d = await res.json();
        if (d.success) {
            showToast(`Shift handover ${d.handover_number} submitted!`, 'success');
            closeModal('handoverModal');
            document.getElementById('handoverForm').reset();
            loadShiftHandovers();
            loadDashboardStats();
        } else {
            showToast(`Failed: ${d.message}`, 'error');
        }
    } catch (e) {
        showToast(`Server error: ${e.message}`, 'error');
    }
}

async function loadShiftHandovers() {
    try {
        const tbody = document.getElementById('shiftHandoversTableBody');
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;">Loading shift handovers...</td></tr>';

        const res = await fetch('/api/nursing/handovers?limit=50');
        const data = await res.json();

        if (data.success && data.handovers && data.handovers.length > 0) {
            tbody.innerHTML = data.handovers.map(h => `
                <tr>
                    <td><strong>${h.handover_number}</strong></td>
                    <td>${h.handover_date}</td>
                    <td>${h.ward}</td>
                    <td>${h.outgoing_shift}</td>
                    <td>${h.incoming_shift}</td>
                    <td>${h.patient_count} / <strong style="color:#dc2626;">${h.critical_patients_count}</strong></td>
                    <td>${h.handed_over_by}</td>
                    <td>${h.received_by || '--'}</td>
                    <td><span class="badge ${h.status === 'Acknowledged' ? 'badge-success' : 'badge-warning'}">${h.status}</span></td>
                    <td>
                        ${h.status !== 'Acknowledged' ? `
                            <button class="btn-action btn-success" style="padding:2px 7px; font-size:11px;" onclick="acknowledgeHandover(${h.id})"><i class="fas fa-check"></i> Acknowledge</button>
                        ` : '<span style="color:#16a34a; font-weight:600;"><i class="fas fa-check-circle"></i> Confirmed</span>'}
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#64748b;">No shift handovers found</td></tr>';
        }
    } catch (e) {
        console.error("Load Handovers Error:", e);
    }
}

async function acknowledgeHandover(id) {
    try {
        const res = await fetch(`/api/nursing/handovers/${id}/acknowledge`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ received_by: 'Incoming Nurse' })
        });
        const d = await res.json();
        if (d.success) {
            showToast('Handover acknowledged successfully!', 'success');
            loadShiftHandovers();
            loadDashboardStats();
        }
    } catch (e) {
        showToast(e.message, 'error');
    }
}

// ============================================================================
// 9. REPORTS
// ============================================================================
async function loadActivityReports() {
    try {
        const tbody = document.getElementById('activityReportTableBody');
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;">Loading activity report...</td></tr>';

        const res = await fetch('/api/nursing/reports/activity');
        const data = await res.json();

        if (data.success && data.activities && data.activities.length > 0) {
            tbody.innerHTML = data.activities.map(a => `
                <tr>
                    <td><span class="badge badge-info">${a.activity_type}</span></td>
                    <td><strong>${a.ref_no}</strong></td>
                    <td>${a.activity_date}</td>
                    <td>${a.staff_name}</td>
                    <td>${a.ipd_number}</td>
                    <td><span class="badge ${a.status === 'Submitted' || a.status === 'Completed' ? 'badge-success' : 'badge-warning'}">${a.status}</span></td>
                    <td>${a.summary}</td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b;">No activity recorded yet</td></tr>';
        }
    } catch (e) {
        console.error("Load Reports Error:", e);
    }
}

// Auto Initialize
document.addEventListener('DOMContentLoaded', () => {
    loadDashboardStats();
    loadIpdPatients();
});
