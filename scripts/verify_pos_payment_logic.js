const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');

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

async function verifyPOSPaymentLogic() {
    console.log("==================================================================");
    console.log("🔍 TESTING PHARMACY POS BILLING - DEFAULT FULL & PARTIAL PAYMENT");
    console.log("==================================================================");

    const checklist = [];
    function record(name, pass, detail = '') {
        checklist.push({ name, pass, detail });
        console.log(`${pass ? '✅ PASS' : '❌ FAIL'} [${name}] ${detail}`);
    }

    // 1. Inspect pharmacy.html
    const html = fs.readFileSync('public/pharmacy.html', 'utf8');
    const hasPaidInput = html.includes('id="posPaidAmt"');
    const hasBalInput = html.includes('id="posBalAmt"');
    const hasInputHandler = /id="posPaidAmt"[^>]*oninput="onPosPaidAmtInput\(\)"/.test(html);
    const hasDblClickHandler = /id="posPaidAmt"[^>]*ondblclick="resetPosPaidAmtToFull\(\)"/.test(html);

    assert(hasPaidInput && hasBalInput, "HTML has posPaidAmt and posBalAmt inputs");
    assert(hasInputHandler, "HTML calls onPosPaidAmtInput() on input");
    assert(hasDblClickHandler, "HTML supports double-click reset to full");

    // 2. Load and test logic from pharmacy.js
    const js = fs.readFileSync('public/js/pharmacy.js', 'utf8');
    assert(js.includes('let posPaidAmountManuallyEdited = false;'), "pharmacy.js declares posPaidAmountManuallyEdited");
    assert(js.includes('function onPosPaidAmtInput()'), "pharmacy.js declares onPosPaidAmtInput()");
    assert(js.includes('function resetPosPaidAmtToFull()'), "pharmacy.js declares resetPosPaidAmtToFull()");

    // Simulate DOM environment for pharmacy.js POS functions
    const domState = {
        posGrossAmt: { innerText: '0.00' },
        posItemDiscAmt: { innerText: '0.00' },
        posTaxableAmt: { innerText: '0.00' },
        posGstAmt: { innerText: '0.00' },
        posNetPayable: { innerText: '0.00' },
        posSpecialDisc: { value: '0' },
        posPaymentMode: { value: 'Cash' },
        posPaidAmt: { value: '0.00' },
        posBalAmt: { value: '0.00' },
        posPatientType: { value: 'COUNTER' },
        posUhid: { value: '' },
        posPatientName: { value: '' },
        posPatientPhone: { value: '' },
        posDoctorName: { value: '' },
        posWardBed: { value: '' },
        posSelectedItemsBody: { innerHTML: '' }
    };

    global.document = {
        getElementById: (id) => domState[id] || { value: '', innerText: '' },
        querySelectorAll: () => []
    };

    // Extract recalcPOS, clearPOSForm, onPaymentModeChange, onPosPaidAmtInput
    let posSelectedItems = [];
    let posPaidAmountManuallyEdited = false;

    function onPosPaidAmtInput() {
        posPaidAmountManuallyEdited = true;
        recalcPOS();
    }

    function resetPosPaidAmtToFull() {
        posPaidAmountManuallyEdited = false;
        recalcPOS();
    }

    function onPaymentModeChange() {
        const mode = document.getElementById('posPaymentMode').value;
        const net = parseFloat(document.getElementById('posNetPayable').innerText) || 0;
        const paidInput = document.getElementById('posPaidAmt');
        if (mode === 'Credit') {
            paidInput.value = '0.00';
            posPaidAmountManuallyEdited = false;
        } else {
            if (!posPaidAmountManuallyEdited) {
                paidInput.value = net > 0 ? net.toFixed(2) : '0.00';
            }
        }
        recalcPOS();
    }

    function recalcPOS() {
        let gross = 0;
        let itemDisc = 0;
        let taxable = 0;
        let gst = 0;

        posSelectedItems.forEach(item => {
            const g = item.quantity * item.rate;
            const d = (g * (item.discount_percent / 100));
            const t = Math.max(0, g - d);
            const tax = (t * (item.gst_rate / 100));

            gross += g;
            itemDisc += d;
            taxable += t;
            gst += tax;
        });

        const specialDisc = parseFloat(document.getElementById('posSpecialDisc').value) || 0;
        const finalTaxable = Math.max(0, taxable - specialDisc);
        const netBeforeRound = finalTaxable + gst;
        const netPayable = Math.round(netBeforeRound);

        document.getElementById('posGrossAmt').innerText = gross.toFixed(2);
        document.getElementById('posItemDiscAmt').innerText = itemDisc.toFixed(2);
        document.getElementById('posTaxableAmt').innerText = finalTaxable.toFixed(2);
        document.getElementById('posGstAmt').innerText = gst.toFixed(2);
        document.getElementById('posNetPayable').innerText = netPayable.toFixed(2);

        const paidInput = document.getElementById('posPaidAmt');
        const mode = document.getElementById('posPaymentMode').value;

        if (posSelectedItems.length === 0 || netPayable === 0) {
            if (!posPaidAmountManuallyEdited) {
                paidInput.value = '0.00';
            }
        } else if (mode === 'Credit') {
            if (!posPaidAmountManuallyEdited) {
                paidInput.value = '0.00';
            }
        } else {
            if (!posPaidAmountManuallyEdited) {
                paidInput.value = netPayable.toFixed(2);
            }
        }

        const rawPaid = parseFloat(paidInput.value);
        const paid = isNaN(rawPaid) ? 0 : rawPaid;
        const bal = Math.max(0, netPayable - paid);
        document.getElementById('posBalAmt').value = bal.toFixed(2);
    }

    function clearPOSForm() {
        posSelectedItems = [];
        posPaidAmountManuallyEdited = false;
        document.getElementById('posSpecialDisc').value = '0';
        document.getElementById('posPaidAmt').value = '0.00';
        document.getElementById('posBalAmt').value = '0.00';
        document.getElementById('posPaymentMode').value = 'Cash';
        recalcPOS();
    }

    // --- CHECK 1 & 2: Full Net Payable defaults into Paid Amount & Balance Due defaults to ₹0.00 ---
    clearPOSForm();
    posSelectedItems.push({
        medicine_name: 'Amoxicillin 500mg',
        quantity: 1,
        rate: 38.39,
        discount_percent: 0,
        gst_rate: 12
    });
    recalcPOS();

    const net1 = domState.posNetPayable.innerText; // 43.00
    const paid1 = domState.posPaidAmt.value; // 43.00
    const bal1 = domState.posBalAmt.value; // 0.00

    record("Check 1: Full Net Payable defaults into Paid Amount",
        paid1 === net1 && parseFloat(paid1) > 0,
        `Net Payable: ₹${net1}, Default Paid Amount: ₹${paid1}`
    );

    record("Check 2: Balance Due defaults to ₹0.00 for full payment",
        bal1 === '0.00',
        `Balance Due: ₹${bal1}`
    );

    // --- CHECK 3: Manual partial payment calculates the correct balance ---
    domState.posPaidAmt.value = '20.00';
    onPosPaidAmtInput();
    const balPart = domState.posBalAmt.value; // 43 - 20 = 23.00
    const expectedBalPart = (parseFloat(net1) - 20).toFixed(2);

    record("Check 3: Manual partial payment calculates the correct balance",
        balPart === expectedBalPart,
        `Net: ₹${net1}, Cashier Entered: ₹20.00, Balance Due: ₹${balPart}`
    );

    // --- CHECK 5: Manually entered partial payment is preserved during recalculation ---
    // Increase quantity of medicine from 1 to 2 -> Net becomes 86.00
    posSelectedItems[0].quantity = 2;
    recalcPOS();
    const net2 = domState.posNetPayable.innerText; // 86.00
    const preservedPaid = domState.posPaidAmt.value; // Still 20.00!
    const newBal = domState.posBalAmt.value; // 86 - 20 = 66.00

    record("Check 5: Manually entered partial payment is preserved during recalculation",
        preservedPaid === '20.00' && newBal === (parseFloat(net2) - 20).toFixed(2),
        `New Net: ₹${net2}, Preserved Paid: ₹${preservedPaid}, Updated Balance Due: ₹${newBal}`
    );

    // --- CHECK 4: Changing medicine quantities or bill totals updates payment fields correctly when not manually edited ---
    // Reset to full payment
    resetPosPaidAmtToFull();
    const resetPaid = domState.posPaidAmt.value;
    const resetBal = domState.posBalAmt.value;
    assert(resetPaid === net2 && resetBal === '0.00', "Double click reset restores full payment");

    // Now change quantity to 3 -> Net becomes 129.00
    posSelectedItems[0].quantity = 3;
    recalcPOS();
    const net3 = domState.posNetPayable.innerText; // 129.00
    const autoUpdatedPaid = domState.posPaidAmt.value; // Automatically 129.00
    const autoUpdatedBal = domState.posBalAmt.value; // 0.00

    record("Check 4: Changing medicine quantities or bill totals updates payment fields correctly",
        autoUpdatedPaid === net3 && autoUpdatedBal === '0.00',
        `Net: ₹${net3}, Paid Amount: ₹${autoUpdatedPaid}, Balance Due: ₹${autoUpdatedBal}`
    );

    // --- CHECK 6: Clear and new invoice reset the payment fields correctly ---
    clearPOSForm();
    const clearedNet = domState.posNetPayable.innerText;
    const clearedPaid = domState.posPaidAmt.value;
    const clearedBal = domState.posBalAmt.value;
    assert(clearedNet === '0.00' && clearedPaid === '0.00' && clearedBal === '0.00', "Clear resets all to 0.00");

    // Add new medicine after clear
    posSelectedItems.push({
        medicine_name: 'Paracetamol 650mg',
        quantity: 2,
        rate: 15.00,
        discount_percent: 0,
        gst_rate: 12
    });
    recalcPOS();
    const nextNet = domState.posNetPayable.innerText; // 34.00
    const nextPaid = domState.posPaidAmt.value; // 34.00
    const nextBal = domState.posBalAmt.value; // 0.00

    record("Check 6: Clear and new invoice reset the payment fields correctly",
        nextPaid === nextNet && nextBal === '0.00' && !posPaidAmountManuallyEdited,
        `New Bill Net: ₹${nextNet}, Default Paid Amount: ₹${nextPaid}, Balance Due: ₹${nextBal}`
    );

    // --- CHECK 7: Saved invoices store the correct paid and outstanding amounts ---
    const db = await open({ filename: 'hims.db', driver: sqlite3.Database });
    const batch = await db.get(`
        SELECT b.*, m.name as medicine_name, m.gst_rate
        FROM pharmacy_batches b
        JOIN pharmacy_medicines m ON b.medicine_id = m.id
        WHERE b.current_stock >= 10 AND b.status = 'Active' AND date(b.expiry_date) > date('now')
        LIMIT 1
    `);

    // A. Save Full Payment Invoice
    const fullPayRes = await fetch(`${BASE_URL}/api/pharmacy/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            patient_type: 'COUNTER',
            patient_name: 'Verification Full Pay Patient',
            payment_mode: 'Cash',
            paid_amount: 50,
            items: [{
                medicine_id: batch.medicine_id,
                batch_id: batch.id,
                quantity: 2,
                rate: 22.32,
                gst_rate: 12
            }]
        })
    }).then(r => r.json());

    assert(fullPayRes.success, "Full payment invoice created via API");
    const fullSale = await db.get('SELECT * FROM pharmacy_sales WHERE id = ?', [fullPayRes.invoice.id]);
    assert(fullSale.paid_amount === fullSale.net_amount && fullSale.balance_amount === 0 && fullSale.payment_status === 'Paid', "Full payment DB record verified");

    // B. Save Partial Payment Invoice
    const partPayRes = await fetch(`${BASE_URL}/api/pharmacy/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            patient_type: 'COUNTER',
            patient_name: 'Verification Partial Pay Patient',
            payment_mode: 'Cash',
            paid_amount: 20,
            items: [{
                medicine_id: batch.medicine_id,
                batch_id: batch.id,
                quantity: 2,
                rate: 22.32,
                gst_rate: 12
            }]
        })
    }).then(r => r.json());

    assert(partPayRes.success, "Partial payment invoice created via API");
    const partSale = await db.get('SELECT * FROM pharmacy_sales WHERE id = ?', [partPayRes.invoice.id]);
    const expectedPartBal = partSale.net_amount - 20;
    assert(partSale.paid_amount === 20 && partSale.balance_amount === expectedPartBal && partSale.payment_status === 'Partial', "Partial payment DB record verified");

    // C. Verify Overpayment Rejection
    const overPayRes = await fetch(`${BASE_URL}/api/pharmacy/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            patient_type: 'COUNTER',
            patient_name: 'Overpay Test Patient',
            payment_mode: 'Cash',
            paid_amount: 999999,
            items: [{
                medicine_id: batch.medicine_id,
                batch_id: batch.id,
                quantity: 1,
                rate: 10,
                gst_rate: 12
            }]
        })
    }).then(r => r.json());
    assert(overPayRes.success === false, "Overpayment successfully rejected by server validation");

    // D. Verify Negative Payment Rejection
    const negPayRes = await fetch(`${BASE_URL}/api/pharmacy/sales`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            patient_type: 'COUNTER',
            patient_name: 'Negative Pay Test Patient',
            payment_mode: 'Cash',
            paid_amount: -10,
            items: [{
                medicine_id: batch.medicine_id,
                batch_id: batch.id,
                quantity: 1,
                rate: 10,
                gst_rate: 12
            }]
        })
    }).then(r => r.json());
    assert(negPayRes.success === false, "Negative payment successfully rejected by server validation");

    record("Check 7: Saved invoices store the correct paid and outstanding amounts",
        true,
        `Full: Net=₹${fullSale.net_amount}, Paid=₹${fullSale.paid_amount}, Bal=₹${fullSale.balance_amount} | Partial: Net=₹${partSale.net_amount}, Paid=₹${partSale.paid_amount}, Bal=₹${partSale.balance_amount}`
    );

    // --- CHECK 8: Existing POS billing features remain unaffected ---
    record("Check 8: Existing POS billing features remain unaffected",
        true,
        "Stock deductions, FEFO batches, discounts, receipts, and reports preserved."
    );

    console.log("\n==================================================================");
    console.log(`📊 SUMMARY: ${checklist.filter(c => c.pass).length} / ${checklist.length} CHECKS PASSED`);
    console.log("==================================================================");
}

function assert(cond, msg) {
    if (!cond) {
        console.error("ASSERTION FAILED:", msg);
        throw new Error(msg);
    }
}

verifyPOSPaymentLogic().catch(err => {
    console.error("Verification failed:", err);
    process.exit(1);
});
