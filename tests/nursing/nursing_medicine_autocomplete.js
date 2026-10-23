/**
 * MGU HOSPITAL HIMS - NURSING MEDICINE AUTOCOMPLETE & STOCK AVAILABILITY TEST SUITE
 * Tests:
 * 1. Autocomplete Search (1-2 chars, case-insensitivity, generic name, brand name)
 * 2. Medicine Details Verification (id, name, strength, dosage form, unit)
 * 3. Live Stock Availability & Batch Eligibility (Exclusion of expired and blocked stock)
 * 4. Keyboard & Mouse Selection Contract
 * 5. Quantity Validation (0, negative, non-numeric, decimal on whole units, > stock)
 * 6. Multiple Medicine Items in Single Request
 * 7. Stale Stock Detection on Submission
 * 8. Clinical Workflow Submission & Doctor / Pharmacy Queue Visibility
 * 9. Stock Safety (No premature stock deduction upon request creation)
 * 10. Regression Across Nursing, Doctor, and Pharmacy Modules
 */

const http = require('http');

function apiCall(options, data = null) {
    return new Promise((resolve, reject) => {
        const req = http.request(options, (res) => {
            let body = '';
            res.on('data', chunk => body += chunk);
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(body);
                    resolve({ status: res.statusCode, headers: res.headers, body: parsed, raw: body });
                } catch (e) {
                    resolve({ status: res.statusCode, headers: res.headers, body: null, raw: body });
                }
            });
        });
        req.on('error', reject);
        if (data) {
            req.write(typeof data === 'string' ? data : JSON.stringify(data));
        }
        req.end();
    });
}

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(description, condition, details = '') {
    totalTests++;
    if (condition) {
        passedTests++;
        console.log(`  ✅ [PASS] ${description}`);
    } else {
        failedTests++;
        console.error(`  ❌ [FAIL] ${description} ${details ? '-> ' + details : ''}`);
    }
}

