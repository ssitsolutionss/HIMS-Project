import React, { createContext, useContext, useState, useCallback } from 'react';
import { apiFetch, getStoredUser } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getStoredUser());

  const login = useCallback(async (username, password) => {
    const res = await apiFetch('/api/login', {
      method: 'POST',
      body: { username, password }
    });
    if (res.success && res.user) {
      const nextUser = {
        ...res.user,
        sessionId: res.sessionId || res.user.sessionId || null
      };
      localStorage.setItem('himsUser', JSON.stringify(nextUser));
      setUser(nextUser);
    }
    return res;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/logout', { method: 'POST', body: {} });
    } catch {
      // ignore
    }
    localStorage.removeItem('himsUser');
    setUser(null);
  }, []);

  const hasPermission = useCallback(
    (moduleName) => {
      if (!user) return false;
      if (user.isAdmin) return true;
      const perms = user.permissions;
      if (Array.isArray(perms)) return perms.includes(moduleName);
      if (perms && typeof perms === 'object') return Boolean(perms[moduleName]);
      return true;
    },
    [user]
  );

  return (
    <AuthContext.Provider value={{ user, setUser, login, logout, hasPermission }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
