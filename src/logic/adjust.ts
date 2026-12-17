// 痛み・ブランク復帰・デロードによる調整。どれも日付を引数で受け取る純粋関数
import { DELOAD, GLOBAL_GAP_DAYS, JOINT_LABEL, PAIN, RETURN_RULES } from '../config/defaults'
import { addDays, daysBetween } from './dates'
import type { Suggestion } from './progress'
import type { Adjust, Exercise, Joint, Pain, Settings } from './types'
import { isFixed, roundDown } from './weights'

// ── 痛み ─────────────────────────────────────────────────

export function activePains(pains: Pain[], today: string): Pain[] {
  return pains.filter((p) => p.startDate <= today && (!p.endDate || p.endDate > today))
}

export type PainAction =
  | { action: 'ok' }
  | { action: 'lighten'; joint: Joint; adjust: Adjust }
  | { action: 'exclude'; joint: Joint; level: Pain['level'] }

/**
 * 判定表（家トレは種目が決まっているので、置き換えはせず軽くするか外す）：
 * - 軽い：負担2以上 → 重量80%・余力+1
 * - 中程度：負担2以上 → 外す、負担1 → 重量80%
 * - 強い：負担1以上 → 外す
 * 複数の痛みは強い方の動きを取る
 */
export function painAction(ex: Exercise, pains: Pain[]): PainAction {
  let result: PainAction = { action: 'ok' }
  for (const p of pains) {
    const stress = ex.jointStress[p.joint] ?? 0
    const where = JOINT_LABEL[p.joint]
    let next: PainAction = { action: 'ok' }
    if (p.level === 'severe' && stress >= PAIN.severe.excludeAt) next = { action: 'exclude', joint: p.joint, level: p.level }
    else if (p.level === 'moderate') {
      if (stress >= PAIN.moderate.excludeAt) next = { action: 'exclude', joint: p.joint, level: p.level }
      else if (stress >= PAIN.moderate.lightenAt)
        next = { action: 'lighten', joint: p.joint, adjust: { kind: 'pain', label: `${where}の負担を軽く`, weightFactor: PAIN.moderate.weight } }
    } else if (p.level === 'light' && stress >= PAIN.light.lightenAt) {
      next = {
        action: 'lighten',
        joint: p.joint,
        adjust: { kind: 'pain', label: `${where}の負担を軽く`, weightFactor: PAIN.light.weight, rirPlus: PAIN.light.rirPlus },
      }
    }
    if (next.action === 'exclude' && result.action !== 'exclude') result = next
    else if (next.action === 'lighten') {
      if (result.action === 'ok') result = next
      else if (result.action === 'lighten') {
        const a: Adjust = result.adjust
        const b: Adjust = next.adjust
        result = {
          action: 'lighten',
          joint: result.joint,
          adjust: {
            ...a,
            weightFactor: Math.min(a.weightFactor ?? 1, b.weightFactor ?? 1),
            rirPlus: Math.max(a.rirPlus ?? 0, b.rirPlus ?? 0) || undefined,
          },
        }
      }
    }
  }
  return result
}

/** 解除後の初回は、その関節に関わる種目を重量90%から再開 */
export function releaseAdjust(ex: Exercise, pains: Pain[], lastDone: string | undefined, today: string): Adjust | undefined {
  const released = pains.filter((p) => p.endDate && p.endDate <= today && (ex.jointStress[p.joint] ?? 0) >= 1)
  const hit = released.find((p) => lastDone !== undefined && lastDone < (p.endDate as string))
  if (!hit) return undefined
  return { kind: 'release', label: `${JOINT_LABEL[hit.joint]}の痛みから再開`, weightFactor: PAIN.releaseWeight }
}

// ── ブランク復帰 ─────────────────────────────────────────

/** 最後のトレーニングから2週以上空いていれば、その空白の直前の実施日 */
export function globalGap(lastSessionDate: string | undefined, today: string): string | undefined {
  if (!lastSessionDate) return undefined
  return daysBetween(lastSessionDate, today) >= GLOBAL_GAP_DAYS ? lastSessionDate : undefined
}

