import { SCHEMA_VERSION, defaultSettings } from '../config/defaults'
import type { Pain, Session, Settings } from './types'

/** 自分で追加したメディア。中身は base64 */
export interface BackupMedia {
  exerciseId: string
  type: string
  name: string
  addedAt: number
  data: string
}

export interface BackupData {
  settings: Settings[]
  sessions: Session[]
  pains: Pain[]
  media?: BackupMedia[]
}

export interface BackupFile {
  app: 'home-workout'
  schemaVersion: number
  exportedAt: string
  data: BackupData
}

export function makeBackup(data: BackupData, exportedAt: string): BackupFile {
  return { app: 'home-workout', schemaVersion: SCHEMA_VERSION, exportedAt, data }
}

export function backupFileName(isoDate: string): string {
  return `home-workout-backup-${isoDate}.json`
}

export class BackupError extends Error {}

export function parseBackup(text: string): BackupData {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new BackupError('JSONとして読み込めませんでした')
  }
  if (!raw || typeof raw !== 'object') throw new BackupError('バックアップの形式ではありません')
  const file = raw as BackupFile
  if (file.app !== 'home-workout' || typeof file.schemaVersion !== 'number' || !file.data) {
    throw new BackupError('このアプリのバックアップではありません')
  }
  if (file.schemaVersion > SCHEMA_VERSION) {
    throw new BackupError('新しいバージョンのアプリで書き出されたファイルです。アプリを更新してください')
  }
  const d = file.data
  const arr = <T>(v: T[] | undefined): T[] => (Array.isArray(v) ? v : [])
  return {
    settings: arr(d.settings).map((s) => ({ ...defaultSettings(), ...s, id: 'main' as const })),
    sessions: arr(d.sessions),
    pains: arr(d.pains),
    media: arr(d.media),
  }
}
