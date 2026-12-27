// しまう形の部品（pack_data.mjs と restore_data.mjs が使う。12/27）
//   日足の表（{code: {name, market, d: [[日付, 始, 高, 安, 終, 出来高]]}}）は、列ごとに前との差の整数にしてから brotli で縮める（gzip の1/3くらい）
import { brotliCompressSync, brotliDecompressSync, constants as Z } from 'node:zlib'
export const br = (b, q = 9) => brotliCompressSync(b, { params: { [Z.BROTLI_PARAM_QUALITY]: q, [Z.BROTLI_PARAM_LGWIN]: 24, [Z.BROTLI_PARAM_SIZE_HINT]: b.length } })
export const unbr = b => brotliDecompressSync(b)
class W { constructor() { this.b = Buffer.alloc(1 << 20); this.n = 0 }
  put(v) { let z = v < 0 ? -v * 2 - 1 : v * 2; if (this.n + 10 > this.b.length) { const x = Buffer.alloc(this.b.length * 2); this.b.copy(x); this.b = x } while (z > 127) { this.b[this.n++] = (z % 128) | 128; z = Math.floor(z / 128) } this.b[this.n++] = z }
  out() { return this.b.subarray(0, this.n) } }
class R { constructor(b) { this.b = b; this.i = 0 }
  get() { let z = 0, m = 1, x; do { x = this.b[this.i++]; z += (x & 127) * m; m *= 128 } while (x & 128); return z % 2 ? -(z + 1) / 2 : z / 2 } }
const NC = 6, t10 = x => Math.round(x * 10)
/** 日足の表 → Buffer。形がちがえば例外（呼ぶ側はそのまま縮める方に切り替える） */
export function encodeBars(obj) {
  const codes = Object.keys(obj), dates = [...new Set(codes.flatMap(c => (obj[c]?.d || []).map(r => r[0])))].sort(), di = new Map(dates.map((d, i) => [d, i])), col = Array.from({ length: NC }, () => new W())
  const head = codes.map(c => { if (!obj[c]) return [c, obj[c], -1, -1]; const { d, ...rest } = obj[c] || {}; return [c, rest, d ? d.length : -1, d ? Object.keys(obj[c]).indexOf('d') : -1] })
  for (const c of codes) { let pi = 0, pc = 0
    for (const r of obj[c]?.d || []) { if (r.length !== 6 || r.some((x, i) => i && !Number.isFinite(x))) throw new Error('形がちがう: ' + c)
      const i = di.get(r[0]), [o, h, l, k] = r.slice(1, 5).map(t10); col[0].put(i - pi); col[1].put(o - pc); col[2].put(k - o); col[3].put(h - Math.max(o, k)); col[4].put(Math.min(o, k) - l); col[5].put(r[5] % 100 ? -r[5] : r[5] / 100); pi = i; pc = k } }
  const h = Buffer.from(JSON.stringify({ dates, head })), parts = [h, ...col.map(x => x.out())], len = Buffer.alloc(4 * parts.length); parts.forEach((p, i) => len.writeUInt32LE(p.length, i * 4))
  return Buffer.concat([len, ...parts])
}
export function decodeBars(buf) {
  const lens = Array.from({ length: NC + 1 }, (_, i) => buf.readUInt32LE(i * 4)); let p = 4 * (NC + 1); const seg = lens.map(n => { const s = buf.subarray(p, p + n); p += n; return s })
  const { dates, head } = JSON.parse(seg[0].toString()), c = seg.slice(1).map(s => new R(s)), out = {}
  for (const [code, rest, n, at] of head) { if (n < 0) { out[code] = rest; continue }
    let pi = 0, pc = 0; const d = []
    for (let i = 0; i < n; i++) { pi += c[0].get(); const o = pc + c[1].get(), k = o + c[2].get(), h = Math.max(o, k) + c[3].get(), l = Math.min(o, k) - c[4].get(), v = c[5].get(); d.push([dates[pi], o / 10, h / 10, l / 10, k / 10, v < 0 ? -v : v * 100]); pc = k }
    const e = Object.entries(rest); e.splice(at, 0, ['d', d]); out[code] = Object.fromEntries(e) }
  return out
}
