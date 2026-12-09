import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

const formStyle = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '8px', fontSize: '12px' };
const inputStyle = { padding: '6px 8px', minWidth: 0 };

const emptyPatient = {
  ipd_number: '', uhid: '', patient_name: '', guardian_name: '', age: '', age_unit: 'Years', gender: 'Male',
  phone: '', address: '', city: '', state: '', patient_type: 'General', department_id: '', doctor_id: '',
  ward: '', bed_number: '', unit: 'Unit-1', diagnosis: '', admission_advice_number: '', comment: '',
  discharge_date: new Date().toISOString().slice(0, 10), discharge_time: '', discharge_status: 'Normal', icd_code: '', final_diagnosis: '', remark: ''
};

export default function IpdWorkflowPanel({ mode, departments, onRefresh, onSelectTab }) {
  const { showToast } = useToast();
  const [form, setForm] = useState(emptyPatient);
  const [searchValue, setSearchValue] = useState('');
  const [adviceRows, setAdviceRows] = useState([]);
  const [transferHistory, setTransferHistory] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setForm(emptyPatient);
    setSearchValue('');
    setTransferHistory([]);
    if (mode === 'advice') loadAdvices();
  }, [mode]);

  const updateForm = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const loadAdvices = async () => {
    const res = await apiFetch('/api/ipd/admission-advices?status=Pending%20Reception');
    if (!res.success) {
      showToast(res.message || 'Could not load admission advice.', 'error');
      return;
    }
    setAdviceRows(res.data || []);
  };

  const loadPatient = async (explicitValue = searchValue) => {
    const value = explicitValue.trim();
    if (!value) {
      showToast('Enter an IPD number or UHID.', 'warning');
      return null;
    }
    setLoading(true);
    try {
      const key = value.toUpperCase().startsWith('IP') ? 'ipd_number' : 'uhid';
      const res = await apiFetch(`/api/ipd/patient/search?${key}=${encodeURIComponent(value)}`);
      if (!res.success || !res.data) {
        showToast(res.message || res.error || 'IPD patient not found.', 'error');
        return null;
      }
      const loaded = { ...emptyPatient, ...res.data };
      setForm((current) => ({ ...current, ...loaded }));
      return loaded;
    } catch {
      showToast('Could not connect to IPD services.', 'error');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const submitAdmission = async (event) => {
    event.preventDefault();
    const body = {
      uhid: form.uhid.trim(),
      department_id: form.department_id || null,
      doctor_id: form.doctor_id || null,
      ward: form.ward.trim(),
      bed_number: form.bed_number.trim(),
      diagnosis: form.diagnosis.trim(),
      unit: form.unit.trim(),
      admission_advice_number: form.admission_advice_number.trim() || null
    };
    setLoading(true);
    try {
      const res = await apiFetch('/api/ipd/admit', { method: 'POST', body });
      if (!res.success) {
        showToast(res.error || res.message || 'Admission failed.', 'error');
        return;
      }
      showToast(`Patient admitted as ${res.ipd_number}.`, 'success');
      setForm({ ...emptyPatient });
      onRefresh?.();
      onSelectTab?.('admissions');
    } catch {
      showToast('Could not connect to IPD services.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const submitEdit = async (event) => {
    event.preventDefault();
    if (!form.ipd_number) return;
    setLoading(true);
    try {
      const res = await apiFetch(`/api/ipd/admit/${encodeURIComponent(form.ipd_number)}`, {
        method: 'PUT',
        body: {
          ...form,
          department_id: form.department_id || null,
          doctor_id: form.doctor_id || null
        }
      });
      if (!res.success) {
        showToast(res.error || res.message || 'Admission update failed.', 'error');
        return;
      }
      showToast(res.message || 'Admission updated.', 'success');
      onRefresh?.();
    } catch {
      showToast('Could not connect to IPD services.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const submitTransfer = async (event) => {
    event.preventDefault();
    if (!form.ipd_number) {
      showToast('Load an active admission first.', 'warning');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch('/api/ipd/transfer', {
        method: 'POST',
        body: {
          ipd_number: form.ipd_number,
          new_department_id: form.department_id || null,
          new_doctor_id: form.doctor_id || null,
          new_ward: form.ward,
          new_bed_number: form.bed_number,
          comment: form.comment
        }
      });
      if (!res.success) {
        showToast(res.error || res.message || 'Transfer failed.', 'error');
        return;
      }
      showToast(res.message || 'Patient transferred.', 'success');
      await loadTransferHistory(form.ipd_number);
      onRefresh?.();
    } catch {
      showToast('Could not connect to IPD services.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadTransferHistory = async (ipdNumber) => {
    const res = await apiFetch(`/api/ipd/transfer_history/${encodeURIComponent(ipdNumber)}`);
    if (res.success) setTransferHistory(res.data || []);
  };

  const searchForDischarge = async () => {
    const value = searchValue.trim();
    if (!value) return;
    const ipdNumber = value.toUpperCase().startsWith('IP') ? value : form.ipd_number;
    if (!ipdNumber) {
      showToast('Search by IPD number to load a discharge record.', 'warning');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch(`/api/ipd/discharge/search/${encodeURIComponent(ipdNumber)}`);
      if (!res.success || !res.data) {
        showToast(res.message || res.error || 'Admission not found.', 'error');
        return;
      }
      setForm((current) => ({ ...current, ...res.data, ipd_number: res.data.ipd_number, final_diagnosis: res.data.final_diagnosis || res.data.summary_diagnosis || '' }));
    } catch {
      showToast('Could not connect to discharge services.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const submitDischarge = async (event) => {
    event.preventDefault();
    if (!form.ipd_number) return;
    const hasExisting = Boolean(form.discharge_no);
    setLoading(true);
    try {
      const res = await apiFetch(hasExisting ? `/api/ipd/discharge/${encodeURIComponent(form.ipd_number)}` : '/api/ipd/discharge', {
        method: hasExisting ? 'PUT' : 'POST',
        body: {
          ipd_number: form.ipd_number,
          discharge_date: form.discharge_date,
          discharge_time: form.discharge_time,
          discharge_status: form.discharge_status,
          icd_code: form.icd_code,
          final_diagnosis: form.final_diagnosis,
          remark: form.remark
        }
      });
      if (!res.success) {
        showToast(res.error || res.message || 'Discharge failed.', 'error');
        return;
      }
      showToast(res.message || 'Discharge record saved.', 'success');
      onRefresh?.();
    } catch {
      showToast('Could not connect to discharge services.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const selectAdvice = (advice) => {
    setForm((current) => ({
      ...current,
      uhid: advice.uhid || '',
      patient_name: advice.master_patient_name || advice.patient_name || '',
      department_id: String(advice.department_id || ''),
      doctor_id: String(advice.doctor_id || ''),
      ward: advice.ward || '',
      bed_number: advice.bed_number || '',
      unit: advice.unit || 'Unit-1',
      diagnosis: advice.provisional_diagnosis || advice.diagnosis || '',
      admission_advice_number: advice.advice_number || ''
    }));
    onSelectTab?.('admit');
  };

  const titleMap = {
    admit: 'New IPD Admission', advice: 'Doctor Admission Advice', edit: 'Edit IPD Admission',
    transfer: 'Department / Ward Transfer', discharge: 'IPD Discharge'
  };

  return (
    <WindowFrame title={titleMap[mode]} iconClass="fa-solid fa-bed-pulse">
      {mode === 'advice' ? (
        <div style={{ overflow: 'auto', maxHeight: '480px' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}><thead><tr style={{ background: '#e2e8f0', textAlign: 'left' }}>{['Advice No.', 'Patient', 'UHID / OPD', 'Department', 'Status', 'Action'].map((head) => <th key={head} style={{ padding: '6px', border: '1px solid #cbd5e1' }}>{head}</th>)}</tr></thead><tbody>
        {adviceRows.map((advice) => <tr key={advice.advice_number}><td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{advice.advice_number}</td><td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{advice.master_patient_name || advice.patient_name}</td><td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{advice.uhid} / {advice.opd_number || '-'}</td><td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{advice.department_name || advice.department_id}</td><td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{advice.status}</td><td style={{ padding: '5px', border: '1px solid #cbd5e1' }}><button type="button" onClick={() => selectAdvice(advice)}>Admit from Advice</button></td></tr>)}
        {adviceRows.length === 0 && <tr><td colSpan={6} style={{ padding: '14px', textAlign: 'center', color: '#64748b' }}>No pending admission advice.</td></tr>}
      </tbody></table></div>
      ) : mode === 'admit' ? (
        <form onSubmit={submitAdmission} style={formStyle}>
          <input required value={form.uhid} onChange={(event) => updateForm('uhid', event.target.value)} placeholder="UHID *" style={inputStyle} />
          <input value={form.admission_advice_number} onChange={(event) => updateForm('admission_advice_number', event.target.value)} placeholder="Admission advice no. (optional)" style={inputStyle} />
          <select required value={form.department_id} onChange={(event) => updateForm('department_id', event.target.value)} style={inputStyle}><option value="">Select department *</option>{departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}</select>
          <input value={form.doctor_id} onChange={(event) => updateForm('doctor_id', event.target.value)} placeholder="Doctor ID" style={inputStyle} />
          <input required value={form.ward} onChange={(event) => updateForm('ward', event.target.value)} placeholder="Ward *" style={inputStyle} />
          <input value={form.bed_number} onChange={(event) => updateForm('bed_number', event.target.value)} placeholder="Bed number" style={inputStyle} />
          <input value={form.unit} onChange={(event) => updateForm('unit', event.target.value)} placeholder="Unit" style={inputStyle} />
          <input value={form.diagnosis} onChange={(event) => updateForm('diagnosis', event.target.value)} placeholder="Provisional diagnosis" style={inputStyle} />
          <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}><button type="submit" disabled={loading}>{loading ? 'Saving...' : 'Admit Patient'}</button></div>
        </form>
      ) : mode === 'edit' ? (
        <form onSubmit={submitEdit} style={formStyle}>
          <div style={{ gridColumn: '1 / -1', display: 'flex', gap: '6px' }}><input value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="IPD number or UHID" style={{ flex: 1, ...inputStyle }} /><button type="button" disabled={loading} onClick={() => loadPatient()}>Search</button></div>
          <input value={form.ipd_number} readOnly placeholder="IPD number" style={inputStyle} /><input value={form.patient_name} onChange={(event) => updateForm('patient_name', event.target.value)} placeholder="Patient name" style={inputStyle} /><input value={form.guardian_name} onChange={(event) => updateForm('guardian_name', event.target.value)} placeholder="Guardian name" style={inputStyle} /><input value={form.phone} onChange={(event) => updateForm('phone', event.target.value)} placeholder="Phone" style={inputStyle} />
          <select value={form.department_id || ''} onChange={(event) => updateForm('department_id', event.target.value)} style={inputStyle}><option value="">Select department</option>{departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}</select><input value={form.doctor_id || ''} onChange={(event) => updateForm('doctor_id', event.target.value)} placeholder="Doctor ID" style={inputStyle} /><input value={form.ward} onChange={(event) => updateForm('ward', event.target.value)} placeholder="Ward" style={inputStyle} /><input value={form.bed_number} onChange={(event) => updateForm('bed_number', event.target.value)} placeholder="Bed" style={inputStyle} /><input value={form.age} onChange={(event) => updateForm('age', event.target.value)} placeholder="Age" style={inputStyle} /><select value={form.gender || 'Male'} onChange={(event) => updateForm('gender', event.target.value)} style={inputStyle}><option>Male</option><option>Female</option><option>Other</option></select><input value={form.address || ''} onChange={(event) => updateForm('address', event.target.value)} placeholder="Address" style={inputStyle} /><div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}><button type="submit" disabled={loading || !form.ipd_number}>Save Changes</button></div>
        </form>
      ) : mode === 'transfer' ? (
        <form onSubmit={submitTransfer} style={formStyle}>
          <div style={{ gridColumn: '1 / -1', display: 'flex', gap: '6px' }}><input value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="IPD number or UHID" style={{ flex: 1, ...inputStyle }} /><button type="button" disabled={loading} onClick={async () => { const loaded = await loadPatient(); if (loaded?.ipd_number) loadTransferHistory(loaded.ipd_number); }}>Search</button></div>
          <input value={form.ipd_number} readOnly placeholder="IPD number" style={inputStyle} /><input value={form.patient_name} readOnly placeholder="Patient name" style={inputStyle} /><select required value={form.department_id || ''} onChange={(event) => updateForm('department_id', event.target.value)} style={inputStyle}><option value="">New department *</option>{departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}</select><input value={form.doctor_id || ''} onChange={(event) => updateForm('doctor_id', event.target.value)} placeholder="New doctor ID" style={inputStyle} /><input required value={form.ward} onChange={(event) => updateForm('ward', event.target.value)} placeholder="New ward *" style={inputStyle} /><input value={form.bed_number} onChange={(event) => updateForm('bed_number', event.target.value)} placeholder="New bed" style={inputStyle} /><input value={form.comment} onChange={(event) => updateForm('comment', event.target.value)} placeholder="Transfer reason / comment" style={inputStyle} /><div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}><button type="submit" disabled={loading || !form.ipd_number}>Transfer Patient</button></div>
          {transferHistory.length > 0 && <div style={{ gridColumn: '1 / -1' }}><strong>Transfer History</strong>{transferHistory.map((row) => <div key={row.id} style={{ padding: '5px 0', borderBottom: '1px solid #e2e8f0' }}>{row.transfer_date}: {row.old_dept_name || '-'} / {row.old_ward || '-'} → {row.new_dept_name || '-'} / {row.new_ward || '-'} · {row.comment || ''}</div>)}</div>}
        </form>
      ) : (
        <form onSubmit={submitDischarge} style={formStyle}>
          <div style={{ gridColumn: '1 / -1', display: 'flex', gap: '6px' }}><input value={searchValue} onChange={(event) => setSearchValue(event.target.value)} placeholder="IPD number" style={{ flex: 1, ...inputStyle }} /><button type="button" disabled={loading} onClick={searchForDischarge}>Load Discharge Record</button></div>
          <input value={form.ipd_number} readOnly placeholder="IPD number" style={inputStyle} /><input value={form.patient_name} readOnly placeholder="Patient name" style={inputStyle} /><input type="date" value={form.discharge_date || ''} onChange={(event) => updateForm('discharge_date', event.target.value)} style={inputStyle} /><input type="time" value={form.discharge_time || ''} onChange={(event) => updateForm('discharge_time', event.target.value)} style={inputStyle} /><select value={form.discharge_status || 'Normal'} onChange={(event) => updateForm('discharge_status', event.target.value)} style={inputStyle}><option>Normal</option><option>LAMA</option><option>Absconded</option><option>Death</option><option>Transfer</option></select><input value={form.icd_code || ''} onChange={(event) => updateForm('icd_code', event.target.value)} placeholder="ICD code" style={inputStyle} /><input value={form.final_diagnosis || ''} onChange={(event) => updateForm('final_diagnosis', event.target.value)} placeholder="Final diagnosis" style={inputStyle} /><input value={form.remark || ''} onChange={(event) => updateForm('remark', event.target.value)} placeholder="Remarks" style={inputStyle} /><div style={{ gridColumn: '1 / -1', color: '#854d0e' }}>Final discharge requires an issued doctor discharge advice and a reviewed/issued discharge summary.</div><div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}><button type="submit" disabled={loading || !form.ipd_number}>{form.discharge_no ? 'Update Discharge' : 'Complete Discharge'}</button></div>
        </form>
      )}
    </WindowFrame>
  );
}