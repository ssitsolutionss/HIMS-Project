/**
 * MGU HOSPITAL HIMS - PHARMACY MANAGEMENT SYSTEM
 * Frontend application logic, Chart.js visualizations, POS Fast Billing,
 * Medicine Master, Purchases, Inventory, Reports, and Modals.
 */

let chartInstances = {};
let posSelectedItems = [];
let posCurrentSearchResults = [];
let posSearchSelectedIndex = -1;
let debounceTimer = null;
let currentMedPage = 1;

// 1. Initialization on DOM Loaded
document.addEventListener('DOMContentLoaded', () => {
    initClock();
    checkUserAuth();
    initPharmacyNavbar();
    setupFlatpickr();
    initPharmacyDashboard();

    // Check URL query / hash / sessionStorage for view navigation on page load
    const urlParams = new URLSearchParams(window.location.search);
    const savedWorkspace = sessionStorage.getItem('hims_pharmacy_workspace');
    if (urlParams.get('view') === 'admissions' || window.location.hash === '#admissions' || (!urlParams.get('view') && savedWorkspace === 'admissions')) {
        openCurrentAdmissionsView();
    } else if (urlParams.get('view') === 'orders' || window.location.hash === '#orders' || (!urlParams.get('view') && savedWorkspace === 'orders')) {
        const savedOrderTab = sessionStorage.getItem('hims_pharmacy_orders_tab') || 'ALL';
        openMedicineOrdersView(savedOrderTab);
    } else if (urlParams.get('view') === 'prescriptions' || window.location.hash === '#prescriptions' || (!urlParams.get('view') && savedWorkspace === 'prescriptions')) {
        openPrescriptionsView();
    }

    // Restore open modals
    try {
        const savedModals = JSON.parse(sessionStorage.getItem('hims_pharmacy_modals') || '[]');
        if (Array.isArray(savedModals)) {
            savedModals.forEach(mId => {
                if (document.getElementById(mId)) openModal(mId);
            });
        }
    } catch(e) {}
});

// Handle browser back and forward navigation seamlessly
window.addEventListener('popstate', () => {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('view') === 'admissions' || window.location.hash === '#admissions') {
        openCurrentAdmissionsView();
    } else if (urlParams.get('view') === 'orders' || window.location.hash === '#orders') {
        openMedicineOrdersView();
    } else if (urlParams.get('view') === 'prescriptions' || window.location.hash === '#prescriptions') {
        openPrescriptionsView();
    } else {
        showDashboardView();
    }
});

function initClock() {
    function update() {
        const now = new Date();
        const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
        const timeStr = now.toLocaleTimeString('en-US');
        const el = document.getElementById('headerClock');
        if (el) el.innerHTML = `<i class="far fa-clock"></i> ${dateStr}, ${timeStr}`;
        const fEl = document.getElementById('footerDateTime');
        if (fEl) fEl.innerHTML = `<i class="far fa-calendar-alt"></i> ${dateStr} | Day: ${now.toLocaleDateString('en-US', { weekday: 'long' })}`;
    }
    update();
    setInterval(update, 1000);
}

async function checkUserAuth() {
    try {
        const userStr = localStorage.getItem('himsUser');
        if (userStr) {
            const user = JSON.parse(userStr);
            const nameEl = document.getElementById('currentUsername');
            if (nameEl) {
                const locLabel = Number(user.location_id) === 2 ? 'Location 2 (DUMMY)' : 'Location 1 (REAL)';
                nameEl.innerText = `${(user.name || user.username || 'PHARMACIST').toUpperCase()} [${locLabel}]`;
            }
        }
        const res = await fetch('/api/user/permissions');
        if (res.status === 401) {
            localStorage.removeItem('himsUser');
            window.location.href = '/login.html';
            return;
        }
        const data = await res.json();
        if (data && data.success && data.user) {
            localStorage.setItem('himsUser', JSON.stringify(data.user));
            const nameEl = document.getElementById('currentUsername');
            if (nameEl) {
                const locLabel = Number(data.user.location_id) === 2 ? 'Location 2 (DUMMY)' : 'Location 1 (REAL)';
                nameEl.innerText = `${(data.user.username || 'PHARMACIST').toUpperCase()} [${locLabel}]`;
            }
        }
    } catch (e) {}
}

async function logout() {
    try { await fetch('/api/logout', { method: 'POST' }); } catch (e) {}
    localStorage.removeItem('himsUser');
    window.location.href = '/login.html';
}

function setupFlatpickr() {
    const todayStr = getLocalDateStr();
    if (window.flatpickr) {
        flatpickr("#dashCustomStart", { dateFormat: "Y-m-d", defaultDate: todayStr });
        flatpickr("#dashCustomEnd", { dateFormat: "Y-m-d", defaultDate: todayStr });
        flatpickr("#salesStartDate", { dateFormat: "Y-m-d" });
        flatpickr("#salesEndDate", { dateFormat: "Y-m-d" });
        flatpickr("#repStartDate", { dateFormat: "Y-m-d" });
        flatpickr("#repEndDate", { dateFormat: "Y-m-d" });
    }
}

/**
 * 1.1 Responsive Pharmacy Header & Navigation Bar Initialization
 * Manages fixed dropdown portal positioning, horizontal scroll controls,
 * and edge collision handling to prevent text wrapping and clipping.
 */
function initPharmacyNavbar() {
    const topMenuBar = document.getElementById('topMenuBar') || document.querySelector('.top-menu-bar');
    const scrollLeftBtn = document.getElementById('navScrollLeft');
    const scrollRightBtn = document.getElementById('navScrollRight');
    if (!topMenuBar) return;

    // Helper: update scroll buttons visibility and disabled state
    function updateScrollControls() {
        if (!scrollLeftBtn || !scrollRightBtn) return;
        const maxScroll = topMenuBar.scrollWidth - topMenuBar.clientWidth;
        if (maxScroll > 3) {
            scrollLeftBtn.style.display = 'inline-flex';
            scrollRightBtn.style.display = 'inline-flex';
            scrollLeftBtn.disabled = topMenuBar.scrollLeft <= 2;
            scrollRightBtn.disabled = topMenuBar.scrollLeft >= maxScroll - 2;
            scrollLeftBtn.classList.toggle('disabled', topMenuBar.scrollLeft <= 2);
            scrollRightBtn.classList.toggle('disabled', topMenuBar.scrollLeft >= maxScroll - 2);
        } else {
            scrollLeftBtn.style.display = 'none';
            scrollRightBtn.style.display = 'none';
        }
    }

    // Helper: position dropdown-menu relative to its .nav-item
    function positionDropdown(navItem) {
        const dropdown = navItem.querySelector('.dropdown-menu');
        if (!dropdown) return;

        const rect = navItem.getBoundingClientRect();
        dropdown.style.position = 'fixed';
        dropdown.style.top = Math.round(rect.bottom) + 'px';

        // Auto-detect width
        const prevDisplay = dropdown.style.display;
        dropdown.style.display = 'block';
        dropdown.style.visibility = 'hidden';
        const dropdownWidth = dropdown.offsetWidth || 215;
        dropdown.style.display = prevDisplay;
        dropdown.style.visibility = '';

        // Prevent overflowing viewport on the right or left
        const viewportWidth = window.innerWidth;
        let leftPos = rect.left;
        if (leftPos + dropdownWidth > viewportWidth - 8) {
            leftPos = Math.max(8, viewportWidth - dropdownWidth - 8);
        }
        dropdown.style.left = Math.round(leftPos) + 'px';
    }

    // Setup hover and focus on all nav-items with dropdowns
    const navItems = topMenuBar.querySelectorAll('.nav-item');
    navItems.forEach(item => {
        const dropdown = item.querySelector('.dropdown-menu');
        if (dropdown) {
            item.addEventListener('mouseenter', () => positionDropdown(item));
            item.addEventListener('focusin', () => positionDropdown(item));
        }
    });

    // Scroll buttons click handlers
    if (scrollLeftBtn) {
        scrollLeftBtn.addEventListener('click', () => {
            topMenuBar.scrollBy({ left: -220, behavior: 'smooth' });
            setTimeout(updateScrollControls, 250);
        });
    }

    if (scrollRightBtn) {
        scrollRightBtn.addEventListener('click', () => {
            topMenuBar.scrollBy({ left: 220, behavior: 'smooth' });
            setTimeout(updateScrollControls, 250);
        });
    }

    // Translate vertical wheel scroll to horizontal scroll over the nav bar
    topMenuBar.addEventListener('wheel', (e) => {
        if (e.deltaY !== 0) {
            e.preventDefault();
            topMenuBar.scrollLeft += e.deltaY;
            updateScrollControls();
            const activeHover = topMenuBar.querySelector('.nav-item:hover');
            if (activeHover) positionDropdown(activeHover);
        }
    }, { passive: false });

    // Scroll listener on nav bar
    topMenuBar.addEventListener('scroll', () => {
        updateScrollControls();
        const activeHover = topMenuBar.querySelector('.nav-item:hover');
        if (activeHover) positionDropdown(activeHover);
    });

    // Resize listener
    window.addEventListener('resize', () => {
        updateScrollControls();
        const activeHover = topMenuBar.querySelector('.nav-item:hover');
        if (activeHover) positionDropdown(activeHover);
    });

    // Initial check
    setTimeout(updateScrollControls, 100);
}

// =========================================================================
// 2. DASHBOARD & CHARTS
// =========================================================================

let currentDashboardStatsReqId = 0;
let currentDashboardChartsReqId = 0;

// Helper to format date in YYYY-MM-DD using local timezone (never UTC)
function getLocalDateStr(d = new Date()) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

// Set date on input and flatpickr instance if attached
function setDashboardDateInput(id, dateStr) {
    const el = document.getElementById(id);
    if (!el) return;
    if (el._flatpickr) {
        el._flatpickr.setDate(dateStr, false);
    } else {
        el.value = dateStr;
    }
}

// Compute exact inclusive [startDate, endDate] for each quick filter
function calculateDashboardFilterDates(filter) {
    const now = new Date();
    const todayStr = getLocalDateStr(now);

    switch (filter) {
        case 'today':
            return { startDate: todayStr, endDate: todayStr };

        case 'yesterday': {
            const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
            const yStr = getLocalDateStr(y);
            return { startDate: yStr, endDate: yStr };
        }

        case '7days': {
            // Today minus 6 days to Today (7 days inclusive)
            const d7 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
            return { startDate: getLocalDateStr(d7), endDate: todayStr };
        }

        case '30days': {
            // Today minus 29 days to Today (30 days inclusive)
            const d30 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
            return { startDate: getLocalDateStr(d30), endDate: todayStr };
        }

        case 'this_month': {
            // First day of current month to Today's date
            const firstOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
            return { startDate: getLocalDateStr(firstOfCurrentMonth), endDate: todayStr };
        }

        case 'last_month': {
            // First day of previous month to Last day of previous month
            // Properly handles month/year rollbacks (e.g. in January now.getMonth() - 1 is December of previous year)
            const firstOfPrevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            const lastOfPrevMonth = new Date(now.getFullYear(), now.getMonth(), 0);
            return { startDate: getLocalDateStr(firstOfPrevMonth), endDate: getLocalDateStr(lastOfPrevMonth) };
        }

        default:
            return { startDate: todayStr, endDate: todayStr };
    }
}

function initPharmacyDashboard() {
    const { startDate, endDate } = calculateDashboardFilterDates('today');
    setDashboardDateInput('dashCustomStart', startDate);
    setDashboardDateInput('dashCustomEnd', endDate);

    document.querySelectorAll('.filter-toolbar .filter-btn').forEach(b => b.classList.remove('active'));
    const todayBtn = document.querySelector('.filter-toolbar .filter-btn[data-filter="today"]');
    if (todayBtn) todayBtn.classList.add('active');

    loadDashboardStats('today', startDate, endDate);
    loadDashboardCharts('today', startDate, endDate);
}

function applyDashboardFilter(filter, btn) {
    const { startDate, endDate } = calculateDashboardFilterDates(filter);

    // Update From and To date fields immediately
    setDashboardDateInput('dashCustomStart', startDate);
    setDashboardDateInput('dashCustomEnd', endDate);

    // Highlight selected button
    document.querySelectorAll('.filter-toolbar .filter-btn').forEach(b => b.classList.remove('active'));
    if (btn) {
        btn.classList.add('active');
    } else {
        const targetBtn = document.querySelector(`.filter-toolbar .filter-btn[data-filter="${filter}"]`);
        if (targetBtn) targetBtn.classList.add('active');
    }

    // Automatically refresh stats and charts immediately without page reload
    loadDashboardStats(filter, startDate, endDate);
    loadDashboardCharts(filter, startDate, endDate);
}

function applyDashboardCustomFilter() {
    const s = document.getElementById('dashCustomStart').value;
    const e = document.getElementById('dashCustomEnd').value;
    if (!s || !e) return alert('Please select both start and end dates.');
    if (s > e) return alert('Start date cannot be after end date.');

    document.querySelectorAll('.filter-toolbar .filter-btn').forEach(b => b.classList.remove('active'));
    loadDashboardStats('custom', s, e);
    loadDashboardCharts('custom', s, e);
}

async function loadDashboardStats(filter = 'today', startDate = '', endDate = '') {
    const reqId = ++currentDashboardStatsReqId;
    try {
        let url = `/api/pharmacy/dashboard/stats?filter=${filter}`;
        if (startDate && endDate) url += `&startDate=${startDate}&endDate=${endDate}`;

        const res = await fetch(url);
        const data = await res.json();
        if (reqId !== currentDashboardStatsReqId) return; // Ignore stale request
        if (!data.success) return console.error(data.message);

        const s = data.stats;
        document.getElementById('statTotalMedicines').innerText = s.totalMedicines;
        document.getElementById('statStockValue').innerText = Number(s.totalStockValue).toLocaleString('en-IN');
        document.getElementById('statPeriodPurchases').innerText = Number(s.periodPurchases).toLocaleString('en-IN');
        document.getElementById('statPeriodSales').innerText = Number(s.periodSales).toLocaleString('en-IN');
        document.getElementById('statPeriodCollections').innerText = Number(s.periodCollections).toLocaleString('en-IN');
        document.getElementById('statPeriodReturns').innerText = Number(s.periodReturns).toLocaleString('en-IN');
        document.getElementById('statLowStock').innerText = s.lowStockCount;
        document.getElementById('statExpiring').innerText = s.expiringCount;
        document.getElementById('statExpired').innerText = s.expiredCount;
        document.getElementById('statSupplierDues').innerText = Number(s.pendingSupplierPayments).toLocaleString('en-IN');
        document.getElementById('statPatientDue').innerText = Number(s.patientOutstanding).toLocaleString('en-IN');
        document.getElementById('statOpdIssues').innerText = s.opdIssues;
        document.getElementById('statIpdIssues').innerText = s.ipdIssues;
    } catch (e) {
        if (reqId === currentDashboardStatsReqId) {
            console.error("Failed to load dashboard stats", e);
        }
    }
}

async function loadDashboardCharts(filter = 'today', startDate = '', endDate = '') {
    const reqId = ++currentDashboardChartsReqId;
    try {
        let url = `/api/pharmacy/dashboard/charts`;
        const params = new URLSearchParams();
        if (filter) params.append('filter', filter);
        if (startDate && endDate) {
            params.append('startDate', startDate);
            params.append('endDate', endDate);
        }
        const qs = params.toString();
        if (qs) url += `?${qs}`;

        const res = await fetch(url);
        const data = await res.json();
        if (reqId !== currentDashboardChartsReqId) return; // Ignore stale request
        if (!data.success) return console.error(data.message);

        const ch = data.charts;

        // 1. Daily Sales Line Chart
        const dailyLabels = ch.dailySales.length ? ch.dailySales.map(r => r.date) : (startDate ? [startDate] : ['Today']);
        const dailyData = ch.dailySales.length ? ch.dailySales.map(r => r.amount) : [0];

        renderChart('chartDailySales', 'line', {
            labels: dailyLabels,
            datasets: [{
                label: 'Sales (₹)',
                data: dailyData,
                borderColor: '#1c72b8',
                backgroundColor: 'rgba(28, 114, 184, 0.1)',
                tension: 0.3,
                fill: true
            }]
        });

        // 2. Monthly Sales Bar Chart
        const monthlyLabels = ch.monthlySales.length ? ch.monthlySales.map(r => r.month) : (startDate ? [startDate.substring(0, 7)] : ['Current']);
        const monthlyData = ch.monthlySales.length ? ch.monthlySales.map(r => r.amount) : [0];

        renderChart('chartMonthlySales', 'bar', {
            labels: monthlyLabels,
            datasets: [{
                label: 'Monthly Sales (₹)',
                data: monthlyData,
                backgroundColor: '#2e7d32'
            }]
        });

        // 3. Purchase vs Sales
        const allMonths = Array.from(new Set([...ch.monthlyPurchases.map(r => r.month), ...ch.monthlySales.map(r => r.month)])).sort();
        const purchMap = Object.fromEntries(ch.monthlyPurchases.map(r => [r.month, r.amount]));
        const salesMap = Object.fromEntries(ch.monthlySales.map(r => [r.month, r.amount]));

        renderChart('chartPurchaseVsSales', 'bar', {
            labels: allMonths.length ? allMonths : ['Current'],
            datasets: [
                { label: 'Purchases (₹)', data: allMonths.length ? allMonths.map(m => purchMap[m] || 0) : [0], backgroundColor: '#7c3aed' },
                { label: 'Sales (₹)', data: allMonths.length ? allMonths.map(m => salesMap[m] || 0) : [0], backgroundColor: '#1c72b8' }
            ]
        });

        // 4. Category Stock Doughnut
        renderChart('chartCategoryStock', 'doughnut', {
            labels: ch.categoryStock.map(r => r.category_name),
            datasets: [{
                data: ch.categoryStock.map(r => r.valuation),
                backgroundColor: ['#1c72b8', '#2e7d32', '#f57c00', '#d32f2f', '#7c3aed', '#0d9488', '#ea580c', '#0284c7']
            }]
        });

        // 5. Fast Moving Horizontal Bar
        renderChart('chartFastMoving', 'bar', {
            indexAxis: 'y',
            labels: ch.fastMoving.map(r => r.medicine_name),
            datasets: [{
                label: 'Units Sold',
                data: ch.fastMoving.map(r => r.total_qty),
                backgroundColor: '#0d9488'
            }]
        });

        // 6. Slow Moving Bar
        renderChart('chartSlowMoving', 'bar', {
            indexAxis: 'y',
            labels: ch.slowMoving.map(r => r.name),
            datasets: [{
                label: 'Stock Available',
                data: ch.slowMoving.map(r => r.available_stock),
                backgroundColor: '#f57c00'
            }]
        });

        // 7. Expiry Risk Bar
        renderChart('chartExpiryRisk', 'bar', {
            labels: ch.expiryRisk.map(r => r.risk_bucket),
            datasets: [{
                label: 'Stock Value at Risk (₹)',
                data: ch.expiryRisk.map(r => r.stock_value),
                backgroundColor: ['#d32f2f', '#f97316', '#eab308', '#22c55e']
            }]
        });

        // 8. Payment Modes Pie
        renderChart('chartPaymentModes', 'pie', {
            labels: ch.paymentModes.map(r => r.payment_mode),
            datasets: [{
                data: ch.paymentModes.map(r => r.total_amount),
                backgroundColor: ['#22c55e', '#3b82f6', '#f59e0b', '#8b5cf6']
            }]
        });

        // 9. Department Consumption Bar
        renderChart('chartDeptConsumption', 'bar', {
            labels: ch.deptConsumption.map(r => r.dept),
            datasets: [{
                label: 'Dispensed (₹)',
                data: ch.deptConsumption.map(r => r.total_amount),
                backgroundColor: '#104c7e'
            }]
        });

        // 10. OPD vs IPD Pie
        renderChart('chartOpdIpd', 'pie', {
            labels: ch.opdIpdComparison.map(r => r.patient_type),
            datasets: [{
                data: ch.opdIpdComparison.map(r => r.total_amount),
                backgroundColor: ['#0284c7', '#16a34a', '#f59e0b', '#dc2626']
            }]
        });

    } catch (e) {
        console.error("Failed to load dashboard charts", e);
    }
}

function renderChart(canvasId, type, data, options = {}) {
    const ctx = document.getElementById(canvasId);
    if (!ctx) return;

    if (chartInstances[canvasId]) {
        chartInstances[canvasId].destroy();
    }

    const defaultOptions = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: {
                position: type === 'doughnut' || type === 'pie' ? 'right' : 'top',
                labels: { boxWidth: 12, font: { size: 11 } }
            }
        }
    };

    chartInstances[canvasId] = new Chart(ctx, {
        type: type,
        data: data,
        options: { ...defaultOptions, ...options }
    });
}

function showDashboardView() {
    closeAllModals();
    try { sessionStorage.setItem('hims_pharmacy_workspace', 'dashboard'); } catch(e) {}
    const dash = document.getElementById('dashboardWorkspace');
    const ord = document.getElementById('ordersWorkspace');
    const adm = document.getElementById('admissionsWorkspace');
    const rx = document.getElementById('prescriptionsWorkspace');
    if (dash) dash.style.display = 'flex';
    if (ord) ord.style.display = 'none';
    if (adm) adm.style.display = 'none';
    if (rx) rx.style.display = 'none';

    // Clear URL view param if set without reloading
    const url = new URL(window.location);
    if (url.searchParams.has('view')) {
        url.searchParams.delete('view');
        window.history.pushState({}, '', url.pathname + (url.search ? url.search : ''));
    }

    document.querySelectorAll('.top-menu-bar .nav-item').forEach(el => el.classList.remove('active'));
    const firstNav = document.querySelector('.top-menu-bar .nav-item');
    if (firstNav) firstNav.classList.add('active');

    loadDashboardStats('today');
}

// =========================================================================
// 3. FAST POS BILLING SYSTEM
// =========================================================================

let posPaidAmountManuallyEdited = false;

function onPosPaidAmtInput() {
    posPaidAmountManuallyEdited = true;
    recalcPOS();
}

function resetPosPaidAmtToFull() {
    posPaidAmountManuallyEdited = false;
    recalcPOS();
}

function onPOSPaidAmtKeyDown(e) {
    if (e.key === 'Enter') {
        e.preventDefault();
        recalcPOS();
        const balEl = document.getElementById('posBalAmt');
        if (balEl) {
            balEl.focus();
            balEl.select && balEl.select();
        }
        return;
    }
    if (e.key === 'Tab' && e.shiftKey) {
        e.preventDefault();
        const searchInput = document.getElementById('posMedicineSearchInput');
        if (searchInput) {
            searchInput.focus();
            searchInput.select && searchInput.select();
        }
        return;
    }
    if (e.key === 'Tab' && !e.shiftKey) {
        e.preventDefault();
        recalcPOS();
        const balEl = document.getElementById('posBalAmt');
        if (balEl) {
            balEl.focus();
            balEl.select && balEl.select();
        }
        return;
    }
}

function onPOSBalAmtKeyDown(e) {
    if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
        e.preventDefault();
        const saveBtn = document.getElementById('btnSaveInvoice');
        if (saveBtn) {
            saveBtn.focus();
        }
        return;
    }
    if (e.key === 'Tab' && e.shiftKey) {
        e.preventDefault();
        const paidEl = document.getElementById('posPaidAmt');
        if (paidEl) {
            paidEl.focus();
            paidEl.select && paidEl.select();
        }
        return;
    }
}

function onPOSSaveBtnKeyDown(e) {
    if (e.key === 'Enter') {
        e.preventDefault();
        saveAndPrintInvoice();
        return;
    }
    if (e.key === 'Tab' && e.shiftKey) {
        e.preventDefault();
        const balEl = document.getElementById('posBalAmt');
        if (balEl) {
            balEl.focus();
        }
        return;
    }
}

function openFastBillingModal() {
    openModal('billingModal');
    clearPOSForm();
    searchMedicinesForBilling();
    setTimeout(() => {
        const searchInput = document.getElementById('posMedicineSearchInput');
        if (searchInput) {
            searchInput.focus();
            searchInput.select();
        }
    }, 100);
}

function onPatientTypeChange() {
    const type = document.getElementById('posPatientType').value;
    const ipdGroup = document.getElementById('posIpdWardGroup');
    if (type === 'IPD') {
        ipdGroup.style.display = 'flex';
    } else {
        ipdGroup.style.display = 'none';
    }
}

function onPaymentModeChange() {
    const mode = document.getElementById('posPaymentMode').value;
    const net = parseFloat(document.getElementById('posNetPayable').innerText) || 0;
    const paidInput = document.getElementById('posPaidAmt');
    if (mode === 'Credit') {
        paidInput.value = '0.00';
        posPaidAmountManuallyEdited = false;
    } else {
        if (!posPaidAmountManuallyEdited) {
            paidInput.value = net > 0 ? net.toFixed(2) : '0.00';
        }
    }
    recalcPOS();
}

