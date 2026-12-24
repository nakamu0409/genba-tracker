// 12/25 本人の問い「ふつうの増配の比較やってみて」：決算と別の日の増配を、前の晩に分かる条件と寄指の上限で分ける（寄り→引け、1306 との差も）
// 使い方：SMALL=1 SPDIV=1 node --max-old-space-size=5000 study_divup_cond.mjs [出力.jsonl]。条件は前半（〜SPLIT_DATE）で選び、後半・直近で確かめる
import { readFileSync, writeFileSync } from 'node:fs'
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const { stocks, bench, events } = loadAll({ withSwing: false, withSmall: !!process.env.SMALL, evMinTurn: 5e7 })
const T = {}, DD = JSON.parse(readFileSync(new URL('../div_detail.json', import.meta.url), 'utf-8'))
for (const f of ['../irevents.json', '../irevents2.json', '../irevents_more.json']) try { for (const [c, l] of Object.entries(JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf-8')))) for (const r of l || []) (T[`${c}|${r.date}`] ||= new Set()).add(r.title) } catch {}
const bi = new Map(bench.map((b, i) => [b.date, i])), per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2)
const R = []
for (const e of events) {
  if (e.kind !== 'divup' || e.kday) continue
  const B = stocks[e.code].bars, a = B[e.i], b = B[e.i + 1]; if (!b || b.h === b.l || a.c < 80) continue
  const j = bi.get(b.date), j0 = bi.get(a.date); if (!j || !j0) continue
  const ts = [...(T[`${e.code}|${e.date}`] || [])].join(' '), ma = B.slice(e.i - 24, e.i + 1).reduce((s, x) => s + x.c, 0) / 25
  const rg = B.slice(e.i - 19, e.i + 1).map(x => (x.h / x.l - 1) * 100), oc = (b.c / b.o - 1) * 100
  R.push({ code: e.code, date: e.date, buy: b.date, p: per(e.date), gap: (b.o / a.c - 1) * 100, oc, ex: oc - (bench[j].c / bench[j].o - 1) * 100, price: b.o,
    turn: a.c * a.v, dev: (a.c / ma - 1) * 100, r5: (a.c / B[e.i - 5].c - 1) * 100, r20: (a.c / B[e.i - 20].c - 1) * 100, vol: mean(rg), late: e.time >= '15:30', wk: (new Date(b.date) - new Date(a.date)) / 864e5 >= 3,
    rev: /業績予想|上方修正/.test(ts), once: /記念|特別/.test(ts), up: DD[`${e.code}|${e.date}|${e.time}`]?.up_pct ?? null, mk: (bench[j0].c / bench[j0 - 5].c - 1) * 100 })
}
if (process.argv[2]) writeFileSync(process.argv[2], R.map(r => JSON.stringify(r)).join('\n'))
const line = (n, a) => { if (!a.length) return; const m = mean(a.map(r => r.oc)), sd = Math.sqrt(mean(a.map(r => (r.oc - m) ** 2)))
  console.log(n.padEnd(16), String(a.length).padStart(4), fmt(m), 't', (m / sd * Math.sqrt(a.length)).toFixed(1), '勝ち', (a.filter(r => r.oc > 0).length / a.length * 100).toFixed(0) + '%', [0, 1, 2].map(p => { const b = a.filter(r => r.p === p); return b.length ? fmt(mean(b.map(r => r.oc))) + '(' + b.length + ')' : '—' }).join('／'), '1306比', [0, 1, 2].map(p => fmt(mean(a.filter(r => r.p === p).map(r => r.ex)))).join('／')) }
console.log('寄指の上限ごと（発表', R.length, '回）'); for (const L of [-1, 0, .5, 1, 1.5, 2, 3, 4, 6]) line(`+${L}%まで`, R.filter(r => r.gap <= L))
console.log('窓ごと'); for (const [a, b] of [[-99, -1], [-1, 0], [0, .5], [.5, 1], [1, 1.5], [1.5, 2], [2, 3], [3, 5], [5, 99]]) line(`${a}〜${b}`, R.filter(r => r.gap > a && r.gap <= b))
const A = R.filter(r => r.gap <= 2); console.log('条件ごと（+2%まで）')
const C = { 週末をはさむ: r => r.wk, '25日線の下': r => r.dev < 0, '5日で−3%以下': r => r.r5 <= -3, '5日で+3%以上': r => r.r5 >= 3, '20日で下げ': r => r.r20 < 0, '20日で+10%以上': r => r.r20 >= 10, 業績の修正も: r => r.rev, '記念・特別': r => r.once, '増配幅20%以上': r => r.up >= 20, '増配幅10%未満': r => r.up !== null && r.up < 10, '売買代金3億円未満': r => r.turn < 3e8, '売買代金10億円以上': r => r.turn >= 1e9, '15:30以降': r => r.late, 荒い株: r => r.vol >= 3, 地合いが下げ: r => r.mk < 0 }
for (const [n, f] of Object.entries(C)) { line(n, A.filter(f)); line('　そうでない', A.filter(r => !f(r))) }
