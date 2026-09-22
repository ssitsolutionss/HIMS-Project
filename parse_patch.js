const fs = require('fs');
const patch = fs.readFileSync('opd_diff.patch', 'utf16le');
const lines = patch.split(/\r?\n/);

let userCode = [];

for (let line of lines) {
    if (line.startsWith('+++') || line.startsWith('---')) continue;
    if (line.startsWith('+')) {
        userCode.push(line.substring(1));
    }
}

fs.writeFileSync('user_reports.js', userCode.join('\n'));
console.log('Saved user_reports.js, lines:', userCode.length);
