import React, { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import type {
  MulticaApi,
  MulticaConnection,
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
  close
}: {
  api: MulticaApi
  close: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [connection, setConnection] = useState<MulticaConnection | null>(null)
  const [ready, setReady] = useState(false)
  const [server, setServer] = useState('')
  const [token, setToken] = useState('')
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
        await api.bind(connection, workspace, agent, alias)
        window.dispatchEvent(new Event(MULTICA_BOTS_CHANGED))
        close()
      } else {
        const dir = await api.connect(server.trim(), token)
        setToken('')
        setConnection(dir.connection)
        window.dispatchEvent(new Event(MULTICA_BOTS_CHANGED))
      }
    } catch (e) {
      setError(String(e))
    }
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
    <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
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
              setAlias('')
            }}
          />
          <label className="grid gap-1 text-xs">
            {t('multica.alias', 'Bot name')}
            <Input
              value={alias}
              maxLength={80}
              placeholder={agents.find((a) => a.id === agent)?.name}
              onChange={(e) => setAlias(e.target.value)}
            />
          </label>
        </>
      ) : (
        <>
          <label className="grid gap-1 text-xs">
            {t('multica.server', 'Multica server')}
            <Input required type="url" value={server} onChange={(e) => setServer(e.target.value)} />
          </label>
          <label className="grid gap-1 text-xs">
            {t('multica.token', 'Personal access token')}
            <Input
              required
              type="password"
              autoComplete="off"
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          </label>
        </>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <Button
        type="submit"
        disabled={!ready || busy || (connection ? !workspace || !agent : !server || !token)}
      >
        {connection
          ? t('multica.create', 'Create bot')
          : t('multica.connect', 'Connect to Multica')}
      </Button>
    </form>
  )
}
