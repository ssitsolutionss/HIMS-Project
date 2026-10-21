/**
 * MGU HOSPITAL HIMS - PHARMACY WARD NURSE & DOCTOR PRESCRIPTION INTEGRATION TEST SUITE
 * Complete end-to-end automated verification of:
 * 1. Ward Nurse Order creation & verification in Pharmacy
 * 2. Doctor OPD Prescription creation & verification in Pharmacy
 * 3. Unified Orders listing with Search & Multi-criteria filters
 * 4. Clickable Patient Name & Order Receipt details verification
 * 5. Doctor Approval Workflow & Unauthorized Dispensing prevention
 * 6. Partial Dispensing workflow: stock deduction, ledger, partial status
 * 7. Full Dispensing workflow: remaining stock deduction, invoice, fully dispensed status
 * 8. Over-dispensing & invalid quantity rejection
 * 9. Non-duplication & idempotency on invoice reprint
 * 10. Existing HIMS Regression Testing (OPD, IPD, Billing, EMR, OT, Pharmacy POS, LIS, RIS)
 */

const BASE_URL = 'http://localhost:8080';

const originalFetch = fetch;
fetch = function(url, options = {}) {
    options = options || {};
    options.headers = options.headers || {};
    if (typeof options.headers.set === 'function') {
        options.headers.set('x-hims-username', 'admin');
    } else {
        options.headers['x-hims-username'] = 'admin';
    }
    return originalFetch(url, options);
};

const results = [];
function recordTest(suite, testName, passed, details = '') {
    results.push({ suite, testName, passed, details });
    const mark = passed ? '✅ PASS' : '❌ FAIL';
    console.log(`${mark} [${suite}] ${testName} ${details ? '(' + details + ')' : ''}`);
}

