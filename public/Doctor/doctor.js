/**
 * MGU Hospital HIMS — Doctor Management System Frontend Logic
 */

let currentSelectedOpd = null;
let currentSelectedIpd = null;
let currentReviewingReqId = null;
let deptChartInstance = null;
let rxChartInstance = null;

// Dashboard Date State
let currentDashboardDate = null;
let dashboardIsHistorical = false;
let lastActiveCalendarDate = null;

// Clock Display & Midnight Calendar Day Rollover Detector
function updateClock() {
    const el = document.getElementById('liveClockDisplay');
    const now = new Date();
    if (el) {
        el.innerText = now.toLocaleString('en-IN', {
            day: '2-digit', month: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
        });
    }

    // Check for local calendar date rollover (e.g. crossing midnight)
    const todayStr = getHospitalLocalDate(now);
    if (!lastActiveCalendarDate) {
        lastActiveCalendarDate = todayStr;
    } else if (lastActiveCalendarDate !== todayStr) {
        lastActiveCalendarDate = todayStr;
        // If user is viewing Today, automatically update to the new day
        if (!dashboardIsHistorical) {
            currentDashboardDate = todayStr;
            const datePicker = document.getElementById('dashboardDatePicker');
            if (datePicker) datePicker.value = todayStr;
            loadDashboardStats(todayStr);
        }
    }
}
setInterval(updateClock, 1000);
updateClock();

// Auto-refresh when tab becomes visible again
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !dashboardIsHistorical) {
        const todayStr = getHospitalLocalDate(new Date());
        if (currentDashboardDate !== todayStr) {
            currentDashboardDate = todayStr;
            const datePicker = document.getElementById('dashboardDatePicker');
            if (datePicker) datePicker.value = todayStr;
        }
        loadDashboardStats(currentDashboardDate);
    }
});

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
let previousDoctorTab = 'dashboardView';
let currentDoctorTab = 'dashboardView';

function switchTab(viewId) {
    if (currentDoctorTab !== viewId) {
        previousDoctorTab = currentDoctorTab;
        currentDoctorTab = viewId;
    }
    try {
        sessionStorage.setItem('hims_doctor_active_tab', viewId);
    } catch(e) {}
    document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-tab-btn').forEach(b => b.classList.remove('active'));

    const targetView = document.getElementById(viewId);
    if (targetView) targetView.classList.add('active');

    const btn = Array.from(document.querySelectorAll('.nav-tab-btn')).find(b => b.getAttribute('onclick')?.includes(viewId));
    if (btn) btn.classList.add('active');

    // Trigger data fetch based on tab
    if (viewId === 'dashboardView') loadDashboardStats(currentDashboardDate);
    else if (viewId === 'patientSearchView') {
        const inp = document.getElementById('patientSearchInput');
        if (inp && !inp.value) inp.focus();
    }
    else if (viewId === 'opdQueueView') loadOpdPatients();
    else if (viewId === 'ipdPatientsView') {
        startIpdLivePolling();
        loadIpdPatients();
    }
    else if (viewId === 'dischargedPatientsView') {
        initDoctorDischargedPatients();
    }
    else if (viewId === 'admissionAdviceView') {
        loadDoctorAdmissionAdvices();
    }
    else if (viewId === 'consultationsView') {
        switchTab('patientSearchView');
        return;
    }
    else if (viewId === 'prescriptionsView') { initPrescriptionFilters().then(() => loadPrescriptions()); }
    else if (viewId === 'nursingRequestsView') loadDoctorNursingRequests();
    else if (viewId === 'followUpsView') { initFollowUpFilters().then(() => loadFollowUps()); }
    else if (viewId === 'reportsView') { initDoctorReportFilters().then(() => loadDoctorReports()); }

    if (viewId !== 'ipdPatientsView') {
        stopIpdLivePolling();
    }
}

// Modal Helpers
function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'flex';
    try {
        sessionStorage.setItem('hims_doctor_active_modal', id);
    } catch(e) {}
    if (id === 'prescriptionModal') {
        if (typeof initRxKeyboardNavigation === 'function') {
            initRxKeyboardNavigation();
        }
        const tbody = document.getElementById('rxItemsTableBody');
        if (tbody && tbody.children.length === 0 && typeof addRxItemRow === 'function') {
            addRxItemRow('', 'Tablet', '', 'Oral', 'TDS', '5 Days', '', '', null, null, 'Tablet', '', '', '', true);
        }
    }
}
function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
    try {
        const saved = sessionStorage.getItem('hims_doctor_active_modal');
        if (saved === id || (saved && saved.includes(id))) {
            sessionStorage.removeItem('hims_doctor_active_modal');
        }
    } catch(e) {}
    if (id === 'prescriptionModal') {
        if (typeof resetPrescriptionModalForm === 'function') {
            resetPrescriptionModalForm(false);
        } else if (typeof closeDocMedDropdown === 'function') {
            closeDocMedDropdown();
        }
    }
    if (id === 'consultationModal') {
        const f = document.getElementById('consultationForm');
        if (f) f.reset();
        const cid = document.getElementById('conConsultationId');
        if (cid) cid.value = '';
    }
}

// ============================================================================
// 1. DOCTOR DASHBOARD APIS & DATE FILTERING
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
    const todayStr = getHospitalLocalDate(new Date());
    const val = (picker && picker.value) ? picker.value : todayStr;
    currentDashboardDate = val;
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

async function loadDashboardStats(targetDate = null) {
    try {
        const todayStr = getHospitalLocalDate(new Date());
        const picker = document.getElementById('dashboardDatePicker');
        const pickerVal = (picker && picker.value) ? picker.value : null;
        const selectedDate = targetDate || pickerVal || currentDashboardDate || todayStr;
        currentDashboardDate = selectedDate;
        dashboardIsHistorical = (selectedDate !== todayStr);

        // Keep date picker synchronized
        if (picker && picker.value !== selectedDate) {
            picker.value = selectedDate;
        }

        // Update dashboard date display banner
        const displayEl = document.getElementById('dashboardDateDisplay');
        if (displayEl) {
            if (selectedDate === todayStr) {
                displayEl.innerHTML = `<span style="color:#16a34a; font-weight:700;"><i class="fas fa-calendar-check"></i> Today (${formatDisplayDate(selectedDate)})</span>`;
            } else {
                displayEl.innerHTML = `<span style="color:#0284c7; font-weight:700;"><i class="fas fa-history"></i> Historical: ${formatDisplayDate(selectedDate)}</span>`;
            }
        }

        // Reset date-dependent KPI counts immediately to prevent displaying counts from previous date while loading
        const resetKpis = ['kpiTodayOpd', 'kpiMyConsultations', 'kpiPendingConsultations', 'kpiPendingReviews', 'kpiTodayRounds', 'kpiDraftRx', 'kpiSubmittedRx', 'kpiPendingNurseReq', 'kpiCompletedConsultations'];
        resetKpis.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerText = '0';
        });

        // Fetch stats from backend
        const res = await fetch(`/api/doctor/dashboard/stats?date=${encodeURIComponent(selectedDate)}`);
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

        // Update last updated timestamp
        const updatedBadge = document.getElementById('dashboardLastUpdatedBadge');
        if (updatedBadge) {
            const now = new Date();
            const timeStr = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
            updatedBadge.innerHTML = `<i class="fas fa-check-circle" style="color:#16a34a;"></i> Refreshed at ${timeStr}`;
        }

        // Load date-filtered charts
        const chartRes = await fetch(`/api/doctor/dashboard/charts?date=${encodeURIComponent(selectedDate)}`);
        const chartData = await chartRes.json();
        if (chartData.success && chartData.charts) {
            renderDeptChart(chartData.charts.department_distribution || []);
            renderRxChart(chartData.charts.prescription_distribution || []);
        }
    } catch (e) {
        console.error("Dashboard Stats Error:", e);
    }
}

function formatDisplayDate(dateStr) {
    if (window.GlobalDateUtils && typeof window.GlobalDateUtils.formatDate === 'function') {
        return window.GlobalDateUtils.formatDate(dateStr);
    }
    if (!dateStr) return '';
    const cleanStr = String(dateStr).trim().split('T')[0].split(' ')[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(cleanStr)) {
        const parts = cleanStr.split('-');
        return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
    return dateStr;
}

function formatDisplayDateTime(dateStr, timeStr = '') {
    if (window.GlobalDateUtils && typeof window.GlobalDateUtils.formatDateTime === 'function') {
        return window.GlobalDateUtils.formatDateTime(dateStr, timeStr);
    }
    const formattedDate = formatDisplayDate(dateStr);
    if (!formattedDate) return '';
    return timeStr ? `${formattedDate} ${timeStr}` : formattedDate;
}

function renderDeptChart(deptDist) {
    const canvas = document.getElementById('deptChart');
    const emptyEl = document.getElementById('deptChartEmpty');
    if (!canvas) return;

    if (!deptDist || deptDist.length === 0) {
        canvas.style.display = 'none';
        if (emptyEl) emptyEl.style.display = 'block';
        if (deptChartInstance) {
            deptChartInstance.destroy();
            deptChartInstance = null;
        }
        return;
    }

    canvas.style.display = 'block';
    if (emptyEl) emptyEl.style.display = 'none';

    const labels = deptDist.map(d => d.department || 'General');
    const data = deptDist.map(d => d.patient_count || 0);

    if (deptChartInstance) deptChartInstance.destroy();

    deptChartInstance = new Chart(canvas, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Consultations',
                data: data,
                backgroundColor: '#16a34a',
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: (ctx) => `Consultations: ${ctx.parsed.y}`
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: { precision: 0 }
                }
            }
        }
    });
}

function renderRxChart(rxDist) {
    const canvas = document.getElementById('rxChart');
    const emptyEl = document.getElementById('rxChartEmpty');
    if (!canvas) return;

    const totalRx = (rxDist || []).reduce((sum, r) => sum + (r.count || 0), 0);

    if (!rxDist || rxDist.length === 0 || totalRx === 0) {
        canvas.style.display = 'none';
        if (emptyEl) emptyEl.style.display = 'block';
        if (rxChartInstance) {
            rxChartInstance.destroy();
            rxChartInstance = null;
        }
        return;
    }

    canvas.style.display = 'block';
    if (emptyEl) emptyEl.style.display = 'none';

    const labels = rxDist.map(r => r.status);
    const data = rxDist.map(r => r.count);

    const colorMap = {
        'Submitted': '#16a34a',
        'Draft': '#f59e0b',
        'Fully Dispensed': '#0284c7',
        'Partially Dispensed': '#8b5cf6',
        'Cancelled': '#dc2626'
    };
    const bgColors = labels.map(l => colorMap[l] || '#64748b');

    if (rxChartInstance) rxChartInstance.destroy();

    rxChartInstance = new Chart(canvas, {
        type: 'doughnut',
        data: {
            labels: labels,
            datasets: [{
                data: data,
                backgroundColor: bgColors,
                borderWidth: 2,
                borderColor: '#ffffff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { boxWidth: 12, font: { size: 11 } }
                }
            }
        }
    });
}

// ============================================================================
// DATE FILTER UTILITIES (Hospital Local Time: YYYY-MM-DD)
// ============================================================================
function getHospitalLocalDate(d = new Date()) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function calculateDatePresetBounds(preset, isFutureModule = false) {
    const now = new Date();
    const todayStr = getHospitalLocalDate(now);
    if (!preset || preset === 'Today' || preset === 'All Dates') {
        return { from: todayStr, to: todayStr };
    } else if (preset === 'Tomorrow') {
        const tmr = new Date(now);
        tmr.setDate(tmr.getDate() + 1);
        const tmrStr = getHospitalLocalDate(tmr);
        return { from: tmrStr, to: tmrStr };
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
    } else if (preset === 'Custom Date Range' || preset === 'All Dates' || preset === 'All' || preset === 'ALL') {
        return { from: '', to: '' };
    }
    return { from: todayStr, to: todayStr };
}

function initModuleDateFilter(presetId, fromId, toId) {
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

function resetModuleDateFilter(presetId, fromId, toId) {
    const presetEl = document.getElementById(presetId);
    const fromEl = document.getElementById(fromId);
    const toEl = document.getElementById(toId);
    const todayStr = getHospitalLocalDate(new Date());

    if (presetEl) presetEl.value = 'Today';
    if (fromEl) fromEl.value = todayStr;
    if (toEl) toEl.value = todayStr;
}

// ============================================================================
// 2. OPD PATIENT QUEUE
// ============================================================================
let opdSearchDebounceTimer = null;
let opdAbortController = null;
let opdFiltersInitialized = false;

async function initOpdFilters() {
    if (opdFiltersInitialized) return;
    try {
        // 1. Fetch available departments dynamically from database
        let departments = [];
        try {
            const dRes = await fetch('/api/doctor/departments');
            const dData = await dRes.json();
            if (dData.success && Array.isArray(dData.departments || dData.data)) {
                departments = dData.departments || dData.data;
            }
        } catch (err) {
            console.warn("Falling back to /api/departments:", err);
            const fallbackRes = await fetch('/api/departments');
            const fallbackData = await fallbackRes.json();
            if (fallbackData.success && Array.isArray(fallbackData.data)) {
                departments = fallbackData.data;
            }
        }

        const deptSelect = document.getElementById('opdDeptFilter');
        if (deptSelect) {
            deptSelect.innerHTML = '<option value="">All Departments</option>' +
                departments.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
            deptSelect.value = '';
        }

        // 2. Fetch available units initially (All Departments)
        await loadOpdUnitsForDept('');

        initModuleDateFilter('opdDatePreset', 'opdFromDate', 'opdToDate');

        opdFiltersInitialized = true;
    } catch (e) {
        console.error("Init OPD Filters Error:", e);
    }
}

async function loadOpdUnitsForDept(departmentId, preserveUnit = '') {
    const unitSelect = document.getElementById('opdUnitFilter');
    if (!unitSelect) return;

    try {
        const url = departmentId
            ? `/api/doctor/units?department_id=${encodeURIComponent(departmentId)}`
            : '/api/doctor/units';
        const res = await fetch(url);
        const data = await res.json();
        const units = (data.success && Array.isArray(data.units || data.data))
            ? (data.units || data.data)
            : [];

        unitSelect.innerHTML = '<option value="">All Units</option>' +
            units.map(u => `<option value="${u}">${u}</option>`).join('');

        if (preserveUnit && units.includes(preserveUnit)) {
            unitSelect.value = preserveUnit;
        } else {
            unitSelect.value = '';
        }
    } catch (e) {
        console.error("Load OPD Units Error:", e);
        unitSelect.innerHTML = '<option value="">All Units</option>';
        unitSelect.value = '';
    }
}

async function onOpdDeptChange() {
    const deptSelect = document.getElementById('opdDeptFilter');
    const selectedDept = deptSelect ? deptSelect.value : '';

    // When department changes: reload Unit dropdown, reset previous Unit selection, refresh OPD patient list
    await loadOpdUnitsForDept(selectedDept, '');
    await loadOpdPatients();
}

function onOpdUnitChange() {
    loadOpdPatients();
}

function onOpdStatusChange() {
    loadOpdPatients();
}

function onOpdSearchInput() {
    if (opdSearchDebounceTimer) clearTimeout(opdSearchDebounceTimer);
    opdSearchDebounceTimer = setTimeout(() => {
        loadOpdPatients();
    }, 250);
}

function onOpdDatePresetChange() {
    const preset = document.getElementById('opdDatePreset')?.value || 'Today';
    const bounds = calculateDatePresetBounds(preset);
    const fromEl = document.getElementById('opdFromDate');
    const toEl = document.getElementById('opdToDate');
    if (preset !== 'Custom Date Range') {
        if (fromEl) fromEl.value = bounds.from;
        if (toEl) toEl.value = bounds.to;
    }
    loadOpdPatients();
}

function onOpdCustomDateChange() {
    const presetEl = document.getElementById('opdDatePreset');
    if (presetEl) presetEl.value = 'Custom Date Range';
    loadOpdPatients();
}

async function resetOpdFilters() {
    const searchInput = document.getElementById('opdSearchInput');
    const deptSelect = document.getElementById('opdDeptFilter');
    const unitSelect = document.getElementById('opdUnitFilter');
    const statusSelect = document.getElementById('opdStatusFilter');

    if (searchInput) searchInput.value = '';
    if (deptSelect) deptSelect.value = '';
    if (statusSelect) statusSelect.value = 'Pending';
    resetModuleDateFilter('opdDatePreset', 'opdFromDate', 'opdToDate');

    // Reload all units for All Departments and reset unit select
    await loadOpdUnitsForDept('', '');

    await loadOpdPatients();
}

async function loadOpdPatients(isManualRefresh = false) {
    const tbody = document.getElementById('opdQueueTableBody');
    if (!tbody) return;

    // Abort previous in-flight request if still pending to prevent duplicate responses
    if (opdAbortController) {
        opdAbortController.abort();
    }
    opdAbortController = new AbortController();

    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:18px; color:#64748b;"><i class="fas fa-spinner fa-spin" style="color:#16a34a; margin-right:6px;"></i> Loading OPD queue...</td></tr>';

    const search = document.getElementById('opdSearchInput')?.value?.trim() || '';
    const dept = document.getElementById('opdDeptFilter')?.value || '';
    const unit = document.getElementById('opdUnitFilter')?.value || '';
    const status = document.getElementById('opdStatusFilter')?.value || '';
    const preset = document.getElementById('opdDatePreset')?.value || 'Today';
    let fromDate = document.getElementById('opdFromDate')?.value || '';
    let toDate = document.getElementById('opdToDate')?.value || '';
    const countBadge = document.getElementById('opdRecordCount');

    if ((!fromDate || !toDate) && preset === 'Today') {
        const td = getHospitalLocalDate(new Date());
        if (!fromDate) fromDate = td;
        if (!toDate) toDate = td;
    }

    // Date range validation
    if (fromDate && toDate && fromDate > toDate) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#dc2626; padding:20px;"><i class="fas fa-exclamation-triangle" style="margin-right:6px;"></i> Invalid Date Range: From Date cannot be later than To Date</td></tr>';
        if (countBadge) countBadge.innerText = 'Showing 0 patients';
        return;
    }

    try {
        let url = `/api/doctor/patients/opd?limit=100`;
        if (search) url += `&search=${encodeURIComponent(search)}`;
        if (dept) url += `&department_id=${encodeURIComponent(dept)}`;
        if (unit) url += `&unit=${encodeURIComponent(unit)}`;
        if (status) url += `&consultation_status=${encodeURIComponent(status)}`;
        if (preset) url += `&date_preset=${encodeURIComponent(preset)}`;
        if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
        if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;

        const res = await fetch(url, { signal: opdAbortController.signal });
        const data = await res.json();

        if (data.success && data.patients && data.patients.length > 0) {
            window.currentOpdPatients = data.patients || [];
            if (countBadge) {
                const count = data.patients.length;
                countBadge.innerText = `Showing ${count} patient${count === 1 ? '' : 's'}`;
            }
            tbody.innerHTML = data.patients.map(p => `
                <tr>
                    <td><strong>${p.uhid || '--'}</strong></td>
                    <td><strong>${p.patient_name}</strong></td>
                    <td>${p.age || '--'} / ${p.gender || '--'}</td>
                    <td>${p.phone || '--'}</td>
                    <td>${p.visit_date} ${p.visit_time || ''}</td>
                    <td>${p.department_name || '--'}${p.unit ? ` <span class="badge badge-info" style="font-size:10.5px; margin-left:4px;">${p.unit}</span>` : ''}</td>
                    <td>${p.doctor_name || '--'}</td>
                    <td>
                        <span class="badge ${p.consultation_status === 'Completed' ? 'badge-success' : 'badge-warning'}">
                            ${p.consultation_status}
                        </span>
                    </td>
                    <td>
                        <div style="display:flex; gap:4px;">
                            <button class="btn-action" style="padding:3px 7px; font-size:11px;" title="Start Consultation" onclick="selectOpdForConsultation('${p.opd_number}', '${p.uhid}', '${escapeHtml(p.patient_name)}', '${escapeHtml(p.department_name || '')}')">
                                <i class="fas fa-stethoscope"></i> Consult
                            </button>
                            <button class="btn-action btn-blue" style="padding:3px 7px; font-size:11px;" title="Prescribe" onclick="selectOpdForPrescription('${p.opd_number}', '${p.uhid}', '${escapeHtml(p.patient_name)}')">
                                <i class="fas fa-prescription"></i> Rx
                            </button>
                            <button class="btn-action btn-purple" style="padding:3px 7px; font-size:11px;" title="Order Investigations & Procedures" onclick="openTestOrderForOpd('${p.opd_number}')">
                                <i class="fas fa-vial"></i> Test Order
                            </button>
                            <button class="btn-action btn-danger" style="padding:3px 7px; font-size:11px;" title="Admission Advice" onclick="openAdmissionAdviceForOpd('${p.opd_number}', '${p.uhid}', '${escapeHtml(p.patient_name)}', '${p.age || ''}', '${p.gender || ''}', '${p.department_name || ''}', '${p.doctor_id || ''}', '${escapeHtml(p.doctor_name || '')}')">
                                <i class="fas fa-bed"></i> Admit
                            </button>
                        </div>
                    </td>
                </tr>
            `).join('');
        } else {
            if (countBadge) countBadge.innerText = 'Showing 0 patients';
            tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; color:#64748b; padding:20px;">No OPD patients found matching filter</td></tr>';
        }
    } catch (e) {
        if (e.name === 'AbortError') return;
        console.error("Load OPD Patients Error:", e);
        if (countBadge) countBadge.innerText = 'Showing 0 patients';
        tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; color:#dc2626; padding:20px;"><i class="fas fa-exclamation-circle" style="margin-right:6px;"></i> Failed to load OPD patients: ${e.message || 'Server error'}</td></tr>`;
    }
}

