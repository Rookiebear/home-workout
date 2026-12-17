import { ChevronLeft, Info, ListOrdered, Plus, X } from 'lucide-preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { ENDURANCE, RIR_CHOICES } from '../../config/defaults'
import { db } from '../../db/db'
import { activePains, adjustRir, painAction } from '../../logic/adjust'
import { afterSet, firstOpen } from '../../logic/day'
import { STALLED_TEXT, SUGGESTION_TEXT, done } from '../../logic/progress'
import type { Adjust, Exercise, Pain, Session, SessionEntry, SetRecord } from '../../logic/types'
import { COUNT_LABEL, formatKg, isFixed, stepDown, stepUp, weightLabel } from '../../logic/weights'
import { Check, ICON, RepLadder, Sheet, Stepper } from '../components'
import { ExerciseInfo, Warning } from '../ExerciseInfo'
import { go, toast, useData, useNow } from '../hooks'
import { cancelChime, chimeNow, isChimeScheduled, scheduleChime, unlockAudio } from '../sound'
import { adjustLabel, formatReps, formatSets, formatShortDate, pairTag, prescribe, restLabel } from '../workout'
import { PainSheet } from './Pain'

const save = (s: Session) => db.sessions.put(s)

export function SessionScreen() {
  const data = useData()
  const session = data.sessions.find((s) => s.status === 'active')
  const [idx, setIdx] = useState<number | undefined>(undefined)
  const [sheet, setSheet] = useState<'list' | 'finish' | 'pain' | 'painChoice' | undefined>()
  const [newPain, setNewPain] = useState<Pain | undefined>()
  // 開いたときの種目を固定し、最後のセットを記録してもすぐ次へ飛ばない
  useEffect(() => {
    if (idx === undefined && session) setIdx(firstOpen(session.entries))
  }, [session?.id])
  const show = (i: number) => {
    setIdx(i)
    window.scrollTo(0, 0)
  }

  if (!session) {
    return (
      <div class="page bare">
        <div class="topbar">
          <button class="icon-btn" aria-label="戻る" onClick={() => go('today', true)}>
            <ChevronLeft {...ICON} size={22} />
          </button>
        </div>
        <h1>記録中のトレーニングはありません</h1>
        <button class="btn primary big" style={{ marginTop: '24px' }} onClick={() => go('today', true)}>
          今日のメニューへ
        </button>
      </div>
    )
  }

  const current = Math.min(idx ?? firstOpen(session.entries), session.entries.length - 1)
  const entry = session.entries[current]

  const updateEntry = (patch: Partial<SessionEntry>, extra: Partial<Session> = {}) => {
    const entries = session.entries.map((e, i) => (i === current ? { ...e, ...patch } : e))
    return save({ ...session, ...extra, entries })
  }

  /** 1セット記録して、組なら相方へ（休憩なし）、そろったら休憩 */
  const record = async (set: SetRecord) => {
    unlockAudio()
    const startAt = Date.now()
    const entries = session.entries.map((e, i) => (i === current ? { ...e, sets: [...e.sets, { ...set, doneAt: startAt }] } : e))
    const step = afterSet(entries, current)
    let rest = session.rest
    if (step.rest) {
      rest = { startAt, durationSec: entry.restSec }
      scheduleChime(startAt + entry.restSec * 1000)
    } else {
      cancelChime()
      rest = undefined
    }
    await save({ ...session, entries, rest })
    if (step.next !== current) {
      show(step.next)
      if (!step.rest) toast(`続けて ${data.exMap.get(entries[step.next].exerciseId)?.name ?? ''}`)
    }
  }

  const nextOpen = () => {
    const after = session.entries.findIndex((e, i) => i > current && e.sets.length < e.plannedSets)
    const any = session.entries.findIndex((e) => e.sets.length < e.plannedSets)
    const i = after >= 0 ? after : any
    if (i >= 0) show(i)
    else setSheet('finish')
  }

  /** 痛みの記録のあと：外す／軽くして続ける／そのまま続ける */
  const skipEntry = async () => {
    const entries = entry.sets.length ? session.entries.map((e, i) => (i === current ? { ...e, plannedSets: e.sets.length } : e)) : session.entries.filter((_, i) => i !== current)
    await save({ ...session, entries: entries.map((e) => (e.group === entry.group && entries.filter((x) => x.group === e.group).length < 2 ? { ...e, group: undefined } : e)) })
    setIdx(Math.min(current, entries.length - 1))
    setSheet(undefined)
    toast('この種目を今日は外しました')
  }
  const lighten = async (adj: Adjust) => {
    const cur = entry.adjust ?? []
    const prev = cur.find((a) => a.kind === 'pain')
    const baseRir = adjustRir(entry.targetRir, prev ? [{ ...prev, rirPlus: -(prev.rirPlus ?? 0) }] : [])
    await updateEntry({ adjust: [...cur.filter((a) => a.kind !== 'pain'), adj], targetRir: adjustRir(baseRir, [adj]) })
    setSheet(undefined)
    toast('負担を避けるため、重量を軽くしました')
  }

  const ex = entry ? data.exMap.get(entry.exerciseId) : undefined
  const choice = newPain && ex ? painAction(ex, activePains([...data.pains.filter((p) => p.id !== newPain.id), newPain], session.date)) : undefined

  return (
    <div class="page bare" style={{ paddingBottom: 'calc(var(--safe-b) + 200px)' }}>
      <div class="topbar">
        <button class="icon-btn" aria-label="今日の画面へ" onClick={() => go('today')}>
          <ChevronLeft {...ICON} size={22} />
        </button>
        <div class="progress-dots" aria-label={`${current + 1}/${session.entries.length}種目`}>
          {session.entries.map((e, i) => (
            <span class={i === current ? 'now' : done(e.sets).length >= e.plannedSets ? 'done' : ''} />
          ))}
        </div>
        <span class="spacer" />
        <button class="icon-btn" aria-label="種目一覧" onClick={() => setSheet('list')}>
          <ListOrdered {...ICON} />
        </button>
        <button class="btn quiet small" onClick={() => setSheet('finish')}>
          終了
        </button>
      </div>

      {entry && ex ? (
        <EntryView
          key={`${current}-${entry.exerciseId}`}
          session={session}
          entry={entry}
          ex={ex}
          index={current}
          onUpdate={updateEntry}
          onRecord={record}
          onNext={nextOpen}
          onPain={() => setSheet('pain')}
        />
      ) : (
        <p class="empty">種目がありません</p>
      )}

      <Sheet open={sheet === 'list'} onClose={() => setSheet(undefined)} title="種目">
        <div class="list">
          {session.entries.map((e, i) => {
            const x = data.exMap.get(e.exerciseId)
            const n = done(e.sets).length
            const tag = pairTag(session.entries, i)
            return (
              <button
                class="row"
                onClick={() => {
                  show(i)
                  setSheet(undefined)
                }}
              >
                <Check on={n >= e.plannedSets} />
                <span class="grow">
                  <span class="title ellipsis" style={{ display: 'block' }}>
                    {tag ? `${tag} ` : ''}
                    {x?.name ?? e.exerciseId}
                  </span>
                  <span class="sub num">
                    {n}/{e.plannedSets}セット{e.sets.length ? ` · ${formatSets(e.sets)}` : ''}
                  </span>
                </span>
                {i === current && <span class="mono muted">記録中</span>}
              </button>
            )
          })}
        </div>
      </Sheet>

      <PainSheet
        open={sheet === 'pain'}
        title="どこが痛みますか"
        exercise={ex}
        onClose={() => setSheet((s) => (s === 'pain' ? undefined : s))}
        onSaved={(p) => {
          setNewPain(p)
          setSheet('painChoice')
        }}
      />

      <Sheet open={sheet === 'painChoice'} onClose={() => setSheet(undefined)} title="この種目をどうしますか">
        <div class="stack-12">
          <p class="meta">
            {choice?.action === 'exclude'
              ? 'この関節への負担が大きい種目です。今日は外すのがおすすめです'
              : choice?.action === 'lighten'
                ? '軽くして続けるか、今日は外せます'
                : 'この関節への負担は小さめの種目です。続けても、外してもかまいません'}
          </p>
          <button class="btn primary big" onClick={skipEntry}>
            今日はこの種目を外す
          </button>
          {choice?.action === 'lighten' && (
            <button class="btn block" onClick={() => lighten(choice.adjust)}>
              重量を軽くして続ける
            </button>
          )}
          {choice?.action === 'ok' && (
            <button class="btn block" onClick={() => setSheet(undefined)}>
              このまま続ける
            </button>
          )}
          <p class="meta">記録した痛みは次回以降も反映します。治ったら「今日」の画面で解除してください</p>
        </div>
      </Sheet>

      <FinishSheet open={sheet === 'finish'} onClose={() => setSheet(undefined)} session={session} />
    </div>
  )
}

