import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

export default function PharmacyPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [tab, setTab] = useState('pos');
  const [medicines, setMedicines] = useState([]);
  const [orders, setOrders] = useState([]);
  const [medicineSearch, setMedicineSearch] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchIndex, setSearchIndex] = useState(-1);
  const [cart, setCart] = useState([]);
  const [patientName, setPatientName] = useState('');
  const [uhid, setUhid] = useState('');
  const [patientType, setPatientType] = useState('COUNTER');
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [paidAmount, setPaidAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedInvoice, setSavedInvoice] = useState(null);

  const loadMedicines = async (query = '') => {
    const res = await apiFetch(`/api/pharmacy/medicines/search-for-billing?q=${encodeURIComponent(query)}`);
    if (!res.success) {
      showToast(res.message || 'Could not load available batches.', 'error');
      return;
    }
    setMedicines(res.results || []);
    const results = query.trim() ? res.results || [] : [];
    setSearchResults(results);
    setSearchIndex(results.length ? 0 : -1);
  };

  const loadOrders = async () => {
    const res = await apiFetch('/api/pharmacy/orders');
    if (res.success) setOrders(res.orders || res.data || []);
    else showToast(res.message || 'Could not load medicine orders.', 'error');
  };

  useEffect(() => {
    loadMedicines();
    loadOrders();
  }, []);

  const addToCart = (med) => {
    if (!med) return;
    setCart((previous) => {
      const existing = previous.find((item) => item.batch_id === med.batch_id);
      if (existing) {
        if (existing.quantity >= med.current_stock) {
          showToast(`Only ${med.current_stock} units are available in this batch.`, 'warning');
          return previous;
        }
        return previous.map((item) => item.batch_id === med.batch_id ? { ...item, quantity: item.quantity + 1 } : item);
      }
      return [...previous, {
        medicine_id: med.id,
        batch_id: med.batch_id,
        medicine_name: med.name,
        batch_number: med.batch_number,
        expiry_date: med.expiry_date,
        available_stock: Number(med.current_stock),
        quantity: 1,
        unit: med.issue_unit || 'Tablet',
        rate: Number(med.sale_rate_per_unit || med.mrp_per_unit || 0),
        mrp: Number(med.mrp_per_unit || 0),
        gst_rate: Number(med.gst_rate || 0),
        discount_percent: 0
      }];
    });
    setSearchResults([]);
    setMedicineSearch('');
    setSavedInvoice(null);
  };

  const subtotal = cart.reduce((sum, item) => sum + item.quantity * item.rate, 0);
  const estimatedDiscount = cart.reduce((sum, item) => sum + (item.quantity * item.rate * item.discount_percent) / 100, 0);
  const estimatedTax = cart.reduce((sum, item) => sum + Math.max(0, item.quantity * item.rate * (1 - item.discount_percent / 100)) * item.gst_rate / 100, 0);
  const estimatedNet = Math.round(Math.max(0, subtotal - estimatedDiscount) + estimatedTax);

  const onMedicineKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSearchIndex((index) => Math.min(searchResults.length - 1, index + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSearchIndex((index) => Math.max(0, index - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (searchResults.length) addToCart(searchResults[Math.max(0, searchIndex)]);
    }
  };

  const updateCartItem = (batchId, field, value) => {
    setCart((previous) => previous.map((item) => {
      if (item.batch_id !== batchId) return item;
      if (field === 'quantity') return { ...item, quantity: Math.max(1, Math.min(item.available_stock, Number.parseInt(value, 10) || 1)) };
      if (field === 'discount_percent') return { ...item, discount_percent: Math.max(0, Math.min(100, Number(value) || 0)) };
      return item;
    }));
    setSavedInvoice(null);
  };

  const submitSale = async () => {
    if (cart.length === 0) {
      showToast('Add at least one medicine.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch('/api/pharmacy/sales', {
        method: 'POST',
        body: {
          uhid: uhid.trim() || null,
          patient_name: patientName.trim() || 'Walk-in',
          patient_type: patientType,
          items: cart.map(({ medicine_id, batch_id, quantity, unit, rate, discount_percent, gst_rate }) => ({ medicine_id, batch_id, quantity, unit, rate, discount_percent, gst_rate })),
          paid_amount: paidAmount === '' ? undefined : Number(paidAmount),
          payment_mode: paymentMode
        }
      });
      if (!res.success) {
        showToast(res.message || 'Sale failed.', 'error');
        return;
      }
      showToast(`Pharmacy invoice ${res.invoice?.invoice_number || ''} saved.`, 'success');
      setSavedInvoice({ invoice: res.invoice, items: res.items || [], receipt_number: res.receipt_number });
      setCart([]);
      setPaidAmount('');
    } catch {
      showToast('Could not connect to Pharmacy services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const printInvoice = () => {
    if (!savedInvoice?.invoice) return;
    const win = window.open('', '_blank', 'width=900,height=750');
    if (!win) {
      showToast('Allow pop-ups to print the invoice.', 'warning');
      return;
    }
    const invoice = savedInvoice.invoice;
    const rows = savedInvoice.items.map((item) => `<tr><td>${escapeHtml(item.medicine_name)}</td><td>${escapeHtml(item.batch_number)}</td><td>${escapeHtml(item.quantity)}</td><td>₹${Number(item.rate || 0).toFixed(2)}</td><td>${Number(item.discount_percent || 0)}%</td><td>₹${Number(item.line_total || 0).toFixed(2)}</td></tr>`).join('');
    win.document.write(`<!doctype html><html><head><title>Invoice ${escapeHtml(invoice.invoice_number)}</title><style>@page{size:A4;margin:14mm}body{font:13px Arial,sans-serif;margin:24px;color:#111}h1{font-size:20px}table{width:100%;border-collapse:collapse;margin:18px 0}th,td{border:1px solid #999;padding:6px;text-align:left}.totals{width:300px;margin-left:auto}.totals div{display:flex;justify-content:space-between;padding:3px}</style></head><body><h1>MGU Hospital Pharmacy</h1><p>Invoice: ${escapeHtml(invoice.invoice_number)} · Receipt: ${escapeHtml(savedInvoice.receipt_number || '-')}<br>Patient: ${escapeHtml(invoice.patient_name)} · UHID: ${escapeHtml(invoice.uhid || 'Walk-in')}</p><table><thead><tr><th>Medicine</th><th>Batch</th><th>Qty</th><th>Rate</th><th>Discount</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table><div class="totals"><div><span>Gross</span><strong>₹${Number(invoice.gross_amount || 0).toFixed(2)}</strong></div><div><span>Discount</span><strong>₹${Number(invoice.discount_amount || 0).toFixed(2)}</strong></div><div><span>Net</span><strong>₹${Number(invoice.net_amount || 0).toFixed(2)}</strong></div><div><span>Paid</span><strong>₹${Number(invoice.paid_amount || 0).toFixed(2)}</strong></div><div><span>Balance</span><strong>₹${Number(invoice.balance_amount || 0).toFixed(2)}</strong></div></div><script>window.onload=()=>window.print()</script></body></html>`);
    win.document.close();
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
                <select value={patientType} onChange={(e) => setPatientType(e.target.value)}><option>COUNTER</option><option>OPD</option><option>IPD</option></select>
              </div>
              <div style={{ position: 'relative', display: 'flex', gap: '8px' }}>
                <input value={medicineSearch} onChange={(event) => { setMedicineSearch(event.target.value); loadMedicines(event.target.value); }} onKeyDown={onMedicineKeyDown} placeholder="Search or scan medicine / batch (↑ ↓ Enter)" style={{ flex: 1, padding: '6px 8px' }} />
                {searchResults.length > 0 && <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 5, maxHeight: '220px', overflowY: 'auto', background: '#fff', border: '1px solid #94a3b8' }}>{searchResults.map((medicine, index) => <button key={`${medicine.batch_id}-${index}`} type="button" onMouseEnter={() => setSearchIndex(index)} onClick={() => addToCart(medicine)} style={{ display: 'flex', justifyContent: 'space-between', width: '100%', padding: '6px 8px', border: 0, borderBottom: '1px solid #e2e8f0', background: index === searchIndex ? '#dbeafe' : '#fff', textAlign: 'left', cursor: 'pointer' }}><span>{medicine.name} · Batch {medicine.batch_number} · Exp {medicine.expiry_date}</span><strong>Stock {medicine.current_stock} · ₹{Number(medicine.sale_rate_per_unit || medicine.mrp_per_unit || 0).toFixed(2)}</strong></button>)}</div>}
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Medicine</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Batch / Expiry</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Qty</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Discount %</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Rate</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Remove</th>
                  </tr>
                </thead>
                <tbody>
                  {cart.map((c, idx) => (
                    <tr key={c.batch_id}>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{c.medicine_name}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{c.batch_number} · {c.expiry_date}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}><input aria-label={`Quantity for ${c.medicine_name}`} type="number" min="1" max={c.available_stock} value={c.quantity} onChange={(event) => updateCartItem(c.batch_id, 'quantity', event.target.value)} style={{ width: '60px', textAlign: 'right' }} /></td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}><input aria-label={`Discount for ${c.medicine_name}`} type="number" min="0" max="100" value={c.discount_percent} onChange={(event) => updateCartItem(c.batch_id, 'discount_percent', event.target.value)} style={{ width: '60px', textAlign: 'right' }} /></td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>₹{c.rate.toFixed(2)}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}><button type="button" onClick={() => setCart((previous) => previous.filter((item) => item.batch_id !== c.batch_id))}>Remove</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
                <strong>Gross ₹{subtotal.toFixed(2)} · Discount ₹{estimatedDiscount.toFixed(2)} · Est. Tax ₹{estimatedTax.toFixed(2)} · Est. Net ₹{estimatedNet.toFixed(2)}</strong>
                <label>Payment <select value={paymentMode} onChange={(event) => setPaymentMode(event.target.value)}><option>Cash</option><option>Card</option><option>UPI</option><option>NEFT / RTGS</option><option>Credit</option></select></label>
                <label>Paid ₹ <input type="number" min="0" max={estimatedNet} value={paymentMode === 'Credit' ? 0 : paidAmount} onChange={(event) => setPaidAmount(event.target.value)} style={{ width: '90px' }} disabled={paymentMode === 'Credit'} /></label>
                <button type="button" onClick={submitSale} disabled={busy} style={{ padding: '6px 16px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>{busy ? 'Saving...' : 'Complete Sale'}</button>
                {savedInvoice && <button type="button" onClick={printInvoice}><i className="fa-solid fa-print" /> Print Invoice</button>}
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
