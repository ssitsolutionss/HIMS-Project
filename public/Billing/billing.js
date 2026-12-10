/**
 * MGU Hospital HIMS — Billing Management System Frontend Logic
 * Multi-Window Desktop-Style Movable & Resizable Window Manager Architecture
 */

// =========================================================================
// 1. GLOBAL UTILITIES, CLOCK, AUTH & TOASTS
// =========================================================================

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

function sanitizeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function escapeHtml(str) {
    return sanitizeHtml(str);
}

// Clock Display
function updateClock() {
    const now = new Date();
    const el = document.getElementById('clock');
    if (el) {
        el.innerText = now.toLocaleString('en-IN', {
            day: '2-digit', month: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
        });
    }
}
setInterval(updateClock, 1000);
updateClock();

// Modal Helpers
function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'flex';
}

function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
}

// Toast Notifications
function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    let icon = 'info-circle';
    if (type === 'success') icon = 'check-circle';
    if (type === 'error') icon = 'exclamation-circle';
    if (type === 'warning') icon = 'exclamation-triangle';
    toast.innerHTML = `<i class="fas fa-${icon}"></i> <span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

// Procedure Menu Dropdown Handlers
function initProcedureDropdown() {
    const container = document.getElementById('menuProcedureReceipt');
    const menu = document.getElementById('procedureDropdownMenu');
    if (!container || !menu) return;

    container.addEventListener('mouseenter', () => {
        menu.classList.remove('force-hide');
    });

    container.addEventListener('mouseleave', () => {
        menu.classList.remove('force-hide');
        menu.classList.remove('show');
    });

    window.addEventListener('click', (e) => {
        if (!e.target.closest('#menuProcedureReceipt')) {
            closeProcedureDropdown();
        }
    });
}

function toggleProcedureDropdown(e) {
    if (e) e.stopPropagation();
    closeInvestigationDropdown();
    if (typeof closeReportDropdown === 'function') closeReportDropdown();
    const menu = document.getElementById('procedureDropdownMenu');
    if (menu) {
        menu.classList.remove('force-hide');
        menu.classList.toggle('show');
    }
}

function closeProcedureDropdown() {
    const menu = document.getElementById('procedureDropdownMenu');
    if (menu) {
        menu.classList.add('force-hide');
        menu.classList.remove('show');
    }
}

// Investigation Menu Dropdown Handlers
function initInvestigationDropdown() {
    const container = document.getElementById('menuInvestigationReceipt');
    const menu = document.getElementById('investigationDropdownMenu');
    if (!container || !menu) return;

    container.addEventListener('mouseenter', () => {
        menu.classList.remove('force-hide');
    });

    container.addEventListener('mouseleave', () => {
        menu.classList.remove('force-hide');
        menu.classList.remove('show');
    });

    window.addEventListener('click', (e) => {
        if (!e.target.closest('#menuInvestigationReceipt')) {
            closeInvestigationDropdown();
        }
    });
}

// Report Menu Dropdown Handlers
function initReportDropdown() {
    const container = document.getElementById('menuBillingReport');
    const menu = document.getElementById('reportDropdownMenu');
    if (!container || !menu) return;

    container.addEventListener('mouseenter', () => {
        menu.classList.remove('force-hide');
    });

    container.addEventListener('mouseleave', () => {
        menu.classList.remove('force-hide');
        menu.classList.remove('show');
    });

    window.addEventListener('click', (e) => {
        if (!e.target.closest('#menuBillingReport')) {
            closeReportDropdown();
        }
    });
}

function toggleReportDropdown(e) {
    if (e) e.stopPropagation();
    closeProcedureDropdown();
    closeInvestigationDropdown();
    const menu = document.getElementById('reportDropdownMenu');
    if (menu) {
        menu.classList.remove('force-hide');
        menu.classList.toggle('show');
    }
}

function closeReportDropdown() {
    const menu = document.getElementById('reportDropdownMenu');
    if (menu) {
        menu.classList.add('force-hide');
        menu.classList.remove('show');
    }
}

function selectBillingReportItem(reportName, e) {
    if (e) e.stopPropagation();
    closeReportDropdown();
    window.selectedBillingReportMenu = reportName;

    if (reportName === 'Outdoor Type Wise Collection') {
        openOutdoorTypeWiseCollectionWindow();
        return;
    }

    if (reportName === 'Outdoor User Collection Report') {
        openOutdoorUserCollectionWindow();
        return;
    }

    if (reportName === 'Indoor Advance Receipt Report') {
        openIndoorAdvanceReceiptWindow();
        return;
    }

    if (reportName === 'Indoor Advance Refund Report') {
        openIndoorAdvanceRefundWindow();
        return;
    }

    if (reportName === 'Indoor Type Wise Report') {
        openIndoorTypeWiseWindow();
        return;
    }

    if (reportName === 'Procedure Collection Report') {
        openProcedureCollectionWindow();
        return;
    }

    if (reportName === 'Procedure Refund Report') {
        openProcedureRefundWindow();
        return;
    }

    if (reportName === 'Procedure Refund Detail Report' || reportName === 'Procedure Collection Detail Report') {
        openProcedureRefundDetailWindow();
        return;
    }

    if (reportName === 'Procedure Summary Report') {
        openProcedureSummaryWindow();
        return;
    }

    if (reportName === 'Investigation Receipt Collection') {
        openInvestigationCollectionWindow();
        return;
    }

    if (reportName === 'Investigation Refund Report') {
        openInvestigationRefundWindow();
        return;
    }

    if (reportName === 'Investigation Summary Report') {
        openInvestigationSummaryWindow();
        return;
    }

    if (typeof openBillingSearchWindow === 'function') {
        openBillingSearchWindow('reports');
    }
    setTimeout(() => {
        const selectEl = document.querySelector('#bsPaneReports select');
        if (selectEl) {
            const target = String(reportName || '').toLowerCase();
            const match = Array.from(selectEl.options).find(
                (opt) => opt.text.toLowerCase().includes(target) || opt.value.toLowerCase() === target
            );
            if (match) {
                selectEl.value = match.value;
                selectEl.dispatchEvent(new Event('change', { bubbles: true }));
            }
        }
    }, 50);
}

document.addEventListener('DOMContentLoaded', () => {
    initReportDropdown();
});

function toggleInvestigationDropdown(e) {
    if (e) e.stopPropagation();
    closeProcedureDropdown();
    const menu = document.getElementById('investigationDropdownMenu');
    if (menu) {
        menu.classList.remove('force-hide');
        menu.classList.toggle('show');
    }
}

function closeInvestigationDropdown() {
    const menu = document.getElementById('investigationDropdownMenu');
    if (menu) {
        menu.classList.add('force-hide');
        menu.classList.remove('show');
    }
}

// Authentication Check
async function authorizeAccess() {
    const userData = localStorage.getItem('himsUser');
    if (!userData) return;
    try {
        const user = JSON.parse(userData);
        const nameEl = document.getElementById('current_username');
        if (nameEl && user.username) nameEl.innerText = user.username.toUpperCase();
    } catch (e) { }
}

function getBillingAuthHeaders(extraHeaders = {}) {
    const headers = { ...extraHeaders };
    try {
        const userDataStr = localStorage.getItem('himsUser');
        if (userDataStr) {
            const user = JSON.parse(userDataStr);
            if (user.username) headers['x-hims-username'] = user.username;
            if (user.sessionId || user.session_id) headers['x-session-id'] = user.sessionId || user.session_id;
        }
    } catch (e) { }
    return headers;
}

function getHospitalTodayIsoDate() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

// Global Master Catalogs (Shared Across Windows)
let procMasterLoaded = false;
let allProcedures = [];
let invMasterLoaded = false;
let allInvestigations = [];
let allDepartments = [];
let allDoctors = [];
let cachedProcedureAdvices = {};
let cachedInvestigationAdvices = {};
let currentRefundLookupTargetInstanceId = null;

// =========================================================================
// 2. MULTI-WINDOW STATE & WINDOW MANAGER CORE
// =========================================================================

const billingInstances = new Map(); // instanceId -> ctx
let windowInstanceCounter = 0;
let highestBillingZIndex = 1100;
let activeBillingWindow = null;
let cascadeOffset = 0;
const typeCounters = { new: 0, update: 0, refund: 0, advice: 0, investigation_new: 0, investigation_duplicate: 0, investigation_update: 0, investigation_refund: 0, investigation_advice: 0, final_bill: 0, billing_search: 0 };

/**
 * Calculates current usable workspace bounds and offsets accounting for top menu
 * and bottom status bar.
 */
function getBillingWorkspaceBounds() {
    const topMenu = document.querySelector('.top-menu');
    const statusBar = document.querySelector('.status-bar');
    const workspace = document.getElementById('billingMainWorkspace');

    const topMenuHeight = topMenu ? topMenu.offsetHeight : 34;
    const statusBarHeight = statusBar ? statusBar.offsetHeight : 26;

    const wsRect = workspace ? workspace.getBoundingClientRect() : null;

    const left = wsRect ? wsRect.left : 0;
    const top = wsRect ? wsRect.top : topMenuHeight;
    const width = wsRect ? wsRect.width : window.innerWidth;
    const height = wsRect ? wsRect.height : (window.innerHeight - top - statusBarHeight);

    return {
        left: Math.round(left),
        top: Math.round(top),
        width: Math.round(width),
        height: Math.round(height),
        statusBarHeight: Math.round(statusBarHeight)
    };
}

/**
 * Resolves window instance context `ctx` from target element, string id, event, or active window.
 */
function resolveContext(target = null) {
    if (target && target.instanceId && billingInstances.has(target.instanceId)) {
        return target;
    }
    if (typeof target === 'string' && billingInstances.has(target)) {
        return billingInstances.get(target);
    }
    let el = null;
    if (target && target instanceof Element) {
        el = target;
    } else if (window.event && window.event.target && window.event.target instanceof Element) {
        el = window.event.target;
    } else if (document.activeElement && document.activeElement instanceof Element) {
        el = document.activeElement;
    }

    if (el) {
        const winEl = el.closest('.billing-window');
        if (winEl && winEl.dataset.instanceId && billingInstances.has(winEl.dataset.instanceId)) {
            return billingInstances.get(winEl.dataset.instanceId);
        }
    }

    if (activeBillingWindow && billingInstances.has(activeBillingWindow)) {
        return billingInstances.get(activeBillingWindow);
    }

    if (billingInstances.size > 0) {
        const all = Array.from(billingInstances.values());
        return all[all.length - 1];
    }

    return null;
}

/**
 * Creates and mounts a new independent desktop-style movable & resizable window instance.
 */
async function createBillingWindow(type, options = {}) {
    const container = document.getElementById('billingWindowsContainer');
    if (!container) {
        console.error('billingWindowsContainer not found in DOM.');
        return null;
    }

    let templateId = '';
    let defaultTitle = '';
    let iconClass = 'fa-file-invoice';
    if (type === 'new') {
        templateId = 'tplProcedureNewReceipt';
        typeCounters.new++;
        defaultTitle = `Procedure Billing — New Receipt${typeCounters.new > 1 ? ' #' + typeCounters.new : ''}`;
        iconClass = 'fa-file-invoice-dollar';
    } else if (type === 'investigation_new') {
        templateId = 'tplInvestigationNewReceipt';
        typeCounters.investigation_new++;
        defaultTitle = `Investigation — New Receipt${typeCounters.investigation_new > 1 ? ' #' + typeCounters.investigation_new : ''}`;
        iconClass = 'fa-microscope';
    } else if (type === 'investigation_duplicate') {
        templateId = 'tplInvestigationDuplicateReceipt';
        typeCounters.investigation_duplicate++;
        defaultTitle = `Investigation — Duplicate Receipt${typeCounters.investigation_duplicate > 1 ? ' #' + typeCounters.investigation_duplicate : ''}`;
        iconClass = 'fa-copy';
    } else if (type === 'investigation_update') {
        templateId = 'tplInvestigationUpdateReceipt';
        typeCounters.investigation_update++;
        defaultTitle = `Investigation — Update Receipt${typeCounters.investigation_update > 1 ? ' #' + typeCounters.investigation_update : ''}`;
        iconClass = 'fa-pen-to-square';
    } else if (type === 'investigation_refund') {
        templateId = 'tplInvestigationRefundReceipt';
        typeCounters.investigation_refund++;
        defaultTitle = `Investigation — Refund Receipt${typeCounters.investigation_refund > 1 ? ' #' + typeCounters.investigation_refund : ''}`;
        iconClass = 'fa-receipt';
    } else if (type === 'update') {
        templateId = 'tplProcedureUpdateReceipt';
        typeCounters.update++;
        defaultTitle = `Procedure Billing — Update Receipt${typeCounters.update > 1 ? ' #' + typeCounters.update : ''}`;
        iconClass = 'fa-pen-to-square';
    } else if (type === 'refund') {
        templateId = 'tplProcedureRefundReceipt';
        typeCounters.refund++;
        defaultTitle = `Procedure-Refund Receipt${typeCounters.refund > 1 ? ' #' + typeCounters.refund : ''}`;
        iconClass = 'fa-hand-holding-dollar';
    } else if (type === 'advice') {
        templateId = 'tplProcedureAdvice';
        typeCounters.advice++;
        defaultTitle = `Procedure Advice — Orders from Doctor & Nursing${typeCounters.advice > 1 ? ' #' + typeCounters.advice : ''}`;
        iconClass = 'fa-clipboard-list';
    } else if (type === 'investigation_advice') {
        templateId = 'tplInvestigationAdvice';
        typeCounters.investigation_advice++;
        defaultTitle = `Investigation Advice — Orders from Doctor & Nursing${typeCounters.investigation_advice > 1 ? ' #' + typeCounters.investigation_advice : ''}`;
        iconClass = 'fa-vial-virus';
    } else if (type === 'final_bill') {
        templateId = 'tplFinalBill';
        typeCounters.final_bill++;
        defaultTitle = `Final Bill & Settlement${typeCounters.final_bill > 1 ? ' #' + typeCounters.final_bill : ''}`;
        iconClass = 'fa-file-signature';
    } else if (type === 'billing_search') {
        templateId = 'tplBillingSearch';
        typeCounters.billing_search++;
        defaultTitle = `Billing Search & Financial Reports${typeCounters.billing_search > 1 ? ' #' + typeCounters.billing_search : ''}`;
        iconClass = 'fa-binoculars';
    } else {
        console.error('Unknown billing window type:', type);
        return null;
    }

    const template = document.getElementById(templateId);
    if (!template) {
        console.error(`Template ${templateId} not found.`);
        return null;
    }

    const instanceId = `bwin_${++windowInstanceCounter}`;
    const winEl = document.createElement('div');
    winEl.className = 'billing-window';
    winEl.id = instanceId;
    winEl.dataset.instanceId = instanceId;
    winEl.dataset.windowType = type;

    // Clone template content and scope all IDs
    const clone = template.content.cloneNode(true);
    const elementsWithId = clone.querySelectorAll('[id]');
    elementsWithId.forEach(el => {
        const origId = el.id;
        el.setAttribute('data-field', origId);
        el.id = `${instanceId}_${origId}`;
    });

    const labelsWithFor = clone.querySelectorAll('label[for]');
    labelsWithFor.forEach(lbl => {
        const origFor = lbl.getAttribute('for');
        lbl.setAttribute('for', `${instanceId}_${origFor}`);
    });

    const radiosWithName = clone.querySelectorAll('input[type="radio"][name]');
    radiosWithName.forEach(r => {
        r.name = `${instanceId}_${r.name}`;
    });

    winEl.appendChild(clone);

    // Ensure no duplicate window title bar exists (strip any redundant proc-title-bar)
    const duplicateBars = winEl.querySelectorAll('.proc-title-bar');
    duplicateBars.forEach(el => el.remove());

    // Completely remove top-right window controls if any were rendered
    const controls = winEl.querySelector('.window-controls');
    if (controls) controls.remove();

    // Ensure decorative MGU Hospital badges are removed from header if present
    const hospitalBadges = winEl.querySelectorAll('.proc-banner-badge');
    hospitalBadges.forEach(el => el.remove());

    // Ensure title text is updated if a title element exists
    const titleTextEl = winEl.querySelector('.proc-win-title-text');
    if (titleTextEl) {
        titleTextEl.innerText = defaultTitle;
    }

    // Append 8-direction resizers (matches IPD implementation)
    const resizerDirections = [
        { dir: 'top', cls: 'billing-resizer-t' },
        { dir: 'right', cls: 'billing-resizer-r' },
        { dir: 'bottom', cls: 'billing-resizer-b' },
        { dir: 'left', cls: 'billing-resizer-l' },
        { dir: 'top-left', cls: 'billing-resizer-tl' },
        { dir: 'top-right', cls: 'billing-resizer-tr' },
        { dir: 'bottom-left', cls: 'billing-resizer-bl' },
        { dir: 'bottom-right', cls: 'billing-resizer-br' }
    ];
    resizerDirections.forEach(rd => {
        const rDiv = document.createElement('div');
        rDiv.className = `billing-resizer ${rd.cls}`;
        rDiv.setAttribute('data-direction', rd.dir);
        winEl.appendChild(rDiv);
    });

    // Compute initial position & geometry: Center precisely inside the usable application workspace
    const ws = getBillingWorkspaceBounds();
    const defaultWidth = options.width || (type === 'refund' || type === 'investigation_refund' ? 1120 : (type.startsWith('investigation_') ? 1200 : 1180));
    const defaultHeight = options.height || (type === 'refund' || type === 'investigation_refund' ? 600 : (type.startsWith('investigation_') ? 640 : 620));
    const initialWidth = Math.min(defaultWidth, Math.max(320, Math.floor(ws.width * 0.96)));
    const initialHeight = Math.min(defaultHeight, Math.max(260, Math.floor(ws.height * 0.95)));

    const centerLeft = Math.round(ws.left + (ws.width - initialWidth) / 2);
    const centerTop = Math.round(ws.top + (ws.height - initialHeight) / 2);

    const clampedLeft = Math.max(ws.left + 5, Math.min(centerLeft, ws.left + ws.width - initialWidth - 5));
    const clampedTop = Math.max(ws.top + 4, Math.min(centerTop, ws.top + ws.height - initialHeight - 4));

    winEl.style.width = initialWidth + 'px';
    winEl.style.height = initialHeight + 'px';
    winEl.style.left = clampedLeft + 'px';
    winEl.style.top = clampedTop + 'px';
    winEl.style.right = 'auto';
    winEl.style.bottom = 'auto';
    winEl.style.transform = 'none';

    // Instance Context
    const ctx = {
        instanceId: instanceId,
        type: type,
        title: defaultTitle,
        icon: iconClass,
        winEl: winEl,
        isMinimized: false,
        isMaximized: false,
        savedGeometry: null,
        isSubmitting: false,

        // Scoped Data State
        currentProcedureItems: [],
        currentInvestigationItems: [],
        currentPatientProfile: null,
        currentAdviceOrder: null,

        currentUpdLoadedReceipt: null,
        currentUpdProcedureItems: [],
        lastAttemptedUpdReceiptNo: null,
        updLookupSeq: 0,

        currentUpdLoadedInvReceipt: null,
        currentUpdInvItems: [],

        currentRefundLoadedReceipt: null,

        currentInvRefundLoadedReceipt: null,
        currentInvRefundItems: [],

        cachedProcedureAdvices: {},
        procTypeaheadMatches: [],
        procTypeaheadIndex: -1,
        invTypeaheadMatches: [],
        invTypeaheadIndex: -1,

        // Scoped DOM Query Helper
        get: function (fieldId) {
            if (!this.winEl) return null;
            return this.winEl.querySelector(`[data-field="${fieldId}"]`)
                || this.winEl.querySelector('#' + this.instanceId + '_' + fieldId)
                || this.winEl.querySelector('#' + fieldId)
                || document.getElementById(fieldId);
        }
    };

    billingInstances.set(instanceId, ctx);
    container.appendChild(winEl);

    // Hide background watermark
    const wm = document.getElementById('billingWatermark');
    if (wm) wm.style.display = 'none';

    // Wire up movable & resizable behavior
    setupMovableResizableBillingWindow(ctx);

    // Bring to front and update tabs
    bringBillingWindowToFront(instanceId);
    updateBillingTabs();

    // Ensure Master Catalogs are loaded
    await loadProcedureMasters();

    // Initialize content based on window type
    if (type === 'new') {
        setProcPatientSummaryVisibility(ctx, false);
        syncProcPatientTypeIndicator(ctx);
        populateInstanceMasters(ctx);
        updateBillDate(ctx);
        const sq = ctx.get('procSearchQuery');
        if (sq) sq.focus();
    } else if (type === 'investigation_new') {
        await loadInvestigationMasters();
        populateInvestigationMasters(ctx);
        const sq = ctx.get('invSearchQuery');
        if (sq) sq.focus();
    } else if (type === 'investigation_duplicate') {
        ctx.currentDuplicateReceipt = null;
        ctx.currentDuplicateItems = [];
        const sq = ctx.get('invDupSearchReceiptNo');
        if (sq) sq.focus();
    } else if (type === 'investigation_update') {
        await loadInvestigationMasters();
        populateInvestigationMasters(ctx);
        clearUpdateInvestigationForm(ctx, true);
        const sq = ctx.get('invUpdSearchReceiptNo');
        if (sq) sq.focus();
    } else if (type === 'update') {
        clearUpdateProcedureForm(ctx, true);
        populateInstanceMasters(ctx);
        const sq = ctx.get('procUpdSearchReceiptNo');
        if (sq) sq.focus();
    } else if (type === 'investigation_refund') {
        clearInvestigationRefundForm(ctx, true);
        const sq = ctx.get('invRefSearchReceiptNo');
        if (sq) sq.focus();
    } else if (type === 'refund') {
        const sq = ctx.get('procRefSearchReceiptNo');
        if (sq) sq.focus();
    } else if (type === 'advice') {
        const now = new Date();
        const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        const fromStr = sevenDaysAgo.toISOString().split('T')[0];
        const today = getHospitalTodayIsoDate();
        const fromEl = ctx.get('adviceFromDate');
        const toEl = ctx.get('adviceToDate');
        if (fromEl && !fromEl.value) fromEl.value = fromStr;
        if (toEl && !toEl.value) toEl.value = today;
        loadProcedureAdvices(ctx);
    } else if (type === 'investigation_advice') {
        const now = new Date();
        const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        const fromStr = sevenDaysAgo.toISOString().split('T')[0];
        const today = getHospitalTodayIsoDate();
        const fromEl = ctx.get('invAdviceFromDate');
        const toEl = ctx.get('invAdviceToDate');
        if (fromEl && !fromEl.value) fromEl.value = fromStr;
        if (toEl && !toEl.value) toEl.value = today;
        populateInvAdviceDepartments(ctx);
        loadInvestigationAdvices(ctx);
    } else if (type === 'final_bill') {
        if (typeof initFinalBillWindow === 'function') {
            await initFinalBillWindow(ctx, options);
        }
    } else if (type === 'billing_search') {
        if (typeof initBillingSearchWindow === 'function') {
            await initBillingSearchWindow(ctx, options);
        }
    }

    saveBillingState();
    return ctx;
}

/**
 * Wires dragging, 8-direction resizing, window controls, and viewport clamping to the window.
 */
function setupMovableResizableBillingWindow(ctx) {
    const win = ctx.winEl;
    if (!win) return;

    // 1. Bring active window to front on mousedown
    win.addEventListener('mousedown', () => {
        bringBillingWindowToFront(ctx.instanceId);
    });

    // 2. Title bar dragging logic
    const header = win.querySelector('.proc-banner') || win.querySelector('.proc-title-bar');
    if (header) {
        header.style.cursor = 'move';
        header.style.userSelect = 'none';

        // Double click title bar to toggle maximize / restore
        header.addEventListener('dblclick', (e) => {
            if (e.target.closest('button, input, select, textarea, a, .win-btn, .proc-btn')) return;
            toggleMaximizeBillingWindow(ctx.instanceId);
        });

        let isDragging = false;
        let dragStartX = 0;
        let dragStartY = 0;
        let winStartLeft = 0;
        let winStartTop = 0;

        header.addEventListener('mousedown', (e) => {
            if (e.target.closest('button, input, select, textarea, a, .win-btn, .proc-btn, .f-btn, .btn')) return;
            if (ctx.isMaximized) return; // do not drag when maximized

            isDragging = true;
            dragStartX = e.clientX;
            dragStartY = e.clientY;

            bringBillingWindowToFront(ctx.instanceId);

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

        const onMouseMoveDrag = (e) => {
            if (!isDragging) return;

            const dx = e.clientX - dragStartX;
            const dy = e.clientY - dragStartY;

            let newLeft = winStartLeft + dx;
            let newTop = winStartTop + dy;

            // Keep strictly bounded inside usable application workspace
            const ws = getBillingWorkspaceBounds();
            const minTop = ws.top;
            const maxLeft = Math.max(ws.left, ws.left + ws.width - win.offsetWidth);
            const maxTop = Math.max(minTop, ws.top + ws.height - win.offsetHeight);

            newLeft = Math.max(ws.left, Math.min(newLeft, maxLeft));
            newTop = Math.max(minTop, Math.min(newTop, maxTop));

            win.style.left = Math.round(newLeft) + 'px';
            win.style.top = Math.round(newTop) + 'px';
        };

        const onMouseUpDrag = () => {
            if (isDragging) {
                isDragging = false;
                saveBillingState();
            }
        };

        document.addEventListener('mousemove', onMouseMoveDrag);
        document.addEventListener('mouseup', onMouseUpDrag);
    }

    // 3. 8-direction resizing logic
    const resizers = win.querySelectorAll('.billing-resizer');
    resizers.forEach((resizer) => {
        resizer.addEventListener('mousedown', (e) => {
            if (ctx.isMaximized) return;
            e.preventDefault();
            e.stopPropagation();

            const direction = resizer.getAttribute('data-direction');
            const startMouseX = e.clientX;
            const startMouseY = e.clientY;

            bringBillingWindowToFront(ctx.instanceId);

            const rect = win.getBoundingClientRect();
            const startWidth = rect.width;
            const startHeight = rect.height;
            const startLeft = rect.left;
            const startTop = rect.top;

            const ws = getBillingWorkspaceBounds();
            const minWidth = Math.min(500, ws.width * 0.95);
            const minHeight = Math.min(260, ws.height * 0.85);
            const maxViewportWidth = ws.left + ws.width;
            const maxViewportHeight = ws.top + ws.height;

            win.style.left = startLeft + 'px';
            win.style.top = startTop + 'px';
            win.style.right = 'auto';
            win.style.bottom = 'auto';
            win.style.transform = 'none';
            win.style.transition = 'none';

            function onMouseMoveResize(e) {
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
                    const minDx = ws.left - startLeft;
                    const clampedDx = Math.max(minDx, Math.min(dx, maxDx));
                    newLeft = startLeft + clampedDx;
                    newWidth = startWidth - clampedDx;
                }
                if (direction.includes('top')) {
                    const maxDy = startHeight - minHeight;
                    const minDy = ws.top - startTop; // do not resize above top tab strip
                    const clampedDy = Math.max(minDy, Math.min(dy, maxDy));
                    newTop = startTop + clampedDy;
                    newHeight = startHeight - clampedDy;
                }

                win.style.width = Math.round(newWidth) + 'px';
                win.style.height = Math.round(newHeight) + 'px';
                win.style.left = Math.round(newLeft) + 'px';
                win.style.top = Math.round(newTop) + 'px';
            }

            function onMouseUpResize() {
                document.removeEventListener('mousemove', onMouseMoveResize);
                document.removeEventListener('mouseup', onMouseUpResize);
                saveBillingState();
            }

            document.addEventListener('mousemove', onMouseMoveResize);
            document.addEventListener('mouseup', onMouseUpResize);
        });
    });

    // 4. Window Header Button Controls
    const btnMin = win.querySelector('.win-btn-min');
    if (btnMin) {
        btnMin.onclick = (e) => {
            e.stopPropagation();
            minimizeBillingWindow(ctx.instanceId);
        };
    }

    const btnMax = win.querySelector('.win-btn-max');
    if (btnMax) {
        btnMax.onclick = (e) => {
            e.stopPropagation();
            toggleMaximizeBillingWindow(ctx.instanceId);
        };
    }

    const btnClose = win.querySelector('.win-btn-close');
    if (btnClose) {
        btnClose.onclick = (e) => {
            e.stopPropagation();
            closeBillingWindow(ctx.instanceId);
        };
    }
}

/**
 * Brings a billing window instance to the front, increments z-index, and updates active state.
 */
function bringBillingWindowToFront(instanceId) {
    const ctx = billingInstances.get(instanceId);
    if (!ctx || !ctx.winEl) return;

    highestBillingZIndex++;
    ctx.winEl.style.zIndex = highestBillingZIndex;
    activeBillingWindow = instanceId;

    updateBillingTabs();
    saveBillingState();
}

/**
 * Minimizes a window instance to the dock.
 */
function minimizeBillingWindow(instanceId) {
    const ctx = billingInstances.get(instanceId);
    if (!ctx || !ctx.winEl) return;

    ctx.isMinimized = true;
    ctx.winEl.style.display = 'none';

    if (activeBillingWindow === instanceId) {
        // Activate another visible window if available
        activeBillingWindow = null;
        for (const [otherId, otherCtx] of billingInstances.entries()) {
            if (otherId !== instanceId && !otherCtx.isMinimized) {
                bringBillingWindowToFront(otherId);
                break;
            }
        }
    }

    updateBillingTabs();
    saveBillingState();
}

/**
 * Restores a minimized window instance from the dock.
 */
function restoreBillingWindow(instanceId) {
    const ctx = billingInstances.get(instanceId);
    if (!ctx || !ctx.winEl) return;

    ctx.isMinimized = false;
    ctx.winEl.style.display = 'flex';
    bringBillingWindowToFront(instanceId);
    updateBillingTabs();
    saveBillingState();
}

/**
 * Toggles maximize / restore for a window instance.
 */
function toggleMaximizeBillingWindow(instanceId) {
    const ctx = billingInstances.get(instanceId);
    if (!ctx || !ctx.winEl) return;

    const win = ctx.winEl;
    const btnMax = win.querySelector('.win-btn-max');

    if (ctx.isMaximized) {
        // Restore to saved normal geometry
        ctx.isMaximized = false;
        win.classList.remove('is-maximized');

        const ws = getBillingWorkspaceBounds();
        if (ctx.savedGeometry) {
            win.style.left = ctx.savedGeometry.left + 'px';
            win.style.top = Math.max(ws.top, ctx.savedGeometry.top) + 'px';
            win.style.width = ctx.savedGeometry.width + 'px';
            win.style.height = ctx.savedGeometry.height + 'px';
        }

        if (btnMax) {
            btnMax.innerHTML = '□';
            btnMax.title = 'Maximize';
        }
    } else {
        // Save current geometry and expand to usable workspace below top tab strip
        const rect = win.getBoundingClientRect();
        ctx.savedGeometry = {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height
        };

        ctx.isMaximized = true;
        win.classList.add('is-maximized');

        const ws = getBillingWorkspaceBounds();
        win.style.left = ws.left + 'px';
        win.style.top = ws.top + 'px';
        win.style.width = ws.width + 'px';
        win.style.height = ws.height + 'px';

        if (btnMax) {
            btnMax.innerHTML = '❐';
            btnMax.title = 'Restore';
        }
    }

    bringBillingWindowToFront(instanceId);
    saveBillingState();
}

/**
 * Closes an independent billing window instance.
 */
function closeBillingWindow(instanceId) {
    const ctx = billingInstances.get(instanceId);
    if (!ctx) return;

    if (ctx.winEl) {
        ctx.winEl.remove();
    }
    billingInstances.delete(instanceId);

    if (activeBillingWindow === instanceId) {
        activeBillingWindow = null;
        for (const [otherId, otherCtx] of billingInstances.entries()) {
            if (!otherCtx.isMinimized) {
                bringBillingWindowToFront(otherId);
                break;
            }
        }
    }

    updateBillingTabs();

    // If zero windows remain, show watermark and reset status bar
    if (billingInstances.size === 0) {
        const wm = document.getElementById('billingWatermark');
        if (wm) wm.style.display = 'flex';

        const sb = document.getElementById('billingStatusBarTitle');
        if (sb) {
            sb.innerHTML = '<i class="fa-solid fa-file-invoice"></i> Billing Module — Procedure Receipt Counter';
        }
    }

    saveBillingState();
}

/**
 * Persists open billing windows and geometries to sessionStorage
 */
function saveBillingState() {
    try {
        const list = [];
        for (const [id, ctx] of billingInstances.entries()) {
            let rect = null;
            if (ctx.winEl) {
                rect = {
                    left: parseInt(ctx.winEl.style.left) || ctx.winEl.offsetLeft || 0,
                    top: parseInt(ctx.winEl.style.top) || ctx.winEl.offsetTop || 0,
                    width: parseInt(ctx.winEl.style.width) || ctx.winEl.offsetWidth || 0,
                    height: parseInt(ctx.winEl.style.height) || ctx.winEl.offsetHeight || 0
                };
            }
            list.push({
                instanceId: id,
                type: ctx.type,
                title: ctx.title,
                isMinimized: Boolean(ctx.isMinimized),
                isMaximized: Boolean(ctx.isMaximized),
                geometry: rect
            });
        }
        if (list.length === 0) {
            sessionStorage.removeItem('hims_billing_windows');
        } else {
            sessionStorage.setItem('hims_billing_windows', JSON.stringify({
                windows: list,
                activeId: activeBillingWindow || null,
                time: Date.now()
            }));
        }
    } catch (e) {
        console.warn('saveBillingState error:', e);
    }
}

/**
 * Restores open billing windows upon browser refresh
 */
async function restoreBillingState() {
    try {
        const raw = sessionStorage.getItem('hims_billing_windows');
        if (!raw) return;
        const data = JSON.parse(raw);
        if (!data || !Array.isArray(data.windows) || data.windows.length === 0) return;

        for (const item of data.windows) {
            const opts = item.geometry ? { width: item.geometry.width, height: item.geometry.height } : {};
            const ctx = await createBillingWindow(item.type, opts);
            if (ctx && ctx.winEl && item.geometry) {
                ctx.winEl.style.left = item.geometry.left + 'px';
                ctx.winEl.style.top = item.geometry.top + 'px';
                ctx.winEl.style.width = item.geometry.width + 'px';
                ctx.winEl.style.height = item.geometry.height + 'px';
                if (item.isMinimized) {
                    minimizeBillingWindow(ctx.instanceId);
                } else if (item.isMaximized) {
                    toggleMaximizeBillingWindow(ctx.instanceId);
                }
            }
        }
        if (data.activeId && billingInstances.size > 0) {
            const candidate = billingInstances.has(data.activeId) ? data.activeId : Array.from(billingInstances.keys()).pop();
            if (candidate) bringBillingWindowToFront(candidate);
        }
    } catch (e) {
        console.warn('restoreBillingState error:', e);
    }
}

function updateBillingTabs() {
    // Extra tab strip and empty-state bar removed per user request
}

// Backward compatibility alias
function updateBillingDock() {
    // Dock removed per user request
}

/**
 * Top tab click handler: brings the window to front and activates it.
 */
function onTabClick(instanceId) {
    const ctx = billingInstances.get(instanceId);
    if (!ctx) return;

    if (ctx.isMinimized) {
        restoreBillingWindow(instanceId);
    } else {
        bringBillingWindowToFront(instanceId);
    }
}

function onDockItemClick(instanceId) {
    onTabClick(instanceId);
}

// Global browser window resize listener to keep open windows within viewport
window.addEventListener('resize', () => {
    const ws = getBillingWorkspaceBounds();
    billingInstances.forEach(ctx => {
        if (!ctx.winEl || ctx.isMinimized) return;
        const win = ctx.winEl;

        if (ctx.isMaximized) {
            win.style.left = ws.left + 'px';
            win.style.top = ws.top + 'px';
            win.style.width = ws.width + 'px';
            win.style.height = ws.height + 'px';
            return;
        }

        const rect = win.getBoundingClientRect();
        let width = rect.width;
        let height = rect.height;

        if (width > ws.width * 0.96) {
            width = Math.max(Math.min(500, ws.width), ws.width * 0.96);
            win.style.width = Math.round(width) + 'px';
        }
        if (height > ws.height * 0.96) {
            height = Math.max(Math.min(260, ws.height), ws.height * 0.96);
            win.style.height = Math.round(height) + 'px';
        }

        const minTop = ws.top;
        const maxLeft = Math.max(ws.left, ws.left + ws.width - width);
        const maxTop = Math.max(minTop, ws.top + ws.height - height);

        let left = Math.max(ws.left, Math.min(rect.left, maxLeft));
        let top = Math.max(minTop, Math.min(rect.top, maxTop));

        win.style.left = Math.round(left) + 'px';
        win.style.top = Math.round(top) + 'px';
    });
});

// =========================================================================
// 3. MENU ENTRY POINTS (EVERY CLICK SPAWNS A CONCURRENT WINDOW INSTANCE)
// =========================================================================

function selectProcedureSubmodule(submodule, e) {
    if (e) {
        e.stopPropagation();
        e.preventDefault();
    }
    closeProcedureDropdown();

    if (submodule === 'new') {
        openProcedureNewReceipt();
    } else if (submodule === 'update') {
        openProcedureUpdateReceipt();
    } else if (submodule === 'refund') {
        openProcedureRefundReceipt();
    } else if (submodule === 'advice') {
        openProcedureAdvice();
    }
}

function selectInvestigationSubmodule(submodule, e) {
    if (e) {
        e.stopPropagation();
        e.preventDefault();
    }
    closeInvestigationDropdown();

    if (submodule === 'new') {
        openInvestigationNewReceipt();
    } else if (submodule === 'duplicate') {
        openInvestigationDuplicateReceipt();
    } else if (submodule === 'update') {
        openInvestigationUpdateReceipt();
    } else if (submodule === 'refund') {
        openInvestigationRefundReceipt();
    } else if (submodule === 'advice') {
        openInvestigationAdvice();
    }
}

function selectInvestigationModule() {
    toggleInvestigationDropdown();
}

async function openInvestigationNewReceipt() {
    return await createBillingWindow('investigation_new');
}

async function openInvestigationAdvice() {
    return await createBillingWindow('investigation_advice');
}

function closeInvestigationAdvice(target = null) {
    const ctx = resolveContext(target);
    if (ctx) {
        closeBillingWindow(ctx.instanceId);
    }
}

async function openInvestigationDuplicateReceipt() {
    return await createBillingWindow('investigation_duplicate');
}

async function openInvestigationUpdateReceipt() {
    return await createBillingWindow('investigation_update');
}

function closeInvestigationUpdateReceipt(target) {
    const ctx = resolveContext(target);
    if (ctx) {
        closeBillingWindow(ctx.instanceId);
    }
}

async function openInvestigationRefundReceipt() {
    return await createBillingWindow('investigation_refund');
}

function closeInvestigationRefundReceipt(target) {
    const ctx = resolveContext(target);
    if (ctx) {
        closeBillingWindow(ctx.instanceId);
    }
}

// Window Opening Wrappers
async function openProcedureNewReceipt() {
    return await createBillingWindow('new');
}

async function openProcedureUpdateReceipt() {
    return await createBillingWindow('update');
}

async function openProcedureRefundReceipt() {
    return await createBillingWindow('refund');
}

async function openProcedureAdvice() {
    return await createBillingWindow('advice');
}

// Window Close Wrappers
function closeProcedureReceipt(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (ctx) closeBillingWindow(ctx.instanceId);
}

function closeProcedureUpdateReceipt(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (ctx) closeBillingWindow(ctx.instanceId);
}

function closeProcedureRefundReceipt(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (ctx) closeBillingWindow(ctx.instanceId);
}

function closeProcedureAdvice(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (ctx) closeBillingWindow(ctx.instanceId);
}

function closeInvestigationReceipt(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (ctx) closeBillingWindow(ctx.instanceId);
}

function closeInvestigationNewReceipt(ctxArg = null) {
    closeInvestigationReceipt(ctxArg);
}

// =========================================================================
// 4. MASTER CATALOGS & INSTANCE DROPDOWNS
// =========================================================================

async function loadProcedureMasters() {
    if (procMasterLoaded) return;
    try {
        const authHeaders = getBillingAuthHeaders();
        const [procRes, deptRes, docRes] = await Promise.all([
            fetch('/api/billing/procedure-master', { credentials: 'include', headers: authHeaders }).then(r => r.json()),
            fetch('/api/billing/departments', { credentials: 'include', headers: authHeaders }).then(r => r.json()),
            fetch('/api/billing/doctors', { credentials: 'include', headers: authHeaders }).then(r => r.json())
        ]);

        if (procRes.success) allProcedures = procRes.procedures || [];
        if (deptRes.success) allDepartments = deptRes.departments || [];
        if (docRes.success) allDoctors = docRes.doctors || [];

        procMasterLoaded = true;
    } catch (e) {
        console.error("Failed to load procedure billing masters:", e);
        showToast('Error loading procedure catalog data.', 'error');
    }
}

function populateInstanceMasters(ctx) {
    if (!ctx) return;
    if (ctx.type === 'new') {
        populateProcedureDropdown(ctx);
        populateDepartmentDropdown(ctx);
        populateDoctorDropdown(ctx);
    } else if (ctx.type === 'update') {
        populateUpdProcedureDropdown(ctx);
        populateUpdDepartmentDropdown(ctx);
        populateUpdDoctorDropdown(ctx);
    }
}

function populateProcedureDropdown(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const sel = ctx.get('procSelectProcedure');
    if (!sel) return;
    sel.innerHTML = '<option value="">-- Select Procedure --</option>';
    allProcedures.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.innerText = `${p.procedure_name} (₹${parseFloat(p.rate).toFixed(2)})`;
        opt.dataset.rate = p.rate;
        opt.dataset.name = p.procedure_name;
        opt.dataset.code = p.procedure_code || '';
        sel.appendChild(opt);
    });
}

function populateDepartmentDropdown(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const sel = ctx.get('procDepartment');
    if (!sel) return;
    sel.innerHTML = '<option value="">--</option>';
    allDepartments.forEach(d => {
        const opt = document.createElement('option');
        opt.value = d.id;
        opt.innerText = d.name;
        sel.appendChild(opt);
    });
}

function populateDoctorDropdown(ctxArg = null, filterDeptId = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const sel = ctx.get('procConsultant');
    if (!sel) return;
    sel.innerHTML = '<option value="">--</option>';
    allDoctors.forEach(doc => {
        if (!filterDeptId || String(doc.department_id) === String(filterDeptId)) {
            const opt = document.createElement('option');
            opt.value = doc.id;
            opt.innerText = doc.name;
            opt.dataset.deptId = doc.department_id || '';
            sel.appendChild(opt);
        }
    });
}

function populateUpdProcedureDropdown(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const sel = ctx.get('procUpdSelectProcedure');
    if (!sel) return;
    sel.innerHTML = '<option value="">-- Select Procedure --</option>';
    allProcedures.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.innerText = `${p.procedure_name} (₹${parseFloat(p.rate).toFixed(2)})`;
        opt.dataset.rate = p.rate;
        opt.dataset.name = p.procedure_name;
        opt.dataset.code = p.procedure_code || '';
        sel.appendChild(opt);
    });
}

function populateUpdDepartmentDropdown(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const sel = ctx.get('procUpdDepartment');
    if (!sel) return;
    sel.innerHTML = '<option value="">-- Select Department --</option>';
    allDepartments.forEach(d => {
        const opt = document.createElement('option');
        opt.value = d.id;
        opt.innerText = d.name;
        sel.appendChild(opt);
    });
}

function populateUpdDoctorDropdown(ctxArg = null, filterDeptId = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const sel = ctx.get('procUpdConsultant');
    if (!sel) return;
    sel.innerHTML = '<option value="">-- Select Consultant --</option>';
    allDoctors.forEach(doc => {
        if (!filterDeptId || String(doc.department_id) === String(filterDeptId)) {
            const opt = document.createElement('option');
            opt.value = doc.id;
            opt.innerText = doc.name;
            opt.dataset.deptId = doc.department_id || '';
            sel.appendChild(opt);
        }
    });
}

function onDepartmentSelectChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const deptId = ctx.get('procDepartment')?.value;
    populateDoctorDropdown(ctx, deptId);
}

function onUpdDepartmentSelectChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const deptId = ctx.get('procUpdDepartment')?.value;
    populateUpdDoctorDropdown(ctx, deptId);
}

function updateBillDate(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const el = ctx.get('procBillDate');
    if (!el) return;
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    let hours = now.getHours();
    const mins = String(now.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    el.value = `${dd}-${mm}-${yyyy}  ${hours}:${mins} ${ampm}`;
}

// =========================================================================
// 5. PROCEDURE BILLING — NEW RECEIPT INSTANCE LOGIC
// =========================================================================

function syncProcPatientTypeIndicator(ctxArg = null, overrideValue = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const box = ctx.get('procSearchBox2');
    if (!box) return;

    const pfVal = overrideValue !== null && overrideValue !== undefined
        ? String(overrideValue).trim()
        : (ctx.get('procPatientFrom')?.value || 'Select').trim();

    if (!pfVal || pfVal === 'Select') {
        box.value = '';
        box.style.background = '#f8fafc';
        box.style.color = '#64748b';
        box.style.borderColor = '#cbd5e1';
        return;
    }

    box.value = pfVal;
    const upper = pfVal.toUpperCase();
    if (upper === 'OPD') {
        box.style.background = '#e0f2fe';
        box.style.color = '#0369a1';
        box.style.borderColor = '#7dd3fc';
    } else if (upper === 'IPD') {
        box.style.background = '#fef3c7';
        box.style.color = '#b45309';
        box.style.borderColor = '#fcd34d';
    } else if (upper === 'EMERGENCY') {
        box.style.background = '#fee2e2';
        box.style.color = '#b91c1c';
        box.style.borderColor = '#fca5a5';
    } else {
        box.style.background = '#f1f5f9';
        box.style.color = '#334155';
        box.style.borderColor = '#94a3b8';
    }
}

function onProcPatientFromChange(ctxArg = null) {
    syncProcPatientTypeIndicator(ctxArg);
}

function setProcPatientSummaryVisibility(ctxArg = null, visible = false) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const wrap = ctx.get('procPatientSummaryWrap');
    if (wrap) {
        wrap.style.display = visible ? 'block' : 'none';
    }
}

function resetProcPatientSummaryStrip(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    ['piDate', 'piCrNo', 'piName', 'piAge', 'piSex', 'piCo', 'piAddress', 'piDept', 'piConsultant'].forEach(id => {
        const el = ctx.get(id);
        if (el) el.innerText = '-';
    });
    if (ctx.get('piType')) ctx.get('piType').innerText = 'General';
    if (ctx.get('piSource')) ctx.get('piSource').innerText = 'OPD';
    if (ctx.get('piUnit')) ctx.get('piUnit').innerText = 'Unit-1';
    setProcPatientSummaryVisibility(ctx, false);
}

// Search Patient by UHID / CR No / Phone / Name
async function searchProcedurePatient(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    const qEl = ctx.get('procSearchQuery');
    const q = (qEl ? qEl.value : '').trim();
    if (!q) {
        ctx.currentPatientProfile = null;
        resetProcPatientSummaryStrip(ctx);
        showToast('Please enter UHID or C.R. No. to search.', 'warning');
        return;
    }

    const patientFrom = ctx.get('procPatientFrom')?.value || 'Select';

    try {
        const url = `/api/billing/procedure-patient-profile?query=${encodeURIComponent(q)}&patient_from=${encodeURIComponent(patientFrom)}`;
        const res = await fetch(url, {
            credentials: 'include',
            headers: getBillingAuthHeaders()
        }).then(r => r.json());

        if (!res.success || !res.patient) {
            ctx.currentPatientProfile = null;
            resetProcPatientSummaryStrip(ctx);
            showToast(res.message || 'No patient record found.', 'warning');
            return;
        }

        const p = res.patient;
        ctx.currentPatientProfile = p;

        // Sync Patient From dropdown and indicator box with fetched patient source
        const pfSel = ctx.get('procPatientFrom');
        const rawSrc = String(p.encounter_type || (p.ipd_number ? 'IPD' : (p.opd_number ? 'OPD' : (p.source || '')))).trim();
        let resolvedSource = patientFrom !== 'Select' ? patientFrom : 'OPD';
        if (pfSel) {
            const matchedPf = Array.from(pfSel.options).find(
                o => o.value !== 'Select' && o.value.toLowerCase() === rawSrc.toLowerCase()
            );
            if (matchedPf) {
                pfSel.value = matchedPf.value;
                resolvedSource = matchedPf.value;
            } else if (pfSel.value === 'Select') {
                pfSel.value = 'OPD';
                resolvedSource = 'OPD';
            }
        }
        syncProcPatientTypeIndicator(ctx, resolvedSource);

        // Fill Cyan Patient Table Row and reveal summary strip
        const visitDateStr = formatGlobalDate(p.created_at || new Date().toISOString());
        if (ctx.get('piDate')) ctx.get('piDate').innerText = visitDateStr || '-';
        if (ctx.get('piCrNo')) ctx.get('piCrNo').innerText = p.uhid || p.opd_number || '-';
        if (ctx.get('piName')) ctx.get('piName').innerText = p.patient_name || '-';
        if (ctx.get('piType')) ctx.get('piType').innerText = p.patient_type || 'General';
        if (ctx.get('piSource')) ctx.get('piSource').innerText = p.source || resolvedSource;
        if (ctx.get('piAge')) ctx.get('piAge').innerText = p.age || '-';
        if (ctx.get('piSex')) ctx.get('piSex').innerText = p.gender || p.sex || '-';
        if (ctx.get('piCo')) ctx.get('piCo').innerText = p.guardian_name || '-';
        if (ctx.get('piAddress')) ctx.get('piAddress').innerText = p.address || '-';
        if (ctx.get('piDept')) ctx.get('piDept').innerText = p.department_name || '-';
        if (ctx.get('piUnit')) ctx.get('piUnit').innerText = 'Unit-1';
        if (ctx.get('piConsultant')) ctx.get('piConsultant').innerText = p.doctor_name || '-';
        setProcPatientSummaryVisibility(ctx, true);

        // Fill Left Panel - Display-Only Patient Details
        if (ctx.get('procPtName')) ctx.get('procPtName').value = p.patient_name || '';
        if (ctx.get('procGuardian')) ctx.get('procGuardian').value = p.guardian_name || '';
        if (ctx.get('procAge')) ctx.get('procAge').value = p.age ?? '';
        if (ctx.get('procSex')) {
            const g = String(p.gender || p.sex || '').trim().toLowerCase();
            if (g.startsWith('f')) ctx.get('procSex').value = 'Female';
            else if (g.startsWith('o')) ctx.get('procSex').value = 'Other';
            else if (g) ctx.get('procSex').value = 'Male';
            else ctx.get('procSex').value = '';
        }
        if (ctx.get('procVisitDate')) ctx.get('procVisitDate').value = visitDateStr;
        if (ctx.get('procMobileNo')) ctx.get('procMobileNo').value = p.phone || p.contact || '';

        // Select Department, Unit & Consultant (with name fallbacks)
        const deptSel = ctx.get('procDepartment');
        if (deptSel) {
            if (p.department_id) {
                deptSel.value = String(p.department_id);
            } else if (p.department_name) {
                const matchedDept = allDepartments.find(d => String(d.name || '').trim().toLowerCase() === String(p.department_name).trim().toLowerCase());
                deptSel.value = matchedDept ? String(matchedDept.id) : '';
            } else {
                deptSel.value = '';
            }
            populateDoctorDropdown(ctx, deptSel.value || null);
        }

        if (ctx.get('procUnit')) {
            setSelectValueWithFallback(ctx.get('procUnit'), p.unit_name || 'Unit-1');
        }

        const docSel = ctx.get('procConsultant');
        if (docSel) {
            let docMatched = false;
            if (p.doctor_id) {
                docSel.value = String(p.doctor_id);
                docMatched = (docSel.value === String(p.doctor_id));
                if (!docMatched) {
                    populateDoctorDropdown(ctx, null);
                    docSel.value = String(p.doctor_id);
                    docMatched = (docSel.value === String(p.doctor_id));
                }
            }
            if (!docMatched && p.doctor_name) {
                const targetName = String(p.doctor_name).trim().toLowerCase();
                const matchedDoc = allDoctors.find(d => String(d.name || '').trim().toLowerCase() === targetName);
                if (matchedDoc) {
                    if (!Array.from(docSel.options).some(o => o.value === String(matchedDoc.id))) {
                        populateDoctorDropdown(ctx, null);
                    }
                    docSel.value = String(matchedDoc.id);
                    docMatched = (docSel.value === String(matchedDoc.id));
                }
                if (!docMatched) {
                    const existingCustom = Array.from(docSel.options).find(o => o.dataset.customDoc === '1');
                    if (existingCustom) existingCustom.remove();
                    const opt = document.createElement('option');
                    opt.value = '';
                    opt.text = p.doctor_name;
                    opt.dataset.customDoc = '1';
                    docSel.appendChild(opt);
                    docSel.selectedIndex = docSel.options.length - 1;
                    docMatched = true;
                }
            }
            if (!docMatched) docSel.value = '';
        }

        showToast(`Loaded details for ${p.patient_name} (${p.uhid || 'Walk-in'})`, 'success');
    } catch (e) {
        console.error("Error searching patient:", e);
        ctx.currentPatientProfile = null;
        resetProcPatientSummaryStrip(ctx);
        showToast('Error searching patient profile.', 'error');
    }
}

function getProcCatalogOptions(ctx) {
    if (Array.isArray(allProcedures) && allProcedures.length > 0) {
        return allProcedures.map(p => ({
            id: String(p.id),
            name: p.procedure_name || '',
            code: p.procedure_code || '',
            rate: parseFloat(p.rate || 0)
        }));
    }
    const sel = ctx.get('procSelectProcedure');
    if (!sel) return [];
    return Array.from(sel.options || [])
        .filter(o => Boolean(o.value))
        .map(o => ({
            id: String(o.value),
            name: o.dataset?.name || o.innerText || '',
            code: o.dataset?.code || '',
            rate: parseFloat(o.dataset?.rate || 0)
        }));
}

function rankCatalogMatches(catalog, rawQuery, fields = ['name', 'code']) {
    const q = String(rawQuery || '').trim().toLowerCase();
    if (!q) return catalog;
    const starts = [];
    const contains = [];
    for (const item of catalog) {
        const nameVal = String(item.name || '').toLowerCase();
        const codeVal = String(item.code || '').toLowerCase();
        if (nameVal.startsWith(q) || codeVal.startsWith(q)) {
            starts.push(item);
        } else if (fields.some(f => String(item[f] || '').toLowerCase().includes(q))) {
            contains.push(item);
        }
    }
    return starts.concat(contains);
}

function filterProcTypeaheadItems(ctx, rawQuery) {
    return rankCatalogMatches(getProcCatalogOptions(ctx), rawQuery, ['name', 'code']);
}

function renderProcSuggestions(ctx, matches, activeIdx = 0) {
    const box = ctx.get('procProcedureSuggestions');
    if (!box) return;

    ctx.procTypeaheadMatches = matches;
    if (!matches || matches.length === 0) {
        ctx.procTypeaheadIndex = -1;
        box.innerHTML = '<div style="padding:7px 9px; font-size:11px; color:#64748b; font-style:italic;">No matching procedures found</div>';
        box.style.display = 'block';
        return;
    }

    const boundedIdx = Math.max(0, Math.min(activeIdx, matches.length - 1));
    ctx.procTypeaheadIndex = boundedIdx;

    box.innerHTML = matches.map((m, idx) => {
        const isActive = idx === boundedIdx;
        const bg = isActive ? '#dbeafe' : '#ffffff';
        const borderLeft = isActive ? '3px solid #2563eb' : '3px solid transparent';
        return `
            <div data-proc-idx="${idx}"
                onmousedown="event.preventDefault(); selectProcTypeaheadItem(${idx}, '${ctx.instanceId}')"
                onmouseenter="highlightProcTypeaheadIndex(${idx}, '${ctx.instanceId}')"
                style="padding:5px 8px; cursor:pointer; display:flex; justify-content:space-between; align-items:center; gap:8px; border-bottom:1px solid #f1f5f9; border-left:${borderLeft}; background:${bg}; font-size:11.5px;">
                <span style="font-weight:600; color:#0f172a; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(m.name)}${m.code ? ` <small style="color:#64748b;">(${escapeHtml(m.code)})</small>` : ''}</span>
                <span style="font-weight:700; color:#15803d; white-space:nowrap; font-size:11px;">₹${m.rate.toFixed(2)}</span>
            </div>
        `;
    }).join('');
    box.style.display = 'block';

    const activeEl = box.querySelector(`[data-proc-idx="${boundedIdx}"]`);
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
        activeEl.scrollIntoView({ block: 'nearest' });
    }
}

function hideProcSuggestions(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const box = ctx.get('procProcedureSuggestions');
    if (box) {
        box.style.display = 'none';
        box.innerHTML = '';
    }
    ctx.procTypeaheadMatches = [];
    ctx.procTypeaheadIndex = -1;
}

function highlightProcTypeaheadIndex(idx, ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx || !Array.isArray(ctx.procTypeaheadMatches) || ctx.procTypeaheadMatches.length === 0) return;
    renderProcSuggestions(ctx, ctx.procTypeaheadMatches, idx);
}

function toggleProcSuggestions(target = null) {
    const ctx = resolveContext(target);
    if (!ctx) return;
    const box = ctx.get('procProcedureSuggestions');
    const searchEl = ctx.get('procProcedureSearchInput');
    if (box && box.style.display === 'block') {
        hideProcSuggestions(ctx);
        return;
    }
    const q = (searchEl?.value || '').trim();
    const sel = ctx.get('procSelectProcedure');
    const selectedName = sel?.options?.[sel.selectedIndex]?.dataset?.name || '';
    const effectiveQuery = (sel?.value && q === selectedName) ? '' : q;
    const matches = filterProcTypeaheadItems(ctx, effectiveQuery);
    renderProcSuggestions(ctx, matches, 0);
    if (searchEl) searchEl.focus();
}

function selectProcTypeaheadItem(idx, ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx || !Array.isArray(ctx.procTypeaheadMatches)) return;
    const item = ctx.procTypeaheadMatches[idx];
    if (!item) return;

    const sel = ctx.get('procSelectProcedure');
    if (sel) sel.value = String(item.id);

    const searchEl = ctx.get('procProcedureSearchInput');
    if (searchEl) searchEl.value = item.name;

    if (ctx.get('procItemRate')) ctx.get('procItemRate').value = item.rate.toFixed(2);
    if (ctx.get('procItemQty')) ctx.get('procItemQty').value = 1;
    if (ctx.get('procItemDisPct')) ctx.get('procItemDisPct').value = '0.0';
    recalcItemLine(ctx);

    hideProcSuggestions(ctx);

    const discEl = ctx.get('procItemDisPct');
    if (discEl) {
        discEl.focus();
        if (typeof discEl.select === 'function') discEl.select();
    }
}

function onProcTypeaheadInput(target = null) {
    const ctx = resolveContext(target);
    if (!ctx) return;
    const searchEl = ctx.get('procProcedureSearchInput');
    const q = (searchEl?.value || '').trim();

    const sel = ctx.get('procSelectProcedure');
    if (sel && sel.value) {
        const selectedName = sel.options?.[sel.selectedIndex]?.dataset?.name || '';
        if (q !== selectedName) sel.value = '';
    }

    if (!q) {
        hideProcSuggestions(ctx);
        return;
    }

    const matches = filterProcTypeaheadItems(ctx, q);
    renderProcSuggestions(ctx, matches, 0);
}

function onProcTypeaheadKeyDown(event, target = null) {
    if (!event) return;
    const ctx = resolveContext(target || event.target);
    if (!ctx) return;

    const box = ctx.get('procProcedureSuggestions');
    const isOpen = Boolean(box && box.style.display === 'block');
    const matches = Array.isArray(ctx.procTypeaheadMatches) ? ctx.procTypeaheadMatches : [];

    if (event.key === 'Tab' && !event.shiftKey) {
        event.preventDefault();
        event.stopPropagation();
        if (isOpen) hideProcSuggestions(ctx);
        const saveBtn = ctx.get('procSaveReceiptBtn') || ctx.winEl.querySelector('.proc-btn-save');
        if (saveBtn) saveBtn.focus();
        return;
    }

    if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (!isOpen) {
            const q = (ctx.get('procProcedureSearchInput')?.value || '').trim();
            renderProcSuggestions(ctx, filterProcTypeaheadItems(ctx, q), 0);
        } else if (matches.length > 0) {
            renderProcSuggestions(ctx, matches, (ctx.procTypeaheadIndex + 1) % matches.length);
        }
        return;
    }

    if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (!isOpen) {
            const q = (ctx.get('procProcedureSearchInput')?.value || '').trim();
            const list = filterProcTypeaheadItems(ctx, q);
            renderProcSuggestions(ctx, list, Math.max(0, list.length - 1));
        } else if (matches.length > 0) {
            const prevIdx = ctx.procTypeaheadIndex <= 0 ? matches.length - 1 : ctx.procTypeaheadIndex - 1;
            renderProcSuggestions(ctx, matches, prevIdx);
        }
        return;
    }

    if (event.key === 'Escape') {
        if (isOpen) {
            event.preventDefault();
            hideProcSuggestions(ctx);
        }
        return;
    }

    if (event.key === 'Enter') {
        event.preventDefault();
        if (isOpen && matches.length > 0) {
            const pickIdx = ctx.procTypeaheadIndex >= 0 ? ctx.procTypeaheadIndex : 0;
            selectProcTypeaheadItem(pickIdx, ctx);
            return;
        }
        const q = (ctx.get('procProcedureSearchInput')?.value || '').trim();
        if (q) {
            const list = filterProcTypeaheadItems(ctx, q);
            if (list.length > 0) {
                ctx.procTypeaheadMatches = list;
                selectProcTypeaheadItem(0, ctx);
                return;
            }
        }
        if (ctx.get('procSelectProcedure')?.value) {
            const discEl = ctx.get('procItemDisPct');
            if (discEl) {
                discEl.focus();
                if (typeof discEl.select === 'function') discEl.select();
            }
        }
    }
}

function onProcTypeaheadBlur(target = null) {
    const ctx = resolveContext(target);
    if (!ctx) return;
    setTimeout(() => hideProcSuggestions(ctx), 150);
}

function onProcDiscountKeyDown(event, target = null) {
    if (!event || event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    const ctx = resolveContext(target || event.target);
    if (!ctx) return;

    clampInvDiscountPercentField(ctx.get('procItemDisPct'), { normalizeEmpty: true, defaultStr: '0.0' });
    recalcItemLine(ctx);
    const sel = ctx.get('procSelectProcedure');
    if (sel && sel.value) {
        addProcedureItemToList(ctx);
    } else {
        const searchEl = ctx.get('procProcedureSearchInput');
        if (searchEl) searchEl.focus();
    }
}

function normalizeProcDiscountPercentInput(target = null) {
    const ctx = resolveContext(target);
    if (!ctx) return;
    clampInvDiscountPercentField(ctx.get('procItemDisPct'), { normalizeEmpty: true, defaultStr: '0.0' });
    recalcItemLine(ctx);
}

function onProcSaveButtonKeyDown(event, target = null) {
    if (!event || (event.key !== 'Enter' && event.key !== 'NumpadEnter')) return;
    event.preventDefault();
    event.stopPropagation();
    const ctx = resolveContext(target || event.target);
    if (!ctx) return;
    return saveProcedureReceipt(ctx);
}

function onProcPayKeyDown(event, target = null) {
    if (!event || event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    const ctx = resolveContext(target || event.target);
    if (!ctx) return;
    return saveProcedureReceipt(ctx);
}

// Procedure Item Selection change
function onProcedureSelectChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const sel = ctx.get('procSelectProcedure');
    if (!sel) return;
    const selectedOpt = sel.options[sel.selectedIndex];
    if (selectedOpt && selectedOpt.dataset.rate) {
        if (ctx.get('procProcedureSearchInput')) ctx.get('procProcedureSearchInput').value = selectedOpt.dataset.name || '';
        if (ctx.get('procItemRate')) ctx.get('procItemRate').value = parseFloat(selectedOpt.dataset.rate).toFixed(2);
        if (ctx.get('procItemQty')) ctx.get('procItemQty').value = 1;
        if (ctx.get('procItemDisPct')) ctx.get('procItemDisPct').value = '0.0';
        recalcItemLine(ctx);
        hideProcSuggestions(ctx);
    } else {
        if (ctx.get('procProcedureSearchInput')) ctx.get('procProcedureSearchInput').value = '';
        if (ctx.get('procItemRate')) ctx.get('procItemRate').value = '0.0';
        if (ctx.get('procItemQty')) ctx.get('procItemQty').value = 1;
        if (ctx.get('procItemDisPct')) ctx.get('procItemDisPct').value = '0.0';
        if (ctx.get('procItemPayable')) ctx.get('procItemPayable').value = '0.0';
    }
}

// Recalculate single item line payable
function recalcItemLine(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const rate = Math.max(0, parseFloat(ctx.get('procItemRate')?.value) || 0);
    const qty = Math.max(1, parseInt(ctx.get('procItemQty')?.value, 10) || 1);
    const discEl = ctx.get('procItemDisPct');
    const disPct = discEl
        ? clampInvDiscountPercentField(discEl, { normalizeEmpty: false })
        : 0;

    const gross = rate * qty;
    const disRs = gross * (disPct / 100);
    const payable = Math.max(0, gross - disRs);

    if (ctx.get('procItemPayable')) ctx.get('procItemPayable').value = payable.toFixed(2);
}

// Add Procedure Item to Table List
function addProcedureItemToList(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    const sel = ctx.get('procSelectProcedure');
    if (!sel) return;
    const procId = sel.value;
    if (!procId) {
        showToast('Please select a procedure first.', 'warning');
        const searchEl = ctx.get('procProcedureSearchInput');
        if (searchEl) searchEl.focus();
        return;
    }

    const selectedOpt = sel.options[sel.selectedIndex];
    const procName = selectedOpt.dataset.name || selectedOpt.innerText;
    const procCode = selectedOpt.dataset.code || '';

    const rate = Math.max(0, parseFloat(ctx.get('procItemRate')?.value) || 0);
    const qty = Math.max(1, parseInt(ctx.get('procItemQty')?.value, 10) || 1);
    const discEl = ctx.get('procItemDisPct');
    const disPct = discEl
        ? clampInvDiscountPercentField(discEl, { normalizeEmpty: true, defaultStr: '0.0' })
        : 0;

    const gross = rate * qty;
    const disRs = gross * (disPct / 100);
    const net = Math.max(0, gross - disRs);

    // Push item to this instance's procedure items list
    ctx.currentProcedureItems.push({
        procedure_id: procId,
        procedure_code: procCode,
        procedure_name: procName,
        rate: rate,
        quantity: qty,
        amount: gross,
        discount_percent: disPct,
        discount_amount: disRs,
        net_amount: net
    });

    renderProcedureItemsTable(ctx);
    recalcReceiptTotals(ctx);

    // Reset item input and return cursor to Procedure/Test input box
    sel.value = '';
    if (ctx.get('procProcedureSearchInput')) ctx.get('procProcedureSearchInput').value = '';
    hideProcSuggestions(ctx);
    if (ctx.get('procItemQty')) ctx.get('procItemQty').value = 1;
    if (ctx.get('procItemRate')) ctx.get('procItemRate').value = '0.0';
    if (ctx.get('procItemDisPct')) ctx.get('procItemDisPct').value = '0.0';
    if (ctx.get('procItemPayable')) ctx.get('procItemPayable').value = '0.0';
    const searchEl = ctx.get('procProcedureSearchInput');
    if (searchEl) searchEl.focus();
    else sel.focus();
}

// Remove Procedure Item
function removeProcedureItem(index, ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    ctx.currentProcedureItems.splice(index, 1);
    renderProcedureItemsTable(ctx);
    recalcReceiptTotals(ctx);
}

// Render Items in the Table Grid
function renderProcedureItemsTable(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const tbody = ctx.get('procItemsTableBody');
    if (!tbody) return;

    if (!ctx.currentProcedureItems || ctx.currentProcedureItems.length === 0) {
        tbody.innerHTML = '';
        return;
    }

    tbody.innerHTML = ctx.currentProcedureItems.map((it, idx) => `
        <tr>
            <td style="font-weight:500;">${sanitizeHtml(it.procedure_name)}</td>
            <td style="width:40px; text-align:center;">${it.quantity}</td>
            <td style="width:60px; text-align:right;">₹${it.rate.toFixed(2)}</td>
            <td style="width:52px; text-align:right;">${it.discount_percent > 0 ? it.discount_percent + '%' : '0.0'}</td>
            <td style="width:68px; text-align:right; font-weight:600;">₹${it.net_amount.toFixed(2)}</td>
            <td style="width:30px; text-align:center;">
                <button type="button" onclick="removeProcedureItem(${idx}, '${ctx.instanceId}')" style="background:none; border:none; color:#dc2626; cursor:pointer; font-weight:bold; font-size:13px;" title="Remove">✕</button>
            </td>
        </tr>
    `).join('');
}

// Recalculate Totals (Total Charge, Discount, Payable, Balance)
function recalcReceiptTotals(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const items = ctx.currentProcedureItems || [];
    const grossTotal = items.reduce((sum, it) => sum + (it.rate * it.quantity), 0);
    const itemDiscounts = items.reduce((sum, it) => sum + it.discount_amount, 0);

    if (ctx.get('procTotalCharge')) ctx.get('procTotalCharge').value = grossTotal.toFixed(2);

    const discInput = ctx.get('procDiscountRs');
    let discVal = parseFloat(discInput?.value) || 0;
    if (discInput && discInput.dataset.manual !== 'true') {
        discVal = Math.min(grossTotal, itemDiscounts);
        discInput.value = discVal.toFixed(2);
    }

    const netPayable = Math.max(0, grossTotal - discVal);
    if (ctx.get('procNetPayable')) ctx.get('procNetPayable').value = netPayable.toFixed(2);

    // Default pay amount to net payable (unless manually overridden)
    const payInput = ctx.get('procPayAmount');
    if (payInput) {
        if (payInput.dataset.manual !== 'true' || parseFloat(payInput.value) > netPayable) {
            payInput.value = netPayable.toFixed(2);
        }
    }

    recalcBalance(ctx);
}

function onTotalDiscountChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const gross = parseFloat(ctx.get('procTotalCharge')?.value) || 0;
    const discEl = ctx.get('procDiscountRs');
    if (discEl) discEl.dataset.manual = 'true';
    const disc = Math.min(gross, Math.max(0, parseFloat(discEl?.value) || 0));
    const net = Math.max(0, gross - disc);
    if (ctx.get('procNetPayable')) ctx.get('procNetPayable').value = net.toFixed(2);

    const payInput = ctx.get('procPayAmount');
    if (payInput && (payInput.dataset.manual !== 'true' || parseFloat(payInput.value) > net)) {
        payInput.value = net.toFixed(2);
    }
    recalcBalance(ctx);
}

function onPayAmountChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const payInput = ctx.get('procPayAmount');
    if (payInput) payInput.dataset.manual = 'true';
    recalcBalance(ctx);
}

function recalcBalance(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const net = parseFloat(ctx.get('procNetPayable')?.value) || 0;
    const pay = parseFloat(ctx.get('procPayAmount')?.value) || 0;
    const bal = Math.max(0, net - pay);

    if (ctx.get('procBalanceAmount')) ctx.get('procBalanceAmount').value = bal.toFixed(2);

    const statusSel = ctx.get('procPaymentStatus');
    if (statusSel) {
        const hasItemsZeroNet = (ctx.currentProcedureItems?.length || 0) > 0 && net === 0;
        if (bal === 0 && (net > 0 || pay > 0 || hasItemsZeroNet)) {
            statusSel.value = 'Paid';
        } else if (pay > 0 && bal > 0) {
            statusSel.value = 'Partial';
        } else {
            statusSel.value = 'Due';
        }
    }
}

function onPaymentModeChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const mode = ctx.get('procPaymentMode')?.value;
    const ref = ctx.get('procTransactionRef');
    if (ref) {
        if (mode !== 'Cash') {
            ref.style.display = 'block';
            ref.placeholder = `${mode} Ref / Txn No.`;
        } else {
            ref.style.display = 'none';
        }
    }
}

// Clear Form to initial clean state
function clearProcedureForm(ctxArg = null, options = {}) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const { silent = false } = options || {};

    if (ctx.get('procPatientFrom')) ctx.get('procPatientFrom').value = 'Select';
    syncProcPatientTypeIndicator(ctx);
    if (ctx.get('procSearchQuery')) ctx.get('procSearchQuery').value = '';
    if (ctx.get('procMlc')) ctx.get('procMlc').checked = false;

    // Clear Cyan strip and keep hidden
    resetProcPatientSummaryStrip(ctx);

    // Clear display-only Patient Details fields
    if (ctx.get('procPtName')) ctx.get('procPtName').value = '';
    if (ctx.get('procGuardian')) ctx.get('procGuardian').value = '';
    if (ctx.get('procAge')) ctx.get('procAge').value = '';
    if (ctx.get('procSex')) ctx.get('procSex').value = '';
    if (ctx.get('procVisitDate')) ctx.get('procVisitDate').value = '';
    if (ctx.get('procMobileNo')) ctx.get('procMobileNo').value = '';
    if (ctx.get('procDepartment')) ctx.get('procDepartment').value = '';
    if (ctx.get('procUnit')) ctx.get('procUnit').value = '';
    const docSel = ctx.get('procConsultant');
    if (docSel) {
        Array.from(docSel.options).filter(o => o.dataset?.customDoc === '1').forEach(o => o.remove());
        if (allDoctors.length > 0) populateDoctorDropdown(ctx, null);
        docSel.value = '';
    }

    // Clear quick-entry Procedure fields & Items and Totals
    if (ctx.get('procSelectProcedure')) ctx.get('procSelectProcedure').value = '';
    if (ctx.get('procProcedureSearchInput')) ctx.get('procProcedureSearchInput').value = '';
    hideProcSuggestions(ctx);
    if (ctx.get('procItemQty')) ctx.get('procItemQty').value = 1;
    if (ctx.get('procItemRate')) ctx.get('procItemRate').value = '0.0';
    if (ctx.get('procItemDisPct')) ctx.get('procItemDisPct').value = '0.0';
    if (ctx.get('procItemPayable')) ctx.get('procItemPayable').value = '0.0';

    ctx.currentProcedureItems = [];
    ctx.currentPatientProfile = null;
    ctx.currentAdviceOrder = null;
    renderProcedureItemsTable(ctx);

    if (ctx.get('procDiscountBy')) ctx.get('procDiscountBy').value = '';
    if (ctx.get('procDiscountRemarks')) ctx.get('procDiscountRemarks').value = '';
    if (ctx.get('procPaymentMode')) ctx.get('procPaymentMode').value = 'Cash';
    if (ctx.get('procTransactionRef')) {
        ctx.get('procTransactionRef').style.display = 'none';
        ctx.get('procTransactionRef').value = '';
    }

    if (ctx.get('procTotalCharge')) ctx.get('procTotalCharge').value = '0.0';
    if (ctx.get('procDiscountRs')) {
        ctx.get('procDiscountRs').value = '0.0';
        ctx.get('procDiscountRs').dataset.manual = 'false';
    }
    if (ctx.get('procNetPayable')) ctx.get('procNetPayable').value = '0.0';

    const payInput = ctx.get('procPayAmount');
    if (payInput) {
        payInput.value = '0.0';
        payInput.dataset.manual = 'false';
    }

    if (ctx.get('procBalanceAmount')) ctx.get('procBalanceAmount').value = '0.0';
    if (ctx.get('procPaymentStatus')) ctx.get('procPaymentStatus').value = 'Paid';

    updateBillDate(ctx);
    if (!silent) showToast('Form cleared.', 'info');
}

// Save Procedure Receipt
async function saveProcedureReceipt(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    if (ctx.isSubmitting) return;

    const ptName = (ctx.get('procPtName')?.value || '').trim();
    if (!ptName) {
        showToast('Please search and load a patient first.', 'warning');
        ctx.get('procSearchQuery')?.focus();
        return;
    }

    if (!ctx.currentProcedureItems || ctx.currentProcedureItems.length === 0) {
        showToast('Please add at least one procedure item.', 'warning');
        (ctx.get('procProcedureSearchInput') || ctx.get('procSelectProcedure'))?.focus();
        return;
    }

    ctx.isSubmitting = true;
    const saveBtn = ctx.get('procSaveReceiptBtn') || ctx.winEl.querySelector('.proc-btn-save');
    if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
    }
    try {
        const deptSel = ctx.get('procDepartment');
        const docSel = ctx.get('procConsultant');
        const rawPf = ctx.get('procPatientFrom')?.value || 'Select';
        const resolvedPf = (rawPf && rawPf !== 'Select') ? rawPf : (ctx.currentPatientProfile?.source || 'OPD');
        const isIpdBilling = String(resolvedPf).trim().toUpperCase() === 'IPD';
        const searchQuery = (ctx.get('procSearchQuery')?.value || '').trim();
        const prof = ctx.currentPatientProfile || {};
        const looksLikeIpdQuery = /^ip/i.test(searchQuery);
        const resolvedUhid = prof.uhid || (!looksLikeIpdQuery && searchQuery ? searchQuery : null);
        const resolvedIpdNo = isIpdBilling
            ? (prof.ipd_number || prof.available_ipd_number || (prof.registration_no && prof.registration_no !== resolvedUhid ? prof.registration_no : null) || ((looksLikeIpdQuery || (searchQuery && searchQuery !== resolvedUhid)) ? searchQuery : null) || null)
            : null;
        const resolvedRegNo = isIpdBilling
            ? (resolvedIpdNo || resolvedUhid || null)
            : (prof.opd_number || null);

        const payload = {
            patient_from: resolvedPf,
            uhid: resolvedUhid,
            ipd_number: resolvedIpdNo,
            registration_no: resolvedRegNo,
            patient_name: ptName,
            guardian_name: ctx.get('procGuardian')?.value.trim() || '',
            age: ctx.get('procAge')?.value.trim() || '',
            gender: ctx.get('procSex')?.value || 'Male',
            mobile_no: ctx.get('procMobileNo')?.value.trim() || '',
            patient_type: ctx.currentPatientProfile?.patient_type || ctx.get('piType')?.textContent?.trim() || 'General',
            address: ctx.currentPatientProfile?.address || (ctx.get('piAddress')?.textContent?.trim() !== '-' ? ctx.get('piAddress')?.textContent?.trim() : null),
            department_id: deptSel?.value || null,
            department_name: deptSel?.selectedIndex > 0 ? deptSel.options[deptSel.selectedIndex]?.text : null,
            unit_name: ctx.get('procUnit')?.value || 'Unit-1',
            doctor_id: docSel?.value || null,
            doctor_name: docSel?.selectedIndex > 0 ? docSel.options[docSel.selectedIndex]?.text : null,
            billing_category: ctx.get('procBillingCategory')?.value || 'Normal',
            panel_name: ctx.get('procPanelName')?.value || 'MGU Hospital',
            mlc: ctx.get('procMlc')?.checked ? 1 : 0,
            discount_by: ctx.get('procDiscountBy')?.value || null,
            subtotal_amount: parseFloat(ctx.get('procTotalCharge')?.value) || 0,
            discount_amount: parseFloat(ctx.get('procDiscountRs')?.value) || 0,
            net_amount: parseFloat(ctx.get('procNetPayable')?.value) || 0,
            paid_amount: parseFloat(ctx.get('procPayAmount')?.value) || 0,
            payment_mode: ctx.get('procPaymentMode')?.value || 'Cash',
            transaction_ref_no: ctx.get('procTransactionRef')?.value.trim() || null,
            items: ctx.currentProcedureItems
        };

        // Attach linked Procedure Advice Order if applicable
        if (ctx.currentAdviceOrder && ctx.currentAdviceOrder.order_id) {
            payload.advice_order_id = ctx.currentAdviceOrder.order_id;
            payload.advice_order_number = ctx.currentAdviceOrder.order_number;
            payload.advice_item_ids = ctx.currentAdviceOrder.item_ids;
        }

        const res = await fetch('/api/billing/procedure-receipts', {
            method: 'POST',
            credentials: 'include',
            headers: getBillingAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(payload)
        }).then(r => r.json());

        if (!res.success) {
            showToast(res.message || 'Error saving procedure receipt.', 'error');
            return;
        }

        ctx.currentAdviceOrder = null;
        showToast(`Receipt ${res.receipt_no} generated successfully!`, 'success');
        const printData = { ...payload, ...(res.receipt || {}), items: payload.items };
        openProcPrintModal(res.receipt_id, res.receipt_no, printData);

        clearProcedureForm(ctx, { silent: true });
        const searchUhidEl = ctx.get('procSearchQuery');
        window._pendingProcPostPrintFocusEl = searchUhidEl || null;
        if (searchUhidEl) {
            searchUhidEl.focus();
            if (typeof searchUhidEl.select === 'function') searchUhidEl.select();
        }
    } catch (e) {
        console.error("Save Procedure Receipt Error:", e);
        showToast('Server error while saving procedure receipt.', 'error');
    } finally {
        ctx.isSubmitting = false;
        if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Receipt';
        }
    }
}

function resolveReceiptPatientIds(data = {}) {
    const d = data || {};
    const rawFrom = String(
        (d.patient_from && d.patient_from !== 'Select')
            ? d.patient_from
            : (d.source || d.encounter_type || '')
    ).trim().toUpperCase();
    const hasExplicitNonIpd = Boolean(rawFrom) && rawFrom !== 'IPD' && rawFrom !== 'SELECT';
    const isIpd = rawFrom === 'IPD' || (!hasExplicitNonIpd && Boolean(d.ipd_number));
    const uhid = String(d.uhid || '').trim();
    const regNo = String(d.registration_no || '').trim();
    const rawIpd = String(d.ipd_number || '').trim();
    const ipdNumber = isIpd
        ? (rawIpd || (regNo && regNo !== uhid ? regNo : '') || '')
        : '';
    return { isIpd, uhid, ipdNumber };
}

function buildReceiptPatientIdsHtml(data = {}, options = {}) {
    const { uhidFallback = '-', ipdFallback = '-', opdSpanFull = false } = options;
    const esc = typeof sanitizeHtml === 'function' ? sanitizeHtml : (v => String(v ?? ''));
    const { isIpd, uhid, ipdNumber } = resolveReceiptPatientIds(data);
    if (isIpd) {
        return `
            <div><strong>UHID No.:</strong> ${esc(uhid || uhidFallback)}</div>
            <div><strong>IPD No.:</strong> ${esc(ipdNumber || ipdFallback)}</div>
        `;
    }
    const spanAttr = opdSpanFull ? ' style="grid-column: 1 / -1;"' : '';
    return `<div${spanAttr}><strong>UHID No.:</strong> ${esc(uhid || uhidFallback)}</div>`;
}

// Receipt Print Preview Modal
function openProcPrintModal(receiptId, receiptNo, data) {
    window._pendingProcPostPrintFocusEl = null;
    const modal = document.getElementById('procReceiptModal');
    const printArea = document.getElementById('procReceiptPrintArea');
    if (!modal || !printArea) return;

    const nowStr = new Date().toLocaleString('en-IN', { hour12: true });

    printArea.innerHTML = `
        <div style="border:1px solid #94a3b8; padding:16px; border-radius:4px; background:#fff;">
            <!-- Hospital Header -->
            <div style="text-align:center; border-bottom:2px solid #1e3a8a; padding-bottom:8px; margin-bottom:12px;">
                <h2 style="margin:0; font-size:18px; color:#1e3a8a; text-transform:uppercase;">Mahatma Gandhi University Hospital</h2>
                <div style="font-size:11px; color:#475569;">RIICO Institutional Area, Sitapura, Jaipur - 302022 | Phone: 0141-2771777</div>
                <div style="margin-top:6px; font-size:13px; font-weight:bold; background:#e0f2fe; display:inline-block; padding:2px 14px; border-radius:12px; color:#0369a1;">
                    PROCEDURE BILLING RECEIPT
                </div>
            </div>

            <!-- Receipt Info Grid -->
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:11.5px; border-bottom:1px solid #cbd5e1; padding-bottom:10px; margin-bottom:10px;">
                <div>
                    <div><strong>Receipt No:</strong> <span style="font-family:monospace; color:#1e3a8a; font-weight:700;">${sanitizeHtml(receiptNo)}</span></div>
                    ${buildReceiptPatientIdsHtml(data, { uhidFallback: 'Walk-in', ipdFallback: '-' })}
                    <div><strong>Patient Name:</strong> <span style="font-weight:600;">${sanitizeHtml(data.patient_name || '-')}</span></div>
                    <div><strong>Age / Gender:</strong> ${data.age || '-'} Y / ${data.gender || '-'}</div>
                </div>
                <div style="text-align:right;">
                    <div><strong>Date & Time:</strong> ${nowStr}</div>
                    <div><strong>Department:</strong> ${sanitizeHtml(data.department_name || '-')}</div>
                    <div><strong>Consultant:</strong> ${sanitizeHtml(data.doctor_name || '-')}</div>
                    <div><strong>Payment Mode:</strong> <span style="font-weight:600; color:#15803d;">${sanitizeHtml(data.payment_mode || 'Cash')}</span></div>
                </div>
            </div>

            <!-- Items Table -->
            <table style="width:100%; border-collapse:collapse; font-size:11.5px; margin-bottom:12px;">
                <thead>
                    <tr style="background:#f1f5f9; border-bottom:2px solid #94a3b8;">
                        <th style="padding:6px; text-align:left;">#</th>
                        <th style="padding:6px; text-align:left;">Procedure Description</th>
                        <th style="padding:6px; text-align:center;">Qty</th>
                        <th style="padding:6px; text-align:right;">Rate (₹)</th>
                        <th style="padding:6px; text-align:right;">Disc (₹)</th>
                        <th style="padding:6px; text-align:right;">Net Amount (₹)</th>
                    </tr>
                </thead>
                <tbody>
                    ${(data.items || []).map((it, idx) => `
                        <tr style="border-bottom:1px solid #e2e8f0;">
                            <td style="padding:5px 6px;">${idx + 1}</td>
                            <td style="padding:5px 6px; font-weight:500;">${sanitizeHtml(it.procedure_name)}</td>
                            <td style="padding:5px 6px; text-align:center;">${it.quantity}</td>
                            <td style="padding:5px 6px; text-align:right;">${parseFloat(it.rate).toFixed(2)}</td>
                            <td style="padding:5px 6px; text-align:right;">${parseFloat(it.discount_amount || 0).toFixed(2)}</td>
                            <td style="padding:5px 6px; text-align:right; font-weight:600;">${parseFloat(it.net_amount).toFixed(2)}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>

            <!-- Financial Summary Box -->
            <div style="display:flex; justify-content:flex-end; font-size:12px; margin-bottom:16px;">
                <div style="min-width:220px; border:1px solid #cbd5e1; border-radius:4px; padding:8px; background:#f8fafc;">
                    <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                        <span>Gross Total:</span>
                        <span>₹${parseFloat(data.subtotal_amount || 0).toFixed(2)}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; margin-bottom:4px; color:#b91c1c;">
                        <span>Total Discount:</span>
                        <span>- ₹${parseFloat(data.discount_amount || 0).toFixed(2)}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; margin-bottom:6px; font-weight:bold; border-top:1px solid #cbd5e1; padding-top:4px;">
                        <span>Net Payable:</span>
                        <span>₹${parseFloat(data.net_amount || 0).toFixed(2)}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; font-weight:bold; color:#15803d; border-top:1px dashed #cbd5e1; padding-top:4px;">
                        <span>Amount Paid:</span>
                        <span>₹${parseFloat(data.paid_amount || 0).toFixed(2)}</span>
                    </div>
                </div>
            </div>

            <!-- Footer Signatures -->
            <div style="display:flex; justify-content:space-between; margin-top:30px; font-size:11px; color:#475569; padding-top:10px; border-top:1px dashed #cbd5e1;">
                <div>Computer Generated Receipt • No Signature Required</div>
                <div style="border-top:1px solid #94a3b8; width:150px; text-align:center; padding-top:3px;">Authorized Signatory</div>
            </div>
        </div>
    `;

    modal.style.display = 'flex';
}

function closeProcPrintModal() {
    const modal = document.getElementById('procReceiptModal');
    if (modal) modal.style.display = 'none';
    const nextFocus = window._pendingProcPostPrintFocusEl;
    window._pendingProcPostPrintFocusEl = null;
    if (nextFocus && typeof nextFocus.focus === 'function') {
        nextFocus.focus();
        if (typeof nextFocus.select === 'function') nextFocus.select();
    }
}

function printProcReceipt() {
    const printArea = document.getElementById('procReceiptPrintArea');
    if (!printArea) return;
    const printWin = window.open('', '_blank', 'width=800,height=600');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Procedure Billing Receipt</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; margin: 20px; }
                table { width: 100%; border-collapse: collapse; }
                th, td { padding: 5px; font-size: 11.5px; }
            </style>
        </head>
        <body>
            ${printArea.innerHTML}
        </body>
        </html>
    `);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
        printWin.print();
        printWin.close();
    }, 400);
}

// =========================================================================
// 6. PROCEDURE BILLING — UPDATE RECEIPT INSTANCE LOGIC
// =========================================================================

function setUpdReceiptsTableVisibility(ctxArg, visible) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const wrap = ctx.get('procUpdReceiptsTableWrap');
    const tbody = ctx.get('procUpdReceiptsTableBody');
    if (wrap) {
        wrap.style.display = visible ? 'block' : 'none';
    }
    if (!visible && tbody) {
        tbody.innerHTML = '';
    }
}

function setSelectValueWithFallback(selectEl, value, label = null) {
    if (!selectEl) return false;
    const raw = value !== null && value !== undefined ? String(value).trim() : '';
    if (!raw) {
        selectEl.value = '';
        return false;
    }
    const opts = Array.from(selectEl.options || []);
    const matched = opts.find(o => o.value === raw || o.value.toLowerCase() === raw.toLowerCase());
    if (matched) {
        selectEl.value = matched.value;
        return true;
    }
    const opt = document.createElement('option');
    opt.value = raw;
    opt.text = label || raw;
    selectEl.appendChild(opt);
    selectEl.value = raw;
    return true;
}

function renderUpdReceiptsSearchResults(ctxArg, receipts) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const tbody = ctx.get('procUpdReceiptsTableBody');
    if (!tbody) return;

    tbody.innerHTML = receipts.map(rcp => {
        const rcpId = rcp.id;
        const rcpNo = sanitizeHtml(rcp.receipt_no);
        const uhidCr = sanitizeHtml(rcp.uhid || rcp.registration_no || '-');
        const ptName = sanitizeHtml(rcp.patient_name || '-');
        const ptType = sanitizeHtml(rcp.patient_type || 'General');
        const source = sanitizeHtml(rcp.patient_from || 'OPD');
        const age = rcp.age ? rcp.age : '-';
        const sex = sanitizeHtml(rcp.gender || '-');
        const co = sanitizeHtml(rcp.guardian_name || '-');
        const addr = sanitizeHtml(rcp.address || '-');
        const doc = sanitizeHtml(rcp.doctor_name || '-');
        const unit = sanitizeHtml(rcp.unit_name || 'Unit-1');
        const dateStr = sanitizeHtml(formatGlobalDate(rcp.receipt_date || '') || rcp.receipt_date || '-');

        return `
            <tr style="cursor:pointer;" onclick="loadReceiptForUpdate(${rcpId}, '${ctx.instanceId}')" title="Click to edit receipt ${rcpNo}">
                <td>${dateStr}</td>
                <td style="font-weight:600; color:#1e3a8a;">${rcpNo}</td>
                <td>${uhidCr}</td>
                <td style="font-weight:600;">${ptName}</td>
                <td>${ptType}</td>
                <td><span style="background:#e0f2fe; color:#0369a1; padding:1px 6px; border-radius:3px; font-size:10.5px;">${source}</span></td>
                <td>${age}</td>
                <td>${sex}</td>
                <td>${co}</td>
                <td>${addr}</td>
                <td>${doc}</td>
                <td>${unit}</td>
                <td style="text-align:center;" onclick="event.stopPropagation(); loadReceiptForUpdate(${rcpId}, '${ctx.instanceId}')">
                    <button type="button" class="proc-search-btn" style="padding:2px 8px; font-size:10.5px;" title="Load Receipt">
                        <i class="fa-solid fa-hand-pointer"></i> Select
                    </button>
                </td>
            </tr>
        `;
    }).join('');
}

function onUpdReceiptNoKeyDown(event, target = null) {
    if (!event || event.key !== 'Enter') return;
    event.preventDefault();
    const ctx = resolveContext(target || event.target);
    if (!ctx) return;
    const val = target?.value ?? ctx.get('procUpdSearchReceiptNo')?.value ?? '';
    lookupAndLoadProcedureReceiptByNo(ctx, val, { force: true, emptyAction: 'warn' });
}

function onUpdReceiptNoChange(target = null) {
    const ctx = resolveContext(target);
    if (!ctx) return;
    const val = target?.value ?? ctx.get('procUpdSearchReceiptNo')?.value ?? '';
    lookupAndLoadProcedureReceiptByNo(ctx, val, { force: false, emptyAction: 'clearIfLoaded' });
}

function onUpdReceiptNoBlur(target = null) {
    const ctx = resolveContext(target);
    if (!ctx) return;
    const val = target?.value ?? ctx.get('procUpdSearchReceiptNo')?.value ?? '';
    lookupAndLoadProcedureReceiptByNo(ctx, val, { force: false, emptyAction: 'clearIfLoaded' });
}

function onUpdPatientFromChange(target = null) {
    const ctx = resolveContext(target);
    if (!ctx) return;
    // Allow editing Patient From on a loaded receipt without overwriting form edits
    if (ctx.currentUpdLoadedReceipt) return;
    const uhid = (ctx.get('procUpdSearchUhid')?.value || '').trim();
    if (uhid) {
        searchUpdateReceipts(ctx);
    }
}

async function lookupAndLoadProcedureReceiptByNo(ctxArg = null, receiptNoRaw = null, options = {}) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    const { force = false, emptyAction = 'ignore' } = options;
    const inputEl = ctx.get('procUpdSearchReceiptNo');
    const rNo = String(receiptNoRaw !== null && receiptNoRaw !== undefined ? receiptNoRaw : (inputEl?.value || '')).trim();
    const normalizedKey = rNo.toUpperCase();

    if (!rNo) {
        setUpdReceiptsTableVisibility(ctx, false);
        const hadLoaded = Boolean(ctx.currentUpdLoadedReceipt || ctx.get('procUpdCurrentReceiptId')?.value);
        const hadAttempted = Boolean(ctx.lastAttemptedUpdReceiptNo);
        ctx.lastAttemptedUpdReceiptNo = null;
        ctx.updLookupSeq = (ctx.updLookupSeq || 0) + 1;

        if (emptyAction === 'warn') {
            if (hadLoaded) resetUpdateReceiptFields(ctx, { preserveSearchInputs: true });
            showToast('Please enter a Receipt No. to fetch receipt details.', 'warning');
        } else if (emptyAction === 'clearIfLoaded' && (hadLoaded || hadAttempted)) {
            resetUpdateReceiptFields(ctx, { preserveSearchInputs: true });
            if (hadLoaded) showToast('Receipt No. cleared.', 'info');
        }
        return;
    }

    if (!force && ctx.lastAttemptedUpdReceiptNo === normalizedKey) {
        return;
    }

    ctx.lastAttemptedUpdReceiptNo = normalizedKey;
    const seq = (ctx.updLookupSeq = (ctx.updLookupSeq || 0) + 1);
    setUpdReceiptsTableVisibility(ctx, false);

    try {
        const authHeaders = getBillingAuthHeaders();

        // Direct exact fetch by Receipt No.
        const directResp = await fetch(`/api/billing/procedure-receipts/${encodeURIComponent(rNo)}`, {
            credentials: 'include',
            headers: authHeaders
        });
        if (seq !== ctx.updLookupSeq) return;

        let directData = null;
        try {
            directData = await directResp.json();
        } catch (_) { }

        if (directResp.ok && directData && directData.success && directData.receipt) {
            await populateUpdateFormWithReceipt(ctx, directData.receipt, directData.items || []);
            return;
        }

        // Fallback search for partial Receipt No. matches
        const searchRes = await fetch(`/api/billing/procedure-receipts?receipt_no=${encodeURIComponent(rNo)}&limit=30`, {
            credentials: 'include',
            headers: authHeaders
        }).then(r => r.json());
        if (seq !== ctx.updLookupSeq) return;

        const matches = (searchRes && searchRes.success && Array.isArray(searchRes.receipts)) ? searchRes.receipts : [];

        if (matches.length === 1) {
            await loadReceiptForUpdate(matches[0].id, ctx);
            return;
        }

        if (matches.length > 1) {
            const exactMatch = matches.find(m => String(m.receipt_no || '').trim().toUpperCase() === normalizedKey);
            if (exactMatch) {
                await loadReceiptForUpdate(exactMatch.id, ctx);
                return;
            }
            // Multi-match fallback: show middle results table for disambiguation
            renderUpdReceiptsSearchResults(ctx, matches);
            setUpdReceiptsTableVisibility(ctx, true);
            showToast(`Multiple receipts matched "${rNo}". Please select one from the list.`, 'info');
            return;
        }

        resetUpdateReceiptFields(ctx, { preserveSearchInputs: true });
        setUpdReceiptsTableVisibility(ctx, false);
        showToast(`Receipt "${rNo}" not found.`, 'warning');
    } catch (e) {
        if (seq !== ctx.updLookupSeq) return;
        console.error("Direct Receipt Lookup Error:", e);
        setUpdReceiptsTableVisibility(ctx, false);
        showToast('Error fetching receipt details. Please try again.', 'error');
    }
}

// Search Procedure Receipts for Update
async function searchUpdateReceipts(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    const rNo = (ctx.get('procUpdSearchReceiptNo')?.value || '').trim();
    const uhid = (ctx.get('procUpdSearchUhid')?.value || '').trim();
    const patientFrom = ctx.get('procUpdPatientFrom')?.value || 'Select';

    // When a Receipt No. is provided, directly look up and populate the form
    if (rNo) {
        await lookupAndLoadProcedureReceiptByNo(ctx, rNo, { force: true, emptyAction: 'warn' });
        return;
    }

    if (!uhid && (!patientFrom || patientFrom === 'Select')) {
        setUpdReceiptsTableVisibility(ctx, false);
        if (ctx.currentUpdLoadedReceipt || ctx.get('procUpdCurrentReceiptId')?.value) {
            resetUpdateReceiptFields(ctx, { preserveSearchInputs: true });
        }
        showToast('Please enter a Receipt No. or UHID / Patient Name to search.', 'warning');
        return;
    }

    const seq = (ctx.updLookupSeq = (ctx.updLookupSeq || 0) + 1);
    let url = `/api/billing/procedure-receipts?limit=30`;
    if (uhid) url += `&query=${encodeURIComponent(uhid)}`;
    if (patientFrom && patientFrom !== 'Select') url += `&patient_from=${encodeURIComponent(patientFrom)}`;

    try {
        const res = await fetch(url, {
            credentials: 'include',
            headers: getBillingAuthHeaders()
        }).then(r => r.json());
        if (seq !== ctx.updLookupSeq) return;

        const receipts = (res && res.success && Array.isArray(res.receipts)) ? res.receipts : [];

        if (receipts.length === 0) {
            resetUpdateReceiptFields(ctx, { preserveSearchInputs: true });
            setUpdReceiptsTableVisibility(ctx, false);
            showToast('No matching procedure receipts found.', 'warning');
            return;
        }

        if (receipts.length === 1) {
            setUpdReceiptsTableVisibility(ctx, false);
            await loadReceiptForUpdate(receipts[0].id, ctx);
            return;
        }

        renderUpdReceiptsSearchResults(ctx, receipts);
        setUpdReceiptsTableVisibility(ctx, true);
        showToast(`${receipts.length} matching receipts found. Please select one.`, 'info');
    } catch (e) {
        if (seq !== ctx.updLookupSeq) return;
        console.error("Search Update Receipts Error:", e);
        setUpdReceiptsTableVisibility(ctx, false);
        showToast('Error searching receipts. Please try again.', 'error');
    }
}

async function populateUpdateFormWithReceipt(ctx, rcp, items = [], options = {}) {
    if (!ctx || !rcp) return;

    if (!procMasterLoaded) {
        await loadProcedureMasters();
    }
    const deptSel = ctx.get('procUpdDepartment');
    if (deptSel && deptSel.options.length <= 1 && allDepartments.length > 0) {
        populateInstanceMasters(ctx);
    }

    ctx.currentUpdLoadedReceipt = rcp;
    ctx.lastAttemptedUpdReceiptNo = String(rcp.receipt_no || '').trim().toUpperCase() || null;
    setUpdReceiptsTableVisibility(ctx, false);

    if (ctx.get('procUpdCurrentReceiptId')) ctx.get('procUpdCurrentReceiptId').value = rcp.id;

    // Header / Search filters
    if (ctx.get('procUpdPatientFrom')) {
        if (rcp.patient_from) {
            setSelectValueWithFallback(ctx.get('procUpdPatientFrom'), rcp.patient_from);
        } else {
            ctx.get('procUpdPatientFrom').value = 'Select';
        }
    }
    if (ctx.get('procUpdSearchReceiptNo')) ctx.get('procUpdSearchReceiptNo').value = rcp.receipt_no || '';
    if (ctx.get('procUpdSearchUhid')) ctx.get('procUpdSearchUhid').value = rcp.uhid || rcp.registration_no || '';
    if (ctx.get('procUpdMlc')) ctx.get('procUpdMlc').checked = (rcp.mlc == 1);

    // Patient info form
    if (ctx.get('procUpdPtName')) ctx.get('procUpdPtName').value = rcp.patient_name || '';
    if (ctx.get('procUpdGuardian')) ctx.get('procUpdGuardian').value = rcp.guardian_name || '';
    if (ctx.get('procUpdAge')) ctx.get('procUpdAge').value = rcp.age ?? '';
    if (ctx.get('procUpdSex')) {
        const g = (rcp.gender || '').trim();
        const matchOpt = Array.from(ctx.get('procUpdSex').options).find(o => o.value.toLowerCase() === g.toLowerCase());
        ctx.get('procUpdSex').value = matchOpt ? matchOpt.value : (g || '');
    }
    const formattedReceiptDate = formatGlobalDate(rcp.receipt_date || '') || rcp.receipt_date || '';
    if (ctx.get('procUpdVisitDate')) ctx.get('procUpdVisitDate').value = formattedReceiptDate;

    // Department & Consultant
    if (deptSel) {
        if (rcp.department_id) {
            deptSel.value = String(rcp.department_id);
        } else if (rcp.department_name) {
            const matchedDept = allDepartments.find(d => String(d.name || '').trim().toLowerCase() === String(rcp.department_name).trim().toLowerCase());
            if (matchedDept) {
                deptSel.value = String(matchedDept.id);
            } else {
                deptSel.value = '';
            }
        } else {
            deptSel.value = '';
        }
        populateUpdDoctorDropdown(ctx, deptSel.value || null);
    }

    const docSel = ctx.get('procUpdConsultant');
    if (docSel) {
        let docMatched = false;
        if (rcp.doctor_id) {
            docSel.value = String(rcp.doctor_id);
            docMatched = (docSel.value === String(rcp.doctor_id));
            if (!docMatched) {
                // Doctor may belong to another department; repopulate unfiltered list
                populateUpdDoctorDropdown(ctx, null);
                docSel.value = String(rcp.doctor_id);
                docMatched = (docSel.value === String(rcp.doctor_id));
            }
        }
        if (!docMatched && rcp.doctor_name) {
            const targetName = String(rcp.doctor_name).trim().toLowerCase();
            let matchedDoc = allDoctors.find(doc => String(doc.name || '').trim().toLowerCase() === targetName);
            if (matchedDoc) {
                if (!Array.from(docSel.options).some(o => o.value === String(matchedDoc.id))) {
                    populateUpdDoctorDropdown(ctx, null);
                }
                docSel.value = String(matchedDoc.id);
                docMatched = (docSel.value === String(matchedDoc.id));
            }
            if (!docMatched) {
                // Preserve historical doctor name when not in doctors master table
                const existingCustom = Array.from(docSel.options).find(o => o.dataset.customDoc === '1');
                if (existingCustom) existingCustom.remove();
                const opt = document.createElement('option');
                opt.value = '';
                opt.text = rcp.doctor_name;
                opt.dataset.customDoc = '1';
                docSel.appendChild(opt);
                docSel.selectedIndex = docSel.options.length - 1;
                docMatched = true;
            }
        }
        if (!docMatched) {
            docSel.value = '';
        }
    }

    if (ctx.get('procUpdUnit')) {
        setSelectValueWithFallback(ctx.get('procUpdUnit'), rcp.unit_name || 'Unit-1');
    }
    if (ctx.get('procUpdBillDate')) ctx.get('procUpdBillDate').value = formattedReceiptDate;
    if (ctx.get('procUpdBillTime')) ctx.get('procUpdBillTime').value = rcp.receipt_time || '';
    if (ctx.get('procUpdDiscountBy')) {
        if (rcp.discount_by) {
            setSelectValueWithFallback(ctx.get('procUpdDiscountBy'), rcp.discount_by);
        } else {
            ctx.get('procUpdDiscountBy').value = '';
        }
    }

    // Panel
    if (ctx.get('procUpdBillingCategory')) {
        setSelectValueWithFallback(ctx.get('procUpdBillingCategory'), rcp.billing_category || 'Normal');
    }
    if (ctx.get('procUpdPanelName')) {
        setSelectValueWithFallback(ctx.get('procUpdPanelName'), rcp.panel_name || 'MGU Hospital');
    }

    // Payment details
    if (ctx.get('procUpdPaymentMode')) {
        setSelectValueWithFallback(ctx.get('procUpdPaymentMode'), rcp.payment_mode || 'Cash');
    }
    onUpdPaymentModeChange(ctx);
    if (ctx.get('procUpdTransactionRef')) ctx.get('procUpdTransactionRef').value = rcp.transaction_ref_no || '';
    if (ctx.get('procUpdRemarks')) ctx.get('procUpdRemarks').value = rcp.remarks || rcp.discount_remarks || rcp.discount_reason || '';

    // Procedure items
    ctx.currentUpdProcedureItems = (items || []).map(it => ({
        procedure_id: it.procedure_id,
        procedure_code: it.procedure_code,
        procedure_name: it.procedure_name,
        rate: parseFloat(it.rate || 0),
        quantity: parseInt(it.quantity || 1, 10),
        discount_percent: parseFloat(it.discount_percent || 0),
        discount_amount: parseFloat(it.discount_amount || 0),
        net_amount: parseFloat(it.net_amount || 0)
    }));
    renderUpdProcedureItemsTable(ctx);

    // Totals
    if (ctx.get('procUpdTotalCharge')) ctx.get('procUpdTotalCharge').value = parseFloat(rcp.subtotal_amount || 0).toFixed(2);
    if (ctx.get('procUpdDiscountRs')) ctx.get('procUpdDiscountRs').value = parseFloat(rcp.discount_amount || 0).toFixed(2);
    if (ctx.get('procUpdNetPayable')) ctx.get('procUpdNetPayable').value = parseFloat(rcp.net_amount || 0).toFixed(2);
    if (ctx.get('procUpdPayAmount')) ctx.get('procUpdPayAmount').value = parseFloat(rcp.paid_amount || 0).toFixed(2);
    if (ctx.get('procUpdBalanceAmount')) ctx.get('procUpdBalanceAmount').value = parseFloat(rcp.balance_amount || 0).toFixed(2);
    if (ctx.get('procUpdPaymentStatus')) {
        setSelectValueWithFallback(ctx.get('procUpdPaymentStatus'), rcp.status || 'Paid');
    }

    // Fetch patient's other receipts for left column history
    if (rcp.uhid) {
        fetch(`/api/billing/procedure-receipts?uhid=${encodeURIComponent(rcp.uhid)}&limit=15`, {
            credentials: 'include',
            headers: getBillingAuthHeaders()
        })
            .then(r => r.json())
            .then(data => {
                if (data.success) renderUpdPrevReceipts(ctx, data.receipts || [], rcp.receipt_no);
            })
            .catch(() => { });
    } else {
        renderUpdPrevReceipts(ctx, [rcp], rcp.receipt_no);
    }

    if (!options.silent) {
        showToast(`Receipt ${rcp.receipt_no} loaded for editing.`, 'info');
    }
}

// Load a specific receipt into Update Form
async function loadReceiptForUpdate(receiptId, ctxArg = null, options = {}) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    try {
        const res = await fetch(`/api/billing/procedure-receipts/${encodeURIComponent(receiptId)}`, {
            credentials: 'include',
            headers: getBillingAuthHeaders()
        }).then(r => r.json());

        if (!res.success || !res.receipt) {
            showToast('Failed to load receipt details.', 'error');
            return;
        }

        await populateUpdateFormWithReceipt(ctx, res.receipt, res.items || [], options);
    } catch (e) {
        console.error("Load Receipt Error:", e);
        showToast('Error loading receipt data.', 'error');
    }
}

// Render Left Column History Table in Update view
function renderUpdPrevReceipts(ctxArg, receipts, activeReceiptNo = '') {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const tbody = ctx.get('procUpdPrevReceiptsBody');
    if (!tbody) return;

    if (!receipts || receipts.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#94a3b8; padding:8px;">No patient receipt selected</td></tr>';
        return;
    }

    tbody.innerHTML = receipts.map(r => {
        const isActive = r.receipt_no === activeReceiptNo;
        const bg = isActive ? 'background:#e0f2fe; font-weight:600;' : '';
        const bal = parseFloat(r.balance_amount || 0);
        const balColor = bal > 0 ? 'color:#dc2626; font-weight:bold;' : 'color:#16a34a;';

        return `
            <tr style="cursor:pointer; ${bg}" onclick="loadReceiptForUpdate(${r.id}, '${ctx.instanceId}')" title="Click to view/edit this receipt">
                <td>${sanitizeHtml(formatGlobalDate(r.receipt_date || '') || r.receipt_date || '-')}</td>
                <td style="color:#1e3a8a; font-weight:600;">${sanitizeHtml(r.receipt_no || '-')}</td>
                <td style="max-width:90px; overflow:hidden; text-overflow:ellipsis;" title="${sanitizeHtml(r.procedure_names || 'Procedure')}">
                    ${sanitizeHtml(r.procedure_names || 'Procedure')}
                </td>
                <td style="text-align:right;">₹${parseFloat(r.net_amount || 0).toFixed(2)}</td>
                <td style="text-align:right; ${balColor}">₹${bal.toFixed(2)}</td>
            </tr>
        `;
    }).join('');
}

// Procedure Item Select in Update View
function onUpdProcedureSelectChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const sel = ctx.get('procUpdSelectProcedure');
    if (!sel) return;
    const opt = sel.options[sel.selectedIndex];
    const rateInput = ctx.get('procUpdItemRate');
    if (opt && opt.dataset.rate && rateInput) {
        rateInput.value = parseFloat(opt.dataset.rate).toFixed(2);
    } else if (rateInput) {
        rateInput.value = '0.0';
    }
    recalcUpdItemLine(ctx);
}

function recalcUpdItemLine(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const qty = parseInt(ctx.get('procUpdItemQty')?.value, 10) || 1;
    const rate = parseFloat(ctx.get('procUpdItemRate')?.value) || 0;
    const disPct = parseFloat(ctx.get('procUpdItemDisPct')?.value) || 0;

    const gross = qty * rate;
    const disRs = gross * (disPct / 100);
    const payable = Math.max(0, gross - disRs);

    if (ctx.get('procUpdItemPayable')) ctx.get('procUpdItemPayable').value = payable.toFixed(2);
}

function addUpdProcedureItemToList(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const sel = ctx.get('procUpdSelectProcedure');
    if (!sel) return;
    const procId = sel.value;
    if (!procId) {
        showToast('Please select a procedure to add.', 'warning');
        return;
    }

    const opt = sel.options[sel.selectedIndex];
    const procName = opt.dataset.name || opt.innerText;
    const procCode = opt.dataset.code || '';
    const rate = parseFloat(ctx.get('procUpdItemRate')?.value) || 0;
    const qty = parseInt(ctx.get('procUpdItemQty')?.value, 10) || 1;
    const disPct = parseFloat(ctx.get('procUpdItemDisPct')?.value) || 0;
    const gross = rate * qty;
    const disRs = gross * (disPct / 100);
    const net = Math.max(0, gross - disRs);

    ctx.currentUpdProcedureItems.push({
        procedure_id: procId,
        procedure_code: procCode,
        procedure_name: procName,
        rate: rate,
        quantity: qty,
        discount_percent: disPct,
        discount_amount: disRs,
        net_amount: net
    });

    renderUpdProcedureItemsTable(ctx);
    recalcUpdReceiptTotals(ctx);

    // Reset input line
    sel.value = '';
    if (ctx.get('procUpdItemQty')) ctx.get('procUpdItemQty').value = '1';
    if (ctx.get('procUpdItemRate')) ctx.get('procUpdItemRate').value = '0.0';
    if (ctx.get('procUpdItemDisPct')) ctx.get('procUpdItemDisPct').value = '0.0';
    if (ctx.get('procUpdItemPayable')) ctx.get('procUpdItemPayable').value = '0.0';
}

function removeUpdProcedureItem(idx, ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    ctx.currentUpdProcedureItems.splice(idx, 1);
    renderUpdProcedureItemsTable(ctx);
    recalcUpdReceiptTotals(ctx);
}

function renderUpdProcedureItemsTable(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const tbody = ctx.get('procUpdItemsTableBody');
    if (!tbody) return;

    if (!ctx.currentUpdProcedureItems || ctx.currentUpdProcedureItems.length === 0) {
        tbody.innerHTML = '';
        return;
    }

    tbody.innerHTML = ctx.currentUpdProcedureItems.map((it, idx) => `
        <tr>
            <td style="font-weight:500;">${sanitizeHtml(it.procedure_name)}</td>
            <td style="width:40px; text-align:center;">${it.quantity}</td>
            <td style="width:60px; text-align:right;">₹${parseFloat(it.rate).toFixed(2)}</td>
            <td style="width:52px; text-align:right;">${parseFloat(it.discount_percent || 0).toFixed(1)}%</td>
            <td style="width:68px; text-align:right; font-weight:600;">₹${parseFloat(it.net_amount).toFixed(2)}</td>
            <td style="width:30px; text-align:center;">
                <button type="button" onclick="removeUpdProcedureItem(${idx}, '${ctx.instanceId}')" style="background:none; border:none; color:#dc2626; cursor:pointer; font-weight:bold; font-size:13px;" title="Remove">✕</button>
            </td>
        </tr>
    `).join('');
}

function recalcUpdReceiptTotals(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const items = ctx.currentUpdProcedureItems || [];
    const gross = items.reduce((s, it) => s + (parseFloat(it.rate) * parseInt(it.quantity, 10)), 0);
    const itemDiscs = items.reduce((s, it) => s + parseFloat(it.discount_amount || 0), 0);

    if (ctx.get('procUpdTotalCharge')) ctx.get('procUpdTotalCharge').value = gross.toFixed(2);

    let discVal = parseFloat(ctx.get('procUpdDiscountRs')?.value) || 0;
    if (discVal === 0 && itemDiscs > 0) {
        discVal = itemDiscs;
        if (ctx.get('procUpdDiscountRs')) ctx.get('procUpdDiscountRs').value = discVal.toFixed(2);
    }

    const net = Math.max(0, gross - discVal);
    if (ctx.get('procUpdNetPayable')) ctx.get('procUpdNetPayable').value = net.toFixed(2);

    recalcUpdBalance(ctx);
}

function onUpdTotalDiscountChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const gross = parseFloat(ctx.get('procUpdTotalCharge')?.value) || 0;
    const disc = parseFloat(ctx.get('procUpdDiscountRs')?.value) || 0;
    const net = Math.max(0, gross - disc);
    if (ctx.get('procUpdNetPayable')) ctx.get('procUpdNetPayable').value = net.toFixed(2);
    recalcUpdBalance(ctx);
}

function onUpdPayAmountChange(ctxArg = null) {
    recalcUpdBalance(ctxArg);
}

function recalcUpdBalance(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const net = parseFloat(ctx.get('procUpdNetPayable')?.value) || 0;
    const pay = parseFloat(ctx.get('procUpdPayAmount')?.value) || 0;
    const bal = Math.max(0, net - pay);

    if (ctx.get('procUpdBalanceAmount')) ctx.get('procUpdBalanceAmount').value = bal.toFixed(2);

    const statusSel = ctx.get('procUpdPaymentStatus');
    if (statusSel) {
        if (bal === 0 && (net > 0 || pay > 0)) {
            statusSel.value = 'Paid';
        } else if (pay > 0 && bal > 0) {
            statusSel.value = 'Partial';
        } else {
            statusSel.value = 'Due';
        }
    }
}

function onUpdPaymentModeChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const mode = ctx.get('procUpdPaymentMode')?.value;
    const ref = ctx.get('procUpdTransactionRef');
    if (ref) {
        if (mode !== 'Cash') {
            ref.style.display = 'block';
            ref.placeholder = `${mode} Ref / Txn No.`;
        } else {
            ref.style.display = 'none';
        }
    }
}

// Submit Update Procedure Receipt
async function submitUpdateProcedureReceipt(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    if (ctx.isSubmitting) return;

    const receiptId = ctx.get('procUpdCurrentReceiptId')?.value;
    if (!receiptId) {
        showToast('Please search and select a receipt to update.', 'warning');
        return;
    }

    const patientName = (ctx.get('procUpdPtName')?.value || '').trim();
    if (!patientName) {
        showToast('Patient Name is required.', 'warning');
        ctx.get('procUpdPtName')?.focus();
        return;
    }

    if (!ctx.currentUpdProcedureItems || ctx.currentUpdProcedureItems.length === 0) {
        showToast('At least one procedure item is required.', 'warning');
        return;
    }

    ctx.isSubmitting = true;
    try {
        const deptSel = ctx.get('procUpdDepartment');
        const deptId = deptSel?.value || null;
        const deptName = deptSel?.selectedIndex > 0 ? deptSel.options[deptSel.selectedIndex].text : null;

        const docSel = ctx.get('procUpdConsultant');
        const docId = docSel?.value || null;
        const docName = docSel?.selectedIndex > 0 ? docSel.options[docSel.selectedIndex].text : null;

        const gross = parseFloat(ctx.get('procUpdTotalCharge')?.value) || 0;
        const disc = parseFloat(ctx.get('procUpdDiscountRs')?.value) || 0;
        const net = parseFloat(ctx.get('procUpdNetPayable')?.value) || 0;
        const paid = parseFloat(ctx.get('procUpdPayAmount')?.value) || 0;

        const payload = {
            patient_name: patientName,
            guardian_name: ctx.get('procUpdGuardian')?.value.trim() || '',
            age: parseInt(ctx.get('procUpdAge')?.value, 10) || null,
            gender: ctx.get('procUpdSex')?.value || 'Male',
            patient_from: ctx.get('procUpdPatientFrom')?.value || 'OPD',
            department_id: deptId,
            department_name: deptName,
            doctor_id: docId,
            doctor_name: docName,
            unit_name: ctx.get('procUpdUnit')?.value || 'Unit-1',
            billing_category: ctx.get('procUpdBillingCategory')?.value || 'Normal',
            panel_name: ctx.get('procUpdPanelName')?.value || 'MGU Hospital',
            mlc: ctx.get('procUpdMlc')?.checked ? 1 : 0,
            discount_by: ctx.get('procUpdDiscountBy')?.value || '',
            discount_remarks: ctx.get('procUpdRemarks')?.value.trim() || '',
            payment_mode: ctx.get('procUpdPaymentMode')?.value || 'Cash',
            transaction_ref_no: ctx.get('procUpdTransactionRef')?.value.trim() || '',
            subtotal_amount: gross,
            discount_amount: disc,
            discount_percent: 0,
            net_amount: net,
            paid_amount: paid,
            items: ctx.currentUpdProcedureItems
        };

        const res = await fetch(`/api/billing/procedure-receipts/${receiptId}`, {
            method: 'PUT',
            credentials: 'include',
            headers: getBillingAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(payload)
        }).then(r => r.json());

        if (!res.success) {
            showToast(res.message || 'Failed to update receipt.', 'error');
            return;
        }

        showToast(res.message || 'Receipt updated successfully!', 'success');

        await loadReceiptForUpdate(receiptId, ctx, { silent: true });
    } catch (e) {
        console.error("Submit Update Procedure Receipt Error:", e);
        showToast('Network error while updating receipt.', 'error');
    } finally {
        ctx.isSubmitting = false;
    }
}

function resetUpdateReceiptFields(ctxArg = null, { preserveSearchInputs = false } = {}) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    if (ctx.get('procUpdCurrentReceiptId')) ctx.get('procUpdCurrentReceiptId').value = '';
    if (!preserveSearchInputs) {
        if (ctx.get('procUpdPatientFrom')) ctx.get('procUpdPatientFrom').value = 'Select';
        if (ctx.get('procUpdSearchReceiptNo')) ctx.get('procUpdSearchReceiptNo').value = '';
        if (ctx.get('procUpdSearchUhid')) ctx.get('procUpdSearchUhid').value = '';
    }
    if (ctx.get('procUpdMlc')) ctx.get('procUpdMlc').checked = false;

    if (ctx.get('procUpdPtName')) ctx.get('procUpdPtName').value = '';
    if (ctx.get('procUpdGuardian')) ctx.get('procUpdGuardian').value = '';
    if (ctx.get('procUpdAge')) ctx.get('procUpdAge').value = '';
    if (ctx.get('procUpdSex')) ctx.get('procUpdSex').value = '';
    if (ctx.get('procUpdVisitDate')) ctx.get('procUpdVisitDate').value = '';
    if (ctx.get('procUpdDepartment')) ctx.get('procUpdDepartment').value = '';
    if (ctx.get('procUpdUnit')) ctx.get('procUpdUnit').value = '';

    const docSel = ctx.get('procUpdConsultant');
    if (docSel) {
        Array.from(docSel.options).filter(o => o.dataset.customDoc === '1').forEach(o => o.remove());
        if (allDoctors.length > 0) {
            populateUpdDoctorDropdown(ctx, null);
        }
        docSel.value = '';
    }

    if (ctx.get('procUpdBillDate')) ctx.get('procUpdBillDate').value = '';
    if (ctx.get('procUpdBillTime')) ctx.get('procUpdBillTime').value = '';
    if (ctx.get('procUpdDiscountBy')) ctx.get('procUpdDiscountBy').value = '';
    if (ctx.get('procUpdBillingCategory')) ctx.get('procUpdBillingCategory').value = 'Normal';
    if (ctx.get('procUpdPanelName')) ctx.get('procUpdPanelName').value = 'MGU Hospital';
    if (ctx.get('procUpdRemarks')) ctx.get('procUpdRemarks').value = '';

    if (ctx.get('procUpdSelectProcedure')) ctx.get('procUpdSelectProcedure').value = '';
    if (ctx.get('procUpdItemQty')) ctx.get('procUpdItemQty').value = '1';
    if (ctx.get('procUpdItemRate')) ctx.get('procUpdItemRate').value = '0.0';
    if (ctx.get('procUpdItemDisPct')) ctx.get('procUpdItemDisPct').value = '0.0';
    if (ctx.get('procUpdItemPayable')) ctx.get('procUpdItemPayable').value = '0.0';

    renderUpdPrevReceipts(ctx, []);
    ctx.currentUpdProcedureItems = [];
    ctx.currentUpdLoadedReceipt = null;
    renderUpdProcedureItemsTable(ctx);

    if (ctx.get('procUpdPaymentMode')) ctx.get('procUpdPaymentMode').value = 'Cash';
    if (ctx.get('procUpdTransactionRef')) {
        ctx.get('procUpdTransactionRef').style.display = 'none';
        ctx.get('procUpdTransactionRef').value = '';
    }

    if (ctx.get('procUpdTotalCharge')) ctx.get('procUpdTotalCharge').value = '0.0';
    if (ctx.get('procUpdDiscountRs')) ctx.get('procUpdDiscountRs').value = '0.0';
    if (ctx.get('procUpdNetPayable')) ctx.get('procUpdNetPayable').value = '0.0';
    if (ctx.get('procUpdPayAmount')) ctx.get('procUpdPayAmount').value = '0.0';
    if (ctx.get('procUpdBalanceAmount')) ctx.get('procUpdBalanceAmount').value = '0.0';
    if (ctx.get('procUpdPaymentStatus')) ctx.get('procUpdPaymentStatus').value = 'Paid';
}

// Clear Update Procedure Form
function clearUpdateProcedureForm(ctxArg = null, silent = false) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    ctx.lastAttemptedUpdReceiptNo = null;
    ctx.updLookupSeq = (ctx.updLookupSeq || 0) + 1;
    setUpdReceiptsTableVisibility(ctx, false);
    resetUpdateReceiptFields(ctx, { preserveSearchInputs: false });

    if (!silent) {
        showToast('Update form cleared.', 'info');
        const sq = ctx.get('procUpdSearchReceiptNo');
        if (sq) sq.focus();
    }
}

// =========================================================================
// 7. PROCEDURE-REFUND RECEIPT INSTANCE LOGIC
// =========================================================================

// Search & Load Receipt for Refund
async function searchAndLoadRefundReceipt(receiptNoToLoad = null, ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    const rNo = (receiptNoToLoad || ctx.get('procRefSearchReceiptNo')?.value || '').trim();
    if (!rNo) {
        showToast('Please enter a Receipt Number to search', 'warning');
        return;
    }

    try {
        const authHeaders = getBillingAuthHeaders();
        const res = await fetch(`/api/billing/procedure-receipts/${encodeURIComponent(rNo)}`, {
            credentials: 'include',
            headers: authHeaders
        }).then(r => r.json());

        if (!res.success || !res.receipt) {
            // Try searching partial match
            const searchRes = await fetch(`/api/billing/procedure-receipts?receipt_no=${encodeURIComponent(rNo)}&limit=1`, {
                credentials: 'include',
                headers: authHeaders
            }).then(r => r.json());

            if (searchRes.success && searchRes.receipts && searchRes.receipts.length > 0) {
                const matched = searchRes.receipts[0];
                const detailRes = await fetch(`/api/billing/procedure-receipts/${matched.id}`, {
                    credentials: 'include',
                    headers: authHeaders
                }).then(r => r.json());

                if (detailRes.success && detailRes.receipt) {
                    populateRefundForm(ctx, detailRes.receipt, detailRes.items || []);
                    return;
                }
            }
            showToast(`Receipt "${rNo}" not found.`, 'error');
            return;
        }

        populateRefundForm(ctx, res.receipt, res.items || []);
    } catch (e) {
        console.error("Search Refund Receipt Error:", e);
        showToast('Error searching receipt: ' + e.message, 'error');
    }
}

// Populate Refund Form with Loaded Receipt Details
function populateRefundForm(ctxArg, receipt, items) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    ctx.currentRefundLoadedReceipt = { receipt, items };

    // Header info
    const sq = ctx.get('procRefSearchReceiptNo');
    if (sq) sq.value = receipt.receipt_no || '';

    const pf = ctx.get('procRefPatientFrom');
    if (pf) pf.value = receipt.patient_from || 'Select';

    // Status Badge
    const badge = ctx.get('procRefReceiptStatusBadge');
    if (badge) {
        badge.style.display = 'inline-block';
        badge.textContent = receipt.status || 'Active';
        if (receipt.status === 'Paid') {
            badge.style.background = '#dcfce7';
            badge.style.color = '#15803d';
            badge.style.border = '1px solid #86efac';
        } else if (receipt.status === 'Refunded') {
            badge.style.background = '#fee2e2';
            badge.style.color = '#b91c1c';
            badge.style.border = '1px solid #fca5a5';
        } else if (receipt.status === 'Partial Refund') {
            badge.style.background = '#ffedd5';
            badge.style.color = '#c2410c';
            badge.style.border = '1px solid #fdba74';
        } else {
            badge.style.background = '#fef3c7';
            badge.style.color = '#b45309';
            badge.style.border = '1px solid #fde68a';
        }
    }

    // Patient Information Form
    if (ctx.get('procRefPtName')) ctx.get('procRefPtName').value = receipt.patient_name || '';
    if (ctx.get('procRefGuardian')) ctx.get('procRefGuardian').value = receipt.guardian_name || '--';
    if (ctx.get('procRefAge')) ctx.get('procRefAge').value = receipt.age || '--';
    if (ctx.get('procRefSex')) ctx.get('procRefSex').value = receipt.gender || '--';
    if (ctx.get('procRefVisitDate')) ctx.get('procRefVisitDate').value = receipt.receipt_date || '--';
    if (ctx.get('procRefDepartment')) ctx.get('procRefDepartment').value = receipt.department_name || '--';
    if (ctx.get('procRefUnit')) ctx.get('procRefUnit').value = receipt.unit_name || '--';
    if (ctx.get('procRefConsultant')) ctx.get('procRefConsultant').value = receipt.doctor_name || '--';
    if (ctx.get('procRefBillDate')) ctx.get('procRefBillDate').value = receipt.receipt_date || '--';
    if (ctx.get('procRefBillTime')) ctx.get('procRefBillTime').value = receipt.receipt_time || '--';
    if (ctx.get('procRefDiscountBy')) ctx.get('procRefDiscountBy').value = receipt.discount_by || '--';

    // Panel
    if (ctx.get('procRefPanelName')) ctx.get('procRefPanelName').value = receipt.panel_name || 'MGU Hospital';
    if (ctx.get('procRefBillingCategory')) ctx.get('procRefBillingCategory').value = receipt.billing_category || 'Normal';

    // Billed Items Table
    const tbody = ctx.get('procRefItemsTableBody');
    if (tbody) {
        if (!items || items.length === 0) {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:15px; color:#64748b; font-style:italic;">No procedure items on record</td></tr>`;
        } else {
            tbody.innerHTML = items.map(it => `
                <tr style="border-bottom: 1px solid #e2e8f0;">
                    <td style="padding:5px 8px; border:1px solid #e2e8f0; font-weight:600; color:#0f172a;">${sanitizeHtml(it.procedure_name || 'Hospital Procedure')}</td>
                    <td style="padding:5px 8px; border:1px solid #e2e8f0; text-align:center;">${it.quantity || 1}</td>
                    <td style="padding:5px 8px; border:1px solid #e2e8f0; text-align:right;">₹${parseFloat(it.rate || 0).toFixed(2)}</td>
                    <td style="padding:5px 8px; border:1px solid #e2e8f0; text-align:right;">${parseFloat(it.discount_percent || 0).toFixed(1)}%</td>
                    <td style="padding:5px 8px; border:1px solid #e2e8f0; text-align:right; font-weight:600; color:#1e3a8a;">₹${parseFloat(it.net_amount || 0).toFixed(2)}</td>
                </tr>
            `).join('');
        }
    }

    // Financial Cards Calculation
    const net = parseFloat(receipt.net_amount || 0);
    const paid = parseFloat(receipt.paid_amount || 0);
    const refunded = parseFloat(receipt.refund_amount || 0);
    const maxRefundable = Math.max(0, paid - refunded);

    if (ctx.get('procRefTotalCharge')) ctx.get('procRefTotalCharge').value = `₹${net.toFixed(2)}`;
    if (ctx.get('procRefPaidAmount')) ctx.get('procRefPaidAmount').value = `₹${paid.toFixed(2)}`;
    if (ctx.get('procRefPrevRefunded')) ctx.get('procRefPrevRefunded').value = `₹${refunded.toFixed(2)}`;
    if (ctx.get('procRefMaxRefundable')) ctx.get('procRefMaxRefundable').value = `₹${maxRefundable.toFixed(2)}`;
    if (ctx.get('procRefRefundAmount')) ctx.get('procRefRefundAmount').value = maxRefundable.toFixed(2);
    if (ctx.get('procRefRefundMode')) ctx.get('procRefRefundMode').value = receipt.payment_mode || 'Cash';
    if (ctx.get('procRefRemark')) ctx.get('procRefRemark').value = '';

    if (maxRefundable <= 0) {
        showToast(`Notice: Receipt is already fully refunded (Paid ₹${paid.toFixed(2)}, Refunded ₹${refunded.toFixed(2)}).`, 'warning');
    }
}

// Validate Refund Amount on Input
function validateRefundAmountInput(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx || !ctx.currentRefundLoadedReceipt || !ctx.currentRefundLoadedReceipt.receipt) return;
    const paid = parseFloat(ctx.currentRefundLoadedReceipt.receipt.paid_amount || 0);
    const refunded = parseFloat(ctx.currentRefundLoadedReceipt.receipt.refund_amount || 0);
    const maxRefundable = Math.max(0, paid - refunded);

    const input = ctx.get('procRefRefundAmount');
    if (!input) return;
    const val = parseFloat(input.value || 0);
    if (val > maxRefundable) {
        input.style.borderColor = '#dc2626';
        input.style.backgroundColor = '#fee2e2';
    } else {
        input.style.borderColor = '#ef4444';
        input.style.backgroundColor = '#ffffff';
    }
}

// Submit Procedure Refund
async function submitProcedureRefund(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    if (ctx.isSubmitting) return;

    if (!ctx.currentRefundLoadedReceipt || !ctx.currentRefundLoadedReceipt.receipt) {
        showToast('Please search and load a receipt first before requesting a refund.', 'warning');
        return;
    }

    const receipt = ctx.currentRefundLoadedReceipt.receipt;
    const paid = parseFloat(receipt.paid_amount || 0);
    const refunded = parseFloat(receipt.refund_amount || 0);
    const maxRefundable = Math.max(0, paid - refunded);

    if (maxRefundable <= 0) {
        showToast('This receipt has zero refundable balance. Already fully refunded or paid is zero.', 'error');
        return;
    }

    const refundAmt = parseFloat(ctx.get('procRefRefundAmount')?.value || 0);
    if (isNaN(refundAmt) || refundAmt <= 0) {
        showToast('Please enter a valid refund amount greater than ₹0.00', 'warning');
        ctx.get('procRefRefundAmount')?.focus();
        return;
    }

    if (refundAmt > maxRefundable + 0.001) {
        showToast(`Refund amount (₹${refundAmt.toFixed(2)}) cannot exceed Maximum Refundable amount (₹${maxRefundable.toFixed(2)})`, 'error');
        return;
    }

    const remark = (ctx.get('procRefRemark')?.value || '').trim();
    if (!remark) {
        showToast('Please enter a Remark / Justification for the refund.', 'warning');
        ctx.get('procRefRemark')?.focus();
        return;
    }

    const refundMode = ctx.get('procRefRefundMode')?.value || 'Cash';

    ctx.isSubmitting = true;
    try {
        const res = await fetch(`/api/billing/procedure-receipts/${receipt.id}/refund`, {
            method: 'POST',
            credentials: 'include',
            headers: getBillingAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
                refund_amount: refundAmt,
                refund_mode: refundMode,
                refund_reason: remark,
                created_by: 'ADMIN'
            })
        }).then(r => r.json());

        if (!res.success) {
            showToast(res.message || 'Refund failed.', 'error');
            return;
        }

        showToast(`✅ ${res.message} (Voucher No: ${res.refund_no})`, 'success');

        // Show printable voucher preview
        showProcRefundPrintModal({
            refund_no: res.refund_no,
            refund_amount: res.refund_amount,
            refund_mode: refundMode,
            refund_reason: remark,
            refund_date: res.refund_date || new Date().toISOString(),
            receipt: res.receipt || receipt,
            items: ctx.currentRefundLoadedReceipt.items || []
        });

        // Refresh receipt in the form
        await searchAndLoadRefundReceipt(receipt.receipt_no, ctx);
    } catch (e) {
        console.error("Refund submission error:", e);
        showToast('Server error processing refund: ' + e.message, 'error');
    } finally {
        ctx.isSubmitting = false;
    }
}

// Clear Refund Form
function clearProcedureRefundForm(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    ctx.currentRefundLoadedReceipt = null;

    if (ctx.get('procRefSearchReceiptNo')) ctx.get('procRefSearchReceiptNo').value = '';
    if (ctx.get('procRefPatientFrom')) ctx.get('procRefPatientFrom').value = 'Select';

    const badge = ctx.get('procRefReceiptStatusBadge');
    if (badge) badge.style.display = 'none';

    if (ctx.get('procRefPtName')) ctx.get('procRefPtName').value = '';
    if (ctx.get('procRefGuardian')) ctx.get('procRefGuardian').value = '';
    if (ctx.get('procRefAge')) ctx.get('procRefAge').value = '';
    if (ctx.get('procRefSex')) ctx.get('procRefSex').value = '';
    if (ctx.get('procRefVisitDate')) ctx.get('procRefVisitDate').value = '';
    if (ctx.get('procRefDepartment')) ctx.get('procRefDepartment').value = '';
    if (ctx.get('procRefUnit')) ctx.get('procRefUnit').value = '';
    if (ctx.get('procRefConsultant')) ctx.get('procRefConsultant').value = '';
    if (ctx.get('procRefBillDate')) ctx.get('procRefBillDate').value = '';
    if (ctx.get('procRefBillTime')) ctx.get('procRefBillTime').value = '';
    if (ctx.get('procRefDiscountBy')) ctx.get('procRefDiscountBy').value = '';

    const tbody = ctx.get('procRefItemsTableBody');
    if (tbody) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:15px; color:#64748b; font-style:italic;">No receipt loaded</td></tr>`;
    }

    if (ctx.get('procRefTotalCharge')) ctx.get('procRefTotalCharge').value = '₹0.00';
    if (ctx.get('procRefPaidAmount')) ctx.get('procRefPaidAmount').value = '₹0.00';
    if (ctx.get('procRefPrevRefunded')) ctx.get('procRefPrevRefunded').value = '₹0.00';
    if (ctx.get('procRefMaxRefundable')) ctx.get('procRefMaxRefundable').value = '₹0.00';
    if (ctx.get('procRefRefundAmount')) ctx.get('procRefRefundAmount').value = '0.00';
    if (ctx.get('procRefRefundMode')) ctx.get('procRefRefundMode').value = 'Cash';
    if (ctx.get('procRefRemark')) ctx.get('procRefRemark').value = '';

    showToast('Refund form cleared.', 'info');
}

// Refund Lookup Modal Handlers
async function openRefundLookupModal(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (ctx) currentRefundLookupTargetInstanceId = ctx.instanceId;

    const modal = document.getElementById('procRefundLookupModal');
    if (!modal) return;
    modal.style.display = 'flex';

    const q = document.getElementById('procRefLookupQuery');
    if (q) q.value = '';

    await fetchAndRenderRefundLookupReceipts('');
}

function closeRefundLookupModal() {
    const modal = document.getElementById('procRefundLookupModal');
    if (modal) modal.style.display = 'none';
}

async function fetchAndRenderRefundLookupReceipts(query) {
    const tbody = document.getElementById('procRefLookupTableBody');
    if (!tbody) return;

    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:12px; color:#1e40af;"><i class="fa-solid fa-spinner fa-spin"></i> Loading receipts...</td></tr>`;

    try {
        let url = `/api/billing/procedure-receipts?limit=50`;
        if (query && query.trim()) {
            url += `&query=${encodeURIComponent(query.trim())}`;
        }
        const res = await fetch(url, {
            credentials: 'include',
            headers: getBillingAuthHeaders()
        }).then(r => r.json());

        if (!res.success || !res.receipts || res.receipts.length === 0) {
            tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:15px; color:#64748b;">No procedure receipts found</td></tr>`;
            return;
        }

        tbody.innerHTML = res.receipts.map(rcp => {
            const net = parseFloat(rcp.net_amount || 0).toFixed(2);
            const paid = parseFloat(rcp.paid_amount || 0).toFixed(2);
            const ref = parseFloat(rcp.refund_amount || 0).toFixed(2);
            let statusColor = '#15803d';
            if (rcp.status === 'Refunded') statusColor = '#b91c1c';
            else if (rcp.status === 'Partial Refund') statusColor = '#c2410c';

            return `
                <tr style="cursor:pointer;" onclick="selectReceiptFromRefundLookup('${rcp.receipt_no}')">
                    <td style="text-align:center; padding:4px;">
                        <button type="button" class="proc-search-btn" style="padding:2px 8px; font-size:10.5px;" onclick="selectReceiptFromRefundLookup('${rcp.receipt_no}')">
                            Select
                        </button>
                    </td>
                    <td style="font-weight:700; color:#1e3a8a;">${rcp.receipt_no}</td>
                    <td>${rcp.receipt_date || ''} ${rcp.receipt_time || ''}</td>
                    <td>${rcp.uhid || '--'}</td>
                    <td style="font-weight:600;">${rcp.patient_name || '--'}</td>
                    <td>${rcp.doctor_name || '--'}</td>
                    <td style="text-align:right;">₹${net}</td>
                    <td style="text-align:right; font-weight:600; color:#15803d;">₹${paid}</td>
                    <td style="text-align:right; color:#b91c1c; font-weight:600;">₹${ref}</td>
                    <td><span style="font-weight:700; color:${statusColor}; font-size:10.5px;">${rcp.status || 'Active'}</span></td>
                </tr>
            `;
        }).join('');
    } catch (e) {
        tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:15px; color:#ef4444;">Error loading receipts: ${e.message}</td></tr>`;
    }
}

function filterRefundLookupTable() {
    const q = document.getElementById('procRefLookupQuery')?.value || '';
    fetchAndRenderRefundLookupReceipts(q);
}

function selectReceiptFromRefundLookup(receiptNo) {
    closeRefundLookupModal();
    const ctx = currentRefundLookupTargetInstanceId ? resolveContext(currentRefundLookupTargetInstanceId) : resolveContext();
    if (ctx) {
        const sq = ctx.get('procRefSearchReceiptNo');
        if (sq) sq.value = receiptNo;
        searchAndLoadRefundReceipt(receiptNo, ctx);
    }
}

// Refund Voucher Print Preview Modal
function showProcRefundPrintModal(data) {
    const modal = document.getElementById('procRefundPrintModal');
    const printArea = document.getElementById('procRefundPrintArea');
    if (!modal || !printArea) return;

    const receipt = data.receipt || {};
    const refundDateStr = formatGlobalDate(data.refund_date || new Date().toISOString());

    printArea.innerHTML = `
        <div style="border: 2px dashed #b91c1c; padding: 16px; border-radius: 6px; background: #fff;">
            <!-- Hospital Header -->
            <div style="text-align:center; border-bottom: 2px solid #b91c1c; padding-bottom: 8px; margin-bottom: 12px;">
                <h2 style="margin:0; font-size:18px; color:#1e3a8a; text-transform:uppercase;">Mahatma Gandhi University Hospital</h2>
                <div style="font-size:11px; color:#475569;">RIICO Institutional Area, Sitapura, Jaipur - 302022 | Phone: 0141-2771777</div>
                <div style="margin-top:6px; font-size:13px; font-weight:bold; background:#fee2e2; display:inline-block; padding:3px 16px; border-radius:12px; color:#b91c1c;">
                    PROCEDURE REFUND VOUCHER
                </div>
            </div>

            <!-- Voucher Details Grid -->
            <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 11.5px; border-bottom: 1px solid #cbd5e1; padding-bottom: 10px; margin-bottom: 10px;">
                <div>
                    <div><strong>Voucher No:</strong> <span style="font-family:monospace; color:#b91c1c; font-weight:700;">${data.refund_no}</span></div>
                    <div><strong>Original Receipt No:</strong> <span style="font-family:monospace; color:#1e3a8a; font-weight:700;">${receipt.receipt_no || '-'}</span></div>
                    ${buildReceiptPatientIdsHtml(receipt, { uhidFallback: '--', ipdFallback: '--' })}
                    <div><strong>Patient Name:</strong> <span style="font-weight:600;">${receipt.patient_name || '--'}</span></div>
                    <div><strong>Age / Gender:</strong> ${receipt.age || '--'} / ${receipt.gender || '--'}</div>
                </div>
                <div style="text-align:right;">
                    <div><strong>Refund Date:</strong> ${refundDateStr}</div>
                    <div><strong>Refund Mode:</strong> <span style="font-weight:600; color:#1e3a8a;">${data.refund_mode || 'Cash'}</span></div>
                    <div><strong>Department:</strong> ${receipt.department_name || '--'}</div>
                    <div><strong>Consultant:</strong> ${receipt.doctor_name || '--'}</div>
                    <div><strong>Processed By:</strong> ADMIN</div>
                </div>
            </div>

            <!-- Billed Procedure Summary Table -->
            <div style="font-size:11px; font-weight:bold; color:#1e3a8a; margin-bottom:4px;">Original Billed Procedures:</div>
            <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:12px;">
                <thead>
                    <tr style="background:#f1f5f9; border-bottom:1px solid #cbd5e1;">
                        <th style="padding:4px 6px; text-align:left;">Procedure</th>
                        <th style="padding:4px 6px; text-align:center;">Qty</th>
                        <th style="padding:4px 6px; text-align:right;">Rate</th>
                        <th style="padding:4px 6px; text-align:right;">Net (₹)</th>
                    </tr>
                </thead>
                <tbody>
                    ${(data.items || []).map(it => `
                        <tr style="border-bottom:1px solid #f1f5f9;">
                            <td style="padding:4px 6px;">${it.procedure_name || 'Hospital Procedure'}</td>
                            <td style="padding:4px 6px; text-align:center;">${it.quantity || 1}</td>
                            <td style="padding:4px 6px; text-align:right;">₹${parseFloat(it.rate || 0).toFixed(2)}</td>
                            <td style="padding:4px 6px; text-align:right;">₹${parseFloat(it.net_amount || 0).toFixed(2)}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>

            <!-- Refund Breakdown Box -->
            <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-top:10px; font-size:12px;">
                <div style="flex:1; padding-right:16px;">
                    <div style="font-size:11px; color:#475569;"><strong>Reason for Refund:</strong></div>
                    <div style="font-size:11.5px; color:#0f172a; background:#f8fafc; border:1px solid #e2e8f0; padding:6px 10px; border-radius:4px; margin-top:3px;">
                        ${sanitizeHtml(data.refund_reason || 'Patient Request / Procedure Cancelled')}
                    </div>
                </div>
                <div style="width:230px; border:1px solid #fca5a5; border-radius:4px; padding:8px; background:#fff1f2;">
                    <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:11px;">
                        <span>Original Paid Amount:</span>
                        <span>₹${parseFloat(receipt.paid_amount || 0).toFixed(2)}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:bold; color:#b91c1c; border-top:1px solid #fca5a5; padding-top:4px;">
                        <span>Refund Amount:</span>
                        <span>₹${parseFloat(data.refund_amount || 0).toFixed(2)}</span>
                    </div>
                </div>
            </div>

            <!-- Signatures -->
            <div style="display:flex; justify-content:space-between; margin-top:32px; font-size:11px; color:#475569; padding-top:10px; border-top:1px dashed #cbd5e1;">
                <div style="border-top:1px solid #94a3b8; width:150px; text-align:center; padding-top:3px;">Patient / Receiver Signature</div>
                <div style="border-top:1px solid #94a3b8; width:150px; text-align:center; padding-top:3px;">Authorized Cashier Signature</div>
            </div>
        </div>
    `;

    modal.style.display = 'flex';
}

function closeProcRefundPrintModal() {
    const modal = document.getElementById('procRefundPrintModal');
    if (modal) modal.style.display = 'none';
}

function printProcRefundVoucher() {
    const printArea = document.getElementById('procRefundPrintArea');
    if (!printArea) return;
    const printWin = window.open('', '_blank', 'width=800,height=600');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Procedure Refund Voucher</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; margin: 20px; }
                table { width: 100%; border-collapse: collapse; }
                th, td { padding: 4px; font-size: 11px; }
            </style>
        </head>
        <body>
            ${printArea.innerHTML}
        </body>
        </html>
    `);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
        printWin.print();
        printWin.close();
    }, 400);
}

// =========================================================================
// 8. PROCEDURE ADVICE — ORDERS INSTANCE LOGIC
// =========================================================================

// Reset Procedure Advice Filters
function resetProcedureAdviceFilters(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    const searchInput = ctx.get('adviceSearchQuery');
    if (searchInput) searchInput.value = '';

    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const fromStr = sevenDaysAgo.toISOString().split('T')[0];
    const today = getHospitalTodayIsoDate();
    const fromEl = ctx.get('adviceFromDate');
    const toEl = ctx.get('adviceToDate');
    if (fromEl) fromEl.value = fromStr;
    if (toEl) toEl.value = today;

    const ptType = ctx.get('advicePatientType');
    if (ptType) ptType.value = 'All';

    const ordSource = ctx.get('adviceOrderSource');
    if (ordSource) ordSource.value = 'All';

    const billStatus = ctx.get('adviceBillingStatus');
    if (billStatus) billStatus.value = 'Pending Billing';

    loadProcedureAdvices(ctx);
}

// Load Procedure Advice Orders from API
async function loadProcedureAdvices(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    const tbody = ctx.get('adviceTableBody');
    if (!tbody) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="16" style="text-align:center; padding:30px; color:#64748b;">
                <i class="fa-solid fa-spinner fa-spin" style="font-size:20px; color:#1e3a8a; display:block; margin-bottom:8px;"></i>
                Loading procedure advice orders from Doctor and Nursing modules...
            </td>
        </tr>
    `;

    const search = (ctx.get('adviceSearchQuery')?.value || '').trim();
    const startDate = ctx.get('adviceFromDate')?.value || '';
    const endDate = ctx.get('adviceToDate')?.value || '';
    const patientType = ctx.get('advicePatientType')?.value || 'All';
    const orderSource = ctx.get('adviceOrderSource')?.value || 'All';
    const billingStatus = ctx.get('adviceBillingStatus')?.value || 'Pending Billing';

    let url = `/api/billing/procedure-advices?1=1`;
    if (search) url += `&search=${encodeURIComponent(search)}`;
    if (startDate) url += `&startDate=${encodeURIComponent(startDate)}`;
    if (endDate) url += `&endDate=${encodeURIComponent(endDate)}`;
    if (patientType && patientType !== 'All') url += `&patient_type=${encodeURIComponent(patientType)}`;
    if (orderSource && orderSource !== 'All') url += `&order_source=${encodeURIComponent(orderSource)}`;
    if (billingStatus && billingStatus !== 'All') url += `&billing_status=${encodeURIComponent(billingStatus)}`;

    try {
        const res = await fetch(url, {
            credentials: 'include',
            headers: getBillingAuthHeaders()
        });

        let data;
        try {
            data = await res.json();
        } catch (jsonErr) {
            console.error("Failed to parse JSON response:", jsonErr);
            tbody.innerHTML = `<tr><td colspan="16" style="text-align:center; color:#dc2626; padding:25px;"><i class="fa-solid fa-triangle-exclamation" style="margin-right:6px;"></i> Server returned an invalid response (HTTP ${res.status}). Please verify server status.</td></tr>`;
            return;
        }

        if (!res.ok || !data.success) {
            const errMsg = data?.message || `HTTP ${res.status}: Failed to load procedure advices.`;
            tbody.innerHTML = `<tr><td colspan="16" style="text-align:center; color:#dc2626; padding:25px;"><i class="fa-solid fa-circle-exclamation" style="margin-right:6px;"></i> ${sanitizeHtml(errMsg)}</td></tr>`;
            return;
        }

        const stats = data.stats || {};
        const totalStat = ctx.get('statAdviceTotal');
        const docStat = ctx.get('statAdviceDoctor');
        const nurseStat = ctx.get('statAdviceNursing');
        const pendStat = ctx.get('statAdvicePending');
        const billedStat = ctx.get('statAdviceBilled');

        if (totalStat) totalStat.innerText = stats.total !== undefined ? stats.total : (data.total || 0);
        if (docStat) docStat.innerText = stats.doctor || 0;
        if (nurseStat) nurseStat.innerText = stats.nursing || 0;
        if (pendStat) pendStat.innerText = stats.pending || 0;
        if (billedStat) billedStat.innerText = stats.billed || 0;

        const advices = data.advices || [];
        ctx.cachedProcedureAdvices = {};

        if (advices.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="16" style="text-align:center; padding:40px 20px; color:#64748b;">
                        <i class="fa-solid fa-clipboard-check" style="font-size:28px; color:#94a3b8; display:block; margin-bottom:8px;"></i>
                        No procedure orders found for the selected criteria.
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = advices.map((ord, idx) => {
            ctx.cachedProcedureAdvices[ord.id] = ord;
            cachedProcedureAdvices[ord.id] = ord;

            const orderDateStr = formatGlobalDate(ord.order_date || '');
            const orderTimeStr = ord.order_time ? `<div style="font-size:10px; color:#64748b;">${sanitizeHtml(ord.order_time)}</div>` : '';
            const encounterType = ord.encounter_type || (ord.ipd_number ? 'IPD' : 'OPD');
            const typeBadge = encounterType === 'IPD'
                ? `<span style="background:#f3e8ff; color:#7e22ce; padding:2px 6px; border-radius:3px; font-weight:700; font-size:10.5px;">IPD</span>`
                : `<span style="background:#e0f2fe; color:#0369a1; padding:2px 6px; border-radius:3px; font-weight:700; font-size:10.5px;">OPD</span>`;

            const sourceBadge = ord.order_source === 'Nursing'
                ? `<span style="background:#e0f2fe; color:#0284c7; padding:2px 7px; border-radius:4px; font-weight:600; font-size:10.5px; display:inline-flex; align-items:center; gap:3px;"><i class="fa-solid fa-user-nurse"></i> Nursing</span>`
                : `<span style="background:#ede9fe; color:#7c3aed; padding:2px 7px; border-radius:4px; font-weight:600; font-size:10.5px; display:inline-flex; align-items:center; gap:3px;"><i class="fa-solid fa-user-doctor"></i> Doctor</span>`;

            let statusBadge = '';
            if (ord.billing_status === 'Billed') {
                statusBadge = `<span style="background:#dcfce7; color:#15803d; padding:2px 7px; border-radius:4px; font-weight:600; font-size:10.5px; display:inline-flex; align-items:center; gap:3px;"><i class="fa-solid fa-circle-check"></i> Billed</span>`;
            } else if (ord.billing_status === 'Partially Billed') {
                statusBadge = `<span style="background:#fed7aa; color:#9a3412; padding:2px 7px; border-radius:4px; font-weight:600; font-size:10.5px; display:inline-flex; align-items:center; gap:3px;"><i class="fa-solid fa-hourglass-half"></i> Partial</span>`;
            } else {
                statusBadge = `<span style="background:#fef3c7; color:#b45309; padding:2px 7px; border-radius:4px; font-weight:600; font-size:10.5px; display:inline-flex; align-items:center; gap:3px;"><i class="fa-solid fa-clock"></i> Pending</span>`;
            }

            const wardBed = (ord.ward || ord.bed_number)
                ? `${sanitizeHtml(ord.ward || '')} / ${sanitizeHtml(ord.bed_number || '')}`
                : `<span style="color:#94a3b8;">-</span>`;

            // Procedure display
            const procs = ord.procedures || [];
            let procDisplay = '';
            if (procs.length === 1) {
                procDisplay = `<div style="font-weight:600; color:#0f172a;" title="${sanitizeHtml(procs[0].test_name)}">${sanitizeHtml(procs[0].test_name)}</div>`;
            } else if (procs.length > 1) {
                procDisplay = `
                    <div style="display:flex; align-items:center; gap:5px;">
                        <span style="font-weight:600; color:#0f172a;" title="${sanitizeHtml(ord.procedure_names)}">${sanitizeHtml(procs[0].test_name)}</span>
                        <button type="button" onclick="viewAdviceDetails(${ord.id})" title="View all ${procs.length} procedures" style="background:#dbeafe; color:#1e40af; border:1px solid #bfdbfe; border-radius:10px; padding:1px 6px; font-size:10px; font-weight:700; cursor:pointer;">
                            +${procs.length - 1} more
                        </button>
                    </div>
                `;
            } else {
                procDisplay = `<div style="color:#94a3b8;">No procedures</div>`;
            }

            // Action button
            let actionBtn = '';
            if (ord.billing_status === 'Billed') {
                actionBtn = `
                    <button type="button" class="proc-btn" style="background:#f1f5f9; color:#1e293b; border:1px solid #cbd5e1; padding:3px 8px; font-size:10.5px; cursor:pointer; border-radius:3px; display:inline-flex; align-items:center; gap:4px;" onclick="viewBilledReceipt('${sanitizeHtml(ord.linked_bill_number || '')}')" title="View Generated Bill">
                        <i class="fa-solid fa-receipt" style="color:#1e3a8a;"></i> ${sanitizeHtml(ord.linked_bill_number || 'View Bill')}
                    </button>
                `;
            } else {
                actionBtn = `
                    <div style="display:flex; align-items:center; justify-content:center; gap:4px;">
                        <button type="button" class="proc-btn" style="background:linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%); color:#ffffff; border:none; padding:3px 9px; font-size:11px; font-weight:600; cursor:pointer; border-radius:3px; box-shadow:0 1px 2px rgba(0,0,0,0.1); display:inline-flex; align-items:center; gap:4px;" onclick="billProcedureAdvice(${ord.id})" title="Bill this procedure order">
                            <i class="fa-solid fa-file-invoice-dollar"></i> Bill Procedure
                        </button>
                        ${procs.length > 1 ? `<button type="button" onclick="viewAdviceDetails(${ord.id})" title="View order item details" style="background:none; border:none; color:#1e3a8a; cursor:pointer; font-size:13px; padding:0 2px;"><i class="fa-solid fa-circle-info"></i></button>` : ''}
                    </div>
                `;
            }

            return `
                <tr style="border-bottom:1px solid #e2e8f0;">
                    <td style="padding:5px 6px; text-align:center; color:#64748b;">${idx + 1}</td>
                    <td style="padding:5px 6px; font-size:11px; white-space:nowrap;">
                        <div style="font-weight:600; color:#1e293b;">${orderDateStr}</div>
                        ${orderTimeStr}
                    </td>
                    <td style="padding:5px 6px; font-weight:600; color:#1e3a8a; white-space:nowrap;">
                        ${sanitizeHtml(ord.order_number)}
                    </td>
                    <td style="padding:5px 6px; font-weight:600; color:#0f172a; white-space:nowrap;">
                        ${sanitizeHtml(ord.patient_name || '-')}
                    </td>
                    <td style="padding:5px 6px; color:#475569; font-weight:500; white-space:nowrap;">
                        ${sanitizeHtml(ord.uhid || '-')}
                    </td>
                    <td style="padding:5px 6px; font-weight:500; color:#475569; white-space:nowrap;">
                        ${sanitizeHtml(ord.ipd_number || ord.opd_number || '-')}
                    </td>
                    <td style="padding:5px 6px; text-align:center;">
                        ${typeBadge}
                    </td>
                    <td style="padding:5px 6px; color:#334155; white-space:nowrap;">
                        ${sanitizeHtml(ord.department_name || '-')}
                    </td>
                    <td style="padding:5px 6px; font-size:11px; color:#475569; white-space:nowrap;">
                        ${wardBed}
                    </td>
                    <td style="padding:5px 6px; color:#1e293b; white-space:nowrap;" title="${sanitizeHtml(ord.doctor_name || ord.created_by || '')}">
                        ${sanitizeHtml(ord.doctor_name || ord.created_by || '-')}
                    </td>
                    <td style="padding:5px 6px; min-width:130px;">
                        ${procDisplay}
                    </td>
                    <td style="padding:5px 6px; font-size:11px; color:#475569; font-family:monospace; white-space:nowrap;">
                        ${sanitizeHtml(ord.procedure_codes || '-')}
                    </td>
                    <td style="padding:5px 6px; text-align:right; font-weight:700; color:#15803d; white-space:nowrap;">
                        ₹${parseFloat(ord.procedure_total_charge || ord.procedure_total_amount || 0).toFixed(2)}
                    </td>
                    <td style="padding:5px 6px; text-align:center; white-space:nowrap;">
                        ${sourceBadge}
                    </td>
                    <td style="padding:5px 6px; text-align:center; white-space:nowrap;">
                        ${statusBadge}
                    </td>
                    <td style="padding:5px 6px; text-align:center; white-space:nowrap;">
                        ${actionBtn}
                    </td>
                </tr>
            `;
        }).join('');
    } catch (e) {
        console.error("Error loading procedure advices:", e);
        tbody.innerHTML = `<tr><td colspan="16" style="text-align:center; color:#dc2626; padding:25px;"><i class="fa-solid fa-triangle-exclamation" style="margin-right:6px;"></i> Failed to reach server (${sanitizeHtml(e.message || 'Network error')}). Please check server connection.</td></tr>`;
    }
}

// Open Procedure Receipt and populate patient & advised procedures from order into a NEW Receipt window
async function billProcedureAdvice(orderId) {
    const ord = cachedProcedureAdvices[orderId];
    if (!ord) {
        showToast('Procedure order record not found. Please refresh.', 'warning');
        return;
    }

    if (ord.billing_status === 'Billed') {
        showToast(`Order ${ord.order_number} has already been billed under ${ord.linked_bill_number || 'receipt'}.`, 'warning');
        return;
    }

    // 1. Open a brand-new independent New Receipt window
    const newCtx = await createBillingWindow('new');
    if (!newCtx) return;

    // 2. Clear existing entries on the form
    newCtx.currentProcedureItems = [];
    newCtx.currentPatientProfile = null;
    newCtx.currentAdviceOrder = {
        order_id: ord.id,
        order_number: ord.order_number,
        item_ids: []
    };

    // 3. Set Patient From & Encounter details
    const encType = (ord.encounter_type || (ord.ipd_number ? 'IPD' : 'OPD')).toUpperCase();
    const patientFromEl = newCtx.get('procPatientFrom');
    if (patientFromEl) {
        if (encType.includes('IPD')) patientFromEl.value = 'IPD';
        else if (encType.includes('EMERG')) patientFromEl.value = 'Emergency';
        else patientFromEl.value = 'OPD';
    }
    syncProcPatientTypeIndicator(newCtx);

    const searchBox = newCtx.get('procSearchQuery');
    if (searchBox) searchBox.value = ord.uhid || ord.opd_number || ord.ipd_number || '';

    // 4. Fill Cyan Patient Table Row
    const visitDateStr = formatGlobalDate(ord.order_date || new Date().toISOString());
    const setInner = (id, val) => { const el = newCtx.get(id); if (el) el.innerText = val || '-'; };
    setInner('piDate', visitDateStr);
    setInner('piCrNo', ord.uhid || ord.opd_number || ord.ipd_number || '-');
    setInner('piName', ord.patient_name || '-');
    setInner('piType', ord.patient_type || (ord.encounter_type || 'General'));
    setInner('piSource', ord.encounter_type === 'IPD' ? 'IPD' : 'OPD');
    setInner('piAge', ord.age || '-');
    setInner('piSex', ord.gender || '-');
    setInner('piCo', ord.guardian_name || '-');
    setInner('piAddress', ord.address || '-');
    setInner('piDept', ord.department_name || '-');
    setInner('piUnit', 'Unit-1');
    setInner('piConsultant', ord.doctor_name || '-');
    setProcPatientSummaryVisibility(newCtx, true);

    // 5. Fill Middle Column - Previous Visit Information Form
    const setVal = (id, val) => { const el = newCtx.get(id); if (el) el.value = val !== null && val !== undefined ? val : ''; };
    setVal('procPtName', ord.patient_name || '');
    setVal('procGuardian', ord.guardian_name || '');
    setVal('procAge', ord.age || '');
    if (ord.gender) {
        const g = ord.gender.toLowerCase();
        setVal('procSex', g.startsWith('f') ? 'Female' : 'Male');
    }
    setVal('procVisitDate', visitDateStr);
    setVal('procMobileNo', ord.mobile_no || ord.phone || '');
    setVal('procUnit', ord.unit_name || 'Unit-1');

    // Select Department
    if (ord.department_id) {
        setVal('procDepartment', ord.department_id);
        populateDoctorDropdown(newCtx, ord.department_id);
    } else if (ord.department_name) {
        const deptSel = newCtx.get('procDepartment');
        if (deptSel) {
            for (let i = 0; i < deptSel.options.length; i++) {
                if (deptSel.options[i].text.toLowerCase() === ord.department_name.toLowerCase()) {
                    deptSel.selectedIndex = i;
                    populateDoctorDropdown(newCtx, deptSel.value);
                    break;
                }
            }
        }
    }

    // Select Doctor / Consultant
    if (ord.doctor_id) {
        setVal('procConsultant', ord.doctor_id);
    } else if (ord.doctor_name) {
        const docSel = newCtx.get('procConsultant');
        if (docSel) {
            for (let i = 0; i < docSel.options.length; i++) {
                if (docSel.options[i].text.toLowerCase().includes(ord.doctor_name.toLowerCase())) {
                    docSel.selectedIndex = i;
                    break;
                }
            }
        }
    }

    newCtx.currentPatientProfile = {
        uhid: ord.uhid,
        opd_number: ord.opd_number,
        ipd_number: ord.ipd_number,
        patient_name: ord.patient_name,
        guardian_name: ord.guardian_name,
        age: ord.age,
        gender: ord.gender,
        department_id: ord.department_id,
        department_name: ord.department_name,
        doctor_id: ord.doctor_id,
        doctor_name: ord.doctor_name
    };

    // 6. Populate Advised Procedures into newCtx.currentProcedureItems
    await loadProcedureMasters();

    const procs = ord.procedures || [];
    for (const item of procs) {
        if (item.billing_status === 'Billed') continue;

        newCtx.currentAdviceOrder.item_ids.push(item.id);

        let masterMatch = null;
        if (item.test_id) {
            masterMatch = allProcedures.find(p => String(p.id) === String(item.test_id));
        }
        if (!masterMatch && item.test_code) {
            masterMatch = allProcedures.find(p => p.procedure_code && p.procedure_code.toLowerCase() === item.test_code.toLowerCase());
        }
        if (!masterMatch && item.test_name) {
            masterMatch = allProcedures.find(p => p.procedure_name && p.procedure_name.toLowerCase() === item.test_name.toLowerCase());
        }

        const procId = masterMatch ? masterMatch.id : (item.test_id || null);
        const procCode = masterMatch ? (masterMatch.procedure_code || '') : (item.test_code || '');
        const procName = masterMatch ? masterMatch.procedure_name : (item.test_name || 'Hospital Procedure');
        const rate = masterMatch ? parseFloat(masterMatch.rate) : parseFloat(item.rate || 0);
        const qty = 1;
        const gross = rate * qty;

        newCtx.currentProcedureItems.push({
            procedure_id: procId,
            procedure_code: procCode,
            procedure_name: procName,
            rate: rate,
            quantity: qty,
            amount: gross,
            discount_percent: 0,
            discount_amount: 0,
            net_amount: gross
        });
    }

    renderProcedureItemsTable(newCtx);
    recalcReceiptTotals(newCtx);

    showToast(`Loaded Procedure Advice #${ord.order_number} for ${ord.patient_name || 'Patient'}.`, 'success');
}

// View Procedure Advice Item Details Modal
function viewAdviceDetails(orderId) {
    const ord = cachedProcedureAdvices[orderId];
    if (!ord) return;

    const modal = document.getElementById('procedureAdviceDetailModal');
    const modalBody = document.getElementById('adviceDetailModalBody');
    if (!modal || !modalBody) return;

    const procs = ord.procedures || [];
    modalBody.innerHTML = `
        <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:10px 12px; margin-bottom:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                <span style="font-size:13px; font-weight:700; color:#1e3a8a;">
                    <i class="fa-solid fa-file-lines"></i> Order #${sanitizeHtml(ord.order_number)}
                </span>
                <span style="font-size:11px; color:#64748b;">
                    ${formatGlobalDate(ord.order_date)} ${sanitizeHtml(ord.order_time || '')}
                </span>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:6px; font-size:11.5px;">
                <div><span style="color:#64748b;">Patient:</span> <strong>${sanitizeHtml(ord.patient_name)}</strong></div>
                <div><span style="color:#64748b;">UHID:</span> <strong>${sanitizeHtml(ord.uhid || '-')}</strong></div>
                <div><span style="color:#64748b;">Type:</span> <strong>${sanitizeHtml(ord.encounter_type || '-')}</strong> (${sanitizeHtml(ord.ipd_number || ord.opd_number || '-')})</div>
                <div><span style="color:#64748b;">Department:</span> <strong>${sanitizeHtml(ord.department_name || '-')}</strong></div>
                <div><span style="color:#64748b;">Ordered By:</span> <strong>${sanitizeHtml(ord.doctor_name || ord.created_by || '-')}</strong></div>
                <div><span style="color:#64748b;">Source:</span> <strong>${sanitizeHtml(ord.order_source || '-')}</strong></div>
            </div>
            ${ord.clinical_notes ? `<div style="margin-top:6px; font-size:11px; color:#475569; background:#fff; padding:4px 8px; border-radius:4px; border:1px solid #e2e8f0;"><strong>Notes:</strong> ${sanitizeHtml(ord.clinical_notes)}</div>` : ''}
        </div>

        <table style="width:100%; border-collapse:collapse; font-size:11.5px; border:1px solid #cbd5e1;">
            <thead>
                <tr style="background:#1e3a8a; color:#fff;">
                    <th style="padding:6px 8px; text-align:center; width:30px;">#</th>
                    <th style="padding:6px 8px; text-align:left;">Procedure Name</th>
                    <th style="padding:6px 8px; text-align:left; width:80px;">Code</th>
                    <th style="padding:6px 8px; text-align:right; width:80px;">Tariff Rate</th>
                    <th style="padding:6px 8px; text-align:center; width:90px;">Billing Status</th>
                    <th style="padding:6px 8px; text-align:left;">Instructions / Remarks</th>
                </tr>
            </thead>
            <tbody>
                ${procs.map((p, i) => `
                    <tr style="border-bottom:1px solid #e2e8f0; background:${i % 2 === 0 ? '#fff' : '#f8fafc'};">
                        <td style="padding:6px 8px; text-align:center; color:#64748b;">${i + 1}</td>
                        <td style="padding:6px 8px; font-weight:600; color:#0f172a;">${sanitizeHtml(p.test_name)}</td>
                        <td style="padding:6px 8px; font-family:monospace; color:#475569;">${sanitizeHtml(p.test_code || '-')}</td>
                        <td style="padding:6px 8px; text-align:right; font-weight:700; color:#15803d;">₹${parseFloat(p.rate || 0).toFixed(2)}</td>
                        <td style="padding:6px 8px; text-align:center;">
                            <span style="font-size:10.5px; font-weight:600; padding:2px 6px; border-radius:3px; background:${p.billing_status === 'Billed' ? '#dcfce7' : '#fef3c7'}; color:${p.billing_status === 'Billed' ? '#15803d' : '#b45309'};">
                                ${p.billing_status === 'Billed' ? 'Billed' : 'Pending'}
                            </span>
                        </td>
                        <td style="padding:6px 8px; color:#475569; font-size:11px;">${sanitizeHtml(p.instructions || '-')}</td>
                    </tr>
                `).join('')}
            </tbody>
            <tfoot>
                <tr style="background:#f1f5f9; font-weight:700;">
                    <td colspan="3" style="padding:6px 8px; text-align:right;">Total Tariff:</td>
                    <td style="padding:6px 8px; text-align:right; color:#15803d;">₹${parseFloat(ord.procedure_total_charge || ord.procedure_total_amount || 0).toFixed(2)}</td>
                    <td colspan="2"></td>
                </tr>
            </tfoot>
        </table>

        <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:14px;">
            ${ord.billing_status !== 'Billed' ? `
                <button type="button" class="proc-btn proc-btn-save" style="padding:6px 14px;" onclick="closeAdviceDetailModal(); billProcedureAdvice(${ord.id});">
                    <i class="fa-solid fa-file-invoice-dollar"></i> Bill This Order
                </button>
            ` : ''}
            <button type="button" class="proc-btn proc-btn-close" style="padding:6px 14px;" onclick="closeAdviceDetailModal()">
                Close
            </button>
        </div>
    `;

    modal.style.display = 'flex';
}

function closeAdviceDetailModal() {
    const modal = document.getElementById('procedureAdviceDetailModal');
    if (modal) modal.style.display = 'none';
}

// View Billed Receipt in Print Preview Modal
async function viewBilledReceipt(receiptNo) {
    if (!receiptNo) {
        showToast('Receipt reference not available.', 'info');
        return;
    }
    try {
        const res = await fetch(`/api/billing/procedure-receipts/${encodeURIComponent(receiptNo)}`, {
            credentials: 'include',
            headers: getBillingAuthHeaders()
        }).then(r => r.json());
        if (res.success && res.receipt) {
            const r = res.receipt;
            const items = (res.items || []).map(it => ({
                procedure_name: it.procedure_name,
                procedure_code: it.procedure_code,
                rate: parseFloat(it.rate || 0),
                quantity: parseInt(it.quantity || 1, 10),
                discount_amount: parseFloat(it.discount_amount || 0),
                net_amount: parseFloat(it.net_amount || 0)
            }));
            const printData = {
                patient_name: r.patient_name,
                age: r.age,
                gender: r.gender,
                uhid: r.uhid,
                patient_from: r.patient_from || 'OPD',
                ipd_number: r.ipd_number || null,
                registration_no: r.registration_no || null,
                department_name: r.department_name,
                doctor_name: r.doctor_name,
                panel_name: r.panel_name || 'MGU Hospital',
                billing_category: r.billing_category || 'Normal',
                payment_mode: r.payment_mode || 'Cash',
                mlc: r.mlc,
                subtotal_amount: parseFloat(r.subtotal_amount || 0),
                discount_amount: parseFloat(r.discount_amount || 0),
                net_amount: parseFloat(r.net_amount || 0),
                paid_amount: parseFloat(r.paid_amount || 0),
                items: items
            };
            openProcPrintModal(r.id, r.receipt_no, printData);
        } else {
            showToast(`Could not load receipt ${receiptNo}`, 'warning');
        }
    } catch (e) {
        console.error("View billed receipt error:", e);
        showToast('Error loading receipt details.', 'error');
    }
}

// =========================================================================
// 7.B INVESTIGATION ADVICE — INTEGRATION WITH DOCTOR & NURSING ORDERS
// =========================================================================

async function populateInvAdviceDepartments(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const deptSel = ctx.get('invAdviceDepartment');
    if (!deptSel) return;

    if (!Array.isArray(allDepartments) || allDepartments.length === 0) {
        try {
            const res = await fetch('/api/billing/departments', { credentials: 'include', headers: getBillingAuthHeaders() });
            const data = await res.json();
            if (data.success && Array.isArray(data.departments)) {
                allDepartments = data.departments;
            }
        } catch (e) { }
    }

    // Preserve current selection
    const currVal = deptSel.value || 'All';
    deptSel.innerHTML = '<option value="All">All Departments</option>';

    if (Array.isArray(allDepartments) && allDepartments.length > 0) {
        allDepartments.forEach(dept => {
            const opt = document.createElement('option');
            opt.value = dept.id || dept.name;
            opt.textContent = dept.name;
            deptSel.appendChild(opt);
        });
        deptSel.value = currVal;
    }
}

async function loadInvestigationAdvices(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    const tbody = ctx.get('invAdviceTableBody');
    if (!tbody) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="14" style="text-align:center; padding:30px; color:#64748b;">
                <i class="fa-solid fa-spinner fa-spin" style="font-size:20px; color:#1e3a8a; display:block; margin-bottom:8px;"></i>
                Loading investigation advice orders from Doctor and Nursing modules...
            </td>
        </tr>
    `;

    const search = (ctx.get('invAdviceSearchQuery')?.value || '').trim();
    const startDate = ctx.get('invAdviceFromDate')?.value || '';
    const endDate = ctx.get('invAdviceToDate')?.value || '';
    const patientType = ctx.get('invAdvicePatientType')?.value || 'All';
    const deptId = ctx.get('invAdviceDepartment')?.value || 'All';
    const orderSource = ctx.get('invAdviceOrderSource')?.value || 'All';
    const billingStatus = ctx.get('invAdviceBillingStatus')?.value || 'Pending Billing';

    let url = `/api/billing/investigation-advices?1=1`;
    if (search) url += `&search=${encodeURIComponent(search)}`;
    if (startDate) url += `&startDate=${encodeURIComponent(startDate)}`;
    if (endDate) url += `&endDate=${encodeURIComponent(endDate)}`;
    if (patientType && patientType !== 'All') url += `&patient_type=${encodeURIComponent(patientType)}`;
    if (deptId && deptId !== 'All') url += `&department_id=${encodeURIComponent(deptId)}`;
    if (orderSource && orderSource !== 'All') url += `&order_source=${encodeURIComponent(orderSource)}`;
    if (billingStatus && billingStatus !== 'All') url += `&billing_status=${encodeURIComponent(billingStatus)}`;

    try {
        let res = await fetch(url, {
            credentials: 'include',
            headers: getBillingAuthHeaders()
        });

        // Endpoint resilience: if /investigation-advices returns 404, fall back to /investigation-orders?action=advices
        if (res.status === 404) {
            const fallbackUrl = url.replace('/investigation-advices', '/investigation-orders') + '&action=advices';
            const fallbackRes = await fetch(fallbackUrl, {
                credentials: 'include',
                headers: getBillingAuthHeaders()
            });
            if (fallbackRes.ok) {
                res = fallbackRes;
            }
        }

        let data;
        try {
            data = await res.json();
        } catch (jsonErr) {
            console.error("Failed to parse JSON response:", jsonErr);
            tbody.innerHTML = `<tr><td colspan="14" style="text-align:center; color:#dc2626; padding:25px;"><i class="fa-solid fa-triangle-exclamation" style="margin-right:6px;"></i> Server returned an invalid response (HTTP ${res.status}).</td></tr>`;
            return;
        }

        if (!res.ok || !data.success) {
            const errMsg = data?.message || `HTTP ${res.status}: Failed to load investigation advices.`;
            tbody.innerHTML = `<tr><td colspan="14" style="text-align:center; color:#dc2626; padding:25px;"><i class="fa-solid fa-circle-exclamation" style="margin-right:6px;"></i> ${sanitizeHtml(errMsg)}</td></tr>`;
            return;
        }

        const stats = data.stats || {};
        const totalStat = ctx.get('statInvAdviceTotal');
        const docStat = ctx.get('statInvAdviceDoctor');
        const nurseStat = ctx.get('statInvAdviceNursing');
        const pendStat = ctx.get('statInvAdvicePending');
        const billedStat = ctx.get('statInvAdviceBilled');

        if (totalStat) totalStat.innerText = stats.total !== undefined ? stats.total : (data.total || 0);
        if (docStat) docStat.innerText = stats.doctor || 0;
        if (nurseStat) nurseStat.innerText = stats.nursing || 0;
        if (pendStat) pendStat.innerText = stats.pending || 0;
        if (billedStat) billedStat.innerText = stats.billed || 0;

        const advices = data.advices || [];
        ctx.cachedInvestigationAdvices = {};

        if (advices.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="14" style="text-align:center; padding:40px 20px; color:#64748b;">
                        <i class="fa-solid fa-clipboard-check" style="font-size:28px; color:#94a3b8; display:block; margin-bottom:8px;"></i>
                        No investigation orders found for the selected criteria.
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = advices.map((ord, idx) => {
            ctx.cachedInvestigationAdvices[ord.id] = ord;
            cachedInvestigationAdvices[ord.id] = ord;

            const orderDateStr = formatGlobalDate(ord.order_date || '');
            const orderTimeStr = ord.order_time ? `<div style="font-size:10px; color:#64748b;">${sanitizeHtml(ord.order_time)}</div>` : '';
            const encounterType = ord.encounter_type || (ord.ipd_number ? 'IPD' : 'OPD');
            const typeBadge = encounterType === 'IPD'
                ? `<span style="background:#f3e8ff; color:#7e22ce; padding:2px 6px; border-radius:3px; font-weight:700; font-size:10.5px;">IPD</span>`
                : `<span style="background:#e0f2fe; color:#0369a1; padding:2px 6px; border-radius:3px; font-weight:700; font-size:10.5px;">OPD</span>`;

            const sourceBadge = ord.order_source === 'Nursing'
                ? `<span style="background:#e0f2fe; color:#0284c7; padding:2px 7px; border-radius:4px; font-weight:600; font-size:10.5px; display:inline-flex; align-items:center; gap:3px;"><i class="fa-solid fa-user-nurse"></i> Nursing</span>`
                : `<span style="background:#ede9fe; color:#7c3aed; padding:2px 7px; border-radius:4px; font-weight:600; font-size:10.5px; display:inline-flex; align-items:center; gap:3px;"><i class="fa-solid fa-user-doctor"></i> Doctor</span>`;

            let orderStatusBadge = '';
            if (ord.status === 'Cancelled') {
                orderStatusBadge = `<span style="background:#fee2e2; color:#b91c1c; padding:2px 6px; border-radius:3px; font-weight:600; font-size:10.5px;">Cancelled</span>`;
            } else if (ord.status === 'Billed') {
                orderStatusBadge = `<span style="background:#dcfce7; color:#15803d; padding:2px 6px; border-radius:3px; font-weight:600; font-size:10.5px;">Completed</span>`;
            } else {
                orderStatusBadge = `<span style="background:#f1f5f9; color:#475569; padding:2px 6px; border-radius:3px; font-weight:600; font-size:10.5px;">${sanitizeHtml(ord.status || 'Ordered')}</span>`;
            }

            let billingStatusBadge = '';
            if (ord.billing_status === 'Billed') {
                billingStatusBadge = `<span style="background:#dcfce7; color:#15803d; padding:2px 7px; border-radius:4px; font-weight:600; font-size:10.5px; display:inline-flex; align-items:center; gap:3px;"><i class="fa-solid fa-circle-check"></i> Billed</span>`;
            } else if (ord.billing_status === 'Partially Billed') {
                billingStatusBadge = `<span style="background:#fed7aa; color:#9a3412; padding:2px 7px; border-radius:4px; font-weight:600; font-size:10.5px; display:inline-flex; align-items:center; gap:3px;"><i class="fa-solid fa-hourglass-half"></i> Partial</span>`;
            } else {
                billingStatusBadge = `<span style="background:#fef3c7; color:#b45309; padding:2px 7px; border-radius:4px; font-weight:600; font-size:10.5px; display:inline-flex; align-items:center; gap:3px;"><i class="fa-solid fa-clock"></i> Pending</span>`;
            }

            const wardBed = (ord.ward || ord.bed_number)
                ? `${sanitizeHtml(ord.ward || '')} / ${sanitizeHtml(ord.bed_number || '')}`
                : `<span style="color:#94a3b8;">-</span>`;

            // Investigation display
            const invs = ord.investigations || [];
            let invDisplay = '';
            if (invs.length === 1) {
                invDisplay = `<div style="font-weight:600; color:#0f172a;" title="${sanitizeHtml(invs[0].test_name)}">${sanitizeHtml(invs[0].test_name)}</div>`;
            } else if (invs.length > 1) {
                invDisplay = `
                    <div style="display:flex; align-items:center; gap:5px;">
                        <span style="font-weight:600; color:#0f172a;" title="${sanitizeHtml(ord.investigation_names)}">${sanitizeHtml(invs[0].test_name)}</span>
                        <button type="button" onclick="viewInvestigationAdviceDetails(${ord.id})" title="View all ${invs.length} investigations" style="background:#dbeafe; color:#1e40af; border:1px solid #bfdbfe; border-radius:10px; padding:1px 6px; font-size:10px; font-weight:700; cursor:pointer;">
                            +${invs.length - 1} more
                        </button>
                    </div>
                `;
            } else {
                invDisplay = `<div style="color:#94a3b8;">No investigations</div>`;
            }

            // Action button
            let actionBtn = '';
            if (ord.billing_status === 'Billed') {
                actionBtn = `
                    <div style="display:flex; align-items:center; justify-content:center; gap:4px;">
                        <button type="button" class="proc-btn" style="background:#f1f5f9; color:#1e293b; border:1px solid #cbd5e1; padding:3px 8px; font-size:10.5px; cursor:pointer; border-radius:3px; display:inline-flex; align-items:center; gap:4px;" onclick="viewBilledInvestigationReceipt('${sanitizeHtml(ord.linked_bill_number || '')}')" title="View Generated Bill / Receipt">
                            <i class="fa-solid fa-receipt" style="color:#1e3a8a;"></i> ${sanitizeHtml(ord.linked_bill_number || 'View Receipt')}
                        </button>
                        <button type="button" onclick="viewInvestigationAdviceDetails(${ord.id})" title="View Advice Details" style="background:none; border:none; color:#1e3a8a; cursor:pointer; font-size:13px; padding:0 2px;"><i class="fa-solid fa-circle-info"></i></button>
                    </div>
                `;
            } else {
                actionBtn = `
                    <div style="display:flex; align-items:center; justify-content:center; gap:4px;">
                        <button type="button" class="proc-btn" style="background:linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%); color:#ffffff; border:none; padding:3px 8px; font-size:11px; font-weight:600; cursor:pointer; border-radius:3px; box-shadow:0 1px 2px rgba(0,0,0,0.1); display:inline-flex; align-items:center; gap:4px;" onclick="billInvestigationAdvice(${ord.id})" title="Bill this investigation order">
                            <i class="fa-solid fa-file-invoice-dollar"></i> Bill Advice
                        </button>
                        <button type="button" onclick="viewInvestigationAdviceDetails(${ord.id})" title="View order item details" style="background:none; border:none; color:#1e3a8a; cursor:pointer; font-size:13px; padding:0 2px;"><i class="fa-solid fa-circle-info"></i></button>
                    </div>
                `;
            }

            return `
                <tr style="border-bottom:1px solid #e2e8f0;">
                    <td style="padding:5px 6px; text-align:center; color:#64748b;">${idx + 1}</td>
                    <td style="padding:5px 6px; font-size:11px; white-space:nowrap;">
                        <div style="font-weight:600; color:#1e293b;">${orderDateStr}</div>
                        ${orderTimeStr}
                    </td>
                    <td style="padding:5px 6px; font-weight:600; color:#1e3a8a; white-space:nowrap;">
                        ${sanitizeHtml(ord.order_number)}
                    </td>
                    <td style="padding:5px 6px; font-weight:600; color:#0f172a; white-space:nowrap;">
                        ${sanitizeHtml(ord.patient_name || '-')}
                    </td>
                    <td style="padding:5px 6px; color:#475569; font-weight:500; white-space:nowrap;">
                        ${sanitizeHtml(ord.uhid || '-')}
                    </td>
                    <td style="padding:5px 6px; font-weight:500; color:#475569; white-space:nowrap;">
                        ${sanitizeHtml(ord.ipd_number || ord.opd_number || '-')}
                    </td>
                    <td style="padding:5px 6px; text-align:center;">
                        ${typeBadge}
                    </td>
                    <td style="padding:5px 6px; color:#334155; white-space:nowrap;">
                        ${sanitizeHtml(ord.department_name || '-')}
                    </td>
                    <td style="padding:5px 6px; font-size:11px; color:#475569; white-space:nowrap;">
                        ${wardBed}
                    </td>
                    <td style="padding:5px 6px; color:#1e293b; white-space:nowrap;" title="${sanitizeHtml(ord.doctor_name || ord.created_by || '')}">
                        ${sanitizeHtml(ord.doctor_name || ord.created_by || '-')}
                    </td>
                    <td style="padding:5px 6px; min-width:130px;">
                        ${invDisplay}
                    </td>
                    <td style="padding:5px 6px; text-align:center; white-space:nowrap;">
                        ${orderStatusBadge}
                    </td>
                    <td style="padding:5px 6px; text-align:center; white-space:nowrap;">
                        ${billingStatusBadge}
                    </td>
                    <td style="padding:5px 6px; text-align:center; white-space:nowrap;">
                        ${actionBtn}
                    </td>
                </tr>
            `;
        }).join('');
    } catch (e) {
        console.error("Error loading investigation advices:", e);
        tbody.innerHTML = `<tr><td colspan="14" style="text-align:center; color:#dc2626; padding:25px;"><i class="fa-solid fa-triangle-exclamation" style="margin-right:6px;"></i> Failed to reach server (${sanitizeHtml(e.message || 'Network error')}). Please check connection.</td></tr>`;
    }
}

function resetInvestigationAdviceFilters(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const fromStr = sevenDaysAgo.toISOString().split('T')[0];
    const today = getHospitalTodayIsoDate();
    if (ctx.get('invAdviceSearchQuery')) ctx.get('invAdviceSearchQuery').value = '';
    if (ctx.get('invAdviceFromDate')) ctx.get('invAdviceFromDate').value = fromStr;
    if (ctx.get('invAdviceToDate')) ctx.get('invAdviceToDate').value = today;
    if (ctx.get('invAdvicePatientType')) ctx.get('invAdvicePatientType').value = 'All';
    if (ctx.get('invAdviceDepartment')) ctx.get('invAdviceDepartment').value = 'All';
    if (ctx.get('invAdviceOrderSource')) ctx.get('invAdviceOrderSource').value = 'All';
    if (ctx.get('invAdviceBillingStatus')) ctx.get('invAdviceBillingStatus').value = 'Pending Billing';
    loadInvestigationAdvices(ctx);
}

// Open Investigation Receipt and populate patient & advised investigations into a NEW Receipt window
async function billInvestigationAdvice(orderId) {
    const ord = cachedInvestigationAdvices[orderId];
    if (!ord) {
        showToast('Investigation order record not found. Please refresh.', 'warning');
        return;
    }

    if (ord.billing_status === 'Billed') {
        showToast(`Order ${ord.order_number} has already been billed under ${ord.linked_bill_number || 'receipt'}.`, 'warning');
        return;
    }

    // Ensure Investigation Masters are loaded
    await loadInvestigationMasters();

    // 1. Open a brand-new independent New Receipt window
    const newCtx = await createBillingWindow('investigation_new');
    if (!newCtx) return;

    // 2. Clear existing entries on the form
    newCtx.currentInvestigationItems = [];
    newCtx.currentPatientProfile = null;
    newCtx.currentAdviceOrder = {
        order_id: ord.id,
        order_number: ord.order_number,
        item_ids: []
    };

    // 3. Set Patient From & Encounter details
    const encType = (ord.encounter_type || (ord.ipd_number ? 'IPD' : 'OPD')).toUpperCase();
    const resolvedInvSrc = encType.includes('IPD') ? 'IPD' : (encType.includes('EMERG') ? 'Emergency' : 'OPD');
    const patientFromEl = newCtx.get('invPatientFrom');
    if (patientFromEl) patientFromEl.value = resolvedInvSrc;
    if (newCtx.get('invSource')) newCtx.get('invSource').value = resolvedInvSrc;
    syncProcPatientTypeIndicator(newCtx);

    const searchBox = newCtx.get('invSearchQuery');
    if (searchBox) searchBox.value = ord.uhid || ord.opd_number || ord.ipd_number || '';

    const regNoBox = newCtx.get('invRegNoDisplay');
    if (regNoBox) {
        regNoBox.value = (resolvedInvSrc === 'IPD' ? ord.ipd_number : ord.opd_number) || ord.uhid || '';
    }

    // 4. Fill Patient Details Form
    const setVal = (id, val) => { const el = newCtx.get(id); if (el) el.value = val !== null && val !== undefined ? val : ''; };
    setVal('invPtName', ord.patient_name || '');
    setVal('invGuardian', ord.guardian_name || '');
    setVal('invAge', ord.age || '');
    if (ord.gender) {
        const g = ord.gender.toLowerCase();
        setVal('invSex', g.startsWith('f') ? 'Female' : 'Male');
    }

    const wardBedStr = (ord.ward || ord.bed_number) ? `${ord.ward || ''} / ${ord.bed_number || ''}`.trim() : '';
    setVal('invRoomNo', wardBedStr);
    setVal('invCity', ord.city || '');
    setVal('invContact', ord.mobile_no || ord.phone || '');
    setVal('invAddress', ord.address || '');
    setVal('invDiagnosis', ord.clinical_notes || '');

    // Select Department
    if (ord.department_id) {
        setVal('invDepartment', ord.department_id);
        onInvDepartmentChange(newCtx);
    } else if (ord.department_name) {
        const deptSel = newCtx.get('invDepartment');
        if (deptSel) {
            for (let i = 0; i < deptSel.options.length; i++) {
                if (deptSel.options[i].text.toLowerCase() === ord.department_name.toLowerCase()) {
                    deptSel.selectedIndex = i;
                    onInvDepartmentChange(newCtx);
                    break;
                }
            }
        }
    }

    // Select Doctor / Consultant
    if (ord.doctor_id) {
        setVal('invConsultant', ord.doctor_id);
    } else if (ord.doctor_name) {
        const docSel = newCtx.get('invConsultant');
        if (docSel) {
            for (let i = 0; i < docSel.options.length; i++) {
                if (docSel.options[i].text.toLowerCase().includes(ord.doctor_name.toLowerCase())) {
                    docSel.selectedIndex = i;
                    break;
                }
            }
        }
    }

    newCtx.currentPatientProfile = {
        uhid: ord.uhid,
        opd_number: ord.opd_number,
        ipd_number: ord.ipd_number,
        patient_name: ord.patient_name,
        guardian_name: ord.guardian_name,
        age: ord.age,
        gender: ord.gender,
        department_id: ord.department_id,
        department_name: ord.department_name,
        doctor_id: ord.doctor_id,
        doctor_name: ord.doctor_name
    };

    // 5. Populate Advised Investigations into newCtx.currentInvestigationItems
    const invs = ord.investigations || [];
    for (const item of invs) {
        if (item.billing_status === 'Billed') continue;

        newCtx.currentAdviceOrder.item_ids.push(item.id);

        let masterMatch = null;
        if (item.test_id) {
            masterMatch = allInvestigations.find(inv => String(inv.id) === String(item.test_id));
        }
        if (!masterMatch && item.test_code) {
            masterMatch = allInvestigations.find(inv => inv.test_code && inv.test_code.toLowerCase() === item.test_code.toLowerCase());
        }
        if (!masterMatch && item.test_name) {
            masterMatch = allInvestigations.find(inv => inv.test_name && inv.test_name.toLowerCase() === item.test_name.toLowerCase());
        }

        const invId = masterMatch ? masterMatch.id : (item.test_id || null);
        const invCode = masterMatch ? (masterMatch.test_code || '') : (item.test_code || '');
        const invName = masterMatch ? masterMatch.test_name : (item.test_name || 'Investigation Test');
        const invGroup = masterMatch ? (masterMatch.category || 'Laboratory') : (item.category || 'Laboratory');
        const invSubGroup = masterMatch ? (masterMatch.sub_category || '') : (item.sub_category || '');
        const rate = masterMatch ? parseFloat(masterMatch.standard_rate || masterMatch.rate || 0) : parseFloat(item.rate || 0);

        newCtx.currentInvestigationItems.push({
            id: invId,
            test_code: invCode,
            test_name: invName,
            group: invGroup,
            sub_group: invSubGroup,
            cost: rate,
            discount: 0,
            paid: rate
        });
    }

    renderInvSelectedItems(newCtx);
    recalcInvTotals(newCtx);

    showToast(`Loaded Investigation Advice #${ord.order_number} for ${ord.patient_name || 'Patient'}.`, 'success');
}

// View Investigation Advice Item Details Modal
function viewInvestigationAdviceDetails(orderId) {
    const ord = cachedInvestigationAdvices[orderId];
    if (!ord) return;

    const modal = document.getElementById('investigationAdviceDetailModal');
    const modalBody = document.getElementById('invAdviceDetailModalBody');
    if (!modal || !modalBody) return;

    const invs = ord.investigations || [];
    modalBody.innerHTML = `
        <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:10px 12px; margin-bottom:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                <span style="font-size:13px; font-weight:700; color:#1e3a8a;">
                    <i class="fa-solid fa-file-lines"></i> Order #${sanitizeHtml(ord.order_number)}
                </span>
                <span style="font-size:11px; color:#64748b;">
                    ${formatGlobalDate(ord.order_date)} ${sanitizeHtml(ord.order_time || '')}
                </span>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:6px; font-size:11.5px;">
                <div><span style="color:#64748b;">Patient:</span> <strong>${sanitizeHtml(ord.patient_name)}</strong></div>
                <div><span style="color:#64748b;">UHID:</span> <strong>${sanitizeHtml(ord.uhid || '-')}</strong></div>
                <div><span style="color:#64748b;">Encounter:</span> <strong>${sanitizeHtml(ord.encounter_type || '-')}</strong> (${sanitizeHtml(ord.ipd_number || ord.opd_number || '-')})</div>
                <div><span style="color:#64748b;">Ward / Bed:</span> <strong>${sanitizeHtml(ord.ward || '-')}${ord.bed_number ? ' / ' + sanitizeHtml(ord.bed_number) : ''}</strong></div>
                <div><span style="color:#64748b;">Department:</span> <strong>${sanitizeHtml(ord.department_name || '-')}</strong></div>
                <div><span style="color:#64748b;">Ordered By:</span> <strong>${sanitizeHtml(ord.doctor_name || ord.created_by || '-')}</strong></div>
                <div><span style="color:#64748b;">Order Source:</span> <strong>${sanitizeHtml(ord.order_source || '-')}</strong></div>
                <div><span style="color:#64748b;">Order Status:</span> <strong>${sanitizeHtml(ord.status || 'Ordered')}</strong></div>
            </div>
            ${ord.clinical_notes ? `<div style="margin-top:6px; font-size:11px; color:#475569; background:#fff; padding:4px 8px; border-radius:4px; border:1px solid #e2e8f0;"><strong>Clinical Indication / Notes:</strong> ${sanitizeHtml(ord.clinical_notes)}</div>` : ''}
        </div>

        <table style="width:100%; border-collapse:collapse; font-size:11.5px; border:1px solid #cbd5e1;">
            <thead>
                <tr style="background:#1e3a8a; color:#fff;">
                    <th style="padding:6px 8px; text-align:center; width:30px;">#</th>
                    <th style="padding:6px 8px; text-align:left;">Investigation Name</th>
                    <th style="padding:6px 8px; text-align:left; width:75px;">Code</th>
                    <th style="padding:6px 8px; text-align:left; width:90px;">Category</th>
                    <th style="padding:6px 8px; text-align:right; width:80px;">Tariff Rate</th>
                    <th style="padding:6px 8px; text-align:center; width:90px;">Billing Status</th>
                    <th style="padding:6px 8px; text-align:left; width:110px;">Receipt / Bill No</th>
                    <th style="padding:6px 8px; text-align:left;">Instructions</th>
                </tr>
            </thead>
            <tbody>
                ${invs.map((p, i) => `
                    <tr style="border-bottom:1px solid #e2e8f0; background:${i % 2 === 0 ? '#fff' : '#f8fafc'};">
                        <td style="padding:6px 8px; text-align:center; color:#64748b;">${i + 1}</td>
                        <td style="padding:6px 8px; font-weight:600; color:#0f172a;">${sanitizeHtml(p.test_name)}</td>
                        <td style="padding:6px 8px; font-family:monospace; color:#475569;">${sanitizeHtml(p.test_code || '-')}</td>
                        <td style="padding:6px 8px; color:#1e3a8a;">${sanitizeHtml(p.category || '-')}</td>
                        <td style="padding:6px 8px; text-align:right; font-weight:700; color:#15803d;">₹${parseFloat(p.rate || 0).toFixed(2)}</td>
                        <td style="padding:6px 8px; text-align:center;">
                            <span style="font-size:10.5px; font-weight:600; padding:2px 6px; border-radius:3px; background:${p.billing_status === 'Billed' ? '#dcfce7' : '#fef3c7'}; color:${p.billing_status === 'Billed' ? '#15803d' : '#b45309'};">
                                ${p.billing_status === 'Billed' ? 'Billed' : 'Pending'}
                            </span>
                        </td>
                        <td style="padding:6px 8px; font-size:11px;">
                            ${p.bill_number ? `<a href="javascript:void(0)" onclick="viewBilledInvestigationReceipt('${sanitizeHtml(p.bill_number)}')" style="color:#1d4ed8; font-weight:600; text-decoration:underline;">${sanitizeHtml(p.bill_number)}</a>` : '<span style="color:#94a3b8;">-</span>'}
                        </td>
                        <td style="padding:6px 8px; color:#475569; font-size:11px;">${sanitizeHtml(p.instructions || '-')}</td>
                    </tr>
                `).join('')}
            </tbody>
            <tfoot>
                <tr style="background:#f1f5f9; font-weight:700;">
                    <td colspan="4" style="padding:6px 8px; text-align:right;">Total Configured Tariff:</td>
                    <td style="padding:6px 8px; text-align:right; color:#15803d;">₹${parseFloat(ord.investigation_total_charge || ord.investigation_total_amount || 0).toFixed(2)}</td>
                    <td colspan="3"></td>
                </tr>
            </tfoot>
        </table>

        <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:14px;">
            ${ord.billing_status !== 'Billed' ? `
                <button type="button" class="proc-btn proc-btn-save" style="padding:6px 14px;" onclick="closeInvAdviceDetailModal(); billInvestigationAdvice(${ord.id});">
                    <i class="fa-solid fa-file-invoice-dollar"></i> Generate Bill / Proceed to Billing
                </button>
            ` : ''}
            <button type="button" class="proc-btn proc-btn-close" style="padding:6px 14px;" onclick="closeInvAdviceDetailModal()">
                Close
            </button>
        </div>
    `;

    modal.style.display = 'flex';
}

function closeInvAdviceDetailModal() {
    const modal = document.getElementById('investigationAdviceDetailModal');
    if (modal) modal.style.display = 'none';
}

// View Billed Investigation Receipt in Print Modal
async function viewBilledInvestigationReceipt(receiptNo) {
    if (!receiptNo) {
        showToast('Receipt number is missing.', 'warning');
        return;
    }
    try {
        const res = await fetch(`/api/billing/investigation-receipts/${encodeURIComponent(receiptNo)}`, {
            credentials: 'include',
            headers: getBillingAuthHeaders()
        }).then(r => r.json());

        if (res.success && res.receipt) {
            showInvReceiptPrintModal(res.receipt, res.items);
        } else {
            // Check investigation-bills fallback
            const billRes = await fetch(`/api/billing/investigation-bills/${encodeURIComponent(receiptNo)}`, {
                credentials: 'include',
                headers: getBillingAuthHeaders()
            }).then(r => r.json());
            if (billRes.success && billRes.bill) {
                showInvReceiptPrintModal(billRes.bill, billRes.items);
            } else {
                showToast(`Unable to load details for receipt ${receiptNo}`, 'error');
            }
        }
    } catch (e) {
        console.error("View billed investigation receipt error:", e);
        showToast('Failed to load receipt details.', 'error');
    }
}

// =========================================================================
// 8. INVESTIGATION BILLING — NEW RECEIPT INSTANCE LOGIC
// =========================================================================

async function loadInvestigationMasters() {
    if (invMasterLoaded && allInvestigations.length > 0) return;
    try {
        const authHeaders = getBillingAuthHeaders();
        const [invRes, deptRes, docRes] = await Promise.all([
            fetch('/api/billing/investigation-master', { credentials: 'include', headers: authHeaders }).then(r => r.json()),
            fetch('/api/billing/departments', { credentials: 'include', headers: authHeaders }).then(r => r.json()),
            fetch('/api/billing/doctors', { credentials: 'include', headers: authHeaders }).then(r => r.json())
        ]);
        if (invRes.success) allInvestigations = invRes.investigations || [];
        if (deptRes.success) allDepartments = deptRes.departments || [];
        if (docRes.success) allDoctors = docRes.doctors || [];
        invMasterLoaded = true;
    } catch (e) {
        console.error("Failed to load investigation masters:", e);
        showToast('Error loading investigation catalog.', 'error');
    }
}

function populateInvestigationMasters(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    // Test dropdowns (both New and Update modules)
    ['invSelectTest', 'invUpdSelectTest'].forEach(id => {
        const sel = ctx.get(id);
        if (sel) {
            sel.innerHTML = '<option value="">-- Select Test --</option>';
            allInvestigations.forEach(t => {
                const opt = document.createElement('option');
                opt.value = t.id;
                const sub = t.sub_category ? ` - ${t.sub_category}` : '';
                opt.innerText = `${t.test_name} [${t.category}${sub}] (₹${parseFloat(t.standard_rate || 0).toFixed(2)})`;
                opt.dataset.rate = t.standard_rate || 0;
                opt.dataset.name = t.test_name;
                opt.dataset.code = t.test_code || '';
                opt.dataset.category = t.category || 'Laboratory';
                opt.dataset.subCategory = t.sub_category || '';
                sel.appendChild(opt);
            });
        }
    });

    // Department dropdowns
    ['invDepartment', 'invUpdDepartment'].forEach(id => {
        const deptSel = ctx.get(id);
        if (deptSel) {
            deptSel.innerHTML = '<option value="">-- Select Department --</option>';
            allDepartments.forEach(d => {
                const opt = document.createElement('option');
                opt.value = d.id;
                opt.innerText = d.name;
                deptSel.appendChild(opt);
            });
        }
    });

    // Consultant dropdowns
    ['invConsultant', 'invUpdConsultant'].forEach(id => {
        const docSel = ctx.get(id);
        if (docSel) {
            docSel.innerHTML = '<option value="">-- Select Consultant --</option>';
            allDoctors.forEach(doc => {
                const opt = document.createElement('option');
                opt.value = doc.id;
                opt.innerText = doc.name;
                opt.dataset.deptId = doc.department_id || '';
                docSel.appendChild(opt);
            });
        }
    });
}

function onInvDepartmentChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const deptId = ctx.get('invDepartment')?.value;
    const docSel = ctx.get('invConsultant');
    if (!docSel) return;
    docSel.innerHTML = '<option value="">-- Select Consultant --</option>';
    allDoctors.forEach(doc => {
        if (!deptId || String(doc.department_id) === String(deptId)) {
            const opt = document.createElement('option');
            opt.value = doc.id;
            opt.innerText = doc.name;
            opt.dataset.deptId = doc.department_id || '';
            docSel.appendChild(opt);
        }
    });
}

function onInvPatientFromChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const pFrom = ctx.get('invPatientFrom')?.value;
    if (pFrom && pFrom !== 'Select') {
        const src = ctx.get('invSource');
        if (src) src.value = pFrom;
        const prof = ctx.currentPatientProfile;
        const regEl = ctx.get('invRegNoDisplay');
        if (prof && regEl) {
            if (pFrom === 'IPD') {
                regEl.value = prof.ipd_number || prof.available_ipd_number || prof.uhid || '';
            } else {
                regEl.value = prof.opd_number || prof.uhid || '';
            }
        }
    }
}

async function searchInvestigationPatient(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    const qEl = ctx.get('invSearchQuery');
    const q = (qEl ? qEl.value : '').trim();
    if (!q) {
        showToast('Please enter UHID or C.R. No. to search.', 'warning');
        return;
    }

    const patientFrom = ctx.get('invPatientFrom')?.value || 'Select';

    try {
        const url = `/api/billing/investigation-patient-profile?query=${encodeURIComponent(q)}&patient_from=${encodeURIComponent(patientFrom)}`;
        const res = await fetch(url, {
            credentials: 'include',
            headers: getBillingAuthHeaders()
        }).then(r => r.json());

        if (!res.success || !res.patient) {
            showToast(res.message || 'No patient record found.', 'warning');
            return;
        }

        const p = res.patient;
        ctx.currentPatientProfile = p;

        const resolvedSrc = p.source || (patientFrom !== 'Select' ? patientFrom : 'OPD');
        const pfSel = ctx.get('invPatientFrom');
        if (pfSel && resolvedSrc) {
            const matchedPf = Array.from(pfSel.options).find(
                o => o.value !== 'Select' && o.value.toLowerCase() === String(resolvedSrc).trim().toLowerCase()
            );
            if (matchedPf && (pfSel.value === 'Select' || resolvedSrc.toUpperCase() === 'IPD')) {
                pfSel.value = matchedPf.value;
            }
        }
        if (ctx.get('invRegNoDisplay')) {
            ctx.get('invRegNoDisplay').value = p.registration_no || (String(resolvedSrc).toUpperCase() === 'IPD' ? (p.ipd_number || p.uhid) : (p.opd_number || p.uhid)) || '';
        }
        if (ctx.get('invPtName')) ctx.get('invPtName').value = p.patient_name || '';
        if (ctx.get('invGuardian')) ctx.get('invGuardian').value = p.guardian_name || '';
        if (ctx.get('invRoomNo')) ctx.get('invRoomNo').value = p.room_number || '-';
        if (ctx.get('invAge')) ctx.get('invAge').value = p.age || '';
        if (p.gender || p.sex) {
            const g = (p.gender || p.sex).toLowerCase();
            if (ctx.get('invSex')) ctx.get('invSex').value = g.startsWith('f') ? 'Female' : 'Male';
        }
        if (ctx.get('invCity')) ctx.get('invCity').value = p.city || '';
        if (ctx.get('invContact')) ctx.get('invContact').value = p.phone || p.contact || '';
        if (ctx.get('invAddress')) ctx.get('invAddress').value = p.address || p.area_village || '';
        if (ctx.get('invDiagnosis')) ctx.get('invDiagnosis').value = p.provisional_diagnosis || '';
        if (ctx.get('invSource') && resolvedSrc) ctx.get('invSource').value = resolvedSrc;
        if (ctx.get('invUnit') && p.unit_name) ctx.get('invUnit').value = p.unit_name;
        if (ctx.get('invPanelName') && p.panel) ctx.get('invPanelName').value = p.panel;

        // Select Department & Doctor if present
        if (p.department_id) {
            if (ctx.get('invDepartment')) ctx.get('invDepartment').value = p.department_id;
            onInvDepartmentChange(ctx);
        }
        if (p.doctor_id) {
            if (ctx.get('invConsultant')) ctx.get('invConsultant').value = p.doctor_id;
        }

        showToast(`Loaded patient: ${p.patient_name} (${p.uhid})`, 'success');
    } catch (e) {
        console.error("Investigation Patient search error:", e);
        showToast('Error searching patient profile.', 'error');
    }
}

function parseInvDiscountValue(rawVal, cost) {
    const str = String(rawVal ?? '').replace(/%/g, '').trim();
    const parsedCost = Math.max(0, parseFloat(cost) || 0);
    if (!str) return { discountRs: 0, isPercent: true, percent: 0 };

    const pct = parseFloat(str);
    if (!Number.isFinite(pct) || pct <= 0) {
        return { discountRs: 0, isPercent: true, percent: 0 };
    }
    const clampedPct = Math.min(100, Math.max(0, pct));
    const discountRs = Math.min(parsedCost, (parsedCost * clampedPct) / 100);
    return {
        discountRs: Number(discountRs.toFixed(2)),
        isPercent: true,
        percent: clampedPct
    };
}

function clampInvDiscountPercentField(discEl, { normalizeEmpty = false, defaultStr = '0' } = {}) {
    if (!discEl) return 0;
    const rawStr = String(discEl.value ?? '').replace(/%/g, '').trim();
    if (!rawStr) {
        if (normalizeEmpty) discEl.value = defaultStr;
        return 0;
    }
    const num = parseFloat(rawStr);
    if (!Number.isFinite(num) || num <= 0) {
        if (normalizeEmpty || num < 0) discEl.value = defaultStr;
        return 0;
    }
    if (num > 100) {
        discEl.value = '100';
        return 100;
    }
    return num;
}

function normalizeInvDiscountPercentInput(target = null) {
    const ctx = resolveContext(target);
    if (!ctx) return;
    clampInvDiscountPercentField(ctx.get('invTestDiscount'), { normalizeEmpty: true });
    recalcInvEntryLine(ctx);
}

function getInvTestCatalogOptions(ctx) {
    if (Array.isArray(allInvestigations) && allInvestigations.length > 0) {
        return allInvestigations.map(t => ({
            id: String(t.id),
            name: t.test_name || '',
            code: t.test_code || '',
            category: t.category || 'Laboratory',
            subCategory: t.sub_category || '',
            rate: parseFloat(t.standard_rate || 0)
        }));
    }
    const sel = ctx.get('invSelectTest');
    if (!sel) return [];
    return Array.from(sel.options || [])
        .filter(o => Boolean(o.value))
        .map(o => ({
            id: String(o.value),
            name: o.dataset?.name || o.innerText || '',
            code: o.dataset?.code || '',
            category: o.dataset?.category || 'Laboratory',
            subCategory: o.dataset?.subCategory || '',
            rate: parseFloat(o.dataset?.rate || 0)
        }));
}

function filterInvTypeaheadTests(ctx, rawQuery) {
    return rankCatalogMatches(getInvTestCatalogOptions(ctx), rawQuery, ['name', 'code', 'category', 'subCategory']);
}

function renderInvTestSuggestions(ctx, matches, activeIdx = 0) {
    const box = ctx.get('invTestSuggestions');
    if (!box) return;

    ctx.invTypeaheadMatches = matches;
    if (!matches || matches.length === 0) {
        ctx.invTypeaheadIndex = -1;
        box.innerHTML = '<div style="padding:8px 10px; font-size:11.5px; color:#64748b; font-style:italic;">No matching tests found</div>';
        box.style.display = 'block';
        return;
    }

    const boundedIdx = Math.max(0, Math.min(activeIdx, matches.length - 1));
    ctx.invTypeaheadIndex = boundedIdx;

    box.innerHTML = matches.map((m, idx) => {
        const isActive = idx === boundedIdx;
        const bg = isActive ? '#dbeafe' : '#ffffff';
        const borderLeft = isActive ? '3px solid #2563eb' : '3px solid transparent';
        const subPart = m.subCategory ? ` • ${escapeHtml(m.subCategory)}` : '';
        return `
            <div data-inv-idx="${idx}"
                onmousedown="event.preventDefault(); selectInvTypeaheadItem(${idx}, '${ctx.instanceId}')"
                onmouseenter="highlightInvTypeaheadIndex(${idx}, '${ctx.instanceId}')"
                style="padding:5px 8px; cursor:pointer; display:flex; justify-content:space-between; align-items:center; gap:8px; border-bottom:1px solid #f1f5f9; border-left:${borderLeft}; background:${bg}; font-size:11.5px;">
                <div style="min-width:0; flex:1;">
                    <div style="font-weight:600; color:#0f172a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(m.name)}</div>
                    <div style="font-size:10px; color:#475569;">${escapeHtml(m.category)}${subPart}${m.code ? ` (${escapeHtml(m.code)})` : ''}</div>
                </div>
                <span style="font-weight:700; color:#15803d; white-space:nowrap; font-size:11px;">₹${m.rate.toFixed(2)}</span>
            </div>
        `;
    }).join('');
    box.style.display = 'block';

    const activeEl = box.querySelector(`[data-inv-idx="${boundedIdx}"]`);
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
        activeEl.scrollIntoView({ block: 'nearest' });
    }
}

function hideInvTestSuggestions(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const box = ctx.get('invTestSuggestions');
    if (box) {
        box.style.display = 'none';
        box.innerHTML = '';
    }
    ctx.invTypeaheadMatches = [];
    ctx.invTypeaheadIndex = -1;
}

function highlightInvTypeaheadIndex(idx, ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx || !Array.isArray(ctx.invTypeaheadMatches) || ctx.invTypeaheadMatches.length === 0) return;
    renderInvTestSuggestions(ctx, ctx.invTypeaheadMatches, idx);
}

function toggleInvTestSuggestions(target = null) {
    const ctx = resolveContext(target);
    if (!ctx) return;
    const box = ctx.get('invTestSuggestions');
    const searchEl = ctx.get('invTestSearchInput');
    if (box && box.style.display === 'block') {
        hideInvTestSuggestions(ctx);
        return;
    }
    const q = (searchEl?.value || '').trim();
    const sel = ctx.get('invSelectTest');
    const selectedName = sel?.selectedOptions?.[0]?.dataset?.name || '';
    const effectiveQuery = (sel?.value && q === selectedName) ? '' : q;
    const matches = filterInvTypeaheadTests(ctx, effectiveQuery);
    renderInvTestSuggestions(ctx, matches, 0);
    if (searchEl) searchEl.focus();
}

function selectInvTypeaheadItem(idx, ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx || !Array.isArray(ctx.invTypeaheadMatches)) return;
    const item = ctx.invTypeaheadMatches[idx];
    if (!item) return;

    const sel = ctx.get('invSelectTest');
    if (sel) {
        sel.value = String(item.id);
    }
    const searchEl = ctx.get('invTestSearchInput');
    if (searchEl) searchEl.value = item.name;

    if (ctx.get('invTestGroup')) ctx.get('invTestGroup').value = item.category || 'Laboratory';
    if (ctx.get('invTestSubGroup')) ctx.get('invTestSubGroup').value = item.subCategory || '';
    if (ctx.get('invTestCost')) ctx.get('invTestCost').value = item.rate.toFixed(2);
    if (ctx.get('invTestDiscount')) ctx.get('invTestDiscount').value = '0';
    if (ctx.get('invTestPaid')) ctx.get('invTestPaid').value = item.rate.toFixed(2);

    hideInvTestSuggestions(ctx);

    const discEl = ctx.get('invTestDiscount');
    if (discEl) {
        discEl.focus();
        if (typeof discEl.select === 'function') discEl.select();
    }
}

function onInvTestTypeaheadInput(target = null) {
    const ctx = resolveContext(target);
    if (!ctx) return;
    const searchEl = ctx.get('invTestSearchInput');
    const q = (searchEl?.value || '').trim();

    const sel = ctx.get('invSelectTest');
    if (sel && sel.value) {
        const selectedName = sel.selectedOptions?.[0]?.dataset?.name || '';
        if (q !== selectedName) {
            sel.value = '';
        }
    }

    if (!q) {
        hideInvTestSuggestions(ctx);
        return;
    }

    const matches = filterInvTypeaheadTests(ctx, q);
    renderInvTestSuggestions(ctx, matches, 0);
}

function onInvTestTypeaheadKeyDown(event, target = null) {
    if (!event) return;
    const ctx = resolveContext(target || event.target);
    if (!ctx) return;

    const box = ctx.get('invTestSuggestions');
    const isOpen = Boolean(box && box.style.display === 'block');
    const matches = Array.isArray(ctx.invTypeaheadMatches) ? ctx.invTypeaheadMatches : [];

    if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (!isOpen) {
            const q = (ctx.get('invTestSearchInput')?.value || '').trim();
            const list = filterInvTypeaheadTests(ctx, q);
            renderInvTestSuggestions(ctx, list, 0);
        } else if (matches.length > 0) {
            const nextIdx = (ctx.invTypeaheadIndex + 1) % matches.length;
            renderInvTestSuggestions(ctx, matches, nextIdx);
        }
        return;
    }

    if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (!isOpen) {
            const q = (ctx.get('invTestSearchInput')?.value || '').trim();
            const list = filterInvTypeaheadTests(ctx, q);
            renderInvTestSuggestions(ctx, list, Math.max(0, list.length - 1));
        } else if (matches.length > 0) {
            const prevIdx = ctx.invTypeaheadIndex <= 0 ? matches.length - 1 : ctx.invTypeaheadIndex - 1;
            renderInvTestSuggestions(ctx, matches, prevIdx);
        }
        return;
    }

    if (event.key === 'Escape') {
        if (isOpen) {
            event.preventDefault();
            hideInvTestSuggestions(ctx);
        }
        return;
    }

    if (event.key === 'Tab' && !event.shiftKey) {
        event.preventDefault();
        event.stopPropagation();
        if (isOpen) hideInvTestSuggestions(ctx);
        const saveBtn = ctx.get('invSaveReceiptBtn') || ctx.winEl.querySelector('.proc-btn-save');
        if (saveBtn) saveBtn.focus();
        return;
    }

    if (event.key === 'Enter') {
        event.preventDefault();
        if (isOpen && matches.length > 0) {
            const pickIdx = ctx.invTypeaheadIndex >= 0 ? ctx.invTypeaheadIndex : 0;
            selectInvTypeaheadItem(pickIdx, ctx);
            return;
        }
        const q = (ctx.get('invTestSearchInput')?.value || '').trim();
        if (q) {
            const list = filterInvTypeaheadTests(ctx, q);
            if (list.length > 0) {
                ctx.invTypeaheadMatches = list;
                selectInvTypeaheadItem(0, ctx);
                return;
            }
        }
        if (ctx.get('invSelectTest')?.value) {
            const discEl = ctx.get('invTestDiscount');
            if (discEl) {
                discEl.focus();
                if (typeof discEl.select === 'function') discEl.select();
            }
        }
    }
}

function onInvTestTypeaheadBlur(target = null) {
    const ctx = resolveContext(target);
    if (!ctx) return;
    setTimeout(() => hideInvTestSuggestions(ctx), 150);
}

function onInvCostKeyDown(event, target = null) {
    if (!event || event.key !== 'Enter') return;
    event.preventDefault();
    const ctx = resolveContext(target || event.target);
    if (!ctx) return;
    recalcInvEntryLine(ctx);
    const discEl = ctx.get('invTestDiscount');
    if (discEl) {
        discEl.focus();
        if (typeof discEl.select === 'function') discEl.select();
    }
}

function onInvDiscountKeyDown(event, target = null) {
    if (!event || event.key !== 'Enter') return;
    event.preventDefault();
    const ctx = resolveContext(target || event.target);
    if (!ctx) return;
    clampInvDiscountPercentField(ctx.get('invTestDiscount'), { normalizeEmpty: true });
    recalcInvEntryLine(ctx);
    const paidEl = ctx.get('invTestPaid');
    if (paidEl) {
        paidEl.focus();
        if (typeof paidEl.select === 'function') paidEl.select();
    }
}

function onInvPaidKeyDown(event, target = null) {
    if (!event || event.key !== 'Enter') return;
    event.preventDefault();
    const ctx = resolveContext(target || event.target);
    if (!ctx) return;
    addInvestigationItemToList(ctx);
}

function onInvSaveButtonKeyDown(event, target = null) {
    if (!event || (event.key !== 'Enter' && event.key !== 'NumpadEnter')) return;
    event.preventDefault();
    event.stopPropagation();
    const ctx = resolveContext(target || event.target);
    if (!ctx) return;
    return saveInvestigationReceipt(ctx);
}

function onInvestigationTestSelectChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const sel = ctx.get('invSelectTest');
    if (!sel || !sel.selectedOptions || sel.selectedOptions.length === 0) return;
    const opt = sel.selectedOptions[0];
    if (!opt.value) {
        clearInvestigationEntryFields(ctx);
        return;
    }
    const rate = parseFloat(opt.dataset.rate || 0);
    if (ctx.get('invTestSearchInput')) ctx.get('invTestSearchInput').value = opt.dataset.name || '';
    if (ctx.get('invTestGroup')) ctx.get('invTestGroup').value = opt.dataset.category || 'Laboratory';
    if (ctx.get('invTestSubGroup')) ctx.get('invTestSubGroup').value = opt.dataset.subCategory || '';
    if (ctx.get('invTestCost')) ctx.get('invTestCost').value = rate.toFixed(2);
    if (ctx.get('invTestDiscount')) ctx.get('invTestDiscount').value = '0';
    if (ctx.get('invTestPaid')) ctx.get('invTestPaid').value = rate.toFixed(2);
    hideInvTestSuggestions(ctx);
}

function recalcInvEntryLine(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const cost = Math.max(0, parseFloat(ctx.get('invTestCost')?.value || 0) || 0);
    const discEl = ctx.get('invTestDiscount');
    clampInvDiscountPercentField(discEl, { normalizeEmpty: false });
    const { discountRs } = parseInvDiscountValue(discEl?.value, cost);
    const paid = Math.max(0, cost - discountRs);
    if (ctx.get('invTestPaid')) ctx.get('invTestPaid').value = paid.toFixed(2);
}

function addInvestigationItemToList(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const sel = ctx.get('invSelectTest');
    if (!sel || !sel.value) {
        showToast('Please select a test from the dropdown.', 'warning');
        const searchEl = ctx.get('invTestSearchInput');
        if (searchEl) searchEl.focus();
        return;
    }
    const opt = sel.selectedOptions[0];
    const testId = opt.value;
    const testName = opt.dataset.name || opt.innerText;
    const testCode = opt.dataset.code || '';
    const group = ctx.get('invTestGroup')?.value || opt.dataset.category || 'Laboratory';
    const subGroup = ctx.get('invTestSubGroup')?.value || opt.dataset.subCategory || '';
    const cost = Math.max(0, parseFloat(ctx.get('invTestCost')?.value || 0) || 0);
    const discEl = ctx.get('invTestDiscount');
    clampInvDiscountPercentField(discEl, { normalizeEmpty: true });
    const { discountRs, percent } = parseInvDiscountValue(discEl?.value, cost);
    const paid = Math.max(0, cost - discountRs);

    ctx.currentInvestigationItems.push({
        id: testId,
        test_code: testCode,
        test_name: testName,
        group: group,
        sub_group: subGroup,
        cost: cost,
        discount: discountRs,
        discount_percent: percent,
        paid: paid
    });

    renderInvSelectedItems(ctx);
    recalcInvTotals(ctx);
    clearInvestigationEntryFields(ctx);
    const searchEl = ctx.get('invTestSearchInput');
    if (searchEl) searchEl.focus();
    else if (sel) sel.focus();
}

function removeInvestigationItem(idx, target) {
    const ctx = resolveContext(target);
    if (!ctx || !Array.isArray(ctx.currentInvestigationItems)) return;
    ctx.currentInvestigationItems.splice(idx, 1);
    renderInvSelectedItems(ctx);
    recalcInvTotals(ctx);
}

function clearInvestigationTestsAndTotals(ctxArg = null, options = {}) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const { focusSearch = true } = options || {};
    ctx.currentInvestigationItems = [];
    clearInvestigationEntryFields(ctx);
    renderInvSelectedItems(ctx);

    const paidEl = ctx.get('invPaidAmount');
    if (paidEl) paidEl.dataset.manual = 'false';

    recalcInvTotals(ctx);

    if (focusSearch) {
        const searchEl = ctx.get('invTestSearchInput');
        if (searchEl) searchEl.focus();
    }
}

function clearInvestigationEntryFields(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    if (ctx.get('invSelectTest')) ctx.get('invSelectTest').value = '';
    if (ctx.get('invTestSearchInput')) ctx.get('invTestSearchInput').value = '';
    hideInvTestSuggestions(ctx);
    if (ctx.get('invTestGroup')) ctx.get('invTestGroup').value = '';
    if (ctx.get('invTestSubGroup')) ctx.get('invTestSubGroup').value = '';
    if (ctx.get('invTestCost')) ctx.get('invTestCost').value = '0.00';
    if (ctx.get('invTestDiscount')) ctx.get('invTestDiscount').value = '0';
    if (ctx.get('invTestPaid')) ctx.get('invTestPaid').value = '0.00';
}

function renderInvSelectedItems(ctx) {
    const tbody = ctx.get('invItemsTableBody');
    if (!tbody) return;
    const items = ctx.currentInvestigationItems || [];
    if (items.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#94a3b8; padding:12px;">No tests added. Please select test and click Add.</td></tr>';
        return;
    }
    let html = '';
    items.forEach((it, idx) => {
        const discRs = parseFloat(it.discount || 0);
        const pctVal = parseFloat(it.discount_percent || 0);
        const pctStr = pctVal > 0 ? ` <span style="font-size:9.5px; color:#64748b;">(${Number(pctVal.toFixed(2))}%)</span>` : '';
        html += `
            <tr>
                <td style="text-align:center; font-weight:600; color:#64748b;">${idx + 1}</td>
                <td style="font-weight:600; color:#0f172a;">${escapeHtml(it.test_name)}</td>
                <td style="color:#1e3a8a; font-size:10.5px;">${escapeHtml(it.group || '')}</td>
                <td style="color:#475569; font-size:10.5px;">${escapeHtml(it.sub_group || '')}</td>
                <td style="text-align:right; font-weight:600;">₹${parseFloat(it.cost || 0).toFixed(2)}</td>
                <td style="text-align:right; color:#b91c1c;" title="${pctVal}% discount">₹${discRs.toFixed(2)}${pctStr}</td>
                <td style="text-align:right; font-weight:700; color:#15803d;">₹${parseFloat(it.paid || 0).toFixed(2)}</td>
                <td style="text-align:center;">
                    <button type="button" onclick="removeInvestigationItem(${idx}, this)" title="Remove item" style="border:none; background:transparent; color:#dc2626; cursor:pointer; font-size:12px; padding:2px 4px;">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
}

function recalcInvBalanceAndStatus(ctx) {
    if (!ctx) return;
    const net = Math.max(0, parseFloat(ctx.get('invNetPayable')?.value || 0) || 0);
    const paidAmountEl = ctx.get('invPaidAmount');
    const balanceAmountEl = ctx.get('invBalanceAmount');
    const statusEl = ctx.get('invPaymentStatus');

    let currentPaid = Math.max(0, parseFloat(paidAmountEl?.value || 0) || 0);
    if (paidAmountEl && paidAmountEl.dataset.manual !== 'true') {
        paidAmountEl.value = net.toFixed(2);
        currentPaid = net;
    } else if (paidAmountEl && currentPaid > net) {
        paidAmountEl.value = net.toFixed(2);
        currentPaid = net;
    }

    const bal = Math.max(0, net - currentPaid);
    if (balanceAmountEl) balanceAmountEl.value = bal.toFixed(2);

    if (statusEl) {
        if (net === 0 || currentPaid >= net) {
            statusEl.value = 'Paid';
        } else if (currentPaid > 0) {
            statusEl.value = 'Partial';
        } else {
            statusEl.value = 'Due';
        }
    }
}

function recalcInvTotals(ctx) {
    if (!ctx) return;
    const items = ctx.currentInvestigationItems || [];
    let gross = 0;
    let disc = 0;
    items.forEach(it => {
        gross += parseFloat(it.cost || 0);
        disc += parseFloat(it.discount || 0);
    });

    const totalChargeEl = ctx.get('invTotalCharge');
    const discountRsEl = ctx.get('invDiscountRs');
    const netPayableEl = ctx.get('invNetPayable');

    if (totalChargeEl) totalChargeEl.value = gross.toFixed(2);
    if (discountRsEl) discountRsEl.value = disc.toFixed(2);

    const net = Math.max(0, gross - disc);
    if (netPayableEl) netPayableEl.value = net.toFixed(2);

    recalcInvBalanceAndStatus(ctx);
}

function onInvTotalDiscountChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const gross = Math.max(0, parseFloat(ctx.get('invTotalCharge')?.value || 0) || 0);
    const rawDisc = Math.max(0, parseFloat(ctx.get('invDiscountRs')?.value || 0) || 0);
    const disc = Math.min(gross, rawDisc);
    const net = Math.max(0, gross - disc);
    if (ctx.get('invNetPayable')) ctx.get('invNetPayable').value = net.toFixed(2);
    recalcInvBalanceAndStatus(ctx);
}

function onInvPaidAmountChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const paidEl = ctx.get('invPaidAmount');
    if (paidEl) paidEl.dataset.manual = 'true';
    recalcInvBalanceAndStatus(ctx);
}

function onInvPaymentModeChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const mode = ctx.get('invPaymentMode')?.value || 'Cash';
    const refEl = ctx.get('invTransactionRef');
    if (refEl) {
        refEl.style.display = (mode !== 'Cash') ? 'block' : 'none';
        if (mode !== 'Cash') refEl.placeholder = `${mode} Ref / Txn No.`;
    }
}

const INVESTIGATION_PACKAGES = [
    {
        key: 'hemogram',
        title: 'Complete Hemogram Profile',
        badge: 'Haematology',
        price: '₹550.00',
        tests: ['Complete Blood Count (CBC)', 'Hemoglobin (Hb)', 'Erythrocyte Sedimentation Rate (ESR)', 'Bleeding Time & Clotting Time (BT/CT)']
    },
    {
        key: 'lft',
        title: 'Liver Function Test (LFT) Profile',
        badge: 'Biochemistry',
        price: '₹600.00',
        tests: ['Liver Function Test (LFT)']
    },
    {
        key: 'kft',
        title: 'Kidney Function Test (KFT/RFT)',
        badge: 'Biochemistry',
        price: '₹500.00',
        tests: ['Kidney Function Test (KFT)']
    },
    {
        key: 'lipid',
        title: 'Complete Lipid Profile',
        badge: 'Biochemistry',
        price: '₹600.00',
        tests: ['Lipid Profile']
    },
    {
        key: 'diabetes',
        title: 'Diabetic Screen Profile',
        badge: 'Biochemistry',
        price: '₹450.00',
        tests: ['HbA1c & Fasting Glucose', 'Urine Routine & Microscopy']
    },
    {
        key: 'fever',
        title: 'Fever & Dengue Profile',
        badge: 'Serology / Lab',
        price: '₹750.00',
        tests: ['Complete Blood Count (CBC)', 'Malaria Antigen (Card Test)', 'Widal Test', 'Dengue NS1 Antigen']
    },
    {
        key: 'radiology_chest',
        title: 'Chest & Cardio Screen',
        badge: 'Radiology / Card',
        price: '₹700.00',
        tests: ['Chest X-Ray PA View', '12-Lead Electrocardiogram (ECG)']
    },
    {
        key: 'executive',
        title: 'Executive Master Health Package',
        badge: 'Comprehensive',
        price: '₹1800.00',
        tests: ['Complete Blood Count (CBC)', 'Liver Function Test (LFT)', 'Kidney Function Test (KFT)', 'Lipid Profile', 'Chest X-Ray PA View', '12-Lead Electrocardiogram (ECG)']
    }
];

let activePackageTargetInstanceId = null;

function openInvestigationPackageModal(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    activePackageTargetInstanceId = ctx.instanceId;

    const list = document.getElementById('invPackageCardsList');
    if (!list) return;

    let html = '';
    INVESTIGATION_PACKAGES.forEach(pkg => {
        html += `
            <div style="background:#fff; border:1px solid #cbd5e1; border-radius:5px; padding:10px; display:flex; flex-direction:column; justify-content:space-between; box-shadow:0 1px 3px rgba(0,0,0,0.05); transition:border-color 0.15s;">
                <div>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                        <span style="font-weight:700; color:#1e3a8a; font-size:12px;">${escapeHtml(pkg.title)}</span>
                        <span style="font-size:10px; background:#e0f2fe; color:#0369a1; padding:1px 6px; border-radius:10px; font-weight:600;">${pkg.badge}</span>
                    </div>
                    <div style="font-size:11px; color:#475569; margin-bottom:8px;">
                        Includes: ${pkg.tests.join(', ')}
                    </div>
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; border-top:1px dashed #e2e8f0; padding-top:6px; margin-top:4px;">
                    <span style="font-weight:700; color:#15803d; font-size:12px;">${pkg.price}</span>
                    <button type="button" class="proc-btn proc-btn-save" style="padding:2px 10px; font-size:11px;" onclick="selectInvestigationPackage('${pkg.key}')">
                        <i class="fa-solid fa-plus"></i> Select Package
                    </button>
                </div>
            </div>
        `;
    });
    list.innerHTML = html;

    const modal = document.getElementById('invPackageModal');
    if (modal) modal.style.display = 'flex';
}

function closeInvPackageModal() {
    const modal = document.getElementById('invPackageModal');
    if (modal) modal.style.display = 'none';
}

function selectInvestigationPackage(pkgKey) {
    const ctx = billingInstances.get(activePackageTargetInstanceId) || resolveContext();
    if (!ctx) return;

    const pkg = INVESTIGATION_PACKAGES.find(p => p.key === pkgKey);
    if (!pkg) return;

    let addedCount = 0;
    pkg.tests.forEach(testName => {
        let matched = allInvestigations.find(t => t.test_name.toLowerCase().includes(testName.toLowerCase()) || testName.toLowerCase().includes(t.test_name.toLowerCase()));
        if (matched) {
            ctx.currentInvestigationItems.push({
                id: matched.id,
                test_code: matched.test_code || '',
                test_name: matched.test_name,
                group: matched.category || 'Laboratory',
                sub_group: matched.sub_category || '',
                cost: parseFloat(matched.standard_rate || 0),
                discount: 0.0,
                paid: parseFloat(matched.standard_rate || 0)
            });
            addedCount++;
        } else {
            ctx.currentInvestigationItems.push({
                id: null,
                test_code: '',
                test_name: testName,
                group: 'Laboratory',
                sub_group: 'Package Item',
                cost: 250.0,
                discount: 0.0,
                paid: 250.0
            });
            addedCount++;
        }
    });

    renderInvSelectedItems(ctx);
    recalcInvTotals(ctx);
    closeInvPackageModal();
    showToast(`Added package: ${pkg.title} (${addedCount} tests)`, 'success');
}

async function saveInvestigationReceipt(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    if (ctx.isSubmitting) return;

    const ptName = (ctx.get('invPtName')?.value || '').trim();
    if (!ptName) {
        showToast('Please enter Patient Name or search patient.', 'warning');
        if (ctx.get('invPtName')) ctx.get('invPtName').focus();
        return;
    }

    const items = ctx.currentInvestigationItems || [];
    if (!Array.isArray(items) || items.length === 0) {
        showToast('Please add at least one investigation test to bill.', 'warning');
        return;
    }

    ctx.isSubmitting = true;
    const saveBtn = ctx.get('invSaveReceiptBtn') || ctx.winEl.querySelector('.proc-btn-save');
    if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
    }

    try {
        const rawPatientFrom = ctx.get('invPatientFrom')?.value || 'Select';
        const rawSource = ctx.get('invSource')?.value || 'OPD';
        const resolvedPatientFrom = (rawPatientFrom && rawPatientFrom !== 'Select') ? rawPatientFrom : rawSource;
        const resolvedSource = (rawPatientFrom && rawPatientFrom !== 'Select') ? rawPatientFrom : (rawSource || 'OPD');
        const isIpdBilling = String(resolvedPatientFrom).trim().toUpperCase() === 'IPD' || String(resolvedSource).trim().toUpperCase() === 'IPD';
        const prof = ctx.currentPatientProfile || {};
        const regDisplay = (ctx.get('invRegNoDisplay')?.value || '').trim();
        const searchVal = (ctx.get('invSearchQuery')?.value || '').trim();
        const looksLikeIpdSearch = /^ip/i.test(searchVal);
        const resolvedUhid = prof.uhid || (!looksLikeIpdSearch && searchVal ? searchVal : null);
        const resolvedIpdNo = isIpdBilling
            ? (prof.ipd_number || prof.available_ipd_number || (regDisplay && regDisplay !== resolvedUhid ? regDisplay : null) || ((looksLikeIpdSearch || (searchVal && searchVal !== resolvedUhid)) ? searchVal : null) || null)
            : null;
        const resolvedRegNo = isIpdBilling
            ? (resolvedIpdNo || regDisplay || resolvedUhid || null)
            : (prof.opd_number || regDisplay || resolvedUhid || null);

        const payload = {
            panel_name: ctx.get('invPanelName')?.value || 'MGU Hospital',
            patient_from: resolvedPatientFrom,
            uhid: resolvedUhid,
            ipd_number: resolvedIpdNo,
            registration_no: resolvedRegNo,
            patient_name: ptName,
            guardian_name: ctx.get('invGuardian')?.value || null,
            room_number: ctx.get('invRoomNo')?.value || null,
            age: ctx.get('invAge')?.value || null,
            gender: ctx.get('invSex')?.value || 'Male',
            department_id: ctx.get('invDepartment')?.value || null,
            department_name: ctx.get('invDepartment')?.selectedOptions?.[0]?.innerText || null,
            unit_name: ctx.get('invUnit')?.value || 'Unit-1',
            doctor_id: ctx.get('invConsultant')?.value || null,
            doctor_name: ctx.get('invConsultant')?.selectedOptions?.[0]?.innerText || null,
            city: ctx.get('invCity')?.value || null,
            mobile_no: ctx.get('invContact')?.value || null,
            address: ctx.get('invAddress')?.value || null,
            source: resolvedSource,
            provisional_diagnosis: ctx.get('invDiagnosis')?.value || null,
            discount_by: ctx.get('invDiscountBy')?.value || null,
            discount_remarks: ctx.get('invDiscountRemarks')?.value || null,
            payment_mode: ctx.get('invPaymentMode')?.value || 'Cash',
            transaction_ref_no: ctx.get('invTransactionRef')?.value || null,
            subtotal_amount: parseFloat(ctx.get('invTotalCharge')?.value || 0),
            discount_amount: parseFloat(ctx.get('invDiscountRs')?.value || 0),
            net_amount: parseFloat(ctx.get('invNetPayable')?.value || 0),
            paid_amount: parseFloat(ctx.get('invPaidAmount')?.value || 0),
            balance_amount: parseFloat(ctx.get('invBalanceAmount')?.value || 0),
            items: items.map(it => ({
                id: it.id,
                test_code: it.test_code,
                test_name: it.test_name,
                group: it.group,
                sub_group: it.sub_group,
                cost: it.cost,
                discount: it.discount,
                discount_percent: it.discount_percent || 0,
                paid: it.paid,
                quantity: 1
            })),
            advice_order_id: ctx.currentAdviceOrder?.order_id || null,
            advice_order_number: ctx.currentAdviceOrder?.order_number || null,
            advice_item_ids: ctx.currentAdviceOrder?.item_ids || null
        };

        const res = await fetch('/api/billing/investigation-receipts', {
            method: 'POST',
            credentials: 'include',
            headers: getBillingAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(payload)
        }).then(r => r.json());

        if (!res.success) {
            showToast(res.message || 'Failed to save investigation receipt.', 'error');
            return;
        }

        showToast(`Investigation Receipt ${res.receipt_no} generated successfully!`, 'success');

        // Show receipt in print preview modal
        showInvReceiptPrintModal(res.receipt, res.items);

        // Refresh any open Investigation Advice windows so statuses update immediately
        billingInstances.forEach(inst => {
            if (inst.type === 'investigation_advice') {
                loadInvestigationAdvices(inst);
            }
        });

        // Reset form for next receipt and return focus to Enter UHID / C.R.No.
        clearInvestigationForm(ctx);
        const searchUhidEl = ctx.get('invSearchQuery');
        window._pendingInvPostPrintFocusEl = searchUhidEl || null;
        if (searchUhidEl) {
            searchUhidEl.focus();
            if (typeof searchUhidEl.select === 'function') searchUhidEl.select();
        }

    } catch (e) {
        console.error("Save investigation receipt error:", e);
        showToast('Server error while saving receipt.', 'error');
    } finally {
        ctx.isSubmitting = false;
        if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Save Receipt';
        }
    }
}

function clearInvestigationForm(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    ctx.currentInvestigationItems = [];
    ctx.currentPatientProfile = null;
    ctx.currentAdviceOrder = null;

    if (ctx.get('invSearchQuery')) ctx.get('invSearchQuery').value = '';
    if (ctx.get('invRegNoDisplay')) ctx.get('invRegNoDisplay').value = '';
    if (ctx.get('invPtName')) ctx.get('invPtName').value = '';
    if (ctx.get('invGuardian')) ctx.get('invGuardian').value = '';
    if (ctx.get('invRoomNo')) ctx.get('invRoomNo').value = '';
    if (ctx.get('invAge')) ctx.get('invAge').value = '';
    if (ctx.get('invCity')) ctx.get('invCity').value = '';
    if (ctx.get('invContact')) ctx.get('invContact').value = '';
    if (ctx.get('invAddress')) ctx.get('invAddress').value = '';
    if (ctx.get('invDiagnosis')) ctx.get('invDiagnosis').value = '';

    clearInvestigationTestsAndTotals(ctx, { focusSearch: false });
    if (ctx.get('invDiscountRemarks')) ctx.get('invDiscountRemarks').value = '';
}

// =========================================================================
// INVESTIGATION UPDATE RECEIPT FUNCTIONS
// =========================================================================

function onInvUpdDepartmentChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const deptId = ctx.get('invUpdDepartment')?.value;
    const docSel = ctx.get('invUpdConsultant');
    if (!docSel) return;
    docSel.innerHTML = '<option value="">-- Select Consultant --</option>';
    allDoctors.forEach(doc => {
        if (!deptId || String(doc.department_id) === String(deptId)) {
            const opt = document.createElement('option');
            opt.value = doc.id;
            opt.innerText = doc.name;
            opt.dataset.deptId = doc.department_id || '';
            docSel.appendChild(opt);
        }
    });
}

function onInvestigationUpdTestSelectChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const sel = ctx.get('invUpdSelectTest');
    if (!sel || !sel.value) {
        clearInvestigationUpdEntryFields(ctx);
        return;
    }
    const opt = sel.selectedOptions[0];
    const rate = parseFloat(opt.dataset.rate || 0);
    const cat = opt.dataset.category || 'Laboratory';
    const sub = opt.dataset.subCategory || '';

    if (ctx.get('invUpdTestGroup')) ctx.get('invUpdTestGroup').value = cat;
    if (ctx.get('invUpdTestSubGroup')) ctx.get('invUpdTestSubGroup').value = sub;
    if (ctx.get('invUpdTestCost')) ctx.get('invUpdTestCost').value = rate.toFixed(2);
    if (ctx.get('invUpdTestDiscount')) ctx.get('invUpdTestDiscount').value = '0.00';
    if (ctx.get('invUpdTestPaid')) ctx.get('invUpdTestPaid').value = rate.toFixed(2);
}

function recalcInvUpdEntryLine(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const cost = parseFloat(ctx.get('invUpdTestCost')?.value || 0);
    const disc = parseFloat(ctx.get('invUpdTestDiscount')?.value || 0);
    const paid = Math.max(0, cost - disc);
    if (ctx.get('invUpdTestPaid')) ctx.get('invUpdTestPaid').value = paid.toFixed(2);
}

function addInvestigationUpdItemToList(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const sel = ctx.get('invUpdSelectTest');
    if (!sel || !sel.value) {
        showToast('Please select a test from the dropdown.', 'warning');
        return;
    }
    const opt = sel.selectedOptions[0];
    const testId = opt.value;
    const testName = opt.dataset.name || opt.innerText;
    const testCode = opt.dataset.code || '';
    const group = ctx.get('invUpdTestGroup')?.value || opt.dataset.category || 'Laboratory';
    const subGroup = ctx.get('invUpdTestSubGroup')?.value || opt.dataset.subCategory || '';
    const cost = parseFloat(ctx.get('invUpdTestCost')?.value || 0);
    const discount = parseFloat(ctx.get('invUpdTestDiscount')?.value || 0);
    const paid = Math.max(0, cost - discount);

    if (!Array.isArray(ctx.currentUpdInvItems)) {
        ctx.currentUpdInvItems = [];
    }

    ctx.currentUpdInvItems.push({
        id: testId,
        test_code: testCode,
        test_name: testName,
        group: group,
        sub_group: subGroup,
        cost: cost,
        discount: discount,
        paid: paid
    });

    renderInvUpdSelectedItems(ctx);
    recalcInvUpdTotals(ctx);
    clearInvestigationUpdEntryFields(ctx);
    if (sel) sel.focus();
}

function removeInvestigationUpdItem(idx, target) {
    const ctx = resolveContext(target);
    if (!ctx || !Array.isArray(ctx.currentUpdInvItems)) return;
    ctx.currentUpdInvItems.splice(idx, 1);
    renderInvUpdSelectedItems(ctx);
    recalcInvUpdTotals(ctx);
}

function clearInvestigationUpdEntryFields(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    if (ctx.get('invUpdSelectTest')) ctx.get('invUpdSelectTest').value = '';
    if (ctx.get('invUpdTestGroup')) ctx.get('invUpdTestGroup').value = '';
    if (ctx.get('invUpdTestSubGroup')) ctx.get('invUpdTestSubGroup').value = '';
    if (ctx.get('invUpdTestCost')) ctx.get('invUpdTestCost').value = '0.00';
    if (ctx.get('invUpdTestDiscount')) ctx.get('invUpdTestDiscount').value = '0.00';
    if (ctx.get('invUpdTestPaid')) ctx.get('invUpdTestPaid').value = '0.00';
}

function renderInvUpdSelectedItems(ctx) {
    const tbody = ctx.get('invUpdItemsTableBody');
    if (!tbody) return;
    const items = ctx.currentUpdInvItems || [];
    if (items.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#94a3b8; padding:12px;">No tests added. Please select test and click Add.</td></tr>';
        return;
    }
    let html = '';
    items.forEach((it, idx) => {
        html += `
            <tr>
                <td style="text-align:center; font-weight:600; color:#64748b;">${idx + 1}</td>
                <td style="font-weight:600; color:#0f172a;">${escapeHtml(it.test_name)}</td>
                <td style="color:#1e3a8a; font-size:10.5px;">${escapeHtml(it.group || '')}</td>
                <td style="color:#475569; font-size:10.5px;">${escapeHtml(it.sub_group || '')}</td>
                <td style="text-align:right; font-weight:600;">₹${parseFloat(it.cost || 0).toFixed(2)}</td>
                <td style="text-align:right; color:#b91c1c;">₹${parseFloat(it.discount || 0).toFixed(2)}</td>
                <td style="text-align:right; font-weight:700; color:#15803d;">₹${parseFloat(it.paid || 0).toFixed(2)}</td>
                <td style="text-align:center;">
                    <button type="button" onclick="removeInvestigationUpdItem(${idx}, this)" title="Remove item" style="border:none; background:transparent; color:#dc2626; cursor:pointer; font-size:12px; padding:2px 4px;">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
}

function recalcInvUpdTotals(ctx) {
    if (!ctx) return;
    const items = ctx.currentUpdInvItems || [];
    let gross = 0;
    let disc = 0;
    items.forEach(it => {
        gross += parseFloat(it.cost || 0);
        disc += parseFloat(it.discount || 0);
    });

    const totalChargeEl = ctx.get('invUpdTotalCharge');
    const discountRsEl = ctx.get('invUpdDiscountRs');
    const netPayableEl = ctx.get('invUpdNetPayable');
    const paidAmountEl = ctx.get('invUpdPaidAmount');
    const balanceAmountEl = ctx.get('invUpdBalanceAmount');
    const statusEl = ctx.get('invUpdPaymentStatus');

    if (totalChargeEl) totalChargeEl.value = gross.toFixed(2);
    if (discountRsEl) discountRsEl.value = disc.toFixed(2);

    const net = Math.max(0, gross - disc);
    if (netPayableEl) netPayableEl.value = net.toFixed(2);

    let currentPaid = parseFloat(paidAmountEl?.value || 0);
    if (paidAmountEl && (currentPaid === 0 || currentPaid > net || items.length === 1)) {
        paidAmountEl.value = net.toFixed(2);
        currentPaid = net;
    }

    const bal = Math.max(0, net - currentPaid);
    if (balanceAmountEl) balanceAmountEl.value = bal.toFixed(2);

    if (statusEl) {
        if (net === 0 || currentPaid >= net) {
            statusEl.value = 'Paid';
        } else if (currentPaid > 0) {
            statusEl.value = 'Partial';
        } else {
            statusEl.value = 'Due';
        }
    }
}

function onInvUpdTotalDiscountChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const gross = parseFloat(ctx.get('invUpdTotalCharge')?.value || 0);
    const disc = parseFloat(ctx.get('invUpdDiscountRs')?.value || 0);
    const net = Math.max(0, gross - disc);
    if (ctx.get('invUpdNetPayable')) ctx.get('invUpdNetPayable').value = net.toFixed(2);

    let currentPaid = parseFloat(ctx.get('invUpdPaidAmount')?.value || 0);
    if (currentPaid > net || currentPaid === 0) {
        if (ctx.get('invUpdPaidAmount')) ctx.get('invUpdPaidAmount').value = net.toFixed(2);
        currentPaid = net;
    }
    const bal = Math.max(0, net - currentPaid);
    if (ctx.get('invUpdBalanceAmount')) ctx.get('invUpdBalanceAmount').value = bal.toFixed(2);

    const statusEl = ctx.get('invUpdPaymentStatus');
    if (statusEl) {
        if (net === 0 || currentPaid >= net) {
            statusEl.value = 'Paid';
        } else if (currentPaid > 0) {
            statusEl.value = 'Partial';
        } else {
            statusEl.value = 'Due';
        }
    }
}

function onInvUpdPaidAmountChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const net = parseFloat(ctx.get('invUpdNetPayable')?.value || 0);
    const paid = parseFloat(ctx.get('invUpdPaidAmount')?.value || 0);
    const bal = Math.max(0, net - paid);
    if (ctx.get('invUpdBalanceAmount')) ctx.get('invUpdBalanceAmount').value = bal.toFixed(2);

    const statusEl = ctx.get('invUpdPaymentStatus');
    if (statusEl) {
        if (net === 0 || paid >= net) {
            statusEl.value = 'Paid';
        } else if (paid > 0) {
            statusEl.value = 'Partial';
        } else {
            statusEl.value = 'Due';
        }
    }
}

function onInvUpdPaymentModeChange(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const mode = ctx.get('invUpdPaymentMode')?.value;
    const ref = ctx.get('invUpdTransactionRef');
    if (ref) {
        if (mode && mode !== 'Cash') {
            ref.style.display = 'block';
            ref.placeholder = `${mode} Ref / Txn No.`;
        } else {
            ref.style.display = 'none';
        }
    }
}

// Search Investigation Receipts for Update
async function searchInvestigationUpdateReceipts(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    const rNo = (ctx.get('invUpdSearchReceiptNo')?.value || '').trim();
    const uhid = (ctx.get('invUpdSearchUhid')?.value || '').trim();
    const patientFrom = ctx.get('invUpdPatientFrom')?.value || 'Select';

    let url = `/api/billing/investigation-receipts?limit=30`;
    if (rNo) url += `&receipt_no=${encodeURIComponent(rNo)}`;
    if (uhid) url += `&query=${encodeURIComponent(uhid)}`;
    if (patientFrom && patientFrom !== 'Select') url += `&patient_from=${encodeURIComponent(patientFrom)}`;

    const tbody = ctx.get('invUpdReceiptsTableBody');
    if (!tbody) return;

    tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; padding:10px; color:#1e40af;"><i class="fa-solid fa-spinner fa-spin"></i> Searching investigation receipts...</td></tr>`;

    try {
        const res = await fetch(url, {
            credentials: 'include',
            headers: getBillingAuthHeaders()
        }).then(r => r.json());

        if (!res.success || !res.receipts || res.receipts.length === 0) {
            tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; color:#64748b; padding:12px; font-style:italic;">No matching investigation receipts found</td></tr>`;
            return;
        }

        tbody.innerHTML = res.receipts.map(rcp => {
            const rcpId = rcp.id;
            const rcpNo = sanitizeHtml(rcp.receipt_no);
            const uhidCr = sanitizeHtml(rcp.uhid || rcp.registration_no || '-');
            const ptName = sanitizeHtml(rcp.patient_name || '-');
            const source = sanitizeHtml(rcp.source || rcp.patient_from || 'OPD');
            const age = rcp.age ? rcp.age : '-';
            const sex = sanitizeHtml(rcp.gender || '-');
            const mobile = sanitizeHtml(rcp.mobile_no || '-');
            const doc = sanitizeHtml(rcp.doctor_name || '-');
            const net = parseFloat(rcp.net_amount || 0).toFixed(2);
            const paid = parseFloat(rcp.paid_amount || 0).toFixed(2);
            const status = sanitizeHtml(rcp.status || 'Paid');
            const dateStr = sanitizeHtml(rcp.receipt_date || '-');

            let statusColor = '#15803d';
            let statusBg = '#dcfce7';
            if (status === 'Partial') {
                statusColor = '#b45309';
                statusBg = '#fef3c7';
            } else if (status === 'Due') {
                statusColor = '#b91c1c';
                statusBg = '#fee2e2';
            }

            return `
                <tr style="cursor:pointer;" onclick="loadInvestigationReceiptForUpdate(${rcpId}, '${ctx.instanceId}')" title="Click to edit receipt ${rcpNo}">
                    <td>${dateStr}</td>
                    <td style="font-weight:600; color:#1e3a8a;">${rcpNo}</td>
                    <td>${uhidCr}</td>
                    <td style="font-weight:600;">${ptName}</td>
                    <td><span style="background:#e0f2fe; color:#0369a1; padding:1px 6px; border-radius:3px; font-size:10.5px;">${source}</span></td>
                    <td>${age}</td>
                    <td>${sex}</td>
                    <td>${mobile}</td>
                    <td>${doc}</td>
                    <td style="text-align:right; font-weight:600;">₹${net}</td>
                    <td style="text-align:right; font-weight:700; color:#15803d;">₹${paid}</td>
                    <td><span style="background:${statusBg}; color:${statusColor}; padding:1px 6px; border-radius:3px; font-size:10.5px; font-weight:600;">${status}</span></td>
                    <td style="text-align:center;" onclick="event.stopPropagation(); loadInvestigationReceiptForUpdate(${rcpId}, '${ctx.instanceId}')">
                        <button type="button" class="proc-search-btn" style="padding:2px 8px; font-size:10.5px;" title="Load Receipt">
                            <i class="fa-solid fa-hand-pointer"></i> Select
                        </button>
                    </td>
                </tr>
            `;
        }).join('');
    } catch (e) {
        console.error("Search Investigation Update Receipts Error:", e);
        tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; color:#dc2626; padding:10px;">Error searching receipts. Please try again.</td></tr>`;
    }
}

// Load a specific investigation receipt into Update Form
async function loadInvestigationReceiptForUpdate(receiptId, ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    try {
        const res = await fetch(`/api/billing/investigation-receipts/${receiptId}`, {
            credentials: 'include',
            headers: getBillingAuthHeaders()
        }).then(r => r.json());

        if (!res.success || !res.receipt) {
            showToast('Failed to load investigation receipt details.', 'error');
            return;
        }

        const rcp = res.receipt;
        ctx.currentUpdLoadedInvReceipt = rcp;
        if (ctx.get('invUpdCurrentReceiptId')) ctx.get('invUpdCurrentReceiptId').value = rcp.id;

        // Search & panel
        if (ctx.get('invUpdSearchReceiptNo')) ctx.get('invUpdSearchReceiptNo').value = rcp.receipt_no;
        if (ctx.get('invUpdSearchUhid')) ctx.get('invUpdSearchUhid').value = rcp.uhid || rcp.registration_no || '';
        if (ctx.get('invUpdRegNo')) ctx.get('invUpdRegNo').value = rcp.registration_no || rcp.uhid || '--';
        if (rcp.patient_from && ctx.get('invUpdPatientFrom')) ctx.get('invUpdPatientFrom').value = rcp.patient_from;
        if (rcp.panel_name && ctx.get('invUpdPanelName')) ctx.get('invUpdPanelName').value = rcp.panel_name;

        // Patient details
        if (ctx.get('invUpdPtName')) ctx.get('invUpdPtName').value = rcp.patient_name || '';
        if (ctx.get('invUpdGuardian')) ctx.get('invUpdGuardian').value = rcp.guardian_name || '';
        if (ctx.get('invUpdRoomNo')) ctx.get('invUpdRoomNo').value = rcp.room_number || '';
        if (ctx.get('invUpdAge')) ctx.get('invUpdAge').value = rcp.age || '';
        if (ctx.get('invUpdSex')) {
            const g = (rcp.gender || '').trim();
            const matchOpt = Array.from(ctx.get('invUpdSex').options).find(o => o.value.toLowerCase() === g.toLowerCase());
            ctx.get('invUpdSex').value = matchOpt ? matchOpt.value : (g || 'Male');
        }
        if (ctx.get('invUpdCity')) ctx.get('invUpdCity').value = rcp.city || '';
        if (ctx.get('invUpdContact')) ctx.get('invUpdContact').value = rcp.mobile_no || '';
        if (ctx.get('invUpdAddress')) ctx.get('invUpdAddress').value = rcp.address || '';
        if (ctx.get('invUpdState')) ctx.get('invUpdState').value = rcp.state || '';
        if (ctx.get('invUpdSource')) ctx.get('invUpdSource').value = rcp.source || rcp.patient_from || 'OPD';
        if (ctx.get('invUpdDiagnosis')) ctx.get('invUpdDiagnosis').value = rcp.provisional_diagnosis || '';

        // Department & Consultant
        if (rcp.department_name && ctx.get('invUpdDepartment')) {
            const deptOpt = Array.from(ctx.get('invUpdDepartment').options).find(o => o.text.trim().toLowerCase() === rcp.department_name.trim().toLowerCase());
            if (deptOpt) {
                ctx.get('invUpdDepartment').value = deptOpt.value;
                onInvUpdDepartmentChange(ctx);
            }
        }
        if (rcp.doctor_name && ctx.get('invUpdConsultant')) {
            const docOpt = Array.from(ctx.get('invUpdConsultant').options).find(o => o.text.trim().toLowerCase() === rcp.doctor_name.trim().toLowerCase());
            if (docOpt) ctx.get('invUpdConsultant').value = docOpt.value;
        }
        if (rcp.unit_name && ctx.get('invUpdUnit')) ctx.get('invUpdUnit').value = rcp.unit_name;

        // Line items
        ctx.currentUpdInvItems = (res.items || []).map(it => ({
            id: it.investigation_id || it.id,
            test_code: it.investigation_code || '',
            test_name: it.investigation_name || '',
            group: it.category || 'Laboratory',
            sub_group: it.sub_category || '',
            cost: parseFloat(it.rate || it.amount || 0),
            discount: parseFloat(it.discount_amount || 0),
            paid: parseFloat(it.net_amount || (it.amount - it.discount_amount) || 0)
        }));

        renderInvUpdSelectedItems(ctx);

        // Payment fields
        if (ctx.get('invUpdDiscountBy')) ctx.get('invUpdDiscountBy').value = rcp.discount_by || '';
        if (ctx.get('invUpdDiscountRemarks')) ctx.get('invUpdDiscountRemarks').value = rcp.discount_remarks || '';
        if (ctx.get('invUpdPaymentMode')) {
            ctx.get('invUpdPaymentMode').value = rcp.payment_mode || 'Cash';
            onInvUpdPaymentModeChange(ctx);
        }
        if (ctx.get('invUpdTransactionRef')) ctx.get('invUpdTransactionRef').value = rcp.transaction_ref_no || '';

        if (ctx.get('invUpdTotalCharge')) ctx.get('invUpdTotalCharge').value = parseFloat(rcp.subtotal_amount || 0).toFixed(2);
        if (ctx.get('invUpdDiscountRs')) ctx.get('invUpdDiscountRs').value = parseFloat(rcp.discount_amount || 0).toFixed(2);
        if (ctx.get('invUpdNetPayable')) ctx.get('invUpdNetPayable').value = parseFloat(rcp.net_amount || 0).toFixed(2);
        if (ctx.get('invUpdPaidAmount')) ctx.get('invUpdPaidAmount').value = parseFloat(rcp.paid_amount || 0).toFixed(2);
        if (ctx.get('invUpdBalanceAmount')) ctx.get('invUpdBalanceAmount').value = parseFloat(rcp.balance_amount || 0).toFixed(2);
        if (ctx.get('invUpdPaymentStatus')) ctx.get('invUpdPaymentStatus').value = rcp.status || 'Paid';

        showToast(`Loaded Investigation Receipt: ${rcp.receipt_no}`, 'info');
    } catch (e) {
        console.error("Load Investigation Receipt For Update Error:", e);
        showToast('Error loading investigation receipt details.', 'error');
    }
}

// Submit Update Investigation Receipt
async function submitUpdateInvestigationReceipt(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    if (ctx.isSubmitting) return;

    const receiptId = ctx.get('invUpdCurrentReceiptId')?.value;
    if (!receiptId) {
        showToast('Please search and select an investigation receipt to update.', 'warning');
        return;
    }

    const patientName = (ctx.get('invUpdPtName')?.value || '').trim();
    if (!patientName) {
        showToast('Patient Name is required.', 'warning');
        ctx.get('invUpdPtName')?.focus();
        return;
    }

    if (!ctx.currentUpdInvItems || ctx.currentUpdInvItems.length === 0) {
        showToast('At least one investigation item is required.', 'warning');
        return;
    }

    ctx.isSubmitting = true;
    try {
        const deptSel = ctx.get('invUpdDepartment');
        const deptId = deptSel?.value || null;
        const deptName = deptSel?.selectedIndex > 0 ? deptSel.options[deptSel.selectedIndex].text : null;

        const docSel = ctx.get('invUpdConsultant');
        const docId = docSel?.value || null;
        const docName = docSel?.selectedIndex > 0 ? docSel.options[docSel.selectedIndex].text : null;

        const gross = parseFloat(ctx.get('invUpdTotalCharge')?.value) || 0;
        const disc = parseFloat(ctx.get('invUpdDiscountRs')?.value) || 0;
        const net = parseFloat(ctx.get('invUpdNetPayable')?.value) || 0;
        const paid = parseFloat(ctx.get('invUpdPaidAmount')?.value) || 0;
        const bal = parseFloat(ctx.get('invUpdBalanceAmount')?.value) || 0;

        const payload = {
            patient_name: patientName,
            gender: ctx.get('invUpdSex')?.value || 'Male',
            age: parseInt(ctx.get('invUpdAge')?.value, 10) || null,
            guardian_name: ctx.get('invUpdGuardian')?.value.trim() || '',
            room_number: ctx.get('invUpdRoomNo')?.value.trim() || '',
            city: ctx.get('invUpdCity')?.value.trim() || '',
            address: ctx.get('invUpdAddress')?.value.trim() || '',
            state: ctx.get('invUpdState')?.value.trim() || '',
            mobile_no: ctx.get('invUpdContact')?.value.trim() || '',
            patient_from: ctx.get('invUpdPatientFrom')?.value || 'OPD',
            source: ctx.get('invUpdSource')?.value || 'OPD',
            provisional_diagnosis: ctx.get('invUpdDiagnosis')?.value.trim() || '',
            doctor_id: docId,
            doctor_name: docName,
            department_id: deptId,
            department_name: deptName,
            unit_name: ctx.get('invUpdUnit')?.value || 'Unit-1',
            panel_name: ctx.get('invUpdPanelName')?.value || 'MGU Hospital',
            discount_by: ctx.get('invUpdDiscountBy')?.value || '',
            discount_remarks: ctx.get('invUpdDiscountRemarks')?.value.trim() || '',
            subtotal_amount: gross,
            discount_amount: disc,
            net_amount: net,
            paid_amount: paid,
            balance_amount: bal,
            payment_mode: ctx.get('invUpdPaymentMode')?.value || 'Cash',
            transaction_ref_no: ctx.get('invUpdTransactionRef')?.value.trim() || '',
            items: ctx.currentUpdInvItems
        };

        const res = await fetch(`/api/billing/investigation-receipts/${receiptId}`, {
            method: 'PUT',
            credentials: 'include',
            headers: getBillingAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(payload)
        }).then(r => r.json());

        if (!res.success) {
            showToast(res.message || 'Failed to update receipt.', 'error');
            return;
        }

        showToast(res.message || 'Investigation receipt updated successfully!', 'success');
        searchInvestigationUpdateReceipts(ctx);
        loadInvestigationReceiptForUpdate(receiptId, ctx);
    } catch (e) {
        console.error("Submit Update Investigation Receipt Error:", e);
        showToast('Network error while updating investigation receipt.', 'error');
    } finally {
        ctx.isSubmitting = false;
    }
}

// Clear Update Investigation Form
function clearUpdateInvestigationForm(ctxArg = null, silent = false) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    ctx.currentUpdLoadedInvReceipt = null;
    ctx.currentUpdInvItems = [];

    const fields = [
        'invUpdCurrentReceiptId', 'invUpdSearchReceiptNo', 'invUpdSearchUhid', 'invUpdRegNo',
        'invUpdPtName', 'invUpdGuardian', 'invUpdRoomNo', 'invUpdAge',
        'invUpdCity', 'invUpdContact', 'invUpdAddress', 'invUpdState', 'invUpdDiagnosis',
        'invUpdDiscountRemarks', 'invUpdTransactionRef'
    ];
    fields.forEach(f => {
        const el = ctx.get(f);
        if (el) el.value = '';
    });

    if (ctx.get('invUpdSex')) ctx.get('invUpdSex').value = 'Male';
    if (ctx.get('invUpdPatientFrom')) ctx.get('invUpdPatientFrom').value = 'OPD';
    if (ctx.get('invUpdPanelName')) ctx.get('invUpdPanelName').value = 'MGU Hospital';
    if (ctx.get('invUpdSource')) ctx.get('invUpdSource').value = 'OPD';
    if (ctx.get('invUpdUnit')) ctx.get('invUpdUnit').value = 'Unit-1';
    if (ctx.get('invUpdPaymentMode')) ctx.get('invUpdPaymentMode').value = 'Cash';
    if (ctx.get('invUpdPaymentStatus')) ctx.get('invUpdPaymentStatus').value = 'Paid';
    if (ctx.get('invUpdDiscountBy')) ctx.get('invUpdDiscountBy').value = '';

    if (ctx.get('invUpdTotalCharge')) ctx.get('invUpdTotalCharge').value = '0.00';
    if (ctx.get('invUpdDiscountRs')) ctx.get('invUpdDiscountRs').value = '0.00';
    if (ctx.get('invUpdNetPayable')) ctx.get('invUpdNetPayable').value = '0.00';
    if (ctx.get('invUpdPaidAmount')) ctx.get('invUpdPaidAmount').value = '0.00';
    if (ctx.get('invUpdBalanceAmount')) ctx.get('invUpdBalanceAmount').value = '0.00';

    clearInvestigationUpdEntryFields(ctx);
    renderInvUpdSelectedItems(ctx);

    if (!silent) {
        showToast('Update form cleared.', 'info');
    }
}

function showInvReceiptPrintModal(receipt, items, isDuplicate = false) {
    window._pendingInvPostPrintFocusEl = null;
    const modal = document.getElementById('invReceiptModal');
    const printArea = document.getElementById('invReceiptPrintArea');
    if (!modal || !printArea) return;

    const r = receipt || {};
    const itList = Array.isArray(items) ? items : [];

    let rowsHtml = '';
    itList.forEach((it, idx) => {
        rowsHtml += `
            <tr>
                <td style="border:1px solid #cbd5e1; padding:4px 8px; text-align:center;">${idx + 1}</td>
                <td style="border:1px solid #cbd5e1; padding:4px 8px; font-weight:600;">${escapeHtml(it.investigation_name || it.test_name)}</td>
                <td style="border:1px solid #cbd5e1; padding:4px 8px;">${escapeHtml(it.category || '')}</td>
                <td style="border:1px solid #cbd5e1; padding:4px 8px;">${escapeHtml(it.sub_category || '')}</td>
                <td style="border:1px solid #cbd5e1; padding:4px 8px; text-align:right;">₹${parseFloat(it.rate || it.cost || 0).toFixed(2)}</td>
                <td style="border:1px solid #cbd5e1; padding:4px 8px; text-align:right;">₹${parseFloat(it.discount_amount || it.discount || 0).toFixed(2)}</td>
                <td style="border:1px solid #cbd5e1; padding:4px 8px; text-align:right; font-weight:600;">₹${parseFloat(it.net_amount || it.paid || 0).toFixed(2)}</td>
            </tr>
        `;
    });

    const duplicateBanner = isDuplicate ? `
        <div style="background:#fee2e2; border:1.5px dashed #dc2626; color:#991b1b; padding:6px 12px; margin-bottom:10px; border-radius:4px; font-weight:bold; font-size:12px; display:flex; justify-content:space-between; align-items:center;">
            <span><i class="fa-solid fa-copy"></i> *** DUPLICATE RECEIPT COPY ***</span>
            <span style="font-size:11px; font-weight:normal; color:#7f1d1d;">Re-issued On: ${new Date().toLocaleString('en-IN')}</span>
        </div>
    ` : '';

    printArea.innerHTML = `
        <div style="border:2px solid #1e3a8a; border-radius:6px; padding:15px; background:#fff; position:relative;">
            ${duplicateBanner}
            <!-- Hospital Header -->
            <div style="text-align:center; border-bottom:2px solid #1e3a8a; padding-bottom:8px; margin-bottom:12px;">
                <div style="font-size:18px; font-weight:bold; color:#1e3a8a; text-transform:uppercase;">Mahatma Gandhi University Hospital</div>
                <div style="font-size:11px; color:#475569;">Diagnostic & Investigation Billing Services</div>
                <div style="font-size:14px; font-weight:700; color:#0f172a; margin-top:4px; text-decoration:underline;">INVESTIGATION BILLING RECEIPT ${isDuplicate ? '(DUPLICATE COPY)' : ''}</div>
            </div>

            <!-- Receipt Meta -->
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; font-size:11.5px; margin-bottom:12px; background:#f8fafc; padding:8px; border-radius:4px; border:1px solid #e2e8f0;">
                <div><strong>Receipt No:</strong> <span style="font-family:monospace; font-weight:bold; color:#1e3a8a;">${r.receipt_no || '-'}</span></div>
                <div><strong>Date & Time:</strong> ${formatGlobalDate(r.receipt_date || '')} ${r.receipt_time || ''}</div>
                ${buildReceiptPatientIdsHtml(r, { uhidFallback: '-', ipdFallback: '-', opdSpanFull: true })}
                <div><strong>Patient Name:</strong> <span style="font-weight:bold; text-transform:uppercase;">${escapeHtml(r.patient_name || '-')}</span></div>
                <div><strong>Age / Sex:</strong> ${r.age || '-'} Yrs / ${r.gender || '-'}</div>
                <div><strong>Guardian:</strong> ${escapeHtml(r.guardian_name || '-')}</div>
                <div><strong>Room / Bed:</strong> ${escapeHtml(r.room_number || '-')}</div>
                <div><strong>Department:</strong> ${escapeHtml(r.department_name || '-')} (${r.unit_name || 'Unit-1'})</div>
                <div><strong>Consultant:</strong> ${escapeHtml(r.doctor_name || '-')}</div>
                <div><strong>Ref. By:</strong> ${escapeHtml(r.ref_by || 'Self / Hospital')}</div>
                <div><strong>Panel / Source:</strong> ${escapeHtml(r.panel_name || 'Normal')} / ${escapeHtml(r.source || 'OPD')}</div>
                <div><strong>City / State:</strong> ${escapeHtml(r.city || '-')}${r.state ? ', ' + escapeHtml(r.state) : ''}</div>
                <div><strong>Payment Mode:</strong> ${r.payment_mode || 'Cash'} ${r.transaction_ref_no ? `(${r.transaction_ref_no})` : ''}</div>
            </div>

            <!-- Items Table -->
            <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:12px;">
                <thead>
                    <tr style="background:#1e3a8a; color:#fff;">
                        <th style="border:1px solid #1e3a8a; padding:5px 8px; width:30px;">#</th>
                        <th style="border:1px solid #1e3a8a; padding:5px 8px; text-align:left;">Investigation Test Name</th>
                        <th style="border:1px solid #1e3a8a; padding:5px 8px; text-align:left; width:90px;">Group</th>
                        <th style="border:1px solid #1e3a8a; padding:5px 8px; text-align:left; width:95px;">Sub Group</th>
                        <th style="border:1px solid #1e3a8a; padding:5px 8px; text-align:right; width:65px;">Cost</th>
                        <th style="border:1px solid #1e3a8a; padding:5px 8px; text-align:right; width:65px;">Discount</th>
                        <th style="border:1px solid #1e3a8a; padding:5px 8px; text-align:right; width:70px;">Net (₹)</th>
                    </tr>
                </thead>
                <tbody>
                    ${rowsHtml}
                </tbody>
            </table>

            <!-- Financial Summary -->
            <div style="display:flex; justify-content:flex-end; margin-top:8px;">
                <div style="width:240px; font-size:11.5px; background:#f8fafc; padding:8px; border:1px solid #cbd5e1; border-radius:4px;">
                    <div style="display:flex; justify-content:space-between; margin-bottom:3px;">
                        <span>Total Charge:</span>
                        <span>₹${parseFloat(r.subtotal_amount || 0).toFixed(2)}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; margin-bottom:3px; color:#b91c1c;">
                        <span>Total Discount:</span>
                        <span>₹${parseFloat(r.discount_amount || 0).toFixed(2)}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; font-weight:bold; border-top:1px solid #cbd5e1; padding-top:3px; margin-bottom:3px; color:#1e3a8a;">
                        <span>Net Payable:</span>
                        <span>₹${parseFloat(r.net_amount || 0).toFixed(2)}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; font-weight:bold; color:#15803d; margin-bottom:3px;">
                        <span>Amount Paid:</span>
                        <span>₹${parseFloat(r.paid_amount || 0).toFixed(2)}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; font-weight:bold; color:#b91c1c; border-top:1px dashed #cbd5e1; padding-top:3px;">
                        <span>Balance Due:</span>
                        <span>₹${parseFloat(r.balance_amount || 0).toFixed(2)}</span>
                    </div>
                </div>
            </div>

            <!-- Footer Signatures -->
            <div style="display:flex; justify-content:space-between; margin-top:25px; font-size:10.5px; color:#475569; padding-top:10px; border-top:1px dashed #cbd5e1;">
                <div>Cashier: <strong>${r.created_by || 'ADMIN'}</strong> • Computer Generated Receipt ${isDuplicate ? '(Duplicate Copy)' : ''}</div>
                <div style="border-top:1px solid #94a3b8; width:150px; text-align:center; padding-top:2px;">Authorized Signatory</div>
            </div>
        </div>
    `;

    modal.style.display = 'flex';
}

function closeInvPrintModal() {
    const modal = document.getElementById('invReceiptModal');
    if (modal) modal.style.display = 'none';
    const nextFocus = window._pendingInvPostPrintFocusEl;
    window._pendingInvPostPrintFocusEl = null;
    if (nextFocus && typeof nextFocus.focus === 'function') {
        nextFocus.focus();
        if (typeof nextFocus.select === 'function') nextFocus.select();
    }
}

function printInvReceipt() {
    const printArea = document.getElementById('invReceiptPrintArea');
    if (!printArea) return;
    const printWin = window.open('', '_blank', 'width=800,height=600');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Investigation Billing Receipt</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; margin: 20px; }
                table { width: 100%; border-collapse: collapse; }
                th, td { padding: 5px; font-size: 11.5px; }
            </style>
        </head>
        <body>
            ${printArea.innerHTML}
        </body>
        </html>
    `);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
        printWin.print();
        printWin.close();
    }, 250);
}

async function viewBilledInvReceipt(receiptNo) {
    if (!receiptNo) return;
    try {
        const res = await fetch(`/api/billing/investigation-receipts/${encodeURIComponent(receiptNo)}`, {
            credentials: 'include',
            headers: getBillingAuthHeaders()
        }).then(r => r.json());
        if (res.success && res.receipt) {
            showInvReceiptPrintModal(res.receipt, res.items);
        } else {
            showToast(`Could not load receipt ${receiptNo}`, 'warning');
        }
    } catch (e) {
        console.error("View billed investigation receipt error:", e);
    }
}

// =========================================================================
// 8.B INVESTIGATION BILLING — DUPLICATE RECEIPT INSTANCE LOGIC
// =========================================================================

async function searchInvestigationDuplicateReceipt(receiptNoToSearch = null, ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    if (receiptNoToSearch && typeof receiptNoToSearch === 'string') {
        const rEl = ctx.get('invDupSearchReceiptNo');
        if (rEl) rEl.value = receiptNoToSearch.trim();
    }

    const rNoInput = (ctx.get('invDupSearchReceiptNo')?.value || '').trim();
    const uhidInput = (ctx.get('invDupSearchUhid')?.value || '').trim();

    if (!rNoInput && !uhidInput) {
        showToast('Please enter Lab R. No. or UHID / CR No. to search.', 'warning');
        return;
    }

    try {
        const authHeaders = getBillingAuthHeaders();
        let targetReceiptNo = rNoInput;

        // If user searched by UHID instead of Lab Receipt No
        if (!targetReceiptNo && uhidInput) {
            const listRes = await fetch(`/api/billing/investigation-receipts?uhid=${encodeURIComponent(uhidInput)}&limit=1`, {
                credentials: 'include',
                headers: authHeaders
            }).then(r => r.json());

            if (!listRes.success || !listRes.receipts || listRes.receipts.length === 0) {
                showToast(`No investigation receipt found for UHID: ${uhidInput}`, 'warning');
                return;
            }
            targetReceiptNo = listRes.receipts[0].receipt_no;
        }

        const res = await fetch(`/api/billing/investigation-receipts/${encodeURIComponent(targetReceiptNo)}`, {
            credentials: 'include',
            headers: authHeaders
        }).then(r => r.json());

        if (res.success && res.receipt) {
            populateInvDuplicateReceiptData(ctx, res.receipt, res.items || []);
            showToast(`Loaded Investigation Receipt: ${res.receipt.receipt_no}`, 'success');
        } else {
            showToast(res.message || `Investigation receipt ${targetReceiptNo} not found.`, 'warning');
        }
    } catch (e) {
        console.error("Search investigation duplicate receipt error:", e);
        showToast('Error searching investigation receipt.', 'error');
    }
}

function populateInvDuplicateReceiptData(ctx, rcp, items) {
    ctx.currentDuplicateReceipt = rcp;
    ctx.currentDuplicateItems = Array.isArray(items) ? items : [];

    // Top Bar
    if (ctx.get('invDupSearchReceiptNo')) ctx.get('invDupSearchReceiptNo').value = rcp.receipt_no || '';
    if (ctx.get('invDupSearchUhid')) ctx.get('invDupSearchUhid').value = rcp.uhid || '';
    if (ctx.get('invDupPatientFrom')) ctx.get('invDupPatientFrom').value = rcp.patient_from || rcp.source || 'OPD';
    if (ctx.get('invDupReceiptDate')) ctx.get('invDupReceiptDate').value = formatGlobalDate(rcp.receipt_date || rcp.created_at || '');
    if (ctx.get('invDupReceiptTime')) ctx.get('invDupReceiptTime').value = rcp.receipt_time || '';

    // Status Badge
    const badge = ctx.get('invDupReceiptStatusBadge');
    if (badge) {
        badge.style.display = 'inline-block';
        badge.innerText = (rcp.status || 'Paid').toUpperCase();
        if (rcp.status === 'Paid') {
            badge.style.background = '#dcfce7';
            badge.style.color = '#15803d';
            badge.style.border = '1px solid #86efac';
        } else if (rcp.status === 'Partial') {
            badge.style.background = '#fef3c7';
            badge.style.color = '#b45309';
            badge.style.border = '1px solid #fde68a';
        } else {
            badge.style.background = '#fee2e2';
            badge.style.color = '#b91c1c';
            badge.style.border = '1px solid #fca5a5';
        }
    }

    // Patient Details (13 Fields)
    if (ctx.get('invDupPtName')) ctx.get('invDupPtName').value = rcp.patient_name || '';
    if (ctx.get('invDupGuardian')) ctx.get('invDupGuardian').value = rcp.guardian_name || '';
    if (ctx.get('invDupCity')) ctx.get('invDupCity').value = rcp.city || '';
    if (ctx.get('invDupAddress')) ctx.get('invDupAddress').value = rcp.address || '';
    if (ctx.get('invDupState')) ctx.get('invDupState').value = rcp.state || 'Rajasthan';
    if (ctx.get('invDupRoomNo')) ctx.get('invDupRoomNo').value = rcp.room_number || '';
    if (ctx.get('invDupAge')) ctx.get('invDupAge').value = rcp.age || '';
    if (ctx.get('invDupSex')) ctx.get('invDupSex').value = rcp.gender || '';
    if (ctx.get('invDupContact')) ctx.get('invDupContact').value = rcp.mobile_no || '';
    if (ctx.get('invDupSource')) ctx.get('invDupSource').value = rcp.source || rcp.patient_from || 'OPD';
    if (ctx.get('invDupRefBy')) ctx.get('invDupRefBy').value = rcp.ref_by || 'Self / Hospital';
    if (ctx.get('invDupDepartment')) ctx.get('invDupDepartment').value = rcp.department_name || '';
    if (ctx.get('invDupConsultant')) ctx.get('invDupConsultant').value = rcp.doctor_name || '';

    // Build Group and Subgroup Filter Dropdowns
    const groupFilter = ctx.get('invDupTestGroupFilter');
    const subGroupFilter = ctx.get('invDupTestSubGroupFilter');
    const groups = new Set();
    const subGroups = new Set();
    ctx.currentDuplicateItems.forEach(it => {
        if (it.category) groups.add(it.category);
        if (it.sub_category) subGroups.add(it.sub_category);
    });

    if (groupFilter) {
        groupFilter.innerHTML = '<option value="All">All Groups</option>';
        groups.forEach(g => {
            const opt = document.createElement('option');
            opt.value = g;
            opt.innerText = g;
            groupFilter.appendChild(opt);
        });
    }

    if (subGroupFilter) {
        subGroupFilter.innerHTML = '<option value="All">All Sub Groups</option>';
        subGroups.forEach(sg => {
            const opt = document.createElement('option');
            opt.value = sg;
            opt.innerText = sg;
            subGroupFilter.appendChild(opt);
        });
    }

    // Render items table
    renderInvDupItemsTable(ctx);

    // Payment Section
    if (ctx.get('invDupPaymentModeDisplay')) ctx.get('invDupPaymentModeDisplay').innerText = rcp.payment_mode || 'Cash';
    if (ctx.get('invDupDiscountBy')) ctx.get('invDupDiscountBy').value = rcp.discount_by || '';
    if (ctx.get('invDupDiscountRemarks')) ctx.get('invDupDiscountRemarks').value = rcp.discount_remarks || '';
    if (ctx.get('invDupTotalCharge')) ctx.get('invDupTotalCharge').value = parseFloat(rcp.subtotal_amount || 0).toFixed(2);
    if (ctx.get('invDupDiscountRs')) ctx.get('invDupDiscountRs').value = parseFloat(rcp.discount_amount || 0).toFixed(2);
    if (ctx.get('invDupNetPayable')) ctx.get('invDupNetPayable').value = parseFloat(rcp.net_amount || 0).toFixed(2);
    if (ctx.get('invDupPaidAmount')) ctx.get('invDupPaidAmount').value = parseFloat(rcp.paid_amount || 0).toFixed(2);
    if (ctx.get('invDupBalanceAmount')) ctx.get('invDupBalanceAmount').value = parseFloat(rcp.balance_amount || 0).toFixed(2);
    if (ctx.get('invDupPaymentStatus')) ctx.get('invDupPaymentStatus').value = rcp.status || 'Paid';
}

function renderInvDupItemsTable(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    const tbody = ctx.get('invDupItemsTableBody');
    const badge = ctx.get('invDupTestCountBadge');
    if (!tbody) return;

    const items = ctx.currentDuplicateItems || [];
    const grpFilter = ctx.get('invDupTestGroupFilter')?.value || 'All';
    const subFilter = ctx.get('invDupTestSubGroupFilter')?.value || 'All';

    const filtered = items.filter(it => {
        if (grpFilter !== 'All' && it.category !== grpFilter) return false;
        if (subFilter !== 'All' && it.sub_category !== subFilter) return false;
        return true;
    });

    if (badge) badge.innerText = String(filtered.length);

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:#94a3b8; padding:15px;">${items.length === 0 ? 'Please search Lab R. No. or UHID / CR No. to load receipt tests.' : 'No tests match selected group/subgroup filter.'}</td></tr>`;
        return;
    }

    let html = '';
    filtered.forEach((it, idx) => {
        html += `
            <tr style="border-bottom:1px solid #e2e8f0;">
                <td style="text-align:center; color:#64748b; font-weight:600;">${idx + 1}</td>
                <td style="font-weight:600; color:#0f172a;">${escapeHtml(it.investigation_name || it.test_name)}</td>
                <td style="color:#475569;">${escapeHtml(it.category || '-')}</td>
                <td style="color:#475569;">${escapeHtml(it.sub_category || '-')}</td>
                <td style="text-align:right; font-weight:600; color:#1e3a8a;">₹${parseFloat(it.rate || it.cost || 0).toFixed(2)}</td>
                <td style="text-align:right; color:#b91c1c;">₹${parseFloat(it.discount_amount || it.discount || 0).toFixed(2)}</td>
                <td style="text-align:right; font-weight:700; color:#15803d;">₹${parseFloat(it.net_amount || it.paid || 0).toFixed(2)}</td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
}

function filterInvDupTestItems(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (ctx) renderInvDupItemsTable(ctx);
}

function printInvestigationDuplicateReceipt(target) {
    const ctx = resolveContext(target);
    if (!ctx) return;

    if (!ctx.currentDuplicateReceipt) {
        showToast('Please search and load an investigation receipt first before printing duplicate.', 'warning');
        return;
    }

    showInvReceiptPrintModal(ctx.currentDuplicateReceipt, ctx.currentDuplicateItems, true);
}

function closeInvestigationDuplicateReceipt(target) {
    const ctx = resolveContext(target);
    if (ctx) closeBillingWindow(ctx.instanceId);
}

// =========================================================================
// 8B. INVESTIGATION REFUND RECEIPT FUNCTIONS
// =========================================================================

async function searchAndLoadInvRefundReceipt(receiptNoToSearch = null, ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    if (receiptNoToSearch && typeof receiptNoToSearch === 'string') {
        const rEl = ctx.get('invRefSearchReceiptNo');
        if (rEl) rEl.value = receiptNoToSearch.trim();
    }

    const rNoInput = (ctx.get('invRefSearchReceiptNo')?.value || '').trim();
    const uhidInput = (ctx.get('invRefSearchUhid')?.value || '').trim();

    if (!rNoInput && !uhidInput) {
        showToast('Please enter Lab R. No. or UHID / CR No. to search.', 'warning');
        return;
    }

    try {
        const authHeaders = getBillingAuthHeaders();
        let targetReceiptNo = rNoInput;

        // If user searched by UHID instead of Lab Receipt No
        if (!targetReceiptNo && uhidInput) {
            const listRes = await fetch(`/api/billing/investigation-receipts?uhid=${encodeURIComponent(uhidInput)}&limit=1`, {
                credentials: 'include',
                headers: authHeaders
            }).then(r => r.json());

            if (!listRes.success || !listRes.receipts || listRes.receipts.length === 0) {
                showToast(`No investigation receipt found for UHID: ${uhidInput}`, 'warning');
                return;
            }
            targetReceiptNo = listRes.receipts[0].receipt_no;
        }

        const res = await fetch(`/api/billing/investigation-receipts/${encodeURIComponent(targetReceiptNo)}`, {
            credentials: 'include',
            headers: authHeaders
        }).then(r => r.json());

        if (res.success && res.receipt) {
            populateInvRefundReceiptData(ctx, res.receipt, res.items || []);
            showToast(`Loaded Investigation Receipt: ${res.receipt.receipt_no}`, 'success');
        } else {
            showToast(res.message || `Investigation receipt ${targetReceiptNo} not found.`, 'warning');
        }
    } catch (e) {
        console.error("Search investigation refund receipt error:", e);
        showToast('Error searching investigation receipt.', 'error');
    }
}

function populateInvRefundReceiptData(ctx, rcp, items) {
    ctx.currentInvRefundLoadedReceipt = { receipt: rcp, items: Array.isArray(items) ? items : [] };
    // Initialize items with checked=true by default
    ctx.currentInvRefundItems = (Array.isArray(items) ? items : []).map(it => ({
        ...it,
        checked: true
    }));

    if (ctx.get('invRefCurrentReceiptId')) ctx.get('invRefCurrentReceiptId').value = rcp.id || '';

    // Top Bar
    if (ctx.get('invRefSearchReceiptNo')) ctx.get('invRefSearchReceiptNo').value = rcp.receipt_no || '';
    if (ctx.get('invRefPatientFrom')) ctx.get('invRefPatientFrom').value = rcp.patient_from || rcp.source || 'OPD';
    if (ctx.get('invRefSearchUhid')) ctx.get('invRefSearchUhid').value = rcp.uhid || '';
    if (ctx.get('invRefRegNo')) ctx.get('invRefRegNo').value = rcp.uhid || rcp.id || '';
    if (ctx.get('invRefReceiptDate')) ctx.get('invRefReceiptDate').value = formatGlobalDate(rcp.receipt_date || rcp.created_at || '');
    if (ctx.get('invRefReceiptTime')) ctx.get('invRefReceiptTime').value = rcp.receipt_time || '';

    // Status Badge
    const badge = ctx.get('invRefReceiptStatusBadge');
    if (badge) {
        badge.style.display = 'inline-block';
        const st = (rcp.status || 'Paid').toUpperCase();
        badge.innerText = st;
        if (rcp.status === 'Paid') {
            badge.style.background = '#dcfce7';
            badge.style.color = '#15803d';
            badge.style.border = '1px solid #86efac';
        } else if (rcp.status === 'Partial') {
            badge.style.background = '#fef3c7';
            badge.style.color = '#b45309';
            badge.style.border = '1px solid #fde68a';
        } else if (rcp.status === 'Refunded' || rcp.status === 'Partial Refund') {
            badge.style.background = '#fee2e2';
            badge.style.color = '#b91c1c';
            badge.style.border = '1px solid #fca5a5';
        } else {
            badge.style.background = '#fee2e2';
            badge.style.color = '#b91c1c';
            badge.style.border = '1px solid #fca5a5';
        }
    }

    // Patient Details (13 Fields)
    if (ctx.get('invRefPtName')) ctx.get('invRefPtName').value = rcp.patient_name || '';
    if (ctx.get('invRefGuardian')) ctx.get('invRefGuardian').value = rcp.guardian_name || '';
    if (ctx.get('invRefCity')) ctx.get('invRefCity').value = rcp.city || '';
    if (ctx.get('invRefAddress')) ctx.get('invRefAddress').value = rcp.address || '';
    if (ctx.get('invRefState')) ctx.get('invRefState').value = rcp.state || 'Rajasthan';
    if (ctx.get('invRefRoomNo')) ctx.get('invRefRoomNo').value = rcp.room_number || '';
    if (ctx.get('invRefAge')) ctx.get('invRefAge').value = rcp.age || '';
    if (ctx.get('invRefSex')) ctx.get('invRefSex').value = rcp.gender || '';
    if (ctx.get('invRefContact')) ctx.get('invRefContact').value = rcp.mobile_no || '';
    if (ctx.get('invRefSource')) ctx.get('invRefSource').value = rcp.source || rcp.patient_from || 'OPD';
    if (ctx.get('invRefRefBy')) ctx.get('invRefRefBy').value = rcp.ref_by || 'Self / Hospital';
    if (ctx.get('invRefDepartment')) ctx.get('invRefDepartment').value = rcp.department_name || '';
    if (ctx.get('invRefUnit')) ctx.get('invRefUnit').value = rcp.unit_name || 'Unit-1';
    if (ctx.get('invRefConsultant')) ctx.get('invRefConsultant').value = rcp.doctor_name || '';
    if (ctx.get('invRefDiagnosis')) ctx.get('invRefDiagnosis').value = rcp.provisional_diagnosis || '';

    // Group and Subgroup Filter Dropdowns
    const groupFilter = ctx.get('invRefTestGroupFilter');
    const subGroupFilter = ctx.get('invRefTestSubGroupFilter');
    const groups = new Set();
    const subGroups = new Set();
    ctx.currentInvRefundItems.forEach(it => {
        if (it.category) groups.add(it.category);
        if (it.sub_category) subGroups.add(it.sub_category);
    });

    if (groupFilter) {
        groupFilter.innerHTML = '<option value="All">All Groups</option>';
        groups.forEach(g => {
            const opt = document.createElement('option');
            opt.value = g;
            opt.innerText = g;
            groupFilter.appendChild(opt);
        });
    }

    if (subGroupFilter) {
        subGroupFilter.innerHTML = '<option value="All">All Sub Groups</option>';
        subGroups.forEach(sg => {
            const opt = document.createElement('option');
            opt.value = sg;
            opt.innerText = sg;
            subGroupFilter.appendChild(opt);
        });
    }

    // Render items table
    renderInvRefundTestItems(ctx);

    // Payment Section
    if (ctx.get('invRefDiscountBy')) ctx.get('invRefDiscountBy').value = rcp.discount_by || '';
    if (ctx.get('invRefDiscountRemarks')) ctx.get('invRefDiscountRemarks').value = rcp.discount_remarks || '';
    if (ctx.get('invRefTotalCharge')) ctx.get('invRefTotalCharge').value = parseFloat(rcp.subtotal_amount || 0).toFixed(2);
    if (ctx.get('invRefDiscountRs')) ctx.get('invRefDiscountRs').value = parseFloat(rcp.discount_amount || 0).toFixed(2);
    if (ctx.get('invRefNetPayable')) ctx.get('invRefNetPayable').value = parseFloat(rcp.net_amount || 0).toFixed(2);
    if (ctx.get('invRefPaidAmount')) ctx.get('invRefPaidAmount').value = parseFloat(rcp.paid_amount || 0).toFixed(2);
    if (ctx.get('invRefBalanceAmount')) ctx.get('invRefBalanceAmount').value = parseFloat(rcp.balance_amount || 0).toFixed(2);
    if (ctx.get('invRefPaymentStatus')) ctx.get('invRefPaymentStatus').value = rcp.status || 'Paid';

    // Refund Execution Calculations
    const paid = parseFloat(rcp.paid_amount || 0);
    const refunded = parseFloat(rcp.refund_amount || 0);
    const maxRefundable = Math.max(0, paid - refunded);

    if (ctx.get('invRefPrevRefunded')) ctx.get('invRefPrevRefunded').value = `₹${refunded.toFixed(2)}`;
    if (ctx.get('invRefMaxRefundable')) ctx.get('invRefMaxRefundable').value = `₹${maxRefundable.toFixed(2)}`;
    if (ctx.get('invRefRefundMode')) ctx.get('invRefRefundMode').value = rcp.payment_mode || 'Cash';
    if (ctx.get('invRefRemark')) ctx.get('invRefRemark').value = '';

    // Calculate initial refund amount based on checked items, capped at maxRefundable
    recalcInvRefundFromChecked(ctx);
}

function renderInvRefundTestItems(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    const tbody = ctx.get('invRefItemsTableBody');
    const badge = ctx.get('invRefTestCountBadge');
    const masterCheck = ctx.get('invRefMasterCheck');
    if (!tbody) return;

    const items = ctx.currentInvRefundItems || [];
    const grpFilter = ctx.get('invRefTestGroupFilter')?.value || 'All';
    const subFilter = ctx.get('invRefTestSubGroupFilter')?.value || 'All';

    const filtered = [];
    items.forEach((it, idx) => {
        if (grpFilter !== 'All' && it.category !== grpFilter) return;
        if (subFilter !== 'All' && it.sub_category !== subFilter) return;
        filtered.push({ item: it, originalIndex: idx });
    });

    if (badge) badge.innerText = String(filtered.length);

    if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; color:#94a3b8; padding:15px;">${items.length === 0 ? 'Please search Lab R. No. or UHID / CR No. to load receipt tests.' : 'No tests match selected group/subgroup filter.'}</td></tr>`;
        if (masterCheck) {
            masterCheck.checked = false;
            masterCheck.indeterminate = false;
        }
        return;
    }

    const allChecked = filtered.length > 0 && filtered.every(f => f.item.checked !== false);
    const anyChecked = filtered.some(f => f.item.checked !== false);
    if (masterCheck) {
        masterCheck.checked = allChecked;
        masterCheck.indeterminate = !allChecked && anyChecked;
    }

    let html = '';
    filtered.forEach((f, rowIdx) => {
        const it = f.item;
        const origIdx = f.originalIndex;
        const isChk = it.checked !== false;
        const rate = parseFloat(it.rate || it.cost || 0);
        const dis = parseFloat(it.discount_amount || it.discount || 0);
        const disPct = rate > 0 ? ((dis / rate) * 100).toFixed(1) : '0.0';
        const net = parseFloat(it.net_amount || it.paid || (rate - dis));

        html += `
            <tr style="border-bottom:1px solid #e2e8f0; background:${isChk ? '#ffffff' : '#f8fafc'};">
                <td style="text-align:center;">
                    <input type="checkbox" data-item-index="${origIdx}" ${isChk ? 'checked' : ''} onchange="onInvRefTestCheckChange(this)">
                </td>
                <td style="text-align:center; color:#64748b; font-weight:600;">${rowIdx + 1}</td>
                <td style="font-weight:600; color:#0f172a;">${escapeHtml(it.investigation_name || it.test_name)}</td>
                <td style="color:#475569;">${escapeHtml(it.category || '-')}</td>
                <td style="color:#475569;">${escapeHtml(it.sub_category || '-')}</td>
                <td style="text-align:right; font-weight:600; color:#1e3a8a;">₹${rate.toFixed(2)}</td>
                <td style="text-align:right; color:#b91c1c;">${disPct}% (₹${dis.toFixed(2)})</td>
                <td style="text-align:right; font-weight:700; color:#15803d;">₹${net.toFixed(2)}</td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
}

function filterInvRefTestItems(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (ctx) renderInvRefundTestItems(ctx);
}

function toggleInvRefSelectAll(selectAll, ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const items = ctx.currentInvRefundItems || [];
    items.forEach(it => {
        it.checked = Boolean(selectAll);
    });
    renderInvRefundTestItems(ctx);
    recalcInvRefundFromChecked(ctx);
}

function toggleInvRefMasterCheck(masterEl) {
    const ctx = resolveContext(masterEl);
    if (!ctx) return;
    const checked = masterEl.checked;
    toggleInvRefSelectAll(checked, ctx);
}

function onInvRefTestCheckChange(chkEl) {
    const ctx = resolveContext(chkEl);
    if (!ctx) return;
    const idx = parseInt(chkEl.getAttribute('data-item-index'), 10);
    if (!isNaN(idx) && ctx.currentInvRefundItems && ctx.currentInvRefundItems[idx]) {
        ctx.currentInvRefundItems[idx].checked = chkEl.checked;
    }
    renderInvRefundTestItems(ctx);
    recalcInvRefundFromChecked(ctx);
}

function recalcInvRefundFromChecked(ctx) {
    if (!ctx) return;
    const rcp = ctx.currentInvRefundLoadedReceipt ? ctx.currentInvRefundLoadedReceipt.receipt : null;
    const paid = rcp ? parseFloat(rcp.paid_amount || 0) : 0;
    const prevRefunded = rcp ? parseFloat(rcp.refund_amount || 0) : 0;
    const maxRefundable = Math.max(0, paid - prevRefunded);

    const items = ctx.currentInvRefundItems || [];
    const checkedItems = items.filter(it => it.checked !== false);

    let sumCheckedNet = 0;
    checkedItems.forEach(it => {
        const rate = parseFloat(it.rate || it.cost || 0);
        const dis = parseFloat(it.discount_amount || it.discount || 0);
        const net = parseFloat(it.net_amount || it.paid || (rate - dis));
        sumCheckedNet += net;
    });

    // Suggested refund amount is sum of checked items, capped at maxRefundable
    const suggestedRefund = Math.min(sumCheckedNet, maxRefundable);
    const amtEl = ctx.get('invRefRefundAmount');
    if (amtEl) {
        amtEl.value = suggestedRefund.toFixed(2);
    }
}

function validateInvRefundAmountInput(inputEl) {
    const ctx = resolveContext(inputEl);
    if (!ctx) return;
    const rcp = ctx.currentInvRefundLoadedReceipt ? ctx.currentInvRefundLoadedReceipt.receipt : null;
    const paid = rcp ? parseFloat(rcp.paid_amount || 0) : 0;
    const prevRefunded = rcp ? parseFloat(rcp.refund_amount || 0) : 0;
    const maxRefundable = Math.max(0, paid - prevRefunded);

    let val = parseFloat(inputEl.value || 0);
    if (val < 0) {
        inputEl.value = '0.00';
    } else if (val > maxRefundable) {
        showToast(`Refund amount cannot exceed Max Refundable amount (₹${maxRefundable.toFixed(2)})`, 'warning');
        inputEl.value = maxRefundable.toFixed(2);
    }
}

async function submitInvestigationRefund(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    if (ctx.isSubmitting) return;

    if (!ctx.currentInvRefundLoadedReceipt || !ctx.currentInvRefundLoadedReceipt.receipt) {
        showToast('Please search and load an investigation receipt first before submitting a refund.', 'warning');
        return;
    }

    const receipt = ctx.currentInvRefundLoadedReceipt.receipt;
    const paid = parseFloat(receipt.paid_amount || 0);
    const refunded = parseFloat(receipt.refund_amount || 0);
    const maxRefundable = Math.max(0, paid - refunded);

    if (maxRefundable <= 0) {
        showToast('This receipt has zero refundable balance. Already fully refunded or paid is zero.', 'error');
        return;
    }

    const refundAmt = parseFloat(ctx.get('invRefRefundAmount')?.value || 0);
    if (isNaN(refundAmt) || refundAmt <= 0) {
        showToast('Please enter a valid refund amount greater than ₹0.00', 'warning');
        ctx.get('invRefRefundAmount')?.focus();
        return;
    }

    if (refundAmt > maxRefundable + 0.001) {
        showToast(`Refund amount (₹${refundAmt.toFixed(2)}) cannot exceed Maximum Refundable amount (₹${maxRefundable.toFixed(2)})`, 'error');
        return;
    }

    const remark = (ctx.get('invRefRemark')?.value || '').trim();
    if (!remark) {
        showToast('Please enter a Reason / Justification for the refund.', 'warning');
        ctx.get('invRefRemark')?.focus();
        return;
    }

    const refundMode = ctx.get('invRefRefundMode')?.value || 'Cash';

    ctx.isSubmitting = true;
    try {
        const res = await fetch(`/api/billing/investigation-receipts/${receipt.id}/refund`, {
            method: 'POST',
            credentials: 'include',
            headers: getBillingAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
                refund_amount: refundAmt,
                refund_mode: refundMode,
                refund_reason: remark,
                created_by: 'ADMIN'
            })
        }).then(r => r.json());

        if (!res.success) {
            showToast(res.message || 'Investigation refund failed.', 'error');
            return;
        }

        showToast(`✅ ${res.message} (Voucher No: ${res.refund_no})`, 'success');

        // Show printable voucher preview
        showInvRefundPrintModal({
            refund_no: res.refund_no,
            refund_amount: res.refund_amount || refundAmt,
            refund_mode: refundMode,
            refund_reason: remark,
            refund_date: res.refund_date || new Date().toISOString(),
            receipt: res.receipt || receipt,
            items: (ctx.currentInvRefundItems || []).filter(it => it.checked !== false)
        });

        // Reload receipt in the form
        await searchAndLoadInvRefundReceipt(receipt.receipt_no, ctx);
    } catch (e) {
        console.error("Investigation refund submission error:", e);
        showToast('Server error processing refund: ' + e.message, 'error');
    } finally {
        ctx.isSubmitting = false;
    }
}

function cancelInvestigationRefund(ctxArg = null) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    if (!ctx.currentInvRefundLoadedReceipt) {
        showToast('No receipt is currently loaded for refund.', 'info');
        return;
    }
    if (confirm('Are you sure you want to cancel the refund process for this receipt?')) {
        clearInvestigationRefundForm(ctx, true);
        showToast('Investigation refund cancelled.', 'info');
    }
}

function clearInvestigationRefundForm(ctxArg = null, silent = false) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;

    ctx.currentInvRefundLoadedReceipt = null;
    ctx.currentInvRefundItems = [];

    if (ctx.get('invRefCurrentReceiptId')) ctx.get('invRefCurrentReceiptId').value = '';
    if (ctx.get('invRefSearchReceiptNo')) ctx.get('invRefSearchReceiptNo').value = '';
    if (ctx.get('invRefPatientFrom')) ctx.get('invRefPatientFrom').value = 'Select';
    if (ctx.get('invRefSearchUhid')) ctx.get('invRefSearchUhid').value = '';
    if (ctx.get('invRefRegNo')) ctx.get('invRefRegNo').value = '';
    if (ctx.get('invRefReceiptDate')) ctx.get('invRefReceiptDate').value = '';
    if (ctx.get('invRefReceiptTime')) ctx.get('invRefReceiptTime').value = '';

    const badge = ctx.get('invRefReceiptStatusBadge');
    if (badge) badge.style.display = 'none';

    // Clear patient info
    if (ctx.get('invRefPtName')) ctx.get('invRefPtName').value = '';
    if (ctx.get('invRefGuardian')) ctx.get('invRefGuardian').value = '';
    if (ctx.get('invRefCity')) ctx.get('invRefCity').value = '';
    if (ctx.get('invRefAddress')) ctx.get('invRefAddress').value = '';
    if (ctx.get('invRefState')) ctx.get('invRefState').value = '';
    if (ctx.get('invRefRoomNo')) ctx.get('invRefRoomNo').value = '';
    if (ctx.get('invRefAge')) ctx.get('invRefAge').value = '';
    if (ctx.get('invRefSex')) ctx.get('invRefSex').value = '';
    if (ctx.get('invRefContact')) ctx.get('invRefContact').value = '';
    if (ctx.get('invRefSource')) ctx.get('invRefSource').value = '';
    if (ctx.get('invRefRefBy')) ctx.get('invRefRefBy').value = '';
    if (ctx.get('invRefDepartment')) ctx.get('invRefDepartment').value = '';
    if (ctx.get('invRefUnit')) ctx.get('invRefUnit').value = '';
    if (ctx.get('invRefConsultant')) ctx.get('invRefConsultant').value = '';
    if (ctx.get('invRefDiagnosis')) ctx.get('invRefDiagnosis').value = '';

    // Clear items table & filters
    const grpFilter = ctx.get('invRefTestGroupFilter');
    if (grpFilter) grpFilter.innerHTML = '<option value="All">All Groups</option>';
    const subFilter = ctx.get('invRefTestSubGroupFilter');
    if (subFilter) subFilter.innerHTML = '<option value="All">All Sub Groups</option>';

    const tbody = ctx.get('invRefItemsTableBody');
    if (tbody) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; color:#94a3b8; padding:15px;">Please search Lab R. No. or UHID / CR No. to load receipt tests.</td></tr>`;
    }
    const countBadge = ctx.get('invRefTestCountBadge');
    if (countBadge) countBadge.innerText = '0';
    const masterCheck = ctx.get('invRefMasterCheck');
    if (masterCheck) {
        masterCheck.checked = false;
        masterCheck.indeterminate = false;
    }

    // Clear payment & refund
    if (ctx.get('invRefDiscountBy')) ctx.get('invRefDiscountBy').value = '';
    if (ctx.get('invRefDiscountRemarks')) ctx.get('invRefDiscountRemarks').value = '';
    if (ctx.get('invRefTotalCharge')) ctx.get('invRefTotalCharge').value = '0.00';
    if (ctx.get('invRefDiscountRs')) ctx.get('invRefDiscountRs').value = '0.00';
    if (ctx.get('invRefNetPayable')) ctx.get('invRefNetPayable').value = '0.00';
    if (ctx.get('invRefPaidAmount')) ctx.get('invRefPaidAmount').value = '0.00';
    if (ctx.get('invRefBalanceAmount')) ctx.get('invRefBalanceAmount').value = '0.00';
    if (ctx.get('invRefPaymentStatus')) ctx.get('invRefPaymentStatus').value = 'Paid';

    if (ctx.get('invRefPrevRefunded')) ctx.get('invRefPrevRefunded').value = '₹0.00';
    if (ctx.get('invRefMaxRefundable')) ctx.get('invRefMaxRefundable').value = '₹0.00';
    if (ctx.get('invRefRefundMode')) ctx.get('invRefRefundMode').value = 'Cash';
    if (ctx.get('invRefRefundAmount')) ctx.get('invRefRefundAmount').value = '0.00';
    if (ctx.get('invRefRemark')) ctx.get('invRefRemark').value = '';

    if (!silent) showToast('Investigation Refund Receipt form cleared.', 'info');
}

function showInvRefundPrintModal(data) {
    const modal = document.getElementById('procRefundPrintModal');
    const printArea = document.getElementById('procRefundPrintArea');
    if (!modal || !printArea) return;

    const receipt = data.receipt || {};
    const refundDateStr = formatGlobalDate(data.refund_date || new Date().toISOString());

    printArea.innerHTML = `
        <div style="border: 2px dashed #b91c1c; padding: 16px; border-radius: 6px; background: #fff;">
            <!-- Hospital Header -->
            <div style="text-align:center; border-bottom: 2px solid #b91c1c; padding-bottom: 8px; margin-bottom: 12px;">
                <h2 style="margin:0; font-size:18px; color:#1e3a8a; text-transform:uppercase;">Mahatma Gandhi University Hospital</h2>
                <div style="font-size:11px; color:#475569;">RIICO Institutional Area, Sitapura, Jaipur - 302022 | Phone: 0141-2771777</div>
                <div style="margin-top:6px; font-size:13px; font-weight:bold; background:#fee2e2; display:inline-block; padding:3px 16px; border-radius:12px; color:#b91c1c;">
                    INVESTIGATION REFUND VOUCHER
                </div>
            </div>

            <!-- Voucher Details Grid -->
            <div style="display:grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 11.5px; border-bottom: 1px solid #cbd5e1; padding-bottom: 10px; margin-bottom: 10px;">
                <div>
                    <div><strong>Voucher No:</strong> <span style="font-family:monospace; color:#b91c1c; font-weight:700;">${data.refund_no}</span></div>
                    <div><strong>Lab Receipt No:</strong> <span style="font-family:monospace; color:#1e3a8a; font-weight:700;">${receipt.receipt_no || '-'}</span></div>
                    ${buildReceiptPatientIdsHtml(receipt, { uhidFallback: '--', ipdFallback: '--' })}
                    <div><strong>Patient Name:</strong> <span style="font-weight:600;">${receipt.patient_name || '--'}</span></div>
                    <div><strong>Age / Gender:</strong> ${receipt.age || '--'} / ${receipt.gender || '--'}</div>
                </div>
                <div style="text-align:right;">
                    <div><strong>Refund Date:</strong> ${refundDateStr}</div>
                    <div><strong>Refund Mode:</strong> <span style="font-weight:600; color:#1e3a8a;">${data.refund_mode || 'Cash'}</span></div>
                    <div><strong>Department:</strong> ${receipt.department_name || '--'}</div>
                    <div><strong>Consultant:</strong> ${receipt.doctor_name || '--'}</div>
                    <div><strong>Processed By:</strong> ADMIN</div>
                </div>
            </div>

            <!-- Billed Tests Summary Table -->
            <div style="font-size:11px; font-weight:bold; color:#1e3a8a; margin-bottom:4px;">Refunded Investigation / Tests:</div>
            <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:12px;">
                <thead>
                    <tr style="background:#f1f5f9; border-bottom:1px solid #cbd5e1;">
                        <th style="padding:4px 6px; text-align:left;">Test Name</th>
                        <th style="padding:4px 6px; text-align:left;">Group</th>
                        <th style="padding:4px 6px; text-align:right;">Cost (₹)</th>
                        <th style="padding:4px 6px; text-align:right;">Discount</th>
                        <th style="padding:4px 6px; text-align:right;">Net (₹)</th>
                    </tr>
                </thead>
                <tbody>
                    ${(data.items || []).map(it => {
        const rate = parseFloat(it.rate || it.cost || 0);
        const dis = parseFloat(it.discount_amount || it.discount || 0);
        const net = parseFloat(it.net_amount || it.paid || (rate - dis));
        return `
                        <tr style="border-bottom:1px solid #f1f5f9;">
                            <td style="padding:4px 6px; font-weight:600;">${escapeHtml(it.investigation_name || it.test_name || 'Investigation Test')}</td>
                            <td style="padding:4px 6px; color:#475569;">${escapeHtml(it.category || '-')}</td>
                            <td style="padding:4px 6px; text-align:right;">₹${rate.toFixed(2)}</td>
                            <td style="padding:4px 6px; text-align:right; color:#b91c1c;">₹${dis.toFixed(2)}</td>
                            <td style="padding:4px 6px; text-align:right; font-weight:700; color:#15803d;">₹${net.toFixed(2)}</td>
                        </tr>
                        `;
    }).join('')}
                </tbody>
            </table>

            <!-- Refund Breakdown Box -->
            <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-top:10px; font-size:12px;">
                <div style="flex:1; padding-right:16px;">
                    <div style="font-size:11px; color:#475569;"><strong>Reason for Refund:</strong></div>
                    <div style="font-size:11.5px; color:#0f172a; background:#f8fafc; border:1px solid #e2e8f0; padding:6px 10px; border-radius:4px; margin-top:3px;">
                        ${sanitizeHtml(data.refund_reason || 'Investigation Cancelled / Patient Refund')}
                    </div>
                </div>
                <div style="width:230px; border:1px solid #fca5a5; border-radius:4px; padding:8px; background:#fff1f2;">
                    <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-size:11px;">
                        <span>Original Paid Amount:</span>
                        <span>₹${parseFloat(receipt.paid_amount || 0).toFixed(2)}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; font-size:13px; font-weight:bold; color:#b91c1c; border-top:1px solid #fca5a5; padding-top:4px;">
                        <span>Refund Amount:</span>
                        <span>₹${parseFloat(data.refund_amount || 0).toFixed(2)}</span>
                    </div>
                </div>
            </div>

            <!-- Signatures -->
            <div style="display:flex; justify-content:space-between; margin-top:32px; font-size:11px; color:#475569; padding-top:10px; border-top:1px dashed #cbd5e1;">
                <div style="border-top:1px solid #94a3b8; width:150px; text-align:center; padding-top:3px;">Patient / Receiver Signature</div>
                <div style="border-top:1px solid #94a3b8; width:150px; text-align:center; padding-top:3px;">Authorized Cashier Signature</div>
            </div>
        </div>
    `;

    modal.style.display = 'flex';
}

// =========================================================================
// 9. INITIALIZATION
// =========================================================================

document.addEventListener('DOMContentLoaded', async () => {
    authorizeAccess();
    initProcedureDropdown();
    initInvestigationDropdown();
    updateBillingTabs();
    await restoreBillingState();
});

window.addEventListener('beforeunload', saveBillingState);
window.addEventListener('pagehide', saveBillingState);


// =========================================================================
// 10. OUTDOOR TYPE WISE COLLECTION REPORT VIEW
// =========================================================================

function openOutdoorTypeWiseCollectionWindow() {
    const container = document.getElementById('billingWindowsContainer');
    if (!container) return;

    const existing = document.getElementById('outdoorTypeWiseWindow');
    if (existing) {
        existing.style.display = 'flex';
        fetchOutdoorTypeWiseCollection();
        return;
    }

    const watermark = document.getElementById('billingWatermark');
    if (watermark) watermark.style.display = 'none';

    const today = new Date().toISOString().split('T')[0];

    const win = document.createElement('div');
    win.id = 'outdoorTypeWiseWindow';
    win.className = 'billing-window otc-report-window';
    const wsEl = document.getElementById('billingMainWorkspace') || container;
    const wsRect = wsEl.getBoundingClientRect ? wsEl.getBoundingClientRect() : { left: 0, top: 44, width: window.innerWidth, height: window.innerHeight - 80 };
    const wsWidth = wsRect.width > 100 ? wsRect.width : window.innerWidth;
    const wsHeight = wsRect.height > 100 ? wsRect.height : (window.innerHeight - 80);
    const initW = Math.min(1140, Math.max(520, wsWidth - 48));
    const initH = Math.min(640, Math.max(360, wsHeight - 40));
    const initLeft = Math.round(wsRect.left + Math.max(12, (wsWidth - initW) / 2));
    const initTop = Math.round(wsRect.top + Math.max(10, (wsHeight - initH) / 2));
    win.style.cssText = `position:fixed; top:${initTop}px; left:${initLeft}px; width:${initW}px; height:${initH}px; transform:none; display:flex; flex-direction:column; background:#f4f7fb; border:1px solid #9db4cc; border-radius:4px; overflow:hidden; box-shadow:0 6px 20px rgba(0,0,0,0.18); resize:both; min-width:520px; min-height:320px; z-index:200;`;

    win.innerHTML = `
        <style>
            .otc-report-window .otc-header {
                background: linear-gradient(180deg, #1b5e9c 0%, #144a7d 100%);
                color: #fff;
                padding: 7px 12px;
                font-size: 13px;
                font-weight: 700;
                display: flex;
                align-items: center;
                justify-content: space-between;
            }
            .otc-report-window .otc-toolbar {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 10px;
                padding: 10px 14px;
                background: #e9f0f8;
                border-bottom: 1px solid #c6d6e8;
                font-size: 12px;
            }
            .otc-report-window .otc-toolbar label {
                font-weight: 700;
                color: #1f3b5c;
            }
            .otc-report-window .otc-toolbar input[type="date"] {
                padding: 4px 8px;
                border: 1px solid #9db4cc;
                border-radius: 3px;
                font-size: 12px;
                background: #fff;
            }
            .otc-report-window .otc-btn {
                padding: 5px 14px;
                border: 1px solid #1565c0;
                border-radius: 3px;
                background: #1976d2;
                color: #fff;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
            }
            .otc-report-window .otc-btn:hover { background: #125aa3; }
            .otc-report-window .otc-btn-secondary {
                background: #fff;
                color: #1f3b5c;
                border-color: #9db4cc;
            }
            .otc-report-window .otc-btn-secondary:hover { background: #eef3f9; }
            .otc-report-window .otc-btn-close {
                background: #c62828;
                border-color: #b71c1c;
            }
            .otc-report-window .otc-btn-close:hover { background: #a71d1d; }
            .otc-report-window .otc-table-wrap {
                flex: 1;
                overflow: auto;
                padding: 14px;
                background: #fff;
            }
            .otc-report-window table.otc-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 12px;
            }
            .otc-report-window table.otc-table th {
                background: #dce8f5;
                color: #153657;
                border: 1px solid #b5c8dc;
                padding: 7px 10px;
                text-align: left;
                font-weight: 700;
            }
            .otc-report-window table.otc-table th.num,
            .otc-report-window table.otc-table td.num {
                text-align: right;
            }
            .otc-report-window table.otc-table td {
                border: 1px solid #d5e0ec;
                padding: 6px 10px;
                color: #222;
            }
            .otc-report-window table.otc-table tbody tr:nth-child(even) {
                background: #f9fbfd;
            }
            .otc-report-window table.otc-table tfoot tr.otc-total-row td {
                background: #fff3cd;
                font-weight: 700;
                color: #1a1a1a;
                border-top: 2px solid #b5c8dc;
            }
        </style>
        <div class="otc-header window-header" style="cursor:move; user-select:none;">
            <span><i class="fa-solid fa-chart-pie" style="margin-right:6px;"></i>Outdoor Type Wise Collection</span>
            <button type="button" onclick="closeOutdoorTypeWiseCollectionWindow()" style="background:none;border:none;color:#fff;cursor:pointer;font-size:15px;font-weight:bold;" title="Close">&times;</button>
        </div>
        <div class="otc-toolbar">
            <label for="otcFromDate">From date :</label>
            <input type="date" id="otcFromDate" value="${today}" />
            <label for="otcToDate">To Date :</label>
            <input type="date" id="otcToDate" value="${today}" />
            <button type="button" class="otc-btn" onclick="fetchOutdoorTypeWiseCollection()">
                <i class="fa-solid fa-magnifying-glass"></i> Find
            </button>
            <button type="button" class="otc-btn otc-btn-secondary" onclick="printOutdoorTypeWiseCollection()">
                <i class="fa-solid fa-print"></i> Print
            </button>
            <button type="button" class="otc-btn otc-btn-close" onclick="closeOutdoorTypeWiseCollectionWindow()">
                <i class="fa-solid fa-xmark"></i> Close
            </button>
        </div>
        <div class="otc-table-wrap" id="otcPrintArea">
            <table class="otc-table">
                <thead>
                    <tr>
                        <th style="width:60px;">S.No.</th>
                        <th>Patient Type</th>
                        <th class="num">New patient</th>
                        <th class="num">Reg. Charge</th>
                        <th class="num">Old Patient</th>
                        <th class="num">Reg. Charge</th>
                        <th class="num">Total Patient</th>
                        <th class="num">Total Charge</th>
                    </tr>
                </thead>
                <tbody id="otcTableBody">
                    <tr><td colspan="8" style="text-align:center; padding:16px; color:#666;">Loading...</td></tr>
                </tbody>
                <tfoot id="otcTableFoot"></tfoot>
            </table>
        </div>
    `;

    container.appendChild(win);

    // Enable header drag-to-move and focus z-index matching Investigation-New Receipt
    const headerEl = win.querySelector('.window-header');
    if (headerEl) {
        let isDragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
        win.addEventListener('mousedown', () => {
            if (typeof bringWindowToFront === 'function') {
                bringWindowToFront(win);
            } else {
                win.style.zIndex = String(++windowTopZIndex || 300);
            }
        });
        headerEl.addEventListener('mousedown', (ev) => {
            if (ev.target.closest('button')) return;
            isDragging = true;
            startX = ev.clientX;
            startY = ev.clientY;
            origLeft = win.offsetLeft;
            origTop = win.offsetTop;
            ev.preventDefault();
        });
        document.addEventListener('mousemove', (ev) => {
            if (!isDragging) return;
            win.style.left = Math.max(0, origLeft + (ev.clientX - startX)) + 'px';
            win.style.top = Math.max(0, origTop + (ev.clientY - startY)) + 'px';
        });
        document.addEventListener('mouseup', () => { isDragging = false; });
    }

    fetchOutdoorTypeWiseCollection();
}

async function fetchOutdoorTypeWiseCollection() {
    const fromDate = document.getElementById('otcFromDate')?.value || '';
    const toDate = document.getElementById('otcToDate')?.value || '';
    const tbody = document.getElementById('otcTableBody');
    const tfoot = document.getElementById('otcTableFoot');
    if (!tbody || !tfoot) return;

    try {
        const params = new URLSearchParams();
        if (fromDate) params.set('fromDate', fromDate);
        if (toDate) params.set('toDate', toDate);

        const res = await fetch(`/api/billing/reports/outdoor-type-wise?${params.toString()}`);
        const rawText = await res.text();
        let data;
        try {
            data = JSON.parse(rawText);
        } catch (_) {
            throw new Error('Report API returned non-JSON response. Please restart the server.');
        }
        if (!res.ok || !data.success) {
            throw new Error(data.error || 'Failed to load Outdoor Type Wise Collection');
        }

        const rows = Array.isArray(data.rows) ? data.rows : [];
        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:16px; color:#666;">No records found for selected date range.</td></tr>';
        } else {
            tbody.innerHTML = rows.map((r, idx) => `
                <tr>
                    <td>${idx + 1}</td>
                    <td>${r.patient_type || ''}</td>
                    <td class="num">${Number(r.new_patient || 0)}</td>
                    <td class="num">${Number(r.new_charge || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.old_patient || 0)}</td>
                    <td class="num">${Number(r.old_charge || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.total_patient || 0)}</td>
                    <td class="num">${Number(r.total_charge || 0).toFixed(2)}</td>
                </tr>
            `).join('');
        }

        const totals = data.totals || { new_patient: 0, new_charge: 0, old_patient: 0, old_charge: 0, total_patient: 0, total_charge: 0 };
        tfoot.innerHTML = `
            <tr class="otc-total-row">
                <td></td>
                <td>Total</td>
                <td class="num">${Number(totals.new_patient || 0)}</td>
                <td class="num">${Number(totals.new_charge || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.old_patient || 0)}</td>
                <td class="num">${Number(totals.old_charge || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.total_patient || 0)}</td>
                <td class="num">${Number(totals.total_charge || 0).toFixed(2)}</td>
            </tr>
        `;
    } catch (err) {
        console.error('Outdoor Type Wise Collection fetch error:', err);
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:16px; color:#c62828;">${err.message}</td></tr>`;
        tfoot.innerHTML = '';
    }
}

function printOutdoorTypeWiseCollection() {
    const printArea = document.getElementById('otcPrintArea');
    if (!printArea) return;
    const fromDate = document.getElementById('otcFromDate')?.value || '';
    const toDate = document.getElementById('otcToDate')?.value || '';
    const w = window.open('', '_blank', 'width=900,height=650');
    if (!w) return;
    w.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Outdoor Type Wise Collection</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; color: #111; }
                h2 { margin: 0 0 4px 0; font-size: 18px; }
                p { margin: 0 0 14px 0; font-size: 12px; color: #444; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; }
                th, td { border: 1px solid #999; padding: 6px 8px; text-align: left; }
                th { background: #e6eef8; }
                .num { text-align: right; }
                .otc-total-row td { background: #fff3cd; font-weight: bold; }
            </style>
        </head>
        <body>
            <h2>Outdoor Type Wise Collection</h2>
            <p>From Date: ${fromDate} &nbsp;|&nbsp; To Date: ${toDate}</p>
            ${printArea.innerHTML}
        </body>
        </html>
    `);
    w.document.close();
    w.focus();
    w.print();
}

function closeOutdoorTypeWiseCollectionWindow() {
    const win = document.getElementById('outdoorTypeWiseWindow');
    if (win) win.remove();
    const container = document.getElementById('billingWindowsContainer');
    const watermark = document.getElementById('billingWatermark');
    if (watermark && (!container || container.children.length === 0)) {
        watermark.style.display = 'flex';
    }
}


// =========================================================================
// 11. OUTDOOR USER COLLECTION REPORT VIEW
// =========================================================================

function openOutdoorUserCollectionWindow() {
    const container = document.getElementById('billingWindowsContainer');
    if (!container) return;

    const existing = document.getElementById('outdoorUserCollectionWindow');
    if (existing) {
        existing.style.display = 'flex';
        fetchOutdoorUserCollection();
        return;
    }

    const watermark = document.getElementById('billingWatermark');
    if (watermark) watermark.style.display = 'none';

    const today = new Date().toISOString().split('T')[0];

    const win = document.createElement('div');
    win.id = 'outdoorUserCollectionWindow';
    win.className = 'billing-window ouc-report-window';
    const wsEl = document.getElementById('billingMainWorkspace') || container;
    const wsRect = wsEl.getBoundingClientRect ? wsEl.getBoundingClientRect() : { left: 0, top: 44, width: window.innerWidth, height: window.innerHeight - 80 };
    const wsWidth = wsRect.width > 100 ? wsRect.width : window.innerWidth;
    const wsHeight = wsRect.height > 100 ? wsRect.height : (window.innerHeight - 80);
    const initW = Math.min(1160, Math.max(600, wsWidth - 40));
    const initH = Math.min(660, Math.max(380, wsHeight - 36));
    const initLeft = Math.round(wsRect.left + Math.max(12, (wsWidth - initW) / 2));
    const initTop = Math.round(wsRect.top + Math.max(10, (wsHeight - initH) / 2));

    win.style.cssText = `position:fixed; top:${initTop}px; left:${initLeft}px; width:${initW}px; height:${initH}px; transform:none; display:flex; flex-direction:column; background:#f4f7fb; border:1px solid #9db4cc; border-radius:4px; overflow:hidden; box-shadow:0 6px 20px rgba(0,0,0,0.18); resize:both; min-width:580px; min-height:340px; z-index:210;`;

    win.innerHTML = `
        <style>
            .ouc-report-window .ouc-header {
                background: linear-gradient(180deg, #1b5e9c 0%, #144a7d 100%);
                color: #fff;
                padding: 7px 12px;
                font-size: 13px;
                font-weight: 700;
                display: flex;
                align-items: center;
                justify-content: space-between;
                cursor: move;
                user-select: none;
            }
            .ouc-report-window .ouc-toolbar {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 8px;
                padding: 8px 12px;
                background: #e9f0f8;
                border-bottom: 1px solid #c6d6e8;
                font-size: 12px;
            }
            .ouc-report-window .ouc-toolbar label {
                font-weight: 700;
                color: #1f3b5c;
            }
            .ouc-report-window .ouc-toolbar input[type="date"],
            .ouc-report-window .ouc-toolbar select {
                padding: 4px 7px;
                border: 1px solid #9db4cc;
                border-radius: 3px;
                font-size: 12px;
                background: #fff;
            }
            .ouc-report-window .ouc-btn {
                padding: 5px 12px;
                border: 1px solid #1565c0;
                border-radius: 3px;
                background: #1976d2;
                color: #fff;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
            }
            .ouc-report-window .ouc-btn:hover { background: #125aa3; }
            .ouc-report-window .ouc-btn-close {
                background: #c62828;
                border-color: #b71c1c;
            }
            .ouc-report-window .ouc-btn-close:hover { background: #a71d1d; }
            .ouc-report-window .ouc-body {
                flex: 1;
                overflow: auto;
                padding: 12px 16px;
                background: #fff;
            }
            .ouc-report-window .ouc-hospital-hdr {
                text-align: center;
                margin-bottom: 10px;
                border-bottom: 1px solid #c6d6e8;
                padding-bottom: 8px;
            }
            .ouc-report-window .ouc-hospital-hdr h3 {
                margin: 0;
                font-size: 16px;
                color: #153657;
                letter-spacing: 0.4px;
            }
            .ouc-report-window .ouc-hospital-hdr p {
                margin: 2px 0;
                font-size: 11.5px;
                color: #444;
            }
            .ouc-report-window .ouc-hospital-hdr .ouc-sub {
                font-weight: 700;
                font-size: 13px;
                color: #1b5e9c;
                margin-top: 4px;
            }
            .ouc-report-window table.ouc-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 12px;
            }
            .ouc-report-window table.ouc-table th {
                background: #dce8f5;
                color: #153657;
                border: 1px solid #b5c8dc;
                padding: 6px 8px;
                text-align: left;
                font-weight: 700;
            }
            .ouc-report-window table.ouc-table th.num,
            .ouc-report-window table.ouc-table td.num {
                text-align: right;
            }
            .ouc-report-window table.ouc-table td {
                border: 1px solid #d5e0ec;
                padding: 5px 8px;
                color: #222;
            }
            .ouc-report-window table.ouc-table tbody tr:nth-child(even) {
                background: #f9fbfd;
            }
        </style>
        <div class="ouc-header window-header">
            <span><i class="fa-solid fa-users" style="margin-right:6px;"></i>Outdoor User Collection Report</span>
            <button type="button" onclick="closeOutdoorUserCollectionWindow()" style="background:none;border:none;color:#fff;cursor:pointer;font-size:15px;font-weight:bold;" title="Close">&times;</button>
        </div>
        <div class="ouc-toolbar">
            <label for="oucFromDate">From date :</label>
            <input type="date" id="oucFromDate" value="${today}" />
            <label for="oucToDate">To Date :</label>
            <input type="date" id="oucToDate" value="${today}" />
            <button type="button" class="ouc-btn" onclick="fetchOutdoorUserCollection()">
                <i class="fa-solid fa-magnifying-glass"></i> Show
            </button>
            <label for="oucDeptSelect">Select Dept.</label>
            <select id="oucDeptSelect" onchange="fetchOutdoorUserCollection()">
                <option value="ALL">All Departments</option>
                <option value="Emergency Medicine">Emergency Medicine</option>
                <option value="Casualty">Casualty</option>
                <option value="General Medicine">General Medicine</option>
                <option value="Dermatology">Dermatology</option>
                <option value="Psychiatry">Psychiatry</option>
                <option value="Paediatrics">Paediatrics</option>
                <option value="General Surgery">General Surgery</option>
                <option value="Orthopedics">Orthopedics</option>
                <option value="Ophthalmology">Ophthalmology</option>
                <option value="ENT">ENT</option>
                <option value="Obste & Gynae">Obste &amp; Gynae</option>
                <option value="Dentistry">Dentistry</option>
                <option value="Respiratory Medicine">Respiratory Medicine</option>
            </select>
            <label for="oucUserSelect">Select User :</label>
            <select id="oucUserSelect" onchange="fetchOutdoorUserCollection()">
                <option value="All Users">All Users</option>
            </select>
            <button type="button" class="ouc-btn ouc-btn-close" onclick="closeOutdoorUserCollectionWindow()">
                <i class="fa-solid fa-xmark"></i> Close
            </button>
        </div>
        <div class="ouc-body">
            <div class="ouc-hospital-hdr">
                <h3>MGU HOSPITAL</h3>
                <p>MGU Hospital, Sehore, 56/3, Village Gadia, Bilkisganj, Sehore, (M.P)</p>
                <p class="ouc-sub">Out Patient Registration Report</p>
            </div>
            <table class="ouc-table">
                <thead>
                    <tr>
                        <th style="width:50px;">S.No</th>
                        <th>C.R.No.</th>
                        <th>Visit Date/Time</th>
                        <th>Pt. Type</th>
                        <th>Patient Name</th>
                        <th>Age/Sex</th>
                        <th>Unit</th>
                        <th>N/O</th>
                        <th class="num">Ch.</th>
                        <th>Mode</th>
                    </tr>
                </thead>
                <tbody id="oucTableBody">
                    <tr><td colspan="10" style="text-align:center; padding:16px; color:#666;">Loading...</td></tr>
                </tbody>
            </table>
        </div>
    `;

    container.appendChild(win);

    const headerEl = win.querySelector('.window-header');
    if (headerEl) {
        let isDragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
        win.addEventListener('mousedown', () => {
            if (typeof bringWindowToFront === 'function') {
                bringWindowToFront(win);
            } else {
                win.style.zIndex = String(++windowTopZIndex || 310);
            }
        });
        headerEl.addEventListener('mousedown', (ev) => {
            if (ev.target.closest('button')) return;
            isDragging = true;
            startX = ev.clientX;
            startY = ev.clientY;
            origLeft = win.offsetLeft;
            origTop = win.offsetTop;
            ev.preventDefault();
        });
        document.addEventListener('mousemove', (ev) => {
            if (!isDragging) return;
            win.style.left = Math.max(0, origLeft + (ev.clientX - startX)) + 'px';
            win.style.top = Math.max(0, origTop + (ev.clientY - startY)) + 'px';
        });
        document.addEventListener('mouseup', () => { isDragging = false; });
    }

    fetchOutdoorUserCollection();
}

async function fetchOutdoorUserCollection() {
    const fromDate = document.getElementById('oucFromDate')?.value || '';
    const toDate = document.getElementById('oucToDate')?.value || '';
    const dept = document.getElementById('oucDeptSelect')?.value || 'ALL';
    const userSel = document.getElementById('oucUserSelect');
    const user = userSel?.value || 'All Users';
    const tbody = document.getElementById('oucTableBody');
    if (!tbody) return;

    try {
        const params = new URLSearchParams();
        if (fromDate) params.set('fromDate', fromDate);
        if (toDate) params.set('toDate', toDate);
        if (dept) params.set('department', dept);
        if (user) params.set('user', user);

        const res = await fetch(`/api/billing/reports/outdoor-user-collection?${params.toString()}`);
        const rawText = await res.text();
        let data;
        try {
            data = JSON.parse(rawText);
        } catch (_) {
            throw new Error('Report API returned non-JSON response. Please restart the server.');
        }
        if (!res.ok || !data.success) {
            throw new Error(data.error || 'Failed to load Outdoor User Collection Report');
        }

        if (userSel && Array.isArray(data.users) && userSel.options.length <= 1) {
            data.users.forEach((u) => {
                const opt = document.createElement('option');
                opt.value = u;
                opt.textContent = u;
                userSel.appendChild(opt);
            });
        }

        const rows = Array.isArray(data.rows) ? data.rows : [];
        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:16px; color:#666;">No records found for selected filters.</td></tr>';
            return;
        }

        tbody.innerHTML = rows.map((r, idx) => `
            <tr>
                <td>${idx + 1}</td>
                <td>${r.cr_no || ''}</td>
                <td>${r.visit_datetime || ''}</td>
                <td>${r.pt_type || ''}</td>
                <td>${r.patient_name || ''}</td>
                <td>${r.age_sex || ''}</td>
                <td>${r.unit || ''}</td>
                <td>${r.no || ''}</td>
                <td class="num">${Number(r.ch || 0).toFixed(2)}</td>
                <td>${r.mode || ''}</td>
            </tr>
        `).join('');
    } catch (err) {
        console.error('Outdoor User Collection Report error:', err);
        tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:16px; color:#c62828;">${err.message}</td></tr>`;
    }
}

function closeOutdoorUserCollectionWindow() {
    const win = document.getElementById('outdoorUserCollectionWindow');
    if (win) win.remove();
    const container = document.getElementById('billingWindowsContainer');
    const watermark = document.getElementById('billingWatermark');
    if (watermark && (!container || container.children.length === 0)) {
        watermark.style.display = 'flex';
    }
}


// =========================================================================
// 12. INDOOR ADVANCE RECEIPT REPORT VIEW
// =========================================================================

function openIndoorAdvanceReceiptWindow() {
    const container = document.getElementById('billingWindowsContainer');
    if (!container) return;

    const existing = document.getElementById('indoorAdvanceReceiptWindow');
    if (existing) {
        existing.style.display = 'flex';
        fetchIndoorAdvanceReceipt();
        return;
    }

    const watermark = document.getElementById('billingWatermark');
    if (watermark) watermark.style.display = 'none';

    const today = new Date().toISOString().split('T')[0];

    const win = document.createElement('div');
    win.id = 'indoorAdvanceReceiptWindow';
    win.className = 'billing-window iar-report-window';
    const wsEl = document.getElementById('billingMainWorkspace') || container;
    const wsRect = wsEl.getBoundingClientRect ? wsEl.getBoundingClientRect() : { left: 0, top: 44, width: window.innerWidth, height: window.innerHeight - 80 };
    const wsWidth = wsRect.width > 100 ? wsRect.width : window.innerWidth;
    const wsHeight = wsRect.height > 100 ? wsRect.height : (window.innerHeight - 80);
    const initW = Math.min(1160, Math.max(600, wsWidth - 40));
    const initH = Math.min(660, Math.max(380, wsHeight - 36));
    const initLeft = Math.round(wsRect.left + Math.max(12, (wsWidth - initW) / 2));
    const initTop = Math.round(wsRect.top + Math.max(10, (wsHeight - initH) / 2));

    win.style.cssText = `position:fixed; top:${initTop}px; left:${initLeft}px; width:${initW}px; height:${initH}px; transform:none; display:flex; flex-direction:column; background:#f4f7fb; border:1px solid #9db4cc; border-radius:4px; overflow:hidden; box-shadow:0 6px 20px rgba(0,0,0,0.18); resize:both; min-width:580px; min-height:340px; z-index:220;`;

    win.innerHTML = `
        <style>
            .iar-report-window .iar-header {
                background: linear-gradient(180deg, #1b5e9c 0%, #144a7d 100%);
                color: #fff;
                padding: 7px 12px;
                font-size: 13px;
                font-weight: 700;
                display: flex;
                align-items: center;
                justify-content: space-between;
                cursor: move;
                user-select: none;
            }
            .iar-report-window .iar-toolbar {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 8px;
                padding: 8px 12px;
                background: #e9f0f8;
                border-bottom: 1px solid #c6d6e8;
                font-size: 12px;
            }
            .iar-report-window .iar-toolbar label {
                font-weight: 700;
                color: #1f3b5c;
            }
            .iar-report-window .iar-toolbar input[type="date"],
            .iar-report-window .iar-toolbar select {
                padding: 4px 7px;
                border: 1px solid #9db4cc;
                border-radius: 3px;
                font-size: 12px;
                background: #fff;
            }
            .iar-report-window .iar-btn {
                padding: 5px 12px;
                border: 1px solid #1565c0;
                border-radius: 3px;
                background: #1976d2;
                color: #fff;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
            }
            .iar-report-window .iar-btn:hover { background: #125aa3; }
            .iar-report-window .iar-btn-close {
                background: #c62828;
                border-color: #b71c1c;
            }
            .iar-report-window .iar-btn-close:hover { background: #a71d1d; }
            .iar-report-window .iar-body {
                flex: 1;
                overflow: auto;
                padding: 12px 14px;
                background: #fff;
            }
            .iar-report-window table.iar-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 12px;
            }
            .iar-report-window table.iar-table th {
                background: #dce8f5;
                color: #153657;
                border: 1px solid #b5c8dc;
                padding: 6px 8px;
                text-align: left;
                font-weight: 700;
            }
            .iar-report-window table.iar-table th.num,
            .iar-report-window table.iar-table td.num {
                text-align: right;
            }
            .iar-report-window table.iar-table td {
                border: 1px solid #d5e0ec;
                padding: 5px 8px;
                color: #222;
            }
            .iar-report-window table.iar-table tbody tr:nth-child(even) {
                background: #f9fbfd;
            }
            .iar-report-window .iar-footer {
                display: flex;
                justify-content: center;
                align-items: center;
                padding: 8px 12px;
                background: #e9f0f8;
                border-top: 1px solid #c6d6e8;
            }
        </style>
        <div class="iar-header window-header">
            <span><i class="fa-solid fa-file-invoice-dollar" style="margin-right:6px;"></i>Indoor Advance Receipt Report</span>
            <button type="button" onclick="closeIndoorAdvanceReceiptWindow()" style="background:none;border:none;color:#fff;cursor:pointer;font-size:15px;font-weight:bold;" title="Close">&times;</button>
        </div>
        <div class="iar-toolbar">
            <label for="iarFromDate">From date :</label>
            <input type="date" id="iarFromDate" value="${today}" />
            <label for="iarToDate">To Date :</label>
            <input type="date" id="iarToDate" value="${today}" />
            <button type="button" class="iar-btn" onclick="fetchIndoorAdvanceReceipt()">
                <i class="fa-solid fa-magnifying-glass"></i> Show
            </button>
            <label for="iarUserSelect">Select User</label>
            <select id="iarUserSelect" onchange="fetchIndoorAdvanceReceipt()">
                <option value="All Users">All Users</option>
            </select>
            <button type="button" class="iar-btn iar-btn-close" onclick="closeIndoorAdvanceReceiptWindow()">
                <i class="fa-solid fa-xmark"></i> Close
            </button>
        </div>
        <div class="iar-body" id="iarPrintArea">
            <table class="iar-table">
                <thead>
                    <tr>
                        <th>R.No.</th>
                        <th>Rpt. date</th>
                        <th>I.P.No.</th>
                        <th>Patient Name</th>
                        <th>Guardian</th>
                        <th>Procedure</th>
                        <th class="num">Advance</th>
                        <th>User</th>
                        <th>Payment</th>
                    </tr>
                </thead>
                <tbody id="iarTableBody">
                    <tr><td colspan="9" style="text-align:center; padding:16px; color:#666;">Loading...</td></tr>
                </tbody>
            </table>
        </div>
        <div class="iar-footer">
            <button type="button" class="iar-btn" onclick="printIndoorAdvanceReceipt()">
                <i class="fa-solid fa-print"></i> Print
            </button>
        </div>
    `;

    container.appendChild(win);

    const headerEl = win.querySelector('.window-header');
    if (headerEl) {
        let isDragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
        win.addEventListener('mousedown', () => {
            if (typeof bringWindowToFront === 'function') {
                bringWindowToFront(win);
            } else {
                win.style.zIndex = String(++windowTopZIndex || 320);
            }
        });
        headerEl.addEventListener('mousedown', (ev) => {
            if (ev.target.closest('button')) return;
            isDragging = true;
            startX = ev.clientX;
            startY = ev.clientY;
            origLeft = win.offsetLeft;
            origTop = win.offsetTop;
            ev.preventDefault();
        });
        document.addEventListener('mousemove', (ev) => {
            if (!isDragging) return;
            win.style.left = Math.max(0, origLeft + (ev.clientX - startX)) + 'px';
            win.style.top = Math.max(0, origTop + (ev.clientY - startY)) + 'px';
        });
        document.addEventListener('mouseup', () => { isDragging = false; });
    }

    fetchIndoorAdvanceReceipt();
}

async function fetchIndoorAdvanceReceipt() {
    const fromDate = document.getElementById('iarFromDate')?.value || '';
    const toDate = document.getElementById('iarToDate')?.value || '';
    const userSel = document.getElementById('iarUserSelect');
    const user = userSel?.value || 'All Users';
    const tbody = document.getElementById('iarTableBody');
    if (!tbody) return;

    try {
        const params = new URLSearchParams();
        if (fromDate) params.set('fromDate', fromDate);
        if (toDate) params.set('toDate', toDate);
        if (user) params.set('user', user);

        const res = await fetch(`/api/billing/reports/indoor-advance-receipt?${params.toString()}`);
        const rawText = await res.text();
        let data;
        try {
            data = JSON.parse(rawText);
        } catch (_) {
            throw new Error('Report API returned non-JSON response. Please restart the server.');
        }
        if (!res.ok || !data.success) {
            throw new Error(data.error || 'Failed to load Indoor Advance Receipt Report');
        }

        if (userSel && Array.isArray(data.users) && userSel.options.length <= 1) {
            data.users.forEach((u) => {
                const opt = document.createElement('option');
                opt.value = u;
                opt.textContent = u;
                userSel.appendChild(opt);
            });
        }

        const rows = Array.isArray(data.rows) ? data.rows : [];
        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:16px; color:#666;">No indoor advance receipt records found.</td></tr>';
            return;
        }

        tbody.innerHTML = rows.map((r) => `
            <tr>
                <td>${r.r_no || ''}</td>
                <td>${r.rpt_date || ''}</td>
                <td>${r.ip_no || ''}</td>
                <td>${r.patient_name || ''}</td>
                <td>${r.guardian || ''}</td>
                <td>${r.procedure || ''}</td>
                <td class="num">${Number(r.advance || 0).toFixed(2)}</td>
                <td>${r.user || ''}</td>
                <td>${r.payment || ''}</td>
            </tr>
        `).join('');
    } catch (err) {
        console.error('Indoor Advance Receipt Report error:', err);
        tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:16px; color:#c62828;">${err.message}</td></tr>`;
    }
}

function printIndoorAdvanceReceipt() {
    const printArea = document.getElementById('iarPrintArea');
    if (!printArea) return;
    const fromDate = document.getElementById('iarFromDate')?.value || '';
    const toDate = document.getElementById('iarToDate')?.value || '';
    const w = window.open('', '_blank', 'width=960,height=650');
    if (!w) return;
    w.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Indoor Advance Receipt Report</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; color: #111; }
                h2 { margin: 0 0 4px 0; font-size: 18px; }
                p { margin: 0 0 14px 0; font-size: 12px; color: #444; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; }
                th, td { border: 1px solid #999; padding: 6px 8px; text-align: left; }
                th { background: #e6eef8; }
                .num { text-align: right; }
            </style>
        </head>
        <body>
            <h2>Indoor Advance Receipt Report</h2>
            <p>From Date: ${fromDate} &nbsp;|&nbsp; To Date: ${toDate}</p>
            ${printArea.innerHTML}
        </body>
        </html>
    `);
    w.document.close();
    w.focus();
    w.print();
}

function closeIndoorAdvanceReceiptWindow() {
    const win = document.getElementById('indoorAdvanceReceiptWindow');
    if (win) win.remove();
    const container = document.getElementById('billingWindowsContainer');
    const watermark = document.getElementById('billingWatermark');
    if (watermark && (!container || container.children.length === 0)) {
        watermark.style.display = 'flex';
    }
}


// =========================================================================
// 13. INDOOR ADVANCE REFUND REPORT VIEW
// =========================================================================

function openIndoorAdvanceRefundWindow() {
    const container = document.getElementById('billingWindowsContainer');
    if (!container) return;

    const existing = document.getElementById('indoorAdvanceRefundWindow');
    if (existing) {
        existing.style.display = 'flex';
        fetchIndoorAdvanceRefund();
        return;
    }

    const watermark = document.getElementById('billingWatermark');
    if (watermark) watermark.style.display = 'none';

    const today = new Date().toISOString().split('T')[0];

    const win = document.createElement('div');
    win.id = 'indoorAdvanceRefundWindow';
    win.className = 'billing-window iar-refund-window';
    const wsEl = document.getElementById('billingMainWorkspace') || container;
    const wsRect = wsEl.getBoundingClientRect ? wsEl.getBoundingClientRect() : { left: 0, top: 44, width: window.innerWidth, height: window.innerHeight - 80 };
    const wsWidth = wsRect.width > 100 ? wsRect.width : window.innerWidth;
    const wsHeight = wsRect.height > 100 ? wsRect.height : (window.innerHeight - 80);
    const initW = Math.min(1160, Math.max(600, wsWidth - 40));
    const initH = Math.min(660, Math.max(380, wsHeight - 36));
    const initLeft = Math.round(wsRect.left + Math.max(12, (wsWidth - initW) / 2));
    const initTop = Math.round(wsRect.top + Math.max(10, (wsHeight - initH) / 2));

    win.style.cssText = `position:fixed; top:${initTop}px; left:${initLeft}px; width:${initW}px; height:${initH}px; transform:none; display:flex; flex-direction:column; background:#f4f7fb; border:1px solid #9db4cc; border-radius:4px; overflow:hidden; box-shadow:0 6px 20px rgba(0,0,0,0.18); resize:both; min-width:580px; min-height:340px; z-index:230;`;

    win.innerHTML = `
        <style>
            .iar-refund-window .iar-ref-header {
                background: linear-gradient(180deg, #1b5e9c 0%, #144a7d 100%);
                color: #fff;
                padding: 7px 12px;
                font-size: 13px;
                font-weight: 700;
                display: flex;
                align-items: center;
                justify-content: space-between;
                cursor: move;
                user-select: none;
            }
            .iar-refund-window .iar-ref-toolbar {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 8px;
                padding: 8px 12px;
                background: #e9f0f8;
                border-bottom: 1px solid #c6d6e8;
                font-size: 12px;
            }
            .iar-refund-window .iar-ref-toolbar label {
                font-weight: 700;
                color: #1f3b5c;
            }
            .iar-refund-window .iar-ref-toolbar input[type="date"] {
                padding: 4px 7px;
                border: 1px solid #9db4cc;
                border-radius: 3px;
                font-size: 12px;
                background: #fff;
            }
            .iar-refund-window .iar-ref-btn {
                padding: 5px 12px;
                border: 1px solid #1565c0;
                border-radius: 3px;
                background: #1976d2;
                color: #fff;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
            }
            .iar-refund-window .iar-ref-btn:hover { background: #125aa3; }
            .iar-refund-window .iar-ref-btn-close {
                background: #c62828;
                border-color: #b71c1c;
            }
            .iar-refund-window .iar-ref-btn-close:hover { background: #a71d1d; }
            .iar-refund-window .iar-ref-body {
                flex: 1;
                overflow: auto;
                padding: 12px 14px;
                background: #fff;
            }
            .iar-refund-window table.iar-ref-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 12px;
            }
            .iar-refund-window table.iar-ref-table th {
                background: #dce8f5;
                color: #153657;
                border: 1px solid #b5c8dc;
                padding: 6px 8px;
                text-align: left;
                font-weight: 700;
            }
            .iar-refund-window table.iar-ref-table th.num,
            .iar-refund-window table.iar-ref-table td.num {
                text-align: right;
            }
            .iar-refund-window table.iar-ref-table td {
                border: 1px solid #d5e0ec;
                padding: 5px 8px;
                color: #222;
            }
            .iar-refund-window table.iar-ref-table tbody tr:nth-child(even) {
                background: #f9fbfd;
            }
            .iar-refund-window .iar-ref-footer {
                display: flex;
                justify-content: center;
                align-items: center;
                padding: 8px 12px;
                background: #e9f0f8;
                border-top: 1px solid #c6d6e8;
            }
        </style>
        <div class="iar-ref-header window-header">
            <span><i class="fa-solid fa-rotate-left" style="margin-right:6px;"></i>Indoor Advance Refund Report</span>
            <button type="button" onclick="closeIndoorAdvanceRefundWindow()" style="background:none;border:none;color:#fff;cursor:pointer;font-size:15px;font-weight:bold;" title="Close">&times;</button>
        </div>
        <div class="iar-ref-toolbar">
            <label for="iarRefFromDate">From date :</label>
            <input type="date" id="iarRefFromDate" value="${today}" />
            <label for="iarRefToDate">To Date :</label>
            <input type="date" id="iarRefToDate" value="${today}" />
            <button type="button" class="iar-ref-btn" onclick="fetchIndoorAdvanceRefund()">
                <i class="fa-solid fa-magnifying-glass"></i> Show
            </button>
            <button type="button" class="iar-ref-btn iar-ref-btn-close" onclick="closeIndoorAdvanceRefundWindow()">
                <i class="fa-solid fa-xmark"></i> Close
            </button>
        </div>
        <div class="iar-ref-body" id="iarRefPrintArea">
            <table class="iar-ref-table">
                <thead>
                    <tr>
                        <th>R.No.</th>
                        <th>Rpt. date</th>
                        <th>I.P.No.</th>
                        <th>Patient Name</th>
                        <th>Guardian</th>
                        <th>Procedure</th>
                        <th class="num">Refund</th>
                        <th>User</th>
                        <th>Comments</th>
                    </tr>
                </thead>
                <tbody id="iarRefTableBody">
                    <tr><td colspan="9" style="text-align:center; padding:16px; color:#666;">Loading...</td></tr>
                </tbody>
            </table>
        </div>
        <div class="iar-ref-footer">
            <button type="button" class="iar-ref-btn" onclick="printIndoorAdvanceRefund()">
                <i class="fa-solid fa-print"></i> Print
            </button>
        </div>
    `;

    container.appendChild(win);

    const headerEl = win.querySelector('.window-header');
    if (headerEl) {
        let isDragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
        win.addEventListener('mousedown', () => {
            if (typeof bringWindowToFront === 'function') {
                bringWindowToFront(win);
            } else {
                win.style.zIndex = String(++windowTopZIndex || 330);
            }
        });
        headerEl.addEventListener('mousedown', (ev) => {
            if (ev.target.closest('button')) return;
            isDragging = true;
            startX = ev.clientX;
            startY = ev.clientY;
            origLeft = win.offsetLeft;
            origTop = win.offsetTop;
            ev.preventDefault();
        });
        document.addEventListener('mousemove', (ev) => {
            if (!isDragging) return;
            win.style.left = Math.max(0, origLeft + (ev.clientX - startX)) + 'px';
            win.style.top = Math.max(0, origTop + (ev.clientY - startY)) + 'px';
        });
        document.addEventListener('mouseup', () => { isDragging = false; });
    }

    fetchIndoorAdvanceRefund();
}

async function fetchIndoorAdvanceRefund() {
    const fromDate = document.getElementById('iarRefFromDate')?.value || '';
    const toDate = document.getElementById('iarRefToDate')?.value || '';
    const tbody = document.getElementById('iarRefTableBody');
    if (!tbody) return;

    try {
        const params = new URLSearchParams();
        if (fromDate) params.set('fromDate', fromDate);
        if (toDate) params.set('toDate', toDate);

        const res = await fetch(`/api/billing/reports/indoor-advance-refund?${params.toString()}`);
        const rawText = await res.text();
        let data;
        try {
            data = JSON.parse(rawText);
        } catch (_) {
            throw new Error('Report API returned non-JSON response. Please restart the server.');
        }
        if (!res.ok || !data.success) {
            throw new Error(data.error || 'Failed to load Indoor Advance Refund Report');
        }

        const rows = Array.isArray(data.rows) ? data.rows : [];
        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:16px; color:#666;">No indoor advance refund records found.</td></tr>';
            return;
        }

        tbody.innerHTML = rows.map((r) => `
            <tr>
                <td>${r.r_no || ''}</td>
                <td>${r.rpt_date || ''}</td>
                <td>${r.ip_no || ''}</td>
                <td>${r.patient_name || ''}</td>
                <td>${r.guardian || ''}</td>
                <td>${r.procedure || ''}</td>
                <td class="num">${Number(r.refund || 0).toFixed(2)}</td>
                <td>${r.user || ''}</td>
                <td>${r.comments || ''}</td>
            </tr>
        `).join('');
    } catch (err) {
        console.error('Indoor Advance Refund Report error:', err);
        tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding:16px; color:#c62828;">${err.message}</td></tr>`;
    }
}

function printIndoorAdvanceRefund() {
    const printArea = document.getElementById('iarRefPrintArea');
    if (!printArea) return;
    const fromDate = document.getElementById('iarRefFromDate')?.value || '';
    const toDate = document.getElementById('iarRefToDate')?.value || '';
    const w = window.open('', '_blank', 'width=960,height=650');
    if (!w) return;
    w.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Indoor Advance Refund Report</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; color: #111; }
                h2 { margin: 0 0 4px 0; font-size: 18px; }
                p { margin: 0 0 14px 0; font-size: 12px; color: #444; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; }
                th, td { border: 1px solid #999; padding: 6px 8px; text-align: left; }
                th { background: #e6eef8; }
                .num { text-align: right; }
            </style>
        </head>
        <body>
            <h2>Indoor Advance Refund Report</h2>
            <p>From Date: ${fromDate} &nbsp;|&nbsp; To Date: ${toDate}</p>
            ${printArea.innerHTML}
        </body>
        </html>
    `);
    w.document.close();
    w.focus();
    w.print();
}

function closeIndoorAdvanceRefundWindow() {
    const win = document.getElementById('indoorAdvanceRefundWindow');
    if (win) win.remove();
    const container = document.getElementById('billingWindowsContainer');
    const watermark = document.getElementById('billingWatermark');
    if (watermark && (!container || container.children.length === 0)) {
        watermark.style.display = 'flex';
    }
}


// =========================================================================
// 14. INDOOR TYPE WISE REPORT VIEW
// =========================================================================

function openIndoorTypeWiseWindow() {
    const container = document.getElementById('billingWindowsContainer');
    if (!container) return;

    const existing = document.getElementById('indoorTypeWiseWindow');
    if (existing) {
        existing.style.display = 'flex';
        fetchIndoorTypeWise();
        return;
    }

    const watermark = document.getElementById('billingWatermark');
    if (watermark) watermark.style.display = 'none';

    const today = new Date().toISOString().split('T')[0];

    const win = document.createElement('div');
    win.id = 'indoorTypeWiseWindow';
    win.className = 'billing-window itw-report-window';
    const wsEl = document.getElementById('billingMainWorkspace') || container;
    const wsRect = wsEl.getBoundingClientRect ? wsEl.getBoundingClientRect() : { left: 0, top: 44, width: window.innerWidth, height: window.innerHeight - 80 };
    const wsWidth = wsRect.width > 100 ? wsRect.width : window.innerWidth;
    const wsHeight = wsRect.height > 100 ? wsRect.height : (window.innerHeight - 80);
    const initW = Math.min(1160, Math.max(600, wsWidth - 40));
    const initH = Math.min(660, Math.max(380, wsHeight - 36));
    const initLeft = Math.round(wsRect.left + Math.max(12, (wsWidth - initW) / 2));
    const initTop = Math.round(wsRect.top + Math.max(10, (wsHeight - initH) / 2));

    win.style.cssText = `position:fixed; top:${initTop}px; left:${initLeft}px; width:${initW}px; height:${initH}px; transform:none; display:flex; flex-direction:column; background:#f4f7fb; border:1px solid #9db4cc; border-radius:4px; overflow:hidden; box-shadow:0 6px 20px rgba(0,0,0,0.18); resize:both; min-width:580px; min-height:340px; z-index:240;`;

    win.innerHTML = `
        <style>
            .itw-report-window .itw-header {
                background: linear-gradient(180deg, #1b5e9c 0%, #144a7d 100%);
                color: #fff;
                padding: 7px 12px;
                font-size: 13px;
                font-weight: 700;
                display: flex;
                align-items: center;
                justify-content: space-between;
                cursor: move;
                user-select: none;
            }
            .itw-report-window .itw-toolbar {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 8px;
                padding: 8px 12px;
                background: #e9f0f8;
                border-bottom: 1px solid #c6d6e8;
                font-size: 12px;
            }
            .itw-report-window .itw-toolbar label {
                font-weight: 700;
                color: #1f3b5c;
            }
            .itw-report-window .itw-toolbar input[type="date"],
            .itw-report-window .itw-toolbar select {
                padding: 4px 7px;
                border: 1px solid #9db4cc;
                border-radius: 3px;
                font-size: 12px;
                background: #fff;
            }
            .itw-report-window .itw-btn {
                padding: 5px 12px;
                border: 1px solid #1565c0;
                border-radius: 3px;
                background: #1976d2;
                color: #fff;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
            }
            .itw-report-window .itw-btn:hover { background: #125aa3; }
            .itw-report-window .itw-btn-secondary {
                background: #fff;
                color: #1f3b5c;
                border-color: #9db4cc;
            }
            .itw-report-window .itw-btn-secondary:hover { background: #eef3f9; }
            .itw-report-window .itw-btn-close {
                background: #c62828;
                border-color: #b71c1c;
            }
            .itw-report-window .itw-btn-close:hover { background: #a71d1d; }
            .itw-report-window .itw-body {
                flex: 1;
                overflow: auto;
                padding: 12px 14px;
                background: #fff;
            }
            .itw-report-window table.itw-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 12px;
            }
            .itw-report-window table.itw-table th {
                background: #dce8f5;
                color: #153657;
                border: 1px solid #b5c8dc;
                padding: 6px 8px;
                text-align: left;
                font-weight: 700;
            }
            .itw-report-window table.itw-table th.num,
            .itw-report-window table.itw-table td.num {
                text-align: right;
            }
            .itw-report-window table.itw-table td {
                border: 1px solid #d5e0ec;
                padding: 5px 8px;
                color: #222;
            }
            .itw-report-window table.itw-table tbody tr:nth-child(even) {
                background: #f9fbfd;
            }
            .itw-report-window table.itw-table tfoot tr.itw-total-row td {
                background: #fff3cd;
                font-weight: 700;
                color: #1a1a1a;
                border-top: 2px solid #b5c8dc;
            }
        </style>
        <div class="itw-header window-header">
            <span><i class="fa-solid fa-bed-pulse" style="margin-right:6px;"></i>Indoor Type Wise Report</span>
            <button type="button" onclick="closeIndoorTypeWiseWindow()" style="background:none;border:none;color:#fff;cursor:pointer;font-size:15px;font-weight:bold;" title="Close">&times;</button>
        </div>
        <div class="itw-toolbar">
            <label for="itwFromDate">From date</label>
            <input type="date" id="itwFromDate" value="${today}" />
            <label for="itwToDate">To Date</label>
            <input type="date" id="itwToDate" value="${today}" />
            <select id="itwPatientType" onchange="fetchIndoorTypeWise()">
                <option value="ALL">All Patient Types</option>
                <option value="Ayushman">Ayushman</option>
                <option value="Camp">Camp</option>
                <option value="Day Care">Day Care</option>
                <option value="Emergency">Emergency</option>
                <option value="General">General</option>
                <option value="Staff">Staff</option>
                <option value="Student">Student</option>
            </select>
            <button type="button" class="itw-btn" onclick="fetchIndoorTypeWise()">
                <i class="fa-solid fa-magnifying-glass"></i> Show
            </button>
            <button type="button" class="itw-btn itw-btn-secondary" onclick="printIndoorTypeWise()">
                <i class="fa-solid fa-print"></i> Print
            </button>
            <button type="button" class="itw-btn itw-btn-close" onclick="closeIndoorTypeWiseWindow()">
                <i class="fa-solid fa-xmark"></i> Close
            </button>
        </div>
        <div class="itw-body" id="itwPrintArea">
            <table class="itw-table">
                <thead>
                    <tr>
                        <th style="width:60px;">S.No.</th>
                        <th>Date</th>
                        <th>IP. No.</th>
                        <th>Patient Name</th>
                        <th class="num">Procedure Charge</th>
                        <th class="num">Investigation Charge</th>
                    </tr>
                </thead>
                <tbody id="itwTableBody">
                    <tr><td colspan="6" style="text-align:center; padding:16px; color:#666;">Loading...</td></tr>
                </tbody>
                <tfoot id="itwTableFoot"></tfoot>
            </table>
        </div>
    `;

    container.appendChild(win);

    const headerEl = win.querySelector('.window-header');
    if (headerEl) {
        let isDragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
        win.addEventListener('mousedown', () => {
            if (typeof bringWindowToFront === 'function') {
                bringWindowToFront(win);
            } else {
                win.style.zIndex = String(++windowTopZIndex || 340);
            }
        });
        headerEl.addEventListener('mousedown', (ev) => {
            if (ev.target.closest('button')) return;
            isDragging = true;
            startX = ev.clientX;
            startY = ev.clientY;
            origLeft = win.offsetLeft;
            origTop = win.offsetTop;
            ev.preventDefault();
        });
        document.addEventListener('mousemove', (ev) => {
            if (!isDragging) return;
            win.style.left = Math.max(0, origLeft + (ev.clientX - startX)) + 'px';
            win.style.top = Math.max(0, origTop + (ev.clientY - startY)) + 'px';
        });
        document.addEventListener('mouseup', () => { isDragging = false; });
    }

    fetchIndoorTypeWise();
}

async function fetchIndoorTypeWise() {
    const fromDate = document.getElementById('itwFromDate')?.value || '';
    const toDate = document.getElementById('itwToDate')?.value || '';
    const patientType = document.getElementById('itwPatientType')?.value || 'ALL';
    const tbody = document.getElementById('itwTableBody');
    const tfoot = document.getElementById('itwTableFoot');
    if (!tbody || !tfoot) return;

    try {
        const params = new URLSearchParams();
        if (fromDate) params.set('fromDate', fromDate);
        if (toDate) params.set('toDate', toDate);
        if (patientType) params.set('patientType', patientType);

        const res = await fetch(`/api/billing/reports/indoor-type-wise?${params.toString()}`);
        const rawText = await res.text();
        let data;
        try {
            data = JSON.parse(rawText);
        } catch (_) {
            throw new Error('Report API returned non-JSON response. Please restart the server.');
        }
        if (!res.ok || !data.success) {
            throw new Error(data.error || 'Failed to load Indoor Type Wise Report');
        }

        const rows = Array.isArray(data.rows) ? data.rows : [];
        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:16px; color:#666;">No indoor records found for selected filters.</td></tr>';
        } else {
            tbody.innerHTML = rows.map((r, idx) => `
                <tr>
                    <td>${idx + 1}</td>
                    <td>${r.date || ''}</td>
                    <td>${r.ip_no || ''}</td>
                    <td>${r.patient_name || ''}</td>
                    <td class="num">${Number(r.procedure_charge || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.investigation_charge || 0).toFixed(2)}</td>
                </tr>
            `).join('');
        }

        const totals = data.totals || { procedure_charge: 0, investigation_charge: 0 };
        tfoot.innerHTML = `
            <tr class="itw-total-row">
                <td></td>
                <td></td>
                <td></td>
                <td>Total Rs.-</td>
                <td class="num">${Number(totals.procedure_charge || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.investigation_charge || 0).toFixed(2)}</td>
            </tr>
        `;
    } catch (err) {
        console.error('Indoor Type Wise Report error:', err);
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:16px; color:#c62828;">${err.message}</td></tr>`;
        tfoot.innerHTML = '';
    }
}

function printIndoorTypeWise() {
    const printArea = document.getElementById('itwPrintArea');
    if (!printArea) return;
    const fromDate = document.getElementById('itwFromDate')?.value || '';
    const toDate = document.getElementById('itwToDate')?.value || '';
    const w = window.open('', '_blank', 'width=960,height=650');
    if (!w) return;
    w.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Indoor Type Wise Report</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; color: #111; }
                h2 { margin: 0 0 4px 0; font-size: 18px; }
                p { margin: 0 0 14px 0; font-size: 12px; color: #444; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; }
                th, td { border: 1px solid #999; padding: 6px 8px; text-align: left; }
                th { background: #e6eef8; }
                .num { text-align: right; }
                .itw-total-row td { background: #fff3cd; font-weight: bold; }
            </style>
        </head>
        <body>
            <h2>Indoor Type Wise Report</h2>
            <p>From Date: ${fromDate} &nbsp;|&nbsp; To Date: ${toDate}</p>
            ${printArea.innerHTML}
        </body>
        </html>
    `);
    w.document.close();
    w.focus();
    w.print();
}

function closeIndoorTypeWiseWindow() {
    const win = document.getElementById('indoorTypeWiseWindow');
    if (win) win.remove();
    const container = document.getElementById('billingWindowsContainer');
    const watermark = document.getElementById('billingWatermark');
    if (watermark && (!container || container.children.length === 0)) {
        watermark.style.display = 'flex';
    }
}


// =========================================================================
// 15. PROCEDURE COLLECTION REPORT VIEW
// =========================================================================

function openProcedureCollectionWindow() {
    const container = document.getElementById('billingWindowsContainer');
    if (!container) return;

    const existing = document.getElementById('procedureCollectionWindow');
    if (existing) {
        existing.style.display = 'flex';
        fetchProcedureCollection();
        return;
    }

    const watermark = document.getElementById('billingWatermark');
    if (watermark) watermark.style.display = 'none';

    const today = new Date().toISOString().split('T')[0];

    const win = document.createElement('div');
    win.id = 'procedureCollectionWindow';
    win.className = 'billing-window pcr-report-window';
    const wsEl = document.getElementById('billingMainWorkspace') || container;
    const wsRect = wsEl.getBoundingClientRect ? wsEl.getBoundingClientRect() : { left: 0, top: 44, width: window.innerWidth, height: window.innerHeight - 80 };
    const wsWidth = wsRect.width > 100 ? wsRect.width : window.innerWidth;
    const wsHeight = wsRect.height > 100 ? wsRect.height : (window.innerHeight - 80);
    const initW = Math.min(1220, Math.max(640, wsWidth - 36));
    const initH = Math.min(680, Math.max(400, wsHeight - 32));
    const initLeft = Math.round(wsRect.left + Math.max(12, (wsWidth - initW) / 2));
    const initTop = Math.round(wsRect.top + Math.max(10, (wsHeight - initH) / 2));

    win.style.cssText = `position:fixed; top:${initTop}px; left:${initLeft}px; width:${initW}px; height:${initH}px; transform:none; display:flex; flex-direction:column; background:#f4f7fb; border:1px solid #9db4cc; border-radius:4px; overflow:hidden; box-shadow:0 6px 20px rgba(0,0,0,0.18); resize:both; min-width:600px; min-height:340px; z-index:250;`;

    win.innerHTML = `
        <style>
            .pcr-report-window .pcr-header {
                background: linear-gradient(180deg, #1b5e9c 0%, #144a7d 100%);
                color: #fff;
                padding: 7px 12px;
                font-size: 13px;
                font-weight: 700;
                display: flex;
                align-items: center;
                justify-content: space-between;
                cursor: move;
                user-select: none;
            }
            .pcr-report-window .pcr-toolbar {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 8px;
                padding: 8px 12px;
                background: #e9f0f8;
                border-bottom: 1px solid #c6d6e8;
                font-size: 12px;
            }
            .pcr-report-window .pcr-toolbar label {
                font-weight: 700;
                color: #1f3b5c;
            }
            .pcr-report-window .pcr-toolbar input[type="date"],
            .pcr-report-window .pcr-toolbar select {
                padding: 4px 7px;
                border: 1px solid #9db4cc;
                border-radius: 3px;
                font-size: 12px;
                background: #fff;
            }
            .pcr-report-window .pcr-btn {
                padding: 5px 12px;
                border: 1px solid #1565c0;
                border-radius: 3px;
                background: #1976d2;
                color: #fff;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
            }
            .pcr-report-window .pcr-btn:hover { background: #125aa3; }
            .pcr-report-window .pcr-btn-close {
                background: #c62828;
                border-color: #b71c1c;
            }
            .pcr-report-window .pcr-btn-close:hover { background: #a71d1d; }
            .pcr-report-window .pcr-body {
                flex: 1;
                overflow: auto;
                padding: 12px 14px;
                background: #fff;
            }
            .pcr-report-window table.pcr-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 11.5px;
            }
            .pcr-report-window table.pcr-table th {
                background: #dce8f5;
                color: #153657;
                border: 1px solid #b5c8dc;
                padding: 6px 7px;
                text-align: left;
                font-weight: 700;
                white-space: nowrap;
            }
            .pcr-report-window table.pcr-table th.num,
            .pcr-report-window table.pcr-table td.num {
                text-align: right;
            }
            .pcr-report-window table.pcr-table td {
                border: 1px solid #d5e0ec;
                padding: 5px 7px;
                color: #222;
            }
            .pcr-report-window table.pcr-table tbody tr:nth-child(even) {
                background: #f9fbfd;
            }
            .pcr-report-window table.pcr-table tfoot tr.pcr-total-row td {
                background: #fff3cd;
                font-weight: 700;
                color: #1a1a1a;
                border-top: 2px solid #b5c8dc;
            }
            .pcr-report-window .pcr-footer {
                display: flex;
                justify-content: center;
                align-items: center;
                padding: 8px 12px;
                background: #e9f0f8;
                border-top: 1px solid #c6d6e8;
            }
        </style>
        <div class="pcr-header window-header">
            <span><i class="fa-solid fa-receipt" style="margin-right:6px;"></i>Procedure Collection Report</span>
            <button type="button" onclick="closeProcedureCollectionWindow()" style="background:none;border:none;color:#fff;cursor:pointer;font-size:15px;font-weight:bold;" title="Close">&times;</button>
        </div>
        <div class="pcr-toolbar">
            <label for="pcrFromDate">From Date :</label>
            <input type="date" id="pcrFromDate" value="${today}" />
            <label for="pcrToDate">To Date :</label>
            <input type="date" id="pcrToDate" value="${today}" />
            <button type="button" class="pcr-btn" onclick="fetchProcedureCollection()">
                <i class="fa-solid fa-magnifying-glass"></i> Show
            </button>
            <label for="pcrUserSelect">Select User</label>
            <select id="pcrUserSelect" onchange="fetchProcedureCollection()">
                <option value="All Users">All Users</option>
            </select>
            <button type="button" class="pcr-btn pcr-btn-close" onclick="closeProcedureCollectionWindow()">
                <i class="fa-solid fa-xmark"></i> Close
            </button>
            <label for="pcrStatusSelect">Select Status</label>
            <select id="pcrStatusSelect" onchange="fetchProcedureCollection()">
                <option value="ALL">All</option>
                <option value="Paid">Paid</option>
                <option value="Unpaid">Unpaid</option>
            </select>
            <label for="pcrTypeSelect">Type</label>
            <select id="pcrTypeSelect" onchange="fetchProcedureCollection()">
                <option value="ALL">All</option>
                <option value="OPD">OPD</option>
                <option value="IPD">IPD</option>
            </select>
        </div>
        <div class="pcr-body" id="pcrPrintArea">
            <table class="pcr-table">
                <thead>
                    <tr>
                        <th>Date</th>
                        <th>UHID/C.R</th>
                        <th>IP No.</th>
                        <th>Patient Name</th>
                        <th class="num">Charge</th>
                        <th class="num">Dis(Rs.)</th>
                        <th class="num">Rcv_A</th>
                        <th class="num">Bal.</th>
                        <th>Narration</th>
                        <th>User</th>
                        <th>A/C</th>
                        <th>P_STS</th>
                        <th>P_Mode</th>
                        <th>Pannel</th>
                    </tr>
                </thead>
                <tbody id="pcrTableBody">
                    <tr><td colspan="14" style="text-align:center; padding:16px; color:#666;">Loading...</td></tr>
                </tbody>
                <tfoot id="pcrTableFoot"></tfoot>
            </table>
        </div>
        <div class="pcr-footer">
            <button type="button" class="pcr-btn" onclick="printProcedureCollection()">
                <i class="fa-solid fa-print"></i> Print
            </button>
        </div>
    `;

    container.appendChild(win);

    const headerEl = win.querySelector('.window-header');
    if (headerEl) {
        let isDragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
        win.addEventListener('mousedown', () => {
            if (typeof bringWindowToFront === 'function') {
                bringWindowToFront(win);
            } else {
                win.style.zIndex = String(++windowTopZIndex || 350);
            }
        });
        headerEl.addEventListener('mousedown', (ev) => {
            if (ev.target.closest('button')) return;
            isDragging = true;
            startX = ev.clientX;
            startY = ev.clientY;
            origLeft = win.offsetLeft;
            origTop = win.offsetTop;
            ev.preventDefault();
        });
        document.addEventListener('mousemove', (ev) => {
            if (!isDragging) return;
            win.style.left = Math.max(0, origLeft + (ev.clientX - startX)) + 'px';
            win.style.top = Math.max(0, origTop + (ev.clientY - startY)) + 'px';
        });
        document.addEventListener('mouseup', () => { isDragging = false; });
    }

    fetchProcedureCollection();
}

async function fetchProcedureCollection() {
    const fromDate = document.getElementById('pcrFromDate')?.value || '';
    const toDate = document.getElementById('pcrToDate')?.value || '';
    const userSel = document.getElementById('pcrUserSelect');
    const user = userSel?.value || 'All Users';
    const status = document.getElementById('pcrStatusSelect')?.value || 'ALL';
    const type = document.getElementById('pcrTypeSelect')?.value || 'ALL';
    const tbody = document.getElementById('pcrTableBody');
    const tfoot = document.getElementById('pcrTableFoot');
    if (!tbody || !tfoot) return;

    try {
        const params = new URLSearchParams();
        if (fromDate) params.set('fromDate', fromDate);
        if (toDate) params.set('toDate', toDate);
        if (user) params.set('user', user);
        if (status) params.set('status', status);
        if (type) params.set('type', type);

        const res = await fetch(`/api/billing/reports/procedure-collection?${params.toString()}`);
        const rawText = await res.text();
        let data;
        try {
            data = JSON.parse(rawText);
        } catch (_) {
            throw new Error('Report API returned non-JSON response. Please restart the server.');
        }
        if (!res.ok || !data.success) {
            throw new Error(data.error || 'Failed to load Procedure Collection Report');
        }

        if (userSel && Array.isArray(data.users) && userSel.options.length <= 1) {
            data.users.forEach((u) => {
                const opt = document.createElement('option');
                opt.value = u;
                opt.textContent = u;
                userSel.appendChild(opt);
            });
        }

        const rows = Array.isArray(data.rows) ? data.rows : [];
        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="14" style="text-align:center; padding:16px; color:#666;">No procedure collection records found.</td></tr>';
        } else {
            tbody.innerHTML = rows.map((r) => `
                <tr>
                    <td>${r.date || ''}</td>
                    <td>${r.uhid_cr || ''}</td>
                    <td>${r.ip_no || ''}</td>
                    <td>${r.patient_name || ''}</td>
                    <td class="num">${Number(r.charge || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.dis_rs || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.rcv_a || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.bal || 0).toFixed(2)}</td>
                    <td>${r.narration || ''}</td>
                    <td>${r.user || ''}</td>
                    <td>${r.ac || ''}</td>
                    <td>${r.p_sts || ''}</td>
                    <td>${r.p_mode || ''}</td>
                    <td>${r.pannel || ''}</td>
                </tr>
            `).join('');
        }

        const totals = data.totals || { charge: 0, dis_rs: 0, rcv_a: 0, bal: 0 };
        tfoot.innerHTML = `
            <tr class="pcr-total-row">
                <td colspan="4">Total</td>
                <td class="num">${Number(totals.charge || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.dis_rs || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.rcv_a || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.bal || 0).toFixed(2)}</td>
                <td colspan="6"></td>
            </tr>
        `;
    } catch (err) {
        console.error('Procedure Collection Report error:', err);
        tbody.innerHTML = `<tr><td colspan="14" style="text-align:center; padding:16px; color:#c62828;">${err.message}</td></tr>`;
        tfoot.innerHTML = '';
    }
}

function printProcedureCollection() {
    const printArea = document.getElementById('pcrPrintArea');
    if (!printArea) return;
    const fromDate = document.getElementById('pcrFromDate')?.value || '';
    const toDate = document.getElementById('pcrToDate')?.value || '';
    const w = window.open('', '_blank', 'width=1050,height=650');
    if (!w) return;
    w.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Procedure Collection Report</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; color: #111; }
                h2 { margin: 0 0 4px 0; font-size: 18px; }
                p { margin: 0 0 14px 0; font-size: 12px; color: #444; }
                table { width: 100%; border-collapse: collapse; font-size: 11px; }
                th, td { border: 1px solid #999; padding: 5px 6px; text-align: left; }
                th { background: #e6eef8; }
                .num { text-align: right; }
                .pcr-total-row td { background: #fff3cd; font-weight: bold; }
            </style>
        </head>
        <body>
            <h2>Procedure Collection Report</h2>
            <p>From Date: ${fromDate} &nbsp;|&nbsp; To Date: ${toDate}</p>
            ${printArea.innerHTML}
        </body>
        </html>
    `);
    w.document.close();
    w.focus();
    w.print();
}

function closeProcedureCollectionWindow() {
    const win = document.getElementById('procedureCollectionWindow');
    if (win) win.remove();
    const container = document.getElementById('billingWindowsContainer');
    const watermark = document.getElementById('billingWatermark');
    if (watermark && (!container || container.children.length === 0)) {
        watermark.style.display = 'flex';
    }
}


// =========================================================================
// 16. PROCEDURE REFUND REPORT VIEW
// =========================================================================

function openProcedureRefundWindow() {
    const container = document.getElementById('billingWindowsContainer');
    if (!container) return;

    const existing = document.getElementById('procedureRefundWindow');
    if (existing) {
        existing.style.display = 'flex';
        fetchProcedureRefund();
        return;
    }

    const watermark = document.getElementById('billingWatermark');
    if (watermark) watermark.style.display = 'none';

    const today = new Date().toISOString().split('T')[0];

    const win = document.createElement('div');
    win.id = 'procedureRefundWindow';
    win.className = 'billing-window prf-report-window';
    const wsEl = document.getElementById('billingMainWorkspace') || container;
    const wsRect = wsEl.getBoundingClientRect ? wsEl.getBoundingClientRect() : { left: 0, top: 44, width: window.innerWidth, height: window.innerHeight - 80 };
    const wsWidth = wsRect.width > 100 ? wsRect.width : window.innerWidth;
    const wsHeight = wsRect.height > 100 ? wsRect.height : (window.innerHeight - 80);
    const initW = Math.min(1180, Math.max(620, wsWidth - 40));
    const initH = Math.min(660, Math.max(380, wsHeight - 36));
    const initLeft = Math.round(wsRect.left + Math.max(12, (wsWidth - initW) / 2));
    const initTop = Math.round(wsRect.top + Math.max(10, (wsHeight - initH) / 2));

    win.style.cssText = `position:fixed; top:${initTop}px; left:${initLeft}px; width:${initW}px; height:${initH}px; transform:none; display:flex; flex-direction:column; background:#f4f7fb; border:1px solid #9db4cc; border-radius:4px; overflow:hidden; box-shadow:0 6px 20px rgba(0,0,0,0.18); resize:both; min-width:580px; min-height:340px; z-index:260;`;

    win.innerHTML = `
        <style>
            .prf-report-window .prf-header {
                background: linear-gradient(180deg, #1b5e9c 0%, #144a7d 100%);
                color: #fff;
                padding: 7px 12px;
                font-size: 13px;
                font-weight: 700;
                display: flex;
                align-items: center;
                justify-content: space-between;
                cursor: move;
                user-select: none;
            }
            .prf-report-window .prf-toolbar {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 8px;
                padding: 8px 12px;
                background: #e9f0f8;
                border-bottom: 1px solid #c6d6e8;
                font-size: 12px;
            }
            .prf-report-window .prf-toolbar label {
                font-weight: 700;
                color: #1f3b5c;
            }
            .prf-report-window .prf-toolbar input[type="date"] {
                padding: 4px 7px;
                border: 1px solid #9db4cc;
                border-radius: 3px;
                font-size: 12px;
                background: #fff;
            }
            .prf-report-window .prf-btn {
                padding: 5px 12px;
                border: 1px solid #1565c0;
                border-radius: 3px;
                background: #1976d2;
                color: #fff;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
            }
            .prf-report-window .prf-btn:hover { background: #125aa3; }
            .prf-report-window .prf-btn-close {
                background: #c62828;
                border-color: #b71c1c;
            }
            .prf-report-window .prf-btn-close:hover { background: #a71d1d; }
            .prf-report-window .prf-body {
                flex: 1;
                overflow: auto;
                padding: 12px 14px;
                background: #fff;
            }
            .prf-report-window table.prf-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 12px;
            }
            .prf-report-window table.prf-table th {
                background: #dce8f5;
                color: #153657;
                border: 1px solid #b5c8dc;
                padding: 6px 8px;
                text-align: left;
                font-weight: 700;
                white-space: nowrap;
            }
            .prf-report-window table.prf-table th.num,
            .prf-report-window table.prf-table td.num {
                text-align: right;
            }
            .prf-report-window table.prf-table td {
                border: 1px solid #d5e0ec;
                padding: 5px 8px;
                color: #222;
            }
            .prf-report-window table.prf-table tbody tr:nth-child(even) {
                background: #f9fbfd;
            }
            .prf-report-window table.prf-table tfoot tr.prf-total-row td {
                background: #fff3cd;
                font-weight: 700;
                color: #1a1a1a;
                border-top: 2px solid #b5c8dc;
            }
            .prf-report-window .prf-footer {
                display: flex;
                justify-content: center;
                align-items: center;
                padding: 8px 12px;
                background: #e9f0f8;
                border-top: 1px solid #c6d6e8;
            }
        </style>
        <div class="prf-header window-header">
            <span><i class="fa-solid fa-rotate-left" style="margin-right:6px;"></i>Procedure Refund Report</span>
            <button type="button" onclick="closeProcedureRefundWindow()" style="background:none;border:none;color:#fff;cursor:pointer;font-size:15px;font-weight:bold;" title="Close">&times;</button>
        </div>
        <div class="prf-toolbar">
            <label for="prfFromDate">From Date :</label>
            <input type="date" id="prfFromDate" value="${today}" />
            <label for="prfToDate">To Date :</label>
            <input type="date" id="prfToDate" value="${today}" />
            <button type="button" class="prf-btn" onclick="fetchProcedureRefund()">
                <i class="fa-solid fa-magnifying-glass"></i> Show
            </button>
            <button type="button" class="prf-btn prf-btn-close" onclick="closeProcedureRefundWindow()">
                <i class="fa-solid fa-xmark"></i> Close
            </button>
        </div>
        <div class="prf-body" id="prfPrintArea">
            <table class="prf-table">
                <thead>
                    <tr>
                        <th>RCPT/MEMO</th>
                        <th>UHID/C.R</th>
                        <th>IP No.</th>
                        <th>Patient Name</th>
                        <th>Procedure</th>
                        <th class="num">Refund</th>
                        <th>Narration</th>
                        <th>User</th>
                        <th>Refund Date</th>
                        <th>Time</th>
                    </tr>
                </thead>
                <tbody id="prfTableBody">
                    <tr><td colspan="10" style="text-align:center; padding:16px; color:#666;">Loading...</td></tr>
                </tbody>
                <tfoot id="prfTableFoot"></tfoot>
            </table>
        </div>
        <div class="prf-footer">
            <button type="button" class="prf-btn" onclick="printProcedureRefund()">
                <i class="fa-solid fa-print"></i> Print
            </button>
        </div>
    `;

    container.appendChild(win);

    const headerEl = win.querySelector('.window-header');
    if (headerEl) {
        let isDragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
        win.addEventListener('mousedown', () => {
            if (typeof bringWindowToFront === 'function') {
                bringWindowToFront(win);
            } else {
                win.style.zIndex = String(++windowTopZIndex || 360);
            }
        });
        headerEl.addEventListener('mousedown', (ev) => {
            if (ev.target.closest('button')) return;
            isDragging = true;
            startX = ev.clientX;
            startY = ev.clientY;
            origLeft = win.offsetLeft;
            origTop = win.offsetTop;
            ev.preventDefault();
        });
        document.addEventListener('mousemove', (ev) => {
            if (!isDragging) return;
            win.style.left = Math.max(0, origLeft + (ev.clientX - startX)) + 'px';
            win.style.top = Math.max(0, origTop + (ev.clientY - startY)) + 'px';
        });
        document.addEventListener('mouseup', () => { isDragging = false; });
    }

    fetchProcedureRefund();
}

async function fetchProcedureRefund() {
    const fromDate = document.getElementById('prfFromDate')?.value || '';
    const toDate = document.getElementById('prfToDate')?.value || '';
    const tbody = document.getElementById('prfTableBody');
    const tfoot = document.getElementById('prfTableFoot');
    if (!tbody || !tfoot) return;

    try {
        const params = new URLSearchParams();
        if (fromDate) params.set('fromDate', fromDate);
        if (toDate) params.set('toDate', toDate);

        const res = await fetch(`/api/billing/reports/procedure-refund?${params.toString()}`);
        const rawText = await res.text();
        let data;
        try {
            data = JSON.parse(rawText);
        } catch (_) {
            throw new Error('Report API returned non-JSON response. Please restart the server.');
        }
        if (!res.ok || !data.success) {
            throw new Error(data.error || 'Failed to load Procedure Refund Report');
        }

        const rows = Array.isArray(data.rows) ? data.rows : [];
        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:16px; color:#666;">No procedure refund records found.</td></tr>';
        } else {
            tbody.innerHTML = rows.map((r) => `
                <tr>
                    <td>${r.rcpt_memo || ''}</td>
                    <td>${r.uhid_cr || ''}</td>
                    <td>${r.ip_no || ''}</td>
                    <td>${r.patient_name || ''}</td>
                    <td>${r.procedure || ''}</td>
                    <td class="num">${Number(r.refund || 0).toFixed(2)}</td>
                    <td>${r.narration || ''}</td>
                    <td>${r.user || ''}</td>
                    <td>${r.refund_date || ''}</td>
                    <td>${r.time || ''}</td>
                </tr>
            `).join('');
        }

        const totalRefund = Number(data.totalRefund || 0);
        tfoot.innerHTML = `
            <tr class="prf-total-row">
                <td colspan="4"></td>
                <td>Total Refund :</td>
                <td class="num">${totalRefund.toFixed(2)}</td>
                <td colspan="4"></td>
            </tr>
        `;
    } catch (err) {
        console.error('Procedure Refund Report error:', err);
        tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:16px; color:#c62828;">${err.message}</td></tr>`;
        tfoot.innerHTML = '';
    }
}

function printProcedureRefund() {
    const printArea = document.getElementById('prfPrintArea');
    if (!printArea) return;
    const fromDate = document.getElementById('prfFromDate')?.value || '';
    const toDate = document.getElementById('prfToDate')?.value || '';
    const w = window.open('', '_blank', 'width=980,height=650');
    if (!w) return;
    w.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Procedure Refund Report</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; color: #111; }
                h2 { margin: 0 0 4px 0; font-size: 18px; }
                p { margin: 0 0 14px 0; font-size: 12px; color: #444; }
                table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
                th, td { border: 1px solid #999; padding: 6px 8px; text-align: left; }
                th { background: #e6eef8; }
                .num { text-align: right; }
                .prf-total-row td { background: #fff3cd; font-weight: bold; }
            </style>
        </head>
        <body>
            <h2>Procedure Refund Report</h2>
            <p>From Date: ${fromDate} &nbsp;|&nbsp; To Date: ${toDate}</p>
            ${printArea.innerHTML}
        </body>
        </html>
    `);
    w.document.close();
    w.focus();
    w.print();
}

function closeProcedureRefundWindow() {
    const win = document.getElementById('procedureRefundWindow');
    if (win) win.remove();
    const container = document.getElementById('billingWindowsContainer');
    const watermark = document.getElementById('billingWatermark');
    if (watermark && (!container || container.children.length === 0)) {
        watermark.style.display = 'flex';
    }
}


// =========================================================================
// 17. PROCEDURE REFUND DETAIL REPORT VIEW
// =========================================================================

function openProcedureRefundDetailWindow() {
    const container = document.getElementById('billingWindowsContainer');
    if (!container) return;

    const existing = document.getElementById('procedureRefundDetailWindow');
    if (existing) {
        existing.style.display = 'flex';
        fetchProcedureRefundDetail();
        return;
    }

    const watermark = document.getElementById('billingWatermark');
    if (watermark) watermark.style.display = 'none';

    const today = new Date().toISOString().split('T')[0];

    const win = document.createElement('div');
    win.id = 'procedureRefundDetailWindow';
    win.className = 'billing-window prfd-report-window';
    const wsEl = document.getElementById('billingMainWorkspace') || container;
    const wsRect = wsEl.getBoundingClientRect ? wsEl.getBoundingClientRect() : { left: 0, top: 44, width: window.innerWidth, height: window.innerHeight - 80 };
    const wsWidth = wsRect.width > 100 ? wsRect.width : window.innerWidth;
    const wsHeight = wsRect.height > 100 ? wsRect.height : (window.innerHeight - 80);
    const initW = Math.min(1220, Math.max(640, wsWidth - 36));
    const initH = Math.min(680, Math.max(400, wsHeight - 32));
    const initLeft = Math.round(wsRect.left + Math.max(12, (wsWidth - initW) / 2));
    const initTop = Math.round(wsRect.top + Math.max(10, (wsHeight - initH) / 2));

    win.style.cssText = `position:fixed; top:${initTop}px; left:${initLeft}px; width:${initW}px; height:${initH}px; transform:none; display:flex; flex-direction:column; background:#f4f7fb; border:1px solid #9db4cc; border-radius:4px; overflow:hidden; box-shadow:0 6px 20px rgba(0,0,0,0.18); resize:both; min-width:600px; min-height:340px; z-index:270;`;

    win.innerHTML = `
        <style>
            .prfd-report-window .prfd-header {
                background: linear-gradient(180deg, #1b5e9c 0%, #144a7d 100%);
                color: #fff;
                padding: 7px 12px;
                font-size: 13px;
                font-weight: 700;
                display: flex;
                align-items: center;
                justify-content: space-between;
                cursor: move;
                user-select: none;
            }
            .prfd-report-window .prfd-toolbar {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 8px;
                padding: 8px 12px;
                background: #e9f0f8;
                border-bottom: 1px solid #c6d6e8;
                font-size: 12px;
            }
            .prfd-report-window .prfd-toolbar label {
                font-weight: 700;
                color: #1f3b5c;
            }
            .prfd-report-window .prfd-toolbar input[type="date"],
            .prfd-report-window .prfd-toolbar select {
                padding: 4px 7px;
                border: 1px solid #9db4cc;
                border-radius: 3px;
                font-size: 12px;
                background: #fff;
            }
            .prfd-report-window .prfd-btn {
                padding: 5px 12px;
                border: 1px solid #1565c0;
                border-radius: 3px;
                background: #1976d2;
                color: #fff;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
            }
            .prfd-report-window .prfd-btn:hover { background: #125aa3; }
            .prfd-report-window .prfd-btn-close {
                background: #c62828;
                border-color: #b71c1c;
            }
            .prfd-report-window .prfd-btn-close:hover { background: #a71d1d; }
            .prfd-report-window .prfd-body {
                flex: 1;
                overflow: auto;
                padding: 12px 14px;
                background: #fff;
            }
            .prfd-report-window table.prfd-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 11.5px;
            }
            .prfd-report-window table.prfd-table th {
                background: #dce8f5;
                color: #153657;
                border: 1px solid #b5c8dc;
                padding: 6px 7px;
                text-align: left;
                font-weight: 700;
                white-space: nowrap;
            }
            .prfd-report-window table.prfd-table th.num,
            .prfd-report-window table.prfd-table td.num {
                text-align: right;
            }
            .prfd-report-window table.prfd-table td {
                border: 1px solid #d5e0ec;
                padding: 5px 7px;
                color: #222;
            }
            .prfd-report-window table.prfd-table tbody tr:nth-child(even) {
                background: #f9fbfd;
            }
            .prfd-report-window table.prfd-table tfoot tr.prfd-total-row td {
                background: #fff3cd;
                font-weight: 700;
                color: #1a1a1a;
                border-top: 2px solid #b5c8dc;
            }
            .prfd-report-window .prfd-footer {
                display: flex;
                justify-content: center;
                align-items: center;
                padding: 8px 12px;
                background: #e9f0f8;
                border-top: 1px solid #c6d6e8;
            }
        </style>
        <div class="prfd-header window-header">
            <span><i class="fa-solid fa-file-invoice" style="margin-right:6px;"></i>Procedure Refund Detail Report</span>
            <button type="button" onclick="closeProcedureRefundDetailWindow()" style="background:none;border:none;color:#fff;cursor:pointer;font-size:15px;font-weight:bold;" title="Close">&times;</button>
        </div>
        <div class="prfd-toolbar">
            <label for="prfdFromDate">From Date :</label>
            <input type="date" id="prfdFromDate" value="${today}" />
            <label for="prfdToDate">To Date :</label>
            <input type="date" id="prfdToDate" value="${today}" />
            <button type="button" class="prfd-btn" onclick="fetchProcedureRefundDetail()">
                <i class="fa-solid fa-magnifying-glass"></i> Show
            </button>
            <label for="prfdCategory">Category</label>
            <select id="prfdCategory" onchange="fetchProcedureRefundDetail()">
                <option value="ALL">All Categories</option>
            </select>
            <label for="prfdPanel">Pannel</label>
            <select id="prfdPanel" onchange="fetchProcedureRefundDetail()">
                <option value="ALL">All Panels</option>
            </select>
            <button type="button" class="prfd-btn prfd-btn-close" onclick="closeProcedureRefundDetailWindow()">
                <i class="fa-solid fa-xmark"></i> Close
            </button>
        </div>
        <div class="prfd-body" id="prfdPrintArea">
            <table class="prfd-table">
                <thead>
                    <tr>
                        <th>RCPT/MEMO</th>
                        <th>Date</th>
                        <th>UHID/C.R</th>
                        <th>IP No.</th>
                        <th>Patient Category</th>
                        <th>Procedure Name</th>
                        <th>Pro. Type</th>
                        <th>Unit</th>
                        <th class="num">Charge</th>
                        <th class="num">Dis(Rs.)</th>
                        <th class="num">Pay_Amt.</th>
                        <th>Mode</th>
                    </tr>
                </thead>
                <tbody id="prfdTableBody">
                    <tr><td colspan="12" style="text-align:center; padding:16px; color:#666;">Loading...</td></tr>
                </tbody>
                <tfoot id="prfdTableFoot"></tfoot>
            </table>
        </div>
        <div class="prfd-footer">
            <button type="button" class="prfd-btn" onclick="printProcedureRefundDetail()">
                <i class="fa-solid fa-print"></i> Print
            </button>
        </div>
    `;

    container.appendChild(win);

    const headerEl = win.querySelector('.window-header');
    if (headerEl) {
        let isDragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
        win.addEventListener('mousedown', () => {
            if (typeof bringWindowToFront === 'function') {
                bringWindowToFront(win);
            } else {
                win.style.zIndex = String(++windowTopZIndex || 370);
            }
        });
        headerEl.addEventListener('mousedown', (ev) => {
            if (ev.target.closest('button')) return;
            isDragging = true;
            startX = ev.clientX;
            startY = ev.clientY;
            origLeft = win.offsetLeft;
            origTop = win.offsetTop;
            ev.preventDefault();
        });
        document.addEventListener('mousemove', (ev) => {
            if (!isDragging) return;
            win.style.left = Math.max(0, origLeft + (ev.clientX - startX)) + 'px';
            win.style.top = Math.max(0, origTop + (ev.clientY - startY)) + 'px';
        });
        document.addEventListener('mouseup', () => { isDragging = false; });
    }

    fetchProcedureRefundDetail();
}

async function fetchProcedureRefundDetail() {
    const fromDate = document.getElementById('prfdFromDate')?.value || '';
    const toDate = document.getElementById('prfdToDate')?.value || '';
    const catSel = document.getElementById('prfdCategory');
    const pnlSel = document.getElementById('prfdPanel');
    const category = catSel?.value || 'ALL';
    const panel = pnlSel?.value || 'ALL';
    const tbody = document.getElementById('prfdTableBody');
    const tfoot = document.getElementById('prfdTableFoot');
    if (!tbody || !tfoot) return;

    try {
        const params = new URLSearchParams();
        if (fromDate) params.set('fromDate', fromDate);
        if (toDate) params.set('toDate', toDate);
        if (category) params.set('category', category);
        if (panel) params.set('panel', panel);

        const res = await fetch(`/api/billing/reports/procedure-refund-detail?${params.toString()}`);
        const rawText = await res.text();
        let data;
        try {
            data = JSON.parse(rawText);
        } catch (_) {
            throw new Error('Report API returned non-JSON response. Please restart the server.');
        }
        if (!res.ok || !data.success) {
            throw new Error(data.error || 'Failed to load Procedure Refund Detail Report');
        }

        if (catSel && Array.isArray(data.categories) && catSel.options.length <= 1) {
            data.categories.forEach((c) => {
                const opt = document.createElement('option');
                opt.value = c;
                opt.textContent = c;
                catSel.appendChild(opt);
            });
        }
        if (pnlSel && Array.isArray(data.panels) && pnlSel.options.length <= 1) {
            data.panels.forEach((p) => {
                const opt = document.createElement('option');
                opt.value = p;
                opt.textContent = p;
                pnlSel.appendChild(opt);
            });
        }

        const rows = Array.isArray(data.rows) ? data.rows : [];
        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="12" style="text-align:center; padding:16px; color:#666;">No procedure refund detail records found.</td></tr>';
        } else {
            tbody.innerHTML = rows.map((r) => `
                <tr>
                    <td>${r.rcpt_memo || ''}</td>
                    <td>${r.date || ''}</td>
                    <td>${r.uhid_cr || ''}</td>
                    <td>${r.ip_no || ''}</td>
                    <td>${r.patient_category || ''}</td>
                    <td>${r.procedure_name || ''}</td>
                    <td>${r.pro_type || ''}</td>
                    <td>${r.unit || ''}</td>
                    <td class="num">${Number(r.charge || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.dis_rs || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.pay_amt || 0).toFixed(2)}</td>
                    <td>${r.mode || ''}</td>
                </tr>
            `).join('');
        }

        const totals = data.totals || { charge: 0, dis_rs: 0, pay_amt: 0 };
        tfoot.innerHTML = `
            <tr class="prfd-total-row">
                <td colspan="8">Total</td>
                <td class="num">${Number(totals.charge || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.dis_rs || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.pay_amt || 0).toFixed(2)}</td>
                <td></td>
            </tr>
        `;
    } catch (err) {
        console.error('Procedure Refund Detail Report error:', err);
        tbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding:16px; color:#c62828;">${err.message}</td></tr>`;
        tfoot.innerHTML = '';
    }
}

function printProcedureRefundDetail() {
    const printArea = document.getElementById('prfdPrintArea');
    if (!printArea) return;
    const fromDate = document.getElementById('prfdFromDate')?.value || '';
    const toDate = document.getElementById('prfdToDate')?.value || '';
    const w = window.open('', '_blank', 'width=1050,height=650');
    if (!w) return;
    w.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Procedure Refund Detail Report</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; color: #111; }
                h2 { margin: 0 0 4px 0; font-size: 18px; }
                p { margin: 0 0 14px 0; font-size: 12px; color: #444; }
                table { width: 100%; border-collapse: collapse; font-size: 11px; }
                th, td { border: 1px solid #999; padding: 5px 6px; text-align: left; }
                th { background: #e6eef8; }
                .num { text-align: right; }
                .prfd-total-row td { background: #fff3cd; font-weight: bold; }
            </style>
        </head>
        <body>
            <h2>Procedure Refund Detail Report</h2>
            <p>From Date: ${fromDate} &nbsp;|&nbsp; To Date: ${toDate}</p>
            ${printArea.innerHTML}
        </body>
        </html>
    `);
    w.document.close();
    w.focus();
    w.print();
}

function closeProcedureRefundDetailWindow() {
    const win = document.getElementById('procedureRefundDetailWindow');
    if (win) win.remove();
    const container = document.getElementById('billingWindowsContainer');
    const watermark = document.getElementById('billingWatermark');
    if (watermark && (!container || container.children.length === 0)) {
        watermark.style.display = 'flex';
    }
}


// =========================================================================
// 18. PROCEDURE SUMMARY REPORT VIEW
// =========================================================================

function openProcedureSummaryWindow() {
    const container = document.getElementById('billingWindowsContainer');
    if (!container) return;

    const existing = document.getElementById('procedureSummaryWindow');
    if (existing) {
        existing.style.display = 'flex';
        fetchProcedureSummary();
        return;
    }

    const watermark = document.getElementById('billingWatermark');
    if (watermark) watermark.style.display = 'none';

    const today = new Date().toISOString().split('T')[0];

    const win = document.createElement('div');
    win.id = 'procedureSummaryWindow';
    win.className = 'billing-window psr-report-window';
    const wsEl = document.getElementById('billingMainWorkspace') || container;
    const wsRect = wsEl.getBoundingClientRect ? wsEl.getBoundingClientRect() : { left: 0, top: 44, width: window.innerWidth, height: window.innerHeight - 80 };
    const wsWidth = wsRect.width > 100 ? wsRect.width : window.innerWidth;
    const wsHeight = wsRect.height > 100 ? wsRect.height : (window.innerHeight - 80);
    const initW = Math.min(1160, Math.max(600, wsWidth - 40));
    const initH = Math.min(660, Math.max(380, wsHeight - 36));
    const initLeft = Math.round(wsRect.left + Math.max(12, (wsWidth - initW) / 2));
    const initTop = Math.round(wsRect.top + Math.max(10, (wsHeight - initH) / 2));

    win.style.cssText = `position:fixed; top:${initTop}px; left:${initLeft}px; width:${initW}px; height:${initH}px; transform:none; display:flex; flex-direction:column; background:#f4f7fb; border:1px solid #9db4cc; border-radius:4px; overflow:hidden; box-shadow:0 6px 20px rgba(0,0,0,0.18); resize:both; min-width:580px; min-height:340px; z-index:280;`;

    win.innerHTML = `
        <style>
            .psr-report-window .psr-header {
                background: linear-gradient(180deg, #1b5e9c 0%, #144a7d 100%);
                color: #fff;
                padding: 7px 12px;
                font-size: 13px;
                font-weight: 700;
                display: flex;
                align-items: center;
                justify-content: space-between;
                cursor: move;
                user-select: none;
            }
            .psr-report-window .psr-toolbar {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 8px;
                padding: 8px 12px;
                background: #e9f0f8;
                border-bottom: 1px solid #c6d6e8;
                font-size: 12px;
            }
            .psr-report-window .psr-toolbar label {
                font-weight: 700;
                color: #1f3b5c;
            }
            .psr-report-window .psr-toolbar input[type="date"],
            .psr-report-window .psr-toolbar select {
                padding: 4px 7px;
                border: 1px solid #9db4cc;
                border-radius: 3px;
                font-size: 12px;
                background: #fff;
            }
            .psr-report-window .psr-btn {
                padding: 5px 12px;
                border: 1px solid #1565c0;
                border-radius: 3px;
                background: #1976d2;
                color: #fff;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
            }
            .psr-report-window .psr-btn:hover { background: #125aa3; }
            .psr-report-window .psr-btn-close {
                background: #c62828;
                border-color: #b71c1c;
            }
            .psr-report-window .psr-btn-close:hover { background: #a71d1d; }
            .psr-report-window .psr-body {
                flex: 1;
                overflow: auto;
                padding: 12px 14px;
                background: #fff;
            }
            .psr-report-window table.psr-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 12px;
            }
            .psr-report-window table.psr-table th {
                background: #dce8f5;
                color: #153657;
                border: 1px solid #b5c8dc;
                padding: 6px 8px;
                text-align: left;
                font-weight: 700;
                white-space: nowrap;
            }
            .psr-report-window table.psr-table th.num,
            .psr-report-window table.psr-table td.num {
                text-align: right;
            }
            .psr-report-window table.psr-table td {
                border: 1px solid #d5e0ec;
                padding: 5px 8px;
                color: #222;
            }
            .psr-report-window table.psr-table tbody tr:nth-child(even) {
                background: #f9fbfd;
            }
            .psr-report-window table.psr-table tfoot tr.psr-total-row td {
                background: #fff3cd;
                font-weight: 700;
                color: #1a1a1a;
                border-top: 2px solid #b5c8dc;
            }
            .psr-report-window .psr-footer {
                display: flex;
                justify-content: center;
                align-items: center;
                padding: 8px 12px;
                background: #e9f0f8;
                border-top: 1px solid #c6d6e8;
            }
        </style>
        <div class="psr-header window-header">
            <span><i class="fa-solid fa-table-list" style="margin-right:6px;"></i>Procedure Summary Report</span>
            <button type="button" onclick="closeProcedureSummaryWindow()" style="background:none;border:none;color:#fff;cursor:pointer;font-size:15px;font-weight:bold;" title="Close">&times;</button>
        </div>
        <div class="psr-toolbar">
            <label for="psrFromDate">From Date :</label>
            <input type="date" id="psrFromDate" value="${today}" />
            <label for="psrToDate">To Date :</label>
            <input type="date" id="psrToDate" value="${today}" />
            <button type="button" class="psr-btn" onclick="fetchProcedureSummary()">
                <i class="fa-solid fa-magnifying-glass"></i> Show
            </button>
            <label for="psrCategory">Category</label>
            <select id="psrCategory" onchange="fetchProcedureSummary()">
                <option value="ALL">All Categories</option>
            </select>
            <label for="psrType">Type</label>
            <select id="psrType" onchange="fetchProcedureSummary()">
                <option value="ALL">All</option>
                <option value="OPD">OPD</option>
                <option value="IPD">IPD</option>
            </select>
            <button type="button" class="psr-btn psr-btn-close" onclick="closeProcedureSummaryWindow()">
                <i class="fa-solid fa-xmark"></i> Close
            </button>
        </div>
        <div class="psr-body" id="psrPrintArea">
            <table class="psr-table">
                <thead>
                    <tr>
                        <th style="width:55px;">S.No</th>
                        <th>Procedure Category</th>
                        <th>Procedure Name</th>
                        <th>Unit</th>
                        <th class="num">Charge</th>
                        <th class="num">Dis(Rs.)</th>
                        <th class="num">Cash</th>
                        <th class="num">Bal.</th>
                    </tr>
                </thead>
                <tbody id="psrTableBody">
                    <tr><td colspan="8" style="text-align:center; padding:16px; color:#666;">Loading...</td></tr>
                </tbody>
                <tfoot id="psrTableFoot"></tfoot>
            </table>
        </div>
        <div class="psr-footer">
            <button type="button" class="psr-btn" onclick="printProcedureSummary()">
                <i class="fa-solid fa-print"></i> Print
            </button>
        </div>
    `;

    container.appendChild(win);

    const headerEl = win.querySelector('.window-header');
    if (headerEl) {
        let isDragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
        win.addEventListener('mousedown', () => {
            if (typeof bringWindowToFront === 'function') {
                bringWindowToFront(win);
            } else {
                win.style.zIndex = String(++windowTopZIndex || 380);
            }
        });
        headerEl.addEventListener('mousedown', (ev) => {
            if (ev.target.closest('button')) return;
            isDragging = true;
            startX = ev.clientX;
            startY = ev.clientY;
            origLeft = win.offsetLeft;
            origTop = win.offsetTop;
            ev.preventDefault();
        });
        document.addEventListener('mousemove', (ev) => {
            if (!isDragging) return;
            win.style.left = Math.max(0, origLeft + (ev.clientX - startX)) + 'px';
            win.style.top = Math.max(0, origTop + (ev.clientY - startY)) + 'px';
        });
        document.addEventListener('mouseup', () => { isDragging = false; });
    }

    fetchProcedureSummary();
}

async function fetchProcedureSummary() {
    const fromDate = document.getElementById('psrFromDate')?.value || '';
    const toDate = document.getElementById('psrToDate')?.value || '';
    const catSel = document.getElementById('psrCategory');
    const category = catSel?.value || 'ALL';
    const type = document.getElementById('psrType')?.value || 'ALL';
    const tbody = document.getElementById('psrTableBody');
    const tfoot = document.getElementById('psrTableFoot');
    if (!tbody || !tfoot) return;

    try {
        const params = new URLSearchParams();
        if (fromDate) params.set('fromDate', fromDate);
        if (toDate) params.set('toDate', toDate);
        if (category) params.set('category', category);
        if (type) params.set('type', type);

        const res = await fetch(`/api/billing/reports/procedure-summary?${params.toString()}`);
        const rawText = await res.text();
        let data;
        try {
            data = JSON.parse(rawText);
        } catch (_) {
            throw new Error('Report API returned non-JSON response. Please restart the server.');
        }
        if (!res.ok || !data.success) {
            throw new Error(data.error || 'Failed to load Procedure Summary Report');
        }

        if (catSel && Array.isArray(data.categories) && catSel.options.length <= 1) {
            data.categories.forEach((c) => {
                const opt = document.createElement('option');
                opt.value = c;
                opt.textContent = c;
                catSel.appendChild(opt);
            });
        }

        const rows = Array.isArray(data.rows) ? data.rows : [];
        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:16px; color:#666;">No procedure summary records found.</td></tr>';
        } else {
            tbody.innerHTML = rows.map((r, idx) => `
                <tr>
                    <td>${idx + 1}</td>
                    <td>${r.procedure_category || ''}</td>
                    <td>${r.procedure_name || ''}</td>
                    <td>${r.unit || ''}</td>
                    <td class="num">${Number(r.charge || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.dis_rs || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.cash || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.bal || 0).toFixed(2)}</td>
                </tr>
            `).join('');
        }

        const totals = data.totals || { charge: 0, dis_rs: 0, cash: 0, bal: 0 };
        tfoot.innerHTML = `
            <tr class="psr-total-row">
                <td colspan="2"></td>
                <td>Total Cash :</td>
                <td></td>
                <td class="num">${Number(totals.charge || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.dis_rs || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.cash || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.bal || 0).toFixed(2)}</td>
            </tr>
        `;
    } catch (err) {
        console.error('Procedure Summary Report error:', err);
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:16px; color:#c62828;">${err.message}</td></tr>`;
        tfoot.innerHTML = '';
    }
}

function printProcedureSummary() {
    const printArea = document.getElementById('psrPrintArea');
    if (!printArea) return;
    const fromDate = document.getElementById('psrFromDate')?.value || '';
    const toDate = document.getElementById('psrToDate')?.value || '';
    const w = window.open('', '_blank', 'width=960,height=650');
    if (!w) return;
    w.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Procedure Summary Report</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; color: #111; }
                h2 { margin: 0 0 4px 0; font-size: 18px; }
                p { margin: 0 0 14px 0; font-size: 12px; color: #444; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; }
                th, td { border: 1px solid #999; padding: 6px 8px; text-align: left; }
                th { background: #e6eef8; }
                .num { text-align: right; }
                .psr-total-row td { background: #fff3cd; font-weight: bold; }
            </style>
        </head>
        <body>
            <h2>Procedure Summary Report</h2>
            <p>From Date: ${fromDate} &nbsp;|&nbsp; To Date: ${toDate}</p>
            ${printArea.innerHTML}
        </body>
        </html>
    `);
    w.document.close();
    w.focus();
    w.print();
}

function closeProcedureSummaryWindow() {
    const win = document.getElementById('procedureSummaryWindow');
    if (win) win.remove();
    const container = document.getElementById('billingWindowsContainer');
    const watermark = document.getElementById('billingWatermark');
    if (watermark && (!container || container.children.length === 0)) {
        watermark.style.display = 'flex';
    }
}


// =========================================================================
// 19. INVESTIGATION RECEIPT COLLECTION REPORT VIEW
// =========================================================================

function openInvestigationCollectionWindow() {
    const container = document.getElementById('billingWindowsContainer');
    if (!container) return;

    const existing = document.getElementById('investigationCollectionWindow');
    if (existing) {
        existing.style.display = 'flex';
        fetchInvestigationCollection();
        return;
    }

    const watermark = document.getElementById('billingWatermark');
    if (watermark) watermark.style.display = 'none';

    const today = new Date().toISOString().split('T')[0];

    const win = document.createElement('div');
    win.id = 'investigationCollectionWindow';
    win.className = 'billing-window irc-report-window';
    const wsEl = document.getElementById('billingMainWorkspace') || container;
    const wsRect = wsEl.getBoundingClientRect ? wsEl.getBoundingClientRect() : { left: 0, top: 44, width: window.innerWidth, height: window.innerHeight - 80 };
    const wsWidth = wsRect.width > 100 ? wsRect.width : window.innerWidth;
    const wsHeight = wsRect.height > 100 ? wsRect.height : (window.innerHeight - 80);
    const initW = Math.min(1240, Math.max(660, wsWidth - 32));
    const initH = Math.min(680, Math.max(400, wsHeight - 32));
    const initLeft = Math.round(wsRect.left + Math.max(12, (wsWidth - initW) / 2));
    const initTop = Math.round(wsRect.top + Math.max(10, (wsHeight - initH) / 2));

    win.style.cssText = `position:fixed; top:${initTop}px; left:${initLeft}px; width:${initW}px; height:${initH}px; transform:none; display:flex; flex-direction:column; background:#f4f7fb; border:1px solid #9db4cc; border-radius:4px; overflow:hidden; box-shadow:0 6px 20px rgba(0,0,0,0.18); resize:both; min-width:620px; min-height:360px; z-index:290;`;

    win.innerHTML = `
        <style>
            .irc-report-window .irc-header {
                background: linear-gradient(180deg, #1b5e9c 0%, #144a7d 100%);
                color: #fff;
                padding: 7px 12px;
                font-size: 13px;
                font-weight: 700;
                display: flex;
                align-items: center;
                justify-content: space-between;
                cursor: move;
                user-select: none;
            }
            .irc-report-window .irc-toolbar {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 8px;
                padding: 8px 12px;
                background: #e9f0f8;
                border-bottom: 1px solid #c6d6e8;
                font-size: 12px;
            }
            .irc-report-window .irc-toolbar label {
                font-weight: 700;
                color: #1f3b5c;
            }
            .irc-report-window .irc-toolbar input[type="date"],
            .irc-report-window .irc-toolbar select {
                padding: 4px 7px;
                border: 1px solid #9db4cc;
                border-radius: 3px;
                font-size: 12px;
                background: #fff;
            }
            .irc-report-window .irc-btn {
                padding: 5px 12px;
                border: 1px solid #1565c0;
                border-radius: 3px;
                background: #1976d2;
                color: #fff;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
            }
            .irc-report-window .irc-btn:hover { background: #125aa3; }
            .irc-report-window .irc-btn-close {
                background: #c62828;
                border-color: #b71c1c;
            }
            .irc-report-window .irc-btn-close:hover { background: #a71d1d; }
            .irc-report-window .irc-count-badge {
                font-weight: 700;
                color: #154a7d;
                background: #dce8f5;
                padding: 4px 8px;
                border-radius: 3px;
                border: 1px solid #b5c8dc;
            }
            .irc-report-window .irc-body {
                flex: 1;
                overflow: auto;
                padding: 12px 14px;
                background: #fff;
            }
            .irc-report-window table.irc-table {
                width: 100%;
                border-collapse: collapse;
                font-size: 11.5px;
            }
            .irc-report-window table.irc-table th {
                background: #dce8f5;
                color: #153657;
                border: 1px solid #b5c8dc;
                padding: 6px 7px;
                text-align: left;
                font-weight: 700;
                white-space: nowrap;
            }
            .irc-report-window table.irc-table th.num,
            .irc-report-window table.irc-table td.num {
                text-align: right;
            }
            .irc-report-window table.irc-table td {
                border: 1px solid #d5e0ec;
                padding: 5px 7px;
                color: #222;
            }
            .irc-report-window table.irc-table tbody tr:nth-child(even) {
                background: #f9fbfd;
            }
            .irc-report-window table.irc-table tfoot tr.irc-total-row td {
                background: #fff3cd;
                font-weight: 700;
                color: #1a1a1a;
                border-top: 2px solid #b5c8dc;
            }
            .irc-report-window .irc-footer {
                display: flex;
                justify-content: center;
                align-items: center;
                padding: 8px 12px;
                background: #e9f0f8;
                border-top: 1px solid #c6d6e8;
            }
        </style>
        <div class="irc-header window-header">
            <span><i class="fa-solid fa-flask-vial" style="margin-right:6px;"></i>Investigation Receipt Collection</span>
            <button type="button" onclick="closeInvestigationCollectionWindow()" style="background:none;border:none;color:#fff;cursor:pointer;font-size:15px;font-weight:bold;" title="Close">&times;</button>
        </div>
        <div class="irc-toolbar">
            <label for="ircStartDate">Start Date :</label>
            <input type="date" id="ircStartDate" value="${today}" />
            <label for="ircEndDate">End Date :</label>
            <input type="date" id="ircEndDate" value="${today}" />
            <button type="button" class="irc-btn" onclick="fetchInvestigationCollection()">
                <i class="fa-solid fa-magnifying-glass"></i> Show
            </button>
            <label for="ircUserSelect">Select User</label>
            <select id="ircUserSelect" onchange="fetchInvestigationCollection()">
                <option value="All Users">All Users</option>
            </select>
            <label for="ircStatusSelect">Select Status</label>
            <select id="ircStatusSelect" onchange="fetchInvestigationCollection()">
                <option value="ALL">All</option>
                <option value="Paid">Paid</option>
                <option value="Unpaid">Unpaid</option>
            </select>
            <label for="ircTypeSelect">Type</label>
            <select id="ircTypeSelect" onchange="fetchInvestigationCollection()">
                <option value="ALL">All</option>
                <option value="OPD">OPD</option>
                <option value="IPD">IPD</option>
            </select>
            <button type="button" class="irc-btn irc-btn-close" onclick="closeInvestigationCollectionWindow()">
                <i class="fa-solid fa-xmark"></i> Close
            </button>
            <span class="irc-count-badge" id="ircTotalCountBadge">Total no.-&gt;0</span>
        </div>
        <div class="irc-body" id="ircPrintArea">
            <table class="irc-table">
                <thead>
                    <tr>
                        <th style="width:45px;">S.No</th>
                        <th>Receipt/Memo No.</th>
                        <th>UHID/C.R.No</th>
                        <th>IPD No.</th>
                        <th>Pt. Name</th>
                        <th>Dept</th>
                        <th>Test type</th>
                        <th class="num">Payable</th>
                        <th class="num">Discount</th>
                        <th class="num">Final Amt</th>
                        <th class="num">Rcv_Amt</th>
                        <th class="num">Balance</th>
                        <th>Dis. By</th>
                        <th>User</th>
                        <th>Status</th>
                        <th>Mode</th>
                    </tr>
                </thead>
                <tbody id="ircTableBody">
                    <tr><td colspan="16" style="text-align:center; padding:16px; color:#666;">Loading...</td></tr>
                </tbody>
                <tfoot id="ircTableFoot"></tfoot>
            </table>
        </div>
        <div class="irc-footer">
            <button type="button" class="irc-btn" onclick="printInvestigationCollection()">
                <i class="fa-solid fa-print"></i> Print
            </button>
        </div>
    `;

    container.appendChild(win);

    const headerEl = win.querySelector('.window-header');
    if (headerEl) {
        let isDragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
        win.addEventListener('mousedown', () => {
            if (typeof bringWindowToFront === 'function') {
                bringWindowToFront(win);
            } else {
                win.style.zIndex = String(++windowTopZIndex || 390);
            }
        });
        headerEl.addEventListener('mousedown', (ev) => {
            if (ev.target.closest('button')) return;
            isDragging = true;
            startX = ev.clientX;
            startY = ev.clientY;
            origLeft = win.offsetLeft;
            origTop = win.offsetTop;
            ev.preventDefault();
        });
        document.addEventListener('mousemove', (ev) => {
            if (!isDragging) return;
            const maxLeft = Math.max(0, window.innerWidth - 120);
            const maxTop = Math.max(0, window.innerHeight - 60);
            win.style.left = Math.min(maxLeft, Math.max(0, origLeft + (ev.clientX - startX))) + 'px';
            win.style.top = Math.min(maxTop, Math.max(0, origTop + (ev.clientY - startY))) + 'px';
        });
        document.addEventListener('mouseup', () => { isDragging = false; });
    }

    fetchInvestigationCollection();
}

async function fetchInvestigationCollection() {
    const startDate = document.getElementById('ircStartDate')?.value || '';
    const endDate = document.getElementById('ircEndDate')?.value || '';
    const userSel = document.getElementById('ircUserSelect');
    const user = userSel?.value || 'All Users';
    const status = document.getElementById('ircStatusSelect')?.value || 'ALL';
    const type = document.getElementById('ircTypeSelect')?.value || 'ALL';
    const tbody = document.getElementById('ircTableBody');
    const tfoot = document.getElementById('ircTableFoot');
    const badge = document.getElementById('ircTotalCountBadge');
    if (!tbody || !tfoot) return;

    try {
        const params = new URLSearchParams();
        if (startDate) params.set('startDate', startDate);
        if (endDate) params.set('endDate', endDate);
        if (user) params.set('user', user);
        if (status) params.set('status', status);
        if (type) params.set('type', type);

        const res = await fetch(`/api/billing/reports/investigation-collection?${params.toString()}`);
        const rawText = await res.text();
        let data;
        try {
            data = JSON.parse(rawText);
        } catch (_) {
            throw new Error('Report API returned non-JSON response. Please restart the server.');
        }
        if (!res.ok || !data.success) {
            throw new Error(data.error || 'Failed to load Investigation Receipt Collection');
        }

        if (userSel && Array.isArray(data.users) && userSel.options.length <= 1) {
            data.users.forEach((u) => {
                const opt = document.createElement('option');
                opt.value = u;
                opt.textContent = u;
                userSel.appendChild(opt);
            });
        }

        const rows = Array.isArray(data.rows) ? data.rows : [];
        if (badge) badge.textContent = `Total no.->${rows.length}`;

        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="16" style="text-align:center; padding:16px; color:#666;">No investigation receipt records found.</td></tr>';
        } else {
            tbody.innerHTML = rows.map((r, idx) => `
                <tr>
                    <td>${idx + 1}</td>
                    <td>${r.receipt_no || ''}</td>
                    <td>${r.uhid_cr || ''}</td>
                    <td>${r.ipd_no || ''}</td>
                    <td>${r.pt_name || ''}</td>
                    <td>${r.dept || ''}</td>
                    <td>${r.test_type || ''}</td>
                    <td class="num">${Number(r.payable || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.discount || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.final_amt || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.rcv_amt || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.balance || 0).toFixed(2)}</td>
                    <td>${r.dis_by || ''}</td>
                    <td>${r.user || ''}</td>
                    <td>${r.status || ''}</td>
                    <td>${r.mode || ''}</td>
                </tr>
            `).join('');
        }

        const totals = data.totals || { payable: 0, discount: 0, final_amt: 0, rcv_amt: 0, balance: 0 };
        tfoot.innerHTML = `
            <tr class="irc-total-row">
                <td colspan="7">Total Amt:</td>
                <td class="num">${Number(totals.payable || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.discount || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.final_amt || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.rcv_amt || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.balance || 0).toFixed(2)}</td>
                <td colspan="4"></td>
            </tr>
        `;
    } catch (err) {
        console.error('Investigation Receipt Collection error:', err);
        if (badge) badge.textContent = 'Total no.->0';
        tbody.innerHTML = `<tr><td colspan="16" style="text-align:center; padding:16px; color:#c62828;">${err.message}</td></tr>`;
        tfoot.innerHTML = '';
    }
}

function printInvestigationCollection() {
    const printArea = document.getElementById('ircPrintArea');
    if (!printArea) return;
    const startDate = document.getElementById('ircStartDate')?.value || '';
    const endDate = document.getElementById('ircEndDate')?.value || '';
    const w = window.open('', '_blank', 'width=1100,height=650');
    if (!w) return;
    w.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Investigation Receipt Collection</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; color: #111; }
                h2 { margin: 0 0 4px 0; font-size: 18px; }
                p { margin: 0 0 14px 0; font-size: 12px; color: #444; }
                table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
                th, td { border: 1px solid #999; padding: 4px 6px; text-align: left; }
                th { background: #e6eef8; }
                .num { text-align: right; }
                .irc-total-row td { background: #fff3cd; font-weight: bold; }
            </style>
        </head>
        <body>
            <h2>Investigation Receipt Collection</h2>
            <p>Start Date: ${startDate} &nbsp;|&nbsp; End Date: ${endDate}</p>
            ${printArea.innerHTML}
        </body>
        </html>
    `);
    w.document.close();
    w.focus();
    w.print();
}

function closeInvestigationCollectionWindow() {
    const win = document.getElementById('investigationCollectionWindow');
    if (win) win.remove();
    const container = document.getElementById('billingWindowsContainer');
    const watermark = document.getElementById('billingWatermark');
    if (watermark && (!container || container.children.length === 0)) {
        watermark.style.display = 'flex';
    }
}


// =========================================================================
// 20. INVESTIGATION RECEIPT REFUND REPORT VIEW
// =========================================================================

function openInvestigationRefundWindow() {
    const container = document.getElementById('billingWindowsContainer');
    if (!container) return;

    const existing = document.getElementById('investigationRefundWindow');
    if (existing) {
        existing.style.display = 'flex';
        fetchInvestigationRefund();
        return;
    }

    const watermark = document.getElementById('billingWatermark');
    if (watermark) watermark.style.display = 'none';

    const today = new Date().toISOString().split('T')[0];

    const win = document.createElement('div');
    win.id = 'investigationRefundWindow';
    win.className = 'billing-window irr-report-window';
    const wsEl = document.getElementById('billingMainWorkspace') || container;
    const wsRect = wsEl.getBoundingClientRect ? wsEl.getBoundingClientRect() : { left: 0, top: 44, width: window.innerWidth, height: window.innerHeight - 80 };
    const wsWidth = wsRect.width > 100 ? wsRect.width : window.innerWidth;
    const wsHeight = wsRect.height > 100 ? wsRect.height : (window.innerHeight - 80);
    const initW = Math.min(1220, Math.max(640, wsWidth - 36));
    const initH = Math.min(680, Math.max(400, wsHeight - 32));
    const initLeft = Math.round(wsRect.left + Math.max(12, (wsWidth - initW) / 2));
    const initTop = Math.round(wsRect.top + Math.max(10, (wsHeight - initH) / 2));

    win.style.cssText = `position:fixed; top:${initTop}px; left:${initLeft}px; width:${initW}px; height:${initH}px; transform:none; display:flex; flex-direction:column; background:#f4f7fb; border:1px solid #9db4cc; border-radius:4px; overflow:hidden; box-shadow:0 6px 20px rgba(0,0,0,0.18); resize:both; min-width:600px; min-height:360px; z-index:300;`;

    win.innerHTML = `
        <style>
            .irr-report-window .irr-header {
                background: linear-gradient(180deg, #1b5e9c 0%, #144a7d 100%);
                color: #fff;
                padding: 7px 12px;
                font-size: 13px;
                font-weight: 700;
                display: flex;
                align-items: center;
                justify-content: space-between;
                cursor: move;
                user-select: none;
            }
            .irr-report-window .irr-toolbar {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 8px;
                padding: 8px 12px;
                background: #e9f0f8;
                border-bottom: 1px solid #c6d6e8;
                font-size: 12px;
            }
            .irr-report-window .irr-toolbar label { font-weight: 700; color: #1f3b5c; }
            .irr-report-window .irr-toolbar input[type="date"] {
                padding: 4px 7px;
                border: 1px solid #9db4cc;
                border-radius: 3px;
                font-size: 12px;
                background: #fff;
            }
            .irr-report-window .irr-btn {
                padding: 5px 12px;
                border: 1px solid #1565c0;
                border-radius: 3px;
                background: #1976d2;
                color: #fff;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
            }
            .irr-report-window .irr-btn:hover { background: #125aa3; }
            .irr-report-window .irr-btn-close { background: #c62828; border-color: #b71c1c; }
            .irr-report-window .irr-btn-close:hover { background: #a71d1d; }
            .irr-report-window .irr-body { flex: 1; overflow: auto; padding: 12px 14px; background: #fff; }
            .irr-report-window table.irr-table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
            .irr-report-window table.irr-table th {
                background: #dce8f5; color: #153657; border: 1px solid #b5c8dc;
                padding: 6px 7px; text-align: left; font-weight: 700; white-space: nowrap;
            }
            .irr-report-window table.irr-table th.num,
            .irr-report-window table.irr-table td.num { text-align: right; }
            .irr-report-window table.irr-table td { border: 1px solid #d5e0ec; padding: 5px 7px; color: #222; }
            .irr-report-window table.irr-table tbody tr:nth-child(even) { background: #f9fbfd; }
            .irr-report-window table.irr-table tfoot tr.irr-total-row td {
                background: #fff3cd; font-weight: 700; color: #1a1a1a; border-top: 2px solid #b5c8dc;
            }
            .irr-report-window .irr-footer {
                display: flex; justify-content: center; align-items: center;
                padding: 8px 12px; background: #e9f0f8; border-top: 1px solid #c6d6e8;
            }
        </style>
        <div class="irr-header window-header">
            <span><i class="fa-solid fa-rotate-left" style="margin-right:6px;"></i>Investigation Receipt Refund Report</span>
            <button type="button" onclick="closeInvestigationRefundWindow()" style="background:none;border:none;color:#fff;cursor:pointer;font-size:15px;font-weight:bold;" title="Close">&times;</button>
        </div>
        <div class="irr-toolbar">
            <label for="irrStartDate">Start Date :</label>
            <input type="date" id="irrStartDate" value="${today}" />
            <label for="irrEndDate">End Date :</label>
            <input type="date" id="irrEndDate" value="${today}" />
            <button type="button" class="irr-btn" onclick="fetchInvestigationRefund()">
                <i class="fa-solid fa-magnifying-glass"></i> Show
            </button>
            <button type="button" class="irr-btn irr-btn-close" onclick="closeInvestigationRefundWindow()">
                <i class="fa-solid fa-xmark"></i> Close
            </button>
        </div>
        <div class="irr-body" id="irrPrintArea">
            <table class="irr-table">
                <thead>
                    <tr>
                        <th style="width:45px;">S.No</th>
                        <th class="num">Refund</th>
                        <th>Receipt No.</th>
                        <th>UHID/C.R.No</th>
                        <th>IPD No.</th>
                        <th>Patient Name</th>
                        <th>Age/Sex</th>
                        <th>Department</th>
                        <th class="num">Amount</th>
                        <th class="num">Discount</th>
                        <th class="num">T. Amount</th>
                        <th>User</th>
                        <th>Comments</th>
                    </tr>
                </thead>
                <tbody id="irrTableBody">
                    <tr><td colspan="13" style="text-align:center; padding:16px; color:#666;">Loading...</td></tr>
                </tbody>
                <tfoot id="irrTableFoot"></tfoot>
            </table>
        </div>
        <div class="irr-footer">
            <button type="button" class="irr-btn" onclick="printInvestigationRefund()">
                <i class="fa-solid fa-print"></i> Print
            </button>
        </div>
    `;

    container.appendChild(win);

    const headerEl = win.querySelector('.window-header');
    if (headerEl) {
        let isDragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
        win.addEventListener('mousedown', () => {
            if (typeof bringWindowToFront === 'function') bringWindowToFront(win);
            else win.style.zIndex = String(++windowTopZIndex || 400);
        });
        headerEl.addEventListener('mousedown', (ev) => {
            if (ev.target.closest('button')) return;
            isDragging = true;
            startX = ev.clientX;
            startY = ev.clientY;
            origLeft = win.offsetLeft;
            origTop = win.offsetTop;
            ev.preventDefault();
        });
        document.addEventListener('mousemove', (ev) => {
            if (!isDragging) return;
            const maxLeft = Math.max(0, window.innerWidth - 120);
            const maxTop = Math.max(0, window.innerHeight - 60);
            win.style.left = Math.min(maxLeft, Math.max(0, origLeft + (ev.clientX - startX))) + 'px';
            win.style.top = Math.min(maxTop, Math.max(0, origTop + (ev.clientY - startY))) + 'px';
        });
        document.addEventListener('mouseup', () => { isDragging = false; });
    }

    fetchInvestigationRefund();
}

async function fetchInvestigationRefund() {
    const startDate = document.getElementById('irrStartDate')?.value || '';
    const endDate = document.getElementById('irrEndDate')?.value || '';
    const tbody = document.getElementById('irrTableBody');
    const tfoot = document.getElementById('irrTableFoot');
    if (!tbody || !tfoot) return;

    try {
        const params = new URLSearchParams();
        if (startDate) params.set('startDate', startDate);
        if (endDate) params.set('endDate', endDate);

        const res = await fetch(`/api/billing/reports/investigation-refund?${params.toString()}`);
        const rawText = await res.text();
        let data;
        try { data = JSON.parse(rawText); } catch (_) { throw new Error('Report API returned non-JSON response. Please restart the server.'); }
        if (!res.ok || !data.success) throw new Error(data.error || 'Failed to load Investigation Refund Report');

        const rows = Array.isArray(data.rows) ? data.rows : [];
        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="13" style="text-align:center; padding:16px; color:#666;">No investigation refund records found.</td></tr>';
        } else {
            tbody.innerHTML = rows.map((r, idx) => `
                <tr>
                    <td>${idx + 1}</td>
                    <td class="num">${Number(r.refund || 0).toFixed(2)}</td>
                    <td>${r.receipt_no || ''}</td>
                    <td>${r.uhid_cr || ''}</td>
                    <td>${r.ipd_no || ''}</td>
                    <td>${r.patient_name || ''}</td>
                    <td>${r.age_sex || ''}</td>
                    <td>${r.department || ''}</td>
                    <td class="num">${Number(r.amount || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.discount || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.t_amount || 0).toFixed(2)}</td>
                    <td>${r.user || ''}</td>
                    <td>${r.comments || ''}</td>
                </tr>
            `).join('');
        }

        const totals = data.totals || { amount: 0, discount: 0, t_amount: 0 };
        tfoot.innerHTML = `
            <tr class="irr-total-row">
                <td colspan="8">Total Amt:</td>
                <td class="num">${Number(totals.amount || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.discount || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.t_amount || 0).toFixed(2)}</td>
                <td colspan="2"></td>
            </tr>
        `;
    } catch (err) {
        console.error('Investigation Refund Report error:', err);
        tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; padding:16px; color:#c62828;">${err.message}</td></tr>`;
        tfoot.innerHTML = '';
    }
}

function printInvestigationRefund() {
    const printArea = document.getElementById('irrPrintArea');
    if (!printArea) return;
    const startDate = document.getElementById('irrStartDate')?.value || '';
    const endDate = document.getElementById('irrEndDate')?.value || '';
    const w = window.open('', '_blank', 'width=1050,height=650');
    if (!w) return;
    w.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Investigation Receipt Refund Report</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; color: #111; }
                h2 { margin: 0 0 4px 0; font-size: 18px; }
                p { margin: 0 0 14px 0; font-size: 12px; color: #444; }
                table { width: 100%; border-collapse: collapse; font-size: 11px; }
                th, td { border: 1px solid #999; padding: 5px 6px; text-align: left; }
                th { background: #e6eef8; }
                .num { text-align: right; }
                .irr-total-row td { background: #fff3cd; font-weight: bold; }
            </style>
        </head>
        <body>
            <h2>Investigation Receipt Refund Report</h2>
            <p>Start Date: ${startDate} &nbsp;|&nbsp; End Date: ${endDate}</p>
            ${printArea.innerHTML}
        </body>
        </html>
    `);
    w.document.close();
    w.focus();
    w.print();
}

function closeInvestigationRefundWindow() {
    const win = document.getElementById('investigationRefundWindow');
    if (win) win.remove();
    const container = document.getElementById('billingWindowsContainer');
    const watermark = document.getElementById('billingWatermark');
    if (watermark && (!container || container.children.length === 0)) {
        watermark.style.display = 'flex';
    }
}


// =========================================================================
// 21. INVESTIGATION SUMMARY REPORT VIEW
// =========================================================================

function openInvestigationSummaryWindow() {
    const container = document.getElementById('billingWindowsContainer');
    if (!container) return;

    const existing = document.getElementById('investigationSummaryWindow');
    if (existing) {
        existing.style.display = 'flex';
        fetchInvestigationSummary();
        return;
    }

    const watermark = document.getElementById('billingWatermark');
    if (watermark) watermark.style.display = 'none';

    const today = new Date().toISOString().split('T')[0];

    const win = document.createElement('div');
    win.id = 'investigationSummaryWindow';
    win.className = 'billing-window isr-report-window';
    const wsEl = document.getElementById('billingMainWorkspace') || container;
    const wsRect = wsEl.getBoundingClientRect ? wsEl.getBoundingClientRect() : { left: 0, top: 44, width: window.innerWidth, height: window.innerHeight - 80 };
    const wsWidth = wsRect.width > 100 ? wsRect.width : window.innerWidth;
    const wsHeight = wsRect.height > 100 ? wsRect.height : (window.innerHeight - 80);
    const initW = Math.min(1160, Math.max(600, wsWidth - 40));
    const initH = Math.min(660, Math.max(380, wsHeight - 36));
    const initLeft = Math.round(wsRect.left + Math.max(12, (wsWidth - initW) / 2));
    const initTop = Math.round(wsRect.top + Math.max(10, (wsHeight - initH) / 2));

    win.style.cssText = `position:fixed; top:${initTop}px; left:${initLeft}px; width:${initW}px; height:${initH}px; transform:none; display:flex; flex-direction:column; background:#f4f7fb; border:1px solid #9db4cc; border-radius:4px; overflow:hidden; box-shadow:0 6px 20px rgba(0,0,0,0.18); resize:both; min-width:580px; min-height:340px; z-index:310;`;

    win.innerHTML = `
        <style>
            .isr-report-window .isr-header {
                background: linear-gradient(180deg, #1b5e9c 0%, #144a7d 100%);
                color: #fff;
                padding: 7px 12px;
                font-size: 13px;
                font-weight: 700;
                display: flex;
                align-items: center;
                justify-content: space-between;
                cursor: move;
                user-select: none;
            }
            .isr-report-window .isr-toolbar {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 8px;
                padding: 8px 12px;
                background: #e9f0f8;
                border-bottom: 1px solid #c6d6e8;
                font-size: 12px;
            }
            .isr-report-window .isr-toolbar label { font-weight: 700; color: #1f3b5c; }
            .isr-report-window .isr-toolbar input[type="date"],
            .isr-report-window .isr-toolbar select {
                padding: 4px 7px;
                border: 1px solid #9db4cc;
                border-radius: 3px;
                font-size: 12px;
                background: #fff;
            }
            .isr-report-window .isr-btn {
                padding: 5px 12px;
                border: 1px solid #1565c0;
                border-radius: 3px;
                background: #1976d2;
                color: #fff;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
            }
            .isr-report-window .isr-btn:hover { background: #125aa3; }
            .isr-report-window .isr-btn-secondary { background: #fff; color: #1f3b5c; border-color: #9db4cc; }
            .isr-report-window .isr-btn-secondary:hover { background: #eef3f9; }
            .isr-report-window .isr-btn-close { background: #c62828; border-color: #b71c1c; }
            .isr-report-window .isr-btn-close:hover { background: #a71d1d; }
            .isr-report-window .isr-body { flex: 1; overflow: auto; padding: 12px 14px; background: #fff; }
            .isr-report-window table.isr-table { width: 100%; border-collapse: collapse; font-size: 12px; }
            .isr-report-window table.isr-table th {
                background: #dce8f5; color: #153657; border: 1px solid #b5c8dc;
                padding: 6px 8px; text-align: left; font-weight: 700; white-space: nowrap;
            }
            .isr-report-window table.isr-table th.num,
            .isr-report-window table.isr-table td.num { text-align: right; }
            .isr-report-window table.isr-table td { border: 1px solid #d5e0ec; padding: 5px 8px; color: #222; }
            .isr-report-window table.isr-table tbody tr:nth-child(even) { background: #f9fbfd; }
            .isr-report-window table.isr-table tfoot tr.isr-total-row td {
                background: #fff3cd; font-weight: 700; color: #1a1a1a; border-top: 2px solid #b5c8dc;
            }
        </style>
        <div class="isr-header window-header">
            <span><i class="fa-solid fa-microscope" style="margin-right:6px;"></i>Investigation Summary Report</span>
            <button type="button" onclick="closeInvestigationSummaryWindow()" style="background:none;border:none;color:#fff;cursor:pointer;font-size:15px;font-weight:bold;" title="Close">&times;</button>
        </div>
        <div class="isr-toolbar">
            <label for="isrStartDate">Start Date</label>
            <input type="date" id="isrStartDate" value="${today}" />
            <label for="isrEndDate">End Date</label>
            <input type="date" id="isrEndDate" value="${today}" />
            <button type="button" class="isr-btn" onclick="fetchInvestigationSummary()">
                <i class="fa-solid fa-magnifying-glass"></i> Show
            </button>
            <button type="button" class="isr-btn isr-btn-secondary" onclick="printInvestigationSummary()">
                <i class="fa-solid fa-print"></i> Print
            </button>
            <button type="button" class="isr-btn isr-btn-close" onclick="closeInvestigationSummaryWindow()">
                <i class="fa-solid fa-xmark"></i> Close
            </button>
            <select id="isrDeptSelect" onchange="fetchInvestigationSummary()">
                <option value="ALL">All Departments</option>
                <option value="BACTERIOLOGY">BACTERIOLOGY</option>
                <option value="BIOCHEMISTRY">BIOCHEMISTRY</option>
                <option value="CLINICAL PATHOLOGY">CLINICAL PATHOLOGY</option>
                <option value="CT SCAN">CT SCAN</option>
                <option value="CYTOLOGY">CYTOLOGY</option>
                <option value="ECG">ECG</option>
                <option value="ECHO">ECHO</option>
                <option value="HAEMATOLOGY">HAEMATOLOGY</option>
                <option value="HISTOPATHOLOGY">HISTOPATHOLOGY</option>
                <option value="IMMUNOLOGY">IMMUNOLOGY</option>
                <option value="MAMMOGRAPHY">MAMMOGRAPHY</option>
                <option value="MOLECULAR LABORATORY">MOLECULAR LABORATORY</option>
                <option value="MRI">MRI</option>
                <option value="MYCOBACTERIOLOGY">MYCOBACTERIOLOGY</option>
                <option value="MYCOLOGY">MYCOLOGY</option>
                <option value="PARASITOLOGY">PARASITOLOGY</option>
                <option value="SEROLOGY">SEROLOGY</option>
                <option value="ULTRASOUND">ULTRASOUND</option>
                <option value="URINE EXAMINATION">URINE EXAMINATION</option>
                <option value="VIROLOGY">VIROLOGY</option>
                <option value="X-RAY">X-RAY</option>
                <option value="X-RAY SPECIAL">X-RAY SPECIAL</option>
            </select>
        </div>
        <div class="isr-body" id="isrPrintArea">
            <table class="isr-table">
                <thead>
                    <tr>
                        <th>Department</th>
                        <th>Investigation Name</th>
                        <th class="num">Nos.</th>
                        <th class="num">Amount</th>
                        <th class="num">Discount</th>
                        <th class="num">Total Amount</th>
                    </tr>
                </thead>
                <tbody id="isrTableBody">
                    <tr><td colspan="6" style="text-align:center; padding:16px; color:#666;">Loading...</td></tr>
                </tbody>
                <tfoot id="isrTableFoot"></tfoot>
            </table>
        </div>
    `;

    container.appendChild(win);

    const headerEl = win.querySelector('.window-header');
    if (headerEl) {
        let isDragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;
        win.addEventListener('mousedown', () => {
            if (typeof bringWindowToFront === 'function') bringWindowToFront(win);
            else win.style.zIndex = String(++windowTopZIndex || 410);
        });
        headerEl.addEventListener('mousedown', (ev) => {
            if (ev.target.closest('button')) return;
            isDragging = true;
            startX = ev.clientX;
            startY = ev.clientY;
            origLeft = win.offsetLeft;
            origTop = win.offsetTop;
            ev.preventDefault();
        });
        document.addEventListener('mousemove', (ev) => {
            if (!isDragging) return;
            const maxLeft = Math.max(0, window.innerWidth - 120);
            const maxTop = Math.max(0, window.innerHeight - 60);
            win.style.left = Math.min(maxLeft, Math.max(0, origLeft + (ev.clientX - startX))) + 'px';
            win.style.top = Math.min(maxTop, Math.max(0, origTop + (ev.clientY - startY))) + 'px';
        });
        document.addEventListener('mouseup', () => { isDragging = false; });
    }

    fetchInvestigationSummary();
}

async function fetchInvestigationSummary() {
    const startDate = document.getElementById('isrStartDate')?.value || '';
    const endDate = document.getElementById('isrEndDate')?.value || '';
    const deptSel = document.getElementById('isrDeptSelect');
    const department = deptSel?.value || 'ALL';
    const tbody = document.getElementById('isrTableBody');
    const tfoot = document.getElementById('isrTableFoot');
    if (!tbody || !tfoot) return;

    try {
        const params = new URLSearchParams();
        if (startDate) params.set('startDate', startDate);
        if (endDate) params.set('endDate', endDate);
        if (department) params.set('department', department);

        const res = await fetch(`/api/billing/reports/investigation-summary?${params.toString()}`);
        const rawText = await res.text();
        let data;
        try { data = JSON.parse(rawText); } catch (_) { throw new Error('Report API returned non-JSON response. Please restart the server.'); }
        if (!res.ok || !data.success) throw new Error(data.error || 'Failed to load Investigation Summary Report');

        const rows = Array.isArray(data.rows) ? data.rows : [];
        if (rows.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:16px; color:#666;">No investigation summary records found.</td></tr>';
        } else {
            tbody.innerHTML = rows.map((r) => `
                <tr>
                    <td>${r.department || ''}</td>
                    <td>${r.investigation_name || ''}</td>
                    <td class="num">${Number(r.nos || 0)}</td>
                    <td class="num">${Number(r.amount || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.discount || 0).toFixed(2)}</td>
                    <td class="num">${Number(r.total_amount || 0).toFixed(2)}</td>
                </tr>
            `).join('');
        }

        const totals = data.totals || { nos: 0, amount: 0, discount: 0, total_amount: 0 };
        tfoot.innerHTML = `
            <tr class="isr-total-row">
                <td colspan="2">Total</td>
                <td class="num">${Number(totals.nos || 0)}</td>
                <td class="num">${Number(totals.amount || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.discount || 0).toFixed(2)}</td>
                <td class="num">${Number(totals.total_amount || 0).toFixed(2)}</td>
            </tr>
        `;
    } catch (err) {
        console.error('Investigation Summary Report error:', err);
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:16px; color:#c62828;">${err.message}</td></tr>`;
        tfoot.innerHTML = '';
    }
}

function printInvestigationSummary() {
    const printArea = document.getElementById('isrPrintArea');
    if (!printArea) return;
    const startDate = document.getElementById('isrStartDate')?.value || '';
    const endDate = document.getElementById('isrEndDate')?.value || '';
    const w = window.open('', '_blank', 'width=960,height=650');
    if (!w) return;
    w.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Investigation Summary Report</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; color: #111; }
                h2 { margin: 0 0 4px 0; font-size: 18px; }
                p { margin: 0 0 14px 0; font-size: 12px; color: #444; }
                table { width: 100%; border-collapse: collapse; font-size: 12px; }
                th, td { border: 1px solid #999; padding: 6px 8px; text-align: left; }
                th { background: #e6eef8; }
                .num { text-align: right; }
                .isr-total-row td { background: #fff3cd; font-weight: bold; }
            </style>
        </head>
        <body>
            <h2>Investigation Summary Report</h2>
            <p>Start Date: ${startDate} &nbsp;|&nbsp; End Date: ${endDate}</p>
            ${printArea.innerHTML}
        </body>
        </html>
    `);
    w.document.close();
    w.focus();
    w.print();
}

function closeInvestigationSummaryWindow() {
    const win = document.getElementById('investigationSummaryWindow');
    if (win) win.remove();
    const container = document.getElementById('billingWindowsContainer');
    const watermark = document.getElementById('billingWatermark');
    if (watermark && (!container || container.children.length === 0)) {
        watermark.style.display = 'flex';
    }
}
