// 月次の売上などの開示の題名と PDF の番号を IR BANK から集める（12/22 本人「月次の売上やってみて」）。小売・サービス・情報通信・陸運・空運・食料品・卸売・不動産・その他製品・その他金融
// 使い方: node kabu-lens/research/fetch_monthly_titles.mjs → monthly_titles.json（gitignore。途中から再開できる）。{ code: [{date,time,title,id}] }
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
const rd = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf-8'))
const SEC = new Set(['小売業', 'サービス業', '情報・通信業', '陸運業', '空運業', '食料品', '卸売業', '不動産業', 'その他製品', 'その他金融業', '繊維製品'])
const wide = rd('./wide.json'), order = ['小売業', 'サービス業']
const codes = rd('./jq_master.json').last.filter(x => wide[x.Code.slice(0, 4)] && SEC.has(x.S33Nm)).sort((a, b) => (order.includes(b.S33Nm) ? 1 : 0) - (order.includes(a.S33Nm) ? 1 : 0)).map(x => x.Code.slice(0, 4))
const file = new URL('./monthly_titles.json', import.meta.url), out = existsSync(file) ? rd('./monthly_titles.json') : {}
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
export const isMonthly = t => /(月次|月度|既存店|\d+月(分|の|期)?.{0,6}(売上|営業|業績|販売|概況|状況|速報))/.test(t.normalize('NFKC')) && !/(受注|訂正|決算短信|自己株式|優待|投資信託|運用資産|中止|廃止|四半期|業績予想|配当)/.test(t.normalize('NFKC'))
const todo = [...new Set(codes)].filter(c => !(c in out)); let n = 0
const get = c => new Promise(res => { const p = spawn('curl', ['-sS', '-L', '--fail', '--max-time', '30', '-A', UA, `https://irbank.net/${c}/ir`]); const b = []; p.stdout.on('data', d => b.push(d)); p.stderr.resume(); p.on('close', s => res(s === 0 ? Buffer.concat(b).toString('utf-8') : null)) })
const worker = async () => {
  while (todo.length) {
    const c = todo.shift(), h = await get(c); if (h === null) { console.error('ng', c); continue }
    out[c] = [...h.matchAll(/title="[^"|]*\| ([^"]*?)（(\d{4})\/(\d{2})\/(\d{2}) (\d{2}:\d{2})提出）" href="\/[0-9A-Z]+\/(\d+)"/g)].map(m => ({ date: `${m[2]}-${m[3]}-${m[4]}`, time: m[5], title: m[1].replace(/&amp;/g, '&'), id: m[6] })).filter(r => isMonthly(r.title))
    if (++n % 40 === 0) { writeFileSync(file, JSON.stringify(out)); console.error('done', n, '残り', todo.length) }
    await new Promise(r => setTimeout(r, 300))
  }
}
await Promise.all([worker(), worker()]); writeFileSync(file, JSON.stringify(out))
const v = Object.entries(out).filter(x => x[1].length >= 24); console.log('会社', Object.keys(out).length, '月次24回以上', v.length, '件', v.reduce((a, x) => a + x[1].length, 0))
