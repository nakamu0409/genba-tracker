// 超低位株の「好材料の翌日に跳ねて戻る」形を使えるか（12/3 本人の案：嵌め込みのような急騰を逆に使う。abc は 12/2 発表 → 翌日 寄り40・高値52・引け41）
// 対象：15:00以降の好材料（自社株買い・増配・受注・株探の「今期◯◯を N％上方修正」すべて）。終値の帯ごと
// 買い：翌朝、寄りが終値×Lb 以下なら寄りで買う。売り：買値×(1+T%) の指値（高値が届けばその値段で売れたとみる）、届かなければ大引け
// 全体（1306）の寄り→引けとの差は引かない（そのまま%）。往復0.2%を引く。1回の機会あたり＝買えた割合×買えたときの平均
// 結果（12/3）：終値100円未満は10年で8回だけ（決められない）。100〜300円 99回：寄りで買って指値（+3〜15%）で売っても、大引けで売っても、3つの期間で一貫して勝つ形は無い（直近は寄りで買うと −0.47%）。300〜1000円 710回も同じ。
//   日足では「翌日に跳ねて戻る」の跳ねを取れない。跳ねは前の夜の PTS で起きている（abc 12/3 夜：16:29 43.6 → 17:50 51.7）。PTS の値段の記録が要る
//   毎晩の settings/nextday_stats（PTS で動いた株の翌日、約1か月）：PTS で上がった株 54回は 翌朝の窓 平均+10.4%・寄り→引け 平均 −2.46%（勝ち31%）＝ 上がった分は寄りで出し切って、場中は売られる
import { readFileSync } from 'node:fs'
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const BB = '2025-11-14', per = d => d < SPLIT_DATE ? 0 : d < BB ? 1 : 2
const D = loadAll({ withSwing: false, withSmall: true })
const { stocks } = D
const idx = st => st._m || (st._m = new Map(st.bars.map((b, i) => [b.date, i])))
const R = [], seen = new Set()
const add = (code, i, kind, date, pct) => {
  const key = code + '|' + date; if (seen.has(key)) return; seen.add(key)
  const st = stocks[code]; if (!st) return
  const B = st.bars, x = B[i + 1], c = B[i].c; if (!x || x.h === x.l || !(c > 0)) return
  R.push({ code, kind, date, c, o: x.o, h: x.h, l: x.l, cl: x.c, p: per(date), pct })
}
for (const e of D.events) if (e.kind !== 'split') add(e.code, e.i, e.kind, e.date)
try {
  const K = JSON.parse(readFileSync(new URL('../kessan.json', import.meta.url), 'utf-8'))
  for (const [code, l] of Object.entries(K)) for (const x of l) {
    const m = x.title.match(/今期.*?を([0-9.]+)(％|倍)上方修正/); if (!m) continue
    if (/上期|下期|1-|4-|7-|10-|決算|着地|期末/.test(x.title.split('、')[1]?.split('を')[0] || '')) continue
    const pct = m[2] === '倍' ? (Number(m[1]) - 1) * 100 : Number(m[1])
    const [d, t] = x.t.split('T'); if (t < '15:00') continue
    const st = stocks[code]; if (!st) continue; const i = idx(st).get(d); if (i === undefined) continue
    add(code, i, 'revup', d, pct)
  }
} catch {}
const fmt = v => (v >= 0 ? '+' : '') + v.toFixed(2)
const run = (a, Lb, T) => [0, 1, 2].map(p => {
  const b = a.filter(r => r.p === p); if (!b.length) return '—'
  const g = []
  for (const r of b) { if (Lb && r.o > r.c * Lb) continue
    const tp = T ? r.o * (1 + T / 100) : Infinity
    const sell = r.h >= tp ? tp : r.cl
    g.push((sell / r.o - 1) * 100 - 0.2) }
  return `${Math.round(g.length / b.length * 100)}% ${g.length ? fmt(mean(g)) : '—'} 1回${fmt(g.reduce((x, y) => x + y, 0) / b.length)}`
}).join(' ｜ ')
for (const [nm, lo, hi] of [['終値100円未満', 0, 100], ['100〜300円', 100, 300], ['300〜1000円（比べる相手）', 300, 1000]]) {
  const a = R.filter(r => r.c >= lo && r.c < hi)
  console.log(`■ ${nm} ${a.length}回（前半／後半／直近 ${[0, 1, 2].map(p => a.filter(r => r.p === p).length).join('／')}）  寄りの窓の真ん中 ${fmt(a.map(r => (r.o / r.c - 1) * 100).sort((x, y) => x - y)[a.length >> 1] ?? 0)}%  高値の真ん中（寄りから） ${fmt(a.map(r => (r.h / r.o - 1) * 100).sort((x, y) => x - y)[a.length >> 1] ?? 0)}%`)
  for (const Lb of [1.02, 1.05, 1.1, 0]) for (const T of [0, 3, 5, 10, 15]) console.log(`  寄り${Lb ? '≦終値×' + Lb : 'いくらでも'} 売り${T ? '+' + T + '%指値' : '大引け'}`.padEnd(30) + run(a, Lb, T))
}
