// 12/24 本人の希望「内容の大きさを見て、PTS でいくらまで買ってよいかを決める」：上限を内容で変えると、一律の上限より良いか
// PTS の値段は study_ev_pts と同じ作り方（翌朝の寄り＋本物のずれ35件）。1件の値＝ずれ35通りの平均。売りは翌日の引け・費用0.2%
// 区切り・式・上限は前半だけで決め、後半と直近で確かめる
import { readFileSync } from 'node:fs'
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
import { parseBuybackPdf, buybackPeriod } from '../../../.claude/scripts/kabu-lens.mjs'
const RES = [-3.04, -2.08, -1.52, -1.43, -1.22, -1.17, -1.09, -0.84, -0.81, -0.67, -0.61, -0.36, -0.3, -0.14, -0.11, 0.0, 0.24, 0.27, 0.31, 0.5, 0.6, 0.66, 0.83, 1.14, 1.81, 1.83, 1.92, 1.93, 2.47, 2.96, 3.63, 3.67, 3.89, 4.82, 5.45]
const { stocks, events } = loadAll({ withSwing: false, withSmall: true, evMinTurn: 5e7 })
const J = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf-8')), D = J('../bb_detail.json'), P = J('../buyback_pdfs.json')
const per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2), R = []
let noDet = 0
for (const e of events) {
  if (e.kind !== 'buyback' || e.kday) continue
  const B = stocks[e.code].bars, a = B[e.i], b = B[e.i + 1]; if (!b || b.h === b.l) continue
  const d = D[`${e.code}|${e.date}|${e.time}`] || {}, tx = P[`${e.code}|${e.date}`]?.text, x = tx ? parseBuybackPdf(tx) : {}, y = tx ? buybackPeriod(tx, e.date) : null
  if ((d.method || x.method) === 'ToSTNeT') continue
  if (tx && /取得(?:する|の|を行う)?期間.{0,60}?売出/.test(tx.normalize('NFKC').replace(/\s+/g, ''))) continue
  const pct = d.pct ?? x.pct, am = x.amount_oku ?? d.amountOku, days = y?.n ?? d.days, T = stocks[e.code].turn[e.i]
  if (!(pct > 0) || !(am > 0) || !(days > 1) || days > 800) { noDet++; continue }
  const pace = am * 1e8 / Math.max(1, days * 245 / 365) / T * 100, ret = /^(return|ma)$/.test(x.purpose || '') ? 1 : 0
  R.push({ p: per(e.date), pct, pace, tot: am * 1e8 / T, days, T, s: e.score, ret, rule: e.score + (pct >= 2 ? 1 : 0) >= 2 || (e.score >= 1 && ret), g: (b.o / a.c - 1) * 100, c: (b.c / a.c - 1) * 100 })
}
console.log('中身が分かる自社株買い', R.length, '（読めない', noDet, '）前半／後半／直近', [0, 1, 2].map(p => R.filter(r => r.p === p).length).join('／'))
const val = (r, p) => ((1 + r.c / 100) / (1 + p / 100) - 1) * 100 - 0.2
// 上限 cap(r) で買ったときの成績
const run = (A, cap, lo = -99) => {
  let n = 0, w = 0, s = 0; const ev = []
  for (const r of A) { let t = 0; for (const z of RES) { const p = r.g + z; if (p > cap(r) || p < lo) continue; const v = val(r, p); n++; s += v; t += v; if (v > 0) w++ } ev.push(t / RES.length) }
  const m = mean(ev), sd = Math.sqrt(mean(ev.map(v => (v - m) ** 2)))
  return { fill: n / A.length / RES.length * 100, win: w / n * 100, avg: n ? s / n : 0, per: m, t: m / sd * Math.sqrt(A.length) }
}
const show = (nm, A, cap) => { const a = run(A, cap), q = [0, 1, 2].map(p => run(A.filter(r => r.p === p), cap)); console.log(nm.padEnd(22), `${A.length}回 買えた${a.fill.toFixed(0)}% 勝ち${a.win.toFixed(0)}% 1回${fmt(a.avg)}（${q.map(z => fmt(z.avg)).join('／')}）候補1件あたり${fmt(a.per)}（${q.map(z => fmt(z.per)).join('／')}）`) }
// 1. 値段の帯ごとの成績（上限をあと1%上げたら増える分）
const BAND = [[-99, 0], [0, 1], [1, 2], [2, 3], [3, 4], [4, 6], [6, 9]]
const band = (nm, A) => { if (A.length < 30) return console.log(nm.padEnd(20), A.length, '少ない'); console.log(nm.padEnd(20), String(A.length).padStart(4), '引け', fmt(mean(A.map(r => r.c))), '｜', BAND.map(([l, h]) => { const f = A2 => { let n = 0, s = 0; for (const r of A2) for (const z of RES) { const p = r.g + z; if (p > h || p <= l) continue; n++; s += val(r, p) } return n / RES.length < 4 ? '  —  ' : fmt(s / n) }; return `${l < -9 ? '〜0' : l + '〜' + h}% ${f(A)}` }).join(' ')) }
const terc = k => { const s = R.filter(r => r.p === 0).map(r => r[k]).sort((a, b) => a - b); return [s[Math.floor(s.length / 3)], s[Math.floor(s.length * 2 / 3)]] }
for (const [gn, G] of [['全部', R], ['決まりで買う', R.filter(r => r.rule)], ['見送り', R.filter(r => !r.rule)]]) {
  console.log('\n== 値段の帯ごと：' + gn); band('全体', G)
  for (const [k, n] of [['pct', '取得の割合%'], ['pace', '1日の買い%'], ['tot', '総額÷1日の売買']]) { const [a, b] = terc(k); band(`${n} 〜${a.toFixed(1)}`, G.filter(r => r[k] < a)); band(`${n} 〜${b.toFixed(1)}`, G.filter(r => r[k] >= a && r[k] < b)); band(`${n} ${b.toFixed(1)}〜`, G.filter(r => r[k] >= b)) }
  for (const [n, f] of [['割合 3〜5%', r => r.pct >= 3 && r.pct < 5], ['割合 5%以上', r => r.pct >= 5], ['良い条件0', r => !r.s], ['良い条件1', r => r.s === 1], ['良い条件2以上', r => r.s >= 2], ['還元・M&A', r => r.ret], ['それ以外の目的', r => !r.ret]]) band(n, G.filter(f))
}
// 2. 前半だけで「内容から見た翌日の引け」を式にする
const F = r => [1, Math.log(r.pct), Math.log(r.pace), Math.min(r.s, 3), r.ret, Math.log(r.T / 1e8)]
const fit = (A, lam = 5) => {
  const X = A.map(F), y = A.map(r => Math.max(-8, Math.min(12, r.c))), k = X[0].length
  const mu = X[0].map((_, j) => j ? mean(X.map(v => v[j])) : 0), sd = X[0].map((_, j) => j ? Math.sqrt(mean(X.map(v => (v[j] - mu[j]) ** 2))) : 1), Z = X.map(v => v.map((q, j) => (q - mu[j]) / sd[j]))
  const M = Array.from({ length: k }, (_, i) => [...Array.from({ length: k }, (_, j) => Z.reduce((s, z) => s + z[i] * z[j], 0) + (i === j && i ? lam : 0)), Z.reduce((s, z, n) => s + z[i] * y[n], 0)])
  for (let i = 0; i < k; i++) { const d = M[i][i]; for (let j = i; j <= k; j++) M[i][j] /= d; for (let q = 0; q < k; q++) if (q !== i) { const f = M[q][i]; for (let j = i; j <= k; j++) M[q][j] -= f * M[i][j] } }
  const b = M.map(v => v[k]); return Object.assign(r => F(r).reduce((s, q, j) => s + (q - mu[j]) / sd[j] * b[j], 0), { b })
}
const V = fit(R.filter(r => r.p === 0))
console.log('\n== 内容の式（前半だけで作る。1標準偏差ぶんの効き）', ['平均', '割合', '1日の買い', '良い条件', '還元', '売買代金'].map((n, i) => n + fmt(V.b[i])).join(' '))
const cor = (a, b) => { const x = mean(a), y = mean(b); return mean(a.map((q, i) => (q - x) * (b[i] - y))) / Math.sqrt(mean(a.map(q => (q - x) ** 2)) * mean(b.map(q => (q - y) ** 2))) }
for (const p of [0, 1, 2]) { const A = R.filter(r => r.p === p); console.log(['前半', '後半', '直近'][p], '式と翌日の引けの相関', cor(A.map(V), A.map(r => r.c)).toFixed(2), '寄りとの相関', cor(A.map(V), A.map(r => r.g)).toFixed(2), '5等分の引け', [0, 1, 2, 3, 4].map(q => { const S = [...A].sort((x, y) => V(x) - V(y)); return fmt(mean(S.slice(Math.floor(S.length * q / 5), Math.floor(S.length * (q + 1) / 5)).map(r => r.c))) }).join(' ')) }
// 3. 一律と内容で変える上限を比べる
for (const [gn, G] of [['全部', R], ['決まりで買う', R.filter(r => r.rule)], ['見送り', R.filter(r => !r.rule)]]) {
  console.log('\n== 上限の決め方：' + gn)
  for (const x of [0, 1, 2, 3, 4, 5]) show(`一律 +${x}%`, G, () => x)
  for (const m of [-1, 0, 0.5, 1, 1.5, 2]) show(`内容の式 ${m < 0 ? '+' : '−'}${Math.abs(m)}%`, G, r => V(r) - m)
  show('決まり+4・見送り+1', G, r => r.rule ? 4 : 1)
}
// 4. 決まりで買うもの：PTS がその値段のとき、PTS で買うのと、朝の寄指（終値×1.04、小さめの会社の大きいものは×1.08）まで待つのを比べる。見送りは「待つ＝買わない＝0」
const lim = r => r.pct >= 2 && r.T < 3e8 ? 8 : 4
const wait = r => r.rule && r.g <= lim(r) ? val(r, r.g) : 0
const cmp = (nm, A, zs = RES) => { if (A.length < 40) return console.log(nm.padEnd(18), A.length, '少ない'); console.log(nm.padEnd(18), String(A.length).padStart(4), '｜', [[-99, 0], [0, 1], [1, 2], [2, 3], [3, 4], [4, 6], [6, 8]].map(([l, h]) => { let n = 0, s = 0, w = 0; for (const r of A) for (const z of zs) { const p = r.g + z; if (p > h || p <= l) continue; n++; s += val(r, p); w += wait(r) } return n / zs.length < 5 ? `${l}〜${h}% —` : `${l < -9 ? '' : l}〜${h}% PTS${fmt(s / n)} 待つ${fmt(w / n)}` }).join('｜')) }
const Q = R.filter(r => r.rule), m0 = mean(RES), CEN = RES.map(z => z - m0)
console.log('\n== PTS で買う／朝まで待つ（決まりで買うもの。1件あたり、待って買えなければ0）')
cmp('全体', Q); for (const p of [0, 1, 2]) cmp(['前半', '後半', '直近'][p], Q.filter(r => r.p === p)); cmp('全体・ずれの平均を0に', Q, CEN)
const vs = R.filter(r => r.p === 0).map(V).sort((a, b) => a - b), v1 = vs[Math.floor(vs.length / 3)], v2 = vs[Math.floor(vs.length * 2 / 3)]
for (const [n, f] of [['割合2%未満', r => r.pct < 2], ['割合2〜3%', r => r.pct >= 2 && r.pct < 3], ['割合3%以上', r => r.pct >= 3], ['1日の買い5%未満', r => r.pace < 5], ['1日の買い5〜10%', r => r.pace >= 5 && r.pace < 10], ['1日の買い10%以上', r => r.pace >= 10], ['割合2%・1日5%以上', r => r.pct >= 2 && r.pace >= 5], ['内容の点 下', r => V(r) < v1], ['内容の点 中', r => V(r) >= v1 && V(r) < v2], ['内容の点 上', r => V(r) >= v2]]) cmp(n, Q.filter(f))
// 上限のある PTS ＋ だめなら朝の寄指。1件あたりの合計
const both = (nm, A, cap, zs = RES) => { const ev = p => { const B = A.filter(r => p === null || r.p === p); return mean(B.map(r => mean(zs.map(z => r.g + z <= cap(r) ? val(r, r.g + z) : wait(r))))) }; console.log(nm.padEnd(30), fmt(ev(null)), `（${[0, 1, 2].map(p => fmt(ev(p))).join('／')}）`) }
for (const [t, zs] of [['ずれは本物のまま', RES], ['ずれの平均を0に', CEN]]) {
  console.log('\n== PTS の上限＋だめなら朝の寄指（決まりで買うもの、1件あたり%）' + t)
  both('朝の寄指だけ', Q, () => -99, zs); for (const x of [0, 1, 2, 3]) both(`一律 +${x}%`, Q, () => x, zs); both('今（寄指と同じ +4%、小さめ+8%）', Q, lim, zs)
  for (const m of [0, 1, 2]) both(`内容の式 −${m}%`, Q, r => Math.min(lim(r), V(r) - m), zs)
  both('割合 2%未満+1・2〜3%+2・3%〜+3', Q, r => r.pct < 2 ? 1 : r.pct < 3 ? 2 : 3, zs); both('1日の買い 〜5%+1・〜10%+2・+3', Q, r => r.pace < 5 ? 1 : r.pace < 10 ? 2 : 3, zs); both('点 下+1・中+2・上+3', Q, r => V(r) < v1 ? 1 : V(r) < v2 ? 2 : 3, zs)
}
