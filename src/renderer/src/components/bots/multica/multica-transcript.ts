import type { MulticaTaskFrame, MulticaMessage } from '../../../../../shared/multica/bot-contract'
import type {
  NativeChatMessage,
  NativeChatToolCallBlock
} from '../../../../../shared/native-chat/native-chat-types'

type Labels = { hidden: string; truncated: string; unknown: string; noResponse: string }
type Entry = { frame: MulticaTaskFrame; result?: MulticaTaskFrame; text?: string }

// Keep a call anchored at its start when parallel calls finish out of order.
function entries(frames: readonly MulticaTaskFrame[]): Entry[] {
  const result: Entry[] = []
  const open = new Map<string, Set<Entry>>()
  let previousType: string | undefined
  for (const frame of frames) {
    const adjacent = previousType === frame.type
    previousType = frame.type
    const key = frame.call_id ? `id:${frame.call_id}` : `tool:${frame.tool ?? ''}`
    const candidates = open.get(key)
    if (frame.type === 'tool_result' && candidates?.size === 1) {
      const call = [...candidates][0]
      call.result = frame
      open.delete(key)
      continue
    }
    const previous = result.at(-1)
    if (
      adjacent &&
      (frame.type === 'text' || frame.type === 'thinking') &&
      previous?.frame.type === frame.type
    ) {
      previous.text = (previous.text ?? '') + (frame.content ?? '')
      continue
    }
    const entry = { frame, text: frame.content }
    result.push(entry)
    if (frame.type === 'tool_use') {
      const pending = candidates ?? new Set<Entry>()
      pending.add(entry)
      open.set(key, pending)
    }
  }
  return result
}

function taskRows(
  task: string,
  frames: MulticaTaskFrame[],
  live: boolean,
  final: MulticaMessage | undefined,
  labels: Labels
): NativeChatMessage[] {
  const parts = entries(frames)
  // The settled chat row owns the final prose. Earlier progress separated by
  // tools stays visible, including on a turn that ended without a text answer.
  if (final?.content.trim() && frames.at(-1)?.type === 'text') {
    parts.pop()
  }
  const rows: NativeChatMessage[] = []
  for (const { frame, result, text } of parts) {
    const id = `multica:${task}:${frame.seq}`
    const row: NativeChatMessage = {
      id,
      role: 'assistant',
      blocks: [],
      source: 'transcript',
      timestamp: frame.created_at ? Date.parse(frame.created_at) : null
    }
    if (frame.type === 'tool_use' || frame.type === 'tool_result') {
      const hidden = frame.details_hidden || result?.details_hidden
      const callId = frame.call_id ? `${task}:${frame.call_id}` : id
      if (frame.type === 'tool_use') {
        const call: NativeChatToolCallBlock = {
          type: 'tool-call',
          callId,
          name: frame.tool || 'Tool',
          input: hidden ? labels.hidden : (frame.input ?? {}),
          state: result ? 'completed' : live ? 'running' : 'failed',
          endedAs: !result && !live ? 'unverifiable' : undefined
        }
        row.blocks.push(call)
      }
      const response = result ?? (frame.type === 'tool_result' ? frame : undefined)
      if (response) {
        const suffix =
          response.output_truncated === true
            ? labels.truncated
            : response.output_truncated === undefined
              ? labels.unknown
              : ''
        row.blocks.push({
          type: 'tool-result',
          callId,
          output: hidden
            ? labels.hidden
            : [response.output || response.content, suffix].filter(Boolean).join('\n\n')
        })
      }
    } else if (frame.type === 'thinking' || frame.type === 'text' || frame.type === 'error') {
      if (!text) {
        continue
      }
      row.role =
        frame.type === 'thinking' ? 'reasoning' : frame.type === 'error' ? 'system' : 'assistant'
      row.blocks.push({ type: 'text', text })
    } else {
      continue
    }
    rows.push(row)
  }
  return rows
}

export function multicaTranscript(
  messages: MulticaMessage[],
  timelines: ReadonlyMap<string, MulticaTaskFrame[]>,
  pending: string | undefined,
  labels: Labels
): NativeChatMessage[] {
  const result: NativeChatMessage[] = []
  const emitted = new Set<string>()
  const answers = new Map<string, MulticaMessage>()
  const lastInputs = new Map<string, string>()
  for (const m of messages) {
    if (!m.task_id) {
      continue
    }
    if (m.role === 'assistant') {
      answers.set(m.task_id, m)
    }
    if (m.role === 'user') {
      lastInputs.set(m.task_id, m.id)
    }
  }
  function emit(task: string) {
    if (emitted.has(task)) {
      return
    }
    emitted.add(task)
    result.push(
      ...taskRows(
        task,
        timelines.get(task) ?? [],
        task === pending && !answers.has(task),
        answers.get(task),
        labels
      )
    )
  }
  for (const m of messages) {
    if (m.task_id && answers.get(m.task_id) === m) {
      emit(m.task_id)
    }
    const content =
      m.content || m.failure_reason || (m.message_kind === 'no_response' ? labels.noResponse : '')
    if (content) {
      result.push({
        id: m.id,
        role: m.failure_reason
          ? 'system'
          : m.role === 'user' || m.role === 'assistant'
            ? m.role
            : 'system',
        blocks: [{ type: 'text', text: content }],
        timestamp: m.created_at ? Date.parse(m.created_at) : null,
        source: 'transcript'
      })
    }
    if (m.task_id && !answers.has(m.task_id) && lastInputs.get(m.task_id) === m.id) {
      emit(m.task_id)
    }
  }
  if (pending) {
    emit(pending)
  }
  return result.map((row, transcriptOrder) => ({ ...row, transcriptOrder }))
}
