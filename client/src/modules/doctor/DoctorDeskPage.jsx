import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

export default function DoctorDeskPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [queueType, setQueueType] = useState('opd');
  const [patients, setPatients] = useState([]);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [complaints, setComplaints] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [advice, setAdvice] = useState('');
  const [history, setHistory] = useState('');
  const [allergies, setAllergies] = useState('');
  const [examination, setExamination] = useState('');
  const [vitalsReview, setVitalsReview] = useState('');
  const [treatmentPlan, setTreatmentPlan] = useState('');
  const [investigationAdvice, setInvestigationAdvice] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [medicines, setMedicines] = useState([]);
  const [medRow, setMedRow] = useState({ medicine_name: '', dosage: '1 Tablet', route: 'Oral', frequency: 'TDS', duration: '5 Days', quantity: '15', instructions: 'After Food' });
  const [saving, setSaving] = useState(false);

  const loadQueue = async (type) => {
    const url = type === 'opd' ? '/api/doctor/patients/opd' : '/api/doctor/patients/ipd';
    const res = await apiFetch(url);
    if (res.success) {
      setPatients(res.patients || res.data || []);
    } else {
      setPatients([]);
    }
  };

  useEffect(() => {
    loadQueue(queueType);
  }, [queueType]);

  const addMedicine = () => {
    if (!medRow.medicine_name.trim()) return;
    setMedicines((prev) => [...prev, { ...medRow }]);
    setMedRow({ medicine_name: '', dosage: '1 Tablet', route: 'Oral', frequency: 'TDS', duration: '5 Days', quantity: '15', instructions: 'After Food' });
  };

  const saveConsultation = async () => {
    if (!selectedPatient) {
      showToast('Select a patient from the queue first.', 'warning');
      return;
    }
    if (!complaints.trim() || !diagnosis.trim()) {
      showToast('Chief complaint and diagnosis are required.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch('/api/doctor/consultations', {
        method: 'POST',
        body: {
          patient_type: queueType.toUpperCase(),
          encounter_type: queueType.toUpperCase(),
        uhid: selectedPatient.uhid,
        opd_number: selectedPatient.opd_number || null,
        ipd_number: selectedPatient.ipd_number || null,
        patient_name: selectedPatient.patient_name,
          doctor_id: selectedPatient.doctor_id || null,
          doctor_name: selectedPatient.doctor_name || '',
          department_id: selectedPatient.department_id || null,
          department_name: selectedPatient.department_name || '',
          chief_complaint: complaints.trim(),
          history_present_illness: history,
          past_medical_history: history,
          allergies,
          clinical_examination: examination,
          vitals_review: vitalsReview,
          diagnosis_description: diagnosis.trim(),
          treatment_plan: treatmentPlan,
          investigation_advice: investigationAdvice,
          doctor_advice: advice,
          follow_up_date: followUpDate || null,
          status: 'Submitted'
        }
      });
      if (!res.success) {
        showToast(res.message || 'Failed to save consultation.', 'error');
        return;
      }
      showToast(`Consultation ${res.consultation_no || ''} saved.`, 'success');
    } catch {
      showToast('Could not connect to doctor services.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const savePrescription = async () => {
    if (!selectedPatient) {
      showToast('Select a patient from the queue first.', 'warning');
      return;
    }
    if (medicines.length === 0) {
      showToast('Add at least one medicine.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch('/api/doctor/prescriptions', {
        method: 'POST',
        body: {
          uhid: selectedPatient.uhid,
          opd_number: selectedPatient.opd_number || null,
          ipd_number: selectedPatient.ipd_number || null,
          encounter_type: queueType.toUpperCase(),
          patient_name: selectedPatient.patient_name,
          doctor_id: selectedPatient.doctor_id || null,
          doctor_name: selectedPatient.doctor_name || '',
          department_id: selectedPatient.department_id || null,
          department_name: selectedPatient.department_name || '',
          diagnosis,
          advice_instructions: advice,
          status: 'Submitted',
          items: medicines.map((medicine) => ({
            medicine_name: medicine.medicine_name,
            dose: medicine.dosage,
            route: medicine.route,
            frequency: medicine.frequency,
            duration: medicine.duration,
            quantity: medicine.quantity,
            special_instructions: medicine.instructions
          }))
        }
      });
      if (!res.success) {
        showToast(res.message || 'Failed to save prescription.', 'error');
        return;
      }
      showToast(`Prescription ${res.prescription_number || ''} saved.`, 'success');
      setMedicines([]);
    } catch {
      showToast('Could not connect to doctor services.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setQueueType('opd')}
            style={{
              padding: '4px 12px',
              background: queueType === 'opd' ? '#1565c0' : '#e2e8f0',
              color: queueType === 'opd' ? '#fff' : '#0f172a',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              fontWeight: 700
            }}
          >
            OPD Queue
          </button>
          <button
            type="button"
            onClick={() => setQueueType('ipd')}
            style={{
              padding: '4px 12px',
              background: queueType === 'ipd' ? '#1565c0' : '#e2e8f0',
              color: queueType === 'ipd' ? '#fff' : '#0f172a',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              fontWeight: 700
            }}
          >
            IPD Rounds
          </button>
        </div>

        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}
        >
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>

      <div className="hims-workspace">
        <WindowFrame title="Doctor Desk — Consultation & Prescription" iconClass="fa-solid fa-user-doctor">
          <div style={{ display: 'grid', gridTemplateColumns: '320px 1fr', gap: '12px', fontSize: '12px' }}>
            <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', maxHeight: '520px', overflowY: 'auto' }}>
              <div style={{ background: '#e2e8f0', padding: '6px 10px', fontWeight: 700 }}>
                {queueType.toUpperCase()} Patients ({patients.length})
              </div>
              {patients.length === 0 ? (
                <div style={{ padding: '16px', color: '#64748b', textAlign: 'center' }}>No patients in queue.</div>
              ) : (
                patients.map((p, i) => (
                  <div
                    key={`${p.uhid}-${p.opd_number || p.ipd_number || i}`}
                    onClick={() => setSelectedPatient(p)}
                    style={{
                      padding: '8px 10px',
                      borderBottom: '1px solid #e2e8f0',
                      cursor: 'pointer',
                      background: selectedPatient?.uhid === p.uhid ? '#eff6ff' : '#fff'
                    }}
                  >
                    <div style={{ fontWeight: 700 }}>{p.patient_name}</div>
                    <div style={{ fontSize: '11px', color: '#475569' }}>
                      UHID: {p.uhid} | {p.opd_number || p.ipd_number || ''}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {selectedPatient ? (
                <div style={{ background: '#eff6ff', padding: '8px 10px', border: '1px solid #bfdbfe', borderRadius: '4px' }}>
                  <strong>{selectedPatient.patient_name}</strong> ({selectedPatient.uhid}) — {selectedPatient.age} / {selectedPatient.gender}
                </div>
              ) : (
                <div style={{ background: '#f8fafc', padding: '8px 10px', border: '1px solid #cbd5e1', color: '#64748b' }}>
                  Select a patient on the left to write consultation notes and prescription.
                </div>
              )}

              <textarea rows={2} placeholder="Chief Complaints..." value={complaints} onChange={(e) => setComplaints(e.target.value)} style={{ padding: '6px 8px', border: '1px solid #cbd5e1' }} />
              <textarea rows={2} placeholder="History of present illness / past history..." value={history} onChange={(e) => setHistory(e.target.value)} style={{ padding: '6px 8px', border: '1px solid #cbd5e1' }} />
              <input placeholder="Allergies" value={allergies} onChange={(e) => setAllergies(e.target.value)} style={{ padding: '6px 8px', border: '1px solid #cbd5e1' }} />
              <textarea rows={2} placeholder="Clinical examination..." value={examination} onChange={(e) => setExamination(e.target.value)} style={{ padding: '6px 8px', border: '1px solid #cbd5e1' }} />
              <input placeholder="Vitals review" value={vitalsReview} onChange={(e) => setVitalsReview(e.target.value)} style={{ padding: '6px 8px', border: '1px solid #cbd5e1' }} />
              <input placeholder="Diagnosis *" value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} style={{ padding: '6px 8px', border: '1px solid #cbd5e1' }} />
              <textarea rows={2} placeholder="Treatment plan..." value={treatmentPlan} onChange={(e) => setTreatmentPlan(e.target.value)} style={{ padding: '6px 8px', border: '1px solid #cbd5e1' }} />
              <textarea rows={2} placeholder="Investigation advice..." value={investigationAdvice} onChange={(e) => setInvestigationAdvice(e.target.value)} style={{ padding: '6px 8px', border: '1px solid #cbd5e1' }} />

              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', background: '#f8fafc', padding: '8px', border: '1px solid #cbd5e1' }}>
                <input placeholder="Medicine Name" value={medRow.medicine_name} onChange={(e) => setMedRow({ ...medRow, medicine_name: e.target.value })} style={{ flex: 1, minWidth: '160px', padding: '4px 6px' }} />
                <input placeholder="Dose" value={medRow.dosage} onChange={(e) => setMedRow({ ...medRow, dosage: e.target.value })} style={{ width: '100px', padding: '4px 6px' }} />
                <select value={medRow.route} onChange={(e) => setMedRow({ ...medRow, route: e.target.value })} style={{ padding: '4px' }}><option>Oral</option><option>Topical</option><option>Injection</option><option>Inhalation</option></select>
                <input placeholder="Frequency" value={medRow.frequency} onChange={(e) => setMedRow({ ...medRow, frequency: e.target.value })} style={{ width: '85px', padding: '4px 6px' }} />
                <input placeholder="Duration" value={medRow.duration} onChange={(e) => setMedRow({ ...medRow, duration: e.target.value })} style={{ width: '90px', padding: '4px 6px' }} />
                <input type="number" min="1" placeholder="Qty" value={medRow.quantity} onChange={(e) => setMedRow({ ...medRow, quantity: e.target.value })} style={{ width: '60px', padding: '4px 6px' }} />
                <input placeholder="Instructions" value={medRow.instructions} onChange={(e) => setMedRow({ ...medRow, instructions: e.target.value })} style={{ width: '110px', padding: '4px 6px' }} />
                <button type="button" onClick={addMedicine} style={{ padding: '4px 12px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
                  + Add Rx
                </button>
              </div>

              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Medicine</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Dose / Route</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Frequency</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Duration</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Qty</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Instructions</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {medicines.map((m, idx) => (
                    <tr key={idx}>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{m.medicine_name}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{m.dosage} · {m.route}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{m.frequency}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{m.duration}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{m.quantity}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{m.instructions}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>
                        <button type="button" onClick={() => setMedicines(medicines.filter((_, i) => i !== idx))} style={{ color: '#b91c1c', background: 'none', border: 'none', cursor: 'pointer' }}>
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <textarea rows={2} placeholder="Clinical Advice..." value={advice} onChange={(e) => setAdvice(e.target.value)} style={{ padding: '6px 8px', border: '1px solid #cbd5e1' }} />
              <label>Follow-up date <input type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} style={{ padding: '5px' }} /></label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" disabled={saving} onClick={saveConsultation} style={{ padding: '7px 18px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>
                  Save Consultation
                </button>
                <button type="button" disabled={saving} onClick={savePrescription} style={{ padding: '7px 18px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>
                  Save Prescription
                </button>
              </div>
            </div>
          </div>
        </WindowFrame>
      </div>

      <div className="hims-statusbar">
        <span>Doctor Desk — React Module</span>
        <span>MGU Hospital HIMS</span>
      </div>
    </div>
  );
}
