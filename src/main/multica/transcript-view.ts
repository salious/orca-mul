import type {
  MulticaConnection,
  MulticaItem,
  MulticaTimelineEvent
} from '../../shared/multica/bot-contract'

type Owner = Pick<MulticaConnection, 'origin' | 'userId'> & {
  id: string
  workspace: MulticaItem
  agent: MulticaItem
}
type View = { bot: string; chat: string; scope?: string; agent?: string; tasks: Set<string> }
let active: View | undefined

export function resetTranscriptView(botId?: string, chatId?: string): void {
  if (active && (!botId || (active.bot === botId && active.chat === chatId))) {
    const { bot, chat } = active
    active = { bot, chat, tasks: new Set() }
    notifyReset?.({ bot, chat, reset: true, unavailable: true })
  }
}

let notifyReset: ((event: MulticaTimelineEvent) => void) | undefined
export function onTranscriptReset(listener: (event: MulticaTimelineEvent) => void): void {
  notifyReset = listener
}

export async function timelineView(bot: string, chat: string, open: boolean): Promise<void> {
  if (open) {
    active = { bot, chat, tasks: new Set() }
  } else if (active?.bot === bot && active.chat === chat) {
    active = undefined
  }
}

function scope(
  connection: Pick<MulticaConnection, 'origin' | 'userId'>,
  workspace: string
): string {
  return JSON.stringify([connection.origin, connection.userId, workspace])
}

// Only server receipts, pending-task and messages from this binding can introduce a task.
export function captureTaskScope(
  owner: Owner,
  chat: string
): (tasks: (string | null | undefined)[]) => void {
  const view = active
  return (tasks) => {
    if (!view || view !== active || view.bot !== owner.id || view.chat !== chat) {
      return
    }
    view.agent = owner.agent.id
    view.scope = scope(owner, owner.workspace.id)
    for (const task of tasks) {
      if (task) {
        view.tasks.add(task)
      }
    }
  }
}

export function transcriptView(
  connection: Pick<MulticaConnection, 'origin' | 'userId'>,
  workspace: string
): View | undefined {
  return active?.scope === scope(connection, workspace) ? active : undefined
}
