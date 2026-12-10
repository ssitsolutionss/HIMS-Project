/**
 * MGU Hospital HIMS — Nursing Management System Frontend Logic
 */

let currentSelectedPatient = null;
let allIpdPatients = [];
let wardChartInstance = null;

// Dashboard Date & Live Updating State
let currentDashboardDate = null;
let dashboardIsHistorical = false;
let lastActiveDashboardDate = null;
let isDashboardFetching = false;
let dashboardPeriodicTimer = null;

// ============================================================================
// GLOBAL DATE FILTER STANDARDIZATION HELPERS (MGU Hospital Local Time)
// ============================================================================
function getHospitalLocalDate(d = new Date()) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function getHospitalLocalTime(d = new Date()) {
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const seconds = String(d.getSeconds()).padStart(2, '0');
    return `${hours}:${minutes}:${seconds}`;
}

// Global Display Date Formatter: YYYY-MM-DD -> DD-MM-YYYY
function formatDisplayDate(dateStr) {
    if (!dateStr) return '--';
    const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
        return `${match[3]}-${match[2]}-${match[1]}`;
    }
    return String(dateStr);
}

// Formats date + time to DD-MM-YYYY HH:mm
function formatDisplayDateTime(dateStr, timeStr = '') {
    if (!dateStr) return '--';
    const formattedDate = formatDisplayDate(dateStr);
    return timeStr ? `${formattedDate} ${timeStr}` : formattedDate;
}

// Local Date Formatting Helper (avoids UTC off-by-one errors)
function getLocalDateString(d = new Date()) {
    return getHospitalLocalDate(d);
}

function calculateDatePresetBounds(preset, isFutureModule = false) {
    const now = new Date();
    const todayStr = getHospitalLocalDate(now);
    if (!preset || preset === 'Today' || preset === 'All Dates') {
        return { from: todayStr, to: todayStr };
    } else if (preset === 'Tomorrow') {
        const tmr = new Date(now);
        tmr.setDate(tmr.getDate() + 1);
        return { from: getHospitalLocalDate(tmr), to: getHospitalLocalDate(tmr) };
    } else if (preset === 'Yesterday') {
        const y = new Date(now);
        y.setDate(y.getDate() - 1);
        const yStr = getHospitalLocalDate(y);
        return { from: yStr, to: yStr };
    } else if (preset === 'Next 7 Days') {
        const next7 = new Date(now);
        next7.setDate(next7.getDate() + 6);
        return { from: todayStr, to: getHospitalLocalDate(next7) };
    } else if (preset === 'Last 7 Days') {
        const past = new Date(now);
        past.setDate(past.getDate() - 6);
        return { from: getHospitalLocalDate(past), to: todayStr };
    } else if (preset === 'Last 30 Days') {
        const past = new Date(now);
        past.setDate(past.getDate() - 29);
        return { from: getHospitalLocalDate(past), to: todayStr };
    } else if (preset === 'Current Month') {
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        if (isFutureModule) {
            const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);
            return { from: getHospitalLocalDate(startOfMonth), to: getHospitalLocalDate(endOfMonth) };
        }
        return { from: getHospitalLocalDate(startOfMonth), to: todayStr };
    } else if (preset === 'Custom Date Range') {
        return { from: '', to: '' };
    }
    return { from: todayStr, to: todayStr };
}

function initNursingDateFilter(presetId, fromId, toId) {
    const presetEl = document.getElementById(presetId);
    const fromEl = document.getElementById(fromId);
    const toEl = document.getElementById(toId);
    const todayStr = getHospitalLocalDate(new Date());

    if (presetEl && (!presetEl.value || presetEl.value === 'All Dates')) {
        presetEl.value = 'Today';
    }
    if (fromEl && (!fromEl.value || !presetEl || presetEl.value === 'Today')) {
        fromEl.value = todayStr;
    }
    if (toEl && (!toEl.value || !presetEl || presetEl.value === 'Today')) {
        toEl.value = todayStr;
    }
}

function resetNursingDateFilter(presetId, fromId, toId) {
    const presetEl = document.getElementById(presetId);
    const fromEl = document.getElementById(fromId);
    const toEl = document.getElementById(toId);
    const todayStr = getHospitalLocalDate(new Date());

    if (presetEl) presetEl.value = 'Today';
    if (fromEl) fromEl.value = todayStr;
    if (toEl) toEl.value = todayStr;
}

let customDateDebounceTimers = {};
function handleNursingCustomDateChange(presetId, fromId, toId, reloadFn, changedField = '') {
    const presetSelect = document.getElementById(presetId);
    const fromInput = document.getElementById(fromId);
    const toInput = document.getElementById(toId);
    if (presetSelect) {
        presetSelect.value = 'Custom Date Range';
    }
    if (fromInput && toInput && fromInput.value && toInput.value) {
        if (fromInput.value > toInput.value) {
            if (changedField === 'from') {
                toInput.value = fromInput.value;
            } else if (changedField === 'to') {
                fromInput.value = toInput.value;
            } else {
                toInput.value = fromInput.value;
            }
        }
    }
    const timerKey = presetId || fromId;
    if (customDateDebounceTimers[timerKey]) {
        clearTimeout(customDateDebounceTimers[timerKey]);
    }
    customDateDebounceTimers[timerKey] = setTimeout(() => {
        reloadFn();
    }, 150);
}

// Clock Display & Midnight / Calendar Day Change Watcher
function updateClock() {
    const el = document.getElementById('liveClockDisplay');
    const now = new Date();
    if (el) {
        el.innerText = now.toLocaleString('en-IN', {
            day: '2-digit', month: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
        });
    }

    // Check if the hospital local calendar date has rolled over (e.g. at midnight)
    const currentToday = getHospitalLocalDate(now);
    if (!lastActiveDashboardDate) {
        lastActiveDashboardDate = currentToday;
    } else if (currentToday !== lastActiveDashboardDate) {
        lastActiveDashboardDate = currentToday;
        // If user is currently viewing Today, automatically update to the new day
        if (!dashboardIsHistorical) {
            currentDashboardDate = currentToday;
            const picker = document.getElementById('dashboardDatePicker');
            if (picker) picker.value = currentToday;
            loadDashboardStats(currentToday);
        }
    }
}
setInterval(updateClock, 1000);
updateClock();

// Automatic Daily Refresh on Tab Visibility & Focus
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !dashboardIsHistorical) {
        const currentToday = getHospitalLocalDate(new Date());
        if (currentDashboardDate !== currentToday) {
            currentDashboardDate = currentToday;
            const picker = document.getElementById('dashboardDatePicker');
            if (picker) picker.value = currentToday;
        }
        loadDashboardStats(currentDashboardDate);
    }
});

window.addEventListener('focus', () => {
    if (!dashboardIsHistorical) {
        const currentToday = getHospitalLocalDate(new Date());
        if (currentDashboardDate !== currentToday) {
            currentDashboardDate = currentToday;
            const picker = document.getElementById('dashboardDatePicker');
            if (picker) picker.value = currentToday;
            loadDashboardStats(currentDashboardDate);
        }
    }
});

// Periodic Automatic Live Refresh (every 45 seconds when showing Today)
if (dashboardPeriodicTimer) clearInterval(dashboardPeriodicTimer);
dashboardPeriodicTimer = setInterval(() => {
    const dashboardTab = document.getElementById('dashboardView');
    if (dashboardTab && dashboardTab.classList.contains('active') && !dashboardIsHistorical) {
        loadDashboardStats(currentDashboardDate);
    }
}, 45000);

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
    try {
        sessionStorage.setItem('hims_nursing_active_tab', viewId);
    } catch(e) {}
    document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-tab-btn').forEach(b => b.classList.remove('active'));

    const targetView = document.getElementById(viewId);
    if (targetView) targetView.classList.add('active');

    const btn = Array.from(document.querySelectorAll('.nav-tab-btn')).find(b => b.getAttribute('onclick')?.includes(viewId));
    if (btn) btn.classList.add('active');

    // Trigger data fetch based on tab
    if (viewId === 'dashboardView') loadDashboardStats();
    else if (viewId === 'patientsView') loadIpdPatients();
    else if (viewId === 'assessmentsView') {
        initAssessmentFilters();
        loadAssessments();
    }
    else if (viewId === 'vitalsView') {
        initVitalsFilters();
        loadVitals();
    }
    else if (viewId === 'carePlansView') {
        initCarePlanFilters();
        loadCarePlans();
    }
    else if (viewId === 'tasksView') {
        initTaskFilters();
        loadTaskTypes();
        loadTasks();
    }
    else if (viewId === 'medicineRequestsView') {
        initMedicineRequestFilters();
        loadMedicineRequests();
    }
    else if (viewId === 'shiftHandoverView') {
        initShiftHandoverFilters();
        loadShiftHandovers();
    }
    else if (viewId === 'reportsView') {
        initReportFilters();
        loadActivityReports();
    }
    else if (viewId === 'clinicalSummaryView') onOpenClinicalSummaryView();
}

// Modal Helpers
function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'flex';
    try {
        sessionStorage.setItem('hims_nursing_active_modal', id);
    } catch(e) {}
}
function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
    try {
        if (sessionStorage.getItem('hims_nursing_active_modal') === id) {
            sessionStorage.removeItem('hims_nursing_active_modal');
        }
    } catch(e) {}
    if (id === 'medRequestModal') {
        closeMedDropdown();
    }
}

function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

// ============================================================================
// CENTRALIZED PATIENT SELECTION SYSTEM
// ============================================================================
let pendingPatientSelection = null;
let activePatientSelectionContext = null;

/**
 * Open centralized patient selection dialog for any patient-specific nursing task.
 * @param {Object} options
 * @param {string} options.taskType - 'assessment' | 'vitals' | 'care_plan' | 'task' | 'medicine_request'
 * @param {string} [options.taskTitle] - Human readable title of the requested nursing task
 * @param {string} [options.prefillIpd] - Optional IPD Number to prefill and immediately verify
 * @param {Function} options.onPatientConfirmed - Callback invoked when user clicks [Confirm Patient]
 * @param {Function} [options.onCancel] - Optional callback when selection is cancelled
 */
function openPatientSelection({ taskType, taskTitle = 'Nursing Task', prefillIpd = '', onPatientConfirmed, onCancel }) {
    activePatientSelectionContext = {
        taskType,
        taskTitle,
        onPatientConfirmed,
        onCancel
    };
    pendingPatientSelection = null;

    const titleEl = document.getElementById('patientSelectModalTitle');
    if (titleEl) {
        titleEl.innerHTML = `<i class="fas fa-user-check"></i> Select Patient for ${escapeHtml(taskTitle)}`;
    }

    const input = document.getElementById('patientSelectIpdInput');
    const loading = document.getElementById('patientSelectLoading');
    const errorBox = document.getElementById('patientSelectError');
    const card = document.getElementById('patientSelectCard');
    const confirmBtn = document.getElementById('patientSelectConfirmBtn');
    const changeBtn = document.getElementById('patientSelectChangeBtn');

    if (loading) loading.style.display = 'none';
    if (errorBox) errorBox.style.display = 'none';
    if (card) card.style.display = 'none';
    if (confirmBtn) confirmBtn.disabled = true;
    if (changeBtn) changeBtn.style.display = 'none';

    if (input) {
        input.value = prefillIpd ? prefillIpd.trim().toUpperCase() : '';
        input.disabled = false;
    }

    openModal('patientSelectModal');

    // Ensure Enter key listener is bound
    if (input && !input.dataset.boundEnter) {
        input.dataset.boundEnter = 'true';
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                onPatientSelectSearchClick();
            }
        });
    }

    if (prefillIpd && prefillIpd.trim()) {
        searchPatientForSelection(prefillIpd.trim());
    } else if (input) {
        setTimeout(() => input.focus(), 100);
    }
}

function onPatientSelectSearchClick() {
    const input = document.getElementById('patientSelectIpdInput');
    const query = input ? input.value.trim() : '';
    if (!query) {
        showPatientSelectError('Please enter an IPD Number to search.');
        if (input) input.focus();
        return;
    }
    searchPatientForSelection(query);
}

async function searchPatientForSelection(query) {
    const cleanQuery = query.trim().toUpperCase();
    const loading = document.getElementById('patientSelectLoading');
    const errorBox = document.getElementById('patientSelectError');
    const card = document.getElementById('patientSelectCard');
    const confirmBtn = document.getElementById('patientSelectConfirmBtn');
    const changeBtn = document.getElementById('patientSelectChangeBtn');

    if (loading) loading.style.display = 'block';
    if (errorBox) errorBox.style.display = 'none';
    if (card) card.style.display = 'none';
    if (confirmBtn) confirmBtn.disabled = true;
    if (changeBtn) changeBtn.style.display = 'none';
    pendingPatientSelection = null;

    try {
        const res = await fetch(`/api/nursing/patient/lookup?ipd=${encodeURIComponent(cleanQuery)}`);
        const data = await res.json();

        if (loading) loading.style.display = 'none';

        if (!res.ok || !data.success || !data.patient) {
            const errorMsg = data.message || 'No admitted patient found for this IPD Number. Please verify the IPD Number and try again.';
            showPatientSelectError(errorMsg);
            return;
        }

        const pat = data.patient;
        pendingPatientSelection = pat;

        // Populate Inpatient Verification Card
        document.getElementById('cardPatName').innerText = pat.patient_name || '--';
        document.getElementById('cardPatUHID').innerText = pat.uhid || '--';
        document.getElementById('cardPatIPD').innerText = pat.ipd_number || '--';
        document.getElementById('cardPatAgeGender').innerText = `${pat.age || '--'} ${pat.age_unit || 'Yrs'} / ${pat.gender || '--'}`;
        document.getElementById('cardPatDept').innerText = pat.department || pat.department_name || '--';
        document.getElementById('cardPatWard').innerText = pat.ward || 'General Ward';
        document.getElementById('cardPatBed').innerText = pat.bed_number ? `Bed ${pat.bed_number}` : '--';
        document.getElementById('cardPatAdmDate').innerText = formatDisplayDate(pat.admission_date);
        document.getElementById('cardPatDoctor').innerText = pat.attending_doctor || pat.doctor_name || 'Attending Physician';

        const badge = document.getElementById('cardPatStatusBadge');
        if (badge) {
            badge.innerText = pat.admission_status || 'Admitted';
            badge.className = pat.admission_status === 'Admitted' ? 'badge badge-success' : 'badge badge-warning';
        }

        if (card) card.style.display = 'block';
        if (confirmBtn) {
            confirmBtn.disabled = false;
            confirmBtn.focus();
        }
        if (changeBtn) changeBtn.style.display = 'inline-flex';

    } catch (err) {
        if (loading) loading.style.display = 'none';
        showPatientSelectError(`Failed to search patient records: ${err.message}`);
    }
}

function showPatientSelectError(msg) {
    const errorBox = document.getElementById('patientSelectError');
    const errorText = document.getElementById('patientSelectErrorText');
    const card = document.getElementById('patientSelectCard');
    const confirmBtn = document.getElementById('patientSelectConfirmBtn');
    const changeBtn = document.getElementById('patientSelectChangeBtn');

    if (errorText) errorText.innerText = msg;
    if (errorBox) errorBox.style.display = 'flex';
    if (card) card.style.display = 'none';
    if (confirmBtn) confirmBtn.disabled = true;
    if (changeBtn) changeBtn.style.display = 'none';
    pendingPatientSelection = null;
}

function resetPatientSelectionInput() {
    const input = document.getElementById('patientSelectIpdInput');
    const card = document.getElementById('patientSelectCard');
    const errorBox = document.getElementById('patientSelectError');
    const confirmBtn = document.getElementById('patientSelectConfirmBtn');
    const changeBtn = document.getElementById('patientSelectChangeBtn');

    if (card) card.style.display = 'none';
    if (errorBox) errorBox.style.display = 'none';
    if (confirmBtn) confirmBtn.disabled = true;
    if (changeBtn) changeBtn.style.display = 'none';
    pendingPatientSelection = null;

    if (input) {
        input.disabled = false;
        input.value = '';
        input.focus();
    }
}

function confirmPatientSelection() {
    if (!pendingPatientSelection) {
        showPatientSelectError('Please search and verify an admitted patient first.');
        return;
    }

    const confirmedPatient = { ...pendingPatientSelection };
    currentSelectedPatient = confirmedPatient;
    closeModal('patientSelectModal');

    if (activePatientSelectionContext && typeof activePatientSelectionContext.onPatientConfirmed === 'function') {
        activePatientSelectionContext.onPatientConfirmed(confirmedPatient);
    }
}

function cancelPatientSelection() {
    closeModal('patientSelectModal');
    pendingPatientSelection = null;
    if (activePatientSelectionContext && typeof activePatientSelectionContext.onCancel === 'function') {
        activePatientSelectionContext.onCancel();
    }
    activePatientSelectionContext = null;
}

function changePatientForCurrentTask(taskType) {
    let hasUnsavedData = false;

    if (taskType === 'assessment') {
        const cc = document.getElementById('asmChiefComplaint')?.value.trim();
        const nh = document.getElementById('asmNursingHistory')?.value.trim();
        const cn = document.getElementById('asmCareNotes')?.value.trim();
        hasUnsavedData = !!(cc || nh || cn);
    } else if (taskType === 'vitals') {
        const bp = document.getElementById('vitSys')?.value.trim();
        const notes = document.getElementById('vitNotes')?.value.trim();
        hasUnsavedData = !!(bp || notes);
    } else if (taskType === 'care_plan') {
        const need = document.getElementById('cpNeed')?.value.trim();
        const goal = document.getElementById('cpGoal')?.value.trim();
        hasUnsavedData = !!(need || goal);
    } else if (taskType === 'task') {
        const desc = document.getElementById('tskDesc')?.value.trim();
        hasUnsavedData = !!desc;
    } else if (taskType === 'medicine_request') {
        const rows = document.querySelectorAll('#medItemsTableBody tr');
        for (const r of rows) {
            const name = r.querySelector('.med-name')?.value.trim();
            if (name) { hasUnsavedData = true; break; }
        }
    }

    if (hasUnsavedData) {
        if (!confirm('Changing patient will reset unsaved inputs in this form. Are you sure you want to proceed?')) {
            return;
        }
    }

    if (taskType === 'assessment') { closeModal('assessmentModal'); document.getElementById('assessmentForm')?.reset(); }
    else if (taskType === 'vitals') { closeModal('vitalsModal'); document.getElementById('vitalsForm')?.reset(); }
    else if (taskType === 'care_plan') { closeModal('carePlanModal'); document.getElementById('carePlanForm')?.reset(); }
    else if (taskType === 'task') { closeModal('taskModal'); document.getElementById('taskForm')?.reset(); }
    else if (taskType === 'medicine_request') { closeModal('medRequestModal'); }

    const taskTitles = {
        assessment: 'Nursing Assessment',
        vitals: 'Record Vital Signs',
        care_plan: 'Nursing Care Plan',
        task: 'Create Nursing Task',
        medicine_request: 'Nursing Medicine Request'
    };

    const taskCallbacks = {
        assessment: populateAndOpenAssessmentModal,
        vitals: populateAndOpenVitalsModal,
        care_plan: populateAndOpenCarePlanModal,
        task: populateAndOpenTaskModal,
        medicine_request: populateAndOpenMedRequestModal
    };

    openPatientSelection({
        taskType,
        taskTitle: taskTitles[taskType] || 'Nursing Task',
        onPatientConfirmed: taskCallbacks[taskType]
    });
}

// ============================================================================
// 1. DASHBOARD APIS & DATE FILTERING
// ============================================================================

function initDashboardDate() {
    const todayStr = getHospitalLocalDate(new Date());
    if (!currentDashboardDate) {
        currentDashboardDate = todayStr;
        dashboardIsHistorical = false;
    }
    const picker = document.getElementById('dashboardDatePicker');
    if (picker) {
        picker.value = currentDashboardDate;
    }
}

function onDashboardDateInputChange() {
    const picker = document.getElementById('dashboardDatePicker');
    if (!picker || !picker.value) return;
    const todayStr = getHospitalLocalDate(new Date());
    dashboardIsHistorical = (picker.value !== todayStr);
}

function applyDashboardDateFilter() {
    const picker = document.getElementById('dashboardDatePicker');
    if (!picker || !picker.value) {
        showToast('Please select a valid date', 'error');
        return;
    }
    const todayStr = getHospitalLocalDate(new Date());
    currentDashboardDate = picker.value;
    dashboardIsHistorical = (currentDashboardDate !== todayStr);
    loadDashboardStats(currentDashboardDate);
}

function setDashboardToday() {
    const todayStr = getHospitalLocalDate(new Date());
    currentDashboardDate = todayStr;
    dashboardIsHistorical = false;
    const picker = document.getElementById('dashboardDatePicker');
    if (picker) picker.value = todayStr;
    loadDashboardStats(todayStr);
}

function refreshDashboardNow() {
    loadDashboardStats(currentDashboardDate);
}

async function loadDashboardStats(targetDate = null) {
    if (isDashboardFetching) return;
    isDashboardFetching = true;

    try {
        const todayStr = getHospitalLocalDate(new Date());
        const selectedDate = targetDate || currentDashboardDate || todayStr;
        currentDashboardDate = selectedDate;
        dashboardIsHistorical = (selectedDate !== todayStr);

        // Keep date picker synchronized
        const picker = document.getElementById('dashboardDatePicker');
        if (picker && picker.value !== selectedDate) {
            picker.value = selectedDate;
        }

        const lastUpdatedEl = document.getElementById('dashboardLastUpdatedBadge');
        if (lastUpdatedEl) {
            lastUpdatedEl.innerHTML = `<i class="fas fa-spinner fa-spin" style="color:#0284c7;"></i> Loading data...`;
        }

        // 1. Fetch KPI stats from backend
        try {
            const res = await fetch(`/api/nursing/dashboard/stats?date=${encodeURIComponent(selectedDate)}`);
            const data = await res.json();
            if (data.success && data.stats) {
                const s = data.stats;
                const setVal = (id, val) => {
                    const el = document.getElementById(id);
                    if (el) el.innerText = (val !== null && val !== undefined) ? val : 0;
                };
                setVal('kpiTotalAdmitted', s.total_admitted_patients);
                setVal('kpiAssignedPatients', s.my_assigned_patients);
                setVal('kpiPendingAssessments', s.pending_assessments);
                setVal('kpiTodayAssessments', s.today_assessments);
                setVal('kpiPendingTasks', s.pending_nursing_tasks);
                setVal('kpiCompletedTasks', s.completed_nursing_tasks);
                setVal('kpiPendingMedRequests', s.pending_medicine_requests);
                setVal('kpiPendingDoctorReviews', s.pending_doctor_reviews);
                setVal('kpiRecentVitals', s.recent_patient_observations);
            } else {
                showToast(`Failed to load stats: ${data.message || 'Unknown error'}`, 'error');
            }
        } catch (err) {
            console.error("Dashboard Stats API Error:", err);
            // Replace '--' with 0 on failure to avoid endless placeholder state
            const kpiIds = ['kpiTotalAdmitted', 'kpiAssignedPatients', 'kpiPendingAssessments', 'kpiTodayAssessments', 'kpiPendingTasks', 'kpiCompletedTasks', 'kpiPendingMedRequests', 'kpiPendingDoctorReviews', 'kpiRecentVitals'];
            kpiIds.forEach(id => {
                const el = document.getElementById(id);
                if (el && el.innerText === '--') el.innerText = '0';
            });
            showToast('Unable to load dashboard stats. Please check server connection.', 'error');
        }

        // 2. Fetch charts for selected date
        try {
            const chartRes = await fetch(`/api/nursing/dashboard/charts?date=${encodeURIComponent(selectedDate)}`);
            const chartData = await chartRes.json();
            if (chartData.success && chartData.charts) {
                renderWardChart(chartData.charts.ward_distribution || []);
            }
        } catch (err) {
            console.error("Dashboard Charts API Error:", err);
            renderWardChart([]);
        }

        // 3. Load recent handovers into mini table for selected date
        try {
            const hoRes = await fetch(`/api/nursing/handovers?date=${encodeURIComponent(selectedDate)}&limit=5`);
            const hoData = await hoRes.json();
            const tbody = document.querySelector('#dashboardHandoverTable tbody');
            if (tbody) {
                if (hoData.success && hoData.handovers && hoData.handovers.length > 0) {
                    tbody.innerHTML = hoData.handovers.map(h => `
                        <tr>
                            <td><strong>${h.handover_number}</strong></td>
                            <td>${formatDisplayDate(h.handover_date)}</td>
                            <td>${h.outgoing_shift}</td>
                            <td>${h.ward}</td>
                            <td><span class="badge ${h.status === 'Acknowledged' ? 'badge-success' : 'badge-warning'}">${h.status}</span></td>
                        </tr>
                    `).join('');
                } else {
                    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#64748b;">No handovers recorded for selected date</td></tr>';
                }
            }
        } catch (err) {
            console.error("Dashboard Handovers Error:", err);
            const tbody = document.querySelector('#dashboardHandoverTable tbody');
            if (tbody) {
                tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#dc2626;">Failed to load handovers</td></tr>';
            }
        }

        // 4. Update last updated timestamp badge
        if (lastUpdatedEl) {
            const now = new Date();
            const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
            lastUpdatedEl.innerHTML = `<i class="fas fa-check-circle" style="color:#16a34a;"></i> Updated at ${timeStr}`;
        }
    } finally {
        isDashboardFetching = false;
    }
}

