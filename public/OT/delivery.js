document.addEventListener('DOMContentLoaded', () => {
    makeDraggable('deliveryEntryWindow', 'deliveryEntryWindowHeader');
    makeDraggable('deliveryReportWindow', 'deliveryReportWindowHeader');
    
    // Set default date
    const dateEl = document.getElementById('del_date');
    if (dateEl) dateEl.value = new Date().toISOString().split('T')[0];
});

async function searchDeliveryPatient() {
    const ipdNo = document.getElementById('del_search_ipd').value.trim();
    if (!ipdNo) {
        alert("Please enter Patient IPD No.");
        return;
    }

    try {
        // Fetch Patient details
        const patRes = await fetch(`/api/patient/search_reg_for_ot?regNo=${encodeURIComponent(ipdNo)}`);
        const patData = await patRes.json();

        if (patData.success && (patData.data || patData.patient)) {
            const p = patData.data || patData.patient;
            document.getElementById('del_cr_no').value = p.uhid || p.cr_no || '';
            document.getElementById('del_admit_date').value = p.admission_date || p.mlc_date || p.created_at || '';
            document.getElementById('del_city').value = p.city || '';
            document.getElementById('del_patient_name').value = p.patient_name || '';
            document.getElementById('del_state').value = p.state || '';
            document.getElementById('del_dept').value = p.department_name || p.department || '';
            document.getElementById('del_guardian').value = p.guardian_name || p.care_of || '';
            document.getElementById('del_consultant').value = p.doctor_name || p.consultant || '';
            document.getElementById('del_address').value = p.address || p.village || '';
            document.getElementById('del_age').value = p.age || '';
            document.getElementById('del_sex').value = p.gender || p.sex || '';
            document.getElementById('del_bed').value = p.bed_no || p.bed_number || '';

            // Check if Delivery Entry already exists
            const delRes = await fetch(`/api/delivery/search_entry?ipd_no=${encodeURIComponent(ipdNo)}`);
            const delData = await delRes.json();

            if (delData.success && delData.data) {
                alert("Delivery Entry already exists for this IPD No. Loading existing entry...");
                loadDeliveryEntry(delData.data, delData.children || []);
            } else {
                // Clear any existing delivery data to start fresh for this IPD
                document.getElementById('del_entry_id').value = '';

                document.getElementById('delSaveBtn').innerHTML = '<i class="fa-solid fa-save"></i> Save';
            }
        } else {
            alert("Patient IPD record not found.");
            clearDeliveryForm();
        }
    } catch (error) {
        console.error("Error searching delivery patient:", error);
        alert("Database/API failure.");
    }
}

function loadDeliveryEntry(record, children) {
    document.getElementById('del_entry_id').value = record.id;
    document.getElementById('del_source').value = record.source || '';
    
    // Diagnosis
    if (document.getElementById('del_diagnosis')) {
        document.getElementById('del_diagnosis').value = record.diagnosis || '';
    }

    document.getElementById('del_surgeon1').value = record.surgeon1 || '';
    document.getElementById('del_surgeon2').value = record.surgeon2 || '';
    document.getElementById('del_anaesthetist').value = record.anaesthetist || '';
    document.getElementById('del_asst_anaesthetist').value = record.asst_anaesthetist || '';
    document.getElementById('del_type').value = record.delivery_type || '';
    document.getElementById('del_date').value = record.delivery_date || '';
    document.getElementById('del_time').value = record.delivery_time || '';
    document.getElementById('del_remark').value = record.remark || '';
    
    // Child details (Child 1 & Child 2)
    if (children && children.length > 0) {
        if (document.getElementById('del_child_weight')) {
            document.getElementById('del_child_weight').value = children[0].weight || '';
        }
        if (document.getElementById('del_child_sex')) {
            document.getElementById('del_child_sex').value = children[0].sex || '';
        }
    } else {
        if (document.getElementById('del_child_weight')) document.getElementById('del_child_weight').value = '';
        if (document.getElementById('del_child_sex')) document.getElementById('del_child_sex').value = '';
    }

    if (children && children.length > 1) {
        if (document.getElementById('del_child_weight_2')) {
            document.getElementById('del_child_weight_2').value = children[1].weight || '';
        }
        if (document.getElementById('del_child_sex_2')) {
            document.getElementById('del_child_sex_2').value = children[1].sex || '';
        }
    } else {
        if (document.getElementById('del_child_weight_2')) document.getElementById('del_child_weight_2').value = '';
        if (document.getElementById('del_child_sex_2')) document.getElementById('del_child_sex_2').value = '';
    }

    document.getElementById('delSaveBtn').innerHTML = '<i class="fa-solid fa-save"></i> Update';

}

