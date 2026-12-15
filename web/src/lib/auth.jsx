import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await api.auth.me();
      setUser(data.user);
    } catch (error) {
      if (error.status === 401 || error.status === 403) setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = useCallback(async (payload) => {
    const result = await api.auth.login(payload);
    if (result.user) setUser(result.user);
    return result;
  }, []);

  const verify = useCallback(async (payload) => {
    const result = await api.auth.verifyCode(payload);
    setUser(result.user);
    return result;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.auth.logout();
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({ user, setUser, loading, refresh, login, verify, logout }),
    [user, loading, refresh, login, verify, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

export function can(user, permission) {
  if (!user) return false;
  if (user.portal === 'school' && user.role === 'school_owner') return true;
  return Array.isArray(user.permissions) && user.permissions.includes(permission);
}
