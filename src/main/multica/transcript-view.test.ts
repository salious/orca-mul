import { expect, it } from 'vitest'
import {
  captureTaskScope,
  resetTranscriptView,
  timelineView,
  transcriptView
} from './transcript-view'

it('discards a late chat page after reauthorization even when the same chat stays mounted', async () => {
  const owner = {
    id: 'bot',
    origin: 'https://fixture.invalid',
    userId: 'one',
    workspace: { id: 'ws', name: 'workspace' },
    agent: { id: 'agent', name: 'agent' }
  }
  await timelineView(owner.id, 'chat', true)
  const stale = captureTaskScope(owner, 'chat')
  resetTranscriptView()
  stale(['old-task'])
  expect(transcriptView(owner, 'ws')).toBeUndefined()
  captureTaskScope(owner, 'chat')(['new-task'])
  expect(transcriptView(owner, 'ws')?.tasks).toEqual(new Set(['new-task']))
  expect(transcriptView({ ...owner, userId: 'two' }, 'ws')).toBeUndefined()
  expect(transcriptView(owner, 'other')).toBeUndefined()
  await timelineView(owner.id, 'chat', false)
  expect(transcriptView(owner, 'ws')).toBeUndefined()
})
