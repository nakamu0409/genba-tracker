// 自社株買いの「その後」（12/22 本人「2 やるか」）：題名だけで分かる分。発表の次の営業日の寄りで買い、その日の引け／5日目の引け／20日目の引け。全体（1306）との差・手数料なし
// 使い方: node --max-old-space-size=7000 kabu-lens/research/swing/study_bb_after.mjs
import { readFileSync } from 'node:fs'
import { loadAll, mean, median, SPLIT_DATE } from './lib_signals.mjs'
const { stocks, bench } = loadAll({ withSwing: false })
const bi = new Map(bench.map((b, i) => [b.date, i]))
const ir = JSON.parse(readFileSync(new URL('../irevents.json', import.meta.url), 'utf-8'))
const det = JSON.parse(readFileSync(new URL('../bb_detail.json', import.meta.url), 'utf-8'))
const per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2)
const bad = /(公開買付|ToSTNeT|ＴｏＳＴＮｅＴ|立会外|訂正|消却|処分)/
const isEnd = t => /自己株式/.test(t) && /取得/.test(t) && /(結果|終了|完了)/.test(t) && !bad.test(t)
const isMid = t => /自己株式/.test(t) && /(取得状況|途中経過)/.test(t) && !isEnd(t) && !bad.test(t)
const days = (a, b) => (new Date(b) - new Date(a)) / 864e5
const ret = (c, date) => {
  const B = stocks[c]?.bars; if (!B) return null
  const k = B.findIndex(b => b.date > date); if (k < 21) return null
  const turn = mean(B.slice(k - 20, k).map(b => b.c * b.v)); if (!(turn >= 1e8)) return null
  const j = bi.get(B[k].date); if (j === undefined) return null
  const r = { p: per(B[k].date), code: c, d: B[k].date }
  for (const h of [1, 5, 20]) { const x = B[k + h - 1], y = bench[j + h - 1]; if (!x || !y) continue; const v = (x.c / B[k].o - y.c / bench[j].o) * 100; if (Math.abs(v) < 60 && Math.abs(y.c / bench[j].o - 1) < 0.3) r['d' + h] = v }
  const a = B[k - 21], z = B[k - 1]; r.pre = a ? (z.c / a.c - 1) * 100 : null
  return r
}
const MID = [], END = [], DEC = []
for (const [key, x] of Object.entries(det)) { const [c, d] = key.split('|'); if (x && x.pct > 0 && x.days > 20 && !/ToSTNeT|TOB/.test(x.method)) DEC.push({ c, d, ...x }) }
const byC = {}; for (const x of DEC) (byC[x.c] ||= []).push(x)
for (const [c, l] of Object.entries(ir)) {
  if (!Array.isArray(l)) continue
  const L = [...l].sort((a, b) => a.date.localeCompare(b.date)); const seen = new Set()
  for (const r of L) {
    const mid = isMid(r.title), end = isEnd(r.title); if (!mid && !end || seen.has(r.date)) continue; seen.add(r.date)
    const p = (byC[c] || []).filter(x => x.d < r.date && days(x.d, r.date) < x.days + 60).sort((a, b) => b.d.localeCompare(a.d))[0]
    const q = ret(c, r.date); if (!q) continue
    if (p) { q.frac = days(p.d, r.date) / p.days; q.pct = p.pct; q.el = days(p.d, r.date); q.left = p.days - q.el }
    ;(end ? END : MID).push(q)
  }
}
const f = (a, h) => [0, 1, 2].map(p => { const b = a.filter(r => r.p === p && r['d' + h] !== undefined).map(r => r['d' + h]); return b.length > 9 ? `${mean(b) >= 0 ? '+' : ''}${mean(b).toFixed(2)}(${median(b).toFixed(2)}・${b.length})` : '-' }).join('／')
const show = (lab, a) => console.log(lab.padEnd(16, '　'), '1日', f(a, 1), '| 5日', f(a, 5), '| 20日', f(a, 20))
console.log('平均(真ん中・回数)。前半／後半／直近')
show('途中経過 全部', MID)
for (const [l, g] of [['経過〜25%', r => r.frac < .25], ['25〜50%', r => r.frac >= .25 && r.frac < .5], ['50〜75%', r => r.frac >= .5 && r.frac < .75], ['75%〜', r => r.frac >= .75], ['割合2%未満', r => r.pct < 2], ['割合2〜5%', r => r.pct >= 2 && r.pct < 5], ['割合5%以上', r => r.pct >= 5], ['直前20日 −5%以下', r => r.pre <= -5], ['直前20日 +5%以上', r => r.pre >= 5]]) show(' ' + l, MID.filter(g))
show('終了 全部', END)
for (const [l, g] of [['半分より早く終了', r => r.frac < .5], ['50〜80%で終了', r => r.frac >= .5 && r.frac < .8], ['期間いっぱい', r => r.frac >= .8], ['割合2%以上', r => r.pct >= 2], ['早い＋2%以上', r => r.pct >= 2 && r.frac < .7]]) show(' ' + l, END.filter(g))
