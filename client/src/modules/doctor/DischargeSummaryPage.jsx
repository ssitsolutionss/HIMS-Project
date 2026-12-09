import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

const EMPTY_SUMMARY = {
  diagnosis: '', history_complaints: '', physical_exam: '', invest_results: '',
  procedure_performed: '', surgeon_name: '', anaesthesiologist_name: '',
  postop_convalescence: '', biopsy_details: '', treatment_given: '',
  treatment_advised: '', follow_up_details: '', emergency_notes: '', date_discharge: ''
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

export default function DischargeSummaryPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [ipdNumber, setIpdNumber] = useState('');
  const [admission, setAdmission] = useState(null);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [summaryStatus, setSummaryStatus] = useState('Draft');
  const [adviceNotes, setAdviceNotes] = useState('');
  const [confirmIssue, setConfirmIssue] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadAdmission = async () => {
    const key = ipdNumber.trim();
    if (!key) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/doctor/discharge-summary/${encodeURIComponent(key)}`);
      if (!res.success) {
        setAdmission(null);
        showToast(res.message || 'Admission not found.', 'error');
        return;
      }
      setAdmission(res.admission);
      setIpdNumber(res.admission.ipd_number);
      setSummary({ ...EMPTY_SUMMARY, ...(res.summary || {}), diagnosis: res.summary?.diagnosis || res.suggested_diagnosis || '', date_discharge: res.summary?.date_discharge || '' });
      setSummaryStatus(res.summary?.status || 'Draft');
      setAdviceNotes(res.advice?.advice_notes || '');
    } catch {
      showToast('Could not connect to discharge-summary services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const updateSummary = (key, value) => setSummary((current) => ({ ...current, [key]: value }));

  const saveSummary = async (status) => {
    if (!admission) {
      showToast('Load an active IPD admission first.', 'warning');
      return;
    }
    if (!summary.diagnosis.trim()) {
      showToast('Final diagnosis is required.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch('/api/doctor/discharge-summary', {
        method: 'POST',
        body: {
          ...summary,
          ipd_number: admission.ipd_number,
          uhid: admission.uhid,
          reg_no: admission.ipd_number,
          patient_name: admission.patient_name,
          age: admission.age,
          gender: admission.gender,
          relation: admission.guardian_name,
          address: admission.address,
          department_id: admission.department_id,
          department_name: admission.department_name,
          unit: admission.unit,
          contact_no: admission.phone,
          date_admission: admission.admission_date,
          status
        }
      });
      if (!res.success) {
        showToast(res.message || 'Could not save discharge summary.', 'error');
        return;
      }
      setSummaryStatus(res.status || status);
      showToast(res.message || `Summary saved as ${status}.`, 'success');
    } catch {
      showToast('Could not connect to discharge-summary services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const issueAdvice = async () => {
    if (!admission) return;
    const missing = [!summary.diagnosis.trim() && 'diagnosis', !summary.treatment_advised.trim() && 'treatment advised', !summary.follow_up_details.trim() && 'follow-up details'].filter(Boolean);
    if (missing.length) {
      showToast(`Complete mandatory fields: ${missing.join(', ')}.`, 'warning');
      setConfirmIssue(false);
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch('/api/doctor/discharge-advice/issue', {
        method: 'POST',
        body: {
          ipd_number: admission.ipd_number,
          uhid: admission.uhid,
          doctor_id: admission.doctor_id,
          doctor_name: admission.doctor_name,
          department_id: admission.department_id,
          department_name: admission.department_name,
          advice_notes: adviceNotes,
          summary_data: { ...summary, patient_name: admission.patient_name, age: admission.age, gender: admission.gender, address: admission.address, date_admission: admission.admission_date }
        }
      });
      if (!res.success) {
        showToast(res.message || 'Could not issue discharge advice.', 'error');
        return;
      }
      setSummaryStatus('Issued');
      setConfirmIssue(false);
      showToast(res.message || `Discharge advice ${res.advice_no} issued.`, 'success');
      await loadAdmission();
    } catch {
      showToast('Could not connect to discharge-advice services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const printSummary = () => {
    if (!admission) {
      showToast('Cannot print: no valid patient admission is loaded.', 'warning');
      return;
    }
    const win = window.open('', '_blank', 'width=900,height=750');
    if (!win) {
      showToast('Allow pop-ups to print the discharge summary.', 'warning');
      return;
    }
    const fields = [
      ['Final Diagnosis', summary.diagnosis], ['History & Complaints', summary.history_complaints],
      ['Physical Examination', summary.physical_exam], ['Investigation Results', summary.invest_results],
      ['Procedure Performed', summary.procedure_performed], ['Treatment Given', summary.treatment_given],
      ['Treatment Advised', summary.treatment_advised], ['Follow-up Details', summary.follow_up_details],
      ['Emergency Notes', summary.emergency_notes]
    ];
    win.document.write(`<!doctype html><html><head><title>Discharge Summary ${escapeHtml(admission.ipd_number)}</title><style>@page{size:A4;margin:16mm}body{font:13px Arial,sans-serif;color:#111}h1{font-size:20px}.row{margin:12px 0}.label{font-weight:bold;margin-bottom:3px}.value{white-space:pre-wrap;border-bottom:1px solid #bbb;padding:4px}</style></head><body><h1>MGU Hospital · Discharge Summary</h1><p>IPD: ${escapeHtml(admission.ipd_number)} · UHID: ${escapeHtml(admission.uhid)}<br>Patient: ${escapeHtml(admission.patient_name)} · ${escapeHtml(admission.age)} / ${escapeHtml(admission.gender)}<br>Department: ${escapeHtml(admission.department_name)} · Ward/Bed: ${escapeHtml(admission.ward)} / ${escapeHtml(admission.bed_number)}</p>${fields.map(([label, value]) => `<div class="row"><div class="label">${escapeHtml(label)}</div><div class="value">${escapeHtml(value || '-')}</div></div>`).join('')}<script>window.onload=()=>window.print()</script></body></html>`);
    win.document.close();
  };

  return (
    <div className="hims-shell">
      <div className="hims-topbar"><strong><i className="fa-solid fa-file-medical" /> Discharge Summary</strong><div style={{ display: 'flex', gap: '8px' }}><button type="button" onClick={() => navigate('/doctor')}>Doctor Desk</button><button type="button" onClick={() => navigate('/dashboard')}>Exit</button></div></div>
      <div className="hims-workspace"><WindowFrame title="IPD Discharge Summary & Advice" iconClass="fa-solid fa-file-medical">
        <form onSubmit={(event) => { event.preventDefault(); loadAdmission(); }} style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}><input value={ipdNumber} onChange={(event) => setIpdNumber(event.target.value)} placeholder="IPD / Registration Number" style={{ flex: 1, padding: '6px 8px' }} /><button type="submit" disabled={busy}>Load Admission</button></form>
        {admission && <>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', padding: '8px', background: '#eff6ff', border: '1px solid #bfdbfe', fontSize: '12px', marginBottom: '10px' }}><strong>{admission.patient_name}</strong><span>UHID {admission.uhid}</span><span>{admission.department_name}</span><span>{admission.ward} / {admission.bed_number}</span><span>Status: {admission.admission_status}</span><span>Summary: {summaryStatus}</span></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '8px', fontSize: '12px' }}>
            <label>Final Diagnosis<textarea value={summary.diagnosis} onChange={(event) => updateSummary('diagnosis', event.target.value)} rows={2} style={{ display: 'block', width: '100%' }} /></label>
            <label>History &amp; Complaints<textarea value={summary.history_complaints} onChange={(event) => updateSummary('history_complaints', event.target.value)} rows={2} style={{ display: 'block', width: '100%' }} /></label>
            <label>Physical Examination<textarea value={summary.physical_exam} onChange={(event) => updateSummary('physical_exam', event.target.value)} rows={2} style={{ display: 'block', width: '100%' }} /></label>
            <label>Investigation Results<textarea value={summary.invest_results} onChange={(event) => updateSummary('invest_results', event.target.value)} rows={2} style={{ display: 'block', width: '100%' }} /></label>
            <label>Procedure Performed<textarea value={summary.procedure_performed} onChange={(event) => updateSummary('procedure_performed', event.target.value)} rows={2} style={{ display: 'block', width: '100%' }} /></label>
            <label>Treatment Given<textarea value={summary.treatment_given} onChange={(event) => updateSummary('treatment_given', event.target.value)} rows={2} style={{ display: 'block', width: '100%' }} /></label>
            <label>Treatment Advised (required for advice)<textarea value={summary.treatment_advised} onChange={(event) => updateSummary('treatment_advised', event.target.value)} rows={2} style={{ display: 'block', width: '100%' }} /></label>
            <label>Follow-up Details (required for advice)<textarea value={summary.follow_up_details} onChange={(event) => updateSummary('follow_up_details', event.target.value)} rows={2} style={{ display: 'block', width: '100%' }} /></label>
            <label>Emergency Notes<textarea value={summary.emergency_notes} onChange={(event) => updateSummary('emergency_notes', event.target.value)} rows={2} style={{ display: 'block', width: '100%' }} /></label>
            <label>Discharge Date<input type="date" value={summary.date_discharge || ''} onChange={(event) => updateSummary('date_discharge', event.target.value)} style={{ display: 'block' }} /></label>
            <label>Advice Notes<textarea value={adviceNotes} onChange={(event) => setAdviceNotes(event.target.value)} rows={2} style={{ display: 'block', width: '100%' }} /></label>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '12px', flexWrap: 'wrap' }}><button type="button" disabled={busy} onClick={() => saveSummary('Draft')}>Save Draft</button><button type="button" disabled={busy} onClick={() => saveSummary('Reviewed')}>Mark Reviewed</button><button type="button" onClick={printSummary}><i className="fa-solid fa-print" /> Print</button><button type="button" disabled={busy} onClick={() => setConfirmIssue(true)} style={{ background: '#15803d', color: '#fff' }}>Issue Discharge Advice</button></div>
        </>}
      </WindowFrame></div>
      {confirmIssue && <div role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setConfirmIssue(false); }} style={{ position: 'fixed', inset: 0, zIndex: 10010, background: 'rgba(15,23,42,.55)', display: 'grid', placeItems: 'center', padding: '16px' }}><div role="dialog" aria-modal="true" style={{ maxWidth: '440px', background: '#fff', padding: '18px', border: '1px solid #94a3b8' }}><strong>Issue discharge advice?</strong><p>This saves the summary as Issued and creates the advice. It does not discharge the patient; reception must complete final discharge.</p><div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}><button type="button" onClick={() => setConfirmIssue(false)}>Cancel</button><button type="button" disabled={busy} onClick={issueAdvice}>Confirm Issue</button></div></div></div>}
      <div className="hims-statusbar"><span>Discharge Summary — React</span><span>MGU Hospital HIMS</span></div>
    </div>
  );
}