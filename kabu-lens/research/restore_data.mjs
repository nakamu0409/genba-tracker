// しまったデータ（pack_data.mjs）を、記録帳の asset から戻す（12/27 作り直し）
//   1. 記録帳の DB の research_store/latest（組 core）を index.json に保存する（{id, data} の形でも data だけでもよい）
//   2. parts に並ぶ asset を全部、1つずつ読む（mcp の read_asset、max_bytes 4194304）。長いので結果は tool-results のフォルダにファイルで残る。そのままでよい
//   3. node kabu-lens/research/restore_data.mjs index.json <その結果が並ぶフォルダ>
// ファイルの名前は何でもよい（中の印 KLP2|組|番号| を探す）。欠けた番号と sha256 が合わないものは × で出して、書かない
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { unbr, decodeBars } from './store_codec.mjs'
const [idxPath, dir, outRoot] = process.argv.slice(2)
if (!idxPath || !dir) { console.error('使い方: node restore_data.mjs index.json <asset を読んだ結果のフォルダ> [戻す先（省けば research/）]'); process.exit(1) }
const raw = readFileSync(idxPath, 'utf-8')
let idx = null // 道具の結果のファイル（前後に説明の文が付く）をそのまま渡してもよい
for (const t of [raw, ...raw.split('\n')]) { try { const j = JSON.parse(t); for (const x of [j, j?.data, j?.docs?.[0]?.data]) if (x?.v === 2 && x.parts) idx = x } catch {} }
if (!idx) { console.error('index（v: 2 と parts のあるもの）が見つからない。research_store/latest を使う'); process.exit(1) }
const root = outRoot || new URL('.', import.meta.url).pathname, sha = b => createHash('sha256').update(b).digest('hex'), got = new Map()
for (const f of readdirSync(dir)) { const p = join(dir, f), st = statSync(p); if (!st.isFile() || st.size > 2e7) continue
  for (const m of readFileSync(p, 'latin1').matchAll(/KLP2\|(\w+)\|(\d+)\|([A-Za-z0-9+/=]+)\|END/g)) if (m[1] === idx.set) got.set(Number(m[2]), Buffer.from(m[3], 'base64')) }
const miss = idx.parts.map((id, k) => [k, id]).filter(([k]) => !got.has(k))
if (miss.length) { console.log('× 足りない asset（もう一度読む）:', miss.map(([k, id]) => `${k}=${id}`).join(' ')); process.exit(1) }
const all = Buffer.concat(idx.parts.map((_, k) => got.get(k)))
if (sha(all) !== idx.sha256) { console.log('× 全体の sha256 が合わない（別の日の asset が混ざっていないか見る）'); process.exit(1) }
let bad = 0
for (const f of idx.files) {
  let buf = unbr(all.subarray(f.at, f.at + f.len)); if (f.codec === 'bars') buf = Buffer.from(JSON.stringify(decodeBars(buf)))
  if (sha(buf) !== f.sha256) { console.log(`× ${f.path}: sha256 が合わない`); bad++; continue }
  const o = join(root, f.path); mkdirSync(dirname(o), { recursive: true }); writeFileSync(o, buf); console.log(`○ ${f.path}（${(buf.length / 1e6).toFixed(1)}MB）`)
}
process.exit(bad ? 1 : 0)
