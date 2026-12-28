// 記録帳の universe-wide.json（20日平均の売買代金1億円以上の東証の株）を作り直す。月に1回ほど。約1分
// （12/22。11/16 に作った一覧から、ソニーＧ・三井住友ＦＧ・ＮＥＣ など、1億円以上の会社が516社抜けていたため）
// 使い方: NODE_USE_ENV_PROXY=1 node kabu-lens/research/make_universe.mjs <今の universe-wide.json> <書き出す先>
//   株探の売買代金ランキング（東P・東S・東G）で今日3,000万円以上の会社と、今の一覧の会社を候補にし、Yahoo の日足の20日平均で決める。
//   1ページでも読めない・大きい会社が抜けている・数が大きく減ったときは書き出さずに止まる。書き出したら、Artifact の publish の files で記録帳に入れる
import { readFileSync, writeFileSync } from 'node:fs'
const [oldFile, outFile] = process.argv.slice(2)
if (!oldFile || !outFile) { console.error('使い方: make_universe.mjs <今の一覧> <書き出す先>'); process.exit(1) }
const old = JSON.parse(readFileSync(oldFile, 'utf-8'))
const die = m => { console.error('止めた：' + m); process.exit(1) }
const wait = ms => new Promise(r => setTimeout(r, ms))
const get = async url => {
  let st
  for (let k = 0; k < 3; k++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(12000) })
      if (r.ok) return await r.text()
      st = r.status
      if (st === 404) break
    } catch (e) { st = e.message }
    await wait(600 * (k + 1))
  }
  throw new Error(`${st} ${url}`)
}
const pool = (items, n, f) => { let i = 0; return Promise.all(Array.from({ length: n }, async () => { while (i < items.length) await f(items[i++]) })) }
const cell = s => s.replace(/<[^>]+>/g, '').trim()
const rank = new Map()
const page = async p => {
  const s = await get(`https://kabutan.jp/warning/trading_value_ranking?market=0&capitalization=-1&stc=&stm=0&page=${p}`)
  let n = 0
  for (const t of s.slice(s.indexOf('stock_table')).split('<tr>').slice(2)) {
    const code = t.match(/\/stock\/\?code=([0-9A-Z]{4})"/)?.[1]
    if (!code) continue
    n++
    const td = [...t.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map(x => cell(x[1]))
    if (/^東[ＰＳＧ]$/.test(td[2])) rank.set(code, { name: td[1], value: Number(td[9].replace(/,/g, '')) * 1e6 })
  }
  if (!n) throw new Error(`ランキングの ${p} ページを読めない`)
}
await page(1).catch(e => die(e.message))
await pool(Array.from({ length: 149 }, (_, i) => i + 2), 4, async p => { await page(p); await wait(100) }).catch(e => die(e.message))
if (!(Math.min(...[...rank.values()].map(x => x.value)) < 5e7)) die('ランキングが 5,000万円より下まで取れていない（ページの数を増やす）')
const names = new Map([...old.map(x => [x.code, x.name]), ...[...rank].map(([c, x]) => [c, x.name])])
const codes = [...new Set([...old.map(x => x.code), ...[...rank].filter(([, x]) => x.value >= 3e7).map(([c]) => c)])]
const rows = [], bad = []
await pool(codes, 10, async code => {
  try {
    const x = JSON.parse(await get(`https://query1.finance.yahoo.com/v8/finance/chart/${code}.T?range=3mo&interval=1d`)).chart.result[0]
    const q = x.indicators.quote[0]
    const v = (x.timestamp || []).map((_, j) => q.close[j] !== null && q.volume[j] !== null ? q.close[j] * q.volume[j] : null).filter(z => z !== null).slice(-20)
    if (v.length) rows.push({ code, name: names.get(code), avg: v.reduce((a, b) => a + b, 0) / v.length })
  } catch (e) { bad.push(`${code} ${names.get(code)}（${e.message.slice(0, 40)}）`) }
})
if (bad.length > codes.length * 0.01) die(`日足を取れない会社が多い：${bad.length}社`)
const list = rows.filter(x => x.avg >= 1e8).sort((a, b) => b.avg - a.avg)
const has = new Set(list.map(x => x.code)), was = new Set(old.map(x => x.code))
const miss = [...rank].sort((a, b) => b[1].value - a[1].value).slice(0, 300).filter(([c]) => !has.has(c)).map(([c, x]) => `${c} ${x.name}`)
if (miss.length > 5) die('売買代金の上位300社から抜けが多い：' + miss.join('、'))
if (list.length < was.size * 0.8) die(`数が減りすぎ：${was.size} → ${list.length}`)
writeFileSync(outFile, JSON.stringify(list.map(({ code, name }) => ({ code, name }))))
console.log(JSON.stringify({ old: was.size, now: list.length, added: list.filter(x => !was.has(x.code)).length, removed: [...was].filter(c => !has.has(c)).length, top300_missing: miss, failed: bad }))
