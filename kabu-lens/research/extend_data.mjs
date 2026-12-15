// 調べもののデータの値段を、きのうまで足す（研究の日の始めに使う）
//   wide.json・wide_small.json：Yahoo の 3か月の日足から、最後の日より後の日を足す
//   swing/bench1306.json（TOPIX の ETF）：同じく足す
//   world/GSPC・SOX・VIX：10年の日足で入れ替える
// 使い方: node kabu-lens/research/extend_data.mjs [最後の日 YYYY-MM-DD（省略するときのうの日付・日本時間）]
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
const root = new URL('.', import.meta.url).pathname
const UNTIL = process.argv[2] || new Date(Date.now() + 9 * 3600e3 - 864e5).toISOString().slice(0, 10)
const rd = x => Math.round(x * 10) / 10
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function chart(sym, range) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=${range}&interval=1d`
  for (let k = 0; k < 3; k++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) })
      if (res.status === 404) return null
      if (!res.ok) throw new Error(String(res.status))
      return await res.json()
    } catch { await sleep(1000 * (k + 1)) }
  }
  return null
}
const bars = j => {
  const r = j?.chart?.result?.[0]; if (!r?.timestamp) return []
  const q = r.indicators.quote[0], out = []
  r.timestamp.forEach((ts, i) => {
    if (q.open[i] == null || q.close[i] == null || !(q.volume[i] > 0)) return
    out.push({ ts, d: new Date((ts + 9 * 3600) * 1000).toISOString().slice(0, 10), o: rd(q.open[i]), h: rd(q.high[i]), l: rd(q.low[i]), c: rd(q.close[i]), v: q.volume[i] })
  })
  return out
}
async function wideFile(name) {
  const P = join(root, name); if (!existsSync(P)) return console.log(`- ${name} がない`)
  const w = JSON.parse(readFileSync(P, 'utf-8'))
  const codes = Object.keys(w).filter(c => w[c]?.d?.length)
  let ok = 0, add = 0
  const one = async c => {
    const j = await chart(`${c}.T`, '3mo'); if (!j) return
    const last = w[c].d.at(-1)[0]
    for (const b of bars(j)) if (b.d > last && b.d <= UNTIL) { w[c].d.push([b.d, b.o, b.h, b.l, b.c, b.v]); add++ }
    ok++
  }
  for (let i = 0; i < codes.length; i += 12) await Promise.all(codes.slice(i, i + 12).map(one))
  writeFileSync(P, JSON.stringify(w))
  console.log(`○ ${name}: ${ok}/${codes.length} 銘柄、${add} 本足した（${UNTIL} まで）`)
}
async function bench() {
  const P = join(root, 'swing/bench1306.json'), b = JSON.parse(readFileSync(P, 'utf-8'))
  const j = await chart('1306.T', '3mo'); if (!j) return console.log('× bench1306 取れない')
  const last = b.at(-1).date; let add = 0
  for (const x of bars(j)) if (x.d > last && x.d <= UNTIL) { b.push({ ts: x.ts, date: x.d, o: x.o, h: x.h, l: x.l, c: x.c, v: x.v }); add++ }
  writeFileSync(P, JSON.stringify(b))
  console.log(`○ bench1306: ${add} 本足した`)
}
async function world() {
  for (const [f, sym] of [['GSPC', '^GSPC'], ['SOX', '^SOX'], ['VIX', '^VIX']]) {
    const j = await chart(sym, '10y')
    if (j?.chart?.result?.[0]?.timestamp?.length > 1000) { writeFileSync(join(root, `world/${f}.json`), JSON.stringify(j)); console.log(`○ world/${f}`) } else console.log(`× world/${f} 取れない（前のまま）`)
  }
}
await bench(); await world(); await wideFile('wide.json'); await wideFile('wide_small.json')
