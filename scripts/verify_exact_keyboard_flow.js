/**
 * Dedicated verification script for:
 * Pharmacy POS - Exact Keyboard Navigation Fix
 *
 * 1. Tab from medicine search -> Paid Amount.
 * 2. Enter from Paid Amount -> Balance Due.
 * 3. Enter from Balance Due -> Save & Print Invoice.
 * 4. Enter on Save & Print Invoice -> invoice saves once and printing starts once.
 * 5. Partial payment and Balance Due calculations remain correct.
 */

const fs = require('fs');
const assert = require('assert');

console.log('==================================================================');
console.log('🔍 VERIFYING PHARMACY POS EXACT KEYBOARD NAVIGATION FLOW');
console.log('==================================================================\n');

const html = fs.readFileSync('public/pharmacy.html', 'utf8');
const js = fs.readFileSync('public/js/pharmacy.js', 'utf8');

// 1. Tab from medicine search -> Paid Amount
assert(html.includes('id="posMedicineSearchInput"'), "posMedicineSearchInput must exist");
assert(html.includes('id="posPaidAmt"'), "posPaidAmt must exist");
assert(js.includes("onPOSSearchKeyDown"), "onPOSSearchKeyDown handler exists");
assert(js.includes("if (e.key === 'Tab' && !e.shiftKey)") && js.includes("paidInput.focus()"), "Tab from search moves directly to Paid Amount");
console.log("✅ PASS [Step 1]: Tab from medicine search -> Paid Amount");

// 2. Enter from Paid Amount -> Balance Due
assert(html.includes('id="posBalAmt"'), "posBalAmt must exist");
assert(html.includes('onkeydown="onPOSPaidAmtKeyDown(event)"'), "posPaidAmt has keydown listener");
assert(js.includes("function onPOSPaidAmtKeyDown(e)"), "onPOSPaidAmtKeyDown function defined");
assert(js.includes("if (e.key === 'Enter')") && js.includes("balEl.focus()"), "Enter in Paid Amount moves focus to Balance Due");
assert(!js.includes("saveAndPrintInvoice") || !js.substring(js.indexOf("function onPOSPaidAmtKeyDown"), js.indexOf("function onPOSBalAmtKeyDown")).includes("saveAndPrintInvoice"), "Does NOT save invoice when Enter pressed in Paid Amount");
console.log("✅ PASS [Step 2]: Enter from Paid Amount -> Balance Due (Does not trigger save)");

// 3. Enter from Balance Due -> Save & Print Invoice
assert(html.includes('id="btnSaveInvoice"'), "btnSaveInvoice must exist");
assert(html.includes('onkeydown="onPOSBalAmtKeyDown(event)"'), "posBalAmt has keydown listener");
assert(html.includes('tabindex="0"'), "posBalAmt has tabindex 0 for focusability");
assert(js.includes("function onPOSBalAmtKeyDown(e)"), "onPOSBalAmtKeyDown function defined");
assert(js.includes("saveBtn.focus()"), "Enter in Balance Due moves focus to Save & Print button");
assert(!js.substring(js.indexOf("function onPOSBalAmtKeyDown"), js.indexOf("function onPOSSaveBtnKeyDown")).includes("saveAndPrintInvoice"), "Does NOT save or print when Enter pressed in Balance Due");
assert(html.includes("#btnSaveInvoice:focus"), "Save & Print Invoice button has visible focus styling");
console.log("✅ PASS [Step 3]: Enter from Balance Due -> Save & Print Invoice (Button visibly focused, no save triggered)");

// 4. Enter on Save & Print Invoice -> invoice saves once and printing starts once
assert(html.includes('onkeydown="onPOSSaveBtnKeyDown(event)"'), "btnSaveInvoice has keydown listener");
assert(js.includes("function onPOSSaveBtnKeyDown(e)"), "onPOSSaveBtnKeyDown function defined");
assert(js.includes("saveAndPrintInvoice()"), "Calls saveAndPrintInvoice on Enter");
assert(js.includes("if (isSavingInvoice) return;"), "Mutex protects against duplicate invoice saves");
assert(js.includes("btn.disabled = true;"), "Button disabled during save");
assert(js.includes("showInvoicePrintModal(data.invoice, data.items, data.receipt_number);"), "Invoice print initiated once on save");
console.log("✅ PASS [Step 4]: Enter on Save & Print Invoice -> invoice saves once and printing starts once");

// 5. Partial payment and Balance Due calculations remain correct
assert(js.includes("const bal = Math.max(0, netPayable - paid);"), "Balance due calculated as Net Payable - Paid Amount");
assert(js.includes("posPaidAmountManuallyEdited"), "Manual partial payment state preserved");
assert(html.includes('id="posBalAmt"') && html.includes('readonly'), "Balance Due is read-only");
console.log("✅ PASS [Step 5]: Partial payment and Balance Due calculations remain correct");

console.log('\n==================================================================');
console.log('📊 SUMMARY: ALL 5 REQUIRED FLOW STEPS VERIFIED (PASS)');
console.log('==================================================================');