async function searchHimsPatientForPOS() {
    const q = document.getElementById('posPatientSearchInput').value.trim();
    if (!q) return;

    try {
        const res = await fetch(`/api/pharmacy/patient/search?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (!data.success || !data.patients.length) {
            alert('No matching patient found in HIMS.');
            return;
        }

        const p = data.patients[0];
        document.getElementById('posUhid').value = p.uhid || '';
        document.getElementById('posPatientName').value = p.patient_name || '';
        document.getElementById('posPatientPhone').value = p.phone || '';
        if (p.ipd_number) {
            document.getElementById('posPatientType').value = 'IPD';
            document.getElementById('posWardBed').value = `${p.ward || ''} - ${p.bed_number || ''}`;
            onPatientTypeChange();
        } else if (p.opd_number) {
            document.getElementById('posPatientType').value = 'OPD';
            onPatientTypeChange();
        }
    } catch (e) {
        console.error("Patient search error:", e);
    }
}

function debounceMedicineSearch() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(searchMedicinesForBilling, 250);
}

async function searchMedicinesForBilling() {
    const searchInput = document.getElementById('posMedicineSearchInput');
    const q = searchInput ? searchInput.value.trim() : '';
    try {
        const res = await fetch(`/api/pharmacy/medicines/search-for-billing?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        const tbody = document.getElementById('posSearchResultsBody');
        tbody.innerHTML = '';
        posCurrentSearchResults = (data.success && data.results) ? data.results : [];
        posSearchSelectedIndex = -1;

        if (!posCurrentSearchResults.length) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #94a3b8;">No matching active medicines in stock.</td></tr>';
            return;
        }

        posCurrentSearchResults.forEach((m, idx) => {
            const tr = document.createElement('tr');
            tr.id = `posSearchRow_${idx}`;
            tr.className = 'pos-search-result-row';
            tr.setAttribute('data-index', idx);
            tr.onclick = () => selectPOSSearchResult(idx);
            tr.onmouseenter = () => highlightPOSSearchResult(idx);
            tr.innerHTML = `
                <td><strong>${escapeHtml(m.name)}</strong><br><small style="color:#64748b;">${escapeHtml(m.generic_name || m.medicine_code)}</small></td>
                <td><span class="badge badge-info">${escapeHtml(m.batch_number)}</span></td>
                <td><small>${formatDateStr(m.expiry_date)}</small></td>
                <td><strong style="color:#166534;">${m.current_stock}</strong> ${escapeHtml(m.issue_unit)}</td>
                <td>₹${parseFloat(m.sale_rate_per_unit).toFixed(2)}</td>
                <td>
                    <button class="btn btn-primary" style="padding: 3px 8px; font-size: 11.5px;" onclick='event.stopPropagation(); selectPOSSearchResult(${idx});' tabindex="-1">
                        <i class="fas fa-cart-plus"></i> Add
                    </button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        console.error("Search medicines for billing failed", e);
    }
}

function updatePOSSearchHighlight() {
    const tbody = document.getElementById('posSearchResultsBody');
    if (!tbody) return;
    const rows = tbody.querySelectorAll('.pos-search-result-row');
    rows.forEach((row, idx) => {
        if (idx === posSearchSelectedIndex) {
            row.classList.add('pos-search-row-selected');
            ensurePOSRowVisible(row);
        } else {
            row.classList.remove('pos-search-row-selected');
        }
    });
}

function highlightPOSSearchResult(idx) {
    posSearchSelectedIndex = idx;
    updatePOSSearchHighlight();
}

function ensurePOSRowVisible(rowEl) {
    if (!rowEl) return;
    const container = rowEl.closest('.table-responsive');
    if (container) {
        const rowTop = rowEl.offsetTop;
        const rowHeight = rowEl.offsetHeight;
        const containerScroll = container.scrollTop;
        const containerHeight = container.clientHeight;

        if (rowTop < containerScroll) {
            container.scrollTop = rowTop;
        } else if (rowTop + rowHeight > containerScroll + containerHeight) {
            container.scrollTop = (rowTop + rowHeight) - containerHeight;
        }
    } else {
        rowEl.scrollIntoView({ block: 'nearest' });
    }
}

async function onPOSSearchKeyDown(e) {
    if (e.key === 'ArrowDown') {
        if (debounceTimer) {
            clearTimeout(debounceTimer);
            debounceTimer = null;
            await searchMedicinesForBilling();
        }
        if (posCurrentSearchResults.length > 0) {
            e.preventDefault();
            if (posSearchSelectedIndex < posCurrentSearchResults.length - 1) {
                posSearchSelectedIndex++;
            } else if (posSearchSelectedIndex === -1) {
                posSearchSelectedIndex = 0;
            }
            updatePOSSearchHighlight();
        }
    } else if (e.key === 'ArrowUp') {
        if (posCurrentSearchResults.length > 0) {
            e.preventDefault();
            if (posSearchSelectedIndex > 0) {
                posSearchSelectedIndex--;
                updatePOSSearchHighlight();
            } else if (posSearchSelectedIndex === 0) {
                posSearchSelectedIndex = -1;
                updatePOSSearchHighlight();
            }
        }
    } else if (e.key === 'Enter') {
        e.preventDefault();
        if (debounceTimer) {
            clearTimeout(debounceTimer);
            debounceTimer = null;
            await searchMedicinesForBilling();
        }
        const targetIdx = posSearchSelectedIndex >= 0 ? posSearchSelectedIndex : (posCurrentSearchResults.length > 0 ? 0 : -1);
        if (targetIdx >= 0 && targetIdx < posCurrentSearchResults.length) {
            selectPOSSearchResult(targetIdx);
        }
    } else if (e.key === 'Tab' && !e.shiftKey) {
        e.preventDefault();
        const paidInput = document.getElementById('posPaidAmt');
        if (paidInput) {
            paidInput.focus();
            paidInput.select && paidInput.select();
        }
    } else if (e.key === 'Escape') {
        if (posSearchSelectedIndex >= 0) {
            posSearchSelectedIndex = -1;
            updatePOSSearchHighlight();
        }
    }
}

function selectPOSSearchResult(index) {
    if (index < 0 || index >= posCurrentSearchResults.length) return;
    const med = posCurrentSearchResults[index];
    if (!med) return;
    addMedicineToPOS(med, true);
}

function addMedicineToPOS(med, autoFocusQty = true) {
    let targetIndex = -1;
    const existingIdx = posSelectedItems.findIndex(i => i.batch_id === med.batch_id);
    if (existingIdx !== -1) {
        const existing = posSelectedItems[existingIdx];
        if (existing.quantity + 1 > med.current_stock) {
            alert(`Cannot add more. Available stock for batch ${med.batch_number} is ${med.current_stock}.`);
            return;
        }
        existing.quantity += 1;
        targetIndex = existingIdx;
    } else {
        posSelectedItems.push({
            medicine_id: med.id,
            medicine_name: med.name,
            batch_id: med.batch_id,
            batch_number: med.batch_number,
            expiry_date: med.expiry_date,
            unit: med.issue_unit,
            rate: parseFloat(med.sale_rate_per_unit),
            mrp: parseFloat(med.mrp_per_unit),
            available_stock: med.current_stock,
            gst_rate: parseFloat(med.gst_rate) || 12.0,
            quantity: 1,
            discount_percent: 0
        });
        targetIndex = posSelectedItems.length - 1;
    }
    renderPOSSelectedItems(autoFocusQty ? targetIndex : -1, 'qty');
}

function renderPOSSelectedItems(focusIndex = -1, focusField = 'qty') {
    const tbody = document.getElementById('posSelectedItemsBody');
    tbody.innerHTML = '';
    document.getElementById('posItemCountBadge').innerText = `${posSelectedItems.length} Items`;

    if (!posSelectedItems.length) {
        tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; color: #94a3b8; padding: 20px;">No items added to invoice yet</td></tr>';
        recalcPOS();
        return;
    }

    posSelectedItems.forEach((item, index) => {
        const lineGross = item.quantity * item.rate;
        const lineDisc = (lineGross * (item.discount_percent / 100));
        const lineTaxable = lineGross - lineDisc;
        const lineTax = (lineTaxable * (item.gst_rate / 100));
        const lineTotal = lineTaxable + lineTax;

        const tr = document.createElement('tr');
        tr.id = `posSelectedRow_${index}`;
        tr.innerHTML = `
            <td>${index + 1}</td>
            <td><strong>${escapeHtml(item.medicine_name)}</strong></td>
            <td><small>${escapeHtml(item.batch_number)}</small></td>
            <td><small>${formatDateStr(item.expiry_date)}</small></td>
            <td>
                <input type="number" id="posItemQty_${index}" class="pos-item-qty-input" min="1" max="${item.available_stock}" value="${item.quantity}" 
                       style="width: 58px; padding: 3px 4px; text-align: center; border: 1px solid #cbd5e1; border-radius: 4px;"
                       oninput="onPOSQtyInput(${index}, this.value)"
                       onchange="onPOSQtyChange(${index}, this)"
                       onkeydown="onPOSQtyKeyDown(event, ${index})">
            </td>
            <td>₹${item.rate.toFixed(2)}</td>
            <td>
                <input type="number" id="posItemDisc_${index}" class="pos-item-disc-input" min="0" max="100" value="${item.discount_percent}" 
                       style="width: 50px; padding: 3px 4px; text-align: center; border: 1px solid #cbd5e1; border-radius: 4px;"
                       oninput="onPOSDiscInput(${index}, this.value)"
                       onchange="onPOSDiscChange(${index}, this)"
                       onkeydown="onPOSDiscKeyDown(event, ${index})">
            </td>
            <td>${item.gst_rate}%</td>
            <td id="posItemLineTotal_${index}"><strong>₹${lineTotal.toFixed(2)}</strong></td>
            <td>
                <button class="btn btn-danger" style="padding: 2px 6px; font-size: 11px;" onclick="removePOSItem(${index})" title="Remove item" tabindex="-1">
                    <i class="fas fa-times"></i>
                </button>
            </td>
        `;
        tbody.appendChild(tr);
    });

    recalcPOS();

    if (focusIndex >= 0) {
        setTimeout(() => {
            const elId = focusField === 'disc' ? `posItemDisc_${focusIndex}` : `posItemQty_${focusIndex}`;
            const targetEl = document.getElementById(elId);
            if (targetEl) {
                targetEl.focus();
                targetEl.select();
            }
        }, 50);
    }
}

function updatePOSRowCalculations(index) {
    const item = posSelectedItems[index];
    if (!item) return;
    const lineGross = item.quantity * item.rate;
    const lineDisc = (lineGross * (item.discount_percent / 100));
    const lineTaxable = lineGross - lineDisc;
    const lineTax = (lineTaxable * (item.gst_rate / 100));
    const lineTotal = lineTaxable + lineTax;

    const cell = document.getElementById(`posItemLineTotal_${index}`);
    if (cell) {
        cell.innerHTML = `<strong>₹${lineTotal.toFixed(2)}</strong>`;
    }
}

function onPOSQtyInput(index, val) {
    const item = posSelectedItems[index];
    if (!item) return;
    const qty = parseInt(val, 10);
    if (!isNaN(qty) && qty > 0) {
        item.quantity = Math.min(qty, item.available_stock);
        updatePOSRowCalculations(index);
        recalcPOS();
    }
}

function onPOSQtyChange(index, inputEl) {
    const item = posSelectedItems[index];
    if (!item) return;
    let qty = parseInt(inputEl.value, 10);
    if (isNaN(qty) || qty <= 0) {
        qty = 1;
        inputEl.value = 1;
    } else if (qty > item.available_stock) {
        alert(`Maximum stock available for this batch is ${item.available_stock}.`);
        qty = item.available_stock;
        inputEl.value = item.available_stock;
    }
    item.quantity = qty;
    updatePOSRowCalculations(index);
    recalcPOS();
}

function onPOSQtyKeyDown(e, index) {
    if (e.key === 'Tab' && e.shiftKey) {
        e.preventDefault();
        const searchInput = document.getElementById('posMedicineSearchInput');
        if (searchInput) {
            searchInput.focus();
            searchInput.select();
        }
        return;
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const inputEl = document.getElementById(`posItemQty_${index}`);
        if (inputEl) {
            onPOSQtyChange(index, inputEl);
        }
        const discInput = document.getElementById(`posItemDisc_${index}`);
        if (discInput) {
            discInput.focus();
            discInput.select();
        }
    }
}

function onPOSDiscInput(index, val) {
    const item = posSelectedItems[index];
    if (!item) return;
    const disc = parseFloat(val);
    if (!isNaN(disc) && disc >= 0) {
        item.discount_percent = Math.min(100, disc);
        updatePOSRowCalculations(index);
        recalcPOS();
    }
}

function onPOSDiscChange(index, inputEl) {
    const item = posSelectedItems[index];
    if (!item) return;
    let disc = parseFloat(inputEl.value);
    if (isNaN(disc) || disc < 0) {
        disc = 0;
        inputEl.value = 0;
    } else if (disc > 100) {
        disc = 100;
        inputEl.value = 100;
    }
    item.discount_percent = disc;
    updatePOSRowCalculations(index);
    recalcPOS();
}

function onPOSDiscKeyDown(e, index) {
    if (e.key === 'Tab' && e.shiftKey) {
        e.preventDefault();
        const qtyInput = document.getElementById(`posItemQty_${index}`);
        if (qtyInput) {
            qtyInput.focus();
            qtyInput.select && qtyInput.select();
        }
        return;
    }
    if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
        e.preventDefault();
        const inputEl = document.getElementById(`posItemDisc_${index}`);
        if (inputEl) {
            onPOSDiscChange(index, inputEl);
        }
        const searchInput = document.getElementById('posMedicineSearchInput');
        if (searchInput) {
            searchInput.value = '';
            searchInput.focus();
        }
        posCurrentSearchResults = [];
        posSearchSelectedIndex = -1;
        const searchBody = document.getElementById('posSearchResultsBody');
        if (searchBody) {
            searchBody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: #94a3b8;">Search medicines above to add items</td></tr>';
        }
    }
}

function updatePOSQty(index, val) {
    const inputEl = document.getElementById(`posItemQty_${index}`);
    if (inputEl) {
        inputEl.value = val;
        onPOSQtyChange(index, inputEl);
    } else {
        const qty = parseInt(val, 10);
        const item = posSelectedItems[index];
        if (item) {
            item.quantity = isNaN(qty) || qty <= 0 ? 1 : Math.min(qty, item.available_stock);
            renderPOSSelectedItems();
        }
    }
}

function updatePOSDisc(index, val) {
    const inputEl = document.getElementById(`posItemDisc_${index}`);
    if (inputEl) {
        inputEl.value = val;
        onPOSDiscChange(index, inputEl);
    } else {
        const disc = parseFloat(val);
        const item = posSelectedItems[index];
        if (item) {
            item.discount_percent = isNaN(disc) || disc < 0 ? 0 : Math.min(100, disc);
            renderPOSSelectedItems();
        }
    }
}

function removePOSItem(index) {
    posSelectedItems.splice(index, 1);
    renderPOSSelectedItems();
    const searchInput = document.getElementById('posMedicineSearchInput');
    if (searchInput) {
        searchInput.focus();
        searchInput.select();
    }
}

function recalcPOS() {
    let gross = 0;
    let itemDisc = 0;
    let taxable = 0;
    let gst = 0;

    posSelectedItems.forEach(item => {
        const g = item.quantity * item.rate;
        const d = (g * (item.discount_percent / 100));
        const t = Math.max(0, g - d);
        const tax = (t * (item.gst_rate / 100));

        gross += g;
        itemDisc += d;
        taxable += t;
        gst += tax;
    });

    const specialDisc = parseFloat(document.getElementById('posSpecialDisc').value) || 0;
    const finalTaxable = Math.max(0, taxable - specialDisc);
    const netBeforeRound = finalTaxable + gst;
    const netPayable = Math.round(netBeforeRound);

    document.getElementById('posGrossAmt').innerText = gross.toFixed(2);
    document.getElementById('posItemDiscAmt').innerText = itemDisc.toFixed(2);
    document.getElementById('posTaxableAmt').innerText = finalTaxable.toFixed(2);
    document.getElementById('posGstAmt').innerText = gst.toFixed(2);
    document.getElementById('posNetPayable').innerText = netPayable.toFixed(2);

    const paidInput = document.getElementById('posPaidAmt');
    const mode = document.getElementById('posPaymentMode').value;

    if (posSelectedItems.length === 0 || netPayable === 0) {
        if (!posPaidAmountManuallyEdited) {
            paidInput.value = '0.00';
        }
    } else if (mode === 'Credit') {
        if (!posPaidAmountManuallyEdited) {
            paidInput.value = '0.00';
        }
    } else {
        if (!posPaidAmountManuallyEdited) {
            paidInput.value = netPayable.toFixed(2);
        }
    }

    const rawPaid = parseFloat(paidInput.value);
    const paid = isNaN(rawPaid) ? 0 : rawPaid;
    const bal = Math.max(0, netPayable - paid);
    document.getElementById('posBalAmt').value = bal.toFixed(2);
}

function clearPOSForm() {
    posSelectedItems = [];
    posCurrentSearchResults = [];
    posSearchSelectedIndex = -1;
    posPaidAmountManuallyEdited = false;
    document.getElementById('posPatientType').value = 'COUNTER';
    document.getElementById('posUhid').value = '';
    document.getElementById('posPatientName').value = '';
    document.getElementById('posPatientPhone').value = '';
    document.getElementById('posDoctorName').value = '';
    document.getElementById('posWardBed').value = '';
    document.getElementById('posSpecialDisc').value = '0';
    document.getElementById('posPaidAmt').value = '0.00';
    document.getElementById('posBalAmt').value = '0.00';
    document.getElementById('posPaymentMode').value = 'Cash';
    onPatientTypeChange();
    renderPOSSelectedItems();
}

let isSavingInvoice = false;

async function saveAndPrintInvoice() {
    if (isSavingInvoice) return;

    if (!posSelectedItems.length) {
        alert('Please add at least one medicine item to the invoice.');
        const searchInput = document.getElementById('posMedicineSearchInput');
        if (searchInput) {
            searchInput.focus();
            searchInput.select && searchInput.select();
        }
        return;
    }

    const patientName = document.getElementById('posPatientName').value.trim();
    if (!patientName) {
        alert('Please enter patient name.');
        const patInput = document.getElementById('posPatientName');
        if (patInput) {
            patInput.focus();
            patInput.select && patInput.select();
        }
        return;
    }

    const netPayable = parseFloat(document.getElementById('posNetPayable').innerText) || 0;
    const rawPaid = parseFloat(document.getElementById('posPaidAmt').value);
    const paidAmount = isNaN(rawPaid) ? 0 : rawPaid;

    if (paidAmount < 0) {
        alert('Paid amount cannot be negative.');
        const paidEl = document.getElementById('posPaidAmt');
        if (paidEl) {
            paidEl.focus();
            paidEl.select && paidEl.select();
        }
        return;
    }

    if (paidAmount > netPayable) {
        alert('Paid amount cannot exceed Net Payable amount (₹' + netPayable.toFixed(2) + ').');
        const paidEl = document.getElementById('posPaidAmt');
        if (paidEl) {
            paidEl.focus();
            paidEl.select && paidEl.select();
        }
        return;
    }

    const btn = document.getElementById('btnSaveInvoice');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
    isSavingInvoice = true;

    const payload = {
        patient_type: document.getElementById('posPatientType').value,
        uhid: document.getElementById('posUhid').value.trim() || null,
        patient_name: patientName,
        patient_phone: document.getElementById('posPatientPhone').value.trim() || null,
        doctor_name: document.getElementById('posDoctorName').value.trim() || null,
        ward_bed: document.getElementById('posWardBed').value.trim() || null,
        invoice_discount: parseFloat(document.getElementById('posSpecialDisc').value) || 0,
        payment_mode: document.getElementById('posPaymentMode').value,
        paid_amount: paidAmount,
        items: posSelectedItems,
        username: document.getElementById('currentUsername').innerText || 'PHARMACIST'
    };

    try {
        const res = await fetch('/api/pharmacy/sales', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const data = await res.json();
        if (!data.success) {
            alert('Failed to save invoice: ' + data.message);
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-check-circle"></i> Save & Print Invoice';
            return;
        }

        closeModal('billingModal');
        clearPOSForm();
        showInvoicePrintModal(data.invoice, data.items, data.receipt_number);
        loadDashboardStats();
        loadDashboardCharts();
    } catch (e) {
        console.error("Save invoice error:", e);
        alert('Server communication error. Please try again.');
    } finally {
        isSavingInvoice = false;
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-check-circle"></i> Save & Print Invoice';
    }
}

// =========================================================================
// 4. INVOICE PRINT & REPRINT
// =========================================================================

function showInvoicePrintModal(inv, items, receiptNo = null) {
    currentLoadedInvoiceData = { sale: inv, items: items, receiptNo: receiptNo };
    document.getElementById('prnInvoiceNo').innerText = inv.invoice_number;
    document.getElementById('prnReceiptNo').innerText = receiptNo || inv.receipt_number || '-';
    document.getElementById('prnDate').innerText = formatDateStr(inv.sale_date);
    document.getElementById('prnPatientName').innerText = inv.patient_name;
    document.getElementById('prnPatientType').innerText = inv.patient_type;
    document.getElementById('prnUhid').innerText = inv.uhid || 'WALK-IN';
    document.getElementById('prnDoctorWard').innerText = `${inv.doctor_name || 'OPD Doctor'} ${inv.ward_bed ? ' / ' + inv.ward_bed : ''}`;

    const tbody = document.getElementById('prnItemsBody');
    tbody.innerHTML = '';

    items.forEach((it, idx) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${idx + 1}</td>
            <td><strong>${escapeHtml(it.medicine_name)}</strong></td>
            <td>${escapeHtml(it.batch_number)}</td>
            <td>${formatDateStr(it.expiry_date)}</td>
            <td>${it.quantity} ${it.unit || ''}</td>
            <td>₹${parseFloat(it.rate).toFixed(2)}</td>
            <td>₹${parseFloat(it.discount_amount || 0).toFixed(2)}</td>
            <td>${it.gst_rate}%</td>
            <td style="text-align: right;">₹${parseFloat(it.line_total).toFixed(2)}</td>
        `;
        tbody.appendChild(tr);
    });

    document.getElementById('prnGross').innerText = parseFloat(inv.gross_amount).toFixed(2);
    document.getElementById('prnDisc').innerText = parseFloat(inv.discount_amount).toFixed(2);
    document.getElementById('prnTax').innerText = parseFloat((inv.cgst_amount || 0) + (inv.sgst_amount || 0)).toFixed(2);
    document.getElementById('prnNet').innerText = parseFloat(inv.net_amount).toFixed(2);
    document.getElementById('prnPaid').innerText = parseFloat(inv.paid_amount).toFixed(2);
    document.getElementById('prnBal').innerText = parseFloat(inv.balance_amount).toFixed(2);
    document.getElementById('prnPayMode').innerText = inv.payment_mode;
    document.getElementById('prnPayStatus').innerText = inv.payment_status;
    document.getElementById('prnBilledBy').innerText = inv.billed_by || 'PHARMACIST';

    openModal('printInvoiceModal');
}


// =========================================================================
// 5. MEDICINE MASTER
// =========================================================================

function openMedicineListModal() {
    openModal('medicineListModal');
    loadCategoriesDropdown('medCatFilter', true);
    fetchMedicinesList(1);
}

async function fetchMedicinesList(page = 1) {
    currentMedPage = page;
    const search = document.getElementById('medSearchInput').value.trim();
    const cat = document.getElementById('medCatFilter').value;
    const stock = document.getElementById('medStockFilter').value;

    let url = `/api/pharmacy/medicines?page=${page}&limit=25`;
    if (search) url += `&search=${encodeURIComponent(search)}`;
    if (cat) url += `&category=${encodeURIComponent(cat)}`;
    if (stock) url += `&stockFilter=${encodeURIComponent(stock)}`;

    try {
        const res = await fetch(url);
        const data = await res.json();
        const tbody = document.getElementById('medicineTableBody');
        tbody.innerHTML = '';

        if (!data.success || !data.medicines.length) {
            tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;">No medicines found matching criteria.</td></tr>';
            const paginationInfo = document.getElementById('medPaginationInfo');
            if (paginationInfo) paginationInfo.innerText = 'Page 1 of 1 (0 medicines)';
            const prevBtn = document.getElementById('medPrevPageBtn');
            if (prevBtn) prevBtn.disabled = true;
            const nextBtn = document.getElementById('medNextPageBtn');
            if (nextBtn) nextBtn.disabled = true;
            return;
        }

        window.medicinesCache = window.medicinesCache || {};
        data.medicines.forEach(m => {
            window.medicinesCache[m.id] = m;
            const tr = document.createElement('tr');
            const stockBadge = m.total_stock <= m.min_stock ? 
                `<span class="badge badge-danger">${m.total_stock}</span>` : 
                `<span class="badge badge-success">${m.total_stock}</span>`;

            tr.innerHTML = `
                <td><code>${escapeHtml(m.medicine_code)}</code></td>
                <td><strong>${escapeHtml(m.name)}</strong></td>
                <td><small>${escapeHtml(m.generic_name || '-')}</small></td>
                <td><span class="badge badge-info">${escapeHtml(m.category_name || '-')}</span></td>
                <td><small>${escapeHtml(m.manufacturer_name || '-')}</small></td>
                <td>${stockBadge}</td>
                <td>${escapeHtml(m.issue_unit)}</td>
                <td>${m.min_stock}</td>
                <td>₹${parseFloat(m.active_sale_rate || 0).toFixed(2)}</td>
                <td><span class="badge ${m.status === 'Active' ? 'badge-success' : 'badge-danger'}">${m.status}</span></td>
                <td>
                    <button class="btn btn-outline" style="padding: 2px 7px;" onclick="openEditMedicineModal(${m.id})">
                        <i class="fas fa-edit"></i>
                    </button>
                </td>
            `;
            tbody.appendChild(tr);
        });

        document.getElementById('medPaginationInfo').innerText = `Page ${data.pagination.page} of ${data.pagination.pages} (${data.pagination.total} medicines)`;
        document.getElementById('medPrevPageBtn').disabled = data.pagination.page <= 1;
        document.getElementById('medNextPageBtn').disabled = data.pagination.page >= data.pagination.pages;
    } catch (e) {
        console.error("Fetch medicines error:", e);
    }
}

function changeMedPage(delta) {
    fetchMedicinesList(currentMedPage + delta);
}

function openAddMedicineModal() {
    document.getElementById('medicineForm').reset();
    document.getElementById('formMedId').value = '';
    document.getElementById('addMedModalTitle').innerHTML = '<i class="fas fa-plus-circle"></i> Add New Medicine';
    loadCategoriesDropdown('formMedCat');
    loadManufacturersDropdown('formMedMfg');
    openModal('addMedicineModal');
}

function openEditMedicineModal(mOrId) {
    let m = mOrId;
    if (typeof mOrId === 'number' || typeof mOrId === 'string') {
        m = (window.medicinesCache && window.medicinesCache[mOrId]) || mOrId;
    }
    if (!m || typeof m !== 'object') return;

    document.getElementById('formMedId').value = m.id;
    document.getElementById('formMedCode').value = m.medicine_code;
    document.getElementById('formMedBarcode').value = m.barcode || '';
    document.getElementById('formMedName').value = m.name;
    document.getElementById('formMedGeneric').value = m.generic_name || '';
    document.getElementById('formMedStrength').value = m.strength || '';
    document.getElementById('formMedDosage').value = m.dosage_form || 'Tablet';
    document.getElementById('formMedPackSize').value = m.pack_size || 10;
    document.getElementById('formMedIssueUnit').value = m.issue_unit || 'Tablet';
    document.getElementById('formMedHsn').value = m.hsn_code || '3004';
    document.getElementById('formMedGst').value = String(m.gst_rate || 12);
    document.getElementById('formMedMinStock').value = m.min_stock || 50;
    document.getElementById('formMedRack').value = m.rack_number || '';
    document.getElementById('formMedRx').value = m.prescription_required ? '1' : '0';
    document.getElementById('formMedStatus').value = m.status;

    document.getElementById('addMedModalTitle').innerHTML = '<i class="fas fa-edit"></i> Edit Medicine: ' + escapeHtml(m.name);
    loadCategoriesDropdown('formMedCat', false, m.category_name);
    loadManufacturersDropdown('formMedMfg', false, m.manufacturer_name);
    openModal('addMedicineModal');
}

async function submitMedicineForm(e) {
    e.preventDefault();
    const id = document.getElementById('formMedId').value;
    const payload = {
        medicine_code: document.getElementById('formMedCode').value.trim() || undefined,
        barcode: document.getElementById('formMedBarcode').value.trim() || undefined,
        name: document.getElementById('formMedName').value.trim(),
        generic_name: document.getElementById('formMedGeneric').value.trim() || undefined,
        category_name: document.getElementById('formMedCat').value,
        manufacturer_name: document.getElementById('formMedMfg').value,
        strength: document.getElementById('formMedStrength').value.trim(),
        dosage_form: document.getElementById('formMedDosage').value,
        pack_size: document.getElementById('formMedPackSize').value,
        issue_unit: document.getElementById('formMedIssueUnit').value,
        hsn_code: document.getElementById('formMedHsn').value.trim(),
        gst_rate: document.getElementById('formMedGst').value,
        min_stock: document.getElementById('formMedMinStock').value,
        rack_number: document.getElementById('formMedRack').value.trim(),
        prescription_required: document.getElementById('formMedRx').value === '1',
        status: document.getElementById('formMedStatus').value,
        username: document.getElementById('currentUsername').innerText || 'PHARMACIST'
    };

    const method = id ? 'PUT' : 'POST';
    const url = id ? `/api/pharmacy/medicines/${id}` : '/api/pharmacy/medicines';

    try {
        const res = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success) {
            closeModal('addMedicineModal');
            fetchMedicinesList(currentMedPage);
            loadDashboardStats();
        } else {
            alert(data.message);
        }
    } catch (e) {
        alert('Failed to save medicine');
    }
}

async function loadCategoriesDropdown(selectId, allowAll = false, selectedVal = '') {
    const sel = document.getElementById(selectId);
    if (!sel) return;
    try {
        const res = await fetch('/api/pharmacy/categories');
        const data = await res.json();
        sel.innerHTML = allowAll ? '<option value="">All Categories</option>' : '';
        data.categories.forEach(c => {
            const opt = document.createElement('option');
            opt.value = c.name;
            opt.innerText = c.name;
            if (c.name === selectedVal) opt.selected = true;
            sel.appendChild(opt);
        });
    } catch (e) {}
}

async function loadManufacturersDropdown(selectId, allowAll = false, selectedVal = '') {
    const sel = document.getElementById(selectId);
    if (!sel) return;
    try {
        const res = await fetch('/api/pharmacy/manufacturers');
        const data = await res.json();
        sel.innerHTML = allowAll ? '<option value="">All Manufacturers</option>' : '';
        data.manufacturers.forEach(m => {
            const opt = document.createElement('option');
            opt.value = m.name;
            opt.innerText = m.name;
            if (m.name === selectedVal) opt.selected = true;
            sel.appendChild(opt);
        });
    } catch (e) {}
}

// =========================================================================
// 6. PURCHASE MANAGEMENT
// =========================================================================

let purchaseLineItems = [];

async function openNewPurchaseModal() {
    purchaseLineItems = [];
    document.getElementById('purchSupInvoiceNo').value = '';
    document.getElementById('purchInvoiceDate').value = new Date().toISOString().split('T')[0];
    document.getElementById('purchPaidAmt').value = '0';
    renderPurchaseLineItems();
    await loadSuppliersDropdown('purchSupplierSelect');
    await loadMedicinesDropdownForPurchase('purchMedSelect');
    openModal('newPurchaseModal');
}

async function loadSuppliersDropdown(selectId) {
    const sel = document.getElementById(selectId);
    if (!sel) return;
    try {
        const res = await fetch('/api/pharmacy/suppliers');
        const data = await res.json();
        sel.innerHTML = '<option value="">-- Select Supplier --</option>';
        data.suppliers.forEach(s => {
            const opt = document.createElement('option');
            opt.value = s.id;
            opt.innerText = `${s.name} (${s.supplier_code})`;
            sel.appendChild(opt);
        });
    } catch (e) {}
}

async function loadMedicinesDropdownForPurchase(selectId) {
    const sel = document.getElementById(selectId);
    if (!sel) return;
    try {
        const res = await fetch('/api/pharmacy/medicines?limit=200');
        const data = await res.json();
        sel.innerHTML = '<option value="">-- Select Medicine --</option>';
        data.medicines.forEach(m => {
            const opt = document.createElement('option');
            opt.value = m.id;
            opt.innerText = `${m.name} (${m.medicine_code})`;
            opt.dataset.conv = m.conversion_factor || 10;
            opt.dataset.gst = m.gst_rate || 12;
            sel.appendChild(opt);
        });
    } catch (e) {}
}

function onPurchaseMedSelected() {
    const sel = document.getElementById('purchMedSelect');
    const opt = sel.options[sel.selectedIndex];
    if (opt && opt.dataset.conv) {
        document.getElementById('purchItemConv').value = opt.dataset.conv;
        document.getElementById('purchItemGst').value = opt.dataset.gst;
    }
}

function addPurchaseLineItem() {
    const medSel = document.getElementById('purchMedSelect');
    const medId = medSel.value;
    const medName = medSel.options[medSel.selectedIndex].text;
    const batch = document.getElementById('purchItemBatch').value.trim();
    const expiry = document.getElementById('purchItemExpiry').value;
    const packQty = parseInt(document.getElementById('purchItemPackQty').value, 10);
    const freeQty = parseInt(document.getElementById('purchItemFreeQty').value, 10) || 0;
    const conv = parseInt(document.getElementById('purchItemConv').value, 10) || 10;
    const packRate = parseFloat(document.getElementById('purchItemPackRate').value) || 0;
    const mrp = parseFloat(document.getElementById('purchItemMrp').value) || 0;
    const saleRate = parseFloat(document.getElementById('purchItemSaleRate').value) || 0;
    const disc = parseFloat(document.getElementById('purchItemDisc').value) || 0;
    const gst = parseFloat(document.getElementById('purchItemGst').value) || 12;

    if (!medId) return alert('Please select a medicine');
    if (!batch) return alert('Please enter batch number');
    if (!expiry) return alert('Please select expiry date');
    if (!packQty || packQty <= 0) return alert('Invalid pack quantity');

    const totalUnits = (packQty + freeQty) * conv;
    const gross = packQty * packRate;
    const discAmt = gross * (disc / 100);
    const taxable = gross - discAmt;
    const taxAmt = taxable * (gst / 100);
    const lineTotal = taxable + taxAmt;
    const unitRate = packRate / conv;

    purchaseLineItems.push({
        medicine_id: medId,
        medicine_name: medName,
        batch_number: batch,
        expiry_date: expiry,
        pack_qty: packQty,
        free_qty: freeQty,
        pack_conversion: conv,
        total_unit_qty: totalUnits,
        purchase_rate_per_pack: packRate,
        purchase_rate_per_unit: unitRate,
        mrp_per_unit: mrp,
        sale_rate_per_unit: saleRate,
        discount_percent: disc,
        gst_rate: gst,
        line_total: lineTotal
    });

    renderPurchaseLineItems();
}

