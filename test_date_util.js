const fs = require('fs');
const vm = require('vm');

const code = fs.readFileSync('public/js/global_date.js', 'utf8');
const sandbox = {
    window: {},
    document: {
        cookie: '',
        getElementById: () => null,
        createElement: () => ({ style: {} }),
        head: { appendChild: () => {} },
        addEventListener: () => {}
    }
};

vm.createContext(sandbox);
vm.runInContext(code, sandbox);

console.log('formatDate("2026-10-15") ->', sandbox.window.formatDate("2026-10-15"));
console.log('formatDate("2026-01-05") ->', sandbox.window.formatDate("2026-01-05"));
console.log('formatDate("2026-02-30") ->', sandbox.window.formatDate("2026-02-30"));
console.log('validateDate("31-02-2026") ->', sandbox.window.validateDate("31-02-2026"));
console.log('formatDateTime("2026-10-15 10:30 AM") ->', sandbox.window.formatDateTime("2026-10-15 10:30 AM"));
console.log('getTodayLocalDate("DD-MM-YYYY") ->', sandbox.window.getTodayLocalDate("DD-MM-YYYY"));
console.log('getTodayLocalDate("YYYY-MM-DD") ->', sandbox.window.getTodayLocalDate("YYYY-MM-DD"));
