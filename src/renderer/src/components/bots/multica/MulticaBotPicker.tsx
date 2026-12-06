import React, { useEffect, useRef, useState } from 'react'
import { openCreatedBot } from '../bot-create-open'
import { handleScreenFormSubmitKey } from '@/lib/keyboard/screen-submit-shortcut'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import type {
  MulticaApi,
  MulticaConnection,
  MulticaDirectory,
  MulticaItem
} from '../../../../../shared/multica/bot-contract'

export const MULTICA_BOTS_CHANGED = 'orca:multica-bots-changed'

export function MulticaChoice({
  label,
  rows,
  value,
  change
}: {
  label: string
  rows: MulticaItem[]
  value: string
  change: (id: string) => void
}): React.JSX.Element {
  return (
    <label className="grid gap-1 text-xs">
      {label}
      <select
        aria-label={label}
        className="h-8 rounded-md border border-input bg-background px-2 text-sm"
        value={value}
        onChange={(event) => change(event.target.value)}
      >
        <option value="">—</option>
        {rows.map((row) => (
          <option key={row.id} value={row.id}>
            {row.name}
          </option>
        ))}
      </select>
    </label>
  )
}

export function MulticaBotPicker({
  api,
  avatar,
  picture,
  close
}: {
  api: MulticaApi
  avatar: string | null
  picture: React.ReactNode
  close: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [connection, setConnection] = useState<MulticaConnection | null>(null)
  const [ready, setReady] = useState(false)
  const [server, setServer] = useState('https://192.168.31.78:8443')
  const authorizing = useRef(false)
  const [bindings, setBindings] = useState<MulticaDirectory['bots']>([])
  const [spaces, setSpaces] = useState<MulticaItem[]>([])
  const [workspace, setWorkspace] = useState('')
  const [agents, setAgents] = useState<MulticaItem[]>([])
  const [agent, setAgent] = useState('')
  const [alias, setAlias] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let current = true
    void api
      .directory()
      .then((dir) => {
        if (current) {
          setConnection(dir.connection)
          setBindings(dir.bots)
          setWorkspace(dir.bots.at(-1)?.workspace.id ?? '')
          setReady(true)
        }
      })
      .catch((e) => {
        if (current) {
          setError(String(e))
        }
      })
    return () => {
      current = false
      if (authorizing.current) {
        void api.cancelLogin()
      }
    }
  }, [api])
  useEffect(() => {
    if (!connection) {
      return
    }
    let current = true
    void api
      .workspaces(connection)
      .then((rows) => {
        if (current) {
          setSpaces(rows)
          setWorkspace((prev) =>
            rows.some((s) => s.id === prev) ? prev : rows.length === 1 ? rows[0]!.id : ''
          )
        }
      })
      .catch((e) => {
        if (current) {
          setError(String(e))
        }
      })
    return () => {
      current = false
    }
  }, [api, connection])
  useEffect(() => {
    if (!connection || !workspace) {
      return
    }
    let current = true
    void api
      .agents(connection, workspace)
      .then((rows) => {
        if (current) {
          setAgents(rows)
        }
      })
      .catch((e) => {
        if (current) {
          setError(String(e))
        }
      })
    return () => {
      current = false
    }
  }, [api, connection, workspace])

  function selectWorkspace(id: string): void {
    setWorkspace(id)
    setAgents([])
    setAgent('')
    setAlias('')
    setError('')
  }
  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    if (busy) {
      return
    }
    setBusy(true)
    setError('')
    try {
      if (connection) {
        const bot = await api.bind(connection, workspace, agent, alias, avatar)
        window.dispatchEvent(new Event(MULTICA_BOTS_CHANGED))
        close()
        await openCreatedBot(bot)
      } else {
        authorizing.current = true
        const dir = await api.browserLogin(server.trim())
        setBindings(dir.bots)
        setWorkspace(dir.bots.at(-1)?.workspace.id ?? '')
        setConnection(dir.connection)
        window.dispatchEvent(new Event(MULTICA_BOTS_CHANGED))
      }
    } catch (e) {
      setError(String(e))
    }
    authorizing.current = false
    setBusy(false)
  }
  async function disconnect(): Promise<void> {
    setBusy(true)
    try {
      await api.disconnect()
      setConnection(null)
      setSpaces([])
      selectWorkspace('')
      window.dispatchEvent(new Event(MULTICA_BOTS_CHANGED))
    } catch (e) {
      setError(String(e))
    }
    setBusy(false)
  }
  return (
    <form
      onKeyDown={handleScreenFormSubmitKey}
      className="grid gap-3"
      onSubmit={(event) => void submit(event)}
    >
      {connection ? (
        <>
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {connection.name} · {connection.origin}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => void disconnect()}
            >
              {t('multica.disconnect', 'Disconnect')}
            </Button>
          </div>
          <MulticaChoice
            label={t('multica.workspace', 'Multica workspace')}
            rows={spaces}
            value={workspace}
            change={selectWorkspace}
          />
          <MulticaChoice
            label={t('multica.agent', 'Multica agent')}
            rows={agents}
            value={agent}
            change={(id) => {
              setAgent(id)
              setAlias(agents.find((row) => row.id === id)?.name ?? '')
            }}
          />
          {picture}
          <label className="grid gap-1 text-xs">
            {t('multica.alias', 'Bot name')}
            <Input
              maxLength={64}
              value={alias}
              placeholder={agents.find((a) => a.id === agent)?.name}
              onChange={(e) => setAlias(e.target.value)}
            />
          </label>
        </>
      ) : (
        <label className="grid gap-1 text-xs">
          {t('multica.server', 'Multica server')}
          <Input required type="url" value={server} onChange={(e) => setServer(e.target.value)} />
        </label>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <Button
        type="submit"
        disabled={!ready || busy || (connection ? !workspace || !agent : !server)}
      >
        {connection
          ? bindings.some((b) => b.workspace.id === workspace && b.agent.id === agent)
            ? t('multica.openHome', 'Open bot')
            : t('multica.create', 'Create bot')
          : t('multica.browserLogin', 'Authorize in browser')}
      </Button>
    </form>
  )
}
