// 調べもののデータ（.gitignore の JSON）を、記録帳の asset にしまう形に分ける（restore_data.mjs で戻す）
// 使い方: node kabu-lens/research/pack_data.mjs <出力フォルダ> → <出力フォルダ>/*.txt と plan.json（どの txt がどのファイルか。asset の id は上げたあとに入れる）
// 大きいファイルは gzip → base64 → 14MB ごとの part、小さいファイルは bundle（{name: base64} の JSON）にまとめる
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
const out = process.argv[2]; if (!out) { console.error('使い方: node pack_data.mjs <出力フォルダ>'); process.exit(1) }
const root = new URL('.', import.meta.url).pathname
const BIG = ['wide', 'wide_small', 'jq_fins']
const SMALL = [['irevents2', 'jq_delisted', 'supply_margin'], ['irevents', 'irevents_more', 'irhist', 'irhist_all', 'irhist_small', 'bb_detail', 'buyback_pdfs', 'div_detail', 'split_detail', 'order_pdfs', 'order_sales', 'jq_master', 'supply_short', 'supply_share', 'kessan', 'tanshin', 'sector']]
// 海外の指数（world/ の下。VIX・S&P500・SOX を口座全体の試算が使う）
const WORLD = ['GSPC', 'SOX', 'VIX', 'N225', 'DJI', 'IXIC', 'TNX', 'JPYX']
const CH = 14e6, plan = { files: [] }
const enc = name => { const buf = readFileSync(join(root, name + '.json')); return { b64: gzipSync(buf, { level: 9 }).toString('base64'), sha256: createHash('sha256').update(buf).digest('hex') } }
for (const name of BIG) {
  if (!existsSync(join(root, name + '.json'))) continue
  const { b64, sha256 } = enc(name), parts = []
  for (let k = 0; k * CH < b64.length; k++) { const fn = `${name}.${k}.txt`; writeFileSync(join(out, fn), b64.slice(k * CH, (k + 1) * CH)); parts.push(fn) }
  plan.files.push({ name, path: name + '.json', sha256, parts })
}
SMALL.forEach((group, j) => {
  const b = {}, fn = `bundle${j}.txt`
  for (const name of group) { if (!existsSync(join(root, name + '.json'))) continue; const { b64, sha256 } = enc(name); b[name] = b64; plan.files.push({ name, path: name + '.json', sha256, bundle: fn }) }
  writeFileSync(join(out, fn), JSON.stringify(b))
})
{
  const b = {}, fn = `bundle${SMALL.length}.txt`
  for (const w of WORLD) { const path = `world/${w}.json`; if (!existsSync(join(root, path))) continue; const buf = readFileSync(join(root, path)); b['world_' + w] = gzipSync(buf, { level: 9 }).toString('base64'); plan.files.push({ name: 'world_' + w, path, sha256: createHash('sha256').update(buf).digest('hex'), bundle: fn }) }
  writeFileSync(join(out, fn), JSON.stringify(b))
}
writeFileSync(join(out, 'plan.json'), JSON.stringify(plan, null, 1))
console.log(plan.files.length, 'files')
