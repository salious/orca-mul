import { MAX_BOT_AVATAR_BYTES, isBotAvatarImage } from '../../shared/bot-avatar'
import { BrowserWindow, ipcMain } from 'electron'
import { z } from 'zod'
import type { MulticaApi } from '../../shared/multica/bot-contract'
import { MulticaHttpError } from '../multica/client'
import { onTranscriptReset, resetTranscriptView } from '../multica/transcript-view'
import { syncWorkspaceEvents } from '../multica/workspace-events'
import {
  getTrustedUIRendererWebContents,
  sendToTrustedUIRenderer,
  isTrustedUIRendererMainFrame
} from './ui'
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
    return handle(...argumentsSchema().parse(raw)).catch((error: unknown) => {
      if (
        (method === 'page' || method === 'pending') &&
        error instanceof MulticaHttpError &&
        [401, 403, 404].includes(error.status) &&
        typeof raw[0] === 'string' &&
        typeof raw[1] === 'string'
      ) {
        resetTranscriptView(raw[0], raw[1])
      }
      throw error
    })
  })
}

export function registerMulticaBotHandlers(): void {
  onTranscriptReset((event) => sendToTrustedUIRenderer('multicaBots:timeline', event))
  const connection = () => z.object({ origin: z.string(), userId: z.uuid(), name: z.string() })
  const id = () => z.tuple([z.uuid()])
  const ids = () => z.tuple([z.uuid(), z.uuid()])
  register(
    'browserLogin',
    () => z.tuple([z.string().max(2048)]),
    async (origin: string) => {
      const state = await multicaBots.browserLogin(origin)
      const contents = getTrustedUIRendererWebContents()
      const window = contents && BrowserWindow.fromWebContents(contents)
      if (window?.isVisible()) {
        window.focus()
      }
      return state
    }
  )
  register('cancelLogin', () => z.tuple([]), multicaBots.cancelLogin)
  const refreshDirectory = () =>
    syncWorkspaceEvents(
      multicaBots.directory,
      (id) => sendToTrustedUIRenderer('multicaBots:changed', id),
      (event) => sendToTrustedUIRenderer('multicaBots:timeline', event)
    )
  register(
    'timelineView',
    () => z.tuple([z.uuid(), z.uuid(), z.boolean()]),
    multicaBots.timelineView
  )
  register(
    'taskFrames',
    () => z.tuple([z.uuid(), z.uuid(), z.uuid(), z.number().int().nonnegative().optional()]),
    multicaBots.taskFrames
  )
  register('directory', () => z.tuple([]), refreshDirectory)
  register('activity', () => z.tuple([connection(), z.uuid()]), multicaBots.activity)
  register('setUnread', () => z.tuple([z.uuid(), z.boolean()]), multicaBots.setUnread)
  register('markRead', ids, multicaBots.markRead)
  register(
    'createIssue',
    () => z.tuple([z.uuid(), z.string().trim().min(1).max(512)]),
    multicaBots.createIssue
  )
  register(
    'commentIssue',
    () => z.tuple([z.uuid(), z.uuid(), z.string().trim().min(1).max(32000)]),
    multicaBots.commentIssue
  )
  register(
    'connect',
    () => z.tuple([z.string().max(2048), z.string().max(4096)]),
    multicaBots.connect
  )
  register(
    'disconnect',
    () => z.tuple([]),
    async () => {
      await multicaBots.disconnect()
      await refreshDirectory()
    }
  )
  register('workspaces', () => z.tuple([connection()]), multicaBots.workspaces)
  register('agents', () => z.tuple([connection(), z.uuid()]), multicaBots.agents)
  register(
    'bind',
    () =>
      z.tuple([
        connection(),
        z.uuid(),
        z.uuid(),
        z.string().max(80),
        z
          .string()
          .max(4 * Math.ceil(MAX_BOT_AVATAR_BYTES / 3) + 22)
          .refine((image) =>
            image.startsWith('data:image/png;base64,')
              ? isBotAvatarImage(Buffer.from(image.slice(22), 'base64'))
              : image.length <= 200 && !image.startsWith('data:')
          )
          .nullish()
      ]),
    multicaBots.bind
  )
  register(
    'rename',
    () => z.tuple([z.uuid(), z.string().trim().min(1).max(64)]),
    multicaBots.rename
  )
  register('greet', id, multicaBots.greet)
  register('pending', ids, multicaBots.pending)
  register('stop', () => z.tuple([z.uuid(), z.uuid(), z.uuid()]), multicaBots.stop)
  register('refresh', id, multicaBots.refresh)
  register('unlink', id, multicaBots.unlink)
  register('newChat', id, multicaBots.newChat)
  register('chats', id, multicaBots.chats)
  register(
    'page',
    () =>
      z.tuple([
        z.uuid(),
        z.uuid(),
        z.object({ created_at: z.string().max(64), id: z.uuid() }).optional()
      ]),
    multicaBots.page
  )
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
