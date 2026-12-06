import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { multicaBots as api } from './bot-api'

vi.mock('electron', () => ({
  net: { fetch: (...args: Parameters<typeof fetch>) => fetch(...args) }
}))
const profile = vi.hoisted(() => ({ path: '' }))
vi.mock('../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getPath: () => profile.path })
}))
vi.mock('../../shared/secure-storage/secret-store', () => ({
  getSecretStore: () => ({
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value),
    decryptString: (buffer: Buffer) => buffer.toString()
  })
}))
afterEach(async () => {
  vi.unstubAllGlobals()
  if (profile.path) {
    await rm(profile.path, { recursive: true, force: true })
  }
})
it('keeps same-name agents, concurrent first sends, restored sessions and assignments scoped to their account and workspace', async () => {
  profile.path = await mkdtemp(join(tmpdir(), 'orca-multica-'))
  const origin = 'https://multica.example.com'
  const user = randomUUID()
  const otherUser = randomUUID()
  const spaces = [
    { id: randomUUID(), name: 'Engineering', slug: 'eng' },
    { id: randomUUID(), name: 'Operations', slug: 'ops' }
  ]
  const agents = spaces.map((w) => ({ id: randomUUID(), name: 'Review', workspace_id: w.id }))
  const sessions: { id: string; workspace_id: string; agent_id: string }[] = []
  const sent: string[][] = []
  const issueId = randomUUID()
  let loseSessionReply = false
  let assignments = 0
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname
    const headers = new Headers(init.headers)
    const workspace = headers.get('X-Workspace-ID') ?? ''
    const token = headers.get('Authorization')
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : {}
    if (path === '/api/me') {
      return Response.json({
        id: token === 'Bearer mul_fixture' ? user : otherUser,
        name: 'Member'
      })
    }
    if (path === '/api/workspaces') {
      return Response.json(spaces)
    }
    if (path === '/api/agents') {
      return Response.json(agents.filter((a) => a.workspace_id === workspace))
    }
    if (path === '/api/chat/sessions') {
      if (init.method === 'GET') {
        return Response.json(sessions.filter((row) => row.workspace_id === workspace))
      }
      const session = {
        id: randomUUID(),
        workspace_id: workspace,
        agent_id: body.agent_id,
        title: body.title
      }
      sessions.push(session)
      if (loseSessionReply) {
        loseSessionReply = false
        throw new Error('connection lost after commit')
      }
      return Response.json(session)
    }
    if (path.includes('/messages')) {
      const session = sessions.find(
        (row) => path.includes(row.id) && row.workspace_id === workspace
      )
      if (!session) {
        throw new Error('Wrong session')
      }
      if (init.method === 'POST') {
        sent.push([workspace, session.agent_id, body.content])
      }
      return Response.json([])
    }
    if (path === `/api/issues/${issueId}`) {
      if (init.method === 'PUT') {
        assignments++
        expect(body.assignee_id).toBe(agents[0].id)
      }
      return Response.json({
        workspace_id: spaces[0].id,
        run_outcome: { status: 'queued', reason_code: '' }
      })
    }
    throw new Error('Unexpected endpoint')
  })
  const dir = await api.connect(origin, 'mul_fixture')
  const auth = dir.connection!
  const [a, b] = await Promise.all(
    agents.map((agent, index) => api.bind(auth, spaces[index].id, agent.id, ''))
  )
  expect(a.id).not.toBe(b.id)
  expect(sessions).toHaveLength(0)
  await expect(api.bind(auth, spaces[1].id, agents[0].id, '')).rejects.toThrow(
    'no longer available'
  )
  await Promise.all([
    api.send(a.id, a.id, 'one', randomUUID()),
    api.send(a.id, a.id, 'two', randomUUID()),
    api.send(b.id, b.id, 'three', randomUUID())
  ])
  expect(sessions).toHaveLength(2)
  expect(sent).toEqual(
    expect.arrayContaining([
      [spaces[0].id, agents[0].id, 'one'],
      [spaces[1].id, agents[1].id, 'three']
    ])
  )
  await expect(api.send(b.id, a.id, 'wrong', randomUUID())).rejects.toThrow('does not belong')
  await expect(api.assign(b.id, issueId)).rejects.toThrow()
  expect(assignments).toBe(0)
  expect(await api.assign(a.id, issueId)).toBe('queued')
  expect(assignments).toBe(1)
  vi.resetModules()
  const restored = (await import('./bot-api')).multicaBots
  await restored.send(a.id, a.id, 'resumed', randomUUID())
  expect(sessions).toHaveLength(2)
  const chat = await restored.newChat(a.id)
  await restored.send(a.id, chat.id, 'another conversation', randomUUID())
  expect(sessions).toHaveLength(3)
  await restored.connect(origin, 'mul_other')
  expect((await restored.directory()).bots).toEqual([])
  await expect(restored.messages(a.id, a.id)).rejects.toThrow('unavailable')
  await restored.connect(origin, 'mul_fixture')
  expect((await restored.chats(a.id)).map((c) => c.id)).toEqual([a.id, chat.id])
  const more = await restored.newChat(a.id)
  const submission = randomUUID()
  loseSessionReply = true
  const count = sessions.length
  await expect(restored.send(a.id, more.id, 'recover session', submission)).rejects.toThrow(
    'connection lost'
  )
  await restored.send(a.id, more.id, 'recover session', submission)
  expect(sessions.length).toBe(count + 1)
})
