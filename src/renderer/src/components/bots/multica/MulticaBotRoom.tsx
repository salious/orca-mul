import { MulticaChatTabs } from './MulticaChatTabs'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import type {
  MulticaApi,
  MulticaBot,
  MulticaItem
} from '../../../../../shared/multica/bot-contract'
import { MULTICA_BOTS_CHANGED } from './MulticaBotPicker'
import { MulticaBotIssues } from './MulticaBotIssues'
import { MulticaNativeChat } from './MulticaNativeChat'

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
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [panel, setPanel] = useState<'issues' | 'unlink' | null>(null)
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
  const [selected, select] = useState(
    () => localStorage.getItem(`multica.chat.${bot.id}`) ?? bot.id
  )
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

  const chat = chats.some((c) => c.id === selected) ? selected : bot.id
  const [greetingAttempt, retryGreeting] = useState(0)
  useEffect(() => {
    if (!bot.greetingPending) {
      return
    }
    let current = true
    void api
      .greet(bot.id)
      .then(() => {
        if (current) {
          window.dispatchEvent(new Event(MULTICA_BOTS_CHANGED))
        }
      })
      .catch((reason) => {
        if (current) {
          setError(String(reason))
        }
      })
    return () => {
      current = false
    }
  }, [api, bot.id, bot.greetingPending, greetingAttempt])

  function activate(id: string): void {
    select(id)
    localStorage.setItem(`multica.chat.${bot.id}`, id)
  }
  async function act(action: () => Promise<void>): Promise<void> {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (reason) {
      setError(String(reason))
    }
    setBusy(false)
  }
  return (
    <section aria-label={bot.name} className="flex h-full min-h-0 min-w-0 flex-col">
      <MulticaChatTabs
        bot={bot}
        chats={chats}
        chat={chat}
        activate={activate}
        busy={busy}
        openPanel={setPanel}
        create={() =>
          void act(async () => {
            const row = await api.newChat(bot.id)
            setChats((prev) => [...prev, row])
            activate(row.id)
            reloadChats((i) => i + 1)
          })
        }
      />
      {error && !panel && (
        <div role="alert" className="px-3 text-sm text-destructive">
          {error}
          {bot.greetingPending && (
            <Button
              variant="ghost"
              onClick={() => {
                setError('')
                retryGreeting((i) => i + 1)
              }}
            >
              {t('common.retry', 'Retry')}
            </Button>
          )}
        </div>
      )}
      <div className="min-h-0 flex-1">
        <MulticaNativeChat
          key={chat}
          api={api}
          bot={bot}
          chat={chat}
          onSent={() => reloadChats((i) => i + 1)}
        />
      </div>
      <Dialog
        open={panel !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPanel(null)
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {panel === 'issues'
                ? t('multica.chooseIssue', 'Choose an issue')
                : t('multica.unlink', 'Remove from Orca')}
            </DialogTitle>
          </DialogHeader>
          {panel === 'issues' ? (
            <MulticaBotIssues bot={bot} api={api} act={act} busy={busy} setError={setError} />
          ) : (
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  await api.unlink(bot.id)
                  unlinked()
                })
              }
            >
              {t('multica.unlink', 'Remove from Orca')} · {bot.name}
            </Button>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
}