function escapeHtml(text) {
    if (!text) return '';
    return text.replace(/'/g, "\\'");
}

// ============================================================================
// 3. IPD INPATIENTS & DAILY ROUNDS
// ============================================================================
let ipdSearchDebounceTimer = null;
let ipdAbortController = null;
let ipdFiltersInitialized = false;

async function initIpdFilters() {
    if (ipdFiltersInitialized) return;
    try {
        // 1. Fetch available departments from database
        let departments = [];
        try {
            const dRes = await fetch('/api/doctor/departments');
            const dData = await dRes.json();
            if (dData.success && Array.isArray(dData.departments || dData.data)) {
                departments = dData.departments || dData.data;
            }
        } catch (err) {
            console.warn("Falling back to /api/departments:", err);
            const fallbackRes = await fetch('/api/departments');
            const fallbackData = await fallbackRes.json();
            if (fallbackData.success && Array.isArray(fallbackData.data)) {
                departments = fallbackData.data;
            }
        }

        const deptSelect = document.getElementById('ipdDeptFilter');
        if (deptSelect) {
            deptSelect.innerHTML = '<option value="">All Departments</option>' +
                departments.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
            deptSelect.value = '';
        }

        // 2. Fetch available wards initially (All Departments)
        await loadIpdWardsForDept('');

        const presetEl = document.getElementById('ipdDatePreset');
        const fromEl = document.getElementById('ipdFromDate');
        const toEl = document.getElementById('ipdToDate');
        if (presetEl) presetEl.value = 'All Dates';
        if (fromEl) fromEl.value = '';
        if (toEl) toEl.value = '';

        ipdFiltersInitialized = true;
    } catch (e) {
        console.error("Init IPD Filters Error:", e);
    }
}

async function loadIpdWardsForDept(departmentId, preserveWard = '') {
    const wardSelect = document.getElementById('ipdWardFilter');
    if (!wardSelect) return;

    try {
        const url = departmentId
            ? `/api/doctor/wards?department_id=${encodeURIComponent(departmentId)}`
            : '/api/doctor/wards';
        const res = await fetch(url);
        const data = await res.json();
        const wards = (data.success && Array.isArray(data.wards || data.data))
            ? (data.wards || data.data)
            : [];

        wardSelect.innerHTML = '<option value="">All Wards</option>' +
            wards.map(w => `<option value="${w}">${w}</option>`).join('');

        // If previously selected ward still belongs to the new department's wards, preserve it;
        // otherwise clear the invalid ward selection (CASE F).
        if (preserveWard && wards.includes(preserveWard)) {
            wardSelect.value = preserveWard;
        } else {
            wardSelect.value = '';
        }
    } catch (e) {
        console.error("Load IPD Wards Error:", e);
        wardSelect.innerHTML = '<option value="">All Wards</option>';
        wardSelect.value = '';
    }
}

async function onIpdDeptChange() {
    const deptSelect = document.getElementById('ipdDeptFilter');
    const wardSelect = document.getElementById('ipdWardFilter');
    const selectedDept = deptSelect ? deptSelect.value : '';
    const prevWard = wardSelect ? wardSelect.value : '';

    // Refresh ward options and clear any invalid ward selection before refreshing patient list (CASE F)
    await loadIpdWardsForDept(selectedDept, prevWard);
    await loadIpdPatients();
}

function onIpdWardChange() {
    loadIpdPatients();
}

function onIpdSearchInput() {
    if (ipdSearchDebounceTimer) clearTimeout(ipdSearchDebounceTimer);
    ipdSearchDebounceTimer = setTimeout(() => {
        loadIpdPatients();
    }, 250);
}

function onIpdDatePresetChange() {
    const preset = document.getElementById('ipdDatePreset')?.value || 'All Dates';
    const bounds = calculateDatePresetBounds(preset);
    const fromEl = document.getElementById('ipdFromDate');
    const toEl = document.getElementById('ipdToDate');
    if (preset !== 'Custom Date Range') {
        if (fromEl) fromEl.value = bounds.from || '';
        if (toEl) toEl.value = bounds.to || '';
    }
    loadIpdPatients();
}

function onIpdCustomDateChange() {
    const presetEl = document.getElementById('ipdDatePreset');
    if (presetEl) presetEl.value = 'Custom Date Range';
    loadIpdPatients();
}

async function resetIpdFilters() {
    const searchInput = document.getElementById('ipdSearchInput');
    const deptSelect = document.getElementById('ipdDeptFilter');
    const wardSelect = document.getElementById('ipdWardFilter');
    const presetEl = document.getElementById('ipdDatePreset');
    const fromEl = document.getElementById('ipdFromDate');
    const toEl = document.getElementById('ipdToDate');

    if (searchInput) searchInput.value = '';
    if (deptSelect) deptSelect.value = '';
    if (presetEl) presetEl.value = 'All Dates';
    if (fromEl) fromEl.value = '';
    if (toEl) toEl.value = '';

    // Reload all wards for "All Departments" and reset ward select
    await loadIpdWardsForDept('', '');

    await loadIpdPatients();
}

async function loadIpdPatients(isManualRefresh = false) {
    const tbody = document.getElementById('ipdPatientsTableBody');
    if (!tbody) return;

    // Abort previous in-flight request if still pending to prevent duplicate responses
    if (ipdAbortController) {
        ipdAbortController.abort();
    }
    ipdAbortController = new AbortController();

    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:18px; color:#64748b;"><i class="fas fa-spinner fa-spin" style="color:#16a34a; margin-right:6px;"></i> Loading IPD patients...</td></tr>';

    const search = document.getElementById('ipdSearchInput')?.value?.trim() || '';
    const deptId = document.getElementById('ipdDeptFilter')?.value || '';
    const ward = document.getElementById('ipdWardFilter')?.value || '';
    const preset = document.getElementById('ipdDatePreset')?.value || 'All Dates';
    let fromDate = document.getElementById('ipdFromDate')?.value || '';
    let toDate = document.getElementById('ipdToDate')?.value || '';
    const countBadge = document.getElementById('ipdRecordCount');

    if ((!fromDate || !toDate) && preset === 'Today') {
        const td = getHospitalLocalDate(new Date());
        if (!fromDate) fromDate = td;
        if (!toDate) toDate = td;
    }

    // Date range validation
    if (fromDate && toDate && fromDate > toDate) {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; color:#dc2626; padding:20px;"><i class="fas fa-exclamation-triangle" style="margin-right:6px;"></i> Invalid Date Range: From Date cannot be later than To Date</td></tr>';
        if (countBadge) countBadge.innerText = 'Showing 0 patients';
        return;
    }

    try {
        let url = `/api/doctor/patients/ipd?status=Admitted&limit=200`;
        if (search) url += `&search=${encodeURIComponent(search)}`;
        if (deptId) url += `&department_id=${encodeURIComponent(deptId)}`;
        if (ward) url += `&ward=${encodeURIComponent(ward)}`;
        if (preset && preset !== 'All Dates') url += `&date_preset=${encodeURIComponent(preset)}`;
        if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
        if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;

        const res = await fetch(url, { signal: ipdAbortController.signal });
        const data = await res.json();

        if (data.success && data.patients && data.patients.length > 0) {
            if (countBadge) {
                const count = data.patients.length;
                countBadge.innerText = `Showing ${count} patient${count === 1 ? '' : 's'}`;
            }
            tbody.innerHTML = data.patients.map(p => `
                <tr>
                    <td><strong>${p.ipd_number}</strong></td>
                    <td>${p.uhid}</td>
                    <td><strong>${p.patient_name}</strong></td>
                    <td>${p.age || '--'} / ${p.gender || '--'}</td>
                    <td><span class="badge badge-info">${p.ward || 'General'}</span></td>
                    <td><strong>${p.bed_number || '--'}</strong></td>
                    <td>${formatDisplayDate(p.admission_date)}</td>
                    <td>
                        <span class="badge ${p.latest_clinical_status === 'Critical' ? 'badge-danger' : (p.latest_clinical_status === 'Serious' ? 'badge-warning' : 'badge-success')}">
                            ${p.latest_clinical_status || 'Stable'}
                        </span>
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
            if (countBadge) countBadge.innerText = 'Showing 0 patients';
            const hasFilter = search || deptId || ward || (preset && preset !== 'All Dates') || fromDate || toDate;
            tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; color:#64748b; padding:20px;">${hasFilter ? 'No patients found for the selected filters.' : 'No currently admitted patients found'}</td></tr>`;
        }
    } catch (e) {
        if (e.name === 'AbortError') return;
        console.error("Load IPD Patients Error:", e);
        if (countBadge) countBadge.innerText = 'Showing 0 patients';
        tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; color:#dc2626; padding:20px;"><i class="fas fa-exclamation-circle" style="margin-right:6px;"></i> Failed to load IPD patients: ${e.message || 'Server error'}</td></tr>`;
    }
}

// ============================================================================
// IPD INPATIENTS LIVE UPDATE SYNCHRONIZATION
// ============================================================================
let ipdLivePollingTimer = null;

function startIpdLivePolling() {
    if (ipdLivePollingTimer) return;
    ipdLivePollingTimer = setInterval(() => {
        const ipdView = document.getElementById('ipdPatientsView');
        if (ipdView && ipdView.classList.contains('active') && !document.hidden) {
            loadIpdPatients();
        }
    }, 10000);
}

function stopIpdLivePolling() {
    if (ipdLivePollingTimer) {
        clearInterval(ipdLivePollingTimer);
        ipdLivePollingTimer = null;
    }
}

// Cross-tab / cross-window live event listener for IPD admissions, bed transfers, and discharges
window.addEventListener('storage', (e) => {
    if (e.key === 'hims_ipd_updated' || e.key === 'hims_ipd_admission' || e.key === 'hims_ipd_discharge' || e.key === 'hims_ipd_transfer') {
        const ipdView = document.getElementById('ipdPatientsView');
        if (ipdView && ipdView.classList.contains('active')) {
            loadIpdPatients();
        }
    }
});

if (typeof BroadcastChannel !== 'undefined') {
    try {
        const ipdBc = new BroadcastChannel('hims_ipd_channel');
        ipdBc.onmessage = () => {
            const ipdView = document.getElementById('ipdPatientsView');
            if (ipdView && ipdView.classList.contains('active')) {
                loadIpdPatients();
            }
        };
    } catch (err) {}
}

window.addEventListener('beforeunload', stopIpdLivePolling);
window.addEventListener('pagehide', stopIpdLivePolling);

// ============================================================================
// 3B. DISCHARGED PATIENTS REPORT MODULE (DOCTOR DESK)
// ============================================================================
let dpFiltersInitialized = false;
let dpReportDataCache = [];
let dpAbortController = null;

async function initDoctorDischargedPatients() {
    const fromEl = document.getElementById('dpFromDate');
    const toEl = document.getElementById('dpToDate');
    const today = getHospitalLocalDate(new Date());

    // Default From Date: 1st of previous month so all historical/current discharges appear
    if (fromEl && !fromEl.value) {
        const d = new Date();
        d.setMonth(d.getMonth() - 1);
        d.setDate(1);
        fromEl.value = getHospitalLocalDate(d);
    }
    if (toEl && !toEl.value) {
        toEl.value = today;
    }

    if (!dpFiltersInitialized) {
        try {
            let departments = [];
            try {
                const dRes = await fetch('/api/doctor/departments');
                const dData = await dRes.json();
                if (dData.success && Array.isArray(dData.departments || dData.data)) {
                    departments = dData.departments || dData.data;
                }
            } catch (err) {
                const fallbackRes = await fetch('/api/departments');
                const fallbackData = await fallbackRes.json();
                if (fallbackData.success && Array.isArray(fallbackData.data)) {
                    departments = fallbackData.data;
                }
            }

            const deptSelect = document.getElementById('dpDeptFilter');
            if (deptSelect) {
                deptSelect.innerHTML = '<option value="All Departments">All Departments</option>' +
                    departments.map(d => `<option value="${escapeHtml(d.name)}">${escapeHtml(d.name)}</option>`).join('');
                deptSelect.value = 'All Departments';
            }

            await loadDpWardsForDept('All Departments');
            dpFiltersInitialized = true;
        } catch (e) {
            console.error("Init Discharged Patients Filters Error:", e);
        }
    }

    await loadDoctorDischargedPatients();
}

async function loadDpWardsForDept(departmentName) {
    const wardSelect = document.getElementById('dpWardFilter');
    if (!wardSelect) return;

    try {
        const url = (departmentName && departmentName !== 'All Departments')
            ? `/api/doctor/wards?department=${encodeURIComponent(departmentName)}`
            : '/api/doctor/wards';
        const res = await fetch(url);
        const data = await res.json();
        const wards = (data.success && Array.isArray(data.wards || data.data))
            ? (data.wards || data.data)
            : [];

        wardSelect.innerHTML = '<option value="All Wards">All Wards</option>' +
            wards.map(w => `<option value="${escapeHtml(w)}">${escapeHtml(w)}</option>`).join('');
        wardSelect.value = 'All Wards';
    } catch (e) {
        console.error("Load Discharged Wards Error:", e);
        wardSelect.innerHTML = '<option value="All Wards">All Wards</option>';
        wardSelect.value = 'All Wards';
    }
}

async function onDpDeptChange() {
    const deptSelect = document.getElementById('dpDeptFilter');
    const selectedDept = deptSelect ? deptSelect.value : 'All Departments';
    await loadDpWardsForDept(selectedDept);
    await loadDoctorDischargedPatients();
}

async function loadDoctorDischargedPatients() {
    const tbody = document.getElementById('dpTableBody');
    const countEl = document.getElementById('dpTotalCount');
    if (!tbody) return;

    if (dpAbortController) {
        dpAbortController.abort();
    }
    dpAbortController = new AbortController();

    tbody.innerHTML = '<tr><td colspan="18" style="text-align:center; padding:20px; color:#64748b;"><i class="fas fa-spinner fa-spin" style="color:#0284c7; margin-right:6px;"></i> Loading discharged patients...</td></tr>';

    const fromDate = document.getElementById('dpFromDate')?.value || '';
    const toDate = document.getElementById('dpToDate')?.value || '';
    const department = (document.getElementById('dpDeptFilter')?.value || 'All Departments').trim();
    const ward = (document.getElementById('dpWardFilter')?.value || 'All Wards').trim();

    if (fromDate && toDate && fromDate > toDate) {
        tbody.innerHTML = '<tr><td colspan="18" style="text-align:center; color:#dc2626; padding:20px;"><i class="fas fa-exclamation-triangle" style="margin-right:6px;"></i> Invalid Date Range: From Date cannot be later than To Date</td></tr>';
        if (countEl) countEl.innerText = '0';
        return;
    }

    try {
        let url = `/api/doctor/discharged-patients?`;
        const params = new URLSearchParams();
        if (fromDate) params.append('from_date', fromDate);
        if (toDate) params.append('to_date', toDate);
        if (department && department !== 'All Departments' && department !== 'ALL') params.append('department', department);
        if (ward && ward !== 'All Wards' && ward !== 'ALL') params.append('ward', ward);
        url += params.toString();

        const res = await fetch(url, { signal: dpAbortController.signal });
        const result = await res.json();

        if (result.success && Array.isArray(result.data)) {
            dpReportDataCache = result.data;
            renderDoctorDischargedPatients(dpReportDataCache);
        } else {
            // Fallback to IPD discharge report endpoint if available
            try {
                let fallbackUrl = `/api/ipd/reports/patient-discharge-report?` + params.toString();
                const fbRes = await fetch(fallbackUrl, { signal: dpAbortController.signal });
                const fbResult = await fbRes.json();
                if (fbResult.success && Array.isArray(fbResult.data)) {
                    dpReportDataCache = fbResult.data;
                    renderDoctorDischargedPatients(dpReportDataCache);
                    return;
                }
            } catch (fbErr) {
                console.warn("Fallback to /api/ipd/reports/patient-discharge-report failed:", fbErr);
            }

            tbody.innerHTML = `<tr><td colspan="18" style="text-align:center; color:#dc2626; padding:20px;"><i class="fas fa-exclamation-circle"></i> ${escapeHtml(result.message || 'Failed to load discharge records')}</td></tr>`;
            if (countEl) countEl.innerText = '0';
        }
    } catch (e) {
        if (e.name === 'AbortError') return;
        console.error("Load Discharged Patients Error:", e);
        tbody.innerHTML = '<tr><td colspan="18" style="text-align:center; color:#dc2626; padding:20px;"><i class="fas fa-exclamation-triangle"></i> Network error loading discharged patients</td></tr>';
        if (countEl) countEl.innerText = '0';
    }
}

function renderDoctorDischargedPatients(data) {
    const tbody = document.getElementById('dpTableBody');
    const countEl = document.getElementById('dpTotalCount');
    if (!tbody) return;

    tbody.innerHTML = '';

    if (!data || data.length === 0) {
        tbody.innerHTML = '<tr><td colspan="18" style="text-align:center; padding:25px; color:#64748b;"><i class="fas fa-user-slash" style="margin-right:6px;"></i> No discharge records found for the selected criteria.</td></tr>';
        if (countEl) countEl.innerText = '0';
        return;
    }

    if (countEl) countEl.innerText = data.length;

    data.forEach((r, idx) => {
        const tr = document.createElement('tr');
        const sNo = idx + 1;
        const statusBadgeClass = (r.status === 'NORMAL' || r.status === 'Discharged') ? 'badge-success' : 'badge-info';

        // Format dates strictly into DD-MM-YYYY format
        const admDateDisp = (r.adm_date && r.adm_date !== '-') ? (typeof formatDate === 'function' ? formatDate(r.adm_date) : r.adm_date) : '-';
        const disDateDisp = (r.dis_date && r.dis_date !== '-') ? (typeof formatDate === 'function' ? formatDate(r.dis_date) : r.dis_date) : '-';

        tr.innerHTML = `
            <td style="text-align:center; font-weight:600;">${sNo}</td>
            <td style="text-align:center;">${escapeHtml(r.cr_no || '-')}</td>
            <td style="text-align:center; font-weight:600;">${escapeHtml(r.ipd_no || '-')}</td>
            <td><strong>${escapeHtml(r.pt_name || '-')}</strong></td>
            <td>${escapeHtml(r.guardian || '-')}</td>
            <td style="text-align:center;">${escapeHtml(r.age_sex || '-')}</td>
            <td style="text-align:center;">${admDateDisp}</td>
            <td style="text-align:center; font-weight:600; color:#0369a1;">${disDateDisp}</td>
            <td style="text-align:center;">${escapeHtml(r.d_time || '-')}</td>
            <td style="text-align:center;">${escapeHtml(r.bed_no || '-')}</td>
            <td>${escapeHtml(r.ward || '-')}</td>
            <td>${escapeHtml(r.department || '-')}</td>
            <td>${escapeHtml(r.unit || '-')}</td>
            <td>${escapeHtml(r.diag || '-')}</td>
            <td style="text-align:center;"><span class="badge ${statusBadgeClass}">${escapeHtml(r.status || '-')}</span></td>
            <td style="text-align:center;">${escapeHtml(r.type || '-')}</td>
            <td>${escapeHtml(r.consultant || '-')}</td>
            <td style="text-align:center;">${escapeHtml(r.user || '-')}</td>
        `;
        tbody.appendChild(tr);
    });
}

async function resetDoctorDischargedFilters() {
    const fromEl = document.getElementById('dpFromDate');
    const toEl = document.getElementById('dpToDate');
    const deptSelect = document.getElementById('dpDeptFilter');
    const wardSelect = document.getElementById('dpWardFilter');

    const today = getHospitalLocalDate(new Date());
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    d.setDate(1);

    if (fromEl) fromEl.value = getHospitalLocalDate(d);
    if (toEl) toEl.value = today;
    if (deptSelect) deptSelect.value = 'All Departments';
    await loadDpWardsForDept('All Departments');
    if (wardSelect) wardSelect.value = 'All Wards';

    await loadDoctorDischargedPatients();
}

function closeDischargedPatientsReport() {
    switchTab(previousDoctorTab && previousDoctorTab !== 'dischargedPatientsView' ? previousDoctorTab : 'dashboardView');
}

function printDoctorDischargedPatientsReport() {
    if (!dpReportDataCache || dpReportDataCache.length === 0) {
        alert("No discharge records to print.");
        return;
    }

    const fromDateVal = document.getElementById('dpFromDate')?.value || '';
    const toDateVal = document.getElementById('dpToDate')?.value || '';
    const dept = document.getElementById('dpDeptFilter')?.value || 'All Departments';
    const ward = document.getElementById('dpWardFilter')?.value || 'All Wards';

    const fromDateDisp = fromDateVal ? (typeof formatDate === 'function' ? formatDate(fromDateVal) : fromDateVal) : 'All';
    const toDateDisp = toDateVal ? (typeof formatDate === 'function' ? formatDate(toDateVal) : toDateVal) : 'All';

    const printWin = window.open('', '_blank', 'width=1200,height=800');
    if (!printWin) {
        alert("Pop-up blocked. Please allow pop-ups for this site to print.");
        return;
    }

    let rowsHtml = dpReportDataCache.map((r, idx) => {
        const admDateDisp = (r.adm_date && r.adm_date !== '-') ? (typeof formatDate === 'function' ? formatDate(r.adm_date) : r.adm_date) : '-';
        const disDateDisp = (r.dis_date && r.dis_date !== '-') ? (typeof formatDate === 'function' ? formatDate(r.dis_date) : r.dis_date) : '-';
        return `
            <tr>
                <td style="text-align:center;">${idx + 1}</td>
                <td style="text-align:center;">${escapeHtml(r.cr_no || '-')}</td>
                <td style="text-align:center;">${escapeHtml(r.ipd_no || '-')}</td>
                <td>${escapeHtml(r.pt_name || '-')}</td>
                <td>${escapeHtml(r.guardian || '-')}</td>
                <td style="text-align:center;">${escapeHtml(r.age_sex || '-')}</td>
                <td style="text-align:center;">${admDateDisp}</td>
                <td style="text-align:center;">${disDateDisp}</td>
                <td style="text-align:center;">${escapeHtml(r.d_time || '-')}</td>
                <td style="text-align:center;">${escapeHtml(r.bed_no || '-')}</td>
                <td>${escapeHtml(r.ward || '-')}</td>
                <td>${escapeHtml(r.department || '-')}</td>
                <td>${escapeHtml(r.unit || '-')}</td>
                <td>${escapeHtml(r.diag || '-')}</td>
                <td style="text-align:center;">${escapeHtml(r.status || '-')}</td>
                <td style="text-align:center;">${escapeHtml(r.type || '-')}</td>
                <td>${escapeHtml(r.consultant || '-')}</td>
                <td style="text-align:center;">${escapeHtml(r.user || '-')}</td>
            </tr>
        `;
    }).join('');

    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Patient Discharge Report - Doctor Desk</title>
            <style>
                @page { size: landscape; margin: 10mm; }
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 10px; margin: 0; color: #1e293b; }
                .report-header { text-align: center; margin-bottom: 12px; }
                .report-header h2 { margin: 0 0 4px 0; font-size: 16px; color: #0f172a; }
                .report-header h3 { margin: 0 0 8px 0; font-size: 13px; color: #475569; }
                .meta-bar { display: flex; justify-content: space-between; font-weight: bold; margin-bottom: 8px; font-size: 11px; padding: 6px 8px; background: #f1f5f9; border: 1px solid #cbd5e1; }
                table { width: 100%; border-collapse: collapse; }
                th, td { border: 1px solid #94a3b8; padding: 4px 6px; text-align: left; vertical-align: middle; }
                th { background-color: #e2e8f0; font-weight: bold; font-size: 10.5px; }
            </style>
        </head>
        <body>
            <div class="report-header">
                <h2>Hospital Information Management System</h2>
                <h3>Patient Discharge Report (Doctor Desk)</h3>
            </div>
            <div class="meta-bar">
                <div>From Date: ${fromDateDisp} &nbsp;&bull;&nbsp; To Date: ${toDateDisp} &nbsp;&bull;&nbsp; Dept: ${escapeHtml(dept)} &nbsp;&bull;&nbsp; Ward: ${escapeHtml(ward)}</div>
                <div>Total Discharged Patients: ${dpReportDataCache.length}</div>
            </div>
            <table>
                <thead>
                    <tr>
                        <th style="text-align:center;">S.No.</th>
                        <th style="text-align:center;">UHID No.</th>
                        <th style="text-align:center;">I.P. No.</th>
                        <th>Pt Name</th>
                        <th>Guardian</th>
                        <th style="text-align:center;">Age/Sex</th>
                        <th style="text-align:center;">Adm. Date</th>
                        <th style="text-align:center;">Dis. Date</th>
                        <th style="text-align:center;">D. Time</th>
                        <th style="text-align:center;">Bed No.</th>
                        <th>Ward</th>
                        <th>Department</th>
                        <th>Unit</th>
                        <th>Diag.</th>
                        <th style="text-align:center;">Status</th>
                        <th style="text-align:center;">Type</th>
                        <th>Consultant</th>
                        <th style="text-align:center;">User</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
            </table>
            <script>
                window.onload = function() {
                    window.print();
                };
            </script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// ============================================================================
// 4. OPD CONSULTATION WORKFLOW
// ============================================================================
async function selectOpdForConsultation(opdNo, uhid, patientName, deptName) {
    const list = window.currentOpdPatients || [];
    const p = list.find(x => String(x.opd_number) === String(opdNo) || (uhid && String(x.uhid) === String(uhid)));
    if (p) {
        opdNo = p.opd_number || opdNo;
        uhid = p.uhid || uhid;
        patientName = p.patient_name || patientName;
        deptName = p.department_name || deptName;
    }

    // Populate patient banner safely
    const elName = document.getElementById('conPatName');
    if (elName) elName.innerText = patientName || '--';

    const elUHID = document.getElementById('conPatUHID');
    if (elUHID) elUHID.innerText = uhid || '--';

    const elOPD = document.getElementById('conPatOPD');
    if (elOPD) elOPD.innerText = opdNo || '--';

    const elDept = document.getElementById('conPatDept');
    if (elDept) elDept.innerText = deptName || 'General Medicine';

    const elAgeSex = document.getElementById('conPatAgeSex');
    if (elAgeSex) {
        elAgeSex.innerText = (p && (p.age || p.gender)) ? `${p.age || '--'} / ${p.gender || '--'}` : '--';
    }

    // Clear previous patient inputs before opening to avoid showing stale data from another patient
    const form = document.getElementById('consultationForm');
    if (form) form.reset();

    // Re-set patient identity fields
    const inputUHID = document.getElementById('conUHID');
    if (inputUHID) inputUHID.value = uhid || '';

    const inputOPD = document.getElementById('conOPD');
    if (inputOPD) inputOPD.value = opdNo || '';

    const inputConId = document.getElementById('conConsultationId');
    if (inputConId) inputConId.value = (p && p.consultation_id) ? p.consultation_id : '';

    const inputDocId = document.getElementById('conDoctorId');
    if (inputDocId && p && p.doctor_id) inputDocId.value = p.doctor_id;

    const inputDocName = document.getElementById('conDoctorName');
    if (inputDocName && p && p.doctor_name) inputDocName.value = p.doctor_name;

    // Pre-populate diagnosis if present from OPD registration
    if (p && p.diagnosis && document.getElementById('conDiagnosis')) {
        document.getElementById('conDiagnosis').value = p.diagnosis;
    }

    // Open consultation modal immediately so the user experiences zero lag
    openModal('consultationModal');

    // Asynchronously load existing consultation details for this patient / OPD visit
    try {
        let existing = null;
        if (p && p.consultation_id) {
            try {
                const res = await fetch(`/api/doctor/consultations/${p.consultation_id}`);
                const cdata = await res.json();
                if (cdata.success && cdata.consultation) existing = cdata.consultation;
            } catch (e) {
                console.warn('Error fetching consultation by ID:', e);
            }
        }

        if (!existing && opdNo) {
            try {
                const res = await fetch(`/api/doctor/consultations?opd_number=${encodeURIComponent(opdNo)}`);
                const cdata = await res.json();
                if (cdata.success && cdata.consultations && cdata.consultations.length > 0) {
                    existing = cdata.consultations[0];
                }
            } catch (e) {
                console.warn('Error fetching consultation by OPD number:', e);
            }
        }

        if (!existing && uhid) {
            try {
                const res = await fetch(`/api/doctor/consultations?uhid=${encodeURIComponent(uhid)}&limit=1`);
                const cdata = await res.json();
                if (cdata.success && cdata.consultations && cdata.consultations.length > 0) {
                    const latest = cdata.consultations[0];
                    if (latest.opd_number === opdNo) {
                        existing = latest;
                    } else {
                        // Prefill past medical history and allergies from previous record
                        if (document.getElementById('conOPD')?.value === opdNo) {
                            if (document.getElementById('conPastHistory') && !document.getElementById('conPastHistory').value) {
                                document.getElementById('conPastHistory').value = latest.past_medical_history || '';
                            }
                            if (document.getElementById('conAllergies') && !document.getElementById('conAllergies').value) {
                                document.getElementById('conAllergies').value = latest.allergies || '';
                            }
                        }
                    }
                }
            } catch (e) {
                console.warn('Error fetching patient previous consultation history:', e);
            }
        }

        if (existing) {
            // Guard: ensure the modal is still open for the selected patient
            if (document.getElementById('conOPD')?.value === opdNo) {
                if (document.getElementById('conConsultationId')) document.getElementById('conConsultationId').value = existing.id || '';
                if (document.getElementById('conChiefComplaint')) document.getElementById('conChiefComplaint').value = existing.chief_complaint || '';
                if (document.getElementById('conHPI')) document.getElementById('conHPI').value = existing.history_present_illness || '';
                if (document.getElementById('conPastHistory')) document.getElementById('conPastHistory').value = existing.past_medical_history || '';
                if (document.getElementById('conAllergies')) document.getElementById('conAllergies').value = existing.allergies || '';
                if (document.getElementById('conExam')) document.getElementById('conExam').value = existing.clinical_examination || '';
                if (document.getElementById('conVitals')) document.getElementById('conVitals').value = existing.vitals_review || '';
                if (document.getElementById('conDiagnosis')) document.getElementById('conDiagnosis').value = existing.diagnosis_description || '';
                if (document.getElementById('conDiagCode')) document.getElementById('conDiagCode').value = existing.diagnosis_code || '';
                if (document.getElementById('conTreatment')) document.getElementById('conTreatment').value = existing.treatment_plan || '';
                if (document.getElementById('conInvestigation')) document.getElementById('conInvestigation').value = existing.investigation_advice || '';
                if (document.getElementById('conAdvice')) document.getElementById('conAdvice').value = existing.doctor_advice || '';
                if (document.getElementById('conFollowUpDate')) document.getElementById('conFollowUpDate').value = existing.follow_up_date || '';
                if (document.getElementById('conDoctorId') && existing.doctor_id) document.getElementById('conDoctorId').value = existing.doctor_id;
                if (document.getElementById('conDoctorName') && existing.doctor_name) document.getElementById('conDoctorName').value = existing.doctor_name;
            }
        }
    } catch (err) {
        console.warn('Could not load patient existing consultation details:', err);
    }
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
        doctor_id: parseInt(document.getElementById('conDoctorId')?.value, 10) || 1,
        doctor_name: document.getElementById('conDoctorName')?.value || 'Dr. Consultant',
        department_name: document.getElementById('conPatDept')?.innerText || '',
        chief_complaint: complaint,
        history_present_illness: document.getElementById('conHPI')?.value || '',
        past_medical_history: document.getElementById('conPastHistory')?.value || '',
        allergies: document.getElementById('conAllergies')?.value || '',
        clinical_examination: document.getElementById('conExam')?.value || '',
        vitals_review: document.getElementById('conVitals')?.value || '',
        diagnosis_description: diagnosis,
        diagnosis_code: document.getElementById('conDiagCode')?.value || '',
        treatment_plan: document.getElementById('conTreatment')?.value || '',
        investigation_advice: document.getElementById('conInvestigation')?.value || '',
        doctor_advice: document.getElementById('conAdvice')?.value || '',
        follow_up_date: document.getElementById('conFollowUpDate')?.value || null,
        status: status
    };

    try {
        const conId = document.getElementById('conConsultationId')?.value;
        let url = '/api/doctor/consultations';
        let method = 'POST';
        if (conId) {
            url = `/api/doctor/consultations/${conId}`;
            method = 'PUT';
        }

        const res = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const d = await res.json();
        if (d.success) {
            const numStr = d.consultation_no ? ` ${d.consultation_no}` : '';
            showToast(`Consultation${numStr} ${status.toLowerCase()} successfully!`, 'success');
            closeModal('consultationModal');
            document.getElementById('consultationForm').reset();
            if (document.getElementById('conConsultationId')) document.getElementById('conConsultationId').value = '';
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

// ============================================================================
// 4. PATIENT SEARCH & COMPREHENSIVE MEDICAL HISTORY
// ============================================================================

let patientSearchCache = [];
window.currentLoadedHistory = null;
window.currentLoadedInvestigations = [];

function sanitizeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

async function executePatientSearch() {
    const input = document.getElementById('patientSearchInput');
    const query = input ? input.value.trim() : '';
    const statusText = document.getElementById('patientSearchStatusText');
    const resultsWrapper = document.getElementById('patientSearchResultsWrapper');
    const resultsBody = document.getElementById('patientSearchResultsBody');
    const matchCountEl = document.getElementById('patientMatchCount');
    const historyContainer = document.getElementById('patientHistoryContainer');
    const searchBtn = document.getElementById('patientSearchBtn');

    if (!query) {
        showToast('Please enter a UHID No., IPD No., or Patient Name', 'info');
        if (input) input.focus();
        return;
    }

    if (statusText) statusText.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Searching...';
    if (searchBtn) searchBtn.disabled = true;

    try {
        const res = await fetch(`/api/doctor/patients/search?q=${encodeURIComponent(query)}`);
        const data = await res.json();

        if (!data.success) {
            throw new Error(data.message || 'Search failed');
        }

        const patients = data.patients || [];
        patientSearchCache = patients;

        if (matchCountEl) matchCountEl.textContent = patients.length;

        if (patients.length === 0) {
            if (resultsWrapper) resultsWrapper.style.display = 'block';
            if (historyContainer) historyContainer.style.display = 'none';
            if (resultsBody) {
                resultsBody.innerHTML = `
                    <tr>
                        <td colspan="8" style="text-align:center; padding:32px; color:#64748b;">
                            <i class="fas fa-user-slash" style="font-size:28px; color:#94a3b8; display:block; margin-bottom:8px;"></i>
                            No patients found matching "<strong>${sanitizeHtml(query)}</strong>"
                        </td>
                    </tr>
                `;
            }
            if (statusText) statusText.textContent = '0 patients found';
        } else {
            if (resultsWrapper) resultsWrapper.style.display = 'block';
            if (resultsBody) {
                resultsBody.innerHTML = patients.map(p => {
                    const isAdmitted = p.is_admitted;
                    const typeBadge = isAdmitted 
                        ? '<span class="badge badge-success"><i class="fas fa-procedures"></i> IPD</span>' 
                        : `<span class="badge badge-info">${sanitizeHtml(p.patient_type || 'OPD')}</span>`;
                    const wardBedText = isAdmitted ? sanitizeHtml(p.ward_bed || '-') : '<span style="color:#94a3b8;">--</span>';

                    return `
                        <tr>
                            <td><strong style="color:#0284c7;">${sanitizeHtml(p.uhid)}</strong></td>
                            <td><strong style="color:#0f172a;">${sanitizeHtml(p.patient_name)}</strong></td>
                            <td>${sanitizeHtml(p.age || '-')} ${sanitizeHtml(p.age_unit || 'Y')} / ${sanitizeHtml(p.gender || '-')}</td>
                            <td>${typeBadge}</td>
                            <td>${p.ipd_number ? `<strong style="color:#16a34a;">${sanitizeHtml(p.ipd_number)}</strong>` : '<span style="color:#94a3b8;">--</span>'}</td>
                            <td>${sanitizeHtml(p.department || '-')}</td>
                            <td>${wardBedText}</td>
                            <td style="text-align:center;">
                                <button type="button" class="btn-action btn-blue" style="padding:4px 10px; font-size:12px;" onclick="loadPatientMedicalHistory('${sanitizeHtml(p.uhid)}')">
                                    <i class="fas fa-file-medical-alt"></i> View History
                                </button>
                            </td>
                        </tr>
                    `;
                }).join('');
            }

            if (patients.length === 1) {
                if (statusText) statusText.textContent = '1 matching patient found (loading history...)';
                // Automatically open medical history for single match
                await loadPatientMedicalHistory(patients[0].uhid);
            } else {
                if (statusText) statusText.textContent = `${patients.length} matching patients found`;
                // Keep results visible and hide previous history until user chooses
                if (historyContainer) historyContainer.style.display = 'none';
            }
        }
    } catch (e) {
        console.error("Execute Patient Search Error:", e);
        showToast(`Search failed: ${e.message}`, 'error');
        if (statusText) statusText.textContent = 'Search failed';
    } finally {
        if (searchBtn) searchBtn.disabled = false;
    }
}

function clearPatientSearch() {
    const input = document.getElementById('patientSearchInput');
    const resultsWrapper = document.getElementById('patientSearchResultsWrapper');
    const historyContainer = document.getElementById('patientHistoryContainer');
    const statusText = document.getElementById('patientSearchStatusText');

    if (input) {
        input.value = '';
        input.focus();
    }
    if (resultsWrapper) resultsWrapper.style.display = 'none';
    if (historyContainer) historyContainer.style.display = 'none';
    if (statusText) statusText.textContent = 'Ready to search';
    patientSearchCache = [];
    window.currentLoadedHistory = null;
}

function backToSearchResults() {
    const resultsWrapper = document.getElementById('patientSearchResultsWrapper');
    if (resultsWrapper) {
        resultsWrapper.style.display = 'block';
        resultsWrapper.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

async function loadPatientMedicalHistory(uhid) {
    if (!uhid) return;
    const statusText = document.getElementById('patientSearchStatusText');
    const historyContainer = document.getElementById('patientHistoryContainer');

    if (statusText) statusText.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Loading medical history for UHID: ${uhid}...`;

    try {
        const res = await fetch(`/api/doctor/patients/${encodeURIComponent(uhid)}/history`);
        const data = await res.json();

        if (!data.success || !data.patient) {
            throw new Error(data.message || 'Patient history not found');
        }

        window.currentLoadedHistory = data;
        const p = data.patient;
        const ov = data.overview || {};
        const act = ov.active_admission;

        // Update Patient Identification Header Banner
        const nameEl = document.getElementById('histPatientName');
        const uhidEl = document.getElementById('histUhid');
        const typeBadge = document.getElementById('histPatientTypeBadge');
        const admBadge = document.getElementById('histAdmissionStatusBadge');
        const ageGenderEl = document.getElementById('histAgeGender');
        const phoneEl = document.getElementById('histPhone');
        const guardianEl = document.getElementById('histGuardian');
        const cityAddrEl = document.getElementById('histCityAddress');
        const wardBedDeptEl = document.getElementById('histWardBedDept');

        if (nameEl) nameEl.textContent = p.patient_name || '--';
        if (uhidEl) uhidEl.textContent = p.uhid || '--';
        if (ageGenderEl) ageGenderEl.textContent = `${p.age || '-'} ${p.age_unit || 'Y'} / ${p.gender || '-'}`;
        if (phoneEl) phoneEl.textContent = p.phone || '-';
        if (guardianEl) guardianEl.textContent = p.guardian_name ? `${p.guardian_name} ${p.guardian_relation ? `(${p.guardian_relation})` : ''}` : '-';
        if (cityAddrEl) cityAddrEl.textContent = p.address ? `${p.address}${p.city ? `, ${p.city}` : ''}` : (p.city || '-');

        if (typeBadge) {
            typeBadge.className = 'badge ' + (ov.is_admitted ? 'badge-success' : 'badge-info');
            typeBadge.textContent = ov.is_admitted ? 'IPD Inpatient' : (ov.latest_opd ? 'OPD Patient' : 'Patient');
        }

        if (ov.is_admitted && act) {
            if (admBadge) {
                admBadge.style.display = 'inline-block';
                admBadge.className = 'badge badge-success';
                admBadge.innerHTML = `<i class="fas fa-procedures"></i> Admitted: ${sanitizeHtml(act.ward || '')} (${sanitizeHtml(act.bed_number || '')})`;
            }
            if (wardBedDeptEl) {
                wardBedDeptEl.innerHTML = `<strong>IPD: ${sanitizeHtml(act.ipd_number)}</strong> &bull; ${sanitizeHtml(act.department_name || act.ward || '-')} &bull; Admitted on ${formatDisplayDateTime(act.admission_date)}`;
            }
        } else {
            if (admBadge) admBadge.style.display = 'none';
            if (wardBedDeptEl) {
                if (ov.latest_opd) {
                    wardBedDeptEl.innerHTML = `Latest OPD: <strong>${sanitizeHtml(ov.latest_opd.opd_number)}</strong> &bull; ${sanitizeHtml(ov.latest_opd.department_name || '-')} (${formatDisplayDate(ov.latest_opd.visit_date)})`;
                } else {
                    wardBedDeptEl.textContent = 'Outpatient / Discharged';
                }
            }
        }

        // Render all 9 history tabs
        renderHistoryOverview(data);
        renderHistoryOpd(data.history?.opd_history || []);
        renderHistoryIpd(data.history?.ipd_history || []);
        renderHistoryDoctorNotes(data.history?.doctor_notes || {});
        renderHistoryPrescriptions(data.history?.prescriptions || []);
        renderHistoryNursing(data.history?.nursing_records || {});
        renderHistoryVitals(data.history?.vital_signs || []);
        renderHistoryInvestigations(data.history?.investigations || []);
        renderHistoryDischarge(data.history?.discharge_summary || {});

        // Display history view and select tab 1 by default
        if (historyContainer) historyContainer.style.display = 'flex';
        switchHistorySubTab('histTabOverview');

        if (statusText) statusText.textContent = `Viewing medical history: ${p.patient_name} (${p.uhid})`;

        // Scroll to history header
        historyContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
        console.error("Load Patient History Error:", e);
        showToast(`Failed to load medical history: ${e.message}`, 'error');
        if (statusText) statusText.textContent = 'Failed to load history';
    }
}

function switchHistorySubTab(subTabId) {
    document.querySelectorAll('.hist-tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.hist-tab-pane').forEach(pane => {
        pane.classList.remove('active');
        pane.style.display = 'none';
    });

    const targetPane = document.getElementById(subTabId);
    if (targetPane) {
        targetPane.classList.add('active');
        targetPane.style.display = 'block';
    }

    const targetBtn = Array.from(document.querySelectorAll('.hist-tab-btn')).find(b => b.getAttribute('onclick')?.includes(subTabId));
    if (targetBtn) targetBtn.classList.add('active');
}

// 1. Patient Overview
function renderHistoryOverview(data) {
    const pane = document.getElementById('histTabOverview');
    if (!pane) return;

    const p = data.patient || {};
    const ov = data.overview || {};
    const act = ov.active_admission;
    const lastOpd = ov.latest_opd;
    const hist = data.history || {};

    const opdCount = (hist.opd_history || []).length;
    const ipdCount = (hist.ipd_history || []).length;
    const docNotesCount = ((hist.doctor_notes?.consultations || []).length) + ((hist.doctor_notes?.progress_notes || []).length);
    const rxCount = (hist.prescriptions || []).length;
    const vitalsCount = (hist.vital_signs || []).length;
    const invCount = (hist.investigations || []).length;

    let admissionHtml = '';
    if (ov.is_admitted && act) {
        admissionHtml = `
            <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:14px; margin-bottom:16px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                    <div style="display:flex; align-items:center; gap:8px;">
                        <span class="badge badge-success" style="font-size:12px;"><i class="fas fa-procedures"></i> Currently Admitted</span>
                        <strong style="color:#166534; font-size:14px;">IPD No: ${sanitizeHtml(act.ipd_number)}</strong>
                    </div>
                    <span style="font-size:12px; color:#15803d;">Admitted on: <strong>${formatDisplayDateTime(act.admission_date)}</strong></span>
                </div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:10px; margin-top:10px; font-size:13px; color:#1e293b;">
                    <div><span style="color:#64748b;">Ward:</span> <strong>${sanitizeHtml(act.ward || '-')}</strong></div>
                    <div><span style="color:#64748b;">Bed Number:</span> <strong>${sanitizeHtml(act.bed_number || '-')}</strong></div>
                    <div><span style="color:#64748b;">Department:</span> <strong>${sanitizeHtml(act.department_name || '-')}</strong></div>
                    <div><span style="color:#64748b;">Attending Doctor:</span> <strong>${sanitizeHtml(act.doctor_name || '-')}</strong></div>
                    <div><span style="color:#64748b;">Admission Type:</span> <strong>${sanitizeHtml(act.admission_type || 'Routine')}</strong></div>
                    <div><span style="color:#64748b;">Provisional Diagnosis:</span> <strong>${sanitizeHtml(act.provisional_diagnosis || '-')}</strong></div>
                </div>
            </div>
        `;
    } else {
        admissionHtml = `
            <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px 14px; margin-bottom:16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <div style="display:flex; align-items:center; gap:8px;">
                    <span class="badge badge-secondary" style="font-size:11px;">Not Currently Admitted</span>
                    <span style="color:#475569; font-size:13px;">${lastOpd ? `Latest OPD Visit: <strong>${sanitizeHtml(lastOpd.opd_number)}</strong> on ${formatDisplayDate(lastOpd.visit_date)} (${sanitizeHtml(lastOpd.department_name || '-')})` : 'No current active admission'}</span>
                </div>
                ${act ? `<span style="font-size:12px; color:#64748b;">Last IPD Admission: ${sanitizeHtml(act.ipd_number)} (Discharged)</span>` : ''}
            </div>
        `;
    }

    pane.innerHTML = `
        ${admissionHtml}

        <div style="display:flex; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
            <div class="overview-metric-box">
                <div class="metric-num" style="color:#0284c7;">${opdCount}</div>
                <div class="metric-lbl">OPD Visits</div>
            </div>
            <div class="overview-metric-box">
                <div class="metric-num" style="color:#16a34a;">${ipdCount}</div>
                <div class="metric-lbl">IPD Admissions</div>
            </div>
            <div class="overview-metric-box">
                <div class="metric-num" style="color:#7c3aed;">${docNotesCount}</div>
                <div class="metric-lbl">Doctor Notes</div>
            </div>
            <div class="overview-metric-box">
                <div class="metric-num" style="color:#ea580c;">${rxCount}</div>
                <div class="metric-lbl">Prescriptions</div>
            </div>
            <div class="overview-metric-box">
                <div class="metric-num" style="color:#dc2626;">${vitalsCount}</div>
                <div class="metric-lbl">Vitals Logs</div>
            </div>
            <div class="overview-metric-box">
                <div class="metric-num" style="color:#0d9488;">${invCount}</div>
                <div class="metric-lbl">Investigations</div>
            </div>
        </div>

        <div class="card-panel" style="padding:14px; margin-bottom:12px;">
            <div class="panel-header" style="margin-bottom:10px;">
                <h4 style="margin:0; font-size:14px; font-weight:700; color:#1e293b;"><i class="fas fa-address-card" style="color:#0284c7;"></i> Patient Demographic Profile</h4>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:12px; font-size:13px;">
                <div><span style="color:#64748b;">Full Name:</span> <strong style="color:#0f172a;">${sanitizeHtml(p.patient_name || '-')}</strong></div>
                <div><span style="color:#64748b;">UHID:</span> <strong style="color:#0284c7;">${sanitizeHtml(p.uhid || '-')}</strong></div>
                <div><span style="color:#64748b;">Age / Gender:</span> <strong>${sanitizeHtml(p.age || '-')} ${sanitizeHtml(p.age_unit || 'Y')} / ${sanitizeHtml(p.gender || '-')}</strong></div>
                <div><span style="color:#64748b;">Contact Phone:</span> <strong>${sanitizeHtml(p.phone || '-')}</strong></div>
                <div><span style="color:#64748b;">Guardian:</span> <strong>${sanitizeHtml(p.guardian_name || '-')} ${p.guardian_relation ? `(${sanitizeHtml(p.guardian_relation)})` : ''}</strong></div>
                <div><span style="color:#64748b;">City / Village:</span> <strong>${sanitizeHtml(p.city || p.area_village || '-')}</strong></div>
                <div><span style="color:#64748b;">Address:</span> <strong>${sanitizeHtml(p.address || '-')}</strong></div>
                <div><span style="color:#64748b;">State:</span> <strong>${sanitizeHtml(p.state || '-')}</strong></div>
                <div><span style="color:#64748b;">ID Proof:</span> <strong>${sanitizeHtml(p.id_proof_type || 'None')} ${p.id_proof_no ? `(${sanitizeHtml(p.id_proof_no)})` : ''}</strong></div>
                <div><span style="color:#64748b;">ABHA Number:</span> <strong>${sanitizeHtml(p.abha_no || '-')}</strong></div>
                <div><span style="color:#64748b;">Patient Category:</span> <strong>${sanitizeHtml(p.patient_category || 'General')}</strong></div>
                <div><span style="color:#64748b;">Registered Date:</span> <strong>${formatDisplayDateTime(p.created_at)}</strong></div>
            </div>
        </div>
    `;
}

// 2. OPD History
function renderHistoryOpd(opdVisits) {
    const pane = document.getElementById('histTabOpd');
    if (!pane) return;

    if (!opdVisits || opdVisits.length === 0) {
        pane.innerHTML = '<div class="empty-history-notice"><i class="fas fa-folder-open"></i>No previous records found</div>';
        return;
    }

    pane.innerHTML = `
        <div style="margin-bottom:10px; font-size:13px; font-weight:600; color:#475569;">
            Total OPD Visits: ${opdVisits.length}
        </div>
        <div class="table-responsive">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>Visit Date & Time</th>
                        <th>Encounter / Visit No.</th>
                        <th>Department</th>
                        <th>Consulting Doctor</th>
                        <th>Specialties</th>
                        <th>Clinical Diagnosis / Notes</th>
                        <th>Investigation Advice</th>
                        <th>Fee / Mode</th>
                    </tr>
                </thead>
                <tbody>
                    ${opdVisits.map(v => `
                        <tr>
                            <td><strong>${formatDisplayDateTime(v.visit_date, v.visit_time)}</strong></td>
                            <td><strong style="color:#0284c7;">${sanitizeHtml(v.opd_number)}</strong></td>
                            <td>${sanitizeHtml(v.department_name || '-')}</td>
                            <td>${sanitizeHtml(v.doctor_name || '-')}</td>
                            <td>${sanitizeHtml(v.specialties || '-')}</td>
                            <td>${v.diagnosis ? `<span style="color:#0f172a; font-weight:600;">${sanitizeHtml(v.diagnosis)}</span>` : '<span style="color:#94a3b8;">--</span>'}</td>
                            <td>${v.investigation ? sanitizeHtml(v.investigation) : '<span style="color:#94a3b8;">--</span>'}</td>
                            <td>₹${v.registration_fee || '0'} <span style="font-size:11px; color:#64748b;">(${sanitizeHtml(v.payment_mode || 'Cash')})</span></td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
    `;
}

// 3. IPD History
function renderHistoryIpd(ipdAdmissions) {
    const pane = document.getElementById('histTabIpd');
    if (!pane) return;

    if (!ipdAdmissions || ipdAdmissions.length === 0) {
        pane.innerHTML = '<div class="empty-history-notice"><i class="fas fa-folder-open"></i>No previous records found</div>';
        return;
    }

    pane.innerHTML = `
        <div style="margin-bottom:10px; font-size:13px; font-weight:600; color:#475569;">
            Total IPD Admissions: ${ipdAdmissions.length}
        </div>
        <div class="table-responsive">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>IPD Number</th>
                        <th>Admission Date</th>
                        <th>Discharge Date</th>
                        <th>Ward / Bed</th>
                        <th>Department</th>
                        <th>Attending Doctor</th>
                        <th>Admission Type</th>
                        <th>Diagnosis</th>
                        <th>Status</th>
                    </tr>
                </thead>
                <tbody>
                    ${ipdAdmissions.map(a => {
                        const isAdmitted = a.status === 'Admitted';
                        const disDate = a.recorded_discharge_date || a.discharge_date;
                        const disTime = a.recorded_discharge_time || '';
                        const diag = a.discharge_final_diagnosis || a.provisional_diagnosis || '-';

                        return `
                            <tr>
                                <td><strong style="color:#16a34a;">${sanitizeHtml(a.ipd_number)}</strong></td>
                                <td><strong>${formatDisplayDateTime(a.admission_date)}</strong></td>
                                <td>${isAdmitted ? '<span class="badge badge-success"><i class="fas fa-procedures"></i> Currently Admitted</span>' : (disDate ? formatDisplayDateTime(disDate, disTime) : 'Discharged')}</td>
                                <td>${sanitizeHtml(a.ward || '-')} / <strong>${sanitizeHtml(a.bed_number || '-')}</strong></td>
                                <td>${sanitizeHtml(a.department_name || '-')}</td>
                                <td>${sanitizeHtml(a.doctor_name || '-')}</td>
                                <td>${sanitizeHtml(a.admission_type || 'Routine')}</td>
                                <td>${sanitizeHtml(diag)}</td>
                                <td><span class="badge ${isAdmitted ? 'badge-success' : 'badge-secondary'}">${sanitizeHtml(a.status || 'Discharged')}</span></td>
                            </tr>
                        `;
                    }).join('')}
                </tbody>
            </table>
        </div>
    `;
}

// 4. Doctor Notes & Diagnosis
function renderHistoryDoctorNotes(notes) {
    const pane = document.getElementById('histTabDoctorNotes');
    if (!pane) return;

    const consultations = notes?.consultations || [];
    const progressNotes = notes?.progress_notes || [];

    const entries = [];
    consultations.forEach(c => {
        entries.push({
            type: 'consultation',
            timestamp: (c.consultation_date || '') + ' ' + (c.consultation_time || ''),
            date: c.consultation_date,
            time: c.consultation_time,
            data: c
        });
    });
    progressNotes.forEach(p => {
        entries.push({
            type: 'progress_note',
            timestamp: (p.round_date || '') + ' ' + (p.round_time || ''),
            date: p.round_date,
            time: p.round_time,
            data: p
        });
    });

    entries.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));

    if (entries.length === 0) {
        pane.innerHTML = '<div class="empty-history-notice"><i class="fas fa-folder-open"></i>No previous records found</div>';
        return;
    }

    pane.innerHTML = `
        <div style="margin-bottom:10px; font-size:13px; font-weight:600; color:#475569;">
            Recorded Clinical Notes & Diagnoses (${entries.length})
        </div>
        <div>
            ${entries.map(e => {
                if (e.type === 'consultation') {
                    const c = e.data;
                    return `
                        <div class="hist-card-item" style="border-left:4px solid #16a34a;">
                            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px; border-bottom:1px solid #f1f5f9; padding-bottom:6px;">
                                <div style="display:flex; align-items:center; gap:8px;">
                                    <span class="badge badge-success" style="font-size:11px;"><i class="fas fa-stethoscope"></i> OPD Consultation</span>
                                    <strong style="color:#0f172a; font-size:13px;">${sanitizeHtml(c.consultation_no)}</strong>
                                    <span style="color:#64748b; font-size:12px;">Doctor: <strong>${sanitizeHtml(c.doctor_name || c.doc_name_resolved || '-')}</strong> (${sanitizeHtml(c.department_name || c.dept_name_resolved || '-')})</span>
                                </div>
                                <span style="font-size:12px; color:#475569; font-weight:600;"><i class="far fa-clock"></i> ${formatDisplayDateTime(c.consultation_date, c.consultation_time)}</span>
                            </div>
                            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:10px; font-size:13px;">
                                <div>
                                    <span style="color:#64748b; font-size:12px; font-weight:600; display:block;">CHIEF COMPLAINT:</span>
                                    <p style="margin:2px 0 6px; color:#1e293b;">${sanitizeHtml(c.chief_complaint || 'None recorded')}</p>
                                    ${c.history_present_illness ? `<span style="color:#64748b; font-size:11px;">History: ${sanitizeHtml(c.history_present_illness)}</span>` : ''}
                                </div>
                                <div>
                                    <span style="color:#64748b; font-size:12px; font-weight:600; display:block;">CLINICAL EXAMINATION:</span>
                                    <p style="margin:2px 0 6px; color:#1e293b;">${sanitizeHtml(c.clinical_examination || 'None recorded')}</p>
                                </div>
                                <div>
                                    <span style="color:#64748b; font-size:12px; font-weight:600; display:block;">DIAGNOSIS:</span>
                                    <p style="margin:2px 0 6px; color:#0f172a; font-weight:700;">${sanitizeHtml(c.diagnosis_description || 'None recorded')} ${c.diagnosis_code ? `<span class="badge badge-info" style="font-size:11px;">${sanitizeHtml(c.diagnosis_code)}</span>` : ''}</p>
                                </div>
                                <div>
                                    <span style="color:#64748b; font-size:12px; font-weight:600; display:block;">TREATMENT PLAN & ADVICE:</span>
                                    <p style="margin:2px 0 6px; color:#1e293b;">${sanitizeHtml(c.treatment_plan || c.doctor_advice || 'None recorded')}</p>
                                    ${c.follow_up_date ? `<span style="font-size:12px; color:#0284c7; font-weight:600;"><i class="fas fa-calendar-check"></i> Follow-up: ${formatDisplayDate(c.follow_up_date)}</span>` : ''}
                                </div>
                            </div>
                        </div>
                    `;
                } else {
                    const p = e.data;
                    return `
                        <div class="hist-card-item" style="border-left:4px solid #0284c7;">
                            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px; border-bottom:1px solid #f1f5f9; padding-bottom:6px;">
                                <div style="display:flex; align-items:center; gap:8px;">
                                    <span class="badge badge-info" style="font-size:11px;"><i class="fas fa-procedures"></i> IPD Progress Note / Round</span>
                                    <strong style="color:#0f172a; font-size:13px;">${sanitizeHtml(p.round_no || 'Round')} (IPD: ${sanitizeHtml(p.ipd_number)})</strong>
                                    <span style="color:#64748b; font-size:12px;">Doctor: <strong>${sanitizeHtml(p.doctor_name || p.doc_name_resolved || '-')}</strong></span>
                                </div>
                                <div style="display:flex; align-items:center; gap:8px;">
                                    <span class="badge badge-secondary" style="font-size:11px;">Status: ${sanitizeHtml(p.clinical_status || 'Stable')}</span>
                                    <span style="font-size:12px; color:#475569; font-weight:600;"><i class="far fa-clock"></i> ${formatDisplayDateTime(p.round_date, p.round_time)}</span>
                                </div>
                            </div>
                            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:10px; font-size:13px;">
                                <div>
                                    <span style="color:#64748b; font-size:12px; font-weight:600; display:block;">SUBJECTIVE & OBJECTIVE FINDINGS:</span>
                                    <p style="margin:2px 0 6px; color:#1e293b;">${sanitizeHtml(p.subjective_findings || p.objective_findings || 'None recorded')}</p>
                                </div>
                                <div>
                                    <span style="color:#64748b; font-size:12px; font-weight:600; display:block;">ASSESSMENT / DIAGNOSIS:</span>
                                    <p style="margin:2px 0 6px; color:#0f172a; font-weight:700;">${sanitizeHtml(p.assessment_diagnosis || 'None recorded')}</p>
                                </div>
                                <div>
                                    <span style="color:#64748b; font-size:12px; font-weight:600; display:block;">TREATMENT PLAN:</span>
                                    <p style="margin:2px 0 6px; color:#1e293b;">${sanitizeHtml(p.treatment_plan || 'None recorded')}</p>
                                </div>
                                <div>
                                    <span style="color:#64748b; font-size:12px; font-weight:600; display:block;">INSTRUCTIONS FOR NURSE:</span>
                                    <p style="margin:2px 0 6px; color:#1e293b;">${sanitizeHtml(p.instructions_for_nurse || 'None')}</p>
                                </div>
                            </div>
                        </div>
                    `;
                }
            }).join('')}
        </div>
    `;
}

// 5. Prescriptions & Medication
function renderHistoryPrescriptions(prescriptions) {
    const pane = document.getElementById('histTabPrescriptions');
    if (!pane) return;

    if (!prescriptions || prescriptions.length === 0) {
        pane.innerHTML = '<div class="empty-history-notice"><i class="fas fa-folder-open"></i>No previous records found</div>';
        return;
    }

    pane.innerHTML = `
        <div style="margin-bottom:10px; font-size:13px; font-weight:600; color:#475569;">
            Prescriptions & Medications Issued (${prescriptions.length})
        </div>
        <div>
            ${prescriptions.map(rx => {
                const items = rx.items || [];
                return `
                    <div class="hist-card-item">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px; border-bottom:1px solid #f1f5f9; padding-bottom:8px;">
                            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                                <span class="badge badge-purple" style="font-size:11px;"><i class="fas fa-prescription"></i> ${sanitizeHtml(rx.prescription_number || rx.id)}</span>
                                <span class="badge badge-info" style="font-size:11px;">${sanitizeHtml(rx.encounter_type || 'OPD')}</span>
                                <span style="font-size:13px; color:#1e293b;">Doctor: <strong>${sanitizeHtml(rx.doctor_name || '-')}</strong> (${sanitizeHtml(rx.department_name || '-')})</span>
                            </div>
                            <div style="display:flex; align-items:center; gap:8px;">
                                <span class="badge ${rx.status === 'Cancelled' ? 'badge-danger' : 'badge-success'}">${sanitizeHtml(rx.status || 'Active')}</span>
                                <span style="font-size:12px; color:#475569; font-weight:600;"><i class="far fa-calendar-alt"></i> ${formatDisplayDate(rx.prescription_date)}</span>
                            </div>
                        </div>

                        ${rx.diagnosis ? `<div style="font-size:13px; margin-bottom:8px;"><span style="color:#64748b;">Diagnosis:</span> <strong style="color:#0f172a;">${sanitizeHtml(rx.diagnosis)}</strong></div>` : ''}

                        ${items.length > 0 ? `
                            <div class="table-responsive" style="margin-top:8px;">
                                <table class="data-table" style="font-size:12px;">
                                    <thead>
                                        <tr>
                                            <th>#</th>
                                            <th>Medicine Name</th>
                                            <th>Generic Name</th>
                                            <th>Dosage Form & Strength</th>
                                            <th>Dose</th>
                                            <th>Frequency</th>
                                            <th>Duration</th>
                                            <th>Qty</th>
                                            <th>Instructions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${items.map((it, idx) => `
                                            <tr>
                                                <td>${idx + 1}</td>
                                                <td><strong style="color:#0f172a;">${sanitizeHtml(it.medicine_name)}</strong></td>
                                                <td>${sanitizeHtml(it.generic_name || '-')}</td>
                                                <td>${sanitizeHtml(it.dosage_form || '-')} ${sanitizeHtml(it.strength || '')}</td>
                                                <td>${sanitizeHtml(it.dose || '-')}</td>
                                                <td><span class="badge badge-info">${sanitizeHtml(it.frequency || '-')}</span></td>
                                                <td>${sanitizeHtml(it.duration || '-')}</td>
                                                <td><strong>${it.quantity || '-'}</strong></td>
                                                <td>${sanitizeHtml(it.special_instructions || '-')}</td>
                                            </tr>
                                        `).join('')}
                                    </tbody>
                                </table>
                            </div>
                        ` : '<div style="font-size:12px; color:#64748b; font-style:italic;">No individual medicine items listed</div>'}

                        ${rx.advice_instructions ? `
                            <div style="margin-top:8px; padding:6px 10px; background:#f8fafc; border-radius:4px; font-size:12px; color:#475569;">
                                <strong>General Advice:</strong> ${sanitizeHtml(rx.advice_instructions)}
                            </div>
                        ` : ''}
                    </div>
                `;
            }).join('')}
        </div>
    `;
}

// 6. Nursing Records
function renderHistoryNursing(nursing) {
    const pane = document.getElementById('histTabNursing');
    if (!pane) return;

    const assessments = nursing?.assessments || [];
    const carePlans = nursing?.care_plans || [];

    if (assessments.length === 0 && carePlans.length === 0) {
        pane.innerHTML = '<div class="empty-history-notice"><i class="fas fa-folder-open"></i>No previous records found</div>';
        return;
    }

    let html = '';

    if (assessments.length > 0) {
        html += `
            <div style="margin-bottom:12px;">
                <h4 style="margin:0 0 8px; font-size:14px; font-weight:700; color:#1e293b;"><i class="fas fa-user-nurse" style="color:#0284c7;"></i> Nursing Assessments (${assessments.length})</h4>
                <div class="table-responsive">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>Assessment Date/Time</th>
                                <th>Assessment No</th>
                                <th>Type</th>
                                <th>Nurse</th>
                                <th>Pain Score</th>
                                <th>Mobility</th>
                                <th>Fall Risk</th>
                                <th>Care Notes & Observations</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${assessments.map(a => `
                                <tr>
                                    <td><strong>${formatDisplayDateTime(a.assessment_date, a.assessment_time)}</strong></td>
                                    <td>${sanitizeHtml(a.assessment_no || '-')}</td>
                                    <td><span class="badge badge-info">${sanitizeHtml(a.assessment_type || 'Routine')}</span></td>
                                    <td>${sanitizeHtml(a.nurse_name || '-')}</td>
                                    <td>${a.pain_score !== null && a.pain_score !== undefined ? `${a.pain_score}/10 (${sanitizeHtml(a.pain_location || '-')})` : '-'}</td>
                                    <td>${sanitizeHtml(a.mobility_status || '-')}</td>
                                    <td><span class="badge ${a.fall_risk_level === 'High' ? 'badge-danger' : 'badge-secondary'}">${sanitizeHtml(a.fall_risk_level || 'Low')}</span></td>
                                    <td>${sanitizeHtml(a.nursing_care_notes || a.chief_complaint || '-')}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    if (carePlans.length > 0) {
        html += `
            <div style="margin-top:16px;">
                <h4 style="margin:0 0 8px; font-size:14px; font-weight:700; color:#1e293b;"><i class="fas fa-clipboard-check" style="color:#16a34a;"></i> Nursing Care Plans (${carePlans.length})</h4>
                <div class="table-responsive">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>Start Date</th>
                                <th>Need / Problem</th>
                                <th>Goal</th>
                                <th>Planned Intervention</th>
                                <th>Frequency</th>
                                <th>Responsible Staff</th>
                                <th>Status</th>
                                <th>Evaluation Notes</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${carePlans.map(cp => `
                                <tr>
                                    <td><strong>${formatDisplayDate(cp.start_date)}</strong></td>
                                    <td>${sanitizeHtml(cp.identified_need || '-')}</td>
                                    <td>${sanitizeHtml(cp.goal || '-')}</td>
                                    <td>${sanitizeHtml(cp.planned_intervention || '-')}</td>
                                    <td>${sanitizeHtml(cp.frequency || '-')}</td>
                                    <td>${sanitizeHtml(cp.responsible_staff || '-')}</td>
                                    <td><span class="badge ${cp.status === 'Active' ? 'badge-success' : 'badge-secondary'}">${sanitizeHtml(cp.status || '-')}</span></td>
                                    <td>${sanitizeHtml(cp.evaluation_notes || '-')}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    pane.innerHTML = html;
}

// 7. Vital Signs
function renderHistoryVitals(vitals) {
    const pane = document.getElementById('histTabVitals');
    if (!pane) return;

    if (!vitals || vitals.length === 0) {
        pane.innerHTML = '<div class="empty-history-notice"><i class="fas fa-folder-open"></i>No previous records found</div>';
        return;
    }

    pane.innerHTML = `
        <div style="margin-bottom:10px; font-size:13px; font-weight:600; color:#475569;">
            Recorded Vital Signs Log (${vitals.length} entries, latest first)
        </div>
        <div class="table-responsive">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>Date & Time</th>
                        <th>BP (mmHg)</th>
                        <th>Pulse (bpm)</th>
                        <th>Temp (°F)</th>
                        <th>Resp Rate (/min)</th>
                        <th>SpO2 (%)</th>
                        <th>Blood Sugar (mg/dL)</th>
                        <th>Weight / Height</th>
                        <th>Recorded By</th>
                        <th>Clinical Notes</th>
                    </tr>
                </thead>
                <tbody>
                    ${vitals.map(v => {
                        const bp = (v.blood_pressure_systolic && v.blood_pressure_diastolic) ? `${v.blood_pressure_systolic}/${v.blood_pressure_diastolic}` : '-';
                        const isAbn = v.is_abnormal || false;

                        return `
                            <tr style="${isAbn ? 'background:#fff1f2;' : ''}">
                                <td><strong>${formatDisplayDateTime(v.reading_date, v.reading_time)}</strong></td>
                                <td><strong>${bp}</strong></td>
                                <td>${v.pulse_rate ? `${v.pulse_rate} bpm` : '-'}</td>
                                <td>${v.temperature ? `${v.temperature} °F` : '-'}</td>
                                <td>${v.respiratory_rate ? `${v.respiratory_rate}/min` : '-'}</td>
                                <td><strong>${v.spo2 ? `${v.spo2}%` : '-'}</strong></td>
                                <td>${v.blood_sugar ? `${v.blood_sugar} mg/dL` : '-'}</td>
                                <td>${v.weight_kg ? `${v.weight_kg} kg` : '-'} ${v.height_cm ? `/ ${v.height_cm} cm` : ''}</td>
                                <td>${sanitizeHtml(v.recorded_by || '-')}</td>
                                <td>${v.clinical_notes ? sanitizeHtml(v.clinical_notes) : (isAbn ? `<span class="badge badge-danger">${sanitizeHtml(v.abnormal_flags || 'Abnormal')}</span>` : '-')}</td>
                            </tr>
                        `;
                    }).join('')}
                </tbody>
            </table>
        </div>
    `;
}

// 8. Investigation Reports
function renderHistoryInvestigations(investigations) {
    const pane = document.getElementById('histTabInvestigations');
    if (!pane) return;

    if (!investigations || investigations.length === 0) {
        pane.innerHTML = '<div class="empty-history-notice"><i class="fas fa-folder-open"></i>No previous records found</div>';
        return;
    }

    window.currentLoadedInvestigations = investigations;

    pane.innerHTML = `
        <div style="margin-bottom:10px; font-size:13px; font-weight:600; color:#475569;">
            Laboratory, Diagnostic & Radiology Investigations (${investigations.length})
        </div>
        <div class="table-responsive">
            <table class="data-table">
                <thead>
                    <tr>
                        <th>Date & Time</th>
                        <th>Investigation / Service Name</th>
                        <th>Modality / Category</th>
                        <th>Source</th>
                        <th>Status</th>
                        <th>Findings & Impression</th>
                        <th style="text-align:center;">Action</th>
                    </tr>
                </thead>
                <tbody>
                    ${investigations.map((inv, idx) => {
                        const dateStr = inv.report_date || inv.service_date;
                        const timeStr = inv.report_time || '';
                        const name = inv.study_name || inv.service_name || '-';
                        const mod = inv.modality || inv.service_type || 'Diagnostic';
                        const source = inv.service_source || 'Investigation';
                        const summary = inv.impression || inv.findings || '-';

                        return `
                            <tr>
                                <td><strong>${formatDisplayDateTime(dateStr, timeStr)}</strong></td>
                                <td><strong style="color:#0f172a;">${sanitizeHtml(name)}</strong></td>
                                <td><span class="badge badge-info">${sanitizeHtml(mod)}</span></td>
                                <td><span class="badge badge-secondary">${sanitizeHtml(source)}</span></td>
                                <td><span class="badge badge-success">${sanitizeHtml(inv.status || 'Completed')}</span></td>
                                <td style="max-width:260px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${sanitizeHtml(summary)}</td>
                                <td style="text-align:center;">
                                    <button type="button" class="btn-action btn-blue" style="padding:4px 8px; font-size:11px;" onclick="viewInvestigationDetail(${idx})">
                                        <i class="fas fa-eye"></i> View Report
                                    </button>
                                </td>
                            </tr>
                        `;
                    }).join('')}
                </tbody>
            </table>
        </div>
    `;
}

function viewInvestigationDetail(idx) {
    const inv = (window.currentLoadedInvestigations || [])[idx];
    if (!inv) return;

    const modalBody = document.getElementById('invModalBody');
    if (!modalBody) return;

    const name = inv.study_name || inv.service_name || 'Investigation Report';
    const dateStr = inv.report_date || inv.service_date;
    const timeStr = inv.report_time || '';

    modalBody.innerHTML = `
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; padding:12px; margin-bottom:12px;">
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:8px;">
                <div><span style="color:#64748b;">Investigation:</span> <strong>${sanitizeHtml(name)}</strong></div>
                <div><span style="color:#64748b;">Report / Service No:</span> <strong>${sanitizeHtml(inv.report_no || inv.id || '-')}</strong></div>
                <div><span style="color:#64748b;">Date & Time:</span> <strong>${formatDisplayDateTime(dateStr, timeStr)}</strong></div>
                <div><span style="color:#64748b;">Modality / Type:</span> <strong>${sanitizeHtml(inv.modality || inv.service_type || '-')}</strong></div>
                <div><span style="color:#64748b;">Referring Doctor:</span> <strong>${sanitizeHtml(inv.ref_by || '-')}</strong></div>
                <div><span style="color:#64748b;">Status:</span> <span class="badge badge-success">${sanitizeHtml(inv.status || 'Reported')}</span></div>
            </div>
        </div>

        ${inv.clinical_history ? `
            <div style="margin-bottom:12px;">
                <h5 style="margin:0 0 4px; color:#475569; font-size:12px; text-transform:uppercase;">Clinical History</h5>
                <div style="background:#fff; border:1px solid #e2e8f0; border-radius:4px; padding:8px 12px; color:#1e293b;">
                    ${sanitizeHtml(inv.clinical_history)}
                </div>
            </div>
        ` : ''}

        ${inv.findings ? `
            <div style="margin-bottom:12px;">
                <h5 style="margin:0 0 4px; color:#475569; font-size:12px; text-transform:uppercase;">Detailed Findings</h5>
                <div style="background:#fff; border:1px solid #e2e8f0; border-radius:4px; padding:10px 12px; color:#1e293b; white-space:pre-wrap;">
                    ${sanitizeHtml(inv.findings)}
                </div>
            </div>
        ` : ''}

        ${inv.impression ? `
            <div style="margin-bottom:12px;">
                <h5 style="margin:0 0 4px; color:#475569; font-size:12px; text-transform:uppercase;">Impression / Conclusion</h5>
                <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:4px; padding:10px 12px; color:#166534; font-weight:600;">
                    ${sanitizeHtml(inv.impression)}
                </div>
            </div>
        ` : ''}

        ${inv.advice ? `
            <div style="margin-bottom:8px;">
                <h5 style="margin:0 0 4px; color:#475569; font-size:12px; text-transform:uppercase;">Radiologist / Consultant Advice</h5>
                <div style="background:#fff; border:1px solid #e2e8f0; border-radius:4px; padding:8px 12px; color:#1e293b;">
                    ${sanitizeHtml(inv.advice)}
                </div>
            </div>
        ` : ''}
    `;

    openModal('investigationReportModal');
}

// 9. Discharge Summary
function renderHistoryDischarge(discharge) {
    const pane = document.getElementById('histTabDischarge');
    if (!pane) return;

    const summaries = discharge?.summaries || [];
    const advices = discharge?.advices || [];
    const discharges = discharge?.discharges || [];

    if (summaries.length === 0 && advices.length === 0 && discharges.length === 0) {
        pane.innerHTML = '<div class="empty-history-notice"><i class="fas fa-folder-open"></i>No previous records found</div>';
        return;
    }

    let html = '';

    if (summaries.length > 0) {
        html += `
            <div style="margin-bottom:16px;">
                <h4 style="margin:0 0 10px; font-size:14px; font-weight:700; color:#1e293b;"><i class="fas fa-file-medical" style="color:#0284c7;"></i> IPD Discharge Summaries (${summaries.length})</h4>
                ${summaries.map(s => `
                    <div class="hist-card-item" style="border-left:4px solid #0284c7; margin-bottom:14px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px; border-bottom:1px solid #f1f5f9; padding-bottom:8px;">
                            <div>
                                <span class="badge badge-info">IPD No: ${sanitizeHtml(s.ipd_number)}</span>
                                <strong style="margin-left:8px; color:#0f172a;">${sanitizeHtml(s.department_name || '-')}</strong>
                            </div>
                            <div style="font-size:12px; color:#475569;">
                                <strong>Admitted:</strong> ${formatDisplayDate(s.date_admission)} &bull; <strong>Discharged:</strong> ${formatDisplayDate(s.date_discharge)}
                            </div>
                        </div>

                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(240px, 1fr)); gap:10px; font-size:13px; margin-bottom:10px;">
                            <div><span style="color:#64748b;">Consultants:</span> <strong>${sanitizeHtml(s.consultants || s.doctor_name || '-')}</strong></div>
                            <div><span style="color:#64748b;">Resident Doctors:</span> <strong>${sanitizeHtml(s.resident_doctors || '-')}</strong></div>
                            <div style="grid-column:1 / -1;"><span style="color:#64748b;">Final Diagnosis:</span> <strong style="color:#0f172a;">${sanitizeHtml(s.diagnosis || '-')}</strong></div>
                        </div>

                        ${s.history_complaints ? `
                            <div style="margin-bottom:8px; font-size:13px;">
                                <span style="color:#64748b; font-weight:600; display:block;">History & Complaints:</span>
                                <div style="color:#1e293b; padding:4px 0;">${sanitizeHtml(s.history_complaints)}</div>
                            </div>
                        ` : ''}

                        ${s.treatment_given ? `
                            <div style="margin-bottom:8px; font-size:13px;">
                                <span style="color:#64748b; font-weight:600; display:block;">Treatment Given During Stay:</span>
                                <div style="color:#1e293b; padding:4px 0;">${sanitizeHtml(s.treatment_given)}</div>
                            </div>
                        ` : ''}

                        ${s.treatment_advised ? `
                            <div style="margin-bottom:8px; font-size:13px;">
                                <span style="color:#64748b; font-weight:600; display:block;">Treatment Advised on Discharge:</span>
                                <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:4px; padding:8px 12px; color:#166534; font-weight:600;">
                                    ${sanitizeHtml(s.treatment_advised)}
                                </div>
                            </div>
                        ` : ''}

                        ${s.follow_up_details ? `
                            <div style="font-size:12px; color:#0284c7; font-weight:600; margin-top:6px;">
                                <i class="fas fa-calendar-check"></i> Follow-up Instructions: ${sanitizeHtml(s.follow_up_details)}
                            </div>
                        ` : ''}
                    </div>
                `).join('')}
            </div>
        `;
    }

    if (advices.length > 0) {
        html += `
            <div style="margin-top:14px;">
                <h4 style="margin:0 0 8px; font-size:14px; font-weight:700; color:#1e293b;"><i class="fas fa-notes-medical" style="color:#16a34a;"></i> Discharge Advice Slips (${advices.length})</h4>
                <div class="table-responsive">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>Advice No</th>
                                <th>IPD Number</th>
                                <th>Issue Date & Time</th>
                                <th>Doctor</th>
                                <th>Department</th>
                                <th>Advice Notes</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${advices.map(ad => `
                                <tr>
                                    <td><strong>${sanitizeHtml(ad.advice_no || '-')}</strong></td>
                                    <td>${sanitizeHtml(ad.ipd_number || '-')}</td>
                                    <td>${formatDisplayDateTime(ad.issue_date, ad.issue_time)}</td>
                                    <td>${sanitizeHtml(ad.doctor_name || '-')}</td>
                                    <td>${sanitizeHtml(ad.department_name || '-')}</td>
                                    <td>${sanitizeHtml(ad.advice_notes || '-')}</td>
                                    <td><span class="badge badge-success">${sanitizeHtml(ad.advice_status || 'Issued')}</span></td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    if (discharges.length > 0 && summaries.length === 0) {
        html += `
            <div style="margin-top:14px;">
                <h4 style="margin:0 0 8px; font-size:14px; font-weight:700; color:#1e293b;"><i class="fas fa-door-open" style="color:#64748b;"></i> Discharge Record</h4>
                <div class="table-responsive">
                    <table class="data-table">
                        <thead>
                            <tr>
                                <th>Discharge No</th>
                                <th>IPD Number</th>
                                <th>Discharge Date</th>
                                <th>Status</th>
                                <th>Final Diagnosis</th>
                                <th>Remarks</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${discharges.map(d => `
                                <tr>
                                    <td><strong>${sanitizeHtml(d.discharge_no || '-')}</strong></td>
                                    <td>${sanitizeHtml(d.ipd_number || '-')}</td>
                                    <td>${formatDisplayDateTime(d.discharge_date, d.discharge_time)}</td>
                                    <td><span class="badge badge-info">${sanitizeHtml(d.discharge_status || 'Discharged')}</span></td>
                                    <td>${sanitizeHtml(d.final_diagnosis || '-')}</td>
                                    <td>${sanitizeHtml(d.remark || '-')}</td>
                                </tr>
                            `).join('')}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    pane.innerHTML = html;
}

// Backwards-compatible dummy for loadConsultations & initConsultationFilters
async function loadConsultations() {
    if (window.currentLoadedHistory?.patient?.uhid) {
        loadPatientMedicalHistory(window.currentLoadedHistory.patient.uhid);
    }
}
async function initConsultationFilters() {}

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
// 6. DOCTOR PRESCRIPTION WORKFLOW (LIVE AUTOCOMPLETE & PHARMACY STOCK)
// ============================================================================

// Autocomplete State for Doctor Prescriptions
let docMedAutocompleteEl = null;
let currentActiveDocMedInput = null;
let currentDocSuggestions = [];
let currentDocHighlightedIndex = -1;
let docMedSearchDebounceTimer = null;
let docMedSearchAbortController = null;
let latestDocSearchQuery = '';

function initDocMedAutocompleteDropdown() {
    if (docMedAutocompleteEl) return docMedAutocompleteEl;

    docMedAutocompleteEl = document.createElement('div');
    docMedAutocompleteEl.id = 'docMedAutocompleteDropdown';
    docMedAutocompleteEl.className = 'med-autocomplete-dropdown';
    document.body.appendChild(docMedAutocompleteEl);

    // Global listeners to close dropdown on outside click
    document.addEventListener('click', (e) => {
        if (!docMedAutocompleteEl.contains(e.target) && (!currentActiveDocMedInput || e.target !== currentActiveDocMedInput)) {
            closeDocMedDropdown();
        }
    });

    window.addEventListener('resize', () => {
        if (docMedAutocompleteEl.style.display === 'block') {
            repositionDocMedDropdown();
        }
    });

    // Global capture scroll listener so scrolling modal or table repositions accurately
    window.addEventListener('scroll', () => {
        if (docMedAutocompleteEl && docMedAutocompleteEl.style.display === 'block') {
            repositionDocMedDropdown();
        }
    }, true);

    return docMedAutocompleteEl;
}

function repositionDocMedDropdown() {
    if (!currentActiveDocMedInput || !docMedAutocompleteEl) return;
    const rect = currentActiveDocMedInput.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0 || rect.bottom < 0 || rect.top > window.innerHeight) {
        closeDocMedDropdown();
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

    docMedAutocompleteEl.style.top = `${top}px`;
    docMedAutocompleteEl.style.left = `${left}px`;
    docMedAutocompleteEl.style.width = `${dropdownWidth}px`;
    docMedAutocompleteEl.style.maxHeight = `${maxHeight}px`;
}

function closeDocMedDropdown() {
    if (docMedAutocompleteEl) {
        docMedAutocompleteEl.style.display = 'none';
        docMedAutocompleteEl.innerHTML = '';
    }
    currentDocSuggestions = [];
    currentDocHighlightedIndex = -1;
}

function handleDocMedFocus(e) {
    const input = e.target;
    currentActiveDocMedInput = input;
    const val = input.value.trim();
    if (val.length >= 1) {
        triggerDocMedSearch(val, input);
    }
}

function handleDocMedInput(e) {
    const input = e.target;
    currentActiveDocMedInput = input;
    const tr = input.closest('tr');

    // Reset linked master data if user modifies text
    input.dataset.medicineId = '';
    input.dataset.medicineCode = '';
    input.dataset.availableStock = '';
    input.dataset.stockUnit = '';
    input.dataset.genericName = '';
    input.dataset.strength = '';

    if (tr) {
        const idInput = tr.querySelector('.rx-med-id');
        const codeInput = tr.querySelector('.rx-med-code');
        const infoDiv = tr.querySelector('.rx-selected-info');
        const badgeContainer = tr.querySelector('.rx-stock-container');

        if (idInput) idInput.value = '';
        if (codeInput) codeInput.value = '';
        if (infoDiv) {
            infoDiv.innerHTML = '';
            infoDiv.style.display = 'none';
        }
        if (badgeContainer) {
            badgeContainer.innerHTML = `<span class="stock-badge-live stock-badge-unselected"><i class="fas fa-search"></i> Select Med</span>`;
        }
    }

    const val = input.value.trim();
    if (val.length < 1) {
        closeDocMedDropdown();
        return;
    }

    clearTimeout(docMedSearchDebounceTimer);
    docMedSearchDebounceTimer = setTimeout(() => {
        triggerDocMedSearch(val, input);
    }, 250);
}

async function triggerDocMedSearch(query, input) {
    initDocMedAutocompleteDropdown();
    currentActiveDocMedInput = input;
    latestDocSearchQuery = query;

    repositionDocMedDropdown();
    docMedAutocompleteEl.style.display = 'block';
    docMedAutocompleteEl.innerHTML = `
        <div class="med-suggest-loading">
            <i class="fas fa-spinner fa-spin"></i> Searching Pharmacy Medicine Master for "${sanitizeHtml(query)}"...
        </div>
    `;

    if (docMedSearchAbortController) {
        docMedSearchAbortController.abort();
    }
    docMedSearchAbortController = new AbortController();

    try {
        const res = await fetch(`/api/pharmacy/medicines/search?q=${encodeURIComponent(query)}&limit=25`, {
            signal: docMedSearchAbortController.signal
        });
        const data = await res.json();

        // Check if query is still current
        if (latestDocSearchQuery !== query) return;

        if (!data.success || !data.items || data.items.length === 0) {
            currentDocSuggestions = [];
            currentDocHighlightedIndex = -1;
            docMedAutocompleteEl.innerHTML = `
                <div class="med-suggest-empty">
                    <i class="fas fa-prescription-bottle-alt" style="font-size:20px; display:block; margin-bottom:6px; color:#94a3b8;"></i>
                    No matching medicines found in Pharmacy Master for "<strong>${sanitizeHtml(query)}</strong>"
                </div>
            `;
            return;
        }

        currentDocSuggestions = data.items;
        currentDocHighlightedIndex = 0;
        renderDocSuggestionsList(data.items);

    } catch (err) {
        if (err.name === 'AbortError') return;
        console.error("Doctor medicine search fetch error:", err);
        docMedAutocompleteEl.innerHTML = `
            <div class="med-suggest-error">
                <i class="fas fa-exclamation-triangle"></i> Failed to retrieve Pharmacy stock data
            </div>
        `;
    }
}

function renderDocSuggestionsList(items) {
    docMedAutocompleteEl.innerHTML = items.map((item, idx) => {
        const avail = parseInt(item.availableStock !== undefined ? item.availableStock : item.available_stock, 10) || 0;
        const isAvail = avail > 0;
        const statusBadgeClass = isAvail ? 'stock-badge-available' : 'stock-badge-out';
        const stockTagClass = isAvail ? 'in-stock' : 'out-stock';
        const statusText = item.status || (isAvail ? 'Available' : 'Out of Stock');

        const genName = item.genericName || item.generic_name || '';
        const brandName = item.brandName || item.brand_name || '';

        let namesDisplay = '';
        if (genName && brandName && genName.toLowerCase() !== brandName.toLowerCase()) {
            namesDisplay = `${sanitizeHtml(genName)} (${sanitizeHtml(brandName)})`;
        } else {
            namesDisplay = sanitizeHtml(genName || brandName || 'Pharmacy Item');
        }

        const medCode = item.medicineCode || item.medicine_code || '';
        const strength = item.strength || '';
        const dosageForm = item.dosageForm || item.dosage_form || '';
        const unit = item.stockUnit || item.stock_unit || 'Tablet';

        return `
            <div class="med-suggest-item ${idx === currentDocHighlightedIndex ? 'highlighted' : ''}" data-index="${idx}">
                <div class="med-suggest-header">
                    <span class="med-suggest-name">${sanitizeHtml(item.name)}</span>
                    <span class="stock-badge-live ${statusBadgeClass}">${statusText}</span>
                </div>
                <div class="med-suggest-meta">
                    ${medCode ? `<span style="font-weight:600; color:#0369a1;">${sanitizeHtml(medCode)}</span> &bull; ` : ''}
                    <span>${namesDisplay}</span>
                    ${strength ? ` &bull; <strong>${sanitizeHtml(strength)}</strong>` : ''}
                    ${dosageForm ? ` &bull; <span>${sanitizeHtml(dosageForm)}</span>` : ''}
                </div>
                <div class="med-suggest-footer">
                    <span class="med-stock-tag ${stockTagClass}">
                        <i class="fas fa-boxes"></i> Available Stock: <strong>${avail} ${sanitizeHtml(unit)}</strong>
                    </span>
                    <button type="button" class="med-select-btn" onclick="event.stopPropagation(); selectDocMedicineSuggestion(${idx});">
                        Select
                    </button>
                </div>
            </div>
        `;
    }).join('');

    const itemEls = docMedAutocompleteEl.querySelectorAll('.med-suggest-item');
    itemEls.forEach((el, idx) => {
        el.addEventListener('mouseenter', () => {
            currentDocHighlightedIndex = idx;
            updateDocHighlightedItemVisual();
        });
        el.addEventListener('click', () => {
            selectDocMedicineSuggestion(idx);
        });
    });

    scrollDocHighlightedIntoView();
}

function updateDocHighlightedItemVisual() {
    const itemEls = docMedAutocompleteEl.querySelectorAll('.med-suggest-item');
    itemEls.forEach((el, idx) => {
        if (idx === currentDocHighlightedIndex) {
            el.classList.add('highlighted');
        } else {
            el.classList.remove('highlighted');
        }
    });
}

function scrollDocHighlightedIntoView() {
    const itemEls = docMedAutocompleteEl.querySelectorAll('.med-suggest-item');
    if (itemEls[currentDocHighlightedIndex]) {
        itemEls[currentDocHighlightedIndex].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
}

function handleDocMedKeydown(e) {
    if (!docMedAutocompleteEl || docMedAutocompleteEl.style.display !== 'block' || currentDocSuggestions.length === 0) {
        if (e.key === 'Escape') {
            closeDocMedDropdown();
        } else if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            if (e.target && e.target.value && e.target.value.trim()) {
                const tr = e.target.closest('tr');
                const qtyInput = tr ? tr.querySelector('.rx-qty') : null;
                if (qtyInput) {
                    qtyInput.focus();
                    if (typeof qtyInput.select === 'function') qtyInput.select();
                }
            }
        }
        return;
    }

    if (e.key === 'ArrowDown') {
        e.preventDefault();
        currentDocHighlightedIndex = (currentDocHighlightedIndex + 1) % currentDocSuggestions.length;
        updateDocHighlightedItemVisual();
        scrollDocHighlightedIntoView();
    } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        currentDocHighlightedIndex = (currentDocHighlightedIndex - 1 + currentDocSuggestions.length) % currentDocSuggestions.length;
        updateDocHighlightedItemVisual();
        scrollDocHighlightedIntoView();
    } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (currentDocHighlightedIndex >= 0 && currentDocHighlightedIndex < currentDocSuggestions.length) {
            selectDocMedicineSuggestion(currentDocHighlightedIndex);
        }
    } else if (e.key === 'Escape') {
        e.preventDefault();
        closeDocMedDropdown();
    } else if (e.key === 'Tab') {
        if (currentDocHighlightedIndex >= 0 && currentDocHighlightedIndex < currentDocSuggestions.length) {
            selectDocMedicineSuggestion(currentDocHighlightedIndex);
        } else {
            closeDocMedDropdown();
        }
    }
}

function selectDocMedicineSuggestion(index) {
    const item = currentDocSuggestions[index];
    if (!item || !currentActiveDocMedInput) return;

    const tr = currentActiveDocMedInput.closest('tr');
    if (!tr) return;

    const medId = item.medicineId || item.medicine_id;
    const medCode = item.medicineCode || item.medicine_code || '';
    const genName = item.genericName || item.generic_name || '';
    const strength = item.strength || '';
    const dosageForm = item.dosageForm || item.dosage_form || 'Tablet';
    const availStock = parseInt(item.availableStock !== undefined ? item.availableStock : item.available_stock, 10) || 0;
    const stockUnit = item.stockUnit || item.stock_unit || 'Tablet';

    // Populate medicine name input and datasets
    currentActiveDocMedInput.value = item.name;
    currentActiveDocMedInput.dataset.medicineId = medId;
    currentActiveDocMedInput.dataset.medicineCode = medCode;
    currentActiveDocMedInput.dataset.genericName = genName;
    currentActiveDocMedInput.dataset.strength = strength;
    currentActiveDocMedInput.dataset.availableStock = availStock;
    currentActiveDocMedInput.dataset.stockUnit = stockUnit;

    // Populate hidden inputs
    const idInput = tr.querySelector('.rx-med-id');
    const codeInput = tr.querySelector('.rx-med-code');
    if (idInput) idInput.value = medId;
    if (codeInput) codeInput.value = medCode;

    // Auto-fill Dosage Form select
    const formSelect = tr.querySelector('.rx-form');
    if (formSelect && dosageForm) {
        let optExists = false;
        for (let i = 0; i < formSelect.options.length; i++) {
            if (formSelect.options[i].value.toLowerCase() === dosageForm.toLowerCase()) {
                formSelect.selectedIndex = i;
                optExists = true;
                break;
            }
        }
        if (!optExists) {
            const opt = new Option(dosageForm, dosageForm, true, true);
            formSelect.add(opt);
        }
    }

    // Auto-fill Dose field if strength available
    const doseInput = tr.querySelector('.rx-dose');
    if (doseInput) {
        if (strength) {
            doseInput.value = strength;
        } else if (!doseInput.value) {
            doseInput.value = '1 Tablet';
        }
    }

    // Remove duplicate medicine subtext under name
    const infoDiv = tr.querySelector('.rx-selected-info');
    if (infoDiv) {
        infoDiv.innerHTML = '';
        infoDiv.style.display = 'none';
    }

    // Update live stock badge
    updateRxRowStockBadge(tr, availStock, stockUnit);

    closeDocMedDropdown();

    // Auto-focus quantity input for rapid doctor data entry
    const qtyInput = tr.querySelector('.rx-qty');
    if (qtyInput) {
        qtyInput.focus();
        qtyInput.select();
    }
}

function updateRxRowStockBadge(tr, availableStock, unit = 'Tablet') {
    const badgeContainer = tr.querySelector('.rx-stock-container');
    const qtyInput = tr.querySelector('.rx-qty');
    if (!badgeContainer) return;

    const requestedQty = parseInt(qtyInput ? qtyInput.value : 1, 10) || 1;

    if (availableStock === null || availableStock === undefined || availableStock === '') {
        badgeContainer.innerHTML = `<span class="stock-badge-live stock-badge-unselected"><i class="fas fa-search"></i> Select Med</span>`;
        if (qtyInput) qtyInput.style.borderColor = '#cbd5e1';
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
            <span class="stock-badge-live stock-badge-low" title="Available Stock: ${avail} ${sanitizeHtml(unit)} | Prescribed: ${requestedQty} | Status: Insufficient Stock">
                <i class="fas fa-exclamation-triangle"></i> Avail: ${avail} (Exceeded)
            </span>
        `;
        if (qtyInput) qtyInput.style.borderColor = '#ea580c';
    } else {
        badgeContainer.innerHTML = `
            <span class="stock-badge-live stock-badge-available" title="Available Stock: ${avail} ${sanitizeHtml(unit)} | Status: In Stock">
                <i class="fas fa-check-circle"></i> Avail: ${avail} ${sanitizeHtml(unit)}
            </span>
        `;
        if (qtyInput) qtyInput.style.borderColor = '#cbd5e1';
    }
}

function handleRxQtyInput(e) {
    const qtyInput = e.target;
    const tr = qtyInput.closest('tr');
    if (!tr) return;

    const val = qtyInput.value;
    if (val && parseInt(val, 10) < 0) {
        qtyInput.value = '';
    }

    const nameInput = tr.querySelector('.rx-name');
    const availStock = nameInput && nameInput.dataset.availableStock !== '' && nameInput.dataset.availableStock !== undefined
        ? parseInt(nameInput.dataset.availableStock, 10)
        : null;
    const unit = nameInput ? nameInput.dataset.stockUnit || 'Tablet' : 'Tablet';

    updateRxRowStockBadge(tr, availStock, unit);
}

function handleRxQtyKeydown(e) {
    // Prevent typing exponent, negative sign, plus sign, or decimals
    if (e.key === '-' || e.key === '+' || e.key === 'e' || e.key === 'E' || e.key === '.') {
        e.preventDefault();
        return;
    }

    if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        const tr = e.target ? e.target.closest('tr') : null;
        const instInput = tr ? tr.querySelector('.rx-inst') : null;
        if (instInput) {
            instInput.focus();
            if (typeof instInput.select === 'function') instInput.select();
        }
    }
}

function resetPrescriptionModalForm(seedEmptyRow = true) {
    const diagEl = document.getElementById('rxDiagnosis');
    const advEl = document.getElementById('rxAdvice');
    const tbody = document.getElementById('rxItemsTableBody');
    if (diagEl) diagEl.value = '';
    if (advEl) advEl.value = '';
    if (tbody) tbody.innerHTML = '';
    if (typeof closeDocMedDropdown === 'function') {
        closeDocMedDropdown();
    }
    if (seedEmptyRow && tbody) {
        addRxItemRow('', 'Tablet', '', 'Oral', 'TDS', '5 Days', '', '', null, null, 'Tablet', '', '', '', true);
    }
}

function selectOpdForPrescription(opdNo, uhid, patientName) {
    currentSelectedOpd = { opdNo, uhid, patientName };
    currentSelectedIpd = null;

    document.getElementById('rxPatName').innerText = patientName;
    document.getElementById('rxPatUHID').innerText = uhid;
    document.getElementById('rxPatEncounter').innerText = `OPD: ${opdNo}`;

    openModal('prescriptionModal');
    resetPrescriptionModalForm(true);
    initRxKeyboardNavigation();
}

function selectIpdForPrescription(ipdNo, uhid, patientName) {
    currentSelectedIpd = { ipdNo, uhid, patientName };
    currentSelectedOpd = null;

    document.getElementById('rxPatName').innerText = patientName;
    document.getElementById('rxPatUHID').innerText = uhid;
    document.getElementById('rxPatEncounter').innerText = `IPD: ${ipdNo}`;

    openModal('prescriptionModal');
    resetPrescriptionModalForm(true);
    initRxKeyboardNavigation();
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
    const tbody = document.getElementById('rxItemsTableBody');
    if (tbody && tbody.children.length === 0) {
        resetPrescriptionModalForm(true);
    }
    initRxKeyboardNavigation();
}

// --- Doctor Prescription Keyboard Navigation ---
let isAddingRxRow = false;

function handleAddRxMedicineAction() {
    if (isAddingRxRow) return;
    isAddingRxRow = true;
    setTimeout(() => {
        isAddingRxRow = false;
    }, 80);

    // Adds exactly one clean empty medicine row at the bottom and focuses its Medicine Name field
    addRxItemRow('', 'Tablet', '', 'Oral', 'TDS', '5 Days', '', '', null, null, 'Tablet', '', '', '', true);
}

function handleAddRxMedicineBtnClick(e) {
    if (e) {
        e.preventDefault();
        e.stopPropagation();
    }
    handleAddRxMedicineAction();
}

function handleRxInstKeydown(e) {
    if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;

        // Pressing Enter inside Instructions adds a new medicine row and focuses its Medicine Name
        handleAddRxMedicineAction();
    }
}

function initRxKeyboardNavigation() {
    const modal = document.getElementById('prescriptionModal');
    if (modal && !modal._rxModalNavAttached) {
        modal._rxModalNavAttached = true;

        modal.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                // 1. Enter inside Instructions input -> add new row and focus its Medicine Name
                if (e.target && e.target.classList && e.target.classList.contains('rx-inst')) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.repeat) return;

                    handleAddRxMedicineAction();
                    return;
                }

                // 2. Enter when Add Medicine button is focused -> add exactly one row and focus Medicine Name
                if (e.target && (e.target.id === 'btnAddRxMedicine' || (e.target.closest && e.target.closest('#btnAddRxMedicine')))) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.repeat) return;

                    handleAddRxMedicineAction();
                    return;
                }
            }
        });
    }

    const addBtn = document.getElementById('btnAddRxMedicine') || document.querySelector('#prescriptionModal button[onclick*="addRxItemRow"], #prescriptionModal button[onclick*="handleAddRxMedicineBtnClick"]');
    if (addBtn && !addBtn._rxKeyNavAttached) {
        addBtn._rxKeyNavAttached = true;
        addBtn.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                if (e.repeat) return;
                handleAddRxMedicineAction();
            }
        });
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initRxKeyboardNavigation);
} else {
    initRxKeyboardNavigation();
}

function addRxItemRow(name = '', form = 'Tablet', dose = '', route = 'Oral', freq = 'TDS', dur = '5 Days', qty = '', inst = '', medId = null, availableStock = null, unit = 'Tablet', code = '', generic = '', strength = '', shouldFocusName = false) {
    const tbody = document.getElementById('rxItemsTableBody');
    const row = document.createElement('tr');
    row.className = 'rx-item-row';

    const availDisplay = availableStock !== null
        ? (availableStock > 0 ? `<i class="fas fa-check-circle"></i> Avail: ${availableStock} ${unit}` : `<i class="fas fa-times-circle"></i> Out of Stock (0)`)
        : `<i class="fas fa-search"></i> Select Med`;
    const badgeClass = availableStock !== null
        ? (availableStock > 0 ? (qty > availableStock ? 'stock-badge-low' : 'stock-badge-available') : 'stock-badge-out')
        : 'stock-badge-unselected';

    const doseVal = dose || strength || '';
    const qtyVal = (qty !== null && qty !== undefined && qty !== '') ? qty : '';
    const instVal = inst || '';

    row.innerHTML = `
        <td style="position: relative; min-width: 200px;">
            <input type="text" class="rx-name" value="${sanitizeHtml(name)}" data-medicine-id="${medId || ''}" data-medicine-code="${code || ''}" data-generic-name="${sanitizeHtml(generic || '')}" data-strength="${sanitizeHtml(strength || '')}" data-available-stock="${availableStock !== null ? availableStock : ''}" data-stock-unit="${sanitizeHtml(unit || 'Tablet')}" placeholder="Type 1–2 letters to search..." autocomplete="off" style="width:100%; padding:5px 8px; font-weight:600; font-size:13px;" required>
            <input type="hidden" class="rx-med-id" value="${medId || ''}">
            <input type="hidden" class="rx-med-code" value="${code || ''}">
        </td>
        <td>
            <select class="rx-form" style="width:100%; min-width:90px; padding:5px 6px; font-size:12.5px;">
                <option value="Tablet" ${form === 'Tablet' ? 'selected' : ''}>Tablet</option>
                <option value="Capsule" ${form === 'Capsule' ? 'selected' : ''}>Capsule</option>
                <option value="Injection" ${form === 'Injection' ? 'selected' : ''}>Injection</option>
                <option value="Ampoule" ${form === 'Ampoule' ? 'selected' : ''}>Ampoule</option>
                <option value="Vial" ${form === 'Vial' ? 'selected' : ''}>Vial</option>
                <option value="Bottle" ${form === 'Bottle' ? 'selected' : ''}>Bottle</option>
                <option value="Syrup" ${form === 'Syrup' ? 'selected' : ''}>Syrup</option>
                <option value="IV Fluid" ${form === 'IV Fluid' ? 'selected' : ''}>IV Fluid</option>
                <option value="Ointment" ${form === 'Ointment' ? 'selected' : ''}>Ointment</option>
                <option value="Inhalation" ${form === 'Inhalation' ? 'selected' : ''}>Inhalation</option>
                <option value="Drops" ${form === 'Drops' ? 'selected' : ''}>Drops</option>
                <option value="Suspension" ${form === 'Suspension' ? 'selected' : ''}>Suspension</option>
            </select>
        </td>
        <td><input type="text" class="rx-dose" value="${sanitizeHtml(doseVal)}" style="width:100%; min-width:75px; padding:5px 6px; font-size:12.5px;" placeholder="e.g. 500mg"></td>
        <td>
            <select class="rx-route" style="width:100%; min-width:75px; padding:5px 6px; font-size:12.5px;">
                <option value="Oral" ${route === 'Oral' ? 'selected' : ''}>Oral</option>
                <option value="IV" ${route === 'IV' ? 'selected' : ''}>IV</option>
                <option value="IM" ${route === 'IM' ? 'selected' : ''}>IM</option>
                <option value="SC" ${route === 'SC' ? 'selected' : ''}>SC</option>
                <option value="Topical" ${route === 'Topical' ? 'selected' : ''}>Topical</option>
                <option value="Inhalation" ${route === 'Inhalation' ? 'selected' : ''}>Inhalation</option>
                <option value="Sublingual" ${route === 'Sublingual' ? 'selected' : ''}>Sublingual</option>
                <option value="Rectal" ${route === 'Rectal' ? 'selected' : ''}>Rectal</option>
                <option value="Nasal" ${route === 'Nasal' ? 'selected' : ''}>Nasal</option>
                <option value="Ophthalmic" ${route === 'Ophthalmic' ? 'selected' : ''}>Ophthalmic</option>
            </select>
        </td>
        <td>
            <select class="rx-freq" style="width:100%; min-width:75px; padding:5px 6px; font-size:12.5px;">
                <option value="OD (Once Daily)" ${freq === 'OD' || freq === 'OD (Once Daily)' ? 'selected' : ''}>OD</option>
                <option value="BD (Twice Daily)" ${freq === 'BD' || freq === 'BD (Twice Daily)' ? 'selected' : ''}>BD</option>
                <option value="TDS (Three Times Daily)" ${freq === 'TDS' || freq === 'TDS (Three Times Daily)' ? 'selected' : ''}>TDS</option>
                <option value="QID (Four Times Daily)" ${freq === 'QID' || freq === 'QID (Four Times Daily)' ? 'selected' : ''}>QID</option>
                <option value="SOS (As needed)" ${freq === 'SOS' || freq === 'SOS (As needed)' ? 'selected' : ''}>SOS</option>
                <option value="STAT (Immediately)" ${freq === 'STAT' || freq === 'STAT (Immediately)' ? 'selected' : ''}>STAT</option>
                <option value="HS (At Bedtime)" ${freq === 'HS' || freq === 'HS (At Bedtime)' ? 'selected' : ''}>HS</option>
                <option value="Q4H (Every 4 Hours)" ${freq === 'Q4H' ? 'selected' : ''}>Q4H</option>
                <option value="Q6H (Every 6 Hours)" ${freq === 'Q6H' ? 'selected' : ''}>Q6H</option>
            </select>
        </td>
        <td><input type="text" class="rx-dur" value="${sanitizeHtml(dur)}" style="width:100%; min-width:65px; padding:5px 6px; font-size:12.5px;" placeholder="5 Days"></td>
        <td style="min-width:130px; text-align:center;">
            <div class="rx-stock-container">
                <span class="stock-badge-live ${badgeClass}">${availDisplay}</span>
            </div>
        </td>
        <td style="min-width:65px;">
            <input type="number" class="rx-qty" value="${sanitizeHtml(String(qtyVal))}" min="1" step="1" placeholder="Qty" style="width:100%; padding:5px 6px; font-size:12.5px; text-align:center;" required autocomplete="off">
        </td>
        <td><input type="text" class="rx-inst" value="${sanitizeHtml(instVal)}" style="width:100%; min-width:110px; padding:5px 6px; font-size:12.5px;" placeholder="Instructions"></td>
        <td style="text-align:center;"><button type="button" class="btn-action btn-danger" style="padding:4px 8px; font-size:12px;" onclick="removeRxRow(this)" title="Remove item"><i class="fas fa-trash"></i></button></td>
    `;

    tbody.appendChild(row);

    // Event Listeners for Live Autocomplete, Keyboard Navigation, and Stock
    const nameInput = row.querySelector('.rx-name');
    nameInput.addEventListener('input', handleDocMedInput);
    nameInput.addEventListener('focus', handleDocMedFocus);
    nameInput.addEventListener('keydown', handleDocMedKeydown);

    const qtyInput = row.querySelector('.rx-qty');
    qtyInput.addEventListener('input', handleRxQtyInput);
    qtyInput.addEventListener('change', handleRxQtyInput);
    qtyInput.addEventListener('keydown', handleRxQtyKeydown);

    const instInput = row.querySelector('.rx-inst');
    if (instInput) {
        instInput.addEventListener('keydown', handleRxInstKeydown);
    }

    initDocMedAutocompleteDropdown();
    initRxKeyboardNavigation();

    // If pre-filled name with no medId, do background lookup to link stock
    if (name && !medId) {
        lookupAndLinkRxMedicine(row, name);
    }

    // Automatically focus Medicine Name on new rows
    if (shouldFocusName || (!name && !medId)) {
        const focusNewRow = () => {
            if (row.isConnected) {
                const tableContainer = document.getElementById('rxTableContainer');
                if (tableContainer) {
                    tableContainer.scrollTop = tableContainer.scrollHeight;
                }
                const targetNameInput = row.querySelector('.rx-name');
                if (targetNameInput) {
                    targetNameInput.focus();
                    targetNameInput.select();
                    try {
                        targetNameInput.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    } catch (_) {}
                }
            }
        };
        requestAnimationFrame(focusNewRow);
        setTimeout(focusNewRow, 25);
    }
}

function removeRxRow(btn) {
    const tr = btn.closest('tr');
    if (tr) tr.remove();
    closeDocMedDropdown();
}

async function lookupAndLinkRxMedicine(row, medicineName) {
    try {
        const firstWord = medicineName.split(' ')[0];
        const res = await fetch(`/api/pharmacy/medicines/search?q=${encodeURIComponent(firstWord)}&limit=10`);
        const data = await res.json();
        if (data.success && data.items && data.items.length > 0) {
            const match = data.items.find(m => m.name.toLowerCase() === medicineName.toLowerCase()) || data.items[0];
            if (match && row && row.isConnected) {
                const nameInput = row.querySelector('.rx-name');
                const idInput = row.querySelector('.rx-med-id');
                const codeInput = row.querySelector('.rx-med-code');
                const infoDiv = row.querySelector('.rx-selected-info');

                const medId = match.medicineId || match.medicine_id;
                const medCode = match.medicineCode || match.medicine_code || '';
                const genName = match.genericName || match.generic_name || '';
                const strength = match.strength || '';
                const availStock = parseInt(match.availableStock !== undefined ? match.availableStock : match.available_stock, 10) || 0;
                const stockUnit = match.stockUnit || match.stock_unit || 'Tablet';

                if (nameInput) {
                    nameInput.dataset.medicineId = medId;
                    nameInput.dataset.medicineCode = medCode;
                    nameInput.dataset.genericName = genName;
                    nameInput.dataset.strength = strength;
                    nameInput.dataset.availableStock = availStock;
                    nameInput.dataset.stockUnit = stockUnit;
                }
                if (idInput) idInput.value = medId;
                if (codeInput) codeInput.value = medCode;

                if (infoDiv) {
                    infoDiv.innerHTML = '';
                    infoDiv.style.display = 'none';
                }

                updateRxRowStockBadge(row, availStock, stockUnit);
            }
        }
    } catch (err) {
        console.warn("Background medicine link lookup failed:", err);
    }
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

    let hasInvalidQty = false;
    let qtyErrorMessage = '';
    let insufficientStockWarnings = [];
    const items = [];

    for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const nameInput = r.querySelector('.rx-name');
        const name = nameInput ? nameInput.value.trim() : '';
        if (!name) continue;

        const qtyInput = r.querySelector('.rx-qty');
        const rawQty = qtyInput ? qtyInput.value.trim() : '';

        // Strictly validate for positive whole numbers: non-blank, whole integer > 0
        const qtyNum = Number(rawQty);
        if (!rawQty || isNaN(qtyNum) || !Number.isInteger(qtyNum) || qtyNum <= 0) {
            hasInvalidQty = true;
            qtyErrorMessage = `Please enter a valid positive whole number for quantity of "${name}"`;
            if (qtyInput) {
                qtyInput.focus();
                qtyInput.style.borderColor = '#dc2626';
            }
            break;
        }

        const medIdVal = r.querySelector('.rx-med-id') ? r.querySelector('.rx-med-id').value : '';
        const medCodeVal = r.querySelector('.rx-med-code') ? r.querySelector('.rx-med-code').value : '';
        const doseVal = r.querySelector('.rx-dose') ? r.querySelector('.rx-dose').value.trim() : '';
        const formVal = r.querySelector('.rx-form') ? r.querySelector('.rx-form').value : 'Tablet';
        const routeVal = r.querySelector('.rx-route') ? r.querySelector('.rx-route').value : 'Oral';
        const freqVal = r.querySelector('.rx-freq') ? r.querySelector('.rx-freq').value : 'TDS';
        const durVal = r.querySelector('.rx-dur') ? r.querySelector('.rx-dur').value.trim() : '5 Days';
        const instVal = r.querySelector('.rx-inst') ? r.querySelector('.rx-inst').value.trim() : '';

        // Check stock availability warning
        const availStock = nameInput && nameInput.dataset.availableStock !== '' && nameInput.dataset.availableStock !== undefined
            ? parseInt(nameInput.dataset.availableStock, 10)
            : null;
        if (availStock !== null) {
            if (availStock === 0) {
                insufficientStockWarnings.push(`"${name}" is currently Out of Stock (0)`);
            } else if (qtyNum > availStock) {
                insufficientStockWarnings.push(`"${name}" prescribed (${qtyNum}) exceeds available stock (${availStock})`);
            }
        }

        items.push({
            medicine_id: medIdVal ? parseInt(medIdVal, 10) : (nameInput.dataset.medicineId ? parseInt(nameInput.dataset.medicineId, 10) : null),
            medicine_code: medCodeVal || nameInput.dataset.medicineCode || '',
            medicine_name: name,
            generic_name: nameInput.dataset.genericName || '',
            strength: nameInput.dataset.strength || doseVal || '',
            dosage_form: formVal,
            dose: doseVal || '1 Tablet',
            route: routeVal,
            frequency: freqVal,
            duration: durVal,
            quantity: qtyNum,
            special_instructions: instVal
        });
    }

    if (hasInvalidQty) {
        showToast(qtyErrorMessage, 'error');
        return;
    }

    if (items.length === 0) {
        showToast('Please specify medicine names', 'error');
        return;
    }

    // Display stock notice if any medicine exceeds stock or is 0
    if (insufficientStockWarnings.length > 0 && status === 'Submitted') {
        showToast(`Stock Notice: ${insufficientStockWarnings.join('; ')}. Prescribing for pharmacy dispensing/procurement.`, 'info');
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

let rxSearchDebounceTimer = null;
let rxFiltersInitialized = false;

async function initPrescriptionFilters() {
    if (rxFiltersInitialized) return;
    try {
        let departments = [];
        try {
            const dRes = await fetch('/api/doctor/departments');
            const dData = await dRes.json();
            if (dData.success && Array.isArray(dData.departments || dData.data)) {
                departments = dData.departments || dData.data;
            }
        } catch (err) {
            console.warn("Falling back to /api/departments:", err);
            const fallbackRes = await fetch('/api/departments');
            const fallbackData = await fallbackRes.json();
            if (fallbackData.success && Array.isArray(fallbackData.data)) {
                departments = fallbackData.data;
            }
        }

        const deptSelect = document.getElementById('rxDeptFilter');
        if (deptSelect) {
            deptSelect.innerHTML = '<option value="">All Departments</option>' +
                departments.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
            deptSelect.value = '';
        }

        await loadPrescriptionWardsForDept('');

        initModuleDateFilter('rxDatePreset', 'rxFromDate', 'rxToDate');

        rxFiltersInitialized = true;
    } catch (e) {
        console.error("Init Prescription Filters Error:", e);
    }
}

async function loadPrescriptionWardsForDept(departmentId, preserveWard = '') {
    const wardSelect = document.getElementById('rxWardFilter');
    if (!wardSelect) return;

    try {
        const url = departmentId
            ? `/api/doctor/wards?department_id=${encodeURIComponent(departmentId)}`
            : '/api/doctor/wards';
        const res = await fetch(url);
        const data = await res.json();
        const wards = (data.success && Array.isArray(data.wards || data.data))
            ? (data.wards || data.data)
            : [];

        wardSelect.innerHTML = '<option value="">All Wards</option>' +
            wards.map(w => `<option value="${w}">${w}</option>`).join('');

        if (preserveWard && wards.includes(preserveWard)) {
            wardSelect.value = preserveWard;
        } else {
            wardSelect.value = '';
        }
    } catch (e) {
        console.error("Load Prescription Wards Error:", e);
        wardSelect.innerHTML = '<option value="">All Wards</option>';
        wardSelect.value = '';
    }
}

async function onRxDeptChange() {
    const deptSelect = document.getElementById('rxDeptFilter');
    const wardSelect = document.getElementById('rxWardFilter');
    const selectedDept = deptSelect ? deptSelect.value : '';
    const prevWard = wardSelect ? wardSelect.value : '';

    await loadPrescriptionWardsForDept(selectedDept, prevWard);
    await loadPrescriptions();
}

function onRxWardChange() {
    loadPrescriptions();
}

function onRxSearchInput() {
    if (rxSearchDebounceTimer) clearTimeout(rxSearchDebounceTimer);
    rxSearchDebounceTimer = setTimeout(() => {
        loadPrescriptions();
    }, 250);
}

function onRxDatePresetChange() {
    const preset = document.getElementById('rxDatePreset')?.value || 'Today';
    const bounds = calculateDatePresetBounds(preset);
    const fromEl = document.getElementById('rxFromDate');
    const toEl = document.getElementById('rxToDate');
    if (preset !== 'Custom Date Range') {
        if (fromEl) fromEl.value = bounds.from;
        if (toEl) toEl.value = bounds.to;
    }
    loadPrescriptions();
}

function onRxCustomDateChange() {
    const presetEl = document.getElementById('rxDatePreset');
    if (presetEl) presetEl.value = 'Custom Date Range';
    loadPrescriptions();
}

async function resetPrescriptionFilters() {
    const searchInput = document.getElementById('rxSearchInput');
    const deptSelect = document.getElementById('rxDeptFilter');
    const wardSelect = document.getElementById('rxWardFilter');
    const statusSelect = document.getElementById('rxStatusFilter');

    if (searchInput) searchInput.value = '';
    if (deptSelect) deptSelect.value = '';
    if (wardSelect) wardSelect.value = '';
    if (statusSelect) statusSelect.value = '';
    resetModuleDateFilter('rxDatePreset', 'rxFromDate', 'rxToDate');

    await loadPrescriptionWardsForDept('', '');
    await loadPrescriptions();
}

async function loadPrescriptions() {
    const tbody = document.getElementById('prescriptionsTableBody');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;">Loading prescriptions...</td></tr>';

    const search = document.getElementById('rxSearchInput')?.value?.trim() || '';
    const dept = document.getElementById('rxDeptFilter')?.value || '';
    const ward = document.getElementById('rxWardFilter')?.value || '';
    const status = document.getElementById('rxStatusFilter')?.value || '';
    const preset = document.getElementById('rxDatePreset')?.value || 'Today';
    const fromDate = document.getElementById('rxFromDate')?.value || '';
    const toDate = document.getElementById('rxToDate')?.value || '';
    const countBadge = document.getElementById('rxRecordCount');

    if (fromDate && toDate && fromDate > toDate) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#dc2626; padding:20px;"><i class="fas fa-exclamation-triangle" style="margin-right:6px;"></i> Invalid Date Range: From Date cannot be later than To Date</td></tr>';
        if (countBadge) countBadge.innerText = 'Showing 0 prescriptions';
        return;
    }

    try {
        let url = `/api/doctor/prescriptions?limit=100`;
        if (search) url += `&search=${encodeURIComponent(search)}`;
        if (dept) url += `&department_id=${encodeURIComponent(dept)}`;
        if (ward) url += `&ward=${encodeURIComponent(ward)}`;
        if (status) url += `&status=${encodeURIComponent(status)}`;
        if (preset) url += `&date_preset=${encodeURIComponent(preset)}`;
        if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
        if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;

        const res = await fetch(url);
        const data = await res.json();

        if (data.success && data.prescriptions && data.prescriptions.length > 0) {
            if (countBadge) {
                const count = data.prescriptions.length;
                countBadge.innerText = `Showing ${count} prescription${count === 1 ? '' : 's'}`;
            }
            tbody.innerHTML = data.prescriptions.map(p => `
                <tr>
                    <td><strong>${p.prescription_number}</strong></td>
                    <td>${formatDisplayDate(p.prescription_date)}</td>
                    <td><strong>${p.patient_name}</strong></td>
                    <td>${p.uhid}</td>
                    <td><span class="badge badge-info">${p.encounter_type}</span></td>
                    <td>${p.doctor_name || '--'}</td>
                    <td>${p.diagnosis || '--'}</td>
                    <td><span class="badge badge-success">${p.item_count || 1} Meds</span></td>
                    <td><span class="badge ${p.status === 'Submitted' ? 'badge-success' : (p.status === 'Cancelled' ? 'badge-danger' : 'badge-warning')}">${p.status}</span></td>
                    <td>
                        <button class="btn-action btn-secondary" style="padding:2px 7px; font-size:11px;" onclick="viewPrescriptionDetail(${p.id})"><i class="fas fa-eye"></i> View</button>
                    </td>
                </tr>
            `).join('');
        } else {
            if (countBadge) countBadge.innerText = 'Showing 0 prescriptions';
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#64748b; padding:20px;">No prescriptions found</td></tr>';
        }
    } catch (e) {
        console.error("Load Prescriptions Error:", e);
        if (countBadge) countBadge.innerText = 'Showing 0 prescriptions';
        tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; color:#dc2626; padding:20px;">Failed to load prescriptions: ${e.message}</td></tr>`;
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
let nurseReqSearchDebounceTimer = null;
function onNurseReqSearchInput() {
    if (nurseReqSearchDebounceTimer) clearTimeout(nurseReqSearchDebounceTimer);
    nurseReqSearchDebounceTimer = setTimeout(() => {
        loadDoctorNursingRequests();
    }, 250);
}

function onNurseReqDatePresetChange() {
    const preset = document.getElementById('nurseReqDatePreset')?.value || 'Today';
    const bounds = calculateDatePresetBounds(preset);
    const fromEl = document.getElementById('nurseReqFromDate');
    const toEl = document.getElementById('nurseReqToDate');
    if (preset !== 'Custom Date Range') {
        if (fromEl) fromEl.value = bounds.from;
        if (toEl) toEl.value = bounds.to;
    }
    loadDoctorNursingRequests();
}

function onNurseReqCustomDateChange() {
    const presetEl = document.getElementById('nurseReqDatePreset');
    if (presetEl) presetEl.value = 'Custom Date Range';
    loadDoctorNursingRequests();
}

function resetNurseReqFilters() {
    const searchInput = document.getElementById('nurseReqSearchInput');
    const statusSelect = document.getElementById('nurseReqStatusFilter');

    if (searchInput) searchInput.value = '';
    if (statusSelect) statusSelect.value = 'Submitted';
    resetModuleDateFilter('nurseReqDatePreset', 'nurseReqFromDate', 'nurseReqToDate');

    loadDoctorNursingRequests();
}

async function loadDoctorNursingRequests() {
    initModuleDateFilter('nurseReqDatePreset', 'nurseReqFromDate', 'nurseReqToDate');

    const tbody = document.getElementById('nurseRequestsTableBody');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;">Loading nursing requests...</td></tr>';

    const search = document.getElementById('nurseReqSearchInput')?.value?.trim() || '';
    const status = document.getElementById('nurseReqStatusFilter')?.value || '';
    const preset = document.getElementById('nurseReqDatePreset')?.value || 'Today';
    let fromDate = document.getElementById('nurseReqFromDate')?.value || '';
    let toDate = document.getElementById('nurseReqToDate')?.value || '';
    const countBadge = document.getElementById('nurseReqRecordCount');

    if ((!fromDate || !toDate) && preset === 'Today') {
        const td = getHospitalLocalDate(new Date());
        if (!fromDate) fromDate = td;
        if (!toDate) toDate = td;
    }

    if (fromDate && toDate && fromDate > toDate) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#dc2626; padding:20px;"><i class="fas fa-exclamation-triangle" style="margin-right:6px;"></i> Invalid Date Range: From Date cannot be later than To Date</td></tr>';
        if (countBadge) countBadge.innerText = 'Showing 0 requests';
        return;
    }

    try {
        let url = `/api/doctor/nursing-requests?limit=100`;
        if (search) url += `&search=${encodeURIComponent(search)}`;
        if (status) url += `&status=${encodeURIComponent(status)}`;
        if (preset) url += `&date_preset=${encodeURIComponent(preset)}`;
        if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
        if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;

        const res = await fetch(url);
        const data = await res.json();

        if (data.success && data.requests && data.requests.length > 0) {
            if (countBadge) {
                const count = data.requests.length;
                countBadge.innerText = `Showing ${count} request${count === 1 ? '' : 's'}`;
            }
            tbody.innerHTML = data.requests.map(r => `
                <tr>
                    <td><strong>${r.request_number}</strong></td>
                    <td>${formatDisplayDate(r.request_date)}</td>
                    <td><strong>${r.patient_name}</strong></td>
                    <td>${r.ipd_number}</td>
                    <td>${r.ward || ''} - ${r.bed_number || ''}</td>
                    <td>${r.requested_by || '--'}</td>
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
            if (countBadge) countBadge.innerText = 'Showing 0 requests';
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#64748b; padding:20px;">No nursing medicine requests awaiting review</td></tr>';
        }
    } catch (e) {
        console.error("Load Nurse Requests Error:", e);
        if (countBadge) countBadge.innerText = 'Showing 0 requests';
        tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; color:#dc2626; padding:20px;">Failed to load nursing requests: ${e.message}</td></tr>`;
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
let followUpSearchDebounceTimer = null;
let followUpFiltersInitialized = false;

async function initFollowUpFilters() {
    if (followUpFiltersInitialized) return;
    try {
        let departments = [];
        try {
            const dRes = await fetch('/api/doctor/departments');
            const dData = await dRes.json();
            if (dData.success && Array.isArray(dData.departments || dData.data)) {
                departments = dData.departments || dData.data;
            }
        } catch (err) {
            console.warn("Falling back to /api/departments:", err);
            const fallbackRes = await fetch('/api/departments');
            const fallbackData = await fallbackRes.json();
            if (fallbackData.success && Array.isArray(fallbackData.data)) {
                departments = fallbackData.data;
            }
        }

        const deptSelect = document.getElementById('followUpDeptFilter');
        if (deptSelect) {
            deptSelect.innerHTML = '<option value="">All Departments</option>' +
                departments.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
            deptSelect.value = '';
        }

        await loadFollowUpUnitsForDept('');

        initModuleDateFilter('followUpDatePreset', 'followUpFromDate', 'followUpToDate');

        followUpFiltersInitialized = true;
    } catch (e) {
        console.error("Init Follow-up Filters Error:", e);
    }
}

async function loadFollowUpUnitsForDept(departmentId, preserveUnit = '') {
    const unitSelect = document.getElementById('followUpUnitFilter');
    if (!unitSelect) return;

    try {
        const url = departmentId
            ? `/api/doctor/units?department_id=${encodeURIComponent(departmentId)}`
            : '/api/doctor/units';
        const res = await fetch(url);
        const data = await res.json();
        const units = (data.success && Array.isArray(data.units || data.data))
            ? (data.units || data.data)
            : [];

        unitSelect.innerHTML = '<option value="">All Units</option>' +
            units.map(u => `<option value="${u}">${u}</option>`).join('');

        if (preserveUnit && units.includes(preserveUnit)) {
            unitSelect.value = preserveUnit;
        } else {
            unitSelect.value = '';
        }
    } catch (e) {
        console.error("Load Follow-up Units Error:", e);
        unitSelect.innerHTML = '<option value="">All Units</option>';
        unitSelect.value = '';
    }
}

async function onFollowUpDeptChange() {
    const deptSelect = document.getElementById('followUpDeptFilter');
    const unitSelect = document.getElementById('followUpUnitFilter');
    const selectedDept = deptSelect ? deptSelect.value : '';
    const prevUnit = unitSelect ? unitSelect.value : '';

    await loadFollowUpUnitsForDept(selectedDept, prevUnit);
    await loadFollowUps();
}

function onFollowUpUnitChange() {
    loadFollowUps();
}

function onFollowUpSearchInput() {
    if (followUpSearchDebounceTimer) clearTimeout(followUpSearchDebounceTimer);
    followUpSearchDebounceTimer = setTimeout(() => {
        loadFollowUps();
    }, 250);
}

function onFollowUpDatePresetChange() {
    const preset = document.getElementById('followUpDatePreset')?.value || 'Today';
    const bounds = calculateDatePresetBounds(preset, true);
    const fromEl = document.getElementById('followUpFromDate');
    const toEl = document.getElementById('followUpToDate');
    if (preset !== 'Custom Date Range') {
        if (fromEl) fromEl.value = bounds.from;
        if (toEl) toEl.value = bounds.to;
    }
    loadFollowUps();
}

function onFollowUpCustomDateChange() {
    const presetEl = document.getElementById('followUpDatePreset');
    if (presetEl) presetEl.value = 'Custom Date Range';
    loadFollowUps();
}

async function resetFollowUpFilters() {
    const searchInput = document.getElementById('followUpSearchInput');
    const deptSelect = document.getElementById('followUpDeptFilter');
    const unitSelect = document.getElementById('followUpUnitFilter');
    const statusSelect = document.getElementById('followUpStatusFilter');

    if (searchInput) searchInput.value = '';
    if (deptSelect) deptSelect.value = '';
    if (unitSelect) unitSelect.value = '';
    resetModuleDateFilter('followUpDatePreset', 'followUpFromDate', 'followUpToDate');
    if (statusSelect) statusSelect.value = '';

    await loadFollowUpUnitsForDept('', '');
    await loadFollowUps();
}

async function loadFollowUps() {
    const tbody = document.getElementById('followUpsTableBody');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;">Loading follow-ups...</td></tr>';

    const search = document.getElementById('followUpSearchInput')?.value?.trim() || '';
    const dept = document.getElementById('followUpDeptFilter')?.value || '';
    const unit = document.getElementById('followUpUnitFilter')?.value || '';
    const status = document.getElementById('followUpStatusFilter')?.value || '';
    const preset = document.getElementById('followUpDatePreset')?.value || 'Today';
    let fromDate = document.getElementById('followUpFromDate')?.value || '';
    let toDate = document.getElementById('followUpToDate')?.value || '';
    const countBadge = document.getElementById('followUpRecordCount');

    if ((!fromDate || !toDate) && preset === 'Today') {
        const td = getHospitalLocalDate(new Date());
        if (!fromDate) fromDate = td;
        if (!toDate) toDate = td;
    }

    if (fromDate && toDate && fromDate > toDate) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#dc2626; padding:20px;"><i class="fas fa-exclamation-triangle" style="margin-right:6px;"></i> Invalid Date Range: From Date cannot be later than To Date</td></tr>';
        if (countBadge) countBadge.innerText = 'Showing 0 follow-ups';
        return;
    }

    try {
        let url = `/api/doctor/follow-ups?limit=100`;
        if (search) url += `&search=${encodeURIComponent(search)}`;
        if (dept) url += `&department_id=${encodeURIComponent(dept)}`;
        if (unit) url += `&unit=${encodeURIComponent(unit)}`;
        if (status) url += `&status=${encodeURIComponent(status)}`;
        if (preset) url += `&date_preset=${encodeURIComponent(preset)}`;
        if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
        if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;

        const res = await fetch(url);
        const data = await res.json();

        if (data.success && data.follow_ups && data.follow_ups.length > 0) {
            if (countBadge) {
                const count = data.follow_ups.length;
                countBadge.innerText = `Showing ${count} follow-up${count === 1 ? '' : 's'}`;
            }
            tbody.innerHTML = data.follow_ups.map(f => `
                <tr>
                    <td><strong>${f.patient_name || 'N/A'}</strong></td>
                    <td>${f.uhid}</td>
                    <td><strong>${formatDisplayDate(f.follow_up_date)}</strong></td>
                    <td>${f.doctor_name || '--'}</td>
                    <td>${f.instructions || '--'}</td>
                    <td><span class="badge ${f.status === 'Attended' ? 'badge-success' : 'badge-info'}">${f.status}</span></td>
                    <td>
                        <button class="btn-action btn-success" style="padding:2px 7px; font-size:11px;" onclick="updateFollowUpStatus(${f.id}, 'Attended')"><i class="fas fa-check"></i> Attended</button>
                    </td>
                </tr>
            `).join('');
        } else {
            if (countBadge) countBadge.innerText = 'Showing 0 follow-ups';
            tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; color:#64748b; padding:20px;">No scheduled follow-ups found</td></tr>';
        }
    } catch (e) {
        console.error("Load Follow-ups Error:", e);
        if (countBadge) countBadge.innerText = 'Showing 0 follow-ups';
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:#dc2626; padding:20px;">Failed to load follow-ups: ${e.message}</td></tr>`;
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

let doctorReportSearchDebounceTimer = null;

async function initDoctorReportFilters() {
    const deptSelect = document.getElementById('reportDeptFilter');
    const actionSelect = document.getElementById('reportActionTypeFilter');

    // 1. Load departments
    if (deptSelect && deptSelect.options.length <= 1) {
        try {
            const res = await fetch('/api/doctor/departments');
            const data = await res.json();
            const depts = (data.success && Array.isArray(data.departments || data.data))
                ? (data.departments || data.data)
                : [];

            deptSelect.innerHTML = '<option value="">All Departments</option>' +
                depts.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
        } catch (e) {
            console.error("Init Doctor Report Depts Error:", e);
        }
    }

    // 2. Load action types dynamically
    if (actionSelect && actionSelect.options.length <= 1) {
        try {
            const res = await fetch('/api/doctor/reports/action-types');
            const data = await res.json();
            const actions = (data.success && Array.isArray(data.action_types || data.data))
                ? (data.action_types || data.data)
                : [];

            actionSelect.innerHTML = '<option value="">All Actions</option>' +
                actions.map(a => `<option value="${a}">${a}</option>`).join('');
        } catch (e) {
            console.error("Init Doctor Report Action Types Error:", e);
        }
    }

    // 3. Load units for all departments initially
    await loadDoctorReportUnitsForDept(deptSelect ? deptSelect.value : '');

    // 4. Initialize standardized date filter
    initModuleDateFilter('reportDatePreset', 'reportFromDate', 'reportToDate');
}

async function loadDoctorReportUnitsForDept(departmentId, preserveUnit = '') {
    const unitSelect = document.getElementById('reportUnitFilter');
    if (!unitSelect) return;

    try {
        const url = departmentId
            ? `/api/doctor/units?department_id=${encodeURIComponent(departmentId)}`
            : '/api/doctor/units';
        const res = await fetch(url);
        const data = await res.json();
        const units = (data.success && Array.isArray(data.units || data.data))
            ? (data.units || data.data)
            : [];

        unitSelect.innerHTML = '<option value="">All Units</option>' +
            units.map(u => `<option value="${u}">${u}</option>`).join('');

        if (preserveUnit && units.includes(preserveUnit)) {
            unitSelect.value = preserveUnit;
        } else {
            unitSelect.value = '';
        }
    } catch (e) {
        console.error("Load Doctor Report Units Error:", e);
        unitSelect.innerHTML = '<option value="">All Units</option>';
        unitSelect.value = '';
    }
}

async function onDoctorReportDeptChange() {
    const deptSelect = document.getElementById('reportDeptFilter');
    const unitSelect = document.getElementById('reportUnitFilter');
    const selectedDept = deptSelect ? deptSelect.value : '';
    const prevUnit = unitSelect ? unitSelect.value : '';

    await loadDoctorReportUnitsForDept(selectedDept, prevUnit);
    await loadDoctorReports();
}

function onDoctorReportUnitChange() {
    loadDoctorReports();
}

function onDoctorReportSearchInput() {
    if (doctorReportSearchDebounceTimer) clearTimeout(doctorReportSearchDebounceTimer);
    doctorReportSearchDebounceTimer = setTimeout(() => {
        loadDoctorReports();
    }, 250);
}

function onReportTypeChange() {
    updateDoctorReportHeaders();
    loadDoctorReports();
}

function onDoctorReportDatePresetChange() {
    const preset = document.getElementById('reportDatePreset')?.value || 'Today';
    const bounds = calculateDatePresetBounds(preset);
    const fromEl = document.getElementById('reportFromDate');
    const toEl = document.getElementById('reportToDate');
    if (preset !== 'Custom Date Range') {
        if (fromEl) fromEl.value = bounds.from;
        if (toEl) toEl.value = bounds.to;
    }
    loadDoctorReports();
}

function onDoctorReportCustomDateChange() {
    const presetEl = document.getElementById('reportDatePreset');
    if (presetEl) presetEl.value = 'Custom Date Range';
    loadDoctorReports();
}

async function resetDoctorReportFilters() {
    const searchInput = document.getElementById('reportSearchInput');
    const deptSelect = document.getElementById('reportDeptFilter');
    const unitSelect = document.getElementById('reportUnitFilter');
    const actionSelect = document.getElementById('reportActionTypeFilter');
    const typeSelect = document.getElementById('reportTypeFilter');

    if (searchInput) searchInput.value = '';
    if (deptSelect) deptSelect.value = '';
    if (unitSelect) unitSelect.value = '';
    if (actionSelect) actionSelect.value = '';
    if (typeSelect) typeSelect.value = 'activity';
    resetModuleDateFilter('reportDatePreset', 'reportFromDate', 'reportToDate');

    await loadDoctorReportUnitsForDept('', '');
    updateDoctorReportHeaders();
    await loadDoctorReports();
}

function updateDoctorReportHeaders() {
    const type = document.getElementById('reportTypeFilter')?.value || 'activity';
    const thead = document.getElementById('doctorReportTableHead');
    const printTypeLabel = document.getElementById('reportPrintTypeLabel');
    if (!thead) return;

    if (type === 'activity') {
        if (printTypeLabel) printTypeLabel.innerText = 'Doctor Activity & Audit Log';
        thead.innerHTML = `
            <tr>
                <th>Doctor</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Reference No</th>
                <th>Timestamp</th>
                <th>Details</th>
            </tr>
        `;
    } else if (type === 'consultations') {
        if (printTypeLabel) printTypeLabel.innerText = 'Consultations Report';
        thead.innerHTML = `
            <tr>
                <th>Consultation No</th>
                <th>Consultation Date</th>
                <th>Patient Name</th>
                <th>UHID</th>
                <th>Type</th>
                <th>Diagnosis</th>
                <th>Doctor</th>
                <th>Status</th>
            </tr>
        `;
    } else if (type === 'prescriptions') {
        if (printTypeLabel) printTypeLabel.innerText = 'Prescriptions Report';
        thead.innerHTML = `
            <tr>
                <th>Prescription No</th>
                <th>Prescription Date</th>
                <th>Patient Name</th>
                <th>UHID</th>
                <th>Encounter</th>
                <th>Doctor</th>
                <th>Diagnosis</th>
                <th>Items</th>
                <th>Status</th>
            </tr>
        `;
    } else if (type === 'nursing_requests') {
        if (printTypeLabel) printTypeLabel.innerText = 'Nursing Requests Review Report';
        thead.innerHTML = `
            <tr>
                <th>Request No</th>
                <th>Request Date</th>
                <th>Patient Name</th>
                <th>IPD No</th>
                <th>Ward / Bed</th>
                <th>Requested By</th>
                <th>Items</th>
                <th>Priority</th>
                <th>Status</th>
            </tr>
        `;
    } else if (type === 'follow_ups') {
        if (printTypeLabel) printTypeLabel.innerText = 'Patient Follow-ups Report';
        thead.innerHTML = `
            <tr>
                <th>Patient Name</th>
                <th>UHID</th>
                <th>Follow-up Date</th>
                <th>Doctor</th>
                <th>Instructions</th>
                <th>Status</th>
            </tr>
        `;
    } else if (type === 'discharge_activity') {
        if (printTypeLabel) printTypeLabel.innerText = 'Discharge Activity Report';
        thead.innerHTML = `
            <tr>
                <th>Advice / Summary No</th>
                <th>Discharge Date</th>
                <th>Patient Name</th>
                <th>UHID</th>
                <th>IPD No</th>
                <th>Type</th>
                <th>Doctor</th>
                <th>Status</th>
            </tr>
        `;
    }
}

async function loadDoctorReports() {
    const tbody = document.getElementById('activityReportTableBody');
    if (!tbody) return;

    const type = document.getElementById('reportTypeFilter')?.value || 'activity';
    const search = document.getElementById('reportSearchInput')?.value?.trim() || '';
    const dept = document.getElementById('reportDeptFilter')?.value || '';
    const unit = document.getElementById('reportUnitFilter')?.value || '';
    const actionType = document.getElementById('reportActionTypeFilter')?.value || '';
    const preset = document.getElementById('reportDatePreset')?.value || 'Today';
    let fromDate = document.getElementById('reportFromDate')?.value || '';
    let toDate = document.getElementById('reportToDate')?.value || '';
    const countBadge = document.getElementById('reportRecordCount');
    const filterLabel = document.getElementById('reportPrintFilterLabel');

    if ((!fromDate || !toDate) && preset === 'Today') {
        const td = getHospitalLocalDate(new Date());
        if (!fromDate) fromDate = td;
        if (!toDate) toDate = td;
    }

    // Update print filter label with comprehensive active criteria
    if (filterLabel) {
        let labelParts = [];
        if (preset === 'Today' || (!preset && !fromDate && !toDate)) {
            labelParts.push('Today');
        } else if (preset === 'Custom Date Range' || fromDate || toDate) {
            labelParts.push(`${fromDate || 'Start'} to ${toDate || 'End'}`);
        } else {
            labelParts.push(`${preset} (${fromDate || ''} to ${toDate || ''})`);
        }

        const deptSelect = document.getElementById('reportDeptFilter');
        if (deptSelect && deptSelect.selectedIndex > 0) {
            labelParts.push(`Dept: ${deptSelect.options[deptSelect.selectedIndex].text}`);
        }
        if (unit) {
            labelParts.push(`Unit: ${unit}`);
        }
        if (actionType) {
            labelParts.push(`Action: ${actionType}`);
        }
        if (search) {
            labelParts.push(`Search: "${search}"`);
        }
        filterLabel.innerText = labelParts.join(' | ');
    }

    if (fromDate && toDate && fromDate > toDate) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:#dc2626; padding:20px;"><i class="fas fa-exclamation-triangle" style="margin-right:6px;"></i> Invalid Date Range: From Date cannot be later than To Date</td></tr>';
        if (countBadge) countBadge.innerText = 'Showing 0 records';
        return;
    }

    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:18px; color:#64748b;"><i class="fas fa-spinner fa-spin" style="color:#16a34a; margin-right:6px;"></i> Loading report data...</td></tr>';

    try {
        let endpoint = '/api/doctor/reports/activity';
        if (type === 'consultations') endpoint = '/api/doctor/reports/consultations';
        else if (type === 'prescriptions') endpoint = '/api/doctor/reports/prescriptions';
        else if (type === 'nursing_requests') endpoint = '/api/doctor/reports/nursing-requests';
        else if (type === 'follow_ups') endpoint = '/api/doctor/reports/follow-ups';
        else if (type === 'discharge_activity') endpoint = '/api/doctor/reports/discharge-activity';

        let url = `${endpoint}?limit=500`;
        if (search) url += `&search=${encodeURIComponent(search)}`;
        if (dept) url += `&department_id=${encodeURIComponent(dept)}`;
        if (unit) url += `&unit=${encodeURIComponent(unit)}`;
        if (actionType) url += `&action_type=${encodeURIComponent(actionType)}`;
        if (preset) url += `&date_preset=${encodeURIComponent(preset)}`;
        if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
        if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;

        const res = await fetch(url);
        const data = await res.json();

        const rows = data.activities || data.rows || data.consultations || data.prescriptions || data.requests || data.follow_ups || [];
        const count = rows.length;

        if (countBadge) {
            countBadge.innerText = `Showing ${count} record${count === 1 ? '' : 's'}`;
        }

        if (data.success && count > 0) {
            if (type === 'activity') {
                tbody.innerHTML = rows.map(a => `
                    <tr>
                        <td><strong>${a.doctor_name || '--'}</strong></td>
                        <td><span class="badge badge-info">${a.action || '--'}</span></td>
                        <td>${a.entity_type || '--'}</td>
                        <td>${a.reference_no || '--'}</td>
                        <td>${formatDisplayDateTime(a.created_at)}</td>
                        <td>${a.details || '--'}</td>
                    </tr>
                `).join('');
            } else if (type === 'consultations') {
                tbody.innerHTML = rows.map(c => `
                    <tr>
                        <td><strong>${c.consultation_no}</strong></td>
                        <td>${formatDisplayDate(c.consultation_date)}</td>
                        <td><strong>${c.patient_name}</strong></td>
                        <td>${c.uhid}</td>
                        <td><span class="badge badge-info">${c.patient_type || 'OPD'}</span></td>
                        <td>${c.diagnosis_description || '--'}</td>
                        <td>${c.doctor_name || '--'}</td>
                        <td><span class="badge badge-success">${c.status}</span></td>
                    </tr>
                `).join('');
            } else if (type === 'prescriptions') {
                tbody.innerHTML = rows.map(p => `
                    <tr>
                        <td><strong>${p.prescription_number}</strong></td>
                        <td>${formatDisplayDate(p.prescription_date)}</td>
                        <td><strong>${p.patient_name}</strong></td>
                        <td>${p.uhid}</td>
                        <td><span class="badge badge-info">${p.encounter_type}</span></td>
                        <td>${p.doctor_name || '--'}</td>
                        <td>${p.diagnosis || '--'}</td>
                        <td><span class="badge badge-success">${p.item_count || 1} Meds</span></td>
                        <td><span class="badge ${p.status === 'Submitted' ? 'badge-success' : 'badge-warning'}">${p.status}</span></td>
                    </tr>
                `).join('');
            } else if (type === 'nursing_requests') {
                tbody.innerHTML = rows.map(r => `
                    <tr>
                        <td><strong>${r.request_number}</strong></td>
                        <td>${formatDisplayDate(r.request_date)}</td>
                        <td><strong>${r.patient_name}</strong></td>
                        <td>${r.ipd_number}</td>
                        <td>${r.ward || ''} - ${r.bed_number || ''}</td>
                        <td>${r.requested_by || '--'}</td>
                        <td><span class="badge badge-info">${r.item_count || 1} Meds</span></td>
                        <td><span class="badge ${r.priority === 'STAT' ? 'badge-danger' : 'badge-info'}">${r.priority}</span></td>
                        <td><span class="badge ${r.status === 'Approved' ? 'badge-success' : 'badge-warning'}">${r.status}</span></td>
                    </tr>
                `).join('');
            } else if (type === 'follow_ups') {
                tbody.innerHTML = rows.map(f => `
                    <tr>
                        <td><strong>${f.patient_name || 'N/A'}</strong></td>
                        <td>${f.uhid}</td>
                        <td><strong>${formatDisplayDate(f.follow_up_date)}</strong></td>
                        <td>${f.doctor_name || '--'}</td>
                        <td>${f.instructions || '--'}</td>
                        <td><span class="badge ${f.status === 'Attended' ? 'badge-success' : 'badge-info'}">${f.status}</span></td>
                    </tr>
                `).join('');
            } else if (type === 'discharge_activity') {
                tbody.innerHTML = rows.map(d => `
                    <tr>
                        <td><strong>${d.reference_no || d.advice_no || '--'}</strong></td>
                        <td>${formatDisplayDate(d.discharge_date || d.created_at)}</td>
                        <td><strong>${d.patient_name || '--'}</strong></td>
                        <td>${d.uhid || '--'}</td>
                        <td>${d.ipd_number || '--'}</td>
                        <td><span class="badge badge-info">${d.discharge_type || 'Discharge Advice'}</span></td>
                        <td>${d.doctor_name || '--'}</td>
                        <td><span class="badge badge-success">${d.status || 'Active'}</span></td>
                    </tr>
                `).join('');
            }
        } else {
            tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; color:#64748b; padding:20px;">No report records found for the selected criteria</td></tr>';
        }
    } catch (e) {
        console.error("Load Doctor Reports Error:", e);
        if (countBadge) countBadge.innerText = 'Showing 0 records';
        tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; color:#dc2626; padding:20px;">Failed to load report data: ${e.message}</td></tr>`;
    }
}

function printDoctorReport() {
    window.print();
}

// Auto Initialize
document.addEventListener('DOMContentLoaded', () => {
    initDashboardDate();
    loadDashboardStats();
    initOpdFilters();
    initIpdFilters();
    initConsultationFilters();
    initPrescriptionFilters();
    initFollowUpFilters();
    initDoctorReportFilters();
    updateDoctorReportHeaders();
    restoreDoctorState();
});

function restoreDoctorState() {
    try {
        const savedTab = sessionStorage.getItem('hims_doctor_active_tab');
        // Inpatients Round must never automatically open on page load or refresh
        if (savedTab === 'ipdPatientsView') {
            sessionStorage.removeItem('hims_doctor_active_tab');
        }
        // Always default to Dashboard landing page unless user was on another explicit non-IPD tab
        const targetTab = (savedTab && savedTab !== 'dashboardView' && savedTab !== 'ipdPatientsView' && document.getElementById(savedTab))
            ? savedTab
            : 'dashboardView';

        switchTab(targetTab);

        const savedModalRaw = sessionStorage.getItem('hims_doctor_active_modal');
        if (savedModalRaw) {
            if (savedModalRaw.startsWith('{')) {
                const info = JSON.parse(savedModalRaw);
                if (info.id === 'doctorDischargeSummaryModal') {
                    openDoctorDischargeSummaryModal(info.ipdNumber, info.uhid, info.doctorId, info.doctorName);
                } else if (info.id && document.getElementById(info.id)) {
                    openModal(info.id);
                }
            } else if (document.getElementById(savedModalRaw)) {
                openModal(savedModalRaw);
            }
        }
    } catch (e) {
        console.warn('Doctor state restore error:', e);
    }
}

// ============================================================================
// 10. DOCTOR IPD DISCHARGE SUMMARY & ADVICE INTEGRATION
// ============================================================================
function openDoctorDischargeSummaryModal(ipdNumber, uhid, doctorId, doctorName) {
    const modal = document.getElementById('doctorDischargeSummaryModal');
    const iframe = document.getElementById('doctorDischargeIframe');
    if (!modal || !iframe) return;

    if (modal._resetPosition) {
        modal._resetPosition();
    }

    let url = `/Doctor/discharge_summary.html?ipd_number=${encodeURIComponent(ipdNumber)}&uhid=${encodeURIComponent(uhid)}`;
    if (doctorId) url += `&doctor_id=${encodeURIComponent(doctorId)}`;
    if (doctorName) url += `&doctor_name=${encodeURIComponent(doctorName)}`;

    iframe.src = url;
    modal.style.display = 'flex';
    try {
        sessionStorage.setItem('hims_doctor_active_modal', JSON.stringify({
            id: 'doctorDischargeSummaryModal',
            ipdNumber, uhid, doctorId, doctorName
        }));
    } catch(e) {}
}

function closeDoctorDischargeSummaryModal() {
    const modal = document.getElementById('doctorDischargeSummaryModal');
    const iframe = document.getElementById('doctorDischargeIframe');
    if (modal) {
        modal.style.display = 'none';
        if (modal._resetPosition) {
            modal._resetPosition();
        }
    }
    try {
        sessionStorage.removeItem('hims_doctor_active_modal');
    } catch(e) {}
    if (iframe) iframe.src = 'about:blank';
    loadIpdPatients();
}

function printDoctorDischargeSummaryIframe() {
    const iframe = document.getElementById('doctorDischargeIframe');
    if (iframe && iframe.contentWindow) {
        iframe.contentWindow.print();
    }
}

// --- Draggable Discharge Summary Popup Window ---
function initDraggableDischargeSummaryModal() {
    const modal = document.getElementById('doctorDischargeSummaryModal');
    if (!modal) return;
    const container = modal.querySelector('.modal-container');
    const header = document.getElementById('doctorDischargeModalHeader') || modal.querySelector('.modal-header');
    const iframe = document.getElementById('doctorDischargeIframe');
    if (!container || !header) return;

    let isDragging = false;
    let startX = 0, startY = 0;
    let currentX = 0, currentY = 0;

    modal._resetPosition = function () {
        currentX = 0;
        currentY = 0;
        container.style.transform = '';
    };

    header.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        // Do not drag if clicking interactive buttons (Print, Close, etc.)
        if (e.target.closest('button') || e.target.closest('a') || e.target.closest('input')) {
            return;
        }

        isDragging = true;
        startX = e.clientX - currentX;
        startY = e.clientY - currentY;

        header.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
        if (iframe) iframe.style.pointerEvents = 'none';

        try {
            header.setPointerCapture(e.pointerId);
        } catch (_) {}

        e.preventDefault();
    });

    header.addEventListener('pointermove', (e) => {
        if (!isDragging) return;

        const rawX = e.clientX - startX;
        const rawY = e.clientY - startY;

        const modalRect = container.getBoundingClientRect();
        const baseLeft = modalRect.left - currentX;
        const baseTop = modalRect.top - currentY;

        let minX = -baseLeft;
        let maxX = window.innerWidth - (baseLeft + container.offsetWidth);
        let minY = -baseTop;
        let maxY = window.innerHeight - (baseTop + 45);

        if (minX > maxX) { const tmp = minX; minX = maxX; maxX = tmp; }
        if (minY > maxY) { const tmp2 = minY; minY = maxY; maxY = tmp2; }

        currentX = Math.max(minX, Math.min(maxX, rawX));
        currentY = Math.max(minY, Math.min(maxY, rawY));

        container.style.transform = `translate(${currentX}px, ${currentY}px)`;
    });

    const stopDrag = (e) => {
        if (!isDragging) return;
        isDragging = false;
        header.style.cursor = 'grab';
        document.body.style.userSelect = '';
        if (iframe) iframe.style.pointerEvents = 'auto';
        try {
            if (e && e.pointerId) header.releasePointerCapture(e.pointerId);
        } catch (_) {}
    };

    header.addEventListener('pointerup', stopDrag);
    header.addEventListener('pointercancel', stopDrag);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDraggableDischargeSummaryModal);
} else {
    initDraggableDischargeSummaryModal();
}

window.addEventListener('message', (event) => {
    if (event.data && typeof event.data === 'object') {
        if (event.data.action === 'closeDischargeModal') {
            closeDoctorDischargeSummaryModal();
            loadIpdPatients();
        } else if (event.data.action === 'dischargeAdviceIssued' || event.data.action === 'dischargeSummaryUpdated') {
            loadIpdPatients();
        }
    }
});

// ============================================================================
// 11. DOCTOR TEST ORDERS & INVESTIGATIONS WORKFLOW
// ============================================================================
let allInvestigationMasterList = [];
let allProcedureMasterList = [];
let currentOrderSelectedTests = [];
let isSubmittingTestOrder = false;

async function loadInvestigationMasterCatalog() {
    if (allInvestigationMasterList.length > 0) return allInvestigationMasterList;
    try {
        const res = await fetch('/api/doctor/investigation-master');
        const data = await res.json();
        if (data.success && Array.isArray(data.investigations)) {
            allInvestigationMasterList = data.investigations;
        } else {
            allInvestigationMasterList = [];
        }
    } catch (e) {
        console.error("Error loading investigation master:", e);
        allInvestigationMasterList = [];
    }
    return allInvestigationMasterList;
}

async function loadProcedureMasterCatalog() {
    if (allProcedureMasterList.length > 0) return allProcedureMasterList;
    try {
        const res = await fetch('/api/doctor/procedure-master');
        const data = await res.json();
        if (data.success && Array.isArray(data.procedures)) {
            allProcedureMasterList = data.procedures;
        } else {
            allProcedureMasterList = [];
        }
    } catch (e) {
        console.error("Error loading procedure master:", e);
        allProcedureMasterList = [];
    }
    return allProcedureMasterList;
}

function openTestOrderForOpd(opdNo) {
    const list = window.currentOpdPatients || [];
    const p = list.find(x => String(x.opd_number) === String(opdNo));
    if (p) {
        openTestOrderModal(
            p.opd_number,
            p.uhid,
            p.patient_name,
            p.age,
            p.gender,
            p.department_name,
            p.visit_date,
            p.doctor_id,
            p.doctor_name,
            p.department_id
        );
    } else {
        openTestOrderModal(opdNo);
    }
}

async function openTestOrderModal(opdNo, uhid, patientName, age, gender, deptName, visitDate, doctorId, doctorName, deptId) {
    // Populate patient banner
    const elName = document.getElementById('toPatName');
    const elUhid = document.getElementById('toPatUHID');
    const elOpd = document.getElementById('toPatOPD');
    const elAgeSex = document.getElementById('toPatAgeSex');
    const elDept = document.getElementById('toPatDept');
    const elDate = document.getElementById('toPatDate');

    if (elName) elName.innerText = patientName || '--';
    if (elUhid) elUhid.innerText = uhid || '--';
    if (elOpd) elOpd.innerText = opdNo || '--';
    if (elAgeSex) elAgeSex.innerText = `${age || '--'} / ${gender || '--'}`;
    if (elDept) elDept.innerText = deptName || 'General Medicine';
    if (elDate) elDate.innerText = visitDate || (typeof getHospitalLocalDate === 'function' ? getHospitalLocalDate() : new Date().toISOString().split('T')[0]);

    // Store in hidden fields
    document.getElementById('toHiddenUHID').value = uhid || '';
    document.getElementById('toHiddenOPD').value = opdNo || '';
    const elIpd = document.getElementById('toHiddenIPD');
    if (elIpd) elIpd.value = '';
    const elEnc = document.getElementById('toHiddenEncounterType');
    if (elEnc) elEnc.value = 'OPD';
    document.getElementById('toHiddenName').value = patientName || '';
    document.getElementById('toHiddenAge').value = age || '';
    document.getElementById('toHiddenGender').value = gender || '';
    document.getElementById('toHiddenDept').value = deptName || 'General Medicine';
    const elDeptId = document.getElementById('toHiddenDeptId');
    if (elDeptId) elDeptId.value = deptId || '';
    document.getElementById('toHiddenDoctorId').value = doctorId || '';
    document.getElementById('toHiddenDoctorName').value = doctorName || '';

    // Reset controls & selected list
    currentOrderSelectedTests = [];
    renderSelectedTestsTable();
    document.getElementById('toOverallNotes').value = '';
    const catSelect = document.getElementById('toCategoryFilter');
    if (catSelect) catSelect.value = 'Investigation';
    document.getElementById('toSelectedTestInfo').style.display = 'none';
    document.getElementById('toTestInstruction').value = '';

    const submitBtn = document.getElementById('toSubmitOrderBtn');
    if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit Test Order';
    }
    const footerStatus = document.getElementById('toOrderFooterStatus');
    if (footerStatus) footerStatus.innerText = 'Ready to order';

    // Load master lists and populate selector
    await loadInvestigationMasterCatalog();
    await loadProcedureMasterCatalog();
    await populateTestSelectorOptions('Investigation');

    openModal('testOrderModal');
}

async function populateTestSelectorOptions(categoryFilter = 'Investigation') {
    const selector = document.getElementById('toTestSelector');
    if (!selector) return;

    if (categoryFilter === 'Procedure') {
        if (allProcedureMasterList.length === 0) {
            await loadProcedureMasterCatalog();
        }
        if (allProcedureMasterList.length === 0) {
            selector.innerHTML = '<option value="">No procedures available</option>';
            return;
        }
        let optionsHtml = '<option value="">-- Choose procedure (' + allProcedureMasterList.length + ' available) --</option>';
        allProcedureMasterList.forEach(p => {
            const safeName = (p.test_name || '').replace(/"/g, '&quot;');
            optionsHtml += `<option value="${p.id}" data-code="${p.test_code}" data-name="${safeName}" data-cat="Procedure" data-rate="${p.standard_rate}" data-tat="Same Day" data-sample="Procedure Room">${p.test_code} - ${p.test_name} (₹${parseFloat(p.standard_rate).toFixed(2)})</option>`;
        });
        selector.innerHTML = optionsHtml;
        return;
    }

    // Default: Investigation (All Laboratory, Radiology, Cardiology, Other)
    if (allInvestigationMasterList.length === 0) {
        await loadInvestigationMasterCatalog();
    }
    if (allInvestigationMasterList.length === 0) {
        selector.innerHTML = '<option value="">No investigations available</option>';
        return;
    }

    let optionsHtml = '<option value="">-- Choose investigation (' + allInvestigationMasterList.length + ' available) --</option>';
    const groups = {};
    allInvestigationMasterList.forEach(t => {
        const cat = t.category || 'Laboratory';
        if (!groups[cat]) groups[cat] = [];
        groups[cat].push(t);
    });

    for (const catName of Object.keys(groups)) {
        optionsHtml += `<optgroup label="${catName}">`;
        groups[catName].forEach(t => {
            const safeName = (t.test_name || '').replace(/"/g, '&quot;');
            optionsHtml += `<option value="${t.id}" data-code="${t.test_code}" data-name="${safeName}" data-cat="${t.category}" data-rate="${t.standard_rate}" data-tat="${t.turnaround_time || '--'}" data-sample="${t.sample_type || 'N/A'}">${t.test_code} - ${t.test_name} (₹${parseFloat(t.standard_rate).toFixed(2)})</option>`;
        });
        optionsHtml += `</optgroup>`;
    }

    selector.innerHTML = optionsHtml;
}

async function onTestOrderCategoryChange() {
    const cat = document.getElementById('toCategoryFilter')?.value || 'Investigation';
    await populateTestSelectorOptions(cat);
    document.getElementById('toSelectedTestInfo').style.display = 'none';
    document.getElementById('toTestInstruction').value = '';
}

function onTestSelectorChange() {
    const selector = document.getElementById('toTestSelector');
    const selectedOption = selector.options[selector.selectedIndex];
    const previewBox = document.getElementById('toSelectedTestInfo');

    if (!selectedOption || !selectedOption.value) {
        if (previewBox) previewBox.style.display = 'none';
        return;
    }

    const price = selectedOption.getAttribute('data-rate') || 0;
    const tat = selectedOption.getAttribute('data-tat') || '--';
    const sample = selectedOption.getAttribute('data-sample') || 'N/A';

    document.getElementById('toPreviewPrice').innerText = `₹${parseFloat(price).toFixed(2)}`;
    document.getElementById('toPreviewTAT').innerText = tat;
    document.getElementById('toPreviewSample').innerText = sample;
    if (previewBox) previewBox.style.display = 'block';
}

function addInvestigationToOrder() {
    const selector = document.getElementById('toTestSelector');
    const selectedOption = selector.options[selector.selectedIndex];

    if (!selectedOption || !selectedOption.value) {
        showToast('Please select an item first', 'error');
        selector.focus();
        return;
    }

    const testId = parseInt(selectedOption.value, 10);
    const testCode = selectedOption.getAttribute('data-code');
    const testName = selectedOption.getAttribute('data-name');
    const category = selectedOption.getAttribute('data-cat') || 'Investigation';
    const rate = parseFloat(selectedOption.getAttribute('data-rate') || 0);
    const instructions = (document.getElementById('toTestInstruction').value || '').trim();

    // Prevent duplicate in same order by checking code & category
    const exists = currentOrderSelectedTests.some(t => t.test_code === testCode && t.category === category);
    if (exists) {
        showToast(`"${testName}" is already added to this order.`, 'error');
        return;
    }

    currentOrderSelectedTests.push({
        test_id: testId,
        test_code: testCode,
        test_name: testName,
        category: category,
        rate: rate,
        instructions: instructions
    });

    renderSelectedTestsTable();
    showToast(`Added ${testName}`, 'success');

    // Reset selector and instruction
    selector.value = '';
    document.getElementById('toTestInstruction').value = '';
    document.getElementById('toSelectedTestInfo').style.display = 'none';
}

function removeInvestigationFromOrder(index) {
    if (index >= 0 && index < currentOrderSelectedTests.length) {
        const removed = currentOrderSelectedTests.splice(index, 1);
        renderSelectedTestsTable();
        showToast(`Removed ${removed[0].test_name}`, 'info');
    }
}

function renderSelectedTestsTable() {
    const tbody = document.getElementById('toSelectedTestsTbody');
    const tfoot = document.getElementById('toSelectedTestsTfoot');
    const countBadge = document.getElementById('toSelectedCount');
    const totalAmountEl = document.getElementById('toTotalAmount');

    if (countBadge) countBadge.innerText = currentOrderSelectedTests.length;

    if (currentOrderSelectedTests.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" style="text-align:center; color:#94a3b8; padding:24px;">
                    <i class="fas fa-microscope" style="font-size:24px; display:block; margin-bottom:6px; color:#cbd5e1;"></i>
                    No items added yet. Please select an investigation or procedure above and click <strong>Add Test</strong>.
                </td>
            </tr>
        `;
        if (tfoot) tfoot.style.display = 'none';
        return;
    }

    let totalAmount = 0;
    tbody.innerHTML = currentOrderSelectedTests.map((t, idx) => {
        totalAmount += t.rate;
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
            catBadge = `<span class="badge badge-secondary" style="font-size:10.5px;">${sanitizeHtml(t.category)}</span>`;
        }

        return `
            <tr>
                <td style="text-align:center; color:#64748b; font-size:12px;">${idx + 1}</td>
                <td><code style="font-size:11.5px; color:#6b21a8; font-weight:600;">${sanitizeHtml(t.test_code)}</code></td>
                <td><strong>${sanitizeHtml(t.test_name)}</strong></td>
                <td>${catBadge}</td>
                <td style="font-size:12px; color:#475569;">${t.instructions ? sanitizeHtml(t.instructions) : '<span style="color:#94a3b8;">--</span>'}</td>
                <td style="text-align:right; font-weight:700; color:#166534;">₹${t.rate.toFixed(2)}</td>
                <td style="text-align:center;">
                    <button type="button" class="btn-action btn-danger" style="padding:2px 6px; font-size:11px;" title="Remove Item" onclick="removeInvestigationFromOrder(${idx})">
                        <i class="fas fa-times"></i>
                    </button>
                </td>
            </tr>
        `;
    }).join('');

    if (tfoot) {
        tfoot.style.display = 'table-footer-group';
        if (totalAmountEl) totalAmountEl.innerText = `₹${totalAmount.toFixed(2)}`;
    }
}

async function submitTestOrder() {
    if (isSubmittingTestOrder) return;

    if (currentOrderSelectedTests.length === 0) {
        showToast('Please select at least one investigation or procedure before submitting.', 'error');
        return;
    }

    const uhid = document.getElementById('toHiddenUHID')?.value;
    const opdNo = document.getElementById('toHiddenOPD')?.value;
    const ipdNo = document.getElementById('toHiddenIPD')?.value;
    const encType = document.getElementById('toHiddenEncounterType')?.value || 'OPD';
    const patientName = document.getElementById('toHiddenName')?.value;
    const age = document.getElementById('toHiddenAge')?.value;
    const gender = document.getElementById('toHiddenGender')?.value;
    const dept = document.getElementById('toHiddenDept')?.value;
    const deptId = document.getElementById('toHiddenDeptId')?.value;
    const doctorId = document.getElementById('toHiddenDoctorId')?.value;
    const doctorName = document.getElementById('toHiddenDoctorName')?.value;
    const overallNotes = (document.getElementById('toOverallNotes')?.value || '').trim();

    if (!uhid) {
        showToast('Missing patient UHID. Please reopen the order.', 'error');
        return;
    }

    const submitBtn = document.getElementById('toSubmitOrderBtn');
    const footerStatus = document.getElementById('toOrderFooterStatus');

    try {
        isSubmittingTestOrder = true;
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting...';
        }
        if (footerStatus) footerStatus.innerText = 'Transmitting order to hospital system...';

        const payload = {
            encounter_type: encType,
            opd_number: opdNo || null,
            ipd_number: ipdNo || null,
            uhid: uhid,
            patient_name: patientName || '',
            age: age || '',
            gender: gender || '',
            department_name: dept || '',
            department_id: deptId ? parseInt(deptId, 10) : null,
            doctor_id: doctorId ? parseInt(doctorId, 10) : null,
            doctor_name: doctorName || '',
            clinical_notes: overallNotes,
            items: currentOrderSelectedTests
        };

        const res = await fetch('/api/doctor/test-orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const data = await res.json();

        if (data.success) {
            showToast(`Test Order ${data.order_number} submitted successfully! Available at billing counter.`, 'success');
            closeModal('testOrderModal');
            currentOrderSelectedTests = [];
            if (typeof loadOpdPatients === 'function') {
                loadOpdPatients();
            }
        } else {
            showToast(`Failed to place test order: ${data.message || 'Unknown error'}`, 'error');
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit Test Order';
            }
            if (footerStatus) footerStatus.innerText = 'Submission failed';
        }
    } catch (e) {
        console.error("Submit Test Order Error:", e);
        showToast(`Server error: ${e.message}`, 'error');
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit Test Order';
        }
        if (footerStatus) footerStatus.innerText = 'Network error';
    } finally {
        isSubmittingTestOrder = false;
    }
}

// ===============================================================
// DOCTOR ADMISSION ADVICE LOGIC
// ===============================================================
let doctorAdvicesCache = [];
let doctorAdvicesSearchDebounce = null;
let isSubmittingAdmissionAdvice = false;

async function loadDoctorAdmissionAdvices() {
    const tbody = document.getElementById('doctorAdvicesTableBody');
    const countBadge = document.getElementById('advDoctorRecordCount');
    if (!tbody) return;

    const search = document.getElementById('advDoctorSearchInput')?.value.trim() || '';
    const status = document.getElementById('advDoctorStatusFilter')?.value || 'All';
    const dept = document.getElementById('advDoctorDeptFilter')?.value || 'All';
    const fromDate = document.getElementById('advDoctorFromDate')?.value || '';
    const toDate = document.getElementById('advDoctorToDate')?.value || '';

    // Populate department filter if empty
    populateAdviceDeptFilters();

    try {
        let url = `/api/doctor/admission-advices?1=1`;
        if (search) url += `&search=${encodeURIComponent(search)}`;
        if (status && status !== 'All') url += `&status=${encodeURIComponent(status)}`;
        if (dept && dept !== 'All') url += `&department_id=${encodeURIComponent(dept)}`;
        if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
        if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;

        const res = await fetch(url);
        const data = await res.json();

        if (data.success && data.data) {
            doctorAdvicesCache = data.data;
            if (countBadge) countBadge.innerText = `Showing ${data.data.length} record${data.data.length === 1 ? '' : 's'}`;

            if (data.data.length === 0) {
                tbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding:28px; color:#64748b;"><i class="fas fa-inbox" style="font-size:24px; color:#cbd5e1; display:block; margin-bottom:6px;"></i> No admission advice records found for selected filters.</td></tr>`;
                return;
            }

            tbody.innerHTML = data.data.map((adv, idx) => {
                let badgeClass = 'badge-warning';
                let iconClass = 'fa-clock';
                if (adv.status === 'Admitted') {
                    badgeClass = 'badge-success';
                    iconClass = 'fa-check-circle';
                } else if (adv.status === 'Cancelled') {
                    badgeClass = 'badge-danger';
                    iconClass = 'fa-ban';
                } else if (adv.status === 'Accepted / Admission Initiated') {
                    badgeClass = 'badge-info';
                    iconClass = 'fa-spinner';
                }

                let priorityBadge = '';
                if (adv.priority === 'Emergency') {
                    priorityBadge = '<span class="badge" style="background:#fee2e2; color:#b91c1c; font-weight:700;">Emergency</span>';
                } else if (adv.priority === 'Urgent') {
                    priorityBadge = '<span class="badge" style="background:#fef3c7; color:#b45309; font-weight:700;">Urgent</span>';
                } else {
                    priorityBadge = '<span class="badge" style="background:#f1f5f9; color:#475569;">Routine</span>';
                }

                const dateDisp = adv.created_at ? formatDisplayDateTime(adv.created_at.split(' ')[0], adv.created_at.split(' ')[1]) : '--';

                return `
                    <tr>
                        <td style="text-align:center; font-weight:600;">${idx + 1}</td>
                        <td><strong style="color:#0284c7;">${sanitizeHtml(adv.advice_number)}</strong></td>
                        <td>${dateDisp}</td>
                        <td><strong>${sanitizeHtml(adv.uhid)}</strong></td>
                        <td><strong>${sanitizeHtml(adv.patient_name)}</strong></td>
                        <td>${sanitizeHtml(adv.age || '--')} / ${sanitizeHtml(adv.gender || '--')}</td>
                        <td>${sanitizeHtml(adv.department_name || '--')}</td>
                        <td>${sanitizeHtml(adv.doctor_name || '--')}</td>
                        <td><span style="font-weight:600; color:#0f172a;">${sanitizeHtml(adv.provisional_diagnosis || '--')}</span></td>
                        <td>${priorityBadge}</td>
                        <td>
                            <span class="badge ${badgeClass}">
                                <i class="fas ${iconClass}" style="margin-right:3px;"></i> ${sanitizeHtml(adv.status)}
                                ${adv.admitted_ipd_number ? ` (IPD: ${sanitizeHtml(adv.admitted_ipd_number)})` : ''}
                            </span>
                        </td>
                        <td style="text-align:center;">
                            <div style="display:inline-flex; gap:4px;">
                                <button type="button" class="btn-action btn-blue" style="padding:3px 7px; font-size:11px;" title="View Order Slip" onclick="viewAdmissionAdviceSlip('${adv.advice_number}')">
                                    <i class="fas fa-eye"></i> View
                                </button>
                                ${adv.status === 'Pending Reception' ? `
                                    <button type="button" class="btn-action btn-danger" style="padding:3px 7px; font-size:11px;" title="Cancel Advice" onclick="cancelAdmissionAdvice('${adv.advice_number}')">
                                        <i class="fas fa-times"></i> Cancel
                                    </button>
                                ` : ''}
                            </div>
                        </td>
                    </tr>
                `;
            }).join('');
        } else {
            if (countBadge) countBadge.innerText = 'Showing 0 records';
            tbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding:24px; color:#dc2626;">Failed to load admission advice records: ${data.message || 'Server error'}</td></tr>`;
        }
    } catch (e) {
        console.error("Load Doctor Admission Advices Error:", e);
        if (countBadge) countBadge.innerText = 'Showing 0 records';
        tbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding:24px; color:#dc2626;">Network error loading advice orders: ${e.message}</td></tr>`;
    }
}

function debounceDoctorAdvicesSearch() {
    clearTimeout(doctorAdvicesSearchDebounce);
    doctorAdvicesSearchDebounce = setTimeout(() => {
        loadDoctorAdmissionAdvices();
    }, 300);
}

function resetDoctorAdviceFilters() {
    const s = document.getElementById('advDoctorSearchInput');
    const st = document.getElementById('advDoctorStatusFilter');
    const d = document.getElementById('advDoctorDeptFilter');
    const f = document.getElementById('advDoctorFromDate');
    const t = document.getElementById('advDoctorToDate');

    if (s) s.value = '';
    if (st) st.value = 'All';
    if (d) d.value = 'All';
    if (f) f.value = '';
    if (t) t.value = '';

    loadDoctorAdmissionAdvices();
}

async function populateAdviceDeptFilters() {
    const filterSelect = document.getElementById('advDoctorDeptFilter');
    const modalSelect = document.getElementById('advDepartmentSelect');
    const doctorSelect = document.getElementById('advDoctorSelect');

    try {
        if (filterSelect && filterSelect.options.length <= 1) {
            const res = await fetch('/api/departments');
            const data = await res.json();
            if (data.success && Array.isArray(data.data)) {
                data.data.forEach(dept => {
                    const opt = document.createElement('option');
                    opt.value = dept.id;
                    opt.innerText = dept.name;
                    filterSelect.appendChild(opt);

                    if (modalSelect) {
                        const mOpt = document.createElement('option');
                        mOpt.value = dept.id;
                        mOpt.innerText = dept.name;
                        modalSelect.appendChild(mOpt);
                    }
                });
            }
        }

        if (doctorSelect && doctorSelect.options.length <= 1) {
            const dRes = await fetch('/api/doctors');
            const dData = await dRes.json();
            if (dData.success && Array.isArray(dData.data)) {
                dData.data.forEach(doc => {
                    const opt = document.createElement('option');
                    opt.value = doc.id;
                    opt.innerText = `${doc.name} (${doc.department || 'Consultant'})`;
                    doctorSelect.appendChild(opt);
                });
            }
        }
    } catch (e) {
        console.error("Populate Advice Dept/Doctor error:", e);
    }
}

async function openAdmissionAdviceForOpd(opdNo, uhid, patientName, age, gender, deptName, doctorId, doctorName) {
    await populateAdviceDeptFilters();

    const searchSec = document.getElementById('advSearchPatientSection');
    if (searchSec) searchSec.style.display = 'none';

    document.getElementById('advPatName').innerText = patientName || '--';
    document.getElementById('advPatUHID').innerText = uhid || '--';
    document.getElementById('advPatAgeSex').innerText = `${age || '--'} / ${gender || '--'}`;
    document.getElementById('advPatPhone').innerText = '--';
    document.getElementById('advPatOPD').innerText = opdNo || '--';

    document.getElementById('advHiddenUHID').value = uhid || '';
    document.getElementById('advHiddenOPD').value = opdNo || '';
    document.getElementById('advHiddenName').value = patientName || '';
    document.getElementById('advHiddenAge').value = age || '';
    document.getElementById('advHiddenGender').value = gender || '';
    document.getElementById('advHiddenPhone').value = '';

    // Fetch full patient demographic phone if needed
    try {
        const pRes = await fetch(`/api/patients/${uhid}`);
        const pData = await pRes.json();
        if (pData.success && pData.data) {
            document.getElementById('advPatPhone').innerText = pData.data.phone || '--';
            document.getElementById('advHiddenPhone').value = pData.data.phone || '';
        }
    } catch (e) {}

    // Match department dropdown
    const deptSelect = document.getElementById('advDepartmentSelect');
    if (deptSelect && deptName) {
        for (let i = 0; i < deptSelect.options.length; i++) {
            if (deptSelect.options[i].text.toLowerCase().includes(deptName.toLowerCase())) {
                deptSelect.selectedIndex = i;
                break;
            }
        }
    }

    // Match doctor dropdown
    const docSelect = document.getElementById('advDoctorSelect');
    if (docSelect && doctorId) {
        docSelect.value = doctorId;
    }

    document.getElementById('advPrioritySelect').value = 'Routine';
    document.getElementById('advProvisionalDiagnosis').value = '';
    document.getElementById('advAdmissionReason').value = '';
    document.getElementById('advClinicalNotes').value = '';

    const submitBtn = document.getElementById('advSubmitBtn');
    if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit Admission Advice';
    }
    const statusText = document.getElementById('advModalFooterStatus');
    if (statusText) statusText.innerText = 'Ready to submit advice';

    openModal('createAdmissionAdviceModal');
}

async function openNewAdmissionAdviceModal() {
    await populateAdviceDeptFilters();

    const searchSec = document.getElementById('advSearchPatientSection');
    if (searchSec) searchSec.style.display = 'block';

    const searchInp = document.getElementById('advSearchInput');
    if (searchInp) {
        searchInp.value = '';
        setTimeout(() => searchInp.focus(), 150);
    }

    document.getElementById('advPatName').innerText = 'Select or search patient';
    document.getElementById('advPatUHID').innerText = '--';
    document.getElementById('advPatAgeSex').innerText = '--';
    document.getElementById('advPatPhone').innerText = '--';
    document.getElementById('advPatOPD').innerText = '--';

    document.getElementById('advHiddenUHID').value = '';
    document.getElementById('advHiddenOPD').value = '';
    document.getElementById('advHiddenName').value = '';
    document.getElementById('advHiddenAge').value = '';
    document.getElementById('advHiddenGender').value = '';
    document.getElementById('advHiddenPhone').value = '';

    document.getElementById('advDepartmentSelect').selectedIndex = 0;
    document.getElementById('advDoctorSelect').selectedIndex = 0;
    document.getElementById('advPrioritySelect').value = 'Routine';
    document.getElementById('advProvisionalDiagnosis').value = '';
    document.getElementById('advAdmissionReason').value = '';
    document.getElementById('advClinicalNotes').value = '';

    const submitBtn = document.getElementById('advSubmitBtn');
    if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit Admission Advice';
    }
    const statusText = document.getElementById('advModalFooterStatus');
    if (statusText) statusText.innerText = 'Please search and select a patient';

    openModal('createAdmissionAdviceModal');
}

async function searchPatientForAdvice() {
    const input = document.getElementById('advSearchInput');
    const query = input ? input.value.trim() : '';
    if (!query) {
        showToast('Please enter a UHID No. or patient name to search.', 'info');
        return;
    }

    try {
        const res = await fetch(`/api/doctor/patients/search?q=${encodeURIComponent(query)}`);
        const data = await res.json();
        if (data.success && data.patients && data.patients.length > 0) {
            const p = data.patients[0];
            document.getElementById('advPatName').innerText = p.patient_name || '--';
            document.getElementById('advPatUHID').innerText = p.uhid || '--';
            document.getElementById('advPatAgeSex').innerText = `${p.age || '--'} / ${p.gender || '--'}`;
            document.getElementById('advPatPhone').innerText = p.phone || '--';
            document.getElementById('advPatOPD').innerText = p.opd_number || '--';

            document.getElementById('advHiddenUHID').value = p.uhid || '';
            document.getElementById('advHiddenOPD').value = p.opd_number || '';
            document.getElementById('advHiddenName').value = p.patient_name || '';
            document.getElementById('advHiddenAge').value = p.age || '';
            document.getElementById('advHiddenGender').value = p.gender || '';
            document.getElementById('advHiddenPhone').value = p.phone || '';

            const statusText = document.getElementById('advModalFooterStatus');
            if (statusText) statusText.innerText = `Loaded patient: ${p.patient_name}`;
            showToast(`Loaded patient ${p.patient_name} (${p.uhid})`, 'success');
        } else {
            showToast('No patient found matching search criteria.', 'error');
        }
    } catch (e) {
        console.error("Search Patient for Advice Error:", e);
        showToast(`Search failed: ${e.message}`, 'error');
    }
}

async function submitAdmissionAdvice() {
    if (isSubmittingAdmissionAdvice) return;

    const uhid = document.getElementById('advHiddenUHID').value.trim();
    const opdNo = document.getElementById('advHiddenOPD').value.trim();
    const patName = document.getElementById('advHiddenName').value.trim();
    const deptSelect = document.getElementById('advDepartmentSelect');
    const deptId = deptSelect ? deptSelect.value : '';
    const deptName = (deptSelect && deptSelect.selectedIndex > 0) ? deptSelect.options[deptSelect.selectedIndex].text : '';
    const docSelect = document.getElementById('advDoctorSelect');
    const docId = docSelect ? docSelect.value : '';
    const docName = (docSelect && docSelect.selectedIndex > 0) ? docSelect.options[docSelect.selectedIndex].text : '';
    const priority = document.getElementById('advPrioritySelect')?.value || 'Routine';
    const diagnosis = document.getElementById('advProvisionalDiagnosis')?.value.trim();
    const reason = document.getElementById('advAdmissionReason')?.value.trim();
    const notes = document.getElementById('advClinicalNotes')?.value.trim();

    if (!uhid) {
        showToast('Please select or search a valid patient by UHID No.', 'error');
        return;
    }
    if (!deptId && !deptName) {
        showToast('Please select the recommended admission department.', 'error');
        if (deptSelect) deptSelect.focus();
        return;
    }
    if (!diagnosis) {
        showToast('Please enter the provisional diagnosis.', 'error');
        document.getElementById('advProvisionalDiagnosis')?.focus();
        return;
    }
    if (!reason) {
        showToast('Please enter the clinical reason for admission.', 'error');
        document.getElementById('advAdmissionReason')?.focus();
        return;
    }

    const submitBtn = document.getElementById('advSubmitBtn');
    const statusText = document.getElementById('advModalFooterStatus');

    isSubmittingAdmissionAdvice = true;
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Submitting...';
    }
    if (statusText) statusText.innerText = 'Submitting admission recommendation to IPD Reception...';

    try {
        const payload = {
            uhid,
            opd_number: opdNo,
            patient_name: patName,
            department_id: deptId,
            department_name: deptName,
            doctor_id: docId,
            doctor_name: docName,
            priority,
            provisional_diagnosis: diagnosis,
            admission_reason: reason,
            clinical_notes: notes
        };

        const res = await fetch('/api/doctor/admission-advices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();

        if (data.success) {
            showToast(`Admission Advice ${data.advice_number} submitted successfully! Available in IPD Reception.`, 'success');
            closeModal('createAdmissionAdviceModal');
            loadDoctorAdmissionAdvices();
            loadOpdPatients();
        } else {
            showToast(`Failed to submit advice: ${data.message}`, 'error');
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit Admission Advice';
            }
            if (statusText) statusText.innerText = `Submission rejected: ${data.message}`;
        }
    } catch (e) {
        console.error("Submit Admission Advice Error:", e);
        showToast(`Server error: ${e.message}`, 'error');
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fas fa-paper-plane"></i> Submit Admission Advice';
        }
        if (statusText) statusText.innerText = 'Network error submitting advice';
    } finally {
        isSubmittingAdmissionAdvice = false;
    }
}

