// 種目の動きの画像を free-exercise-db（The Unlicense／パブリックドメイン）から取り込む。
// src/config/program.ts の "media" に書いた画像集の種目IDごとに、開始と終了の2枚を
// public/media/<自分の種目ID>/0.jpg・1.jpg に保存する。オフラインで見られるようリポジトリに同梱する。
// アプリではこの2枚を交互に切り替えて GIF のように見せる。
//
//   node scripts/fetch-media.mjs          足りない画像だけ取得
//   node scripts/fetch-media.mjs --force  すべて取り直す
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { get } from 'node:https'

const SOURCE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises'
const force = process.argv.includes('--force')

// program.ts から id と media の組を読み取る（TypeScript を実行せずに済むよう正規表現で）
const src = readFileSync('src/config/program.ts', 'utf8')
const pairs = [...src.matchAll(/id: '([^']+)',[\s\S]*?media: '([^']+)'/g)].map((m) => ({ id: m[1], media: m[2] }))

function download(url) {
  return new Promise((resolve, reject) => {
    get(url, (res) => {
      if (res.statusCode !== 200) {
        res.resume()
        reject(new Error(`${res.statusCode} ${url}`))
        return
      }
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve(Buffer.concat(chunks)))
    }).on('error', reject)
  })
}

let fetched = 0
const failed = []
for (const { id, media } of pairs) {
  const dir = `public/media/${id}`
  mkdirSync(dir, { recursive: true })
  for (const frame of [0, 1]) {
    const out = `${dir}/${frame}.jpg`
    if (!force && existsSync(out)) continue
    try {
      const buf = await download(`${SOURCE}/${media}/${frame}.jpg`)
      // JPEG の先頭（FF D8）だけを受け付ける。画像以外は保存しない
      if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error(`JPEGではありません: ${media}/${frame}.jpg`)
      writeFileSync(out, buf)
      fetched++
    } catch (e) {
      failed.push(`${id}: ${e.message}`)
    }
  }
}

writeFileSync(
  'public/media/CREDITS.txt',
  [
    '種目の画像は free-exercise-db（https://github.com/yuhonas/free-exercise-db）のものです。',
    'ライセンス：The Unlicense（パブリックドメイン相当）',
    '',
    ...pairs.map((p) => `${p.id}\t${p.media}`),
    '',
  ].join('\n'),
)

console.log(`${pairs.length}種目・${fetched}枚を取得`)
if (failed.length) {
  console.error(failed.join('\n'))
  process.exit(1)
}
