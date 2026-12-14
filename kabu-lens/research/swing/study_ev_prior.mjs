// study_ev_tweaks ③の確かめ（12/14）：発表までに下がっていた株ほど企業の行動の1日勝負が良いのは、ものさし（日数・25日線・1年の位置）を変えても同じか
// 結果（12/14。前半／後半／最近）：3日で −3% 以下 +0.54／+0.20／+0.36%（3つとも良い）、5日で −5% 以下 +0.70／+0.67／+0.53%（study_ev_tweaks）。
//   10日・20日・25日線の下は前半・後半は良いが最近は悪い（−0.66／−0.13／−0.13%）。上げていた株は前半・後半は悪いが最近は良い（+1.2〜+1.35%）。
//   → そろうのは「直前の3〜5日の下げ」だけ。長いものさしは期間で入れかわる
import { loadAll, mean, fmt } from './lib_signals.mjs'
const D = loadAll({ withSwing: false, withSmall: true, withOrders: true }), { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const per = d => (d < '2021-11-19' ? 0 : d < '2025-11-14' ? 1 : 2)
const G = {}
const add = (g, d, v) => ((G[g] ||= [[], [], []])[per(d)].push(v))
for (const e of D.events) {
  const B = stocks[e.code].bars, n = B[e.i + 1]; if (!n || n.h === n.l || e.i < 250) continue
  if (n.o > (e.limit ?? B[e.i].c * 1.04)) continue
  const k = bi.get(n.date); if (k === undefined) continue
  const v = (n.c / n.o - 1) * 100 - (bench[k].c / bench[k].o - 1) * 100 - 0.2
  const c = B[e.i].c
  const r3 = (c / B[e.i - 3].c - 1) * 100, r10 = (c / B[e.i - 10].c - 1) * 100, r20 = (c / B[e.i - 20].c - 1) * 100
  let m = 0; for (let j = e.i - 24; j <= e.i; j++) m += B[j].c; const d25 = (c / (m / 25) - 1) * 100
  let hi = 0, lo = Infinity; for (let j = e.i - 249; j <= e.i; j++) { hi = Math.max(hi, B[j].h); lo = Math.min(lo, B[j].l) }
  const pos = (c - lo) / (hi - lo || 1)
  const t3 = x => (x <= -3 ? '下' : x >= 5 ? '上' : '中')
  add('3日 ' + t3(r3) + '（−3%以下／+5%以上）', e.date, v)
  add('10日 ' + (r10 <= -7 ? '下' : r10 >= 10 ? '上' : '中') + '（−7%以下／+10%以上）', e.date, v)
  add('20日 ' + (r20 <= -10 ? '下' : r20 >= 15 ? '上' : '中') + '（−10%以下／+15%以上）', e.date, v)
  add('25日線 ' + (d25 <= -5 ? '下' : d25 >= 8 ? '上' : '中') + '（−5%以下／+8%以上）', e.date, v)
  add('1年の位置 ' + (pos <= 0.25 ? '下' : pos >= 0.85 ? '上' : '中') + '（下25%／上15%）', e.date, v)
}
const f = a => a.length ? `${fmt(mean(a))}%(${a.length})` : '-'
for (const [g, x] of Object.entries(G).sort()) console.log(g.padEnd(30), x.map(f).join(' ／ '))