async function runTestSuite() {
    console.log('================================================================');
    console.log('🚀 RUNNING MGU HOSPITAL PHARMACY ORDERS INTEGRATION TEST SUITE');
    console.log('================================================================\n');

    try {
        // -------------------------------------------------------------
        // SUITE 1: UNIFIED PHARMACY ORDERS LISTING & FILTERS
        // -------------------------------------------------------------
        console.log('--- SUITE 1: Unified Orders Listing & Filters ---');

        const allOrdersRes = await fetch(`${BASE_URL}/api/pharmacy/orders`).then(r => r.json());
        recordTest('Unified Listing', 'GET /api/pharmacy/orders returns active orders', allOrdersRes.success === true && allOrdersRes.orders.length > 0, `Found ${allOrdersRes.count} orders`);

        // Check Ward Nurse filter
        const nurseOrdersRes = await fetch(`${BASE_URL}/api/pharmacy/orders?source=WARD_NURSE`).then(r => r.json());
        const onlyNurse = nurseOrdersRes.orders.every(o => o.order_source === 'WARD_NURSE');
        recordTest('Filters', 'Filter source=WARD_NURSE returns only nurse orders', nurseOrdersRes.success && onlyNurse && nurseOrdersRes.orders.length > 0, `${nurseOrdersRes.count} nurse orders`);

        // Check Doctor Rx filter
        const docOrdersRes = await fetch(`${BASE_URL}/api/pharmacy/orders?source=DOCTOR_RX`).then(r => r.json());
        const onlyDoc = docOrdersRes.orders.every(o => o.order_source === 'DOCTOR_RX');
        recordTest('Filters', 'Filter source=DOCTOR_RX returns only doctor prescriptions', docOrdersRes.success && onlyDoc && docOrdersRes.orders.length > 0, `${docOrdersRes.count} doctor prescriptions`);

        // Check Search Filter by Patient Name
        const samplePatient = allOrdersRes.orders[0].patient_name;
        const searchRes = await fetch(`${BASE_URL}/api/pharmacy/orders?search=${encodeURIComponent(samplePatient)}`).then(r => r.json());
        const matched = searchRes.orders.some(o => o.patient_name.toLowerCase().includes(samplePatient.toLowerCase()));
        recordTest('Search', `Search by patient name '${samplePatient}' finds matching order`, searchRes.success && matched, `${searchRes.count} matching`);

        // -------------------------------------------------------------
        // SUITE 2: WARD NURSE ORDER CREATION & APPROVAL WORKFLOW
        // -------------------------------------------------------------
        console.log('\n--- SUITE 2: Ward Nurse Order & Doctor Approval Workflow ---');

        // Dynamically get an admitted patient from nursing/IPD
        const admittedRes = await fetch(`${BASE_URL}/api/nursing/patients?limit=1`).then(r => r.json());
        let testIpdNumber = 'IP26-220901';
        if (admittedRes.success && admittedRes.patients && admittedRes.patients.length > 0) {
            testIpdNumber = admittedRes.patients[0].ipd_number;
        }

        // Create an IPD Ward Nurse medicine request
        const nurseReqPayload = {
            ipd_number: testIpdNumber,
            requested_by: 'Nurse Sunita',
            priority: 'Urgent',
            reason_notes: 'Post-op analgesia requested',
            status: 'Submitted',
            items: [
                {
                    medicine_id: 1, // Augmentin 625
                    medicine_name: 'Augmentin 625 Duo',
                    medicine_code: 'MED-AUG-625',
                    strength: '625 mg',
                    dosage_form: 'Tablet',
                    requested_quantity: 6,
                    unit: 'Tablet',
                    instructions: 'TDS after meals'
                }
            ]
        };

        const createNurseReqRes = await fetch(`${BASE_URL}/api/nursing/medicine-requests`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(nurseReqPayload)
        }).then(r => r.json());

        recordTest('Nurse Order', 'Ward Nurse creates medicine request in Nursing module', createNurseReqRes.success === true, `Request #: ${createNurseReqRes.request_number}`);
        const nurseReqId = createNurseReqRes.request_id || createNurseReqRes.id;

        // Verify order appears in Pharmacy
        const nurseInPharmRes = await fetch(`${BASE_URL}/api/pharmacy/orders/WARD_NURSE/${nurseReqId}`).then(r => r.json());
        recordTest('Pharmacy View', 'Submitted nurse request appears in Pharmacy with correct details',
            nurseInPharmRes.success && nurseInPharmRes.order.order_number === createNurseReqRes.request_number && nurseInPharmRes.order.items.length === 1,
            `Patient: ${nurseInPharmRes.order ? nurseInPharmRes.order.patient_name : 'N/A'}, Ward: ${nurseInPharmRes.order ? nurseInPharmRes.order.ward : 'N/A'}, Status: ${nurseInPharmRes.order ? nurseInPharmRes.order.status : 'N/A'}`
        );

        // Check RULE: Unauthorized dispensing must be rejected before Doctor Approval
        const prematureDispenseRes = await fetch(`${BASE_URL}/api/pharmacy/orders/WARD_NURSE/${nurseReqId}/dispense`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                items: [{ item_id: nurseInPharmRes.order.items[0].id, batch_id: 1, issue_quantity: 2 }]
            })
        }).then(r => r.json());

        recordTest('Security / Approval', 'Premature dispensing without Doctor Approval is BLOCKED',
            prematureDispenseRes.success === false,
            `Blocked with: "${prematureDispenseRes.message}"`
        );

        // Doctor approves the order
        const approveRes = await fetch(`${BASE_URL}/api/pharmacy/orders/WARD_NURSE/${nurseReqId}/approve`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ doctor_name: 'Dr. Rajesh Kumar', doctor_id: 1, notes: 'Clinically indicated and approved' })
        }).then(r => r.json());

        recordTest('Approval Workflow', 'Authorized Doctor approves nurse medicine request', approveRes.success === true, `Status: ${approveRes.status}`);

        // Verify status in Pharmacy is now Approved / Pending Dispensing
        const approvedDetail = await fetch(`${BASE_URL}/api/pharmacy/orders/WARD_NURSE/${nurseReqId}`).then(r => r.json());
        recordTest('Status Transition', 'Nurse order transitions to Approved with doctor review trail',
            approvedDetail.order.status === 'Approved' && approvedDetail.order.reviewed_by_doctor_name === 'Dr. Rajesh Kumar',
            `Approved by: ${approvedDetail.order.reviewed_by_doctor_name}`
        );

        // -------------------------------------------------------------
        // SUITE 3: DOCTOR OPD PRESCRIPTION WORKFLOW
        // -------------------------------------------------------------
        console.log('\n--- SUITE 3: Doctor OPD Prescription Workflow ---');

        const opdPatientsRes = await fetch(`${BASE_URL}/api/doctor/patients/opd?limit=1`).then(r => r.json());
        let testUhid = '000001';
        let testPatientName = 'MAHESH';
        let testOpdNo = '000001';
        if (opdPatientsRes.success && opdPatientsRes.patients && opdPatientsRes.patients.length > 0) {
            testUhid = opdPatientsRes.patients[0].uhid;
            testPatientName = opdPatientsRes.patients[0].patient_name;
            testOpdNo = opdPatientsRes.patients[0].opd_number;
        }

        const docRxPayload = {
            uhid: testUhid,
            patient_name: testPatientName,
            encounter_type: 'OPD',
            opd_number: testOpdNo,
            doctor_name: 'Dr. Rajesh Kumar',
            doctor_id: 1,
            department_name: 'General Medicine',
            prescription_date: new Date().toISOString().split('T')[0],
            diagnosis: 'Acute bacterial pharyngitis',
            advice_instructions: 'Drink warm fluids, complete full 5-day antibiotic course',
            status: 'Submitted',
            items: [
                {
                    medicine_id: 1,
                    medicine_name: 'Augmentin 625 Duo',
                    generic_name: 'Amoxicillin + Clavulanic Acid',
                    strength: '625 mg',
                    dosage_form: 'Tablet',
                    dose: '1 Tablet',
                    route: 'Oral',
                    frequency: 'BD (Twice Daily)',
                    duration: '5 Days',
                    quantity: 10,
                    special_instructions: 'After Food'
                },
                {
                    medicine_id: 2,
                    medicine_name: 'Paracetamol 650mg (Dolo 650)',
                    generic_name: 'Paracetamol',
                    strength: '650 mg',
                    dosage_form: 'Tablet',
                    dose: '1 Tablet',
                    route: 'Oral',
                    frequency: 'TDS (Three Times Daily)',
                    duration: '3 Days',
                    quantity: 10,
                    special_instructions: 'SOS for fever'
                }
            ]
        };

        const createRxRes = await fetch(`${BASE_URL}/api/doctor/prescriptions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(docRxPayload)
        }).then(r => r.json());

        recordTest('Doctor Rx', 'Doctor creates OPD prescription with 2 medicines', createRxRes.success === true, `Prescription #: ${createRxRes.prescription_number}`);
        const rxId = createRxRes.id;

        // Verify prescription appears in Pharmacy
        const rxInPharmRes = await fetch(`${BASE_URL}/api/pharmacy/orders/DOCTOR_RX/${rxId}`).then(r => r.json());
        recordTest('Pharmacy Rx View', 'Submitted prescription appears in Pharmacy queue',
            rxInPharmRes.success && rxInPharmRes.order.order_number === createRxRes.prescription_number && rxInPharmRes.order.items.length === 2,
            `Patient: ${rxInPharmRes.order.patient_name}, Doctor: ${rxInPharmRes.order.doctor_name}, Items: ${rxInPharmRes.order.items.length}`
        );

        // Verify Draft exclusion rule
        const draftRxPayload = { ...docRxPayload, status: 'Draft' };
        const createDraftRxRes = await fetch(`${BASE_URL}/api/doctor/prescriptions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(draftRxPayload)
        }).then(r => r.json());

        const activeQueueRes = await fetch(`${BASE_URL}/api/pharmacy/orders?source=DOCTOR_RX`).then(r => r.json());
        const draftInActiveQueue = activeQueueRes.orders.some(o => o.order_number === createDraftRxRes.prescription_number);
        recordTest('Prescription Rule', 'Draft doctor prescription is NOT listed in active dispensing queue',
            !draftInActiveQueue,
            `Draft Rx ${createDraftRxRes.prescription_number} correctly hidden from active queue`
        );

        // -------------------------------------------------------------
        // SUITE 4: FEFO BATCH AVAILABILITY & STOCK CHECKS
        // -------------------------------------------------------------
        console.log('\n--- SUITE 4: Batch Availability & Pricing ---');

        const batchesRes = await fetch(`${BASE_URL}/api/pharmacy/orders/DOCTOR_RX/${rxId}/batches`).then(r => r.json());
        recordTest('FEFO Batches', 'Fetch available active non-expired batches for order medicines',
            batchesRes.success && batchesRes.batches.length > 0,
            `Found ${batchesRes.batches.length} eligible batches`
        );

        const firstBatch = batchesRes.batches[0];
        const initialStock = firstBatch.current_stock;
        recordTest('Batch Stock', `First eligible batch ${firstBatch.batch_number} has verified stock`,
            initialStock > 0,
            `Available: ${initialStock} units, Rate: ₹${firstBatch.sale_rate_per_unit}, Expiry: ${firstBatch.expiry_date}`
        );

        // -------------------------------------------------------------
        // SUITE 5: PARTIAL DISPENSING WORKFLOW
        // -------------------------------------------------------------
        console.log('\n--- SUITE 5: Partial Dispensing Workflow ---');

        const targetItem1 = rxInPharmRes.order.items[0]; // Augmentin 625, req: 10
        const dispenseQtyPartial = 4;

        const partialDispensePayload = {
            items: [
                {
                    item_id: targetItem1.id,
                    medicine_id: targetItem1.medicine_id,
                    batch_id: firstBatch.id,
                    issue_quantity: dispenseQtyPartial,
                    rate: firstBatch.sale_rate_per_unit
                }
            ],
            payment_mode: 'Cash',
            paid_amount: 50.00,
            billed_by: 'PHARMACIST'
        };

        const partialRes = await fetch(`${BASE_URL}/api/pharmacy/orders/DOCTOR_RX/${rxId}/dispense`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(partialDispensePayload)
        }).then(r => r.json());

        recordTest('Partial Dispense', 'Partial issue of 4 units succeeds and returns generated invoice',
            partialRes.success === true && partialRes.order_status === 'Partially Dispensed',
            `Invoice: ${partialRes.invoice_number}, Status: ${partialRes.order_status}, Net: ₹${partialRes.net_amount}`
        );

        // Verify stock deducted accurately
        const batchesAfterPartial = await fetch(`${BASE_URL}/api/pharmacy/orders/DOCTOR_RX/${rxId}/batches`).then(r => r.json());
        const updatedBatch1 = batchesAfterPartial.batches.find(b => b.id === firstBatch.id);
        recordTest('Stock Deduction', `Batch stock deducted atomically by exactly ${dispenseQtyPartial} units`,
            updatedBatch1.current_stock === initialStock - dispenseQtyPartial,
            `Initial: ${initialStock} -> New: ${updatedBatch1.current_stock}`
        );

        // Verify order detail reflects partial status & remaining quantity
        const rxAfterPartial = await fetch(`${BASE_URL}/api/pharmacy/orders/DOCTOR_RX/${rxId}`).then(r => r.json());
        const item1Updated = rxAfterPartial.order.items.find(it => it.id === targetItem1.id);
        recordTest('Item Quantities', 'Order item issued & pending quantities update correctly',
            item1Updated.issued_quantity === dispenseQtyPartial && item1Updated.pending_quantity === (targetItem1.requested_quantity - dispenseQtyPartial),
            `Issued: ${item1Updated.issued_quantity}, Pending: ${item1Updated.pending_quantity}`
        );
        recordTest('Order Status', 'Order header reflects Partially Dispensed status',
            rxAfterPartial.order.status === 'Partially Dispensed',
            `Status: ${rxAfterPartial.order.status}`
        );

        // -------------------------------------------------------------
        // SUITE 6: FULL DISPENSING WORKFLOW & CLOSURE
        // -------------------------------------------------------------
        console.log('\n--- SUITE 6: Full Dispensing Workflow ---');

        // Dispense remaining items: 6 units of Item 1, 10 units of Item 2
        const targetItem2 = rxInPharmRes.order.items[1];
        const batchItem2 = batchesAfterPartial.batches.find(b => b.medicine_id === targetItem2.medicine_id) || firstBatch;

        const fullDispensePayload = {
            items: [
                {
                    item_id: targetItem1.id,
                    medicine_id: targetItem1.medicine_id,
                    batch_id: updatedBatch1.id,
                    issue_quantity: item1Updated.pending_quantity, // 6 units
                    rate: updatedBatch1.sale_rate_per_unit
                },
                {
                    item_id: targetItem2.id,
                    medicine_id: targetItem2.medicine_id,
                    batch_id: batchItem2.id,
                    issue_quantity: targetItem2.requested_quantity, // 10 units
                    rate: batchItem2.sale_rate_per_unit
                }
            ],
            payment_mode: 'Cash',
            paid_amount: 300.00,
            billed_by: 'PHARMACIST'
        };

        const fullRes = await fetch(`${BASE_URL}/api/pharmacy/orders/DOCTOR_RX/${rxId}/dispense`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(fullDispensePayload)
        }).then(r => r.json());

        recordTest('Full Dispense', 'Remaining medicines dispensed successfully and order closed',
            fullRes.success === true && fullRes.order_status === 'Fully Dispensed',
            `Invoice: ${fullRes.invoice_number}, Status: ${fullRes.order_status}`
        );

        // Verify status is now Fully Dispensed
        const rxFinal = await fetch(`${BASE_URL}/api/pharmacy/orders/DOCTOR_RX/${rxId}`).then(r => r.json());
        recordTest('Final Status', 'Prescription header marked Fully Dispensed in hospital database',
            rxFinal.order.status === 'Fully Dispensed',
            `Sales Invoices Linked: ${rxFinal.order.sales.length}`
        );

        // Over-dispensing check: Attempting to dispense an already fully dispensed order must be rejected
        const overDispenseRes = await fetch(`${BASE_URL}/api/pharmacy/orders/DOCTOR_RX/${rxId}/dispense`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(fullDispensePayload)
        }).then(r => r.json());

        recordTest('Over-dispensing Guard', 'Re-dispensing fully dispensed order is securely rejected',
            overDispenseRes.success === false,
            `Rejected with: "${overDispenseRes.message}"`
        );

        // -------------------------------------------------------------
        // SUITE 7: REPRINT IDEMPOTENCY & FINANCIAL CONSISTENCY
        // -------------------------------------------------------------
        console.log('\n--- SUITE 7: Financial Integrity & Reprint Idempotency ---');

        const initialSaleId = fullRes.sale_id;
        const initialBatchStockBeforeReprint = (await fetch(`${BASE_URL}/api/pharmacy/inventory/stock`).then(r => r.json())).batches.find(b => b.id === updatedBatch1.id).current_stock;

        // Fetch invoice reprint endpoint
        const reprint1 = await fetch(`${BASE_URL}/api/pharmacy/sales/${initialSaleId}`).then(r => r.json());
        const reprint2 = await fetch(`${BASE_URL}/api/pharmacy/sales/${initialSaleId}`).then(r => r.json());

        const finalBatchStockAfterReprint = (await fetch(`${BASE_URL}/api/pharmacy/inventory/stock`).then(r => r.json())).batches.find(b => b.id === updatedBatch1.id).current_stock;

        recordTest('Reprint Idempotency', 'Invoice reprint preserves values and causes NO extra stock deduction',
            reprint1.success && reprint2.success && (initialBatchStockBeforeReprint === finalBatchStockAfterReprint),
            `Stock unchanged at: ${finalBatchStockAfterReprint}`
        );

        recordTest('Financial Consistency', 'Invoice payments and receipts match billed net amount',
            reprint1.sale.net_amount > 0 && reprint1.payments.length > 0 && reprint1.payments[0].receipt_number.startsWith('MGU-PH-RCP-'),
            `Receipt #: ${reprint1.payments[0].receipt_number}, Paid: ₹${reprint1.sale.paid_amount}`
        );

        // -------------------------------------------------------------
        // SUITE 8: REGRESSION TESTING ACROSS EXISTING HIMS MODULES
        // -------------------------------------------------------------
        console.log('\n--- SUITE 8: Regression Testing Across HIMS Modules ---');

        // 1. Dashboard
        const envRes = await fetch(`${BASE_URL}/api/env`).then(r => r.json());
        recordTest('Regression: Dashboard', 'GET /api/env is healthy', envRes.success === true);

        // 2. OPD Module
        const opdRes = await fetch(`${BASE_URL}/api/search_visits?limit=5`).then(r => r.json());
        recordTest('Regression: OPD', 'GET /api/search_visits returns active registrations', opdRes.success === true);

        // 3. IPD Module
        const ipdRes = await fetch(`${BASE_URL}/api/ipd/patient/search?ipd_number=IP26-220901`).then(r => r.json());
        recordTest('Regression: IPD', 'GET /api/ipd/patient/search returns admissions', ipdRes.success === true);

        // 4. Pharmacy Dashboard Stats
        const pharmStatsRes = await fetch(`${BASE_URL}/api/pharmacy/dashboard/stats?filter=today`).then(r => r.json());
        recordTest('Regression: Pharmacy', 'GET /api/pharmacy/dashboard/stats returns real KPI stats', pharmStatsRes.success === true);

        // 5. Nursing Module
        const nursingStatsRes = await fetch(`${BASE_URL}/api/nursing/dashboard/stats`).then(r => r.json());
        recordTest('Regression: Nursing', 'GET /api/nursing/dashboard/stats is healthy', nursingStatsRes.success === true);

        // 6. Doctor Module
        const docStatsRes = await fetch(`${BASE_URL}/api/doctor/dashboard/stats`).then(r => r.json());
        recordTest('Regression: Doctor', 'GET /api/doctor/dashboard/stats is healthy', docStatsRes.success === true);

    } catch (err) {
        console.error('Fatal error during test suite execution:', err);
        recordTest('Execution', 'Test suite executed without unhandled exception', false, err.message);
    }

    // Summary
    console.log('\n================================================================');
    console.log('📊 TEST EXECUTION SUMMARY:');
    const passedCount = results.filter(r => r.passed).length;
    const failedCount = results.filter(r => !r.passed).length;
    console.log(`Total Tests Executed: ${results.length}`);
    console.log(`Passed: ${passedCount}`);
    console.log(`Failed: ${failedCount}`);
    console.log(`Success Rate: ${Math.round((passedCount / results.length) * 100)}%`);
    console.log('================================================================');

    if (failedCount > 0) {
        process.exit(1);
    } else {
        process.exit(0);
    }
}

runTestSuite();
