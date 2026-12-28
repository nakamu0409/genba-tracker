// 上方修正を「上期だけ（通期は据え置き）」「上期＋通期も増額」「今期（通期）」に分ける（12/11 本人の問い：上期だけの上方修正・通期据え置きは強いのか）
// ../kessan.json（株探の決算速報の見出し・約2年）。15:00以降の発表だけ。翌日の寄りの窓・寄り→引け・終値→翌日の引け・5日（全体1306との差%）
// 「一転N％増益に上方修正」の N は前年比なので修正の大きさとしては使わない（大きさ不明として別に数える）
// 期間：前半（〜2025-11-13）／後半
// 結果（12/11。配当の増額を同時に出したものは除く。全体との差%、前半／後半（回数））：
//  上期だけ（通期据え置き）88回：終値→寄り +2.72／+3.32、寄り→引け −0.53／−1.10、寄り→5日 −1.78／−0.71
//  上期＋通期も増額 66回：終値→寄り +4.22／+5.22、寄り→引け −1.33／+0.24
//  今期（通期）733回：終値→寄り +2.80／+2.74、寄り→引け +0.09／−0.36（+10〜20% は +0.21／+0.08）
//  → 修正の夜に終値の近くで買えれば翌朝の寄りまでで平均+2〜3%。寄りから後は、上期だけの修正がどの期間もマイナスで一番悪い。
//    PTS で買ったら翌朝の寄りで売る。上期だけの修正を寄りで買う形は取らない（今の決まりの revup は今期の修正だけなので変えない）
//  注意：PTS の値段の昔のデータは無い。PTS が終値の近くにとどまる夜は、反応が弱い夜に偏る（選ばれ方の偏り）。pts_watch で確かめる（候補57）
import { readFileSync } from 'node:fs'
import { loadAll, mean } from './lib_signals.mjs'
const D = loadAll({ withSwing: false, withSmall: true, evMinTurn: 3e7 })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const idx = st => st._m || (st._m = new Map(st.bars.map((b, i) => [b.date, i])))
const out = (code, date) => {
  const st = stocks[code]; if (!st) return null
  const m = idx(st); const i = m.get(date); if (i === undefined) return null
  const B = st.bars, k = i + 1; if (!B[k + 4] || B[k].h === B[k].l) return null
  const k0 = bi.get(B[i].date), k1 = bi.get(B[k].date), k5 = bi.get(B[k + 4].date); if (k0 === undefined || k1 === undefined || k5 === undefined) return null
  return { gap: (B[k].o / B[i].c - 1) * 100, o2c: (B[k].c / B[k].o - 1) * 100 - (bench[k1].c / bench[k1].o - 1) * 100, c2o: (B[k].o / B[i].c - 1) * 100 - (bench[k1].o / bench[k0].c - 1) * 100, c2c: (B[k].c / B[i].c - 1) * 100 - (bench[k1].c / bench[k0].c - 1) * 100, d5: (B[k + 4].c / B[k].o - 1) * 100 - (bench[k5].c / bench[k1].o - 1) * 100, turn: st.turn[i] }
}
const K = JSON.parse(readFileSync(new URL('../kessan.json', import.meta.url), 'utf-8'))
const R = []
for (const [code, l] of Object.entries(K)) for (const x of l) {
  if (!/上方修正/.test(x.title) || /下方修正/.test(x.title)) continue
  const [d, t] = x.t.split('T'); if (t < '15:00') continue
  const head = x.title.split('、')[1] || ''
  const sub = head.split('を')[0]
  let cls
  if (/上期|中間/.test(sub)) cls = /通期も増額|通期も上方/.test(x.title) ? 'H1+FY' : 'H1only'
  else if (/今期/.test(sub)) cls = 'FY'
  else continue
  if (/決算|着地/.test(sub)) continue
  const m = head.match(/を([0-9.]+)(％|倍)上方修正/)
  const pct = m && !/一転/.test(head) ? (m[2] === '倍' ? (Number(m[1]) - 1) * 100 : Number(m[1])) : null
  const o = out(code, d); if (!o) continue
  R.push({ ...o, cls, pct, p: d < '2025-11-14' ? 0 : 1, div: /配当も/.test(x.title), code, d, title: x.title })
}
const f = (a, k) => [0, 1].map(p => { const c = a.filter(r => r.p === p); return `${c.length ? mean(c.map(r => r[k])).toFixed(2) : '—'}(${c.length})` }).join('／')
const show = (n, a) => {
  if (!a.length) return console.log(`■ ${n} 0回`)
  const g = a.map(r => r.gap).sort((x, y) => x - y)
  console.log(`■ ${n} ${a.length}回 寄りの窓の真ん中 ${g[a.length >> 1].toFixed(2)}%  終値→寄り ${f(a, 'c2o')}  寄り→引け ${f(a, 'o2c')}  終値→翌引け ${f(a, 'c2c')}  寄り→5日 ${f(a, 'd5')}`)
}
for (const cls of ['H1only', 'H1+FY', 'FY']) {
  const a = R.filter(r => r.cls === cls && !r.div)
  console.log(`\n=== ${cls}（配当の増額を同時に出したものは除く）`)
  show('すべて', a)
  show('大きさ不明（一転◯％増益）', a.filter(r => r.pct == null))
  show('+10%未満', a.filter(r => r.pct != null && r.pct < 10))
  show('+10〜20%', a.filter(r => r.pct != null && r.pct >= 10 && r.pct < 20))
  show('+20〜50%', a.filter(r => r.pct != null && r.pct >= 20 && r.pct < 50))
  show('+50%以上', a.filter(r => r.pct != null && r.pct >= 50))
  for (const [gn, lo, hi] of [['寄り〜+2%', -99, 2], ['寄り+2〜4%', 2, 4], ['寄り+4%超', 4, 999]]) show(`  ${gn}`, a.filter(r => r.gap > lo && r.gap <= hi))
}
// 売買の少ない会社（1日の売買代金 1億円未満）
console.log('\n=== 売買代金で分ける（上期だけ・FY をまとめて、配当なし）')
const all = R.filter(r => !r.div)
show('1億円未満', all.filter(r => r.turn < 1e8))
show('1億円以上', all.filter(r => r.turn >= 1e8))
