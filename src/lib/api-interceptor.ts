"use client";

if (typeof window !== 'undefined') {
  const originalFetch = window.fetch;

  window.fetch = async function (...args) {
    let [resource, config] = args;

    // Only intercept requests to our backend API
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || '/api';
    const isApiRequest =
      typeof resource === 'string' &&
      (resource.startsWith(apiUrl) ||
        (apiUrl.startsWith('/') &&
          resource.startsWith(`${window.location.origin}${apiUrl}`)));

    if (isApiRequest) {
      const token = localStorage.getItem('token');

      if (token) {
        config = config || {};
        const headers = new Headers(config.headers || {});
        headers.set('Authorization', `Bearer ${token}`);
        config.headers = headers;
      }
    }

    return originalFetch(resource, config);
  };
}
