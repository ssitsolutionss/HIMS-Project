import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

export default function NursingPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [tab, setTab] = useState('vitals');
  const [patients, setPatients] = useState([]);
  const [selected, setSelected] = useState(null);
  const [vitals, setVitals] = useState({ temp: '98.6', bp: '120/80', pulse: '76', spo2: '98', notes: '' });
  const [carePlan, setCarePlan] = useState({ nursing_diagnosis: '', intervention: '', goal: '' });
  const [medRequest, setMedRequest] = useState({ medicine_name: '', quantity: '1', priority: 'Routine', notes: '' });
  const [handover, setHandover] = useState({ shift: 'Morning', summary: '', pending_tasks: '' });

  useEffect(() => {
    apiFetch('/api/nursing/patients').then((res) => {
      if (res.success) setPatients(res.patients || res.data || []);
    });
  }, []);

  const requirePatient = () => {
    if (!selected) {
      showToast('Select an admitted patient first.', 'warning');
      return false;
    }
    return true;
  };

  const saveVitals = async (e) => {
    e.preventDefault();
    if (!requirePatient()) return;
    const res = await apiFetch('/api/nursing/vitals', {
      method: 'POST',
      body: {
        ipd_number: selected.ipd_number,
        uhid: selected.uhid,
        temperature: vitals.temp,
        blood_pressure: vitals.bp,
        pulse: vitals.pulse,
        spo2: vitals.spo2,
        notes: vitals.notes
      }
    });
    if (!res.success) return showToast(res.message || 'Failed to record vitals.', 'error');
    showToast('Vitals recorded.', 'success');
    setVitals({ temp: '98.6', bp: '120/80', pulse: '76', spo2: '98', notes: '' });
  };

  const saveCarePlan = async (e) => {
    e.preventDefault();
    if (!requirePatient()) return;
    const res = await apiFetch('/api/nursing/care-plans', {
      method: 'POST',
      body: { ipd_number: selected.ipd_number, uhid: selected.uhid, ...carePlan }
    });
    if (!res.success) return showToast(res.message || 'Failed to save care plan.', 'error');
    showToast('Care plan saved.', 'success');
    setCarePlan({ nursing_diagnosis: '', intervention: '', goal: '' });
  };

  const saveMedRequest = async (e) => {
    e.preventDefault();
    if (!requirePatient()) return;
    const res = await apiFetch('/api/nursing/medicine-requests', {
      method: 'POST',
      body: { ipd_number: selected.ipd_number, uhid: selected.uhid, ...medRequest }
    });
    if (!res.success) return showToast(res.message || 'Failed to submit medicine request.', 'error');
    showToast('Medicine request submitted.', 'success');
    setMedRequest({ medicine_name: '', quantity: '1', priority: 'Routine', notes: '' });
  };

  const saveHandover = async (e) => {
    e.preventDefault();
    if (!requirePatient()) return;
    const res = await apiFetch('/api/nursing/shift-handover', {
      method: 'POST',
      body: { ipd_number: selected.ipd_number, uhid: selected.uhid, ...handover }
    });
    if (!res.success) return showToast(res.message || 'Failed to save shift handover.', 'error');
    showToast('Shift handover saved.', 'success');
    setHandover({ shift: 'Morning', summary: '', pending_tasks: '' });
  };

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <strong><i className="fa-solid fa-user-nurse" /> Nursing Desk</strong>
          {[['vitals', 'Vitals'], ['care', 'Care Plans'], ['meds', 'Medicine Requests'], ['handover', 'Shift Handover']].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              style={{
                padding: '4px 10px',
                background: tab === k ? '#1565c0' : '#e2e8f0',
                color: tab === k ? '#fff' : '#0f172a',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer',
                fontWeight: 700
              }}
            >
              {lbl}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>
      <div className="hims-workspace">
        <WindowFrame title="Nursing Ward, Vitals, Care Plans & Handover" iconClass="fa-solid fa-user-nurse">
          <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '12px', fontSize: '12px' }}>
            <div style={{ border: '1px solid #cbd5e1', maxHeight: '460px', overflowY: 'auto' }}>
              <div style={{ background: '#e2e8f0', padding: '6px 10px', fontWeight: 700 }}>Admitted Patients ({patients.length})</div>
              {patients.map((p) => (
                <div
                  key={p.ipd_number}
                  onClick={() => setSelected(p)}
                  style={{ padding: '8px 10px', borderBottom: '1px solid #e2e8f0', cursor: 'pointer', background: selected?.ipd_number === p.ipd_number ? '#eff6ff' : '#fff' }}
                >
                  <div style={{ fontWeight: 700 }}>{p.patient_name}</div>
                  <div style={{ fontSize: '11px', color: '#475569' }}>{p.ipd_number} | {p.ward} / {p.bed_number}</div>
                </div>
              ))}
            </div>
            <div>
              <div style={{ background: '#f8fafc', padding: '8px', border: '1px solid #cbd5e1', fontWeight: 700, marginBottom: '10px' }}>
                {selected ? `${selected.patient_name} (${selected.ipd_number})` : 'Select a patient on the left'}
              </div>

              {tab === 'vitals' && (
                <form onSubmit={saveVitals} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <label>Temp (°F): <input value={vitals.temp} onChange={(e) => setVitals({ ...vitals, temp: e.target.value })} style={{ width: '100%', padding: '5px' }} /></label>
                    <label>BP (mmHg): <input value={vitals.bp} onChange={(e) => setVitals({ ...vitals, bp: e.target.value })} style={{ width: '100%', padding: '5px' }} /></label>
                    <label>Pulse (bpm): <input value={vitals.pulse} onChange={(e) => setVitals({ ...vitals, pulse: e.target.value })} style={{ width: '100%', padding: '5px' }} /></label>
                    <label>SpO2 (%): <input value={vitals.spo2} onChange={(e) => setVitals({ ...vitals, spo2: e.target.value })} style={{ width: '100%', padding: '5px' }} /></label>
                  </div>
                  <textarea rows={3} placeholder="Nursing notes..." value={vitals.notes} onChange={(e) => setVitals({ ...vitals, notes: e.target.value })} style={{ padding: '6px' }} />
                  <button type="submit" style={{ alignSelf: 'flex-end', padding: '7px 18px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>Save Vitals</button>
                </form>
              )}

              {tab === 'care' && (
                <form onSubmit={saveCarePlan} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <input placeholder="Nursing Diagnosis *" value={carePlan.nursing_diagnosis} onChange={(e) => setCarePlan({ ...carePlan, nursing_diagnosis: e.target.value })} style={{ padding: '6px' }} />
                  <textarea rows={2} placeholder="Planned Intervention *" value={carePlan.intervention} onChange={(e) => setCarePlan({ ...carePlan, intervention: e.target.value })} style={{ padding: '6px' }} />
                  <input placeholder="Expected Goal" value={carePlan.goal} onChange={(e) => setCarePlan({ ...carePlan, goal: e.target.value })} style={{ padding: '6px' }} />
                  <button type="submit" style={{ alignSelf: 'flex-end', padding: '7px 18px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>Save Care Plan</button>
                </form>
              )}

              {tab === 'meds' && (
                <form onSubmit={saveMedRequest} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <input placeholder="Medicine Name *" value={medRequest.medicine_name} onChange={(e) => setMedRequest({ ...medRequest, medicine_name: e.target.value })} style={{ padding: '6px' }} />
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <input type="number" min="1" placeholder="Qty" value={medRequest.quantity} onChange={(e) => setMedRequest({ ...medRequest, quantity: e.target.value })} style={{ width: '90px', padding: '6px' }} />
                    <select value={medRequest.priority} onChange={(e) => setMedRequest({ ...medRequest, priority: e.target.value })} style={{ flex: 1, padding: '6px' }}>
                      <option>Routine</option><option>Urgent</option><option>STAT</option>
                    </select>
                  </div>
                  <textarea rows={2} placeholder="Notes..." value={medRequest.notes} onChange={(e) => setMedRequest({ ...medRequest, notes: e.target.value })} style={{ padding: '6px' }} />
                  <button type="submit" style={{ alignSelf: 'flex-end', padding: '7px 18px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>Submit Request</button>
                </form>
              )}

              {tab === 'handover' && (
                <form onSubmit={saveHandover} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <select value={handover.shift} onChange={(e) => setHandover({ ...handover, shift: e.target.value })} style={{ padding: '6px' }}>
                    <option>Morning</option><option>Evening</option><option>Night</option>
                  </select>
                  <textarea rows={3} placeholder="Shift Summary *" value={handover.summary} onChange={(e) => setHandover({ ...handover, summary: e.target.value })} style={{ padding: '6px' }} />
                  <textarea rows={2} placeholder="Pending Tasks" value={handover.pending_tasks} onChange={(e) => setHandover({ ...handover, pending_tasks: e.target.value })} style={{ padding: '6px' }} />
                  <button type="submit" style={{ alignSelf: 'flex-end', padding: '7px 18px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>Save Handover</button>
                </form>
              )}
            </div>
          </div>
        </WindowFrame>
      </div>
      <div className="hims-statusbar">
        <span>Nursing Module — React</span>
        <span>MGU Hospital HIMS</span>
      </div>
    </div>
  );
}
