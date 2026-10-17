/**
 * MGU Hospital HIMS — Billing Management System Frontend Logic
 * Integrated Investigation Billing Counter & Doctor Test Orders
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
    toast.innerHTML = `<i class="fas fa-${icon}"></i> <span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

// Global State
let currentBillingPatient = null;
let currentPendingOrdersList = [];
let currentBilledHistoryList = [];
let selectedOrderItemIds = new Set();
let currentLoadedInvoiceData = null;
let isGeneratingBill = false;

// Authentication Check
async function authorizeAccess() {
    const userData = localStorage.getItem('himsUser');
    if (!userData) {
        return;
    }
    
    try {
        const user = JSON.parse(userData);
        const nameEl = document.getElementById('current_username');
        if (nameEl && user.username) nameEl.innerText = user.username.toUpperCase();
    } catch(e) {}
}

// Switch Billing Modules in top menu
function switchBillingModule(moduleName) {
    document.querySelectorAll('.menu-item').forEach(m => m.classList.remove('active'));
    const btn = document.getElementById('menuInvestigationReceipt');
    if (btn) btn.classList.add('active');

    const workspace = document.getElementById('investigationBillingWorkspace');
    if (workspace) workspace.style.display = 'flex';
}

// 1. Search Patient for Investigation Billing
async function searchPatientInvestigationOrders() {
    const input = document.getElementById('patientSearchInput');
    const query = input ? input.value.trim() : '';

    if (!query) {
        showToast('Please enter a UHID No. or patient name to search.', 'error');
        if (input) input.focus();
        return;
    }

    const searchBtn = document.getElementById('btnSearchPatient');
    if (searchBtn) {
        searchBtn.disabled = true;
        searchBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Searching...';
    }

    try {
        const res = await fetch(`/api/billing/investigation-orders?query=${encodeURIComponent(query)}`);
        const data = await res.json();

        if (!data.success) {
            showToast(data.message || 'No patient found', 'error');
            clearPatientBillingSearch(false);
            return;
        }

        currentBillingPatient = data.patient;
        currentPendingOrdersList = data.pending_items || [];
        currentBilledHistoryList = data.billed_items || [];
        selectedOrderItemIds.clear();

        // Populate patient banner
        renderPatientBanner(data.patient);

        // Render pending orders table
        renderPendingOrdersTable(currentPendingOrdersList);

        // Render billed history table
        renderBilledHistoryTable(currentBilledHistoryList);

        // Reset totals calculation
        recalculateBillTotals();

        showToast(`Loaded ${currentPendingOrdersList.length} pending investigation(s) for ${data.patient.patient_name}`, 'success');
    } catch (e) {
        console.error("Patient Search Error:", e);
        showToast(`Server error: ${e.message}`, 'error');
    } finally {
        if (searchBtn) {
            searchBtn.disabled = false;
            searchBtn.innerHTML = '<i class="fas fa-search"></i> Search Patient';
        }
    }
}

function renderPatientBanner(p) {
    const banner = document.getElementById('patientBanner');
    if (!banner || !p) return;

    document.getElementById('pbPatientName').innerText = p.patient_name || '--';
    document.getElementById('pbUHID').innerText = p.uhid || '--';
    if (document.getElementById('pbOPD')) document.getElementById('pbOPD').innerText = p.opd_number || '--';
    document.getElementById('pbAgeGender').innerText = `${p.age || '--'} / ${p.gender || '--'}`;
    document.getElementById('pbContact').innerText = p.contact || '--';
    document.getElementById('pbDept').innerText = p.department_name || 'General Medicine';
    document.getElementById('pbDoctor').innerText = p.doctor_name || 'Dr. Attending';

    banner.style.display = 'flex';
}

function clearPatientBillingSearch(clearInput = true) {
    currentBillingPatient = null;
    currentPendingOrdersList = [];
    currentBilledHistoryList = [];
    selectedOrderItemIds.clear();

    if (clearInput) {
        const input = document.getElementById('patientSearchInput');
        if (input) input.value = '';
    }

    const banner = document.getElementById('patientBanner');
    if (banner) banner.style.display = 'none';

    const settlementCard = document.getElementById('billingSettlementCard');
    if (settlementCard) settlementCard.style.display = 'none';

    const billedCard = document.getElementById('billedHistoryCard');
    if (billedCard) billedCard.style.display = 'none';

    const pendingTbody = document.getElementById('pendingOrdersTbody');
    if (pendingTbody) {
        pendingTbody.innerHTML = `
            <tr>
                <td colspan="9" style="text-align:center; color:#94a3b8; padding:28px;">
                    <i class="fas fa-search" style="font-size:24px; color:#cbd5e1; display:block; margin-bottom:8px;"></i>
                    Please search for a patient by UHID No. above to view doctor-ordered investigations.
                </td>
            </tr>
        `;
    }

    const pendingBadge = document.getElementById('pendingCountBadge');
    if (pendingBadge) pendingBadge.innerText = '0 Pending';

    const selectAllCb = document.getElementById('selectAllPendingCheckbox');
    if (selectAllCb) selectAllCb.checked = false;
}

// 2. Render Pending Orders Table with Checkboxes
function renderPendingOrdersTable(items) {
    const tbody = document.getElementById('pendingOrdersTbody');
    const badge = document.getElementById('pendingCountBadge');
    const selectAllCb = document.getElementById('selectAllPendingCheckbox');

    if (badge) badge.innerText = `${items.length} Pending`;
    if (selectAllCb) selectAllCb.checked = false;

    if (!items || items.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" style="text-align:center; color:#166534; padding:24px; background:#f0fdf4;">
                    <i class="fas fa-check-circle" style="font-size:24px; color:#16a34a; display:block; margin-bottom:6px;"></i>
                    No pending unbilled test orders found for this patient. All doctor orders are either billed or none have been placed.
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = items.map((item, idx) => {
        const catBadge = item.category === 'Radiology'
            ? '<span class="badge badge-info">Radiology</span>'
            : (item.category === 'Cardiology' ? '<span class="badge badge-warning">Cardiology</span>' : '<span class="badge badge-purple">Laboratory</span>');

        const isChecked = selectedOrderItemIds.has(item.order_item_id);

        return `
            <tr style="${isChecked ? 'background-color:#eff6ff;' : ''}">
                <td style="text-align:center;">
                    <input type="checkbox" class="pending-item-checkbox" value="${item.order_item_id}" 
                           data-rate="${item.rate}" data-name="${escapeHtml(item.test_name)}"
                           onchange="onPendingItemCheckboxChange(this, ${item.order_item_id})" ${isChecked ? 'checked' : ''}>
                </td>
                <td><strong style="color:#0284c7; font-family:monospace;">${sanitizeHtml(item.order_number)}</strong></td>
                <td>${sanitizeHtml(item.order_date || '--')} ${sanitizeHtml(item.order_time || '')}</td>
                <td>
                    <strong>${sanitizeHtml(item.test_name)}</strong>
                    <div style="font-size:11px; color:#64748b; font-family:monospace;">${sanitizeHtml(item.test_code || '')}</div>
                </td>
                <td>${catBadge}</td>
                <td>${sanitizeHtml(item.doctor_name || '--')}</td>
                <td style="font-size:12px; color:#475569;">${item.instructions ? sanitizeHtml(item.instructions) : '<span style="color:#94a3b8;">--</span>'}</td>
                <td style="text-align:right; font-weight:700; color:#166534; font-size:13px;">₹${parseFloat(item.rate).toFixed(2)}</td>
                <td style="text-align:center;">
                    <span class="badge badge-warning"><i class="fas fa-hourglass-half"></i> Pending</span>
                </td>
            </tr>
        `;
    }).join('');
}

// 3. Render Billed Investigation History Table
function renderBilledHistoryTable(items) {
    const card = document.getElementById('billedHistoryCard');
    const tbody = document.getElementById('billedHistoryTbody');
    const badge = document.getElementById('billedCountBadge');

    if (!items || items.length === 0) {
        if (card) card.style.display = 'none';
        return;
    }

    if (card) card.style.display = 'block';
    if (badge) badge.innerText = `${items.length} Billed`;

    tbody.innerHTML = items.map(item => {
        const catBadge = item.category === 'Radiology'
            ? '<span class="badge badge-info">Radiology</span>'
            : (item.category === 'Cardiology' ? '<span class="badge badge-warning">Cardiology</span>' : '<span class="badge badge-purple">Laboratory</span>');

        return `
            <tr>
                <td><strong style="color:#166534; font-family:monospace;">${sanitizeHtml(item.bill_number || '--')}</strong></td>
                <td>${sanitizeHtml(item.billed_at ? formatGlobalDate(item.billed_at) : '--')}</td>
                <td><code style="color:#64748b;">${sanitizeHtml(item.order_number || '--')}</code></td>
                <td><strong>${sanitizeHtml(item.test_name)}</strong></td>
                <td>${catBadge}</td>
                <td>${sanitizeHtml(item.doctor_name || '--')}</td>
                <td style="text-align:right; font-weight:700; color:#1e293b;">₹${parseFloat(item.rate).toFixed(2)}</td>
                <td style="text-align:center;"><span class="badge badge-success"><i class="fas fa-check"></i> Billed</span></td>
                <td style="text-align:center;">
                    ${item.bill_number ? `
                        <button type="button" class="btn btn-primary" style="padding:2px 8px; font-size:11px;" onclick="previewBillInvoice('${sanitizeHtml(item.bill_number)}')">
                            <i class="fas fa-file-invoice"></i> Receipt
                        </button>
                    ` : '--'}
                </td>
            </tr>
        `;
    }).join('');
}

// Checkbox selection toggles
function toggleSelectAllPending(masterCheckbox) {
    const checkboxes = document.querySelectorAll('.pending-item-checkbox');
    checkboxes.forEach(cb => {
        cb.checked = masterCheckbox.checked;
        const itemId = parseInt(cb.value, 10);
        if (masterCheckbox.checked) {
            selectedOrderItemIds.add(itemId);
        } else {
            selectedOrderItemIds.delete(itemId);
        }
    });

    recalculateBillTotals();
    renderPendingOrdersTable(currentPendingOrdersList);
}

function onPendingItemCheckboxChange(checkbox, itemId) {
    if (checkbox.checked) {
        selectedOrderItemIds.add(itemId);
    } else {
        selectedOrderItemIds.delete(itemId);
    }

    const selectAllCb = document.getElementById('selectAllPendingCheckbox');
    if (selectAllCb) {
        selectAllCb.checked = currentPendingOrdersList.length > 0 && selectedOrderItemIds.size === currentPendingOrdersList.length;
    }

    recalculateBillTotals();
}

// 4. Recalculate Bill Amounts
function recalculateBillTotals() {
    const settlementCard = document.getElementById('billingSettlementCard');
    const statusText = document.getElementById('settlementSelectionStatus');

    let grossAmount = 0;
    let selectedCount = 0;

    currentPendingOrdersList.forEach(item => {
        if (selectedOrderItemIds.has(item.order_item_id)) {
            grossAmount += parseFloat(item.rate || 0);
            selectedCount++;
        }
    });

    if (statusText) statusText.innerText = `${selectedCount} Test${selectedCount === 1 ? '' : 's'} Selected`;

    if (selectedCount === 0) {
        if (settlementCard) settlementCard.style.display = 'none';
        return;
    }

    if (settlementCard) settlementCard.style.display = 'block';

    const discountInput = document.getElementById('inputDiscount');
    let discount = discountInput ? Math.max(0, parseFloat(discountInput.value) || 0) : 0;
    if (discount > grossAmount) {
        discount = grossAmount;
        if (discountInput) discountInput.value = discount;
    }

    const netAmount = Math.max(0, grossAmount - discount);

    const paidInput = document.getElementById('inputPaidAmount');
    // If user hasn't explicitly entered a custom paid amount yet, default to net
    if (paidInput && (paidInput.value === '' || paidInput.dataset.touched !== 'true')) {
        paidInput.value = netAmount.toFixed(2);
    }

    let paidAmount = paidInput ? Math.max(0, parseFloat(paidInput.value) || 0) : netAmount;
    const dueAmount = Math.max(0, netAmount - paidAmount);

    document.getElementById('dispGrossAmount').innerText = `₹${grossAmount.toFixed(2)}`;
    document.getElementById('dispNetAmount').innerText = `₹${netAmount.toFixed(2)}`;
    document.getElementById('dispDueAmount').innerText = `₹${dueAmount.toFixed(2)}`;
}

// Flag touched if cashier alters the paid amount directly
document.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'inputPaidAmount') {
        e.target.dataset.touched = 'true';
        recalculateBillTotals();
    }
});

function onPaymentModeChange() {
    // Mode changed, update remarks or payment flow if needed
}

// 5. Generate and Print Investigation Bill
async function generateInvestigationBill() {
    if (isGeneratingBill) return;

    if (!currentBillingPatient) {
        showToast('Please search and select a patient first.', 'error');
        return;
    }

    if (selectedOrderItemIds.size === 0) {
        showToast('Please select at least one pending investigation to bill.', 'error');
        return;
    }

    const generateBtn = document.getElementById('btnGenerateBill');
    const discountInput = document.getElementById('inputDiscount');
    const paidInput = document.getElementById('inputPaidAmount');
    const paymentModeSelect = document.getElementById('selectPaymentMode');
    const remarksInput = document.getElementById('inputBillRemarks');

    const discountAmount = discountInput ? parseFloat(discountInput.value) || 0 : 0;
    const paidAmount = paidInput ? parseFloat(paidInput.value) || 0 : 0;
    const paymentMode = paymentModeSelect ? paymentModeSelect.value : 'Cash';
    const remarks = remarksInput ? remarksInput.value.trim() : '';

    const cashierUser = (localStorage.getItem('himsUser') && JSON.parse(localStorage.getItem('himsUser')).username) || 'CASHIER';

    try {
        isGeneratingBill = true;
        if (generateBtn) {
            generateBtn.disabled = true;
            generateBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generating Bill & Invoice...';
        }

        const payload = {
            uhid: currentBillingPatient.uhid,
            opd_number: currentBillingPatient.opd_number,
            patient_name: currentBillingPatient.patient_name,
            age: currentBillingPatient.age,
            gender: currentBillingPatient.gender,
            phone: currentBillingPatient.contact,
            selected_item_ids: Array.from(selectedOrderItemIds),
            discount_amount: discountAmount,
            paid_amount: paidAmount,
            payment_mode: paymentMode,
            remarks: remarks,
            cashier_username: cashierUser
        };

        const res = await fetch('/api/billing/investigation-bills', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const data = await res.json();

        if (data.success) {
            showToast(`Bill ${data.bill_number} generated successfully!`, 'success');
            currentLoadedInvoiceData = data;

            // Open Bill Preview Modal
            renderInvoicePreview(data.bill, data.items);
            openModal('investigationInvoiceModal');

            // Refresh patient's orders to clear billed items from pending list
            await refreshPatientOrdersSilent(currentBillingPatient.uhid);
        } else {
            showToast(`Billing Failed: ${data.message}`, 'error');
        }
    } catch (e) {
        console.error("Generate Bill Error:", e);
        showToast(`Server error: ${e.message}`, 'error');
    } finally {
        isGeneratingBill = false;
        if (generateBtn) {
            generateBtn.disabled = false;
            generateBtn.innerHTML = '<i class="fas fa-file-invoice-dollar"></i> Generate & Print Bill';
        }
    }
}

// Refresh orders silently after bill generation
async function refreshPatientOrdersSilent(uhid) {
    try {
        const res = await fetch(`/api/billing/investigation-orders?query=${encodeURIComponent(uhid)}`);
        const data = await res.json();
        if (data.success) {
            currentPendingOrdersList = data.pending_items || [];
            currentBilledHistoryList = data.billed_items || [];
            selectedOrderItemIds.clear();
            renderPendingOrdersTable(currentPendingOrdersList);
            renderBilledHistoryTable(currentBilledHistoryList);
            recalculateBillTotals();
        }
    } catch (e) {
        console.warn("Silent refresh failed:", e);
    }
}

// 6. Preview Existing or Newly Generated Bill
async function previewBillInvoice(billNumber) {
    try {
        const res = await fetch(`/api/billing/investigation-bills/${encodeURIComponent(billNumber)}`);
        const data = await res.json();
        if (data.success && data.bill) {
            currentLoadedInvoiceData = data;
            renderInvoicePreview(data.bill, data.items || []);
            openModal('investigationInvoiceModal');
        } else {
            showToast(data.message || 'Could not load bill details', 'error');
        }
    } catch (e) {
        showToast(`Error: ${e.message}`, 'error');
    }
}

function renderInvoicePreview(bill, items) {
    const container = document.getElementById('invoiceModalBody');
    if (!container) return;

    let itemsRows = items.map((it, idx) => `
        <tr>
            <td style="text-align:center; padding:6px 10px; border-bottom:1px solid #e2e8f0;">${idx + 1}</td>
            <td style="padding:6px 10px; border-bottom:1px solid #e2e8f0;"><code style="color:#0284c7;">${sanitizeHtml(it.test_code || '--')}</code></td>
            <td style="padding:6px 10px; border-bottom:1px solid #e2e8f0;"><strong>${sanitizeHtml(it.test_name)}</strong></td>
            <td style="padding:6px 10px; border-bottom:1px solid #e2e8f0;">${sanitizeHtml(it.category || 'Laboratory')}</td>
            <td style="padding:6px 10px; border-bottom:1px solid #e2e8f0; text-align:right;">₹${parseFloat(it.rate || it.amount || 0).toFixed(2)}</td>
            <td style="padding:6px 10px; border-bottom:1px solid #e2e8f0; text-align:right; font-weight:700;">₹${parseFloat(it.net_amount || it.amount || it.rate || 0).toFixed(2)}</td>
        </tr>
    `).join('');

    const statusBadge = bill.payment_status === 'Paid'
        ? '<span class="badge badge-success" style="font-size:12px;">PAID</span>'
        : (bill.payment_status === 'Partial' ? '<span class="badge badge-warning" style="font-size:12px;">PARTIAL</span>' : '<span class="badge badge-danger" style="font-size:12px;">UNPAID</span>');

    container.innerHTML = `
        <div style="background:#fff; border:1px solid #cbd5e1; border-radius:6px; padding:18px; font-family:'Segoe UI', Tahoma, sans-serif;">
            <!-- Header -->
            <div style="text-align:center; border-bottom:2px solid #0f172a; padding-bottom:10px; margin-bottom:14px;">
                <h2 style="margin:0; font-size:18px; color:#0f172a; text-transform:uppercase; letter-spacing:0.5px;">MGU Hospital & Research Centre</h2>
                <div style="font-size:11px; color:#475569;">Central Diagnostic & Laboratory Services • OPD Billing Counter</div>
                <div style="font-size:11.5px; font-weight:700; color:#0284c7; margin-top:4px;">OFFICIAL INVESTIGATION CASH RECEIPT / INVOICE</div>
            </div>

            <!-- Invoice Meta Grid -->
            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:8px 16px; font-size:12px; margin-bottom:14px; background:#f8fafc; padding:10px; border-radius:4px;">
                <div><strong>Bill Number:</strong> <code style="font-size:12px; color:#0284c7; font-weight:700;">${sanitizeHtml(bill.bill_number)}</code></div>
                <div><strong>Bill Date & Time:</strong> ${sanitizeHtml(bill.bill_date)} ${sanitizeHtml(bill.bill_time || '')}</div>
                <div><strong>UHID No.:</strong> <strong>${sanitizeHtml(bill.uhid)}</strong></div>
                <div><strong>Patient Name:</strong> <strong>${sanitizeHtml(bill.patient_name)}</strong></div>
                <div><strong>Age / Gender:</strong> ${sanitizeHtml(bill.age || '--')} / ${sanitizeHtml(bill.gender || '--')}</div>
                <div><strong>Ordering Doctor:</strong> ${sanitizeHtml(bill.doctor_name || '--')}</div>
                <div><strong>Department:</strong> ${sanitizeHtml(bill.department_name || '--')}</div>
                <div><strong>Payment Status:</strong> ${statusBadge}</div>
                <div><strong>Cashier / Counter:</strong> ${sanitizeHtml(bill.cashier_username || 'CASHIER')}</div>
            </div>

            <!-- Items Table -->
            <table style="width:100%; border-collapse:collapse; font-size:12px; margin-bottom:14px;">
                <thead>
                    <tr style="background:#f1f5f9; color:#334155;">
                        <th style="padding:6px 10px; text-align:center; border-bottom:2px solid #cbd5e1; width:35px;">#</th>
                        <th style="padding:6px 10px; text-align:left; border-bottom:2px solid #cbd5e1;">Test Code</th>
                        <th style="padding:6px 10px; text-align:left; border-bottom:2px solid #cbd5e1;">Investigation Name</th>
                        <th style="padding:6px 10px; text-align:left; border-bottom:2px solid #cbd5e1;">Category</th>
                        <th style="padding:6px 10px; text-align:right; border-bottom:2px solid #cbd5e1;">Rate (₹)</th>
                        <th style="padding:6px 10px; text-align:right; border-bottom:2px solid #cbd5e1;">Amount (₹)</th>
                    </tr>
                </thead>
                <tbody>
                    ${itemsRows}
                </tbody>
            </table>

            <!-- Financial Settlement Breakdown -->
            <div style="display:flex; justify-content:flex-end;">
                <div style="width:280px; font-size:12.5px; border-top:1px solid #cbd5e1; padding-top:6px;">
                    <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                        <span>Gross Amount:</span>
                        <strong>₹${parseFloat(bill.gross_amount).toFixed(2)}</strong>
                    </div>
                    ${parseFloat(bill.discount_amount) > 0 ? `
                        <div style="display:flex; justify-content:space-between; margin-bottom:4px; color:#dc2626;">
                            <span>Discount Allowed:</span>
                            <strong>- ₹${parseFloat(bill.discount_amount).toFixed(2)}</strong>
                        </div>
                    ` : ''}
                    <div style="display:flex; justify-content:space-between; margin-bottom:6px; font-size:14px; color:#166534; font-weight:700; border-top:1px dashed #cbd5e1; padding-top:4px;">
                        <span>Net Payable:</span>
                        <span>₹${parseFloat(bill.net_amount).toFixed(2)}</span>
                    </div>
                    <div style="display:flex; justify-content:space-between; margin-bottom:4px;">
                        <span>Amount Paid (${sanitizeHtml(bill.payment_mode || 'Cash')}):</span>
                        <strong>₹${parseFloat(bill.paid_amount || 0).toFixed(2)}</strong>
                    </div>
                    <div style="display:flex; justify-content:space-between; font-weight:700; color:${parseFloat(bill.due_amount) > 0 ? '#dc2626' : '#166534'};">
                        <span>Balance Due:</span>
                        <span>₹${parseFloat(bill.due_amount || 0).toFixed(2)}</span>
                    </div>
                </div>
            </div>

            <!-- Notes & Signatures -->
            <div style="margin-top:20px; padding-top:10px; border-top:1px solid #e2e8f0; display:flex; justify-content:space-between; font-size:11px; color:#64748b;">
                <div>
                    <div>* Computer generated diagnostic receipt. Please present this slip at sample collection / radiology.</div>
                    <div>* Investigation reports will be available at LIS/RIS and Doctor Desk upon completion.</div>
                </div>
                <div style="text-align:right;">
                    <div style="margin-top:20px; border-top:1px solid #94a3b8; display:inline-block; padding-top:2px;">Authorized Signature / Cashier</div>
                </div>
            </div>
        </div>
    `;
}

// 7. Print Investigation Invoice using Hospital Iframe Printer
function printCurrentLoadedBill() {
    if (!currentLoadedInvoiceData || !currentLoadedInvoiceData.bill) {
        showToast('No bill loaded to print', 'error');
        return;
    }

    const bill = currentLoadedInvoiceData.bill;
    const items = currentLoadedInvoiceData.items || [];

    let itemsRows = items.map((it, idx) => `
        <tr>
            <td style="text-align:center; padding:6px 8px; border-bottom:1px solid #cbd5e1;">${idx + 1}</td>
            <td style="padding:6px 8px; border-bottom:1px solid #cbd5e1;"><code>${sanitizeHtml(it.test_code || '--')}</code></td>
            <td style="padding:6px 8px; border-bottom:1px solid #cbd5e1;"><strong>${sanitizeHtml(it.test_name)}</strong></td>
            <td style="padding:6px 8px; border-bottom:1px solid #cbd5e1;">${sanitizeHtml(it.category || 'Laboratory')}</td>
            <td style="padding:6px 8px; border-bottom:1px solid #cbd5e1; text-align:right;">₹${parseFloat(it.rate || it.amount || 0).toFixed(2)}</td>
            <td style="padding:6px 8px; border-bottom:1px solid #cbd5e1; text-align:right; font-weight:bold;">₹${parseFloat(it.net_amount || it.amount || it.rate || 0).toFixed(2)}</td>
        </tr>
    `).join('');

    const html = `
        <div style="font-family:'Segoe UI', Arial, sans-serif; padding:15px; color:#0f172a; line-height:1.4;">
            <div style="text-align:center; border-bottom:2px solid #0f172a; padding-bottom:8px; margin-bottom:12px;">
                <h2 style="margin:0; font-size:19px; color:#0f172a; text-transform:uppercase;">MGU Hospital & Research Centre</h2>
                <div style="font-size:11px; color:#475569;">NABH Accredited Multi-Speciality Tertiary Care Hospital</div>
                <div style="font-size:12px; font-weight:bold; color:#0284c7; margin-top:3px;">DIAGNOSTIC & INVESTIGATION CASH RECEIPT</div>
            </div>

            <table style="width:100%; font-size:11.5px; margin-bottom:12px; background:#f8fafc; border:1px solid #cbd5e1; border-collapse:collapse;">
                <tr>
                    <td style="padding:5px 8px; border:1px solid #cbd5e1;"><strong>Bill No:</strong> ${sanitizeHtml(bill.bill_number)}</td>
                    <td style="padding:5px 8px; border:1px solid #cbd5e1;"><strong>Date & Time:</strong> ${sanitizeHtml(bill.bill_date)} ${sanitizeHtml(bill.bill_time || '')}</td>
                </tr>
                <tr>
                    <td colspan="2" style="padding:5px 8px; border:1px solid #cbd5e1;"><strong>UHID No.:</strong> ${sanitizeHtml(bill.uhid)}</td>
                </tr>
                <tr>
                    <td style="padding:5px 8px; border:1px solid #cbd5e1;"><strong>Patient Name:</strong> ${sanitizeHtml(bill.patient_name)}</td>
                    <td style="padding:5px 8px; border:1px solid #cbd5e1;"><strong>Age/Sex:</strong> ${sanitizeHtml(bill.age || '--')} / ${sanitizeHtml(bill.gender || '--')}</td>
                </tr>
                <tr>
                    <td style="padding:5px 8px; border:1px solid #cbd5e1;"><strong>Doctor:</strong> ${sanitizeHtml(bill.doctor_name || '--')}</td>
                    <td style="padding:5px 8px; border:1px solid #cbd5e1;"><strong>Dept:</strong> ${sanitizeHtml(bill.department_name || '--')}</td>
                </tr>
            </table>

            <table style="width:100%; border-collapse:collapse; font-size:11.5px; margin-bottom:12px;">
                <thead>
                    <tr style="background:#e2e8f0;">
                        <th style="padding:6px; text-align:center; border:1px solid #cbd5e1;">#</th>
                        <th style="padding:6px; text-align:left; border:1px solid #cbd5e1;">Code</th>
                        <th style="padding:6px; text-align:left; border:1px solid #cbd5e1;">Investigation Name</th>
                        <th style="padding:6px; text-align:left; border:1px solid #cbd5e1;">Category</th>
                        <th style="padding:6px; text-align:right; border:1px solid #cbd5e1;">Rate (₹)</th>
                        <th style="padding:6px; text-align:right; border:1px solid #cbd5e1;">Amount (₹)</th>
                    </tr>
                </thead>
                <tbody>
                    ${itemsRows}
                </tbody>
            </table>

            <div style="display:flex; justify-content:flex-end;">
                <table style="width:260px; font-size:11.5px; border-collapse:collapse;">
                    <tr>
                        <td style="padding:3px 6px;">Gross Amount:</td>
                        <td style="padding:3px 6px; text-align:right;">₹${parseFloat(bill.gross_amount).toFixed(2)}</td>
                    </tr>
                    ${parseFloat(bill.discount_amount) > 0 ? `
                        <tr>
                            <td style="padding:3px 6px; color:#dc2626;">Discount:</td>
                            <td style="padding:3px 6px; text-align:right; color:#dc2626;">- ₹${parseFloat(bill.discount_amount).toFixed(2)}</td>
                        </tr>
                    ` : ''}
                    <tr style="font-weight:bold; font-size:13px; border-top:1px solid #0f172a; border-bottom:1px solid #0f172a;">
                        <td style="padding:4px 6px;">Net Payable:</td>
                        <td style="padding:4px 6px; text-align:right;">₹${parseFloat(bill.net_amount).toFixed(2)}</td>
                    </tr>
                    <tr>
                        <td style="padding:3px 6px;">Paid (${sanitizeHtml(bill.payment_mode || 'Cash')}):</td>
                        <td style="padding:3px 6px; text-align:right; font-weight:bold;">₹${parseFloat(bill.paid_amount || 0).toFixed(2)}</td>
                    </tr>
                    <tr>
                        <td style="padding:3px 6px;">Balance Due:</td>
                        <td style="padding:3px 6px; text-align:right; font-weight:bold; color:${parseFloat(bill.due_amount) > 0 ? '#dc2626' : '#166534'};">₹${parseFloat(bill.due_amount || 0).toFixed(2)}</td>
                    </tr>
                </table>
            </div>

            <div style="margin-top:25px; padding-top:10px; border-top:1px solid #cbd5e1; display:flex; justify-content:space-between; font-size:10.5px; color:#64748b;">
                <div>
                    <div>1. Please produce this receipt at the Laboratory / Radiology counter for sample collection & imaging.</div>
                    <div>2. Reports will be updated in the system for consulting doctor review.</div>
                </div>
                <div style="text-align:right;">
                    <div>Cashier: <strong>${sanitizeHtml(bill.cashier_username || 'CASHIER')}</strong></div>
                    <div style="margin-top:20px; border-top:1px solid #94a3b8; display:inline-block;">Authorized Signatory</div>
                </div>
            </div>
        </div>
    `;

    printHtmlContent(`Investigation Receipt - ${bill.bill_number}`, html);
}

// Print iframe helper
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
            font-family: 'Segoe UI', Tahoma, Arial, sans-serif;
            color: #0f172a;
            background: #ffffff;
            margin: 0;
            padding: 0;
            font-size: 11.5px;
            line-height: 1.4;
        }
    </style>
</head>
<body>
    ${bodyHtml}
</body>
</html>`;

    const frameDoc = iframe.contentWindow || iframe.contentDocument;
    const doc = frameDoc.document || frameDoc;
    doc.open();
    doc.write(fullDoc);
    doc.close();

    setTimeout(() => {
        try {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
        } catch (e) {
            console.error("Print Error:", e);
        }
    }, 350);
}

// Check URL query on initial load
document.addEventListener('DOMContentLoaded', () => {
    authorizeAccess();

    const params = new URLSearchParams(window.location.search);
    const query = params.get('query') || params.get('uhid') || params.get('opd_number');
    if (query) {
        const input = document.getElementById('patientSearchInput');
        if (input) {
            input.value = query;
            searchPatientInvestigationOrders();
        }
    }
});
