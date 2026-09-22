const fs = require('fs');
let html = fs.readFileSync('public/ipd.html', 'utf8');

// 1. Remove Top Panel Select All
const topSelectAll = `<th style="padding: 5px; text-align: center; border: 1px solid #ccc; width: 80px;">Select All<br><input type="checkbox" id="ipdBulkTopSelectAll" checked onchange="toggleIpdBulkTopSelectAll(this)"></th>`;
html = html.replace(topSelectAll, "");

// 2. Add Bottom Panel Select All
const bottomEmptyTh = `<th style="padding: 5px; text-align: center; border: 1px solid #ccc; width: 80px;"></th>`;
const bottomSelectAll = `<th style="padding: 5px; text-align: center; border: 1px solid #ccc; width: 80px;">Select All<br><input type="checkbox" id="ipdBulkBottomSelectAll" onchange="toggleIpdBulkBottomSelectAll(this)"></th>`;
if (html.includes(bottomEmptyTh)) {
    html = html.replace(bottomEmptyTh, bottomSelectAll);
} else {
    console.log("Could not find bottom empty th");
}

// 3. Rename Diag and Inv headers (Diag. ~` -> Diag. ✓)
html = html.replace(/Diag\.[^<]+<\/th>/, 'Diag. ✓</th>');
html = html.replace(/Inv\.[^<]+<\/th>/, 'Inv. ✓</th>');

// 4. Layout fixes for #ipdBulkEntryWindow
const oldWindowStyle = `id="ipdBulkEntryWindow" class="modal-overlay" style="display:none; background: #eef5fb; padding: 0; z-index: 2000; position: absolute; top: 0; left: 0; width: 100%; height: 100%;"`;
const newWindowStyle = `id="ipdBulkEntryWindow" style="display:none; background: #eef5fb; padding: 0; z-index: 1000; position: absolute; top: 0; left: 0; right: 0; bottom: 0; width: 100%; height: 100%;"`;
if (html.includes(oldWindowStyle)) {
    html = html.replace(oldWindowStyle, newWindowStyle);
} else {
    console.log("Could not find old window style");
}

fs.writeFileSync('public/ipd.html', html);
console.log("Updated ipd.html");
