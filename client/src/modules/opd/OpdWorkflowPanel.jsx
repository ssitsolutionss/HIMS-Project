import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

const emptyRecord = {
  uhid: '', opd_number: '', patient_category: 'General', patient_type: 'General', panel: '', source: 'General',
  name_title: 'MR.', patient_name: '', gender: 'Male', guardian_relation: 'S/o', guardian_name: '',
  age: '', age_unit: 'Years', phone: '', sms_alert: false, id_proof_type: 'Aadhar', id_proof_no: '',
  city: 'Bhopal', area_village: '', address: '', state: 'MADHYA PRADESH', department_id: '', unit: 'Unit-1',
  doctor_id: '', registration_fee: '500', payment_mode: 'Cash', diagnosis: '', investigation: '', is_mlc: false
};
const inputStyle = { padding: '6px 8px', minWidth: 0 };
const gridStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', fontSize: '12px' };

export default function OpdWorkflowPanel({ mode, departments = [] }) {
  const { showToast } = useToast();
  const [record, setRecord] = useState(emptyRecord);
  const [doctors, setDoctors] = useState([]);
  const [searchBy, setSearchBy] = useState('uhid');
  const [searchValue, setSearchValue] = useState('');
  const [visitRows, setVisitRows] = useState([]);
  const [report, setReport] = useState(null);
  const [fromDate, setFromDate] = useState(new Date().toISOString().slice(0, 10));
  const [toDate, setToDate] = useState(new Date().toISOString().slice(0, 10));
  const [death, setDeath] = useState({ uhid: '', department_id: '', doctor_id: '', death_date: new Date().toISOString().slice(0, 10), death_time: '', type_of_death: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setRecord(emptyRecord);
    setSearchValue('');
    setVisitRows([]);
  }, [mode]);

  useEffect(() => {
    const loadDoctors = async () => {
      const params = record.department_id ? `?department_id=${encodeURIComponent(record.department_id)}` : '';
      const res = await apiFetch(`/api/doctors${params}`);
      if (res.success) setDoctors(res.data || res.doctors || []);
    };
    loadDoctors();
  }, [record.department_id]);

  const updateRecord = (key, value) => setRecord((current) => ({ ...current, [key]: value }));

  const searchEditRecord = async () => {
    if (!searchValue.trim()) {
      showToast('Enter a search value.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const params = new URLSearchParams({ [searchBy]: searchValue.trim() });
      const res = await apiFetch(`/api/edit_patient/search?${params.toString()}`);
      if (!res.success || !res.data) {
        showToast(res.message || 'Patient not found.', 'error');
        return;
      }
      setRecord((current) => ({ ...current, ...res.data, sms_alert: Boolean(res.data.sms_alert) }));
    } catch {
      showToast('Could not connect to patient search.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch('/api/edit_patient/update', {
        method: 'PUT',
        body: { ...record, sms_alert: record.sms_alert ? 'on' : '' }
      });
      if (!res.success) {
        showToast(res.message || 'Patient update failed.', 'error');
        return;
      }
      showToast('Patient registration updated.', 'success');
    } catch {
      showToast('Could not connect to patient records.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveVisit = async (event) => {
    event.preventDefault();
    if (!record.patient_name.trim() || !record.age || !record.department_id || !record.doctor_id) {
      showToast('Name, age, department, and consultant are required.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch('/api/register_visit', {
        method: 'POST',
        body: { ...record, sms_alert: record.sms_alert ? 'on' : '', is_mlc: record.is_mlc ? 'on' : '', source_type: mode === 'revisit' ? 'REVISIT' : 'MANUAL' }
      });
      if (!res.success) {
        showToast(res.message || 'OPD visit could not be saved.', 'error');
        return;
      }
      showToast(`OPD visit ${res.opd_number} saved for UHID ${res.uhid}.`, 'success');
      setRecord({ ...emptyRecord, uhid: mode === 'revisit' ? record.uhid : '' });
    } catch {
      showToast('Could not connect to OPD services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveDeath = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch('/api/death_registration', { method: 'POST', body: death });
      if (!res.success) {
        showToast(res.message || 'Death registration failed.', 'error');
        return;
      }
      showToast(res.message || 'Death registration saved.', 'success');
      setDeath((current) => ({ ...current, uhid: '' }));
    } catch {
      showToast('Could not connect to death registration service.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const loadVisits = async () => {
    const params = new URLSearchParams({ from_date: fromDate, to_date: toDate });
    const res = await apiFetch(`/api/search_visits?${params.toString()}`);
    if (!res.success) {
      showToast(res.message || 'Could not load OPD visits.', 'error');
      return;
    }
    setVisitRows(res.data || []);
  };

  const loadReport = async () => {
    const params = new URLSearchParams({ from_date: fromDate, to_date: toDate });
    const res = await apiFetch(`/api/reports/opd/statistics?${params.toString()}`);
    if (!res.success) {
      showToast(res.message || 'Could not load OPD report.', 'error');
      return;
    }
    setReport(res);
  };

  const title = { edit: 'Edit OPD Patient', revisit: 'OPD Revisit', death: 'OPD Death Registration', search: 'OPD Visit Search', reports: 'OPD Statistics Report' }[mode];

  return (
    <WindowFrame title={title} iconClass="fa-solid fa-hospital-user">
      {mode === 'edit' && <>
        <div style={{ display: 'flex', gap: '7px', flexWrap: 'wrap', marginBottom: '10px' }}><select value={searchBy} onChange={(event) => setSearchBy(event.target.value)}><option value="uhid">UHID</option><option value="opd">OPD number</option><option value="mobile">Mobile</option><option value="aadhaar">Aadhaar</option></select><input value={searchValue} onChange={(event) => setSearchValue(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); searchEditRecord(); } }} placeholder="Search patient" style={{ flex: 1, padding: '6px 8px' }} /><button type="button" disabled={busy} onClick={searchEditRecord}>Search</button></div>
        <PatientForm record={record} updateRecord={updateRecord} departments={departments} doctors={doctors} submit={saveEdit} busy={busy} submitLabel="Save Patient Changes" showVisit />
      </>}
      {mode === 'revisit' && <>
        <div style={{ display: 'flex', gap: '7px', marginBottom: '10px' }}><input value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="Existing UHID" style={{ flex: 1, padding: '6px 8px' }} /><button type="button" onClick={async () => { const res = await apiFetch(`/api/patients/${encodeURIComponent(searchValue.trim())}`); if (res.success) setRecord((current) => ({ ...current, ...res.data })); else showToast(res.message || 'Patient not found.', 'error'); }}>Fetch Patient</button></div>
        <PatientForm record={record} updateRecord={updateRecord} departments={departments} doctors={doctors} submit={saveVisit} busy={busy} submitLabel="Register Revisit" showVisit />
      </>}
      {mode === 'death' && <form onSubmit={saveDeath} style={gridStyle}><input required value={death.uhid} onChange={(event) => setDeath({ ...death, uhid: event.target.value })} placeholder="Patient UHID *" style={inputStyle} /><select required value={death.department_id} onChange={(event) => setDeath({ ...death, department_id: event.target.value })} style={inputStyle}><option value="">Department *</option>{departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}</select><select required value={death.doctor_id} onChange={(event) => setDeath({ ...death, doctor_id: event.target.value })} style={inputStyle}><option value="">Doctor *</option>{doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}</select><input type="date" required value={death.death_date} onChange={(event) => setDeath({ ...death, death_date: event.target.value })} style={inputStyle} /><input type="time" required value={death.death_time} onChange={(event) => setDeath({ ...death, death_time: event.target.value })} style={inputStyle} /><select required value={death.type_of_death} onChange={(event) => setDeath({ ...death, type_of_death: event.target.value })} style={inputStyle}><option value="">Type of death *</option><option>Natural</option><option>Accidental</option><option>Medico Legal</option><option>Other</option></select><button type="submit" disabled={busy}>Save Death Registration</button></form>}
      {mode === 'search' && <><div style={{ display: 'flex', gap: '7px', marginBottom: '10px', flexWrap: 'wrap' }}><label>From <input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label><label>To <input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label><button type="button" onClick={loadVisits}>Search Visits</button></div><ResultTable rows={visitRows} columns={['opd_number', 'uhid', 'patient_name', 'department_name', 'visit_date', 'visit_time', 'doctor_name']} /></>}
      {mode === 'reports' && <><div style={{ display: 'flex', gap: '7px', marginBottom: '10px', flexWrap: 'wrap' }}><label>From <input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label><label>To <input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label><button type="button" onClick={loadReport}>Generate Statistics</button><button type="button" onClick={() => window.print()} title="Print report"><i className="fa-solid fa-print" /></button></div><ResultTable rows={report?.data || []} columns={Object.keys(report?.data?.[0] || {})} /></>}
    </WindowFrame>
  );
}

function PatientForm({ record, updateRecord, departments, doctors, submit, busy, submitLabel, showVisit }) {
  return <form onSubmit={submit} style={gridStyle}>
    <select value={record.patient_type || 'General'} onChange={(event) => updateRecord('patient_type', event.target.value)} style={inputStyle}><option>General</option><option>Staff</option></select>
    <select value={record.source || 'General'} onChange={(event) => updateRecord('source', event.target.value)} style={inputStyle}><option>General</option><option>Emergency</option></select>
    <input value={record.uhid || ''} onChange={(event) => updateRecord('uhid', event.target.value)} placeholder="UHID (empty generates new)" style={inputStyle} />
    <select value={record.name_title || 'MR.'} onChange={(event) => updateRecord('name_title', event.target.value)} style={inputStyle}><option>MR.</option><option>MRS.</option><option>MS.</option><option>B/O</option></select>
    <input required value={record.patient_name || ''} onChange={(event) => updateRecord('patient_name', event.target.value)} placeholder="Patient name *" style={inputStyle} />
    <select value={record.gender || 'Male'} onChange={(event) => updateRecord('gender', event.target.value)} style={inputStyle}><option>Male</option><option>Female</option><option>Other</option></select>
    <input required type="number" min="0" value={record.age || ''} onChange={(event) => updateRecord('age', event.target.value)} placeholder="Age *" style={inputStyle} />
    <select value={record.age_unit || 'Years'} onChange={(event) => updateRecord('age_unit', event.target.value)} style={inputStyle}><option>Years</option><option>Months</option><option>Days</option></select>
    <select value={record.guardian_relation || 'S/o'} onChange={(event) => updateRecord('guardian_relation', event.target.value)} style={inputStyle}><option>S/o</option><option>D/o</option><option>W/o</option><option>C/o</option></select>
    <input value={record.guardian_name || ''} onChange={(event) => updateRecord('guardian_name', event.target.value)} placeholder="Guardian name" style={inputStyle} />
    <input value={record.phone || ''} onChange={(event) => updateRecord('phone', event.target.value)} placeholder="Mobile" style={inputStyle} />
    <input value={record.city || ''} onChange={(event) => updateRecord('city', event.target.value)} placeholder="City" style={inputStyle} />
    <input value={record.address || ''} onChange={(event) => updateRecord('address', event.target.value)} placeholder="Address" style={inputStyle} />
    <input value={record.state || ''} onChange={(event) => updateRecord('state', event.target.value)} placeholder="State" style={inputStyle} />
    <select value={record.id_proof_type || 'Aadhar'} onChange={(event) => updateRecord('id_proof_type', event.target.value)} style={inputStyle}><option>Aadhar</option><option>Voter ID</option></select>
    <input value={record.id_proof_no || ''} onChange={(event) => updateRecord('id_proof_no', event.target.value)} placeholder="Identification number" style={inputStyle} />
    {showVisit && <>
      <select required value={record.department_id || ''} onChange={(event) => updateRecord('department_id', event.target.value)} style={inputStyle}><option value="">Department *</option>{departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}</select>
      <select value={record.unit || 'Unit-1'} onChange={(event) => updateRecord('unit', event.target.value)} style={inputStyle}><option>Unit-1</option><option>Unit-2</option><option>Unit-3</option></select>
      <select required value={record.doctor_id || ''} onChange={(event) => updateRecord('doctor_id', event.target.value)} style={inputStyle}><option value="">Consultant *</option>{doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}</select>
      <input required type="number" min="0" step="0.01" value={record.registration_fee || ''} onChange={(event) => updateRecord('registration_fee', event.target.value)} placeholder="Registration fee *" style={inputStyle} />
      <select value={record.payment_mode || 'Cash'} onChange={(event) => updateRecord('payment_mode', event.target.value)} style={inputStyle}><option>Cash</option><option>Card</option><option>UPI</option></select>
      <input value={record.diagnosis || ''} onChange={(event) => updateRecord('diagnosis', event.target.value)} placeholder="Diagnosis" style={inputStyle} />
      <input value={record.investigation || ''} onChange={(event) => updateRecord('investigation', event.target.value)} placeholder="Investigation advice" style={inputStyle} />
      <label><input type="checkbox" checked={Boolean(record.is_mlc)} onChange={(event) => updateRecord('is_mlc', event.target.checked)} /> MLC</label>
      <label><input type="checkbox" checked={Boolean(record.sms_alert)} onChange={(event) => updateRecord('sms_alert', event.target.checked)} /> SMS alert</label>
    </>}
    <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}><button type="submit" disabled={busy}>{busy ? 'Saving...' : submitLabel}</button></div>
  </form>;
}

function ResultTable({ rows, columns }) {
  if (!columns.length) return <div style={{ color: '#64748b', fontSize: '12px' }}>Select a date range and load records.</div>;
  return <div style={{ overflow: 'auto', maxHeight: '460px' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}><thead><tr style={{ background: '#e2e8f0', textAlign: 'left' }}>{columns.map((column) => <th key={column} style={{ padding: '6px', border: '1px solid #cbd5e1' }}>{column.replace(/_/g, ' ')}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={row.opd_number || row.uhid || index}>{columns.map((column) => <td key={column} style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{String(row[column] ?? '-')}</td>)}</tr>)}{rows.length === 0 && <tr><td colSpan={columns.length} style={{ padding: '14px', textAlign: 'center', color: '#64748b' }}>No records found.</td></tr>}</tbody></table></div>;
}