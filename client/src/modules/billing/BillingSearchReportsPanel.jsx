import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';

const REPORTS = [
  ['daily_billing', '1. Daily Billing Report'],
  ['monthly_billing', '2. Monthly Billing Report'],
  ['opd_billing', '3. OPD Billing Report'],
  ['ipd_billing', '4. IPD Billing Report'],
  ['department_wise', '5. Department-wise Billing'],
  ['investigation_billing', '6. Investigation Billing Report'],
  ['radiology_billing', '7. Radiology Billing Report'],
  ['ot_billing', '8. OT Billing Report'],
  ['pharmacy_billing', '9. Pharmacy Billing Report'],
  ['daily_collection', '10. Daily Collection Report'],
  ['outstanding', '11. Outstanding Report'],
  ['discount', '12. Discount Report'],
  ['refund', '13. Refund Report'],
  ['payment_mode', '14. Payment Mode Report'],
  ['advance_deposit', '15. Advance Deposit Report']
];

export default function BillingSearchReportsPanel({ initialPane = 'search', onOpenBill }) {
  const { showToast } = useToast();
  const [pane, setPane] = useState(initialPane);
  const [bsType, setBsType] = useState('FINAL_BILL');
  const [bsQuery, setBsQuery] = useState('');
  const [bsStatus, setBsStatus] = useState('ALL');
  const [bsDataSource, setBsDataSource] = useState('ALL');
  const [searchRows, setSearchRows] = useState([]);

  const [repType, setRepType] = useState('daily_billing');
  const [repDataSource, setRepDataSource] = useState('ALL');
  const [reportData, setReportData] = useState(null);

  useEffect(() => {
    setPane(initialPane);
  }, [initialPane]);

  const runSearch = async () => {
    const qs = new URLSearchParams({ type: bsType, q: bsQuery, status: bsStatus, data_source: bsDataSource });
    const res = await apiFetch(`/api/billing/search?${qs.toString()}`);
    if (!res.success) {
      showToast(res.message || 'Search failed.', 'error');
      return;
    }
    setSearchRows(res.results || []);
  };

  const runReport = async () => {
    const qs = new URLSearchParams({ report_type: repType, data_source: repDataSource });
    const res = await apiFetch(`/api/billing/reports?${qs.toString()}`);
    if (!res.success) {
      showToast(res.message || 'Report generation failed.', 'error');
      return;
    }
    setReportData(res);
  };

  useEffect(() => {
    if (pane === 'search') runSearch();
    else runReport();
  }, [pane]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px' }}>
      <div style={{ display: 'flex', gap: '8px' }}>
        <button
          type="button"
          onClick={() => setPane('search')}
          style={{
            padding: '5px 12px',
            background: pane === 'search' ? '#1e3a8a' : '#e2e8f0',
            color: pane === 'search' ? '#fff' : '#0f172a',
            border: 'none',
            borderRadius: '4px',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          Bill Search
        </button>
        <button
          type="button"
          onClick={() => setPane('reports')}
          style={{
            padding: '5px 12px',
            background: pane === 'reports' ? '#1e3a8a' : '#e2e8f0',
            color: pane === 'reports' ? '#fff' : '#0f172a',
            border: 'none',
            borderRadius: '4px',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          15 Billing Reports
        </button>
      </div>

      {pane === 'search' ? (
        <>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', background: '#f8fafc', padding: '8px', border: '1px solid #cbd5e1' }}>
            <select value={bsType} onChange={(e) => setBsType(e.target.value)}>
              <option value="FINAL_BILL">Final Bills</option>
              <option value="PROCEDURE">Procedure Receipts</option>
              <option value="INVESTIGATION">Investigation Receipts</option>
              <option value="ADVANCE">Advance Deposits</option>
              <option value="ALL">All Billing Records</option>
            </select>
            <input value={bsQuery} onChange={(e) => setBsQuery(e.target.value)} placeholder="Bill No / UHID / OPD / IPD / Name..." style={{ flex: 1, minWidth: '180px', padding: '4px 6px' }} />
            <select value={bsStatus} onChange={(e) => setBsStatus(e.target.value)}>
              <option value="ALL">All Statuses</option>
              <option value="Draft">Draft</option>
              <option value="Generated">Generated</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Paid">Paid</option>
              <option value="Cancelled">Cancelled</option>
            </select>
            <select value={bsDataSource} onChange={(e) => setBsDataSource(e.target.value)}>
              <option value="ALL">All Sources</option>
              <option value="REAL">Location 1 — Real</option>
              <option value="SIMULATION">Location 2 — Simulation</option>
            </select>
            <button type="button" onClick={runSearch} style={{ padding: '4px 12px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
              Search
            </button>
          </div>
          <div style={{ overflow: 'auto', maxHeight: '420px', border: '1px solid #cbd5e1' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                  <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Type</th>
                  <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Ref No</th>
                  <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>UHID</th>
                  <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Patient</th>
                  <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Net Payable</th>
                  <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Balance</th>
                  <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Status</th>
                  <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {searchRows.length === 0 ? (
                  <tr><td colSpan={8} style={{ textAlign: 'center', padding: '16px', color: '#64748b' }}>No matching records found.</td></tr>
                ) : (
                  searchRows.map((r, idx) => (
                    <tr key={`${r.ref_no}-${idx}`}>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.record_type}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1', fontWeight: 700 }}>{r.ref_no}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.uhid || '-'}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.patient_name || '-'}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right' }}>₹{Number(r.net_payable || 0).toFixed(2)}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1', textAlign: 'right', fontWeight: 700 }}>₹{Number(r.balance_amount || 0).toFixed(2)}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.status}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>
                        {r.record_type === 'FINAL_BILL' && onOpenBill ? (
                          <button type="button" onClick={() => onOpenBill(r.ref_no)} style={{ padding: '2px 8px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '3px', cursor: 'pointer' }}>
                            Open
                          </button>
                        ) : '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', background: '#f8fafc', padding: '8px', border: '1px solid #cbd5e1' }}>
            <select value={repType} onChange={(e) => setRepType(e.target.value)}>
              {REPORTS.map(([val, lbl]) => <option key={val} value={val}>{lbl}</option>)}
            </select>
            <select value={repDataSource} onChange={(e) => setRepDataSource(e.target.value)}>
              <option value="ALL">Combined (Real + Simulation)</option>
              <option value="REAL">Real Hospital Books</option>
              <option value="SIMULATION">Simulation Only</option>
            </select>
            <button type="button" onClick={runReport} style={{ padding: '4px 12px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
              Generate Report
            </button>
          </div>
          <div style={{ overflow: 'auto', maxHeight: '420px', border: '1px solid #cbd5e1' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                  {(reportData?.columns || []).map((c) => (
                    <th key={c} style={{ padding: '6px', border: '1px solid #cbd5e1' }}>{c.replace(/_/g, ' ').toUpperCase()}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {!reportData || (reportData.rows || []).length === 0 ? (
                  <tr><td colSpan={Math.max(1, (reportData?.columns || []).length)} style={{ textAlign: 'center', padding: '16px', color: '#64748b' }}>No records found.</td></tr>
                ) : (
                  reportData.rows.map((r, i) => (
                    <tr key={i}>
                      {reportData.columns.map((c) => (
                        <td key={c} style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r[c] ?? '-'}</td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
