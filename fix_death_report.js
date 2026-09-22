const fs = require('fs');
const content = fs.readFileSync('public/js/opd.js', 'utf8');

const startMarker = "// Patient Death Report Logic";
const endMarker = "// Generic Print Report Function";

const startIdx = content.indexOf(startMarker);
const endIdx = content.indexOf(endMarker);

if (startIdx !== -1 && endIdx !== -1) {
    const correctFunction = `// Patient Death Report Logic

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

`;
    const newContent = content.substring(0, startIdx) + correctFunction + content.substring(endIdx);
    fs.writeFileSync('public/js/opd.js', newContent);
    console.log("Successfully replaced the patient death report logic");
} else {
    console.log("Markers not found!");
}
