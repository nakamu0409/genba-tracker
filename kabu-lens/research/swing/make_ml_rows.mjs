// 12/25：企業の行動の1件ずつの「前の晩に分かる特徴」と翌日の寄り→引けを書き出す（study_ml_events.py が読む）
// 使い方：SMALL=1 SPDIV=1 KDAY=divup,buyback node --max-old-space-size=5000 make_ml_rows.mjs <出力.jsonl>
import { readFileSync, writeFileSync } from 'node:fs'
import { loadAll, mean } from './lib_signals.mjs'
const { stocks, bench, events } = loadAll({ withSwing: false, withSmall: !!process.env.SMALL, evMinTurn: 5e7, withOrders: true })
const J = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf-8')), D = J('../bb_detail.json'), DV = J('../div_detail.json')
const bi = new Map(bench.map((b, i) => [b.date, i])), nd = {}, out = []
for (const e of events) nd[e.date] = (nd[e.date] || 0) + 1
const KS = {}; for (const e of events) (KS[e.code + e.date] ||= new Set()).add(e.kind)
for (const e of events) {
  const B = stocks[e.code].bars, a = B[e.i], b = B[e.i + 1], j0 = bi.get(a.date); if (!b || b.h === b.l || a.c < 80 || !(j0 > 60)) continue
  const j = bi.get(b.date); if (!j) continue
  const w = B.slice(e.i - 19, e.i + 1), ma = n => mean(B.slice(e.i - n + 1, e.i + 1).map(x => x.c)), r = n => (a.c / B[e.i - n].c - 1) * 100, k = `${e.code}|${e.date}|${e.time}`, d = e.kind === 'buyback' ? D[k] : null
  const t20 = mean(w.map(x => x.c * x.v)), mk = n => (bench[j0].c / bench[j0 - n].c - 1) * 100, hi = Math.max(...B.slice(Math.max(0, e.i - 249), e.i + 1).map(x => x.h))
  const oc = (b.c / b.o - 1) * 100
  out.push({ code: e.code, date: e.date, buy: b.date, kind: (e.kday ? 'k_' : '') + e.kind, price: b.o, gap: (b.o / a.c - 1) * 100, lim: e.kind === 'buyback' ? 4 : e.kday ? 10 : 2, oc, ex: oc - (bench[j].c / bench[j].o - 1) * 100,
    score: e.kind === 'buyback' ? (e.score ?? 0) : null, pct: d?.pct ?? null, days: d?.days ?? null, up: DV[k]?.up_pct ?? null,
    r1: r(1), r5: r(5), r20: r(20), r60: r(60), dev25: (a.c / ma(25) - 1) * 100, fromHi: (a.c / hi - 1) * 100, vol: mean(w.map(x => (x.h / x.l - 1) * 100)), lt: Math.log(t20), vr: a.c * a.v / (t20 || 1), clv: a.h > a.l ? (a.c - a.l) / (a.h - a.l) : .5, lp: Math.log(a.c),
    hhmm: Number(e.time.slice(0, 2)) + Number(e.time.slice(3, 5)) / 60, dow: new Date(a.date).getUTCDay(), gapDays: (new Date(b.date) - new Date(a.date)) / 864e5, m1: mk(1), m5: mk(5), m20: mk(20), n: nd[e.date], multi: KS[e.code + e.date].size })
}
writeFileSync(process.argv[2], out.map(r => JSON.stringify(r)).join('\n')); console.error(out.length)