function renderWardChart(wardDist) {
    const canvas = document.getElementById('wardChart');
    const emptyEl = document.getElementById('wardChartEmpty');
    if (!canvas) return;

    // Filter out invalid items and normalize labels
    const validWards = (Array.isArray(wardDist) ? wardDist : []).filter(w => {
        const count = w.patient_count ?? w.count ?? 0;
        return count > 0;
    });

    if (validWards.length === 0) {
        if (wardChartInstance) {
            wardChartInstance.destroy();
            wardChartInstance = null;
        }
        canvas.style.display = 'none';
        if (emptyEl) emptyEl.style.display = 'block';
        return;
    }

    canvas.style.display = 'block';
    if (emptyEl) emptyEl.style.display = 'none';

    // Deduplicate labels and counts
    const wardMap = new Map();
    for (const w of validWards) {
        const name = (w.ward || w.label || 'General Ward').trim();
        const count = w.patient_count ?? w.count ?? 0;
        wardMap.set(name, (wardMap.get(name) || 0) + count);
    }

    const labels = Array.from(wardMap.keys());
    const counts = Array.from(wardMap.values());

    if (wardChartInstance) wardChartInstance.destroy();

    const chartColors = ['#0284c7', '#0ea5e9', '#38bdf8', '#7dd3fc', '#bae6fd', '#16a34a', '#f59e0b', '#ec4899', '#8b5cf6'];

    wardChartInstance = new Chart(canvas, {
        type: 'doughnut',
        data: {
            labels: labels,
            datasets: [{
                data: counts,
                backgroundColor: chartColors.slice(0, labels.length)
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'right' },
                tooltip: {
                    callbacks: {
                        label: function(ctx) {
                            const val = ctx.raw || 0;
                            return ` ${ctx.label}: ${val} patient${val === 1 ? '' : 's'}`;
                        }
                    }
                }
            }
        }
    });
}

// ============================================================================
// 2. INPATIENT MANAGEMENT
// ============================================================================
// 2. PATIENT QUEUE & ADMITTED INPATIENTS FILTERING
// ============================================================================

async function initNursingFilters() {
    await loadNursingDepartments();
    await loadNursingWards();
}

async function loadNursingDepartments() {
    const deptSelect = document.getElementById('patientDeptFilter');
    if (!deptSelect) return;
    try {
        const res = await fetch('/api/nursing/departments');
        const data = await res.json();
        if (data.success && Array.isArray(data.departments)) {
            deptSelect.innerHTML = '<option value="">All Departments</option>' +
                data.departments.map(d => `<option value="${d.id}" data-name="${d.name}">${d.name}</option>`).join('');
        }
    } catch (e) {
        console.error("Error loading nursing departments:", e);
    }
}

async function loadNursingWards(deptId = '') {
    const wardSelect = document.getElementById('patientWardFilter');
    if (!wardSelect) return;
    try {
        let url = '/api/nursing/wards';
        if (deptId && deptId !== 'All Departments') {
            url += `?department_id=${encodeURIComponent(deptId)}`;
        }
        const res = await fetch(url);
        const data = await res.json();
        const wards = (data.success && Array.isArray(data.wards)) ? data.wards : [];
        wardSelect.innerHTML = '<option value="">All Wards</option>' +
            wards.map(w => `<option value="${w}">${w}</option>`).join('');
    } catch (e) {
        console.error("Error loading nursing wards:", e);
        wardSelect.innerHTML = '<option value="">All Wards</option>';
    }
}

async function onNursingDeptChange() {
    const deptSelect = document.getElementById('patientDeptFilter');
    const wardSelect = document.getElementById('patientWardFilter');
    const deptVal = deptSelect ? deptSelect.value : '';

    // Reload the Ward dropdown filtered by selected department
    await loadNursingWards(deptVal);

    // Reset previous Ward selection to All Wards
    if (wardSelect) {
        wardSelect.value = '';
    }

    // Refresh the patient list according to selected filters
    filterPatients();
}

function onNursingWardChange() {
    filterPatients();
}

async function loadIpdPatients() {
    try {
        const tbody = document.getElementById('ipdPatientsTableBody');
        tbody.innerHTML = '<tr><td colspan="12" style="text-align:center; padding:15px;">Loading admitted patients...</td></tr>';

        const res = await fetch('/api/nursing/patients?limit=500');
        const data = await res.json();
        if (data.success && data.patients) {
            allIpdPatients = data.patients;
            filterPatients();
        } else {
            tbody.innerHTML = '<tr><td colspan="12" style="text-align:center; color:#dc2626;">Failed to load patients</td></tr>';
        }
    } catch (e) {
        console.error("Load Patients Error:", e);
    }
}

function populateFilterDropdowns(patients) {
    const deptSelect = document.getElementById('patientDeptFilter');
    if (deptSelect && deptSelect.options.length <= 1) {
        initNursingFilters();
    }
}

let patientSearchTimer = null;
function onPatientSearchInput() {
    clearTimeout(patientSearchTimer);
    patientSearchTimer = setTimeout(() => {
        filterPatients();
    }, 150);
}

