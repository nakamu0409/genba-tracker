// 題名が「自己株式の取得枠設定」「自己株式の取得に関するお知らせ」など、isBuybackTitle に入らない自社株買いの開示の PDF を取る（12/22 本人「題名が違うで外すの本当にいいの？」）
// 使い方: node kabu-lens/research/fetch_waku_pdfs.mjs → waku_pdfs.json（gitignore。途中から再開できる）。{ "<コード>|<日付>": { url, title, text } }
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isBuybackTitle } from '../../.claude/scripts/kabu-lens.mjs'
export const isWakuTitle = t => {
  const s = String(t || '')
  if (isBuybackTitle(s)) return false
  if (!/(自己株式|自己の株式)/.test(s) || !/取得/.test(s)) return false
  return !/(公開買付|特定の株主|子会社が保有|延長|事後調整|ＣＢ|CB|補足|取得状況|結果|終了|完了|経過|ToSTNeT|ＴｏＳＴＮｅＴ|立会外|訂正|消却|処分)/.test(s)
}
const file = new URL('./waku_pdfs.json', import.meta.url)
const out = existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : {}
const ir = JSON.parse(readFileSync(new URL('./irevents.json', import.meta.url), 'utf-8'))
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
const curl = (url, outPath) => new Promise(res => {
  const args = ['-sS', '-L', '--fail', '--max-time', '40', '-A', UA, url]
  if (outPath) args.push('-o', outPath)
  const p = spawn('curl', args); const chunks = []
  p.stdout.on('data', d => chunks.push(d))
  p.on('close', st => res(st === 0 ? (outPath ? true : Buffer.concat(chunks).toString('utf-8')) : null))
})
const byCode = {}
for (const [c, list] of Object.entries(ir)) {
  if (!Array.isArray(list)) continue
  for (const r of list) if (isWakuTitle(r.title) && (!r.time || r.time >= '15:00')) (byCode[c] ||= []).push(r.date)
}
const todo = Object.keys(byCode).filter(c => byCode[c].some(d => !(`${c}|${d}` in out)))
console.error('銘柄', todo.length, '件', Object.values(byCode).flat().length)
const tmp = mkdtempSync(join(tmpdir(), 'wpdf-'))
let n = 0
const worker = async w => {
  while (todo.length) {
    const c = todo.shift()
    const html = await curl(`https://irbank.net/${c}/ir`)
    if (!html) continue
    const links = []
    for (const m of html.matchAll(/title="[^"|]*\| ([^"]*?)（(\d{4})\/(\d{2})\/(\d{2}) [0-9:]+提出）" href="\/[0-9A-Z]+\/(\d+)"/g)) {
      const title = m[1].replace(/&amp;/g, '&')
      if (isWakuTitle(title)) links.push({ date: `${m[2]}-${m[3]}-${m[4]}`, ymd: `${m[2]}${m[3]}${m[4]}`, id: m[5], title })
    }
    for (const d of byCode[c]) {
      const key = `${c}|${d}`
      if (key in out) continue
      const l = links.find(x => x.date === d)
      if (!l) { out[key] = { url: null, text: null }; continue }
      const url = `https://f.irbank.net/pdf/${l.ymd}/${l.id}.pdf`
      const pp = join(tmp, `${w}.pdf`)
      const ok = await curl(url, pp)
      const text = ok ? (spawnSync('pdftotext', ['-layout', '-l', '2', pp, '-'], { encoding: 'utf-8' }).stdout || '').slice(0, 5000) : null
      out[key] = { url, title: l.title, text }
      await new Promise(r => setTimeout(r, 250))
    }
    if (++n % 20 === 0) { writeFileSync(file, JSON.stringify(out)); console.error('done', n) }
    await new Promise(r => setTimeout(r, 350))
  }
}
await Promise.all([worker(0), worker(1), worker(2)])
writeFileSync(file, JSON.stringify(out))
rmSync(tmp, { recursive: true, force: true })
const v = Object.values(out)
console.log('件', v.length, 'PDF の文字あり', v.filter(x => x.text).length)
