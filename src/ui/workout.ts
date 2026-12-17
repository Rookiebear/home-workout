// 保存データと純粋なロジックをつなぐ。複数の画面から使う
import { db, updateSettings } from '../db/db'
import { prescribe as prescribeLogic, type DayContext, type PreparedDay, type Prescription } from '../logic/day'
import { done, stageOf } from '../logic/progress'
import type { Adjust, Session, SessionEntry, SetRecord, Stage } from '../logic/types'
import { formatKg } from '../logic/weights'
import type { AppData } from './hooks'

export type { Prescription }

export function currentStage(data: AppData, today: string): Stage {
  return stageOf(data.settings.programStart, today)
}

export function dayContext(data: AppData, today: string, stage: Stage, excludeSessionId?: number): DayContext {
  return { exMap: data.exMap, settings: data.settings, pains: data.pains, sessions: data.sessions, today, stage, excludeSessionId }
}

export function prescribe(data: AppData, entry: SessionEntry, stage: Stage, excludeSessionId?: number): Prescription | undefined {
  const ex = data.exMap.get(entry.exerciseId)
  if (!ex) return undefined
  return prescribeLogic(ex, entry.plannedSets, entry.adjust ?? [], { sessions: data.sessions, settings: data.settings, stage, excludeSessionId })
}

export async function startSession(data: AppData, day: PreparedDay, date: string, stage: Stage): Promise<number> {
  // 初めてのトレーニングの日を、再開段階の1週目の初日にする
  if (!data.settings.programStart) await updateSettings({ programStart: date })
  const session: Session = {
    date,
    startedAt: Date.now(),
    status: 'active',
    dayKey: day.key,
    stage,
    note: '',
    entries: day.entries,
  }
  return db.sessions.add(session)
}

/** 調整の短い表示。例：「デロード・重量90%」 */
export function adjustLabel(adjust: Adjust[] | undefined): string {
  if (!adjust?.length) return ''
  return adjust
    .map((a) => {
      const parts = [a.label]
      if (a.weightFactor && a.weightFactor < 1) parts.push(`重量${Math.round(a.weightFactor * 100)}%`)
      if (a.rirPlus) parts.push(`余力+${a.rirPlus}`)
      return parts.join('・')
    })
    .join(' / ')
}

export function formatSets(sets: SetRecord[]): string {
  const w = done(sets)
  if (!w.length) return ''
  const kg = (x: number) => (x > 0 ? `${formatKg(x)} kg` : '自重')
  if (w.every((s) => s.weight === w[0].weight)) return `${kg(w[0].weight)} × ${w.map((s) => s.reps).join(', ')}`
  return w.map((s) => `${s.weight > 0 ? formatKg(s.weight) : '自重'}×${s.reps}`).join(', ')
}

export function formatReps(reps: number[]): string {
  return reps.every((r) => r === reps[0]) ? String(reps[0] ?? '') : reps.join(', ')
}

export function formatShortDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number)
  return `${m}/${d}`
}

export function restLabel(sec: number): string {
  if (sec < 60) return `${sec}秒`
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return s ? `${m}分${s}秒` : `${m}分`
}

/** A1/A2 の印。組の中での順番 */
export function pairTag(entries: SessionEntry[], index: number): string | undefined {
  const e = entries[index]
  if (e.group === undefined) return undefined
  const members = entries.map((x, i) => ({ x, i })).filter((m) => m.x.group === e.group)
  if (members.length < 2) return undefined
  const letter = String.fromCharCode(65 + [...new Set(entries.filter((x) => x.group !== undefined).map((x) => x.group))].indexOf(e.group))
  return `${letter}${members.findIndex((m) => m.i === index) + 1}`
}
