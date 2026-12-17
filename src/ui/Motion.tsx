// 種目の動きを見せる。自分で追加したGIF・画像・動画があればそれを、
// なければ同梱の2枚（開始と終了）を交互に切り替えてGIFのように見せる
import { ExternalLink, ImagePlus, Trash2 } from 'lucide-preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { MEDIA_MAX_BYTES, db, removeUserMedia, saveUserMedia } from '../db/db'
import type { Exercise } from '../logic/types'
import { ICON } from './components'
import { toast, useLive } from './hooks'

const FRAME_MS = 900

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

export function bundledFrames(ex: Exercise): string[] | undefined {
  if (!ex.media) return undefined
  const base = `${import.meta.env.BASE_URL}media/${ex.id}`
  return [`${base}/0.jpg`, `${base}/1.jpg`]
}

export function Motion({ ex }: { ex: Exercise }) {
  const own = useLive(() => db.media.get(ex.id), [ex.id])
  const url = useMemo(() => (own ? URL.createObjectURL(own.blob) : undefined), [own])
  useEffect(() => () => url && URL.revokeObjectURL(url), [url])

  const frames = bundledFrames(ex)
  const [frame, setFrame] = useState(0)
  const [auto, setAuto] = useState(!reducedMotion())
  useEffect(() => {
    if (own || !frames || !auto) return
    const id = setInterval(() => setFrame((f) => 1 - f), FRAME_MS)
    return () => clearInterval(id)
  }, [own, ex.id, auto])

  if (own && url) {
    return (
      <figure class="motion">
        {own.type.startsWith('video/') ? (
          <video src={url} autoplay loop muted playsInline aria-label={`${ex.name}の動き`} />
        ) : (
          <img src={url} alt={`${ex.name}の動き`} />
        )}
        <figcaption class="mono">自分で追加した{own.type.startsWith('video/') ? '動画' : '画像'}</figcaption>
      </figure>
    )
  }

  if (!frames) return null
  return (
    <figure class="motion">
      <button type="button" class="motion-frames" aria-label={auto ? '動きを止める' : '動かす'} aria-pressed={!auto} onClick={() => setAuto((a) => !a)}>
        {frames.map((src, i) => (
          <img src={src} alt={i === 0 ? `${ex.name}の開始姿勢` : `${ex.name}の終了姿勢`} class={frame === i ? 'on' : ''} loading="lazy" decoding="async" />
        ))}
        <span class="motion-step mono">{frame === 0 ? '開始' : '終了'}</span>
      </button>
      <figcaption class="mono">画像：free-exercise-db（パブリックドメイン） · タップで{auto ? '止める' : '動かす'}</figcaption>
    </figure>
  )
}

/** フォームのリンクと、自分のGIF・動画の追加・削除 */
export function MotionTools({ ex }: { ex: Exercise }) {
  const own = useLive(() => db.media.get(ex.id), [ex.id])
  const input = useRef<HTMLInputElement>(null)
  const pick = async (file: File | undefined) => {
    if (!file) return
    if (!/^(image|video)\//.test(file.type)) return toast('GIF・画像・動画を選んでください')
    if (file.size > MEDIA_MAX_BYTES) return toast('20MB以下のファイルを選んでください')
    await saveUserMedia(ex.id, file)
    toast('動きの画像を追加しました')
  }
  return (
    <div class="motion-tools">
      {ex.link && (
        <a class="btn quiet small" href={ex.link.url} target="_blank" rel="noopener noreferrer">
          <ExternalLink {...ICON} size={16} />
          {ex.link.label}
        </a>
      )}
      <button type="button" class="btn quiet small" onClick={() => input.current?.click()}>
        <ImagePlus {...ICON} size={16} />
        {own ? 'GIFを替える' : '自分のGIFを追加'}
      </button>
      {own && (
        <button
          type="button"
          class="btn quiet small"
          aria-label="自分で追加したGIFを消す"
          onClick={() => confirm('自分で追加したGIF・動画を消して、同梱の画像に戻します') && removeUserMedia(ex.id)}
        >
          <Trash2 {...ICON} size={16} />
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*,video/*"
        hidden
        onChange={(e) => {
          const el = e.target as HTMLInputElement
          pick(el.files?.[0]).finally(() => (el.value = ''))
        }}
      />
    </div>
  )
}
