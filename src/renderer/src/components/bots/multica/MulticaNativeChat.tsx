import { useEffect, useMemo, useRef } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import type { MulticaApi, MulticaBot } from '../../../../../shared/multica/bot-contract'
import { multicaTranscript } from './multica-transcript'
import { botFallback } from '../../../../../shared/bots/bot-avatar-fallback'
import { parseBotAvatar } from '../../../../../shared/bot-avatar'
import { BOT_MASCOT_URLS } from '../bot-mascots'
import { BotAvatarTile } from '../BotAvatar'
import { NativeChatSurface, NativeChatSurfaceFindBar } from '../../native-chat/NativeChatSurface'
import { useNativeChatSurface } from '../../native-chat/use-native-chat-surface'
import { NativeChatMessageList } from '../../native-chat/NativeChatMessageList'
import { NativeChatComposer } from '../../native-chat/composer/NativeChatComposer'
import type { NativeChatComposerHandle } from '../../native-chat/composer/native-chat-composer-types'
import type { NativeChatStructuredComposerTransport } from '../../native-chat/composer/submit/native-chat-structured-composer-transport'
import type { NativeChatLiveSession } from '../../native-chat/session/terminal/read/native-chat-live-session-contract'
import { useNativeChatRevealLatest } from '../../native-chat/messages/actions/use-native-chat-reveal-latest'
import { NativeChatEmptyState } from '../../native-chat/host-access/NativeChatEmptyState'
import { useMulticaConversation } from './use-multica-conversation'

export function MulticaNativeChat({
  api,
  bot,
  chat,
  onSent
}: {
  api: MulticaApi
  bot: MulticaBot
  chat: string
  onSent: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const data = useMulticaConversation(
    api,
    bot.id,
    chat,
    bot.workspace.id,
    bot.greetingPending,
    onSent
  )
  const paneKey = `multica:${bot.id}:${chat}`
  const composerRef = useRef<NativeChatComposerHandle>(null)
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    composerRef.current?.focus()
    return () => {
      mounted.current = false
    }
  }, [])
  const { messageListRef, revealLatest, captureRevealLatest } = useNativeChatRevealLatest()
  const messages = useMemo(
    () =>
      multicaTranscript(data.page.messages, data.timelines, data.task?.id, {
        hidden: t('multica.hiddenDetails', 'Tool details are restricted'),
        truncated: t('multica.truncatedOutput', 'Output truncated by the runtime'),
        unknown: t('multica.unknownOutput', 'Output completeness unknown'),
        noResponse: t('multica.noResponse', 'Task finished without a text reply')
      }),
    [data.page.messages, data.timelines, data.task?.id, t]
  )
  const working = Boolean(data.task)
  const session: NativeChatLiveSession = {
    agent: 'multica',
    sessionId: chat,
    conversationKey: paneKey,
    messages,
    status: working
      ? 'working'
      : messages.length
        ? 'ready'
        : !data.loaded
          ? 'loading'
          : data.error
            ? 'error'
            : 'empty',
    hasMore: Boolean(data.page.next_cursor),
    loadingEarlier: data.paging,
    olderHistoryGeneration: 0,
    loadEarlier: data.loadEarlier,
    readPhase: data.loaded ? 'ready' : 'loading'
  }
  const surface = useNativeChatSurface({
    tabId: paneKey,
    sessionId: chat,
    isVisible: true,
    isFocusedGroup: true,
    composerRef,
    transcriptRef: messageListRef,
    fileLinkContext: null,
    composerReady: true,
    conversationShown: messages.length > 0,
    menu: { showTerminalPaneActions: false }
  })
  const avatar = parseBotAvatar(bot.avatar ?? null)
  const src =
    avatar?.kind === 'mascot'
      ? BOT_MASCOT_URLS[avatar.id]
      : bot.avatar?.startsWith('data:image/png;base64,')
        ? bot.avatar
        : null
  const identity = {
    name: bot.name,
    src,
    fallback: botFallback({ name: bot.name, avatar: bot.avatar ?? null })
  }
  const transport: NativeChatStructuredComposerTransport = {
    runtime: 'remote',
    runtimeEnvironmentId: null,
    workspaceLabel: bot.workspace.name,
    sessionId: paneKey,
    acceptsImages: false,
    supportsAttachments: false,
    capturePresentation: () => () => mounted.current,
    sendOut: data.sending,
    optionsSurface: EMPTY_CHAT_OPTIONS,
    optionSnapshot: [],
    sessionCommands: [],
    captureAdmittedReveal: captureRevealLatest,
    onSubmitted: revealLatest,
    send: async (text, attachments) => attachments.length === 0 && data.send(text),
    dispatchCommand: async () => ({ handled: false, accepted: false, error: null }),
    onError: (reason) => data.setError(reason ?? '')
  }
  return (
    <NativeChatSurface
      surface={surface}
      working={working}
      className="relative"
      data-multica-chat={chat}
    >
      <div className="relative flex min-h-0 flex-1 flex-col">
        <NativeChatSurfaceFindBar surface={surface} isVisible />
        {messages.length || working ? (
          <NativeChatMessageList
            ref={messageListRef}
            session={session}
            isWorking={working}
            stopping={data.stopping}
            expandSignal={false}
            turnBot={identity}
          />
        ) : (
          <NativeChatEmptyState
            kind={!data.loaded ? 'loading' : data.error ? 'error' : 'empty'}
            agent="multica"
            message={data.error || undefined}
            persona={{
              name: bot.name,
              icon: <BotAvatarTile src={src} fallback={identity.fallback} />,
              subtitle: bot.workspace.name
            }}
          />
        )}
      </div>
      <NativeChatComposer
        ref={composerRef}
        terminalTabId={paneKey}
        paneKey={paneKey}
        draftScopeKey={paneKey}
        targetPtyId={null}
        agent="multica"
        structuredTransport={transport}
        room={{ mentions: [], placeholder: t('multica.message', 'Message') }}
        isWorking={working}
        isStopping={data.stopping}
        onStop={() => void data.stop()}
        recallSource={{ messages }}
        notices={data.error ? [{ key: 'multica-error', kind: 'error', text: data.error }] : []}
      />
    </NativeChatSurface>
  )
}

const EMPTY_CHAT_OPTIONS: NativeChatStructuredComposerTransport['optionsSurface'] = {
  getSnapshot: () => [],
  subscribe: () => () => {},
  setOption: async () => ({ snapshot: [] }),
  invokeAction: async () => ({ snapshot: [] })
}
