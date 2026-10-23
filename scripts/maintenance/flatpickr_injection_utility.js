const fs = require('fs');

const path = require('path');

const publicDir = path.join(__dirname, 'public');
const files = fs.readdirSync(publicDir).filter(f => f.endsWith('.html'));

const css = '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/flatpickr/dist/flatpickr.min.css">\n</head>';

const js = `
<script src="https://cdn.jsdelivr.net/npm/flatpickr"></script>
<script>
    document.addEventListener('DOMContentLoaded', function() {
        if (typeof flatpickr !== 'undefined') {
            flatpickr('input[type="date"]', {
                dateFormat: "Y-m-d",
                altInput: true,
                altFormat: "d/m/Y",
                allowInput: true
            });
        }
    });
</script>
</body>
`;

for (const file of files) {
    const filePath = path.join(publicDir, file);
    let content = fs.readFileSync(filePath, 'utf8');
    
    if (!content.includes('flatpickr')) {
        if (content.includes('</head>')) {
            content = content.replace('</head>', css);
        }
        if (content.includes('</body>')) {
            content = content.replace('</body>', js);
        }
        fs.writeFileSync(filePath, content, 'utf8');
        console.log("Injected into", file);
    }
}
