// 業種の勢いで企業の行動の成績が変わるか（11/30 本人の希望：半導体の会社の自社株買いが、半導体に資金が向いた日に寄り→引けで強かった）
// 業種：J-Quants の17業種（../jq_master.json の S17Nm）。業種の値動き：17業種ETF（../sector.json の etf）。
// 勢い＝発表の日（引け後の発表なので、その日まで）の業種ETFの騰落 − 1306 の騰落。1日・5日・20日の3つ。
// 売り買い：今の本番どおり、翌日の寄指（自社株買い×1.04・増配×1.02）で買えた日の寄り→引け（全体との差%）。期間：前半／後半／直近
// 分け方は先に決めた：勢いの順位で 上位3割（強い）・真ん中・下位3割（弱い）。翌日の業種の騰落（買った日の業種の強さ）も参考に出す（その日の朝には分からない）
// 結果（11/30。寄り→引け 全体との差%、前半／後半／直近）：朝の時点で分かる業種の勢い（発表日1日・5日・20日）では、3つの期間そろって良くなる分け方が無い。
//  自社株買い・良い条件2つ以上：全部 +0.41／+0.59／+1.11、業種5日 強い +0.69／+0.45／+1.36・弱い +0.16／+1.03／+1.93、業種20日 弱い −0.20／+1.37／+1.53（向きがそろわない）
//  効くのは「買った日にその業種が強かったか」（その日の朝には分からない）：自社株買い全部で 強い +0.48／+0.96／+1.21、弱い −0.11／−0.06／−0.02。増配も 強い +1.54／+1.46／+1.31
//  → 決まりは変えない。業種の強さを朝に当てられる目安（前の晩の米国の同じ業種など）があれば効く、という次の案
import { readFileSync } from 'node:fs'
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const BB = '2025-11-14', per = d => (d < SPLIT_DATE ? 0 : d < BB ? 1 : 2)
const SEC = JSON.parse(readFileSync(new URL('../sector.json', import.meta.url), 'utf-8')).etf
const M = JSON.parse(readFileSync(new URL('../jq_master.json', import.meta.url), 'utf-8'))
const s17 = {}
for (const l of Object.values(M)) for (const r of l) if (r.S17Nm && r.S17Nm !== 'その他') s17[r.Code.slice(0, 4)] = r.S17Nm
const { stocks, bench, events } = loadAll({ withSwing: false })
const bi = new Map(bench.map((b, i) => [b.date, i]))
const sm = Object.fromEntries(Object.entries(SEC).map(([n, a]) => [n, { m: new Map(a.map((b, i) => [b.date, i])), a }]))
const secRet = (n, d, h) => { const s = sm[n]; const i = s?.m.get(d), k = bi.get(d); if (i === undefined || k === undefined || i < h || k < h) return null; return (s.a[i].c / s.a[i - h].c - 1) * 100 - (bench[k].c / bench[k - h].c - 1) * 100 }
const R = []
let noSec = 0
for (const e of events) {
  if (e.kind !== 'buyback' && e.kind !== 'divup') continue
  const n = s17[e.code]; if (!n || !sm[n]) { noSec++; continue }
  const B = stocks[e.code].bars, k = e.i + 1
  if (!B[k] || B[k].h === B[k].l) continue
  const lim = B[e.i].c * (e.kind === 'buyback' ? 1.04 : 1.02)
  if (B[k].o > lim) continue
  const k1 = bi.get(B[k].date); if (k1 === undefined) continue
  const d = B[e.i].date
  R.push({ kind: e.kind, s2: e.kind === 'buyback' && (e.score ?? 0) >= 2, p: per(d), sec: n,
    m1: secRet(n, d, 1), m5: secRet(n, d, 5), m20: secRet(n, d, 20), nx: secRet(n, B[k].date, 1),
    o2c: (B[k].c / B[k].o - 1) * 100 - (bench[k1].c / bench[k1].o - 1) * 100 })
}
console.log(`買えた日 ${R.length}回（業種が分からず除いた ${noSec}）。寄り→引け 全体との差%（前半／後半／直近（回数））`)
const row = (name, a) => console.log(`  ${name.padEnd(22)} ${[0, 1, 2].map(p => { const b = a.filter(r => r.p === p); return `${fmt(mean(b.map(r => r.o2c)))}(${b.length})` }).join('／')}`)
for (const [kn, f] of [['自社株買い・良い条件2つ以上', r => r.s2], ['自社株買い・全部', r => r.kind === 'buyback'], ['増配', r => r.kind === 'divup']]) {
  const a = R.filter(f)
  console.log(`■ ${kn}`)
  row('全部', a)
  for (const key of ['m1', 'm5', 'm20', 'nx']) {
    const v = a.map(r => r[key]).filter(x => x != null).sort((x, y) => x - y)
    const lo = v[Math.floor(v.length * 0.3)], hi = v[Math.floor(v.length * 0.7)]
    const lab = { m1: '業種 発表日1日', m5: '業種 5日', m20: '業種 20日', nx: '（参考）買った日の業種' }[key]
    row(`${lab} 強い`, a.filter(r => r[key] != null && r[key] >= hi))
    row(`${lab} 真ん中`, a.filter(r => r[key] != null && r[key] > lo && r[key] < hi))
    row(`${lab} 弱い`, a.filter(r => r[key] != null && r[key] <= lo))
  }
}
