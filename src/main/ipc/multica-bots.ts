import { ipcMain } from 'electron'
import { z } from 'zod'
import type { MulticaApi } from '../../shared/multica/bot-contract'
import { isTrustedUIRendererMainFrame } from './ui'
import { multicaBots } from '../multica/bot-api'

function register<T extends unknown[], R>(
  method: keyof MulticaApi,
  argumentsSchema: () => z.ZodType<T>,
  handle: (...args: T) => Promise<R>
): void {
  ipcMain.handle(`multicaBots:${method}`, (event, ...raw: unknown[]) => {
    if (!isTrustedUIRendererMainFrame(event)) {
      throw new Error('Desktop window required.')
    }
    return handle(...argumentsSchema().parse(raw))
  })
}

export function registerMulticaBotHandlers(): void {
  const connection = () => z.object({ origin: z.string(), userId: z.uuid(), name: z.string() })
  const id = () => z.tuple([z.uuid()])
  const ids = () => z.tuple([z.uuid(), z.uuid()])
  register('directory', () => z.tuple([]), multicaBots.directory)
  register(
    'connect',
    () => z.tuple([z.string().max(2048), z.string().max(4096)]),
    multicaBots.connect
  )
  register('disconnect', () => z.tuple([]), multicaBots.disconnect)
  register('workspaces', () => z.tuple([connection()]), multicaBots.workspaces)
  register('agents', () => z.tuple([connection(), z.uuid()]), multicaBots.agents)
  register(
    'bind',
    () => z.tuple([connection(), z.uuid(), z.uuid(), z.string().max(80)]),
    multicaBots.bind
  )
  register('refresh', id, multicaBots.refresh)
  register('unlink', id, multicaBots.unlink)
  register('newChat', id, multicaBots.newChat)
  register('chats', id, multicaBots.chats)
  register('messages', ids, multicaBots.messages)
  register(
    'send',
    () => z.tuple([z.uuid(), z.uuid(), z.string().min(1), z.uuid()]),
    multicaBots.send
  )
  register('issues', () => z.tuple([z.uuid(), z.number().int().nonnegative()]), multicaBots.issues)
  register('assign', ids, multicaBots.assign)
  register('issueUrl', ids, multicaBots.issueUrl)
}