async function viewAdmissionAdviceSlip(adviceNumber) {
    const slipBody = document.getElementById('advSlipBody');
    if (!slipBody) return;

    slipBody.innerHTML = '<div style="text-align:center; padding:30px;"><i class="fas fa-spinner fa-spin fa-2x"></i> Loading slip...</div>';
    openModal('viewAdmissionAdviceModal');

    try {
        const res = await fetch(`/api/doctor/admission-advices/${adviceNumber}`);
        const data = await res.json();
        if (data.success && data.data) {
            const a = data.data;
            const dateDisp = a.created_at ? formatDisplayDateTime(a.created_at.split(' ')[0], a.created_at.split(' ')[1]) : '--';

            slipBody.innerHTML = `
                <div id="printAdviceSlipArea" style="font-family:Cambria, Georgia, 'Times New Roman', serif; color:#0f172a; line-height:1.5;">
                    <!-- Slip Header -->
                    <div style="text-align:center; border-bottom:2px solid #0f172a; padding-bottom:10px; margin-bottom:14px;">
                        <h2 style="margin:0; font-size:20px; color:#0f172a; text-transform:uppercase; letter-spacing:0.5px;">MGU Hospital & Research Centre</h2>
                        <div style="font-size:11px; color:#475569;">Central Clinical OPD & Inpatient Services • Doctor Desk</div>
                        <div style="font-size:13px; font-weight:700; color:#0284c7; margin-top:4px;">DOCTOR'S INPATIENT ADMISSION ADVICE / ORDER SLIP</div>
                    </div>

                    <!-- Metadata Grid -->
                    <div style="display:grid; grid-template-columns: repeat(2, 1fr); gap:8px 16px; font-size:12px; margin-bottom:14px; background:#f8fafc; padding:10px 14px; border:1px solid #cbd5e1; border-radius:4px;">
                        <div><strong>Advice Number:</strong> <code style="font-size:12px; color:#0284c7; font-weight:700;">${sanitizeHtml(a.advice_number)}</code></div>
                        <div><strong>Advice Date & Time:</strong> ${dateDisp}</div>
                        <div><strong>UHID No.:</strong> <strong>${sanitizeHtml(a.uhid)}</strong></div>
                        <div><strong>Patient Name:</strong> <strong>${sanitizeHtml(a.patient_name)}</strong></div>
                        <div><strong>Age / Gender:</strong> ${sanitizeHtml(a.age || '--')} / ${sanitizeHtml(a.gender || '--')}</div>
                        <div><strong>Contact Number:</strong> ${sanitizeHtml(a.phone || '--')}</div>
                        <div><strong>Recommended Department:</strong> <strong>${sanitizeHtml(a.department_name || '--')}</strong></div>
                        <div><strong>Referring Doctor:</strong> ${sanitizeHtml(a.doctor_name || '--')}</div>
                        <div><strong>Admission Priority:</strong> <span style="font-weight:700; color:${a.priority === 'Emergency' ? '#b91c1c' : (a.priority === 'Urgent' ? '#b45309' : '#0284c7')};">${sanitizeHtml(a.priority || 'Routine')}</span></div>
                        <div><strong>Advice Status:</strong> <strong style="color:${a.status === 'Admitted' ? '#16a34a' : '#0284c7'};">${sanitizeHtml(a.status)}</strong> ${a.admitted_ipd_number ? `(IPD: ${sanitizeHtml(a.admitted_ipd_number)})` : ''}</div>
                    </div>

                    <!-- Clinical Findings -->
                    <div style="margin-bottom:12px; border:1px solid #e2e8f0; border-radius:4px; padding:10px 14px; background:#fff;">
                        <div style="font-size:11.5px; font-weight:700; color:#475569; text-transform:uppercase; margin-bottom:4px;">Provisional Diagnosis</div>
                        <div style="font-size:13px; font-weight:600; color:#0f172a;">${sanitizeHtml(a.provisional_diagnosis || '--')}</div>
                    </div>

                    <div style="margin-bottom:12px; border:1px solid #e2e8f0; border-radius:4px; padding:10px 14px; background:#fff;">
                        <div style="font-size:11.5px; font-weight:700; color:#475569; text-transform:uppercase; margin-bottom:4px;">Clinical Reason for Admission</div>
                        <div style="font-size:13px; color:#334155; white-space:pre-wrap;">${sanitizeHtml(a.admission_reason || '--')}</div>
                    </div>

                    ${a.clinical_notes ? `
                    <div style="margin-bottom:14px; border:1px solid #e2e8f0; border-radius:4px; padding:10px 14px; background:#f8fafc;">
                        <div style="font-size:11.5px; font-weight:700; color:#475569; text-transform:uppercase; margin-bottom:4px;">Clinical Instructions & Notes for Reception/Ward</div>
                        <div style="font-size:12.5px; color:#334155; white-space:pre-wrap;">${sanitizeHtml(a.clinical_notes)}</div>
                    </div>
                    ` : ''}

                    <!-- Signatures -->
                    <div style="display:flex; justify-content:space-between; margin-top:35px; padding-top:10px; font-size:11.5px; color:#475569;">
                        <div>
                            <div>Prepared by: <strong>${sanitizeHtml(a.doctor_name || 'Consultant')}</strong></div>
                            <div style="font-size:10.5px; color:#94a3b8;">Doctor Signature & Stamp</div>
                        </div>
                        <div style="text-align:right;">
                            <div>IPD Reception Admission Counter</div>
                            <div style="font-size:10.5px; color:#94a3b8;">Admitting Officer Signature</div>
                        </div>
                    </div>
                </div>
            `;
        } else {
            slipBody.innerHTML = `<div style="text-align:center; padding:20px; color:#dc2626;">Failed to load advice: ${data.message}</div>`;
        }
    } catch (e) {
        slipBody.innerHTML = `<div style="text-align:center; padding:20px; color:#dc2626;">Network error: ${e.message}</div>`;
    }
}

