// 12/18 本人の問い（ダブスタ：売買代金 5,000万円未満で決まりの外だった上方修正が +13%）：
// 自社株買い・増配・上方修正を、20日平均の売買代金で分けて、翌日の寄指（自社株買い×1.04・ほか×1.02）で買えた回の 寄り→引け（1306比%）を 前半／後半／直近 で見る
// 使い方: node --max-old-space-size=7000 kabu-lens/research/swing/study_ev_tiny.mjs
import { readFileSync } from 'node:fs'
import { loadAll, SPLIT_DATE } from './lib_signals.mjs'
const BBs = '2025-11-14', per = d => (d < SPLIT_DATE ? 0 : d < BBs ? 1 : 2)
const D = loadAll({ withSwing: false, withSmall: true, evMinTurn: 1e7 })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const ev = D.events.filter(e => e.kind === 'buyback' || e.kind === 'divup').map(e => ({ ...e, limit: e.close * (e.kind === 'buyback' ? 1.04 : 1.02) }))
// 上方修正（株探の見出し 2年分。15:00以降。+10%以上）
const K = JSON.parse(readFileSync(new URL('../kessan.json', import.meta.url), 'utf-8'))
for (const [code, l] of Object.entries(K)) {
  const st = stocks[code]; if (!st) continue
  const idx = new Map(st.bars.map((b, i) => [b.date, i]))
  for (const x of l) {
    const m = x.title.match(/今期.*?を([0-9.]+)(％|倍)上方修正/); if (!m) continue
    const [d, t] = x.t.split('T'); if (t < '15:00') continue
    const i = idx.get(d); if (i === undefined) continue
    const pct = m[2] === '倍' ? (Number(m[1]) - 1) * 100 : Number(m[1]); if (pct < 10) continue
    ev.push({ code, i, date: d, kind: 'revup', close: st.bars[i].c, limit: st.bars[i].c * 1.02 })
  }
}
const bands = [['1億以上', 1e8, 1e99], ['5,000万〜1億', 5e7, 1e8], ['3,000万〜5,000万', 3e7, 5e7], ['1,000万〜3,000万', 1e7, 3e7]]
for (const kind of ['buyback', 'divup', 'revup']) {
  console.log(`\n■ ${kind}（1306比% 前半／後半／直近（件数）・絶対%の全期間・買えた割合）`)
  for (const [bn, lo, hi] of bands) {
    const g = [[], [], []], ab = []; let n = 0, f = 0
    for (const e of ev) {
      if (e.kind !== kind) continue
      const st = stocks[e.code], t = st.turn[e.i]; if (!(t >= lo && t < hi)) continue
      const x = st.bars[e.i + 1]; if (!x) continue
      n++; if (x.o > e.limit || x.h === x.l) continue
      const k = bi.get(x.date); if (k === undefined) continue
      f++
      const r = (x.c / x.o - 1) * 100, m = (bench[k].c / bench[k].o - 1) * 100
      g[per(x.date)].push(r - m); ab.push(r)
    }
    const av = a => a.length ? (a.reduce((s, v) => s + v, 0) / a.length).toFixed(2) : '—'
    console.log(`  ${bn}: ${g.map(a => `${av(a)}（${a.length}）`).join('／')}・絶対 ${av(ab)}・買えた ${n ? Math.round(f / n * 100) : 0}%`)
  }
}
// 12/18 本人の問い2（アステリア・オリバーが次の日も伸びた。小さい会社は次の日も伸びやすい？）：
// 寄指で買えた回の「その日の引け → 次の日の引け」（1306比%）を売買代金で分ける（持ち越した場合に上乗せになる分）
console.log('\n■■ 次の日（1日目の引け→2日目の引け、1306比%。前半／後半／直近（件数）・2日目に上がった割合）')
const bands2 = [['3億以上', 3e8, 1e99], ['1億〜3億', 1e8, 3e8], ['5,000万〜1億', 5e7, 1e8], ['1,000万〜5,000万', 1e7, 5e7]]
for (const kind of ['buyback', 'divup', 'revup']) {
  console.log(`■ ${kind}`)
  for (const [bn, lo, hi] of bands2) {
    const g = [[], [], []]; let up = 0, n = 0
    for (const e of ev) {
      if (e.kind !== kind) continue
      const st = stocks[e.code], t = st.turn[e.i]; if (!(t >= lo && t < hi)) continue
      const x = st.bars[e.i + 1], y = st.bars[e.i + 2]; if (!x || !y || x.o > e.limit || x.h === x.l) continue
      const k1 = bi.get(x.date), k2 = bi.get(y.date); if (k1 === undefined || k2 === undefined) continue
      const r = (y.c / x.c - 1) * 100 - (bench[k2].c / bench[k1].c - 1) * 100
      g[per(x.date)].push(r); n++; if (y.c > x.c) up++
    }
    const av = a => a.length ? (a.reduce((s, v) => s + v, 0) / a.length).toFixed(2) : '—'
    console.log(`  ${bn}: ${g.map(a => `${av(a)}（${a.length}）`).join('／')}・上がった ${n ? Math.round(up / n * 100) : 0}%`)
  }
}
