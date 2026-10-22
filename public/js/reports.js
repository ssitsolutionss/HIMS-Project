// ==========================================
// OT DEPARTMENT - PATIENT REPORTS
// ==========================================

document.addEventListener('DOMContentLoaded', () => {
    makeDraggable('operationDetailReportWindow', 'operationDetailReportWindowHeader');
    makeDraggable('operationCensusReportWindow', 'operationCensusReportWindowHeader');
    makeDraggable('birthSummaryReportWindow', 'birthSummaryReportWindowHeader');
    makeDraggable('deliveryCensusReportWindow', 'deliveryCensusReportWindowHeader');
});

// Helper for default dates
function setDateDefaults(fromId, toId, daysBack = 30) {
    const today = new Date().toISOString().split('T')[0];
    const prev = new Date();
    prev.setDate(prev.getDate() - daysBack);
    const fromStr = prev.toISOString().split('T')[0];

    const fromEl = document.getElementById(fromId);
    const toEl = document.getElementById(toId);
    if (fromEl && !fromEl.value) fromEl.value = fromStr;
    if (toEl && !toEl.value) toEl.value = today;
}

// ------------------------------------------
// 1. OPERATION DETAIL REPORT
// ------------------------------------------
let opDetailSearchTimer = null;

async function populateOpDetailDepartments() {
    const deptSelect = document.getElementById('op_det_dept');
    if (!deptSelect) return;
    
    const baseOptions = [
        "All",
        "Casualty",
        "Emergency Medicine",
        "General Surgery",
        "Orthopaedics",
        "Ophthalmology",
        "ENT",
        "Gynaecology",
        "Obstetrics"
    ];

    try {
        const res = await fetch('/api/departments');
        const data = await res.json();
        const existingSet = new Set(baseOptions.map(b => b.toLowerCase()));
        
        const currentVal = deptSelect.value || 'All';
        deptSelect.innerHTML = '';
        
        baseOptions.forEach(opt => {
            const el = document.createElement('option');
            el.value = opt;
            el.textContent = opt;
            deptSelect.appendChild(el);
        });

        if (data.success && Array.isArray(data.data)) {
            data.data.forEach(d => {
                const name = (d.name || '').trim();
                if (name && !existingSet.has(name.toLowerCase())) {
                    existingSet.add(name.toLowerCase());
                    const el = document.createElement('option');
                    el.value = name;
                    el.textContent = name;
                    deptSelect.appendChild(el);
                }
            });
        }
        deptSelect.value = currentVal;
    } catch(err) {
        console.error("Error populating departments:", err);
    }
}

function openOperationDetailReport() {
    openWindow('operationDetailReportWindow', 'Operation Detail Report');
    
    const today = new Date().toISOString().split('T')[0];
    const fromEl = document.getElementById('op_det_from_date');
    const toEl = document.getElementById('op_det_to_date');
    if (fromEl) fromEl.value = today;
    if (toEl) toEl.value = today;

    const typeEl = document.getElementById('op_det_type');
    if (typeEl) typeEl.value = 'Major'; // Default Major as per specification

    const deptEl = document.getElementById('op_det_dept');
    if (deptEl) deptEl.value = 'All';

    // Clear and disable search checkboxes
    const chkCr = document.getElementById('chk_op_det_cr');
    const inputCr = document.getElementById('op_det_search_cr');
    if (chkCr) chkCr.checked = false;
    if (inputCr) {
        inputCr.value = '';
        inputCr.disabled = true;
        inputCr.style.background = '#e9ecef';
    }

    const chkIp = document.getElementById('chk_op_det_ip');
    const inputIp = document.getElementById('op_det_search_ip');
    if (chkIp) chkIp.checked = false;
    if (inputIp) {
        inputIp.value = '';
        inputIp.disabled = true;
        inputIp.style.background = '#e9ecef';
    }

    populateOpDetailDepartments().then(() => {
        loadOperationDetailReport();
    });
}

function toggleOpSearchInput(type) {
    if (type === 'cr') {
        const chk = document.getElementById('chk_op_det_cr');
        const input = document.getElementById('op_det_search_cr');
        if (chk && input) {
            input.disabled = !chk.checked;
            input.style.background = chk.checked ? '#ffffff' : '#e9ecef';
            if (chk.checked) {
                input.focus();
            } else {
                input.value = '';
                loadOperationDetailReport();
            }
        }
    } else if (type === 'ip') {
        const chk = document.getElementById('chk_op_det_ip');
        const input = document.getElementById('op_det_search_ip');
        if (chk && input) {
            input.disabled = !chk.checked;
            input.style.background = chk.checked ? '#ffffff' : '#e9ecef';
            if (chk.checked) {
                input.focus();
            } else {
                input.value = '';
                loadOperationDetailReport();
            }
        }
    }
}

function debounceOpDetailSearch() {
    clearTimeout(opDetailSearchTimer);
    opDetailSearchTimer = setTimeout(() => {
        loadOperationDetailReport();
    }, 350);
}

