import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

export default function OpdPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [tab, setTab] = useState('register');
  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [deathUhid, setDeathUhid] = useState('');
  const [deathPatient, setDeathPatient] = useState(null);
  const [deathForm, setDeathForm] = useState({ department_id: '', doctor_id: '', death_date: new Date().toISOString().slice(0, 10), death_time: '', type_of_death: '' });
  const [reportType, setReportType] = useState('statistics');
  const [reportFrom, setReportFrom] = useState(new Date().toISOString().slice(0, 10));
  const [reportTo, setReportTo] = useState(new Date().toISOString().slice(0, 10));
  const [reportRows, setReportRows] = useState([]);
  const [reportLoading, setReportLoading] = useState(false);
  const [patientLookupType, setPatientLookupType] = useState('uhid');
  const [patientLookupValue, setPatientLookupValue] = useState('');
  const [patientForEdit, setPatientForEdit] = useState(null);
  const [patientEditSaving, setPatientEditSaving] = useState(false);
  const [form, setForm] = useState({
    patient_name: '',
    age: '',
    gender: 'Male',
    guardian_name: '',
    phone: '',
    address: '',
    department_id: '',
    unit: 'Unit-1',
    registration_fee: '10',
    payment_mode: 'Cash'
  });

  // Bulk Entry state
  const [bulkDeptId, setBulkDeptId] = useState('');
  const [bulkUnit, setBulkUnit] = useState('Unit-1');
  const [newMale, setNewMale] = useState(2);
  const [newFemale, setNewFemale] = useState(2);
  const [queue, setQueue] = useState([]);
  const [jobId, setJobId] = useState(null);
  const [jobStatus, setJobStatus] = useState('Ready');

  useEffect(() => {
    Promise.all([apiFetch('/api/departments'), apiFetch('/api/doctors')]).then(([res, doctorsRes]) => {
      if (res.success) {
        const list = res.departments || res.data || [];
        setDepartments(list);
        if (list.length > 0) {
          setForm((f) => ({ ...f, department_id: String(list[0].id) }));
          setBulkDeptId(String(list[0].id));
          setDeathForm((current) => ({ ...current, department_id: String(list[0].id) }));
        }
      }
      if (doctorsRes.success) setDoctors(doctorsRes.doctors || doctorsRes.data || []);
    });
  }, []);

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!form.patient_name.trim() || !form.age || !form.department_id) {
      showToast('Patient name, age, and department are required.', 'warning');
      return;
    }
    const res = await apiFetch('/api/register_visit', { method: 'POST', body: form });
    if (!res.success) {
      showToast(res.message || res.error || 'OPD registration failed.', 'error');
      return;
    }
    showToast(`Registered OPD: ${res.opd_number || ''} (UHID: ${res.uhid || ''})`, 'success');
    setForm((f) => ({ ...f, patient_name: '', age: '', guardian_name: '', phone: '', address: '' }));
  };

  const generateBulkQueue = async () => {
    if (!bulkDeptId) return;
    const dept = departments.find((d) => String(d.id) === String(bulkDeptId));
    const confRes = await apiFetch(`/api/opd/bulk/config?department_id=${bulkDeptId}&unit=${encodeURIComponent(bulkUnit)}`);
    const invName = confRes.investigation || confRes.data?.investigation_name || 'Complete Blood Count (CBC)';
    const invCode = confRes.data?.inv_test_code || 'LAB-CBC';
    const invAmt = confRes.amount || confRes.data?.inv_amount || 350;

    const rows = [];
    let sno = 1;
    for (const [cnt, gender] of [[Number(newMale || 0), 'Male'], [Number(newFemale || 0), 'Female']]) {
      if (cnt <= 0) continue;
      const pRes = await apiFetch(`/api/bulk/available_excel_patients?gender=${gender}&limit=${cnt}`);
      if (pRes.success && Array.isArray(pRes.data)) {
        pRes.data.forEach((p) => {
          rows.push({
            sno: sno++,
            patient_name: p.patient_name,
            age: p.age,
            gender: p.gender,
            guardian_name: p.guardian_name || '',
            guardian_relation: p.guardian_relation || '',
            address: p.address || '',
            city: p.city || 'Bhopal',
            state: p.state || 'MADHYA PRADESH',
            mobile: p.phone || '',
            dept_id: bulkDeptId,
            dept_name: dept?.name || 'General Medicine',
            unit: bulkUnit,
            visit_type: 'NEW',
            excel_id: p.id || null,
            excel_sno: p.source_excel_sno || null,
            investigation: invName,
            inv_test_code: invCode,
            inv_amount: invAmt,
            inv_enabled: true,
            selected: true,
            status: 'Pending'
          });
        });
      }
    }

    if (rows.length === 0) {
      showToast('No patients generated.', 'warning');
      return;
    }

    const createRes = await apiFetch('/api/opd/bulk_job/create', { method: 'POST', body: { items: rows } });
    if (!createRes.success) {
      showToast(createRes.message || 'Failed to persist queue.', 'error');
      return;
    }
    setJobId(createRes.job_id);
    setQueue(rows);
    setJobStatus('Ready');
    showToast(`Generated ${rows.length} OPD queue rows.`, 'success');
  };

  const toggleRowInv = async (sno, checked) => {
    setQueue((prev) => prev.map((r) => (r.sno === sno ? { ...r, inv_enabled: checked } : r)));
    await apiFetch('/api/opd/bulk_job/update_item_selection', {
      method: 'POST',
      body: { job_id: jobId, sno, inv_enabled: checked }
    });
  };

  const runBulk = async () => {
    const res = await apiFetch('/api/opd/bulk_job/run', { method: 'POST' });
    if (res.success) {
      setJobStatus('Running');
      showToast('OPD Bulk Automation started.', 'success');
    } else {
      showToast(res.message || 'Could not start job.', 'error');
    }
  };

  const stopBulk = async () => {
    await apiFetch('/api/opd/bulk_job/stop', { method: 'POST' });
    setJobStatus('Stopped');
    showToast('OPD Bulk Automation stopped.', 'info');
  };

  const resetBulk = async () => {
    const res = await apiFetch('/api/opd/bulk_job/reset', { method: 'POST' });
    if (!res.success) {
      showToast(res.message || 'Stop running job before reset.', 'warning');
      return;
    }
    setQueue([]);
    setJobId(null);
    setJobStatus('Ready');
  };

  const searchPatientForEdit = async () => {
    const value = patientLookupValue.trim();
    if (!value) {
      showToast('Enter a search value.', 'warning');
      return;
    }
    try {
      const params = new URLSearchParams({ [patientLookupType]: value });
      const res = await apiFetch(`/api/edit_patient/search?${params.toString()}`);
      if (!res.success) {
        setPatientForEdit(null);
        showToast(res.message || 'Patient not found.', 'warning');
        return;
      }
      setPatientForEdit({
        ...res.data,
        age: res.data.age ?? '',
        age_unit: res.data.age_unit || 'Years',
        sms_alert: res.data.sms_alert ? 'on' : '',
        department_id: res.data.department_id || '',
        unit: res.data.unit || '',
        doctor_id: res.data.doctor_id || '',
        registration_fee: res.data.registration_fee ?? '',
        payment_mode: res.data.payment_mode || 'Cash'
      });
    } catch {
      showToast('Could not connect to patient search.', 'error');
    }
  };

  const updatePatientDetails = async (event) => {
    event.preventDefault();
    if (!patientForEdit?.uhid) return;
    setPatientEditSaving(true);
    try {
      const res = await apiFetch('/api/edit_patient/update', { method: 'PUT', body: patientForEdit });
      if (!res.success) {
        showToast(res.message || res.error || 'Patient update failed.', 'error');
        return;
      }
      showToast(res.message || 'Patient details updated.', 'success');
      await searchPatientForEdit();
    } catch {
      showToast('Could not connect to patient registration services.', 'error');
    } finally {
      setPatientEditSaving(false);
    }
  };

  const updateEditField = (field, value) => setPatientForEdit((current) => ({ ...current, [field]: value }));

  const findDeathPatient = async () => {
    if (!deathUhid.trim()) return;
    const res = await apiFetch(`/api/patients/search?q=${encodeURIComponent(deathUhid.trim())}`);
    const found = (res.data || []).find((patient) => String(patient.uhid).toUpperCase() === deathUhid.trim().toUpperCase());
    if (!res.success || !found) {
      setDeathPatient(null);
      showToast(res.message || 'Patient not found.', 'warning');
      return;
    }
    setDeathPatient(found);
    setDeathUhid(found.uhid);
  };

  const saveDeathRegistration = async (event) => {
    event.preventDefault();
    if (!deathPatient) {
      showToast('Find and verify the patient first.', 'warning');
      return;
    }
    const res = await apiFetch('/api/death_registration', { method: 'POST', body: { ...deathForm, uhid: deathPatient.uhid } });
    if (!res.success) {
      showToast(res.message || 'Death registration failed.', 'error');
      return;
    }
    showToast(res.message || 'Death registration saved.', 'success');
    setDeathPatient(null);
    setDeathUhid('');
    setDeathForm((current) => ({ ...current, death_time: '', type_of_death: '' }));
  };

  const reportEndpoints = {
    statistics: '/api/reports/opd/statistics',
    'patient-detail': '/api/patient_detail_report',
    department: '/api/department_wise_report',
    unit: '/api/unit_wise_report',
    'new-old': '/api/reports/opd/new-old-wise',
    'male-female': '/api/reports/opd/male-female-wise',
    area: '/api/reports/opd/area-wise',
    time: '/api/reports/opd/time-wise',
    mlc: '/api/reports/opd/mlc',
    death: '/api/reports/opd/patient-death'
  };

  const loadReport = async () => {
    setReportLoading(true);
    try {
      const params = new URLSearchParams({ from_date: reportFrom, to_date: reportTo });
      const res = await apiFetch(`${reportEndpoints[reportType]}?${params.toString()}`);
      if (!res.success) {
        showToast(res.message || res.error || 'Could not load OPD report.', 'error');
        return;
      }
      setReportRows(res.data || res.rows || []);
    } catch {
      showToast('Could not connect to OPD reporting.', 'error');
    } finally {
      setReportLoading(false);
    }
  };

  const printReport = () => {
    if (!reportRows.length) return;
    const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
    const columns = Object.keys(reportRows[0]);
    const tableRows = reportRows.map((row) => `<tr>${columns.map((column) => `<td>${escape(row[column])}</td>`).join('')}</tr>`).join('');
    const printWindow = window.open('', '_blank', 'width=1000,height=750');
    if (!printWindow) {
      showToast('Allow pop-ups to print this report.', 'warning');
      return;
    }
    printWindow.document.write(`<!doctype html><html><head><title>OPD ${escape(reportType)} Report</title><style>body{font:12px Arial,sans-serif;margin:24px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:5px;text-align:left}th{background:#eee}</style></head><body><h2>OPD ${escape(reportType)} Report</h2><p>${escape(reportFrom)} to ${escape(reportTo)}</p><table><thead><tr>${columns.map((column) => `<th>${escape(column)}</th>`).join('')}</tr></thead><tbody>${tableRows}</tbody></table><script>window.onload=()=>window.print()</script></body></html>`);
    printWindow.document.close();
  };

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" onClick={() => setTab('register')} style={{ padding: '4px 12px', background: tab === 'register' ? '#1565c0' : '#e2e8f0', color: tab === 'register' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
            OPD Registration
          </button>
          <button type="button" onClick={() => setTab('patients')} style={{ padding: '4px 12px', background: tab === 'patients' ? '#1565c0' : '#e2e8f0', color: tab === 'patients' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
            Search / Edit Patient
          </button>
          <button type="button" onClick={() => setTab('death')} style={{ padding: '4px 12px', background: tab === 'death' ? '#1565c0' : '#e2e8f0', color: tab === 'death' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>Death Registration</button>
          <button type="button" onClick={() => setTab('reports')} style={{ padding: '4px 12px', background: tab === 'reports' ? '#1565c0' : '#e2e8f0', color: tab === 'reports' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>Reports</button>
          <button type="button" onClick={() => setTab('bulk')} style={{ padding: '4px 12px', background: tab === 'bulk' ? '#1565c0' : '#e2e8f0', color: tab === 'bulk' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
            OPD Bulk Automation
          </button>
        </div>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>

      <div className="hims-workspace">
        {tab === 'register' ? (
          <WindowFrame title="Out Patient Registration" iconClass="fa-solid fa-hospital-user" maxWidth="880px">
            <form onSubmit={handleRegister} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '12px' }}>
              <input placeholder="Patient Name *" value={form.patient_name} onChange={(e) => setForm({ ...form, patient_name: e.target.value })} style={{ padding: '6px 8px' }} />
              <div style={{ display: 'flex', gap: '6px' }}>
                <input type="number" placeholder="Age *" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} style={{ width: '90px', padding: '6px 8px' }} />
                <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} style={{ flex: 1, padding: '6px 8px' }}>
                  <option>Male</option><option>Female</option><option>Other</option>
                </select>
              </div>
              <input placeholder="Guardian Name (S/O, W/O, D/O)" value={form.guardian_name} onChange={(e) => setForm({ ...form, guardian_name: e.target.value })} style={{ padding: '6px 8px' }} />
              <input placeholder="Mobile Number" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} style={{ padding: '6px 8px' }} />
              <select value={form.department_id} onChange={(e) => setForm({ ...form, department_id: e.target.value })} style={{ padding: '6px 8px' }}>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <input placeholder="Unit" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} style={{ padding: '6px 8px' }} />
              <input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} style={{ gridColumn: 'span 2', padding: '6px 8px' }} />
              <div style={{ gridColumn: 'span 2', display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" style={{ padding: '7px 18px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>
                  Save OPD Registration
                </button>
              </div>
            </form>
          </WindowFrame>
        ) : tab === 'bulk' ? (
          <WindowFrame title="OPD Bulk Entry Automation" iconClass="fa-solid fa-robot">
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px', fontSize: '12px', alignItems: 'center' }}>
              <select value={bulkDeptId} onChange={(e) => setBulkDeptId(e.target.value)} style={{ padding: '5px 8px' }}>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <input value={bulkUnit} onChange={(e) => setBulkUnit(e.target.value)} style={{ width: '90px', padding: '5px 8px' }} />
              <label>New Male: <input type="number" min="0" value={newMale} onChange={(e) => setNewMale(e.target.value)} style={{ width: '60px', padding: '4px' }} /></label>
              <label>New Female: <input type="number" min="0" value={newFemale} onChange={(e) => setNewFemale(e.target.value)} style={{ width: '60px', padding: '4px' }} /></label>
              <button type="button" onClick={generateBulkQueue} style={{ padding: '5px 14px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>
                Create Data
              </button>
              <span style={{ marginLeft: 'auto', fontWeight: 700 }}>Status: {jobStatus}</span>
            </div>

            <div style={{ maxHeight: '340px', overflowY: 'auto', border: '1px solid #cbd5e1', marginBottom: '10px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>S.No.</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Patient Name</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Age/Sex</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Department &amp; Unit</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Investigation</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {queue.map((r) => (
                    <tr key={r.sno}>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.sno}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.patient_name}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.age} / {r.gender}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.dept_name} - {r.unit}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                          <input type="checkbox" checked={r.inv_enabled} onChange={(e) => toggleRowInv(r.sno, e.target.checked)} />
                          <span>{r.investigation}</span>
                        </label>
                      </td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1', fontWeight: 700 }}>{r.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
              <button type="button" onClick={runBulk} style={{ padding: '6px 20px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>RUN</button>
              <button type="button" onClick={stopBulk} style={{ padding: '6px 20px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>STOP</button>
              <button type="button" onClick={resetBulk} style={{ padding: '6px 20px', background: '#e2e8f0', color: '#0f172a', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>RESET QUEUE</button>
            </div>
          </WindowFrame>
        ) : tab === 'patients' ? (
          <WindowFrame title="OPD Patient Search & Edit" iconClass="fa-solid fa-user-pen" maxWidth="980px">
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
              <select value={patientLookupType} onChange={(event) => setPatientLookupType(event.target.value)} style={{ padding: '6px 8px' }}>
                <option value="uhid">UHID</option><option value="opd">OPD Number</option><option value="mobile">Mobile</option><option value="aadhaar">Aadhaar</option>
              </select>
              <input value={patientLookupValue} onChange={(event) => setPatientLookupValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); searchPatientForEdit(); } }} placeholder={`Enter ${patientLookupType.toUpperCase()}...`} style={{ flex: 1, minWidth: '220px', padding: '6px 8px' }} />
              <button type="button" onClick={searchPatientForEdit} style={{ padding: '5px 14px', background: '#1565c0', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}>Search</button>
            </div>
            {patientForEdit ? <form onSubmit={updatePatientDetails} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '9px', fontSize: '12px' }}>
              <label>UHID<input readOnly value={patientForEdit.uhid || ''} style={{ display: 'block', width: '100%', background: '#f1f5f9' }} /></label>
              <label>OPD No.<input readOnly value={patientForEdit.opd_number || ''} style={{ display: 'block', width: '100%', background: '#f1f5f9' }} /></label>
              <label>Name<input required value={patientForEdit.patient_name || ''} onChange={(event) => updateEditField('patient_name', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>
              <label>Title<input value={patientForEdit.name_title || ''} onChange={(event) => updateEditField('name_title', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>
              <label>Age<input type="number" min="0" value={patientForEdit.age} onChange={(event) => updateEditField('age', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>
              <label>Age Unit<select value={patientForEdit.age_unit} onChange={(event) => updateEditField('age_unit', event.target.value)} style={{ display: 'block', width: '100%' }}><option>Years</option><option>Months</option><option>Days</option></select></label>
              <label>Gender<select value={patientForEdit.gender || 'Male'} onChange={(event) => updateEditField('gender', event.target.value)} style={{ display: 'block', width: '100%' }}><option>Male</option><option>Female</option><option>Other</option></select></label>
              <label>Guardian<input value={patientForEdit.guardian_name || ''} onChange={(event) => updateEditField('guardian_name', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>
              <label>Mobile<input value={patientForEdit.phone || ''} onChange={(event) => updateEditField('phone', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>
              <label>Patient Type<input value={patientForEdit.patient_type || ''} onChange={(event) => updateEditField('patient_type', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>
              <label>Source<input value={patientForEdit.source || ''} onChange={(event) => updateEditField('source', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>
              <label>Department<select value={patientForEdit.department_id || ''} onChange={(event) => updateEditField('department_id', event.target.value)} style={{ display: 'block', width: '100%' }}><option value="">Select Department</option>{departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}</select></label>
              <label>Unit<input value={patientForEdit.unit || ''} onChange={(event) => updateEditField('unit', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>
              <label>Doctor ID<input type="number" value={patientForEdit.doctor_id || ''} onChange={(event) => updateEditField('doctor_id', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>
              <label>Registration Fee<input type="number" min="0" step="0.01" value={patientForEdit.registration_fee} onChange={(event) => updateEditField('registration_fee', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>
              <label>Payment Mode<select value={patientForEdit.payment_mode} onChange={(event) => updateEditField('payment_mode', event.target.value)} style={{ display: 'block', width: '100%' }}><option>Cash</option><option>Card</option><option>UPI</option><option>NEFT / RTGS</option></select></label>
              <label>City<input value={patientForEdit.city || ''} onChange={(event) => updateEditField('city', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>
              <label>State<input value={patientForEdit.state || ''} onChange={(event) => updateEditField('state', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>
              <label>ID Proof Type<input value={patientForEdit.id_proof_type || ''} onChange={(event) => updateEditField('id_proof_type', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>
              <label>ID Proof No.<input value={patientForEdit.id_proof_no || ''} onChange={(event) => updateEditField('id_proof_no', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>
              <label style={{ gridColumn: '1 / -1' }}>Address<textarea value={patientForEdit.address || ''} onChange={(event) => updateEditField('address', event.target.value)} style={{ display: 'block', width: '100%' }} /></label>
              <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}><button type="submit" disabled={patientEditSaving} style={{ padding: '7px 16px', background: '#15803d', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}>{patientEditSaving ? 'Saving...' : 'Save Patient Update'}</button></div>
            </form> : <div style={{ color: '#64748b', padding: '12px' }}>Search by one identifier to load a patient record.</div>}
          </WindowFrame>
        ) : tab === 'death' ? (
          <WindowFrame title="OPD Death Registration" iconClass="fa-solid fa-file-circle-xmark" maxWidth="800px">
            <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}><input value={deathUhid} onChange={(event) => setDeathUhid(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); findDeathPatient(); } }} placeholder="Patient UHID" style={{ flex: 1, padding: '6px 8px' }} /><button type="button" onClick={findDeathPatient}>Find Patient</button></div>
            {deathPatient && <form onSubmit={saveDeathRegistration} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '12px' }}>
              <div style={{ gridColumn: '1 / -1', padding: '8px', background: '#eff6ff', border: '1px solid #bfdbfe' }}><strong>{deathPatient.patient_name}</strong> · {deathPatient.uhid} · {deathPatient.age || '-'} / {deathPatient.gender || '-'}</div>
              <label>Department<select required value={deathForm.department_id} onChange={(event) => setDeathForm({ ...deathForm, department_id: event.target.value })} style={{ display: 'block', width: '100%' }}><option value="">Select Department</option>{departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}</select></label>
              <label>Doctor<select required value={deathForm.doctor_id} onChange={(event) => setDeathForm({ ...deathForm, doctor_id: event.target.value })} style={{ display: 'block', width: '100%' }}><option value="">Select Doctor</option>{doctors.filter((doctor) => !deathForm.department_id || String(doctor.department_id) === String(deathForm.department_id)).map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}</select></label>
              <label>Date of Death<input required type="date" value={deathForm.death_date} onChange={(event) => setDeathForm({ ...deathForm, death_date: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
              <label>Time of Death<input required type="time" value={deathForm.death_time} onChange={(event) => setDeathForm({ ...deathForm, death_time: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
              <label>Type of Death<select required value={deathForm.type_of_death} onChange={(event) => setDeathForm({ ...deathForm, type_of_death: event.target.value })} style={{ display: 'block', width: '100%' }}><option value="">Select Type</option><option>Natural</option><option>Accidental</option><option>Suicide</option><option>Homicide</option><option>Unknown</option></select></label>
              <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}><button type="submit" style={{ padding: '7px 16px', background: '#b91c1c', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}>Save Death Registration</button></div>
            </form>}
          </WindowFrame>
        ) : tab === 'reports' ? (
          <WindowFrame title="OPD Reports" iconClass="fa-solid fa-chart-column">
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}><select value={reportType} onChange={(event) => setReportType(event.target.value)} style={{ padding: '5px 8px' }}><option value="statistics">Statistics</option><option value="patient-detail">Patient Detail</option><option value="department">Department Wise</option><option value="unit">Unit Wise</option><option value="new-old">New / Old Wise</option><option value="male-female">Male / Female Wise</option><option value="area">Area Wise</option><option value="time">Time Wise</option><option value="mlc">MLC</option><option value="death">Patient Death</option></select><label>From <input type="date" value={reportFrom} onChange={(event) => setReportFrom(event.target.value)} /></label><label>To <input type="date" value={reportTo} onChange={(event) => setReportTo(event.target.value)} /></label><button type="button" disabled={reportLoading} onClick={loadReport}>{reportLoading ? 'Loading...' : 'Generate'}</button><button type="button" onClick={printReport} disabled={!reportRows.length}><i className="fa-solid fa-print" /> Print</button></div>
            {reportRows.length > 0 && <div style={{ maxHeight: '480px', overflow: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px' }}><thead><tr style={{ background: '#e2e8f0' }}>{Object.keys(reportRows[0]).map((column) => <th key={column} style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'left' }}>{column.replaceAll('_', ' ')}</th>)}</tr></thead><tbody>{reportRows.map((row, index) => <tr key={index}>{Object.keys(reportRows[0]).map((column) => <td key={column} style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{row[column] ?? '-'}</td>)}</tr>)}</tbody></table></div>}
          </WindowFrame>
        ) : null}
      </div>

      <div className="hims-statusbar">
        <span>OPD Module — React</span>
        <span>MGU Hospital HIMS</span>
      </div>
    </div>
  );
}
