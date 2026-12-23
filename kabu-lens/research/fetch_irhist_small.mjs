// 12/24：小さい会社（irevents2.json）の決算発表の日。lib_signals の「決算と別の日」の判定に使う（irhist_small.json。決算短信の行だけ）
// 使い方: node kabu-lens/research/fetch_irhist_small.mjs コードの配列.json （3つずつ取る。途中でやめても続きから）
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { execFile } from 'node:child_process'
const codes = JSON.parse(readFileSync(process.argv[2], 'utf-8')), file = new URL('./irhist_small.json', import.meta.url)
const out = existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : {}
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
const strip = t => String(t ?? '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()
const get = u => new Promise(res => execFile('curl', ['-sS', '-L', '--fail', '--max-time', '25', '-A', UA, u], { encoding: 'utf-8', maxBuffer: 1 << 26 }, (e, o) => res(e ? null : o)))
const todo = codes.filter(c => !out[c]?.length); let n = 0, bad = 0
const work = async () => {
  for (let c; (c = todo.shift());) {
    const h = await get(`https://irbank.net/${c}`); if (!h) { bad++; continue }
    const t = (h.match(/<table[\s\S]*?<\/table>/g) || []).find(x => x.includes('提出日') && x.includes('区分')) || ''
    out[c] = (t.match(/<tr[\s\S]*?<\/tr>/g) || []).map(tr => [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => strip(m[1])))
      .filter(td => td.length >= 4 && /^\d{4}\/\d{2}\/\d{2}$/.test(td[0]) && (/^([1-4]Q|通期)$/.test(td[2]) || /決算短信/.test(td[3]))).map(td => ({ date: td[0].replace(/\//g, '-'), time: td[1], kind: td[2], title: td[3].slice(0, 30) }))
    if (++n % 60 === 0) { writeFileSync(file, JSON.stringify(out)); console.error('done', n, 'bad', bad) }
    await new Promise(r => setTimeout(r, 300))
  }
}
await Promise.all([work(), work(), work()])
writeFileSync(file, JSON.stringify(out)); console.log('取れた', n, '失敗', bad, '行', Object.values(out).flat().length)
