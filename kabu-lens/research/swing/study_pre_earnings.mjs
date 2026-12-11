// 決算の前に、結果を先読みして買えるか（12/4 本人の問い：決算前のやつ、決算結果を先読みして買うのは難しい？）
// J-Quants の財務のまとめ（../jq_fins.json・約2年）。1Q〜3Q の決算で「累計の営業利益 ÷ 通期予想」（進み具合）を出し、
// ふつう（1Q 25%・2Q 50%・3Q 75%）より進んでいる会社を、次の決算の前に買って、次の決算の反応の日の引けで売る
// 買う日：次の決算の開示日の前の営業日の引け（「前日」）、または5営業日前の引け（「5日前」）。反応の日：15:00より前の開示はその日、以降は翌営業日
// 数字は TOPIX 連動ETF（1306）との差%。前半（〜2025-08-27）／後半。あわせて次の決算で通期予想が上がった割合
// 結果（12/4。1306との差%、前半／後半）：
//   全部（2,313／3,938回）：前日に買う −0.03／−0.35、5日前に買う +0.84／−0.58。次の決算で通期予想を上げた 22／27%
//   進み+15pt以上（311／433回）：前日に買う −0.55／−1.36、5日前 +0.51／−1.87（勝ち41／42%）。ただし次で予想を上げた 45／47%
//   遅れ−5pt以下：前日 +0.15／−0.32、5日前 +1.13／−0.53。予想を上げた 12／13%
//   → 進み具合で「上方修正が出そうか」はかなり当たる（45% vs 12%）が、株価はもう織り込んでいて、進んでいる会社ほど決算の反応は悪い（出尽くし）。先回りの買いは稼げない
import { readFileSync } from 'node:fs'
import { loadAll, mean } from './lib_signals.mjs'
const fins = JSON.parse(readFileSync(new URL('../jq_fins.json', import.meta.url), 'utf-8'))
const D = loadAll({ withSwing: false, withSmall: true })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const num = v => (v === '' || v == null ? NaN : Number(v))
const byCode = {}
for (const l of Object.values(fins)) for (const r of l) {
  if (!/FinancialStatements/.test(r.DocType)) continue
  const q = /^1Q/.test(r.DocType) ? 1 : /^2Q/.test(r.DocType) ? 2 : /^3Q/.test(r.DocType) ? 3 : /^FY/.test(r.DocType) ? 4 : 0
  const nc = /NonConsolidated/.test(r.DocType)
  const op = num(nc ? r.NCOP : r.OP), fop = num(q === 4 ? (nc ? r.NxFNCOP ?? r.NxFOP : r.NxFOP) : (nc ? r.FNCOP : r.FOP))
  ;(byCode[r.Code.slice(0, 4)] ||= []).push({ date: r.DiscDate, time: r.DiscTime, q, op, fop })
}
const SPLIT = '2025-08-27', G = {}
const push = (k, v) => (G[k] ||= [[], []])[v.date < SPLIT ? 0 : 1].push(v)
for (const [code, l] of Object.entries(byCode)) {
  const st = stocks[code]; if (!st) continue
  l.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  for (let j = 0; j + 1 < l.length; j++) {
    const a = l[j], n = l[j + 1]
    if (a.q < 1 || a.q > 3 || !(a.fop > 0) || !Number.isFinite(a.op)) continue
    const ex = a.op / a.fop * 100 - a.q * 25
    // 次の決算の反応の日
    let di = st.idx.get(n.date); if (di === undefined) continue
    const r = n.time < '15:00:00' ? di : di + 1
    if (r >= st.bars.length || di < 6) continue
    if (st.turn[di - 1] < 1e8) continue
    const B = st.bars, kr = bi.get(B[r].date)
    const ret = (e) => { const k0 = bi.get(B[e].date); if (k0 === undefined || kr === undefined) return NaN; return (B[r].c / B[e].c - 1) * 100 - (bench[kr].c / bench[k0].c - 1) * 100 }
    const up = n.q === 4 ? null : (n.fop > a.fop * 1.001 ? 1 : 0)
    const rec = { date: n.date, d1: ret(di - 1), d5: ret(di - 5), up }
    const band = ex >= 15 ? '進み+15pt以上' : ex >= 5 ? '進み+5〜15pt' : ex >= -5 ? 'ふつう（±5pt）' : '遅れ−5pt以下'
    push(band, rec); push('全部', rec)
  }
}
const f = a => { const z = a.filter(Number.isFinite); return z.length ? (mean(z) >= 0 ? '+' : '') + mean(z).toFixed(2) : '—' }
for (const k of ['全部', '進み+15pt以上', '進み+5〜15pt', 'ふつう（±5pt）', '遅れ−5pt以下']) {
  const [A, B] = G[k] || [[], []]
  const upr = x => { const z = x.filter(v => v.up !== null); return z.length ? Math.round(z.filter(v => v.up).length / z.length * 100) + '%' : '—' }
  console.log(`${k.padEnd(12)} 前日に買う ${f(A.map(v => v.d1))}／${f(B.map(v => v.d1))}  5日前に買う ${f(A.map(v => v.d5))}／${f(B.map(v => v.d5))}  勝ち(前日) ${[A, B].map(x => Math.round(x.filter(v => v.d1 > 0).length / Math.max(1, x.length) * 100) + '%').join('／')}  次で予想を上げた ${upr(A)}／${upr(B)}  回数 ${A.length}／${B.length}`)
}
