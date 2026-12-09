import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function LoginPage() {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      showToast('Please enter username and password.', 'warning');
      return;
    }
    setLoading(true);
    try {
      const res = await login(username.trim(), password);
      if (res.success) {
        showToast('Login successful.', 'success');
        navigate('/dashboard');
      } else {
        showToast(res.message || 'Invalid credentials.', 'error');
      }
    } catch {
      showToast('Failed to connect to HIMS server.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 60%, #0369a1 100%)',
        padding: '16px'
      }}
    >
      <form
        onSubmit={handleSubmit}
        style={{
          width: '100%',
          maxWidth: '380px',
          background: '#ffffff',
          borderRadius: '10px',
          padding: '28px',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.35)'
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '20px' }}>
          <i className="fa-solid fa-hospital" style={{ fontSize: '34px', color: '#1565c0' }} />
          <h2 style={{ margin: '8px 0 4px', color: '#0f172a' }}>MGU Hospital HIMS</h2>
          <div style={{ fontSize: '12px', color: '#64748b' }}>Sign in to continue</div>
        </div>

        <div style={{ marginBottom: '14px' }}>
          <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>
            Username
          </label>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Enter username"
            autoFocus
            style={{ width: '100%', padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: '5px' }}
          />
        </div>

        <div style={{ marginBottom: '18px' }}>
          <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>
            Password
          </label>
          <div style={{ display: 'flex', gap: '6px' }}>
            <input
              type={showPwd ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              style={{ flex: 1, padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: '5px' }}
            />
            <button
              type="button"
              onClick={() => setShowPwd((v) => !v)}
              style={{
                padding: '0 10px',
                border: '1px solid #cbd5e1',
                borderRadius: '5px',
                background: '#f8fafc',
                cursor: 'pointer'
              }}
              title="Toggle password visibility"
            >
              <i className={`fa-regular ${showPwd ? 'fa-eye' : 'fa-eye-slash'}`} />
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          style={{
            width: '100%',
            padding: '10px',
            background: '#1565c0',
            color: '#fff',
            border: 'none',
            borderRadius: '6px',
            fontWeight: 700,
            cursor: 'pointer'
          }}
        >
          {loading ? 'Signing in...' : 'Sign In'}
        </button>
      </form>
    </div>
  );
}
