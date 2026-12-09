import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import WindowFrame from '../../components/WindowFrame';
import OpdWorkflowPanel from './OpdWorkflowPanel';

export default function OpdPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [tab, setTab] = useState('register');
  const [departments, setDepartments] = useState([]);
  const [form, setForm] = useState({
    patient_name: '',
    age: '',
    gender: 'Male',
    guardian_name: '',
    phone: '',
    address: '',
    department_id: '',
    unit: 'Unit-1',
    registration_fee: '10',
    payment_mode: 'Cash'
  });

  // Bulk Entry state
  const [bulkDeptId, setBulkDeptId] = useState('');
  const [bulkUnit, setBulkUnit] = useState('Unit-1');
  const [newMale, setNewMale] = useState(2);
  const [newFemale, setNewFemale] = useState(2);
  const [queue, setQueue] = useState([]);
  const [jobId, setJobId] = useState(null);
  const [jobStatus, setJobStatus] = useState('Ready');

  useEffect(() => {
    apiFetch('/api/departments').then((res) => {
      if (res.success) {
        const list = res.departments || res.data || [];
        setDepartments(list);
        if (list.length > 0) {
          setForm((f) => ({ ...f, department_id: String(list[0].id) }));
          setBulkDeptId(String(list[0].id));
        }
      }
    });
  }, []);

  const handleRegister = async (e) => {
    e.preventDefault();
    if (!form.patient_name.trim() || !form.age || !form.department_id) {
      showToast('Patient name, age, and department are required.', 'warning');
      return;
    }
    const res = await apiFetch('/api/register_visit', { method: 'POST', body: form });
    if (!res.success) {
      showToast(res.message || res.error || 'OPD registration failed.', 'error');
      return;
    }
    showToast(`Registered OPD: ${res.opd_number || ''} (UHID: ${res.uhid || ''})`, 'success');
    setForm((f) => ({ ...f, patient_name: '', age: '', guardian_name: '', phone: '', address: '' }));
  };

  const generateBulkQueue = async () => {
    if (!bulkDeptId) return;
    const dept = departments.find((d) => String(d.id) === String(bulkDeptId));
    const confRes = await apiFetch(`/api/opd/bulk/config?department_id=${bulkDeptId}&unit=${encodeURIComponent(bulkUnit)}`);
    const invName = confRes.investigation || confRes.data?.investigation_name || 'Complete Blood Count (CBC)';
    const invCode = confRes.data?.inv_test_code || 'LAB-CBC';
    const invAmt = confRes.amount || confRes.data?.inv_amount || 350;

    const rows = [];
    let sno = 1;
    for (const [cnt, gender] of [[Number(newMale || 0), 'Male'], [Number(newFemale || 0), 'Female']]) {
      if (cnt <= 0) continue;
      const pRes = await apiFetch(`/api/bulk/available_excel_patients?gender=${gender}&limit=${cnt}`);
      if (pRes.success && Array.isArray(pRes.data)) {
        pRes.data.forEach((p) => {
          rows.push({
            sno: sno++,
            patient_name: p.patient_name,
            age: p.age,
            gender: p.gender,
            guardian_name: p.guardian_name || '',
            guardian_relation: p.guardian_relation || '',
            address: p.address || '',
            city: p.city || 'Bhopal',
            state: p.state || 'MADHYA PRADESH',
            mobile: p.phone || '',
            dept_id: bulkDeptId,
            dept_name: dept?.name || 'General Medicine',
            unit: bulkUnit,
            visit_type: 'NEW',
            excel_id: p.id || null,
            excel_sno: p.source_excel_sno || null,
            investigation: invName,
            inv_test_code: invCode,
            inv_amount: invAmt,
            inv_enabled: true,
            selected: true,
            status: 'Pending'
          });
        });
      }
    }

    if (rows.length === 0) {
      showToast('No patients generated.', 'warning');
      return;
    }

    const createRes = await apiFetch('/api/opd/bulk_job/create', { method: 'POST', body: { items: rows } });
    if (!createRes.success) {
      showToast(createRes.message || 'Failed to persist queue.', 'error');
      return;
    }
    setJobId(createRes.job_id);
    setQueue(rows);
    setJobStatus('Ready');
    showToast(`Generated ${rows.length} OPD queue rows.`, 'success');
  };

  const toggleRowInv = async (sno, checked) => {
    setQueue((prev) => prev.map((r) => (r.sno === sno ? { ...r, inv_enabled: checked } : r)));
    await apiFetch('/api/opd/bulk_job/update_item_selection', {
      method: 'POST',
      body: { job_id: jobId, sno, inv_enabled: checked }
    });
  };

  const runBulk = async () => {
    const res = await apiFetch('/api/opd/bulk_job/run', { method: 'POST' });
    if (res.success) {
      setJobStatus('Running');
      showToast('OPD Bulk Automation started.', 'success');
    } else {
      showToast(res.message || 'Could not start job.', 'error');
    }
  };

  const stopBulk = async () => {
    await apiFetch('/api/opd/bulk_job/stop', { method: 'POST' });
    setJobStatus('Stopped');
    showToast('OPD Bulk Automation stopped.', 'info');
  };

  const resetBulk = async () => {
    const res = await apiFetch('/api/opd/bulk_job/reset', { method: 'POST' });
    if (!res.success) {
      showToast(res.message || 'Stop running job before reset.', 'warning');
      return;
    }
    setQueue([]);
    setJobId(null);
    setJobStatus('Ready');
  };

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setTab('register')} style={{ padding: '4px 12px', background: tab === 'register' ? '#1565c0' : '#e2e8f0', color: tab === 'register' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
            OPD Registration
          </button>
          <button type="button" onClick={() => setTab('bulk')} style={{ padding: '4px 12px', background: tab === 'bulk' ? '#1565c0' : '#e2e8f0', color: tab === 'bulk' ? '#fff' : '#0f172a', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}>
            OPD Bulk Automation
          </button>
          <button type="button" onClick={() => setTab('revisit')}>Revisit</button>
          <button type="button" onClick={() => setTab('edit')}>Edit Patient</button>
          <button type="button" onClick={() => setTab('death')}>Death Registration</button>
          <button type="button" onClick={() => setTab('search')}>Visit Search</button>
          <button type="button" onClick={() => setTab('reports')}>Reports</button>
        </div>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>

      <div className="hims-workspace">
        {tab === 'register' ? (
          <WindowFrame title="Out Patient Registration" iconClass="fa-solid fa-hospital-user" maxWidth="880px">
            <form onSubmit={handleRegister} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '12px' }}>
              <input placeholder="Patient Name *" value={form.patient_name} onChange={(e) => setForm({ ...form, patient_name: e.target.value })} style={{ padding: '6px 8px' }} />
              <div style={{ display: 'flex', gap: '6px' }}>
                <input type="number" placeholder="Age *" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} style={{ width: '90px', padding: '6px 8px' }} />
                <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} style={{ flex: 1, padding: '6px 8px' }}>
                  <option>Male</option><option>Female</option><option>Other</option>
                </select>
              </div>
              <input placeholder="Guardian Name (S/O, W/O, D/O)" value={form.guardian_name} onChange={(e) => setForm({ ...form, guardian_name: e.target.value })} style={{ padding: '6px 8px' }} />
              <input placeholder="Mobile Number" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} style={{ padding: '6px 8px' }} />
              <select value={form.department_id} onChange={(e) => setForm({ ...form, department_id: e.target.value })} style={{ padding: '6px 8px' }}>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <input placeholder="Unit" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} style={{ padding: '6px 8px' }} />
              <input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} style={{ gridColumn: 'span 2', padding: '6px 8px' }} />
              <div style={{ gridColumn: 'span 2', display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" style={{ padding: '7px 18px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>
                  Save OPD Registration
                </button>
              </div>
            </form>
          </WindowFrame>
        ) : tab === 'bulk' ? (
          <WindowFrame title="OPD Bulk Entry Automation" iconClass="fa-solid fa-robot">
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px', fontSize: '12px', alignItems: 'center' }}>
              <select value={bulkDeptId} onChange={(e) => setBulkDeptId(e.target.value)} style={{ padding: '5px 8px' }}>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <input value={bulkUnit} onChange={(e) => setBulkUnit(e.target.value)} style={{ width: '90px', padding: '5px 8px' }} />
              <label>New Male: <input type="number" min="0" value={newMale} onChange={(e) => setNewMale(e.target.value)} style={{ width: '60px', padding: '4px' }} /></label>
              <label>New Female: <input type="number" min="0" value={newFemale} onChange={(e) => setNewFemale(e.target.value)} style={{ width: '60px', padding: '4px' }} /></label>
              <button type="button" onClick={generateBulkQueue} style={{ padding: '5px 14px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>
                Create Data
              </button>
              <span style={{ marginLeft: 'auto', fontWeight: 700 }}>Status: {jobStatus}</span>
            </div>

            <div style={{ maxHeight: '340px', overflowY: 'auto', border: '1px solid #cbd5e1', marginBottom: '10px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                <thead>
                  <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>S.No.</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Patient Name</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Age/Sex</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Department &amp; Unit</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Investigation</th>
                    <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {queue.map((r) => (
                    <tr key={r.sno}>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.sno}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.patient_name}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.age} / {r.gender}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{r.dept_name} - {r.unit}</td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                          <input type="checkbox" checked={r.inv_enabled} onChange={(e) => toggleRowInv(r.sno, e.target.checked)} />
                          <span>{r.investigation}</span>
                        </label>
                      </td>
                      <td style={{ padding: '5px', border: '1px solid #cbd5e1', fontWeight: 700 }}>{r.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
              <button type="button" onClick={runBulk} style={{ padding: '6px 20px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>RUN</button>
              <button type="button" onClick={stopBulk} style={{ padding: '6px 20px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>STOP</button>
              <button type="button" onClick={resetBulk} style={{ padding: '6px 20px', background: '#e2e8f0', color: '#0f172a', border: 'none', borderRadius: '4px', fontWeight: 700, cursor: 'pointer' }}>RESET QUEUE</button>
            </div>
          </WindowFrame>
        ) : <OpdWorkflowPanel mode={tab} departments={departments} />}
      </div>

      <div className="hims-statusbar">
        <span>OPD Module — React</span>
        <span>MGU Hospital HIMS</span>
      </div>
    </div>
  );
}
