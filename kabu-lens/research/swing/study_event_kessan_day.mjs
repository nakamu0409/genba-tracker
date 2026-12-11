// 決算と同じ日に出た自社株買い・増配は、決算の中身しだいで買いになるか（12/4 本人の問い。今の決まりは「決算と同じ日」を除く）
// 企業の行動：../irevents.json（15:00以降・売買代金1億円以上）。決算の日：../irhist.json か、同じ日の「決算」を含む開示
// 決算の中身：../kessan.json（株探の決算速報の見出し・約2年）。同じ日の見出しで 良い（上方修正・上振れ・増益・増収増益・最高益・黒字浮上・黒字転換）− 悪い（下方修正・下振れ・減益・赤字・減収）を数える
// 買い方は今の決まりと同じ：翌日の寄指（終値×1.02）で寄りに約定したら買い、その日の引けで売る。数字は寄り→引け（1306 との差%）
// 結果（12/4。寄り→引け 1306との差%、寄指で買えた回だけ。前半／後半／直近）：
//   自社株買い 別の日 +0.39／+0.59／+0.41、決算と同じ日 −0.18／+0.27／+0.38 → 同じ日は弱い。2年の見出しで分けても 良い +0.36（356回）・悪い +0.15 で、別の日（+0.54）より上にならない
//   増配 別の日 −0.04／−0.02／+0.39（68／99／27回）、決算と同じ日 +0.47／+0.63／+0.21（500／827／414回）→ 同じ日のほうが3つの期間とも良く、数も多い。見出しで分けると 良い +0.56・悪い +0.39（どちらもプラス）
//   口座全体の10年の試算は KDAY=divup（lib_signals）と cfg.kday（study_combined）で
import { readFileSync } from 'node:fs'
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const BB = '2025-11-14'
const D = loadAll({ withSwing: false, withSmall: true })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const rd = f => JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf-8'))
const irev = rd('irevents.json'), irh = rd('irhist.json'), K = rd('kessan.json')
try { Object.assign(irev, rd('irevents2.json')) } catch {}
const isB = t => /自己株式/.test(t) && /取得/.test(t) && /(決定|事項)/.test(t) && !/(取得状況|結果|終了|完了|経過|ToSTNeT|立会外|訂正)/.test(t)
const isDiv = t => /増配/.test(t) && !/(減配|無配|下方|訂正)/.test(t)
const kStart = Object.values(K).flat().map(x => x.t.slice(0, 10)).sort()[0]
const tone = (code, date) => {
  const hs = (K[code] || []).filter(x => x.t.slice(0, 10) === date).map(x => x.title)
  if (!hs.length) return null
  const t = hs.join(' ')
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
    if (r.time < '15:00') continue
    const kind = isB(r.title) ? '自社株買い' : isDiv(r.title) ? '増配' : null; if (!kind) continue
    const i = st.idx.get(r.date); if (i === undefined || i < 60 || st.turn[i] < 1e8 || !st.bars[i + 1]) continue
    if (seen.has(kind + i)) continue; seen.add(kind + i)
    const kday = kd.has(r.date) || list.some(x => x.date === r.date && /決算/.test(x.title)) || (K[code] || []).some(x => x.t.slice(0, 10) === r.date)
    const p = st.bars[i], n = st.bars[i + 1]; if (n.h === n.l) continue
    const k = bi.get(n.date); if (k === undefined) continue
    const filled = n.o <= p.c * 1.02
    const oc = (n.c / n.o - 1) * 100 - (bench[k].c / bench[k].o - 1) * 100
    const per = n.date < SPLIT_DATE ? '前半' : n.date < BB ? '後半' : '直近'
    const rec = { filled, oc, gap: (n.o / p.c - 1) * 100 }
    push(`${kind}|${kday ? '決算と同じ日' : '別の日'}|${per}`, rec)
    if (r.date >= kStart) push(`${kind}|${kday ? '決算と同じ日・' + (tone(code, r.date) ?? '見出しなし') : '別の日（2年）'}|2年`, rec)
  }
}
const s = a => { const f = a.filter(x => x.filled); return `${a.length}回 買えた${Math.round(f.length / a.length * 100)}% 寄り→引け ${f.length ? (mean(f.map(x => x.oc)) >= 0 ? '+' : '') + mean(f.map(x => x.oc)).toFixed(2) : '—'}%（勝ち${f.length ? Math.round(f.filter(x => x.oc > 0).length / f.length * 100) : 0}%）窓 平均${mean(a.map(x => x.gap)).toFixed(1)}%` }
for (const kind of ['自社株買い', '増配']) {
  console.log('■ ' + kind)
  for (const g of ['別の日', '決算と同じ日']) console.log(`  10年 ${g}：` + ['前半', '後半', '直近'].map(p => R[`${kind}|${g}|${p}`] ? p + ' ' + s(R[`${kind}|${g}|${p}`]) : '').join(' ／ '))
  for (const g of ['別の日（2年）', '決算と同じ日・良い', '決算と同じ日・まちまち', '決算と同じ日・悪い', '決算と同じ日・見出しなし']) if (R[`${kind}|${g}|2年`]) console.log(`  2年 ${g}：${s(R[`${kind}|${g}|2年`])}`)
}
