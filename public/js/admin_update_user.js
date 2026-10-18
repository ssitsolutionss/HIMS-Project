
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

let uuSelectedPermissions = {};

document.addEventListener('DOMContentLoaded', () => {
    // Generate modules HTML for Update User
    const uuLeftDiv = document.getElementById('uu_modules_left');
    const uuRightDiv = document.getElementById('uu_modules_right');
    
    if (uuLeftDiv && uuRightDiv) {
        let leftHtml = '';
        let rightHtml = '';
        
        const mid = Math.ceil(modulesList.length / 2); // reuse modulesList from admin_users.js
        
        modulesList.forEach((mod, index) => {
            uuSelectedPermissions[mod] = false; // default NO
            
            let html = '';
            if (mod === "Mail & Helpdesk") {
                html = `
                    <div style="border-bottom: 1px dotted #ccc; padding: 4px 0;">
                        <div style="display: flex; justify-content: space-between; align-items: center;">
                            <span style="font-weight: bold;">${mod}</span>
                            <div style="display: flex; gap: 10px;">
                                <label style="cursor:pointer;"><input type="radio" name="uu_perm_${index}" value="YES" onchange="updatePermUU('${mod}', true); onMailHelpdeskParentChangeUU(true);"> Yes</label>
                                <label style="cursor:pointer;"><input type="radio" name="uu_perm_${index}" value="NO" checked onchange="updatePermUU('${mod}', false); onMailHelpdeskParentChangeUU(false);"> No</label>
                            </div>
                        </div>
                        <div id="uu_mh_children_wrap" style="display: none; flex-direction: column; gap: 3px; margin-top: 4px; padding: 4px 6px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 4px;">
                            <!-- 1. Mail Access -->
                            <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px dotted #cbd5e1; padding-bottom: 2px;">
                                <span style="font-size: 11px; font-weight: bold; color: #1e293b;">Mail Access</span>
                                <div style="display: flex; gap: 10px;">
                                    <label style="cursor:pointer; font-size: 11px;"><input type="radio" name="uu_can_mail" value="YES" checked> Yes</label>
                                    <label style="cursor:pointer; font-size: 11px;"><input type="radio" name="uu_can_mail" value="NO"> No</label>
                                </div>
                            </div>
                            <!-- 2. IT Complaints -->
                            <div style="display: flex; justify-content: space-between; align-items: center; padding-bottom: 2px;">
                                <span style="font-size: 11px; font-weight: bold; color: #1e293b;">IT Complaints</span>
                                <div style="display: flex; gap: 10px;">
                                    <label style="cursor:pointer; font-size: 11px;"><input type="radio" name="uu_can_it" value="YES" onchange="onItParentChangeUU(true)"> Yes</label>
                                    <label style="cursor:pointer; font-size: 11px;"><input type="radio" name="uu_can_it" value="NO" checked onchange="onItParentChangeUU(false)"> No</label>
                                </div>
                            </div>
                            <!-- IT Sub-Permissions -->
                            <div id="uu_it_subperms" style="display: flex; flex-direction: column; gap: 2px; margin-left: 14px; padding: 2px 0 3px 6px; border-left: 2px solid #cbd5e1; border-bottom: 1px dotted #cbd5e1; opacity: 0.5;">
                                <div style="display: flex; justify-content: space-between; align-items: center;">
                                    <span style="font-size: 10.5px; color: #475569;">My Tickets</span>
                                    <div style="display: flex; gap: 10px;">
                                        <label style="cursor:pointer; font-size: 10.5px;"><input type="radio" name="uu_it_my" value="YES" checked disabled> Yes</label>
                                        <label style="cursor:pointer; font-size: 10.5px;"><input type="radio" name="uu_it_my" value="NO" disabled> No</label>
                                    </div>
                                </div>
                                <div style="display: flex; justify-content: space-between; align-items: center;">
                                    <span style="font-size: 10.5px; color: #475569;">Assigned Tickets</span>
                                    <div style="display: flex; gap: 10px;">
                                        <label style="cursor:pointer; font-size: 10.5px;"><input type="radio" name="uu_it_assigned" value="YES" disabled> Yes</label>
                                        <label style="cursor:pointer; font-size: 10.5px;"><input type="radio" name="uu_it_assigned" value="NO" checked disabled> No</label>
                                    </div>
                                </div>
                                <div style="display: flex; justify-content: space-between; align-items: center;">
                                    <span style="font-size: 10.5px; color: #475569;">All Tickets</span>
                                    <div style="display: flex; gap: 10px;">
                                        <label style="cursor:pointer; font-size: 10.5px;"><input type="radio" name="uu_it_all" value="YES" disabled> Yes</label>
                                        <label style="cursor:pointer; font-size: 10.5px;"><input type="radio" name="uu_it_all" value="NO" checked disabled> No</label>
                                    </div>
                                </div>
                            </div>
                            <!-- 3. Maintenance -->
                            <div style="display: flex; justify-content: space-between; align-items: center; padding-top: 2px; padding-bottom: 2px;">
                                <span style="font-size: 11px; font-weight: bold; color: #1e293b;">Maintenance</span>
                                <div style="display: flex; gap: 10px;">
                                    <label style="cursor:pointer; font-size: 11px;"><input type="radio" name="uu_can_maint" value="YES" onchange="onMaintParentChangeUU(true)"> Yes</label>
                                    <label style="cursor:pointer; font-size: 11px;"><input type="radio" name="uu_can_maint" value="NO" checked onchange="onMaintParentChangeUU(false)"> No</label>
                                </div>
                            </div>
                            <!-- Maintenance Sub-Permissions -->
                            <div id="uu_maint_subperms" style="display: flex; flex-direction: column; gap: 2px; margin-left: 14px; padding: 2px 0 3px 6px; border-left: 2px solid #cbd5e1; opacity: 0.5;">
                                <div style="display: flex; justify-content: space-between; align-items: center;">
                                    <span style="font-size: 10.5px; color: #475569;">My Tickets</span>
                                    <div style="display: flex; gap: 10px;">
                                        <label style="cursor:pointer; font-size: 10.5px;"><input type="radio" name="uu_maint_my" value="YES" checked disabled> Yes</label>
                                        <label style="cursor:pointer; font-size: 10.5px;"><input type="radio" name="uu_maint_my" value="NO" disabled> No</label>
                                    </div>
                                </div>
                                <div style="display: flex; justify-content: space-between; align-items: center;">
                                    <span style="font-size: 10.5px; color: #475569;">Assigned Tickets</span>
                                    <div style="display: flex; gap: 10px;">
                                        <label style="cursor:pointer; font-size: 10.5px;"><input type="radio" name="uu_maint_assigned" value="YES" disabled> Yes</label>
                                        <label style="cursor:pointer; font-size: 10.5px;"><input type="radio" name="uu_maint_assigned" value="NO" checked disabled> No</label>
                                    </div>
                                </div>
                                <div style="display: flex; justify-content: space-between; align-items: center;">
                                    <span style="font-size: 10.5px; color: #475569;">All Tickets</span>
                                    <div style="display: flex; gap: 10px;">
                                        <label style="cursor:pointer; font-size: 10.5px;"><input type="radio" name="uu_maint_all" value="YES" disabled> Yes</label>
                                        <label style="cursor:pointer; font-size: 10.5px;"><input type="radio" name="uu_maint_all" value="NO" checked disabled> No</label>
                                    </div>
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
                            <label style="cursor:pointer;"><input type="radio" name="uu_perm_${index}" value="YES" onchange="updatePermUU('${mod}', true)"> Yes</label>
                            <label style="cursor:pointer;"><input type="radio" name="uu_perm_${index}" value="NO" checked onchange="updatePermUU('${mod}', false)"> No</label>
                        </div>
                    </div>
                `;
            }
            
            if (index < mid) leftHtml += html;
            else rightHtml += html;
        });
        
        uuLeftDiv.innerHTML = leftHtml;
        uuRightDiv.innerHTML = rightHtml;
    }

    // When the Update User window is opened, we should refresh the users list and departments
    const observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
            if (mutation.target.id === 'updateUserWindow' && mutation.target.style.display !== 'none') {
                loadAllUsersForUpdate();
                loadDepartmentsForUpdate();
            }
        });
    });

    const targetNode = document.getElementById('updateUserWindow');
    if (targetNode) {
        observer.observe(targetNode, { attributes: true, attributeFilter: ['style'] });
    }
});

