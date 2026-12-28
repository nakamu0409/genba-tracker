// 12/24 本人の希望「いろんな観点を組み合わせて、内容から PTS でいくらまで買ってよいか。自社株買い以外も」のためのデータ（content_value.py が読む）
// 使い方: SPDIV=1 KDAY=buyback,divup,order,split node --max-old-space-size=9000 content_value_data.mjs > <一時ファイル>.jsonl
// 1行＝1件の発表。特徴は発表の夜に分かることだけ。g＝翌日の寄り、c＝翌日の引け、c5＝5日目の引け（どれも発表の日の終値から%）
// 株価は分割で直した値なので、配当の利回りは「そのあとの分割」を戻してから計算する（戻さないと、後で分割した＝上がった会社が分かってしまう）
import { readFileSync } from 'node:fs'
import { loadAll } from './lib_signals.mjs'
import { parseBuybackPdf, buybackPeriod, parseOrderPdf } from '../../../.claude/scripts/kabu-lens.mjs'
const J = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf-8'))
const { stocks, bench, events } = loadAll({ withSwing: false, withSmall: true, withOrders: true, evMinTurn: 5e7 })
const BB = J('../bb_detail.json'), BP = J('../buyback_pdfs.json'), DV = J('../div_detail.json'), SP = J('../split_detail.json'), OP = J('../order_pdfs.json'), K = J('../kessan.json')
const have = new Set(events.map(e => e.code + '|' + e.date))
for (const [code, l] of Object.entries(K)) {
  const st = stocks[code]; if (!st) continue
  for (const x of l) {
    const m = x.title.match(/今期.*?を([0-9.]+)(％|倍)上方修正/); if (!m) continue
    const [d, t] = x.t.split('T'), i = st.idx.get(d); if (t < '15:00' || i === undefined || i < 61 || st.turn[i] < 5e7 || have.has(code + '|' + d)) continue
    events.push({ code, i, date: d, time: t, kind: 'revup', rev: m[2] === '倍' ? (m[1] - 1) * 100 : +m[1], best: /最高益/.test(x.title) ? 1 : 0, revdiv: /増配|増額/.test(x.title) ? 1 : 0 }); have.add(code + '|' + d)
  }
}
const spl = {}; for (const [k, v] of Object.entries(SP)) { const [c, d] = k.split('|'); if (v.ratio > 1) (spl[c] ||= new Map()).set(d, v.ratio) }
const bi = new Map(bench.map((b, i) => [b.date, i])), same = new Map(); for (const e of events) { const k = e.code + '|' + e.date; (same.get(k) || same.set(k, new Set()).get(k)).add(e.kind) }
const ord = new Map(); for (const [k, v] of Object.entries(OP)) if (v.text) { const [c, d] = k.split('|'); ord.set(c + '|' + d, parseOrderPdf(v.text)) }
const past = new Map()
events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
const ret = (B, i, n) => (B[i].c / B[i - n].c - 1) * 100, lg = x => (x > 0 ? Math.log(x) : null)
for (const e of events) {
  const st = stocks[e.code], B = st.bars, i = e.i, a = B[i], b = B[i + 1], k = bi.get(a.date); if (!b || b.h === b.l || i < 61 || k === undefined || k < 60) continue
  const T = st.turn[i]; let m25 = 0, atr = 0, v20 = 0, hi = 0
  for (let j = i - 24; j <= i; j++) m25 += B[j].c / 25
  for (let j = i - 13; j <= i; j++) atr += (Math.max(B[j].h, B[j - 1].c) - Math.min(B[j].l, B[j - 1].c)) / 14
  for (let j = i - 20; j < i; j++) v20 += B[j].v / 20
  for (let j = Math.max(0, i - 245); j <= i; j++) hi = Math.max(hi, B[j].h)
  const r = { code: e.code, date: e.date, kind: e.kind, kday: e.kday ? 1 : 0, g: (b.o / a.c - 1) * 100, c: (b.c / a.c - 1) * 100, c5: B[i + 5] ? (B[i + 5].c / a.c - 1) * 100 : null, T,
    lturn: lg(T), r1: ret(B, i, 1), r5: ret(B, i, 5), r20: ret(B, i, 20), r60: ret(B, i, 60), dev25: (a.c / m25 - 1) * 100, atrp: atr / a.c * 100, volr: v20 > 0 ? Math.min(10, a.v / v20) : null, dhi: (a.c / hi - 1) * 100, early: e.time < '15:30' ? 1 : 0,
    tpx1: ret(bench, k, 1), tpx5: ret(bench, k, 5), tpx20: ret(bench, k, 20), multi: same.get(e.code + '|' + e.date).size }
  const pk = past.get(e.code) || []; r.pastn = pk.length; r.pastc = pk.length ? pk.slice(-5).reduce((s, x) => s + x, 0) / (Math.min(5, pk.length) + 2) : 0
  past.set(e.code, [...pk, Math.max(-10, Math.min(15, r.c))])
  if (e.kind === 'buyback') {
    const d = BB[`${e.code}|${e.date}|${e.time}`] || {}, tx = BP[`${e.code}|${e.date}`]?.text, x = tx ? parseBuybackPdf(tx) : {}, y = tx ? buybackPeriod(tx, e.date) : null
    if ((d.method || x.method) === 'ToSTNeT' || (tx && /取得(?:する|の|を行う)?期間.{0,60}?売出/.test(tx.normalize('NFKC').replace(/\s+/g, '')))) continue
    const am = x.amount_oku ?? d.amountOku, days = y?.n ?? d.days
    r.pct = d.pct ?? x.pct ?? null; r.lpct = lg(r.pct); if (am > 0) { r.ltot = lg(am * 1e8 / T); if (days > 1 && days <= 800) { r.ldays = lg(days); r.pace = am * 1e8 / Math.max(1, days * 245 / 365) / T * 100; r.lpace = lg(r.pace) } }
    r.ret = tx ? (/^(return|ma)$/.test(x.purpose || '') ? 1 : 0) : null; r.score = e.score; r.lag = y?.s ?? null
    r.rule = e.score + (r.pct >= 2 ? 1 : 0) >= 2 || (e.score >= 1 && r.ret === 1) ? 1 : 0
  } else if (e.kind === 'divup') {
    const d = DV[`${e.code}|${e.date}|${e.time}`] || {}; let f = 1; for (const [q, x] of spl[e.code] || []) if (q > e.date) f *= x
    if (d.now > 0 && d.prev > 0 && d.now > d.prev && d.now / d.prev < 6) { r.lup = lg(d.now / d.prev); const raw = a.c * f, yi = (d.now - d.prev) / raw * 100; if (yi < 5) { r.yinc = yi; r.yld = d.now / raw * 100 } }
    r.rule = 1
  } else if (e.kind === 'split') { const d = SP[`${e.code}|${e.date}|${e.time}`] || {}; r.lratio = lg(d.ratio); r.yutai = d.yutai ? 1 : 0; r.sdiv = d.div ? 1 : 0; r.rule = 1 }
  else if (e.kind === 'order') { const d = ord.get(e.code + '|' + e.date); if (d?.amount > 0) { r.loamt = lg(d.amount / T); if (d.ratio_direct ?? (d.sales > 0)) r.osales = lg(d.ratio_direct || d.amount / d.sales * 100) } r.rule = 1 }
  else { r.lrev = lg(e.rev); r.best = e.best; r.revdiv = e.revdiv; r.rule = e.rev >= 10 && e.rev < 20 ? 1 : 0 }
  console.log(JSON.stringify(r))
}
