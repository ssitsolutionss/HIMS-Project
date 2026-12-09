import React from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLocationScope } from '../context/LocationContext';

const MODULES = [
  { key: 'opd', title: 'OPD', icon: 'fa-solid fa-hospital-user', to: '/opd', color: '#0284c7' },
  { key: 'ipd', title: 'IPD', icon: 'fa-solid fa-bed-pulse', to: '/ipd', color: '#0369a1' },
  { key: 'billing', title: 'Patient Billing', icon: 'fa-solid fa-file-invoice-dollar', to: '/billing', color: '#15803d' },
  { key: 'doctor', title: 'Doctor Desk', icon: 'fa-solid fa-user-doctor', to: '/doctor', color: '#1d4ed8' },
  { key: 'nursing', title: 'Nursing Desk', icon: 'fa-solid fa-user-nurse', to: '/nursing', color: '#0f766e' },
  { key: 'pharmacy', title: 'Pharmacy', icon: 'fa-solid fa-pills', to: '/pharmacy', color: '#7c3aed' },
  { key: 'ot', title: 'OT Module', icon: 'fa-solid fa-scissors', to: '/ot', color: '#b91c1c' },
  { key: 'ris', title: 'Radiology (RIS)', icon: 'fa-solid fa-x-ray', to: '/ris', color: '#475569' },
  { key: 'lis', title: 'Laboratory (LIS)', icon: 'fa-solid fa-vial', to: '/lis', color: '#0e7490' },
  { key: 'emr', title: 'EMR / MRD', icon: 'fa-solid fa-notes-medical', to: '/emr', color: '#334155' },
  { key: 'admin', title: 'Admin', icon: 'fa-solid fa-user-shield', to: '/admin', color: '#b45309' },
  { key: 'mail_helpdesk', title: 'Mail & Helpdesk', icon: 'fa-solid fa-envelope', to: '/mail-helpdesk', color: '#4338ca' }
];

export default function DashboardPage() {
  const { user, logout } = useAuth();
  const { locationFilter, setLocationFilter, canSwitch, label } = useLocationScope();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 700, color: '#0f172a' }}>
          <i className="fa-solid fa-hospital" style={{ color: '#1565c0' }} />
          <span>MGU Hospital — HIMS (React Shell)</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ fontSize: '12px', fontWeight: 700, color: '#1e3a8a' }}>
            Scope: {label}
          </span>
          {canSwitch && (
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              style={{ padding: '3px 8px', border: '1px solid #94a3b8', borderRadius: '4px', fontSize: '12px' }}
            >
              <option value="ALL">ALL LOCATIONS</option>
              <option value="1">L1 – REAL</option>
              <option value="2">L2 – DUMMY</option>
            </select>
          )}
          <span style={{ fontSize: '12px' }}>
            User: <strong>{user?.username || 'Guest'}</strong>
          </span>
          <button
            type="button"
            onClick={handleLogout}
            style={{
              padding: '4px 10px',
              background: '#dc2626',
              color: '#fff',
              border: 'none',
              borderRadius: '4px',
              fontSize: '12px',
              cursor: 'pointer'
            }}
          >
            <i className="fa-solid fa-right-from-bracket" /> Logout
          </button>
        </div>
      </div>

      <div className="hims-workspace">
        <div
          style={{
            maxWidth: '1100px',
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
            gap: '14px'
          }}
        >
          {MODULES.map((m) =>
            m.to ? (
              <Link
                key={m.key}
                to={m.to}
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderTop: `4px solid ${m.color}`,
                  borderRadius: '8px',
                  padding: '18px 16px',
                  textDecoration: 'none',
                  color: '#0f172a',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '10px',
                  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)'
                }}
              >
                <i className={m.icon} style={{ fontSize: '28px', color: m.color }} />
                <span style={{ fontWeight: 700, fontSize: '14px' }}>{m.title}</span>
              </Link>
            ) : (
              <a
                key={m.key}
                href={m.legacyUrl}
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderTop: `4px solid ${m.color}`,
                  borderRadius: '8px',
                  padding: '18px 16px',
                  textDecoration: 'none',
                  color: '#0f172a',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '10px',
                  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)'
                }}
              >
                <i className={m.icon} style={{ fontSize: '28px', color: m.color }} />
                <span style={{ fontWeight: 700, fontSize: '14px' }}>{m.title}</span>
              </a>
            )
          )}
        </div>
      </div>

      <div className="hims-statusbar">
        <span>HIMS React Migration Shell — Phase 2</span>
        <span>Operator: {(user?.username || 'ADMIN').toUpperCase()}</span>
      </div>
    </div>
  );
}
