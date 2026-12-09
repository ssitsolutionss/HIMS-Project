import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import WindowFrame from '../../components/WindowFrame';

export default function RisPage() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);

  useEffect(() => {
    apiFetch('/api/ris/orders').then((res) => {
      if (res.success) setOrders(res.orders || res.data || []);
    });
  }, []);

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
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <thead>
              <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Order / Bill No</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Patient</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Study</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {orders.length === 0 ? (
                <tr><td colSpan={4} style={{ textAlign: 'center', padding: '16px', color: '#64748b' }}>No RIS orders found.</td></tr>
              ) : (
                orders.map((o, i) => (
                  <tr key={o.id || i}>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{o.bill_number || o.rad_order_no || o.id}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{o.patient_name || '-'}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{o.study_name || o.test_name || '-'}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{o.status || '-'}</td>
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
