import { describe, expect, it } from 'vitest'
import { defaultDumbbellWeights, defaultSettings } from '../config/defaults'
import { EX_MAP } from '../config/program'
import { painAction, returnAdjust } from './adjust'
import { estimateMinutes, trimToBudget } from './budget'
import { afterSet, groupEntries, prepareDay, type DayContext } from './day'
import { historyFor, nextDayKey, stageOf, suggest, type HistoryEntry } from './progress'
import type { Exercise, Pain, Session, SessionEntry, SetRecord } from './types'
import { parseWeights, roundDown, stepUp, weightLabel, weightsFor } from './weights'

const W = defaultDumbbellWeights()
const ex = (id: string) => EX_MAP.get(id) as Exercise
const sets = (weight: number, ...reps: number[]): SetRecord[] => reps.map((r) => ({ weight, reps: r }))
const h = (date: string, s: SetRecord[], extra: Partial<HistoryEntry> = {}): HistoryEntry => ({ date, repMin: 8, repMax: 12, sets: s, ...extra })

describe('ダンベルの段階', () => {
  it('初期値は2.5kg刻みで上限24kg', () => {
    expect(W[0]).toBe(2.5)
    expect(W.slice(-2)).toEqual([22.5, 24])
  })
  it('ちょうどの段階がなければ軽い方に丸める', () => {
    expect(roundDown(16, W)).toBe(15)
    expect(roundDown(6, W)).toBe(5)
    expect(stepUp(22.5, W)).toBe(24)
    expect(stepUp(24, W)).toBe(24)
  })
  it('自重から始める種目は0を含む、自重のみは[0]', () => {
    expect(weightsFor(ex('db_single_leg_calf_raise'), { dumbbellWeights: W })[0]).toBe(0)
    expect(weightsFor(ex('sliding_leg_curl'), { dumbbellWeights: W })).toEqual([0])
  })
  it('×2個・×1個を区別して表示', () => {
    expect(weightLabel(15, 'pair')).toBe('15 kg ×2個')
    expect(weightLabel(10, 'both_hands')).toBe('10 kg ×1個（両手）')
    expect(weightLabel(0, 'single')).toBe('自重')
  })
  it('設定の入力を段階の一覧にする', () => {
    expect(parseWeights('5, 2.5、10 10 kg x')).toEqual([2.5, 5, 10])
  })
})

describe('再開の段階', () => {
  it('1週目・2週目・3週目以降', () => {
    expect(stageOf(undefined, '2026-12-18')).toBe(1)
    expect(stageOf('2026-12-01', '2026-12-07')).toBe(1)
    expect(stageOf('2026-12-01', '2026-12-08')).toBe(2)
    expect(stageOf('2026-12-01', '2026-12-15')).toBe(3)
  })
  it('次の日は A→B→C→A', () => {
    const s = (date: string, dayKey: Session['dayKey']): Session => ({ date, dayKey, startedAt: 0, status: 'done', stage: 1, note: '', entries: [] })
    expect(nextDayKey([])).toBe('A')
    expect(nextDayKey([s('2026-12-01', 'A'), s('2026-12-03', 'B')])).toBe('C')
    expect(nextDayKey([s('2026-12-05', 'C')])).toBe('A')
  })
})

