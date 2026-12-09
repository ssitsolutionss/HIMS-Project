const { ensureFinalBillSchema } = require('../database/final_bill_schema');
const {
    LOCATION_REAL,
    LOCATION_DUMMY,
    getLocationLabel,
    getReqLocationId,
    isAllLocationMode,
    resolveWriteLocationId,
    sqlLocWhere,
    isSameLocationRecord
} = require('../middleware/location_helper');

/**
 * Registers Final Bill, Advance Deposit, Tax/Tariff Config, Unified Search,
 * and 15 Billing Reports routes onto the existing /api/billing router.
 */
function registerFinalBillRoutes(router, deps) {
    const { db, getNextBillNumber, billingMutex, getHospitalLocalDate } = deps;

    // -------------------------------------------------------------------------
    // Monetary (Paise-Safe) & Date Helpers
    // -------------------------------------------------------------------------
    const toPaise = (val) => {
        const n = Number(val);
        if (!Number.isFinite(n)) return 0;
        return Math.round(n * 100);
    };
    const fromPaise = (p) => Number((Math.round(Number(p) || 0) / 100).toFixed(2));
    const clamp = (val, min, max) => Math.max(min, Math.min(max, val));

    function getCurrentTimeStr() {
        const now = new Date();
        return [
            String(now.getHours()).padStart(2, '0'),
            String(now.getMinutes()).padStart(2, '0'),
            String(now.getSeconds()).padStart(2, '0')
        ].join(':');
    }

    function diffDaysInclusive(startStr, endStr) {
        if (!startStr) return 0;
        const s = new Date(startStr);
        const e = endStr ? new Date(endStr) : new Date();
        if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 1;
        const ms = Math.max(0, e.getTime() - s.getTime());
        return Math.max(1, Math.ceil(ms / (1000 * 60 * 60 * 24)));
    }

    // -------------------------------------------------------------------------
    // Role-Based Authorization Helpers (Phase 17)
    // -------------------------------------------------------------------------
    function getActor(req) {
        return (req.user && req.user.username) || (req.headers && req.headers['x-hims-username']) || 'ADMIN';
    }

    function hasBillingAccess(req) {
        if (!req.user) return false;
        const role = String(req.user.normalizedRole || '');
        return Boolean(
            req.user.isAdmin ||
            req.user.hasPermission('Billing') ||
            ['admin', 'administrator', 'billing', 'cashier', 'accountant', 'reception', 'management', 'mrd'].some(r => role.includes(r))
        );
    }

    function canSaveOrPay(req) {
        if (!hasBillingAccess(req)) return false;
        const role = String(req.user.normalizedRole || '');
        return Boolean(
            req.user.isAdmin ||
            req.user.hasAction('Save') ||
            ['admin', 'administrator', 'billing', 'cashier', 'accountant', 'receptionist'].some(r => role.includes(r))
        );
    }

    function canEditBill(req) {
        if (!hasBillingAccess(req)) return false;
        const role = String(req.user.normalizedRole || '');
        return Boolean(
            req.user.isAdmin ||
            req.user.hasAction('Edit') ||
            ['admin', 'administrator', 'billing', 'accountant', 'manager'].some(r => role.includes(r))
        );
    }

    function canApproveSensitive(req) {
        if (!req.user) return false;
        const role = String(req.user.normalizedRole || '');
        return Boolean(
            req.user.isAdmin ||
            req.user.hasAction('Approvals') ||
            req.user.hasPermission('Admin') ||
            ['admin', 'administrator', 'management', 'supervisor', 'manager', 'billing head'].some(r => role.includes(r))
        );
    }

    function canViewReports(req) {
        if (!req.user) return false;
        const role = String(req.user.normalizedRole || '');
        return Boolean(
            hasBillingAccess(req) ||
            req.user.hasPermission('MIS') ||
            ['admin', 'administrator', 'management', 'accountant'].some(r => role.includes(r))
        );
    }

    // -------------------------------------------------------------------------
    // Real vs Dummy Simulation Identification (Location 1 = REAL, Location 2 = DUMMY)
    // -------------------------------------------------------------------------
    function buildLocationSimContext(req, targetLocOverride = null) {
        const allMode = isAllLocationMode(req) && (targetLocOverride === null || targetLocOverride === undefined);
        const locId = resolveWriteLocationId(req, targetLocOverride);
        const isSim = locId === LOCATION_DUMMY ? 1 : 0;
        return {
            location_id: locId,
            is_all_locations: allMode,
            is_simulation: allMode ? 0 : isSim,
            data_source: allMode ? 'ALL' : (isSim ? 'SIMULATION' : 'REAL'),
            location_label: allMode ? 'ALL LOCATIONS (L1 + L2)' : getLocationLabel(locId)
        };
    }

    function resolveBillingQueryScope(req, requestedDataSource) {
        const reqLocId = getReqLocationId(req);
        const raw = String((req.query && req.query.location_scope) || requestedDataSource || '').trim().toUpperCase();
        const isSuper = Boolean(req.user && req.user.canViewAllLocations);

        if (!isSuper) {
            return {
                effectiveScope: reqLocId === LOCATION_DUMMY ? 'DUMMY' : 'REAL',
                locationId: reqLocId,
                dataSourceLabel: reqLocId === LOCATION_DUMMY ? 'SIMULATION' : 'REAL'
            };
        }

        if (raw === 'ALL') {
            return { effectiveScope: 'ALL', locationId: null, dataSourceLabel: 'ALL' };
        }
        if (raw === 'SIMULATION' || raw === 'DUMMY' || raw === '2') {
            return { effectiveScope: 'DUMMY', locationId: LOCATION_DUMMY, dataSourceLabel: 'SIMULATION' };
        }
        if (raw === 'REAL' || raw === '1') {
            return { effectiveScope: 'REAL', locationId: LOCATION_REAL, dataSourceLabel: 'REAL' };
        }
        if (isAllLocationMode(req)) {
            return { effectiveScope: 'ALL', locationId: null, dataSourceLabel: 'ALL' };
        }
        return {
            effectiveScope: reqLocId === LOCATION_DUMMY ? 'DUMMY' : 'REAL',
            locationId: reqLocId,
            dataSourceLabel: reqLocId === LOCATION_DUMMY ? 'SIMULATION' : 'REAL'
        };
    }

    function locClause(scopeInfo, alias = '') {
        const col = alias ? `${alias}.location_id` : 'location_id';
        if (!scopeInfo || scopeInfo.effectiveScope === 'ALL') return { sql: '', params: [] };
        return { sql: ` AND ${col} = ?`, params: [scopeInfo.locationId] };
    }

    function locLabelExpr(alias = '') {
        const col = alias ? `${alias}.location_id` : 'location_id';
        return `CASE WHEN ${col} = 2 THEN 'Location 2 (DUMMY)' WHEN ${col} = 1 THEN 'Location 1 (REAL)' ELSE 'Unassigned' END`;
    }

    async function detectEncounterSimulation(d, { uhid, ipd, opd, patient, locationId = null }) {
        const effLocId = Number(
            locationId ??
            (ipd && ipd.location_id) ??
            (opd && opd.location_id) ??
            (patient && patient.location_id) ??
            LOCATION_REAL
        );
        const isSim = effLocId === LOCATION_DUMMY ? 1 : 0;
        return {
            location_id: effLocId,
            is_simulation: isSim,
            data_source: isSim ? 'SIMULATION' : 'REAL',
            location_label: getLocationLabel(effLocId)
        };
    }

    // -------------------------------------------------------------------------
    // Audit Trail Logger (Phase 17)
    // -------------------------------------------------------------------------
    async function writeBillingAudit(d, { username, action, entity_type, entity_id, reference_no, details, old_values, new_values, is_simulation, location_id = null }) {
        const effLocId = Number(location_id ?? (is_simulation ? LOCATION_DUMMY : LOCATION_REAL));
        await d.run(`
            INSERT INTO billing_audit_logs (
                username, action, entity_type, entity_id, reference_no, details, old_values, new_values, is_simulation, location_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
            username || 'SYSTEM',
            action,
            entity_type || 'FINAL_BILL',
            entity_id != null ? String(entity_id) : null,
            reference_no || null,
            details || '',
            old_values ? (typeof old_values === 'string' ? old_values : JSON.stringify(old_values)) : null,
            new_values ? (typeof new_values === 'string' ? new_values : JSON.stringify(new_values)) : null,
            effLocId === LOCATION_DUMMY ? 1 : (is_simulation ? 1 : 0),
            effLocId
        ]);
    }

    // -------------------------------------------------------------------------
    // Category Normalization & Tax Map Helpers
    // -------------------------------------------------------------------------
    function normalizeChargeCategory(rawCat, rawSub = '') {
        const c = String(rawCat || '').toLowerCase();
        const s = String(rawSub || '').toLowerCase();
        if (c.includes('reg')) return 'Registration';
        if (c.includes('consult') || c.includes('doctor') || c.includes('visit')) return 'Consultation';
        if (c.includes('radiol') || s.includes('x-ray') || s.includes('xray') || s.includes('usg') || s.includes('ultrasound') || s.includes('ct') || s.includes('mri') || s.includes('scan')) return 'Radiology';
        if (c.includes('lab') || c.includes('path') || c.includes('invest') || c.includes('cardio')) return 'Laboratory';
        if (c.includes('pharm') || c.includes('med')) return 'Pharmacy';
        if (c.includes('room') || c.includes('bed') || c.includes('ward') || c.includes('accomm')) return 'Room';
        if (c.includes('nurs')) return 'Nursing';
        if (c === 'ot' || c.includes('operat') || c.includes('surg') || c.includes('anaesth') || c.includes('theatre')) return 'OT';
        if (c.includes('proc')) return 'Procedure';
        return 'Other';
    }

    async function loadTaxConfigMap(d) {
        const rows = await d.all(`SELECT * FROM billing_tax_config WHERE is_active = 1`);
        const map = new Map();
        for (const r of rows) {
            map.set(r.charge_category, {
                tax_name: r.tax_name,
                gst_rate: Number(r.gst_rate || 0),
                cgst_rate: Number(r.cgst_rate || 0),
                sgst_rate: Number(r.sgst_rate || 0)
            });
        }
        return map;
    }

    // -------------------------------------------------------------------------
    // Backend Paise-Safe Calculation Engine (Phase 6)
    // -------------------------------------------------------------------------
    function computeFinalBillTotals({
        items = [],
        billDiscountType = 'AMOUNT',
        billDiscountValue = 0,
        taxConfigMap = new Map(),
        previousPaymentsPaiseOverride = null,
        advanceAdjustedPaise = 0,
        directPaidPaise = 0,
        refundAmountPaise = 0
    }) {
        const computedItems = [];
        const categoryPaise = {
            Registration: 0,
            Consultation: 0,
            Procedure: 0,
            Laboratory: 0,
            Radiology: 0,
            Pharmacy: 0,
            Room: 0,
            Nursing: 0,
            OT: 0,
            Other: 0
        };

        let grossPaise = 0;
        let totalItemDiscountPaise = 0;
        let totalPrevPaidFromItemsPaise = 0;

        const activeRawItems = items.filter(it => !Number(it.is_cancelled));

        for (const raw of activeRawItems) {
            const cat = normalizeChargeCategory(raw.charge_category || raw.category, raw.sub_category || '');
            const qty = Number(raw.quantity) > 0 ? Number(raw.quantity) : 1;
            const ratePaise = toPaise(raw.rate || 0);
            const itemGrossPaise = raw.gross_amount != null && Number(raw.gross_amount) > 0 && raw.preserve_gross
                ? toPaise(raw.gross_amount)
                : Math.round(ratePaise * qty);

            const dType = String(raw.discount_type || 'AMOUNT').toUpperCase() === 'PERCENT' ? 'PERCENT' : 'AMOUNT';
            let dPct = clamp(Number(raw.discount_percent || 0), 0, 100);
            let itemDiscPaise = 0;

            if (dType === 'PERCENT') {
                itemDiscPaise = clamp(Math.round(itemGrossPaise * (dPct / 100)), 0, itemGrossPaise);
            } else {
                itemDiscPaise = clamp(toPaise(raw.discount_amount || 0), 0, itemGrossPaise);
                dPct = itemGrossPaise > 0 ? Number(((itemDiscPaise / itemGrossPaise) * 100).toFixed(2)) : 0;
            }

            const afterItemDiscPaise = Math.max(0, itemGrossPaise - itemDiscPaise);
            const cfgTax = taxConfigMap.get(cat);
            const resolvedTaxRate = raw.tax_rate != null && Number(raw.tax_rate) >= 0
                ? Number(raw.tax_rate)
                : (cfgTax ? Number(cfgTax.gst_rate || 0) : 0);

            const prevPaidPaise = clamp(toPaise(raw.previous_paid || 0), 0, itemGrossPaise);

            categoryPaise[cat] = (categoryPaise[cat] || 0) + itemGrossPaise;
            grossPaise += itemGrossPaise;
            totalItemDiscountPaise += itemDiscPaise;
            totalPrevPaidFromItemsPaise += prevPaidPaise;

            computedItems.push({
                ...raw,
                charge_category: cat,
                quantity: qty,
                rate: fromPaise(ratePaise),
                gross_paise: itemGrossPaise,
                discount_type: dType,
                discount_percent: dPct,
                discount_paise: itemDiscPaise,
                after_item_disc_paise: afterItemDiscPaise,
                tax_rate: resolvedTaxRate,
                prev_paid_paise: prevPaidPaise
            });
        }

        const afterItemDiscTotalPaise = Math.max(0, grossPaise - totalItemDiscountPaise);
        const normBillDiscType = String(billDiscountType || 'AMOUNT').toUpperCase() === 'PERCENT' ? 'PERCENT' : 'AMOUNT';
        let billDiscPct = 0;
        let extraBillDiscPaise = 0;
        if (normBillDiscType === 'PERCENT') {
            billDiscPct = clamp(Number(billDiscountValue || 0), 0, 100);
            extraBillDiscPaise = clamp(Math.round(afterItemDiscTotalPaise * (billDiscPct / 100)), 0, afterItemDiscTotalPaise);
        } else {
            extraBillDiscPaise = clamp(toPaise(billDiscountValue || 0), 0, afterItemDiscTotalPaise);
            billDiscPct = afterItemDiscTotalPaise > 0 ? Number(((extraBillDiscPaise / afterItemDiscTotalPaise) * 100).toFixed(2)) : 0;
        }

        // Distribute extra bill-level discount proportionally across lines only for consistent taxable/tax calculation
        let allocatedExtraPaise = 0;
        let totalTaxablePaise = 0;
        let totalTaxPaise = 0;

        for (let i = 0; i < computedItems.length; i++) {
            const it = computedItems[i];
            let lineExtraDisc = 0;
            if (extraBillDiscPaise > 0 && afterItemDiscTotalPaise > 0) {
                if (i === computedItems.length - 1) {
                    lineExtraDisc = Math.max(0, extraBillDiscPaise - allocatedExtraPaise);
                } else {
                    lineExtraDisc = Math.round((it.after_item_disc_paise / afterItemDiscTotalPaise) * extraBillDiscPaise);
                    allocatedExtraPaise += lineExtraDisc;
                }
            }
            const taxablePaise = Math.max(0, it.after_item_disc_paise - lineExtraDisc);
            let taxPaise = 0;
            if (it.preserve_exact_tax && it.exact_tax_paise != null && extraBillDiscPaise === 0 && it.discount_paise === 0) {
                taxPaise = Math.max(0, it.exact_tax_paise);
            } else {
                taxPaise = Math.round(taxablePaise * (it.tax_rate / 100));
            }
            const netPaise = taxablePaise + taxPaise;

            it.gross_amount = fromPaise(it.gross_paise);
            it.discount_amount = fromPaise(it.discount_paise);
            it.taxable_amount = fromPaise(taxablePaise);
            it.tax_amount = fromPaise(taxPaise);
            it.net_amount = fromPaise(netPaise);
            it.total_amount = it.net_amount;
            it.previous_paid = fromPaise(it.prev_paid_paise);

            totalTaxablePaise += taxablePaise;
            totalTaxPaise += taxPaise;
        }

        const totalDiscountPaise = totalItemDiscountPaise + extraBillDiscPaise;
        const cgstPaise = Math.floor(totalTaxPaise / 2);
        const sgstPaise = totalTaxPaise - cgstPaise;
        const netPayablePaise = totalTaxablePaise + totalTaxPaise;

        const prevPaidPaise = previousPaymentsPaiseOverride != null
            ? Math.max(0, previousPaymentsPaiseOverride)
            : totalPrevPaidFromItemsPaise;

        const netCollectedPaise = Math.max(0, directPaidPaise - refundAmountPaise);
        const totalSettledPaise = prevPaidPaise + Math.max(0, advanceAdjustedPaise) + netCollectedPaise;
        const balancePaise = Math.max(0, netPayablePaise - totalSettledPaise);

        return {
            items: computedItems,
            categories: {
                registration_charges: fromPaise(categoryPaise.Registration),
                consultation_charges: fromPaise(categoryPaise.Consultation),
                procedure_charges: fromPaise(categoryPaise.Procedure),
                investigation_charges: fromPaise(categoryPaise.Laboratory),
                radiology_charges: fromPaise(categoryPaise.Radiology),
                medicine_charges: fromPaise(categoryPaise.Pharmacy),
                room_charges: fromPaise(categoryPaise.Room),
                nursing_charges: fromPaise(categoryPaise.Nursing),
                operation_charges: fromPaise(categoryPaise.OT),
                miscellaneous_charges: fromPaise(categoryPaise.Other)
            },
            summary: {
                gross_amount: fromPaise(grossPaise),
                item_discount_amount: fromPaise(totalItemDiscountPaise),
                bill_discount_type: normBillDiscType,
                bill_discount_percent: billDiscPct,
                bill_discount_amount: fromPaise(extraBillDiscPaise),
                discount_amount: fromPaise(totalDiscountPaise),
                taxable_amount: fromPaise(totalTaxablePaise),
                cgst_amount: fromPaise(cgstPaise),
                sgst_amount: fromPaise(sgstPaise),
                igst_amount: 0,
                tax_amount: fromPaise(totalTaxPaise),
                net_payable: fromPaise(netPayablePaise),
                previous_payments: fromPaise(prevPaidPaise),
                advance_adjusted: fromPaise(advanceAdjustedPaise),
                paid_amount: fromPaise(directPaidPaise),
                refund_amount: fromPaise(refundAmountPaise),
                balance_amount: fromPaise(balancePaise),
                _paise: {
                    grossPaise,
                    totalDiscountPaise,
                    taxablePaise: totalTaxablePaise,
                    taxPaise: totalTaxPaise,
                    netPayablePaise,
                    prevPaidPaise,
                    advanceAdjustedPaise,
                    directPaidPaise,
                    refundAmountPaise,
                    balancePaise
                }
            }
        };
    }

    function deriveBillStatus({ currentStatus, isFinalized, summary }) {
        if (currentStatus === 'Cancelled') return 'Cancelled';
        const { netPayablePaise, balancePaise, prevPaidPaise, advanceAdjustedPaise, directPaidPaise, refundAmountPaise } = summary._paise;
        const netCollected = Math.max(0, directPaidPaise - refundAmountPaise);
        if (refundAmountPaise > 0 && netCollected === 0 && advanceAdjustedPaise === 0) {
            return 'Refunded';
        }
        if (!isFinalized && currentStatus === 'Draft' && directPaidPaise === 0 && advanceAdjustedPaise === 0) {
            return 'Draft';
        }
        if (balancePaise <= 0 && (netPayablePaise === 0 || (prevPaidPaise + advanceAdjustedPaise + netCollected) >= netPayablePaise)) {
            return 'Paid';
        }
        if ((netCollected + advanceAdjustedPaise + prevPaidPaise) > 0) {
            return 'Partially Paid';
        }
        if (currentStatus === 'Outstanding') return 'Outstanding';
        return 'Generated';
    }

    // -------------------------------------------------------------------------
    // Central Multi-Module Charge Collector (Phases 3, 4, 5, 11)
    // -------------------------------------------------------------------------
    async function collectPatientContextData(d, { uhid, opd_number, ipd_number, exclude_bill_id = null, location_id = null }) {
        let resolvedUhid = uhid ? String(uhid).trim() : '';
        let targetIpdNo = ipd_number ? String(ipd_number).trim() : '';
        let targetOpdNo = opd_number ? String(opd_number).trim() : '';
        const effLocId = location_id != null ? Number(location_id) : null;
        const locArg = effLocId != null ? [effLocId] : [];
        const locSqlPlain = effLocId != null ? ' AND location_id = ?' : '';

        if (!resolvedUhid && targetIpdNo) {
            const adm = await d.get(`SELECT uhid FROM ipd_admissions WHERE ipd_number = ? COLLATE NOCASE${locSqlPlain}`, [targetIpdNo, ...locArg]);
            if (adm) resolvedUhid = adm.uhid;
        }
        if (!resolvedUhid && targetOpdNo) {
            const vis = await d.get(`SELECT uhid FROM opd_visits WHERE opd_number = ? COLLATE NOCASE${locSqlPlain}`, [targetOpdNo, ...locArg]);
            if (vis) resolvedUhid = vis.uhid;
        }
        if (!resolvedUhid) return null;

        const patient = await d.get(`SELECT * FROM patients WHERE uhid = ? COLLATE NOCASE${locSqlPlain}`, [resolvedUhid, ...locArg]);
        if (!patient) return null;
        resolvedUhid = patient.uhid;
        const scopedLocId = effLocId ?? patient.location_id ?? LOCATION_REAL;
        const scopedLocArg = [scopedLocId];

        const ipdAdmissions = await d.all(`
            SELECT a.*, dpt.name AS department_name, doc.name AS doctor_name,
                   dis.discharge_date AS actual_discharge_date, dis.discharge_time AS actual_discharge_time,
                   dis.discharge_status, dis.final_diagnosis
            FROM ipd_admissions a
            LEFT JOIN departments dpt ON a.department_id = dpt.id
            LEFT JOIN doctors doc ON a.doctor_id = doc.id
            LEFT JOIN ipd_discharges dis ON dis.ipd_number = a.ipd_number
            WHERE a.uhid = ? AND a.location_id = ?
            ORDER BY a.admission_date DESC, a.rowid DESC
        `, [resolvedUhid, ...scopedLocArg]);

        const opdVisits = await d.all(`
            SELECT v.*, dpt.name AS department_name, doc.name AS doctor_name
            FROM opd_visits v
            LEFT JOIN departments dpt ON v.department_id = dpt.id
            LEFT JOIN doctors doc ON v.doctor_id = doc.id
            WHERE v.uhid = ? AND v.location_id = ?
            ORDER BY v.visit_date DESC, v.created_at DESC
        `, [resolvedUhid, ...scopedLocArg]);

        let activeIpd = null;
        let activeOpd = null;

        if (targetIpdNo) {
            activeIpd = ipdAdmissions.find(a => String(a.ipd_number).toUpperCase() === targetIpdNo.toUpperCase()) || null;
        } else if (targetOpdNo) {
            activeOpd = opdVisits.find(v => String(v.opd_number).toUpperCase() === targetOpdNo.toUpperCase()) || null;
        } else {
            activeIpd = ipdAdmissions.find(a => a.status === 'Admitted') || ipdAdmissions[0] || null;
            activeOpd = opdVisits[0] || null;
        }

        const encounterType = activeIpd ? 'IPD' : 'OPD';
        if (activeIpd && !activeOpd && opdVisits.length > 0) {
            activeOpd = opdVisits[0];
        }

        const simCtx = await detectEncounterSimulation(d, {
            uhid: resolvedUhid,
            ipd: activeIpd,
            opd: activeOpd,
            patient,
            locationId: scopedLocId
        });

        // Existing Final Bills for this patient
        const existingFinalBills = await d.all(`
            SELECT id, bill_no, bill_date, bill_time, patient_from, ipd_number, opd_number,
                   gross_amount, discount_amount, tax_amount, net_payable, advance_adjusted,
                   paid_amount, refund_amount, balance_amount, status, is_simulation, data_source, location_id
            FROM billing_final_bills
            WHERE uhid = ? AND location_id = ?
            ORDER BY id DESC
        `, [resolvedUhid, ...scopedLocArg]);

        // Map already-billed active source keys (database-level dedup + exclude draft currently being edited if provided)
        const billedRows = await d.all(`
            SELECT dtl.source_table, dtl.source_record_id, dtl.bill_id, fb.bill_no, fb.status AS bill_status
            FROM billing_final_bill_details dtl
            JOIN billing_final_bills fb ON dtl.bill_id = fb.id
            WHERE dtl.is_cancelled = 0 AND fb.status != 'Cancelled' AND fb.location_id = ?
              AND dtl.source_table IS NOT NULL AND dtl.source_record_id IS NOT NULL
        `, scopedLocArg);
        const alreadyBilledMap = new Map();
        for (const r of billedRows) {
            if (exclude_bill_id && Number(r.bill_id) === Number(exclude_bill_id)) continue;
            alreadyBilledMap.set(`${r.source_table}:${r.source_record_id}`, r);
        }

        const taxConfigMap = await loadTaxConfigMap(d);
        const tariffRows = await d.all(`SELECT * FROM billing_tariff_config WHERE is_active = 1`);

        const eligibleItems = [];
        const settledReferenceItems = [];
        const blockedAlreadyBilled = [];

        const pushSourceItem = (item) => {
            const key = item.source_table && item.source_record_id ? `${item.source_table}:${item.source_record_id}` : null;
            if (key && alreadyBilledMap.has(key)) {
                const holder = alreadyBilledMap.get(key);
                blockedAlreadyBilled.push({
                    ...item,
                    billed_in_bill_no: holder.bill_no,
                    billed_in_bill_status: holder.bill_status
                });
                return;
            }
            const cfg = taxConfigMap.get(item.charge_category);
            if (item.tax_rate == null) {
                item.tax_rate = cfg ? Number(cfg.gst_rate || 0) : 0;
            }
            eligibleItems.push(item);
        };

        // ---------------------------------------------------------------------
        // A. OPD MODULE (Registration Fee, OPD Patient Services, Consultations)
        // ---------------------------------------------------------------------
        const scopedOpdNos = activeOpd ? [activeOpd.opd_number] : opdVisits.map(v => v.opd_number);
        const opdToInspect = encounterType === 'OPD'
            ? (activeOpd ? [activeOpd] : [])
            : []; // In IPD mode we scope primarily to the IPD stay, plus unbilled OPD same-day linked orders if needed

        for (const v of opdToInspect) {
            const regFee = Number(v.registration_fee || 0);
            if (regFee > 0) {
                const pm = String(v.payment_mode || '').trim();
                const isPaidAtOpd = Boolean(pm) && !['unpaid', 'pending', 'credit', 'due'].includes(pm.toLowerCase());
                if (isPaidAtOpd) {
                    settledReferenceItems.push({
                        source_module: 'OPD',
                        source_table: 'opd_visits',
                        source_record_id: String(v.opd_number),
                        service_date: v.visit_date,
                        department_name: v.department_name || 'OPD',
                        item_code: v.opd_number,
                        item_name: `OPD Registration Fee (${v.opd_number})`,
                        gross_amount: regFee,
                        paid_amount: regFee,
                        status: `Paid (${pm})`
                    });
                } else {
                    pushSourceItem({
                        charge_category: 'Registration',
                        source_module: 'OPD',
                        source_table: 'opd_visits',
                        source_record_id: String(v.opd_number),
                        service_date: v.visit_date,
                        department_name: v.department_name || 'OPD',
                        item_code: v.opd_number,
                        item_name: `OPD Registration Charges (${v.opd_number})`,
                        quantity: 1,
                        rate: regFee,
                        previous_paid: 0,
                        billing_status: 'Unbilled'
                    });
                }
            }
        }

        // OPD Patient Services
        if (opdToInspect.length > 0 && activeOpd) {
            const opdSvcRows = await d.all(`
                SELECT * FROM opd_patient_services
                WHERE uhid = ? AND opd_number = ? AND location_id = ? AND COALESCE(status, '') != 'Cancelled'
                ORDER BY service_date ASC, id ASC
            `, [resolvedUhid, activeOpd.opd_number, ...scopedLocArg]);

            for (const sv of opdSvcRows) {
                const amt = Number(sv.amount || 0);
                const paid = Number(sv.paid_amount || 0);
                const statusLower = String(sv.status || '').toLowerCase();
                if (statusLower === 'paid' || statusLower === 'billed' || (amt > 0 && paid >= amt - 0.01)) {
                    settledReferenceItems.push({
                        source_module: 'OPD',
                        source_table: 'opd_patient_services',
                        source_record_id: String(sv.id),
                        service_date: sv.service_date,
                        department_name: activeOpd.department_name || 'OPD',
                        item_code: `OPD-SVC-${sv.id}`,
                        item_name: sv.service_name,
                        gross_amount: amt,
                        paid_amount: paid || amt,
                        status: sv.status || 'Paid'
                    });
                } else if (amt > 0) {
                    pushSourceItem({
                        charge_category: normalizeChargeCategory(sv.service_type, sv.service_name),
                        source_module: 'OPD',
                        source_table: 'opd_patient_services',
                        source_record_id: String(sv.id),
                        service_date: sv.service_date,
                        department_name: activeOpd.department_name || 'OPD',
                        item_code: `OPD-SVC-${sv.id}`,
                        item_name: sv.service_name,
                        quantity: 1,
                        rate: amt,
                        previous_paid: paid,
                        billing_status: paid > 0 ? 'Partially Paid' : 'Unbilled'
                    });
                }
            }
        }

        // Doctor Consultations (apply rate ONLY if admin configured Consultation tariff; never hardcode)
        const consultRows = activeIpd
            ? await d.all(`SELECT * FROM doctor_consultations WHERE uhid = ? AND ipd_number = ? AND location_id = ? AND status != 'Draft' ORDER BY id ASC`, [resolvedUhid, activeIpd.ipd_number, ...scopedLocArg])
            : (activeOpd ? await d.all(`SELECT * FROM doctor_consultations WHERE uhid = ? AND opd_number = ? AND location_id = ? AND status != 'Draft' ORDER BY id ASC`, [resolvedUhid, activeOpd.opd_number, ...scopedLocArg]) : []);
        const consultTariff = tariffRows.find(t => t.charge_category === 'Consultation' && Number(t.default_rate) > 0);
        if (consultTariff && consultRows.length > 0) {
            for (const c of consultRows) {
                pushSourceItem({
                    charge_category: 'Consultation',
                    source_module: c.patient_type || encounterType,
                    source_table: 'doctor_consultations',
                    source_record_id: String(c.id),
                    service_date: c.consultation_date,
                    department_name: c.department_name || 'Consultation',
                    item_code: c.consultation_no,
                    item_name: `Doctor Consultation — ${c.doctor_name} (${c.consultation_no})`,
                    quantity: 1,
                    rate: Number(consultTariff.default_rate),
                    tax_rate: Number(consultTariff.tax_rate || 0),
                    previous_paid: 0,
                    billing_status: 'Unbilled'
                });
            }
        }

        // ---------------------------------------------------------------------
        // B. IPD MODULE (Bed Occupancy History + IPD Services)
        // ---------------------------------------------------------------------
        const bedOccupancyHistory = [];
        if (activeIpd) {
            const transfers = await d.all(`
                SELECT t.*, d_new.name AS new_dept_name
                FROM ipd_transfer_history t
                LEFT JOIN departments d_new ON t.new_department_id = d_new.id
                WHERE t.ipd_number = ? AND COALESCE(t.location_id, ?) = ?
                ORDER BY t.transfer_date ASC, t.id ASC
            `, [activeIpd.ipd_number, scopedLocId, scopedLocId]);

            const finalEndDate = activeIpd.actual_discharge_date || activeIpd.discharge_date || getHospitalLocalDate();
            if (transfers.length === 0) {
                const days = diffDaysInclusive(activeIpd.admission_date, finalEndDate);
                bedOccupancyHistory.push({
                    ward: activeIpd.ward || 'General Ward',
                    bed_number: activeIpd.bed_number || '-',
                    department_name: activeIpd.department_name || '-',
                    from_date: String(activeIpd.admission_date || '').slice(0, 10),
                    to_date: String(finalEndDate || '').slice(0, 10),
                    days
                });
            } else {
                let segStart = activeIpd.admission_date;
                let curWard = transfers[0].old_ward || activeIpd.ward || 'Ward';
                let curBed = transfers[0].old_bed_number || activeIpd.bed_number || '-';
                let curDept = activeIpd.department_name || '-';
                for (const tr of transfers) {
                    const trDate = tr.transfer_date;
                    bedOccupancyHistory.push({
                        ward: curWard,
                        bed_number: curBed,
                        department_name: curDept,
                        from_date: String(segStart || '').slice(0, 10),
                        to_date: String(trDate || '').slice(0, 10),
                        days: diffDaysInclusive(segStart, trDate)
                    });
                    segStart = trDate;
                    curWard = tr.new_ward || curWard;
                    curBed = tr.new_bed_number || curBed;
                    curDept = tr.new_dept_name || curDept;
                }
                bedOccupancyHistory.push({
                    ward: curWard,
                    bed_number: curBed,
                    department_name: curDept,
                    from_date: String(segStart || '').slice(0, 10),
                    to_date: String(finalEndDate || '').slice(0, 10),
                    days: diffDaysInclusive(segStart, finalEndDate)
                });
            }

            // Apply configured Room / Nursing bed tariffs ONLY if defined in billing_tariff_config
            const roomTariffs = tariffRows.filter(t => t.charge_category === 'Room' && Number(t.default_rate) > 0);
            const nursingTariff = tariffRows.find(t => t.charge_category === 'Nursing' && Number(t.default_rate) > 0);
            bedOccupancyHistory.forEach((seg, idx) => {
                const matchedRoom = roomTariffs.find(t =>
                    String(seg.ward).toLowerCase().includes(String(t.service_name).toLowerCase()) ||
                    String(t.service_name).toLowerCase().includes(String(seg.ward).toLowerCase())
                ) || roomTariffs[0];

                if (matchedRoom) {
                    pushSourceItem({
                        charge_category: 'Room',
                        source_module: 'IPD',
                        source_table: 'ipd_admissions_bed',
                        source_record_id: `${activeIpd.ipd_number}:ROOM:${idx + 1}`,
                        service_date: seg.from_date,
                        department_name: seg.department_name || activeIpd.department_name || 'IPD',
                        item_code: matchedRoom.service_code,
                        item_name: `Bed / Room Charges — ${seg.ward} (${seg.bed_number}) [${seg.days} Day(s)]`,
                        quantity: seg.days,
                        rate: Number(matchedRoom.default_rate),
                        tax_rate: Number(matchedRoom.tax_rate || 0),
                        previous_paid: 0,
                        billing_status: 'Unbilled'
                    });
                }
                if (nursingTariff) {
                    pushSourceItem({
                        charge_category: 'Nursing',
                        source_module: 'IPD',
                        source_table: 'ipd_admissions_nursing',
                        source_record_id: `${activeIpd.ipd_number}:NURSING:${idx + 1}`,
                        service_date: seg.from_date,
                        department_name: seg.department_name || activeIpd.department_name || 'IPD',
                        item_code: nursingTariff.service_code,
                        item_name: `IPD Nursing Care Charges (${seg.ward}) [${seg.days} Day(s)]`,
                        quantity: seg.days,
                        rate: Number(nursingTariff.default_rate),
                        tax_rate: Number(nursingTariff.tax_rate || 0),
                        previous_paid: 0,
                        billing_status: 'Unbilled'
                    });
                }
            });

            // IPD Patient Services (with strict deduplication against pharmacy_sales mirror rows!)
            const ipdSvcRows = await d.all(`
                SELECT * FROM ipd_patient_services
                WHERE ipd_number = ? AND uhid = ? AND location_id = ? AND COALESCE(status, '') != 'Cancelled'
                ORDER BY service_date ASC, id ASC
            `, [activeIpd.ipd_number, resolvedUhid, ...scopedLocArg]);

            for (const sv of ipdSvcRows) {
                const svType = String(sv.service_type || '').toLowerCase();
                const svName = String(sv.service_name || '');
                // Skip Pharmacy mirror postings when authoritative pharmacy_sales row exists
                if (svType === 'pharmacy' && svName.startsWith('Pharmacy Medicine Bill #')) {
                    const invNo = svName.replace('Pharmacy Medicine Bill #', '').trim();
                    const phExists = await d.get(`SELECT id FROM pharmacy_sales WHERE invoice_number = ? AND location_id = ?`, [invNo, ...scopedLocArg]);
                    if (phExists) continue;
                }

                const gross = Number(sv.amount || 0);
                const disc = Number(sv.discount || 0);
                const netAfterDisc = Math.max(0, gross - disc);
                const paid = Number(sv.paid_amount || 0);
                const statusLower = String(sv.status || '').toLowerCase();

                if (statusLower === 'paid' || (netAfterDisc > 0 && paid >= netAfterDisc - 0.01)) {
                    settledReferenceItems.push({
                        source_module: 'IPD',
                        source_table: 'ipd_patient_services',
                        source_record_id: String(sv.id),
                        service_date: sv.service_date,
                        department_name: activeIpd.department_name || 'IPD',
                        item_code: `IPD-SVC-${sv.id}`,
                        item_name: sv.service_name,
                        gross_amount: gross,
                        paid_amount: paid || netAfterDisc,
                        status: sv.status || 'Paid'
                    });
                } else if (gross > 0) {
                    const cat = normalizeChargeCategory(sv.service_type, sv.service_name);
                    pushSourceItem({
                        charge_category: cat,
                        source_module: 'IPD',
                        source_table: 'ipd_patient_services',
                        source_record_id: String(sv.id),
                        service_date: sv.service_date,
                        department_name: activeIpd.department_name || 'IPD',
                        item_code: `IPD-SVC-${sv.id}`,
                        item_name: sv.service_name,
                        quantity: 1,
                        rate: gross,
                        discount_type: 'AMOUNT',
                        discount_amount: disc,
                        previous_paid: paid,
                        billing_status: paid > 0 ? 'Partially Paid' : 'Unbilled'
                    });
                }
            }
        }

        // ---------------------------------------------------------------------
        // C, D, G. DOCTOR TEST ORDERS (Pending Billing only -> Lab, Radiology, Procedure)
        // ---------------------------------------------------------------------
        const orderQuery = activeIpd
            ? `SELECT oi.*, o.order_number, o.encounter_type, o.order_date, o.department_name, im.sub_category, im.standard_rate
               FROM doctor_test_order_items oi
               JOIN doctor_test_orders o ON oi.order_id = o.id
               LEFT JOIN investigation_master im ON oi.test_id = im.id
               WHERE o.uhid = ? AND (o.ipd_number = ? OR o.ipd_number IS NULL)
                 AND COALESCE(o.location_id, ?) = ?
                 AND o.status != 'Cancelled' AND oi.billing_status = 'Pending Billing'
               ORDER BY o.order_date ASC, oi.id ASC`
            : `SELECT oi.*, o.order_number, o.encounter_type, o.order_date, o.department_name, im.sub_category, im.standard_rate
               FROM doctor_test_order_items oi
               JOIN doctor_test_orders o ON oi.order_id = o.id
               LEFT JOIN investigation_master im ON oi.test_id = im.id
               WHERE o.uhid = ? ${activeOpd ? 'AND (o.opd_number = ? OR o.opd_number IS NULL)' : ''}
                 AND COALESCE(o.location_id, ?) = ?
                 AND o.status != 'Cancelled' AND oi.billing_status = 'Pending Billing'
               ORDER BY o.order_date ASC, oi.id ASC`;
        const orderParams = activeIpd
            ? [resolvedUhid, activeIpd.ipd_number, scopedLocId, scopedLocId]
            : (activeOpd ? [resolvedUhid, activeOpd.opd_number, scopedLocId, scopedLocId] : [resolvedUhid, scopedLocId, scopedLocId]);
        const pendingOrders = await d.all(orderQuery, orderParams);

        for (const oi of pendingOrders) {
            const cat = normalizeChargeCategory(oi.category, oi.sub_category || oi.test_name);
            const rateVal = Number(oi.rate) > 0 ? Number(oi.rate) : (Number(oi.standard_rate) || 0);
            if (rateVal <= 0) continue;
            pushSourceItem({
                charge_category: cat,
                source_module: cat === 'Radiology' ? 'Radiology' : (cat === 'Procedure' ? 'Procedure' : 'Laboratory'),
                source_table: 'doctor_test_order_items',
                source_record_id: String(oi.id),
                service_date: oi.order_date,
                department_name: oi.department_name || cat,
                item_code: oi.test_code,
                item_name: `${oi.test_name} (Order #${oi.order_number})`,
                quantity: 1,
                rate: rateVal,
                previous_paid: 0,
                billing_status: 'Pending Billing'
            });
        }

        // ---------------------------------------------------------------------
        // Investigation Receipts (billing_investigation_receipts & investigation_bills)
        // ---------------------------------------------------------------------
        const invReceipts = await d.all(`
            SELECT * FROM billing_investigation_receipts
            WHERE uhid = ? AND location_id = ? AND status NOT IN ('Cancelled', 'Refunded')
              ${activeIpd ? 'AND (ipd_number = ? OR registration_no = ? OR COALESCE(patient_from,\'\') = \'IPD\')' : ''}
            ORDER BY receipt_date ASC, id ASC
        `, activeIpd ? [resolvedUhid, scopedLocId, activeIpd.ipd_number, activeIpd.ipd_number] : [resolvedUhid, scopedLocId]);

        for (const r of invReceipts) {
            const details = await d.all(`SELECT * FROM billing_investigation_receipt_details WHERE receipt_id = ?`, [r.id]);
            const netAmt = Number(r.net_amount || 0);
            const paidAmt = Number(r.paid_amount || 0);
            const statusLow = String(r.status || '').toLowerCase();
            if (statusLow === 'paid' || (netAmt > 0 && paidAmt >= netAmt - 0.01)) {
                settledReferenceItems.push({
                    source_module: 'Laboratory',
                    source_table: 'billing_investigation_receipts',
                    source_record_id: String(r.id),
                    service_date: r.receipt_date,
                    department_name: r.department_name || 'Diagnostics',
                    item_code: r.receipt_no,
                    item_name: `Investigation Receipt #${r.receipt_no} (${details.map(x => x.investigation_name).join(', ') || 'Tests'})`,
                    gross_amount: netAmt,
                    paid_amount: paidAmt,
                    status: r.status || 'Paid'
                });
            } else {
                const hasRad = details.some(x => normalizeChargeCategory(x.category, x.sub_category || x.investigation_name) === 'Radiology');
                const cat = hasRad ? 'Radiology' : 'Laboratory';
                pushSourceItem({
                    charge_category: cat,
                    source_module: cat,
                    source_table: 'billing_investigation_receipts',
                    source_record_id: String(r.id),
                    service_date: r.receipt_date,
                    department_name: r.department_name || cat,
                    item_code: r.receipt_no,
                    item_name: `Investigation Receipt #${r.receipt_no} — ${details.map(x => x.investigation_name).join(', ') || 'Diagnostics'}`,
                    quantity: 1,
                    rate: Number(r.subtotal_amount || netAmt),
                    discount_type: 'AMOUNT',
                    discount_amount: Number(r.discount_amount || 0),
                    tax_rate: 0,
                    preserve_exact_tax: Number(r.tax_amount || 0) > 0,
                    exact_tax_paise: toPaise(r.tax_amount || 0),
                    previous_paid: paidAmt,
                    billing_status: paidAmt > 0 ? 'Partially Paid' : 'Unbilled'
                });
            }
        }

        const invBills = await d.all(`
            SELECT * FROM investigation_bills
            WHERE uhid = ? AND location_id = ? AND status != 'Cancelled'
            ${activeIpd ? 'AND (ipd_number = ? OR ipd_number IS NULL)' : ''}
            ORDER BY bill_date ASC, id ASC
        `, activeIpd ? [resolvedUhid, scopedLocId, activeIpd.ipd_number] : [resolvedUhid, scopedLocId]);
        for (const ib of invBills) {
            const netAmt = Number(ib.net_amount || 0);
            const paidAmt = Number(ib.paid_amount || 0);
            if (String(ib.payment_status || '').toLowerCase() === 'paid' || paidAmt >= netAmt - 0.01) {
                settledReferenceItems.push({
                    source_module: 'Laboratory',
                    source_table: 'investigation_bills',
                    source_record_id: String(ib.id),
                    service_date: ib.bill_date,
                    department_name: ib.department_name || 'Diagnostics',
                    item_code: ib.bill_number,
                    item_name: `Investigation Bill #${ib.bill_number}`,
                    gross_amount: netAmt,
                    paid_amount: paidAmt,
                    status: ib.payment_status || 'Paid'
                });
            } else {
                pushSourceItem({
                    charge_category: 'Laboratory',
                    source_module: 'Laboratory',
                    source_table: 'investigation_bills',
                    source_record_id: String(ib.id),
                    service_date: ib.bill_date,
                    department_name: ib.department_name || 'Laboratory',
                    item_code: ib.bill_number,
                    item_name: `Investigation Bill #${ib.bill_number}`,
                    quantity: 1,
                    rate: Number(ib.gross_amount || netAmt),
                    discount_type: 'AMOUNT',
                    discount_amount: Number(ib.discount_amount || 0),
                    previous_paid: paidAmt,
                    billing_status: paidAmt > 0 ? 'Partially Paid' : 'Unbilled'
                });
            }
        }

        // ---------------------------------------------------------------------
        // Procedure Receipts (billing_procedure_receipts)
        // ---------------------------------------------------------------------
        const procReceipts = await d.all(`
            SELECT * FROM billing_procedure_receipts
            WHERE uhid = ? AND location_id = ? AND status NOT IN ('Cancelled', 'Refunded')
              ${activeIpd ? 'AND (ipd_number = ? OR registration_no = ? OR COALESCE(patient_from,\'\') = \'IPD\')' : ''}
            ORDER BY receipt_date ASC, id ASC
        `, activeIpd ? [resolvedUhid, scopedLocId, activeIpd.ipd_number, activeIpd.ipd_number] : [resolvedUhid, scopedLocId]);

        for (const pr of procReceipts) {
            const details = await d.all(`SELECT * FROM billing_procedure_receipt_details WHERE receipt_id = ?`, [pr.id]);
            const netAmt = Number(pr.net_amount || 0);
            const paidAmt = Number(pr.paid_amount || 0);
            const statusLow = String(pr.status || '').toLowerCase();
            if (statusLow === 'paid' || (netAmt > 0 && paidAmt >= netAmt - 0.01)) {
                settledReferenceItems.push({
                    source_module: 'Procedure',
                    source_table: 'billing_procedure_receipts',
                    source_record_id: String(pr.id),
                    service_date: pr.receipt_date,
                    department_name: pr.department_name || 'Procedures',
                    item_code: pr.receipt_no,
                    item_name: `Procedure Receipt #${pr.receipt_no} (${details.map(x => x.procedure_name).join(', ') || 'Procedures'})`,
                    gross_amount: netAmt,
                    paid_amount: paidAmt,
                    status: pr.status || 'Paid'
                });
            } else {
                pushSourceItem({
                    charge_category: 'Procedure',
                    source_module: 'Procedure',
                    source_table: 'billing_procedure_receipts',
                    source_record_id: String(pr.id),
                    service_date: pr.receipt_date,
                    department_name: pr.department_name || 'Procedures',
                    item_code: pr.receipt_no,
                    item_name: `Procedure Receipt #${pr.receipt_no} — ${details.map(x => x.procedure_name).join(', ') || 'Procedures'}`,
                    quantity: 1,
                    rate: Number(pr.subtotal_amount || netAmt),
                    discount_type: 'AMOUNT',
                    discount_amount: Number(pr.discount_amount || 0),
                    tax_rate: 0,
                    preserve_exact_tax: Number(pr.tax_amount || 0) > 0,
                    exact_tax_paise: toPaise(pr.tax_amount || 0),
                    previous_paid: paidAmt,
                    billing_status: paidAmt > 0 ? 'Partially Paid' : 'Unbilled'
                });
            }
        }

        // ---------------------------------------------------------------------
        // E. OT MODULE (Safe PRAGMA-aware read on ot_registrations)
        // ---------------------------------------------------------------------
        const otTariff = tariffRows.find(t => t.charge_category === 'OT' && Number(t.default_rate) > 0);
        const otSummaryRecords = [];
        try {
            const otCols = await d.all(`PRAGMA table_info(ot_registrations)`);
            const colNames = new Set((otCols || []).map(c => String(c.name).toLowerCase()));
            const hasOtNo = colNames.has('ot_no');
            const hasIpd = colNames.has('ipd_number');
            const hasOtLoc = colNames.has('location_id');
            const otSql = hasOtNo
                ? `SELECT o.*, op.operation_name, dpt.name AS department_name
                   FROM ot_registrations o
                   LEFT JOIN ot_operations op ON o.operation_id = op.id
                   LEFT JOIN departments dpt ON o.department_id = dpt.id
                   WHERE o.uhid = ? ${hasOtLoc ? 'AND COALESCE(o.location_id, ?) = ?' : ''} ${activeIpd && hasIpd ? 'AND (o.ipd_number = ? OR o.ipd_number IS NULL)' : ''}
                     AND COALESCE(o.status, '') != 'Cancelled'`
                : `SELECT * FROM ot_registrations WHERE uhid = ?${hasOtLoc ? ' AND COALESCE(location_id, ?) = ?' : ''}`;
            const otParams = [resolvedUhid];
            if (hasOtLoc) otParams.push(scopedLocId, scopedLocId);
            if (hasOtNo && activeIpd && hasIpd) otParams.push(activeIpd.ipd_number);
            const otRows = await d.all(otSql, otParams);
            for (const ot of otRows) {
                otSummaryRecords.push(ot);
                if (otTariff) {
                    const recKey = String(ot.ot_no || ot.id);
                    pushSourceItem({
                        charge_category: 'OT',
                        source_module: 'OT',
                        source_table: 'ot_registrations',
                        source_record_id: recKey,
                        service_date: ot.ot_date || ot.op_date || getHospitalLocalDate(),
                        department_name: ot.department_name || 'OT',
                        item_code: recKey,
                        item_name: `OT Surgery / Operation — ${ot.operation_name || ot.procedure || ot.diagnosis || recKey}`,
                        quantity: 1,
                        rate: Number(otTariff.default_rate),
                        tax_rate: Number(otTariff.tax_rate || 0),
                        previous_paid: 0,
                        billing_status: 'Unbilled'
                    });
                }
            }
        } catch (_) {
            // Safe fallback if OT table is absent or schema differs
        }

        // ---------------------------------------------------------------------
        // F. PHARMACY MODULE (pharmacy_sales minus pharmacy_sales_returns)
        // ---------------------------------------------------------------------
        const phQuery = activeIpd
            ? `SELECT * FROM pharmacy_sales
               WHERE (ipd_number = ? OR (uhid = ? AND patient_type IN ('IPD', 'EMERGENCY')))
                 AND location_id = ?
                 AND COALESCE(status, 'Completed') NOT IN ('Cancelled', 'Returned')
               ORDER BY sale_date ASC, id ASC`
            : `SELECT * FROM pharmacy_sales
               WHERE uhid = ? ${activeOpd ? 'AND (opd_number = ? OR opd_number IS NULL)' : ''}
                 AND location_id = ?
                 AND patient_type != 'IPD'
                 AND COALESCE(status, 'Completed') NOT IN ('Cancelled', 'Returned')
               ORDER BY sale_date ASC, id ASC`;
        const phParams = activeIpd
            ? [activeIpd.ipd_number, resolvedUhid, scopedLocId]
            : (activeOpd ? [resolvedUhid, activeOpd.opd_number, scopedLocId] : [resolvedUhid, scopedLocId]);
        const phSales = await d.all(phQuery, phParams);

        for (const s of phSales) {
            const retRow = await d.get(
                `SELECT COALESCE(SUM(refund_amount), 0) AS total_ret FROM pharmacy_sales_returns WHERE sale_id = ?`,
                [s.id]
            );
            const totalRet = Number(retRow?.total_ret || 0);
            const origNet = Number(s.net_amount || 0);
            const effectiveNet = Math.max(0, origNet - totalRet);
            const paidAmt = Number(s.paid_amount || 0);
            const payStatLow = String(s.payment_status || '').toLowerCase();

            if (effectiveNet <= 0.01) continue; // Fully returned

            if (payStatLow === 'paid' || paidAmt >= effectiveNet - 0.01) {
                settledReferenceItems.push({
                    source_module: 'Pharmacy',
                    source_table: 'pharmacy_sales',
                    source_record_id: String(s.id),
                    service_date: String(s.sale_date || '').slice(0, 10),
                    department_name: s.department_name || 'Pharmacy',
                    item_code: s.invoice_number,
                    item_name: `Pharmacy Invoice #${s.invoice_number}${totalRet > 0 ? ` (Net after Return ₹${totalRet.toFixed(2)})` : ''}`,
                    gross_amount: effectiveNet,
                    paid_amount: paidAmt,
                    status: s.payment_status || 'Paid'
                });
            } else {
                const origTaxable = Number(s.taxable_amount || s.gross_amount || effectiveNet);
                const origTax = Number(s.cgst_amount || 0) + Number(s.sgst_amount || 0) + Number(s.igst_amount || 0);
                const ratio = origNet > 0 ? (effectiveNet / origNet) : 1;
                const adjTaxable = fromPaise(Math.round(toPaise(origTaxable) * ratio));
                const adjTaxPaise = Math.round(toPaise(origTax) * ratio);
                const effTaxRate = adjTaxable > 0 ? Number(((fromPaise(adjTaxPaise) / adjTaxable) * 100).toFixed(2)) : 0;

                pushSourceItem({
                    charge_category: 'Pharmacy',
                    source_module: 'Pharmacy',
                    source_table: 'pharmacy_sales',
                    source_record_id: String(s.id),
                    service_date: String(s.sale_date || '').slice(0, 10),
                    department_name: s.department_name || 'Pharmacy',
                    item_code: s.invoice_number,
                    item_name: `Pharmacy Medicines #${s.invoice_number}${totalRet > 0 ? ` (After Return ₹${totalRet.toFixed(2)})` : ''}`,
                    quantity: 1,
                    rate: adjTaxable,
                    discount_type: 'AMOUNT',
                    discount_amount: 0,
                    tax_rate: effTaxRate,
                    preserve_exact_tax: adjTaxPaise > 0,
                    exact_tax_paise: adjTaxPaise,
                    previous_paid: paidAmt,
                    billing_status: paidAmt > 0 ? 'Partially Paid' : 'Unbilled'
                });
            }
        }

        // ---------------------------------------------------------------------
        // Advance Deposits Ledger (Phase 7)
        // ---------------------------------------------------------------------
        const advances = await d.all(`
            SELECT * FROM billing_patient_advances
            WHERE uhid = ? AND location_id = ? AND status != 'Cancelled'
            ORDER BY id ASC
        `, [resolvedUhid, scopedLocId]);

        let totalAdvancePaise = 0;
        let prevAdjustedAdvancePaise = 0;
        let refundedAdvancePaise = 0;
        let availableAdvancePaise = 0;
        const advanceList = advances.map(a => {
            const amtP = toPaise(a.amount || 0);
            const adjP = toPaise(a.adjusted_amount || 0);
            const refP = toPaise(a.refunded_amount || 0);
            const availP = Math.max(0, amtP - adjP - refP);
            totalAdvancePaise += amtP;
            prevAdjustedAdvancePaise += adjP;
            refundedAdvancePaise += refP;
            availableAdvancePaise += availP;
            return {
                ...a,
                amount: fromPaise(amtP),
                adjusted_amount: fromPaise(adjP),
                refunded_amount: fromPaise(refP),
                available_balance: fromPaise(availP)
            };
        });

        // Radiology reports (read-only informational reference)
        const radReports = await d.all(`SELECT report_no, modality, study_name, report_date, status FROM radiology_reports WHERE uhid = ? AND COALESCE(location_id, ?) = ? ORDER BY id DESC`, [resolvedUhid, scopedLocId, scopedLocId]);

        // Tax config & Tariff hints
        const taxConfigs = await d.all(`SELECT * FROM billing_tax_config WHERE is_active = 1 ORDER BY id ASC`);
        const activeTariffs = tariffRows;

        return {
            patient,
            encounter_type: encounterType,
            active_ipd: activeIpd,
            active_opd: activeOpd,
            ipd_admissions: ipdAdmissions,
            opd_visits: opdVisits,
            bed_occupancy_history: bedOccupancyHistory,
            ot_records: otSummaryRecords,
            radiology_reports: radReports,
            simulation: simCtx,
            eligible_items: eligibleItems,
            settled_reference_items: settledReferenceItems,
            blocked_already_billed: blockedAlreadyBilled,
            existing_final_bills: existingFinalBills,
            advances: {
                records: advanceList,
                total_advance: fromPaise(totalAdvancePaise),
                previously_adjusted: fromPaise(prevAdjustedAdvancePaise),
                refunded_advance: fromPaise(refundedAdvancePaise),
                available_advance: fromPaise(availableAdvancePaise)
            },
            tax_configs: taxConfigs,
            active_tariffs: activeTariffs,
            notices: [
                ...(activeIpd && !tariffRows.some(t => t.charge_category === 'Room' && Number(t.default_rate) > 0)
                    ? ['Ward/Room tariff rates are not configured in Billing Tariff Setup — Room charges appear as ₹0 unless an authorized tariff or manual line item is added.']
                    : []),
                ...(consultRows.length > 0 && !consultTariff
                    ? ['Doctor consultation fee is not configured in Billing Tariff Setup — Consultation charges are not auto-injected unless configured.']
                    : [])
            ]
        };
    }

    // -------------------------------------------------------------------------
    // Helper: Re-sync bill header & source billing statuses inside a transaction
    // -------------------------------------------------------------------------
    async function recomputeAndPersistBillHeader(d, billId, { finalizeNow = false, actor = 'ADMIN', explicitStatus = null } = {}) {
        const bill = await d.get(`SELECT * FROM billing_final_bills WHERE id = ?`, [billId]);
        if (!bill) throw new Error('Final Bill not found');

        const details = await d.all(`SELECT * FROM billing_final_bill_details WHERE bill_id = ? ORDER BY id ASC`, [billId]);
        const payRow = await d.get(
            `SELECT COALESCE(SUM(amount), 0) AS total_paid FROM billing_final_bill_payments WHERE bill_id = ? AND is_reversed = 0`,
            [billId]
        );
        const advRow = await d.get(
            `SELECT COALESCE(SUM(adjusted_amount), 0) AS total_adv FROM billing_final_bill_advance_adjustments WHERE bill_id = ? AND is_reversed = 0`,
            [billId]
        );
        const refRow = await d.get(
            `SELECT COALESCE(SUM(refund_amount), 0) AS total_ref FROM billing_final_bill_refunds WHERE bill_id = ? AND refund_type = 'BILL_PAYMENT'`,
            [billId]
        );
        const taxConfigMap = await loadTaxConfigMap(d);

        // Compute additional bill-level discount from existing discount record or stored delta
        const itemDiscountSumPaise = details
            .filter(it => !Number(it.is_cancelled))
            .reduce((acc, it) => acc + toPaise(it.discount_amount || 0), 0);
        const storedTotalDiscPaise = toPaise(bill.discount_amount || 0);
        const extraBillDiscPaise = Math.max(0, storedTotalDiscPaise - itemDiscountSumPaise);

        const calc = computeFinalBillTotals({
            items: details.map(it => ({ ...it, preserve_gross: true, preserve_exact_tax: true, exact_tax_paise: toPaise(it.tax_amount || 0) })),
            billDiscountType: bill.discount_type || 'AMOUNT',
            billDiscountValue: bill.discount_type === 'PERCENT' ? Number(bill.discount_percent || 0) : fromPaise(extraBillDiscPaise),
            taxConfigMap,
            advanceAdjustedPaise: toPaise(advRow?.total_adv || 0),
            directPaidPaise: toPaise(payRow?.total_paid || 0),
            refundAmountPaise: toPaise(refRow?.total_ref || 0)
        });

        const isFinalized = Boolean(finalizeNow || bill.finalized_at || (bill.status !== 'Draft' && bill.status !== 'Cancelled'));
        const newStatus = explicitStatus || deriveBillStatus({
            currentStatus: bill.status,
            isFinalized,
            summary: calc.summary
        });

        await d.run(`
            UPDATE billing_final_bills SET
                registration_charges = ?, consultation_charges = ?, procedure_charges = ?,
                investigation_charges = ?, radiology_charges = ?, medicine_charges = ?,
                room_charges = ?, nursing_charges = ?, operation_charges = ?, miscellaneous_charges = ?,
                gross_amount = ?, discount_amount = ?, taxable_amount = ?,
                cgst_amount = ?, sgst_amount = ?, igst_amount = ?, tax_amount = ?,
                net_payable = ?, previous_payments = ?, advance_adjusted = ?,
                paid_amount = ?, refund_amount = ?, balance_amount = ?,
                status = ?, finalized_at = COALESCE(finalized_at, ?),
                settled_by = CASE WHEN ? IN ('Paid','Partially Paid') THEN COALESCE(settled_by, ?) ELSE settled_by END,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `, [
            calc.categories.registration_charges, calc.categories.consultation_charges, calc.categories.procedure_charges,
            calc.categories.investigation_charges, calc.categories.radiology_charges, calc.categories.medicine_charges,
            calc.categories.room_charges, calc.categories.nursing_charges, calc.categories.operation_charges, calc.categories.miscellaneous_charges,
            calc.summary.gross_amount, calc.summary.discount_amount, calc.summary.taxable_amount,
            calc.summary.cgst_amount, calc.summary.sgst_amount, calc.summary.igst_amount, calc.summary.tax_amount,
            calc.summary.net_payable, calc.summary.previous_payments, calc.summary.advance_adjusted,
            calc.summary.paid_amount, calc.summary.refund_amount, calc.summary.balance_amount,
            newStatus, isFinalized ? new Date().toISOString() : null,
            newStatus, actor,
            billId
        ]);

        // Update detail billing_status snapshot
        const detailStatus = newStatus === 'Paid' ? 'Settled' : (newStatus === 'Draft' ? 'Draft' : 'Billed');
        await d.run(
            `UPDATE billing_final_bill_details SET billing_status = ? WHERE bill_id = ? AND is_cancelled = 0`,
            [detailStatus, billId]
        );

        return await d.get(`SELECT * FROM billing_final_bills WHERE id = ?`, [billId]);
    }

    // =========================================================================
    // ROUTES
    // =========================================================================

    // Ensure schema runs proactively on any request if startup didn't run it
    router.use(['/final-bills', '/advances', '/search', '/reports'], async (req, res, next) => {
        try { await ensureFinalBillSchema(db()); next(); } catch (e) { next(e); }
    });

    // 1. Hospital Branding & Active Payment Modes + Tax/Tariff Config
    router.get('/final-bills/meta', async (req, res) => {
        try {
            if (!hasBillingAccess(req)) return res.status(403).json({ success: false, message: 'Billing access required' });
            const d = db();
            const phSettings = await d.all(`SELECT key, value FROM pharmacy_settings WHERE key IN ('hospital_name','address','phone','gstin','tax_mode','default_gst_rate')`);
            const hospital = { name: 'MGU HOSPITAL', address: '', phone: '', gstin: '' };
            for (const row of phSettings) {
                if (row.key === 'hospital_name') hospital.name = row.value;
                if (row.key === 'address') hospital.address = row.value;
                if (row.key === 'phone') hospital.phone = row.value;
                if (row.key === 'gstin') hospital.gstin = row.value;
            }
            const payment_modes = await d.all(`SELECT * FROM billing_payment_modes WHERE is_active = 1 ORDER BY id ASC`);
            const tax_configs = await d.all(`SELECT * FROM billing_tax_config WHERE is_active = 1 ORDER BY id ASC`);
            const tariffs = await d.all(`SELECT * FROM billing_tariff_config WHERE is_active = 1 ORDER BY charge_category ASC, service_name ASC`);
            const departments = await d.all(`SELECT id, name FROM departments ORDER BY name ASC`);
            const locCtx = buildLocationSimContext(req);

            res.json({
                success: true,
                hospital,
                payment_modes,
                tax_configs,
                tariffs,
                departments,
                location: {
                    location_id: locCtx.location_id,
                    location_filter: (req.user && req.user.locationFilter) || String(locCtx.location_id),
                    is_all_locations: Boolean(locCtx.is_all_locations),
                    location_env: locCtx.data_source,
                    data_source: locCtx.data_source,
                    is_simulation: locCtx.is_simulation,
                    label: locCtx.location_label,
                    can_view_all_locations: Boolean(req.user && req.user.canViewAllLocations)
                },
                permissions: {
                    can_save: canSaveOrPay(req),
                    can_edit: canEditBill(req),
                    can_approve: canApproveSensitive(req),
                    can_reports: canViewReports(req),
                    can_view_all_locations: Boolean(req.user && req.user.canViewAllLocations),
                    username: getActor(req)
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 2. Patient Search (UHID, OPD No., IPD No., Name, Mobile)
    router.get('/final-bills/patient-search', async (req, res) => {
        try {
            if (!hasBillingAccess(req)) return res.status(403).json({ success: false, message: 'Billing access required' });
            const d = db();
            const locCtx = buildLocationSimContext(req);
            const allLoc = isAllLocationMode(req);
            const locId = locCtx.location_id;
            const q = String(req.query.q || '').trim();
            if (!q) return res.json({ success: true, patients: [] });

            const like = `%${q}%`;
            let rows = [];
            if (allLoc) {
                rows = await d.all(`
                    SELECT p.uhid, p.patient_name, p.age, p.age_unit, p.gender, p.guardian_name,
                           p.address, p.phone, p.patient_category, p.location_id, p.source_excel_sno, p.import_batch_id,
                           (SELECT ipd.ipd_number FROM ipd_admissions ipd WHERE ipd.uhid = p.uhid AND COALESCE(ipd.location_id, p.location_id) = COALESCE(p.location_id, 1) ORDER BY ipd.admission_date DESC, ipd.rowid DESC LIMIT 1) AS latest_ipd_number,
                           (SELECT ipd.status FROM ipd_admissions ipd WHERE ipd.uhid = p.uhid AND COALESCE(ipd.location_id, p.location_id) = COALESCE(p.location_id, 1) ORDER BY ipd.admission_date DESC, ipd.rowid DESC LIMIT 1) AS latest_ipd_status,
                           (SELECT ipd.source_type FROM ipd_admissions ipd WHERE ipd.uhid = p.uhid AND COALESCE(ipd.location_id, p.location_id) = COALESCE(p.location_id, 1) ORDER BY ipd.admission_date DESC, ipd.rowid DESC LIMIT 1) AS latest_ipd_source_type,
                           (SELECT opd.opd_number FROM opd_visits opd WHERE opd.uhid = p.uhid AND COALESCE(opd.location_id, p.location_id) = COALESCE(p.location_id, 1) ORDER BY opd.visit_date DESC, opd.created_at DESC LIMIT 1) AS latest_opd_number,
                           (SELECT opd.source_type FROM opd_visits opd WHERE opd.uhid = p.uhid AND COALESCE(opd.location_id, p.location_id) = COALESCE(p.location_id, 1) ORDER BY opd.visit_date DESC, opd.created_at DESC LIMIT 1) AS latest_opd_source_type
                    FROM patients p
                    WHERE (p.uhid LIKE ? COLLATE NOCASE
                       OR p.patient_name LIKE ? COLLATE NOCASE
                       OR p.phone LIKE ? COLLATE NOCASE
                       OR EXISTS (SELECT 1 FROM ipd_admissions a WHERE a.uhid = p.uhid AND a.ipd_number LIKE ? COLLATE NOCASE)
                       OR EXISTS (SELECT 1 FROM opd_visits v WHERE v.uhid = p.uhid AND v.opd_number LIKE ? COLLATE NOCASE))
                    ORDER BY
                        CASE WHEN UPPER(p.uhid) = UPPER(?) THEN 0 ELSE 1 END,
                        p.rowid DESC
                    LIMIT 25
                `, [like, like, like, like, like, q]);
            } else {
                rows = await d.all(`
                    SELECT p.uhid, p.patient_name, p.age, p.age_unit, p.gender, p.guardian_name,
                           p.address, p.phone, p.patient_category, p.location_id, p.source_excel_sno, p.import_batch_id,
                           (SELECT ipd.ipd_number FROM ipd_admissions ipd WHERE ipd.uhid = p.uhid AND ipd.location_id = ? ORDER BY ipd.admission_date DESC, ipd.rowid DESC LIMIT 1) AS latest_ipd_number,
                           (SELECT ipd.status FROM ipd_admissions ipd WHERE ipd.uhid = p.uhid AND ipd.location_id = ? ORDER BY ipd.admission_date DESC, ipd.rowid DESC LIMIT 1) AS latest_ipd_status,
                           (SELECT ipd.source_type FROM ipd_admissions ipd WHERE ipd.uhid = p.uhid AND ipd.location_id = ? ORDER BY ipd.admission_date DESC, ipd.rowid DESC LIMIT 1) AS latest_ipd_source_type,
                           (SELECT opd.opd_number FROM opd_visits opd WHERE opd.uhid = p.uhid AND opd.location_id = ? ORDER BY opd.visit_date DESC, opd.created_at DESC LIMIT 1) AS latest_opd_number,
                           (SELECT opd.source_type FROM opd_visits opd WHERE opd.uhid = p.uhid AND opd.location_id = ? ORDER BY opd.visit_date DESC, opd.created_at DESC LIMIT 1) AS latest_opd_source_type
                    FROM patients p
                    WHERE p.location_id = ?
                      AND (p.uhid LIKE ? COLLATE NOCASE
                       OR p.patient_name LIKE ? COLLATE NOCASE
                       OR p.phone LIKE ? COLLATE NOCASE
                       OR EXISTS (SELECT 1 FROM ipd_admissions a WHERE a.uhid = p.uhid AND a.location_id = ? AND a.ipd_number LIKE ? COLLATE NOCASE)
                       OR EXISTS (SELECT 1 FROM opd_visits v WHERE v.uhid = p.uhid AND v.location_id = ? AND v.opd_number LIKE ? COLLATE NOCASE))
                    ORDER BY
                        CASE WHEN UPPER(p.uhid) = UPPER(?) THEN 0 ELSE 1 END,
                        p.rowid DESC
                    LIMIT 25
                `, [locId, locId, locId, locId, locId, locId, like, like, like, locId, like, locId, like, q]);
            }

            const patients = rows.map(r => {
                const effRowLoc = Number(r.location_id) === 2 ? 2 : 1;
                const rowIsSim = effRowLoc === 2 ? 1 : 0;
                return {
                    ...r,
                    location_id: effRowLoc,
                    is_simulation: rowIsSim,
                    data_source: rowIsSim ? 'SIMULATION' : 'REAL',
                    location_label: getLocationLabel(effRowLoc)
                };
            });

            res.json({ success: true, patients });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 3. Full Patient & Multi-Module Charge Context Fetch
    router.get('/final-bills/patient-context', async (req, res) => {
        try {
            if (!hasBillingAccess(req)) return res.status(403).json({ success: false, message: 'Billing access required' });
            const d = db();
            const locId = getReqLocationId(req);
            let ctxTargetLocId = null;

            if (req.query.uhid) {
                const pChk = await d.get(`SELECT uhid, location_id FROM patients WHERE uhid = ? COLLATE NOCASE`, [String(req.query.uhid).trim()]);
                if (pChk && !isSameLocationRecord(req, pChk.location_id)) {
                    return res.status(403).json({ success: false, message: 'Access Denied: Patient belongs to a different environment/location.' });
                }
                if (pChk && pChk.location_id) ctxTargetLocId = pChk.location_id;
            }
            if (req.query.ipd_number) {
                const iChk = await d.get(`SELECT ipd_number, location_id FROM ipd_admissions WHERE ipd_number = ? COLLATE NOCASE`, [String(req.query.ipd_number).trim()]);
                if (iChk && !isSameLocationRecord(req, iChk.location_id)) {
                    return res.status(403).json({ success: false, message: 'Access Denied: IPD admission belongs to a different environment/location.' });
                }
                if (iChk && iChk.location_id) ctxTargetLocId = iChk.location_id;
            }
            if (req.query.opd_number) {
                const oChk = await d.get(`SELECT opd_number, location_id FROM opd_visits WHERE opd_number = ? COLLATE NOCASE`, [String(req.query.opd_number).trim()]);
                if (oChk && !isSameLocationRecord(req, oChk.location_id)) {
                    return res.status(403).json({ success: false, message: 'Access Denied: OPD visit belongs to a different environment/location.' });
                }
                if (oChk && oChk.location_id) ctxTargetLocId = oChk.location_id;
            }

            const ctx = await collectPatientContextData(d, {
                uhid: req.query.uhid,
                opd_number: req.query.opd_number,
                ipd_number: req.query.ipd_number,
                exclude_bill_id: req.query.exclude_bill_id,
                location_id: isAllLocationMode(req) ? (ctxTargetLocId || null) : locId
            });
            if (!ctx) return res.status(404).json({ success: false, message: 'Patient or encounter record not found.' });
            res.json({ success: true, context: ctx });
        } catch (e) {
            console.error('Final Bill patient-context error:', e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 4. Server-Side Calculation Preview Endpoint (keeps UI totals aligned to integer-paise backend math)
    router.post('/final-bills/calculate-preview', async (req, res) => {
        try {
            if (!hasBillingAccess(req)) return res.status(403).json({ success: false, message: 'Billing access required' });
            const d = db();
            const {
                items = [],
                discount_type = 'AMOUNT',
                discount_value = 0,
                advance_adjusted = 0,
                previous_payments = null,
                paid_amount = 0,
                refund_amount = 0
            } = req.body || {};

            const taxConfigMap = await loadTaxConfigMap(d);
            const result = computeFinalBillTotals({
                items,
                billDiscountType: discount_type,
                billDiscountValue: discount_value,
                taxConfigMap,
                previousPaymentsPaiseOverride: previous_payments != null ? toPaise(previous_payments) : null,
                advanceAdjustedPaise: toPaise(advance_adjusted),
                directPaidPaise: toPaise(paid_amount),
                refundAmountPaise: toPaise(refund_amount)
            });

            res.json({ success: true, ...result });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 5. Tax & Tariff Configuration Admin Endpoints (Phase 6 & Phase 17)
    router.get('/final-bills/config', async (req, res) => {
        try {
            if (!hasBillingAccess(req)) return res.status(403).json({ success: false, message: 'Billing access required' });
            const d = db();
            const tax_configs = await d.all(`SELECT * FROM billing_tax_config ORDER BY id ASC`);
            const tariffs = await d.all(`SELECT * FROM billing_tariff_config ORDER BY charge_category ASC, service_name ASC`);
            res.json({ success: true, tax_configs, tariffs });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.put('/final-bills/config/tax/:category', async (req, res) => {
        try {
            if (!canApproveSensitive(req)) {
                return res.status(403).json({ success: false, message: 'Admin or Approval permission required to update GST / tax configuration.' });
            }
            const d = db();
            const category = req.params.category;
            const gst = clamp(Number(req.body.gst_rate || 0), 0, 100);
            const cgst = Number((gst / 2).toFixed(2));
            const sgst = Number((gst - cgst).toFixed(2));
            const taxName = String(req.body.tax_name || `GST ${gst}%`).trim();
            const actor = getActor(req);

            const prev = await d.get(`SELECT * FROM billing_tax_config WHERE charge_category = ?`, [category]);
            await d.run(`
                INSERT INTO billing_tax_config (charge_category, tax_name, gst_rate, cgst_rate, sgst_rate, is_active, updated_by, updated_at)
                VALUES (?, ?, ?, ?, ?, 1, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(charge_category) DO UPDATE SET
                    tax_name = excluded.tax_name,
                    gst_rate = excluded.gst_rate,
                    cgst_rate = excluded.cgst_rate,
                    sgst_rate = excluded.sgst_rate,
                    updated_by = excluded.updated_by,
                    updated_at = CURRENT_TIMESTAMP
            `, [category, taxName, gst, cgst, sgst, actor]);

            await writeBillingAudit(d, {
                username: actor,
                action: 'UPDATE_TAX_CONFIG',
                entity_type: 'TAX_CONFIG',
                entity_id: category,
                reference_no: category,
                details: `Updated tax rate for ${category} to ${gst}%`,
                old_values: prev || null,
                new_values: { charge_category: category, tax_name: taxName, gst_rate: gst }
            });

            res.json({ success: true, message: `Tax rate for ${category} updated to ${gst}%` });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/final-bills/config/tariff', async (req, res) => {
        try {
            if (!canApproveSensitive(req)) {
                return res.status(403).json({ success: false, message: 'Admin or Approval permission required to configure hospital tariffs.' });
            }
            const d = db();
            const { charge_category, service_code, service_name, unit_label = 'Per Unit', default_rate = 0, tax_rate = 0 } = req.body || {};
            if (!charge_category || !service_code || !service_name) {
                return res.status(400).json({ success: false, message: 'Category, service code, and service name are required.' });
            }
            const actor = getActor(req);
            await d.run(`
                INSERT INTO billing_tariff_config (charge_category, service_code, service_name, unit_label, default_rate, tax_rate, is_active, updated_by, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, 1, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(service_code) DO UPDATE SET
                    charge_category = excluded.charge_category,
                    service_name = excluded.service_name,
                    unit_label = excluded.unit_label,
                    default_rate = excluded.default_rate,
                    tax_rate = excluded.tax_rate,
                    is_active = 1,
                    updated_by = excluded.updated_by,
                    updated_at = CURRENT_TIMESTAMP
            `, [charge_category, service_code.trim(), service_name.trim(), unit_label, Number(default_rate || 0), Number(tax_rate || 0), actor]);

            await writeBillingAudit(d, {
                username: actor,
                action: 'UPSERT_TARIFF',
                entity_type: 'TARIFF_CONFIG',
                entity_id: service_code,
                reference_no: service_code,
                details: `Configured tariff ${service_code} (${service_name}) @ ₹${Number(default_rate || 0).toFixed(2)}`
            });

            res.json({ success: true, message: 'Tariff saved successfully.' });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.delete('/final-bills/config/tariff/:id', async (req, res) => {
        try {
            if (!canApproveSensitive(req)) {
                return res.status(403).json({ success: false, message: 'Admin permission required.' });
            }
            const d = db();
            await d.run(`UPDATE billing_tariff_config SET is_active = 0, updated_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [getActor(req), req.params.id]);
            res.json({ success: true, message: 'Tariff deactivated.' });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 6. Advance Deposit Management (Phase 7)
    router.get('/advances', async (req, res) => {
        try {
            if (!hasBillingAccess(req)) return res.status(403).json({ success: false, message: 'Billing access required' });
            const d = db();
            const locWhere = sqlLocWhere(req);
            const { uhid, ipd_number } = req.query;
            let sql = `SELECT * FROM billing_patient_advances WHERE 1=1${locWhere.clause}`;
            const params = [...locWhere.params];
            if (uhid) { sql += ` AND uhid = ?`; params.push(uhid); }
            if (ipd_number) { sql += ` AND ipd_number = ?`; params.push(ipd_number); }
            sql += ` ORDER BY id DESC`;
            const rows = await d.all(sql, params);
            const enriched = rows.map(a => ({
                ...a,
                available_balance: fromPaise(Math.max(0, toPaise(a.amount) - toPaise(a.adjusted_amount) - toPaise(a.refunded_amount || 0)))
            }));
            res.json({ success: true, advances: enriched });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/advances', async (req, res) => {
        await billingMutex.acquire();
        const d = db();
        let inTx = false;
        try {
            if (!canSaveOrPay(req)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Billing save permission required to collect advance deposit.' });
            }
            const { uhid, ipd_number, opd_number, amount, payment_mode = 'Cash', reference_no = '', remarks = '', idempotency_key } = req.body || {};
            const amtPaise = toPaise(amount);
            if (!uhid || amtPaise <= 0) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'Valid UHID and positive advance amount are required.' });
            }

            if (idempotency_key) {
                const prevKey = await d.get(`SELECT response_json FROM billing_idempotency_keys WHERE idempotency_key = ?`, [idempotency_key]);
                if (prevKey && prevKey.response_json) {
                    billingMutex.release();
                    return res.json(JSON.parse(prevKey.response_json));
                }
            }

            const patient = await d.get(`SELECT * FROM patients WHERE uhid = ?`, [uhid]);
            if (!patient) {
                billingMutex.release();
                return res.status(404).json({ success: false, message: 'Patient UHID not found.' });
            }
            if (!isSameLocationRecord(req, patient.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: Patient belongs to a different environment/location.' });
            }

            const ipd = ipd_number ? await d.get(`SELECT * FROM ipd_admissions WHERE ipd_number = ?`, [ipd_number]) : null;
            if (ipd && !isSameLocationRecord(req, ipd.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: IPD admission belongs to a different environment/location.' });
            }
            const opd = opd_number ? await d.get(`SELECT * FROM opd_visits WHERE opd_number = ?`, [opd_number]) : null;
            if (opd && !isSameLocationRecord(req, opd.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: OPD visit belongs to a different environment/location.' });
            }
            const simCtx = buildLocationSimContext(req, (ipd && ipd.location_id) || (opd && opd.location_id) || patient.location_id);

            const actor = getActor(req);
            const advNo = await getNextBillNumber('MGU-ADV-', 'ADV_NO');
            const today = getHospitalLocalDate();
            const amtRs = fromPaise(amtPaise);

            await d.run('BEGIN IMMEDIATE');
            inTx = true;

            const ins = await d.run(`
                INSERT INTO billing_patient_advances (
                    advance_no, uhid, ipd_number, opd_number, patient_name, advance_date,
                    amount, adjusted_amount, refunded_amount, balance_amount,
                    payment_mode, reference_no, remarks, status, created_by, is_simulation, data_source, location_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, 'Active', ?, ?, ?, ?)
            `, [
                advNo, patient.uhid, ipd_number || null, opd_number || null, patient.patient_name,
                today, amtRs, amtRs, payment_mode, reference_no || null, remarks || null,
                actor, simCtx.is_simulation, simCtx.data_source, simCtx.location_id
            ]);

            await writeBillingAudit(d, {
                username: actor,
                action: 'COLLECT_ADVANCE',
                entity_type: 'ADVANCE',
                entity_id: String(ins.lastID),
                reference_no: advNo,
                details: `Collected advance ₹${amtRs.toFixed(2)} via ${payment_mode} for UHID ${patient.uhid}`,
                new_values: { advance_no: advNo, amount: amtRs, payment_mode, data_source: simCtx.data_source },
                is_simulation: simCtx.is_simulation,
                location_id: simCtx.location_id
            });

            const created = await d.get(`SELECT * FROM billing_patient_advances WHERE id = ?`, [ins.lastID]);
            const respPayload = { success: true, advance: { ...created, available_balance: amtRs } };

            if (idempotency_key) {
                await d.run(
                    `INSERT OR IGNORE INTO billing_idempotency_keys (idempotency_key, operation_type, entity_id, response_json) VALUES (?, 'ADVANCE_CREATE', ?, ?)`,
                    [idempotency_key, String(ins.lastID), JSON.stringify(respPayload)]
                );
            }

            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();
            res.json(respPayload);
        } catch (e) {
            if (inTx) { try { await d.run('ROLLBACK'); } catch (_) {} }
            billingMutex.release();
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/advances/:id/refund', async (req, res) => {
        await billingMutex.acquire();
        const d = db();
        let inTx = false;
        try {
            if (!canApproveSensitive(req)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Approval/Admin permission required to refund an advance deposit.' });
            }
            const adv = await d.get(`SELECT * FROM billing_patient_advances WHERE id = ? OR advance_no = ?`, [req.params.id, req.params.id]);
            if (!adv) {
                billingMutex.release();
                return res.status(404).json({ success: false, message: 'Advance record not found.' });
            }
            if (!isSameLocationRecord(req, adv.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: Advance record belongs to a different environment/location.' });
            }
            const availPaise = Math.max(0, toPaise(adv.amount) - toPaise(adv.adjusted_amount) - toPaise(adv.refunded_amount || 0));
            const reqPaise = toPaise(req.body.refund_amount);
            const reason = String(req.body.reason || '').trim();
            const refundMode = String(req.body.refund_mode || 'Cash').trim();
            if (reqPaise <= 0 || reqPaise > availPaise) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: `Refund amount must be between ₹0.01 and available advance balance ₹${fromPaise(availPaise).toFixed(2)}.` });
            }
            if (!reason) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'Refund reason is mandatory for audit compliance.' });
            }

            const actor = getActor(req);
            const refundNo = await getNextBillNumber('MGU-AREF-', 'ADV_REFUND');
            const newRefundedPaise = toPaise(adv.refunded_amount || 0) + reqPaise;
            const newBalancePaise = Math.max(0, toPaise(adv.amount) - toPaise(adv.adjusted_amount) - newRefundedPaise);
            const newStatus = newBalancePaise === 0 ? (toPaise(adv.adjusted_amount) > 0 ? 'Adjusted' : 'Refunded') : 'Active';

            await d.run('BEGIN IMMEDIATE');
            inTx = true;

            await d.run(`
                INSERT INTO billing_final_bill_refunds (
                    refund_no, refund_type, advance_id, uhid, refund_amount, refund_mode, reason, approved_by, is_simulation, data_source, location_id
                ) VALUES (?, 'ADVANCE', ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [refundNo, adv.id, adv.uhid, fromPaise(reqPaise), refundMode, reason, actor, adv.is_simulation || 0, adv.data_source || 'REAL', adv.location_id || getReqLocationId(req)]);

            await d.run(`
                UPDATE billing_patient_advances SET refunded_amount = ?, balance_amount = ?, status = ? WHERE id = ?
            `, [fromPaise(newRefundedPaise), fromPaise(newBalancePaise), newStatus, adv.id]);

            await writeBillingAudit(d, {
                username: actor,
                action: 'REFUND_ADVANCE',
                entity_type: 'ADVANCE',
                entity_id: String(adv.id),
                reference_no: refundNo,
                details: `Refunded ₹${fromPaise(reqPaise).toFixed(2)} from advance ${adv.advance_no}. Reason: ${reason}`,
                old_values: { balance_amount: adv.balance_amount, refunded_amount: adv.refunded_amount || 0 },
                new_values: { balance_amount: fromPaise(newBalancePaise), refunded_amount: fromPaise(newRefundedPaise) },
                is_simulation: adv.is_simulation || 0,
                location_id: adv.location_id || getReqLocationId(req)
            });

            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();
            res.json({ success: true, refund_no: refundNo, balance_amount: fromPaise(newBalancePaise) });
        } catch (e) {
            if (inTx) { try { await d.run('ROLLBACK'); } catch (_) {} }
            billingMutex.release();
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 7. Create Final Bill (Draft or Generated) with Idempotency & Duplicate Source Protection
    router.post('/final-bills', async (req, res) => {
        await billingMutex.acquire();
        const d = db();
        let inTx = false;
        try {
            if (!canSaveOrPay(req)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Billing save permission required to create Final Bills.' });
            }

            const body = req.body || {};
            const {
                uhid,
                patient_from,
                ipd_number,
                opd_number,
                items = [],
                discount_type = 'AMOUNT',
                discount_value = 0,
                discount_reason = '',
                advance_to_adjust = 0,
                payment = null, // optional immediate payment { amount, payment_mode, transaction_ref_no, remarks }
                action = 'GENERATE', // 'DRAFT' | 'GENERATE'
                insurance_company = '',
                tpa_claim_no = '',
                remarks = '',
                idempotency_key = null
            } = body;

            if (idempotency_key) {
                const existingIdem = await d.get(`SELECT response_json FROM billing_idempotency_keys WHERE idempotency_key = ?`, [idempotency_key]);
                if (existingIdem && existingIdem.response_json) {
                    billingMutex.release();
                    return res.json(JSON.parse(existingIdem.response_json));
                }
            }

            if (!uhid || !Array.isArray(items) || items.length === 0) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'UHID and at least one billable item are required.' });
            }

            const patient = await d.get(`SELECT * FROM patients WHERE uhid = ?`, [uhid]);
            if (!patient) {
                billingMutex.release();
                return res.status(404).json({ success: false, message: 'Patient record not found.' });
            }
            if (!isSameLocationRecord(req, patient.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: Patient belongs to a different environment/location.' });
            }

            const ipd = ipd_number ? await d.get(`
                SELECT a.*, dpt.name AS department_name, doc.name AS doctor_name, dis.discharge_date AS actual_discharge_date
                FROM ipd_admissions a
                LEFT JOIN departments dpt ON a.department_id = dpt.id
                LEFT JOIN doctors doc ON a.doctor_id = doc.id
                LEFT JOIN ipd_discharges dis ON dis.ipd_number = a.ipd_number
                WHERE a.ipd_number = ?
            `, [ipd_number]) : null;
            if (ipd && !isSameLocationRecord(req, ipd.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: IPD admission belongs to a different environment/location.' });
            }

            const opd = opd_number ? await d.get(`
                SELECT v.*, dpt.name AS department_name, doc.name AS doctor_name
                FROM opd_visits v
                LEFT JOIN departments dpt ON v.department_id = dpt.id
                LEFT JOIN doctors doc ON v.doctor_id = doc.id
                WHERE v.opd_number = ?
            `, [opd_number]) : null;
            if (opd && !isSameLocationRecord(req, opd.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: OPD visit belongs to a different environment/location.' });
            }

            const simCtx = buildLocationSimContext(req, (ipd && ipd.location_id) || (opd && opd.location_id) || patient.location_id);
            const actor = getActor(req);

            // Duplicate check on client payload & against active DB rows
            const seenKeys = new Set();
            for (const it of items) {
                if (it.source_table && it.source_record_id) {
                    const key = `${it.source_table}:${it.source_record_id}`;
                    if (seenKeys.has(key)) {
                        billingMutex.release();
                        return res.status(409).json({ success: false, message: `Duplicate item in request: ${it.item_name} (${key}).` });
                    }
                    seenKeys.add(key);
                    const dupRow = await d.get(`
                        SELECT fb.bill_no FROM billing_final_bill_details dtl
                        JOIN billing_final_bills fb ON dtl.bill_id = fb.id
                        WHERE dtl.source_table = ? AND dtl.source_record_id = ? AND dtl.is_cancelled = 0 AND fb.status != 'Cancelled'
                    `, [it.source_table, String(it.source_record_id)]);
                    if (dupRow) {
                        billingMutex.release();
                        return res.status(409).json({ success: false, message: `Duplicate billing blocked: "${it.item_name}" is already included in Final Bill ${dupRow.bill_no}.` });
                    }
                }
            }

            // Discount permission check if discount > 0
            const hasAnyLineDisc = items.some(it => Number(it.discount_amount || 0) > 0 || Number(it.discount_percent || 0) > 0);
            if ((Number(discount_value || 0) > 0 || hasAnyLineDisc) && !canApproveSensitive(req)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Discount Approval permission required to apply discounts on a Final Bill.' });
            }

            const taxConfigMap = await loadTaxConfigMap(d);
            const preliminaryCalc = computeFinalBillTotals({
                items,
                billDiscountType: discount_type,
                billDiscountValue: discount_value,
                taxConfigMap
            });

            // Advance availability check (Phase 7: never adjust more than available advance or balance after prior paid)
            let reqAdvancePaise = clamp(toPaise(advance_to_adjust || 0), 0, Math.max(0, preliminaryCalc.summary._paise.netPayablePaise - preliminaryCalc.summary._paise.prevPaidPaise));
            const availAdvRows = await d.all(`
                SELECT * FROM billing_patient_advances
                WHERE uhid = ? AND location_id = ? AND status = 'Active'
                ORDER BY id ASC
            `, [patient.uhid, simCtx.location_id]);
            const totalAvailAdvPaise = availAdvRows.reduce((s, a) => s + Math.max(0, toPaise(a.amount) - toPaise(a.adjusted_amount) - toPaise(a.refunded_amount || 0)), 0);

            if (reqAdvancePaise > totalAvailAdvPaise) {
                billingMutex.release();
                return res.status(400).json({
                    success: false,
                    message: `Requested advance adjustment ₹${fromPaise(reqAdvancePaise).toFixed(2)} exceeds available advance balance ₹${fromPaise(totalAvailAdvPaise).toFixed(2)}.`
                });
            }

            const remainingAfterAdvPaise = Math.max(0, preliminaryCalc.summary._paise.netPayablePaise - preliminaryCalc.summary._paise.prevPaidPaise - reqAdvancePaise);
            const immPayPaise = (payment && toPaise(payment.amount) > 0)
                ? clamp(toPaise(payment.amount), 0, remainingAfterAdvPaise)
                : 0;

            const isGenerate = String(action || 'GENERATE').toUpperCase() !== 'DRAFT' || reqAdvancePaise > 0 || immPayPaise > 0;
            const billNo = await getNextBillNumber('MGU-FB-', 'FINAL_BILL');
            const billDate = getHospitalLocalDate();
            const billTime = getCurrentTimeStr();

            const totalAdvDeposited = availAdvRows.reduce((s, a) => s + Number(a.amount || 0), 0);
            const prevAdvAdjusted = availAdvRows.reduce((s, a) => s + Number(a.adjusted_amount || 0), 0);

            await d.run('BEGIN IMMEDIATE');
            inTx = true;

            const resolvedPatientFrom = patient_from || (ipd ? 'IPD' : 'OPD');
            const insBill = await d.run(`
                INSERT INTO billing_final_bills (
                    bill_no, bill_date, bill_time, uhid, patient_from, encounter_type,
                    ipd_number, opd_number, patient_name, gender, age, guardian_name, address, mobile_no,
                    patient_category, registration_date, admission_date, discharge_date,
                    doctor_id, doctor_name, department_name, unit_name, ward_bed,
                    discount_type, discount_percent, discount_amount, discount_reason,
                    discount_approved_by, discount_approved_at,
                    total_advance, previously_adjusted_advance,
                    payment_mode, transaction_ref_no, insurance_company, tpa_claim_no,
                    status, remarks, created_by, finalized_at, is_simulation, data_source, location_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                billNo, billDate, billTime, patient.uhid, resolvedPatientFrom, resolvedPatientFrom,
                ipd ? ipd.ipd_number : (ipd_number || null), opd ? opd.opd_number : (opd_number || null),
                patient.patient_name, patient.gender || null, patient.age || null, patient.guardian_name || null, patient.address || null, patient.phone || null,
                patient.patient_category || null, (opd && opd.visit_date) || null,
                ipd ? ipd.admission_date : null, ipd ? (ipd.actual_discharge_date || ipd.discharge_date || null) : null,
                (ipd && ipd.doctor_id) || (opd && opd.doctor_id) || null,
                (ipd && ipd.doctor_name) || (opd && opd.doctor_name) || null,
                (ipd && ipd.department_name) || (opd && opd.department_name) || null,
                (ipd && ipd.unit) || (opd && opd.unit) || null,
                ipd ? `${ipd.ward || ''} ${ipd.bed_number || ''}`.trim() : null,
                preliminaryCalc.summary.bill_discount_type,
                preliminaryCalc.summary.bill_discount_percent,
                preliminaryCalc.summary.discount_amount,
                discount_reason || null,
                preliminaryCalc.summary.discount_amount > 0 ? actor : null,
                preliminaryCalc.summary.discount_amount > 0 ? new Date().toISOString() : null,
                fromPaise(toPaise(totalAdvDeposited)), fromPaise(toPaise(prevAdvAdjusted)),
                (payment && payment.payment_mode) || 'Cash', (payment && payment.transaction_ref_no) || null,
                insurance_company || null, tpa_claim_no || null,
                isGenerate ? 'Generated' : 'Draft', remarks || null, actor,
                isGenerate ? new Date().toISOString() : null,
                simCtx.is_simulation, simCtx.data_source, simCtx.location_id
            ]);

            const billId = insBill.lastID;

            // Insert detail items (enforcing DB unique index on source_table + source_record_id!)
            for (const it of preliminaryCalc.items) {
                await d.run(`
                    INSERT INTO billing_final_bill_details (
                        bill_id, charge_category, department_name, item_code, item_name, service_date,
                        rate, quantity, gross_amount, discount_type, discount_percent, discount_amount,
                        taxable_amount, tax_rate, tax_amount, net_amount, total_amount, previous_paid,
                        source_module, source_table, source_record_id, billing_status, is_cancelled, is_manual
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
                `, [
                    billId, it.charge_category, it.department_name || null, it.item_code || null, it.item_name,
                    it.service_date || billDate, it.rate, it.quantity, it.gross_amount,
                    it.discount_type, it.discount_percent, it.discount_amount,
                    it.taxable_amount, it.tax_rate, it.tax_amount, it.net_amount, it.net_amount, it.previous_paid,
                    it.source_module || 'Manual', it.source_table || null, it.source_record_id ? String(it.source_record_id) : null,
                    isGenerate ? 'Billed' : 'Draft', it.is_manual ? 1 : 0
                ]);

                // Sync source doctor_test_order_items cleanly when Final Bill is generated (non-draft)
                if (isGenerate && it.source_table === 'doctor_test_order_items' && it.source_record_id) {
                    await d.run(`
                        UPDATE doctor_test_order_items
                        SET billing_status = 'Billed', bill_id = ?, bill_number = ?, billed_at = CURRENT_TIMESTAMP
                        WHERE id = ?
                    `, [billId, billNo, it.source_record_id]);
                }
            }

            // Record discount audit history if any discount exists
            if (preliminaryCalc.summary.discount_amount > 0) {
                await d.run(`
                    INSERT INTO billing_final_bill_discounts (
                        bill_id, bill_no, scope, discount_type, discount_percent, discount_amount, reason, approved_by
                    ) VALUES (?, ?, 'BILL', ?, ?, ?, ?, ?)
                `, [
                    billId, billNo, preliminaryCalc.summary.bill_discount_type,
                    preliminaryCalc.summary.bill_discount_percent, preliminaryCalc.summary.discount_amount,
                    discount_reason || 'Authorized Discount', actor
                ]);
            }

            // Allocate Advance Adjustments cleanly across FIFO active advances
            let remainingToAdjustP = reqAdvancePaise;
            for (const adv of availAdvRows) {
                if (remainingToAdjustP <= 0) break;
                const advAvailP = Math.max(0, toPaise(adv.amount) - toPaise(adv.adjusted_amount) - toPaise(adv.refunded_amount || 0));
                if (advAvailP <= 0) continue;
                const takeP = Math.min(advAvailP, remainingToAdjustP);
                const newAdjP = toPaise(adv.adjusted_amount) + takeP;
                const newBalP = Math.max(0, toPaise(adv.amount) - newAdjP - toPaise(adv.refunded_amount || 0));

                await d.run(`
                    INSERT INTO billing_final_bill_advance_adjustments (
                        bill_id, bill_no, advance_id, advance_no, uhid, adjusted_amount, adjusted_by, is_simulation, data_source, location_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `, [billId, billNo, adv.id, adv.advance_no, patient.uhid, fromPaise(takeP), actor, simCtx.is_simulation, simCtx.data_source, simCtx.location_id]);

                await d.run(`
                    UPDATE billing_patient_advances
                    SET adjusted_amount = ?, balance_amount = ?, status = CASE WHEN ? <= 0 THEN 'Adjusted' ELSE 'Active' END
                    WHERE id = ?
                `, [fromPaise(newAdjP), fromPaise(newBalP), newBalP, adv.id]);

                remainingToAdjustP -= takeP;
            }

            // Insert Payment BEFORE updating Final Bill status (Phase 8 requirement)
            if (immPayPaise > 0) {
                const txnNo = await getNextBillNumber('MGU-TXN-', 'FB_PAYMENT');
                await d.run(`
                    INSERT INTO billing_final_bill_payments (
                        txn_no, bill_id, bill_no, uhid, payment_date, payment_time,
                        amount, payment_mode, transaction_ref_no, received_by, remarks,
                        is_simulation, data_source, location_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `, [
                    txnNo, billId, billNo, patient.uhid, billDate, billTime,
                    fromPaise(immPayPaise), payment.payment_mode || 'Cash', payment.transaction_ref_no || null,
                    actor, payment.remarks || 'Initial Settlement Payment', simCtx.is_simulation, simCtx.data_source, simCtx.location_id
                ]);
            }

            const finalBillRow = await recomputeAndPersistBillHeader(d, billId, { finalizeNow: isGenerate, actor });

            await writeBillingAudit(d, {
                username: actor,
                action: isGenerate ? 'CREATE_FINAL_BILL' : 'SAVE_FINAL_BILL_DRAFT',
                entity_type: 'FINAL_BILL',
                entity_id: String(billId),
                reference_no: billNo,
                details: `${isGenerate ? 'Generated' : 'Saved Draft'} Final Bill ${billNo} for ${patient.uhid}. Net Payable: ₹${finalBillRow.net_payable.toFixed(2)}, Paid: ₹${finalBillRow.paid_amount.toFixed(2)}, Balance: ₹${finalBillRow.balance_amount.toFixed(2)}`,
                new_values: finalBillRow,
                is_simulation: simCtx.is_simulation,
                location_id: simCtx.location_id
            });

            const fullPayload = { success: true, bill: finalBillRow };
            if (idempotency_key) {
                await d.run(
                    `INSERT OR IGNORE INTO billing_idempotency_keys (idempotency_key, operation_type, entity_id, response_json) VALUES (?, 'FINAL_BILL_CREATE', ?, ?)`,
                    [idempotency_key, String(billId), JSON.stringify(fullPayload)]
                );
            }

            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();
            res.json(fullPayload);
        } catch (e) {
            if (inTx) { try { await d.run('ROLLBACK'); } catch (_) {} }
            billingMutex.release();
            console.error('Create Final Bill Error:', e);
            const status = String(e.message || '').includes('UNIQUE') ? 409 : 500;
            res.status(status).json({ success: false, message: status === 409 ? 'Duplicate billing blocked by database protection.' : e.message });
        }
    });

    // 8. List / Paginated Final Bills History
    router.get('/final-bills', async (req, res) => {
        try {
            if (!hasBillingAccess(req)) return res.status(403).json({ success: false, message: 'Billing access required' });
            const d = db();
            const locWhere = sqlLocWhere(req);
            const { uhid, status, from_date, to_date, q, page = 1, limit = 50 } = req.query;
            const pageNum = Math.max(1, parseInt(page, 10) || 1);
            const pageSize = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
            const offset = (pageNum - 1) * pageSize;

            let where = ` WHERE 1=1${locWhere.clause}`;
            const params = [...locWhere.params];
            if (uhid) { where += ` AND uhid = ?`; params.push(uhid); }
            if (status && status !== 'ALL') { where += ` AND status = ?`; params.push(status); }
            if (from_date) { where += ` AND bill_date >= ?`; params.push(from_date); }
            if (to_date) { where += ` AND bill_date <= ?`; params.push(to_date); }
            if (q && String(q).trim()) {
                const lk = `%${String(q).trim()}%`;
                where += ` AND (bill_no LIKE ? COLLATE NOCASE OR uhid LIKE ? COLLATE NOCASE OR opd_number LIKE ? COLLATE NOCASE OR ipd_number LIKE ? COLLATE NOCASE OR patient_name LIKE ? COLLATE NOCASE OR mobile_no LIKE ? COLLATE NOCASE)`;
                params.push(lk, lk, lk, lk, lk, lk);
            }

            const countRow = await d.get(`SELECT COUNT(*) AS total FROM billing_final_bills${where}`, params);
            const bills = await d.all(`SELECT * FROM billing_final_bills${where} ORDER BY id DESC LIMIT ? OFFSET ?`, [...params, pageSize, offset]);

            res.json({
                success: true,
                bills,
                pagination: {
                    page: pageNum,
                    limit: pageSize,
                    total: countRow?.total || 0,
                    pages: Math.ceil((countRow?.total || 0) / pageSize)
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 9. Get Full Final Bill Details (Items, Payments, Advances, Discounts, Refunds, Cancellations, Audit Logs)
    router.get('/final-bills/:id', async (req, res) => {
        try {
            if (!hasBillingAccess(req)) return res.status(403).json({ success: false, message: 'Billing access required' });
            const d = db();
            const key = req.params.id;
            const bill = await d.get(`SELECT * FROM billing_final_bills WHERE id = ? OR bill_no = ? COLLATE NOCASE`, [key, key]);
            if (!bill) return res.status(404).json({ success: false, message: 'Final Bill not found.' });
            if (!isSameLocationRecord(req, bill.location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Final Bill belongs to a different environment/location.' });
            }

            const [items, payments, advance_adjustments, discounts, refunds, cancellations, audit_logs] = await Promise.all([
                d.all(`SELECT * FROM billing_final_bill_details WHERE bill_id = ? ORDER BY id ASC`, [bill.id]),
                d.all(`SELECT * FROM billing_final_bill_payments WHERE bill_id = ? ORDER BY id DESC`, [bill.id]),
                d.all(`SELECT * FROM billing_final_bill_advance_adjustments WHERE bill_id = ? ORDER BY id ASC`, [bill.id]),
                d.all(`SELECT * FROM billing_final_bill_discounts WHERE bill_id = ? ORDER BY id DESC`, [bill.id]),
                d.all(`SELECT * FROM billing_final_bill_refunds WHERE bill_id = ? ORDER BY id DESC`, [bill.id]),
                d.all(`SELECT * FROM billing_final_bill_cancellations WHERE bill_id = ? ORDER BY id DESC`, [bill.id]),
                d.all(`SELECT * FROM billing_audit_logs WHERE (entity_type = 'FINAL_BILL' AND entity_id = ?) OR reference_no = ? ORDER BY id DESC`, [String(bill.id), bill.bill_no])
            ]);

            res.json({
                success: true,
                bill,
                items,
                payments,
                advance_adjustments,
                discounts,
                refunds,
                cancellations,
                audit_logs
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 10. Amend Draft Final Bill (blocks unauthorized silent modification of finalized bills!)
    router.put('/final-bills/:id', async (req, res) => {
        await billingMutex.acquire();
        const d = db();
        let inTx = false;
        try {
            if (!canEditBill(req)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Edit permission required to modify a Draft Final Bill.' });
            }
            const existing = await d.get(`SELECT * FROM billing_final_bills WHERE id = ? OR bill_no = ?`, [req.params.id, req.params.id]);
            if (!existing) {
                billingMutex.release();
                return res.status(404).json({ success: false, message: 'Final Bill not found.' });
            }
            if (!isSameLocationRecord(req, existing.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: Final Bill belongs to a different environment/location.' });
            }
            if (existing.status !== 'Draft') {
                billingMutex.release();
                return res.status(403).json({
                    success: false,
                    message: `Finalized bill (${existing.bill_no}, Status: ${existing.status}) cannot be modified silently. Use Payment Collection, Approved Discount, Item Cancellation, or Bill Cancellation workflows.`
                });
            }

            const { items = [], discount_type = existing.discount_type || 'AMOUNT', discount_value = 0, discount_reason = existing.discount_reason || '', remarks = existing.remarks || '' } = req.body || {};
            if (!Array.isArray(items) || items.length === 0) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'At least one item is required.' });
            }
            const actor = getActor(req);

            const hasAnyLineDisc = items.some(it => Number(it.discount_amount || 0) > 0 || Number(it.discount_percent || 0) > 0);
            if ((Number(discount_value || 0) > 0 || hasAnyLineDisc) && !canApproveSensitive(req)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Discount Approval permission required.' });
            }

            // Verify no duplicates against OTHER active bills
            for (const it of items) {
                if (it.source_table && it.source_record_id) {
                    const dupRow = await d.get(`
                        SELECT fb.bill_no FROM billing_final_bill_details dtl
                        JOIN billing_final_bills fb ON dtl.bill_id = fb.id
                        WHERE dtl.source_table = ? AND dtl.source_record_id = ? AND dtl.is_cancelled = 0
                          AND fb.status != 'Cancelled' AND fb.id != ?
                    `, [it.source_table, String(it.source_record_id), existing.id]);
                    if (dupRow) {
                        billingMutex.release();
                        return res.status(409).json({ success: false, message: `Item "${it.item_name}" already exists in Final Bill ${dupRow.bill_no}.` });
                    }
                }
            }

            const taxConfigMap = await loadTaxConfigMap(d);
            const calc = computeFinalBillTotals({ items, billDiscountType: discount_type, billDiscountValue: discount_value, taxConfigMap });

            await d.run('BEGIN IMMEDIATE');
            inTx = true;

            await d.run(`DELETE FROM billing_final_bill_details WHERE bill_id = ?`, [existing.id]);
            for (const it of calc.items) {
                await d.run(`
                    INSERT INTO billing_final_bill_details (
                        bill_id, charge_category, department_name, item_code, item_name, service_date,
                        rate, quantity, gross_amount, discount_type, discount_percent, discount_amount,
                        taxable_amount, tax_rate, tax_amount, net_amount, total_amount, previous_paid,
                        source_module, source_table, source_record_id, billing_status, is_cancelled, is_manual
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Draft', 0, ?)
                `, [
                    existing.id, it.charge_category, it.department_name || null, it.item_code || null, it.item_name,
                    it.service_date || existing.bill_date, it.rate, it.quantity, it.gross_amount,
                    it.discount_type, it.discount_percent, it.discount_amount,
                    it.taxable_amount, it.tax_rate, it.tax_amount, it.net_amount, it.net_amount, it.previous_paid,
                    it.source_module || 'Manual', it.source_table || null, it.source_record_id ? String(it.source_record_id) : null,
                    it.is_manual ? 1 : 0
                ]);
            }

            await d.run(`
                UPDATE billing_final_bills SET discount_type = ?, discount_percent = ?, discount_amount = ?, discount_reason = ?, remarks = ?
                WHERE id = ?
            `, [calc.summary.bill_discount_type, calc.summary.bill_discount_percent, calc.summary.discount_amount, discount_reason || null, remarks || null, existing.id]);

            const updated = await recomputeAndPersistBillHeader(d, existing.id, { finalizeNow: false, actor });
            await writeBillingAudit(d, {
                username: actor,
                action: 'UPDATE_DRAFT_BILL',
                entity_type: 'FINAL_BILL',
                entity_id: String(existing.id),
                reference_no: existing.bill_no,
                details: `Updated Draft Final Bill ${existing.bill_no}. New Net Payable: ₹${updated.net_payable.toFixed(2)}`,
                old_values: { gross_amount: existing.gross_amount, net_payable: existing.net_payable },
                new_values: { gross_amount: updated.gross_amount, net_payable: updated.net_payable },
                is_simulation: existing.is_simulation || 0,
                location_id: existing.location_id || getReqLocationId(req)
            });

            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();
            res.json({ success: true, bill: updated });
        } catch (e) {
            if (inTx) { try { await d.run('ROLLBACK'); } catch (_) {} }
            billingMutex.release();
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 11. Finalize a Draft Bill -> Generated / Paid
    router.post('/final-bills/:id/finalize', async (req, res) => {
        await billingMutex.acquire();
        const d = db();
        let inTx = false;
        try {
            if (!canSaveOrPay(req)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Billing save permission required to finalize Final Bill.' });
            }
            const existing = await d.get(`SELECT * FROM billing_final_bills WHERE id = ? OR bill_no = ?`, [req.params.id, req.params.id]);
            if (!existing) {
                billingMutex.release();
                return res.status(404).json({ success: false, message: 'Final Bill not found.' });
            }
            if (!isSameLocationRecord(req, existing.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: Final Bill belongs to a different environment/location.' });
            }
            if (existing.status === 'Cancelled' || existing.status === 'Refunded') {
                billingMutex.release();
                return res.status(400).json({ success: false, message: `Cannot finalize a ${existing.status} bill.` });
            }
            if (existing.status !== 'Draft') {
                billingMutex.release();
                return res.status(409).json({ success: false, message: `Bill ${existing.bill_no} is already finalized (${existing.status}).` });
            }

            const actor = getActor(req);
            await d.run('BEGIN IMMEDIATE');
            inTx = true;

            const items = await d.all(`SELECT * FROM billing_final_bill_details WHERE bill_id = ? AND is_cancelled = 0`, [existing.id]);
            for (const it of items) {
                if (it.source_table === 'doctor_test_order_items' && it.source_record_id) {
                    await d.run(`
                        UPDATE doctor_test_order_items SET billing_status = 'Billed', bill_id = ?, bill_number = ?, billed_at = CURRENT_TIMESTAMP WHERE id = ?
                    `, [existing.id, existing.bill_no, it.source_record_id]);
                }
            }

            const finalized = await recomputeAndPersistBillHeader(d, existing.id, { finalizeNow: true, actor });
            await writeBillingAudit(d, {
                username: actor,
                action: 'FINALIZE_BILL',
                entity_type: 'FINAL_BILL',
                entity_id: String(existing.id),
                reference_no: existing.bill_no,
                details: `Finalized Final Bill ${existing.bill_no} (${finalized.status}). Net Payable: ₹${finalized.net_payable.toFixed(2)}`,
                old_values: { status: existing.status },
                new_values: { status: finalized.status },
                is_simulation: existing.is_simulation || 0,
                location_id: existing.location_id || getReqLocationId(req)
            });

            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();
            res.json({ success: true, bill: finalized });
        } catch (e) {
            if (inTx) { try { await d.run('ROLLBACK'); } catch (_) {} }
            billingMutex.release();
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 12. Collect Payment / Adjust Advance Against Final Bill (Phase 7 & Phase 8)
    router.post('/final-bills/:id/payments', async (req, res) => {
        await billingMutex.acquire();
        const d = db();
        let inTx = false;
        try {
            if (!canSaveOrPay(req)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Billing permission required to collect payments.' });
            }

            const { amount = 0, payment_mode = 'Cash', transaction_ref_no = '', advance_to_adjust = 0, remarks = '', idempotency_key = null } = req.body || {};
            if (idempotency_key) {
                const prev = await d.get(`SELECT response_json FROM billing_idempotency_keys WHERE idempotency_key = ?`, [idempotency_key]);
                if (prev && prev.response_json) {
                    billingMutex.release();
                    return res.json(JSON.parse(prev.response_json));
                }
            }

            const bill = await d.get(`SELECT * FROM billing_final_bills WHERE id = ? OR bill_no = ?`, [req.params.id, req.params.id]);
            if (!bill) {
                billingMutex.release();
                return res.status(404).json({ success: false, message: 'Final Bill not found.' });
            }
            if (!isSameLocationRecord(req, bill.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: Final Bill belongs to a different environment/location.' });
            }
            if (bill.status === 'Cancelled' || bill.status === 'Refunded') {
                billingMutex.release();
                return res.status(400).json({ success: false, message: `Payments cannot be collected on a ${bill.status} bill.` });
            }

            const balancePaise = toPaise(bill.balance_amount || 0);
            const advReqPaise = clamp(toPaise(advance_to_adjust || 0), 0, balancePaise);
            const payReqPaise = toPaise(amount || 0);

            if (advReqPaise === 0 && payReqPaise <= 0) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'Enter a valid payment amount or advance adjustment.' });
            }
            if (payReqPaise + advReqPaise > balancePaise) {
                billingMutex.release();
                return res.status(400).json({
                    success: false,
                    message: `Total settlement ₹${fromPaise(payReqPaise + advReqPaise).toFixed(2)} exceeds current bill balance ₹${fromPaise(balancePaise).toFixed(2)}.`
                });
            }

            const availAdvRows = await d.all(`SELECT * FROM billing_patient_advances WHERE uhid = ? AND location_id = ? AND status = 'Active' ORDER BY id ASC`, [bill.uhid, bill.location_id || getReqLocationId(req)]);
            const totalAvailAdvPaise = availAdvRows.reduce((s, a) => s + Math.max(0, toPaise(a.amount) - toPaise(a.adjusted_amount) - toPaise(a.refunded_amount || 0)), 0);
            if (advReqPaise > totalAvailAdvPaise) {
                billingMutex.release();
                return res.status(400).json({
                    success: false,
                    message: `Advance adjustment ₹${fromPaise(advReqPaise).toFixed(2)} exceeds patient's available advance ₹${fromPaise(totalAvailAdvPaise).toFixed(2)}.`
                });
            }

            const actor = getActor(req);
            const payDate = getHospitalLocalDate();
            const payTime = getCurrentTimeStr();
            const txnNo = payReqPaise > 0 ? await getNextBillNumber('MGU-TXN-', 'FB_PAYMENT') : null;

            await d.run('BEGIN IMMEDIATE');
            inTx = true;

            // Step A: Adjust Advance FIFO inside transaction
            let remAdvP = advReqPaise;
            for (const adv of availAdvRows) {
                if (remAdvP <= 0) break;
                const availP = Math.max(0, toPaise(adv.amount) - toPaise(adv.adjusted_amount) - toPaise(adv.refunded_amount || 0));
                if (availP <= 0) continue;
                const takeP = Math.min(availP, remAdvP);
                const newAdjP = toPaise(adv.adjusted_amount) + takeP;
                const newBalP = Math.max(0, toPaise(adv.amount) - newAdjP - toPaise(adv.refunded_amount || 0));

                await d.run(`
                    INSERT INTO billing_final_bill_advance_adjustments (
                        bill_id, bill_no, advance_id, advance_no, uhid, adjusted_amount, adjusted_by, is_simulation, data_source, location_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `, [bill.id, bill.bill_no, adv.id, adv.advance_no, bill.uhid, fromPaise(takeP), actor, bill.is_simulation || 0, bill.data_source || 'REAL', bill.location_id || getReqLocationId(req)]);

                await d.run(`
                    UPDATE billing_patient_advances
                    SET adjusted_amount = ?, balance_amount = ?, status = CASE WHEN ? <= 0 THEN 'Adjusted' ELSE 'Active' END
                    WHERE id = ?
                `, [fromPaise(newAdjP), fromPaise(newBalP), newBalP, adv.id]);

                remAdvP -= takeP;
            }

            // Step B: Save Payment Record BEFORE updating bill status
            let insertedPayment = null;
            if (payReqPaise > 0) {
                const payIns = await d.run(`
                    INSERT INTO billing_final_bill_payments (
                        txn_no, bill_id, bill_no, uhid, payment_date, payment_time,
                        amount, payment_mode, transaction_ref_no, received_by, remarks,
                        idempotency_key, is_simulation, data_source, location_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `, [
                    txnNo, bill.id, bill.bill_no, bill.uhid, payDate, payTime,
                    fromPaise(payReqPaise), payment_mode, transaction_ref_no || null,
                    actor, remarks || null, idempotency_key || null, bill.is_simulation || 0, bill.data_source || 'REAL',
                    bill.location_id || getReqLocationId(req)
                ]);
                insertedPayment = await d.get(`SELECT * FROM billing_final_bill_payments WHERE id = ?`, [payIns.lastID]);
            }

            // Step C: Update Bill Totals & Status ONLY after payment insertion succeeds
            const updatedBill = await recomputeAndPersistBillHeader(d, bill.id, { finalizeNow: true, actor });
            if (payReqPaise > 0) {
                await d.run(`UPDATE billing_final_bills SET payment_mode = ?, transaction_ref_no = COALESCE(NULLIF(?,''), transaction_ref_no) WHERE id = ?`, [payment_mode, transaction_ref_no, bill.id]);
            }

            await writeBillingAudit(d, {
                username: actor,
                action: 'COLLECT_PAYMENT',
                entity_type: 'FINAL_BILL',
                entity_id: String(bill.id),
                reference_no: txnNo || bill.bill_no,
                details: `Payment ₹${fromPaise(payReqPaise).toFixed(2)} (${payment_mode}) + Advance Adj ₹${fromPaise(advReqPaise).toFixed(2)} on ${bill.bill_no}. Status: ${updatedBill.status}, Balance: ₹${updatedBill.balance_amount.toFixed(2)}`,
                old_values: { balance_amount: bill.balance_amount, status: bill.status },
                new_values: { balance_amount: updatedBill.balance_amount, status: updatedBill.status },
                is_simulation: bill.is_simulation || 0,
                location_id: bill.location_id || getReqLocationId(req)
            });

            const payload = { success: true, txn_no: txnNo, payment: insertedPayment, bill: updatedBill };
            if (idempotency_key) {
                await d.run(
                    `INSERT OR IGNORE INTO billing_idempotency_keys (idempotency_key, operation_type, entity_id, response_json) VALUES (?, 'FINAL_BILL_PAYMENT', ?, ?)`,
                    [idempotency_key, String(bill.id), JSON.stringify(payload)]
                );
            }

            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();
            res.json(payload);
        } catch (e) {
            if (inTx) { try { await d.run('ROLLBACK'); } catch (_) {} }
            billingMutex.release();
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 13. Authorized Discount Application (Bill, Department, or Service-level) (Phase 9)
    router.post('/final-bills/:id/discounts', async (req, res) => {
        await billingMutex.acquire();
        const d = db();
        let inTx = false;
        try {
            if (!canApproveSensitive(req)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Approval/Admin permission required to approve discounts.' });
            }
            const bill = await d.get(`SELECT * FROM billing_final_bills WHERE id = ? OR bill_no = ?`, [req.params.id, req.params.id]);
            if (!bill) {
                billingMutex.release();
                return res.status(404).json({ success: false, message: 'Final Bill not found.' });
            }
            if (!isSameLocationRecord(req, bill.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: Final Bill belongs to a different environment/location.' });
            }
            if (bill.status === 'Cancelled' || bill.status === 'Refunded') {
                billingMutex.release();
                return res.status(400).json({ success: false, message: `Cannot discount a ${bill.status} bill.` });
            }

            const { scope = 'BILL', target_ref = '', discount_type = 'AMOUNT', discount_value = 0, reason = '' } = req.body || {};
            if (!String(reason || '').trim()) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'Discount reason is required for audit trail.' });
            }

            const actor = getActor(req);
            const dType = String(discount_type || 'AMOUNT').toUpperCase() === 'PERCENT' ? 'PERCENT' : 'AMOUNT';
            const dVal = Number(discount_value || 0);
            if (dVal < 0) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'Discount cannot be negative.' });
            }

            await d.run('BEGIN IMMEDIATE');
            inTx = true;

            const details = await d.all(`SELECT * FROM billing_final_bill_details WHERE bill_id = ? AND is_cancelled = 0 ORDER BY id ASC`, [bill.id]);
            const taxConfigMap = await loadTaxConfigMap(d);

            let recordedDiscRs = 0;
            let recordedDiscPct = 0;

            if (scope === 'SERVICE' && target_ref) {
                const targetItem = details.find(it => String(it.id) === String(target_ref));
                if (!targetItem) throw new Error('Target service item not found on this bill.');
                const grossP = toPaise(targetItem.gross_amount);
                const newDiscP = dType === 'PERCENT'
                    ? clamp(Math.round(grossP * (clamp(dVal, 0, 100) / 100)), 0, grossP)
                    : clamp(toPaise(dVal), 0, grossP);
                const pct = grossP > 0 ? Number(((newDiscP / grossP) * 100).toFixed(2)) : 0;
                const taxableP = Math.max(0, grossP - newDiscP);
                const taxP = Math.round(taxableP * (Number(targetItem.tax_rate || 0) / 100));
                await d.run(`
                    UPDATE billing_final_bill_details
                    SET discount_type = ?, discount_percent = ?, discount_amount = ?, taxable_amount = ?, tax_amount = ?, net_amount = ?, total_amount = ?
                    WHERE id = ?
                `, [dType, pct, fromPaise(newDiscP), fromPaise(taxableP), fromPaise(taxP), fromPaise(taxableP + taxP), fromPaise(taxableP + taxP), targetItem.id]);
                recordedDiscRs = fromPaise(newDiscP);
                recordedDiscPct = pct;
            } else if (scope === 'DEPARTMENT' && target_ref) {
                const matching = details.filter(it => String(it.department_name || it.charge_category || '').toLowerCase() === String(target_ref).toLowerCase());
                if (matching.length === 0) throw new Error(`No items found matching "${target_ref}".`);
                const deptGrossP = matching.reduce((s, it) => s + toPaise(it.gross_amount), 0);
                let totalApplyP = dType === 'PERCENT'
                    ? clamp(Math.round(deptGrossP * (clamp(dVal, 0, 100) / 100)), 0, deptGrossP)
                    : clamp(toPaise(dVal), 0, deptGrossP);
                let allocated = 0;
                for (let i = 0; i < matching.length; i++) {
                    const it = matching[i];
                    const itGrossP = toPaise(it.gross_amount);
                    const itDiscP = (i === matching.length - 1)
                        ? Math.max(0, totalApplyP - allocated)
                        : (deptGrossP > 0 ? Math.round((itGrossP / deptGrossP) * totalApplyP) : 0);
                    allocated += itDiscP;
                    const taxableP = Math.max(0, itGrossP - itDiscP);
                    const taxP = Math.round(taxableP * (Number(it.tax_rate || 0) / 100));
                    const pct = itGrossP > 0 ? Number(((itDiscP / itGrossP) * 100).toFixed(2)) : 0;
                    await d.run(`
                        UPDATE billing_final_bill_details
                        SET discount_type = ?, discount_percent = ?, discount_amount = ?, taxable_amount = ?, tax_amount = ?, net_amount = ?, total_amount = ?
                        WHERE id = ?
                    `, [dType, pct, fromPaise(itDiscP), fromPaise(taxableP), fromPaise(taxP), fromPaise(taxableP + taxP), fromPaise(taxableP + taxP), it.id]);
                }
                recordedDiscRs = fromPaise(totalApplyP);
                recordedDiscPct = deptGrossP > 0 ? Number(((totalApplyP / deptGrossP) * 100).toFixed(2)) : 0;
            } else {
                // BILL scope
                const latestDetails = await d.all(`SELECT * FROM billing_final_bill_details WHERE bill_id = ? AND is_cancelled = 0`, [bill.id]);
                const preview = computeFinalBillTotals({
                    items: latestDetails.map(x => ({ ...x, preserve_gross: true })),
                    billDiscountType: dType,
                    billDiscountValue: dVal,
                    taxConfigMap
                });
                await d.run(`
                    UPDATE billing_final_bills
                    SET discount_type = ?, discount_percent = ?, discount_amount = ?, discount_reason = ?, discount_approved_by = ?, discount_approved_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                `, [dType, preview.summary.bill_discount_percent, preview.summary.discount_amount, reason.trim(), actor, bill.id]);
                recordedDiscRs = preview.summary.bill_discount_amount;
                recordedDiscPct = preview.summary.bill_discount_percent;
            }

            if (scope !== 'BILL') {
                const updatedDetails = await d.all(`SELECT * FROM billing_final_bill_details WHERE bill_id = ? AND is_cancelled = 0`, [bill.id]);
                const sumItemDisc = updatedDetails.reduce((s, x) => s + toPaise(x.discount_amount), 0);
                await d.run(`
                    UPDATE billing_final_bills SET discount_type = 'AMOUNT', discount_percent = 0, discount_amount = ?, discount_reason = ?, discount_approved_by = ?, discount_approved_at = CURRENT_TIMESTAMP WHERE id = ?
                `, [fromPaise(sumItemDisc), reason.trim(), actor, bill.id]);
            }

            await d.run(`
                INSERT INTO billing_final_bill_discounts (
                    bill_id, bill_no, scope, target_ref, discount_type, discount_percent, discount_amount, reason, approved_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [bill.id, bill.bill_no, scope, target_ref || null, dType, recordedDiscPct, recordedDiscRs, reason.trim(), actor]);

            const updatedBill = await recomputeAndPersistBillHeader(d, bill.id, { finalizeNow: bill.status !== 'Draft', actor });
            await writeBillingAudit(d, {
                username: actor,
                action: 'APPLY_DISCOUNT',
                entity_type: 'FINAL_BILL',
                entity_id: String(bill.id),
                reference_no: bill.bill_no,
                details: `Approved ${scope} discount (${dType} ${dVal}) = ₹${recordedDiscRs.toFixed(2)}. Reason: ${reason.trim()}`,
                old_values: { discount_amount: bill.discount_amount, net_payable: bill.net_payable },
                new_values: { discount_amount: updatedBill.discount_amount, net_payable: updatedBill.net_payable },
                is_simulation: bill.is_simulation || 0,
                location_id: bill.location_id || getReqLocationId(req)
            });

            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();
            res.json({ success: true, bill: updatedBill });
        } catch (e) {
            if (inTx) { try { await d.run('ROLLBACK'); } catch (_) {} }
            billingMutex.release();
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 14. Refund Against Final Bill Payment (Partial / Full Refund with Duplicate Refund Prevention) (Phase 12)
    router.post('/final-bills/:id/refund', async (req, res) => {
        await billingMutex.acquire();
        const d = db();
        let inTx = false;
        try {
            if (!canApproveSensitive(req)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Approval/Admin permission required to process refunds.' });
            }
            const { refund_amount, refund_mode = 'Cash', reason = '', payment_id = null, idempotency_key = null } = req.body || {};
            if (idempotency_key) {
                const prev = await d.get(`SELECT response_json FROM billing_idempotency_keys WHERE idempotency_key = ?`, [idempotency_key]);
                if (prev && prev.response_json) {
                    billingMutex.release();
                    return res.json(JSON.parse(prev.response_json));
                }
            }

            const bill = await d.get(`SELECT * FROM billing_final_bills WHERE id = ? OR bill_no = ?`, [req.params.id, req.params.id]);
            if (!bill) {
                billingMutex.release();
                return res.status(404).json({ success: false, message: 'Final Bill not found.' });
            }
            if (!isSameLocationRecord(req, bill.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: Final Bill belongs to a different environment/location.' });
            }
            if (!String(reason || '').trim()) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'Refund reason is required.' });
            }

            const paidPaise = toPaise(bill.paid_amount || 0);
            const alreadyRefundedPaise = toPaise(bill.refund_amount || 0);
            const maxRefundablePaise = Math.max(0, paidPaise - alreadyRefundedPaise);
            const reqRefundPaise = toPaise(refund_amount || 0);

            if (reqRefundPaise <= 0 || reqRefundPaise > maxRefundablePaise) {
                billingMutex.release();
                return res.status(400).json({
                    success: false,
                    message: `Refund amount must be between ₹0.01 and refundable paid balance ₹${fromPaise(maxRefundablePaise).toFixed(2)}.`
                });
            }

            const actor = getActor(req);
            const refundNo = await getNextBillNumber('MGU-FBREF-', 'FB_REFUND');

            await d.run('BEGIN IMMEDIATE');
            inTx = true;

            await d.run(`
                INSERT INTO billing_final_bill_refunds (
                    refund_no, refund_type, bill_id, bill_no, payment_id, uhid,
                    refund_amount, refund_mode, reason, approved_by, idempotency_key,
                    is_simulation, data_source, location_id
                ) VALUES (?, 'BILL_PAYMENT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `, [
                refundNo, bill.id, bill.bill_no, payment_id || null, bill.uhid,
                fromPaise(reqRefundPaise), refund_mode, reason.trim(), actor, idempotency_key || null,
                bill.is_simulation || 0, bill.data_source || 'REAL', bill.location_id || getReqLocationId(req)
            ]);

            const updatedBill = await recomputeAndPersistBillHeader(d, bill.id, { finalizeNow: bill.status !== 'Draft', actor });

            await writeBillingAudit(d, {
                username: actor,
                action: 'REFUND_FINAL_BILL',
                entity_type: 'FINAL_BILL',
                entity_id: String(bill.id),
                reference_no: refundNo,
                details: `Refunded ₹${fromPaise(reqRefundPaise).toFixed(2)} via ${refund_mode} on ${bill.bill_no}. Reason: ${reason.trim()}`,
                old_values: { refund_amount: bill.refund_amount, status: bill.status },
                new_values: { refund_amount: updatedBill.refund_amount, status: updatedBill.status },
                is_simulation: bill.is_simulation || 0,
                location_id: bill.location_id || getReqLocationId(req)
            });

            const payload = { success: true, refund_no: refundNo, bill: updatedBill };
            if (idempotency_key) {
                await d.run(
                    `INSERT OR IGNORE INTO billing_idempotency_keys (idempotency_key, operation_type, entity_id, response_json) VALUES (?, 'FINAL_BILL_REFUND', ?, ?)`,
                    [idempotency_key, String(bill.id), JSON.stringify(payload)]
                );
            }

            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();
            res.json(payload);
        } catch (e) {
            if (inTx) { try { await d.run('ROLLBACK'); } catch (_) {} }
            billingMutex.release();
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 15. Cancel Single Bill Service Item OR Cancel Entire Final Bill (Phase 12 — Reversal, never hard delete!)
    router.post('/final-bills/:id/items/:itemId/cancel', async (req, res) => {
        await billingMutex.acquire();
        const d = db();
        let inTx = false;
        try {
            if (!canApproveSensitive(req)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Approval/Admin permission required to cancel a bill service item.' });
            }
            const reason = String(req.body.reason || '').trim();
            if (!reason) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'Cancellation reason is required.' });
            }
            const bill = await d.get(`SELECT * FROM billing_final_bills WHERE id = ? OR bill_no = ?`, [req.params.id, req.params.id]);
            if (!bill) {
                billingMutex.release();
                return res.status(404).json({ success: false, message: 'Final Bill not found.' });
            }
            if (!isSameLocationRecord(req, bill.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: Final Bill belongs to a different environment/location.' });
            }
            if (bill.status === 'Cancelled') {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'Final Bill is already cancelled.' });
            }
            const item = await d.get(`SELECT * FROM billing_final_bill_details WHERE id = ? AND bill_id = ?`, [req.params.itemId, bill.id]);
            if (!item || item.is_cancelled) {
                billingMutex.release();
                return res.status(404).json({ success: false, message: 'Active service item not found on this bill.' });
            }

            const actor = getActor(req);
            await d.run('BEGIN IMMEDIATE');
            inTx = true;

            await d.run(`
                UPDATE billing_final_bill_details
                SET is_cancelled = 1, billing_status = 'Cancelled', cancelled_reason = ?, cancelled_by = ?, cancelled_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [reason, actor, item.id]);

            if (item.source_table === 'doctor_test_order_items' && item.source_record_id) {
                await d.run(`
                    UPDATE doctor_test_order_items SET billing_status = 'Pending Billing', bill_id = NULL, bill_number = NULL, billed_at = NULL WHERE id = ?
                `, [item.source_record_id]);
            }

            await d.run(`
                INSERT INTO billing_final_bill_cancellations (bill_id, bill_no, cancellation_type, item_id, previous_status, reason, cancelled_by)
                VALUES (?, ?, 'ITEM', ?, ?, ?, ?)
            `, [bill.id, bill.bill_no, item.id, bill.status, reason, actor]);

            const updatedBill = await recomputeAndPersistBillHeader(d, bill.id, { finalizeNow: bill.status !== 'Draft', actor });

            await writeBillingAudit(d, {
                username: actor,
                action: 'CANCEL_BILL_ITEM',
                entity_type: 'FINAL_BILL',
                entity_id: String(bill.id),
                reference_no: bill.bill_no,
                details: `Cancelled service item "${item.item_name}" on ${bill.bill_no}. Reason: ${reason}`,
                old_values: { net_payable: bill.net_payable },
                new_values: { net_payable: updatedBill.net_payable },
                is_simulation: bill.is_simulation || 0,
                location_id: bill.location_id || getReqLocationId(req)
            });

            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();
            res.json({ success: true, bill: updatedBill });
        } catch (e) {
            if (inTx) { try { await d.run('ROLLBACK'); } catch (_) {} }
            billingMutex.release();
            res.status(500).json({ success: false, message: e.message });
        }
    });

    router.post('/final-bills/:id/cancel', async (req, res) => {
        await billingMutex.acquire();
        const d = db();
        let inTx = false;
        try {
            if (!canApproveSensitive(req)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Approval/Admin permission required to cancel a Final Bill.' });
            }
            const reason = String(req.body.reason || '').trim();
            if (!reason) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'Cancellation reason is mandatory.' });
            }
            const bill = await d.get(`SELECT * FROM billing_final_bills WHERE id = ? OR bill_no = ?`, [req.params.id, req.params.id]);
            if (!bill) {
                billingMutex.release();
                return res.status(404).json({ success: false, message: 'Final Bill not found.' });
            }
            if (!isSameLocationRecord(req, bill.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: Final Bill belongs to a different environment/location.' });
            }
            if (bill.status === 'Cancelled') {
                billingMutex.release();
                return res.status(409).json({ success: false, message: 'Final Bill is already cancelled.' });
            }
            const unrefundedPaid = Math.max(0, toPaise(bill.paid_amount) - toPaise(bill.refund_amount));
            if (unrefundedPaid > 0) {
                billingMutex.release();
                return res.status(400).json({
                    success: false,
                    message: `Refund the remaining collected payment (₹${fromPaise(unrefundedPaid).toFixed(2)}) before cancelling this bill, so ledger totals remain balanced.`
                });
            }

            const actor = getActor(req);
            await d.run('BEGIN IMMEDIATE');
            inTx = true;

            // Release any advance adjustments back to active advances
            const adjs = await d.all(`SELECT * FROM billing_final_bill_advance_adjustments WHERE bill_id = ? AND is_reversed = 0`, [bill.id]);
            for (const adj of adjs) {
                const adv = await d.get(`SELECT * FROM billing_patient_advances WHERE id = ?`, [adj.advance_id]);
                if (adv) {
                    const newAdjP = Math.max(0, toPaise(adv.adjusted_amount) - toPaise(adj.adjusted_amount));
                    const newBalP = Math.max(0, toPaise(adv.amount) - newAdjP - toPaise(adv.refunded_amount || 0));
                    await d.run(`
                        UPDATE billing_patient_advances
                        SET adjusted_amount = ?, balance_amount = ?, status = CASE WHEN ? > 0 THEN 'Active' ELSE status END
                        WHERE id = ?
                    `, [fromPaise(newAdjP), fromPaise(newBalP), newBalP, adv.id]);
                }
                await d.run(`
                    UPDATE billing_final_bill_advance_adjustments SET is_reversed = 1, reversed_by = ?, reversed_at = CURRENT_TIMESTAMP WHERE id = ?
                `, [actor, adj.id]);
            }

            // Release active source links cleanly (soft cancellation — preserves audit!)
            const items = await d.all(`SELECT * FROM billing_final_bill_details WHERE bill_id = ? AND is_cancelled = 0`, [bill.id]);
            for (const it of items) {
                if (it.source_table === 'doctor_test_order_items' && it.source_record_id) {
                    await d.run(`
                        UPDATE doctor_test_order_items SET billing_status = 'Pending Billing', bill_id = NULL, bill_number = NULL, billed_at = NULL WHERE id = ?
                    `, [it.source_record_id]);
                }
            }
            await d.run(`
                UPDATE billing_final_bill_details SET is_cancelled = 1, billing_status = 'Cancelled', cancelled_reason = ?, cancelled_by = ?, cancelled_at = CURRENT_TIMESTAMP WHERE bill_id = ? AND is_cancelled = 0
            `, [reason, actor, bill.id]);

            await d.run(`
                INSERT INTO billing_final_bill_cancellations (bill_id, bill_no, cancellation_type, previous_status, reason, cancelled_by)
                VALUES (?, ?, 'BILL', ?, ?, ?)
            `, [bill.id, bill.bill_no, bill.status, reason, actor]);

            await d.run(`
                UPDATE billing_final_bills
                SET status = 'Cancelled', advance_adjusted = 0, balance_amount = 0,
                    cancellation_reason = ?, cancelled_by = ?, cancelled_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [reason, actor, bill.id]);

            await writeBillingAudit(d, {
                username: actor,
                action: 'CANCEL_FINAL_BILL',
                entity_type: 'FINAL_BILL',
                entity_id: String(bill.id),
                reference_no: bill.bill_no,
                details: `Cancelled Final Bill ${bill.bill_no}. Reason: ${reason}`,
                old_values: { status: bill.status, net_payable: bill.net_payable, advance_adjusted: bill.advance_adjusted },
                new_values: { status: 'Cancelled', advance_adjusted: 0 },
                is_simulation: bill.is_simulation || 0,
                location_id: bill.location_id || getReqLocationId(req)
            });

            const cancelledBill = await d.get(`SELECT * FROM billing_final_bills WHERE id = ?`, [bill.id]);
            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();
            res.json({ success: true, bill: cancelledBill });
        } catch (e) {
            if (inTx) { try { await d.run('ROLLBACK'); } catch (_) {} }
            billingMutex.release();
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 16. Log Final Bill Reprint Action (Phase 10 & Phase 17)
    router.post('/final-bills/:id/reprint', async (req, res) => {
        try {
            if (!hasBillingAccess(req)) return res.status(403).json({ success: false, message: 'Billing access required' });
            const d = db();
            const bill = await d.get(`SELECT * FROM billing_final_bills WHERE id = ? OR bill_no = ?`, [req.params.id, req.params.id]);
            if (!bill) return res.status(404).json({ success: false, message: 'Final Bill not found' });
            if (!isSameLocationRecord(req, bill.location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Final Bill belongs to a different environment/location.' });
            }
            const actor = getActor(req);
            await writeBillingAudit(d, {
                username: actor,
                action: 'REPRINT_FINAL_BILL',
                entity_type: 'FINAL_BILL',
                entity_id: String(bill.id),
                reference_no: bill.bill_no,
                details: `Printed / Downloaded Final Bill ${bill.bill_no}`,
                is_simulation: bill.is_simulation || 0,
                location_id: bill.location_id || getReqLocationId(req)
            });
            res.json({ success: true });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 17. Unified Billing Search (Final Bills, Procedure Receipts, Investigation Receipts, Advances) (Phase 14)
    router.get('/search', async (req, res) => {
        try {
            if (!hasBillingAccess(req)) return res.status(403).json({ success: false, message: 'Billing access required' });
            const d = db();
            const {
                type = 'FINAL_BILL', // 'FINAL_BILL' | 'PROCEDURE' | 'INVESTIGATION' | 'ADVANCE' | 'ALL'
                bill_no, uhid, opd_number, ipd_number, patient_name, mobile,
                from_date, to_date, department, status, data_source, q,
                limit = 100
            } = req.query;
            const scopeInfo = resolveBillingQueryScope(req, data_source);
            const maxRows = Math.min(300, Math.max(10, parseInt(limit, 10) || 100));
            const results = [];

            if (type === 'FINAL_BILL' || type === 'ALL') {
                const lf = locClause(scopeInfo, '');
                let sql = `SELECT id, 'FINAL_BILL' AS record_type, bill_no AS ref_no, bill_date AS record_date, bill_time AS record_time,
                                  uhid, opd_number, ipd_number, patient_name, mobile_no, department_name,
                                  gross_amount, discount_amount, tax_amount, net_payable, advance_adjusted, paid_amount, balance_amount,
                                  status, payment_mode, COALESCE(is_simulation, CASE WHEN location_id = 2 THEN 1 ELSE 0 END) AS is_simulation,
                                  CASE WHEN location_id = 2 THEN 'SIMULATION' ELSE 'REAL' END AS data_source,
                                  location_id, ${locLabelExpr('')} AS location_source, created_by
                           FROM billing_final_bills WHERE 1=1${lf.sql}`;
                const p = [...lf.params];
                if (bill_no) { sql += ` AND bill_no LIKE ? COLLATE NOCASE`; p.push(`%${bill_no.trim()}%`); }
                if (uhid) { sql += ` AND uhid LIKE ? COLLATE NOCASE`; p.push(`%${uhid.trim()}%`); }
                if (opd_number) { sql += ` AND opd_number LIKE ? COLLATE NOCASE`; p.push(`%${opd_number.trim()}%`); }
                if (ipd_number) { sql += ` AND ipd_number LIKE ? COLLATE NOCASE`; p.push(`%${ipd_number.trim()}%`); }
                if (patient_name) { sql += ` AND patient_name LIKE ? COLLATE NOCASE`; p.push(`%${patient_name.trim()}%`); }
                if (mobile) { sql += ` AND mobile_no LIKE ? COLLATE NOCASE`; p.push(`%${mobile.trim()}%`); }
                if (from_date) { sql += ` AND bill_date >= ?`; p.push(from_date); }
                if (to_date) { sql += ` AND bill_date <= ?`; p.push(to_date); }
                if (department && department !== 'ALL') { sql += ` AND department_name = ?`; p.push(department); }
                if (status && status !== 'ALL') { sql += ` AND status = ?`; p.push(status); }
                if (q && String(q).trim()) {
                    const lk = `%${String(q).trim()}%`;
                    sql += ` AND (bill_no LIKE ? COLLATE NOCASE OR uhid LIKE ? COLLATE NOCASE OR opd_number LIKE ? COLLATE NOCASE OR ipd_number LIKE ? COLLATE NOCASE OR patient_name LIKE ? COLLATE NOCASE OR mobile_no LIKE ? COLLATE NOCASE)`;
                    p.push(lk, lk, lk, lk, lk, lk);
                }
                sql += ` ORDER BY id DESC LIMIT ?`;
                p.push(maxRows);
                results.push(...(await d.all(sql, p)));
            }

            if (type === 'PROCEDURE' || type === 'ALL') {
                const lf = locClause(scopeInfo, 'rec');
                let sql = `SELECT rec.id, 'PROCEDURE' AS record_type, rec.receipt_no AS ref_no, rec.receipt_date AS record_date, rec.receipt_time AS record_time,
                                  rec.uhid, CASE WHEN UPPER(COALESCE(rec.patient_from,'')) != 'IPD' THEN rec.registration_no ELSE NULL END AS opd_number,
                                  COALESCE(rec.ipd_number, CASE WHEN UPPER(COALESCE(rec.patient_from,'')) = 'IPD' THEN rec.registration_no ELSE NULL END) AS ipd_number,
                                  rec.patient_name, rec.mobile_no, rec.department_name,
                                  rec.subtotal_amount AS gross_amount, rec.discount_amount, rec.tax_amount, rec.net_amount AS net_payable, 0 AS advance_adjusted,
                                  rec.paid_amount, CAST(COALESCE(rec.balance_amount, 0) AS REAL) AS balance_amount,
                                  rec.status, rec.payment_mode,
                                  CASE WHEN rec.location_id = 2 THEN 1 ELSE 0 END AS is_simulation,
                                  CASE WHEN rec.location_id = 2 THEN 'SIMULATION' ELSE 'REAL' END AS data_source,
                                  rec.location_id, ${locLabelExpr('rec')} AS location_source, rec.created_by
                           FROM billing_procedure_receipts rec WHERE 1=1${lf.sql}`;
                const p = [...lf.params];
                if (bill_no) { sql += ` AND rec.receipt_no LIKE ? COLLATE NOCASE`; p.push(`%${bill_no.trim()}%`); }
                if (uhid) { sql += ` AND rec.uhid LIKE ? COLLATE NOCASE`; p.push(`%${uhid.trim()}%`); }
                if (patient_name) { sql += ` AND rec.patient_name LIKE ? COLLATE NOCASE`; p.push(`%${patient_name.trim()}%`); }
                if (mobile) { sql += ` AND rec.mobile_no LIKE ? COLLATE NOCASE`; p.push(`%${mobile.trim()}%`); }
                if (from_date) { sql += ` AND rec.receipt_date >= ?`; p.push(from_date); }
                if (to_date) { sql += ` AND rec.receipt_date <= ?`; p.push(to_date); }
                if (department && department !== 'ALL') { sql += ` AND rec.department_name = ?`; p.push(department); }
                if (status && status !== 'ALL') { sql += ` AND rec.status = ?`; p.push(status); }
                if (q && String(q).trim()) {
                    const lk = `%${String(q).trim()}%`;
                    sql += ` AND (rec.receipt_no LIKE ? COLLATE NOCASE OR rec.uhid LIKE ? COLLATE NOCASE OR rec.patient_name LIKE ? COLLATE NOCASE OR rec.mobile_no LIKE ? COLLATE NOCASE)`;
                    p.push(lk, lk, lk, lk);
                }
                sql += ` ORDER BY rec.id DESC LIMIT ?`;
                p.push(maxRows);
                results.push(...(await d.all(sql, p)));
            }

            if (type === 'INVESTIGATION' || type === 'ALL') {
                const lf = locClause(scopeInfo, 'rec');
                let sql = `SELECT rec.id, 'INVESTIGATION' AS record_type, rec.receipt_no AS ref_no, rec.receipt_date AS record_date, rec.receipt_time AS record_time,
                                  rec.uhid, CASE WHEN UPPER(COALESCE(rec.patient_from,'')) != 'IPD' THEN rec.registration_no ELSE NULL END AS opd_number,
                                  COALESCE(rec.ipd_number, CASE WHEN UPPER(COALESCE(rec.patient_from,'')) = 'IPD' THEN rec.registration_no ELSE NULL END) AS ipd_number,
                                  rec.patient_name, rec.mobile_no, rec.department_name,
                                  rec.subtotal_amount AS gross_amount, rec.discount_amount, rec.tax_amount, rec.net_amount AS net_payable, 0 AS advance_adjusted,
                                  rec.paid_amount, COALESCE(rec.balance_amount, 0) AS balance_amount,
                                  rec.status, rec.payment_mode,
                                  CASE WHEN rec.location_id = 2 THEN 1 ELSE 0 END AS is_simulation,
                                  CASE WHEN rec.location_id = 2 THEN 'SIMULATION' ELSE 'REAL' END AS data_source,
                                  rec.location_id, ${locLabelExpr('rec')} AS location_source, rec.created_by
                           FROM billing_investigation_receipts rec WHERE 1=1${lf.sql}`;
                const p = [...lf.params];
                if (bill_no) { sql += ` AND rec.receipt_no LIKE ? COLLATE NOCASE`; p.push(`%${bill_no.trim()}%`); }
                if (uhid) { sql += ` AND rec.uhid LIKE ? COLLATE NOCASE`; p.push(`%${uhid.trim()}%`); }
                if (patient_name) { sql += ` AND rec.patient_name LIKE ? COLLATE NOCASE`; p.push(`%${patient_name.trim()}%`); }
                if (mobile) { sql += ` AND rec.mobile_no LIKE ? COLLATE NOCASE`; p.push(`%${mobile.trim()}%`); }
                if (from_date) { sql += ` AND rec.receipt_date >= ?`; p.push(from_date); }
                if (to_date) { sql += ` AND rec.receipt_date <= ?`; p.push(to_date); }
                if (department && department !== 'ALL') { sql += ` AND rec.department_name = ?`; p.push(department); }
                if (status && status !== 'ALL') { sql += ` AND rec.status = ?`; p.push(status); }
                if (q && String(q).trim()) {
                    const lk = `%${String(q).trim()}%`;
                    sql += ` AND (rec.receipt_no LIKE ? COLLATE NOCASE OR rec.uhid LIKE ? COLLATE NOCASE OR rec.patient_name LIKE ? COLLATE NOCASE OR rec.mobile_no LIKE ? COLLATE NOCASE)`;
                    p.push(lk, lk, lk, lk);
                }
                sql += ` ORDER BY rec.id DESC LIMIT ?`;
                p.push(maxRows);
                results.push(...(await d.all(sql, p)));
            }

            if (type === 'ADVANCE' || type === 'ALL') {
                const lf = locClause(scopeInfo, '');
                let sql = `SELECT id, 'ADVANCE' AS record_type, advance_no AS ref_no, advance_date AS record_date, '' AS record_time,
                                  uhid, opd_number, ipd_number, patient_name, '' AS mobile_no, 'Advance Desk' AS department_name,
                                  amount AS gross_amount, 0 AS discount_amount, 0 AS tax_amount, amount AS net_payable, adjusted_amount AS advance_adjusted,
                                  amount AS paid_amount, balance_amount, status, payment_mode,
                                  COALESCE(is_simulation, CASE WHEN location_id = 2 THEN 1 ELSE 0 END) AS is_simulation,
                                  CASE WHEN location_id = 2 THEN 'SIMULATION' ELSE 'REAL' END AS data_source,
                                  location_id, ${locLabelExpr('')} AS location_source, created_by
                           FROM billing_patient_advances WHERE 1=1${lf.sql}`;
                const p = [...lf.params];
                if (bill_no) { sql += ` AND advance_no LIKE ? COLLATE NOCASE`; p.push(`%${bill_no.trim()}%`); }
                if (uhid) { sql += ` AND uhid LIKE ? COLLATE NOCASE`; p.push(`%${uhid.trim()}%`); }
                if (patient_name) { sql += ` AND patient_name LIKE ? COLLATE NOCASE`; p.push(`%${patient_name.trim()}%`); }
                if (from_date) { sql += ` AND advance_date >= ?`; p.push(from_date); }
                if (to_date) { sql += ` AND advance_date <= ?`; p.push(to_date); }
                if (status && status !== 'ALL') { sql += ` AND status = ?`; p.push(status); }
                if (q && String(q).trim()) {
                    const lk = `%${String(q).trim()}%`;
                    sql += ` AND (advance_no LIKE ? COLLATE NOCASE OR uhid LIKE ? COLLATE NOCASE OR patient_name LIKE ? COLLATE NOCASE)`;
                    p.push(lk, lk, lk);
                }
                sql += ` ORDER BY id DESC LIMIT ?`;
                p.push(maxRows);
                results.push(...(await d.all(sql, p)));
            }

            results.sort((a, b) => String(b.record_date || '').localeCompare(String(a.record_date || '')));
            res.json({
                success: true,
                data_source: scopeInfo.dataSourceLabel,
                effective_scope: scopeInfo.effectiveScope,
                results: results.slice(0, maxRows)
            });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 18. All 15 Billing & Collection Reports with strict Location separation
    router.get('/reports', async (req, res) => {
        try {
            if (!canViewReports(req)) return res.status(403).json({ success: false, message: 'Billing or MIS Report permission required.' });
            const d = db();
            const reportType = String(req.query.report_type || 'daily_billing').trim();
            const fromDate = req.query.from_date || '';
            const toDate = req.query.to_date || '';
            const department = req.query.department || '';
            const status = req.query.status || '';
            const scopeInfo = resolveBillingQueryScope(req, req.query.data_source);
            const dataSource = scopeInfo.dataSourceLabel;
            const isAllLoc = scopeInfo.effectiveScope === 'ALL';

            const simWhere = (alias = 'fb', params = []) => {
                const lf = locClause(scopeInfo, alias);
                if (lf.params.length) params.push(...lf.params);
                return lf.sql;
            };

            const dateRangeWhere = (col, params) => {
                let s = '';
                if (fromDate) { s += ` AND ${col} >= ?`; params.push(fromDate); }
                if (toDate) { s += ` AND ${col} <= ?`; params.push(toDate); }
                return s;
            };

            let columns = [];
            let rows = [];
            let totals = {};
            let title = '';

            if (reportType === 'daily_billing') {
                title = 'Daily Billing Report (Final Bills)';
                const p = [];
                const w = ` WHERE fb.status != 'Cancelled' ${simWhere('fb', p)}${dateRangeWhere('fb.bill_date', p)}`;
                rows = await d.all(`
                    SELECT fb.bill_date AS date, COUNT(*) AS bill_count,
                           ROUND(SUM(fb.gross_amount), 2) AS gross_amount,
                           ROUND(SUM(fb.discount_amount), 2) AS discount_amount,
                           ROUND(SUM(fb.tax_amount), 2) AS tax_amount,
                           ROUND(SUM(fb.net_payable), 2) AS net_payable,
                           ROUND(SUM(fb.advance_adjusted), 2) AS advance_adjusted,
                           ROUND(SUM(fb.paid_amount - fb.refund_amount), 2) AS net_collected,
                           ROUND(SUM(fb.balance_amount), 2) AS balance_due,
                           ${locLabelExpr('fb')} AS location_source
                    FROM billing_final_bills fb ${w}
                    GROUP BY fb.bill_date${isAllLoc ? ', fb.location_id' : ''} ORDER BY fb.bill_date DESC
                `, p);
                columns = ['date', 'bill_count', 'gross_amount', 'discount_amount', 'tax_amount', 'net_payable', 'advance_adjusted', 'net_collected', 'balance_due'];
                if (isAllLoc) columns.push('location_source');
            } else if (reportType === 'monthly_billing') {
                title = 'Monthly Billing Report (Final Bills)';
                const p = [];
                const w = ` WHERE fb.status != 'Cancelled' ${simWhere('fb', p)}${dateRangeWhere('fb.bill_date', p)}`;
                rows = await d.all(`
                    SELECT strftime('%Y-%m', fb.bill_date) AS month, COUNT(*) AS bill_count,
                           ROUND(SUM(fb.gross_amount), 2) AS gross_amount,
                           ROUND(SUM(fb.discount_amount), 2) AS discount_amount,
                           ROUND(SUM(fb.tax_amount), 2) AS tax_amount,
                           ROUND(SUM(fb.net_payable), 2) AS net_payable,
                           ROUND(SUM(fb.paid_amount - fb.refund_amount), 2) AS net_collected,
                           ROUND(SUM(fb.balance_amount), 2) AS balance_due,
                           ${locLabelExpr('fb')} AS location_source
                    FROM billing_final_bills fb ${w}
                    GROUP BY strftime('%Y-%m', fb.bill_date)${isAllLoc ? ', fb.location_id' : ''} ORDER BY month DESC
                `, p);
                columns = ['month', 'bill_count', 'gross_amount', 'discount_amount', 'tax_amount', 'net_payable', 'net_collected', 'balance_due'];
                if (isAllLoc) columns.push('location_source');
            } else if (reportType === 'opd_billing' || reportType === 'ipd_billing') {
                const isIpdRep = reportType === 'ipd_billing';
                title = isIpdRep ? 'IPD Billing Report' : 'OPD Billing Report';
                const p = [];
                const pfFilter = isIpdRep ? `UPPER(COALESCE(fb.patient_from,'')) = 'IPD'` : `UPPER(COALESCE(fb.patient_from,'')) = 'OPD'`;
                const w = ` WHERE ${pfFilter} ${simWhere('fb', p)}${dateRangeWhere('fb.bill_date', p)}` + (status && status !== 'ALL' ? ` AND fb.status = ?` : '');
                if (status && status !== 'ALL') p.push(status);
                rows = await d.all(`
                    SELECT fb.bill_no, fb.bill_date, fb.uhid, ${isIpdRep ? 'fb.ipd_number' : 'fb.opd_number'} AS encounter_no,
                           fb.patient_name, fb.department_name, fb.doctor_name,
                           fb.gross_amount, fb.discount_amount, fb.tax_amount, fb.net_payable,
                           fb.advance_adjusted, fb.paid_amount, fb.balance_amount, fb.status,
                           CASE WHEN fb.location_id = 2 THEN 'SIMULATION' ELSE 'REAL' END AS data_source,
                           ${locLabelExpr('fb')} AS location_source
                    FROM billing_final_bills fb ${w}
                    ORDER BY fb.id DESC
                `, p);
                columns = ['bill_no', 'bill_date', 'uhid', 'encounter_no', 'patient_name', 'department_name', 'gross_amount', 'discount_amount', 'tax_amount', 'net_payable', 'advance_adjusted', 'paid_amount', 'balance_amount', 'status', 'data_source'];
                if (isAllLoc) columns.push('location_source');
            } else if (reportType === 'department_wise') {
                title = 'Department-wise Billing Report';
                const p = [];
                const w = ` WHERE fb.status != 'Cancelled' AND dtl.is_cancelled = 0 ${simWhere('fb', p)}${dateRangeWhere('fb.bill_date', p)}` + (department && department !== 'ALL' ? ` AND COALESCE(dtl.department_name, fb.department_name) = ?` : '');
                if (department && department !== 'ALL') p.push(department);
                rows = await d.all(`
                    SELECT COALESCE(dtl.department_name, fb.department_name, 'General') AS department,
                           COUNT(*) AS item_count,
                           ROUND(SUM(dtl.gross_amount), 2) AS gross_amount,
                           ROUND(SUM(dtl.discount_amount), 2) AS discount_amount,
                           ROUND(SUM(dtl.tax_amount), 2) AS tax_amount,
                           ROUND(SUM(dtl.net_amount), 2) AS net_amount,
                           ${locLabelExpr('fb')} AS location_source
                    FROM billing_final_bill_details dtl
                    JOIN billing_final_bills fb ON dtl.bill_id = fb.id
                    ${w}
                    GROUP BY COALESCE(dtl.department_name, fb.department_name, 'General')${isAllLoc ? ', fb.location_id' : ''}
                    ORDER BY net_amount DESC
                `, p);
                columns = ['department', 'item_count', 'gross_amount', 'discount_amount', 'tax_amount', 'net_amount'];
                if (isAllLoc) columns.push('location_source');
            } else if (['investigation_billing', 'radiology_billing', 'ot_billing'].includes(reportType)) {
                const catMap = {
                    investigation_billing: ['Laboratory', 'Investigation Billing Report'],
                    radiology_billing: ['Radiology', 'Radiology Billing Report'],
                    ot_billing: ['OT', 'OT Billing Report']
                };
                const [catFilter, repTitle] = catMap[reportType];
                title = repTitle;
                const p = [catFilter];
                const w = ` WHERE dtl.charge_category = ? AND dtl.is_cancelled = 0 AND fb.status != 'Cancelled' ${simWhere('fb', p)}${dateRangeWhere('fb.bill_date', p)}`;
                rows = await d.all(`
                    SELECT fb.bill_no, fb.bill_date, fb.uhid, fb.patient_name, dtl.item_code, dtl.item_name,
                           dtl.quantity, dtl.rate, dtl.gross_amount, dtl.discount_amount, dtl.tax_amount, dtl.net_amount,
                           dtl.source_module, fb.status,
                           CASE WHEN fb.location_id = 2 THEN 'SIMULATION' ELSE 'REAL' END AS data_source,
                           ${locLabelExpr('fb')} AS location_source
                    FROM billing_final_bill_details dtl
                    JOIN billing_final_bills fb ON dtl.bill_id = fb.id ${w}
                    ORDER BY fb.id DESC, dtl.id ASC
                `, p);
                columns = ['bill_no', 'bill_date', 'uhid', 'patient_name', 'item_code', 'item_name', 'quantity', 'gross_amount', 'discount_amount', 'tax_amount', 'net_amount', 'source_module', 'data_source'];
                if (isAllLoc) columns.push('location_source');
            } else if (reportType === 'pharmacy_billing') {
                title = 'Pharmacy Billing Report';
                const p = [];
                const w = ` WHERE COALESCE(ps.status, 'Completed') != 'Cancelled' ${simWhere('ps', p)}${dateRangeWhere("DATE(ps.sale_date)", p)}`;
                rows = await d.all(`
                    SELECT ps.invoice_number, DATE(ps.sale_date) AS sale_date, ps.patient_type, ps.uhid,
                           ps.ipd_number, ps.opd_number, ps.patient_name, ps.gross_amount, ps.discount_amount,
                           ROUND(COALESCE(ps.cgst_amount,0)+COALESCE(ps.sgst_amount,0)+COALESCE(ps.igst_amount,0), 2) AS tax_amount,
                           ps.net_amount, ps.paid_amount, ps.balance_amount, ps.payment_mode, ps.payment_status,
                           CASE WHEN ps.location_id = 2 THEN 'SIMULATION' ELSE 'REAL' END AS data_source,
                           ${locLabelExpr('ps')} AS location_source
                    FROM pharmacy_sales ps
                    ${w}
                    ORDER BY ps.id DESC
                `, p);
                columns = ['invoice_number', 'sale_date', 'patient_type', 'uhid', 'patient_name', 'gross_amount', 'discount_amount', 'tax_amount', 'net_amount', 'paid_amount', 'balance_amount', 'payment_mode', 'payment_status', 'data_source'];
                if (isAllLoc) columns.push('location_source');
            } else if (reportType === 'daily_collection') {
                title = 'Daily Collection Report (Final Bill Payments)';
                const p = [];
                const w = ` WHERE fp.is_reversed = 0 ${simWhere('fp', p)}${dateRangeWhere('fp.payment_date', p)}`;
                rows = await d.all(`
                    SELECT fp.payment_date, fp.payment_mode, COUNT(*) AS txn_count,
                           ROUND(SUM(fp.amount), 2) AS total_collected,
                           CASE WHEN fp.location_id = 2 THEN 'SIMULATION' ELSE 'REAL' END AS data_source,
                           ${locLabelExpr('fp')} AS location_source
                    FROM billing_final_bill_payments fp ${w}
                    GROUP BY fp.payment_date, fp.payment_mode, fp.location_id
                    ORDER BY fp.payment_date DESC, total_collected DESC
                `, p);
                columns = ['payment_date', 'payment_mode', 'txn_count', 'total_collected', 'data_source'];
                if (isAllLoc) columns.push('location_source');
            } else if (reportType === 'outstanding') {
                title = 'Outstanding Balance Report';
                const p = [];
                const w = ` WHERE fb.balance_amount > 0.009 AND fb.status IN ('Generated', 'Partially Paid', 'Outstanding', 'Draft') ${simWhere('fb', p)}${dateRangeWhere('fb.bill_date', p)}`;
                rows = await d.all(`
                    SELECT fb.bill_no, fb.bill_date, fb.patient_from, fb.uhid, fb.opd_number, fb.ipd_number,
                           fb.patient_name, fb.mobile_no, fb.department_name, fb.net_payable,
                           fb.advance_adjusted, fb.paid_amount, fb.balance_amount, fb.status,
                           CASE WHEN fb.location_id = 2 THEN 'SIMULATION' ELSE 'REAL' END AS data_source,
                           ${locLabelExpr('fb')} AS location_source
                    FROM billing_final_bills fb ${w}
                    ORDER BY fb.balance_amount DESC, fb.bill_date ASC
                `, p);
                columns = ['bill_no', 'bill_date', 'patient_from', 'uhid', 'patient_name', 'mobile_no', 'net_payable', 'advance_adjusted', 'paid_amount', 'balance_amount', 'status', 'data_source'];
                if (isAllLoc) columns.push('location_source');
            } else if (reportType === 'discount') {
                title = 'Authorized Discount Report';
                const p = [];
                const w = ` WHERE fb.status != 'Cancelled' ${simWhere('fb', p)}${dateRangeWhere('fb.bill_date', p)}`;
                rows = await d.all(`
                    SELECT fd.bill_no, fb.bill_date, fb.uhid, fb.patient_name, fd.scope, fd.target_ref,
                           fd.discount_type, fd.discount_percent, fd.discount_amount, fd.reason,
                           fd.approved_by, fd.approved_at,
                           CASE WHEN fb.location_id = 2 THEN 'SIMULATION' ELSE 'REAL' END AS data_source,
                           ${locLabelExpr('fb')} AS location_source
                    FROM billing_final_bill_discounts fd
                    JOIN billing_final_bills fb ON fd.bill_id = fb.id ${w}
                    ORDER BY fd.id DESC
                `, p);
                columns = ['bill_no', 'bill_date', 'uhid', 'patient_name', 'scope', 'target_ref', 'discount_type', 'discount_percent', 'discount_amount', 'reason', 'approved_by', 'data_source'];
                if (isAllLoc) columns.push('location_source');
            } else if (reportType === 'refund') {
                title = 'Refund Report (Final Bills & Advances)';
                const p = [];
                const w = ` WHERE 1=1 ${simWhere('rf', p)}${dateRangeWhere('DATE(rf.refund_date)', p)}`;
                rows = await d.all(`
                    SELECT rf.refund_no, DATE(rf.refund_date) AS refund_date, rf.refund_type,
                           COALESCE(rf.bill_no, adv.advance_no) AS reference_no, rf.uhid,
                           COALESCE(p.patient_name, '') AS patient_name, rf.refund_amount, rf.refund_mode,
                           rf.reason, rf.approved_by,
                           CASE WHEN rf.location_id = 2 THEN 'SIMULATION' ELSE 'REAL' END AS data_source,
                           ${locLabelExpr('rf')} AS location_source
                    FROM billing_final_bill_refunds rf
                    LEFT JOIN patients p ON rf.uhid = p.uhid
                    LEFT JOIN billing_patient_advances adv ON rf.advance_id = adv.id
                    ${w}
                    ORDER BY rf.id DESC
                `, p);
                columns = ['refund_no', 'refund_date', 'refund_type', 'reference_no', 'uhid', 'patient_name', 'refund_amount', 'refund_mode', 'reason', 'approved_by', 'data_source'];
                if (isAllLoc) columns.push('location_source');
            } else if (reportType === 'payment_mode') {
                title = 'Payment Mode Collection Report';
                const p = [];
                const w = ` WHERE fp.is_reversed = 0 ${simWhere('fp', p)}${dateRangeWhere('fp.payment_date', p)}`;
                rows = await d.all(`
                    SELECT fp.payment_mode, COUNT(*) AS payment_count, ROUND(SUM(fp.amount), 2) AS total_amount,
                           CASE WHEN fp.location_id = 2 THEN 'SIMULATION' ELSE 'REAL' END AS data_source,
                           ${locLabelExpr('fp')} AS location_source
                    FROM billing_final_bill_payments fp ${w}
                    GROUP BY fp.payment_mode, fp.location_id
                    ORDER BY total_amount DESC
                `, p);
                columns = ['payment_mode', 'payment_count', 'total_amount', 'data_source'];
                if (isAllLoc) columns.push('location_source');
            } else if (reportType === 'advance_deposit') {
                title = 'Advance Deposit Report';
                const p = [];
                const w = ` WHERE 1=1 ${simWhere('adv', p)}${dateRangeWhere('adv.advance_date', p)}`;
                rows = await d.all(`
                    SELECT adv.advance_no, adv.advance_date, adv.uhid, adv.ipd_number, adv.patient_name,
                           adv.amount AS deposited_amount, adv.adjusted_amount, COALESCE(adv.refunded_amount, 0) AS refunded_amount,
                           ROUND(MAX(0, adv.amount - adv.adjusted_amount - COALESCE(adv.refunded_amount,0)), 2) AS available_balance,
                           adv.payment_mode, adv.status, adv.created_by,
                           CASE WHEN adv.location_id = 2 THEN 'SIMULATION' ELSE 'REAL' END AS data_source,
                           ${locLabelExpr('adv')} AS location_source
                    FROM billing_patient_advances adv ${w}
                    ORDER BY adv.id DESC
                `, p);
                columns = ['advance_no', 'advance_date', 'uhid', 'ipd_number', 'patient_name', 'deposited_amount', 'adjusted_amount', 'refunded_amount', 'available_balance', 'payment_mode', 'status', 'data_source'];
                if (isAllLoc) columns.push('location_source');
            }

            // Compute numeric column summary totals cleanly
            const sumKeys = ['gross_amount', 'discount_amount', 'tax_amount', 'net_payable', 'net_amount', 'advance_adjusted', 'paid_amount', 'net_collected', 'balance_due', 'balance_amount', 'total_collected', 'total_amount', 'refund_amount', 'deposited_amount', 'adjusted_amount', 'refunded_amount', 'available_balance', 'bill_count', 'item_count', 'txn_count', 'payment_count'];
            for (const k of sumKeys) {
                if (columns.includes(k)) {
                    totals[k] = fromPaise(rows.reduce((acc, r) => acc + toPaise(r[k] || 0), 0));
                }
            }

            res.json({
                success: true,
                report_type: reportType,
                title,
                data_source: dataSource,
                effective_scope: scopeInfo.effectiveScope,
                location_id: scopeInfo.locationId,
                columns,
                rows,
                totals
            });
        } catch (e) {
            console.error('Billing Report Error:', e);
            res.status(500).json({ success: false, message: e.message });
        }
    });
}

module.exports = { registerFinalBillRoutes };
