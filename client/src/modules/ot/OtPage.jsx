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

  const loadOt = async () => {
    const params = new URLSearchParams({ query: searchQ });
    const res = await apiFetch(`/api/ot/search_registrations?${params.toString()}`);
    if (res.success) setRegistrations(res.results || res.data || []);
    else showToast(res.message || 'Could not load OT records.', 'error');
  };

  useEffect(() => {
    loadOt();
  }, []);

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <strong><i className="fa-solid fa-scissors" /> OT Module</strong>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>
      <div className="hims-workspace">
        <WindowFrame title="Operation Theatre (OT) Registrations" iconClass="fa-solid fa-scissors">
          <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
            <input value={searchQ} onChange={(e) => setSearchQ(e.target.value)} placeholder="Search OT Reg No / UHID / Patient..." style={{ flex: 1, padding: '5px 8px' }} />
            <button type="button" onClick={loadOt} style={{ padding: '5px 14px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>Search</button>
          </div>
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
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </WindowFrame>
      </div>
      <div className="hims-statusbar"><span>OT Module — React</span><span>MGU Hospital HIMS</span></div>
    </div>
  );
}
