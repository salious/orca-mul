import { useEffect, useState } from 'react'
import type { MulticaBot } from '../../../../../shared/multica/bot-contract'
export type MulticaActivity = Record<string, { unread: boolean; working: boolean }>
export function useMulticaActivity(bots: MulticaBot[]): MulticaActivity {
  const [activity, setActivity] = useState<Record<string, { unread: boolean; working: boolean }>>(
    {}
  )
  useEffect(() => {
    const api = window.api?.multicaBots
    if (!api || !bots.length) {
      return
    }
    let current = true
    let timer: ReturnType<typeof setTimeout>
    let revision = 0
    const refresh = async () => {
      revision += 1
      const request = revision
      const { connection } = await api.directory()
      if (!connection || !current) {
        return
      }
      const groups = await Promise.all(
        Array.from(new Set(bots.map((b) => b.workspace.id)), (id) =>
          api.activity(connection, id).catch(() => [])
        )
      )
      if (current && revision === request) {
        setActivity(Object.fromEntries(groups.flat().map((r) => [r.id, r])))
      }
    }
    const schedule = () => {
      clearTimeout(timer)
      timer = setTimeout(() => void refresh().catch(() => {}), 200)
    }
    schedule()
    const off = api.onChanged(schedule)
    window.addEventListener('focus', schedule)
    window.addEventListener('online', schedule)
    return () => {
      current = false
      clearTimeout(timer)
      window.removeEventListener('focus', schedule)
      window.removeEventListener('online', schedule)
      off()
    }
  }, [bots])
  return activity
}

export function withRemoteCounts(
  preview: { total: number; unread: number; working: number },
  bots: MulticaBot[],
  activity: MulticaActivity
) {
  return {
    total: preview.total + bots.length,
    unread: preview.unread + bots.filter((b) => b.manualUnread || activity[b.id]?.unread).length,
    working: preview.working + bots.filter((b) => activity[b.id]?.working).length
  }
}
