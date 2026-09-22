const fs = require('fs');
let js = fs.readFileSync('public/js/opd.js', 'utf8');

// First we will remove the old ones.
const reports = [
    'loadNewOldWiseReport',
    'loadMaleFemaleWiseReport',
    'loadAreaWiseReport',
    'loadTimeWiseReport',
    'loadMlcReport',
    'loadPatientDeathReport'
];

reports.forEach(report => {
    const startIdx = js.indexOf('async function ' + report);
    if (startIdx !== -1) {
        // find end of function
        let braceCount = 0;
        let endIdx = -1;
        let foundFirstBrace = false;
        for (let i = startIdx; i < js.length; i++) {
            if (js[i] === '{') {
                braceCount++;
                foundFirstBrace = true;
            } else if (js[i] === '}') {
                braceCount--;
            }
            if (foundFirstBrace && braceCount === 0) {
                endIdx = i + 1;
                break;
            }
        }
        if (endIdx !== -1) {
            js = js.substring(0, startIdx) + js.substring(endIdx);
        }
    }
});

const newCode = `

// --- BEGIN NEW REPORT FUNCTIONS ---

async function loadPatientDetailReport() {
    const fromDate = document.getElementById('pdr_from_date').value;
    const toDate = document.getElementById('pdr_to_date').value;
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    try {
        const res = await fetch(\`/api/patient_detail_report?from_date=\${fromDate}&to_date=\${toDate}\`);
        const result = await res.json();
        if (result.success) {
            const tbody = document.getElementById('pdr_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('pdr_total_count').innerText = data.length;
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                const age = row.age ? row.age + (row.age_unit ? ' ' + row.age_unit : '') : '';
                tr.innerHTML = \`
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${age}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.guardian_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.unit || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.type || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.mobile_no || ''}</td>
                \`;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

async function loadDepartmentWiseReport() {
    const fromDate = document.getElementById('dwr_from_date').value;
    const toDate = document.getElementById('dwr_to_date').value;
    const deptId = document.getElementById('dwr_department').value;
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    try {
        const res = await fetch(\`/api/department_wise_report?from_date=\${fromDate}&to_date=\${toDate}&department_id=\${deptId}\`);
        const result = await res.json();
        if (result.success) {
            const tbody = document.getElementById('dwr_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('dwr_total_count').innerText = data.length;
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                const age = row.age ? row.age + (row.age_unit ? ' ' + row.age_unit : '') : '';
                tr.innerHTML = \`
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.visit_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${age}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.guardian_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.unit || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.type || ''}</td>
                \`;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

async function loadNewOldWiseReport() {
    const fromDate = document.getElementById('nowr_from_date').value;
    const toDate = document.getElementById('nowr_to_date').value;
    const patientType = document.getElementById('nowr_type').value;
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    try {
        const res = await fetch(\`/api/reports/opd/new-old-wise?from_date=\${fromDate}&to_date=\${toDate}&patient_type=\${patientType}\`);
        const result = await res.json();
        if (result.success) {
            const tbody = document.getElementById('nowr_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('nowr_total_count').innerText = data.length;
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                tr.innerHTML = \`
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.visit_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.age || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.guardian_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.department_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.type || ''}</td>
                \`;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

async function loadMaleFemaleWiseReport() {
    const fromDate = document.getElementById('mfwr_from_date').value;
    const toDate = document.getElementById('mfwr_to_date').value;
    const gender = document.getElementById('mfwr_gender').value;
    const deptId = document.getElementById('mfwr_department').value;
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    try {
        const res = await fetch(\`/api/reports/opd/male-female-wise?from_date=\${fromDate}&to_date=\${toDate}&gender=\${gender}&department_id=\${deptId}\`);
        const result = await res.json();
        if (result.success) {
            const tbody = document.getElementById('mfwr_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('mfwr_total_count').innerText = data.length;
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                tr.innerHTML = \`
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.visit_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.age || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.guardian_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.department_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.unit || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.type || ''}</td>
                \`;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

async function loadAreaWiseReport() {
    const fromDate = document.getElementById('awr_from_date').value;
    const toDate = document.getElementById('awr_to_date').value;
    const area = document.getElementById('awr_area').value;
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    try {
        const res = await fetch(\`/api/reports/opd/area-wise?from_date=\${fromDate}&to_date=\${toDate}&area=\${area}\`);
        const result = await res.json();
        if (result.success) {
            const tbody = document.getElementById('awr_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('awr_total_count').innerText = data.length;
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="12" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            data.forEach((row, index) => {
                const areaCityVillage = [row.area_village, row.city].filter(Boolean).join(', ');
                const tr = document.createElement('tr');
                tr.innerHTML = \`
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.visit_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.age || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.guardian_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${areaCityVillage || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.department_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.unit || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.type || ''}</td>
                \`;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

async function loadTimeWiseReport() {
    const fromDate = document.getElementById('twr_from_date').value;
    const toDate = document.getElementById('twr_to_date').value;
    const deptId = document.getElementById('twr_department').value;
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    try {
        const res = await fetch(\`/api/reports/opd/time-wise?from_date=\${fromDate}&to_date=\${toDate}&department_id=\${deptId}\`);
        const result = await res.json();
        if (result.success) {
            const tbody = document.getElementById('twr_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('twr_total_count').innerText = data.length;
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                tr.innerHTML = \`
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.visit_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.visit_time || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.age || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.department_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.specialty || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.type || ''}</td>
                \`;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

async function loadMlcReport() {
    const fromDate = document.getElementById('mlcw_from_date').value;
    const toDate = document.getElementById('mlcw_to_date').value;
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
    try {
        const res = await fetch(\`/api/reports/opd/mlc?from_date=\${fromDate}&to_date=\${toDate}\`);
        const result = await res.json();
        if (result.success) {
            const tbody = document.getElementById('mlcw_tbody');
            tbody.innerHTML = '';
            const data = result.data;
            document.getElementById('mlcw_total_count').innerText = data.length;
            if (data.length === 0) {
                tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; padding: 10px;">No records found.</td></tr>';
                return;
            }
            data.forEach((row, index) => {
                const tr = document.createElement('tr');
                tr.innerHTML = \`
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${index + 1}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.mlc_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.mlc_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.age || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.guardian_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.pi_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.doctor_name || ''}</td>
                \`;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

async function loadPatientDeathReport() {
    const fromDate = document.getElementById('pdw_from_date').value;
    const toDate = document.getElementById('pdw_to_date').value;
    if (!fromDate || !toDate) { alert("Please select both From Date and To Date."); return; }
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
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.cr_no || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.patient_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.age || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.sex || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.address || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.department_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.doctor_name || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.death_date || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: center;">\${row.death_time || ''}</td>
                    <td style="border: 1px solid #ccc; padding: 5px; text-align: left;">\${row.type_of_death || ''}</td>
                \`;
                tbody.appendChild(tr);
            });
        }
    } catch(e) { console.error(e); }
}

// --- END NEW REPORT FUNCTIONS ---
`;

js += newCode;
fs.writeFileSync('public/js/opd.js', js);
console.log('Fixed opd.js reports.');
