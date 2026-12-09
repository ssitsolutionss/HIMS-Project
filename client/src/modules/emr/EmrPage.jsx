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

  const loadSummary = async () => {
    if (!uhid.trim()) return;
    const params = new URLSearchParams({ uhid: uhid.trim() });
    const res = await apiFetch(`/api/emr/patient-clinical-summary?${params.toString()}`);
    if (!res.success) {
      showToast(res.message || 'Clinical summary not found.', 'error');
      return;
    }
    setSummary(res);
  };

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <strong><i className="fa-solid fa-notes-medical" /> EMR / MRD</strong>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>
      <div className="hims-workspace">
        <WindowFrame title="Electronic Medical Record (EMR)" iconClass="fa-solid fa-notes-medical">
          <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
            <input value={uhid} onChange={(e) => setUhid(e.target.value)} placeholder="Enter UHID..." style={{ flex: 1, padding: '6px 8px' }} />
            <button type="button" onClick={loadSummary} style={{ padding: '6px 14px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
              Load EMR
            </button>
          </div>
          {summary ? (
            <pre style={{ background: '#f8fafc', padding: '12px', border: '1px solid #cbd5e1', fontSize: '12px', overflow: 'auto', maxHeight: '420px' }}>
              {JSON.stringify(summary, null, 2)}
            </pre>
          ) : (
            <div style={{ color: '#64748b', fontSize: '12px' }}>Enter a patient UHID to view their clinical summary.</div>
          )}
        </WindowFrame>
      </div>
      <div className="hims-statusbar"><span>EMR Module — React</span><span>MGU Hospital HIMS</span></div>
    </div>
  );
}