/**
 * 復帰を選んだあと、その種目の最初の1回だけ重量を下げる（下げた記録が新しい起点になる）。
 * 2–4週：90%、1–3か月：80%、3か月以上：ドキュメントの開始重量
 */
export function returnAdjust(restart: Settings['restart'], dates: string[]): Adjust | undefined {
  if (!restart || dates.length === 0) return undefined
  if (dates[0] >= restart.from) return undefined
  const rule = [...RETURN_RULES].reverse().find((r) => restart.gapDays >= r.minDays)
  if (!rule) return undefined
  if (rule.weight === null) return { kind: 'return', label: `${rule.label}・開始重量から`, reset: true }
  return { kind: 'return', label: rule.label, weightFactor: rule.weight }
}

// ── デロード ─────────────────────────────────────────────

export function deloadActive(settings: Pick<Settings, 'deload'>, today: string): boolean {
  return !!settings.deload && settings.deload.start <= today && today <= settings.deload.end
}

export function deloadAdjust(): Adjust {
  return { kind: 'deload', label: 'デロード', weightFactor: DELOAD.weightFactor, setsFactor: DELOAD.setsFactor }
}

export interface DeloadAdvice {
  due: boolean
  reason?: 'weeks' | 'stall'
  weeks?: number
}

/** 2週以上の空白は休養とみなし、デロードの6週をそこから数え直す */
export function lastBreakEnd(dates: string[], today: string): string | undefined {
  if (dates.length === 0) return undefined
  if (daysBetween(dates[0], today) >= GLOBAL_GAP_DAYS) return today
  for (let i = 0; i + 1 < dates.length; i++) {
    if (daysBetween(dates[i + 1], dates[i]) >= GLOBAL_GAP_DAYS) return dates[i]
  }
  return dates[dates.length - 1]
}

/** 6週ごと、または伸びなしの種目が全体の3分の1を超えたら提案する */
export function deloadAdvice(args: {
  today: string
  settings: Pick<Settings, 'deload' | 'lastDeloadEnd' | 'deloadSnoozeUntil'>
  firstSessionDate?: string
  stalled: number
  total: number
}): DeloadAdvice {
  const { today, settings } = args
  if (deloadActive(settings, today)) return { due: false }
  if (settings.deloadSnoozeUntil && today <= settings.deloadSnoozeUntil) return { due: false }
  if (args.firstSessionDate && daysBetween(args.firstSessionDate, today) === 0) return { due: false }
  if (args.total > 0 && args.stalled / args.total > DELOAD.stallShare) return { due: true, reason: 'stall' }
  const from = [settings.lastDeloadEnd, args.firstSessionDate].filter((d): d is string => !!d).sort().pop()
  if (!from) return { due: false }
  const weeks = Math.floor(daysBetween(from, today) / 7)
  return weeks >= DELOAD.everyWeeks ? { due: true, reason: 'weeks', weeks } : { due: false }
}

export function deloadWindow(today: string): { start: string; end: string } {
  return { start: today, end: addDays(today, DELOAD.days - 1) }
}

// ── 適用 ─────────────────────────────────────────────────

export function adjustSets(sets: number, adjusts: Adjust[]): number {
  const f = adjusts.reduce((x, a) => x * (a.setsFactor ?? 1), 1)
  return f === 1 ? sets : Math.max(1, Math.round(sets * f))
}

export function adjustRir(rir: [number, number], adjusts: Adjust[]): [number, number] {
  const p = adjusts.reduce((n, a) => n + (a.rirPlus ?? 0), 0)
  return [rir[0] + p, rir[1] + p]
}

/** 提案の重量に掛けて、段階に切り捨てる */
export function applyWeightAdjusts(s: Suggestion, adjusts: Adjust[], ex: Exercise, weights: number[]): Suggestion {
  if (adjusts.length === 0 || isFixed(weights) || s.weight <= 0) return s
  let w = s.weight
  if (adjusts.some((a) => a.reset)) w = Math.min(w, roundDown(ex.startWeight, weights))
  const f = adjusts.reduce((x, a) => x * (a.weightFactor ?? 1), 1)
  if (f < 1) w = roundDown(w * f, weights)
  return w === s.weight ? s : { ...s, weight: w }
}
