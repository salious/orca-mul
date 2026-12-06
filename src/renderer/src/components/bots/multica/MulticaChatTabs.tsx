import * as Tabs from 'radix-ui/tabs'
import { useState } from 'react'
import { Ellipsis, House, MessageSquare, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { getTabRootStateClasses } from '../../tab-bar/strip/drop-indicator'
import { PinnedHomeTabSlot } from '../../tab-bar/strip/PinnedHomeTabSlot'
import { SortableTabCloseButton } from '../../tab-bar/terminal-tabs/SortableTabCloseButton'
import type { MulticaBot, MulticaItem } from '../../../../../shared/multica/bot-contract'

export function MulticaChatTabs({
  bot,
  chats,
  chat,
  activate,
  create,
  busy,
  openPanel
}: {
  bot: MulticaBot
  chats: MulticaItem[]
  chat: string
  activate: (id: string) => void
  create: () => void
  busy: boolean
  openPanel: (panel: 'issues' | 'unlink') => void
}): React.JSX.Element {
  const t = useTranslate()
  const key = `multica.closedChats.${bot.id}`
  const [hidden, setHidden] = useState<Set<string>>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
      return new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : [])
    } catch {
      return new Set()
    }
  })
  function hide(id: string, closed: boolean): void {
    const next = new Set(hidden)
    if (closed) {
      next.add(id)
    } else {
      next.delete(id)
    }
    localStorage.setItem(key, JSON.stringify([...next]))
    setHidden(next)
  }
  const sideTabs = chats.filter(
    (row) => row.id !== bot.id && (!hidden.has(row.id) || row.id === chat)
  )
  const closed = chats.filter((row) => row.id !== chat && hidden.has(row.id))
  const untitled = t('bots.chats.untitled', 'New chat')
  function close(id: string): void {
    if (chat === id) {
      activate(sideTabs[sideTabs.findIndex((row) => row.id === id) - 1]?.id ?? bot.id)
    }
    hide(id, true)
  }
  return (
    <div className="flex h-10 min-w-0 shrink-0 items-center gap-1 border-b pr-2">
      <Tabs.Root value={chat} onValueChange={activate} className="min-w-0 flex-1">
        <Tabs.List
          aria-label={t('multica.chat', 'Conversation')}
          className="flex h-10 min-w-0 items-center gap-1"
        >
          <PinnedHomeTabSlot sortableIds={[]} withStrip={sideTabs.length > 0}>
            <Tabs.Trigger
              value={bot.id}
              data-tab-strip-slot=""
              title={bot.name}
              className={`flex h-pill items-center gap-2 px-2 text-xs ${getTabRootStateClasses(chat === bot.id)}`}
            >
              <House className="size-3.5 shrink-0" />
              <span className="truncate">{t('bots.tabs.homeTitle', 'Home')}</span>
            </Tabs.Trigger>
          </PinnedHomeTabSlot>
          <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
            {sideTabs.map((row) => (
              <div
                key={row.id}
                className={`group flex h-pill shrink-0 items-center gap-1 px-2 text-xs ${getTabRootStateClasses(chat === row.id)}`}
              >
                <Tabs.Trigger
                  value={row.id}
                  className="flex max-w-40 items-center gap-2"
                  title={row.name || untitled}
                  onAuxClick={(e) => {
                    if (e.button === 1) {
                      e.preventDefault()
                      close(row.id)
                    }
                  }}
                >
                  <MessageSquare className="size-3.5 shrink-0" />
                  <span className="truncate">{row.name || untitled}</span>
                </Tabs.Trigger>
                <SortableTabCloseButton
                  tabTitle={row.name || untitled}
                  isActive={chat === row.id}
                  onClose={() => close(row.id)}
                />
              </div>
            ))}
          </div>
        </Tabs.List>
      </Tabs.Root>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={t('multica.newChat', 'New conversation')}
        disabled={busy}
        onClick={create}
      >
        <Plus />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            className="ml-auto"
            aria-label={t('multica.actions', 'Bot actions')}
          >
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {closed.length > 0 && (
            <>
              <DropdownMenuLabel>{t('bots.chats.title', 'Chats')}</DropdownMenuLabel>
              {closed.map((row) => (
                <DropdownMenuItem
                  key={row.id}
                  onSelect={() => {
                    hide(row.id, false)
                    activate(row.id)
                  }}
                >
                  {row.name || untitled}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onSelect={() => openPanel('issues')}>
            {t('multica.chooseIssue', 'Choose an issue')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => openPanel('unlink')}>
            {t('multica.unlink', 'Remove from Orca')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
