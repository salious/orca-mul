import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { expect } from '@stablyai/playwright-test'
import { WebSocketServer } from 'ws'
import { createRestartSession } from '../desktop/electron-fixtures/orca-restart'
import { test } from '../desktop/electron-fixtures/orca-app'

test.use({ seedTestRepo: false, trace: 'off' })

test(
  'browser consent, workspace bot, Home, cancellation and issue assignment',
  // oxlint-disable-next-line no-empty-pattern -- Restart tests own both app launches.
  async ({}, testInfo) => {
    const restart = createRestartSession(testInfo)
    let { app: electronApp, page } = await restart.launch()
    const workspace = { id: randomUUID(), name: 'Fixture workspace', slug: 'fixture' }
    const other = { id: randomUUID(), name: 'Another workspace', slug: 'other' }
    const user = { id: randomUUID(), name: 'Fixture member' }
    const agent = { id: randomUUID(), name: 'Harbor', workspace_id: workspace.id }
    const issue = {
      id: randomUUID(),
      workspace_id: workspace.id,
      identifier: 'FIX-1',
      title: 'Fixture issue'
    }
    const session = { id: randomUUID(), agent_id: agent.id, workspace_id: workspace.id, title: '' }
    const task = randomUUID()
    let running = false
    let comment = ''
    let assigned = ''
    let created = 0
    let exchanges = 0
    const submissions = new Set<string>()
    const messages: { id: string; role: string; content: string }[] = []
    const server = createServer(async (req, res) => {
      const url = new URL(req.url!, 'http://localhost')
      if (url.pathname === '/login') {
        const callback = new URL(url.searchParams.get('cli_callback')!)
        callback.searchParams.set('state', url.searchParams.get('cli_state')!)
        callback.searchParams.set('token', 'fixture-session')
        res.writeHead(200, { 'content-type': 'text/html' })
        res.end(`<a href="${callback.href.replaceAll('&', '&amp;')}">Allow Orca</a>`)
        return
      }
      const tokenExchange = url.pathname === '/api/tokens'
      if (
        req.headers.authorization !==
        (tokenExchange ? 'Bearer fixture-session' : 'Bearer mul_fixture')
      ) {
        res.writeHead(401)
        res.end()
        return
      }
      const chunks: Buffer[] = []
      for await (const chunk of req) {
        chunks.push(chunk)
      }
      const body = JSON.parse(Buffer.concat(chunks).toString() || '{}')
      const path = url.pathname.slice(5)
      const json = (value: unknown) => {
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify(value))
      }
      if (tokenExchange) {
        exchanges++
        json({ token: 'mul_fixture' })
        return
      }
      if (path === 'me') {
        return json(user)
      }
      if (path === 'workspaces') {
        return json([other, workspace])
      }
      if (req.headers['x-workspace-id'] !== workspace.id) {
        return json([])
      }
      if (path === 'agents') {
        return json([agent])
      }
      if (path === `agents/${agent.id}`) {
        return json(agent)
      }
      if (path === 'chat/pending-tasks') {
        return json({ tasks: [] })
      }
      if (path === 'chat/sessions') {
        if (req.method === 'POST') {
          created++
          session.title = body.title
          return json(session)
        }
        return json(created ? [session] : [])
      }
      const chat = `chat/sessions/${session.id}`
      if (path === chat || path === `${chat}/read`) {
        return json({})
      }
      if (path === `${chat}/pending-task`) {
        return json(running ? { task_id: task, status: 'running' } : {})
      }
      if (path === `${chat}/messages/page`) {
        return json({ messages })
      }
      if (path === `${chat}/messages`) {
        if (req.method === 'POST' && !submissions.has(body.submission_id)) {
          submissions.add(body.submission_id)
          messages.push(
            {
              id: randomUUID(),
              role: 'user',
              content: body.content
            },
            {
              id: randomUUID(),
              role: 'assistant',
              content: messages.length ? 'Remote reply' : 'Welcome from Harbor'
            }
          )
          running = messages.length > 2
        }
        return json(req.method === 'POST' ? { message_id: messages.at(-2)?.id } : messages)
      }
      if (path === `tasks/${task}/cancel`) {
        running = false
        return json({})
      }
      if (path === 'issues') {
        if (req.method === 'POST') {
          issue.title = body.title
          return json(issue)
        }
        return json({ issues: [issue] })
      }
      if (path === `issues/${issue.id}/comments`) {
        comment = body.content
        return json({ id: randomUUID() })
      }
      if (path === `issues/${issue.id}`) {
        if (req.method === 'PUT') {
          assigned = body.assignee_id
        }
        return json(issue)
      }
      res.writeHead(404)
      res.end()
    })
    const sockets = new WebSocketServer({ server, path: '/ws' })
    let authorizedSocket = false
    sockets.on('connection', (socket, req) => {
      socket.once('message', (data) => {
        const auth = JSON.parse(data.toString())
        if (
          auth.type !== 'auth' ||
          auth.payload.token !== 'mul_fixture' ||
          !req.url?.endsWith(workspace.id)
        ) {
          socket.close()
          return
        }
        authorizedSocket = true
        socket.send(JSON.stringify({ type: 'auth_ack' }))
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') {
      throw new Error('Expected a loopback TCP port')
    }
    const origin = `http://127.0.0.1:${address.port}`
    try {
      await page.waitForFunction(() => Boolean(window.__store?.getState().settings))
      await page.evaluate(() =>
        window.__store!.getState().updateSettingsOrThrow({ uiLanguage: 'en', botsEnabled: true })
      )
      await electronApp.evaluate(({ BrowserWindow, shell }, origin) => {
        shell.openExternal = async (url) => {
          if (new URL(url).origin !== origin) {
            throw new Error('Unexpected authorization origin')
          }
          const consent = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
          await consent.loadURL(url)
        }
      }, origin)
      await page.getByRole('button', { name: 'New bot', exact: true }).first().click()
      await page.getByRole('button', { name: 'Existing Multica agent' }).click()
      await page.getByLabel('Multica server').fill(origin)
      const consent = electronApp.waitForEvent('window')
      await page.getByRole('button', { name: 'Authorize in browser' }).click()
      await (await consent).getByRole('link', { name: 'Allow Orca' }).click()
      await page.getByLabel('Multica workspace').selectOption(workspace.id)
      await page.getByLabel('Multica agent', { exact: true }).selectOption(agent.id)
      await expect(page.getByLabel('Bot name', { exact: true })).toHaveValue('Harbor')
      await page.getByRole('button', { name: 'Create bot', exact: true }).click()
      await expect(page.getByRole('tab', { name: 'Home' })).toBeVisible()
      await expect(page.getByText('Welcome from Harbor', { exact: true })).toBeVisible()
      const nativeChat = page.locator('[data-native-chat-root][data-multica-chat]')
      const editor = nativeChat.locator('[contenteditable="true"]').first()
      await expect(nativeChat.locator('[data-native-chat-transcript-column]')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Remove from Orca' })).toHaveCount(0)
      await editor.fill('Fixture request')
      await editor.press('Enter')
      await expect(page.getByText('Remote reply', { exact: true })).toBeVisible()
      const transcript = nativeChat.locator('[data-native-chat-transcript-column]')
      await expect(transcript).toContainText(/Welcome from Harbor.*Fixture request.*Remote reply/s)
      await expect(transcript).not.toContainText('Please introduce yourself briefly')
      await nativeChat.getByRole('button', { name: /stop/i }).first().click()
      await expect.poll(() => running).toBe(false)
      await page.getByRole('button', { name: 'Bot actions' }).click()
      await page.getByRole('menuitem', { name: 'Choose an issue' }).click()
      await page.getByRole('textbox', { name: 'Issue title or comment' }).fill('From Orca')
      await page.getByRole('button', { name: 'Create issue' }).click()
      await expect(page.getByLabel('Workspace issue')).toHaveValue(issue.id)
      await page.getByRole('textbox', { name: 'Issue title or comment' }).fill('Hello from Orca')
      await page.getByRole('button', { name: 'Add comment' }).click()
      await expect.poll(() => comment).toBe('Hello from Orca')
      await page.getByRole('button', { name: 'Assign to bot' }).click()
      await expect.poll(() => assigned).toBe(agent.id)
      await page.keyboard.press('Escape')
      await expect.poll(() => authorizedSocket).toBe(true)
      messages.push({
        id: randomUUID(),
        role: 'assistant',
        content: 'From Multica web\n\n- First item\n- Second item'
      })
      for (const socket of sockets.clients) {
        socket.send(
          JSON.stringify({ type: 'chat:message', payload: { chat_session_id: session.id } })
        )
      }
      await expect(page.getByText('From Multica web', { exact: true })).toBeVisible({
        timeout: 5000
      })
      await editor.press(process.platform === 'darwin' ? 'Meta+f' : 'Control+f')
      const find = nativeChat.getByRole('textbox', { name: 'Find in chat' })
      await expect(find).toBeVisible()
      await find.fill('Remote reply')
      await nativeChat
        .getByRole('search')
        .getByRole('button', { name: 'Close', exact: true })
        .click()
      await expect(find).toBeHidden()
      await editor.fill('A draft for Home')
      await editor.press('Shift+Enter')
      await editor.press('x')
      await expect(editor).toContainText('x')
      await page.getByRole('button', { name: 'New conversation' }).click()
      await expect(page.getByRole('tab', { name: 'New chat' })).toHaveAttribute(
        'aria-selected',
        'true'
      )
      await expect(editor).not.toContainText('A draft for Home')
      await editor.fill('A separate draft')
      await page.getByRole('button', { name: 'Close tab New chat' }).click()
      await expect(editor).toContainText('A draft for Home')
      await page.getByRole('button', { name: 'Bot actions' }).click()
      await page.getByRole('menuitem', { name: 'New chat' }).click()
      await expect(editor).toContainText('A separate draft')
      await page.getByRole('tab', { name: 'Home', exact: true }).click()
      await editor.fill('')
      await expect(
        transcript.getByRole('listitem').filter({ hasText: 'Second item' })
      ).toBeVisible()
      await page.screenshot({ path: testInfo.outputPath('multica-native-home.png') })
      await restart.close(electronApp)
      const reopened = await restart.launch()
      electronApp = reopened.app
      page = reopened.page
      await page
        .locator('[data-bot-sidebar-list]')
        .getByText('Harbor', { exact: true })
        .first()
        .click()
      await expect(page.getByText('Remote reply', { exact: true })).toBeVisible()
      expect([exchanges, created, submissions.size]).toEqual([1, 1, 2])
    } finally {
      await restart.dispose(electronApp)
      for (const socket of sockets.clients) {
        socket.terminate()
      }
      sockets.close()
      server.closeAllConnections()
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      )
    }
  }
)
