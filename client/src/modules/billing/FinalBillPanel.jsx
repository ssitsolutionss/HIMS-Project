import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

export default function FinalBillPanel({ initialBillNo = '' }) {
  const { showToast } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [context, setContext] = useState(null);
  const [currentBill, setCurrentBill] = useState(null);
  const [items, setItems] = useState([]);
  const [discountType, setDiscountType] = useState('AMOUNT');
  const [discountValue, setDiscountValue] = useState(0);
  const [advanceToAdjust, setAdvanceToAdjust] = useState(0);
  const [payNowAmount, setPayNowAmount] = useState(0);
  const [payMode, setPayMode] = useState('Cash');
  const [discountReason, setDiscountReason] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundMode, setRefundMode] = useState('Cash');
  const [refundReason, setRefundReason] = useState('');
  const [refundPaymentId, setRefundPaymentId] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [billPayments, setBillPayments] = useState([]);

  const loadExistingBill = async (billNo) => {
    const res = await apiFetch(`/api/billing/final-bills/${encodeURIComponent(billNo)}`);
    if (!res.success) {
      showToast(res.message || 'Could not load Final Bill.', 'error');
      return;
    }
    setCurrentBill(res.bill);
    setItems(res.items || []);
    setBillPayments(res.payments || []);
    setDiscountType(res.bill.discount_type || 'AMOUNT');
    setDiscountValue(res.bill.status === 'Draft'
      ? (res.bill.discount_type === 'PERCENT' ? res.bill.discount_percent || 0 : res.bill.discount_amount || 0)
      : 0);
    setContext({
      patient: { uhid: res.bill.uhid, patient_name: res.bill.patient_name },
      encounter_type: res.bill.encounter_type,
      active_ipd: res.bill.ipd_number ? { ipd_number: res.bill.ipd_number } : null,
      active_opd: res.bill.opd_number ? { opd_number: res.bill.opd_number } : null
    });
  };

  useEffect(() => {
    if (initialBillNo) loadExistingBill(initialBillNo);
  }, [initialBillNo]);

  useEffect(() => {
    if (items.length === 0) {
      setPreview(null);
      return undefined;
    }
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch('/api/billing/final-bills/calculate-preview', {
          method: 'POST',
          body: {
            items,
            discount_type: discountType,
            discount_value: Number(discountValue || 0),
            advance_adjusted: Number(advanceToAdjust || 0),
            paid_amount: Number(payNowAmount || 0)
          }
        });
        if (active && res.success) setPreview(res.summary || null);
        else if (active && !res.success) showToast(res.message || 'Could not calculate bill preview.', 'error');
      } catch {
        if (active) showToast('Could not calculate bill preview.', 'error');
      }
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [items, discountType, discountValue, advanceToAdjust, payNowAmount, showToast]);

  const searchPatients = async () => {
    if (!searchQuery.trim()) return;
    const res = await apiFetch(`/api/billing/final-bills/patient-search?q=${encodeURIComponent(searchQuery.trim())}`);
    if (!res.success) {
      showToast(res.message || 'Search failed.', 'error');
      return;
    }
    setSearchResults(res.patients || []);
  };

  const selectPatient = async (p) => {
    setSearchResults([]);
    const qs = new URLSearchParams({
      uhid: p.uhid || '',
      ipd_number: p.latest_ipd_status === 'Admitted' ? p.latest_ipd_number || '' : '',
      opd_number: p.latest_opd_number || ''
    });
    const res = await apiFetch(`/api/billing/final-bills/patient-context?${qs.toString()}`);
    if (!res.success) {
      showToast(res.message || 'Unable to load patient billing context.', 'error');
      return;
    }
    const patientContext = res.context;
    setContext(patientContext);
    setCurrentBill(null);
    setItems(patientContext?.eligible_items || []);
    setAdvanceToAdjust(0);
    setPayNowAmount(0);
  };

  const localGross = items.reduce((sum, item) => sum + Number(item.gross_amount ?? item.amount ?? (Number(item.rate || 0) * Number(item.quantity || item.qty || 1))), 0);
  const totals = currentBill || preview || {};
  const gross = Number(totals.gross_amount ?? localGross);
  const netPayable = Number(totals.net_payable ?? gross);
  const balance = Number(totals.balance_amount ?? Math.max(0, netPayable - Number(advanceToAdjust || 0) - Number(payNowAmount || 0)));

  const saveOrGenerate = async (mode) => {
    if (!context?.patient?.uhid) {
      showToast('Select a patient first.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const body = {
        action: mode,
        patient_from: context.encounter_type || (context.active_ipd ? 'IPD' : 'OPD'),
        uhid: context.patient.uhid,
        ipd_number: context.active_ipd?.ipd_number || null,
        opd_number: context.active_opd?.opd_number || null,
        items,
        discount_type: discountType,
        discount_value: Number(discountValue || 0),
        discount_reason: '',
        advance_to_adjust: mode === 'GENERATE' ? Number(advanceToAdjust || 0) : 0,
        payment: mode === 'GENERATE' && Number(payNowAmount || 0) > 0
          ? { amount: Number(payNowAmount), payment_mode: payMode }
          : null
      };
      let res;
      if (currentBill?.status === 'Draft') {
        res = await apiFetch(`/api/billing/final-bills/${encodeURIComponent(currentBill.bill_no)}`, { method: 'PUT', body });
        if (res.success && mode === 'GENERATE') {
          res = await apiFetch(`/api/billing/final-bills/${encodeURIComponent(currentBill.bill_no)}/finalize`, { method: 'POST', body: {} });
          if (res.success && (Number(payNowAmount || 0) > 0 || Number(advanceToAdjust || 0) > 0)) {
            const paymentRes = await apiFetch(`/api/billing/final-bills/${encodeURIComponent(currentBill.bill_no)}/payments`, {
              method: 'POST',
              body: {
                amount: Number(payNowAmount || 0),
                payment_mode: payMode,
                advance_to_adjust: Number(advanceToAdjust || 0),
                idempotency_key: globalThis.crypto?.randomUUID?.() || `${currentBill.bill_no}-${Date.now()}`
              }
            });
            if (!paymentRes.success) {
              await loadExistingBill(currentBill.bill_no);
              showToast(paymentRes.message || 'Bill finalized, but settlement could not be recorded.', 'error');
              return;
            }
            res = paymentRes;
          }
        }
      } else if (currentBill) {
        showToast('This bill is already finalized. Use payment collection or reprint.', 'warning');
        return;
      } else {
        res = await apiFetch('/api/billing/final-bills', { method: 'POST', body });
      }
      if (!res.success) {
        showToast(res.message || 'Failed to save Final Bill.', 'error');
        return;
      }
      showToast(`Final Bill ${res.bill?.bill_no || currentBill?.bill_no || ''} ${mode === 'DRAFT' ? 'saved as Draft' : 'generated'}.`, 'success');
      if (res.bill?.bill_no || currentBill?.bill_no) await loadExistingBill(res.bill?.bill_no || currentBill.bill_no);
    } catch {
      showToast('Could not connect to billing services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const collectPayment = async () => {
    if (!currentBill) return;
    const amount = Number(payNowAmount || 0);
    const advance = Number(advanceToAdjust || 0);
    if (amount <= 0 && advance <= 0) {
      showToast('Enter a payment amount or advance adjustment.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch(`/api/billing/final-bills/${encodeURIComponent(currentBill.bill_no)}/payments`, {
        method: 'POST',
        body: {
          amount,
          payment_mode: payMode,
          advance_to_adjust: advance,
          transaction_ref_no: '',
          idempotency_key: globalThis.crypto?.randomUUID?.() || `${currentBill.bill_no}-${Date.now()}`
        }
      });
      if (!res.success) {
        showToast(res.message || 'Payment collection failed.', 'error');
        return;
      }
      showToast(`Payment recorded${res.txn_no ? ` (${res.txn_no})` : ''}.`, 'success');
      setPayNowAmount(0);
      setAdvanceToAdjust(0);
      await loadExistingBill(currentBill.bill_no);
    } catch {
      showToast('Could not connect to billing services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const applyApprovedDiscount = async () => {
    if (!currentBill || !discountReason.trim()) {
      showToast('A discount reason is required.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch(`/api/billing/final-bills/${encodeURIComponent(currentBill.bill_no)}/discounts`, {
        method: 'POST',
        body: { scope: 'BILL', discount_type: discountType, discount_value: Number(discountValue || 0), reason: discountReason.trim() }
      });
      if (!res.success) {
        showToast(res.message || 'Discount approval failed.', 'error');
        return;
      }
      showToast('Approved discount recorded.', 'success');
      setDiscountReason('');
      await loadExistingBill(currentBill.bill_no);
    } catch {
      showToast('Could not connect to billing services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const refundPayment = async () => {
    if (!currentBill || !Number(refundAmount) || !refundReason.trim()) {
      showToast('Enter a refund amount and reason.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch(`/api/billing/final-bills/${encodeURIComponent(currentBill.bill_no)}/refund`, {
        method: 'POST',
        body: {
          refund_amount: Number(refundAmount),
          refund_mode: refundMode,
          reason: refundReason.trim(),
          payment_id: refundPaymentId || null,
          idempotency_key: globalThis.crypto?.randomUUID?.() || `${currentBill.bill_no}-refund-${Date.now()}`
        }
      });
      if (!res.success) {
        showToast(res.message || 'Refund failed.', 'error');
        return;
      }
      showToast(`Refund ${res.refund_no || ''} recorded.`, 'success');
      setRefundAmount('');
      setRefundReason('');
      await loadExistingBill(currentBill.bill_no);
    } catch {
      showToast('Could not connect to billing services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const cancelBill = async () => {
    if (!currentBill || !cancelReason.trim()) {
      showToast('A cancellation reason is required.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch(`/api/billing/final-bills/${encodeURIComponent(currentBill.bill_no)}/cancel`, {
        method: 'POST',
        body: { reason: cancelReason.trim() }
      });
      if (!res.success) {
        showToast(res.message || 'Bill cancellation failed.', 'error');
        return;
      }
      showToast('Final Bill cancelled with audit history.', 'success');
      setCancelReason('');
      await loadExistingBill(currentBill.bill_no);
    } catch {
      showToast('Could not connect to billing services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const cancelBillItem = async (item) => {
    if (!currentBill || !cancelReason.trim()) {
      showToast('Enter a cancellation reason first.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch(`/api/billing/final-bills/${encodeURIComponent(currentBill.bill_no)}/items/${item.id}/cancel`, {
        method: 'POST',
        body: { reason: cancelReason.trim() }
      });
      if (!res.success) {
        showToast(res.message || 'Service cancellation failed.', 'error');
        return;
      }
      showToast('Service item cancelled with audit history.', 'success');
      await loadExistingBill(currentBill.bill_no);
    } catch {
      showToast('Could not connect to billing services.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const printCurrentBill = async () => {
    if (!currentBill) return;
    const printWindow = window.open('', '_blank', 'width=940,height=780');
    if (!printWindow) {
      showToast('Allow pop-ups to print the Final Bill.', 'warning');
      return;
    }
    try {
      const res = await apiFetch(`/api/billing/final-bills/${encodeURIComponent(currentBill.bill_no)}/reprint`, { method: 'POST', body: {} });
      if (!res.success) {
        printWindow.close();
        showToast(res.message || 'Could not authorize bill reprint.', 'error');
        return;
      }
      const rows = items.filter((item) => !item.is_cancelled).map((item) => `<tr><td>${escapeHtml(item.charge_category || item.category || 'Service')}</td><td>${escapeHtml(item.item_name || item.service_name || item.description)}</td><td>${escapeHtml(item.quantity || 1)}</td><td>₹${Number(item.rate || 0).toFixed(2)}</td><td>₹${Number(item.net_amount ?? item.total_amount ?? 0).toFixed(2)}</td></tr>`).join('');
      const paymentRows = billPayments.map((payment) => `<tr><td>${escapeHtml(payment.txn_no)}</td><td>${escapeHtml(payment.payment_date)}</td><td>${escapeHtml(payment.payment_mode)}</td><td>₹${Number(payment.amount || 0).toFixed(2)}</td></tr>`).join('');
      printWindow.document.write(`<!doctype html><html><head><title>Final Bill ${escapeHtml(currentBill.bill_no)}</title><style>@page{size:A4;margin:12mm}body{font:13px Georgia,serif;color:#111;margin:0;padding:16px}h1{font-size:21px;margin:0}table{width:100%;border-collapse:collapse;margin:14px 0}th,td{border:1px solid #999;padding:6px;text-align:left}.totals{width:330px;margin-left:auto}.totals td:last-child{text-align:right;font-weight:bold}.right{text-align:right}</style></head><body><h1>MGU Hospital</h1><p>Final Bill · ${escapeHtml(currentBill.bill_no)}<br>Patient: ${escapeHtml(currentBill.patient_name)} · UHID: ${escapeHtml(currentBill.uhid)}<br>IPD: ${escapeHtml(currentBill.ipd_number || '-')} · OPD: ${escapeHtml(currentBill.opd_number || '-')}<br>Status: ${escapeHtml(currentBill.status)}</p><table><thead><tr><th>Category</th><th>Service</th><th>Qty</th><th>Rate</th><th>Net Amount</th></tr></thead><tbody>${rows}</tbody></table><table class="totals"><tbody><tr><td>Gross Amount</td><td>₹${Number(currentBill.gross_amount || 0).toFixed(2)}</td></tr><tr><td>Discount</td><td>₹${Number(currentBill.discount_amount || 0).toFixed(2)}</td></tr><tr><td>Tax</td><td>₹${Number(currentBill.tax_amount || 0).toFixed(2)}</td></tr><tr><td>Net Payable</td><td>₹${Number(currentBill.net_payable || 0).toFixed(2)}</td></tr><tr><td>Advance Adjusted</td><td>₹${Number(currentBill.advance_adjusted || 0).toFixed(2)}</td></tr><tr><td>Paid</td><td>₹${Number(currentBill.paid_amount || 0).toFixed(2)}</td></tr><tr><td>Balance Due</td><td>₹${Number(currentBill.balance_amount || 0).toFixed(2)}</td></tr></tbody></table><h3>Payment Transactions</h3><table><thead><tr><th>Transaction</th><th>Date</th><th>Mode</th><th>Amount</th></tr></thead><tbody>${paymentRows || '<tr><td colspan="4">No payments recorded.</td></tr>'}</tbody></table><script>window.onload=()=>window.print()</script></body></html>`);
      printWindow.document.close();
    } catch {
      printWindow.close();
      showToast('Could not connect to billing services.', 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px' }}>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', background: '#f8fafc', padding: '8px', border: '1px solid #cbd5e1', position: 'relative' }}>
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search UHID, OPD No., IPD No., Name, or Mobile..."
          style={{ flex: 1, minWidth: '240px', padding: '5px 8px', border: '1px solid #94a3b8', borderRadius: '4px' }}
        />
        <button type="button" onClick={searchPatients} style={{ padding: '5px 14px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-magnifying-glass" /> Search
        </button>
        {searchResults.length > 0 && (
          <div style={{ position: 'absolute', top: '100%', left: 8, right: 8, background: '#fff', border: '1px solid #94a3b8', zIndex: 20, maxHeight: '200px', overflowY: 'auto' }}>
            {searchResults.map((p) => (
              <div
                key={`${p.uhid}-${p.ipd_number || p.opd_number || ''}`}
                onClick={() => selectPatient(p)}
                style={{ padding: '6px 10px', borderBottom: '1px solid #e2e8f0', cursor: 'pointer', display: 'flex', justifyContent: 'space-between' }}
              >
                <span><strong>{p.patient_name}</strong> ({p.uhid})</span>
                <span style={{ color: '#475569' }}>{p.ipd_number || p.opd_number || 'OPD/IPD'}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {context?.patient && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', background: '#eff6ff', padding: '8px 10px', border: '1px solid #bfdbfe', borderRadius: '4px' }}>
          <div><strong>UHID:</strong> {context.patient.uhid}</div>
          <div><strong>Name:</strong> {context.patient.patient_name}</div>
          <div><strong>IPD No.:</strong> {context.active_ipd?.ipd_number || '-'}</div>
          <div><strong>OPD No.:</strong> {context.active_opd?.opd_number || '-'}</div>
        </div>
      )}

      <div style={{ border: '1px solid #cbd5e1', maxHeight: '240px', overflowY: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
              <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Category</th>
              <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Service</th>
              <th style={{ padding: '6px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Qty</th>
              <th style={{ padding: '6px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Rate</th>
              <th style={{ padding: '6px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Amount</th>
              {currentBill && <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Action</th>}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td colSpan={currentBill ? 6 : 5} style={{ textAlign: 'center', padding: '16px', color: '#64748b' }}>No billable items loaded.</td></tr>
            ) : (
              items.map((it, idx) => (
                <tr key={idx}>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{it.charge_category || it.category || 'Service'}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{it.service_name || it.description}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>{it.quantity || it.qty || 1}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>₹{Number(it.rate || 0).toFixed(2)}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right', fontWeight: 700 }}>₹{Number(it.net_amount ?? it.total_amount ?? it.amount ?? it.rate ?? 0).toFixed(2)}</td>
                  {currentBill && <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{!it.is_cancelled && currentBill.status !== 'Cancelled' && <button type="button" disabled={busy} onClick={() => cancelBillItem(it)} style={{ color: '#b91c1c', background: 'none', border: '1px solid #fecaca', borderRadius: '3px', cursor: 'pointer' }}>Cancel item</button>}</td>}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', background: '#f8fafc', padding: '10px', border: '1px solid #cbd5e1' }}>
        <div>
          <label>Discount:</label>
          <div style={{ display: 'flex', gap: '4px', marginTop: '4px' }}>
            <select value={discountType} onChange={(e) => setDiscountType(e.target.value)}>
              <option value="AMOUNT">₹</option>
              <option value="PERCENT">%</option>
            </select>
            <input type="number" min="0" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} style={{ width: '90px' }} />
          </div>
        </div>
        <div>
          <label>Advance Adjusted (₹):</label>
          <input type="number" min="0" value={advanceToAdjust} onChange={(e) => setAdvanceToAdjust(e.target.value)} style={{ display: 'block', marginTop: '4px', width: '120px' }} />
        </div>
        <div>
          <label>Pay Now (₹) / Mode:</label>
          <div style={{ display: 'flex', gap: '4px', marginTop: '4px' }}>
            <input type="number" min="0" value={payNowAmount} onChange={(e) => setPayNowAmount(e.target.value)} style={{ width: '90px' }} />
            <select value={payMode} onChange={(e) => setPayMode(e.target.value)}>
              <option>Cash</option><option>Card</option><option>UPI</option><option>NEFT / RTGS</option>
            </select>
          </div>
        </div>
        <div>
          <div>Gross: <strong>₹{gross.toFixed(2)}</strong></div>
          <div>Tax: <strong>₹{Number(totals.tax_amount || 0).toFixed(2)}</strong></div>
          <div>Net Payable: <strong>₹{netPayable.toFixed(2)}</strong></div>
          <div style={{ color: '#b91c1c' }}>Balance Due: <strong>₹{balance.toFixed(2)}</strong></div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
        {currentBill && <span style={{ marginRight: 'auto', fontWeight: 700, color: '#1e3a8a' }}>Loaded Bill: {currentBill.bill_no} ({currentBill.status})</span>}
        {(!currentBill || currentBill.status === 'Draft') && <button type="button" disabled={busy} onClick={() => saveOrGenerate('DRAFT')} style={{ padding: '6px 14px', background: '#475569', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>{currentBill ? 'Update Draft' : 'Save Draft'}</button>}
        {(!currentBill || currentBill.status === 'Draft') && <button type="button" disabled={busy} onClick={() => saveOrGenerate('GENERATE')} style={{ padding: '6px 14px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>{currentBill ? 'Update & Finalize' : 'Generate Final Bill'}</button>}
        {currentBill && currentBill.status !== 'Draft' && Number(currentBill.balance_amount || 0) > 0 && <button type="button" disabled={busy} onClick={collectPayment} style={{ padding: '6px 14px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>Collect Payment</button>}
        {currentBill && <button type="button" disabled={busy} onClick={printCurrentBill} style={{ padding: '6px 14px', background: '#334155', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}><i className="fa-solid fa-print" /> Print / Reprint</button>}
      </div>
      {currentBill && !['Cancelled', 'Refunded'].includes(currentBill.status) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px', borderTop: '1px solid #cbd5e1', paddingTop: '10px' }}>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
            <input value={discountReason} onChange={(event) => setDiscountReason(event.target.value)} placeholder="Approved discount reason" style={{ flex: 1, minWidth: '150px', padding: '5px 7px' }} />
            <button type="button" disabled={busy} onClick={applyApprovedDiscount} style={{ padding: '5px 10px', background: '#a16207', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}>Apply Approved Discount</button>
          </div>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
            <input type="number" min="0.01" max={Math.max(0, Number(currentBill.paid_amount || 0) - Number(currentBill.refund_amount || 0))} step="0.01" value={refundAmount} onChange={(event) => setRefundAmount(event.target.value)} placeholder="Refund amount" style={{ width: '110px', padding: '5px 7px' }} />
            <select value={refundMode} onChange={(event) => setRefundMode(event.target.value)}><option>Cash</option><option>Card</option><option>UPI</option><option>NEFT / RTGS</option></select>
            <select value={refundPaymentId} onChange={(event) => setRefundPaymentId(event.target.value)}><option value="">Any payment</option>{billPayments.map((payment) => <option key={payment.id} value={payment.id}>{payment.txn_no} · ₹{Number(payment.amount || 0).toFixed(2)}</option>)}</select>
            <input value={refundReason} onChange={(event) => setRefundReason(event.target.value)} placeholder="Refund reason" style={{ flex: 1, minWidth: '130px', padding: '5px 7px' }} />
            <button type="button" disabled={busy} onClick={refundPayment} style={{ padding: '5px 10px', background: '#b91c1c', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}>Refund</button>
          </div>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
            <input value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} placeholder="Cancellation reason" style={{ flex: 1, minWidth: '150px', padding: '5px 7px' }} />
            <button type="button" disabled={busy} onClick={cancelBill} style={{ padding: '5px 10px', background: '#7f1d1d', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}>Cancel Bill</button>
          </div>
        </div>
      )}
    </div>
  );
}
