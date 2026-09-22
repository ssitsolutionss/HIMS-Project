const fs = require('fs');
const lines = fs.readFileSync('public/js/opd.js.rej', 'utf8').split(/\r?\n/);

let userCode = [];

for (let line of lines) {
    if (line.startsWith('@@ ')) continue;
    
    // Only capture added lines from Hunk #1
    if (line.startsWith('+')) {
        let code = line.substring(1);
        userCode.push(code);
    }
}

// userCode now contains all the added lines from the rejected hunks!
// But wait, the rejected hunks might contain the syntax error!
fs.writeFileSync('reports_from_rej.js', userCode.join('\n'));
console.log('Saved reports_from_rej.js, lines:', userCode.length);