function renderPurchaseLineItems() {
    const tbody = document.getElementById('purchItemsBody');
    tbody.innerHTML = '';

    if (!purchaseLineItems.length) {
        tbody.innerHTML = '<tr><td colspan="11" style="text-align: center; color: #94a3b8;">No items added yet.</td></tr>';
        recalcPurchaseTotals();
        return;
    }

    purchaseLineItems.forEach((it, idx) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${idx + 1}</td>
            <td><strong>${escapeHtml(it.medicine_name)}</strong></td>
            <td>${escapeHtml(it.batch_number)}</td>
            <td>${formatDateStr(it.expiry_date)}</td>
            <td>${it.pack_qty} (+${it.free_qty} free)</td>
            <td>${it.total_unit_qty}</td>
            <td>₹${it.purchase_rate_per_pack.toFixed(2)}</td>
            <td>${it.discount_percent}%</td>
            <td>${it.gst_rate}%</td>
            <td><strong>₹${it.line_total.toFixed(2)}</strong></td>
            <td><button class="btn btn-danger" style="padding: 2px 6px;" onclick="removePurchLine(${idx})">&times;</button></td>
        `;
        tbody.appendChild(tr);
    });

    recalcPurchaseTotals();
}

function removePurchLine(idx) {
    purchaseLineItems.splice(idx, 1);
    renderPurchaseLineItems();
}

function recalcPurchaseTotals() {
    let gross = 0;
    let disc = 0;
    let tax = 0;
    let net = 0;

    purchaseLineItems.forEach(it => {
        const g = it.pack_qty * it.purchase_rate_per_pack;
        const d = g * (it.discount_percent / 100);
        const t = (g - d) * (it.gst_rate / 100);
        gross += g;
        disc += d;
        tax += t;
        net += (g - d + t);
    });

    const netRound = Math.round(net);
    document.getElementById('purchGross').innerText = gross.toFixed(2);
    document.getElementById('purchDisc').innerText = disc.toFixed(2);
    document.getElementById('purchTax').innerText = tax.toFixed(2);
    document.getElementById('purchNet').innerText = netRound.toFixed(2);

    const paid = parseFloat(document.getElementById('purchPaidAmt').value) || 0;
    const bal = Math.max(0, netRound - paid);
    document.getElementById('purchBalAmt').value = bal.toFixed(2);
}

async function submitPurchaseInvoice() {
    const supId = document.getElementById('purchSupplierSelect').value;
    const invNo = document.getElementById('purchSupInvoiceNo').value.trim();
    if (!supId) return alert('Please select a supplier');
    if (!invNo) return alert('Please enter supplier invoice number');
    if (!purchaseLineItems.length) return alert('Please add items to purchase');

    const payload = {
        supplier_id: supId,
        supplier_invoice_no: invNo,
        purchase_date: document.getElementById('purchInvoiceDate').value,
        store_location: document.getElementById('purchStoreLocation').value,
        payment_mode: document.getElementById('purchPayMode').value,
        paid_amount: parseFloat(document.getElementById('purchPaidAmt').value) || 0,
        items: purchaseLineItems,
        username: document.getElementById('currentUsername').innerText || 'PHARMACIST'
    };

    try {
        const res = await fetch('/api/pharmacy/purchases', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success) {
            alert(`Purchase invoice #${data.purchase_number} posted successfully! Stock updated.`);
            closeModal('newPurchaseModal');
            loadDashboardStats();
            loadDashboardCharts();
        } else {
            alert('Failed to post purchase: ' + data.message);
        }
    } catch (e) {
        alert('Server communication error');
    }
}

// =========================================================================
// 7. INVENTORY & STOCK ALERTS
// =========================================================================

function openCurrentStockModal() {
    document.getElementById('stockModalTitle').innerHTML = '<i class="fas fa-boxes"></i> Hospital Current Stock';
    openModal('stockModal');
    fetchStockData();
}

function openBatchStockModal() {
    document.getElementById('stockModalTitle').innerHTML = '<i class="fas fa-layer-group"></i> Batch-wise Inventory (FEFO)';
    openModal('stockModal');
    fetchStockData();
}

async function fetchStockData() {
    const search = document.getElementById('stockSearchInput').value.trim();
    let url = `/api/pharmacy/inventory/stock`;
    if (search) url += `?search=${encodeURIComponent(search)}`;

    try {
        const res = await fetch(url);
        const data = await res.json();
        const tbody = document.getElementById('stockTableBody');
        tbody.innerHTML = '';

        if (!data.success || !data.batches.length) {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align: center;">No stock batches found.</td></tr>';
            return;
        }

        data.batches.forEach(b => {
            const tr = document.createElement('tr');
            const isExp = new Date(b.expiry_date) < new Date();
            const expBadge = isExp ? `<span class="badge badge-danger">EXPIRED</span>` : formatDateStr(b.expiry_date);

            tr.innerHTML = `
                <td><strong>${escapeHtml(b.medicine_name)}</strong><br><small>${escapeHtml(b.medicine_code)}</small></td>
                <td><code>${escapeHtml(b.batch_number)}</code></td>
                <td>${expBadge}</td>
                <td><strong>${b.current_stock}</strong> ${escapeHtml(b.issue_unit)}</td>
                <td>₹${parseFloat(b.purchase_rate_per_unit).toFixed(2)}</td>
                <td>₹${parseFloat(b.mrp_per_unit).toFixed(2)}</td>
                <td>₹${parseFloat(b.sale_rate_per_unit).toFixed(2)}</td>
                <td>${escapeHtml(b.location_rack || b.default_rack || 'Main')}</td>
                <td><span class="badge ${b.status === 'Active' ? 'badge-success' : 'badge-danger'}">${b.status}</span></td>
                <td>
                    <button class="btn btn-outline" style="padding: 2px 6px;" onclick="openQuickAdjust(${b.id})">Adjust</button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {}
}

async function openStockAlertsModal(type) {
    try {
        const res = await fetch('/api/pharmacy/inventory/alerts');
        const data = await res.json();
        if (!data.success) return;

        openModal('stockModal');
        const tbody = document.getElementById('stockTableBody');
        tbody.innerHTML = '';

        if (type === 'low') {
            document.getElementById('stockModalTitle').innerHTML = '<i class="fas fa-exclamation-triangle" style="color: #f59e0b;"></i> Low Stock Medicines Alert';
            data.lowStock.forEach(m => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td><strong>${escapeHtml(m.name)}</strong></td>
                    <td><code>${escapeHtml(m.medicine_code)}</code></td>
                    <td>-</td>
                    <td><span class="badge badge-danger">${m.available_stock} Units</span></td>
                    <td>Min: ${m.min_stock}</td>
                    <td>Reorder: ${m.reorder_level}</td>
                    <td>-</td>
                    <td>${escapeHtml(m.rack_number || '-')}</td>
                    <td><span class="badge badge-warning">REORDER</span></td>
                    <td><button class="btn btn-primary" onclick="openNewPurchaseModal()">Order</button></td>
                `;
                tbody.appendChild(tr);
            });
        } else {
            document.getElementById('stockModalTitle').innerHTML = '<i class="fas fa-calendar-times" style="color: #ef4444;"></i> Near Expiry & Expired Stock Alert';
            data.nearExpiry.forEach(b => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td><strong>${escapeHtml(b.medicine_name)}</strong></td>
                    <td><code>${escapeHtml(b.batch_number)}</code></td>
                    <td><span class="badge badge-warning">${formatDateStr(b.expiry_date)}</span></td>
                    <td>${b.current_stock} Units</td>
                    <td>-</td>
                    <td>-</td>
                    <td>-</td>
                    <td>${escapeHtml(b.rack_number || '-')}</td>
                    <td><span class="badge badge-warning">${b.days_to_expiry} Days Left</span></td>
                    <td><button class="btn btn-danger" onclick="openQuickAdjust(${b.batch_id})">Action</button></td>
                `;
                tbody.appendChild(tr);
            });
        }
    } catch (e) {}
}

function openStockAdjustmentModal() {
    loadBatchesForAdjustment();
    openModal('stockAdjustmentModal');
}

function openQuickAdjust(batchId) {
    loadBatchesForAdjustment(batchId);
    openModal('stockAdjustmentModal');
}

async function loadBatchesForAdjustment(selectedBatchId = null) {
    const sel = document.getElementById('adjBatchSelect');
    try {
        const res = await fetch('/api/pharmacy/inventory/stock');
        const data = await res.json();
        sel.innerHTML = '';
        data.batches.forEach(b => {
            const opt = document.createElement('option');
            opt.value = b.id;
            opt.innerText = `${b.medicine_name} [Batch: ${b.batch_number}, Available: ${b.current_stock}]`;
            if (b.id === selectedBatchId) opt.selected = true;
            sel.appendChild(opt);
        });
    } catch (e) {}
}

async function submitStockAdjustment(e) {
    e.preventDefault();
    const payload = {
        batch_id: document.getElementById('adjBatchSelect').value,
        adjustment_type: document.getElementById('adjTypeSelect').value,
        quantity: document.getElementById('adjQuantity').value,
        reason: document.getElementById('adjReason').value.trim(),
        username: document.getElementById('currentUsername').innerText || 'ADMIN'
    };

    try {
        const res = await fetch('/api/pharmacy/inventory/adjust', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success) {
            alert(`Stock adjusted successfully. Ref: ${data.adjustment_number}`);
            closeModal('stockAdjustmentModal');
            fetchStockData();
            loadDashboardStats();
        } else {
            alert(data.message);
        }
    } catch (e) {
        alert('Adjustment submission failed');
    }
}

// =========================================================================
// 8. SALES REGISTER
// =========================================================================

function openSalesRegisterModal() {
    openModal('salesRegisterModal');
    fetchSalesRegister();
}

async function fetchSalesRegister() {
    const search = document.getElementById('salesSearchInput').value.trim();
    const type = document.getElementById('salesTypeFilter').value;
    const start = document.getElementById('salesStartDate').value;
    const end = document.getElementById('salesEndDate').value;

    let url = `/api/pharmacy/sales?`;
    if (search) url += `&search=${encodeURIComponent(search)}`;
    if (type) url += `&patient_type=${encodeURIComponent(type)}`;
    if (start && end) {
        url += `&startDate=${encodeURIComponent(start)}&endDate=${encodeURIComponent(end)}`;
    } else if (start) {
        url += `&startDate=${encodeURIComponent(start)}&endDate=${encodeURIComponent(start)}`;
    } else if (end) {
        url += `&startDate=${encodeURIComponent(end)}&endDate=${encodeURIComponent(end)}`;
    }

    try {
        const res = await fetch(url);
        const data = await res.json();
        const tbody = document.getElementById('salesRegisterBody');
        tbody.innerHTML = '';

        if (!data.success || !data.sales.length) {
            tbody.innerHTML = '<tr><td colspan="11" style="text-align: center;">No sales records found.</td></tr>';
            return;
        }

        data.sales.forEach(s => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><code>${escapeHtml(s.invoice_number)}</code></td>
                <td><small>${formatDateStr(s.sale_date)}</small></td>
                <td><span class="badge badge-info">${s.patient_type}</span></td>
                <td>${escapeHtml(s.uhid || '-')}</td>
                <td><strong>${escapeHtml(s.patient_name)}</strong></td>
                <td>₹${parseFloat(s.net_amount).toFixed(2)}</td>
                <td>₹${parseFloat(s.paid_amount).toFixed(2)}</td>
                <td>${s.balance_amount > 0 ? `<span style="color:#b91c1c; font-weight:bold;">₹${parseFloat(s.balance_amount).toFixed(2)}</span>` : '₹0.00'}</td>
                <td>${s.payment_mode}</td>
                <td><span class="badge ${s.status === 'Completed' ? 'badge-success' : 'badge-danger'}">${s.status}</span></td>
                <td>
                    <button class="btn btn-outline" style="padding: 2px 6px;" onclick="reprintInvoice(${s.id})"><i class="fas fa-print"></i></button>
                    ${s.status === 'Completed' ? `<button class="btn btn-danger" style="padding: 2px 6px;" onclick="cancelBillPrompt(${s.id}, '${escapeHtml(s.invoice_number)}')"><i class="fas fa-ban"></i></button>` : ''}
                </td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {}
}

async function cancelBillPrompt(id, invNo) {
    const reason = prompt(`Enter reason for cancelling bill #${invNo}:`);
    if (!reason || !reason.trim()) return;

    try {
        const res = await fetch(`/api/pharmacy/sales/${id}/cancel`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason: reason.trim(), username: document.getElementById('currentUsername').innerText || 'ADMIN' })
        });
        const data = await res.json();
        if (data.success) {
            alert('Invoice cancelled and stock reversed successfully.');
            fetchSalesRegister();
            loadDashboardStats();
            loadDashboardCharts();
        } else {
            alert(data.message);
        }
    } catch (e) {
        alert('Cancellation error');
    }
}

// =========================================================================
// 9. SUPPLIERS DIRECTORY
// =========================================================================

function openSupplierListModal() {
    openModal('supplierListModal');
    fetchSuppliersList();
}

async function fetchSuppliersList() {
    const search = document.getElementById('supSearchInput').value.trim();
    let url = `/api/pharmacy/suppliers`;
    if (search) url += `?search=${encodeURIComponent(search)}`;

    try {
        const res = await fetch(url);
        const data = await res.json();
        const tbody = document.getElementById('suppliersTableBody');
        tbody.innerHTML = '';

        data.suppliers.forEach(s => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><code>${escapeHtml(s.supplier_code)}</code></td>
                <td><strong>${escapeHtml(s.name)}</strong></td>
                <td>${escapeHtml(s.contact_person || '-')}</td>
                <td>${escapeHtml(s.mobile || '-')}</td>
                <td><small>${escapeHtml(s.gstin || '-')}</small></td>
                <td>₹${parseFloat(s.opening_balance).toFixed(2)}</td>
                <td>₹${parseFloat(s.total_purchases).toFixed(2)}</td>
                <td><strong style="color: ${s.current_balance > 0 ? '#b91c1c' : '#166534'};">₹${parseFloat(s.current_balance).toFixed(2)}</strong></td>
                <td>
                    <button class="btn btn-primary" style="padding: 2px 7px;" onclick="openSupplierPay(${s.id}, '${escapeHtml(s.name)}', ${s.current_balance})">Pay</button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {}
}

function openAddSupplierModal() {
    const name = prompt("Enter Supplier / Distributor Name:");
    if (!name || !name.trim()) return;
    const phone = prompt("Enter Contact Mobile Number:");
    const gstin = prompt("Enter GSTIN:");

    fetch('/api/pharmacy/suppliers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), mobile: phone || '', gstin: gstin || '' })
    }).then(r => r.json()).then(d => {
        if (d.success) {
            alert('Supplier created successfully!');
            fetchSuppliersList();
        } else {
            alert(d.message);
        }
    });
}

function openSupplierPay(id, name, bal) {
    const amt = prompt(`Enter payment amount to ${name} (Outstanding: ₹${bal}):`, bal);
    if (!amt || isNaN(parseFloat(amt)) || parseFloat(amt) <= 0) return;

    fetch('/api/pharmacy/suppliers/payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            supplier_id: id,
            amount: parseFloat(amt),
            payment_mode: 'Bank Transfer',
            username: document.getElementById('currentUsername').innerText || 'PHARMACIST'
        })
    }).then(r => r.json()).then(d => {
        if (d.success) {
            alert(`Payment recorded. Receipt: ${d.receipt_number}. Remaining: ₹${d.new_balance}`);
            fetchSuppliersList();
            loadDashboardStats();
        } else {
            alert(d.message);
        }
    });
}

// =========================================================================
// 10. COMPREHENSIVE REPORTS
// =========================================================================

function openReportsModal() {
    openModal('reportsModal');
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('repStartDate').value = today;
    document.getElementById('repEndDate').value = today;
    generateSelectedReport();
}

async function generateSelectedReport() {
    const type = document.getElementById('reportTypeSelect').value;
    const sDate = document.getElementById('repStartDate').value;
    const eDate = document.getElementById('repEndDate').value;

    const thead = document.getElementById('reportResultHead');
    const tbody = document.getElementById('reportResultBody');
    tbody.innerHTML = '<tr><td style="text-align:center;">Loading report data...</td></tr>';

    try {
        const res = await fetch(`/api/pharmacy/reports/${type}?startDate=${sDate}&endDate=${eDate}`);
        const data = await res.json();
        if (!data.success) {
            tbody.innerHTML = `<tr><td style="color:red; text-align:center;">${data.message}</td></tr>`;
            return;
        }

        renderReportTable(type, data.records, thead, tbody);
    } catch (e) {
        tbody.innerHTML = '<tr><td style="color:red; text-align:center;">Report generation failed</td></tr>';
    }
}

function renderReportTable(type, rows, thead, tbody) {
    if (!rows || !rows.length) {
        thead.innerHTML = '';
        tbody.innerHTML = '<tr><td style="text-align:center; padding: 20px; color:#64748b;">No records found for the selected date range.</td></tr>';
        return;
    }

    const cols = Object.keys(rows[0]);
    thead.innerHTML = '<tr>' + cols.map(c => `<th>${escapeHtml(c.replace(/_/g, ' ').toUpperCase())}</th>`).join('') + '</tr>';

    tbody.innerHTML = '';
    rows.forEach(r => {
        const tr = document.createElement('tr');
        tr.innerHTML = cols.map(c => `<td>${escapeHtml(String(r[c] !== null && r[c] !== undefined ? r[c] : '-'))}</td>`).join('');
        tbody.appendChild(tr);
    });
}

function exportReportToCsv() {
    const table = document.getElementById('reportResultTable');
    if (!table) return;

    let csv = [];
    for (let row of table.rows) {
        let cols = [];
        for (let cell of row.cells) {
            cols.push('"' + cell.innerText.replace(/"/g, '""') + '"');
        }
        csv.push(cols.join(','));
    }

    const csvFile = new Blob([csv.join('\n')], { type: 'text/csv' });
    const downloadLink = document.createElement('a');
    downloadLink.download = `pharmacy_report_${new Date().toISOString().split('T')[0]}.csv`;
    downloadLink.href = window.URL.createObjectURL(csvFile);
    downloadLink.style.display = 'none';
    document.body.appendChild(downloadLink);
    downloadLink.click();
    document.body.removeChild(downloadLink);
}

// =========================================================================
// 11. GENERAL MODAL HELPERS & UTILITIES
// =========================================================================

function openModal(id) {
    const m = document.getElementById(id);
    if (m) m.classList.add('active');
    try {
        let openModals = JSON.parse(sessionStorage.getItem('hims_pharmacy_modals') || '[]');
        if (!openModals.includes(id)) {
            openModals.push(id);
            sessionStorage.setItem('hims_pharmacy_modals', JSON.stringify(openModals));
        }
    } catch(e) {}
}

function closeModal(id) {
    const m = document.getElementById(id);
    if (m) m.classList.remove('active');
    try {
        let openModals = JSON.parse(sessionStorage.getItem('hims_pharmacy_modals') || '[]');
        openModals = openModals.filter(mId => mId !== id);
        if (openModals.length === 0) {
            sessionStorage.removeItem('hims_pharmacy_modals');
        } else {
            sessionStorage.setItem('hims_pharmacy_modals', JSON.stringify(openModals));
        }
    } catch(e) {}
}

function closeAllModals() {
    document.querySelectorAll('.modal-overlay').forEach(m => m.classList.remove('active'));
    try {
        sessionStorage.removeItem('hims_pharmacy_modals');
    } catch(e) {}
}

// Secondary operational triggers for menu items
function openCategoryModal() {
    const name = prompt("Enter New Medicine Category Name:");
    if (!name || !name.trim()) return;
    fetch('/api/pharmacy/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() })
    }).then(r => r.json()).then(d => alert(d.message));
}

function openManufacturerModal() {
    const name = prompt("Enter Medicine Manufacturer Name:");
    if (!name || !name.trim()) return;
    fetch('/api/pharmacy/manufacturers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() })
    }).then(r => r.json()).then(d => alert(d.message));
}

function openGenericModal() {
    const name = prompt("Enter Salt / Generic Name:");
    if (!name || !name.trim()) return;
    fetch('/api/pharmacy/generics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ generic_name: name.trim() })
    }).then(r => r.json()).then(d => alert(d.message));
}

function openUnitsModal() {
    alert("Medicine units configured: Tablet, Capsule, Strip, Bottle, Vial, Ampoule, Tube, Box, Piece.");
}

function openImportModal() {
    alert("CSV import format: Medicine Code, Brand Name, Generic Name, Category, Manufacturer, Unit, GST%, Min Stock. File upload interface ready.");
}

function openPurchaseListModal() {
    document.getElementById('reportTypeSelect').value = 'purchase-register';
    openReportsModal();
}

function openPurchaseReturnModal() {
    document.getElementById('reportTypeSelect').value = 'purchase-returns';
    openReportsModal();
}

function openStockLedgerModal() {
    document.getElementById('reportTypeSelect').value = 'consumption';
    openReportsModal();
}

// =========================================================================
// 8.B DEDICATED CANCELLED BILLS MODULE
// =========================================================================

let currentCbBill = null;
let currentCbItems = [];

/**
 * Opens dedicated Cancelled Bills module
 */
function openCancelledBillsModal() {
    openModal('cancelledBillsModal');
    resetCancelBillSearch();

    // Default dates to current month/today
    const todayStr = (typeof getHimsCurrentDate === 'function' ? getHimsCurrentDate() : new Date().toISOString().split('T')[0]);
    const startInput = document.getElementById('cbHistoryStartDate');
    const endInput = document.getElementById('cbHistoryEndDate');
    if (startInput && !startInput.value) {
        const d = new Date(todayStr);
        d.setDate(d.getDate() - 30);
        startInput.value = d.toISOString().split('T')[0];
    }
    if (endInput && !endInput.value) {
        endInput.value = todayStr;
    }

    fetchCancelledBillsHistory();
}

/**
 * Searches an existing bill by its bill/invoice number for cancellation
 */
async function searchBillForCancellation(specificBillNo = null) {
    const input = document.getElementById('cancelBillSearchInput');
    const billNo = (specificBillNo || (input ? input.value : '')).trim();

    if (!billNo) {
        alert("Please enter a Bill / Invoice Number to search.");
        if (input) input.focus();
        return;
    }

    try {
        const res = await fetch(`/api/pharmacy/sales/${encodeURIComponent(billNo)}`);
        const data = await res.json();

        if (!data.success || !data.sale) {
            alert(data.message || `Bill #${billNo} not found in pharmacy sales records.`);
            document.getElementById('cancelBillDetailsContainer').style.display = 'none';
            currentCbBill = null;
            currentCbItems = [];
            return;
        }

        currentCbBill = data.sale;
        currentCbItems = data.items || [];

        // Render Bill Info
        document.getElementById('cbBillNumberDisplay').innerText = currentCbBill.invoice_number;
        document.getElementById('cbBillDateDisplay').innerText = formatDateStr(currentCbBill.sale_date);
        document.getElementById('cbPatientNameDisplay').innerText = currentCbBill.patient_name || 'Walk-in Customer';
        document.getElementById('cbUhidDisplay').innerText = currentCbBill.uhid || currentCbBill.ipd_number || '-';
        document.getElementById('cbNetAmountDisplay').innerText = `₹${parseFloat(currentCbBill.net_amount || 0).toFixed(2)}`;
        document.getElementById('cbPaidAmountDisplay').innerText = `₹${parseFloat(currentCbBill.paid_amount || 0).toFixed(2)}`;
        document.getElementById('cbBalanceAmountDisplay').innerText = `₹${parseFloat(currentCbBill.balance_amount || 0).toFixed(2)}`;
        document.getElementById('cbPaymentModeDisplay').innerText = currentCbBill.payment_mode || 'Cash';
        document.getElementById('cbBilledByDisplay').innerText = currentCbBill.billed_by || 'PHARMACIST';

        // Status Badge
        const statusBadge = document.getElementById('cbBillStatusBadge');
        if (currentCbBill.status === 'Completed') {
            statusBadge.className = 'badge badge-success';
            statusBadge.innerText = 'Completed';
        } else if (currentCbBill.status === 'Cancelled') {
            statusBadge.className = 'badge badge-danger';
            statusBadge.innerText = 'Cancelled';
        } else {
            statusBadge.className = 'badge badge-warning';
            statusBadge.innerText = currentCbBill.status;
        }

        // Render Medicines Table
        const tbody = document.getElementById('cbItemsTableBody');
        tbody.innerHTML = '';
        if (currentCbItems.length === 0) {
            tbody.innerHTML = '<tr><td colspan="9" style="text-align: center; color: #94a3b8; padding: 10px;">No medicine items in this bill.</td></tr>';
        } else {
            currentCbItems.forEach((it, idx) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${idx + 1}</td>
                    <td><strong>${escapeHtml(it.medicine_name)}</strong> ${it.medicine_code ? `<small style="color:#64748b;">(${escapeHtml(it.medicine_code)})</small>` : ''}</td>
                    <td><code>${escapeHtml(it.batch_number || '-')}</code></td>
                    <td>${escapeHtml(formatDateStr(it.expiry_date) || '-')}</td>
                    <td style="font-weight: 700;">${it.quantity} ${escapeHtml(it.unit || '')}</td>
                    <td>₹${parseFloat(it.rate || 0).toFixed(2)}</td>
                    <td>${it.discount_percent > 0 ? `${it.discount_percent}% (₹${parseFloat(it.discount_amount || 0).toFixed(2)})` : '₹0.00'}</td>
                    <td>${it.gst_rate || 0}%</td>
                    <td style="text-align: right; font-weight: 700;">₹${parseFloat(it.line_total || 0).toFixed(2)}</td>
                `;
                tbody.appendChild(tr);
            });
        }

        // Already Cancelled Handling
        const alreadyCancelledBanner = document.getElementById('cbAlreadyCancelledBanner');
        const alreadyCancelledText = document.getElementById('cbAlreadyCancelledText');
        const actionBox = document.getElementById('cbActionBox');

        if (currentCbBill.status === 'Cancelled') {
            alreadyCancelledBanner.style.display = 'block';
            alreadyCancelledText.innerHTML = `This bill was cancelled on <strong>${formatDateStr(currentCbBill.cancelled_at)}</strong> by <strong>${escapeHtml(currentCbBill.cancelled_by || 'ADMIN')}</strong>.<br>Reason: <em>"${escapeHtml(currentCbBill.cancellation_reason || 'N/A')}"</em>`;
            actionBox.style.display = 'none';
        } else {
            alreadyCancelledBanner.style.display = 'none';
            actionBox.style.display = 'flex';
            document.getElementById('cbCancellationReasonInput').value = '';
        }

        document.getElementById('cancelBillDetailsContainer').style.display = 'block';
    } catch (e) {
        console.error("Error searching bill for cancellation:", e);
        alert("Failed to search bill details. Please check connection.");
    }
}

/**
 * Resets search state in Cancelled Bills module
 */
function resetCancelBillSearch() {
    const input = document.getElementById('cancelBillSearchInput');
    if (input) input.value = '';
    const container = document.getElementById('cancelBillDetailsContainer');
    if (container) container.style.display = 'none';
    currentCbBill = null;
    currentCbItems = [];
}

/**
 * Confirms and executes bill cancellation with stock restoration
 */
async function confirmAndExecuteBillCancellation() {
    if (!currentCbBill) {
        alert("No bill loaded for cancellation.");
        return;
    }

    if (currentCbBill.status === 'Cancelled') {
        alert("This bill is already cancelled. Duplicate cancellation is prohibited.");
        return;
    }

    const reasonInput = document.getElementById('cbCancellationReasonInput');
    const reason = (reasonInput ? reasonInput.value : '').trim();

    if (!reason) {
        alert("Please enter a valid cancellation reason. It is mandatory for auditing.");
        if (reasonInput) reasonInput.focus();
        return;
    }

    const confirmMsg = `Are you sure you want to CANCEL Bill #${currentCbBill.invoice_number}?\n\n` +
        `Patient: ${currentCbBill.patient_name || 'N/A'}\n` +
        `Total Bill Amount: ₹${parseFloat(currentCbBill.net_amount || 0).toFixed(2)}\n` +
        `Cancellation Reason: "${reason}"\n\n` +
        `This will:\n` +
        `1. Update bill status to 'Cancelled'\n` +
        `2. Reverse unreturned medicine stock back into inventory batches\n` +
        `3. Record traceable inventory ledger and audit log entries\n\n` +
        `Confirm Cancellation?`;

    if (!confirm(confirmMsg)) {
        return;
    }

    const btn = document.getElementById('btnExecuteCancellation');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Processing Cancellation...`;
    }

    try {
        const username = document.getElementById('currentUsername')?.innerText?.trim() || 'ADMIN';
        const res = await fetch(`/api/pharmacy/sales/${currentCbBill.id}/cancel`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason, username })
        });
        const data = await res.json();

        if (data.success) {
            alert(`Bill #${currentCbBill.invoice_number} cancelled successfully!\nAll medicine stock has been restored to inventory.`);
            
            // Reload the bill to reflect updated Cancelled state
            await searchBillForCancellation(currentCbBill.invoice_number);

            // Refresh history and stats
            fetchCancelledBillsHistory();
            if (typeof loadDashboardStats === 'function') loadDashboardStats();
            if (typeof loadDashboardCharts === 'function') loadDashboardCharts();
            if (typeof fetchSalesRegister === 'function') fetchSalesRegister();
        } else {
            alert(`Cancellation Failed: ${data.message || 'Unknown error'}`);
        }
    } catch (e) {
        console.error("Error cancelling bill:", e);
        alert("Failed to execute cancellation due to network error.");
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<i class="fas fa-ban"></i> Cancel Bill & Reverse Stock`;
        }
    }
}

/**
 * Fetches and displays cancelled bills history
 */
async function fetchCancelledBillsHistory() {
    const search = (document.getElementById('cbHistorySearchInput')?.value || '').trim();
    const startDate = document.getElementById('cbHistoryStartDate')?.value || '';
    const endDate = document.getElementById('cbHistoryEndDate')?.value || '';

    let url = `/api/pharmacy/sales?status=Cancelled&limit=100`;
    if (search) url += `&search=${encodeURIComponent(search)}`;
    if (startDate && endDate) {
        url += `&startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`;
    } else if (startDate) {
        url += `&startDate=${encodeURIComponent(startDate)}`;
    } else if (endDate) {
        url += `&endDate=${encodeURIComponent(endDate)}`;
    }

    try {
        const res = await fetch(url);
        const data = await res.json();
        const tbody = document.getElementById('cbHistoryTableBody');
        const badge = document.getElementById('cbHistoryCountBadge');

        if (!tbody) return;
        tbody.innerHTML = '';

        if (!data.success || !data.sales || data.sales.length === 0) {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align: center; padding: 25px; color: #94a3b8;">No cancelled bills found for the selected filters.</td></tr>';
            if (badge) badge.innerText = `0 records`;
            return;
        }

        if (badge) badge.innerText = `${data.sales.length} records`;

        data.sales.forEach((s, idx) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${idx + 1}</td>
                <td><code style="font-weight: 700; color: #991b1b;">${escapeHtml(s.invoice_number)}</code></td>
                <td>${formatDateStr(s.sale_date)}</td>
                <td><strong>${escapeHtml(s.patient_name || '-')}</strong> ${s.uhid ? `<br><small style="color:#64748b;">UHID: ${escapeHtml(s.uhid)}</small>` : ''}</td>
                <td style="font-weight: 700;">₹${parseFloat(s.net_amount || 0).toFixed(2)}</td>
                <td>${formatDateStr(s.cancelled_at)}</td>
                <td><span style="color: #991b1b; font-style: italic;">${escapeHtml(s.cancellation_reason || 'N/A')}</span></td>
                <td><small>${escapeHtml(s.cancelled_by || 'ADMIN')}</small></td>
                <td><span class="badge badge-danger">Cancelled</span></td>
                <td style="text-align: center; white-space: nowrap;">
                    <button class="btn btn-outline" style="padding: 2px 7px; font-size: 11px; margin-right: 4px;" onclick="searchBillForCancellation('${escapeHtml(s.invoice_number)}')" title="View details in search box">
                        <i class="fas fa-eye"></i> Details
                    </button>
                    <button class="btn btn-outline" style="padding: 2px 7px; font-size: 11px;" onclick="printCancellationRecord('${escapeHtml(s.invoice_number)}')" title="Print Cancellation Certificate">
                        <i class="fas fa-print"></i> Print
                    </button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        console.error("Error fetching cancelled bills history:", e);
    }
}

/**
 * Resets filter inputs for Cancelled Bills History
 */
function resetCancelledBillsFilters() {
    const search = document.getElementById('cbHistorySearchInput');
    const start = document.getElementById('cbHistoryStartDate');
    const end = document.getElementById('cbHistoryEndDate');
    if (search) search.value = '';
    if (start) start.value = '';
    if (end) end.value = '';
    fetchCancelledBillsHistory();
}

/**
 * Generates and displays printable cancellation certificate
 */
async function printCancellationRecord(invoiceNo) {
    if (!invoiceNo) return;
    try {
        const res = await fetch(`/api/pharmacy/sales/${encodeURIComponent(invoiceNo)}`);
        const data = await res.json();
        if (!data.success || !data.sale) {
            alert("Could not load cancellation record.");
            return;
        }

        const s = data.sale;
        const items = data.items || [];

        document.getElementById('prnCbInvoiceNo').innerText = s.invoice_number;
        document.getElementById('prnCbSaleDate').innerText = formatDateStr(s.sale_date);
        document.getElementById('prnCbPatientName').innerText = s.patient_name || '-';
        document.getElementById('prnCbUhid').innerText = s.uhid || s.ipd_number || '-';
        document.getElementById('prnCbCancelDate').innerText = formatDateStr(s.cancelled_at);
        document.getElementById('prnCbCancelledBy').innerText = s.cancelled_by || 'ADMIN';
        document.getElementById('prnCbReason').innerText = s.cancellation_reason || 'N/A';
        document.getElementById('prnCbTotalAmount').innerText = parseFloat(s.net_amount || 0).toFixed(2);

        const tbody = document.getElementById('prnCbItemsBody');
        tbody.innerHTML = '';
        items.forEach((it, i) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${i + 1}</td>
                <td>${escapeHtml(it.medicine_name)}</td>
                <td>${escapeHtml(it.batch_number || '-')}</td>
                <td>${formatDateStr(it.expiry_date)}</td>
                <td>${it.quantity}</td>
                <td>₹${parseFloat(it.rate || 0).toFixed(2)}</td>
                <td>${it.gst_rate || 0}%</td>
                <td style="text-align: right;">₹${parseFloat(it.line_total || 0).toFixed(2)}</td>
            `;
            tbody.appendChild(tr);
        });

        openModal('printCancellationModal');
    } catch (e) {
        console.error("Error preparing cancellation print record:", e);
        alert("Failed to prepare cancellation record print.");
    }
}

