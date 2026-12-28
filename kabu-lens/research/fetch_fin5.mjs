// 12/25 IR BANK の会社ごとの CSV（業績・財務・配当、約5年分）を集める：f.irbank.net/files/<コード>/fy-data-all.csv → fin5.json。続きから再開できる
// 12/25：6本並列で取ったら約560社で「高負荷につき表示制限中」（302）になり、空のまま取れたと数えていた。1社2秒・1本だけにし、制限が出たらすぐ止める
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { loadAll } from './swing/lib_signals.mjs'
const F = new URL('./fin5.json', import.meta.url), out = existsSync(F) ? JSON.parse(readFileSync(F, 'utf-8')) : {}
const { events } = loadAll({ withSwing: false, withSmall: true, evMinTurn: 5e7, withOrders: true })
const codes = [...new Set(events.filter(e => e.date >= '2022-06-01').map(e => e.code))].filter(c => !out[c]); console.log('残り', codes.length)
const { execFile } = await import('node:child_process')
const get = c => new Promise(r => execFile('curl', ['-sS', '--fail', '-w', '\n%{http_code}', '-m', '20', '-A', 'Mozilla/5.0', `https://f.irbank.net/files/${c}/fy-data-all.csv`], { maxBuffer: 1 << 24 }, (e, s) => r(e || !/\n200$/.test(s) ? null : s.replace(/\n200$/, ''))))
const t0 = Date.now(); let i = 0, bad = 0
await Promise.all(Array.from({ length: 1 }, async () => { while (i < codes.length && Date.now() - t0 < 50e3) { const c = codes[i++], s = await get(c); if (!s) { bad++; console.log('取れない（制限か、無い会社）。止める', c); break }
  const o = {}; let h = null; for (const l of s.replace(/^\uFEFF/, '').split(/\r?\n/)) { const x = l.split(','); if (x[0] === '年度') { h = x; continue } if (!/^\d{4}\/\d{2}$/.test(x[0]) || /予想/.test(l) || !h) continue; const y = o[x[0]] ||= {}; h.slice(1).forEach((k, j) => { const v = Number(x[j + 1]); if (x[j + 1] !== '' && Number.isFinite(v)) y[k] = v }) } if (Object.keys(o).length) out[c] = o; await new Promise(r => setTimeout(r, 2000)) } }))
writeFileSync(F, JSON.stringify(out)); console.log('取れた', Object.keys(out).length, '失敗', bad, '残り', codes.length - i)
