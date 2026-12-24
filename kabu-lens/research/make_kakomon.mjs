// 記録帳の「過去問」タブの問題を作る（12/24 本人「面白いかもね」）。会社名と日付をかくして、発表の中身と前の日までの日足だけを見せ、
// 翌朝の寄指で買うか見送るかを選ぶ。答え＝翌日の寄り→引け%。
// 使い方: KDAY=buyback node --max-old-space-size=6000 kabu-lens/research/make_kakomon.mjs 出力.json
// 選び方：自社株買い（開示の本文があるもの）と増配。売買代金1億円以上・15時以降・決算と別の日・翌朝の寄指で買えた日だけ。種（SEED）を決めたでたらめで選ぶ（結果を見て選ばない）
import { readFileSync, writeFileSync } from 'node:fs'
import { loadAll } from './swing/lib_signals.mjs'
import { parseBuybackPdf } from '../../.claude/scripts/kabu-lens.mjs'
const J = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf-8'))
const { stocks, bench, events } = loadAll({ withSwing: false })
const pdfs = J('./buyback_pdfs.json'), div = J('./div_detail.json')
const master = new Map(); const jm = J('./jq_master.json')
for (const a of Object.values(jm)) for (const m of a) master.set(m.Code.slice(0, 4), m)
const nq = J('./world/IXIC.json').chart.result[0]
const nd = nq.timestamp.map((t, i) => ({ date: new Date((t - 5 * 3600) * 1000).toISOString().slice(0, 10), c: nq.indicators.quote[0].close[i] })).filter(x => x.c > 0)
const ndq = d => { let j = -1; for (let x = 0; x < nd.length && nd[x].date < d; x++) j = x; return j > 0 ? Math.round((nd[j].c / nd[j - 1].c - 1) * 1000) / 10 : null }
const bi = new Map(bench.map((b, i) => [b.date, i]))
let seed = 20261224; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 開示の「理由」の段落。会社名が残りそうなら null */
function reasonOf(text, names) {
  let t = text.normalize('NFKC').replace(/\s+/g, '')
  const m = t.match(/(?:取得(?:を行う|する|を行なう)?(?:の)?理由|取得の目的|取得を行う目的)[)\]】]?[::]?(.{15,400}?)(?:[(]?[2二][.).、)]|取得に係る事項|取得の内容|■)/)
  if (!m) return null
  let s = m[1].replace(/^[.、。::・]+/, '')
  for (const n of names) if (n) s = s.replace(new RegExp(esc(n), 'g'), '当社')
  if (/[(]?(?:証券)?コード|株式会社|ホールディングス|\d{4}年/.test(s)) return null
  return s.length > 130 ? s.slice(0, 128) + '…' : s
}

/** 取得する期間（開示の本文から）。日付は答えのヒントになるので出さず、発表から始まるまでの日数と長さ（日）だけ返す。読めなければ null */
function periodOf(text, date) {
  const t = text.normalize('NFKC').replace(/\s+/g, '').replace(/元年/g, '1年').replace(/年(\d{1,2})月末日?/g, '年$1月99日').replace(/同年/g, '')
  const Y = (g, y) => (g === '令和' ? 2018 : g === '平成' ? 1988 : 0) + Number(y)
  const D = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5, d0 = Date.parse(date) / 864e5
  const re = /(令和|平成)?(\d{1,4})年(\d{1,2})月(\d{1,2})日(?:[((][^))]{1,6}[))])?(?:から|より|[~〜～\-‐−–—―ー])(?:(令和|平成)?(\d{1,4})年)?(?:(\d{1,2})月)?(\d{1,2})日/g
  for (const i of [...t.matchAll(/取得(?:する|の|を行う)?(?:期間|期日|日程)|買付(?:け)?期間/g)].map(m => m.index)) {
    re.lastIndex = i; const m = re.exec(t); if (!m || m.index - i > 60) continue
    const y1 = Y(m[1], m[2]), a = D(y1, +m[3], +m[4]), b = D(m[6] ? Y(m[5], m[6]) : y1, +(m[7] || m[3]), +Math.min(+m[8], new Date(Date.UTC(m[6] ? Y(m[5], m[6]) : y1, +(m[7] || m[3]), 0)).getUTCDate()))
    if (a >= d0 - 1 && a - d0 <= 120 && b >= a && b - a <= 800) return { s: a - d0, n: b - a + 1 }
  }
  return null
}

