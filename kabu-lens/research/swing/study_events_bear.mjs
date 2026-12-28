// 企業の行動（自社株買い・増配など）の1日勝負は、下げ相場（前の日に 1306 が75日線より下）で強いか弱いか（12/14：下げ相場で何を増やせばよいか）
// 買い方：翌日の寄りが寄指の上限（limit）以下なら寄りで買い、引けで売る。全体との差%・手数料0.2%込み。前半／後半／最近（2025-11-14〜）
// 結果（12/14、irevents の分だけ）：全部 上げ +0.06／+0.10／+0.30%、下げ +0.02／+0.28／−0.12%。自社株買い 下げ −0.11／+0.56／+1.53%（26回）・上げ +0.03／+0.08／+0.66%、
//   増配 下げ +0.08／+0.29／−0.84%・上げ +0.33／+0.19／−0.11%。→ 下げ相場でそろって強い種類は無い（自社株買いは後半・最近だけ強い）。相場で量を変える決まりは作らない
import { loadAll, mean, fmt } from './lib_signals.mjs'
const D = loadAll({ withSwing: false, withSmall: true, withOrders: true }), { stocks, bench, regime } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const prev = new Map(); for (let i = 1; i < bench.length; i++) prev.set(bench[i].date, bench[i - 1].date)
const per = d => (d < '2021-11-19' ? 0 : d < '2025-11-14' ? 1 : 2)
const G = {}
for (const e of D.events) {
  const B = stocks[e.code].bars, n = B[e.i + 1]; if (!n || n.h === n.l) continue
  const lim = e.limit ?? B[e.i].c * 1.04; if (n.o > lim) continue
  const k = bi.get(n.date); if (k === undefined) continue
  const g = regime.get(prev.get(n.date)); if (!g || g.above75 === null) continue
  const v = (n.c / n.o - 1) * 100 - (bench[k].c / bench[k].o - 1) * 100 - 0.2
  for (const key of [e.kind + '・' + (g.above75 ? '上げ' : '下げ'), '全部・' + (g.above75 ? '上げ' : '下げ')]) ((G[key] ||= [[], [], []])[per(e.date)]).push(v)
}
const f = a => a.length ? `${fmt(mean(a))}%・勝${Math.round(a.filter(x => x > 0).length / a.length * 100)}%(${a.length})` : '-'
for (const [k, x] of Object.entries(G).sort()) console.log(k.padEnd(18), x.map(f).join(' ／ '))
