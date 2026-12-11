// 前の晩の米国の同じ業種で、企業の行動の翌日の寄り→引けが変わるか（11/30 本人の希望。study_sector_event.mjs の続き：買った日に業種が強いと良いが、朝には分からない → 朝に分かる「前の晩の米国」で当てられるか）
// 先に決めたこと：本命は 電機・精密 × SOX（米国の半導体指数）。参考として17業種すべてを米国の業種ETFに当てる（下の US）。
// 米国の値：日本の買う日 D の朝に分かる、D より前の日付の米国の最後の1日の騰落（%）。そのまま（絶対）と、S&P500 との差（相対）の2つ。
// 売り買い：今の本番どおり、翌日の寄指（自社株買い×1.04・増配×1.02）で買えた日の寄り→引け（全体との差%）。分け方：米国の値の順位で上位3割／真ん中／下位3割。期間：前半／後半／直近
// 米国の業種ETFは ../world/<ティッカー>.json（Yahoo の日足10年。gitignore）
// 結果（11/30。寄り→引け 全体との差%、前半／後半／直近（回数））：
//  本命 電機・精密×SOX（自社株買いだけ）：全部 +0.76／+0.39／+1.09（38／58／16）、SOXが弱い夜 −0.12／−0.18／+0.83（12／17／5）＝3つとも全部より悪いが回数が少なすぎる。強い夜 +1.58／+0.04／+2.32（後半は悪い）
//  17業種すべて・良い条件2つ以上：全部 +0.42／+0.60／+1.11、米国の同じ業種が弱い夜（そのまま）+0.17／+0.17／−1.12（65／56／6）、（S&P500との差）−0.02／+0.44／+0.45 ＝3つとも悪い
//  17業種すべて・自社株買いと増配：全部 +0.26／+0.44／+0.50、S&P500との差で弱い夜 +0.14／+0.21／+0.38 ＝3つとも少し悪いが、まだプラス（外すと稼ぐ回が減る）
//  強い夜を選んでも良くならない（強い・真ん中・弱いで、良いのは真ん中のことが多い）→ 決まりは変えない。使うなら「現金が足りず選ぶとき、米国の同じ業種が弱かった夜の候補を後回しにする」順番の案（口座全体で未確認）
import { readFileSync } from 'node:fs'
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const BB = '2025-11-14', per = d => (d < SPLIT_DATE ? 0 : d < BB ? 1 : 2)
const US = { 食品: 'XLP', エネルギー資源: 'XLE', '建設・資材': 'XLB', '素材・化学': 'XLB', 医薬品: 'XLV', '自動車・輸送機': 'XLY', '鉄鋼・非鉄': 'SLX', 機械: 'XLI', '電機・精密': 'SOX', '情報通信・サービスその他': 'XLK', '電力・ガス': 'XLU', '運輸・物流': 'IYT', '商社・卸売': 'XLI', 小売: 'XRT', 銀行: 'KBE', '金融（除く銀行）': 'XLF', 不動産: 'XLRE' }
const load = t => { const r = JSON.parse(readFileSync(new URL(`../world/${t}.json`, import.meta.url), 'utf-8')).chart.result[0]; const c = r.indicators.quote[0].close; const out = []; r.timestamp.forEach((ts, i) => { if (c[i] != null) out.push({ d: new Date((ts - 4 * 3600) * 1000).toISOString().slice(0, 10), c: c[i] }) }); return out.map((x, i) => ({ d: x.d, r: i ? (x.c / out[i - 1].c - 1) * 100 : null })).filter(x => x.r != null) }
const SPX = load('GSPC')
const ser = Object.fromEntries([...new Set(Object.values(US))].map(t => [t, load(t)]))
const spxOf = new Map(SPX.map(x => [x.d, x.r]))
// 日本の日 D の前の米国の最後の日
const lastBefore = (a, D) => { let lo = 0, hi = a.length - 1, ans = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m].d < D) { ans = m; lo = m + 1 } else hi = m - 1 } return ans < 0 ? null : a[ans] }
const M = JSON.parse(readFileSync(new URL('../jq_master.json', import.meta.url), 'utf-8'))
const s17 = {}
for (const l of Object.values(M)) for (const r of l) if (r.S17Nm && r.S17Nm !== 'その他') s17[r.Code.slice(0, 4)] = r.S17Nm
const { stocks, bench, events } = loadAll({ withSwing: false })
const bi = new Map(bench.map((b, i) => [b.date, i]))
const R = []
for (const e of events) {
  if (e.kind !== 'buyback' && e.kind !== 'divup') continue
  const n = s17[e.code], t = US[n]; if (!t) continue
  const B = stocks[e.code].bars, k = e.i + 1
  if (!B[k] || B[k].h === B[k].l) continue
  if (B[k].o > B[e.i].c * (e.kind === 'buyback' ? 1.04 : 1.02)) continue
  const k1 = bi.get(B[k].date); if (k1 === undefined) continue
  const u = lastBefore(ser[t], B[k].date); if (!u || u.d < B[e.i].date) continue
  const sp = spxOf.get(u.d)
  R.push({ kind: e.kind, s2: e.kind === 'buyback' && (e.score ?? 0) >= 2, p: per(B[e.i].date), sec: n, abs: u.r, rel: sp == null ? null : u.r - sp,
    o2c: (B[k].c / B[k].o - 1) * 100 - (bench[k1].c / bench[k1].o - 1) * 100 })
}
const row = (name, a) => console.log(`  ${name.padEnd(20)} ${[0, 1, 2].map(p => { const b = a.filter(r => r.p === p); return `${fmt(mean(b.map(r => r.o2c)))}(${b.length})` }).join('／')}`)
const split3 = (name, a, key) => { const v = a.map(r => r[key]).filter(x => x != null).sort((x, y) => x - y); const lo = v[Math.floor(v.length * 0.3)], hi = v[Math.floor(v.length * 0.7)]; row(`${name} 強い`, a.filter(r => r[key] != null && r[key] >= hi)); row(`${name} 真ん中`, a.filter(r => r[key] != null && r[key] > lo && r[key] < hi)); row(`${name} 弱い`, a.filter(r => r[key] != null && r[key] <= lo)) }
console.log('寄り→引け 全体との差%（前半／後半／直近（回数））')
for (const [kn, f] of [['【本命】電機・精密 × SOX（自社株買い・増配）', r => r.sec === '電機・精密'], ['電機・精密 × SOX（自社株買いだけ）', r => r.sec === '電機・精密' && r.kind === 'buyback'], ['17業種すべて（自社株買い・増配）', () => true], ['17業種すべて（自社株買い・良い条件2つ以上）', r => r.s2], ['17業種すべて（増配）', r => r.kind === 'divup']]) {
  const a = R.filter(f)
  console.log(`■ ${kn}`)
  row('全部', a)
  split3('米国そのまま', a, 'abs')
  split3('米国−S&P500', a, 'rel')
}
