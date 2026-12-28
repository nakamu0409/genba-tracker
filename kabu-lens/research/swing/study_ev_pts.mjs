// 12/24 本人の希望：見送りの株も「PTS でいくらまでなら買ってよいか」で候補に広げたい。
// 昔の PTS の値段は無いので、2通りで数える。
//  甘い：終値×(1+x) で必ず買えた。
//  本物に近い：PTS の値段 ＝ 翌日の寄り＋ずれ。ずれは pts_watch（2026-12-03〜23、企業の行動だけの夜22時の35件）の本物。PTS が +x% 以下だった回だけ、その値段で買う。
// 往復の費用 0.2% を引く。売りは翌日の引け（寄りも出す）。前半／後半／直近
import { readFileSync } from 'node:fs'
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
import { parseBuybackPdf } from '../../../.claude/scripts/kabu-lens.mjs'
const RES = [-3.04, -2.08, -1.52, -1.43, -1.22, -1.17, -1.09, -0.84, -0.81, -0.67, -0.61, -0.36, -0.3, -0.14, -0.11, 0.0, 0.24, 0.27, 0.31, 0.5, 0.6, 0.66, 0.83, 1.14, 1.81, 1.83, 1.92, 1.93, 2.47, 2.96, 3.63, 3.67, 3.89, 4.82, 5.45]
const { stocks, events } = loadAll({ withSwing: false, withSmall: !!process.env.SMALL, evMinTurn: 5e7 })
const J = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf-8')), D = J('../bb_detail.json'), P = J('../buyback_pdfs.json')
const per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2), G = {}
for (const e of events) {
  const B = stocks[e.code].bars, a = B[e.i], b = B[e.i + 1]; if (!b || b.h === b.l) continue
  let k = (e.kday ? '決算と同じ日の' : '') + ({ divup: '増配', order: '受注', split: '株式分割' }[e.kind] || '自社株買い')
  if (e.kind === 'buyback' && !e.kday) {
    const d = D[`${e.code}|${e.date}|${e.time}`], tx = P[`${e.code}|${e.date}`]?.text, x = tx ? parseBuybackPdf(tx) : null, pct = d?.pct ?? x?.pct
    if ((d?.method || x?.method) === 'ToSTNeT') continue
    const big = pct >= 2 ? 1 : 0, s = e.score
    if (s + big >= 2 || (s >= 1 && /^(return|ma)$/.test(x?.purpose || ''))) k += '：決まりで買う'
    else if (s === 0) k += '：見送り・ほかの良い条件0'
    else k += tx ? '：見送り・良い条件1つ（還元でない）' : '：見送り・良い条件1つ（中身を読めず）'
  }
  ;(G[k] ||= []).push({ p: per(e.date), g: (b.o / a.c - 1) * 100, c: (b.c / a.c - 1) * 100 })
}
const X = [0, 1, 2, 3, 4, 5, 6, 8]
const stat = (R, x, f, real, lo = -99) => {
  let n = 0, w = 0, s = 0
  for (const r of R) for (const z of real ? RES : [0]) {
    const p = real ? r.g + z : x; if (real && (p > x || p < lo)) continue
    const q = real ? p : x, v = ((1 + r[f] / 100) / (1 + q / 100) - 1) * 100 - 0.2; n++; s += v; if (v > 0) w++
  }
  return { fill: n / (R.length * (real ? RES.length : 1)) * 100, win: w / n * 100, avg: s / n }
}
for (const [k, R] of Object.entries(G).sort()) {
  console.log(`\n== ${k} ${R.length}回`, '翌朝の寄り 平均', fmt(mean(R.map(r => r.g))), '引け', fmt(mean(R.map(r => r.c))))
  if (R.length < 25) { console.log('  少ない'); continue }
  for (const x of X) { const a = stat(R, x, 'c', false), b = stat(R, x, 'c', true), o = stat(R, x, 'g', true), z = stat(R, x, 'c', true, 0); console.log(`  +${x}%まで｜甘い 勝ち${a.win.toFixed(0)}% ${fmt(a.avg)}｜本物に近い 買えた${b.fill.toFixed(0)}% 勝ち${b.win.toFixed(0)}% ${fmt(b.avg)}（${[0, 1, 2].map(p => fmt(stat(R.filter(r => r.p === p), x, 'c', true).avg)).join('／')}）寄りで売る ${fmt(o.avg)}｜夜間が終値以上のときだけ 勝ち${z.win.toFixed(0)}% ${fmt(z.avg)}`) }
}
