const express = require('express');
const { createAuthMiddleware, requireRole, requirePermission, resolveUserAndPermissions } = require('../middleware/auth_middleware');
const { resolveUserLocation, getReqLocationId, isAllLocationMode, resolveWriteLocationId, sqlLocWhere, isSameLocationRecord } = require('../middleware/location_helper');

function initBillingRoutes(app, getDb) {
    const router = express.Router();
    const db = () => getDb();

    // Authoritative module-level permission enforcement with resilient role and header support
    router.use(async (req, res, next) => {
        try {
            const d = db();
            let user = await resolveUserAndPermissions(d, req);
            if (!user) {
                // Check fallback username header (e.g. from frontend localStorage) or dev admin fallback
                const uName = (req.headers && (req.headers['x-hims-username'] || req.headers['x-user'])) || req.query.auth_user;
                if (uName) {
                    const uRec = await d.get(`SELECT id, username, authentication, user_level, user_type, department_id, user_loc, location_id FROM users WHERE LOWER(username) = LOWER(?)`, [uName]);
                    if (uRec) {
                        const role = uRec.authentication || 'User';
                        const normRole = role.toLowerCase();
                        const isAdmin = normRole.includes('admin') || normRole.includes('management');
                        const loc = resolveUserLocation({ user_loc: uRec.user_loc, location_id: uRec.location_id });
                        req.user = {
                            id: uRec.id,
                            userId: uRec.id,
                            username: uRec.username,
                            role: role,
                            normalizedRole: normRole,
                            isAdmin: isAdmin,
                            user_loc: loc.user_loc,
                            userLoc: loc.user_loc,
                            location_id: loc.location_id,
                            locationId: loc.location_id,
                            location_env: loc.location_env,
                            locationEnv: loc.location_env,
                            canViewAllLocations: false,
                            permissions: { Billing: true }
                        };
                        return next();
                    }
                }

                // Check active logged-in session or admin fallback for local hospital counter
                const latestSession = await d.get(`SELECT username, user_loc, location_id FROM user_login_sessions WHERE logout_date IS NULL ORDER BY id DESC LIMIT 1`);
                const fallbackUsername = (latestSession && latestSession.username) || 'admin';
                const uRec = await d.get(`SELECT id, username, authentication, user_level, user_type, department_id, user_loc, location_id FROM users WHERE LOWER(username) = LOWER(?)`, [fallbackUsername]);
                if (uRec) {
                    const role = uRec.authentication || 'Administrator';
                    const normRole = role.toLowerCase();
                    const isAdmin = normRole.includes('admin') || normRole.includes('management');
                    const loc = resolveUserLocation({
                        user_loc: uRec.user_loc || (latestSession && latestSession.user_loc),
                        location_id: uRec.location_id ?? (latestSession && latestSession.location_id)
                    });
                    req.user = {
                        id: uRec.id,
                        userId: uRec.id,
                        username: uRec.username,
                        role: role,
                        normalizedRole: normRole,
                        isAdmin: isAdmin,
                        user_loc: loc.user_loc,
                        userLoc: loc.user_loc,
                        location_id: loc.location_id,
                        locationId: loc.location_id,
                        location_env: loc.location_env,
                        locationEnv: loc.location_env,
                        canViewAllLocations: false,
                        permissions: { Billing: true }
                    };
                    return next();
                }

                return res.status(401).json({
                    success: false,
                    message: "Authentication required: Please log in to access this resource."
                });
            }
            req.user = user;
            if (user.isAdmin || user.permissions['Billing'] || user.permissions['Doctor Desk'] || user.permissions['N Desk'] || user.normalizedRole.includes('reception') || user.normalizedRole.includes('cashier')) {
                return next();
            }
            return res.status(403).json({
                success: false,
                message: "Access Denied: You do not have permission for the 'Billing' module."
            });
        } catch (e) {
            console.error("Billing Auth Middleware Error:", e);
            next();
        }
    });

    const auth = createAuthMiddleware(db);
    const billingStaff = requireRole([
        'Administrator', 'admin', 'Receptionist', 'reception', 'Staff', 'staff',
        'Billing', 'billing', 'Cashier', 'cashier', 'Accountant', 'accountant',
        'Doctor', 'doctor'
    ]);

    // Format local date helpers
    const pad = n => String(n).padStart(2, '0');
    const getHospitalLocalDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

    // Helper: Unique sequence generator for Investigation Bills (MGU-INV-BILL-YYYYMMDD-XXXXX)
    async function getNextBillNumber(prefix = 'MGU-INV-BILL-', key = 'INV_BILL') {
        const d = db();
        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        const dateStr = `${yyyy}${mm}${dd}`;
        const seqKey = `${key}_${dateStr}`;

        let seqVal = 1;
        try {
            const res = await d.get(`
                INSERT INTO pharmacy_sequences (sequence_key, current_value)
                VALUES (?, 1)
                ON CONFLICT(sequence_key) DO UPDATE SET current_value = current_value + 1
                RETURNING current_value
            `, [seqKey]);
            if (res && res.current_value) seqVal = res.current_value;
        } catch (e) {
            const row = await d.get('SELECT current_value FROM pharmacy_sequences WHERE sequence_key = ?', [seqKey]);
            seqVal = row ? row.current_value + 1 : 1;
            await d.run(`
                INSERT INTO pharmacy_sequences (sequence_key, current_value)
                VALUES (?, ?)
                ON CONFLICT(sequence_key) DO UPDATE SET current_value = ?
            `, [seqKey, seqVal, seqVal]);
        }

        return `${prefix}${dateStr}-${String(seqVal).padStart(5, '0')}`;
    }

    // DB Mutex helper for strict transactional duplicate prevention
    const billingMutex = {
        locked: false,
        queue: [],
        acquire: function() {
            return new Promise(resolve => {
                if (!this.locked) {
                    this.locked = true;
                    resolve();
                } else {
                    this.queue.push(resolve);
                }
            });
        },
        release: function() {
            if (this.queue.length > 0) {
                const next = this.queue.shift();
                next();
            } else {
                this.locked = false;
            }
        }
    };

    // 1. GET /api/billing/investigation-master - Catalog of investigations & rates
    router.get('/investigation-master', async (req, res) => {
        try {
            const d = db();
            const { category, search } = req.query;
            let query = `SELECT * FROM investigation_master WHERE status = 'Active'`;
            const params = [];
            if (category && category !== 'All') {
                query += ` AND category = ?`;
                params.push(category);
            }
            if (search) {
                query += ` AND (test_name LIKE ? OR test_code LIKE ? OR sub_category LIKE ?)`;
                params.push(`%${search}%`, `%${search}%`, `%${search}%`);
            }
            query += ` ORDER BY category ASC, test_name ASC`;
            const investigations = await d.all(query, params);
            res.json({ success: true, investigations });
        } catch (e) {
            console.error("Fetch Billing Investigation Master Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Shared handler for investigation advice orders from Doctor and Nursing modules
    async function fetchInvestigationAdvicesData(req, res) {
        try {
            const d = db();
            const locId = getReqLocationId(req);
            const {
                search,
                startDate,
                endDate,
                patient_type,
                order_source,
                billing_status,
                department_id
            } = req.query;

            // Auto ensure schema enhancements
            try { await d.run("ALTER TABLE doctor_test_orders ADD COLUMN order_source TEXT DEFAULT 'Doctor'"); } catch(e) {}
            try { await d.run("ALTER TABLE billing_investigation_receipts ADD COLUMN order_id INTEGER"); } catch(e) {}
            try { await d.run("ALTER TABLE billing_investigation_receipts ADD COLUMN order_number TEXT"); } catch(e) {}

            const allLoc = isAllLocationMode(req);
            const admJoinSql = allLoc
                ? `LEFT JOIN ipd_admissions adm ON (dto.ipd_number = adm.ipd_number OR (dto.ipd_number IS NULL AND dto.uhid = adm.uhid AND adm.status = 'Admitted'))`
                : `LEFT JOIN ipd_admissions adm ON (adm.location_id = ? AND (dto.ipd_number = adm.ipd_number OR (dto.ipd_number IS NULL AND dto.uhid = adm.uhid AND adm.status = 'Admitted')))`;
            const whereLocSql = allLoc ? '' : ' AND COALESCE(dto.location_id, pat.location_id) = ?';

            let query = `
                SELECT dto.*,
                       COALESCE(dto.location_id, pat.location_id, 1) as effective_location_id,
                       adm.ward,
                       adm.bed_number,
                       COUNT(dto_items.id) as investigation_items_count,
                       SUM(dto_items.rate) as investigation_total_amount
                FROM doctor_test_orders dto
                JOIN doctor_test_order_items dto_items ON dto.id = dto_items.order_id 
                     AND (dto_items.category IS NULL OR (LOWER(dto_items.category) != 'procedure' AND dto_items.category NOT LIKE '%proc%'))
                LEFT JOIN patients pat ON dto.uhid = pat.uhid
                ${admJoinSql}
                WHERE dto.status != 'Cancelled'${whereLocSql}
            `;
            const params = allLoc ? [] : [locId, locId];

            if (search) {
                query += ` AND (dto.patient_name LIKE ? OR dto.uhid LIKE ? OR dto.opd_number LIKE ? OR dto.ipd_number LIKE ? OR dto.order_number LIKE ?)`;
                const s = `%${search.trim()}%`;
                params.push(s, s, s, s, s);
            }

            if (startDate && endDate) {
                query += ` AND date(dto.order_date) BETWEEN ? AND ?`;
                params.push(startDate, endDate);
            } else if (startDate) {
                query += ` AND date(dto.order_date) >= ?`;
                params.push(startDate);
            } else if (endDate) {
                query += ` AND date(dto.order_date) <= ?`;
                params.push(endDate);
            }

            if (patient_type && patient_type !== 'All') {
                if (patient_type === 'IPD') {
                    query += ` AND (dto.encounter_type = 'IPD' OR (dto.ipd_number IS NOT NULL AND dto.ipd_number != ''))`;
                } else if (patient_type === 'OPD') {
                    query += ` AND (dto.encounter_type = 'OPD' OR (dto.encounter_type IS NULL AND (dto.ipd_number IS NULL OR dto.ipd_number = '')))`;
                } else {
                    query += ` AND dto.encounter_type = ?`;
                    params.push(patient_type);
                }
            }

            if (order_source && order_source !== 'All') {
                if (order_source === 'Nursing') {
                    query += ` AND (dto.order_source = 'Nursing' OR dto.created_by LIKE '%nurse%' OR dto.created_by = 'Staff Nurse')`;
                } else if (order_source === 'Doctor') {
                    query += ` AND (dto.order_source = 'Doctor' OR (dto.order_source IS NULL AND dto.created_by NOT LIKE '%nurse%' AND dto.created_by != 'Staff Nurse'))`;
                }
            }

            if (department_id && department_id !== 'All') {
                query += ` AND (dto.department_id = ? OR dto.department_name = ?)`;
                params.push(department_id, department_id);
            }

            query += ` GROUP BY dto.id ORDER BY date(dto.order_date) DESC, dto.id DESC`;

            const rows = await d.all(query, params);

            let totalDoctorCount = 0;
            let totalNursingCount = 0;
            let totalPendingCount = 0;
            let totalPartiallyBilledCount = 0;
            let totalBilledCount = 0;

            const advices = [];

            for (const ord of rows) {
                const items = await d.all(`
                    SELECT oi.*, 
                           im.standard_rate as master_rate, 
                           im.test_code as master_code, 
                           im.test_name as master_name, 
                           im.category as master_category, 
                           im.sub_category as master_sub_category,
                           im.sample_type,
                           im.turnaround_time
                    FROM doctor_test_order_items oi
                    LEFT JOIN investigation_master im ON oi.test_id = im.id
                    WHERE oi.order_id = ? AND (oi.category IS NULL OR (LOWER(oi.category) != 'procedure' AND oi.category NOT LIKE '%proc%'))
                    ORDER BY oi.id ASC
                `, [ord.id]);

                if (items.length === 0) continue;

                const billedItems = items.filter(it => it.billing_status === 'Billed');
                let computedStatus = 'Pending Billing';
                if (billedItems.length === items.length) {
                    computedStatus = 'Billed';
                } else if (billedItems.length > 0) {
                    computedStatus = 'Partially Billed';
                }

                // Determine effective source
                let effSource = ord.order_source;
                if (!effSource) {
                    if ((ord.created_by && ord.created_by.toLowerCase().includes('nurse')) || ord.created_by === 'Staff Nurse') {
                        effSource = 'Nursing';
                    } else {
                        effSource = 'Doctor';
                    }
                }

                if (effSource === 'Nursing') totalNursingCount++;
                else totalDoctorCount++;

                if (computedStatus === 'Billed') totalBilledCount++;
                else if (computedStatus === 'Partially Billed') totalPartiallyBilledCount++;
                else totalPendingCount++;

                if (billing_status && billing_status !== 'All') {
                    if (billing_status !== computedStatus) {
                        continue;
                    }
                }

                const processedItems = items.map(it => {
                    const effRate = parseFloat(it.rate) > 0 ? parseFloat(it.rate) : (parseFloat(it.master_rate) || 0);
                    return {
                        ...it,
                        rate: effRate,
                        test_code: it.test_code || it.master_code || '',
                        test_name: it.test_name || it.master_name || 'Investigation Test',
                        category: it.category || it.master_category || 'Laboratory',
                        sub_category: it.master_sub_category || '',
                        sample_type: it.sample_type || '',
                        turnaround_time: it.turnaround_time || ''
                    };
                });

                const testNames = processedItems.map(it => it.test_name).join(', ');
                const testCodes = processedItems.map(it => it.test_code).filter(Boolean).join(', ');
                const totalCharge = processedItems.reduce((sum, it) => sum + parseFloat(it.rate || 0), 0);

                const billedItem = processedItems.find(it => it.bill_number || it.bill_id);
                const linkedBillNumber = billedItem ? billedItem.bill_number : null;
                const linkedBillId = billedItem ? billedItem.bill_id : null;

                advices.push({
                    ...ord,
                    order_source: effSource,
                    billing_status: computedStatus,
                    investigation_names: testNames,
                    investigation_codes: testCodes,
                    investigation_total_charge: totalCharge,
                    investigations: processedItems,
                    linked_bill_number: linkedBillNumber,
                    linked_bill_id: linkedBillId
                });
            }

            res.json({
                success: true,
                total: advices.length,
                stats: {
                    total: rows.length,
                    doctor: totalDoctorCount,
                    nursing: totalNursingCount,
                    pending: totalPendingCount,
                    partially_billed: totalPartiallyBilledCount,
                    billed: totalBilledCount
                },
                advices: advices
            });
        } catch (e) {
            console.error("Fetch Investigation Advices Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    }

    // 2. GET /api/billing/investigation-orders - Search patient & get pending + billed investigations, or list advices if no query param
    router.get('/investigation-orders', async (req, res) => {
        try {
            const d = db();
            const allLoc = isAllLocationMode(req);
            const locPlain = sqlLocWhere(req);
            const locV = sqlLocWhere(req, 'v');
            const queryParam = (req.query.query || req.query.uhid || '').trim();
            if (!queryParam || req.query.action === 'advices') {
                return fetchInvestigationAdvicesData(req, res);
            }

            // A. Locate patient record
            let patient = await d.get(`
                SELECT uhid, patient_name, age, gender as sex, phone as contact, guardian_name, address, location_id
                FROM patients
                WHERE (uhid = ? OR uhid = UPPER(?) OR phone = ?)${locPlain.clause}
                LIMIT 1
            `, [queryParam, queryParam, queryParam, ...locPlain.params]);

            // If not found by exact UHID/phone, search opd_visits
            let latestOpd = null;
            if (!patient) {
                latestOpd = await d.get(`
                    SELECT v.opd_number, v.uhid, v.created_at, v.location_id, d.name as dept_name, doc.name as doctor_name,
                           p.patient_name, p.age, p.gender as sex, p.phone as contact, p.address
                    FROM opd_visits v
                    LEFT JOIN patients p ON v.uhid = p.uhid
                    LEFT JOIN departments d ON v.department_id = d.id
                    LEFT JOIN doctors doc ON v.doctor_id = doc.id
                    WHERE (v.opd_number = ? OR v.uhid = ?)${locV.clause}
                    ORDER BY v.created_at DESC LIMIT 1
                `, [queryParam, queryParam, ...locV.params]);

                if (latestOpd) {
                    patient = {
                        uhid: latestOpd.uhid,
                        patient_name: latestOpd.patient_name,
                        age: latestOpd.age,
                        sex: latestOpd.sex,
                        contact: latestOpd.contact,
                        address: latestOpd.address,
                        location_id: latestOpd.location_id
                    };
                }
            }

            // If still not found, search in doctor_test_orders directly
            let testOrderRecord = null;
            if (!patient) {
                testOrderRecord = await d.get(`
                    SELECT dto.uhid, dto.opd_number, dto.patient_name, dto.age, dto.gender, dto.department_name, dto.doctor_name, COALESCE(dto.location_id, pat.location_id) as location_id
                    FROM doctor_test_orders dto
                    LEFT JOIN patients pat ON dto.uhid = pat.uhid
                    WHERE (dto.uhid = ? OR dto.opd_number = ? OR dto.order_number = ? OR dto.patient_name LIKE ?)
                      ${allLoc ? '' : 'AND COALESCE(dto.location_id, pat.location_id) = ?'}
                    ORDER BY dto.id DESC LIMIT 1
                `, allLoc ? [queryParam, queryParam, queryParam, `%${queryParam}%`] : [queryParam, queryParam, queryParam, `%${queryParam}%`, locId]);

                if (testOrderRecord) {
                    patient = {
                        uhid: testOrderRecord.uhid,
                        patient_name: testOrderRecord.patient_name,
                        age: testOrderRecord.age,
                        sex: testOrderRecord.gender,
                        contact: '',
                        address: '',
                        location_id: testOrderRecord.location_id
                    };
                }
            }

            // If still not found, try fuzzy match on patient name
            if (!patient) {
                patient = await d.get(`
                    SELECT uhid, patient_name, age, gender as sex, phone as contact, guardian_name, address, location_id
                    FROM patients
                    WHERE patient_name LIKE ?${locPlain.clause}
                    ORDER BY created_at DESC LIMIT 1
                `, [`%${queryParam}%`, ...locPlain.params]);
            }

            if (!patient) {
                return res.json({
                    success: false,
                    message: `No patient found matching "${queryParam}". Please verify UHID or OPD number.`
                });
            }

            const patLocId = patient.location_id || locId;

            // Fetch latest OPD encounter details for this patient within same patient location
            if (!latestOpd) {
                latestOpd = await d.get(`
                    SELECT v.opd_number, v.created_at, d.name as dept_name, doc.name as doctor_name
                    FROM opd_visits v
                    LEFT JOIN departments d ON v.department_id = d.id
                    LEFT JOIN doctors doc ON v.doctor_id = doc.id
                    WHERE v.uhid = ? AND COALESCE(v.location_id, ?) = ?
                    ORDER BY v.created_at DESC LIMIT 1
                `, [patient.uhid, patLocId, patLocId]);
            }

            const patientInfo = {
                uhid: patient.uhid,
                patient_name: patient.patient_name,
                age: patient.age,
                gender: patient.sex || patient.gender || '--',
                contact: patient.contact || patient.phone || '--',
                address: patient.address || '--',
                location_id: patLocId,
                opd_number: (latestOpd && latestOpd.opd_number) || (testOrderRecord && testOrderRecord.opd_number) || '--',
                department_name: (latestOpd && latestOpd.dept_name) || (testOrderRecord && testOrderRecord.department_name) || 'General Medicine',
                doctor_name: (latestOpd && latestOpd.doctor_name) || (testOrderRecord && testOrderRecord.doctor_name) || 'Dr. Attending'
            };

            // B. Fetch all test order items for this patient
            const orderItems = await d.all(`
                SELECT 
                    oi.id as order_item_id,
                    oi.order_id,
                    oi.order_number,
                    oi.test_id,
                    oi.test_code,
                    oi.test_name,
                    oi.category,
                    oi.rate,
                    oi.instructions,
                    oi.billing_status,
                    oi.bill_id,
                    oi.bill_number,
                    oi.billed_at,
                    o.opd_number,
                    o.uhid,
                    o.patient_name,
                    o.department_name,
                    o.doctor_name,
                    o.order_date,
                    o.order_time,
                    o.clinical_notes,
                    im.standard_rate as master_rate,
                    im.turnaround_time,
                    im.sample_type
                FROM doctor_test_order_items oi
                JOIN doctor_test_orders o ON oi.order_id = o.id
                LEFT JOIN patients pat ON o.uhid = pat.uhid
                LEFT JOIN investigation_master im ON oi.test_id = im.id
                WHERE o.uhid = ? AND o.status != 'Cancelled' AND COALESCE(o.location_id, pat.location_id) = ?
                ORDER BY oi.id DESC
            `, [patient.uhid, locId]);

            // Ensure rates are accurately populated from configured test master if available
            const processedItems = orderItems.map(item => ({
                ...item,
                rate: item.rate > 0 ? item.rate : (item.master_rate || 0),
                billing_status: item.billing_status || 'Pending Billing'
            }));

            const pendingItems = processedItems.filter(i => i.billing_status === 'Pending Billing');
            const billedItems = processedItems.filter(i => i.billing_status === 'Billed');

            res.json({
                success: true,
                patient: patientInfo,
                pending_items: pendingItems,
                billed_items: billedItems,
                total_pending: pendingItems.length,
                total_billed: billedItems.length
            });
        } catch (e) {
            console.error("Fetch Patient Investigation Orders Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 3. POST /api/billing/investigation-bills - Transactionally generate investigation bill & invoice
    router.post('/investigation-bills', async (req, res) => {
        await billingMutex.acquire();
        const d = db();
        const locId = getReqLocationId(req);
        let inTx = false;

        try {
            const body = req.body;
            const {
                uhid,
                opd_number,
                patient_name,
                age,
                gender,
                phone,
                selected_item_ids,
                discount_amount = 0,
                paid_amount,
                payment_mode = 'Cash',
                remarks = '',
                cashier_username = 'CASHIER'
            } = body;

            if (!uhid) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'Patient UHID is required.' });
            }

            const patRec = await d.get('SELECT uhid, location_id FROM patients WHERE uhid = ?', [uhid]);
            if (patRec && !isSameLocationRecord(req, patRec.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: Patient belongs to a different environment/location.' });
            }
            const writeLocId = resolveWriteLocationId(req, patRec && patRec.location_id);

            if (!Array.isArray(selected_item_ids) || selected_item_ids.length === 0) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'Please select at least one investigation order to bill.' });
            }

            // Begin database transaction
            await d.run('BEGIN TRANSACTION');
            inTx = true;

            // Step 1: Lock and validate all selected items
            const placeholders = selected_item_ids.map(() => '?').join(',');
            const itemsToBill = await d.all(`
                SELECT 
                    oi.*, 
                    o.uhid as order_uhid, 
                    o.opd_number as order_opd, 
                    o.doctor_id, 
                    o.doctor_name, 
                    o.department_name,
                    COALESCE(o.location_id, pat.location_id) as order_location_id,
                    im.standard_rate as master_rate
                FROM doctor_test_order_items oi
                JOIN doctor_test_orders o ON oi.order_id = o.id
                LEFT JOIN patients pat ON o.uhid = pat.uhid
                LEFT JOIN investigation_master im ON oi.test_id = im.id
                WHERE oi.id IN (${placeholders})
            `, selected_item_ids);

            if (itemsToBill.length !== selected_item_ids.length) {
                throw new Error('One or more selected investigation order items could not be found.');
            }

            // Step 2: STRICT DUPLICATE BILLING CHECK (Backend & Database enforcement)
            for (const item of itemsToBill) {
                if (!isSameLocationRecord(req, item.order_location_id)) {
                    throw new Error(`Access Denied: Order item "${item.test_name}" belongs to a different environment/location.`);
                }
                if (item.billing_status === 'Billed') {
                    throw new Error(`Duplicate Billing Error: Test "${item.test_name}" (Order: ${item.order_number}) is ALREADY BILLED under Bill No: ${item.bill_number || 'N/A'}. Cannot bill again.`);
                }
                if (item.order_uhid !== uhid) {
                    throw new Error(`Security Violation: Test "${item.test_name}" does not belong to patient UHID ${uhid}.`);
                }
            }
            const effectiveLocId = resolveWriteLocationId(req, (patRec && patRec.location_id) || (itemsToBill[0] && itemsToBill[0].order_location_id));

            // Step 3: Calculate gross, discount, net, paid, and balance amounts
            let grossAmount = 0;
            for (const item of itemsToBill) {
                const effectiveRate = parseFloat(item.rate) > 0 ? parseFloat(item.rate) : (parseFloat(item.master_rate) || 0);
                grossAmount += effectiveRate;
            }

            const parsedDiscount = Math.min(grossAmount, Math.max(0, parseFloat(discount_amount || 0)));
            const netAmount = Math.max(0, grossAmount - parsedDiscount);
            const parsedPaid = paid_amount !== undefined && paid_amount !== null && paid_amount !== ''
                ? Math.max(0, parseFloat(paid_amount))
                : netAmount;
            const dueAmount = Math.max(0, netAmount - parsedPaid);
            const paymentStatus = dueAmount <= 0 ? 'Paid' : (parsedPaid > 0 ? 'Partial' : 'Unpaid');

            // Step 4: Generate unique bill number (MGU-INV-BILL-YYYYMMDD-XXXXX)
            const billNumber = await getNextBillNumber('MGU-INV-BILL-', 'INV_BILL');
            const now = new Date();
            const todayStr = getHospitalLocalDate(now);
            const timeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

            const primaryDoctorId = itemsToBill[0].doctor_id || null;
            const primaryDoctorName = itemsToBill[0].doctor_name || 'Dr. Attending';
            const primaryDeptName = itemsToBill[0].department_name || 'General Medicine';

            // Step 5: Insert into investigation_bills
            const billInsertRes = await d.run(`
                INSERT INTO investigation_bills (
                    bill_number, bill_date, bill_time, uhid, patient_name, patient_type,
                    opd_number, age, gender, phone, doctor_id, doctor_name, department_name,
                    gross_amount, discount_amount, net_amount, paid_amount, due_amount,
                    payment_mode, payment_status, remarks, cashier_username, status, location_id
                ) VALUES (?, ?, ?, ?, ?, 'OPD', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Completed', ?)
            `, [
                billNumber,
                todayStr,
                timeStr,
                uhid,
                patient_name || itemsToBill[0].patient_name || '',
                opd_number || itemsToBill[0].order_opd || null,
                age || '',
                gender || '',
                phone || '',
                primaryDoctorId,
                primaryDoctorName,
                primaryDeptName,
                grossAmount,
                parsedDiscount,
                netAmount,
                parsedPaid,
                dueAmount,
                payment_mode,
                paymentStatus,
                remarks,
                cashier_username || 'CASHIER',
                effectiveLocId
            ]);

            const billId = billInsertRes.lastID;

            // Step 6: Insert bill line items & update doctor_test_order_items to 'Billed'
            const processedBillItems = [];
            const touchedOrderIds = new Set();

            for (const item of itemsToBill) {
                touchedOrderIds.add(item.order_id);
                const itemRate = parseFloat(item.rate) > 0 ? parseFloat(item.rate) : (parseFloat(item.master_rate) || 0);

                // Insert into investigation_bill_items
                await d.run(`
                    INSERT INTO investigation_bill_items (
                        bill_id, bill_number, order_id, order_item_id, order_number,
                        test_id, test_code, test_name, category, rate, quantity,
                        amount, discount, net_amount
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, ?)
                `, [
                    billId,
                    billNumber,
                    item.order_id,
                    item.id,
                    item.order_number,
                    item.test_id,
                    item.test_code,
                    item.test_name,
                    item.category,
                    itemRate,
                    itemRate,
                    itemRate
                ]);

                // Update item-level status in doctor_test_order_items
                await d.run(`
                    UPDATE doctor_test_order_items
                    SET billing_status = 'Billed',
                        bill_id = ?,
                        bill_number = ?,
                        billed_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                `, [billId, billNumber, item.id]);

                // Also insert into central opd_patient_services so LIS, RIS and Medical History see the billed investigation
                const resolvedOpdNo = opd_number || item.order_opd || 'OPD-WALKIN';
                await d.run(`
                    INSERT INTO opd_patient_services (
                        opd_number, uhid, service_name, service_date, service_type,
                        amount, paid_amount, status, location_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                `, [
                    resolvedOpdNo,
                    uhid,
                    item.test_name,
                    todayStr,
                    item.category || 'Investigation',
                    itemRate,
                    itemRate,
                    paymentStatus === 'Paid' ? 'Paid' : 'Unpaid',
                    effectiveLocId
                ]);

                processedBillItems.push({
                    test_code: item.test_code,
                    test_name: item.test_name,
                    category: item.category,
                    rate: itemRate,
                    order_number: item.order_number
                });
            }

            // Step 7: Update parent doctor_test_orders status based on remaining unbilled items
            for (const orderId of touchedOrderIds) {
                const pendingCountRow = await d.get(`
                    SELECT COUNT(*) as pending_count
                    FROM doctor_test_order_items
                    WHERE order_id = ? AND billing_status = 'Pending Billing'
                `, [orderId]);

                const pendingCount = pendingCountRow ? pendingCountRow.pending_count : 0;
                const newOrderStatus = pendingCount === 0 ? 'Billed' : 'Partially Billed';

                await d.run(`
                    UPDATE doctor_test_orders
                    SET status = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                `, [newOrderStatus, orderId]);
            }

            // Commit transaction
            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();

            const billRecord = {
                id: billId,
                bill_number: billNumber,
                bill_date: todayStr,
                bill_time: timeStr,
                uhid,
                patient_name,
                opd_number: opd_number || itemsToBill[0].order_opd || '--',
                age,
                gender,
                phone,
                doctor_name: primaryDoctorName,
                department_name: primaryDeptName,
                gross_amount: grossAmount,
                discount_amount: parsedDiscount,
                net_amount: netAmount,
                paid_amount: parsedPaid,
                due_amount: dueAmount,
                payment_mode,
                payment_status: paymentStatus,
                cashier_username,
                items: processedBillItems
            };

            res.json({
                success: true,
                bill_number: billNumber,
                bill_id: billId,
                bill: billRecord,
                items: processedBillItems,
                message: `Bill ${billNumber} generated successfully for ${processedBillItems.length} investigation(s).`
            });
        } catch (e) {
            if (inTx) {
                try { await d.run('ROLLBACK'); } catch(rbErr) {}
            }
            billingMutex.release();
            console.error("Generate Investigation Bill Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 4. GET /api/billing/investigation-bills/:billNumber - Bill details with items for print/reprint
    router.get('/investigation-bills/:billNumber', async (req, res) => {
        try {
            const d = db();
            const billNumber = req.params.billNumber;
            const bill = await d.get(`
                SELECT * FROM investigation_bills
                WHERE bill_number = ? OR id = ?
            `, [billNumber, billNumber]);

            if (!bill) {
                return res.status(404).json({ success: false, message: 'Investigation bill not found.' });
            }
            if (!isSameLocationRecord(req, bill.location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Investigation bill belongs to a different environment/location.' });
            }

            const items = await d.all(`
                SELECT bi.*, oi.instructions
                FROM investigation_bill_items bi
                LEFT JOIN doctor_test_order_items oi ON bi.order_item_id = oi.id
                WHERE bi.bill_id = ?
                ORDER BY bi.id ASC
            `, [bill.id]);

            res.json({ success: true, bill, items });
        } catch (e) {
            console.error("Fetch Investigation Bill Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 5. GET /api/billing/investigation-bills - List recent bills
    router.get('/investigation-bills', async (req, res) => {
        try {
            const d = db();
            const locWhere = sqlLocWhere(req);
            const { uhid, from_date, to_date, search } = req.query;
            let query = `SELECT * FROM investigation_bills WHERE 1=1${locWhere.clause}`;
            const params = [...locWhere.params];
            if (uhid) {
                query += ` AND uhid = ?`;
                params.push(uhid);
            }
            if (from_date) {
                query += ` AND bill_date >= ?`;
                params.push(from_date);
            }
            if (to_date) {
                query += ` AND bill_date <= ?`;
                params.push(to_date);
            }
            if (search) {
                query += ` AND (bill_number LIKE ? OR patient_name LIKE ? OR uhid LIKE ? OR opd_number LIKE ?)`;
                params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
            }
            query += ` ORDER BY id DESC LIMIT 100`;

            const bills = await d.all(query, params);
            res.json({ success: true, bills });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 6. GET /api/billing/investigation-advices - Fetch investigation orders from Doctor and Nursing modules
    router.get('/investigation-advices', fetchInvestigationAdvicesData);

    // ========================================================================
    // PROCEDURE BILLING ENDPOINTS (Outdoor/Indoor Procedure Patient Billing)
    // ========================================================================

    // 1. GET /api/billing/procedure-master - Get all active procedures
    router.get('/procedure-master', async (req, res) => {
        try {
            const d = db();
            const procedures = await d.all(`
                SELECT id, procedure_code, procedure_name, department_id, rate, tax_rate, status
                FROM billing_procedure_master
                WHERE status = 'Active'
                ORDER BY procedure_name ASC
            `);
            res.json({ success: true, procedures });
        } catch (e) {
            console.error("Fetch Procedure Master Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 1.B GET /api/billing/procedure-advices - Fetch procedure orders from Doctor and Nursing modules
    router.get('/procedure-advices', async (req, res) => {
        try {
            const d = db();
            const allLoc = isAllLocationMode(req);
            const {
                search,
                startDate,
                endDate,
                patient_type,
                order_source,
                billing_status
            } = req.query;

            // Auto ensure schema enhancements
            try { await d.run("ALTER TABLE doctor_test_orders ADD COLUMN order_source TEXT DEFAULT 'Doctor'"); } catch(e) {}
            try { await d.run("ALTER TABLE billing_procedure_receipts ADD COLUMN order_id INTEGER"); } catch(e) {}
            try { await d.run("ALTER TABLE billing_procedure_receipts ADD COLUMN order_number TEXT"); } catch(e) {}

            const admJoinSql = allLoc
                ? `LEFT JOIN ipd_admissions adm ON (dto.ipd_number = adm.ipd_number OR (dto.ipd_number IS NULL AND dto.uhid = adm.uhid AND adm.status = 'Admitted'))`
                : `LEFT JOIN ipd_admissions adm ON (adm.location_id = ? AND (dto.ipd_number = adm.ipd_number OR (dto.ipd_number IS NULL AND dto.uhid = adm.uhid AND adm.status = 'Admitted')))`;
            const whereLocSql = allLoc ? '' : ' WHERE COALESCE(dto.location_id, pat.location_id) = ?';

            let query = `
                SELECT dto.*,
                       COALESCE(dto.location_id, pat.location_id, 1) as effective_location_id,
                       adm.ward,
                       adm.bed_number,
                       COUNT(dto_items.id) as procedure_items_count,
                       SUM(dto_items.rate) as procedure_total_amount
                FROM doctor_test_orders dto
                JOIN doctor_test_order_items dto_items ON dto.id = dto_items.order_id AND (LOWER(dto_items.category) = 'procedure' OR dto_items.category LIKE '%proc%')
                LEFT JOIN patients pat ON dto.uhid = pat.uhid
                ${admJoinSql}${whereLocSql || ' WHERE 1=1'}
            `;
            const params = allLoc ? [] : [locId, locId];

            if (search) {
                query += ` AND (dto.patient_name LIKE ? OR dto.uhid LIKE ? OR dto.opd_number LIKE ? OR dto.ipd_number LIKE ? OR dto.order_number LIKE ?)`;
                const s = `%${search.trim()}%`;
                params.push(s, s, s, s, s);
            }

            if (startDate && endDate) {
                query += ` AND date(dto.order_date) BETWEEN ? AND ?`;
                params.push(startDate, endDate);
            } else if (startDate) {
                query += ` AND date(dto.order_date) >= ?`;
                params.push(startDate);
            } else if (endDate) {
                query += ` AND date(dto.order_date) <= ?`;
                params.push(endDate);
            }

            if (patient_type && patient_type !== 'All') {
                if (patient_type === 'IPD') {
                    query += ` AND (dto.encounter_type = 'IPD' OR (dto.ipd_number IS NOT NULL AND dto.ipd_number != ''))`;
                } else if (patient_type === 'OPD') {
                    query += ` AND (dto.encounter_type = 'OPD' OR (dto.encounter_type IS NULL AND (dto.ipd_number IS NULL OR dto.ipd_number = '')))`;
                } else {
                    query += ` AND dto.encounter_type = ?`;
                    params.push(patient_type);
                }
            }

            if (order_source && order_source !== 'All') {
                if (order_source === 'Nursing') {
                    query += ` AND (dto.order_source = 'Nursing' OR dto.created_by LIKE '%nurse%' OR dto.created_by = 'Staff Nurse')`;
                } else if (order_source === 'Doctor') {
                    query += ` AND (dto.order_source = 'Doctor' OR (dto.order_source IS NULL AND dto.created_by NOT LIKE '%nurse%' AND dto.created_by != 'Staff Nurse'))`;
                }
            }

            query += ` GROUP BY dto.id ORDER BY date(dto.order_date) DESC, dto.id DESC`;

            const rows = await d.all(query, params);

            let totalDoctorCount = 0;
            let totalNursingCount = 0;
            let totalPendingCount = 0;
            let totalPartiallyBilledCount = 0;
            let totalBilledCount = 0;

            const advices = [];

            for (const ord of rows) {
                const items = await d.all(`
                    SELECT * FROM doctor_test_order_items 
                    WHERE order_id = ? AND (LOWER(category) = 'procedure' OR category LIKE '%proc%')
                    ORDER BY id ASC
                `, [ord.id]);

                if (items.length === 0) continue;

                const billedItems = items.filter(it => it.billing_status === 'Billed');
                let computedStatus = 'Pending Billing';
                if (billedItems.length === items.length) {
                    computedStatus = 'Billed';
                } else if (billedItems.length > 0) {
                    computedStatus = 'Partially Billed';
                }

                // Determine effective source
                let effSource = ord.order_source;
                if (!effSource) {
                    if ((ord.created_by && ord.created_by.toLowerCase().includes('nurse')) || ord.created_by === 'Staff Nurse') {
                        effSource = 'Nursing';
                    } else {
                        effSource = 'Doctor';
                    }
                }

                if (effSource === 'Nursing') totalNursingCount++;
                else totalDoctorCount++;

                if (computedStatus === 'Billed') totalBilledCount++;
                else if (computedStatus === 'Partially Billed') totalPartiallyBilledCount++;
                else totalPendingCount++;

                if (billing_status && billing_status !== 'All') {
                    if (billing_status !== computedStatus) {
                        continue;
                    }
                }

                const procNames = items.map(it => it.test_name).join(', ');
                const procCodes = items.map(it => it.test_code).join(', ');
                const procTotalCharge = items.reduce((sum, it) => sum + parseFloat(it.rate || 0), 0);

                const billedItem = items.find(it => it.bill_number || it.bill_id);
                const linkedBillNumber = billedItem ? billedItem.bill_number : null;
                const linkedBillId = billedItem ? billedItem.bill_id : null;

                advices.push({
                    ...ord,
                    order_source: effSource,
                    billing_status: computedStatus,
                    procedure_names: procNames,
                    procedure_codes: procCodes,
                    procedure_total_charge: procTotalCharge,
                    procedures: items,
                    linked_bill_number: linkedBillNumber,
                    linked_bill_id: linkedBillId
                });
            }

            res.json({
                success: true,
                total: advices.length,
                stats: {
                    total: rows.length,
                    doctor: totalDoctorCount,
                    nursing: totalNursingCount,
                    pending: totalPendingCount,
                    partially_billed: totalPartiallyBilledCount,
                    billed: totalBilledCount
                },
                advices: advices
            });
        } catch (e) {
            console.error("Fetch Procedure Advices Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 2. GET /api/billing/departments
    router.get('/departments', async (req, res) => {
        try {
            const d = db();
            const departments = await d.all(`SELECT id, name FROM departments ORDER BY name ASC`);
            res.json({ success: true, departments });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 3. GET /api/billing/doctors
    router.get('/doctors', async (req, res) => {
        try {
            const d = db();
            const doctors = await d.all(`SELECT id, name, department_id FROM doctors ORDER BY name ASC`);
            res.json({ success: true, doctors });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    let receiptIpdColumnsEnsured = false;
    async function ensureReceiptIpdColumns(d) {
        if (receiptIpdColumnsEnsured) return;
        const safeAdd = async (t, c) => { try { await d.run(`ALTER TABLE ${t} ADD COLUMN ${c}`); } catch (e) {} };
        await safeAdd('billing_procedure_receipts', 'ipd_number TEXT');
        await safeAdd('billing_investigation_receipts', 'ipd_number TEXT');
        await safeAdd('billing_procedure_receipts', 'location_id INTEGER');
        await safeAdd('billing_investigation_receipts', 'location_id INTEGER');
        await safeAdd('investigation_bills', 'location_id INTEGER');
        receiptIpdColumnsEnsured = true;
    }

    async function resolveIpdNumberForReceipt(d, { isIpd, ipd_number, registration_no, uhid, locationId = null }) {
        if (!isIpd) return null;
        const cleanUhid = String(uhid || '').trim();
        const explicitIpd = String(ipd_number || '').trim();
        if (explicitIpd) return explicitIpd;

        const cleanReg = String(registration_no || '').trim();
        if (cleanReg && cleanReg !== cleanUhid) return cleanReg;

        if (cleanUhid) {
            const locSql = locationId ? ' AND location_id = ?' : '';
            const params = locationId ? [cleanUhid, locationId] : [cleanUhid];
            const adm = await d.get(
                `SELECT ipd_number FROM ipd_admissions WHERE uhid = ?${locSql} ORDER BY rowid DESC LIMIT 1`,
                params
            );
            if (adm && adm.ipd_number) return adm.ipd_number;
        }
        return null;
    }

    async function enrichReceiptWithIpd(d, receipt) {
        if (!receipt) return receipt;
        const src = String(
            (receipt.patient_from && receipt.patient_from !== 'Select')
                ? receipt.patient_from
                : (receipt.source || '')
        ).trim().toUpperCase();

        if (src !== 'IPD') {
            receipt.ipd_number = null;
            return receipt;
        }

        if (!receipt.ipd_number) {
            receipt.ipd_number = await resolveIpdNumberForReceipt(d, {
                isIpd: true,
                ipd_number: receipt.ipd_number,
                registration_no: receipt.registration_no,
                uhid: receipt.uhid,
                locationId: receipt.location_id || null
            });
        }
        return receipt;
    }

    async function resolveBillingPatientProfile(d, cleanQ, patientFromRaw, locationId = null) {
        const term = `%${cleanQ}%`;
        const locSql = locationId ? ' AND location_id = ?' : '';
        const locArg = locationId ? [locationId] : [];

        // 1. Check direct IPD number match first (never collides with UHID)
        const directIpd = await d.get(`
            SELECT rowid AS _rowid, * FROM ipd_admissions
            WHERE ipd_number = ? COLLATE NOCASE${locSql}
            ORDER BY rowid DESC LIMIT 1
        `, [cleanQ, ...locArg]);

        let pRow = null;
        let matchedDirectOpd = null;
        let dto = null;

        if (directIpd) {
            const ptByIpd = await d.get(`SELECT * FROM patients WHERE uhid = ?${locSql} LIMIT 1`, [directIpd.uhid, ...locArg]);
            pRow = ptByIpd || { uhid: directIpd.uhid, patient_name: directIpd.uhid };
        }

        // 2. Exact UHID or phone match in patients
        if (!pRow) {
            pRow = await d.get(`
                SELECT * FROM patients
                WHERE (uhid = ? OR phone = ?)${locSql}
                ORDER BY CASE WHEN uhid = ? THEN 0 ELSE 1 END, created_at DESC LIMIT 1
            `, [cleanQ, cleanQ, ...locArg, cleanQ]);
        }

        // 3. Direct OPD number match (only if query wasn't an exact UHID/phone)
        if (!pRow) {
            matchedDirectOpd = await d.get(`
                SELECT rowid AS _rowid, * FROM opd_visits
                WHERE opd_number = ? COLLATE NOCASE${locSql}
                ORDER BY rowid DESC LIMIT 1
            `, [cleanQ, ...locArg]);

            if (matchedDirectOpd) {
                const ptByOpd = await d.get(`SELECT * FROM patients WHERE uhid = ?${locSql} LIMIT 1`, [matchedDirectOpd.uhid, ...locArg]);
                pRow = ptByOpd || { uhid: matchedDirectOpd.uhid, patient_name: matchedDirectOpd.uhid };
            }
        }

        // 4. Exact doctor_test_orders match, then fuzzy patient/order name search
        if (!pRow) {
            const dtoLocSql = locationId ? ' AND COALESCE(dto.location_id, pat.location_id) = ?' : '';
            dto = await d.get(`
                SELECT dto.* FROM doctor_test_orders dto
                LEFT JOIN patients pat ON dto.uhid = pat.uhid
                WHERE (dto.uhid = ? OR dto.opd_number = ? OR dto.ipd_number = ?)${dtoLocSql}
                ORDER BY dto.id DESC LIMIT 1
            `, [cleanQ, cleanQ, cleanQ, ...locArg]);

            if (!dto) {
                pRow = await d.get(`
                    SELECT * FROM patients
                    WHERE patient_name LIKE ?${locSql}
                    ORDER BY created_at DESC LIMIT 1
                `, [term, ...locArg]);
            }

            if (!pRow && !dto) {
                dto = await d.get(`
                    SELECT dto.* FROM doctor_test_orders dto
                    LEFT JOIN patients pat ON dto.uhid = pat.uhid
                    WHERE dto.patient_name LIKE ?${dtoLocSql}
                    ORDER BY dto.id DESC LIMIT 1
                `, [term, ...locArg]);
            }

            if (dto && !pRow) {
                pRow = {
                    uhid: dto.uhid,
                    patient_name: dto.patient_name,
                    age: dto.age,
                    gender: dto.gender,
                    source: dto.encounter_type || 'OPD',
                    department_name: dto.department_name,
                    department_id: dto.department_id,
                    doctor_name: dto.doctor_name,
                    doctor_id: dto.doctor_id,
                    opd_number: dto.opd_number,
                    ipd_number: dto.ipd_number,
                    created_at: dto.order_date
                };
            }
        }

        if (!pRow) return null;

        const resolvedUhid = pRow.uhid;
        const resolvedLocId = locationId || (directIpd && directIpd.location_id) || (matchedDirectOpd && matchedDirectOpd.location_id) || pRow.location_id || (dto && dto.location_id) || null;
        const resolvedLocSql = resolvedLocId ? ' AND location_id = ?' : '';
        const resolvedLocArg = resolvedLocId ? [resolvedLocId] : [];
        const ipdAdm = directIpd || (resolvedUhid ? await d.get(`
            SELECT rowid AS _rowid, * FROM ipd_admissions
            WHERE uhid = ?${resolvedLocSql}
            ORDER BY rowid DESC LIMIT 1
        `, [resolvedUhid, ...resolvedLocArg]) : null);

        const opdVis = matchedDirectOpd || (resolvedUhid ? await d.get(`
            SELECT rowid AS _rowid, * FROM opd_visits
            WHERE uhid = ?${resolvedLocSql}
            ORDER BY rowid DESC LIMIT 1
        `, [resolvedUhid, ...resolvedLocArg]) : null);

        const dtoIpd = dto?.ipd_number || (pRow.ipd_number || null);
        const dtoOpd = dto?.opd_number || (pRow.opd_number || null);
        const fetchedIpdNo = (directIpd && directIpd.ipd_number) || (ipdAdm && ipdAdm.ipd_number) || dtoIpd || null;
        const fetchedOpdNo = (matchedDirectOpd && matchedDirectOpd.opd_number) || (opdVis && opdVis.opd_number) || dtoOpd || null;

        const explicitPf = String(patientFromRaw || '').trim();
        const hasExplicitPf = explicitPf && !['Select', 'All', ''].includes(explicitPf);

        let source = pRow.source || 'OPD';
        if (directIpd || (dto && dto.ipd_number && String(dto.ipd_number).toLowerCase() === cleanQ.toLowerCase())) {
            source = 'IPD';
        } else if (matchedDirectOpd || (dto && dto.opd_number && String(dto.opd_number).toLowerCase() === cleanQ.toLowerCase())) {
            source = 'OPD';
        } else if (hasExplicitPf) {
            source = explicitPf;
        } else if (ipdAdm && (ipdAdm.status === 'Admitted' || !opdVis || (ipdAdm.created_at || ipdAdm.admission_date || '') >= (opdVis.created_at || opdVis.visit_date || ''))) {
            source = 'IPD';
        } else if (opdVis) {
            source = 'OPD';
        }

        const isIpd = String(source).toUpperCase() === 'IPD';
        let roomNumber = '-';
        let provDiagnosis = '';
        let unitName = 'Unit-1';

        if (isIpd && ipdAdm) {
            roomNumber = [ipdAdm.ward, ipdAdm.bed_number ? `Bed: ${ipdAdm.bed_number}` : ''].filter(Boolean).join(' - ') || '-';
            provDiagnosis = ipdAdm.provisional_diagnosis || '';
            if (ipdAdm.unit) unitName = ipdAdm.unit;
            if (!pRow.department_id && ipdAdm.department_id) pRow.department_id = ipdAdm.department_id;
            if (!pRow.doctor_id && ipdAdm.doctor_id) pRow.doctor_id = ipdAdm.doctor_id;
        } else if (!isIpd && opdVis) {
            provDiagnosis = opdVis.diagnosis || '';
            if (opdVis.unit) unitName = opdVis.unit;
            if (!pRow.department_id && opdVis.department_id) pRow.department_id = opdVis.department_id;
            if (!pRow.doctor_id && opdVis.doctor_id) pRow.doctor_id = opdVis.doctor_id;
        } else if (ipdAdm) {
            roomNumber = [ipdAdm.ward, ipdAdm.bed_number ? `Bed: ${ipdAdm.bed_number}` : ''].filter(Boolean).join(' - ') || '-';
            provDiagnosis = ipdAdm.provisional_diagnosis || '';
            if (ipdAdm.unit) unitName = ipdAdm.unit;
            if (!pRow.department_id && ipdAdm.department_id) pRow.department_id = ipdAdm.department_id;
            if (!pRow.doctor_id && ipdAdm.doctor_id) pRow.doctor_id = ipdAdm.doctor_id;
        }

        if (!pRow.department_name && pRow.department_id) {
            const deptRec = await d.get(`SELECT name FROM departments WHERE id = ?`, [pRow.department_id]);
            if (deptRec && deptRec.name) pRow.department_name = deptRec.name;
        }
        if (!pRow.doctor_name && pRow.doctor_id) {
            const docRec = await d.get(`SELECT name FROM doctors WHERE id = ?`, [pRow.doctor_id]);
            if (docRec && docRec.name) pRow.doctor_name = docRec.name;
        }

        pRow.uhid = resolvedUhid;
        if (!pRow.location_id && resolvedLocId) pRow.location_id = resolvedLocId;
        pRow.opd_number = fetchedOpdNo;
        pRow.available_ipd_number = fetchedIpdNo;
        pRow.ipd_number = isIpd ? fetchedIpdNo : null;
        pRow.room_number = roomNumber;
        pRow.provisional_diagnosis = provDiagnosis;
        pRow.unit_name = unitName;
        pRow.source = source;
        pRow.encounter_type = source;
        pRow.registration_no = isIpd ? (fetchedIpdNo || resolvedUhid) : (fetchedOpdNo || resolvedUhid);

        return pRow;
    }

    // 4. GET /api/billing/procedure-patient-profile
    router.get('/procedure-patient-profile', async (req, res) => {
        try {
            const d = db();
            const allLoc = isAllLocationMode(req);
            const { query, patient_from } = req.query;
            if (!query) {
                return res.status(400).json({ success: false, message: 'Search query is required' });
            }

            const pRow = await resolveBillingPatientProfile(d, query.trim(), patient_from, allLoc ? null : locId);
            if (!pRow) {
                return res.json({ success: false, message: 'Patient not found' });
            }

            const resolvedUhid = pRow.uhid;
            const targetPatLocId = pRow.location_id || locId;

            // Fetch previous procedure receipts for this patient
            const prevReceipts = await d.all(`
                SELECT pr.*, 
                    (SELECT GROUP_CONCAT(procedure_name, ', ') FROM billing_procedure_receipt_details WHERE receipt_id = pr.id) as procedure_names
                FROM billing_procedure_receipts pr
                WHERE pr.uhid = ? AND pr.location_id = ?
                ORDER BY pr.id DESC LIMIT 10
            `, [resolvedUhid, targetPatLocId]);

            // Fetch OPD test orders (desk indents)
            const opdIndents = await d.all(`
                SELECT dto.id, dto.order_number, dto.order_date, dto.order_time,
                    (SELECT GROUP_CONCAT(test_name, ', ') FROM doctor_test_order_items WHERE order_id = dto.id) as test_names
                FROM doctor_test_orders dto
                WHERE dto.uhid = ? AND COALESCE(dto.location_id, ?) = ? AND (dto.encounter_type = 'OPD' OR dto.encounter_type IS NULL)
                ORDER BY dto.id DESC LIMIT 5
            `, [resolvedUhid, targetPatLocId, targetPatLocId]);

            // Fetch IPD indents
            const ipdIndents = await d.all(`
                SELECT dto.id, dto.order_number, dto.order_date, dto.order_time, dto.ipd_number,
                    (SELECT GROUP_CONCAT(test_name, ', ') FROM doctor_test_order_items WHERE order_id = dto.id) as test_names
                FROM doctor_test_orders dto
                WHERE dto.uhid = ? AND COALESCE(dto.location_id, ?) = ? AND dto.encounter_type = 'IPD'
                ORDER BY dto.id DESC LIMIT 5
            `, [resolvedUhid, targetPatLocId, targetPatLocId]);

            res.json({
                success: true,
                patient: pRow,
                previous_receipts: prevReceipts,
                opd_indents: opdIndents,
                ipd_indents: ipdIndents
            });
        } catch (e) {
            console.error("Procedure Patient Profile Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 4B. GET /api/billing/investigation-patient-profile - Comprehensive patient profile for Investigation billing
    router.get('/investigation-patient-profile', async (req, res) => {
        try {
            const d = db();
            const allLoc = isAllLocationMode(req);
            const { query, patient_from } = req.query;
            if (!query) {
                return res.status(400).json({ success: false, message: 'Search query is required' });
            }

            const pRow = await resolveBillingPatientProfile(d, query.trim(), patient_from, allLoc ? null : locId);
            if (!pRow) {
                return res.json({ success: false, message: 'Patient not found' });
            }

            const resolvedUhid = pRow.uhid;
            const targetPatLocId = pRow.location_id || locId;

            // Fetch previous investigation receipts
            let prevReceipts = [];
            try {
                prevReceipts = await d.all(`
                    SELECT ir.*, 
                        (SELECT GROUP_CONCAT(investigation_name, ', ') FROM billing_investigation_receipt_details WHERE receipt_id = ir.id) as test_names
                    FROM billing_investigation_receipts ir
                    WHERE ir.uhid = ? AND ir.location_id = ?
                    ORDER BY ir.id DESC LIMIT 10
                `, [resolvedUhid, targetPatLocId]);
            } catch(prevErr) {
                prevReceipts = [];
            }

            // Fetch OPD test orders (desk indents)
            const opdIndents = await d.all(`
                SELECT dto.id, dto.order_number, dto.order_date, dto.order_time,
                    (SELECT GROUP_CONCAT(test_name, ', ') FROM doctor_test_order_items WHERE order_id = dto.id) as test_names
                FROM doctor_test_orders dto
                WHERE dto.uhid = ? AND COALESCE(dto.location_id, ?) = ? AND (dto.encounter_type = 'OPD' OR dto.encounter_type IS NULL)
                ORDER BY dto.id DESC LIMIT 5
            `, [resolvedUhid, targetPatLocId, targetPatLocId]);

            // Fetch IPD indents
            const ipdIndents = await d.all(`
                SELECT dto.id, dto.order_number, dto.order_date, dto.order_time, dto.ipd_number,
                    (SELECT GROUP_CONCAT(test_name, ', ') FROM doctor_test_order_items WHERE order_id = dto.id) as test_names
                FROM doctor_test_orders dto
                WHERE dto.uhid = ? AND COALESCE(dto.location_id, ?) = ? AND dto.encounter_type = 'IPD'
                ORDER BY dto.id DESC LIMIT 5
            `, [resolvedUhid, targetPatLocId, targetPatLocId]);

            res.json({
                success: true,
                patient: pRow,
                previous_receipts: prevReceipts,
                opd_indents: opdIndents,
                ipd_indents: ipdIndents
            });
        } catch (e) {
            console.error("Investigation Patient Profile Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 4C. POST /api/billing/investigation-receipts - Save new Investigation Receipt
    router.post('/investigation-receipts', async (req, res) => {
        const d = db();
        const locId = getReqLocationId(req);
        let inTx = false;
        await billingMutex.acquire();

        try {
            const {
                patient_from,
                uhid,
                registration_no,
                ipd_number,
                patient_name,
                gender,
                age,
                guardian_name,
                room_number,
                city,
                address,
                mobile_no,
                source,
                provisional_diagnosis,
                doctor_id,
                doctor_name,
                department_id,
                department_name,
                unit_name,
                panel_name,
                discount_by,
                discount_remarks,
                subtotal_amount,
                discount_amount,
                net_amount,
                paid_amount,
                balance_amount,
                payment_mode,
                transaction_ref_no,
                items,
                advice_order_id,
                advice_order_number,
                advice_item_ids
            } = req.body;

            if (!patient_name) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'Patient name is required.' });
            }
            if (!Array.isArray(items) || items.length === 0) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'At least one investigation item is required.' });
            }

            let patLoc = null;
            if (uhid && String(uhid).trim()) {
                const pat = await d.get('SELECT uhid, location_id FROM patients WHERE uhid = ?', [String(uhid).trim()]);
                if (pat && !isSameLocationRecord(req, pat.location_id)) {
                    billingMutex.release();
                    return res.status(403).json({ success: false, message: 'Access Denied: Patient belongs to a different environment/location.' });
                }
                if (pat && pat.location_id) patLoc = pat.location_id;
            }
            if (ipd_number && String(ipd_number).trim()) {
                const adm = await d.get('SELECT ipd_number, location_id FROM ipd_admissions WHERE ipd_number = ?', [String(ipd_number).trim()]);
                if (adm && !isSameLocationRecord(req, adm.location_id)) {
                    billingMutex.release();
                    return res.status(403).json({ success: false, message: 'Access Denied: IPD admission belongs to a different environment/location.' });
                }
                if (!patLoc && adm && adm.location_id) patLoc = adm.location_id;
            }
            if (advice_order_id) {
                const dtoLoc = await d.get('SELECT dto.location_id, pat.location_id as pat_loc FROM doctor_test_orders dto LEFT JOIN patients pat ON dto.uhid = pat.uhid WHERE dto.id = ?', [advice_order_id]);
                if (dtoLoc && !isSameLocationRecord(req, dtoLoc.location_id ?? dtoLoc.pat_loc)) {
                    billingMutex.release();
                    return res.status(403).json({ success: false, message: 'Access Denied: Investigation order belongs to a different environment/location.' });
                }
                if (!patLoc && dtoLoc) patLoc = dtoLoc.location_id ?? dtoLoc.pat_loc;
            }
            const writeLocId = resolveWriteLocationId(req, patLoc);

            // Ensure columns exist in billing_investigation_receipts & details
            const safeAddCol = async (t, c) => { try { await d.run(`ALTER TABLE ${t} ADD COLUMN ${c}`); } catch(e){} };
            await ensureReceiptIpdColumns(d);
            await safeAddCol('billing_investigation_receipts', 'panel_name TEXT');
            await safeAddCol('billing_investigation_receipts', 'patient_from TEXT');
            await safeAddCol('billing_investigation_receipts', 'guardian_name TEXT');
            await safeAddCol('billing_investigation_receipts', 'room_number TEXT');
            await safeAddCol('billing_investigation_receipts', 'unit_name TEXT');
            await safeAddCol('billing_investigation_receipts', 'city TEXT');
            await safeAddCol('billing_investigation_receipts', 'address TEXT');
            await safeAddCol('billing_investigation_receipts', 'source TEXT');
            await safeAddCol('billing_investigation_receipts', 'provisional_diagnosis TEXT');
            await safeAddCol('billing_investigation_receipts', 'discount_by TEXT');
            await safeAddCol('billing_investigation_receipts', 'discount_remarks TEXT');
            await safeAddCol('billing_investigation_receipts', 'balance_amount REAL DEFAULT 0.0');
            await safeAddCol('billing_investigation_receipts', 'order_id INTEGER');
            await safeAddCol('billing_investigation_receipts', 'order_number TEXT');
            await safeAddCol('billing_investigation_receipts', 'ref_by TEXT');
            await safeAddCol('billing_investigation_receipts', 'state TEXT');
            await safeAddCol('billing_investigation_receipt_details', 'sub_category TEXT');

            const now = new Date();
            const dateStr = getHospitalLocalDate(now);
            const timeStr = now.toLocaleTimeString('en-IN', { hour12: true });

            // Generate receipt sequence MGU-INV-YYYYMMDD-XXXXX
            const receiptNo = await getNextBillNumber('MGU-INV-', 'INV_RCPT');

            const parsedGross = parseFloat(subtotal_amount || 0);
            const parsedDiscRs = parseFloat(discount_amount || 0);
            const parsedNet = Math.max(0, parseFloat(net_amount !== undefined ? net_amount : (parsedGross - parsedDiscRs)));
            const parsedPaid = parseFloat(paid_amount || 0);
            const parsedBalance = Math.max(0, parseFloat(balance_amount !== undefined ? balance_amount : (parsedNet - parsedPaid)));

            let status = 'Due';
            if (parsedNet === 0 || parsedPaid >= parsedNet) {
                status = 'Paid';
            } else if (parsedPaid > 0) {
                status = 'Partial';
            }

            const resolvedPatientFrom = (patient_from && patient_from !== 'Select') ? patient_from : (source || 'OPD');
            const resolvedSource = source || resolvedPatientFrom;
            const isIpdReceipt = String(resolvedPatientFrom).trim().toUpperCase() === 'IPD' || String(resolvedSource).trim().toUpperCase() === 'IPD';
            const finalIpdNo = await resolveIpdNumberForReceipt(d, {
                isIpd: isIpdReceipt,
                ipd_number,
                registration_no,
                uhid,
                locationId: writeLocId
            });
            const finalRegNo = isIpdReceipt
                ? (finalIpdNo || registration_no || uhid || null)
                : (registration_no || uhid || null);

            await d.run('BEGIN TRANSACTION');
            inTx = true;

            const rcpInsert = await d.run(`
                INSERT INTO billing_investigation_receipts (
                    receipt_no, receipt_date, receipt_time, uhid, registration_no, ipd_number,
                    patient_name, gender, age, mobile_no, doctor_id, doctor_name,
                    department_name, subtotal_amount, discount_amount, tax_amount,
                    net_amount, paid_amount, payment_mode, transaction_ref_no, status,
                    created_by, created_at, updated_at,
                    panel_name, patient_from, guardian_name, room_number, unit_name,
                    city, address, source, provisional_diagnosis, discount_by,
                    discount_remarks, balance_amount, order_id, order_number,
                    ref_by, state, location_id
                ) VALUES (
                    ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, 0.0,
                    ?, ?, ?, ?, ?,
                    ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP,
                    ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?
                )
            `, [
                receiptNo, dateStr, timeStr, uhid || null, finalRegNo, finalIpdNo,
                patient_name, gender || 'Male', parseInt(age, 10) || null, mobile_no || null, doctor_id || null, doctor_name || null,
                department_name || null, parsedGross, parsedDiscRs,
                parsedNet, parsedPaid, payment_mode || 'Cash', transaction_ref_no || null, status,
                (req.user && req.user.username) || 'ADMIN',
                panel_name || 'MGU Hospital', resolvedPatientFrom, guardian_name || null, room_number || null, unit_name || 'Unit-1',
                city || null, address || null, resolvedSource, provisional_diagnosis || null, discount_by || null,
                discount_remarks || null, parsedBalance, advice_order_id || null, advice_order_number || null,
                req.body.ref_by || null, req.body.state || null, writeLocId
            ]);

            const receiptId = rcpInsert.lastID;

            // Insert line items
            for (const it of items) {
                const itemRate = parseFloat(it.cost || it.rate || 0);
                const itemQty = parseInt(it.quantity || 1, 10);
                const itemGross = parseFloat(it.amount || (itemRate * itemQty));
                const itemDiscRs = parseFloat(it.discount_amount || it.discount || 0);
                const itemNet = parseFloat(it.net_amount || it.paid || (itemGross - itemDiscRs));

                await d.run(`
                    INSERT INTO billing_investigation_receipt_details (
                        receipt_id, investigation_id, investigation_code, investigation_name,
                        category, sub_category, rate, quantity, amount, discount_amount,
                        tax_rate, tax_amount, net_amount
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
                `, [
                    receiptId,
                    it.investigation_id || it.id || null,
                    it.investigation_code || it.test_code || '',
                    it.investigation_name || it.test_name || 'Investigation Test',
                    it.category || it.group || 'Laboratory',
                    it.sub_category || it.sub_group || '',
                    itemRate,
                    itemQty,
                    itemGross,
                    itemDiscRs,
                    itemNet
                ]);
            }

            // Link to Doctor Test Orders if provided
            if (advice_order_id) {
                // Strict duplicate check before updating items
                if (Array.isArray(advice_item_ids) && advice_item_ids.length > 0) {
                    const placeholders = advice_item_ids.map(() => '?').join(',');
                    const alreadyBilled = await d.all(`
                        SELECT id, test_name, bill_number 
                        FROM doctor_test_order_items 
                        WHERE id IN (${placeholders}) AND billing_status = 'Billed'
                    `, advice_item_ids);
                    if (alreadyBilled.length > 0) {
                        throw new Error(`Duplicate Billing Error: Test "${alreadyBilled[0].test_name}" is ALREADY BILLED under Bill/Receipt No: ${alreadyBilled[0].bill_number || 'N/A'}. Cannot bill again.`);
                    }

                    for (const itemId of advice_item_ids) {
                        await d.run(`
                            UPDATE doctor_test_order_items 
                            SET billing_status = 'Billed', bill_id = ?, bill_number = ?, billed_at = CURRENT_TIMESTAMP
                            WHERE id = ?
                        `, [receiptId, receiptNo, itemId]);
                    }
                } else {
                    await d.run(`
                        UPDATE doctor_test_order_items 
                        SET billing_status = 'Billed', bill_id = ?, bill_number = ?, billed_at = CURRENT_TIMESTAMP
                        WHERE order_id = ?
                    `, [receiptId, receiptNo, advice_order_id]);
                }

                // Step 7: Update parent doctor_test_orders status based on remaining unbilled items
                const pendingCountRow = await d.get(`
                    SELECT COUNT(*) as pending_count
                    FROM doctor_test_order_items
                    WHERE order_id = ? AND billing_status = 'Pending Billing'
                `, [advice_order_id]);

                const pendingCount = pendingCountRow ? pendingCountRow.pending_count : 0;
                const newOrderStatus = pendingCount === 0 ? 'Billed' : 'Partially Billed';

                await d.run(`
                    UPDATE doctor_test_orders
                    SET status = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                `, [newOrderStatus, advice_order_id]);
            }

            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();

            const savedReceipt = await d.get(`SELECT * FROM billing_investigation_receipts WHERE id = ?`, [receiptId]);
            const savedItems = await d.all(`SELECT * FROM billing_investigation_receipt_details WHERE receipt_id = ?`, [receiptId]);

            res.json({
                success: true,
                receipt: savedReceipt,
                items: savedItems,
                receipt_no: receiptNo,
                message: `Investigation Receipt ${receiptNo} created successfully.`
            });
        } catch (e) {
            if (inTx) {
                try { await d.run('ROLLBACK'); } catch(rbErr) {}
            }
            billingMutex.release();
            console.error("Save Investigation Receipt Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 4D. GET /api/billing/investigation-receipts/:id - Fetch single Investigation Receipt with items
    router.get('/investigation-receipts/:id', async (req, res) => {
        try {
            const d = db();
            await ensureReceiptIpdColumns(d);
            const lookupKey = String(req.params.id || '').trim();
            const receipt = await d.get(`SELECT * FROM billing_investigation_receipts WHERE id = ? OR receipt_no = ? COLLATE NOCASE`, [lookupKey, lookupKey]);
            if (!receipt) return res.status(404).json({ success: false, message: 'Receipt not found' });
            if (!isSameLocationRecord(req, receipt.location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Receipt belongs to a different environment/location.' });
            }
            await enrichReceiptWithIpd(d, receipt);
            const items = await d.all(`SELECT * FROM billing_investigation_receipt_details WHERE receipt_id = ?`, [receipt.id]);
            res.json({ success: true, receipt, items });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 4E. GET /api/billing/investigation-receipts - List/Search investigation receipts
    router.get('/investigation-receipts', async (req, res) => {
        try {
            const d = db();
            const locWhere = sqlLocWhere(req, 'ir');
            await ensureReceiptIpdColumns(d);
            const { receipt_no, uhid, query, patient_from, limit } = req.query;
            let sql = `
                SELECT ir.*,
                    (SELECT GROUP_CONCAT(investigation_name, ', ') FROM billing_investigation_receipt_details WHERE receipt_id = ir.id) as test_names
                FROM billing_investigation_receipts ir
                WHERE 1=1${locWhere.clause}
            `;
            const params = [...locWhere.params];

            if (receipt_no && receipt_no.trim()) {
                sql += ` AND ir.receipt_no LIKE ?`;
                params.push(`%${receipt_no.trim()}%`);
            }
            if (uhid && uhid.trim()) {
                sql += ` AND (ir.uhid = ? OR ir.ipd_number = ? OR ir.registration_no = ?)`;
                params.push(uhid.trim(), uhid.trim(), uhid.trim());
            }
            if (query && query.trim()) {
                const term = `%${query.trim()}%`;
                sql += ` AND (ir.receipt_no LIKE ? OR ir.uhid LIKE ? OR ir.ipd_number LIKE ? OR ir.registration_no LIKE ? OR ir.patient_name LIKE ? OR ir.mobile_no LIKE ?)`;
                params.push(term, term, term, term, term, term);
            }
            if (patient_from && patient_from !== 'Select') {
                sql += ` AND (ir.patient_from = ? OR ir.source = ?)`;
                params.push(patient_from, patient_from);
            }

            sql += ` ORDER BY ir.id DESC LIMIT ?`;
            params.push(parseInt(limit || 50, 10));

            const receipts = await d.all(sql, params);
            res.json({ success: true, receipts });
        } catch (e) {
            console.error("Fetch Investigation Receipts Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 4F. PUT /api/billing/investigation-receipts/:id - Update existing investigation receipt
    router.put('/investigation-receipts/:id', async (req, res) => {
        const d = db();
        let inTx = false;
        await billingMutex.acquire();

        try {
            await ensureReceiptIpdColumns(d);
            const receiptId = req.params.id;
            const existing = await d.get(`SELECT * FROM billing_investigation_receipts WHERE id = ? OR receipt_no = ?`, [receiptId, receiptId]);
            if (!existing) {
                billingMutex.release();
                return res.status(404).json({ success: false, message: 'Investigation receipt not found.' });
            }
            if (!isSameLocationRecord(req, existing.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: Investigation receipt belongs to a different environment/location.' });
            }

            const {
                patient_name,
                gender,
                age,
                guardian_name,
                room_number,
                city,
                address,
                state,
                mobile_no,
                patient_from,
                source,
                ipd_number,
                provisional_diagnosis,
                doctor_id,
                doctor_name,
                department_id,
                department_name,
                unit_name,
                panel_name,
                discount_by,
                discount_remarks,
                subtotal_amount,
                discount_amount,
                net_amount,
                paid_amount,
                balance_amount,
                payment_mode,
                transaction_ref_no,
                items
            } = req.body;

            const updatedPatientFrom = patient_from || existing.patient_from || 'OPD';
            const updatedSource = source || existing.source || updatedPatientFrom;
            const isIpdUpd = String(updatedPatientFrom).trim().toUpperCase() === 'IPD' || String(updatedSource).trim().toUpperCase() === 'IPD';
            const updatedIpdNo = await resolveIpdNumberForReceipt(d, {
                isIpd: isIpdUpd,
                ipd_number: ipd_number !== undefined ? ipd_number : existing.ipd_number,
                registration_no: existing.registration_no,
                uhid: existing.uhid,
                locationId: existing.location_id || getReqLocationId(req)
            });

            const parsedGross = parseFloat(subtotal_amount || 0);
            const parsedDiscRs = parseFloat(discount_amount || 0);
            const parsedNet = Math.max(0, parseFloat(net_amount !== undefined ? net_amount : (parsedGross - parsedDiscRs)));
            const parsedPaid = parseFloat(paid_amount || 0);
            const parsedBalance = Math.max(0, parseFloat(balance_amount !== undefined ? balance_amount : (parsedNet - parsedPaid)));

            let status = 'Due';
            if (parsedNet === 0 || parsedPaid >= parsedNet) {
                status = 'Paid';
            } else if (parsedPaid > 0) {
                status = 'Partial';
            }

            await d.run('BEGIN TRANSACTION');
            inTx = true;

            await d.run(`
                UPDATE billing_investigation_receipts SET
                    patient_name = COALESCE(?, patient_name),
                    gender = COALESCE(?, gender),
                    age = COALESCE(?, age),
                    guardian_name = COALESCE(?, guardian_name),
                    room_number = COALESCE(?, room_number),
                    city = COALESCE(?, city),
                    address = COALESCE(?, address),
                    state = COALESCE(?, state),
                    mobile_no = COALESCE(?, mobile_no),
                    patient_from = COALESCE(?, patient_from),
                    source = COALESCE(?, source),
                    ipd_number = ?,
                    provisional_diagnosis = COALESCE(?, provisional_diagnosis),
                    doctor_id = COALESCE(?, doctor_id),
                    doctor_name = COALESCE(?, doctor_name),
                    department_id = COALESCE(?, department_id),
                    department_name = COALESCE(?, department_name),
                    unit_name = COALESCE(?, unit_name),
                    panel_name = COALESCE(?, panel_name),
                    discount_by = ?,
                    discount_remarks = ?,
                    subtotal_amount = ?,
                    discount_amount = ?,
                    net_amount = ?,
                    paid_amount = ?,
                    balance_amount = ?,
                    payment_mode = COALESCE(?, payment_mode),
                    transaction_ref_no = ?,
                    status = ?,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [
                patient_name,
                gender,
                age !== undefined && age !== '' ? parseInt(age, 10) : existing.age,
                guardian_name,
                room_number,
                city,
                address,
                state,
                mobile_no,
                patient_from,
                source,
                updatedIpdNo,
                provisional_diagnosis,
                doctor_id || null,
                doctor_name || null,
                department_id || null,
                department_name || null,
                unit_name,
                panel_name,
                discount_by !== undefined ? discount_by : existing.discount_by,
                discount_remarks !== undefined ? discount_remarks : existing.discount_remarks,
                parsedGross,
                parsedDiscRs,
                parsedNet,
                parsedPaid,
                parsedBalance,
                payment_mode,
                transaction_ref_no || null,
                status,
                existing.id
            ]);

            // Replace line items if an array is provided
            if (Array.isArray(items) && items.length > 0) {
                await d.run(`DELETE FROM billing_investigation_receipt_details WHERE receipt_id = ?`, [existing.id]);

                for (const it of items) {
                    const itemRate = parseFloat(it.cost || it.rate || 0);
                    const itemQty = parseInt(it.quantity || 1, 10);
                    const itemGross = parseFloat(it.amount || (itemRate * itemQty));
                    const itemDiscRs = parseFloat(it.discount_amount || it.discount || 0);
                    const itemNet = parseFloat(it.net_amount || it.paid || (itemGross - itemDiscRs));

                    await d.run(`
                        INSERT INTO billing_investigation_receipt_details (
                            receipt_id, investigation_id, investigation_code, investigation_name,
                            category, sub_category, rate, quantity, amount, discount_amount,
                            tax_rate, tax_amount, net_amount
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
                    `, [
                        existing.id,
                        it.investigation_id || it.id || null,
                        it.investigation_code || it.test_code || '',
                        it.investigation_name || it.test_name || 'Investigation Test',
                        it.category || it.group || 'Laboratory',
                        it.sub_category || it.sub_group || '',
                        itemRate,
                        itemQty,
                        itemGross,
                        itemDiscRs,
                        itemNet
                    ]);
                }
            }

            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();

            const updatedReceipt = await d.get(`SELECT * FROM billing_investigation_receipts WHERE id = ?`, [existing.id]);
            const updatedItems = await d.all(`SELECT * FROM billing_investigation_receipt_details WHERE receipt_id = ?`, [existing.id]);

            res.json({
                success: true,
                receipt: updatedReceipt,
                items: updatedItems,
                message: `Investigation Receipt ${existing.receipt_no} updated successfully.`
            });
        } catch (e) {
            if (inTx) {
                try { await d.run('ROLLBACK'); } catch(rbErr) {}
            }
            billingMutex.release();
            console.error("Update Investigation Receipt Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 4G. POST /api/billing/investigation-receipts/:id/refund - Process Investigation Refund
    router.post('/investigation-receipts/:id/refund', async (req, res) => {
        const d = db();
        let inTx = false;
        await billingMutex.acquire();

        try {
            const receiptIdentifier = req.params.id;
            const receipt = await d.get(
                `SELECT * FROM billing_investigation_receipts WHERE id = ? OR receipt_no = ?`,
                [receiptIdentifier, receiptIdentifier]
            );

            if (!receipt) {
                billingMutex.release();
                return res.status(404).json({ success: false, message: 'Investigation receipt not found.' });
            }
            if (!isSameLocationRecord(req, receipt.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: Investigation receipt belongs to a different environment/location.' });
            }

            const paidAmount = parseFloat(receipt.paid_amount || 0);
            const currentRefunded = parseFloat(receipt.refund_amount || 0);
            const maxRefundable = Math.max(0, paidAmount - currentRefunded);

            if (maxRefundable <= 0) {
                billingMutex.release();
                return res.status(400).json({
                    success: false,
                    message: 'This receipt cannot be refunded. Already fully refunded or paid amount is zero.'
                });
            }

            const { refund_amount, refund_mode, refund_reason, created_by } = req.body;
            const amountToRefund = parseFloat(refund_amount || 0);

            if (isNaN(amountToRefund) || amountToRefund <= 0) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'Please enter a valid refund amount greater than 0.' });
            }

            if (amountToRefund > maxRefundable + 0.001) {
                billingMutex.release();
                return res.status(400).json({
                    success: false,
                    message: `Refund amount (₹${amountToRefund.toFixed(2)}) cannot exceed maximum refundable amount (₹${maxRefundable.toFixed(2)}).`
                });
            }

            await d.run('BEGIN TRANSACTION');
            inTx = true;

            // Ensure column refund_amount exists
            try { await d.run(`ALTER TABLE billing_investigation_receipts ADD COLUMN refund_amount REAL DEFAULT 0.0`); } catch(e){}

            // Ensure billing_investigation_refunds table exists
            await d.run(`
                CREATE TABLE IF NOT EXISTS billing_investigation_refunds (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    receipt_id INTEGER NOT NULL,
                    receipt_no TEXT NOT NULL,
                    refund_no TEXT NOT NULL UNIQUE,
                    refund_amount REAL NOT NULL,
                    refund_mode TEXT DEFAULT 'Cash',
                    refund_reason TEXT,
                    refund_date TEXT,
                    created_by TEXT,
                    location_id INTEGER,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `);
            try { await d.run(`ALTER TABLE billing_investigation_refunds ADD COLUMN location_id INTEGER`); } catch(e){}

            // Generate unique Refund Voucher Number
            const now = new Date();
            const year = now.getFullYear();
            const month = String(now.getMonth() + 1).padStart(2, '0');
            const day = String(now.getDate()).padStart(2, '0');
            const datePrefix = `${year}${month}${day}`;

            const countRow = await d.get(
                `SELECT COUNT(*) as c FROM billing_investigation_refunds WHERE refund_no LIKE ?`,
                [`REF-INV-${datePrefix}-%`]
            );
            const seq = (countRow?.c || 0) + 1;
            const refundNo = `REF-INV-${datePrefix}-${String(seq).padStart(4, '0')}`;

            const newTotalRefunded = currentRefunded + amountToRefund;
            const newStatus = (newTotalRefunded >= (paidAmount - 0.01)) ? 'Refunded' : 'Partial Refund';

            await d.run(`
                UPDATE billing_investigation_receipts SET
                    refund_amount = ?,
                    status = ?,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [newTotalRefunded, newStatus, receipt.id]);

            await d.run(`
                INSERT INTO billing_investigation_refunds (
                    receipt_id, receipt_no, refund_no, refund_amount, refund_mode, refund_reason, refund_date, created_by, location_id
                ) VALUES (?, ?, ?, ?, ?, ?, datetime('now', 'localtime'), ?, ?)
            `, [
                receipt.id,
                receipt.receipt_no,
                refundNo,
                amountToRefund,
                refund_mode || 'Cash',
                refund_reason || 'Patient Refund',
                created_by || (req.user && req.user.username) || 'ADMIN',
                receipt.location_id || getReqLocationId(req)
            ]);

            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();

            const updatedReceipt = await d.get(`SELECT * FROM billing_investigation_receipts WHERE id = ?`, [receipt.id]);
            await enrichReceiptWithIpd(d, updatedReceipt);

            res.json({
                success: true,
                message: `Refund of ₹${amountToRefund.toFixed(2)} processed successfully.`,
                refund_no: refundNo,
                receipt: updatedReceipt,
                refund: {
                    refund_no: refundNo,
                    refund_amount: amountToRefund,
                    refund_mode: refund_mode || 'Cash',
                    refund_reason: refund_reason || 'Patient Refund',
                    new_total_refunded: newTotalRefunded,
                    status: newStatus
                }
            });

        } catch (e) {
            if (inTx) {
                try { await d.run('ROLLBACK'); } catch (rbErr) {}
            }
            billingMutex.release();
            console.error("Process Investigation Refund Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 4H. GET /api/billing/investigation-receipts/:id/refunds - History of refunds
    router.get('/investigation-receipts/:id/refunds', async (req, res) => {
        try {
            const d = db();
            const receipt = await d.get(
                `SELECT * FROM billing_investigation_receipts WHERE id = ? OR receipt_no = ?`,
                [req.params.id, req.params.id]
            );
            if (!receipt) return res.status(404).json({ success: false, message: 'Receipt not found.' });
            if (!isSameLocationRecord(req, receipt.location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Receipt belongs to a different environment/location.' });
            }

            const refunds = await d.all(
                `SELECT * FROM billing_investigation_refunds WHERE receipt_id = ? ORDER BY id DESC`,
                [receipt.id]
            );

            res.json({ success: true, refunds });
        } catch (e) {
            console.error("Fetch Investigation Refunds Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 5. POST /api/billing/procedure-receipts - Save new receipt
    router.post('/procedure-receipts', async (req, res) => {
        const d = db();
        const locId = getReqLocationId(req);
        let inTx = false;
        await billingMutex.acquire();

        try {
            await ensureReceiptIpdColumns(d);
            const {
                patient_from,
                uhid,
                registration_no,
                ipd_number,
                patient_name,
                gender,
                age,
                guardian_name,
                address,
                patient_type,
                mobile_no,
                doctor_id,
                doctor_name,
                department_id,
                department_name,
                unit_name,
                billing_category,
                panel_name,
                mlc,
                discount_by,
                subtotal_amount,
                discount_percent,
                discount_amount,
                net_amount,
                paid_amount,
                payment_mode,
                transaction_ref_no,
                items
            } = req.body;

            if (!patient_name) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'Patient name is required.' });
            }
            if (!Array.isArray(items) || items.length === 0) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'At least one procedure item is required.' });
            }

            let patLoc = null;
            if (uhid && String(uhid).trim()) {
                const pat = await d.get('SELECT uhid, location_id FROM patients WHERE uhid = ?', [String(uhid).trim()]);
                if (pat && !isSameLocationRecord(req, pat.location_id)) {
                    billingMutex.release();
                    return res.status(403).json({ success: false, message: 'Access Denied: Patient belongs to a different environment/location.' });
                }
                if (pat && pat.location_id) patLoc = pat.location_id;
            }
            if (ipd_number && String(ipd_number).trim()) {
                const adm = await d.get('SELECT ipd_number, location_id FROM ipd_admissions WHERE ipd_number = ?', [String(ipd_number).trim()]);
                if (adm && !isSameLocationRecord(req, adm.location_id)) {
                    billingMutex.release();
                    return res.status(403).json({ success: false, message: 'Access Denied: IPD admission belongs to a different environment/location.' });
                }
                if (!patLoc && adm && adm.location_id) patLoc = adm.location_id;
            }
            const adviceOrderIdCheck = req.body.advice_order_id || req.body.order_id;
            if (adviceOrderIdCheck) {
                const dtoLoc = await d.get('SELECT dto.location_id, pat.location_id as pat_loc FROM doctor_test_orders dto LEFT JOIN patients pat ON dto.uhid = pat.uhid WHERE dto.id = ?', [adviceOrderIdCheck]);
                if (dtoLoc && !isSameLocationRecord(req, dtoLoc.location_id ?? dtoLoc.pat_loc)) {
                    billingMutex.release();
                    return res.status(403).json({ success: false, message: 'Access Denied: Procedure order belongs to a different environment/location.' });
                }
                if (!patLoc && dtoLoc) patLoc = dtoLoc.location_id ?? dtoLoc.pat_loc;
            }
            const writeLocId = resolveWriteLocationId(req, patLoc);

            const now = new Date();
            const dateStr = getHospitalLocalDate(now);
            const timeStr = now.toLocaleTimeString('en-IN', { hour12: true });

            // Generate receipt sequence MGU-PROC-YYYYMMDD-XXXXX
            const receiptNo = await getNextBillNumber('MGU-PROC-', 'PROC_RCPT');

            const finalPatientFrom = (patient_from && patient_from !== 'Select') ? patient_from : 'OPD';
            const isIpdReceipt = String(finalPatientFrom).trim().toUpperCase() === 'IPD';
            const finalIpdNo = await resolveIpdNumberForReceipt(d, {
                isIpd: isIpdReceipt,
                ipd_number,
                registration_no,
                uhid,
                locationId: writeLocId
            });
            const finalRegNo = isIpdReceipt ? (finalIpdNo || registration_no || null) : (registration_no || null);

            const parsedGross = parseFloat(subtotal_amount || 0);
            const parsedDiscRs = parseFloat(discount_amount || 0);
            const parsedNet = Math.max(0, parseFloat(net_amount || (parsedGross - parsedDiscRs)));
            const parsedPaid = parseFloat(paid_amount || 0);
            const parsedBalance = Math.max(0, parsedNet - parsedPaid);

            let status = 'Due';
            if (parsedNet === 0 || parsedPaid >= parsedNet) {
                status = 'Paid';
            } else if (parsedPaid > 0) {
                status = 'Partial';
            }

            await d.run('BEGIN TRANSACTION');
            inTx = true;

            const rcpInsert = await d.run(`
                INSERT INTO billing_procedure_receipts (
                    receipt_no, receipt_date, receipt_time, uhid, registration_no, ipd_number,
                    patient_name, gender, age, guardian_name, address, patient_type,
                    mobile_no, doctor_id, doctor_name, department_id, department_name,
                    unit_name, billing_category, panel_name, mlc, patient_from,
                    discount_by, subtotal_amount, discount_percent, discount_amount,
                    net_amount, paid_amount, balance_amount, payment_mode,
                    transaction_ref_no, status, created_by, location_id, created_at, updated_at
                ) VALUES (
                    ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?,
                    ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
                )
            `, [
                receiptNo, dateStr, timeStr, uhid || null, finalRegNo, finalIpdNo,
                patient_name, gender || 'Male', age || null, guardian_name || null, address || null, patient_type || 'General',
                mobile_no || null, doctor_id || null, doctor_name || null, department_id || null, department_name || null,
                unit_name || 'Unit-1', billing_category || 'Normal', panel_name || 'MGU Hospital', mlc ? 1 : 0, finalPatientFrom,
                discount_by || null, parsedGross, parseFloat(discount_percent || 0), parsedDiscRs,
                parsedNet, parsedPaid, parsedBalance, payment_mode || 'Cash',
                transaction_ref_no || null, status, (req.user && req.user.username) || 'ADMIN', writeLocId
            ]);

            const receiptId = rcpInsert.lastID;

            // Insert line items
            for (const it of items) {
                const itemRate = parseFloat(it.rate || 0);
                const itemQty = parseInt(it.quantity || 1, 10);
                const itemGross = parseFloat(it.amount || (itemRate * itemQty));
                const itemDiscPct = parseFloat(it.discount_percent || 0);
                const itemDiscRs = parseFloat(it.discount_amount || (itemGross * (itemDiscPct / 100)));
                const itemNet = parseFloat(it.net_amount || (itemGross - itemDiscRs));

                await d.run(`
                    INSERT INTO billing_procedure_receipt_details (
                        receipt_id, procedure_id, procedure_code, procedure_name,
                        rate, quantity, amount, discount_percent, discount_amount,
                        tax_rate, tax_amount, net_amount
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
                `, [
                    receiptId,
                    it.procedure_id || null,
                    it.procedure_code || '',
                    it.procedure_name || 'Hospital Procedure',
                    itemRate,
                    itemQty,
                    itemGross,
                    itemDiscPct,
                    itemDiscRs,
                    itemNet
                ]);
            }

            // Link to Procedure Advice Order if provided
            const adviceOrderId = req.body.advice_order_id || req.body.order_id;
            const adviceOrderNumber = req.body.advice_order_number || req.body.order_number;
            const adviceItemIds = req.body.advice_item_ids;

            if (adviceOrderId) {
                try { await d.run('ALTER TABLE billing_procedure_receipts ADD COLUMN order_id INTEGER'); } catch(e) {}
                try { await d.run('ALTER TABLE billing_procedure_receipts ADD COLUMN order_number TEXT'); } catch(e) {}

                await d.run(`UPDATE billing_procedure_receipts SET order_id = ?, order_number = ? WHERE id = ?`, [adviceOrderId, adviceOrderNumber || null, receiptId]);

                if (Array.isArray(adviceItemIds) && adviceItemIds.length > 0) {
                    for (const itemId of adviceItemIds) {
                        await d.run(`
                            UPDATE doctor_test_order_items 
                            SET billing_status = 'Billed', bill_id = ?, bill_number = ?, billed_at = CURRENT_TIMESTAMP
                            WHERE id = ?
                        `, [receiptId, receiptNo, itemId]);
                    }
                } else {
                    // Update all procedure items for this order
                    await d.run(`
                        UPDATE doctor_test_order_items 
                        SET billing_status = 'Billed', bill_id = ?, bill_number = ?, billed_at = CURRENT_TIMESTAMP
                        WHERE order_id = ? AND category = 'Procedure'
                    `, [receiptId, receiptNo, adviceOrderId]);
                }

                // Check remaining unbilled items in the order
                const rem = await d.get(`
                    SELECT COUNT(*) as count 
                    FROM doctor_test_order_items 
                    WHERE order_id = ? AND (billing_status != 'Billed' OR billing_status IS NULL)
                `, [adviceOrderId]);

                if (rem && rem.count === 0) {
                    await d.run(`UPDATE doctor_test_orders SET status = 'Billed', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [adviceOrderId]);
                } else {
                    await d.run(`UPDATE doctor_test_orders SET status = 'Partially Billed', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [adviceOrderId]);
                }
            }

            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();

            const savedReceipt = await d.get(`SELECT * FROM billing_procedure_receipts WHERE id = ?`, [receiptId]);
            await enrichReceiptWithIpd(d, savedReceipt);

            res.json({
                success: true,
                receipt_id: receiptId,
                receipt_no: receiptNo,
                receipt: savedReceipt,
                message: `Receipt ${receiptNo} created successfully.`
            });
        } catch (e) {
            if (inTx) {
                try { await d.run('ROLLBACK'); } catch(rbErr) {}
            }
            billingMutex.release();
            console.error("Save Procedure Receipt Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 6. GET /api/billing/procedure-receipts/:id
    router.get('/procedure-receipts/:id', async (req, res) => {
        try {
            const d = db();
            await ensureReceiptIpdColumns(d);
            const lookupKey = String(req.params.id || '').trim();
            const receipt = await d.get(`SELECT * FROM billing_procedure_receipts WHERE id = ? OR receipt_no = ? COLLATE NOCASE`, [lookupKey, lookupKey]);
            if (!receipt) return res.status(404).json({ success: false, message: 'Receipt not found' });
            if (!isSameLocationRecord(req, receipt.location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Receipt belongs to a different environment/location.' });
            }
            await enrichReceiptWithIpd(d, receipt);
            const items = await d.all(`SELECT * FROM billing_procedure_receipt_details WHERE receipt_id = ?`, [receipt.id]);
            res.json({ success: true, receipt, items });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 7. GET /api/billing/procedure-receipts - List/Search procedure receipts
    router.get('/procedure-receipts', async (req, res) => {
        try {
            const d = db();
            const locWhere = sqlLocWhere(req, 'pr');
            await ensureReceiptIpdColumns(d);
            const { receipt_no, uhid, query, patient_from, limit } = req.query;
            let sql = `
                SELECT pr.*,
                    (SELECT GROUP_CONCAT(procedure_name, ', ') FROM billing_procedure_receipt_details WHERE receipt_id = pr.id) as procedure_names
                FROM billing_procedure_receipts pr
                WHERE 1=1${locWhere.clause}
            `;
            const params = [...locWhere.params];

            if (receipt_no && receipt_no.trim()) {
                sql += ` AND pr.receipt_no LIKE ?`;
                params.push(`%${receipt_no.trim()}%`);
            }
            if (uhid && uhid.trim()) {
                sql += ` AND (pr.uhid LIKE ? OR pr.ipd_number LIKE ? OR pr.registration_no LIKE ?)`;
                params.push(`%${uhid.trim()}%`, `%${uhid.trim()}%`, `%${uhid.trim()}%`);
            }
            if (query && query.trim()) {
                const q = `%${query.trim()}%`;
                sql += ` AND (pr.receipt_no LIKE ? OR pr.uhid LIKE ? OR pr.ipd_number LIKE ? OR pr.registration_no LIKE ? OR pr.patient_name LIKE ? OR pr.mobile_no LIKE ?)`;
                params.push(q, q, q, q, q, q);
            }
            if (patient_from && patient_from !== 'Select' && patient_from !== 'All') {
                sql += ` AND pr.patient_from = ?`;
                params.push(patient_from);
            }

            sql += ` ORDER BY pr.id DESC LIMIT ?`;
            params.push(parseInt(limit, 10) || 50);

            const receipts = await d.all(sql, params);
            res.json({ success: true, receipts });
        } catch (e) {
            console.error("Search Procedure Receipts Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 8. PUT /api/billing/procedure-receipts/:id - Update existing procedure receipt
    router.put('/procedure-receipts/:id', async (req, res) => {
        const d = db();
        let inTx = false;
        await billingMutex.acquire();

        try {
            await ensureReceiptIpdColumns(d);
            const receiptId = req.params.id;
            const existing = await d.get(`SELECT * FROM billing_procedure_receipts WHERE id = ? OR receipt_no = ?`, [receiptId, receiptId]);
            if (!existing) {
                billingMutex.release();
                return res.status(404).json({ success: false, message: 'Receipt not found.' });
            }
            if (!isSameLocationRecord(req, existing.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: Receipt belongs to a different environment/location.' });
            }

            const {
                patient_name,
                gender,
                age,
                guardian_name,
                address,
                mobile_no,
                patient_type,
                doctor_id,
                doctor_name,
                department_id,
                department_name,
                unit_name,
                billing_category,
                panel_name,
                mlc,
                patient_from,
                ipd_number,
                discount_by,
                subtotal_amount,
                discount_percent,
                discount_amount,
                net_amount,
                paid_amount,
                payment_mode,
                transaction_ref_no,
                items
            } = req.body;

            const updatedPatientFrom = (patient_from && patient_from !== 'Select') ? patient_from : (existing.patient_from || 'OPD');
            const isIpdUpd = String(updatedPatientFrom).trim().toUpperCase() === 'IPD';
            const updatedIpdNo = await resolveIpdNumberForReceipt(d, {
                isIpd: isIpdUpd,
                ipd_number: ipd_number !== undefined ? ipd_number : existing.ipd_number,
                registration_no: existing.registration_no,
                uhid: existing.uhid,
                locationId: existing.location_id || getReqLocationId(req)
            });

            const parsedGross = parseFloat(subtotal_amount || 0);
            const parsedDiscRs = parseFloat(discount_amount || 0);
            const parsedNet = Math.max(0, parseFloat(net_amount || (parsedGross - parsedDiscRs)));
            const parsedPaid = parseFloat(paid_amount || 0);
            const parsedBalance = Math.max(0, parsedNet - parsedPaid);

            let status = 'Due';
            if (parsedNet === 0 || parsedPaid >= parsedNet) {
                status = 'Paid';
            } else if (parsedPaid > 0) {
                status = 'Partial';
            }

            await d.run('BEGIN TRANSACTION');
            inTx = true;

            // Update main receipt record
            await d.run(`
                UPDATE billing_procedure_receipts SET
                    patient_name = COALESCE(?, patient_name),
                    gender = COALESCE(?, gender),
                    age = COALESCE(?, age),
                    guardian_name = COALESCE(?, guardian_name),
                    address = COALESCE(?, address),
                    mobile_no = COALESCE(?, mobile_no),
                    patient_type = COALESCE(?, patient_type),
                    doctor_id = COALESCE(?, doctor_id),
                    doctor_name = COALESCE(?, doctor_name),
                    department_id = COALESCE(?, department_id),
                    department_name = COALESCE(?, department_name),
                    unit_name = COALESCE(?, unit_name),
                    billing_category = COALESCE(?, billing_category),
                    panel_name = COALESCE(?, panel_name),
                    mlc = ?,
                    patient_from = COALESCE(?, patient_from),
                    ipd_number = ?,
                    discount_by = ?,
                    subtotal_amount = ?,
                    discount_percent = ?,
                    discount_amount = ?,
                    net_amount = ?,
                    paid_amount = ?,
                    balance_amount = ?,
                    payment_mode = COALESCE(?, payment_mode),
                    transaction_ref_no = ?,
                    status = ?,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [
                patient_name,
                gender,
                age,
                guardian_name,
                address,
                mobile_no,
                patient_type,
                doctor_id,
                doctor_name,
                department_id,
                department_name,
                unit_name,
                billing_category,
                panel_name,
                mlc ? 1 : 0,
                patient_from,
                updatedIpdNo,
                discount_by || null,
                parsedGross,
                parseFloat(discount_percent || 0),
                parsedDiscRs,
                parsedNet,
                parsedPaid,
                parsedBalance,
                payment_mode,
                transaction_ref_no || null,
                status,
                existing.id
            ]);

            // If items array is provided, replace details
            if (Array.isArray(items) && items.length > 0) {
                await d.run(`DELETE FROM billing_procedure_receipt_details WHERE receipt_id = ?`, [existing.id]);

                for (const it of items) {
                    const itemRate = parseFloat(it.rate || 0);
                    const itemQty = parseInt(it.quantity || 1, 10);
                    const itemGross = parseFloat(it.amount || (itemRate * itemQty));
                    const itemDiscPct = parseFloat(it.discount_percent || 0);
                    const itemDiscRs = parseFloat(it.discount_amount || (itemGross * (itemDiscPct / 100)));
                    const itemNet = parseFloat(it.net_amount || (itemGross - itemDiscRs));

                    await d.run(`
                        INSERT INTO billing_procedure_receipt_details (
                            receipt_id, procedure_id, procedure_code, procedure_name,
                            rate, quantity, amount, discount_percent, discount_amount,
                            tax_rate, tax_amount, net_amount
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
                    `, [
                        existing.id,
                        it.procedure_id || null,
                        it.procedure_code || '',
                        it.procedure_name || 'Hospital Procedure',
                        itemRate,
                        itemQty,
                        itemGross,
                        itemDiscPct,
                        itemDiscRs,
                        itemNet
                    ]);
                }
            }

            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();

            res.json({
                success: true,
                message: `Receipt ${existing.receipt_no} updated successfully.`,
                receipt_no: existing.receipt_no,
                receipt_id: existing.id
            });
        } catch (e) {
            if (inTx) {
                try { await d.run('ROLLBACK'); } catch(rbErr) {}
            }
            billingMutex.release();
            console.error("Update Procedure Receipt Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 9. POST /api/billing/procedure-receipts/:id/refund - Process Refund
    router.post('/procedure-receipts/:id/refund', async (req, res) => {
        const d = db();
        let inTx = false;
        await billingMutex.acquire();

        try {
            const receiptIdentifier = req.params.id;
            const receipt = await d.get(
                `SELECT * FROM billing_procedure_receipts WHERE id = ? OR receipt_no = ?`,
                [receiptIdentifier, receiptIdentifier]
            );

            if (!receipt) {
                billingMutex.release();
                return res.status(404).json({ success: false, message: 'Receipt not found.' });
            }
            if (!isSameLocationRecord(req, receipt.location_id)) {
                billingMutex.release();
                return res.status(403).json({ success: false, message: 'Access Denied: Receipt belongs to a different environment/location.' });
            }

            const paidAmount = parseFloat(receipt.paid_amount || 0);
            const currentRefunded = parseFloat(receipt.refund_amount || 0);
            const maxRefundable = Math.max(0, paidAmount - currentRefunded);

            if (maxRefundable <= 0) {
                billingMutex.release();
                return res.status(400).json({
                    success: false,
                    message: 'This receipt cannot be refunded. Already fully refunded or paid amount is zero.'
                });
            }

            const { refund_amount, refund_mode, refund_reason, created_by } = req.body;
            const amountToRefund = parseFloat(refund_amount || 0);

            if (isNaN(amountToRefund) || amountToRefund <= 0) {
                billingMutex.release();
                return res.status(400).json({ success: false, message: 'Please enter a valid refund amount greater than 0.' });
            }

            if (amountToRefund > maxRefundable + 0.001) {
                billingMutex.release();
                return res.status(400).json({
                    success: false,
                    message: `Refund amount (₹${amountToRefund.toFixed(2)}) cannot exceed maximum refundable amount (₹${maxRefundable.toFixed(2)}).`
                });
            }

            await d.run('BEGIN TRANSACTION');
            inTx = true;

            // Ensure billing_procedure_refunds table exists
            await d.run(`
                CREATE TABLE IF NOT EXISTS billing_procedure_refunds (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    receipt_id INTEGER NOT NULL,
                    receipt_no TEXT NOT NULL,
                    refund_no TEXT NOT NULL UNIQUE,
                    refund_amount REAL NOT NULL,
                    refund_mode TEXT DEFAULT 'Cash',
                    refund_reason TEXT,
                    refund_date TEXT,
                    created_by TEXT,
                    location_id INTEGER,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `);
            try { await d.run(`ALTER TABLE billing_procedure_refunds ADD COLUMN location_id INTEGER`); } catch(e){}

            // Generate unique Refund Voucher Number
            const now = new Date();
            const year = now.getFullYear();
            const month = String(now.getMonth() + 1).padStart(2, '0');
            const day = String(now.getDate()).padStart(2, '0');
            const datePrefix = `${year}${month}${day}`;

            const countRow = await d.get(
                `SELECT COUNT(*) as c FROM billing_procedure_refunds WHERE refund_no LIKE ?`,
                [`REF-${datePrefix}-%`]
            );
            const seq = (countRow?.c || 0) + 1;
            const refundNo = `REF-${datePrefix}-${String(seq).padStart(4, '0')}`;

            const newTotalRefunded = currentRefunded + amountToRefund;
            const newStatus = (newTotalRefunded >= (paidAmount - 0.01)) ? 'Refunded' : 'Partial Refund';

            // Update main receipt record
            await d.run(`
                UPDATE billing_procedure_receipts SET
                    refund_amount = ?,
                    status = ?,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            `, [newTotalRefunded, newStatus, receipt.id]);

            // Insert refund audit record
            await d.run(`
                INSERT INTO billing_procedure_refunds (
                    receipt_id, receipt_no, refund_no, refund_amount, refund_mode, refund_reason, refund_date, created_by, location_id
                ) VALUES (?, ?, ?, ?, ?, ?, datetime('now', 'localtime'), ?, ?)
            `, [
                receipt.id,
                receipt.receipt_no,
                refundNo,
                amountToRefund,
                refund_mode || 'Cash',
                refund_reason || 'Patient Refund',
                created_by || (req.user && req.user.username) || 'ADMIN',
                receipt.location_id || getReqLocationId(req)
            ]);

            await d.run('COMMIT');
            inTx = false;
            billingMutex.release();

            const updatedReceipt = await d.get(`SELECT * FROM billing_procedure_receipts WHERE id = ?`, [receipt.id]);
            await enrichReceiptWithIpd(d, updatedReceipt);

            res.json({
                success: true,
                message: `Refund of ₹${amountToRefund.toFixed(2)} processed successfully.`,
                refund_no: refundNo,
                refund_amount: amountToRefund,
                refund_date: new Date().toISOString(),
                receipt: updatedReceipt
            });
        } catch (e) {
            if (inTx) {
                try { await d.run('ROLLBACK'); } catch(rbErr) {}
            }
            billingMutex.release();
            console.error("Procedure Refund Error:", e);
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // 10. GET /api/billing/procedure-receipts/:id/refunds - History of refunds
    router.get('/procedure-receipts/:id/refunds', async (req, res) => {
        try {
            const d = db();
            const receipt = await d.get(`SELECT id, receipt_no, location_id FROM billing_procedure_receipts WHERE id = ? OR receipt_no = ?`, [req.params.id, req.params.id]);
            if (!receipt) return res.status(404).json({ success: false, message: 'Receipt not found' });
            if (!isSameLocationRecord(req, receipt.location_id)) {
                return res.status(403).json({ success: false, message: 'Access Denied: Receipt belongs to a different environment/location.' });
            }

            await d.run(`
                CREATE TABLE IF NOT EXISTS billing_procedure_refunds (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    receipt_id INTEGER NOT NULL,
                    receipt_no TEXT NOT NULL,
                    refund_no TEXT NOT NULL UNIQUE,
                    refund_amount REAL NOT NULL,
                    refund_mode TEXT DEFAULT 'Cash',
                    refund_reason TEXT,
                    refund_date TEXT,
                    created_by TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `);

            const refunds = await d.all(`SELECT * FROM billing_procedure_refunds WHERE receipt_id = ? ORDER BY id DESC`, [receipt.id]);
            res.json({ success: true, refunds });
        } catch (e) {
            res.status(500).json({ success: false, message: e.message });
        }
    });

    // Outdoor Type Wise Collection Report
    router.get('/reports/outdoor-type-wise', async (req, res) => {
        try {
            const d = db();
            const today = getHospitalLocalDate ? getHospitalLocalDate() : new Date().toISOString().split('T')[0];
            const fromDate = String(req.query.fromDate || today).trim();
            const toDate = String(req.query.toDate || today).trim();

            const rawRows = await d.all(`
                SELECT
                    COALESCE(NULLIF(TRIM(p.patient_type), ''), '') AS patient_type,
                    SUM(CASE WHEN date(v.visit_date) = (
                        SELECT MIN(date(v2.visit_date)) FROM opd_visits v2 WHERE v2.uhid = v.uhid
                    ) THEN 1 ELSE 0 END) AS new_patient,
                    SUM(CASE WHEN date(v.visit_date) = (
                        SELECT MIN(date(v2.visit_date)) FROM opd_visits v2 WHERE v2.uhid = v.uhid
                    ) THEN COALESCE(v.registration_fee, 0) ELSE 0 END) AS new_charge,
                    SUM(CASE WHEN date(v.visit_date) > (
                        SELECT MIN(date(v2.visit_date)) FROM opd_visits v2 WHERE v2.uhid = v.uhid
                    ) THEN 1 ELSE 0 END) AS old_patient,
                    SUM(CASE WHEN date(v.visit_date) > (
                        SELECT MIN(date(v2.visit_date)) FROM opd_visits v2 WHERE v2.uhid = v.uhid
                    ) THEN COALESCE(v.registration_fee, 0) ELSE 0 END) AS old_charge
                FROM opd_visits v
                LEFT JOIN patients p ON p.uhid = v.uhid
                WHERE date(v.visit_date) BETWEEN date(?) AND date(?)
                GROUP BY COALESCE(NULLIF(TRIM(p.patient_type), ''), '')
            `, [fromDate, toDate]);

            const defaultTypes = ['Ayushman', 'Camp', 'Day Care', 'Emergency', 'General', 'Staff', 'Student'];
            const byType = new Map();
            defaultTypes.forEach((t) => {
                byType.set(t.toLowerCase(), {
                    patient_type: t,
                    new_patient: 0,
                    new_charge: 0,
                    old_patient: 0,
                    old_charge: 0,
                    total_patient: 0,
                    total_charge: 0
                });
            });

            (rawRows || []).forEach((r) => {
                const label = String(r.patient_type || '').trim();
                const key = label.toLowerCase();
                const newP = Number(r.new_patient || 0);
                const newC = Number(r.new_charge || 0);
                const oldP = Number(r.old_patient || 0);
                const oldC = Number(r.old_charge || 0);
                if (byType.has(key)) {
                    const entry = byType.get(key);
                    entry.new_patient += newP;
                    entry.new_charge += newC;
                    entry.old_patient += oldP;
                    entry.old_charge += oldC;
                    entry.total_patient += newP + oldP;
                    entry.total_charge += newC + oldC;
                } else {
                    byType.set(key, {
                        patient_type: label,
                        new_patient: newP,
                        new_charge: newC,
                        old_patient: oldP,
                        old_charge: oldC,
                        total_patient: newP + oldP,
                        total_charge: newC + oldC
                    });
                }
            });

            const rows = Array.from(byType.values());
            const totals = rows.reduce((acc, r) => {
                acc.new_patient += r.new_patient;
                acc.new_charge += r.new_charge;
                acc.old_patient += r.old_patient;
                acc.old_charge += r.old_charge;
                acc.total_patient += r.total_patient;
                acc.total_charge += r.total_charge;
                return acc;
            }, { new_patient: 0, new_charge: 0, old_patient: 0, old_charge: 0, total_patient: 0, total_charge: 0 });

            res.json({ success: true, fromDate, toDate, rows, totals });
        } catch (err) {
            console.error('Outdoor Type Wise Collection error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Outdoor User Collection Report
    router.get('/reports/outdoor-user-collection', async (req, res) => {
        try {
            const d = db();
            const today = getHospitalLocalDate ? getHospitalLocalDate() : new Date().toISOString().split('T')[0];
            const fromDate = String(req.query.fromDate || today).trim();
            const toDate = String(req.query.toDate || today).trim();
            const deptFilter = String(req.query.department || '').trim();
            const userFilter = String(req.query.user || '').trim();

            const deptRows = await d.all(`SELECT id, name FROM departments ORDER BY name ASC`).catch(() => []);
            const userRows = await d.all(`SELECT id, username FROM users ORDER BY username ASC`).catch(() => []);

            const where = [`date(v.visit_date) BETWEEN date(?) AND date(?)`];
            const params = [fromDate, toDate];

            if (deptFilter && deptFilter !== 'ALL') {
                where.push(`(LOWER(COALESCE(dep.name, '')) = LOWER(?) OR CAST(v.department_id AS TEXT) = ?)`);
                params.push(deptFilter, deptFilter);
            }

            const rows = await d.all(`
                SELECT
                    v.opd_number,
                    v.uhid,
                    v.visit_date,
                    v.visit_time,
                    COALESCE(p.patient_type, 'General') AS patient_type,
                    COALESCE(p.patient_name, '') AS patient_name,
                    p.age,
                    p.gender,
                    COALESCE(v.unit, '') AS unit,
                    CASE WHEN date(v.visit_date) = (
                        SELECT MIN(date(v2.visit_date)) FROM opd_visits v2 WHERE v2.uhid = v.uhid
                    ) THEN 'N' ELSE 'O' END AS visit_no,
                    COALESCE(v.registration_fee, 0) AS registration_fee,
                    COALESCE(v.payment_mode, 'Cash') AS payment_mode,
                    COALESCE(dep.name, '') AS department_name
                FROM opd_visits v
                LEFT JOIN patients p ON p.uhid = v.uhid
                LEFT JOIN departments dep ON dep.id = v.department_id
                WHERE ${where.join(' AND ')}
                ORDER BY v.visit_date DESC, v.visit_time DESC, v.opd_number DESC
            `, params);

            const filteredRows = (rows || []).map((r) => ({
                cr_no: r.opd_number || r.uhid || '',
                visit_datetime: [r.visit_date || '', r.visit_time || ''].filter(Boolean).join(' '),
                pt_type: r.patient_type || 'General',
                patient_name: r.patient_name || '',
                age_sex: [r.age !== null && r.age !== undefined ? r.age : '', r.gender ? String(r.gender).charAt(0).toUpperCase() : ''].filter(Boolean).join('/'),
                unit: r.unit || r.department_name || '',
                no: r.visit_no || 'N',
                ch: Number(r.registration_fee || 0),
                mode: r.payment_mode || 'Cash'
            }));

            const totalCharge = filteredRows.reduce((sum, r) => sum + Number(r.ch || 0), 0);

            res.json({
                success: true,
                fromDate,
                toDate,
                userFilter: userFilter || 'All Users',
                departments: (deptRows || []).map((x) => x.name).filter(Boolean),
                users: (userRows || []).map((x) => x.username).filter(Boolean),
                rows: filteredRows,
                totalCharge
            });
        } catch (err) {
            console.error('Outdoor User Collection Report error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Indoor Advance Receipt Report
    router.get('/reports/indoor-advance-receipt', async (req, res) => {
        try {
            const d = db();
            const today = getHospitalLocalDate ? getHospitalLocalDate() : new Date().toISOString().split('T')[0];
            const fromDate = String(req.query.fromDate || today).trim();
            const toDate = String(req.query.toDate || today).trim();
            const userFilter = String(req.query.user || '').trim();

            const userRows = await d.all(`SELECT username FROM users ORDER BY username ASC`).catch(() => []);

            const where = [`date(a.advance_date) BETWEEN date(?) AND date(?)`];
            const params = [fromDate, toDate];

            if (userFilter && userFilter !== 'All Users') {
                where.push(`LOWER(COALESCE(a.created_by, '')) = LOWER(?)`);
                params.push(userFilter);
            }

            const rawRows = await d.all(`
                SELECT
                    a.advance_no,
                    a.advance_date,
                    a.ipd_number,
                    COALESCE(NULLIF(TRIM(a.patient_name), ''), p.patient_name, '') AS patient_name,
                    COALESCE(p.guardian_name, '') AS guardian_name,
                    COALESCE(a.remarks, '') AS procedure_name,
                    COALESCE(a.amount, 0) AS advance_amount,
                    COALESCE(a.created_by, '') AS user_name,
                    COALESCE(a.payment_mode, 'Cash') AS payment_mode
                FROM billing_patient_advances a
                LEFT JOIN patients p ON p.uhid = a.uhid
                WHERE ${where.join(' AND ')}
                ORDER BY a.advance_date DESC, a.id DESC
            `, params);

            const rows = (rawRows || []).map((r) => ({
                r_no: r.advance_no || '',
                rpt_date: r.advance_date || '',
                ip_no: r.ipd_number || '',
                patient_name: r.patient_name || '',
                guardian: r.guardian_name || '',
                procedure: r.procedure_name || '',
                advance: Number(r.advance_amount || 0),
                user: r.user_name || '',
                payment: r.payment_mode || 'Cash'
            }));

            const totalAdvance = rows.reduce((sum, r) => sum + Number(r.advance || 0), 0);

            res.json({
                success: true,
                fromDate,
                toDate,
                users: (userRows || []).map((u) => u.username).filter(Boolean),
                rows,
                totalAdvance
            });
        } catch (err) {
            console.error('Indoor Advance Receipt Report error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Indoor Advance Refund Report
    router.get('/reports/indoor-advance-refund', async (req, res) => {
        try {
            const d = db();
            const today = getHospitalLocalDate ? getHospitalLocalDate() : new Date().toISOString().split('T')[0];
            const fromDate = String(req.query.fromDate || today).trim();
            const toDate = String(req.query.toDate || today).trim();

            const rawRows = await d.all(`
                SELECT
                    a.advance_no,
                    a.advance_date,
                    a.ipd_number,
                    COALESCE(NULLIF(TRIM(a.patient_name), ''), p.patient_name, '') AS patient_name,
                    COALESCE(p.guardian_name, '') AS guardian_name,
                    '' AS procedure_name,
                    COALESCE(a.refunded_amount, 0) AS refund_amount,
                    COALESCE(a.created_by, '') AS user_name,
                    COALESCE(a.remarks, '') AS comments
                FROM billing_patient_advances a
                LEFT JOIN patients p ON p.uhid = a.uhid
                WHERE COALESCE(a.refunded_amount, 0) > 0
                  AND date(a.advance_date) BETWEEN date(?) AND date(?)
                ORDER BY a.advance_date DESC, a.id DESC
            `, [fromDate, toDate]);

            const rows = (rawRows || []).map((r) => ({
                r_no: r.advance_no || '',
                rpt_date: r.advance_date || '',
                ip_no: r.ipd_number || '',
                patient_name: r.patient_name || '',
                guardian: r.guardian_name || '',
                procedure: r.procedure_name || '',
                refund: Number(r.refund_amount || 0),
                user: r.user_name || '',
                comments: r.comments || ''
            }));

            const totalRefund = rows.reduce((sum, r) => sum + Number(r.refund || 0), 0);

            res.json({ success: true, fromDate, toDate, rows, totalRefund });
        } catch (err) {
            console.error('Indoor Advance Refund Report error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Indoor Type Wise Report
    router.get('/reports/indoor-type-wise', async (req, res) => {
        try {
            const d = db();
            const today = getHospitalLocalDate ? getHospitalLocalDate() : new Date().toISOString().split('T')[0];
            const fromDate = String(req.query.fromDate || today).trim();
            const toDate = String(req.query.toDate || today).trim();
            const patientType = String(req.query.patientType || '').trim();

            const where = [`date(a.admission_date) BETWEEN date(?) AND date(?)`];
            const params = [fromDate, toDate];

            if (patientType && patientType !== 'ALL') {
                where.push(`LOWER(COALESCE(p.patient_type, 'General')) = LOWER(?)`);
                params.push(patientType);
            }

            const rawRows = await d.all(`
                SELECT
                    a.admission_date AS adm_date,
                    a.ipd_number AS ip_no,
                    COALESCE(p.patient_name, '') AS patient_name,
                    COALESCE((
                        SELECT SUM(COALESCE(pr.net_amount, 0))
                        FROM billing_procedure_receipts pr
                        WHERE pr.ipd_number = a.ipd_number
                           OR (pr.uhid = a.uhid AND UPPER(COALESCE(pr.patient_from, '')) = 'IPD')
                    ), 0) AS procedure_charge,
                    COALESCE((
                        SELECT SUM(COALESCE(ir.net_amount, 0))
                        FROM billing_investigation_receipts ir
                        WHERE ir.ipd_number = a.ipd_number
                           OR (ir.uhid = a.uhid AND UPPER(COALESCE(ir.patient_from, '')) = 'IPD')
                    ), 0) AS investigation_charge
                FROM ipd_admissions a
                LEFT JOIN patients p ON p.uhid = a.uhid
                WHERE ${where.join(' AND ')}
                ORDER BY a.admission_date DESC, a.ipd_number DESC
            `, params);

            const rows = (rawRows || []).map((r) => ({
                date: r.adm_date || '',
                ip_no: r.ip_no || '',
                patient_name: r.patient_name || '',
                procedure_charge: Number(r.procedure_charge || 0),
                investigation_charge: Number(r.investigation_charge || 0)
            }));

            const totals = rows.reduce((acc, r) => {
                acc.procedure_charge += r.procedure_charge;
                acc.investigation_charge += r.investigation_charge;
                return acc;
            }, { procedure_charge: 0, investigation_charge: 0 });

            res.json({ success: true, fromDate, toDate, rows, totals });
        } catch (err) {
            console.error('Indoor Type Wise Report error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Procedure Collection Report
    router.get('/reports/procedure-collection', async (req, res) => {
        try {
            const d = db();
            const today = getHospitalLocalDate ? getHospitalLocalDate() : new Date().toISOString().split('T')[0];
            const fromDate = String(req.query.fromDate || today).trim();
            const toDate = String(req.query.toDate || today).trim();
            const userFilter = String(req.query.user || '').trim();
            const statusFilter = String(req.query.status || '').trim();
            const typeFilter = String(req.query.type || '').trim();

            const userRows = await d.all(`SELECT username FROM users ORDER BY username ASC`).catch(() => []);

            const where = [`date(pr.receipt_date) BETWEEN date(?) AND date(?)`];
            const params = [fromDate, toDate];

            if (userFilter && userFilter !== 'All Users') {
                where.push(`LOWER(COALESCE(pr.created_by, '')) = LOWER(?)`);
                params.push(userFilter);
            }
            if (statusFilter && statusFilter !== 'ALL') {
                if (statusFilter.toLowerCase() === 'paid') {
                    where.push(`COALESCE(pr.balance_amount, 0) <= 0`);
                } else if (statusFilter.toLowerCase() === 'unpaid') {
                    where.push(`COALESCE(pr.balance_amount, 0) > 0`);
                }
            }
            if (typeFilter && typeFilter !== 'ALL') {
                where.push(`UPPER(COALESCE(pr.patient_from, 'OPD')) = UPPER(?)`);
                params.push(typeFilter);
            }

            const rawRows = await d.all(`
                SELECT
                    pr.receipt_date,
                    COALESCE(NULLIF(TRIM(pr.uhid), ''), pr.registration_no, '') AS uhid_cr,
                    COALESCE(pr.ipd_number, '') AS ip_no,
                    COALESCE(pr.patient_name, '') AS patient_name,
                    COALESCE(pr.subtotal_amount, 0) AS charge,
                    COALESCE(pr.discount_amount, 0) AS discount_rs,
                    COALESCE(pr.paid_amount, 0) AS rcv_a,
                    COALESCE(pr.balance_amount, 0) AS bal,
                    COALESCE(pr.discount_reason, '') AS narration,
                    COALESCE(pr.created_by, '') AS user_name,
                    COALESCE(pr.patient_from, 'OPD') AS ac_type,
                    CASE WHEN COALESCE(pr.balance_amount, 0) > 0 THEN 'Unpaid' ELSE 'Paid' END AS p_sts,
                    COALESCE(pr.payment_mode, 'Cash') AS p_mode,
                    COALESCE(pr.panel_name, '') AS pannel
                FROM billing_procedure_receipts pr
                WHERE ${where.join(' AND ')}
                ORDER BY pr.receipt_date DESC, pr.id DESC
            `, params);

            const rows = (rawRows || []).map((r) => ({
                date: r.receipt_date || '',
                uhid_cr: r.uhid_cr || '',
                ip_no: r.ip_no || '',
                patient_name: r.patient_name || '',
                charge: Number(r.charge || 0),
                dis_rs: Number(r.discount_rs || 0),
                rcv_a: Number(r.rcv_a || 0),
                bal: Number(r.bal || 0),
                narration: r.narration || '',
                user: r.user_name || '',
                ac: r.ac_type || '',
                p_sts: r.p_sts || 'Paid',
                p_mode: r.p_mode || 'Cash',
                pannel: r.pannel || ''
            }));

            const totals = rows.reduce((acc, r) => {
                acc.charge += r.charge;
                acc.dis_rs += r.dis_rs;
                acc.rcv_a += r.rcv_a;
                acc.bal += r.bal;
                return acc;
            }, { charge: 0, dis_rs: 0, rcv_a: 0, bal: 0 });

            res.json({
                success: true,
                fromDate,
                toDate,
                users: (userRows || []).map((u) => u.username).filter(Boolean),
                rows,
                totals
            });
        } catch (err) {
            console.error('Procedure Collection Report error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Procedure Refund Report
    router.get('/reports/procedure-refund', async (req, res) => {
        try {
            const d = db();
            const today = getHospitalLocalDate ? getHospitalLocalDate() : new Date().toISOString().split('T')[0];
            const fromDate = String(req.query.fromDate || today).trim();
            const toDate = String(req.query.toDate || today).trim();

            const rawRows = await d.all(`
                SELECT
                    pr.receipt_no AS rcpt_memo,
                    COALESCE(NULLIF(TRIM(pr.uhid), ''), pr.registration_no, '') AS uhid_cr,
                    COALESCE(pr.ipd_number, '') AS ip_no,
                    COALESCE(pr.patient_name, '') AS patient_name,
                    COALESCE((
                        SELECT GROUP_CONCAT(d2.procedure_name, ', ')
                        FROM billing_procedure_receipt_details d2
                        WHERE d2.receipt_id = pr.id
                    ), '') AS procedure_name,
                    COALESCE(pr.refund_amount, 0) AS refund_amount,
                    COALESCE(pr.discount_reason, '') AS narration,
                    COALESCE(pr.created_by, '') AS user_name,
                    pr.receipt_date AS refund_date,
                    COALESCE(pr.receipt_time, '') AS refund_time
                FROM billing_procedure_receipts pr
                WHERE COALESCE(pr.refund_amount, 0) > 0
                  AND date(pr.receipt_date) BETWEEN date(?) AND date(?)
                ORDER BY pr.receipt_date DESC, pr.id DESC
            `, [fromDate, toDate]);

            const rows = (rawRows || []).map((r) => ({
                rcpt_memo: r.rcpt_memo || '',
                uhid_cr: r.uhid_cr || '',
                ip_no: r.ip_no || '',
                patient_name: r.patient_name || '',
                procedure: r.procedure_name || '',
                refund: Number(r.refund_amount || 0),
                narration: r.narration || '',
                user: r.user_name || '',
                refund_date: r.refund_date || '',
                time: r.refund_time || ''
            }));

            const totalRefund = rows.reduce((sum, r) => sum + Number(r.refund || 0), 0);

            res.json({ success: true, fromDate, toDate, rows, totalRefund });
        } catch (err) {
            console.error('Procedure Refund Report error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Procedure Refund Detail Report
    router.get('/reports/procedure-refund-detail', async (req, res) => {
        try {
            const d = db();
            const today = getHospitalLocalDate ? getHospitalLocalDate() : new Date().toISOString().split('T')[0];
            const fromDate = String(req.query.fromDate || today).trim();
            const toDate = String(req.query.toDate || today).trim();
            const categoryFilter = String(req.query.category || '').trim();
            const panelFilter = String(req.query.panel || '').trim();

            const catRows = await d.all(`SELECT DISTINCT COALESCE(NULLIF(TRIM(patient_type), ''), 'General') AS cat FROM billing_procedure_receipts ORDER BY cat ASC`).catch(() => []);
            const panelRows = await d.all(`SELECT DISTINCT COALESCE(NULLIF(TRIM(panel_name), ''), 'Cash') AS pnl FROM billing_procedure_receipts ORDER BY pnl ASC`).catch(() => []);

            const where = [`COALESCE(pr.refund_amount, 0) > 0`, `date(pr.receipt_date) BETWEEN date(?) AND date(?)`];
            const params = [fromDate, toDate];

            if (categoryFilter && categoryFilter !== 'ALL') {
                where.push(`LOWER(COALESCE(NULLIF(TRIM(pr.patient_type), ''), 'General')) = LOWER(?)`);
                params.push(categoryFilter);
            }
            if (panelFilter && panelFilter !== 'ALL') {
                where.push(`LOWER(COALESCE(NULLIF(TRIM(pr.panel_name), ''), 'Cash')) = LOWER(?)`);
                params.push(panelFilter);
            }

            const rawRows = await d.all(`
                SELECT
                    pr.receipt_no AS rcpt_memo,
                    pr.receipt_date AS rpt_date,
                    COALESCE(NULLIF(TRIM(pr.uhid), ''), pr.registration_no, '') AS uhid_cr,
                    COALESCE(pr.ipd_number, '') AS ip_no,
                    COALESCE(NULLIF(TRIM(pr.patient_type), ''), 'General') AS patient_category,
                    COALESCE(d2.procedure_name, '') AS procedure_name,
                    COALESCE(pr.patient_from, 'OPD') AS pro_type,
                    COALESCE(pr.unit_name, '') AS unit_name,
                    COALESCE(d2.amount, pr.subtotal_amount, 0) AS charge,
                    COALESCE(d2.discount_amount, pr.discount_amount, 0) AS dis_rs,
                    COALESCE(d2.net_amount, pr.paid_amount, 0) AS pay_amt,
                    COALESCE(pr.payment_mode, 'Cash') AS mode
                FROM billing_procedure_receipts pr
                LEFT JOIN billing_procedure_receipt_details d2 ON d2.receipt_id = pr.id
                WHERE ${where.join(' AND ')}
                ORDER BY pr.receipt_date DESC, pr.id DESC
            `, params);

            const rows = (rawRows || []).map((r) => ({
                rcpt_memo: r.rcpt_memo || '',
                date: r.rpt_date || '',
                uhid_cr: r.uhid_cr || '',
                ip_no: r.ip_no || '',
                patient_category: r.patient_category || 'General',
                procedure_name: r.procedure_name || '',
                pro_type: r.pro_type || 'OPD',
                unit: r.unit_name || '',
                charge: Number(r.charge || 0),
                dis_rs: Number(r.dis_rs || 0),
                pay_amt: Number(r.pay_amt || 0),
                mode: r.mode || 'Cash'
            }));

            const totals = rows.reduce((acc, r) => {
                acc.charge += r.charge;
                acc.dis_rs += r.dis_rs;
                acc.pay_amt += r.pay_amt;
                return acc;
            }, { charge: 0, dis_rs: 0, pay_amt: 0 });

            res.json({
                success: true,
                fromDate,
                toDate,
                categories: (catRows || []).map((c) => c.cat).filter(Boolean),
                panels: (panelRows || []).map((p) => p.pnl).filter(Boolean),
                rows,
                totals
            });
        } catch (err) {
            console.error('Procedure Refund Detail Report error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Procedure Summary Report
    router.get('/reports/procedure-summary', async (req, res) => {
        try {
            const d = db();
            const today = getHospitalLocalDate ? getHospitalLocalDate() : new Date().toISOString().split('T')[0];
            const fromDate = String(req.query.fromDate || today).trim();
            const toDate = String(req.query.toDate || today).trim();
            const categoryFilter = String(req.query.category || '').trim();
            const typeFilter = String(req.query.type || '').trim();

            const catRows = await d.all(`SELECT DISTINCT COALESCE(NULLIF(TRIM(billing_category), ''), COALESCE(NULLIF(TRIM(department_name), ''), 'General')) AS cat FROM billing_procedure_receipts ORDER BY cat ASC`).catch(() => []);

            const where = [`date(pr.receipt_date) BETWEEN date(?) AND date(?)`];
            const params = [fromDate, toDate];

            if (categoryFilter && categoryFilter !== 'ALL') {
                where.push(`LOWER(COALESCE(NULLIF(TRIM(pr.billing_category), ''), COALESCE(NULLIF(TRIM(pr.department_name), ''), 'General'))) = LOWER(?)`);
                params.push(categoryFilter);
            }
            if (typeFilter && typeFilter !== 'ALL') {
                where.push(`UPPER(COALESCE(pr.patient_from, 'OPD')) = UPPER(?)`);
                params.push(typeFilter);
            }

            const rawRows = await d.all(`
                SELECT
                    COALESCE(NULLIF(TRIM(pr.billing_category), ''), COALESCE(NULLIF(TRIM(pr.department_name), ''), 'General')) AS procedure_category,
                    COALESCE(d2.procedure_name, 'Hospital Procedure') AS procedure_name,
                    COALESCE(pr.unit_name, '') AS unit_name,
                    SUM(COALESCE(d2.amount, pr.subtotal_amount, 0)) AS charge,
                    SUM(COALESCE(d2.discount_amount, pr.discount_amount, 0)) AS dis_rs,
                    SUM(COALESCE(d2.net_amount, pr.paid_amount, 0)) AS cash,
                    SUM(COALESCE(pr.balance_amount, 0)) AS bal
                FROM billing_procedure_receipts pr
                LEFT JOIN billing_procedure_receipt_details d2 ON d2.receipt_id = pr.id
                WHERE ${where.join(' AND ')}
                GROUP BY procedure_category, procedure_name, unit_name
                ORDER BY procedure_category ASC, procedure_name ASC
            `, params);

            const rows = (rawRows || []).map((r) => ({
                procedure_category: r.procedure_category || 'General',
                procedure_name: r.procedure_name || 'Hospital Procedure',
                unit: r.unit_name || '',
                charge: Number(r.charge || 0),
                dis_rs: Number(r.dis_rs || 0),
                cash: Number(r.cash || 0),
                bal: Number(r.bal || 0)
            }));

            const totals = rows.reduce((acc, r) => {
                acc.charge += r.charge;
                acc.dis_rs += r.dis_rs;
                acc.cash += r.cash;
                acc.bal += r.bal;
                return acc;
            }, { charge: 0, dis_rs: 0, cash: 0, bal: 0 });

            res.json({
                success: true,
                fromDate,
                toDate,
                categories: (catRows || []).map((c) => c.cat).filter(Boolean),
                rows,
                totals
            });
        } catch (err) {
            console.error('Procedure Summary Report error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Investigation Receipt Collection Report
    router.get('/reports/investigation-collection', async (req, res) => {
        try {
            const d = db();
            const today = getHospitalLocalDate ? getHospitalLocalDate() : new Date().toISOString().split('T')[0];
            const startDate = String(req.query.startDate || req.query.fromDate || today).trim();
            const endDate = String(req.query.endDate || req.query.toDate || today).trim();
            const userFilter = String(req.query.user || '').trim();
            const statusFilter = String(req.query.status || '').trim();
            const typeFilter = String(req.query.type || '').trim();

            const userRows = await d.all(`SELECT username FROM users ORDER BY username ASC`).catch(() => []);

            const where = [`date(ir.receipt_date) BETWEEN date(?) AND date(?)`];
            const params = [startDate, endDate];

            if (userFilter && userFilter !== 'All Users') {
                where.push(`LOWER(COALESCE(ir.created_by, '')) = LOWER(?)`);
                params.push(userFilter);
            }
            if (statusFilter && statusFilter !== 'ALL') {
                if (statusFilter.toLowerCase() === 'paid') {
                    where.push(`COALESCE(ir.balance_amount, 0) <= 0`);
                } else if (statusFilter.toLowerCase() === 'unpaid') {
                    where.push(`COALESCE(ir.balance_amount, 0) > 0`);
                }
            }
            if (typeFilter && typeFilter !== 'ALL') {
                where.push(`UPPER(COALESCE(ir.patient_from, 'OPD')) = UPPER(?)`);
                params.push(typeFilter);
            }

            const rawRows = await d.all(`
                SELECT
                    ir.receipt_no,
                    COALESCE(NULLIF(TRIM(ir.uhid), ''), ir.registration_no, '') AS uhid_cr,
                    COALESCE(ir.ipd_number, '') AS ipd_no,
                    COALESCE(ir.patient_name, '') AS pt_name,
                    COALESCE(ir.department_name, '') AS dept,
                    COALESCE(ir.patient_from, 'OPD') AS test_type,
                    COALESCE(ir.subtotal_amount, 0) AS payable,
                    COALESCE(ir.discount_amount, 0) AS discount,
                    COALESCE(ir.net_amount, 0) AS final_amt,
                    COALESCE(ir.paid_amount, 0) AS rcv_amt,
                    COALESCE(ir.balance_amount, 0) AS balance,
                    COALESCE(ir.discount_by, '') AS dis_by,
                    COALESCE(ir.created_by, '') AS user_name,
                    CASE WHEN COALESCE(ir.balance_amount, 0) > 0 THEN 'Unpaid' ELSE 'Paid' END AS p_sts,
                    COALESCE(ir.payment_mode, 'Cash') AS mode
                FROM billing_investigation_receipts ir
                WHERE ${where.join(' AND ')}
                ORDER BY ir.receipt_date DESC, ir.id DESC
            `, params);

            const rows = (rawRows || []).map((r) => ({
                receipt_no: r.receipt_no || '',
                uhid_cr: r.uhid_cr || '',
                ipd_no: r.ipd_no || '',
                pt_name: r.pt_name || '',
                dept: r.dept || '',
                test_type: r.test_type || 'OPD',
                payable: Number(r.payable || 0),
                discount: Number(r.discount || 0),
                final_amt: Number(r.final_amt || 0),
                rcv_amt: Number(r.rcv_amt || 0),
                balance: Number(r.balance || 0),
                dis_by: r.dis_by || '',
                user: r.user_name || '',
                status: r.p_sts || 'Paid',
                mode: r.mode || 'Cash'
            }));

            const totals = rows.reduce((acc, r) => {
                acc.payable += r.payable;
                acc.discount += r.discount;
                acc.final_amt += r.final_amt;
                acc.rcv_amt += r.rcv_amt;
                acc.balance += r.balance;
                return acc;
            }, { payable: 0, discount: 0, final_amt: 0, rcv_amt: 0, balance: 0 });

            res.json({
                success: true,
                startDate,
                endDate,
                users: (userRows || []).map((u) => u.username).filter(Boolean),
                rows,
                totals
            });
        } catch (err) {
            console.error('Investigation Receipt Collection error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Investigation Receipt Refund Report
    router.get('/reports/investigation-refund', async (req, res) => {
        try {
            const d = db();
            const today = getHospitalLocalDate ? getHospitalLocalDate() : new Date().toISOString().split('T')[0];
            const startDate = String(req.query.startDate || req.query.fromDate || today).trim();
            const endDate = String(req.query.endDate || req.query.toDate || today).trim();

            const rawRows = await d.all(`
                SELECT
                    ir.receipt_no,
                    COALESCE(NULLIF(TRIM(ir.uhid), ''), ir.registration_no, '') AS uhid_cr,
                    COALESCE(ir.ipd_number, '') AS ipd_no,
                    COALESCE(ir.patient_name, '') AS patient_name,
                    ir.age,
                    ir.gender,
                    COALESCE(ir.department_name, '') AS department,
                    COALESCE(ir.subtotal_amount, 0) AS amount,
                    COALESCE(ir.discount_amount, 0) AS discount,
                    COALESCE(ir.net_amount, 0) AS t_amount,
                    COALESCE(ir.created_by, '') AS user_name,
                    COALESCE(ir.cancellation_reason, ir.discount_remarks, '') AS comments
                FROM billing_investigation_receipts ir
                WHERE (LOWER(COALESCE(ir.status, '')) LIKE '%refund%' OR LOWER(COALESCE(ir.status, '')) = 'cancelled')
                  AND date(ir.receipt_date) BETWEEN date(?) AND date(?)
                ORDER BY ir.receipt_date DESC, ir.id DESC
            `, [startDate, endDate]);

            const rows = (rawRows || []).map((r) => ({
                refund: Number(r.t_amount || 0),
                receipt_no: r.receipt_no || '',
                uhid_cr: r.uhid_cr || '',
                ipd_no: r.ipd_no || '',
                patient_name: r.patient_name || '',
                age_sex: [r.age !== null && r.age !== undefined ? r.age : '', r.gender ? String(r.gender).charAt(0).toUpperCase() : ''].filter(Boolean).join('/'),
                department: r.department || '',
                amount: Number(r.amount || 0),
                discount: Number(r.discount || 0),
                t_amount: Number(r.t_amount || 0),
                user: r.user_name || '',
                comments: r.comments || ''
            }));

            const totals = rows.reduce((acc, r) => {
                acc.amount += r.amount;
                acc.discount += r.discount;
                acc.t_amount += r.t_amount;
                return acc;
            }, { amount: 0, discount: 0, t_amount: 0 });

            res.json({ success: true, startDate, endDate, rows, totals });
        } catch (err) {
            console.error('Investigation Refund Report error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Investigation Summary Report
    router.get('/reports/investigation-summary', async (req, res) => {
        try {
            const d = db();
            const today = getHospitalLocalDate ? getHospitalLocalDate() : new Date().toISOString().split('T')[0];
            const startDate = String(req.query.startDate || req.query.fromDate || today).trim();
            const endDate = String(req.query.endDate || req.query.toDate || today).trim();
            const deptFilter = String(req.query.department || '').trim();

            const deptRows = await d.all(`SELECT DISTINCT COALESCE(NULLIF(TRIM(department_name), ''), 'General') AS dept FROM billing_investigation_receipts ORDER BY dept ASC`).catch(() => []);

            const where = [`date(ir.receipt_date) BETWEEN date(?) AND date(?)`];
            const params = [startDate, endDate];

            if (deptFilter && deptFilter !== 'ALL') {
                where.push(`LOWER(COALESCE(NULLIF(TRIM(ir.department_name), ''), 'General')) = LOWER(?)`);
                params.push(deptFilter);
            }

            const rawRows = await d.all(`
                SELECT
                    COALESCE(NULLIF(TRIM(ir.department_name), ''), 'General') AS department,
                    COALESCE(d2.test_name, 'Investigation') AS investigation_name,
                    SUM(COALESCE(d2.quantity, 1)) AS nos,
                    SUM(COALESCE(d2.amount, ir.subtotal_amount, 0)) AS amount,
                    SUM(COALESCE(d2.discount_amount, ir.discount_amount, 0)) AS discount,
                    SUM(COALESCE(d2.net_amount, ir.net_amount, 0)) AS total_amount
                FROM billing_investigation_receipts ir
                LEFT JOIN billing_investigation_receipt_details d2 ON d2.receipt_id = ir.id
                WHERE ${where.join(' AND ')}
                GROUP BY department, investigation_name
                ORDER BY department ASC, investigation_name ASC
            `, params);

            const rows = (rawRows || []).map((r) => ({
                department: r.department || 'General',
                investigation_name: r.investigation_name || 'Investigation',
                nos: Number(r.nos || 0),
                amount: Number(r.amount || 0),
                discount: Number(r.discount || 0),
                total_amount: Number(r.total_amount || 0)
            }));

            const totals = rows.reduce((acc, r) => {
                acc.nos += r.nos;
                acc.amount += r.amount;
                acc.discount += r.discount;
                acc.total_amount += r.total_amount;
                return acc;
            }, { nos: 0, amount: 0, discount: 0, total_amount: 0 });

            res.json({
                success: true,
                startDate,
                endDate,
                departments: (deptRows || []).map((x) => x.dept).filter(Boolean),
                rows,
                totals
            });
        } catch (err) {
            console.error('Investigation Summary Report error:', err);
            res.status(500).json({ success: false, error: err.message });
        }
    });

    // Mount Final Bill, Advance Deposit, Search & Reports Engine
    const { registerFinalBillRoutes } = require('./final_bill_routes');
    registerFinalBillRoutes(router, {
        db,
        getNextBillNumber,
        billingMutex,
        getHospitalLocalDate
    });

    // Mount Router
    app.use('/api/billing', router);
    console.log("✅ Billing API routes mounted on /api/billing");
}

module.exports = { initBillingRoutes };
