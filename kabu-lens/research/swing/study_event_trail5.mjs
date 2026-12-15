// 企業の行動を寄りで買った日、「+X% に届いたら、その日の高値から −Y% 下げたところで売る」を、5分足で確かめる（12/15 本人の問い：ティラドが 1,540 まで上げて大引け前 1,523）
// 60分足（study_event_trail.mjs）では足の中の動きが見えず、狭い追いかけ（高値 −1%）がとても良く見えた（+1%から高値−1% +0.67／+1.09%、大引け +0.24／+0.21%）。
// 足の中で一度下げてから上げた日も「上げてから下げた」と扱ってしまうので、5分足で数え直す。
// 使い方: node study_event_trail5.mjs <five.json> [<five.json> ...]   （five.json は day/fetch_5m.mjs の形。日付が重なれば後のファイルを使う）
// 買い：日足の始値（寄りの本当の値段）。寄指の上限（e.limit）を超えて寄った日は買えないので数えない。売り：日足の終値（大引け）か、5分足で逆指値に届いた足（窓で下に開けたら、その足の始値）。手数料 0.2%。
// 結果（12/15。5分足は 8/21〜11/18 の保存分と、9/18〜12/11 に寄指で買えた日の銘柄を取り直した分。本番の記録の 11/21 以降の6回を足して57回。前半／後半）：
//  大引け −0.05／−0.13%（勝ち49%）、+2%で逆指値を買値に −0.05／−0.15、+3%で+1%に +0.05／+0.33、+1%から高値−1% +0.10／+0.25（勝ち65%）、+2%から高値−1% +0.14／−0.00、
//  +2%から高値−0.5% +0.17／−0.15、+3%から高値−1% +0.22／+0.22、+3%から高値−2% +0.10／+0.46。大引けより良い回と悪い回はどれもほぼ半々（差の真ん中 0）。
//  57回では1回のぶれ（±3%ほど）に比べて差（0.1〜0.4%）が小さすぎて、良いとも悪いとも言えない。60分足2年（直したあと）でも差はほぼ無い → 今の大引けのまま。5分足は記録帳の five_index に毎日たまるので、3月ごろ200回を超えたら数え直す。
import { readFileSync } from 'node:fs'
import { loadAll, mean } from './lib_signals.mjs'

const files = process.argv.slice(2)
if (!files.length) { console.error('使い方: node study_event_trail5.mjs <five.json> ...'); process.exit(1) }
const five = {}
for (const f of files) for (const [c, days] of Object.entries(JSON.parse(readFileSync(f, 'utf-8')))) if (days) Object.assign(five[c] ||= {}, days)

const agg = (F, n) => { const m = new Map(); for (const b of F) { const k = Math.floor((b[0] - 540) / n); const x = m.get(k); if (!x) m.set(k, [b[0], b[1], b[2], b[3], b[4]]); else { x[2] = Math.max(x[2], b[2]); x[3] = Math.min(x[3], b[3]); x[4] = b[4] } } return [...m.values()] }
const D = loadAll({ withSwing: false })
const { stocks } = D
const rows = []
for (const e of D.events) {
  if (e.kind === 'split' || (e.kind === 'buyback' && !(e.score >= 1))) continue
  const B = stocks[e.code].bars, k = e.i + 1; if (k >= B.length) continue
  const day = B[k].date, F0 = five[e.code]?.[day]; if (!F0 || F0.length < 30) continue
  // AGG=60：同じ5分足を60分ごとにまとめて数える（60分足の検証がどれだけ良く見えすぎるかを測るため）
  const F = process.env.AGG ? agg(F0, Number(process.env.AGG)) : F0
  const o = B[k].o, close = B[k].c
  if (!(o > 0) || o > e.limit || B[k].h === B[k].l) continue
  rows.push(calc(o, close, F, day, e.code, e.kind))
}
// EXTRA=<json>：研究のデータより後の、本番の記録（記録帳の archive events-*。寄指で買えた日）[{code, day, kind, o, c, bars}]
if (process.env.EXTRA) for (const x of JSON.parse(readFileSync(process.env.EXTRA, 'utf-8'))) if (!rows.some(r => r.code === x.code && r.day === x.day)) rows.push(calc(x.o, x.c, process.env.AGG ? agg(x.bars, Number(process.env.AGG)) : x.bars, x.day, x.code, x.kind))
function calc(o, close, F, day, code, kind) {
  // arm：寄りから +arm% に届いたら、逆指値を寄り×(1+lock%) に。trail があれば、そのあとは高値×(1−trail%) まで上げていく（上げるのは次の足から）
  const run = (arm, lock, trail) => {
    let hi = o, armed = false, stop = null
    for (const b of F) {
      const [, bo, bh, bl] = b
      if (armed && bl <= stop) return (Math.min(stop, bo) / o - 1) * 100 - 0.2
      hi = Math.max(hi, bh)
      if (!armed && hi >= o * (1 + arm / 100)) { armed = true; stop = o * (1 + lock / 100) }
      if (armed && trail) stop = Math.max(stop, hi * (1 - trail / 100))
    }
    return (close / o - 1) * 100 - 0.2
  }
  return { day, code, kind, cl: (close / o - 1) * 100 - 0.2, hiPct: (Math.max(...F.map(b => b[2]), o) / o - 1) * 100,
    v: { '+2%で逆指値を買値に': run(2, 0), '+3%で逆指値を+1%に': run(3, 1), '+1%から高値−1%': run(1, 0, 1), '+1.5%から高値−1%': run(1.5, 0, 1), '+2%から高値−0.5%': run(2, 0, 0.5), '+2%から高値−1%': run(2, 0, 1), '+2%から高値−1.5%': run(2, 0, 1.5), '+3%から高値−1%': run(3, 0, 1), '+3%から高値−2%': run(3, 0, 2) } }
}
rows.sort((a, b) => a.day.localeCompare(b.day))
const mid = rows[Math.floor(rows.length / 2)]?.day
const P = [['前半', r => r.day < mid], ['後半', r => r.day >= mid]]
const f = g => P.map(([, w]) => mean(rows.filter(w).map(g)).toFixed(2)).join('／')
console.log(`${rows.length}回（${rows[0]?.day}〜${rows.at(-1)?.day}、前半＝${mid} より前）。寄りで買った日の成績（手数料0.2%を引く。前半／後半）`)
console.log(`  大引けで売る（今）        ${f(r => r.cl)}  勝ち ${(rows.filter(r => r.cl > 0).length / rows.length * 100).toFixed(0)}%`)
for (const n of Object.keys(rows[0].v)) {
  const d = rows.map(r => r.v[n] - r.cl).sort((a, b) => a - b)
  console.log(`  ${n.padEnd(16)} ${f(r => r.v[n])}  勝ち ${(rows.filter(r => r.v[n] > 0).length / rows.length * 100).toFixed(0)}%  大引けより良い回 ${rows.filter(r => r.v[n] > r.cl + 1e-9).length}・悪い回 ${rows.filter(r => r.v[n] < r.cl - 1e-9).length}・差の真ん中 ${d[Math.floor(d.length / 2)].toFixed(2)}`)
}
