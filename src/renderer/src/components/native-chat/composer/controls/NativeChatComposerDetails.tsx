import type { ComponentProps } from 'react'
import { Server } from 'lucide-react'
import { useAppStore } from '@/store'
import { NativeChatComposerWorkspace } from './NativeChatComposerWorkspace'

export function NativeChatComposerDetails(
  props: ComponentProps<typeof NativeChatComposerWorkspace>
): React.JSX.Element | null {
  const shown = useAppStore((state) => state.settings?.nativeChatComposerDetails === true)
  if (!shown) {
    return null
  }
  const label = props.structuredTransport?.workspaceLabel
  if (label) {
    return (
      <div className="mt-1 flex h-5.5 min-w-0 items-center gap-1.5 px-3 text-2xs text-chat-foreground-faint">
        <Server aria-hidden className="size-3 shrink-0" />
        <span className="truncate" title={label}>
          {label}
        </span>
      </div>
    )
  }
  return <NativeChatComposerWorkspace {...props} />
}
