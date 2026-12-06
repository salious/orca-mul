import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { useMulticaBots } from './use-multica-bots'
import { useMulticaHomeId } from './multica-home-navigation'
import { MulticaBotRoom } from './MulticaBotRoom'
import { MULTICA_BOTS_CHANGED } from './MulticaBotPicker'

export default function MulticaHomePage(): React.JSX.Element {
  const t = useTranslate()
  const id = useMulticaHomeId()
  const bots = useMulticaBots()
  const bot = bots.find((item) => item.id === id)
  const api = window.api.multicaBots
  if (!bot || !api) {
    return (
      <p className="p-4 text-muted-foreground">
        {t('multica.selectHome', 'Select a bot in the sidebar.')}
      </p>
    )
  }
  return (
    <MulticaBotRoom
      key={bot.id}
      bot={bot}
      api={api}
      unlinked={() => {
        window.dispatchEvent(new Event(MULTICA_BOTS_CHANGED))
        useAppStore.getState().setActiveView('terminal')
      }}
    />
  )
}
