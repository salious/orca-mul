export type MulticaItem = { id: string; name: string }
export type MulticaConnection = { origin: string; userId: string; name: string }
export type MulticaBot = {
  id: string
  workspace: MulticaItem & { slug: string }
  agent: MulticaItem
  name: string
}
export type MulticaDirectory = { connection: MulticaConnection | null; bots: MulticaBot[] }
export type MulticaMessage = { id: string; role: string; content: string }
export type MulticaApi = {
  directory(): Promise<MulticaDirectory>
  connect(origin: string, token: string): Promise<MulticaDirectory>
  disconnect(): Promise<void>
  workspaces(connection: MulticaConnection): Promise<MulticaItem[]>
  agents(connection: MulticaConnection, workspace: string): Promise<MulticaItem[]>
  bind(
    connection: MulticaConnection,
    workspace: string,
    agent: string,
    alias: string
  ): Promise<MulticaBot>
  refresh(bot: string): Promise<MulticaBot>
  unlink(bot: string): Promise<void>
  chats(bot: string): Promise<MulticaItem[]>
  newChat(bot: string): Promise<MulticaItem>
  issueUrl(bot: string, issue: string): Promise<string>
  messages(bot: string, chat: string): Promise<MulticaMessage[]>
  send(bot: string, chat: string, message: string, submission: string): Promise<void>
  issues(bot: string, offset: number): Promise<MulticaItem[]>
  assign(bot: string, issue: string): Promise<string>
}
