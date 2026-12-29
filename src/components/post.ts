/** Sends something to our own server. Always gives back a message people can read. */
export async function post<T = unknown>(url: string, body: unknown, method = "POST"): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const r = await fetch(url, { method, body: body instanceof FormData ? body : JSON.stringify(body) }).catch(() => null);
  const out = await r?.json().catch(() => null);
  return r?.ok ? { ok: true, data: out as T } : { ok: false, error: out?.error ?? (r ? "Something went wrong on our side. Try again in a minute." : "You seem to be offline. Try again when you are connected.") };
}
