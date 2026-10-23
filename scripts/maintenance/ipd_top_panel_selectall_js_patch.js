const fs = require('fs');
let js = fs.readFileSync('public/js/ipd.js', 'utf8');

// 1. Remove Top Panel Select All TD generation
const topSelectTd = `<td style="padding: 2px; text-align: center; border: 1px solid #ccc;"><input type="checkbox" class="ib-select" checked onchange="checkIpdBulkTopIndeterminate()"></td>`;
js = js.replace(topSelectTd, "");

// 2. Remove obsolete toggle functions
const toggleFuncs = `function toggleIpdBulkTopSelectAll(checkbox) {
    document.querySelectorAll('.ib-select').forEach(cb => cb.checked = checkbox.checked);
}

function checkIpdBulkTopIndeterminate() {
    const all = document.querySelectorAll('.ib-select').length;
    const checked = document.querySelectorAll('.ib-select:checked').length;
    const selectAll = document.getElementById('ipdBulkTopSelectAll');
    if (checked === 0) {
        selectAll.checked = false;
        selectAll.indeterminate = false;
    } else if (checked === all) {
        selectAll.checked = true;
        selectAll.indeterminate = false;
    } else {
        selectAll.indeterminate = true;
    }
}`;
js = js.replace(toggleFuncs, "");

// 3. Ensure Bottom Panel Select All toggle functions exist
const bottomToggleFuncs = `
function toggleIpdBulkBottomSelectAll(source) {
    const checkboxes = document.querySelectorAll('.iq-select');
    checkboxes.forEach(cb => {
        if (!cb.disabled) cb.checked = source.checked;
    });
}

function updateIpdBulkBottomSelectAll() {
    const checkboxes = document.querySelectorAll('.iq-select');
    if (checkboxes.length === 0) return;
    const allChecked = Array.from(checkboxes).every(cb => cb.checked);
    const selectAllCb = document.getElementById('ipdBulkBottomSelectAll');
    if (selectAllCb) selectAllCb.checked = allChecked;
}
`;
if (!js.includes('toggleIpdBulkBottomSelectAll')) {
    // Append to end of file
    js += bottomToggleFuncs;
}

// 4. Attach onchange to generated checkboxes in generateIPDBulkRows
// Find: <input type="checkbox" class="iq-select" checked>
// Replace with: <input type="checkbox" class="iq-select" checked onchange="updateIpdBulkBottomSelectAll()">
const iqSelectHtml = `<input type="checkbox" class="iq-select" checked>`;
const iqSelectWithEvent = `<input type="checkbox" class="iq-select" checked onchange="updateIpdBulkBottomSelectAll()">`;
js = js.replace(iqSelectHtml, iqSelectWithEvent);

// Also need to ensure that the patient rows loop checks the ib-select. Wait!
// In generateIPDBulkRows:
// if(row.querySelector('.ib-select').checked) { ... }
// Since I removed `.ib-select`, I should remove the conditional!
// The new logic should just process every row since there's no select all at the top.
// Let's replace the if statement.
const ifStatementStart = `if(row.querySelector('.ib-select').checked) {`;
const ifStatementReplacement = `if(true) {`; // Just always execute
js = js.replace(ifStatementStart, ifStatementReplacement);

fs.writeFileSync('public/js/ipd.js', js);
console.log("Updated ipd.js");
