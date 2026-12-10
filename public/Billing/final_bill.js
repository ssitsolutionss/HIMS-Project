/**
 * Hospital Final Bill Module, Advance Deposits, Unified Search, Tax/Tariff Config & 15 Reports
 * Integrates directly with billing.js multi-window manager and /api/billing/* backend APIs.
 */

let activeModalFinalBillCtx = null;
let activeRcModalMode = null; // 'REFUND' | 'CANCEL' | 'ADV_REFUND'
let activeRcTargetId = null;

function closeBillingWindowFromEl(el) {
    const ctx = resolveContext(el);
    if (ctx) closeBillingWindow(ctx.instanceId);
}

function fbCloseModal(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.style.display = 'none';
}

function fbFmtCurrency(v) {
    const n = Number(v || 0);
    return `₹${(Number.isFinite(n) ? n : 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fbGenIdempotencyKey(prefix = 'IDEM') {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function fbStatusBadgeClass(status) {
    const s = String(status || 'Draft').toLowerCase();
    if (s === 'paid' || s === 'settled') return 'fb-badge-status-paid';
    if (s === 'partially paid') return 'fb-badge-status-partial';
    if (s === 'generated') return 'fb-badge-status-generated';
    if (s === 'outstanding') return 'fb-badge-status-outstanding';
    if (s === 'cancelled') return 'fb-badge-status-cancelled';
    if (s === 'refunded') return 'fb-badge-status-refunded';
    return 'fb-badge-status-draft';
}

async function fbApiFetch(url, options = {}) {
    const headers = getBillingAuthHeaders(options.headers || {});
    if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
        options.body = JSON.stringify(options.body);
    }
    const resp = await fetch(url, {
        credentials: 'include',
        ...options,
        headers
    });
    const data = await resp.json().catch(() => ({ success: false, message: `HTTP ${resp.status}` }));
    if (!resp.ok && data.success !== false) {
        data.success = false;
        data.message = data.message || `Request failed (${resp.status})`;
    }
    return data;
}

// =========================================================================
// LAUNCHERS (Top Menu Hooks)
// =========================================================================

async function openFinalBillWindow(opts = {}) {
    return await createBillingWindow('final_bill', opts);
}

async function openBillingSearchWindow(initialPane = 'search') {
    return await createBillingWindow('billing_search', { initialPane });
}

// =========================================================================
// FINAL BILL WINDOW INITIALIZATION & SEARCH
// =========================================================================

async function initFinalBillWindow(ctx, options = {}) {
    ctx.fbState = {
        meta: null,
        context: null,
        currentBill: null,
        items: [],
        payments: [],
        advanceAdjustments: [],
        discounts: [],
        refunds: [],
        cancellations: [],
        auditLogs: [],
        lastCalc: null,
        searchResults: [],
        acIndex: -1,
        calcTimer: null
    };

    const metaRes = await fbApiFetch('/api/billing/final-bills/meta');
    if (metaRes.success) {
        ctx.fbState.meta = metaRes;
        fbPopulateTariffsDropdown(ctx, metaRes.tariffs || []);
        fbPopulatePaymentModesDropdown(ctx, metaRes.payment_modes || []);
        const locBadge = ctx.get('fbDataSourceBadge');
        if (locBadge && metaRes.location) {
            const isSimLoc = Number(metaRes.location.location_id) === 2;
            locBadge.style.display = 'inline-flex';
            locBadge.className = `fb-badge ${isSimLoc ? 'fb-badge-sim' : 'fb-badge-real'}`;
            locBadge.textContent = isSimLoc ? 'LOCATION 2 (DUMMY SIMULATION)' : 'LOCATION 1 (REAL HOSPITAL DATA)';
        }
    }

    const searchInput = ctx.get('fbSearchQuery');
    const acList = ctx.get('fbPatientSearchResults');
    if (searchInput) {
        let debTimer = null;
        searchInput.addEventListener('input', () => {
            clearTimeout(debTimer);
            const val = searchInput.value.trim();
            if (val.length < 2) {
                if (acList) acList.style.display = 'none';
                return;
            }
            debTimer = setTimeout(() => fbSearchPatients(ctx, true), 220);
        });
        searchInput.addEventListener('keydown', (e) => {
            const listOpen = acList && acList.style.display === 'block' && ctx.fbState.searchResults.length > 0;
            if (e.key === 'ArrowDown' && listOpen) {
                e.preventDefault();
                ctx.fbState.acIndex = (ctx.fbState.acIndex + 1) % ctx.fbState.searchResults.length;
                fbRenderSearchDropdown(ctx);
            } else if (e.key === 'ArrowUp' && listOpen) {
                e.preventDefault();
                ctx.fbState.acIndex = (ctx.fbState.acIndex - 1 + ctx.fbState.searchResults.length) % ctx.fbState.searchResults.length;
                fbRenderSearchDropdown(ctx);
            } else if (e.key === 'Enter') {
                e.preventDefault();
                if (listOpen && ctx.fbState.acIndex >= 0) {
                    const picked = ctx.fbState.searchResults[ctx.fbState.acIndex];
                    fbSelectPatientFromSearch(ctx, picked);
                } else {
                    fbSearchPatients(ctx, false);
                }
            } else if (e.key === 'Escape' && acList) {
                acList.style.display = 'none';
            }
        });
        setTimeout(() => searchInput.focus(), 60);
    }

    const loadBillInput = ctx.get('fbLoadBillNo');
    if (loadBillInput) {
        loadBillInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                fbLoadExistingBillByInput(ctx);
            }
        });
    }

    document.addEventListener('click', (ev) => {
        if (acList && searchInput && !acList.contains(ev.target) && ev.target !== searchInput) {
            acList.style.display = 'none';
        }
    });

    if (options && options.billIdOrNo) {
        await fbLoadExistingBill(ctx, options.billIdOrNo);
    } else if (options && options.uhid) {
        await fbFetchPatientContext(ctx, { uhid: options.uhid, opd_number: options.opd_number, ipd_number: options.ipd_number });
    }
}

function fbPopulateTariffsDropdown(ctx, tariffs) {
    const sel = ctx.get('fbManualTariffPick');
    if (!sel) return;
    sel.innerHTML = '<option value="">-- Configured Tariff (Optional) --</option>';
    for (const t of tariffs) {
        const opt = document.createElement('option');
        opt.value = String(t.id);
        opt.textContent = `[${t.charge_category}] ${t.service_name} (₹${Number(t.default_rate || 0).toFixed(2)})`;
        opt.dataset.tariff = JSON.stringify(t);
        sel.appendChild(opt);
    }
}

function fbPopulatePaymentModesDropdown(ctx, modes) {
    const sel = ctx.get('fbPayMode');
    if (!sel || !Array.isArray(modes) || modes.length === 0) return;
    sel.innerHTML = '';
    for (const m of modes) {
        const opt = document.createElement('option');
        opt.value = m.mode_name;
        opt.textContent = m.mode_name;
        sel.appendChild(opt);
    }
}

async function fbSearchPatients(ctxArg, isTypeahead = false) {
    const ctx = resolveContext(ctxArg);
    if (!ctx) return;
    const q = (ctx.get('fbSearchQuery')?.value || '').trim();
    if (!q) {
        if (!isTypeahead) showToast('Enter UHID, OPD No., IPD No., Patient Name, or Mobile No.', 'warning');
        return;
    }

    const res = await fbApiFetch(`/api/billing/final-bills/patient-search?q=${encodeURIComponent(q)}`);
    if (!res.success) {
        showToast(res.message || 'Patient search failed.', 'error');
        return;
    }
    const list = res.patients || [];
    ctx.fbState.searchResults = list;
    ctx.fbState.acIndex = list.length > 0 ? 0 : -1;

    // Direct auto-fetch on exact single match when Enter or Search button clicked
    if (!isTypeahead && list.length === 1) {
        await fbSelectPatientFromSearch(ctx, list[0]);
        return;
    }
    fbRenderSearchDropdown(ctx);
    if (!isTypeahead && list.length === 0) {
        showToast(`No patient found matching "${q}".`, 'warning');
    }
}

function fbRenderSearchDropdown(ctx) {
    const box = ctx.get('fbPatientSearchResults');
    if (!box) return;
    const rows = ctx.fbState.searchResults || [];
    if (rows.length === 0) {
        box.style.display = 'none';
        box.innerHTML = '';
        return;
    }
    box.innerHTML = '';
    rows.forEach((p, idx) => {
        const div = document.createElement('div');
        div.className = `fb-ac-item${idx === ctx.fbState.acIndex ? ' active' : ''}`;
        const encTag = p.latest_ipd_number ? `IPD: ${p.latest_ipd_number}` : (p.latest_opd_number ? `OPD: ${p.latest_opd_number}` : 'No Encounter');
        const simBadge = p.is_simulation
            ? `<span class="fb-badge fb-badge-sim" style="padding:0 5px; font-size:9.5px;">SIM</span>`
            : `<span class="fb-badge fb-badge-real" style="padding:0 5px; font-size:9.5px;">REAL</span>`;
        div.innerHTML = `
            <div>
                <strong>${escapeHtml(p.patient_name)}</strong>
                <span style="color:#475569; margin-left:6px;">UHID: ${escapeHtml(p.uhid)}</span>
                <span style="color:#0369a1; margin-left:6px;">(${escapeHtml(encTag)})</span>
            </div>
            <div style="display:flex; gap:6px; align-items:center;">
                <span style="color:#64748b;">${escapeHtml(p.phone || '-')}</span>
                ${simBadge}
            </div>
        `;
        div.onclick = () => fbSelectPatientFromSearch(ctx, p);
        box.appendChild(div);
    });
    box.style.display = 'block';
}

async function fbSelectPatientFromSearch(ctx, p) {
    const box = ctx.get('fbPatientSearchResults');
    if (box) box.style.display = 'none';
    if (!p) return;
    if (ctx.get('fbSearchQuery')) ctx.get('fbSearchQuery').value = `${p.uhid} — ${p.patient_name}`;
    await fbFetchPatientContext(ctx, {
        uhid: p.uhid,
        ipd_number: p.latest_ipd_number || '',
        opd_number: !p.latest_ipd_number ? (p.latest_opd_number || '') : ''
    });
}

async function fbFetchPatientContext(ctx, { uhid, opd_number = '', ipd_number = '', exclude_bill_id = '' }) {
    if (!uhid) return;
    const qs = new URLSearchParams({ uhid });
    if (ipd_number) qs.set('ipd_number', ipd_number);
    else if (opd_number) qs.set('opd_number', opd_number);
    if (exclude_bill_id) qs.set('exclude_bill_id', exclude_bill_id);

    const res = await fbApiFetch(`/api/billing/final-bills/patient-context?${qs.toString()}`);
    if (!res.success || !res.context) {
        showToast(res.message || 'Unable to load patient context.', 'error');
        return;
    }

    ctx.fbState.context = res.context;
    ctx.fbState.currentBill = null;
    ctx.fbState.payments = [];
    ctx.fbState.advanceAdjustments = [];
    ctx.fbState.discounts = [];
    ctx.fbState.refunds = [];
    ctx.fbState.cancellations = [];
    ctx.fbState.auditLogs = [];

    // Seed items from eligible unbilled items
    ctx.fbState.items = (res.context.eligible_items || []).map(it => ({ ...it, is_cancelled: 0 }));

    fbResetPaymentInputs(ctx);
    fbRenderContextHeader(ctx, res.context);
    fbRenderEncounterDropdown(ctx, res.context);
    fbRenderItemsTable(ctx);
    await fbRecalcPreviewNow(ctx);
    fbSyncActionButtons(ctx);
}

async function fbOnEncounterChange(selEl) {
    const ctx = resolveContext(selEl);
    if (!ctx || !ctx.fbState.context) return;
    const val = selEl.value;
    if (!val) return;
    const [kind, num] = val.split(':');
    await fbFetchPatientContext(ctx, {
        uhid: ctx.fbState.context.patient.uhid,
        ipd_number: kind === 'IPD' ? num : '',
        opd_number: kind === 'OPD' ? num : ''
    });
}

async function fbCollectPendingCharges(btnEl) {
    const ctx = resolveContext(btnEl);
    if (!ctx || !ctx.fbState.context) {
        showToast('Please select a patient first.', 'warning');
        return;
    }
    const curBill = ctx.fbState.currentBill;
    if (curBill && curBill.status !== 'Draft') {
        showToast('Loaded bill is already finalized. Reset first to start a fresh Final Bill for newly added charges.', 'info');
        return;
    }
    const p = ctx.fbState.context.patient;
    const activeIpd = ctx.fbState.context.active_ipd;
    const activeOpd = ctx.fbState.context.active_opd;
    const res = await fbApiFetch(
        `/api/billing/final-bills/patient-context?uhid=${encodeURIComponent(p.uhid)}` +
        `${activeIpd ? `&ipd_number=${encodeURIComponent(activeIpd.ipd_number)}` : (activeOpd ? `&opd_number=${encodeURIComponent(activeOpd.opd_number)}` : '')}` +
        `${curBill ? `&exclude_bill_id=${curBill.id}` : ''}`
    );
    if (!res.success || !res.context) return;

    ctx.fbState.context = res.context;
    const existingKeys = new Set(ctx.fbState.items.filter(x => x.source_table && x.source_record_id).map(x => `${x.source_table}:${x.source_record_id}`));
    let added = 0;
    for (const elItem of (res.context.eligible_items || [])) {
        const key = elItem.source_table && elItem.source_record_id ? `${elItem.source_table}:${elItem.source_record_id}` : null;
        if (!key || !existingKeys.has(key)) {
            ctx.fbState.items.push({ ...elItem, is_cancelled: 0 });
            if (key) existingKeys.add(key);
            added++;
        }
    }
    fbRenderContextHeader(ctx, res.context);
    fbRenderItemsTable(ctx);
    await fbRecalcPreviewNow(ctx);
    showToast(added > 0 ? `Synced ${added} pending item(s) from HIMS modules.` : 'No additional unbilled charges found.', added > 0 ? 'success' : 'info');
}

function fbRenderContextHeader(ctx, c) {
    const p = c.patient || {};
    const ipd = c.active_ipd;
    const opd = c.active_opd;
    const bill = ctx.fbState.currentBill;

    const setText = (id, v) => { const el = ctx.get(id); if (el) el.textContent = v || '-'; };

    setText('fbPtUhid', p.uhid);
    setText('fbPtOpd', bill ? (bill.opd_number || opd?.opd_number || '-') : (opd?.opd_number || '-'));
    setText('fbPtIpd', bill ? (bill.ipd_number || ipd?.ipd_number || 'N/A (OPD)') : (ipd ? `${ipd.ipd_number} (${ipd.status})` : 'N/A (OPD)'));
    setText('fbPtName', p.patient_name);
    setText('fbPtAgeSex', `${p.age || '-'} ${p.age_unit || 'Yrs'} / ${p.gender || '-'}`);
    setText('fbPtGuardian', p.guardian_name || '-');
    setText('fbPtMobile', p.phone || '-');
    setText('fbPtCategory', p.patient_category || 'General');
    setText('fbPtAddress', [p.address, p.area_village, p.city, p.state].filter(Boolean).join(', ') || '-');

    const deptName = bill?.department_name || ipd?.department_name || opd?.department_name || '-';
    const unitName = bill?.unit_name || ipd?.unit || opd?.unit || '-';
    setText('fbPtDeptUnit', `${deptName} / ${unitName}`);
    setText('fbPtDoctor', bill?.doctor_name || ipd?.doctor_name || opd?.doctor_name || '-');
    setText('fbPtRegDate', formatGlobalDate(bill?.registration_date || opd?.visit_date) || '-');
    setText('fbPtAdmDate', formatGlobalDate(bill?.admission_date || ipd?.admission_date) || '-');
    setText('fbPtDisDate', formatGlobalDate(bill?.discharge_date || ipd?.actual_discharge_date || ipd?.discharge_date) || (ipd ? 'Still Admitted' : '-'));
    setText('fbPtWardBed', bill?.ward_bed || (ipd ? `${ipd.ward || ''} ${ipd.bed_number || ''}`.trim() : '-'));

    // Data source badge
    const simBadge = ctx.get('fbDataSourceBadge');
    const isSim = bill ? Number(bill.is_simulation) === 1 : Number(c.simulation?.is_simulation) === 1;
    if (simBadge) {
        simBadge.style.display = 'inline-flex';
        simBadge.className = `fb-badge ${isSim ? 'fb-badge-sim' : 'fb-badge-real'}`;
        simBadge.textContent = isSim ? 'LOCATION 2 — DUMMY SIMULATION' : 'LOCATION 1 — REAL HOSPITAL DATA';
    }

    // Notices
    const noticesBar = ctx.get('fbNoticesBar');
    if (noticesBar) {
        const notices = c.notices || [];
        if (notices.length > 0 && !bill) {
            noticesBar.innerHTML = notices.map(n => `<div><i class="fa-solid fa-circle-info"></i> ${escapeHtml(n)}</div>`).join('');
            noticesBar.style.display = 'block';
        } else {
            noticesBar.style.display = 'none';
        }
    }

    // Existing bills quick-switch strip
    const ebStrip = ctx.get('fbExistingBillsStrip');
    if (ebStrip) {
        const bills = c.existing_final_bills || [];
        if (bills.length > 0) {
            ebStrip.innerHTML = `<strong style="color:#1e3a8a;">Patient Final Bills:</strong>` + bills.map(b =>
                `<button type="button" class="proc-btn" style="padding:1px 7px; font-size:11px; ${bill && bill.id === b.id ? 'background:#1e3a8a;color:#fff;' : ''}"
                    onclick="fbLoadExistingBillFromEl(this, '${escapeHtml(b.bill_no)}')">
                    ${escapeHtml(b.bill_no)} (${escapeHtml(b.status)} • Bal ${fbFmtCurrency(b.balance_amount)})
                </button>`
            ).join('');
            ebStrip.style.display = 'flex';
        } else {
            ebStrip.style.display = 'none';
        }
    }

    // Bed occupancy + clinical summary drawer
    const bedSegs = c.bed_occupancy_history || [];
    const totalDays = bedSegs.reduce((s, b) => s + Number(b.days || 0), 0);
    setText('fbBedDaysCount', `${totalDays} day(s)`);
    const bedDrawer = ctx.get('fbBedHistoryDrawer');
    if (bedDrawer) {
        let html = '';
        if (bedSegs.length > 0) {
            html += `<strong>IPD Bed Occupancy History (${totalDays} day(s)):</strong> ` +
                bedSegs.map(s => `${escapeHtml(s.ward)} / Bed ${escapeHtml(s.bed_number)} [${escapeHtml(formatGlobalDate(s.from_date))} → ${escapeHtml(formatGlobalDate(s.to_date))}, ${s.days}d]`).join(' | ');
        } else {
            html += '<em>No IPD bed occupancy segments for this encounter.</em>';
        }
        if ((c.ot_records || []).length > 0) {
            html += `<div style="margin-top:4px;"><strong>OT Records:</strong> ${c.ot_records.map(o => escapeHtml(o.ot_no || o.operation_name || 'OT Surgery')).join(', ')}</div>`;
        }
        if ((c.radiology_reports || []).length > 0) {
            html += `<div style="margin-top:4px;"><strong>Radiology Reports Reference:</strong> ${c.radiology_reports.map(r => `${escapeHtml(r.report_no)} (${escapeHtml(r.modality)}: ${escapeHtml(r.study_name)})`).join(', ')}</div>`;
        }
        bedDrawer.innerHTML = html;
    }

    // Settled reference drawer
    const settledList = c.settled_reference_items || [];
    setText('fbSettledRefCount', String(settledList.length));
    const settledDrawer = ctx.get('fbSettledRefDrawer');
    if (settledDrawer) {
        settledDrawer.innerHTML = settledList.length === 0
            ? '<em>No already-settled receipts for this encounter.</em>'
            : `<strong>Excluded Already-Settled Source Transactions (Read-Only Reference):</strong><ul style="margin:4px 0 0 18px;">` +
              settledList.map(s => `<li>[${escapeHtml(s.source_module)}] ${escapeHtml(s.item_name)} — Paid ${fbFmtCurrency(s.paid_amount)} (${escapeHtml(s.status)})</li>`).join('') +
              `</ul>`;
    }

    // Already billed in another Final Bill drawer
    const dupList = c.blocked_already_billed || [];
    setText('fbBlockedDupCount', String(dupList.length));
    const dupDrawer = ctx.get('fbBlockedDupDrawer');
    if (dupDrawer) {
        dupDrawer.innerHTML = dupList.length === 0
            ? '<em>No items blocked by previous Final Bills.</em>'
            : `<strong>Already Included in Active Final Bill(s) (Duplicate Prevention Active):</strong><ul style="margin:4px 0 0 18px;">` +
              dupList.map(d => `<li>[${escapeHtml(d.source_module)}] ${escapeHtml(d.item_name)} → Billed in <strong>${escapeHtml(d.billed_in_bill_no)}</strong> (${escapeHtml(d.billed_in_bill_status)})</li>`).join('') +
              `</ul>`;
    }

    // Advances panel
    fbRenderAdvancesBox(ctx, c.advances);
}

function fbRenderEncounterDropdown(ctx, c) {
    const sel = ctx.get('fbEncounterSelect');
    if (!sel) return;
    sel.innerHTML = '';
    const ipds = c.ipd_admissions || [];
    const opds = c.opd_visits || [];

    for (const adm of ipds) {
        const opt = document.createElement('option');
        opt.value = `IPD:${adm.ipd_number}`;
        opt.textContent = `IPD: ${adm.ipd_number} (${adm.status} • ${formatGlobalDate(adm.admission_date)})`;
        if (c.active_ipd && c.active_ipd.ipd_number === adm.ipd_number) opt.selected = true;
        sel.appendChild(opt);
    }
    for (const vis of opds) {
        const opt = document.createElement('option');
        opt.value = `OPD:${vis.opd_number}`;
        opt.textContent = `OPD: ${vis.opd_number} (${formatGlobalDate(vis.visit_date)} • ${vis.department_name || 'OPD'})`;
        if (!c.active_ipd && c.active_opd && c.active_opd.opd_number === vis.opd_number) opt.selected = true;
        sel.appendChild(opt);
    }
    if (ipds.length === 0 && opds.length === 0) {
        const opt = document.createElement('option');
        opt.value = '';
        opt.textContent = '-- No OPD/IPD Encounters --';
        sel.appendChild(opt);
    }
}

function fbRenderAdvancesBox(ctx, advObj) {
    const adv = advObj || { records: [], total_advance: 0, previously_adjusted: 0, refunded_advance: 0, available_advance: 0 };
    const setT = (id, v) => { const el = ctx.get(id); if (el) el.textContent = v; };
    setT('fbAdvTotal', fbFmtCurrency(adv.total_advance));
    setT('fbAdvPrevAdj', fbFmtCurrency(adv.previously_adjusted));
    setT('fbAdvRefunded', fbFmtCurrency(adv.refunded_advance));
    setT('fbAdvAvailable', fbFmtCurrency(adv.available_advance));

    const mini = ctx.get('fbAdvanceRecordsMini');
    if (mini) {
        const recs = adv.records || [];
        if (recs.length === 0) {
            mini.innerHTML = '<em>No advances deposited yet.</em>';
        } else {
            mini.innerHTML = recs.map(r =>
                `<div style="display:flex; justify-content:space-between; border-bottom:1px dashed #e2e8f0; padding:1px 0;">
                    <span>${escapeHtml(r.advance_no)} (${fbFmtCurrency(r.amount)} | Bal: ${fbFmtCurrency(r.available_balance)})</span>
                    ${Number(r.available_balance) > 0
                        ? `<a href="javascript:void(0)" style="color:#b91c1c;" onclick="fbOpenRefundAdvanceModal(this, ${r.id}, '${escapeHtml(r.advance_no)}', ${Number(r.available_balance)})">Refund</a>`
                        : `<span>${escapeHtml(r.status)}</span>`}
                 </div>`
            ).join('');
        }
    }
}

function fbToggleDrawer(btnEl, drawerId) {
    const ctx = resolveContext(btnEl);
    if (!ctx) return;
    const d = ctx.get(drawerId);
    if (d) d.style.display = (d.style.display === 'none' || !d.style.display) ? 'block' : 'none';
}

// =========================================================================
// 12-COLUMN ITEMS TABLE & BACKEND CALCULATION ENGINE SYNC
// =========================================================================

function fbRenderItemsTable(ctx) {
    const tbody = ctx.get('fbItemsTbody');
    if (!tbody) return;

    const bill = ctx.fbState.currentBill;
    const isFinalizedLocked = Boolean(bill && bill.status !== 'Draft');
    const items = ctx.fbState.items || [];

    if (items.length === 0) {
        tbody.innerHTML = `<tr><td colspan="12" style="text-align:center; padding:18px; color:#64748b;">No eligible pending bill items. Add an authorized manual/tariff item below or change encounter.</td></tr>`;
        return;
    }

    const calcItems = ctx.fbState.lastCalc?.items || [];
    tbody.innerHTML = '';

    let activeSno = 0;
    items.forEach((it, idx) => {
        const tr = document.createElement('tr');
        const isCancelled = Boolean(Number(it.is_cancelled));
        if (isCancelled) {
            tr.style.background = '#fef2f2';
            tr.style.textDecoration = 'line-through';
            tr.style.opacity = '0.72';
        }
        let computedMatch = null;
        if (!isCancelled) {
            computedMatch = it.id ? calcItems.find(c => c.id === it.id) : calcItems[activeSno];
            activeSno++;
        }

        const qty = Number(it.quantity || 1);
        const rate = Number(it.rate || 0);
        const gross = computedMatch ? computedMatch.gross_amount : (qty * rate);
        const disc = computedMatch ? computedMatch.discount_amount : Number(it.discount_amount || 0);
        const taxRate = Number(it.tax_rate || 0);
        const taxAmt = computedMatch ? computedMatch.tax_amount : Number(it.tax_amount || 0);
        const net = computedMatch ? computedMatch.net_amount : Math.max(0, gross - disc + taxAmt);

        const editable = !isFinalizedLocked && !isCancelled;

        tr.innerHTML = `
            <td style="text-align:center;">${isCancelled ? '×' : activeSno}</td>
            <td>${escapeHtml(formatGlobalDate(it.service_date) || '-')}</td>
            <td>${escapeHtml(it.department_name || it.charge_category || '-')}</td>
            <td><code style="font-size:10.5px;">${escapeHtml(it.item_code || '-')}</code></td>
            <td>
                <strong>${escapeHtml(it.item_name)}</strong>
                ${Number(it.previous_paid) > 0 ? `<div style="font-size:10px; color:#15803d;">Prev Partial Paid: ${fbFmtCurrency(it.previous_paid)}</div>` : ''}
                ${it.cancelled_reason ? `<div style="font-size:10px; color:#b91c1c;">Cancelled: ${escapeHtml(it.cancelled_reason)}</div>` : ''}
            </td>
            <td style="text-align:right;">
                ${editable
                    ? `<input type="number" min="1" step="1" value="${qty}" style="width:48px; text-align:right; font-size:11px;" onchange="fbUpdateItemField(this, ${idx}, 'quantity', this.value)">`
                    : qty}
            </td>
            <td style="text-align:right;">
                ${editable
                    ? `<input type="number" min="0" step="0.01" value="${rate.toFixed(2)}" style="width:66px; text-align:right; font-size:11px;" onchange="fbUpdateItemField(this, ${idx}, 'rate', this.value)">`
                    : fbFmtCurrency(rate)}
            </td>
            <td style="text-align:right;">${fbFmtCurrency(gross)}</td>
            <td style="text-align:right; color:#b91c1c;">
                ${editable
                    ? `<input type="number" min="0" step="0.01" value="${Number(it.discount_amount || 0).toFixed(2)}" title="Item Discount ₹" style="width:58px; text-align:right; font-size:11px;" onchange="fbUpdateItemField(this, ${idx}, 'discount_amount', this.value)">`
                    : fbFmtCurrency(disc)}
            </td>
            <td style="text-align:right;" title="GST ${taxRate}%">${fbFmtCurrency(taxAmt)}${taxRate > 0 ? `<br><small style="color:#64748b;">(${taxRate}%)</small>` : ''}</td>
            <td style="text-align:right; font-weight:700;">${fbFmtCurrency(net)}</td>
            <td>
                <div style="display:flex; flex-direction:column; gap:2px; font-size:10px;">
                    <span><strong>${escapeHtml(it.source_module || it.charge_category)}</strong></span>
                    <span style="color:#475569;">${escapeHtml(it.billing_status || (isCancelled ? 'Cancelled' : 'Pending'))}</span>
                    ${editable
                        ? `<a href="javascript:void(0)" style="color:#dc2626;" onclick="fbRemoveDraftItem(this, ${idx})">Remove</a>`
                        : (isFinalizedLocked && !isCancelled && bill.status !== 'Cancelled' && it.id
                            ? `<a href="javascript:void(0)" style="color:#dc2626;" onclick="fbCancelSavedItem(this, ${it.id}, '${escapeHtml(it.item_name)}')">Cancel Item</a>`
                            : '')}
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function fbUpdateItemField(inputEl, idx, field, value) {
    const ctx = resolveContext(inputEl);
    if (!ctx || !ctx.fbState.items[idx]) return;
    const v = Number(value);
    if (field === 'quantity') ctx.fbState.items[idx].quantity = Math.max(1, Number.isFinite(v) ? v : 1);
    if (field === 'rate') ctx.fbState.items[idx].rate = Math.max(0, Number.isFinite(v) ? v : 0);
    if (field === 'discount_amount') {
        ctx.fbState.items[idx].discount_type = 'AMOUNT';
        ctx.fbState.items[idx].discount_amount = Math.max(0, Number.isFinite(v) ? v : 0);
    }
    fbRecalcPreviewNow(ctx);
}

function fbRemoveDraftItem(el, idx) {
    const ctx = resolveContext(el);
    if (!ctx) return;
    ctx.fbState.items.splice(idx, 1);
    fbRecalcPreviewNow(ctx);
}

function fbApplyManualTariffPick(selEl) {
    const ctx = resolveContext(selEl);
    if (!ctx || !selEl.value) return;
    const opt = selEl.options[selEl.selectedIndex];
    if (!opt || !opt.dataset.tariff) return;
    const t = JSON.parse(opt.dataset.tariff);
    if (ctx.get('fbManualCategory')) ctx.get('fbManualCategory').value = t.charge_category;
    if (ctx.get('fbManualServiceName')) ctx.get('fbManualServiceName').value = t.service_name;
    if (ctx.get('fbManualRate')) ctx.get('fbManualRate').value = Number(t.default_rate || 0).toFixed(2);
}

async function fbAddManualItem(btnEl) {
    const ctx = resolveContext(btnEl);
    if (!ctx || !ctx.fbState.context) {
        showToast('Load a patient first before adding bill items.', 'warning');
        return;
    }
    if (ctx.fbState.currentBill && ctx.fbState.currentBill.status !== 'Draft') {
        showToast('Cannot add new items to an already finalized bill.', 'error');
        return;
    }
    const category = ctx.get('fbManualCategory')?.value || 'Other';
    const name = (ctx.get('fbManualServiceName')?.value || '').trim();
    const qty = Math.max(1, parseInt(ctx.get('fbManualQty')?.value || 1, 10) || 1);
    const rate = parseFloat(ctx.get('fbManualRate')?.value || 0);

    if (!name || !Number.isFinite(rate) || rate < 0) {
        showToast('Enter a valid service name and non-negative rate.', 'warning');
        return;
    }

    const tariffPick = ctx.get('fbManualTariffPick');
    const selectedOpt = tariffPick && tariffPick.value ? tariffPick.options[tariffPick.selectedIndex] : null;
    const tariffObj = selectedOpt?.dataset?.tariff ? JSON.parse(selectedOpt.dataset.tariff) : null;

    ctx.fbState.items.push({
        charge_category: category,
        department_name: ctx.fbState.context.active_ipd?.department_name || ctx.fbState.context.active_opd?.department_name || category,
        item_code: tariffObj ? tariffObj.service_code : `MAN-${Date.now().toString().slice(-4)}`,
        item_name: name,
        service_date: getHospitalTodayIsoDate(),
        quantity: qty,
        rate,
        tax_rate: tariffObj ? Number(tariffObj.tax_rate || 0) : null,
        discount_type: 'AMOUNT',
        discount_amount: 0,
        previous_paid: 0,
        source_module: 'Manual',
        source_table: null,
        source_record_id: null,
        billing_status: 'Manual Entry',
        is_manual: 1,
        is_cancelled: 0
    });

    if (ctx.get('fbManualServiceName')) ctx.get('fbManualServiceName').value = '';
    if (ctx.get('fbManualRate')) ctx.get('fbManualRate').value = '';
    if (ctx.get('fbManualQty')) ctx.get('fbManualQty').value = '1';
    if (tariffPick) tariffPick.value = '';

    await fbRecalcPreviewNow(ctx);
}

function fbRecalcPreview(el) {
    const ctx = resolveContext(el);
    if (!ctx) return;
    clearTimeout(ctx.fbState.calcTimer);
    ctx.fbState.calcTimer = setTimeout(() => fbRecalcPreviewNow(ctx), 110);
}

async function fbRecalcPreviewNow(ctx) {
    if (!ctx) return;
    const bill = ctx.fbState.currentBill;
    const availAdv = Number(ctx.fbState.context?.advances?.available_advance || 0);

    if (bill && bill.status !== 'Draft') {
        // Saved finalized bill uses authoritative persisted header + allows previewing additional advance/payment input against remaining balance
        const advInputEl = ctx.get('fbAdvanceToAdjust');
        const payInputEl = ctx.get('fbPayNowAmount');
        const curBal = Number(bill.balance_amount || 0);

        let adjHere = Math.max(0, Math.min(availAdv, curBal, parseFloat(advInputEl?.value || 0) || 0));
        let payHere = Math.max(0, Math.min(Math.max(0, curBal - adjHere), parseFloat(payInputEl?.value || 0) || 0));
        const remainingAdv = Math.max(0, availAdv - adjHere);
        const projectedBal = Math.max(0, curBal - adjHere - payHere);

        ctx.get('fbSumGross').textContent = fbFmtCurrency(bill.gross_amount);
        ctx.get('fbSumDiscount').textContent = `- ${fbFmtCurrency(bill.discount_amount)}`;
        ctx.get('fbSumTaxable').textContent = fbFmtCurrency(bill.taxable_amount);
        ctx.get('fbSumTax').textContent = `${fbFmtCurrency(bill.tax_amount)} (C:${fbFmtCurrency(bill.cgst_amount)} + S:${fbFmtCurrency(bill.sgst_amount)})`;
        ctx.get('fbSumNetPayable').textContent = fbFmtCurrency(bill.net_payable);
        ctx.get('fbPayPrevious').textContent = fbFmtCurrency(bill.previous_payments);
        ctx.get('fbPayCollected').textContent = fbFmtCurrency(bill.paid_amount);
        ctx.get('fbPayRefunded').textContent = fbFmtCurrency(bill.refund_amount);
        ctx.get('fbAdvRemaining').textContent = fbFmtCurrency(remainingAdv);
        ctx.get('fbSumBalanceDue').textContent = fbFmtCurrency(projectedBal);
        fbRenderCategoryStrip(ctx, {
            registration_charges: bill.registration_charges,
            consultation_charges: bill.consultation_charges,
            room_charges: bill.room_charges,
            nursing_charges: bill.nursing_charges,
            procedure_charges: bill.procedure_charges,
            investigation_charges: bill.investigation_charges,
            radiology_charges: bill.radiology_charges,
            operation_charges: bill.operation_charges,
            medicine_charges: bill.medicine_charges,
            miscellaneous_charges: bill.miscellaneous_charges
        });
        fbRenderItemsTable(ctx);
        return;
    }

    // Draft or new bill uses server-side paise calculation preview
    const dType = ctx.get('fbDiscountType')?.value || 'AMOUNT';
    const dVal = parseFloat(ctx.get('fbDiscountValue')?.value || 0) || 0;
    let advAdj = Math.max(0, Math.min(availAdv, parseFloat(ctx.get('fbAdvanceToAdjust')?.value || 0) || 0));
    const payNow = Math.max(0, parseFloat(ctx.get('fbPayNowAmount')?.value || 0) || 0);

    const calcRes = await fbApiFetch('/api/billing/final-bills/calculate-preview', {
        method: 'POST',
        body: {
            items: ctx.fbState.items,
            discount_type: dType,
            discount_value: dVal,
            advance_adjusted: advAdj,
            paid_amount: payNow
        }
    });

    if (!calcRes.success) return;
    ctx.fbState.lastCalc = calcRes;

    const s = calcRes.summary;
    const remainingAdv = Math.max(0, availAdv - Number(s.advance_adjusted || 0));

    ctx.get('fbSumGross').textContent = fbFmtCurrency(s.gross_amount);
    ctx.get('fbSumDiscount').textContent = `- ${fbFmtCurrency(s.discount_amount)}`;
    ctx.get('fbSumTaxable').textContent = fbFmtCurrency(s.taxable_amount);
    ctx.get('fbSumTax').textContent = `${fbFmtCurrency(s.tax_amount)} (C:${fbFmtCurrency(s.cgst_amount)} + S:${fbFmtCurrency(s.sgst_amount)})`;
    ctx.get('fbSumNetPayable').textContent = fbFmtCurrency(s.net_payable);
    ctx.get('fbPayPrevious').textContent = fbFmtCurrency(s.previous_payments);
    ctx.get('fbPayCollected').textContent = fbFmtCurrency(s.paid_amount);
    ctx.get('fbPayRefunded').textContent = fbFmtCurrency(s.refund_amount);
    ctx.get('fbAdvRemaining').textContent = fbFmtCurrency(remainingAdv);
    ctx.get('fbSumBalanceDue').textContent = fbFmtCurrency(s.balance_amount);

    fbRenderCategoryStrip(ctx, calcRes.categories);
    fbRenderItemsTable(ctx);
}

function fbRenderCategoryStrip(ctx, cats = {}) {
    const el = ctx.get('fbCategoryBreakdownStrip');
    if (!el) return;
    el.innerHTML = [
        ['Reg', cats.registration_charges],
        ['Consult', cats.consultation_charges],
        ['Room', cats.room_charges],
        ['Nursing', cats.nursing_charges],
        ['Proc', cats.procedure_charges],
        ['Lab', cats.investigation_charges],
        ['Rad', cats.radiology_charges],
        ['OT', cats.operation_charges],
        ['Pharm', cats.medicine_charges],
        ['Other', cats.miscellaneous_charges]
    ].map(([label, amt]) => `<span class="fb-cat-chip">${label}: <strong>${fbFmtCurrency(amt)}</strong></span>`).join('');
}

function fbResetPaymentInputs(ctx) {
    if (ctx.get('fbDiscountScope')) ctx.get('fbDiscountScope').value = 'BILL';
    if (ctx.get('fbDiscountType')) ctx.get('fbDiscountType').value = 'AMOUNT';
    if (ctx.get('fbDiscountValue')) ctx.get('fbDiscountValue').value = '0';
    if (ctx.get('fbDiscountReason')) ctx.get('fbDiscountReason').value = '';
    if (ctx.get('fbAdvanceToAdjust')) ctx.get('fbAdvanceToAdjust').value = '0';
    if (ctx.get('fbPayNowAmount')) ctx.get('fbPayNowAmount').value = '0';
    if (ctx.get('fbPayRefNo')) ctx.get('fbPayRefNo').value = '';
}

function fbSyncActionButtons(ctx) {
    const bill = ctx.fbState.currentBill;
    const isDraftSaved = Boolean(bill && bill.status === 'Draft');
    const isFinalized = Boolean(bill && bill.status !== 'Draft');
    const canPayMore = Boolean(bill && bill.status !== 'Cancelled' && bill.status !== 'Refunded' && Number(bill.balance_amount || 0) > 0.009);
    const canRefund = Boolean(bill && bill.status !== 'Cancelled' && (Number(bill.paid_amount || 0) - Number(bill.refund_amount || 0)) > 0.009);
    const canCancel = Boolean(bill && bill.status !== 'Cancelled' && bill.status !== 'Refunded');

    const billNoEl = ctx.get('fbBillNoDisplay');
    const badgeEl = ctx.get('fbBillStatusBadge');
    if (billNoEl) billNoEl.textContent = bill ? bill.bill_no : 'New Bill';
    if (badgeEl) {
        const st = bill ? bill.status : 'Unsaved';
        badgeEl.className = `fb-badge ${fbStatusBadgeClass(st)}`;
        badgeEl.textContent = st;
    }

    const showHide = (id, show) => { const el = ctx.get(id); if (el) el.style.display = show ? 'inline-flex' : 'none'; };
    showHide('fbBtnSaveDraft', !isFinalized);
    showHide('fbBtnGenerate', !isFinalized);
    showHide('fbBtnFinalizeDraft', isDraftSaved);
    showHide('fbBtnCollectPayment', isFinalized && canPayMore);
    showHide('fbBtnApplyApprovedDiscount', Boolean(bill && bill.status !== 'Cancelled' && bill.status !== 'Refunded'));
    showHide('fbBtnRefundBill', canRefund);
    showHide('fbBtnCancelBill', canCancel);
    showHide('fbBtnHistory', Boolean(bill));
    showHide('fbBtnPrintBill', Boolean(bill));

    if (ctx.get('fbBtnSaveDraft')) {
        ctx.get('fbBtnSaveDraft').innerHTML = isDraftSaved
            ? '<i class="fa-solid fa-floppy-disk"></i> Update Draft'
            : '<i class="fa-solid fa-floppy-disk"></i> Save Draft';
    }
}

// =========================================================================
// SAVE DRAFT / GENERATE / FINALIZE / PAYMENT / DISCOUNT / REFUND / CANCEL
// =========================================================================

async function fbSaveOrGenerateBill(btnEl, mode = 'GENERATE') {
    const ctx = resolveContext(btnEl);
    if (!ctx || !ctx.fbState.context) {
        showToast('Search and select a patient first.', 'warning');
        return;
    }
    if (ctx.fbState.items.filter(x => !Number(x.is_cancelled)).length === 0) {
        showToast('Add at least one billable service item before saving.', 'warning');
        return;
    }
    if (ctx.isSubmitting) return;
    ctx.isSubmitting = true;

    try {
        const existingBill = ctx.fbState.currentBill;
        const c = ctx.fbState.context;
        const discType = ctx.get('fbDiscountType')?.value || 'AMOUNT';
        const discVal = parseFloat(ctx.get('fbDiscountValue')?.value || 0) || 0;
        const discReason = (ctx.get('fbDiscountReason')?.value || '').trim();

        if (existingBill && existingBill.status === 'Draft' && mode === 'DRAFT') {
            const updRes = await fbApiFetch(`/api/billing/final-bills/${existingBill.id}`, {
                method: 'PUT',
                body: {
                    items: ctx.fbState.items,
                    discount_type: discType,
                    discount_value: discVal,
                    discount_reason: discReason
                }
            });
            if (!updRes.success) {
                showToast(updRes.message || 'Could not update draft.', 'error');
                return;
            }
            showToast(`Draft ${updRes.bill.bill_no} updated cleanly.`, 'success');
            await fbLoadExistingBill(ctx, updRes.bill.bill_no);
            return;
        }

        // If updating a Draft then clicking Generate, update draft items first then finalize (or save & pay if payment/advance entered)
        if (existingBill && existingBill.status === 'Draft' && mode === 'GENERATE') {
            const updRes = await fbApiFetch(`/api/billing/final-bills/${existingBill.id}`, {
                method: 'PUT',
                body: {
                    items: ctx.fbState.items,
                    discount_type: discType,
                    discount_value: discVal,
                    discount_reason: discReason
                }
            });
            if (!updRes.success) {
                showToast(updRes.message || 'Could not update draft before generating.', 'error');
                return;
            }
            const finRes = await fbApiFetch(`/api/billing/final-bills/${existingBill.id}/finalize`, { method: 'POST', body: {} });
            if (!finRes.success) {
                showToast(finRes.message || 'Finalization failed.', 'error');
                return;
            }
            const advAdj = parseFloat(ctx.get('fbAdvanceToAdjust')?.value || 0) || 0;
            const payNow = parseFloat(ctx.get('fbPayNowAmount')?.value || 0) || 0;
            if (advAdj > 0 || payNow > 0) {
                await fbApiFetch(`/api/billing/final-bills/${existingBill.id}/payments`, {
                    method: 'POST',
                    body: {
                        amount: payNow,
                        advance_to_adjust: advAdj,
                        payment_mode: ctx.get('fbPayMode')?.value || 'Cash',
                        transaction_ref_no: (ctx.get('fbPayRefNo')?.value || '').trim(),
                        idempotency_key: fbGenIdempotencyKey('PAY')
                    }
                });
            }
            showToast(`Final Bill ${finRes.bill.bill_no} generated!`, 'success');
            await fbLoadExistingBill(ctx, finRes.bill.bill_no);
            return;
        }

        const advAdj = mode === 'GENERATE' ? (parseFloat(ctx.get('fbAdvanceToAdjust')?.value || 0) || 0) : 0;
        const payNow = mode === 'GENERATE' ? (parseFloat(ctx.get('fbPayNowAmount')?.value || 0) || 0) : 0;

        const createRes = await fbApiFetch('/api/billing/final-bills', {
            method: 'POST',
            body: {
                uhid: c.patient.uhid,
                patient_from: c.encounter_type,
                ipd_number: c.active_ipd?.ipd_number || null,
                opd_number: c.active_opd?.opd_number || null,
                items: ctx.fbState.items,
                discount_type: discType,
                discount_value: discVal,
                discount_reason: discReason,
                advance_to_adjust: advAdj,
                payment: payNow > 0 ? {
                    amount: payNow,
                    payment_mode: ctx.get('fbPayMode')?.value || 'Cash',
                    transaction_ref_no: (ctx.get('fbPayRefNo')?.value || '').trim()
                } : null,
                action: mode,
                idempotency_key: fbGenIdempotencyKey('FBCREATE')
            }
        });

        if (!createRes.success) {
            showToast(createRes.message || 'Could not save Final Bill.', 'error');
            return;
        }
        showToast(`${mode === 'DRAFT' ? 'Draft saved' : 'Final Bill generated'}: ${createRes.bill.bill_no}`, 'success');
        await fbLoadExistingBill(ctx, createRes.bill.bill_no);
    } finally {
        ctx.isSubmitting = false;
    }
}

async function fbFinalizeLoadedDraft(btnEl) {
    const ctx = resolveContext(btnEl);
    if (!ctx || !ctx.fbState.currentBill) return;
    await fbSaveOrGenerateBill(btnEl, 'GENERATE');
}

async function fbCollectBillPayment(btnEl) {
    const ctx = resolveContext(btnEl);
    if (!ctx || !ctx.fbState.currentBill) return;
    const bill = ctx.fbState.currentBill;
    const advAdj = parseFloat(ctx.get('fbAdvanceToAdjust')?.value || 0) || 0;
    const payAmt = parseFloat(ctx.get('fbPayNowAmount')?.value || 0) || 0;
    const mode = ctx.get('fbPayMode')?.value || 'Cash';
    const refNo = (ctx.get('fbPayRefNo')?.value || '').trim();

    if (advAdj <= 0 && payAmt <= 0) {
        showToast('Enter payment amount and/or advance adjustment greater than ₹0.00.', 'warning');
        return;
    }

    const res = await fbApiFetch(`/api/billing/final-bills/${bill.id}/payments`, {
        method: 'POST',
        body: {
            amount: payAmt,
            advance_to_adjust: advAdj,
            payment_mode: mode,
            transaction_ref_no: refNo,
            idempotency_key: fbGenIdempotencyKey('FBPAY')
        }
    });
    if (!res.success) {
        showToast(res.message || 'Payment collection failed.', 'error');
        return;
    }
    showToast(`Payment recorded${res.txn_no ? ` (${res.txn_no})` : ''}. Bill Status: ${res.bill.status}`, 'success');
    await fbLoadExistingBill(ctx, bill.bill_no);
}

async function fbApplyDiscountToSavedBill(btnEl) {
    const ctx = resolveContext(btnEl);
    if (!ctx || !ctx.fbState.currentBill) return;
    const bill = ctx.fbState.currentBill;
    const scope = ctx.get('fbDiscountScope')?.value || 'BILL';
    const discount_type = ctx.get('fbDiscountType')?.value || 'AMOUNT';
    const discount_value = parseFloat(ctx.get('fbDiscountValue')?.value || 0) || 0;
    const reason = (ctx.get('fbDiscountReason')?.value || '').trim();

    if (!reason) {
        showToast('Please enter a discount reason for the audit trail.', 'warning');
        ctx.get('fbDiscountReason')?.focus();
        return;
    }

    let target_ref = '';
    if (scope === 'DEPARTMENT') {
        target_ref = prompt('Enter Department or Category name to apply discount (e.g., Laboratory, Pharmacy, Medicine):', bill.department_name || '') || '';
        if (!target_ref.trim()) return;
    }

    const res = await fbApiFetch(`/api/billing/final-bills/${bill.id}/discounts`, {
        method: 'POST',
        body: { scope, target_ref, discount_type, discount_value, reason }
    });
    if (!res.success) {
        showToast(res.message || 'Could not apply approved discount.', 'error');
        return;
    }
    showToast(`Discount applied to ${bill.bill_no}. New Net Payable: ${fbFmtCurrency(res.bill.net_payable)}`, 'success');
    await fbLoadExistingBill(ctx, bill.bill_no);
}

async function fbCancelSavedItem(el, itemId, itemName) {
    const ctx = resolveContext(el);
    if (!ctx || !ctx.fbState.currentBill) return;
    const reason = prompt(`Enter mandatory cancellation reason for service "${itemName}":`);
    if (!reason || !reason.trim()) return;

    const res = await fbApiFetch(`/api/billing/final-bills/${ctx.fbState.currentBill.id}/items/${itemId}/cancel`, {
        method: 'POST',
        body: { reason: reason.trim() }
    });
    if (!res.success) {
        showToast(res.message || 'Could not cancel item.', 'error');
        return;
    }
    showToast(`Cancelled item "${itemName}" cleanly.`, 'success');
    await fbLoadExistingBill(ctx, ctx.fbState.currentBill.bill_no);
}

async function fbLoadExistingBillByInput(el) {
    const ctx = resolveContext(el);
    if (!ctx) return;
    const billNo = (ctx.get('fbLoadBillNo')?.value || '').trim();
    if (!billNo) {
        showToast('Enter a Final Bill number to load.', 'warning');
        return;
    }
    await fbLoadExistingBill(ctx, billNo);
}

async function fbLoadExistingBillFromEl(el, billNo) {
    const ctx = resolveContext(el);
    if (ctx) await fbLoadExistingBill(ctx, billNo);
}

async function fbLoadExistingBill(ctx, billIdOrNo) {
    const res = await fbApiFetch(`/api/billing/final-bills/${encodeURIComponent(billIdOrNo)}`);
    if (!res.success || !res.bill) {
        showToast(res.message || `Final Bill "${billIdOrNo}" not found.`, 'error');
        return;
    }
    const bill = res.bill;
    // Also fetch context so patient header, advances & settled references stay populated cleanly
    const ctxRes = await fbApiFetch(
        `/api/billing/final-bills/patient-context?uhid=${encodeURIComponent(bill.uhid)}` +
        `${bill.ipd_number ? `&ipd_number=${encodeURIComponent(bill.ipd_number)}` : (bill.opd_number ? `&opd_number=${encodeURIComponent(bill.opd_number)}` : '')}` +
        `&exclude_bill_id=${bill.id}`
    );

    ctx.fbState.context = ctxRes.success ? ctxRes.context : { patient: { uhid: bill.uhid, patient_name: bill.patient_name, gender: bill.gender, age: bill.age, phone: bill.mobile_no }, advances: { records: [], available_advance: 0 } };
    ctx.fbState.currentBill = bill;
    ctx.fbState.items = res.items || [];
    ctx.fbState.payments = res.payments || [];
    ctx.fbState.advanceAdjustments = res.advance_adjustments || [];
    ctx.fbState.discounts = res.discounts || [];
    ctx.fbState.refunds = res.refunds || [];
    ctx.fbState.cancellations = res.cancellations || [];
    ctx.fbState.auditLogs = res.audit_logs || [];

    fbResetPaymentInputs(ctx);
    if (ctx.get('fbSearchQuery')) ctx.get('fbSearchQuery').value = `${bill.uhid} — ${bill.patient_name}`;
    if (ctx.get('fbLoadBillNo')) ctx.get('fbLoadBillNo').value = bill.bill_no;
    if (ctx.get('fbDiscountType')) ctx.get('fbDiscountType').value = bill.discount_type || 'AMOUNT';
    if (ctx.get('fbDiscountReason')) ctx.get('fbDiscountReason').value = bill.discount_reason || '';

    fbRenderContextHeader(ctx, ctx.fbState.context);
    fbRenderEncounterDropdown(ctx, ctx.fbState.context);
    await fbRecalcPreviewNow(ctx);
    fbSyncActionButtons(ctx);
}

function fbResetWindow(el) {
    const ctx = resolveContext(el);
    if (!ctx) return;
    ctx.fbState.context = null;
    ctx.fbState.currentBill = null;
    ctx.fbState.items = [];
    ctx.fbState.lastCalc = null;
    if (ctx.get('fbSearchQuery')) ctx.get('fbSearchQuery').value = '';
    if (ctx.get('fbLoadBillNo')) ctx.get('fbLoadBillNo').value = '';
    if (ctx.get('fbNoticesBar')) ctx.get('fbNoticesBar').style.display = 'none';
    if (ctx.get('fbExistingBillsStrip')) ctx.get('fbExistingBillsStrip').style.display = 'none';
    if (ctx.get('fbDataSourceBadge')) ctx.get('fbDataSourceBadge').style.display = 'none';
    ['fbPtUhid', 'fbPtOpd', 'fbPtIpd', 'fbPtName', 'fbPtAgeSex', 'fbPtGuardian', 'fbPtMobile', 'fbPtCategory', 'fbPtAddress', 'fbPtDeptUnit', 'fbPtDoctor', 'fbPtRegDate', 'fbPtAdmDate', 'fbPtDisDate', 'fbPtWardBed'].forEach(id => {
        if (ctx.get(id)) ctx.get(id).textContent = '-';
    });
    fbResetPaymentInputs(ctx);
    fbRenderAdvancesBox(ctx, null);
    fbRenderCategoryStrip(ctx, {});
    fbRenderItemsTable(ctx);
    fbSyncActionButtons(ctx);
    ctx.get('fbSumGross').textContent = '₹0.00';
    ctx.get('fbSumDiscount').textContent = '- ₹0.00';
    ctx.get('fbSumTaxable').textContent = '₹0.00';
    ctx.get('fbSumTax').textContent = '₹0.00';
    ctx.get('fbSumNetPayable').textContent = '₹0.00';
    ctx.get('fbPayPrevious').textContent = '₹0.00';
    ctx.get('fbPayCollected').textContent = '₹0.00';
    ctx.get('fbPayRefunded').textContent = '₹0.00';
    ctx.get('fbAdvRemaining').textContent = '₹0.00';
    ctx.get('fbSumBalanceDue').textContent = '₹0.00';
    ctx.get('fbSearchQuery')?.focus();
}

// =========================================================================
// MODALS: ADVANCE DEPOSIT, REFUND / CANCEL, HISTORY, PRINT / PDF, TAX & TARIFF
// =========================================================================

function fbOpenCollectAdvanceModal(btnEl) {
    const ctx = resolveContext(btnEl);
    if (!ctx || !ctx.fbState.context?.patient) {
        showToast('Select a patient first to collect an advance deposit.', 'warning');
        return;
    }
    activeModalFinalBillCtx = ctx;
    const p = ctx.fbState.context.patient;
    document.getElementById('fbAdvModalPatientInfo').textContent = `${p.patient_name} (${p.uhid})`;
    document.getElementById('fbAdvModalAmount').value = '';
    document.getElementById('fbAdvModalRef').value = '';
    document.getElementById('fbAdvModalRemarks').value = '';
    document.getElementById('fbAdvanceModal').style.display = 'flex';
}

async function fbSubmitCollectAdvance() {
    if (!activeModalFinalBillCtx || !activeModalFinalBillCtx.fbState.context) return;
    const c = activeModalFinalBillCtx.fbState.context;
    const amount = parseFloat(document.getElementById('fbAdvModalAmount').value || 0);
    if (!amount || amount <= 0) {
        showToast('Enter a positive advance deposit amount.', 'warning');
        return;
    }
    const res = await fbApiFetch('/api/billing/advances', {
        method: 'POST',
        body: {
            uhid: c.patient.uhid,
            ipd_number: c.active_ipd?.ipd_number || null,
            opd_number: c.active_opd?.opd_number || null,
            amount,
            payment_mode: document.getElementById('fbAdvModalMode').value,
            reference_no: document.getElementById('fbAdvModalRef').value.trim(),
            remarks: document.getElementById('fbAdvModalRemarks').value.trim(),
            idempotency_key: fbGenIdempotencyKey('ADV')
        }
    });
    if (!res.success) {
        showToast(res.message || 'Advance collection failed.', 'error');
        return;
    }
    fbCloseModal('fbAdvanceModal');
    showToast(`Advance ${res.advance.advance_no} collected (₹${Number(res.advance.amount).toFixed(2)}).`, 'success');
    if (activeModalFinalBillCtx.fbState.currentBill) {
        await fbLoadExistingBill(activeModalFinalBillCtx, activeModalFinalBillCtx.fbState.currentBill.bill_no);
    } else {
        await fbFetchPatientContext(activeModalFinalBillCtx, { uhid: c.patient.uhid, ipd_number: c.active_ipd?.ipd_number || '', opd_number: c.active_opd?.opd_number || '' });
    }
}

function fbOpenRefundAdvanceModal(el, advId, advNo, availAmt) {
    const ctx = resolveContext(el);
    if (!ctx) return;
    activeModalFinalBillCtx = ctx;
    activeRcModalMode = 'ADV_REFUND';
    activeRcTargetId = advId;
    document.getElementById('fbRcModalTitle').innerHTML = `<i class="fa-solid fa-rotate-left"></i> Refund Unused Advance (${escapeHtml(advNo)})`;
    document.getElementById('fbRcModalSummary').innerHTML = `Available Advance Balance: <strong>${fbFmtCurrency(availAmt)}</strong>`;
    document.getElementById('fbRcAmountWrap').style.display = 'block';
    document.getElementById('fbRcAmount').value = Number(availAmt).toFixed(2);
    document.getElementById('fbRcReason').value = '';
    document.getElementById('fbRefundCancelModal').style.display = 'flex';
}

function fbOpenRefundOrCancelModal(btnEl, mode) {
    const ctx = resolveContext(btnEl);
    if (!ctx || !ctx.fbState.currentBill) return;
    activeModalFinalBillCtx = ctx;
    activeRcModalMode = mode;
    const bill = ctx.fbState.currentBill;
    activeRcTargetId = bill.id;
    const maxRefundable = Math.max(0, Number(bill.paid_amount || 0) - Number(bill.refund_amount || 0));

    document.getElementById('fbRcReason').value = '';
    if (mode === 'REFUND') {
        document.getElementById('fbRcModalTitle').innerHTML = `<i class="fa-solid fa-rotate-left"></i> Process Refund — ${escapeHtml(bill.bill_no)}`;
        document.getElementById('fbRcModalSummary').innerHTML = `Paid: <strong>${fbFmtCurrency(bill.paid_amount)}</strong> | Already Refunded: <strong>${fbFmtCurrency(bill.refund_amount)}</strong> | Max Refundable: <strong>${fbFmtCurrency(maxRefundable)}</strong>`;
        document.getElementById('fbRcAmountWrap').style.display = 'block';
        document.getElementById('fbRcAmount').value = maxRefundable.toFixed(2);
    } else {
        document.getElementById('fbRcModalTitle').innerHTML = `<i class="fa-solid fa-ban"></i> Cancel Final Bill — ${escapeHtml(bill.bill_no)}`;
        document.getElementById('fbRcModalSummary').innerHTML = `Status: <strong>${escapeHtml(bill.status)}</strong> | Net Payable: <strong>${fbFmtCurrency(bill.net_payable)}</strong> | Advance Adjusted: <strong>${fbFmtCurrency(bill.advance_adjusted)}</strong><br><small>Reverses active item links cleanly and releases adjusted advances while keeping full audit history.</small>`;
        document.getElementById('fbRcAmountWrap').style.display = 'none';
    }
    document.getElementById('fbRefundCancelModal').style.display = 'flex';
}

async function fbSubmitRefundOrCancel() {
    if (!activeModalFinalBillCtx) return;
    const ctx = activeModalFinalBillCtx;
    const reason = (document.getElementById('fbRcReason').value || '').trim();
    if (!reason) {
        showToast('Please enter a mandatory reason.', 'warning');
        return;
    }
    let res;
    if (activeRcModalMode === 'ADV_REFUND') {
        const amt = parseFloat(document.getElementById('fbRcAmount').value || 0);
        const mode = document.getElementById('fbRcMode').value;
        res = await fbApiFetch(`/api/billing/advances/${activeRcTargetId}/refund`, {
            method: 'POST',
            body: { refund_amount: amt, refund_mode: mode, reason }
        });
    } else if (activeRcModalMode === 'REFUND') {
        const amt = parseFloat(document.getElementById('fbRcAmount').value || 0);
        const mode = document.getElementById('fbRcMode').value;
        res = await fbApiFetch(`/api/billing/final-bills/${activeRcTargetId}/refund`, {
            method: 'POST',
            body: { refund_amount: amt, refund_mode: mode, reason, idempotency_key: fbGenIdempotencyKey('FBREF') }
        });
    } else {
        res = await fbApiFetch(`/api/billing/final-bills/${activeRcTargetId}/cancel`, {
            method: 'POST',
            body: { reason }
        });
    }

    if (!res.success) {
        showToast(res.message || 'Operation failed.', 'error');
        return;
    }
    fbCloseModal('fbRefundCancelModal');
    showToast(activeRcModalMode === 'CANCEL' ? 'Final Bill cancelled cleanly.' : `Refund processed (${res.refund_no || ''}).`, 'success');
    if (ctx.fbState.currentBill) {
        await fbLoadExistingBill(ctx, ctx.fbState.currentBill.bill_no);
    } else if (ctx.fbState.context?.patient?.uhid) {
        await fbFetchPatientContext(ctx, { uhid: ctx.fbState.context.patient.uhid });
    }
}

function fbOpenBillHistoryModal(btnEl) {
    const ctx = resolveContext(btnEl);
    if (!ctx || !ctx.fbState.currentBill) return;
    const s = ctx.fbState;
    const renderSec = (title, rowsHtml) => `<h4 style="margin:10px 0 4px; color:#1e3a8a; border-bottom:1px solid #cbd5e1;">${title}</h4>${rowsHtml}`;

    const payHtml = s.payments.length === 0 ? '<em>No direct payments recorded.</em>' : `<table class="proc-items-table" style="width:100%;"><thead><tr><th>Txn No</th><th>Date</th><th>Mode</th><th>Ref</th><th>Amount</th><th>Received By</th></tr></thead><tbody>` +
        s.payments.map(p => `<tr><td>${escapeHtml(p.txn_no)}</td><td>${escapeHtml(p.payment_date)} ${escapeHtml(p.payment_time || '')}</td><td>${escapeHtml(p.payment_mode)}</td><td>${escapeHtml(p.transaction_ref_no || '-')}</td><td>${fbFmtCurrency(p.amount)}</td><td>${escapeHtml(p.received_by)}</td></tr>`).join('') + `</tbody></table>`;

    const advHtml = s.advanceAdjustments.length === 0 ? '<em>No advances adjusted on this bill.</em>' : `<table class="proc-items-table" style="width:100%;"><thead><tr><th>Advance No</th><th>Adjusted Amount</th><th>By</th><th>Status</th></tr></thead><tbody>` +
        s.advanceAdjustments.map(a => `<tr><td>${escapeHtml(a.advance_no)}</td><td>${fbFmtCurrency(a.adjusted_amount)}</td><td>${escapeHtml(a.adjusted_by)}</td><td>${a.is_reversed ? 'Reversed' : 'Adjusted'}</td></tr>`).join('') + `</tbody></table>`;

    const discHtml = s.discounts.length === 0 ? '<em>No discount audit entries.</em>' : `<table class="proc-items-table" style="width:100%;"><thead><tr><th>Scope</th><th>Type</th><th>Amount</th><th>Reason</th><th>Approved By</th><th>Date</th></tr></thead><tbody>` +
        s.discounts.map(d => `<tr><td>${escapeHtml(d.scope)} ${d.target_ref ? `(${escapeHtml(d.target_ref)})` : ''}</td><td>${escapeHtml(d.discount_type)} (${d.discount_percent}%)</td><td>${fbFmtCurrency(d.discount_amount)}</td><td>${escapeHtml(d.reason || '-')}</td><td>${escapeHtml(d.approved_by)}</td><td>${escapeHtml(d.approved_at || '')}</td></tr>`).join('') + `</tbody></table>`;

    const refHtml = s.refunds.length === 0 ? '<em>No refunds recorded.</em>' : `<table class="proc-items-table" style="width:100%;"><thead><tr><th>Refund No</th><th>Amount</th><th>Mode</th><th>Reason</th><th>Approved By</th><th>Date</th></tr></thead><tbody>` +
        s.refunds.map(r => `<tr><td>${escapeHtml(r.refund_no)}</td><td>${fbFmtCurrency(r.refund_amount)}</td><td>${escapeHtml(r.refund_mode)}</td><td>${escapeHtml(r.reason)}</td><td>${escapeHtml(r.approved_by)}</td><td>${escapeHtml(r.refund_date || '')}</td></tr>`).join('') + `</tbody></table>`;

    const auditHtml = s.auditLogs.length === 0 ? '<em>No audit entries.</em>' : `<table class="proc-items-table" style="width:100%;"><thead><tr><th>Action</th><th>User</th><th>Details</th><th>Timestamp</th></tr></thead><tbody>` +
        s.auditLogs.map(a => `<tr><td>${escapeHtml(a.action)}</td><td>${escapeHtml(a.username)}</td><td>${escapeHtml(a.details)}</td><td>${escapeHtml(a.timestamp)}</td></tr>`).join('') + `</tbody></table>`;

    document.getElementById('fbHistoryModalBody').innerHTML =
        renderSec('Payment Transactions', payHtml) +
        renderSec('Advance Adjustments', advHtml) +
        renderSec('Approved Discounts Ledger', discHtml) +
        renderSec('Refunds Ledger', refHtml) +
        renderSec('Immutable Audit Trail', auditHtml);
    document.getElementById('fbHistoryModal').style.display = 'flex';
}

// =========================================================================
// PROFESSIONAL HOSPITAL FINAL BILL INVOICE PRINT / PDF (Phase 10)
// =========================================================================

async function fbOpenPrintModal(btnEl) {
    const ctx = resolveContext(btnEl);
    if (!ctx || !ctx.fbState.currentBill) return;
    activeModalFinalBillCtx = ctx;
    const bill = ctx.fbState.currentBill;
    const hosp = ctx.fbState.meta?.hospital || { name: 'MGU HOSPITAL', address: '', phone: '', gstin: '' };
    const activeItems = (ctx.fbState.items || []).filter(i => !Number(i.is_cancelled));
    const payments = ctx.fbState.payments || [];

    const ipdOrOpdRow = String(bill.patient_from || '').toUpperCase() === 'IPD'
        ? `<div><strong>UHID No.:</strong> ${escapeHtml(bill.uhid)}</div><div><strong>IPD No.:</strong> ${escapeHtml(bill.ipd_number || '-')}</div>`
        : `<div><strong>UHID No.:</strong> ${escapeHtml(bill.uhid)}</div><div><strong>OPD No.:</strong> ${escapeHtml(bill.opd_number || '-')}</div>`;

    const html = `
        <div id="fbPrintableInvoice" style="border:1.5px solid #1e293b; padding:18px; background:#fff; color:#111;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; border-bottom:2px solid #1e3a8a; padding-bottom:10px; margin-bottom:10px;">
                <div style="display:flex; align-items:center; gap:12px;">
                    <div style="width:46px; height:46px; border-radius:6px; background:#1e3a8a; color:#fff; display:flex; align-items:center; justify-content:center; font-size:20px; font-weight:700;">MGU</div>
                    <div>
                        <h2 style="margin:0; font-size:18px; color:#1e3a8a;">${escapeHtml(hosp.name || 'MGU HOSPITAL')}</h2>
                        <div style="font-size:11px; color:#334155;">${escapeHtml(hosp.address || '')}</div>
                        <div style="font-size:11px; color:#334155;">Tel: ${escapeHtml(hosp.phone || '')} ${hosp.gstin ? `| GSTIN: ${escapeHtml(hosp.gstin)}` : ''}</div>
                    </div>
                </div>
                <div style="text-align:right;">
                    <div style="font-size:15px; font-weight:700; color:#0f172a; text-transform:uppercase;">Final Hospital Bill / Tax Invoice</div>
                    <div style="font-size:11.5px; margin-top:2px;"><strong>Bill No.:</strong> ${escapeHtml(bill.bill_no)}</div>
                    <div style="font-size:11px;"><strong>Date &amp; Time:</strong> ${escapeHtml(formatGlobalDate(bill.bill_date))} ${escapeHtml(bill.bill_time || '')}</div>
                    <div style="font-size:11px;"><strong>Status:</strong> ${escapeHtml(bill.status)}${Number(bill.is_simulation) ? ' [SIMULATION]' : ''}</div>
                </div>
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:6px 14px; font-size:11.5px; background:#f8fafc; border:1px solid #cbd5e1; padding:8px 10px; margin-bottom:10px;">
                ${ipdOrOpdRow}
                <div><strong>Patient Name:</strong> ${escapeHtml(bill.patient_name)}</div>
                <div><strong>Age / Sex:</strong> ${escapeHtml(String(bill.age || '-'))} Yrs / ${escapeHtml(bill.gender || '-')}</div>
                <div><strong>Guardian:</strong> ${escapeHtml(bill.guardian_name || '-')}</div>
                <div><strong>Mobile:</strong> ${escapeHtml(bill.mobile_no || '-')}</div>
                <div style="grid-column: span 2;"><strong>Address:</strong> ${escapeHtml(bill.address || '-')}</div>
                <div><strong>Department / Unit:</strong> ${escapeHtml(bill.department_name || '-')} ${bill.unit_name ? `(${escapeHtml(bill.unit_name)})` : ''}</div>
                <div><strong>Consultant:</strong> ${escapeHtml(bill.doctor_name || '-')}</div>
                <div><strong>Admission Date:</strong> ${escapeHtml(formatGlobalDate(bill.admission_date) || '-')}</div>
                <div><strong>Discharge Date:</strong> ${escapeHtml(formatGlobalDate(bill.discharge_date) || '-')}</div>
            </div>

            <table style="width:100%; border-collapse:collapse; font-size:11px; margin-bottom:10px;">
                <thead>
                    <tr style="background:#e2e8f0; color:#0f172a;">
                        <th style="border:1px solid #94a3b8; padding:4px;">S.No</th>
                        <th style="border:1px solid #94a3b8; padding:4px;">Date</th>
                        <th style="border:1px solid #94a3b8; padding:4px;">Dept / Category</th>
                        <th style="border:1px solid #94a3b8; padding:4px;">Service Description</th>
                        <th style="border:1px solid #94a3b8; padding:4px; text-align:right;">Qty</th>
                        <th style="border:1px solid #94a3b8; padding:4px; text-align:right;">Rate</th>
                        <th style="border:1px solid #94a3b8; padding:4px; text-align:right;">Gross</th>
                        <th style="border:1px solid #94a3b8; padding:4px; text-align:right;">Disc</th>
                        <th style="border:1px solid #94a3b8; padding:4px; text-align:right;">Tax</th>
                        <th style="border:1px solid #94a3b8; padding:4px; text-align:right;">Net</th>
                    </tr>
                </thead>
                <tbody>
                    ${activeItems.map((it, idx) => `
                        <tr>
                            <td style="border:1px solid #cbd5e1; padding:3px 5px; text-align:center;">${idx + 1}</td>
                            <td style="border:1px solid #cbd5e1; padding:3px 5px;">${escapeHtml(formatGlobalDate(it.service_date) || '-')}</td>
                            <td style="border:1px solid #cbd5e1; padding:3px 5px;">${escapeHtml(it.charge_category)} (${escapeHtml(it.source_module || '')})</td>
                            <td style="border:1px solid #cbd5e1; padding:3px 5px;">${escapeHtml(it.item_name)}</td>
                            <td style="border:1px solid #cbd5e1; padding:3px 5px; text-align:right;">${it.quantity}</td>
                            <td style="border:1px solid #cbd5e1; padding:3px 5px; text-align:right;">${Number(it.rate || 0).toFixed(2)}</td>
                            <td style="border:1px solid #cbd5e1; padding:3px 5px; text-align:right;">${Number(it.gross_amount || 0).toFixed(2)}</td>
                            <td style="border:1px solid #cbd5e1; padding:3px 5px; text-align:right;">${Number(it.discount_amount || 0).toFixed(2)}</td>
                            <td style="border:1px solid #cbd5e1; padding:3px 5px; text-align:right;">${Number(it.tax_amount || 0).toFixed(2)}</td>
                            <td style="border:1px solid #cbd5e1; padding:3px 5px; text-align:right; font-weight:700;">${Number(it.net_amount || it.total_amount || 0).toFixed(2)}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>

            <div style="display:grid; grid-template-columns:1.25fr 1fr; gap:14px; font-size:11.5px;">
                <div>
                    <div style="font-weight:700; color:#1e3a8a; margin-bottom:4px;">Payment &amp; Advance Transactions</div>
                    ${payments.length === 0 ? '<div style="color:#64748b;">No direct final-bill cash/digital receipts yet.</div>' : `
                        <table style="width:100%; border-collapse:collapse; font-size:10.5px;">
                            <thead><tr style="background:#f1f5f9;"><th style="border:1px solid #cbd5e1; padding:3px;">Txn #</th><th style="border:1px solid #cbd5e1; padding:3px;">Date</th><th style="border:1px solid #cbd5e1; padding:3px;">Mode</th><th style="border:1px solid #cbd5e1; padding:3px; text-align:right;">Amount</th></tr></thead>
                            <tbody>
                                ${payments.map(p => `<tr><td style="border:1px solid #cbd5e1; padding:2px 4px;">${escapeHtml(p.txn_no)}</td><td style="border:1px solid #cbd5e1; padding:2px 4px;">${escapeHtml(formatGlobalDate(p.payment_date))}</td><td style="border:1px solid #cbd5e1; padding:2px 4px;">${escapeHtml(p.payment_mode)}</td><td style="border:1px solid #cbd5e1; padding:2px 4px; text-align:right;">${fbFmtCurrency(p.amount)}</td></tr>`).join('')}
                            </tbody>
                        </table>
                    `}
                    <div style="margin-top:16px; font-size:11px;">Prepared By: <strong>${escapeHtml(bill.created_by || 'ADMIN')}</strong></div>
                </div>
                <table style="width:100%; border-collapse:collapse; font-size:11.5px;">
                    <tr><td style="padding:2px 6px; border:1px solid #cbd5e1;">Gross Amount</td><td style="padding:2px 6px; border:1px solid #cbd5e1; text-align:right;"><strong>${fbFmtCurrency(bill.gross_amount)}</strong></td></tr>
                    <tr><td style="padding:2px 6px; border:1px solid #cbd5e1;">Discount Approved</td><td style="padding:2px 6px; border:1px solid #cbd5e1; text-align:right;">- ${fbFmtCurrency(bill.discount_amount)}</td></tr>
                    <tr><td style="padding:2px 6px; border:1px solid #cbd5e1;">GST / Tax (CGST+SGST)</td><td style="padding:2px 6px; border:1px solid #cbd5e1; text-align:right;">${fbFmtCurrency(bill.tax_amount)}</td></tr>
                    <tr style="background:#eff6ff;"><td style="padding:3px 6px; border:1px solid #94a3b8;"><strong>Net Payable</strong></td><td style="padding:3px 6px; border:1px solid #94a3b8; text-align:right;"><strong>${fbFmtCurrency(bill.net_payable)}</strong></td></tr>
                    <tr><td style="padding:2px 6px; border:1px solid #cbd5e1;">Previous Source Payments</td><td style="padding:2px 6px; border:1px solid #cbd5e1; text-align:right;">${fbFmtCurrency(bill.previous_payments)}</td></tr>
                    <tr><td style="padding:2px 6px; border:1px solid #cbd5e1;">Advance Adjusted</td><td style="padding:2px 6px; border:1px solid #cbd5e1; text-align:right;">${fbFmtCurrency(bill.advance_adjusted)}</td></tr>
                    <tr><td style="padding:2px 6px; border:1px solid #cbd5e1;">Paid on Final Bill</td><td style="padding:2px 6px; border:1px solid #cbd5e1; text-align:right;">${fbFmtCurrency(bill.paid_amount)}</td></tr>
                    <tr><td style="padding:2px 6px; border:1px solid #cbd5e1;">Refunded</td><td style="padding:2px 6px; border:1px solid #cbd5e1; text-align:right;">${fbFmtCurrency(bill.refund_amount)}</td></tr>
                    <tr style="background:#fef2f2;"><td style="padding:3px 6px; border:1px solid #94a3b8;"><strong>Balance Due</strong></td><td style="padding:3px 6px; border:1px solid #94a3b8; text-align:right;"><strong style="color:#b91c1c;">${fbFmtCurrency(bill.balance_amount)}</strong></td></tr>
                </table>
            </div>
        </div>
    `;
    document.getElementById('finalBillPrintArea').innerHTML = html;
    document.getElementById('finalBillPrintModal').style.display = 'flex';
}

async function fbExecutePrintOrPdf(actionType) {
    const content = document.getElementById('finalBillPrintArea')?.innerHTML || '';
    const bill = activeModalFinalBillCtx?.fbState?.currentBill;
    if (bill) {
        await fbApiFetch(`/api/billing/final-bills/${bill.id}/reprint`, { method: 'POST', body: {} });
    }
    const win = window.open('', '_blank', 'width=940,height=780');
    if (!win) {
        showToast('Pop-up blocked. Please allow pop-ups to Print or Save PDF.', 'warning');
        return;
    }
    win.document.write(`<!DOCTYPE html><html><head><title>${escapeHtml(bill?.bill_no || 'Final_Bill')}</title>
        <style>@page { size: A4; margin: 12mm; } body { font-family: Cambria, Georgia, serif; margin:0; padding:8px; color:#111; }</style>
        </head><body>${content}<script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); };<\/script></body></html>`);
    win.document.close();
    if (actionType === 'PDF') {
        showToast('Print dialog opened — choose "Save as PDF" to download the Final Bill PDF.', 'info');
    }
}

// =========================================================================
// UTILITY: GST TAX & HOSPITAL TARIFF CONFIGURATION MODAL
// =========================================================================

async function openBillingUtilityModal() {
    const res = await fbApiFetch('/api/billing/final-bills/config');
    if (!res.success) {
        showToast(res.message || 'Unable to load Billing configuration.', 'error');
        return;
    }
    const taxes = res.tax_configs || [];
    const tariffs = res.tariffs || [];

    const html = `
        <h4 style="margin:0 0 6px; color:#1e3a8a;">1. Category GST / Tax Configuration (No Hardcoded Rates)</h4>
        <table class="proc-items-table" style="width:100%; margin-bottom:14px;">
            <thead><tr><th>Charge Category</th><th>Tax Label</th><th>GST Rate (%)</th><th>CGST / SGST</th><th>Updated By</th><th>Action</th></tr></thead>
            <tbody>
                ${taxes.map(t => `
                    <tr>
                        <td><strong>${escapeHtml(t.charge_category)}</strong></td>
                        <td><input type="text" id="taxName_${escapeHtml(t.charge_category)}" value="${escapeHtml(t.tax_name)}" style="width:180px; padding:2px 5px;"></td>
                        <td><input type="number" step="0.5" min="0" max="100" id="taxRate_${escapeHtml(t.charge_category)}" value="${Number(t.gst_rate || 0)}" style="width:70px; padding:2px 5px;"> %</td>
                        <td>${(Number(t.gst_rate || 0) / 2).toFixed(2)}% / ${(Number(t.gst_rate || 0) / 2).toFixed(2)}%</td>
                        <td>${escapeHtml(t.updated_by || 'SYSTEM')}</td>
                        <td><button type="button" class="proc-search-btn" onclick="fbSaveTaxRule('${escapeHtml(t.charge_category)}')">Save</button></td>
                    </tr>
                `).join('')}
            </tbody>
        </table>

        <h4 style="margin:0 0 6px; color:#1e3a8a;">2. Optional Ward / Consultation / Nursing / OT Tariffs</h4>
        <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px; background:#f8fafc; padding:8px; border:1px solid #cbd5e1; border-radius:4px;">
            <select id="trfCat"><option>Room</option><option>Consultation</option><option>Nursing</option><option>OT</option><option>Procedure</option><option>Other</option></select>
            <input type="text" id="trfCode" placeholder="Code (e.g. WARD-GEN)" style="width:120px;">
            <input type="text" id="trfName" placeholder="Service / Ward Name (e.g. General Ward)" style="flex:1; min-width:170px;">
            <input type="number" id="trfRate" placeholder="Rate ₹" min="0" step="0.01" style="width:90px;">
            <input type="number" id="trfTax" placeholder="GST %" min="0" step="0.5" value="0" style="width:70px;">
            <button type="button" class="proc-search-btn" onclick="fbAddOrUpdateTariff()">Save Tariff</button>
        </div>
        <table class="proc-items-table" style="width:100%;">
            <thead><tr><th>Category</th><th>Code</th><th>Service Name</th><th style="text-align:right;">Default Rate</th><th style="text-align:right;">GST %</th><th>Action</th></tr></thead>
            <tbody>
                ${tariffs.length === 0 ? '<tr><td colspan="6" style="text-align:center; color:#64748b; padding:12px;">No custom tariffs configured yet.</td></tr>' :
                tariffs.filter(x => Number(x.is_active) === 1).map(t => `
                    <tr>
                        <td>${escapeHtml(t.charge_category)}</td>
                        <td><code>${escapeHtml(t.service_code)}</code></td>
                        <td>${escapeHtml(t.service_name)}</td>
                        <td style="text-align:right;">${fbFmtCurrency(t.default_rate)}</td>
                        <td style="text-align:right;">${Number(t.tax_rate || 0)}%</td>
                        <td><button type="button" class="proc-btn" style="padding:1px 6px; color:#b91c1c;" onclick="fbDeleteTariff(${t.id})">Deactivate</button></td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
    document.getElementById('billingTaxTariffBody').innerHTML = html;
    document.getElementById('billingTaxTariffModal').style.display = 'flex';
}

async function fbRefreshOpenFinalBillMeta() {
    const metaRes = await fbApiFetch('/api/billing/final-bills/meta');
    if (!metaRes.success || typeof billingInstances === 'undefined') return;
    for (const ctx of billingInstances.values()) {
        if (ctx.type === 'final_bill' && ctx.fbState) {
            ctx.fbState.meta = metaRes;
            fbPopulateTariffsDropdown(ctx, metaRes.tariffs || []);
            if (ctx.fbState.context && !ctx.fbState.currentBill) {
                await fbRecalcPreviewNow(ctx);
            }
        }
    }
}

async function fbSaveTaxRule(category) {
    const gst_rate = parseFloat(document.getElementById(`taxRate_${category}`)?.value || 0);
    const tax_name = (document.getElementById(`taxName_${category}`)?.value || '').trim();
    const res = await fbApiFetch(`/api/billing/final-bills/config/tax/${encodeURIComponent(category)}`, {
        method: 'PUT',
        body: { gst_rate, tax_name }
    });
    if (!res.success) { showToast(res.message || 'Failed to update tax rule.', 'error'); return; }
    showToast(res.message, 'success');
    await fbRefreshOpenFinalBillMeta();
    await openBillingUtilityModal();
}

async function fbAddOrUpdateTariff() {
    const res = await fbApiFetch('/api/billing/final-bills/config/tariff', {
        method: 'POST',
        body: {
            charge_category: document.getElementById('trfCat').value,
            service_code: document.getElementById('trfCode').value.trim(),
            service_name: document.getElementById('trfName').value.trim(),
            default_rate: parseFloat(document.getElementById('trfRate').value || 0),
            tax_rate: parseFloat(document.getElementById('trfTax').value || 0)
        }
    });
    if (!res.success) { showToast(res.message || 'Could not save tariff.', 'error'); return; }
    showToast('Tariff saved cleanly.', 'success');
    await fbRefreshOpenFinalBillMeta();
    await openBillingUtilityModal();
}

async function fbDeleteTariff(id) {
    const res = await fbApiFetch(`/api/billing/final-bills/config/tariff/${id}`, { method: 'DELETE' });
    if (!res.success) { showToast(res.message || 'Could not deactivate tariff.', 'error'); return; }
    showToast('Tariff deactivated.', 'info');
    await fbRefreshOpenFinalBillMeta();
    await openBillingUtilityModal();
}

// =========================================================================
// UNIFIED SEARCH & 15 BILLING REPORTS WINDOW (Phase 14 & Phase 16)
// =========================================================================

async function initBillingSearchWindow(ctx, options = {}) {
    ctx.bsState = { lastReport: null, meta: null };
    const pane = (options && options.initialPane === 'reports') ? 'reports' : 'search';
    bsSwitchPane(ctx, pane);

    const today = getHospitalTodayIsoDate();
    if (ctx.get('repToDate') && !ctx.get('repToDate').value) ctx.get('repToDate').value = today;

    try {
        const metaRes = await fbApiFetch('/api/billing/final-bills/meta');
        if (metaRes.success && metaRes.location) {
            ctx.bsState.meta = metaRes;
            const locInfo = metaRes.location;
            const canAll = Boolean(locInfo.can_view_all_locations);
            const defaultDs = (canAll && locInfo.is_all_locations) ? 'ALL' : (Number(locInfo.location_id) === 2 ? 'SIMULATION' : 'REAL');
            ['bsDataSource', 'repDataSource'].forEach(id => {
                const sel = ctx.get(id);
                if (!sel) return;
                if (!canAll) {
                    sel.innerHTML = Number(locInfo.location_id) === 2
                        ? '<option value="SIMULATION">Location 2 — Dummy / Simulation Only</option>'
                        : '<option value="REAL">Location 1 — Real Hospital Only</option>';
                    sel.value = defaultDs;
                    sel.disabled = true;
                    sel.title = `Locked to your assigned location: ${locInfo.label}`;
                } else {
                    sel.innerHTML = `
                        <option value="REAL">Location 1 — Real Hospital Books</option>
                        <option value="SIMULATION">Location 2 — Dummy / Simulation Only</option>
                        <option value="ALL">Combined (Location 1 + Location 2)</option>
                    `;
                    sel.value = defaultDs;
                    sel.disabled = false;
                }
            });
        }
    } catch (e) {}

    ctx.get('bsQuery')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); bsRunSearch(ctx); }
    });

    if (pane === 'search') {
        await bsRunSearch(ctx);
    } else {
        await bsRunReport(ctx);
    }
}

function bsSwitchPane(elOrCtx, pane) {
    const ctx = resolveContext(elOrCtx);
    if (!ctx) return;
    const pSearch = ctx.get('bsPaneSearch');
    const pRep = ctx.get('bsPaneReports');
    const bSearch = ctx.get('bsTabBtnSearch');
    const bRep = ctx.get('bsTabBtnReports');
    if (pSearch) pSearch.style.display = pane === 'search' ? 'flex' : 'none';
    if (pRep) pRep.style.display = pane === 'reports' ? 'flex' : 'none';
    if (bSearch) {
        bSearch.style.background = pane === 'search' ? '#fff' : 'rgba(255,255,255,0.2)';
        bSearch.style.color = pane === 'search' ? '#1e3a8a' : '#fff';
    }
    if (bRep) {
        bRep.style.background = pane === 'reports' ? '#fff' : 'rgba(255,255,255,0.2)';
        bRep.style.color = pane === 'reports' ? '#1e3a8a' : '#fff';
    }
}

async function bsRunSearch(elOrCtx) {
    const ctx = resolveContext(elOrCtx);
    if (!ctx) return;
    const qs = new URLSearchParams({
        type: ctx.get('bsType')?.value || 'FINAL_BILL',
        q: (ctx.get('bsQuery')?.value || '').trim(),
        from_date: ctx.get('bsFromDate')?.value || '',
        to_date: ctx.get('bsToDate')?.value || '',
        status: ctx.get('bsStatus')?.value || 'ALL',
        data_source: ctx.get('bsDataSource')?.value || 'REAL'
    });
    const res = await fbApiFetch(`/api/billing/search?${qs.toString()}`);
    if (!res.success) {
        showToast(res.message || 'Search failed.', 'error');
        return;
    }
    const tbody = ctx.get('bsSearchTbody');
    const rows = res.results || [];
    if (!tbody) return;
    if (rows.length === 0) {
        tbody.innerHTML = '<tr><td colspan="13" style="text-align:center; padding:18px; color:#64748b;">No matching records found.</td></tr>';
        return;
    }
    tbody.innerHTML = rows.map(r => `
        <tr>
            <td><strong>${escapeHtml(r.record_type)}</strong></td>
            <td><strong>${escapeHtml(r.ref_no)}</strong></td>
            <td>${escapeHtml(formatGlobalDate(r.record_date) || '-')}</td>
            <td>${escapeHtml(r.uhid || '-')}</td>
            <td>${escapeHtml(r.ipd_number || r.opd_number || '-')}</td>
            <td>${escapeHtml(r.patient_name || '-')}</td>
            <td>${escapeHtml(r.department_name || '-')}</td>
            <td style="text-align:right;">${fbFmtCurrency(r.net_payable)}</td>
            <td style="text-align:right;">${fbFmtCurrency(Number(r.paid_amount || 0) + Number(r.advance_adjusted || 0))}</td>
            <td style="text-align:right; font-weight:700;">${fbFmtCurrency(r.balance_amount)}</td>
            <td><span class="fb-badge ${fbStatusBadgeClass(r.status)}">${escapeHtml(r.status)}</span></td>
            <td><span class="fb-badge ${r.is_simulation ? 'fb-badge-sim' : 'fb-badge-real'}">${escapeHtml(r.location_source || r.data_source || 'REAL')}</span></td>
            <td>
                ${r.record_type === 'FINAL_BILL'
                    ? `<button type="button" class="proc-search-btn" style="padding:2px 6px; font-size:10.5px;" onclick="openFinalBillWindow({ billIdOrNo: '${escapeHtml(r.ref_no)}' })">Open</button>`
                    : `<span style="color:#64748b; font-size:10.5px;">${escapeHtml(r.payment_mode || '-')}</span>`}
            </td>
        </tr>
    `).join('');
}

async function bsRunReport(elOrCtx) {
    const ctx = resolveContext(elOrCtx);
    if (!ctx) return;
    const qs = new URLSearchParams({
        report_type: ctx.get('repTypeSelect')?.value || 'daily_billing',
        from_date: ctx.get('repFromDate')?.value || '',
        to_date: ctx.get('repToDate')?.value || '',
        data_source: ctx.get('repDataSource')?.value || 'REAL'
    });
    const res = await fbApiFetch(`/api/billing/reports?${qs.toString()}`);
    if (!res.success) {
        showToast(res.message || 'Report generation failed.', 'error');
        return;
    }
    ctx.bsState.lastReport = res;
    const cols = res.columns || [];
    const rows = res.rows || [];
    const totals = res.totals || {};

    const sumBar = ctx.get('repSummaryTotals');
    if (sumBar) {
        const keys = Object.keys(totals);
        if (keys.length > 0) {
            sumBar.innerHTML = `<span class="fb-cat-chip" style="background:#dbeafe;"><strong>${escapeHtml(res.title)}</strong> (${rows.length} rows | ${escapeHtml(res.data_source)})</span>` +
                keys.map(k => `<span class="fb-cat-chip">${escapeHtml(k.replace(/_/g, ' ').toUpperCase())}: <strong>${String(k).includes('count') ? totals[k] : fbFmtCurrency(totals[k])}</strong></span>`).join('');
            sumBar.style.display = 'flex';
        } else {
            sumBar.style.display = 'none';
        }
    }

    const thead = ctx.get('repTableHead');
    const tbody = ctx.get('repTableBody');
    if (thead) {
        thead.innerHTML = `<tr>${cols.map(c => `<th>${escapeHtml(c.replace(/_/g, ' ').toUpperCase())}</th>`).join('')}</tr>`;
    }
    if (tbody) {
        if (rows.length === 0) {
            tbody.innerHTML = `<tr><td colspan="${Math.max(1, cols.length)}" style="text-align:center; padding:18px; color:#64748b;">No records found for this report filter (${escapeHtml(res.data_source)}).</td></tr>`;
        } else {
            tbody.innerHTML = rows.map(r => `<tr>${cols.map(c => {
                const v = r[c];
                const isAmt = /(amount|payable|due|collected|balance|adjusted|refunded|deposited)/.test(c) && v != null && v !== '';
                return `<td style="${isAmt ? 'text-align:right;' : ''}">${isAmt ? fbFmtCurrency(v) : escapeHtml(v != null ? String(v) : '-')}</td>`;
            }).join('')}</tr>`).join('');
        }
    }
}

function bsExportReportCsv(el) {
    const ctx = resolveContext(el);
    const rep = ctx?.bsState?.lastReport;
    if (!rep || !rep.columns || rep.rows.length === 0) {
        showToast('Generate a non-empty report before exporting CSV.', 'warning');
        return;
    }
    const escCsv = (val) => {
        const s = val == null ? '' : String(val);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [rep.columns.join(',')];
    for (const r of rep.rows) {
        lines.push(rep.columns.map(c => escCsv(r[c])).join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${rep.report_type}_${rep.data_source}_${getHospitalTodayIsoDate()}.csv`;
    a.click();
}

function bsPrintReport(el) {
    const ctx = resolveContext(el);
    const rep = ctx?.bsState?.lastReport;
    if (!rep) {
        showToast('Generate a report first.', 'warning');
        return;
    }
    const cols = rep.columns || [];
    const rows = rep.rows || [];
    const w = window.open('', '_blank', 'width=1020,height=740');
    if (!w) return;
    w.document.write(`<!DOCTYPE html><html><head><title>${escapeHtml(rep.title)}</title>
        <style>body{font-family:Cambria,serif;font-size:11.5px;padding:14px;}table{width:100%;border-collapse:collapse;}th,td{border:1px solid #94a3b8;padding:4px 6px;}th{background:#e2e8f0;}</style>
        </head><body><h2 style="margin:0;">MGU HOSPITAL — ${escapeHtml(rep.title)}</h2>
        <div style="margin:4px 0 10px; color:#475569;">Source Scope: <strong>${escapeHtml(rep.data_source)}</strong> | Records: ${rows.length}</div>
        <table><thead><tr>${cols.map(c => `<th>${escapeHtml(c.toUpperCase())}</th>`).join('')}</tr></thead>
        <tbody>${rows.map(r => `<tr>${cols.map(c => `<td>${escapeHtml(r[c] != null ? String(r[c]) : '-')}</td>`).join('')}</tr>`).join('')}</tbody></table>
        <script>window.onload=function(){window.print();};<\/script></body></html>`);
    w.document.close();
}