// =========================================================================
// 8.C DEDICATED SALES RETURN – MEDICINE RETURN MODULE
// =========================================================================

let currentSrBill = null;
let currentSrItems = [];

/**
 * Opens dedicated Sales Return module
 */
function openSalesReturnModal() {
    openModal('salesReturnModal');
    resetSalesReturnSearch();

    // Default dates
    const todayStr = (typeof getHimsCurrentDate === 'function' ? getHimsCurrentDate() : new Date().toISOString().split('T')[0]);
    const startInput = document.getElementById('srHistoryStartDate');
    const endInput = document.getElementById('srHistoryEndDate');
    if (startInput && !startInput.value) {
        const d = new Date(todayStr);
        d.setDate(d.getDate() - 30);
        startInput.value = d.toISOString().split('T')[0];
    }
    if (endInput && !endInput.value) {
        endInput.value = todayStr;
    }

    fetchSalesReturnHistory();
}

/**
 * Searches an existing original sales bill for medicine return
 */
async function searchBillForSalesReturn(specificBillNo = null) {
    const input = document.getElementById('srBillSearchInput');
    const billNo = (specificBillNo || (input ? input.value : '')).trim();

    if (!billNo) {
        alert("Please enter an Original Bill / Invoice Number to search.");
        if (input) input.focus();
        return;
    }

    try {
        const res = await fetch(`/api/pharmacy/sales/${encodeURIComponent(billNo)}`);
        const data = await res.json();

        if (!data.success || !data.sale) {
            alert(data.message || `Original sales bill #${billNo} not found.`);
            document.getElementById('srBillInfoBanner').style.display = 'none';
            document.getElementById('srItemsContainer').style.display = 'none';
            currentSrBill = null;
            currentSrItems = [];
            return;
        }

        currentSrBill = data.sale;
        currentSrItems = data.items || [];

        // Display bill info banner
        document.getElementById('srBillNumberDisplay').innerText = currentSrBill.invoice_number;
        document.getElementById('srBillDateDisplay').innerText = formatDateStr(currentSrBill.sale_date);
        document.getElementById('srPatientNameDisplay').innerText = currentSrBill.patient_name || 'Walk-in Customer';
        document.getElementById('srUhidDisplay').innerText = currentSrBill.uhid || currentSrBill.ipd_number || '-';
        document.getElementById('srBillTotalDisplay').innerText = `₹${parseFloat(currentSrBill.net_amount || 0).toFixed(2)}`;
        document.getElementById('srPaymentModeDisplay').innerText = currentSrBill.payment_mode || 'Cash';

        const statusBadge = document.getElementById('srBillStatusBadge');
        if (currentSrBill.status === 'Completed') {
            statusBadge.className = 'badge badge-success';
            statusBadge.innerText = 'Completed';
        } else if (currentSrBill.status === 'Cancelled') {
            statusBadge.className = 'badge badge-danger';
            statusBadge.innerText = 'Cancelled';
        } else if (currentSrBill.status === 'Returned') {
            statusBadge.className = 'badge badge-warning';
            statusBadge.innerText = 'Returned';
        } else {
            statusBadge.className = 'badge badge-info';
            statusBadge.innerText = currentSrBill.status;
        }

        document.getElementById('srBillInfoBanner').style.display = 'block';

        // Check if Cancelled -> Disallow returns
        const cancelledNotice = document.getElementById('srCancelledBillNotice');
        const allReturnedNotice = document.getElementById('srAllReturnedNotice');
        const itemsContainer = document.getElementById('srItemsContainer');

        if (currentSrBill.status === 'Cancelled') {
            cancelledNotice.style.display = 'block';
            allReturnedNotice.style.display = 'none';
            itemsContainer.style.display = 'none';
            return;
        }
        cancelledNotice.style.display = 'none';

        // Check remaining returnable quantity across items
        const returnableItems = currentSrItems.filter(it => (it.quantity - (it.returned_qty || 0)) > 0);
        if (returnableItems.length === 0) {
            allReturnedNotice.style.display = 'block';
            itemsContainer.style.display = 'none';
            return;
        }
        allReturnedNotice.style.display = 'none';

        // Render Returnable Medicines Table
        const tbody = document.getElementById('srItemsTableBody');
        tbody.innerHTML = '';

        returnableItems.forEach((it, idx) => {
            const billedQty = it.quantity;
            const prevRet = it.returned_qty || 0;
            const remaining = billedQty - prevRet;
            const unitLineTotal = billedQty > 0 ? (it.line_total / billedQty) : it.rate;

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td style="text-align: center;">
                    <input type="checkbox" class="sr-item-select" data-id="${it.id}" onchange="onReturnItemChange(${it.id})">
                </td>
                <td>${idx + 1}</td>
                <td><code>${escapeHtml(it.medicine_code || '-')}</code></td>
                <td><strong>${escapeHtml(it.medicine_name)}</strong></td>
                <td><code>${escapeHtml(it.batch_number || '-')}</code></td>
                <td>${formatDateStr(it.expiry_date)}</td>
                <td>${billedQty}</td>
                <td>${prevRet}</td>
                <td><strong style="color: #0284c7; font-size: 13px;">${remaining}</strong></td>
                <td>₹${parseFloat(it.rate || 0).toFixed(2)}</td>
                <td>${it.discount_percent > 0 ? `${it.discount_percent}%` : '₹0'}</td>
                <td>${it.gst_rate || 0}%</td>
                <td>
                    <input type="number" id="srQty_${it.id}" class="sr-qty-input" min="1" max="${remaining}" value="${remaining}" 
                           style="width: 70px; padding: 4px 6px; font-size: 12px; font-weight: 700; border: 1px solid #cbd5e1; border-radius: 4px;" 
                           oninput="onReturnQtyInput(${it.id})" disabled>
                </td>
                <td style="text-align: right; font-weight: 700; color: #0284c7;">
                    <span id="srAmt_${it.id}">₹${parseFloat(unitLineTotal * remaining).toFixed(2)}</span>
                </td>
                <td>
                    <input type="text" id="srReason_${it.id}" placeholder="Item return reason..." 
                           style="width: 140px; padding: 4px 6px; font-size: 11.5px; border: 1px solid #cbd5e1; border-radius: 4px;" disabled>
                </td>
            `;
            tbody.appendChild(tr);
        });

        // Reset inputs and summary
        document.getElementById('srSelectAllCheck').checked = false;
        document.getElementById('srOverallReasonInput').value = '';
        document.getElementById('srStockActionSelect').value = 'Restock';
        document.getElementById('srRefundModeSelect').value = 'Credit Note';

        itemsContainer.style.display = 'block';
        updateReturnSummary();
    } catch (e) {
        console.error("Error searching bill for sales return:", e);
        alert("Failed to search sales bill for return. Please check connection.");
    }
}

/**
 * Resets search state in Sales Return module
 */
function resetSalesReturnSearch() {
    const input = document.getElementById('srBillSearchInput');
    if (input) input.value = '';
    const banner = document.getElementById('srBillInfoBanner');
    if (banner) banner.style.display = 'none';
    const container = document.getElementById('srItemsContainer');
    if (container) container.style.display = 'none';
    currentSrBill = null;
    currentSrItems = [];
}

/**
 * Master checkbox toggle for selecting/deselecting all eligible return items
 */
function toggleSelectAllReturnItems(isChecked) {
    const checkboxes = document.querySelectorAll('.sr-item-select');
    checkboxes.forEach(cb => {
        cb.checked = isChecked;
        const id = cb.dataset.id;
        const qtyInput = document.getElementById(`srQty_${id}`);
        const reasonInput = document.getElementById(`srReason_${id}`);
        if (qtyInput) qtyInput.disabled = !isChecked;
        if (reasonInput) reasonInput.disabled = !isChecked;
    });
    updateReturnSummary();
}

/**
 * Handles individual item checkbox toggle
 */
function onReturnItemChange(itemId) {
    const cb = document.querySelector(`.sr-item-select[data-id="${itemId}"]`);
    const isChecked = cb ? cb.checked : false;
    const qtyInput = document.getElementById(`srQty_${itemId}`);
    const reasonInput = document.getElementById(`srReason_${itemId}`);

    if (qtyInput) qtyInput.disabled = !isChecked;
    if (reasonInput) reasonInput.disabled = !isChecked;

    // Update master checkbox
    const allCbs = document.querySelectorAll('.sr-item-select');
    const masterCb = document.getElementById('srSelectAllCheck');
    if (masterCb) {
        masterCb.checked = Array.from(allCbs).every(c => c.checked);
    }

    updateReturnSummary();
}

/**
 * Handles quantity change for a return item with boundary validation
 */
function onReturnQtyInput(itemId) {
    const qtyInput = document.getElementById(`srQty_${itemId}`);
    if (!qtyInput) return;

    let val = parseInt(qtyInput.value, 10);
    const max = parseInt(qtyInput.max, 10);

    if (isNaN(val) || val <= 0) {
        val = 1;
    } else if (val > max) {
        alert(`Cannot return more than the remaining returnable quantity (${max} units).`);
        val = max;
        qtyInput.value = max;
    }

    // Update line refund amount display
    const item = currentSrItems.find(it => it.id === itemId);
    if (item) {
        const unitLineTotal = item.quantity > 0 ? (item.line_total / item.quantity) : item.rate;
        const lineRefund = Math.round(unitLineTotal * val * 100) / 100;
        const amtSpan = document.getElementById(`srAmt_${itemId}`);
        if (amtSpan) amtSpan.innerText = `₹${lineRefund.toFixed(2)}`;
    }

    updateReturnSummary();
}

/**
 * Recalculates return summary values
 */
function updateReturnSummary() {
    let selectedCount = 0;
    let totalQty = 0;
    let totalSubtotal = 0;
    let totalGst = 0;
    let totalReturnAmt = 0;

    const checkboxes = document.querySelectorAll('.sr-item-select:checked');
    checkboxes.forEach(cb => {
        const id = parseInt(cb.dataset.id, 10);
        const item = currentSrItems.find(it => it.id === id);
        const qtyInput = document.getElementById(`srQty_${id}`);
        const qty = qtyInput ? (parseInt(qtyInput.value, 10) || 0) : 0;

        if (item && qty > 0) {
            selectedCount++;
            totalQty += qty;

            const billedQty = item.quantity || 1;
            const unitTaxable = (item.taxable_amount || 0) / billedQty;
            const unitTax = ((item.cgst_amount || 0) + (item.sgst_amount || 0) + (item.igst_amount || 0)) / billedQty;
            const unitLineTotal = (item.line_total || 0) / billedQty;

            totalSubtotal += (unitTaxable * qty);
            totalGst += (unitTax * qty);
            totalReturnAmt += (unitLineTotal * qty);
        }
    });

    document.getElementById('srSummaryItemCount').innerText = selectedCount;
    document.getElementById('srSummaryQty').innerText = totalQty;
    document.getElementById('srSummarySubtotal').innerText = `₹${totalSubtotal.toFixed(2)}`;
    document.getElementById('srSummaryGst').innerText = `₹${totalGst.toFixed(2)}`;
    document.getElementById('srSummaryTotal').innerText = `₹${totalReturnAmt.toFixed(2)}`;
}

/**
 * Confirms and processes Sales Return
 */
async function confirmAndProcessSalesReturn() {
    if (!currentSrBill) {
        alert("No bill loaded for return.");
        return;
    }

    if (currentSrBill.status === 'Cancelled') {
        alert("Cancelled bills cannot be returned.");
        return;
    }

    const checkedItems = document.querySelectorAll('.sr-item-select:checked');
    if (checkedItems.length === 0) {
        alert("Please select at least one medicine item to return.");
        return;
    }

    const returnPayloadItems = [];
    checkedItems.forEach(cb => {
        const id = parseInt(cb.dataset.id, 10);
        const qtyInput = document.getElementById(`srQty_${id}`);
        const qty = qtyInput ? parseInt(qtyInput.value, 10) : 0;
        const reasonInput = document.getElementById(`srReason_${id}`);
        const reason = reasonInput ? reasonInput.value.trim() : '';

        if (qty > 0) {
            returnPayloadItems.push({
                sale_item_id: id,
                quantity: qty,
                reason
            });
        }
    });

    if (returnPayloadItems.length === 0) {
        alert("Please specify valid return quantities greater than zero.");
        return;
    }

    const overallReasonInput = document.getElementById('srOverallReasonInput');
    const overallReason = (overallReasonInput ? overallReasonInput.value : '').trim();
    if (!overallReason) {
        alert("Please enter a return reason. It is mandatory for auditing and documentation.");
        if (overallReasonInput) overallReasonInput.focus();
        return;
    }

    const stockAction = document.getElementById('srStockActionSelect').value;
    const refundMode = document.getElementById('srRefundModeSelect').value;
    const returnTotalDisplay = document.getElementById('srSummaryTotal').innerText;

    const confirmMsg = `Confirm Medicine Sales Return for Bill #${currentSrBill.invoice_number}?\n\n` +
        `Patient: ${currentSrBill.patient_name || 'N/A'}\n` +
        `Total Returning Items: ${returnPayloadItems.length}\n` +
        `Total Return / Credit Amount: ${returnTotalDisplay}\n` +
        `Stock Action: ${stockAction}\n` +
        `Refund / Credit Mode: ${refundMode}\n` +
        `Reason: "${overallReason}"\n\n` +
        `Process this return?`;

    if (!confirm(confirmMsg)) {
        return;
    }

    const btn = document.getElementById('btnSubmitSalesReturn');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Processing Return...`;
    }

    try {
        const username = document.getElementById('currentUsername')?.innerText?.trim() || 'PHARMACIST';
        const res = await fetch(`/api/pharmacy/sales/return`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sale_id: currentSrBill.id,
                items: returnPayloadItems,
                reason: overallReason,
                stock_action: stockAction,
                refund_mode: refundMode,
                username
            })
        });

        const data = await res.json();
        if (data.success) {
            alert(`Sales Return Processed Successfully!\n\nSales Return No: ${data.return_number}\nReturn Amount: ₹${parseFloat(data.refund_amount || 0).toFixed(2)}\nMode: ${refundMode}`);

            // Refresh original bill view to reflect new remaining quantities
            await searchBillForSalesReturn(currentSrBill.invoice_number);

            // Refresh history and stats
            fetchSalesReturnHistory();
            if (typeof loadDashboardStats === 'function') loadDashboardStats();
            if (typeof loadDashboardCharts === 'function') loadDashboardCharts();
            if (typeof fetchSalesRegister === 'function') fetchSalesRegister();

            // Open printable return receipt
            printSalesReturnReceipt(data.return_number || data.return_id);
        } else {
            alert(`Sales Return Failed: ${data.message || 'Unknown error'}`);
        }
    } catch (e) {
        console.error("Error processing sales return:", e);
        alert("Failed to process sales return due to network error.");
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = `<i class="fas fa-check-circle"></i> Process Medicine Return`;
        }
    }
}

/**
 * Fetches and displays sales return history
 */
async function fetchSalesReturnHistory() {
    const search = (document.getElementById('srHistorySearchInput')?.value || '').trim();
    const startDate = document.getElementById('srHistoryStartDate')?.value || '';
    const endDate = document.getElementById('srHistoryEndDate')?.value || '';

    let url = `/api/pharmacy/sales/returns?limit=100`;
    if (search) url += `&search=${encodeURIComponent(search)}`;
    if (startDate && endDate) {
        url += `&startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`;
    } else if (startDate) {
        url += `&startDate=${encodeURIComponent(startDate)}`;
    } else if (endDate) {
        url += `&endDate=${encodeURIComponent(endDate)}`;
    }

    try {
        const res = await fetch(url);
        const data = await res.json();
        const tbody = document.getElementById('srHistoryTableBody');
        const badge = document.getElementById('srHistoryCountBadge');

        if (!tbody) return;
        tbody.innerHTML = '';

        if (!data.success || !data.returns || data.returns.length === 0) {
            tbody.innerHTML = '<tr><td colspan="11" style="text-align: center; padding: 25px; color: #94a3b8;">No sales returns found for the selected filters.</td></tr>';
            if (badge) badge.innerText = `0 records`;
            return;
        }

        if (badge) badge.innerText = `${data.returns.length} records`;

        data.returns.forEach((r, idx) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${idx + 1}</td>
                <td><code style="font-weight: 700; color: #0284c7;">${escapeHtml(r.return_number)}</code></td>
                <td><code>${escapeHtml(r.invoice_number)}</code></td>
                <td>${formatDateStr(r.return_date)}</td>
                <td><strong>${escapeHtml(r.patient_name || '-')}</strong> ${r.uhid ? `<br><small style="color:#64748b;">UHID: ${escapeHtml(r.uhid)}</small>` : ''}</td>
                <td><small style="color:#334155;">${escapeHtml(r.items_summary || `${r.item_count || 0} items`)}</small></td>
                <td style="font-weight: 700;">${r.total_qty || 0}</td>
                <td style="font-weight: 700; color: #0284c7;">₹${parseFloat(r.refund_amount || 0).toFixed(2)}</td>
                <td><span class="badge ${r.refund_mode === 'Cash' ? 'badge-success' : 'badge-info'}">${escapeHtml(r.refund_mode || 'Credit Note')}</span></td>
                <td><small>${escapeHtml(r.created_by || 'PHARMACIST')}</small></td>
                <td style="text-align: center; white-space: nowrap;">
                    <button class="btn btn-outline" style="padding: 2px 7px; font-size: 11px; margin-right: 4px;" onclick="searchBillForSalesReturn('${escapeHtml(r.invoice_number)}')" title="View original bill">
                        <i class="fas fa-file-invoice"></i> Bill
                    </button>
                    <button class="btn btn-outline" style="padding: 2px 7px; font-size: 11px;" onclick="printSalesReturnReceipt('${escapeHtml(r.return_number)}')" title="Print Return Receipt / Credit Note">
                        <i class="fas fa-print"></i> Receipt
                    </button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    } catch (e) {
        console.error("Error fetching sales return history:", e);
    }
}

/**
 * Resets filter inputs for Sales Return History
 */
function resetSalesReturnFilters() {
    const search = document.getElementById('srHistorySearchInput');
    const start = document.getElementById('srHistoryStartDate');
    const end = document.getElementById('srHistoryEndDate');
    if (search) search.value = '';
    if (start) start.value = '';
    if (end) end.value = '';
    fetchSalesReturnHistory();
}

/**
 * Generates and displays printable sales return receipt / credit note
 */
async function printSalesReturnReceipt(returnNoOrId) {
    if (!returnNoOrId) return;
    try {
        const res = await fetch(`/api/pharmacy/sales/returns/${encodeURIComponent(returnNoOrId)}`);
        const data = await res.json();
        if (!data.success || !data.return_record) {
            alert("Could not load sales return record.");
            return;
        }

        const r = data.return_record;
        const items = data.items || [];

        document.getElementById('prnSrReturnNo').innerText = r.return_number;
        document.getElementById('prnSrReturnDate').innerText = formatDateStr(r.return_date);
        document.getElementById('prnSrInvoiceNo').innerText = r.invoice_number;
        document.getElementById('prnSrSaleDate').innerText = formatDateStr(r.sale_date);
        document.getElementById('prnSrPatientName').innerText = r.patient_name || '-';
        document.getElementById('prnSrUhid').innerText = r.uhid || r.ipd_number || '-';
        document.getElementById('prnSrRefundMode').innerText = r.refund_mode || 'Credit Note';
        document.getElementById('prnSrProcessedBy').innerText = r.created_by || 'PHARMACIST';
        document.getElementById('prnSrReason').innerText = r.reason || 'Patient medicine return';
        document.getElementById('prnSrTotalAmount').innerText = parseFloat(r.refund_amount || 0).toFixed(2);
        document.getElementById('prnSrStockAction').innerText = r.stock_action === 'Restock' ? 'Restocked to Active Inventory' : r.stock_action;

        const tbody = document.getElementById('prnSrItemsBody');
        tbody.innerHTML = '';
        items.forEach((it, i) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${i + 1}</td>
                <td><strong>${escapeHtml(it.medicine_name || '-')}</strong> ${it.medicine_code ? `(${escapeHtml(it.medicine_code)})` : ''}</td>
                <td><code>${escapeHtml(it.batch_number || '-')}</code></td>
                <td style="font-weight: 700;">${it.quantity}</td>
                <td>₹${parseFloat(it.refund_rate || 0).toFixed(2)}</td>
                <td>₹${parseFloat(it.tax_refund || 0).toFixed(2)}</td>
                <td style="text-align: right; font-weight: 700;">₹${parseFloat(it.total_refund || 0).toFixed(2)}</td>
            `;
            tbody.appendChild(tr);
        });

        openModal('printSalesReturnModal');
    } catch (e) {
        console.error("Error preparing sales return receipt:", e);
        alert("Failed to prepare sales return receipt print.");
    }
}

/**
 * Helper to print an HTML container element cleanly using the isolated print engine
 */
function printElementContent(elementId) {
    const el = document.getElementById(elementId);
    if (!el) {
        window.print();
        return;
    }
    if (typeof printHtmlContent === 'function') {
        printHtmlContent(document.title || "Hospital Document", el.innerHTML);
    } else {
        window.print();
    }
}

function openIPDIssueModal() {
    openFastBillingModal();
    document.getElementById('posPatientType').value = 'IPD';
    onPatientTypeChange();
}

// =========================================================================
// DEDICATED IN-APP CURRENT ADMISSIONS WORKSPACE & IPD INTEGRATION
// =========================================================================

let cachedAdmissions = [];
let admissionsSearchTimer = null;
let currentQuickFilter = null; // 'assigned', 'unassigned'

/**
 * Opens dedicated in-app Current Admissions workspace view
 */
function openCurrentAdmissionsView() {
    closeAllModals();
    try {
        sessionStorage.setItem('hims_pharmacy_workspace', 'admissions');
    } catch(e) {}

    const dash = document.getElementById('dashboardWorkspace');
    const ord = document.getElementById('ordersWorkspace');
    const adm = document.getElementById('admissionsWorkspace');
    const rx = document.getElementById('prescriptionsWorkspace');
    if (dash) dash.style.display = 'none';
    if (ord) ord.style.display = 'none';
    if (adm) adm.style.display = 'flex';
    if (rx) rx.style.display = 'none';

    // Update URL query parameter cleanly without reloading
    const url = new URL(window.location);
    if (url.searchParams.get('view') !== 'admissions') {
        url.searchParams.set('view', 'admissions');
        window.history.pushState({}, '', url.toString());
    }

    document.querySelectorAll('.top-menu-bar .nav-item').forEach(el => el.classList.remove('active'));
    const ipdNav = document.getElementById('navCurrentAdmissions') || document.getElementById('navIpdPharmacy');
    if (ipdNav) ipdNav.classList.add('active');

    loadCurrentAdmissions();
}

/**
 * Backward compatibility alias (replaces legacy JS alert)
 */
function openIPDAdmissionsModal() {
    openCurrentAdmissionsView();
}

/**
 * Loads real active inpatient admissions from the authoritative database API
 */
