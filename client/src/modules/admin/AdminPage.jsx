import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

const MODULES = [
  'Enquiry', 'OPD', 'IPD', 'Billing', 'Laboratory', 'Radiology', 'M.R.D', 'OT',
  'Doctor Desk', 'Blood Bank', 'Store', 'Pharmacy', 'Dept-Store', 'CSSD', 'DIET',
  'Laundry', 'MIS', 'CHFM', 'Admin', 'Save', 'Edit', 'TPA', 'N Desk', 'BME',
  'Approvals', 'Mail & Helpdesk'
];

const MAIL_DEFAULTS = {
  can_mail: false, can_it: false, can_it_my: true, can_support_it: false,
  is_it_manager: false, can_maintenance: false, can_maint_my: true,
  can_support_maint: false, is_maint_manager: false, is_helpdesk_admin: false
};

function emptyForm() {
  return {
    username: '', password: '', billing_summary: 'NO', authentication: 'User',
    user_level: 'Low', user_loc: 'Location 1', user_type: 'User', department_id: '',
    start_date: '', end_date: '', permissions: Object.fromEntries(MODULES.map((name) => [name, false])),
    lab_print: false, lab_save: false, lab_edit: false, lab_type: 'USER', lab_designation: 'USER',
    mail_helpdesk_permissions: { ...MAIL_DEFAULTS }
  };
}

