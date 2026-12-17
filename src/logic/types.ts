export type Joint = 'shoulder' | 'elbow' | 'wrist' | 'lower_back' | 'knee' | 'hip' | 'neck'

export type DayKey = 'A' | 'B' | 'C'

/**
 * ダンベルの使い方
 * - pair：左右の手に1個ずつ（×2個）
 * - single：1個を片手で持つ（×1個）
 * - both_hands：1個を両手で持つ（×1個）
 * - bodyweight：自重のみ
 */
export type Load = 'pair' | 'single' | 'both_hands' | 'bodyweight'

export interface Exercise {
  id: string
  name: string
  load: Load
  /** 左右別に行う（記録は片側の回数。両側が終わってから休憩） */
  perSide: boolean
  /** 単関節種目（持ち時間で削る順に使う） */
  isolation: boolean
  repMin: number
  repMax: number
  /** 3週目以降のセット数 */
  sets: number
  /** 休憩秒。A1/A2 の組では1組ごとの休憩 */
  restSec: number
  /** ドキュメントの開始重量（ダンベル1個あたり、0は自重） */
  startWeight: number
  /** ドキュメントの重量表記（例「16kg×2個」） */
  weightText: string
  /** 自重から始めて重さを足せる（片脚カーフレイズ） */
  allowBodyweight?: boolean
  cue: string
  /** その種目の安全面の注意 */
  safety?: string[]
  /** 慢性腰痛などの注意書き（目立たせて出す） */
  warning?: string
  link?: { label: string; url: string }
  /** free-exercise-db の種目ID。開始・終了の2枚を同梱する */
  media?: string
  jointStress: Partial<Record<Joint, number>>
}

export interface ProgramDay {
  key: DayKey
  name: string
  focus: string
  /** 1種目、または A1/A2 として交互に行う2種目 */
  blocks: string[][]
}

export type Stage = 1 | 2 | 3

export interface Settings {
  id: 'main'
  onboarded: boolean
  /** ダンベル1個の重さの段階（kg、昇順） */
  dumbbellWeights: number[]
  /** 再開段階の数え始め（1週目の初日） */
  programStart?: string
  /** いつもの持ち時間（分） */
  budgetMin: number
  lastExportAt?: string
  deload?: { start: string; end: string }
  lastDeloadEnd?: string
  deloadSnoozeUntil?: string
  /** 全体の空白に対する復帰の返事。gapStart はその空白の直前の実施日 */
  returnDecision?: { gapStart: string; use: boolean }
  /** 復帰を選んだ日と、そのときの空白の日数 */
  restart?: { from: string; gapDays: number }
  painCheckedOn?: string
}

export type AdjustKind = 'return' | 'pain' | 'release' | 'deload'

/** 一時的な調整。痛み・解除・デロードで軽くした記録は重量提案の履歴に使わない */
export interface Adjust {
  kind: AdjustKind
  label: string
  weightFactor?: number
  setsFactor?: number
  rirPlus?: number
  /** ドキュメントの開始重量まで戻す（3か月以上のブランク） */
  reset?: boolean
}

export interface SetRecord {
  /** ダンベル1個の重さ。自重は0 */
  weight: number
  /** 左右別の種目は片側の回数 */
  reps: number
  rir?: number
  doneAt?: number
}

export interface SessionEntry {
  exerciseId: string
  /** A1/A2 の組。同じ値どうしを交互に行う */
  group?: number
  repMin: number
  repMax: number
  targetRir: [number, number]
  restSec: number
  plannedSets: number
  /** 24kg到達後の回数を伸ばす段階（3秒で下ろす） */
  endurance?: boolean
  adjust?: Adjust[]
  sets: SetRecord[]
}

export interface Session {
  id?: number
  date: string
  startedAt: number
  finishedAt?: number
  status: 'active' | 'done'
  dayKey: DayKey
  stage: Stage
  note: string
  entries: SessionEntry[]
  rest?: { startAt: number; durationSec: number }
}

export interface Pain {
  id?: number
  joint: Joint
  side: 'left' | 'right' | 'both'
  level: 'light' | 'moderate' | 'severe'
  startDate: string
  endDate?: string
}

/** 自分で追加した動きのGIF・画像・動画（種目ごとに1つ） */
export interface UserMedia {
  exerciseId: string
  blob: Blob
  type: string
  name: string
  addedAt: number
}
