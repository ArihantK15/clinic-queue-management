import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('token')));

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
  }, []);

  // restore the session on page load
  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    api('/auth/me', { token })
      .then((r) => setUser(r.data))
      .catch(logout)
      .finally(() => setLoading(false));
  }, [token, logout]);

  const finish = ({ token: t, user: u }) => {
    localStorage.setItem('token', t);
    setUser(u);
    setToken(t);
  };

  const value = useMemo(
    () => ({
      token,
      user,
      loading,
      logout,
      setUser,
      login: async (email, password) => finish((await api('/auth/login', { method: 'POST', body: { email, password } })).data),
      register: async (body) => finish((await api('/auth/register', { method: 'POST', body })).data),
      /** authenticated API call; a 401 anywhere signs the user out */
      call: (path, opts) =>
        api(path, { ...opts, token }).catch((e) => {
          if (e.status === 401) logout();
          throw e;
        }),
    }),
    [token, user, loading, logout],
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
