import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';

export default function BillingUtilityModal({ open, onClose }) {
  const { showToast } = useToast();
  const [taxes, setTaxes] = useState([]);
  const [tariffs, setTariffs] = useState([]);
  const [taxEdits, setTaxEdits] = useState({});
  const [newTariff, setNewTariff] = useState({
    charge_category: 'Room',
    service_code: '',
    service_name: '',
    default_rate: '',
    tax_rate: '0'
  });

  const loadConfig = async () => {
    const res = await apiFetch('/api/billing/final-bills/config');
    if (!res.success) {
      showToast(res.message || 'Unable to load Billing configuration.', 'error');
      return;
    }
    setTaxes(res.tax_configs || []);
    setTariffs((res.tariffs || []).filter((t) => Number(t.is_active) === 1));
    const map = {};
    (res.tax_configs || []).forEach((t) => {
      map[t.charge_category] = { tax_name: t.tax_name || '', gst_rate: t.gst_rate ?? 0 };
    });
    setTaxEdits(map);
  };

  useEffect(() => {
    if (open) loadConfig();
  }, [open]);

  if (!open) return null;

  const saveTax = async (category) => {
    const edit = taxEdits[category] || {};
    const res = await apiFetch(`/api/billing/final-bills/config/tax/${encodeURIComponent(category)}`, {
      method: 'PUT',
      body: { gst_rate: parseFloat(edit.gst_rate || 0), tax_name: (edit.tax_name || '').trim() }
    });
    if (!res.success) {
      showToast(res.message || 'Failed to update tax rule.', 'error');
      return;
    }
    showToast(res.message || 'Tax rule updated.', 'success');
    loadConfig();
  };

  const saveTariff = async () => {
    const res = await apiFetch('/api/billing/final-bills/config/tariff', {
      method: 'POST',
      body: {
        ...newTariff,
        default_rate: parseFloat(newTariff.default_rate || 0),
        tax_rate: parseFloat(newTariff.tax_rate || 0)
      }
    });
    if (!res.success) {
      showToast(res.message || 'Could not save tariff.', 'error');
      return;
    }
    showToast('Tariff saved cleanly.', 'success');
    setNewTariff({ charge_category: 'Room', service_code: '', service_name: '', default_rate: '', tax_rate: '0' });
    loadConfig();
  };

  const deactivateTariff = async (id) => {
    const res = await apiFetch(`/api/billing/final-bills/config/tariff/${id}`, { method: 'DELETE' });
    if (!res.success) {
      showToast(res.message || 'Could not deactivate tariff.', 'error');
      return;
    }
    showToast('Tariff deactivated.', 'info');
    loadConfig();
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 10003, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ background: '#fff', width: '94%', maxWidth: '900px', maxHeight: '88vh', borderRadius: '6px', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ padding: '10px 16px', background: '#0f172a', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 700, fontSize: '13.5px' }}>
            <i className="fa-solid fa-sliders" /> Billing GST / Tax Rules &amp; Hospital Tariffs
          </span>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: '#fff', fontSize: '16px', cursor: 'pointer' }}>
            <i className="fa-solid fa-xmark" />
          </button>
        </div>

        <div style={{ padding: '14px 16px', overflowY: 'auto', flex: 1, fontSize: '12px' }}>
          <h4 style={{ margin: '0 0 8px', color: '#1e3a8a' }}>1. Category GST / Tax Configuration</h4>
          <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '16px' }}>
            <thead>
              <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Category</th>
                <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Tax Label</th>
                <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>GST %</th>
                <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {taxes.map((t) => {
                const ed = taxEdits[t.charge_category] || { tax_name: t.tax_name, gst_rate: t.gst_rate };
                return (
                  <tr key={t.charge_category}>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1', fontWeight: 700 }}>{t.charge_category}</td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>
                      <input
                        value={ed.tax_name}
                        onChange={(e) => setTaxEdits({ ...taxEdits, [t.charge_category]: { ...ed, tax_name: e.target.value } })}
                        style={{ width: '100%', padding: '3px 6px' }}
                      />
                    </td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>
                      <input
                        type="number"
                        step="0.5"
                        value={ed.gst_rate}
                        onChange={(e) => setTaxEdits({ ...taxEdits, [t.charge_category]: { ...ed, gst_rate: e.target.value } })}
                        style={{ width: '70px', padding: '3px 6px' }}
                      />
                    </td>
                    <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>
                      <button type="button" onClick={() => saveTax(t.charge_category)} style={{ padding: '3px 10px', background: '#1565c0', color: '#fff', border: 'none', borderRadius: '3px', cursor: 'pointer' }}>
                        Save
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <h4 style={{ margin: '0 0 8px', color: '#1e3a8a' }}>2. Hospital Tariffs</h4>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '10px', background: '#f8fafc', padding: '8px', border: '1px solid #cbd5e1' }}>
            <select value={newTariff.charge_category} onChange={(e) => setNewTariff({ ...newTariff, charge_category: e.target.value })}>
              <option>Room</option><option>Consultation</option><option>Nursing</option><option>OT</option><option>Procedure</option><option>Other</option>
            </select>
            <input placeholder="Code" value={newTariff.service_code} onChange={(e) => setNewTariff({ ...newTariff, service_code: e.target.value })} style={{ width: '110px' }} />
            <input placeholder="Service Name" value={newTariff.service_name} onChange={(e) => setNewTariff({ ...newTariff, service_name: e.target.value })} style={{ flex: 1 }} />
            <input type="number" placeholder="Rate ₹" value={newTariff.default_rate} onChange={(e) => setNewTariff({ ...newTariff, default_rate: e.target.value })} style={{ width: '85px' }} />
            <input type="number" placeholder="GST %" value={newTariff.tax_rate} onChange={(e) => setNewTariff({ ...newTariff, tax_rate: e.target.value })} style={{ width: '65px' }} />
            <button type="button" onClick={saveTariff} style={{ padding: '4px 10px', background: '#15803d', color: '#fff', border: 'none', borderRadius: '3px', cursor: 'pointer' }}>
              Save Tariff
            </button>
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Category</th>
                <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Code</th>
                <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Service</th>
                <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Rate</th>
                <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>GST %</th>
                <th style={{ padding: '6px', border: '1px solid #cbd5e1' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {tariffs.map((t) => (
                <tr key={t.id}>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{t.charge_category}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{t.service_code}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{t.service_name}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>₹{Number(t.default_rate || 0).toFixed(2)}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{Number(t.tax_rate || 0)}%</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>
                    <button type="button" onClick={() => deactivateTariff(t.id)} style={{ color: '#b91c1c', background: 'none', border: '1px solid #fca5a5', borderRadius: '3px', cursor: 'pointer' }}>
                      Deactivate
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
