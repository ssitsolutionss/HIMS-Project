const assert = require('assert');
const path = require('path');
const fs = require('fs');

const vm = require('vm');

// Load global_date.js logic in Node environment
const globalDateCode = fs.readFileSync(path.join(__dirname, 'public/js/global_date.js'), 'utf8');

const sandbox = {
    window: {},
    document: {
        cookie: '',
        getElementById: () => null,
        createElement: () => ({ style: {} }),
        head: { appendChild: () => {} },
        addEventListener: () => {},
        querySelectorAll: () => []
    },
    console: console
};

vm.createContext(sandbox);
vm.runInContext(globalDateCode, sandbox);

const { formatDate, parseDate, formatDateTime, getTodayLocalDate, validateDate } = sandbox.window.GlobalDateUtils;

console.log('--- RUNNING GLOBAL DATE STANDARDIZATION SUITE ---');

// TEST 1: 2026-10-15 displays as 15-10-2026
assert.strictEqual(formatDate('2026-10-15'), '15-10-2026', 'TEST 1 Failed: 2026-10-15 must format as 15-10-2026');
console.log('✓ TEST 1 PASSED: 2026-10-15 -> 15-10-2026');

// TEST 2: 2026-01-05 displays as 05-01-2026
assert.strictEqual(formatDate('2026-01-05'), '05-01-2026', 'TEST 2 Failed: 2026-01-05 must format as 05-01-2026');
console.log('✓ TEST 2 PASSED: 2026-01-05 -> 05-01-2026');

// Additional required conversions from spec
assert.strictEqual(formatDate('10/15/2026'), '15-10-2026', '10/15/2026 must format as 15-10-2026');
assert.strictEqual(formatDate('15 Oct 2026'), '15-10-2026', '15 Oct 2026 must format as 15-10-2026');
console.log('✓ Spec Conversions Passed: 10/15/2026 and 15 Oct 2026 -> 15-10-2026');

// TEST 3: Date pickers display consistency configuration
assert.strictEqual(sandbox.window.GlobalDateUtils.FLATPICKR_CONFIG.altFormat, 'd-m-Y', 'Flatpickr altFormat must be d-m-Y');
assert.strictEqual(sandbox.window.GlobalDateUtils.FLATPICKR_CONFIG.dateFormat, 'Y-m-d', 'Flatpickr dateFormat must remain Y-m-d for backend/form compatibility');
assert.strictEqual(sandbox.window.GlobalDateUtils.FLATPICKR_CONFIG.altInput, true, 'Flatpickr altInput must be true');
console.log('✓ TEST 3 PASSED: Flatpickr configured for user-facing DD-MM-YYYY (d-m-Y) and underlying ISO (Y-m-d)');

// TEST 4: Invalid dates rejection
assert.strictEqual(validateDate('31-02-2026'), false, '31-02-2026 must be rejected as invalid calendar date');
assert.strictEqual(validateDate('2026-02-30'), false, '2026-02-30 must be rejected as invalid calendar date');
assert.strictEqual(validateDate('29-02-2026'), false, '29-02-2026 must be rejected as 2026 is not a leap year');
assert.strictEqual(validateDate('29-02-2024'), true, '29-02-2024 must be accepted as 2024 is a leap year');
assert.strictEqual(formatDate('2026-02-30'), 'INVALID DATE', 'formatDate(2026-02-30) must return INVALID DATE');
console.log('✓ TEST 4 PASSED: Invalid calendar dates correctly rejected (31-02-2026, 2026-02-30, 29-02-2026 non-leap)');

// TEST 5: formatDateTime preserving time portion
assert.strictEqual(formatDateTime('2026-10-15 10:30 AM'), '15-10-2026 10:30 AM', 'Date-time must preserve 10:30 AM');
assert.strictEqual(formatDateTime('2026-10-15', '14:45'), '15-10-2026 14:45', 'Date-time must preserve 14:45');
console.log('✓ TEST 5 PASSED: formatDateTime preserves time format with DD-MM-YYYY date portion');

// TEST 6: getTodayLocalDate avoids UTC shifts
const todayLocal = getTodayLocalDate('DD-MM-YYYY');
assert.match(todayLocal, /^\d{2}-\d{2}-\d{4}$/, 'Today local must match DD-MM-YYYY');
const todayIso = getTodayLocalDate('YYYY-MM-DD');
assert.match(todayIso, /^\d{4}-\d{2}-\d{2}$/, 'Today ISO must match YYYY-MM-DD');
console.log('✓ TEST 6 PASSED: getTodayLocalDate generates valid local calendar dates: ' + todayLocal + ' / ' + todayIso);

// TEST 7: Backward-compatibility aliases
assert.strictEqual(sandbox.window.formatGlobalDate('2026-10-15'), '15-10-2026');
assert.strictEqual(sandbox.window.formatDisplayDate('2026-10-15'), '15-10-2026');
assert.strictEqual(sandbox.window.formatDisplayDateTime('2026-10-15', '09:00 AM'), '15-10-2026 09:00 AM');
assert.strictEqual(sandbox.window.formatDateStr('2026-10-15'), '15-10-2026');
console.log('✓ TEST 7 PASSED: Backward compatibility global aliases functional');

console.log('\nALL GLOBAL DATE STANDARDIZATION ASSERTIONS SUCCEEDED!');
