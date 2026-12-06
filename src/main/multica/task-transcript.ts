import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import type { MulticaTaskFrame } from '../../shared/multica/bot-contract'
import { account, binding } from './bot-store'
import { multicaRequest, MulticaHttpError } from './client'
import { transcriptView } from './transcript-view'

export const taskFrame = lazyZodSchema(() =>
  z
    .object({
      task_id: z.uuid(),
      seq: z.number().int().nonnegative(),
      type: z.string(),
      call_id: z.string().optional(),
      tool: z.string().optional(),
      created_at: z.string().optional(),
      content: z.string().optional(),
      input: z.record(z.string(), z.unknown()).optional(),
      output: z.string().optional(),
      output_truncated: z.boolean().optional(),
      details_hidden: z.boolean().optional()
    })
    .transform((row) =>
      row.details_hidden
        ? {
            task_id: row.task_id,
            seq: row.seq,
            type: row.type,
            tool: row.tool,
            call_id: row.call_id,
            created_at: row.created_at,
            details_hidden: true
          }
        : row
    )
)

export async function taskFrames(
  id: string,
  chat: string,
  task: string,
  since?: number
): Promise<MulticaTaskFrame[] | null> {
  const bot = await binding(id)
  const view = transcriptView(bot, bot.workspace.id)
  if (!view || view.bot !== id || view.chat !== chat || !view.tasks.has(task)) {
    return null
  }
  try {
    const query = since === undefined ? '' : `?since=${since}`
    const rows = await multicaRequest(
      await account(bot),
      `tasks/${task}/messages${query}`,
      bot.workspace.id
    )
    if (view !== transcriptView(bot, bot.workspace.id)) {
      return null
    }
    return taskFrame
      .array()
      .parse(rows)
      .filter((row) => row.task_id === task)
  } catch (error) {
    if (error instanceof MulticaHttpError && [401, 403, 404, 410].includes(error.status)) {
      view.tasks.delete(task)
      return null
    }
    throw error
  }
}
