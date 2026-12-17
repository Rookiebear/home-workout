import Dexie, { type Table } from 'dexie'
import { defaultSettings } from '../config/defaults'
import { makeBackup, type BackupData, type BackupMedia } from '../logic/backup'
import type { Pain, Session, Settings, UserMedia } from '../logic/types'

class HomeDB extends Dexie {
  settings!: Table<Settings, string>
  sessions!: Table<Session, number>
  pains!: Table<Pain, number>
  media!: Table<UserMedia, string>

  constructor() {
    super('home-workout')
    this.version(1).stores({
      settings: 'id',
      sessions: '++id, date, status',
      pains: '++id, joint, startDate',
      // 自分で追加した動きのGIF・画像・動画（種目ごとに1つ）
      media: 'exerciseId',
    })
  }
}

export const db = new HomeDB()

export async function ensureSeeded(): Promise<void> {
  if (!(await db.settings.get('main'))) await db.settings.put(defaultSettings())
  // Safari が使っていないサイトのデータを消さないよう頼む
  navigator.storage?.persist?.().catch(() => undefined)
}

export async function getSettings(): Promise<Settings> {
  return { ...defaultSettings(), ...((await db.settings.get('main')) ?? {}) }
}

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch, id: 'main' as const }
  await db.settings.put(next)
  return next
}

export async function exportAll(nowIso: string): Promise<string> {
  const data: BackupData = {
    settings: await db.settings.toArray(),
    sessions: await db.sessions.toArray(),
    pains: await db.pains.toArray(),
    media: await Promise.all((await db.media.toArray()).map(mediaToBackup)),
  }
  return JSON.stringify(makeBackup(data, nowIso), null, 2)
}

export async function importAll(data: BackupData): Promise<void> {
  const media = (data.media ?? []).map(mediaFromBackup)
  await db.transaction('rw', [db.settings, db.sessions, db.pains, db.media], async () => {
    await Promise.all([db.settings, db.sessions, db.pains, db.media].map((t) => t.clear()))
    await db.settings.bulkPut(data.settings.length ? data.settings : [defaultSettings()])
    await db.sessions.bulkPut(data.sessions)
    await db.pains.bulkPut(data.pains)
    await db.media.bulkPut(media)
  })
}

// ── 自分で追加した動きのメディア ─────────────────────────

/** 1種目あたりの上限。大きな動画で端末の保存容量を使い切らないように */
export const MEDIA_MAX_BYTES = 20 * 1024 * 1024

export async function saveUserMedia(exerciseId: string, file: File): Promise<void> {
  await db.media.put({ exerciseId, blob: file, type: file.type, name: file.name, addedAt: Date.now() })
}

export async function removeUserMedia(exerciseId: string): Promise<void> {
  await db.media.delete(exerciseId)
}

async function mediaToBackup(m: UserMedia): Promise<BackupMedia> {
  const buf = new Uint8Array(await m.blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { exerciseId: m.exerciseId, type: m.type, name: m.name, addedAt: m.addedAt, data: btoa(bin) }
}

function mediaFromBackup(m: BackupMedia): UserMedia {
  const bin = atob(m.data)
  const buf = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i)
  return { exerciseId: m.exerciseId, type: m.type, name: m.name, addedAt: m.addedAt, blob: new Blob([buf], { type: m.type }) }
}
