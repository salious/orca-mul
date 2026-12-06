import { z } from 'zod'
import type { MulticaApi } from '../../shared/multica/bot-contract'
import {
  account,
  addBinding,
  refreshAgent,
  binding,
  directory,
  saveSession,
  newChat,
  savedChat,
  setAccount,
  unlink
} from './bot-store'
import { agents, agentRecord, item, multicaOrigin, multicaRequest, workspaces } from './client'

const sessions = new Map<string, Promise<string>>()
function sessionFor(id: string, chatId: string, title: string): Promise<string> {
  const active = sessions.get(chatId)
  if (active) {
    return active
  }
  const pending = (async () => {
    const bot = await binding(id)
    const chat = savedChat(bot, chatId)
    if (chat.session) {
      return chat.session
    }
    const result = await multicaRequest(
      await account(bot),
      'chat/sessions',
      bot.workspace.id,
      'POST',
      {
        agent_id: bot.agent.id,
        title
      }
    )
    const session = z
      .object({
        id: z.uuid(),
        agent_id: z.literal(bot.agent.id),
        workspace_id: z.literal(bot.workspace.id)
      })
      .parse(result)
    await saveSession(id, chatId, session.id, title)
    return session.id
  })().finally(() => sessions.delete(chatId))
  sessions.set(chatId, pending)
  return pending
}

export const multicaBots: MulticaApi = {
  async directory() {
    return directory()
  },
  async connect(server, value) {
    const origin = multicaOrigin(server)
    const token = value.trim()
    if (!token.startsWith('mul_')) {
      throw new Error('Enter your personal Multica access token.')
    }
    const me = item.parse(await multicaRequest({ origin, token }, 'me'))
    await setAccount({ origin, token, userId: me.id, name: me.name })
    return directory()
  },
  async disconnect() {
    await setAccount(null)
  },
  async workspaces(connection) {
    return workspaces(await account(connection))
  },
  async agents(connection, workspace) {
    return agents(await account(connection), workspace)
  },
  async bind(connection, workspaceId, agentId, alias) {
    const auth = await account(connection)
    const [spaces, available] = await Promise.all([workspaces(auth), agents(auth, workspaceId)])
    const workspace = spaces.find((w) => w.id === workspaceId)
    const agent = available.find((a) => a.id === agentId)
    if (!workspace || !agent) {
      throw new Error('The selected workspace or agent is no longer available.')
    }
    return addBinding(auth, { workspace, agent, name: alias.trim() || agent.name })
  },
  async refresh(id) {
    const bot = await binding(id)
    const row = agentRecord.parse(
      await multicaRequest(await account(bot), `agents/${bot.agent.id}`, bot.workspace.id)
    )
    if (row.id !== bot.agent.id || row.workspace_id !== bot.workspace.id || row.archived_at) {
      throw new Error('This Multica agent is no longer available.')
    }
    if (row.name === bot.agent.name) {
      return { id: bot.id, name: bot.name, workspace: bot.workspace, agent: bot.agent }
    }
    return refreshAgent(id, row.name)
  },
  async unlink(id) {
    await unlink(id)
  },
  newChat,
  async chats(id) {
    return (await binding(id)).chats.map(({ id, name }) => ({ id, name }))
  },
  async issueUrl(id, issueId) {
    const bot = await binding(id)
    return new URL(
      `/${encodeURIComponent(bot.workspace.slug)}/issues/${z.uuid().parse(issueId)}`,
      bot.origin
    ).href
  },
  async messages(id, chatId) {
    const bot = await binding(id)
    const chat = savedChat(bot, chatId)
    if (!chat.session) {
      return []
    }
    return z
      .array(z.object({ id: z.uuid(), role: z.string(), content: z.string() }))
      .parse(
        await multicaRequest(
          await account(bot),
          `chat/sessions/${chat.session}/messages`,
          bot.workspace.id
        )
      )
  },
  async send(id, chatId, message, submission) {
    const content = z.string().trim().min(1).parse(message)
    const submissionId = z.uuid().parse(submission)
    savedChat(await binding(id), chatId)
    const session = await sessionFor(id, chatId, content.slice(0, 80))
    const bot = await binding(id)
    await multicaRequest(
      await account(bot),
      `chat/sessions/${session}/messages`,
      bot.workspace.id,
      'POST',
      {
        content,
        submission_id: submissionId
      }
    )
  },
  async issues(id, offset) {
    const bot = await binding(id)
    const page = z.number().int().nonnegative().parse(offset)
    const rows = z
      .object({
        issues: z.array(
          z.object({
            id: z.uuid(),
            workspace_id: z.uuid(),
            identifier: z.string(),
            title: z.string()
          })
        )
      })
      .parse(
        await multicaRequest(await account(bot), `issues?limit=50&offset=${page}`, bot.workspace.id)
      )
    return rows.issues
      .filter((i) => i.workspace_id === bot.workspace.id)
      .map((i) => ({ id: i.id, name: `${i.identifier} · ${i.title}` }))
  },
  async assign(id, issueId) {
    const bot = await binding(id)
    const issue = z.uuid().parse(issueId)
    const auth = await account(bot)
    z.object({ workspace_id: z.literal(bot.workspace.id) }).parse(
      await multicaRequest(auth, `issues/${issue}`, bot.workspace.id)
    )
    await binding(id)
    const response = z
      .object({
        workspace_id: z.literal(bot.workspace.id),
        run_outcome: z
          .object({
            status: z.string(),
            reason_code: z.string()
          })
          .nullish()
      })
      .parse(
        await multicaRequest(auth, `issues/${issue}`, bot.workspace.id, 'PUT', {
          assignee_type: 'agent',
          assignee_id: bot.agent.id
        })
      )
    return response.run_outcome
      ? [response.run_outcome.status, response.run_outcome.reason_code].filter(Boolean).join(' · ')
      : 'Assignment saved'
  }
}
