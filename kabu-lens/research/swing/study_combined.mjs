// 統合版の口座：検証で「使える」となった形を全部、同じ資金で同時に動かす（2026-11-20 本人の希望）
// 使い方: node --max-old-space-size=7000 kabu-lens/research/swing/study_combined.mjs
// study_portfolio.mjs の「全部入りの口座」（企業の行動・急騰の押し目・スイング）に、次を1つずつ足して比べる：
//  ・avoid：スイングの候補から「7日続けて上げた」「25日線から+25%以上」「前の日に+15%以上で高値引け」を外す
//  ・swingR：スイングの目標を 3R → 5R
//  ・usBear：米国の下げ相場（S&P500 が20日で −5% 以下）の日は、新しいスイングを1件まで
//  ・crash：急落の反発（5日で −15% 以下・10日ぶり・300円以上 → 翌日の寄りで買い5日目の引け。−20%の非常用の損切り。資金の10%。1日2件。1,500円以上を先に）
//  ・tsurare：つられ下げ（TOPIX の窓 −2.5% 以下の日に、窓 −5% 以下・300円以上の株をその日の寄りで。5日。同じく10%・2件）
//  ・etf：TOPIX 連動ETF が1日で −3% 以下 → 翌日の寄りで ETF を資金の20%、20日
// 期間：10年・前半（〜2021-11-18）・後半（2021-11-19〜2025-11-13）・最後の確認（2025-11-14〜）
import { readFileSync, writeFileSync } from 'node:fs'
import { loadAll, SLIP, mean, fmt, simulate } from './lib_signals.mjs'

