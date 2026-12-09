import React, { useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

export default function BillingReceiptManagementPanel({ mode }) {
  const { showToast } = useToast();
  const isInvestigation = mode.startsWith('investigation_');
  const operation = mode.split('_')[1];
  const resource = isInvestigation ? 'investigation-receipts' : 'procedure-receipts';
  const title = `${isInvestigation ? 'Investigation' : 'Procedure'} ${operation === 'refund' ? 'Refund' : operation === 'duplicate' ? 'Duplicate Copy' : 'Receipt Update'}`;
  const [query, setQuery] = useState('');
  const [receipts, setReceipts] = useState([]);
  const [receipt, setReceipt] = useState(null);
  const [items, setItems] = useState([]);
  const [discountAmount, setDiscountAmount] = useState('0');
  const [paidAmount, setPaidAmount] = useState('0');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundMode, setRefundMode] = useState('Cash');
  const [refundReason, setRefundReason] = useState('');
  const [busy, setBusy] = useState(false);

  const searchReceipts = async () => {
    if (!query.trim()) {
      showToast('Enter a receipt number, UHID, or patient name.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const params = new URLSearchParams({ query: query.trim(), limit: '50' });
      const res = await apiFetch(`/api/billing/${resource}?${params.toString()}`);
      if (!res.success) {
        showToast(res.message || 'Receipt search failed.', 'error');
        return;
      }
      setReceipts(res.receipts || []);
      setReceipt(null);
      setItems([]);
    } catch {
      showToast('Could not connect to billing services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const loadReceipt = async (item) => {
    setBusy(true);
    try {
      const key = item.receipt_no || item.id;
      const res = await apiFetch(`/api/billing/${resource}/${encodeURIComponent(key)}`);
      if (!res.success) {
        showToast(res.message || 'Could not load receipt.', 'error');
        return;
      }
      setReceipt(res.receipt);
      setItems(res.items || []);
      setDiscountAmount(String(res.receipt.discount_amount || 0));
      setPaidAmount(String(res.receipt.paid_amount || 0));
      setRefundAmount('');
    } catch {
      showToast('Could not connect to billing services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const subtotal = Number(receipt?.subtotal_amount || 0);
  const netAmount = Math.max(0, subtotal - Math.max(0, Number(discountAmount) || 0));
  const paid = Math.min(netAmount, Math.max(0, Number(paidAmount) || 0));
  const balance = Math.max(0, netAmount - paid);
  const maxRefund = Math.max(0, Number(receipt?.paid_amount || 0) - Number(receipt?.refund_amount || 0));

  const updateReceipt = async () => {
    if (!receipt) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/billing/${resource}/${encodeURIComponent(receipt.receipt_no || receipt.id)}`, {
        method: 'PUT',
        body: {
          subtotal_amount: subtotal,
          discount_amount: Math.min(subtotal, Math.max(0, Number(discountAmount) || 0)),
          net_amount: netAmount,
          paid_amount: paid,
          balance_amount: balance,
          discount_by: receipt.discount_by || '',
          discount_remarks: receipt.discount_remarks || ''
        }
      });
      if (!res.success) {
        showToast(res.message || 'Receipt update failed.', 'error');
        return;
      }
      showToast(res.message || 'Receipt updated.', 'success');
      await loadReceipt(receipt);
    } catch {
      showToast('Could not connect to billing services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const refundReceipt = async () => {
    if (!receipt || !Number(refundAmount) || !refundReason.trim()) {
      showToast('Enter a refund amount and reason.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch(`/api/billing/${resource}/${encodeURIComponent(receipt.receipt_no || receipt.id)}/refund`, {
        method: 'POST',
        body: { refund_amount: Number(refundAmount), refund_mode: refundMode, refund_reason: refundReason.trim() }
      });
      if (!res.success) {
        showToast(res.message || 'Refund failed.', 'error');
        return;
      }
      showToast(`${res.message || 'Refund processed.'} ${res.refund_no || ''}`, 'success');
      await loadReceipt(receipt);
    } catch {
      showToast('Could not connect to billing services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const printReceipt = () => {
    if (!receipt) return;
    const printWindow = window.open('', '_blank', 'width=800,height=700');
    if (!printWindow) {
      showToast('Allow pop-ups to print the receipt.', 'warning');
      return;
    }
    const rows = items.map((item) => {
      const name = isInvestigation ? item.investigation_name : item.procedure_name;
      return `<tr><td>${escapeHtml(name)}</td><td>${escapeHtml(item.quantity || 1)}</td><td>₹${Number(item.rate || 0).toFixed(2)}</td><td>₹${Number(item.net_amount ?? item.amount ?? 0).toFixed(2)}</td></tr>`;
    }).join('');
    printWindow.document.write(`<!doctype html><html><head><title>Duplicate Receipt ${escapeHtml(receipt.receipt_no)}</title><style>body{font:14px Arial,sans-serif;margin:32px;color:#111}h1{font-size:20px;margin:0 0 6px}table{width:100%;border-collapse:collapse;margin:20px 0}th,td{border:1px solid #aaa;padding:8px;text-align:left}.watermark{border:2px solid #b91c1c;color:#b91c1c;padding:8px;text-align:center;font-weight:bold;margin:16px 0}</style></head><body><h1>MGU Hospital</h1><div>${isInvestigation ? 'Investigation' : 'Procedure'} Receipt</div><div class="watermark">DUPLICATE RECEIPT COPY</div><p><strong>Receipt No:</strong> ${escapeHtml(receipt.receipt_no)}<br><strong>Patient:</strong> ${escapeHtml(receipt.patient_name)}<br><strong>UHID:</strong> ${escapeHtml(receipt.uhid)}</p><table><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><p>Subtotal: ₹${Number(receipt.subtotal_amount || 0).toFixed(2)} · Discount: ₹${Number(receipt.discount_amount || 0).toFixed(2)} · Net: ₹${Number(receipt.net_amount || 0).toFixed(2)} · Paid: ₹${Number(receipt.paid_amount || 0).toFixed(2)}</p><script>window.onload=()=>window.print()</script></body></html>`);
    printWindow.document.close();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px' }}>
      <form onSubmit={(event) => { event.preventDefault(); searchReceipts(); }} style={{ display: 'flex', gap: '8px' }}>
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Receipt No. / UHID / patient name..." style={{ flex: 1, padding: '6px 8px' }} />
        <button type="submit" disabled={busy} style={{ padding: '5px 14px', background: '#1565c0', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}>{busy ? 'Loading...' : 'Search'}</button>
      </form>
      {receipts.length > 0 && <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>{receipts.map((item) => <button key={item.id} type="button" onClick={() => loadReceipt(item)} style={{ padding: '6px 9px', border: '1px solid #cbd5e1', background: receipt?.id === item.id ? '#eff6ff' : '#fff', textAlign: 'left', cursor: 'pointer' }}><strong>{item.receipt_no}</strong> · {item.patient_name} · ₹{Number(item.net_amount || 0).toFixed(2)}</button>)}</div>}
      {receipt && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', border: '1px solid #cbd5e1', padding: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}><strong>{receipt.receipt_no} · {receipt.patient_name} ({receipt.uhid || '-'})</strong><span>{receipt.patient_from || receipt.source} · {receipt.status}</span></div>
          <div style={{ overflow: 'auto', maxHeight: '220px' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr style={{ background: '#e2e8f0' }}><th style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'left' }}>Item</th><th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Qty</th><th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Rate</th><th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Amount</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{isInvestigation ? item.investigation_name : item.procedure_name}</td><td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>{item.quantity}</td><td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>₹{Number(item.rate || 0).toFixed(2)}</td><td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>₹{Number(item.net_amount ?? item.amount ?? 0).toFixed(2)}</td></tr>)}</tbody></table></div>
          {operation === 'update' && <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <label>Subtotal ₹{subtotal.toFixed(2)}</label>
            <label>Discount ₹ <input type="number" min="0" max={subtotal} step="0.01" value={discountAmount} onChange={(event) => setDiscountAmount(event.target.value)} style={{ width: '100px' }} /></label>
            <label>Paid ₹ <input type="number" min="0" max={netAmount} step="0.01" value={paidAmount} onChange={(event) => setPaidAmount(event.target.value)} style={{ width: '100px' }} /></label>
            <strong>Net ₹{netAmount.toFixed(2)} · Balance ₹{balance.toFixed(2)}</strong>
            <button type="button" disabled={busy} onClick={updateReceipt} style={{ padding: '5px 12px', background: '#15803d', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}>Save Update</button>
          </div>}
          {operation === 'refund' && <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'end' }}>
            <span>Maximum refundable: <strong>₹{maxRefund.toFixed(2)}</strong></span>
            <label>Refund ₹ <input type="number" min="0.01" max={maxRefund} step="0.01" value={refundAmount} onChange={(event) => setRefundAmount(event.target.value)} style={{ width: '100px' }} /></label>
            <label>Mode <select value={refundMode} onChange={(event) => setRefundMode(event.target.value)}><option>Cash</option><option>Card</option><option>UPI</option><option>NEFT / RTGS</option></select></label>
            <input value={refundReason} onChange={(event) => setRefundReason(event.target.value)} placeholder="Refund reason" style={{ minWidth: '180px', padding: '5px 7px' }} />
            <button type="button" disabled={busy || maxRefund <= 0} onClick={refundReceipt} style={{ padding: '5px 12px', background: '#b91c1c', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}>Process Refund</button>
          </div>}
          {operation === 'duplicate' && <button type="button" onClick={printReceipt} style={{ alignSelf: 'flex-start', padding: '6px 12px', background: '#334155', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}><i className="fa-solid fa-print" /> Print Duplicate Copy</button>}
        </div>
      )}
      {!receipt && receipts.length === 0 && <div style={{ color: '#64748b' }}>{title}: search for an existing receipt to continue.</div>}
    </div>
  );
}