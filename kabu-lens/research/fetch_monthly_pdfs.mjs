// 月次の PDF を、会社ごとに年度の最後の月の分だけ取る（1年分の前年比の表が載っていることが多い）。fetch_monthly_titles.mjs のあとに
// 使い方: node kabu-lens/research/fetch_monthly_pdfs.mjs → monthly_pdfs.json（gitignore。途中から再開できる）。{ "<コード>|<日付>": { fy: "YYYY-MM"（年度の最後の月）, title, text } }
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const rd = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf-8'))
const T = rd('./monthly_titles.json'), H = rd('./irhist_all.json'), file = new URL('./monthly_pdfs.json', import.meta.url)
const out = existsSync(file) ? rd('./monthly_pdfs.json') : {}
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
const run = (cmd, a) => new Promise(res => { const p = spawn(cmd, a), b = []; p.stdout.on('data', d => b.push(d)); p.stderr.resume(); p.on('close', s => res(s === 0 ? Buffer.concat(b).toString('utf-8') : null)) })
const prev = d => { let [y, m] = d.split('-').map(Number); if (--m < 1) { m = 12; y-- } return `${y}-${String(m).padStart(2, '0')}` }
const todo = []
for (const [c, l] of Object.entries(T)) {
  if (l.length < 24) continue
  const m = (H[c] || []).map(r => /\d+年(\d+)月期.{0,3}決算短信/.exec(r.title)).find(Boolean); if (!m) continue
  // 報告の月＝発表の月の前の月とみる（月末に出す会社は下で両方ためす）
  const L = [...l].sort((a, b) => a.date.localeCompare(b.date)), fyM = m[1].padStart(2, '0'), seen = new Set()
  for (const r of L) { const mo = Number(r.date.slice(8)) >= 25 && L.filter(x => Number(x.date.slice(8)) >= 25).length > L.length / 2 && new RegExp(`(^|\\D)${Number(r.date.slice(5, 7))}月(度|分|の)?`).test(r.title.normalize('NFKC')) ? r.date.slice(0, 7) : prev(r.date); if (mo.slice(5) === fyM && !seen.has(mo)) { seen.add(mo); todo.push({ c, r, fy: mo }) } }
  const z = L.at(-1); if (!seen.has(prev(z.date))) todo.push({ c, r: z, fy: 'now' })
}
const q = todo.filter(x => !(`${x.c}|${x.r.date}` in out)); console.error('取る', q.length); const tmp = mkdtempSync(join(tmpdir(), 'mpdf-')); let n = 0
const worker = async w => { while (q.length) { const { c, r, fy } = q.shift(), pp = join(tmp, w + '.pdf')
  const ok = await run('curl', ['-sS', '-L', '--fail', '--max-time', '40', '-A', UA, `https://f.irbank.net/pdf/${r.date.replace(/-/g, '')}/${r.id}.pdf`, '-o', pp])
  out[`${c}|${r.date}`] = { fy, title: r.title, text: ok === null ? null : ((await run('pdftotext', ['-layout', '-l', '2', pp, '-'])) || '').slice(0, 14000) }
  if (++n % 100 === 0) { writeFileSync(file, JSON.stringify(out)); console.error('done', n) } await new Promise(r => setTimeout(r, 200)) } }
await Promise.all([0, 1].map(worker)); writeFileSync(file, JSON.stringify(out)); rmSync(tmp, { recursive: true, force: true })
const v = Object.values(out); console.log('件', v.length, '文字あり', v.filter(x => x.text?.length > 300).length)