const D = loadAll({ withOrders: !!process.env.ORDERS })
const { stocks, bench } = D
// 信用倍率（supply_margin.json）：銘柄ごとに「その日に分かっている信用倍率」を引く（売り残0は null）。使う時だけ読む
let MARGIN = null
const marginAt = (code, date) => {
  if (!MARGIN) {
    MARGIN = {}
    const raw = JSON.parse(readFileSync(new URL('../supply_margin.json', import.meta.url), 'utf-8'))
    const bd = bench.map(b => b.date)
    const shift = (dt, n) => { const k = bd.findIndex(x => x >= dt); return k < 0 || k + n >= bd.length ? '9999' : bd[k + n] }
    for (const [c, rows] of Object.entries(raw)) MARGIN[c] = rows.map(([dt, , sell, buy]) => ({ k: shift(dt, 3), r: sell > 0 ? buy / sell : null })).sort((a, b) => (a.k < b.k ? -1 : 1))
  }
  const arr = MARGIN[code]; if (!arr) return null
  let lo = 0, hi = arr.length - 1, ans = null
  while (lo <= hi) { const m = (lo + hi) >> 1; if (arr[m].k <= date) { ans = arr[m].r; lo = m + 1 } else hi = m - 1 }
  return ans
}
// buyChg（12/18）：その日に分かっている買い残の、4週前からの増減%（無ければ null）
let BUYM = null
const buyChg = (code, date) => {
  if (!BUYM) {
    BUYM = {}
    const raw = JSON.parse(readFileSync(new URL('../supply_margin.json', import.meta.url), 'utf-8'))
    const bd = bench.map(b => b.date)
    const shift = (dt, n) => { const k = bd.findIndex(x => x >= dt); return k < 0 || k + n >= bd.length ? '9999' : bd[k + n] }
    for (const [c, rows] of Object.entries(raw)) BUYM[c] = rows.map(([dt, , , buy]) => ({ k: shift(dt, 3), buy })).sort((a, b) => (a.k < b.k ? -1 : 1))
  }
  const a = BUYM[code]; if (!a) return null
  let j = -1; for (let q = 0; q < a.length; q++) { if (a[q].k <= date) j = q; else break }
  return j >= 4 && a[j - 4].buy > 0 ? (a[j].buy / a[j - 4].buy - 1) * 100 : null
}
// 機関の空売り残高（supply_short.json）：銘柄ごとに「その日に分かっている合計%」を引く。使う時だけ読む
let SHORT = null
const shortAt = (code, date) => {
  if (!SHORT) {
    SHORT = {}
    const raw = JSON.parse(readFileSync(new URL('../supply_short.json', import.meta.url), 'utf-8'))
    const bd = bench.map(b => b.date)
    const shift = (dt, n) => { const k = bd.findIndex(x => x >= dt); return k < 0 || k + n >= bd.length ? '9999' : bd[k + n] }
    for (const [c, rows] of Object.entries(raw)) {
      const cur = new Map(); const out = []
      for (const [dt, who, pct] of rows.slice().sort((a, b) => (a[0] < b[0] ? -1 : 1))) { cur.set(who, pct ?? 0); out.push({ k: shift(dt, 2), tot: [...cur.values()].reduce((a, b) => a + b, 0) }) }
      out.sort((a, b) => (a.k < b.k ? -1 : 1)); SHORT[c] = out
    }
  }
  const arr = SHORT[code]; if (!arr) return 0
  let lo = 0, hi = arr.length - 1, ans = 0
  while (lo <= hi) { const m = (lo + hi) >> 1; if (arr[m].k <= date) { ans = arr[m].tot; lo = m + 1 } else hi = m - 1 }
  return ans
}
const dates = bench.map(b => b.date).filter(d => d >= '2017-01-04')
const prevOf = new Map()
for (let i = 1; i < bench.length; i++) prevOf.set(bench[i].date, bench[i - 1].date)
const bi = new Map(bench.map((b, i) => [b.date, i]))
const byDate = arr => {
  const m = new Map()
  for (const x of arr) {
    if (!m.has(x.date)) m.set(x.date, [])
    m.get(x.date).push(x)
  }
  return m
}
// SMALL=1：売買代金の小さい会社（3,000万〜1億円）の企業の行動も読む。使うかどうかは cfg.smallMin（この売買代金以上）・cfg.smallKinds（['divup'] など）
if (process.env.SMALL) {
  const D2 = loadAll({ withSwing: false, withSmall: true, evMinTurn: Number(process.env.SMALL_FLOOR) || 3e7, withOrders: !!process.env.ORDERS }) // SMALL_FLOOR（12/18）：読む下限を変える
  for (const [c, st] of Object.entries(D2.stocks)) if (!stocks[c]) stocks[c] = st
  for (const e of D2.events) if (D2.stocks[e.code].turn[e.i] < 1e8) D.events.push({ ...e, small: true })
}
// REVUP=1（12/2 本人の希望）：株探の見出し（../kessan.json・2年分）の「今期◯◯を N％上方修正」を企業の行動（kind: 'revup'、寄指×1.02、その日の引けで売る）として足す。
//  15:00以降の発表だけ。同じ日に自社株買い・増配などがある会社は足さない。使うかは cfg.revup（true）と cfg.revMin・revMax（％）
if (process.env.REVUP) {
  const K = JSON.parse(readFileSync(new URL('../kessan.json', import.meta.url), 'utf-8'))
  const have = new Set(D.events.map(e => e.code + '|' + e.date))
  for (const [code, l] of Object.entries(K)) {
    const st = stocks[code]; if (!st) continue
    const idx = new Map(st.bars.map((b, i) => [b.date, i]))
    for (const x of l) {
      const m = x.title.match(/今期.*?を([0-9.]+)(％|倍)上方修正/); if (!m) continue
      const [d, t] = x.t.split('T'); if (t < '15:00' || have.has(code + '|' + d)) continue
      const i = idx.get(d); if (i === undefined) continue
      const pct = m[2] === '倍' ? (Number(m[1]) - 1) * 100 : Number(m[1])
      D.events.push({ code, i, date: d, time: t, kind: 'revup', revPct: pct, close: st.bars[i].c, limit: st.bars[i].c * 1.02, score: null })
      have.add(code + '|' + d)
    }
  }
}
// MSALES=<study_monthly_sales.mjs の OUT で書いた JSON>（12/22）：月次の売上が急に強くなった会社を企業の行動（kind: 'msales'、寄指×1.02、その日の引けで売る）として足す。使うかは cfg.msales（true）
if (process.env.MSALES) {
  const have = new Set(D.events.map(e => e.code + '|' + e.date))
  for (const x of JSON.parse(readFileSync(process.env.MSALES, 'utf-8'))) {
    const st = stocks[x.code], i = st ? st.bars.findIndex(b => b.date === x.date) : -1; if (i < 0 || have.has(x.code + '|' + x.date)) continue
    D.events.push({ code: x.code, i, date: x.date, time: '15:30', kind: 'msales', close: st.bars[i].c, limit: st.bars[i].c * 1.02, score: null })
  }
}
// evAmSell（12/18 本人の問い：ノリタケ。自社株買い・増配を前場の引け 11:30 で売る）：'all'＝いつも／'dip'＝11:30 に始値から evAmDip%（既定 −2）以下なら。
//   60分足（../day/hour.json、2023-11-20〜）がある日だけ。無い日は今までどおり大引け
let HOUR = null
const amPx = (code, d, m = 660) => { if (!HOUR) { try { HOUR = JSON.parse(readFileSync(new URL('../day/hour.json', import.meta.url), 'utf-8')) } catch { HOUR = {} } } const H = HOUR[code]?.[d]; if (!H || H.length < 5) return null; let p = null; for (const b of H) if (b[0] <= m) p = b[4]; return p } // evAmMin（12/18）：何時の値段で見るか（540＝10:00〈最初の1時間足の終わり〉、660＝11:30）
const EV = byDate(D.events)
const SU = byDate(D.surge)
const SW = byDate(D.swing)
// swPause（12/14 本人の問い：スイングが効かない時期は休む）：スイングの合図全体を今の決まり（3R・40日・窓+2%以内）で回し、
//   決着した日が今日より前のものの、直近 days 日（暦日）の平均R が th 以下なら、その日はスイングを買わない（minN 回より少なければ判定しない）
//   mode: 'mkt' なら合図の成績ではなく、前の営業日に 1306 が75日線より下ならスイングを買わない（比べるため）
const SWDONE = (() => {
  const a = []
  for (const s of D.swing) { const B = stocks[s.code].bars; const t = simulate(B, s.i, s.stop, { rMult: 3, maxDays: 40, gapMax: 2 }); if (t) a.push([B[t.x].date, t.r]) }
  a.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0))
  const ds = a.map(x => x[0]), cs = [0]
  for (const x of a) cs.push(cs[cs.length - 1] + x[1])
  return { ds, cs }
})()
const lowerB = (arr, v) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < v) lo = m + 1; else hi = m } return lo }
const pauseMemo = new Map()
function swPaused(P, d) {
  const Q = P.swPause
  if (Q.mode === 'mkt') { const g = D.regime.get(prevOf.get(d)); return !!g && !g.above75 }
  const key = Q.days + '|' + d
  let m = pauseMemo.get(key)
  if (m === undefined) {
    const from = new Date(new Date(d) - Q.days * 864e5).toISOString().slice(0, 10)
    const i0 = lowerB(SWDONE.ds, from), i1 = lowerB(SWDONE.ds, d), n = i1 - i0
    m = { n, r: n ? (SWDONE.cs[i1] - SWDONE.cs[i0]) / n : 0 }
    pauseMemo.set(key, m)
  }
  return m.n >= (Q.minN ?? 100) && m.r <= Q.th
}
// 業種（J-Quants の17業種。2024-08 時点の区分を全期間に当てる）
const SEC = (() => {
  try {
    const m = JSON.parse(readFileSync(new URL('../jq_master.json', import.meta.url), 'utf-8'))
    const l = Array.isArray(m) ? m : Object.values(m).flat()
    return new Map(l.filter(x => x?.Code).map(x => [x.Code.slice(0, 4), x.S17]))
  } catch { return new Map() }
})()
// 同じ株に10営業日以内に続いて出た候補の何回目か（study_swing_repeat.mjs と同じ数え方）
const STREAK = new Map()
{
  const bc = {}
  for (const s of D.swing) (bc[s.code] ||= []).push(s)
  for (const l of Object.values(bc)) {
    l.sort((a, b) => a.i - b.i)
    let k = 0
    let pv = null
    for (const s of l) {
      k = pv && s.i - pv.i <= 10 ? k + 1 : 1
      STREAK.set(s.code + ':' + s.i, k)
      pv = s
    }
  }
}
const MAS = {}
for (const n of [75, 100, 200]) {
  const m = (MAS[n] = new Map())
  let sm = 0
  for (let i = 0; i < bench.length; i++) {
    sm += bench[i].c
    if (i >= n) sm -= bench[i - n].c
    if (i >= n - 1) m.set(bench[i].date, sm / n)
  }
}
const belowMA = (d, n = 200) => { const k = bi.get(d); return k !== undefined && MAS[n].has(d) && bench[k].c < MAS[n].get(d) }
// 決算の反応の日（irhist_all.json。15:00 以降は翌営業日）。earnFirst のときだけ読む
let _REACT = null
const REACT = () => {
  if (_REACT) return _REACT
  _REACT = {}
  const ir = JSON.parse(readFileSync(new URL('../irhist_all.json', import.meta.url), 'utf-8'))
  for (const [code, l] of Object.entries(ir)) { const st = stocks[code]; if (!st || !Array.isArray(l)) continue; const set = new Set(); for (const k of l) { if (!k?.date || !/決算短信/.test(k.title || '')) continue; let i = st.idx.get(k.date); if (i === undefined) continue; if ((k.time || '15:00') >= '15:00') i++; set.add(i) } _REACT[code] = set }
  return _REACT
}
// PBR（J-Quants の決算のまとめ。合図の日より前に開示された BPS）
const BPS = (() => {
  if (!process.env.PBR) return null
  const f = JSON.parse(readFileSync(new URL('../jq_fins.json', import.meta.url), 'utf-8'))
  const m = {}
  for (const l of Object.values(f)) for (const r of l) if (r.BPS !== '' && r.BPS !== null && Number.isFinite(+r.BPS)) (m[r.Code.slice(0, 4)] ||= []).push([r.DiscDate, +r.BPS])
  for (const l of Object.values(m)) l.sort((a, b) => a[0].localeCompare(b[0]))
  return m
})()
const pbrOf = s => {
  const l = BPS?.[s.code]
  if (!l) return null
  let b = null
  for (const [d, v] of l) { if (d >= s.date) break; b = v }
  return b > 0 ? stocks[s.code].bars[s.i].c / b : null
}
// VIX：日本の日 d には、d より前の日付（米国時間）の最後の終値を使う
const VIXOF = (() => {
  try {
    const r = JSON.parse(readFileSync(new URL('../world/VIX.json', import.meta.url), 'utf-8')).chart.result[0]
    const q = r.indicators.quote[0]
    const v = r.timestamp.map((t, i) => [new Date((t - 5 * 3600) * 1000).toISOString().slice(0, 10), q.close[i]]).filter(x => x[1] > 0)
    const m = new Map()
    let j = -1
    for (const b of bench) {
      while (j + 1 < v.length && v[j + 1][0] < b.date) j++
      if (j >= 0) m.set(b.date, v[j][1])
    }
    return m
  } catch { return new Map() }
})()
const EVBY = {}
for (const e of D.events) if (e.kind !== 'split') (EVBY[e.code] ||= []).push(e.i)
const recentEv = s => (EVBY[s.code] || []).some(i => i <= s.i && i >= s.i - 20)
const streakOf = s => STREAK.get(s.code + ':' + s.i) || 1
// 避ける形を外す前の候補（本番の analyze は 11/20 から外しているので、比べるために外さない候補も作る）
const SW_OFF = process.env.PAIRED ? byDate(loadAll({ avoidChase: false }).swing) : SW
// 自社株買いの取得の割合（開示 PDF。research/bb_detail.json。無ければ割合なし）。bbSizeRule：割合2%以上を良い条件の1つに数え、2つ以上だけ買う（11/21 本人と決定）
let BBD = {}
try {
  BBD = JSON.parse(readFileSync(new URL('../bb_detail.json', import.meta.url), 'utf-8'))
} catch {
  BBD = {}
}
// WAKU=1：題名の違う自社株買い（lib_signals の ev.waku）の割合・日数も BBD に入れる（割合2%以上を良い条件に数える・小さい会社の大きい自社株買いの判定にも使う）
for (const e of D.events) if (e.waku) BBD[`${e.code}|${e.date}|${e.time}`] = { pct: e.waku.pct, days: e.waku.days, method: e.waku.method }
// bbDip（12/18 本人の問い・study_bb_dipswing.mjs）：小さい会社の大きい自社株買い（取得の割合2%以上・20日売買代金3億円未満）を発表した会社が、
//   発表のあとの高値から bbDipX%（既定12）下げた最初の日（発表の2日後〜取得期間の中・最大 bbDipW 営業日、既定60）の次の寄りで、資産の bbDipPct%（既定10）を買い、bbDipDays 日（既定20）後の引けで売る。bbDipSL＝損切り%（0＝なし）
const BBDIPM = new Map()
const bbDipSig = (X, W) => {
  const key = X + '|' + W
  if (BBDIPM.has(key)) return BBDIPM.get(key)
  const m = new Map()
  for (const e of D.events) {
    if (e.kind !== 'buyback') continue
    const det = BBD[`${e.code}|${e.date}|${e.time}`]
    const st = stocks[e.code]
    if (!st || (det?.pct ?? 0) < 2 || !(st.turn[e.i] < 3e8)) continue
    const B = st.bars
    const pdays = det?.days ? Math.round(det.days * 0.68) : 60
    const end = Math.min(e.i + Math.min(W, pdays), B.length - 2)
    let hi = B[e.i].c
    for (let t = e.i + 1; t <= end; t++) {
      if (B[t].h > hi) hi = B[t].h
      if (t < e.i + 2 || B[t].c > hi * (1 - X / 100)) continue
      const a = m.get(B[t].date) || []
      a.push({ code: e.code, turn: st.turn[t] })
      m.set(B[t].date, a)
      break
    }
  }
  BBDIPM.set(key, m)
  return m
}
// 12/2：同じ日（前後1日）に株式の売出しを出した会社（irevents の題名）。noOffering で企業の行動から外す（本番の eventExtraSkip と同じ考え）
const OFFER = (() => { const m = {}; for (const f of ['irevents.json', 'irevents_more.json', 'irevents2.json']) { try { const e = JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf-8')); for (const [c, rows] of Object.entries(e)) for (const r of rows || []) if (/売出し|売出に関する|株式売出|募集/.test(r.title || '') && !/(訂正|結果|中止|価格|条件決定|新株予約権|立会外分売)/.test(r.title)) (m[c] ||= []).push(r.date) } catch {} } return m })()
const offeringNear = (c, d) => (OFFER[c] || []).some(x => Math.abs(new Date(x) - new Date(d)) <= 864e5)
// bbShortAdd（12/14 本人の問い：ティラドの取得期間が短いのは良いか。study_bb_size：3か月以内は直近 +1.38%、6か月超は3つの期間とも一番弱い）：取得期間が bbShortAdd 日以内なら良い条件を1つ足す
let BB_SHORT = 0
let BB_PACE = 0 // bbPaceAdd（12/24）：会社の1日の買いがこの%以上なら良い条件を1つ足す
// bbLagAdd / bbLagCut（12/22 study_bb_startlag.py）：取得の始まりが発表から何日先か（buyback_pdfs.json の本文）。bbLagAdd 日以内なら良い条件に1つ足す。bbLagCut 日以上先なら買わない
let BB_LAG = 0, BB_LAGCUT = 0
const BBLAG = {}
try {
  const J = JSON.parse(readFileSync(new URL('../buyback_pdfs.json', import.meta.url), 'utf-8'))
  const zz = t => t.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\s+/g, '')
  for (const [k, v] of Object.entries(J)) {
    if (!v?.text) continue
    const m = zz(v.text).match(/取得(?:期間|する期間)[^0-9]*?(20\d\d)年(\d{1,2})月(\d{1,2})日/)
    if (!m) continue
    const d = k.split('|')[1]
    const lag = Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.parse(d + 'T00:00:00Z')) / 864e5)
    if (lag >= -5 && lag < 800) BBLAG[k] = lag
  }
} catch {}
const lagOf = e => BBLAG[`${e.code}|${e.date}`] ?? (e.waku?.lag ?? null)
const bbScore = e => (BB_LAGCUT && (lagOf(e) ?? -1) >= BB_LAGCUT ? -9 : 0) + (BB_LAG && lagOf(e) !== null && lagOf(e) <= BB_LAG ? 1 : 0) + (e.score ?? 0) + ((BBD[`${e.code}|${e.date}|${e.time}`]?.pct ?? 0) >= 2 ? 1 : 0) + (BB_SHORT && (BBD[`${e.code}|${e.date}|${e.time}`]?.days ?? 999) <= BB_SHORT ? 1 : 0) + (BB_PACE && (PACE(e) ?? -1) >= BB_PACE ? 1 : 0)
// bbPurpose（11/27 本人の希望：取得の割合の2%より目的が大事）：自社株買いの PDF（../buyback_pdfs.json）の目的が 株主還元か M&A で、良い条件（e.score、割合を含まない）が1つ以上のものだけ買う（bbSizeRule の代わり）
let BBP = {}
try { const { buybackPurpose } = await import('../../../.claude/scripts/kabu-lens.mjs'); const J = JSON.parse(readFileSync(new URL('../buyback_pdfs.json', import.meta.url), 'utf-8')); for (const [k, v] of Object.entries(J)) if (v.text) BBP[k] = buybackPurpose(v.text) } catch { BBP = {} }
// bbC（12/9 本人の問い：C の自社株買いを考えると勝率は上がるか）：C＝取得の割合10%以上か、総額が20日平均の売買代金より小さい。'skip'＝買わない／'half'＝株数を半分
const BBAMT = {}
try { const { parseBuybackPdf } = await import('../../../.claude/scripts/kabu-lens.mjs'); const J = JSON.parse(readFileSync(new URL('../buyback_pdfs.json', import.meta.url), 'utf-8')); for (const [k, v] of Object.entries(J)) if (v.text) { const pb = parseBuybackPdf(v.text); BBAMT[k] = { amt: pb.amount_oku, pct: pb.pct } } } catch {}
// WAKU=1 の回は目的・総額を waku_pdfs.json から入れる（12/22 夜：これが抜けていて、目的が株主還元でも良い条件に数えていなかった）
if (process.env.WAKU) {
  const { buybackPurpose, parseBuybackPdf } = await import('../../../.claude/scripts/kabu-lens.mjs')
  const J = JSON.parse(readFileSync(new URL('../waku_pdfs.json', import.meta.url), 'utf-8'))
  let n = 0
  for (const e of D.events) {
    const k = `${e.code}|${e.date}`
    if (!e.waku || !J[k]?.text) continue
    const pb = parseBuybackPdf(J[k].text)
    BBP[k] = buybackPurpose(J[k].text)
    BBAMT[k] = { amt: pb.amount_oku, pct: pb.pct }
    n++
  }
  console.error('WAKU の回', n, '目的が還元・M&A', D.events.filter(e => e.waku && ['return', 'ma'].includes(BBP[`${e.code}|${e.date}`])).length)
}
let KES = null
const kdayTone = (code, date) => { KES ||= JSON.parse(readFileSync(new URL('../kessan.json', import.meta.url), 'utf-8')); const t = (KES[code] || []).filter(x => x.t.slice(0, 10) === date).map(x => x.title).join(' '); if (!t) return null; const g = (t.match(/上方修正|上振れ|増益|最高益|黒字浮上|黒字転換/g) || []).length, b = (t.match(/下方修正|下振れ|減益|赤字|減収/g) || []).length; return g > b ? 'good' : b > g ? 'bad' : 'mixed' }
const isBbC = e => { if (e.kind !== 'buyback') return false; const a = BBAMT[`${e.code}|${e.date}`]; const pct = BBD[`${e.code}|${e.date}|${e.time}`]?.pct ?? a?.pct ?? 0; const turn = stocks[e.code]?.turn[e.i]; return pct >= 10 || (a?.amt > 0 && turn > 0 && a.amt * 1e8 < turn) }
// orderNoMonthly（11/28）：受注の開示のうち「月次の受注実績」（毎月の定例の報告）の日は買わない
const ORDM = new Set()
try { const J = JSON.parse(readFileSync(new URL('../irevents_more.json', import.meta.url), 'utf-8')); for (const [c, l] of Object.entries(J)) for (const r of l || []) if (/受注/.test(r.title) && /(月次|月度|受注実績|受注高|受注状況|受注残)/.test(r.title)) ORDM.add(`${c}|${r.date}`) } catch {}
// orderNoRegular（12/10 本人の問い：毎月決まって出す会社の月次の受注）：前の365日に月次の受注を6回以上出している会社（毎月の定例）の月次の受注は買わない（その時点で分かる数え方）
const ORDREG = new Set()
try { const J = JSON.parse(readFileSync(new URL('../irevents_more.json', import.meta.url), 'utf-8')); for (const [c, l] of Object.entries(J)) { const ds = [...new Set((l || []).filter(r => /受注/.test(r.title) && /(月次|月度|受注実績|受注高|受注状況|受注残)/.test(r.title)).map(r => r.date))].sort(); for (const d of ds) { const from = new Date(new Date(d) - 365 * 864e5).toISOString().slice(0, 10); if (ds.filter(x => x < d && x >= from).length >= 6) ORDREG.add(`${c}|${d}`) } } } catch {}
// divStrict（11/28 study_divup_kind.mjs）：増配は「記念・特別配当」か「累進・方針も一緒」か「週末をはさむ日」だけ買う（平日の普通の増配は、1回あたり +0.17／+0.08／−0.00% と弱い）
const DIVT = {}
for (const f of ['../irevents.json', '../irevents2.json']) { try { for (const [c, l] of Object.entries(JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf-8')))) for (const r of l || []) DIVT[`${c}|${r.date}`] = (DIVT[`${c}|${r.date}`] || '') + ' ' + r.title } catch {} }
const bbPurposeOk = e => { const pu = BBP[`${e.code}|${e.date}`]; return (pu === 'return' || pu === 'ma') && (e.score ?? 0) >= 1 }
// order（受注。ORDERS=1 のときだけ読まれる。11/25 試算）は増配の次。cfg.orders が無ければ外す
const vol20 = e => { const B = stocks[e.code].bars; let q = 0; for (let k = e.i - 19; k <= e.i; k++) q += (B[k].c / B[k - 1].c - 1) ** 2; return Math.max(0.1, Math.sqrt(q / 20) * 100) }
let PACE = () => null
try {
  const { buybackPeriod, buybackPace, parseBuybackPdf } = await import('../../../.claude/scripts/kabu-lens.mjs'), J = JSON.parse(readFileSync(new URL('../buyback_pdfs.json', import.meta.url), 'utf-8')), M = new Map()
  PACE = e => {
    if (e.kind !== 'buyback') return null
    const k = `${e.code}|${e.date}`
    if (!M.has(k)) { const d = BBD[`${k}|${e.time}`], t = J[k]?.text; M.set(k, buybackPace((t && parseBuybackPdf(t).amount_oku) || d?.amountOku, (t && buybackPeriod(t, e.date)?.n) || d?.days, stocks[e.code].turn[e.i])) }
    return M.get(k)
  }
} catch { /* 開示の本文が無い所では使わない */ }
// MLP=<study_ml_events.py の書き出し>（12/25）：AIの点数（その日までの中の順位0〜1）。mlCut 未満は金額を mlLow 倍（0＝買わない）、mlOrder は点数の高い順（'same'＝今の並びの中で下の2割だけ後ろへ）
const MLP = process.env.MLP ? JSON.parse(readFileSync(process.env.MLP, 'utf-8')) : {}
const mlOf = e => MLP[`${e.code}|${e.date}|${e.kday ? 'k_' : ''}${e.kind}`] ?? null
// divCond（12/25）：ふつうの増配（決算と別の日）の金額を、前の晩に分かる形で変える。{ devMax: 0（25日線からの%がこれ未満なら満額）, r20Max: 10（20日の騰落がこれ未満なら満額）, else: 当てはまらないときの倍 }
const kMul = (e, P) => {
  const m = P.kindMul?.[e.kday ? 'kday_' + e.kind : e.kind] ?? 1, q = P.divCond
  if (P.mlCut && (mlOf(e) ?? 1) < P.mlCut) return m * (P.mlLow ?? 0)
  if (!q || e.kind !== 'divup' || e.kday) return m
  const B = stocks[e.code].bars, c = B[e.i].c, ma = B.slice(e.i - 24, e.i + 1).reduce((t, x) => t + x.c, 0) / 25
  return m * ((q.devMax === undefined || (c / ma - 1) * 100 < q.devMax) && (q.r20Max === undefined || (c / B[e.i - 20].c - 1) * 100 < q.r20Max) ? 1 : q.else ?? 0)
}
const evRank = e => (e.kind === 'split' ? 0 : e.kind === 'buyback' && e.score >= 2 ? 1 : e.kind === 'divup' ? 2 : e.kind === 'order' ? 2.5 : e.kind === 'revup' ? 2.7 : e.kind === 'msales' ? 2.8 : e.kind === 'buyback' && e.score === 1 ? 3 : 9)
// 米国の下げ相場
const gs = JSON.parse(readFileSync(new URL('../world/GSPC.json', import.meta.url), 'utf-8')).chart.result[0]
const spx = gs.timestamp.map((t, i) => ({ date: new Date((t - 5 * 3600) * 1000).toISOString().slice(0, 10), c: gs.indicators.quote[0].close[i] })).filter(x => x.c != null)
const usBearOn = d => {
  let a = -1
  for (let lo = 0, hi = spx.length - 1; lo <= hi;) {
    const m = (lo + hi) >> 1
    if (spx[m].date < d) {
      a = m
      lo = m + 1
    } else hi = m - 1
  }
  return a >= 20 && spx[a].c / spx[a - 20].c - 1 <= -0.05
}
// 12/17（study_events_strongday）：前の晩の NASDAQ の1日の騰落（%）。usDownCut 以下の夜の翌朝は、企業の行動の金額を usDownMul 倍に
const ixS = (() => { const g = JSON.parse(readFileSync(new URL('../world/IXIC.json', import.meta.url), 'utf-8')).chart.result[0]; return g.timestamp.map((t, i) => ({ date: new Date((t - 5 * 3600) * 1000).toISOString().slice(0, 10), c: g.indicators.quote[0].close[i] })).filter(x => x.c != null) })()
const ixPrev = d => { let a = -1; for (let lo = 0, hi = ixS.length - 1; lo <= hi;) { const m = (lo + hi) >> 1; if (ixS[m].date < d) { a = m; lo = m + 1 } else hi = m - 1 } return a > 0 ? (ixS[a].c / ixS[a - 1].c - 1) * 100 : null }
// 半導体（SOX）の20日の騰落（前の米国の日まで）。soxCut：これ以下（%）の日は新しいスイングを soxMax 件まで（2026-11-23 本人の希望で試す）
const sx = JSON.parse(readFileSync(new URL('../world/SOX.json', import.meta.url), 'utf-8')).chart.result[0]
// 立会外分売の実績（楽天証券の公開している過去の実績。2016-04〜）：日付 → [{code, price, o, c}]
const BUNBAI = new Map()
for (const line of readFileSync(new URL('../bunbai/rakuten.csv', import.meta.url), 'utf-8').trim().split('\n').slice(1)) {
  const [code, date, , price, , o, , , c] = line.split(',')
  if (!(+price > 0 && +o > 0 && +c > 0)) continue
  if (!BUNBAI.has(date)) BUNBAI.set(date, [])
  BUNBAI.get(date).push({ code, price: +price, o: +o, c: +c })
}
const soxS = sx.timestamp.map((t, i) => ({ date: new Date((t - 5 * 3600) * 1000).toISOString().slice(0, 10), c: sx.indicators.quote[0].close[i] })).filter(x => x.c != null)
const sox20 = d => {
  let a = -1
  for (let lo = 0, hi = soxS.length - 1; lo <= hi;) {
    const m = (lo + hi) >> 1
    if (soxS[m].date < d) {
      a = m
      lo = m + 1
    } else hi = m - 1
  }
  return a >= 20 ? (soxS[a].c / soxS[a - 20].c - 1) * 100 : 0
}
// 避ける形（スイングの候補の合図の日 i で判定）
function avoid(st, i) {
  const B = st.bars
  if (i < 30) return false
  let up7 = true
  for (let k = 0; k < 7; k++) if (!(B[i - k].c > B[i - k - 1].c)) up7 = false
  let s = 0
  for (let k = i - 24; k <= i; k++) s += B[k].c
  const dev = B[i].c / (s / 25) - 1
  const r1 = B[i].c / B[i - 1].c - 1
  const rng = B[i].h - B[i].l
  const hiClose = r1 >= 0.15 && rng > 0 && (B[i].c - B[i].l) / rng >= 0.9
  return up7 || dev >= 0.25 || hiClose
}
// 急落の反発・つられ下げの合図（日付ごと）
const CR = new Map()
const TS = new Map()
for (const st of Object.values(stocks)) {
  const B = st.bars
  let last = -99
  for (let i = 30; i < B.length; i++) {
    if (st.turn[i] < 1e8) continue
    if (B[i].c / B[i - 5].c <= 0.85 && B[i].c >= 300) {
      if (i - last > 10) {
        if (!CR.has(B[i].date)) CR.set(B[i].date, [])
        const k5 = bi.get(B[i].date)
        CR.get(B[i].date).push({ code: st.code, i, big: B[i].c >= 1500, turn: st.turn[i], mkt: k5 >= 5 && bench[k5].c / bench[k5 - 5].c - 1 <= -0.04 })
      }
      last = i
    }
    const k = bi.get(B[i].date)
    if (k > 0 && B[i - 1].c >= 300 && B[i].o / B[i - 1].c <= 0.95 && bench[k].o / bench[k - 1].c <= 0.975) {
      if (!TS.has(B[i].date)) TS.set(B[i].date, [])
      TS.get(B[i].date).push({ code: st.code, i, turn: st.turn[i - 1] })
    }
  }
}
// 売られすぎの5日（12/14 study_bear_styles・study_style_rotation：25日線より10%以上下の株を翌朝買って5日で売ると、下げ相場で3つの期間ともプラス）
//   合図：終値が25日線×0.9以下・20日平均の売買代金1億円以上・終値300円以上。同じ株は10営業日に1回。並べ方は25日線からの離れの大きい順
const DP = new Map()
for (const st of Object.values(stocks)) {
  const B = st.bars
  let last = -99, m = 0
  for (let i = 0; i < B.length; i++) {
    m += B[i].c; if (i >= 25) m -= B[i - 25].c
    if (i < 30 || st.turn[i] < 1e8 || B[i].c < 300) continue
    const dev = B[i].c / (m / 25) - 1
    if (dev <= -0.1 && i - last > 10) { if (!DP.has(B[i].date)) DP.set(B[i].date, []); DP.get(B[i].date).push({ code: st.code, i, dev, turn: st.turn[i] }); last = i }
  }
}
let SEED = 1
// 厳しい条件の試算：slipMult（すべりを何倍にするか）・evMiss／swMiss（企業の行動・スイングの買いを何%の確率で買い損ねるか）
let SL = SLIP
const rnd = str => {
  let h = 2166136261 ^ SEED
  for (let k = 0; k < str.length; k++) h = Math.imul(h ^ str.charCodeAt(k), 16777619)
  return ((h >>> 0) % 100000) / 100000
}
// スイングの最長日数：swingDays（固定）／swingDaysByYear（年ごと。{"2018": 20, ...}）／swingDaysRegime（TOPIX の状態で切り替え {"by": "above75"|"slope25Up"|"ret20pos", "yes": 40, "no": 20}。前の営業日の状態）
function swingDaysFor(P, d) {
  if (P.swingDaysByYear && P.swingDaysByYear[d.slice(0, 4)] !== undefined) return P.swingDaysByYear[d.slice(0, 4)]
  if (P.swingDaysRegime) {
    const g = D.regime.get(prevOf.get(d))
    const R = P.swingDaysRegime
    const ok = !g ? true : R.by === 'ret20pos' ? (g.ret20 ?? 0) > 0 : !!g[R.by]
    return ok ? R.yes : R.no
  }
  return P.swingDays ?? 40
}
// val（12/28 本人「余ったお金で20日持つ計算やってみて」）：割安な会社（PBR val.pbr 倍より下）の発表（自社株買い・増配・受注）を、1日の売買のあとに余った現金で買い、val.days 営業日目の引けまで持つ
//   val.at：'open'＝翌日の寄り（1日の売買で買った株は除く）／'close'＝翌日の引け／'both'＝寄りで買えるものは寄り、1日の売買で買った株は引け
//   val.pct：1銘柄の%（資金比）、val.max：合計の%。val.sell：前の夜に、次の朝の1日の売買に足りない分だけ古い順に PTS で売る（終値から val.cost% 不利。既定0.3）
//   val.hi：PBR がこの倍以上の会社を買う（比べる相手）。1株純資産は年度末の3か月後から使う。分割はその時の値に直す（後で分割した会社を除くと、先の情報を使うことになる）。fin5.json（2022年ごろから）が要る
const VAL = (() => {
  if (!process.env.VAL) return null
  const fin = JSON.parse(readFileSync(new URL('../fin5.json', import.meta.url), 'utf-8')), sp = {}, SD = JSON.parse(readFileSync(new URL('../split_detail.json', import.meta.url), 'utf-8'))
  for (const f of ['../irevents.json', '../irevents2.json']) for (const [c, l] of Object.entries(JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf-8')))) for (const r of l || []) if (/株式分割/.test(r.title) && !/(結果|延期|中止|訂正)/.test(r.title)) (sp[c] ||= {})[r.date] ??= SD[`${c}|${r.date}|${r.time}`]?.ratio ?? null
  const m = new Map()
  for (const e of D.events) {
    if (!['buyback', 'divup', 'order'].includes(e.kind) || e.close < 80 || !fin[e.code]) continue
    let y = null
    for (const k of Object.keys(fin[e.code]).sort()) { const [yy, mm] = k.split('/').map(Number), from = new Date(Date.UTC(yy, mm + 3, 1)).toISOString().slice(0, 10); if (from <= e.date) y = { bps: fin[e.code][k].BPS, end: `${yy}-${String(mm).padStart(2, '0')}-01`, from } }
    if (!y || !(y.bps > 0) || new Date(e.date) - new Date(y.from) > 390 * 864e5) continue
    // 株価は後の分割まで直してある。1株純資産は年度末の時のもの（年度末より前に発表した分割は直してある）→ 年度末の後に発表した分割の倍だけ掛けて、その時の PBR にする。倍が分からない分割があれば PBR なし
    let k = 1; for (const [d, r] of Object.entries(sp[e.code] || {})) if (d >= y.end.slice(0, 8) + '28') k *= r ?? NaN
    if (!(k > 0)) continue
    const l = m.get(e.date) || []; if (l.some(x => x.code === e.code)) continue
    l.push({ e, code: e.code, pbr: e.close * k / y.bps }); m.set(e.date, l)
  }
  return m
})()
// evPbrLast：この倍以上の会社を後にする。evPbrLoMul：[倍, 金額の倍]＝この倍より下なら金額を変える
// evPbrFirst（12/28）：PBR がこの倍より下の会社の発表を先に買う。evPbrHiMul：[倍, 金額の倍]＝PBR がこの倍以上なら金額をへらす（0＝買わない）。PBR が分からない会社はそのまま。どちらも VAL=1 が要る
const PBROF = new Map([...(VAL || [])].flatMap(([d, l]) => l.map(v => [`${v.code}|${d}`, v.pbr])))
const evPbr = e => PBROF.get(`${e.code}|${e.date}`) ?? null
function run(P) {
  BB_SHORT = P.bbShortAdd || 0
  BB_PACE = P.bbPaceAdd || 0
  BB_LAG = P.bbLagAdd || 0
  BB_LAGCUT = P.bbLagCut || 0
  SL = SLIP * (P.slipMult ?? 1)
  let cash = P.capital
  // parkEtf：使っていない現金を毎日の引けで TOPIX 連動ETF に置き、翌朝の買い（企業の行動・スイング）に要る分だけ前の夜のPTSで売る（前の日の終値から parkCost%（既定0.2%）不利）。parkBuffer：資金の何%は現金のまま残すか
  let etfU = 0
  let pos = []
  const trades = []
  const hist = []
  let equityPrev = P.capital
  let peakEq = P.capital
  let lastYm = null
  for (const d of dates.filter(x => (!P.start || x >= P.start) && (!P.end || x < P.end))) {
    const pd = prevOf.get(d)
    // monthlyAdd（11/25 本人の予定：毎月入金する）：月が変わった最初の営業日の朝に、現金へ monthlyAdd 円を足す（資金・一番高いときも同じだけ増やす）
    if (P.monthlyAdd && lastYm && d.slice(0, 7) !== lastYm) { cash += P.monthlyAdd; equityPrev += P.monthlyAdd; peakEq += P.monthlyAdd }
    lastYm = d.slice(0, 7)
    // ddCut：口座が最高値から ddCut% 以上下がっている間は、スイングなどの1回の損の上限を ddMult 倍にする
    const inDD = (P.ddCut && equityPrev < peakEq * (1 - P.ddCut / 100)) || (P.ma200Cut && belowMA(pd, P.maDays ?? 200))
    // ddSteps（12/22 X の記事のブレーキ）：最高値からの下げが各段の%以上なら、全部の買いの金額と損の上限をその倍に（例 [[5, 0.5], [10, 0.25]]）
    const ddNow = (1 - equityPrev / peakEq) * 100
    const brake = (P.ddSteps || []).reduce((m, [at, x]) => (ddNow >= at ? x : m), 1)
    const vixHi = P.vixBoost && (VIXOF.get(d) ?? 0) >= (P.vixAt ?? 30)
    // riskFloor（11/25 本人の案：資金が小さいうちは1回の損の上限を一律◯円に）：資金×riskPct% が riskFloor 円より小さい間は riskFloor 円にする
    const riskOne = Math.max(equityPrev * P.riskPct / 100, P.riskFloor || 0) * (inDD ? (P.ddMult ?? 0.5) : 1) * (vixHi ? P.vixBoost : 1) * brake
    const maxPos = equityPrev * P.maxPosPct / 100 * brake
    const barOf = code => {
      if (code === 'ETF') {
        const k = bi.get(d)
        return k === undefined ? null : { b: bench[k] }
      }
      const st = stocks[code]
      const k = st.idx.get(d)
      return k === undefined ? null : { b: st.bars[k], k, st }
    }
    // riskFromEntry：損の合計を「今の値段から損切りまで」ではなく「買値から損切りまで」で数える（損切りを買値より上に上げた株は0）
    const openRisk = () => pos.filter(p => p.track === 'swing' || p.track === 'surge').reduce((s, p) => s + Math.max(0, (P.riskFromEntry ? p.entry : p.last) - p.stop) * p.qty, 0)
    let buys = 0
    let dayBack = 0 // 12/23 に直した：その日の引けで売る企業の行動のお金は、引けまで戻らない（前は買った直後に戻り、同じ朝の次の買いに2回使えていた＝もうけが大きく出すぎ）。昔の計算にするなら cfg.oldCash
    let dayUse = 0 // その日の寄りに企業の行動へ使ったお金（同じ日の引けで戻る）
    const held = new Set(pos.map(p => p.code))
    const close = (p, price, reason) => {
      cash += p.qty * price
      trades.push({ track: p.track, code: p.code, entryDate: p.entryDate, pnl: (price - p.entry) * p.qty, cost: p.entry * p.qty, reason, exitDate: d })
    }
    const fixed = (track, code, pct, holdDays, sl) => {
      const x = barOf(code)
      if (!x || x.b.h === x.b.l) return false
      const o = x.b.o * (1 + SL)
      const unit = code === 'ETF' ? 1 : 100
      const qty = Math.floor(Math.min(equityPrev * pct / 100, cash) / o / unit) * unit
      if (qty < unit) return false
      cash -= qty * o
      held.add(code)
      pos.push({ track, code, entryDate: d, entry: o, qty, stop: sl ? o * (1 - sl / 100) : 0, target: Infinity, maxDays: holdDays, held: 0, last: o })
      return true
    }
    if (P.parkEtf && etfU > 0) {
      const kp = bi.get(pd)
      let need = 0
      for (const e of (EV.get(pd) || [])) {
        if (!P.evAll && evRank(e) >= 9) continue
        const cap = P.evTurnCap ? stocks[e.code].turn[e.i] * P.evTurnCap / 100 : Infinity
        need += Math.min(P.evPosPct ? equityPrev * P.evPosPct / 100 : maxPos, cap)
      }
      // スイングは夜の注文票と同じく、損の合計の空きがある分だけ（避ける株・持っている株は除く）
      let room0 = riskOne * P.maxOpenRiskMult - openRisk()
      for (const sg of (SW.get(pd) || [])) {
        if (room0 <= 0) break
        if (pos.some(q => q.code === sg.code) || (P.avoid && avoid(stocks[sg.code], sg.i))) continue
        const c0 = stocks[sg.code].bars[sg.i].c * 1.02
        const rps = c0 - sg.stop
        if (!(rps > 0)) continue
        const r = Math.min(riskOne, room0)
        need += Math.min(r / rps * c0, maxPos)
        room0 -= r
      }
      need = P.parkSellAll ? Infinity : Math.max(0, need - cash)
      if (kp !== undefined && need > 0) {
        const px = bench[kp].c * (1 - (P.parkCost ?? 0.2) / 100)
        const u = Math.min(etfU, need / px)
        cash += u * px
        etfU -= u
      }
    }
    if (P.val?.sell && pos.some(p => p.track === 'val')) {
      let need = 0, n = 0
      for (const x of EV.get(pd) || []) {
        if ((x.kday && !P.kday) || (x.kind === 'order' && !P.orders) || (x.kind === 'msales' && !P.msales) || (x.kind === 'revup' && !(P.revup && x.revPct >= (P.revMin ?? 10) && x.revPct < (P.revMax ?? 20)))) continue
        if (x.small && !(P.smallMin && stocks[x.code].turn[x.i] >= P.smallMin && (!P.smallKinds || P.smallKinds.includes(x.kind)))) continue
        if (evRank(x) >= 9 && !P.evAll) continue
        if (x.kind === 'buyback' && P.bbSizeRule && bbScore(x) < 2 && !(P.bbPurpose === 'add' && bbPurposeOk(x))) continue
        if (n++ >= P.dayMax) break
        need += Math.min(maxPos, P.evTurnCap ? stocks[x.code].turn[x.i] * P.evTurnCap / 100 : Infinity) * kMul(x, P) * (x.kday && x.kind === 'divup' ? P.kdaySize ?? 1 : 1) * 1.05
      }
      if (P.bunbai) for (const r of BUNBAI.get(d) || []) need += r.price * (P.bunbaiQty ?? 100)
      for (const q of pos.filter(p => p.track === 'val').sort((a, b) => b.held - a.held)) {
        if (cash >= need) break
        const st0 = stocks[q.code], pk = st0.idx.get(pd); if (pk === undefined) continue
        close(q, st0.bars[pk].c * (1 - (P.val.cost ?? 0.3) / 100), '1日の売買のために売る'); pos = pos.filter(z => z !== q); held.delete(q.code)
      }
    }
    const valBuy = at => {
      for (const v of VAL?.get(pd) || []) {
        if (P.val.hi ? v.pbr < P.val.hi : v.pbr >= (P.val.pbr ?? 1)) continue
        if (pos.some(p => p.code === v.code) || (at === 'open' && held.has(v.code)) || (at === 'close' && P.val.at === 'both' && !held.has(v.code))) continue
        const x = barOf(v.code); if (!x || x.b.h === x.b.l) continue
        const e = v.e, lim = e.kday && e.kind === 'divup' ? 1.10 : e.kind === 'buyback' ? 1.04 : 1.02
        if (x.b.o > e.close * lim) continue
        const o = (at === 'open' ? x.b.o : x.b.c) * (1 + SL), used = pos.filter(p => p.track === 'val').reduce((a, p) => a + p.qty * p.last, 0)
        const qty = Math.floor(Math.min(equityPrev * (P.val.pct ?? 20) / 100, equityPrev * (P.val.max ?? 100) / 100 - used, cash, stocks[v.code].turn[e.i] * 0.015) / o / 100) * 100
        if (qty < 100) continue
        cash -= qty * o; held.add(v.code)
        pos.push({ track: 'val', code: v.code, entryDate: d, entry: o, qty, stop: 0, target: Infinity, maxDays: P.val.days ?? 20, held: at === 'open' ? 0 : 1, last: x.b.c })
      }
    }
    // 0b. 立会外分売（11/25 試算）：楽天の実績（../bunbai/rakuten.csv。分売価格と実施日の四本値）。前の夜に申し込んで現金を押さえ、当日の寄り前に分売価格で買い、
    //   寄り（bunbaiSell 'open'、既定）か引け（'close'）で売る。1回の株数 bunbaiQty（既定100。楽天は1人の上限が100株のことが多い）、当選の割合 bunbaiWin%（既定100）。現金が足りなければ申し込まない
    const bnHold = []
    if (P.bunbai) {
      for (const r of BUNBAI.get(d) || []) {
        if (held.has(r.code)) continue
        if (rnd(`bn|${r.code}|${d}`) >= (P.bunbaiWin ?? 100) / 100) continue
        const qty = P.bunbaiQty ?? 100
        // swSellForBn（11/26 本人の問い：現金が塞がったときは PTS で売る、を分売にも）：分売の現金が足りなければ、スイングを前の夜の PTS で含み益の小さい順に売る
        if (P.swSellForBn && cash < r.price * qty) {
          const sw = pos.filter(q => q.track === 'swing' && q.entryDate !== d).sort((a, b) => (a.last / a.entry) - (b.last / b.entry))
          for (const q of sw) {
            if (cash >= r.price * qty) break
            const st0 = stocks[q.code], pk = st0.idx.get(pd)
            if (pk === undefined) continue
            close(q, st0.bars[pk].c * (1 - (P.swSellPtsCost ?? 0.3) / 100), '分売のために売る')
            pos = pos.filter(z => z !== q)
          }
        }
        if (cash < r.price * qty) continue
        cash -= r.price * qty
        bnHold.push({ r, qty })
      }
    }
    const bnSell = when => { if ((P.bunbaiSell || 'open') !== when) return; for (const { r, qty } of bnHold) close({ track: 'bunbai', code: r.code, entry: r.price, qty }, (when === 'open' ? r.o : r.c) * (1 - SL), when === 'open' ? '寄り' : '大引け') }
    // 1. 企業の行動
    if (P.tracks.events) {
      const LB = P.evLook ?? 20
      const r20 = e => { const B = stocks[e.code].bars; return e.i >= LB ? B[e.i].c / B[e.i - LB].c : 1 }
      const evList = (EV.get(pd) || []).filter(x => !(P.kindOff && P.kindOff.includes(x.kday ? 'kday_' + x.kind : x.kind)) && (!x.kday || P.kday) && (x.kind !== 'order' || P.orders) && (x.kind !== 'msales' || P.msales) && (x.kind !== 'revup' || (P.revup && x.revPct >= (P.revMin ?? 10) && x.revPct < (P.revMax ?? 20))) && (!x.small || (P.smallMin && stocks[x.code].turn[x.i] >= P.smallMin && (!P.smallKinds || P.smallKinds.includes(x.kind)))) && (P.evAll || evRank(x) < 9))
      if (P.evOrder === 'mom') evList.sort((a, b) => r20(b) - r20(a))
      else if (P.evOrder === 'rev') evList.sort((a, b) => r20(a) - r20(b))
      else if (P.evOrder === 'rankmom') evList.sort((a, b) => evRank(a) - evRank(b) || r20(b) - r20(a))
      // bbsmall：取得の割合2%以上で、ふだんの売買代金が3億円未満の自社株買いを先に（11/21 の検証で3つの期間とも +1.0〜1.5%）。あとは今の種類の順
      else if (P.evOrder === 'bbsmall') {
        const hot = e => e.kind === 'buyback' && (BBD[`${e.code}|${e.date}|${e.time}`]?.pct ?? 0) >= 2 && stocks[e.code].turn[e.i] < 3e8 ? 0 : 1
        evList.sort((a, b) => hot(a) - hot(b) || evRank(a) - evRank(b))
      }
      // bbsmalldiv（12/1 本人の問い：×1.08 と ×1.04 の優先）：小さめの会社の大きい自社株買いを先に、次に同じ日に増配も出した自社株買い、あとは今の種類の順
      else if (P.evOrder === 'bbsmalldiv' || P.evOrder === 'bbdivfirst') {
        const hot = e => e.kind === 'buyback' && (BBD[`${e.code}|${e.date}|${e.time}`]?.pct ?? 0) >= 2 && stocks[e.code].turn[e.i] < 3e8 ? 0 : 1
        const dv = new Set(evList.filter(e => e.kind === 'divup').map(e => e.code))
        const both = e => e.kind === 'buyback' && dv.has(e.code) ? 0 : 1
        evList.sort((a, b) => P.evOrder === 'bbdivfirst' ? both(a) - both(b) || hot(a) - hot(b) || evRank(a) - evRank(b) : hot(a) - hot(b) || both(a) - both(b) || evRank(a) - evRank(b))
      }
      else evList.sort((a, b) => evRank(a) - evRank(b))
      // kdayLast（12/9 の試しと同じ）：決算と同じ日の増配はほかの企業の行動の後に
      // kdayBbPct（12/15 本人「決算と同じ自社株買いでも内容よければ買いたい」）：決算と同じ日の自社株買いは取得の割合がこの%以上だけ（kdayBbMax で上限も）。kdayBbDip：発表までの5日で −5% 以下だけ
      // kdayBbGood：決算の見出し（kessan.json・約2年）が良いときだけ（見出しの無い昔の回は買わない＝直近だけ比べられる）
      if (P.kdayBbGood) for (let q = evList.length - 1; q >= 0; q--) { const x = evList[q]; if (x.kday && x.kind === 'buyback' && kdayTone(x.code, x.date) !== 'good') evList.splice(q, 1) }
      if (P.kdayBbPct != null || P.kdayBbDip) for (let q = evList.length - 1; q >= 0; q--) { const x = evList[q]; if (!(x.kday && x.kind === 'buyback')) continue; const pc = BBD[`${x.code}|${x.date}|${x.time}`]?.pct ?? 0; const B = stocks[x.code].bars; const r5 = (B[x.i].c / B[x.i - 5].c - 1) * 100; const okP = P.kdayBbPct == null || (pc >= P.kdayBbPct && pc < (P.kdayBbMax ?? 999)); const okD = !P.kdayBbDip || r5 <= -5; if (!(P.kdayBbOr ? okP || okD : okP && okD)) evList.splice(q, 1) }
      if (P.kdayLast) evList.sort((a, b) => !!a.kday - !!b.kday)
      // evDipFirst（12/14 study_ev_tweaks：発表までの5日で −5% 以下だった株は寄り→引け +0.70／+0.67／+0.53% と3つとも良い）：その株を先に（ほかの順はそのまま）
      // evSkipUp（同じ：前の5日で +10% 以上は −0.97／−0.87／+0.91%）：前の5日で evSkipUp% 以上上げていた株は買わない
      const r5 = e => { const B = stocks[e.code].bars; return e.i >= 5 ? (B[e.i].c / B[e.i - 5].c - 1) * 100 : 0 }
      // evMarginFirst（12/18 本人と試す：study_ev_margin で買い残が4週で −10% 以下に減っている自社株買いは 後半 +0.83／直近 +1.70%・勝ち65%）：その自社株買いを先に。
      //   'second'＝evDipFirst の次（下げた株が先のまま）／'top'＝一番先。信用残は 2021-03〜しか無いので前半はほぼ同じ
      const mDown = e => e.kind === 'buyback' && (buyChg(e.code, e.date) ?? 0) <= (P.evMarginCut ?? -10)
      if (P.evMarginFirst === 'second') evList.sort((a, b) => (mDown(a) ? 0 : 1) - (mDown(b) ? 0 : 1))
      if (P.evDipFirst) evList.sort((a, b) => (r5(a) <= -5 ? 0 : 1) - (r5(b) <= -5 ? 0 : 1))
      // evPaceFirst（12/24 study_bb_pace）：会社の1日の買い（総額÷期間÷売買代金）が evPaceFirst% 以上の自社株買いを先に。evPaceMin：この%より少ないものは買わない（分からないものは買う）
      if (P.evPaceFirst) evList.sort((a, b) => ((PACE(a) ?? -1) >= P.evPaceFirst ? 0 : 1) - ((PACE(b) ?? -1) >= P.evPaceFirst ? 0 : 1))
      // evPaceTop＝evDipFirst（下げた株が先）より上に置く
      if (P.evPaceMin) for (let q = evList.length - 1; q >= 0; q--) if (evList[q].kind === 'buyback' && (PACE(evList[q]) ?? 99) < P.evPaceMin) evList.splice(q, 1)
      if (P.evPaceTop) evList.sort((a, b) => ((PACE(a) ?? -1) >= P.evPaceTop ? 0 : 1) - ((PACE(b) ?? -1) >= P.evPaceTop ? 0 : 1))
      if (P.mlOrder === 'top') evList.sort((a, b) => (mlOf(b) ?? .5) - (mlOf(a) ?? .5))
      else if (P.mlOrder === 'same') evList.sort((a, b) => ((mlOf(a) ?? 1) < .2 ? 1 : 0) - ((mlOf(b) ?? 1) < .2 ? 1 : 0))
      if (P.evMarginFirst === 'top') evList.sort((a, b) => (mDown(a) ? 0 : 1) - (mDown(b) ? 0 : 1))
      // evAlloc（12/23 本人の問い：候補が2つ以上ある夜に、1つに集中するか2つに分けるか）：前の夜の時点で、寄指の上限の値段で株数を決めておく（本番の注文票と同じ。買えなかった分の現金は回さない）。
      //   'one'＝上から順に使えるだけ（今の本番）／'split'＝上の2つに半分ずつ・余りは上から／'reserve'＝2つ目の100株分を残して1つ目を買う
      if (P.evPbrFirst) evList.sort((a, b) => ((evPbr(a) ?? 99) < P.evPbrFirst ? 0 : 1) - ((evPbr(b) ?? 99) < P.evPbrFirst ? 0 : 1))
      if (P.evPbrLast) evList.sort((a, b) => ((evPbr(a) ?? 0) >= P.evPbrLast ? 1 : 0) - ((evPbr(b) ?? 0) >= P.evPbrLast ? 1 : 0))
      const plan = []
      for (const phase of P.evAlloc ? ['plan', 'buy'] : ['buy']) {
      if (phase === 'buy' && P.evAlloc) {
        let C = cash, nb = buys
        const L = []
        for (const a of plan) { if (nb >= P.dayMax || L.some(z => z.code === a.code)) continue; if (Math.min(a.b, cash) >= a.p * 100) { L.push(a); nb++ } }
        plan.length = 0
        const lot = v => Math.max(0, Math.floor(v / 100 + 1e-9) * 100)
        const two = L.slice(0, 2)
        if (P.evAlloc === 'split' && two.length === 2) for (const a of two) { a.q = lot(Math.min(a.b, cash / 2) / a.p); C -= a.q * a.p }
        L.forEach((a, k) => {
          const keep = P.evAlloc === 'reserve' && k === 0 && L[1] && C - L[1].p * 100 >= a.p * 100 ? L[1].p * 100 : 0
          const add = lot(Math.min(a.b - (a.q || 0) * a.p, C - keep) / a.p)
          a.q = (a.q || 0) + add; C -= add * a.p
          a.n = L.length; a.k = k; plan.push(a)
        })
        plan.left = C
      }
      for (const e of evList) {
        if (P.evSkipUp && r5(e) >= P.evSkipUp) continue
        if (buys >= P.dayMax || held.has(e.code)) continue
        // bbPurpose：true＝目的で選ぶ（置き換え）、'add'＝今の決まり（bbScore 2以上）に「還元かM&Aで良い条件1つ以上」を足す、'excl'＝今の決まりから株式報酬・その他で割合2%未満を外す
        // bbMaxDays（12/14）：取得期間が bbMaxDays 日より長い自社株買いは買わない（期間が分からないものは買う）
        if (P.bbMaxDays && e.kind === 'buyback' && (BBD[`${e.code}|${e.date}|${e.time}`]?.days ?? 0) > P.bbMaxDays) continue
        if (P.orderNoMonthly && e.kind === 'order' && ORDM.has(`${e.code}|${e.date}`)) continue
        if (P.orderNoRegular && e.kind === 'order' && ORDREG.has(`${e.code}|${e.date}`)) continue
        if (P.divStrict && e.kind === 'divup' && !/記念|特別|累進|配当方針|株主還元方針/.test(DIVT[`${e.code}|${e.date}`] || '') && (new Date(d) - new Date(pd)) / 864e5 < 3) continue
        if (P.bbPurpose === true && e.kind === 'buyback') { if (!bbPurposeOk(e)) continue }
        else if (P.bbPurpose === 'add' && e.kind === 'buyback') { if (!(bbScore(e) >= 2 || (bbPurposeOk(e) && !(BB_LAGCUT && (lagOf(e) ?? -1) >= BB_LAGCUT)))) continue }
        // 'nosize'（11/27 本人の案：割合2%の条件を外す）：良い条件（割合を数えない）2つ以上、または還元かM&Aで良い条件1つ以上。'nosize2'＝良い条件2つ以上だけ（割合も目的も見ない）
        // 'addexcl'＝add に加えて、株式報酬・その他で割合2%未満を外す
        else if (P.bbPurpose === 'addexcl' && e.kind === 'buyback') { const pu = BBP[`${e.code}|${e.date}`]; const pct = BBD[`${e.code}|${e.date}|${e.time}`]?.pct ?? 0; if (!(bbScore(e) >= 2 || bbPurposeOk(e)) || ((pu === 'comp' || pu === 'other') && pct < 2)) continue }
        else if (P.bbPurpose === 'nosize' && e.kind === 'buyback') { if (!((e.score ?? 0) >= 2 || bbPurposeOk(e))) continue }
        else if (P.bbPurpose === 'nosize2' && e.kind === 'buyback') { if ((e.score ?? 0) < 2) continue }
        else if (P.bbPurpose === 'excl' && e.kind === 'buyback') { const pu = BBP[`${e.code}|${e.date}`]; const pct = BBD[`${e.code}|${e.date}|${e.time}`]?.pct ?? 0; if (bbScore(e) < 2 || ((pu === 'comp' || pu === 'other') && pct < 2)) continue }
        else if (P.bbSizeRule && e.kind === 'buyback' && bbScore(e) < 2) continue
        if (P.bbC === 'skip' && isBbC(e)) continue
        if (P.evMiss && rnd(`m|${e.code}|${d}`) < P.evMiss / 100) continue
        if (P.noOffering && ((P.noOffering !== 'tost' && offeringNear(e.code, e.date)) || (P.noOffering !== 'offer' && e.kind === 'buyback' && BBD[`${e.code}|${e.date}|${e.time}`]?.method === 'ToSTNeT'))) continue
        const x = barOf(e.code)
        // bbLimit（11/25）：自社株買いだけ寄指の上限を変える（例 1.03＝終値×1.03まで）
        // bbLimitBig・bbLimitAt（11/27 本人の考え：回数による）：資金が bbLimitAt 円以上になったら自社株買いの寄指を bbLimitBig に
        const bbL = P.bbLimitBig && equityPrev >= (P.bbLimitAt || Infinity) ? P.bbLimitBig : P.bbLimit
        // bbLimitHot（11/30 本人と試す）：小さめの会社の大きい自社株買い（割合2%以上・売買代金3億円未満）だけ寄指の上限を変える（例 1.08）
        const isHot = P.bbLimitHot && e.kind === 'buyback' && (BBD[`${e.code}|${e.date}|${e.time}`]?.pct ?? 0) >= 2 && stocks[e.code].turn[e.i] < 3e8
        const lim0 = isHot ? e.close * P.bbLimitHot : e.kind === 'buyback' && bbL ? e.close * bbL : P.evLimit ? e.close * P.evLimit : e.limit
        // bbCLimit（12/9）：C の自社株買いだけ寄指の上限を変える（例 1.02）
        // evPaceLimit（12/24 本人の案）：[1日の買いの%, 上限の倍]。1日の買いがその%以上の自社株買いは寄指の上限を上げる
        const limP = P.evPaceLimit && (PACE(e) ?? -1) >= P.evPaceLimit[0] ? Math.max(lim0, e.close * P.evPaceLimit[1]) : lim0
        const lim1 = P.bbCLimit && isBbC(e) ? Math.min(limP, e.close * P.bbCLimit) : limP
        // kdayLimit（12/10 本人の問い：エニーカラー）：決算と同じ日の増配だけ寄指の上限を変える（例 1.10。99＝寄成）
        const lim = P.kdayLimit && e.kday && e.kind === 'divup' ? e.close * P.kdayLimit : lim1
        if (phase === 'plan') {
          // evHind：'fill'＝寄りで買えない株を前の夜に知っていたとみる（余った現金を次に回せる。気配を見て寄りの直前に入れ替えたときの上限）／'open'＝さらに株数も寄りの値段で決める（いままでの試算とほぼ同じになるかの確かめ用）
          const bad = !x || x.b.h === x.b.l || x.b.o > lim
          if (P.evHind && bad) continue
          const kd = e.kday && e.kind === 'divup' ? P.kdaySize ?? 1 : 1
          plan.push({ code: e.code, e, p: P.evHind === 'open' ? x.b.o : lim, b: Math.min(maxPos, P.evTurnCap ? stocks[e.code].turn[e.i] * P.evTurnCap / 100 : Infinity) * kMul(e, P) * (P.evVolPlan ? Math.min(1, P.evVolPlan / vol20(e)) : 1) * (P.evFlat || 1) * kd * (P.evPbrHiMul && (evPbr(e) ?? 0) >= P.evPbrHiMul[0] ? P.evPbrHiMul[1] : 1) * (P.evPbrLoMul && (evPbr(e) ?? 99) < P.evPbrLoMul[0] ? P.evPbrLoMul[1] : 1) }) // evVolPlan（12/27 研究の日）：荒い株は min(1, evVolPlan ÷ 20日の1日の値動き%) 倍（evVol は evAlloc のとき上書きされて効かない）。evFlat は比べる相手（全部を同じ割合だけ小さく）
          continue
        }
        const pl = P.evAlloc ? plan.find(a => a.e === e) : null
        if (P.evAlloc && !pl?.q) continue
        if (!x || x.b.h === x.b.l || (x.b.o > lim && !(P.evPts !== undefined && e.kind === 'buyback'))) continue
        if (P.evMinGap !== undefined && e.kind !== 'split' && x.b.o < e.close * (1 + P.evMinGap / 100)) continue
        // kdayGapMin（12/18 study_kday_hold：決算と同じ日の増配は寄りが +5〜10% の回だけ3つの期間とも強い）：寄りが終値×(1+kdayGapMin%) 未満なら買わない
        if (P.kdayGapMin !== undefined && e.kday && e.kind === 'divup' && x.b.o < e.close * (1 + P.kdayGapMin / 100)) continue
        // evPts（11/28）：自社株買いを発表の夜の PTS で買う（終値×(1+evPts%) で必ず買えたとみる。寄指の上限は見ない）。売りは翌日の引け
        const ptsBuy = P.evPts !== undefined && e.kind === 'buyback'
        const o = ptsBuy ? e.close * (1 + P.evPts / 100) * (1 + SL) : x.b.o
        // evTurnCap：1銘柄の金額を、前の日までの20日平均の売買代金の evTurnCap% までにする（寄りで値段を押し上げないため）
        const cap = P.evTurnCap ? stocks[e.code].turn[e.i] * P.evTurnCap / 100 : Infinity
        // swSellForEv：企業の行動を買う現金が足りない日は、スイングの株を寄りで売って現金を作る（'weak'＝含み益の小さい順／'old'＝長く持っている順）。swSellOnlyZero なら100株も買えないときだけ。swSellMaxGain なら含み益がその%未満のスイングだけ売る
        const evHot = e.kind === 'buyback' && (BBD[`${e.code}|${e.date}|${e.time}`]?.pct ?? 0) >= 2 && stocks[e.code].turn[e.i] < 3e8
        // swSellFor：'hot'＝小さめの会社の大きい自社株買いのときだけ／'buyback'＝自社株買いのときだけ。swSellMinHeld：その日数以上持ったスイングだけ売る
        if (P.swSellForEv && (!P.swSellFor || (P.swSellFor === 'hot' ? evHot : e.kind === P.swSellFor))) {
          const want = Math.min(P.evPosPct ? equityPrev * P.evPosPct / 100 : maxPos, cap)
          if (cash < want && (!P.swSellOnlyZero || Math.floor(Math.min(want, cash) / o / 100) < 1)) {
            const sw = pos.filter(q => q.track === 'swing' && q.entryDate !== d && barOf(q.code) && (P.swSellMaxGain === undefined || (q.last / q.entry - 1) * 100 < P.swSellMaxGain) && (!P.swSellMinHeld || q.held >= P.swSellMinHeld))
            sw.sort((a, b) => P.swSellForEv === 'old' ? b.held - a.held : (a.last / a.entry) - (b.last / b.entry))
            for (const q of sw) {
              if (cash >= want) break
              const xb = barOf(q.code).b
              // swSellAt 'pts'：本番では寄りの前に寄指を出すので、売ったお金はその前に要る。前の夜のPTSで売るとみて、前の日の終値から swSellPtsCost%（既定0.3%）不利に売る
              const st0 = stocks[q.code]
              const pk = st0.idx.get(pd)
              const px = P.swSellAt === 'pts' && pk !== undefined ? st0.bars[pk].c * (1 - (P.swSellPtsCost ?? 0.3) / 100) : xb.o * (1 - SL)
              close(q, px, '企業の行動のために売る')
              pos = pos.filter(z => z !== q)
            }
          }
        }
        // evVol（12/22 X の記事の「荒いときは小さく」）：企業の行動の金額を min(1, evVol ÷ その株の20日の1日の値動き%) 倍に（増やす向きには使わない。現金だけなので）
        // kindMul（12/22）：種類ごとの金額の倍（例 { divup: 0.5 }。決算と同じ日の増配は kday_divup）
        // kdaySize・kdaySizeHigh（12/10 本人「1.10は怖い」）：決算と同じ日の増配の金額を何倍にするか（kdaySizeHigh は寄りが終値×1.02 を超えた回だけ）
        // kdaySizeFri（12/11 本人と出した案の③）：金曜に出た決算と同じ日の増配だけ金額をこの倍に（例 1＝いつもどおり）
        const kdayMul = e.kday && e.kind === 'divup' ? (P.kdaySizeFri != null && new Date(e.date + 'T00:00:00Z').getUTCDay() === 5 ? P.kdaySizeFri : P.kdaySize ?? 1) * (P.kdaySizeHigh && o > e.close * (1 + (P.kdayHighAt ?? 2) / 100) ? P.kdaySizeHigh : 1) : 1
        const usMul = (P.usDownMul && (e.kind === 'buyback' || e.kind === 'divup') && (ixPrev(d) ?? 0) <= (P.usDownCut ?? -2) ? P.usDownMul : 1)
          // soxEvMul（12/20 研究の日→本人と決定で本番）：前の夜（注文票を作る夜）に分かる SOX の20日（sox20(pd)＝前の営業日より前の米国の日まで）が soxEvCut（既定 −10%）以下なら、自社株買い・増配の金額をこの倍に（usMul と重ねがけ）
          * (P.soxEvMul && (e.kind === 'buyback' || e.kind === 'divup') && sox20(pd) <= (P.soxEvCut ?? -10) ? P.soxEvMul : 1)
        // evPaceMul（12/24 本人の案）：[[下限%, 上限%, 金額の倍], …]。会社の1日の買いで自社株買いの金額を変える（現金の範囲で）
        const pcv = P.evPaceMul ? PACE(e) : null, paceMul = pcv === null ? 1 : (P.evPaceMul.find(m => pcv >= m[0] && pcv < m[1])?.[2] ?? 1)
        let qty = Math.floor(Math.min(Math.min((P.evPosPct ? equityPrev * P.evPosPct / 100 : maxPos) * paceMul, cap) * usMul, cash) * (P.bbC === 'half' && isBbC(e) ? 0.5 : 1) * kMul(e, P) * (P.evVol ? Math.min(1, P.evVol / vol20(e)) : 1) * kdayMul / o / 100) * 100
        if (pl) { const ex = Math.max(0, Math.min(Math.floor(pl.q * (usMul - 1) / 100) * 100, Math.floor(plan.left / pl.p / 100) * 100)); plan.left -= ex * pl.p; qty = pl.q + ex }
        if (qty < 100) continue
        if (pl && globalThis.EVLOG) globalThis.EVLOG.push([d, e.code, e.kind, pl.n, pl.k, (x.b.c / o - 1) * 100, qty * o / equityPrev])
        buys++
        held.add(e.code)
        cash -= qty * o
        // evHold（12/3 本人の問い：売ったあとも上がる）：evHoldKinds（既定 buyback）を evHold 日目の引けまで持つ（2＝翌日の引け）。evHoldGood なら良い条件2つ以上の自社株買いだけ
        // kdayHold（12/18）：決算と同じ日の増配だけ kdayHold 日目の引けまで持つ（kdayHoldAt を指定すると、寄りが終値×(1+kdayHoldAt%) 以上の回だけ）
        const kdayHoldIt = P.kdayHold > 1 && e.kday && e.kind === 'divup' && (P.kdayHoldAt === undefined || o >= e.close * (1 + P.kdayHoldAt / 100))
        const holdIt = kdayHoldIt || (P.evHold > 1 && (P.evHoldKinds || ['buyback']).includes(e.kind) && (!P.evHoldGood || e.kind !== 'buyback' || bbScore(e) >= 2))
        if (e.kind !== 'split' && !holdIt) dayUse += qty * o
        const cash0 = cash
        if (holdIt) pos.push({ track: e.kind, code: e.code, entryDate: d, entry: o, qty, stop: P.evStop ? o * (1 - P.evStop / 100) : 0, target: Infinity, maxDays: kdayHoldIt ? P.kdayHold : P.evHold, held: 0, last: o })
        else if (e.kind === 'split') pos.push({ track: 'split', code: e.code, entryDate: d, entry: o, qty, stop: o * 0.92, target: Infinity, maxDays: 5, held: 0, last: o })
        else if (P.evStop && x.b.l <= o * (1 - P.evStop / 100)) close({ track: e.kind, code: e.code, entry: o, qty }, o * (1 - P.evStop / 100) * (1 - SL), '損切り')
        // evPtsOpenSell（12/18 本人の問い：PTS で買えた日は寄りで売るほうが良い日もある？）：PTS で買った自社株買いは、寄りが終値×(1+evPtsOpenSell%) 以上ならその寄りで売る
        else if (ptsBuy && P.evPtsOpenSell !== undefined && x.b.o >= e.close * (1 + P.evPtsOpenSell / 100)) close({ track: e.kind, code: e.code, entry: o, qty }, x.b.o * (1 - SL), '寄り（PTS で買った分）')
        else if (P.evAmSell && (e.kind === 'buyback' || e.kind === 'divup') && amPx(e.code, d, P.evAmMin) !== null && (P.evAmSell === 'all' || (amPx(e.code, d, P.evAmMin) / o - 1) * 100 <= (P.evAmDip ?? -2))) close({ track: e.kind, code: e.code, entry: o, qty }, amPx(e.code, d, P.evAmMin) * (1 - SL), '途中で売る')
        else close({ track: e.kind, code: e.code, entry: o, qty }, x.b.c, '大引け')
        if (!P.oldCash && cash > cash0) { dayBack += cash - cash0; cash = cash0 }
      }
      }
    }
    if (P.val && (P.val.at === 'open' || P.val.at === 'both')) valBuy('open')
    bnSell('open')
    // 2. 相場全体の急落の翌日の ETF
    if (P.tracks.etf && !held.has('ETF')) {
      const k = bi.get(pd)
      if (k > 0 && bench[k].c / bench[k - 1].c - 1 <= -0.03) fixed('etf', 'ETF', 20, 20, 15)
    }
    // 3. 急落の反発
    if (P.tracks.crash) {
      let n = 0
      for (const c of (CR.get(pd) || []).slice().sort((a, b) => (b.big - a.big) || (b.turn - a.turn))) {
        if (n >= 2 || held.has(c.code)) continue
        if ((P.crashBigOnly && !c.big) || (P.crashMktOnly && !c.mkt) || (P.crashIdioOnly && c.mkt)) continue
        if (P.crashOpenMax && pos.filter(p => p.track === 'crash').length >= P.crashOpenMax) break
        if (fixed('crash', c.code, P.crashPct ?? 10, 5, 20)) n++
      }
    }
    // 3b. 売られすぎの5日（dip）：dipBear なら前の営業日に 1306 が75日線より下のときだけ。dipPct＝1回の金額（資産の%）、dipMax＝1日に何件、dipOpenMax＝同時に何件、dipSL＝損切り%
    if (P.tracks.dip && (!P.dipBear || (() => { const g = D.regime.get(pd); return g && g.above75 === false })())) {
      let n = 0
      for (const c of (DP.get(pd) || []).slice().sort((a, b) => P.dipOrder === 'turn' ? b.turn - a.turn : a.dev - b.dev)) {
        if (n >= (P.dipMax ?? 2) || held.has(c.code)) continue
        if (P.dipOpenMax && pos.filter(p => p.track === 'dip').length >= P.dipOpenMax) break
        if (fixed('dip', c.code, P.dipPct ?? 10, P.dipDays ?? 5, P.dipSL ?? 20)) n++
      }
    }
    if (P.bbDip) {
      let n = 0
      for (const c of (bbDipSig(P.bbDipX ?? 12, P.bbDipW ?? 60).get(pd) || []).slice().sort((a, b) => b.turn - a.turn)) {
        if (n >= (P.bbDipMax ?? 2) || held.has(c.code)) continue
        if (P.bbDipOpenMax && pos.filter(p => p.track === 'bbdip').length >= P.bbDipOpenMax) break
        if (fixed('bbdip', c.code, P.bbDipPct ?? 10, P.bbDipDays ?? 20, P.bbDipSL ?? 0)) n++
      }
    }
    // 4. つられ下げ（今日の寄り）
    if (P.tracks.tsurare) {
      let n = 0
      for (const c of (TS.get(d) || []).slice().sort((a, b) => b.turn - a.turn)) {
        if (n >= 2 || held.has(c.code)) continue
        if (fixed('tsurare', c.code, 10, 5, 20)) n++
      }
    }
    // 5. 急騰の押し目・スイング
    const addRisky = (track, list, max, rMult, maxDays, gapMax) => {
      let n = 0
      // swLimit（11/25 本人の希望：その株の節目まで待って指値で買う）：'ma20'＝20日線・'dip2'＝終値×0.98・'dip1'＝終値×0.99 の指値（終値×1.02 より低いときだけ）。その日1日だけの注文。
      //   本番と同じく、先に「全部約定しても空き・現金に収まる」ように注文を決めてから、安値が指値に届いたものだけ約定する（届かなければ買わない）
      if (P.swLimit && track === 'swing') {
        let room = riskOne * P.maxOpenRiskMult - openRisk()
        let usable = cash
        for (const s of list) {
          if (buys >= P.dayMax || n >= max) break
          if (held.has(s.code)) continue
          const st = stocks[s.code], B = st.bars
          let L = s.close * 1.02
          if (P.swLimit === 'ma20') { let m = 0; for (let k = s.i - 19; k <= s.i; k++) m += B[k].c; L = Math.min(L, m / 20) }
          else if (P.swLimit === 'dip2') L = s.close * 0.98
          else if (P.swLimit === 'dip1') L = s.close * 0.99
          if (!(L > s.stop)) continue
          const rps = L * (1 + SL) - s.stop
          const qty = Math.floor(Math.min(riskOne / rps, maxPos / L, usable / L, Math.max(0, room) / rps) / 100) * 100
          if (qty < 100) continue
          buys++
          n++
          room -= rps * qty
          usable -= L * qty
          const x = barOf(s.code)
          if (!x || x.b.h === x.b.l || x.b.l > L) continue
          const entry = Math.min(x.b.o, L) * (1 + SL)
          held.add(s.code)
          cash -= qty * entry
          pos.push({ track, code: s.code, entryDate: d, entry, qty, stop: s.stop, target: rMult ? entry + rMult * (entry - s.stop) : Infinity, maxDays, held: 0, last: entry })
        }
        return
      }
      for (const s of list) {
        if (buys >= P.dayMax || n >= max) break
        if (held.has(s.code)) continue
        if (P.secMax && track === 'swing' && pos.filter(p => p.track === 'swing' && SEC.get(p.code) === SEC.get(s.code)).length >= P.secMax) continue
        const x = barOf(s.code)
        if (!x || x.b.h === x.b.l) continue
        if (gapMax !== null && x.b.o > s.close * (1 + gapMax / 100)) continue
        if (P.swMiss && track === 'swing' && rnd(`w|${s.code}|${d}`) < P.swMiss / 100) continue
        // swUnit（11/25 本人の希望：今の資金で買えない日が続くので、かぶミニ＝1株単位で買えたら）：スイングの株数の単位。swCost＝売り買いの余分なコスト%（かぶミニの場中の売りのスプレッドなど。買値に足して数える）
        const entry = x.b.o * (1 + SL) * (track === 'swing' && P.swCost ? 1 + P.swCost / 100 : 1)
        const rps = entry - s.stop
        if (!(rps > 0)) continue
        const room = riskOne * P.maxOpenRiskMult - openRisk()
        // swReserve：スイングなどは、現金が資金の swReserve% を下回るところまでは使わない（企業の行動のために残す）
        const usable = P.swReserve ? Math.max(0, cash - equityPrev * P.swReserve / 100) : cash
        const unit = track === 'swing' && P.swUnit ? P.swUnit : 100
        const qty = Math.floor(Math.min(riskOne / rps, maxPos / entry, usable / entry, Math.max(0, room) / rps) / unit) * unit
        if (qty < unit) continue
        buys++
        n++
        held.add(s.code)
        cash -= qty * entry
        // swTrail（11/28）：スイングは利確なし、+swTrailArm R を超えたら損切りを直近 swTrail 日の安値に上げていく
        pos.push({ track, code: s.code, entryDate: d, entry, qty, stop: s.stop, target: P.swTrail && track === 'swing' ? Infinity : rMult ? entry + rMult * rps : Infinity, maxDays, held: 0, last: entry, risk0: entry - s.stop })
      }
    }
    if (P.tracks.surge) {
      const list = (SU.get(pd) || []).map(s => ({ ...s, close: stocks[s.code].bars[s.i].c, turnover: stocks[s.code].turn[s.i] })).sort((a, b) => b.turnover - a.turnover)
      addRisky('surge', list, 2, 3, 10, null)
    }
    if (P.tracks.swing) {
      let list = ((P.noAvoid ? SW_OFF : SW).get(pd) || []).slice()
      // 並べ方：score（今の決まり）・random（偶然の幅を測る）・turnover（売買代金）・calm（高値づかみ危険度の低い順）・dip（25日線に近い順）
      const st0 = s => stocks[s.code]
      const keyOf = {
        score: s => -(s.score ?? 0),
        random: s => rnd(s.code + d),
        turnover: s => -st0(s).turn[s.i],
        dip: s => {
          const B = st0(s).bars
          let m = 0
          for (let k = Math.max(0, s.i - 24); k <= s.i; k++) m += B[k].c
          return Math.abs(B[s.i].c / (m / Math.min(25, s.i + 1)) - 1)
        },
        lowvol: s => {
          const B = st0(s).bars
          let a = 0
          for (let k = Math.max(0, s.i - 13); k <= s.i; k++) a += (B[k].h - B[k].l) / B[k].c
          return a
        }
      }[P.order || 'score']
      list.sort((a, b) => keyOf(a) - keyOf(b))
      if (P.maxPBR) list = list.filter(s => { const v = pbrOf(s); return v !== null && v < P.maxPBR })
      if (P.maxPBRSoft) list = list.filter(s => { const v = pbrOf(s); return v === null || v < P.maxPBRSoft }) // 11/29：PBR が分からない（2024-08より前）候補は残す
      if (P.pbrFirst) list.sort((a, b) => (pbrOf(a) ?? 99) - (pbrOf(b) ?? 99))
      if (P.evFirst) list.sort((a, b) => recentEv(b) - recentEv(a))
      // earnFirst（12/10 本人の問い：決算が近い候補）：[lo, hi] 営業日後に決算の反応の日がある候補を先に。earnOnly なら、それだけを買う
      if (P.earnFirst) { const nearE = s => { const set = REACT()[s.code]; if (!set) return 1; for (let k = s.i + P.earnFirst[0]; k <= s.i + P.earnFirst[1]; k++) if (set.has(k)) return 0; return 1 }; list.sort((a, b) => nearE(a) - nearE(b)); if (P.earnOnly) list = list.filter(s => nearE(s) === 0) }
      if (P.streakFirst) list.sort((a, b) => streakOf(b) - streakOf(a))
      if (P.streakMin) list = list.filter(s => streakOf(s) >= P.streakMin)
      if (P.avoid) list = list.filter(s => !avoid(stocks[s.code], s.i))
      if (P.maxPrice) list = list.filter(s => stocks[s.code].bars[s.i].c < P.maxPrice)
      // swMinStop（12/17 本人の問い：SB・NTT のような値動きの小さい大型株はスイング向きでない）：損切りまでの幅（終値−損切り）÷終値 が swMinStop% 未満の候補は買わない（2×ATR なので ATR% の2倍）
      if (P.swMinStop) list = list.filter(s => (s.close - s.stop) / s.close * 100 >= P.swMinStop)
      // swNoFri（11/28）：週末をはさむ（合図の日から3日以上あく）日はスイングを買わない
      if (P.swNoFri && (new Date(d) - new Date(pd)) / 864e5 >= 3) list = []
      // swMkt5Max（11/26 study_loser_model：相場全体が5日で大きく上げた直後の候補は悪い）：合図の日の 1306 の5日の騰落が swMkt5Max% 以上なら、その日はスイングを買わない
      if (P.swMkt5Max !== undefined) { const k5 = bi.get(pd); if (k5 >= 5 && (bench[k5].c / bench[k5 - 5].c - 1) * 100 >= P.swMkt5Max) list = [] }
      // swVolMax（同じ）：合図の日の出来高が20日平均の exp(swVolMax) 倍以上の候補は買わない（0.4 ≒ 1.5倍）
      if (P.swVolMax !== undefined) list = list.filter(s => { const B = stocks[s.code].bars; if (s.i < 20) return true; let v = 0; for (let j = s.i - 20; j < s.i; j++) v += B[j].v; return Math.log((B[s.i].v + 1) / (v / 20 + 1)) < P.swVolMax })
      // swKinds：スイングの形をしぼる（['GAP','PULLBACK','BREAKOUT','MOMENTUM'] の一部）
      if (P.swKinds) list = list.filter(s => P.swKinds.includes(s.kind))
      // swKindsBear（12/14 study_bear_styles：下げ相場で勢いを買うのは3つの期間とも負け）：前の営業日に 1306 が75日線より下なら、スイングの形をこれだけにしぼる
      if (P.swKindsBear) { const g = D.regime.get(pd); if (g && g.above75 === false) list = list.filter(s => P.swKindsBear.includes(s.kind)) }
      // swCodes：スイングを見る銘柄をしぼる（本番の夜の点検が見ている約170銘柄だけ、など）
      if (P.swCodes) { const set = (P._swSet ||= new Set(P.swCodes)); list = list.filter(s => set.has(s.code)) }
      // shortMax：機関の空売り残高（報告の合計%、計算日の2営業日あとから分かる）が shortMax% 以上の株はスイングで買わない（../supply_short.json が要る）
      if (P.shortMax) list = list.filter(s => shortAt(s.code, d) < P.shortMax)
      // marginMin：信用倍率（買い残÷売り残、金曜の値を3営業日あとから使う）が marginMin 以下の株はスイングで買わない（売り残0・データ無しは買う。../supply_margin.json が要る）
      if (P.marginMin) list = list.filter(s => { const r = marginAt(s.code, d); return r === null || r > P.marginMin })
      // marginMax（11/29 本人の問い：信用買いの多さ）：信用倍率が marginMax 以上（買い残が売り残の何倍もある＝あとで売りが出やすい）の株はスイングで買わない
      if (P.marginMax) list = list.filter(s => { const r = marginAt(s.code, d); return r === null || r < P.marginMax })
      if (P.lowFirst) list.sort((a, b) => (stocks[a.code].bars[a.i].c < P.lowFirst ? 0 : 1) - (stocks[b.code].bars[b.i].c < P.lowFirst ? 0 : 1))
      // 損切りを遠くする（2×ATR → 2×ATR×stopWiden。終値からの距離を広げる）
      if (P.stopWiden) list = list.map(s => ({ ...s, stop: s.close - (s.close - s.stop) * P.stopWiden }))
      const max = P.usBear && usBearOn(d) ? 1 : P.soxCut !== undefined && sox20(d) <= P.soxCut ? (P.soxMax ?? 0) : 99
      if (P.swPause && swPaused(P, d)) list = []
      addRisky('swing', list, max, P.swingR ?? 3, swingDaysFor(P, d), 2)
    }
    bnSell('close')
    // 6. 値動きで決着
    const keep = []
    for (const p of pos) {
      const x = barOf(p.code)
      if (!x) {
        keep.push(p)
        continue
      }
      const b = x.b
      p.held++
      const first = p.entryDate === d
      let done = false
      // swGapSell（12/3 本人の問い：寄りで売ればいい場面は？）：持っているスイングが前の日の終値より swGapSell% 以上高く寄ったら、寄りで売る
      if (P.swGapSell && p.track === 'swing' && !first && b.o >= p.last * (1 + P.swGapSell / 100)) { close(p, b.o * (1 - SL), '高く寄ったので寄りで売る'); continue }
      if (p.stop && !first && b.o <= p.stop) { close(p, b.o * (1 - SL), '損切り（寄り）'); done = true } else if (p.stop && b.l <= p.stop) { close(p, p.stop * (1 - SL), '損切り'); done = true } else if (!first && b.o >= p.target) { close(p, b.o, '目標（寄り）'); done = true } else if (b.h >= p.target) { close(p, p.target, '目標'); done = true } else if (p.held >= p.maxDays) { close(p, b.c * (1 - SL), '期間切れ'); done = true }
      if (!done && P.swTrail && p.track === 'swing') {
        if (b.c >= p.entry + (p.risk0 || 0) * (P.swTrailArm ?? 1)) p.armed = true
        if (p.armed) { const B = x.st.bars; let lo = Infinity; for (let j = Math.max(0, x.k - P.swTrail + 1); j <= x.k; j++) lo = Math.min(lo, B[j].l); p.stop = Math.max(p.stop, lo) }
      }
      if (!done) {
        p.last = b.c
        keep.push(p)
      }
    }
    pos = keep
    // holidayPct（11/26 本人の案：検証済みの候補を余った現金で）：連休の前の引けで TOPIX ETF を資金の holidayPct% まで（空いている現金だけ）買い、明けの日の引けで売る。次の営業日まで4日以上あく日・12/20〜1/7 は除く（練習口座の holidayEtfPct と同じ）
    if (P.holidayPct && bi.get(d) !== undefined) {
      const di = dates.indexOf(d), nx = dates[di + 1], md = d.slice(5)
      if (nx && (new Date(nx) - new Date(d)) / 864e5 >= 4 && md < '12-20' && md > '01-07' && !pos.some(q => q.code === 'ETF')) {
        const c = bench[bi.get(d)].c, o = c * (1 + SL)
        const qty = Math.floor(Math.min(equityPrev * P.holidayPct / 100, cash) / o)
        if (qty >= 1) { cash -= qty * o; pos.push({ track: 'holiday', code: 'ETF', entryDate: d, entry: o, qty, stop: 0, target: Infinity, maxDays: 1, held: 0, last: c }) }
      }
    }
    if (P.val && P.val.at !== 'open') valBuy('close')
    const kd = bi.get(d)
    if (P.parkEtf && kd !== undefined) {
      const amt = cash - equityPrev * (P.parkBuffer ?? 0) / 100
      // parkStep：置く額が資金の parkStep% を超えるときだけ買う（細かい売り買いを減らす）
      if (amt > equityPrev * (P.parkStep ?? 0) / 100 && amt > 0) {
        etfU += amt / (bench[kd].c * (1 + SL))
        cash -= amt
      }
    }
    cash += dayBack; dayBack = 0
    const equity = cash + pos.reduce((s, p) => s + p.qty * p.last, 0) + (kd !== undefined ? etfU * bench[kd].c : 0)
    hist.push({ date: d, equity, cash, use: (pos.reduce((a, p) => a + p.qty * p.last, 0) + dayUse) / equity })
    equityPrev = equity
    peakEq = Math.max(peakEq, equity)
  }
  return { hist, trades }
}
function stats(P) {
  const { hist, trades } = run(P)
  if (!hist.length) return null
  const last = hist[hist.length - 1].equity
  const years = (new Date(hist[hist.length - 1].date) - new Date(hist[0].date)) / 365.25 / 864e5
  const cagr = ((last / P.capital) ** (1 / years) - 1) * 100
  let peak = P.capital
  let mdd = 0
  for (const h of hist) {
    peak = Math.max(peak, h.equity)
    mdd = Math.min(mdd, (h.equity / peak - 1) * 100)
  }
  const months = new Map()
  for (const h of hist) months.set(h.date.slice(0, 7), h.equity)
  let pe = P.capital
  const mret = [...months.values()].map(e => {
    const r = (e / pe - 1) * 100
    pe = e
    return r
  })
  const byT = {}
  for (const t of trades) {
    const g = (byT[t.track] ||= { n: 0, pnl: 0 })
    g.n++
    g.pnl += t.pnl
  }
  return { cagr, mdd, neg: mret.filter(x => x < 0).length / mret.length * 100, byT, n: trades.length }
}
const BASE = { capital: 1e6, riskPct: 1, maxPosPct: 30, maxOpenRiskMult: 3, dayMax: 5, tracks: { events: true, surge: true, swing: true } }
const steps = [
  ['今の全部入り（企業の行動・急騰の押し目・スイング3R）', {}],
  ['＋避ける形をスイングから外す', { avoid: true }],
  ['＋スイングの目標を5R', { avoid: true, swingR: 5 }],
  ['＋米国の下げ相場はスイング1件まで', { avoid: true, swingR: 5, usBear: true }],
  ['＋急落の反発', { avoid: true, swingR: 5, usBear: true, tracks: { ...BASE.tracks, crash: true } }],
  ['＋つられ下げ', { avoid: true, swingR: 5, usBear: true, tracks: { ...BASE.tracks, crash: true, tsurare: true } }],
  ['＋相場全体の急落の翌日の ETF（統合版）', { avoid: true, swingR: 5, usBear: true, tracks: { ...BASE.tracks, crash: true, tsurare: true, etf: true } }]
]
// PERS=[[名前, {start, end}], …]：期間を変える（例：会社の決算の数字がある 2022/7〜だけを見る。1つ目は全体）
const PER = process.env.PERS ? JSON.parse(process.env.PERS) : [['10年', {}], ['前半', { end: '2021-11-19' }], ['後半', { start: '2021-11-19', end: '2025-11-14' }], ['最後の確認', { start: '2025-11-14' }]]
if (process.env.MONTHLY) {
  // 月ごとの増減（%）を、でたらめな順番20回ぶん出す（運の幅の試算用）：MONTHLY=<cfg の JSON ファイル>
  const cfg = JSON.parse(readFileSync(process.env.MONTHLY, 'utf-8'))
  const out = []
  for (let k = 1; k <= 20; k++) {
    SEED = k
    const { hist } = run({ ...BASE, ...cfg, tracks: cfg.tracks || BASE.tracks, order: 'random' })
    const me = new Map()
    for (const h of hist) me.set(h.date.slice(0, 7), h.equity)
    let pe = cfg.capital ?? BASE.capital
    out.push([...me.entries()].map(([m, e]) => { const r = (e / pe - 1) * 100; pe = e; return [m, Math.round(r * 1000) / 1000] }))
  }
  console.log(JSON.stringify(out))
  process.exit(0)
}
if (process.env.GRID) {
  // 組み合わせの探索（過去に合わせすぎないよう、前半だけで選び、後半・最後の確認で確かめる）：GRID=<{base, grid: {key: [値...]}, seeds, top, ddMin}> の JSON ファイル
  const G = JSON.parse(readFileSync(process.env.GRID, 'utf-8'))
  const keys = Object.keys(G.grid)
  let combos = [{}]
  for (const k of keys) combos = combos.flatMap(c => G.grid[k].map(v => ({ ...c, [k]: v })))
  const md = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
  const evalP = (cfg, po, seeds) => {
    const c = [], d = []
    for (let k = 1; k <= seeds; k++) {
      SEED = k
      const P = { ...BASE, ...G.base, ...cfg, tracks: { ...BASE.tracks, ...(G.base.tracks || {}), ...(cfg.tracks || {}) }, ...po, order: 'random' }
      const r = stats(P)
      c.push(r.cagr)
      d.push(r.mdd)
    }
    return { cagr: md(c), mdd: md(d) }
  }
  const sel = []
  let n = 0
  for (const cfg of combos) {
    const r = evalP(cfg, PER[1][1], G.seeds || 5)
    sel.push({ cfg, sel: r })
    if (++n % 50 === 0) console.error(`${n}/${combos.length}`)
  }
  const ok2 = sel.filter(x => x.sel.mdd >= (G.ddMin ?? -30)).sort((a, b) => b.sel.cagr - a.sel.cagr)
  const top = ok2.slice(0, G.top || 15)
  const out = []
  for (const t of [{ cfg: {}, sel: evalP({}, PER[1][1], G.seeds || 5), base: true }, ...top]) {
    const res = {}
    PER.forEach(([pn, po]) => { res[pn] = evalP(t.cfg, po, 20) })
    out.push({ cfg: t.cfg, base: !!t.base, select: t.sel, ...res })
  }
  console.log(JSON.stringify({ combos: combos.length, keys, out }, null, 1))
  process.exit(0)
}
if (process.env.REACH) {
  // 目標の資金に何か月で届くか（11/25 本人の問い：200万などに早く届くのはどの決まりか）：REACH=<{target, seeds, every, list:[{id, name, cfg}]}> の JSON ファイル
  // 始める日を every か月ごとにずらし（2016年〜）、でたらめな順番 seeds 回ずつ、資産が target 円以上になった最初の日までの月数を数える。届かないまま終わった回は「届かず」
  const R = JSON.parse(readFileSync(process.env.REACH, 'utf-8'))
  const allD = [...new Set(dates)].sort()
  const starts = []
  for (let y = 2016; y <= 2025; y++) for (let m = 1; m <= 12; m += (R.every || 6)) {
    const ym = `${y}-${String(m).padStart(2, '0')}`
    const d = allD.find(x => x >= ym)
    if (d && d < allD[allD.length - 1] && !starts.includes(d)) starts.push(d)
  }
  const out = []
  for (const w of R.list) {
    const P0 = { ...BASE, ...w.cfg, tracks: w.cfg.tracks || BASE.tracks }
    const rows = []
    for (const st of starts) {
      const ms = []
      for (let k = 1; k <= (R.seeds || 3); k++) {
        SEED = k
        const { hist } = run({ ...P0, start: st, order: 'random' })
        const hit = hist.find(h => h.equity >= R.target)
        // oneYear（11/26 本人の問い：1年だけで見ると金額でどうか）：始めてから12か月後の資産を控える
        if (R.oneYear) { const end = new Date(new Date(st).getTime() + 365 * 864e5).toISOString().slice(0, 10); const h1 = hist.filter(h => h.date <= end).pop(); (rows.y1 ||= {})[st] = [...((rows.y1 || {})[st] || []), end <= hist[hist.length - 1].date ? h1.equity : null] }
        const avail = (new Date(hist[hist.length - 1].date) - new Date(st)) / 864e5 / 30.44
        ms.push(hit ? (new Date(hit.date) - new Date(st)) / 864e5 / 30.44 : null)
        if (k === 1) rows.avail = avail
      }
      const got = ms.filter(x => x !== null).sort((a, b) => a - b)
      const y1a = (rows.y1?.[st] || []).filter(x => x != null).sort((a, b) => a - b)
      rows.push({ y1: y1a.length ? Math.round(y1a[Math.floor(y1a.length / 2)]) : null, start: st, avail: Math.round(rows.avail), months: got.length * 2 > ms.length ? Math.round(got[Math.floor(ms.length / 2)] ?? got[got.length - 1]) : null })
    }
    out.push({ id: w.id, name: w.name, rows })
  }
  console.log(JSON.stringify(out))
  process.exit(0)
}
if (process.env.ABL) {
  if (process.env.EVLOG) globalThis.EVLOG = []
  // 決まりを1つずつ外して、役に立っているかを見る（12/22 夜）：ABL=<WHATIF と同じ JSON> SEEDS=16。10年を1年ずつに切り、毎年いまの元手から始める（元手がふくらんだ後の年に引っぱられないように）。
  // 出力：設定ごとに、年ごとの増減%（順番の平均）と、月ごとの増減（log・順番の平均）。まとめは study_ablation.py
  const NS = Number(process.env.SEEDS) || 16
  const out = []
  for (const w of JSON.parse(readFileSync(process.env.ABL, 'utf-8'))) {
    const mon = {}
    const years = []
    const dd = []
    let n = 0
    for (let y = 2016; y <= 2025; y++) {
      const g = []
      for (let k = 1; k <= NS; k++) {
        SEED = k
        const P = { ...BASE, ...w.cfg, start: `${y}-11-19`, end: `${y + 1}-11-19`, order: 'random' }
        if (y === 2025) P.end = undefined
        const { hist, trades } = run(P)
        n += trades.length
        let pm = P.capital
        let pk = P.capital, md = 0, wd = 0, pe = P.capital
        for (const h of hist) { pk = Math.max(pk, h.equity); md = Math.min(md, (h.equity / pk - 1) * 100); wd = Math.min(wd, (h.equity / pe - 1) * 100); pe = h.equity }
        dd.push({ y, md, wd })
        const me = new Map()
        for (const h of hist) me.set(h.date.slice(0, 7), h.equity)
        for (const [m, e] of me) { (mon[`${y}|${m}`] ||= []).push(Math.log(e / pm)); pm = e }
        g.push(Math.log(pm / P.capital))
      }
      years.push(g.reduce((x, v) => x + v, 0) / NS * 100)
    }
    if (process.env.EVLOG) { writeFileSync(`${process.env.EVLOG}.${w.cfg.evAlloc}.json`, JSON.stringify(globalThis.EVLOG)); globalThis.EVLOG = [] }
    out.push({ name: w.name, trades: Math.round(n / NS), years, ddWorst: Math.min(...dd.map(x => x.md)), dayWorst: Math.min(...dd.map(x => x.wd)), dd: years.map((_, i) => { const l = dd.filter(x => x.y === 2016 + i).map(x => x.md); return l.reduce((x, v) => x + v, 0) / l.length }), mon: Object.fromEntries(Object.entries(mon).map(([m, a]) => [m, a.reduce((x, v) => x + v, 0) / a.length * 100])) })
    console.error(w.name)
  }
  console.log(JSON.stringify(out))
  process.exit(0)
}
const P0cap = w => w.cfg.capital ?? BASE.capital
if (process.env.TOPTR) {
  // 直近の期間で、もうけが少ない売買に偏っていないか（12/22 夜）：TOPTR=<WHATIF と同じ JSON>。順番5回。やり方ごとに、売買ごとの資産への効き（log %）の合計と、上から3件・5件を除いた合計
  const w = JSON.parse(readFileSync(process.env.TOPTR, 'utf-8'))[0]
  const [, po] = PER[PER.length - 1]
  for (let k = 1; k <= 5; k++) {
    SEED = k
    const { hist, trades } = run({ ...BASE, ...w.cfg, ...po, order: 'random' })
    const eqAt = new Map(hist.map(h => [h.date, h.equity]))
    if (k === 1) console.log('売買の項目', Object.keys(trades[0]).join(','))
    const g = {}
    for (const t of trades) (g[t.track] ||= []).push({ ...t, v: t.pnl / (eqAt.get(t.exitDate ?? t.outDate ?? t.date) ?? NaN) * 100 })
    console.log('順番', k, Object.entries(g).map(([tk, l]) => { const v = l.map(x => x.v).sort((x, y) => y - x); const sm = a => a.reduce((x, y) => x + y, 0).toFixed(1); return `${tk} ${l.length}回 合計${sm(v)} 上3除く${sm(v.slice(3))} 上5除く${sm(v.slice(5))}` }).join(' / '))
    if (process.env.TOPOUT) { (globalThis.TO ||= []).push({ k, start: hist[0].date, end: hist[hist.length - 1].date, first: P0cap(w), last: hist[hist.length - 1].equity, trades: Object.values(g).flat() }); writeFileSync(process.env.TOPOUT, JSON.stringify(globalThis.TO)) }
    if (k === 1) for (const t of (g.swing || []).sort((x, y) => y.v - x.v).slice(0, 6)) console.log('  ', t.code, t.date ?? '', t.exitDate ?? '', t.v.toFixed(1))
  }
  process.exit(0)
}
if (process.env.WHATIF) {
  // もしもの試算（記録帳の whatif 用）：WHATIF=<[{id, name, cfg}] の JSON ファイル>。でたらめな順番20回の真ん中。10年の最後の資産・年率・一番下げ・期間ごとの年率・やり方ごとの回数
  const list = JSON.parse(readFileSync(process.env.WHATIF, 'utf-8'))
  const NS = Number(process.env.SEEDS) || 20 // SEEDS：でたらめな順番の回数。SEEDS を付けると、順番ごとの年率と月ごとの増減（順番の平均）も出す（差が偶然の範囲かを見る。study_noise.py）
  const md = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
  const out = []
  for (const w of list) {
    const P0 = { ...BASE, ...w.cfg, tracks: { ...BASE.tracks, ...(w.cfg.tracks || {}) } }
    if (w.cfg.tracks) P0.tracks = w.cfg.tracks
    const per = PER.map(() => ({ c: [], d: [] }))
    const eq = []
    const monAll = {}
    const mon = []
    const yr = {}
    const idle = []
    const used = []
    const byT = {}
    let first = null
    let lastD = null
    for (let k = 1; k <= NS; k++) {
      SEED = k
      PER.forEach(([, po], j) => {
        const P = { ...P0, ...po, order: 'random' }
        if (j === 0) {
          const { hist, trades } = run(P)
          eq.push(hist[hist.length - 1].equity)
          // 月ごとの増減（%）
          const me = new Map()
          for (const h of hist) me.set(h.date.slice(0, 7), h.equity)
          let pm = P.capital
          for (const [m, e] of me) { (monAll[m] ||= []).push(Math.log(e / pm)); pm = e }
          let pe = P.capital
          const mr = [...me.values()].map(e => { const r = (e / pe - 1) * 100; pe = e; return r })
          const ms = [...mr].sort((x, y) => x - y)
          mon.push({ med: ms[Math.floor(ms.length / 2)], neg: mr.filter(x => x < 0).length / mr.length * 100, worst: ms[0], best: ms[ms.length - 1], p10: ms[Math.floor(ms.length * 0.1)], p90: ms[Math.floor(ms.length * 0.9)], first12: mr.slice(0, 12) })
          // 年ごとの増減（%）
          let py = P.capital
          const ye = new Map()
          for (const h of hist) ye.set(h.date.slice(0, 4), h.equity)
          for (const [y, e] of ye) { (yr[y] ||= []).push((e / py - 1) * 100); py = e }
          // 使っていない現金の割合（毎日の 現金 ÷ 資産 の平均%）
          idle.push(hist.reduce((a, h) => a + h.cash / h.equity, 0) / hist.length * 100)
          used.push(hist.reduce((a, h) => a + Math.min(1, h.use), 0) / hist.length * 100)
          first = hist[0].date
          lastD = hist[hist.length - 1].date
          const cnt = {}
          for (const t of trades) {
            const g = (cnt[t.track] ||= { n: 0, w: 0 })
            g.n++
            if (t.pnl > 0) g.w++
          }
          for (const [tk, g] of Object.entries(cnt)) {
            const b = (byT[tk] ||= { n: [], win: [] })
            b.n.push(g.n)
            b.win.push(g.w)
          }
        }
        const r = stats(P)
        per[j].c.push(r.cagr)
        per[j].d.push(r.mdd)
      })
    }
    const tracks = Object.fromEntries(Object.entries(byT).map(([k, g]) => { const n = [...g.n].sort((x, y) => x - y)[Math.floor(g.n.length / 2)]; const w = [...g.win].sort((x, y) => x - y)[Math.floor(g.win.length / 2)]; return [k, { trades: n, win_rate_pct: n ? Math.round(w / n * 100) : 0 }] }))
    out.push({ id: w.id, name: w.name, cfg: w.cfg, ...(process.env.SEEDS ? { seeds: per.map(x => x.c), monthlyLog: Object.fromEntries(Object.entries(monAll).map(([m, a]) => [m, a.reduce((x, y) => x + y, 0) / a.length])) } : {}), summary: { start: first, end: lastD, capital: P0.capital, equity: Math.round(md(eq)), return_pct: Math.round((md(eq) / P0.capital - 1) * 1000) / 10, cagr_pct: Math.round(md(per[0].c) * 10) / 10, max_drawdown_pct: Math.round(md(per[0].d) * 10) / 10, monthly: Object.fromEntries(['med', 'neg', 'worst', 'best', 'p10', 'p90'].map(k => [k + '_pct', Math.round(md(mon.map(m => m[k])) * 10) / 10])), periods: Object.fromEntries(PER.map(([pn], j) => [pn, { cagr_pct: Math.round(md(per[j].c) * 10) / 10, max_drawdown_pct: Math.round(md(per[j].d) * 10) / 10 }])), idle_cash_pct: Math.round(md(idle) * 10) / 10, used_day_pct: Math.round(md(used) * 10) / 10, yearly_pct: Object.fromEntries(Object.entries(yr).map(([y, a]) => [y, Math.round(md(a) * 10) / 10])), tracks } })
  }
  console.log(JSON.stringify(out, null, 1))
  process.exit(0)
}
if (process.env.PKGY) {
  // 年ごとの騰落（でたらめな順番20回の真ん中）：今 と 案B
  const cfgs = [['今', { avoid: true }], ['案B', { avoid: true, evPosPct: 50, evOrder: 'mom', ma200Cut: true, swingR: 5, swingDays: 60 }], ['案A', { avoid: true, evPosPct: 50, evOrder: 'mom', ma200Cut: true }], ['企業の行動50%だけ', { avoid: true, evPosPct: 50 }], ['50%＋20日の順', { avoid: true, evPosPct: 50, evOrder: 'mom' }], ['50%＋200日線', { avoid: true, evPosPct: 50, ma200Cut: true }]]
  const res = {}
  for (const [nm, cfg] of cfgs) {
    for (let k = 1; k <= 20; k++) {
      SEED = k
      const { hist } = run({ ...BASE, ...cfg, order: 'random' })
      const ye = {}
      for (const h of hist) ye[h.date.slice(0, 4)] = h.equity
      let prev = BASE.capital
      for (const y of Object.keys(ye).sort()) {
        ;((res[nm] ||= {})[y] ||= []).push((ye[y] / prev - 1) * 100)
        prev = ye[y]
      }
    }
  }
  const md = a => a.sort((x, y) => x - y)[10]
  for (const y of Object.keys(res['今']).sort()) console.log(`  ${y}  ` + cfgs.map(([nm]) => `${nm} ${fmt(md(res[nm][y]), 1)}%`).join('  '))
  process.exit(0)
}
if (process.env.PKG) {
  // 案ごとの年率・一番下げ・マイナスの月（でたらめな順番20回の真ん中）
  const PK = [
    ['今（本番に近い：企業の行動30%・3R・40日・1日5回）', { avoid: true }],
    ['今＋1日2回まで（本番の回数）', { avoid: true, dayMax: 2 }],
    ['案A：企業の行動50%・20日の順・200日線より下は半分', { avoid: true, evPosPct: 50, evOrder: 'mom', ma200Cut: true }],
    ['案B：案A＋5R・60日', { avoid: true, evPosPct: 50, evOrder: 'mom', ma200Cut: true, swingR: 5, swingDays: 60 }],
    ['案C：案B の企業の行動を70%', { avoid: true, evPosPct: 70, evOrder: 'mom', ma200Cut: true, swingR: 5, swingDays: 60 }],
    ['案B＋1日2回まで', { avoid: true, evPosPct: 50, evOrder: 'mom', ma200Cut: true, swingR: 5, swingDays: 60, dayMax: 2 }],
    // 前半だけで選んだ形：前半の比べ方で20組中12組以上良くなった変え方を全部（後で崩れたものも含める）。ぶつかるもの（目標なし↔5R・60日、70%↔50%）は前半の差が大きいほう
    ['前半だけで選んだ形（企業の行動70%・20日の順・200日線・5R・60日・寄指×1.03・続けて出た候補を先に）', { avoid: true, evPosPct: 70, evOrder: 'mom', ma200Cut: true, swingR: 5, swingDays: 60, evLimit: 1.03, streakFirst: true }]
  ]
  for (const [nm, cfg0] of (process.env.PKG === 'wf' ? PK.filter(([n]) => n.startsWith('今（') || n.startsWith('案B：') || n.startsWith('前半だけ')) : PK)) {
    const cfg = process.env.PKG === '3m' ? { ...cfg0, capital: 3e6 } : cfg0
    const out = PER.map(() => ({ c: [], d: [] }))
    for (let k = 1; k <= 20; k++) {
      SEED = k
      PER.forEach(([, po], j) => { const r = stats({ ...BASE, ...cfg, ...po, order: 'random' }); out[j].c.push(r.cagr); out[j].d.push(r.mdd) })
    }
    const md = a => a.sort((x, y) => x - y)[10]
    console.log(`■ ${nm}：` + PER.map(([pn], j) => `${pn} ${fmt(md(out[j].c), 1)}%／${fmt(md(out[j].d), 1)}%`).join(' ｜ '))
  }
  process.exit(0)
}
if (process.env.EVDD) {
  // 企業の行動の1銘柄の上限ごとに、でたらめな順番20回の「年率」と「一番下げたとき」と「月がマイナスの割合」の真ん中
  for (const [pct, stp] of (process.env.EVDD === 'stop' ? [[50, 0], [50, 5], [70, 0], [70, 5]] : [[30, 0], [50, 0], [70, 0], [100, 0]])) {
    const out = PER.map(() => ({ c: [], d: [], n: [] }))
    for (let k = 1; k <= 20; k++) {
      SEED = k
      PER.forEach(([, po], j) => {
        const r = stats({ ...BASE, avoid: true, evPosPct: pct, evStop: stp || undefined, ...po, order: 'random' })
        out[j].c.push(r.cagr); out[j].d.push(r.mdd); out[j].n.push(r.neg)
      })
    }
    const md = a => a.sort((x, y) => x - y)[10]
    console.log(`■ 1銘柄 ${pct}%${stp ? '・損切り−' + stp + '%' : ''}：` + PER.map(([pn], j) => `${pn} 年率 ${fmt(md(out[j].c), 1)}%・一番下げ ${fmt(md(out[j].d), 1)}%・マイナスの月 ${md(out[j].n).toFixed(0)}%`).join(' ｜ '))
  }
  process.exit(0)
}
if (process.env.PBR) {
  const PP = [['2024-09〜2025-08', { start: '2024-09-02', end: '2025-08-28' }], ['2025-08〜', { start: '2025-08-28' }]]
  for (const [nm, on] of [['PBR 2倍以上の候補を外す', { avoid: true, maxPBR: 2 }], ['PBR の低い順に買う', { avoid: true, pbrFirst: true }]]) {
    const diffs = PP.map(() => [])
    for (let k = 1; k <= 20; k++) {
      SEED = k
      PP.forEach(([, po], j) => diffs[j].push(stats({ ...BASE, ...on, ...po, order: 'random' }).cagr - stats({ ...BASE, avoid: true, ...po, order: 'random' }).cagr))
    }
    console.log(`■ ${nm}：` + PP.map(([pn], j) => { const a = diffs[j].sort((x, y) => x - y); return `${pn} 差の真ん中 ${fmt(a[10], 1)}pt（${a.filter(x => x > 0).length}/20）` }).join(' ｜ '))
  }
  process.exit(0)
}
const PB = { avoid: true, evPosPct: 50, evOrder: 'mom', ma200Cut: true, swingR: 5, swingDays: 60 }
const PC = { ...PB, evPosPct: 70 }
if (process.env.PAIRED) {
  // 同じでたらめな順番（同じ SEED）で、変更あり・なしを比べる。差の分布で、偶然ではないかを見る
  const CRV = { tracks: { ...BASE.tracks, crash: true } }
  const variants = process.env.PAIRED === 'turncap' ? [
    ['500万円・案C＋現金70%：売買代金の0.6%まで', { ...PC, swReserve: 70, capital: 5e6, evTurnCap: 0.6 }, { ...PC, swReserve: 70, capital: 5e6 }],
    ['500万円・案C＋現金70%：売買代金の1.5%まで', { ...PC, swReserve: 70, capital: 5e6, evTurnCap: 1.5 }, { ...PC, swReserve: 70, capital: 5e6 }],
    ['100万円・案B：売買代金の0.6%まで', { ...PB, evTurnCap: 0.6 }, PB]
  ] : process.env.PAIRED === 'vix' ? [
    ['案B＋VIX30以上の日はスイングを1.5倍', { ...PB, vixBoost: 1.5 }, PB],
    ['案B＋VIX30以上の日はスイングを2倍', { ...PB, vixBoost: 2 }, PB],
    ['案B＋VIX25以上の日はスイングを1.5倍', { ...PB, vixBoost: 1.5, vixAt: 25 }, PB]
  ] : process.env.PAIRED === 'reserve' ? [
    ['案B＋現金を資金の30%残す', { ...PB, swReserve: 30 }, PB],
    ['案B＋現金を資金の50%残す', { ...PB, swReserve: 50 }, PB],
    ['案C（70%）＋現金を資金の70%残す', { ...PC, swReserve: 70 }, PC]
  ] : process.env.PAIRED === 'evfirst' ? [
    ['スイング：20日以内に自社株買い・増配の株を先に', { avoid: true, evFirst: true }, { avoid: true }]
  ] : process.env.PAIRED === 'evlook' ? [
    ['企業の行動50%・5日で上げていた順', { avoid: true, evPosPct: 50, evOrder: 'mom', evLook: 5 }, { avoid: true, evPosPct: 50 }],
    ['企業の行動50%・60日で上げていた順', { avoid: true, evPosPct: 50, evOrder: 'mom', evLook: 60 }, { avoid: true, evPosPct: 50 }],
    ['企業の行動50%・20日で下げていた順（逆）', { avoid: true, evPosPct: 50, evOrder: 'rev' }, { avoid: true, evPosPct: 50 }]
  ] : process.env.PAIRED === 'evorder' ? [
    ['企業の行動50%・20日で上げていた順', { avoid: true, evPosPct: 50, evOrder: 'mom' }, { avoid: true, evPosPct: 50 }],
    ['企業の行動50%・今の種類の順の中で20日の騰落順', { avoid: true, evPosPct: 50, evOrder: 'rankmom' }, { avoid: true, evPosPct: 50 }]
  ] : process.env.PAIRED === 'ma2' ? [
    ['75日線より下の間は半分に', { avoid: true, ma200Cut: true, maDays: 75 }, { avoid: true }],
    ['100日線より下の間は半分に', { avoid: true, ma200Cut: true, maDays: 100 }, { avoid: true }],
    ['全部重ねる（企業の行動50%・5R・60日・200日線より下は半分）', { avoid: true, evPosPct: 50, swingR: 5, swingDays: 60, ma200Cut: true }, { avoid: true }]
  ] : process.env.PAIRED === 'ma200' ? [
    ['TOPIX が200日線より下の間はスイングを半分に', { avoid: true, ma200Cut: true }, { avoid: true }],
    ['200日線より下の間は止める', { avoid: true, ma200Cut: true, ddMult: 0 }, { avoid: true }]
  ] : process.env.PAIRED === 'sector' ? [
    ['同じ業種のスイングは同時に2つまで', { avoid: true, secMax: 2 }, { avoid: true }],
    ['同じ業種のスイングは同時に1つまで', { avoid: true, secMax: 1 }, { avoid: true }]
  ] : process.env.PAIRED === 'ddcut' ? [
    ['最高値から−10%の間はスイングの損の上限を半分に', { avoid: true, ddCut: 10 }, { avoid: true }],
    ['最高値から−15%の間は半分に', { avoid: true, ddCut: 15 }, { avoid: true }],
    ['最高値から−10%の間はスイングを止める', { avoid: true, ddCut: 10, ddMult: 0 }, { avoid: true }]
  ] : process.env.PAIRED === 'evstop' ? [
    ['企業の行動70%・寄値−5%の損切り（70%だけと比べて）', { avoid: true, evPosPct: 70, evStop: 5 }, { avoid: true, evPosPct: 70 }],
    ['企業の行動50%・寄値−5%の損切り（50%だけと比べて）', { avoid: true, evPosPct: 50, evStop: 5 }, { avoid: true, evPosPct: 50 }]
  ] : process.env.PAIRED === 'daymax' ? [
    ['1日の買いを2回まで（今の比べ方は5回）', { avoid: true, dayMax: 2 }, { avoid: true }],
    ['1日の買いを3回まで', { avoid: true, dayMax: 3 }, { avoid: true }],
    ['1日2回まで・企業の行動50%', { avoid: true, dayMax: 2, evPosPct: 50 }, { avoid: true, dayMax: 2 }]
  ] : process.env.PAIRED === 'evsize' ? [
    ['企業の行動は1銘柄70%まで', { avoid: true, evPosPct: 70 }, { avoid: true }],
    ['企業の行動は1銘柄100%まで', { avoid: true, evPosPct: 100 }, { avoid: true }]
  ] : process.env.PAIRED === 'events2' ? [
    ['自社株買い・増配は、下げて始まったら買わない', { avoid: true, evMinGap: 0 }, { avoid: true }]
  ] : process.env.PAIRED === 'events' ? [
    ['寄指の上限を終値×1.03に', { avoid: true, evLimit: 1.03 }, { avoid: true }],
    ['寄指の上限を終値×1.05に', { avoid: true, evLimit: 1.05 }, { avoid: true }],
    ['企業の行動は1銘柄50%まで', { avoid: true, evPosPct: 50 }, { avoid: true }],
    ['良い条件の無い自社株買いも買う', { avoid: true, evAll: true }, { avoid: true }]
  ] : process.env.PAIRED === 'tracks' ? [
    ['急騰の押し目を外す', { avoid: true, tracks: { ...BASE.tracks, surge: false } }, { avoid: true }],
    ['企業の行動を外す', { avoid: true, tracks: { ...BASE.tracks, events: false } }, { avoid: true }],
    ['スイングだけにする', { avoid: true, tracks: { events: false, surge: false, swing: true } }, { avoid: true }]
  ] : process.env.PAIRED === 'best' ? [
    ['5R・60日 ＋ 1,500円未満だけ', { avoid: true, swingR: 5, swingDays: 60, maxPrice: 1500 }, { avoid: true }],
    ['5R・60日 ＋ 1,500円未満を先に（外さない）', { avoid: true, swingR: 5, swingDays: 60, lowFirst: 1500 }, { avoid: true }]
  ] : process.env.PAIRED === 'size' ? [
    ['1回0.5%・合計は同じ（×6）・1銘柄15%', { avoid: true, riskPct: 0.5, maxOpenRiskMult: 6, maxPosPct: 15 }, { avoid: true }],
    ['1回1%・合計を2倍（×6）', { avoid: true, maxOpenRiskMult: 6 }, { avoid: true }],
    ['1回1.5%・合計は同じ（×2）', { avoid: true, riskPct: 1.5, maxOpenRiskMult: 2 }, { avoid: true }]
  ] : process.env.PAIRED === 'exits2' ? [
    ['目標5R・60日', { avoid: true, swingR: 5, swingDays: 60 }, { avoid: true }],
    ['目標3R・60日', { avoid: true, swingDays: 60 }, { avoid: true }]
  ] : process.env.PAIRED === 'exits' ? [
    ['目標なし（40日・損切りだけ）', { avoid: true, swingR: 0 }, { avoid: true }],
    ['損切り 3×ATR・目標3R', { avoid: true, stopWiden: 1.5 }, { avoid: true }],
    ['損切り 3×ATR・目標5R', { avoid: true, stopWiden: 1.5, swingR: 5 }, { avoid: true }]
  ] : process.env.PAIRED === 'repeat' ? [
    ['続いた回数の多い候補を先に買う', { avoid: true, streakFirst: true }, { avoid: true }],
    ['3回目以上の候補だけ買う', { avoid: true, streakMin: 3 }, { avoid: true }],
    ['2回目以上の候補だけ買う', { avoid: true, streakMin: 2 }, { avoid: true }]
  ] : process.env.PAIRED === 'crash' ? [
    ['急落の反発（今：1日2件・10%）', { avoid: true, ...CRV }, { avoid: true }],
    ['急落の反発（同時に2つまで・5%）', { avoid: true, crashOpenMax: 2, crashPct: 5, ...CRV }, { avoid: true }],
    ['急落の反発（1,500円以上だけ・同時に2つ・5%）', { avoid: true, crashBigOnly: true, crashOpenMax: 2, crashPct: 5, ...CRV }, { avoid: true }],
    ['急落の反発（相場全体の急落のときだけ・同時に2つ・5%）', { avoid: true, crashMktOnly: true, crashOpenMax: 2, crashPct: 5, ...CRV }, { avoid: true }],
    ['急落の反発（その株だけの急落のときだけ・同時に2つ・5%）', { avoid: true, crashIdioOnly: true, crashOpenMax: 2, crashPct: 5, ...CRV }, { avoid: true }]
  ] : process.env.PAIRED === 'price' ? [['株価3,000円以上の候補を外す', { avoid: true, maxPrice: 3000 }, { avoid: true }], ['株価1,500円以上の候補を外す', { avoid: true, maxPrice: 1500 }, { avoid: true }]] : [['避ける形を外す', { avoid: true }, { noAvoid: true }], ['目標5R', { avoid: true, swingR: 5 }, { avoid: true }], ['米国の下げ相場はスイング1件まで', { avoid: true, usBear: true }, { avoid: true }], ['つられ下げ＋ETF', { avoid: true, tracks: { ...BASE.tracks, tsurare: true, etf: true } }, { avoid: true }]]
  for (const [nm, on, off] of variants) {
    const diffs = PER.map(() => [])
    const ddd = []
    for (let k = 1; k <= 20; k++) {
      SEED = k
      PER.forEach(([, po], j) => {
        const x = stats({ ...BASE, ...on, ...po, order: 'random' })
        const y = stats({ ...BASE, ...off, ...po, order: 'random' })
        diffs[j].push(x.cagr - y.cagr)
        ;(ddd[j] ||= []).push(x.mdd - y.mdd)
      })
    }
    console.log(`■ ${nm}（同じ順番で20組。年率の差）`)
    PER.forEach(([pn], j) => {
      const a = diffs[j].sort((x, y) => x - y)
      const dd = ddd[j].sort((x, y) => x - y)
      console.log(`  ${pn}：差の真ん中 ${fmt(a[10], 1)}pt・良くなった組 ${a.filter(x => x > 0).length}/20（${fmt(a[0], 1)}〜${fmt(a[19], 1)}）・一番下げの差の真ん中 ${fmt(dd[10], 1)}pt`)
    })
  }
  process.exit(0)
}
if (process.env.ORDER) {
  const base = { ...BASE, avoid: true }
  console.log('■ 偶然の幅：スイングの候補を毎日でたらめな順に並べて20回（避ける形は外した口座）')
  const per = PER.map(() => [])
  for (let k = 1; k <= 20; k++) {
    SEED = k
    PER.forEach(([, po], j) => per[j].push(stats({ ...base, ...po, order: 'random' }).cagr))
  }
  PER.forEach(([pn], j) => {
    const a = per[j].sort((x, y) => x - y)
    console.log(`  ${pn}：年率 ${fmt(a[0], 1)}〜${fmt(a[a.length - 1], 1)}%（真ん中 ${fmt(a[10], 1)}%）`)
  })
  for (const [nm, ord] of [['買いスコアの高い順（今）', 'score'], ['売買代金の大きい順', 'turnover'], ['25日線に近い順（伸びすぎていない）', 'dip'], ['値動きの小さい順', 'lowvol']]) {
    console.log(`■ ${nm}：` + PER.map(([pn, po]) => `${pn} ${fmt(stats({ ...base, ...po, order: ord }).cagr, 1)}%`).join('  '))
  }
  process.exit(0)
}
if (process.env.CRASH) {
  steps.length = 0
  steps.push(
    ['＋避ける形を外す（比べる相手）', { avoid: true }],
    ['＋急落の反発（同時に2つまで・10%）', { avoid: true, crashOpenMax: 2, tracks: { ...BASE.tracks, crash: true } }],
    ['＋急落の反発（同時に2つまで・5%）', { avoid: true, crashOpenMax: 2, crashPct: 5, tracks: { ...BASE.tracks, crash: true } }],
    ['＋急落の反発（同時に4つまで・5%）', { avoid: true, crashOpenMax: 4, crashPct: 5, tracks: { ...BASE.tracks, crash: true } }],
    ['＋つられ下げ＋ETF＋急落の反発（同時に2つ・5%）', { avoid: true, crashOpenMax: 2, crashPct: 5, tracks: { ...BASE.tracks, crash: true, tsurare: true, etf: true } }]
  )
}
if (process.env.MORE) {
  steps.length = 0
  steps.push(
    ['今の全部入り', {}],
    ['＋避ける形を外す', { avoid: true }],
    ['＋避ける形を外す＋急落の反発', { avoid: true, tracks: { ...BASE.tracks, crash: true } }],
    ['＋避ける形を外す＋つられ下げ', { avoid: true, tracks: { ...BASE.tracks, tsurare: true } }],
    ['＋避ける形を外す＋ETF', { avoid: true, tracks: { ...BASE.tracks, etf: true } }],
    ['＋避ける形を外す＋つられ下げ＋ETF', { avoid: true, tracks: { ...BASE.tracks, tsurare: true, etf: true } }],
    ['＋避ける形を外す・急騰の押し目をやめる', { avoid: true, tracks: { events: true, swing: true } }],
    ['＋避ける形を外す・急騰の押し目をやめる＋つられ下げ＋ETF', { avoid: true, tracks: { events: true, swing: true, tsurare: true, etf: true } }]
  )
}
console.log('100万円・1回の損1%。年率（%）／一番下げたとき（%）／マイナスの月の割合\n')
for (const [name, o] of steps) {
  const P = { ...BASE, ...o }
  const cells = PER.map(([pn, po]) => {
    const r = stats({ ...P, ...po })
    return `${pn} ${fmt(r.cagr, 1)}%／${fmt(r.mdd, 0)}%／${r.neg.toFixed(0)}%`
  })
  console.log(`■ ${name}`)
  console.log('  ' + cells.join('   '))
  const r10 = stats(P)
  console.log('  やり方ごと（10年）：' + Object.entries(r10.byT).map(([k, g]) => `${k} ${g.n}回 ${fmt(g.pnl / 1e4, 0)}万円`).join('・'))
}
