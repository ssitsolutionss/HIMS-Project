import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

export default function LisPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [orders, setOrders] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  const loadOrders = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ search: search.trim() });
      const res = await apiFetch(`/api/lis/orders?${params.toString()}`);
      if (!res.success) {
        showToast(res.message || 'Could not load billed laboratory orders.', 'error');
        return;
      }
      setOrders(res.orders || []);
    } catch {
      showToast('Could not connect to laboratory services.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadOrders(); }, []);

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
          <form onSubmit={(event) => { event.preventDefault(); loadOrders(); }} style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search order, patient, UHID, OPD, or IPD..." style={{ flex: 1, padding: '6px 8px' }} />
            <button type="submit" disabled={loading} style={{ padding: '5px 14px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>{loading ? 'Loading...' : 'Search'}</button>
          </form>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <thead>
              <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Order No.</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Patient</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Billed Tests</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Encounter</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {orders.length === 0 ? (
                <tr><td colSpan={5} style={{ textAlign: 'center', padding: '16px', color: '#64748b' }}>{loading ? 'Loading laboratory orders...' : 'No billed laboratory orders found.'}</td></tr>
              ) : (
                orders.map((order) => (
                  <tr key={order.id}>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{order.order_number}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{order.patient_name} ({order.uhid})</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{order.test_names || `${order.billed_tests} tests`}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{order.ipd_number || order.opd_number || order.encounter_type}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{order.status || '-'}</td>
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
