// 12/25 本人「トレンド相場を買うっていうのはどうなの」：上昇トレンドの株を翌日の寄りで買い、N日後の引けで売る（1306 比は「全体比」。t は月ごとの平均で数える）
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const { stocks, bench, regime } = loadAll({ withSwing: false }), bi = new Map(bench.map((b, i) => [b.date, i]))
const pr = d => d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2, H = [1, 5, 20, 60], G = {}
const add = (n, r) => (G[n] ||= []).push(r)
for (const s of Object.values(stocks)) { const B = s.bars, C = B.map(b => b.c), P = [0]; for (const c of C) P.push(P.at(-1) + c); const ma = (i, n) => (P[i + 1] - P[i + 1 - n]) / n
  for (let i = 251; i < B.length - 61; i++) { if (s.turn[i] < 1e8 || C[i] < 80) continue; const j = bi.get(B[i + 1].date); if (j === undefined) continue
    const m25 = ma(i, 25), m75 = ma(i, 75), m200 = ma(i, 200), up = C[i] > m25 && m25 > m75 && m75 > m200, on = regime.get(B[i].date)?.above75, y = C[i] / C[i - 120] - 1
    let hi = true; for (let k = i - 250; k < i; k++) if (C[k] >= C[i]) { hi = false; break }
    const any = i % 5 === 0; if (!any && !hi) continue
    const o = B[i + 1].o, bo = bench[j].o, r = { d: B[i].date, p: pr(B[i].date) }
    for (const n of H) { const e = B[i + n], k = bi.get(e.date); r[n] = (e.c / o - 1) * 100; r['x' + n] = k === undefined ? NaN : r[n] - (bench[k].c / bo - 1) * 100 }
    if (Number.isNaN(r.x60 + r.x20 + r.x5 + r.x1)) continue
    if (up || hi) { let q = i + 60; for (let k = i + 1; k < i + 60; k++) if (C[k] < ma(k, 25)) { q = k + 1; break } const e = B[q], k = bi.get(e.date), px = q === i + 60 ? e.c : e.o; r.tr = (px / o - 1) * 100; r.xtr = k === undefined ? 0 : r.tr - ((q === i + 60 ? bench[k].c : bench[k].o) / bo - 1) * 100; r.td = q - i }
    if (any) { add('全部の株（比べる相手）', r); if (up) { add('上昇トレンド（25>75>200日線）', r); add(on ? '上昇トレンド＋相場も上向き' : '上昇トレンド＋相場は下向き', r); if (C[i] / m25 < 1.03) add('上昇トレンドの押し目（25日線の+3%以内）', r); if (y > .5) add('上昇トレンド＋半年で+50%以上', r) } else if (C[i] < m25 && m25 < m75 && m75 < m200) add('下降トレンド', r) }
    if (hi) add('1年の新高値', r) } }
const T = (r, k) => { const M = {}; for (const x of r) (M[x.d.slice(0, 7)] ||= []).push(x[k]); const v = Object.values(M).map(mean), m = mean(v); return m / Math.sqrt(mean(v.map(x => (x - m) ** 2)) / v.length) }
for (const [n, r] of Object.entries(G)) { console.log('\n' + n, r.length); for (const k of [...H, ...(r[0].tr !== undefined ? ['tr'] : [])]) console.log('  ', k === 'tr' ? '25日線割れで売り(平均' + Math.round(mean(r.map(x => x.td))) + '日)' : k + '日', '平均', fmt(mean(r.map(x => x[k]))), '勝ち', Math.round(r.filter(x => x[k] > 0).length / r.length * 100) + '%', '全体比', fmt(mean(r.map(x => x['x' + k]))), [0, 1, 2].map(p => fmt(mean(r.filter(x => x.p === p).map(x => x['x' + k])))).join('／'), 't', T(r, 'x' + k).toFixed(1)) }