function onMailHelpdeskParentChangeUU(isYes) {
    const wrap = document.getElementById('uu_mh_children_wrap');
    if (!wrap) return;

    if (!isYes) {
        wrap.style.display = 'none';
        wrap.querySelectorAll('input').forEach(inp => inp.disabled = true);
    } else {
        wrap.style.display = 'flex';
        wrap.querySelectorAll('input[name="uu_can_mail"], input[name="uu_can_it"], input[name="uu_can_maint"]').forEach(inp => inp.disabled = false);
        const itYes = document.querySelector('input[name="uu_can_it"]:checked')?.value === 'YES';
        onItParentChangeUU(itYes);
        const maintYes = document.querySelector('input[name="uu_can_maint"]:checked')?.value === 'YES';
        onMaintParentChangeUU(maintYes);
    }
}

function onItParentChangeUU(isYes) {
    const sub = document.getElementById('uu_it_subperms');
    if (!sub) return;
    sub.style.opacity = isYes ? '1' : '0.5';
    sub.querySelectorAll('input').forEach(inp => inp.disabled = !isYes);
}

function onMaintParentChangeUU(isYes) {
    const sub = document.getElementById('uu_maint_subperms');
    if (!sub) return;
    sub.style.opacity = isYes ? '1' : '0.5';
    sub.querySelectorAll('input').forEach(inp => inp.disabled = !isYes);
}

