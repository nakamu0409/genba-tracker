// 企業の行動のデータ（開示の一覧）を、きのうまで足す。extend_data.mjs（値段）と一緒に、研究の日の始めに使う（12/28）
//   もと：東証の TDnet（kabu-lens.mjs --tdnet）。**約1か月で消える**ので、月に1回は動かす
//   足す先：irevents.json（wide の会社）・irevents2.json（全部）・irevents_more.json（受注など）・irhist_all.json／irhist_small.json（決算短信の日）
//           buyback_pdfs.json・waku_pdfs.json（自社株買いの PDF の文字）・bb_detail.json（取得の割合・期間・方法）
//   増配の幅（div_detail.json）は、このあと collect_div_detail.mjs を動かす
// 使い方: node kabu-lens/research/extend_events.mjs [始めの日 YYYY-MM-DD] [終わりの日]
//   省略すると irevents2.json の最後の日〜きのう（日本時間）。同じ行は2回入らないので、何度動かしてもよい
import { readFileSync, writeFileSync, existsSync, renameSync, mkdtempSync, rmSync, realpathSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isBuybackTitle, parseBuybackPdf } from '../../.claude/scripts/kabu-lens.mjs'

const KEEP = /自己株式|自社株|株式分割|株主優待|配当/
const KEEP_MORE = /業務提携|資本提携|資本業務提携|受注|中期経営計画|公開買付け|公開買付|累進配当|配当方針|株主還元/
const KESSAN = /決算短信/
const han = s => s.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
/** 決算短信の題名 → 1Q・2Q・3Q・通期 */
export const kessanKind = t => { const m = han(t).match(/第\s*([1-4])\s*四半期/); return m ? `${m[1]}Q` : /中間期/.test(t) ? '2Q' : '通期' }
/** 新しい行を会社ごとの一覧の頭に足す（日付・題名が同じ行は足さない）。足した数を返す */
export function mergeRows(data, code, rows) {
  const old = Array.isArray(data[code]) ? data[code] : []
  const seen = new Set(old.map(r => r.date + r.title)), add = []
  for (const r of rows) if (!seen.has(r.date + r.title)) { seen.add(r.date + r.title); add.push(r) }
  if (add.length) data[code] = [...add, ...old].sort((a, b) => (a.date + a.time < b.date + b.time ? 1 : a.date + a.time > b.date + b.time ? -1 : 0))
  return add.length
}
const isWaku = s => !isBuybackTitle(s) && /(自己株式|自己の株式)/.test(s) && /取得/.test(s) && !/(公開買付|特定の株主|子会社が保有|延長|事後調整|ＣＢ|CB|補足|取得状況|結果|終了|完了|経過|ToSTNeT|ＴｏＳＴＮｅＴ|立会外|訂正|消却|処分)/.test(s)

// collect_bb_detail.mjs と同じ呼び名
const bbMethod = t => /公開買付/.test(t) ? 'TOB' : /ToSTNeT|ＴｏＳＴＮｅＴ|立会外/i.test(t) ? 'ToSTNeT' : /信託/.test(t) ? '信託' : /市場買付|市場における|取引所における/.test(t) ? '市場' : 'その他'

