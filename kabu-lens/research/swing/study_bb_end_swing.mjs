// 自社株買いの終了の発表のあとのスイング・企業の行動は弱いか（12/22。study_bb_after.mjs の続き）。1件ずつの平均（スイングは R、行動は寄り→引けの1306比%）
// 使い方: node --max-old-space-size=7000 kabu-lens/research/swing/study_bb_end_swing.mjs
import { readFileSync } from 'node:fs'
import { loadAll, mean, simulate, SPLIT_DATE } from './lib_signals.mjs'
const D = loadAll({ avoidChase: false }), { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const ir = JSON.parse(readFileSync(new URL('../irevents.json', import.meta.url), 'utf-8'))
const bad = /(公開買付|ToSTNeT|ＴｏＳＴＮｅＴ|立会外|訂正|消却|処分)/
const E = {}
for (const [c, l] of Object.entries(ir)) if (Array.isArray(l)) for (const r of l) { const t = r.title || ''; if (/自己株式/.test(t) && /取得/.test(t) && !bad.test(t)) { if (/(結果|終了|完了)/.test(t)) (E[c] ||= []).push([r.date, 'end']); else if (/(取得状況|途中経過)/.test(t)) (E[c] ||= []).push([r.date, 'mid']) } }
const last = (c, d, k) => { let b = null; for (const [x, y] of E[c] || []) if (y === k && x <= d && (!b || x > b)) b = x; return b ? (new Date(d) - new Date(b)) / 864e5 : 1e9 }
const per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2)
const S = []
for (const s of D.swing) {
  const B = stocks[s.code].bars, b = B[s.i]; if (!b || b.c >= 1400) continue
  const av = mean(B.slice(Math.max(0, s.i - 19), s.i + 1).map(x => x.v)); if (b.v >= av * 1.5) continue
  const t = simulate(B, s.i, s.stop, { rMult: 3, maxDays: 40, gapMax: 2 }); if (!t) continue
  S.push({ p: per(b.date), v: t.r, end: last(s.code, b.date, 'end'), mid: last(s.code, b.date, 'mid') })
}
const f = a => [0, 1, 2].map(p => { const b = a.filter(x => x.p === p).map(x => x.v); return b.length ? `${mean(b) >= 0 ? '+' : ''}${mean(b).toFixed(3)}(${b.length})` : '-' }).join('／')
console.log('スイング 全部', f(S))
for (const n of [10, 20, 40, 60]) console.log(` 終了から${n}日以内`, f(S.filter(x => x.end <= n)), ' それ以外', f(S.filter(x => x.end > n)))
console.log(' 買い付け中（途中経過35日以内・終了なし）', f(S.filter(x => x.mid <= 35 && x.end > x.mid)))
console.log('行動の形', JSON.stringify(D.events[0]).slice(0, 200))
const V = []
for (const s of D.events) {
  const B = stocks[s.code]?.bars; const i = s.i ?? B?.findIndex(b => b.date === s.date); const x = B?.[i + 1]; if (!x) continue
  const y = bench[bi.get(x.date)]; if (!y) continue
  V.push({ p: per(x.date), v: (x.c / x.o - y.c / y.o) * 100, k: s.kind, end: last(s.code, B[i].date, 'end') })
}
for (const k of [...new Set(V.map(x => x.k))]) { const a = V.filter(x => x.k === k); console.log(k, '終了60日以内', f(a.filter(x => x.end <= 60)), ' それ以外', f(a.filter(x => x.end > 60))) }
