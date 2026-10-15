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
function switchTab(viewId) {
    document.querySelectorAll('.tab-view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-tab-btn').forEach(b => b.classList.remove('active'));

    const targetView = document.getElementById(viewId);
    if (targetView) targetView.classList.add('active');

    const btn = Array.from(document.querySelectorAll('.nav-tab-btn')).find(b => b.getAttribute('onclick')?.includes(viewId));
    if (btn) btn.classList.add('active');

    // Trigger data fetch based on tab
    if (viewId === 'dashboardView') loadDashboardStats(currentDashboardDate);
    else if (viewId === 'opdQueueView') loadOpdPatients();
    else if (viewId === 'ipdPatientsView') loadIpdPatients();
    else if (viewId === 'consultationsView') { initConsultationFilters().then(() => loadConsultations()); }
    else if (viewId === 'prescriptionsView') { initPrescriptionFilters().then(() => loadPrescriptions()); }
    else if (viewId === 'nursingRequestsView') loadDoctorNursingRequests();
    else if (viewId === 'followUpsView') { initFollowUpFilters().then(() => loadFollowUps()); }
    else if (viewId === 'reportsView') { initDoctorReportFilters().then(() => loadDoctorReports()); }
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

async function loadDashboardStats(targetDate = null) {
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

        // Update dashboard date display banner
        const displayEl = document.getElementById('dashboardDateDisplay');
        if (displayEl) {
            if (selectedDate === todayStr) {
                displayEl.innerHTML = `<span style="color:#16a34a; font-weight:700;"><i class="fas fa-calendar-check"></i> Today (${formatDisplayDate(selectedDate)})</span>`;
            } else {
                displayEl.innerHTML = `<span style="color:#0284c7; font-weight:700;"><i class="fas fa-history"></i> Historical: ${formatDisplayDate(selectedDate)}</span>`;
            }
        }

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
    } else if (preset === 'Custom Date Range') {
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
            if (countBadge) {
                const count = data.patients.length;
                countBadge.innerText = `Showing ${count} patient${count === 1 ? '' : 's'}`;
            }
            tbody.innerHTML = data.patients.map(p => `
                <tr>
                    <td><strong>${p.opd_number}</strong></td>
                    <td>${p.uhid}</td>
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
            if (countBadge) countBadge.innerText = 'Showing 0 patients';
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#64748b; padding:20px;">No OPD patients found matching filter</td></tr>';
        }
    } catch (e) {
        if (e.name === 'AbortError') return;
        console.error("Load OPD Patients Error:", e);
        if (countBadge) countBadge.innerText = 'Showing 0 patients';
        tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; color:#dc2626; padding:20px;"><i class="fas fa-exclamation-circle" style="margin-right:6px;"></i> Failed to load OPD patients: ${e.message || 'Server error'}</td></tr>`;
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

        initModuleDateFilter('ipdDatePreset', 'ipdFromDate', 'ipdToDate');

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
    const preset = document.getElementById('ipdDatePreset')?.value || 'Today';
    const bounds = calculateDatePresetBounds(preset);
    const fromEl = document.getElementById('ipdFromDate');
    const toEl = document.getElementById('ipdToDate');
    if (preset !== 'Custom Date Range') {
        if (fromEl) fromEl.value = bounds.from;
        if (toEl) toEl.value = bounds.to;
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

    if (searchInput) searchInput.value = '';
    if (deptSelect) deptSelect.value = '';
    resetModuleDateFilter('ipdDatePreset', 'ipdFromDate', 'ipdToDate');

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

    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:18px; color:#64748b;"><i class="fas fa-spinner fa-spin" style="color:#16a34a; margin-right:6px;"></i> Loading IPD patients...</td></tr>';

    const search = document.getElementById('ipdSearchInput')?.value?.trim() || '';
    const deptId = document.getElementById('ipdDeptFilter')?.value || '';
    const ward = document.getElementById('ipdWardFilter')?.value || '';
    const preset = document.getElementById('ipdDatePreset')?.value || 'Today';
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
        tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; color:#dc2626; padding:20px;"><i class="fas fa-exclamation-triangle" style="margin-right:6px;"></i> Invalid Date Range: From Date cannot be later than To Date</td></tr>';
        if (countBadge) countBadge.innerText = 'Showing 0 patients';
        return;
    }

    try {
        let url = `/api/doctor/patients/ipd?status=Admitted&limit=200`;
        if (search) url += `&search=${encodeURIComponent(search)}`;
        if (deptId) url += `&department_id=${encodeURIComponent(deptId)}`;
        if (ward) url += `&ward=${encodeURIComponent(ward)}`;
        if (preset) url += `&date_preset=${encodeURIComponent(preset)}`;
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
            if (countBadge) countBadge.innerText = 'Showing 0 patients';
            const hasFilter = search || deptId || ward || preset || fromDate || toDate;
            tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; color:#64748b; padding:20px;">${hasFilter ? 'No patients found for the selected filters.' : 'No admitted patients found'}</td></tr>`;
        }
    } catch (e) {
        if (e.name === 'AbortError') return;
        console.error("Load IPD Patients Error:", e);
        if (countBadge) countBadge.innerText = 'Showing 0 patients';
        tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; color:#dc2626; padding:20px;"><i class="fas fa-exclamation-circle" style="margin-right:6px;"></i> Failed to load IPD patients: ${e.message || 'Server error'}</td></tr>`;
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

let conSearchDebounceTimer = null;
let conFiltersInitialized = false;

async function initConsultationFilters() {
    if (conFiltersInitialized) return;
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

        const deptSelect = document.getElementById('conDeptFilter');
        if (deptSelect) {
            deptSelect.innerHTML = '<option value="">All Departments</option>' +
                departments.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
            deptSelect.value = '';
        }

        await loadConsultationWardsForDept('');

        initModuleDateFilter('conDatePreset', 'conFromDate', 'conToDate');

        conFiltersInitialized = true;
    } catch (e) {
        console.error("Init Consultation Filters Error:", e);
    }
}

async function loadConsultationWardsForDept(departmentId, preserveWard = '') {
    const wardSelect = document.getElementById('conWardFilter');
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
        console.error("Load Consultation Wards Error:", e);
        wardSelect.innerHTML = '<option value="">All Wards</option>';
        wardSelect.value = '';
    }
}

async function onConDeptChange() {
    const deptSelect = document.getElementById('conDeptFilter');
    const wardSelect = document.getElementById('conWardFilter');
    const selectedDept = deptSelect ? deptSelect.value : '';
    const prevWard = wardSelect ? wardSelect.value : '';

    await loadConsultationWardsForDept(selectedDept, prevWard);
    await loadConsultations();
}

function onConWardChange() {
    loadConsultations();
}

function onConSearchInput() {
    if (conSearchDebounceTimer) clearTimeout(conSearchDebounceTimer);
    conSearchDebounceTimer = setTimeout(() => {
        loadConsultations();
    }, 250);
}

function onConDatePresetChange() {
    const preset = document.getElementById('conDatePreset')?.value || 'Today';
    const bounds = calculateDatePresetBounds(preset);
    const fromEl = document.getElementById('conFromDate');
    const toEl = document.getElementById('conToDate');
    if (preset !== 'Custom Date Range') {
        if (fromEl) fromEl.value = bounds.from;
        if (toEl) toEl.value = bounds.to;
    }
    loadConsultations();
}

function onConCustomDateChange() {
    const presetEl = document.getElementById('conDatePreset');
    if (presetEl) presetEl.value = 'Custom Date Range';
    loadConsultations();
}

async function resetConsultationFilters() {
    const searchInput = document.getElementById('conSearchInput');
    const deptSelect = document.getElementById('conDeptFilter');
    const wardSelect = document.getElementById('conWardFilter');

    if (searchInput) searchInput.value = '';
    if (deptSelect) deptSelect.value = '';
    resetModuleDateFilter('conDatePreset', 'conFromDate', 'conToDate');

    await loadConsultationWardsForDept('', '');

    await loadConsultations();
}

async function loadConsultations() {
    const tbody = document.getElementById('consultationsTableBody');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;">Loading consultations...</td></tr>';

    const search = document.getElementById('conSearchInput')?.value?.trim() || '';
    const dept = document.getElementById('conDeptFilter')?.value || '';
    const ward = document.getElementById('conWardFilter')?.value || '';
    const preset = document.getElementById('conDatePreset')?.value || 'Today';
    let fromDate = document.getElementById('conFromDate')?.value || '';
    let toDate = document.getElementById('conToDate')?.value || '';
    const countBadge = document.getElementById('conRecordCount');

    if ((!fromDate || !toDate) && preset === 'Today') {
        const td = getHospitalLocalDate(new Date());
        if (!fromDate) fromDate = td;
        if (!toDate) toDate = td;
    }

    if (fromDate && toDate && fromDate > toDate) {
        tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; color:#dc2626; padding:20px;"><i class="fas fa-exclamation-triangle" style="margin-right:6px;"></i> Invalid Date Range: From Date cannot be later than To Date</td></tr>';
        if (countBadge) countBadge.innerText = 'Showing 0 consultations';
        return;
    }

    try {
        let url = `/api/doctor/consultations?limit=100`;
        if (search) url += `&search=${encodeURIComponent(search)}`;
        if (dept) url += `&department_id=${encodeURIComponent(dept)}`;
        if (ward) url += `&ward=${encodeURIComponent(ward)}`;
        if (preset) url += `&date_preset=${encodeURIComponent(preset)}`;
        if (fromDate) url += `&from_date=${encodeURIComponent(fromDate)}`;
        if (toDate) url += `&to_date=${encodeURIComponent(toDate)}`;

        const res = await fetch(url);
        const data = await res.json();

        if (data.success && data.consultations && data.consultations.length > 0) {
            if (countBadge) {
                const count = data.consultations.length;
                countBadge.innerText = `Showing ${count} consultation${count === 1 ? '' : 's'}`;
            }
            tbody.innerHTML = data.consultations.map(c => `
                <tr>
                    <td><strong>${c.consultation_no}</strong></td>
                    <td>${formatDisplayDateTime(c.consultation_date, c.consultation_time)}</td>
                    <td>${c.patient_name}</td>
                    <td>${c.uhid}</td>
                    <td><span class="badge badge-info">${c.patient_type || 'OPD'}</span></td>
                    <td><strong>${c.diagnosis_description || '--'}</strong></td>
                    <td>${c.chief_complaint ? (c.chief_complaint.substring(0, 30) + (c.chief_complaint.length > 30 ? '...' : '')) : '--'}</td>
                    <td>${c.treatment_plan ? (c.treatment_plan.substring(0, 30) + (c.treatment_plan.length > 30 ? '...' : '')) : '--'}</td>
                    <td>${c.doctor_name || '--'}</td>
                    <td><span class="badge badge-success">${c.status}</span></td>
                    <td>
                        <button class="btn-action btn-secondary" style="padding:2px 6px; font-size:11px;" onclick="window.print()"><i class="fas fa-print"></i></button>
                    </td>
                </tr>
            `).join('');
        } else {
            if (countBadge) countBadge.innerText = 'Showing 0 consultations';
            tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; color:#64748b; padding:20px;">No consultations recorded yet</td></tr>';
        }
    } catch (e) {
        console.error("Load Consultations Error:", e);
        if (countBadge) countBadge.innerText = 'Showing 0 consultations';
        tbody.innerHTML = `<tr><td colspan="11" style="text-align:center; color:#dc2626; padding:20px;">Failed to load consultations: ${e.message}</td></tr>`;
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
    initOpdFilters().then(() => loadOpdPatients());
    initIpdFilters().then(() => loadIpdPatients());
    initConsultationFilters();
    initPrescriptionFilters();
    initFollowUpFilters();
    initDoctorReportFilters();
    updateDoctorReportHeaders();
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
