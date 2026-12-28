// 自社株買いの途中経過（自己株式の取得状況）の PDF を取る（12/22 本人「2 やるか」。買い進みの速さ・残りの枠で、その後が変わるか）
// 使い方: node kabu-lens/research/fetch_bb_progress.mjs [分母=3] [余り=0] → bb_progress.json（gitignore。途中から再開できる）。{ "<コード>|<日付>": { url, title, text } }
// 会社を無作為に（コードのハッシュで）分け、並べ替えて取る。途中で止めても片寄らない
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
export const isProgressTitle = t => /自己株式/.test(t || '') && /(取得状況|途中経過)/.test(t) && !/(公開買付|ToSTNeT|ＴｏＳＴＮｅＴ|立会外|結果|終了|完了|訂正|消却|処分)/.test(t)
const [M, K] = [Number(process.argv[2] || 3), Number(process.argv[3] || 0)]
const file = new URL('./bb_progress.json', import.meta.url)
const out = existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : {}
const ir = JSON.parse(readFileSync(new URL('./irevents.json', import.meta.url), 'utf-8'))
const h = c => parseInt(createHash('md5').update(c).digest('hex').slice(0, 8), 16)
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
const run = (cmd, args) => new Promise(res => {
  const p = spawn(cmd, args); const ch = []
  p.stdout.on('data', d => ch.push(d)); p.stderr.resume()
  p.on('error', () => res(null)); p.on('close', st => res(st === 0 ? Buffer.concat(ch).toString('utf-8') : null))
})
const curl = (url, o) => run('curl', ['-sS', '-L', '--fail', '--max-time', '40', '-A', UA, url, ...(o ? ['-o', o] : [])])
const by = {}
for (const [c, l] of Object.entries(ir)) if (Array.isArray(l) && h(c) % M === K) for (const r of l) if (isProgressTitle(r.title)) (by[c] ||= []).push(r.date)
const todo = Object.keys(by).filter(c => by[c].some(d => !(`${c}|${d}` in out))).sort((a, b) => h('x' + a) - h('x' + b))
console.error('銘柄', todo.length, '件', Object.values(by).flat().length)
const tmp = mkdtempSync(join(tmpdir(), 'bbp-'))
let n = 0
const worker = async w => {
  while (todo.length) {
    const c = todo.shift()
    const html = await curl(`https://irbank.net/${c}/ir`)
    if (!html) { console.error('ng', c); continue }
    const L = {}
    for (const m of html.matchAll(/title="[^"|]*\| ([^"]*?)（(\d{4})\/(\d{2})\/(\d{2}) [0-9:]+提出）" href="\/[0-9A-Z]+\/(\d+)"/g)) if (isProgressTitle(m[1])) L[`${m[2]}-${m[3]}-${m[4]}`] ||= { ymd: m[2] + m[3] + m[4], id: m[5], title: m[1] }
    for (const d of by[c]) {
      const key = `${c}|${d}`, l = L[d]
      if (key in out) continue
      if (!l) { out[key] = { url: null, text: null }; continue }
      const url = `https://f.irbank.net/pdf/${l.ymd}/${l.id}.pdf`, pp = join(tmp, `${w}.pdf`)
      const ok = await curl(url, pp)
      out[key] = { url, title: l.title, text: ok === null ? null : ((await run('pdftotext', ['-layout', '-l', '2', pp, '-'])) || '').replace(/[ \u3000]{2,}/g, '  ').slice(0, 2500) }
      await new Promise(r => setTimeout(r, 200))
    }
    if (++n % 10 === 0) { writeFileSync(file, JSON.stringify(out)); console.error('done', n, Object.keys(out).length) }
  }
}
await Promise.all([0, 1, 2].map(worker))
writeFileSync(file, JSON.stringify(out)); rmSync(tmp, { recursive: true, force: true })
const v = Object.values(out); console.log('件', v.length, '文字あり', v.filter(x => x.text).length)
