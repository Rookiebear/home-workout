// 1日分のメニューを、段階と今日の状態（痛み・復帰・デロード・持ち時間）に合わせて整える
import { STAGES } from '../config/defaults'
import { PROGRAM } from '../config/program'
import {
  activePains,
  adjustRir,
  adjustSets,
  applyWeightAdjusts,
  deloadActive,
  deloadAdjust,
  painAction,
  releaseAdjust,
  returnAdjust,
} from './adjust'
import { trimToBudget, type Cut } from './budget'
import { doneDates, historyFor, suggest, type HistoryEntry, type Suggestion } from './progress'
import type { Adjust, DayKey, Exercise, Joint, Pain, Session, SessionEntry, Settings, Stage } from './types'
import { weightsFor } from './weights'

export interface DayContext {
  exMap: Map<string, Exercise>
  settings: Settings
  pains: Pain[]
  sessions: Session[]
  today: string
  stage: Stage
  excludeSessionId?: number
}

export interface Prescription {
  ex: Exercise
  weights: number[]
  /** 調整後の提案 */
  suggestion: Suggestion
  /** 調整前の提案 */
  base: Suggestion
  history: HistoryEntry[]
}

/** 重量・回数の提案。セット数は調整済みの値を受け取る */
export function prescribe(ex: Exercise, sets: number, adjust: Adjust[], ctx: Pick<DayContext, 'sessions' | 'settings' | 'stage' | 'excludeSessionId'>): Prescription {
  const weights = weightsFor(ex, ctx.settings)
  const history = historyFor(ctx.sessions, ex.id, ctx.excludeSessionId)
  const base = suggest({ ex, history, stage: ctx.stage, sets, weights })
  const suggestion = applyWeightAdjusts(base, adjust, ex, weights)
  return { ex, weights, suggestion, base, history }
}

export interface PreparedDay {
  key: DayKey
  entries: SessionEntry[]
  excluded: { exerciseId: string; joint: Joint }[]
  cuts: Cut[]
  over: boolean
  /** 強い痛みのある関節 */
  severe: Joint[]
}

/** ある種目に今日かける調整（痛みで外すかどうかは prepareDay が先に決める） */
export function adjustsFor(ex: Exercise, ctx: DayContext, painAdjust?: Adjust): Adjust[] {
  const dates = doneDates(ctx.sessions, ex.id, ctx.excludeSessionId)
  const list: (Adjust | undefined)[] = [
    returnAdjust(ctx.settings.restart, dates),
    painAdjust,
    releaseAdjust(ex, ctx.pains, dates[0], ctx.today),
    deloadActive(ctx.settings, ctx.today) ? deloadAdjust() : undefined,
  ]
  return list.filter((a): a is Adjust => !!a)
}

/** 1種目分の記録の枠。段階のセット数・余力に、調整と提案（24kg到達後の回数範囲）を反映する */
export function makeEntry(ex: Exercise, ctx: DayContext, painAdjust?: Adjust, group?: number): SessionEntry {
  const stage = STAGES[ctx.stage]
  const adjust = adjustsFor(ex, ctx, painAdjust)
  const sets = adjustSets(stage.sets ?? ex.sets, adjust)
  const p = prescribe(ex, sets, adjust, ctx)
  return {
    exerciseId: ex.id,
    group,
    repMin: p.suggestion.repMin,
    repMax: p.suggestion.repMax,
    targetRir: adjustRir(p.suggestion.endurance ? [0, 1] : stage.rir, adjust),
    restSec: ex.restSec,
    plannedSets: sets,
    endurance: p.suggestion.endurance || undefined,
    adjust: adjust.length ? adjust : undefined,
    sets: [],
  }
}

/** 手順：痛みで外す → 段階・調整 → 持ち時間で削る */
export function prepareDay(key: DayKey, ctx: DayContext, budgetMin?: number): PreparedDay {
  const day = PROGRAM.find((d) => d.key === key) ?? PROGRAM[0]
  const pains = activePains(ctx.pains, ctx.today)
  const excluded: PreparedDay['excluded'] = []
  const blocks: SessionEntry[][] = []

  day.blocks.forEach((ids, bi) => {
    const block: SessionEntry[] = []
    for (const id of ids) {
      const ex = ctx.exMap.get(id)
      if (!ex) continue
      const pa = painAction(ex, pains)
      if (pa.action === 'exclude') {
        excluded.push({ exerciseId: id, joint: pa.joint })
        continue
      }
      block.push(makeEntry(ex, ctx, pa.action === 'lighten' ? pa.adjust : undefined, ids.length > 1 ? bi : undefined))
    }
    // 組の片方が外れたら、残りは1種目として行う
    if (block.length === 1) block[0] = { ...block[0], group: undefined }
    if (block.length) blocks.push(block)
  })

  let cuts: Cut[] = []
  let over = false
  let final = blocks
  if (budgetMin !== undefined) {
    const r = trimToBudget(
      blocks.map((b) => b.map((e) => ({ exerciseId: e.exerciseId, sets: e.plannedSets, restSec: e.restSec }))),
      budgetMin,
      ctx.exMap,
    )
    const left = new Map(r.blocks.flat().map((i) => [i.exerciseId, i.sets]))
    final = blocks.map((b) => b.filter((e) => left.has(e.exerciseId)).map((e) => ({ ...e, plannedSets: left.get(e.exerciseId)! }))).filter((b) => b.length)
    cuts = r.cuts
    over = r.over
  }
  const severe = [...new Set(pains.filter((p) => p.level === 'severe').map((p) => p.joint))]
  return { key: day.key, entries: final.flat(), excluded, cuts, over, severe }
}

/** 記録の枠を組ごとにまとめる（表示と持ち時間の見積もりに使う） */
export function groupEntries(entries: SessionEntry[]): SessionEntry[][] {
  const out: SessionEntry[][] = []
  for (const e of entries) {
    const prev = out[out.length - 1]
    if (e.group !== undefined && prev && prev[0].group === e.group) prev.push(e)
    else out.push([e])
  }
  return out
}

// ── セッション中の順番 ───────────────────────────────────

const doneCount = (e: SessionEntry) => e.sets.length

/**
 * 1セット記録したあと、次にどの種目を見せるか、休憩を始めるか。
 * - A1/A2 の組：相方の方が少なければ休憩なしで相方へ。そろったら休憩して、組の残っている最初の種目へ
 * - 1種目：休憩して同じ種目
 */
export function afterSet(entries: SessionEntry[], index: number): { next: number; rest: boolean } {
  const cur = entries[index]
  if (cur.group === undefined) return { next: index, rest: true }
  const members = entries.map((e, i) => ({ e, i })).filter((m) => m.e.group === cur.group)
  const order = [...members.filter((m) => m.i > index), ...members.filter((m) => m.i < index)]
  const partner = order.find((m) => doneCount(m.e) < doneCount(cur) && doneCount(m.e) < m.e.plannedSets)
  if (partner) return { next: partner.i, rest: false }
  const open = members.find((m) => doneCount(m.e) < m.e.plannedSets)
  return { next: open ? open.i : index, rest: true }
}

/** 最初の、まだセットが残っている種目 */
export function firstOpen(entries: SessionEntry[]): number {
  const i = entries.findIndex((e) => doneCount(e) < e.plannedSets)
  return i < 0 ? Math.max(0, entries.length - 1) : i
}
