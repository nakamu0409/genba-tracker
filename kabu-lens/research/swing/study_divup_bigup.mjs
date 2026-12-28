// 12/18 本人の問い（コロンビア・ワークス：配当 94→124円＝+32%・利回り約4%。夜の PTS +9%）：大きい増配は寄指の上限 ×1.02 を上げてよいか。
// 増配の幅（div_detail.json の up_pct）と配当利回り（now÷発表日の終値）で分け、上限 L（+2／+4／+6／+8／+10%）ごとに「寄りが上限以下なら寄りで買い、その日の引けで売る」の 1306比%。
// 参考に、発表日の終値→翌日の引け（PTS で終値+x% で買えた場合は これ − x）。前半で決め、後半・直近で確かめる。
// 使い方: SPDIV=1 node --max-old-space-size=7000 kabu-lens/research/swing/study_divup_bigup.mjs
import { readFileSync } from 'node:fs'
import { loadAll, SPLIT_DATE, SLIP } from './lib_signals.mjs'
const BBs = '2025-11-14', per = d => (d < SPLIT_DATE ? 0 : d < BBs ? 1 : 2)
const D = loadAll({ withSwing: false, withSmall: true, evMinTurn: 3e7 })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const DD = JSON.parse(readFileSync(new URL('../div_detail.json', import.meta.url), 'utf-8'))
const rows = []
for (const e of D.events) {
  if (e.kind !== 'divup') continue
  const det = DD[`${e.code}|${e.date}|${e.time}`]; if (!det || !(det.up_pct > 0)) continue
  const B = stocks[e.code].bars, x = B[e.i + 1]; if (!x || x.h === x.l) continue
  const k = bi.get(x.date); if (k === undefined || k < 1) continue
  const m = (bench[k].c / bench[k].o - 1) * 100, mcc = (bench[k].c / bench[k - 1].c - 1) * 100
  rows.push({ date: x.date, up: det.up_pct, yld: det.now / e.close * 100, gap: (x.o / e.close - 1) * 100, oc: ((x.c * (1 - SLIP)) / (x.o * (1 + SLIP)) - 1) * 100 - m, cc: (x.c / e.close - 1) * 100 - mcc })
}
const av = a => a.length ? (a.reduce((s, v) => s + v, 0) / a.length).toFixed(2) : '—'
const tri = (a, f) => [0, 1, 2].map(p => { const b = a.filter(r => per(r.date) === p); return `${av(b.map(f))}（${b.length}）` }).join('／')
console.log('増配（幅の読めたもの）', rows.length, '件')
const groups = [['幅 10%未満', r => r.up < 10], ['幅 10〜20%', r => r.up >= 10 && r.up < 20], ['幅 20〜30%', r => r.up >= 20 && r.up < 30], ['幅 30%以上（コロンビア +32%）', r => r.up >= 30], ['幅 30%以上・利回り3.5%以上', r => r.up >= 30 && r.yld >= 3.5], ['利回り4%以上（幅を問わず）', r => r.yld >= 4]]
for (const [n, f] of groups) {
  const a = rows.filter(f)
  console.log(`\n■ ${n}：寄りの窓の真ん中 ${[...a.map(r => r.gap)].sort((x, y) => x - y)[a.length >> 1]?.toFixed(1)}%・終値→翌日引け（1306比） ${tri(a, r => r.cc)}`)
  for (const L of [2, 4, 6, 8, 10]) { const b = a.filter(r => r.gap <= L); console.log(`   上限 +${L}%：寄り→引け ${tri(b, r => r.oc)}・買えた ${Math.round(b.length / (a.length || 1) * 100)}%`) }
  for (const [lo, hi] of [[2, 4], [4, 6], [6, 8], [8, 12], [12, 99]]) { const b = a.filter(r => r.gap > lo && r.gap <= hi); console.log(`     寄り +${lo}〜${hi}% だけ：${tri(b, r => r.oc)}`) }
}
