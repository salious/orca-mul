import { useEffect, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { MulticaChoice } from './MulticaBotPicker'
import type {
  MulticaApi,
  MulticaBot,
  MulticaItem
} from '../../../../../shared/multica/bot-contract'

export function MulticaBotIssues({
  bot,
  api,
  busy,
  act,
  setError
}: {
  bot: MulticaBot
  api: MulticaApi
  busy: boolean
  act: (action: () => Promise<void>) => Promise<void>
  setError: (message: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [showIssues, setShowIssues] = useState(false)
  const [issues, setIssues] = useState<MulticaItem[]>([])
  const [offset, setOffset] = useState(0)
  const [issue, setIssue] = useState('')
  const [issueDraft, setIssueDraft] = useState('')
  const [revision, setRevision] = useState(0)
  const [outcome, setOutcome] = useState('')
  useEffect(() => {
    if (!showIssues) {
      return
    }
    let timer: ReturnType<typeof setTimeout>
    const off = api.onChanged((id) => {
      if (id === bot.workspace.id) {
        clearTimeout(timer)
        timer = setTimeout(() => setRevision((i) => i + 1), 250)
      }
    })
    return () => {
      off()
      clearTimeout(timer)
    }
  }, [api, bot.workspace.id, showIssues])
  useEffect(() => {
    if (!showIssues) {
      return
    }
    let current = true
    void api
      .issues(bot.id, offset)
      .then((rows) => {
        if (current) {
          setIssues(rows)
        }
      })
      .catch((e) => {
        if (current) {
          setError(String(e))
        }
      })
    return () => {
      current = false
    }
  }, [api, bot.id, offset, showIssues, revision, setError])
  function page(next: number): void {
    setIssues([])
    setIssue('')
    setOutcome('')
    setOffset(next)
  }
  return showIssues ? (
    <div className="grid gap-2">
      <MulticaChoice
        label={t('multica.issue', 'Workspace issue')}
        rows={issues}
        value={issue}
        change={(id) => {
          setIssue(id)
          setOutcome('')
        }}
      />
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy || offset === 0}
          onClick={() => page(offset - 50)}
        >
          {t('multica.previous', 'Previous')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy || issues.length < 50}
          onClick={() => page(offset + 50)}
        >
          {t('multica.next', 'Next')}
        </Button>
        <Button
          size="sm"
          disabled={busy || !issue}
          onClick={() =>
            void act(async () => {
              setOutcome(await api.assign(bot.id, issue))
              setRevision((i) => i + 1)
            })
          }
        >
          {t('multica.assign', 'Assign to bot')}
        </Button>
      </div>
      {issue && (
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            void act(async () => {
              openAppHttpLink(await api.issueUrl(bot.id, issue))
            })
          }
        >
          {t('multica.openIssue', 'View issue and run results')}
        </Button>
      )}
      <input
        className="rounded border bg-background px-2 py-1 text-sm"
        aria-label={t('multica.issueDraft', 'Issue title or comment')}
        placeholder={t('multica.issueDraft', 'Issue title or comment')}
        value={issueDraft}
        onChange={(e) => setIssueDraft(e.target.value)}
      />
      <div className="flex gap-2">
        <Button
          size="sm"
          disabled={busy || !issueDraft.trim()}
          onClick={() =>
            void act(async () => {
              const row = await api.createIssue(bot.id, issueDraft)
              setIssues((old) => [row, ...old.filter((i) => i.id !== row.id)])
              setIssue(row.id)
              setIssueDraft('')
              setOutcome('')
            })
          }
        >
          {t('multica.createIssue', 'Create issue')}
        </Button>
        <Button
          size="sm"
          disabled={busy || !issue || !issueDraft.trim()}
          onClick={() =>
            void act(async () => {
              await api.commentIssue(bot.id, issue, issueDraft)
              setIssueDraft('')
              setOutcome(t('multica.commented', 'Comment added'))
            })
          }
        >
          {t('multica.addComment', 'Add comment')}
        </Button>
      </div>
      {outcome && (
        <p role="status" className="text-xs">
          {outcome}
        </p>
      )}
    </div>
  ) : (
    <Button variant="outline" onClick={() => setShowIssues(true)}>
      {t('multica.chooseIssue', 'Choose an issue')}
    </Button>
  )
}