function loadAllUsersForUpdate() {
    fetch('/api/admin/users')
        .then(r => r.json())
        .then(res => {
            if (res.success) {
                const select = document.getElementById('uu_user_select');
                if (select) {
                    select.innerHTML = '<option value="">-Select User-</option>';
                    res.data.forEach(u => {
                        const opt = document.createElement('option');
                        opt.value = u.id;
                        opt.innerText = u.username;
                        select.appendChild(opt);
                    });
                }
            }
        }).catch(e => console.error("Error loading users", e));
}

function loadDepartmentsForUpdate() {
    fetch('/api/departments')
        .then(r => r.json())
        .then(res => {
            if (res.success) {
                const dept = document.getElementById('uu_dept');
                if (dept) {
                    // Only append if empty to avoid duplicates
                    if (dept.options.length <= 1) {
                        res.data.forEach(d => {
                            const opt = document.createElement('option');
                            opt.value = d.id;
                            opt.innerText = d.name;
                            dept.appendChild(opt);
                        });
                    }
                }
            }
        }).catch(e => console.error("Error loading departments", e));
}

function updatePermUU(mod, val) {
    uuSelectedPermissions[mod] = val;
}

function selectAllModulesUU(isYes) {
    modulesList.forEach((mod, index) => {
        uuSelectedPermissions[mod] = isYes;
        const radios = document.getElementsByName('uu_perm_' + index);
        if (radios.length === 2) {
            if (isYes) radios[0].checked = true;
            else radios[1].checked = true;
        }
        if (mod === "Mail & Helpdesk") {
            onMailHelpdeskParentChangeUU(isYes);
        }
    });
}

