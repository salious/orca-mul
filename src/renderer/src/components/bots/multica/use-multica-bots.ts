import { useEffect, useState } from 'react'
import type { MulticaBot } from '../../../../../shared/multica/bot-contract'
import { MULTICA_BOTS_CHANGED } from './MulticaBotPicker'

export function useMulticaBots(): MulticaBot[] {
  const [bots, setBots] = useState<MulticaBot[]>([])
  useEffect(() => {
    const api = window.api?.multicaBots
    if (!api) {
      return
    }
    let revision = 0
    const refresh = (): void => {
      revision += 1
      const request = revision
      void api
        .directory()
        .then((dir) => {
          if (request === revision) {
            setBots(dir.bots)
          }
        })
        .catch(() => {
          if (request === revision) {
            setBots([])
          }
        })
    }
    refresh()
    window.addEventListener(MULTICA_BOTS_CHANGED, refresh)
    return () => {
      revision += 1
      window.removeEventListener(MULTICA_BOTS_CHANGED, refresh)
    }
  }, [])
  return bots
}
