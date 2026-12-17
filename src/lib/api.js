const TOKEN_STORAGE_KEY = 'prepsquad_member_tokens_v1';

export class ApiError extends Error {
  constructor(message, status, code = null, data = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export function getStoredTokens() {
  try {
    const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function getMemberToken(memberId) {
  const tokens = getStoredTokens();
  return tokens[memberId] || '';
}

export function setMemberToken(memberId, token) {
  const tokens = getStoredTokens();
  if (token) {
    tokens[memberId] = token;
  } else {
    delete tokens[memberId];
  }
  localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(tokens));
}

async function request(url, { method = 'GET', body, memberId } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (memberId) {
    const token = getMemberToken(memberId);
    if (token) {
      headers['x-member-token'] = token;
    }
  }

  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (payload?.code === 'PIN_REQUIRED' && memberId) {
      setMemberToken(memberId, '');
    }
    throw new ApiError(
      payload?.error || `Request failed (${res.status})`,
      res.status,
      payload?.code || null,
      payload
    );
  }
  return payload;
}

export const api = {
  bootstrap(date, today) {
    const params = new URLSearchParams({ date, today });
    return request(`/api/bootstrap?${params.toString()}`);
  },

  verifyPin(memberId, pin) {
    return request(`/api/members/${memberId}/verify-pin`, {
      method: 'POST',
      body: { pin },
    });
  },

  updateMember(memberId, data) {
    return request(`/api/members/${memberId}`, {
      method: 'PATCH',
      body: data,
      memberId,
    });
  },

  sendTestReminder(memberId) {
    return request(`/api/members/${memberId}/test-reminder`, {
      method: 'POST',
      memberId,
    });
  },

  updateSettings(data) {
    return request('/api/settings', {
      method: 'PATCH',
      body: data,
    });
  },

  saveDailyLog(memberId, date, today, patch) {
    return request(`/api/logs/${memberId}/${date}?today=${encodeURIComponent(today)}`, {
      method: 'PUT',
      body: patch,
      memberId,
    });
  },

  listDsa(params = {}) {
    const qs = new URLSearchParams(params);
    return request(`/api/dsa?${qs.toString()}`);
  },

  addDsaEntry(data) {
    return request('/api/dsa', {
      method: 'POST',
      body: data,
      memberId: data.memberId,
    });
  },

  deleteDsaEntry(id, memberId) {
    return request(`/api/dsa/${id}`, {
      method: 'DELETE',
      memberId,
    });
  },

  listJobs(params = {}) {
    const qs = new URLSearchParams(params);
    return request(`/api/jobs?${qs.toString()}`);
  },

  addJobEntry(data) {
    return request('/api/jobs', {
      method: 'POST',
      body: data,
      memberId: data.memberId,
    });
  },

  updateJobEntry(id, memberId, data) {
    return request(`/api/jobs/${id}`, {
      method: 'PATCH',
      body: data,
      memberId,
    });
  },

  deleteJobEntry(id, memberId) {
    return request(`/api/jobs/${id}`, {
      method: 'DELETE',
      memberId,
    });
  },

  listProjects(params = {}) {
    const qs = new URLSearchParams(params);
    return request(`/api/projects?${qs.toString()}`);
  },

  addProject(data) {
    return request('/api/projects', {
      method: 'POST',
      body: data,
      memberId: data.memberId,
    });
  },

  updateProject(id, memberId, data) {
    return request(`/api/projects/${id}`, {
      method: 'PATCH',
      body: data,
      memberId,
    });
  },

  deleteProject(id, memberId) {
    return request(`/api/projects/${id}`, {
      method: 'DELETE',
      memberId,
    });
  },
};
