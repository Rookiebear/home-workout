// 再開段階とダブルプログレッション。日付は引数で受け取る純粋関数
import { ENDURANCE, PROGRESSION } from '../config/defaults'
import { daysBetween } from './dates'
import type { DayKey, Exercise, Session, SetRecord, Stage } from './types'
import { isFixed, maxWeight, roundDown, stepDown, stepUp } from './weights'
import { DAY_ORDER } from '../config/program'

// ── 段階 ─────────────────────────────────────────────────

/** 1週目の初日から数えて、1週目・2週目・3週目以降 */
export function stageOf(programStart: string | undefined, today: string): Stage {
  if (!programStart) return 1
  const week = Math.floor(daysBetween(programStart, today) / 7) + 1
  return week <= 1 ? 1 : week === 2 ? 2 : 3
}

/** 次に行う日：最後に完了した日の次（A→B→C→A）。記録がなければ A */
export function nextDayKey(sessions: Session[]): DayKey {
  const last = sessions
    .filter((s) => s.status === 'done')
    .sort((a, b) => (a.date === b.date ? a.startedAt - b.startedAt : a.date < b.date ? -1 : 1))
    .pop()
  if (!last) return 'A'
  return DAY_ORDER[(DAY_ORDER.indexOf(last.dayKey) + 1) % DAY_ORDER.length]
}

// ── 履歴 ─────────────────────────────────────────────────

export interface HistoryEntry {
  date: string
  repMin: number
  repMax: number
  endurance?: boolean
  sets: SetRecord[]
}

export const done = (sets: SetRecord[]) => sets.filter((s) => s.reps > 0)
const topWeight = (sets: SetRecord[]) => Math.max(...sets.map((s) => s.weight))
const totalReps = (sets: SetRecord[]) => sets.reduce((n, s) => n + s.reps, 0)

const newestFirst = (a: Session, b: Session) => (a.date === b.date ? b.startedAt - a.startedAt : a.date < b.date ? 1 : -1)

/**
 * 重量提案に使う履歴（新しい順・完了したセッションのみ）。
 * 痛み・解除・デロードで一時的に軽くした記録は使わない。復帰で下げた記録は新しい起点として使う
 */
export function historyFor(sessions: Session[], exerciseId: string, excludeSessionId?: number): HistoryEntry[] {
  return sessions
    .filter((s) => s.status === 'done' && s.id !== excludeSessionId)
    .sort(newestFirst)
    .flatMap((s) =>
      s.entries
        .filter((e) => e.exerciseId === exerciseId && done(e.sets).length > 0)
        .filter((e) => !e.adjust?.some((a) => a.kind !== 'return'))
        .map((e) => ({ date: s.date, repMin: e.repMin, repMax: e.repMax, endurance: e.endurance, sets: done(e.sets) })),
    )
}

/** ある種目を実施した日（新しい順・重複なし）。調整した記録も含む */
export function doneDates(sessions: Session[], exerciseId: string, excludeSessionId?: number): string[] {
  const dates = sessions
    .filter((s) => s.status === 'done' && s.id !== excludeSessionId)
    .filter((s) => s.entries.some((e) => e.exerciseId === exerciseId && done(e.sets).length > 0))
    .map((s) => s.date)
  return [...new Set(dates)].sort().reverse()
}

export function lastSessionDate(sessions: Session[], excludeSessionId?: number): string | undefined {
  return sessions
    .filter((s) => s.status === 'done' && s.id !== excludeSessionId)
    .map((s) => s.date)
    .sort()
    .pop()
}

function progressed(newer: HistoryEntry, older: HistoryEntry): boolean {
  const wa = topWeight(newer.sets)
  const wb = topWeight(older.sets)
  if (wa > wb + 1e-9) return true
  if (wa < wb - 1e-9) return false
  return totalReps(newer.sets) > totalReps(older.sets)
}

/** 3回続けて伸びなし（重量も合計回数も増えていない） */
export function isStalled(history: HistoryEntry[]): boolean {
  const n = PROGRESSION.stallSessions
  if (history.length < n + 1) return false
  const head = history[0]
  const chain = history.filter((h) => !!h.endurance === !!head.endurance).slice(0, n + 1)
  if (chain.length < n + 1) return false
  for (let i = 0; i < n; i++) if (progressed(chain[i], chain[i + 1])) return false
  return true
}

// ── 提案 ─────────────────────────────────────────────────

export type SuggestionKind = 'start' | 'hold' | 'increase' | 'add_reps' | 'retry' | 'decrease' | 'top_out' | 'endurance_start' | 'endurance'

