import { Play, Plus, TriangleAlert } from 'lucide-preact'
import { useMemo, useState } from 'preact/hooks'
import { JOINT_LABEL, STAGES, WEEKDAY_LABEL } from '../../config/defaults'
import { DAY_ORDER, PAIR_NOTE, PROGRAM, SAFETY_NOTES } from '../../config/program'
import { db, updateSettings } from '../../db/db'
import { activePains, deloadActive, deloadAdvice, deloadWindow, globalGap, lastBreakEnd } from '../../logic/adjust'
import { estimateMinutes } from '../../logic/budget'
import { addDays, daysBetween, weekdayOf } from '../../logic/dates'
import { groupEntries, prepareDay, type PreparedDay } from '../../logic/day'
import { STALLED_TEXT, SUGGESTION_TEXT, done, historyFor, isStalled, lastSessionDate, nextDayKey } from '../../logic/progress'
import type { DayKey, Exercise, SessionEntry } from '../../logic/types'
import { formatKg, weightLabel } from '../../logic/weights'
import { ICON, Sheet, Stepper } from '../components'
import { ExerciseSheet } from '../ExerciseInfo'
import { go, todayISO, useData, type AppData } from '../hooks'
import { adjustLabel, currentStage, dayContext, formatReps, formatSets, formatShortDate, pairTag, prescribe, restLabel, startSession } from '../workout'
import { MEDICAL_NOTE, PainCheckSheet, PainSheet, painText } from './Pain'