async function loadOperationDetailReport() {
    const tbody = document.getElementById('opDetReportTbody');
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="17" style="text-align: center; padding: 25px; color: #666;"><i class="fa-solid fa-spinner fa-spin"></i> Loading Operation Details...</td></tr>`;

    const fromDate = document.getElementById('op_det_from_date')?.value || '';
    const toDate = document.getElementById('op_det_to_date')?.value || '';
    const dept = document.getElementById('op_det_dept')?.value || 'All';
    const type = document.getElementById('op_det_type')?.value || 'All';
    
    const chkCr = document.getElementById('chk_op_det_cr')?.checked;
    const searchCr = chkCr ? (document.getElementById('op_det_search_cr')?.value.trim() || '') : '';
    
    const chkIp = document.getElementById('chk_op_det_ip')?.checked;
    const searchIp = chkIp ? (document.getElementById('op_det_search_ip')?.value.trim() || '') : '';

    const params = new URLSearchParams();
    if (fromDate) params.append('from_date', fromDate);
    if (toDate) params.append('to_date', toDate);
    if (dept && dept !== 'All') params.append('dept', dept);
    if (type && type !== 'All') params.append('surgery_type', type);
    if (searchCr) params.append('search_cr', searchCr);
    if (searchIp) params.append('search_ip', searchIp);

    try {
        const res = await fetch(`/api/reports/operation_details?${params.toString()}`);
        const data = await res.json();

        if (data.success && Array.isArray(data.data) && data.data.length > 0) {
            tbody.innerHTML = '';
            let majorCount = 0;
            let minorCount = 0;

            data.data.forEach((r, idx) => {
                const tr = document.createElement('tr');
                tr.style.borderBottom = '1px solid #d0e0f0';
                if (idx % 2 === 1) tr.style.background = '#f7faff';

                const sType = (r.surgery_type || '').trim().toLowerCase();
                if (sType === 'major') majorCount++;
                else if (sType === 'minor') minorCount++;

                let formattedDate = '-';
                if (r.op_date) {
                    if (r.op_date.includes('-')) {
                        const parts = r.op_date.split('-');
                        if (parts.length === 3 && parts[0].length === 4) {
                            formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
                        } else {
                            formattedDate = r.op_date;
                        }
                    } else {
                        formattedDate = r.op_date;
                    }
                }

                const addressParts = [r.address, r.city, r.state].filter(Boolean);
                const fullAddress = addressParts.join(', ') || '-';
                const ageSex = `${r.age ? r.age + ' Y' : '-'} / ${r.sex || r.gender || '-'}`;
                const crNo = r.uhid || '-';
                const ipNo = r.reg_no || '-';
                const ptName = r.patient_name || '-';
                const opDept = r.op_dept || '-';
                const opSource = r.ot_source || '-';
                const otType = r.surgery_type || '-';
                const proDiag = r.diagnosis || '-';
                const procedure = r.procedure || '-';
                const consultant = r.surgeon || '-';
                const anaesthetist = r.anaesthetist || '-';
                const typeAnaesthesia = r.anaesthesia_type || '-';
                const typeSurgical = r.surgical_type || '-';
                const hpe = r.hpe || '-';

                tr.innerHTML = `
                    <td style="padding: 5px 4px; text-align: center; border-right: 1px solid #d0e0f0;">${idx + 1}</td>
                    <td style="padding: 5px 5px; font-weight: 600; color: #004080; border-right: 1px solid #d0e0f0;">${crNo}</td>
                    <td style="padding: 5px 5px; font-weight: 600; color: #285585; border-right: 1px solid #d0e0f0;">${ipNo}</td>
                    <td style="padding: 5px 6px; font-weight: bold; border-right: 1px solid #d0e0f0; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${ptName}">${ptName}</td>
                    <td style="padding: 5px 4px; text-align: center; border-right: 1px solid #d0e0f0; white-space: nowrap;">${ageSex}</td>
                    <td style="padding: 5px 6px; border-right: 1px solid #d0e0f0; max-width: 130px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${fullAddress}">${fullAddress}</td>
                    <td style="padding: 5px 6px; border-right: 1px solid #d0e0f0; max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${opDept}">${opDept}</td>
                    <td style="padding: 5px 4px; text-align: center; border-right: 1px solid #d0e0f0; white-space: nowrap;">${formattedDate}</td>
                    <td style="padding: 5px 6px; border-right: 1px solid #d0e0f0;">${opSource}</td>
                    <td style="padding: 5px 4px; text-align: center; border-right: 1px solid #d0e0f0;">
                        <span style="font-weight: 600; ${sType === 'major' ? 'color: #b02a37;' : 'color: #0f5132;'}">${otType}</span>
                    </td>
                    <td style="padding: 5px 6px; border-right: 1px solid #d0e0f0; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #003366;" title="${proDiag}">${proDiag}</td>
                    <td style="padding: 5px 6px; border-right: 1px solid #d0e0f0; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${procedure}">${procedure}</td>
                    <td style="padding: 5px 6px; border-right: 1px solid #d0e0f0; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${consultant}">${consultant}</td>
                    <td style="padding: 5px 6px; border-right: 1px solid #d0e0f0; max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${anaesthetist}">${anaesthetist}</td>
                    <td style="padding: 5px 6px; border-right: 1px solid #d0e0f0;">${typeAnaesthesia}</td>
                    <td style="padding: 5px 6px; border-right: 1px solid #d0e0f0;">${typeSurgical}</td>
                    <td style="padding: 5px 4px; text-align: center;">${hpe}</td>
                `;
                tbody.appendChild(tr);
            });

            document.getElementById('op_sum_patient').innerText = data.data.length;
            document.getElementById('op_sum_major').innerText = majorCount;
            document.getElementById('op_sum_minor').innerText = minorCount;
        } else {
            tbody.innerHTML = `<tr><td colspan="17" style="text-align: center; padding: 30px; color: #777;">No Operation records found for the selected criteria.</td></tr>`;
            document.getElementById('op_sum_patient').innerText = '0';
            document.getElementById('op_sum_major').innerText = '0';
            document.getElementById('op_sum_minor').innerText = '0';
        }
    } catch (err) {
        console.error("Error loading operation details report:", err);
        tbody.innerHTML = `<tr><td colspan="17" style="text-align: center; padding: 25px; color: red;">Error loading operation details report.</td></tr>`;
        document.getElementById('op_sum_patient').innerText = '0';
        document.getElementById('op_sum_major').innerText = '0';
        document.getElementById('op_sum_minor').innerText = '0';
    }
}

function printOperationDetailReport() {
    const table = document.getElementById('opDetReportTable');
    if (!table) return;

    const fromDate = document.getElementById('op_det_from_date')?.value || '';
    const toDate = document.getElementById('op_det_to_date')?.value || '';
    const type = document.getElementById('op_det_type')?.value || 'All';
    const dept = document.getElementById('op_det_dept')?.value || 'All';
    
    const countPatients = document.getElementById('op_sum_patient')?.innerText || '0';
    const countMajor = document.getElementById('op_sum_major')?.innerText || '0';
    const countMinor = document.getElementById('op_sum_minor')?.innerText || '0';

    const fmt = (dt) => {
        if (!dt) return '-';
        const parts = dt.split('-');
        return parts.length === 3 && parts[0].length === 4 ? `${parts[2]}-${parts[1]}-${parts[0]}` : dt;
    };

    const printWin = window.open('', '_blank');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Operation Detail Report</title>
            <style>
                @page { size: landscape; margin: 8mm; }
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 10px; margin: 8px; color: #000; }
                h2 { text-align: center; margin: 0 0 4px 0; font-size: 16px; color: #003366; text-transform: uppercase; }
                .sub-header { text-align: center; font-size: 11px; margin-bottom: 8px; color: #444; font-weight: 600; }
                .meta-bar { display: flex; justify-content: space-between; border-top: 1px solid #777; border-bottom: 1px solid #777; padding: 4px 2px; margin-bottom: 8px; font-size: 10.5px; }
                table { width: 100%; border-collapse: collapse; margin-top: 4px; font-size: 9.5px; }
                th, td { border: 1px solid #666; padding: 4px 3px; text-align: left; }
                th { background-color: #e6f0fa; font-weight: bold; text-align: center; }
                .summary-bar { margin-top: 10px; font-weight: bold; font-size: 11px; border: 1px solid #444; padding: 6px 12px; background: #f2f7fc; display: flex; gap: 25px; }
            </style>
        </head>
        <body>
            <h2>Operation Detail Report</h2>
            <div class="sub-header">OT Department - Hospital Information Management System</div>
            <div class="meta-bar">
                <div><strong>From Date:</strong> ${fmt(fromDate)} &nbsp;&nbsp;|&nbsp;&nbsp; <strong>To Date:</strong> ${fmt(toDate)}</div>
                <div><strong>Operation Type:</strong> ${type} &nbsp;&nbsp;|&nbsp;&nbsp; <strong>Department:</strong> ${dept}</div>
                <div><strong>Print Date:</strong> ${new Date().toLocaleDateString('en-GB')} ${new Date().toLocaleTimeString()}</div>
            </div>
            ${table.outerHTML}
            <div class="summary-bar">
                <span>No. of patient -&gt; ${countPatients};</span>
                <span>Major -&gt; ${countMajor};</span>
                <span>Minor -&gt; ${countMinor};</span>
            </div>
            <script>
                window.onload = function() {
                    window.print();
                    setTimeout(function() { window.close(); }, 500);
                };
            <\/script>
        </body>
        </html>
    `);
    printWin.document.close();
}

