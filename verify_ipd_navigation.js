const fs = require('fs');

const html = fs.readFileSync('public/ipd.html', 'utf8').replace(/\r\n/g, '\n');

console.log("================================================================================");
console.log("VERIFYING IPD NAVIGATION HIERARCHY & DROPDOWN ORDER");
console.log("================================================================================\n");

// 1. Extract Top Menu
const topMenuStart = html.indexOf('<div class="top-menu">');
const topMenuEnd = html.indexOf('<!-- Workspace -->');
if (topMenuStart === -1 || topMenuEnd === -1) {
    console.error("FAIL: Top menu block could not be extracted");
    process.exit(1);
}

const topMenu = html.substring(topMenuStart, topMenuEnd);

// 2. Check Patient Registration dropdown content
const dropdownStart = topMenu.indexOf('<div class="dropdown-content">');
const dropdownEnd = topMenu.indexOf('</div>\n        </div>', dropdownStart);
const dropdownHtml = topMenu.substring(dropdownStart, dropdownEnd + 6);

const regex = /<div[^>]*>([^<]+)<\/div>/g;
const items = [];
let match;
while ((match = regex.exec(dropdownHtml)) !== null) {
    items.push(match[1].trim());
}

console.log("Patient Registration Dropdown Items in HTML Order:");
items.forEach((item, idx) => console.log(`  ${idx + 1}. ${item}`));

const expectedOrder = [
    'New Registration',
    'Edit Registration',
    'Dept Transfer',
    'Discharge',
    'Discharge Advice'
];

let orderMatches = (items.length === expectedOrder.length);
if (orderMatches) {
    for (let i = 0; i < expectedOrder.length; i++) {
        if (items[i] !== expectedOrder[i]) {
            orderMatches = false;
            break;
        }
    }
}

console.log("\nDropdown Order Match:", orderMatches ? "PERFECT (Exact Match)" : "MISMATCH");

// 3. Verify Discharge Advice does not appear anywhere else in the top menu
const topMenuWithoutDropdown = topMenu.substring(0, dropdownStart) + topMenu.substring(dropdownEnd);
const appearsElsewhereInHeader = topMenuWithoutDropdown.toLowerCase().includes('discharge advice');

console.log("Main header contains duplicate Discharge Advice button:", appearsElsewhereInHeader ? "YES (Error)" : "NO (Clean)");

// 4. Verify Discharge item onclick
const dischargeItemOnclick = dropdownHtml.includes("openWindow('dischargeWindow')");
console.log("Discharge item invokes openWindow('dischargeWindow'):", dischargeItemOnclick ? "YES (Working)" : "NO (Missing)");

// 5. Verify Discharge Advice onclick
const daItemOnclick = dropdownHtml.includes("openWindow('dischargeAdviceWindow'); loadDischargeAdviceList();");
console.log("Discharge Advice item invokes openWindow('dischargeAdviceWindow'); loadDischargeAdviceList();:", daItemOnclick ? "YES (Working)" : "NO (Missing)");

// 6. Check windows exist in ipd.html
const hasDischargeWindow = html.includes('id="dischargeWindow"');
const hasDischargeAdviceWindow = html.includes('id="dischargeAdviceWindow"');
console.log("Modal #dischargeWindow exists:", hasDischargeWindow ? "YES" : "NO");
console.log("Modal #dischargeAdviceWindow exists:", hasDischargeAdviceWindow ? "YES" : "NO");

const pass = orderMatches && !appearsElsewhereInHeader && dischargeItemOnclick && daItemOnclick && hasDischargeWindow && hasDischargeAdviceWindow;

console.log("\n================================================================================");
console.log("NAVIGATION AUDIT RESULT:", pass ? "ALL VERIFICATIONS PASSED (100%)" : "FAILED");
console.log("================================================================================\n");

if (!pass) process.exit(1);