async function loadCurrentAdmissions(forceRefresh = false) {
    const errorBanner = document.getElementById('admErrorBanner');
    const tbody = document.getElementById('admissionsTableBody');
    if (errorBanner) errorBanner.style.display = 'none';

    if (tbody && (!cachedAdmissions.length || forceRefresh)) {
        tbody.innerHTML = `
            <tr>
                <td colspan="13" style="text-align: center; padding: 35px; color: #94a3b8;">
                    <i class="fas fa-spinner fa-spin" style="font-size: 20px; color: var(--primary-blue);"></i><br><br>
                    Loading active inpatient admissions from hospital database...
                </td>
            </tr>
        `;
    }

    const q = document.getElementById('admSearchInput')?.value.trim() || '';
    const dept = document.getElementById('admDeptFilter')?.value || 'ALL';
    const ward = document.getElementById('admWardFilter')?.value || 'ALL';
    const date = document.getElementById('admDateFilter')?.value || '';

    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (dept && dept !== 'ALL') params.set('department', dept);
    if (ward && ward !== 'ALL') params.set('ward', ward);
    if (date) params.set('date', date);

    try {
        const res = await fetch(`/api/pharmacy/ipd/admissions?${params.toString()}`);
        if (!res.ok) {
            throw new Error(`Server returned HTTP ${res.status}`);
        }
        const data = await res.json();
        if (!data.success) {
            throw new Error(data.message || 'Failed to load admissions');
        }

        cachedAdmissions = data.admissions || [];

        // Populate department filter options if not already initialized
        const deptSelect = document.getElementById('admDeptFilter');
        if (deptSelect && deptSelect.options.length <= 1 && data.departments && data.departments.length) {
            const currentVal = deptSelect.value;
            deptSelect.innerHTML = '<option value="ALL">All Departments</option>' + 
                data.departments.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
            deptSelect.value = currentVal;
        }

        // Populate ward filter options if not already initialized
        const wardSelect = document.getElementById('admWardFilter');
        if (wardSelect && wardSelect.options.length <= 1 && data.wards && data.wards.length) {
            const currentVal = wardSelect.value;
            wardSelect.innerHTML = '<option value="ALL">All Wards</option>' + 
                data.wards.map(w => `<option value="${escapeHtml(w)}">${escapeHtml(w)}</option>`).join('');
            wardSelect.value = currentVal;
        }

        // Update KPI Counters
        const totalActive = data.total_active !== undefined ? data.total_active : cachedAdmissions.length;
        const assignedCount = cachedAdmissions.filter(a => a.ward && a.ward.trim() && a.bed_number && a.bed_number.trim()).length;
        const unassignedCount = cachedAdmissions.filter(a => !a.ward || !a.ward.trim() || !a.bed_number || !a.bed_number.trim()).length;
        const totalDepts = (data.departments && data.departments.length) || 0;

        const kpiTotalEl = document.getElementById('kpiAdmTotal');
        if (kpiTotalEl) kpiTotalEl.innerText = totalActive;

        const kpiAssignedEl = document.getElementById('kpiAdmAssigned');
        if (kpiAssignedEl) kpiAssignedEl.innerText = assignedCount;

        const kpiUnassignedEl = document.getElementById('kpiAdmUnassigned');
        if (kpiUnassignedEl) kpiUnassignedEl.innerText = unassignedCount;

        const kpiDeptEl = document.getElementById('kpiAdmDepartments');
        if (kpiDeptEl) kpiDeptEl.innerText = totalDepts;

        const admBadgeEl = document.getElementById('admTotalBadge');
        if (admBadgeEl) admBadgeEl.innerText = `${totalActive} Admitted`;

        const refreshedEl = document.getElementById('admLastRefreshed');
        if (refreshedEl) {
            const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            refreshedEl.innerHTML = `<i class="far fa-clock"></i> Last refreshed at ${timeStr}`;
        }

        renderAdmissionsTable(cachedAdmissions);

    } catch (err) {
        console.error("Error loading admissions:", err);
        if (errorBanner) {
            errorBanner.style.display = 'flex';
            const msgEl = document.getElementById('admErrorMessage');
            if (msgEl) msgEl.innerHTML = `<i class="fas fa-exclamation-triangle"></i> Unable to load admissions: ${escapeHtml(err.message)}`;
        }
        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="13" style="text-align: center; padding: 40px; color: #dc2626;">
                        <i class="fas fa-exclamation-circle" style="font-size: 24px; margin-bottom: 8px;"></i>
                        <div style="font-size: 13px; font-weight: 600;">Unable to connect to hospital admissions service</div>
                        <div style="font-size: 11.5px; color: #64748b; margin-top: 4px;">Please verify database connectivity and try again.</div>
                        <button class="btn btn-outline" style="margin-top: 10px; padding: 4px 12px; font-size: 11px;" onclick="loadCurrentAdmissions(true)">
                            <i class="fas fa-sync"></i> Retry
                        </button>
                    </td>
                </tr>
            `;
        }
    }
}

/**
 * Renders the admissions table with formatted fields and action triggers
 */
function renderAdmissionsTable(admissions) {
    const tbody = document.getElementById('admissionsTableBody');
    if (!tbody) return;

    let list = admissions || [];

    // Apply quick counter filter if active
    if (currentQuickFilter === 'assigned') {
        list = list.filter(a => a.ward && a.ward.trim() && a.bed_number && a.bed_number.trim());
    } else if (currentQuickFilter === 'unassigned') {
        list = list.filter(a => !a.ward || !a.ward.trim() || !a.bed_number || !a.bed_number.trim());
    }

    const countBadge = document.getElementById('admTableCountBadge');
    if (countBadge) countBadge.innerText = `${list.length} records`;

    const statusLabel = document.getElementById('admFilterStatusLabel');
    if (statusLabel) {
        if (currentQuickFilter === 'assigned') {
            statusLabel.innerHTML = `Showing ward/bed allocated admissions (<strong>${list.length}</strong>)`;
        } else if (currentQuickFilter === 'unassigned') {
            statusLabel.innerHTML = `Showing unassigned bed allocations (<strong>${list.length}</strong>)`;
        } else if (admissions.length !== cachedAdmissions.length) {
            statusLabel.innerHTML = `Filtered: <strong>${list.length}</strong> of ${cachedAdmissions.length} active records`;
        } else {
            statusLabel.innerHTML = `Showing all <strong>${list.length}</strong> active inpatient records`;
        }
    }

    if (list.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="13" style="text-align: center; padding: 45px 20px; color: #64748b;">
                    <i class="fas fa-bed" style="font-size: 32px; color: #cbd5e1; margin-bottom: 10px;"></i>
                    <div style="font-size: 14px; font-weight: 600; color: #334155;">No Current Inpatient Admissions Found</div>
                    <div style="font-size: 12px; color: #94a3b8; margin-top: 4px;">No active admissions match your search or filter criteria.</div>
                    <button class="btn btn-outline" style="margin-top: 12px; padding: 4px 12px; font-size: 11px;" onclick="resetAdmissionsFilters()">
                        <i class="fas fa-undo"></i> Clear All Filters
                    </button>
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = list.map((a, idx) => {
        const sNo = idx + 1;
        const ipd = escapeHtml(a.ipd_number || '-');
        const uhid = a.uhid ? escapeHtml(a.uhid) : '<span style="color: #94a3b8; font-style: italic;">Not Assigned</span>';
        const name = escapeHtml(a.patient_name || 'Unknown Patient');
        const age = a.age ? escapeHtml(a.age) : '-';
        const gender = a.gender ? escapeHtml(a.gender) : '';
        const ageGender = gender ? `${age} / ${gender}` : age;
        const dept = a.department ? escapeHtml(a.department) : '<span style="color: #94a3b8; font-style: italic;">Not Assigned</span>';
        const ward = (a.ward && a.ward.trim()) ? `<strong>${escapeHtml(a.ward)}</strong>` : '<span style="color: #94a3b8; font-style: italic;">Not Assigned</span>';
        const bed = (a.bed_number && a.bed_number.trim()) ? `<span class="badge badge-warning" style="font-weight: 600; font-family: monospace;">${escapeHtml(a.bed_number)}</span>` : '<span style="color: #94a3b8; font-style: italic;">Not Assigned</span>';
        const admDate = a.admission_date ? escapeHtml(a.admission_date) : '-';
        const admTime = a.admission_time ? escapeHtml(a.admission_time) : '-';
        const doctor = (a.attending_doctor || a.doctor_name) ? escapeHtml(a.attending_doctor || a.doctor_name) : '<span style="color: #94a3b8; font-style: italic;">Not Assigned</span>';
        const status = `<span class="badge badge-success"><i class="fas fa-check-circle"></i> ${escapeHtml(a.status || 'Admitted')}</span>`;

        return `
            <tr style="transition: background 0.15s ease;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background=''">
                <td style="text-align: center; font-weight: 600; color: #64748b;">${sNo}</td>
                <td><strong style="color: var(--primary-blue); font-family: monospace;">${ipd}</strong></td>
                <td><span style="font-family: monospace; font-weight: 600; color: #334155;">${uhid}</span></td>
                <td><strong style="color: #0f172a;">${name}</strong></td>
                <td style="text-align: center; color: #475569;">${ageGender}</td>
                <td style="color: #334155;">${dept}</td>
                <td style="color: #0f172a;">${ward}</td>
                <td style="text-align: center;">${bed}</td>
                <td style="color: #475569;">${admDate}</td>
                <td style="color: #64748b;">${admTime}</td>
                <td style="color: #334155;">${doctor}</td>
                <td style="text-align: center;">${status}</td>
                <td style="text-align: center; white-space: nowrap;">
                    <button class="btn btn-outline" style="padding: 3px 8px; font-size: 11px; margin-right: 4px;" onclick="viewAdmissionDetails('${escapeHtml(a.ipd_number)}')" title="View Patient & Admission Details">
                        <i class="fas fa-eye"></i> Details
                    </button>
                    <button class="btn btn-primary" style="padding: 3px 8px; font-size: 11px;" onclick="openIPDIssueForAdmission('${escapeHtml(a.ipd_number)}')" title="Inpatient Medicine Issue (POS)">
                        <i class="fas fa-syringe"></i> Issue Meds
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

/**
 * Debounced search handler for real-time filtering
 */
function debounceAdmissionsSearch() {
    clearTimeout(admissionsSearchTimer);
    admissionsSearchTimer = setTimeout(() => {
        applyAdmissionsFilters();
    }, 300);
}

/**
 * Applies search and multi-criteria filters to admissions
 */
function applyAdmissionsFilters() {
    currentQuickFilter = null;
    loadCurrentAdmissions();
}

/**
 * Resets all admissions filters to initial view
 */
function resetAdmissionsFilters() {
    currentQuickFilter = null;
    const sInput = document.getElementById('admSearchInput');
    if (sInput) sInput.value = '';
    const dFilter = document.getElementById('admDeptFilter');
    if (dFilter) dFilter.value = 'ALL';
    const wFilter = document.getElementById('admWardFilter');
    if (wFilter) wFilter.value = 'ALL';
    const dtFilter = document.getElementById('admDateFilter');
    if (dtFilter) dtFilter.value = '';
    loadCurrentAdmissions();
}

/**
 * Quick filter by ward allocation status
 */
function filterAdmissionsByQuickStatus(type) {
    currentQuickFilter = type;
    renderAdmissionsTable(cachedAdmissions);
}

/**
 * Opens detailed admission view modal including patient demographics and medicine history
 */
async function viewAdmissionDetails(ipdNumber) {
    if (!ipdNumber) return;
    openModal('admissionDetailsModal');

    // Reset modal fields with loading state
    document.getElementById('modalAdmPatientName').innerText = 'Loading...';
    document.getElementById('modalAdmIpdNumber').innerText = ipdNumber;
    document.getElementById('modalAdmStatusBadge').innerText = 'Admitted';
    document.getElementById('modalAdmUhid').innerText = '-';
    document.getElementById('modalAdmAgeGender').innerText = '-';
    document.getElementById('modalAdmPhone').innerText = '-';
    document.getElementById('modalAdmCategory').innerText = '-';
    document.getElementById('modalAdmAddress').innerText = '-';
    document.getElementById('modalAdmDate').innerText = '-';
    document.getElementById('modalAdmTime').innerText = '-';
    document.getElementById('modalAdmDept').innerText = '-';
    document.getElementById('modalAdmWard').innerText = '-';
    document.getElementById('modalAdmBed').innerText = '-';
    document.getElementById('modalAdmDoctor').innerText = '-';
    document.getElementById('modalAdmMedCountBadge').innerText = 'Loading...';
    document.getElementById('modalAdmMedTableBody').innerHTML = `
        <tr>
            <td colspan="7" style="text-align: center; padding: 18px; color: #94a3b8;">
                <i class="fas fa-spinner fa-spin"></i> Loading admission records and medicine history...
            </td>
        </tr>
    `;

    try {
        const res = await fetch(`/api/pharmacy/ipd/admissions/${encodeURIComponent(ipdNumber)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!data.success || !data.admission) {
            alert(data.message || 'Admission details not found.');
            closeModal('admissionDetailsModal');
            return;
        }

        const a = data.admission;
        document.getElementById('modalAdmPatientName').innerText = a.patient_name || 'Unknown Patient';
        document.getElementById('modalAdmIpdNumber').innerText = a.ipd_number || ipdNumber;
        document.getElementById('modalAdmStatusBadge').innerText = a.status || 'Admitted';
        document.getElementById('modalAdmUhid').innerText = a.uhid || 'Not Assigned';
        document.getElementById('modalAdmAgeGender').innerText = `${a.age || '-'}${a.gender ? ' / ' + a.gender : ''}`;
        document.getElementById('modalAdmPhone').innerText = a.phone || a.mobile || 'Not Available';
        document.getElementById('modalAdmCategory').innerText = a.category || a.panel_name || 'General Inpatient';
        document.getElementById('modalAdmAddress').innerText = a.address || a.city || 'Not Provided';
        document.getElementById('modalAdmDate').innerText = a.admission_date || '-';
        document.getElementById('modalAdmTime').innerText = a.admission_time || '-';
        document.getElementById('modalAdmDept').innerText = a.department || 'Not Assigned';
        document.getElementById('modalAdmWard').innerText = a.ward || 'Not Assigned';
        document.getElementById('modalAdmBed').innerText = a.bed_number || 'Not Assigned';
        document.getElementById('modalAdmDoctor').innerText = a.attending_doctor || a.doctor_name || 'Not Assigned';

        // Connect the Issue Meds button in the modal footer
        const btnIssue = document.getElementById('btnModalIssueMeds');
        if (btnIssue) {
            btnIssue.onclick = () => {
                closeModal('admissionDetailsModal');
                openIPDIssueForAdmission(a.ipd_number);
            };
        }

        // Render pharmacy dispensing history for this admission
        const issues = data.medicine_issues || [];
        document.getElementById('modalAdmMedCountBadge').innerText = `${issues.length} items issued`;
        const medTableBody = document.getElementById('modalAdmMedTableBody');

        if (issues.length === 0) {
            medTableBody.innerHTML = `
                <tr>
                    <td colspan="7" style="text-align: center; color: #64748b; padding: 18px;">
                        <i class="fas fa-info-circle"></i> No pharmacy medicine issues recorded for this inpatient admission yet.
                    </td>
                </tr>
            `;
        } else {
            medTableBody.innerHTML = issues.map(item => `
                <tr>
                    <td>${escapeHtml(formatDateStr(item.invoice_date))}</td>
                    <td><strong style="color: var(--primary-blue); font-family: monospace;">${escapeHtml(item.invoice_number || '-')}</strong></td>
                    <td><strong>${escapeHtml(item.medicine_name || '-')}</strong></td>
                    <td><span class="badge badge-outline" style="font-family: monospace;">${escapeHtml(item.batch_number || '-')}</span></td>
                    <td style="text-align: right; font-weight: 600;">${item.quantity || 0}</td>
                    <td style="text-align: right;">₹${parseFloat(item.sale_rate || 0).toFixed(2)}</td>
                    <td style="text-align: right; font-weight: 700; color: #0f172a;">₹${parseFloat(item.total_amount || 0).toFixed(2)}</td>
                </tr>
            `).join('');
        }

    } catch (e) {
        console.error("Error loading admission details:", e);
        alert("Failed to load admission details. Please check network connectivity.");
        closeModal('admissionDetailsModal');
    }
}

/**
 * Seamlessly opens Inpatient Medicine Issue POS workflow with pre-filled patient info
 * Safe: Does NOT automatically dispense medicines or deduct stock.
 */
async function openIPDIssueForAdmission(ipdNumber) {
    if (!ipdNumber) return;

    try {
        let adm = cachedAdmissions.find(a => a.ipd_number === ipdNumber);
        if (!adm) {
            const res = await fetch(`/api/pharmacy/ipd/admissions/${encodeURIComponent(ipdNumber)}`);
            const data = await res.json();
            if (data.success && data.admission) {
                adm = data.admission;
            }
        }

        if (!adm) {
            alert('Admission record could not be found.');
            return;
        }

        // Verify that the admission is still active
        if (adm.status && adm.status.toLowerCase() !== 'admitted') {
            alert(`This admission is currently marked as '${adm.status}'. Inpatient medicine issues can only be opened for active admissions.`);
            return;
        }

        // Open POS billing modal in IPD mode
        openFastBillingModal();

        const typeEl = document.getElementById('posPatientType');
        if (typeEl) {
            typeEl.value = 'IPD';
            onPatientTypeChange();
        }

        const uhidEl = document.getElementById('posUhid');
        if (uhidEl) uhidEl.value = adm.uhid || '';

        const nameEl = document.getElementById('posPatientName');
        if (nameEl) nameEl.value = adm.patient_name || '';

        const phoneEl = document.getElementById('posPatientPhone');
        if (phoneEl) phoneEl.value = adm.phone || adm.mobile || '';

        const docEl = document.getElementById('posDoctorName');
        if (docEl) docEl.value = adm.attending_doctor || adm.doctor_name || '';

        const wardBedEl = document.getElementById('posWardBed');
        if (wardBedEl) {
            const wardStr = adm.ward || 'Not Assigned';
            const bedStr = adm.bed_number ? ` (Bed: ${adm.bed_number})` : '';
            wardBedEl.value = `${adm.ipd_number} | ${wardStr}${bedStr}`;
        }

        // Focus search input so pharmacist can quickly look up medicines to add
        setTimeout(() => {
            const searchInput = document.getElementById('posMedicineSearchInput');
            if (searchInput) searchInput.focus();
        }, 150);

    } catch (e) {
        console.error("Error preparing IPD medicine issue:", e);
        alert("Failed to prepare inpatient medicine issue. Please try again.");
    }
}

function openOPDIssueModal() {
    openFastBillingModal();
    document.getElementById('posPatientType').value = 'OPD';
    onPatientTypeChange();
}

function openPrescriptionModal() {
    openPrescriptionsView();
}

function openDailyCashSummaryModal() {
    document.getElementById('reportTypeSelect').value = 'daily-sales';
    openReportsModal();
}

function openPatientDuesModal() {
    document.getElementById('salesTypeFilter').value = '';
    openSalesRegisterModal();
}

function openSupplierPaymentModal() {
    openSupplierListModal();
}

function openPharmacySettingsModal() {
    openModal('settingsModal');
}

function openAuditLogsModal() {
    document.getElementById('reportTypeSelect').value = 'audit-report';
    openReportsModal();
}

function savePharmacySettings(e) {
    e.preventDefault();
    const settings = {
        pharmacy_name: document.getElementById('cfgPharmName').value,
        dl_number: document.getElementById('cfgDlNo').value,
        gstin: document.getElementById('cfgGstin').value,
        default_gst_rate: document.getElementById('cfgDefGst').value,
        low_stock_threshold: document.getElementById('cfgLowStock').value,
        near_expiry_days: document.getElementById('cfgNearExpDays').value,
        invoice_prefix: document.getElementById('cfgInvPrefix').value,
        purchase_prefix: document.getElementById('cfgPurchPrefix').value
    };

    fetch('/api/pharmacy/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings, username: document.getElementById('currentUsername').innerText || 'ADMIN' })
    }).then(r => r.json()).then(d => {
        alert(d.message);
        closeModal('settingsModal');
    });
}

function escapeHtml(text) {
    if (!text) return '';
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function formatDateStr(dStr) {
    if (!dStr) return '-';
    if (window.GlobalDateUtils && typeof window.GlobalDateUtils.formatDate === 'function') {
        const res = window.GlobalDateUtils.formatDate(dStr);
        return res === 'INVALID DATE' ? dStr : res;
    }
    try {
        const clean = String(dStr).trim().split('T')[0].split(' ')[0];
        if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
            const p = clean.split('-');
            return `${p[2]}-${p[1]}-${p[0]}`;
        }
        const d = new Date(dStr);
        if (isNaN(d.getTime())) return dStr;
        return String(d.getDate()).padStart(2, '0') + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + d.getFullYear();
    } catch (e) {
        return dStr;
    }
}

// =========================================================================
// 12. PHARMACY MEDICINE ORDERS & PRESCRIPTION INTEGRATION FRONTEND
// =========================================================================

let currentActiveOrderData = null;
let currentOrderTab = 'ALL';
let orderFilterDebounceTimer = null;
let cachedMedicineOrders = [];
let currentOrdersFilterDate = '';

function getSystemTodayYMD() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

function initOrdersDateFilter(forceToday = false) {
    if (forceToday || !currentOrdersFilterDate) {
        currentOrdersFilterDate = getSystemTodayYMD();
    }
    syncOrdersDateInputUI(currentOrdersFilterDate);
}

function syncOrdersDateInputUI(ymd) {
    const input = document.getElementById('ordersFilterDate');
    const todayStr = getSystemTodayYMD();
    if (input) {
        input.setAttribute('max', todayStr);
        if (input._flatpickr) {
            input._flatpickr.set('maxDate', todayStr);
            input._flatpickr.setDate(ymd, false);
        } else {
            input.value = ymd;
        }
    }
    updateOrdersDateDisplayBadge(ymd);
}

function updateOrdersDateDisplayBadge(ymd) {
    const displayEl = document.getElementById('ordersFilterDateDisplay');
    if (displayEl) {
        displayEl.innerText = formatDateStr(ymd);
    }
}

function onOrdersDateFilterChange(val) {
    if (!val) {
        val = getSystemTodayYMD();
    }
    currentOrdersFilterDate = val;
    syncOrdersDateInputUI(val);
    loadMedicineOrders();
}

function setOrdersDateFilterToday() {
    const today = getSystemTodayYMD();
    currentOrdersFilterDate = today;
    syncOrdersDateInputUI(today);
    loadMedicineOrders();
}

function stepOrdersDateFilter(deltaDays) {
    const base = currentOrdersFilterDate || getSystemTodayYMD();
    const parts = base.split('-');
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    d.setDate(d.getDate() + deltaDays);

    const today = new Date();
    today.setHours(23, 59, 59, 999);
    if (d > today) {
        d.setTime(today.getTime());
    }

    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const newYmd = `${yyyy}-${mm}-${dd}`;

    currentOrdersFilterDate = newYmd;
    syncOrdersDateInputUI(newYmd);
    loadMedicineOrders();
}

// Helper to safely set date on inputs (handling Flatpickr altInput sync if present)
function setOrderDateInput(id, dateStr) {
    const el = document.getElementById(id);
    if (!el) return;
    if (el._flatpickr) {
        el._flatpickr.setDate(dateStr, false);
    } else {
        el.value = dateStr;
    }
}

function openMedicineOrdersView(filterTab = 'ALL') {
    closeAllModals();
    try {
        sessionStorage.setItem('hims_pharmacy_workspace', 'orders');
        sessionStorage.setItem('hims_pharmacy_orders_tab', filterTab);
    } catch(e) {}

    const dash = document.getElementById('dashboardWorkspace');
    const ord = document.getElementById('ordersWorkspace');
    const adm = document.getElementById('admissionsWorkspace');
    const rx = document.getElementById('prescriptionsWorkspace');

    if (dash) dash.style.display = 'none';
    if (ord) ord.style.display = 'flex';
    if (adm) adm.style.display = 'none';
    if (rx) rx.style.display = 'none';

    // Update URL parameter cleanly without full reload
    const url = new URL(window.location);
    if (url.searchParams.get('view') !== 'orders') {
        url.searchParams.set('view', 'orders');
        window.history.pushState({}, '', url.toString());
    }

    document.querySelectorAll('.top-menu-bar .nav-item').forEach(el => el.classList.remove('active'));
    const ordersNav = document.getElementById('navMedicineOrders');
    if (ordersNav) ordersNav.classList.add('active');

    // On opening Medicine Orders page, automatically select today's system date and load today's orders
    initOrdersDateFilter(true);

    filterOrdersByTab(filterTab);
}

function filterOrdersByTab(tab = 'ALL', btn = null) {
    currentOrderTab = tab;
    try { sessionStorage.setItem('hims_pharmacy_orders_tab', tab); } catch(e) {}
    document.querySelectorAll('#orderSourceFilterButtons .filter-btn').forEach(b => b.classList.remove('active'));

    if (btn) {
        btn.classList.add('active');
    } else {
        const tabBtnMap = {
            'ALL': 'btnFilterAll',
            'WARD_NURSE': 'btnFilterNurse',
            'DOCTOR_RX': 'btnFilterDoctor',
            'PENDING_APPROVAL': 'btnFilterPendingApp',
            'PENDING_DISPENSING': 'btnFilterPendingDisp',
            'PARTIALLY_DISPENSED': 'btnFilterPartDisp',
            'FULLY_DISPENSED': 'btnFilterComp',
            'CANCELLED': 'btnFilterAll'
        };
        const targetBtnId = tabBtnMap[tab] || 'btnFilterAll';
        const targetBtn = document.getElementById(targetBtnId);
        if (targetBtn) targetBtn.classList.add('active');
    }

    loadMedicineOrders();
}

function debounceFilterOrders() {
    clearTimeout(orderFilterDebounceTimer);
    orderFilterDebounceTimer = setTimeout(loadMedicineOrders, 300);
}

function resetOrderFilters() {
    filterOrdersByTab('ALL');
}

let currentMedicineOrdersReqId = 0;

async function loadMedicineOrders() {
    const tbody = document.getElementById('ordersTableBody');
    if (!tbody) return;

    if (!currentOrdersFilterDate) {
        currentOrdersFilterDate = getSystemTodayYMD();
    }
    syncOrdersDateInputUI(currentOrdersFilterDate);

    const reqId = ++currentMedicineOrdersReqId;

    let source = 'ALL';
    let status = 'ALL';

    if (currentOrderTab === 'WARD_NURSE') {
        source = 'WARD_NURSE';
        status = 'ALL';
    } else if (currentOrderTab === 'DOCTOR_RX') {
        source = 'DOCTOR_RX';
        status = 'ALL';
    } else if (currentOrderTab === 'PENDING_APPROVAL') {
        source = 'WARD_NURSE';
        status = 'Pending Approval';
    } else if (currentOrderTab === 'PENDING_DISPENSING') {
        source = 'ALL';
        status = 'Pending Dispensing';
    } else if (currentOrderTab === 'PARTIALLY_DISPENSED') {
        source = 'ALL';
        status = 'Partially Dispensed';
    } else if (currentOrderTab === 'FULLY_DISPENSED') {
        source = 'ALL';
        status = 'Fully Dispensed';
    } else if (currentOrderTab === 'CANCELLED') {
        source = 'ALL';
        status = 'Cancelled';
    }

    tbody.innerHTML = `
        <tr>
            <td colspan="17" style="text-align: center; padding: 30px; color: #64748b;">
                <i class="fas fa-spinner fa-spin" style="font-size: 20px; color: var(--primary-blue);"></i><br><br>
                Fetching medicine orders from hospital database...
            </td>
        </tr>
    `;

    try {
        let url = `/api/pharmacy/orders?source=${encodeURIComponent(source)}&status=${encodeURIComponent(status)}&date=${encodeURIComponent(currentOrdersFilterDate)}`;

        const res = await fetch(url);
        if (reqId !== currentMedicineOrdersReqId) return;

        const data = await res.json();
        if (reqId !== currentMedicineOrdersReqId) return;

        if (!data.success) {
            const countEl = document.getElementById('ordersRecordCount');
            if (countEl) countEl.innerText = '0';
            updateOrdersKpis([], { total_orders: 0, ward_nurse_orders: 0, doctor_prescriptions: 0, pending_approval: 0, pending_dispensing: 0, partially_dispensed: 0, fully_dispensed: 0 });
            tbody.innerHTML = `<tr><td colspan="17" style="text-align: center; color: #ef4444; padding: 20px;">Error: ${escapeHtml(data.message)}</td></tr>`;
            return;
        }

        const orders = data.orders || [];
        cachedMedicineOrders = orders;
        const countEl = document.getElementById('ordersRecordCount');
        if (countEl) countEl.innerText = orders.length;

        // Update KPI Counters according to the selected date
        updateOrdersKpis(orders, data.stats);

        if (orders.length === 0) {
            const formattedDate = formatDateStr(currentOrdersFilterDate);
            tbody.innerHTML = `
                <tr>
                    <td colspan="17" style="text-align: center; padding: 35px 20px; color: #64748b;">
                        <i class="fas fa-calendar-times" style="font-size: 32px; color: #94a3b8; margin-bottom: 10px;"></i><br>
                        <strong style="font-size: 14px; color: #334155;">No medicine orders found for ${formattedDate}</strong><br>
                        <span style="font-size: 12px; color: #94a3b8;">There are no medicine orders or prescriptions recorded for the selected date and filter category.</span>
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = '';
        orders.forEach((o, index) => {
            const tr = document.createElement('tr');

            // Format date & time
            const orderDateStr = formatDateStr(o.order_date || o.created_at);
            const orderTimeStr = o.order_time ? o.order_time.slice(0, 5) : '';

            // Source badge
            const isNurse = o.order_source === 'WARD_NURSE';
            const sourceBadge = isNurse ?
                `<span class="badge-source-nurse"><i class="fas fa-user-nurse"></i> Ward Nurse Order</span>` :
                `<span class="badge-source-doctor"><i class="fas fa-user-md"></i> Doctor Rx</span>`;

            // Status badge
            const statusClass = getStatusBadgeClass(o.display_status || o.status);
            const statusBadge = `<span class="${statusClass}">${o.display_status || o.status}</span>`;

            // Priority badge
            let prioBadge = `<span class="badge badge-info">${o.priority || 'Routine'}</span>`;
            if (o.priority === 'STAT') prioBadge = `<span class="badge badge-danger">STAT</span>`;
            else if (o.priority === 'Urgent') prioBadge = `<span class="badge badge-warning">Urgent</span>`;

            // Patient type badge
            const typeBadge = o.patient_type === 'IPD' ?
                `<span class="badge badge-info">IPD</span>` :
                `<span class="badge badge-success">OPD</span>`;

            // Eligibility for dispensing
            const canDispense = (o.status === 'Approved' || o.status === 'Partially Dispensed' || (o.order_source === 'DOCTOR_RX' && o.status !== 'Fully Dispensed' && o.status !== 'Cancelled'));

            tr.innerHTML = `
                <td style="text-align: center; color: #64748b;">${index + 1}</td>
                <td>
                    <strong>${orderDateStr}</strong>
                    <div style="font-size: 11px; color: #64748b;">${orderTimeStr}</div>
                </td>
                <td>
                    <span class="clickable-order-no" onclick="openOrderReceiptModal('${o.order_source}', ${o.id})">
                        ${escapeHtml(o.order_number)}
                    </span>
                </td>
                <td>
                    <span class="clickable-patient-name" onclick="openOrderReceiptModal('${o.order_source}', ${o.id})">
                        <i class="fas fa-user-circle"></i> <strong>${escapeHtml(o.patient_name)}</strong>
                    </span>
                    <div style="font-size: 11px; color: #64748b;">${escapeHtml(o.gender || '')} ${o.age ? '| ' + o.age + ' Y' : ''}</div>
                </td>
                <td><code>${escapeHtml(o.uhid)}</code></td>
                <td><code>${escapeHtml(o.ipd_number || o.opd_number || '-')}</code></td>
                <td>${typeBadge}</td>
                <td>${escapeHtml(o.ward || '-')}</td>
                <td>${escapeHtml(o.bed_number || '-')}</td>
                <td>${escapeHtml(o.doctor_name || '-')}</td>
                <td><small>${escapeHtml(o.ordered_by || '-')}</small></td>
                <td>${sourceBadge}</td>
                <td style="text-align: center;">
                    <span class="badge badge-info" style="font-weight: 700;">${o.total_medicines}</span>
                </td>
                <td>${statusBadge}</td>
                <td>${prioBadge}</td>
                <td style="text-align: right; font-weight: 700; color: #0369a1;" title="Estimated catalogue amount">
                    ₹${Number(o.estimated_amount || 0).toFixed(2)}*
                </td>
                <td style="text-align: center; white-space: nowrap;">
                    <button class="btn btn-outline" style="padding: 3px 8px; font-size: 11px;" onclick="openOrderReceiptModal('${o.order_source}', ${o.id})" title="View Complete Order Details">
                        <i class="fas fa-eye"></i> Receipt
                    </button>
                    ${canDispense ? `
                        <button class="btn btn-success" style="padding: 3px 8px; font-size: 11px; margin-left: 4px;" onclick="openOrderDispenseModal('${o.order_source}', ${o.id})" title="Dispense & Deduct Stock">
                            <i class="fas fa-pills"></i> Dispense
                        </button>
                    ` : ''}
                </td>
            `;
            tbody.appendChild(tr);
        });

    } catch (e) {
        console.error("Error loading medicine orders:", e);
        const countEl = document.getElementById('ordersRecordCount');
        if (countEl) countEl.innerText = '0';
        updateOrdersKpis([], { total_orders: 0, ward_nurse_orders: 0, doctor_prescriptions: 0, pending_approval: 0, pending_dispensing: 0, partially_dispensed: 0, fully_dispensed: 0 });
        tbody.innerHTML = `<tr><td colspan="17" style="text-align: center; color: #ef4444; padding: 20px;">Network / Server error loading medicine orders.</td></tr>`;
    }
}

function updateOrdersKpis(orders, stats) {
    const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.innerText = (val !== undefined && val !== null) ? val : 0;
    };

    if (stats) {
        setVal('kpiTotalOrders', stats.total_orders || 0);
        setVal('kpiNurseOrders', stats.ward_nurse_orders || 0);
        setVal('kpiDoctorOrders', stats.doctor_prescriptions || 0);
        setVal('kpiPendingApproval', stats.pending_approval || 0);
        setVal('kpiPendingDispensing', stats.pending_dispensing || 0);
        setVal('kpiPartiallyDispensed', stats.partially_dispensed || 0);
        setVal('kpiFullyDispensed', stats.fully_dispensed || 0);
        return;
    }

    let nurseCount = 0;
    let doctorCount = 0;
    let pendingAppCount = 0;
    let pendingDispCount = 0;
    let partDispCount = 0;
    let fullyDispCount = 0;

    (orders || []).forEach(o => {
        if (o.order_source === 'WARD_NURSE') nurseCount++;
        if (o.order_source === 'DOCTOR_RX') doctorCount++;

        const st = o.display_status || o.status;
        if (st === 'Pending Approval' || o.status === 'Submitted') pendingAppCount++;
        if (st === 'Pending Dispensing' || o.status === 'Approved') pendingDispCount++;
        if (st === 'Partially Dispensed') partDispCount++;
        if (st === 'Fully Dispensed' || o.status === 'Completed') fullyDispCount++;
    });

    setVal('kpiTotalOrders', (orders || []).length);
    setVal('kpiNurseOrders', nurseCount);
    setVal('kpiDoctorOrders', doctorCount);
    setVal('kpiPendingApproval', pendingAppCount);
    setVal('kpiPendingDispensing', pendingDispCount);
    setVal('kpiPartiallyDispensed', partDispCount);
    setVal('kpiFullyDispensed', fullyDispCount);
}

function getStatusBadgeClass(status) {
    switch (status) {
        case 'Pending Approval':
        case 'Submitted':
            return 'badge-status-pending-app';
        case 'Approved':
            return 'badge-status-approved';
        case 'Pending Dispensing':
            return 'badge-status-pending-disp';
        case 'Partially Dispensed':
            return 'badge-status-part-disp';
        case 'Fully Dispensed':
        case 'Completed':
            return 'badge-status-full-disp';
        case 'Rejected':
            return 'badge-status-rejected';
        case 'Cancelled':
        case 'Discontinued':
            return 'badge-status-cancelled';
        default:
            return 'badge badge-info';
    }
}

// =========================================================================
// ORDER DETAILS & RECEIPT MODAL
// =========================================================================

async function openOrderReceiptModal(source, id) {
    const area = document.getElementById('orderReceiptContentArea');
    if (!area) return;

    area.innerHTML = `
        <div style="text-align: center; padding: 40px; color: #64748b;">
            <i class="fas fa-spinner fa-spin fa-2x" style="color: var(--primary-blue);"></i><br><br>
            Loading complete order details and financial receipt from database...
        </div>
    `;
    openModal('orderReceiptModal');

    try {
        const res = await fetch(`/api/pharmacy/orders/${source}/${id}`);
        const data = await res.json();

        if (!data.success) {
            area.innerHTML = `<div style="color: #ef4444; padding: 20px; text-align: center;">Failed to load order: ${escapeHtml(data.message)}</div>`;
            return;
        }

        const o = data.order;
        currentActiveOrderData = o;

        // Render Doctor Approval Actions if applicable
        const docActions = document.getElementById('receiptModalDoctorActionGroup');
        if (docActions) {
            docActions.innerHTML = '';
            if (o.order_source === 'WARD_NURSE' && (o.status === 'Submitted' || o.status === 'Pending Approval')) {
                docActions.innerHTML = `
                    <span style="font-size: 11px; font-weight: 600; color: #b45309; align-self: center;">
                        <i class="fas fa-exclamation-circle"></i> Requires Doctor Authorization:
                    </span>
                    <button class="btn btn-success" style="padding: 4px 10px; font-size: 11px;" onclick="approveOrderFromReceipt()">
                        <i class="fas fa-check"></i> Authorize & Approve
                    </button>
                    <button class="btn btn-danger" style="padding: 4px 10px; font-size: 11px;" onclick="rejectOrderFromReceipt()">
                        <i class="fas fa-times"></i> Reject
                    </button>
                `;
            }
        }

        // Toggle Dispense shortcut button
        const canDispense = (o.status === 'Approved' || o.status === 'Partially Dispensed' || (o.order_source === 'DOCTOR_RX' && o.status !== 'Fully Dispensed' && o.status !== 'Cancelled'));
        const btnDispense = document.getElementById('btnReceiptDispenseShortcut');
        if (btnDispense) {
            btnDispense.style.display = canDispense ? 'inline-flex' : 'none';
        }

        // Toggle Tax Invoice print button if sales exist
        const btnTaxInv = document.getElementById('btnReceiptPrintTaxInvoice');
        if (btnTaxInv) {
            btnTaxInv.style.display = (o.sales && o.sales.length > 0) ? 'inline-flex' : 'none';
        }

        // Build HTML
        const isNurse = o.order_source === 'WARD_NURSE';
        const sourceLabel = isNurse ? 'Ward Nurse Order' : (o.encounter_type === 'IPD' ? 'IPD Doctor Prescription' : 'OPD Doctor Prescription');
        const statusClass = getStatusBadgeClass(o.display_status || o.status);

        let itemsHtml = '';
        let totalItemsGross = 0;
        let totalItemsTax = 0;
        let totalItemsNet = 0;

        o.items.forEach((it, idx) => {
            const reqQty = it.requested_quantity || 1;
            const issQty = it.issued_quantity || 0;
            const pendQty = it.pending_quantity !== undefined ? it.pending_quantity : Math.max(0, reqQty - issQty);
            const rate = parseFloat(it.rate || it.mrp || 0);
            const gstRate = parseFloat(it.gst_rate || 12);
            const lineGross = rate * reqQty;
            const taxPart = (lineGross * gstRate) / (100 + gstRate);
            const lineTaxable = lineGross - taxPart;
            const lineTotal = lineGross;

            totalItemsGross += lineGross;
            totalItemsTax += taxPart;
            totalItemsNet += lineTotal;

            itemsHtml += `
                <tr>
                    <td style="text-align: center; color: #64748b;">${idx + 1}</td>
                    <td>
                        <strong>${escapeHtml(it.medicine_name)}</strong>
                        ${it.generic_name ? `<div style="font-size: 11px; color: #64748b;">Salt: ${escapeHtml(it.generic_name)}</div>` : ''}
                    </td>
                    <td>${escapeHtml(it.strength || '-')}</td>
                    <td>${escapeHtml(it.dosage_form || 'Tablet')}</td>
                    <td style="text-align: center; font-weight: 700;">${reqQty}</td>
                    <td style="text-align: center; color: #166534; font-weight: 600;">${issQty}</td>
                    <td style="text-align: center; color: ${pendQty > 0 ? '#b91c1c' : '#64748b'}; font-weight: 700;">${pendQty}</td>
                    <td>${escapeHtml(it.unit || 'Tablet')}</td>
                    <td>${escapeHtml(it.frequency || it.dose || '-')}</td>
                    <td>${escapeHtml(it.duration || '-')}</td>
                    <td>${escapeHtml(it.route || '-')}</td>
                    <td>${it.batch_number ? `<code>${it.batch_number}</code>` : `<span style="color:#94a3b8;">Pending Dispensing</span>`}</td>
                    <td style="text-align: right;">₹${rate.toFixed(2)}</td>
                    <td style="text-align: right;">₹${lineTaxable.toFixed(2)}</td>
                    <td style="text-align: center;">${gstRate}%</td>
                    <td style="text-align: right;">₹${taxPart.toFixed(2)}</td>
                    <td style="text-align: right; font-weight: 700;">₹${lineTotal.toFixed(2)}</td>
                </tr>
            `;
        });

        // Doctor Review Info Banner
        let doctorReviewHtml = '';
        if (isNurse) {
            if (o.status === 'Approved') {
                doctorReviewHtml = `
                    <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 4px; padding: 8px 12px; margin-bottom: 12px; font-size: 12px; color: #166534;">
                        <i class="fas fa-check-circle" style="color: #16a34a;"></i> <strong>Doctor Authorization Verified:</strong>
                        Approved by <strong>${escapeHtml(o.reviewed_by_doctor_name || 'Attending Doctor')}</strong> on ${formatDateStr(o.reviewed_at)}
                        ${o.doctor_review_notes ? `<span style="margin-left: 8px;">(Notes: ${escapeHtml(o.doctor_review_notes)})</span>` : ''}
                    </div>
                `;
            } else if (o.status === 'Rejected') {
                doctorReviewHtml = `
                    <div style="background: #fef2f2; border: 1px solid #fecaca; border-radius: 4px; padding: 8px 12px; margin-bottom: 12px; font-size: 12px; color: #991b1b;">
                        <i class="fas fa-times-circle" style="color: #dc2626;"></i> <strong>Request Rejected by Doctor:</strong>
                        ${escapeHtml(o.doctor_review_notes || 'Clinical justification inadequate')}
                    </div>
                `;
            } else {
                doctorReviewHtml = `
                    <div style="background: #fffbeb; border: 1px solid #fde68a; border-radius: 4px; padding: 8px 12px; margin-bottom: 12px; font-size: 12px; color: #92400e;">
                        <i class="fas fa-exclamation-triangle" style="color: #d97706;"></i> <strong>Pending Doctor Authorization:</strong>
                        This ward nurse order is awaiting clinical sign-off by the attending doctor before medicines can be dispensed.
                    </div>
                `;
            }
        }

        // Financial Summary values
        const est = o.financial_summary || {};
        const netPayable = est.net_amount || totalItemsNet;
        const taxable = est.taxable_amount || (totalItemsGross - totalItemsTax);
        const cgst = est.cgst_amount || (totalItemsTax / 2);
        const sgst = est.sgst_amount || (totalItemsTax / 2);

        // Linked Invoices Summary
        let invoicesSummaryHtml = '';
        if (o.sales && o.sales.length > 0) {
            invoicesSummaryHtml = `
                <div style="margin-top: 14px; background: #e0f2fe; border: 1px solid #bae6fd; border-radius: 6px; padding: 10px 14px;">
                    <div style="font-weight: 700; color: #0369a1; font-size: 12px; margin-bottom: 6px;">
                        <i class="fas fa-receipt"></i> Linked Pharmacy Sales & Tax Invoices (${o.sales.length})
                    </div>
                    ${o.sales.map(s => `
                        <div style="display: flex; justify-content: space-between; align-items: center; font-size: 12px; padding: 4px 0; border-bottom: 1px dashed #cbd5e1;">
                            <span>Invoice #: <strong>${escapeHtml(s.invoice_number)}</strong> | Date: ${formatDateStr(s.sale_date)}</span>
                            <span>Net: <strong>₹${parseFloat(s.net_amount).toFixed(2)}</strong> | Paid: ₹${parseFloat(s.paid_amount).toFixed(2)} | Status: <span class="badge badge-success">${s.payment_status}</span></span>
                            <button class="btn btn-outline" style="padding: 2px 7px; font-size: 11px;" onclick="printSavedTaxInvoice(${s.id})">
                                <i class="fas fa-print"></i> Tax Invoice
                            </button>
                        </div>
                    `).join('')}
                </div>
            `;
        }

        area.innerHTML = `
            <!-- Hospital Header -->
            <div class="receipt-header">
                <h2>MGU HOSPITAL CENTRAL PHARMACY</h2>
                <p>Medical College & Super Speciality Hospital | Medicine Order & Prescription Record</p>
                <div style="margin-top: 6px;">
                    <span style="font-family: monospace; font-size: 13px; font-weight: 700; color: #0f172a; background: #f1f5f9; padding: 2px 8px; border-radius: 4px; border: 1px solid #cbd5e1;">
                        Order #: ${escapeHtml(o.order_number)}
                    </span>
                    <span style="margin: 0 8px; color: #94a3b8;">|</span>
                    <span>Date: <strong>${formatDateStr(o.order_date || o.created_at)}</strong> ${o.order_time ? '| Time: ' + o.order_time : ''}</span>
                    <span style="margin: 0 8px; color: #94a3b8;">|</span>
                    <span>Status: <span class="${statusClass}">${o.display_status || o.status}</span></span>
                </div>
            </div>

            ${doctorReviewHtml}

            <!-- Patient & Prescriber Metadata Grid -->
            <div class="receipt-info-grid">
                <div>
                    <div class="receipt-section-title"><i class="fas fa-user-injured"></i> Patient Information</div>
                    <div class="receipt-info-row">
                        <span class="receipt-info-label">Patient Name:</span>
                        <span class="receipt-info-val">${escapeHtml(o.patient_name)}</span>
                    </div>
                    <div class="receipt-info-row">
                        <span class="receipt-info-label">UHID / Patient ID:</span>
                        <span class="receipt-info-val"><code>${escapeHtml(o.uhid)}</code></span>
                    </div>
                    <div class="receipt-info-row">
                        <span class="receipt-info-label">Patient Type:</span>
                        <span class="receipt-info-val"><span class="badge ${o.patient_type === 'IPD' ? 'badge-info' : 'badge-success'}">${o.patient_type}</span></span>
                    </div>
                    ${o.ipd_number ? `
                        <div class="receipt-info-row">
                            <span class="receipt-info-label">IPD Admission #:</span>
                            <span class="receipt-info-val"><code>${escapeHtml(o.ipd_number)}</code></span>
                        </div>
                        <div class="receipt-info-row">
                            <span class="receipt-info-label">Ward / Bed Number:</span>
                            <span class="receipt-info-val">${escapeHtml(o.ward || '-')} / ${escapeHtml(o.bed_number || '-')}</span>
                        </div>
                    ` : ''}
                    ${o.opd_number ? `
                        <div class="receipt-info-row">
                            <span class="receipt-info-label">OPD Reg Number:</span>
                            <span class="receipt-info-val"><code>${escapeHtml(o.opd_number)}</code></span>
                        </div>
                    ` : ''}
                    <div class="receipt-info-row">
                        <span class="receipt-info-label">Department:</span>
                        <span class="receipt-info-val">${escapeHtml(o.department_name || 'General')}</span>
                    </div>
                </div>

                <div>
                    <div class="receipt-section-title"><i class="fas fa-stethoscope"></i> Prescriber & Request Details</div>
                    <div class="receipt-info-row">
                        <span class="receipt-info-label">Order Source:</span>
                        <span class="receipt-info-val"><strong>${sourceLabel}</strong></span>
                    </div>
                    <div class="receipt-info-row">
                        <span class="receipt-info-label">Attending / Prescribing Doctor:</span>
                        <span class="receipt-info-val"><strong>${escapeHtml(o.doctor_name || 'Dr. Attending')}</strong></span>
                    </div>
                    ${isNurse ? `
                        <div class="receipt-info-row">
                            <span class="receipt-info-label">Requested by Nurse:</span>
                            <span class="receipt-info-val">${escapeHtml(o.requested_by || 'Staff Nurse')}</span>
                        </div>
                    ` : ''}
                    <div class="receipt-info-row">
                        <span class="receipt-info-label">Order Priority:</span>
                        <span class="receipt-info-val"><span class="badge badge-info">${o.priority || 'Routine'}</span></span>
                    </div>
                    ${o.reason_notes ? `
                        <div class="receipt-info-row">
                            <span class="receipt-info-label">Clinical Indication:</span>
                            <span class="receipt-info-val">${escapeHtml(o.reason_notes)}</span>
                        </div>
                    ` : ''}
                    ${o.diagnosis ? `
                        <div class="receipt-info-row">
                            <span class="receipt-info-label">Diagnosis:</span>
                            <span class="receipt-info-val">${escapeHtml(o.diagnosis)}</span>
                        </div>
                    ` : ''}
                </div>
            </div>

            <!-- Medicine Order Items Table -->
            <div style="font-weight: 700; color: var(--primary-dark); font-size: 13px; margin-bottom: 8px;">
                <i class="fas fa-pills"></i> Requested Medicines Details (${o.items.length} items):
            </div>
            <div class="table-responsive">
                <table class="hims-table" style="font-size: 11.5px;">
                    <thead>
                        <tr>
                            <th style="width: 30px;">S.No.</th>
                            <th>Medicine Name</th>
                            <th>Strength</th>
                            <th>Form</th>
                            <th style="text-align: center;">Req Qty</th>
                            <th style="text-align: center;">Issued</th>
                            <th style="text-align: center;">Pending</th>
                            <th>Unit</th>
                            <th>Frequency</th>
                            <th>Duration</th>
                            <th>Route</th>
                            <th>Dispensed Batch</th>
                            <th style="text-align: right;">Rate (₹)</th>
                            <th style="text-align: right;">Taxable (₹)</th>
                            <th style="text-align: center;">GST %</th>
                            <th style="text-align: right;">GST (₹)</th>
                            <th style="text-align: right;">Line Total (₹)</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${itemsHtml}
                    </tbody>
                </table>
            </div>

            <!-- Financial Summary Box -->
            <div class="financial-summary-box">
                <div class="financial-summary-grid">
                    <div>
                        <div style="font-size: 11.5px; color: #64748b; line-height: 1.5;">
                            <i class="fas fa-info-circle" style="color: var(--primary-blue);"></i>
                            <strong>Financial Notice:</strong> Prior to medicine issue, amounts shown are estimated based on active hospital formulary pricing. When pharmacy dispenses, actual batch stock and GST calculations are committed to the sales ledger.
                        </div>
                    </div>
                    <div>
                        <div class="financial-row">
                            <span>Taxable Amount:</span>
                            <strong>₹${taxable.toFixed(2)}</strong>
                        </div>
                        <div class="financial-row">
                            <span>CGST Amount:</span>
                            <span>₹${cgst.toFixed(2)}</span>
                        </div>
                        <div class="financial-row">
                            <span>SGST Amount:</span>
                            <span>₹${sgst.toFixed(2)}</span>
                        </div>
                        <div class="financial-row total">
                            <span>ESTIMATED PAYABLE:</span>
                            <strong>₹${netPayable.toFixed(2)}</strong>
                        </div>
                    </div>
                </div>
            </div>

            ${invoicesSummaryHtml}
        `;

    } catch (e) {
        console.error("openOrderReceiptModal error:", e);
        area.innerHTML = `<div style="color: #ef4444; padding: 20px; text-align: center;">Error loading order receipt.</div>`;
    }
}

function proceedToDispenseFromReceipt() {
    if (!currentActiveOrderData) return;
    closeModal('orderReceiptModal');
    openOrderDispenseModal(currentActiveOrderData.order_source, currentActiveOrderData.id);
}

async function approveOrderFromReceipt() {
    if (!currentActiveOrderData) return;
    const docName = prompt("Enter Authorizing Doctor Name:", currentActiveOrderData.doctor_name || "Dr. Attending");
    if (!docName || !docName.trim()) return;

    try {
        const res = await fetch(`/api/pharmacy/orders/${currentActiveOrderData.order_source}/${currentActiveOrderData.id}/approve`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ doctor_name: docName.trim(), notes: 'Approved for pharmacy dispensing' })
        });
        const data = await res.json();
        if (data.success) {
            alert('Order approved successfully! It is now ready for dispensing in Pharmacy.');
            openOrderReceiptModal(currentActiveOrderData.order_source, currentActiveOrderData.id);
            loadMedicineOrders();
        } else {
            alert('Approval failed: ' + data.message);
        }
    } catch (e) {
        alert('Network error approving order');
    }
}

