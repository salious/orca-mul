import { describe, expect, it } from 'vitest'
import { multicaTranscript } from './multica-transcript'
import type { MulticaTaskFrame, MulticaMessage } from '../../../../../shared/multica/bot-contract'

const labels = {
  hidden: 'restricted',
  truncated: 'truncated',
  unknown: 'unknown',
  noResponse: 'no text'
}
const task = 'run'
const input: MulticaMessage = { id: 'input', role: 'user', content: 'question', task_id: task }
function replay(
  frames: Omit<MulticaTaskFrame, 'seq' | 'task_id'>[],
  final?: Partial<MulticaMessage>
) {
  const messages = final
    ? [input, { id: 'answer', role: 'assistant', content: 'answer', task_id: task, ...final }]
    : [input]
  return multicaTranscript(
    messages,
    new Map([[task, frames.map((frame, index) => ({ ...frame, seq: index + 1, task_id: task }))]]),
    final ? undefined : task,
    labels
  )
}
describe('Multica task transcript', () => {
  it('keeps parallel calls at their original positions when results arrive in reverse order', () => {
    const rows = replay([
      { type: 'tool_use', tool: 'Read', call_id: 'a' },
      { type: 'tool_use', tool: 'Read', call_id: 'b' },
      { type: 'tool_result', call_id: 'b', output: 'B', output_truncated: true },
      { type: 'tool_result', call_id: 'a', output: 'A', output_truncated: false }
    ])
    expect(rows[1].blocks[1]).toMatchObject({ callId: 'run:a', output: 'A' })
    expect(rows[2].blocks[1]).toMatchObject({ callId: 'run:b', output: 'B\n\ntruncated' })
  })
  it('retains progress separated from the final text by the result of an earlier call', () => {
    const rows = replay(
      [
        { type: 'tool_use', tool: 'Read', call_id: 'a' },
        { type: 'text', content: 'Progress' },
        { type: 'tool_result', call_id: 'a', output: 'done' },
        { type: 'text', content: 'draft' }
      ],
      {}
    )
    expect(rows.map((r) => r.blocks[0])).toContainEqual({ type: 'text', text: 'Progress' })
    expect(JSON.stringify(rows)).not.toContain('draft')
  })
  it('keeps ambiguous legacy results separate and does not expose restricted inputs or outputs', () => {
    const rows = replay([
      { type: 'tool_use', tool: 'Read' },
      { type: 'tool_use', tool: 'Read' },
      { type: 'tool_result', tool: 'Read', output: 'legacy' },
      { type: 'tool_use', tool: 'Write', details_hidden: true, input: { path: 'SECRET' } },
      { type: 'tool_result', tool: 'Write', output: 'SECRET' }
    ])
    expect(rows[1].blocks).toHaveLength(1)
    expect(rows[2].blocks).toHaveLength(1)
    expect(rows[3].blocks[0]).toMatchObject({ output: 'legacy\n\nunknown' })
    expect(rows[4].blocks[1]).toMatchObject({ output: 'restricted' })
    expect(JSON.stringify(rows)).not.toContain('SECRET')
  })
  it('preserves progress and errors, coalesces fragments and settles the answer once', () => {
    const rows = replay(
      [
        { type: 'text', content: 'Pro' },
        { type: 'text', content: 'gress' },
        { type: 'thinking', content: 'Summary' },
        { type: 'tool_use', tool: 'Read' },
        { type: 'error', content: 'failed' },
        { type: 'text', content: 'draft' }
      ],
      {}
    )
    expect(rows.map((r) => r.role)).toEqual([
      'user',
      'assistant',
      'reasoning',
      'assistant',
      'system',
      'assistant'
    ])
    expect(rows[1].blocks).toEqual([{ type: 'text', text: 'Progress' }])
    expect(rows[3].blocks[0]).toMatchObject({ state: 'failed', endedAs: 'unverifiable' })
    expect(JSON.stringify(rows)).not.toContain('draft')
    expect(rows.at(-1)?.blocks).toEqual([{ type: 'text', text: 'answer' }])
  })
})
