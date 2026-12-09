import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

export default function PharmacyPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [tab, setTab] = useState('pos');
  const [medicines, setMedicines] = useState([]);
  const [orders, setOrders] = useState([]);
  const [selectedMedId, setSelectedMedId] = useState('');
  const [cart, setCart] = useState([]);
  const [patientName, setPatientName] = useState('');
  const [uhid, setUhid] = useState('');

  useEffect(() => {
    apiFetch('/api/pharmacy/medicines').then((res) => {
      if (res.success) setMedicines(res.medicines || res.data || []);
    });
    apiFetch('/api/pharmacy/orders').then((res) => {
      if (res.success) setOrders(res.orders || res.data || []);
    });
  }, []);

  const addToCart = () => {
    const med = medicines.find((m) => String(m.id) === String(selectedMedId));
    if (!med) return;
    const rate = Number(med.mrp ?? med.selling_price ?? med.price ?? 0);
    setCart((prev) => [...prev, { medicine_id: med.id, medicine_name: med.medicine_name || med.name, qty: 1, rate, amount: rate }]);
  };

  const total = cart.reduce((s, c) => s + Number(c.amount || 0), 0);

  const submitSale = async () => {
    if (cart.length === 0) {
      showToast('Add at least one medicine.', 'warning');
      return;
    }
    const res = await apiFetch('/api/pharmacy/sales', {
      method: 'POST',
      body: { uhid: uhid.trim() || null, patient_name: patientName.trim() || 'Walk-in', items: cart, total_amount: total, paid_amount: total, payment_mode: 'Cash' }
    });
    if (!res.success) {
      showToast(res.message || 'Sale failed.', 'error');
      return;
    }
    showToast(`Pharmacy invoice ${res.invoice_number || ''} saved.`, 'success');
    setCart([]);
  };

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" onClick={() => setTab('pos')} style={{ padding: '4px 12px', background: tab === 'pos' ? '#1565c0' : '#e2e8f0', color: tab === 'pos' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
            POS Sale
          </button>
          <button type="button" onClick={() => setTab('orders')} style={{ padding: '4px 12px', background: tab === 'orders' ? '#1565c0' : '#e2e8f0', color: tab === 'orders' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
            Medicine Orders ({orders.length})
          </button>
        </div>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>
      <div className="hims-workspace">
        <WindowFrame title="Pharmacy Management" iconClass="fa-solid fa-pills">
          {tab === 'pos' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px' }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <input placeholder="UHID (optional)" value={uhid} onChange={(e) => setUhid(e.target.value)} style={{ padding: '5px 8px' }} />
                <input placeholder="Patient Name" value={patientName} onChange={(e) => setPatientName(e.target.value)} style={{ flex: 1, padding: '5px 8px' }} />
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <select value={selectedMedId} onChange={(e) => setSelectedMedId(e.target.value)} style={{ flex: 1, padding: '5px 8px' }}>
                  <option value="">-- Select Medicine --</option>
                  {medicines.map((m) => (
                    <option key={m.id} value={m.id}>{m.medicine_name || m.name} (₹{Number(m.mrp ?? m.selling_price ?? 0).toFixed(2)})</option>
                  ))}
                </select>
                <button type="button" onClick={addToCart} style={{ padding: '5px 14px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>+ Add</button>
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Medicine</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Qty</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {cart.map((c, idx) => (
                    <tr key={idx}>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{c.medicine_name}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>{c.qty}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>₹{c.amount.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', alignItems: 'center' }}>
                <strong>Total: ₹{total.toFixed(2)}</strong>
                <button type="button" onClick={submitSale} style={{ padding: '6px 16px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>Complete Sale</button>
              </div>
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Order ID</th>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Patient</th>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>UHID</th>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{o.order_number || o.id}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{o.patient_name || '-'}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{o.uhid || '-'}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{o.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </WindowFrame>
      </div>
      <div className="hims-statusbar">
        <span>Pharmacy Module — React</span>
        <span>MGU Hospital HIMS</span>
      </div>
    </div>
  );
}