async function rejectOrderFromReceipt() {
    if (!currentActiveOrderData) return;
    const reason = prompt("Enter Rejection Reason (Mandatory):");
    if (!reason || !reason.trim()) {
        alert("Rejection reason is required.");
        return;
    }

    try {
        const res = await fetch(`/api/pharmacy/orders/${currentActiveOrderData.order_source}/${currentActiveOrderData.id}/reject`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason: reason.trim() })
        });
        const data = await res.json();
        if (data.success) {
            alert('Order rejected.');
            openOrderReceiptModal(currentActiveOrderData.order_source, currentActiveOrderData.id);
            loadMedicineOrders();
        } else {
            alert('Rejection failed: ' + data.message);
        }
    } catch (e) {
        alert('Network error rejecting order');
    }
}

// =========================================================================
// DISPENSING WORKFLOW MODAL & EXECUTION
// =========================================================================

async function openOrderDispenseModal(source, id) {
    if (!source || !id) {
        if (currentActiveOrderData) {
            source = currentActiveOrderData.order_source;
            id = currentActiveOrderData.id;
        } else {
            return alert("No order selected for dispensing.");
        }
    }

    try {
        const res = await fetch(`/api/pharmacy/orders/${source}/${id}`);
        const data = await res.json();
        if (!data.success) return alert("Failed to fetch order: " + data.message);

        const o = data.order;
        currentActiveOrderData = o;

        // Check Doctor Approval Rule for Nurse Orders
        if (o.order_source === 'WARD_NURSE' && o.status !== 'Approved' && o.status !== 'Partially Dispensed') {
            alert(`Cannot dispense order with status '${o.status}'. Ward Nurse medicine requests require Doctor Authorization prior to dispensing.`);
            return;
        }

        if (o.status === 'Fully Dispensed') {
            alert("This order has already been fully dispensed.");
            return;
        }

        // Fill Banner
        document.getElementById('dispenseOrderNo').innerText = o.order_number;
        document.getElementById('dispensePatientName').innerText = o.patient_name;
        document.getElementById('dispenseUhid').innerText = o.uhid;
        document.getElementById('dispenseWardBed').innerText = `${o.ward || '-'} / ${o.bed_number || '-'}`;

        const badgeEl = document.getElementById('dispenseOrderSourceBadge');
        if (badgeEl) {
            badgeEl.className = o.order_source === 'WARD_NURSE' ? 'badge-source-nurse' : 'badge-source-doctor';
            badgeEl.innerText = o.order_source_label || (o.order_source === 'WARD_NURSE' ? 'Ward Nurse Order' : 'Doctor Rx');
        }

        // Build Dispensing Items Table
        const tbody = document.getElementById('dispenseItemsTableBody');
        tbody.innerHTML = '';

        o.items.forEach((it, idx) => {
            const reqQty = it.requested_quantity || 1;
            const issQty = it.issued_quantity || 0;
            const pendQty = it.pending_quantity !== undefined ? it.pending_quantity : Math.max(0, reqQty - issQty);

            const tr = document.createElement('tr');
            tr.dataset.itemId = it.id;
            tr.dataset.medicineId = it.medicine_id || '';

            // Build Batch Options (FEFO)
            let batchOptionsHtml = '';
            let selectedBatchRate = it.rate || 0;
            let maxIssueAllowed = pendQty;

            if (it.available_batches && it.available_batches.length > 0) {
                it.available_batches.forEach((b, bIdx) => {
                    const isSelected = bIdx === 0;
                    if (isSelected) selectedBatchRate = b.sale_price || b.mrp || 0;
                    batchOptionsHtml += `
                        <option value="${b.batch_id}" data-rate="${b.sale_price || b.mrp}" data-stock="${b.available_stock}" ${isSelected ? 'selected' : ''}>
                            Batch: ${b.batch_number} (Exp: ${formatDateStr(b.expiry_date)} | Stock: ${b.available_stock} | ₹${b.sale_price})
                        </option>
                    `;
                });
                maxIssueAllowed = Math.min(pendQty, it.available_batches[0].available_stock);
            } else {
                batchOptionsHtml = `<option value="">-- No Active Stock Available --</option>`;
                maxIssueAllowed = 0;
            }

            const initialIssueQty = pendQty > 0 ? maxIssueAllowed : 0;
            const lineTotal = initialIssueQty * selectedBatchRate;

            tr.innerHTML = `
                <td style="text-align: center; color: #64748b;">${idx + 1}</td>
                <td>
                    <strong>${escapeHtml(it.medicine_name)}</strong>
                    <div style="font-size: 11px; color: #64748b;">${escapeHtml(it.strength || '')} ${escapeHtml(it.dosage_form || '')}</div>
                </td>
                <td style="text-align: center; font-weight: 600;">${reqQty}</td>
                <td style="text-align: center; color: #166534; font-weight: 600;">${issQty}</td>
                <td style="text-align: center; color: ${pendQty > 0 ? '#b91c1c' : '#64748b'}; font-weight: 700;">${pendQty}</td>
                <td>
                    <select class="form-control dispense-batch-select" style="font-size: 11.5px; padding: 4px; width: 100%;" onchange="onDispenseBatchChange(this, ${idx})">
                        ${batchOptionsHtml}
                    </select>
                </td>
                <td style="text-align: center;">
                    <input type="number" class="dispense-qty-input" style="width: 70px; text-align: center; padding: 4px;"
                           min="0" max="${pendQty}" value="${initialIssueQty}" oninput="calculateDispenseTotals()">
                </td>
                <td style="text-align: right;">
                    <input type="number" class="dispense-rate-input" style="width: 75px; text-align: right; padding: 4px;"
                           step="0.01" value="${selectedBatchRate.toFixed(2)}" oninput="calculateDispenseTotals()">
                </td>
                <td style="text-align: center;">
                    <input type="hidden" class="dispense-gst-input" value="${it.gst_rate || 12}">
                    <span>${it.gst_rate || 12}%</span>
                </td>
                <td style="text-align: right; font-weight: 700; color: #0369a1;">
                    ₹<span class="dispense-linetotal-span">${lineTotal.toFixed(2)}</span>
                </td>
            `;
            tbody.appendChild(tr);
        });

        calculateDispenseTotals();
        openModal('orderDispenseModal');

    } catch (e) {
        console.error("openOrderDispenseModal error:", e);
        alert("Error loading dispensing form");
    }
}

