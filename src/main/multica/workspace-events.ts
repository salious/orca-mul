import { WebSocket } from 'ws'
import { getCACertificates } from 'node:tls'
import type {
  MulticaDirectory,
  MulticaConnection,
  MulticaTimelineEvent
} from '../../shared/multica/bot-contract'
import { taskFrame } from './task-transcript'
import { transcriptView } from './transcript-view'
import { account } from './bot-store'

const listeners = new Map<string, () => void>()

function subscribe(
  connection: MulticaConnection,
  workspace: string,
  changed: (id: string) => void,
  timeline: (event: MulticaTimelineEvent) => void
): () => void {
  let socket: WebSocket | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let closed = false
  let delay = 1000
  const reconnect = (): void => {
    if (closed) {
      return
    }
    retry = setTimeout(() => void connect(), delay)
    delay = Math.min(delay * 2, 30000)
  }
  async function connect(): Promise<void> {
    try {
      const auth = await account(connection)
      if (closed) {
        return
      }
      const url = new URL('/ws', auth.origin)
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
      url.searchParams.set('workspace_id', workspace)
      socket = new WebSocket(url, {
        ca: [...getCACertificates('default'), ...getCACertificates('system')],
        handshakeTimeout: 15000
      })
      socket.once('open', () =>
        socket?.send(JSON.stringify({ type: 'auth', payload: { token: auth.token } }))
      )
      socket.on('message', (data) => {
        if (closed) {
          return
        }
        try {
          const { type, payload } = JSON.parse(data.toString())
          const view = transcriptView(connection, workspace)
          if (type === 'task:message') {
            if (view?.tasks.has(payload?.task_id)) {
              const frame = taskFrame.safeParse(payload)
              if (frame.success) {
                timeline({ bot: view.bot, chat: view.chat, frame: frame.data })
              }
            }
            return
          }
          if (
            view &&
            (type === 'agent:status' || type === 'agent:archived') &&
            payload?.agent?.id === view.agent
          ) {
            timeline({ bot: view.bot, chat: view.chat, reset: true })
            changed(workspace)
            return
          }
          if (type === 'auth_ack') {
            delay = 1000
            if (view) {
              timeline({ bot: view.bot, chat: view.chat })
            }
          }
          if (type === 'auth_ack' || /^(chat|task|issue):/.test(type)) {
            changed(workspace)
          }
        } catch {
          /* Only typed Multica events invalidate workspace data. */
        }
      })
      socket.on('error', () => socket?.terminate())
      socket.once('close', reconnect)
    } catch {
      reconnect()
    }
  }
  void connect()
  return () => {
    closed = true
    clearTimeout(retry)
    socket?.terminate()
  }
}

let generation = 0
export async function syncWorkspaceEvents(
  read: () => Promise<MulticaDirectory>,
  changed: (id: string) => void,
  timeline: (event: MulticaTimelineEvent) => void
): Promise<MulticaDirectory> {
  const request = ++generation
  const directory = await read()
  if (request !== generation) {
    return directory
  }
  const { connection, bots } = directory
  const keep = new Set<string>()
  if (connection) {
    for (const { workspace } of bots) {
      const key = JSON.stringify([connection.origin, connection.userId, workspace.id])
      keep.add(key)
      if (!listeners.has(key)) {
        listeners.set(key, subscribe(connection, workspace.id, changed, timeline))
      }
    }
  }
  for (const [key, stop] of listeners) {
    if (!keep.has(key)) {
      stop()
      listeners.delete(key)
    }
  }
  return directory
}
