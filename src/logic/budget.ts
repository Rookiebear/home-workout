// 持ち時間による削減。A1/A2 の組はまとめて扱う
import { BUDGET_MIN_SETS, TIME } from '../config/defaults'
import type { Exercise } from './types'

export interface BudgetItem {
  exerciseId: string
  sets: number
  restSec: number
}

/** 1種目、または交互に行う2種目。セット数はそろえる */
export type Block = BudgetItem[]

const workSec = (ex: Exercise | undefined) => (ex?.perSide ? TIME.perSideWorkSec : TIME.workSec)

/** 準備運動＋各組（切り替え＋セット数×（動作＋1組ごとの休憩）） */
export function estimateSeconds(blocks: Block[], exMap: Map<string, Exercise>): number {
  const live = blocks.filter((b) => b.length > 0)
  if (!live.length) return 0
  return (
    TIME.warmupMin * 60 +
    live.reduce((sum, b) => {
      const sets = Math.max(...b.map((i) => i.sets))
      const work = b.reduce((n, i) => n + workSec(exMap.get(i.exerciseId)), 0)
      const rest = Math.max(...b.map((i) => i.restSec))
      return sum + TIME.switchSec + sets * (work + rest)
    }, 0)
  )
}

export const estimateMinutes = (blocks: Block[], exMap: Map<string, Exercise>) => Math.round(estimateSeconds(blocks, exMap) / 60)

export interface Cut {
  exerciseId: string
  sets: number
  removed: boolean
}

/**
 * 持ち時間を超える分を削る：
 *   1. 単関節種目のセット（2セットまで）  2. 単関節種目そのもの
 *   3. 多関節種目のセット（2セットまで）  4. 後ろの多関節種目（最初の組は残す）
 * どの段階でも後ろの組から削る
 */
export function trimToBudget(blocks: Block[], budgetMin: number, exMap: Map<string, Exercise>): { blocks: Block[]; cuts: Cut[]; over: boolean } {
  const limit = budgetMin * 60
  let list = blocks.map((b) => b.map((i) => ({ ...i })))
  const cuts = new Map<string, Cut>()
  const fits = () => estimateSeconds(list, exMap) <= limit
  const iso = (b: Block) => b.every((i) => exMap.get(i.exerciseId)?.isolation)
  const note = (i: BudgetItem, sets: number, removed = false) => {
    const c = cuts.get(i.exerciseId) ?? { exerciseId: i.exerciseId, sets: 0, removed: false }
    c.sets += sets
    c.removed ||= removed
    cuts.set(i.exerciseId, c)
  }
  const shave = (pick: (b: Block) => boolean) => {
    for (let changed = true; changed && !fits(); ) {
      changed = false
      for (let k = list.length - 1; k >= 0 && !fits(); k--) {
        const b = list[k]
        if (!pick(b) || b.every((i) => i.sets <= BUDGET_MIN_SETS)) continue
        for (const i of b)
          if (i.sets > BUDGET_MIN_SETS) {
            i.sets--
            note(i, 1)
          }
        changed = true
      }
    }
  }
  const drop = (pick: (b: Block, k: number) => boolean) => {
    for (let k = list.length - 1; k >= 0 && !fits(); k--) {
      if (!pick(list[k], k)) continue
      for (const i of list[k]) note(i, i.sets, true)
      list = list.filter((_, x) => x !== k)
    }
  }

  shave(iso)
  drop(iso)
  shave((b) => !iso(b))
  drop((_, k) => k > 0)
  return { blocks: list, cuts: [...cuts.values()], over: !fits() }
}
