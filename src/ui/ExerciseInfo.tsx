// 種目の動き・やり方のポイント・安全面の注意・フォームのリンク
import { TriangleAlert } from 'lucide-preact'
import type { Exercise } from '../logic/types'
import { Sheet } from './components'
import { Motion, MotionTools } from './Motion'
import { restLabel } from './workout'

export function Warning({ text }: { text: string }) {
  return (
    <p class="note-warn" style={{ marginTop: '8px' }}>
      <TriangleAlert size={16} strokeWidth={1.5} />
      {text}
    </p>
  )
}

export function ExerciseInfo({ ex, compact }: { ex: Exercise; compact?: boolean }) {
  return (
    <div>
      <Motion ex={ex} />
      <MotionTools ex={ex} />
      <p class="cue">{ex.cue}</p>
      {ex.warning && <Warning text={ex.warning} />}
      {!compact && ex.safety?.length ? (
        <ul class="notes" style={{ marginTop: '10px' }}>
          {ex.safety.map((s) => (
            <li>{s}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

export function ExerciseSheet({ ex, onClose }: { ex?: Exercise; onClose: () => void }) {
  return (
    <Sheet open={!!ex} onClose={onClose} title={ex?.name}>
      {ex && (
        <>
          <p class="meta num">
            {ex.weightText} · {ex.perSide ? '左右各' : ''}
            {ex.repMin === ex.repMax ? ex.repMin : `${ex.repMin}〜${ex.repMax}`}回×{ex.sets} · 休憩{restLabel(ex.restSec)}
          </p>
          <ExerciseInfo ex={ex} />
        </>
      )}
    </Sheet>
  )
}
