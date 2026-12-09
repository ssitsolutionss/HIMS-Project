import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';
import NursingWorkflowPanel from './NursingWorkflowPanel';

export default function NursingPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState('vitals');
  const [patients, setPatients] = useState([]);
  const [selected, setSelected] = useState(null);
  const [vitals, setVitals] = useState({ temp: '98.6', systolic: '120', diastolic: '80', pulse: '76', resp: '16', spo2: '98', notes: '' });

  useEffect(() => {
    apiFetch('/api/nursing/patients').then((res) => {
      if (res.success) setPatients(res.patients || res.data || []);
      else showToast(res.message || 'Could not load admitted patients.', 'error');
    });
  }, []);

  const saveVitals = async (e) => {
    e.preventDefault();
    if (!selected) {
      showToast('Select an admitted patient first.', 'warning');
      return;
    }
    const res = await apiFetch('/api/nursing/vitals', {
      method: 'POST',
      body: {
        ipd_number: selected.ipd_number,
        uhid: selected.uhid,
        temperature: vitals.temp,
        blood_pressure_systolic: vitals.systolic,
        blood_pressure_diastolic: vitals.diastolic,
        pulse_rate: vitals.pulse,
        respiratory_rate: vitals.resp,
        spo2: vitals.spo2,
        clinical_notes: vitals.notes
      }
    });
    if (!res.success) {
      showToast(res.message || 'Failed to record vitals.', 'error');
      return;
    }
    showToast('Vitals recorded.', 'success');
    setVitals({ temp: '98.6', systolic: '120', diastolic: '80', pulse: '76', resp: '16', spo2: '98', notes: '' });
  };

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
          <strong><i className="fa-solid fa-user-nurse" /> Nursing Desk</strong>
          {[
            ['vitals', 'Vitals'], ['assessment', 'Assessment'], ['care-plans', 'Care Plans'],
            ['tasks', 'Tasks'], ['medicine-requests', 'Medicine Requests'], ['handovers', 'Handovers']
          ].map(([key, label]) => <button key={key} type="button" aria-pressed={activeTab === key} onClick={() => setActiveTab(key)}>{label}</button>)}
        </div>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>
      <div className="hims-workspace">
        {activeTab === 'vitals' ? <WindowFrame title="Nursing Ward & Vitals" iconClass="fa-solid fa-user-nurse">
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
            <form onSubmit={saveVitals} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ background: '#f8fafc', padding: '8px', border: '1px solid #cbd5e1', fontWeight: 700 }}>
                {selected ? `${selected.patient_name} (${selected.ipd_number})` : 'Select a patient to record vitals'}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <label>Temp (°F): <input value={vitals.temp} onChange={(e) => setVitals({ ...vitals, temp: e.target.value })} style={{ width: '100%', padding: '5px' }} /></label>
                <label>Systolic BP: <input value={vitals.systolic} onChange={(e) => setVitals({ ...vitals, systolic: e.target.value })} style={{ width: '100%', padding: '5px' }} /></label>
                <label>Diastolic BP: <input value={vitals.diastolic} onChange={(e) => setVitals({ ...vitals, diastolic: e.target.value })} style={{ width: '100%', padding: '5px' }} /></label>
                <label>Pulse (bpm): <input value={vitals.pulse} onChange={(e) => setVitals({ ...vitals, pulse: e.target.value })} style={{ width: '100%', padding: '5px' }} /></label>
                <label>Respiratory rate: <input value={vitals.resp} onChange={(e) => setVitals({ ...vitals, resp: e.target.value })} style={{ width: '100%', padding: '5px' }} /></label>
                <label>SpO2 (%): <input value={vitals.spo2} onChange={(e) => setVitals({ ...vitals, spo2: e.target.value })} style={{ width: '100%', padding: '5px' }} /></label>
              </div>
              <textarea rows={3} placeholder="Nursing notes..." value={vitals.notes} onChange={(e) => setVitals({ ...vitals, notes: e.target.value })} style={{ padding: '6px' }} />
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" style={{ padding: '7px 18px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>
                  Save Vitals
                </button>
              </div>
            </form>
          </div>
        </WindowFrame> : <NursingWorkflowPanel mode={activeTab} patients={patients} selected={selected} onSelect={setSelected} onRefresh={() => apiFetch('/api/nursing/patients').then((res) => { if (res.success) setPatients(res.patients || res.data || []); })} />}
      </div>
      <div className="hims-statusbar">
        <span>Nursing Module — React</span>
        <span>MGU Hospital HIMS</span>
      </div>
    </div>
  );
}