async function saveDeliveryEntry() {
    const ipdNo = document.getElementById('del_search_ipd').value.trim();
    if (!ipdNo) {
        alert("IPD No. is required.");
        return;
    }

    const diagnosis = document.getElementById('del_diagnosis') ? document.getElementById('del_diagnosis').value.trim() : '';
    if (!diagnosis) {
        alert("Diagnosis is required.");
        if (document.getElementById('del_diagnosis')) document.getElementById('del_diagnosis').focus();
        return;
    }

    const surgeon1 = document.getElementById('del_surgeon1').value.trim();
    const delDate = document.getElementById('del_date').value;
    const delType = document.getElementById('del_type').value;

    if (!surgeon1) { alert("Surgeon Name 1 is required."); return; }
    if (!delDate) { alert("Delivery Date is required."); return; }
    if (!delType) { alert("Delivery Type is required."); return; }

    const children = [];
    const weight1 = document.getElementById('del_child_weight') ? document.getElementById('del_child_weight').value.trim() : '';
    const sex1 = document.getElementById('del_child_sex') ? document.getElementById('del_child_sex').value : '';
    if (sex1 || weight1) {
        children.push({ sex: sex1 || 'Other', weight: weight1 || '' });
    }

    const weight2 = document.getElementById('del_child_weight_2') ? document.getElementById('del_child_weight_2').value.trim() : '';
    const sex2 = document.getElementById('del_child_sex_2') ? document.getElementById('del_child_sex_2').value : '';
    if (sex2 || weight2) {
        children.push({ sex: sex2 || 'Other', weight: weight2 || '' });
    }

    const payload = {
        id: document.getElementById('del_entry_id').value,
        ipd_no: ipdNo,
        cr_no: document.getElementById('del_cr_no').value,
        source: document.getElementById('del_source').value,
        patient_status: 'Delivered',
        diagnosis: diagnosis,
        surgeon1,
        surgeon2: document.getElementById('del_surgeon2').value,
        anaesthetist: document.getElementById('del_anaesthetist').value,
        asst_anaesthetist: document.getElementById('del_asst_anaesthetist').value,
        born_child: children.length || 1,
        alive_child: children.length || 1,
        dead_child: 0,
        last_child_age: '',
        delivery_date: delDate,
        delivery_time: document.getElementById('del_time').value,
        delivery_type: delType,
        father_name: '',
        father_age: '',
        father_nationality: '',
        father_religion: '',
        father_qualification: '',
        mother_nationality: '',
        mother_religion: '',
        mother_qualification: '',
        remark: document.getElementById('del_remark').value,
        children: children
    };

    try {
        const response = await fetch('/api/delivery/save_entry', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        
        const data = await response.json();
        
        if (data.success) {
            alert(payload.id ? "Delivery Entry Updated Successfully." : "Delivery Entry Saved Successfully.");
            // Reload it
            document.getElementById('del_entry_id').value = data.id || payload.id;
            document.getElementById('delSaveBtn').innerHTML = '<i class="fa-solid fa-save"></i> Update';


            // Refresh report if report table is open
            if (document.getElementById('deliveryReportWindow') && document.getElementById('deliveryReportWindow').style.display === 'flex') {
                loadDeliveryReport();
            }
        } else {
            alert("Save failed: " + (data.message || 'Unknown error'));
        }
    } catch (error) {
        console.error("Error saving delivery:", error);
        alert("Database/API failure.");
    }
}

async function deleteDeliveryEntry() {
    const entryId = document.getElementById('del_entry_id').value;
    if (!entryId) return;

    if (!confirm("Are you sure you want to delete this Delivery Entry?")) {
        return;
    }

    try {
        const response = await fetch(`/api/delivery/delete_entry?id=${entryId}`, { method: 'DELETE' });
        const data = await response.json();
        
        if (data.success) {
            alert("Delivery Entry Deleted Successfully.");
            clearDeliveryForm();
            document.getElementById('del_search_ipd').value = '';
            
            // Refresh report if report table is open
            if (document.getElementById('deliveryReportWindow') && document.getElementById('deliveryReportWindow').style.display === 'flex') {
                loadDeliveryReport();
            }
        } else {
            alert("Delete failed: " + (data.message || 'Unknown error'));
        }
    } catch (error) {
        console.error("Error deleting delivery:", error);
        alert("Database/API failure.");
    }
}

function clearDeliveryForm() {
    // Keep search IPD No, clear everything else
    document.getElementById('del_source').value = '';
    
    // Patient Info
    const pFields = ['cr_no', 'admit_date', 'city', 'patient_name', 'state', 'dept', 'guardian', 'consultant', 'address', 'age', 'sex', 'bed'];
    pFields.forEach(f => {
        const el = document.getElementById('del_' + f);
        if (el) el.value = '';
    });

    // Diagnosis
    if (document.getElementById('del_diagnosis')) {
        document.getElementById('del_diagnosis').value = '';
    }

    // Delivery & Child Details
    ['surgeon1', 'surgeon2', 'anaesthetist', 'asst_anaesthetist'].forEach(f => {
        const el = document.getElementById('del_' + f);
        if (el) el.value = '';
    });
    
    const delTypeEl = document.getElementById('del_type');
    if (delTypeEl) delTypeEl.value = '';

    const delTimeEl = document.getElementById('del_time');
    if (delTimeEl) delTimeEl.value = '';

    const delDateEl = document.getElementById('del_date');
    if (delDateEl) delDateEl.value = new Date().toISOString().split('T')[0];

    const weightEl = document.getElementById('del_child_weight');
    if (weightEl) weightEl.value = '';

    const sexEl = document.getElementById('del_child_sex');
    if (sexEl) sexEl.value = '';

    const weightEl2 = document.getElementById('del_child_weight_2');
    if (weightEl2) weightEl2.value = '';

    const sexEl2 = document.getElementById('del_child_sex_2');
    if (sexEl2) sexEl2.value = '';

    const remarkEl = document.getElementById('del_remark');
    if (remarkEl) remarkEl.value = '';

    // Buttons & Hidden
    document.getElementById('del_entry_id').value = '';
    document.getElementById('delSaveBtn').innerHTML = '<i class="fa-solid fa-save"></i> Save';

}

function generateChildRows() {
    // Kept for backward compatibility if invoked
}

// ==========================================
// DELIVERY REPORT FUNCTIONALITY
// ==========================================

function openDeliveryReport() {
    openWindow('deliveryReportWindow', 'Delivery Report');
    
    // Set default dates (last 30 days to today)
    const today = new Date().toISOString().split('T')[0];
    const prevDate = new Date();
    prevDate.setDate(prevDate.getDate() - 30);
    const fromStr = prevDate.toISOString().split('T')[0];

    const fromEl = document.getElementById('del_rep_from_date');
    const toEl = document.getElementById('del_rep_to_date');
    if (fromEl && !fromEl.value) fromEl.value = fromStr;
    if (toEl && !toEl.value) toEl.value = today;

    loadDeliveryReport();
}

async function loadDeliveryReport() {
    const tbody = document.getElementById('deliveryReportTbody');
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="10" style="text-align: center; padding: 20px; color: #666;"><i class="fa-solid fa-spinner fa-spin"></i> Loading Delivery Records...</td></tr>`;

    const fromDate = document.getElementById('del_rep_from_date') ? document.getElementById('del_rep_from_date').value : '';
    const toDate = document.getElementById('del_rep_to_date') ? document.getElementById('del_rep_to_date').value : '';
    const type = document.getElementById('del_rep_type') ? document.getElementById('del_rep_type').value : '';
    const search = document.getElementById('del_rep_search') ? document.getElementById('del_rep_search').value.trim() : '';

    const params = new URLSearchParams();
    if (fromDate) params.append('from_date', fromDate);
    if (toDate) params.append('to_date', toDate);
    if (type) params.append('delivery_type', type);
    if (search) params.append('search', search);

    try {
        const response = await fetch(`/api/delivery/report?${params.toString()}`);
        const result = await response.json();

        if (result.success && result.data && result.data.length > 0) {
            tbody.innerHTML = '';
            result.data.forEach((row, idx) => {
                const tr = document.createElement('tr');
                tr.style.borderBottom = '1px solid #e1e8ed';
                if (idx % 2 === 1) tr.style.background = '#f9fbfe';
                
                // Format date as DD-MM-YYYY if available
                let formattedDate = row.delivery_date || '-';
                if (window.GlobalDateUtils && typeof window.GlobalDateUtils.formatDate === 'function') {
                    formattedDate = window.GlobalDateUtils.formatDate(formattedDate);
                } else if (formattedDate.includes('-') && formattedDate.length === 10) {
                    const parts = formattedDate.split('-');
                    formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
                }

                tr.innerHTML = `
                    <td style="padding: 8px 10px; text-align: center; border-right: 1px solid #e1e8ed;">${idx + 1}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.cr_no || '-'}</td>
                    <td style="padding: 8px 10px; font-weight: 600; color: #004080; border-right: 1px solid #e1e8ed;">${row.ipd_no || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.admission_date || '-'}</td>
                    <td style="padding: 8px 10px; font-weight: bold; border-right: 1px solid #e1e8ed;">${row.patient_name || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.age || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.father_name || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.address || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed; background: #eef6fd; font-weight: 700; color: #0d47a1;">${row.diagnosis || '<span style="color:#999;font-weight:normal;">-</span>'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.surgeon1 || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${formattedDate}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.delivery_type || '-'}</td>
                    <td style="padding: 8px 10px; border-right: 1px solid #e1e8ed;">${row.baby_sex || '-'}</td>
                    <td style="padding: 8px 10px; text-align: center;">${row.baby_weight || '-'}</td>
                `;
                tbody.appendChild(tr);
            });
            document.getElementById('delReportSummary').innerText = `Total Records: ${result.data.length}`;
        } else {
            tbody.innerHTML = `<tr><td colspan="14" style="text-align: center; padding: 25px; color: #777;">No Delivery records found matching the criteria.</td></tr>`;
            document.getElementById('delReportSummary').innerText = 'Total Records: 0';
        }
    } catch (err) {
        console.error("Error loading delivery report:", err);
        tbody.innerHTML = `<tr><td colspan="14" style="text-align: center; padding: 20px; color: red;">Failed to load delivery report.</td></tr>`;
    }
}

function resetDeliveryReportFilters() {
    if (document.getElementById('del_rep_from_date')) document.getElementById('del_rep_from_date').value = '';
    if (document.getElementById('del_rep_to_date')) document.getElementById('del_rep_to_date').value = '';
    if (document.getElementById('del_rep_type')) document.getElementById('del_rep_type').value = '';
    if (document.getElementById('del_rep_search')) document.getElementById('del_rep_search').value = '';
    loadDeliveryReport();
}

async function editDeliveryFromReport(ipdNo) {
    closeWindow('deliveryReportWindow');
    openWindow('deliveryEntryWindow', 'Delivery Entry');
    document.getElementById('del_search_ipd').value = ipdNo;
    await searchDeliveryPatient();
}

function printDeliveryReport() {
    const table = document.getElementById('deliveryReportTable');
    if (!table) return;

    const fromDate = document.getElementById('del_rep_from_date') ? document.getElementById('del_rep_from_date').value : '';
    const toDate = document.getElementById('del_rep_to_date') ? document.getElementById('del_rep_to_date').value : '';
    const dateRange = (fromDate || toDate) ? `(${fromDate || 'Start'} to ${toDate || 'Today'})` : '';

    const printWin = window.open('', '_blank');
    printWin.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Delivery Report</title>
            <style>
                body { font-family: Cambria, Georgia, "Times New Roman", serif; font-size: 12px; margin: 20px; }
                h2 { text-align: center; margin-bottom: 5px; color: #004080; }
                p.sub { text-align: center; margin-top: 0; color: #555; font-size: 11px; }
                table { width: 100%; border-collapse: collapse; margin-top: 15px; }
                th, td { border: 1px solid #999; padding: 6px; text-align: left; }
                th { background-color: #e6f0fa; font-weight: bold; }
                th:last-child, td:last-child { display: none; } /* Hide action button in print */
                @media print {
                    button { display: none; }
                }
            </style>
        </head>
        <body>
            <h2>Hospital Delivery Report</h2>
            <p class="sub">Generated on: ${new Date().toLocaleString()} ${dateRange}</p>
            ${table.outerHTML}
            <script>
                window.onload = function() { window.print(); }
            <\/script>
        </body>
        </html>
    `);
    printWin.document.close();
}
