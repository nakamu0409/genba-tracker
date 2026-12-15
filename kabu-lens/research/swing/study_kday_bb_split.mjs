// 決算と同じ日の自社株買いを、中身で分けると買いになるか（12/15 本人「決算と同じ自社株買いでも内容よければ買いたい」。例：パーク24 4.1%・100億円・決算は今期減益）
// 分け方：取得の割合（bb_detail.json の pct）、発表までの5日の下げ、決算の見出し（kessan.json・約2年）
// 買い方は今の決まりと同じ：翌日の寄指（終値×1.02）で寄りに約定したら買い、その日の引けで売る。数字は寄り→引け（1306 との差%）
import { readFileSync } from 'node:fs'
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const BB = '2025-11-14'
const D = loadAll({ withSwing: false, withSmall: false })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const rd = f => JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf-8'))
const irev = rd('irevents.json'), irh = rd('irhist.json'), K = rd('kessan.json'), BBD = rd('bb_detail.json')
try { Object.assign(irev, rd('irevents2.json')) } catch {}
const isB = t => /自己株式/.test(t) && /取得/.test(t) && /(決定|事項)/.test(t) && !/(取得状況|結果|終了|完了|経過|ToSTNeT|立会外|訂正)/.test(t)
const kStart = Object.values(K).flat().map(x => x.t.slice(0, 10)).sort()[0]
const tone = (code, date) => {
  const t = (K[code] || []).filter(x => x.t.slice(0, 10) === date).map(x => x.title).join(' ')
  if (!t) return null
  const good = (t.match(/上方修正|上振れ|増益|最高益|黒字浮上|黒字転換/g) || []).length
  const bad = (t.match(/下方修正|下振れ|減益|赤字|減収/g) || []).length
  return good > bad ? '良い' : bad > good ? '悪い' : 'まちまち'
}
const R = {}
const push = (k, v) => (R[k] ||= []).push(v)
for (const [code, list] of Object.entries(irev)) {
  const st = stocks[code]; if (!st || !Array.isArray(list)) continue
  const kd = new Set((irh[code] || []).map(r => r.date)), seen = new Set()
  for (const r of list) {
    if (r.time < '15:00' || !isB(r.title)) continue
    const i = st.idx.get(r.date); if (i === undefined || i < 60 || st.turn[i] < 1e8 || !st.bars[i + 1]) continue
    if (seen.has(i)) continue; seen.add(i)
    const kday = kd.has(r.date) || list.some(x => x.date === r.date && /決算/.test(x.title)) || (K[code] || []).some(x => x.t.slice(0, 10) === r.date)
    const p = st.bars[i], n = st.bars[i + 1]; if (n.h === n.l) continue
    const k = bi.get(n.date); if (k === undefined) continue
    const filled = n.o <= p.c * 1.02
    const oc = (n.c / n.o - 1) * 100 - (bench[k].c / bench[k].o - 1) * 100
    const per = n.date < SPLIT_DATE ? '前半' : n.date < BB ? '後半' : '直近'
    const pct = BBD[`${code}|${r.date}|${r.time}`]?.pct
    const r5 = (p.c / st.bars[i - 5].c - 1) * 100
    const rec = { filled, oc }
    const g0 = kday ? '同じ日' : '別の日'
    push(`${g0}|全部|${per}`, rec)
    if (pct != null) push(`${g0}|割合わかる|${per}`, rec), push(`${g0}|割合${pct >= 4 ? '4%以上' : pct >= 2 ? '2〜4%' : '2%未満'}|${per}`, rec)
    push(`${g0}|${r5 <= -5 ? '5日で−5%以下' : '下げ少'}|${per}`, rec)
    if (kday && r.date >= kStart) { const tn = tone(code, r.date) ?? '見出しなし'; push(`同じ日|決算${tn}|2年`, rec); if (pct >= 2) push(`同じ日|決算${tn}・割合2%以上|2年`, rec) }
  }
}
const s = a => { if (!a) return '—'; const f = a.filter(x => x.filled); return `${f.length}回 ${f.length ? (mean(f.map(x => x.oc)) >= 0 ? '+' : '') + mean(f.map(x => x.oc)).toFixed(2) + '%' : ''} 勝ち${f.length ? Math.round(f.filter(x => x.oc > 0).length / f.length * 100) : 0}%` }
for (const g0 of ['別の日', '同じ日']) for (const g of ['全部', '割合わかる', '割合2%未満', '割合2〜4%', '割合4%以上', '5日で−5%以下', '下げ少']) console.log(`${g0} ${g}： ` + ['前半', '後半', '直近'].map(p => p + ' ' + s(R[`${g0}|${g}|${p}`])).join(' ／ '))
for (const k of Object.keys(R).filter(k => k.endsWith('|2年')).sort()) console.log(k.replace('|2年', '（2年）') + '： ' + s(R[k]))
