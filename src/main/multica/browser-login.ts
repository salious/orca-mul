import { randomUUID } from 'node:crypto'
import { shell } from 'electron'
import { z } from 'zod'
import { serveLoopbackCallback } from '../orca-profiles/cloud-auth/loopback-callback'
import { directory, setAccount } from './bot-store'
import { item, multicaOrigin, multicaRequest } from './client'

let active: AbortController | undefined

export async function cancelBrowserLogin(): Promise<void> {
  active?.abort()
}

export async function browserLogin(server: string) {
  const origin = multicaOrigin(server)
  active?.abort()
  const controller = new AbortController()
  active = controller
  const state = randomUUID()
  try {
    const jwt = await serveLoopbackCallback<string>({
      path: '/callback',
      timeoutMs: 300000,
      signal: controller.signal,
      errors: {
        timeout: 'Multica sign-in timed out.',
        cancelled: 'Multica sign-in cancelled.',
        unavailable: 'Could not listen for browser authorization.',
        failed: 'Multica browser authorization failed.'
      },
      successPage: '<title>Orca</title><p>Authorization received. Return to Orca.</p>',
      onListening: async (port) => {
        const login = new URL('/login', origin)
        login.searchParams.set('cli_state', state)
        login.searchParams.set('cli_callback', `http://127.0.0.1:${port}/callback`)
        await shell.openExternal(login.href)
      },
      read: (url) => {
        const token = url.searchParams.get('token')
        return url.searchParams.get('state') === state && token
          ? { kind: 'accept', value: token }
          : { kind: 'stray', message: 'Invalid browser authorization.' }
      }
    })
    controller.signal.throwIfAborted()
    const { token } = z.object({ token: z.string().startsWith('mul_') }).parse(
      await multicaRequest({ origin, token: jwt }, 'tokens', undefined, 'POST', {
        name: 'Orca Desktop',
        expires_in_days: 90
      })
    )
    const me = item.parse(await multicaRequest({ origin, token }, 'me'))
    controller.signal.throwIfAborted()
    await setAccount({ origin, token, userId: me.id, name: me.name })
    return await directory()
  } finally {
    if (active === controller) {
      active = undefined
    }
  }
}
