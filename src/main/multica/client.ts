import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { z } from 'zod'
import { net } from 'electron'
import type { MulticaConnection, MulticaItem } from '../../shared/multica/bot-contract'

export const item = lazyZodSchema(() => z.object({ id: z.uuid(), name: z.string() }))
export const agentRecord = lazyZodSchema(() =>
  item.extend({ workspace_id: z.uuid(), archived_at: z.string().nullish() })
)
export type MulticaAuth = MulticaConnection & { token: string }

export function multicaOrigin(input: string): string {
  const url = new URL(input)
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'Enter the HTTPS origin of your Multica server (HTTP is supported on localhost).'
    )
  }
  return url.origin
}

export class MulticaHttpError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

export async function multicaRequest(
  auth: Pick<MulticaAuth, 'origin' | 'token'>,
  path: string,
  workspace?: string,
  method = 'GET',
  body?: Record<string, string | number>
): Promise<unknown> {
  const headers = new Headers({ Authorization: `Bearer ${auth.token}`, Accept: 'application/json' })
  if (workspace) {
    headers.set('X-Workspace-ID', z.uuid().parse(workspace))
  }
  if (body) {
    headers.set('Content-Type', 'application/json')
  }
  const response = await net.fetch(`${auth.origin}/api/${path}`, {
    method,
    headers,
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.timeout(20000),
    body: body ? JSON.stringify(body) : undefined
  })
  if (!response.ok) {
    const error = z.object({ error: z.string() }).safeParse(await response.json().catch(() => null))
    throw new MulticaHttpError(
      response.status,
      error.success ? error.data.error : `Multica HTTP ${response.status}`
    )
  }
  const text = await response.text()
  return text ? JSON.parse(text) : null
}

export async function workspaces(auth: MulticaAuth): Promise<(MulticaItem & { slug: string })[]> {
  return item
    .extend({ slug: z.string().min(1) })
    .array()
    .parse(await multicaRequest(auth, 'workspaces'))
}

export async function agents(auth: MulticaAuth, workspace: string): Promise<MulticaItem[]> {
  return agentRecord
    .array()
    .parse(await multicaRequest(auth, 'agents', workspace))
    .filter((row) => row.workspace_id === workspace && !row.archived_at)
    .map(({ id, name }) => ({ id, name }))
}