export default function AdminPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [users, setUsers] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [loginInfo, setLoginInfo] = useState([]);
  const [activeView, setActiveView] = useState('users');
  const [fromDate, setFromDate] = useState(new Date().toISOString().slice(0, 10));
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));

  const loadUsers = async () => {
    try {
      const [usersRes, departmentsRes] = await Promise.all([
        apiFetch('/api/admin/users'),
        apiFetch('/api/departments')
      ]);
      if (usersRes.success) setUsers(usersRes.users || usersRes.data || []);
      else showToast(usersRes.message || 'Could not load users.', 'error');
      if (departmentsRes.success) setDepartments(departmentsRes.departments || departmentsRes.data || []);
    } catch {
      showToast('Could not connect to Admin services.', 'error');
    }
  };

  useEffect(() => { loadUsers(); }, []);

  const openCreate = () => {
    setEditingId(null);
    setResetPassword('');
    setForm(emptyForm());
    setFormOpen(true);
  };

  const openEdit = async (id) => {
    const res = await apiFetch(`/api/admin/users/${id}`);
    if (!res.success) {
      showToast(res.message || 'Could not load user details.', 'error');
      return;
    }
    const permissionMap = Object.fromEntries(MODULES.map((moduleName) => [moduleName, false]));
    (res.permissions || []).forEach((item) => { permissionMap[item.module_name] = Boolean(item.has_permission); });
    setEditingId(id);
    setResetPassword('');
    setForm({
      ...emptyForm(),
      username: res.user.username || '',
      billing_summary: res.user.billing_summary || 'NO',
      authentication: res.user.authentication || 'User',
      user_level: res.user.user_level || 'Low',
      user_loc: res.user.user_loc || 'Location 1',
      user_type: res.user.user_type || 'User',
      department_id: res.user.department_id || '',
      start_date: res.user.start_date || '',
      end_date: res.user.end_date || '',
      permissions: permissionMap,
      lab_print: Boolean(res.laboratory?.lab_print),
      lab_save: Boolean(res.laboratory?.lab_save),
      lab_edit: Boolean(res.laboratory?.lab_edit),
      lab_type: res.laboratory?.lab_type || 'USER',
      lab_designation: res.laboratory?.lab_designation || 'USER',
      mail_helpdesk_permissions: Object.fromEntries(Object.keys(MAIL_DEFAULTS).map((key) => [key, Boolean(res.mail_helpdesk_permissions?.[key])]))
    });
    setFormOpen(true);
  };

  const updateForm = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const saveUser = async (event) => {
    event.preventDefault();
    if (!editingId && !form.password) {
      showToast('A password is required for a new user.', 'warning');
      return;
    }
    const payload = {
      ...form,
      department_id: form.department_id || null,
      permissions: MODULES.map((module_name) => ({ module_name, has_permission: form.permissions[module_name] })),
      mail_helpdesk_permissions: form.mail_helpdesk_permissions
    };
    setSaving(true);
    try {
      const res = await apiFetch(editingId ? `/api/admin/users/${editingId}` : '/api/admin/users', {
        method: editingId ? 'PUT' : 'POST',
        body: payload
      });
      if (!res.success) {
        showToast(res.message || 'Could not save user.', 'error');
        return;
      }
      showToast(res.message || 'User saved.', 'success');
      setFormOpen(false);
      await loadUsers();
    } catch {
      showToast('Could not connect to Admin services.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const savePassword = async () => {
    if (!editingId || !resetPassword) {
      showToast('Enter a new password.', 'warning');
      return;
    }
    const res = await apiFetch(`/api/admin/users/${editingId}/reset-password`, { method: 'POST', body: { password: resetPassword } });
    if (!res.success) {
      showToast(res.message || 'Password reset failed.', 'error');
      return;
    }
    setResetPassword('');
    showToast(res.message || 'Password reset.', 'success');
  };

  const loadLoginInfo = async () => {
    const params = new URLSearchParams({ from_date: fromDate, to_date: toDate });
    const res = await apiFetch(`/api/admin/login-info?${params.toString()}`);
    if (!res.success) {
      showToast(res.message || res.error || 'Could not load login history.', 'error');
      return;
    }
    setLoginInfo(res.data || []);
  };

  const exportLoginInfo = () => {
    const columns = ['username', 'authentication', 'login_date_fmt', 'login_time', 'logout_date_fmt', 'logout_time_fmt', 'machine_name'];
    const csv = [columns.join(','), ...loginInfo.map((row) => columns.map((key) => `"${String(row[key] || '').replaceAll('"', '""')}"`).join(','))].join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    link.download = 'login-information.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <strong><i className="fa-solid fa-user-shield" /> Admin Management</strong>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>
      <div className="hims-workspace">
        <WindowFrame title="Hospital Users & Role Management" iconClass="fa-solid fa-user-shield">
          <div style={{ display: 'flex', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
            <button type="button" onClick={() => setActiveView('users')} className="menu-btn">Users ({users.length})</button>
            <button type="button" onClick={() => { setActiveView('loginInfo'); loadLoginInfo(); }} className="menu-btn">Login History</button>
            <button type="button" onClick={openCreate} style={{ marginLeft: 'auto', padding: '6px 12px', background: '#15803d', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}><i className="fa-solid fa-user-plus" /> Create User</button>
          </div>
          {activeView === 'users' ? <>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <thead>
              <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Username</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>User ID</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id || u.username}>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1', fontWeight: 700 }}>{u.username}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{u.id}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}><button type="button" onClick={() => openEdit(u.id)} style={{ padding: '3px 9px' }}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          </> : <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <label>From <input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label>
              <label>To <input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label>
              <button type="button" onClick={loadLoginInfo}>Load</button>
              <button type="button" onClick={exportLoginInfo}>Export CSV</button>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}><thead><tr style={{ background: '#e2e8f0' }}>{['Username', 'Role', 'Login Date', 'Login Time', 'Logout Date', 'Logout Time', 'Machine'].map((title) => <th key={title} style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'left' }}>{title}</th>)}</tr></thead><tbody>{loginInfo.map((entry, index) => <tr key={`${entry.username}-${entry.login_date}-${entry.login_time}-${index}`}>{[entry.username, entry.authentication, entry.login_date_fmt, entry.login_time, entry.logout_date_fmt, entry.logout_time_fmt, entry.machine_name].map((value, cell) => <td key={cell} style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{value || '-'}</td>)}</tr>)}</tbody></table>
          </div>}
        </WindowFrame>
      </div>

      {formOpen && <div role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setFormOpen(false); }} style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(15,23,42,.55)', display: 'grid', placeItems: 'center', padding: '16px' }}>
        <form onSubmit={saveUser} style={{ width: 'min(900px, 100%)', maxHeight: '90vh', overflow: 'auto', background: '#fff', border: '1px solid #94a3b8', padding: '16px', display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><strong>{editingId ? `Edit ${form.username}` : 'Create User'}</strong><button type="button" onClick={() => setFormOpen(false)} title="Close"><i className="fa-solid fa-xmark" /></button></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px' }}>
            <label>Username<input required disabled={Boolean(editingId)} value={form.username} onChange={(event) => updateForm('username', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>
            {!editingId && <label>Password<input required type="password" value={form.password} onChange={(event) => updateForm('password', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>}
            <label>Authentication<select value={form.authentication} onChange={(event) => updateForm('authentication', event.target.value)} style={{ display: 'block', width: '100%' }}><option>User</option><option>Supervisor</option><option>Administrator</option></select></label>
            <label>User Level<select value={form.user_level} onChange={(event) => updateForm('user_level', event.target.value)} style={{ display: 'block', width: '100%' }}><option>Low</option><option>Medium</option><option>High</option></select></label>
            <label>User Type<select value={form.user_type} onChange={(event) => updateForm('user_type', event.target.value)} style={{ display: 'block', width: '100%' }}><option>User</option><option>Doctor</option><option>Nurse</option><option>Management</option></select></label>
            <label>Location<select value={form.user_loc} onChange={(event) => updateForm('user_loc', event.target.value)} style={{ display: 'block', width: '100%' }}><option>Location 1</option><option>Location 2</option></select></label>
            <label>Department<select value={form.department_id} onChange={(event) => updateForm('department_id', event.target.value)} style={{ display: 'block', width: '100%' }}><option value="">Select Department</option>{departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}</select></label>
            <label>Billing Summary<select value={form.billing_summary} onChange={(event) => updateForm('billing_summary', event.target.value)} style={{ display: 'block', width: '100%' }}><option>NO</option><option>YES</option></select></label>
            {editingId && <><label>Start Date<input type="date" value={form.start_date} onChange={(event) => updateForm('start_date', event.target.value)} style={{ display: 'block', width: '100%' }} /></label><label>End Date<input type="date" value={form.end_date} onChange={(event) => updateForm('end_date', event.target.value)} style={{ display: 'block', width: '100%' }} /></label></>}
          </div>
          <fieldset><legend>Module Permissions</legend><div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}><button type="button" onClick={() => updateForm('permissions', Object.fromEntries(MODULES.map((name) => [name, true])))}>Select All</button><button type="button" onClick={() => updateForm('permissions', Object.fromEntries(MODULES.map((name) => [name, false])))}>Clear All</button></div><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '6px' }}>{MODULES.map((name) => <label key={name}><input type="checkbox" checked={Boolean(form.permissions[name])} onChange={(event) => updateForm('permissions', { ...form.permissions, [name]: event.target.checked })} /> {name}</label>)}</div></fieldset>
          <fieldset><legend>Laboratory Permissions</legend><div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>{[['lab_print', 'Print'], ['lab_save', 'Save'], ['lab_edit', 'Edit']].map(([key, title]) => <label key={key}><input type="checkbox" checked={form[key]} onChange={(event) => updateForm(key, event.target.checked)} /> {title}</label>)}<label>Type<select value={form.lab_type} onChange={(event) => updateForm('lab_type', event.target.value)}><option>USER</option><option>DOCTOR</option><option>NURSE</option></select></label><label>Designation<input value={form.lab_designation} onChange={(event) => updateForm('lab_designation', event.target.value)} /></label></div></fieldset>
          <fieldset><legend>Mail &amp; Helpdesk</legend><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '6px' }}>{Object.entries({ can_mail: 'Mail Access', can_it: 'IT Tickets', can_it_my: 'My IT Tickets', can_support_it: 'IT Support', is_it_manager: 'IT Manager', can_maintenance: 'Maintenance Tickets', can_maint_my: 'My Maintenance Tickets', can_support_maint: 'Maintenance Support', is_maint_manager: 'Maintenance Manager', is_helpdesk_admin: 'Helpdesk Admin' }).map(([key, title]) => <label key={key}><input type="checkbox" checked={Boolean(form.mail_helpdesk_permissions[key])} onChange={(event) => setForm({ ...form, mail_helpdesk_permissions: { ...form.mail_helpdesk_permissions, [key]: event.target.checked } })} /> {title}</label>)}</div></fieldset>
          {editingId && <fieldset><legend>Reset Password</legend><div style={{ display: 'flex', gap: '8px' }}><input type="password" value={resetPassword} onChange={(event) => setResetPassword(event.target.value)} placeholder="New password" /><button type="button" onClick={savePassword}>Reset Password</button></div></fieldset>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}><button type="button" onClick={() => setFormOpen(false)}>Cancel</button><button type="submit" disabled={saving}>{saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create User'}</button></div>
        </form>
      </div>}
      <div className="hims-statusbar"><span>Admin Module — React</span><span>MGU Hospital HIMS</span></div>
    </div>
  );
}
