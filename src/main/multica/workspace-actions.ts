import { z } from 'zod'
import { account, binding, workspaceBindings, savedChat, setManualUnread } from './bot-store'
import { captureTaskScope } from './transcript-view'
import { multicaRequest } from './client'
import type { MulticaConnection, MulticaCursor } from '../../shared/multica/bot-contract'

export async function activity(connection: MulticaConnection, workspace: string) {
  const auth = await account(connection)
  const [sessions, pending] = await Promise.all([
    multicaRequest(auth, 'chat/sessions', workspace),
    multicaRequest(auth, 'chat/pending-tasks', workspace)
  ])
  const rows = z
    .array(
      z.object({
        id: z.uuid(),
        workspace_id: z.literal(workspace),
        agent_id: z.uuid(),
        has_unread: z.boolean().optional()
      })
    )
    .parse(sessions)
  const { tasks } = z
    .object({ tasks: z.array(z.object({ chat_session_id: z.uuid(), status: z.string() })) })
    .parse(pending)
  const active = new Set(tasks.map((t) => t.chat_session_id))
  const byId = new Map(rows.map((row) => [row.id, row]))
  const bots = await workspaceBindings(connection, workspace)
  return bots.map((bot) => {
    const owned = bot.chats.flatMap((chat) => {
      const row = chat.session && byId.get(chat.session)
      return row && row.agent_id === bot.agent.id ? [row] : []
    })
    return {
      id: bot.id,
      unread: bot.manualUnread || owned.some((r) => r.has_unread),
      working: owned.some((r) => active.has(r.id))
    }
  })
}

export async function setUnread(id: string, unread: boolean) {
  const bot = await binding(id)
  if (!unread) {
    const auth = await account(bot)
    for (const { session } of bot.chats) {
      if (session) {
        await multicaRequest(auth, `chat/sessions/${session}/read`, bot.workspace.id, 'POST', {})
      }
    }
  }
  await setManualUnread(id, unread)
}
export async function markRead(id: string, chatId: string) {
  const bot = await binding(id)
  const chat = savedChat(bot, chatId)
  if (bot.manualUnread) {
    await setManualUnread(id, false)
  }
  if (chat.session) {
    await multicaRequest(
      await account(bot),
      `chat/sessions/${chat.session}/read`,
      bot.workspace.id,
      'POST',
      {}
    )
  }
}

export async function createIssue(id: string, title: string) {
  const bot = await binding(id)
  const row = z
    .object({
      id: z.uuid(),
      workspace_id: z.literal(bot.workspace.id),
      identifier: z.string(),
      title: z.string()
    })
    .parse(
      await multicaRequest(await account(bot), 'issues', bot.workspace.id, 'POST', {
        title,
        status: 'todo'
      })
    )
  return { id: row.id, name: `${row.identifier} · ${row.title}` }
}

export async function commentIssue(id: string, issueId: string, content: string) {
  const bot = await binding(id)
  const auth = await account(bot)
  const path = `issues/${z.uuid().parse(issueId)}`
  z.object({ workspace_id: z.literal(bot.workspace.id) }).parse(
    await multicaRequest(auth, path, bot.workspace.id)
  )
  await binding(id)
  await multicaRequest(auth, `${path}/comments`, bot.workspace.id, 'POST', { content })
}

export async function page(id: string, chatId: string, before?: MulticaCursor) {
  const bot = await binding(id)
  const { session } = savedChat(bot, chatId)
  if (!session) {
    return { messages: [] }
  }
  const remember = captureTaskScope(bot, chatId)
  const query = new URLSearchParams({ limit: '50' })
  if (before) {
    query.set('before_created_at', before.created_at)
    query.set('before_id', before.id)
  }
  const result = z
    .object({
      messages: z.array(
        z.object({
          id: z.uuid(),
          task_id: z.uuid().nullish(),
          failure_reason: z.string().nullish(),
          message_kind: z.string().optional(),
          role: z.string(),
          content: z.string(),
          created_at: z.string().optional()
        })
      ),
      next_cursor: z.object({ created_at: z.string(), id: z.uuid() }).nullish()
    })
    .parse(
      await multicaRequest(
        await account(bot),
        `chat/sessions/${session}/messages/page?${query}`,
        bot.workspace.id
      )
    )
  remember(result.messages.map((row) => row.task_id))
  return { ...result, messages: result.messages.filter((row) => row.id !== bot.greetingMessageId) }
}