function loadUserDetails() {
    const userId = document.getElementById('uu_user_select').value;
    if (!userId) {
        clearUpdateUserForm();
        return;
    }

    fetch('/api/admin/users/' + userId)
        .then(r => r.json())
        .then(res => {
            if (res.success) {
                const u = res.user;
                document.getElementById('uu_username').value = u.username || '';
                document.getElementById('uu_level').value = u.user_level || 'Low';
                document.getElementById('uu_type').value = u.user_type || 'User';
                document.getElementById('uu_auth').value = u.authentication || 'User';
                document.getElementById('uu_dept').value = u.department_id || '';
                document.getElementById('uu_billing').value = u.billing_summary || 'NO';
                document.getElementById('uu_loc').value = u.user_loc || 'Location 1';
                document.getElementById('uu_start_date').value = u.start_date || '';
                document.getElementById('uu_end_date').value = u.end_date || '';

                // Reset all permissions first
                selectAllModulesUU(false);

                if (res.permissions && res.permissions.length > 0) {
                    res.permissions.forEach(p => {
                        uuSelectedPermissions[p.module_name] = p.has_permission === 1;
                        const modIndex = modulesList.indexOf(p.module_name);
                        if (modIndex !== -1) {
                            const radios = document.getElementsByName('uu_perm_' + modIndex);
                            if (p.has_permission === 1) {
                                radios[0].checked = true;
                            } else {
                                radios[1].checked = true;
                            }
                        }
                    });
                }

                // Handle Mail & Helpdesk permissions
                const parentHasMh = uuSelectedPermissions['Mail & Helpdesk'] === true;
                onMailHelpdeskParentChangeUU(parentHasMh);

                const setRadioUU = (name, val) => {
                    const r = document.querySelector(`input[name="${name}"][value="${val}"]`);
                    if (r) r.checked = true;
                };

                if (res.mail_helpdesk_permissions) {
                    const mhp = res.mail_helpdesk_permissions;

                    setRadioUU('uu_can_mail', mhp.can_mail ? 'YES' : 'NO');

                    setRadioUU('uu_can_it', mhp.can_it ? 'YES' : 'NO');
                    const itMyVal = (mhp.can_it_my !== undefined && mhp.can_it_my !== null) ? (mhp.can_it_my ? 'YES' : 'NO') : (mhp.can_it ? 'YES' : 'NO');
                    setRadioUU('uu_it_my', itMyVal);
                    setRadioUU('uu_it_assigned', mhp.can_support_it ? 'YES' : 'NO');
                    setRadioUU('uu_it_all', mhp.is_it_manager ? 'YES' : 'NO');
                    onItParentChangeUU(Boolean(mhp.can_it && parentHasMh));

                    setRadioUU('uu_can_maint', mhp.can_maintenance ? 'YES' : 'NO');
                    const maintMyVal = (mhp.can_maint_my !== undefined && mhp.can_maint_my !== null) ? (mhp.can_maint_my ? 'YES' : 'NO') : (mhp.can_maintenance ? 'YES' : 'NO');
                    setRadioUU('uu_maint_my', maintMyVal);
                    setRadioUU('uu_maint_assigned', mhp.can_support_maint ? 'YES' : 'NO');
                    setRadioUU('uu_maint_all', mhp.is_maint_manager ? 'YES' : 'NO');
                    onMaintParentChangeUU(Boolean(mhp.can_maintenance && parentHasMh));
                } else {
                    setRadioUU('uu_can_mail', 'YES');
                    setRadioUU('uu_can_it', 'NO');
                    setRadioUU('uu_it_my', 'YES');
                    setRadioUU('uu_it_assigned', 'NO');
                    setRadioUU('uu_it_all', 'NO');
                    onItParentChangeUU(false);

                    setRadioUU('uu_can_maint', 'NO');
                    setRadioUU('uu_maint_my', 'YES');
                    setRadioUU('uu_maint_assigned', 'NO');
                    setRadioUU('uu_maint_all', 'NO');
                    onMaintParentChangeUU(false);
                }

                if (res.laboratory) {
                    document.getElementById('uu_lab_print').value = res.laboratory.lab_print === 1 ? 'YES' : 'NO';
                    document.getElementById('uu_lab_save').value = res.laboratory.lab_save === 1 ? 'YES' : 'NO';
                    document.getElementById('uu_lab_edit').value = res.laboratory.lab_edit === 1 ? 'YES' : 'NO';
                    document.getElementById('uu_lab_name').value = res.laboratory.lab_name || '';
                    document.getElementById('uu_lab_type').value = res.laboratory.lab_type || 'USER';
                    document.getElementById('uu_lab_designation').value = res.laboratory.lab_designation || 'USER';
                }
            } else {
                alert('Error loading user details: ' + res.message);
            }
        }).catch(e => {
            console.error(e);
            alert('Failed to load user details.');
        });
}

