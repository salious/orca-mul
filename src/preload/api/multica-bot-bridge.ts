import { ipcRenderer } from 'electron'
import type { MulticaApi } from '../../shared/multica/bot-contract'

export const multicaBotApi: MulticaApi = {
  directory: () => ipcRenderer.invoke('multicaBots:directory'),
  connect: (origin, token) => ipcRenderer.invoke('multicaBots:connect', origin, token),
  disconnect: () => ipcRenderer.invoke('multicaBots:disconnect'),
  workspaces: (connection) => ipcRenderer.invoke('multicaBots:workspaces', connection),
  agents: (connection, workspace) =>
    ipcRenderer.invoke('multicaBots:agents', connection, workspace),
  bind: (connection, workspace, agent, alias) =>
    ipcRenderer.invoke('multicaBots:bind', connection, workspace, agent, alias),
  refresh: (bot) => ipcRenderer.invoke('multicaBots:refresh', bot),
  unlink: (bot) => ipcRenderer.invoke('multicaBots:unlink', bot),
  newChat: (bot) => ipcRenderer.invoke('multicaBots:newChat', bot),
  chats: (bot) => ipcRenderer.invoke('multicaBots:chats', bot),
  issueUrl: (bot, issue) => ipcRenderer.invoke('multicaBots:issueUrl', bot, issue),
  messages: (bot, chat) => ipcRenderer.invoke('multicaBots:messages', bot, chat),
  send: (bot, chat, message, submission) =>
    ipcRenderer.invoke('multicaBots:send', bot, chat, message, submission),
  issues: (bot, offset) => ipcRenderer.invoke('multicaBots:issues', bot, offset),
  assign: (bot, issue) => ipcRenderer.invoke('multicaBots:assign', bot, issue)
}
