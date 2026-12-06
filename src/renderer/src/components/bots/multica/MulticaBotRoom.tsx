import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import React, { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import type {
  MulticaApi,
  MulticaBot,
  MulticaItem,
  MulticaMessage
} from '../../../../../shared/multica/bot-contract'
import { MulticaChoice, MULTICA_BOTS_CHANGED } from './MulticaBotPicker'

export function MulticaBotRoom({
  api,
  bot,
  close,
  unlinked
}: {
  api: MulticaApi
  bot: MulticaBot
  close: () => void
  unlinked: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [error, setError] = useState('')
  const [messages, setMessages] = useState<MulticaMessage[]>([])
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
  const [showIssues, setShowIssues] = useState(false)
  const [issues, setIssues] = useState<MulticaItem[]>([])
  const [offset, setOffset] = useState(0)
  const [issue, setIssue] = useState('')
  const [outcome, setOutcome] = useState('')
  const [readError, setReadError] = useState('')
  const pending = useRef<{ text: string; id: string } | null>(null)
  useEffect(() => {
    let current = true
    let timer: ReturnType<typeof setTimeout>
    async function load(): Promise<void> {
      try {
        const rows = await api.messages(bot.id, chatId)
        if (current) {
          setMessages(rows)
          setReadError('')
        }
      } catch (e) {
        if (current) {
          setReadError(String(e))
        }
      }
      if (current) {
        timer = setTimeout(() => void load(), 3000)
      }
    }
    void load()
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [api, bot.id, chatId, refresh])
  useEffect(() => {
    if (!showIssues) {
      return
    }
    let current = true
    void api
      .issues(bot.id, offset)
      .then((rows) => {
        if (current) {
          setIssues(rows)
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
  }, [api, bot.id, offset, showIssues])
  function page(next: number): void {
    setIssues([])
    setIssue('')
    setOutcome('')
    setOffset(next)
  }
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
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          close()
        }
      }}
    >
      <DialogContent size="form" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{bot.name}</DialogTitle>
        </DialogHeader>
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
                setChatId(id)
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
                setChatId(chat.id)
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
        <div className="max-h-64 space-y-2 overflow-y-auto scrollbar-sleek" aria-live="polite">
          {messages.map((m) => (
            <div key={m.id} className="whitespace-pre-wrap break-words text-sm">
              <b>{m.role === 'user' ? t('multica.you', 'You') : bot.agent.name}</b>
              <p>{m.content}</p>
            </div>
          ))}
        </div>
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void act(send)
          }}
        >
          <Textarea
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
        {showIssues ? (
          <div className="grid gap-2">
            <MulticaChoice
              label={t('multica.issue', 'Workspace issue')}
              rows={issues}
              value={issue}
              change={(id) => {
                setIssue(id)
                setOutcome('')
              }}
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={busy || offset === 0}
                onClick={() => page(offset - 50)}
              >
                {t('multica.previous', 'Previous')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy || issues.length < 50}
                onClick={() => page(offset + 50)}
              >
                {t('multica.next', 'Next')}
              </Button>
              <Button
                size="sm"
                disabled={busy || !issue}
                onClick={() => void act(async () => setOutcome(await api.assign(bot.id, issue)))}
              >
                {t('multica.assign', 'Assign to bot')}
              </Button>
            </div>
            {issue && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  void act(async () => {
                    openAppHttpLink(await api.issueUrl(bot.id, issue))
                  })
                }
              >
                {t('multica.openIssue', 'View issue and run results')}
              </Button>
            )}
            {outcome && (
              <p role="status" className="text-xs">
                {outcome}
              </p>
            )}
          </div>
        ) : (
          <Button variant="outline" onClick={() => setShowIssues(true)}>
            {t('multica.chooseIssue', 'Choose an issue')}
          </Button>
        )}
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
      </DialogContent>
    </Dialog>
  )
}
