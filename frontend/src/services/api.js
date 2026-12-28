/**
 * Thin API client attaching Bearer token and parsing JSON responses consistently.
 */

const api = {
  async request(endpoint, { method = 'GET', body, authRequired = true } = {}) {
    const headers = {};
    if (authRequired && auth.token) {
      headers.Authorization = `Bearer ${auth.token}`;
    }

    let payload = body;
    if (body !== undefined && !(body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }

    const res = await fetch(endpoint, { method, headers, body: payload });
    const data = await res.json().catch(() => ({ success: false, error: 'Unexpected server response.' }));
    return { ok: res.ok, status: res.status, data };
  }
};
