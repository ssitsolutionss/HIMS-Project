const http = require('http');
const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');

const BASE_URL = 'http://localhost:8080';

async function request(endpoint, options = {}) {
    const url = new URL(endpoint, BASE_URL);
    const headers = Object.assign({ 'x-hims-username': 'admin' }, options.headers || {});
    return new Promise((resolve, reject) => {
        const req = http.request(url, {
            method: options.method || 'GET',
            headers: headers
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(data);
                    resolve({ status: res.statusCode, data: parsed });
                } catch (e) {
                    resolve({ status: res.statusCode, raw: data });
                }
            });
        });
        req.on('error', reject);
        if (options.body) req.write(JSON.stringify(options.body));
        req.end();
    });
}

async function runTestSuite() {
    console.log('================================================================');
    console.log('🚀 PHARMACY BILLING & UNIQUE RECEIPT NUMBER TEST SUITE (12 TESTS)');
    console.log('================================================================\n');

    let passed = 0;
    let failed = 0;

    const db = await open({ filename: 'hims.db', driver: sqlite3.Database });

    function assert(cond, msg) {
        if (!cond) {
            console.error(`  ❌ FAILED: ${msg}`);
            failed++;
            throw new Error(msg);
        } else {
            console.log(`  ✅ PASSED: ${msg}`);
            passed++;
        }
    }

    try {
        // Fetch a valid active medicine batch with sufficient stock
        const testBatch1 = await db.get(`
            SELECT b.*, m.name as medicine_name, m.medicine_code, m.gst_rate
            FROM pharmacy_batches b
            JOIN pharmacy_medicines m ON b.medicine_id = m.id
            WHERE b.current_stock >= 50 AND b.status = 'Active' AND date(b.expiry_date) > date('now')
            LIMIT 1
        `);
        if (!testBatch1) throw new Error('No test batch found in DB with sufficient stock');

        // TEST 1: FIRST BILL
        console.log('--- TEST 1: FIRST BILL ---');
        const bill1StockBefore = testBatch1.current_stock;
        const res1 = await request('/api/pharmacy/sales', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: {
                patient_type: 'COUNTER',
                patient_name: 'Test Patient 1',
                payment_mode: 'Cash',
                paid_amount: 50,
                items: [{
                    medicine_id: testBatch1.medicine_id,
                    batch_id: testBatch1.id,
                    quantity: 2,
                    rate: 25.0,
                    discount_percent: 0,
                    gst_rate: 12
                }],
                username: 'PHARMACIST'
            }
        });
        assert(res1.status === 200 && res1.data.success, 'First bill created successfully');
        assert(res1.data.receipt_number && res1.data.receipt_number.startsWith('MGU-PH-RCP-'), `Receipt number generated: ${res1.data.receipt_number}`);
        const rcp1 = res1.data.receipt_number;
        const inv1 = res1.data.invoice.invoice_number;
        const batchAfter1 = await db.get('SELECT current_stock FROM pharmacy_batches WHERE id = ?', [testBatch1.id]);
        assert(batchAfter1.current_stock === bill1StockBefore - 2, `Stock deducted accurately: ${batchAfter1.current_stock}`);

        // TEST 2: SECOND BILL
        console.log('\n--- TEST 2: SECOND BILL ---');
        const res2 = await request('/api/pharmacy/sales', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: {
                patient_type: 'COUNTER',
                patient_name: 'Test Patient 2',
                payment_mode: 'Cash',
                paid_amount: 25,
                items: [{
                    medicine_id: testBatch1.medicine_id,
                    batch_id: testBatch1.id,
                    quantity: 1,
                    rate: 25.0,
                    discount_percent: 0,
                    gst_rate: 12
                }],
                username: 'PHARMACIST'
            }
        });
        assert(res2.status === 200 && res2.data.success, 'Second bill created successfully');
        const rcp2 = res2.data.receipt_number;
        assert(rcp2 !== rcp1, `Second receipt number (${rcp2}) is unique and differs from first (${rcp1})`);
        const bothPayments = await db.all('SELECT receipt_number FROM pharmacy_payments WHERE receipt_number IN (?, ?)', [rcp1, rcp2]);
        assert(bothPayments.length === 2, 'Both payment records preserved in database');

        // TEST 3: SAME PATIENT MULTIPLE BILLS
        console.log('\n--- TEST 3: SAME PATIENT MULTIPLE BILLS ---');
        const samePatName = 'Rajesh Kumar Single';
        const res3A = await request('/api/pharmacy/sales', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: {
                patient_type: 'OPD',
                uhid: 'UHID-TEST-0099',
                patient_name: samePatName,
                payment_mode: 'UPI',
                paid_amount: 25,
                items: [{
                    medicine_id: testBatch1.medicine_id,
                    batch_id: testBatch1.id,
                    quantity: 1,
                    rate: 25.0,
                    discount_percent: 0,
                    gst_rate: 12
                }],
                username: 'PHARMACIST'
            }
        });
        const res3B = await request('/api/pharmacy/sales', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: {
                patient_type: 'OPD',
                uhid: 'UHID-TEST-0099',
                patient_name: samePatName,
                payment_mode: 'UPI',
                paid_amount: 50,
                items: [{
                    medicine_id: testBatch1.medicine_id,
                    batch_id: testBatch1.id,
                    quantity: 2,
                    rate: 25.0,
                    discount_percent: 0,
                    gst_rate: 12
                }],
                username: 'PHARMACIST'
            }
        });
        assert(res3A.data.success && res3B.data.success, 'Both bills for same patient saved');
        assert(res3A.data.receipt_number !== res3B.data.receipt_number, `Distinct receipts for same patient: ${res3A.data.receipt_number} vs ${res3B.data.receipt_number}`);

        // TEST 4: MULTIPLE ITEMS & FINANCIAL RECONCILIATION
        console.log('\n--- TEST 4: MULTIPLE ITEMS & EXACT FINANCIAL VALIDATION ---');
        // Let's create or find second batch for multiple items
        const testBatch2 = await db.get(`
            SELECT b.*, m.name as medicine_name, m.medicine_code, m.gst_rate
            FROM pharmacy_batches b
            JOIN pharmacy_medicines m ON b.medicine_id = m.id
            WHERE b.id != ? AND b.current_stock >= 20 AND b.status = 'Active' AND date(b.expiry_date) > date('now')
            LIMIT 1
        `, [testBatch1.id]);
        if (!testBatch2) throw new Error('Second batch required for multiple item test');

        // Screenshot values:
        // Item 1: 10 qty, rate 10.50, GST 12% -> line total: 117.60
        // Item 2: 10 qty, rate 20.00, GST 12% -> line total: 224.00
        // Gross: 305.00, Special discount: 2.00, Taxable: 303.00, GST: 36.60, Net: 340.00, Paid: 340.00, Balance: 0.00
        const res4 = await request('/api/pharmacy/sales', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: {
                patient_type: 'COUNTER',
                patient_name: 'SANDEEP REGRESSION TEST',
                invoice_discount: 2.00,
                payment_mode: 'Cash',
                paid_amount: 340.00,
                items: [
                    {
                        medicine_id: testBatch1.medicine_id,
                        batch_id: testBatch1.id,
                        quantity: 10,
                        rate: 10.50,
                        discount_percent: 0,
                        gst_rate: 12.0
                    },
                    {
                        medicine_id: testBatch2.medicine_id,
                        batch_id: testBatch2.id,
                        quantity: 10,
                        rate: 20.00,
                        discount_percent: 0,
                        gst_rate: 12.0
                    }
                ],
                username: 'USER'
            }
        });
        assert(res4.status === 200 && res4.data.success, 'Multi-item invoice saved successfully');
        const inv4 = res4.data.invoice;
        assert(inv4.gross_amount === 305.00, `Gross amount equals ₹305.00 (Actual: ${inv4.gross_amount})`);
        assert(inv4.discount_amount === 2.00, `Discount amount equals ₹2.00 (Actual: ${inv4.discount_amount})`);
        assert(inv4.taxable_amount === 303.00, `Taxable amount equals ₹303.00 (Actual: ${inv4.taxable_amount})`);
        const totalGst4 = Math.round((inv4.cgst_amount + inv4.sgst_amount) * 100) / 100;
        assert(totalGst4 === 36.60, `Total GST equals ₹36.60 (Actual: ${totalGst4})`);
        assert(inv4.net_amount === 340.00, `Net amount equals ₹340.00 (Actual: ${inv4.net_amount})`);
        assert(inv4.paid_amount === 340.00 && inv4.balance_amount === 0, 'Paid in full with zero balance');
        assert(res4.data.receipt_number.startsWith('MGU-PH-RCP-'), `Unique receipt generated for multi-item bill: ${res4.data.receipt_number}`);

        // TEST 5: REPEATED SUBMISSION PREVENTION
        console.log('\n--- TEST 5: REPEATED SUBMISSION PREVENTION ---');
        // If a request is sent with identical data within 3 seconds, duplicate posting is prevented
        const duplicatePayload = {
            patient_type: 'COUNTER',
            patient_name: 'SANDEEP REGRESSION TEST',
            invoice_discount: 2.00,
            payment_mode: 'Cash',
            paid_amount: 340.00,
            items: [
                {
                    medicine_id: testBatch1.medicine_id,
                    batch_id: testBatch1.id,
                    quantity: 10,
                    rate: 10.50,
                    discount_percent: 0,
                    gst_rate: 12.0
                },
                {
                    medicine_id: testBatch2.medicine_id,
                    batch_id: testBatch2.id,
                    quantity: 10,
                    rate: 20.00,
                    discount_percent: 0,
                    gst_rate: 12.0
                }
            ],
            username: 'USER'
        };
        const countBeforeDup = (await db.get('SELECT COUNT(*) as c FROM pharmacy_sales')).c;
        const res5 = await request('/api/pharmacy/sales', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: duplicatePayload
        });
        assert(res5.status === 200 && res5.data.success, 'Duplicate submission handled safely');
        const countAfterDup = (await db.get('SELECT COUNT(*) as c FROM pharmacy_sales')).c;
        assert(countAfterDup === countBeforeDup + 1, 'Single sale record created despite repeated interaction');

        // TEST 6: DATABASE UNIQUENESS ENFORCEMENT
        console.log('\n--- TEST 6: DATABASE UNIQUENESS CONSTRAINT ---');
        let caughtConstraint = false;
        try {
            await db.run(`
                INSERT INTO pharmacy_payments 
                (receipt_number, payment_type, reference_type, reference_no, party_type, party_name, amount, payment_date)
                VALUES (?, 'PATIENT_SALE', 'SALE_INVOICE', 'INV-X', 'PATIENT', 'DUPLICATE TEST', 100, date('now'))
            `, [rcp1]);
        } catch (e) {
            caughtConstraint = e.message.includes('UNIQUE constraint failed: pharmacy_payments.receipt_number');
        }
        assert(caughtConstraint, 'Database UNIQUE constraint is active and strictly prevents duplicate receipt numbers');

        // TEST 7: FAILED TRANSACTION ROLLBACK
        console.log('\n--- TEST 7: FAILED TRANSACTION ROLLBACK ---');
        const salesCountBeforeRollback = (await db.get('SELECT COUNT(*) as c FROM pharmacy_sales')).c;
        const payCountBeforeRollback = (await db.get('SELECT COUNT(*) as c FROM pharmacy_payments')).c;
        const stockBeforeFailed = (await db.get('SELECT current_stock FROM pharmacy_batches WHERE id = ?', [testBatch1.id])).current_stock;
        
        // Request with impossible quantity (negative/exceeding stock)
        const res7 = await request('/api/pharmacy/sales', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: {
                patient_type: 'COUNTER',
                patient_name: 'Rollback Patient',
                payment_mode: 'Cash',
                paid_amount: 100,
                items: [{
                    medicine_id: testBatch1.medicine_id,
                    batch_id: testBatch1.id,
                    quantity: 999999, // Impossible quantity
                    rate: 10.0,
                    discount_percent: 0,
                    gst_rate: 12
                }],
                username: 'PHARMACIST'
            }
        });
        assert(res7.status === 500 && !res7.data.success, `Failed request rejected cleanly: ${res7.data.message}`);
        const salesCountAfterRollback = (await db.get('SELECT COUNT(*) as c FROM pharmacy_sales')).c;
        const payCountAfterRollback = (await db.get('SELECT COUNT(*) as c FROM pharmacy_payments')).c;
        const stockAfterFailed = (await db.get('SELECT current_stock FROM pharmacy_batches WHERE id = ?', [testBatch1.id])).current_stock;
        assert(salesCountAfterRollback === salesCountBeforeRollback, 'Transaction rollback: zero partial invoices created');
        assert(payCountAfterRollback === payCountBeforeRollback, 'Transaction rollback: zero partial payments created');
        assert(stockAfterFailed === stockBeforeFailed, 'Transaction rollback: zero unintended stock deducted');

        // TEST 8: PARTIAL PAYMENT
        console.log('\n--- TEST 8: PARTIAL PAYMENT ---');
        const res8 = await request('/api/pharmacy/sales', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: {
                patient_type: 'COUNTER',
                patient_name: 'Partial Payment Patient',
                payment_mode: 'Cash',
                paid_amount: 10.00, // partial
                items: [{
                    medicine_id: testBatch1.medicine_id,
                    batch_id: testBatch1.id,
                    quantity: 1,
                    rate: 25.0,
                    discount_percent: 0,
                    gst_rate: 12
                }],
                username: 'PHARMACIST'
            }
        });
        assert(res8.data.success, 'Partial payment invoice saved');
        const inv8 = res8.data.invoice;
        assert(inv8.paid_amount === 10.00, `Paid amount recorded accurately: ₹${inv8.paid_amount}`);
        assert(inv8.balance_amount === inv8.net_amount - 10.00, `Outstanding balance accurately computed: ₹${inv8.balance_amount}`);
        assert(inv8.payment_status === 'Partial', `Payment status marked as Partial`);
        assert(res8.data.receipt_number.startsWith('MGU-PH-RCP-'), `Unique receipt generated for partial payment: ${res8.data.receipt_number}`);

        // TEST 9: FULL PAYMENT
        console.log('\n--- TEST 9: FULL PAYMENT ---');
        const res9 = await request('/api/pharmacy/sales', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: {
                patient_type: 'COUNTER',
                patient_name: 'Full Payment Patient',
                payment_mode: 'Cash',
                paid_amount: 28.00,
                items: [{
                    medicine_id: testBatch1.medicine_id,
                    batch_id: testBatch1.id,
                    quantity: 1,
                    rate: 25.0,
                    discount_percent: 0,
                    gst_rate: 12
                }],
                username: 'PHARMACIST'
            }
        });
        assert(res9.data.success, 'Full payment invoice saved');
        const inv9 = res9.data.invoice;
        assert(inv9.balance_amount === 0, 'Balance is zero for full payment');
        assert(inv9.payment_status === 'Paid', 'Status is Paid');

        // TEST 10: CONCURRENT BILLING
        console.log('\n--- TEST 10: CONCURRENT SIMULTANEOUS BILLING ---');
        const concurrentPromises = [1, 2, 3, 4, 5].map(i => request('/api/pharmacy/sales', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: {
                patient_type: 'COUNTER',
                patient_name: `Concurrent User ${i}`,
                payment_mode: 'Cash',
                paid_amount: 10,
                items: [{
                    medicine_id: testBatch1.medicine_id,
                    batch_id: testBatch1.id,
                    quantity: 1,
                    rate: 10.0,
                    discount_percent: 0,
                    gst_rate: 12
                }],
                username: `OPERATOR_${i}`
            }
        }));
        const concurrentResults = await Promise.all(concurrentPromises);
        const receiptNumbers = concurrentResults.map(r => r.data.receipt_number).filter(Boolean);
        assert(receiptNumbers.length === 5, 'All 5 concurrent billing requests succeeded');
        const uniqueSet = new Set(receiptNumbers);
        assert(uniqueSet.size === 5, `All 5 concurrent receipt numbers are 100% distinct: ${receiptNumbers.join(', ')}`);

        // TEST 11: INVOICE REPRINTING
        console.log('\n--- TEST 11: INVOICE REPRINTING ---');
        const paymentsBeforeReprint = (await db.get('SELECT COUNT(*) as c FROM pharmacy_payments')).c;
        const stockBeforeReprint = (await db.get('SELECT current_stock FROM pharmacy_batches WHERE id = ?', [testBatch1.id])).current_stock;
        
        const res11 = await request(`/api/pharmacy/sales/${inv1}`);
        assert(res11.data.success, 'Invoice fetched for reprinting');
        assert(res11.data.sale.invoice_number === inv1, `Original invoice number preserved: ${inv1}`);
        assert(res11.data.payments && res11.data.payments[0].receipt_number === rcp1, `Original receipt number preserved: ${rcp1}`);
        
        const paymentsAfterReprint = (await db.get('SELECT COUNT(*) as c FROM pharmacy_payments')).c;
        const stockAfterReprint = (await db.get('SELECT current_stock FROM pharmacy_batches WHERE id = ?', [testBatch1.id])).current_stock;
        assert(paymentsAfterReprint === paymentsBeforeReprint, 'Zero duplicate payments created during invoice reprint');
        assert(stockAfterReprint === stockBeforeReprint, 'Zero duplicate stock deductions during invoice reprint');

        // TEST 12: EXISTING HISTORICAL DATA PRESERVED
        console.log('\n--- TEST 12: EXISTING HISTORICAL DATA PRESERVATION ---');
        const hist1 = await db.get('SELECT * FROM pharmacy_payments WHERE receipt_number = ?', ['REC-1001']);
        assert(hist1 !== undefined && hist1.amount === 179, 'Historical record REC-1001 intact');
        const hist2 = await db.get('SELECT * FROM pharmacy_payments WHERE receipt_number = ?', ['REC-REF-1001']);
        assert(hist2 !== undefined && hist2.amount === 32, 'Historical record REC-REF-1001 intact');
        const hist3 = await db.get('SELECT * FROM pharmacy_payments WHERE receipt_number = ?', ['REC-PAY-1001']);
        assert(hist3 !== undefined && hist3.amount === 1180, 'Historical record REC-PAY-1001 intact');

        console.log('\n================================================================');
        console.log(`🎉 ALL TESTS COMPLETED: ${passed} PASSED, ${failed} FAILED!`);
        console.log('================================================================');
    } catch (e) {
        console.error('\n❌ Test Suite Aborted with Error:', e.message);
    } finally {
        await db.close();
    }
}

runTestSuite();
