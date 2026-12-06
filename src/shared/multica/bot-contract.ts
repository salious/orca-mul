export type MulticaItem = { id: string; name: string }
export type MulticaConnection = { origin: string; userId: string; name: string }
export type MulticaBot = {
  id: string
  workspace: MulticaItem & { slug: string }
  agent: MulticaItem
  name: string
  manualUnread?: boolean
  greetingPending?: boolean
  avatar?: string | null
}
export type MulticaDirectory = { connection: MulticaConnection | null; bots: MulticaBot[] }
export type MulticaMessage = {
  id: string
  role: string
  content: string
  created_at?: string
}
export type MulticaCursor = { created_at: string; id: string }
export type MulticaPage = { messages: MulticaMessage[]; next_cursor?: MulticaCursor | null }
export type MulticaApi = {
  onChanged(listener: (workspace: string) => void): () => void
  activity(
    connection: MulticaConnection,
    workspace: string
  ): Promise<{ id: string; unread: boolean; working: boolean }[]>
  setUnread(id: string, unread: boolean): Promise<void>
  markRead(id: string, chat: string): Promise<void>
  createIssue(id: string, title: string): Promise<MulticaItem>
  commentIssue(id: string, issue: string, content: string): Promise<void>
  browserLogin(origin: string): Promise<MulticaDirectory>
  cancelLogin(): Promise<void>
  directory(): Promise<MulticaDirectory>
  connect(origin: string, token: string): Promise<MulticaDirectory>
  disconnect(): Promise<void>
  workspaces(connection: MulticaConnection): Promise<MulticaItem[]>
  agents(connection: MulticaConnection, workspace: string): Promise<MulticaItem[]>
  rename(id: string, name: string): Promise<void>
  greet(id: string): Promise<void>
  pending(id: string, chat: string): Promise<{ id: string; status: string } | null>
  stop(id: string, chat: string, task: string): Promise<void>
  bind(
    connection: MulticaConnection,
    workspace: string,
    agent: string,
    alias: string,
    avatar?: string | null
  ): Promise<MulticaBot>
  refresh(bot: string): Promise<MulticaBot>
  unlink(bot: string): Promise<void>
  chats(bot: string): Promise<MulticaItem[]>
  newChat(bot: string): Promise<MulticaItem>
  issueUrl(bot: string, issue: string): Promise<string>
  page(bot: string, chat: string, before?: MulticaCursor): Promise<MulticaPage>
  messages(bot: string, chat: string): Promise<MulticaMessage[]>
  send(bot: string, chat: string, message: string, submission: string): Promise<void>
  issues(bot: string, offset: number): Promise<MulticaItem[]>
  assign(bot: string, issue: string): Promise<string>
}
