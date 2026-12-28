// 増配・株式分割を、本番と同じ条件で1件ずつ調べ直す（2026-12-22 本人の了承）。決まりは変えない
//   増配：寄指×1.02・その日の引け・売買代金5,000万円以上／★決算増配：×1.10・引け／株式分割：×1.02・5日目の引け・−8%の損切り・1億円以上
// 使い方: REVUP=1 ORDERS=1 KDAY=divup SPDIV=1 SMALL=1 SMALL_FLOOR=5e7 node study_div_split_check.mjs
//   net＝売りのすべり0.1%を引いた1回の%。ex＝同じ期間の 1306 を引いた差。t は同じ日の回をひとまとまりにして計算
import { readFileSync } from 'node:fs'
import { newRuleCheck, dayT } from './stat_check.mjs'
import { loadAll, mean, fmt, SPLIT_DATE, SLIP } from './lib_signals.mjs'
const D = loadAll({ withSwing: false })
const D2 = loadAll({ withSwing: false, withSmall: true, evMinTurn: 5e7 })
const stocks = { ...D2.stocks, ...D.stocks }
const evs = [...D.events, ...D2.events.filter(e => D2.stocks[e.code].turn[e.i] < 1e8 && e.kind !== 'split').map(e => ({ ...e, small: true }))]
const bx = new Map(D.bench.map(b => [b.date, b]))
const T = {}
for (const f of ['../irevents.json', '../irevents2.json']) try { for (const [c, l] of Object.entries(JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf-8')))) for (const r of l || []) T[`${c}|${r.date}`] = (T[`${c}|${r.date}`] || '') + ' ' + r.title } catch {}
const rows = []
const seen = new Set()
let tried = {}
for (const e of evs) {
  if (e.kind !== 'divup' && e.kind !== 'split') continue
  if (e.kday && e.kind !== 'divup') continue
  const k = `${e.code}|${e.date}|${e.kind}`
  if (seen.has(k)) continue
  seen.add(k)
  const B = (stocks[e.code]).bars
  const b = B[e.i + 1]
  if (!b || b.h === b.l) continue
  const g = e.kday ? 'kday' : e.kind
  tried[g] = (tried[g] || 0) + 1
  if (b.o > e.close * (e.kday ? 1.10 : 1.02)) continue
  let x = b.c, xd = b.date
  if (e.kind === 'split') {
    const stop = b.o * 0.92
    let done = false
    for (let q = e.i + 1; q < Math.min(B.length, e.i + 6); q++) {
      if (B[q].l <= stop) { x = Math.min(stop, q > e.i + 1 ? B[q].o : stop); xd = B[q].date; done = true; break }
      x = B[q].c; xd = B[q].date
      if (q === e.i + 5) done = true
    }
    if (!done) continue
  }
  const net = (x * (1 - SLIP) / b.o - 1) * 100
  const m0 = bx.get(b.date), m1 = bx.get(xd)
  if (!m0 || !m1) continue
  rows.push({ g, d: b.date, gap: (b.o / e.close - 1) * 100, net, ex: net - (m1.c / m0.o - 1) * 100, small: !!e.small, dow: (new Date(b.date) - new Date(e.date)) / 864e5 >= 3, tt: T[`${e.code}|${e.date}`] || '' })
}
const tstat = (a, k) => dayT(a.map(r => ({ d: r.d, v: r[k] })))
const line = (name, a) => {
  if (a.length < 15) return console.log(name, a.length, '少ない')
  const h = f => fmt(mean(a.filter(f).map(r => r.ex)))
  const s = a.map(r => r.net).sort((p, q) => q - p)
  console.log(`${name} | ${a.length}回 | 勝${(a.filter(r => r.net > 0).length / a.length * 100).toFixed(0)}% | net ${fmt(mean(s))} t${tstat(a, 'net').toFixed(1)} | ex ${fmt(mean(a.map(r => r.ex)))} t${tstat(a, 'ex').toFixed(1)} | 前半${h(r => r.d <= SPLIT_DATE)} 後半${h(r => r.d > SPLIT_DATE)} 直近${h(r => r.d >= '2025-11-14')} | 上位5回を除く ${fmt(mean(s.slice(5)))}`)
}
console.log('候補の数', tried)
const dv = rows.filter(r => r.g === 'divup')
line('増配 全部', dv)
line('　特別・記念', dv.filter(r => /特別配当|記念/.test(r.tt)))
line('　累進・配当方針', dv.filter(r => /累進|配当方針|株主還元方針/.test(r.tt)))
line('　自社株買いも同じ日', dv.filter(r => /自己株式/.test(r.tt) && /取得/.test(r.tt)))
line('　株式分割も同じ日', dv.filter(r => /株式分割/.test(r.tt)))
line('　上方修正も同じ日', dv.filter(r => /(業績予想|上方).*修正/.test(r.tt)))
line('　増配だけ', dv.filter(r => !/特別配当|記念|累進|配当方針|株主還元方針|自己株式|株式分割|業績予想|上方/.test(r.tt)))
line('　休みをはさむ', dv.filter(r => r.dow))
line('　小さい会社', dv.filter(r => r.small))
line('　寄りが終値以下', dv.filter(r => r.gap <= 0))
line('　寄りが終値より上', dv.filter(r => r.gap > 0))
line('★決算増配', rows.filter(r => r.g === 'kday'))
const sp = rows.filter(r => r.g === 'split')
line('株式分割 5日', sp)
line('　増配も同じ日', sp.filter(r => /増配|特別配当|記念配当/.test(r.tt)))
line('　分割だけ', sp.filter(r => !/増配|特別配当|記念配当/.test(r.tt)))
line('　寄りが終値以下', sp.filter(r => r.gap <= 0))
console.log('合格の目安（1306との差）')
for (const [n, g] of [['増配', 'divup'], ['★決算増配（見出しで選ぶ前）', 'kday'], ['株式分割', 'split']]) { const r = newRuleCheck(rows.filter(x => x.g === g).map(x => ({ d: x.d, v: x.ex }))); console.log(n, `t${r.t.toFixed(1)} 半分${fmt(r.half)} 期間${r.periods.map(x => fmt(x)).join('／')} → ${r.pass ? '合格' : '足りない'}`) }
