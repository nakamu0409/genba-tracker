// 自社株買いの買い進みの速さ・残りの買いの勢いで、その後が変わるか（12/22 本人「2 やるか」）。fetch_bb_progress.mjs の PDF から
// 使い方: node --max-old-space-size=7000 kabu-lens/research/swing/study_bb_progress.mjs
// 分け方は結果を見る前に決めた：
//   進み＝累計の金額÷上限の金額 − 経った期間÷取得期間（+なら予定より速い）
//   残りの勢い＝残りの金額÷残りの営業日÷20日平均の売買代金（1日の売買の何%を会社が買う必要があるか）
// 買い方：途中経過の発表の次の営業日の寄り → その日の引け／5日目／20日目の引け。1306 との差（手数料なし）。売買代金1億円以上
import { readFileSync } from 'node:fs'
import { loadAll, mean, median, SPLIT_DATE } from './lib_signals.mjs'
const P = JSON.parse(readFileSync(new URL('../bb_progress.json', import.meta.url), 'utf-8'))
const norm = s => s.normalize('NFKC').replace(/,/g, '').replace(/[ \t]+/g, ' ').replace(/(\d) (?=[\d兆億万千百円株年月日])/g, '$1').replace(/([年月億万千百]) (?=\d)/g, '$1').replace(/([億万千百]) (?=[円株億万千百])/g, '$1')
/** 「2億5千万円」「134312200円」「50億円」「4895千円」→ 円 */
export const yen = s => {
  const m = /((?:\d+(?:\.\d+)?(?:億|千万|百万|万|千)?)+)円/.exec(s); if (!m) return null
  const U = { 億: 1e8, 千万: 1e7, 百万: 1e6, 万: 1e4, 千: 1e3 }
  let v = 0; for (const x of m[1].matchAll(/(\d+(?:\.\d+)?)(億|千万|百万|万|千)?/g)) v += Number(x[1]) * (x[2] ? U[x[2]] : 1)
  return v
}
const date = s => { const m = /(平成|令和)?(\d+|元)年(\d+)月(\d+)日/.exec(s); if (!m) return null; const y = m[2] === '元' ? 1 : +m[2]; const Y = m[1] === '平成' ? 1988 + y : m[1] === '令和' ? 2018 + y : y; return `${Y}-${String(m[3]).padStart(2, '0')}-${String(m[4]).padStart(2, '0')}` }
export const parse = text => {
  const L = norm(text).split('\n').map(x => x.trim()).filter(Boolean)
  const am = [], per = []
  L.forEach((l, i) => {
    if (/総額|価額|価格/.test(l) && !/平均/.test(l)) { const v = yen(l.replace(/^[(（]?\d+[)）.]/, '')) ?? yen((L[i + 1] || '').replace(/^[(（]?\d+[)）.]/, '')); if (v !== null) am.push({ v, cap: /上限/.test(l + (yen(l) === null ? L[i + 1] || '' : '')), i }) }
    if (/期間/.test(l)) { const t = l + (L[i + 1] || ''); const m = t.match(/(?:平成|令和)?(?:\d{1,4}|元)年\d+月\d+日/g); if (m && m.length >= 2) per.push([date(m[0]), date(m[1])]) }
  })
  const own = am[0]?.v, k = L.findIndex(l => /累計/.test(l))
  // 決議の期間＝いちばん長い期間。上限＝「上限」と書いてある金額か、2番目の金額
  const cap = (am.find(a => a.cap) || am[1])?.v
  const c = k >= 0 ? am.find(a => a.i >= k && !a.cap)?.v : undefined
  const span = per.filter(x => x[0] && x[1] && x[1] > x[0]).sort((a, b) => (new Date(b[1]) - new Date(b[0])) - (new Date(a[1]) - new Date(a[0])))[0]
  if (own === undefined || !cap || !span) return null
  const cum = c ?? own
  if (cum > cap * 1.02 || cap < 1e7) return null
  return { own, cap, cum, from: span[0], to: span[1], hasCum: c !== undefined }
}
const { stocks, bench } = loadAll({ withSwing: false })
const bi = new Map(bench.map((b, i) => [b.date, i]))
const day = (a, b) => (new Date(b) - new Date(a)) / 864e5
let nT = 0, nP = 0; const R = []
for (const [key, x] of Object.entries(P)) {
  if (!x.text) continue; nT++
  const [c, d] = key.split('|'), q = parse(x.text); if (!q) continue
  const el = day(q.from, d), tot = day(q.from, q.to); if (el < 5 || el > tot || tot > 400) continue
  if (!q.hasCum && el > 45) continue // 累計が読めない2か月目以降は使わない
  nP++
  const B = stocks[c]?.bars; if (!B) continue
  const k = B.findIndex(b => b.date > d); if (k < 21 || !B[k + 19]) continue
  const turn = mean(B.slice(k - 20, k).map(b => b.c * b.v)); if (!(turn >= 1e8)) continue
  const j = bi.get(B[k].date); if (j === undefined || !bench[j + 19]) continue
  const r = { p: B[k].date < SPLIT_DATE ? 0 : 1, lead: q.cum / q.cap - el / tot, push: (q.cap - q.cum) / Math.max(5, (tot - el) * 5 / 7) / turn * 100, done: q.cum / q.cap, left: tot - el }
  let bad = false
  for (const h of [1, 5, 20]) { r['d' + h] = (B[k + h - 1].c / B[k].o - bench[j + h - 1].c / bench[j].o) * 100; if (Math.abs(r['d' + h]) > 60) bad = true }
  if (!bad) R.push(r)
}
console.log('PDF', nT, '読めた', nP, '使える', R.length)
const f = (a, h) => [0, 1].map(p => { const b = a.filter(r => r.p === p).map(r => r['d' + h]); return b.length > 9 ? `${mean(b) >= 0 ? '+' : ''}${mean(b).toFixed(2)}(${median(b).toFixed(2)}・${b.length})` : `-(${b.length})` }).join('／')
const show = (l, g) => { const a = R.filter(g); console.log(l.padEnd(18, '　'), '1日', f(a, 1), '| 5日', f(a, 5), '| 20日', f(a, 20)) }
console.log('平均(真ん中・回数)。前半／後半')
show('全部', () => true)
show('予定より20pt以上遅い', r => r.lead < -.2); show('−20〜0pt', r => r.lead >= -.2 && r.lead < 0); show('0〜20pt', r => r.lead >= 0 && r.lead < .2); show('20pt以上速い', r => r.lead >= .2)
show('残りの勢い 1%未満', r => r.push < 1); show('1〜3%', r => r.push >= 1 && r.push < 3); show('3〜8%', r => r.push >= 3 && r.push < 8); show('8%以上', r => r.push >= 8)
show('8%以上・残り30日以上', r => r.push >= 8 && r.left >= 30); show('枠の9割以上を買った', r => r.done >= .9)
