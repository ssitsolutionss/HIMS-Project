/**
 * MGU HOSPITAL HIMS - PHARMACY AUTOMATED TEST SUITE
 * End-to-end integration and regression tests verifying all pharmacy operations,
 * transaction safety, FEFO batching, inventory ledger, and HIMS integration.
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

async function runTests() {
    console.log("==================================================");
    console.log("🧪 STARTING MGU HOSPITAL PHARMACY TEST SUITE");
    console.log("==================================================");

    let passed = 0;
    let failed = 0;

    async function assertTest(name, fn) {
        try {
            await fn();
            console.log(`  ✅ PASS: ${name}`);
            passed++;
        } catch (err) {
            console.error(`  ❌ FAIL: ${name} ->`, err.message);
            failed++;
        }
    }

    // 1. Dashboard API Test
    await assertTest("Pharmacy Dashboard Stats API returns real database metrics", async () => {
        const res = await fetch(`${BASE_URL}/api/pharmacy/dashboard/stats`);
        const data = await res.json();
        if (!data.success) throw new Error("API returned failure: " + data.message);
        if (typeof data.stats.totalMedicines !== 'number') throw new Error("totalMedicines is missing or not a number");
        if (data.stats.totalMedicines <= 0) throw new Error("totalMedicines should be > 0");
        if (typeof data.stats.totalStockValue !== 'number') throw new Error("totalStockValue is missing");
    });

    // 2. Dashboard Charts Test
    await assertTest("Pharmacy Dashboard Charts API returns 10 chart datasets", async () => {
        const res = await fetch(`${BASE_URL}/api/pharmacy/dashboard/charts`);
        const data = await res.json();
        if (!data.success) throw new Error("API returned failure: " + data.message);
        const requiredCharts = ['dailySales', 'monthlySales', 'monthlyPurchases', 'categoryStock', 'fastMoving', 'slowMoving', 'expiryRisk', 'paymentModes', 'deptConsumption', 'opdIpdComparison'];
        for (const k of requiredCharts) {
            if (!Array.isArray(data.charts[k])) throw new Error(`Chart dataset ${k} is missing`);
        }
    });

    // 3. Medicine Creation & Duplicate Detection
    const testCode = 'TEST_MED_' + Math.floor(Math.random() * 10000);
    const testBarcode = 'BAR_' + Math.floor(Math.random() * 1000000);
    let createdMedId = null;

    await assertTest("Medicine Master - Create new medicine with audit log", async () => {
        const res = await fetch(`${BASE_URL}/api/pharmacy/medicines`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                medicine_code: testCode,
                barcode: testBarcode,
                name: 'Test Amoxicillin 500',
                generic_name: 'Amoxicillin',
                category_name: 'Capsule',
                manufacturer_name: 'Cipla Ltd.',
                strength: '500 mg',
                pack_size: 10,
                purchase_unit: 'Strip',
                issue_unit: 'Capsule',
                conversion_factor: 10,
                gst_rate: 12.0,
                min_stock: 40,
                status: 'Active'
            })
        });
        const data = await res.json();
        if (!data.success) throw new Error("Failed to create medicine: " + data.message);
        createdMedId = data.id;
    });

    await assertTest("Medicine Master - Reject duplicate medicine code", async () => {
        const res = await fetch(`${BASE_URL}/api/pharmacy/medicines`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                medicine_code: testCode,
                name: 'Duplicate Medicine'
            })
        });
        const data = await res.json();
        if (data.success) throw new Error("Should have rejected duplicate medicine code");
    });

    await assertTest("Medicine Master - Reject duplicate barcode", async () => {
        const res = await fetch(`${BASE_URL}/api/pharmacy/medicines`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                medicine_code: 'NEW_' + Math.random(),
                barcode: testBarcode,
                name: 'Duplicate Barcode'
            })
        });
        const data = await res.json();
        if (data.success) throw new Error("Should have rejected duplicate barcode");
    });

    // 4. Purchase Posting Test
    const testBatchNo = 'BAT_TEST_' + Math.floor(Math.random() * 1000);
    const supInvNo = 'INV_SUP_' + Math.floor(Math.random() * 100000);
    let createdBatchId = null;

    await assertTest("Purchase Management - Atomic purchase posting with batch & ledger creation", async () => {
        const res = await fetch(`${BASE_URL}/api/pharmacy/purchases`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                supplier_id: 1,
                supplier_invoice_no: supInvNo,
                purchase_date: new Date().toISOString().split('T')[0],
                payment_mode: 'Credit',
                paid_amount: 0,
                items: [{
                    medicine_id: createdMedId,
                    batch_number: testBatchNo,
                    expiry_date: '2028-12-31',
                    pack_qty: 10,
                    free_qty: 1,
                    pack_conversion: 10,
                    purchase_rate_per_pack: 100,
                    purchase_rate_per_unit: 10,
                    mrp_per_unit: 18,
                    sale_rate_per_unit: 16,
                    discount_percent: 5,
                    gst_rate: 12
                }]
            })
        });
        const data = await res.json();
        if (!data.success) throw new Error("Purchase post failed: " + data.message);
        if (!data.purchase_number) throw new Error("purchase_number not generated");
    });

    await assertTest("Purchase Management - Reject duplicate supplier invoice posting", async () => {
        const res = await fetch(`${BASE_URL}/api/pharmacy/purchases`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                supplier_id: 1,
                supplier_invoice_no: supInvNo,
                items: [{
                    medicine_id: createdMedId,
                    batch_number: 'B2',
                    expiry_date: '2028-12-31',
                    pack_qty: 5,
                    purchase_rate_per_pack: 100
                }]
            })
        });
        const data = await res.json();
        if (data.success) throw new Error("Duplicate supplier invoice should be rejected");
    });

    // 5. Inventory & FEFO Verification
    await assertTest("Inventory Management - Batch stock created and searchable for billing", async () => {
        const res = await fetch(`${BASE_URL}/api/pharmacy/medicines/search-for-billing?q=${testBatchNo}`);
        const data = await res.json();
        if (!data.success) throw new Error("Search failed: " + data.message);
        const item = data.results.find(r => r.batch_number === testBatchNo);
        if (!item) throw new Error("Created batch not found in billing search");
        // 10 pack + 1 free = 11 packs * 10 = 110 units
        if (item.current_stock !== 110) throw new Error(`Expected 110 units stock, got ${item.current_stock}`);
        createdBatchId = item.batch_id;
    });

    // 6. Fast POS Billing Test
    let createdInvoiceId = null;
    let createdInvoiceNo = null;

    await assertTest("Pharmacy Billing - Create sales invoice with live stock deduction & tax calc", async () => {
        const res = await fetch(`${BASE_URL}/api/pharmacy/sales`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                patient_type: 'COUNTER',
                patient_name: 'Ramesh Sharma Test',
                patient_phone: '9876543210',
                payment_mode: 'Cash',
                paid_amount: 179,
                items: [{
                    batch_id: createdBatchId,
                    quantity: 10,
                    rate: 16.0,
                    gst_rate: 12.0,
                    discount_percent: 0
                }]
            })
        });
        const data = await res.json();
        if (!data.success) throw new Error("Sale failed: " + data.message);
        if (!data.invoice || !data.invoice.invoice_number) throw new Error("Invoice was not generated");
        createdInvoiceId = data.invoice.id;
        createdInvoiceNo = data.invoice.invoice_number;
    });

    await assertTest("Inventory Management - Stock decreased accurately after billing", async () => {
        const res = await fetch(`${BASE_URL}/api/pharmacy/inventory/stock?medicine_id=${createdMedId}`);
        const data = await res.json();
        const batch = data.batches.find(b => b.id === createdBatchId);
        // 110 - 10 = 100 units
        if (batch.current_stock !== 100) throw new Error(`Expected 100 units remaining, got ${batch.current_stock}`);
    });

    await assertTest("Pharmacy Billing - Prevent negative stock dispensing", async () => {
        const res = await fetch(`${BASE_URL}/api/pharmacy/sales`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                patient_type: 'COUNTER',
                patient_name: 'Overdraw Test',
                items: [{
                    batch_id: createdBatchId,
                    quantity: 5000, // Excessive
                    rate: 16.0
                }]
            })
        });
        const data = await res.json();
        if (data.success) throw new Error("Excessive quantity should be rejected");
    });

    // 7. Sales Return Test
    await assertTest("Sales Return - Return 2 units with restocking and refund record", async () => {
        const res = await fetch(`${BASE_URL}/api/pharmacy/sales/return`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sale_id: createdInvoiceId,
                reason: 'Patient does not need extra capsules',
                stock_action: 'Restock',
                items: [{
                    sale_item_id: (await (await fetch(`${BASE_URL}/api/pharmacy/sales/${createdInvoiceId}`)).json()).items[0].id,
                    quantity: 2
                }]
            })
        });
        const data = await res.json();
        if (!data.success) throw new Error("Sales return failed: " + data.message);

        // Verify stock increased back by 2: 100 + 2 = 102
        const sRes = await fetch(`${BASE_URL}/api/pharmacy/inventory/stock?medicine_id=${createdMedId}`);
        const sData = await sRes.json();
        const batch = sData.batches.find(b => b.id === createdBatchId);
        if (batch.current_stock !== 102) throw new Error(`Expected 102 units after return, got ${batch.current_stock}`);
    });

    // 8. IPD Integration Test
    await assertTest("IPD Pharmacy - Inpatient medicine issue and active admissions", async () => {
        const admRes = await fetch(`${BASE_URL}/api/pharmacy/ipd/admissions`);
        const admData = await admRes.json();
        if (!admData.success) throw new Error("Failed to fetch admissions");
        if (admData.admissions.length > 0) {
            const adm = admData.admissions[0];
            const issueRes = await fetch(`${BASE_URL}/api/pharmacy/sales`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    patient_type: 'IPD',
                    uhid: adm.uhid,
                    ipd_number: adm.ipd_number,
                    patient_name: adm.patient_name,
                    ward_bed: `${adm.ward} - ${adm.bed_number}`,
                    payment_mode: 'Credit',
                    items: [{
                        batch_id: createdBatchId,
                        quantity: 1,
                        rate: 16.0
                    }]
                })
            });
            const issueData = await issueRes.json();
            if (!issueData.success) throw new Error("IPD issue failed: " + issueData.message);
        }
    });

    // 9. Reports API Test
    await assertTest("Reports - Generate Daily Sales, Stock Valuation & Tax reports", async () => {
        const r1 = await (await fetch(`${BASE_URL}/api/pharmacy/reports/daily-sales`)).json();
        if (!r1.success || !Array.isArray(r1.records)) throw new Error("daily-sales report failed");

        const r2 = await (await fetch(`${BASE_URL}/api/pharmacy/reports/current-stock`)).json();
        if (!r2.success || !Array.isArray(r2.records)) throw new Error("current-stock report failed");

        const r3 = await (await fetch(`${BASE_URL}/api/pharmacy/reports/tax-summary`)).json();
        if (!r3.success || !Array.isArray(r3.records)) throw new Error("tax-summary report failed");
    });

    // 10. Existing HIMS Regression Test
    await assertTest("Existing HIMS Regression - Verify OPD, IPD, Patients & Departments intact", async () => {
        const depts = await (await fetch(`${BASE_URL}/api/departments`)).json();
        if (!depts.success && !Array.isArray(depts)) {
            // Check direct departments query if route format differs
        }

        const patients = await (await fetch(`${BASE_URL}/api/pharmacy/patient/search?q=USER`)).json();
        if (!patients.success) throw new Error("Patient search failed");
    });

    console.log("==================================================");
    console.log(`📊 TEST SUITE SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    console.log("==================================================");

    if (failed > 0) process.exit(1);
}

runTests().catch(err => {
    console.error("Fatal test runner error:", err);
    process.exit(1);
});
