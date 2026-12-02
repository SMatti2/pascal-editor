/** Our server's API for one project, reached through the editor's own origin (Tailscale path route). */
export const projectApi = (sceneId: string) => `/api/projects/${encodeURIComponent(sceneId)}`

/**
 * A random v4 UUID. `crypto.randomUUID` needs a secure context and the editor is reached over plain
 * HTTP on the tailnet; `getRandomValues` works on both.
 */
export function uuid(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = ((bytes[6] as number) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] as number) & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** The JSON reply, or the server's own error message when it refused. */
export async function replyOf<T>(response: Response, fallback: string): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as T & { error?: string }
  if (!response.ok) throw new Error(body.error ?? `${fallback} (${response.status})`)
  return body
}

/** GET a fresh JSON reply from our server; throws its refusal. */
export async function getJson<T>(url: string, fallback: string): Promise<T> {
  return replyOf<T>(await fetch(url, { cache: 'no-store' }), fallback)
}

/** POST a JSON body to our server; throws its refusal. */
export async function postJson<T>(url: string, body: unknown, fallback: string): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return replyOf<T>(response, fallback)
}

/** A project image through our server's thumbnail route (192, 384, 768 or 1920 px wide). */
export const thumbnailUrl = (sceneId: string, path: string, width: 192 | 384 | 768 | 1920) =>
  `${projectApi(sceneId)}/thumbnails?${new URLSearchParams({ path, width: String(width) })}`

/** What to show for a failure: its message, or the value itself. */
export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error)
