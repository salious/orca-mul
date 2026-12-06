import { useCallback, useEffect, useRef, useState } from 'react'
import { useMulticaTimeline } from './use-multica-timeline'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import type { MulticaApi, MulticaPage } from '../../../../../shared/multica/bot-contract'
import type { NativeChatOlderPageResult } from '../../native-chat/viewport/history/native-chat-pagination'

/** Keep the paged prefix while refreshing the live tail. A disjoint tail after a long
 * disconnect starts a fresh window with its own cursor, so history can fill the gap. */
function refreshTail(prior: MulticaPage, tail: MulticaPage): MulticaPage {
  const first = tail.messages[0]
  const join = first ? prior.messages.findIndex((m) => m.id === first.id) : -1
  if (join <= 0) {
    return tail
  }
  return { ...prior, messages: [...prior.messages.slice(0, join), ...tail.messages] }
}

export function useMulticaConversation(
  api: MulticaApi,
  bot: string,
  chat: string,
  workspace: string,
  greetingPending: boolean | undefined,
  onSent: () => void
) {
  const [page, setPage] = useState<MulticaPage>({ messages: [] })
  const [task, setTask] = useState<{ id: string; status: string } | null>(null)
  const receipts = useRef(new Map<string, string>())
  const forget = useCallback(() => {
    receipts.current.clear()
    setPage({ messages: [] })
    setTask(null)
  }, [])
  const timelines = useMulticaTimeline(api, bot, chat, page.messages, task?.id, forget)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [readError, setReadError] = useState('')
  const [sending, setSending] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [paging, setPaging] = useState(false)
  const [revision, setRevision] = useState(0)
  const refresh = useCallback(() => setRevision((current) => current + 1), [])
  const lastRead = useRef('')
  const sendingNow = useRef(false)
  const submission = useRef<{ text: string; id: string } | null>(null)
  const pagingNow = useRef<Promise<NativeChatOlderPageResult> | null>(null)
  useEffect(() => {
    let current = true
    let timer: ReturnType<typeof setTimeout>
    let requested = false
    let reading = false
    async function read(): Promise<void> {
      if (reading) {
        requested = true
        return
      }
      reading = true
      clearTimeout(timer)
      try {
        const [tail, head] = await Promise.all([api.page(bot, chat), api.pending(bot, chat)])
        if (!current) {
          return
        }
        const messages = tail.messages.map((m) => {
          const accepted = receipts.current.get(m.id)
          if (m.task_id) {
            receipts.current.delete(m.id)
            return m
          }
          if (!accepted) {
            return m
          }
          return { ...m, task_id: accepted }
        })
        setPage((prev) => refreshTail(prev, { ...tail, messages }))
        setTask(head)
        setReadError('')
        const latest = tail.messages.at(-1)?.id
        if (latest && latest !== lastRead.current && document.hasFocus()) {
          await api.markRead(bot, chat)
          lastRead.current = latest
        }
      } catch (reason) {
        if (current) {
          setReadError(String(reason))
        }
      }
      reading = false
      if (current) {
        setLoaded(true)
        timer = setTimeout(() => void read(), requested ? 150 : 15000)
        requested = false
      }
    }
    const off = api.onChanged((id) => {
      if (id === workspace) {
        void read()
      }
    })
    const focused = () => void read()
    window.addEventListener('focus', focused)
    void read()
    return () => {
      current = false
      clearTimeout(timer)
      off()
      window.removeEventListener('focus', focused)
    }
  }, [api, bot, chat, workspace, revision, greetingPending])

  const cursor = page.next_cursor
  const loadEarlier = useCallback((): Promise<NativeChatOlderPageResult> => {
    if (!cursor) {
      return Promise.resolve('exhausted')
    }
    if (pagingNow.current) {
      return pagingNow.current
    }
    setPaging(true)
    const request = api
      .page(bot, chat, cursor)
      .then((older): NativeChatOlderPageResult => {
        setPage((prior) =>
          prior.next_cursor?.id === cursor.id
            ? {
                ...older,
                messages: Array.from(
                  new Map([...older.messages, ...prior.messages].map((m) => [m.id, m])).values()
                )
              }
            : prior
        )
        return older.messages.length ? 'applied' : 'exhausted'
      })
      .catch((reason): NativeChatOlderPageResult => {
        setError(String(reason))
        return 'failed'
      })
      .finally(() => {
        pagingNow.current = null
        setPaging(false)
      })
    pagingNow.current = request
    return request
  }, [api, bot, chat, cursor])
  const send = async (text: string): Promise<boolean> => {
    if (sendingNow.current || !text.trim()) {
      return false
    }
    sendingNow.current = true
    setSending(true)
    if (submission.current?.text !== text) {
      submission.current = { text, id: createNonSecureContextUuid() }
    }
    setError('')
    let accepted = false
    try {
      const receipt = await api.send(bot, chat, text, submission.current.id)
      if (receipt.message_id && receipt.task_id) {
        receipts.current.set(receipt.message_id, receipt.message_task_id || receipt.task_id)
        if (!receipt.queued) {
          setTask({ id: receipt.task_id, status: 'running' })
        }
      }
      submission.current = null
      onSent()
      refresh()
      accepted = true
    } catch (reason) {
      setError(String(reason))
    }
    sendingNow.current = false
    setSending(false)
    return accepted
  }
  const stop = async (): Promise<void> => {
    if (!task || stopping) {
      return
    }
    setError('')
    setStopping(true)
    try {
      await api.stop(bot, chat, task.id)
      refresh()
    } catch (reason) {
      setError(String(reason))
    }
    setStopping(false)
  }
  return {
    page,
    timelines,
    task,
    loaded,
    error: error || readError,
    setError,
    sending,
    stopping,
    paging,
    loadEarlier,
    send,
    stop,
    refresh
  }
}
