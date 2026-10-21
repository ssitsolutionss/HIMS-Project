/**
 * MGU Hospital HIMS — Billing Management System Frontend Logic
 */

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

    // Hover mouse onto Procedure Receipt opens menu smoothly
    container.addEventListener('mouseenter', () => {
        menu.classList.remove('force-hide');
    });

    // Hover mouse away closes menu
    container.addEventListener('mouseleave', () => {
        menu.classList.remove('force-hide');
        menu.classList.remove('show');
    });

    // Window click outside closes
    window.addEventListener('click', (e) => {
        if (!e.target.closest('#menuProcedureReceipt')) {
            closeProcedureDropdown();
        }
    });
}

function toggleProcedureDropdown(e) {
    if (e) e.stopPropagation();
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

// Authentication Check
async function authorizeAccess() {
    const userData = localStorage.getItem('himsUser');
    if (!userData) return;
    try {
        const user = JSON.parse(userData);
        const nameEl = document.getElementById('current_username');
        if (nameEl && user.username) nameEl.innerText = user.username.toUpperCase();
    } catch(e) {}
}

// Helper to provide authoritative authentication headers from stored user session
function getBillingAuthHeaders(extraHeaders = {}) {
    const headers = { ...extraHeaders };
    try {
        const userDataStr = localStorage.getItem('himsUser');
        if (userDataStr) {
            const user = JSON.parse(userDataStr);
            if (user.username) headers['x-hims-username'] = user.username;
            if (user.sessionId || user.session_id) headers['x-session-id'] = user.sessionId || user.session_id;
        }
    } catch(e) {}
    return headers;
}

// Global State for Procedure Billing
let procMasterLoaded = false;
let allProcedures = [];
let allDepartments = [];
let allDoctors = [];
let currentProcedureItems = [];
let currentPatientProfile = null;
let currentAdviceOrder = null;
let cachedProcedureAdvices = {};

// Helper: Get hospital current date in YYYY-MM-DD for HTML date inputs
function getHospitalTodayIsoDate() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

// Submodule Selection handler
function selectProcedureSubmodule(submodule, e) {
    if (e) {
        e.stopPropagation();
        e.preventDefault();
    }
    // Dismiss dropdown immediately upon selection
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

function selectInvestigationModule() {
    showToast('Investigation Receipt Module selected.', 'info');
}

// Open Procedure - New Receipt View
async function openProcedureNewReceipt() {
    const wm = document.getElementById('billingWatermark');
    if (wm) wm.style.display = 'none';

    const updWs = document.getElementById('procedureUpdateReceiptWorkspace');
    if (updWs) updWs.style.display = 'none';

    const refWs = document.getElementById('procedureRefundReceiptWorkspace');
    if (refWs) refWs.style.display = 'none';

    const advWs = document.getElementById('procedureAdviceWorkspace');
    if (advWs) advWs.style.display = 'none';

    const ws = document.getElementById('procedureNewReceiptWorkspace');
    if (ws) ws.style.display = 'flex';

    const sb = document.getElementById('billingStatusBarTitle');
    if (sb) sb.innerHTML = '<i class="fa-solid fa-file-pen"></i> Billing Module — Outdoor/Indoor Procedure Patient Billing (New Receipt)';

    updateBillDate();
    await loadProcedureMasters();

    const sq = document.getElementById('procSearchQuery');
    if (sq) sq.focus();
}

// Close Procedure - New Receipt View
function closeProcedureReceipt() {
    const ws = document.getElementById('procedureNewReceiptWorkspace');
    if (ws) ws.style.display = 'none';

    const updWs = document.getElementById('procedureUpdateReceiptWorkspace');
    const refWs = document.getElementById('procedureRefundReceiptWorkspace');
    const advWs = document.getElementById('procedureAdviceWorkspace');
    if ((!updWs || updWs.style.display === 'none') && (!refWs || refWs.style.display === 'none') && (!advWs || advWs.style.display === 'none')) {
        const wm = document.getElementById('billingWatermark');
        if (wm) wm.style.display = 'flex';

        const sb = document.getElementById('billingStatusBarTitle');
        if (sb) sb.innerHTML = '<i class="fa-solid fa-file-invoice"></i> Billing Module — Procedure Receipt Counter';
    }
}

// Update Bill Date to current formatted string
function updateBillDate() {
    const el = document.getElementById('procBillDate');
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

// Load Master Catalogs (Procedures, Departments, Doctors)
async function loadProcedureMasters() {
    if (procMasterLoaded) return;
    try {
        const authHeaders = getBillingAuthHeaders();
        const [procRes, deptRes, docRes] = await Promise.all([
            fetch('/api/billing/procedure-master', { credentials: 'include', headers: authHeaders }).then(r => r.json()),
            fetch('/api/billing/departments', { credentials: 'include', headers: authHeaders }).then(r => r.json()),
            fetch('/api/billing/doctors', { credentials: 'include', headers: authHeaders }).then(r => r.json())
        ]);

        if (procRes.success) {
            allProcedures = procRes.procedures || [];
            populateProcedureDropdown();
        }
        if (deptRes.success) {
            allDepartments = deptRes.departments || [];
            populateDepartmentDropdown();
        }
        if (docRes.success) {
            allDoctors = docRes.doctors || [];
            populateDoctorDropdown();
        }

        procMasterLoaded = true;
    } catch (e) {
        console.error("Failed to load procedure billing masters:", e);
        showToast('Error loading procedure catalog data.', 'error');
    }
}

function populateProcedureDropdown() {
    ['procSelectProcedure', 'procUpdSelectProcedure'].forEach(id => {
        const sel = document.getElementById(id);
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
    });
}

function populateDepartmentDropdown() {
    ['procDepartment', 'procUpdDepartment'].forEach(id => {
        const sel = document.getElementById(id);
        if (!sel) return;
        sel.innerHTML = '<option value="">-- Select Department --</option>';
        allDepartments.forEach(d => {
            const opt = document.createElement('option');
            opt.value = d.id;
            opt.innerText = d.name;
            sel.appendChild(opt);
        });
    });
}

function populateDoctorDropdown(filterDeptId = null) {
    const sel = document.getElementById('procConsultant');
    if (sel) {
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
}

function populateUpdDoctorDropdown(filterDeptId = null) {
    const sel = document.getElementById('procUpdConsultant');
    if (sel) {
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
}

function onDepartmentSelectChange() {
    const deptId = document.getElementById('procDepartment').value;
    populateDoctorDropdown(deptId);
}

function onUpdDepartmentSelectChange() {
    const deptId = document.getElementById('procUpdDepartment').value;
    populateUpdDoctorDropdown(deptId);
}

function onPatientFromChange() {
    const pf = document.getElementById('procPatientFrom').value;
    const piSource = document.getElementById('piSource');
    if (piSource) piSource.innerText = pf !== 'Select' ? pf : 'OPD';
}

// Search Patient by UHID / CR No / Phone / Name
async function searchProcedurePatient() {
    const qEl = document.getElementById('procSearchQuery');
    const q = (qEl ? qEl.value : '').trim();
    if (!q) {
        showToast('Please enter UHID or C.R. No. to search.', 'warning');
        return;
    }

    const patientFrom = document.getElementById('procPatientFrom').value;

    try {
        const url = `/api/billing/procedure-patient-profile?query=${encodeURIComponent(q)}&patient_from=${encodeURIComponent(patientFrom)}`;
        const res = await fetch(url).then(r => r.json());

        if (!res.success || !res.patient) {
            showToast(res.message || 'No patient record found.', 'warning');
            return;
        }

        const p = res.patient;
        currentPatientProfile = p;

        // Fill Cyan Patient Table Row
        const visitDateStr = formatGlobalDate(p.created_at || new Date().toISOString());
        document.getElementById('piDate').innerText = visitDateStr || '-';
        document.getElementById('piCrNo').innerText = p.uhid || p.opd_number || '-';
        document.getElementById('piName').innerText = p.patient_name || '-';
        document.getElementById('piType').innerText = p.patient_type || 'General';
        document.getElementById('piSource').innerText = p.source || (patientFrom !== 'Select' ? patientFrom : 'OPD');
        document.getElementById('piAge').innerText = p.age || '-';
        document.getElementById('piSex').innerText = p.gender || p.sex || '-';
        document.getElementById('piCo').innerText = p.guardian_name || '-';
        document.getElementById('piAddress').innerText = p.address || '-';
        document.getElementById('piDept').innerText = p.department_name || '-';
        document.getElementById('piUnit').innerText = 'Unit-1';
        document.getElementById('piConsultant').innerText = p.doctor_name || '-';

        // Fill Middle Column - Previous Visit Information
        document.getElementById('procPtName').value = p.patient_name || '';
        document.getElementById('procGuardian').value = p.guardian_name || '';
        document.getElementById('procAge').value = p.age || '';
        if (p.gender || p.sex) {
            const g = (p.gender || p.sex).toLowerCase();
            document.getElementById('procSex').value = g.startsWith('f') ? 'Female' : 'Male';
        }
        document.getElementById('procVisitDate').value = visitDateStr;
        document.getElementById('procMobileNo').value = p.phone || p.contact || '';

        // Select Department & Doctor if present
        if (p.department_id) {
            document.getElementById('procDepartment').value = p.department_id;
            populateDoctorDropdown(p.department_id);
        }
        if (p.doctor_id) {
            document.getElementById('procConsultant').value = p.doctor_id;
        }

        // Fill Left Column 3 Stacked Tables
        renderPrevReceipts(res.previous_receipts || []);
        renderOpdIndents(res.opd_indents || []);
        renderIpdIndents(res.ipd_indents || []);

        showToast(`Loaded details for ${p.patient_name} (${p.uhid || 'Walk-in'})`, 'success');
    } catch (e) {
        console.error("Error searching patient:", e);
        showToast('Error searching patient profile.', 'error');
    }
}

// Render Left Column 1: Previous Receipts
function renderPrevReceipts(list) {
    const tbody = document.getElementById('procPrevReceiptsBody');
    if (!tbody) return;
    if (list.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#94a3b8; padding:8px;">No previous receipts</td></tr>';
        return;
    }
    tbody.innerHTML = list.map(r => `
        <tr>
            <td style="width: 65px;">${formatGlobalDate(r.receipt_date)}</td>
            <td style="width: 75px; font-weight:600; color:#1d4ed8;">${sanitizeHtml(r.receipt_no)}</td>
            <td title="${sanitizeHtml(r.procedure_names || '')}">${sanitizeHtml(r.procedure_names || 'Hospital Procedure')}</td>
            <td style="width: 50px; text-align:right;">₹${parseFloat(r.net_amount || 0).toFixed(0)}</td>
            <td style="width: 45px; text-align:right; color:#15803d; font-weight:600;">₹${parseFloat(r.paid_amount || 0).toFixed(0)}</td>
        </tr>
    `).join('');
}

// Render Left Column 2: OPD Indents
function renderOpdIndents(list) {
    const tbody = document.getElementById('procOpdIndentsBody');
    if (!tbody) return;
    if (list.length === 0) {
        tbody.innerHTML = '<tr><td colspan="3" style="text-align:center; color:#94a3b8; padding:8px;">No OPD indents</td></tr>';
        return;
    }
    tbody.innerHTML = list.map(d => `
        <tr>
            <td style="width: 65px;">${formatGlobalDate(d.order_date)}</td>
            <td style="width: 55px;">${sanitizeHtml(d.order_time || '')}</td>
            <td title="${sanitizeHtml(d.test_names || '')}">${sanitizeHtml(d.test_names || 'General Procedure')}</td>
        </tr>
    `).join('');
}

// Render Left Column 3: IPD Indents
function renderIpdIndents(list) {
    const tbody = document.getElementById('procIpdIndentsBody');
    if (!tbody) return;
    if (list.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:#94a3b8; padding:8px;">No IPD indents</td></tr>';
        return;
    }
    tbody.innerHTML = list.map(d => `
        <tr>
            <td style="width: 65px;">${formatGlobalDate(d.order_date)}</td>
            <td style="width: 55px;">${sanitizeHtml(d.order_time || '')}</td>
            <td style="width: 65px; font-weight:600;">${sanitizeHtml(d.ipd_number || '')}</td>
            <td title="${sanitizeHtml(d.test_names || '')}">${sanitizeHtml(d.test_names || 'Ward Procedure')}</td>
        </tr>
    `).join('');
}

// Procedure Item Selection change
function onProcedureSelectChange() {
    const sel = document.getElementById('procSelectProcedure');
    const selectedOpt = sel.options[sel.selectedIndex];
    if (selectedOpt && selectedOpt.dataset.rate) {
        document.getElementById('procItemRate').value = parseFloat(selectedOpt.dataset.rate).toFixed(2);
        document.getElementById('procItemQty').value = 1;
        document.getElementById('procItemDisPct').value = '0.0';
        recalcItemLine();
    } else {
        document.getElementById('procItemRate').value = '0.0';
        document.getElementById('procItemQty').value = 1;
        document.getElementById('procItemDisPct').value = '0.0';
        document.getElementById('procItemPayable').value = '0.0';
    }
}

// Recalculate single item line payable
function recalcItemLine() {
    const rate = parseFloat(document.getElementById('procItemRate').value) || 0;
    const qty = parseInt(document.getElementById('procItemQty').value, 10) || 1;
    const disPct = parseFloat(document.getElementById('procItemDisPct').value) || 0;

    const gross = rate * qty;
    const disRs = gross * (disPct / 100);
    const payable = Math.max(0, gross - disRs);

    document.getElementById('procItemPayable').value = payable.toFixed(2);
}

// Add Procedure Item to Table List
function addProcedureItemToList() {
    const sel = document.getElementById('procSelectProcedure');
    const procId = sel.value;
    if (!procId) {
        showToast('Please select a procedure first.', 'warning');
        return;
    }

    const selectedOpt = sel.options[sel.selectedIndex];
    const procName = selectedOpt.dataset.name || selectedOpt.innerText;
    const procCode = selectedOpt.dataset.code || '';

    const rate = parseFloat(document.getElementById('procItemRate').value) || 0;
    const qty = parseInt(document.getElementById('procItemQty').value, 10) || 1;
    const disPct = parseFloat(document.getElementById('procItemDisPct').value) || 0;

    const gross = rate * qty;
    const disRs = gross * (disPct / 100);
    const net = Math.max(0, gross - disRs);

    // Push item
    currentProcedureItems.push({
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

    renderProcedureItemsTable();
    recalcReceiptTotals();

    // Reset item input
    sel.value = '';
    document.getElementById('procItemQty').value = 1;
    document.getElementById('procItemRate').value = '0.0';
    document.getElementById('procItemDisPct').value = '0.0';
    document.getElementById('procItemPayable').value = '0.0';
    sel.focus();
}

// Remove Procedure Item
function removeProcedureItem(index) {
    currentProcedureItems.splice(index, 1);
    renderProcedureItemsTable();
    recalcReceiptTotals();
}

// Render Items in the Table Grid
function renderProcedureItemsTable() {
    const tbody = document.getElementById('procItemsTableBody');
    if (!tbody) return;

    if (currentProcedureItems.length === 0) {
        tbody.innerHTML = '';
        return;
    }

    tbody.innerHTML = currentProcedureItems.map((it, idx) => `
        <tr>
            <td style="font-weight:500;">${sanitizeHtml(it.procedure_name)}</td>
            <td style="width:40px; text-align:center;">${it.quantity}</td>
            <td style="width:60px; text-align:right;">₹${it.rate.toFixed(2)}</td>
            <td style="width:52px; text-align:right;">${it.discount_percent > 0 ? it.discount_percent + '%' : '0.0'}</td>
            <td style="width:68px; text-align:right; font-weight:600;">₹${it.net_amount.toFixed(2)}</td>
            <td style="width:30px; text-align:center;">
                <button type="button" onclick="removeProcedureItem(${idx})" style="background:none; border:none; color:#dc2626; cursor:pointer; font-weight:bold; font-size:13px;" title="Remove">✕</button>
            </td>
        </tr>
    `).join('');
}

// Recalculate Totals (Total Charge, Discount, Payable, Balance)
function recalcReceiptTotals() {
    const grossTotal = currentProcedureItems.reduce((sum, it) => sum + (it.rate * it.quantity), 0);
    const itemDiscounts = currentProcedureItems.reduce((sum, it) => sum + it.discount_amount, 0);

    document.getElementById('procTotalCharge').value = grossTotal.toFixed(2);

    let discVal = parseFloat(document.getElementById('procDiscountRs').value) || 0;
    if (discVal === 0 && itemDiscounts > 0) {
        discVal = itemDiscounts;
        document.getElementById('procDiscountRs').value = discVal.toFixed(2);
    }

    const netPayable = Math.max(0, grossTotal - discVal);
    document.getElementById('procNetPayable').value = netPayable.toFixed(2);

    // Default pay amount to net payable
    const payInput = document.getElementById('procPayAmount');
    if (parseFloat(payInput.value) === 0 || payInput.dataset.manual !== 'true') {
        payInput.value = netPayable.toFixed(2);
    }

    recalcBalance();
}

function onTotalDiscountChange() {
    const gross = parseFloat(document.getElementById('procTotalCharge').value) || 0;
    const disc = parseFloat(document.getElementById('procDiscountRs').value) || 0;
    const net = Math.max(0, gross - disc);
    document.getElementById('procNetPayable').value = net.toFixed(2);

    const payInput = document.getElementById('procPayAmount');
    if (payInput.dataset.manual !== 'true') {
        payInput.value = net.toFixed(2);
    }
    recalcBalance();
}

function onPayAmountChange() {
    const payInput = document.getElementById('procPayAmount');
    payInput.dataset.manual = 'true';
    recalcBalance();
}

function recalcBalance() {
    const net = parseFloat(document.getElementById('procNetPayable').value) || 0;
    const pay = parseFloat(document.getElementById('procPayAmount').value) || 0;
    const bal = Math.max(0, net - pay);

    document.getElementById('procBalanceAmount').value = bal.toFixed(2);

    const statusSel = document.getElementById('procPaymentStatus');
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

function onPaymentModeChange() {
    const mode = document.getElementById('procPaymentMode').value;
    const ref = document.getElementById('procTransactionRef');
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
function clearProcedureForm() {
    document.getElementById('procPatientFrom').value = 'Select';
    document.getElementById('procSearchQuery').value = '';
    document.getElementById('procMlc').checked = false;

    // Clear Cyan strip
    ['piDate', 'piCrNo', 'piName', 'piAge', 'piSex', 'piCo', 'piAddress', 'piDept', 'piConsultant'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.innerText = '-';
    });
    document.getElementById('piType').innerText = 'General';
    document.getElementById('piSource').innerText = 'OPD';
    document.getElementById('piUnit').innerText = 'Unit-1';

    // Clear Middle form
    document.getElementById('procPtName').value = '';
    document.getElementById('procGuardian').value = '';
    document.getElementById('procAge').value = '';
    document.getElementById('procSex').value = 'Male';
    document.getElementById('procVisitDate').value = '';
    document.getElementById('procMobileNo').value = '';
    document.getElementById('procDepartment').value = '';
    document.getElementById('procUnit').value = 'Unit-1';
    document.getElementById('procConsultant').value = '';

    // Clear Left Tables
    renderPrevReceipts([]);
    renderOpdIndents([]);
    renderIpdIndents([]);

    // Clear Items and Totals
    currentProcedureItems = [];
    currentPatientProfile = null;
    currentAdviceOrder = null;
    renderProcedureItemsTable();

    document.getElementById('procDiscountBy').value = '';
    document.getElementById('procDiscountRemarks').value = '';
    document.getElementById('procPaymentMode').value = 'Cash';
    document.getElementById('procTransactionRef').style.display = 'none';
    document.getElementById('procTransactionRef').value = '';

    document.getElementById('procTotalCharge').value = '0.0';
    document.getElementById('procDiscountRs').value = '0.0';
    document.getElementById('procNetPayable').value = '0.0';

    const payInput = document.getElementById('procPayAmount');
    payInput.value = '0.0';
    payInput.dataset.manual = 'false';

    document.getElementById('procBalanceAmount').value = '0.0';
    document.getElementById('procPaymentStatus').value = 'Paid';

    updateBillDate();
    showToast('Form cleared.', 'info');
}

// Save Procedure Receipt
async function saveProcedureReceipt() {
    const ptName = document.getElementById('procPtName').value.trim();
    if (!ptName) {
        showToast('Please enter Patient Name.', 'warning');
        document.getElementById('procPtName').focus();
        return;
    }

    if (currentProcedureItems.length === 0) {
        showToast('Please add at least one procedure item.', 'warning');
        document.getElementById('procSelectProcedure').focus();
        return;
    }

    const payload = {
        patient_from: document.getElementById('procPatientFrom').value,
        uhid: currentPatientProfile ? currentPatientProfile.uhid : (document.getElementById('procSearchQuery').value.trim() || null),
        registration_no: currentPatientProfile ? currentPatientProfile.opd_number : null,
        patient_name: ptName,
        guardian_name: document.getElementById('procGuardian').value.trim(),
        age: document.getElementById('procAge').value.trim(),
        gender: document.getElementById('procSex').value,
        mobile_no: document.getElementById('procMobileNo').value.trim(),
        patient_type: document.getElementById('piType').innerText || 'General',
        address: document.getElementById('piAddress').innerText !== '-' ? document.getElementById('piAddress').innerText : null,
        department_id: document.getElementById('procDepartment').value || null,
        department_name: document.getElementById('procDepartment').options[document.getElementById('procDepartment').selectedIndex]?.text || null,
        unit_name: document.getElementById('procUnit').value || 'Unit-1',
        doctor_id: document.getElementById('procConsultant').value || null,
        doctor_name: document.getElementById('procConsultant').options[document.getElementById('procConsultant').selectedIndex]?.text || null,
        billing_category: document.getElementById('procBillingCategory').value || 'Normal',
        panel_name: document.getElementById('procPanelName').value || 'MGU Hospital',
        mlc: document.getElementById('procMlc').checked ? 1 : 0,
        discount_by: document.getElementById('procDiscountBy').value || null,
        subtotal_amount: parseFloat(document.getElementById('procTotalCharge').value) || 0,
        discount_amount: parseFloat(document.getElementById('procDiscountRs').value) || 0,
        net_amount: parseFloat(document.getElementById('procNetPayable').value) || 0,
        paid_amount: parseFloat(document.getElementById('procPayAmount').value) || 0,
        payment_mode: document.getElementById('procPaymentMode').value || 'Cash',
        transaction_ref_no: document.getElementById('procTransactionRef').value.trim() || null,
        items: currentProcedureItems
    };

    // Attach linked Procedure Advice Order if applicable
    if (currentAdviceOrder && currentAdviceOrder.order_id) {
        payload.advice_order_id = currentAdviceOrder.order_id;
        payload.advice_order_number = currentAdviceOrder.order_number;
        payload.advice_item_ids = currentAdviceOrder.item_ids;
    }

    try {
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

        currentAdviceOrder = null;
        showToast(`Receipt ${res.receipt_no} generated successfully!`, 'success');
        openProcPrintModal(res.receipt_id, res.receipt_no, payload);

        // Refresh left previous receipts table
        if (payload.uhid) {
            const profileRes = await fetch(`/api/billing/procedure-patient-profile?query=${encodeURIComponent(payload.uhid)}`).then(r => r.json());
            if (profileRes.success && profileRes.previous_receipts) {
                renderPrevReceipts(profileRes.previous_receipts);
            }
        }
    } catch (e) {
        console.error("Save Procedure Receipt Error:", e);
        showToast('Server error while saving procedure receipt.', 'error');
    }
}

// Receipt Print Preview Modal
function openProcPrintModal(receiptId, receiptNo, data) {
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

            <!-- Receipt Meta -->
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:11px; margin-bottom:12px;">
                <div>
                    <div><strong>Receipt No:</strong> <span style="font-weight:bold; color:#1d4ed8;">${sanitizeHtml(receiptNo)}</span></div>
                    <div><strong>Date & Time:</strong> ${nowStr}</div>
                    <div><strong>Patient Name:</strong> ${sanitizeHtml(data.patient_name)}</div>
                    <div><strong>Age / Gender:</strong> ${sanitizeHtml(data.age || '-')} Yrs / ${sanitizeHtml(data.gender || '-')}</div>
                    <div><strong>UHID / CR No:</strong> ${sanitizeHtml(data.uhid || 'Walk-in')}</div>
                </div>
                <div>
                    <div><strong>Department:</strong> ${sanitizeHtml(data.department_name || '-')}</div>
                    <div><strong>Consultant:</strong> ${sanitizeHtml(data.doctor_name || '-')}</div>
                    <div><strong>Panel / Category:</strong> ${sanitizeHtml(data.panel_name)} / ${sanitizeHtml(data.billing_category)}</div>
                    <div><strong>Payment Mode:</strong> ${sanitizeHtml(data.payment_mode)}</div>
                    <div><strong>MLC Case:</strong> ${data.mlc ? 'YES' : 'NO'}</div>
                </div>
            </div>

            <!-- Items Table -->
            <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:12px;">
                <thead>
                    <tr style="background:#f1f5f9; border-top:1px solid #cbd5e1; border-bottom:1px solid #cbd5e1;">
                        <th style="padding:4px 6px; text-align:left;">#</th>
                        <th style="padding:4px 6px; text-align:left;">Procedure Name</th>
                        <th style="padding:4px 6px; text-align:center;">Qty</th>
                        <th style="padding:4px 6px; text-align:right;">Rate</th>
                        <th style="padding:4px 6px; text-align:right;">Dis.</th>
                        <th style="padding:4px 6px; text-align:right;">Net Amount</th>
                    </tr>
                </thead>
                <tbody>
                    ${data.items.map((it, i) => `
                        <tr style="border-bottom:1px solid #f1f5f9;">
                            <td style="padding:4px 6px;">${i + 1}</td>
                            <td style="padding:4px 6px; font-weight:500;">${sanitizeHtml(it.procedure_name)}</td>
                            <td style="padding:4px 6px; text-align:center;">${it.quantity}</td>
                            <td style="padding:4px 6px; text-align:right;">₹${it.rate.toFixed(2)}</td>
                            <td style="padding:4px 6px; text-align:right;">₹${it.discount_amount.toFixed(2)}</td>
                            <td style="padding:4px 6px; text-align:right; font-weight:600;">₹${it.net_amount.toFixed(2)}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>

            <!-- Summary Totals -->
            <div style="display:flex; justify-content:flex-end; font-size:12px; margin-bottom:14px;">
                <div style="width:230px; border-top:1px dashed #cbd5e1; padding-top:6px;">
                    <div style="display:flex; justify-content:space-between; margin-bottom:2px;">
                        <span>Gross Amount:</span>
                        <span>₹${data.subtotal_amount.toFixed(2)}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; margin-bottom:2px; color:#c2410c;">
                        <span>Total Discount:</span>
                        <span>₹${data.discount_amount.toFixed(2)}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; margin-bottom:4px; font-weight:bold; font-size:13px; color:#1e3a8a;">
                        <span>Net Payable:</span>
                        <span>₹${data.net_amount.toFixed(2)}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; margin-bottom:2px; color:#15803d; font-weight:bold;">
                        <span>Amount Paid:</span>
                        <span>₹${data.paid_amount.toFixed(2)}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; color:#b91c1c; font-weight:bold;">
                        <span>Balance Due:</span>
                        <span>₹${Math.max(0, data.net_amount - data.paid_amount).toFixed(2)}</span>
                    </div>
                </div>
            </div>

            <!-- Footer Signatures -->
            <div style="display:flex; justify-content:space-between; align-items:flex-end; font-size:11px; margin-top:20px; border-top:1px solid #e2e8f0; padding-top:10px;">
                <div>Cashier: <strong>ADMIN</strong></div>
                <div style="border-top:1px solid #475569; width:140px; text-align:center;">Authorized Signature</div>
            </div>
        </div>
    `;

    modal.style.display = 'flex';
}

function closeProcPrintModal() {
    const modal = document.getElementById('procReceiptModal');
    if (modal) modal.style.display = 'none';
}

function printProcReceipt() {
    const printArea = document.getElementById('procReceiptPrintArea');
    if (!printArea) return;
    const printWin = window.open('', '_blank', 'width=750,height=600');
    printWin.document.write(`
        <html>
            <head>
                <title>Print Procedure Receipt</title>
                <style>
                    body { font-family: 'Segoe UI', Tahoma, sans-serif; margin: 20px; font-size: 12px; }
                    table { border-collapse: collapse; width: 100%; }
                    th, td { padding: 4px 6px; }
                </style>
            </head>
            <body>
                ${printArea.innerHTML}
                <script>
                    window.onload = function() { window.print(); window.close(); }
                </script>
            </body>
        </html>
    `);
    printWin.document.close();
}

// =========================================================================
// PROCEDURE - UPDATE RECEIPT LOGIC
// =========================================================================
let currentUpdProcedureItems = [];
let currentUpdLoadedReceipt = null;

// Open Procedure - Update Receipt View
async function openProcedureUpdateReceipt() {
    const wm = document.getElementById('billingWatermark');
    if (wm) wm.style.display = 'none';

    const newWs = document.getElementById('procedureNewReceiptWorkspace');
    if (newWs) newWs.style.display = 'none';

    const refWs = document.getElementById('procedureRefundReceiptWorkspace');
    if (refWs) refWs.style.display = 'none';

    const advWs = document.getElementById('procedureAdviceWorkspace');
    if (advWs) advWs.style.display = 'none';

    const updWs = document.getElementById('procedureUpdateReceiptWorkspace');
    if (updWs) updWs.style.display = 'flex';

    const sb = document.getElementById('billingStatusBarTitle');
    if (sb) sb.innerHTML = '<i class="fa-solid fa-pen-to-square"></i> Billing Module — Outdoor/Indoor Procedure Patient Billing (Update Receipt)';

    await loadProcedureMasters();
    populateUpdDoctorDropdown();

    // Auto-search latest receipts so user has immediate choices
    searchUpdateReceipts();

    const sq = document.getElementById('procUpdSearchReceiptNo');
    if (sq) sq.focus();
}

// Close Procedure - Update Receipt View
function closeProcedureUpdateReceipt() {
    const updWs = document.getElementById('procedureUpdateReceiptWorkspace');
    if (updWs) updWs.style.display = 'none';

    const newWs = document.getElementById('procedureNewReceiptWorkspace');
    const refWs = document.getElementById('procedureRefundReceiptWorkspace');
    const advWs = document.getElementById('procedureAdviceWorkspace');
    if ((!newWs || newWs.style.display === 'none') && (!refWs || refWs.style.display === 'none') && (!advWs || advWs.style.display === 'none')) {
        const wm = document.getElementById('billingWatermark');
        if (wm) wm.style.display = 'flex';

        const sb = document.getElementById('billingStatusBarTitle');
        if (sb) sb.innerHTML = '<i class="fa-solid fa-file-invoice"></i> Billing Module — Procedure Receipt Counter';
    }
}

// Search Procedure Receipts for Update
async function searchUpdateReceipts() {
    const rNo = (document.getElementById('procUpdSearchReceiptNo')?.value || '').trim();
    const uhid = (document.getElementById('procUpdSearchUhid')?.value || '').trim();
    const patientFrom = document.getElementById('procUpdPatientFrom')?.value || 'Select';

    let url = `/api/billing/procedure-receipts?limit=30`;
    if (rNo) url += `&receipt_no=${encodeURIComponent(rNo)}`;
    if (uhid) url += `&query=${encodeURIComponent(uhid)}`;
    if (patientFrom && patientFrom !== 'Select') url += `&patient_from=${encodeURIComponent(patientFrom)}`;

    const tbody = document.getElementById('procUpdReceiptsTableBody');
    if (!tbody) return;

    tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; padding:10px; color:#1e40af;"><i class="fa-solid fa-spinner fa-spin"></i> Searching procedure receipts...</td></tr>`;

    try {
        const res = await fetch(url).then(r => r.json());
        if (!res.success || !res.receipts || res.receipts.length === 0) {
            tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; color:#64748b; padding:12px; font-style:italic;">No matching procedure receipts found</td></tr>`;
            return;
        }

        tbody.innerHTML = res.receipts.map(rcp => {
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
            const dateStr = sanitizeHtml(rcp.receipt_date || '-');

            return `
                <tr style="cursor:pointer;" onclick="loadReceiptForUpdate(${rcpId})" title="Click to edit receipt ${rcpNo}">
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
                    <td style="text-align:center;" onclick="event.stopPropagation(); loadReceiptForUpdate(${rcpId})">
                        <button type="button" class="proc-search-btn" style="padding:2px 8px; font-size:10.5px;" title="Load Receipt">
                            <i class="fa-solid fa-hand-pointer"></i> Select
                        </button>
                    </td>
                </tr>
            `;
        }).join('');
    } catch (e) {
        console.error("Search Update Receipts Error:", e);
        tbody.innerHTML = `<tr><td colspan="13" style="text-align:center; color:#dc2626; padding:10px;">Error searching receipts. Please try again.</td></tr>`;
    }
}

// Load a specific receipt into Update Form
async function loadReceiptForUpdate(receiptId) {
    try {
        const res = await fetch(`/api/billing/procedure-receipts/${receiptId}`).then(r => r.json());
        if (!res.success || !res.receipt) {
            showToast('Failed to load receipt details.', 'error');
            return;
        }

        const rcp = res.receipt;
        currentUpdLoadedReceipt = rcp;
        document.getElementById('procUpdCurrentReceiptId').value = rcp.id;

        // Header / Search filters
        if (rcp.patient_from) document.getElementById('procUpdPatientFrom').value = rcp.patient_from;
        document.getElementById('procUpdSearchReceiptNo').value = rcp.receipt_no;
        document.getElementById('procUpdSearchUhid').value = rcp.uhid || rcp.registration_no || '';
        document.getElementById('procUpdMlc').checked = (rcp.mlc == 1);

        // Patient info form
        document.getElementById('procUpdPtName').value = rcp.patient_name || '';
        document.getElementById('procUpdGuardian').value = rcp.guardian_name || '';
        document.getElementById('procUpdAge').value = rcp.age || '';
        document.getElementById('procUpdSex').value = rcp.gender || 'Male';
        document.getElementById('procUpdVisitDate').value = rcp.receipt_date || '';

        // Department & Consultant
        if (rcp.department_id) {
            document.getElementById('procUpdDepartment').value = rcp.department_id;
            populateUpdDoctorDropdown(rcp.department_id);
        } else if (rcp.department_name) {
            const matchedDept = allDepartments.find(d => d.name === rcp.department_name);
            if (matchedDept) {
                document.getElementById('procUpdDepartment').value = matchedDept.id;
                populateUpdDoctorDropdown(matchedDept.id);
            }
        }

        if (rcp.doctor_id) {
            document.getElementById('procUpdConsultant').value = rcp.doctor_id;
        } else if (rcp.doctor_name) {
            const matchedDoc = allDoctors.find(doc => doc.name === rcp.doctor_name);
            if (matchedDoc) document.getElementById('procUpdConsultant').value = matchedDoc.id;
        }

        document.getElementById('procUpdUnit').value = rcp.unit_name || 'Unit-1';
        document.getElementById('procUpdBillDate').value = rcp.receipt_date || '';
        document.getElementById('procUpdBillTime').value = rcp.receipt_time || '';
        document.getElementById('procUpdDiscountBy').value = rcp.discount_by || '';

        // Panel
        document.getElementById('procUpdBillingCategory').value = rcp.billing_category || 'Normal';
        document.getElementById('procUpdPanelName').value = rcp.panel_name || 'MGU Hospital';

        // Payment details
        document.getElementById('procUpdPaymentMode').value = rcp.payment_mode || 'Cash';
        onUpdPaymentModeChange();
        document.getElementById('procUpdTransactionRef').value = rcp.transaction_ref_no || '';
        document.getElementById('procUpdRemarks').value = rcp.remarks || '';

        // Procedure items
        currentUpdProcedureItems = (res.items || []).map(it => ({
            procedure_id: it.procedure_id,
            procedure_code: it.procedure_code,
            procedure_name: it.procedure_name,
            rate: parseFloat(it.rate || 0),
            quantity: parseInt(it.quantity || 1, 10),
            discount_percent: parseFloat(it.discount_percent || 0),
            discount_amount: parseFloat(it.discount_amount || 0),
            net_amount: parseFloat(it.net_amount || 0)
        }));
        renderUpdProcedureItemsTable();

        // Totals
        document.getElementById('procUpdTotalCharge').value = parseFloat(rcp.subtotal_amount || 0).toFixed(2);
        document.getElementById('procUpdDiscountRs').value = parseFloat(rcp.discount_amount || 0).toFixed(2);
        document.getElementById('procUpdNetPayable').value = parseFloat(rcp.net_amount || 0).toFixed(2);
        document.getElementById('procUpdPayAmount').value = parseFloat(rcp.paid_amount || 0).toFixed(2);
        document.getElementById('procUpdBalanceAmount').value = parseFloat(rcp.balance_amount || 0).toFixed(2);
        document.getElementById('procUpdPaymentStatus').value = rcp.status || 'Paid';

        // Fetch patient's other receipts for left column history
        if (rcp.uhid) {
            fetch(`/api/billing/procedure-receipts?uhid=${encodeURIComponent(rcp.uhid)}&limit=15`)
                .then(r => r.json())
                .then(data => {
                    if (data.success) renderUpdPrevReceipts(data.receipts || [], rcp.receipt_no);
                })
                .catch(() => {});
        } else {
            renderUpdPrevReceipts([rcp], rcp.receipt_no);
        }

        showToast(`Receipt ${rcp.receipt_no} loaded for editing.`, 'info');
    } catch (e) {
        console.error("Load Receipt Error:", e);
        showToast('Error loading receipt data.', 'error');
    }
}

// Render Left Column History Table in Update view
function renderUpdPrevReceipts(receipts, activeReceiptNo = '') {
    const tbody = document.getElementById('procUpdPrevReceiptsBody');
    if (!tbody) return;

    if (!receipts || receipts.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#94a3b8; padding:8px;">No receipts found</td></tr>';
        return;
    }

    tbody.innerHTML = receipts.map(r => {
        const isActive = r.receipt_no === activeReceiptNo;
        const bg = isActive ? 'background:#e0f2fe; font-weight:600;' : '';
        const bal = parseFloat(r.balance_amount || 0);
        const balColor = bal > 0 ? 'color:#dc2626; font-weight:bold;' : 'color:#16a34a;';

        return `
            <tr style="cursor:pointer; ${bg}" onclick="loadReceiptForUpdate(${r.id})" title="Click to view/edit this receipt">
                <td>${sanitizeHtml(r.receipt_date || '-')}</td>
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
function onUpdProcedureSelectChange() {
    const sel = document.getElementById('procUpdSelectProcedure');
    const opt = sel.options[sel.selectedIndex];
    const rateInput = document.getElementById('procUpdItemRate');
    if (opt && opt.dataset.rate) {
        rateInput.value = parseFloat(opt.dataset.rate).toFixed(2);
    } else {
        rateInput.value = '0.0';
    }
    recalcUpdItemLine();
}

function recalcUpdItemLine() {
    const qty = parseInt(document.getElementById('procUpdItemQty').value, 10) || 1;
    const rate = parseFloat(document.getElementById('procUpdItemRate').value) || 0;
    const disPct = parseFloat(document.getElementById('procUpdItemDisPct').value) || 0;

    const gross = rate * qty;
    const disRs = gross * (disPct / 100);
    const payable = Math.max(0, gross - disRs);

    document.getElementById('procUpdItemPayable').value = payable.toFixed(2);
}

function addUpdProcedureItemToList() {
    const sel = document.getElementById('procUpdSelectProcedure');
    const opt = sel.options[sel.selectedIndex];
    if (!sel.value || !opt) {
        showToast('Please select a procedure to add.', 'warning');
        return;
    }

    const qty = parseInt(document.getElementById('procUpdItemQty').value, 10) || 1;
    const rate = parseFloat(document.getElementById('procUpdItemRate').value) || 0;
    const disPct = parseFloat(document.getElementById('procUpdItemDisPct').value) || 0;
    const gross = rate * qty;
    const disRs = gross * (disPct / 100);
    const net = Math.max(0, gross - disRs);

    currentUpdProcedureItems.push({
        procedure_id: sel.value,
        procedure_code: opt.dataset.code || '',
        procedure_name: opt.dataset.name || opt.innerText.split('(')[0].trim(),
        rate: rate,
        quantity: qty,
        discount_percent: disPct,
        discount_amount: disRs,
        net_amount: net
    });

    renderUpdProcedureItemsTable();
    recalcUpdReceiptTotals();

    // Reset input row
    sel.value = '';
    document.getElementById('procUpdItemQty').value = '1';
    document.getElementById('procUpdItemRate').value = '0.0';
    document.getElementById('procUpdItemDisPct').value = '0.0';
    document.getElementById('procUpdItemPayable').value = '0.0';
}

function removeUpdProcedureItem(idx) {
    currentUpdProcedureItems.splice(idx, 1);
    renderUpdProcedureItemsTable();
    recalcUpdReceiptTotals();
}

function renderUpdProcedureItemsTable() {
    const tbody = document.getElementById('procUpdItemsTableBody');
    if (!tbody) return;

    if (currentUpdProcedureItems.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:#94a3b8; padding:8px;">No procedure items added</td></tr>';
        return;
    }

    tbody.innerHTML = currentUpdProcedureItems.map((it, idx) => `
        <tr>
            <td style="font-weight:500;">${sanitizeHtml(it.procedure_name)}</td>
            <td style="width:40px; text-align:center;">${it.quantity}</td>
            <td style="width:60px; text-align:right;">₹${it.rate.toFixed(2)}</td>
            <td style="width:52px; text-align:right;">${it.discount_percent > 0 ? it.discount_percent + '%' : '0.0'}</td>
            <td style="width:68px; text-align:right; font-weight:600;">₹${it.net_amount.toFixed(2)}</td>
            <td style="width:30px; text-align:center;">
                <button type="button" onclick="removeUpdProcedureItem(${idx})" style="background:none; border:none; color:#dc2626; cursor:pointer; font-weight:bold; font-size:13px;" title="Remove">✕</button>
            </td>
        </tr>
    `).join('');
}

function recalcUpdReceiptTotals() {
    const grossTotal = currentUpdProcedureItems.reduce((sum, it) => sum + (it.rate * it.quantity), 0);
    const itemDiscounts = currentUpdProcedureItems.reduce((sum, it) => sum + it.discount_amount, 0);

    document.getElementById('procUpdTotalCharge').value = grossTotal.toFixed(2);

    let discVal = parseFloat(document.getElementById('procUpdDiscountRs').value) || 0;
    if (discVal === 0 && itemDiscounts > 0) {
        discVal = itemDiscounts;
        document.getElementById('procUpdDiscountRs').value = discVal.toFixed(2);
    }

    const netPayable = Math.max(0, grossTotal - discVal);
    document.getElementById('procUpdNetPayable').value = netPayable.toFixed(2);

    recalcUpdBalance();
}

function onUpdTotalDiscountChange() {
    const gross = parseFloat(document.getElementById('procUpdTotalCharge').value) || 0;
    const disc = parseFloat(document.getElementById('procUpdDiscountRs').value) || 0;
    const net = Math.max(0, gross - disc);
    document.getElementById('procUpdNetPayable').value = net.toFixed(2);
    recalcUpdBalance();
}

function onUpdPayAmountChange() {
    recalcUpdBalance();
}

function recalcUpdBalance() {
    const net = parseFloat(document.getElementById('procUpdNetPayable').value) || 0;
    const pay = parseFloat(document.getElementById('procUpdPayAmount').value) || 0;
    const bal = Math.max(0, net - pay);

    document.getElementById('procUpdBalanceAmount').value = bal.toFixed(2);

    const statusSel = document.getElementById('procUpdPaymentStatus');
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

function onUpdPaymentModeChange() {
    const mode = document.getElementById('procUpdPaymentMode').value;
    const ref = document.getElementById('procUpdTransactionRef');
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
async function submitUpdateProcedureReceipt() {
    const receiptId = document.getElementById('procUpdCurrentReceiptId').value;
    if (!receiptId) {
        showToast('Please search and select a receipt to update.', 'warning');
        return;
    }

    const patientName = document.getElementById('procUpdPtName').value.trim();
    if (!patientName) {
        showToast('Patient Name is required.', 'warning');
        document.getElementById('procUpdPtName').focus();
        return;
    }

    if (currentUpdProcedureItems.length === 0) {
        showToast('At least one procedure item is required.', 'warning');
        return;
    }

    // Resolve Department & Doctor
    const deptSel = document.getElementById('procUpdDepartment');
    const deptId = deptSel.value || null;
    const deptName = deptSel.selectedIndex > 0 ? deptSel.options[deptSel.selectedIndex].text : null;

    const docSel = document.getElementById('procUpdConsultant');
    const docId = docSel.value || null;
    const docName = docSel.selectedIndex > 0 ? docSel.options[docSel.selectedIndex].text : null;

    const gross = parseFloat(document.getElementById('procUpdTotalCharge').value) || 0;
    const disc = parseFloat(document.getElementById('procUpdDiscountRs').value) || 0;
    const net = parseFloat(document.getElementById('procUpdNetPayable').value) || 0;
    const paid = parseFloat(document.getElementById('procUpdPayAmount').value) || 0;

    const payload = {
        patient_name: patientName,
        guardian_name: document.getElementById('procUpdGuardian').value.trim(),
        age: parseInt(document.getElementById('procUpdAge').value, 10) || null,
        gender: document.getElementById('procUpdSex').value,
        patient_from: document.getElementById('procUpdPatientFrom').value,
        department_id: deptId,
        department_name: deptName,
        doctor_id: docId,
        doctor_name: docName,
        unit_name: document.getElementById('procUpdUnit').value,
        billing_category: document.getElementById('procUpdBillingCategory').value,
        panel_name: document.getElementById('procUpdPanelName').value,
        mlc: document.getElementById('procUpdMlc').checked ? 1 : 0,
        discount_by: document.getElementById('procUpdDiscountBy').value,
        discount_remarks: document.getElementById('procUpdRemarks').value.trim(),
        payment_mode: document.getElementById('procUpdPaymentMode').value,
        transaction_ref_no: document.getElementById('procUpdTransactionRef').value.trim(),
        subtotal_amount: gross,
        discount_amount: disc,
        discount_percent: 0,
        net_amount: net,
        paid_amount: paid,
        items: currentUpdProcedureItems
    };

    try {
        const res = await fetch(`/api/billing/procedure-receipts/${receiptId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }).then(r => r.json());

        if (!res.success) {
            showToast(res.message || 'Failed to update receipt.', 'error');
            return;
        }

        showToast(res.message || 'Receipt updated successfully!', 'success');

        // Refresh search table and reload updated details
        searchUpdateReceipts();
        loadReceiptForUpdate(receiptId);
    } catch (e) {
        console.error("Submit Update Procedure Receipt Error:", e);
        showToast('Network error while updating receipt.', 'error');
    }
}

// Clear Update Procedure Form
function clearUpdateProcedureForm() {
    document.getElementById('procUpdCurrentReceiptId').value = '';
    document.getElementById('procUpdPatientFrom').value = 'Select';
    document.getElementById('procUpdSearchReceiptNo').value = '';
    document.getElementById('procUpdSearchUhid').value = '';
    document.getElementById('procUpdMlc').checked = false;

    document.getElementById('procUpdPtName').value = '';
    document.getElementById('procUpdGuardian').value = '';
    document.getElementById('procUpdAge').value = '';
    document.getElementById('procUpdSex').value = 'Male';
    document.getElementById('procUpdVisitDate').value = '';
    document.getElementById('procUpdDepartment').value = '';
    document.getElementById('procUpdUnit').value = 'Unit-1';
    document.getElementById('procUpdConsultant').value = '';
    document.getElementById('procUpdBillDate').value = '';
    document.getElementById('procUpdBillTime').value = '';
    document.getElementById('procUpdDiscountBy').value = '';

    document.getElementById('procUpdPaymentMode').value = 'Cash';
    document.getElementById('procUpdTransactionRef').style.display = 'none';
    document.getElementById('procUpdTransactionRef').value = '';
    document.getElementById('procUpdRemarks').value = '';

    currentUpdProcedureItems = [];
    currentUpdLoadedReceipt = null;
    renderUpdProcedureItemsTable();

    document.getElementById('procUpdTotalCharge').value = '0.0';
    document.getElementById('procUpdDiscountRs').value = '0.0';
    document.getElementById('procUpdNetPayable').value = '0.0';
    document.getElementById('procUpdPayAmount').value = '0.0';
    document.getElementById('procUpdBalanceAmount').value = '0.0';
    document.getElementById('procUpdPaymentStatus').value = 'Paid';

    renderUpdPrevReceipts([]);
    searchUpdateReceipts();
}

// =========================================================================
// PROCEDURE - REFUND RECEIPT LOGIC
// =========================================================================
let currentRefundLoadedReceipt = null;
let currentRefundLookupReceipts = [];

// Open Procedure - Refund Receipt View
async function openProcedureRefundReceipt() {
    const wm = document.getElementById('billingWatermark');
    if (wm) wm.style.display = 'none';

    const newWs = document.getElementById('procedureNewReceiptWorkspace');
    if (newWs) newWs.style.display = 'none';

    const updWs = document.getElementById('procedureUpdateReceiptWorkspace');
    if (updWs) updWs.style.display = 'none';

    const advWs = document.getElementById('procedureAdviceWorkspace');
    if (advWs) advWs.style.display = 'none';

    const refWs = document.getElementById('procedureRefundReceiptWorkspace');
    if (refWs) refWs.style.display = 'flex';

    const sb = document.getElementById('billingStatusBarTitle');
    if (sb) sb.innerHTML = '<i class="fa-solid fa-hand-holding-dollar"></i> Billing Module — Outdoor/Indoor Procedure Patient Billing (Refund Receipt)';

    const sq = document.getElementById('procRefSearchReceiptNo');
    if (sq) {
        sq.focus();
        // If nothing loaded yet, try to auto-fetch latest receipt
        if (!currentRefundLoadedReceipt && !sq.value) {
            try {
                const res = await fetch('/api/billing/procedure-receipts?limit=1').then(r => r.json());
                if (res.success && res.receipts && res.receipts.length > 0) {
                    sq.value = res.receipts[0].receipt_no;
                    searchAndLoadRefundReceipt(res.receipts[0].receipt_no);
                }
            } catch (e) {}
        }
    }
}

// Close Procedure - Refund Receipt View
function closeProcedureRefundReceipt() {
    const refWs = document.getElementById('procedureRefundReceiptWorkspace');
    if (refWs) refWs.style.display = 'none';

    const newWs = document.getElementById('procedureNewReceiptWorkspace');
    const updWs = document.getElementById('procedureUpdateReceiptWorkspace');
    const advWs = document.getElementById('procedureAdviceWorkspace');
    if ((!newWs || newWs.style.display === 'none') && (!updWs || updWs.style.display === 'none') && (!advWs || advWs.style.display === 'none')) {
        const wm = document.getElementById('billingWatermark');
        if (wm) wm.style.display = 'flex';

        const sb = document.getElementById('billingStatusBarTitle');
        if (sb) sb.innerHTML = '<i class="fa-solid fa-file-invoice"></i> Billing Module — Procedure Receipt Counter';
    }
}

// Search & Load Receipt for Refund
async function searchAndLoadRefundReceipt(receiptNoToLoad) {
    const rNo = (receiptNoToLoad || document.getElementById('procRefSearchReceiptNo')?.value || '').trim();
    if (!rNo) {
        showToast('Please enter a Receipt Number to search', 'warning');
        return;
    }

    try {
        const res = await fetch(`/api/billing/procedure-receipts/${encodeURIComponent(rNo)}`).then(r => r.json());
        if (!res.success || !res.receipt) {
            // Try searching partial match
            const searchRes = await fetch(`/api/billing/procedure-receipts?receipt_no=${encodeURIComponent(rNo)}&limit=1`).then(r => r.json());
            if (searchRes.success && searchRes.receipts && searchRes.receipts.length > 0) {
                const matched = searchRes.receipts[0];
                const detailRes = await fetch(`/api/billing/procedure-receipts/${matched.id}`).then(r => r.json());
                if (detailRes.success && detailRes.receipt) {
                    populateRefundForm(detailRes.receipt, detailRes.items || []);
                    return;
                }
            }
            showToast(`Receipt "${rNo}" not found.`, 'error');
            return;
        }

        populateRefundForm(res.receipt, res.items || []);
    } catch (e) {
        console.error("Search Refund Receipt Error:", e);
        showToast('Error searching receipt: ' + e.message, 'error');
    }
}

// Populate Refund Form with Loaded Receipt Details
function populateRefundForm(receipt, items) {
    currentRefundLoadedReceipt = { receipt, items };

    // Header info
    const sq = document.getElementById('procRefSearchReceiptNo');
    if (sq) sq.value = receipt.receipt_no || '';

    const mlc = document.getElementById('procRefMlc');
    if (mlc) mlc.checked = !!receipt.mlc;

    const pf = document.getElementById('procRefPatientFrom');
    if (pf) pf.value = receipt.patient_from || 'Select';

    // Status Badge
    const badge = document.getElementById('procRefReceiptStatusBadge');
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
    document.getElementById('procRefPtName').value = receipt.patient_name || '';
    document.getElementById('procRefGuardian').value = receipt.guardian_name || '--';
    document.getElementById('procRefAge').value = receipt.age || '--';
    document.getElementById('procRefSex').value = receipt.gender || '--';
    document.getElementById('procRefVisitDate').value = receipt.receipt_date || '--';
    document.getElementById('procRefDepartment').value = receipt.department_name || '--';
    document.getElementById('procRefUnit').value = receipt.unit_name || '--';
    document.getElementById('procRefConsultant').value = receipt.doctor_name || '--';
    document.getElementById('procRefBillDate').value = receipt.receipt_date || '--';
    document.getElementById('procRefBillTime').value = receipt.receipt_time || '--';
    document.getElementById('procRefDiscountBy').value = receipt.discount_by || '--';

    // Panel
    document.getElementById('procRefPanelName').value = receipt.panel_name || 'MGU Hospital';
    document.getElementById('procRefBillingCategory').value = receipt.billing_category || 'Normal';

    // Billed Items Table
    const tbody = document.getElementById('procRefItemsTableBody');
    if (tbody) {
        if (!items || items.length === 0) {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:15px; color:#64748b; font-style:italic;">No procedure items on record</td></tr>`;
        } else {
            tbody.innerHTML = items.map(it => `
                <tr style="border-bottom: 1px solid #e2e8f0;">
                    <td style="padding:5px 8px; border:1px solid #e2e8f0; font-weight:600; color:#0f172a;">${it.procedure_name || 'Hospital Procedure'}</td>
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

    document.getElementById('procRefTotalCharge').value = `₹${net.toFixed(2)}`;
    document.getElementById('procRefPaidAmount').value = `₹${paid.toFixed(2)}`;
    document.getElementById('procRefPrevRefunded').value = `₹${refunded.toFixed(2)}`;
    document.getElementById('procRefMaxRefundable').value = `₹${maxRefundable.toFixed(2)}`;
    document.getElementById('procRefRefundAmount').value = maxRefundable.toFixed(2);
    document.getElementById('procRefRefundMode').value = receipt.payment_mode || 'Cash';
    document.getElementById('procRefRemark').value = '';

    if (maxRefundable <= 0) {
        showToast(`Notice: Receipt is already fully refunded (Paid ₹${paid.toFixed(2)}, Refunded ₹${refunded.toFixed(2)}).`, 'warning');
    }
}

// Validate Refund Amount on Input
function validateRefundAmountInput() {
    if (!currentRefundLoadedReceipt || !currentRefundLoadedReceipt.receipt) return;
    const paid = parseFloat(currentRefundLoadedReceipt.receipt.paid_amount || 0);
    const refunded = parseFloat(currentRefundLoadedReceipt.receipt.refund_amount || 0);
    const maxRefundable = Math.max(0, paid - refunded);

    const input = document.getElementById('procRefRefundAmount');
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
async function submitProcedureRefund() {
    if (!currentRefundLoadedReceipt || !currentRefundLoadedReceipt.receipt) {
        showToast('Please search and load a receipt first before requesting a refund.', 'warning');
        return;
    }

    const receipt = currentRefundLoadedReceipt.receipt;
    const paid = parseFloat(receipt.paid_amount || 0);
    const refunded = parseFloat(receipt.refund_amount || 0);
    const maxRefundable = Math.max(0, paid - refunded);

    if (maxRefundable <= 0) {
        showToast('This receipt has zero refundable balance. Already fully refunded or paid is zero.', 'error');
        return;
    }

    const refundAmt = parseFloat(document.getElementById('procRefRefundAmount')?.value || 0);
    if (isNaN(refundAmt) || refundAmt <= 0) {
        showToast('Please enter a valid refund amount greater than ₹0.00', 'warning');
        document.getElementById('procRefRefundAmount')?.focus();
        return;
    }

    if (refundAmt > maxRefundable + 0.001) {
        showToast(`Refund amount (₹${refundAmt.toFixed(2)}) cannot exceed Maximum Refundable amount (₹${maxRefundable.toFixed(2)})`, 'error');
        return;
    }

    const remark = (document.getElementById('procRefRemark')?.value || '').trim();
    if (!remark) {
        showToast('Please enter a Remark / Justification for the refund.', 'warning');
        document.getElementById('procRefRemark')?.focus();
        return;
    }

    const refundMode = document.getElementById('procRefRefundMode')?.value || 'Cash';

    try {
        const res = await fetch(`/api/billing/procedure-receipts/${receipt.id}/refund`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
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
            items: currentRefundLoadedReceipt.items || []
        });

        // Refresh receipt in the form
        await searchAndLoadRefundReceipt(receipt.receipt_no);
    } catch (e) {
        console.error("Refund submission error:", e);
        showToast('Server error processing refund: ' + e.message, 'error');
    }
}

// Clear Refund Form
function clearProcedureRefundForm() {
    currentRefundLoadedReceipt = null;

    document.getElementById('procRefSearchReceiptNo').value = '';
    document.getElementById('procRefMlc').checked = false;
    document.getElementById('procRefPatientFrom').value = 'Select';

    const badge = document.getElementById('procRefReceiptStatusBadge');
    if (badge) badge.style.display = 'none';

    document.getElementById('procRefPtName').value = '';
    document.getElementById('procRefGuardian').value = '';
    document.getElementById('procRefAge').value = '';
    document.getElementById('procRefSex').value = '';
    document.getElementById('procRefVisitDate').value = '';
    document.getElementById('procRefDepartment').value = '';
    document.getElementById('procRefUnit').value = '';
    document.getElementById('procRefConsultant').value = '';
    document.getElementById('procRefBillDate').value = '';
    document.getElementById('procRefBillTime').value = '';
    document.getElementById('procRefDiscountBy').value = '';

    document.getElementById('procRefItemsTableBody').innerHTML = `
        <tr><td colspan="5" style="text-align:center; padding:20px; color:#94a3b8; font-style:italic;">Please search and load a receipt to view billed procedure items</td></tr>
    `;

    document.getElementById('procRefTotalCharge').value = '₹0.00';
    document.getElementById('procRefPaidAmount').value = '₹0.00';
    document.getElementById('procRefPrevRefunded').value = '₹0.00';
    document.getElementById('procRefMaxRefundable').value = '₹0.00';
    document.getElementById('procRefRefundAmount').value = '0.0';
    document.getElementById('procRefRefundAmount').style.borderColor = '#ef4444';
    document.getElementById('procRefRefundAmount').style.backgroundColor = '#ffffff';
    document.getElementById('procRefRemark').value = '';

    document.getElementById('procRefSearchReceiptNo').focus();
    showToast('Refund form cleared.', 'info');
}

// Open Refund Lookup Modal to browse and select receipt
async function openRefundLookupModal() {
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
        const res = await fetch(url).then(r => r.json());
        if (!res.success || !res.receipts || res.receipts.length === 0) {
            tbody.innerHTML = `<tr><td colspan="10" style="text-align:center; padding:15px; color:#64748b;">No procedure receipts found</td></tr>`;
            return;
        }

        currentRefundLookupReceipts = res.receipts;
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
    const sq = document.getElementById('procRefSearchReceiptNo');
    if (sq) sq.value = receiptNo;
    searchAndLoadRefundReceipt(receiptNo);
}

// Refund Voucher Print Preview Modal
function showProcRefundPrintModal(data) {
    const modal = document.getElementById('procRefundPrintModal');
    const printArea = document.getElementById('procRefundPrintArea');
    if (!modal || !printArea) return;

    const r = data.receipt;
    const now = new Date(data.refund_date);
    const dateFormatted = `${String(now.getDate()).padStart(2,'0')}-${String(now.getMonth()+1).padStart(2,'0')}-${now.getFullYear()} ${now.toLocaleTimeString()}`;

    printArea.innerHTML = `
        <div style="text-align:center; border-bottom: 2px solid #b91c1c; padding-bottom: 8px; margin-bottom: 12px;">
            <h2 style="margin:0; font-size:18px; color:#1e3a8a; text-transform:uppercase; letter-spacing:0.5px;">MGU Hospital & Research Institute</h2>
            <div style="font-size:11px; color:#475569;">NH-11, Byepass Road, Jaipur, Rajasthan | Phone: 0141-2771777</div>
            <div style="display:inline-block; margin-top:6px; background:#b91c1c; color:#ffffff; font-weight:bold; font-size:12px; padding:3px 14px; border-radius:3px;">
                PROCEDURE REFUND VOUCHER
            </div>
        </div>

        <div style="display:flex; justify-content:space-between; font-size:11.5px; margin-bottom:12px; line-height:1.6;">
            <div>
                <div><strong>Voucher No:</strong> <span style="font-size:13px; font-weight:bold; color:#b91c1c;">${data.refund_no}</span></div>
                <div><strong>Original Receipt No:</strong> <strong>${r.receipt_no}</strong></div>
                <div><strong>Patient Name:</strong> ${r.patient_name}</div>
                <div><strong>Age / Sex:</strong> ${r.age || '--'} / ${r.gender || '--'}</div>
                <div><strong>UHID / Reg No:</strong> ${r.uhid || '--'}</div>
            </div>
            <div style="text-align:right;">
                <div><strong>Refund Date & Time:</strong> ${dateFormatted}</div>
                <div><strong>Doctor:</strong> ${r.doctor_name || '--'}</div>
                <div><strong>Department:</strong> ${r.department_name || '--'} (${r.unit_name || 'Unit-1'})</div>
                <div><strong>Patient From:</strong> ${r.patient_from || 'OPD'}</div>
            </div>
        </div>

        <table style="width:100%; border-collapse:collapse; margin-bottom:12px; font-size:11.5px;">
            <thead>
                <tr style="background:#f1f5f9; border-top:1px solid #cbd5e1; border-bottom:1px solid #cbd5e1;">
                    <th style="padding:6px; text-align:left;">Billed Procedure</th>
                    <th style="padding:6px; text-align:center; width:45px;">Qty</th>
                    <th style="padding:6px; text-align:right; width:75px;">Rate</th>
                    <th style="padding:6px; text-align:right; width:65px;">Dis.</th>
                    <th style="padding:6px; text-align:right; width:85px;">Net Amount</th>
                </tr>
            </thead>
            <tbody>
                ${(data.items || []).map(it => `
                    <tr style="border-bottom:1px solid #f1f5f9;">
                        <td style="padding:5px 6px;">${it.procedure_name}</td>
                        <td style="padding:5px 6px; text-align:center;">${it.quantity}</td>
                        <td style="padding:5px 6px; text-align:right;">₹${parseFloat(it.rate || 0).toFixed(2)}</td>
                        <td style="padding:5px 6px; text-align:right;">${parseFloat(it.discount_percent || 0).toFixed(1)}%</td>
                        <td style="padding:5px 6px; text-align:right;">₹${parseFloat(it.net_amount || 0).toFixed(2)}</td>
                    </tr>
                `).join('')}
            </tbody>
        </table>

        <!-- Refund Summary Box -->
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-top:10px; border:1px solid #cbd5e1; border-radius:4px; padding:10px; background:#fff8f8;">
            <div style="font-size:11.5px; flex:1; padding-right:15px;">
                <div><strong>Refund Reason / Remark:</strong></div>
                <div style="color:#b91c1c; font-style:italic; margin-top:2px;">"${data.refund_reason || 'Patient Refund'}"</div>
                <div style="margin-top:6px;"><strong>Payment Mode:</strong> ${data.refund_mode}</div>
            </div>
            <div style="width:230px; font-size:12px; line-height:1.7;">
                <div style="display:flex; justify-content:space-between;">
                    <span>Total Bill:</span>
                    <span>₹${parseFloat(r.net_amount || 0).toFixed(2)}</span>
                </div>
                <div style="display:flex; justify-content:space-between;">
                    <span>Original Paid:</span>
                    <span>₹${parseFloat(r.paid_amount || 0).toFixed(2)}</span>
                </div>
                <div style="display:flex; justify-content:space-between; font-weight:bold; font-size:13px; color:#b91c1c; border-top:1px dashed #cbd5e1; padding-top:4px; margin-top:4px;">
                    <span>Refunded Amount:</span>
                    <span>₹${parseFloat(data.refund_amount || 0).toFixed(2)}</span>
                </div>
            </div>
        </div>

        <!-- Signatures -->
        <div style="display:flex; justify-content:space-between; align-items:flex-end; font-size:11px; margin-top:28px; border-top:1px solid #e2e8f0; padding-top:12px;">
            <div>Cashier / Refunded By: <strong>ADMIN</strong></div>
            <div style="text-align:center; border-top:1px solid #475569; width:140px;">Patient / Receiver</div>
            <div style="text-align:center; border-top:1px solid #475569; width:140px;">Authorized Signature</div>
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
    const printWin = window.open('', '_blank', 'width=750,height=600');
    printWin.document.write(`
        <html>
            <head>
                <title>Print Procedure Refund Voucher</title>
                <style>
                    body { font-family: 'Segoe UI', Tahoma, sans-serif; margin: 20px; font-size: 12px; }
                    table { border-collapse: collapse; width: 100%; }
                    th, td { padding: 4px 6px; }
                </style>
            </head>
            <body>
                ${printArea.innerHTML}
                <script>
                    window.onload = function() { window.print(); window.close(); }
                </script>
            </body>
        </html>
    `);
    printWin.document.close();
}

// =========================================================================
// PROCEDURE - PROCEDURE ADVICE LOGIC (DOCTOR & NURSING INTEGRATION)
// =========================================================================

// Open Procedure Advice Workspace
async function openProcedureAdvice() {
    const wm = document.getElementById('billingWatermark');
    if (wm) wm.style.display = 'none';

    const newWs = document.getElementById('procedureNewReceiptWorkspace');
    if (newWs) newWs.style.display = 'none';

    const updWs = document.getElementById('procedureUpdateReceiptWorkspace');
    if (updWs) updWs.style.display = 'none';

    const refWs = document.getElementById('procedureRefundReceiptWorkspace');
    if (refWs) refWs.style.display = 'none';

    const advWs = document.getElementById('procedureAdviceWorkspace');
    if (advWs) advWs.style.display = 'flex';

    const sb = document.getElementById('billingStatusBarTitle');
    if (sb) sb.innerHTML = '<i class="fa-solid fa-clipboard-list"></i> Billing Module — Procedure Advice Orders (Doctor & Nursing)';

    // Set default filter dates: last 7 days through today
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const fromStr = sevenDaysAgo.toISOString().split('T')[0];
    const today = getHospitalTodayIsoDate();
    const fromEl = document.getElementById('adviceFromDate');
    const toEl = document.getElementById('adviceToDate');
    if (fromEl && !fromEl.value) fromEl.value = fromStr;
    if (toEl && !toEl.value) toEl.value = today;

    await loadProcedureMasters();
    loadProcedureAdvices();
}

// Close Procedure Advice Workspace
function closeProcedureAdvice() {
    const advWs = document.getElementById('procedureAdviceWorkspace');
    if (advWs) advWs.style.display = 'none';

    const newWs = document.getElementById('procedureNewReceiptWorkspace');
    const updWs = document.getElementById('procedureUpdateReceiptWorkspace');
    const refWs = document.getElementById('procedureRefundReceiptWorkspace');

    if ((!newWs || newWs.style.display === 'none') && (!updWs || updWs.style.display === 'none') && (!refWs || refWs.style.display === 'none')) {
        const wm = document.getElementById('billingWatermark');
        if (wm) wm.style.display = 'flex';

        const sb = document.getElementById('billingStatusBarTitle');
        if (sb) sb.innerHTML = '<i class="fa-solid fa-file-invoice"></i> Billing Module — Procedure Receipt Counter';
    }
}

// Reset Procedure Advice Filters
function resetProcedureAdviceFilters() {
    const searchInput = document.getElementById('adviceSearchQuery');
    if (searchInput) searchInput.value = '';

    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const fromStr = sevenDaysAgo.toISOString().split('T')[0];
    const today = getHospitalTodayIsoDate();
    const fromEl = document.getElementById('adviceFromDate');
    const toEl = document.getElementById('adviceToDate');
    if (fromEl) fromEl.value = fromStr;
    if (toEl) toEl.value = today;

    const ptType = document.getElementById('advicePatientType');
    if (ptType) ptType.value = 'All';

    const ordSrc = document.getElementById('adviceOrderSource');
    if (ordSrc) ordSrc.value = 'All';

    const billStat = document.getElementById('adviceBillingStatus');
    if (billStat) billStat.value = 'Pending Billing';

    loadProcedureAdvices();
}

// Load Procedure Advice Orders from API
async function loadProcedureAdvices() {
    const tbody = document.getElementById('adviceTableBody');
    if (!tbody) return;

    tbody.innerHTML = `
        <tr>
            <td colspan="16" style="text-align:center; padding:30px; color:#64748b;">
                <i class="fa-solid fa-spinner fa-spin" style="font-size:20px; color:#1e3a8a; display:block; margin-bottom:8px;"></i>
                Loading procedure advice orders from Doctor and Nursing modules...
            </td>
        </tr>
    `;

    const search = (document.getElementById('adviceSearchQuery')?.value || '').trim();
    const startDate = document.getElementById('adviceFromDate')?.value || '';
    const endDate = document.getElementById('adviceToDate')?.value || '';
    const patientType = document.getElementById('advicePatientType')?.value || 'All';
    const orderSource = document.getElementById('adviceOrderSource')?.value || 'All';
    const billingStatus = document.getElementById('adviceBillingStatus')?.value || 'Pending Billing';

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
        const totalStat = document.getElementById('statAdviceTotal');
        const docStat = document.getElementById('statAdviceDoctor');
        const nurseStat = document.getElementById('statAdviceNursing');
        const pendStat = document.getElementById('statAdvicePending');
        const billedStat = document.getElementById('statAdviceBilled');

        if (totalStat) totalStat.innerText = stats.total !== undefined ? stats.total : (data.total || 0);
        if (docStat) docStat.innerText = stats.doctor || 0;
        if (nurseStat) nurseStat.innerText = stats.nursing || 0;
        if (pendStat) pendStat.innerText = stats.pending || 0;
        if (billedStat) billedStat.innerText = stats.billed || 0;

        const advices = data.advices || [];
        cachedProcedureAdvices = {};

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

// Open Procedure Receipt and populate patient & advised procedures from order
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

    // 1. Open Procedure - New Receipt View
    await openProcedureNewReceipt();

    // 2. Clear existing entries on the form
    currentProcedureItems = [];
    currentPatientProfile = null;
    currentAdviceOrder = {
        order_id: ord.id,
        order_number: ord.order_number,
        item_ids: []
    };

    // 3. Set Patient From & Encounter details
    const encType = (ord.encounter_type || (ord.ipd_number ? 'IPD' : 'OPD')).toUpperCase();
    const patientFromEl = document.getElementById('procPatientFrom');
    if (patientFromEl) {
        if (encType.includes('IPD')) patientFromEl.value = 'IPD';
        else if (encType.includes('EMERG')) patientFromEl.value = 'Emergency';
        else patientFromEl.value = 'OPD';
    }

    const searchBox = document.getElementById('procSearchQuery');
    if (searchBox) searchBox.value = ord.uhid || ord.opd_number || ord.ipd_number || '';

    // 4. Fill Cyan Patient Table Row
    const visitDateStr = formatGlobalDate(ord.order_date || new Date().toISOString());
    const setInner = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = val || '-'; };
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

    // 5. Fill Middle Column - Previous Visit Information Form
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val !== null && val !== undefined ? val : ''; };
    setVal('procPtName', ord.patient_name || '');
    setVal('procGuardian', ord.guardian_name || '');
    setVal('procAge', ord.age || '');
    if (ord.gender) {
        const g = ord.gender.toLowerCase();
        setVal('procSex', g.startsWith('f') ? 'Female' : 'Male');
    }
    setVal('procVisitDate', visitDateStr);
    setVal('procMobileNo', ord.mobile_no || ord.phone || '');

    // Select Department
    if (ord.department_id) {
        setVal('procDepartment', ord.department_id);
        populateDoctorDropdown(ord.department_id);
    } else if (ord.department_name) {
        const deptSel = document.getElementById('procDepartment');
        if (deptSel) {
            for (let i = 0; i < deptSel.options.length; i++) {
                if (deptSel.options[i].text.toLowerCase() === ord.department_name.toLowerCase()) {
                    deptSel.selectedIndex = i;
                    populateDoctorDropdown(deptSel.value);
                    break;
                }
            }
        }
    }

    // Select Doctor / Consultant
    if (ord.doctor_id) {
        setVal('procConsultant', ord.doctor_id);
    } else if (ord.doctor_name) {
        const docSel = document.getElementById('procConsultant');
        if (docSel) {
            for (let i = 0; i < docSel.options.length; i++) {
                if (docSel.options[i].text.toLowerCase().includes(ord.doctor_name.toLowerCase())) {
                    docSel.selectedIndex = i;
                    break;
                }
            }
        }
    }

    currentPatientProfile = {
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

    // 6. Populate Advised Procedures into currentProcedureItems
    await loadProcedureMasters();

    const procs = ord.procedures || [];
    for (const item of procs) {
        // Only load unbilled items
        if (item.billing_status === 'Billed') continue;

        currentAdviceOrder.item_ids.push(item.id);

        // Find exact tariff rate and code from allProcedures master catalog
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

        currentProcedureItems.push({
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

    renderProcedureItemsTable();
    recalcReceiptTotals();

    // 7. Load Left Column Patient Previous History & Indents if UHID available
    if (ord.uhid) {
        try {
            const pf = ord.encounter_type === 'IPD' ? 'IPD' : 'OPD';
            const profileRes = await fetch(`/api/billing/procedure-patient-profile?query=${encodeURIComponent(ord.uhid)}&patient_from=${pf}`, {
                credentials: 'include',
                headers: getBillingAuthHeaders()
            }).then(r => r.json());
            if (profileRes.success) {
                renderPrevReceipts(profileRes.previous_receipts || []);
                renderOpdIndents(profileRes.opd_indents || []);
                renderIpdIndents(profileRes.ipd_indents || []);
            }
        } catch(e) {}
    }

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
    } catch(e) {
        console.error("View billed receipt error:", e);
        showToast('Error loading receipt details.', 'error');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    authorizeAccess();
    initProcedureDropdown();
});