function EntryView(props: {
  session: Session
  entry: SessionEntry
  ex: Exercise
  index: number
  onUpdate: (patch: Partial<SessionEntry>, extra?: Partial<Session>) => Promise<unknown>
  onRecord: (s: SetRecord) => Promise<unknown>
  onNext: () => void
  onPain: () => void
}) {
  const data = useData()
  const { session, entry, ex } = props
  const p = useMemo(() => prescribe(data, entry, session.stage, session.id), [data, entry.exerciseId, entry.plannedSets])
  const [editing, setEditing] = useState<number | undefined>()
  const [draft, setDraft] = useState<SetRecord | undefined>()
  const [showInfo, setShowInfo] = useState(false)
  if (!p) return <p class="empty">種目が見つかりません</p>
  const { weights, suggestion: s, history } = p
  const count = entry.sets.length
  const allDone = count >= entry.plannedSets
  const last = history[0]
  const tag = pairTag(session.entries, props.index)
  const side = ex.perSide ? '左右各' : ''
  const lastSet = entry.sets[entry.sets.length - 1]
  const pending: SetRecord | undefined = allDone
    ? undefined
    : { weight: lastSet?.weight ?? s.weight, reps: s.reps[count] ?? s.reps[s.reps.length - 1] ?? entry.repMin }
  const shown = draft ?? pending

  const replaceSet = (i: number, set: SetRecord | null) => {
    const sets = entry.sets.slice()
    if (set) sets[i] = { ...sets[i], ...set }
    else sets.splice(i, 1)
    setEditing(undefined)
    return props.onUpdate({ sets })
  }

  return (
    <div>
      <div class="between" style={{ alignItems: 'flex-start' }}>
        <div style={{ minWidth: 0 }}>
          <p class="eyebrow num">
            {props.index + 1}/{session.entries.length} · {side}
            {entry.repMin}〜{entry.repMax}回 · 余力{entry.targetRir[0]}〜{entry.targetRir[1]}回
          </p>
          <h1 style={{ fontSize: '24px', lineHeight: '30px', marginTop: '2px', display: 'flex', gap: '8px', alignItems: 'center' }}>
            {tag && <span class="pair-tag">{tag}</span>}
            {ex.name}
          </h1>
        </div>
        <div class="hstack" style={{ gap: 0, marginRight: '-8px' }}>
          <button class="btn quiet small" onClick={props.onPain}>
            痛む
          </button>
          <button class="icon-btn" aria-label="やり方と動き" aria-pressed={showInfo} onClick={() => setShowInfo((v) => !v)}>
            <Info {...ICON} />
          </button>
        </div>
      </div>

      {ex.warning && <Warning text={ex.warning} />}

      <section class="lift" style={{ marginTop: '16px' }}>
        <div class="between">
          <p class="eyebrow">今回の提案</p>
          <RepLadder min={entry.repMin} max={entry.repMax} target={s.reps[0]} />
        </div>
        <div class="figure small" style={{ marginTop: '12px' }}>
          <span class="w">{s.weight > 0 ? formatKg(s.weight) : '自重'}</span>
          {s.weight > 0 && <span class="u">kg {COUNT_LABEL[ex.load]}</span>}
          <span class="x">×</span>
          <span class="r">{formatReps(s.reps)}</span>
          <span class="u">回{ex.perSide ? '（左右各）' : ''}</span>
        </div>
        <div class="basis" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '2px' }}>
          {entry.adjust?.length ? (
            <span>
              {adjustLabel(entry.adjust)}
              {p.base.weight !== s.weight && <span class="muted num">（通常なら {weightLabel(p.base.weight, ex.load)}）</span>}
            </span>
          ) : null}
          {last ? (
            <span class="num">
              前回 {formatShortDate(last.date)} · {formatSets(last.sets)}
            </span>
          ) : (
            <span>前回の記録なし（{ex.weightText}）</span>
          )}
          <span class="muted">{SUGGESTION_TEXT[s.kind]}</span>
          {entry.endurance && <span class="accent-ink">{ENDURANCE.note}</span>}
          {tag && <span class="muted">組の両方が終わってから休憩{restLabel(entry.restSec)}</span>}
          {ex.perSide && <span class="muted">左右を続けて行い、両側が終わってから休憩</span>}
        </div>
        {s.stalled && <Warning text={STALLED_TEXT} />}
      </section>

      {showInfo && (
        <section class="section">
          <ExerciseInfo ex={ex} />
        </section>
      )}
      {!showInfo && ex.safety?.length ? <p class="meta" style={{ marginTop: '8px' }}>{ex.safety[0]}</p> : null}

      <div class="list sets">
        {Array.from({ length: Math.max(entry.plannedSets, count) }, (_, i) => {
          const rec = entry.sets[i]
          const label = String(i + 1)
          if (editing === i && rec)
            return <SetEditor key={`e${i}`} initial={rec} weights={weights} ex={ex} onSave={(v) => replaceSet(i, v)} onDelete={() => replaceSet(i, null)} saveLabel="更新" />
          if (i === count && pending && editing === undefined)
            return <SetEditor key={`p${i}`} initial={pending} weights={weights} ex={ex} onSave={props.onRecord} onDraft={setDraft} label={label} pending />
          const plan = s.reps[i] ?? s.reps[s.reps.length - 1]
          return (
            <button class={`set-row${rec ? ' done' : ''}`} onClick={() => rec && setEditing(i)} disabled={!rec}>
              <span class="idx">{label}</span>
              <span class="val">
                {rec ? (
                  <>
                    {rec.weight > 0 ? formatKg(rec.weight) : '自重'}
                    {rec.weight > 0 && <span class="u">kg</span>} × {side}
                    {rec.reps}
                    {rec.rir !== undefined && <span class="rir">余力 {rec.rir}</span>}
                  </>
                ) : (
                  <span class="muted">
                    {s.weight > 0 ? formatKg(s.weight) : '自重'}
                    {s.weight > 0 && <span class="u">kg</span>} × {side}
                    {plan}
                  </span>
                )}
              </span>
              <Check on={!!rec} />
            </button>
          )
        })}
      </div>

      <div class="between" style={{ marginTop: '8px' }}>
        <span />
        <button class="btn quiet small" onClick={() => props.onUpdate({ plannedSets: entry.plannedSets + 1 })}>
          <Plus {...ICON} size={16} />
          セットを追加
        </button>
      </div>

      <div class="dock no-tabs">
        <div class="dock-inner">
          <RestTimer session={session} onChange={(rest) => props.onUpdate({}, { rest })} />
          {allDone ? (
            <button class="btn primary big" onClick={props.onNext}>
              {session.entries.some((e) => e.sets.length < e.plannedSets) ? '次の種目へ' : 'トレーニングを終える'}
            </button>
          ) : (
            <button
              class="btn primary big num"
              disabled={editing !== undefined}
              onClick={() => document.querySelector<HTMLFormElement>('#pending-set')?.requestSubmit()}
            >
              {editing !== undefined ? '編集中' : shown ? `記録  ${shown.weight > 0 ? `${formatKg(shown.weight)} kg` : '自重'} × ${side}${shown.reps}` : '記録'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function SetEditor(props: {
  initial: SetRecord
  weights: number[]
  ex: Exercise
  onSave: (s: SetRecord) => unknown
  onDraft?: (s: SetRecord) => void
  onDelete?: () => unknown
  saveLabel?: string
  label?: string
  pending?: boolean
}) {
  const [weight, setWeight] = useState(props.initial.weight)
  const [reps, setReps] = useState(props.initial.reps)
  const [rir, setRir] = useState<number | undefined>(props.initial.rir)
  const fixed = isFixed(props.weights)
  const value = { weight, reps, rir }

  // 記録ボタンの表示を、これから記録する値に合わせる
  useEffect(() => {
    if (props.pending) props.onDraft?.(value)
  }, [weight, reps, rir])

  return (
    <form
      id={props.pending ? 'pending-set' : undefined}
      class="set-edit"
      onSubmit={(e) => {
        e.preventDefault()
        ;(document.activeElement as HTMLElement | null)?.blur?.()
        props.onSave(value)
      }}
    >
      {props.label && <p class="eyebrow">セット {props.label}</p>}
      <div class="pair">
        {!fixed && (
          <div>
            <div class="lbl">
              <span>重量</span>
              <span class="muted">kg {COUNT_LABEL[props.ex.load]}</span>
            </div>
            <Stepper
              label="重量"
              value={weight}
              step={2.5}
              min={0}
              decimals
              up={(v) => stepUp(v, props.weights)}
              down={(v) => stepDown(v, props.weights)}
              onChange={setWeight}
            />
          </div>
        )}
        <div>
          <div class="lbl">
            <span>回数{props.ex.perSide ? '（左右各）' : ''}</span>
          </div>
          <Stepper label="回数" value={reps} step={1} min={0} onChange={setReps} />
        </div>
      </div>
      <div>
        <div class="lbl">
          <span>余力（あと何回できたか・任意）</span>
        </div>
        <div class="chips" role="group" aria-label="余力">
          {RIR_CHOICES.map((r) => (
            <button type="button" class="chip" aria-pressed={rir === r} onClick={() => setRir(rir === r ? undefined : r)}>
              {r === RIR_CHOICES[RIR_CHOICES.length - 1] ? `${r}+` : r}
            </button>
          ))}
        </div>
      </div>
      {!props.pending && (
        <div class="grid-2">
          <button type="button" class="btn danger" onClick={() => props.onDelete?.()}>
            削除
          </button>
          <button type="submit" class="btn primary">
            {props.saveLabel ?? '保存'}
          </button>
        </div>
      )}
    </form>
  )
}

function RestTimer(props: { session: Session; onChange: (rest: Session['rest']) => void }) {
  const rest = props.session.rest
  const now = useNow(250, !!rest)
  const chimed = useRef<number | undefined>()
  const end = rest ? rest.startAt + rest.durationSec * 1000 : 0
  const left = rest ? Math.ceil((end - now) / 1000) : 0

  useEffect(() => {
    // 再読み込みで予約した音が消えたときの代わり
    if (rest && left <= 0 && chimed.current !== end && !isChimeScheduled(end) && now - end < 5000) {
      chimed.current = end
      chimeNow()
    }
  }, [left <= 0, end])

  if (!rest) return null
  const adjust = (delta: number) => {
    const next = { ...rest, durationSec: Math.max(0, rest.durationSec + delta) }
    const nextEnd = next.startAt + next.durationSec * 1000
    if (nextEnd > Date.now()) scheduleChime(nextEnd)
    else cancelChime()
    props.onChange(next)
  }
  const over = left <= 0
  const shownSec = Math.abs(left)
  const text = `${over ? '+' : ''}${Math.floor(shownSec / 60)}:${String(shownSec % 60).padStart(2, '0')}`
  const pct = over ? 100 : Math.min(100, ((rest.durationSec - left) / rest.durationSec) * 100)

  return (
    <div class="timer" role="timer" aria-live="off">
      <span class={`t${over ? ' done' : ''}`}>{text}</span>
      <span class="lbl">{over ? '休憩終了' : '休憩'}</span>
      <button class="btn small" onClick={() => adjust(-30)} aria-label="30秒短く">
        −30
      </button>
      <button class="btn small" onClick={() => adjust(30)} aria-label="30秒長く">
        +30
      </button>
      <button
        class="icon-btn"
        aria-label="タイマーを閉じる"
        onClick={() => {
          cancelChime()
          props.onChange(undefined)
        }}
      >
        <X {...ICON} />
      </button>
      <span class="progress" style={{ width: `${pct}%` }} />
    </div>
  )
}

function FinishSheet(props: { open: boolean; onClose: () => void; session: Session }) {
  const [note, setNote] = useState(props.session.note)
  useEffect(() => setNote(props.session.note), [props.open])
  const recorded = props.session.entries.some((e) => done(e.sets).length > 0)

  const finish = async () => {
    cancelChime()
    const entries = props.session.entries.filter((e) => e.sets.length > 0)
    await save({ ...props.session, note, entries, status: 'done', finishedAt: props.session.finishedAt ?? Date.now(), rest: undefined })
    toast('記録しました。次回の提案を更新しました')
    go('today', true)
  }
  const discard = async () => {
    if (!confirm('このトレーニングの記録をすべて消します。元に戻せません')) return
    cancelChime()
    if (props.session.id) await db.sessions.delete(props.session.id)
    go('today', true)
  }

  return (
    <Sheet open={props.open} onClose={props.onClose} title="トレーニングを終える">
      <div class="stack-12">
        <div class="field">
          <label for="note">メモ</label>
          <textarea id="note" class="input" value={note} onInput={(e) => setNote((e.target as HTMLTextAreaElement).value)} placeholder="フォームの気づき、腰の具合など" />
        </div>
        <button class="btn primary big" disabled={!recorded} onClick={finish}>
          記録を保存
        </button>
        {!recorded && <p class="meta">1セット以上記録すると保存できます</p>}
        <button class="btn quiet danger block" onClick={discard}>
          記録を破棄
        </button>
      </div>
    </Sheet>
  )
}
