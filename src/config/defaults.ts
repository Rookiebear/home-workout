// ロジックが使う数値をここに集める
import type { Settings, Stage } from '../logic/types'

export const SCHEMA_VERSION = 1

/** 可変式ダンベルの初期の段階：2.5kg刻み＋24kg（上限） */
export function defaultDumbbellWeights(): number[] {
  const out: number[] = []
  for (let w = 2.5; w <= 22.5 + 1e-9; w += 2.5) out.push(Math.round(w * 100) / 100)
  return [...out, 24]
}

// ── 再開の段階 ───────────────────────────────────────────
// 1週目：全種目2セット・余力3〜4回、2週目：2セット・余力2〜3回、3週目以降：表のセット数・余力1〜3回
export const STAGES: Record<Stage, { label: string; sets?: number; rir: [number, number]; note: string }> = {
  1: { label: '1週目', sets: 2, rir: [3, 4], note: '全種目2セット。あと3〜4回できる余力を残す' },
  2: { label: '2週目', sets: 2, rir: [2, 3], note: '全種目2セット。あと2〜3回できる余力を残す' },
  3: { label: '3週目以降', rir: [1, 3], note: '表のセット数。あと1〜3回。全セットで回数の上限に届いたら1段階上げる' },
}

/** 24kg（上限）に届いたら、回数を20〜30回まで増やし、3秒かけて下ろす */
export const ENDURANCE = { repMin: 20, repMax: 30, note: '3秒かけて下ろす。限界近くまで行う' }

// ── 重量の提案 ───────────────────────────────────────────
export const PROGRESSION = {
  /** 2回連続で下限を下回ったら1段階下げる */
  dropAfterMisses: 2,
  /** 3回連続で伸びなし */
  stallSessions: 3,
}

// ── 所要時間 ─────────────────────────────────────────────
export const TIME = {
  /** 準備運動 */
  warmupMin: 8,
  /** 1セットの動作時間。左右別は両側で */
  workSec: 40,
  perSideWorkSec: 70,
  /** 種目（組）の切り替え */
  switchSec: 90,
}

export const DEFAULT_BUDGET_MIN = 45

/** 持ち時間で削るときのセット数の下限 */
export const BUDGET_MIN_SETS = 2

// ── ブランク復帰 ─────────────────────────────────────────
/** 最後のトレーニングからこれ以上空いたら、再開段階からやり直すか確認する */
export const GLOBAL_GAP_DAYS = 14
/** 空白の日数ごとの重量。3か月以上はドキュメントの開始重量に戻す */
export const RETURN_RULES: { minDays: number; weight: number | null; label: string }[] = [
  { minDays: 14, weight: 0.9, label: '2–4週ぶり' },
  { minDays: 30, weight: 0.8, label: '1–3か月ぶり' },
  { minDays: 90, weight: null, label: '3か月以上ぶり' },
]

// ── 痛み ─────────────────────────────────────────────────
export const PAIN = {
  light: { lightenAt: 2, weight: 0.8, rirPlus: 1 },
  moderate: { excludeAt: 2, lightenAt: 1, weight: 0.8 },
  severe: { excludeAt: 1 },
  /** 解除後の初回 */
  releaseWeight: 0.9,
}

export const JOINT_LABEL: Record<string, string> = {
  shoulder: '肩',
  elbow: '肘',
  wrist: '手首',
  lower_back: '腰',
  knee: '膝',
  hip: '股関節',
  neck: '首',
}

export const PAIN_LEVEL_LABEL = { light: '軽い', moderate: '中程度', severe: '強い' } as const
export const PAIN_LEVEL_HINT = {
  light: '動かすと少し気になる',
  moderate: '特定の動きで痛む',
  severe: '安静時も痛む',
} as const
export const SIDE_LABEL = { left: '左', right: '右', both: '両側' } as const

// ── デロード ─────────────────────────────────────────────
export const DELOAD = {
  everyWeeks: 6,
  stallShare: 1 / 3,
  setsFactor: 0.5,
  weightFactor: 0.9,
  days: 7,
}

export const RIR_CHOICES = [0, 1, 2, 3, 4]

export const BACKUP_REMIND_DAYS = 14

export function defaultSettings(): Settings {
  return {
    id: 'main',
    onboarded: false,
    dumbbellWeights: defaultDumbbellWeights(),
    budgetMin: DEFAULT_BUDGET_MIN,
  }
}

export const WEEKDAY_LABEL = ['日', '月', '火', '水', '木', '金', '土']
