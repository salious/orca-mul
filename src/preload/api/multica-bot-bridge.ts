import { ipcRenderer } from 'electron'
import type { MulticaApi } from '../../shared/multica/bot-contract'

export const multicaBotApi: MulticaApi = {
  timelineView: (bot, chat, open) =>
    ipcRenderer.invoke('multicaBots:timelineView', bot, chat, open),
  taskFrames: (bot, chat, task, since) =>
    ipcRenderer.invoke('multicaBots:taskFrames', bot, chat, task, since),
  onTimeline(listener) {
    const receive = (_event: Electron.IpcRendererEvent, event: Parameters<typeof listener>[0]) =>
      listener(event)
    ipcRenderer.on('multicaBots:timeline', receive)
    return () => {
      ipcRenderer.removeListener('multicaBots:timeline', receive)
    }
  },
  onChanged(listener) {
    const changed = (_event: Electron.IpcRendererEvent, id: string) => listener(id)
    ipcRenderer.on('multicaBots:changed', changed)
    return () => {
      ipcRenderer.removeListener('multicaBots:changed', changed)
    }
  },
  activity: (connection, workspace) =>
    ipcRenderer.invoke('multicaBots:activity', connection, workspace),
  setUnread: (id, unread) => ipcRenderer.invoke('multicaBots:setUnread', id, unread),
  markRead: (id, chat) => ipcRenderer.invoke('multicaBots:markRead', id, chat),
  createIssue: (id, title) => ipcRenderer.invoke('multicaBots:createIssue', id, title),
  commentIssue: (id, issue, content) =>
    ipcRenderer.invoke('multicaBots:commentIssue', id, issue, content),
  browserLogin: (origin) => ipcRenderer.invoke('multicaBots:browserLogin', origin),
  cancelLogin: () => ipcRenderer.invoke('multicaBots:cancelLogin'),
  directory: () => ipcRenderer.invoke('multicaBots:directory'),
  connect: (origin, token) => ipcRenderer.invoke('multicaBots:connect', origin, token),
  disconnect: () => ipcRenderer.invoke('multicaBots:disconnect'),
  workspaces: (connection) => ipcRenderer.invoke('multicaBots:workspaces', connection),
  agents: (connection, workspace) =>
    ipcRenderer.invoke('multicaBots:agents', connection, workspace),
  bind: (connection, workspace, agent, alias, avatar) =>
    ipcRenderer.invoke('multicaBots:bind', connection, workspace, agent, alias, avatar),
  rename: (id, name) => ipcRenderer.invoke('multicaBots:rename', id, name),
  greet: (id) => ipcRenderer.invoke('multicaBots:greet', id),
  pending: (id, chat) => ipcRenderer.invoke('multicaBots:pending', id, chat),
  stop: (id, chat, task) => ipcRenderer.invoke('multicaBots:stop', id, chat, task),
  refresh: (bot) => ipcRenderer.invoke('multicaBots:refresh', bot),
  unlink: (bot) => ipcRenderer.invoke('multicaBots:unlink', bot),
  newChat: (bot) => ipcRenderer.invoke('multicaBots:newChat', bot),
  chats: (bot) => ipcRenderer.invoke('multicaBots:chats', bot),
  issueUrl: (bot, issue) => ipcRenderer.invoke('multicaBots:issueUrl', bot, issue),
  page: (id, chat, before) => ipcRenderer.invoke('multicaBots:page', id, chat, before),
  messages: (bot, chat) => ipcRenderer.invoke('multicaBots:messages', bot, chat),
  send: (bot, chat, message, submission) =>
    ipcRenderer.invoke('multicaBots:send', bot, chat, message, submission),
  issues: (bot, offset) => ipcRenderer.invoke('multicaBots:issues', bot, offset),
  assign: (bot, issue) => ipcRenderer.invoke('multicaBots:assign', bot, issue)
}
