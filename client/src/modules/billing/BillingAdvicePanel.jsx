import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';

export default function BillingAdvicePanel({ type, onSelectAdvice }) {
  const { showToast } = useToast();
  const [advices, setAdvices] = useState([]);
  const [search, setSearch] = useState('');
  const [billingStatus, setBillingStatus] = useState('All');
  const [patientType, setPatientType] = useState('All');
  const [loading, setLoading] = useState(false);
  const isInvestigation = type === 'investigation';

  const loadAdvices = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        search: search.trim(),
        billing_status: billingStatus,
        patient_type: patientType
      });
      const res = await apiFetch(`/api/billing/${type}-advices?${params.toString()}`);
      if (!res.success) {
        showToast(res.message || 'Could not load billing advice.', 'error');
        return;
      }
      setAdvices(res.advices || []);
    } catch {
      showToast('Could not connect to billing services.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAdvices(); }, [type]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px' }}>
      <form onSubmit={(event) => { event.preventDefault(); loadAdvices(); }} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search patient, UHID, order, OPD, or IPD..." style={{ flex: 1, minWidth: '220px', padding: '6px 8px' }} />
        <select value={billingStatus} onChange={(event) => setBillingStatus(event.target.value)} style={{ padding: '5px 8px' }}>
          <option>All</option><option>Pending Billing</option><option>Partially Billed</option><option>Billed</option>
        </select>
        <select value={patientType} onChange={(event) => setPatientType(event.target.value)} style={{ padding: '5px 8px' }}>
          <option>All</option><option>OPD</option><option>IPD</option>
        </select>
        <button type="submit" disabled={loading} style={{ padding: '5px 12px', background: '#1565c0', color: '#fff', border: 0, borderRadius: '4px', cursor: 'pointer' }}>{loading ? 'Loading...' : 'Search'}</button>
      </form>
      <div style={{ overflow: 'auto', maxHeight: '480px', border: '1px solid #cbd5e1' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
            <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Order</th>
            <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Patient / Encounter</th>
            <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>{isInvestigation ? 'Investigations' : 'Procedures'}</th>
            <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Source</th>
            <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Billing</th>
            <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Action</th>
          </tr></thead>
          <tbody>
            {advices.length === 0 ? <tr><td colSpan={6} style={{ padding: '18px', textAlign: 'center', color: '#64748b' }}>{loading ? 'Loading advice...' : 'No billing advice found.'}</td></tr> : advices.map((advice) => (
              <tr key={advice.id}>
                <td style={{ padding: '6px', border: '1px solid #cbd5e1' }}><strong>{advice.order_number}</strong><br />{advice.order_date || ''}</td>
                <td style={{ padding: '6px', border: '1px solid #cbd5e1' }}>{advice.patient_name}<br /><span style={{ color: '#475569' }}>{advice.uhid} · {advice.ipd_number || advice.opd_number || advice.encounter_type}</span></td>
                <td style={{ padding: '6px', border: '1px solid #cbd5e1' }}>{isInvestigation ? advice.investigation_names : advice.procedure_names}<br /><span style={{ color: '#475569' }}>₹{Number((isInvestigation ? advice.investigation_total_charge : advice.procedure_total_charge) || 0).toFixed(2)}</span></td>
                <td style={{ padding: '6px', border: '1px solid #cbd5e1' }}>{advice.order_source || 'Doctor'}</td>
                <td style={{ padding: '6px', border: '1px solid #cbd5e1' }}>{advice.billing_status}</td>
                <td style={{ padding: '6px', border: '1px solid #cbd5e1' }}>
                  {advice.billing_status !== 'Billed' && <button type="button" onClick={() => onSelectAdvice(advice)} style={{ padding: '4px 10px', background: '#15803d', color: '#fff', border: 0, borderRadius: '3px', cursor: 'pointer' }}>Create Receipt</button>}
                  {advice.billing_status === 'Billed' && <span style={{ color: '#64748b' }}>{advice.linked_bill_number || 'Billed'}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}