function clearUpdateUserForm() {
    document.getElementById('uu_user_select').value = '';
    document.getElementById('uu_username').value = '';
    document.getElementById('uu_level').value = 'Low';
    document.getElementById('uu_type').value = 'User';
    document.getElementById('uu_auth').value = 'User';
    document.getElementById('uu_dept').value = '';
    document.getElementById('uu_billing').value = 'NO';
    document.getElementById('uu_loc').value = 'Location 1';
    document.getElementById('uu_start_date').value = '';
    document.getElementById('uu_end_date').value = '';
    
    document.getElementById('uu_lab_print').value = 'NO';
    document.getElementById('uu_lab_save').value = 'NO';
    document.getElementById('uu_lab_edit').value = 'NO';
    document.getElementById('uu_lab_name').value = '';
    document.getElementById('uu_lab_type').value = 'USER';
    document.getElementById('uu_lab_designation').value = 'USER';
    
    selectAllModulesUU(false);
    onMailHelpdeskParentChangeUU(false);

    const setRadioUU = (name, val) => {
        const r = document.querySelector(`input[name="${name}"][value="${val}"]`);
        if (r) r.checked = true;
    };
    setRadioUU('uu_can_mail', 'YES');
    setRadioUU('uu_can_it', 'NO');
    setRadioUU('uu_it_my', 'YES');
    setRadioUU('uu_it_assigned', 'NO');
    setRadioUU('uu_it_all', 'NO');
    onItParentChangeUU(false);

    setRadioUU('uu_can_maint', 'NO');
    setRadioUU('uu_maint_my', 'YES');
    setRadioUU('uu_maint_assigned', 'NO');
    setRadioUU('uu_maint_all', 'NO');
    onMaintParentChangeUU(false);
}

