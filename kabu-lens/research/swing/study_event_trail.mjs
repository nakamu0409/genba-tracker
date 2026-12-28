// 朝に上がって昼から削られる日の対策（12/2 本人の問い）：寄りで買ったあと、+X%に届いたら損切りを引き上げる売り方を、大引けで売る（今）と比べる
// 60分足（../day/hour.json・約2年）。対象は study_events_intraday.mjs と同じ（自社株買い良い条件1つ以上・増配を寄指で買えた日）。手数料0.2%を引く。前半（〜2025-05-31）／後半
// 足の中の順番は分からないので、慎重に：その足で損切りの値段に届いていれば（安値 ≤ 損切り）、先に損切りにかかったとみる。届いた高値で損切りを上げるのは次の足から
// 結果（12/2。401回、前半／後半）：大引け（今）+0.24／+0.42%・勝ち55%。+2%に届いたら損切りを買値に +0.39／+0.51%（勝ち49%）、+3%で+1%に +0.28／+0.52%（勝ち60%）、
//  +3%から高値−2%で追う +0.25／+0.65%（勝ち60%）、+3%から高値−3% +0.26／+0.58%。どれも2つの期間とも同じか少し良い（+0.0〜0.2%）。一番悪い回（寄りから大きく下げる日）は変わらない。
//  ※12/15 直した：逆指値に届いた足が窓で下に開けていても逆指値の値段で売れたことにしていた（60分足だと前の足の高値から上げた逆指値を、次の足の始値がもう下回っていることが多い）。足の始値で売るように直すと、どの形も大引けとほぼ同じ（下の 12/15 の結果）。
//  12/15（直したあと・408回）：大引け +0.24／+0.21%、+2%で買値に +0.32／+0.25、+3%で+1%に +0.21／+0.29、+3%から高値−2% +0.14／+0.28、+1%から高値−1% +0.15／+0.32、+2%から高値−1% +0.22／+0.28、+2%から高値−0.5% +0.21／+0.23。
//  → 「朝に上がって昼に削られる日」を守る形として、損はしない。差は小さく2年分だけ。本番で使うなら手で逆指値を入れ直す手間がある（楽天は同じ株に逆指値と引成を同時に出せない）
import { readFileSync } from 'node:fs'
import { loadAll, mean } from './lib_signals.mjs'
const hour = JSON.parse(readFileSync(new URL('../day/hour.json', import.meta.url), 'utf-8'))
const D = loadAll({ withSwing: false })
const { stocks } = D
const rows = []
for (const e of D.events) {
  if (e.kind === 'split' || (e.kind === 'buyback' && !(e.score >= 1))) continue
  const B = stocks[e.code].bars, k = e.i + 1; if (k >= B.length) continue
  const day = B[k].date, H = hour[e.code]?.[day]; if (!H || H.length < 5) continue
  const o = H[0][1]; if (!(o > 0) || o > e.limit || B[k].h === B[k].l) continue
  const close = H[H.length - 1][4]
  // arm：寄りから +arm% に届いたら、損切りを lock%（寄りから）に上げる。trail 指定なら、その後は高値から −trail% に上げていく
  const run = (arm, lock, trail) => {
    let hi = o, armed = false, stop = null
    for (const b of H) {
      if (armed && stop !== null && b[3] <= stop) return (Math.min(stop, b[1]) / o - 1) * 100 - 0.2
      hi = Math.max(hi, b[2])
      if (!armed && hi >= o * (1 + arm / 100)) { armed = true; stop = o * (1 + lock / 100) }
      if (armed && trail) stop = Math.max(stop, hi * (1 - trail / 100))
    }
    return (close / o - 1) * 100 - 0.2
  }
  rows.push({ p: day < '2025-06-01' ? 0 : 1, cl: (close / o - 1) * 100 - 0.2,
    v: { '+2%で買値に': run(2, 0), '+3%で買値に': run(3, 0), '+3%で+1%に': run(3, 1), '+4%で+2%に': run(4, 2), '+3%から高値−2%で追う': run(3, 0, 2), '+3%から高値−3%で追う': run(3, 0, 3), '+5%から高値−2%で追う': run(5, 0, 2), '+1%から高値−1%で追う': run(1, 0, 1), '+1.5%から高値−1%で追う': run(1.5, 0, 1), '+2%から高値−0.5%で追う': run(2, 0, 0.5), '+2%から高値−1%で追う': run(2, 0, 1), '+2%から高値−1.5%で追う': run(2, 0, 1.5), '+3%から高値−1%で追う': run(3, 0, 1) } })
}
const f = k => [0, 1].map(p => mean(rows.filter(r => r.p === p).map(r => k(r))).toFixed(2)).join('／')
console.log(`${rows.length}回。寄りで買った日の成績（手数料0.2%を引く。前半／後半）`)
console.log(`  大引けで売る（今）              ${f(r => r.cl)}  勝ち ${(rows.filter(r => r.cl > 0).length / rows.length * 100).toFixed(0)}%  一番悪い ${Math.min(...rows.map(r => r.cl)).toFixed(1)}%`)
for (const n of Object.keys(rows[0].v)) console.log(`  ${n.padEnd(22)} ${f(r => r.v[n])}  勝ち ${(rows.filter(r => r.v[n] > 0).length / rows.length * 100).toFixed(0)}%  一番悪い ${Math.min(...rows.map(r => r.v[n])).toFixed(1)}%`)
