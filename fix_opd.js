const fs = require('fs');
const content = fs.readFileSync('public/js/opd.js', 'utf8');

const anchor2 = "const openWindowOpdReportHooks = window.openWindow;";
const anchor2Index = content.indexOf(anchor2);

if (anchor2Index === -1) {
    console.log("Anchor 2 not found");
    process.exit(1);
}

// Find the start of fetchPatientMLCReport
const searchBlock = "async function fetchPatientMLCReport() {";
const mlcStart = content.indexOf(searchBlock);

const beforeMLC = content.substring(0, mlcStart);

const correctedBlock = `async function fetchPatientMLCReport() {
    const fromDate = document.getElementById('mlcw_from_date').value;
    const toDate = document.getElementById('mlcw_to_date').value;
    
    if (!fromDate || !toDate) { alert("Please select both dates."); return; }
    if (fromDate > toDate) { alert("From Date cannot be greater than To Date."); return; }
    
    try {
        const res = await fetch(\`/api/reports/opd/mlc-report?from_date=\${fromDate}&to_date=\${toDate}\`);
        const result = await res.json();
        
        if (result.success) {
            const tbody = document.getElementById('mlcw_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('mlcw_total_count').innerText = data.length;
            
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                tr.innerHTML = \`
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.mlc_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.mlc_time || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.age || ''}/\${row.gender || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.police_station || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.brought_by || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.remarks || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.uhid || ''}</td>
                \`;
                tbody.appendChild(tr);
            });
        }
    } catch (e) { console.error(e); }
}

// Patient Death Report Logic
async function fetchPatientDeathReport() {
    const fromDate = document.getElementById('pdw_from_date').value;
    const toDate = document.getElementById('pdw_to_date').value;
    
    if (!fromDate || !toDate) { alert("Please select both dates."); return; }
    if (fromDate > toDate) { alert("From Date cannot be greater than To Date."); return; }
    
    try {
        const res = await fetch(\`/api/reports/opd/patient-death?from_date=\${fromDate}&to_date=\${toDate}\`);
        const result = await res.json();
        
        if (result.success) {
            const tbody = document.getElementById('pdw_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('pdw_total_count').innerText = data.length;
            
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                tr.innerHTML = \`
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.death_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.death_time || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.age || ''}/\${row.gender || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.uhid || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.department_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.doctor_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.cause_of_death || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.remarks || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.informant_name || ''}</td>
                \`;
                tbody.appendChild(tr);
            });
        }
    } catch (e) { console.error(e); }
}

// Generic Print Report Function
function printReport(areaId) {
    const printableArea = document.getElementById(areaId).innerHTML;
    let title = "HIMS Report";
    let fromDate = "";
    let toDate = "";
    let totalCount = "0";
    
    const map = {
        'nowr_printable_area': { t: 'New/Old Wise Report', f: 'nowr_from_date', td: 'nowr_to_date', c: 'nowr_total_count' },
        'mfwr_printable_area': { t: 'Male/Female Wise Report', f: 'mfwr_from_date', td: 'mfwr_to_date', c: 'mfwr_total_count' },
        'awr_printable_area':  { t: 'Area Wise Report', f: 'awr_from_date', td: 'awr_to_date', c: 'awr_total_count' },
        'twr_printable_area':  { t: 'Time Wise Report', f: 'twr_from_date', td: 'twr_to_date', c: 'twr_total_count' },
        'mlcw_printable_area': { t: 'MLC Report', f: 'mlcw_from_date', td: 'mlcw_to_date', c: 'mlcw_total_count' },
        'pdw_printable_area':  { t: 'Patient Death Report', f: 'pdw_from_date', td: 'pdw_to_date', c: 'pdw_total_count' },
    };
    
    if(map[areaId]) {
        title = "HIMS - " + map[areaId].t;
        fromDate = document.getElementById(map[areaId].f).value;
        toDate = document.getElementById(map[areaId].td).value;
        totalCount = document.getElementById(map[areaId].c).innerText;
    }
    
    const printWindow = window.open('', '_blank');
    printWindow.document.write(\`
        <html>
        <head>
            <title>\${title}</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 12px; margin: 20px; }
                table { width: 100%; border-collapse: collapse; }
                th, td { border: 1px solid #000; padding: 5px; text-align: left; }
                th { background-color: #f2f2f2; }
                .header { text-align: center; margin-bottom: 20px; }
                @page { size: landscape; }
            </style>
        </head>
        <body>
            <div class="header">
                <h2>\${title}</h2>
                <p>From Date: <strong>\${fromDate}</strong> &nbsp;&nbsp;|&nbsp;&nbsp; To Date: <strong>\${toDate}</strong></p>
                <p>Total no. of patient: <strong>\${totalCount}</strong></p>
            </div>
            \${printableArea}
            <script>
                window.onload = function() { window.print(); window.close(); }
            </script>
        </body>
        </html>
    \`);
    printWindow.document.close();
}

`;

const afterBlock = content.substring(anchor2Index);

fs.writeFileSync('public/js/opd.js', beforeMLC + correctedBlock + afterBlock);
console.log("Successfully fixed opd.js");