const out = { bbBuy: [], bbSkip: [], bbKday: [], div: [] }
const LAST = '2026-09-30'
for (const e of events) {
  if ((e.kind !== 'buyback' && e.kind !== 'divup') || e.date > LAST) continue
  const B = stocks[e.code].bars, a = B[e.i], b = B[e.i + 1]
  if (!b || b.h === b.l || e.i < 60) continue
  const jumps = B.slice(e.i - 59, e.i + 1).some((x, k, s) => k && (x.c / s[k - 1].c > 1.45 || x.c / s[k - 1].c < 0.6)); if (jumps) continue // 分割などで日足がつながらないもの
  const m = master.get(e.code)
  const nm = (m?.CoName || stocks[e.code].name || '').normalize('NFKC').replace(/\s/g, '')
  const q = { k: e.kind === 'buyback' ? 'b' : 'd', t: e.time, sec: m?.S17Nm || null, turn: Math.round(stocks[e.code].turn[e.i] / 1e8 * 10) / 10 }
  let lim = 1.02
  if (e.kind === 'buyback') {
    const p = pdfs[`${e.code}|${e.date}`]; if (!p?.text) continue
    const x = parseBuybackPdf(p.text); if (x.method === 'ToSTNeT' || !(x.pct > 0) || x.pct > 30) continue
    const size = x.pct >= 2 ? 1 : 0, sc = e.score + size
    q.pct = r2(x.pct); q.yen = x.amount_oku ? Math.round(x.amount_oku * 10) / 10 : null; q.pur = x.purpose || null
    q.why = reasonOf(p.text, [nm, nm.replace(/ホールディングス|グループ/g, '')])
    if (/取得(?:する|の|を行う)?期間.{0,60}?売出/.test(p.text.normalize('NFKC').replace(/\s+/g, ''))) q.of = 1 // 株式の売出しと一緒（期間は売出しの値段が決まってからなので読まない）
    const pr = q.of ? null : periodOf(p.text, e.date)
    if (pr) { q.per = pr.n; q.ps = pr.s; if (q.yen && q.turn) q.pd = r1(q.yen / Math.max(1, pr.n * 245 / 365) / q.turn * 100) } // pd＝毎日同じだけ買うとしたときの、ふだんの売買代金に対する割合%
    q.rep = null // 下で入れる
    q.rule = sc >= 2 || ((x.purpose === 'return' || x.purpose === 'ma') && e.score >= 1) ? 1 : 0
    q.sc = sc
    if (e.kday) { q.kd = 1; q.rule = 0 } // 決算と同じ日は、今の決まりでは買わない
    lim = x.pct >= 2 && stocks[e.code].turn[e.i] < 3e8 ? 1.08 : 1.04
  } else {
    const d = div[`${e.code}|${e.date}|${e.time}`]; if (!(d?.now > d?.prev) || !(d.prev > 0) || d.now / d.prev > 6) continue
    q.up = r1((d.now / d.prev - 1) * 100); 
    q.rule = 1; q.sc = null
  }
  if (b.o > a.c * lim) continue // 寄指で買えない日
  let m25 = 0; for (let k = e.i - 24; k <= e.i; k++) m25 += B[k].c / 25
  q.d25 = r1((a.c / m25 - 1) * 100); q.r5 = r1((a.c / B[e.i - 5].c - 1) * 100); q.nq = ndq(b.date)
  if (q.k === 'b') q.rep = !!(e.score - (e.time < '15:30' ? 1 : 0) - (a.c < m25 ? 1 : 0) === 0)
  const s = 1000 / a.c, f = x => [x.o, x.h, x.l, x.c].map(v => Math.round(v * s))
  q.c = B.slice(e.i - 59, e.i + 1).map(f); q.n = f(b)
  const j = bi.get(b.date)
  q.gap = r2((b.o / a.c - 1) * 100); q.oc = r2((b.c / b.o - 1) * 100); q.mk = j ? r2((bench[j].c / bench[j].o - 1) * 100) : null
  q.name = m?.CoName || stocks[e.code].name; q.code = e.code; q.date = e.date
  q.id = `${e.code}-${e.date.replace(/-/g, '')}-${q.k}`
  out[q.k === 'd' ? 'div' : q.kd ? 'bbKday' : q.rule ? 'bbBuy' : 'bbSkip'].push(q)
}
const N = { bbBuy: 160, bbSkip: 80, bbKday: 100, div: 80 }
const PER = 2 // 1つの会社は種類ごとに2問まで
const pick = []
for (const k of Object.keys(N)) {
  const a = shuffle(out[k].filter(q => q.k === 'd' || q.why)), used = new Map(), g = []
  for (const q of a) { if (g.length >= N[k]) break; const u = used.get(q.code) || 0; if (u >= PER) continue; used.set(q.code, u + 1); g.push(q) }
  const av = x => r2(x.reduce((s, q) => s + q.oc, 0) / x.length)
  console.log(k, '元', out[k].length, '平均', av(out[k]), '選んだ', g.length, '平均', av(g), '勝ち', r1(g.filter(q => q.oc > 0).length / g.length * 100))
  pick.push(...g)
}
for (const q of pick) if (q.of) q.rule = 0 // 本番の決まりは、同じ日に売出しを出した会社を見送る。選び方（くじ）が変わらないように、選んだあとで直す
shuffle(pick)
writeFileSync(process.argv[2], JSON.stringify({ made: '2026-12-24', n: pick.length, q: pick }))