function filterPatients() {
    const searchInput = document.getElementById('patientSearchInput');
    const wardSelect = document.getElementById('patientWardFilter');
    const deptSelect = document.getElementById('patientDeptFilter');

    const search = searchInput ? searchInput.value.trim().toLowerCase() : '';
    const ward = wardSelect ? wardSelect.value : '';
    const deptVal = deptSelect ? deptSelect.value : '';

    let selectedDeptName = '';
    if (deptSelect && deptSelect.selectedIndex >= 0) {
        const opt = deptSelect.options[deptSelect.selectedIndex];
        selectedDeptName = (opt && opt.getAttribute('data-name')) ? opt.getAttribute('data-name').toLowerCase() : (opt ? opt.text.toLowerCase() : '');
        if (selectedDeptName === 'all departments') selectedDeptName = '';
    }

    const filtered = allIpdPatients.filter(p => {
        const matchesSearch = !search ||
            (p.patient_name && p.patient_name.toLowerCase().includes(search)) ||
            (p.uhid && p.uhid.toLowerCase().includes(search)) ||
            (p.ipd_number && p.ipd_number.toLowerCase().includes(search)) ||
            (p.bed_number && p.bed_number.toLowerCase().includes(search));

        const matchesWard = !ward || ward === 'All Wards' || p.ward === ward;

        let matchesDept = true;
        if (deptVal && deptVal !== 'All Departments') {
            const pDeptName = (p.department || p.department_name || '').toLowerCase();
            matchesDept = (p.department_id && String(p.department_id) === String(deptVal)) ||
                          (pDeptName && (pDeptName === selectedDeptName || pDeptName === deptVal.toLowerCase())) ||
                          (p.department && String(p.department) === String(deptVal)) ||
                          (p.department_name && String(p.department_name) === String(deptVal));
        }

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
            <td>${p.department || p.department_name || '--'}</td>
            <td><span class="badge badge-info">${p.ward || 'General'}</span></td>
            <td><strong>${p.bed_number || '--'}</strong></td>
            <td>${formatDisplayDate(p.admission_date)}</td>
            <td>${p.attending_doctor || p.doctor_name || '--'}</td>
            <td><span class="badge badge-success">${p.admission_status || 'Admitted'}</span></td>
            <td>
                <div style="display:flex; gap:4px; flex-wrap:nowrap;">
                    <button class="btn-action" style="padding:3px 7px; font-size:11px;" title="New Assessment" onclick="selectPatientForAssessment('${p.ipd_number}')"><i class="fas fa-clipboard-check"></i></button>
                    <button class="btn-action btn-danger" style="padding:3px 7px; font-size:11px;" title="Record Vitals" onclick="selectPatientForVitals('${p.ipd_number}')"><i class="fas fa-heartbeat"></i></button>
                    <button class="btn-action" style="background:#0284c7; padding:3px 7px; font-size:11px;" title="Care Plan" onclick="selectPatientForCarePlan('${p.ipd_number}')"><i class="fas fa-notes-medical"></i></button>
                    <button class="btn-action" style="background:#059669; padding:3px 7px; font-size:11px;" title="Test Order" onclick="openNursingTestOrderModal('${p.ipd_number}')"><i class="fas fa-vial"></i></button>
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
function populateAndOpenAssessmentModal(pat) {
    if (!pat) return;
    currentSelectedPatient = pat;

    document.getElementById('asmPatName').innerText = pat.patient_name || '--';
    document.getElementById('asmPatUHID').innerText = pat.uhid || '--';
    document.getElementById('asmPatIPD').innerText = pat.ipd_number || '--';
    document.getElementById('asmPatWard').innerText = `${pat.ward || 'General'} (Bed ${pat.bed_number || '--'})`;

    document.getElementById('asmUHID').value = pat.uhid || '';
    document.getElementById('asmIPD').value = pat.ipd_number || '';
    document.getElementById('asmDoctor').value = pat.attending_doctor || pat.doctor_name || '';
    document.getElementById('asmDept').value = pat.department || pat.department_name || '';
    document.getElementById('asmDate').value = getLocalDateString();

    openModal('assessmentModal');
}

function selectPatientForAssessment(ipd) {
    openPatientSelection({
        taskType: 'assessment',
        taskTitle: 'Nursing Assessment',
        prefillIpd: ipd,
        onPatientConfirmed: populateAndOpenAssessmentModal
    });
}

function openNewAssessmentModal() {
    openPatientSelection({
        taskType: 'assessment',
        taskTitle: 'Nursing Assessment',
        onPatientConfirmed: populateAndOpenAssessmentModal
    });
}

async function saveAssessment(status) {
    const uhid = document.getElementById('asmUHID').value;
    const ipd = document.getElementById('asmIPD').value;
    const chiefComplaint = document.getElementById('asmChiefComplaint').value.trim();

    if (!currentSelectedPatient || !uhid || !ipd) {
        showToast('Please select and confirm an admitted patient first', 'error');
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

let assessmentSearchTimer = null;
function onAssessmentSearchInput() {
    clearTimeout(assessmentSearchTimer);
    assessmentSearchTimer = setTimeout(() => {
        loadAssessments();
    }, 250);
}

async function loadAssessmentDepartments() {
    const deptSelect = document.getElementById('assessmentDeptFilter');
    if (!deptSelect) return;
    try {
        const res = await fetch('/api/nursing/departments');
        const data = await res.json();
        if (data.success && Array.isArray(data.departments)) {
            const currentVal = deptSelect.value;
            deptSelect.innerHTML = '<option value="">All Departments</option>' +
                data.departments.map(d => `<option value="${d.id}" data-name="${d.name}">${d.name}</option>`).join('');
            if (currentVal) deptSelect.value = currentVal;
        }
    } catch (e) {
        console.error("Error loading assessment departments:", e);
    }
}

async function loadAssessmentWards(deptId = '') {
    const wardSelect = document.getElementById('assessmentWardFilter');
    if (!wardSelect) return;
    try {
        let url = '/api/nursing/wards';
        if (deptId && deptId !== 'All Departments') {
            url += `?department_id=${encodeURIComponent(deptId)}`;
        }
        const res = await fetch(url);
        const data = await res.json();
        const wards = (data.success && Array.isArray(data.wards)) ? data.wards : [];
        const currentVal = wardSelect.value;
        wardSelect.innerHTML = '<option value="">All Wards</option>' +
            wards.map(w => `<option value="${w}">${w}</option>`).join('');
        if (currentVal && wards.includes(currentVal)) {
            wardSelect.value = currentVal;
        } else {
            wardSelect.value = '';
        }
    } catch (e) {
        console.error("Error loading assessment wards:", e);
        wardSelect.innerHTML = '<option value="">All Wards</option>';
    }
}

async function onAssessmentDeptChange() {
    const deptSelect = document.getElementById('assessmentDeptFilter');
    const deptVal = deptSelect ? deptSelect.value : '';
    await loadAssessmentWards(deptVal);
    loadAssessments();
}

function onAssessmentDatePresetChange() {
    const preset = document.getElementById('assessmentDatePreset')?.value || 'Today';
    const bounds = calculateDatePresetBounds(preset);
    const fromInput = document.getElementById('assessmentFromDate');
    const toInput = document.getElementById('assessmentToDate');
    if (preset !== 'Custom Date Range') {
        if (fromInput) fromInput.value = bounds.from;
        if (toInput) toInput.value = bounds.to;
    }
    loadAssessments();
}

function onAssessmentCustomDateChange(changedField = '') {
    handleNursingCustomDateChange('assessmentDatePreset', 'assessmentFromDate', 'assessmentToDate', loadAssessments, changedField);
}

async function resetAssessmentFilters() {
    const searchInput = document.getElementById('assessmentSearchInput');
    const deptSelect = document.getElementById('assessmentDeptFilter');
    const wardSelect = document.getElementById('assessmentWardFilter');
    const statusSelect = document.getElementById('assessmentStatusFilter');

    if (searchInput) searchInput.value = '';
    if (deptSelect) deptSelect.value = '';
    if (statusSelect) statusSelect.value = '';
    resetNursingDateFilter('assessmentDatePreset', 'assessmentFromDate', 'assessmentToDate');

    await loadAssessmentWards('');
    if (wardSelect) wardSelect.value = '';

    loadAssessments();
}

let assessmentFiltersInitialized = false;
async function initAssessmentFilters() {
    initNursingDateFilter('assessmentDatePreset', 'assessmentFromDate', 'assessmentToDate');
    if (assessmentFiltersInitialized) return;
    assessmentFiltersInitialized = true;
    await loadAssessmentDepartments();
    await loadAssessmentWards();
}

async function loadAssessments() {
    try {
        const tbody = document.getElementById('assessmentsTableBody');
        const countEl = document.getElementById('assessmentRecordCount');
        if (tbody) tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;">Loading assessments...</td></tr>';

        const search = document.getElementById('assessmentSearchInput')?.value?.trim() || '';
        const dept = document.getElementById('assessmentDeptFilter')?.value || '';
        const ward = document.getElementById('assessmentWardFilter')?.value || '';
        const preset = document.getElementById('assessmentDatePreset')?.value || 'Today';
        let fromDate = document.getElementById('assessmentFromDate')?.value || '';
        let toDate = document.getElementById('assessmentToDate')?.value || '';
        const status = document.getElementById('assessmentStatusFilter')?.value || '';

        if ((!fromDate || !toDate) && preset === 'Today') {
            const td = getHospitalLocalDate(new Date());
            if (!fromDate) fromDate = td;
            if (!toDate) toDate = td;
        }

        if (fromDate && toDate && fromDate > toDate) {
            toDate = fromDate;
            const toEl = document.getElementById('assessmentToDate');
            if (toEl) toEl.value = toDate;
        }

        const params = new URLSearchParams();
        if (search) params.append('search', search);
        if (dept) params.append('department_id', dept);
        if (ward) params.append('ward', ward);
        if (preset) params.append('date_preset', preset);
        if (fromDate) params.append('from_date', fromDate);
        if (toDate) params.append('to_date', toDate);
        if (status) params.append('status', status);
        params.append('limit', '200');

        const url = `/api/nursing/assessments?${params.toString()}`;
        const res = await fetch(url);
        const data = await res.json();

        if (data.success && data.assessments && data.assessments.length > 0) {
            if (countEl) countEl.innerText = `Showing ${data.assessments.length} assessment${data.assessments.length === 1 ? '' : 's'}`;
            tbody.innerHTML = data.assessments.map(a => `
                <tr>
                    <td><strong>${a.assessment_no}</strong></td>
                    <td>${a.patient_name || 'N/A'}<br><small style="color:#64748b;">${a.department_name || a.department || ''}${a.ward ? ' - ' + a.ward : ''}</small></td>
                    <td>${a.uhid}</td>
                    <td>${a.ipd_number}</td>
                    <td>${formatDisplayDateTime(a.assessment_date, a.assessment_time)}</td>
                    <td>${escapeHtml(a.chief_complaint?.substring(0, 30) || '--')}...</td>
                    <td><span class="badge ${a.pain_score > 6 ? 'badge-danger' : (a.pain_score > 3 ? 'badge-warning' : 'badge-success')}">${a.pain_score}/10</span></td>
                    <td><span class="badge ${(a.fall_risk_level || a.fall_risk_assessment) === 'High Risk' ? 'badge-danger' : 'badge-info'}">${a.fall_risk_level || a.fall_risk_assessment || 'Low'}</span></td>
                    <td>${a.nurse_name}</td>
                    <td><span class="badge ${a.status === 'Submitted' ? 'badge-success' : 'badge-warning'}">${a.status}</span></td>
                    <td>
                        <button class="btn-action btn-secondary" style="padding:2px 6px; font-size:11px;" title="Print Assessment" onclick="printAssessment('${a.id}')"><i class="fas fa-print"></i></button>
                    </td>
                </tr>
            `).join('');
        } else {
            if (countEl) countEl.innerText = 'Showing 0 assessments';
            tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; color:#64748b; padding:20px;">No nursing assessments match your selected filters</td></tr>';
        }
    } catch (e) {
        console.error("Load Assessments Error:", e);
        const tbody = document.getElementById('assessmentsTableBody');
        if (tbody) tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; color:#dc2626; padding:20px;">Failed to load nursing assessments</td></tr>';
    }
}

function printAssessment(id) {
    window.print();
}

// ============================================================================
// 4. VITAL SIGNS MANAGEMENT
// ============================================================================
function populateAndOpenVitalsModal(pat) {
    if (!pat) return;
    currentSelectedPatient = pat;

    document.getElementById('vitPatName').innerText = pat.patient_name || '--';
    document.getElementById('vitPatUHID').innerText = pat.uhid || '--';
    document.getElementById('vitPatIPD').innerText = pat.ipd_number || '--';

    document.getElementById('vitUHID').value = pat.uhid || '';
    document.getElementById('vitIPD').value = pat.ipd_number || '';

    openModal('vitalsModal');
}

function selectPatientForVitals(ipd) {
    openPatientSelection({
        taskType: 'vitals',
        taskTitle: 'Record Vital Signs',
        prefillIpd: ipd,
        onPatientConfirmed: populateAndOpenVitalsModal
    });
}

function openNewVitalsModal() {
    openPatientSelection({
        taskType: 'vitals',
        taskTitle: 'Record Vital Signs',
        onPatientConfirmed: populateAndOpenVitalsModal
    });
}

let activeTaskIdForVitals = null;

function recordVitalsForTask(ipd, taskId) {
    activeTaskIdForVitals = taskId;
    selectPatientForVitals(ipd);
}

async function saveVitalSigns() {
    const uhid = document.getElementById('vitUHID').value;
    const ipd = document.getElementById('vitIPD').value;

    if (!currentSelectedPatient || !uhid || !ipd) {
        showToast('Please select and confirm an admitted patient first', 'error');
        return;
    }

    const payload = {
        uhid,
        ipd_number: ipd,
        task_id: activeTaskIdForVitals || null,
        blood_pressure_systolic: document.getElementById('vitSys').value,
        blood_pressure_diastolic: document.getElementById('vitDia').value,
        pulse_rate: document.getElementById('vitPulse').value,
        temperature: document.getElementById('vitTemp').value,
        respiratory_rate: document.getElementById('vitRR').value,
        spo2: document.getElementById('vitSpO2').value,
        blood_sugar: document.getElementById('vitSugar').value,
        weight_kg: document.getElementById('vitWeight').value,
        clinical_notes: document.getElementById('vitNotes').value,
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
            const completedTaskNo = d.completed_task?.task_no;
            activeTaskIdForVitals = null;

            if (d.task_completed) {
                showToast(`Vital signs recorded and Task ${completedTaskNo || ''} marked Completed!`, 'success');
            } else if (d.is_abnormal) {
                showToast(`Saved! Clinical Alert: ${d.abnormal_flags}`, 'error');
            } else {
                showToast('Vital signs recorded successfully!', 'success');
            }
            closeModal('vitalsModal');
            document.getElementById('vitalsForm').reset();
            loadVitals();
            loadTasks();
            loadDashboardStats();
        } else {
            showToast(`Failed: ${d.message}`, 'error');
        }
    } catch (e) {
        showToast(`Server error: ${e.message}`, 'error');
    }
}

let vitalsSearchTimer = null;
function onVitalsSearchInput() {
    clearTimeout(vitalsSearchTimer);
    vitalsSearchTimer = setTimeout(() => {
        loadVitals();
    }, 250);
}

async function loadVitalsDepartments() {
    const deptSelect = document.getElementById('vitalsDeptFilter');
    if (!deptSelect) return;
    try {
        const res = await fetch('/api/nursing/departments');
        const data = await res.json();
        if (data.success && Array.isArray(data.departments)) {
            const currentVal = deptSelect.value;
            deptSelect.innerHTML = '<option value="">All Departments</option>' +
                data.departments.map(d => `<option value="${d.id}" data-name="${d.name}">${d.name}</option>`).join('');
            if (currentVal) deptSelect.value = currentVal;
        }
    } catch (e) {
        console.error("Error loading vitals departments:", e);
    }
}

async function loadVitalsWards(deptId = '') {
    const wardSelect = document.getElementById('vitalsWardFilter');
    if (!wardSelect) return;
    try {
        let url = '/api/nursing/wards';
        if (deptId && deptId !== 'All Departments') {
            url += `?department_id=${encodeURIComponent(deptId)}`;
        }
        const res = await fetch(url);
        const data = await res.json();
        const wards = (data.success && Array.isArray(data.wards)) ? data.wards : [];
        const currentVal = wardSelect.value;
        wardSelect.innerHTML = '<option value="">All Wards</option>' +
            wards.map(w => `<option value="${w}">${w}</option>`).join('');
        if (currentVal && wards.includes(currentVal)) {
            wardSelect.value = currentVal;
        } else {
            wardSelect.value = '';
        }
    } catch (e) {
        console.error("Error loading vitals wards:", e);
        wardSelect.innerHTML = '<option value="">All Wards</option>';
    }
}

async function onVitalsDeptChange() {
    const deptSelect = document.getElementById('vitalsDeptFilter');
    const deptVal = deptSelect ? deptSelect.value : '';
    await loadVitalsWards(deptVal);
    loadVitals();
}

function onVitalsDatePresetChange() {
    const preset = document.getElementById('vitalsDatePreset')?.value || 'Today';
    const bounds = calculateDatePresetBounds(preset);
    const fromInput = document.getElementById('vitalsFromDate');
    const toInput = document.getElementById('vitalsToDate');
    if (preset !== 'Custom Date Range') {
        if (fromInput) fromInput.value = bounds.from;
        if (toInput) toInput.value = bounds.to;
    }
    loadVitals();
}

function onVitalsCustomDateChange(changedField = '') {
    handleNursingCustomDateChange('vitalsDatePreset', 'vitalsFromDate', 'vitalsToDate', loadVitals, changedField);
}

async function resetVitalsFilters() {
    const searchInput = document.getElementById('vitalsSearchInput');
    const deptSelect = document.getElementById('vitalsDeptFilter');
    const wardSelect = document.getElementById('vitalsWardFilter');
    const alertSelect = document.getElementById('vitalsAlertFilter');

    if (searchInput) searchInput.value = '';
    if (deptSelect) deptSelect.value = '';
    if (alertSelect) alertSelect.value = '';
    resetNursingDateFilter('vitalsDatePreset', 'vitalsFromDate', 'vitalsToDate');

    await loadVitalsWards('');
    if (wardSelect) wardSelect.value = '';

    loadVitals();
}

let vitalsFiltersInitialized = false;
async function initVitalsFilters() {
    initNursingDateFilter('vitalsDatePreset', 'vitalsFromDate', 'vitalsToDate');
    if (vitalsFiltersInitialized) return;
    vitalsFiltersInitialized = true;
    await loadVitalsDepartments();
    await loadVitalsWards();
}

async function loadVitals() {
    try {
        const tbody = document.getElementById('vitalsTableBody');
        const countEl = document.getElementById('vitalsRecordCount');
        if (tbody) tbody.innerHTML = '<tr><td colspan="12" style="text-align:center;">Loading vital signs...</td></tr>';

        const search = document.getElementById('vitalsSearchInput')?.value?.trim() || '';
        const dept = document.getElementById('vitalsDeptFilter')?.value || '';
        const ward = document.getElementById('vitalsWardFilter')?.value || '';
        const preset = document.getElementById('vitalsDatePreset')?.value || 'Today';
        let fromDate = document.getElementById('vitalsFromDate')?.value || '';
        let toDate = document.getElementById('vitalsToDate')?.value || '';
        const isAbnormal = document.getElementById('vitalsAlertFilter')?.value ?? '';

        if ((!fromDate || !toDate) && preset === 'Today') {
            const td = getHospitalLocalDate(new Date());
            if (!fromDate) fromDate = td;
            if (!toDate) toDate = td;
        }

        if (fromDate && toDate && fromDate > toDate) {
            toDate = fromDate;
            const toEl = document.getElementById('vitalsToDate');
            if (toEl) toEl.value = toDate;
        }

        const params = new URLSearchParams();
        if (search) params.append('search', search);
        if (dept) params.append('department_id', dept);
        if (ward) params.append('ward', ward);
        if (preset) params.append('date_preset', preset);
        if (fromDate) params.append('from_date', fromDate);
        if (toDate) params.append('to_date', toDate);
        if (isAbnormal !== '') params.append('is_abnormal', isAbnormal);
        params.append('limit', '200');

        const url = `/api/nursing/vital-signs?${params.toString()}`;
        const res = await fetch(url);
        const data = await res.json();

        const vitalsList = (data.success && (data.vital_signs || data.vitals)) ? (data.vital_signs || data.vitals) : [];

        if (countEl) {
            countEl.innerText = `Showing ${vitalsList.length} vital${vitalsList.length === 1 ? '' : 's'}`;
        }

        if (vitalsList.length > 0) {
            tbody.innerHTML = vitalsList.map(v => {
                const rawDate = v.reading_date || v.recorded_date || (v.created_at ? v.created_at.split(' ')[0] : '');
                const rawTime = v.reading_time || v.recorded_time || (v.created_at ? v.created_at.split(' ')[1] : '');
                return `
                <tr style="${v.is_abnormal ? 'background:#fff1f2;' : ''}">
                    <td><strong>${formatDisplayDateTime(rawDate, rawTime)}</strong></td>
                    <td>${v.patient_name || 'N/A'}${v.department_name || v.ward ? `<br><small style="color:#64748b;">${v.department_name || ''}${v.ward ? ' - ' + v.ward : ''}</small>` : ''}</td>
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
                `;
            }).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="12" style="text-align:center; color:#64748b; padding:20px;">No vital sign records found</td></tr>';
        }
    } catch (e) {
        console.error("Load Vitals Error:", e);
        const tbody = document.getElementById('vitalsTableBody');
        if (tbody) tbody.innerHTML = '<tr><td colspan="12" style="text-align:center; color:#dc2626; padding:20px;">Failed to load vital sign records</td></tr>';
    }
}

// ============================================================================
// 5. NURSING CARE PLANS
// ============================================================================
function populateAndOpenCarePlanModal(pat) {
    if (!pat) return;
    currentSelectedPatient = pat;

    // Demographic Banner
    document.getElementById('cpPatName').innerText = pat.patient_name || '--';
    document.getElementById('cpPatUHID').innerText = pat.uhid || '--';
    document.getElementById('cpPatIPD').innerText = pat.ipd_number || '--';
    const deptEl = document.getElementById('cpPatDept');
    if (deptEl) deptEl.innerText = pat.department || pat.department_name || '--';
    const wardEl = document.getElementById('cpPatWard');
    if (wardEl) wardEl.innerText = `${pat.ward || 'General'} (Bed ${pat.bed_number || '--'})`;
    const admDateEl = document.getElementById('cpPatAdmDate');
    if (admDateEl) admDateEl.innerText = pat.admission_date ? formatDisplayDate(pat.admission_date) : '--';

    document.getElementById('cpUHID').value = pat.uhid || '';
    document.getElementById('cpIPD').value = pat.ipd_number || '';
    document.getElementById('cpStartDate').value = getLocalDateString();

    // Load active admission's previous care plans
    loadPatientCarePlanHistory(pat.ipd_number, pat.uhid);

    openModal('carePlanModal');
}

async function loadPatientCarePlanHistory(ipdNumber, uhid) {
    const tbody = document.getElementById('cpHistoryTbody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:12px; color:#64748b;">Loading previous care plans...</td></tr>';
    try {
        const res = await fetch(`/api/nursing/care-plans?ipd_number=${encodeURIComponent(ipdNumber)}&uhid=${encodeURIComponent(uhid)}&limit=50`);
        const data = await res.json();
        const list = (data.success && Array.isArray(data.care_plans)) ? data.care_plans : [];
        if (list.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:12px; color:#94a3b8;">No care plans previously recorded for this admission.</td></tr>';
            return;
        }
        tbody.innerHTML = list.map(cp => `
            <tr>
                <td><strong style="color:#0284c7;">${cp.care_plan_no || '--'}</strong></td>
                <td><strong>${escapeHtml(cp.identified_need || cp.nursing_need || '--')}</strong></td>
                <td>${escapeHtml(cp.goal || '--')}</td>
                <td>${escapeHtml(cp.planned_intervention || '--')}</td>
                <td><span class="badge ${cp.status === 'Active' ? 'badge-success' : 'badge-secondary'}">${cp.status || 'Active'}</span></td>
                <td>
                    ${cp.status === 'Active' ? `
                        <button type="button" class="btn-action btn-success" style="padding:2px 6px; font-size:10px;" title="Achieve Goal" onclick="updateCarePlanStatus(${cp.id}, 'Achieved')">
                            <i class="fas fa-check"></i>
                        </button>
                    ` : `<span style="font-size:11px; color:#64748b;">Completed</span>`}
                </td>
            </tr>
        `).join('');
    } catch (e) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:12px; color:#dc2626;">Error loading care plan history.</td></tr>';
    }
}

function selectPatientForCarePlan(ipd) {
    openPatientSelection({
        taskType: 'care_plan',
        taskTitle: 'Nursing Care Plan',
        prefillIpd: ipd,
        onPatientConfirmed: populateAndOpenCarePlanModal
    });
}

function openNewCarePlanModal() {
    openPatientSelection({
        taskType: 'care_plan',
        taskTitle: 'Nursing Care Plan',
        onPatientConfirmed: populateAndOpenCarePlanModal
    });
}

async function saveCarePlan() {
    const uhid = document.getElementById('cpUHID').value;
    const ipd = document.getElementById('cpIPD').value;
    const need = document.getElementById('cpNeed').value.trim();
    const goal = document.getElementById('cpGoal').value.trim();
    const intervention = document.getElementById('cpIntervention').value.trim();

    if (!currentSelectedPatient || !uhid || !ipd) {
        showToast('Please select and confirm an admitted patient first', 'error');
        return;
    }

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

let carePlanSearchTimer = null;
function onCarePlanSearchInput() {
    clearTimeout(carePlanSearchTimer);
    carePlanSearchTimer = setTimeout(() => {
        loadCarePlans();
    }, 250);
}

async function loadCarePlanDepartments() {
    const deptSelect = document.getElementById('cpDeptFilter');
    if (!deptSelect) return;
    try {
        const res = await fetch('/api/nursing/departments');
        const data = await res.json();
        if (data.success && Array.isArray(data.departments)) {
            const currentVal = deptSelect.value;
            deptSelect.innerHTML = '<option value="">All Departments</option>' +
                data.departments.map(d => `<option value="${d.id}" data-name="${d.name}">${d.name}</option>`).join('');
            if (currentVal) deptSelect.value = currentVal;
        }
    } catch (e) {
        console.error("Error loading care plan departments:", e);
    }
}

async function loadCarePlanWards(deptId = '') {
    const wardSelect = document.getElementById('cpWardFilter');
    if (!wardSelect) return;
    try {
        let url = '/api/nursing/wards';
        if (deptId && deptId !== 'All Departments') {
            url += `?department_id=${encodeURIComponent(deptId)}`;
        }
        const res = await fetch(url);
        const data = await res.json();
        const wards = (data.success && Array.isArray(data.wards)) ? data.wards : [];
        const currentVal = wardSelect.value;
        wardSelect.innerHTML = '<option value="">All Wards</option>' +
            wards.map(w => `<option value="${w}">${w}</option>`).join('');
        if (currentVal && wards.includes(currentVal)) {
            wardSelect.value = currentVal;
        } else {
            wardSelect.value = '';
        }
    } catch (e) {
        console.error("Error loading care plan wards:", e);
        wardSelect.innerHTML = '<option value="">All Wards</option>';
    }
}

async function onCarePlanDeptChange() {
    const deptSelect = document.getElementById('cpDeptFilter');
    const deptVal = deptSelect ? deptSelect.value : '';
    await loadCarePlanWards(deptVal);
    loadCarePlans();
}

function onCarePlanDatePresetChange() {
    const preset = document.getElementById('cpDatePreset')?.value || 'Today';
    const bounds = calculateDatePresetBounds(preset);
    const fromInput = document.getElementById('cpFromDate');
    const toInput = document.getElementById('cpToDate');
    if (preset !== 'Custom Date Range') {
        if (fromInput) fromInput.value = bounds.from;
        if (toInput) toInput.value = bounds.to;
    }
    loadCarePlans();
}

function onCarePlanCustomDateChange(changedField = '') {
    handleNursingCustomDateChange('cpDatePreset', 'cpFromDate', 'cpToDate', loadCarePlans, changedField);
}

async function resetCarePlanFilters() {
    const searchInput = document.getElementById('cpSearchInput');
    const deptSelect = document.getElementById('cpDeptFilter');
    const wardSelect = document.getElementById('cpWardFilter');
    const statusSelect = document.getElementById('cpStatusFilter');

    if (searchInput) searchInput.value = '';
    if (deptSelect) deptSelect.value = '';
    if (statusSelect) statusSelect.value = '';
    resetNursingDateFilter('cpDatePreset', 'cpFromDate', 'cpToDate');

    await loadCarePlanWards('');
    if (wardSelect) wardSelect.value = '';

    loadCarePlans();
}

let carePlanFiltersInitialized = false;
async function initCarePlanFilters() {
    initNursingDateFilter('cpDatePreset', 'cpFromDate', 'cpToDate');
    if (carePlanFiltersInitialized) return;
    carePlanFiltersInitialized = true;
    await loadCarePlanDepartments();
    await loadCarePlanWards();
}

async function loadCarePlans() {
    try {
        const tbody = document.getElementById('carePlansTableBody');
        const countEl = document.getElementById('cpRecordCount');
        if (tbody) tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;">Loading care plans...</td></tr>';

        const search = document.getElementById('cpSearchInput')?.value?.trim() || '';
        const dept = document.getElementById('cpDeptFilter')?.value || '';
        const ward = document.getElementById('cpWardFilter')?.value || '';
        const preset = document.getElementById('cpDatePreset')?.value || 'Today';
        let fromDate = document.getElementById('cpFromDate')?.value || '';
        let toDate = document.getElementById('cpToDate')?.value || '';
        const status = document.getElementById('cpStatusFilter')?.value || '';

        if ((!fromDate || !toDate) && preset === 'Today') {
            const td = getHospitalLocalDate(new Date());
            if (!fromDate) fromDate = td;
            if (!toDate) toDate = td;
        }

        if (fromDate && toDate && fromDate > toDate) {
            toDate = fromDate;
            const toEl = document.getElementById('cpToDate');
            if (toEl) toEl.value = toDate;
        }

        const params = new URLSearchParams();
        if (search) params.append('search', search);
        if (dept) params.append('department_id', dept);
        if (ward) params.append('ward', ward);
        if (preset) params.append('date_preset', preset);
        if (fromDate) params.append('from_date', fromDate);
        if (toDate) params.append('to_date', toDate);
        if (status) params.append('status', status);
        params.append('limit', '200');

        const url = `/api/nursing/care-plans?${params.toString()}`;
        const res = await fetch(url);
        const data = await res.json();

        const cpList = (data.success && Array.isArray(data.care_plans)) ? data.care_plans : [];

        if (countEl) {
            countEl.innerText = `Showing ${cpList.length} care plan${cpList.length === 1 ? '' : 's'}`;
        }

        if (cpList.length > 0) {
            tbody.innerHTML = cpList.map(cp => `
                <tr>
                    <td><strong>${cp.care_plan_no}</strong></td>
                    <td>${cp.patient_name || 'N/A'}${cp.department_name || cp.ward ? `<br><small style="color:#64748b;">${cp.department_name || ''}${cp.ward ? ' - ' + cp.ward : ''}</small>` : ''}</td>
                    <td>${cp.uhid}</td>
                    <td>${cp.ipd_number}</td>
                    <td><strong>${cp.identified_need || cp.nursing_need || '--'}</strong></td>
                    <td>${cp.goal}</td>
                    <td>${cp.planned_intervention}</td>
                    <td>${cp.frequency}</td>
                    <td>${formatDisplayDate(cp.start_date)}</td>
                    <td><span class="badge ${cp.status === 'Active' ? 'badge-success' : (cp.status === 'Achieved' ? 'badge-info' : 'badge-secondary')}">${cp.status}</span></td>
                    <td>
                        ${cp.status === 'Active' ? `<button class="btn-action btn-success" style="padding:2px 6px; font-size:11px;" title="Achieve" onclick="updateCarePlanStatus(${cp.id}, 'Achieved')"><i class="fas fa-check"></i></button>` : `<span style="color:#64748b; font-size:11px;">Completed</span>`}
                    </td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; color:#64748b; padding:20px;">No care plans match your selected filters</td></tr>';
        }
    } catch (e) {
        console.error("Load Care Plans Error:", e);
        const tbody = document.getElementById('carePlansTableBody');
        if (tbody) tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; color:#dc2626; padding:20px;">Failed to load nursing care plans</td></tr>';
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
function populateAndOpenTaskModal(pat) {
    if (!pat) return;
    currentSelectedPatient = pat;

    document.getElementById('tskPatName').innerText = pat.patient_name || '--';
    document.getElementById('tskPatIPD').innerText = pat.ipd_number || '--';
    document.getElementById('tskPatWardBed').innerText = `${pat.ward || 'General'} - Bed ${pat.bed_number || '--'}`;

    document.getElementById('tskUHID').value = pat.uhid || '';
    document.getElementById('tskIPD').value = pat.ipd_number || '';
    document.getElementById('tskWard').value = pat.ward || '';
    document.getElementById('tskBed').value = pat.bed_number || '';

    const now = new Date();
    document.getElementById('tskDueDate').value = getLocalDateString(now);
    document.getElementById('tskDueTime').value = now.toTimeString().split(' ')[0].substring(0, 5);

    openModal('taskModal');
}

function selectPatientForTask(ipd) {
    openPatientSelection({
        taskType: 'task',
        taskTitle: 'Create Nursing Task',
        prefillIpd: ipd,
        onPatientConfirmed: populateAndOpenTaskModal
    });
}

function openNewTaskModal() {
    openPatientSelection({
        taskType: 'task',
        taskTitle: 'Create Nursing Task',
        onPatientConfirmed: populateAndOpenTaskModal
    });
}

async function saveTask() {
    const uhid = document.getElementById('tskUHID').value;
    const ipd = document.getElementById('tskIPD').value;
    const desc = document.getElementById('tskDesc').value.trim();

    if (!currentSelectedPatient || !uhid || !ipd) {
        showToast('Please select and confirm an admitted patient first', 'error');
        return;
    }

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

let taskSearchTimer = null;

function onTaskSearchInput() {
    clearTimeout(taskSearchTimer);
    taskSearchTimer = setTimeout(() => {
        loadTasks();
    }, 250);
}

function onTaskDatePresetChange() {
    const preset = document.getElementById('taskDatePreset')?.value || 'Today';
    const bounds = calculateDatePresetBounds(preset);
    const fromInput = document.getElementById('taskFromDate');
    const toInput = document.getElementById('taskToDate');
    if (preset !== 'Custom Date Range') {
        if (fromInput) fromInput.value = bounds.from;
        if (toInput) toInput.value = bounds.to;
    }
    loadTasks();
}

function onTaskCustomDateChange(changedField = '') {
    handleNursingCustomDateChange('taskDatePreset', 'taskFromDate', 'taskToDate', loadTasks, changedField);
}

function resetTaskFilters() {
    const searchInput = document.getElementById('taskSearchInput');
    const statusSelect = document.getElementById('taskStatusFilter');
    const typeSelect = document.getElementById('taskTypeFilter');
    const scopeSelect = document.getElementById('taskScopeFilter');

    if (searchInput) searchInput.value = '';
    if (statusSelect) statusSelect.value = '';
    if (typeSelect) typeSelect.value = '';
    if (scopeSelect) scopeSelect.value = 'active';
    resetNursingDateFilter('taskDatePreset', 'taskFromDate', 'taskToDate');

    loadTasks();
}

function initTaskFilters() {
    initNursingDateFilter('taskDatePreset', 'taskFromDate', 'taskToDate');
}

async function loadTaskTypes() {
    const typeSelect = document.getElementById('taskTypeFilter');
    if (!typeSelect) return;
    try {
        const res = await fetch('/api/nursing/task-types');
        const data = await res.json();
        if (data.success && Array.isArray(data.task_types)) {
            const currentVal = typeSelect.value;
            typeSelect.innerHTML = '<option value="">All Task Types</option>' +
                data.task_types.map(t => `<option value="${t}">${t}</option>`).join('');
            if (currentVal) typeSelect.value = currentVal;
        }
    } catch (e) {
        console.error("Error loading task types:", e);
    }
}

async function loadTasks() {
    try {
        const tbody = document.getElementById('tasksTableBody');
        const countEl = document.getElementById('taskRecordCount');
        if (tbody) tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;">Loading tasks...</td></tr>';

        const search = document.getElementById('taskSearchInput')?.value?.trim() || '';
        const preset = document.getElementById('taskDatePreset')?.value || 'Today';
        let fromDate = document.getElementById('taskFromDate')?.value || '';
        let toDate = document.getElementById('taskToDate')?.value || '';
        const status = document.getElementById('taskStatusFilter')?.value || '';
        const taskType = document.getElementById('taskTypeFilter')?.value || '';
        const scope = document.getElementById('taskScopeFilter')?.value || 'active';

        if ((!fromDate || !toDate) && preset === 'Today') {
            const td = getHospitalLocalDate(new Date());
            if (!fromDate) fromDate = td;
            if (!toDate) toDate = td;
        }

        if (fromDate && toDate && fromDate > toDate) {
            toDate = fromDate;
            const toEl = document.getElementById('taskToDate');
            if (toEl) toEl.value = toDate;
        }

        const params = new URLSearchParams();
        if (search) params.append('search', search);
        if (preset) params.append('date_preset', preset);
        if (fromDate) params.append('from_date', fromDate);
        if (toDate) params.append('to_date', toDate);
        if (status) params.append('status', status);
        if (taskType) params.append('task_type', taskType);
        if (scope) params.append('scope', scope);
        params.append('limit', '200');

        const res = await fetch(`/api/nursing/tasks?${params.toString()}`);
        const data = await res.json();

        if (data.success && data.tasks && data.tasks.length > 0) {
            if (countEl) countEl.innerText = `Showing ${data.tasks.length} task${data.tasks.length === 1 ? '' : 's'}`;
            tbody.innerHTML = data.tasks.map(t => {
                const isCompleted = t.status === 'Completed';
                const isVitals = t.task_type && t.task_type.toLowerCase().includes('vital');
                return `
                    <tr>
                        <td><strong>${t.task_no}</strong></td>
                        <td>${t.patient_name || 'N/A'} <span style="font-size:11px; color:#64748b;">(${t.ipd_number})</span></td>
                        <td>${t.ward || ''} - ${t.bed_number || ''}</td>
                        <td><strong>${t.task_type}</strong></td>
                        <td>${t.task_description}</td>
                        <td><span class="badge ${t.priority === 'Urgent' ? 'badge-danger' : (t.priority === 'High' ? 'badge-warning' : 'badge-info')}">${t.priority}</span></td>
                        <td>${formatDisplayDateTime(t.due_date, t.due_time)}</td>
                        <td>${t.assigned_nurse}</td>
                        <td><span class="badge ${isCompleted ? 'badge-success' : (t.status === 'In Progress' ? 'badge-warning' : 'badge-info')}">${t.status}</span></td>
                        <td>
                            <div style="display:flex; gap:4px; align-items:center;">
                                ${!isCompleted && isVitals ? `
                                    <button class="btn-action btn-danger" style="padding:2px 7px; font-size:11px;" title="Record Vitals" onclick="recordVitalsForTask('${t.ipd_number}', ${t.id})"><i class="fas fa-heartbeat"></i> Vitals</button>
                                ` : ''}
                                ${!isCompleted ? `
                                    <button class="btn-action btn-success" style="padding:2px 7px; font-size:11px;" title="Complete Task" onclick="updateTaskStatus(${t.id}, 'Completed')"><i class="fas fa-check"></i> Complete</button>
                                ` : '<span style="color:#16a34a; font-weight:600;"><i class="fas fa-check-double"></i> Done</span>'}
                            </div>
                        </td>
                    </tr>
                `;
            }).join('');
        } else {
            if (countEl) countEl.innerText = 'Showing 0 tasks';
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#64748b; padding:20px;">No tasks match your selected filters</td></tr>';
        }
    } catch (e) {
        console.error("Load Tasks Error:", e);
        const tbody = document.getElementById('tasksTableBody');
        if (tbody) tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#dc2626; padding:20px;">Failed to load nursing tasks</td></tr>';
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
// 7. MEDICINE REQUEST MANAGEMENT (WITH LIVE PHARMACY AUTOCOMPLETE & STOCK)
// ============================================================================

// Autocomplete State
let medAutocompleteEl = null;
let currentActiveMedInput = null;
let currentSuggestions = [];
let currentHighlightedIndex = -1;
let medSearchDebounceTimer = null;
let medSearchAbortController = null;
let latestSearchQuery = '';

function initMedAutocompleteDropdown() {
    if (medAutocompleteEl) return medAutocompleteEl;

    medAutocompleteEl = document.createElement('div');
    medAutocompleteEl.id = 'medAutocompleteDropdown';
    medAutocompleteEl.className = 'med-autocomplete-dropdown';
    document.body.appendChild(medAutocompleteEl);

    // Global listeners to close dropdown on outside click or window resize
    document.addEventListener('click', (e) => {
        if (!medAutocompleteEl.contains(e.target) && (!currentActiveMedInput || e.target !== currentActiveMedInput)) {
            closeMedDropdown();
        }
    });

    window.addEventListener('resize', () => {
        if (medAutocompleteEl.style.display === 'block') {
            repositionMedDropdown();
        }
    });

    // Global capture scroll listener so scrolling ANY element (modal body, table, window) repositions accurately
    window.addEventListener('scroll', () => {
        if (medAutocompleteEl && medAutocompleteEl.style.display === 'block') {
            repositionMedDropdown();
        }
    }, true);

    return medAutocompleteEl;
}

function repositionMedDropdown() {
    if (!currentActiveMedInput || !medAutocompleteEl) return;
    const rect = currentActiveMedInput.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0 || rect.bottom < 0 || rect.top > window.innerHeight) {
        closeMedDropdown();
        return;
    }

    const dropdownWidth = Math.max(rect.width, 420);
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const spaceAbove = rect.top - 10;

    // Open above if not enough space below and more space above
    const shouldOpenAbove = spaceBelow < 220 && spaceAbove > spaceBelow;

    let top;
    let maxHeight;
    if (shouldOpenAbove) {
        maxHeight = Math.min(320, spaceAbove);
        top = Math.max(10, rect.top - maxHeight - 4);
    } else {
        maxHeight = Math.min(320, spaceBelow);
        top = rect.bottom + 4;
    }

    const left = Math.max(10, Math.min(rect.left, window.innerWidth - dropdownWidth - 10));

    medAutocompleteEl.style.top = `${top}px`;
    medAutocompleteEl.style.left = `${left}px`;
    medAutocompleteEl.style.width = `${dropdownWidth}px`;
    medAutocompleteEl.style.maxHeight = `${maxHeight}px`;
}

function closeMedDropdown() {
    if (medAutocompleteEl) {
        medAutocompleteEl.style.display = 'none';
        medAutocompleteEl.innerHTML = '';
    }
    currentSuggestions = [];
    currentHighlightedIndex = -1;
}

function handleMedFocus(e) {
    const input = e.target;
    currentActiveMedInput = input;
    const val = input.value.trim();
    if (val.length >= 1) {
        triggerMedSearch(val, input);
    }
}

function handleMedInput(e) {
    const input = e.target;
    currentActiveMedInput = input;
    const tr = input.closest('tr');

    // If user modifies text, reset previously selected medicine link
    input.dataset.medicineId = '';
    input.dataset.medicineCode = '';
    input.dataset.availableStock = '';
    input.dataset.stockUnit = '';

    if (tr) {
        const idInput = tr.querySelector('.med-id');
        const codeInput = tr.querySelector('.med-code');
        const infoDiv = tr.querySelector('.med-selected-info');
        const badgeContainer = tr.querySelector('.med-stock-container');

        if (idInput) idInput.value = '';
        if (codeInput) codeInput.value = '';
        if (infoDiv) infoDiv.style.display = 'none';
        if (badgeContainer) {
            badgeContainer.innerHTML = `<span class="stock-badge-live stock-badge-unselected"><i class="fas fa-search"></i> Select Med</span>`;
        }
    }

    const val = input.value.trim();
    if (val.length < 1) {
        closeMedDropdown();
        return;
    }

    clearTimeout(medSearchDebounceTimer);
    medSearchDebounceTimer = setTimeout(() => {
        triggerMedSearch(val, input);
    }, 250);
}

async function triggerMedSearch(query, input) {
    initMedAutocompleteDropdown();
    currentActiveMedInput = input;
    latestSearchQuery = query;

    repositionMedDropdown();
    medAutocompleteEl.style.display = 'block';
    medAutocompleteEl.innerHTML = `
        <div class="med-suggest-loading">
            <i class="fas fa-spinner fa-spin"></i> Searching Pharmacy Medicine Master for "${escapeHtml(query)}"...
        </div>
    `;

    if (medSearchAbortController) {
        medSearchAbortController.abort();
    }
    medSearchAbortController = new AbortController();

    try {
        const res = await fetch(`/api/pharmacy/medicines/search?q=${encodeURIComponent(query)}&limit=25`, {
            signal: medSearchAbortController.signal
        });
        const data = await res.json();

        // Check if query is still current
        if (latestSearchQuery !== query) return;

        if (!data.success || !data.items || data.items.length === 0) {
            currentSuggestions = [];
            currentHighlightedIndex = -1;
            medAutocompleteEl.innerHTML = `
                <div class="med-suggest-empty">
                    <i class="fas fa-prescription-bottle-alt" style="font-size:20px; display:block; margin-bottom:6px; color:#94a3b8;"></i>
                    No matching medicines found in Pharmacy Master for "<strong>${escapeHtml(query)}</strong>"
                </div>
            `;
            return;
        }

        currentSuggestions = data.items;
        currentHighlightedIndex = 0;
        renderSuggestionsList(data.items);

    } catch (err) {
        if (err.name === 'AbortError') return;
        console.error("Medicine search fetch error:", err);
        medAutocompleteEl.innerHTML = `
            <div class="med-suggest-error">
                <i class="fas fa-exclamation-triangle"></i> Failed to retrieve Pharmacy stock data
            </div>
        `;
    }
}

function renderSuggestionsList(items) {
    medAutocompleteEl.innerHTML = items.map((item, idx) => {
        const isAvail = item.availableStock > 0;
        const statusBadgeClass = isAvail ? 'stock-badge-available' : 'stock-badge-out';
        const stockTagClass = isAvail ? 'in-stock' : 'out-stock';
        const statusText = item.status || (isAvail ? 'Available' : 'Out of Stock');

        // Format brand & generic name
        let namesDisplay = '';
        if (item.genericName && item.brandName && item.genericName.toLowerCase() !== item.brandName.toLowerCase()) {
            namesDisplay = `${escapeHtml(item.genericName)} (${escapeHtml(item.brandName)})`;
        } else {
            namesDisplay = escapeHtml(item.genericName || item.brandName || 'Pharmacy Item');
        }

        return `
            <div class="med-suggest-item ${idx === currentHighlightedIndex ? 'highlighted' : ''}" data-index="${idx}">
                <div class="med-suggest-header">
                    <span class="med-suggest-name">${escapeHtml(item.name)}</span>
                    <span class="stock-badge-live ${statusBadgeClass}">${statusText}</span>
                </div>
                <div class="med-suggest-meta">
                    <span>${namesDisplay}</span>
                    ${item.strength ? ` &bull; <strong>${escapeHtml(item.strength)}</strong>` : ''}
                    ${item.dosageForm ? ` &bull; <span>${escapeHtml(item.dosageForm)}</span>` : ''}
                </div>
                <div class="med-suggest-footer">
                    <span class="med-stock-tag ${stockTagClass}">
                        <i class="fas fa-boxes"></i> Available Stock: <strong>${item.availableStock} ${escapeHtml(item.stockUnit || 'Units')}</strong>
                    </span>
                    <button type="button" class="med-select-btn" onclick="event.stopPropagation(); selectMedicineSuggestion(${idx});">
                        Select
                    </button>
                </div>
            </div>
        `;
    }).join('');

    // Attach item click and mouseover handlers
    const itemEls = medAutocompleteEl.querySelectorAll('.med-suggest-item');
    itemEls.forEach((el, idx) => {
        el.addEventListener('mouseenter', () => {
            currentHighlightedIndex = idx;
            updateHighlightedItemVisual();
        });
        el.addEventListener('click', () => {
            selectMedicineSuggestion(idx);
        });
    });

    scrollHighlightedIntoView();
}

function updateHighlightedItemVisual() {
    const itemEls = medAutocompleteEl.querySelectorAll('.med-suggest-item');
    itemEls.forEach((el, idx) => {
        if (idx === currentHighlightedIndex) {
            el.classList.add('highlighted');
        } else {
            el.classList.remove('highlighted');
        }
    });
}

function scrollHighlightedIntoView() {
    const itemEls = medAutocompleteEl.querySelectorAll('.med-suggest-item');
    if (itemEls[currentHighlightedIndex]) {
        itemEls[currentHighlightedIndex].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
}

function handleMedKeydown(e) {
    if (!medAutocompleteEl || medAutocompleteEl.style.display !== 'block' || currentSuggestions.length === 0) {
        if (e.key === 'Escape') closeMedDropdown();
        if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            const tr = e.target.closest('tr');
            const strengthInput = tr ? tr.querySelector('.med-strength') : null;
            if (strengthInput) {
                strengthInput.focus();
                strengthInput.select();
            }
        }
        return;
    }

    if (e.key === 'ArrowDown') {
        e.preventDefault();
        currentHighlightedIndex = (currentHighlightedIndex + 1) % currentSuggestions.length;
        updateHighlightedItemVisual();
        scrollHighlightedIntoView();
    } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        currentHighlightedIndex = (currentHighlightedIndex - 1 + currentSuggestions.length) % currentSuggestions.length;
        updateHighlightedItemVisual();
        scrollHighlightedIntoView();
    } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (currentHighlightedIndex >= 0 && currentHighlightedIndex < currentSuggestions.length) {
            selectMedicineSuggestion(currentHighlightedIndex);
        }
    } else if (e.key === 'Escape') {
        e.preventDefault();
        closeMedDropdown();
    } else if (e.key === 'Tab') {
        if (currentHighlightedIndex >= 0 && currentHighlightedIndex < currentSuggestions.length) {
            selectMedicineSuggestion(currentHighlightedIndex);
        } else {
            closeMedDropdown();
        }
    }
}

function selectMedicineSuggestion(index) {
    const item = currentSuggestions[index];
    if (!item || !currentActiveMedInput) return;

    const tr = currentActiveMedInput.closest('tr');
    if (!tr) return;

    // Populate medicine name input
    currentActiveMedInput.value = item.name;
    currentActiveMedInput.dataset.medicineId = item.medicineId;
    currentActiveMedInput.dataset.medicineCode = item.medicineCode;
    currentActiveMedInput.dataset.availableStock = item.availableStock;
    currentActiveMedInput.dataset.stockUnit = item.stockUnit;

    // Populate hidden inputs
    const idInput = tr.querySelector('.med-id');
    const codeInput = tr.querySelector('.med-code');
    if (idInput) idInput.value = item.medicineId;
    if (codeInput) codeInput.value = item.medicineCode;

    // Populate strength and form
    const strengthInput = tr.querySelector('.med-strength');
    if (strengthInput && item.strength) strengthInput.value = item.strength;

    const formSelect = tr.querySelector('.med-form');
    if (formSelect && item.dosageForm) {
        let optExists = false;
        for (let i = 0; i < formSelect.options.length; i++) {
            if (formSelect.options[i].value.toLowerCase() === item.dosageForm.toLowerCase()) {
                formSelect.selectedIndex = i;
                optExists = true;
                break;
            }
        }
        if (!optExists) {
            const opt = new Option(item.dosageForm, item.dosageForm, true, true);
            formSelect.add(opt);
        }
    }

    // Populate verified medicine subtext
    const infoDiv = tr.querySelector('.med-selected-info');
    if (infoDiv) {
        infoDiv.innerHTML = `
            <small style="color:#0369a1; font-weight:600;">
                <i class="fas fa-check-circle text-success"></i> ${escapeHtml(item.medicineCode)} &bull; ${escapeHtml(item.genericName || item.brandName || '')}
            </small>
        `;
        infoDiv.style.display = 'block';
    }

    // Update live stock badge
    const badgeContainer = tr.querySelector('.med-stock-container');
    const qtyInput = tr.querySelector('.med-qty');
    updateRowStockBadge(tr, item.availableStock, item.stockUnit);

    closeMedDropdown();

    // Auto-focus Strength input (Step 2 in sequence: 1. Medicine Name -> 2. Strength -> 3. Dosage Form -> 4. Qty -> 5. Instructions -> 6. Add Medicine button)
    if (strengthInput) {
        strengthInput.focus();
        strengthInput.select();
    } else if (qtyInput) {
        qtyInput.focus();
        qtyInput.select();
    }
}

function updateRowStockBadge(tr, availableStock, unit = 'Tablet') {
    const badgeContainer = tr.querySelector('.med-stock-container');
    const qtyInput = tr.querySelector('.med-qty');
    if (!badgeContainer) return;

    const requestedQty = parseFloat(qtyInput ? qtyInput.value : 1) || 1;

    if (availableStock === null || availableStock === undefined || availableStock === '') {
        badgeContainer.innerHTML = `<span class="stock-badge-live stock-badge-unselected"><i class="fas fa-search"></i> Select Med</span>`;
        return;
    }

    const avail = parseInt(availableStock, 10);

    if (avail === 0) {
        badgeContainer.innerHTML = `
            <span class="stock-badge-live stock-badge-out" title="Available Stock: 0 | Status: Out of Stock">
                <i class="fas fa-times-circle"></i> Out of Stock (0)
            </span>
        `;
        if (qtyInput) qtyInput.style.borderColor = '#dc2626';
    } else if (requestedQty > avail) {
        badgeContainer.innerHTML = `
            <span class="stock-badge-live stock-badge-low" title="Available Stock: ${avail} | Requested: ${requestedQty} | Status: Insufficient Stock">
                <i class="fas fa-exclamation-triangle"></i> Avail: ${avail}
            </span>
        `;
        if (qtyInput) qtyInput.style.borderColor = '#ea580c';
    } else {
        badgeContainer.innerHTML = `
            <span class="stock-badge-live stock-badge-available" title="Available: ${avail} ${escapeHtml(unit)} | Requested: ${requestedQty} | Status: Available">
                <i class="fas fa-check-circle"></i> Avail: ${avail} ${escapeHtml(unit)}
            </span>
        `;
        if (qtyInput) qtyInput.style.borderColor = '#cbd5e1';
    }
}

function handleQtyInput(e) {
    const qtyInput = e.target;
    const tr = qtyInput.closest('tr');
    if (!tr) return;

    const nameInput = tr.querySelector('.med-name');
    const availStock = nameInput && nameInput.dataset.availableStock !== '' ? parseInt(nameInput.dataset.availableStock, 10) : null;
    const unit = nameInput ? nameInput.dataset.stockUnit || 'Tablet' : 'Tablet';

    const val = parseInt(qtyInput.value, 10);
    if (isNaN(val) || val <= 0) {
        qtyInput.style.borderColor = '#dc2626';
    } else {
        qtyInput.style.borderColor = '#cbd5e1';
    }

    if (availStock !== null) {
        updateRowStockBadge(tr, availStock, unit);
    }
}

function populateAndOpenMedRequestModal(pat) {
    if (!pat) return;
    currentSelectedPatient = pat;

    document.getElementById('medPatName').innerText = pat.patient_name || '--';
    document.getElementById('medPatUHID').innerText = pat.uhid || '--';
    document.getElementById('medPatIPD').innerText = pat.ipd_number || '--';
    document.getElementById('medPatWard').innerText = `${pat.ward || 'General'} - Bed ${pat.bed_number || '--'}`;

    // Reset table rows
    document.getElementById('medItemsTableBody').innerHTML = '';
    const firstRow = addMedRow();

    setupMedAddRowBtnEvents();
    setupMedModalGlobalEvents();

    openModal('medRequestModal');

    // Automatically focus the first medicine input
    setTimeout(() => {
        if (firstRow) {
            const nameInput = firstRow.querySelector('.med-name');
            if (nameInput) {
                nameInput.focus();
                nameInput.select();
            }
        }
    }, 60);
}

function selectPatientForMedRequest(ipd) {
    openPatientSelection({
        taskType: 'medicine_request',
        taskTitle: 'Nursing Medicine Request',
        prefillIpd: ipd,
        onPatientConfirmed: populateAndOpenMedRequestModal
    });
}

function openNewMedRequestModal() {
    openPatientSelection({
        taskType: 'medicine_request',
        taskTitle: 'Nursing Medicine Request',
        onPatientConfirmed: populateAndOpenMedRequestModal
    });
}

function addMedRow(name = '', strength = '', form = 'Tablet', qty = 1, inst = '1 Tablet TDS after food', medId = null, availableStock = null, unit = 'Tablet', code = '', generic = '') {
    const tbody = document.getElementById('medItemsTableBody');
    const row = document.createElement('tr');
    row.className = 'med-item-row';

    row.innerHTML = `
        <td style="position: relative;">
            <input type="text" class="med-name" value="${escapeHtml(name)}" data-medicine-id="${medId || ''}" data-medicine-code="${code || ''}" data-available-stock="${availableStock !== null ? availableStock : ''}" data-stock-unit="${unit || 'Tablet'}" placeholder="Type 1–2 letters to search..." autocomplete="off" style="width:100%;" required>
            <input type="hidden" class="med-id" value="${medId || ''}">
            <input type="hidden" class="med-code" value="${code || ''}">
            <div class="med-selected-info" style="${medId ? 'display:block;' : 'display:none;'} font-size:11px; margin-top:2px;">
                <small style="color:#0369a1; font-weight:600;">
                    <i class="fas fa-check-circle text-success"></i> ${escapeHtml(code || '')} ${generic ? `&bull; ${escapeHtml(generic)}` : ''}
                </small>
            </div>
        </td>
        <td><input type="text" class="med-strength" value="${escapeHtml(strength)}" style="width:100%;" placeholder="Strength"></td>
        <td>
            <select class="med-form" style="width:100%;">
                <option value="Tablet" ${form === 'Tablet' ? 'selected' : ''}>Tablet</option>
                <option value="Capsule" ${form === 'Capsule' ? 'selected' : ''}>Capsule</option>
                <option value="Injection" ${form === 'Injection' ? 'selected' : ''}>Injection</option>
                <option value="Ampoule" ${form === 'Ampoule' ? 'selected' : ''}>Ampoule</option>
                <option value="Vial" ${form === 'Vial' ? 'selected' : ''}>Vial</option>
                <option value="Bottle" ${form === 'Bottle' ? 'selected' : ''}>Bottle</option>
                <option value="Syrup" ${form === 'Syrup' ? 'selected' : ''}>Syrup</option>
                <option value="IV Fluid" ${form === 'IV Fluid' ? 'selected' : ''}>IV Fluid</option>
                <option value="Ointment" ${form === 'Ointment' ? 'selected' : ''}>Ointment</option>
            </select>
        </td>
        <td style="text-align:center;">
            <div class="med-stock-container">
                <span class="stock-badge-live ${availableStock !== null ? (availableStock > 0 ? 'stock-badge-available' : 'stock-badge-out') : 'stock-badge-unselected'}">
                    ${availableStock !== null ? (availableStock > 0 ? `<i class="fas fa-check-circle"></i> ${availableStock} ${unit}` : `<i class="fas fa-times-circle"></i> Out of Stock`) : `<i class="fas fa-search"></i> Select Med`}
                </span>
            </div>
        </td>
        <td><input type="number" class="med-qty" value="${qty}" min="1" step="1" style="width:100%; text-align:center;" required autocomplete="off"></td>
        <td><input type="text" class="med-inst" value="${escapeHtml(inst)}" style="width:100%;" placeholder="Dosage / instructions"></td>
        <td style="text-align:center;">
            <button type="button" class="btn-action btn-danger med-delete-btn" tabindex="-1" onclick="removeMedRow(this)" title="Remove medicine (Click or press Shift+Delete)" aria-label="Remove medicine row"><i class="fas fa-trash"></i></button>
        </td>
    `;

    tbody.appendChild(row);

    // Event Listeners for Autocomplete, Stock, and Keyboard Navigation Order
    const nameInput = row.querySelector('.med-name');
    const strengthInput = row.querySelector('.med-strength');
    const formSelect = row.querySelector('.med-form');
    const qtyInput = row.querySelector('.med-qty');
    const instInput = row.querySelector('.med-inst');

    nameInput.addEventListener('input', handleMedInput);
    nameInput.addEventListener('focus', handleMedFocus);
    nameInput.addEventListener('keydown', handleMedKeydown);

    // Step 2: Strength Enter navigation -> moves to Dosage Form
    strengthInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            if (formSelect) formSelect.focus();
        }
    });

    // Step 3: Dosage Form Enter navigation -> moves to Qty
    formSelect.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            if (qtyInput) {
                qtyInput.focus();
                qtyInput.select();
            }
        }
    });

    // Step 4: Qty Input and Enter navigation -> moves to Instructions
    qtyInput.addEventListener('input', handleQtyInput);
    qtyInput.addEventListener('change', handleQtyInput);
    qtyInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            if (instInput) {
                instInput.focus();
                instInput.select();
            }
        }
    });

    // Step 5: Instructions navigation -> Moves directly to Add Medicine button on Tab or Enter
    instInput.addEventListener('keydown', function(e) {
        if (e.key === 'Tab' && !e.shiftKey) {
            e.preventDefault();
            e.stopPropagation();
            const addBtn = document.getElementById('medAddRowBtn');
            if (addBtn) addBtn.focus();
        } else if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            const addBtn = document.getElementById('medAddRowBtn');
            if (addBtn) addBtn.focus();
        }
    });

    // Shift+Delete or Alt+Delete shortcut for accessible row deletion via keyboard
    row.addEventListener('keydown', function(e) {
        if (e.key === 'Delete' && (e.shiftKey || e.altKey)) {
            e.preventDefault();
            const deleteBtn = row.querySelector('.med-delete-btn');
            if (deleteBtn) removeMedRow(deleteBtn);
        }
    });

    initMedAutocompleteDropdown();
    setupMedAddRowBtnEvents();
    return row;
}

// Guard against duplicate row creation on Enter or rapid clicks
let isAddingMedRow = false;
function handleAddMedRowClick(e) {
    if (e) {
        if (typeof e.preventDefault === 'function') e.preventDefault();
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
    }
    if (isAddingMedRow) return;
    isAddingMedRow = true;
    setTimeout(() => { isAddingMedRow = false; }, 250);

    const newRow = addMedRow();
    if (newRow) {
        const nameInput = newRow.querySelector('.med-name');
        if (nameInput) {
            setTimeout(() => {
                nameInput.focus();
                nameInput.select();
            }, 30);
        }
    }
    return newRow;
}

function setupMedAddRowBtnEvents() {
    const addBtn = document.getElementById('medAddRowBtn');
    if (!addBtn || addBtn.dataset.eventsAttached === 'true') return;
    addBtn.dataset.eventsAttached = 'true';

    addBtn.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            handleAddMedRowClick(e);
        } else if (e.key === 'Tab' && e.shiftKey) {
            e.preventDefault();
            e.stopPropagation();
            // Focus instructions field of the last medicine row
            const rows = document.querySelectorAll('#medItemsTableBody tr.med-item-row');
            if (rows.length > 0) {
                const lastInst = rows[rows.length - 1].querySelector('.med-inst');
                if (lastInst) lastInst.focus();
            }
        } else if (e.key === 'Tab' && !e.shiftKey) {
            e.preventDefault();
            e.stopPropagation();
            // Move focus to modal footer actions (Save Draft / Submit Request)
            const draftBtn = document.getElementById('medSaveDraftBtn') || document.querySelector('#medRequestModal .modal-footer button');
            if (draftBtn) draftBtn.focus();
        }
    });
}

function setupMedModalGlobalEvents() {
    const modal = document.getElementById('medRequestModal');
    if (!modal || modal.dataset.globalEventsAttached === 'true') return;
    modal.dataset.globalEventsAttached = 'true';

    modal.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
            const target = e.target;
            // Prevent Enter from submitting the entire medicine request when inside inputs/buttons
            if (target && target.tagName !== 'TEXTAREA' && !target.classList.contains('btn-success') && target.id !== 'medSubmitBtn' && target.id !== 'medSaveDraftBtn') {
                if (target.id !== 'medAddRowBtn') {
                    e.preventDefault();
                }
            }
        }
    });
}

function removeMedRow(btn) {
    const tr = btn.closest('tr');
    if (!tr) return;
    const tbody = document.getElementById('medItemsTableBody');
    const allRows = tbody ? Array.from(tbody.querySelectorAll('tr.med-item-row')) : [];
    const index = allRows.indexOf(tr);

    tr.remove();
    closeMedDropdown();

    const remainingRows = tbody ? Array.from(tbody.querySelectorAll('tr.med-item-row')) : [];
    if (remainingRows.length > 0) {
        const nextRow = remainingRows[index] || remainingRows[remainingRows.length - 1];
        const nextInput = nextRow ? nextRow.querySelector('.med-name') : null;
        if (nextInput) nextInput.focus();
    } else {
        const addBtn = document.getElementById('medAddRowBtn');
        if (addBtn) addBtn.focus();
    }
}

async function saveMedicineRequest(status) {
    if (!currentSelectedPatient) {
        showToast('Please select an admitted patient first', 'error');
        return;
    }

    const rows = document.querySelectorAll('#medItemsTableBody tr');
    if (rows.length === 0) {
        showToast('At least one medicine item is required', 'error');
        return;
    }

    const items = [];
    const seenMedIds = new Set();
    const discreteForms = ['Tablet', 'Capsule', 'Ampoule', 'Vial', 'Bottle'];

    for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const nameInput = r.querySelector('.med-name');
        const name = nameInput ? nameInput.value.trim() : '';
        const medId = nameInput ? nameInput.dataset.medicineId : '';
        const medCode = nameInput ? nameInput.dataset.medicineCode : '';
        const availStockStr = nameInput ? nameInput.dataset.availableStock : '';
        const unit = nameInput ? nameInput.dataset.stockUnit || 'Tablet' : 'Tablet';
        const dosageForm = r.querySelector('.med-form') ? r.querySelector('.med-form').value : 'Tablet';

        if (!name) {
            showToast(`Row #${i + 1}: Please enter or search a medicine name`, 'error');
            if (nameInput) nameInput.focus();
            return;
        }

        // Enforce selection from Pharmacy Medicine Master
        if (!medId) {
            showToast(`Row #${i + 1}: "${name}" must be selected from the Pharmacy autocomplete suggestions`, 'error');
            if (nameInput) {
                nameInput.focus();
                triggerMedSearch(name, nameInput);
            }
            return;
        }

        // Enforce no duplicate medicines in the same request
        if (seenMedIds.has(medId)) {
            showToast(`Row #${i + 1}: Duplicate medicine "${name}" detected. Please combine quantities into a single row or choose a different medicine.`, 'error');
            if (nameInput) nameInput.focus();
            return;
        }
        seenMedIds.add(medId);

        const rawQty = r.querySelector('.med-qty').value;
        const qtyVal = Number(rawQty);
        if (isNaN(qtyVal) || qtyVal <= 0) {
            showToast(`Row #${i + 1}: Quantity for "${name}" must be a valid number greater than zero`, 'error');
            r.querySelector('.med-qty').focus();
            return;
        }

        // Validate whole unit for discrete dosage forms
        if (discreteForms.includes(dosageForm) && !Number.isInteger(qtyVal)) {
            showToast(`Row #${i + 1}: Requested quantity for "${name}" (${dosageForm}) must be a whole unit (integer).`, 'error');
            r.querySelector('.med-qty').focus();
            return;
        }

        const availStock = availStockStr !== '' ? parseInt(availStockStr, 10) : null;
        if (status === 'Submitted' && availStock !== null && qtyVal > availStock) {
            showToast(`Row #${i + 1}: Requested quantity (${qtyVal}) exceeds available stock (${availStock}) for "${name}". Please adjust quantity.`, 'error');
            r.querySelector('.med-qty').focus();
            return;
        }

        items.push({
            medicine_id: parseInt(medId, 10),
            medicine_name: name,
            medicine_code: medCode,
            strength: r.querySelector('.med-strength').value.trim(),
            dosage_form: dosageForm,
            requested_quantity: qtyVal,
            unit: unit,
            instructions: r.querySelector('.med-inst').value.trim()
        });
    }

    if (items.length === 0) {
        showToast('Please enter valid medicines', 'error');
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
        requested_by: 'Staff Nurse',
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
            showToast(`Medicine request ${d.request_number} ${status === 'Draft' ? 'saved as Draft' : 'submitted to Doctor'} successfully!`, 'success');
            closeModal('medRequestModal');
            loadMedicineRequests();
            loadDashboardStats();
        } else {
            showToast(`Request Failed: ${d.message}`, 'error');
        }
    } catch (e) {
        showToast(`Server error: ${e.message}`, 'error');
    }
}

let medReqSearchTimer = null;
function onMedReqSearchInput() {
    clearTimeout(medReqSearchTimer);
    medReqSearchTimer = setTimeout(() => {
        loadMedicineRequests();
    }, 250);
}

let medicineRequestFiltersInitialized = false;
async function initMedicineRequestFilters() {
    initNursingDateFilter('medReqDatePreset', 'medReqFromDate', 'medReqToDate');
    if (medicineRequestFiltersInitialized) return;
    medicineRequestFiltersInitialized = true;
    await loadMedicineRequestDepartments();
    await loadMedicineRequestWards();
}

async function loadMedicineRequestDepartments() {
    const deptSelect = document.getElementById('medReqDeptFilter');
    if (!deptSelect) return;
    try {
        const res = await fetch('/api/nursing/departments');
        const data = await res.json();
        if (data.success && Array.isArray(data.departments)) {
            const currentVal = deptSelect.value;
            deptSelect.innerHTML = '<option value="">All Departments</option>' +
                data.departments.map(d => `<option value="${d.id}" data-name="${escapeHtml(d.name)}">${escapeHtml(d.name)}</option>`).join('');
            if (currentVal) deptSelect.value = currentVal;
        }
    } catch (e) {
        console.error("Error loading medicine request departments:", e);
    }
}

async function loadMedicineRequestWards(deptId = '') {
    const wardSelect = document.getElementById('medReqWardFilter');
    if (!wardSelect) return;
    try {
        let url = '/api/nursing/wards';
        if (deptId && deptId !== 'All Departments') {
            url += `?department_id=${encodeURIComponent(deptId)}`;
        }
        const res = await fetch(url);
        const data = await res.json();
        const wards = (data.success && Array.isArray(data.wards)) ? data.wards : [];
        const currentVal = wardSelect.value;
        wardSelect.innerHTML = '<option value="">All Wards</option>' +
            wards.map(w => `<option value="${escapeHtml(w)}">${escapeHtml(w)}</option>`).join('');
        if (currentVal && wards.includes(currentVal)) {
            wardSelect.value = currentVal;
        } else {
            wardSelect.value = '';
        }
    } catch (e) {
        console.error("Error loading medicine request wards:", e);
        wardSelect.innerHTML = '<option value="">All Wards</option>';
    }
}

async function onMedReqDeptChange() {
    const deptSelect = document.getElementById('medReqDeptFilter');
    const deptVal = deptSelect ? deptSelect.value : '';
    await loadMedicineRequestWards(deptVal);
    loadMedicineRequests();
}

function onMedReqDatePresetChange() {
    const preset = document.getElementById('medReqDatePreset')?.value || 'Today';
    const bounds = calculateDatePresetBounds(preset);
    const fromInput = document.getElementById('medReqFromDate');
    const toInput = document.getElementById('medReqToDate');
    if (preset !== 'Custom Date Range') {
        if (fromInput) fromInput.value = bounds.from;
        if (toInput) toInput.value = bounds.to;
    }
    loadMedicineRequests();
}

function onMedReqCustomDateChange(changedField = '') {
    handleNursingCustomDateChange('medReqDatePreset', 'medReqFromDate', 'medReqToDate', loadMedicineRequests, changedField);
}

async function resetMedicineRequestFilters() {
    const searchInput = document.getElementById('medReqSearchInput');
    const deptSelect = document.getElementById('medReqDeptFilter');
    const wardSelect = document.getElementById('medReqWardFilter');
    const statusSelect = document.getElementById('medReqStatusFilter');

    if (searchInput) searchInput.value = '';
    if (deptSelect) deptSelect.value = '';
    if (statusSelect) statusSelect.value = '';
    resetNursingDateFilter('medReqDatePreset', 'medReqFromDate', 'medReqToDate');

    await loadMedicineRequestWards('');
    if (wardSelect) wardSelect.value = '';

    loadMedicineRequests();
}

async function loadMedicineRequests() {
    try {
        const tbody = document.getElementById('medicineRequestsTableBody');
        const countEl = document.getElementById('medReqRecordCount');
        if (tbody) tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;">Loading medicine requests...</td></tr>';

        const search = document.getElementById('medReqSearchInput')?.value?.trim() || '';
        const dept = document.getElementById('medReqDeptFilter')?.value || '';
        const ward = document.getElementById('medReqWardFilter')?.value || '';
        const status = document.getElementById('medReqStatusFilter')?.value || '';
        const preset = document.getElementById('medReqDatePreset')?.value || 'Today';
        let fromDate = document.getElementById('medReqFromDate')?.value || '';
        let toDate = document.getElementById('medReqToDate')?.value || '';

        if ((!fromDate || !toDate) && preset === 'Today') {
            const td = getHospitalLocalDate(new Date());
            if (!fromDate) fromDate = td;
            if (!toDate) toDate = td;
        }

        if (fromDate && toDate && fromDate > toDate) {
            toDate = fromDate;
            const toEl = document.getElementById('medReqToDate');
            if (toEl) toEl.value = toDate;
        }

        const params = new URLSearchParams();
        if (search) params.append('search', search);
        if (dept && dept !== 'All Departments') params.append('department_id', dept);
        if (ward && ward !== 'All Wards') params.append('ward', ward);
        if (status) params.append('status', status);
        if (preset) params.append('date_preset', preset);
        if (fromDate) params.append('from_date', fromDate);
        if (toDate) params.append('to_date', toDate);
        params.append('limit', '200');

        const res = await fetch(`/api/nursing/medicine-requests?${params.toString()}`);
        const data = await res.json();

        if (data.success && data.requests && data.requests.length > 0) {
            if (tbody) {
                tbody.innerHTML = data.requests.map(r => `
                    <tr>
                        <td><strong>${escapeHtml(r.request_number)}</strong></td>
                        <td>${formatDisplayDate(r.request_date)}</td>
                        <td>${escapeHtml(r.patient_name || '--')}</td>
                        <td>${escapeHtml(r.uhid || '--')}</td>
                        <td>${escapeHtml(r.ipd_number || '--')}</td>
                        <td>${escapeHtml(r.ward || '')} - ${escapeHtml(r.bed_number || '')}</td>
                        <td><span class="badge badge-info">${r.item_count || 1} Meds</span></td>
                        <td><span class="badge ${r.priority === 'STAT' ? 'badge-danger' : (r.priority === 'Urgent' ? 'badge-warning' : 'badge-info')}">${escapeHtml(r.priority || 'Routine')}</span></td>
                        <td><span class="badge ${r.status === 'Approved' ? 'badge-success' : (r.status === 'Rejected' ? 'badge-danger' : 'badge-warning')}">${escapeHtml(r.status || 'Draft')}</span></td>
                        <td>${escapeHtml(r.approved_by || '--')}</td>
                        <td>
                            <button class="btn-action btn-secondary" style="padding:2px 7px; font-size:11px;" onclick="viewMedRequestDetail('${r.id}')"><i class="fas fa-eye"></i> View</button>
                        </td>
                    </tr>
                `).join('');
            }
            if (countEl) countEl.innerText = `Showing ${data.requests.length} request${data.requests.length === 1 ? '' : 's'}`;
        } else {
            if (tbody) tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; color:#64748b;">No medicine requests found</td></tr>';
            if (countEl) countEl.innerText = 'Showing 0 requests';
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
    document.getElementById('hoDate').value = getLocalDateString();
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

let shiftHandoverFiltersInitialized = false;
async function initShiftHandoverFilters() {
    initNursingDateFilter('shDatePreset', 'shFromDate', 'shToDate');
    if (shiftHandoverFiltersInitialized) return;
    shiftHandoverFiltersInitialized = true;
    await loadShiftHandoverDepartments();
    await loadShiftHandoverWards();
}

async function loadShiftHandoverDepartments() {
    const deptSelect = document.getElementById('shDeptFilter');
    if (!deptSelect) return;
    try {
        const res = await fetch('/api/nursing/departments');
        const data = await res.json();
        if (data.success && Array.isArray(data.departments)) {
            const currentVal = deptSelect.value;
            deptSelect.innerHTML = '<option value="">All Departments</option>' +
                data.departments.map(d => `<option value="${d.id}" data-name="${escapeHtml(d.name)}">${escapeHtml(d.name)}</option>`).join('');
            if (currentVal) deptSelect.value = currentVal;
        }
    } catch (e) {
        console.error("Error loading shift handover departments:", e);
    }
}

async function loadShiftHandoverWards(deptId = '') {
    const wardSelect = document.getElementById('shWardFilter');
    if (!wardSelect) return;
    try {
        let url = '/api/nursing/wards';
        if (deptId && deptId !== 'All Departments') {
            url += `?department_id=${encodeURIComponent(deptId)}`;
        }
        const res = await fetch(url);
        const data = await res.json();
        const wards = (data.success && Array.isArray(data.wards)) ? data.wards : [];
        const currentVal = wardSelect.value;
        wardSelect.innerHTML = '<option value="">All Wards</option>' +
            wards.map(w => `<option value="${escapeHtml(w)}">${escapeHtml(w)}</option>`).join('');
        if (currentVal && wards.includes(currentVal)) {
            wardSelect.value = currentVal;
        } else {
            wardSelect.value = '';
        }
    } catch (e) {
        console.error("Error loading shift handover wards:", e);
        wardSelect.innerHTML = '<option value="">All Wards</option>';
    }
}

async function onShiftHandoverDeptChange() {
    const deptSelect = document.getElementById('shDeptFilter');
    const deptVal = deptSelect ? deptSelect.value : '';
    await loadShiftHandoverWards(deptVal);
    loadShiftHandovers();
}

function onShiftHandoverDatePresetChange() {
    const preset = document.getElementById('shDatePreset')?.value || 'Today';
    const bounds = calculateDatePresetBounds(preset);
    const fromInput = document.getElementById('shFromDate');
    const toInput = document.getElementById('shToDate');
    if (preset !== 'Custom Date Range') {
        if (fromInput) fromInput.value = bounds.from;
        if (toInput) toInput.value = bounds.to;
    }
    loadShiftHandovers();
}

function onShiftHandoverCustomDateChange(changedField = '') {
    handleNursingCustomDateChange('shDatePreset', 'shFromDate', 'shToDate', loadShiftHandovers, changedField);
}

async function resetShiftHandoverFilters() {
    const deptSelect = document.getElementById('shDeptFilter');
    const wardSelect = document.getElementById('shWardFilter');

    if (deptSelect) deptSelect.value = '';
    resetNursingDateFilter('shDatePreset', 'shFromDate', 'shToDate');

    await loadShiftHandoverWards('');
    if (wardSelect) wardSelect.value = '';

    loadShiftHandovers();
}

async function loadShiftHandovers() {
    try {
        const tbody = document.getElementById('shiftHandoversTableBody');
        const countEl = document.getElementById('shRecordCount');
        if (tbody) tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;">Loading shift handovers...</td></tr>';

        const dept = document.getElementById('shDeptFilter')?.value || '';
        const ward = document.getElementById('shWardFilter')?.value || '';
        const preset = document.getElementById('shDatePreset')?.value || 'Today';
        let fromDate = document.getElementById('shFromDate')?.value || '';
        let toDate = document.getElementById('shToDate')?.value || '';

        if ((!fromDate || !toDate) && preset === 'Today') {
            const td = getHospitalLocalDate(new Date());
            if (!fromDate) fromDate = td;
            if (!toDate) toDate = td;
        }

        if (fromDate && toDate && fromDate > toDate) {
            toDate = fromDate;
            const toEl = document.getElementById('shToDate');
            if (toEl) toEl.value = toDate;
        }

        const params = new URLSearchParams();
        if (dept && dept !== 'All Departments') params.append('department_id', dept);
        if (ward && ward !== 'All Wards') params.append('ward', ward);
        if (preset) params.append('date_preset', preset);
        if (fromDate) params.append('from_date', fromDate);
        if (toDate) params.append('to_date', toDate);
        params.append('limit', '200');

        const res = await fetch(`/api/nursing/handovers?${params.toString()}`);
        const data = await res.json();

        if (data.success && data.handovers && data.handovers.length > 0) {
            if (tbody) {
                tbody.innerHTML = data.handovers.map(h => `
                    <tr>
                        <td><strong>${escapeHtml(h.handover_number)}</strong></td>
                        <td>${formatDisplayDate(h.handover_date)}</td>
                        <td>${escapeHtml(h.ward || '--')}</td>
                        <td>${escapeHtml(h.outgoing_shift || '--')}</td>
                        <td>${escapeHtml(h.incoming_shift || '--')}</td>
                        <td>${h.patient_count || 0} / <strong style="color:#dc2626;">${h.critical_patients_count || 0}</strong></td>
                        <td>${escapeHtml(h.handed_over_by || '--')}</td>
                        <td>${escapeHtml(h.received_by || '--')}</td>
                        <td><span class="badge ${h.status === 'Acknowledged' ? 'badge-success' : 'badge-warning'}">${escapeHtml(h.status || 'Submitted')}</span></td>
                        <td>
                            ${h.status !== 'Acknowledged' ? `
                                <button class="btn-action btn-success" style="padding:2px 7px; font-size:11px;" onclick="acknowledgeHandover(${h.id})"><i class="fas fa-check"></i> Acknowledge</button>
                            ` : '<span style="color:#16a34a; font-weight:600;"><i class="fas fa-check-circle"></i> Confirmed</span>'}
                        </td>
                    </tr>
                `).join('');
            }
            if (countEl) countEl.innerText = `Showing ${data.handovers.length} handover${data.handovers.length === 1 ? '' : 's'}`;
        } else {
            if (tbody) tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#64748b;">No shift handovers found</td></tr>';
            if (countEl) countEl.innerText = 'Showing 0 handovers';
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

function onReportDatePresetChange() {
    const preset = document.getElementById('reportDatePreset')?.value || 'Today';
    const bounds = calculateDatePresetBounds(preset);
    const fromInput = document.getElementById('reportFromDate');
    const toInput = document.getElementById('reportToDate');
    if (preset !== 'Custom Date Range') {
        if (fromInput) fromInput.value = bounds.from;
        if (toInput) toInput.value = bounds.to;
    }
    loadActivityReports();
}

function onReportCustomDateChange(changedField = '') {
    handleNursingCustomDateChange('reportDatePreset', 'reportFromDate', 'reportToDate', loadActivityReports, changedField);
}

function resetReportFilters() {
    const typeSelect = document.getElementById('reportActivityTypeFilter');

    if (typeSelect) typeSelect.value = '';
    resetNursingDateFilter('reportDatePreset', 'reportFromDate', 'reportToDate');

    loadActivityReports();
}

function initReportFilters() {
    initNursingDateFilter('reportDatePreset', 'reportFromDate', 'reportToDate');
}

function printActivityReport() {
    window.print();
}

async function loadActivityReports() {
    try {
        const tbody = document.getElementById('activityReportTableBody');
        const countEl = document.getElementById('reportRecordCount');
        const printFilterLbl = document.getElementById('reportPrintFilterLabel');

        if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;">Loading activity report...</td></tr>';

        const preset = document.getElementById('reportDatePreset')?.value || 'Today';
        let fromDate = document.getElementById('reportFromDate')?.value || '';
        let toDate = document.getElementById('reportToDate')?.value || '';
        const activityType = document.getElementById('reportActivityTypeFilter')?.value || '';

        if ((!fromDate || !toDate) && preset === 'Today') {
            const td = getHospitalLocalDate(new Date());
            if (!fromDate) fromDate = td;
            if (!toDate) toDate = td;
        }

        // Validate date boundaries
        if (fromDate && toDate && fromDate > toDate) {
            toDate = fromDate;
            const toEl = document.getElementById('reportToDate');
            if (toEl) toEl.value = toDate;
        }

        // Update print subtitle label
        if (printFilterLbl) {
            let dateText = preset === 'Today' ? 'Today' : preset;
            if (fromDate && toDate) {
                dateText = `${fromDate} to ${toDate} (${preset})`;
            } else if (fromDate) {
                dateText = `From ${fromDate}`;
            } else if (toDate) {
                dateText = `Up to ${toDate}`;
            }
            const typeText = activityType || 'All Activities';
            printFilterLbl.innerText = `${dateText} | ${typeText}`;
        }

        const params = new URLSearchParams();
        if (preset) params.append('date_preset', preset);
        if (fromDate) params.append('from_date', fromDate);
        if (toDate) params.append('to_date', toDate);
        if (activityType) params.append('activity_type', activityType);
        params.append('limit', '500');

        const url = `/api/nursing/reports/activity?${params.toString()}`;
        const res = await fetch(url);
        const data = await res.json();

        const activities = (data.success && Array.isArray(data.activities)) ? data.activities : [];

        if (countEl) {
            countEl.innerText = `Showing ${activities.length} record${activities.length === 1 ? '' : 's'}`;
        }

        if (activities.length > 0) {
            tbody.innerHTML = activities.map(a => `
                <tr>
                    <td><span class="badge badge-info">${escapeHtml(a.activity_type)}</span></td>
                    <td><strong>${escapeHtml(a.ref_no)}</strong></td>
                    <td>${formatDisplayDate(a.activity_date)}${a.activity_time ? ' <small style="color:#64748b;">' + escapeHtml(a.activity_time) + '</small>' : ''}</td>
                    <td>${escapeHtml(a.staff_name || 'N/A')}</td>
                    <td>${escapeHtml(a.ipd_number || '--')}</td>
                    <td><span class="badge ${a.status === 'Submitted' || a.status === 'Completed' || a.status === 'Approved' ? 'badge-success' : 'badge-warning'}">${escapeHtml(a.status || 'Active')}</span></td>
                    <td>${escapeHtml(a.summary || '--')}</td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b; padding:20px;">No activity recorded for selected filters</td></tr>';
        }
    } catch (e) {
        console.error("Load Reports Error:", e);
        const tbody = document.getElementById('activityReportTableBody');
        if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#dc2626; padding:20px;">Failed to load activity report</td></tr>';
    }
}

// =========================================================================
// PATIENT CLINICAL SUMMARY MODULE LOGIC
// =========================================================================

let currentClinicalSummaryData = null;

function onOpenClinicalSummaryView() {
    const input = document.getElementById('csSearchInput');
    if (input) {
        // If a patient is already selected elsewhere and no summary loaded, suggest pre-filling
        if (!currentClinicalSummaryData && window.selectedPatientState && window.selectedPatientState.ipd_number) {
            input.value = window.selectedPatientState.ipd_number;
            searchPatientClinicalSummary(window.selectedPatientState.ipd_number);
        } else {
            input.focus();
        }
    }
}

function onClinicalSummarySearchClick() {
    const input = document.getElementById('csSearchInput');
    const query = input ? input.value.trim() : '';
    if (!query) {
        showToast('Please enter an IPD Number or UHID to search', 'warning');
        if (input) input.focus();
        return;
    }
    const fromDate = document.getElementById('csFromDate')?.value || '';
    const toDate = document.getElementById('csToDate')?.value || '';
    searchPatientClinicalSummary(query, fromDate, toDate);
}

async function searchPatientClinicalSummary(query, fromDate = '', toDate = '') {
    const loading = document.getElementById('csLoadingIndicator');
    const alertBox = document.getElementById('csAlertBox');
    const alertMsg = document.getElementById('csAlertMessage');
    const emptyState = document.getElementById('csInitialEmptyState');
    const workspace = document.getElementById('csActiveWorkspace');

    if (loading) loading.style.display = 'block';
    if (alertBox) alertBox.style.display = 'none';

    try {
        let url = `/api/nursing/patient-clinical-summary?ipd=${encodeURIComponent(query)}`;
        if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
        if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;

        const res = await fetch(url);
        const data = await res.json();

        if (loading) loading.style.display = 'none';

        if (!res.ok || !data.success) {
            currentClinicalSummaryData = null;
            if (emptyState) emptyState.style.display = 'block';
            if (workspace) workspace.style.display = 'none';

            const errMsg = data.message || 'No patient or admission found for the entered identifier.';
            if (alertMsg) alertMsg.textContent = errMsg;
            if (alertBox) alertBox.style.display = 'flex';
            showToast(errMsg, 'error');
            return;
        }

        // Search successful
        currentClinicalSummaryData = data;
        if (emptyState) emptyState.style.display = 'none';
        if (workspace) workspace.style.display = 'block';

        renderClinicalSummary(data);

    } catch (err) {
        console.error("Clinical Summary Fetch Error:", err);
        if (loading) loading.style.display = 'none';
        if (alertMsg) alertMsg.textContent = 'Server error communicating with HIMS clinical records: ' + err.message;
        if (alertBox) alertBox.style.display = 'flex';
        showToast('Error loading clinical summary', 'error');
    }
}

function clearClinicalSummarySearch() {
    const input = document.getElementById('csSearchInput');
    const fromDate = document.getElementById('csFromDate');
    const toDate = document.getElementById('csToDate');
    const alertBox = document.getElementById('csAlertBox');
    const emptyState = document.getElementById('csInitialEmptyState');
    const workspace = document.getElementById('csActiveWorkspace');

    if (input) input.value = '';
    if (fromDate) fromDate.value = '';
    if (toDate) toDate.value = '';
    if (alertBox) alertBox.style.display = 'none';
    if (emptyState) emptyState.style.display = 'block';
    if (workspace) workspace.style.display = 'none';

    currentClinicalSummaryData = null;
}

let csDateDebounceTimer = null;
function applyClinicalSummaryDateFilter(isSilent = false, changedField = '') {
    if (!currentClinicalSummaryData || !currentClinicalSummaryData.admission) {
        if (!isSilent) showToast('Please search for a patient first before filtering dates', 'warning');
        return;
    }
    const fromInput = document.getElementById('csFromDate');
    const toInput = document.getElementById('csToDate');
    let fromDate = fromInput?.value || '';
    let toDate = toInput?.value || '';
    if (fromDate && toDate && fromDate > toDate) {
        if (changedField === 'from' && toInput) {
            toInput.value = fromDate;
            toDate = fromDate;
        } else if (changedField === 'to' && fromInput) {
            fromInput.value = toDate;
            fromDate = toDate;
        } else if (toInput) {
            toInput.value = fromDate;
            toDate = fromDate;
        }
    }
    clearTimeout(csDateDebounceTimer);
    csDateDebounceTimer = setTimeout(() => {
        searchPatientClinicalSummary(currentClinicalSummaryData.admission.ipd_number, fromDate, toDate);
    }, 150);
}

function resetClinicalSummaryDateFilter() {
    const fromDate = document.getElementById('csFromDate');
    const toDate = document.getElementById('csToDate');
    if (fromDate) fromDate.value = '';
    if (toDate) toDate.value = '';
    if (currentClinicalSummaryData && currentClinicalSummaryData.admission) {
        searchPatientClinicalSummary(currentClinicalSummaryData.admission.ipd_number, '', '');
    }
}

function onAdmissionSelectedChange(selectedIpd) {
    if (!selectedIpd) return;
    const fromDate = document.getElementById('csFromDate')?.value || '';
    const toDate = document.getElementById('csToDate')?.value || '';
    const input = document.getElementById('csSearchInput');
    if (input) input.value = selectedIpd;
    searchPatientClinicalSummary(selectedIpd, fromDate, toDate);
}

function renderClinicalSummary(data) {
    const pat = data.patient || {};
    const adm = data.admission || {};
    const sc = data.summaryCards || {};

    // 1. Patient Identification Header
    document.getElementById('csPatName').textContent = pat.patient_name || '--';
    document.getElementById('csPatGenderAge').textContent = `(${pat.gender || '--'}, ${pat.age || '--'} ${pat.age_unit || 'Yrs'})`;
    document.getElementById('csPatUHID').textContent = pat.uhid || '--';
    document.getElementById('csPatIPD').textContent = adm.ipd_number || '--';
    document.getElementById('csPatPhone').textContent = pat.phone || '--';

    document.getElementById('csAdmDateTime').textContent = formatDisplayDate(adm.admission_date);
    document.getElementById('csAdmDept').textContent = adm.department_name || '--';
    document.getElementById('csAdmDoctor').textContent = adm.doctor_name || '--';
    document.getElementById('csAdmWardBed').textContent = `${adm.ward || '--'} / Bed ${adm.bed_number || '--'}`;
    document.getElementById('csAdmDiagnosis').textContent = adm.provisional_diagnosis || 'None recorded';
    document.getElementById('csAdmAllergies').textContent = pat.known_allergies || 'None recorded';
    document.getElementById('csAdmBloodGroup').textContent = pat.blood_group || 'Not recorded';
    document.getElementById('csAdmDischargeDate').textContent = formatDisplayDate(adm.discharge_date || (data.discharge?.discharge_date || ''));

    // Status Badge
    const badge = document.getElementById('csAdmStatusBadge');
    if (badge) {
        const st = (adm.status || 'Admitted').toLowerCase();
        if (st === 'admitted') {
            badge.className = 'cs-badge cs-badge-success';
            badge.textContent = 'Currently Admitted';
        } else if (st === 'discharged') {
            badge.className = 'cs-badge cs-badge-warning';
            badge.textContent = 'Discharged';
        } else if (st === 'transferred') {
            badge.className = 'cs-badge cs-badge-info';
            badge.textContent = 'Transferred';
        } else {
            badge.className = 'cs-badge cs-badge-secondary';
            badge.textContent = adm.status || 'Inpatient';
        }
    }

    // Multi-admission Switcher
    const switcher = document.getElementById('csAdmissionSelector');
    if (switcher) {
        if (data.allAdmissions && data.allAdmissions.length > 0) {
            switcher.innerHTML = data.allAdmissions.map(a => `
                <option value="${a.ipd_number}" ${a.ipd_number === adm.ipd_number ? 'selected' : ''}>
                    ${a.ipd_number} (${formatDisplayDate(a.admission_date)} - ${a.status || 'Admitted'})
                </option>
            `).join('');
        } else {
            switcher.innerHTML = `<option value="${adm.ipd_number}" selected>${adm.ipd_number} (Current)</option>`;
        }
    }

    // 2. Summary KPI Cards
    document.getElementById('csKpiTimelineCount').textContent = (data.timeline || []).length;
    
    const vitalsKpi = document.getElementById('csKpiLatestVitals');
    if (sc.latestVitals) {
        const isAbn = sc.latestVitals.is_abnormal;
        vitalsKpi.innerHTML = `${isAbn ? '<span style="color:#dc2626;">⚠️ </span>' : ''}${sc.latestVitals.bp} | ${sc.latestVitals.pulse}`;
    } else {
        vitalsKpi.textContent = 'Not Recorded';
    }

    document.getElementById('csKpiActiveRx').textContent = sc.activePrescriptionsCount || 0;
    document.getElementById('csKpiPendingMedReqs').textContent = sc.pendingMedRequestsCount || 0;
    document.getElementById('csKpiAssessmentsCount').textContent = sc.assessmentsCount || 0;
    document.getElementById('csKpiDoctorNotesCount').textContent = sc.doctorNotesCount || 0;
    document.getElementById('csKpiInvestigationsCount').textContent = sc.investigationsCount || 0;
    document.getElementById('csKpiBillingBalance').textContent = `₹${Number(sc.billingBalance || 0).toLocaleString('en-IN')}`;

    // 3. Render Sub-Tabs
    renderOverviewSubTab(data);
    renderClinicalTimeline(data.timeline || []);
    renderNursingSubTab(data);
    renderVitalsSubTab(data.vitalSigns || [], sc.latestVitals);
    renderVitalsChart(data.vitalSigns || []);
    renderMedicationsSubTab(data.prescriptions || [], data.medicineRequests || [], data.pharmacySales || []);
    renderDoctorNotesSubTab(data.doctorNotes || {}, data.doctorFollowUps || []);
    renderInvestigationsSubTab(data.labReports || [], data.radiologyReports || []);
    renderProceduresSubTab(data.otProcedures || []);
    renderBillingSubTab(data.billingSummary || {});

    // Ensure default sub-tab is Overview
    switchCsSubTab('overview');
}

let csVitalsChartInstance = null;

function renderVitalsChart(vitals) {
    const canvas = document.getElementById('csVitalsChart');
    if (!canvas) return;

    if (csVitalsChartInstance) {
        csVitalsChartInstance.destroy();
        csVitalsChartInstance = null;
    }

    if (!window.Chart) {
        console.warn("Chart.js is not loaded");
        return;
    }

    if (!vitals || vitals.length === 0) {
        const ctx = canvas.getContext('2d');
        if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
        return;
    }

    // Chronological order for chart trend
    const chronologicalVitals = [...vitals].sort((a, b) => {
        const d1 = `${a.reading_date} ${a.reading_time || '00:00:00'}`;
        const d2 = `${b.reading_date} ${b.reading_time || '00:00:00'}`;
        return d1.localeCompare(d2);
    });

    const labels = chronologicalVitals.map(v => `${v.reading_date} ${v.reading_time || ''}`.trim());
    const systolic = chronologicalVitals.map(v => v.blood_pressure_systolic ?? null);
    const diastolic = chronologicalVitals.map(v => v.blood_pressure_diastolic ?? null);
    const pulse = chronologicalVitals.map(v => v.pulse_rate ?? null);
    const temp = chronologicalVitals.map(v => v.temperature ?? null);
    const spo2 = chronologicalVitals.map(v => v.spo2 ?? null);

    csVitalsChartInstance = new Chart(canvas, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'BP Systolic (mmHg)',
                    data: systolic,
                    borderColor: '#ef4444',
                    backgroundColor: 'rgba(239, 68, 68, 0.1)',
                    tension: 0.25,
                    borderWidth: 2,
                    pointRadius: 4
                },
                {
                    label: 'BP Diastolic (mmHg)',
                    data: diastolic,
                    borderColor: '#f97316',
                    backgroundColor: 'rgba(249, 115, 22, 0.1)',
                    tension: 0.25,
                    borderWidth: 2,
                    pointRadius: 4
                },
                {
                    label: 'Pulse (bpm)',
                    data: pulse,
                    borderColor: '#0284c7',
                    backgroundColor: 'rgba(2, 132, 199, 0.1)',
                    tension: 0.25,
                    borderWidth: 2,
                    pointRadius: 4
                },
                {
                    label: 'Temp (°F)',
                    data: temp,
                    borderColor: '#8b5cf6',
                    backgroundColor: 'rgba(139, 92, 246, 0.1)',
                    tension: 0.25,
                    borderWidth: 2,
                    pointRadius: 4
                },
                {
                    label: 'SpO2 (%)',
                    data: spo2,
                    borderColor: '#10b981',
                    backgroundColor: 'rgba(16, 185, 129, 0.1)',
                    tension: 0.25,
                    borderWidth: 2,
                    pointRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'index',
                intersect: false
            },
            plugins: {
                legend: {
                    position: 'top',
                    labels: {
                        boxWidth: 12,
                        font: { size: 11 }
                    }
                },
                tooltip: {
                    backgroundColor: '#1e293b'
                }
            },
            scales: {
                y: {
                    beginAtZero: false,
                    grid: {
                        color: '#f1f5f9'
                    }
                },
                x: {
                    grid: {
                        color: '#f8fafc'
                    },
                    ticks: {
                        font: { size: 10 }
                    }
                }
            }
        }
    });
}

function renderOverviewSubTab(data) {
    const pat = data.patient || {};
    const adm = data.admission || {};
    const sc = data.summaryCards || {};

    // 1. Status banner
    const ovAdmStatus = document.getElementById('csOverviewAdmStatus');
    if (ovAdmStatus) {
        ovAdmStatus.textContent = adm.status === 'Admitted' ? 'Currently Admitted' : (adm.status || 'Admitted');
        ovAdmStatus.className = adm.status === 'Admitted' ? 'cs-badge cs-badge-success' : 'cs-badge cs-badge-secondary';
    }
    const ovDiag = document.getElementById('csOverviewDiagnosis');
    if (ovDiag) ovDiag.textContent = adm.provisional_diagnosis || 'None recorded';

    const ovWardBed = document.getElementById('csOverviewWardBed');
    if (ovWardBed) ovWardBed.textContent = `${adm.ward || '--'} / Bed ${adm.bed_number || '--'}`;

    const ovDoctor = document.getElementById('csOverviewDoctor');
    if (ovDoctor) ovDoctor.textContent = adm.doctor_name || '--';

    const ovAllergies = document.getElementById('csOverviewAllergies');
    if (ovAllergies) ovAllergies.textContent = pat.known_allergies || 'None recorded';

    // 2. Latest Vitals Snapshot
    const lv = sc.latestVitals;
    const ovBp = document.getElementById('csOvBP');
    const ovPulse = document.getElementById('csOvPulse');
    const ovTemp = document.getElementById('csOvTemp');
    const ovSpO2 = document.getElementById('csOvSpO2');
    const ovRR = document.getElementById('csOvRR');
    const ovSugar = document.getElementById('csOvSugar');
    const ovTime = document.getElementById('csOvVitalsTimestamp');

    if (ovBp) ovBp.textContent = lv ? (lv.bp || '--') : '--';
    if (ovPulse) ovPulse.textContent = lv ? (lv.pulse || '--') : '--';
    if (ovTemp) ovTemp.textContent = lv ? (lv.temp || '--') : '--';
    if (ovSpO2) ovSpO2.textContent = lv ? (lv.spo2 || '--') : '--';
    if (ovRR) ovRR.textContent = lv && lv.details?.respiratory_rate ? `${lv.details.respiratory_rate}/min` : '--';
    if (ovSugar) ovSugar.textContent = lv && lv.details?.blood_sugar ? `${lv.details.blood_sugar} mg/dL` : '--';
    if (ovTime) ovTime.textContent = lv ? `Recorded: ${lv.date || ''} ${lv.time || ''}` : 'No vitals recorded';

    // 3. Active Prescriptions Snapshot
    const rxContainer = document.getElementById('csOverviewActiveRxContainer');
    if (rxContainer) {
        const pres = data.prescriptions || [];
        if (pres.length > 0) {
            rxContainer.innerHTML = pres.map(p => {
                const meds = (p.items || []).map(i => `<strong>${i.medicine_name}</strong> (${i.dosage || ''} ${i.frequency || ''} ${i.duration || ''})`).join('<br>');
                return `
                    <div style="border-bottom:1px solid #e2e8f0; padding:6px 0; margin-bottom:6px;">
                        <div style="display:flex; justify-content:space-between; font-weight:600; color:#0369a1;">
                            <span>${p.prescription_number || 'Rx'} (Dr. ${p.doctor_name || '--'})</span>
                            <span style="font-size:11px; color:#64748b;">${p.prescription_date}</span>
                        </div>
                        <div style="font-size:12px; color:#1e293b; margin-top:2px;">${meds || 'Medications prescribed'}</div>
                    </div>
                `;
            }).join('');
        } else {
            rxContainer.innerHTML = '<div style="color:#64748b; padding:10px; text-align:center;">No doctor prescriptions on record.</div>';
        }
    }

    // 4. Latest Nursing Assessment & Notes Card
    const nursingNotesCard = document.getElementById('csOverviewNursingNotesCard');
    if (nursingNotesCard) {
        const asms = data.nursingAssessments || [];
        const notes = data.nursingNotes || [];
        if (asms.length > 0 || notes.length > 0) {
            let html = '';
            if (asms.length > 0) {
                const latestAsm = asms[0];
                html += `
                    <div style="margin-bottom:8px;">
                        <div style="font-weight:600; color:#0f172a;">${latestAsm.assessment_type || 'General'} Assessment (${latestAsm.assessment_no || '--'})</div>
                        <div style="font-size:12px; color:#475569; margin:2px 0;">
                            <strong>Complaints:</strong> ${latestAsm.chief_complaint || 'None'} | <strong>Pain:</strong> ${latestAsm.pain_score ?? 0}/10 | <strong>Fall Risk:</strong> ${latestAsm.fall_risk_level || 'Low'}
                        </div>
                        <div style="font-size:11px; color:#64748b;">${formatDisplayDateTime(latestAsm.assessment_date, latestAsm.assessment_time)} | Nurse: ${latestAsm.nurse_name || 'Staff Nurse'}</div>
                    </div>
                `;
            }
            if (notes.length > 0) {
                const latestNote = notes[0];
                html += `
                    <div style="border-top:1px dashed #cbd5e1; padding-top:6px; margin-top:6px;">
                        <div style="font-size:12px; font-weight:600; color:#0369a1;">Latest Note: ${latestNote.note_type}</div>
                        <div style="font-size:12px; color:#334155;">${latestNote.note_content}</div>
                        <div style="font-size:11px; color:#64748b; margin-top:2px;">${latestNote.date_time} | ${latestNote.nurse_name}</div>
                    </div>
                `;
            }
            nursingNotesCard.innerHTML = html;
        } else {
            nursingNotesCard.innerHTML = '<div style="color:#64748b;">No nursing assessments or notes recorded.</div>';
        }
    }

    // 5. Latest Doctor Round / Progress Note Card
    const doctorNotesCard = document.getElementById('csOverviewDoctorNotesCard');
    if (doctorNotesCard) {
        const rounds = (data.doctorNotes && data.doctorNotes.rounds) || [];
        const consults = (data.doctorNotes && data.doctorNotes.consultations) || [];
        if (rounds.length > 0) {
            const lr = rounds[0];
            doctorNotesCard.innerHTML = `
                <div>
                    <div style="font-weight:600; color:#0f172a;">Dr. ${lr.doctor_name || '--'} (${lr.round_no || 'Round'})</div>
                    <div style="font-size:12px; color:#475569; margin:3px 0;">
                        <strong>Status:</strong> <span class="badge ${lr.clinical_status === 'Critical' ? 'badge-danger' : 'badge-success'}">${lr.clinical_status || 'Stable'}</span>
                        &nbsp;|&nbsp; <strong>Plan:</strong> ${lr.treatment_plan || 'Continue treatment'}
                    </div>
                    <div style="font-size:12px; color:#334155; margin-bottom:4px;">
                        <strong>Instructions for Nurse:</strong> ${lr.instructions_for_nurse || 'Monitor vitals'}
                    </div>
                    <div style="font-size:11px; color:#64748b;">${lr.round_date} ${lr.round_time || ''}</div>
                </div>
            `;
        } else if (consults.length > 0) {
            const lc = consults[0];
            doctorNotesCard.innerHTML = `
                <div>
                    <div style="font-weight:600; color:#0f172a;">Dr. ${lc.doctor_name || '--'} (${lc.department_name || 'Consultation'})</div>
                    <div style="font-size:12px; color:#475569; margin:3px 0;">
                        <strong>Diagnosis:</strong> ${lc.diagnosis_description || lc.chief_complaint || '--'}
                    </div>
                    <div style="font-size:12px; color:#334155;"><strong>Plan:</strong> ${lc.treatment_plan || '--'}</div>
                    <div style="font-size:11px; color:#64748b; margin-top:3px;">${lc.consultation_date} ${lc.consultation_time || ''}</div>
                </div>
            `;
        } else {
            doctorNotesCard.innerHTML = '<div style="color:#64748b;">No doctor daily progress notes recorded.</div>';
        }
    }

    // 6. Recent Clinical Activity Stream (top 5 from timeline)
    const recentActivityContainer = document.getElementById('csOverviewRecentActivityContainer');
    if (recentActivityContainer) {
        const top5 = (data.timeline || []).slice(0, 5);
        if (top5.length > 0) {
            recentActivityContainer.innerHTML = top5.map(item => `
                <div style="display:flex; align-items:flex-start; gap:12px; padding:10px 0; border-bottom:1px solid #f1f5f9;">
                    <div style="width:32px; height:32px; border-radius:50%; background:${item.icon_color || '#0284c7'}15; color:${item.icon_color || '#0284c7'}; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
                        <i class="fas ${item.icon || 'fa-notes-medical'}"></i>
                    </div>
                    <div style="flex:1; min-width:0;">
                        <div style="display:flex; justify-content:space-between; align-items:center;">
                            <strong style="font-size:13px; color:#0f172a;">${item.title}</strong>
                            <span style="font-size:11.5px; color:#64748b;"><i class="far fa-clock"></i> ${item.date_display}</span>
                        </div>
                        <div style="font-size:12px; color:#475569; margin:2px 0;">${item.summary}</div>
                        <div style="font-size:11px; color:#64748b;">Recorded by: ${item.author} (${item.department || '--'})</div>
                    </div>
                    <button type="button" class="btn-action btn-secondary" style="padding:2px 8px; font-size:11px; align-self:center;" onclick="showClinicalRecordDetails('${item.id}')">
                        Details
                    </button>
                </div>
            `).join('');
        } else {
            recentActivityContainer.innerHTML = '<div style="color:#64748b; text-align:center; padding:12px;">No recent clinical activities.</div>';
        }
    }
}

function renderNursingSubTab(data) {
    // 1. Nursing Notes History (Section 5)
    const notesBody = document.getElementById('csNursingNotesTableBody');
    if (notesBody) {
        const notes = data.nursingNotes || [];
        if (notes.length > 0) {
            notesBody.innerHTML = notes.map(n => `
                <tr>
                    <td><strong>${n.date_time || n.date}</strong></td>
                    <td><span class="badge badge-info">${n.note_type}</span></td>
                    <td style="font-size:12.5px;">${n.note_content}</td>
                    <td>${n.nurse_name || 'Staff Nurse'}</td>
                    <td>${n.ward || '--'} / Bed ${n.bed_number || '--'}</td>
                    <td><span style="font-size:11.5px; color:#64748b;">${n.related_record || '--'}</span></td>
                    <td>
                        <button type="button" class="btn-action btn-secondary" style="padding:3px 8px; font-size:11px;" onclick="showGenericRecordModal('Nursing Note', ${JSON.stringify(n).replace(/"/g, '&quot;')})">
                            <i class="fas fa-eye"></i> Full Note
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            notesBody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b;">No nursing notes recorded.</td></tr>';
        }
    }

    // 2. Assessments (Section 7)
    renderAssessmentsSubTab(data.nursingAssessments || []);

    // 3. Care Plans (Section 8) & Tasks (Section 9)
    renderCarePlansSubTab(data.carePlans || [], data.nursingTasks || []);

    // 4. Ward Shift Handovers (Section 9)
    const handoversBody = document.getElementById('csHandoversTableBody');
    if (handoversBody) {
        const handovers = data.wardShiftHandovers || [];
        if (handovers.length > 0) {
            handoversBody.innerHTML = handovers.map(h => `
                <tr style="background:#f8fafc;">
                    <td><strong>${h.handover_no || '--'}</strong></td>
                    <td>${formatDisplayDate(h.handover_date)}</td>
                    <td><span class="badge badge-info">${h.outgoing_shift || '--'}</span></td>
                    <td><span class="badge badge-success">${h.incoming_shift || '--'}</span></td>
                    <td>${h.handed_over_by || 'Staff Nurse'}</td>
                    <td>${h.bed_occupancy || h.total_patients || '--'}</td>
                    <td style="font-size:12px;">${h.general_observations || h.pending_tasks || '--'}</td>
                    <td><span class="badge badge-secondary">${h.status || 'Completed'}</span></td>
                    <td>
                        <button type="button" class="btn-action btn-secondary" style="padding:3px 8px; font-size:11px;" onclick="showGenericRecordModal('Ward Shift Handover', ${JSON.stringify(h).replace(/"/g, '&quot;')})">
                            <i class="fas fa-eye"></i> Details
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            handoversBody.innerHTML = '<tr><td colspan="9" style="text-align:center; color:#64748b;">No ward handovers recorded for this ward.</td></tr>';
        }
    }
}

function switchCsSubTab(tabName) {
    document.querySelectorAll('.cs-subtab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.cs-subview').forEach(view => view.style.display = 'none');

    const tabMap = {
        'overview': { btn: 'btnCsSubOverview', view: 'csSubViewOverview' },
        'timeline': { btn: 'btnCsSubTimeline', view: 'csSubViewTimeline' },
        'nursing': { btn: 'btnCsSubNursing', view: 'csSubViewNursing' },
        'assessments': { btn: 'btnCsSubNursing', view: 'csSubViewNursing', scrollTo: 'csAssessmentsSection' },
        'carePlans': { btn: 'btnCsSubNursing', view: 'csSubViewNursing', scrollTo: 'csCarePlansSection' },
        'tasks': { btn: 'btnCsSubNursing', view: 'csSubViewNursing', scrollTo: 'csTasksSection' },
        'vitals': { btn: 'btnCsSubVitals', view: 'csSubViewVitals' },
        'medications': { btn: 'btnCsSubMedications', view: 'csSubViewMedications' },
        'doctor': { btn: 'btnCsSubDoctor', view: 'csSubViewDoctor' },
        'investigations': { btn: 'btnCsSubInvestigations', view: 'csSubViewInvestigations' },
        'procedures': { btn: 'btnCsSubProcedures', view: 'csSubViewProcedures' },
        'billing': { btn: 'btnCsSubBilling', view: 'csSubViewBilling' }
    };

    const target = tabMap[tabName] || tabMap['overview'];
    const btnEl = document.getElementById(target.btn);
    const viewEl = document.getElementById(target.view);
    if (btnEl) btnEl.classList.add('active');
    if (viewEl) viewEl.style.display = 'block';

    if (target.scrollTo) {
        setTimeout(() => {
            const el = document.getElementById(target.scrollTo);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 50);
    }

    if (tabName === 'vitals' && currentClinicalSummaryData) {
        setTimeout(() => {
            renderVitalsChart(currentClinicalSummaryData.vitalSigns || []);
        }, 50);
    }
}

function filterSummaryTimeline() {
    if (!currentClinicalSummaryData || !currentClinicalSummaryData.timeline) return;

    const typeFilter = document.getElementById('csTimelineTypeFilter')?.value || 'ALL';
    const sortOrder = document.getElementById('csTimelineSort')?.value || 'DESC';

    let filtered = [...currentClinicalSummaryData.timeline];

    if (typeFilter !== 'ALL') {
        filtered = filtered.filter(item => {
            if (typeFilter === 'NURSING_NOTE') {
                return item.type === 'NURSING_NOTE' || (item.id && item.id.startsWith('note-'));
            }
            if (typeFilter === 'VITAL_SIGNS') {
                return item.type === 'VITAL_SIGNS';
            }
            if (typeFilter === 'NURSING_ASSESSMENT') {
                return item.type === 'NURSING_ASSESSMENT';
            }
            if (typeFilter === 'CARE_PLAN') {
                return item.type === 'CARE_PLAN';
            }
            if (typeFilter === 'NURSING_TASK') {
                return item.type === 'NURSING_TASK';
            }
            if (typeFilter === 'MEDICATION') {
                return item.type === 'PRESCRIPTION' || item.type === 'MEDICINE_REQUEST' || item.type === 'PHARMACY_DISPENSED';
            }
            if (typeFilter === 'DOCTOR_NOTE') {
                return item.type === 'DOCTOR_ROUND' || item.type === 'DOCTOR_CONSULTATION' || item.type === 'DOCTOR_FOLLOWUP';
            }
            if (typeFilter === 'LABORATORY_REPORT') {
                return item.type === 'LABORATORY_REPORT';
            }
            if (typeFilter === 'RADIOLOGY_REPORT') {
                return item.type === 'RADIOLOGY_REPORT';
            }
            if (typeFilter === 'PROCEDURE_OT') {
                return item.type === 'PROCEDURE_OT';
            }
            if (typeFilter === 'OTHER') {
                return ['ADMISSION', 'DISCHARGE', 'BED_TRANSFER'].includes(item.type);
            }
            return item.type === typeFilter;
        });
    }

    filtered.sort((a, b) => {
        const comp = (b.timestamp || '').localeCompare(a.timestamp || '');
        return sortOrder === 'ASC' ? -comp : comp;
    });

    renderClinicalTimeline(filtered);
}

function renderClinicalTimeline(items) {
    const container = document.getElementById('csTimelineContainer');
    const emptyMsg = document.getElementById('csTimelineEmptyMessage');
    if (!container) return;

    if (!items || items.length === 0) {
        container.innerHTML = '';
        if (emptyMsg) emptyMsg.style.display = 'block';
        return;
    }

    if (emptyMsg) emptyMsg.style.display = 'none';

    container.innerHTML = items.map(item => `
        <div class="cs-timeline-item" id="${item.id}">
            <div class="cs-timeline-marker" style="background:${item.icon_color || '#0284c7'};">
                <i class="fas ${item.icon || 'fa-notes-medical'}"></i>
            </div>
            <div class="cs-timeline-card">
                <div class="cs-timeline-header">
                    <div class="cs-timeline-title">
                        <span style="color:${item.icon_color || '#0284c7'}; margin-right:6px;"><i class="fas ${item.icon}"></i></span>
                        ${item.title}
                    </div>
                    <div style="display:flex; align-items:center; gap:8px;">
                        <span class="cs-badge ${item.status_class || 'cs-badge-info'}">${item.status || 'Recorded'}</span>
                        <span style="font-size:12px; font-weight:600; color:#64748b;"><i class="far fa-clock"></i> ${item.date_display}</span>
                    </div>
                </div>
                <div class="cs-timeline-body">
                    ${item.summary || '--'}
                </div>
                <div class="cs-timeline-footer">
                    <div>
                        <strong>Recorded By:</strong> ${item.author || 'Staff'} &nbsp;|&nbsp;
                        <strong>Department/Ward:</strong> ${item.department || '--'}
                    </div>
                    <div>
                        <button type="button" class="btn-action btn-secondary" style="padding:3px 10px; font-size:11.5px;" onclick="showClinicalRecordDetails('${item.id}')">
                            <i class="fas fa-eye"></i> View Details
                        </button>
                    </div>
                </div>
            </div>
        </div>
    `).join('');
}

function renderDoctorNotesSubTab(doctorNotes, followUps = []) {
    const roundsBody = document.getElementById('csDoctorRoundsTableBody');
    const rounds = (doctorNotes && doctorNotes.rounds) || [];
    if (roundsBody) {
        if (rounds.length > 0) {
            roundsBody.innerHTML = rounds.map(r => `
                <tr>
                    <td><strong>${formatDisplayDateTime(r.round_date, r.round_time)}</strong></td>
                    <td><span class="badge badge-info">${r.round_no || 'Round'}</span></td>
                    <td>Dr. ${r.doctor_name || '--'}</td>
                    <td><span class="badge ${r.clinical_status === 'Critical' ? 'badge-danger' : 'badge-success'}">${r.clinical_status || 'Stable'}</span></td>
                    <td>${r.notes || r.clinical_examination || '--'}</td>
                    <td>${r.treatment_plan || '--'}</td>
                    <td>${r.instructions_for_nurse || '--'}</td>
                    <td>
                        <button type="button" class="btn-action btn-secondary" style="padding:3px 8px; font-size:11px;" onclick="showClinicalRecordDetails('rnd-${r.id}')">
                            <i class="fas fa-eye"></i> Full Note
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            roundsBody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#64748b;">No doctor daily rounds recorded.</td></tr>';
        }
    }

    const consultBody = document.getElementById('csDoctorConsultTableBody');
    const consults = (doctorNotes && doctorNotes.consultations) || [];
    if (consultBody) {
        if (consults.length > 0) {
            consultBody.innerHTML = consults.map(c => `
                <tr>
                    <td><strong>${formatDisplayDateTime(c.consultation_date, c.consultation_time)}</strong></td>
                    <td><strong>${c.consultation_no || '--'}</strong></td>
                    <td>Dr. ${c.doctor_name || '--'}</td>
                    <td>${c.department_name || '--'}</td>
                    <td>${c.diagnosis_description || c.chief_complaint || '--'}</td>
                    <td>${c.treatment_plan || '--'}</td>
                    <td>
                        <button type="button" class="btn-action btn-secondary" style="padding:3px 8px; font-size:11px;" onclick="showClinicalRecordDetails('cns-${c.id}')">
                            <i class="fas fa-eye"></i> Full Note
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            consultBody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b;">No doctor consultations recorded.</td></tr>';
        }
    }

    const fuBody = document.getElementById('csDoctorFollowUpsTableBody');
    if (fuBody) {
        if (followUps && followUps.length > 0) {
            fuBody.innerHTML = followUps.map(f => `
                <tr>
                    <td><strong>${formatDisplayDate(f.follow_up_date)}</strong></td>
                    <td>Dr. ${f.doctor_name || '--'}</td>
                    <td>${f.instructions || '--'}</td>
                    <td><span class="badge badge-info">${f.status || 'Active'}</span></td>
                    <td>
                        <button type="button" class="btn-action btn-secondary" style="padding:3px 8px; font-size:11px;" onclick="showClinicalRecordDetails('fu-${f.id}')">
                            <i class="fas fa-eye"></i> Full Note
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            fuBody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#64748b;">No doctor follow-ups recorded.</td></tr>';
        }
    }
}

function renderAssessmentsSubTab(assessments) {
    const tbody = document.getElementById('csAssessmentsTableBody');
    if (!tbody) return;
    if (assessments && assessments.length > 0) {
        tbody.innerHTML = assessments.map(a => `
            <tr>
                <td><strong>${a.assessment_no || '--'}</strong></td>
                <td>${formatDisplayDateTime(a.assessment_date, a.assessment_time)}</td>
                <td><span class="badge badge-info">${a.assessment_type || 'General'}</span></td>
                <td>${a.chief_complaint || '--'}</td>
                <td><strong>${a.pain_score ?? 0}</strong>/10</td>
                <td><span class="badge ${a.fall_risk_level === 'High Risk' ? 'badge-danger' : 'badge-success'}">${a.fall_risk_level || 'Low'}</span></td>
                <td>${a.mobility_status || 'Independent'}</td>
                <td><span style="color:${a.allergies ? '#dc2626' : '#64748b'};">${a.allergies || 'None'}</span></td>
                <td>${a.nurse_name || 'Staff Nurse'}</td>
                <td><span class="badge badge-success">${a.status || 'Submitted'}</span></td>
                <td>
                    <button type="button" class="btn-action btn-secondary" style="padding:3px 8px; font-size:11px;" onclick="showClinicalRecordDetails('asm-${a.id}')">
                        <i class="fas fa-eye"></i> Details
                    </button>
                </td>
            </tr>
        `).join('');
    } else {
        tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; color:#64748b;">No nursing assessments recorded.</td></tr>';
    }
}

function renderVitalsSubTab(vitals, latestVitals) {
    // Top card
    const cardBp = document.getElementById('csVitBP');
    const cardPulse = document.getElementById('csVitPulse');
    const cardTemp = document.getElementById('csVitTemp');
    const cardRR = document.getElementById('csVitRR');
    const cardSpO2 = document.getElementById('csVitSpO2');
    const cardSugar = document.getElementById('csVitSugar');
    const timestamp = document.getElementById('csLatestVitalsTimestamp');

    if (latestVitals) {
        if (cardBp) cardBp.textContent = latestVitals.bp || '--';
        if (cardPulse) cardPulse.textContent = latestVitals.pulse || '--';
        if (cardTemp) cardTemp.textContent = latestVitals.temp || '--';
        if (cardRR) cardRR.textContent = latestVitals.details?.respiratory_rate ? `${latestVitals.details.respiratory_rate}/min` : '--';
        if (cardSpO2) cardSpO2.textContent = latestVitals.spo2 || '--';
        if (cardSugar) cardSugar.textContent = latestVitals.details?.blood_sugar ? `${latestVitals.details.blood_sugar} mg/dL` : '--';
        if (timestamp) timestamp.textContent = `Recorded: ${formatDisplayDateTime(latestVitals.date, latestVitals.time)}`;
    } else {
        if (cardBp) cardBp.textContent = '--';
        if (cardPulse) cardPulse.textContent = '--';
        if (cardTemp) cardTemp.textContent = '--';
        if (cardRR) cardRR.textContent = '--';
        if (cardSpO2) cardSpO2.textContent = '--';
        if (cardSugar) cardSugar.textContent = '--';
        if (timestamp) timestamp.textContent = 'No vitals recorded';
    }

    // Historical table
    const tbody = document.getElementById('csVitalsTableBody');
    if (!tbody) return;
    if (vitals && vitals.length > 0) {
        tbody.innerHTML = vitals.map(v => `
            <tr style="${v.is_abnormal ? 'background-color:#fff5f5;' : ''}">
                <td><strong>${formatDisplayDate(v.reading_date)}</strong> ${v.reading_time || ''}</td>
                <td><strong>${v.blood_pressure_systolic ?? '--'}/${v.blood_pressure_diastolic ?? '--'}</strong></td>
                <td>${v.pulse_rate ? v.pulse_rate + ' bpm' : '--'}</td>
                <td>${v.temperature ? v.temperature + ' °F' : '--'}</td>
                <td>${v.respiratory_rate ? v.respiratory_rate + '/min' : '--'}</td>
                <td>${v.spo2 ? v.spo2 + '%' : '--'}</td>
                <td>${v.blood_sugar ? v.blood_sugar + ' mg/dL' : '--'}</td>
                <td>${v.weight ? v.weight + ' kg' : '--'}</td>
                <td>
                    ${v.is_abnormal ? '<span class="badge badge-danger">Critical Alert</span>' : '<span class="badge badge-success">Normal</span>'}
                </td>
                <td>${v.recorded_by || 'Staff Nurse'}</td>
                <td>
                    <button type="button" class="btn-action btn-secondary" style="padding:3px 8px; font-size:11px;" onclick="showClinicalRecordDetails('vit-${v.id}')">
                        <i class="fas fa-eye"></i> Details
                    </button>
                </td>
            </tr>
        `).join('');
    } else {
        tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; color:#64748b;">No vital signs recorded.</td></tr>';
    }
}

function renderCarePlansSubTab(carePlans, tasks) {
    const cpBody = document.getElementById('csCarePlansTableBody');
    if (cpBody) {
        if (carePlans && carePlans.length > 0) {
            const isAdmitted = currentClinicalSummaryData?.admission?.status === 'Admitted';
            cpBody.innerHTML = carePlans.map(cp => {
                const planNo = cp.care_plan_no || cp.plan_no || '--';
                const need = cp.identified_need || cp.nursing_need || '--';
                const goal = cp.goal || cp.care_goal || '--';
                const intervention = cp.planned_intervention || cp.planned_interventions || '--';
                const isActive = (cp.status || 'Active') === 'Active';

                return `
                <tr>
                    <td><strong>${planNo}</strong></td>
                    <td>${escapeHtml(need)}</td>
                    <td>${escapeHtml(goal)}</td>
                    <td>${escapeHtml(intervention)}</td>
                    <td>${formatDisplayDate(cp.start_date)}</td>
                    <td>${formatDisplayDate(cp.review_date)}</td>
                    <td><span class="badge ${isActive ? 'badge-success' : 'badge-secondary'}">${cp.status || 'Active'}</span></td>
                    <td>${cp.created_by || cp.responsible_staff || 'Staff Nurse'}</td>
                    <td>
                        <div style="display:flex; gap:4px; align-items:center;">
                            <button type="button" class="btn-action btn-secondary" style="padding:3px 8px; font-size:11px;" onclick="showGenericRecordModal('Care Plan', ${JSON.stringify(cp).replace(/"/g, '&quot;')})">
                                <i class="fas fa-eye"></i> Details
                            </button>
                            ${isAdmitted && isActive ? `
                                <button type="button" class="btn-action btn-success" style="padding:3px 7px; font-size:11px;" title="Achieve Care Plan" onclick="updateCarePlanStatus(${cp.id}, 'Achieved')">
                                    <i class="fas fa-check"></i>
                                </button>
                            ` : ''}
                        </div>
                    </td>
                </tr>
                `;
            }).join('');
        } else {
            cpBody.innerHTML = '<tr><td colspan="9" style="text-align:center; color:#64748b;">No care plans created for this patient.</td></tr>';
        }
    }

    const tskBody = document.getElementById('csTasksTableBody');
    if (tskBody) {
        if (tasks && tasks.length > 0) {
            tskBody.innerHTML = tasks.map(t => `
                <tr>
                    <td><strong>${t.task_no || '--'}</strong></td>
                    <td>${t.task_description || '--'}</td>
                    <td>${formatDisplayDateTime(t.due_date, t.due_time)}</td>
                    <td><span class="badge ${t.priority === 'High' ? 'badge-danger' : 'badge-info'}">${t.priority || 'Routine'}</span></td>
                    <td>${t.assigned_nurse || 'Staff Nurse'}</td>
                    <td><span class="badge ${t.status === 'Completed' ? 'badge-success' : 'badge-warning'}">${t.status || 'Pending'}</span></td>
                    <td>${t.completion_notes || '--'}</td>
                    <td>
                        <button type="button" class="btn-action btn-secondary" style="padding:3px 8px; font-size:11px;" onclick="showGenericRecordModal('Nursing Task', ${JSON.stringify(t).replace(/"/g, '&quot;')})">
                            <i class="fas fa-eye"></i> Details
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            tskBody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#64748b;">No nursing tasks scheduled.</td></tr>';
        }
    }
}

function renderMedicationsSubTab(prescriptions, medRequests, pharmacySales) {
    // A. Doctor Prescriptions
    const rxBody = document.getElementById('csPrescriptionsTableBody');
    if (rxBody) {
        if (prescriptions && prescriptions.length > 0) {
            rxBody.innerHTML = prescriptions.map(p => {
                const meds = (p.items || []).map(i => `${i.medicine_name} (${i.dosage || ''} ${i.frequency || ''} ${i.duration || ''})`).join('<br>');
                return `
                    <tr>
                        <td><strong>${p.prescription_number || '--'}</strong></td>
                        <td>${formatDisplayDate(p.prescription_date)}</td>
                        <td>Dr. ${p.doctor_name || '--'}</td>
                        <td style="font-size:12.5px;">${meds || 'No items'}</td>
                        <td>${p.advice_instructions || '--'}</td>
                        <td><span class="badge badge-success">${p.status || 'Active'}</span></td>
                        <td>
                            <button type="button" class="btn-action btn-secondary" style="padding:3px 8px; font-size:11px;" onclick="showClinicalRecordDetails('rx-${p.id}')">
                                <i class="fas fa-eye"></i> View Rx
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');
        } else {
            rxBody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b;">No doctor prescriptions on record.</td></tr>';
        }
    }

    // B. Nursing Medicine Requests
    const reqBody = document.getElementById('csMedRequestsTableBody');
    if (reqBody) {
        if (medRequests && medRequests.length > 0) {
            reqBody.innerHTML = medRequests.map(m => {
                const items = (m.items || []).map(i => `${i.medicine_name} [Req: ${i.requested_quantity} ${i.unit || ''}]`).join(', ');
                return `
                    <tr>
                        <td><strong>${m.request_number || '--'}</strong></td>
                        <td>${formatDisplayDateTime(m.request_date, m.request_time)}</td>
                        <td>${m.requested_by || 'Staff Nurse'}</td>
                        <td><span class="badge ${m.priority === 'Stat / Emergency' ? 'badge-danger' : 'badge-info'}">${m.priority || 'Routine'}</span></td>
                        <td style="font-size:12.5px;">${items || 'No items'}</td>
                        <td>${m.reason_notes || '--'}</td>
                        <td><span class="badge ${m.status === 'Approved' ? 'badge-success' : (m.status === 'Submitted' ? 'badge-warning' : 'badge-secondary')}">${m.status || 'Submitted'}</span></td>
                        <td>
                            <button type="button" class="btn-action btn-secondary" style="padding:3px 8px; font-size:11px;" onclick="showClinicalRecordDetails('medreq-${m.id}')">
                                <i class="fas fa-eye"></i> View Request
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');
        } else {
            reqBody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#64748b;">No nursing medicine requests on record.</td></tr>';
        }
    }

    // C. Pharmacy Dispensing History
    const phmBody = document.getElementById('csPharmacySalesTableBody');
    if (phmBody) {
        if (pharmacySales && pharmacySales.length > 0) {
            phmBody.innerHTML = pharmacySales.map(s => {
                const items = (s.items || []).map(i => `${i.medicine_name} (Qty: ${i.quantity})`).join(', ');
                const rawSaleDate = (s.sale_date || s.created_at || '').substring(0, 19).replace('T', ' ');
                const parts = rawSaleDate.split(' ');
                const dPart = parts[0] ? formatDisplayDate(parts[0]) : '';
                const tPart = parts[1] || '';
                return `
                    <tr>
                        <td><strong>${s.invoice_number || '--'}</strong></td>
                        <td>${tPart ? `${dPart} ${tPart}` : dPart}</td>
                        <td>${s.billed_by || 'Pharmacist'}</td>
                        <td style="font-size:12.5px;">${items || 'Medicines dispensed'}</td>
                        <td><strong>₹${Number(s.net_amount || 0).toLocaleString('en-IN')}</strong></td>
                        <td><span class="badge badge-success">${s.status || 'Completed'}</span></td>
                        <td>
                            <button type="button" class="btn-action btn-secondary" style="padding:3px 8px; font-size:11px;" onclick="showClinicalRecordDetails('phm-${s.id}')">
                                <i class="fas fa-eye"></i> Details
                            </button>
                        </td>
                    </tr>
                `;
            }).join('');
        } else {
            phmBody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b;">No pharmacy dispensing transactions recorded.</td></tr>';
        }
    }
}

function renderInvestigationsSubTab(labReports, radiologyReports) {
    const labBody = document.getElementById('csLabTableBody');
    if (labBody) {
        if (labReports && labReports.length > 0) {
            labBody.innerHTML = labReports.map(l => `
                <tr>
                    <td><strong>${l.order_number}</strong></td>
                    <td><strong>${l.investigation_name}</strong></td>
                    <td>${formatDisplayDate(l.service_date)}</td>
                    <td><span class="badge badge-info">Laboratory</span></td>
                    <td>₹${Number(l.amount || 0).toLocaleString('en-IN')}</td>
                    <td><span class="badge badge-success">${l.status || 'Completed'}</span></td>
                    <td>
                        <button type="button" class="btn-action btn-secondary" style="padding:3px 8px; font-size:11px;" onclick="showClinicalRecordDetails('inv-${l.id}')">
                            <i class="fas fa-eye"></i> Report
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            labBody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b;">No laboratory investigations recorded.</td></tr>';
        }
    }

    const radBody = document.getElementById('csRadTableBody');
    if (radBody) {
        if (radiologyReports && radiologyReports.length > 0) {
            radBody.innerHTML = radiologyReports.map(r => `
                <tr>
                    <td><strong>${r.order_number}</strong></td>
                    <td><strong>${r.investigation_name}</strong></td>
                    <td>${formatDisplayDate(r.service_date)}</td>
                    <td><span class="badge badge-info">Radiology</span></td>
                    <td>₹${Number(r.amount || 0).toLocaleString('en-IN')}</td>
                    <td><span class="badge badge-success">${r.status || 'Completed'}</span></td>
                    <td>
                        <button type="button" class="btn-action btn-secondary" style="padding:3px 8px; font-size:11px;" onclick="showClinicalRecordDetails('inv-${r.id}')">
                            <i class="fas fa-eye"></i> Report
                        </button>
                    </td>
                </tr>
            `).join('');
        } else {
            radBody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b;">No radiology reports recorded.</td></tr>';
        }
    }
}

function renderProceduresSubTab(otProcedures) {
    const tbody = document.getElementById('csProceduresTableBody');
    if (!tbody) return;
    if (otProcedures && otProcedures.length > 0) {
        tbody.innerHTML = otProcedures.map(ot => `
            <tr>
                <td><strong>${ot.ot_no}</strong></td>
                <td>${formatDisplayDateTime(ot.ot_date, ot.ot_time)}</td>
                <td><strong>${ot.operation_name || 'Surgical Procedure'}</strong></td>
                <td>${ot.surgeon_name ? 'Dr. ' + ot.surgeon_name : 'Surgeon'}</td>
                <td>${ot.room_name || 'OT Room'}</td>
                <td><span class="badge badge-info">${ot.operation_type || 'Elective'}</span></td>
                <td>${ot.diagnosis || '--'}</td>
                <td><span class="badge badge-warning">${ot.status || 'Scheduled'}</span></td>
                <td>
                    <button type="button" class="btn-action btn-secondary" style="padding:3px 8px; font-size:11px;" onclick="showClinicalRecordDetails('ot-${ot.ot_no}')">
                        <i class="fas fa-eye"></i> Details
                    </button>
                </td>
            </tr>
        `).join('');
    } else {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; color:#64748b;">No surgical/OT procedures recorded.</td></tr>';
    }
}

function renderBillingSubTab(billing) {
    const totalBilled = Number(billing.total_billed || 0);
    const totalPaid = Number(billing.total_paid || 0);
    const balance = Number(billing.outstanding_balance || 0);

    document.getElementById('csBillTotalBilled').textContent = `₹${totalBilled.toLocaleString('en-IN')}`;
    document.getElementById('csBillTotalPaid').textContent = `₹${totalPaid.toLocaleString('en-IN')}`;
    document.getElementById('csBillOutstanding').textContent = `₹${balance.toLocaleString('en-IN')}`;

    const tbody = document.getElementById('csBillingServicesTableBody');
    const services = billing.services || [];
    if (tbody) {
        if (services.length > 0) {
            tbody.innerHTML = services.map(s => `
                <tr>
                    <td>${formatDisplayDate(s.service_date)}</td>
                    <td><strong>${s.service_name}</strong></td>
                    <td><span class="badge badge-info">${s.service_type || 'Service'}</span></td>
                    <td>₹${Number(s.amount || 0).toLocaleString('en-IN')}</td>
                    <td>₹${Number(s.paid_amount || 0).toLocaleString('en-IN')}</td>
                    <td><span class="badge ${s.status === 'Paid' ? 'badge-success' : 'badge-warning'}">${s.status || 'Billed'}</span></td>
                </tr>
            `).join('');
        } else {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:#64748b;">No services billed for this admission.</td></tr>';
        }
    }
}

function showClinicalRecordDetails(recordId) {
    if (!currentClinicalSummaryData) return;
    let item = (currentClinicalSummaryData.timeline || []).find(t => t.id === recordId);
    if (!item && currentClinicalSummaryData.nursingNotes) {
        const note = currentClinicalSummaryData.nursingNotes.find(n => n.id === recordId);
        if (note) {
            item = {
                title: note.note_type,
                date_display: note.date_time,
                author: note.nurse_name,
                department: `${note.ward || ''} / Bed ${note.bed_number || ''}`,
                status: 'Recorded',
                status_class: 'badge-info',
                summary: note.note_content,
                icon: 'fa-user-nurse',
                icon_color: '#0284c7',
                details: note
            };
        }
    }
    if (!item && currentClinicalSummaryData.doctorFollowUps) {
        const fu = currentClinicalSummaryData.doctorFollowUps.find(f => `fu-${f.id}` === recordId || f.id === recordId);
        if (fu) {
            item = {
                title: 'Doctor Follow-up Instructions',
                date_display: fu.follow_up_date,
                author: fu.doctor_name ? `Dr. ${fu.doctor_name}` : 'Consultant Doctor',
                department: 'Clinical Department',
                status: fu.status || 'Active',
                status_class: 'badge-info',
                summary: `Instructions: ${fu.instructions || 'Review in OPD/Ward'}`,
                icon: 'fa-calendar-check',
                icon_color: '#8b5cf6',
                details: fu
            };
        }
    }
    if (!item) return;

    const modalTitle = document.getElementById('clinicalDetailModalTitle');
    const modalMeta = document.getElementById('clinicalDetailModalMeta');
    const modalBody = document.getElementById('clinicalDetailModalBody');

    if (modalTitle) {
        modalTitle.innerHTML = `<i class="fas ${item.icon || 'fa-file-medical'}" style="color:${item.icon_color || '#0284c7'}; margin-right:8px;"></i> ${item.title}`;
    }
    if (modalMeta) {
        modalMeta.textContent = `Timestamp: ${item.date_display} | Author: ${item.author} | Dept: ${item.department}`;
    }

    if (modalBody) {
        const details = item.details || {};
        let detailsHtml = `
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:12px 16px; margin-bottom:14px;">
                <div style="font-size:14px; font-weight:700; color:#1e293b; margin-bottom:4px;">${item.title}</div>
                <div style="font-size:12.5px; color:#64748b;">
                    <strong>Recorded Date/Time:</strong> ${item.date_display} &nbsp;|&nbsp;
                    <strong>Recorded By:</strong> ${item.author} &nbsp;|&nbsp;
                    <strong>Department:</strong> ${item.department} &nbsp;|&nbsp;
                    <strong>Status:</strong> <span class="cs-badge ${item.status_class || 'cs-badge-info'}">${item.status}</span>
                </div>
            </div>
            <div style="margin-bottom:14px; font-size:13.5px; line-height:1.6; color:#1e293b; padding:10px; background:#ffffff; border:1px solid #cbd5e1; border-radius:6px;">
                <strong>Clinical Summary:</strong><br>${item.summary}
            </div>
        `;

        // If items list exists (prescription or request items)
        if (details.items && details.items.length > 0) {
            detailsHtml += `
                <div style="margin-top:14px;">
                    <h4 style="margin:0 0 8px 0; font-size:13px; color:#334155; text-transform:uppercase;">Included Items</h4>
                    <table class="data-table" style="font-size:12px;">
                        <thead>
                            <tr>
                                <th>Medicine Name</th>
                                <th>Strength / Form</th>
                                <th>Quantity / Unit</th>
                                <th>Instructions / Advice</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${details.items.map(it => `
                                <tr>
                                    <td><strong>${it.medicine_name || '--'}</strong></td>
                                    <td>${it.strength || ''} ${it.dosage_form || ''}</td>
                                    <td>${it.requested_quantity || it.quantity || '--'} ${it.unit || ''}</td>
                                    <td>${it.instructions || it.dosage || it.frequency || '--'}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            `;
        }

        modalBody.innerHTML = detailsHtml;
    }

    openModal('clinicalDetailModal');
}

function showGenericRecordModal(title, recordObj) {
    const modalTitle = document.getElementById('clinicalDetailModalTitle');
    const modalMeta = document.getElementById('clinicalDetailModalMeta');
    const modalBody = document.getElementById('clinicalDetailModalBody');

    if (modalTitle) modalTitle.innerHTML = `<i class="fas fa-info-circle" style="color:#0284c7; margin-right:8px;"></i> ${title} Details`;
    if (modalMeta) modalMeta.textContent = 'Record Details';

    if (modalBody) {
        modalBody.innerHTML = `
            <div style="max-height:400px; overflow-y:auto;">
                <table class="data-table" style="font-size:12.5px;">
                    <tbody>
                        ${Object.entries(recordObj).map(([k, v]) => `
                            <tr>
                                <td style="width:35%; font-weight:600; color:#475569; text-transform:capitalize;">${k.replace(/_/g, ' ')}</td>
                                <td style="color:#0f172a;">${v !== null && v !== undefined ? String(v) : '--'}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    openModal('clinicalDetailModal');
}

function printClinicalSummary() {
    console.warn("Print action is disabled for Nursing Patient Clinical Summary.");
}

// ============================================================================
// 10. NURSING TEST ORDERS
// ============================================================================

let nursingInvestigationCatalog = [];
let nursingProcedureCatalog = [];
let currentNursingSelectedTests = [];
let currentTestOrderPatient = null;

async function loadNursingInvestigationCatalog() {
    if (nursingInvestigationCatalog.length > 0) return nursingInvestigationCatalog;
    try {
        const res = await fetch('/api/nursing/investigation-master');
        const data = await res.json();
        if (data.success && Array.isArray(data.investigations)) {
            nursingInvestigationCatalog = data.investigations;
        } else {
            nursingInvestigationCatalog = [];
        }
    } catch (e) {
        console.error("Failed to load nursing investigation catalog:", e);
        nursingInvestigationCatalog = [];
    }
    return nursingInvestigationCatalog;
}

async function loadNursingProcedureCatalog() {
    if (nursingProcedureCatalog.length > 0) return nursingProcedureCatalog;
    try {
        let res = await fetch('/api/nursing/procedure-master');
        if (!res.ok) {
            res = await fetch('/api/billing/procedure-master');
        }
        const data = await res.json();
        if (data.success && Array.isArray(data.procedures)) {
            nursingProcedureCatalog = data.procedures.map(p => ({
                id: p.id,
                test_code: p.test_code || p.procedure_code || '',
                test_name: p.test_name || p.procedure_name || '',
                standard_rate: p.standard_rate !== undefined ? p.standard_rate : (p.rate || 0),
                category: 'Procedure',
                turnaround_time: 'Same Day',
                sample_type: 'Procedure Room'
            }));
        } else {
            nursingProcedureCatalog = [];
        }
    } catch (e) {
        console.error("Failed to load nursing procedure catalog:", e);
        nursingProcedureCatalog = [];
    }
    return nursingProcedureCatalog;
}

function populateNursingCategoryDropdown() {
    const sel = document.getElementById('ntoCategoryFilter');
    if (!sel) return;
    const currentVal = sel.value || 'Investigation';
    sel.innerHTML = `
        <option value="Investigation">Investigation</option>
        <option value="Procedure">Procedure</option>
    `;
    sel.value = currentVal === 'Procedure' ? 'Procedure' : 'Investigation';
}

async function populateNursingTestSelectOptions(categoryFilter = 'Investigation') {
    const sel = document.getElementById('ntoTestSelector');
    if (!sel) return;

    if (categoryFilter === 'Procedure') {
        if (nursingProcedureCatalog.length === 0) {
            await loadNursingProcedureCatalog();
        }
        if (nursingProcedureCatalog.length === 0) {
            sel.innerHTML = '<option value="">No procedures available</option>';
            return;
        }
        let optionsHtml = `<option value="">-- Choose procedure (${nursingProcedureCatalog.length} available) --</option>`;
        nursingProcedureCatalog.forEach(p => {
            const safeName = escapeHtml(p.test_name || '');
            optionsHtml += `<option value="${p.id}" data-code="${p.test_code || ''}" data-name="${safeName}" data-cat="Procedure" data-rate="${p.standard_rate || 0}" data-tat="${escapeHtml(p.turnaround_time || 'Same Day')}" data-sample="${escapeHtml(p.sample_type || 'Procedure Room')}">${p.test_code ? p.test_code + ' - ' : ''}${p.test_name} (₹${parseFloat(p.standard_rate || 0).toFixed(2)})</option>`;
        });
        sel.innerHTML = optionsHtml;
        return;
    }

    // Default: Investigation
    if (nursingInvestigationCatalog.length === 0) {
        await loadNursingInvestigationCatalog();
    }
    if (nursingInvestigationCatalog.length === 0) {
        sel.innerHTML = '<option value="">No investigations available</option>';
        return;
    }

    let optionsHtml = `<option value="">-- Choose investigation (${nursingInvestigationCatalog.length} available) --</option>`;
    const groups = {};
    nursingInvestigationCatalog.forEach(t => {
        const cat = t.category || 'Laboratory';
        if (!groups[cat]) groups[cat] = [];
        groups[cat].push(t);
    });

    for (const catName of Object.keys(groups)) {
        optionsHtml += `<optgroup label="${catName}">`;
        groups[catName].forEach(t => {
            const safeName = escapeHtml(t.test_name || '');
            optionsHtml += `<option value="${t.id}" data-code="${t.test_code || ''}" data-name="${safeName}" data-cat="${t.category || 'Investigation'}" data-rate="${t.standard_rate || 0}" data-tat="${escapeHtml(t.turnaround_time || t.tat || 'Within 2-4 hrs')}" data-sample="${escapeHtml(t.sample_type || 'Blood / Serum')}">${t.test_code ? t.test_code + ' - ' : ''}${t.test_name} (₹${parseFloat(t.standard_rate || 0).toFixed(2)})</option>`;
        });
        optionsHtml += `</optgroup>`;
    }

    sel.innerHTML = optionsHtml;
}

async function onNursingTestOrderCategoryChange() {
    const cat = document.getElementById('ntoCategoryFilter')?.value || 'Investigation';
    await populateNursingTestSelectOptions(cat);
    
    // Hide preview & reset instruction
    const infoBox = document.getElementById('ntoSelectedTestInfo');
    if (infoBox) infoBox.style.display = 'none';
    const instructionInput = document.getElementById('ntoTestInstruction');
    if (instructionInput) instructionInput.value = '';
}

function onNursingTestSelectorChange() {
    const sel = document.getElementById('ntoTestSelector');
    const infoBox = document.getElementById('ntoSelectedTestInfo');
    const priceDisplay = document.getElementById('ntoPreviewPrice');
    const tatDisplay = document.getElementById('ntoPreviewTAT');
    const sampleDisplay = document.getElementById('ntoPreviewSample');
    
    if (!sel || !sel.value) {
        if (infoBox) infoBox.style.display = 'none';
        return;
    }

    const opt = sel.options[sel.selectedIndex];
    const rate = opt.getAttribute('data-rate') || '0';
    const tat = opt.getAttribute('data-tat') || 'Within 2-4 hrs';
    const sample = opt.getAttribute('data-sample') || 'Standard Specimen';

    if (priceDisplay) priceDisplay.innerText = `₹${parseFloat(rate).toFixed(2)}`;
    if (tatDisplay) tatDisplay.innerText = tat;
    if (sampleDisplay) sampleDisplay.innerText = sample;
    if (infoBox) infoBox.style.display = 'block';
}

function addNursingInvestigationToOrder() {
    const sel = document.getElementById('ntoTestSelector');
    if (!sel || !sel.value) {
        showToast('Please select an item first.', 'warning');
        return;
    }

    const opt = sel.options[sel.selectedIndex];
    const testId = parseInt(sel.value, 10);
    const testCode = opt.getAttribute('data-code') || '';
    const testName = opt.getAttribute('data-name') || opt.text;
    const category = opt.getAttribute('data-cat') || document.getElementById('ntoCategoryFilter')?.value || 'Investigation';
    const rate = parseFloat(opt.getAttribute('data-rate') || 0);

    const existing = currentNursingSelectedTests.find(t => t.test_id === testId && t.category === category);
    if (existing) {
        showToast(`"${testName}" is already added to this order.`, 'warning');
        return;
    }

    const remarks = document.getElementById('ntoTestInstruction')?.value?.trim() || '';

    currentNursingSelectedTests.push({
        test_id: testId,
        test_code: testCode,
        test_name: testName,
        category: category,
        rate: rate,
        instructions: remarks
    });

    // Reset test selection inputs
    sel.value = '';
    const instructionInput = document.getElementById('ntoTestInstruction');
    if (instructionInput) instructionInput.value = '';
    const infoBox = document.getElementById('ntoSelectedTestInfo');
    if (infoBox) infoBox.style.display = 'none';

    renderNursingSelectedTestsTable();
    showToast(`Added ${testName}`, 'success');
}

function removeNursingInvestigationFromOrder(idx) {
    if (idx >= 0 && idx < currentNursingSelectedTests.length) {
        currentNursingSelectedTests.splice(idx, 1);
        renderNursingSelectedTestsTable();
    }
}

function renderNursingSelectedTestsTable() {
    const tbody = document.getElementById('ntoSelectedTestsTbody');
    const tfoot = document.getElementById('ntoSelectedTestsTfoot');
    const countBadge = document.getElementById('ntoSelectedCount');
    const totalDisplay = document.getElementById('ntoTotalAmount');

    if (!tbody) return;

    if (countBadge) countBadge.innerText = currentNursingSelectedTests.length;

    let totalAmount = 0;
    currentNursingSelectedTests.forEach(t => {
        totalAmount += parseFloat(t.rate || 0);
    });

    if (totalDisplay) totalDisplay.innerText = `₹${totalAmount.toFixed(2)}`;

    if (currentNursingSelectedTests.length === 0) {
        if (tfoot) tfoot.style.display = 'none';
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align:center; color:#94a3b8; padding:24px;">
                    <i class="fas fa-file-medical" style="font-size:24px; display:block; margin-bottom:6px; color:#cbd5e1;"></i>
                    No items added yet. Please select an investigation or procedure above and click <strong>Add Item</strong>.
                </td>
            </tr>
        `;
        return;
    }

    if (tfoot) tfoot.style.display = '';

    tbody.innerHTML = currentNursingSelectedTests.map((t, idx) => {
        let catBadge = '';
        if (t.category === 'Procedure') {
            catBadge = '<span class="badge" style="background:#0e7490; color:#fff; font-size:10.5px;">Procedure</span>';
        } else if (t.category === 'Radiology') {
            catBadge = '<span class="badge badge-info" style="font-size:10.5px;">Radiology</span>';
        } else if (t.category === 'Cardiology') {
            catBadge = '<span class="badge badge-warning" style="font-size:10.5px;">Cardiology</span>';
        } else if (t.category === 'Laboratory') {
            catBadge = '<span class="badge badge-success" style="font-size:10.5px;">Laboratory</span>';
        } else {
            catBadge = `<span class="badge badge-purple" style="font-size:10.5px;">${escapeHtml(t.category || 'Investigation')}</span>`;
        }

        return `
            <tr>
                <td style="text-align:center; color:#64748b; font-size:12px;">${idx + 1}</td>
                <td><code style="color:#0284c7; font-weight:600; font-size:11.5px;">${escapeHtml(t.test_code || '--')}</code></td>
                <td><strong>${escapeHtml(t.test_name)}</strong></td>
                <td>${catBadge}</td>
                <td style="font-size:12px; color:#475569;">${t.instructions ? escapeHtml(t.instructions) : '<span style="color:#94a3b8;">--</span>'}</td>
                <td style="text-align:right; font-weight:700; color:#166534;">₹${parseFloat(t.rate).toFixed(2)}</td>
                <td style="text-align:center;">
                    <button type="button" class="btn-action btn-danger" style="padding:2px 6px; font-size:11px;" title="Remove Item" onclick="removeNursingInvestigationFromOrder(${idx})">
                        <i class="fas fa-trash-alt"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

function getActiveNurseUsername() {
    try {
        if (typeof currentUser !== 'undefined' && currentUser && currentUser.username) {
            return currentUser.username;
        }
        if (typeof window !== 'undefined' && window.currentUser && window.currentUser.username) {
            return window.currentUser.username;
        }
        const stored = localStorage.getItem('himsUser');
        if (stored) {
            const parsed = JSON.parse(stored);
            if (parsed && (parsed.username || parsed.name)) {
                return parsed.username || parsed.name;
            }
        }
    } catch (e) {
        // fallback
    }
    return 'Staff Nurse';
}

async function openNursingTestOrderModal(ipdNumber) {
    let pat = getPatientByIpd(ipdNumber);
    if (!pat && Array.isArray(allIpdPatients)) {
        pat = allIpdPatients.find(p => String(p.ipd_number).trim() === String(ipdNumber).trim());
    }

    if (!pat) {
        try {
            const res = await fetch(`/api/nursing/admissions?search=${encodeURIComponent(ipdNumber)}`);
            const data = await res.json();
            if (data.success && Array.isArray(data.admissions) && data.admissions.length > 0) {
                pat = data.admissions.find(p => String(p.ipd_number).trim() === String(ipdNumber).trim()) || data.admissions[0];
            }
        } catch (err) {
            console.error("Error fetching patient for test order:", err);
        }
    }

    if (!pat) {
        showToast('Could not locate admitted patient record for IPD ' + ipdNumber, 'error');
        return;
    }

    currentTestOrderPatient = pat;
    currentNursingSelectedTests = [];

    // Demographic Banner in Modal
    const patNameEl = document.getElementById('ntoPatName');
    if (patNameEl) patNameEl.innerText = pat.patient_name || '--';
    const patUhidEl = document.getElementById('ntoPatUHID');
    if (patUhidEl) patUhidEl.innerText = pat.uhid || '--';
    const patIpdEl = document.getElementById('ntoPatIPD');
    if (patIpdEl) patIpdEl.innerText = pat.ipd_number || '--';
    const patAgeSexEl = document.getElementById('ntoPatAgeSex');
    if (patAgeSexEl) patAgeSexEl.innerText = `${pat.age || '--'} / ${pat.gender || pat.sex || '--'}`;
    const patDeptEl = document.getElementById('ntoPatDept');
    if (patDeptEl) patDeptEl.innerText = pat.department || pat.department_name || '--';
    const patWardBedEl = document.getElementById('ntoPatWardBed');
    if (patWardBedEl) patWardBedEl.innerText = `${pat.ward || 'General'} (Bed ${pat.bed_number || '--'})`;

    const now = new Date();
    const orderDateEl = document.getElementById('ntoOrderDate');
    if (orderDateEl) orderDateEl.innerText = `${getHospitalLocalDate(now)} ${getHospitalLocalTime(now)}`;

    const currentNurse = getActiveNurseUsername();
    const orderingNurseEl = document.getElementById('ntoOrderingNurse');
    if (orderingNurseEl) orderingNurseEl.innerText = currentNurse;

    // Populate hidden inputs
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
    setVal('ntoHiddenUHID', pat.uhid);
    setVal('ntoHiddenIPD', pat.ipd_number);
    setVal('ntoHiddenName', pat.patient_name);
    setVal('ntoHiddenAge', pat.age);
    setVal('ntoHiddenGender', pat.gender || pat.sex);
    setVal('ntoHiddenDept', pat.department || pat.department_name);
    setVal('ntoHiddenDoctorId', pat.doctor_id || 1);
    setVal('ntoHiddenDoctorName', pat.attending_doctor || pat.doctor_name);

    // Reset inputs
    populateNursingCategoryDropdown();
    const catSel = document.getElementById('ntoCategoryFilter');
    if (catSel) catSel.value = 'Investigation';
    const instructionInput = document.getElementById('ntoTestInstruction');
    if (instructionInput) instructionInput.value = '';
    const notesInput = document.getElementById('ntoOverallNotes');
    if (notesInput) notesInput.value = '';
    const infoBox = document.getElementById('ntoSelectedTestInfo');
    if (infoBox) infoBox.style.display = 'none';

    await loadNursingInvestigationCatalog();
    await loadNursingProcedureCatalog();
    await populateNursingTestSelectOptions('Investigation');

    renderNursingSelectedTestsTable();
    openModal('nursingTestOrderModal');
}

async function submitNursingTestOrder() {
    if (!currentTestOrderPatient) {
        showToast('Patient record is not active.', 'error');
        return;
    }

    if (currentNursingSelectedTests.length === 0) {
        showToast('Please add at least one investigation to the order before submitting.', 'warning');
        return;
    }

    const btnSubmit = document.getElementById('ntoSubmitOrderBtn');
    if (btnSubmit) {
        btnSubmit.disabled = true;
        btnSubmit.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting...';
    }

    const payload = {
        uhid: currentTestOrderPatient.uhid,
        ipd_number: currentTestOrderPatient.ipd_number,
        patient_name: currentTestOrderPatient.patient_name,
        age: currentTestOrderPatient.age,
        gender: currentTestOrderPatient.gender || currentTestOrderPatient.sex,
        department_name: currentTestOrderPatient.department || currentTestOrderPatient.department_name,
        doctor_name: currentTestOrderPatient.attending_doctor || currentTestOrderPatient.doctor_name,
        clinical_notes: document.getElementById('ntoOverallNotes')?.value?.trim() || '',
        ordering_nurse: getActiveNurseUsername(),
        items: currentNursingSelectedTests
    };

    try {
        const res = await fetch('/api/nursing/test-orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success) {
            showToast(`Investigation Order ${data.order_number} submitted successfully! It is now visible in Laboratory & Patient Billing.`, 'success');
            closeModal('nursingTestOrderModal');
            currentNursingSelectedTests = [];
            currentTestOrderPatient = null;
        } else {
            showToast(`Order submission failed: ${data.message}`, 'error');
        }
    } catch (e) {
        showToast(`Server connection error: ${e.message}`, 'error');
    } finally {
        if (btnSubmit) {
            btnSubmit.disabled = false;
            btnSubmit.innerHTML = '<i class="fas fa-paper-plane"></i> Submit Test Order';
        }
    }
}

// Auto Initialize
document.addEventListener('DOMContentLoaded', () => {
    initDashboardDate();
    loadDashboardStats();
    initNursingFilters();
    initAssessmentFilters();
    initVitalsFilters();
    initCarePlanFilters();
    initTaskFilters();
    initMedicineRequestFilters();
    initShiftHandoverFilters();
    initReportFilters();
    loadIpdPatients();
    loadTaskTypes();
    loadNursingInvestigationCatalog();
    loadNursingProcedureCatalog();

    const csInput = document.getElementById('csSearchInput');
    if (csInput) {
        csInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                onClinicalSummarySearchClick();
            }
        });
    }

    restoreNursingState();
});

function restoreNursingState() {
    try {
        const savedTab = sessionStorage.getItem('hims_nursing_active_tab');
        if (savedTab && savedTab !== 'dashboardView' && document.getElementById(savedTab)) {
            switchTab(savedTab);
        }
        const savedModal = sessionStorage.getItem('hims_nursing_active_modal');
        if (savedModal && document.getElementById(savedModal)) {
            openModal(savedModal);
        }
    } catch (e) {
        console.warn('Nursing state restore error:', e);
    }
}
