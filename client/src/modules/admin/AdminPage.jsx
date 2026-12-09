import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import WindowFrame from '../../components/WindowFrame';

export default function AdminPage() {
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);

  useEffect(() => {
    apiFetch('/api/admin/users').then((res) => {
      if (res.success) setUsers(res.users || res.data || []);
    });
  }, []);

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <strong><i className="fa-solid fa-user-shield" /> Admin Management</strong>
        <button type="button" onClick={() => navigate('/dashboard')} style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}>
          <i className="fa-solid fa-xmark" /> Close
        </button>
      </div>
      <div className="hims-workspace">
        <WindowFrame title="Hospital Users & Role Management" iconClass="fa-solid fa-user-shield">
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
            <thead>
              <tr style={{ background: '#e2e8f0', textAlign: 'left' }}>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Username</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Role</th>
                <th style={{ padding: '5px', border: '1px solid #cbd5e1' }}>Location</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id || u.username}>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1', fontWeight: 700 }}>{u.username}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{u.authentication || u.role || '-'}</td>
                  <td style={{ padding: '5px', border: '1px solid #cbd5e1' }}>{u.user_loc || 'Location 1'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </WindowFrame>
      </div>
      <div className="hims-statusbar"><span>Admin Module — React</span><span>MGU Hospital HIMS</span></div>
    </div>
  );
}
