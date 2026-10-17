
function formatGlobalDate(dateInput) {
    if (!dateInput) return '';
    if (window.GlobalDateUtils && typeof window.GlobalDateUtils.formatDate === 'function') {
        const res = window.GlobalDateUtils.formatDate(dateInput);
        return res === 'INVALID DATE' ? dateInput : res;
    }
    const clean = String(dateInput).trim().split('T')[0].split(' ')[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
        const p = clean.split('-');
        return `${p[2]}-${p[1]}-${p[0]}`;
    }
    const d = new Date(dateInput);
    if (isNaN(d.getTime())) return dateInput;
    return String(d.getDate()).padStart(2, '0') + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + d.getFullYear();
}

const modulesList = [
    "Enquiry", "OPD", "IPD", "Billing", "Laboratory", "Radiology", 
    "M.R.D", "OT", "Doctor Desk", "Blood Bank", "Store", "Pharmacy", 
    "Dept-Store", "CSSD", "DIET", "Laundry", "MIS", "CHFM", 
    "Admin", "Save", "Edit", "TPA", "N Desk", "BME", "Approvals", "Mail & Helpdesk"
];

let selectedPermissions = {};

document.addEventListener('DOMContentLoaded', () => {
    // Generate modules HTML
    const leftDiv = document.getElementById('modules_left');
    const rightDiv = document.getElementById('modules_right');
    
    if (leftDiv && rightDiv) {
        let leftHtml = '';
        let rightHtml = '';
        
        const mid = Math.ceil(modulesList.length / 2);
        
        modulesList.forEach((mod, index) => {
            selectedPermissions[mod] = false; // default NO
            
            let html = '';
            if (mod === "Mail & Helpdesk") {
                html = `
                    <div style="border-bottom: 1px dotted #ccc; padding: 4px 0;">
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <span style="font-weight: bold;">${mod}</span>
                            <div style="display: flex; gap: 10px;">
                                <label style="cursor:pointer;"><input type="radio" name="perm_${index}" value="YES" onchange="updatePerm('${mod}', true); onMailHelpdeskParentChange(true);"> Yes</label>
                                <label style="cursor:pointer;"><input type="radio" name="perm_${index}" value="NO" checked onchange="updatePerm('${mod}', false); onMailHelpdeskParentChange(false);"> No</label>
                            </div>
                        </div>
                        <div id="cu_mh_children_wrap" style="display: none; flex-direction: column; gap: 3px; margin-top: 4px; padding: 4px 6px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 4px;">
                            <!-- 1. Mail Access -->
                            <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px dotted #cbd5e1; padding-bottom: 2px;">
                                <span style="font-size: 11px; font-weight: bold; color: #1e293b;">Mail Access</span>
                                <div style="display: flex; gap: 10px;">
                                    <label style="cursor:pointer; font-size: 11px;"><input type="radio" name="cu_can_mail" value="YES" checked> Yes</label>
                                    <label style="cursor:pointer; font-size: 11px;"><input type="radio" name="cu_can_mail" value="NO"> No</label>
                                </div>
                            </div>
                            <!-- 2. IT Complaints -->
                            <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px dotted #cbd5e1; padding-bottom: 2px;">
                                <span style="font-size: 11px; font-weight: bold; color: #1e293b;">IT Complaints</span>
                                <div style="display: flex; gap: 10px;">
                                    <label style="cursor:pointer; font-size: 11px;"><input type="radio" name="cu_can_it" value="YES"> Yes</label>
                                    <label style="cursor:pointer; font-size: 11px;"><input type="radio" name="cu_can_it" value="NO" checked> No</label>
                                </div>
                            </div>
                            <!-- 3. Maintenance -->
                            <div style="display: flex; justify-content: space-between; align-items: center; padding-bottom: 2px;">
                                <span style="font-size: 11px; font-weight: bold; color: #1e293b;">Maintenance</span>
                                <div style="display: flex; gap: 10px;">
                                    <label style="cursor:pointer; font-size: 11px;"><input type="radio" name="cu_can_maint" value="YES"> Yes</label>
                                    <label style="cursor:pointer; font-size: 11px;"><input type="radio" name="cu_can_maint" value="NO" checked> No</label>
                                </div>
                            </div>
                        </div>
                    </div>
                `;
            } else {
                html = `
                    <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px dotted #ccc; padding-bottom: 2px;">
                        <span style="font-weight: bold;">${mod}</span>
                        <div style="display: flex; gap: 10px;">
                            <label style="cursor:pointer;"><input type="radio" name="perm_${index}" value="YES" onchange="updatePerm('${mod}', true)"> Yes</label>
                            <label style="cursor:pointer;"><input type="radio" name="perm_${index}" value="NO" checked onchange="updatePerm('${mod}', false)"> No</label>
                        </div>
                    </div>
                `;
            }
            
            if (index < mid) leftHtml += html;
            else rightHtml += html;
        });
        
        leftDiv.innerHTML = leftHtml;
        rightDiv.innerHTML = rightHtml;
    }
    
    // Load departments
    fetch('/api/departments')
        .then(r => r.json())
        .then(res => {
            if (res.success) {
                const dept = document.getElementById('cu_dept');
                if (dept) {
                    res.data.forEach(d => {
                        const opt = document.createElement('option');
                        opt.value = d.id;
                        opt.innerText = d.name;
                        dept.appendChild(opt);
                    });
                }
            }
        }).catch(e => console.error("Error loading departments", e));
});

