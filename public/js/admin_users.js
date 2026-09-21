const modulesList = [
    "Enquiry", "OPD", "IPD", "Billing", "Laboratory", "Radiology", 
    "M.R.D", "OT", "Doctor Desk", "Blood Bank", "Store", "Pharmacy", 
    "Dept-Store", "CSSD", "DIET", "Laundry", "MIS", "CHFM", 
    "Admin", "Save", "Edit", "TPA", "N Desk", "BME", "Approvals"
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
            
            const html = \`
                <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px dotted #ccc; padding-bottom: 2px;">
                    <span style="font-weight: bold;">\${mod}</span>
                    <div style="display: flex; gap: 10px;">
                        <label style="cursor:pointer;"><input type="radio" name="perm_\${index}" value="YES" onchange="updatePerm('\${mod}', true)"> Yes</label>
                        <label style="cursor:pointer;"><input type="radio" name="perm_\${index}" value="NO" checked onchange="updatePerm('\${mod}', false)"> No</label>
                    </div>
                </div>
            \`;
            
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
    
    // dept validation?
    // if(!dept) return alert('Please select User Department.');

    const permsArray = modulesList.map(mod => {
        return { module_name: mod, has_permission: selectedPermissions[mod] };
    });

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
