import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

export default function BillingReceiptPanel({ mode, initialAdvice = null, onReceiptSaved }) {
  const { showToast } = useToast();
  const isInvestigation = mode.startsWith('investigation_');
  const [catalog, setCatalog] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [uhid, setUhid] = useState('');
  const [patientName, setPatientName] = useState('');
  const [registrationNo, setRegistrationNo] = useState('');
  const [patientSearch, setPatientSearch] = useState('');
  const [patientResults, setPatientResults] = useState([]);
  const [patient, setPatient] = useState(null);
  const [patientFrom, setPatientFrom] = useState('OPD');
  const [departmentId, setDepartmentId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [selectedItemId, setSelectedItemId] = useState('');
  const [items, setItems] = useState([]);
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [discountPercent, setDiscountPercent] = useState('0');
  const [paidInput, setPaidInput] = useState('');
  const [transactionRef, setTransactionRef] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedReceipt, setSavedReceipt] = useState(null);

  useEffect(() => {
    const loadMasters = async () => {
      const [catRes, deptRes, docRes] = await Promise.all([
        apiFetch(isInvestigation ? '/api/billing/investigation-master' : '/api/billing/procedure-master'),
        apiFetch('/api/billing/departments'),
        apiFetch('/api/billing/doctors')
      ]);
      if (catRes.success) setCatalog(isInvestigation ? catRes.investigations || [] : catRes.procedures || []);
      else showToast(catRes.message || 'Could not load billing catalog.', 'error');
      if (deptRes.success) setDepartments(deptRes.departments || []);
      else showToast(deptRes.message || 'Could not load departments.', 'error');
      if (docRes.success) setDoctors(docRes.doctors || []);
      else showToast(docRes.message || 'Could not load doctors.', 'error');
    };
    loadMasters();
  }, [isInvestigation, showToast]);

  useEffect(() => {
    if (!initialAdvice) return;
    const adviceItems = isInvestigation ? initialAdvice.investigations || [] : initialAdvice.procedures || [];
    setPatient(initialAdvice);
    setUhid(initialAdvice.uhid || '');
    setPatientName(initialAdvice.patient_name || '');
    setRegistrationNo(initialAdvice.ipd_number || initialAdvice.opd_number || initialAdvice.uhid || '');
    setPatientFrom(initialAdvice.encounter_type === 'IPD' || initialAdvice.ipd_number ? 'IPD' : 'OPD');
    setDepartmentId(String(initialAdvice.department_id || ''));
    setDoctorId(String(initialAdvice.doctor_id || ''));
    setItems(adviceItems.filter((item) => item.billing_status !== 'Billed').map((item) => ({
      id: item.test_id || item.id,
      adviceItemId: item.id,
      code: item.test_code || item.procedure_code || '',
      name: item.test_name || item.procedure_name || '',
      procedure_id: isInvestigation ? null : item.test_id || item.id,
      procedure_code: item.test_code || item.procedure_code || '',
      procedure_name: item.test_name || item.procedure_name || '',
      investigation_id: isInvestigation ? item.test_id || item.id : null,
      investigation_code: item.test_code || '',
      investigation_name: item.test_name || '',
      rate: Number(item.rate || 0),
      quantity: 1,
      amount: Number(item.rate || 0),
      discount_percent: 0,
      discount_amount: 0,
      net_amount: Number(item.rate || 0)
    })));
  }, [initialAdvice, isInvestigation]);

  const searchPatients = async () => {
    const query = patientSearch.trim();
    if (!query) return;
    try {
      const res = await apiFetch(`/api/patients/search?q=${encodeURIComponent(query)}`);
      if (!res.success) {
        showToast(res.message || 'Patient search failed.', 'error');
        return;
      }
      setPatientResults(res.data || []);
    } catch {
      showToast('Could not connect to patient search.', 'error');
    }
  };

  const selectPatient = (record) => {
    setPatient(record);
    setUhid(record.uhid || '');
    setPatientName(record.patient_name || record.name || '');
    setRegistrationNo(record.registration_no || record.opd_number || record.ipd_number || '');
    setPatientSearch('');
    setPatientResults([]);
  };

  const addItem = () => {
    const found = catalog.find((c) => String(c.id) === String(selectedItemId));
    if (!found) return;
    const rate = Number(found.standard_rate ?? found.rate ?? 0);
    const item = {
      id: found.id,
      code: found.test_code || found.procedure_code || '',
      name: found.test_name || found.procedure_name || '',
      procedure_id: isInvestigation ? null : found.id,
      procedure_code: found.procedure_code || '',
      procedure_name: found.procedure_name || '',
      investigation_id: isInvestigation ? found.id : null,
      investigation_code: found.test_code || '',
      investigation_name: found.test_name || '',
      rate,
      quantity: 1,
      amount: rate,
      discount_percent: 0,
      discount_amount: 0,
      net_amount: rate
    };
    setItems((prev) => [
      ...prev,
      item
    ]);
    setSavedReceipt(null);
  };

  const updateQuantity = (index, value) => {
    const quantity = Math.max(1, Number.parseInt(value, 10) || 1);
    setItems((previous) => previous.map((item, itemIndex) => itemIndex === index
      ? { ...item, quantity, amount: Number(item.rate || 0) * quantity, net_amount: Number(item.rate || 0) * quantity }
      : item));
    setSavedReceipt(null);
  };

  const subtotal = items.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const discountAmount = Math.min(subtotal, Math.round(subtotal * Math.max(0, Number(discountPercent) || 0)) / 100);
  const netAmount = Math.max(0, subtotal - discountAmount);
  const paidAmount = paidInput === '' ? netAmount : Math.min(netAmount, Math.max(0, Number(paidInput) || 0));
  const balanceAmount = Math.max(0, netAmount - paidAmount);

  const saveReceipt = async () => {
    if (!uhid.trim() || !patientName.trim() || items.length === 0) {
      showToast('Select or enter a patient and add at least one item.', 'warning');
      return;
    }
    const endpoint = isInvestigation ? '/api/billing/investigation-receipts' : '/api/billing/procedure-receipts';
    setSaving(true);
    try {
      const department = departments.find((entry) => String(entry.id) === String(departmentId));
      const doctor = doctors.find((entry) => String(entry.id) === String(doctorId));
      const payload = {
        patient_from: patientFrom,
        source: patientFrom,
        uhid: uhid.trim(),
        registration_no: patientFrom === 'OPD' ? (registrationNo.trim() || uhid.trim()) : null,
        ipd_number: patientFrom === 'IPD' ? (registrationNo.trim() || patient?.ipd_number || null) : null,
        patient_name: patientName.trim(),
        gender: patient?.gender || patient?.sex || null,
        age: patient?.age || null,
        guardian_name: patient?.guardian_name || null,
        mobile_no: patient?.phone || patient?.mobile_no || null,
        address: patient?.address || null,
        department_id: departmentId || null,
        department_name: department?.name || null,
        doctor_id: doctorId || null,
        doctor_name: doctor?.name || null,
        unit_name: patient?.unit || 'Unit-1',
        payment_mode: paymentMode,
        transaction_ref_no: transactionRef.trim() || null,
        advice_order_id: initialAdvice?.id || null,
        advice_order_number: initialAdvice?.order_number || null,
        advice_item_ids: initialAdvice ? items.map((item) => item.adviceItemId).filter(Boolean) : null,
        subtotal_amount: subtotal,
        discount_percent: Number(discountPercent) || 0,
        discount_amount: discountAmount,
        net_amount: netAmount,
        paid_amount: paidAmount,
        balance_amount: balanceAmount,
        items
      };
      const res = await apiFetch(endpoint, { method: 'POST', body: payload });
      if (!res.success) {
        showToast(res.message || 'Failed to save receipt.', 'error');
        return;
      }
      const receiptNo = res.receipt_no || res.receipt?.receipt_no || '';
      showToast(`Receipt saved (${receiptNo || 'OK'}).`, 'success');
      setSavedReceipt({ receiptNo, patientName, uhid, items: [...items], subtotal, discountAmount, netAmount, paidAmount, balanceAmount, paymentMode });
      setItems([]);
      setPaidInput('');
      setTransactionRef('');
      onReceiptSaved?.();
    } catch {
      showToast('Could not connect to billing services.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const printSavedReceipt = () => {
    if (!savedReceipt) return;
    const printWindow = window.open('', '_blank', 'width=800,height=700');
    if (!printWindow) {
      showToast('Allow pop-ups to print the receipt.', 'warning');
      return;
    }
    const rows = savedReceipt.items.map((item) => `<tr><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.quantity)}</td><td>${Number(item.rate || 0).toFixed(2)}</td><td>${Number(item.amount || 0).toFixed(2)}</td></tr>`).join('');
    printWindow.document.write(`<!doctype html><html><head><title>Receipt ${escapeHtml(savedReceipt.receiptNo)}</title><style>body{font:14px Arial,sans-serif;margin:32px;color:#111}h1{font-size:20px;margin:0 0 6px}table{width:100%;border-collapse:collapse;margin:20px 0}th,td{border:1px solid #aaa;padding:8px;text-align:left}.amount{text-align:right}.totals{margin-left:auto;width:260px}.totals div{display:flex;justify-content:space-between;padding:4px}</style></head><body><h1>MGU Hospital</h1><div>${isInvestigation ? 'Investigation' : 'Procedure'} Receipt</div><hr><p><strong>Receipt No:</strong> ${escapeHtml(savedReceipt.receiptNo)}<br><strong>Patient:</strong> ${escapeHtml(savedReceipt.patientName)}<br><strong>UHID:</strong> ${escapeHtml(savedReceipt.uhid)}</p><table><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><div class="totals"><div><span>Subtotal</span><strong>₹${savedReceipt.subtotal.toFixed(2)}</strong></div><div><span>Discount</span><strong>₹${savedReceipt.discountAmount.toFixed(2)}</strong></div><div><span>Net</span><strong>₹${savedReceipt.netAmount.toFixed(2)}</strong></div><div><span>Paid (${escapeHtml(savedReceipt.paymentMode)})</span><strong>₹${savedReceipt.paidAmount.toFixed(2)}</strong></div><div><span>Balance</span><strong>₹${savedReceipt.balanceAmount.toFixed(2)}</strong></div></div><script>window.onload=()=>window.print()</script></body></html>`);
    printWindow.document.close();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px' }}>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <input placeholder="Search UHID / name / phone" value={patientSearch} onChange={(e) => setPatientSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); searchPatients(); } }} style={{ flex: 1, minWidth: '220px', padding: '5px 8px' }} />
        <button type="button" onClick={searchPatients} style={{ padding: '5px 12px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>Find Patient</button>
        <select value={patientFrom} onChange={(e) => setPatientFrom(e.target.value)} style={{ padding: '5px 8px' }}><option>OPD</option><option>IPD</option></select>
      </div>
      {patientResults.length > 0 && (
        <div style={{ border: '1px solid #cbd5e1', maxHeight: '140px', overflowY: 'auto' }}>
          {patientResults.map((record) => <button key={record.uhid} type="button" onClick={() => selectPatient(record)} style={{ width: '100%', display: 'flex', justifyContent: 'space-between', padding: '7px 10px', border: 0, borderBottom: '1px solid #e2e8f0', background: '#fff', textAlign: 'left', cursor: 'pointer' }}><strong>{record.patient_name}</strong><span>{record.uhid} · {record.phone || ''}</span></button>)}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', background: '#f8fafc', padding: '10px', border: '1px solid #cbd5e1' }}>
        <input placeholder="UHID *" value={uhid} onChange={(e) => setUhid(e.target.value)} style={{ padding: '5px 8px' }} />
        <input placeholder="OPD / IPD No." value={registrationNo} onChange={(e) => setRegistrationNo(e.target.value)} style={{ padding: '5px 8px' }} />
        <input placeholder="Patient Name *" value={patientName} onChange={(e) => setPatientName(e.target.value)} style={{ padding: '5px 8px' }} />
        <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} style={{ padding: '5px 8px' }}>
          <option value="">-- Department --</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)} style={{ padding: '5px 8px' }}>
          <option value="">-- Doctor --</option>
          {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </div>

      <div style={{ display: 'flex', gap: '8px' }}>
        <select value={selectedItemId} onChange={(e) => setSelectedItemId(e.target.value)} style={{ flex: 1, padding: '5px 8px' }}>
          <option value="">-- Select {isInvestigation ? 'Investigation' : 'Procedure'} --</option>
          {catalog.map((c) => (
            <option key={c.id} value={c.id}>
              {c.test_name || c.procedure_name} (₹{Number(c.standard_rate ?? c.rate ?? 0).toFixed(2)})
            </option>
          ))}
        </select>
        <button type="button" onClick={addItem} style={{ padding: '5px 14px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
          + Add
        </button>
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
            <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Code</th>
            <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Name</th>
            <th style={{ padding: '6px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Qty</th>
            <th style={{ padding: '6px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Rate</th>
            <th style={{ padding: '6px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Amount</th>
            <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Remove</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it, idx) => (
            <tr key={idx}>
              <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{it.code || '-'}</td>
              <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{it.name}</td>
              <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}><input aria-label={`Quantity for ${it.name}`} type="number" min="1" value={it.quantity} onChange={(e) => updateQuantity(idx, e.target.value)} style={{ width: '60px', textAlign: 'right' }} /></td>
              <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>₹{Number(it.rate).toFixed(2)}</td>
              <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>₹{Number(it.amount).toFixed(2)}</td>
              <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>
                <button type="button" onClick={() => setItems(items.filter((_, i) => i !== idx))} style={{ color: '#b91c1c', background: 'none', border: 'none', cursor: 'pointer' }}>
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: '14px', alignItems: 'center', flexWrap: 'wrap' }}>
          <label>Discount % <input type="number" min="0" max="100" step="0.01" value={discountPercent} onChange={(e) => setDiscountPercent(e.target.value)} style={{ width: '75px' }} /></label>
          <label>Payment <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}><option>Cash</option><option>Card</option><option>UPI</option><option>NEFT / RTGS</option><option>Cheque</option></select></label>
          <label>Paid ₹ <input type="number" min="0" max={netAmount} step="0.01" value={paidInput === '' ? netAmount.toFixed(2) : paidInput} onChange={(e) => setPaidInput(e.target.value)} style={{ width: '100px' }} /></label>
          <input aria-label="Transaction reference" placeholder="Transaction reference" value={transactionRef} onChange={(e) => setTransactionRef(e.target.value)} style={{ width: '150px', padding: '4px 6px' }} />
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <strong>Subtotal ₹{subtotal.toFixed(2)} · Discount ₹{discountAmount.toFixed(2)} · Net ₹{netAmount.toFixed(2)} · Balance ₹{balanceAmount.toFixed(2)}</strong>
          <button type="button" onClick={saveReceipt} disabled={saving} style={{ padding: '6px 16px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>{saving ? 'Saving...' : 'Save Receipt'}</button>
          {savedReceipt && <button type="button" onClick={printSavedReceipt} style={{ padding: '6px 14px', background: '#334155', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}><i className="fa-solid fa-print" /> Print Receipt</button>}
        </div>
      </div>
    </div>
  );
}