function onMailHelpdeskParentChange(isYes) {
    const wrap = document.getElementById('cu_mh_children_wrap');
    if (!wrap) return;

    if (!isYes) {
        wrap.style.display = 'none';
        wrap.querySelectorAll('input').forEach(inp => inp.disabled = true);
    } else {
        wrap.style.display = 'flex';
        wrap.querySelectorAll('input').forEach(inp => inp.disabled = false);
    }
}

function updatePerm(mod, val) {
    selectedPermissions[mod] = val;
}

function selectAllModules(isYes) {
    modulesList.forEach((mod, index) => {
        selectedPermissions[mod] = isYes;
        const radios = document.getElementsByName('perm_' + index);
        if (radios.length === 2) {
            if (isYes) radios[0].checked = true;
            else radios[1].checked = true;
        }
        if (mod === "Mail & Helpdesk") {
            onMailHelpdeskParentChange(isYes);
        }
    });
}

function clearUserForm() {
    document.getElementById('cu_username').value = '';
    document.getElementById('cu_password').value = '';
    document.getElementById('cu_repassword').value = '';
    document.getElementById('cu_billing').value = 'NO';
    document.getElementById('cu_auth').value = 'User';
    document.getElementById('cu_level').value = 'Low';
    document.getElementById('cu_loc').value = 'Location 1';
    document.getElementById('cu_type').value = 'User';
    document.getElementById('cu_dept').value = '';
    
    document.getElementById('lab_print').value = 'NO';
    document.getElementById('lab_save').value = 'NO';
    document.getElementById('lab_edit').value = 'NO';
    document.getElementById('lab_name').value = '';
    document.getElementById('lab_type').value = 'USER';
    document.getElementById('lab_designation').value = 'USER';
    
    selectAllModules(false);
    onMailHelpdeskParentChange(false);
    
    // Default child permissions: Mail = Yes, IT = No, Maintenance = No
    const cuMailYes = document.querySelector('input[name="cu_can_mail"][value="YES"]');
    if (cuMailYes) cuMailYes.checked = true;
    const cuItNo = document.querySelector('input[name="cu_can_it"][value="NO"]');
    if (cuItNo) cuItNo.checked = true;
    const cuMaintNo = document.querySelector('input[name="cu_can_maint"][value="NO"]');
    if (cuMaintNo) cuMaintNo.checked = true;
}

