import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

export default function RisPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [reports, setReports] = useState([]);
  const [search, setSearch] = useState('');

  const loadReports = async () => {
    try {
      const params = new URLSearchParams({ search: search.trim() });
      const res = await apiFetch(`/api/ris/reports?${params.toString()}`);
      if (!res.success) {
        showToast(res.message || 'Could not load radiology reports.', 'error');
        return;
      }
      setReports(res.reports || []);
    } catch {
      showToast('Could not connect to radiology services.', 'error');
    }
  };

  useEffect(() => { loadReports(); }, []);

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <strong><i className="fa-solid fa-x-ray" /> Radiology (RIS)</strong>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>
      <div className="hims-workspace">
        <WindowFrame title="Radiology Information System (RIS)" iconClass="fa-solid fa-x-ray">
          <form onSubmit={(event) => { event.preventDefault(); loadReports(); }} style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search report, patient, UHID, or IPD..." style={{ flex: 1, padding: '6px 8px' }} />
            <button type="submit" style={{ padding: '5px 14px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>Search</button>
          </form>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <thead>
              <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Report No.</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Patient</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Modality / Study</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {reports.length === 0 ? (
                <tr><td colSpan={4} style={{ textAlign: 'center', padding: '16px', color: '#64748b' }}>No RIS orders found.</td></tr>
              ) : (
                reports.map((report) => (
                  <tr key={report.id}>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{report.report_no}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{report.patient_name || '-'}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{report.modality || '-'} / {report.study_name || '-'}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{report.status || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </WindowFrame>
      </div>
      <div className="hims-statusbar"><span>RIS Module — React</span><span>MGU Hospital HIMS</span></div>
    </div>
  );
}