function printAdmissionAdviceSlip() {
    const area = document.getElementById('printAdviceSlipArea');
    if (!area) return;

    const printWin = window.open('', '_blank', 'width=800,height=700');
    if (!printWin) {
        alert("Pop-up blocked. Please allow pop-ups to print the admission advice slip.");
        return;
    }

    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Doctor Admission Advice Slip</title>
            <style>
                @page { size: portrait; margin: 15mm; }
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 12px; margin: 0; color: #0f172a; }
            </style>
        </head>
        <body onload="window.print(); window.close();">
            ${area.innerHTML}
        </body>
        </html>
    `);
    printWin.document.close();
}

async function cancelAdmissionAdvice(adviceNumber) {
    const reason = prompt(`Enter reason for cancelling Admission Advice ${adviceNumber}:`);
    if (reason === null) return;
    if (!reason.trim()) {
        alert("Cancellation reason is required.");
        return;
    }

    try {
        const res = await fetch(`/api/doctor/admission-advices/${adviceNumber}/cancel`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason: reason.trim() })
        });
        const data = await res.json();
        if (data.success) {
            showToast(`Admission Advice ${adviceNumber} cancelled.`, 'info');
            loadDoctorAdmissionAdvices();
        } else {
            showToast(`Failed to cancel: ${data.message}`, 'error');
        }
    } catch (e) {
        showToast(`Server error: ${e.message}`, 'error');
    }
}