describe('重量の提案', () => {
  const bench = ex('db_bench_press')
  it('記録がなければドキュメントの開始重量を段階に丸める（16kg→15kg）', () => {
    const s = suggest({ ex: bench, history: [], stage: 1, sets: 2, weights: W })
    expect(s).toMatchObject({ kind: 'start', weight: 15, reps: [8, 8] })
  })
  it('1・2週目は全セット上限でも据え置き', () => {
    const s = suggest({ ex: bench, history: [h('d', sets(15, 12, 12))], stage: 2, sets: 2, weights: W })
    expect(s).toMatchObject({ kind: 'hold', weight: 15 })
  })
  it('3週目以降、全セット上限で1段階上げる', () => {
    const s = suggest({ ex: bench, history: [h('d', sets(15, 12, 12, 12, 12))], stage: 3, sets: 4, weights: W })
    expect(s).toMatchObject({ kind: 'increase', weight: 17.5, reps: [8, 8, 8, 8] })
  })
  it('届かなければ各セット+1回', () => {
    const s = suggest({ ex: bench, history: [h('d', sets(15, 12, 11, 10, 9))], stage: 3, sets: 4, weights: W })
    expect(s).toMatchObject({ kind: 'add_reps', weight: 15, reps: [12, 12, 11, 10] })
  })
  it('2回続けて下限未満なら1段階下げる', () => {
    const s = suggest({ ex: bench, history: [h('2', sets(15, 8, 7)), h('1', sets(15, 8, 6))], stage: 3, sets: 2, weights: W })
    expect(s).toMatchObject({ kind: 'decrease', weight: 12.5 })
  })
  it('24kgで全セット上限なら、回数を20〜30回に伸ばす段階へ', () => {
    const s = suggest({ ex: bench, history: [h('d', sets(24, 12, 12, 12, 12))], stage: 3, sets: 4, weights: W })
    expect(s).toMatchObject({ kind: 'endurance_start', weight: 24, endurance: true, repMin: 20, repMax: 30, reps: [20, 20, 20, 20] })
    const next = suggest({ ex: bench, history: [h('d', sets(24, 22, 21), { endurance: true, repMin: 20, repMax: 30 })], stage: 3, sets: 2, weights: W })
    expect(next).toMatchObject({ kind: 'endurance', weight: 24, reps: [23, 22] })
  })
  it('自重のみの種目は上限で難しくするよう促す', () => {
    const s = suggest({ ex: ex('sliding_leg_curl'), history: [h('d', sets(0, 15, 15, 15))], stage: 3, sets: 3, weights: [0] })
    expect(s).toMatchObject({ kind: 'top_out', weight: 0 })
  })
  it('自重のカーフレイズは上限で2.5kgを持つ', () => {
    const calf = ex('db_single_leg_calf_raise')
    const s = suggest({ ex: calf, history: [h('d', sets(0, 20, 20, 20))], stage: 3, sets: 3, weights: weightsFor(calf, { dumbbellWeights: W }) })
    expect(s).toMatchObject({ kind: 'increase', weight: 2.5 })
  })
})

describe('痛み', () => {
  const pain = (level: Pain['level']): Pain => ({ joint: 'lower_back', side: 'both', level, startDate: '2026-12-01' })
  it('腰が軽く痛むとルーマニアンデッドリフトを軽くする', () => {
    const a = painAction(ex('db_rdl'), [pain('light')])
    expect(a.action).toBe('lighten')
  })
  it('腰が中程度に痛むとルーマニアンデッドリフトを外す', () => {
    expect(painAction(ex('db_rdl'), [pain('moderate')]).action).toBe('exclude')
    expect(painAction(ex('db_one_arm_row'), [pain('moderate')]).action).toBe('lighten')
  })
})

describe('ブランク復帰', () => {
  it('復帰を選んだら、最初の1回だけ空白に応じて下げる', () => {
    expect(returnAdjust({ from: '2027-01-10', gapDays: 20 }, ['2026-12-20'])).toMatchObject({ weightFactor: 0.9 })
    expect(returnAdjust({ from: '2027-01-10', gapDays: 40 }, ['2026-12-20'])).toMatchObject({ weightFactor: 0.8 })
    expect(returnAdjust({ from: '2027-04-10', gapDays: 100 }, ['2026-12-20'])).toMatchObject({ reset: true })
    expect(returnAdjust({ from: '2027-01-10', gapDays: 20 }, ['2027-01-10', '2026-12-20'])).toBeUndefined()
  })
  it('復帰で下げた記録は次の起点として履歴に残す。痛みで軽くした記録は使わない', () => {
    const entry = (adjustKind: 'return' | 'pain'): SessionEntry => ({
      exerciseId: 'db_bench_press',
      repMin: 8,
      repMax: 12,
      targetRir: [3, 4],
      restSec: 90,
      plannedSets: 2,
      adjust: [{ kind: adjustKind, label: '' }],
      sets: sets(12.5, 8, 8),
    })
    const s = (id: number, e: SessionEntry): Session => ({ id, date: `2027-01-0${id}`, dayKey: 'A', startedAt: id, status: 'done', stage: 1, note: '', entries: [e] })
    expect(historyFor([s(1, entry('return'))], 'db_bench_press')).toHaveLength(1)
    expect(historyFor([s(2, entry('pain'))], 'db_bench_press')).toHaveLength(0)
  })
})

const ctx = (over: Partial<DayContext> = {}): DayContext => ({
  exMap: EX_MAP,
  settings: defaultSettings(),
  pains: [],
  sessions: [],
  today: '2026-12-18',
  stage: 1,
  ...over,
})

