import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import WindowFrame from '../../components/WindowFrame';

export default function LisPage() {
  const navigate = useNavigate();
  const [samples, setSamples] = useState([]);

  useEffect(() => {
    apiFetch('/api/lis/orders').then((res) => {
      if (res.success) setSamples(res.orders || res.data || []);
    });
  }, []);

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <strong><i className="fa-solid fa-vial" /> Laboratory (LIS)</strong>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>
      <div className="hims-workspace">
        <WindowFrame title="Laboratory Information System (LIS)" iconClass="fa-solid fa-vial">
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <thead>
              <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Order / Barcode</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Patient</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Test</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {samples.length === 0 ? (
                <tr><td colSpan={4} style={{ textAlign: 'center', padding: '16px', color: '#64748b' }}>No LIS orders found.</td></tr>
              ) : (
                samples.map((s, i) => (
                  <tr key={s.id || i}>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{s.sample_barcode || s.order_number || s.id}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{s.patient_name || '-'}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{s.test_name || '-'}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{s.status || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </WindowFrame>
      </div>
      <div className="hims-statusbar"><span>LIS Module — React</span><span>MGU Hospital HIMS</span></div>
    </div>
  );
}
