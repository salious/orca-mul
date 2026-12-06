import { z } from 'zod'
import { account, binding, savedChat, saveSession, reserveSession } from './bot-store'
import { MulticaHttpError, multicaRequest } from './client'

const sessions = new Map<string, Promise<string>>()
export function sessionFor(id: string, chatId: string, title: string): Promise<string> {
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
    const auth = await account(bot)
    const marker = `Orca · ${chatId}`
    const record = z.object({
      id: z.uuid(),
      workspace_id: z.literal(bot.workspace.id),
      agent_id: z.literal(bot.agent.id)
    })
    let session
    if (chat.reserving) {
      const rows = z
        .array(z.object({ title: z.string() }).passthrough())
        .parse(await multicaRequest(auth, 'chat/sessions', bot.workspace.id))
      const match = rows.find((r) => r.title === marker && record.safeParse(r).success)
      if (!match) {
        throw new Error(
          'Session creation has not been confirmed. Reopen this conversation or start a new one.'
        )
      }
      session = record.parse(match)
    } else {
      await reserveSession(id, chatId)
      try {
        session = record.parse(
          await multicaRequest(auth, 'chat/sessions', bot.workspace.id, 'POST', {
            agent_id: bot.agent.id,
            title: marker
          })
        )
      } catch (error) {
        if (
          error instanceof MulticaHttpError &&
          [400, 401, 403, 404, 422, 429].includes(error.status)
        ) {
          await reserveSession(id, chatId, false)
        }
        throw error
      }
    }
    await saveSession(id, chatId, session.id, title)
    await multicaRequest(auth, `chat/sessions/${session.id}`, bot.workspace.id, 'PATCH', {
      title
    }).catch(() => undefined)
    return session.id
  })().finally(() => sessions.delete(chatId))
  sessions.set(chatId, pending)
  return pending
}