export interface Suggestion {
  kind: SuggestionKind
  /** ダンベル1個の重さ。自重は0 */
  weight: number
  /** セットごとの目標回数（左右別は片側） */
  reps: number[]
  repMin: number
  repMax: number
  /** 24kg到達後の回数を伸ばす段階 */
  endurance: boolean
  stalled: boolean
}

export function suggest(args: { ex: Exercise; history: HistoryEntry[]; stage: Stage; sets: number; weights: number[] }): Suggestion {
  const { ex, stage, sets, weights } = args
  const history = args.history.filter((h) => h.sets.length > 0)
  const fill = (n: number) => Array.from({ length: sets }, () => n)
  const perSet = (f: (prev: number) => number, from: SetRecord[]) =>
    Array.from({ length: sets }, (_, i) => f((from[i] ?? from[from.length - 1]).reps))
  const normal = { repMin: ex.repMin, repMax: ex.repMax, endurance: false }
  const endurance = { repMin: ENDURANCE.repMin, repMax: ENDURANCE.repMax, endurance: true }
  const stalled = isStalled(history)

  if (history.length === 0) {
    return { kind: 'start', weight: roundDown(ex.startWeight, weights), reps: fill(ex.repMin), ...normal, stalled: false }
  }

  const last = history[0]
  const top = topWeight(last.sets)

  // 24kg到達後：同じ重さで回数を30回まで伸ばす
  if (last.endurance) {
    const allTop = last.sets.every((s) => s.reps >= ENDURANCE.repMax)
    if (allTop) return { kind: 'top_out', weight: top, reps: fill(ENDURANCE.repMax), ...endurance, stalled }
    return { kind: 'endurance', weight: top, reps: perSet((p) => Math.min(ENDURANCE.repMax, p + 1), last.sets), ...endurance, stalled }
  }

  const clamp = (n: number) => Math.min(ex.repMax, Math.max(ex.repMin, n))

  // 1・2週目：重さは据え置き、余力を残す
  if (stage < 3) {
    return { kind: 'hold', weight: top, reps: perSet(clamp, last.sets), ...normal, stalled: false }
  }

  const allTop = last.sets.every((s) => s.reps >= ex.repMax)
  const anyBelow = last.sets.some((s) => s.reps < ex.repMin)

  if (allTop) {
    const next = stepUp(top, weights)
    if (next > top + 1e-9) return { kind: 'increase', weight: next, reps: fill(ex.repMin), ...normal, stalled }
    // 上の段階がない
    if (isFixed(weights) || top < maxWeight(weights) - 1e-9) {
      return { kind: 'top_out', weight: top, reps: fill(ex.repMax), ...normal, stalled }
    }
    return { kind: 'endurance_start', weight: top, reps: fill(ENDURANCE.repMin), ...endurance, stalled }
  }

  if (anyBelow) {
    let misses = 0
    for (const h of history) {
      if (h.endurance || Math.abs(topWeight(h.sets) - top) > 1e-9 || !h.sets.some((s) => s.reps < ex.repMin)) break
      misses++
    }
    if (misses >= PROGRESSION.dropAfterMisses && !isFixed(weights) && stepDown(top, weights) < top) {
      return { kind: 'decrease', weight: stepDown(top, weights), reps: fill(ex.repMin), ...normal, stalled }
    }
    return { kind: 'retry', weight: top, reps: fill(ex.repMin), ...normal, stalled }
  }

  return { kind: 'add_reps', weight: top, reps: perSet((p) => clamp(p + 1), last.sets), ...normal, stalled }
}

export const SUGGESTION_TEXT: Record<SuggestionKind, string> = {
  start: 'ドキュメントの開始重量（段階に合わせて軽い方に丸め）',
  hold: '再開期間は重さを据え置き、余力を残して止める',
  increase: '前回は全セットで上限に到達。1段階上げて下限から',
  add_reps: '同じ重さで各セット+1回',
  retry: '下限に届かないセットあり。同じ重さで再挑戦',
  decrease: '2回続けて下限未満。1段階下げる',
  top_out: '回数の上限に到達。片脚で行う・ゆっくり下ろすなどで難しくする',
  endurance_start: '上限の重さで全セット上限に到達。ここからは回数を20〜30回へ伸ばし、3秒かけて下ろす',
  endurance: '同じ重さで各セット+1回（30回まで）。3秒かけて下ろす',
}

export const STALLED_TEXT = '3回続けて伸びなし。デロードを検討'
