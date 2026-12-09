import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

const control = { padding: '6px 8px', minWidth: 0 };
const layout = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '8px', fontSize: '12px' };

export default function NursingWorkflowPanel({ mode, patients, selected, onSelect, onRefresh }) {
  const { showToast } = useToast();
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [assessment, setAssessment] = useState({ assessment_type: 'Initial', chief_complaint: '', nursing_history: '', pain_score: 0, pain_location: '', mobility_status: 'Independent', fall_risk_level: 'Low', allergies: '', nutrition_hydration_notes: '', skin_wound_notes: '', nursing_care_notes: '' });
  const [carePlan, setCarePlan] = useState({ identified_need: '', goal: '', planned_intervention: '', frequency: 'Every 4 Hours', responsible_staff: '', review_date: '' });
  const [task, setTask] = useState({ task_type: 'Vitals Monitoring', task_description: '', assigned_nurse: '', due_date: new Date().toISOString().slice(0, 10), due_time: '12:00', priority: 'Normal' });
  const [taskTypes, setTaskTypes] = useState([]);
  const [medicineQuery, setMedicineQuery] = useState('');
  const [medicineMatches, setMedicineMatches] = useState([]);
  const [medicineItems, setMedicineItems] = useState([]);
  const [requestReason, setRequestReason] = useState('');
  const [requestPriority, setRequestPriority] = useState('Routine');
  const [handover, setHandover] = useState({ ward: '', outgoing_shift: 'Morning', incoming_shift: 'Evening', patient_count: 0, critical_patients_count: 0, general_observations: '', pending_tasks_summary: '', pending_reviews_summary: '' });

  const resource = mode === 'assessment' ? 'assessments' : mode === 'care-plans' ? 'care-plans' : mode === 'tasks' ? 'tasks' : mode === 'medicine-requests' ? 'medicine-requests' : 'handovers';
  const title = { assessment: 'Nursing Assessments', 'care-plans': 'Nursing Care Plans', tasks: 'Nursing Tasks', 'medicine-requests': 'Medicine Requests', handovers: 'Shift Handover' }[mode];

  const loadRows = async () => {
    const params = new URLSearchParams({ search: search.trim(), limit: '100' });
    const res = await apiFetch(`/api/nursing/${resource}?${params.toString()}`);
    if (!res.success) {
      showToast(res.message || `Could not load ${title.toLowerCase()}.`, 'error');
      return;
    }
    const list = res[mode === 'assessment' ? 'assessments' : mode === 'care-plans' ? 'care_plans' : mode === 'tasks' ? 'tasks' : mode === 'medicine-requests' ? 'requests' : 'handovers'] || [];
    setRows(list);
  };

  useEffect(() => {
    loadRows();
    if (mode === 'tasks') apiFetch('/api/nursing/task-types').then((res) => { if (res.success) setTaskTypes(res.task_types || []); });
  }, [mode]);

  const createRecord = async (endpoint, body, successMessage) => {
    setBusy(true);
    try {
      const res = await apiFetch(endpoint, { method: 'POST', body });
      if (!res.success) {
        showToast(res.message || 'Could not save nursing record.', 'error');
        return false;
      }
      showToast(successMessage(res), 'success');
      await loadRows();
      onRefresh?.();
      return true;
    } catch {
      showToast('Could not connect to nursing services.', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveAssessment = (event) => {
    event.preventDefault();
    if (!selected) return showToast('Select an admitted patient first.', 'warning');
    createRecord('/api/nursing/assessments', { ...assessment, ipd_number: selected.ipd_number, uhid: selected.uhid }, (res) => `Assessment ${res.assessment_no || ''} saved.`);
  };

  const saveCarePlan = (event) => {
    event.preventDefault();
    if (!selected) return showToast('Select an admitted patient first.', 'warning');
    createRecord('/api/nursing/care-plans', { ...carePlan, ipd_number: selected.ipd_number, uhid: selected.uhid }, (res) => `Care plan ${res.care_plan_no || ''} saved.`);
  };

  const saveTask = (event) => {
    event.preventDefault();
    if (!selected) return showToast('Select an admitted patient first.', 'warning');
    createRecord('/api/nursing/tasks', { ...task, ipd_number: selected.ipd_number, uhid: selected.uhid }, (res) => `Task ${res.task_no || ''} scheduled.`);
  };

  const findMedicines = async () => {
    if (!medicineQuery.trim()) return;
    const res = await apiFetch(`/api/nursing/medicines/search?q=${encodeURIComponent(medicineQuery.trim())}`);
    if (!res.success) {
      showToast(res.message || 'Medicine search failed.', 'error');
      return;
    }
    setMedicineMatches(res.items || []);
  };

  const addMedicine = (medicine) => {
    if (medicineItems.some((item) => item.medicine_id === medicine.medicine_id)) {
      showToast('That medicine is already in this request.', 'warning');
      return;
    }
    setMedicineItems((items) => [...items, { medicine_id: medicine.medicine_id, medicine_name: medicine.name, strength: medicine.strength, dosage_form: medicine.dosageForm, requested_quantity: 1, unit: medicine.stockUnit, instructions: '', available_stock: medicine.availableStock }]);
    setMedicineMatches([]);
    setMedicineQuery('');
  };

  const saveMedicineRequest = (event) => {
    event.preventDefault();
    if (!selected) return showToast('Select an admitted patient first.', 'warning');
    if (medicineItems.length === 0) return showToast('Add at least one medicine.', 'warning');
    createRecord('/api/nursing/medicine-requests', { ipd_number: selected.ipd_number, uhid: selected.uhid, items: medicineItems, reason_notes: requestReason, priority: requestPriority, status: 'Submitted' }, (res) => `Medicine request ${res.request_number || ''} sent for doctor review.`).then((saved) => { if (saved) setMedicineItems([]); });
  };

  const saveHandover = (event) => {
    event.preventDefault();
    createRecord('/api/nursing/handovers', handover, (res) => `Handover ${res.handover_number || ''} submitted.`);
  };

  const updateTaskStatus = async (taskRow, status) => {
    const res = await apiFetch(`/api/nursing/tasks/${taskRow.id}/status`, { method: 'PUT', body: { status, completion_notes: '', completed_by: 'STAFF NURSE' } });
    if (!res.success) showToast(res.message || 'Could not update task.', 'error');
    else { showToast(res.message || 'Task updated.', 'success'); loadRows(); }
  };

  const updateCarePlanStatus = async (plan, status) => {
    const res = await apiFetch(`/api/nursing/care-plans/${plan.id}/status`, { method: 'PUT', body: { status, evaluation_notes: plan.evaluation_notes || '', username: 'STAFF NURSE' } });
    if (!res.success) showToast(res.message || 'Could not update care plan.', 'error');
    else { showToast(res.message || 'Care plan updated.', 'success'); loadRows(); }
  };

  return (
    <WindowFrame title={title} iconClass="fa-solid fa-user-nurse">
      {mode !== 'handovers' && <div style={{ display: 'flex', gap: '8px', marginBottom: '10px', alignItems: 'center' }}><select value={selected?.ipd_number || ''} onChange={(event) => onSelect?.(patients.find((patient) => patient.ipd_number === event.target.value) || null)} style={{ flex: 1, padding: '6px' }}><option value="">Select admitted patient</option>{patients.map((patient) => <option key={patient.ipd_number} value={patient.ipd_number}>{patient.patient_name} · {patient.ipd_number} · {patient.ward}/{patient.bed_number}</option>)}</select><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Filter records" style={{ padding: '6px' }} /><button type="button" onClick={loadRows}>Refresh</button></div>}

      {mode === 'assessment' && <form onSubmit={saveAssessment} style={layout}><select value={assessment.assessment_type} onChange={(event) => setAssessment({ ...assessment, assessment_type: event.target.value })} style={control}><option>Initial</option><option>Reassessment</option><option>Focused</option></select><input required value={assessment.chief_complaint} onChange={(event) => setAssessment({ ...assessment, chief_complaint: event.target.value })} placeholder="Chief complaint *" style={control} /><textarea value={assessment.nursing_history} onChange={(event) => setAssessment({ ...assessment, nursing_history: event.target.value })} placeholder="Nursing history" style={control} /><input type="number" min="0" max="10" value={assessment.pain_score} onChange={(event) => setAssessment({ ...assessment, pain_score: event.target.value })} placeholder="Pain score 0-10" style={control} /><input value={assessment.pain_location} onChange={(event) => setAssessment({ ...assessment, pain_location: event.target.value })} placeholder="Pain location" style={control} /><select value={assessment.mobility_status} onChange={(event) => setAssessment({ ...assessment, mobility_status: event.target.value })} style={control}><option>Independent</option><option>Assisted</option><option>Bedbound</option></select><select value={assessment.fall_risk_level} onChange={(event) => setAssessment({ ...assessment, fall_risk_level: event.target.value })} style={control}><option>Low</option><option>Moderate</option><option>High</option></select><input value={assessment.allergies} onChange={(event) => setAssessment({ ...assessment, allergies: event.target.value })} placeholder="Allergies" style={control} /><textarea value={assessment.nutrition_hydration_notes} onChange={(event) => setAssessment({ ...assessment, nutrition_hydration_notes: event.target.value })} placeholder="Nutrition / hydration" style={control} /><textarea value={assessment.skin_wound_notes} onChange={(event) => setAssessment({ ...assessment, skin_wound_notes: event.target.value })} placeholder="Skin / wound notes" style={control} /><textarea value={assessment.nursing_care_notes} onChange={(event) => setAssessment({ ...assessment, nursing_care_notes: event.target.value })} placeholder="Care notes" style={control} /><button type="submit" disabled={busy || !selected}>Save Assessment</button></form>}

      {mode === 'care-plans' && <form onSubmit={saveCarePlan} style={layout}><input required value={carePlan.identified_need} onChange={(event) => setCarePlan({ ...carePlan, identified_need: event.target.value })} placeholder="Identified need *" style={control} /><input required value={carePlan.goal} onChange={(event) => setCarePlan({ ...carePlan, goal: event.target.value })} placeholder="Goal *" style={control} /><textarea value={carePlan.planned_intervention} onChange={(event) => setCarePlan({ ...carePlan, planned_intervention: event.target.value })} placeholder="Planned intervention" style={control} /><input value={carePlan.frequency} onChange={(event) => setCarePlan({ ...carePlan, frequency: event.target.value })} placeholder="Frequency" style={control} /><input value={carePlan.responsible_staff} onChange={(event) => setCarePlan({ ...carePlan, responsible_staff: event.target.value })} placeholder="Responsible staff" style={control} /><input type="date" value={carePlan.review_date} onChange={(event) => setCarePlan({ ...carePlan, review_date: event.target.value })} style={control} /><button type="submit" disabled={busy || !selected}>Create Care Plan</button></form>}

      {mode === 'tasks' && <form onSubmit={saveTask} style={layout}><select value={task.task_type} onChange={(event) => setTask({ ...task, task_type: event.target.value })} style={control}>{(taskTypes.length ? taskTypes : ['Vitals Monitoring', 'Medication Administration', 'Wound Dressing']).map((type) => <option key={type}>{type}</option>)}</select><input required value={task.task_description} onChange={(event) => setTask({ ...task, task_description: event.target.value })} placeholder="Task description *" style={control} /><input value={task.assigned_nurse} onChange={(event) => setTask({ ...task, assigned_nurse: event.target.value })} placeholder="Assigned nurse" style={control} /><input type="date" value={task.due_date} onChange={(event) => setTask({ ...task, due_date: event.target.value })} style={control} /><input type="time" value={task.due_time} onChange={(event) => setTask({ ...task, due_time: event.target.value })} style={control} /><select value={task.priority} onChange={(event) => setTask({ ...task, priority: event.target.value })} style={control}><option>Normal</option><option>High</option><option>Urgent</option><option>Low</option></select><button type="submit" disabled={busy || !selected}>Schedule Task</button></form>}

      {mode === 'medicine-requests' && <form onSubmit={saveMedicineRequest} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}><div style={{ display: 'flex', gap: '6px' }}><input value={medicineQuery} onChange={(event) => setMedicineQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); findMedicines(); } }} placeholder="Search Pharmacy medicine master" style={{ flex: 1, padding: '6px 8px' }} /><button type="button" onClick={findMedicines}>Search</button></div>{medicineMatches.length > 0 && <div style={{ border: '1px solid #cbd5e1', maxHeight: '130px', overflowY: 'auto' }}>{medicineMatches.map((medicine) => <button key={medicine.medicine_id} type="button" onClick={() => addMedicine(medicine)} style={{ display: 'flex', justifyContent: 'space-between', width: '100%', padding: '6px', border: 0, borderBottom: '1px solid #e2e8f0', background: '#fff', cursor: 'pointer' }}><span>{medicine.name} {medicine.strength}</span><span>{medicine.available_stock} {medicine.stock_unit}</span></button>)}</div>}<div style={{ overflow: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}><thead><tr style={{ background: '#e2e8f0' }}>{['Medicine', 'Form', 'Qty', 'Instructions', 'Available'].map((head) => <th key={head} style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{head}</th>)}</tr></thead><tbody>{medicineItems.map((item, index) => <tr key={item.medicine_id}><td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{item.medicine_name}</td><td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{item.dosage_form}</td><td style={{ padding: '5px', border: '1px solid #cbd5e1' }}><input type="number" min="1" step={['Tablet', 'Capsule', 'Ampoule', 'Vial', 'Bottle'].includes(item.dosage_form) ? '1' : '0.1'} value={item.requested_quantity} onChange={(event) => setMedicineItems((items) => items.map((row, i) => i === index ? { ...row, requested_quantity: event.target.value } : row))} style={{ width: '65px' }} /></td><td style={{ padding: '5px', border: '1px solid #cbd5e1' }}><input value={item.instructions} onChange={(event) => setMedicineItems((items) => items.map((row, i) => i === index ? { ...row, instructions: event.target.value } : row))} /></td><td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{item.available_stock} {item.unit}</td></tr>)}</tbody></table></div><textarea value={requestReason} onChange={(event) => setRequestReason(event.target.value)} placeholder="Clinical reason" style={control} /><select value={requestPriority} onChange={(event) => setRequestPriority(event.target.value)} style={control}><option>Routine</option><option>Urgent</option></select><button type="submit" disabled={busy || !selected}>Submit for Doctor Review</button></form>}

      {mode === 'handovers' && <form onSubmit={saveHandover} style={layout}><input required value={handover.ward} onChange={(event) => setHandover({ ...handover, ward: event.target.value })} placeholder="Ward *" style={control} /><select value={handover.outgoing_shift} onChange={(event) => setHandover({ ...handover, outgoing_shift: event.target.value })} style={control}><option>Morning</option><option>Evening</option><option>Night</option></select><select value={handover.incoming_shift} onChange={(event) => setHandover({ ...handover, incoming_shift: event.target.value })} style={control}><option>Morning</option><option>Evening</option><option>Night</option></select><input type="number" min="0" value={handover.patient_count} onChange={(event) => setHandover({ ...handover, patient_count: event.target.value })} placeholder="Patient count" style={control} /><input type="number" min="0" value={handover.critical_patients_count} onChange={(event) => setHandover({ ...handover, critical_patients_count: event.target.value })} placeholder="Critical patient count" style={control} /><textarea value={handover.general_observations} onChange={(event) => setHandover({ ...handover, general_observations: event.target.value })} placeholder="General observations" style={control} /><textarea value={handover.pending_tasks_summary} onChange={(event) => setHandover({ ...handover, pending_tasks_summary: event.target.value })} placeholder="Pending tasks" style={control} /><textarea value={handover.pending_reviews_summary} onChange={(event) => setHandover({ ...handover, pending_reviews_summary: event.target.value })} placeholder="Pending reviews" style={control} /><button type="submit" disabled={busy}>Submit Handover</button></form>}

      <div style={{ borderTop: '1px solid #cbd5e1', paddingTop: '8px', maxHeight: '250px', overflow: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}><thead><tr style={{ background: '#e2e8f0' }}>{Object.keys(rows[0] || {}).slice(0, 6).map((key) => <th key={key} style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'left' }}>{key.replace(/_/g, ' ')}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={row.id || index}>{Object.keys(rows[0] || {}).slice(0, 6).map((key) => <td key={key} style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{String(row[key] ?? '-')}</td>)}{mode === 'tasks' && !['Completed', 'Cancelled'].includes(row.status) && <td style={{ padding: '5px' }}><button type="button" onClick={() => updateTaskStatus(row, 'Completed')}>Complete</button></td>}{mode === 'care-plans' && row.status === 'Active' && <td style={{ padding: '5px' }}><button type="button" onClick={() => updateCarePlanStatus(row, 'Completed')}>Complete</button></td>}</tr>)}{rows.length === 0 && <tr><td style={{ padding: '10px', color: '#64748b' }}>No {title.toLowerCase()} found.</td></tr>}</tbody></table></div>
    </WindowFrame>
  );
}