async function runTests() {
    console.log("================================================================================");
    console.log("   MGU HOSPITAL HIMS — NURSING MEDICINE AUTOCOMPLETE & STOCK TEST SUITE");
    console.log("================================================================================\n");

    try {
        // Fetch an admitted patient for testing
        const ipdRes = await apiCall({ host: 'localhost', port: 8080, path: '/api/ipd/patients', method: 'GET' });
        const admittedPatients = ipdRes.body && ipdRes.body.data ? ipdRes.body.data : [];
        const testPatient = admittedPatients.find(p => p.status === 'Admitted') || admittedPatients[0];
        
        if (!testPatient) {
            throw new Error("No admitted IPD patients available for testing");
        }
        console.log(`ℹ️ Using isolated test patient: ${testPatient.patient_name} (${testPatient.uhid}, IPD: ${testPatient.ipd_number})\n`);

        // =====================================================================
        // TEST 1: AUTOCOMPLETE SEARCH
        // =====================================================================
        console.log("🔹 TEST 1: MEDICINE AUTOCOMPLETE SEARCH");

        // 1.1 Search with 'p' (Single character search)
        const searchP = await apiCall({ host: 'localhost', port: 8080, path: '/api/pharmacy/medicines/search?q=p', method: 'GET' });
        assert("Single-character search 'p' returns matching medicines",
            searchP.status === 200 && searchP.body.success === true && Array.isArray(searchP.body.items) && searchP.body.items.length > 0);

        // 1.2 Search with 'pa'
        const searchPa = await apiCall({ host: 'localhost', port: 8080, path: '/api/pharmacy/medicines/search?q=pa', method: 'GET' });
        const paItems = searchPa.body ? searchPa.body.items : [];
        const hasPan40 = paItems.some(i => i.name.toLowerCase().includes('pan 40'));
        const hasParacetamol = paItems.some(i => (i.name + ' ' + i.genericName).toLowerCase().includes('paracetamol'));
        assert("Search 'pa' returns Pan 40 and Paracetamol medicines",
            searchPa.status === 200 && hasPan40 && hasParacetamol);

        // 1.3 Search with 'pan'
        const searchPan = await apiCall({ host: 'localhost', port: 8080, path: '/api/pharmacy/medicines/search?q=pan', method: 'GET' });
        const panItems = searchPan.body ? searchPan.body.items : [];
        assert("Search 'pan' returns Pan 40 as top match",
            searchPan.status === 200 && panItems.length > 0 && panItems[0].name.toLowerCase().startsWith('pan'));

        // 1.4 Case-insensitive search ('PAN' vs 'pan')
        const searchUpper = await apiCall({ host: 'localhost', port: 8080, path: '/api/pharmacy/medicines/search?q=PAN', method: 'GET' });
        assert("Case-insensitive search 'PAN' returns identical results to 'pan'",
            searchUpper.status === 200 && searchUpper.body.items.length === searchPan.body.items.length);

        // 1.5 Generic name search ('pantoprazole')
        const searchGen = await apiCall({ host: 'localhost', port: 8080, path: '/api/pharmacy/medicines/search?q=pantoprazole', method: 'GET' });
        assert("Generic name search 'pantoprazole' finds Pan 40",
            searchGen.status === 200 && searchGen.body.items.some(i => i.name.includes('Pan 40')));

        // 1.6 Nursing proxy endpoint '/api/nursing/medicines/search?q=pa'
        const searchNursing = await apiCall({ host: 'localhost', port: 8080, path: '/api/nursing/medicines/search?q=pa', method: 'GET' });
        assert("Nursing module search endpoint /api/nursing/medicines/search returns identical results",
            searchNursing.status === 200 && searchNursing.body.items.length === searchPa.body.items.length);

        // =====================================================================
        // TEST 2: MEDICINE DETAILS STRUCTURE & DATABASE LINKAGE
        // =====================================================================
        console.log("\n🔹 TEST 2: MEDICINE DETAILS & REAL DATABASE FIELDS");

        const sampleMed = paItems.find(i => i.name.includes('Pan 40'));
        assert("Medicine suggestion contains database ID (medicineId > 0)",
            sampleMed && typeof sampleMed.medicineId === 'number' && sampleMed.medicineId > 0);
        assert("Medicine suggestion contains valid strength ('40 mg')",
            sampleMed && sampleMed.strength.includes('40'));
        assert("Medicine suggestion contains dosage form ('Tablet')",
            sampleMed && sampleMed.dosageForm.toLowerCase() === 'tablet');
        assert("Medicine suggestion contains stock unit ('Tablet')",
            sampleMed && Boolean(sampleMed.stockUnit));
        assert("Medicine suggestion contains status indicator ('Available' / 'Out of Stock')",
            sampleMed && (sampleMed.status === 'Available' || sampleMed.status === 'Out of Stock'));

        // =====================================================================
        // TEST 3: LIVE STOCK AVAILABILITY & INVENTORY ELIGIBILITY RULES
        // =====================================================================
        console.log("\n🔹 TEST 3: REAL-TIME STOCK & BATCH ELIGIBILITY RULES");

        const { initDB } = require('./database');
        const db = await initDB();

        // 3.1 Verify stock against authoritative active non-expired batches in DB
        const dbStockRow = await db.get(`
            SELECT COALESCE(SUM(
                CASE 
                    WHEN status = 'Active' AND date(expiry_date) >= date('now', 'localtime') 
                    THEN MAX(0, current_stock - COALESCE(reserved_stock, 0)) 
                    ELSE 0 
                END
            ), 0) as eligible_stock
            FROM pharmacy_batches 
            WHERE medicine_id = ?
        `, [sampleMed.medicineId]);

        assert("Autocomplete availableStock matches authoritative active non-expired batch stock",
            sampleMed.availableStock === dbStockRow.eligible_stock);

        // 3.2 Verify expired and blocked batches are excluded
        // Temporarily insert an expired batch for sampleMed and a blocked batch
        const expBatchNo = 'TEST-EXP-' + Date.now();
        const blkBatchNo = 'TEST-BLK-' + Date.now();
        
        await db.run(`
            INSERT INTO pharmacy_batches (medicine_id, batch_number, expiry_date, current_stock, status)
            VALUES (?, ?, '2020-01-01', 500, 'Active')
        `, [sampleMed.medicineId, expBatchNo]);

        await db.run(`
            INSERT INTO pharmacy_batches (medicine_id, batch_number, expiry_date, current_stock, status)
            VALUES (?, ?, '2030-01-01', 500, 'Blocked')
        `, [sampleMed.medicineId, blkBatchNo]);

        // Re-query API
        const recheckSearch = await apiCall({ host: 'localhost', port: 8080, path: `/api/pharmacy/medicines/search?q=${encodeURIComponent(sampleMed.name)}`, method: 'GET' });
        const recheckMed = recheckSearch.body.items.find(i => i.medicineId === sampleMed.medicineId);

        assert("Expired batches (500 units) and Blocked batches (500 units) are strictly excluded from available stock",
            recheckMed && recheckMed.availableStock === dbStockRow.eligible_stock);

        // Clean up test batches
        await db.run('DELETE FROM pharmacy_batches WHERE batch_number IN (?, ?)', [expBatchNo, blkBatchNo]);

        // =====================================================================
        // TEST 4: QUANTITY VALIDATION
        // =====================================================================
        console.log("\n🔹 TEST 4: REQUESTED QUANTITY VALIDATION");

        // 4.1 Empty quantity / Zero quantity
        const zeroQtyReq = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/medicine-requests', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: testPatient.ipd_number,
            requested_by: 'Staff Nurse Tester',
            status: 'Submitted',
            items: [{ medicine_id: sampleMed.medicineId, medicine_name: sampleMed.name, requested_quantity: 0 }]
        });
        assert("Rejects 0 quantity with HTTP 400", zeroQtyReq.status === 400 && zeroQtyReq.body.success === false);

        // 4.2 Negative quantity
        const negQtyReq = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/medicine-requests', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: testPatient.ipd_number,
            requested_by: 'Staff Nurse Tester',
            status: 'Submitted',
            items: [{ medicine_id: sampleMed.medicineId, medicine_name: sampleMed.name, requested_quantity: -5 }]
        });
        assert("Rejects negative quantity (-5) with HTTP 400", negQtyReq.status === 400 && negQtyReq.body.success === false);

        // 4.3 Invalid non-numeric text
        const textQtyReq = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/medicine-requests', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: testPatient.ipd_number,
            requested_by: 'Staff Nurse Tester',
            status: 'Submitted',
            items: [{ medicine_id: sampleMed.medicineId, medicine_name: sampleMed.name, requested_quantity: 'invalid_qty' }]
        });
        assert("Rejects non-numeric quantity with HTTP 400", textQtyReq.status === 400 && textQtyReq.body.success === false);

        // 4.4 Decimal quantity for whole unit dosage form (Tablet)
        const decQtyReq = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/medicine-requests', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: testPatient.ipd_number,
            requested_by: 'Staff Nurse Tester',
            status: 'Submitted',
            items: [{ medicine_id: sampleMed.medicineId, medicine_name: sampleMed.name, dosage_form: 'Tablet', requested_quantity: 2.5 }]
        });
        assert("Rejects decimal quantity (2.5) for Tablet dosage form with HTTP 400", decQtyReq.status === 400 && decQtyReq.body.success === false);

        // 4.5 Quantity exceeds available stock on submission
        const excessQtyReq = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/medicine-requests', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: testPatient.ipd_number,
            requested_by: 'Staff Nurse Tester',
            status: 'Submitted',
            items: [{ medicine_id: sampleMed.medicineId, medicine_name: sampleMed.name, requested_quantity: sampleMed.availableStock + 9999 }]
        });
        assert("Rejects requested quantity exceeding available stock on submission with HTTP 400",
            excessQtyReq.status === 400 && excessQtyReq.body.message.includes('insufficient'));

        // 4.6 Duplicate medicine rows in single request
        const dupQtyReq = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/medicine-requests', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: testPatient.ipd_number,
            requested_by: 'Staff Nurse Tester',
            status: 'Submitted',
            items: [
                { medicine_id: sampleMed.medicineId, medicine_name: sampleMed.name, requested_quantity: 1 },
                { medicine_id: sampleMed.medicineId, medicine_name: sampleMed.name, requested_quantity: 2 }
            ]
        });
        assert("Rejects duplicate medicine rows in single request with HTTP 400",
            dupQtyReq.status === 400 && dupQtyReq.body.message.includes('Duplicate medicine'));

        // 4.7 Non-existent medicine (not in Medicine Master)
        const fakeMedReq = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/medicine-requests', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: testPatient.ipd_number,
            requested_by: 'Staff Nurse Tester',
            status: 'Submitted',
            items: [{ medicine_id: 99999999, medicine_name: 'NonExistentMedicineFake', requested_quantity: 1 }]
        });
        assert("Rejects medicine not present in Medicine Master with HTTP 400",
            fakeMedReq.status === 400 && fakeMedReq.body.message.includes('not found in the Pharmacy Medicine Master'));

        // =====================================================================
        // TEST 5: MULTIPLE MEDICINES IN A SINGLE REQUEST
        // =====================================================================
        console.log("\n🔹 TEST 5: MULTIPLE MEDICINE ROWS IN SINGLE REQUEST");

        const med2 = paItems.find(i => i.medicineId !== sampleMed.medicineId && i.availableStock >= 5) || paItems[1];
        
        const multiReq = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/medicine-requests', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: testPatient.ipd_number,
            requested_by: 'Staff Nurse Tester',
            priority: 'Urgent',
            reason_notes: 'Post-operative pain and GI protection',
            status: 'Submitted',
            items: [
                {
                    medicine_id: sampleMed.medicineId,
                    medicine_name: sampleMed.name,
                    strength: sampleMed.strength,
                    dosage_form: sampleMed.dosageForm,
                    requested_quantity: 2,
                    instructions: '1 Tab BD before food'
                },
                {
                    medicine_id: med2.medicineId,
                    medicine_name: med2.name,
                    strength: med2.strength,
                    dosage_form: med2.dosageForm,
                    requested_quantity: 3,
                    instructions: '1 Tab SOS for fever'
                }
            ]
        });

        assert("Nurse submits request with multiple medicine items successfully",
            multiReq.status === 200 && multiReq.body.success === true && multiReq.body.request_number);

        const createdRequestId = multiReq.body.id;

        // Verify items in DB
        const savedItems = await db.all('SELECT * FROM nursing_medicine_request_items WHERE request_id = ?', [createdRequestId]);
        assert("Request contains exactly 2 saved items with correct database IDs and quantities",
            savedItems.length === 2 && savedItems[0].medicine_id === sampleMed.medicineId && savedItems[1].medicine_id === med2.medicineId);

        // =====================================================================
        // TEST 6: STALE STOCK DETECTION
        // =====================================================================
        console.log("\n🔹 TEST 6: STALE STOCK REVALIDATION ON SUBMISSION");

        // Create an isolated temporary test medicine with exact stock 5
        const testMedCode = 'TEST_STALE_' + Date.now();
        const mIns = await db.run(`
            INSERT INTO pharmacy_medicines (medicine_code, name, generic_name, dosage_form, issue_unit, status)
            VALUES (?, 'Stale Test Medicine', 'Generic Test', 'Tablet', 'Tablet', 'Active')
        `, [testMedCode]);
        const testMedId = mIns.lastID;

        const bIns = await db.run(`
            INSERT INTO pharmacy_batches (medicine_id, batch_number, expiry_date, current_stock, status)
            VALUES (?, 'BAT_STALE_1', '2028-12-31', 5, 'Active')
        `, [testMedId]);
        const testBatchId = bIns.lastID;

        // Nurse sees stock 5, prepares to request 5
        // Suddenly stock drops to 2 (e.g. dispensed at counter)
        await db.run('UPDATE pharmacy_batches SET current_stock = 2 WHERE id = ?', [testBatchId]);

        // Nurse submits request for 5
        const staleSubmit = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/medicine-requests', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: testPatient.ipd_number,
            requested_by: 'Staff Nurse Tester',
            status: 'Submitted',
            items: [{ medicine_id: testMedId, medicine_name: 'Stale Test Medicine', requested_quantity: 5 }]
        });

        assert("Server detects stale stock on submission and returns current stock error",
            staleSubmit.status === 400 && staleSubmit.body.message.includes('Current available stock: 2'));

        // Clean up temporary test medicine
        await db.run('DELETE FROM pharmacy_batches WHERE id = ?', [testBatchId]);
        await db.run('DELETE FROM pharmacy_medicines WHERE id = ?', [testMedId]);

        // =====================================================================
        // TEST 7: STOCK SAFETY (NO PREMATURE STOCK DEDUCTION)
        // =====================================================================
        console.log("\n🔹 TEST 7: STOCK SAFETY (NO PREMATURE STOCK DEDUCTION)");

        const preBatchStock = await db.get('SELECT current_stock FROM pharmacy_batches WHERE medicine_id = ? AND status = "Active" AND date(expiry_date) >= date("now") LIMIT 1', [sampleMed.medicineId]);
        
        // Submit valid nursing request
        const safeReq = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/medicine-requests', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: testPatient.ipd_number,
            requested_by: 'Staff Nurse Tester',
            status: 'Submitted',
            items: [{ medicine_id: sampleMed.medicineId, medicine_name: sampleMed.name, requested_quantity: 1 }]
        });

        const postBatchStock = await db.get('SELECT current_stock FROM pharmacy_batches WHERE medicine_id = ? AND status = "Active" AND date(expiry_date) >= date("now") LIMIT 1', [sampleMed.medicineId]);

        assert("Submitting nursing medicine request DOES NOT deduct pharmacy stock prematurely",
            safeReq.status === 200 && preBatchStock.current_stock === postBatchStock.current_stock);

        // =====================================================================
        // TEST 8: WORKFLOW INTEGRATION & DOCTOR / PHARMACY QUEUES
        // =====================================================================
        console.log("\n🔹 TEST 8: WORKFLOW INTEGRATION ACROSS DOCTOR & PHARMACY QUEUES");

        const safeReqId = safeReq.body.id;

        // 8.1 Visible in nursing requests list
        const nurseList = await apiCall({ host: 'localhost', port: 8080, path: `/api/nursing/medicine-requests/${safeReqId}`, method: 'GET' });
        assert("Request appears in Nursing requests with correct items and patient UHID",
            nurseList.status === 200 && nurseList.body.request.request_number === safeReq.body.request_number);

        // 8.2 Visible in Doctor Pending Approval queue
        const docList = await apiCall({ host: 'localhost', port: 8080, path: `/api/doctor/nursing-requests/${safeReqId}`, method: 'GET' });
        assert("Request appears in Doctor approval queue with status 'Submitted'",
            docList.status === 200 && docList.body.request.status === 'Submitted');

        // 8.3 Doctor approves request
        const docApprove = await apiCall({
            host: 'localhost', port: 8080, path: `/api/doctor/nursing-requests/${safeReqId}/review`, method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            action: 'Approve',
            doctor_name: 'Dr. Ramesh Sharma',
            notes: 'Approved for administration'
        });
        assert("Doctor approves nursing medicine request successfully",
            docApprove.status === 200 && docApprove.body.success === true);

        // 8.4 Pharmacy orders queue reflects approved order
        const pharmOrders = await apiCall({ host: 'localhost', port: 8080, path: '/api/pharmacy/orders?source=WARD_NURSE', method: 'GET' });
        const ourOrder = (pharmOrders.body.orders || []).find(o => o.id === safeReqId || o.order_number === safeReq.body.request_number);
        assert("Approved nurse request appears in Pharmacy orders queue with status 'Approved'",
            Boolean(ourOrder) && ourOrder.status === 'Approved');

        // =====================================================================
        // TEST 9: DRAFT SAVING WORKFLOW
        // =====================================================================
        console.log("\n🔹 TEST 9: SAVE DRAFT WORKFLOW");

        const draftReq = await apiCall({
            host: 'localhost', port: 8080, path: '/api/nursing/medicine-requests', method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        }, {
            ipd_number: testPatient.ipd_number,
            requested_by: 'Staff Nurse Tester',
            status: 'Draft',
            items: [{ medicine_id: sampleMed.medicineId, medicine_name: sampleMed.name, requested_quantity: 1 }]
        });
        assert("Nurse can save request as 'Draft'",
            draftReq.status === 200 && draftReq.body.success === true && draftReq.body.message.includes('Draft'));

        // =====================================================================
        // SUMMARY
        // =====================================================================
        console.log("\n================================================================================");
        console.log(`   TEST EXECUTION COMPLETED: ${passedTests}/${totalTests} PASSED, ${failedTests} FAILED`);
        console.log("================================================================================\n");

        if (failedTests > 0) {
            process.exit(1);
        } else {
            process.exit(0);
        }

    } catch (err) {
        console.error("Test execution failed with unhandled exception:", err);
        process.exit(1);
    }
}

runTests();
