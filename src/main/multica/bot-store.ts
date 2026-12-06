import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { inCredentialFileOrder, stageCredentialFile } from '../credentials/credential-file-io'
import { resetTranscriptView } from './transcript-view'
import { join } from 'node:path'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { getSecretStore } from '../../shared/secure-storage/secret-store'
import type {
  MulticaItem,
  MulticaConnection,
  MulticaBot,
  MulticaDirectory
} from '../../shared/multica/bot-contract'
import type { MulticaAuth } from './client'

type SavedChat = MulticaItem & { session?: string; reserving?: boolean }

type SavedBot = MulticaBot & {
  greetingMessageId?: string
  origin: string
  userId: string
  chats: SavedChat[]
}
type State = { account: (MulticaConnection & { sealed: string }) | null; bots: SavedBot[] }
function filename(): string {
  return join(getAppEnvironment().getPath('userData'), 'multica-bots.json')
}
async function read(): Promise<State> {
  try {
    return JSON.parse(await readFile(filename(), 'utf8'))
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return { account: null, bots: [] }
    }
    throw error
  }
}
function update<T>(change: (state: State) => T): Promise<T> {
  const path = filename()
  return inCredentialFileOrder(path, async () => {
    const state = await read()
    const result = change(state)
    await stageCredentialFile(path, JSON.stringify(state), {
      durable: true,
      requirePrivateWindowsFile: true
    })
    return result
  })
}
function sameAccount(
  a: MulticaConnection | null,
  b: Pick<MulticaConnection, 'origin' | 'userId'>
): boolean {
  return a?.origin === b.origin && a.userId === b.userId
}
function summary(bot: SavedBot): MulticaBot {
  const { id, workspace, agent, name, avatar, greetingPending, manualUnread } = bot
  return { id, workspace, agent, name, avatar, greetingPending, manualUnread }
}
export async function directory(): Promise<MulticaDirectory> {
  const { account, bots } = await read()
  return {
    connection: account && { origin: account.origin, userId: account.userId, name: account.name },
    bots: bots.filter((bot) => sameAccount(account, bot)).map(summary)
  }
}
export function setAccount(auth: MulticaAuth | null): Promise<void> {
  return update((state) => {
    const secrets = getSecretStore()
    if (auth && !secrets.isEncryptionAvailable()) {
      throw new Error('Unlock your system credential store to connect.')
    }
    resetTranscriptView()
    state.account = auth && {
      origin: auth.origin,
      userId: auth.userId,
      name: auth.name,
      sealed: secrets
        .encryptString(
          JSON.stringify({ origin: auth.origin, userId: auth.userId, token: auth.token })
        )
        .toString('base64')
    }
  })
}
export async function account(
  expected?: Pick<MulticaConnection, 'origin' | 'userId'>
): Promise<MulticaAuth> {
  const saved = (await read()).account
  if (!saved || (expected && !sameAccount(saved, expected))) {
    throw new Error('Reconnect your Multica account.')
  }
  const sealed = z
    .object({ origin: z.literal(saved.origin), userId: z.literal(saved.userId), token: z.string() })
    .parse(JSON.parse(getSecretStore().decryptString(Buffer.from(saved.sealed, 'base64'))))
  return {
    origin: saved.origin,
    userId: saved.userId,
    name: saved.name,
    token: sealed.token
  }
}
export function addBinding(auth: MulticaAuth, fields: Omit<MulticaBot, 'id'>): Promise<MulticaBot> {
  return update((state) => {
    if (!sameAccount(state.account, auth)) {
      throw new Error('Multica account changed.')
    }
    const existing = state.bots.find(
      (b) =>
        sameAccount(auth, b) &&
        b.workspace.id === fields.workspace.id &&
        b.agent.id === fields.agent.id
    )
    if (existing) {
      return summary(existing)
    }
    const id = randomUUID()
    const bot = {
      ...fields,
      greetingPending: true,
      id,
      chats: [{ id, name: fields.name }],
      origin: auth.origin,
      userId: auth.userId
    }
    state.bots.push(bot)
    return summary(bot)
  })
}
function findBot(state: State, id: string): SavedBot {
  const bot = state.bots.find((b) => b.id === id && sameAccount(state.account, b))
  if (!bot) {
    throw new Error('This binding is unavailable for the connected account.')
  }
  return bot
}
export async function workspaceBindings(
  connection: MulticaConnection,
  workspace: string
): Promise<SavedBot[]> {
  const { account, bots } = await read()
  if (!sameAccount(account, connection)) {
    throw new Error('Multica account changed.')
  }
  return bots.filter((bot) => sameAccount(account, bot) && bot.workspace.id === workspace)
}
export async function binding(id: string): Promise<SavedBot> {
  return findBot(await read(), id)
}
export function refreshAgent(id: string, name: string): Promise<MulticaBot> {
  return update((state) => {
    const bot = findBot(state, id)
    if (bot.name === bot.agent.name) {
      bot.name = name
    }
    bot.agent.name = name
    return summary(bot)
  })
}
export function rename(id: string, name: string): Promise<void> {
  return update((state) => {
    findBot(state, id).name = z.string().trim().min(1).max(64).parse(name)
  })
}
export function setManualUnread(id: string, unread: boolean): Promise<void> {
  return update((state) => {
    findBot(state, id).manualUnread = unread
  })
}
export function finishGreeting(id: string, messageId?: string): Promise<void> {
  return update((state) => {
    const bot = findBot(state, id)
    bot.greetingMessageId = messageId
    delete bot.greetingPending
  })
}
export function reserveSession(id: string, chatId: string, reserving = true): Promise<void> {
  return update((state) => {
    savedChat(findBot(state, id), chatId).reserving = reserving
  })
}
export function unlink(id: string): Promise<void> {
  return update((state) => {
    findBot(state, id)
    state.bots = state.bots.filter((b) => b.id !== id)
  })
}
export function newChat(id: string): Promise<MulticaItem> {
  return update((state) => {
    const bot = findBot(state, id)
    const chat = { id: randomUUID(), name: '' }
    bot.chats.push(chat)
    return chat
  })
}
export function savedChat(bot: SavedBot, chatId: string): SavedChat {
  const chat = bot.chats.find((entry) => entry.id === chatId)
  if (!chat) {
    throw new Error('This conversation does not belong to this bot.')
  }
  return chat
}
export function saveSession(
  id: string,
  chatId: string,
  session: string,
  title: string
): Promise<void> {
  return update((state) => {
    const chat = savedChat(findBot(state, id), chatId)
    delete chat.reserving
    chat.session = session
    chat.name = title
  })
}
