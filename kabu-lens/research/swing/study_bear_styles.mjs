// 下げ・横ばいの相場（前の日の 1306 が75日線より下）で、どんな買い方が勝つか（12/14 本人の問い：こういう時にどうやったら勝てるか）
// 約1,440銘柄（20日平均の売買代金1億円以上）。5営業日ごとに、その日の終値で形を判定し、翌日の寄りで買って 5日後／20日後の引けで売る。全体（1306）との差%・手数料0.2%込み
// 形：A 5日で一番下げた5%（逆張り） B 60日で一番上げた5%（勢い） C 60日の値動きが一番小さい10%（低ボラ） D 1年の高値の2%以内 E 25日線より10%以上下
// 分け方：相場（下げ＝1306が75日線より下／上げ）× 期間（前半〜2021-11／後半〜2026-08／最近 2026-09〜）
// 結果（12/14。全体との差%、5日／20日、前半／後半／最近）：下げの相場では
//   B 勢い 20日 −0.79／−0.26／−0.75（3つともマイナス＝下げ相場で勢いを買うのは負け）、D 1年の高値の近く 20日 −1.22／−1.90／+1.53、
//   E 25日線より10%以上下 5日 +0.16／+1.01／+0.30（5日なら3つともプラス）・20日 +0.49／+1.41／−1.99、A 5日で一番下げた5% 5日 −0.23／+0.36／+0.85。
//   → 下げ相場は「勢い・高値更新」を避け、「大きく売られた株を5日だけ」が合う。前に試した急落の反発は口座全体では上乗せにならなかった（HANDOFF）ので、口座全体で確かめてから
import { loadAll, mean, fmt } from './lib_signals.mjs'
const D = loadAll({ withSwing: false }), { stocks, bench, regime } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const prev = new Map(); for (let i = 1; i < bench.length; i++) prev.set(bench[i].date, bench[i - 1].date)
const per = d => (d < '2021-11-19' ? 0 : d < '2026-09-01' ? 1 : 2)
const G = {}
const add = (g, rg, p, v5, v20) => { const x = ((G[g] ||= {})[rg] ||= [[], [], []]); x[p].push([v5, v20]) }
const days = bench.map(b => b.date).filter(d => d >= '2017-06-01')
for (let di = 0; di < days.length; di += 5) {
  const d = days[di], g = regime.get(d); if (!g || g.above75 === null) continue
  const rg = g.above75 ? '上げ' : '下げ', p = per(d), k0 = bi.get(d)
  const rows = []
  for (const st of Object.values(stocks)) {
    const i = st.idx.get(d); if (i === undefined || i < 250 || st.turn[i] < 1e8) continue
    const B = st.bars; if (!B[i + 1]) continue
    const e = B[i + 1].o, ke = bi.get(B[i + 1].date); if (ke === undefined) continue
    const x5 = B[Math.min(i + 5, B.length - 1)], x20 = B[Math.min(i + 20, B.length - 1)]
    const k5 = bi.get(x5.date), k20 = bi.get(x20.date); if (k5 === undefined || k20 === undefined) continue
    const v5 = (x5.c / e - 1) * 100 - (bench[k5].c / bench[ke].o - 1) * 100 - 0.2
    const v20 = (x20.c / e - 1) * 100 - (bench[k20].c / bench[ke].o - 1) * 100 - 0.2
    let m25 = 0; for (let k = i - 24; k <= i; k++) m25 += B[k].c; m25 /= 25
    let hi = 0; for (let k = i - 249; k <= i; k++) hi = Math.max(hi, B[k].h)
    let sv = 0; for (let k = i - 59; k <= i; k++) { const r = Math.log(B[k].c / B[k - 1].c); sv += r * r }
    rows.push({ r5: B[i].c / B[i - 5].c - 1, r60: B[i].c / B[i - 60].c - 1, vol: sv, d25: B[i].c / m25 - 1, nh: B[i].c >= hi * 0.98, v5, v20 })
  }
  if (rows.length < 200) continue
  const n = rows.length
  for (const r of rows) add('全部の平均', rg, p, r.v5, r.v20)
  const pick = (key, frac, desc) => [...rows].sort((a, b) => desc ? b[key] - a[key] : a[key] - b[key]).slice(0, Math.floor(n * frac))
  for (const r of pick('r5', 0.05, false)) add('A 5日で一番下げた5%（逆張り）', rg, p, r.v5, r.v20)
  for (const r of pick('r60', 0.05, true)) add('B 60日で一番上げた5%（勢い）', rg, p, r.v5, r.v20)
  for (const r of pick('vol', 0.10, false)) add('C 値動きが一番小さい10%（低ボラ）', rg, p, r.v5, r.v20)
  for (const r of rows) if (r.nh) add('D 1年の高値の2%以内', rg, p, r.v5, r.v20)
  for (const r of rows) if (r.d25 <= -0.10) add('E 25日線より10%以上下', rg, p, r.v5, r.v20)
}
const f = a => a.length ? `5日 ${fmt(mean(a.map(x => x[0])))} 20日 ${fmt(mean(a.map(x => x[1])))}(${a.length})` : '-'
for (const [g, o] of Object.entries(G)) for (const rg of ['下げ', '上げ']) if (o[rg]) console.log((g + '・' + rg).padEnd(34), o[rg].map(f).join(' ／ '))
