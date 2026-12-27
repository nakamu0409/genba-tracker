// 調べもののデータ（.gitignore の JSON など）を、記録帳の asset にしまう形に分ける（restore_data.mjs で戻す。12/27 作り直し）
// 使い方: node kabu-lens/research/pack_data.mjs <出力フォルダ> [core|extra]
//   core（既定）＝研究の日（study_combined）が使うもの／extra＝それ以外（1時間足・5分足など。毎週は読まない）
//   → <出力フォルダ>/<組>.00.txt … と plan.json（{v: 2, set, parts: [名前…], files: [{path, sha256, codec, at, len}]}）。asset に上げたら parts を asset の id に替えて research_store に入れる
// 記録帳の読み取りの道具は、文字の asset を1つ 4,194,304 バイトまでしか読めない（12/27 に研究の日が止まった）。1つ 3.9MB より小さく分ける
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { br, encodeBars, decodeBars } from './store_codec.mjs'
const out = process.argv[2], set = process.argv[3] || 'core'; if (!out) { console.error('使い方: node pack_data.mjs <出力フォルダ> [core|extra]'); process.exit(1) }
const root = new URL('.', import.meta.url).pathname, sha = b => createHash('sha256').update(b).digest('hex')
const BARS = ['wide.json', 'wide_small.json']
const CORE = [...BARS, 'swing/bench1306.json', 'monthly_events.json', ...['irevents', 'irevents2', 'irevents_more', 'irhist', 'irhist_all', 'irhist_small', 'bb_detail', 'buyback_pdfs', 'waku_pdfs', 'div_detail', 'split_detail', 'order_pdfs', 'order_sales', 'jq_master', 'supply_margin', 'supply_short', 'kessan', 'sector'].map(x => x + '.json'), ...(existsSync(join(root, 'world')) ? readdirSync(join(root, 'world')).map(x => 'world/' + x) : [])]
const EXTRA = ['supply_share', 'tanshin', 'jq_delisted', 'monthly_pdfs', 'monthly_titles', 'fin5', 'bb_progress', 'day/five', 'day/hour'].map(x => x + '.json')
const RAW = 2925000 // base64 にすると 3,900,000 文字
const files = [], bufs = []; let at = 0
for (const path of set === 'extra' ? EXTRA : CORE) {
  if (!existsSync(join(root, path))) { console.error('- 無い:', path); continue }
  const buf = readFileSync(join(root, path)), h = sha(buf); let z = null, codec = 'br'
  if (BARS.includes(path)) try { const e = encodeBars(JSON.parse(buf.toString())); if (sha(Buffer.from(JSON.stringify(decodeBars(e)))) === h) { z = br(e); codec = 'bars' } else console.error('△', path, '戻すと元とちがうので、そのまま縮める') } catch (e) { console.error('△', path, e.message) }
  z ||= br(buf)
  files.push({ path, sha256: h, codec, at, len: z.length }); bufs.push(z); at += z.length
  console.log(`${path} ${(buf.length / 1e6).toFixed(1)}MB → ${(z.length / 1e6).toFixed(1)}MB ${codec}`)
}
mkdirSync(out, { recursive: true })
const all = Buffer.concat(bufs), parts = []
for (let k = 0; k * RAW < all.length; k++) { const fn = `${set}.${String(k).padStart(2, '0')}.txt`; writeFileSync(join(out, fn), `KLP2|${set}|${k}|${all.subarray(k * RAW, (k + 1) * RAW).toString('base64')}|END`); parts.push(fn) }
writeFileSync(join(out, 'plan.json'), JSON.stringify({ v: 2, set, sha256: sha(all), bytes: all.length, parts, files }, null, 1))
console.log(parts.length, '個', (all.length / 1e6).toFixed(1) + 'MB', sha(all).slice(0, 12))
