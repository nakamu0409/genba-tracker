// 出来高の4つの形（2026-12-29 本人が送った X の図解：上抜け・クライマックス・枯れ・ためこみ）を日本株の10年で数える。決まりは変えない
//   形の線は図解に書いてある数字のまま（数字の無い所は1通りだけ決めた）。形が出た日の翌日の寄りで買い、5・10・20日目の引けで売る。すべり0.1%、1306 との差、t は同じ日をまとめる
//   もう1つ：企業の行動（自社株買い・増配など）の前の日までに形があると、翌日の寄り→引けが良いか
// 使い方: node study_volume_forms.mjs
import { dayT } from './stat_check.mjs'
import { loadAll, mean, fmt, SPLIT_DATE, SLIP } from './lib_signals.mjs'
const D = loadAll({ withSwing: false }), bx = new Map(D.bench.map(b => [b.date, b])), R = {}, EV = {}, H = [5, 10, 20]
const evs = {}; for (const e of D.events) (evs[e.code] ||= []).push(e)
const add = (o, k, r) => (o[k] ||= []).push(r)
for (const [code, s] of Object.entries(D.stocks)) {
  const B = s.bars, n = B.length, pre = { c: [0], v: [0] }
  for (let i = 0; i < n; i++) { pre.c.push(pre.c[i] + B[i].c); pre.v.push(pre.v[i] + B[i].v) }
  const av = (k, a, b) => (pre[k][b] - pre[k][a]) / (b - a) // a〜b-1 の平均
  const hi = (a, b) => { let m = -1; for (let i = a; i < b; i++) if (B[i].h > m) m = B[i].h; return m }, lo = (a, b) => { let m = 1e9; for (let i = a; i < b; i++) if (B[i].l < m) m = B[i].l; return m }
  const last = {}, F = Array(n)
  for (let i = 130; i < n - 1; i++) {
    if (!(s.turn[i] >= 1e8) || B[i].c < 80) continue
    const x = B[i], v20 = av('v', i - 20, i), rg = x.h - x.l; if (!(v20 > 0) || !(rg > 0)) continue
    const f = [], vr = x.v / v20, H40 = hi(i - 40, i), L40 = lo(i - 40, i), base = H40 / L40 - 1, pos = (x.c - x.l) / rg
    const dry = av('v', i - 20, i) < av('v', i - 60, i - 20) * 0.8
    const c60 = x.c / B[i - 60].c - 1
    if (x.c > H40 && vr >= 1.5) { f.push('上抜け（40日の高値・出来高1.5倍）'); if (base <= 0.15 && dry && vr >= 2 && x.c > x.o && av('c', i - 19, i + 1) > av('c', i - 49, i + 1)) f.push('　理想形（狭いもみ合い＋出来高が細る＋2倍）') }
    if (x.c > H40 && vr < 1) f.push('　比べる相手：出来高が少ない上抜け')
    if (c60 <= -0.2 && vr >= 3 && x.l <= L40 && pos >= 0.5) f.push('売りクライマックス（60日−20%・3倍・下ひげ）')
    if (c60 >= 0.4 && vr >= 3 && x.h >= H40 && pos <= 0.4) f.push('買いクライマックス（60日+40%・3倍・上ひげ）')
    const b20 = hi(i - 19, i + 1) / lo(i - 19, i + 1) - 1
    if (b20 <= 0.08 && av('v', i - 9, i + 1) < av('v', i - 69, i - 9) * 0.6) f.push(B[i - 20].c / B[i - 80 < 0 ? 0 : i - 80].c - 1 >= 0.15 ? '枯れ（上げたあとの横ばい）' : '枯れ（そのほか）')
    if (B[i - 40].c / B[i - 100].c - 1 <= -0.15 && base <= 0.15) { let u = 0, d = 0; for (let k = i - 39; k <= i; k++) B[k].c > B[k - 1].c ? u += B[k].v : B[k].c < B[k - 1].c ? d += B[k].v : 0; if (u > d * 1.5) f.push('ためこみ（下げたあとの横ばい・上げた日に出来高）') }
    F[i] = f
    for (const k of f) {
      if (last[k] > i - 20) continue; last[k] = i
      const b = B[i + 1]; if (b.h === b.l) continue
      const m0 = bx.get(b.date), ex = {}; for (const q of H) { const y = B[i + q], m1 = y && bx.get(y.date); if (m0 && m1) ex[q] = (y.c * (1 - SLIP) / b.o - 1) * 100 - (m1.c / m0.o - 1) * 100 }
      add(R, k, { d: b.date, ex })
    }
  }
  for (const e of evs[code] || []) {
    const b = B[e.i + 1]; if (!b || b.h === b.l || (e.kind === 'buyback' && e.score < 2) || !['buyback', 'divup', 'order'].includes(e.kind) || b.o > e.close * (e.kind === 'buyback' ? 1.04 : 1.02)) continue
    const m = bx.get(b.date); if (!m || !F[e.i]) continue
    const r = { d: b.date, ex: { 1: (b.c * (1 - SLIP) / b.o - 1) * 100 - (m.c / m.o - 1) * 100 } }
    add(EV, '全部', r); let any = false
    for (const [nm, re] of [['枯れ', /枯れ/], ['上抜け', /^上抜け/], ['ためこみ', /ためこみ/]]) { let h = false; for (let k = Math.max(130, e.i - 5); k <= e.i; k++) if (F[k]?.some(z => re.test(z))) h = true; if (h) { add(EV, '直前5日に ' + nm, r); any = true } }
    if (!any) add(EV, '形なし', r)
  }
}
const cell = (a, q) => { const v = a.filter(r => r.ex[q] !== undefined).map(r => ({ d: r.d, v: r.ex[q] })), m = f => { const z = v.filter(f); return `${fmt(mean(z.map(x => x.v)))}(${z.length})` }; return `全${m(() => 1)} t${v.length > 9 ? dayT(v).toFixed(1) : '-'} 前${m(x => x.d <= SPLIT_DATE)} 後${m(x => x.d > SPLIT_DATE)} 直${m(x => x.d >= '2025-11-14')}` }
for (const [k, a] of Object.entries(R)) { console.log(k, new Set(a.map(r => r.d)).size + '日'); for (const q of H) console.log(`   ${q}日 ${cell(a, q)}`) }
console.log('■ 企業の行動（翌日の寄り→引け）'); for (const [k, a] of Object.entries(EV)) console.log(k, cell(a, 1))
