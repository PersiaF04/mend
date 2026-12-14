// TODO: credentials + CSRF when lane P's session cookie lands

/** Send the browser to the sign-in page (full navigation, not a router push). */
export function redirectToSignIn(): void {
  window.location.assign("/sign-in");
}

/**
 * GET a JSON API resource. A 401 means the session is gone: redirect to
 * sign-in and return a promise that never resolves so callers don't render
 * an error flash while the page navigates away.
 */
export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (res.status === 401) {
    redirectToSignIn();
    return new Promise<T>(() => {});
  }
  if (!res.ok) throw new Error(`GET ${path} failed: HTTP ${res.status}`);
  return (await res.json()) as T;
}
