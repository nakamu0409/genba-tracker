// 12/25：発表の前の20日で大きく上がった株の企業の行動は弱いか（増配で見つけた形を、ほかの種類で確かめる）。寄り→引け。SMALL=1 SPDIV=1 KDAY=divup ORDERS は withOrders
import { readFileSync } from 'node:fs'
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const { stocks, events } = loadAll({ withSwing: false, withSmall: !!process.env.SMALL, evMinTurn: 5e7, withOrders: true })
const D = JSON.parse(readFileSync(new URL('../bb_detail.json', import.meta.url), 'utf-8')), per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2), R = []
for (const e of events) {
  const B = stocks[e.code].bars, a = B[e.i], b = B[e.i + 1]; if (!b || b.h === b.l || a.c < 80) continue
  let g = e.kind
  if (g === 'buyback') { if (e.score + ((D[`${e.code}|${e.date}|${e.time}`]?.pct ?? 0) >= 2 ? 1 : 0) < 2) continue; g = '自社株買い2つ以上' }
  if (e.kday) g = '決算増配'
  if (b.o > a.c * (e.kind === 'buyback' ? 1.04 : e.kday ? 1.1 : 1.02)) continue
  R.push({ g, d: b.date, p: per(e.date), oc: (b.c / b.o - 1) * 100, r: (a.c / B[e.i - 20].c - 1) * 100 })
}
const line = (n, a) => { if (!a.length) return console.log(n, 0); const m = mean(a.map(r => r.oc)), sd = Math.sqrt(mean(a.map(r => (r.oc - m) ** 2))); console.log(n.padEnd(22), String(a.length).padStart(4), fmt(m), 't', (m / sd * Math.sqrt(a.length)).toFixed(1), '勝ち', (a.filter(r => r.oc > 0).length / a.length * 100).toFixed(0) + '%', [0, 1, 2].map(p => { const b = a.filter(r => r.p === p); return b.length ? fmt(mean(b.map(r => r.oc))) + '(' + b.length + ')' : '—' }).join('／')) }
for (const g of [...new Set(R.map(r => r.g))]) for (const [n, f] of [['+15%以上', r => r.r >= 15], ['+10〜15%', r => r.r >= 10 && r.r < 15], ['+10%未満', r => r.r < 10]]) line(g + ' ' + n, R.filter(r => r.g === g && f(r)))
const X = R.filter(r => r.g !== 'divup' && r.g !== 'split'); for (const c of [10, 15, 20]) { line(`増配・分割以外 +${c}%以上`, X.filter(r => r.r >= c)); line(`　未満`, X.filter(r => r.r < c)) }
