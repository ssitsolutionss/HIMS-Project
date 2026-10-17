const express = require('express');
const { createAuthMiddleware, requireRole } = require('./auth_middleware');

function initBillingRoutes(app, getDb) {
    const router = express.Router();
    const db = () => getDb();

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

    // 2. GET /api/billing/investigation-orders - Search patient & get pending + billed investigations
    router.get('/investigation-orders', async (req, res) => {
        try {
            const d = db();
            const queryParam = (req.query.query || req.query.uhid || '').trim();
            if (!queryParam) {
                return res.json({ success: false, message: 'Please enter a UHID, OPD number, or Patient Name to search.' });
            }

            // A. Locate patient record
            let patient = await d.get(`
                SELECT uhid, patient_name, age, gender as sex, phone as contact, guardian_name, address
                FROM patients
                WHERE uhid = ? OR uhid = UPPER(?) OR phone = ?
                LIMIT 1
            `, [queryParam, queryParam, queryParam]);

            // If not found by exact UHID/phone, search opd_visits
            let latestOpd = null;
            if (!patient) {
                latestOpd = await d.get(`
                    SELECT v.opd_number, v.uhid, v.created_at, d.name as dept_name, doc.name as doctor_name,
                           p.patient_name, p.age, p.gender as sex, p.phone as contact, p.address
                    FROM opd_visits v
                    LEFT JOIN patients p ON v.uhid = p.uhid
                    LEFT JOIN departments d ON v.department_id = d.id
                    LEFT JOIN doctors doc ON v.doctor_id = doc.id
                    WHERE v.opd_number = ? OR v.uhid = ?
                    ORDER BY v.created_at DESC LIMIT 1
                `, [queryParam, queryParam]);

                if (latestOpd) {
                    patient = {
                        uhid: latestOpd.uhid,
                        patient_name: latestOpd.patient_name,
                        age: latestOpd.age,
                        sex: latestOpd.sex,
                        contact: latestOpd.contact,
                        address: latestOpd.address
                    };
                }
            }

            // If still not found, search in doctor_test_orders directly
            let testOrderRecord = null;
            if (!patient) {
                testOrderRecord = await d.get(`
                    SELECT uhid, opd_number, patient_name, age, gender, department_name, doctor_name
                    FROM doctor_test_orders
                    WHERE uhid = ? OR opd_number = ? OR order_number = ? OR patient_name LIKE ?
                    ORDER BY id DESC LIMIT 1
                `, [queryParam, queryParam, queryParam, `%${queryParam}%`]);

                if (testOrderRecord) {
                    patient = {
                        uhid: testOrderRecord.uhid,
                        patient_name: testOrderRecord.patient_name,
                        age: testOrderRecord.age,
                        sex: testOrderRecord.gender,
                        contact: '',
                        address: ''
                    };
                }
            }

            // If still not found, try fuzzy match on patient name
            if (!patient) {
                patient = await d.get(`
                    SELECT uhid, patient_name, age, gender as sex, phone as contact, guardian_name, address
                    FROM patients
                    WHERE patient_name LIKE ?
                    ORDER BY created_at DESC LIMIT 1
                `, [`%${queryParam}%`]);
            }

            if (!patient) {
                return res.json({
                    success: false,
                    message: `No patient found matching "${queryParam}". Please verify UHID or OPD number.`
                });
            }

            // Fetch latest OPD encounter details for this patient if not already fetched
            if (!latestOpd) {
                latestOpd = await d.get(`
                    SELECT v.opd_number, v.created_at, d.name as dept_name, doc.name as doctor_name
                    FROM opd_visits v
                    LEFT JOIN departments d ON v.department_id = d.id
                    LEFT JOIN doctors doc ON v.doctor_id = doc.id
                    WHERE v.uhid = ?
                    ORDER BY v.created_at DESC LIMIT 1
                `, [patient.uhid]);
            }

            const patientInfo = {
                uhid: patient.uhid,
                patient_name: patient.patient_name,
                age: patient.age,
                gender: patient.sex || patient.gender || '--',
                contact: patient.contact || patient.phone || '--',
                address: patient.address || '--',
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
                LEFT JOIN investigation_master im ON oi.test_id = im.id
                WHERE o.uhid = ? AND o.status != 'Cancelled'
                ORDER BY oi.id DESC
            `, [patient.uhid]);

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
                    im.standard_rate as master_rate
                FROM doctor_test_order_items oi
                JOIN doctor_test_orders o ON oi.order_id = o.id
                LEFT JOIN investigation_master im ON oi.test_id = im.id
                WHERE oi.id IN (${placeholders})
            `, selected_item_ids);

            if (itemsToBill.length !== selected_item_ids.length) {
                throw new Error('One or more selected investigation order items could not be found.');
            }

            // Step 2: STRICT DUPLICATE BILLING CHECK (Backend & Database enforcement)
            for (const item of itemsToBill) {
                if (item.billing_status === 'Billed') {
                    throw new Error(`Duplicate Billing Error: Test "${item.test_name}" (Order: ${item.order_number}) is ALREADY BILLED under Bill No: ${item.bill_number || 'N/A'}. Cannot bill again.`);
                }
                if (item.order_uhid !== uhid) {
                    throw new Error(`Security Violation: Test "${item.test_name}" does not belong to patient UHID ${uhid}.`);
                }
            }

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
                    payment_mode, payment_status, remarks, cashier_username, status
                ) VALUES (?, ?, ?, ?, ?, 'OPD', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Completed')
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
                cashier_username || 'CASHIER'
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
                        amount, paid_amount, status
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                `, [
                    resolvedOpdNo,
                    uhid,
                    item.test_name,
                    todayStr,
                    item.category || 'Investigation',
                    itemRate,
                    itemRate,
                    paymentStatus === 'Paid' ? 'Paid' : 'Unpaid'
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
            const { uhid, from_date, to_date, search } = req.query;
            let query = `SELECT * FROM investigation_bills WHERE 1=1`;
            const params = [];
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

    // Mount Router
    app.use('/api/billing', router);
    console.log("✅ Billing API routes mounted on /api/billing");
}

module.exports = { initBillingRoutes };
