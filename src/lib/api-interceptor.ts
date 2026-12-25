"use client";

if (typeof window !== 'undefined') {
  const originalFetch = window.fetch;

  window.fetch = async function (...args) {
    const [resource, configInit] = args;
    let config = configInit;

    // Only intercept requests to our backend API
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || '/api';
    const isApiRequest =
      typeof resource === 'string' &&
      (resource.startsWith(apiUrl) ||
        (apiUrl.startsWith('/') &&
          resource.startsWith(`${window.location.origin}${apiUrl}`)));

    if (isApiRequest) {
      config = config || {};
      config.credentials = config.credentials || 'include';
    }

    return originalFetch(resource, config);
  };
}
