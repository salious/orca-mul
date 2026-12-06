import { sessionFor } from './chat-session'
import { z } from 'zod'
import type { MulticaApi } from '../../shared/multica/bot-contract'
import {
  account,
  addBinding,
  finishGreeting,
  rename,
  refreshAgent,
  binding,
  directory,
  newChat,
  savedChat,
  setAccount,
  unlink
} from './bot-store'
import { agents, agentRecord, item, multicaOrigin, multicaRequest, workspaces } from './client'

import { browserLogin, cancelBrowserLogin } from './browser-login'

import { page, activity, setUnread, markRead, createIssue, commentIssue } from './workspace-actions'

import { taskFrames } from './task-transcript'
import { captureTaskScope, timelineView } from './transcript-view'

const greetings = new Map<string, Promise<void>>()
export const multicaBots: Omit<MulticaApi, 'onChanged' | 'onTimeline'> = {
  taskFrames,
  timelineView,
  page,
  activity,
  setUnread,
  markRead,
  createIssue,
  commentIssue,
  browserLogin,
  cancelLogin: cancelBrowserLogin,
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
  rename,
  async bind(connection, workspaceId, agentId, alias, avatar) {
    const auth = await account(connection)
    const [spaces, available] = await Promise.all([workspaces(auth), agents(auth, workspaceId)])
    const workspace = spaces.find((w) => w.id === workspaceId)
    const agent = available.find((a) => a.id === agentId)
    if (!workspace || !agent) {
      throw new Error('The selected workspace or agent is no longer available.')
    }
    return addBinding(auth, { workspace, agent, name: alias.trim() || agent.name, avatar })
  },
  async greet(id) {
    const active = greetings.get(id)
    if (active) {
      return active
    }
    const pending = (async () => {
      const bot = await binding(id)
      if (!bot.greetingPending) {
        return
      }
      const receipt = await sendMessage(
        id,
        id,
        'Please introduce yourself briefly and explain how you can help.',
        id
      )
      const parsed = z.object({ message_id: z.uuid() }).safeParse(receipt)
      await finishGreeting(id, parsed.success ? parsed.data.message_id : undefined)
    })().finally(() => greetings.delete(id))
    greetings.set(id, pending)
    return pending
  },
  async pending(id, chatId) {
    const bot = await binding(id)
    const { session } = savedChat(bot, chatId)
    if (!session) {
      return null
    }
    const remember = captureTaskScope(bot, chatId)
    const row = z
      .object({ task_id: z.uuid().optional(), status: z.string().optional() })
      .parse(
        await multicaRequest(
          await account(bot),
          `chat/sessions/${session}/pending-task`,
          bot.workspace.id
        )
      )
    remember([row.task_id])
    return row.task_id && row.status ? { id: row.task_id, status: row.status } : null
  },
  async stop(id, chat, task) {
    const bot = await binding(id)
    const head = await multicaBots.pending(id, chat)
    if (head?.id !== task) {
      return
    }
    await multicaRequest(await account(bot), `tasks/${task}/cancel`, bot.workspace.id, 'POST', {})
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
      .array(
        z.object({
          id: z.uuid(),
          role: z.string(),
          content: z.string(),
          created_at: z.string().optional()
        })
      )
      .parse(
        await multicaRequest(
          await account(bot),
          `chat/sessions/${chat.session}/messages`,
          bot.workspace.id
        )
      )
  },
  async send(id, chatId, message, submission) {
    return sendMessage(id, chatId, message, submission)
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
            title: z.string(),
            status_name: z.string().optional(),
            status: z.string().optional(),
            assignee_id: z.string().nullish()
          })
        )
      })
      .parse(
        await multicaRequest(await account(bot), `issues?limit=50&offset=${page}`, bot.workspace.id)
      )
    return rows.issues
      .filter((i) => i.workspace_id === bot.workspace.id)
      .map((i) => ({
        id: i.id,
        name: [
          `${i.identifier} · ${i.title}`,
          i.status_name || i.status,
          i.assignee_id === bot.agent.id ? bot.agent.name : null
        ]
          .filter(Boolean)
          .join(' · ')
      }))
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

async function sendMessage(id: string, chatId: string, message: string, submission: string) {
  const content = z.string().trim().min(1).parse(message)
  const submissionId = z.uuid().parse(submission)
  savedChat(await binding(id), chatId)
  const session = await sessionFor(
    id,
    chatId,
    submission === id ? (await binding(id)).name : content.slice(0, 80)
  )
  const bot = await binding(id)
  const remember = captureTaskScope(bot, chatId)
  const response = await multicaRequest(
    await account(bot),
    `chat/sessions/${session}/messages`,
    bot.workspace.id,
    'POST',
    {
      content,
      submission_id: submissionId
    }
  )
  const receipt = z
    .object({
      queued: z.boolean().optional(),
      message_id: z.uuid().optional(),
      task_id: z.uuid().optional(),
      message_task_id: z.string().optional()
    })
    .safeParse(response)
  const accepted = receipt.success ? receipt.data : {}
  remember([accepted.task_id, accepted.message_task_id])
  return accepted
}
