let fetch = global.fetch || require('node-fetch');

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
    console.log("🧪 TESTING CANCELLED BILLS & SALES RETURN MODULES");
    console.log("==================================================");

    let passed = 0;
    let failed = 0;

    async function assertTest(name, fn) {
        try {
            await fn();
            console.log(`  ✅ PASS: ${name}`);
            passed++;
        } catch (e) {
            console.error(`  ❌ FAIL: ${name} ->`, e.message);
            failed++;
        }
    }

    // 1. Create a clean test sale to test cancellation on
    let testSaleForCancel = null;
    let testMedicineId = null;
    let testBatchId = null;
    let stockBeforeSale = 0;

    await assertTest("Setup: Find active stock and create test sale for cancellation", async () => {
        const stockRes = await (await fetch(`${BASE_URL}/api/pharmacy/inventory/stock?status=Active`)).json();
        if (!stockRes.success || !stockRes.batches || !stockRes.batches.length) {
            throw new Error("No active batches found in pharmacy inventory");
        }
        // Pick an active batch with current_stock >= 10
        let batch = stockRes.batches.find(b => b.current_stock >= 10);
        if (!batch) {
            batch = stockRes.batches[0];
            // Adjust stock if needed
            await fetch(`${BASE_URL}/api/pharmacy/inventory/adjust`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    batch_id: batch.id,
                    adjustment_type: 'INCREASE',
                    quantity: 50,
                    reason: 'Test Suite Stock Top-up',
                    username: 'admin'
                })
            });
            const refreshed = await (await fetch(`${BASE_URL}/api/pharmacy/inventory/stock?medicine_id=${batch.medicine_id}`)).json();
            batch = refreshed.batches.find(b => b.id === batch.id);
        }
        testMedicineId = batch.medicine_id;
        testBatchId = batch.id;
        stockBeforeSale = batch.current_stock;

        // Post sale of 5 units
        const saleRes = await (await fetch(`${BASE_URL}/api/pharmacy/sales`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                patient_name: 'Test Cancel Patient',
                patient_type: 'COUNTER',
                payment_mode: 'Cash',
                items: [{
                    medicine_id: batch.medicine_id,
                    batch_id: batch.id,
                    quantity: 5,
                    rate: batch.mrp,
                    mrp: batch.mrp,
                    discount_percent: 0,
                    gst_rate: 12
                }]
            })
        })).json();

        if (!saleRes.success) throw new Error("Failed to create sale: " + saleRes.message);
        testSaleForCancel = saleRes.invoice;
    });

    // 2. Search bill by invoice number
    await assertTest("Cancelled Bills: Search bill by Bill / Invoice Number", async () => {
        const res = await (await fetch(`${BASE_URL}/api/pharmacy/sales/${testSaleForCancel.invoice_number}`)).json();
        if (!res.success || !res.sale) throw new Error("Search by invoice_number failed");
        if (res.sale.invoice_number !== testSaleForCancel.invoice_number) throw new Error("Mismatched invoice number");
        if (!res.items || res.items.length !== 1) throw new Error("Expected 1 sale item");
    });

    // 3. Prevent cancellation without valid reason
    await assertTest("Cancelled Bills: Reject cancellation without reason", async () => {
        const res = await (await fetch(`${BASE_URL}/api/pharmacy/sales/${testSaleForCancel.id}/cancel`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason: '   ', username: 'TEST_ADMIN' })
        })).json();

        if (res.success) throw new Error("Cancellation without reason should be rejected");
    });

    // 4. Cancel bill with reason -> stock reversed, status 'Cancelled'
    await assertTest("Cancelled Bills: Successfully cancel bill and reverse stock", async () => {
        const res = await (await fetch(`${BASE_URL}/api/pharmacy/sales/${testSaleForCancel.invoice_number}/cancel`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason: 'Wrong patient billed by mistake', username: 'TEST_ADMIN' })
        })).json();

        if (!res.success) throw new Error("Failed to cancel bill: " + res.message);

        // Verify sale status
        const checkSale = await (await fetch(`${BASE_URL}/api/pharmacy/sales/${testSaleForCancel.id}`)).json();
        if (checkSale.sale.status !== 'Cancelled') throw new Error(`Expected status 'Cancelled', got '${checkSale.sale.status}'`);
        if (checkSale.sale.cancellation_reason !== 'Wrong patient billed by mistake') throw new Error("Cancellation reason mismatch");

        // Verify stock restored
        const stockAfter = await (await fetch(`${BASE_URL}/api/pharmacy/inventory/stock?medicine_id=${testMedicineId}`)).json();
        const batchAfter = stockAfter.batches.find(b => b.id === testBatchId);
        if (batchAfter.current_stock !== stockBeforeSale) {
            throw new Error(`Expected stock ${stockBeforeSale}, got ${batchAfter.current_stock}`);
        }
    });

    // 5. Prevent duplicate cancellation
    await assertTest("Cancelled Bills: Prevent duplicate cancellation of already cancelled bill", async () => {
        const res = await (await fetch(`${BASE_URL}/api/pharmacy/sales/${testSaleForCancel.id}/cancel`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason: 'Attempt duplicate cancel', username: 'TEST_ADMIN' })
        })).json();

        if (res.success) throw new Error("Duplicate cancellation should be rejected");
    });

    // 6. Cancelled Bills History list
    await assertTest("Cancelled Bills: Appears in cancelled bills query", async () => {
        const res = await (await fetch(`${BASE_URL}/api/pharmacy/sales?status=Cancelled&search=${testSaleForCancel.invoice_number}`)).json();
        if (!res.success) throw new Error("Failed to query cancelled bills");
        const found = res.sales.find(s => s.invoice_number === testSaleForCancel.invoice_number);
        if (!found) throw new Error("Cancelled bill not found in Cancelled status list");
    });

    // 7. Prevent returning a cancelled bill
    await assertTest("Sales Return: Reject return against a cancelled bill", async () => {
        const res = await (await fetch(`${BASE_URL}/api/pharmacy/sales/return`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sale_id: testSaleForCancel.id,
                reason: 'Patient return',
                items: [{ sale_item_id: 1, quantity: 1 }]
            })
        })).json();

        if (res.success) throw new Error("Should not allow returning a cancelled bill");
    });

    // 8. Create a separate bill for Sales Return test
    let testSaleForReturn = null;
    let saleItemForReturn = null;
    let initialStockForReturn = 0;

    await assertTest("Setup: Create new bill for partial and full return testing", async () => {
        const stockRes = await (await fetch(`${BASE_URL}/api/pharmacy/inventory/stock?medicine_id=${testMedicineId}`)).json();
        const batch = stockRes.batches.find(b => b.id === testBatchId);
        initialStockForReturn = batch.current_stock;

        const saleRes = await (await fetch(`${BASE_URL}/api/pharmacy/sales`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                patient_name: 'Test Return Patient',
                patient_type: 'COUNTER',
                payment_mode: 'Cash',
                items: [{
                    medicine_id: batch.medicine_id,
                    batch_id: batch.id,
                    quantity: 4,
                    rate: batch.mrp,
                    mrp: batch.mrp,
                    discount_percent: 0,
                    gst_rate: 12
                }]
            })
        })).json();

        if (!saleRes.success) throw new Error("Failed to create sale for return");
        testSaleForReturn = saleRes.invoice;

        const detailRes = await (await fetch(`${BASE_URL}/api/pharmacy/sales/${testSaleForReturn.id}`)).json();
        saleItemForReturn = detailRes.items[0];
    });

    // 9. Process partial sales return (2 of 4 units)
    let returnNumber1 = null;
    await assertTest("Sales Return: Process partial return (2 of 4 units) with credit note", async () => {
        const res = await (await fetch(`${BASE_URL}/api/pharmacy/sales/return`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sale_id: testSaleForReturn.invoice_number,
                reason: 'Patient dose adjusted by physician',
                stock_action: 'Restock',
                refund_mode: 'Credit Note',
                username: 'TEST_PHARMACIST',
                items: [{
                    sale_item_id: saleItemForReturn.id,
                    quantity: 2
                }]
            })
        })).json();

        if (!res.success) throw new Error("Partial return failed: " + res.message);
        returnNumber1 = res.return_number;

        // Verify remaining returnable is now 2
        const updatedBill = await (await fetch(`${BASE_URL}/api/pharmacy/sales/${testSaleForReturn.id}`)).json();
        const updatedItem = updatedBill.items[0];
        if (updatedItem.returned_qty !== 2) throw new Error(`Expected returned_qty=2, got ${updatedItem.returned_qty}`);
    });

    // 10. Prevent returning more than remaining returnable quantity
    await assertTest("Sales Return: Prevent exceeding remaining returnable quantity", async () => {
        const res = await (await fetch(`${BASE_URL}/api/pharmacy/sales/return`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sale_id: testSaleForReturn.id,
                reason: 'Excessive return attempt',
                items: [{
                    sale_item_id: saleItemForReturn.id,
                    quantity: 3 // Only 2 remaining!
                }]
            })
        })).json();

        if (res.success) throw new Error("Excessive return quantity should be rejected");
    });

    // 11. Query sales returns list and detail
    await assertTest("Sales Return: Retrieve return list and single return detail", async () => {
        const listRes = await (await fetch(`${BASE_URL}/api/pharmacy/sales/returns?search=${encodeURIComponent(returnNumber1)}`)).json();
        if (!listRes.success || !listRes.returns.length) throw new Error("Return record not found in list");
        if (listRes.returns[0].return_number !== returnNumber1) throw new Error("Return number mismatch in list");

        const detailRes = await (await fetch(`${BASE_URL}/api/pharmacy/sales/returns/${encodeURIComponent(returnNumber1)}`)).json();
        if (!detailRes.success || !detailRes.return_record) throw new Error("Failed to fetch return detail");
        if (detailRes.items.length !== 1) throw new Error("Expected 1 return item in detail");
        if (detailRes.return_record.refund_mode !== 'Credit Note') throw new Error("Refund mode mismatch");
    });

    console.log("==================================================");
    console.log(`📊 SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    console.log("==================================================");

    if (failed > 0) process.exit(1);
}

runTests().catch(err => {
    console.error("Test runner error:", err);
    process.exit(1);
});