function onDispenseBatchChange(selectEl, rowIdx) {
    const selectedOpt = selectEl.options[selectEl.selectedIndex];
    if (!selectedOpt) return;

    const row = selectEl.closest('tr');
    if (!row) return;

    const rate = parseFloat(selectedOpt.dataset.rate) || 0;
    const rateInput = row.querySelector('.dispense-rate-input');
    if (rateInput) rateInput.value = rate.toFixed(2);

    const stock = parseInt(selectedOpt.dataset.stock, 10) || 0;
    const qtyInput = row.querySelector('.dispense-qty-input');
    if (qtyInput) {
        const pending = parseInt(qtyInput.max, 10) || 0;
        qtyInput.value = Math.min(pending, stock);
    }

    calculateDispenseTotals();
}

function calculateDispenseTotals() {
    let grossTaxable = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let netTotal = 0;

    const rows = document.querySelectorAll('#dispenseItemsTableBody tr');
    rows.forEach(tr => {
        const qty = parseFloat(tr.querySelector('.dispense-qty-input') ? tr.querySelector('.dispense-qty-input').value : 0) || 0;
        const rate = parseFloat(tr.querySelector('.dispense-rate-input') ? tr.querySelector('.dispense-rate-input').value : 0) || 0;
        const gst = parseFloat(tr.querySelector('.dispense-gst-input') ? tr.querySelector('.dispense-gst-input').value : 12) || 12;

        const lineGross = qty * rate;
        const taxPart = (lineGross * gst) / (100 + gst);
        const lineTaxable = lineGross - taxPart;

        const lineTotalSpan = tr.querySelector('.dispense-linetotal-span');
        if (lineTotalSpan) lineTotalSpan.innerText = lineGross.toFixed(2);

        grossTaxable += lineTaxable;
        cgstTotal += taxPart / 2;
        sgstTotal += taxPart / 2;
        netTotal += lineGross;
    });

    document.getElementById('dispenseTaxableTotal').innerText = grossTaxable.toFixed(2);
    document.getElementById('dispenseCgstTotal').innerText = cgstTotal.toFixed(2);
    document.getElementById('dispenseSgstTotal').innerText = sgstTotal.toFixed(2);
    document.getElementById('dispenseNetTotal').innerText = netTotal.toFixed(2);

    const paidInput = document.getElementById('dispensePaidAmount');
    if (paidInput) {
        if (!paidInput.dataset.manualEdit) {
            paidInput.value = netTotal.toFixed(2);
        }
        const paid = parseFloat(paidInput.value) || 0;
        const bal = Math.max(0, netTotal - paid);
        document.getElementById('dispenseBalanceTotal').innerText = bal.toFixed(2);
    }
}

async function submitOrderDispensing(e) {
    e.preventDefault();
    if (!currentActiveOrderData) return;

    const btn = document.getElementById('btnConfirmDispense');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing Dispensing & Stock Deduction...';
    }

    const items = [];
    const rows = document.querySelectorAll('#dispenseItemsTableBody tr');

    rows.forEach(tr => {
        const batchSelect = tr.querySelector('.dispense-batch-select');
        const batchId = batchSelect ? batchSelect.value : null;
        const qty = parseInt(tr.querySelector('.dispense-qty-input') ? tr.querySelector('.dispense-qty-input').value : 0, 10);
        const rate = parseFloat(tr.querySelector('.dispense-rate-input') ? tr.querySelector('.dispense-rate-input').value : 0) || 0;

        if (batchId && qty > 0) {
            items.push({
                item_id: tr.dataset.itemId,
                medicine_id: tr.dataset.medicineId,
                batch_id: batchId,
                issue_quantity: qty,
                rate: rate
            });
        }
    });

    if (items.length === 0) {
        alert("Please specify a quantity greater than 0 for at least one in-stock medicine to dispense.");
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-check-circle"></i> Confirm Dispensing & Deduct Stock';
        }
        return;
    }

    const payload = {
        items,
        payment_mode: document.getElementById('dispensePaymentMode').value,
        paid_amount: parseFloat(document.getElementById('dispensePaidAmount').value) || 0,
        billed_by: document.getElementById('currentUsername').innerText || 'PHARMACIST',
        notes: document.getElementById('dispenseNotes').value.trim()
    };

    try {
        const res = await fetch(`/api/pharmacy/orders/${currentActiveOrderData.order_source}/${currentActiveOrderData.id}/dispense`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const data = await res.json();
        if (!data.success) {
            alert("Dispensing failed: " + data.message);
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = '<i class="fas fa-check-circle"></i> Confirm Dispensing & Deduct Stock';
            }
            return;
        }

        alert(`✅ Dispensing Successful!\nInvoice Generated: ${data.invoice_number}\nOrder Status: ${data.order_status}\nNet Amount: ₹${parseFloat(data.net_amount).toFixed(2)}\nStock automatically deducted from pharmacy batches.`);

        closeModal('orderDispenseModal');
        closeModal('orderReceiptModal');

        // Reload data
        loadMedicineOrders();
        loadDashboardStats();
        loadDashboardCharts();

        // Offer to view and print invoice
        if (confirm("Would you like to print the finalized Pharmacy Tax Invoice now?")) {
            reprintInvoice(data.sale_id);
        }

    } catch (err) {
        console.error("submitOrderDispensing error:", err);
        alert("Network communication error during dispensing. Please check console.");
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-check-circle"></i> Confirm Dispensing & Deduct Stock';
        }
    }
}

// =========================================================================
// PRINTING ENGINE: DEDICATED PRINT IFRAME & DOCUMENT BUILDER
// =========================================================================

let currentLoadedInvoiceData = null;

/**
 * Universal, clean, non-blank printing function using an isolated hidden iframe.
 * Ensures the main application DOM and open modals are NEVER modified or closed.
 */
function printHtmlContent(documentTitle, bodyHtml) {
    let iframe = document.getElementById('himsPrintIframe');
    if (!iframe) {
        iframe = document.createElement('iframe');
        iframe.id = 'himsPrintIframe';
        iframe.style.position = 'fixed';
        iframe.style.right = '100%';
        iframe.style.bottom = '100%';
        iframe.style.width = '0px';
        iframe.style.height = '0px';
        iframe.style.border = 'none';
        iframe.style.visibility = 'hidden';
        document.body.appendChild(iframe);
    }

    const fullDoc = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>${escapeHtml(documentTitle)}</title>
    <style>
        @page {
            size: A4 portrait;
            margin: 12mm 15mm 15mm 15mm;
        }
        * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
        }
        body {
            font-family: Cambria, Georgia, "Times New Roman", serif;
            color: #0f172a;
            background: #ffffff;
            margin: 0;
            padding: 0;
            font-size: 11.5px;
            line-height: 1.4;
        }
        .print-container {
            width: 100%;
            max-width: 800px;
            margin: 0 auto;
        }
        .h-header {
            text-align: center;
            border-bottom: 2px solid #0f172a;
            padding-bottom: 8px;
            margin-bottom: 12px;
        }
        .h-header h1 {
            margin: 0;
            font-size: 21px;
            font-weight: 800;
            color: #0f172a;
            letter-spacing: 0.5px;
        }
        .h-header h2 {
            margin: 3px 0 0 0;
            font-size: 13px;
            font-weight: 700;
            color: #1e3a8a;
            text-transform: uppercase;
        }
        .h-header p {
            margin: 2px 0 0 0;
            font-size: 10.5px;
            color: #475569;
        }
        .h-header h3 {
            margin: 6px 0 0 0;
            font-size: 14px;
            font-weight: 800;
            color: #0f172a;
            text-decoration: underline;
        }
        .meta-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 10px;
            margin-bottom: 12px;
        }
        .meta-card {
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            border-radius: 4px;
            padding: 8px 10px;
        }
        .meta-title {
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            color: #1e3a8a;
            border-bottom: 1px solid #cbd5e1;
            padding-bottom: 2px;
            margin-bottom: 4px;
        }
        .meta-row {
            display: flex;
            justify-content: space-between;
            margin-bottom: 3px;
            font-size: 11px;
        }
        .meta-label { color: #64748b; font-weight: 500; }
        .meta-val { font-weight: 600; color: #0f172a; text-align: right; }
        table {
            width: 100%;
            border-collapse: collapse;
            page-break-inside: auto;
            margin-top: 6px;
            margin-bottom: 12px;
        }
        tr {
            page-break-inside: avoid;
            page-break-after: auto;
        }
        thead {
            display: table-header-group;
        }
        th, td {
            border: 1px solid #94a3b8;
            padding: 5px 6px;
            font-size: 10.5px;
        }
        th {
            background-color: #f1f5f9 !important;
            font-weight: 700;
            color: #0f172a;
            text-align: left;
        }
        .text-center { text-align: center; }
        .text-right { text-align: right; }
        .financial-box {
            display: flex;
            justify-content: space-between;
            border-top: 1px solid #94a3b8;
            padding-top: 8px;
            margin-top: 4px;
            font-size: 11.5px;
        }
        .financial-left {
            width: 52%;
            font-size: 10.5px;
            color: #475569;
        }
        .financial-right {
            width: 44%;
            text-align: right;
        }
        .fin-row {
            display: flex;
            justify-content: space-between;
            margin-bottom: 3px;
        }
        .fin-row.total {
            font-size: 14px;
            font-weight: 800;
            color: #0f172a;
            border-top: 1.5px solid #0f172a;
            border-bottom: 1.5px solid #0f172a;
            padding: 4px 0;
            margin-top: 4px;
        }
        .signatures {
            display: flex;
            justify-content: space-between;
            margin-top: 35px;
            font-size: 11px;
        }
        .sign-col {
            border-top: 1px solid #475569;
            width: 190px;
            text-align: center;
            padding-top: 4px;
            font-weight: 600;
        }
        .badge {
            display: inline-block;
            padding: 1px 5px;
            font-size: 9.5px;
            font-weight: 700;
            border-radius: 3px;
            border: 1px solid #94a3b8;
        }
    </style>
</head>
<body>
    <div class="print-container">
        ${bodyHtml}
    </div>
</body>
</html>`;

    try {
        const frameDoc = iframe.contentWindow.document;
        frameDoc.open();
        frameDoc.write(fullDoc);
        frameDoc.close();

        setTimeout(() => {
            try {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
            } catch (err) {
                console.error("iframe print execution failed:", err);
                window.print();
            }
        }, 200);
    } catch (e) {
        console.error("printHtmlContent error:", e);
        window.print();
    }
}

/**
 * Generate formatted A4 HTML for Patient Clinical Prescription Slip (Pure Prescription, No Financials/GST/Pricing)
 */
function generatePrescriptionSlipHtml(o) {
    if (!o) return '<div style="padding:20px; text-align:center;">No prescription details available.</div>';

    const isNurse = o.order_source === 'WARD_NURSE';
    const sourceLabel = isNurse ? 'Ward Nurse Order' : (o.encounter_type === 'IPD' ? 'IPD Doctor Prescription' : 'OPD Doctor Prescription');
    const orderDateStr = formatDateStr(o.order_date || o.created_at);
    const orderTimeStr = o.order_time ? o.order_time.slice(0, 5) : '';

    let itemsRows = '';

    (o.items || []).forEach((it, idx) => {
        const reqQty = it.requested_quantity || it.quantity || 1;
        const medName = it.medicine_name || 'Medicine';
        const salt = it.generic_name ? `<div style="font-size: 9.5px; color: #475569; font-style: italic;">Salt: ${escapeHtml(it.generic_name)}</div>` : '';
        const strength = it.strength || '-';
        const form = it.dosage_form || it.form || 'Tablet';
        const freq = it.frequency || it.dose || '-';
        const dur = it.duration || '-';
        const route = it.route || 'Oral';
        const unit = it.unit || 'Units';
        const instructions = it.instructions || it.special_instructions || it.advice || '-';

        itemsRows += `
            <tr>
                <td class="text-center">${idx + 1}</td>
                <td>
                    <strong>${escapeHtml(medName)}</strong>
                    ${salt}
                </td>
                <td class="text-center">${escapeHtml(strength)}</td>
                <td class="text-center">${escapeHtml(form)}</td>
                <td class="text-center">${escapeHtml(freq)}</td>
                <td class="text-center">${escapeHtml(dur)}</td>
                <td class="text-center">${escapeHtml(route)}</td>
                <td class="text-center"><strong>${reqQty}</strong> <span style="font-size: 9.5px; color:#475569;">${escapeHtml(unit)}</span></td>
                <td>${escapeHtml(instructions)}</td>
            </tr>
        `;
    });

    const generalAdvice = o.advice_instructions || o.instructions || o.reason_notes || '';

    return `
        <div class="h-header">
            <h1>MGU HOSPITAL</h1>
            <h2>DEPARTMENT OF PHARMACY & CLINICAL SERVICES</h2>
            <p>Campus Road, Medical City, M.P. - 482001 | Phone: +91 761 2456789</p>
            <h3 style="margin-top: 6px; padding: 4px 10px; background: #f1f5f9; border-radius: 4px; display: inline-block;">
                PATIENT PRESCRIPTION SLIP / CLINICAL MEDICATION ORDER
            </h3>
        </div>

        <div class="meta-grid">
            <div class="meta-card">
                <div class="meta-title">Patient Identification</div>
                <div class="meta-row"><span class="meta-label">Patient Name:</span><span class="meta-val"><strong>${escapeHtml(o.patient_name || '-')}</strong></span></div>
                <div class="meta-row"><span class="meta-label">UHID / Patient ID:</span><span class="meta-val"><code>${escapeHtml(o.uhid || '-')}</code></span></div>
                <div class="meta-row"><span class="meta-label">Patient Type:</span><span class="meta-val"><span class="badge">${escapeHtml(o.patient_type || 'OPD')}</span></span></div>
                ${o.gender || o.age ? `<div class="meta-row"><span class="meta-label">Age / Gender:</span><span class="meta-val">${escapeHtml(o.age || '-')} / ${escapeHtml(o.gender || '-')}</span></div>` : ''}
                ${o.ipd_number ? `
                    <div class="meta-row"><span class="meta-label">IPD Admission #:</span><span class="meta-val"><code>${escapeHtml(o.ipd_number)}</code></span></div>
                    <div class="meta-row"><span class="meta-label">Ward / Bed:</span><span class="meta-val">${escapeHtml(o.ward || '-')} / ${escapeHtml(o.bed_number || '-')}</span></div>
                ` : ''}
                ${o.opd_number ? `
                    <div class="meta-row"><span class="meta-label">OPD Reg #:</span><span class="meta-val"><code>${escapeHtml(o.opd_number)}</code></span></div>
                ` : ''}
                <div class="meta-row"><span class="meta-label">Department:</span><span class="meta-val">${escapeHtml(o.department_name || 'General Medicine')}</span></div>
            </div>

            <div class="meta-card">
                <div class="meta-title">Prescription & Clinical Details</div>
                <div class="meta-row"><span class="meta-label">Prescription / Order #:</span><span class="meta-val"><code>${escapeHtml(o.order_number || '-')}</code></span></div>
                <div class="meta-row"><span class="meta-label">Date & Time:</span><span class="meta-val">${orderDateStr} ${orderTimeStr}</span></div>
                <div class="meta-row"><span class="meta-label">Prescription Source:</span><span class="meta-val"><strong>${sourceLabel}</strong></span></div>
                <div class="meta-row"><span class="meta-label">Order Priority:</span><span class="meta-val"><span class="badge">${escapeHtml(o.priority || 'Routine')}</span></span></div>
                <div class="meta-row"><span class="meta-label">Prescribing Doctor:</span><span class="meta-val"><strong>${escapeHtml(o.doctor_name || 'Dr. Attending Physician')}</strong></span></div>
                ${isNurse ? `<div class="meta-row"><span class="meta-label">Requested by Nurse:</span><span class="meta-val">${escapeHtml(o.requested_by || 'Staff Nurse')}</span></div>` : ''}
                ${o.reviewed_by_doctor_name ? `<div class="meta-row"><span class="meta-label">Authorized By Doctor:</span><span class="meta-val"><strong>${escapeHtml(o.reviewed_by_doctor_name)}</strong></span></div>` : ''}
                ${o.diagnosis ? `<div class="meta-row"><span class="meta-label">Diagnosis:</span><span class="meta-val">${escapeHtml(o.diagnosis)}</span></div>` : ''}
            </div>
        </div>

        <div style="font-weight: 700; font-size: 11.5px; margin: 10px 0 4px 0; color: #1e3a8a;">
            Prescribed Medicines (${(o.items || []).length} items):
        </div>

        <table>
            <thead>
                <tr>
                    <th style="width: 25px;">#</th>
                    <th>Medicine Name & Salt</th>
                    <th class="text-center" style="width: 55px;">Strength</th>
                    <th class="text-center" style="width: 55px;">Form</th>
                    <th class="text-center" style="width: 70px;">Dosage/Freq</th>
                    <th class="text-center" style="width: 60px;">Duration</th>
                    <th class="text-center" style="width: 55px;">Route</th>
                    <th class="text-center" style="width: 65px;">Prescribed Qty</th>
                    <th>Instructions / Advice</th>
                </tr>
            </thead>
            <tbody>
                ${itemsRows || '<tr><td colspan="9" style="text-align:center; padding:15px; color:#64748b;">No medicine items listed.</td></tr>'}
            </tbody>
        </table>

        ${generalAdvice ? `
            <div style="margin-top: 10px; padding: 8px 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 4px; font-size: 11px;">
                <strong>Clinical Notes & Advice:</strong> ${escapeHtml(generalAdvice)}
            </div>
        ` : ''}

        <div class="signatures">
            <div>
                <p style="margin: 0; font-size: 10px; color: #64748b;">Printed on: ${new Date().toLocaleString('en-IN')}</p>
                <p style="margin: 2px 0 0 0; font-size: 10px; color: #64748b;">MGU Hospital HIMS — Official Clinical Prescription</p>
            </div>
            <div class="sign-col">
                Prescribing Doctor Signature
            </div>
            <div class="sign-col">
                Dispensing Pharmacist
            </div>
        </div>
    `;
}

function generateMedicineOrderReceiptHtml(o) {
    return generatePrescriptionSlipHtml(o);
}

/**
 * Generate formatted A4 HTML for Official Pharmacy Tax Invoice & Cash Receipt
 */
function generateTaxInvoiceHtml(sale, items, receiptNo = null) {
    if (!sale) return '<div style="padding:20px; text-align:center;">No invoice data available.</div>';

    const rcpNo = receiptNo || sale.receipt_number || '-';
    let itemsRows = '';

    (items || []).forEach((it, idx) => {
        const rate = parseFloat(it.rate || it.mrp || 0);
        const disc = parseFloat(it.discount_amount || 0);
        const lineTot = parseFloat(it.line_total || 0);

        itemsRows += `
            <tr>
                <td class="text-center">${idx + 1}</td>
                <td>
                    <strong>${escapeHtml(it.medicine_name)}</strong>
                    ${it.medicine_code ? `<span style="font-size: 9.5px; color: #475569;">(${escapeHtml(it.medicine_code)})</span>` : ''}
                </td>
                <td class="text-center"><code>${escapeHtml(it.batch_number || '-')}</code></td>
                <td class="text-center">${formatDateStr(it.expiry_date || '-')}</td>
                <td class="text-center"><strong>${it.quantity}</strong> ${escapeHtml(it.unit || '')}</td>
                <td class="text-right">₹${rate.toFixed(2)}</td>
                <td class="text-right">₹${disc.toFixed(2)}</td>
                <td class="text-center">${it.gst_rate || 12}%</td>
                <td class="text-right"><strong>₹${lineTot.toFixed(2)}</strong></td>
            </tr>
        `;
    });

    const gross = parseFloat(sale.gross_amount || 0);
    const discAmt = parseFloat(sale.discount_amount || 0);
    const taxAmt = parseFloat((sale.cgst_amount || 0) + (sale.sgst_amount || 0));
    const net = parseFloat(sale.net_amount || 0);
    const paid = parseFloat(sale.paid_amount || 0);
    const bal = parseFloat(sale.balance_amount || 0);

    return `
        <div class="h-header">
            <h1>MGU HOSPITAL</h1>
            <h2>DEPARTMENT OF PHARMACY & DRUG DISPENSING</h2>
            <p>Campus Road, Medical City, M.P. - 482001 | Phone: +91 761 2456789</p>
            <p>D.L. No: 20B/21B-MP-2024-99881 | GSTIN: 23AAACH1234F1Z5</p>
            <h3>PHARMACY TAX INVOICE / CASH RECEIPT</h3>
        </div>

        <div class="meta-grid">
            <div class="meta-card">
                <div class="meta-title">Patient Information</div>
                <div class="meta-row"><span class="meta-label">Patient Name:</span><span class="meta-val"><strong>${escapeHtml(sale.patient_name)}</strong></span></div>
                <div class="meta-row"><span class="meta-label">UHID / Reg No:</span><span class="meta-val"><code>${escapeHtml(sale.uhid || 'WALK-IN')}</code></span></div>
                <div class="meta-row"><span class="meta-label">Patient Type:</span><span class="meta-val"><span class="badge">${escapeHtml(sale.patient_type || 'COUNTER')}</span></span></div>
                ${sale.ipd_number ? `<div class="meta-row"><span class="meta-label">IPD Admission #:</span><span class="meta-val"><code>${escapeHtml(sale.ipd_number)}</code></span></div>` : ''}
                ${sale.opd_number ? `<div class="meta-row"><span class="meta-label">OPD Number:</span><span class="meta-val"><code>${escapeHtml(sale.opd_number)}</code></span></div>` : ''}
                <div class="meta-row"><span class="meta-label">Doctor / Ward:</span><span class="meta-val">${escapeHtml(sale.doctor_name || 'Attending Physician')} ${sale.ward_bed ? ' / ' + escapeHtml(sale.ward_bed) : ''}</span></div>
            </div>

            <div class="meta-card">
                <div class="meta-title">Invoice Details</div>
                <div class="meta-row"><span class="meta-label">Invoice Number:</span><span class="meta-val"><code>${escapeHtml(sale.invoice_number)}</code></span></div>
                <div class="meta-row"><span class="meta-label">Payment Receipt #:</span><span class="meta-val"><code>${escapeHtml(rcpNo)}</code></span></div>
                <div class="meta-row"><span class="meta-label">Date & Time:</span><span class="meta-val">${formatDateStr(sale.sale_date)} ${sale.sale_time || ''}</span></div>
                <div class="meta-row"><span class="meta-label">Payment Mode:</span><span class="meta-val"><strong>${escapeHtml(sale.payment_mode || 'Cash')}</strong></span></div>
                <div class="meta-row"><span class="meta-label">Payment Status:</span><span class="meta-val"><span class="badge">${escapeHtml(sale.payment_status || 'Paid')}</span></span></div>
                ${sale.order_number ? `<div class="meta-row"><span class="meta-label">Order Ref #:</span><span class="meta-val"><code>${escapeHtml(sale.order_number)}</code></span></div>` : ''}
            </div>
        </div>

        <div style="font-weight: 700; font-size: 11.5px; margin: 8px 0 3px 0; color: #1e3a8a;">
            Dispensed Medicines:
        </div>

        <table>
            <thead>
                <tr>
                    <th style="width: 25px;">#</th>
                    <th>Medicine Description</th>
                    <th class="text-center" style="width: 80px;">Batch</th>
                    <th class="text-center" style="width: 65px;">Expiry</th>
                    <th class="text-center" style="width: 55px;">Qty</th>
                    <th class="text-right" style="width: 60px;">Rate (₹)</th>
                    <th class="text-right" style="width: 55px;">Disc (₹)</th>
                    <th class="text-center" style="width: 45px;">GST%</th>
                    <th class="text-right" style="width: 75px;">Amount (₹)</th>
                </tr>
            </thead>
            <tbody>
                ${itemsRows}
            </tbody>
        </table>

        <div class="financial-box">
            <div class="financial-left">
                <p style="margin: 0 0 2px 0;"><strong>Terms & Policy:</strong></p>
                <p style="margin: 0; line-height: 1.4;">
                    * Goods once sold will be taken back only within 7 days with original invoice intact in sealed blister pack.<br>
                    * Store medicines as directed on packaging. Keep out of reach of children.
                </p>
            </div>

            <div class="financial-right">
                <div class="fin-row"><span>Gross Amount:</span><span>₹${gross.toFixed(2)}</span></div>
                <div class="fin-row"><span>Total Discount:</span><span>₹${discAmt.toFixed(2)}</span></div>
                <div class="fin-row"><span>CGST + SGST:</span><span>₹${taxAmt.toFixed(2)}</span></div>
                <div class="fin-row total"><span>NET AMOUNT:</span><span>₹${net.toFixed(2)}</span></div>
                <div class="fin-row"><span>Paid Amount:</span><span>₹${paid.toFixed(2)}</span></div>
                <div class="fin-row" style="${bal > 0 ? 'color:#b91c1c; font-weight:700;' : ''}"><span>Balance Due:</span><span>₹${bal.toFixed(2)}</span></div>
            </div>
        </div>

        <div class="signatures">
            <div>
                <span>Billed By: <strong>${escapeHtml(sale.billed_by || 'PHARMACIST')}</strong></span>
                <p style="margin: 2px 0 0 0; font-size: 10px; color: #64748b;">Printed: ${new Date().toLocaleString('en-IN')}</p>
            </div>
            <div class="sign-col">
                Authorized Pharmacist
            </div>
        </div>
    `;
}

/**
 * Click handler: Print Prescription from Order Details modal (Prescription only, no billing/pricing)
 */
function printMedicineOrderPrescription() {
    if (!currentActiveOrderData) {
        alert("No prescription details loaded to print. Please select an order first.");
        return;
    }

    const html = generatePrescriptionSlipHtml(currentActiveOrderData);

    // Populate isolated print container for DOM backup
    const rxPrintArea = document.getElementById('orderPrescriptionPrintArea') || document.getElementById('orderReceiptPrintArea');
    if (rxPrintArea) {
        rxPrintArea.innerHTML = html;
    }

    printHtmlContent("Prescription - " + (currentActiveOrderData.order_number || 'Rx'), html);
}

/**
 * Backward-compatible alias for printMedicineOrderPrescription
 */
function printMedicineOrderReceipt() {
    printMedicineOrderPrescription();
}

/**
 * Click handler: Print Tax Invoice from Order Details modal (without closing modal!)
 */
async function printDispensedTaxInvoice(saleId = null) {
    let targetSaleId = saleId;
    if (!targetSaleId && currentActiveOrderData) {
        if (currentActiveOrderData.sales && currentActiveOrderData.sales.length > 0) {
            targetSaleId = currentActiveOrderData.sales[0].id;
        } else if (currentActiveOrderData.sale_id) {
            targetSaleId = currentActiveOrderData.sale_id;
        }
    }

    if (!targetSaleId) {
        alert("No dispensed tax invoices found for this order. Medicines must be dispensed before a tax invoice can be printed.");
        return;
    }

    await printSavedTaxInvoice(targetSaleId);
}

/**
 * Print any saved tax invoice by sale ID directly via iframe (non-blocking)
 */
async function printSavedTaxInvoice(saleId) {
    try {
        const res = await fetch(`/api/pharmacy/sales/${saleId}`);
        const data = await res.json();
        if (!data.success || !data.sale) {
            alert(data.message || "Failed to load invoice for printing.");
            return;
        }

        const rcp = data.payments && data.payments.length ? data.payments[0].receipt_number : (data.sale.receipt_number || null);
        const html = generateTaxInvoiceHtml(data.sale, data.items, rcp);

        // Store active loaded invoice
        currentLoadedInvoiceData = { sale: data.sale, items: data.items, receiptNo: rcp };

        // Populate isolated print container for DOM backup
        const invPrintArea = document.getElementById('orderTaxInvoicePrintArea');
        if (invPrintArea) {
            invPrintArea.innerHTML = html;
        }

        printHtmlContent("Pharmacy Tax Invoice - " + data.sale.invoice_number, html);
    } catch (e) {
        console.error("printSavedTaxInvoice error:", e);
        alert("Error loading invoice for printing. Please check your network connection.");
    }
}

/**
 * Re-print invoice: loads data into print modal AND allows direct clean printing
 */
async function reprintInvoice(invoiceId) {
    try {
        const res = await fetch(`/api/pharmacy/sales/${invoiceId}`);
        const data = await res.json();
        if (data.success && data.sale) {
            const rcp = data.payments && data.payments.length ? data.payments[0].receipt_number : null;
            currentLoadedInvoiceData = { sale: data.sale, items: data.items, receiptNo: rcp };
            showInvoicePrintModal(data.sale, data.items, rcp);
        } else {
            alert(data.message || "Invoice not found.");
        }
    } catch (e) {
        console.error("reprintInvoice error:", e);
        alert('Could not fetch invoice for reprint');
    }
}

/**
 * Print currently loaded invoice inside #printInvoiceModal
 */
function printCurrentLoadedInvoice() {
    if (currentLoadedInvoiceData && currentLoadedInvoiceData.sale) {
        const html = generateTaxInvoiceHtml(currentLoadedInvoiceData.sale, currentLoadedInvoiceData.items, currentLoadedInvoiceData.receiptNo);
        printHtmlContent("Pharmacy Tax Invoice - " + currentLoadedInvoiceData.sale.invoice_number, html);
    } else {
        const printArea = document.getElementById('printableInvoiceContent');
        if (printArea) {
            printHtmlContent("Pharmacy Tax Invoice", printArea.innerHTML);
        } else {
            window.print();
        }
    }
}

// =========================================================================
// 14. PRESCRIPTION MANAGEMENT & DISPENSING REGISTER FRONTEND
// =========================================================================

let cachedPrescriptions = [];
let rxSearchDebounceTimer = null;
let currentRxQuickStatusFilter = null;
let currentActivePrescriptionRecord = null;

/**
 * Opens dedicated in-app Prescription Management workspace view
 */
function openPrescriptionsView() {
    closeAllModals();
    try { sessionStorage.setItem('hims_pharmacy_workspace', 'prescriptions'); } catch(e) {}

    const dash = document.getElementById('dashboardWorkspace');
    const ord = document.getElementById('ordersWorkspace');
    const adm = document.getElementById('admissionsWorkspace');
    const rx = document.getElementById('prescriptionsWorkspace');
    if (dash) dash.style.display = 'none';
    if (ord) ord.style.display = 'none';
    if (adm) adm.style.display = 'none';
    if (rx) rx.style.display = 'flex';

    // Update URL query parameter cleanly without reloading
    const url = new URL(window.location);
    if (url.searchParams.get('view') !== 'prescriptions') {
        url.searchParams.set('view', 'prescriptions');
        window.history.pushState({}, '', url.toString());
    }

    document.querySelectorAll('.top-menu-bar .nav-item').forEach(el => el.classList.remove('active'));
    const rxNav = document.getElementById('navPrescriptions');
    if (rxNav) rxNav.classList.add('active');

    loadPrescriptionsRegister();
}

/**
 * Loads real doctor prescriptions from the authoritative hospital database API
 */
async function loadPrescriptionsRegister(forceRefresh = false) {
    const errorBanner = document.getElementById('rxErrorBanner');
    const tbody = document.getElementById('prescriptionsTableBody');
    if (errorBanner) errorBanner.style.display = 'none';

    if (tbody && (!cachedPrescriptions.length || forceRefresh)) {
        tbody.innerHTML = `
            <tr>
                <td colspan="13" style="text-align: center; padding: 35px; color: #94a3b8;">
                    <i class="fas fa-spinner fa-spin" style="font-size: 20px; color: var(--primary-blue);"></i><br><br>
                    Loading authorized doctor prescriptions from hospital database...
                </td>
            </tr>
        `;
    }

    const q = document.getElementById('rxSearchInput')?.value.trim() || '';
    const patientType = document.getElementById('rxTypeFilter')?.value || 'ALL';
    const dept = document.getElementById('rxDeptFilter')?.value || 'ALL';
    const doctor = document.getElementById('rxDoctorFilter')?.value || 'ALL';
    const status = document.getElementById('rxStatusFilter')?.value || 'ALL';
    const dateFrom = document.getElementById('rxDateFrom')?.value || '';
    const dateTo = document.getElementById('rxDateTo')?.value || '';

    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (patientType && patientType !== 'ALL') params.set('patient_type', patientType);
    if (dept && dept !== 'ALL') params.set('department', dept);
    if (doctor && doctor !== 'ALL') params.set('doctor', doctor);
    if (status && status !== 'ALL') params.set('status', status);
    if (dateFrom) params.set('date_from', dateFrom);
    if (dateTo) params.set('date_to', dateTo);

    try {
        const res = await fetch(`/api/pharmacy/prescriptions?${params.toString()}`);
        if (!res.ok) {
            throw new Error(`Server returned HTTP ${res.status}`);
        }
        const data = await res.json();
        if (!data.success) {
            throw new Error(data.message || 'Failed to load prescriptions');
        }

        cachedPrescriptions = data.prescriptions || [];

        // Populate department filter options if not yet populated
        const deptSelect = document.getElementById('rxDeptFilter');
        if (deptSelect && deptSelect.options.length <= 1 && data.departments && data.departments.length) {
            const currentVal = deptSelect.value;
            deptSelect.innerHTML = '<option value="ALL">All Departments</option>' +
                data.departments.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
            deptSelect.value = currentVal;
        }

        // Populate doctor filter options if not yet populated
        const docSelect = document.getElementById('rxDoctorFilter');
        if (docSelect && docSelect.options.length <= 1 && data.doctors && data.doctors.length) {
            const currentVal = docSelect.value;
            docSelect.innerHTML = '<option value="ALL">All Doctors</option>' +
                data.doctors.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
            docSelect.value = currentVal;
        }

        // Update KPI Counters
        const totalCount = data.total_count !== undefined ? data.total_count : cachedPrescriptions.length;
        const pendingCount = data.pending_count !== undefined ? data.pending_count : 0;
        const partialCount = data.partial_count !== undefined ? data.partial_count : 0;
        const fullCount = data.full_count !== undefined ? data.full_count : 0;
        const docCount = data.doctor_count !== undefined ? data.doctor_count : 0;

        const kpiTotal = document.getElementById('kpiRxTotal');
        if (kpiTotal) kpiTotal.innerText = totalCount;

        const kpiPending = document.getElementById('kpiRxPending');
        if (kpiPending) kpiPending.innerText = pendingCount;

        const kpiPartial = document.getElementById('kpiRxPartial');
        if (kpiPartial) kpiPartial.innerText = partialCount;

        const kpiFull = document.getElementById('kpiRxFull');
        if (kpiFull) kpiFull.innerText = fullCount;

        const kpiDocs = document.getElementById('kpiRxDoctors');
        if (kpiDocs) kpiDocs.innerText = docCount;

        const badgeTotal = document.getElementById('rxTotalBadge');
        if (badgeTotal) badgeTotal.innerText = `${totalCount} Prescriptions`;

        const refreshedEl = document.getElementById('rxLastRefreshed');
        if (refreshedEl) {
            const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            refreshedEl.innerHTML = `<i class="far fa-clock"></i> Last refreshed at ${timeStr}`;
        }

        renderPrescriptionsTable(cachedPrescriptions);

    } catch (err) {
        console.error("Error loading prescriptions:", err);
        if (errorBanner) {
            errorBanner.style.display = 'flex';
            const msgEl = document.getElementById('rxErrorMessage');
            if (msgEl) msgEl.innerHTML = `<i class="fas fa-exclamation-triangle"></i> Unable to load prescriptions: ${escapeHtml(err.message)}`;
        }
        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="13" style="text-align: center; padding: 40px; color: #dc2626;">
                        <i class="fas fa-exclamation-circle" style="font-size: 24px; margin-bottom: 8px;"></i>
                        <div style="font-size: 13px; font-weight: 600;">Unable to connect to hospital prescriptions database</div>
                        <div style="font-size: 11.5px; color: #64748b; margin-top: 4px;">Please verify network/database connectivity and try again.</div>
                        <button class="btn btn-outline" style="margin-top: 10px; padding: 4px 12px; font-size: 11px;" onclick="loadPrescriptionsRegister(true)">
                            <i class="fas fa-sync"></i> Retry
                        </button>
                    </td>
                </tr>
            `;
        }
    }
}

