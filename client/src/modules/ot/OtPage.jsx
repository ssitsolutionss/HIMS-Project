import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

export default function OtPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [registrations, setRegistrations] = useState([]);
  const [searchQ, setSearchQ] = useState('');
  const [view, setView] = useState('registration');
  const [patientSearch, setPatientSearch] = useState('');
  const [patient, setPatient] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ diagnosis: '', procedure: '', op_date: new Date().toISOString().slice(0, 10), start_time: '', duration: '', op_dept: '', op_unit: '', surgeon: '', asst_surgeon: '', anaesthetist: '', asst_anaesthetist: '', anaesthesia_type: '', surgery_type: 'Major', ot_source: 'Planned', remarks: '' });

  const loadOt = async () => {
    try {
      const params = new URLSearchParams({ query: searchQ.trim() });
      const res = await apiFetch(`/api/ot/search_registrations?${params.toString()}`);
      if (res.success) setRegistrations(res.results || res.data || []);
      else showToast(res.message || 'Could not load OT records.', 'error');
    } catch {
      showToast('Could not connect to OT services.', 'error');
    }
  };

  useEffect(() => {
    loadOt();
  }, []);

  const findPatient = async () => {
    if (!patientSearch.trim()) return;
    const res = await apiFetch(`/api/patient/search_reg_for_ot?regNo=${encodeURIComponent(patientSearch.trim())}`);
    if (!res.success || !res.patient) {
      setPatient(null);
      showToast(res.message || 'Patient registration not found.', 'warning');
      return;
    }
    setPatient(res.patient);
    setEditingId(null);
    setForm((current) => ({ ...current, op_dept: res.patient.department || '', op_unit: res.patient.unit || '' }));
  };

  const selectForEdit = (record) => {
    setEditingId(record.id || record.ot_no || record.ot_reg_id);
    setPatient({
      uhid: record.uhid,
      reg_no: record.reg_no || record.ipd_number || record.opd_number,
      patient_name: record.patient_name,
      patient_type: record.patient_type || (record.ipd_number ? 'IPD' : 'OPD'),
      department: record.op_dept || record.department_name,
      unit: record.op_unit || record.unit
    });
    setPatientSearch(record.reg_no || record.ipd_number || record.opd_number || record.uhid || '');
    setForm({
      diagnosis: record.diagnosis || '', procedure: record.procedure || '',
      op_date: String(record.op_date || record.ot_date || '').slice(0, 10),
      start_time: record.start_time || '', duration: record.duration || '',
      op_dept: record.op_dept || record.department_name || '', op_unit: record.op_unit || record.unit || '',
      surgeon: record.surgeon || '', asst_surgeon: record.asst_surgeon || '',
      anaesthetist: record.anaesthetist || '', asst_anaesthetist: record.asst_anaesthetist || '',
      anaesthesia_type: record.anaesthesia_type || '', surgery_type: record.surgery_type || 'Major',
      ot_source: record.ot_source || record.planned_emergency || 'Planned', remarks: record.remarks || ''
    });
    setView('registration');
  };

  const saveRegistration = async (event) => {
    event.preventDefault();
    if (!patient) {
      showToast('Find an OPD/IPD patient before saving an OT registration.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        ...form,
        uhid: patient.uhid,
        reg_no: patient.reg_no,
        patient_name: patient.patient_name,
        patient_type: patient.patient_type,
        department_id: patient.department_id || null,
        ot_id: editingId
      };
      const res = await apiFetch(editingId ? '/api/ot/update_registration' : '/api/ot/save_registration', {
        method: editingId ? 'PUT' : 'POST',
        body: payload
      });
      if (!res.success) {
        showToast(res.message || 'Could not save OT registration.', 'error');
        return;
      }
      showToast(editingId ? 'OT registration updated.' : 'OT registration saved.', 'success');
      setPatient(null);
      setPatientSearch('');
      setEditingId(null);
      setForm({ diagnosis: '', procedure: '', op_date: new Date().toISOString().slice(0, 10), start_time: '', duration: '', op_dept: '', op_unit: '', surgeon: '', asst_surgeon: '', anaesthetist: '', asst_anaesthetist: '', anaesthesia_type: '', surgery_type: 'Major', ot_source: 'Planned', remarks: '' });
      await loadOt();
      setView('search');
    } catch {
      showToast('Could not connect to OT services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}><strong><i className="fa-solid fa-scissors" /> OT Module</strong><button type="button" onClick={() => { setEditingId(null); setPatient(null); setView('registration'); }}>New Registration</button><button type="button" onClick={() => { setView('search'); loadOt(); }}>Search / Edit</button></div>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>
      <div className="hims-workspace">
        {view === 'search' ? <WindowFrame title="Operation Theatre (OT) Registrations" iconClass="fa-solid fa-scissors">
          <form onSubmit={(event) => { event.preventDefault(); loadOt(); }} style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
            <input value={searchQ} onChange={(e) => setSearchQ(e.target.value)} placeholder="Search OT Reg No / UHID / Patient..." style={{ flex: 1, padding: '5px 8px' }} />
            <button type="submit" style={{ padding: '5px 14px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>Search</button>
          </form>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <thead>
              <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>OT Reg ID</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Patient Name</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Procedure</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Op Date</th>
              </tr>
            </thead>
            <tbody>
              {registrations.length === 0 ? (
                <tr><td colSpan={4} style={{ textAlign: 'center', padding: '16px', color: '#64748b' }}>No OT registrations found.</td></tr>
              ) : (
                registrations.map((r, i) => (
                  <tr key={r.id || i}>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1', fontWeight: 700 }}>{r.ot_reg_id || r.ot_no || r.reg_no || r.id}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.patient_name || '-'}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.procedure || '-'}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.op_date || '-'}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}><button type="button" onClick={() => selectForEdit(r)}>Edit</button></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </WindowFrame> : <WindowFrame title={editingId ? 'Edit OT Registration' : 'New OT Registration'} iconClass="fa-solid fa-scissors" maxWidth="980px">
          <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}><input value={patientSearch} onChange={(event) => setPatientSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); findPatient(); } }} placeholder="OPD No. / IPD No. / UHID" style={{ flex: 1, padding: '6px 8px' }} /><button type="button" onClick={findPatient}>Find Patient</button></div>
          {patient && <form onSubmit={saveRegistration} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '9px', fontSize: '12px' }}>
            <div style={{ gridColumn: '1 / -1', padding: '8px', background: '#eff6ff', border: '1px solid #bfdbfe' }}><strong>{patient.patient_name}</strong> · {patient.uhid} · {patient.reg_no} · {patient.patient_type}</div>
            <label>Diagnosis<input value={form.diagnosis} onChange={(event) => setForm({ ...form, diagnosis: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
            <label>Procedure<input required value={form.procedure} onChange={(event) => setForm({ ...form, procedure: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
            <label>Operation Date<input required type="date" value={form.op_date} onChange={(event) => setForm({ ...form, op_date: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
            <label>Start Time<input type="time" value={form.start_time} onChange={(event) => setForm({ ...form, start_time: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
            <label>Duration<input value={form.duration} onChange={(event) => setForm({ ...form, duration: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
            <label>Department<input value={form.op_dept} onChange={(event) => setForm({ ...form, op_dept: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
            <label>Unit<input value={form.op_unit} onChange={(event) => setForm({ ...form, op_unit: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
            <label>Surgeon<input required value={form.surgeon} onChange={(event) => setForm({ ...form, surgeon: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
            <label>Assistant Surgeon<input value={form.asst_surgeon} onChange={(event) => setForm({ ...form, asst_surgeon: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
            <label>Anaesthetist<input required value={form.anaesthetist} onChange={(event) => setForm({ ...form, anaesthetist: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
            <label>Assistant Anaesthetist<input value={form.asst_anaesthetist} onChange={(event) => setForm({ ...form, asst_anaesthetist: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
            <label>Anaesthesia Type<input value={form.anaesthesia_type} onChange={(event) => setForm({ ...form, anaesthesia_type: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
            <label>Surgery Type<select value={form.surgery_type} onChange={(event) => setForm({ ...form, surgery_type: event.target.value })} style={{ display: 'block', width: '100%' }}><option>Major</option><option>Minor</option></select></label>
            <label>Source<select value={form.ot_source} onChange={(event) => setForm({ ...form, ot_source: event.target.value })} style={{ display: 'block', width: '100%' }}><option>Planned</option><option>Emergency</option></select></label>
            <label style={{ gridColumn: '1 / -1' }}>Remarks<textarea value={form.remarks} onChange={(event) => setForm({ ...form, remarks: event.target.value })} style={{ display: 'block', width: '100%' }} /></label>
            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}><button type="submit" disabled={busy} style={{ padding: '7px 16px', background: '#15803d', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}>{busy ? 'Saving...' : editingId ? 'Update OT Registration' : 'Save OT Registration'}</button></div>
          </form>}
        </WindowFrame>}
      </div>
      <div className="hims-statusbar"><span>OT Module — React</span><span>MGU Hospital HIMS</span></div>
    </div>
  );
}
