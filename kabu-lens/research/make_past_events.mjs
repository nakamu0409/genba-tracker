// 12/25 会社カード用：会社ごとの過去の発表（自社株買い・増配・受注・分割）と、その後の値動き → past_events.json（記録帳に置く）
// 1件 = [発表日, 種類（同じ日の複数は文字を並べる）, 翌朝の寄り(終値比%), 寄り→引け%, 寄り→20日後の引け(1306比%)]。b 自社株買い／d 増配／k 決算と同じ日の増配／c 決算と同じ日の自社株買い／o 受注／s 株式分割
import { writeFileSync } from 'node:fs'
process.env.KDAY = 'divup,buyback'; process.env.SPDIV = '1'
const { loadAll } = await import('./swing/lib_signals.mjs')
const { stocks, bench, events } = loadAll({ withSwing: false, withSmall: true, evMinTurn: 0, withOrders: true }), bi = new Map(bench.map((b, i) => [b.date, i])), r1 = x => Math.round(x * 10) / 10
const out = {}; let n = 0, last = ''
for (const e of [...events].sort((a, b) => a.date.localeCompare(b.date))) { const B = stocks[e.code].bars, a = B[e.i], b = B[e.i + 1], w = B[e.i + 20]; if (!b || a.c < 80) continue
  const k = e.kday ? (e.kind === 'divup' ? 'k' : 'c') : { buyback: 'b', divup: 'd', order: 'o', split: 's' }[e.kind]; if (!k) continue; const L = out[e.code] ||= [], same = L.find(x => x[0] === e.date); if (same) { if (!same[1].includes(k)) same[1] += k; continue } // 同じ日の発表は1回と数える
  let cut = false; for (let m = e.i + 1; m <= e.i + 20 && B[m]; m++) { const y = B[m].c / B[m - 1].c; if (y < 0.6 || y > 1.7) cut = true } // 株式分割が直っていない所は20日後を出さない
  const j = bi.get(b.date), q = w && bi.get(w.date); L.push([e.date, k, r1((b.o / a.c - 1) * 100), r1((b.c / b.o - 1) * 100), !cut && j !== undefined && q !== undefined ? r1((w.c / b.o - bench[q].c / bench[j].o) * 100) : null]); n++; if (e.date > last) last = e.date }
writeFileSync(process.argv[2], JSON.stringify({ to: last, rows: out })); console.log(Object.keys(out).length, '社', n, '件', '〜' + last, out['8361'], out['7921'], out['5981'])
