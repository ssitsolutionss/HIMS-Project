const fs = require('fs');
const path = require('path');

const publicJsDir = path.join(__dirname, 'public', 'js');
const files = fs.readdirSync(publicJsDir).filter(f => f.endsWith('.js'));

for (const file of files) {
    const filePath = path.join(publicJsDir, file);
    let content = fs.readFileSync(filePath, 'utf8');
    let changed = false;

    // Fix en-IN replace string
    if (content.includes("toLocaleDateString('en-IN')")) {
        // e.g. now.toLocaleDateString('en-IN').replace(/\//g, '-')
        content = content.replace(/([a-zA-Z0-9_]+)\.toLocaleDateString\('en-IN'\)\.replace\(\/\\\/\/g, '-'\)/g, "formatGlobalDate($1)");
        changed = true;
    }
    
    // Fix en-CA (which is just YYYY-MM-DD but we want DD/MM/YYYY)
    if (content.includes("toLocaleDateString('en-CA')")) {
        content = content.replace(/([a-zA-Z0-9_]+)\.toLocaleDateString\('en-CA'\)/g, "formatGlobalDate($1)");
        changed = true;
    }

    if (changed) {
        fs.writeFileSync(filePath, content, 'utf8');
        console.log("Updated", file);
    }
}
