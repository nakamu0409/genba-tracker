// 企業の行動の日に、寄りから下げたところを指値で拾って引けで売る（12/8 本人の問い：地合いが悪い日に下がった時に買えば）。60分足・約2年。そのままの% − 0.2%（前半／後半）
// 結果（12/8）：寄指×1.02で買える日401件：寄りで買う +0.24／+0.42（勝ち55%）、寄りから−1% −0.03／−0.45、−2% −0.14／−0.55、−3% −0.06／−0.43。TOPIXの窓−0.5%以下の日91件は向きがそろわない（寄り −0.41／+1.31、−2% −0.52／+1.05）。買えない日366件も寄りから−2% +0.42／−0.02 でそろわない → 下げを待って拾うのは寄りで買うより悪い。採らない
import { readFileSync } from 'node:fs'
import { loadAll, mean } from './lib_signals.mjs'
const hour = JSON.parse(readFileSync('new URL("../day/hour.json", import.meta.url)', 'utf-8'))
const D = loadAll({ withSwing: false })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const rows = []
for (const e of D.events) {
  if (e.kind === 'split' || (e.kind === 'buyback' && !(e.score >= 1))) continue
  const B = stocks[e.code].bars, k = e.i + 1; if (k >= B.length) continue
  const day = B[k].date, H = hour[e.code]?.[day]; if (!H || H.length < 5) continue
  const o = H[0][1], c0 = B[e.i].c; if (!(o > 0) || B[k].h === B[k].l) continue
  const close = H[H.length - 1][4]
  const j = bi.get(day); const mg = j ? (bench[j].o / bench[j - 1].c - 1) * 100 : 0
  const r = { date: day, mg, gap: (o / c0 - 1) * 100, inRule: o <= e.limit, open: (close / o - 1) * 100 - 0.2 }
  for (const d of [1, 2, 3, 4]) { const L = o * (1 - d / 100); const hit = H.some(b => b[3] <= L); r['d' + d] = hit ? (close / L - 1) * 100 - 0.2 : null }
  rows.push(r)
}
const half = r => (r.date < '2025-06-01' ? 0 : 1)
const show = (lab, A) => {
  console.log(`■ ${lab}（${A.length}件）`)
  const line = (n, k) => { const c = [0, 1].map(h => { const a = A.filter(r => half(r) === h && r[k] !== null).map(r => r[k]); return `${mean(a).toFixed(2)}(${a.length})` }); const all = A.filter(r => r[k] !== null); console.log(`  ${n} ${c.join(' ／ ')}  勝ち ${(all.filter(r => r[k] > 0).length / all.length * 100).toFixed(0)}%  約定 ${(all.length / A.length * 100).toFixed(0)}%`) }
  line('寄りで買う          ', 'open')
  for (const d of [1, 2, 3, 4]) line(`寄りから−${d}%の指値  `, 'd' + d)
}
show('寄指×1.02で買える日（今の決まり）', rows.filter(r => r.inRule))
show('そのうち TOPIX の窓 −0.5%以下の日', rows.filter(r => r.inRule && r.mg <= -0.5))
show('寄りが×1.02より上で買えない日', rows.filter(r => !r.inRule))
