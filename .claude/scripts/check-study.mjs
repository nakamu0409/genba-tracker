#!/usr/bin/env node
// 検証の点検：1回ごとの結果（JSONL か JSON の配列）に、数字をゆがめるものが混ざっていないかを見る。
// 使い方: node check-study.mjs <ファイル...> --value <結果%の項目> [--vs <比べる項目>] [--code code] [--date date] [--price price] [--where 項目=値]
//   項目は a.b の形で中まで指定できる。--vs を付けると「value − vs」を点検する。
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const get = (o, path) => path.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o)
const mean = a => a.reduce((s, x) => s + x, 0) / a.length
const share = (rows, key) => {
  const n = new Map()
  for (const r of rows) n.set(r[key], (n.get(r[key]) || 0) + 1)
  const [name, count] = [...n].sort((a, b) => b[1] - a[1])[0]
  return { name, count, pct: count / rows.length * 100, kinds: n.size }
}

/** 日ごとにまとめた t（同じ日の回は一緒に動くので、1回ずつ数えると t が大きく出すぎる） */
export function dayT(rows) {
  const m = mean(rows.map(r => r.v)), g = new Map()
  for (const r of rows) g.set(r.date, (g.get(r.date) || 0) + r.v - m)
  const se = Math.sqrt([...g.values()].reduce((s, x) => s + x * x, 0)) / rows.length
  return se ? m / se : 0
}

/** rows: [{code, date, price, v}]。marks は {level: 'NG'|'注意'|'OK', name, text} の配列 */
export function checkStudy(rows) {
  const marks = [], add = (level, name, text) => marks.push({ level, name, text })
  const bad = rows.filter(r => !Number.isFinite(r.v) || !r.code || !r.date).length
  const ok = rows.filter(r => Number.isFinite(r.v) && r.code && r.date)
  if (!ok.length) return { n: 0, marks: [{ level: 'NG', name: '読めた回', text: '1回も読めない（項目の名前を確かめる）' }] }
  const n = ok.length, m = mean(ok.map(r => r.v)), t = dayT(ok), dir = Math.sign(m)
  const f = x => (x >= 0 ? '+' : '') + x.toFixed(2)
  add(bad ? '注意' : 'OK', '欠け', `読めない行 ${bad}`)
  add(n < 60 ? 'NG' : n < 200 ? '注意' : 'OK', '件数', `${n}回`)

  const seen = new Set(); let dup = 0
  for (const r of ok) { const k = [r.code, r.date, r.price, r.v].join('|'); seen.has(k) ? dup++ : seen.add(k) }
  add(dup ? '注意' : 'OK', '重なり', `同じ銘柄・日・値段・結果が ${dup}回`)

  const c = share(ok, 'code'), d = share(ok, 'date')
  add(c.pct > 5 ? 'NG' : 'OK', '1銘柄にかたより', `いちばん多い ${c.name} が ${c.count}回（${c.pct.toFixed(1)}%・全${c.kinds}銘柄）`)
  add(d.pct > 10 ? '注意' : 'OK', '1日にかたより', `いちばん多い ${d.name} が ${d.count}回（${d.pct.toFixed(1)}%・全${d.kinds}日）`)

  const priced = ok.filter(r => r.price > 0)
  if (!priced.length) add('注意', '安すぎる株', '値段が無いので確かめられない')
  else {
    const low = priced.filter(r => r.price < 80), rest = ok.filter(r => !(r.price < 80))
    add(low.length > n * 0.02 ? 'NG' : low.length ? '注意' : 'OK', '安すぎる株', `80円未満が ${low.length}回（1円で1.25%以上動く）` + (low.length && rest.length ? `。外すと平均 ${f(m)} → ${f(mean(rest.map(r => r.v)))}%` : ''))
  }
  const big = ok.filter(r => Math.abs(r.v) > 35)
  add(big.length ? '注意' : 'OK', '大きすぎる動き', `±35%を超える回が ${big.length}回` + (big.length ? `（例 ${big.slice(0, 3).map(r => `${r.code} ${r.date} ${f(r.v)}%`).join('、')}）。分割や株価のまちがいでないか足を見る` : ''))

  const s = [...ok].sort((a, b) => (b.v - a.v) * dir), k = Math.max(1, Math.round(n * 0.01))
  const cut = s.length > k ? mean(s.slice(k).map(r => r.v)) : 0
  add(Math.sign(cut) !== dir || Math.abs(cut) < Math.abs(m) / 2 ? '注意' : 'OK', '少数の当たり', `いちばん効いた1%（${k}回）を外すと ${f(m)} → ${f(cut)}%`)

  const days = [...new Set(ok.map(r => r.date))].sort()
  const per = [0, 1, 2].map(i => {
    const a = days[Math.floor(days.length * i / 3)], z = days[Math.floor(days.length * (i + 1) / 3)]
    return ok.filter(r => r.date >= a && (z === undefined || r.date < z)).map(r => r.v)
  }).map(a => (a.length ? mean(a) : 0))
  add(per.every(x => Math.sign(x) === dir) ? 'OK' : 'NG', '3つの期間', `日で3等分：${per.map(f).join('／')}%`)
  add(Math.abs(t) >= 3 ? 'OK' : '注意', '確かさ', `日ごとにまとめた t ${t.toFixed(1)}（目安 3.0 以上）`)
  return { n, mean: m, t, periods: per, marks }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = [], opt = { code: 'code', date: 'date', price: 'price' }, where = []
  for (let a = process.argv.slice(2), i = 0; i < a.length; i++) {
    if (a[i] === '--where') where.push(a[++i].split('='))
    else if (a[i].startsWith('--')) opt[a[i].slice(2)] = a[++i]
    else files.push(a[i])
  }
  if (!files.length || !opt.value) { console.error('使い方: node check-study.mjs <ファイル...> --value <項目> [--vs <項目>] [--code c] [--date d] [--price p] [--where 項目=値]'); process.exit(2) }
  const raw = files.flatMap(f => { const s = readFileSync(f, 'utf8').trim(); return s.startsWith('[') ? JSON.parse(s) : s.split('\n').filter(Boolean).map(l => JSON.parse(l)) })
    .filter(r => where.every(([k, v]) => String(get(r, k)) === v))
  const r = checkStudy(raw.map(x => ({ code: get(x, opt.code), date: get(x, opt.date), price: get(x, opt.price), v: get(x, opt.value) - (opt.vs ? get(x, opt.vs) : 0) })))
  console.log(`${opt.value}${opt.vs ? ' − ' + opt.vs : ''}：${r.n}回` + (r.n ? ` 平均 ${r.mean.toFixed(2)}%` : ''))
  for (const x of r.marks) console.log(`${x.level === 'OK' ? '○' : x.level === 'NG' ? '✕' : '△'} ${x.name}：${x.text}`)
  process.exitCode = r.marks.some(x => x.level === 'NG') ? 1 : 0
}
