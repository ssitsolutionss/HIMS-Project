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
  const [paymentRef, setPaymentRef] = useState('');
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadExistingBill = async (billNo) => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/billing/final-bills/${encodeURIComponent(billNo)}`);
      if (!res.success) {
        showToast(res.message || 'Could not load Final Bill.', 'error');
        return;
      }
      setCurrentBill(res.bill);
      setItems(res.items || []);
      setDiscountType(res.bill.discount_type || 'AMOUNT');
      setDiscountValue(res.bill.discount_type === 'PERCENT' ? Number(res.bill.discount_percent || 0) : Number(res.bill.discount_amount || 0));
      setAdvanceToAdjust(Number(res.bill.advance_adjusted || 0));
      setContext({ patient: { uhid: res.bill.uhid, patient_name: res.bill.patient_name }, active_ipd: { ipd_number: res.bill.ipd_number }, active_opd: { opd_number: res.bill.opd_number } });
    } catch {
      showToast('Could not connect to billing services.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialBillNo) loadExistingBill(initialBillNo);
  }, [initialBillNo]);

  const searchPatients = async () => {
    if (!searchQuery.trim()) return;
    try {
      const res = await apiFetch(`/api/billing/final-bills/patient-search?q=${encodeURIComponent(searchQuery.trim())}`);
      if (!res.success) {
        showToast(res.message || 'Search failed.', 'error');
        return;
      }
      setSearchResults(res.patients || []);
    } catch {
      showToast('Could not connect to patient search.', 'error');
    }
  };

  const selectPatient = async (p) => {
    setSearchResults([]);
    const qs = new URLSearchParams({
      uhid: p.uhid || '',
      ipd_number: p.latest_ipd_number || p.ipd_number || '',
      opd_number: p.latest_opd_number || p.opd_number || ''
    });
    try {
      const res = await apiFetch(`/api/billing/final-bills/patient-context?${qs.toString()}`);
      if (!res.success) {
        showToast(res.message || 'Unable to load patient billing context.', 'error');
        return;
      }
      const patientContext = res.context;
      setContext(patientContext);
      setCurrentBill(null);
      setItems(patientContext.eligible_items || []);
      setAdvanceToAdjust(0);
      setPayNowAmount(0);
    } catch {
      showToast('Could not connect to billing services.', 'error');
    }
  };

  useEffect(() => {
    if (!items.length) {
      setPreview(null);
      return;
    }
    let active = true;
    apiFetch('/api/billing/final-bills/calculate-preview', {
      method: 'POST',
      body: {
        items,
        discount_type: discountType,
        discount_value: Number(discountValue || 0),
        advance_adjusted: Number(advanceToAdjust || 0),
        paid_amount: Number(currentBill?.paid_amount || 0),
        refund_amount: Number(currentBill?.refund_amount || 0)
      }
    }).then((res) => {
      if (!active) return;
      if (res.success) setPreview(res.summary || null);
      else showToast(res.message || 'Could not calculate bill preview.', 'error');
    }).catch(() => {
      if (active) showToast('Could not connect to billing calculation.', 'error');
    });
    return () => { active = false; };
  }, [items, discountType, discountValue, advanceToAdjust, currentBill, showToast]);

  const saveOrGenerate = async (mode) => {
    const patient = context?.patient;
    if (!patient?.uhid || items.length === 0) {
      showToast('Select a patient and load at least one billable item.', 'warning');
      return;
    }
    setLoading(true);
    try {
      let res;
      if (currentBill?.status === 'Draft') {
        res = await apiFetch(`/api/billing/final-bills/${encodeURIComponent(currentBill.bill_no)}`, {
          method: 'PUT',
          body: { items, discount_type: discountType, discount_value: Number(discountValue || 0) }
        });
        if (res.success && mode === 'GENERATE') {
          res = await apiFetch(`/api/billing/final-bills/${encodeURIComponent(currentBill.bill_no)}/finalize`, { method: 'POST', body: {} });
        }
      } else if (currentBill) {
        showToast('Finalized bills cannot be silently edited. Use payment collection or an approved adjustment.', 'warning');
        return;
      } else {
        res = await apiFetch('/api/billing/final-bills', {
          method: 'POST',
          body: {
            action: mode,
            uhid: patient.uhid,
            patient_from: context.encounter_type,
            ipd_number: context.active_ipd?.ipd_number || null,
            opd_number: context.active_opd?.opd_number || null,
            items,
            discount_type: discountType,
            discount_value: Number(discountValue || 0),
            advance_to_adjust: Number(advanceToAdjust || 0),
            payment: mode === 'GENERATE' && Number(payNowAmount) > 0 ? {
              amount: Number(payNowAmount),
              payment_mode: payMode,
              transaction_ref_no: paymentRef.trim()
            } : null
          }
        });
      }
      if (!res.success) {
        showToast(res.message || 'Failed to save Final Bill.', 'error');
        return;
      }
      showToast(`Final Bill ${res.bill?.bill_no || ''} ${mode === 'DRAFT' ? 'saved as Draft' : 'generated'}.`, 'success');
      if (res.bill?.bill_no) await loadExistingBill(res.bill.bill_no);
    } catch {
      showToast('Could not connect to billing services.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const collectPayment = async () => {
    if (!currentBill || Number(payNowAmount) <= 0) {
      showToast('Enter a payment amount greater than zero.', 'warning');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch(`/api/billing/final-bills/${encodeURIComponent(currentBill.bill_no)}/payments`, {
        method: 'POST',
        body: { amount: Number(payNowAmount), payment_mode: payMode, transaction_ref_no: paymentRef.trim() }
      });
      if (!res.success) {
        showToast(res.message || 'Payment collection failed.', 'error');
        return;
      }
      showToast(`Payment recorded ${res.txn_no ? `(${res.txn_no})` : ''}.`, 'success');
      setPayNowAmount(0);
      setPaymentRef('');
      await loadExistingBill(currentBill.bill_no);
    } catch {
      showToast('Could not connect to billing services.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const printBill = async () => {
    if (!currentBill) {
      showToast('Load or generate a Final Bill before printing.', 'warning');
      return;
    }
    const win = window.open('', '_blank', 'width=940,height=780');
    if (!win) {
      showToast('Allow pop-ups to print the Final Bill.', 'warning');
      return;
    }
    const audit = await apiFetch(`/api/billing/final-bills/${encodeURIComponent(currentBill.bill_no)}/reprint`, { method: 'POST', body: {} });
    if (!audit.success) {
      win.close();
      showToast(audit.message || 'Could not record the print action.', 'error');
      return;
    }
    const rows = items.map((item) => `<tr><td>${escapeHtml(item.charge_category || item.category || 'Service')}</td><td>${escapeHtml(item.item_name || item.service_name || item.description)}</td><td>${escapeHtml(item.quantity || item.qty || 1)}</td><td>₹${Number(item.rate || 0).toFixed(2)}</td><td>₹${Number(item.net_amount ?? item.total_amount ?? item.amount ?? 0).toFixed(2)}</td></tr>`).join('');
    win.document.write(`<!doctype html><html><head><title>${escapeHtml(currentBill.bill_no)}</title><style>@page{size:A4;margin:12mm}body{font:13px Arial,sans-serif;color:#111}h1{font-size:20px;margin:0}table{width:100%;border-collapse:collapse;margin:18px 0}th,td{border:1px solid #aaa;padding:7px;text-align:left}.summary{width:330px;margin-left:auto}.summary td:last-child{text-align:right}</style></head><body><h1>MGU Hospital</h1><p>Final Bill · ${escapeHtml(currentBill.bill_no)}<br>Patient: ${escapeHtml(currentBill.patient_name)} · UHID: ${escapeHtml(currentBill.uhid)}<br>Encounter: ${escapeHtml(currentBill.ipd_number || currentBill.opd_number || '-')} · Date: ${escapeHtml(currentBill.bill_date)}</p><table><thead><tr><th>Category</th><th>Service</th><th>Qty</th><th>Rate</th><th>Net Amount</th></tr></thead><tbody>${rows}</tbody></table><table class="summary"><tbody><tr><td>Gross</td><td>₹${Number(currentBill.gross_amount || 0).toFixed(2)}</td></tr><tr><td>Discount</td><td>₹${Number(currentBill.discount_amount || 0).toFixed(2)}</td></tr><tr><td>Tax</td><td>₹${Number(currentBill.tax_amount || 0).toFixed(2)}</td></tr><tr><td>Net Payable</td><td>₹${Number(currentBill.net_payable || 0).toFixed(2)}</td></tr><tr><td>Advance Adjusted</td><td>₹${Number(currentBill.advance_adjusted || 0).toFixed(2)}</td></tr><tr><td>Paid</td><td>₹${Number(currentBill.paid_amount || 0).toFixed(2)}</td></tr><tr><td>Balance Due</td><td>₹${Number(currentBill.balance_amount || 0).toFixed(2)}</td></tr></tbody></table><script>window.onload=()=>window.print()</script></body></html>`);
    win.document.close();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px' }}>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', background: '#f8fafc', padding: '8px', border: '1px solid #cbd5e1', position: 'relative' }}>
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); searchPatients(); } }}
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
                key={`${p.uhid}-${p.latest_ipd_number || p.latest_opd_number || ''}`}
                onClick={() => selectPatient(p)}
                style={{ padding: '6px 10px', borderBottom: '1px solid #e2e8f0', cursor: 'pointer', display: 'flex', justifyContent: 'space-between' }}
              >
                <span><strong>{p.patient_name}</strong> ({p.uhid})</span>
                <span style={{ color: '#475569' }}>{p.latest_ipd_number || p.latest_opd_number || 'OPD/IPD'}</span>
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
          <div><strong>Available Advance:</strong> ₹{Number(context.advances?.available_advance || 0).toFixed(2)}</div>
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
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '16px', color: '#64748b' }}>No billable items loaded.</td></tr>
            ) : (
              items.map((it, idx) => (
                <tr key={idx}>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{it.charge_category || it.category || 'Service'}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{it.item_name || it.service_name || it.description}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>{it.quantity || it.qty || 1}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>₹{Number(it.rate || 0).toFixed(2)}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right', fontWeight: 700 }}>₹{Number(it.net_amount ?? it.total_amount ?? it.amount ?? it.rate ?? 0).toFixed(2)}</td>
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
            <input value={paymentRef} onChange={(e) => setPaymentRef(e.target.value)} placeholder="Ref No." style={{ width: '100px' }} />
          </div>
        </div>
        <div>
          <div>Gross: <strong>₹{Number(preview?.summary?.gross_amount ?? currentBill?.gross_amount ?? 0).toFixed(2)}</strong></div>
          <div>Discount: <strong>₹{Number(preview?.summary?.discount_amount ?? currentBill?.discount_amount ?? 0).toFixed(2)}</strong></div>
          <div>Tax: <strong>₹{Number(preview?.summary?.tax_amount ?? currentBill?.tax_amount ?? 0).toFixed(2)}</strong></div>
          <div>Net Payable: <strong>₹{Number(preview?.summary?.net_payable ?? currentBill?.net_payable ?? 0).toFixed(2)}</strong></div>
          <div style={{ color: '#b91c1c' }}>Balance Due: <strong>₹{Number(preview?.summary?.balance_amount ?? currentBill?.balance_amount ?? 0).toFixed(2)}</strong></div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
        {currentBill && <span style={{ marginRight: 'auto', fontWeight: 700, color: '#1e3a8a' }}>Loaded Bill: {currentBill.bill_no} ({currentBill.status})</span>}
        {currentBill && <button type="button" onClick={printBill} style={{ padding: '6px 14px', background: '#334155', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}><i className="fa-solid fa-print" /> Print / Reprint</button>}
        {currentBill && currentBill.status !== 'Draft' && Number(currentBill.balance_amount || 0) > 0 && <button type="button" disabled={loading} onClick={collectPayment} style={{ padding: '6px 14px', background: '#0f766e', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>Collect Payment</button>}
        {(!currentBill || currentBill.status === 'Draft') && <>
          <button type="button" disabled={loading} onClick={() => saveOrGenerate('DRAFT')} style={{ padding: '6px 14px', background: '#475569', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>Save Draft</button>
          <button type="button" disabled={loading} onClick={() => saveOrGenerate('GENERATE')} style={{ padding: '6px 14px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>{currentBill ? 'Finalize Draft' : 'Generate Final Bill'}</button>
        </>}
      </div>
    </div>
  );
}
