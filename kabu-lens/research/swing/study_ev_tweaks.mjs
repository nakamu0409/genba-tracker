// 企業の行動の1日勝負の小さな工夫（12/14 本人の希望：どんどん思いついたことを）。寄指（e.limit、無ければ終値×1.04）で寄りで買えた日だけ。全体（1306）との差%・手数料0.2%込み。前半／後半／最近（2025-11-14〜）
// ① 強く引けた日（引けが高値の99%以上・寄りより上）は翌朝の寄りで売ると、その日の引けより得か（差＝翌朝の寄り÷その日の引け）
// ② 1306 の寄りが前の日の終値より −1% 以下の日に買うと悪いか
// ③ 発表の日までの5日で +10% 以上上げていた株は悪いか
// 結果（12/14。前半／後半／最近）：全部 +0.05／+0.15／+0.22%。
//   ① 強く引けた日に翌朝の寄りまで持つ：引けより −0.13／−0.15／−0.46%（引けで売るほうがよい。今のまま）
//   ② 全体（1306）が −1% 以下で寄った日の企業の行動 +0.79／+0.26／+0.74%（68／58／63回、3つとも良い）、+1%以上で寄った日 +0.02／+0.10／−0.02%
//   ③ 発表までの5日で −5% 以下 +0.70／+0.67／+0.53%（3つとも良い）、+10% 以上 −0.97／−0.87／+0.91%
//   → ③は study_combined の evDipFirst・evSkipUp で口座全体を確かめる。②は「全体が大きく下げて始まる朝も、企業の行動の寄指は取り消さない」根拠
import { loadAll, mean, fmt } from './lib_signals.mjs'
const D = loadAll({ withSwing: false, withSmall: true, withOrders: true }), { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const per = d => (d < '2021-11-19' ? 0 : d < '2025-11-14' ? 1 : 2)
const G = {}
const add = (g, d, v) => ((G[g] ||= [[], [], []])[per(d)].push(v))
for (const e of D.events) {
  const B = stocks[e.code].bars, n = B[e.i + 1], n2 = B[e.i + 2]; if (!n || !n2 || n.h === n.l) continue
  if (n.o > (e.limit ?? B[e.i].c * 1.04)) continue
  const k = bi.get(n.date); if (k === undefined || k < 1) continue
  const v = (n.c / n.o - 1) * 100 - (bench[k].c / bench[k].o - 1) * 100 - 0.2
  add('全部', e.date, v)
  if (n.c >= n.h * 0.99 && n.c > n.o) { const k2 = bi.get(n2.date); add('①強く引けた日：翌朝の寄り−その日の引け', e.date, (n2.o / n.c - 1) * 100 - (k2 !== undefined ? (bench[k2].o / bench[k].c - 1) * 100 : 0)) }
  else if (n.c > n.o) { const k2 = bi.get(n2.date); add('①（比べ）ふつうに上げた日：翌朝の寄り−引け', e.date, (n2.o / n.c - 1) * 100 - (k2 !== undefined ? (bench[k2].o / bench[k].c - 1) * 100 : 0)) }
  const mg = (bench[k].o / bench[k - 1].c - 1) * 100
  add(mg <= -1 ? '②全体が−1%以下で寄った日' : mg >= 1 ? '②全体が+1%以上で寄った日' : '②全体がふつうに寄った日', e.date, v)
  if (e.i >= 5) { const r5 = (B[e.i].c / B[e.i - 5].c - 1) * 100; add(r5 >= 10 ? '③前の5日で+10%以上' : r5 <= -5 ? '③前の5日で−5%以下' : '③前の5日ふつう', e.date, v) }
}
const f = a => a.length ? `${fmt(mean(a))}%・勝${Math.round(a.filter(x => x > 0).length / a.length * 100)}%(${a.length})` : '-'
for (const [g, x] of Object.entries(G).sort()) console.log(g.padEnd(30), x.map(f).join(' ／ '))
