// 12/18 本人の問い：自社株買いを発表した会社が、取得期間の中で下がったところを買ってスイングすると勝てるか
// 合図：発表の日（e.i）の終値＝基準。発表の2日後〜取得期間の終わり（最大 W 営業日）のうち、終値が基準から X% 以上下がった最初の日。
// 買い：その次の日の寄り（+SLIP）。売り：H 営業日後の大引け、または途中で −STOP%（終値で判定し次の寄りで売る）。成績は 1306比%（同じ日数の TOPIX ETF との差）
// 前半で条件を決め、後半・直近で確かめる。使い方: node --max-old-space-size=7000 kabu-lens/research/swing/study_bb_dipswing.mjs
import { readFileSync } from 'node:fs'
import { loadAll, SPLIT_DATE, SLIP } from './lib_signals.mjs'
const BBs = '2025-11-14', per = d => (d < SPLIT_DATE ? 0 : d < BBs ? 1 : 2)
const SMALLX = !!process.env.SMALLX // 小さい会社（取得の割合2%以上・20日売買代金3億円未満）にしぼる。小さい会社のデータも読む
const D = loadAll({ withSwing: false, ...(SMALLX ? { withSmall: true, evMinTurn: 2e7 } : {}) })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const BBD = JSON.parse(readFileSync(new URL('../bb_detail.json', import.meta.url), 'utf-8'))
const evs = D.events.filter(e => e.kind === 'buyback').map(e => ({ ...e, det: BBD[`${e.code}|${e.date}|${e.time}`] })).filter(e => !SMALLX || ((e.det?.pct ?? 0) >= 2 && stocks[e.code].turn[e.i] < 3e8))
console.log('対象の自社株買い', evs.length, SMALLX ? '（小さい会社の大きい自社株買いだけ）' : '')
function run({ X, W, H, STOP = 0, ref = 'close', minPct = 0, minScore = -9, inPeriod = true }) {
  const out = []
  for (const e of evs) {
    const pct = e.det?.pct ?? 0
    if (pct < minPct || (e.score ?? 0) < minScore) continue
    const st = stocks[e.code], B = st.bars
    const pd = e.det?.days ? Math.round(e.det.days * 0.68) : 60
    const end = Math.min(e.i + (inPeriod ? Math.min(W, pd) : W), B.length - 2)
    let hi = B[e.i].c
    for (let t = e.i + 1; t <= end; t++) {
      if (B[t].h > hi) hi = B[t].h
      if (t < e.i + 2) continue
      const base = ref === 'close' ? B[e.i].c : hi
      if (B[t].c > base * (1 - X / 100)) continue
      const en = t + 1; if (!B[en]) break
      const px = B[en].o * (1 + SLIP)
      let ex = Math.min(en + H - 1, B.length - 1), exPx = B[ex].c
      if (STOP) for (let j = en; j < ex; j++) if (B[j].c <= px * (1 - STOP / 100) && B[j + 1]) { ex = j + 1; exPx = B[ex].o; break }
      const k0 = bi.get(B[en].date), k1 = bi.get(B[ex].date)
      if (k0 === undefined || k1 === undefined) break
      const m = (bench[k1].c / bench[k0].o - 1) * 100
      const r = (exPx * (1 - SLIP) / px - 1) * 100
      out.push({ date: B[en].date, r, rel: r - m })
      break
    }
  }
  return out
}
const av = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN
const f = v => isNaN(v) ? '—' : v.toFixed(2)
const sum = rows => { const g = [0, 1, 2].map(p => rows.filter(r => per(r.date) === p)); return { g, txt: g.map(x => `${f(av(x.map(r => r.rel)))}（${x.length}・勝${Math.round(x.filter(r => r.rel > 0).length / (x.length || 1) * 100)}%）`).join('／') } }
console.log('自社株買い→取得期間中の下げで買う。1306比% 前半／後半／直近（件数・勝ち）')
const res = []
for (const ref of ['close', 'high']) for (const X of [0, 3, 5, 8, 12]) for (const W of [20, 60, 120]) for (const H of [5, 10, 20]) for (const STOP of [0, 8]) for (const minPct of [0, 2]) {
  if (ref === 'high' && X === 0) continue
  const rows = run({ X, W, H, STOP, ref, minPct }); const s = sum(rows)
  res.push({ k: `基準=${ref === 'close' ? '発表日終値' : '発表後の高値'} 下げ${X}% 期間${W}日 保有${H}日 損切${STOP || 'なし'} 割合≥${minPct}%`, a: av(s.g[0].map(r => r.rel)), n0: s.g[0].length, txt: s.txt })
}
res.filter(r => r.n0 >= (SMALLX ? 30 : 80)).sort((a, b) => b.a - a.a).slice(0, 15).forEach(r => console.log(' ', r.k, '→', r.txt))
console.log('\n（比べる相手）同じ自社株買いで、下げを待たず発表の2日後の寄りに買った場合')
for (const H of [5, 10, 20]) { const rows = run({ X: -999, W: 3, H, ref: 'close' }); console.log(`  保有${H}日 → ${sum(rows).txt}`) }
console.log('\n前半の上位を、すべての期間で（固定した代表）')
for (const [X, W, H, ref] of [[5, 60, 10, 'close'], [8, 60, 10, 'close'], [8, 120, 20, 'close'], [10, 60, 20, 'high']]) for (const minPct of [0, 2]) console.log(`  ${ref} 下げ${X}% 期間${W} 保有${H} 割合≥${minPct} → ${sum(run({ X, W, H, ref, minPct })).txt}`)
