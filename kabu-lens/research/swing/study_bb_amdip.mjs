// 12/18 本人の問い（ノリタケ：自社株買いの翌日、始値から大きく下げた）：自社株買い・増配の翌日、前場の引け（11:30）に始値から◯%以上下げていたら、
// そこで買って その日の大引け／次の日の大引け／5営業日後の大引け まで持つとどうなるか（60分足・約2年。手数料 0.2% を引く。TOPIX 1306 比も）
// 使い方: node --max-old-space-size=7000 kabu-lens/research/swing/study_bb_amdip.mjs
import { readFileSync } from 'node:fs'
import { loadAll, mean, fmt } from './lib_signals.mjs'
const hour = JSON.parse(readFileSync(new URL('../day/hour.json', import.meta.url), 'utf-8'))
const D = loadAll({ withSwing: false })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const rows = []
for (const e of D.events) {
  if (e.kind !== 'buyback' && e.kind !== 'divup') continue
  const B = stocks[e.code].bars, k = e.i + 1
  if (k + 5 >= B.length) continue
  const day = B[k].date, H = hour[e.code]?.[day]
  if (!H || H.length < 5) continue
  const o = B[k].o; if (!(o > 0)) continue
  let am = null; for (const b of H) if (b[0] <= 660) am = b[4]
  if (!am) continue
  const kb = bi.get(day); if (kb === undefined || kb + 5 >= bench.length) continue
  let bam = null; const BH = hour['1306']?.[day]; if (BH) for (const b of BH) if (b[0] <= 660) bam = b[4]
  const r = (p) => (p / am - 1) * 100 - 0.2
  const m = (j) => bam ? (bench[kb + j].c / bam - 1) * 100 : null
  rows.push({ kind: e.kind, date: day, drop: (am / o - 1) * 100, gap: (o / e.close - 1) * 100, c0: r(B[k].c), c1: r(B[k + 1].c), c5: r(B[k + 5].c), m0: m(0), m1: m(1), m5: m(5) })
}
const half = r => (r.date < '2025-06-01' ? 0 : 1)
console.log(`${rows.length}件（${rows.map(r => r.date).sort()[0]}〜）。11:30 に買う。%は手数料0.2%を引いた値、［］は1306比`)
for (const kind of ['buyback', 'divup']) for (const [n, f] of [['全部', () => true], ['前場の引けで始値から−1%以下', r => r.drop <= -1], ['−2%以下', r => r.drop <= -2], ['−3%以下', r => r.drop <= -3], ['−2%以下で、寄りが前日比+2%以上', r => r.drop <= -2 && r.gap >= 2]]) {
  const a = rows.filter(r => r.kind === kind && f(r)); if (!a.length) continue
  const s = key => [0, 1].map(h => fmt(mean(a.filter(r => half(r) === h).map(r => r[key])))).join('／')
  const rel = (c, mk) => fmt(mean(a.filter(r => r[mk] !== null).map(r => r[c] - r[mk])))
  const win = key => Math.round(a.filter(r => r[key] > 0).length / a.length * 100)
  console.log(`${kind} ${n}（${a.length}件 前半${a.filter(r => half(r) === 0).length}/後半${a.filter(r => half(r) === 1).length}）\n  その日の引け ${s('c0')}［${rel('c0', 'm0')}］勝ち${win('c0')}%  次の日の引け ${s('c1')}［${rel('c1', 'm1')}］勝ち${win('c1')}%  5日後 ${s('c5')}［${rel('c5', 'm5')}］勝ち${win('c5')}%`)
}