export function Today() {
  const data = useData()
  const { settings } = data
  const today = todayISO()
  const wd = weekdayOf(today)
  const [m, d] = today.split('-').slice(1).map(Number)
  const active = data.sessions.find((s) => s.status === 'active')
  const next = nextDayKey(data.sessions)
  const [picked, setPicked] = useState<DayKey | undefined>()
  const [budget, setBudget] = useState<number | undefined>()
  const [sheet, setSheet] = useState<'pain' | 'check' | 'start' | undefined>()
  const [info, setInfo] = useState<Exercise | undefined>()
  const pains = activePains(data.pains, today)
  const stage = currentStage(data, today)
  const key = picked ?? next
  const day = PROGRAM.find((x) => x.key === key)!
  const budgetMin = budget ?? settings.budgetMin
  const prepared = useMemo(() => prepareDay(key, dayContext(data, today, stage), budgetMin), [data, key, budgetMin, today, stage])
  const blocks = groupEntries(prepared.entries)
  const minutes = estimateMinutes(
    blocks.map((b) => b.map((e) => ({ exerciseId: e.exerciseId, sets: e.plannedSets, restSec: e.restSec }))),
    data.exMap,
  )

  const begin = async () => {
    setSheet(undefined)
    await startSession(data, prepared, today, stage)
    go('session')
  }
  const start = () => (pains.length && settings.painCheckedOn !== today ? setSheet('check') : setSheet('start'))

  return (
    <div class="page">
      <div class="between">
        <p class="eyebrow">{`${m}月${d}日（${WEEKDAY_LABEL[wd]}）`}</p>
        <span class="eyebrow">再開 {STAGES[stage].label}</span>
      </div>

      <div class="daypick" style={{ marginTop: '12px' }} role="group" aria-label="トレーニング日">
        {DAY_ORDER.map((k) => {
          const x = PROGRAM.find((p) => p.key === k)!
          return (
            <button type="button" aria-pressed={k === key} onClick={() => setPicked(k)}>
              <span class="d">{k === next ? '次はこれ' : ' '}</span>
              <span class="n">{x.name}</span>
            </button>
          )
        })}
      </div>

      <div style={{ marginTop: '24px' }}>
        <h1>
          {day.name}　{day.focus}
        </h1>
        <p class={`meta num${minutes > budgetMin ? ' neg' : ''}`} style={{ marginTop: '4px' }}>
          {prepared.entries.length}種目 · {prepared.entries.reduce((n, e) => n + e.plannedSets, 0)}セット · 準備運動込みで約{minutes}分
        </p>
        <p class="meta" style={{ marginTop: '4px' }}>
          {STAGES[stage].note}
        </p>
      </div>

      <div class="stack-8" style={{ marginTop: '16px' }}>
        {active && (
          <div class="banner">
            <div class="grow">
              <h3>記録の途中です</h3>
              <p class="meta">
                Day {active.dayKey} · {active.entries.filter((e) => done(e.sets).length > 0).length}/{active.entries.length}種目
              </p>
            </div>
            <button class="btn primary small" onClick={() => go('session')}>
              続ける
            </button>
          </div>
        )}
        <ReturnPrompt data={data} today={today} />
        <DeloadPrompt data={data} today={today} />
        {prepared.severe.length > 0 && (
          <p class="banner note-warn">
            <TriangleAlert size={16} strokeWidth={1.5} />
            {prepared.severe.map((j) => JOINT_LABEL[j]).join('・')}：{MEDICAL_NOTE}
          </p>
        )}
      </div>

      <section style={{ marginTop: '16px' }}>
        {blocks.length === 0 && <p class="empty">今日できる種目がありません</p>}
        {blocks.map((b) => (
          <div class="block">
            {b.length > 1 && (
              <div class="block-head">
                <span>交互に行う</span>
                <span class="num">1組ごとに休憩{restLabel(b[0].restSec)}</span>
              </div>
            )}
            {b.map((e) => (
              <ExerciseRow data={data} entry={e} tag={pairTag(prepared.entries, prepared.entries.indexOf(e))} stage={stage} onOpen={setInfo} />
            ))}
          </div>
        ))}
        {blocks.some((b) => b.length > 1) && (
          <p class="meta" style={{ marginTop: '8px' }}>
            {PAIR_NOTE}
          </p>
        )}
      </section>

      <AdjustNotes data={data} prepared={prepared} />

      <section class="section">
        <div class="between">
          <div>
            <h3>今日の持ち時間</h3>
            <p class="meta">{budgetMin === settings.budgetMin ? 'いつもの持ち時間' : `いつもは${settings.budgetMin}分`}</p>
          </div>
          <div style={{ width: '184px' }}>
            <Stepper compact label="今日の持ち時間" unit="分" value={budgetMin} step={5} min={15} onChange={setBudget} />
          </div>
        </div>
      </section>

      <section class="section">
        <div class="section-head">
          <h3>痛み</h3>
          <button class="btn quiet small" onClick={() => setSheet('pain')}>
            <Plus {...ICON} size={16} />
            記録する
          </button>
        </div>
        {pains.length ? (
          <div class="list">
            {pains.map((p) => (
              <div class="row">
                <span class="grow">
                  <span class="title" style={{ display: 'block' }}>
                    {painText(p)}
                  </span>
                  <span class="sub num">{formatShortDate(p.startDate)}から</span>
                </span>
                <button class="btn small" onClick={() => db.pains.update(p.id!, { endDate: today })}>
                  治った
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p class="meta">記録すると、その関節に負担のかかる種目を軽くするか外します。腰が中程度以上ならルーマニアンデッドリフトを外します</p>
        )}
      </section>

      <section class="section">
        <h3 style={{ marginBottom: '8px' }}>安全面の注意</h3>
        <ul class="notes">
          {SAFETY_NOTES.map((n) => (
            <li>{n}</li>
          ))}
        </ul>
      </section>

      {!active && (
        <div class="dock">
          <div class="dock-inner">
            <button class="btn primary big" onClick={start} disabled={prepared.entries.length === 0}>
              <Play {...ICON} />
              {day.name}を始める
            </button>
          </div>
        </div>
      )}

      <ExerciseSheet ex={info} onClose={() => setInfo(undefined)} />
      <PainSheet open={sheet === 'pain'} onClose={() => setSheet(undefined)} />
      <PainCheckSheet open={sheet === 'check'} pains={pains} onClose={() => setSheet(undefined)} onDone={() => setSheet('start')} />
      <Sheet open={sheet === 'start'} onClose={() => setSheet(undefined)} title="始める前に">
        <div class="stack-16">
          <ul class="notes">
            {SAFETY_NOTES.map((n) => (
              <li>{n}</li>
            ))}
          </ul>
          {stage < 3 && <p class="meta">再開{STAGES[stage].label}です。休憩は長めにとってかまいません（タイマーの＋30で延ばせます）</p>}
          <button class="btn primary big" onClick={begin}>
            確認して始める
          </button>
        </div>
      </Sheet>
    </div>
  )
}

function ExerciseRow({ data, entry, tag, stage, onOpen }: { data: AppData; entry: SessionEntry; tag?: string; stage: 1 | 2 | 3; onOpen: (ex: Exercise) => void }) {
  const p = prescribe(data, entry, stage)
  if (!p) return null
  const { ex, suggestion: s, base, history } = p
  const last = history[0]
  const lastTop = last ? Math.max(...last.sets.map((x) => x.weight)) : undefined
  const up = !entry.adjust?.length && lastTop !== undefined && s.weight > lastTop
  return (
    <button type="button" class="home-ex" onClick={() => onOpen(ex)}>
      <span class="name">
        {tag && <span class="pair-tag">{tag}</span>}
        <span class="ellipsis">{ex.name}</span>
        {ex.warning && <TriangleAlert size={16} strokeWidth={1.5} class="neg" aria-label="注意あり" />}
      </span>
      <span class="target" style={{ display: 'block' }}>
        <b>{weightLabel(s.weight, ex.load)}</b>
        <span class="muted">
          {' '}
          × {ex.perSide ? '左右各' : ''}
          {formatReps(s.reps)}回 × {entry.plannedSets}セット
        </span>
        {up && <span class="accent-ink"> · +{formatKg(s.weight - lastTop!)} kg</span>}
      </span>
      <span class="sub" style={{ display: 'block' }}>
        {entry.repMin}〜{entry.repMax}回 · 余力{entry.targetRir[0]}〜{entry.targetRir[1]}回
        {entry.group === undefined ? ` · 休憩${restLabel(entry.restSec)}` : ''}
        {last ? ` · 前回 ${formatShortDate(last.date)} ${formatSets(last.sets)}` : ''}
      </span>
      {entry.adjust?.length ? (
        <span class="sub accent-ink" style={{ display: 'block' }}>
          {adjustLabel(entry.adjust)}
          {base.weight !== s.weight ? `（通常なら ${weightLabel(base.weight, ex.load)}）` : ''}
        </span>
      ) : (
        <span class="sub" style={{ display: 'block' }}>
          {SUGGESTION_TEXT[s.kind]}
        </span>
      )}
      {s.stalled && <span class="sub neg" style={{ display: 'block' }}>{STALLED_TEXT}</span>}
    </button>
  )
}

/** 外した種目・削った分を、何をなぜ変えたかの短い一覧で出す */
function AdjustNotes({ data, prepared }: { data: AppData; prepared: PreparedDay }) {
  const name = (id: string) => data.exMap.get(id)?.name ?? id
  const lines: string[] = []
  for (const x of prepared.excluded) lines.push(`${name(x.exerciseId)}を外しました（${JOINT_LABEL[x.joint]}の負担を避けるため）`)
  const removed = prepared.cuts.filter((c) => c.removed).map((c) => name(c.exerciseId))
  const shaved = prepared.cuts.filter((c) => !c.removed).map((c) => `${name(c.exerciseId)}を${c.sets}セット`)
  if (removed.length) lines.push(`持ち時間に合わせて外す：${removed.join('、')}`)
  if (shaved.length) lines.push(`持ち時間に合わせて減らす：${shaved.join('、')}`)
  if (prepared.over) lines.push('削れるところまで削っても持ち時間を超えます')
  if (!lines.length) return null
  return (
    <section class="section">
      <h3 style={{ marginBottom: '8px' }}>今日の調整</h3>
      <ul class="adjust-notes">
        {lines.map((l) => (
          <li>{l}</li>
        ))}
      </ul>
    </section>
  )
}

/** 最後のトレーニングから2週以上空いたら、再開段階の1週目からやり直すか確認する */
function ReturnPrompt({ data, today }: { data: AppData; today: string }) {
  const last = lastSessionDate(data.sessions)
  const gap = globalGap(last, today)
  if (!gap || data.settings.returnDecision?.gapStart === gap) return null
  const days = daysBetween(gap, today)
  return (
    <div class="banner" style={{ alignItems: 'flex-start', flexDirection: 'column' }}>
      <div>
        <h3>前回から{days}日空きました</h3>
        <p class="meta">再開の1週目からやり直します。各種目の最初の1回は、空いた期間に合わせて重量を下げます（2〜4週：90%、1〜3か月：80%、3か月以上：開始重量）</p>
      </div>
      <div class="grid-2" style={{ width: '100%' }}>
        <button class="btn" onClick={() => updateSettings({ returnDecision: { gapStart: gap, use: false } })}>
          このまま続ける
        </button>
        <button
          class="btn primary"
          onClick={() => updateSettings({ returnDecision: { gapStart: gap, use: true }, programStart: today, restart: { from: today, gapDays: days } })}
        >
          1週目からやり直す
        </button>
      </div>
    </div>
  )
}

function DeloadPrompt({ data, today }: { data: AppData; today: string }) {
  const { settings, sessions } = data
  const advice = useMemo(() => {
    let stalled = 0
    let total = 0
    for (const id of data.exMap.keys()) {
      const h = historyFor(sessions, id)
      if (!h.length) continue
      total++
      if (isStalled(h)) stalled++
    }
    const dates = [...new Set(sessions.filter((s) => s.status === 'done').map((s) => s.date))].sort().reverse()
    const first = [lastBreakEnd(dates, today), settings.programStart].filter((x): x is string => !!x).sort().pop()
    return deloadAdvice({ today, settings, firstSessionDate: first, stalled, total })
  }, [settings, sessions, today])

  if (deloadActive(settings, today)) {
    return (
      <div class="banner">
        <div class="grow">
          <h3>デロード中</h3>
          <p class="meta num">{formatShortDate(settings.deload!.end)}まで · セット数50%・重量90%</p>
        </div>
        <button class="btn small" onClick={() => updateSettings({ deload: undefined, lastDeloadEnd: today })}>
          終える
        </button>
      </div>
    )
  }
  if (!advice.due) return null
  const why = advice.reason === 'stall' ? '伸びなしの種目が3分の1を超えました' : `前回から${advice.weeks}週たちました`
  return (
    <div class="banner" style={{ alignItems: 'flex-start', flexDirection: 'column' }}>
      <div>
        <h3>デロードの時期です</h3>
        <p class="meta">{why}。1週間、セット数を50%、重量を90%にして疲れを抜きます</p>
      </div>
      <div class="grid-2" style={{ width: '100%' }}>
        <button class="btn" onClick={() => updateSettings({ deloadSnoozeUntil: addDays(today, 6) })}>
          今回は見送る
        </button>
        <button
          class="btn primary"
          onClick={() => {
            const w = deloadWindow(today)
            updateSettings({ deload: w, lastDeloadEnd: w.end, deloadSnoozeUntil: undefined })
          }}
        >
          デロードする
        </button>
      </div>
    </div>
  )
}

