import { useSyncExternalStore } from 'react'
import { useAppStore } from '@/store'
import { BOTS_GROUP_KEY } from '../../../../../shared/sidebar-list/sections/group-keys'

const key = 'orca.multica.home'
const event = 'orca:multica-home'
export function openMulticaHome(id: string): void {
  localStorage.setItem(key, id)
  const state = useAppStore.getState()
  if (state.collapsedGroups.has(BOTS_GROUP_KEY)) {
    state.toggleCollapsedGroup(BOTS_GROUP_KEY)
  }
  state.setActiveView('multica')
  window.dispatchEvent(new Event(event))
}
function subscribe(listener: () => void): () => void {
  window.addEventListener(event, listener)
  return () => window.removeEventListener(event, listener)
}
export function useMulticaHomeId(): string | null {
  return useSyncExternalStore(subscribe, () => localStorage.getItem(key))
}
