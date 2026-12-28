#!/usr/bin/env node
// 記録帳のページの点検：公開する前に、手元のファイルを開いて、エラー・横のはみ出し・開けないファイルを見る。
// 使い方: node check-ledger.cjs <index.html のあるフォルダ> [見本のデータ.json] [写真を置くフォルダ]
//   見本のデータは {"collection/id": {...}}。金額は作り物を使う（本物を写さない）。
const fs = require('fs'), http = require('http'), path = require('path'), { chromium } = require('playwright')
const [dir, sample, shots] = process.argv.slice(2)
if (!dir || !fs.existsSync(path.join(dir, 'index.html'))) { console.error('index.html のあるフォルダを渡す'); process.exit(2) }
const root = path.resolve(dir), data = sample ? JSON.parse(fs.readFileSync(sample, 'utf8')) : {}
const stub = `<!doctype html><script>(()=>{const D=${JSON.stringify(data).replace(/</g, '\\u003c')};
const S=(p)=>({id:p.split('/').pop(),exists:p in D,data:()=>D[p]||null});
const doc=p=>({id:p.split('/').pop(),onSnapshot(f){setTimeout(()=>f(S(p)),5);return()=>{}},get:()=>Promise.resolve(S(p)),set:()=>Promise.resolve(),update:()=>Promise.resolve(),delete:()=>Promise.resolve()});
const col=p=>{const all=()=>({docs:Object.keys(D).filter(k=>k.startsWith(p+'/')).map(S)});const o={doc:i=>doc(p+'/'+i),where:()=>o,orderBy:()=>o,limit:()=>o,onSnapshot(f){setTimeout(()=>f(all()),5);return()=>{}},get:()=>Promise.resolve(all())};return o};
window.claude={use:n=>Promise.resolve(n==='db'?{doc,collection:col}:null)}})()</script>`
const type = { '.html': 'text/html;charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.json': 'application/json' }
const srv = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split(/[?#]/)[0]).replace(/^\/$/, '/index.html'))
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f)) { r.writeHead(404); return r.end() }
  r.writeHead(200, { 'content-type': type[path.extname(f)] || 'application/octet-stream' })
  r.end(f === path.join(root, 'index.html') ? stub + fs.readFileSync(f, 'utf8') : fs.readFileSync(f))
})
srv.listen(0, async () => {
  const url = `http://localhost:${srv.address().port}/`, b = await chromium.launch(); let ng = 0
  for (const [w, scheme] of [[360, 'light'], [360, 'dark'], [1280, 'light']]) {
    const p = await b.newPage({ viewport: { width: w, height: 900 }, colorScheme: scheme }), err = []
    p.on('pageerror', e => err.push('エラー ' + e.message))
    p.on('response', r => { if (r.status() >= 400 && r.url().startsWith(url) && !r.url().endsWith('favicon.ico')) err.push('開けない ' + r.url().slice(url.length)) })
    await p.goto(url); await p.waitForTimeout(1200)
    const s = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, text: document.body.innerText, wide: [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1 }).slice(0, 3).map(e => e.tagName + '.' + e.className) }))
    if (s.sw > w) err.push(`横に ${s.sw - w}px はみ出し（${s.wide.join('、')}）`)
    if (s.text.length < 200) err.push('ほとんど何も出ていない')
    const odd = s.text.match(/.{0,15}(?:\bNaN\b|\bundefined\b|\[object Object\]|Infinity).{0,15}/)
    if (odd) err.push('変な文字「' + odd[0] + '」')
    if (shots) await p.screenshot({ path: path.join(shots, `ledger-${w}-${scheme}.png`), fullPage: true })
    console.log(`${err.length ? '✕' : '○'} 幅${w} ${scheme}` + (err.length ? '：' + [...new Set(err)].join(' ／ ') : '')); ng += err.length
    await p.close()
  }
  await b.close(); srv.close(); process.exitCode = ng ? 1 : 0
})
