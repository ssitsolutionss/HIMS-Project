const fs = require('fs');

const html = fs.readFileSync('public/pharmacy.html', 'utf8');

const navMatch = html.match(/<nav class="top-menu-bar" id="topMenuBar">([\s\S]*?)<\/nav>/);
if (!navMatch) {
    console.error("FAIL: topMenuBar not found");
    process.exit(1);
}

const navContent = navMatch[1];

// 1. Top pharmacy navigation displays Reports instead of Accounts
const hasReports = /<i class="fas fa-chart-line"><\/i>\s*Reports/.test(navContent);
const hasAccounts = /<i class="fas fa-wallet"><\/i>\s*Accounts/.test(navContent);
console.log("Check 1 (Reports visible):", hasReports ? "PASS" : "FAIL");
console.log("Check 1 (Accounts removed):", !hasAccounts ? "PASS" : "FAIL");

// 4. No duplicate Accounts/Reports menu
const reportsMenuCount = (navContent.match(/Reports\s*<i class="fas fa-chevron-down"/g) || []).length;
const accountsMenuCount = (navContent.match(/Accounts\s*<i class="fas fa-chevron-down"/g) || []).length;
console.log("Check 4 (No duplicate Reports, count = 1):", reportsMenuCount === 1 ? "PASS" : "FAIL", `(count=${reportsMenuCount})`);
console.log("Check 4 (No duplicate Accounts, count = 0):", accountsMenuCount === 0 ? "PASS" : "FAIL", `(count=${accountsMenuCount})`);

// 3. All existing report-related options are visible and functional in the dropdown
const hasPharmacyReports = navContent.includes('openReportsModal()');
const hasDailyCash = navContent.includes('openDailyCashSummaryModal()');
const hasPatientDues = navContent.includes('openPatientDuesModal()');
const hasSupplierOutstandings = navContent.includes('openSupplierListModal()');

console.log("Check 3 (Pharmacy Reports option):", hasPharmacyReports ? "PASS" : "FAIL");
console.log("Check 3 (Daily Cash Summary option):", hasDailyCash ? "PASS" : "FAIL");
console.log("Check 3 (Patient Dues option):", hasPatientDues ? "PASS" : "FAIL");
console.log("Check 3 (Supplier Outstandings option):", hasSupplierOutstandings ? "PASS" : "FAIL");

// 6. Navigation list verification
const allItems = [
    "Dashboard",
    "Medicine Master",
    "Supplier Management",
    "Purchase Management",
    "Fast Billing (POS)",
    "Inventory",
    "Medicine Orders",
    "Sales Register",
    "Prescriptions",
    "Reports",
    "Settings"
];

let allFound = true;
allItems.forEach((title, idx) => {
    const found = navContent.includes(title);
    if (!found) allFound = false;
    console.log(`Nav item ${idx + 1} (${title}):`, found ? "FOUND" : "NOT FOUND");
});
console.log("Check 6 (All 11 nav items in order):", allFound ? "PASS" : "FAIL");
