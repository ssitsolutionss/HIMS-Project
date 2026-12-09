import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';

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

  const loadExistingBill = async (billNo) => {
    const res = await apiFetch(`/api/billing/final-bills/${encodeURIComponent(billNo)}`);
    if (!res.success) {
      showToast(res.message || 'Could not load Final Bill.', 'error');
      return;
    }
    setCurrentBill(res.bill);
    setItems(res.items || []);
  };

  useEffect(() => {
    if (initialBillNo) loadExistingBill(initialBillNo);
  }, [initialBillNo]);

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
    const qs = new URLSearchParams({ uhid: p.uhid || '', ipd_number: p.ipd_number || '', opd_number: p.opd_number || '' });
    const res = await apiFetch(`/api/billing/final-bills/patient-context?${qs.toString()}`);
    if (!res.success) {
      showToast(res.message || 'Unable to load patient billing context.', 'error');
      return;
    }
    setContext(res);
    setCurrentBill(null);
    setItems(res.pending_items || []);
  };

  const gross = items.reduce((s, i) => s + Number(i.amount ?? (Number(i.rate || 0) * Number(i.qty || 1))), 0);
  const discAmt = discountType === 'PERCENT' ? (gross * Number(discountValue || 0)) / 100 : Number(discountValue || 0);
  const taxable = Math.max(0, gross - discAmt);
  const netPayable = taxable;
  const balance = Math.max(0, netPayable - Number(advanceToAdjust || 0) - Number(payNowAmount || 0));

  const saveOrGenerate = async (mode) => {
    if (!context?.patient?.uhid) {
      showToast('Select a patient first.', 'warning');
      return;
    }
    const res = await apiFetch('/api/billing/final-bills', {
      method: 'POST',
      body: {
        mode,
        uhid: context.patient.uhid,
        ipd_number: context.active_ipd?.ipd_number || null,
        opd_number: context.active_opd?.opd_number || null,
        items,
        discount_type: discountType,
        discount_value: Number(discountValue || 0),
        advance_adjusted: Number(advanceToAdjust || 0),
        payment_now: mode === 'GENERATE' ? Number(payNowAmount || 0) : 0,
        payment_mode: payMode
      }
    });
    if (!res.success) {
      showToast(res.message || 'Failed to save Final Bill.', 'error');
      return;
    }
    showToast(`Final Bill ${res.bill?.bill_no || ''} ${mode === 'DRAFT' ? 'saved as Draft' : 'generated'}.`, 'success');
    if (res.bill?.bill_no) loadExistingBill(res.bill.bill_no);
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
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: '16px', color: '#64748b' }}>No billable items loaded.</td></tr>
            ) : (
              items.map((it, idx) => (
                <tr key={idx}>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{it.charge_category || it.category || 'Service'}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{it.service_name || it.description}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>{it.qty || 1}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>₹{Number(it.rate || 0).toFixed(2)}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right', fontWeight: 700 }}>₹{Number(it.amount || it.rate || 0).toFixed(2)}</td>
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
          <div>Net Payable: <strong>₹{netPayable.toFixed(2)}</strong></div>
          <div style={{ color: '#b91c1c' }}>Balance Due: <strong>₹{balance.toFixed(2)}</strong></div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
        {currentBill && <span style={{ marginRight: 'auto', fontWeight: 700, color: '#1e3a8a' }}>Loaded Bill: {currentBill.bill_no} ({currentBill.status})</span>}
        <button type="button" onClick={() => saveOrGenerate('DRAFT')} style={{ padding: '6px 14px', background: '#475569', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
          Save Draft
        </button>
        <button type="button" onClick={() => saveOrGenerate('GENERATE')} style={{ padding: '6px 14px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
          Generate Final Bill
        </button>
      </div>
    </div>
  );
}