async function updateExistingUser() {
    const userId = document.getElementById('uu_user_select').value;
    if (!userId) return alert('Please select a user to update.');

    const type = document.getElementById('uu_type').value;
    const dept = document.getElementById('uu_dept').value;
    
    const permsArray = modulesList.map(mod => {
        return { module_name: mod, has_permission: uuSelectedPermissions[mod] };
    });

    const hasMhParent = uuSelectedPermissions['Mail & Helpdesk'] === true;
    const uuMailVal = document.querySelector('input[name="uu_can_mail"]:checked')?.value || 'YES';
    const uuItVal = document.querySelector('input[name="uu_can_it"]:checked')?.value || 'NO';
    const uuMaintVal = document.querySelector('input[name="uu_can_maint"]:checked')?.value || 'NO';

    const uuItMyVal = document.querySelector('input[name="uu_it_my"]:checked')?.value || 'YES';
    const uuItAssignedVal = document.querySelector('input[name="uu_it_assigned"]:checked')?.value || 'NO';
    const uuItAllVal = document.querySelector('input[name="uu_it_all"]:checked')?.value || 'NO';

    const uuMaintMyVal = document.querySelector('input[name="uu_maint_my"]:checked')?.value || 'YES';
    const uuMaintAssignedVal = document.querySelector('input[name="uu_maint_assigned"]:checked')?.value || 'NO';
    const uuMaintAllVal = document.querySelector('input[name="uu_maint_all"]:checked')?.value || 'NO';

    const canMail = hasMhParent && uuMailVal === 'YES' ? 1 : 0;
    const canIt = hasMhParent && uuItVal === 'YES' ? 1 : 0;
    const canMaint = hasMhParent && uuMaintVal === 'YES' ? 1 : 0;

    const canItMy = canIt && uuItMyVal === 'YES' ? 1 : 0;
    const canSupportIt = canIt && uuItAssignedVal === 'YES' ? 1 : 0;
    const isItMgr = canIt && uuItAllVal === 'YES' ? 1 : 0;

    const canMaintMy = canMaint && uuMaintMyVal === 'YES' ? 1 : 0;
    const canSupportMaint = canMaint && uuMaintAssignedVal === 'YES' ? 1 : 0;
    const isMaintMgr = canMaint && uuMaintAllVal === 'YES' ? 1 : 0;

    const mailHelpdeskPerms = {
        can_mail: canMail,
        can_it: canIt,
        can_it_my: canItMy,
        can_support_it: canSupportIt,
        is_it_manager: isItMgr,
        can_maintenance: canMaint,
        can_maint_my: canMaintMy,
        can_support_maint: canSupportMaint,
        is_maint_manager: isMaintMgr
    };

    const payload = {
        billing_summary: document.getElementById('uu_billing').value,
        authentication: document.getElementById('uu_auth').value,
        user_level: document.getElementById('uu_level').value,
        user_loc: document.getElementById('uu_loc').value,
        user_type: type,
        department_id: dept,
        start_date: document.getElementById('uu_start_date').value,
        end_date: document.getElementById('uu_end_date').value,
        permissions: permsArray,
        mail_helpdesk_permissions: mailHelpdeskPerms,
        lab_print: document.getElementById('uu_lab_print').value === 'YES',
        lab_save: document.getElementById('uu_lab_save').value === 'YES',
        lab_edit: document.getElementById('uu_lab_edit').value === 'YES',
        lab_type: document.getElementById('uu_lab_type').value,
        lab_designation: document.getElementById('uu_lab_designation').value
    };

    try {
        const res = await fetch('/api/admin/users/' + userId, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        
        const data = await res.json();
        
        if (data.success) {
            // Refresh authoritative permissions in localStorage and trigger broadcast
            try {
                const pRes = await fetch('/api/user/permissions');
                const pData = await pRes.json();
                if (pData.success && pData.user) {
                    localStorage.setItem('himsUser', JSON.stringify(pData.user));
                    localStorage.setItem('himsPermissionsUpdated', Date.now().toString());
                }
            } catch (err) {
                console.error("Error refreshing permissions:", err);
            }
            alert('User details updated successfully.');
        } else {
            alert('Error: ' + data.message);
        }
    } catch(e) {
        alert('Failed to update user. Check console for details.');
        console.error(e);
    }
}

async function resetUserPassword() {
    const userId = document.getElementById('uu_user_select').value;
    if (!userId) return alert('Please select a user first.');
    
    const username = document.getElementById('uu_username').value;
    
    if (confirm('Are you sure you want to reset ' + username + '\'s password?')) {
        const newPassword = prompt('Enter new password for ' + username + ':');
        if (!newPassword) return; // cancelled or empty
        
        try {
            const res = await fetch('/api/admin/users/' + userId + '/reset-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password: newPassword })
            });
            const data = await res.json();
            
            if (data.success) {
                alert('Password reset successfully.');
            } else {
                alert('Error: ' + data.message);
            }
        } catch(e) {
            console.error(e);
            alert('Failed to reset password.');
        }
    }
}
