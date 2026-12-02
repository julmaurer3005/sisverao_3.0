const TOKEN_KEY = 'sisverao_token';

export function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export function clearAuthToken() {
  setAuthToken('');
}

let installed = false;

export function installAuthFetchInterceptor() {
  if (installed || typeof window === 'undefined' || !window.fetch) return;
  installed = true;

  const originalFetch = window.fetch.bind(window);

  window.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : (input?.url || '');
    const isApiCall = url.startsWith('/api/') || url.includes('/api/');

    if (!isApiCall) {
      return originalFetch(input, init);
    }

    const token = getAuthToken();
    const headers = new Headers(init.headers || (typeof input !== 'string' ? input?.headers : undefined) || {});
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    const response = await originalFetch(input, { ...init, headers });

    if (response.status === 401 && !url.includes('/api/auth/login')) {
      clearAuthToken();
      window.dispatchEvent(new CustomEvent('sisverao:unauthorized'));
    }

    return response;
  };
}
