import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

export default function EmrPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [uhid, setUhid] = useState('');
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadSummary = async (e) => {
    if (e) e.preventDefault();
    if (!uhid.trim()) {
      showToast('Enter a UHID to load clinical summary.', 'warning');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch(`/api/emr/clinical-summary/${encodeURIComponent(uhid.trim())}`);
      if (!res.success) {
        showToast(res.message || 'Clinical summary not found.', 'error');
        setSummary(null);
        return;
      }
      setSummary(res.summary || res.data || res);
    } finally {
      setLoading(false);
    }
  };

  const patient = summary?.patient || summary?.demographics || null;
  const opdVisits = summary?.opd_visits || summary?.opdVisits || [];
  const ipdAdmissions = summary?.ipd_admissions || summary?.ipdAdmissions || [];
  const prescriptions = summary?.prescriptions || summary?.consultations || [];
  const vitals = summary?.vitals || [];
  const investigations = summary?.investigations || summary?.lab_reports || [];

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <strong><i className="fa-solid fa-notes-medical" /> EMR / MRD</strong>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>
      <div className="hims-workspace">
        <WindowFrame title="Electronic Medical Record (EMR) — Clinical Summary" iconClass="fa-solid fa-notes-medical">
          <form onSubmit={loadSummary} style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
            <input value={uhid} onChange={(e) => setUhid(e.target.value)} placeholder="Enter Patient UHID..." style={{ flex: 1, padding: '6px 8px', border: '1px solid #94a3b8', borderRadius: '4px' }} />
            <button type="submit" disabled={loading} style={{ padding: '6px 14px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
              {loading ? 'Loading...' : 'Load EMR'}
            </button>
            {summary && (
              <button type="button" onClick={() => window.print()} style={{ padding: '6px 14px', background: '#334155', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
                <i className="fa-solid fa-print" /> Print
              </button>
            )}
          </form>

          {!summary ? (
            <div style={{ color: '#64748b', fontSize: '12px', padding: '16px', textAlign: 'center', border: '1px dashed #cbd5e1' }}>
              Enter a patient UHID above to view structured OPD, IPD, Vitals, Prescriptions, and Investigation history.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '12px' }}>
              {patient && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', background: '#eff6ff', padding: '10px', border: '1px solid #bfdbfe', borderRadius: '4px' }}>
                  <div><strong>UHID:</strong> {patient.uhid || uhid}</div>
                  <div><strong>Name:</strong> {patient.patient_name || patient.name || '-'}</div>
                  <div><strong>Age / Sex:</strong> {patient.age || '-'} / {patient.gender || '-'}</div>
                  <div><strong>Phone:</strong> {patient.phone || patient.mobile || '-'}</div>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '8px' }}>
                  <div style={{ fontWeight: 700, color: '#1e3a8a', marginBottom: '6px' }}>OPD Visits ({opdVisits.length})</div>
                  {opdVisits.length === 0 ? <div style={{ color: '#64748b' }}>None</div> : (
                    <ul style={{ margin: 0, paddingLeft: '16px' }}>
                      {opdVisits.slice(0, 10).map((v, i) => (
                        <li key={v.opd_number || i}>{v.opd_number} — {v.visit_date} ({v.department_name || v.unit || '-'})</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '8px' }}>
                  <div style={{ fontWeight: 700, color: '#1e3a8a', marginBottom: '6px' }}>IPD Admissions ({ipdAdmissions.length})</div>
                  {ipdAdmissions.length === 0 ? <div style={{ color: '#64748b' }}>None</div> : (
                    <ul style={{ margin: 0, paddingLeft: '16px' }}>
                      {ipdAdmissions.slice(0, 10).map((a, i) => (
                        <li key={a.ipd_number || i}>{a.ipd_number} — {a.ward || '-'} / {a.bed_number || '-'} ({a.status})</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '8px' }}>
                <div style={{ fontWeight: 700, color: '#1e3a8a', marginBottom: '6px' }}>Vitals ({vitals.length}) | Prescriptions ({prescriptions.length}) | Investigations ({investigations.length})</div>
                {prescriptions.length > 0 && (
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                        <th style={{ padding: '4px', border: '1px solid #cbd5e1' }}>Date</th>
                        <th style={{ padding: '4px', border: '1px solid #cbd5e1' }}>Diagnosis</th>
                        <th style={{ padding: '4px', border: '1px solid #cbd5e1' }}>Advice</th>
                      </tr>
                    </thead>
                    <tbody>
                      {prescriptions.slice(0, 10).map((p, i) => (
                        <tr key={p.id || i}>
                          <td style={{ padding: '4px', border: '1px solid #cbd5e1' }}>{p.created_at || p.visit_date || '-'}</td>
                          <td style={{ padding: '4px', border: '1px solid #cbd5e1' }}>{p.diagnosis || '-'}</td>
                          <td style={{ padding: '4px', border: '1px solid #cbd5e1' }}>{p.advice || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </WindowFrame>
      </div>
      <div className="hims-statusbar"><span>EMR Module — React</span><span>MGU Hospital HIMS</span></div>
    </div>
  );
}