describe('1日分のメニュー', () => {
  it('1週目は全種目2セット・余力3〜4回、A1/A2は同じ組', () => {
    const d = prepareDay('A', ctx())
    expect(d.entries.map((e) => e.plannedSets)).toEqual([2, 2, 2, 2])
    expect(d.entries[0].targetRir).toEqual([3, 4])
    expect(d.entries[0].group).toBe(d.entries[1].group)
    expect(d.entries[2].group).toBeUndefined()
    expect(groupEntries(d.entries).map((b) => b.length)).toEqual([2, 1, 1])
  })
  it('3週目以降は表のセット数', () => {
    const d = prepareDay('B', ctx({ stage: 3 }))
    expect(d.entries.map((e) => e.plannedSets)).toEqual([4, 4, 3, 3])
    expect(d.entries[0].targetRir).toEqual([1, 3])
  })
  it('腰が中程度に痛む日は Day B からルーマニアンデッドリフトを外す', () => {
    const d = prepareDay('B', ctx({ pains: [{ joint: 'lower_back', side: 'both', level: 'moderate', startDate: '2026-12-01' }] }))
    expect(d.entries.map((e) => e.exerciseId)).not.toContain('db_rdl')
    expect(d.excluded[0].exerciseId).toBe('db_rdl')
  })
  it('デロード中はセット数を半分に', () => {
    const settings = { ...defaultSettings(), deload: { start: '2026-12-15', end: '2026-12-21' } }
    const d = prepareDay('A', ctx({ stage: 3, settings }))
    expect(d.entries[0].plannedSets).toBe(2)
  })
  it('表どおりの日はおよそ40分', () => {
    for (const key of ['A', 'B', 'C'] as const) {
      const d = prepareDay(key, ctx({ stage: 3 }))
      const blocks = groupEntries(d.entries).map((b) => b.map((e) => ({ exerciseId: e.exerciseId, sets: e.plannedSets, restSec: e.restSec })))
      const m = estimateMinutes(blocks, EX_MAP)
      expect(m).toBeGreaterThanOrEqual(36)
      expect(m).toBeLessThanOrEqual(44)
    }
  })
  it('持ち時間が短い日は単関節種目のセットから削る', () => {
    const d = prepareDay('A', ctx({ stage: 3 }), 38)
    expect(d.cuts[0].exerciseId).toBe('db_lateral_raise')
    expect(d.entries.find((e) => e.exerciseId === 'db_bench_press')?.plannedSets).toBe(4)
  })
  it('さらに短いと単関節種目を外し、多関節は後ろの組からセットを減らす', () => {
    const r = trimToBudget(
      [
        [
          { exerciseId: 'db_bench_press', sets: 4, restSec: 90 },
          { exerciseId: 'db_one_arm_row', sets: 4, restSec: 90 },
        ],
        [{ exerciseId: 'db_bulgarian_split_squat', sets: 3, restSec: 120 }],
        [{ exerciseId: 'db_lateral_raise', sets: 3, restSec: 60 }],
      ],
      30,
      EX_MAP,
    )
    expect(r.cuts.find((c) => c.exerciseId === 'db_lateral_raise')?.removed).toBe(true)
    expect(r.blocks[0][0].exerciseId).toBe('db_bench_press')
  })
})

describe('セッション中の順番', () => {
  const e = (id: string, group: number | undefined, done: number, planned = 2): SessionEntry => ({
    exerciseId: id,
    group,
    repMin: 8,
    repMax: 12,
    targetRir: [3, 4],
    restSec: 90,
    plannedSets: planned,
    sets: sets(10, ...Array.from({ length: done }, () => 10)),
  })
  it('A1の後は休憩なしでA2へ、A2の後に休憩してA1へ', () => {
    expect(afterSet([e('a1', 0, 1), e('a2', 0, 0), e('x', undefined, 0)], 0)).toEqual({ next: 1, rest: false })
    expect(afterSet([e('a1', 0, 1), e('a2', 0, 1), e('x', undefined, 0)], 1)).toEqual({ next: 0, rest: true })
  })
  it('組が終わったら休憩して、その場にとどまる（次の種目へは自分で進む）', () => {
    expect(afterSet([e('a1', 0, 2), e('a2', 0, 2)], 1)).toEqual({ next: 1, rest: true })
  })
  it('1種目は休憩して同じ種目', () => {
    expect(afterSet([e('x', undefined, 1)], 0)).toEqual({ next: 0, rest: true })
  })
})
