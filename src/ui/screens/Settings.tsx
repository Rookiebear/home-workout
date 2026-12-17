import { Download, Upload } from 'lucide-preact'
import { useRef, useState } from 'preact/hooks'
import { BACKUP_REMIND_DAYS, STAGES, defaultDumbbellWeights } from '../../config/defaults'
import { exportAll, importAll, updateSettings } from '../../db/db'
import { BackupError, backupFileName, parseBackup } from '../../logic/backup'
import { daysBetween } from '../../logic/dates'
import { stageOf } from '../../logic/progress'
import { formatKg, parseWeights } from '../../logic/weights'
import { ICON, Stepper } from '../components'
import { toast, todayISO, useData } from '../hooks'

export function WeightsField(props: { value: number[]; onChange: (v: number[]) => void }) {
  const [text, setText] = useState(props.value.map(formatKg).join(', '))
  const parsed = parseWeights(text)
  return (
    <div class="field">
      <label for="weights">ダンベル1個の重さの段階（kg）</label>
      <textarea
        id="weights"
        class="input"
        rows={3}
        value={text}
        onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
        onBlur={() => parsed.length && props.onChange(parsed)}
      />
      <p class="meta">カンマか空白で区切る。提案はこの段階に丸め、ちょうどの段階がなければ軽い方を選ぶ。いちばん重い段階に届いたら回数を伸ばす方向に切り替える</p>
      <button
        type="button"
        class="link"
        style={{ alignSelf: 'flex-start' }}
        onClick={() => {
          const d = defaultDumbbellWeights()
          setText(d.map(formatKg).join(', '))
          props.onChange(d)
        }}
      >
        初期値（2.5kg刻み＋24kg）に戻す
      </button>
    </div>
  )
}

export function SettingsScreen() {
  const { settings } = useData()
  const today = todayISO()
  const file = useRef<HTMLInputElement>(null)
  const stage = stageOf(settings.programStart, today)
  const sinceExport = settings.lastExportAt ? daysBetween(settings.lastExportAt.slice(0, 10), today) : undefined

  const exportNow = async () => {
    const json = await exportAll(new Date().toISOString())
    const blob = new Blob([json], { type: 'application/json' })
    const name = backupFileName(today)
    const f = new File([blob], name, { type: 'application/json' })
    // iPhone では共有シートから「ファイル」に保存できる
    if (navigator.canShare?.({ files: [f] })) {
      try {
        await navigator.share({ files: [f] })
      } catch {
        return
      }
    } else {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = name
      a.click()
      URL.revokeObjectURL(a.href)
    }
    await updateSettings({ lastExportAt: new Date().toISOString() })
    toast('書き出しました')
  }

  const importFile = async (f: File | undefined) => {
    if (!f) return
    try {
      const data = parseBackup(await f.text())
      if (!confirm('いまの記録と設定を、ファイルの内容で置き換えます')) return
      await importAll(data)
      toast('読み込みました')
    } catch (e) {
      toast(e instanceof BackupError ? e.message : '読み込めませんでした')
    }
  }

  return (
    <div class="page">
      <h1>設定</h1>

      <section class="section">
        <WeightsField value={settings.dumbbellWeights} onChange={(v) => updateSettings({ dumbbellWeights: v })} />
      </section>

      <section class="section">
        <div class="between">
          <div>
            <h3>いつもの持ち時間</h3>
            <p class="meta">超える日はサイドレイズなど単関節種目のセットから削る</p>
          </div>
          <div style={{ width: '184px' }}>
            <Stepper compact label="いつもの持ち時間" unit="分" value={settings.budgetMin} step={5} min={15} onChange={(v) => updateSettings({ budgetMin: v })} />
          </div>
        </div>
      </section>

      <section class="section">
        <h3>再開の段階</h3>
        <p class="meta" style={{ marginTop: '4px' }}>
          いまは{STAGES[stage].label}
          {settings.programStart ? `（1週目の初日：${settings.programStart}）` : '（最初のトレーニングの日から数えます）'}
        </p>
        <div class="field" style={{ marginTop: '8px' }}>
          <label for="start">1週目の初日</label>
          <input
            id="start"
            type="date"
            class="input"
            value={settings.programStart ?? ''}
            max={today}
            onChange={(e) => updateSettings({ programStart: (e.target as HTMLInputElement).value || undefined })}
          />
        </div>
        <button class="btn block" style={{ marginTop: '8px' }} onClick={() => confirm('今日を再開の1週目の初日にします') && updateSettings({ programStart: today })}>
          今日から1週目をやり直す
        </button>
      </section>

      <section class="section">
        <h3>バックアップ</h3>
        <p class="meta" style={{ marginTop: '4px' }}>
          記録はこの端末の中だけに保存されます。
          {sinceExport === undefined ? 'まだ書き出していません' : `前回の書き出しは${sinceExport}日前`}
          {sinceExport !== undefined && sinceExport >= BACKUP_REMIND_DAYS ? '。そろそろ書き出しておくと安心です' : ''}
        </p>
        <div class="grid-2" style={{ marginTop: '8px' }}>
          <button class="btn" onClick={() => file.current?.click()}>
            <Upload {...ICON} />
            読み込む
          </button>
          <button class="btn primary" onClick={exportNow}>
            <Download {...ICON} />
            書き出す
          </button>
        </div>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const el = e.target as HTMLInputElement
            importFile(el.files?.[0]).finally(() => (el.value = ''))
          }}
        />
      </section>

      <section class="section">
        <h3>画像について</h3>
        <p class="meta" style={{ marginTop: '4px' }}>
          種目の動きの画像は free-exercise-db（パブリックドメイン）の開始・終了の2枚です。各種目の「自分のGIFを追加」から、自分で用意したGIF・動画に差し替えられます（この端末にだけ保存）。フォームの動画は MuscleWiki などのリンク先で見られます
        </p>
      </section>
    </div>
  )
}

export function Onboarding() {
  const { settings } = useData()
  const [weights, setWeights] = useState(settings.dumbbellWeights)
  return (
    <div class="page bare">
      <p class="eyebrow">家トレ再開メニュー（ダンベル）</p>
      <h1 style={{ marginTop: '4px' }}>はじめに</h1>
      <p class="meta" style={{ marginTop: '8px' }}>
        可変式ダンベルとアジャスタブルベンチで、Day A→B→C を週3日、1日ずつ空けて回します。最初のトレーニングの日から、1週目・2週目・3週目以降の段階でセット数と余力を変えます
      </p>
      <section class="section">
        <WeightsField value={weights} onChange={setWeights} />
      </section>
      <button class="btn primary big" style={{ marginTop: '24px' }} onClick={() => updateSettings({ dumbbellWeights: weights, onboarded: true })}>
        この段階で始める
      </button>
    </div>
  )
}
