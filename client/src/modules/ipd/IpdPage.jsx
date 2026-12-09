import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

export default function IpdPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [tab, setTab] = useState('admissions');
  const [admissions, setAdmissions] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [admissionSearch, setAdmissionSearch] = useState('');
  const [admissionPatient, setAdmissionPatient] = useState(null);
  const [admissionForm, setAdmissionForm] = useState({ department_id: '', doctor_id: '', ward: '', bed_number: '', diagnosis: '', unit: 'Unit-1', admission_advice_number: '' });
  const [transferForm, setTransferForm] = useState({ ipd_number: '', new_department_id: '', new_doctor_id: '', new_ward: '', new_bed_number: '', comment: '' });
  const [dischargeSearch, setDischargeSearch] = useState('');
  const [dischargePatient, setDischargePatient] = useState(null);
  const [dischargeForm, setDischargeForm] = useState({ discharge_date: new Date().toISOString().slice(0, 10), discharge_time: '', discharge_status: 'Normal', icd_code: '', final_diagnosis: '', remark: '' });
  const [busy, setBusy] = useState(false);
  const [bulkDeptId, setBulkDeptId] = useState('');
  const [bulkUnit, setBulkUnit] = useState('Unit-1');
  const [bulkLimit, setBulkLimit] = useState(5);
  const [eligibleRows, setEligibleRows] = useState([]);

  const loadAdmissions = async () => {
    const res = await apiFetch('/api/ipd/patients');
    if (res.success) setAdmissions(res.admissions || res.data || []);
    else showToast(res.message || res.error || 'Could not load admissions.', 'error');
  };

  useEffect(() => {
    loadAdmissions();
    Promise.all([apiFetch('/api/departments'), apiFetch('/api/doctors')]).then(([res, doctorsRes]) => {
      if (res.success) {
        const list = res.departments || res.data || [];
        setDepartments(list);
        if (list.length > 0) {
          setBulkDeptId(String(list[0].id));
          setAdmissionForm((form) => ({ ...form, department_id: String(list[0].id) }));
          setTransferForm((form) => ({ ...form, new_department_id: String(list[0].id) }));
        }
      }
      if (doctorsRes.success) setDoctors(doctorsRes.doctors || doctorsRes.data || []);
    });
  }, []);

  const findAdmissionPatient = async () => {
    if (!admissionSearch.trim()) return;
    const res = await apiFetch(`/api/patients/search?q=${encodeURIComponent(admissionSearch.trim())}`);
    const patient = (res.data || []).find((item) => String(item.uhid).toUpperCase() === admissionSearch.trim().toUpperCase()) || (res.data || [])[0];
    if (!res.success || !patient) {
      setAdmissionPatient(null);
      showToast(res.message || 'Patient not found.', 'warning');
      return;
    }
    setAdmissionPatient(patient);
  };

  const createAdmission = async (event) => {
    event.preventDefault();
    if (!admissionPatient) {
      showToast('Find and verify the patient first.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch('/api/ipd/admit', {
        method: 'POST',
        body: { ...admissionForm, uhid: admissionPatient.uhid, department_id: Number(admissionForm.department_id), doctor_id: Number(admissionForm.doctor_id) }
      });
      if (!res.success) {
        showToast(res.message || res.error || 'Admission failed.', 'error');
        return;
      }
      showToast(`Admitted ${admissionPatient.patient_name} as ${res.ipd_number}.`, 'success');
      setAdmissionPatient(null);
      setAdmissionSearch('');
      setAdmissionForm((form) => ({ ...form, ward: '', bed_number: '', diagnosis: '', admission_advice_number: '' }));
      await loadAdmissions();
    } catch {
      showToast('Could not connect to IPD admission services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const submitTransfer = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch('/api/ipd/transfer', {
        method: 'POST',
        body: { ...transferForm, new_department_id: Number(transferForm.new_department_id), new_doctor_id: Number(transferForm.new_doctor_id) }
      });
      if (!res.success) {
        showToast(res.message || res.error || 'Transfer failed.', 'error');
        return;
      }
      showToast(res.message || 'Patient transferred.', 'success');
      await loadAdmissions();
    } catch {
      showToast('Could not connect to IPD transfer services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const findDischargePatient = async () => {
    if (!dischargeSearch.trim()) return;
    const res = await apiFetch(`/api/ipd/discharge/search/${encodeURIComponent(dischargeSearch.trim())}`);
    if (!res.success) {
      setDischargePatient(null);
      showToast(res.message || res.error || 'Admission not found.', 'warning');
      return;
    }
    setDischargePatient(res.data);
  };

  const submitDischarge = async (event) => {
    event.preventDefault();
    if (!dischargePatient?.ipd_number) return;
    setBusy(true);
    try {
      const res = await apiFetch('/api/ipd/discharge', {
        method: 'POST',
        body: { ...dischargeForm, ipd_number: dischargePatient.ipd_number }
      });
      if (!res.success) {
        showToast(res.message || res.error || 'Discharge could not be completed.', 'error');
        return;
      }
      showToast(res.message || 'Patient discharged.', 'success');
      setDischargePatient(null);
      setDischargeSearch('');
      await loadAdmissions();
    } catch {
      showToast('Could not connect to IPD discharge services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const fetchEligibleTodayOpd = async () => {
    if (!bulkDeptId) return;
    const dept = departments.find((d) => String(d.id) === String(bulkDeptId));
    const [mRes, fRes] = await Promise.all([
      apiFetch(`/api/ipd/bulk/eligible_opd_patients?department_id=${bulkDeptId}&unit=${encodeURIComponent(bulkUnit)}&gender=Male&limit=${bulkLimit}`),
      apiFetch(`/api/ipd/bulk/eligible_opd_patients?department_id=${bulkDeptId}&unit=${encodeURIComponent(bulkUnit)}&gender=Female&limit=${bulkLimit}`)
    ]);
    const combined = [...(mRes.data || []), ...(fRes.data || [])].map((p, idx) => ({
      sno: idx + 1,
      patient_name: p.patient_name,
      uhid: p.uhid,
      opd_number: p.opd_number,
      opd_visit_date: p.visit_date,
      age: p.age,
      gender: p.gender,
      dept_id: bulkDeptId,
      dept_name: dept?.name || p.department_name || '',
      unit: p.unit || bulkUnit,
      doctor_id: p.doctor_id || 1,
      selected: true
    }));
    setEligibleRows(combined);
    if (combined.length === 0) {
      showToast("No eligible today's simulated OPD patients found.", 'warning');
    } else {
      const createRes = await apiFetch('/api/ipd/bulk_job/create', { method: 'POST', body: { items: combined } });
      if (createRes.success) showToast(`Queued ${combined.length} eligible today OPD patients.`, 'success');
      else showToast(createRes.message || 'Queue validation rejected.', 'error');
    }
  };

  const runIpdBulk = async () => {
    const res = await apiFetch('/api/ipd/bulk_job/run', { method: 'POST' });
    if (res.success) showToast('IPD Bulk Admission started.', 'success');
    else showToast(res.message || 'Could not start IPD job.', 'error');
  };

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" onClick={() => setTab('admissions')} style={{ padding: '4px 12px', background: tab === 'admissions' ? '#1565c0' : '#e2e8f0', color: tab === 'admissions' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
            Current Admissions ({admissions.length})
          </button>
          <button type="button" onClick={() => setTab('admit')} style={{ padding: '4px 12px', background: tab === 'admit' ? '#1565c0' : '#e2e8f0', color: tab === 'admit' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>New Admission</button>
          <button type="button" onClick={() => { setTransferForm((form) => ({ ...form, ipd_number: admissions[0]?.ipd_number || '' })); setTab('transfer'); }} style={{ padding: '4px 12px', background: tab === 'transfer' ? '#1565c0' : '#e2e8f0', color: tab === 'transfer' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>Transfer</button>
          <button type="button" onClick={() => setTab('discharge')} style={{ padding: '4px 12px', background: tab === 'discharge' ? '#1565c0' : '#e2e8f0', color: tab === 'discharge' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>Discharge</button>
          <button type="button" onClick={() => setTab('bulk')} style={{ padding: '4px 12px', background: tab === 'bulk' ? '#1565c0' : '#e2e8f0', color: tab === 'bulk' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
            IPD Bulk Simulation
          </button>
        </div>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>

      <div className="hims-workspace">
        {tab === 'admissions' ? (
          <WindowFrame title="Current IPD Admissions" iconClass="fa-solid fa-bed-pulse">
            <div style={{ maxHeight: '480px', overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                    <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>IPD No.</th>
                    <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>UHID</th>
                    <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Patient Name</th>
                    <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Ward / Bed</th>
                    <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {admissions.map((a) => (
                    <tr key={a.ipd_number}>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1', fontWeight: 700 }}>{a.ipd_number}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{a.uhid}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{a.patient_name || '-'}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{a.ward} / {a.bed_number}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{a.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </WindowFrame>
        ) : tab === 'bulk' ? (
          <WindowFrame title="IPD Bulk Simulation (Today's Eligible OPD Patients Only)" iconClass="fa-solid fa-users-viewfinder">
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px', fontSize: '12px' }}>
              <select value={bulkDeptId} onChange={(e) => setBulkDeptId(e.target.value)} style={{ padding: '5px 8px' }}>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <input value={bulkUnit} onChange={(e) => setBulkUnit(e.target.value)} style={{ width: '90px', padding: '5px 8px' }} />
              <label>Limit/Gender: <input type="number" min="1" value={bulkLimit} onChange={(e) => setBulkLimit(e.target.value)} style={{ width: '60px', padding: '4px' }} /></label>
              <button type="button" onClick={fetchEligibleTodayOpd} style={{ padding: '5px 14px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
                Create Data (Today's OPD)
              </button>
              <button type="button" onClick={runIpdBulk} style={{ padding: '5px 14px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
                RUN IPD Admission
              </button>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>S.No.</th>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Patient</th>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>UHID</th>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Today OPD No.</th>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Dept &amp; Unit</th>
                </tr>
              </thead>
              <tbody>
                {eligibleRows.map((r) => (
                  <tr key={r.opd_number}>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.sno}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.patient_name}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.uhid}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1', fontWeight: 700 }}>{r.opd_number}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.dept_name} - {r.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </WindowFrame>
        ) : tab === 'admit' ? (
          <WindowFrame title="New IPD Admission" iconClass="fa-solid fa-bed-pulse" maxWidth="900px">
            <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}><input value={admissionSearch} onChange={(event) => setAdmissionSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); findAdmissionPatient(); } }} placeholder="Search exact patient UHID..." style={{ flex: 1, padding: '6px 8px' }} /><button type="button" onClick={findAdmissionPatient}>Find Patient</button></div>
            {admissionPatient && <form onSubmit={createAdmission} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '10px', fontSize: '12px' }}>
              <div style={{ gridColumn: '1 / -1', padding: '8px', background: '#eff6ff', border: '1px solid #bfdbfe' }}><strong>{admissionPatient.patient_name}</strong> · {admissionPatient.uhid} · {admissionPatient.age || '-'} / {admissionPatient.gender || '-'}</div>
              <label>Department<select required value={admissionForm.department_id} onChange={(event) => setAdmissionForm({ ...admissionForm, department_id: event.target.value })} style={{ display: 'block', width: '100%' }}><option value="">Select Department</option>{departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}</select></label>
              <label>Doctor<select required value={admissionForm.doctor_id} onChange={(event) => setAdmissionForm({ ...admissionForm, doctor_id: event.target.value })} style={{ display: 'block', width: '100%' }}><option value="">Select Doctor</option>{doctors.filter((doctor) => !admissionForm.department_id || String(doctor.department_id) === String(admissionForm.department_id)).map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}</select></label>
              <label>Ward<input required value={admissionForm.ward} onChange={(event) => setAdmissionForm({ ...admissionForm, ward: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
              <label>Bed Number<input value={admissionForm.bed_number} onChange={(event) => setAdmissionForm({ ...admissionForm, bed_number: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
              <label>Unit<input value={admissionForm.unit} onChange={(event) => setAdmissionForm({ ...admissionForm, unit: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
              <label>Admission Advice No.<input value={admissionForm.admission_advice_number} onChange={(event) => setAdmissionForm({ ...admissionForm, admission_advice_number: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
              <label style={{ gridColumn: '1 / -1' }}>Provisional Diagnosis<input value={admissionForm.diagnosis} onChange={(event) => setAdmissionForm({ ...admissionForm, diagnosis: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
              <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}><button type="submit" disabled={busy} style={{ padding: '7px 16px', background: '#15803d', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}>{busy ? 'Saving...' : 'Admit Patient'}</button></div>
            </form>}
          </WindowFrame>
        ) : tab === 'transfer' ? (
          <WindowFrame title="IPD Department / Ward Transfer" iconClass="fa-solid fa-arrow-right-arrow-left" maxWidth="800px">
            <form onSubmit={submitTransfer} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '12px' }}>
              <label style={{ gridColumn: '1 / -1' }}>Active Admission<select required value={transferForm.ipd_number} onChange={(event) => setTransferForm({ ...transferForm, ipd_number: event.target.value })} style={{ display: 'block', width: '100%' }}><option value="">Select IPD Patient</option>{admissions.filter((admission) => admission.status === 'Admitted').map((admission) => <option key={admission.ipd_number} value={admission.ipd_number}>{admission.ipd_number} · {admission.patient_name} · {admission.ward}/{admission.bed_number}</option>)}</select></label>
              <label>New Department<select required value={transferForm.new_department_id} onChange={(event) => setTransferForm({ ...transferForm, new_department_id: event.target.value })} style={{ display: 'block', width: '100%' }}><option value="">Select Department</option>{departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}</select></label>
              <label>New Doctor<select required value={transferForm.new_doctor_id} onChange={(event) => setTransferForm({ ...transferForm, new_doctor_id: event.target.value })} style={{ display: 'block', width: '100%' }}><option value="">Select Doctor</option>{doctors.filter((doctor) => !transferForm.new_department_id || String(doctor.department_id) === String(transferForm.new_department_id)).map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}</select></label>
              <label>New Ward<input required value={transferForm.new_ward} onChange={(event) => setTransferForm({ ...transferForm, new_ward: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
              <label>New Bed<input value={transferForm.new_bed_number} onChange={(event) => setTransferForm({ ...transferForm, new_bed_number: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
              <label style={{ gridColumn: '1 / -1' }}>Transfer Note<input value={transferForm.comment} onChange={(event) => setTransferForm({ ...transferForm, comment: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
              <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}><button type="submit" disabled={busy} style={{ padding: '7px 16px', background: '#1565c0', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}>{busy ? 'Saving...' : 'Transfer Patient'}</button></div>
            </form>
          </WindowFrame>
        ) : (
          <WindowFrame title="IPD Final Discharge" iconClass="fa-solid fa-person-walking-arrow-right" maxWidth="900px">
            <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}><input value={dischargeSearch} onChange={(event) => setDischargeSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); findDischargePatient(); } }} placeholder="Enter IPD number..." style={{ flex: 1, padding: '6px 8px' }} /><button type="button" onClick={findDischargePatient}>Search Admission</button></div>
            {dischargePatient && <form onSubmit={submitDischarge} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '12px' }}>
              <div style={{ gridColumn: '1 / -1', padding: '8px', background: '#eff6ff', border: '1px solid #bfdbfe' }}><strong>{dischargePatient.patient_name}</strong> · {dischargePatient.ipd_number} · {dischargePatient.department || ''}<br />Advice: {dischargePatient.advice_status || 'Not issued'} · Summary: {dischargePatient.summary_status || 'Missing'}</div>
              <label>Date<input required type="date" value={dischargeForm.discharge_date} onChange={(event) => setDischargeForm({ ...dischargeForm, discharge_date: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
              <label>Time<input required type="time" value={dischargeForm.discharge_time} onChange={(event) => setDischargeForm({ ...dischargeForm, discharge_time: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
              <label>Status<select value={dischargeForm.discharge_status} onChange={(event) => setDischargeForm({ ...dischargeForm, discharge_status: event.target.value })} style={{ display: 'block', width: '100%' }}><option>Normal</option><option>Discharged</option><option>Transfer</option><option>Death</option></select></label>
              <label>ICD Code<input value={dischargeForm.icd_code} onChange={(event) => setDischargeForm({ ...dischargeForm, icd_code: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
              <label style={{ gridColumn: '1 / -1' }}>Final Diagnosis<input required value={dischargeForm.final_diagnosis} onChange={(event) => setDischargeForm({ ...dischargeForm, final_diagnosis: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
              <label style={{ gridColumn: '1 / -1' }}>Remarks<textarea value={dischargeForm.remark} onChange={(event) => setDischargeForm({ ...dischargeForm, remark: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
              <div style={{ gridColumn: '1 / -1', color: '#92400e' }}>Final discharge requires an issued doctor advice and a reviewed or issued discharge summary.</div>
              <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}><button type="submit" disabled={busy} style={{ padding: '7px 16px', background: '#b91c1c', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}>{busy ? 'Saving...' : 'Complete Discharge'}</button></div>
            </form>}
          </WindowFrame>
        )}
      </div>

      <div className="hims-statusbar">
        <span>IPD Module — React</span>
        <span>MGU Hospital HIMS</span>
      </div>
    </div>
  );
}