function resetOperationDetailReport() {
    setDateDefaults('op_det_from_date', 'op_det_to_date');
    if (document.getElementById('op_det_dept')) document.getElementById('op_det_dept').value = '';
    if (document.getElementById('op_det_type')) document.getElementById('op_det_type').value = '';
    if (document.getElementById('op_det_search')) document.getElementById('op_det_search').value = '';
    loadOperationDetailReport();
}

function printGenericReport(tableId, title) {
    const table = document.getElementById(tableId);
    if (!table) return;

    const printWin = window.open('', '_blank');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>${title}</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 12px; margin: 20px; }
                h2 { text-align: center; margin-bottom: 4px; color: #004080; }
                p.sub { text-align: center; margin-top: 0; color: #555; font-size: 11px; }
                table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 11px; }
                th, td { border: 1px solid #aaa; padding: 6px; text-align: left; }
                th { background-color: #e6f0fa; font-weight: bold; }
                tr:nth-child(even) { background-color: #f9f9f9; }
                @media print {
                    button { display: none; }
                }
            </style>
        </head>
        <body>
            <h2>${title}</h2>
            <p class="sub">Generated on: ${new Date().toLocaleString()}</p>
            ${table.outerHTML}
            <script>window.onload = function() { window.print(); }<\/script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// ------------------------------------------
// 2. OPERATION CENSUS REPORT
// ------------------------------------------
function formatCensusDisplayDate(dateStr) {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length === 3) {
        return `${parts[2]}-${parts[1]}-${parts[0]}`;
    }
    return dateStr;
}

function openOperationCensusReport() {
    openWindow('operationCensusReportWindow', 'Operation Census Report');
    const today = new Date().toISOString().split('T')[0];
    const fromEl = document.getElementById('op_cen_from_date');
    const toEl = document.getElementById('op_cen_to_date');
    if (fromEl) {
        fromEl.value = today;
        if (fromEl._flatpickr) fromEl._flatpickr.setDate(today);
    }
    if (toEl) {
        toEl.value = today;
        if (toEl._flatpickr) toEl._flatpickr.setDate(today);
    }
    const typeEl = document.getElementById('op_cen_type');
    if (typeEl) typeEl.value = 'Major';
    loadOperationCensusReport();
}

async function loadOperationCensusReport() {
    const container = document.getElementById('opCenTableContainer');
    if (!container) return;
    // Removed loading spinner so table doesn't disappear on select

    const fromDate = document.getElementById('op_cen_from_date')?.value || '';
    const toDate = document.getElementById('op_cen_to_date')?.value || '';
    const opType = document.getElementById('op_cen_type')?.value || 'Major';

    const params = new URLSearchParams();
    if (fromDate) params.append('from_date', fromDate);
    if (toDate) params.append('to_date', toDate);
    params.append('op_type', opType);

    try {
        const res = await fetch(`/api/reports/operation_census?${params.toString()}`);
        const data = await res.json();
        const rows = (data.success && data.data) ? data.data : [];

        // Reference order departments
        const REFERENCE_DEPTS = [
            'Casualty',
            'Emergency Medicine',
            'General Surgery',
            'Orthopedics',
            'Ophthalmology',
            'ENT',
            'Gynaecology',
            'Obstetrics'
        ];

        function mapRecordToDept(deptName, diag = '', proc = '') {
            if (!deptName) return 'General Surgery';
            const d = deptName.trim().toLowerCase();
            const diagLow = (diag || '').toLowerCase();
            const procLow = (proc || '').toLowerCase();

            if (d.includes('casualty')) return 'Casualty';
            if (d.includes('emergency medicine') || d === 'emergency') return 'Emergency Medicine';
            if (d.includes('ortho')) return 'Orthopedics';
            if (d.includes('ophthalm') || d.includes('eye')) return 'Ophthalmology';
            if (d.includes('ent') || d.includes('ear')) return 'ENT';

            if (d.includes('obs') && d.includes('gyn')) {
                if (procLow.includes('lscs') || procLow.includes('caesarean') || procLow.includes('cesarean') || 
                    procLow.includes('delivery') || diagLow.includes('fetal') || diagLow.includes('labour') || diagLow.includes('labor')) {
                    return 'Obstetrics';
                }
                return 'Gynaecology';
            }
            if (d.includes('obs')) return 'Obstetrics';
            if (d.includes('gyn')) return 'Gynaecology';
            if (d.includes('surg')) return 'General Surgery';

            for (const ref of REFERENCE_DEPTS) {
                if (ref.toLowerCase() === d) return ref;
            }
            return deptName.trim();
        }

        // Additional configured departments appended after reference ones
        const extraDepts = [];
        rows.forEach(r => {
            const mapped = mapRecordToDept(r.op_dept, r.diagnosis, r.procedure);
            if (!REFERENCE_DEPTS.includes(mapped) && !extraDepts.includes(mapped)) {
                extraDepts.push(mapped);
            }
        });
        const allDepts = [...REFERENCE_DEPTS, ...extraDepts];

        if (opType === 'Major') {
            // Major: S.No. | Department | Emer. | Elective | Septic | Total
            const deptStats = {};
            allDepts.forEach(d => {
                deptStats[d] = { emer: 0, elective: 0, septic: 0, total: 0 };
            });

            rows.forEach(r => {
                const d = mapRecordToDept(r.op_dept, r.diagnosis, r.procedure);
                if (!deptStats[d]) deptStats[d] = { emer: 0, elective: 0, septic: 0, total: 0 };

                const src = (r.ot_source || '').trim().toLowerCase();
                if (src.includes('emerg')) {
                    deptStats[d].emer++;
                } else if (src.includes('sept')) {
                    deptStats[d].septic++;
                } else {
                    deptStats[d].elective++;
                }
                deptStats[d].total++;
            });

            let sumEmer = 0, sumElective = 0, sumSeptic = 0, sumTotal = 0;
            let rowsHtml = '';

            allDepts.forEach((d, idx) => {
                const st = deptStats[d];
                sumEmer += st.emer;
                sumElective += st.elective;
                sumSeptic += st.septic;
                sumTotal += st.total;

                const bg = idx % 2 === 1 ? '#fafdff' : '#ffffff';
                rowsHtml += `
                    <tr style="background: ${bg};">
                        <td style="border: 1px solid #4a7c59; padding: 3px 6px; text-align: center; color: #333;">${idx + 1}</td>
                        <td style="border: 1px solid #4a7c59; padding: 3px 10px; text-align: left; font-weight: 500; color: #111;">${d}</td>
                        <td style="border: 1px solid #4a7c59; padding: 3px 6px; text-align: center; color: ${st.emer > 0 ? '#b30000; font-weight: bold;' : '#333;'}">${st.emer}</td>
                        <td style="border: 1px solid #4a7c59; padding: 3px 6px; text-align: center; color: #333;">${st.elective}</td>
                        <td style="border: 1px solid #4a7c59; padding: 3px 6px; text-align: center; color: #333;">${st.septic}</td>
                        <td style="border: 1px solid #4a7c59; padding: 3px 6px; text-align: center; font-weight: bold; background: #f2f7fc; color: #004080;">${st.total}</td>
                    </tr>
                `;
            });

            container.innerHTML = `
                <table style="width: 100%; border-collapse: collapse; font-size: 11px; font-family: Cambria, Georgia, 'Times New Roman', serif; background: white;">
                    <thead>
                        <tr style="background: #e4effc; color: #1a4980; font-weight: bold; border-top: 1px solid #4a7c59; border-bottom: 1px solid #4a7c59;">
                            <th rowspan="2" style="border: 1px solid #4a7c59; padding: 5px 6px; text-align: center; width: 45px;">S.No.</th>
                            <th rowspan="2" style="border: 1px solid #4a7c59; padding: 5px 10px; text-align: left; min-width: 220px;">Department</th>
                            <th colspan="4" style="border: 1px solid #4a7c59; padding: 5px 6px; text-align: center; background: #d7e6f5; font-size: 12px; letter-spacing: 0.5px;">Major</th>
                        </tr>
                        <tr style="background: #edf4fc; color: #1a4980; font-weight: bold; border-bottom: 1px solid #4a7c59;">
                            <th style="border: 1px solid #4a7c59; padding: 4px 6px; text-align: center; width: 85px;">Emer.</th>
                            <th style="border: 1px solid #4a7c59; padding: 4px 6px; text-align: center; width: 85px;">Elective</th>
                            <th style="border: 1px solid #4a7c59; padding: 4px 6px; text-align: center; width: 85px;">Septic</th>
                            <th style="border: 1px solid #4a7c59; padding: 4px 6px; text-align: center; width: 95px; background: #e0ecf8;">Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rowsHtml}
                    </tbody>
                    <tfoot>
                        <tr style="background: #c8e6c9 !important; color: #1b5e20; font-weight: bold; border-top: 2px solid #4a7c59; border-bottom: 2px solid #4a7c59;">
                            <td style="border: 1px solid #4a7c59; padding: 5px 6px; text-align: center;"></td>
                            <td style="border: 1px solid #4a7c59; padding: 5px 10px; text-align: left;">Total</td>
                            <td style="border: 1px solid #4a7c59; padding: 5px 6px; text-align: center;">${sumEmer}</td>
                            <td style="border: 1px solid #4a7c59; padding: 5px 6px; text-align: center;">${sumElective}</td>
                            <td style="border: 1px solid #4a7c59; padding: 5px 6px; text-align: center;">${sumSeptic}</td>
                            <td style="border: 1px solid #4a7c59; padding: 5px 6px; text-align: center; font-weight: bold; background: #b9e0ba;">${sumTotal}</td>
                        </tr>
                    </tfoot>
                </table>
            `;
        } else {
            // Minor: S.No. | Department | IPD Minor (Emer, Elective, Septic, Total) | OPD Minor (Emer, Elective, Septic, Total) | Min.Total
            const deptStats = {};
            allDepts.forEach(d => {
                deptStats[d] = {
                    ipd_emer: 0,
                    ipd_elective: 0,
                    ipd_septic: 0,
                    ipd_total: 0,
                    opd_emer: 0,
                    opd_elective: 0,
                    opd_septic: 0,
                    opd_total: 0,
                    min_total: 0
                };
            });

            rows.forEach(r => {
                const d = mapRecordToDept(r.op_dept, r.diagnosis, r.procedure);
                if (!deptStats[d]) {
                    deptStats[d] = {
                        ipd_emer: 0, ipd_elective: 0, ipd_septic: 0, ipd_total: 0,
                        opd_emer: 0, opd_elective: 0, opd_septic: 0, opd_total: 0,
                        min_total: 0
                    };
                }

                const isIPD = (r.patient_type || '').toUpperCase() === 'IPD' || (r.reg_no || '').toUpperCase().startsWith('IP');
                const src = (r.ot_source || '').trim().toLowerCase();
                let cat = 'Elective';
                if (src.includes('emerg')) cat = 'Emergency';
                else if (src.includes('sept')) cat = 'Septic';

                if (isIPD) {
                    if (cat === 'Emergency') deptStats[d].ipd_emer++;
                    else if (cat === 'Septic') deptStats[d].ipd_septic++;
                    else deptStats[d].ipd_elective++;
                    deptStats[d].ipd_total++;
                } else {
                    if (cat === 'Emergency') deptStats[d].opd_emer++;
                    else if (cat === 'Septic') deptStats[d].opd_septic++;
                    else deptStats[d].opd_elective++;
                    deptStats[d].opd_total++;
                }
                deptStats[d].min_total = deptStats[d].ipd_total + deptStats[d].opd_total;
            });

            let sumIpdEmer = 0, sumIpdElective = 0, sumIpdSeptic = 0, sumIpdTotal = 0;
            let sumOpdEmer = 0, sumOpdElective = 0, sumOpdSeptic = 0, sumOpdTotal = 0;
            let grandMinTotal = 0;
            let rowsHtml = '';

            allDepts.forEach((d, idx) => {
                const st = deptStats[d];
                sumIpdEmer += st.ipd_emer;
                sumIpdElective += st.ipd_elective;
                sumIpdSeptic += st.ipd_septic;
                sumIpdTotal += st.ipd_total;

                sumOpdEmer += st.opd_emer;
                sumOpdElective += st.opd_elective;
                sumOpdSeptic += st.opd_septic;
                sumOpdTotal += st.opd_total;

                grandMinTotal += st.min_total;

                const bg = idx % 2 === 1 ? '#fafdff' : '#ffffff';
                rowsHtml += `
                    <tr style="background: ${bg};">
                        <td style="border: 1px solid #4a7c59; padding: 3px 5px; text-align: center; color: #333;">${idx + 1}</td>
                        <td style="border: 1px solid #4a7c59; padding: 3px 8px; text-align: left; font-weight: 500; color: #111;">${d}</td>
                        <!-- IPD Minor -->
                        <td style="border: 1px solid #4a7c59; padding: 3px 5px; text-align: center; color: ${st.ipd_emer > 0 ? '#b30000; font-weight: bold;' : '#333;'}">${st.ipd_emer}</td>
                        <td style="border: 1px solid #4a7c59; padding: 3px 5px; text-align: center; color: #333;">${st.ipd_elective}</td>
                        <td style="border: 1px solid #4a7c59; padding: 3px 5px; text-align: center; color: #333;">${st.ipd_septic}</td>
                        <td style="border: 1px solid #4a7c59; padding: 3px 5px; text-align: center; font-weight: bold; background: #f2f7fc; color: #004080;">${st.ipd_total}</td>
                        <!-- OPD Minor -->
                        <td style="border: 1px solid #4a7c59; padding: 3px 5px; text-align: center; color: ${st.opd_emer > 0 ? '#b30000; font-weight: bold;' : '#333;'}">${st.opd_emer}</td>
                        <td style="border: 1px solid #4a7c59; padding: 3px 5px; text-align: center; color: #333;">${st.opd_elective}</td>
                        <td style="border: 1px solid #4a7c59; padding: 3px 5px; text-align: center; color: #333;">${st.opd_septic}</td>
                        <td style="border: 1px solid #4a7c59; padding: 3px 5px; text-align: center; font-weight: bold; background: #f2f7fc; color: #004080;">${st.opd_total}</td>
                        <!-- Min.Total -->
                        <td style="border: 1px solid #4a7c59; padding: 3px 6px; text-align: center; font-weight: bold; background: #eaf1fb; color: #111;">${st.min_total}</td>
                    </tr>
                `;
            });

            container.innerHTML = `
                <table style="width: 100%; border-collapse: collapse; font-size: 11px; font-family: Cambria, Georgia, 'Times New Roman', serif; background: white;">
                    <thead>
                        <tr style="background: #e4effc; color: #1a4980; font-weight: bold; border-top: 1px solid #4a7c59; border-bottom: 1px solid #4a7c59;">
                            <th rowspan="2" style="border: 1px solid #4a7c59; padding: 5px 6px; text-align: center; width: 40px;">S.No.</th>
                            <th rowspan="2" style="border: 1px solid #4a7c59; padding: 5px 8px; text-align: left; min-width: 170px;">Department</th>
                            <th colspan="4" style="border: 1px solid #4a7c59; padding: 5px 6px; text-align: center; background: #d7e6f5; font-size: 12px; letter-spacing: 0.5px;">IPD Minor</th>
                            <th colspan="4" style="border: 1px solid #4a7c59; padding: 5px 6px; text-align: center; background: #e0ecf8; font-size: 12px; letter-spacing: 0.5px;">OPD Minor</th>
                            <th rowspan="2" style="border: 1px solid #4a7c59; padding: 5px 6px; text-align: center; width: 80px; background: #cce0f5; font-size: 12px;">Min.Total</th>
                        </tr>
                        <tr style="background: #edf4fc; color: #1a4980; font-weight: bold; border-bottom: 1px solid #4a7c59;">
                            <!-- IPD Minor -->
                            <th style="border: 1px solid #4a7c59; padding: 4px 5px; text-align: center; width: 55px;">Emer.</th>
                            <th style="border: 1px solid #4a7c59; padding: 4px 5px; text-align: center; width: 55px;">Elective</th>
                            <th style="border: 1px solid #4a7c59; padding: 4px 5px; text-align: center; width: 55px;">Septic</th>
                            <th style="border: 1px solid #4a7c59; padding: 4px 5px; text-align: center; width: 60px; background: #e0ecf8;">Total</th>
                            <!-- OPD Minor -->
                            <th style="border: 1px solid #4a7c59; padding: 4px 5px; text-align: center; width: 55px;">Emer.</th>
                            <th style="border: 1px solid #4a7c59; padding: 4px 5px; text-align: center; width: 55px;">Elective</th>
                            <th style="border: 1px solid #4a7c59; padding: 4px 5px; text-align: center; width: 55px;">Septic</th>
                            <th style="border: 1px solid #4a7c59; padding: 4px 5px; text-align: center; width: 60px; background: #e0ecf8;">Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rowsHtml}
                    </tbody>
                    <tfoot>
                        <tr style="background: #c8e6c9 !important; color: #1b5e20; font-weight: bold; border-top: 2px solid #4a7c59; border-bottom: 2px solid #4a7c59;">
                            <td style="border: 1px solid #4a7c59; padding: 5px 6px; text-align: center;"></td>
                            <td style="border: 1px solid #4a7c59; padding: 5px 8px; text-align: left;">Total</td>
                            <!-- IPD -->
                            <td style="border: 1px solid #4a7c59; padding: 5px 5px; text-align: center;">${sumIpdEmer}</td>
                            <td style="border: 1px solid #4a7c59; padding: 5px 5px; text-align: center;">${sumIpdElective}</td>
                            <td style="border: 1px solid #4a7c59; padding: 5px 5px; text-align: center;">${sumIpdSeptic}</td>
                            <td style="border: 1px solid #4a7c59; padding: 5px 5px; text-align: center;">${sumIpdTotal}</td>
                            <!-- OPD -->
                            <td style="border: 1px solid #4a7c59; padding: 5px 5px; text-align: center;">${sumOpdEmer}</td>
                            <td style="border: 1px solid #4a7c59; padding: 5px 5px; text-align: center;">${sumOpdElective}</td>
                            <td style="border: 1px solid #4a7c59; padding: 5px 5px; text-align: center;">${sumOpdSeptic}</td>
                            <td style="border: 1px solid #4a7c59; padding: 5px 5px; text-align: center;">${sumOpdTotal}</td>
                            <!-- Min.Total -->
                            <td style="border: 1px solid #4a7c59; padding: 5px 6px; text-align: center; font-weight: bold; background: #b9e0ba;">${grandMinTotal}</td>
                        </tr>
                    </tfoot>
                </table>
            `;
        }
    } catch (err) {
        console.error("Error loading operation census:", err);
        container.innerHTML = `<div style="text-align: center; padding: 30px; color: #dc3545; font-size: 12px;"><i class="fa-solid fa-triangle-exclamation"></i> Failed to generate operation census report.</div>`;
    }
}

function printOperationCensusReport() {
    const tableContainer = document.getElementById('opCenTableContainer');
    if (!tableContainer) return;

    const fromDate = document.getElementById('op_cen_from_date')?.value || '';
    const toDate = document.getElementById('op_cen_to_date')?.value || '';
    const opType = document.getElementById('op_cen_type')?.value || 'Major';

    const printWin = window.open('', '_blank', 'width=1100,height=700');
    if (!printWin) {
        alert("Please allow popups to print the report.");
        return;
    }

    const fromFormatted = formatCensusDisplayDate(fromDate);
    const toFormatted = formatCensusDisplayDate(toDate);

    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Operation Census Report (${opType})</title>
            <style>
                @page {
                    size: landscape;
                    margin: 10mm;
                }
                body {
                    font-family: Cambria, Georgia, "Times New Roman", serif;
                    margin: 0;
                    padding: 10px;
                    color: #000;
                }
                .report-header {
                    text-align: center;
                    margin-bottom: 12px;
                    border-bottom: 2px solid #004080;
                    padding-bottom: 8px;
                }
                .report-header h2 {
                    margin: 0 0 4px 0;
                    font-size: 18px;
                    color: #004080;
                    text-transform: uppercase;
                }
                .report-header h3 {
                    margin: 0 0 4px 0;
                    font-size: 14px;
                    color: #1a4980;
                }
                .report-header .subtext {
                    font-size: 11px;
                    color: #444;
                    font-weight: 600;
                }
                table {
                    width: 100%;
                    border-collapse: collapse;
                    font-size: 11px;
                }
                th, td {
                    border: 1px solid #4a7c59 !important;
                    padding: 5px 6px;
                }
                th {
                    background: #e4effc !important;
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                }
                tfoot tr {
                    background: #c8e6c9 !important;
                    color: #1b5e20 !important;
                    font-weight: bold;
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                }
            </style>
        </head>
        <body>
            <div class="report-header">
                <h2>SHREE HOSPITAL & RESEARCH INSTITUTE</h2>
                <h3>OT DEPARTMENT - OPERATION CENSUS REPORT (${opType.toUpperCase()})</h3>
                <div class="subtext">From Date: ${fromFormatted} &nbsp;|&nbsp; To Date: ${toFormatted} &nbsp;|&nbsp; Generated On: ${new Date().toLocaleDateString('en-GB')} ${new Date().toLocaleTimeString()}</div>
            </div>
            ${tableContainer.innerHTML}
            <script>
                window.onload = function() {
                    window.print();
                };
            </script>
        </body>
        </html>
    `);
    printWin.document.close();
}

// ------------------------------------------
// 3. BIRTH DETAIL REPORT
// ------------------------------------------
function openBirthDetailReport() {
    // Uses the comprehensive deliveryReportWindow
    openWindow('deliveryReportWindow', 'Birth Detail Report');
    const titleEl = document.getElementById('deliveryReportWindowTitle');
    if (titleEl) titleEl.innerText = 'Birth Detail Report';
    
    setDateDefaults('del_rep_from_date', 'del_rep_to_date');
    loadDeliveryReport();
}

// ------------------------------------------
// 4. BIRTH SUMMARY REPORT
// ------------------------------------------
function openBirthSummaryReport() {
    openWindow('birthSummaryReportWindow', 'Birth Summary Report');
    setDateDefaults('birth_sum_from_date', 'birth_sum_to_date');
    loadBirthSummaryReport();
}

async function loadBirthSummaryReport() {
    const fromDate = document.getElementById('birth_sum_from_date')?.value || '';
    const toDate = document.getElementById('birth_sum_to_date')?.value || '';

    const params = new URLSearchParams();
    if (fromDate) params.append('from_date', fromDate);
    if (toDate) params.append('to_date', toDate);

    try {
        const res = await fetch(`/api/reports/birth_summary?${params.toString()}`);
        const result = await res.json();

        if (result.success && result.data) {
            const { deliveries, children, totals } = result.data;

            // KPIs
            document.getElementById('bs_kpi_total_del').innerText = totals.total_deliveries || 0;
            document.getElementById('bs_kpi_total_born').innerText = totals.total_born || 0;
            document.getElementById('bs_kpi_total_alive').innerText = totals.total_alive || 0;
            document.getElementById('bs_kpi_total_dead').innerText = totals.total_dead || 0;

            // Delivery Types Table
            const dtBody = document.getElementById('birthSumDelTypeTbody');
            if (dtBody) {
                dtBody.innerHTML = '';
                if (deliveries && deliveries.length > 0) {
                    const totalDels = totals.total_deliveries || 1;
                    deliveries.forEach((d, idx) => {
                        const pct = ((d.count / totalDels) * 100).toFixed(1);
                        dtBody.innerHTML += `
                            <tr style="border-bottom: 1px solid #eee;">
                                <td style="padding: 6px; font-weight: 600; color: #004080;">${d.delivery_type || 'Unspecified'}</td>
                                <td style="padding: 6px; text-align: center; font-weight: bold;">${d.count}</td>
                                <td style="padding: 6px; text-align: right;">${pct}%</td>
                            </tr>
                        `;
                    });
                } else {
                    dtBody.innerHTML = `<tr><td colspan="3" style="text-align: center; padding: 15px; color: #777;">No records</td></tr>`;
                }
            }

            // Children Gender Table
            const chBody = document.getElementById('birthSumGenderTbody');
            if (chBody) {
                chBody.innerHTML = '';
                if (children && children.length > 0) {
                    const totalCh = children.reduce((acc, c) => acc + c.count, 0) || 1;
                    children.forEach((c) => {
                        const pct = ((c.count / totalCh) * 100).toFixed(1);
                        chBody.innerHTML += `
                            <tr style="border-bottom: 1px solid #eee;">
                                <td style="padding: 6px; font-weight: 600; color: #004080;">${c.sex || 'Unspecified'}</td>
                                <td style="padding: 6px; text-align: center; font-weight: bold;">${c.count}</td>
                                <td style="padding: 6px; text-align: right;">${pct}%</td>
                            </tr>
                        `;
                    });
                } else {
                    chBody.innerHTML = `<tr><td colspan="3" style="text-align: center; padding: 15px; color: #777;">No child records</td></tr>`;
                }
            }
        }
    } catch (err) {
        console.error("Error loading birth summary:", err);
    }
}

function resetBirthSummaryReport() {
    setDateDefaults('birth_sum_from_date', 'birth_sum_to_date');
    loadBirthSummaryReport();
}

// ------------------------------------------
// 5. DELIVERY CENSUS REPORT
// ------------------------------------------
function openDeliveryCensusReport() {
    openWindow('deliveryCensusReportWindow', 'Delivery Census Report');
    setDateDefaults('del_cen_from_date', 'del_cen_to_date');
    loadDeliveryCensusReport();
}

async function loadDeliveryCensusReport() {
    const tbody = document.getElementById('delCenReportTbody');
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; padding: 25px; color: #666;"><i class="fa-solid fa-spinner fa-spin"></i> Generating Delivery Census...</td></tr>`;

    const fromDate = document.getElementById('del_cen_from_date')?.value || '';
    const toDate = document.getElementById('del_cen_to_date')?.value || '';
    const type = document.getElementById('del_cen_type')?.value || '';

    const params = new URLSearchParams();
    if (fromDate) params.append('from_date', fromDate);
    if (toDate) params.append('to_date', toDate);
    if (type) params.append('delivery_type', type);

    try {
        const res = await fetch(`/api/reports/delivery_census?${params.toString()}`);
        const data = await res.json();

        if (data.success && data.data && data.data.length > 0) {
            tbody.innerHTML = '';
            let totalDels = 0, totalNormal = 0, totalLscs = 0, totalOther = 0, totalMale = 0, totalFemale = 0;

            data.data.forEach((row, idx) => {
                totalDels += Number(row.total_deliveries || 0);
                totalNormal += Number(row.normal_count || 0);
                totalLscs += Number(row.lscs_count || 0);
                totalOther += Number(row.other_count || 0);
                totalMale += Number(row.male_count || 0);
                totalFemale += Number(row.female_count || 0);

                let formattedDate = row.delivery_date || '-';
                if (window.GlobalDateUtils && typeof window.GlobalDateUtils.formatDate === 'function') {
                    formattedDate = window.GlobalDateUtils.formatDate(formattedDate);
                } else if (formattedDate.includes('-') && formattedDate.length === 10) {
                    const parts = formattedDate.split('-');
                    formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
                }

                const tr = document.createElement('tr');
                tr.style.borderBottom = '1px solid #e1e8ed';
                if (idx % 2 === 1) tr.style.background = '#f9fbfe';
                tr.innerHTML = `
                    <td style="padding: 7px 6px; text-align: center; border-right: 1px solid #e1e8ed;">${idx + 1}</td>
                    <td style="padding: 7px 6px; font-weight: 600; color: #004080; border-right: 1px solid #e1e8ed;">${formattedDate}</td>
                    <td style="padding: 7px 6px; text-align: center; font-weight: bold; border-right: 1px solid #e1e8ed;">${row.total_deliveries}</td>
                    <td style="padding: 7px 6px; text-align: center; border-right: 1px solid #e1e8ed; color: #155724; font-weight: 600;">${row.normal_count}</td>
                    <td style="padding: 7px 6px; text-align: center; border-right: 1px solid #e1e8ed; color: #0d47a1; font-weight: 600;">${row.lscs_count}</td>
                    <td style="padding: 7px 6px; text-align: center; border-right: 1px solid #e1e8ed;">${row.other_count}</td>
                    <td style="padding: 7px 6px; text-align: center; border-right: 1px solid #e1e8ed;">${row.male_count}</td>
                    <td style="padding: 7px 6px; text-align: center;">${row.female_count}</td>
                `;
                tbody.appendChild(tr);
            });

            // Summary Totals
            const tfoot = document.getElementById('delCenReportTfoot');
            if (tfoot) {
                tfoot.innerHTML = `
                    <tr style="background: #e6f0fa; font-weight: bold; border-top: 2px solid #004080;">
                        <td colspan="2" style="padding: 8px 6px; text-align: right; border-right: 1px solid #c0d8f0;">TOTAL PERIOD CENSUS:</td>
                        <td style="padding: 8px 6px; text-align: center; border-right: 1px solid #c0d8f0;">${totalDels}</td>
                        <td style="padding: 8px 6px; text-align: center; border-right: 1px solid #c0d8f0; color: #155724;">${totalNormal}</td>
                        <td style="padding: 8px 6px; text-align: center; border-right: 1px solid #c0d8f0; color: #0d47a1;">${totalLscs}</td>
                        <td style="padding: 8px 6px; text-align: center; border-right: 1px solid #c0d8f0;">${totalOther}</td>
                        <td style="padding: 8px 6px; text-align: center; border-right: 1px solid #c0d8f0;">${totalMale}</td>
                        <td style="padding: 8px 6px; text-align: center;">${totalFemale}</td>
                    </tr>
                `;
            }
            document.getElementById('delCenReportSummary').innerText = `Total Days: ${data.data.length} | Total Deliveries: ${totalDels}`;
        } else {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; padding: 30px; color: #777;">No delivery census data found for selected period.</td></tr>`;
            const tfoot = document.getElementById('delCenReportTfoot');
            if (tfoot) tfoot.innerHTML = '';
            document.getElementById('delCenReportSummary').innerText = `Total Deliveries: 0`;
        }
    } catch (err) {
        console.error("Error loading delivery census:", err);
        tbody.innerHTML = `<tr><td colspan="8" style="text-align: center; padding: 25px; color: red;">Failed to generate delivery census.</td></tr>`;
    }
}

function resetDeliveryCensusReport() {
    setDateDefaults('del_cen_from_date', 'del_cen_to_date');
    if (document.getElementById('del_cen_type')) document.getElementById('del_cen_type').value = '';
    loadDeliveryCensusReport();
}
