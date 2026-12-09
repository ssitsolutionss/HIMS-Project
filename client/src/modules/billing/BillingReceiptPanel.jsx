import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';

export default function BillingReceiptPanel({ mode }) {
  const { showToast } = useToast();
  const isInvestigation = mode.startsWith('investigation_');
  const [catalog, setCatalog] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [uhid, setUhid] = useState('');
  const [patientName, setPatientName] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [selectedItemId, setSelectedItemId] = useState('');
  const [items, setItems] = useState([]);
  const [paymentMode, setPaymentMode] = useState('Cash');

  useEffect(() => {
    const loadMasters = async () => {
      const [catRes, deptRes, docRes] = await Promise.all([
        apiFetch(isInvestigation ? '/api/billing/investigation-master' : '/api/billing/procedure-master'),
        apiFetch('/api/billing/departments'),
        apiFetch('/api/billing/doctors')
      ]);
      if (catRes.success) setCatalog(isInvestigation ? catRes.investigations || [] : catRes.procedures || []);
      if (deptRes.success) setDepartments(deptRes.departments || []);
      if (docRes.success) setDoctors(docRes.doctors || []);
    };
    loadMasters();
  }, [isInvestigation]);

  const addItem = () => {
    const found = catalog.find((c) => String(c.id) === String(selectedItemId));
    if (!found) return;
    const rate = Number(found.standard_rate ?? found.rate ?? 0);
    setItems((prev) => [
      ...prev,
      {
        id: found.id,
        code: found.test_code || found.procedure_code || '',
        name: found.test_name || found.procedure_name,
        rate,
        qty: 1,
        amount: rate
      }
    ]);
  };

  const total = items.reduce((s, it) => s + Number(it.amount || 0), 0);

  const saveReceipt = async () => {
    if (!uhid.trim() || items.length === 0) {
      showToast('Enter UHID and add at least one item.', 'warning');
      return;
    }
    const endpoint = isInvestigation ? '/api/billing/investigation-receipts' : '/api/billing/procedure-receipts';
    const res = await apiFetch(endpoint, {
      method: 'POST',
      body: {
        uhid: uhid.trim(),
        patient_name: patientName.trim(),
        department_id: departmentId || null,
        doctor_id: doctorId || null,
        payment_mode: paymentMode,
        items,
        total_amount: total,
        paid_amount: total
      }
    });
    if (!res.success) {
      showToast(res.message || 'Failed to save receipt.', 'error');
      return;
    }
    showToast(`Receipt saved (${res.receipt_no || 'OK'}).`, 'success');
    setItems([]);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px', background: '#f8fafc', padding: '10px', border: '1px solid #cbd5e1' }}>
        <input placeholder="UHID *" value={uhid} onChange={(e) => setUhid(e.target.value)} style={{ padding: '5px 8px' }} />
        <input placeholder="Patient Name" value={patientName} onChange={(e) => setPatientName(e.target.value)} style={{ padding: '5px 8px' }} />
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
            <th style={{ padding: '6px', border: '1px solid #cbd5e1', textAlign: 'right' }}>Amount</th>
            <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Remove</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it, idx) => (
            <tr key={idx}>
              <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{it.code || '-'}</td>
              <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{it.name}</td>
              <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>₹{it.amount.toFixed(2)}</td>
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
        <div>
          Payment Mode:{' '}
          <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
            <option>Cash</option><option>Card</option><option>UPI</option>
          </select>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <strong>Total: ₹{total.toFixed(2)}</strong>
          <button type="button" onClick={saveReceipt} style={{ padding: '6px 16px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
            Save Receipt
          </button>
        </div>
      </div>
    </div>
  );
}
