// 12/24 本人の問い（過去問をやっていて）：会社が1日に買う量（総額 ÷ 取得期間の営業日 ÷ ふだんの売買代金）で、自社株買いの次の日の成績は変わるか。SMALL=1 で小さい会社も
// 区切りは前半だけの値で3等分してから、後半・直近で確かめる
import { readFileSync } from 'node:fs'
import { buybackPeriod as periodOf, parseBuybackPdf } from '../../../.claude/scripts/kabu-lens.mjs'
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const { stocks, bench, events } = loadAll({ withSwing: false, withSmall: !!process.env.SMALL, evMinTurn: 5e7 })
const J = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf-8')), D = J('../bb_detail.json'), P = J('../buyback_pdfs.json')
const bi = new Map(bench.map((b, i) => [b.date, i])), per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2)
const R = []; let all = 0
for (const e of events) {
  if (e.kind !== 'buyback') continue
  const d = { ...(D[`${e.code}|${e.date}|${e.time}`] || {}) }; const tx = P[`${e.code}|${e.date}`]?.text
  if (tx) { const x = parseBuybackPdf(tx), y = periodOf(tx, e.date); if (/取得(?:する|の|を行う)?期間.{0,60}?売出/.test(tx.normalize('NFKC').replace(/\s+/g, ''))) continue; d.amountOku = x.amount_oku ?? d.amountOku; d.days = y?.n ?? d.days; d.pct = d.pct ?? x.pct; if (!d.method) d.method = x.method }
  if (d?.method === 'ToSTNeT') continue
  const B = stocks[e.code].bars, a = B[e.i], b = B[e.i + 1]; if (!b || b.h === b.l) continue
  const T = stocks[e.code].turn[e.i], hot = d?.pct >= 2 && T < 3e8
  if (b.o > a.c * (hot ? 1.08 : 1.04)) continue
  const j = bi.get(b.date); if (!j) continue
  all++; if (!(d?.amountOku > 0) || !(d?.days > 1) || d.days > 800) continue
  const amt = d.amountOku * 1e8, wd = Math.max(1, d.days * 245 / 365), oc = (b.c / b.o - 1) * 100
  R.push({ p: per(e.date), day: b.date, rule: e.score + (d.pct >= 2 ? 1 : 0) >= 2 || (e.score >= 1 && tx && /^(return|ma)$/.test(parseBuybackPdf(tx).purpose || '')), pct: d.pct, days: d.days, T, pace: amt / wd / T * 100, tot: amt / T, oc, ex: oc - (bench[j].c / bench[j].o - 1) * 100 })
}
console.log('買えた自社株買い', all, 'うち金額と期間が分かる', R.length)
const line = (n, a) => { if (a.length < 12) return console.log(n, a.length, '少ない'); const m = mean(a.map(r => r.ex)), sd = Math.sqrt(mean(a.map(r => (r.ex - m) ** 2))); console.log(n.padEnd(26), a.length, '平均', fmt(mean(a.map(r => r.oc))), '全体比', fmt(m), 't', (m / sd * Math.sqrt(a.length)).toFixed(1), '勝ち', Math.round(a.filter(r => r.oc > 0).length / a.length * 100) + '%', [0, 1, 2].map(p => { const b = a.filter(r => r.p === p); return fmt(mean(b.map(r => r.oc))) + '(' + b.length + ')' }).join('／')) }
for (const [gn, G] of [['全部', R], ['決まりで買う（目的の決まりも）', R.filter(r => r.rule)], ['決まりで見送る', R.filter(r => !r.rule)]]) {
  console.log('\n== ' + gn); line('全体', G)
  for (const [k, n] of [['pace', '1日の買い（売買代金の%）'], ['tot', '総額÷1日の売買代金'], ['days', '期間（日）']]) {
    const s = R.filter(r => r.p === 0).map(r => r[k]).sort((a, b) => a - b), q1 = s[Math.floor(s.length / 3)], q2 = s[Math.floor(s.length * 2 / 3)]
    console.log('- ' + n, '区切り', q1.toFixed(1), q2.toFixed(1)); line('  小', G.filter(r => r[k] < q1)); line('  中', G.filter(r => r[k] >= q1 && r[k] < q2)); line('  大', G.filter(r => r[k] >= q2))
  }
  for (const [lo, hi] of [[0, 2], [2, 5], [5, 10], [10, 20], [20, 1e9]]) line(`  1日の買い ${lo}〜${hi > 1e8 ? '' : hi}%`, G.filter(r => r.pace >= lo && r.pace < hi))
}
console.log('\n== 割合が同じくらいの中で（取得の割合2%以上／未満）')
for (const [n, f] of [['2%以上', r => r.pct >= 2], ['2%未満', r => r.pct < 2]]) for (const [m, g] of [['1日10%以上', r => r.pace >= 10], ['1日10%未満', r => r.pace < 10]]) line(n + '・' + m, R.filter(r => f(r) && g(r)))

console.log('\n== 決まりで買うものを、割合2%以上かと1日の買い10%で')
for (const [n, f] of [['2%以上', r => r.pct >= 2], ['2%未満', r => r.pct < 2]]) for (const [m, g] of [['1日10%以上', r => r.pace >= 10], ['1日10%未満', r => r.pace < 10], ['6か月以内', r => r.days <= 184], ['6か月超', r => r.days > 184]]) line(n + '・' + m, R.filter(r => r.rule && f(r) && g(r)))
