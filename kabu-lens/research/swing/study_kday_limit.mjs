// 決算と同じ日の増配（15:00以降の開示）を、翌日の寄指の上限を変えて買ったら（12/10 本人の問い：エニーカラーが +13% で寄って上限 ×1.02 では買えず、そのあと上げた）
// 買い方：翌日の寄りが上限以下なら寄りで買い、その日の引けで売る。数字は寄り→引け（1306 との差%）。1件ずつ。決算の中身（見出し）は2年だけ
import { readFileSync } from 'node:fs'
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const BB = '2025-11-14'
const D = loadAll({ withSwing: false, withSmall: true })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const rd = f => JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf-8'))
const irev = rd('irevents.json'), irh = rd('irhist.json'), K = rd('kessan.json')
try { Object.assign(irev, rd('irevents2.json')) } catch {}
const isDiv = t => /増配/.test(t) && !/(減配|無配|下方|訂正)/.test(t)
const tone = (code, date) => {
  const t = (K[code] || []).filter(x => x.t.slice(0, 10) === date).map(x => x.title).join(' ')
  if (!t) return null
  const g = (t.match(/上方修正|上振れ|増益|最高益|黒字浮上|黒字転換/g) || []).length, b = (t.match(/下方修正|下振れ|減益|赤字|減収/g) || []).length
  return g > b ? '良い' : b > g ? '悪い' : 'まちまち'
}
const rows = []
for (const [code, list] of Object.entries(irev)) {
  const st = stocks[code]; if (!st || !Array.isArray(list)) continue
  const kd = new Set((irh[code] || []).map(r => r.date)), seen = new Set()
  for (const r of list) {
    if (r.time < '15:00' || !isDiv(r.title)) continue
    const kday = kd.has(r.date) || list.some(x => x.date === r.date && /決算/.test(x.title)) || (K[code] || []).some(x => x.t.slice(0, 10) === r.date)
    if (!kday) continue
    const i = st.idx.get(r.date); if (i === undefined || i < 60 || st.turn[i] < 1e8 || !st.bars[i + 1] || seen.has(i)) continue
    seen.add(i)
    const p = st.bars[i], n = st.bars[i + 1]; if (n.h === n.l) continue
    const k = bi.get(n.date); if (k === undefined) continue
    rows.push({ gap: (n.o / p.c - 1) * 100, oc: (n.c / n.o - 1) * 100 - (bench[k].c / bench[k].o - 1) * 100, raw: (n.c / n.o - 1) * 100, per: n.date < SPLIT_DATE ? '前半' : n.date < BB ? '後半' : '直近', tone: tone(code, r.date) })
  }
}
const f = (a) => a.length ? `${a.length}回 ${(mean(a.map(x => x.oc)) >= 0 ? '+' : '')}${mean(a.map(x => x.oc)).toFixed(2)}%（勝ち${Math.round(a.filter(x => x.raw > 0).length / a.length * 100)}%・1回の平均損 ${mean(a.filter(x => x.raw <= 0).map(x => x.raw)).toFixed(2)}%）` : '—'
console.log('■ 上限ごと（その上限以下で寄った回をすべて買う）')
for (const L of [2, 5, 10, 99]) console.log(`  ×${L === 99 ? '寄成' : (1 + L / 100).toFixed(2)}：` + ['前半', '後半', '直近'].map(p => p + ' ' + f(rows.filter(x => x.per === p && x.gap <= L))).join(' ／ '))
console.log('■ 窓の大きさ別（上限を上げて新しく買える回）')
for (const [a, b] of [[2, 5], [5, 10], [10, 99]]) console.log(`  +${a}〜${b === 99 ? '' : b}%：` + ['前半', '後半', '直近'].map(p => p + ' ' + f(rows.filter(x => x.per === p && x.gap > a && x.gap <= b))).join(' ／ '))
console.log('■ 2年・決算の見出しが「良い」だけ')
for (const [a, b] of [[-99, 2], [2, 5], [5, 10], [10, 99]]) console.log(`  窓 ${a}〜${b}%：` + f(rows.filter(x => x.tone === '良い' && x.gap > a && x.gap <= b)))
