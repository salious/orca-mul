import { MulticaBotIssues } from './MulticaBotIssues'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import React, { useEffect, useRef, useState } from 'react'
import { NativeChatMarkdown } from '@/components/native-chat/markdown/NativeChatMarkdown'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import type {
  MulticaApi,
  MulticaBot,
  MulticaItem,
  MulticaMessage,
  MulticaCursor
} from '../../../../../shared/multica/bot-contract'
import { MulticaChoice, MULTICA_BOTS_CHANGED } from './MulticaBotPicker'

export function MulticaBotRoom({
  api,
  bot,
  unlinked
}: {
  api: MulticaApi
  bot: MulticaBot
  unlinked: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const composer = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    composer.current?.focus()
  }, [bot.id])
  const [error, setError] = useState('')
  const [messages, setMessages] = useState<MulticaMessage[]>([])
  const [older, setOlder] = useState<MulticaMessage[]>([])
  const [before, setBefore] = useState<MulticaCursor | null>(null)
  const [refreshChatList, reloadChats] = useState(0)
  useEffect(() => {
    let current = true
    void api
      .refresh(bot.id)
      .then((updated) => {
        if (current && updated.agent.name !== bot.agent.name) {
          window.dispatchEvent(new Event(MULTICA_BOTS_CHANGED))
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
  }, [api, bot.id, bot.agent.name])
  const [chatId, setChatId] = useState(bot.id)
  const [chats, setChats] = useState<MulticaItem[]>([])
  useEffect(() => {
    let current = true
    void api
      .chats(bot.id)
      .then((rows) => {
        if (current) {
          setChats(rows)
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
  }, [api, bot.id, refreshChatList])
  const [text, setText] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [greetingAttempt, retryGreeting] = useState(0)
  const lastRead = useRef('')
  const [readError, setReadError] = useState('')
  const [task, setTask] = useState<{ id: string; status: string } | null>(null)
  useEffect(() => {
    let current = true
    if (bot.greetingPending) {
      void api
        .greet(bot.id)
        .then(() => {
          if (current) {
            window.dispatchEvent(new Event(MULTICA_BOTS_CHANGED))
            setRefresh((i) => i + 1)
          }
        })
        .catch((e) => {
          if (current) {
            setError(String(e))
          }
        })
    }
    return () => {
      current = false
    }
  }, [api, bot.id, bot.greetingPending, greetingAttempt])
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const stop = api.onChanged((id) => {
      if (id !== bot.workspace.id) {
        return
      }
      clearTimeout(timer)
      timer = setTimeout(() => setRefresh((i) => i + 1), 150)
    })
    return () => {
      stop()
      clearTimeout(timer)
    }
  }, [api, bot.workspace.id])
  const pending = useRef<{ text: string; id: string } | null>(null)
  useEffect(() => {
    let current = true
    let timer: ReturnType<typeof setTimeout>
    async function load(): Promise<void> {
      try {
        const [result, pendingTask] = await Promise.all([
          api.page(bot.id, chatId),
          api.pending(bot.id, chatId)
        ])
        if (current) {
          setTask(pendingTask)
          const rows = result.messages
          setMessages(rows)
          if (!older.length) {
            setBefore(result.next_cursor ?? null)
          }
          const tail = rows.at(-1)?.id
          if (tail && lastRead.current !== tail && document.hasFocus()) {
            await api.markRead(bot.id, chatId)
            lastRead.current = tail
          }
          if (current) {
            setReadError('')
          }
        }
      } catch (e) {
        if (current) {
          setReadError(String(e))
        }
      }
      if (current) {
        timer = setTimeout(() => void load(), 15000)
      }
    }
    void load()
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [api, bot.id, chatId, refresh, older.length])
  async function act(action: () => Promise<void>): Promise<void> {
    setError('')
    setBusy(true)
    try {
      await action()
    } catch (e) {
      setError(String(e))
    }
    setBusy(false)
  }
  async function send(): Promise<void> {
    if (pending.current?.text !== text) {
      pending.current = { text, id: createNonSecureContextUuid() }
    }
    await api.send(bot.id, chatId, text, pending.current.id)
    reloadChats((i) => i + 1)
    pending.current = null
    setText('')
    setRefresh((i) => i + 1)
  }
  return (
    <section className="mx-auto flex h-full min-h-0 w-full max-w-4xl flex-col gap-3 overflow-y-auto scrollbar-sleek p-5">
      <h1 className="text-lg font-semibold">{bot.name}</h1>
      <p className="text-xs text-muted-foreground">
        {bot.workspace.name} / {bot.agent.name}
      </p>
      <fieldset disabled={busy} className="flex items-end gap-2">
        <MulticaChoice
          label={t('multica.chat', 'Conversation')}
          rows={chats}
          value={chatId}
          change={(id) => {
            if (id) {
              setTask(null)
              setChatId(id)
              setOlder([])
              setBefore(null)
              setMessages([])
              setText('')
              pending.current = null
            }
          }}
        />
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void act(async () => {
              const chat = await api.newChat(bot.id)
              setTask(null)
              setChatId(chat.id)
              setOlder([])
              setBefore(null)
              setMessages([])
              setText('')
              pending.current = null
              reloadChats((i) => i + 1)
            })
          }
        >
          {t('multica.newChat', 'New conversation')}
        </Button>
      </fieldset>
      <div className="min-h-32 flex-1 space-y-2 overflow-y-auto scrollbar-sleek" aria-live="polite">
        {before && (
          <Button
            disabled={busy}
            variant="ghost"
            onClick={() =>
              void act(async () => {
                const result = await api.page(bot.id, chatId, before)
                setOlder((prev) => [...result.messages, ...prev])
                setBefore(result.next_cursor ?? null)
              })
            }
          >
            {t('multica.previous', 'Previous')}
          </Button>
        )}
        {Array.from(new Map([...older, ...messages].map((m) => [m.id, m])).values()).map((m) => (
          <div key={m.id} className="whitespace-pre-wrap break-words text-sm">
            <b>{m.role === 'user' ? t('multica.you', 'You') : bot.agent.name}</b>
            <NativeChatMarkdown content={m.content} renderImages={false} />
          </div>
        ))}
      </div>
      {task && (
        <div className="flex items-center gap-2 text-sm" role="status">
          <span>{task.status}</span>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void act(async () => {
                await api.stop(bot.id, chatId, task.id)
                setRefresh((i) => i + 1)
              })
            }
          >
            {t('multica.stop', 'Stop')}
          </Button>
        </div>
      )}
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void act(send)
        }}
      >
        <Textarea
          ref={composer}
          data-rail-page-focus-target
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing &&
              text.trim() &&
              !busy
            ) {
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }
          }}
          value={text}
          disabled={busy}
          aria-label={t('multica.message', 'Message')}
          placeholder={t('multica.message', 'Message')}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" disabled={busy || !text.trim()}>
          {t('multica.send', 'Send')}
        </Button>
      </form>
      {bot.greetingPending && error && (
        <Button
          variant="outline"
          onClick={() => {
            setError('')
            retryGreeting((i) => i + 1)
          }}
        >
          {t('common.retry', 'Retry')}
        </Button>
      )}
      <MulticaBotIssues bot={bot} api={api} busy={busy} act={act} setError={setError} />
      {(error || readError) && (
        <p role="alert" className="text-xs text-destructive">
          {error || readError}
        </p>
      )}
      <Button
        variant="ghost"
        size="sm"
        disabled={busy}
        onClick={() =>
          void act(async () => {
            await api.unlink(bot.id)
            unlinked()
          })
        }
      >
        {t('multica.unlink', 'Remove from Orca')}
      </Button>
    </section>
  )
}
