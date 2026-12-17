import { config } from "./config";

function auth(token: string): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function api(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(config.apiUrl + path, {
    ...init,
    headers: { ...(init.headers as Record<string, string>), ...auth(config.apiToken) },
  });
}

export function files(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(config.filesUrl + path, {
    ...init,
    headers: { ...(init.headers as Record<string, string>), ...auth(config.filesToken) },
  });
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
