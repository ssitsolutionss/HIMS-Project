import os
import glob

html_files = glob.glob('public/*.html')

css = '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/flatpickr/dist/flatpickr.min.css">\n</head>'

js = '''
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
'''

for file in html_files:
    with open(file, 'r', encoding='utf-8') as f:
        content = f.read()
        
    if 'flatpickr' not in content:
        # Some files might have </head> or </HEAD> or </body> or </BODY>
        # Let's use simple replacement
        if '</head>' in content:
            content = content.replace('</head>', css, 1)
        if '</body>' in content:
            content = content.replace('</body>', js, 1)
            
        with open(file, 'w', encoding='utf-8') as f:
            f.write(content)
        print(f"Injected into {file}")
