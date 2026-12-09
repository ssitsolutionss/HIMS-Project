import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';
import IpdWorkflowPanel from './IpdWorkflowPanel';

export default function IpdPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [tab, setTab] = useState('admissions');
  const [admissions, setAdmissions] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [bulkDeptId, setBulkDeptId] = useState('');
  const [bulkUnit, setBulkUnit] = useState('Unit-1');
  const [bulkLimit, setBulkLimit] = useState(5);
  const [eligibleRows, setEligibleRows] = useState([]);

  const loadAdmissions = async () => {
    const res = await apiFetch('/api/ipd/patients');
    if (res.success) setAdmissions(res.admissions || res.data || []);
  };

  useEffect(() => {
    loadAdmissions();
    apiFetch('/api/departments').then((res) => {
      if (res.success) {
        const list = res.departments || res.data || [];
        setDepartments(list);
        if (list.length > 0) setBulkDeptId(String(list[0].id));
      }
    });
  }, []);

  const fetchEligibleTodayOpd = async () => {
    if (!bulkDeptId) return;
    const dept = departments.find((d) => String(d.id) === String(bulkDeptId));
    const [mRes, fRes] = await Promise.all([
      apiFetch(`/api/ipd/bulk/eligible_opd_patients?department_id=${bulkDeptId}&unit=${encodeURIComponent(bulkUnit)}&gender=Male&limit=${bulkLimit}`),
      apiFetch(`/api/ipd/bulk/eligible_opd_patients?department_id=${bulkDeptId}&unit=${encodeURIComponent(bulkUnit)}&gender=Female&limit=${bulkLimit}`)
    ]);
    const combined = [...(mRes.data || []), ...(fRes.data || [])].map((p, idx) => ({
      sno: idx + 1,
      patient_name: p.patient_name,
      uhid: p.uhid,
      opd_number: p.opd_number,
      opd_visit_date: p.visit_date,
      age: p.age,
      gender: p.gender,
      dept_id: bulkDeptId,
      dept_name: dept?.name || p.department_name || '',
      unit: p.unit || bulkUnit,
      doctor_id: p.doctor_id || 1,
      selected: true
    }));
    setEligibleRows(combined);
    if (combined.length === 0) {
      showToast("No eligible today's simulated OPD patients found.", 'warning');
    } else {
      const createRes = await apiFetch('/api/ipd/bulk_job/create', { method: 'POST', body: { items: combined } });
      if (createRes.success) showToast(`Queued ${combined.length} eligible today OPD patients.`, 'success');
      else showToast(createRes.message || 'Queue validation rejected.', 'error');
    }
  };

  const runIpdBulk = async () => {
    const res = await apiFetch('/api/ipd/bulk_job/run', { method: 'POST' });
    if (res.success) showToast('IPD Bulk Admission started.', 'success');
    else showToast(res.message || 'Could not start IPD job.', 'error');
  };

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setTab('admissions')} style={{ padding: '4px 12px', background: tab === 'admissions' ? '#1565c0' : '#e2e8f0', color: tab === 'admissions' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
            Current Admissions ({admissions.length})
          </button>
          <button type="button" onClick={() => setTab('admit')}>New Admission</button>
          <button type="button" onClick={() => setTab('advice')}>Admission Advice</button>
          <button type="button" onClick={() => setTab('edit')}>Edit Admission</button>
          <button type="button" onClick={() => setTab('transfer')}>Transfer</button>
          <button type="button" onClick={() => setTab('discharge')}>Discharge</button>
          <button type="button" onClick={() => setTab('bulk')} style={{ padding: '4px 12px', background: tab === 'bulk' ? '#1565c0' : '#e2e8f0', color: tab === 'bulk' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
            IPD Bulk Simulation
          </button>
        </div>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>

      <div className="hims-workspace">
        {['admit', 'advice', 'edit', 'transfer', 'discharge'].includes(tab) ? (
          <IpdWorkflowPanel mode={tab} departments={departments} onRefresh={loadAdmissions} onSelectTab={setTab} />
        ) : tab === 'admissions' ? (
          <WindowFrame title="Current IPD Admissions" iconClass="fa-solid fa-bed-pulse">
            <div style={{ maxHeight: '480px', overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                    <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>IPD No.</th>
                    <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>UHID</th>
                    <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Patient Name</th>
                    <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Ward / Bed</th>
                    <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {admissions.map((a) => (
                    <tr key={a.ipd_number}>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1', fontWeight: 700 }}>{a.ipd_number}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{a.uhid}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{a.patient_name || '-'}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{a.ward} / {a.bed_number}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{a.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </WindowFrame>
        ) : (
          <WindowFrame title="IPD Bulk Simulation (Today's Eligible OPD Patients Only)" iconClass="fa-solid fa-users-viewfinder">
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px', fontSize: '12px' }}>
              <select value={bulkDeptId} onChange={(e) => setBulkDeptId(e.target.value)} style={{ padding: '5px 8px' }}>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <input value={bulkUnit} onChange={(e) => setBulkUnit(e.target.value)} style={{ width: '90px', padding: '5px 8px' }} />
              <label>Limit/Gender: <input type="number" min="1" value={bulkLimit} onChange={(e) => setBulkLimit(e.target.value)} style={{ width: '60px', padding: '4px' }} /></label>
              <button type="button" onClick={fetchEligibleTodayOpd} style={{ padding: '5px 14px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
                Create Data (Today's OPD)
              </button>
              <button type="button" onClick={runIpdBulk} style={{ padding: '5px 14px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
                RUN IPD Admission
              </button>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <thead>
                <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>S.No.</th>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Patient</th>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>UHID</th>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Today OPD No.</th>
                  <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Dept &amp; Unit</th>
                </tr>
              </thead>
              <tbody>
                {eligibleRows.map((r) => (
                  <tr key={r.opd_number}>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.sno}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.patient_name}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.uhid}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1', fontWeight: 700 }}>{r.opd_number}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.dept_name} - {r.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </WindowFrame>
        )}
      </div>

      <div className="hims-statusbar">
        <span>IPD Module — React</span>
        <span>MGU Hospital HIMS</span>
      </div>
    </div>
  );
}
