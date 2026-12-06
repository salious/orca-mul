import React, { useState } from 'react'
import type { MulticaBot } from '../../../../../shared/multica/bot-contract'
import { MulticaBotRoom } from './MulticaBotRoom'
import { MULTICA_BOTS_CHANGED } from './MulticaBotPicker'

export function MulticaBotRows({ bots }: { bots: MulticaBot[] }): React.JSX.Element {
  const [selection, select] = useState<string | null>(null)
  const selected = bots.find((bot) => bot.id === selection)
  return (
    <>
      {bots.map((bot) => (
        <button
          key={bot.id}
          type="button"
          className="flex items-center justify-between gap-2 rounded-md px-3 py-1 text-left text-sm hover:bg-sidebar-accent"
          onClick={() => select(bot.id)}
        >
          <span className="truncate">{bot.name}</span>
          <span className="truncate text-xs text-muted-foreground">{bot.workspace.name}</span>
        </button>
      ))}
      {selected && window.api.multicaBots && (
        <MulticaBotRoom
          key={selected.id}
          api={window.api.multicaBots}
          bot={selected}
          close={() => select(null)}
          unlinked={() => {
            select(null)
            window.dispatchEvent(new Event(MULTICA_BOTS_CHANGED))
          }}
        />
      )}
    </>
  )
}
