// 株式分割の発表を、買える条件を広げて数え直す（2026-12-29 本人「できること全てやっといて」）。決まりは変えない
//   会社の大きさ（1億円以上／5,000万〜1億円）× 寄りの上限（+2/4/6/10%）× 持つ日数（1/3/5/10/20）× 中身（比率・優待・配当・直前20日の騰落）
//   前半（〜2021/11）で選び、後半と直近（2025/11〜）で確かめる。損切り −8%、すべり0.1%、1306 との差、t は同じ日をまとめる
// 使い方: node study_split_more.mjs
import { readFileSync } from 'node:fs'
import { dayT } from './stat_check.mjs'
import { loadAll, mean, fmt, SPLIT_DATE, SLIP } from './lib_signals.mjs'
const D = loadAll({ withSwing: false }), D2 = loadAll({ withSwing: false, withSmall: true, evMinTurn: 5e7 })
const stocks = { ...D2.stocks, ...D.stocks }, SD = JSON.parse(readFileSync(new URL('../split_detail.json', import.meta.url), 'utf-8'))
const DET = {}; for (const [k, v] of Object.entries(SD)) { const [c, d] = k.split('|'); if (v) DET[`${c}|${d}`] = v }
const bx = new Map(D.bench.map(b => [b.date, b])), R = [], seen = new Set(), DAYS = [1, 3, 5, 10, 20]
const other = new Set([...D.events, ...D2.events].filter(e => e.kind !== 'split').map(e => `${e.code}|${e.date}`))
for (const e of [...D.events, ...D2.events]) {
  const k = `${e.code}|${e.date}`
  if (e.kind !== 'split' || seen.has(k)) continue; seen.add(k)
  const B = stocks[e.code].bars, b = B[e.i + 1]; if (!b || b.h === b.l) continue
  const r = { d: b.date, gap: (b.o / e.close - 1) * 100, small: stocks[e.code].turn[e.i] < 1e8, det: DET[k], run: e.i >= 20 ? (B[e.i].c / B[e.i - 20].c - 1) * 100 : null, kday: !!e.kday, other: other.has(k), ex: {} }
  const stop = b.o * 0.92; let out = null
  for (let q = 1; q <= 20; q++) {
    const x = B[e.i + q]; if (!x) break
    if (!out && x.l <= stop) out = { p: Math.min(stop, q > 1 ? x.o : stop), d: x.date }
    if (DAYS.includes(q)) { const f = out || { p: x.c, d: x.date }, m0 = bx.get(b.date), m1 = bx.get(f.d); if (m0 && m1) r.ex[q] = (f.p * (1 - SLIP) / b.o - 1) * 100 - (m1.c / m0.o - 1) * 100 }
  }
  R.push(r)
}
console.log('分割の発表', R.length, '小さい会社', R.filter(r => r.small).length, '決算の日', R.filter(r => r.kday).length)
const cell = (a, q) => { const v = a.filter(r => r.ex[q] !== undefined).map(r => ({ d: r.d, v: r.ex[q] })), m = f => { const z = v.filter(f); return `${fmt(mean(z.map(x => x.v)))}(${z.length})` }; return { t: v.length > 9 ? dayT(v) : 0, f: v.filter(x => x.d <= SPLIT_DATE), s: `全${m(() => 1)} t${v.length > 9 ? dayT(v).toFixed(1) : '-'} 前${m(x => x.d <= SPLIT_DATE)} 後${m(x => x.d > SPLIT_DATE)} 直${m(x => x.d >= '2025-11-14')}` } }
const F = { 全部: () => 1, '比率3以上': r => r.det?.ratio >= 3, '比率2以下': r => r.det?.ratio && r.det.ratio <= 2, 優待も: r => r.det?.yutai, 配当も: r => r.det?.div, どちらも無し: r => r.det && !r.det.yutai && !r.det.div, '直前20日+15%以上': r => r.run >= 15, '直前20日0%以下': r => r.run <= 0 }
let n = 0; const best = []
for (const sz of ['大', '小', '両方']) for (const lim of [2, 4, 6, 10]) for (const [fn, f] of Object.entries(F)) for (const q of DAYS) {
  const a = R.filter(r => (sz === '両方' || r.small === (sz === '小')) && r.gap <= lim && f(r)); n++
  const c = cell(a, q); if (c.f.length < 30) continue
  best.push({ n: `${sz} +${lim}% ${fn} ${q}日`, ft: dayT(c.f), s: c.s })
}
console.log('試した形', n, '前半30回以上', best.length); console.log('■ 今の決まり', cell(R.filter(r => !r.small && r.gap <= 2), 5).s)
console.log('■ 前半の t が高い順'); for (const b of best.sort((x, y) => y.ft - x.ft).slice(0, 12)) console.log(b.n, `前半t${b.ft.toFixed(1)}`, b.s)
console.log('■ 広さだけ（5日）'); for (const sz of [false, true]) for (const lim of [2, 4, 6, 10]) console.log(sz ? '小' : '大', `+${lim}%`, cell(R.filter(r => r.small === sz && r.gap <= lim), 5).s)
