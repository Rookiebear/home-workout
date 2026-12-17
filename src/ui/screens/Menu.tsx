// ドキュメントの表をそのまま見られる画面
import { ChevronRight } from 'lucide-preact'
import { useState } from 'preact/hooks'
import { STAGES } from '../../config/defaults'
import { PAIR_NOTE, PROGRAM, SAFETY_NOTES } from '../../config/program'
import type { Exercise } from '../../logic/types'
import { ICON } from '../components'
import { ExerciseSheet } from '../ExerciseInfo'
import { useData } from '../hooks'
import { restLabel } from '../workout'

export function MenuScreen() {
  const { exMap } = useData()
  const [info, setInfo] = useState<Exercise | undefined>()
  return (
    <div class="page">
      <h1>メニュー</h1>
      <p class="meta" style={{ marginTop: '4px' }}>
        週3日、1日ずつ空けて A→B→C の順に回す（例：月A・水B・金C）。1日13〜14セット、準備運動込みで40分前後。重量はダンベル1個の重さ
      </p>

      <section class="section">
        <h3 style={{ marginBottom: '8px' }}>進め方</h3>
        <div class="list">
          {([1, 2, 3] as const).map((k) => (
            <div class="row">
              <span class="grow">
                <span class="title" style={{ display: 'block' }}>
                  {STAGES[k].label}
                </span>
                <span class="sub">{STAGES[k].note}</span>
              </span>
            </div>
          ))}
          <div class="row">
            <span class="grow">
              <span class="title" style={{ display: 'block' }}>
                24kgに届いたら
              </span>
              <span class="sub">回数を20〜30回まで増やす。3秒かけて下ろし、限界近くまで行う</span>
            </span>
          </div>
        </div>
        <p class="meta" style={{ marginTop: '8px' }}>
          {PAIR_NOTE}
        </p>
      </section>

      {PROGRAM.map((day) => (
        <section class="section">
          <h2>
            {day.name}　{day.focus}
          </h2>
          <div style={{ marginTop: '8px' }}>
            {day.blocks.map((b) => (
              <div class="block">
                {b.length > 1 && (
                  <div class="block-head">
                    <span>交互に行う</span>
                    <span class="num">1組ごとに{restLabel(exMap.get(b[0])?.restSec ?? 90)}</span>
                  </div>
                )}
                {b.map((id, i) => {
                  const ex = exMap.get(id)
                  if (!ex) return null
                  return (
                    <button type="button" class="home-ex" onClick={() => setInfo(ex)}>
                      <span class="name">
                        {b.length > 1 && <span class="pair-tag">A{i + 1}</span>}
                        <span class="ellipsis grow">{ex.name}</span>
                        <ChevronRight {...ICON} class="chev" />
                      </span>
                      <span class="target" style={{ display: 'block' }}>
                        {ex.weightText}
                        <span class="muted">
                          {' '}
                          · {ex.perSide ? '左右各' : ''}
                          {ex.repMin === ex.repMax ? ex.repMin : `${ex.repMin}〜${ex.repMax}`}回×{ex.sets}
                          {b.length === 1 ? ` · 休憩${restLabel(ex.restSec)}` : ''}
                        </span>
                      </span>
                      <span class="sub" style={{ display: 'block' }}>
                        {ex.cue}
                      </span>
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </section>
      ))}

      <section class="section">
        <h3 style={{ marginBottom: '8px' }}>安全面の注意</h3>
        <ul class="notes">
          {SAFETY_NOTES.map((n) => (
            <li>{n}</li>
          ))}
        </ul>
      </section>

      <ExerciseSheet ex={info} onClose={() => setInfo(undefined)} />
    </div>
  )
}