async function saveUser() {
    const un = document.getElementById('cu_username').value.trim();
    const pw = document.getElementById('cu_password').value;
    const rpw = document.getElementById('cu_repassword').value;
    const type = document.getElementById('cu_type').value;
    const dept = document.getElementById('cu_dept').value;
    
    if (!un) return alert('Please enter User Name.');
    if (!pw) return alert('Please enter Password.');
    if (pw !== rpw) return alert('Passwords do not match.');
    if (!type) return alert('Please select User Type.');

    const permsArray = modulesList.map(mod => {
        return { module_name: mod, has_permission: selectedPermissions[mod] };
    });

    const hasMhParent = selectedPermissions['Mail & Helpdesk'] === true;
    const cuMailVal = document.querySelector('input[name="cu_can_mail"]:checked')?.value || 'YES';
    const cuItVal = document.querySelector('input[name="cu_can_it"]:checked')?.value || 'NO';
    const cuMaintVal = document.querySelector('input[name="cu_can_maint"]:checked')?.value || 'NO';

    const canMail = hasMhParent && cuMailVal === 'YES' ? 1 : 0;
    const canIt = hasMhParent && cuItVal === 'YES' ? 1 : 0;
    const canMaint = hasMhParent && cuMaintVal === 'YES' ? 1 : 0;

    const mailHelpdeskPerms = {
        can_mail: canMail,
        can_it: canIt,
        can_maintenance: canMaint
    };

    const payload = {
        username: un,
        password: pw,
        billing_summary: document.getElementById('cu_billing').value,
        authentication: document.getElementById('cu_auth').value,
        user_level: document.getElementById('cu_level').value,
        user_loc: document.getElementById('cu_loc').value,
        user_type: type,
        department_id: dept,
        permissions: permsArray,
        mail_helpdesk_permissions: mailHelpdeskPerms,
        lab_print: document.getElementById('lab_print').value === 'YES',
        lab_save: document.getElementById('lab_save').value === 'YES',
        lab_edit: document.getElementById('lab_edit').value === 'YES',
        lab_type: document.getElementById('lab_type').value,
        lab_designation: document.getElementById('lab_designation').value
    };

    try {
        const res = await fetch('/api/admin/users', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        
        const data = await res.json();
        
        if (data.success) {
            alert('User saved successfully!');
            clearUserForm();
        } else {
            alert('Error: ' + data.message);
        }
    } catch(e) {
        alert('Failed to save user. Check console for details.');
        console.error(e);
    }
}

// ==========================================
// Login Information Module
// ==========================================

// Set Default Dates
document.addEventListener('DOMContentLoaded', () => {
    const today = new Date().toISOString().split('T')[0];
    const fromEl = document.getElementById('loginFromDate');
    const toEl = document.getElementById('loginToDate');
    if (fromEl) fromEl.value = today;
    if (toEl) toEl.value = today;
});

async function fetchLoginInformation() {
    const fromDate = document.getElementById('loginFromDate').value;
    const toDate = document.getElementById('loginToDate').value;
    
    try {
        const res = await fetch(`/api/admin/login-info?from_date=${fromDate}&to_date=${toDate}`);
        const data = await res.json();
        
        if (data.success) {
            renderLoginInfoTable(data.data);
        } else {
            alert('Failed to load login info: ' + data.error);
        }
    } catch(e) {
        console.error(e);
        alert('Error fetching login information');
    }
}

function renderLoginInfoTable(records) {
    const tbody = document.getElementById('loginInfoTableBody');
    const countEl = document.getElementById('loginTotalCount');
    if (!tbody || !countEl) return;
    
    tbody.innerHTML = '';
    countEl.innerText = records.length;
    
    records.forEach(r => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td style="padding: 6px; border: 1px solid #ccc;">${r.username || ''}</td>
            <td style="padding: 6px; border: 1px solid #ccc;">${r.authentication || ''}</td>
            <td style="padding: 6px; border: 1px solid #ccc;">${r.login_date_fmt || ''}</td>
            <td style="padding: 6px; border: 1px solid #ccc;">${r.login_time || ''}</td>
            <td style="padding: 6px; border: 1px solid #ccc;">${r.logout_date_fmt || ''}</td>
            <td style="padding: 6px; border: 1px solid #ccc;">${r.logout_time_fmt || ''}</td>
            <td style="padding: 6px; border: 1px solid #ccc;">${r.machine_name || ''}</td>
        `;
        tbody.appendChild(tr);
    });
}

function exportLoginInfoExcel() {
    const tbody = document.getElementById('loginInfoTableBody');
    if (!tbody) return;
    
    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "User Name,Authentication,Login Date,Login Time,Logout Date,Logout Time,Machine Name\n";
    
    const rows = tbody.querySelectorAll('tr');
    rows.forEach(row => {
        let cols = row.querySelectorAll('td');
        let rowData = Array.from(cols).map(col => `"${col.innerText}"`).join(',');
        csvContent += rowData + "\n";
    });
    
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "Login_Information_Report.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}