/**
 * Renders the prescriptions register table with actions and status badges
 */
function renderPrescriptionsTable(prescriptions) {
    const tbody = document.getElementById('prescriptionsTableBody');
    if (!tbody) return;

    let list = prescriptions || [];

    // Apply quick counter filter if active
    if (currentRxQuickStatusFilter) {
        if (currentRxQuickStatusFilter === 'Submitted') {
            list = list.filter(p => p.status === 'Submitted' || p.status === 'Pending' || p.status === 'Draft');
        } else {
            list = list.filter(p => p.status === currentRxQuickStatusFilter);
        }
    }

    const countBadge = document.getElementById('rxTableCountBadge');
    if (countBadge) countBadge.innerText = `${list.length} records`;

    const statusLabel = document.getElementById('rxFilterStatusLabel');
    if (statusLabel) {
        if (currentRxQuickStatusFilter) {
            statusLabel.innerHTML = `Filtered by quick status: <strong>${escapeHtml(currentRxQuickStatusFilter)}</strong> (${list.length})`;
        } else if (prescriptions.length !== cachedPrescriptions.length) {
            statusLabel.innerHTML = `Filtered: <strong>${list.length}</strong> of ${cachedPrescriptions.length} prescriptions`;
        } else {
            statusLabel.innerHTML = `Showing all <strong>${list.length}</strong> active doctor prescriptions`;
        }
    }

    if (list.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="13" style="text-align: center; padding: 45px 20px; color: #64748b;">
                    <i class="fas fa-prescription" style="font-size: 32px; color: #cbd5e1; margin-bottom: 10px;"></i>
                    <div style="font-size: 14px; font-weight: 600; color: #334155;">No Doctor Prescriptions Found</div>
                    <div style="font-size: 12px; color: #94a3b8; margin-top: 4px;">Try adjusting your search terms or clearing the status/date filters.</div>
                    <button class="btn btn-outline" style="margin-top: 12px; padding: 5px 14px; font-size: 11.5px;" onclick="resetPrescriptionsFilters()">
                        <i class="fas fa-undo"></i> Reset Filters
                    </button>
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = list.map((p, index) => {
        const isIPD = (p.encounter_type || '').toUpperCase() === 'IPD';
        const typeBadge = isIPD
            ? `<span class="badge" style="background: #e0f2fe; color: #0369a1; font-weight: 700; border: 1px solid #bae6fd;">IPD</span>`
            : `<span class="badge" style="background: #fef3c7; color: #92400e; font-weight: 700; border: 1px solid #fde68a;">OPD</span>`;

        // Encounter reference: OPD Registration or IPD Admission
        let encRefHtml = '-';
        if (isIPD && p.ipd_number) {
            encRefHtml = `<span style="font-family: monospace; font-weight: 700; color: #0369a1;"><i class="fas fa-procedures" style="font-size: 10px;"></i> ${escapeHtml(p.ipd_number)}</span>`;
        } else if (p.opd_number) {
            encRefHtml = `<span style="font-family: monospace; font-weight: 700; color: #b45309;"><i class="fas fa-stethoscope" style="font-size: 10px;"></i> ${escapeHtml(p.opd_number)}</span>`;
        }

        // Dispensing status badge
        let statusBadge = '';
        const st = p.status || 'Submitted';
        if (st === 'Fully Dispensed') {
            statusBadge = `<span class="badge" style="background: #dcfce7; color: #15803d; border: 1px solid #bbf7d0; font-weight: 700;"><i class="fas fa-check-double"></i> Fully Dispensed</span>`;
        } else if (st === 'Partially Dispensed') {
            statusBadge = `<span class="badge" style="background: #f3e8ff; color: #7e22ce; border: 1px solid #e9d5ff; font-weight: 700;"><i class="fas fa-hourglass-half"></i> Partial (${p.total_issued || 0}/${p.total_prescribed || 0})</span>`;
        } else if (st === 'Cancelled') {
            statusBadge = `<span class="badge" style="background: #fee2e2; color: #b91c1c; border: 1px solid #fecaca; font-weight: 700;"><i class="fas fa-ban"></i> Cancelled</span>`;
        } else {
            statusBadge = `<span class="badge" style="background: #fef3c7; color: #b45309; border: 1px solid #fde68a; font-weight: 700;"><i class="fas fa-clock"></i> Pending Dispense</span>`;
        }

        // Format Date and Time
        const rxDate = formatDateStr(p.prescription_date || p.created_at);
        const rxTime = p.created_at ? new Date(p.created_at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : '';

        // Dispense button eligibility
        const canDispense = (st !== 'Fully Dispensed' && st !== 'Cancelled');

        return `
            <tr style="border-bottom: 1px solid #e2e8f0; transition: background 0.15s;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background=''">
                <td style="text-align: center; color: #64748b; font-weight: 500;">${index + 1}</td>
                <td>
                    <div style="font-family: monospace; font-weight: 700; color: #0284c7; cursor: pointer;" onclick="viewPrescriptionDetails(${p.id})">
                        ${escapeHtml(p.prescription_number || `RX-${p.id}`)}
                    </div>
                </td>
                <td style="white-space: nowrap;">
                    <div style="font-weight: 600; color: #334155;">${rxDate}</div>
                    ${rxTime ? `<div style="font-size: 10.5px; color: #94a3b8;">${rxTime}</div>` : ''}
                </td>
                <td>
                    <div style="font-weight: 700; color: var(--primary-dark);">${escapeHtml(p.patient_name || 'Unknown Patient')}</div>
                    ${p.gender || p.age ? `<div style="font-size: 11px; color: #64748b;">${escapeHtml(p.age || '')} ${escapeHtml(p.gender || '')}</div>` : ''}
                </td>
                <td>
                    <span style="font-family: monospace; background: #f1f5f9; padding: 2px 6px; border-radius: 3px; font-weight: 600;">
                        ${escapeHtml(p.uhid || '-')}
                    </span>
                </td>
                <td>${encRefHtml}</td>
                <td style="text-align: center;">${typeBadge}</td>
                <td>${escapeHtml(p.department_name || '-')}</td>
                <td>
                    <div style="font-weight: 600; color: #1e293b;"><i class="fas fa-user-md" style="font-size: 10.5px; color: #0284c7;"></i> ${escapeHtml(p.doctor_name || 'Dr. Consultant')}</div>
                </td>
                <td style="max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHtml(p.diagnosis || '')}">
                    ${escapeHtml(p.diagnosis || '-')}
                </td>
                <td style="text-align: center;">
                    <span class="badge" style="background: #f1f5f9; color: #475569; font-weight: 600;">${p.total_items || p.item_count || 0} items</span>
                </td>
                <td style="text-align: center;">${statusBadge}</td>
                <td style="text-align: center; white-space: nowrap;">
                    <div style="display: inline-flex; gap: 4px; align-items: center;">
                        <button class="btn btn-outline" style="padding: 3px 8px; font-size: 11px;" title="View Complete Prescription Details" onclick="viewPrescriptionDetails(${p.id})">
                            <i class="fas fa-eye"></i> Details
                        </button>
                        ${canDispense ? `
                            <button class="btn btn-success" style="padding: 3px 8px; font-size: 11px; font-weight: 600;" title="Dispense Prescribed Medicines" onclick="openPrescriptionDispense(${p.id})">
                                <i class="fas fa-pills"></i> Dispense
                            </button>
                        ` : ''}
                        <button class="btn btn-outline" style="padding: 3px 7px; font-size: 11px;" title="Print Doctor Prescription" onclick="printPrescriptionReceipt(${p.id})">
                            <i class="fas fa-print"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

/**
 * Real-time debounced search handler for prescriptions register
 */
function debouncePrescriptionsSearch() {
    clearTimeout(rxSearchDebounceTimer);
    rxSearchDebounceTimer = setTimeout(() => {
        applyPrescriptionsFilters();
    }, 300);
}

/**
 * Applies search and multi-criteria filters
 */
function applyPrescriptionsFilters() {
    currentRxQuickStatusFilter = null;
    loadPrescriptionsRegister();
}

/**
 * Resets all prescription filters to default view
 */
function resetPrescriptionsFilters() {
    currentRxQuickStatusFilter = null;
    const sInput = document.getElementById('rxSearchInput');
    if (sInput) sInput.value = '';
    const tFilter = document.getElementById('rxTypeFilter');
    if (tFilter) tFilter.value = 'ALL';
    const dFilter = document.getElementById('rxDeptFilter');
    if (dFilter) dFilter.value = 'ALL';
    const docFilter = document.getElementById('rxDoctorFilter');
    if (docFilter) docFilter.value = 'ALL';
    const stFilter = document.getElementById('rxStatusFilter');
    if (stFilter) stFilter.value = 'ALL';
    const dfInput = document.getElementById('rxDateFrom');
    if (dfInput) dfInput.value = '';
    const dtInput = document.getElementById('rxDateTo');
    if (dtInput) dtInput.value = '';
    loadPrescriptionsRegister();
}

/**
 * Quick filter by prescription status counter cards
 */
function filterPrescriptionsByQuickStatus(status) {
    currentRxQuickStatusFilter = status;
    renderPrescriptionsTable(cachedPrescriptions);
}

/**
 * Opens detailed prescription view modal with real patient, doctor, medicine balances & history
 */
async function viewPrescriptionDetails(rxId) {
    if (!rxId) return;

    openModal('prescriptionDetailsModal');

    const setText = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.innerText = val !== undefined && val !== null ? val : '-';
    };

    setText('modalRxNumber', 'Loading...');
    setText('modalRxPatientName', 'Loading patient details...');
    setText('modalRxUhid', '-');
    setText('modalRxAgeGender', '-');
    setText('modalRxPatientType', '-');
    setText('modalRxEncounterRef', '-');
    setText('modalRxWardBed', '-');
    setText('modalRxPhone', '-');
    setText('modalRxDate', '-');
    setText('modalRxDoctor', '-');
    setText('modalRxDepartment', '-');
    setText('modalRxDiagnosis', '-');
    setText('modalRxAdvice', '-');

    const itemsTbody = document.getElementById('modalRxItemsTableBody');
    if (itemsTbody) {
        itemsTbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: #94a3b8; padding: 15px;"><i class="fas fa-spinner fa-spin"></i> Loading prescribed medicines...</td></tr>`;
    }

    const histTbody = document.getElementById('modalRxDispenseHistoryBody');
    if (histTbody) {
        histTbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #94a3b8; padding: 15px;"><i class="fas fa-spinner fa-spin"></i> Loading dispensing history...</td></tr>`;
    }

    try {
        const res = await fetch(`/api/pharmacy/prescriptions/${rxId}`);
        const data = await res.json();
        if (!data.success || !data.prescription) {
            throw new Error(data.message || 'Prescription record not found');
        }

        const p = data.prescription;
        currentActivePrescriptionRecord = p;

        setText('modalRxNumber', p.prescription_number || `RX-${p.id}`);
        setText('modalRxPatientName', p.patient_name || 'Patient');
        setText('modalRxUhid', p.uhid || '-');
        setText('modalRxAgeGender', `${p.age || '-'} / ${p.gender || '-'}`);
        setText('modalRxPatientType', (p.encounter_type || 'OPD').toUpperCase());

        const isIPD = (p.encounter_type || '').toUpperCase() === 'IPD';
        const encRef = isIPD ? (p.ipd_number ? `IPD: ${p.ipd_number}` : '-') : (p.opd_number ? `OPD: ${p.opd_number}` : '-');
        setText('modalRxEncounterRef', encRef);

        const wardBedStr = (p.ward || p.bed_number) ? `${p.ward || '-'} / Bed: ${p.bed_number || '-'}` : (isIPD ? 'Not Assigned' : 'N/A (Outpatient)');
        setText('modalRxWardBed', wardBedStr);
        setText('modalRxPhone', p.phone || p.mobile || '-');

        setText('modalRxDate', formatDateStr(p.prescription_date || p.created_at));
        setText('modalRxDoctor', p.doctor_name || 'Attending Consultant');
        setText('modalRxDepartment', p.department_name || 'General Medicine');
        setText('modalRxDiagnosis', p.diagnosis || 'None Recorded');
        setText('modalRxAdvice', p.advice_instructions || 'None');

        const statusBadgeEl = document.getElementById('modalRxStatusBadge');
        if (statusBadgeEl) {
            statusBadgeEl.innerText = p.status || 'Submitted';
            statusBadgeEl.className = p.status === 'Fully Dispensed' ? 'badge badge-success' : (p.status === 'Partially Dispensed' ? 'badge badge-warning' : 'badge badge-info');
        }

        // Render Prescribed Medicines with balance calculations
        const items = p.items || [];
        const itemsBadge = document.getElementById('modalRxItemCountBadge');
        if (itemsBadge) itemsBadge.innerText = `${items.length} items`;

        if (itemsTbody) {
            if (items.length === 0) {
                itemsTbody.innerHTML = `<tr><td colspan="10" style="text-align: center; color: #94a3b8; padding: 12px;">No medicine items recorded in this prescription.</td></tr>`;
            } else {
                itemsTbody.innerHTML = items.map((it, idx) => {
                    const reqQty = it.quantity || 1;
                    const issQty = it.issued_quantity || 0;
                    const remQty = Math.max(0, reqQty - issQty);

                    return `
                        <tr>
                            <td style="text-align: center; color: #64748b;">${idx + 1}</td>
                            <td>
                                <strong>${escapeHtml(it.medicine_name)}</strong>
                                ${it.strength || it.dosage_form ? `<div style="font-size: 11px; color: #64748b;">${escapeHtml(it.strength || '')} ${escapeHtml(it.dosage_form || '')}</div>` : ''}
                            </td>
                            <td>${escapeHtml(it.dose || '-')}</td>
                            <td>${escapeHtml(it.route || 'Oral')}</td>
                            <td>${escapeHtml(it.frequency || '1-0-1')}</td>
                            <td>${escapeHtml(it.duration || '-')}</td>
                            <td style="text-align: center; font-weight: 700; color: #1e293b;">${reqQty}</td>
                            <td style="text-align: center; font-weight: 700; color: #166534;">${issQty}</td>
                            <td style="text-align: center; font-weight: 700; color: ${remQty > 0 ? '#b91c1c' : '#64748b'};">${remQty}</td>
                            <td style="font-size: 11px; color: #475569;">${escapeHtml(it.special_instructions || '-')}</td>
                        </tr>
                    `;
                }).join('');
            }
        }

        // Render Dispensing / Billing History
        const dispHistory = p.dispensing_history || [];
        const histBadge = document.getElementById('modalRxDispenseHistoryBadge');
        if (histBadge) histBadge.innerText = `${dispHistory.length} issues`;

        if (histTbody) {
            if (dispHistory.length === 0) {
                histTbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #94a3b8; padding: 12px;">No medicine issues recorded yet for this prescription.</td></tr>`;
            } else {
                histTbody.innerHTML = dispHistory.map(d => `
                    <tr>
                        <td style="white-space: nowrap;">${formatDateStr(d.sale_date || d.created_at)}</td>
                        <td><span style="font-family: monospace; font-weight: 600; color: #0284c7;">${escapeHtml(d.invoice_number)}</span></td>
                        <td>${escapeHtml(d.medicine_name)}</td>
                        <td>${escapeHtml(d.batch_number || '-')}</td>
                        <td style="text-align: right; font-weight: 700; color: #166534;">${d.quantity}</td>
                        <td style="text-align: right;">₹${parseFloat(d.unit_price || 0).toFixed(2)}</td>
                        <td style="text-align: right; font-weight: 700;">₹${parseFloat(d.total_price || 0).toFixed(2)}</td>
                    </tr>
                `).join('');
            }
        }

        // Configure Print and Dispense buttons
        const btnPrint = document.getElementById('btnModalPrintRx');
        if (btnPrint) {
            btnPrint.onclick = () => printPrescriptionReceipt(rxId);
        }

        const btnDispense = document.getElementById('btnModalDispenseRx');
        if (btnDispense) {
            const canDispense = (p.status !== 'Fully Dispensed' && p.status !== 'Cancelled');
            btnDispense.style.display = canDispense ? 'inline-flex' : 'none';
            btnDispense.onclick = () => openPrescriptionDispense(rxId);
        }

    } catch (e) {
        console.error("Error loading prescription details:", e);
        alert("Failed to load prescription details: " + e.message);
        closeModal('prescriptionDetailsModal');
    }
}

/**
 * Initiates the FEFO dispensing workflow for a prescription
 */
function openPrescriptionDispense(rxId) {
    if (!rxId) return;
    closeModal('prescriptionDetailsModal');
    openOrderDispenseModal('DOCTOR_RX', rxId);
}

/**
 * Prints the official Doctor Prescription receipt
 */
async function printPrescriptionReceipt(rxId) {
    if (!rxId) return;

    try {
        let p = currentActivePrescriptionRecord;
        if (!p || p.id !== Number(rxId)) {
            const res = await fetch(`/api/pharmacy/prescriptions/${rxId}`);
            const data = await res.json();
            if (!data.success || !data.prescription) {
                return alert("Failed to fetch prescription for printing");
            }
            p = data.prescription;
        }

        const html = generateDoctorPrescriptionPrintHtml(p);
        printHtmlContent(`Doctor Prescription - ${p.prescription_number || p.id}`, html);

    } catch (err) {
        console.error("printPrescriptionReceipt error:", err);
        alert("Unable to generate prescription print preview.");
    }
}

/**
 * Generates official A4 HTML document for Doctor Prescription
 */
function generateDoctorPrescriptionPrintHtml(p) {
    const isIPD = (p.encounter_type || '').toUpperCase() === 'IPD';
    const rxDate = formatDateStr(p.prescription_date || p.created_at);
    const encRef = isIPD ? (p.ipd_number ? `IPD: ${p.ipd_number}` : '-') : (p.opd_number ? `OPD: ${p.opd_number}` : '-');

    let itemsRows = '';
    (p.items || []).forEach((it, idx) => {
        itemsRows += `
            <tr>
                <td class="text-center">${idx + 1}</td>
                <td>
                    <strong>${escapeHtml(it.medicine_name)}</strong>
                    ${it.strength || it.dosage_form ? `<span style="font-size: 9.5px; color: #475569;">(${escapeHtml(it.strength || '')} ${escapeHtml(it.dosage_form || '')})</span>` : ''}
                </td>
                <td class="text-center">${escapeHtml(it.dose || '-')}</td>
                <td>${escapeHtml(it.route || 'Oral')}</td>
                <td>${escapeHtml(it.frequency || '1-0-1')}</td>
                <td>${escapeHtml(it.duration || '-')}</td>
                <td class="text-center"><strong>${it.quantity || 1}</strong></td>
                <td>${escapeHtml(it.special_instructions || '-')}</td>
            </tr>
        `;
    });

    return `
        <div class="h-header">
            <h1>MGU HOSPITAL & RESEARCH INSTITUTE</h1>
            <h2>Department of Pharmacy & Clinical Pharmacology</h2>
            <p>100 Feet Road, New Delhi &bull; Phone: +91 11 2345 6789 &bull; Pharmacy Emergency: +91 11 2345 6790</p>
            <h3>OFFICIAL DOCTOR PRESCRIPTION</h3>
        </div>

        <div class="meta-grid">
            <div class="meta-card">
                <div class="meta-title"><i class="fas fa-user"></i> Patient Demographics</div>
                <div class="meta-row"><span class="meta-label">Patient Name:</span><span class="meta-val">${escapeHtml(p.patient_name || 'Patient')}</span></div>
                <div class="meta-row"><span class="meta-label">UHID:</span><span class="meta-val"><code>${escapeHtml(p.uhid || '-')}</code></span></div>
                <div class="meta-row"><span class="meta-label">Age / Sex:</span><span class="meta-val">${escapeHtml(p.age || '-')} / ${escapeHtml(p.gender || '-')}</span></div>
                <div class="meta-row"><span class="meta-label">Patient Type:</span><span class="meta-val"><strong>${isIPD ? 'IPD Inpatient' : 'OPD Outpatient'}</strong></span></div>
                <div class="meta-row"><span class="meta-label">Encounter Ref:</span><span class="meta-val">${encRef}</span></div>
                ${isIPD && (p.ward || p.bed_number) ? `<div class="meta-row"><span class="meta-label">Ward / Bed:</span><span class="meta-val">${escapeHtml(p.ward || '')} / ${escapeHtml(p.bed_number || '')}</span></div>` : ''}
            </div>

            <div class="meta-card">
                <div class="meta-title"><i class="fas fa-stethoscope"></i> Clinical & Prescriber Details</div>
                <div class="meta-row"><span class="meta-label">Prescription No:</span><span class="meta-val"><strong style="color: #0284c7;">${escapeHtml(p.prescription_number || `RX-${p.id}`)}</strong></span></div>
                <div class="meta-row"><span class="meta-label">Prescription Date:</span><span class="meta-val">${rxDate}</span></div>
                <div class="meta-row"><span class="meta-label">Prescribing Doctor:</span><span class="meta-val"><strong>${escapeHtml(p.doctor_name || 'Dr. Consultant')}</strong></span></div>
                <div class="meta-row"><span class="meta-label">Department:</span><span class="meta-val">${escapeHtml(p.department_name || 'General Medicine')}</span></div>
                <div class="meta-row"><span class="meta-label">Prescription Status:</span><span class="meta-val"><span class="badge">${escapeHtml(p.status || 'Active')}</span></span></div>
                ${p.diagnosis ? `<div class="meta-row"><span class="meta-label">Diagnosis:</span><span class="meta-val">${escapeHtml(p.diagnosis)}</span></div>` : ''}
            </div>
        </div>

        <div style="margin-top: 8px;">
            <div style="font-weight: 700; font-size: 11px; text-transform: uppercase; color: #1e3a8a; margin-bottom: 4px;">
                <i class="fas fa-pills"></i> Prescribed Medicines:
            </div>
            <table>
                <thead>
                    <tr>
                        <th style="width: 28px;" class="text-center">#</th>
                        <th>Medicine & Strength</th>
                        <th class="text-center">Dose</th>
                        <th>Route</th>
                        <th>Frequency</th>
                        <th>Duration</th>
                        <th class="text-center">Total Qty</th>
                        <th>Special Instructions</th>
                    </tr>
                </thead>
                <tbody>
                    ${itemsRows}
                </tbody>
            </table>
        </div>

        ${p.advice_instructions ? `
            <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 4px; padding: 8px 10px; margin-bottom: 12px; font-size: 11px;">
                <strong style="color: #1e3a8a;"><i class="fas fa-notes-medical"></i> Clinical Advice & Diet Instructions:</strong>
                <div style="margin-top: 3px; color: #334155;">${escapeHtml(p.advice_instructions)}</div>
            </div>
        ` : ''}

        <div class="signatures">
            <div class="sign-col">
                <br><br>
                Dispensing Pharmacist
            </div>
            <div class="sign-col">
                <br><br>
                Prescribing Doctor (${escapeHtml(p.doctor_name || 'Signature')})
            </div>
        </div>

        <div style="margin-top: 25px; text-align: center; font-size: 9.5px; color: #64748b; border-top: 1px dashed #cbd5e1; padding-top: 6px;">
            This is a computer-generated prescription issued through MGU Hospital HIMS. Connected to Doctor Management, OPD, and EMR records.
        </div>
    `;
}
