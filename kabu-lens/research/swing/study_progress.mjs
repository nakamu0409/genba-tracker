// 12/22 候補の検証：四半期までの伸び（経常・最終の前年比%）が、会社の今期の予想の伸びより大きい会社は、次の決算で上方修正が出やすいか。先に買って稼げるか。
// ・見出しは ../kessan.json（株探の決算の見出し。約2年・約1,440社）。値動きは ../wide.json、全体は bench1306.json
// ・gap ＝ 四半期の累計の伸び% − 今期の予想の伸び%。どちらも、その見出しが出た時点で分かる数字だけを使う
// ・売買：buy20＝次の決算の20営業日前の寄り（次の決算日は実際の日を使う＝予定日を正しく知っていたとみる甘めの試算）
import { readFileSync } from 'node:fs'
import { fmt, mean, median } from './lib_signals.mjs'
const K = JSON.parse(readFileSync(new URL('../kessan.json', import.meta.url), 'utf-8'))
const W = JSON.parse(readFileSync(new URL('../wide.json', import.meta.url), 'utf-8'))
// 桁のおかしい日（2026-03-30・31 が約1/10）は、前の正しい日から±30%を超える日として除く（lib_signals と同じ）
const B = new Map()
let prevB = null
for (const b of JSON.parse(readFileSync(new URL('./bench1306.json', import.meta.url), 'utf-8'))) {
  if (prevB && (b.c / prevB.c > 1.3 || b.c / prevB.c < 0.7)) continue
  B.set(b.date, b)
  prevB = b
}
const COST = 0.2
const z = s => s.replace(/[，,]/g, '')
export function growth(t, head) {
  const m = z(t).match(new RegExp(head + '(経常|最終)[はがを](?:一転)?(?:([\\d.]+)％(増|減)|([\\d.]+)倍増|微(増|減))'))
  if (!m) return null
  return { item: m[1], g: m[2] ? (m[3] === '増' ? +m[2] : -m[2]) : m[4] ? (+m[4] - 1) * 100 : 0 }
}
const rows = []
for (const [code, list] of Object.entries(K)) {
  const bars = (W[code]?.d || []).map(([date, o, h, l, c, v]) => ({ date, o, h, l, c, v })).filter(b => b.o > 0 && b.c > 0)
  if (bars.length < 200) continue
  const L = [...list].sort((a, b) => (a.t < b.t ? -1 : 1))
  let plan = null
  L.forEach((r, i) => {
    const title = r.title.replace(/^.*?、/, '')
    if (/^今期(経常|最終)/.test(title)) {
      const g = growth(title, '^今期')
      const up = z(title).match(/^今期(経常|最終)を([\d.]+)％(上方|下方)修正/)
      if (up) plan = plan && plan.item === up[1] ? { item: plan.item, g: ((1 + plan.g / 100) * (1 + (up[3] === '上方' ? 1 : -1) * up[2] / 100) - 1) * 100 } : null
      else plan = g
      return
    }
    const q = growth(title, '^(?:\\d+-\\d+月期\\([123]Q(?:累計)?\\)|上期)')
    if (!q || !plan || plan.item !== q.item) return
    const nx = L[i + 1]
    if (!nx || (new Date(nx.t) - new Date(r.t)) / 864e5 > 130) return
    const nt = nx.title.replace(/^.*?、/, '')
    const quarter = /1Q/.test(title) ? 1 : /3Q/.test(title) ? 3 : 2
    const at = bars.findIndex(b => b.date > r.t.slice(0, 10)) // 発表の翌営業日
    const j = bars.findIndex(b => b.date >= nx.t.slice(0, 10)) // 次の決算の日
    if (at < 1 || j < 0 || j + 1 >= bars.length || j - 20 < at) return
    let turn = 0
    for (let k = j - 40; k < j - 20; k++) turn += (bars[k]?.c || 0) * (bars[k]?.v || 0) / 20
    if (turn < 1e8) return
    const late = nx.t.slice(11) >= '15:00'
    const ex = (a, b, kb) => { const x = B.get(bars[a].date), y = B.get(bars[b].date); return x && y ? (kb === 'o' ? bars[b].o / bars[a].o - y.o / x.o : bars[b].c / bars[a].o - y.c / x.o) * 100 - COST : NaN }
    rows.push({ code, t: r.t, quarter, gap: q.g - plan.g, g: q.g, up: /^今期.*(上方修正|一転.*増益に)/.test(nt), dn: /^今期.*(下方修正|減益に)/.test(nt), before: ex(j - 20, j - 1, 'c'), thru: late ? ex(j - 20, j + 1, 'o') : ex(j - 20, j, 'c'), eve: late ? ex(j, j + 1, 'o') : ex(j - 1, j, 'c'), post20: ex(at, at + 20 < bars.length ? at + 20 : bars.length - 1, 'c') })
  })
}
const cut = '2025-11-01'
const H = { 前半: rows.filter(r => r.t < cut), 後半: rows.filter(r => r.t >= cut) }
const B1 = [['全部', () => true], ['gap 0未満', r => r.gap < 0], ['0〜20', r => r.gap >= 0 && r.gap < 20], ['20〜50', r => r.gap >= 20 && r.gap < 50], ['50以上', r => r.gap >= 50]]
for (const q of [0, 1, 2, 3]) {
  console.log('\n' + (q ? `今回が${q}Q` : '全部の四半期'))
  for (const [n, f] of B1) {
    const o = [n.padEnd(8)]
    for (const [h, R] of Object.entries(H)) {
      const s = R.filter(r => (!q || r.quarter === q) && f(r)); const m = k => { const a = s.map(r => r[k]).filter(Number.isFinite); return a.length ? `${fmt(mean(a))}/${fmt(median(a))}` : '—' }
      o.push(`${h} ${s.length}回 上方${(100 * mean(s.map(r => +r.up))).toFixed(0)}% 下方${(100 * mean(s.map(r => +r.dn))).toFixed(0)}% | 20日前→決算前 ${m('before')} | またぐ ${m('thru')} | 決算だけ ${m('eve')} | 発表後20日 ${m('post20')}`)
    }
    console.log(o.join('\n         '))
  }
}