async function main() {
  const P = f => fileURLToPath(new URL(f, import.meta.url))
  const load = f => existsSync(P(f)) ? JSON.parse(readFileSync(P(f), 'utf-8')) : {}
  const save = (f, d) => { writeFileSync(P(f) + '.tmp', JSON.stringify(d)); renameSync(P(f) + '.tmp', P(f)) }
  const F = Object.fromEntries(['irevents', 'irevents2', 'irevents_more', 'irhist_all', 'irhist_small', 'buyback_pdfs', 'waku_pdfs', 'bb_detail'].map(k => [k, load(`./${k}.json`)]))
  let last = ''
  for (const l of Object.values(F.irevents2)) for (const r of l || []) if (r.date > last) last = r.date
  const from = process.argv[2] || last, to = process.argv[3] || new Date(Date.now() + 9 * 3600e3 - 864e5).toISOString().slice(0, 10)
  if (!/^\d{4}-\d\d-\d\d$/.test(from)) throw new Error('始めの日が分からない')
  const days = []
  for (let t = Date.parse(from); t <= Date.parse(to); t += 864e5) if (![0, 6].includes(new Date(t).getUTCDay())) days.push(new Date(t).toISOString().slice(0, 10))
  const LENS = P('../../.claude/scripts/kabu-lens.mjs')
  const run = (cmd, args) => new Promise(res => { const p = spawn(cmd, args); const ch = []; p.stdout.on('data', d => ch.push(d)); p.stderr.resume(); p.on('close', st => res(st === 0 ? Buffer.concat(ch).toString('utf-8') : null)) })
  const got = {}, bad = [], q = [...days]
  await Promise.all([0, 1, 2].map(async () => { while (q.length) { const d = q.shift(); try { const j = JSON.parse(await run('node', [LENS, '--tdnet', d.replace(/-/g, '')])); if (!j.rows?.length) throw 0; got[d] = j.rows } catch { bad.push(d) } } }))
  const n = { irevents: 0, irevents2: 0, irevents_more: 0, irhist_all: 0, irhist_small: 0 }, pdfs = []
  for (const d of days) for (const x of got[d] || []) {
    const c = x.code, title = x.title, row = { date: d, time: x.time, title }
    const put = (k, r) => { if (c in F[k]) n[k] += mergeRows(F[k], c, [r]) }
    if (KEEP.test(title)) put('irevents', row)
    if (KEEP.test(title) || /決算|業績予想|分売/.test(title)) put('irevents2', row)
    if (KEEP_MORE.test(title)) put('irevents_more', row)
    if (KESSAN.test(title)) for (const k of ['irhist_all', 'irhist_small']) put(k, { date: d, time: x.time, kind: kessanKind(title), title })
    if (x.pdf && (c in F.irevents || c in F.irevents2)) { const k = isBuybackTitle(title) ? 'buyback_pdfs' : isWaku(title) ? 'waku_pdfs' : null; if (k && !F[k][`${c}|${d}`]?.text) pdfs.push({ k, key: `${c}|${d}`, time: x.time, url: x.pdf, title }) }
  }
  const tmp = mkdtempSync(join(tmpdir(), 'exev-')); let ok = 0; const all = pdfs.length
  await Promise.all([0, 1, 2].map(async w => { while (pdfs.length) {
    const x = pdfs.shift(), pp = join(tmp, `${w}.pdf`)
    const r = await run('curl', ['-sS', '--fail', '--max-time', '40', '-A', 'Mozilla/5.0', '-o', pp, x.url])
    const text = r === null ? null : (spawnSync('pdftotext', ['-layout', '-l', '2', pp, '-'], { encoding: 'utf-8' }).stdout || '').slice(0, 5000)
    if (text?.trim()) { ok++; F[x.k][x.key] = { url: x.url, title: x.title, text }; const b = parseBuybackPdf(text), dk = `${x.key}|${x.time}`; if (x.k === 'buyback_pdfs' && !F.bb_detail[dk]) F.bb_detail[dk] = { id: x.url.match(/(\d+)\.pdf/)?.[1], pct: b.pct ?? undefined, amountOku: b.amount_oku ?? undefined, days: b.days ?? undefined, method: bbMethod(text) } }
    await new Promise(r => setTimeout(r, 200))
  } }))
  rmSync(tmp, { recursive: true, force: true })
  for (const k of Object.keys(F)) save(`./${k}.json`, F[k])
  console.log(`${from}〜${to}：読めた日 ${Object.keys(got).length}/${days.length}`, JSON.stringify(n), `自社株買いの PDF ${ok}/${all}`)
  if (bad.length) console.log('！開示が0件か読めなかった日（祝日なら問題なし）：', bad.sort().join(' '))
}
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
