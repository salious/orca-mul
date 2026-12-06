import { useEffect, useRef, useState } from 'react'
import type {
  MulticaApi,
  MulticaMessage,
  MulticaTaskFrame
} from '../../../../../shared/multica/bot-contract'

type History = Map<string, MulticaTaskFrame[]>

type Run = {
  rows: Map<number, MulticaTaskFrame>
  cursor: number
  loading: boolean
  full: boolean
  denied: boolean
  received?: Map<number, MulticaTaskFrame>
}

// One lifetime per mounted bot/chat. A window never retains the previous account's transcript.
function observe(
  api: MulticaApi,
  bot: string,
  chat: string,
  publish: (history: History) => void,
  forget: () => void
) {
  const runs = new Map<string, Run>()
  const queue = new Set<string>()
  const dirty = new Set<string>()
  let history: History = new Map()
  let active: string | undefined
  let stopped = false
  let lastCheck = 0
  let inflight = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function flush() {
    if (!dirty.size || stopped) {
      return
    }
    history = new Map(history)
    for (const task of dirty) {
      history.set(
        task,
        [...(runs.get(task)?.rows.values() ?? [])].sort((a, b) => a.seq - b.seq)
      )
    }
    dirty.clear()
    publish(history)
  }

  function changed(task: string) {
    dirty.add(task)
    if (timer || stopped) {
      return
    }
    flush()
    timer = setTimeout(() => {
      timer = undefined
      flush()
    }, 80)
  }

  function advance(run: Run) {
    while (run.rows.has(run.cursor + 1)) {
      run.cursor++
    }
  }

  function schedule(task: string, full = false) {
    const run = runs.get(task)
    if (!run || stopped) {
      return
    }
    run.full ||= full
    queue.add(task)
    pump()
  }

  function pump() {
    for (const task of queue) {
      if (inflight >= 4 || stopped) {
        return
      }
      const run = runs.get(task)!
      if (run.loading) {
        continue
      }
      queue.delete(task)
      run.loading = true
      inflight++
      const full = run.full
      run.full = false
      const received = new Map<number, MulticaTaskFrame>()
      run.received = received
      void api
        .taskFrames(bot, chat, task, full ? undefined : run.cursor)
        .then((frames) => {
          if (stopped || runs.get(task) !== run) {
            return
          }
          run.denied = frames === null
          if (full || run.denied) {
            run.rows = new Map()
            run.cursor = 0
          }
          // Preserve frames delivered after the snapshot started, even on the first open.
          // The authenticated snapshot wins on duplicates, including restricted detail.
          if (frames !== null) {
            for (const f of received.values()) {
              run.rows.set(f.seq, f)
            }
            for (const f of frames) {
              run.rows.set(f.seq, f)
            }
          }
          advance(run)
          changed(task)
        })
        .catch(() => {
          // A transient transport error preserves visible history. Refocus, reconnect
          // and the active-run interval independently retry the missing prefix.
          run.full ||= full
        })
        .finally(() => {
          run.received = undefined
          run.loading = false
          inflight--
          pump()
        })
    }
  }

  const resync = () => {
    for (const task of runs.keys()) {
      schedule(task, true)
    }
  }
  void api.timelineView(bot, chat, true).catch(() => {})
  const off = api.onTimeline((event) => {
    if (event.bot !== bot || event.chat !== chat) {
      return
    }
    if (event.reset) {
      queue.clear()
      runs.clear()
      dirty.clear()
      history = new Map()
      publish(history)
      if (event.unavailable) {
        forget()
      }
      return
    }
    const f = event.frame
    if (!f) {
      // Fill the live gap first. Revalidate cached snapshots as well, since detail
      // visibility or transcript retention may have changed while offline.
      if (active) {
        schedule(active)
      }
      resync()
      return
    }
    const run = runs.get(f.task_id)
    if (!run || run.denied) {
      return
    }
    const old = run.rows.get(f.seq)
    if (old && old.details_hidden === f.details_hidden) {
      return
    }
    run.rows.set(f.seq, f)
    run.received?.set(f.seq, f)
    advance(run)
    changed(f.task_id)
    if (f.seq > run.cursor) {
      schedule(f.task_id)
    }
  })
  window.addEventListener('focus', resync)
  return {
    update(messages: MulticaMessage[], pending?: string) {
      const wanted = new Set(
        messages.map((m) => m.task_id).filter((id): id is string => Boolean(id))
      )
      if (pending) {
        wanted.add(pending)
      }
      for (const id of wanted) {
        if (!runs.has(id)) {
          runs.set(id, { rows: new Map(), cursor: 0, loading: false, full: true, denied: false })
          schedule(id, true)
        }
      }
      if (active && pending !== active) {
        schedule(active, true)
      }
      active = pending
      if (Date.now() - lastCheck >= 15000) {
        lastCheck = Date.now()
        for (const [id, run] of runs) {
          if (!run.loading && (active === id || run.full || run.denied)) {
            schedule(id, run.denied)
          }
        }
      }
    },
    close() {
      stopped = true
      clearTimeout(timer)
      window.removeEventListener('focus', resync)
      off()
      void api.timelineView(bot, chat, false).catch(() => {})
    }
  }
}

export function useMulticaTimeline(
  api: MulticaApi,
  bot: string,
  chat: string,
  messages: MulticaMessage[],
  pending: string | undefined,
  forget: () => void
): History {
  const [history, setHistory] = useState<History>(() => new Map())
  const observer = useRef<ReturnType<typeof observe> | null>(null)
  useEffect(() => {
    const current = observe(api, bot, chat, setHistory, forget)
    observer.current = current
    return () => {
      observer.current = null
      current.close()
    }
  }, [api, bot, chat, forget])
  useEffect(() => {
    observer.current?.update(messages, pending)
  }, [messages, pending, api, bot, chat])
  return history
}
