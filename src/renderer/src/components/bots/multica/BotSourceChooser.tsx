import React, { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { MulticaBotPicker } from './MulticaBotPicker'

export function BotSourceChooser({
  enabled,
  avatar,
  picture,
  close,
  children
}: {
  avatar: string | null
  picture: React.ReactNode
  enabled: boolean
  close: () => void
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const [remote, setRemote] = useState(false)
  const api = enabled && window.api?.multicaBots
  if (!api) {
    return <>{children}</>
  }
  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex gap-2">
        <Button
          size="sm"
          variant={remote ? 'outline' : 'secondary'}
          aria-pressed={!remote}
          onClick={() => setRemote(false)}
        >
          {t('multica.orcaAgent', 'Orca agent')}
        </Button>
        <Button
          size="sm"
          variant={remote ? 'secondary' : 'outline'}
          aria-pressed={remote}
          onClick={() => setRemote(true)}
        >
          {t('multica.existing', 'Existing Multica agent')}
        </Button>
      </div>
      {remote ? (
        <MulticaBotPicker api={api} avatar={avatar} picture={picture} close={close} />
      ) : (
        children
      )}
    </div>
  )
}
