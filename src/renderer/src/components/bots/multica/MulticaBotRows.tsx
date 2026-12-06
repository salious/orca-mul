import { toast } from 'sonner'
import type { MulticaActivity } from './use-multica-activity'
import type { MulticaBot } from '../../../../../shared/multica/bot-contract'
import { useAppStore } from '@/store'
import { BotAvatarTile, CarriedBotAvatar } from '../BotAvatar'
import { BotSidebarRow } from '../BotSidebarRow'
import { MULTICA_BOTS_CHANGED } from './MulticaBotPicker'
import { openMulticaHome, useMulticaHomeId } from './multica-home-navigation'

export function MulticaBotRows({
  bots,
  activity
}: {
  bots: MulticaBot[]
  activity: MulticaActivity
}): React.JSX.Element {
  const selected = useMulticaHomeId()
  const active = useAppStore((s) => s.activeView === 'multica')
  const sortBy = useAppStore((s) => s.botSidebarView.sortBy)
  const ordered = sortBy === 'name' ? [...bots].sort((a, b) => a.name.localeCompare(b.name)) : bots
  return (
    <>
      {ordered.map((bot) => (
        <BotSidebarRow
          key={bot.id}
          workspaceId={bot.id}
          hostId="local"
          avatar={
            bot.avatar?.startsWith('data:image/png;base64,') ? (
              <BotAvatarTile
                src={bot.avatar}
                fallback={bot.name[0]}
                className="size-8 rounded-md"
              />
            ) : (
              <CarriedBotAvatar
                name={bot.name}
                avatar={bot.avatar ?? null}
                className="size-8 rounded-md text-sm"
              />
            )
          }
          name={bot.name}
          isActive={active && selected === bot.id}
          isUnread={!!bot.manualUnread || !!activity[bot.id]?.unread}
          onSetUnread={(value) => {
            void window.api
              .multicaBots!.setUnread(bot.id, value)
              .then(() => window.dispatchEvent(new Event(MULTICA_BOTS_CHANGED)))
              .catch((e) => toast.error(String(e)))
          }}
          status={activity[bot.id]?.working ? 'working' : null}
          age={null}
          line={
            <span className="truncate text-xs text-muted-foreground">{bot.workspace.name}</span>
          }
          onOpen={() => openMulticaHome(bot.id)}
          onRename={async (name) => {
            await window.api.multicaBots!.rename(bot.id, name)
            window.dispatchEvent(new Event(MULTICA_BOTS_CHANGED))
          }}
          hoverDetails={() => (
            <span>
              {bot.workspace.name} / {bot.agent.name}
            </span>
          )}
          menuItems={null}
          menuFooter={null}
        />
      ))}
    </>
  )
}
