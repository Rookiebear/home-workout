// 可変式ダンベルの段階に丸める。重さはダンベル1個あたり
import type { Exercise, Load, Settings } from './types'

export const r2 = (x: number) => Math.round(x * 100) / 100

/** その種目で選べる重さ（昇順）。自重のみは [0]、自重から始める種目は 0 を先頭に足す */
export function weightsFor(ex: Exercise, settings: Pick<Settings, 'dumbbellWeights'>): number[] {
  if (ex.load === 'bodyweight') return [0]
  const list = [...new Set(settings.dumbbellWeights.filter((w) => w > 0).map(r2))].sort((a, b) => a - b)
  return ex.allowBodyweight ? [0, ...list] : list.length ? list : [0]
}

export const isFixed = (values: number[]) => values.length === 1 && values[0] === 0
export const maxWeight = (values: number[]) => values[values.length - 1]

export function roundDown(w: number, values: number[]): number {
  const below = values.filter((x) => x <= w + 1e-9)
  return below.length ? below[below.length - 1] : values[0]
}

export function stepUp(w: number, values: number[], steps = 1): number {
  const i = values.findIndex((x) => x > w + 1e-9)
  if (i < 0) return values[values.length - 1]
  return values[Math.min(values.length - 1, i + steps - 1)]
}

export function stepDown(w: number, values: number[]): number {
  const below = values.filter((x) => x < w - 1e-9)
  return below.length ? below[below.length - 1] : values[0]
}

export function formatKg(w: number): string {
  return Number.isInteger(w) ? String(w) : String(r2(w))
}

export const COUNT_LABEL: Record<Load, string> = {
  pair: '×2個',
  single: '×1個（片手）',
  both_hands: '×1個（両手）',
  bodyweight: '',
}

/** 「16 kg ×2個」「自重」のような表示 */
export function weightLabel(w: number, load: Load): string {
  if (w <= 0) return '自重'
  return `${formatKg(w)} kg ${COUNT_LABEL[load]}`
}

/** 設定画面の入力「2.5, 5, 7.5」を段階の一覧にする */
export function parseWeights(text: string): number[] {
  const vals = text
    .split(/[,、\s]+/)
    .map((s) => Number(s.replace('kg', '')))
    .filter((n) => Number.isFinite(n) && n > 0)
    .map(r2)
  return [...new Set(vals)].sort((a, b) => a - b)
}
