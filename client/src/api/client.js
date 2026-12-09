/**
 * Shared HIMS API fetch wrapper.
 * Automatically attaches auth headers (x-hims-username, x-session-id) and
 * L1/L2 location filter headers matching global_location.js.
 */
export function getStoredUser() {
  try {
    const raw = localStorage.getItem('himsUser');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function getAuthHeaders(extra = {}) {
  const headers = { ...extra };
  const user = getStoredUser();
  if (user) {
    if (user.username) headers['x-hims-username'] = user.username;
    if (user.sessionId || user.session_id) {
      headers['x-session-id'] = user.sessionId || user.session_id;
    }
    if (user.location_filter) {
      headers['x-hims-location-filter'] = user.location_filter;
    }
  }
  return headers;
}

export async function apiFetch(url, options = {}) {
  const headers = getAuthHeaders(options.headers || {});
  const init = {
    credentials: 'include',
    ...options,
    headers
  };

  if (init.body && typeof init.body === 'object' && !(init.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(init.body);
  }

  const resp = await fetch(url, init);
  const data = await resp.json().catch(() => ({
    success: false,
    message: `HTTP ${resp.status}`
  }));

  if (!resp.ok && data.success !== false) {
    data.success = false;
    data.message = data.message || `Request failed (${resp.status})`;
  }
  return data;
}
