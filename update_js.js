const fs = require('fs');
let js = fs.readFileSync('public/js/opd.js', 'utf8');

const targetStr = `function fetchExistingOPDData() {
    const tbodyRight = document.getElementById('bulkExistingDataBody');
    tbodyRight.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 10px;">Loading...</td></tr>';
    
    const today = new Date().toISOString().split('T')[0];
    
    fetch(\`/api/search_visits?from_date=\${today}&to_date=\${today}\`)
        .then(r => r.json())
        .then(res => {
            if (res.success && res.data.length > 0) {
                tbodyRight.innerHTML = '';
                res.data.slice(0, 50).forEach((row, index) => {
                    tbodyRight.innerHTML += \`
                        <tr style="background: #eaeaea; color: #666;">
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">\${index + 1}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb;">\${row.patient_name || 'N/A'}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">\${row.uhid || 'N/A'}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">\${row.age}/\${row.gender}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb;">\${row.department_name || row.department_id || 'N/A'}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">General</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">\${row.visit_date ? row.visit_date.split('T')[0] : today}</td>
                        </tr>
                    \`;
                });
            } else {
                tbodyRight.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 10px;">No recent records found.</td></tr>';
            }
        }).catch(e => {
            tbodyRight.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 10px;">Ready. (Data fetch error)</td></tr>';
        });
}`;

const newStr = `function fetchExistingOPDData() {
    const tbodyRight = document.getElementById('bulkExistingDataBody');
    tbodyRight.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 10px;">Loading...</td></tr>';
    
    const today = new Date().toISOString().split('T')[0];
    
    fetch(\`/api/bulk_entry_summary?from_date=\${today}&to_date=\${today}\`)
        .then(r => r.json())
        .then(res => {
            if (res.success && res.data.length > 0) {
                tbodyRight.innerHTML = '';
                let gNewMale = 0, gNewFemale = 0, gRevisitMale = 0, gRevisitFemale = 0, gTotal = 0;
                
                res.data.forEach((row) => {
                    gNewMale += row.new_male || 0;
                    gNewFemale += row.new_female || 0;
                    gRevisitMale += row.revisit_male || 0;
                    gRevisitFemale += row.revisit_female || 0;
                    gTotal += row.total || 0;
                    
                    tbodyRight.innerHTML += \`
                        <tr style="background: #eaeaea; color: #333;">
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: left;">\${row.department_name || 'N/A'}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">\${row.unit || 'N/A'}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">\${row.new_male || 0}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">\${row.new_female || 0}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">\${row.revisit_male || 0}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center;">\${row.revisit_female || 0}</td>
                            <td style="padding: 3px 5px; border: 1px solid #bbb; text-align: center; font-weight: bold;">\${row.total || 0}</td>
                        </tr>
                    \`;
                });
                
                // Add Grand Total Row
                tbodyRight.innerHTML += \`
                    <tr style="background: #d0d0d0; color: #000; font-weight: bold;">
                        <td colspan="2" style="padding: 5px; border: 1px solid #bbb; text-align: right;">GRAND TOTAL:</td>
                        <td style="padding: 5px; border: 1px solid #bbb; text-align: center;">\${gNewMale}</td>
                        <td style="padding: 5px; border: 1px solid #bbb; text-align: center;">\${gNewFemale}</td>
                        <td style="padding: 5px; border: 1px solid #bbb; text-align: center;">\${gRevisitMale}</td>
                        <td style="padding: 5px; border: 1px solid #bbb; text-align: center;">\${gRevisitFemale}</td>
                        <td style="padding: 5px; border: 1px solid #bbb; text-align: center;">\${gTotal}</td>
                    </tr>
                \`;
            } else {
                tbodyRight.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 10px;">No records found today.</td></tr>';
            }
        }).catch(e => {
            tbodyRight.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 10px;">Ready. (Data fetch error)</td></tr>';
        });
}`;

if(js.includes(targetStr)) {
    js = js.replace(targetStr, newStr);
    fs.writeFileSync('public/js/opd.js', js);
    console.log('Successfully updated fetchExistingOPDData in opd.js');
} else {
    console.log('Target string not found in opd.js');
}
