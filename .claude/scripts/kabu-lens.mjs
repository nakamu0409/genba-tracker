#!/usr/bin/env node
// 株レンズ（スクリプト版）: TradingView なしで、日足データから「買いスコア」と
// 「高値づかみ危険度」を計算し、AIが読める JSON パケット（schema: kabu-lens/v1）を作る。
// 計算ルールは kabu-lens/kabu-lens.pine と同じ（/chart から呼ぶ）。
//
// 使い方:
//   node .claude/scripts/kabu-lens.mjs 7203            # 東証の銘柄コード
//   node .claude/scripts/kabu-lens.mjs 7203 6758 285A  # 複数まとめて
//   node .claude/scripts/kabu-lens.mjs 7203 --no-save  # ファイルに保存せず表示だけ
//   node .claude/scripts/kabu-lens.mjs --pts 7203 6758 # PTS（夜間・朝の時間外取引）の値段とランキング（株探）
//   node .claude/scripts/kabu-lens.mjs --now 7203 6758 # 取引時間中の今の株価と、上げ下げの大きい銘柄
//   node .claude/scripts/kabu-lens.mjs --chase          # 今日の値上がり率ランキング上位の「飛びつく危険度」
//   node .claude/scripts/kabu-lens.mjs --chase 3624 7522 # 指定した銘柄の危険度
//   node .claude/scripts/kabu-lens.mjs --dip            # 今日の値下がり率ランキング上位を「いま買う危険度」
//   node .claude/scripts/kabu-lens.mjs --movers         # 値上がり・値下がりの両方（材料ニュースつき）
//   node .claude/scripts/kabu-lens.mjs --movers --open  # 同じ。朝（寄り付き後）用で、過去の結果を朝の検証の数字にする
//   node .claude/scripts/kabu-lens.mjs --kessan [YYYYMMDD]  # その日の決算・業績修正の見出し（上方修正・下方修正などに分類）
//   node .claude/scripts/kabu-lens.mjs --next-earnings 7716 5010  # 次の決算発表日（株探の予定日、無ければ去年の発表日からの見込み）
//   node .claude/scripts/kabu-lens.mjs --matsui [day-trading-morning|rise|tick]  # 松井証券のランキング
//   node .claude/scripts/kabu-lens.mjs --tdnet [YYYYMMDD] [コード...]  # 適時開示（TDnet）。増資・業績修正・特別損失などに印を付ける
//   node .claude/scripts/kabu-lens.mjs --kessan-react <YYYYMMDD>  # その日の決算・修正のうち、最初の反応が+7%以上のもの（と上方修正）
//   node .claude/scripts/kabu-lens.mjs --scan-wide <銘柄一覧.json>  # たくさんの銘柄の、その日の買い候補（通過・見送り）だけを出す
//   node .claude/scripts/kabu-lens.mjs --signals-report <候補.json>  # 決着した買い候補を、形・スコア・過熱度・地合い・株価帯などで集計
//   node .claude/scripts/kabu-lens.mjs --considered-result <記録.json> [--stats <累計.json>]  # 買おうとした銘柄のその後
//   node .claude/scripts/kabu-lens.mjs --kessan-result <記録.json> [--stats <累計.json>]  # 上方修正の記録の、その後（1・5・20日）
//   node .claude/scripts/kabu-lens.mjs --check 7203 3100 --state state.json  # 買う前チェック（株数・損切り・止める理由）
//   node .claude/scripts/kabu-lens.mjs --intraday 7203 6758:452     # 場中の判定（5分足・VWAP・支えと壁・合図。約15〜20分遅れ。「:値段」で今の値段をつなぐ）
//   node .claude/scripts/kabu-lens.mjs --kessan-cal [YYYYMMDD]  # 次の営業日（または指定の日）の決算発表の予定と、進捗・前の四半期の目安（参考）。前の日の夜にまとめる
//   node .claude/scripts/kabu-lens.mjs --scan-now universe-wide.json  # 今、場中の買い場・目印が出ている銘柄を全銘柄から探す（約1分）
//   node .claude/scripts/kabu-lens.mjs --mite 7203[:今の値段] --state st.json --stats-dir dir  # デイトレ・スイング・少し長期の判定と成績・買う前チェックをまとめて
//   node .claude/scripts/kabu-lens.mjs --intraday-replay 7203 2026-11-18  # ある日の場中の判定を30分ごとに再現
//   node .claude/scripts/kabu-lens.mjs --next-day-result recs.json [--stats st.json]  # 企業の行動・夜のPTSの、翌営業日（と hold 営業日後）の値動き
//   node .claude/scripts/kabu-lens.mjs --intraday-wide universe-wide.json [--stats st.json] [--five-out f.json]  # 前の営業日の場中の判定を全銘柄で再現して数える（毎晩の自動記録）。--five-out でその日の5分足も保存
//     [--paper 練習口座.json --paper-cands 候補.json --paper-out 新しい練習口座.json] [--paper2/3/4 …-out …-name]  # 練習口座（仮の資金で合図どおりに売買）を今日の分すすめる
//   node .claude/scripts/kabu-lens.mjs --intraday-result recs.json [--stats st.json]  # 場中の判定の答え合わせ
//   node .claude/scripts/kabu-lens.mjs --movers-result <記録.json> [--stats <累計.json>]  # 昼に出した危険度の答え合わせ（後場の結果）
//
// 株価は Yahoo Finance の日足（株式分割は調整済み、配当は未調整）。取引時間中の未確定の足は使わない。
// 結果は kabu-lens/packets/latest/TSE_<コード>_D.json に保存する（コミットされない）。
// 決算日はこのデータに含まれないので earnings は null。/catalysts の日付を使うこと。

import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export const DEFAULTS = {
  scoreThreshold: 70,
  pullbackMin: 55,
  blockHighVol: true,
  htfMaLen: 26,
  overheatBlock: 60,
  devWarn: 10,
  devHeavy: 20,
  runUpWarn: 50,
  runUpHeavy: 100,
  maType: 'SMA',
  maFastLen: 25,
  avoidChase: true,
  maMidLen: 75,
  maSlowLen: 200,
  slopeLen: 10,
  rsiLen: 14,
  rsiOB: 75,
  adxLen: 14,
  adxTrend: 20,
  volLen: 20,
  atrLen: 14,
  atrPctLen: 250,
  highVolPct: 90,
  swingLen: 5,
  rsLen: 60,
  stopAtr: 2.0,
  t1R: 2.0,
  t2R: 4.0,
  beAfterT1: true,
  exitOnTrend: true,
  recentCount: 5,
  // 買い候補の判定と、買っていた場合の追跡に使う設定
  // 「買いの形は出ていないが、スコアが基準以上」の日も候補にするか。
  // 過去約3年・60銘柄の検証で平均 −0.11R（179回）と成績が悪かったので、既定では候補にしない
  candAllowState: false,
  candMaxDevPct: 8, // 25日線からの乖離がこれ以下
  trackGapPct: 2, // 翌日の始値が終値よりこれ以上高ければ買わない
  // 目標と保有期限。約160銘柄・10年の検証で、「2倍・20営業日」より「3倍・40営業日」のほうが
  // 前半（2017〜2021年）も後半（2022〜2026年）も1回あたりの成績が良かった（kabu-lens/research/README.md）
  trackRR: 3, // 目標 = 買値 + 損切り幅 × これ（0 なら目標なし）
  trackMaxBars: 40, // これだけ持って決着しなければ終値で手じまい
  // 好材料の窓開け（GAP）: 前日終値より gapMinPct% 以上高く始まり、陽線で高値圏で引け、出来高が直前20日平均の gapVolRatio 倍以上。
  // 約170銘柄・10年の検証で、窓の大きさ（2〜5%）や出来高（1.5〜4倍）を変えても、前半・後半とも
  // 「いつでも買う」より1回あたり約1%良かった。目標は置かず、gapHoldBars 営業日持つ
  gapMinPct: 2,
  gapVolRatio: 2,
  gapClosePos: 0.6,
  gapHoldBars: 40
}

/** 買いの形ごとの売り方（追跡と検証で使う） */
export function exitFor(kind, options = {}) {
  const o = { ...DEFAULTS, ...options }
  return kind === 'GAP' ? { ...options, trackRR: 0, trackMaxBars: o.gapHoldBars } : options
}

// ─── 指標の計算（値が出せない位置は null。Pine の na と同じ扱い） ───────────────

const ok = x => x !== null && x !== undefined && Number.isFinite(x)

/** 単純移動平均 */
export function sma(src, len) {
  const out = new Array(src.length).fill(null)
  let sum = 0
  let run = 0
  for (let i = 0; i < src.length; i++) {
    if (!ok(src[i])) {
      sum = 0
      run = 0
      continue
    }
    sum += src[i]
    run++
    if (run > len) sum -= src[i - len]
    if (run >= len) out[i] = sum / len
  }
  return out
}

// 最初の len 本の単純平均から始める指数平滑（Pine の ta.ema / ta.rma と同じ）
function smooth(src, len, alpha) {
  const out = new Array(src.length).fill(null)
  let start = src.findIndex(ok)
  if (start < 0) return out
  let sum = 0
  let prev = null
  for (let i = start; i < src.length; i++) {
    if (!ok(src[i])) return out
    if (prev === null) {
      sum += src[i]
      if (i - start + 1 === len) {
        prev = sum / len
        out[i] = prev
      }
    } else {
      prev = alpha * src[i] + (1 - alpha) * prev
      out[i] = prev
    }
  }
  return out
}

/** 指数移動平均 */
export const ema = (src, len) => smooth(src, len, 2 / (len + 1))
/** ワイルダーの平滑（RSI・ATR・ADX 用） */
export const rma = (src, len) => smooth(src, len, 1 / len)

/** RSI */
export function rsi(close, len) {
  const up = close.map((c, i) => (i === 0 ? null : Math.max(c - close[i - 1], 0)))
  const dn = close.map((c, i) => (i === 0 ? null : Math.max(close[i - 1] - c, 0)))
  const u = rma(up, len)
  const d = rma(dn, len)
  return u.map((x, i) => (!ok(x) ? null : d[i] === 0 ? 100 : x === 0 ? 0 : 100 - 100 / (1 + x / d[i])))
}

/** ATR */
export function atr(bars, len) {
  const tr = bars.map((b, i) => (i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - bars[i - 1].c), Math.abs(b.l - bars[i - 1].c))))
  return rma(tr, len)
}

/** DMI / ADX */
export function dmi(bars, len) {
  const plusDM = [null]
  const minusDM = [null]
  const tr = [null]
  for (let i = 1; i < bars.length; i++) {
    const up = bars[i].h - bars[i - 1].h
    const down = bars[i - 1].l - bars[i].l
    plusDM.push(up > down && up > 0 ? up : 0)
    minusDM.push(down > up && down > 0 ? down : 0)
    tr.push(Math.max(bars[i].h - bars[i].l, Math.abs(bars[i].h - bars[i - 1].c), Math.abs(bars[i].l - bars[i - 1].c)))
  }
  const trS = rma(tr, len)
  const pS = rma(plusDM, len)
  const mS = rma(minusDM, len)
  const plus = trS.map((t, i) => (ok(t) && t > 0 ? (100 * pS[i]) / t : null))
  const minus = trS.map((t, i) => (ok(t) && t > 0 ? (100 * mS[i]) / t : null))
  const dx = plus.map((p, i) => (ok(p) && ok(minus[i]) ? (100 * Math.abs(p - minus[i])) / (p + minus[i] === 0 ? 1 : p + minus[i]) : null))
  return { plus, minus, adx: rma(dx, len) }
}

/** 直前 len 本のうち、今の値以下だった割合（%）。Pine の ta.percentrank と同じ */
export function percentRank(src, len) {
  return src.map((x, i) => {
    if (!ok(x) || i < len || !ok(src[i - len])) return null
    let n = 0
    for (let k = 1; k <= len; k++) if (src[i - k] <= x) n++
    return (n / len) * 100
  })
}

/**
 * シグナルの翌営業日の始値で買っていたらどうなったかを、日足でたどる。
 * 損切りを先に判定する（同じ日に損切りと目標の両方に届いたら損切り扱い）。
 * @param {{date:string,o:number,h:number,l:number,c:number}[]} bars 日足（古い順）
 * @param {number} i シグナルが出た足の位置
 * @param {number} stop 損切りの値段
 * @param {object} [options] trackGapPct / trackRR / trackMaxBars
 */
export function evaluateSignal(bars, i, stop, options = {}) {
  const o = { ...DEFAULTS, ...options }
  const sig = bars[i]
  const base = { signalDate: sig.date, signalClose: sig.c, stop }
  const e = i + 1
  if (e >= bars.length) return { ...base, status: 'PENDING', exitIdx: null }
  const entry = bars[e].o
  if (entry > sig.c * (1 + o.trackGapPct / 100)) return { ...base, status: 'SKIPPED_GAP', entryDate: bars[e].date, entry, exitIdx: e }
  if (!(entry > stop)) return { ...base, status: 'SKIPPED_BELOW_STOP', entryDate: bars[e].date, entry, exitIdx: e }
  const risk = entry - stop
  const target = o.trackRR > 0 ? entry + o.trackRR * risk : Infinity
  const targetOut = Number.isFinite(target) ? round(target, 1) : null
  let mfe = 0
  let mae = 0
  const done = (status, k, exit) => ({
    ...base, status, entryDate: bars[e].date, entry, target: targetOut, exitDate: bars[k].date, exit: round(exit, 1),
    r: round((exit - entry) / risk), bars: k - e + 1, maxUpR: round(mfe), maxDownR: round(mae), exitIdx: k
  })
  for (let k = e; k < bars.length; k++) {
    const b = bars[k]
    mfe = Math.max(mfe, (b.h - entry) / risk)
    mae = Math.min(mae, (b.l - entry) / risk)
    if (b.l <= stop) return done('STOPPED', k, Math.min(stop, b.o))
    if (b.h >= target) return done('TARGET', k, Math.max(target, b.o))
    if (k - e + 1 >= o.trackMaxBars) return done('TIME_EXIT', k, b.c)
  }
  const lastBar = bars[bars.length - 1]
  return {
    ...base, status: 'OPEN', entryDate: bars[e].date, entry, target: targetOut, lastDate: lastBar.date, last: lastBar.c,
    r: round((lastBar.c - entry) / risk), bars: bars.length - e, maxUpR: round(mfe), maxDownR: round(mae), exitIdx: null
  }
}

/** 追跡結果の集計（勝率・平均R など）。決着したものだけを数える */
export function summarize(results) {
  const closed = results.filter(r => ['STOPPED', 'TARGET', 'TIME_EXIT'].includes(r.status))
  const wins = closed.filter(r => r.r > 0)
  const sum = closed.reduce((a, r) => a + r.r, 0)
  return {
    signals: results.length,
    skipped: results.filter(r => r.status.startsWith('SKIPPED')).length,
    open: results.filter(r => r.status === 'OPEN' || r.status === 'PENDING').length,
    closed: closed.length,
    wins: wins.length,
    win_rate_pct: closed.length ? round((wins.length / closed.length) * 100, 1) : null,
    avg_r: closed.length ? round(sum / closed.length) : null,
    total_r: round(sum),
    target: closed.filter(r => r.status === 'TARGET').length,
    stopped: closed.filter(r => r.status === 'STOPPED').length,
    time_exit: closed.filter(r => r.status === 'TIME_EXIT').length,
    avg_bars: closed.length ? round(closed.reduce((a, r) => a + r.bars, 0) / closed.length, 1) : null
  }
}

/**
 * 過去の足で「買い候補」が出た日をすべて拾い、買っていた場合の結果を出す。
 * 通過した候補（passed）と、ルールで見送った候補（blocked）を分けて集計する。
 * 同じ銘柄で追跡中の間に出た候補は数えない。
 */
export function backtest(bars, bench = [], options = {}) {
  const p = analyze(bars, bench, {}, { ...options, history: true })
  const out = { passed: [], blocked: [] }
  for (const key of ['passed', 'blocked']) {
    let free = -1
    for (const sg of p.signal_history.filter(x => (key === 'passed' ? x.pass : !x.pass && x.kind !== 'STATE'))) {
      if (sg.i <= free) continue
      const r = evaluateSignal(bars, sg.i, sg.stop, exitFor(sg.kind, options))
      out[key].push({ kind: sg.kind, reason: sg.reason, score: sg.score, overheat: sg.overheat, regime: sg.regime, ...r })
      free = r.exitIdx === null ? bars.length : r.exitIdx
    }
  }
  return out
}

// 月曜の日付をその週のキーにする
function weekKey(date) {
  const d = new Date(date + 'T00:00:00Z')
  const dow = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - dow)
  return d.toISOString().slice(0, 10)
}

function pattern(b, p, a) {
  const rng = b.h - b.l
  const body = Math.abs(b.c - b.o)
  const up = b.h - Math.max(b.o, b.c)
  const dn = Math.min(b.o, b.c) - b.l
  if (rng <= 0) return 'FLAT'
  if (p) {
    if (b.c > b.o && p.c < p.o && b.c >= p.o && b.o <= p.c) return 'BULLISH_ENGULFING'
    if (b.c < b.o && p.c > p.o && b.o >= p.c && b.c <= p.o) return 'BEARISH_ENGULFING'
  }
  if (body / rng <= 0.1) return 'DOJI'
  if (dn >= 2 * body && up <= 0.15 * rng) return 'HAMMER'
  if (up >= 2 * body && dn <= 0.15 * rng) return 'SHOOTING_STAR'
  if (body / rng >= 0.9) return b.c > b.o ? 'BULLISH_MARUBOZU' : 'BEARISH_MARUBOZU'
  if (p && b.h < p.h && b.l > p.l) return 'INSIDE_BAR'
  if (p && b.h > p.h && b.l < p.l) return 'OUTSIDE_BAR'
  if (ok(a) && a > 0 && rng >= 1.8 * a) return b.c > b.o ? 'WIDE_RANGE_BULL' : 'WIDE_RANGE_BEAR'
  return 'NONE'
}

const round = (x, d = 2) => (ok(x) ? Math.round(x * 10 ** d) / 10 ** d : null)

/**
 * 日足からパケットを作る。
 * @param {{date:string,o:number,h:number,l:number,c:number,v:number}[]} bars 確定した日足（古い順）
 * @param {{date:string,c:number}[]} bench 比較する指数の日足（古い順。無ければ []）
 * @param {object} [info] { symbol, name, currency, benchmark }
 * @param {object} [options] DEFAULTS を上書きする設定
 */
export function analyze(bars, bench = [], info = {}, options = {}) {
  const o = { ...DEFAULTS, ...options }
  const n = bars.length
  if (n < 30) throw new Error(`日足が ${n} 本しかありません（30本以上必要）`)
  const close = bars.map(b => b.c)
  const vol = bars.map(b => b.v)
  const ma = o.maType === 'EMA' ? ema : sma

  const maF = ma(close, o.maFastLen)
  const maM = ma(close, o.maMidLen)
  const maS = ma(close, o.maSlowLen)
  const rsiV = rsi(close, o.rsiLen)
  const e12 = ema(close, 12)
  const e26 = ema(close, 26)
  const macd = e12.map((x, i) => (ok(x) && ok(e26[i]) ? x - e26[i] : null))
  const sig = ema(macd, 9)
  const hist = macd.map((x, i) => (ok(x) && ok(sig[i]) ? x - sig[i] : null))
  const { plus, minus, adx } = dmi(bars, o.adxLen)
  const atrV = atr(bars, o.atrLen)
  const atrPct = percentRank(atrV, o.atrPctLen)
  const volAvg = sma(vol, o.volLen)
  const turnover = bars.map(b => b.c * b.v)
  const turnAvg = sma(turnover, o.volLen)

  // 週足（確定した週だけ使う）
  const weeks = []
  const weekOf = []
  for (const b of bars) {
    const k = weekKey(b.date)
    if (!weeks.length || weeks[weeks.length - 1].key !== k) weeks.push({ key: k, h: b.h, l: b.l, c: b.c })
    const w = weeks[weeks.length - 1]
    w.h = Math.max(w.h, b.h)
    w.l = Math.min(w.l, b.l)
    w.c = b.c
    weekOf.push(weeks.length - 1)
  }
  const wClose = weeks.map(w => w.c)
  const wMa = sma(wClose, o.htfMaLen)
  const wRsi = rsi(wClose, 14)

  // 指数の騰落率（日付で突き合わせる）
  const benchIdx = new Map(bench.map((b, i) => [b.date, i]))
  const benchRetAt = (date) => {
    const j = benchIdx.get(date)
    if (j === undefined || j < o.rsLen || !(bench[j - o.rsLen].c > 0)) return null
    return (bench[j].c / bench[j - o.rsLen].c - 1) * 100
  }

  // 1本ずつ進めて、シグナルと保有を追跡する
  let swingH1 = null, swingH2 = null, swingL1 = null, swingL2 = null
  let upStreak = 0
  let prevScore = null
  const t = { side: 'NONE', open: false, kind: 'NONE', status: 'NONE', entry: null, stop: null, stop0: null, t1: null, t2: null, bar: null }
  let lastSigBar = null
  let lastSigKind = 'NONE'
  const patterns = []
  const signalHistory = []
  let last = null

  for (let i = 0; i < n; i++) {
    const b = bars[i]
    const p = i > 0 ? bars[i - 1] : null

    // 確定したスイング（左右 swingLen 本）
    const c0 = i - o.swingLen
    if (c0 - o.swingLen >= 0) {
      let isH = true
      let isL = true
      for (let k = c0 - o.swingLen; k <= i; k++) {
        if (k === c0) continue
        if (bars[k].h >= bars[c0].h) isH = false
        if (bars[k].l <= bars[c0].l) isL = false
      }
      if (isH) {
        swingH2 = swingH1
        swingH1 = bars[c0].h
      }
      if (isL) {
        swingL2 = swingL1
        swingL1 = bars[c0].l
      }
    }

    upStreak = p && b.c > p.c ? upStreak + 1 : 0
    const bull = b.c > b.o
    const bear = b.c < b.o
    const rng = b.h - b.l
    const relVol = ok(volAvg[i]) && volAvg[i] > 0 ? b.v / volAvg[i] : null
    const devF = ok(maF[i]) && maF[i] > 0 ? ((b.c - maF[i]) / maF[i]) * 100 : null
    const devM = ok(maM[i]) && maM[i] > 0 ? ((b.c - maM[i]) / maM[i]) * 100 : null

    // 52週高値・安値（前日までの250本 + 今日）
    let dHi = null
    let dLo = null
    if (i >= 250) {
      dHi = -Infinity
      dLo = Infinity
      for (let k = i - 250; k < i; k++) {
        dHi = Math.max(dHi, bars[k].h)
        dLo = Math.min(dLo, bars[k].l)
      }
    }
    const hi52 = dHi === null ? b.h : Math.max(dHi, b.h)
    const lo52 = dLo === null ? b.l : Math.min(dLo, b.l)
    const fromHi52 = hi52 > 0 ? (b.c / hi52 - 1) * 100 : null
    const fromLo52 = lo52 > 0 ? (b.c / lo52 - 1) * 100 : null
    const newHigh52 = dHi !== null && b.c > dHi

    // 週足（前の週まで）
    const w = weekOf[i] - 1
    const htfValid = w >= 0 && ok(wMa[w])
    const htfBias = !htfValid ? 0 : wClose[w] > wMa[w] ? 1 : wClose[w] < wMa[w] ? -1 : 0
    const htfBiasStr = !htfValid ? 'N/A' : htfBias === 1 ? 'UP' : htfBias === -1 ? 'DOWN' : 'FLAT'
    const htfRsi = w >= 0 ? wRsi[w] : null

    // 相対強度
    const stockRet = i >= o.rsLen && bars[i - o.rsLen].c > 0 ? (b.c / bars[i - o.rsLen].c - 1) * 100 : null
    const benchRet = benchRetAt(b.date)
    const rsDiff = ok(stockRet) && ok(benchRet) ? stockRet - benchRet : null

    // 地合い
    const sPrev = i >= o.slopeLen ? maS[i - o.slopeLen] : null
    const slopeUp = ok(maS[i]) && ok(sPrev) && maS[i] > sPrev
    const slopeDn = ok(maS[i]) && ok(sPrev) && maS[i] < sPrev
    const trendUp = ok(maS[i]) && b.c > maS[i] && slopeUp && ok(adx[i]) && adx[i] >= o.adxTrend
    const trendDown = ok(maS[i]) && b.c < maS[i] && slopeDn && ok(adx[i]) && adx[i] >= o.adxTrend
    const highVol = ok(atrPct[i]) && atrPct[i] >= o.highVolPct
    const regime = highVol ? 'HIGH_VOLATILITY' : trendUp ? 'TREND_UP' : trendDown ? 'TREND_DOWN' : 'RANGE'

    // 買いスコア
    const gt = (a, c) => ok(a) && ok(c) && a > c
    const fTrend = (gt(maF[i], maM[i]) ? 7 : 0) + (gt(maM[i], maS[i]) ? 7 : 0) + (gt(b.c, maF[i]) ? 6 : 0)
    const histUp = i > 0 && gt(hist[i], hist[i - 1])
    const fMom = (gt(rsiV[i], 50) ? (rsiV[i] >= o.rsiOB ? 4 : 10) : 0) + (gt(hist[i], 0) ? 5 : 0) + (histUp ? 5 : 0)
    const fVol = bull && ok(relVol) && relVol >= 1.5 ? 20 : bull && ok(relVol) && relVol >= 1.0 ? 12 : bull ? 6 : 0
    const fHtf = htfBias === 1 ? 20 : htfBias === 0 ? 10 : 0
    const fRs = !ok(rsDiff) ? 10 : rsDiff >= 10 ? 20 : rsDiff >= 0 ? 12 : rsDiff >= -5 ? 6 : 0
    const longScore = fTrend + fMom + fVol + fHtf + fRs

    // 高値づかみ危険度
    const upPct = rng > 0 ? ((b.h - Math.max(b.o, b.c)) / rng) * 100 : 0
    const hDev = !ok(devF) ? 0 : devF >= o.devHeavy ? 30 : devF >= o.devWarn ? 18 : devF >= o.devWarn / 2 ? 8 : 0
    const hRsi = !ok(rsiV[i]) ? 0 : rsiV[i] >= 80 ? 20 : rsiV[i] >= 70 ? 12 : 0
    const hWkRsi = !ok(htfRsi) ? 0 : htfRsi >= 75 ? 15 : htfRsi >= 65 ? 8 : 0
    const hRun = !ok(fromLo52) ? 0 : fromLo52 >= o.runUpHeavy ? 15 : fromLo52 >= o.runUpWarn ? 8 : 0
    const hStreak = upStreak >= 6 ? 10 : upStreak >= 4 ? 5 : 0
    const hBlow = ok(relVol) && relVol >= 2.5 && upPct >= 40 ? 10 : 0
    const overheat = hDev + hRsi + hWkRsi + hRun + hStreak + hBlow
    const heatLevel = overheat >= o.overheatBlock ? 'HIGH' : overheat >= o.overheatBlock - 25 ? 'ELEVATED' : 'NORMAL'

    // 構造
    const structBias = gt(swingH1, swingH2) && gt(swingL1, swingL2) ? 'BULLISH' : gt(swingH2, swingH1) && gt(swingL2, swingL1) ? 'BEARISH' : 'MIXED'
    const breakUp = ok(swingH1) && p !== null && b.c > swingH1 && p.c <= swingH1
    const breakDown = ok(swingL1) && p !== null && b.c < swingL1 && p.c >= swingL1

    // 買い候補
    const pullbackNow = gt(maM[i], maS[i]) && slopeUp && gt(b.c, maM[i]) && ok(atrV[i]) && b.l <= maF[i] + 0.5 * atrV[i] && b.c > maF[i] && ok(rsiV[i]) && rsiV[i] >= 40 && rsiV[i] <= 60 && bull
    const scoreCross = longScore >= o.scoreThreshold && prevScore !== null && prevScore < o.scoreThreshold
    const candKind = pullbackNow && longScore >= o.pullbackMin ? 'PULLBACK' : scoreCross ? (breakUp || newHigh52 ? 'BREAKOUT' : 'MOMENTUM') : 'NONE'
    const blockReason = regime === 'TREND_DOWN' ? 'TREND_DOWN' : overheat >= o.overheatBlock ? 'OVERHEAT' : o.blockHighVol && regime === 'HIGH_VOLATILITY' ? 'HIGH_VOLATILITY' : 'NONE'

    // 保有の更新（損切りを先に判定）
    const statusBefore = t.status
    let opened = false
    let blockedNow = false
    if (t.open && i > t.bar) {
      if (b.l <= t.stop) {
        t.status = t.status === 'TARGET_1_HIT' ? 'STOPPED_AFTER_T1' : 'STOPPED'
        t.open = false
      } else if (b.h >= t.t2) {
        t.status = 'TARGET_2_HIT'
        t.open = false
      } else if (o.exitOnTrend && ok(maM[i]) && b.c < maM[i]) {
        t.status = 'EXIT_TREND_BREAK'
        t.open = false
      } else if (b.h >= t.t1 && t.status === 'ACTIVE') {
        t.status = 'TARGET_1_HIT'
        if (o.beAfterT1) t.stop = t.entry
      }
    }
    if (!t.open && candKind !== 'NONE' && ok(atrV[i])) {
      if (blockReason === 'NONE') {
        opened = true
        t.open = true
        t.side = 'LONG'
        t.kind = candKind
        t.entry = b.c
        t.stop = b.c - o.stopAtr * atrV[i]
        t.stop0 = t.stop
        t.t1 = t.entry + o.t1R * (t.entry - t.stop)
        t.t2 = t.entry + o.t2R * (t.entry - t.stop)
        t.bar = i
        t.status = 'ACTIVE'
        lastSigBar = i
        lastSigKind = candKind
      } else {
        blockedNow = true
      }
    }
    const tradeUpdate = t.status !== statusBefore && !opened

    // 好材料の窓開け（決算などで窓を開けて上げ、大商いで高く引けた日）
    const volPrev = i > 0 && ok(volAvg[i - 1]) && volAvg[i - 1] > 0 ? b.v / volAvg[i - 1] : null
    const gapPct = p && p.c > 0 ? (b.o / p.c - 1) * 100 : null
    const gapUp = ok(gapPct) && gapPct >= o.gapMinPct && bull && ok(volPrev) && volPrev >= o.gapVolRatio && rng > 0 && (b.c - b.l) / rng >= o.gapClosePos

    // 買い候補の判定（通知が使う。A: 今日の足で買いの形が出た / B: スコアが基準以上で落ち着いた上昇・レンジ）
    const candA = candKind !== 'NONE' && blockReason === 'NONE'
    const candB = o.candAllowState && longScore >= o.scoreThreshold && (regime === 'TREND_UP' || regime === 'RANGE') && overheat < o.overheatBlock && ok(devF) && devF <= o.candMaxDevPct
    const candWhyNot0 = regime === 'TREND_DOWN' ? 'TREND_DOWN' : regime === 'HIGH_VOLATILITY' ? 'HIGH_VOLATILITY' : htfBias === -1 ? 'WEEKLY_DOWN' : overheat >= o.overheatBlock ? 'OVERHEAT' : !(candA || candB) ? 'NO_SETUP' : 'NONE'
    // 窓開けは、地合いの条件に関係なく候補にする（検証でも条件を付けていない）
    const candPass0 = (gapUp || candWhyNot0 === 'NONE') && ok(atrV[i])
    // 避ける形（2026-11-20 本人と決定。10年の口座全体の検証で、3つの期間すべて年率が上がった唯一の変更）：
    // 7日続けて上げた・25日の単純平均から +25% 以上・その日に +15% 以上で高値引け（ストップ高に近い）は、候補にしない
    let sma25 = null
    if (i >= 24) {
      let s25 = 0
      for (let k = i - 24; k <= i; k++) s25 += bars[k].c
      sma25 = s25 / 25
    }
    const r1day = p && p.c > 0 ? b.c / p.c - 1 : 0
    const avoidWhy = !o.avoidChase ? 'NONE' : upStreak >= 7 ? 'UP_7DAYS' : sma25 && b.c / sma25 - 1 >= 0.25 ? 'FAR_ABOVE_MA25' : r1day >= 0.15 && rng > 0 && (b.c - b.l) / rng >= 0.9 ? 'LIMIT_UP_LIKE' : 'NONE'
    const candPass = candPass0 && avoidWhy === 'NONE'
    const candWhyNot = candPass0 && avoidWhy !== 'NONE' ? avoidWhy : candWhyNot0
    const sigKind = gapUp ? 'GAP' : candKind !== 'NONE' ? candKind : 'STATE'
    const candStop = ok(atrV[i]) ? b.c - o.stopAtr * atrV[i] : null
    if (o.history && ok(atrV[i]) && (candPass || candKind !== 'NONE')) {
      signalHistory.push({
        i, date: b.date, pass: candPass, kind: sigKind, reason: candPass ? 'NONE' : candWhyNot, close: b.c, stop: round(candStop, 1), score: longScore, overheat, regime,
        atr: atrV[i], htf: htfBias, rs: rsDiff, dev: devF, relVol, fromHi: fromHi52, aboveSlow: ok(maS[i]) && b.c > maS[i], slopeUp
      })
    }
    patterns.push(pattern(b, p, atrV[i]))
    prevScore = longScore

    if (i === n - 1) {
      last = {
        b, p, rng, bull, bear, relVol, devF, devM, hi52, lo52, fromHi52, fromLo52, newHigh52, htfBiasStr, htfRsi,
        stockRet, benchRet, rsDiff, slopeUp, slopeDn, regime, fTrend, fMom, fVol, fHtf, fRs, longScore, upPct,
        hDev, hRsi, hWkRsi, hRun, hStreak, hBlow, overheat, heatLevel, structBias, breakUp, breakDown, pullbackNow,
        candKind, blockReason, opened, blockedNow, tradeUpdate, w, candPass, candWhyNot, candStop, gapUp, gapPct, volPrev, sigKind
      }
    }
  }

  const i = n - 1
  const L = last
  const b = L.b
  const event = L.opened ? 'BUY_SETUP' : L.tradeUpdate ? 'TRADE_UPDATE' : L.blockedNow ? 'BUY_BLOCKED' : 'BAR_CLOSE'
  const code = (info.symbol || 'UNKNOWN').split(':').pop()
  const candle = (k) => {
    const x = bars[k]
    const r = x.h - x.l
    return {
      bars_ago: i - k, o: x.o, h: x.h, l: x.l, c: x.c, v: x.v,
      dir: x.c > x.o ? 'bull' : x.c < x.o ? 'bear' : 'flat',
      body_pct: round(r > 0 ? (Math.abs(x.c - x.o) / r) * 100 : 0, 1),
      range_atr: round(ok(atrV[k]) && atrV[k] > 0 ? r / atrV[k] : null),
      pattern: patterns[k]
    }
  }
  const recent = []
  for (let k = Math.max(0, i - o.recentCount + 1); k <= i; k++) recent.push(candle(k))

  return {
    schema: 'kabu-lens/v1',
    source: 'script',
    event,
    symbol: info.symbol || 'UNKNOWN',
    name: info.name || '',
    currency: info.currency || 'JPY',
    timeframe: 'D',
    date_jst: b.date,
    state_code: `KABU|${code}|D|${L.regime}|L${L.longScore}|H${L.overheat}|${t.side}:${t.status}`,
    bars_used: n,
    candle: {
      open: b.o, high: b.h, low: b.l, close: b.c, volume: b.v,
      direction: L.bull ? 'bull' : L.bear ? 'bear' : 'flat',
      body_pct: round(L.rng > 0 ? (Math.abs(b.c - b.o) / L.rng) * 100 : 0, 1),
      upper_wick_pct: round(L.upPct, 1),
      lower_wick_pct: round(L.rng > 0 ? ((Math.min(b.o, b.c) - b.l) / L.rng) * 100 : 0, 1),
      range_atr: round(ok(atrV[i]) && atrV[i] > 0 ? L.rng / atrV[i] : null),
      close_position_pct: round(L.rng > 0 ? ((b.c - b.l) / L.rng) * 100 : 50, 1),
      gap_pct: round(L.p && L.p.c > 0 ? ((b.o - L.p.c) / L.p.c) * 100 : null),
      closed_above_prev_high: !!L.p && b.c > L.p.h,
      closed_below_prev_low: !!L.p && b.c < L.p.l,
      pattern: patterns[i]
    },
    recent_candles: recent,
    regime: L.regime,
    trend: {
      ma_type: o.maType, ma_fast_len: o.maFastLen, ma_mid_len: o.maMidLen, ma_slow_len: o.maSlowLen,
      ma_fast: round(maF[i], 1), ma_mid: round(maM[i], 1), ma_slow: round(maS[i], 1),
      dev_fast_pct: round(L.devF), dev_mid_pct: round(L.devM),
      stack: ok(maS[i]) && maF[i] > maM[i] && maM[i] > maS[i] ? 'BULLISH' : ok(maS[i]) && maF[i] < maM[i] && maM[i] < maS[i] ? 'BEARISH' : 'MIXED',
      slow_slope: L.slopeUp ? 'RISING' : L.slopeDn ? 'FALLING' : 'FLAT',
      htf: 'W', htf_bias: L.htfBiasStr, htf_rsi: round(L.htfRsi, 1)
    },
    momentum: { rsi: round(rsiV[i]), macd_hist: round(hist[i], 4), macd_hist_rising: i > 0 && ok(hist[i]) && ok(hist[i - 1]) && hist[i] > hist[i - 1] },
    strength: { adx: round(adx[i]), di_plus: round(plus[i]), di_minus: round(minus[i]) },
    volatility: { atr: round(atrV[i], 1), atr_pct_of_price: round(ok(atrV[i]) ? (atrV[i] / b.c) * 100 : null), atr_percentile: round(atrPct[i], 1) },
    volume: { relative: round(L.relVol), turnover: Math.round(turnover[i]), turnover_avg: ok(turnAvg[i]) ? Math.round(turnAvg[i]) : null },
    relative_strength: { benchmark: info.benchmark || null, lookback_bars: o.rsLen, stock_return_pct: round(L.stockRet), bench_return_pct: round(L.benchRet), diff_pct: round(L.rsDiff) },
    range_52w: { high: L.hi52, low: L.lo52, from_high_pct: round(L.fromHi52), from_low_pct: round(L.fromLo52), new_high_close: L.newHigh52 },
    structure: { bias: L.structBias, event: L.breakUp ? 'BREAK_UP' : L.breakDown ? 'BREAK_DOWN' : 'NONE', last_swing_high: swingH1, last_swing_low: swingL1 },
    levels: { prev_week_high: L.w >= 0 ? weeks[L.w].h : null, prev_week_low: L.w >= 0 ? weeks[L.w].l : null },
    earnings: { next_date: null, days_to: null, within_block_window: false },
    overheat: {
      score: L.overheat, level: L.heatLevel, block_at: o.overheatBlock, up_streak: upStreak,
      factors: { deviation: L.hDev, rsi: L.hRsi, weekly_rsi: L.hWkRsi, run_up: L.hRun, streak: L.hStreak, blowoff: L.hBlow }
    },
    scores: {
      long: L.longScore, threshold: o.scoreThreshold, pullback_min: o.pullbackMin,
      factors: { trend: L.fTrend, momentum: L.fMom, volume: L.fVol, htf: L.fHtf, relative_strength: L.fRs }
    },
    buy_candidate: {
      pass: L.candPass, kind: L.candPass ? L.sigKind : 'NONE', why_not: L.candPass ? 'NONE' : L.candWhyNot,
      entry_ref: b.c, stop: round(L.candStop, 1),
      target: ok(L.candStop) && !L.gapUp ? round(b.c + o.trackRR * (b.c - L.candStop), 1) : null,
      hold_days: L.gapUp ? o.gapHoldBars : o.trackMaxBars,
      exit_rule: L.gapUp
        ? `目標は置かない。損切りは動かさず、${o.gapHoldBars}営業日持って終値で手じまい`
        : `目標は損切り幅の${o.trackRR}倍。${o.trackMaxBars}営業日で決着しなければ終値で手じまい`
    },
    gap_up: { is_gap_up: L.gapUp, gap_pct: round(L.gapPct), volume_vs_prev_avg: round(L.volPrev) },
    setup: { candidate: L.candKind, blocked_reason: L.candKind === 'NONE' ? 'NONE' : L.blockReason, pullback_now: L.pullbackNow },
    trade: {
      side: t.side, kind: t.kind, status: t.status,
      entry: round(t.entry, 1), stop: round(t.stop, 1), initial_stop: round(t.stop0, 1),
      target_1: round(t.t1, 1), target_2: round(t.t2, 1), bars_since_entry: t.bar === null ? null : i - t.bar
    },
    last_setup: { kind: lastSigKind, bars_ago: lastSigBar === null ? null : i - lastSigBar },
    ...(o.history ? { signal_history: signalHistory } : {})
  }
}

// ─── データ取得（Yahoo Finance） ─────────────────────────────────────────────

/** 東証の銘柄コード（例: 7203, 285A）かどうか */
export function isTseCode(s) {
  return /^[0-9][0-9A-Z]{3}$/.test(s)
}

const tick = x => (ok(x) ? Math.round(x * 10) / 10 : null)

/** Yahoo Finance のチャートJSONを日足の配列にする。取引時間中の未確定の足は捨てる */
export function parseYahoo(json, nowSec = Date.now() / 1000) {
  const r = json?.chart?.result?.[0]
  if (!r || !r.timestamp) throw new Error(json?.chart?.error?.description || '株価データが空です')
  const q = r.indicators.quote[0]
  const off = r.meta.gmtoffset ?? 32400
  let bars = r.timestamp.map((ts, i) => ({
    ts,
    date: new Date((ts + off) * 1000).toISOString().slice(0, 10),
    // Yahoo の値は 265.79998... のような端数つきで来るので、呼値の最小単位（0.1円）に丸める
    o: tick(q.open[i]), h: tick(q.high[i]), l: tick(q.low[i]), c: tick(q.close[i]), v: q.volume[i] ?? 0
  })).filter(b => ok(b.o) && ok(b.h) && ok(b.l) && ok(b.c))
  // 今日の取引が終わっていなければ（終了後30分までは余裕を見る）、最後の足は未確定として外す
  const reg = r.meta.currentTradingPeriod?.regular
  const lastBar = bars[bars.length - 1]
  let droppedUnconfirmed = false
  if (reg && lastBar && lastBar.ts >= reg.start && nowSec < reg.end + 1800) {
    bars = bars.slice(0, -1)
    droppedUnconfirmed = true
  }
  return { bars, name: r.meta.longName || r.meta.shortName || '', currency: r.meta.currency || 'JPY', droppedUnconfirmed }
}

/**
 * 前場に急騰した株に昼から飛びつく場合の「危険度」（0〜100）。
 * 約1,400銘柄・3年分（前場+5%以上の約23,000回）の検証で、後場に−3%以上下げる割合が
 * 前半・後半の両方で高かった特徴にだけ点を付けている（kabu-lens/research/day/）。
 * 点数が低くても、後場の平均はほぼ0%で、勝率は半分に届かない。「安全」を意味しない。
 * @param {object} f gainPct（前場の上げ%）, price（株価）, volSurge（前場の出来高が普段の何倍か）,
 *   offHighPct（今日の高値からの下げ%。負の数）, run5Pct（直前5日の上げ%）, range20Pct（普段の1日の値幅%）
 */
export function chaseRisk(f) {
  const reasons = []
  let score = 0
  const add = (pts, why) => {
    score += pts
    reasons.push(why)
  }
  if (ok(f.gainPct)) {
    if (f.gainPct >= 20) add(25, '前場で+20%以上の急騰')
    else if (f.gainPct >= 15) add(15, '前場で+15%以上の急騰')
    else if (f.gainPct >= 10) add(8, '前場で+10%以上の上げ')
  }
  if (ok(f.price)) {
    if (f.price < 100) add(25, '株価100円未満')
    else if (f.price < 300) add(12, '株価300円未満')
  }
  if (ok(f.volSurge)) {
    if (f.volSurge >= 30) add(20, '出来高が普段の30倍以上')
    else if (f.volSurge >= 10) add(6, '出来高が普段の10倍以上')
  }
  if (ok(f.offHighPct)) {
    if (f.offHighPct <= -8) add(25, '高値から8%以上下げている')
    else if (f.offHighPct <= -5) add(12, '高値から5%以上下げている')
    else if (f.offHighPct <= -3) add(5, '高値から3%以上下げている')
  }
  if (ok(f.run5Pct)) {
    if (f.run5Pct >= 30) add(25, '直前5日で+30%以上上げている')
    else if (f.run5Pct >= 15) add(12, '直前5日で+15%以上上げている')
  }
  if (ok(f.range20Pct)) {
    if (f.range20Pct >= 8) add(20, '普段から1日8%以上動く')
    else if (f.range20Pct >= 5) add(8, '普段から1日5%以上動く')
  }
  score = Math.min(100, score)
  return { score, level: score >= 35 ? 'HIGH' : score >= 15 ? 'MID' : 'LOW', reasons }
}

/**
 * 前場に急落した株を「いま買う」危険度（0〜100）。高いほど、後場にさらに大きく下げた割合が高かった。
 * 約1,400銘柄・3年分で、前場−5%以下の株を後場の寄り付きで買って引けで売った約19,000回から、
 * 「その株だけ下げた日」の前半・後半の両方で、さらに3%以上下げる割合が高かった特徴にだけ点を付けている。
 * 反発しやすい特徴は見つからなかった。点数が低くても平均はほぼ0%で、「安全」を意味しない。
 * @param {object} f gainPct（今日の騰落%。負の数）, price, offLowPct（今日の安値からの戻り%）, run5Pct, range20Pct
 */
export function dipRisk(f) {
  const reasons = []
  let score = 0
  const add = (pts, why) => {
    score += pts
    reasons.push(why)
  }
  if (ok(f.gainPct) && f.gainPct <= -10) add(8, '前場で10%以上の急落')
  if (ok(f.price) && f.price < 100) add(25, '株価100円未満')
  if (ok(f.offLowPct)) {
    if (f.offLowPct >= 5) add(20, '安値から5%以上戻している（値動きが荒い）')
    else if (f.offLowPct >= 3) add(5, '安値から3%以上戻している')
  }
  if (ok(f.run5Pct)) {
    if (f.run5Pct >= 30) add(25, '直前5日で+30%以上上げていた')
    else if (f.run5Pct >= 15) add(8, '直前5日で+15%以上上げていた')
    else if (f.run5Pct <= -15) add(12, '直前5日で15%以上下げている')
  }
  if (ok(f.range20Pct)) {
    if (f.range20Pct >= 8) add(20, '普段から1日8%以上動く')
    else if (f.range20Pct >= 5) add(8, '普段から1日5%以上動く')
  }
  score = Math.min(100, score)
  return { score, level: score >= 35 ? 'HIGH' : score >= 15 ? 'MID' : 'LOW', reasons }
}

/** Yahoo Finance のチャートJSONから、取引時間中の今の株価を読む（約15〜20分遅れ） */
export function parseYahooNow(json, nowSec = Date.now() / 1000) {
  const r = json?.chart?.result?.[0]
  if (!r || !r.timestamp) throw new Error(json?.chart?.error?.description || '株価データが空です')
  const q = r.indicators.quote[0]
  const off = r.meta.gmtoffset ?? 32400
  const day = ts => new Date((ts + off) * 1000).toISOString().slice(0, 10)
  const rows = r.timestamp.map((ts, i) => ({ date: day(ts), o: tick(q.open[i]), h: tick(q.high[i]), l: tick(q.low[i]), c: tick(q.close[i]), v: q.volume[i] ?? 0 })).filter(b => ok(b.c))
  const last = rows[rows.length - 1]
  const prev = rows[rows.length - 2]
  if (!last) throw new Error('株価データが空です')
  const price = tick(r.meta.regularMarketPrice) ?? last.c
  const t = r.meta.regularMarketTime
  const isToday = last.date === day(nowSec)
  // 今日の足がまだ無い（寄り付き前・休場日）ときは、最後の足が「前の営業日」
  const prevClose = isToday ? prev?.c ?? null : last.c
  return {
    name: r.meta.longName || r.meta.shortName || '',
    price,
    time: t ? new Date((t + off) * 1000).toISOString().slice(0, 16).replace('T', ' ') : null,
    is_today: isToday,
    prev_close: prevClose,
    change_pct: ok(prevClose) && prevClose > 0 ? round((price / prevClose - 1) * 100) : null,
    open: isToday ? last.o : null,
    high: isToday ? last.h : null,
    low: isToday ? last.l : null,
    volume: isToday ? last.v : null,
    from_open_pct: isToday && ok(last.o) && last.o > 0 ? round((price / last.o - 1) * 100) : null
  }
}

/** 指定した銘柄の「今の株価」をまとめて取る。上げ下げの大きい順の一覧も付ける */
export async function fetchNow(codes, { top = 8, parallel = 8 } = {}) {
  const one = async ticker => parseYahooNow(await fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=5d&interval=1d`))
  const stocks = new Array(codes.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(parallel, codes.length) }, async () => {
    while (next < codes.length) {
      const k = next++
      try {
        stocks[k] = { code: codes[k], ...(await one(`${codes[k]}.T`)) }
      } catch (e) {
        stocks[k] = { code: codes[k], error: e.message }
      }
    }
  }))
  const market = {}
  for (const [key, ticker] of [['nikkei225', '^N225'], ['topix_etf_1306', '1306.T']]) {
    try {
      market[key] = await one(ticker)
    } catch (e) {
      market[key] = { error: e.message }
    }
  }
  const live = stocks.filter(x => !x.error && x.is_today && ok(x.change_pct))
  const brief = x => ({ code: x.code, name: x.name, price: x.price, change_pct: x.change_pct, from_open_pct: x.from_open_pct, volume: x.volume })
  return {
    source: 'Yahoo Finance（約15〜20分遅れ）',
    fetched_at: new Date().toISOString().slice(0, 19) + 'Z',
    market,
    stocks,
    movers: {
      up: live.filter(x => x.change_pct > 0).sort((a, b) => b.change_pct - a.change_pct).slice(0, top).map(brief),
      down: live.filter(x => x.change_pct < 0).sort((a, b) => a.change_pct - b.change_pct).slice(0, top).map(brief),
      counted: live.length,
      rising: live.filter(x => x.change_pct > 0).length,
      falling: live.filter(x => x.change_pct < 0).length
    }
  }
}

// まず Node の fetch で取り、失敗したら curl で取り直す。
// （プロキシ経由の環境では fetch が通らず curl だけ通ることがある）
// 途中のキャッシュが古いページ（IR BANK で1時間以上前）を返すことがあるので no-cache を付ける
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
async function fetchText(url) {
  let firstError
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ja', 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(20000) })
    if (res.ok) return await res.text()
    firstError = new Error(`HTTP ${res.status}`)
    if (res.status === 404) throw firstError
  } catch (e) {
    if (e === firstError && /404/.test(e.message)) throw e
    firstError = e
  }
  const r = spawnSync('curl', ['-sSL', '--fail', '--max-time', '25', '-A', UA, '-H', 'Accept-Language: ja', '-H', 'Cache-Control: no-cache', url], { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 })
  if (r.status !== 0 || !r.stdout) {
    const why = (r.stderr || r.error?.message || '').trim().split('\n').pop() || firstError?.message || '不明'
    throw new Error(/404/.test(why) ? 'HTTP 404' : `接続に失敗（fetch: ${firstError?.message || '-'} / curl: ${why}）`)
  }
  return r.stdout
}
const fetchJson = async url => JSON.parse(await fetchText(url))

// ─── PTS（夜間取引・朝の時間外取引）の値段。株探のページから読む ─────────────

const num = (t) => {
  const x = Number(String(t ?? '').replace(/[,，円%％\s+＋]/g, '').replace('－', '-').replace('−', '-'))
  return String(t ?? '').trim() !== '' && Number.isFinite(x) ? x : null
}
const strip = t => String(t ?? '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()

/** 株探の個別銘柄ページ（kabutan.jp/stock/?code=…）から、通常取引の株価と PTS の値段を読む */
export function parseKabutanStock(html) {
  const name = strip(html.match(/<div class="si_i1_1">\s*<h2>([\s\S]*?)<\/h2>/)?.[1]).replace(/^[0-9A-Z]{4}\s*/, '') || null
  const price = num(html.match(/<span class="kabuka">([^<]*)<\/span>/)?.[1])
  const priceTime = html.match(/<div class="si_i1_1_rbox">[\s\S]*?<time datetime="([^"]+)"/)?.[1] || null
  const dl = html.match(/<dl class="si_i1_dl1">([\s\S]*?)<\/dl>/)?.[1] || ''
  const dds = [...dl.matchAll(/<dd>([\s\S]*?)<\/dd>/g)].map(m => num(strip(m[1])))
  const pts = html.match(/<div class="kabuka1">PTS<\/div>\s*<div class="kabuka2">([^<]*)<\/div>\s*<div class="kabuka3">([^<]*)<\/div>/)
  const ptsPrice = pts ? num(pts[1]) : null
  return {
    name,
    price,
    price_time: priceTime,
    change: dds[0] ?? null,
    change_pct: dds[1] ?? null,
    pts_price: ptsPrice,
    pts_time: pts && ptsPrice !== null ? pts[2].replace(/\s+/g, ' ').trim() : null,
    pts_vs_price_pct: ptsPrice !== null && price ? round((ptsPrice / price - 1) * 100) : null
  }
}

/** 株探の PTS ランキング（上昇率・下落率）の表を読む */
export function parseKabutanRanking(html) {
  const info = [...(html.match(/<div class="meigara_count">([\s\S]*?)<\/div>/)?.[1] || '').matchAll(/<li>([\s\S]*?)<\/li>/g)].map(m => strip(m[1]))
  const body = html.match(/<table class="stock_table[^"]*">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/)?.[1] || ''
  const rows = []
  for (const tr of body.split(/<tr>/).slice(1)) {
    const code = tr.match(/\/stock\/\?code=([0-9A-Z]{4})"/)?.[1]
    if (!code) continue
    const name = strip(tr.match(/<th scope="row"[^>]*>([\s\S]*?)<\/th>/)?.[1])
    const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => strip(m[1]))
    // コード, 市場, (概要), (チャート), 終値, PTS株価, 終値比, 終値比%, 出来高, …
    rows.push({ code, name, market: tds[1] || null, close: num(tds[4]), pts_price: num(tds[5]), change: num(tds[6]), change_pct: num(tds[7]), volume: num(tds[8]) })
  }
  return { date: info[0] || null, as_of: info[1] || null, base: strip(html.match(/通常取引<br>\s*([0-9]+日終値)/)?.[1]) || null, rows }
}

/** 株探の「今日の株価上昇率ランキング」「ストップ高銘柄」の表を読む */
export function parseKabutanMovers(html) {
  const info = [...(html.match(/<div class="meigara_count">([\s\S]*?)<\/div>/)?.[1] || '').matchAll(/<li>([\s\S]*?)<\/li>/g)].map(m => strip(m[1]))
  const body = html.match(/<table class="stock_table[^"]*">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/)?.[1] || ''
  const rows = []
  for (const tr of body.split(/<tr>/).slice(1)) {
    const code = tr.match(/\/stock\/\?code=([0-9A-Z]{4})"/)?.[1]
    if (!code) continue
    const name = strip(tr.match(/<th scope="row"[^>]*>([\s\S]*?)<\/th>/)?.[1])
    const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => strip(m[1]))
    // コード, 市場, (概要), (チャート), 株価, 印（S=ストップ高、ｹ=気配）, 前日比, 前日比%, 出来高, …
    rows.push({ code, name, market: tds[1] || null, price: num(tds[4]), mark: tds[5] || '', change: num(tds[6]), change_pct: num(tds[7]), volume: num(tds[8]) })
  }
  return { date: info[0] || null, as_of: info[1] || null, rows }
}

/** ストップ高の一覧から、ストップ高のまま終わった東証の株だけを返す（一時ストップ高で終値が下がった株は S の印が無い）。一覧の日付が today でなければ空 */
export function limitUpClosed(movers, today) {
  const m = String(movers?.date || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/)
  if (!m || `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` !== today) return []
  return (movers.rows || []).filter(r => /[SＳ]/.test(r.mark || '') && isTseCode(r.code))
}

// 危険度ごとの、過去の結果（kabu-lens/research/day/。後場の寄り付きで買って引けで売った場合）
const CHASE_HISTORY = {
  LOW: { share_pct: 75, avg_pct: 0.02, win_rate_pct: 49, drop3_pct: 4, drop5_pct: 1, bad_decile_pct: -1.9, avg_worst_dip_pct: -1.4 },
  MID: { share_pct: 17, avg_pct: -0.1, win_rate_pct: 44, drop3_pct: 13, drop5_pct: 4, bad_decile_pct: -3.5, avg_worst_dip_pct: -2.3 },
  HIGH: { share_pct: 8, avg_pct: -0.86, win_rate_pct: 39, drop3_pct: 27, drop5_pct: 17, bad_decile_pct: -7.1, avg_worst_dip_pct: -4.5 }
}

// 急落株の危険度ごとの、過去の結果（「その株だけ下げた日」。相場全体が崩れた日は、日によって結果が大きく違う）
const DIP_HISTORY = {
  LOW: { share_pct: 71, avg_pct: -0.05, win_rate_pct: 46, drop3_pct: 4, drop5_pct: 1, bad_decile_pct: -2.1, avg_worst_dip_pct: -1.3 },
  MID: { share_pct: 21, avg_pct: -0.02, win_rate_pct: 42, drop3_pct: 12, drop5_pct: 4, bad_decile_pct: -3.2, avg_worst_dip_pct: -2.1 },
  HIGH: { share_pct: 8, avg_pct: -0.27, win_rate_pct: 36, drop3_pct: 23, drop5_pct: 10, bad_decile_pct: -5.0, avg_worst_dip_pct: -3.3 }
}

// 朝（寄り付き後15分・9:15ごろ）に同じ点数を当てはめた場合の、過去の結果（直近60日・約2,400回。そこで買って引けで売った場合）。
// 点数の向きは朝でも同じだったが、引けまで長く持つぶん、どの危険度でも大きく下げる割合が昼より高い。
// 期間が短く、前半・後半に分けた確認はできていない（kabu-lens/research/day/README.md）
const OPEN_HISTORY = {
  up: {
    LOW: { share_pct: 77, avg_pct: -0.07, win_rate_pct: 50, drop3_pct: 13, drop5_pct: 5, bad_decile_pct: -3.5 },
    MID: { share_pct: 17, avg_pct: -0.77, win_rate_pct: 41, drop3_pct: 34, drop5_pct: 22, bad_decile_pct: -8.1 },
    HIGH: { share_pct: 6, avg_pct: -0.24, win_rate_pct: 42, drop3_pct: 38, drop5_pct: 32, bad_decile_pct: -12.1 }
  },
  down: {
    LOW: { share_pct: 81, avg_pct: 0.08, win_rate_pct: 50, drop3_pct: 17, drop5_pct: 8, bad_decile_pct: -4.3 },
    MID: { share_pct: 15, avg_pct: 0.18, win_rate_pct: 47, drop3_pct: 27, drop5_pct: 17, bad_decile_pct: -6.9 },
    HIGH: { share_pct: 4, avg_pct: -1.28, win_rate_pct: 32, drop3_pct: 40, drop5_pct: 28, bad_decile_pct: -10.4 }
  }
}

/**
 * 株探の銘柄ニュース一覧から、指定した時刻以降の「材料になりうる」見出しを取る。
 * テクニカルの自動記事（テク）と、まとめ記事（注目・特集）は材料として扱わない。
 * @param {string} sinceIso この時刻以降（例: 前営業日の15:00）
 */
export function parseKabutanNews(html, sinceIso, max = 3) {
  const table = html.match(/<table class="s_news_list[^"]*">([\s\S]*?)<\/table>/)?.[1] || ''
  const out = []
  for (const tr of table.split(/<tr>/).slice(1)) {
    const time = tr.match(/<time datetime="([^"]+)"/)?.[1]
    const category = strip(tr.match(/<div class="newslist_ctg[^"]*">([\s\S]*?)<\/div>/)?.[1])
    const title = strip(tr.match(/<a [^>]*>([\s\S]*?)<\/a>/)?.[1])
    if (!time || !title || ['テク', '注目', '特集'].includes(category)) continue
    if (/前日に動いた銘柄|話題株|ランキング|本日の【|本日の注目個別銘柄|ダイジェスト|個人投資家の予想|動意株|^[\x20-\x7e]+$/.test(title)) continue
    if (sinceIso && new Date(time) < new Date(sinceIso)) continue
    out.push({ time: time.slice(0, 16), category: category || '決算', title })
  }
  // 記事（材料・決算・修正）を、会社の開示より先に出す
  out.sort((a, b) => (a.category === '開示') - (b.category === '開示'))
  return out.slice(0, max)
}

/** 1時間ごとの株価（Yahoo）から、ある日の後場の結果（後場の始値→終値）を出す。答え合わせ用 */
export function afternoonResult(json, date) {
  const r = json?.chart?.result?.[0]
  if (!r || !r.timestamp) throw new Error(json?.chart?.error?.description || '株価データが空です')
  const q = r.indicators.quote[0]
  const off = r.meta.gmtoffset ?? 32400
  let o = null, c = null, l = Infinity, h = -Infinity, mc = null
  r.timestamp.forEach((ts, i) => {
    if (!ok(q.open[i]) || !ok(q.close[i])) return
    const d = new Date((ts + off) * 1000)
    if (d.toISOString().slice(0, 10) !== date) return
    if (d.getUTCHours() < 12) {
      mc = q.close[i]
      return
    }
    if (o === null) o = q.open[i]
    c = q.close[i]
    l = Math.min(l, q.low[i])
    h = Math.max(h, q.high[i])
  })
  if (o === null) return null
  return { morning_close: tick(mc), afternoon_open: tick(o), close: tick(c), afternoon_pct: round((c / o - 1) * 100), worst_dip_pct: round((l / o - 1) * 100), best_pop_pct: round((h / o - 1) * 100) }
}

/**
 * 昼に記録した危険度の答え合わせ。records は [{code, date, dir('up'|'down'), risk_level, risk_score, has_news, afternoon_pct?}]。
 * afternoon_pct がまだ無いものだけ株価を取りに行き、全体を 向き×危険度 で集計する。
 */
export async function moversResult(records, prevStats = null) {
  const out = []
  for (let k = 0; k < records.length; k += 6) {
    out.push(...await Promise.all(records.slice(k, k + 6).map(async (rec) => {
      if (ok(rec.afternoon_pct)) return rec
      try {
        const res = afternoonResult(await fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(rec.code)}.T?range=1mo&interval=60m`), rec.date)
        if (!res) return { ...rec, pending: '後場の値がまだありません' }
        // 朝（寄り付き直後）の記録は「記録したときの株価 → 終値」で見る。昼の記録は「後場の始値 → 終値」
        if (rec.slot === 'open') return ok(rec.price) && rec.price > 0 ? { ...rec, close: res.close, afternoon_pct: round((res.close / rec.price - 1) * 100), basis: '朝の株価→終値', updated: true } : { ...rec, pending: '朝の株価の記録がありません' }
        return { ...rec, ...res, updated: true }
      } catch (e) {
        return { ...rec, pending: e.message }
      }
    })))
  }
  const done = out.filter(x => ok(x.afternoon_pct))
  const noon = done.filter(x => x.slot !== 'open')
  const open = done.filter(x => x.slot === 'open')
  const stats = mergeMoverStats(prevStats, noon)
  stats.open = mergeMoverStats(prevStats?.open, open)
  const today = summarizeMoverStats(mergeMoverStats(null, noon))
  const total = summarizeMoverStats(stats)
  today.morning_slot = summarizeMoverStats(mergeMoverStats(null, open))
  total.morning_slot = summarizeMoverStats(stats.open)
  return {
    note: '昼の記録は「後場の寄り付きで買って引けで売った場合」。morning_slot は朝（寄り付き直後）の記録で、「記録したときの株価で買って引けで売った場合」。朝の点数は昼の検証をそのまま当てはめた参考値なので、昼とは分けて報告する。件数が少ないうちは偶然の影響が大きい（目安は各30件以上）',
    today, total, stats, records: out
  }
}

const MOVER_KEYS = ['LOW', 'MID', 'HIGH', 'with_news', 'no_news']

/** 答え合わせの累計（件数・合計・勝ち・3%以上の下げ）に、新しい日の結果を足す。同じ日は二重に足さない */
export function mergeMoverStats(prev, done) {
  const stats = prev && prev.up ? JSON.parse(JSON.stringify({ ...prev, open: undefined })) : { dates: [], up: {}, down: {} }
  if (prev && prev.open) stats.open = JSON.parse(JSON.stringify(prev.open))
  for (const dir of ['up', 'down']) for (const k of MOVER_KEYS) stats[dir][k] ||= { n: 0, sum: 0, win: 0, drop3: 0 }
  for (const date of [...new Set(done.map(x => x.date))].sort()) {
    if (stats.dates.includes(date)) continue
    stats.dates.push(date)
    for (const x of done.filter(y => y.date === date)) {
      if (!stats[x.dir]) continue
      const keys = [x.risk_level, x.has_news === true ? 'with_news' : x.has_news === false ? 'no_news' : null].filter(k => MOVER_KEYS.includes(k))
      for (const k of keys) {
        const c = stats[x.dir][k]
        c.n++
        c.sum = round(c.sum + x.afternoon_pct)
        if (x.afternoon_pct > 0) c.win++
        if (x.afternoon_pct <= -3) c.drop3++
      }
    }
  }
  return stats
}

export function summarizeMoverStats(stats) {
  const out = { days: stats.dates.length }
  for (const dir of ['up', 'down']) {
    out[dir] = {}
    for (const k of MOVER_KEYS) {
      const c = stats[dir][k]
      out[dir][k] = c.n ? { count: c.n, avg_pct: round(c.sum / c.n), win_rate_pct: round(c.win / c.n * 100, 0), drop3_count: c.drop3, drop3_pct: round(c.drop3 / c.n * 100, 0) } : { count: 0 }
    }
  }
  return out
}

/** 1時間ごとの株価（Yahoo）から、危険度の計算に使う特徴を出す。検証（research/day）と同じ計算 */
export function chaseFeatures(json, nowSec = Date.now() / 1000) {
  const r = json?.chart?.result?.[0]
  if (!r || !r.timestamp) throw new Error(json?.chart?.error?.description || '株価データが空です')
  const q = r.indicators.quote[0]
  const off = r.meta.gmtoffset ?? 32400
  const days = new Map()
  r.timestamp.forEach((ts, i) => {
    const o = q.open[i]
    const c = q.close[i]
    if (!ok(o) || !ok(c)) return
    const d = new Date((ts + off) * 1000)
    const date = d.toISOString().slice(0, 10)
    const x = days.get(date) || { date, h: -Infinity, l: Infinity, o, c, mv: 0 }
    x.h = Math.max(x.h, q.high[i])
    x.l = Math.min(x.l, q.low[i])
    x.c = c
    if (d.getUTCHours() < 12) x.mv += q.volume[i] ?? 0
    days.set(date, x)
  })
  const list = [...days.values()]
  const today = new Date((nowSec + off) * 1000).toISOString().slice(0, 10)
  const t = list[list.length - 1]
  if (!t || t.date !== today) return { is_today: false }
  const past = list.slice(0, -1)
  if (past.length < 6) return { is_today: true, short_history: true }
  const prev = past[past.length - 1]
  const last20 = past.slice(-20)
  const price = tick(r.meta.regularMarketPrice) ?? tick(t.c)
  const mvAvg = last20.reduce((a, x) => a + x.mv, 0) / last20.length
  return {
    is_today: true,
    name: r.meta.longName || r.meta.shortName || '',
    price,
    prev_close: tick(prev.c),
    gainPct: round((price / prev.c - 1) * 100),
    open: tick(t.o),
    high: tick(t.h),
    low: tick(t.l),
    offHighPct: round((price / t.h - 1) * 100),
    offLowPct: round((price / t.l - 1) * 100),
    volSurge: mvAvg > 0 ? round(t.mv / mvAvg, 1) : null,
    run5Pct: round((prev.c / past[past.length - 5].c - 1) * 100),
    range20Pct: round(last20.reduce((a, x) => a + (x.h / x.l - 1) * 100, 0) / last20.length)
  }
}

/**
 * 伸びている株の危険度をまとめて出す。
 * codes を渡せばその銘柄、渡さなければ株探の「今日の株価上昇率ランキング」の上位を対象にする。
 */
export async function fetchChase(codes = [], { pages = 4, minTurnover = 1e8, max = 20, dir = 'up', news = true, open = false } = {}) {
  const down = dir === 'down'
  const out = { dir, source: 'ランキング・ニュース=株探（15分以上遅れ）、株価の履歴=Yahoo Finance（約15〜20分遅れ）', fetched_at: new Date().toISOString().slice(0, 19) + 'Z', history: open ? OPEN_HISTORY[dir] : down ? DIP_HISTORY : CHASE_HISTORY }
  if (open) out.slot = 'open'
  // 材料は「前営業日の15時以降」に出たものを見る（引け後の発表を含めるため）
  const since = new Date(Date.now() + 9 * 3600e3)
  do {
    since.setUTCDate(since.getUTCDate() - 1)
  } while ([0, 6].includes(since.getUTCDay()))
  const sinceIso = since.toISOString().slice(0, 10) + 'T15:00:00+09:00'
  let targets = codes.map(code => ({ code }))
  if (!codes.length) {
    const rows = []
    for (let pg = 1; pg <= pages; pg++) {
      const r = parseKabutanMovers(await fetchText(`https://kabutan.jp/warning/?mode=${down ? '2_2' : '2_1'}&market=0&capitalization=-1&stc=&stm=0&page=${pg}`))
      Object.assign(out, { ranking_date: r.date, ranking_as_of: r.as_of })
      rows.push(...r.rows)
      await sleep(400)
    }
    // 株だけ（ETFなどを除く）。売買代金が少なすぎるものは、買っても売れないので外す
    const stocksOnly = rows.filter(x => ['東Ｐ', '東Ｓ', '東Ｇ'].includes(x.market))
    out.skipped_thin = stocksOnly.filter(x => !(x.price * x.volume >= minTurnover)).length
    targets = stocksOnly.filter(x => x.price * x.volume >= minTurnover).slice(0, max)
  }
  const one = async (tg) => {
    try {
      const f = chaseFeatures(await fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(tg.code)}.T?range=2mo&interval=60m`))
      if (!f.is_today) return { ...tg, error: '今日の取引がまだありません' }
      if (f.short_history) return { ...tg, error: '上場して間もないため計算できません' }
      const risk = down ? dipRisk(f) : chaseRisk(f)
      let newsList = null
      if (news) {
        try {
          newsList = parseKabutanNews(await fetchText(`https://kabutan.jp/stock/news?code=${tg.code}`), sinceIso)
        } catch {
          newsList = null
        }
      }
      return {
        code: tg.code, name: tg.name || f.name, market: tg.market || null, [down ? 'stop_low' : 'stop_high']: /[SＳ]/.test(tg.mark || ''), bid_only: /ｹ|ケ/.test(tg.mark || ''),
        price: f.price, gain_pct: f.gainPct, open: f.open, high: f.high, low: f.low, off_high_pct: f.offHighPct, off_low_pct: f.offLowPct,
        volume_vs_usual: f.volSurge, run_5d_pct: f.run5Pct, usual_daily_range_pct: f.range20Pct,
        turnover_today: tg.volume && tg.price ? Math.round(tg.price * tg.volume) : null,
        risk_score: risk.score, risk_level: risk.level, reasons: risk.reasons,
        has_news: newsList ? newsList.length > 0 : null, news: newsList,
        earnings_news: newsList ? newsList.some(n => ['決算', '修正'].includes(n.category) || /決算|上方修正|下方修正|業績予想/.test(n.title)) : null
      }
    } catch (e) {
      return { ...tg, error: e.message }
    }
  }
  out.stocks = []
  for (let k = 0; k < targets.length; k += 4) {
    out.stocks.push(...await Promise.all(targets.slice(k, k + 4).map(one)))
    if (news) await sleep(300)
  }
  return out
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

/** 決算・業績修正の見出しを分類する（株探の決算速報の言い回しに合わせている） */
export function classifyKessan(title) {
  const t = String(title)
  let kind = 'OTHER'
  if (/上方修正/.test(t)) kind = 'REVISE_UP'
  else if (/下方修正/.test(t)) kind = 'REVISE_DOWN'
  else if (/最高益|増益|黒字浮上|黒字転換|赤字縮小/.test(t) && !/減益|赤字転落|赤字拡大/.test(t)) kind = 'GOOD'
  else if (/減益|赤字/.test(t)) kind = 'BAD'
  // 「2.2倍上方修正」も％に直す（12/4。トミタ電機で revise_pct が空だった）
  const m = t.match(/([\d.]+)([％%]|倍)(?:上方|下方)修正/)
  return { kind, revise_pct: m ? (m[2] === '倍' ? Math.round((Number(m[1]) - 1) * 1000) / 10 : Number(m[1])) : null }
}

/** 株探の「決算速報」の一覧（1ページ分）を読む */
export function parseKabutanKessanList(html) {
  // 12/25 直した：1ページの一覧は広告をはさんで2つの表に分かれている。前は1つ目（10件）だけ読んでいた
  const table = [...String(html).matchAll(/<table class="s_news_list[^"]*">([\s\S]*?)<\/table>/g)].map(m => m[1]).join('')
  const rows = []
  for (const tr of table.split(/<tr>/).slice(1)) {
    const time = tr.match(/<time datetime="([^"]+)"/)?.[1]
    const code = tr.match(/data-code="([0-9A-Z]{4})"/)?.[1]
    const category = strip(tr.match(/<div class="newslist_ctg[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1])
    const title = strip(tr.match(/<a [^>]*>([\s\S]*?)<\/a>/)?.[1])
    if (!time || !code || !title || /…$/.test(title)) continue
    rows.push({ code, time: time.slice(0, 16), category, title, ...classifyKessan(title) })
  }
  const pages = [...String(html).matchAll(/(?:[?&]|&amp;)page=(\d+)/g)].map(m => Number(m[1]))
  return { rows, last_page: pages.length ? Math.max(...pages) : 1 }
}

/** ある日の決算・業績修正の見出しをまとめて取る（date は YYYYMMDD。省略で今日） */
export async function fetchKessan(date, { maxPages = 100 } = {}) {
  const ymd = date || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '')
  const out = { date: `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`, source: '株探 決算速報', rows: [] }
  let last = 1
  for (let pg = 1; pg <= Math.min(last, maxPages); pg++) {
    const r = parseKabutanKessanList(await fetchText(`https://kabutan.jp/news/?category=3&date=${ymd}&page=${pg}`))
    if (pg === 1) last = r.last_page
    // 日付を指定しても、件数が少ない日は前日の見出しが混ざるので、その日のものだけ残す
    const mine = r.rows.filter(x => x.time.slice(0, 10) === out.date)
    out.rows.push(...mine)
    if (!mine.length) break
    await sleep(300)
  }
  out.count = out.rows.length
  out.by_kind = out.rows.reduce((a, x) => ({ ...a, [x.kind]: (a[x.kind] || 0) + 1 }), {})
  return out
}

// ─── 決算発表の予定（前の日の夜にまとめる。12/18 本人の希望） ─────────────

/** IR BANK の「決算発表スケジュール」（irbank.net/market/kessan?y=YYYY-MM-DD）から、その日の予定を読む */
export function parseIrbankKessanCal(html) {
  const t = String(html)
  const date = t.match(/(\d{4})年(\d{1,2})月(\d{1,2})日発表予定/)
  const body = t.match(/発表予定<\/h2>[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/)?.[1] || ''
  const rows = []
  for (const tr of body.split(/<tr[^>]*>/).slice(1)) {
    const code = tr.match(/href="\/([0-9A-Z]{4})"/)?.[1]
    if (!code) continue
    const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1])
    const timeCell = tds[3] || ''
    const time = strip(timeCell.replace(/<span[\s\S]*$/, '')) || null
    const alt = strip(timeCell.match(/<span[^>]*>([\s\S]*?)<\/span>/)?.[1]).replace(/[（）()]/g, '') || null
    const name = strip(tds[1])
    rows.push({
      code,
      name,
      type: strip(tds[2]) || null,
      time,
      time_alt: alt,
      cap_oku: num(strip(tds[4]).replace(/億/, '')),
      per: num(strip(tds[5])),
      reit: /投資法人|インフラファンド/.test(name)
    })
  }
  return { date: date ? `${date[1]}-${date[2].padStart(2, '0')}-${date[3].padStart(2, '0')}` : null, rows }
}

/** 株探の決算ページ（kabutan.jp/stock/finance?code=…）から、累計決算（対通期進捗率つき）と3か月決算を読む */
export function parseKabutanCumQ(html) {
  const t = String(html)
  const table = key => {
    const i = t.indexOf(key)
    if (i < 0) return []
    const body = t.slice(i).match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] || ''
    return body.split(/<tr[^>]*>/).slice(1).map(tr => {
      const period = strip(tr.match(/<th[^>]*>([\s\S]*?)<\/th>/)?.[1]).replace(/\s+/g, '')
      const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => strip(m[1]))
      return { period, tds }
    }).filter(r => /^\d{2}\.\d{2}-\d{2}$/.test(r.period) && r.tds.length >= 7)
  }
  const cum = table('累計決算【実績】').map(r => ({ period: r.period, sales: num(r.tds[0]), op: num(r.tds[1]), progress: num(r.tds[5]), date: r.tds[6] || null }))
  const q = table('3ヵ月決算【実績】').map(r => ({ period: r.period, sales: num(r.tds[0]), op: num(r.tds[1]), date: (r.tds[6] || '').slice(0, 8) || null }))
  return { cum, q }
}

/**
 * 会社カード（12/25 本人「会社分析とかもっと力入れたい」）：株探の決算ページ（fin）と個別ページ（main）から、割安さ・利益の推移・財務・進捗をまとめる。
 * past は past_events.json の1社分。買う量・順番・上限には使わない（検証では翌日の成績と関係が無かった）。
 */
export function companyCard(fin, main, past = null, pastTo = null) {
  // 連結・単独・IFRS の印（連・単・Ｉ など）が期の前に付く会社がある。印だけ消す
  fin = String(fin).replace(/(<span class="kubun1">)([^<]*)/g, (_, a, b) => a + (/予/.test(b) ? '予 ' : ''))
  const cells = t => (t.match(/<tr[\s\S]*?<\/tr>/g) || []).map(tr => [...tr.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(m => strip(m[1]).replace(/\s+/g, ' ')))
  const nv = t => { const m = String(t ?? '').replace(/[,％%倍]/g, '').trim(); return /^[-+]?\d+(\.\d+)?$/.test(m) ? Number(m) : null }
  const tables = (String(fin).match(/<table[\s\S]*?<\/table>/g) || []).map(cells)
  const byHead = (...k) => tables.find(t => { const h = (t[0] || []).join('').replace(/\s+/g, ''); return k.every(x => h.includes(x)) })
  const st = parseKabutanStock(main)
  const v = byHead('PER', 'PBR', '利回り')
  const out = { name: st.name, price: st.price, per: nv(v?.[1]?.[0]), pbr: nv(v?.[1]?.[1]), yield_pct: nv(v?.[1]?.[2]), margin_ratio: nv(v?.[1]?.[3]), cap: v?.[2]?.[1] || null }
  const an = parseKabutanFinance(fin).annual
  const key = an.some(a => ok(a.ord) && !a.forecast) && an.filter(a => a.forecast).every(a => ok(a.ord)) ? 'ord' : an.some(a => ok(a.op)) && an.filter(a => a.forecast).every(a => ok(a.op)) ? 'op' : 'net'
  out.profit_kind = { ord: '経常利益', op: '営業利益', net: '最終利益' }[key]
  out.profits = an.slice(-6).map(a => ({ y: a.period, v: a[key], ...(a.forecast ? { f: true } : {}) })).filter(a => ok(a.v))
  const act = out.profits.filter(a => !a.f), fc = out.profits.find(a => a.f), la = act[act.length - 1]
  out.fc_yoy = fc && la && la.v > 0 ? round((fc.v / la.v - 1) * 100, 1) : null
  const bs = (byHead('自己資本', '総資産', '有利子') || []).filter(r => /^\d/.test(r[0] || '')).pop()
  out.equity_pct = nv(bs?.[2]); out.debt_ratio = nv(bs?.[6])
  const cf = (byHead('営業CF', '現金') || []).filter(r => /^\d/.test(r[0] || ''))
  out.op_cf = cf.map(r => nv(r[3])).filter(ok); out.cash_pct = nv(cf[cf.length - 1]?.[7])
  const pv = kessanPreview(parseKabutanCumQ(fin))
  for (const k of ['progress_now', 'progress_past_avg', 'progress_diff', 'last_q', 'last_q_op_yoy']) if (ok(pv[k])) out[k] = Math.round(pv[k]); else if (typeof pv[k] === 'string') out[k] = pv[k]
  const mg = parseKabutanMargin(main); out.buy_chg4 = mg.buy_chg4
  const bank = ok(out.equity_pct) && out.equity_pct < 12 && !an.some(a => ok(a.op))
  out.bank = bank
  const good = [], bad = []
  if (ok(out.pbr)) { if (out.pbr < 1) good.push(`PBR ${out.pbr}倍で、純資産より安い`); else if (out.pbr >= 3) bad.push(`PBR ${out.pbr}倍で高め`) }
  if (ok(out.per)) { if (out.per > 0 && out.per < 10) good.push(`予想PER ${out.per}倍で低め`); else if (out.per >= 30) bad.push(`予想PER ${out.per}倍で高め`) }
  if (ok(out.fc_yoy)) { if (out.fc_yoy >= 10) good.push(`今期の${out.profit_kind}は +${out.fc_yoy}% の予想`); else if (out.fc_yoy < 0) bad.push(`今期の${out.profit_kind}は ${out.fc_yoy}% の減益予想`) }
  if (fc && fc.v < 0) bad.push('今期は赤字の予想'); else if (la && la.v < 0) bad.push('前期は赤字')
  if (ok(out.progress_diff)) { if (out.progress_diff >= 10) good.push(`進捗 ${out.progress_now}%（例年 ${out.progress_past_avg}%）で早い`); else if (out.progress_diff <= -10) bad.push(`進捗 ${out.progress_now}%（例年 ${out.progress_past_avg}%）で遅い`) }
  if (ok(out.last_q_op_yoy)) { if (out.last_q_op_yoy >= 30) good.push(`直近の3か月の営業益は前年比 +${out.last_q_op_yoy}%`); else if (out.last_q_op_yoy <= -30) bad.push(`直近の3か月の営業益は前年比 ${out.last_q_op_yoy}%`) }
  if (!bank && ok(out.equity_pct)) { if (out.equity_pct >= 60) good.push(`自己資本比率 ${out.equity_pct}% で財務が厚い`); else if (out.equity_pct < 20) bad.push(`自己資本比率 ${out.equity_pct}% で借金に頼りぎみ`) }
  if (!bank && out.op_cf.length && out.op_cf[out.op_cf.length - 1] < 0) bad.push('直近の年度は本業の現金がマイナス')
  if (ok(out.margin_ratio) && out.margin_ratio >= 20) bad.push(`信用の買い残が売り残の ${out.margin_ratio}倍で、上で売りが出やすい`)
  if (ok(out.buy_chg4) && out.buy_chg4 >= 30) bad.push(`信用の買い残が4週で +${out.buy_chg4}%`)
  out.good = good; out.bad = bad
  if (past?.length) { const oc = past.map(r => r[3]), d = past.map(r => r[4]).filter(ok); out.past = { to: pastTo, n: past.length, win: oc.filter(x => x > 0).length, avg_oc: round(oc.reduce((a, b) => a + b, 0) / oc.length, 2), avg_d20: d.length ? round(d.reduce((a, b) => a + b, 0) / d.length, 2) : null, rows: past.slice(-5).reverse().map(r => ({ d: r[0], k: r[1], gap: r[2], oc: r[3], d20: r[4] })) } }
  return out
}

/** 会社カードの20日後（練習の記録だけ）：発表の翌営業日の寄り→20営業日目の引け、1306 との差。まだ20日たっていなければ null */
export function cardResult(date, bars, bench) {
  const i = (bars || []).findIndex(b => b.date > date)
  if (i < 0 || i + 19 >= bars.length) return null
  const a = bars[i], z = bars[i + 19], ba = (bench || []).find(b => b.date === a.date), bz = (bench || []).find(b => b.date === z.date)
  if (!(a.o > 0) || !(z.c > 0) || !ba || !bz) return null
  const r = (z.c / a.o - 1) * 100
  return { r20: round(r, 2), x20: round(r - (bz.c / ba.o - 1) * 100, 2), r20_to: z.date }
}

/** 決算の前に見る目安（検証していない。参考） */
export function kessanPreview(fin) {
  const out = {}
  const cum = fin?.cum || []
  if (cum.length) {
    const now = cum[cum.length - 1]
    const past = cum.slice(0, -1).map(x => x.progress).filter(x => x !== null)
    out.progress_period = now.period
    out.progress_now = now.progress
    out.progress_past_avg = past.length ? round(past.reduce((a, b) => a + b, 0) / past.length) : null
    if (now.progress !== null && out.progress_past_avg !== null) out.progress_diff = round(now.progress - out.progress_past_avg)
  }
  const q = fin?.q || []
  if (q.length >= 5) {
    const a = q[q.length - 1]
    const b = q[q.length - 5]
    out.last_q = a.period
    if (a.sales && b.sales) out.last_q_sales_yoy = round((a.sales / b.sales - 1) * 100)
    if (a.op !== null && b.op !== null) out.last_q_op_yoy = b.op > 0 ? round((a.op / b.op - 1) * 100) : null
    out.last_q_op = a.op
    out.last_q_op_prev = b.op
  }
  const marks = []
  if (out.progress_diff >= 10) marks.push(`進捗が例年より高い（${out.progress_now}%・例年${out.progress_past_avg}%）`)
  else if (out.progress_diff <= -10) marks.push(`進捗が例年より低い（${out.progress_now}%・例年${out.progress_past_avg}%）`)
  if (out.last_q_op_yoy >= 30) marks.push(`前の四半期の営業益が前年比+${out.last_q_op_yoy}%`)
  else if (out.last_q_op_prev <= 0 && out.last_q_op > 0) marks.push('前の四半期の営業益が黒字に転換')
  else if (out.last_q_op_prev > 0 && out.last_q_op <= 0) marks.push('前の四半期の営業益が赤字に転落')
  else if (out.last_q_op_yoy !== undefined && out.last_q_op_yoy !== null && out.last_q_op_yoy <= -30) marks.push(`前の四半期の営業益が前年比${out.last_q_op_yoy}%`)
  out.marks = marks
  out.lean = out.progress_diff >= 10 || out.last_q_op_yoy >= 30 ? 'up' : out.progress_diff <= -10 || out.last_q_op_yoy <= -30 ? 'down' : 'flat'
  return out
}

// 2年の検証（study_kessan_pts）から作った「PTS で買ってよい上限」。上方修正は 12/18〜 試し（settings.kessanPts）。★決算増配は今の決まりのまま
export const KESSAN_PTS_TABLE = [
  { cat: '上方修正 100%以上', max_pct: 4, sell: '翌朝の寄り' },
  { cat: '上方修正 30〜100%', max_pct: 3, sell: '翌朝の寄り' },
  { cat: '最高益＋上方修正 10%以上', max_pct: 2, sell: '翌朝の寄り' },
  { cat: '上方修正 10〜30%', max_pct: 2, sell: '翌日の引け' },
  { cat: '上方修正 0〜10%', max_pct: 1, sell: '翌日の引け' },
  { cat: '★決算増配（良い決算）', max_pct: 10, sell: '翌日の引け', note: '今の決まり（終値×1.10まで・金額半分）のまま。2年の検証では終値くらいまでが良かったが、12/18 本人の判断で変えない' },
  { cat: '修正なしの良い決算', max_pct: null, sell: '買わない' }
]

/** ある日（YYYYMMDD）の決算発表の予定と、決算の前の目安をまとめる */
export async function fetchKessanCal(date, { max = 60 } = {}) {
  const ymd = date
  const iso = `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`
  const cal = parseIrbankKessanCal(await fetchText(`https://irbank.net/market/kessan?y=${iso}`))
  if (cal.date && cal.date !== iso) return { date: iso, source: 'IR BANK 決算発表スケジュール', rows: [], note: `IR BANK の表示が ${cal.date} だった（${iso} の予定は無い）` }
  const rows = []
  for (const r of cal.rows.filter(x => !x.reit).slice(0, max)) {
    const row = { ...r }
    try {
      const s = parseKabutanStock(await fetchText(`https://kabutan.jp/stock/?code=${r.code}`))
      row.price = s.price
      row.price_time = s.price_time
      if (s.price) row.lot_yen = s.price * 100
    } catch (e) {
      row.price_error = e.message
    }
    await sleep(250)
    try {
      Object.assign(row, kessanPreview(parseKabutanCumQ(await fetchText(`https://kabutan.jp/stock/finance?code=${r.code}`))))
    } catch (e) {
      row.finance_error = e.message
    }
    await sleep(250)
    rows.push(row)
  }
  const order = { up: 0, flat: 1, down: 2 }
  rows.sort((a, b) => (order[a.lean] ?? 1) - (order[b.lean] ?? 1) || (a.time || '99').localeCompare(b.time || '99'))
  return {
    date: iso,
    source: 'IR BANK 決算発表スケジュール・株探の決算ページ',
    count: cal.rows.length,
    reits: cal.rows.filter(x => x.reit).length,
    rows,
    pts_table: KESSAN_PTS_TABLE,
    note: '進捗・前の四半期の目安は検証していない（参考）。発表を見て、修正の大きさで PTS の上限を決める'
  }
}

/**
 * 上方修正などの記録1件について、その後の株価を出す。
 * 買うのは「発表の次の営業日の始値」。react は発表への最初の反応（引け後の発表なら翌営業日の始値÷発表日の終値、場中なら発表日の終値÷前日の終値）。
 * ex は、同じ期間の TOPIX連動ETF（1306）との差。
 * @param {object} rec {date: 'YYYY-MM-DD'（発表日）, time: 'HH:MM'}
 * @param {Array} bars 日足 [{date, o, h, l, c}]（古い順）
 * @param {Array} bench 1306 の日足
 */
export function kessanOutcome(rec, bars, bench = []) {
  let i = -1
  for (let k = 0; k < bars.length; k++) if (bars[k].date <= rec.date) i = k
  if (i < 1) return { pending: '発表日より前の株価がありません' }
  const sameDay = bars[i].date === rec.date
  const after = !sameDay || String(rec.time || '15:30') >= '15:00'
  const e = i + 1
  if (e >= bars.length) return { pending: '次の営業日の株価がまだありません' }
  const entry = bars[e].o
  const bi = bench.findIndex(x => x.date === bars[e].date)
  const out = {
    entryDate: bars[e].date,
    entry: tick(entry),
    // 買えなかった可能性：1日じゅう値幅が無い（ストップ高などに張り付き）／始値がその日の高値（ストップ高で寄った）
    stuck: bars[e].h - bars[e].l <= bars[e].h * 0.002,
    openAtHigh: bars[e].o >= bars[e].h * 0.999,
    react: round(after ? (entry / bars[i].c - 1) * 100 : (bars[i].c / bars[i - 1].c - 1) * 100),
    last: tick(bars[bars.length - 1].c),
    lastDate: bars[bars.length - 1].date
  }
  for (const n of [1, 5, 20]) {
    const k = e + n - 1
    if (k >= bars.length) continue
    out['r' + n] = round((bars[k].c / entry - 1) * 100)
    const bk = bi >= 0 ? bench.findIndex(x => x.date === bars[k].date) : -1
    if (bi >= 0 && bk >= 0) out['ex' + n] = round(out['r' + n] - (bench[bk].c / bench[bi].o - 1) * 100)
  }
  out.final = out.r20 !== undefined
  return out
}

const KESSAN_KEYS = ['all', 'react12', 'react7_12', 'react_under12']

/** 5日後の結果が出た記録を、累計に1回だけ足す（足した記録には counted: true が付く） */
export function mergeKessanStats(prev, records) {
  const stats = prev && prev.all ? JSON.parse(JSON.stringify(prev)) : {}
  for (const k of KESSAN_KEYS) stats[k] ||= { n: 0, sum5: 0, sumEx5: 0, nEx: 0, win5: 0, beat5: 0 }
  const out = records.map((r) => {
    if (r.counted || !ok(r.r5)) return r
    const up = !r.kind || r.kind === 'REVISE_UP'
    // 1日じゅう張り付いた日は買えないので、反応の大きさの欄には数えない（始値＝高値の日は、高く始まって下げただけで買えることが多いので数える）
    const buyable = !r.stuck
    const big = !buyable ? null : ok(r.react) && r.react >= 12 ? 'react12' : ok(r.react) && r.react >= 7 ? 'react7_12' : null
    const keys = [up ? 'all' : null, big, up && !(ok(r.react) && r.react >= 12) ? 'react_under12' : null].filter(Boolean)
    for (const k of keys) {
      const c = stats[k]
      c.n++
      c.sum5 = round(c.sum5 + r.r5)
      if (r.r5 > 0) c.win5++
      if (ok(r.ex5)) {
        c.nEx++
        c.sumEx5 = round(c.sumEx5 + r.ex5)
        if (r.ex5 > 0) c.beat5++
      }
    }
    return { ...r, counted: true }
  })
  return { stats, records: out }
}

export function summarizeKessanStats(stats) {
  const out = {}
  for (const k of KESSAN_KEYS) {
    const c = stats[k]
    out[k] = c && c.n ? { count: c.n, avg_5d_pct: round(c.sum5 / c.n), win_rate_pct: round(c.win5 / c.n * 100, 0), avg_vs_topix_5d_pct: c.nEx ? round(c.sumEx5 / c.nEx) : null, beat_topix_pct: c.nEx ? round(c.beat5 / c.nEx * 100, 0) : null } : { count: 0 }
  }
  return out
}

/** 記録（[{id, code, date, time, ...}]）のその後を取りに行き、累計を更新する。final（20日後まで出た）の記録は取りに行かない */
export async function kessanResult(records, prevStats = null) {
  let bench = []
  try {
    bench = (await fetchYahoo('1306.T', '1y')).bars
  } catch {
    bench = []
  }
  const done = []
  for (let k = 0; k < records.length; k += 6) {
    done.push(...await Promise.all(records.slice(k, k + 6).map(async (rec) => {
      if (rec.final) return rec
      try {
        const res = kessanOutcome(rec, (await fetchYahoo(`${rec.code}.T`, '1y')).bars, bench)
        if (res.pending) return { ...rec, pending: res.pending }
        // 上方修正以外は、最初の反応が+7%未満なら追うのをやめる（数えない）
        if (rec.kind && rec.kind !== 'REVISE_UP' && ok(res.react) && res.react < 7) return { ...rec, ...res, final: true, counted: true, dropped: true, updated: true }
        return { ...rec, ...res, updated: true }
      } catch (e) {
        return { ...rec, pending: e.message }
      }
    })))
  }
  const m = mergeKessanStats(prevStats, done)
  return {
    note: 'all と react_under12 は上方修正だけ。react12・react7_12 は決算・修正のすべてで、最初の反応が+12%以上・+7〜12%のもののうち、1日じゅう張り付いた日を除いたもの（約10年の検証で、張り付きを除くと超過5日は +12%以上で約+0.4%、手数料・値段のずれを引くとほぼ残らない）。発表の次の営業日の始値で買った場合。過去約2年の検証では、5日後の平均は 全体+1.1%（TOPIX連動ETFではなく「いつでも買う」基準が+0.45%）、最初の反応が+12%以上は+4.3%（270回、勝率は約3割）。件数が少ないうちは偶然の影響が大きい（目安は各30件以上）',
    total: summarizeKessanStats(m.stats), stats: m.stats, records: m.records
  }
}

// 適時開示の表題から、注意が要る種類を見分ける（表題の言葉だけで判定する。中身は読まない）
const TDNET_TAGS = [
  ['DILUTION', /第三者割当|新株予約権|新株式発行|募集株式|公募|売出し|行使価額修正|ＭＳワラント|株式の発行/],
  ['DANGER', /継続企業の前提|上場廃止|監理銘柄|整理銘柄|特設注意|債務超過|不適正|意見不表明|破産|民事再生|会社更生|上場契約違約金/],
  ['LOSS', /特別損失|評価損|減損/],
  ['REVISION', /業績予想.*修正|配当予想.*修正|業績予想と実績.*差異|予想値と実績値との差異/],
  ['EARNINGS', /決算短信/],
  ['BUYBACK', /自己株式の取得|自己株式取得|自社株買い/],
  ['TOB', /公開買付|ＴＯＢ|TOB|株式交換|完全子会社化|ＭＢＯ|MBO/],
  ['DELAY', /提出期限延長|延期|遅延/]
]
export function tagTdnet(title) {
  const t = String(title)
  // 役員向けのストック・オプションや、新株予約権の消却・期間満了は、株が増える話ではないので外す
  const notDilution = /ストック・?オプション|消却|行使期間満了|譲渡制限付株式|取得条項/.test(t)
  return TDNET_TAGS.filter(([tag, re]) => re.test(t) && !(tag === 'DILUTION' && notDilution)).map(([tag]) => tag)
}

/** TDnet（適時開示情報閲覧サービス）の一覧ページ1枚を読む */
export function parseTdnetList(html) {
  const rows = []
  for (const tr of String(html).split(/<tr>/).slice(1)) {
    const cell = cls => strip(tr.match(new RegExp(`<td[^>]*class="[^"]*${cls}[^"]*"[^>]*>([\\s\\S]*?)<\\/td>`))?.[1])
    const time = cell('kjTime')
    const code5 = cell('kjCode')
    const titleHtml = tr.match(/<td[^>]*class="[^"]*kjTitle[^"]*"[^>]*>([\s\S]*?)<\/td>/)?.[1] || ''
    const title = strip(titleHtml)
    if (!/^\d{1,2}:\d{2}$/.test(time) || !code5 || !title) continue
    const pdf = titleHtml.match(/href="([^"]+\.pdf)"/)?.[1] || null
    rows.push({ time, code: code5.slice(0, 4), name: cell('kjName'), title, place: cell('kjPlace'), pdf: pdf ? `https://www.release.tdnet.info/inbs/${pdf}` : null, tags: tagTdnet(title) })
  }
  const pages = [...String(html).matchAll(/I_list_(\d{3})_\d{8}\.html/g)].map(m => Number(m[1]))
  return { rows, last_page: pages.length ? Math.max(...pages) : 1 }
}

// ---- 自社株買いの発表（2026-11-19。research/swing/README.md「自社株買いの発表のあと」と訂正）----
// 決算と別の日に、15:00以降に出た自社株買いの決定 → 翌営業日の寄りで買い、その日の大引けで売る。
// 寄指（前日の終値×1.02 以下）で買える日は10年で平均+0.43%（734回）。立会外（ToSTNeT）での取得は除く。
// さらに「久しぶり（1年以内に自社株買いが無い）」「15:00〜15:29の発表」「25日線の下」の良い条件が2つ以上で +0.70〜0.78%、0なら −0.06%
// 11/25：訂正の開示（「（訂正）〜の一部訂正について」）は新しい発表ではないので数えない（10年で18回、寄指→引けの全体比 +0.08／−0.44／+0.21% とほかより悪い）
export function isBuybackTitle(t) {
  const s = String(t || '')
  return /自己株式/.test(s) && /取得/.test(s) && /(決定|事項)/.test(s) && !/(取得状況|結果|終了|完了|経過|ToSTNeT|立会外|訂正)/.test(s)
}

/**
 * 題名が「自己株式の取得枠設定」「自己株式の取得に関するお知らせ」など、isBuybackTitle に入らない自社株買いか（12/23 本人と決定・試し）。
 * 題名では買わない。開示 PDF で 取得の割合2%以上・市場で買う ものだけ（wakuCheck）、金額はいつもの半分・ほかの企業の行動の後
 */
export function isWakuTitle(t) {
  const s = String(t || '')
  if (isBuybackTitle(s) || !/(自己株式|自己の株式)/.test(s) || !/取得/.test(s)) return false
  return !/(公開買付|特定の株主|子会社が保有|延長|事後調整|ＣＢ|CB|補足|取得状況|結果|終了|完了|経過|ToSTNeT|ＴｏＳＴＮｅＴ|立会外|訂正|消却|処分)/i.test(s)
}
export function wakuCheck({ pct, method } = {}) {
  if (!ok(pct)) return { skip: true, why: '取得枠など：取得の割合を読めず' }
  if (pct < 2) return { skip: true, why: `取得枠など：取得の割合 ${pct}%（2%未満）` }
  if (method !== '市場') return { skip: true, why: `取得枠など：市場での買付と確かめられない（${method || '不明'}）` }
  return { skip: false, why: `題名のちがう自社株買い（取得枠の設定など。12/23〜 試し：割合 ${pct}%・市場で買う。金額はいつもの半分）` }
}

/** 東証の呼値（ふつうの銘柄）で、x 以下の一番近い値段にそろえる */
export function tickFloor(x) {
  if (!ok(x) || x <= 0) return null
  const step = x <= 3000 ? 1 : x <= 5000 ? 5 : x <= 30000 ? 10 : x <= 50000 ? 50 : x <= 300000 ? 100 : 500
  return Math.floor(x / step + 1e-9) * step
}

/** 東証の呼値（ふつうの銘柄）で、x 以上の一番近い値段にそろえる（逆指値の「この値段以上になったら」に使う） */
export function tickCeil(x) {
  if (!ok(x) || x <= 0) return null
  const step = x <= 3000 ? 1 : x <= 5000 ? 5 : x <= 30000 ? 10 : x <= 50000 ? 50 : x <= 300000 ? 100 : 500
  return Math.ceil(x / step - 1e-9) * step
}

/**
 * TDnet の1日分の開示から、翌朝に買う自社株買いを選ぶ。
 * rows: parseTdnetList の rows。universe: 対象にする銘柄コードの配列（売買の多い株）。省略なら全部
 */
export function pickBuybacks(rows, universe = null) {
  const set = universe ? new Set(universe) : null
  const kessan = new Set(rows.filter(r => /決算短信|決算発表|四半期決算/.test(r.title)).map(r => r.code))
  const seen = new Set()
  const out = []
  for (const r of rows) {
    if (!isBuybackTitle(r.title) || r.time < '15:00' || kessan.has(r.code) || seen.has(r.code)) continue
    if (set && !set.has(r.code)) continue
    seen.add(r.code)
    out.push({ code: r.code, name: r.name, time: r.time, title: r.title })
  }
  return out
}

/** 増配の開示（表題に「増配」があるもの。減配・無配・下方は除く） */
export function isDividendUpTitle(t) {
  const s = String(t || '')
  // 12/7 本人の決定：題名に「増配」が無い特別配当・記念配当（配当予想の修正など）も増配に数える。「剰余金の配当」の決定（前に出した予想どおりの確定）は除く
  // 12/27 本人の決定：「配当予想の修正（増額）」のように、配当のすぐ後に「増額」とある題名も増配に数える（日本ヒューム 5262 の見落とし）。「配当予想の修正及び業績予想の増額」は配当が増えたか分からないので入れない
  const zou = /配当(?:(?!及び|および|並び|ならび|業績|優待|自己株式)[^、。])*増額/.test(s) && !/減額/.test(s)
  return (/増配/.test(s) || zou || (/(特別配当|記念配当)/.test(s) && !/剰余金の配当/.test(s))) && !/(減配|無配|下方|訂正)/.test(s)
}

/** 株式分割の開示（結果・延期・中止の報告は除く） */
export function isSplitTitle(t) {
  const s = String(t || '')
  return /株式分割/.test(s) && !/(結果|延期|中止|訂正)/.test(s)
}

/**
 * TDnet の1日分の開示から、翌朝に買う企業の行動を選ぶ（15:00以降・決算と別の日・対象の銘柄）。
 * kind: buyback（自社株買い）・divup（増配）は翌日の寄りで買い引けで売る。split（株式分割）は翌日の寄りで買い5営業日後の引けで売る
 * （research/swing/README.md：寄指で買える日の10年の成績。増配 1日目 全体比+0.48%、株式分割 5日 +0.85%・20日 +1.41%）
 */
/** 受注の開示（11/25 本人と決定：引け後の発表を翌朝の寄指（終値×1.02）で買い、同じ日の引成で売る。10年で寄り→引けの全体比 +0.25／+0.51／+0.33%） */
export function isOrderTitle(t) {
  const s = String(t || '')
  return /受注/.test(s) && !/(訂正|損失|取消)/.test(s)
}

/** 月次の売上などの定例の報告か（12/22 本人と決定・試し。受注・訂正・通期の修正・投資信託などは除く） */
export function isMonthlySalesTitle(t) {
  const s = String(t || '').normalize('NFKC')
  return /(月次|月度|既存店|\d+月(分|の|期)?.{0,6}(売上|営業|業績|販売|概況|状況|速報))/.test(s) && !/(受注|訂正|決算短信|自己株式|優待|投資信託|投資法人|運用|中止|廃止|四半期|業績予想|配当|修正|差異|特別損失|在籍|在庫|残高)/.test(s)
}
const ymAdd = (ym, k) => { const [y, m] = ym.split('-').map(Number), n = y * 12 + m - 1 + k; return `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}` }
/** 月次の報告が何月の分か（YYYY-MM）。題名に「11月度」のように書いてあればその月、無ければ発表の前の月 */
export function monthlyReportMonth(title, date) {
  const s = String(title || '').normalize('NFKC').replace(/\s/g, '').replace(/\d{1,2}月期/g, '')
  const m = (/\d月[度分]/.test(s) ? [...s.matchAll(/(\d{1,2})月[度分]/g)] : [...s.matchAll(/(\d{1,2})月(?!決算)/g)]).map(x => +x[1]).filter(x => x >= 1 && x <= 12).pop()
  const ym = String(date).slice(0, 7)
  if (!m) return ymAdd(ym, -1)
  return ymAdd(ym, -((+ym.slice(5) - m + 12) % 12))
}
/**
 * 月次の PDF の表から、売上の前年比（%。100%基準なら100を引く）を月ごとに読む（既存店の売上を優先、無ければ全店・全社）。research/swing/study_monthly_sales.mjs の読み方の本番版
 * rep＝報告の月。表の月は rep 以前のいちばん近い月とみる。返り値 { res: { 'YYYY-MM': % }, lab }。読めなければ null
 */
export function parseMonthlySalesTable(text, rep, title = '') {
  const L = String(text || '').replace(/[０-９．％＋－（）]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[−‐―▲△]/g, c => (/[▲△]/.test(c) ? '△' : '-')).replace(/Ｑ/g, 'Q').replace(/(\d) (?=月)/g, ' $1').split('\n')
  const rows = []
  let head = null, headAt = -99, ctx = ''
  L.forEach((l, i) => {
    const hs = [...l.replace(/(\d{1,2}月)まで/g, '累計　').matchAll(/(?<![\d,.])(?:\d{2,4}年)?(\d{1,2})月(?:度|分)?|[1-4]Q累計|[1-4]Q|第?\s?[1-4１-４]\s?Q|第[一二三四1-4]四?半?期?|上期|下期|上半期|下半期|通期|累計|年間|合計|年計|年度計|小計|Total/g)]
    const ms = hs.filter(m => m[1] && +m[1] >= 1 && +m[1] <= 12)
    if (ms.length >= 5 && !/[。、]/.test(l)) { head = hs.map(m => ({ x: m.index + m[0].length / 2, m: m[1] ? +m[1] : null })); headAt = i; return }
    const lz = l.replace(/[\s\u3000]/g, '')
    if (/売上|営業収益|販売高|客数|客単価|店舗数|稼働|会員|仕入/.test(lz) && !/既存店?売上|全店売上/.test(lz)) ctx = lz.slice(0, 40)
    if (!head || i - headAt > 45) return
    const lab = l.match(/^[^\d△+\-]*(?:※?\d\s)?/)[0]
    const ns = [...l.matchAll(/([△+\-]?)\s?(\d{1,3}(?:\.\d{1,2})?)\s?(%?)(?![\d,月年日])/g)].filter(m => m.index >= Math.min(lab.length, head[0].x - 12) && !/[\d,.]/.test(l[m.index - 1] || ''))
    if (!ns.length) return
    const v = ns.map(m => ({ x: m.index + m[0].length / 2, v: (/[△-]/.test(m[1]) ? -1 : 1) * +m[2], s: !!m[1], dot: /\./.test(m[2]) || m[3] }))
    if (v.filter(q => q.dot).length < v.length * 0.7) return
    const got = {}, mon = head.filter(q => q.m)
    if (v.length === head.length) v.forEach((q, j) => { if (head[j].m) got[head[j].m] = q.v })
    else if (v.length === mon.length) v.forEach((q, j) => { got[mon[j].m] = q.v })
    else for (const q of v) { const b = head.reduce((x, z) => (Math.abs(z.x - q.x) < Math.abs(x.x - q.x) ? z : x)); if (b.m && Math.abs(b.x - q.x) < 6 && !(b.m in got)) got[b.m] = q.v }
    if (!Object.keys(got).length) return
    const lb = lab.replace(/[\s\u3000]/g, '')
    const bare = /^[(（]?(全店|既存店?|全社|合計|全店合計|既存店合計)/.test(lb) && (/売上|営業収益/.test(ctx) || (!/客|店舗数|稼働|会員|仕入/.test(ctx) && /売上/.test(title)))
    const isSales = bare || /売上|営業収益|Sales|Revenue/.test(lb) || (/前年|昨対|対前|前期比|増減率|^[%(（]*$/.test(lb) && /売上|営業収益/.test(ctx))
    const same = /既存/.test(lb) || (/既存/.test(ctx) && /前年|昨対|前期比/.test(lb))
    if (!isSales || /客単価|客数|店舗数|構成|単価|件数|原価|計画|予算|目標/.test(lb)) return
    const vs = Object.values(got).map(Math.abs).sort((x, y) => x - y)
    const idx = vs[Math.floor(vs.length / 2)] > 60 && !v.some(q => q.s)
    const out = {}
    for (const [m, x] of Object.entries(got)) out[m] = round(idx ? x - 100 : x, 1)
    if (Object.values(out).some(x => Math.abs(x) > 300)) return
    rows.push({ score: (same ? 2 : 0) + (/全店|全社|合計|計/.test(lab) ? 1 : 0), out, head: headAt, lab: lab.trim().slice(0, 24) })
  })
  if (!rows.length) return null
  const best = Math.max(...rows.map(r => r.score)), lab = rows.find(r => r.score === best).lab, pick = {}, used = new Set()
  for (const r of rows) if (r.score === best && !used.has(r.head) && r.lab === lab) { used.add(r.head); for (const [m, x] of Object.entries(r.out)) if (!(m in pick)) pick[m] = x }
  const res = {}
  for (const [m, x] of Object.entries(pick)) res[ymAdd(rep, -((+rep.slice(5) - m + 12) % 12))] = x
  return { res, lab }
}
export const MSALES_TRIAL = { min: 5, minTurn: 1e8, sizeMult: 0.5, from: '2026-12-22' }
/** その月の前年比が、前の3か月の平均より何ポイント強いか。月がそろわなければ null */
export function monthlySalesChange(ys, rep) {
  const pv = [1, 2, 3].map(k => ys?.[ymAdd(rep, -k)])
  if (!ok(ys?.[rep]) || pv.some(v => !ok(v))) return null
  return { yoy: ys[rep], prev3: round((pv[0] + pv[1] + pv[2]) / 3, 1), change: round(ys[rep] - (pv[0] + pv[1] + pv[2]) / 3, 1) }
}
const pdfText = url => { const p = spawnSync('bash', ['-c', 'curl -sSL --fail --max-time 30 "$1" | pdftotext -layout -l 2 - - 2>/dev/null', '_', url], { encoding: 'utf-8', maxBuffer: 16 * 1024 * 1024 }); return p.status === 0 ? p.stdout : null }
/** IR BANK にある、rep より前の3か月の月次の報告（新しい順。月ごとに1つ） */
export async function prevMonthlyReports(code, rep, date) {
  const h = await fetchText(`https://irbank.net/${code}/ir`)
  const past = [...h.matchAll(/title="[^"|]*\| ([^"]*?)（(\d{4})\/(\d{2})\/(\d{2}) (\d{2}:\d{2})提出）" href="\/[0-9A-Z]+\/(\d+)"/g)].map(m => ({ title: m[1].replace(/&amp;/g, '&'), date: `${m[2]}-${m[3]}-${m[4]}`, id: m[6] })).filter(x => isMonthlySalesTitle(x.title) && x.date < date)
  const out = [], seen = new Set()
  for (const x of past.sort((p, q) => q.date.localeCompare(p.date))) {
    const month = monthlyReportMonth(x.title, x.date)
    if (seen.has(month) || month >= rep || month < ymAdd(rep, -3)) continue
    seen.add(month)
    out.push({ month, title: x.title, pdf: `https://f.irbank.net/pdf/${x.date.replace(/-/g, '')}/${x.id}.pdf` })
  }
  return out
}
/** 月次の報告1件を読む。表に前の3か月が無ければ、前の月の報告で補う（同じ行＝lab が同じものだけ）。確かに読めなければ error と prev（前の月の PDF）を返し、人か AI が読む */
export async function readMonthlySales(row, date) {
  const rep = monthlyReportMonth(row.title, date)
  const t = pdfText(row.pdf)
  const p = t ? parseMonthlySalesTable(t, rep, String(row.title).normalize('NFKC')) : null
  const good = p && ok(p.res[rep]) && /[^\s%(（)）]/.test(p.lab) // 行の名前が無い表は、全店か既存店か分からないので読めた扱いにしない
  const c0 = good ? monthlySalesChange(p.res, rep) : null
  if (c0) return { rep, lab: p.lab, ...c0 }
  let prev = []
  try { prev = await prevMonthlyReports(row.code, rep, date) } catch { /* 取れなければ空 */ }
  if (good) {
    const ys = { ...p.res }
    for (const x of prev) {
      if (ok(ys[x.month])) continue
      const q = parseMonthlySalesTable(pdfText(x.pdf), x.month, x.title.normalize('NFKC'))
      if (q && q.lab === p.lab) for (const [k, v] of Object.entries(q.res)) if (!(k in ys)) ys[k] = v
    }
    const c = monthlySalesChange(ys, rep)
    if (c) return { rep, lab: p.lab, ...c }
  }
  return { rep, prev, error: good ? '前の3か月の前年比がそろわず' : t ? '表の形を読めず' : 'PDF を取れず' }
}
/**
 * 受注は金額をいつもの半分（12/25 本人と決定・試し）。1回ごとの強みが弱く（10年176回 +0.05%、t 0.3）、口座全体の試算で、増え方は減らさずに大きな負けだけ小さくなった。r を書きかえて返す
 */
export function halfOrder(r) {
  if (r.kind !== 'order' || r.skip) return r
  r.size_mult = 0.5
  r.grade_how = `金額はいつもの半分（12/25〜 試し）。${r.grade_how || ''}`
  return r
}

/**
 * 月次の売上が急に強くなった会社の候補（12/22 本人と決定・試し：金額半分）。m＝{ yoy, prev3, change }。
 * 前年比が前の3か月の平均より +5pt 以上・20日平均の売買代金1億円以上なら、翌朝の寄指（終値×1.02）で買い、同じ日の引成で売る。PTS では買わない（検証していない）
 */
export function monthlySalesEvent(r, m) {
  const why = !m || !ok(m.change) ? '月次の前年比を読めず' : m.change < MSALES_TRIAL.min ? '前の3か月より5ポイント以上は強くない' : !(Number(r.turnover_avg) >= MSALES_TRIAL.minTurn) ? '売買代金1億円未満' : r.offering ? eventExtraSkip(r) : null
  const s = x => `${x >= 0 ? '+' : ''}${x}`
  const out = { ...r, kind: 'msales', ...(m || {}), skip: !!why, badge: '月次（試し）', size_mult: MSALES_TRIAL.sizeMult, expect_pct: 0.4, limit: ok(r.close) ? tickFloor(r.close * 1.02) : null, sell: '同じ日の大引けで売り（引成は11:30より後に出す）' }
  out.why = [...(m && ok(m.change) ? [`月次の売上（${m.rep || ''}${m.lab ? '・' + m.lab.replace(/\s+/g, ' ') : ''}）前年比 ${s(m.yoy)}%。前の3か月の平均 ${s(m.prev3)}% より ${s(m.change)}ポイント（12/22〜 試し・金額半分）`] : []), ...(why ? [why] : [])]
  if (!why) Object.assign(out, { grade: 'C', grade_how: '朝の寄指だけ（PTS では買わない）', grade_marks: [], grade_worries: ['試し：PTS での買いは検証していない'] })
  return out
}
/** 読めなかった月次を、AI が PDF から読んだ数字で直す。bb＝--buyback の出力、reads＝[{ code, yoy, prev: [1か月前, 2か月前, 3か月前], lab }]（前年比の%。102.8% なら 2.8）。すでに読めた行も reads があれば上書き */
export function mergeMonthlyReads(bb, reads = []) {
  const by = new Map(reads.map(x => [String(x.code), x]))
  const pool = [...(bb.msales_unread || []), ...(bb.msales_read || []), ...(bb.rows || []).filter(r => r.kind === 'msales')]
  const rows = (bb.rows || []).filter(r => !(r.kind === 'msales' && by.has(String(r.code)))), errors = [], read = (bb.msales_read || []).filter(r => !by.has(String(r.code)))
  for (const [code, x] of by) {
    const r = pool.find(q => String(q.code) === code), v = [x.yoy, ...(x.prev || [])]
    if (!r) { errors.push(`${code}：今日の月次の一覧に無い`); continue }
    if (v.length !== 4 || v.some(q => !ok(q) || Math.abs(q) > 300)) { errors.push(`${code}：数字がそろわない`); continue }
    if (rows.some(q => q.code === code)) continue
    const prev3 = round((v[1] + v[2] + v[3]) / 3, 1), e = monthlySalesEvent(r, { rep: r.rep, lab: x.lab || r.lab, yoy: x.yoy, prev3, change: round(x.yoy - (v[1] + v[2] + v[3]) / 3, 1), read_by: 'ai' })
    if (e.skip) read.push(e); else rows.push(e)
  }
  rows.sort((a, b) => (a.skip - b.skip) || ((a.kind === 'msales') - (b.kind === 'msales')))
  return { ...bb, rows, msales_read: read, msales_unread: (bb.msales_unread || []).filter(r => !by.has(String(r.code)) || errors.some(e => e.startsWith(r.code))), msales_errors: errors }
}

/** 株式の売出し・募集の開示か（12/1）。訂正・結果・中止・価格の決定は除く */
export function isOfferingTitle(t = '') {
  return /売出し|売出に関する|株式売出|募集/.test(t) && !/(訂正|結果|中止|価格等の決定|価格の決定|条件決定|新株予約権|立会外分売)/.test(t)
}
/** 12/1：企業の行動を見送る追加の理由（同じ日の株式の売出し）。無ければ null */
export function isThirdPartyTitle(t = '') {
  return /(第三者割当|新株式の発行|新株式発行)/.test(t) && !/(自己株式の処分|ストック|株式報酬|譲渡制限付)/.test(t)
}
// 12/9 本人と決定：夜の候補に A／B／C の印を付ける（swing/study_cand_score.mjs・study_entry_way.mjs）
// 心配（検証していない理由。1つでもあれば C）：同じ日に第三者割当・新株の発行／取得の割合10%以上（10年で20回・−4%以下の日が15%）／自社株買いの総額が20日平均の売買代金の1日分より小さい
// 確かな印（3つの期間そろって良い。1つ以上で A）：自社株買いの取得の割合2〜5%／良い条件2つ以上（割合を含む）／前の日に25日線より下／株価3,000円以上
// A＝夜の PTS で上限まで買ってよい、B＝PTS でも朝の寄指でもよい、C＝朝の寄指だけ（PTS で買わない。12/9 の決まり）
export function eventGrade(r) {
  const worries = []
  const marks = []
  if (r.third_party) worries.push('同じ日に第三者割当・新株の発行（割当と自社株買いがセット。検証していない）')
  if (r.kind === 'buyback' && r.size_pct >= 10) worries.push('取得の割合10%以上（10年で20回だけ・−4%以下で引けた日が15%）')
  if (r.kind === 'buyback' && r.amount_oku && r.turnover_avg && r.amount_oku * 1e8 < r.turnover_avg) worries.push('自社株買いの総額が1日の売買代金より小さい（買いの勢いが出にくい。検証していない）')
  if (r.kind === 'order' && r.order_monthly && r.order_yoy != null && r.order_yoy < 100) worries.push(`月次の受注が前年より減った（前年同月比 ${r.order_yoy}%。検証していない）`)
  if (r.kind === 'order' && r.order_monthly && r.order_yoy == null) worries.push('月次の受注速報の中身を読めず（自分で見てから）')
  if (r.kind === 'buyback' && r.size_pct >= 2 && r.size_pct < 5) marks.push('取得の割合2〜5%')
  if (r.kind === 'buyback' && r.score >= 2) marks.push('良い条件2つ以上')
  if (r.dev25 != null && r.dev25 < 0) marks.push('25日線より下')
  // 12/9 本人の希望：「株価3,000円以上」は A の印から外す
  // 12/9：自社株買いの総額が読めないときは心配を確かめられないので A にしない（GO：総額を読めずに A になった）
  const unknownAmt = r.kind === 'buyback' && !r.amount_oku
  const grade = worries.length ? 'C' : marks.length && !unknownAmt ? 'A' : 'B'
  const how = { A: '夜の PTS で上限まで買ってよい', B: 'PTS でも朝の寄指でもよい', C: '朝の寄指だけ（PTS では買わない）' }[grade]
  return { grade, grade_how: how, grade_marks: marks, grade_worries: worries, ...(unknownAmt && !worries.length ? { grade_note: '自社株買いの総額を読めず、心配を確かめられないので A にしない' } : {}) }
}
export function eventExtraSkip(r) {
  if (r.offering) return '同じ日に株式の売出し（大株主の売り。値段が決まるまで重しになりやすい。自社株買いと同時の例は翌日の引けまで平均 −3.8%・4回）'
  // 12/2：ToSTNeT-3 での取得だけでは見送らない（10年の口座全体で、外すと約−700万。外すのは売出しと同時のときだけ：約+110万・3つの期間とも同じか良い）
  return null
}
export function pickEvents(rows, universe = null) {
  const set = universe ? new Set(universe) : null
  const kessan = new Set(rows.filter(r => /決算短信|決算発表|四半期決算/.test(r.title)).map(r => r.code))
  // 12/1：同じ日に株式の売出し（大株主の売り）を出した会社（森六の例：売出しと ToSTNeT-3 の自社株買いを同時に発表）
  const offering = new Set(rows.filter(r => isOfferingTitle(r.title)).map(r => r.code))
  // 12/9：同じ日に第三者割当・新株の発行を出した会社（9658 の例：割当と同じ株数を市場で買い戻す自社株買い）。見送りではなく「心配」の印
  const thirdParty = new Set(rows.filter(r => isThirdPartyTitle(r.title)).map(r => r.code))
  const out = new Map()
  for (const r of rows) {
    if (r.time < '15:00' || kessan.has(r.code) || (set && !set.has(r.code))) continue
    const kind = isBuybackTitle(r.title) ? 'buyback' : isDividendUpTitle(r.title) ? 'divup' : isSplitTitle(r.title) ? 'split' : isOrderTitle(r.title) ? 'order' : isWakuTitle(r.title) ? 'waku' : null
    if (!kind) continue
    const prev = out.get(r.code)
    if (kind === 'waku') { if (!prev) out.set(r.code, { code: r.code, name: r.name, time: r.time, title: r.title, kind: 'buyback', waku: true, pdf: r.pdf || null, ...(offering.has(r.code) ? { offering: true } : {}), ...(thirdParty.has(r.code) ? { third_party: true } : {}) }); continue }
    if (prev && !prev.waku && (prev.kind === 'buyback' || kind === 'split' || (kind === 'order' && prev.kind !== 'order'))) continue
    out.set(r.code, { code: r.code, name: r.name, time: r.time, title: r.title, kind, pdf: r.pdf || null, ...(offering.has(r.code) ? { offering: true } : {}), ...(thirdParty.has(r.code) ? { third_party: true } : {}) })
  }
  return [...out.values()]
}

/**
 * 12/4 本人の希望：決算と同じ日の自社株買い・増配も「参考の候補」として出す（買うかは本人。決まりは変えない）。
 * kind は kday_buyback／kday_divup（答え合わせの組も分ける）。15:00以降・対象の銘柄だけ
 */
export function pickKdayEvents(rows, universe = null, divUpCodes = null) {
  const set = universe ? new Set(universe) : null
  // 12/9：表題が「配当予想の修正」だけで「増配」と書いていない会社（例：決算と同時の「業績予想の修正および配当予想の修正」）は、株探の見出しが「配当を◯円増額」なら増配として拾う
  const dvu = divUpCodes ? new Set(divUpCodes) : new Set()
  const kessan = new Set(rows.filter(r => /決算短信|決算発表|四半期決算/.test(r.title)).map(r => r.code))
  const out = new Map()
  for (const r of rows) {
    if (r.time < '15:00' || !kessan.has(r.code) || (set && !set.has(r.code))) continue
    const kind = isBuybackTitle(r.title) ? 'kday_buyback' : isDividendUpTitle(r.title) || (/配当予想の修正/.test(r.title) && !/(減配|無配|下方|訂正)/.test(r.title) && dvu.has(r.code)) ? 'kday_divup' : null
    if (!kind) continue
    const prev = out.get(r.code)
    if (prev && prev.kind === 'kday_buyback') continue
    out.set(r.code, { code: r.code, name: r.name, time: r.time, title: r.title, kind, pdf: r.pdf || null, kday: true })
  }
  return [...out.values()]
}
/** 株探の決算速報の見出しで、配当を増やしたと分かる銘柄（「配当を18円増額修正」「増配」。減額・無配は除く） */
export function kabutanDivUpCodes(rows = []) {
  return (rows || []).filter(x => /配当を[^、。]*増額|増配/.test(String(x.title || '')) && !/(減額|減配|無配)/.test(String(x.title || ''))).map(x => x.code)
}
/** 決算と同じ日の参考の点（study_event_kessan_day：翌日の寄指×1.02・引けで売る。決算の見出しが良い／悪いで2年の平均%） */
export function kdayExpect(kind, tone) {
  const T = { kday_divup: { GOOD: 0.56, BAD: 0.39, OTHER: 0.44 }, kday_buyback: { GOOD: 0.36, BAD: 0.15, OTHER: 0.16 } }[kind]
  if (!T) return null
  return tone === 'GOOD' || tone === 'REVISE_UP' ? T.GOOD : tone === 'BAD' || tone === 'REVISE_DOWN' ? T.BAD : T.OTHER
}

/**
 * 企業の行動を小さい会社まで広げる（2026-11-24 本人と決定）：いつもの銘柄（universe-wide。20日平均の売買代金がおよそ1億円以上）に無い会社でも、
 * 自社株買い・増配で、20日平均の売買代金が smallMin（既定5,000万円）以上なら残す。株式分割・優待の廃止は今までどおり universe の銘柄だけ。
 * 10年の口座全体の検証で、資金の大きさを4段階に変えても、前半・後半・直近の3つとも年率が上がった
 */
export function keepEventRow(r, inUniverse, smallMin = 5e7) {
  if (inUniverse) return true
  if (!smallMin) return false
  return (r.kind === 'buyback' || r.kind === 'divup' || r.kind === 'revup' || r.kind === 'kday_buyback' || r.kind === 'kday_divup') && Number(r.turnover_avg) >= smallMin
}
/** 株探の見出し「◯◯、今期経常を N％（N倍）上方修正」から修正の大きさ（％）。今期でない・上方修正でなければ null（12/2） */
export function revupPct(title = '') {
  const m = String(title).match(/今期.*?を([0-9.]+)(％|%|倍)上方修正/)
  if (!m) return null
  return m[2] === '倍' ? round((Number(m[1]) - 1) * 100, 1) : Number(m[1])
}
// 12/2 本人と決定（試し）：上方修正（増配・自社株買いなど無し）+10〜30% を翌朝の寄指（終値×1.02）で買い、その日の引けで売る。
// 12/11 本人と決定（本番）：範囲を +10〜20% にして正式な候補に（+20%以上は1件ずつで寄り→引け +0.07／−0.58% と翌朝に織り込み済み。study_revise_accum.mjs）
// 株探の見出し2年分の口座全体の試算で 直近 137.7→239.2%・10年 約5,544万→約7,032万（範囲は同じ2年で見つけたので試し）
export const REVUP_TRIAL = { min: 10, max: 20 }

/**
 * 小さめの会社の大きい自社株買いか（取得の割合2%以上・20日平均の売買代金3億円未満）。
 * 2026-11-21 の検証で3つの期間とも翌日の寄指の成績が +1.0〜1.5%。同じ日に企業の行動がいくつも出たら先に買う（11/22 本人と決定）
 */
export function isSmallHotBuyback(pct, turnoverAvg) {
  return Number(pct) >= 2 && Number.isFinite(turnoverAvg) && turnoverAvg > 0 && turnoverAvg < 3e8
}

/**
 * 株主優待の廃止・中止・休止（2026-11-21 本人と決定：記録だけ。本番では買わない）。15:00以降・決算と別の日・universe の銘柄。
 * 10年の検証で、翌朝は平均 −2.7% 安く始まり、その日のうちに +1.1% 戻る傾向（前半・後半とも。件数は約20ずつ）。30件ほどたまったら本当に効くか判断する
 */
export function pickYutaiEnd(rows, universe = null) {
  const set = universe ? new Set(universe) : null
  const kessan = new Set(rows.filter(r => /決算短信|決算発表|四半期決算/.test(r.title)).map(r => r.code))
  const out = new Map()
  for (const r of rows) {
    if (r.time < '15:00' || kessan.has(r.code) || (set && !set.has(r.code))) continue
    if (!(/株主優待/.test(r.title) && /(廃止|中止|休止)/.test(r.title))) continue
    if (!out.has(r.code)) out.set(r.code, { code: r.code, name: r.name, time: r.time, title: r.title, kind: 'yutai_end', pdf: r.pdf || null })
  }
  return [...out.values()]
}

/**
 * 自社株買いの開示 PDF（1〜2ページ目の pdftotext の文字）から、取得の規模を取り出す（2026-11-21 の検証：取得の割合が発行済株式の2%以上なら翌朝の買いが良い）
 * pct＝取得しうる株式の総数の、発行済株式総数（自己株式を除く）に対する割合（％。変更の開示は最後＝変更後の値）、days＝取得期間の日数、method＝市場／ToSTNeT／TOB／信託／その他
 */
export function parseBuybackPdf(text) {
  const t = String(text || '').replace(/[０-９．％]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[ \t\u3000]+/g, ' ')
  const r = { pct: null, days: null, method: null }
  const pcts = [...t.matchAll(/割合\s*[:：]?\s*約?\s*([0-9]+(?:\.[0-9]+)?)\s*[%％]/g)].map(m => +m[1])
  if (pcts.length) r.pct = pcts[pcts.length - 1]
  const per = t.match(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*[～〜~から\-－]+\s*(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/)
  if (per) r.days = Math.round((new Date(+per[4], per[5] - 1, +per[6]) - new Date(+per[1], per[2] - 1, +per[3])) / 864e5)
  // 目的（11/27 本人の希望：取得の割合より目的が大事）：「取得を行う理由」の段落から。comp＝株式報酬・従業員持株など、ma＝株式交換・M&A、return＝株主還元・資本効率、flex＝「機動的な資本政策」だけ、other＝それ以外
  r.purpose = buybackPurpose(t)
  // 12/9：「株式の取得価額の／4,000,000,000円（上限）／総額」のように、表の見出しが2行に割れて金額が間に入る形も読む
  const amt = t.replace(/([^\x00-\x7F])\s+(?=[^\x00-\x7F])/g, '$1').match(/取得価額の(?:総額)?[^0-9]{0,20}?([0-9][0-9,]*(?:\.[0-9]+)?)\s*(億|百万|千万|万)?円/)
  r.amount_oku = amt ? Math.round(Number(amt[1].replace(/,/g, '')) * ({ 億: 1e8, 千万: 1e7, 百万: 1e6, 万: 1e4 }[amt[2]] || 1) / 1e6) / 100 : null
  // 12/15 直した：「取得方法」の行があればそこだけで決める（いよぎん：取得方法は市場買付なのに、（ご参考）の「株式報酬制度に係る信託」で '信託' になっていた）
  const how = (t.match(/取得(?:の)?方法[^\n]*/) || [''])[0]
  const kind = x => /公開買付/.test(x) ? 'TOB' : /ToSTNeT|立会外/.test(x) ? 'ToSTNeT' : /信託/.test(x) ? '信託' : /市場買付|市場における|取引所における/.test(x) ? '市場' : null
  r.method = kind(how) ?? kind(t) ?? 'その他'
  return r
}

/**
 * 楽天証券の「現在取扱中の IPO」（11/28 本人と決定：IPO の抽選を注文票に出す。12/15 に続けるか決める）。
 * ページの「IPO申込(ブックビルディング申込・購入申込)」の段落から、銘柄名（コード）と、近くにある日付（ブックビルディング期間・抽選日・上場日）・仮条件を読む。
 * 取り扱いが無ければ { none: true }。形が変わって読めなければ { error }
 */
export function parseRakutenIpo(html) {
  const x = String(html || '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' | ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ')
  const i = x.indexOf('IPO申込')
  if (i < 0) return { error: 'IPO申込の段落が見つからない' }
  const seg = x.slice(i, i + 20000)
  if (/現在取り扱いはございません/.test(seg.slice(0, 400))) return { none: true, rows: [] }
  const rows = []
  for (const m of seg.matchAll(/([^|（(]{2,40})[（(]([0-9]{3}[0-9A-Z])[）)]/g)) {
    const code = m[2]
    if (rows.some(r => r.code === code)) continue
    const near = seg.slice(m.index, m.index + 800)
    const pick = re => ((near.match(re) || [])[1] || '').trim() || null
    rows.push({ code, name: m[1].replace(/[|]/g, '').trim(), bb: pick(/ブックビルディング[^|]*?[|\s]+([0-9/月日（）()~～ 　:：年-]{6,40})/), lottery: pick(/抽選日[^|]*?[|\s]+([0-9/月日（）() 年]{3,20})/), listing: pick(/上場日[^|]*?[|\s]+([0-9/月日（）() 年]{3,20})/), range: pick(/仮条件[^|]*?[|\s]+([0-9,～~〜円 ]{3,30})/) })
  }
  return { none: rows.length === 0, rows }
}

/** 自社株買いの取得期間（12/24）。s＝発表から始まるまでの日数、n＝長さ（日）。末日・元号・同年も読む。読めなければ null */
export function buybackPeriod(text, date) {
  const t = String(text || '').normalize('NFKC').replace(/\s+/g, '').replace(/元年/g, '1年').replace(/年(\d{1,2})月末日?/g, '年$1月99日').replace(/同年/g, '')
  if (/取得(?:する|の|を行う)?期間.{0,60}?売出/.test(t)) return null // 株式の売出しと一緒のものは、始まる日が決まっていない
  const Y = (g, y) => (g === '令和' ? 2018 : g === '平成' ? 1988 : 0) + Number(y)
  const D = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5, d0 = Date.parse(date) / 864e5
  const re = /(令和|平成)?(\d{1,4})年(\d{1,2})月(\d{1,2})日(?:[((][^))]{1,6}[))])?(?:から|より|[~〜～\-‐−–—―ー])(?:(令和|平成)?(\d{1,4})年)?(?:(\d{1,2})月)?(\d{1,2})日/g
  for (const i of [...t.matchAll(/取得(?:する|の|を行う)?(?:期間|期日|日程)|買付(?:け)?期間/g)].map(m => m.index)) {
    re.lastIndex = i; const m = re.exec(t); if (!m || m.index - i > 60) continue
    const y1 = Y(m[1], m[2]), a = D(y1, +m[3], +m[4]), b = D(m[6] ? Y(m[5], m[6]) : y1, +(m[7] || m[3]), +Math.min(+m[8], new Date(Date.UTC(m[6] ? Y(m[5], m[6]) : y1, +(m[7] || m[3]), 0)).getUTCDate()))
    if (a >= d0 - 1 && a - d0 <= 120 && b >= a && b - a <= 800) return { s: a - d0, n: b - a + 1 }
  }
  return null
}

/**
 * 決まりでは見送りの自社株買いを、発表の夜の PTS で安く買えたら候補にする（12/24 本人の希望：PTS でいくらまでならよいかで候補を広げたい）。参考。決まりの注文には入れない。
 * 終値の+1%まで・翌日の引けで売る。10年の検証（swing/study_ev_pts.mjs。PTS の値段は本物の記録35件のずれから見積もり）：ほかの良い条件0 平均+0.55%・勝ち63%、良い条件1つ +0.73%・59%（どちらも3つの期間ともプラス）
 * +3%までで平均はほぼ0になる。中身を読めない回・売出しと同じ日・市場で買わないもの・決算と同じ日は出さない
 */
export const PTS_REF_PCT = 1
export function ptsRef(r) {
  if (r?.kind !== 'buyback' || !r.skip || r.waku || r.offering || r.third_party || r.out_of_rule) return null
  if (!(r.close > 0) || r.size_pct == null || !r.purpose || r.method !== '市場') return null
  const limit = tickFloor(r.close * (1 + PTS_REF_PCT / 100))
  const pts = Number(r.pts_price) > 0 ? Number(r.pts_price) : null
  return { limit, pct: PTS_REF_PCT, sell: '翌日の引け', pts, over: pts !== null ? pts > limit : null }
}

/**
 * 自社株買いの「内容から見た目安」（12/24 本人の希望：内容の大きさを見て PTS でいくらまでか決めたい）。参考。寄指・株数・買う買わないは変えない。
 * 式：取得の割合・会社の1日の買い・良い条件の数（割合2%以上を足す前）・目的・買い始めるまでの日数から、翌日の引けが終値から何%か。10年647件で作った（research/swing/content_value_buyback.py）
 * 前だけで作って後で確かめた順位の相関は 前半 0.36／後半 0.43／直近 0.54。目安3〜4%の128件の本当の引けは平均+3.75%。1件ごとのぶれは大きい（上下5%ほど）
 * cap＝決まりで買うものを PTS で買うときの上限の参考＝目安−0.8%（0〜+4%、寄指より上にはしない）。決まりで見送るものは式より一律+1%が良かったので ptsRef のまま
 */
export function contentRef(r) {
  if (r?.kind !== 'buyback' || r.waku || r.offering || r.third_party || r.out_of_rule || /ToSTNeT|TOB/.test(r.method || '')) return null
  if (!(r.close > 0) || !(r.size_pct > 0) || !(r.pace_pct > 0) || !r.purpose || r.score_base == null) return null
  const cl = (x, a, b) => Math.min(b, Math.max(a, x))
  const pct = 1.555 + 1.334 * Math.log(cl(r.size_pct, 0.3, 12)) + 0.18 * Math.log(cl(r.pace_pct, 0.5, 60)) + 0.622 * r.score_base + (/^(return|ma)$/.test(r.purpose) ? 0.409 : 0) - 2.827 * cl(r.period_start ?? 1, 0, 60) / 30
  const o = { pct: round(pct, 1), price: tickFloor(r.close * (1 + pct / 100)) }
  if (!r.skip) { o.cap_pct = round(cl(pct - 0.8, 0, 4), 1); o.cap = Math.min(tickFloor(r.close * (1 + o.cap_pct / 100)), Number(r.limit) || Infinity) }
  return o
}
/**
 * 12/24 本人と決定（試し）：決まりで買う自社株買いを発表の夜の PTS で買うときの上限は、寄指の値段ではなく内容の目安（contentRef の cap）まで。
 * A・B だけ（C は今までどおり PTS で買わない）。朝の寄指・株数・売り方は変えない。目安が出せないとき（中身を読めない・題名のちがう自社株買い）は今までどおり。CONTENT_PTS_CAP を false にすると前の決まりに戻る
 */
export const CONTENT_PTS_CAP = true
export function contentCapHow(r) {
  const v = r.content_ref
  // 終値がまだ決まっていない間（closeProvisional）は円で書かない
  if (CONTENT_PTS_CAP && r.close_prov && v && v.cap_pct != null && ['A', 'B'].includes(r.grade)) return { ...r, pts_cap_pct: v.cap_pct, grade_how: `夜の PTS は 終値+${v.cap_pct}%まで（内容から決めた上限・試し。これより高ければ買わず、朝の寄指を待つ）` }
  if (!CONTENT_PTS_CAP || !v?.cap || !['A', 'B'].includes(r.grade)) return r
  return { ...r, pts_cap: v.cap, pts_cap_pct: v.cap_pct, grade_how: `夜の PTS は ${v.cap.toLocaleString('ja-JP')}円まで（内容から決めた上限・試し。これより高ければ買わず、朝の寄指を待つ）` }
}
/** その日の終値がまだ決まっていないか（12/24）。株価は15〜20分遅れなので、当日は15:50より前なら未確定とみる。date・closeDate は YYYY-MM-DD、now は Date */
export function closeProvisional(date, closeDate, now = new Date()) {
  if (closeDate !== date) return true
  const j = new Date(now.getTime() + 9 * 3600e3).toISOString()
  return j.slice(0, 10) === date && j.slice(11, 16) < '15:50'
}
export const contentText = v => v.price == null ? `内容から見た目安：翌日の引け ${v.pct >= 0 ? '+' : ''}${v.pct}%${v.cap_pct != null ? `。夜の PTS の上限 終値+${v.cap_pct}%` : '（参考）'}` : `内容から見た目安：翌日の引け ${v.pct >= 0 ? '+' : ''}${v.pct}%（${v.price.toLocaleString('ja-JP')}円くらい）${v.cap ? `。夜の PTS の上限 ${v.cap.toLocaleString('ja-JP')}円` : '（参考）'}`

/** 会社が1日に買う量の目安（12/24 本人の希望：候補にも出す）：総額を取得期間の営業日で割り、ふだんの売買代金（20日平均）に対する%。総額・期間・売買代金のどれかが無ければ null */
export function buybackPace(amountOku, days, turnover) {
  if (!(amountOku > 0) || !(days > 0) || !(turnover > 0)) return null
  return Math.round(amountOku * 1e8 / Math.max(1, days * 245 / 365) / turnover * 1000) / 10
}

/** 自社株買いの目的（「取得を行う理由」の段落）。comp・ma・return・flex・other。段落が見つからなければ全体から */
export function buybackPurpose(text) {
  const t = String(text || '').replace(/[ \t\u3000\r\n]+/g, '')
  const m = t.match(/(取得を行う理由|取得する理由|取得の理由|取得理由)(.{0,300}?)(２．|2\.|（２）|\(2\)|取得に係る事項)/)
  const r = m ? m[2] : t.slice(0, 600)
  if (/株式報酬|譲渡制限付株式|ストック・?オプション|株式給付|従業員持株|持株会|ESOP|役員報酬|インセンティブ|新株予約権の行使に(備|充)/.test(r)) return 'comp'
  if (/株式交換|M&A|Ｍ＆Ａ|企業買収|代用/.test(r)) return 'ma'
  if (/株主還元|株主への(利益)?還元|資本効率|ROE|ＲＯＥ|総還元|株主価値|１株当たり|1株当たり/.test(r)) return 'return'
  if (/機動的な資本政策/.test(r)) return 'flex'
  return 'other'
}

/** 自社株買いの開示 PDF を読んで parseBuybackPdf の結果を返す。読めなければ { error } */
export function fetchBuybackPdf(url, date) {
  if (!url) return { error: 'PDFの場所が無い' }
  const r = spawnSync('bash', ['-c', 'curl -sSL --fail --max-time 30 "$1" | pdftotext -layout -l 2 - -', '_', url], { encoding: 'utf-8', maxBuffer: 16 * 1024 * 1024 })
  if (r.status !== 0 || !r.stdout) return { error: 'PDFを読めませんでした' }
  return { ...parseBuybackPdf(r.stdout), ...(date ? { period: buybackPeriod(r.stdout, date) } : {}) }
}

/**
 * 受注の開示 PDF の中身（11/26 本人と決定：寄りの%だけでなく内容も注文票に出す。買い方の決まりは変えない）
 * amount＝受注金額（円）、sales＝PDF の参考の表の売上高（円。今期予想が先）、ratio_direct＝「売上高の10%以上」とだけ書く開示の割合、monthly＝月次の受注実績
 * 検証（swing/study_order_size.mjs、60件）：売上の10%以上で寄りが+2%超は 寄り→引け −0.19／−1.39／−3.42%（負け）、売上の3〜10%は3つともプラス（14回）
 */
export function parseOrderPdf(text) {
  const z = String(text || '').replace(/[０-９．，％]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\u3000/g, ' ')
  const t = z.replace(/([^\x00-\x7F]) +(?=[^\x00-\x7F])/g, '$1').replace(/[ \t]+/g, ' ')
  const r = { amount: null, sales: null, ratio_direct: null }
  const m = t.match(/(?:受注金額|受注額|契約金額|受注総額|受注高|金額)[^0-9\n]{0,20}?([0-9][0-9,]*(?:\.[0-9]+)?) ?(億|千万|百万|万)?円/)
  if (m) r.amount = Number(m[1].replace(/,/g, '')) * ({ 億: 1e8, 千万: 1e7, 百万: 1e6, 万: 1e4 }[m[2]] || 1)
  const d = t.match(/売上高?の([0-9.]+)%以上/)
  if (d) r.ratio_direct = Number(d[1])
  const i = t.indexOf('売上高')
  if (i >= 0) {
    const u = t.match(/単位[:：]\s*(百万円|千円|億円|円)/)
    const unit = u ? { 百万円: 1e6, 千円: 1e3, 億円: 1e8, 円: 1 }[u[1]] : 1e6
    const nums = [...t.slice(i, i + 1200).matchAll(/([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{3,})(?![0-9.%年月])/g)].map(x => Number(x[1].replace(/,/g, ''))).filter(x => x >= 100)
    if (nums.length) r.sales = nums[0] * unit
  }
  return r
}

/** 受注の開示の題名が「月次の受注実績」か（毎月の定例の報告。受注の大きさとは関係なく出る） */
export function isMonthlyOrderTitle(t) {
  return /(月次|月度|受注実績|受注高|受注状況|受注残)/.test(String(t || ''))
}

/**
 * 月次の受注速報の PDF の文字から「前年同月比」を読む（12/10 本人：受注は中身まで見る）。
 * 「前年同月比」「前年比」「前年同月」を含む最初の行の、最後の % を合計とみる（例：注文住宅 80%・…・合計 91% → 91）。
 * 読めなければ null。yoy は前年＝100 の%（91 なら前年より −9%）
 */
export function parseMonthlyOrderPdf(text) {
  const lines = String(text || '').split('\n')
  for (let i = 0; i < lines.length; i++) {
    if (!/前年同月比|前年比|前年同月/.test(lines[i])) continue
    for (const l of [lines[i], lines[i + 1] || '']) {
      const ps = [...l.matchAll(/(-?[0-9]+(?:\.[0-9]+)?)\s*[%％]/g)].map(m => Number(m[1]))
      if (ps.length) {
        const v = ps[ps.length - 1]
        // 「増減率」の書き方（+5.2% など）なら 100 を足す。100 前後の書き方はそのまま
        const yoy = /増減|伸び率/.test(l) || v < 30 ? 100 + v : v
        return { yoy, line: l.trim().replace(/\s+/g, ' ').slice(0, 80) }
      }
    }
  }
  return { yoy: null, line: null }
}

/** 受注の大きさの一言（売上の何%か）と、検証の結果の注意 */
export function orderSizeNote(ratio) {
  if (!Number.isFinite(ratio)) return null
  if (ratio >= 10) return `売上の${round(ratio, 1)}%の大きい受注（検証：寄りが+2%を超えて始まった日は、その日のうちに平均で負け。寄指+2%のまま）`
  if (ratio >= 3) return `売上の${round(ratio, 1)}%の受注（検証：3〜10%は3つの期間ともプラス。ただし14回だけ）`
  return `売上の${round(ratio, 1)}%の小さい受注`
}

/** 自社株買いの良い条件の数（0〜3）。repeat＝1年以内にも自社株買いの決定があった、dev25＝25日線からの位置（%）、time＝発表の時刻 */
export function buybackScore({ time, dev25, repeat }) {
  const why = []
  if (repeat === false) why.push('久しぶりの自社株買い')
  if (time && time < '15:30') why.push('15時台前半の発表')
  if (ok(dev25) && dev25 < 0) why.push('25日線の下')
  return { score: why.length, why }
}

/** IR BANK の適時開示一覧から、date より前の1年以内に自社株買いの決定があったか */
export async function fetchBuybackRepeat(code, date) {
  const html = await fetchText(`https://irbank.net/${code}/ir?_=${Date.now()}`)
  const from = `${Number(date.slice(0, 4)) - 1}${date.slice(4)}`
  for (const m of String(html).matchAll(/title="[^"|]*\| ([^"]*?)（(\d{4})\/(\d{2})\/(\d{2}) (\d{2}:\d{2})提出）"/g)) {
    const d = `${m[2]}-${m[3]}-${m[4]}`
    if (d < date && d >= from && isBuybackTitle(m[1])) return true
  }
  return false
}

/** ある日の適時開示をまとめて取る（date は YYYYMMDD、省略で今日。codes を渡すとその銘柄だけ残す） */
export async function fetchTdnet(date, { codes = [], maxPages = 40 } = {}) {
  const ymd = date || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '')
  const out = { date: `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`, source: 'TDnet 適時開示情報閲覧サービス（過去約1か月まで）', rows: [] }
  let last = 1
  for (let pg = 1; pg <= Math.min(last, maxPages); pg++) {
    let html
    try {
      html = await fetchText(`https://www.release.tdnet.info/inbs/I_list_${String(pg).padStart(3, '0')}_${ymd}.html`)
    } catch (e) {
      if (pg === 1) out.error = `一覧を取得できませんでした（${e.message}）`
      break
    }
    const r = parseTdnetList(html)
    if (pg === 1) last = r.last_page
    out.rows.push(...r.rows)
    if (!r.rows.length) break
    await sleep(300)
  }
  out.total = out.rows.length
  if (codes.length) out.rows = out.rows.filter(x => codes.includes(x.code))
  out.flagged = out.rows.filter(x => x.tags.some(t => ['DILUTION', 'DANGER', 'LOSS', 'REVISION', 'TOB', 'DELAY'].includes(t)))
  return out
}

/** 決算短信の表の数字（「1,115」「△17」「－」）を数に。読めないものは null */
function tanshinNum(s) {
  const t = String(s).replace(/,/g, '').replace(/^[△▲]/, '-').replace(/^\((.+)\)$/, '-$1')
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null
}

/**
 * 決算短信の1ページ目（pdftotext -layout の文字）から要点を取り出す。
 * 返り値：kind（中間・四半期・通期）、actual（今期の累計：sales・salesYoY・op・opYoY・ord・ordYoY・net・netYoY。△はマイナス、－は null）、
 * forecast（通期の予想。同じ項目）、revised（直近の業績予想からの修正の有無 true/false/null）、eqRatio（自己資本比率%）、
 * progressOp（営業利益の通期予想に対する進み具合%。通期の決算なら null）。列が4組でない（銀行など）ときは pairs だけ返す
 */
export function parseTanshin(text) {
  const lines = String(text).split('\n')
  const out = { kind: null, actual: null, forecast: null, revised: null, eqRatio: null, progressOp: null, pairs: null }
  const head = lines.slice(0, 5).join(' ')
  out.kind = /中間/.test(head) ? 'half' : /四半期/.test(head) ? 'quarter' : /決算短信/.test(head) ? 'full' : null
  const z2h = s => s.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
  const rowVals = (line) => {
    const toks = line.trim().split(/\s+/)
    // 先頭の見出し（「2027年３月期中間期」「通期」など）を飛ばす。見出しが空白で割れていることがある
    let k = 0
    while (k < toks.length && tanshinNum(toks[k]) === null && !/^[－―—-]$/.test(toks[k])) k++
    return toks.slice(k).map(t => (/^[－―—-]$/.test(t) ? null : tanshinNum(t)))
  }
  const toObj = (v) => {
    const n = Math.floor(v.length / 2)
    if (n < 4) return { pairs: v }
    const [sales, salesYoY, op, opYoY, ord, ordYoY, net, netYoY] = v
    return { sales, salesYoY, op, opYoY, ord, ordYoY, net, netYoY }
  }
  // 1．の（1）経営成績：最初の「百万円」の行のあと、年の見出しで始まる最初の行
  const i1 = lines.findIndex(l => /経営成績|業績/.test(l) && /[（(]\s*[1１]\s*[）)]/.test(l))
  if (i1 >= 0) {
    for (let i = i1 + 1; i < Math.min(lines.length, i1 + 15); i++) {
      if (/^\s*(令和)?\d{1,4}\s*年/.test(z2h(lines[i])) && /\d/.test(lines[i].replace(/^\s*\S+/, ''))) {
        const v = rowVals(z2h(lines[i]).replace(/^\s*(令和)?\d{1,4}\s*年\s*\d{1,2}\s*月期\S*/, ''))
        // 列が多いと最後の数字が次の行に折り返すことがある（見出しの無い、数字だけの行）
        const nx = lines[i + 1] || ''
        if (v.length < 8 && nx.trim() && !/年/.test(nx) && nx.trim().split(/\s+/).every(t => tanshinNum(t) !== null || /^[－―—-]$/.test(t))) v.push(...rowVals(nx))
        if (v.length >= 6) {
          const o = toObj(v)
          if (o.pairs) out.pairs = v
          else out.actual = o
        }
        break
      }
    }
  }
  const eq = lines.findIndex(l => /自己資本比率|親会社所有者帰属持分比率/.test(l))
  if (eq >= 0) {
    for (let i = eq + 1; i < Math.min(lines.length, eq + 5); i++) {
      if (/^\s*(令和)?\d{1,4}\s*年/.test(z2h(lines[i]))) {
        const v = rowVals(z2h(lines[i]).replace(/^\s*(令和)?\d{1,4}\s*年\s*\d{1,2}\s*月期\S*/, ''))
        // 列は 総資産・純資産・自己資本比率（・1株当たり純資産）の順
        if (v.length >= 3) out.eqRatio = v[2]
        break
      }
    }
  }
  // 3．業績予想：「通期」で始まる行
  const i3 = lines.findIndex(l => /業績予想/.test(l) && /^\s*[3３][．.]/.test(l))
  if (i3 >= 0) {
    for (let i = i3 + 1; i < Math.min(lines.length, i3 + 15); i++) {
      if (/^\s*通\s*期/.test(lines[i])) {
        const v = rowVals(lines[i].replace(/^\s*通\s*期/, ''))
        if (v.length >= 8) out.forecast = toObj(v)
        break
      }
    }
    const rv = lines.slice(i3).join('\n').match(/業績予想からの修正の有無\s*[：:]\s*(有|無)/)
    if (rv) out.revised = rv[1] === '有'
  }
  if (out.kind !== 'full' && out.actual?.op != null && out.forecast?.op > 0) out.progressOp = Math.round(out.actual.op / out.forecast.op * 1000) / 10
  return out
}

/**
 * 12/10 本人の希望：★決算増配は、決算の中身（短信）も確かめてから候補にする。
 * tanshin＝parseTanshin の結果（読めなければ null か {error}）、tone＝株探の見出し（GOOD／REVISE_UP／BAD／REVISE_DOWN／null）。
 * ok：true＝好決算として候補、false＝候補にしない、'check'＝短信を読めず見出しだけ良い（本人が中身を見てから）
 */
export function kdayContent(tanshin, tone) {
  const sg = v => v == null ? '—' : `${v >= 0 ? '+' : ''}${v}%`
  const a = tanshin && !tanshin.error ? tanshin.actual : null
  const f = tanshin && !tanshin.error ? tanshin.forecast : null
  const parts = []
  if (a) parts.push(`今期${tanshin.kind === 'half' ? '中間' : tanshin.kind === 'quarter' ? 'の四半期まで' : ''}：売上 ${sg(a.salesYoY)}・営業益 ${sg(a.opYoY)}`)
  if (tanshin?.progressOp != null) parts.push(`通期予想の営業益への進み ${tanshin.progressOp}%`)
  if (f && f.opYoY != null) parts.push(`通期予想の営業益 ${sg(f.opYoY)}`)
  if (tanshin?.revised != null) parts.push(`予想の修正 ${tanshin.revised ? '有' : '無'}`)
  if (tanshin?.eqRatio != null) parts.push(`自己資本比率 ${tanshin.eqRatio}%`)
  const summary = parts.length ? parts.join('・') : '決算短信を読めず'
  const worries = []
  if (f && f.opYoY != null && f.opYoY < 0) worries.push('通期予想は営業減益')
  if (tone === 'BAD' || tone === 'REVISE_DOWN') return { ok: false, summary, why: '決算の見出しが悪い・下方修正', worries }
  if (a && a.opYoY != null && a.opYoY < 0) return { ok: false, summary, why: '短信で営業減益（好決算でない）', worries }
  if (tone === 'GOOD' || tone === 'REVISE_UP') return { ok: a ? true : 'check', summary, why: a ? '決算の見出しが良く、短信も営業増益' : '決算の見出しは良いが短信を読めず（自分で中身を見てから）', worries }
  if (a && a.opYoY != null && a.opYoY > 0 && (a.salesYoY == null || a.salesYoY >= 0)) return { ok: true, summary, why: '株探の見出しはまだ無いが、短信で増収・営業増益', worries }
  return { ok: false, summary, why: '好決算と確かめられない', worries }
}

/** 決算短信の PDF（URL）を落として1ページ目を読む。pdftotext が要る */
export function fetchTanshin(url) {
  const r = spawnSync('bash', ['-c', 'curl -sSL --fail --max-time 30 "$1" | pdftotext -layout -l 1 - -', '_', url], { encoding: 'utf-8', maxBuffer: 16 * 1024 * 1024 })
  if (r.status !== 0 || !r.stdout) return { url, error: `PDFを読めませんでした（${(r.stderr || '').trim().slice(0, 80) || r.status}）` }
  return { url, ...parseTanshin(r.stdout) }
}

// 世界の状況（前の夜の米国・半導体・VIX・ドル円・米金利）。10年の検証（research/swing/study_world.mjs）の結果を、朝の目安の言葉にする
export const US_DOWN_CUT = -2
export const US_DOWN_MUL = 1.5
// 12/20 本人と決定（本番）：夜の時点で分かる SOX（半導体指数）の20日の騰落が −10% 以下なら、自社株買い・増配の株数を ×1.5（現金の範囲で）。NASDAQ の ×1.5 とは重ねがけ（両方で ×2.25）。
//   10年の口座全体（今の本番＝NASDAQ 1.5倍入りに重ねて）：年率 75.9／94.7／158.3% → 78.1／97.7／159.7%・10年 62.7 → 64.9%・一番下げ −20.0 → −20.2%。年ごとは良い5・悪い3・同じ2。全期間を見てから作った案なので割り引いて見る。settings.soxEvMul が false なら使わない
export const SOX_EV_CUT = -10
export const SOX_EV_MUL = 1.5
/** SOX の日足（[{date, c}] 古い順）から、最後の足の20日の騰落%を出す */
export function sox20(bars) {
  const s = (bars || []).filter(x => ok(x.c))
  const i = s.length - 1
  return i >= 20 ? { date: s[i].date, pct: round((s[i].c / s[i - 20].c - 1) * 100, 2) } : null
}
export const WORLD_SYMBOLS = { spx: '^GSPC', sox: '^SOX', vix: '^VIX', jpy: 'JPY=X', tnx: '^TNX', nkf: 'NIY=F', ndq: '^IXIC' }

/** Yahoo の日足を取る（米国はニューヨークの日付、ドル円はロンドンの日付） */
export async function fetchWorld() {
  const out = {}
  for (const [k, sym] of Object.entries(WORLD_SYMBOLS)) {
    try {
      const j = JSON.parse(await fetchText(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=3mo&interval=1d`))
      const r = j.chart.result[0]
      const q = r.indicators.quote[0]
      const off = k === 'jpy' ? 0 : -5 * 3600
      out[k] = r.timestamp.map((t, i) => ({ date: new Date((t + off) * 1000).toISOString().slice(0, 10), c: q.close[i] })).filter(x => x.c !== null && x.c !== undefined)
    } catch {
      out[k] = []
    }
    await sleep(200)
  }
  return out
}

/**
 * 日経平均先物（CME・円建て NIY=F。ほぼ24時間取引）の最新値と、日経平均の最後の終値との差（2026-11-21 本人の希望）。
 * 夜間・早朝の先物は、翌朝の寄りがどのくらい高く・安く始まりそうかの目安。返り値: {fut, futTime（日本時間）, n225, n225Date, vs_close_pct}
 */
export function nikkeiFutBrief(fut, n225) {
  const last = j => {
    const r = j?.chart?.result?.[0]
    if (!r) return null
    const c = r.indicators?.quote?.[0]?.close || []
    let k = c.length - 1
    while (k >= 0 && (c[k] === null || c[k] === undefined)) k--
    const price = ok(r.meta?.regularMarketPrice) ? r.meta.regularMarketPrice : k >= 0 ? c[k] : null
    const t = ok(r.meta?.regularMarketTime) ? r.meta.regularMarketTime : k >= 0 ? r.timestamp[k] : null
    return ok(price) && ok(t) ? { price, t } : null
  }
  const f = last(fut)
  const n = last(n225)
  if (!f || !n) return null
  const jst = t => new Date((t + 9 * 3600) * 1000).toISOString().slice(0, 16).replace('T', ' ')
  return { fut: round(f.price, 0), futTime: jst(f.t), n225: round(n.price, 2), n225Date: jst(n.t).slice(0, 10), vs_close_pct: round((f.price / n.price - 1) * 100, 2) }
}

export async function fetchNikkeiFut() {
  const get = async s => JSON.parse(await fetchText(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s)}?range=5d&interval=15m`))
  try {
    return nikkeiFutBrief(await get('NIY=F'), await get('^N225'))
  } catch {
    return null
  }
}

/**
 * 日本の日付 jpDate の朝に分かっている海外の動き（jpDate より前の日付の最後の足）と、検証にもとづく目安。
 * wd: fetchWorld の結果。返り値: {asOf, spx, sox, vix, vix5, jpy, tnx, spx20, usBear, notes: [文]}
 */
export function worldBrief(wd, jpDate) {
  const d = jpDate || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)
  const at = (s) => {
    let i = -1
    for (let k = 0; k < (s || []).length; k++) if (s[k].date < d) i = k
    return i
  }
  const chg = (k, n = 1) => {
    const s = wd[k] || []
    const i = at(s)
    return i >= n ? round((s[i].c / s[i - n].c - 1) * 100, 2) : null
  }
  const vi = at(wd.vix)
  const ti = at(wd.tnx)
  const si = at(wd.spx)
  const out = {
    date: d,
    asOf: si >= 0 ? wd.spx[si].date : null,
    spx: chg('spx'), sox: chg('sox'), ndq: chg('ndq'), jpy: chg('jpy'), spx20: chg('spx', 20), vix5: chg('vix', 5),
    vix: vi >= 0 ? round(wd.vix[vi].c, 1) : null,
    tnx: ti >= 1 ? round(wd.tnx[ti].c - wd.tnx[ti - 1].c, 3) : null,
    nkf: chg('nkf')
  }
  out.usBear = out.spx20 !== null && out.spx20 <= -5
  // 12/17 本人と決定（本番）：前の夜の NASDAQ が −2% 以下なら、その朝の自社株買い・増配の株数を注文票の qty_usdown（金額×1.5）にする（10年の口座全体で3つの期間とも今以上。study_events_strongday・study_combined の usDownMul 1.5）
  out.usDown = out.ndq !== null && out.ndq <= US_DOWN_CUT
  const notes = []
  if (out.spx !== null && out.spx <= -2) notes.push('前の夜の S&P500 が大きく下げた：TOPIX は寄りで平均 −1.6% ほど安く始まりやすいが、そのあと引けにかけて戻りやすい（+0.3%）。寄りで投げない')
  else if (out.spx !== null && out.spx <= -1) notes.push('前の夜の S&P500 が下げた：寄りは平均 −0.9% ほど安く始まりやすい')
  else if (out.spx !== null && out.spx >= 1) notes.push('前の夜の S&P500 が上げた：寄りは平均 +0.8% ほど高く始まりやすく、そのあと下がりやすい。寄りで追わない')
  if (out.sox !== null && out.sox <= -3) notes.push('前の夜の半導体（SOX）が −3% 以下：寄りは安く始まりやすいが、そのあと戻りやすい')
  else if (out.sox !== null && out.sox >= 3) notes.push('前の夜の半導体（SOX）が +3% 以上：寄りは高く始まりやすいが、そのあと下がりやすい')
  if (out.vix5 !== null && out.vix5 >= 30) notes.push('VIX が5日で +30% 以上：寄りは安く始まりやすい（平均 −0.9%）。そのあとは少し戻りやすい')
  if (out.jpy !== null && out.jpy <= -1) notes.push('急な円高（ドル円 −1% 以下）：寄りは安く始まりやすい（平均 −0.6%）')
  else if (out.jpy !== null && out.jpy >= 1) notes.push('急な円安（ドル円 +1% 以上）：寄りは高く始まりやすい（平均 +0.7%）')
  if (out.usBear) notes.push(`米国が下げ相場（S&P500 が20日で ${out.spx20}%）：10年ではこの間のスイングの候補は平均 −0.12R だが、56年の日経平均では2010年代からはふつうと同じか良い（口座全体でスイングを減らしても良くならなかった）。件数は変えない`)
  if (out.vix !== null && out.vix >= 30) notes.push('VIX が30以上：この間に出たスイングの候補は10年で平均 +0.38R（恐怖が強いときの押し目は成績が良かった）。急騰の押し目は −0.10R で不利')
  out.notes = notes
  return out
}

/** 松井証券のランキング（デイトレ適性など）の表を読む */
export function parseMatsuiRanking(html) {
  const tables = String(html).match(/<table class="m-table"[\s\S]*?<\/table>/g) || []
  const table = tables.find(t => /<tbody>/.test(t)) || ''
  const rows = []
  for (const tr of (table.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] || '').split(/<tr>/).slice(1)) {
    const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1])
    const m = strip(tds[1]).match(/^(.*?)\s+([0-9A-Z]{4})\s+(\S+)$/s)
    if (!m) continue
    const ch = strip(tds[3]).match(/([-+]?[\d,.]+)\(([-+]?[\d.]+)%\)/)
    const val = t => num(strip(t).replace(/^[^：]*：/, ''))
    rows.push({
      rank: num(strip(tds[0])), name: m[1].replace(/\s+/g, ''), code: m[2], market: m[3],
      price: num(strip(tds[2])), change_pct: ch ? Number(ch[2]) : null,
      volume: val(tds[4]), turnover: val(tds[5]), range_pct: num(strip(tds[6]).replace(/^[^：]*：/, '').replace('%', ''))
    })
  }
  const asOf = String(html).match(/(\d{4}\/\d{1,2}\/\d{1,2}\s+\d{1,2}:\d{2})/)?.[1] || null
  return { as_of: asOf, rows }
}

/** 松井証券のランキングを取る。kind は 'day-trading-morning'（デイトレ適性）・'rise'（値上がり）・'tick'（約定回数） */
export async function fetchMatsuiRanking(kind = 'day-trading-morning') {
  const r = parseMatsuiRanking(await fetchText(`https://finance.matsui.co.jp/ranking-${kind}/index`))
  return { source: `松井証券 ランキング（${kind}）`, ...r }
}

/** IR BANK の銘柄ページの「決算発表資料」の表（提出日・時間・区分・表題）を読む。2013年ごろからある */
export function parseIrbankHistory(html) {
  const t = (String(html).match(/<table[\s\S]*?<\/table>/g) || []).find(x => x.includes('提出日') && x.includes('区分')) || ''
  const rows = []
  for (const tr of t.match(/<tr[\s\S]*?<\/tr>/g) || []) {
    const td = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => strip(m[1]))
    if (td.length >= 4 && /^\d{4}\/\d{2}\/\d{2}$/.test(td[0])) rows.push({ date: td[0].replace(/\//g, '-'), time: td[1], kind: td[2], title: td[3] })
  }
  return rows
}

/**
 * 過去の決算発表日から、次の決算発表日を見積もる（去年の同じ時期の発表日 ＋ 364日。曜日がそろう）。
 * 同じ区分（1Q・2Q・3Q・通期）をすでに今年発表していれば、その分は除く。
 */
export function estimateNextEarnings(rows, today) {
  const add = (d, n) => {
    const x = new Date(d + 'T00:00:00Z')
    x.setUTCDate(x.getUTCDate() + n)
    return x.toISOString().slice(0, 10)
  }
  const kessan = rows.filter(r => ['1Q', '2Q', '3Q', '通期'].includes(r.kind) && r.date <= today)
  const cands = []
  for (const r of kessan) {
    const next = add(r.date, 364)
    if (next < today || next > add(today, 200)) continue
    const done = kessan.some(x => x.kind === r.kind && x.date > add(r.date, 300))
    if (!done) cands.push({ date: next, kind: r.kind, last_year: r.date, time: r.time })
  }
  cands.sort((a, b) => a.date.localeCompare(b.date))
  return cands[0] || null
}

/**
 * IR BANK の適時開示一覧（/<code>/ir）から、株が増える資金調達（MSワラント＝行使価額修正条項付の新株予約権、
 * 転換社債、第三者割当の新株）の開示を拾う。リンクの title「… | 表題（YYYY/MM/DD HH:MM提出）」を読む。
 * ストック・オプションは除く。
 */
export function parseDilution(html) {
  const out = []
  const seen = new Set()
  for (const m of String(html).matchAll(/title="[^"|]*\| ([^"]*?)（(\d{4})\/(\d{2})\/(\d{2}) (\d{2}:\d{2})提出）"/g)) {
    const title = m[1].replace(/&amp;/g, '&')
    if (/ストック・オプション|ストックオプション/.test(title)) continue
    const ms = /行使価額修正|修正条項付|MSワラント/.test(title)
    const cb = /転換社債/.test(title)
    const third = /第三者割当/.test(title) && /新株式|募集株式|新規株式/.test(title)
    if (!ms && !cb && !third && !/新株予約権.*行使/.test(title)) continue
    const date = `${m[2]}-${m[3]}-${m[4]}`
    const key = date + title
    if (seen.has(key)) continue
    seen.add(key)
    const series = (title.match(/第(\d+)回/) || [])[1]
    let kind = 'other'
    if (/新株予約権行使/.test(title)) kind = 'other' // 他社の転換社債を行使した（買収など）。自社の株は増えない
    else if (/取得及び消却|消却/.test(title)) kind = 'cancel'
    else if (/行使の?完了|転換の?完了/.test(title)) kind = 'done'
    else if (/大量行使/.test(title)) kind = 'heavy'
    else if (/月間行使/.test(title)) kind = 'monthly'
    else if (/発行|募集/.test(title.replace(/発行された/g, ''))) kind = 'issue' // 「発行された第◯回の…」は発行の開示ではない
    const other = /新株予約権行使/.test(title)
    out.push({ date, time: m[5], title, kind, ms: ms && !other, cb: cb && !other, third, series: series ? Number(series) : null, corrected: /^\(訂正\)|^\(再訂正\)|^（訂正）/.test(title) })
  }
  return out.sort((a, b) => b.date.localeCompare(a.date))
}

/**
 * parseDilution の結果を、買う前チェック用にまとめる。
 * active: 直近1年に MSワラント・転換社債の発行か行使の開示があり、その後に行使完了・消却が出ていない（まだ株が出てくる）。
 * recent_heavy / recent_done: 直近30日の大量行使・行使完了（急騰の天井で株が売られた形）。
 * series_5y: 5年でいくつの MSワラント・転換社債を出したか（2つ以上はくり返し使う会社）。
 */
export function summarizeDilution(rows, today) {
  const add = (d, n) => {
    const x = new Date(d + 'T00:00:00Z')
    x.setUTCDate(x.getUTCDate() + n)
    return x.toISOString().slice(0, 10)
  }
  const rs = (rows || []).filter(r => !r.corrected && r.date <= today)
  const y1 = rs.filter(r => r.date >= add(today, -365))
  const msY1 = y1.filter(r => r.ms || r.cb)
  const latest = msY1[0] || null
  const lastIssue = msY1.find(r => r.kind === 'issue')
  const closedAfter = lastIssue ? msY1.some(r => (r.kind === 'done' || r.kind === 'cancel') && r.date >= lastIssue.date && (r.series == null || r.series === lastIssue.series)) : msY1.some(r => r.kind === 'done' || r.kind === 'cancel')
  const d30 = add(today, -30)
  // 回号（第◯回）で数える。回号の無い開示しか無い会社は、発行の開示の数で数える
  const r5 = rs.filter(r => (r.ms || r.cb) && r.date >= add(today, -365 * 5))
  const numbered = new Set(r5.filter(r => r.series != null).map(r => r.series))
  const s5 = numbered.size ? numbered : new Set(r5.filter(r => r.kind === 'issue').map(r => r.date))
  return {
    has_ms_1y: msY1.length > 0,
    active: msY1.length > 0 && !closedAfter,
    heavy_1y: msY1.filter(r => r.kind === 'heavy').length,
    recent_heavy: msY1.filter(r => r.kind === 'heavy' && r.date >= d30).map(r => r.date),
    recent_done: msY1.filter(r => r.kind === 'done' && r.date >= d30).map(r => r.date),
    third_party_1y: y1.filter(r => r.third && r.kind === 'issue').map(r => r.date),
    series_5y: s5.size,
    latest: latest ? { date: latest.date, title: latest.title } : null
  }
}

/**
 * 継続企業の前提（11/26 本人の指摘：疑義注記がこちらの仕組みに無かった）：IR BANK の開示一覧の表題から、
 * 直近2年の「継続企業の前提に関する（重要事象等・注記）」の開示を拾う。その後に「解消」の開示があれば解消とみる。
 * 返す値：{ status: 'note'（疑義注記・重要事象あり）| 'resolved' | null, date, title }
 */
export function parseGoingConcern(html, today) {
  const from = new Date(new Date(today + 'T00:00:00Z').getTime() - 730 * 864e5).toISOString().slice(0, 10)
  const rows = []
  for (const m of String(html).matchAll(/title="[^"|]*\| ([^"]*?)（(\d{4})\/(\d{2})\/(\d{2}) (\d{2}:\d{2})提出）"/g)) {
    const title = m[1].replace(/&amp;/g, '&'), date = `${m[2]}-${m[3]}-${m[4]}`
    if (date < from || date > today || !/継続企業の前提/.test(title) || /^\(訂正\)|^（訂正）/.test(title)) continue
    rows.push({ date, title, resolved: /解消/.test(title) })
  }
  rows.sort((a, b) => b.date.localeCompare(a.date))
  if (!rows.length) return { status: null, date: null, title: null }
  return { status: rows[0].resolved ? 'resolved' : 'note', date: rows[0].date, title: rows[0].title }
}

/**
 * 直近の決算短信の PDF の本文から、継続企業の前提（重要事象等・疑義注記）と債務超過を読む（題名には出ないことが多いため）。
 * IR BANK の開示一覧から一番新しい「決算短信」を探し、PDF（f.irbank.net/pdf/<提出日>/<番号>.pdf）を pdftotext で読む
 */
export function goingConcernFromText(text) {
  // 改行もつなげる（PDF は文の途中で改行が入る）。「認められない」「認められる場合は」（監査の決まり文句）「存在しておりません」は除く
  const t = String(text || '').replace(/[ \t\u3000\r\n]+/g, '')
  const note = /継続企業の前提に重要な疑義を生じさせるような事象又は状況が存在して(おります|います)/.test(t) || /継続企業の前提に関する重要な不確実性が認められ(ます|る。|るため)/.test(t)
  return { note, insolvent: /債務超過(である|となって|の状態)/.test(t) }
}
export function latestTanshinPdf(html) {
  const m = String(html).match(/title="[^"|]*\| ([^"]*?決算短信[^"]*?)（(\d{4})\/(\d{2})\/(\d{2}) [0-9:]+提出）" href="\/[0-9A-Z]+\/(\d+)"/)
  return m ? { title: m[1], date: `${m[2]}-${m[3]}-${m[4]}`, url: `https://f.irbank.net/pdf/${m[2]}${m[3]}${m[4]}/${m[5]}.pdf` } : null
}

/** 株が増える資金調達の開示（IR BANK）。取れなければ null */
export async function fetchDilution(code, today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)) {
  try {
    // 途中のキャッシュが古いページを返すことがあるので、毎回ちがう URL にする
    const html = await fetchText(`https://irbank.net/${code}/ir?_=${Date.now()}`)
    const rows = parseDilution(html)
    const gc = parseGoingConcern(html, today)
    // 題名に出ていなければ、直近の決算短信の本文を読む
    const tp = latestTanshinPdf(html)
    if (gc.status !== 'note' && tp) {
      const r = spawnSync('bash', ['-c', 'curl -sSL --fail --max-time 30 -A "Mozilla/5.0" "$1" | pdftotext -layout - -', '_', tp.url], { encoding: 'utf-8', maxBuffer: 32 * 1024 * 1024 })
      if (r.status === 0 && r.stdout) {
        const g = goingConcernFromText(r.stdout)
        if (g.note) Object.assign(gc, { status: 'note', date: tp.date, title: `${tp.title}（本文に継続企業の前提の記載${g.insolvent ? '・債務超過' : ''}）` })
        gc.insolvent = g.insolvent
      }
    }
    return { ...summarizeDilution(rows, today), going_concern: gc, source: 'IR BANK の適時開示一覧' }
  } catch {
    return null
  }
}

/**
 * 株探の決算ページ（/stock/finance?code=）から、通期（実績と会社予想）と四半期（3か月ごと）の業績を読む。
 * 金額は百万円。date は発表日（YYYY-MM-DD）。株探プレミアムの部分（長い過去の利益）は読まない。
 */
export function parseKabutanFinance(html) {
  const num = (t) => {
    const x = String(t).replace(/,/g, '').replace(/&nbsp;/g, '').trim()
    return /^[-+]?\d+(\.\d+)?$/.test(x) ? Number(x) : null
  }
  const ymd = (t) => {
    const m = String(t).match(/(\d{2})\/(\d{2})\/(\d{2})/)
    return m ? `20${m[1]}-${m[2]}-${m[3]}` : null
  }
  const tables = String(html).match(/<table[\s\S]*?<\/table>/g) || []
  const rowsOf = t => (t.match(/<tr[\s\S]*?<\/tr>/g) || []).map(tr => [...tr.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(m => strip(m[1]).replace(/&nbsp;/g, ' ').trim()))
  const out = { annual: [], quarterly: [] }
  for (const t of tables) {
    const plain = strip(t).replace(/\s+/g, '')
    if (plain.includes('プレミアム')) continue
    const isAnnual = plain.startsWith('決算期売上高営業益経常益最終益修正1株益修正1株配発表日')
    const isQuarter = plain.startsWith('決算期売上高営業益経常益最終益修正1株益売上営業損益率発表日')
    if (!isAnnual && !isQuarter) continue
    for (const r of rowsOf(t)) {
      let cells = r.filter(c => c !== '')
      if (cells.length < 8) continue
      let fc = false
      if (cells[0] === '予') {
        fc = true
        cells = cells.slice(1)
      } else if (/^予\s*\S/.test(cells[0])) {
        fc = true
        cells = [cells[0].replace(/^予\s*/, ''), ...cells.slice(1)]
      }
      const c = cells
      const period = c[0]
      // 通期は「2026.09」、四半期は「26.07-09」。上期・下期の表（「25.10-03」）は通期と同じ見出しなので、形で分ける
      if (isAnnual && !/^\d{4}[.]\d{2}$/.test(period)) continue
      if (isQuarter && !/^\d{2}[.]\d{2}-\d{2}$/.test(period)) continue
      const row = { period, sales: num(c[1]), op: num(c[2]), ord: num(c[3]), net: num(c[4]), eps: num(c[5]), date: ymd(c[7]) }
      if (isAnnual) {
        if (out.annual.some(a => a.period === period && a.forecast === fc)) continue
        out.annual.push({ ...row, div: num(c[6]), forecast: fc })
      } else if (!fc && !out.quarterly.some(q => q.period === period)) out.quarterly.push({ ...row, margin: num(c[6]) })
    }
  }
  return out
}

/**
 * 四半期の業績から「業績の勢い」を出す。直近の四半期と、その1年前の同じ四半期を比べる。
 * 返り値: {period, date, op_yoy_pct, sales_yoy_pct, margin, margin_prev, streak（前年比で営業益が増えた四半期が直近から何回続くか）}
 */
export function earningsMomentum(quarterly, upTo = null) {
  const q = (quarterly || []).filter(x => !upTo || (x.date && x.date <= upTo))
  if (q.length < 5) return null
  const yoy = (a, b) => (ok(a) && ok(b) && b > 0 ? round((a / b - 1) * 100, 1) : null)
  const i = q.length - 1
  let streak = 0
  for (let j = i; j >= 4; j--) {
    if (ok(q[j].op) && ok(q[j - 4].op) && q[j].op > q[j - 4].op) streak++
    else break
  }
  return { period: q[i].period, date: q[i].date, op_yoy_pct: yoy(q[i].op, q[i - 4].op), sales_yoy_pct: yoy(q[i].sales, q[i - 4].sales), margin: q[i].margin, margin_prev: q[i - 4].margin, op: q[i].op, op_prev: q[i - 4].op, streak }
}

/** 株探の決算ページを取って読む */
export async function fetchFinance(code) {
  return parseKabutanFinance(await fetchText(`https://kabutan.jp/stock/finance?code=${encodeURIComponent(code)}`))
}

/** 今日が決算の反応の日か。rowsPrev＝前の営業日、rowsToday＝今日の適時開示（parseTdnetList の rows）。決算短信が前の営業日の15時以降か今日に出ていれば {date, time, title}、無ければ null */
export function pickReaction(code, prevDate, rowsPrev, today, rowsToday) {
  const hit = (rows, from) => (rows || []).find(r => r.code === code && r.time >= from && r.tags?.includes('EARNINGS') && !/訂正/.test(r.title || ''))
  const t = hit(rowsToday, '00:00')
  if (t) return { date: today, time: t.time, title: t.title }
  const p = hit(rowsPrev, '15:00')
  return p ? { date: prevDate, time: p.time, title: p.title } : null
}
/** TDnet を見て pickReaction を返す。前の営業日の一覧が取れなければ {error} */
export async function fetchReaction(code, today) {
  const prev = prevTradingDate(today)
  const get = d => fetchTdnet(d.replace(/-/g, ''), { codes: [code] }).catch(e => ({ error: e.message, rows: [] }))
  const [a, b] = await Promise.all([get(prev), get(today)])
  // 今日の一覧は、まだ1件も無い朝は取れないことがあるので、エラーにしない
  return pickReaction(code, prev, a.rows, today, b.rows) || (a.error ? { error: a.error } : null)
}

/** 次の決算発表日。株探に予定日があればそれ、無ければ IR BANK の過去の発表日から見積もる */
export async function fetchNextEarnings(code, today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)) {
  try {
    const d = parseKabutanEarningsDate(await fetchText(`https://kabutan.jp/stock/?code=${code}`))
    if (d && d >= today) return { date: d, estimated: false, source: '株探の決算発表予定日' }
  } catch { /* 次を試す */ }
  try {
    const e = estimateNextEarnings(parseIrbankHistory(await fetchText(`https://irbank.net/${code}`)), today)
    if (e) return { date: e.date, estimated: true, kind: e.kind, source: `IR BANK の過去の発表日からの見込み（去年は ${e.last_year} ${e.time}）` }
  } catch { /* 取れなかった */ }
  return null
}

/**
 * ある日の決算・業績修正のうち、最初の反応が minReact% 以上だったもの（と上方修正すべて）を、反応つきで返す。
 * 反応は次の営業日の始値まで分かるので、発表日の翌営業日の夜に使う。
 */
export async function fetchKessanReact(date, { minReact = 7 } = {}) {
  const k = await fetchKessan(date)
  let bench = []
  try {
    bench = (await fetchYahoo('1306.T', '3mo')).bars
  } catch {
    bench = []
  }
  const codes = [...new Set(k.rows.map(r => r.code))]
  const bars = {}
  for (let i = 0; i < codes.length; i += 6) {
    await Promise.all(codes.slice(i, i + 6).map(async (c) => {
      try {
        bars[c] = (await fetchYahoo(`${c}.T`, '3mo')).bars
      } catch {
        bars[c] = null
      }
    }))
  }
  const seen = new Set()
  const rows = []
  for (const r of k.rows) {
    if (seen.has(r.code) || !bars[r.code]) continue
    const o = kessanOutcome({ date: k.date, time: r.time.slice(11, 16) }, bars[r.code], bench)
    if (o.pending) continue
    if (!(o.react >= minReact) && r.kind !== 'REVISE_UP') continue
    seen.add(r.code)
    rows.push({ ...r, date: k.date, time: r.time.slice(11, 16), react: o.react, entryDate: o.entryDate, entry: o.entry })
  }
  rows.sort((a, b) => b.react - a.react)
  return { date: k.date, total: k.count, rows }
}

/**
 * 「買おうとした銘柄」のその後。記録したときの値段（price）から、1・5・20営業日後の終値まで何%動いたか。
 * ex は同じ期間の TOPIX連動ETF（1306）との差。損切り（stop）があれば、そこまでに安値が届いたかも見る。
 * @param {object} rec {date: 'YYYY-MM-DD', price, stop?}
 */
export function consideredOutcome(rec, bars, bench = []) {
  let i = -1
  for (let k = 0; k < bars.length; k++) if (bars[k].date <= rec.date) i = k
  if (i < 0 || !ok(rec.price) || rec.price <= 0) return { pending: '記録した日の株価がありません' }
  const bi = bench.findIndex(x => x.date === bars[i].date)
  const out = { last: tick(bars[bars.length - 1].c), lastDate: bars[bars.length - 1].date }
  for (const n of [1, 5, 20]) {
    const k = i + n
    if (k >= bars.length) continue
    out['r' + n] = round((bars[k].c / rec.price - 1) * 100)
    const bk = bi >= 0 ? bench.findIndex(x => x.date === bars[k].date) : -1
    if (bi >= 0 && bk >= 0) out['ex' + n] = round(out['r' + n] - (bench[bk].c / bench[bi].c - 1) * 100)
    let lo = Infinity
    let hi = -Infinity
    for (let j = i + 1; j <= k; j++) {
      lo = Math.min(lo, bars[j].l)
      hi = Math.max(hi, bars[j].h)
    }
    out['low' + n] = round((lo / rec.price - 1) * 100)
    out['high' + n] = round((hi / rec.price - 1) * 100)
    if (ok(rec.stop) && rec.stop > 0) out['stopHit' + n] = lo <= rec.stop
  }
  out.final = out.r20 !== undefined
  return out
}

const CONSIDERED_KEYS = ['bought', 'passed', 'blocked']

/** 5日後の結果が出た記録を、判断（bought / passed / blocked）ごとに1回だけ足す */
export function mergeConsideredStats(prev, records) {
  const stats = prev && prev.bought ? JSON.parse(JSON.stringify(prev)) : {}
  for (const k of CONSIDERED_KEYS) stats[k] ||= { n: 0, sum5: 0, win5: 0, drop5: 0, nEx: 0, sumEx5: 0 }
  // /mite のスイングの判定ごとの成績（場中の判定は毎晩の全銘柄の記録で数える）。5日後は counted、20日後は counted20 で1回だけ足す
  stats.mite ||= { swing: {} }
  const addMite = (r, n) => {
    if (!r.mite_swing) return
    const c = (stats.mite.swing[r.mite_swing] ||= { n5: 0, sum5: 0, win5: 0, n20: 0, sum20: 0, win20: 0 })
    c['n' + n]++
    c['sum' + n] = round(c['sum' + n] + r['r' + n])
    if (r['r' + n] > 0) c['win' + n]++
  }
  const out0 = records.map((r) => {
    if (r.counted20 || !ok(r.r20) || !r.mite_swing) return r
    addMite(r, 20)
    return { ...r, counted20: true }
  })
  const out = out0.map((r) => {
    if (r.counted || !ok(r.r5) || !CONSIDERED_KEYS.includes(r.decision)) return r
    addMite(r, 5)
    const c = stats[r.decision]
    c.n++
    c.sum5 = round(c.sum5 + r.r5)
    if (r.r5 > 0) c.win5++
    if (r.r5 <= -5) c.drop5++
    if (ok(r.ex5)) {
      c.nEx++
      c.sumEx5 = round(c.sumEx5 + r.ex5)
    }
    return { ...r, counted: true }
  })
  return { stats, records: out }
}

export function summarizeConsideredStats(stats) {
  const out = {}
  for (const k of CONSIDERED_KEYS) {
    const c = stats[k]
    out[k] = c && c.n ? { count: c.n, avg_5d_pct: round(c.sum5 / c.n), win_rate_pct: round(c.win5 / c.n * 100, 0), drop5_pct: round(c.drop5 / c.n * 100, 0), avg_vs_topix_5d_pct: c.nEx ? round(c.sumEx5 / c.nEx) : null } : { count: 0 }
  }
  if (stats.mite) {
    out.mite = {}
    for (const side of ['swing']) {
      out.mite[side] = Object.fromEntries(Object.entries(stats.mite[side] || {}).map(([v, c]) => [v, {
        count5: c.n5, avg_5d_pct: c.n5 ? round(c.sum5 / c.n5) : null, win5_pct: c.n5 ? round(c.win5 / c.n5 * 100, 0) : null,
        count20: c.n20, avg_20d_pct: c.n20 ? round(c.sum20 / c.n20) : null, win20_pct: c.n20 ? round(c.win20 / c.n20 * 100, 0) : null
      }]))
    }
  }
  return out
}

/** 記録（[{id, code, date, price, stop?, decision, ...}]）のその後を取りに行き、累計を更新する。final の記録は取りに行かない */
export async function consideredResult(records, prevStats = null) {
  let bench = []
  try {
    bench = (await fetchYahoo('1306.T', '1y')).bars
  } catch {
    bench = []
  }
  const done = []
  for (let k = 0; k < records.length; k += 6) {
    done.push(...await Promise.all(records.slice(k, k + 6).map(async (rec) => {
      if (rec.final) return rec
      try {
        const res = consideredOutcome(rec, (await fetchYahoo(`${rec.code}.T`, '1y')).bars, bench)
        return res.pending ? { ...rec, pending: res.pending } : { ...rec, ...res, updated: true }
      } catch (e) {
        return { ...rec, pending: e.message }
      }
    })))
  }
  const m = mergeConsideredStats(prevStats, done)
  return {
    note: 'bought=実際に買った、passed=検討して見送った、blocked=買う前チェックで止められた。記録したときの値段から5営業日後の終値まで。drop5_pct は5%以上下げた割合。passed や blocked が下げていれば、見送った・止めた判断が役に立ったことになる。件数が少ないうちは偶然の影響が大きい',
    total: summarizeConsideredStats(m.stats), stats: m.stats, records: m.records
  }
}

/** パケットから、買い候補の追跡に要る項目だけを取り出す（setup が出ていない日は null） */
export function candidateRow(pk, info = {}) {
  const bc = pk.buy_candidate || {}
  const kind = bc.pass ? bc.kind : (pk.setup?.candidate && pk.setup.candidate !== 'NONE' ? pk.setup.candidate : null)
  if (!kind) return null
  const close = pk.candle?.close
  return {
    code: info.code, name: info.name || '', date: pk.date_jst, kind, pass: !!bc.pass, reason: bc.pass ? 'NONE' : (bc.why_not || 'NONE'),
    close, stop: bc.stop ?? (ok(close) && ok(pk.volatility?.atr) ? tick(close - 2 * pk.volatility.atr) : null), target: bc.target ?? null,
    score: pk.scores?.long ?? null, overheat: pk.overheat?.score ?? null, regime: pk.regime || null,
    turnover: pk.volume?.turnover_avg ?? null, atrPct: pk.volatility?.atr_pct_of_price ?? null, dev25: pk.trend?.dev_fast_pct ?? null, rs: pk.relative_strength?.diff_pct ?? null, volRel: pk.volume?.relative ?? null
  }
}

/** たくさんの銘柄を日足で判定し、その日に出た買い候補（通過・見送り）だけを返す */
export async function scanCandidates(list, { parallel = 8 } = {}) {
  let bench = []
  try {
    bench = (await fetchYahoo('1306.T')).bars
  } catch {
    bench = []
  }
  const rows = []
  let errors = 0
  let latest = null
  for (let k = 0; k < list.length; k += parallel) {
    await Promise.all(list.slice(k, k + parallel).map(async (x) => {
      try {
        const d = await fetchYahoo(`${x.code}.T`)
        const pk = analyze(d.bars, bench, { symbol: `TSE:${x.code}`, name: d.name, currency: d.currency, benchmark: 'TSE:1306' })
        if (!latest || pk.date_jst > latest) latest = pk.date_jst
        const r = candidateRow(pk, { code: x.code, name: x.name || d.name })
        if (r) rows.push(r)
      } catch {
        errors++
      }
    }))
  }
  // 足の日付がいちばん新しい日のものだけ（取引の無かった銘柄の古い足を混ぜない）
  const today = rows.filter(r => r.date === latest)
  return { date: latest, scanned: list.length, errors, pass: today.filter(r => r.pass).length, blocked: today.filter(r => !r.pass).length, rows: today }
}

const band = (v, edges, labels) => {
  if (!ok(v)) return '不明'
  for (let i = 0; i < edges.length; i++) if (v < edges[i]) return labels[i]
  return labels[labels.length - 1]
}

/** 記録帳の道具が as_file で残すファイル（1行に1件の {id, data, version}。前後に説明の行がある）を、[{...data, id}] にする */
export function parseDbLines(text) {
  return String(text).split('\n').flatMap((l) => {
    try { const d = JSON.parse(l); return d && d.id && d.data ? [{ ...d.data, id: d.id }] : [] } catch { return [] }
  })
}

/** まだ決着していない候補の記録に、--evaluate の結果（今の値段など）を重ねる。決着した記録と、error の行は変えない */
export function overlayProgress(records, results) {
  const by = new Map(results.filter(r => r && r.id && !r.error && ['PENDING', 'OPEN'].includes(r.status)).map(r => [r.id, r]))
  for (const r of records) if (['PENDING', 'OPEN'].includes(r.status) && by.has(r.id)) Object.assign(r, by.get(r.id))
  return records
}

/** 決着した買い候補（status が TARGET / STOPPED / TIME_EXIT）を、いろいろな分け方で集計する */
export function signalsReport(records) {
  const done = records.filter(r => ['TARGET', 'STOPPED', 'TIME_EXIT'].includes(r.status) && ok(r.r))
  const agg = l => l.length ? { count: l.length, avg_r: round(l.reduce((a, x) => a + x.r, 0) / l.length), win_rate_pct: round(l.filter(x => x.r > 0).length / l.length * 100, 0), total_r: round(l.reduce((a, x) => a + x.r, 0)) } : { count: 0 }
  const by = (f) => {
    const g = {}
    for (const r of done) (g[f(r)] ||= []).push(r)
    return Object.fromEntries(Object.entries(g).map(([k, l]) => [k, agg(l)]))
  }
  return {
    note: 'R は損切り幅を1としたときの損益。決着した候補だけを数える。件数が少ない分け方は偶然の影響が大きい（目安は30件以上）',
    open: records.filter(r => ['PENDING', 'OPEN'].includes(r.status)).length,
    all: agg(done),
    by_pass: by(r => (r.pass ? '通過' : '見送り')),
    // 11/25：決着した分だけだと、早く決着する損切りが先に数えられて初めのうちは悪く見える。持っている途中（OPEN）の分も今の値段で数えたもの
    pass_mtm: (() => { const l = records.filter(r => r.pass && (['TARGET', 'STOPPED', 'TIME_EXIT'].includes(r.status) ? ok(r.r) : r.status === 'OPEN' && ok(r.entry) && ok(r.stop) && ok(r.last) && r.entry > r.stop)).map(r => ({ r: ok(r.r) && r.status !== 'OPEN' ? r.r : (r.last - r.entry) / (r.entry - r.stop) })); return agg(l) })(),
    by_kind: by(r => `${r.pass ? '通過' : '見送り'}・${r.kind}`),
    by_reason: by(r => (r.pass ? '通過' : `見送り・${r.reason}`)),
    by_score: by(r => band(r.score, [55, 70, 85], ['55未満', '55〜70', '70〜85', '85以上'])),
    by_overheat: by(r => band(r.overheat, [20, 40, 60], ['20未満', '20〜40', '40〜60', '60以上'])),
    by_regime: by(r => r.regime || '不明'),
    by_price: by(r => band(r.close, [300, 1000, 2200, 5000], ['300円未満', '300〜1,000円', '1,000〜2,200円', '2,200〜5,000円', '5,000円以上'])),
    by_turnover: by(r => band(r.turnover, [1e8, 1e9, 1e10], ['1億円未満', '1〜10億円', '10〜100億円', '100億円以上']))
  }
}

/** 株探の銘柄ページから「決算発表予定日」を読む（載っていなければ null） */
export function parseKabutanEarningsDate(html) {
  const m = String(html).replace(/<[^>]*>/g, ' ').match(/決算発表予定日\s*(\d{4})\/(\d{1,2})\/(\d{1,2})/)
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null
}

/**
 * スイングの候補の「決算が近い」印（12/10 本人の希望：決算が近い候補に印を付ける。買う・買わないは変えない）。
 * days＝合図の日（今日）から決算の日までの営業日。swing/study_swing_near_earn.mjs（10年・平均R 前半／後半／直近）：
 * 反応の日まで5〜10営業日 +0.061／+0.314／+0.349R（全部 +0.055／+0.111／+0.257R）、2〜20営業日 +0.026／+0.288／+0.233R
 */
export function earnMark(days, date, estimated) {
  if (days == null || !date || days < 2 || days > 20) return null
  const d = `${date.slice(5).replace('-', '/')}決算${estimated ? '（見込み）' : ''}・あと${days}営業日`
  return days >= 4 && days <= 10 ? `◎決算が近い（${d}。検証で一番良い間合い）` : `決算が近い（${d}）`
}

/** 営業日（土日だけ除く。祝日は見ない）で、from から to まで何日あるか。過ぎていれば負の数 */
export function businessDaysBetween(from, to) {
  const a = new Date(from + 'T00:00:00Z')
  const b = new Date(to + 'T00:00:00Z')
  if (b < a) return -businessDaysBetween(to, from)
  let n = 0
  for (const d = new Date(a); d < b;) {
    d.setUTCDate(d.getUTCDate() + 1)
    if (![0, 6].includes(d.getUTCDay())) n++
  }
  return n
}

/**
 * 2つの銘柄の日々の値動き（終値の前日比）の相関。直近 n 日のうち、両方に値がある日だけで計算する。
 * 1 に近いほど一緒に動く。データが20日分に満たなければ null。
 */
export function returnCorrelation(barsA, barsB, n = 60) {
  const rets = (bars) => {
    const m = new Map()
    for (let i = 1; i < bars.length; i++) if (bars[i - 1].c > 0) m.set(bars[i].date, bars[i].c / bars[i - 1].c - 1)
    return m
  }
  const a = rets(barsA)
  const b = rets(barsB)
  const dates = [...a.keys()].filter(d => b.has(d)).sort().slice(-n)
  if (dates.length < 20) return null
  const xs = dates.map(d => a.get(d))
  const ys = dates.map(d => b.get(d))
  const mean = v => v.reduce((s, x) => s + x, 0) / v.length
  const mx = mean(xs)
  const my = mean(ys)
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < xs.length; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my)
    sxx += (xs[i] - mx) ** 2
    syy += (ys[i] - my) ** 2
  }
  return sxx > 0 && syy > 0 ? round(sxy / Math.sqrt(sxx * syy)) : null
}

// 最初の値から始める指数平滑（場中の5分足は本数が少ないので、助走なしで使う）
function emaSeed(src, len) {
  const a = 2 / (len + 1)
  const out = []
  for (const x of src) out.push(out.length ? a * x + (1 - a) * out[out.length - 1] : x)
  return out
}

/** 日足（{date,o,h,l,c,v} の配列、古い順）から、場中の判定に使う前提を作る。最後の1本は「前日まで」の最後の日 */
export function intradayContext(daily) {
  if (!daily?.length) return {}
  const c = daily.map(b => b.c)
  const m25 = sma(c, 25)
  const a14 = atr(daily, 14)
  const n = daily.length - 1
  return { prevClose: c[n], ma25: m25[n], ma25Prev: n >= 5 ? m25[n - 5] : null, atrDay: a14[n] }
}

/**
 * 場中の5分足から、地合い（上昇・下降・もみ合い・急落）、VWAP、支えと壁、合図（TAKE・WAIT・SKIP）を出す。
 * bars: 今日の5分足 [{m（9:00=540 の分）, o, h, l, c, v}]（時刻順、まだ出来ていない足は入れない）
 * ctx: intradayContext の結果 {prevClose, ma25, ma25Prev, atrDay}
 * 合図は売買の判断材料の一つ。当たるかは記録して確かめる（研究: kabu-lens/research/day/study_5m.mjs）。
 */
export function intradayView(bars, ctx = {}, opt = {}) {
  if (!bars?.length) return null
  const o = { chaseMax: 8, panicAtr: 0.6, ...opt }
  const last = bars[bars.length - 1]
  const price = last.c
  let pv = 0
  let vv = 0
  const vwapAt = []
  for (const b of bars) {
    const tp = (b.h + b.l + b.c) / 3
    pv += tp * (b.v || 0)
    vv += b.v || 0
    vwapAt.push(vv > 0 ? pv / vv : b.c)
  }
  const vwap = vv > 0 ? pv / vv : bars.reduce((s, b) => s + b.c, 0) / bars.length
  const closes = bars.map(b => b.c)
  const e9 = emaSeed(closes, 9)
  const e20 = emaSeed(closes, 20)
  const k = bars.length - 1
  const slope20 = k >= 6 ? e20[k] - e20[k - 6] : 0
  const recent = bars.slice(-12)
  const atr5 = recent.reduce((s, b) => s + (b.h - b.l), 0) / recent.length
  const dayHigh = Math.max(...bars.map(b => b.h))
  const dayLow = Math.min(...bars.map(b => b.l))
  const orBars = bars.filter(b => b.m < 570)
  const orDone = last.m >= 570 && orBars.length > 0
  const orHigh = orDone ? Math.max(...orBars.map(b => b.h)) : null
  const orLow = orDone ? Math.min(...orBars.map(b => b.l)) : null
  const open = bars[0].o
  const pct = (a, b) => (ok(a) && ok(b) && b > 0 ? round((a / b - 1) * 100, 2) : null)
  const fromPrev = pct(price, ctx.prevClose)
  let dailyTrend = 'FLAT'
  if (!ok(ctx.ma25) || !ok(ctx.prevClose)) dailyTrend = 'UNKNOWN'
  else if (ctx.prevClose > ctx.ma25 && ok(ctx.ma25Prev) && ctx.ma25 > ctx.ma25Prev) dailyTrend = 'UP'
  else if (ctx.prevClose < ctx.ma25 && ok(ctx.ma25Prev) && ctx.ma25 < ctx.ma25Prev) dailyTrend = 'DOWN'
  const hi6 = Math.max(...bars.slice(-6).map(b => b.h))
  let regime = 'CHOPPY'
  if (ok(ctx.atrDay) && hi6 - price >= o.panicAtr * ctx.atrDay && price < vwap) regime = 'PANIC'
  else if (price > vwap && e9[k] > e20[k] && slope20 > 0) regime = 'TREND_UP'
  else if (price < vwap && e9[k] < e20[k] && slope20 < 0) regime = 'TREND_DOWN'

  // 支えと壁：VWAP・寄り付き30分の高安・今日の高安・前日終値・直近の山と谷
  const piv = []
  for (let i = 2; i < bars.length - 2; i++) {
    const w = bars.slice(i - 2, i + 3)
    if (bars[i].l === Math.min(...w.map(b => b.l))) piv.push(['直近の谷', bars[i].l])
    if (bars[i].h === Math.max(...w.map(b => b.h))) piv.push(['直近の山', bars[i].h])
  }
  const lv = [['VWAP', vwap], ['今日の安値', dayLow], ['今日の高値', dayHigh], ['前日終値', ctx.prevClose], ['寄り30分の高値', orHigh], ['寄り30分の安値', orLow], ...piv]
    .filter(([, v]) => ok(v))
  const near = (side) => {
    const xs = lv.filter(([, v]) => (side < 0 ? v < price : v > price)).sort((a, b) => side < 0 ? b[1] - a[1] : a[1] - b[1])
    const outv = []
    for (const [name, v] of xs) if (!outv.some(x => Math.abs(x.price - v) < atr5 * 0.5)) outv.push({ name, price: tick(v) })
    return outv.slice(0, 3)
  }

  const reasons = []
  let signal = 'WAIT'
  let kind = null
  let raw = null
  if (dailyTrend === 'DOWN') reasons.push('日足は25日線の下で、25日線も下向き')
  if (regime === 'PANIC') reasons.push(`急落中：直近30分の高値から日々の値幅の${o.panicAtr}倍以上下げて、VWAPの下`)
  if (regime === 'TREND_DOWN') reasons.push('場中は下降（VWAPの下、短い平均が長い平均の下で下向き）')
  if (ok(fromPrev) && fromPrev >= o.chaseMax) reasons.push(`前日比 +${fromPrev}%：急騰を追いかける形`)
  if (reasons.length) signal = 'SKIP'
  else if (regime === 'TREND_UP') {
    const touched = bars.slice(-3).some(b => b.l <= Math.max(e20[k], vwap) + 0.25 * atr5)
    const brk = orDone && price > orHigh && bars.length >= 2 && bars[k - 1].c <= orHigh
    if (touched && last.c > last.o) {
      signal = 'TAKE'
      kind = 'PULLBACK'
      reasons.push('上昇中の押し目：VWAPか短い平均線まで下げて、陽線で戻した')
    } else if (brk) {
      signal = 'TAKE'
      kind = 'BREAKOUT'
      reasons.push('寄り付き30分の高値を上に抜けた')
    } else reasons.push('上昇中だが、平均線から離れている。押しを待つ')
    // 絞り込み（2026年11月19日。過去34日・約1万4千回の買い場を前半・後半に分け、どちらでも成績が悪かった形を外す）
    if (signal === 'TAKE') {
      const now = last.m + 5
      const atrPct = ok(ctx.atrDay) && ctx.prevClose > 0 ? ctx.atrDay / ctx.prevClose * 100 : null
      const dev25 = ok(ctx.ma25) && ctx.ma25 > 0 ? (ctx.prevClose / ctx.ma25 - 1) * 100 : null
      const vsV = (price / vwap - 1) * 100
      const fo = (price / open - 1) * 100
      const gap = (e9[k] / e20[k] - 1) * 100
      const why = []
      if (now < 630 || now >= 800) why.push('時間帯（10:30〜13:00 以外は成績が平凡）')
      if (vsV >= 1.5) why.push(`VWAPから離れすぎ（+${round(vsV, 1)}%）`)
      if (fo >= 4 || fo < -1) why.push(`始値から${fo >= 4 ? '上げすぎ' : '下げている'}（${round(fo, 1)}%）`)
      if (gap >= 0.5) why.push('短い平均が長い平均から離れすぎ（伸びきり）')
      if (ok(atrPct) && atrPct >= 4) why.push(`値動きの荒い株（1日に約${round(atrPct, 1)}%動く）`)
      if (ok(dev25) && dev25 >= 10) why.push(`25日線から離れすぎ（+${round(dev25, 1)}%）`)
      if (why.length) {
        signal = 'WAIT'
        raw = kind
        kind = null
        reasons.push(`形は買い場だが、検証で成績の出ない条件：${why.join('・')}`)
      }
    }
  } else reasons.push(regime === 'CHOPPY' ? 'もみ合い。方向が出るまで待つ' : '様子見')

  // 目印（合図とは別。試し中）：後場に VWAP を取り戻した形。過去60日では翌日まで持つと全体比+0.2%ほど（前半・後半とも）
  const marks = []
  if (bars.length >= 8 && last.m >= 750 && dailyTrend !== 'DOWN' && !(ok(fromPrev) && fromPrev >= o.chaseMax)) {
    const wasBelow = bars.slice(-7, -1).some((b, j) => b.c < vwapAt[k - 6 + j])
    const avgV = bars.slice(-13, -1).reduce((s2, b) => s2 + (b.v || 0), 0) / Math.min(12, bars.length - 1)
    if (wasBelow && last.c > vwap && last.c > last.o && (last.v || 0) >= 1.5 * avgV) marks.push('RECLAIM_PM')
  }
  // 目印（試し中）：低位株・荒い株の「強い引け」。14:30 以降、前日比+20%以上、VWAP の上、今日の値幅の上3割、張り付いていない（買える）。
  // 1時間足約3年で、張り付いて買えない日を除くと74回・利確+5%・損切り−8%・翌日13時で平均+1.6%（中央値+5.0%、勝率58%）。最初は張り付きの日を数えてしまい+4.2%と出ていた（2026-11-19 訂正）
  const atrPctDay = ok(ctx.atrDay) && ctx.prevClose > 0 ? ctx.atrDay / ctx.prevClose * 100 : null
  const lowGroup = (ok(ctx.prevClose) && ctx.prevClose < 500) || (ok(atrPctDay) && atrPctDay >= 4)
  const stuck = bars.slice(-3).every(b => b.h === b.l)
  if (lowGroup && last.m + 5 >= 870 && ok(fromPrev) && fromPrev >= 20 && !stuck && price > vwap && dayHigh > dayLow && (price - dayLow) / (dayHigh - dayLow) >= 0.7) marks.push('LOW_STRONG_CLOSE')
  const swingLow = Math.min(...bars.slice(-6).map(b => b.l))
  const limit = kind === 'PULLBACK' ? tick(Math.max(vwap, e20[k])) : kind === 'BREAKOUT' ? tick(orHigh) : null
  // 場中の損切り：直近の安値か VWAP の少し下。ただし買値から1%より近くには置かない（2026-11-19。幅0.3%未満だと75%が損切りに当たり、
  // 滑り0.1%を引くと上乗せが0になった。下限1%で、大引けまで持つのとほぼ同じ平均（+0.14%）のまま、一番悪い回を−15%→−3.8%に抑えられた）
  const stopIntraday = signal === 'TAKE' ? tick(Math.min(Math.min(swingLow, vwap) - 0.3 * atr5, (limit ?? price) * 0.99)) : null
  return {
    time: `${String(Math.floor(last.m / 60)).padStart(2, '0')}:${String(last.m % 60).padStart(2, '0')}`,
    price,
    open,
    vwap: tick(vwap),
    ema9: tick(e9[k]),
    ema20: tick(e20[k]),
    from_prev_pct: fromPrev,
    from_open_pct: pct(price, open),
    vs_vwap_pct: pct(price, vwap),
    day_high: dayHigh,
    day_low: dayLow,
    or_high: orHigh,
    or_low: orLow,
    atr5: round(atr5, 2),
    daily_trend: dailyTrend,
    ma25: tick(ctx.ma25),
    regime,
    supports: near(-1),
    resistances: near(1),
    signal,
    kind,
    reasons,
    limit,
    stop_intraday: stopIntraday,
    raw_take: raw || kind,
    low_group: lowGroup,
    marks
  }
}

/** 5分足（Yahoo の chart JSON）を日ごとに分ける。{date: [{m,o,h,l,c,v}]} */
export function splitFiveMin(json) {
  const r = json?.chart?.result?.[0]
  const days = {}
  if (!r?.timestamp) return days
  const q = r.indicators.quote[0]
  // 場中は、最後に「足になっていない最新の約定（時刻が5分の区切りでない・出来高0）」が1点付いてくる。
  // これを1本の足として扱うと、その1回の約定で合図が出たり消えたりする（2026-11-19、一覧では買い場・個別では待つ、のずれ）。
  // 検証（intradayReplay）は「出来上がった足」だけで判定しているので、それにそろえて、区切りでない点と、まだ出来上がっていない足を除く
  const asOf = Number(r.meta?.regularMarketTime) || Infinity
  r.timestamp.forEach((ts, i) => {
    const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i], v = q.volume[i] ?? 0
    if (o == null || c == null || h == null || l == null) return
    if (ts % 300 !== 0 || ts + 300 > asOf) return
    const d = new Date((ts + 9 * 3600) * 1000)
    const date = d.toISOString().slice(0, 10)
    const m = d.getUTCHours() * 60 + d.getUTCMinutes()
    if (m < 540 || m >= 930) return
    ;(days[date] ||= []).push({ m, o, h, l, c, v })
  })
  return days
}

/** 場中の判定を取る（株価は15〜20分遅れ）。codes の各銘柄について intradayView と、チャート用の今日の5分足を返す */
export async function fetchIntraday(codes, { live = {} } = {}) {
  const out = []
  await Promise.all(codes.map(async (code) => {
    try {
      const [five, d, now] = await Promise.all([
        fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(code)}.T?range=5d&interval=5m`),
        fetchYahoo(`${code}.T`, '6mo'),
        fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(code)}.T?range=5d&interval=1d`).then(j => parseYahooNow(j)).catch(() => null)
      ])
      const days = splitFiveMin(five)
      const dates = Object.keys(days).sort()
      const today = dates[dates.length - 1]
      const daily = d.bars.filter(b => b.date < today)
      // 本人が楽天の画面で見た今の値段（live）があれば、遅れた5分足の後ろにつないで判定し直す
      let bars = days[today]
      const lp = live[code]
      // 朝の早い時間は、遅れのせいで今日の5分足がまだ無い。そのときは今の値段を前の日の足につながない
      const jstToday = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)
      const noTodayYet = ok(lp) && lp > 0 && today < jstToday && new Date(Date.now() + 9 * 3600e3).getUTCDay() % 6 !== 0
      if (noTodayYet) {
        out.push({ code, name: d.name, date: today, error: `今日（${jstToday}）の5分足がまだ届いていません（約15〜20分遅れ）。9:20〜9:30ごろからもう一度` })
        return
      }
      if (ok(lp) && lp > 0) {
        const last = bars[bars.length - 1]
        bars = [...bars, { m: last.m + 5, o: last.c, h: Math.max(last.c, lp), l: Math.min(last.c, lp), c: lp, v: 0 }]
      }
      const view = intradayView(bars, intradayContext(daily))
      if (ok(lp) && lp > 0) Object.assign(view, { live_price: lp, time: '今（本人の画面の値段）', delayed_price: days[today][days[today].length - 1].c })
      // Yahoo の5分足は 9:00 の足が欠けることがあるので、始値は日足から取る
      if (now?.is_today && ok(now.open)) Object.assign(view, { open: now.open, from_open_pct: round((view.price / now.open - 1) * 100, 2), day_high: Math.max(view.day_high, now.high ?? -Infinity), day_low: Math.min(view.day_low, now.low ?? Infinity) })
      out.push({ code, name: d.name, date: today, ...view, bars: days[today].map(b => [b.m, b.o, b.h, b.l, b.c, b.v]) })
    } catch (e) {
      out.push({ code, error: e.message })
    }
  }))
  return { source: 'Yahoo Finance の5分足（約15〜20分遅れ）', fetched_at: new Date().toISOString().slice(0, 19) + 'Z', stocks: codes.map(c => out.find(x => x.code === c)) }
}

/**
 * ある日の場中の判定を、時刻ごとに再現する（その時刻までに出来た足だけを使う）。
 * 結果には、その時刻の値段と、そこから大引けまでの騰落を付ける。delay 分遅れで見えていた場合も示す。
 */
export function intradayReplay(dayBars, ctx, { times = [570, 600, 630, 660, 780, 810, 840, 870, 900], delay = 20 } = {}) {
  const close = dayBars[dayBars.length - 1].c
  const out = []
  for (const t of times) {
    const seen = dayBars.filter(b => b.m + 5 <= t)
    if (seen.length < 3) continue
    const v = intradayView(seen, ctx)
    const at = dayBars.find(b => b.m >= t + delay)
    out.push({
      time: `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`,
      price: v.price,
      regime: v.regime,
      signal: v.signal,
      kind: v.kind,
      reasons: v.reasons,
      vwap: v.vwap,
      limit: v.limit,
      to_close_pct: round((close / v.price - 1) * 100, 2),
      seen_delayed_at: at ? `${Math.floor(at.m / 60)}:${String(at.m % 60).padStart(2, '0')}` : null,
      price_when_seen: at ? at.o : null
    })
  }
  return { close, steps: out }
}

// 毎晩の自動記録で数える組（名前 → 判定がその組に入るか）
const WIDE_GROUPS = {
  ALL: () => true,
  TAKE: r => r.signal === 'TAKE',
  TAKE_PULLBACK: r => r.kind === 'PULLBACK',
  TAKE_BREAKOUT: r => r.kind === 'BREAKOUT',
  TAKE_RAW: r => !!r.raw,
  TAKE_1030_1100: r => r.signal === 'TAKE' && (r.t === 630 || r.t === 660),
  WAIT: r => r.signal === 'WAIT',
  SKIP: r => r.signal === 'SKIP',
  RECLAIM_PM: r => r.marks.includes('RECLAIM_PM'),
  TREND_UP: r => r.regime === 'TREND_UP',
  CHOPPY: r => r.regime === 'CHOPPY',
  TREND_DOWN: r => r.regime === 'TREND_DOWN',
  PANIC: r => r.regime === 'PANIC',
  CHASE8: r => ok(r.fromPrev) && r.fromPrev >= 8,
  LOW_ALL: r => r.low,
  LOW_TAKE_RAW: r => r.low && !!r.raw,
  LOW_STRONG_CLOSE: r => r.marks.includes('LOW_STRONG_CLOSE'),
  // 2026-11-20 の検証し直しで強かった組み合わせ（57日だけ。本番で確かめ中）：窓 +2%以上で始まった株の買い場
  TAKE_GAPUP: r => r.signal === 'TAKE' && ok(r.gap) && r.gap >= 2
}

/**
 * 1日分の場中の判定を、たくさんの銘柄でまとめて再現して数える（study_5m と同じ決まり：30分ごと、20分遅れで買う、同じ時刻の全銘柄平均との差）。
 * items: [{code, day: その日の5分足, nextClose: 翌営業日の終値, ctx}]
 * 返り値: {groups: {組: {n, sumExC, sumExN, winC}}, checks}
 */
export function intradayWideDay(items, { times = [570, 600, 630, 660, 780, 810, 840, 870], delay = 20 } = {}) {
  const rows = []
  for (const it of items) {
    const day = it.day
    if (!day?.length || !ok(it.nextClose)) continue
    const close = day[day.length - 1].c
    for (const t of times) {
      const seen = day.filter(b => b.m + 5 <= t)
      if (seen.length < 3) continue
      const e = day.find(b => b.m >= t + delay)
      if (!e || !(e.o > 0)) continue
      const v = intradayView(seen, it.ctx || {})
      const gap = it.ctx?.prevClose > 0 ? (day[0].o / it.ctx.prevClose - 1) * 100 : null
      rows.push({ t, signal: v.signal, kind: v.kind, raw: v.raw_take, low: v.low_group, regime: v.regime, marks: v.marks, fromPrev: v.from_prev_pct, rC: (close / e.o - 1) * 100, rN: (it.nextClose / e.o - 1) * 100, gap })
    }
  }
  const base = new Map()
  for (const r of rows) {
    const b = base.get(r.t) || { n: 0, c: 0, x: 0 }
    b.n++
    b.c += r.rC
    b.x += r.rN
    base.set(r.t, b)
  }
  const groups = {}
  for (const g of Object.keys(WIDE_GROUPS)) groups[g] = { n: 0, sumExC: 0, sumExN: 0, winC: 0 }
  for (const r of rows) {
    const b = base.get(r.t)
    const exC = r.rC - b.c / b.n
    const exN = r.rN - b.x / b.n
    for (const [g, f] of Object.entries(WIDE_GROUPS)) {
      if (!f(r)) continue
      const x = groups[g]
      x.n++
      x.sumExC += exC
      x.sumExN += exN
      if (exC > 0) x.winC++
    }
  }
  for (const x of Object.values(groups)) {
    x.sumExC = round(x.sumExC, 3)
    x.sumExN = round(x.sumExN, 3)
  }
  return { groups, checks: rows.length }
}

/** 1日分（intradayWideDay の結果に date を付けたもの）を累計に足す。同じ日は2回足さない */
export function mergeIntradayWide(prev, day) {
  const st = prev ? JSON.parse(JSON.stringify(prev)) : { days: [], groups: {} }
  if (st.days.includes(day.date)) return st
  st.days.push(day.date)
  st.days.sort()
  for (const [g, x] of Object.entries(day.groups)) {
    const c = (st.groups[g] ||= { n: 0, sumExC: 0, sumExN: 0, winC: 0 })
    c.n += x.n
    c.sumExC = round(c.sumExC + x.sumExC, 3)
    c.sumExN = round(c.sumExN + x.sumExN, 3)
    c.winC += x.winC
  }
  return st
}

/** 低位株の強い引けの売り方（翌日の5分足で）：+tp%の指値・−sl%の逆指値、どちらも無ければ exitM の足の始値。寄りで越えていれば寄り、同じ足で両方なら損切り */
export function lowExit(next, entry, { tp = 5, sl = 8, exitM = 780 } = {}) {
  const up = entry * (1 + tp / 100)
  const dn = entry * (1 - sl / 100)
  for (const b of next) {
    if (b.m >= exitM) return { exit: b.o, reason: '翌日13時' }
    const hit = b.o >= up ? [b.o, '利確（寄り）'] : b.o <= dn ? [b.o, '損切り（寄り）'] : b.l <= dn ? [dn, '損切り'] : b.h >= up ? [up, '利確'] : null
    if (hit) return { exit: hit[0], reason: hit[1] }
  }
  return { exit: next[next.length - 1].c, reason: '翌日の大引け' }
}

// ---- 現金と資金の自動計算 ----------------------------------------------------
/**
 * 基準の日（cashBaseAt。その日の大引けまでの売買は cashBase に入っている）から後の売買で、今の現金と資金を出す。手数料は0（楽天のゼロコース）。
 * trades: [{id, date, entry, qty, status, exit, exitDate, last}]。買いは date が基準の日より後、売りは exitDate が基準の日より後のものを足し引きする。
 * status が skipped・plan の記録は数えない。entry・exit・qty が数でない記録は unknown に入れる（推測で埋めない）
 * 返り値 {cash, capital（現金＋放置していない保有の時価。countFrozen なら放置の保有も）, invested, frozenValue, since, moves: [{date, id, kind, amount}], unknown: [id]}
 */
/**
 * 基準の日より後の売りで引かれる（戻る）税金。特定口座の源泉徴収 20.315%（12/22 楽天の実現損益と買付余力で確かめた。差は47円）。
 * settings.ytdPnl＝基準の日までの、その年の楽天の実現損益。無ければ 0（今までと同じ）。負けると、その年に引かれた分だけ戻る。
 * 年は受渡日で分かれるので、12/29 以降の売りは翌年に数える（祝日の並びで1日ずれる年がある）。買値は楽天と同じく1円未満を切り上げ
 */
export function taxSince(settings, trades, since) {
  if (!ok(settings.ytdPnl)) return 0
  const yr = d => +d.slice(0, 4) + (d.slice(5) >= '12-29' ? 1 : 0)
  const sum = { [yr(since)]: settings.ytdPnl }
  for (const t of trades) {
    if (t.status !== 'closed' || !t.exitDate || t.exitDate <= since || !ok(t.entry) || !ok(t.exit) || !ok(t.qty)) continue
    const y = yr(t.exitDate)
    sum[y] = (sum[y] || 0) + (t.exit - Math.ceil(t.entry)) * t.qty
  }
  const taxOf = v => Math.floor(Math.max(0, v) * 0.20315)
  return Object.values(sum).reduce((a, v) => a + taxOf(v), 0) - taxOf(settings.ytdPnl)
}

/** 資金の一番高いとき（settings.capitalPeak）から ddStopPct（既定25）%以上下げていれば stop: true（新しい買いを止める） */
export function drawdownStop(settings = {}, capital = settings.capital) {
  const peak = Math.max(ok(settings.capitalPeak) ? settings.capitalPeak : 0, ok(capital) ? capital : 0)
  const lim = ok(settings.ddStopPct) ? settings.ddStopPct : 25
  if (!(peak > 0) || !ok(capital)) return { stop: false, dd_pct: null, limit: lim }
  const dd = round((capital / peak - 1) * 100, 1)
  return { stop: dd <= -lim, dd_pct: dd, limit: lim }
}

/**
 * 下げたら半分のブレーキ（12/22 本人と決定・試し）：資金が一番高いときから settings.ddHalfPct%（10）以上下げている間は、
 * 新しい買いの1銘柄の上限・1回の損の上限・損の合計の上限を半分にする。戻れば元どおり。持っている株は売らない。ddHalfPct が無ければ働かない
 *   10年の試算（study_combined の ddSteps [[10, 0.5]]）：年の log% 71.7 → 70.0、1年の一番の下げの平均 −15.6 → −14.2%、最悪 −28.6 → −21.8%
 */
export function ddBrake(settings = {}, capital = settings.capital) {
  const at = settings.ddHalfPct
  if (!ok(at) || !(at > 0) || !ok(capital)) return { on: false, mult: 1, note: null }
  const peak = Math.max(ok(settings.capitalPeak) ? settings.capitalPeak : 0, capital)
  const on = peak > 0 && capital <= peak * (1 - at / 100)
  return { on, mult: on ? 0.5 : 1, note: on ? `下げのブレーキ（試し）：資金が一番高いときから ${round((capital / peak - 1) * 100, 1)}%。${at}%以上下げている間は、新しい買いの金額を半分にする（計算ずみ。持っている株はそのまま）` : null }
}

export function cashNow(settings, trades) {
  const base = settings.cashBase ?? settings.cash
  const since = settings.cashBaseAt ?? settings.capitalAt
  let cash = base
  const moves = []
  const unknown = []
  for (const t of trades) {
    if (['skipped', 'plan'].includes(t.status)) continue
    if (t.date > since) {
      if (ok(t.entry) && ok(t.qty)) {
        cash -= t.entry * t.qty
        moves.push({ date: t.date, id: t.id, kind: 'buy', amount: -Math.round(t.entry * t.qty) })
      } else unknown.push(t.id)
    }
    if (t.status === 'closed' && t.exitDate && t.exitDate > since) {
      if (ok(t.exit) && ok(t.qty)) {
        cash += t.exit * t.qty
        moves.push({ date: t.exitDate, id: t.id, kind: 'sell', amount: Math.round(t.exit * t.qty) })
      } else unknown.push(t.id)
    }
  }
  moves.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
  const tax = taxSince(settings, trades, since)
  cash -= tax
  // 本人が放置すると決めた保有（frozen）は、frozenValue に別に出す。資金に数えるのは settings.countFrozen が true のときだけ（12/31 本人と決定で本番は数える）
  const val = t => (ok(t.last) ? t.last : t.entry || 0) * (t.qty || 0)
  const invested = trades.filter(t => t.status === 'open' && !t.frozen).reduce((s, t) => s + val(t), 0)
  const frozenValue = trades.filter(t => t.status === 'open' && t.frozen).reduce((s, t) => s + val(t), 0)
  const capital = Math.round(cash + invested + (settings.countFrozen === true ? frozenValue : 0))
  // 資金の一番高いときからの下げ（11/21 本人と決定：ddStopPct（既定25）%以上下げたら、新しい買いを止めて見直す）。入金したら capitalPeak にも同じ額を足す
  const capitalPeak = Math.max(ok(settings.capitalPeak) ? settings.capitalPeak : capital, capital)
  const drawdown_pct = round((capital / capitalPeak - 1) * 100, 1)
  const ddStop = drawdownStop(settings, capital)
  // 1回の損の上限・1銘柄の上限・損の合計（11/25：夜の点検が自分で計算すると古い数え方（今の値段から）になったので、ここで出す）
  // 損の合計＝持ち越す保有（style が day でない・frozen でない）の（買値 − 損切り）× 株数（0未満は0。損切りが無い保有は1回の上限いっぱい。11/24 本人と決定）
  // risk_one・pos_cap・risk_cap・risk_room は新しい買い用（ブレーキ中は半分）。持っている株の点検は _full（半分にしない）で見る
  const brake = ddBrake(settings, capital)
  const risk_one_full = ok(settings.riskPct) ? Math.round(capital * settings.riskPct / 100) : null
  const pos_cap_full = ok(settings.maxPosPct) ? Math.round(capital * settings.maxPosPct / 100) : null
  const risk_one = ok(risk_one_full) ? Math.round(risk_one_full * brake.mult) : null
  const pos_cap = ok(pos_cap_full) ? Math.round(pos_cap_full * brake.mult) : null
  const risk_cap = ok(risk_one) && ok(settings.maxOpenRiskMult) ? Math.round(risk_one * settings.maxOpenRiskMult) : null
  const positions_risk = trades.filter(t => t.status === 'open' && !t.frozen && t.style !== 'day').map(t => {
    const r = ok(t.stop) && ok(t.entry) ? Math.max(0, (t.entry - t.stop) * (t.qty || 0)) : risk_one_full
    return { id: t.id, name: t.name, code: t.code, risk: ok(r) ? Math.round(r) : null, over: ok(r) && ok(risk_one_full) ? r > risk_one_full : null, no_stop: !ok(t.stop) }
  })
  const open_risk = positions_risk.some(x => !ok(x.risk)) ? null : positions_risk.reduce((a, x) => a + x.risk, 0)
  const risk_room = ok(risk_cap) && ok(open_risk) ? risk_cap - open_risk : null
  return { cash: Math.round(cash), capital, tax, invested: Math.round(invested), frozenValue: Math.round(frozenValue), capitalPeak, drawdown_pct, dd_stop: ddStop.stop, dd_half: brake.on, dd_half_note: brake.note, risk_one_full, pos_cap_full, since, base, moves, unknown, risk_one, pos_cap, risk_cap, open_risk, risk_room, positions_risk }
}

// ---- 答えが出終わった記録を1日1件にまとめる（記録帳のデータベースは全部で25,000件まで）----------------
// 毎晩の定期実行が、その日に答えが出終わった記録を collection "archive" の doc「<collection>-<日付>」1件にまとめ、元の記録は消す。
// 累計（settings の *_stats）は別に持っているので数字は変わらない。cands は --signals-report --also で archive の分も足して数える
/** まとめた記録に足す（同じ id は新しいほうで上書き） */
export function archiveMerge(oldRecs, newRecs) {
  const m = new Map()
  for (const r of [...(oldRecs || []), ...(newRecs || [])]) m.set(r.id, r)
  return [...m.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1))
}

/**
 * 引け前の目印の本番の成績（1件ずつ）。items は fetchIntradayWide の items（day＝その日の5分足、next＝翌営業日の5分足）。
 * ・LOW_STRONG_CLOSE：14:30の足までで目印 → 14:50の足の始値で買い、翌日 +5%の指値・−8%の逆指値、どちらも無ければ翌日13:00の足の始値で売る
 *   （寄りで指値・逆指値を越えていれば寄りの値段。同じ足で両方に届けば損切りとみる）
 * ・RECLAIM_PM：13:00〜14:30の判定で初めて出た時刻の20分後の足の始値で買い、その日の大引け（rC）と翌日の大引け（pct）まで
 */
export function marksOutcomes(items, { lowAt = 870, lowEntryM = 890, tp = 5, sl = 8, exitM = 780, pmTimes = [780, 810, 840, 870], delay = 20 } = {}) {
  const out = []
  for (const it of items) {
    const day = it.day
    const next = it.next
    if (!day?.length || !next?.length) continue
    const close = day[day.length - 1].c
    const nextClose = next[next.length - 1].c
    const seenL = day.filter(b => b.m + 5 <= lowAt)
    if (seenL.length >= 3) {
      const v = intradayView(seenL, it.ctx || {})
      const eb = day.find(b => b.m >= lowEntryM)
      if (v?.marks?.includes('LOW_STRONG_CLOSE') && eb?.o > 0) {
        const entry = eb.o
        const { exit, reason } = lowExit(next, entry, { tp, sl, exitM })
        out.push({ date: it.date, code: it.code, name: it.name || '', mark: 'LOW_STRONG_CLOSE', at: '14:50', entry: round(entry, 1), exit: round(exit, 1), reason, pct: round((exit / entry - 1) * 100, 2), rC: round((close / entry - 1) * 100, 2), from_prev_pct: v.from_prev_pct })
      }
    }
    for (const t of pmTimes) {
      const seen = day.filter(b => b.m + 5 <= t)
      if (seen.length < 3) continue
      const v = intradayView(seen, it.ctx || {})
      if (!v?.marks?.includes('RECLAIM_PM')) continue
      const e = day.find(b => b.m >= t + delay)
      if (!(e?.o > 0)) break
      out.push({ date: it.date, code: it.code, name: it.name || '', mark: 'RECLAIM_PM', at: `${Math.floor((t + delay) / 60)}:${String((t + delay) % 60).padStart(2, '0')}`, entry: round(e.o, 1), exit: round(nextClose, 1), reason: '翌日の大引け', pct: round((nextClose / e.o - 1) * 100, 2), rC: round((close / e.o - 1) * 100, 2), from_prev_pct: v.from_prev_pct })
      break
    }
  }
  return out
}

/** 目印の成績を1日分ずつ累計に足す（同じ日は2回足さない）。{days, groups: {目印: {n, sum, win, sumC}}} */
export function mergeMarks(prev, date, marks) {
  const st = prev?.days ? JSON.parse(JSON.stringify(prev)) : { days: [], groups: {} }
  if (!date || st.days.includes(date)) return st
  st.days.push(date)
  st.days.sort()
  for (const m of marks) {
    const g = (st.groups[m.mark] ||= { n: 0, sum: 0, win: 0, sumC: 0 })
    g.n++
    g.sum = round(g.sum + m.pct, 3)
    g.sumC = round(g.sumC + m.rC, 3)
    if (m.pct > 0) g.win++
  }
  return st
}

/**
 * 今ためているデータで確かめること（2026-11-25 本人と決定。先に一覧を決めてから数える。決まりを変える提案は60営業日たまってから）
 * 1) スイングをいつ買うか：前の夜の候補（close, stop）を、その日の5分足で次の形で買ったときの値段。lim＝終値×1.02（呼値で切り下げ）
 *    open＝寄りで（寄り≦lim のとき）／base＝今の決まり（9:15以降、lim の指値）／pull1＝9:15以降、終値×0.99 の指値／vwap10＝10:00 までの VWAP（と lim の低いほう）の指値を10:00以降／late＝14:30 に（lim 以下のとき）
 * 2) 自社株買い・増配をいつ売るか：寄指（前の日の終値×1.02）で寄りに買えたとき、寄りからの%：9:30／10:00／前引け／後場の寄り（12:30）／14:00／大引け、trail1・trail2＝高値から1%・2%下げた5分足の終値で売る（無ければ大引け）
 * bars は [[分, 始, 高, 安, 終, 出来高], ...]（分は 9:00＝540）
 */
const fillFrom = (bars, fromM, limit) => {
  if (!ok(limit)) return null
  const k = bars.findIndex(b => b[0] >= fromM)
  if (k < 0) return null
  if (bars[k][1] <= limit) return bars[k][1]
  for (let j = k; j < bars.length; j++) if (bars[j][3] <= limit) return limit
  return null
}
export function swingEntryVariants(bars, { close, stop } = {}) {
  if (!bars?.length || !ok(close)) return null
  const lim = tickFloor(close * 1.02)
  let pv = 0, vv = 0
  for (const b of bars) if (b[0] < 600) { pv += ((b[2] + b[3] + b[4]) / 3) * b[5]; vv += b[5] }
  const vwap = vv > 0 ? pv / vv : null
  const late = bars.find(b => b[0] >= 870)
  const v = {
    open: bars[0][1] <= lim ? bars[0][1] : null,
    base: fillFrom(bars, 555, lim),
    pull1: fillFrom(bars, 555, Math.min(lim, tickFloor(close * 0.99))),
    vwap10: vwap ? fillFrom(bars, 600, Math.min(lim, tickFloor(vwap))) : null,
    late: late && late[1] <= lim ? late[1] : null
  }
  return { lim, stop: ok(stop) ? stop : null, dayClose: bars[bars.length - 1][4], v }
}
export function eventExitVariants(bars, { prevClose } = {}) {
  if (!bars?.length || !ok(prevClose)) return null
  const lim = tickFloor(prevClose * 1.02)
  const o = bars[0][1]
  const gap = round((o / prevClose - 1) * 100, 2)
  if (o > lim) return { filled: false, gap }
  const at = m => { const b = bars.find(x => x[0] >= m); return b ? b[1] : bars[bars.length - 1][4] }
  const amClose = [...bars].reverse().find(b => b[0] < 690)
  const trail = pct => { let hi = o; for (const b of bars) { hi = Math.max(hi, b[2]); if (b[4] <= hi * (1 - pct / 100)) return b[4] } return bars[bars.length - 1][4] }
  const px = { t0930: at(570), t1000: at(600), am_close: amClose ? amClose[4] : o, pm_open: at(750), t1400: at(840), close: bars[bars.length - 1][4], trail1: trail(1), trail2: trail(2) }
  return { filled: true, gap, ret: Object.fromEntries(Object.entries(px).map(([k, p]) => [k, round((p / o - 1) * 100, 3)])) }
}
/** five（その日の5分足と paper＝前の夜の候補・企業の行動）から、その日の分を数える */
export function liveStudyDay(five) {
  const pin = five?.paper
  if (!pin?.date || !five?.bars) return null
  const swing = []
  for (const c of pin.cands || []) {
    if (pin.prevDate && c.date !== pin.prevDate) continue
    const r = swingEntryVariants(five.bars[c.code], c)
    if (r) swing.push({ code: c.code, date: c.date, close: c.close, ...r })
  }
  const events = []
  for (const b of pin.buybacks || []) {
    if (b.kind !== 'buyback' && b.kind !== 'divup') continue
    // 12/11 直した：ctx は {name, ctx: {prevClose…}, turnover} の形。前は pin.ctx[code].prevClose を見ていて、11/25 から1件も数えていなかった
    const c0 = pin.ctx?.[b.code]
    const r = eventExitVariants(five.bars[b.code], { prevClose: c0?.ctx?.prevClose ?? c0?.prevClose })
    if (r) events.push({ code: b.code, kind: b.kind, ...r })
  }
  return { date: pin.date, swing, events }
}
/** liveStudyDay の結果を累計に足す（同じ日は2回足さない）。swing は買えた回数・値段の差（base との差%。マイナス＝安く買えた）・大引けまでの%、events は売る時ごとの合計と勝ち */
export function mergeLiveStudy(prev, day) {
  const st = prev?.days ? JSON.parse(JSON.stringify(prev)) : { days: [], swing: { n: 0, v: {} }, events: { n: 0, filled: 0, sumGap: 0, x: {} } }
  if (!day?.date || st.days.includes(day.date)) return st
  st.days.push(day.date)
  st.days.sort()
  for (const s of day.swing) {
    st.swing.n++
    const base = s.v.base
    for (const [k, p] of Object.entries(s.v)) {
      const g = (st.swing.v[k] ||= { filled: 0, sumToClose: 0, nVsBase: 0, sumVsBase: 0, sumVsBaseR: 0, missedBaseFilled: 0 })
      if (p == null) { if (base != null) g.missedBaseFilled++; continue }
      g.filled++
      g.sumToClose = round(g.sumToClose + (s.dayClose / p - 1) * 100, 3)
      if (base != null) {
        g.nVsBase++
        g.sumVsBase = round(g.sumVsBase + (p / base - 1) * 100, 3)
        if (ok(s.stop) && base > s.stop) g.sumVsBaseR = round(g.sumVsBaseR + (base - p) / (base - s.stop), 4)
      }
    }
  }
  for (const e of day.events) {
    st.events.n++
    st.events.sumGap = round(st.events.sumGap + e.gap, 3)
    if (!e.filled) continue
    st.events.filled++
    for (const [k, r] of Object.entries(e.ret)) {
      const g = (st.events.x[k] ||= { n: 0, sum: 0, win: 0 })
      g.n++
      g.sum = round(g.sum + r, 3)
      if (r > 0) g.win++
    }
  }
  return st
}

/**
 * 楽天証券の「立会外分売」のページ（申込受付中・今後の予定銘柄）を読む（11/25 本人と決定：本番で買う前に、これからの分売を毎晩記録して割引と成績を確かめる）
 * open[]：申込受付中（code、name、price＝分売価格、prev＝前営業日終値、disc＝割引率%、unit、max＝申込上限数量、date＝分売実施日）。値の並びが合わない行は bad に入れる
 * upcoming[]：今後の予定（code、name、from、to、unit、max）
 */
export function parseBunbaiPage(html) {
  const t = String(html).replace(/<[^>]+>/g, '|').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ')
  const iOpen = t.indexOf('申込受付中')
  const iUp = t.indexOf('今後の予定銘柄', iOpen)
  const out = { open: [], upcoming: [], bad: [] }
  const num = x => Number(String(x).replace(/,/g, ''))
  const rows = (seg) => {
    const re = /\|\s*([^|]*?[^|\s][^|]*?)\s*(?:\|\s*)+(\d[0-9A-Z]{3})\s+(?:東証|名証|札証|福証)[^|]*\|/g
    const hits = []
    let m
    while ((m = re.exec(seg))) hits.push({ name: m[1].trim(), code: m[2], start: m.index, end: re.lastIndex })
    return hits.map((h, k) => ({ ...h, body: seg.slice(h.end, k + 1 < hits.length ? hits[k + 1].start : seg.length) }))
  }
  if (iOpen >= 0) {
    for (const h of rows(t.slice(iOpen, iUp > 0 ? iUp : undefined))) {
      const d = h.body.match(/(\d{4})\/(\d{1,2})\/(\d{1,2})/)
      const toks = (h.body.replace(/\d{4}\/\d{1,2}\/\d{1,2}/g, ' ').match(/[\d,]+(?:\.\d+)?/g) || []).map(num)
      const [price, prev, disc, unit, max] = toks
      const r = { code: h.code, name: h.name, price, prev, disc, unit, max, date: d ? `${d[1]}-${d[2].padStart(2, '0')}-${d[3].padStart(2, '0')}` : null }
      const okRow = price > 0 && prev > price && ok(disc) && Math.abs(disc - (1 - price / prev) * 100) < 0.3 && r.date
      ;(okRow ? out.open : out.bad).push(r)
    }
  }
  if (iUp >= 0) {
    for (const h of rows(t.slice(iUp))) {
      const d = [...h.body.matchAll(/(\d{4})\/(\d{1,2})\/(\d{1,2})/g)].map(x => `${x[1]}-${x[2].padStart(2, '0')}-${x[3].padStart(2, '0')}`)
      if (!d.length) continue
      const q = (h.body.match(/([\d,]+)株/g) || []).map(x => num(x.replace('株', '')))
      out.upcoming.push({ code: h.code, name: h.name, from: d[0], to: d[d.length - 1], unit: q[0] ?? null, max: q[1] ?? null })
    }
  }
  return out
}
export async function fetchBunbai() {
  try {
    return { source: '楽天証券 立会外分売', ...parseBunbaiPage(await fetchText('https://www.rakuten-sec.co.jp/web/domestic/off_auction/')) }
  } catch (e) {
    return { source: '楽天証券 立会外分売', error: e.message, open: [], upcoming: [], bad: [] }
  }
}

/** 答え合わせの寄指の上限%（夜の記録は自社株買い 4・それ以外 2 で残すので、本番の上限がちがう組はここで直す）。waku＝終値×1.04、kday_divup（★決算増配）＝終値×1.10 */
export const ND_LIMIT_PCT = { waku: 4, kday_divup: 10 }

/**
 * ある日（rec.date）の後の、翌営業日の値動き。企業の行動（自社株買い・増配・株式分割）と夜のPTSの答え合わせに使う。
 * rec: {date, ref?: 基準の値段（無ければ date の日の終値）, ref2?: もう1つの基準（PTSの値段など）, limit?: 寄指の値段, limitPct?: limit が無いとき ref×(1+limitPct%) を呼値で切り下げて寄指とする, hold?: 何営業日目の大引けまで持つか（既定1）}
 * bench: 1306 の日足（全体との差を出す）。返り値の final が false なら、まだ日がそろっていない
 */
export function nextDayOutcome(bars, rec, bench = []) {
  const i = bars.findIndex(b => b.date > rec.date)
  if (i < 0) return { final: false, pending: true }
  const hold = Math.max(1, rec.hold || 1)
  const b = bars[i]
  const prev = bars[i - 1]
  const ref = ok(rec.ref) ? rec.ref : prev?.c
  const out = { final: false, nextDate: b.date, open: b.o, high: b.h, low: b.l, close: b.c }
  out.gap_pct = round((b.o / ref - 1) * 100, 2)
  const limit = ok(rec.limit) ? rec.limit : ok(rec.limitPct) && ok(ref) ? tickFloor(ref * (1 + (ND_LIMIT_PCT[rec.group] ?? rec.limitPct) / 100)) : null
  if (ok(limit)) out.limit = limit
  out.filled = ok(limit) ? b.o <= limit : true
  out.oc_pct = round((b.c / b.o - 1) * 100, 2)
  out.cc_pct = round((b.c / ref - 1) * 100, 2)
  if (ok(rec.ref2) && rec.ref2 > 0) {
    out.gap2_pct = round((b.o / rec.ref2 - 1) * 100, 2)
    out.cc2_pct = round((b.c / rec.ref2 - 1) * 100, 2)
  }
  const bi = bench.findIndex(x => x.date === b.date)
  if (bi >= 0) out.ex_oc_pct = round(out.oc_pct - (bench[bi].c / bench[bi].o - 1) * 100, 2)
  if (hold > 1) {
    const h = bars[i + hold - 1]
    if (!h) return out
    out.holdDate = h.date
    out.hold_pct = round((h.c / b.o - 1) * 100, 2)
    const bj = bench.findIndex(x => x.date === h.date)
    if (bi >= 0 && bj >= 0) out.ex_hold_pct = round(out.hold_pct - (bench[bj].c / bench[bi].o - 1) * 100, 2)
  }
  out.final = true
  return out
}

/** 12/25〜 AIの点数（試し・見ているだけ。注文・株数・順番には使わない）：10年の企業の行動で学んだ直線の式。研究は swing/study_ml_lite.py（係数はその出力）。
 *  発表日までの日足と種類だけで計算する。w＝[係数, 下限, 上限]、mid＝決まりで買うものの真ん中。mid より上が「高い」 */
export const EVAI = { b: 1.0552, mid: 0.3875, w: { r5: [-0.02059, -20, 20], r20: [-0.00065, -40, 40], dev25: [0.00096, -25, 25], vol: [-0.14849, 0, 8], lt: [-0.01969, 17, 24] }, g: { buyback_s0: -0.0816, buyback_s1: -0.1011, buyback_s2: 0.3027, divup: -0.1115, kday_buyback: -0.1119, kday_divup: 0.1077, order: -0.1266, split: -0.2808 } }
export function evAiScore(bars, date, group) {
  if (!(group in EVAI.g)) return null
  const w = bars.filter(b => b.date <= date).slice(-25), a = w[w.length - 1]
  if (w.length < 25 || a.date !== date || !(a.c > 0)) return null
  const avg = v => v.reduce((x, y) => x + y, 0) / v.length, d20 = w.slice(-20), t = avg(d20.map(b => b.c * b.v))
  if (!(t > 0)) return null
  const f = { r5: (a.c / w[19].c - 1) * 100, r20: (a.c / w[4].c - 1) * 100, dev25: (a.c / avg(w.map(b => b.c)) - 1) * 100, vol: avg(d20.map(b => (b.h / b.l - 1) * 100)), lt: Math.log(t) }
  let s = EVAI.b + EVAI.g[group]
  for (const [k, [c, lo, hi]] of Object.entries(EVAI.w)) s += c * Math.min(hi, Math.max(lo, f[k]))
  return ok(s) ? round(s, 3) : null
}

/** nextDayOutcome の結果を group ごとの累計に足す（counted の記録は足さない）。寄指で約定しなかった分は filled に数えない */
export function mergeNextDay(prev, recs) {
  const st = prev?.groups ? JSON.parse(JSON.stringify(prev)) : { groups: {} }
  for (const r of recs) {
    if (!r.final || r.counted) continue
    const g = (st.groups[r.group || 'ALL'] ||= { n: 0, filled: 0, sumOC: 0, sumExOC: 0, winOC: 0, sumCC: 0, sumGap: 0, nHold: 0, sumHold: 0, sumExHold: 0 })
    g.n++
    g.sumCC = round(g.sumCC + (r.cc_pct || 0), 3)
    g.sumGap = round(g.sumGap + (r.gap_pct || 0), 3)
    if (!r.filled) continue
    g.filled++
    g.sumOC = round(g.sumOC + (r.oc_pct || 0), 3)
    g.sumExOC = round(g.sumExOC + (r.ex_oc_pct || 0), 3)
    if (r.oc_pct > 0) g.winOC++
    if (ok(r.ai)) {
      const q = ((st.ai ||= {})[r.ai > EVAI.mid ? 'hi' : 'lo'] ||= { n: 0, sumOC: 0, sumExOC: 0, win: 0 })
      q.n++; q.sumOC = round(q.sumOC + (r.oc_pct || 0), 3); q.sumExOC = round(q.sumExOC + (r.ex_oc_pct || 0), 3); if (r.oc_pct > 0) q.win++
    }
    if (ok(r.hold_pct)) {
      g.nHold++
      g.sumHold = round(g.sumHold + r.hold_pct, 3)
      g.sumExHold = round(g.sumExHold + (r.ex_hold_pct || 0), 3)
    }
  }
  return st
}

/**
 * 毎晩の自動記録：universe の銘柄すべてについて、前の営業日の場中の判定を再現し、その日の大引け・翌営業日（＝今日）の大引けまでで答え合わせする。
 * 今日の夜に動かすと「前の営業日」が対象になる（翌日の終値がそろうため）。
 */
/**
 * 急落の反発の合図（2026-11-20 の検証：5日で −15% 以下・10日ぶりに初めて・株価300円以上 → 翌日の寄りで買い5日目の引けで売る）。
 * daily は前の日までの日足。返り値 {r5, first, hit}。hit が true なら合図
 */
/**
 * 終値が200日の単純平均より下か（練習口座の ma200Half 用）。前の正しい日から±30%を超える日（Yahoo の桁の誤り）は除く。200日に足りなければ null
 */
export function below200(daily) {
  const c = []
  for (const b of daily || []) {
    const p = c[c.length - 1]
    if (!(b.c > 0) || (p && (b.c / p > 1.3 || b.c / p < 0.7))) continue
    c.push(b.c)
  }
  if (c.length < 200) return null
  return c[c.length - 1] < c.slice(-200).reduce((a, x) => a + x, 0) / 200
}

export function crashSignal(daily) {
  const n = daily?.length ? daily.length - 1 : -1
  if (n < 16) return null
  const r5 = k => (daily[k].c / daily[k - 5].c - 1) * 100
  const now = r5(n)
  let first = true
  for (let k = n - 10; k < n; k++) if (k >= 5 && r5(k) <= -15) first = false
  return { r5: round(now, 1), first, hit: now <= -15 && first && daily[n].c >= 300 }
}

/** 練習口座用に、1銘柄の date の日の5分足と、その前の日までの日足から作る場中の前提を取る（いつもの銘柄に無い企業の行動の銘柄を足すため。11/24） */
/**
 * 5分足の寄りと引けを、日足の始値・終値（取引所の寄り値・引け値）にそろえる（2026-12-12 本人の指摘で直した）。
 * Yahoo の5分足は、9:00の足が無い日があり（最初の足が9:05になる）、15:30の引け（板寄せ）も入らない。
 * そのため練習口座は「寄りで買う」を9:05ごろの値段で、「大引けで売る」を15:25の足の終値で数えていた
 * （12/11 セプテーニ：本当は寄り491→引け485なのに 483→484 の勝ちと記録。タマホーム：1985→1995 を 1974→1989 と記録）。
 * 日足が無い・おかしい（前の日の終値から±30%を超える）ときは、そのまま返す（寄りで買う売買は 9:00 の足が無ければしない）。
 * 場中（日足の今日の足が未確定）は、日足に今日の足が無いので何もしない。
 */
export function alignAuction(bars, day, prevClose = null) {
  if (!bars?.length || !day || !(day.o > 0) || !(day.c > 0)) return bars
  if (prevClose > 0 && (day.o / prevClose > 1.3 || day.o / prevClose < 0.7)) return bars
  const out = bars.map(b => ({ ...b }))
  if (out[0].m === 540) {
    out[0].o = day.o
    out[0].h = Math.max(out[0].h, day.o)
    out[0].l = Math.min(out[0].l, day.o)
  } else if (out[0].m > 540) {
    out.unshift({ m: 540, o: day.o, h: day.o, l: day.o, c: day.o, v: 0 })
  }
  const last = out[out.length - 1]
  last.c = day.c
  last.h = Math.max(last.h, day.c)
  last.l = Math.min(last.l, day.c)
  return out
}

export async function fetchPaperStock(code, name, date) {
  const [five, d] = await Promise.all([
    fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(code)}.T?range=5d&interval=5m`),
    fetchYahoo(`${code}.T`, '6mo')
  ])
  const past = d.bars.filter(b => b.date < date)
  const bars = alignAuction(splitFiveMin(five)[date], d.bars.find(b => b.date === date), past[past.length - 1]?.c)
  if (!bars?.length) return null
  const turnover = past.slice(-20).reduce((s, b) => s + b.c * b.v, 0) / 20
  return { name: name || d.name, bars, ctx: intradayContext(past), turnover, r20: past.length >= 21 ? round((past[past.length - 1].c / past[past.length - 21].c - 1) * 100, 2) : null }
}

export async function fetchIntradayWide(list, { date = null, parallel = 8, keepLatest = false, paper = false } = {}) {
  const items = []
  const latest = {}
  const paperDays = {}
  const prevOf = {}
  let target = date
  let errors = 0
  for (let i = 0; i < list.length; i += parallel) {
    await Promise.all(list.slice(i, i + parallel).map(async ({ code, name }) => {
      try {
        const [five, d] = await Promise.all([
          fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(code)}.T?range=5d&interval=5m`),
          fetchYahoo(`${code}.T`, code === '1306' ? '2y' : '6mo') // 1306 は練習口座の ma200Half（200日線）に使うので2年分
        ])
        const days = splitFiveMin(five)
        const dates = Object.keys(days).sort()
        // 寄り・引けを日足にそろえる（alignAuction。12/12）
        for (const dt of dates) {
          const prev = d.bars.filter(b => b.date < dt)
          days[dt] = alignAuction(days[dt], d.bars.find(b => b.date === dt), prev[prev.length - 1]?.c)
        }
        if (paper && dates.length) {
          // 練習口座用：いちばん新しい日の5分足と、その前の日までの日足から作る場中の前提
          const ld = dates[dates.length - 1]
          const past = d.bars.filter(b => b.date < ld)
          const turnover = past.slice(-20).reduce((s, b) => s + b.c * b.v, 0) / 20
          ;(paperDays[ld] ||= {})[code] = { name: name || d.name, bars: days[ld], ctx: intradayContext(past), turnover, surge: surgePullback(past), crash: crashSignal(past), r20: past.length >= 21 ? round((past[past.length - 1].c / past[past.length - 21].c - 1) * 100, 2) : null, below200: below200(past), prevR1: past.length >= 2 ? round((past[past.length - 1].c / past[past.length - 2].c - 1) * 100, 2) : null }
          if (dates.length > 1) prevOf[ld] = dates[dates.length - 2]
        }
        if (keepLatest && dates.length) {
          const ld = dates[dates.length - 1]
          ;(latest[ld] ||= {})[code] = days[ld].map(b => [b.m, b.o, b.h, b.l, b.c, b.v])
        }
        if (dates.length < 2) return
        const t = target || dates[dates.length - 2]
        const j = dates.indexOf(t)
        if (j < 0 || j + 1 >= dates.length) return
        const next = days[dates[j + 1]]
        items.push({ code, name: name || d.name, date: t, day: days[t], next, nextClose: next[next.length - 1].c, ctx: intradayContext(d.bars.filter(b => b.date < t)) })
      } catch {
        errors++
      }
    }))
  }
  // いちばん多い日付にそろえる（銘柄によって最後の日がずれることがあるため）
  const cnt = {}
  for (const it of items) cnt[it.date] = (cnt[it.date] || 0) + 1
  target = target || Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0] || null
  const use = items.filter(it => it.date === target)
  const res = { date: target, stocks: use.length, errors, ...intradayWideDay(use), marks: marksOutcomes(use) }
  if (paper) {
    const pd = Object.entries(paperDays).sort((a, b) => Object.keys(b[1]).length - Object.keys(a[1]).length)[0]
    res.paper = pd ? { date: pd[0], prevDate: prevOf[pd[0]] || null, stocks: pd[1] } : null
  }
  if (keepLatest) {
    // いちばん多くの銘柄がそろった最後の日の5分足（毎晩保存して、60日より長いデータにする）
    const ld = Object.entries(latest).sort((a, b) => Object.keys(b[1]).length - Object.keys(a[1]).length)[0]
    res.latest = ld ? { date: ld[0], bars: ld[1] } : null
  }
  return res
}

/**
 * 急騰した株の押し目で、反発を確かめた日か（study_surge_pullback.mjs の「反発を確認 × ストップ高に近い急騰」）。
 * daily: 日足 [{date, o, h, l, c, v}]（最後の足＝合図を見る日。買うのは翌日の寄り）。
 * 急騰＝1日+15%以上で高値引け（売買代金1億円以上）。そこから15営業日以内に高値から−8%以上押し、上げ幅の61.8%より深くは下げず、
 * 押したあと初めて「終値が前日の高値を超える陽線」になった日なら {surgeDate, high, low, stop: 押しの安値×0.99, dropPct}。違えば null
 */
export function surgePullback(daily) {
  const d = daily || []
  const L = d.length - 1
  if (L < 30) return null
  const turnAvg = (i) => {
    let s = 0
    for (let k = Math.max(0, i - 19); k <= i; k++) s += d[k].c * (d[k].v || 0)
    return s / Math.min(20, i + 1)
  }
  for (let i = Math.max(6, L - 15); i < L; i++) {
    const day = d[i].c / d[i - 1].c - 1
    if (!(day >= 0.15 && day <= 1 && d[i].c >= d[i].h * 0.999) || turnAvg(i - 1) < 1e8) continue
    const baseLow = Math.min(...d.slice(i - 5, i + 1).map(x => x.l))
    let hi = d[i].h
    let low = Infinity
    let pulled = false
    let signal = null
    for (let j = i + 1; j <= L; j++) {
      const b = d[j]
      if (!pulled) hi = Math.max(hi, b.h)
      low = Math.min(low, b.l)
      if (!pulled && b.l <= hi * 0.92) pulled = true
      if (low < hi - 0.618 * (hi - baseLow)) break
      if (pulled && b.c > d[j - 1].h && b.c > b.o) {
        if (j === L) signal = { surgeDate: d[i].date, high: hi, low, stop: round(low * 0.99, 1), dropPct: round((1 - low / hi) * 100, 1) }
        break
      }
    }
    if (signal) return signal
  }
  return null
}

// ---- 練習口座（シミュレーション）----------------------------------------------
// 合図どおりに「仮の資金」で買って売ったら、どうなったかを毎日数える。本人の売買とは別。
// ・デイトレ：場中の買い場（10:30〜13:00、低位株・荒い株は除く）。見えてから20分後に指値の目安で指値、30分で約定しなければ取り消し。
//   約定したら場中の損切りの目安に逆指値、届かなければ大引け。1日2回まで
// ・スイング：前の夜の買い候補（通過）。寄りが終値の+2%以内なら寄りで買う。損切り・目標（3R）・最長40営業日。同時に3銘柄まで
// ・低位株の強い引け：14:30の判定で目印 → 14:50に買い、翌日 利確+5%・損切り−8%、どちらも無ければ翌日13時。1日1回まで
// ・株数：損切りまでの損が資金の riskPct% 以内、1銘柄は資金の maxPosPct% 以内、現金の範囲で、100株単位
// ・成行（寄り・逆指値・時間切れ）は0.1%不利に約定するとみる。指値は指値の値段。手数料は0（楽天のゼロコース）
export const PAPER_DEFAULTS = {
  capital: 1000000, riskPct: 1, maxPosPct: 30, swingMax: 3, dayMax: 2, lowMax: 1, bbMax: 5, bbGapPct: 2, slipPct: 0.1,
  dayFrom: 630, dayTo: 780, delay: 20, fillWindow: 30, lowAt: 870, lowEntryM: 890, lowTpPct: 5, lowSlPct: 8, lowExitM: 780,
  swingGapPct: 2, swingMaxDays: 40, surgeMax: 2, surgeTpR: 3, surgeHold: 10,
  chaseMax: 0, chaseTrigPct: 10, chaseFrom: 570, chaseTo: 690, chaseSlPct: 8,
  evPosPct: null, evStopPct: null, ma200Half: false, evOrder: null, swReserve: null, evTurnCap: null, bbSizeRule: false, peadMax: 2, peadHold: 5, peadGapMax: 15, peadGapMin: 0, usBearSwingMax: null, swSellForEv: false, swSellPtsCost: 0.3,
  crashMax: 2, crashHold: 5, crashSlPct: 20, crashPosPct: 5, crashOpenMax: 2, crashMktOnly: true, swingMaxPrice: null,
  tsurareMax: 2, tsurareHold: 5, tsurarePosPct: 10, tsurareGap: -5, tsurareMktGap: -2.5,
  swingTargetR: null,
  etfDipPct: 3, etfDipHold: 20, etfDipPosPct: 20,
  holidayEtfPct: 0
}

// 東証の休場日（土日以外）。連休明けの ETF（練習口座）で、次の営業日まで何日あくかを知るため。年に1回、JPX の休場日の一覧で足す
export const TSE_HOLIDAYS = new Set([
  '2026-11-23', '2026-12-31', '2027-01-01', '2027-01-11', '2027-02-11', '2027-02-23', '2027-03-22', '2027-04-29',
  '2027-05-03', '2027-05-04', '2027-05-05', '2027-07-19', '2027-08-11', '2027-09-20', '2027-09-23', '2027-10-11', '2027-11-03',
  '2027-11-23', '2027-12-31'
])
/** date の次の東証の営業日（土日と TSE_HOLIDAYS を飛ばす） */
export function nextTradingDate(date) {
  const d = new Date(date + 'T00:00:00Z')
  for (let k = 0; k < 15; k++) {
    d.setUTCDate(d.getUTCDate() + 1)
    const s = d.toISOString().slice(0, 10)
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6 && !TSE_HOLIDAYS.has(s)) return s
  }
  return null
}
/** date の前の東証の営業日 */
export function prevTradingDate(date) {
  const d = new Date(date + 'T00:00:00Z')
  for (let k = 0; k < 15; k++) {
    d.setUTCDate(d.getUTCDate() - 1)
    const s = d.toISOString().slice(0, 10)
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6 && !TSE_HOLIDAYS.has(s)) return s
  }
  return null
}

/**
 * 仕組みの自己点検（12/22）。「動いたが記録が抜けた」を見つける。朝、寄りの前に回す前提。売買の判断はしない。
 * db＝{settings:{doc_id:data}, trades, considered, intraday, alerts, pts_watch}（各記録に id）。today＝日本時間の YYYY-MM-DD
 * problems[]：{id, level（stop＝注文や現金に響く／warn＝記録の抜け）, what, ids, fix}。fix_final＝final:false を付ければ直る記録
 */
export function healthCheck(db, today) {
  const S = db.settings || {}
  const D = prevTradingDate(today)
  const D2 = prevTradingDate(D)
  const D5 = [1, 2, 3].reduce(x => prevTradingDate(x), D2)
  const problems = []
  let checked = 0
  const add = (bad, id, level, what, ids = [], fix = '') => { checked++; if (bad) problems.push({ id, level, what, ids: ids.slice(0, 20), count: ids.length, fix }) }
  const jst = t => (t && Number.isFinite(Date.parse(t)) ? new Date(Date.parse(t) + 9 * 3600e3).toISOString().slice(0, 10) : '')
  const last = a => (Array.isArray(a) && a.length ? (typeof a[a.length - 1] === 'string' ? a[a.length - 1] : a[a.length - 1].date || '') : '')
  const main = S.main || {}
  const trades = db.trades || []
  const live = trades.filter(t => t.status === 'open' || t.status === 'closed')

  // 夜の定期実行が、きのうの分まで書けているか
  const isTradingDay = nextTradingDate(prevTradingDate(today)) === today
  if (isTradingDay) add(!S.order_plan || S.order_plan.for_date !== today, 'order_plan', 'stop', `今日の注文票が無い（保存されているのは ${S.order_plan ? S.order_plan.for_date : 'なし'} の分）`, [], '夜の点検（22:20）を確かめる')
  add((main.capitalAt || '') < D, 'capital', 'stop', `資金と現金が ${main.capitalAt || '不明'} のまま`, [], '夜の点検（22:20）を確かめる')
  const paper = ['paper', 'paper_aggr', 'paper_live', 'paper_events', 'paper_live20'].filter(k => S[k] && last(S[k].history) < D)
  add(paper.length > 0, 'paper', 'warn', `練習口座が ${D} の分まで進んでいない`, paper, '候補の記録（23:07）が途中で止まっていないか確かめる')
  const stats = ['cands_stats', 'nextday_stats', 'intraday_wide_stats', 'live_stats', 'marks_stats'].filter(k => S[k] && jst(S[k].updatedAt) < D)
  add(stats.length > 0, 'stats', 'warn', '夜の集計が更新されていない', stats, '候補の記録（23:07）を確かめる')

  // 答え合わせから漏れている記録
  const noFinal = []
  for (const col of ['considered', 'intraday']) for (const r of db[col] || []) if (r.final === undefined || r.final === null) noFinal.push({ col, id: r.id })
  add(noFinal.length > 0, 'no_final', 'warn', '答え合わせの目印（final）が無い記録', noFinal.map(x => `${x.col}/${x.id}`), 'final: false を付ける')
  const stuck = (db.intraday || []).filter(r => r.final === false && r.date < D5)
  add(stuck.length > 0, 'stuck_intraday', 'warn', '場中の判定の答えが出ないまま', stuck.map(r => r.id), '決算の記録（21:38）を確かめる')
  const old = (db.considered || []).filter(r => r.final === false && r.date < D2 && !(r.lastDate >= D5))
  add(old.length > 0, 'stuck_considered', 'warn', '買おうとした銘柄の答え合わせが止まっている', old.map(r => r.id), '決算の記録（21:38）を確かめる')

  const deb = (db.debates || []).filter(r => r.final === false && r.date < D2)
  add(deb.length > 0, 'stuck_debate', 'warn', 'AIの会議の答え合わせが止まっている', deb.map(r => r.id), 'AIの会議（22:41）を確かめる')

  // 売買の記録
  const hole = live.filter(t => !ok(t.entry) || !ok(t.qty) || !t.date || (t.status === 'closed' && (!ok(t.exit) || !t.exitDate)))
  add(hole.length > 0, 'trade_hole', 'stop', '売買の記録に値段・株数・日付の抜け（現金がずれる）', hole.map(t => t.id), '楽天の約定の画面で埋める')
  const noRule = live.filter(t => !t.rule && t.date >= '2026-11-24')
  add(noRule.length > 0, 'no_rule', 'warn', '「ルールどおりか」が空の売買', noRule.map(t => t.id), '')
  const over = live.filter(t => t.status === 'open' && !t.frozen && (t.holdUntil ? t.holdUntil <= D : t.style === 'day' && t.date <= D))
  add(over.length > 0, 'day_left', 'stop', '売る日を過ぎたのに保有中のまま（売った記録の入れ忘れか、売り忘れ）', over.map(t => t.id), '楽天の保有の画面を確かめる')
  const noStop = live.filter(t => t.status === 'open' && !t.frozen && t.style !== 'day' && !t.holdUntil && !ok(t.stop))
  add(noStop.length > 0, 'no_stop', 'stop', '損切りが決まっていない保有', noStop.map(t => t.id), '')

  // 現金
  if (ok(main.cashBase) && main.cashBaseAt) {
    const c = cashNow(main, trades)
    add(ok(main.cash) && Math.abs(c.cash - main.cash) > 1, 'cash_diff', 'stop', '保存された現金と、売買の記録からの計算が違う', [], '--cash-now の値に直す')
    add(c.cash < 0, 'cash_minus', 'stop', '計算した現金がマイナス', [], '売りの記録の入れ忘れを確かめる')
    const age = Math.round((Date.parse(today) - Date.parse(main.cashBaseAt)) / 864e5)
    add(age > 14, 'cash_old', 'warn', `楽天の買付余力と合わせてから${age}日`, [], '余力と実現損益の画面を /kiroku で送ってもらう')
  }

  // 速報と PTS の記録（12/23 の分から項目をそろえた）
  const al = (db.alerts || []).filter(a => a.date === D && a.date >= '2026-12-23' && !a.skip && !/^(kday_buyback|yutai_end)$/.test(a.kind || ''))
  const lack = al.filter(a => !ok(a.close) || a.pts === undefined || (!ok(a.limit) && !ok(a.pts_cap)))
  add(lack.length > 0, 'alert_fields', 'warn', '速報の記録に終値・PTS・寄指の抜け', lack.map(a => a.id), '夕方の速報の手順7を確かめる')
  const pw = (db.pts_watch || []).filter(r => r.date === D2)
  const noNext = pw.filter(r => !ok(r.next_close))
  add(pw.length > 0 && noNext.length > pw.length / 5, 'pts_next', 'warn', '夜の PTS の記録に翌日の値が無い', noNext.map(r => r.id), '好材料の夜のPTSの記録（17:17）を確かめる')
  add(isTradingDay && Array.isArray(db.pts_watch) && !db.pts_watch.some(r => r.date === D), 'pts_none', 'warn', `${D} の夜の PTS の記録が無い`, [], '好材料の夜のPTSの記録を確かめる')

  // 来年の休場日
  const ny = String(+today.slice(0, 4) + 1)
  add(today.slice(5) >= '12-01' && ![...TSE_HOLIDAYS].some(d => d.startsWith(ny)), 'holidays', 'warn', `${ny}年の休場日がスクリプトに無い`, [], 'JPX の一覧で TSE_HOLIDAYS に足す')
  return { ok: problems.length === 0, today, asof: D, checked, stops: problems.filter(p => p.level === 'stop').length, problems, fix_final: noFinal }
}

/** 連休の前の日か（次の営業日まで4日以上あく。年末年始は除く：11/21 の検証で年末年始明けだけ弱かった） */
export function isPreHoliday(date) {
  const n = nextTradingDate(date)
  if (!n) return false
  const gap = (new Date(n) - new Date(date)) / 864e5
  const md = date.slice(5)
  return gap >= 4 && !(md >= '12-20' || md <= '01-07')
}

export function paperNew(params = {}) {
  const p = { ...PAPER_DEFAULTS, ...params }
  return { params: p, start: null, cash: p.capital, positions: [], history: [], days: [] }
}

const ohlcOf = bars => ({ o: bars[0].o, h: Math.max(...bars.map(b => b.h)), l: Math.min(...bars.map(b => b.l)), c: bars[bars.length - 1].c })

/**
 * 練習口座を1営業日すすめる。
 * input: {date, stocks: {code: {name, bars: その日の5分足 [{m,o,h,l,c,v}], ctx: intradayContext（前日まで）, turnover}}, cands: 買い候補（pass のもの。date が前の営業日の分を使う）,
 *   buybacks: 前の営業日の15:00以降に発表された自社株買い [{code, name}]（pickBuybacks）}
 * 返り値: {state, trades: その日に決着した売買, opened: その日に買った売買}
 */
/**
 * 自社株買いの現金が足りない夜に売るスイングを選ぶ（2026-11-24 本人と決定。10年の口座全体の検証で、前の夜のPTSで含み益の一番小さいスイングを売って回すと3つの期間とも良くなった）。
 * positions: [{track, code, entry, last, qty, frozen}]。need: 翌朝の自社株買いに要る現金。cash: 今の現金。含み益（last ÷ entry）の小さい順に、cash が need に届くまで選ぶ
 */
export function pickSwingToSell(positions, cash, need) {
  if (!(need > cash)) return []
  const sw = positions.filter(x => x.track === 'swing' && !x.frozen && x.entry > 0 && x.last > 0 && x.qty > 0).sort((a, b) => a.last / a.entry - b.last / b.entry)
  const out = []
  let c = cash
  for (const x of sw) {
    if (c >= need) break
    out.push(x)
    c += x.last * x.qty
  }
  return out
}

/**
 * 夜の注文票の計算（11/25：夜の点検が自分で計算すると間違えたので、ここで出す。決まりは ops/prompt-night.md の 3・3a・3a'・3b のとおり）
 * cash: --cash-now の出力（cash, risk_one, pos_cap, risk_room, positions_risk）。settings: dayTradeMax。trades: 記録帳の trades の data（id 付き）
 * events: --buyback の rows。scan: --scan-wide の出力（date, rows）。earnings: {code: {date, estimated}}（無い銘柄は未確認）。today: 'YYYY-MM-DD'
 * 返り値の数をそのまま注文票に書く
 */
/**
 * 本番・練習の成績が、10年の検証から考えられる範囲に入っているか（11/25 本人と決定。土曜の精度点検で使う）
 * nextday: settings/nextday_stats（企業の行動の翌日の答え合わせの累計）。cands: settings/cands_stats（約1,150銘柄の候補。pass_mtm）
 * 範囲＝検証の平均 ± 1.96 × ばらつき ÷ √件数（95%）。件数が10未満は「まだ少ない」
 */
export const EXPECT = {
  buyback_s2: { label: '自社株買い（良い条件2つ以上）', mu: 0.63, sd: 2.49, fill: 0.6, unit: '%' }, // 12/25 測り直し（決算の日のもれを直した後。寄指 終値×1.04。全体比。study_kday_leak SMALL=1）
  buyback_s1: { label: '自社株買い（良い条件1つ。買わない）', mu: 0.21, sd: 2.37, fill: 0.79, unit: '%' },
  divup: { label: '増配', mu: 0.09, sd: 2.2, fill: 0.53, unit: '%' },
  split: { label: '株式分割（5日）', mu: 0.59, sd: 7.0, fill: 0.34, unit: '%', hold: true },
  swing: { label: 'スイングの候補（通過・途中の値段を含む）', mu: 0.11, sd: 1.78, unit: 'R' }
}
export function expectCheck(nextday, cands) {
  const out = []
  const judge = (key, n, mean, fillN, fillK) => {
    const e = EXPECT[key]
    const row = { key, label: e.label, n, mean: ok(mean) ? round(mean, 2) : null, expect: e.mu, unit: e.unit }
    if (n < 10) row.status = 'まだ少ない（10件未満）'
    else {
      const h = 1.96 * e.sd / Math.sqrt(n)
      row.range = [round(e.mu - h, 2), round(e.mu + h, 2)]
      row.status = mean < e.mu - h ? '下に外れ（検証より悪い。原因を調べる）' : mean > e.mu + h ? '上に外れ（検証より良い）' : '範囲内'
    }
    if (e.fill && fillN >= 10) {
      const h = 1.96 * Math.sqrt(e.fill * (1 - e.fill) / fillN)
      const f = fillK / fillN
      row.fill = round(f * 100, 0)
      row.fill_expect = round(e.fill * 100, 0)
      row.fill_status = f < e.fill - h ? '約定が少ない' : f > e.fill + h ? '約定が多い' : '範囲内'
    }
    out.push(row)
  }
  const g = nextday?.groups || {}
  for (const key of ['buyback_s2', 'buyback_s1', 'divup', 'split']) {
    const x = g[key]
    if (!x) { out.push({ key, label: EXPECT[key].label, n: 0, status: 'まだ無い' }); continue }
    if (EXPECT[key].hold) judge(key, x.nHold || 0, x.nHold ? x.sumExHold / x.nHold : null, x.n, x.filled)
    else judge(key, x.filled || 0, x.filled ? x.sumExOC / x.filled : null, x.n, x.filled)
  }
  const m = cands?.pass_mtm
  judge('swing', m?.count || 0, m?.avg_r ?? null, 0, 0)
  return out
}

/** 12/15 本人と決定（evDipFirst）：発表までの5日で −5% 以下だった企業の行動は先に買う */
export const isDipFirst = r => r?.kind !== 'msales' && !r?.waku && ok(r?.r5) && r.r5 <= -5 ? 1 : 0

/** 12/18 本人と決定（試し・evMarginFirst）：買い残が4週で −10% 以下に減っている自社株買いは、下げた株の次に先に買う
 *  （study_ev_margin：後半 +0.83／直近 +1.70%・勝ち65%。口座全体 後半 94.7→100.3・直近 160.5→173.8%。前半は信用残が無く確かめられない） */
export const isMarginFirst = r => r?.kind === 'buyback' && ok(r?.buy_chg4) && r.buy_chg4 <= -10 ? 1 : 0

/** 株探の個別銘柄ページの「信用取引（単位:千株）日付 売り残 買い残 倍率」の表（新しい順・ふつう5週）を読む。
 *  返り値 { weeks: [{date:'MM/DD', sell, buy, ratio}], buy_chg4（いちばん新しい週の買い残の、4週前からの増減%。足りなければ null） } */
export function parseKabutanMargin(html) {
  const t = String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ')
  const i = t.indexOf('信用取引 (単位:千株)')
  const weeks = []
  if (i >= 0) {
    let seg = t.slice(i, i + 400)
    const j = seg.indexOf('情報提供'); if (j > 0) seg = seg.slice(0, j)
    const re = /(\d{2}\/\d{2}) ([\d,.]+) ([\d,.]+) ([\d,.]+|－|-)/g
    let m
    while ((m = re.exec(seg)) && weeks.length < 5) weeks.push({ date: m[1], sell: Number(m[2].replace(/,/g, '')), buy: Number(m[3].replace(/,/g, '')), ratio: /\d/.test(m[4]) ? Number(m[4].replace(/,/g, '')) : null })
  }
  const buy_chg4 = weeks.length >= 5 && weeks[4].buy > 0 ? round((weeks[0].buy / weeks[4].buy - 1) * 100, 1) : null
  return { weeks, buy_chg4 }
}

export function orderPlan({ cash: cn, settings = {}, trades = [], events = [], scan = null, earnings = {}, today, bunbai = null, sox = null }) {
  const soxOn = settings.soxEvMul !== false && ok(sox?.pct) && sox.pct <= SOX_EV_CUT
  const evMul = r => (soxOn && (r.kind === 'buyback' || r.kind === 'divup') ? SOX_EV_MUL : 1)
  const stale = []
  const maxBuys = ok(settings.dayTradeMax) ? settings.dayTradeMax : 5
  const lot = x => Math.floor(x / 100) * 100
  let cash = cn.cash
  let room = cn.risk_room
  const riskOne = cn.risk_one
  const posCap = cn.pos_cap
  const held = new Set(trades.filter(t => t.status === 'open' || t.status === 'plan').map(t => String(t.code)))
  const riskOf = new Map((cn.positions_risk || []).map(x => [x.id, x.risk || 0]))
  // 立会外分売（11/25 本人と決定。12/15 に見直す）：申込受付中の行を、申込単位（ふつう100株）で、現金があれば申し込む。前の晩に現金を押さえるので一番先に引く。当日の引成で売る（10年の口座全体の検証で寄りより引けが少し良い）
  const bnOrders = []
  const bnDropped = []
  for (const r of bunbai?.open || []) {
    if (held.has(String(r.code))) { bnDropped.push({ code: r.code, name: r.name, why: '持っている銘柄' }); continue }
    // 12/21 直した：実施日が今日以前の分売は申し込みが終わっている（朝8:20まで）。楽天のページに夜まで残ることがある
    if (today && /^\d{4}-\d{2}-\d{2}$/.test(r.date || '') && r.date <= today) { bnDropped.push({ code: r.code, name: r.name, why: `実施日（${r.date}）が過ぎた` }); continue }
    const qty = r.unit > 0 ? r.unit : 100
    if (!(r.price > 0) || cash < r.price * qty) { bnDropped.push({ code: r.code, name: r.name, why: '現金が足りない' }); continue }
    cash -= r.price * qty
    bnOrders.push({ code: r.code, name: r.name, price: r.price, prev: r.prev, disc: r.disc, qty, date: r.date, cost: Math.round(r.price * qty) })
  }
  if (bunbai?.error) stale.push(`立会外分売を確認できず（${bunbai.error}）`)
  // 企業の行動（3a）
  // 11/30 本人と試す（12/15 に見直す）：小さめの会社の大きい自社株買いは、寄指の上限を settings.bbLimitHot（例 1.08）倍に（10年の口座全体で3つの期間とも良い。偶然でも出る範囲）
  const hotL = Number(settings.bbLimitHot) || 0
  // 12/15 本人と決定（evDipFirst）：発表までの5日で −5% 以下の株を先に（ほかの順はそのまま＝安定ソート）。12/18〜 試し：その次に買い残が4週で −10% 以下の自社株買い（settings.evMarginFirst が false なら止める）
  const evRows = [...(events || [])].sort((a, b) => (!!a.waku - !!b.waku) || (isDipFirst(b) - isDipFirst(a)) || (settings.evMarginFirst === false ? 0 : isMarginFirst(b) - isMarginFirst(a))).filter(r => !r.skip && !held.has(String(r.code)) && !/訂正/.test(r.title || '') && !(r.kind === 'msales' && settings.msalesTrial === false) && !(r.waku && settings.wakuTrial === false)).map(r => hotL && r.kind === 'buyback' && r.small_hot && ok(r.close) ? { ...r, limit: tickFloor(r.close * hotL), limit_note: `小さめの会社の大きい自社株買いは終値×${hotL}（試し）` } : r)
  for (const r of evRows) if (r.close_date && r.close_date !== today) stale.push(`企業の行動 ${r.name}（${r.code}）の終値が ${r.close_date} の分（今日の分でない）。寄指の値段は今日の終値で出し直す（自社株買い×1.04、小さめの会社の大きい自社株買い×${hotL || 1.04}、増配・受注・上方修正×1.02）`)
  const evCap = r => Math.min(posCap, ok(r.turnover_avg) ? r.turnover_avg * 0.015 : posCap)
  // 自社株買いの現金が足りなければ、含み益の小さいスイングを今夜のPTSで売る（3a'）
  const need = evRows.filter(r => r.kind === 'buyback' && !r.waku).reduce((a, r) => a + evCap(r), 0)
  const swPos = trades.filter(t => t.status === 'open' && t.style === 'swing' && !t.frozen && t.date !== today).map(t => ({ ...t, track: 'swing' }))
  const cash0 = cash, room0 = room
  let sells = pickSwingToSell(swPos, cash, need).map(t => {
    cash += t.last * t.qty
    room += riskOf.get(t.id) || 0
    return { id: t.id, code: t.code, name: t.name, qty: t.qty, last: t.last, price: tickFloor(t.last * 0.99), gain_pct: round((t.last / t.entry - 1) * 100, 1) }
  })
  const placeEvents = () => {
    const orders = [], dropped = []
    for (const r of evRows) {
      if (orders.length >= maxBuys) { dropped.push({ code: r.code, name: r.name, why: '1日の買いの回数の上限' }); continue }
      // size_mult：決算と同じ日の増配は金額をいつもの半分（12/10 本人と決定）
      const qty = ok(r.limit) && r.limit > 0 ? lot(Math.min(evCap(r) * (Number(r.size_mult) || 1) * evMul(r), cash) / r.limit) : 0
      if (qty < 100) { dropped.push({ code: r.code, name: r.name, why: cash < r.limit * 100 ? '現金が足りず100株も買えない' : '100株では上限を超える' }); continue }
      cash -= r.limit * qty
      const o = { code: r.code, name: r.name, kind: r.kind, qty, limit: r.limit, ...(r.limit_note ? { limit_note: r.limit_note } : {}), small_hot: !!r.small_hot, small_company: !!r.small_company, score: r.score ?? null, why: r.why || [], ...(r.content_ref ? { content_ref: r.content_ref } : {}), ...(r.pts_cap ? { pts_cap: r.pts_cap } : {}), ...(r.grade ? { grade: r.grade, grade_how: r.grade_how, grade_marks: r.grade_marks || [], grade_worries: r.grade_worries || [] } : {}), ...(r.badge ? { badge: r.badge } : {}), ...(r.size_mult ? { size_mult: r.size_mult } : {}), cost: Math.round(r.limit * qty), ...(evMul(r) > 1 ? { sox_mul: SOX_EV_MUL } : {}), ...(r.kind === 'order' ? { order_monthly: !!r.order_monthly, order_amount_oku: r.order_amount_oku ?? null, order_sales_pct: r.order_sales_pct ?? null } : {}) }
      if (r.kind === 'split') { const risk = Math.round(r.limit * 0.08 * qty); room -= risk; o.split_risk = risk }
      // 12/18 本人と決定（試し）：★決算増配は、寄りが終値×1.05 以上なら満額（残り半分）。「終値×1.05 以上になったら 指値 limit（終値×1.10）で買う」逆指値を朝の前に出す。
      //   10年の口座全体：年率 75.9／94.7／160.5% → 78.8／98.9／170.6%・一番下げ −20.0 → −19.8%（study_combined の kdaySizeHigh 2・kdayHighAt 5）。settings.kdayStrongFull が false なら出さない
      if (r.kday_trial && settings.kdayStrongFull !== false && ok(r.close) && Number(r.size_mult) === 0.5) {
        const trig = tickCeil(r.close * 1.05)
        const q2 = trig < r.limit ? lot(Math.min(evCap(r) * 0.5, cash) / r.limit) : 0
        if (q2 >= 100) {
          cash -= r.limit * q2
          o.add_stop = { trigger: trig, limit: r.limit, qty: q2, cost: Math.round(r.limit * q2), note: `寄りが強い（終値×1.05＝${trig}円以上）ときだけ満額にする逆指値（12/18〜 試し）。株価が ${trig}円以上になったら 指値 ${r.limit}円で ${q2}株買う。売りは同じ日の大引け（最初の分と合わせて引成）` }
          // 12/25：夜と朝の通知は limit_note をそのまま写す。ここに入れないと、現金だけ取り分けて本人に伝わらない
          o.limit_note = [o.limit_note, `もう1つ注文：逆指値で ${trig}円以上になったら 指値 ${r.limit}円・${q2}株（朝の前に出す）`].filter(Boolean).join('。')
        } else o.add_stop_note = '逆指値の残り半分は現金が足りず出せない'
      }
      orders.push(o)
    }
    return [orders, dropped]
  }
  let [evOrders, evDropped] = placeEvents()
  // 11/30：PTS で売っても自社株買いが1件も入らないなら、売る意味がないので売らない
  if (sells.length && !evOrders.some(o => o.kind === 'buyback')) {
    sells = []
    cash = cash0
    room = room0
    ;[evOrders, evDropped] = placeEvents()
  }
  const evSkipped = (events || []).filter(r => r.skip).map(r => ({ code: r.code, name: r.name, why: ((r.why || []).filter(w => !/^(目的：|夜の PTS|会社の1日の買い|内容から)/.test(String(w))).slice(-1)[0] || (r.why || []).slice(-1)[0] || '') + (settings.ptsRef !== false && ptsRef(r) ? `。夜の PTS で ${ptsRef(r).limit.toLocaleString('ja-JP')}円までなら参考の候補` : '') }))
  // スイング（3・3b）
  let swRows = []
  // 12/23 本人と決定：スイングは本番から外す（settings.swingOff。10年の試算で増え方は同じ・本番は10回で勝ち1回）。候補の記録と練習口座は続ける。戻すときは false
  const swOff = settings.swingOff === true
  if (swOff) { /* 候補を見ない（空きと現金は企業の行動に残す） */ }
  else if (!scan?.rows) stale.push('スイングの候補（--scan-wide）が無い')
  else if (scan.date !== today) stale.push(`スイングの候補の日付が ${scan.date}（今日の分でない）。約170銘柄のパケットで代わりにする`)
  else swRows = scan.rows.filter(r => r.pass && r.date === today && !held.has(String(r.code)))
  // 11/27 本人と決定（本番）：スイングは値段が swingMaxPrice 円未満で、合図の日の出来高が20日平均の swingMaxVolRel 倍未満の候補だけ（10年の口座全体で3つの期間そろって良い。study_loser_model.mjs）
  const swMaxP = Number(settings.swingMaxPrice) || 0, swMaxV = Number(settings.swingMaxVolRel) || 0
  const swCut = []
  if (swMaxP || swMaxV) swRows = swRows.filter(r => { const bad = (swMaxP && r.close >= swMaxP) || (swMaxV && r.volRel != null && r.volRel >= swMaxV); if (bad) swCut.push(r.code); return !bad })
  swRows.sort((a, b) => (a.kind === 'GAP' ? 0 : 1) - (b.kind === 'GAP' ? 0 : 1) || (b.score ?? 0) - (a.score ?? 0))
  // 12/11 本人と決定（本番）：決算まで settings.swingEarnFirst [lo, hi] 営業日の候補を先に買う（10年の口座全体で3つの期間とも今以上。study_combined の earnFirst [2,20]）
  const ef = Array.isArray(settings.swingEarnFirst) && settings.swingEarnFirst.length === 2 ? settings.swingEarnFirst.map(Number) : null
  if (ef) {
    const near = r => { const e = earnings[r.code]; if (!e?.date) return 1; const d = businessDaysBetween(today, e.date); return d != null && d >= ef[0] && d <= ef[1] ? 0 : 1 }
    swRows = swRows.map((r, i) => [r, near(r), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0])
  }
  const next = nextTradingDate(today)
  const swOrders = []
  const blocked = []
  let ref = null
  let tooBig = 0
  for (const r of swRows) {
    const e = earnings[r.code]
    if (e?.date && (e.date === today || e.date === next)) { blocked.push({ code: r.code, name: r.name, earnings: e.date }); continue }
    const limit = tickFloor(r.close * 1.02)
    const rps = limit - r.stop
    if (!(rps > 0)) continue
    if (swOrders.length + evOrders.length >= maxBuys) break
    const qty = lot(Math.min(Math.min(riskOne, Math.max(0, room)) / rps, posCap / limit, cash / limit))
    if (qty < 100) {
      if (rps * 100 > riskOne) tooBig++
      if (!ref) ref = { code: r.code, name: r.name, kind: r.kind, limit, stop: r.stop, earn_mark: earnMark(e?.date ? businessDaysBetween(today, e.date) : null, e?.date, e?.estimated), loss_100: Math.round(rps * 100), why: rps * 100 > riskOne ? '100株で1回の損の上限を超える' : room < rps * 100 ? '損の合計の空きが足りない' : '現金が足りない' }
      continue
    }
    room -= rps * qty
    cash -= limit * qty
    const days = e?.date ? businessDaysBetween(today, e.date) : null
    swOrders.push({ code: r.code, name: r.name, kind: r.kind, score: r.score, qty, limit, stop: r.stop, target: r.target, loss_max: Math.round(rps * qty), earnings: e?.date || null, earnings_estimated: e?.estimated ?? null, earnings_days: days, earn_mark: earnMark(days, e?.date, e?.estimated), earnings_note: earnMark(days, e?.date, e?.estimated) ? earnMark(days, e?.date, e?.estimated) + (days <= 3 ? '（またいで持つ）' : '') : null })
  }
  // 12/17 本人と決定：前の夜の NASDAQ が −2% 以下の朝は、自社株買い・増配の金額を ×1.5（朝の株ウォッチが qty_usdown に切り替える）。増やす分は注文票のあとに残る現金から、上の順に
  { let extra = Math.max(0, cash)
    for (const o of evOrders) {
      if (o.kind !== 'buyback' && o.kind !== 'divup') continue
      const r = evRows.find(x => x.code === o.code && x.kind === o.kind)
      const base = r ? evCap(r) * (Number(r.size_mult) || 1) * evMul(r) : o.cost
      const q2 = Math.max(o.qty, lot(Math.min(base * US_DOWN_MUL, o.cost + extra) / o.limit))
      extra -= (q2 - o.qty) * o.limit
      o.qty_usdown = q2
    } }
  // 12/24 本人の希望：見送りの自社株買いのうち、夜の PTS で安く買えたら候補になるもの（参考。株数は決まりの注文を出したあとに残る現金で。足りなければ、決まりの注文をやめた場合の株数を qty_alone に）
  const evPts = (events || []).filter(r => !held.has(String(r.code)) && settings.ptsRef !== false).map(r => ({ r, p: ptsRef(r) })).filter(x => x.p).map(({ r, p }) => {
    const q = c => lot(Math.min(evCap(r), Math.max(0, c)) / p.limit)
    return { code: r.code, name: r.name, kind: r.kind, limit: p.limit, pct: p.pct, sell: p.sell, pts: p.pts, over: p.over, qty: q(cash), qty_alone: q(cash0), size_pct: r.size_pct ?? null, pace_pct: r.pace_pct ?? null, ...(r.content_ref ? { content_ref: r.content_ref } : {}), why_skip: (r.why || []).filter(w => !/^(目的：|夜の PTS|会社の1日の買い|内容から)/.test(String(w)))[0] || '' }
  })
  const swNote = swOff ? 'スイングは本番から外した（12/23〜。候補の記録だけ続ける）' : swRows.length === 0 ? 'スイングの候補なし' : swOrders.length ? null : tooBig === swRows.length - blocked.length ? 'どれも100株で1回の損の上限を超える' : room <= 0 ? '損の合計の空きが無い' : '現金・空きが足りない'
  return { today, stale, sox20: sox ? { ...sox, on: soxOn, note: soxOn ? `SOX の20日が ${sox.pct}%（−10%以下）：自社株買い・増配の株数を ×1.5 にした（NASDAQ の ×1.5 と重ねがけ）` : null } : null, cash_start: cn.cash, room_start: cn.risk_room, risk_one: riskOne, pos_cap: posCap, dd_half: !!cn.dd_half, dd_half_note: cn.dd_half_note ?? null, bunbai: bnOrders, bunbai_dropped: bnDropped, pts_sells: sells, events: evOrders, events_dropped: evDropped, events_skipped: evSkipped, events_pts: evPts, swing: swOrders, swing_candidates: swRows.length, swing_cut_by_filter: swCut.length, swing_blocked_earnings: blocked, swing_ref: swOrders.length ? null : ref, swing_note: swNote, room_left: Math.round(room), cash_left: Math.round(cash) }
}

export function paperStep(prev, { date, stocks = {}, cands = [], buybacks = [], usBear = false }) {
  const st = JSON.parse(JSON.stringify(prev))
  const p = st.params
  if (st.days.includes(date)) return { state: st, trades: [], opened: [], skipped: true }
  const slip = p.slipPct / 100
  const trades = []
  const opened = []
  const r1 = x => Math.round(x * 10) / 10
  // 入金（params.deposits: [{date, amount}]）。その日の始めに現金へ足し、history に deposit として残す
  let deposit = 0
  for (const d of p.deposits || []) {
    if (d.date <= date && !(st.deposited ||= []).includes(d.date)) { st.cash += d.amount; st.deposited.push(d.date); deposit += d.amount }
  }
  const equityNow = () => st.cash + st.positions.reduce((s, x) => s + x.qty * x.last, 0)
  const equity0 = equityNow()
  const sizeOf = (price, stop, cash, k = 1) => {
    const rps = price - stop
    if (!(price > 0) || !(rps > 0)) return 0
    const n = Math.min(equity0 * p.riskPct * k / 100 / rps, equity0 * p.maxPosPct / 100 / price, cash / price)
    return Math.floor(n / 100) * 100
  }
  const close = (pos, price, reason) => {
    const exit = r1(price)
    st.cash += pos.qty * exit
    const pnl = Math.round((exit - pos.entry) * pos.qty)
    trades.push({ id: `${pos.entryDate}-${pos.track}-${pos.code}`, track: pos.track, code: pos.code, name: pos.name, entryDate: pos.entryDate, entry: pos.entry, exitDate: date, exit, qty: pos.qty, pnl, pnlPct: round((exit / pos.entry - 1) * 100, 2), reason, held: pos.held || 0 })
  }
  const open = (track, code, name, entry, qty, extra = {}) => {
    const pos = { track, code, name, entryDate: date, entry: r1(entry), qty, last: r1(entry), held: 0, ...extra }
    st.cash -= pos.qty * pos.entry
    opened.push({ ...pos })
    return pos
  }
  // 0. swSellForEv（2026-11-24 本人と決定）：今朝の自社株買いに要る現金が足りなければ、前の夜のPTSで含み益の一番小さいスイングを売っておく（前の日の終値＝last から swSellPtsCost%（既定0.3%）不利）。売ったお金は企業の行動のために取っておく（evReserve）
  let evReserve = 0
  if (p.swSellForEv) {
    const posPct0 = p.evPosPct ? p.evPosPct : p.maxPosPct
    let need = 0
    let n0 = 0
    let minLot = Infinity
    for (const b of buybacks) {
      if (b.kind !== 'buyback' || n0 >= (p.bbMax ?? 2)) continue
      // 11/27〜 bbPurpose：目的が株主還元かM&Aなら良い条件1つでも買う（本番と同じ）
      if (p.bbSizeRule && (b.score ?? 0) + (b.pct >= 2 ? 1 : 0) < 2 && !(p.bbPurpose && (b.purpose === 'return' || b.purpose === 'ma') && (b.score ?? 0) >= 1)) continue
      if (st.positions.some(x => x.code === b.code)) continue
      const s0 = stocks[b.code]
      const turnCap0 = p.evTurnCap && s0?.turnover > 0 ? s0.turnover * p.evTurnCap / 100 : Infinity
      need += Math.min(equity0 * posPct0 / 100, turnCap0)
      const pc0 = s0?.ctx?.prevClose
      if (pc0 > 0) minLot = Math.min(minLot, pc0 * (1 + (p.bbOnlyGapPct ?? p.bbGapPct ?? 2) / 100) * 100)
      n0++
    }
    let sell = pickSwingToSell(st.positions, st.cash, need)
    // 11/30（本番と同じ）：売っても自社株買いが100株も買えないなら、売る意味がないので売らない
    if (sell.length && Number.isFinite(minLot) && st.cash + sell.reduce((a, x) => a + x.last * x.qty, 0) < minLot) sell = []
    for (const x of sell) close(x, x.last * (1 - (p.swSellPtsCost ?? 0.3) / 100), '企業の行動のために前の夜のPTSで売る')
    if (sell.length) {
      st.positions = st.positions.filter(x => !sell.includes(x))
      evReserve = need
    }
  }
  const keep = []
  // 1. 持っている株の決着（低位株の強い引けは今日の13時まで、スイングは今日の日足で）
  for (const pos of st.positions) {
    const bars = stocks[pos.code]?.bars
    if (!bars?.length) {
      pos.held = (pos.held || 0) + 1
      keep.push(pos)
      continue
    }
    if (pos.track === 'low') {
      const tp = pos.entry * (1 + p.lowTpPct / 100)
      const sl = pos.entry * (1 - p.lowSlPct / 100)
      let done = false
      const first = bars[0]
      if (first.o >= tp) {
        close(pos, first.o, '利確（寄り）')
        done = true
      } else if (first.o <= sl) {
        close(pos, first.o * (1 - slip), '損切り（寄り）')
        done = true
      }
      for (const b of bars) {
        if (done) break
        if (b.m >= p.lowExitM) {
          close(pos, b.o * (1 - slip), '翌日13時')
          done = true
        } else if (b.l <= sl) {
          close(pos, sl * (1 - slip), '損切り')
          done = true
        } else if (b.h >= tp) {
          close(pos, tp, '利確')
          done = true
        }
      }
      if (!done) close(pos, bars[bars.length - 1].c * (1 - slip), '翌日の引け')
      continue
    }
    if (pos.track === 'holiday') {
      // 連休明けの ETF：明けの日の引けで売る
      pos.held = (pos.held || 0) + 1
      close(pos, bars[bars.length - 1].c * (1 - slip), '連休明けの引け')
      continue
    }
    if (pos.track === 'crash' || pos.track === 'tsurare' || pos.track === 'etfdip') {
      // 急落の反発：非常用の損切り（買値の −crashSlPct%）だけ。届かなければ crashHold 日目の引けで売る
      const x = ohlcOf(bars)
      pos.held = (pos.held || 0) + 1
      if (x.o <= pos.stop) close(pos, x.o * (1 - slip), '損切り（寄り）')
      else if (x.l <= pos.stop) close(pos, pos.stop * (1 - slip), '損切り')
      else if (pos.held >= (pos.holdDays || 5)) close(pos, x.c * (1 - slip), `${pos.holdDays || 5}日目の引け`)
      else {
        pos.last = x.c
        keep.push(pos)
      }
      continue
    }
    if (pos.track === 'split' || pos.track === 'pead') {
      pos.held = (pos.held || 0) + 1
      pos.last = bars[bars.length - 1].c
      if (pos.held >= (pos.holdDays || 5)) close(pos, pos.last, `${pos.holdDays || 5}日目の引け`)
      else keep.push(pos)
      continue
    }
    // スイング
    const x = ohlcOf(bars)
    pos.held = (pos.held || 0) + 1
    if (x.o <= pos.stop) close(pos, x.o * (1 - slip), '損切り（寄り）')
    else if (x.l <= pos.stop) close(pos, pos.stop * (1 - slip), '損切り')
    else if (pos.target && x.o >= pos.target) close(pos, x.o, '目標（寄り）')
    else if (pos.target && x.h >= pos.target) close(pos, pos.target, '目標')
    else if (pos.held >= (pos.maxDays || p.swingMaxDays)) close(pos, x.c * (1 - slip), '期間切れ')
    else {
      pos.last = x.c
      keep.push(pos)
    }
  }
  st.positions = keep
  // 2. スイングの買い（前の営業日の夜の候補）
  const prevDate = cands.filter(c => c.date < date).map(c => c.date).sort().pop()
  const todays = cands.filter(c => c.date === prevDate && c.pass !== false).sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
  // 米国の下げ相場（S&P500 が20日で−5%以下）の間は、usBearSwingMax があれば新しいスイングをその数までにする（2026-11-20 本人と決定。まず練習口座で試す）
  const swingMax = usBear && p.usBearSwingMax !== null && p.usBearSwingMax !== undefined ? p.usBearSwingMax : p.swingMax
  for (const c of todays) {
    if (st.positions.filter(x => x.track === 'swing').length >= swingMax) break
    if (st.positions.some(x => x.code === c.code)) continue
    const bars = stocks[c.code]?.bars
    if (!bars?.length || !(c.close > 0) || !(c.stop > 0)) continue
    // swingMaxPrice があれば、終値がその値段以上の候補は買わない（2026-11-21 本人と決定。10年の検証で1,500円未満の候補が約+0.2R良い。まず練習口座で試す）
    if (p.swingMaxPrice && c.close >= p.swingMaxPrice) continue
    // 11/27〜 swingMaxVolRel：合図の日の出来高が20日平均のこの倍以上の候補は買わない（本番と同じ。cands に volRel がある行だけ）
    if (p.swingMaxVolRel && c.volRel != null && c.volRel >= p.swingMaxVolRel) continue
    const x = ohlcOf(bars)
    if (x.o > c.close * (1 + p.swingGapPct / 100) || x.o <= c.stop) continue
    const entry = x.o * (1 + slip)
    // ma200Half：TOPIX 連動ETF（1306）が200日線より下の間は、スイングの1回の損の上限を半分にする（2026-11-21 の口座全体の検証で、年率も上がり一番下げたときも浅くなった）
    // swReserve：スイングは、現金が資金の swReserve% を下回るところまでは使わない（企業の行動のために残す。2026-11-21 の口座全体の検証で、企業の行動70%なら年率が上がった）
    const usable = Math.max(0, (p.swReserve ? Math.max(0, st.cash - equity0 * p.swReserve / 100) : st.cash) - evReserve)
    const qty = sizeOf(entry, c.stop, usable, p.ma200Half && stocks['1306']?.below200 ? 0.5 : 1)
    if (qty < 100) continue
    // swingTargetR があれば、目標を「買値 + 損切り幅 × swingTargetR」に置き直す（0 なら目標なし。2026-11-20 の見直しで、3R より遠いほうが良かった）
    const tR = p.swingTargetR
    const target = tR === null || tR === undefined ? c.target ?? null : tR > 0 ? entry + tR * (entry - c.stop) : null
    const pos = open('swing', c.code, c.name || stocks[c.code]?.name || '', entry, qty, { stop: c.stop, target, kind: c.kind || null, score: c.score ?? null })
    if (x.l <= pos.stop) close(pos, pos.stop * (1 - slip), '損切り（当日）')
    else if (pos.target && x.h >= pos.target) close(pos, pos.target, '目標（当日）')
    else {
      pos.last = x.c
      st.positions.push(pos)
    }
  }
  // 2b. 自社株買いの翌日（寄指＝前日の終値×1.02 以下で寄りに買い、大引けで売る）
  // 2b'. 決算後のドリフト（kind: 'pead'。前の営業日に予想を+20%以上上方修正した株を寄りで買い、peadHold 日目の引けで売る。窓が peadGapMax% を超えたら買わない。寄りが前の日の終値より peadGapMin% 以上低ければ買わない＝下げて始まった上方修正は2年とも負け）
  let bbCount = 0
  let peadCount = 0
  let dayBack = 0 // 12/23 に直した：その日の引けで売るお金は引けまで戻らない（前は同じ朝の次の買いに2回使えていた）
  // evOrder 'mom'：企業の行動は、発表までの20日の騰落の大きい順に買う（2026-11-21 の口座全体の検証で、4つの期間すべて年率が上がった）
  // evOrder 'bbsmall'：取得の割合2%以上で、20日平均の売買代金が3億円未満の自社株買いを先に買う（2026-11-22 本人と決定。本番の注文票と同じ並べ方）
  const bbHot = b => b.kind === 'buyback' && (b.pct ?? 0) >= 2 && (stocks[b.code]?.turnover ?? Infinity) < 3e8 ? 0 : 1
  const evList = p.evOrder === 'mom' ? buybacks.slice().sort((a, b) => (b.kind === 'pead') - (a.kind === 'pead') || (stocks[b.code]?.r20 ?? -1e9) - (stocks[a.code]?.r20 ?? -1e9))
    : p.evOrder === 'bbsmall' ? buybacks.slice().sort((a, b) => bbHot(a) - bbHot(b))
      : buybacks
  for (const b of evList) {
    // 受注（11/25〜）は params.orders の口座だけ（本番どおりの口座）
    if (b.kind === 'order' && !p.orders) continue
    const isPead = b.kind === 'pead'
    // bbSizeRule：自社株買いは、取得の割合2%以上を良い条件の1つに数え、2つ以上のものだけ買う（2026-11-21 本人と決定。まず練習口座で試す）
    // 11/27〜 bbPurpose：目的が株主還元かM&Aなら良い条件1つでも買う（本番と同じ）
    if (p.bbSizeRule && b.kind === 'buyback' && (b.score ?? 0) + (b.pct >= 2 ? 1 : 0) < 2 && !(p.bbPurpose && (b.purpose === 'return' || b.purpose === 'ma') && (b.score ?? 0) >= 1)) continue
    if (isPead ? peadCount >= (p.peadMax ?? 2) : bbCount >= (p.bbMax ?? 2)) continue
    if (st.positions.some(x => x.code === b.code)) continue
    const s = stocks[b.code]
    const bars = s?.bars
    if (!bars?.length || bars[0].m !== 540 || !(s.ctx?.prevClose > 0)) continue // 12/12：9:00 の足（寄り）が無い日は、寄りで買えたか分からないので数えない
    // bbOnlyGapPct（11/25）：自社株買いだけ寄指の上限を変える（本番は3）
    // bbLimitHot（11/30〜 本番と同じ試し）：取得の割合2%以上・売買代金3億円未満の自社株買いは寄指の上限を ×bbLimitHot
    const hotB = p.bbLimitHot && b.kind === 'buyback' && (b.pct ?? 0) >= 2 && (s?.turnover ?? Infinity) < 3e8
    const limit = hotB ? tickFloor(s.ctx.prevClose * p.bbLimitHot) : tickFloor(s.ctx.prevClose * (1 + (isPead ? (p.peadGapMax ?? 15) : b.kind === 'buyback' && p.bbOnlyGapPct ? p.bbOnlyGapPct : (p.bbGapPct ?? 2)) / 100))
    const o = bars[0].o
    if (!(o > 0) || o > limit || bars.every(x => x.h === x.l)) continue
    if (isPead && p.peadGapMin !== null && o < s.ctx.prevClose * (1 + (p.peadGapMin ?? 0) / 100)) continue
    // 企業の行動（自社株買い・増配・株式分割）は evPosPct% まで（2026-11-21 本人と決定。口座全体の検証で、量を増やすと20組すべてで年率が上がった。決算後のドリフトは maxPosPct のまま）
    const posPct = !isPead && p.evPosPct ? p.evPosPct : p.maxPosPct
    // evTurnCap：企業の行動の1銘柄の金額を、20日平均の売買代金の evTurnCap% までにする（寄りの値段を押し上げないため。2026-11-21 の検証で、500万円では抑えないと成績を大きく見誤る）
    const turnCap = !isPead && p.evTurnCap && s.turnover > 0 ? s.turnover * p.evTurnCap / 100 : Infinity
    // orderMul（12/25〜 本番と同じ試し）：受注の金額の倍率
    const qty = Math.floor(Math.min(equity0 * posPct / 100 * (b.kind === 'order' ? p.orderMul ?? 1 : 1), st.cash, turnCap) / o / 100) * 100
    if (qty < 100) continue
    if (b.kind === 'split' || isPead) {
      // 株式分割・決算後のドリフト：寄りで買い、5営業日後の引けで売る（その日を1日目と数える）
      const pos = open(b.kind, b.code, b.name || s.name || '', o, qty, { limit, holdDays: isPead ? (p.peadHold ?? 5) : (p.splitHold ?? 5) })
      pos.held = 1
      pos.last = bars[bars.length - 1].c
      st.positions.push(pos)
    } else {
      const pos = open('bb', b.code, b.name || s.name || '', o, qty, { limit, kind: b.kind || 'buyback' })
      // evStopPct があれば、寄値から −evStopPct% の逆指値（2026-11-21 の60分足の検証：−5%なら平均は変わらず、最悪の1回が −13% → −5% に縮む）
      const cash0 = st.cash
      const evStop = p.evStopPct ? o * (1 - p.evStopPct / 100) : null
      if (evStop && bars.some(x => x.l <= evStop)) close(pos, evStop * (1 - slip), '損切り（場中）')
      else close(pos, bars[bars.length - 1].c, '大引け')
      dayBack += st.cash - cash0
      st.cash = cash0
    }
    if (isPead) peadCount++
    else bbCount++
  }
  // 2c0. 相場全体の急落の翌日（TOPIX 連動ETF 1306 が前の日に −etfDipPct% 以下 → 寄りで ETF を買い、etfDipHold 日目の引けで売る。資金の etfDipPosPct% まで。非常用の損切り −15%）
  {
    const etf = stocks['1306']
    if (etf?.bars?.length && typeof etf.prevR1 === 'number' && etf.prevR1 <= -(p.etfDipPct ?? 3) && !st.positions.some(x => x.code === '1306')) {
      const x = ohlcOf(etf.bars)
      const entry = x.o * (1 + slip)
      const qty = Math.floor(Math.min(equity0 * (p.etfDipPosPct ?? 20) / 100, st.cash) / entry / 10) * 10
      if (qty >= 10) {
        const pos = open('etfdip', '1306', 'TOPIX連動ETF', entry, qty, { stop: r1(entry * 0.85), holdDays: p.etfDipHold ?? 20, prevR1: etf.prevR1 })
        pos.held = 1
        pos.last = x.c
        st.positions.push(pos)
      }
    }
  }
  // 2c'. 急落の反発（前の日までに5日で −15% 以下、10日ぶりの最初の合図、株価300円以上。売買代金の大きい順に crashMax まで）
  // 相場全体の急落か（合図の出た株の5日の騰落の中央ではなく、全銘柄の5日の騰落の平均が −4% 以下）も印にする
  {
    const all5 = Object.values(stocks).map(s => s.crash?.r5).filter(v => typeof v === 'number')
    const avg5 = all5.length ? all5.reduce((a, b) => a + b, 0) / all5.length : null
    // 相場全体の急落：TOPIX 連動ETF（1306）の5日の騰落が −4% 以下。1306 が無ければ全銘柄の平均で代わりにする
    const mkt5 = typeof stocks['1306']?.crash?.r5 === 'number' ? stocks['1306'].crash.r5 : avg5
    // 2026-11-21 本人と決定：口座全体の検証（でたらめな順番20組）で一番ましだった「相場全体の急落のときだけ・同時に crashOpenMax まで・資金の crashPosPct%」
    const crashOk = !p.crashMktOnly || (mkt5 !== null && mkt5 <= -4)
    // 並べ方：検証で安定していた「株価1,500円以上」を先に、その中は売買代金の大きい順
    const big = x => (x.ctx?.prevClose || 0) >= 1500 ? 1 : 0
    const crashes = Object.entries(stocks).filter(([, s]) => s.crash?.hit && s.bars?.length && (s.turnover || 0) >= 1e8).sort((a, b) => big(b[1]) - big(a[1]) || (b[1].turnover || 0) - (a[1].turnover || 0))
    let cn = 0
    for (const [code, s] of crashOk ? crashes : []) {
      if (cn >= (p.crashMax ?? 2)) break
      if (p.crashOpenMax && st.positions.filter(x => x.track === 'crash').length >= p.crashOpenMax) break
      if (st.positions.some(x => x.code === code)) continue
      const x = ohlcOf(s.bars)
      if (x.h === x.l) continue
      const entry = x.o * (1 + slip)
      const stop = entry * (1 - (p.crashSlPct ?? 20) / 100)
      // 損切りが遠いので、1銘柄に使う金額を資金の crashPosPct% までにする（損切りに当たっても資金の約2%）
      const qty = Math.floor(Math.min(equity0 * (p.crashPosPct ?? 5) / 100, st.cash) / entry / 100) * 100
      if (qty < 100) continue
      cn++
      const pos = open('crash', code, s.name || '', entry, qty, { stop: r1(stop), holdDays: p.crashHold ?? 5, r5: s.crash.r5, marketWide: mkt5 !== null && mkt5 <= -4, market5: mkt5 === null ? null : round(mkt5, 1) })
      pos.held = 1
      if (x.l <= pos.stop) close(pos, pos.stop * (1 - slip), '損切り（当日）')
      else {
        pos.last = x.c
        st.positions.push(pos)
      }
    }
  }
  // 2c''. つられ下げ（相場全体が寄りで大きく下げた日＝全銘柄の窓の真ん中が tsurareMktGap% 以下 に、窓 tsurareGap% 以下で始まった株を寄りで買い、tsurareHold 日目の引けで売る）
  {
    const gaps = Object.values(stocks).filter(s => s.bars?.length && s.ctx?.prevClose > 0).map(s => (s.bars[0].o / s.ctx.prevClose - 1) * 100).sort((a, b) => a - b)
    const mktGap = gaps.length >= 100 ? gaps[Math.floor(gaps.length / 2)] : null
    if (mktGap !== null && mktGap <= (p.tsurareMktGap ?? -2.5)) {
      const cands2 = Object.entries(stocks).filter(([, s]) => s.bars?.length && s.ctx?.prevClose >= 300 && (s.turnover || 0) >= 1e8 && s.bars[0].m <= 545 && (s.bars[0].o / s.ctx.prevClose - 1) * 100 <= (p.tsurareGap ?? -5))
        .sort((a, b) => (b[1].turnover || 0) - (a[1].turnover || 0))
      let tn = 0
      for (const [code, s] of cands2) {
        if (tn >= (p.tsurareMax ?? 2)) break
        if (st.positions.some(x => x.code === code)) continue
        const x = ohlcOf(s.bars)
        if (x.h === x.l) continue
        const entry = x.o * (1 + slip)
        const stop = entry * (1 - (p.crashSlPct ?? 20) / 100)
        const qty = Math.floor(Math.min(equity0 * (p.tsurarePosPct ?? 10) / 100, st.cash) / entry / 100) * 100
        if (qty < 100) continue
        tn++
        const pos = open('tsurare', code, s.name || '', entry, qty, { stop: r1(stop), holdDays: p.tsurareHold ?? 5, gapPct: round((s.bars[0].o / s.ctx.prevClose - 1) * 100, 1), mktGap: round(mktGap, 2) })
        pos.held = 1
        if (x.l <= pos.stop) close(pos, pos.stop * (1 - slip), '損切り（当日）')
        else {
          pos.last = x.c
          st.positions.push(pos)
        }
      }
    }
  }
  // 2c. 急騰した株の押し目（前の営業日に反発を確認 → 寄りで買う。損切りは押しの安値の1%下、目標 surgeTpR、surgeHold 日目の引けまで）
  const surges = Object.entries(stocks).filter(([, s]) => s.surge && s.bars?.length).sort((a, b) => (b[1].turnover || 0) - (a[1].turnover || 0))
  let surgeCount = 0
  for (const [code, s] of surges) {
    if (surgeCount >= (p.surgeMax ?? 2)) break
    if (st.positions.some(x => x.code === code)) continue
    const x = ohlcOf(s.bars)
    if (x.h === x.l) continue
    const entry = x.o * (1 + slip)
    const stop = s.surge.stop
    if (!(entry > stop)) continue
    const qty = sizeOf(entry, stop, st.cash)
    if (qty < 100) continue
    surgeCount++
    const pos = open('surge', code, s.name || '', entry, qty, { stop, target: r1(entry + (p.surgeTpR ?? 3) * (entry - stop)), maxDays: p.surgeHold ?? 10, surgeDate: s.surge.surgeDate, dropPct: s.surge.dropPct })
    pos.held = 1
    if (x.l <= pos.stop) close(pos, pos.stop * (1 - slip), '損切り（当日）')
    else if (x.h >= pos.target) close(pos, pos.target, '目標（当日）')
    else {
      pos.last = x.c
      st.positions.push(pos)
    }
  }
  // 2d. 低位株・荒い株の急騰の追いかけ（試し。chaseMax が 0 なら動かない＝基本の口座では使わない）
  //   9:30〜11:30 の5分足で、前日の終値から +chaseTrigPct% 以上で引けた最初の足を見て、次の足の始値で買う（張り付いていれば買えない）。
  //   損切りは買値の −chaseSlPct%（場中に届けばその値段、寄りで下回ればその足の始値）。届かなければ大引けで売る（持ち越さない）
  if ((p.chaseMax ?? 0) > 0) {
    const ev = []
    for (const [code, s] of Object.entries(stocks)) {
      const bars = s.bars
      const pc = s.ctx?.prevClose
      if (!bars?.length || !(pc > 0) || st.positions.some(x => x.code === code)) continue
      const atrPct = s.ctx.atrDay > 0 ? s.ctx.atrDay / pc * 100 : null
      if (!(pc < 500 || (atrPct !== null && atrPct >= 4))) continue
      const k = bars.findIndex(b => b.m >= (p.chaseFrom ?? 570) && b.m <= (p.chaseTo ?? 690) && b.c >= pc * (1 + (p.chaseTrigPct ?? 10) / 100))
      if (k < 0 || k + 1 >= bars.length) continue
      ev.push({ code, s, k, m: bars[k].m })
    }
    ev.sort((a, b) => a.m - b.m || (b.s.turnover || 0) - (a.s.turnover || 0))
    let n = 0
    for (const e of ev) {
      if (n >= p.chaseMax) break
      const bars = e.s.bars
      const eb = bars[e.k + 1]
      if (eb.h === eb.l) continue
      const entry = eb.o * (1 + slip)
      const stop = entry * (1 - (p.chaseSlPct ?? 8) / 100)
      const qty = sizeOf(entry, stop, st.cash)
      if (qty < 100) continue
      n++
      const pos = open('chase', e.code, e.s.name || '', entry, qty, { stop: r1(stop), fromPrevPct: round((bars[e.k].c / e.s.ctx.prevClose - 1) * 100, 1), seenAt: `${Math.floor((e.m + 5) / 60)}:${String((e.m + 5) % 60).padStart(2, '0')}` })
      let done = false
      let hi = entry
      for (const b of bars.slice(e.k + 1)) {
        // chaseTrailPct：買ってからの高値から −chaseTrailPct% 下げたら売る（0 なら使わない。足の終値で判定し、次の足の始値で売る形に近づけるため終値で手じまう）
        const trail = (p.chaseTrailPct ?? 0) > 0 && b !== eb && b.c <= hi * (1 - p.chaseTrailPct / 100)
        hi = Math.max(hi, b.h)
        const hit = b.o <= stop && b !== eb ? [b.o, '損切り（足の始め）'] : b.l <= stop ? [stop, '損切り'] : trail ? [b.c, '高値から崩れた'] : null
        if (hit) {
          close(pos, hit[0] * (1 - slip), hit[1])
          done = true
          break
        }
      }
      if (!done) close(pos, bars[bars.length - 1].c * (1 - slip), '大引け')
    }
  }
  // 3. デイトレ（場中の買い場）
  const events = []
  const lows = []
  for (const [code, s] of Object.entries(stocks)) {
    const bars = s.bars
    if (!bars?.length || !s.ctx) continue
    for (let t = p.dayFrom; t < p.dayTo + 20; t += 5) {
      const seen = bars.filter(b => b.m + 5 <= t)
      if (seen.length < 3) continue
      const v = intradayView(seen, s.ctx)
      if (!v) continue
      if (v.signal === 'TAKE' && !v.low_group && ok(v.limit) && ok(v.stop_intraday)) {
        events.push({ t, code, name: s.name, limit: v.limit, stop: v.stop_intraday, kind: v.kind, turnover: s.turnover || 0 })
        break
      }
    }
    const seenL = bars.filter(b => b.m + 5 <= p.lowAt)
    if (seenL.length >= 3) {
      const v = intradayView(seenL, s.ctx)
      if (v?.marks?.includes('LOW_STRONG_CLOSE')) lows.push({ code, name: s.name, turnover: s.turnover || 0 })
    }
  }
  events.sort((a, b) => a.t - b.t || b.turnover - a.turnover)
  let dayCount = 0
  let dayCash = st.cash
  for (const e of events) {
    if (dayCount >= p.dayMax) break
    if (st.positions.some(x => x.code === e.code)) continue
    const bars = stocks[e.code].bars
    const from = e.t + p.delay
    const k = bars.findIndex(b => b.m >= from && b.m < from + p.fillWindow && b.l <= e.limit)
    if (k < 0) continue
    const price = Math.min(e.limit, bars[k].o)
    const qty = sizeOf(price, e.stop, dayCash)
    if (qty < 100) continue
    dayCount++
    dayCash -= qty * price
    const pos = open('day', e.code, e.name || '', price, qty, { stop: e.stop, kind: e.kind, seenAt: `${Math.floor(e.t / 60)}:${String(e.t % 60).padStart(2, '0')}` })
    let done = false
    if (bars[k].l <= e.stop) {
      close(pos, e.stop * (1 - slip), '損切り（約定した足）')
      done = true
    }
    for (const b of bars.slice(k + 1)) {
      if (done) break
      if (b.o <= e.stop) {
        close(pos, b.o * (1 - slip), '損切り')
        done = true
      } else if (b.l <= e.stop) {
        close(pos, e.stop * (1 - slip), '損切り')
        done = true
      }
    }
    if (!done) close(pos, bars[bars.length - 1].c, '大引け')
  }
  // 4. 低位株の強い引け（14:50に買って翌日に決着）
  lows.sort((a, b) => b.turnover - a.turnover)
  let lowCount = 0
  for (const l of lows) {
    if (lowCount >= p.lowMax) break
    if (st.positions.some(x => x.code === l.code)) continue
    const bars = stocks[l.code].bars
    const b = bars.find(x => x.m >= p.lowEntryM)
    if (!b) continue
    const entry = b.o * (1 + slip)
    const qty = sizeOf(entry, entry * (1 - p.lowSlPct / 100), st.cash)
    if (qty < 100) continue
    const pos = open('low', l.code, l.name || '', entry, qty)
    pos.last = bars[bars.length - 1].c
    st.positions.push(pos)
    lowCount++
  }
  st.cash += dayBack // 企業の行動を引けで売ったお金が戻る
  // 4b. 連休の前の日の引けで TOPIX 連動ETF（1306）を買い、連休明けの引けで売る（11/21 本人と決定：練習口座で試す。資金の holidayEtfPct% まで、空いている現金だけ）
  if (p.holidayEtfPct > 0 && isPreHoliday(date) && !st.positions.some(x => x.code === '1306')) {
    const etf = stocks['1306']
    if (etf?.bars?.length) {
      const entry = etf.bars[etf.bars.length - 1].c * (1 + slip)
      const qty = Math.floor(Math.min(equityNow() * p.holidayEtfPct / 100, st.cash) / entry / 10) * 10
      if (qty >= 10) {
        const pos = open('holiday', '1306', 'TOPIX連動ETF', entry, qty)
        pos.last = etf.bars[etf.bars.length - 1].c
        st.positions.push(pos)
      }
    }
  }
  // 5. その日の終わりの資産
  st.start ||= date
  st.days.push(date)
  st.cash = Math.round(st.cash)
  const equity = Math.round(equityNow())
  st.history.push({ date, equity, cash: st.cash, positions: st.positions.length, trades: trades.length, pnl: trades.reduce((s, x) => s + x.pnl, 0), ...(deposit ? { deposit } : {}) })
  return { state: st, trades, opened }
}

/** 入金を除いた資産の伸び（始め=1）。その日の入金は日の始めに入ったとみなす：(資産 − 入金) ÷ 前の日の資産 をかけ合わせる */
/**
 * 練習口座の過去の売買を、日足の始値・終値（本当の寄り値・引け値）で数え直す（2026-12-12 本人の指摘。alignAuction の前の記録を直す）。
 * trades: paper_trades の data の配列（account が無ければ基本の口座 'base'）。states: {base, aggr, live, live20, events, …} の練習口座の状態。
 * dailyOf(code): その銘柄の日足 [{date, o, h, l, c}]。
 * 直すもの：寄りで買う売買の買値（自社株買い・増配・分割・決算後＝始値、スイング・急騰の押し目・急落の反発・つられ下げ・ETF＝始値×(1+滑り)）、
 *   引けで売る売買の売値（大引け＝終値、期間切れ・◯日目の引け・翌日の引け・連休明けの引け＝終値×(1−滑り)）。
 *   本当の寄りが寄指の上限（前の日の終値×(1+bbGapPct/swingGapPct %)）を超えていた売買は「買えなかった」として取り消す（void）。
 * 場中の指値・逆指値・目標で決まった値段は変えない。株数も変えない。
 * 返り値：{trades: 直した売買（fixed の印つき）, states: 直した口座, report}
 */
export function paperRecheck(trades, states, dailyOf) {
  const r1 = x => Math.round(x * 10) / 10
  const OPEN_NOSLIP = new Set(['bb', 'split', 'pead'])
  const OPEN_SLIP = new Set(['swing', 'surge', 'crash', 'tsurare', 'etfdip'])
  const CLOSE_NOSLIP = new Set(['大引け'])
  const isCloseSlip = (t) => /期間切れ|日目の引け|翌日の引け|連休明けの引け/.test(t.reason || '') || (t.reason === '大引け' && t.track === 'chase')
  const bar = (code, date) => (dailyOf(code) || []).find(b => b.date === date) || null
  const prevBar = (code, date) => { const d = (dailyOf(code) || []).filter(b => b.date < date); return d[d.length - 1] || null }
  const out = []
  const shifts = {} // account -> [{date, amount}]
  const report = { checked: 0, changed: 0, voided: 0, missing: 0, byAccount: {} }
  const fixEntry = (t, p) => {
    if (!OPEN_NOSLIP.has(t.track) && !OPEN_SLIP.has(t.track)) return { entry: t.entry }
    const b = bar(t.code, t.entryDate)
    if (!b?.o) return null
    const slip = (p?.slipPct ?? 0.1) / 100
    const pc = prevBar(t.code, t.entryDate)?.c
    const gap = t.track === 'swing' ? (p?.swingGapPct ?? 2) : OPEN_NOSLIP.has(t.track) && t.track !== 'pead' ? (p?.bbOnlyGapPct ?? p?.bbGapPct ?? 2) : null
    const voided = gap !== null && pc > 0 && b.o > tickFloor(pc * (1 + gap / 100))
    return { entry: r1(OPEN_SLIP.has(t.track) ? b.o * (1 + slip) : b.o), voided, open: b.o, prevClose: pc ?? null }
  }
  for (const t0 of trades) {
    const t = { ...t0 }
    const acct = t.account || 'base'
    const p = states[acct]?.params
    report.checked++
    const e = fixEntry(t, p)
    let exit = t.exit
    if (CLOSE_NOSLIP.has(t.reason) && t.track !== 'chase' || isCloseSlip(t)) {
      const b = bar(t.code, t.exitDate)
      if (!b?.c) { report.missing++; out.push(t); continue }
      exit = r1(isCloseSlip(t) ? b.c * (1 - (p?.slipPct ?? 0.1) / 100) : b.c)
    }
    if (!e) { report.missing++; out.push(t); continue }
    const newPnl = e.voided ? 0 : Math.round((exit - e.entry) * t.qty)
    const diff = newPnl - (t.pnl ?? 0)
    if (e.entry === t.entry && exit === t.exit && !e.voided) { out.push(t); continue }
    t.orig = { entry: t0.entry, exit: t0.exit, pnl: t0.pnl, pnlPct: t0.pnlPct }
    t.entry = e.entry
    t.exit = exit
    t.pnl = newPnl
    t.pnlPct = e.voided ? 0 : round((exit / e.entry - 1) * 100, 2)
    if (e.voided) { t.void = true; t.reason = `買えず（寄り${e.open}円が寄指の上限を超え）`; report.voided++ }
    t.fixed = '12/12 寄り・引けを日足の始値・終値で数え直し'
    report.changed++
    ;(shifts[acct] ||= []).push({ date: t.exitDate, amount: diff })
    const ra = (report.byAccount[acct] ||= { changed: 0, diff: 0 })
    ra.changed++
    ra.diff += diff
    out.push(t)
  }
  // 保有中の売買の買値も直す（現金が変わる）
  const newStates = {}
  for (const [acct, st0] of Object.entries(states)) {
    if (!st0) continue
    const st = JSON.parse(JSON.stringify(st0))
    const p = st.params
    for (const pos of st.positions || []) {
      const e = fixEntry(pos, p)
      if (!e || e.entry === pos.entry) continue
      const diff = -Math.round((e.entry - pos.entry) * pos.qty)
      pos.orig = { entry: pos.entry }
      pos.entry = e.entry
      pos.fixed = '12/12 寄りを日足の始値で数え直し'
      ;(shifts[acct] ||= []).push({ date: pos.entryDate, amount: diff })
      const ra = (report.byAccount[acct] ||= { changed: 0, diff: 0 })
      ra.changed++
      ra.diff += diff
      report.changed++
    }
    for (const sh of shifts[acct] || []) {
      st.cash = Math.round(st.cash + sh.amount)
      for (const h of st.history || []) {
        if (h.date >= sh.date) {
          h.cash = Math.round((h.cash ?? 0) + sh.amount)
          h.equity = Math.round((h.equity ?? 0) + sh.amount)
        }
        if (h.date === sh.date && typeof h.pnl === 'number') h.pnl = Math.round(h.pnl + sh.amount)
      }
    }
    st.rechecked = '2026-12-12'
    newStates[acct] = st
  }
  return { trades: out, states: newStates, report }
}

export function paperIndex(history = [], capital) {
  let prev = capital
  let v = 1
  return history.map(h => {
    const base = prev + (h.deposit || 0)
    v *= base > 0 ? h.equity / base : 1
    prev = h.equity
    return v
  })
}

/** 練習口座の成績のまとめ（全体と、デイトレ・スイング・低位株の別） */
/**
 * 練習口座の「もしも」の試算用（2026-11-21 本人と決定。練習口座の記録とは別に保存する）。
 * paperInputOf：その日の練習口座の入力から、5分足を除いた部分（場中の前提・買い候補・企業の行動・米国の下げ相場か）を取り出す。5分足は five-<日付>.json にある
 */
export function paperInputOf({ date, prevDate = null, stocks = {}, cands = [], buybacks = [], usBear = false }) {
  const ctx = {}
  for (const [code, s] of Object.entries(stocks)) {
    const { bars, ...rest } = s
    ctx[code] = rest
  }
  return { date, prevDate, cands, buybacks, usBear, ctx }
}

/** five（{date, bars: {code: [[分,始,高,安,終,出来高]...]}, paper: paperInputOf の結果}）から paperStep の入力を作り直す。paper が無ければ null */
export function paperInputFromFive(five) {
  const pin = five?.paper
  if (!pin?.date || !five?.bars) return null
  const stocks = {}
  for (const [code, c] of Object.entries(pin.ctx || {})) {
    const raw = five.bars[code]
    if (!raw?.length) continue
    stocks[code] = { ...c, bars: raw.map(([m, o, h, l, cl, v]) => ({ m, o, h, l, c: cl, v })) }
  }
  return { date: pin.date, stocks, cands: pin.cands || [], buybacks: pin.buybacks || [], usBear: !!pin.usBear }
}

/** 保存した日々の入力で、別の決まり（params）の練習口座を最初から動かし直す。inputs は日付順でなくてよい */
export function paperReplay(inputs, params = {}) {
  let st = paperNew(params)
  const all = []
  for (const inp of [...inputs].filter(Boolean).sort((a, b) => (a.date < b.date ? -1 : 1))) {
    const r = paperStep(st, inp)
    st = r.state
    all.push(...r.trades)
  }
  const open = st.positions.length
  return { params: st.params, summary: paperSummary(st, all), history: st.history, trades: all, open }
}

export function paperSummary(state, trades = []) {
  const p = state.params
  const last = state.history[state.history.length - 1]
  const by = {}
  for (const t of trades) {
    const g = (by[t.track] ||= { n: 0, win: 0, pnl: 0, sumPct: 0 })
    g.n++
    if (t.pnl > 0) g.win++
    g.pnl += t.pnl
    g.sumPct += t.pnlPct
  }
  const idx = paperIndex(state.history, p.capital)
  let peak = 1
  let maxDd = 0
  for (const v of idx) {
    peak = Math.max(peak, v)
    maxDd = Math.min(maxDd, (v / peak - 1) * 100)
  }
  const deposits = state.history.reduce((s, h) => s + (h.deposit || 0), 0)
  return {
    start: state.start, days: state.days.length, capital: p.capital, deposits, equity: last?.equity ?? p.capital,
    return_pct: round(((idx[idx.length - 1] ?? 1) - 1) * 100, 2), max_drawdown_pct: round(maxDd, 2),
    tracks: Object.fromEntries(Object.entries(by).map(([k, g]) => [k, { trades: g.n, win_rate_pct: round(g.win / g.n * 100, 0), pnl: g.pnl, avg_pct: round(g.sumPct / g.n, 2) }]))
  }
}

// 検証（本番の記録が少ないうちの目安）。場中は study_5m（2026-09〜11、20分遅れ込み、同じ時刻の全体比）、スイングは backtest（167銘柄 2017〜2026、R）
const MITE_REF = {
  day: {
    TAKE: '買い場（絞り込み後）：過去34日 4,310回で、大引けまで平均より+0.18%・勝率58%、翌日まで+0.28%。売り方は「場中の損切りの目安に逆指値、届かなければ大引けで売る（引成）」が一番バランスが良い（平均+0.12%、一番悪い回を−15%→−3.7%に抑える）。早く売ると上乗せが消える',
    RAW: '形は買い場だが条件外：過去34日では平均より+0.09%（絞り込み後の半分）',
    WAIT: '待つ：平均とほぼ同じ（+0.03%）',
    SKIP: '見送り：平均とほぼ同じか少し悪い（−0.02%）。急騰の追いかけ（前日比+8%以上）はその日の大引けまで−0.21%',
    LOW_STRONG_CLOSE: '低位株の強い引け（試し中）：15:00〜15:25に買い、翌日に利確+5%の指値と損切り−8%の逆指値、どちらも無ければ翌日13時に売る。1時間足3年で、ストップ高に張り付いて買えなかった日を除くと74回・平均+1.6%（前半+0.6%／後半+2.4%）・中央値+5.0%・勝率58%。低位株は値段の開きが大きく、手数料と開きを引くと上乗せはさらに小さい。株数は損切り−8%で /kau の損失上限に収める',
    RECLAIM_PM: '後場の VWAP 奪回：翌日まで持つと平均より+0.2%ほど',
    LOW: '低位株・荒い株：場中の買い場は使わない（場中の形はどれも効いていない、±0.1%）。夕方に買って翌日まで持つのも平均で不利（−0.44%）。使うのは「強い引け（前日比+20%以上・張り付きなし）」の目印だけ'
  }
}

/** 本番の記録（intraday_wide_stats の1組）を文章に */
function liveDay(stats, key) {
  const g = stats?.groups?.[key]
  if (!g?.n) return null
  const days = stats.days?.length || 0
  return `本番 ${days}日・${g.n}回：大引けまで平均より${g.sumExC / g.n >= 0 ? '+' : ''}${round(g.sumExC / g.n, 2)}%、翌日まで${g.sumExN / g.n >= 0 ? '+' : ''}${round(g.sumExN / g.n, 2)}%${days < 20 ? '（まだ日数が少ない）' : ''}`
}

/**
 * 今、場中の「買い場」や目印が出ている銘柄を、universe の全銘柄から探す（5分足は約15〜20分遅れ）。
 * 返り値: {date, time, scanned, take: [...], marks: [...]}。売買代金の大きい順
 */
export async function scanIntradayNow(list, { parallel = 8 } = {}) {
  const rows = []
  let errors = 0
  for (let i = 0; i < list.length; i += parallel) {
    await Promise.all(list.slice(i, i + parallel).map(async ({ code, name }) => {
      try {
        const [five, d] = await Promise.all([
          fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(code)}.T?range=5d&interval=5m`),
          fetchYahoo(`${code}.T`, '6mo')
        ])
        const days = splitFiveMin(five)
        const dates = Object.keys(days).sort()
        const today = dates[dates.length - 1]
        if (!today) return
        const daily = d.bars.filter(b => b.date < today)
        const v = intradayView(days[today], intradayContext(daily))
        if (!v) return
        const turnover = daily.slice(-20).reduce((sum, b) => sum + b.c * b.v, 0) / 20
        rows.push({ code, name, date: today, time: v.time, price: v.price, from_prev_pct: v.from_prev_pct, vwap: v.vwap, regime: v.regime, signal: v.signal, kind: v.kind, raw_take: v.raw_take, marks: v.marks, low_group: v.low_group, limit: v.limit, stop_intraday: v.stop_intraday, reasons: v.reasons, turnover: Math.round(turnover) })
      } catch {
        errors++
      }
    }))
  }
  const cnt = {}
  for (const r of rows) cnt[r.date] = (cnt[r.date] || 0) + 1
  const date = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0] || null
  const use = rows.filter(r => r.date === date).sort((a, b) => b.turnover - a.turnover)
  return {
    source: 'Yahoo Finance の5分足（約15〜20分遅れ）', date, time: use[0]?.time || null, scanned: use.length, errors,
    take: use.filter(r => r.signal === 'TAKE'),
    marks: use.filter(r => r.marks?.length && r.signal !== 'TAKE'),
    counts: { TAKE: use.filter(r => r.signal === 'TAKE').length, WAIT: use.filter(r => r.signal === 'WAIT').length, SKIP: use.filter(r => r.signal === 'SKIP').length }
  }
}

/**
 * 1銘柄について、デイトレ（場中）・スイング（日足）・少し長期（業績・位置）の3つの判定と、その合図の成績、買う前チェックをまとめる。
 * opt: price（今の値段。本人の画面の値段）、state（/kau と同じ）、stats {intraday_wide_stats, cands_stats, backtest}
 */
export async function miteReport(code, { price = null, state = null, stats = {}, long = null } = {}) {
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)
  let bench = []
  try {
    bench = (await fetchYahoo('1306.T')).bars
  } catch {
    bench = []
  }
  const [d, intra, ne, dl, fin] = await Promise.all([
    fetchYahoo(`${code}.T`),
    fetchIntraday([code], { live: ok(price) ? { [code]: price } : {} }).then(r => r.stocks[0]).catch(e => ({ error: e.message })),
    fetchNextEarnings(code, today),
    fetchDilution(code, today),
    long ? Promise.resolve(null) : fetchFinance(code).catch(() => null)
  ])
  // Yahoo の日足は、その日の終値が埋まるのが遅いことがある。5分足に今日（か最新の日）があり、日足に無ければ、5分足から1本作って足す
  let dailyBars = d.bars
  let builtFromFive = false
  const lastDaily = dailyBars[dailyBars.length - 1]?.date
  if (intra && !intra.error && intra.date && (!lastDaily || intra.date > lastDaily) && intra.bars?.length) {
    const b = intra.bars
    dailyBars = [...dailyBars, { date: intra.date, o: ok(intra.open) ? intra.open : b[0][1], h: Math.max(intra.day_high ?? -Infinity, ...b.map(x => x[2])), l: Math.min(intra.day_low ?? Infinity, ...b.map(x => x[3])), c: ok(price) ? price : intra.price, v: b.reduce((sum, x) => sum + (x[5] || 0), 0) }]
    builtFromFive = true
  }
  const pk = analyze(dailyBars, bench, { symbol: `TSE:${code}`, name: d.name, currency: d.currency, benchmark: 'TSE:1306' })
  const px = ok(price) ? price : (ok(intra?.price) ? intra.price : pk.candle.close)

  // デイトレ
  let day = null
  if (intra && !intra.error) {
    const marks = intra.marks || []
    const key = intra.signal === 'TAKE' ? 'TAKE' : intra.raw_take ? 'RAW' : intra.signal
    const verdict = intra.signal === 'TAKE' ? '買い場' : intra.signal === 'SKIP' ? '見送り' : '待つ'
    day = {
      verdict, time: intra.time, date: intra.date, price: intra.price, regime: intra.regime, vwap: intra.vwap, reasons: intra.reasons,
      signal: intra.signal, kind: intra.kind, from_prev_pct: intra.from_prev_pct, daily_trend: intra.daily_trend,
      limit: intra.limit, stop: intra.stop_intraday, marks, low_group: intra.low_group,
      supports: intra.supports, resistances: intra.resistances,
      record: [MITE_REF.day[key], liveDay(stats.intraday_wide_stats, intra.signal === 'TAKE' ? 'TAKE' : intra.raw_take ? 'TAKE_RAW' : intra.signal),
        ...marks.map(m => MITE_REF.day[m]), ...marks.map(m => liveDay(stats.intraday_wide_stats, m)),
        intra.low_group ? MITE_REF.day.LOW : null].filter(Boolean),
      bars: intra.bars
    }
  } else day = { verdict: '確認できず', reasons: [intra?.error || '5分足を取れず'] }

  // スイング
  const bc = pk.buy_candidate
  const WHY = { NO_SETUP: '買いの形が出ていない', TREND_DOWN: '下降トレンド', HIGH_VOLATILITY: '値動きが荒い地合い', OVERHEAT: '高値づかみ危険度が高い', WEEKLY_DOWN: '週足が下向き', GAP_TOO_BIG: '窓が大きすぎる', LOW_SCORE: '買いスコアが基準未満', UP_7DAYS: '7日続けて上げた（避ける形）', FAR_ABOVE_MA25: '25日線から+25%以上（避ける形）', LIMIT_UP_LIKE: '+15%以上の高値引け（避ける形）' }
  const swingVerdict = bc.pass ? '買い候補' : bc.why_not === 'NO_SETUP' ? '待つ（形なし）' : '見送り'
  const KIND = { GAP: '窓あけ', PULLBACK: '押し目', BREAKOUT: '高値抜け', MOMENTUM: '勢い', NONE: '—' }
  const bt = stats.backtest
  const liveSwing = stats.cands_stats?.by_kind?.[`通過・${bc.kind}`]
  const swing = {
    verdict: swingVerdict, kind: KIND[bc.kind] || bc.kind, why_not: bc.pass ? null : (WHY[bc.why_not] || bc.why_not),
    date: pk.date_jst, built_from_five: builtFromFive, close: pk.candle.close, buy_below: bc.pass ? tick(pk.candle.close * 1.02) : null,
    stop: bc.stop, target: bc.target, hold_days: bc.hold_days, exit_rule: bc.exit_rule,
    regime: pk.regime, score: pk.scores.long, overheat: pk.overheat.score, dev25: pk.trend.dev_fast_pct, htf: pk.trend.htf_bias,
    record: [
      bt?.by_kind?.[bc.kind] ? `検証（${bt.codes}銘柄・${bt.period}）：${KIND[bc.kind]}は ${bt.by_kind[bc.kind].closed}回で平均${bt.by_kind[bc.kind].avg_r}R・勝率${bt.by_kind[bc.kind].win_rate_pct}%（損切り幅の3倍が目標なので勝率は低め）` : null,
      bt?.any_day ? `比べる相手：どの日に買っても平均${bt.any_day.avg_r}R。合図の上乗せは小さい` : null,
      liveSwing?.count ? `本番（約1,150銘柄の毎晩の記録）：${liveSwing.count}回決着、平均${liveSwing.avg_r}R・勝率${liveSwing.win_rate_pct}%` : '本番の記録：まだ決着した回がない'
    ].filter(Boolean)
  }

  // 少し長期：業績（株探）と位置。検証（2025-11〜2026-11 の決算3,418回）では、業績の伸びで「買い時」は決まらなかったので、判定は出さず参考として示す
  let fundamentals = long
  if (!fundamentals && fin) {
    const m = earningsMomentum(fin.quarterly)
    const act = fin.annual.filter(a => !a.forecast)
    const fc = fin.annual.find(a => a.forecast)
    const lastA = act[act.length - 1]
    const grow = (a, b) => (ok(a) && ok(b) && b > 0 ? round((a / b - 1) * 100, 1) : null)
    let note = '業績の伸びと、その後60日の値動きには、はっきりした関係が見つかっていない（1年分の検証）'
    if (m && ok(m.op_yoy_pct) && m.op_yoy_pct >= 20 && ok(m.sales_yoy_pct) && m.sales_yoy_pct >= 10) note = '業績は強い。ただし検証では、強い決算のあと60日は平均より−3.8%（906回・前半後半とも悪い）。好業績は株価に織り込まれていることが多い'
    else if (m && !ok(m.op_yoy_pct) && ok(m.op) && m.op > 0) note = '前年は赤字で今は黒字（立ち直り）。検証では60日後に平均より+4%（459回）だが、後半の期間は±0で安定していない'
    fundamentals = {
      quarter: m ? { period: m.period, date: m.date, op_yoy_pct: m.op_yoy_pct, sales_yoy_pct: m.sales_yoy_pct, margin: m.margin, margin_prev: m.margin_prev, streak: m.streak } : null,
      forecast: fc && lastA ? { period: fc.period, op: fc.op, op_growth_pct: grow(fc.op, lastA.op), sales_growth_pct: grow(fc.sales, lastA.sales), date: fc.date } : null,
      note
    }
  }
  // 上場して1年たっていない株は、52週の高安と200日線が計算できないので、上場来の高安を使い、200日線は「確認できず」にする
  const shortHistory = dailyBars.length < 252
  const hiAll = Math.max(...dailyBars.map(b => b.h))
  const loAll = Math.min(...dailyBars.map(b => b.l))
  const lg = {
    short_history: shortHistory, since: shortHistory ? dailyBars[0].date : null,
    from_52w_high_pct: shortHistory ? round((pk.candle.close / hiAll - 1) * 100) : pk.range_52w.from_high_pct,
    from_52w_low_pct: shortHistory ? round((pk.candle.close / loAll - 1) * 100) : pk.range_52w.from_low_pct,
    ma200: ok(pk.trend.ma_slow) ? tick(pk.trend.ma_slow) : null, above_ma200: ok(pk.trend.ma_slow) ? pk.candle.close > pk.trend.ma_slow : null, ma200_slope: ok(pk.trend.ma_slow) ? pk.trend.slow_slope : null,
    weekly: pk.trend.htf_bias, next_earnings: ne?.date || null, earnings_estimated: !!ne?.estimated,
    dilution: dl, fundamentals: fundamentals || null,
    verdict: long?.verdict || '参考のみ（業績で買い時は決まらなかった）'
  }

  // 買う前チェック
  let kau = null
  if (state) {
    const correlations = []
    for (const pos of state.positions || []) {
      if (!pos.code || pos.code === code) continue
      try {
        correlations.push({ code: pos.code, name: pos.name, corr: returnCorrelation(dailyBars, (await fetchYahoo(`${pos.code}.T`)).bars) })
      } catch {
        correlations.push({ code: pos.code, name: pos.name, corr: null })
      }
    }
    const reaction = await fetchReaction(code, today)
    kau = preTradeCheck({ code, price: px, atr: pk.volatility.atr, regime: pk.regime, overheat: pk.overheat.score, today, earningsDate: ne?.date || null, earningsEstimated: ne?.estimated, dilution: dl, settings: state.settings, positions: state.positions, buysToday: state.buysToday, own: state.own, reaction, correlations })
  }
  const pc = v => (ok(v) ? `${v > 0 ? '+' : ''}${v}%` : '—')
  const fq = lg.fundamentals?.quarter
  const ff = lg.fundamentals?.forecast
  // 記録帳の mite に入れる形（name は日本語の銘柄名に置き換えて使う）
  const ledger = {
    code, date: today, price: px, live_price: ok(price),
    day_verdict: day.verdict, day_reason: (day.reasons || [])[0] || null,
    swing_verdict: swing.verdict, swing_kind: swing.kind, swing_why: swing.why_not ? `理由：${swing.why_not}` : null,
    swing_buy_below: swing.buy_below, swing_stop: swing.stop, swing_target: swing.target,
    long_verdict: '参考のみ',
    long_quarter: fq ? `直近の四半期（${fq.period}）：営業益 前年比${ok(fq.op_yoy_pct) ? pc(fq.op_yoy_pct) : '（前年が赤字）'}・売上 ${pc(fq.sales_yoy_pct)}` : null,
    long_forecast: ff ? `会社予想（${ff.period}）：営業益 ${pc(ff.op_growth_pct)}・売上 ${pc(ff.sales_growth_pct)}` : null,
    long_position: lg.short_history ? `上場来の高値から${pc(lg.from_52w_high_pct)}（${lg.since} 上場）` : `52週高値から${pc(lg.from_52w_high_pct)}・200日線の${lg.above_ma200 ? '上' : '下'}`,
    long_caution: lg.dilution && (lg.dilution.has_ms_1y || lg.dilution.third_party_1y?.length) ? '注意：株が増える資金調達あり' : null,
    kau_ok: kau ? kau.ok : null, kau_blocks: kau ? kau.blocks : [],
    kau_summary: kau && kau.ok ? (kau.shares_100_unit ? `${kau.shares_100_unit}株（${kau.cost_jpy.toLocaleString('ja-JP')}円）・損切り ${kau.stop}円・損失 約${kau.loss_if_stopped_jpy.toLocaleString('ja-JP')}円` : `100株は${kau.limited_by}を超える（かぶミニなら${kau.mini_shares_max}株）`) : null
  }
  return { code, name: d.name, price: px, live_price: ok(price), today, day, swing, long: lg, kau, ledger }
}

/**
 * 場中の判定（intraday コレクションの1件）の答え合わせ。判定したときの値段から、その日の大引けまでと翌営業日の大引けまでの騰落。
 * days: splitFiveMin の結果。翌営業日の足があれば final: true
 */
export function intradayOutcome(rec, days) {
  const dates = Object.keys(days || {}).sort()
  const i = dates.indexOf(rec.date)
  if (i < 0 || !ok(rec.price) || rec.price <= 0) return null
  const day = days[rec.date]
  const close = day[day.length - 1].c
  const out = { rClose: round((close / rec.price - 1) * 100, 2), final: false }
  if (i + 1 < dates.length) {
    const nd = days[dates[i + 1]]
    out.rNext = round((nd[nd.length - 1].c / rec.price - 1) * 100, 2)
    out.final = true
  }
  return out
}

/** 答えが出た判定を、合図（TAKE・WAIT・SKIP）ごとの成績に足す */
export function mergeIntradayStats(prev, done) {
  const st = prev ? JSON.parse(JSON.stringify(prev)) : {}
  for (const r of done) {
    if (!ok(r.rClose)) continue
    const k = r.signal || 'WAIT'
    const c = (st[k] ||= { n: 0, sumClose: 0, sumNext: 0, nNext: 0, winClose: 0 })
    c.n++
    c.sumClose += r.rClose
    if (r.rClose > 0) c.winClose++
    if (ok(r.rNext)) {
      c.sumNext += r.rNext
      c.nNext++
    }
  }
  return st
}

/** intraday コレクションのまだ final でない判定に答えを付ける。{updates, stats} */
export async function intradayResult(records, prevStats = null) {
  const updates = []
  const byCode = new Map()
  for (const r of records) if (!r.final) (byCode.get(r.code) || byCode.set(r.code, []).get(r.code)).push(r)
  for (const [code, recs] of byCode) {
    let days = {}
    // ふつうは直近5日。数え漏れて古くなった記録があれば、Yahoo の5分足が残っている60日前まで見る
    const oldest = Math.min(...recs.map(r => Date.parse(r.date)).filter(Number.isFinite))
    const range = Date.now() - oldest > 4 * 86400000 ? '60d' : '5d'
    try {
      days = splitFiveMin(await fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(code)}.T?range=${range}&interval=5m`))
    } catch {
      continue
    }
    for (const r of recs) {
      const o = intradayOutcome(r, days)
      if (o) updates.push({ id: r.id, ...o })
    }
  }
  const done = updates.filter(u => u.final).map(u => ({ ...records.find(r => r.id === u.id), ...u }))
  return { updates, stats: mergeIntradayStats(prevStats, done) }
}

/**
 * 買う前チェック。決めたルールに照らして、買ってよい株数と、止める理由・注意を出す。
 * 止める理由（blocks）が1つでもあれば ok は false。
 * @param {object} a code, price（買う値段）, atr（1日の値幅の目安・円）, regime, overheat, today（YYYY-MM-DD）, earningsDate,
 *   settings {capital, cash, riskPct, maxPosPct, maxPositions, maxOpenRiskMult（あれば銘柄数の代わりに損の合計で上限）, dayTradeMax},
 *   positions [{code, name, entry, last, qty, stop, style}]（保有中。style が day は持ち越さないので上限に数えない）, buysToday（今日すでに買った回数）
 */
export function preTradeCheck(a) {
  const st = a.settings || {}
  const blocks = []
  const warnings = []
  const price = a.price
  const stop = ok(a.atr) && ok(price) ? tick(Math.max(1, price - 2 * a.atr)) : null
  const riskPerShare = ok(stop) ? price - stop : null
  const brake = ddBrake(st)
  if (brake.on) warnings.push(brake.note)
  const lossLimit = ok(st.capital) && ok(st.riskPct) ? Math.floor(st.capital * st.riskPct / 100 * brake.mult) : null
  const posLimit = ok(st.capital) && ok(st.maxPosPct) ? Math.floor(st.capital * st.maxPosPct / 100 * brake.mult) : null
  const caps = []
  if (ok(lossLimit) && riskPerShare > 0) caps.push(['損失の上限', Math.floor(lossLimit / riskPerShare)])
  if (ok(posLimit) && price > 0) caps.push(['1銘柄の上限', Math.floor(posLimit / price)])
  if (ok(st.cash) && price > 0) caps.push(['現金', Math.floor(st.cash / price)])
  caps.sort((x, y) => x[1] - y[1])

  const dds = drawdownStop(st)
  if (dds.stop) blocks.push(`資金の下げの歯止め：資金が一番高いときから ${dds.dd_pct}%（${dds.limit}%以上下げたら新しい買いを止めて見直す。11/21決定）`)
  const held = (a.positions || []).find(x => x.code === a.code)
  if (held) {
    const cur = ok(held.last) ? held.last : price
    if (ok(held.entry) && cur < held.entry) blocks.push(`買い増し禁止：${held.name || a.code} はすでに ${held.qty}株 持っていて、含み損（買値 ${held.entry}円 → 今 ${cur}円）。下がっている株は買い足さない`)
    else warnings.push(`${held.name || a.code} はすでに ${held.qty}株 持っている。買い足すと1銘柄の上限を超えないか確認`)
    if (ok(posLimit) && ok(held.qty) && cur * held.qty >= posLimit) blocks.push(`1銘柄の上限：すでに ${Math.round(cur * held.qty).toLocaleString('ja-JP')}円 分を持っていて、上限 ${posLimit.toLocaleString('ja-JP')}円 に達している`)
  }
  if (ok(a.buysToday) && ok(st.dayTradeMax) && a.buysToday >= st.dayTradeMax) blocks.push(`1日の回数の上限：今日はすでに ${a.buysToday}回 買っている（上限 ${st.dayTradeMax}回）。今日は終わり`)
  // 持ち越す保有の数・損の合計（デイトレ＝style が day の保有は、その日のうちに売るので数えない）
  const carry = (a.positions || []).filter(x => x.style !== 'day')
  if (ok(st.maxOpenRiskMult) && ok(lossLimit)) {
    // 銘柄数ではなく「持っている株が全部損切りに当たったときの損の合計」で上限を決める（2026-11-19 本人と決定）
    const openRisk = carry.reduce((sum, x) => {
      // 2026-11-24 本人と決定：「買値から損切りまで」で数える（損切りを買値より上に上げた株は0。10年の口座全体の検証で3つの期間とも年率が上がった）
      const base = ok(x.entry) ? x.entry : x.last
      if (!ok(x.stop) || !ok(base) || !ok(x.qty)) return sum + lossLimit // 損切りが無い保有は、上限いっぱいの損とみる
      return sum + Math.max(0, base - x.stop) * x.qty
    }, 0)
    const budget = lossLimit * st.maxOpenRiskMult
    const room = Math.max(0, budget - openRisk)
    if (riskPerShare > 0) {
      caps.push(['損の合計の上限', Math.floor(room / riskPerShare)])
      caps.sort((x, y) => x[1] - y[1])
    }
    a.openRisk = { open: Math.round(openRisk), budget, room: Math.round(room) }
  } else if (!held && ok(st.maxPositions) && carry.length >= st.maxPositions) blocks.push(`銘柄数の上限：すでに ${carry.length}銘柄 持っている（上限 ${st.maxPositions}。デイトレの保有は数えない）`)
  const maxShares2 = caps.length ? caps[0][1] : null
  const lots2 = ok(maxShares2) ? Math.floor(maxShares2 / 100) * 100 : null
  if (ok(maxShares2) && maxShares2 < 1) blocks.push(caps[0][0] === '損の合計の上限' ? `損の合計の上限：持っている株が全部損切りに当たると約${a.openRisk.open.toLocaleString('ja-JP')}円の損で、上限 ${a.openRisk.budget.toLocaleString('ja-JP')}円（1回の損の上限×${st.maxOpenRiskMult}）に残りがない` : `買える株数が0：${caps[0][0]}が足りない`)
  else if (lots2 === 0) warnings.push(`100株では${caps[0][0]}を超える。1株単位（かぶミニ）なら ${maxShares2}株 まで`)

  for (const c of a.correlations || []) {
    if (!ok(c.corr) || c.code === a.code) continue
    if (c.corr >= 0.7) warnings.push(`一緒に動きすぎ：保有中の ${c.name || c.code} と値動きの相関が ${c.corr}（直近60日）。実質的に同じ株を買い増すのに近く、悪い日は両方同時に損切りになりやすい`)
    else if (c.corr >= 0.5) warnings.push(`やや一緒に動く：保有中の ${c.name || c.code} との相関 ${c.corr}（直近60日）`)
  }
  const atrPct = ok(a.atr) && price > 0 ? round(a.atr / price * 100, 1) : null
  if (ok(atrPct) && atrPct >= 8) warnings.push(`値動きがとても荒い：1日に約${atrPct}%動く株。損切りが遠くなり、買える株数が少なくなる`)
  if (ok(price) && price < 100) warnings.push('株価100円未満：1円の動きが1%以上になる')
  if (a.regime === 'TREND_DOWN') warnings.push('下降トレンド中（ルールでは新しく買わない地合い）')
  if (a.regime === 'HIGH_VOLATILITY') warnings.push('値動きが荒い地合い（ルールでは新しく買わない地合い）')
  if (ok(a.overheat) && a.overheat >= 60) warnings.push(`高値づかみ危険度が${a.overheat}（60以上は見送りの基準）`)
  if (a.earningsDate && a.today) {
    const n = businessDaysBetween(a.today, a.earningsDate)
    const est = a.earningsEstimated ? '（去年の発表日からの見込み）' : ''
    // 2026-11-21 本人と決定：悪いのは「買う日がちょうど決算の反応の日」だけ（10年で −0.06〜−0.14R）。買って2〜4日目に決算が来る候補はほかと同じか良かった
    if (n === 0) blocks.push(`決算の日：決算発表予定日が今日 ${a.earningsDate}${est}。場中の発表なら今日が反応の日で、買う日が反応の日の候補は10年の検証で平均マイナス。今日は新しく買わない`)
    else if (n >= 1 && n <= 3) warnings.push(`決算が近い：${a.earningsDate}${est}（${n}営業日後）。買ってよい（10年の検証で、買って2〜4日目に決算が来るスイングはほかと同じか良かった）。ただし${n === 1 ? '明日の場中の発表なら明日が反応の日。' : ''}決算の日に大きく動き、損切りを飛び越えることがある`)
    else if (a.earningsEstimated && n > 3 && n <= 8) warnings.push(`決算が近いかもしれない：見込みは ${a.earningsDate}（${n}営業日後）。正式な日付を確認を`)
  } else if (!a.earningsDate) warnings.push('決算発表予定日は確認できず。自分で確認を')
  // 12/25 本人と決定：前の営業日の15時以降か今日に決算短信が出ていたら、今日が反応の日（予定日だけでは、発表の次の日を止められなかった）。a.own が false（決まりの候補。★決算増配など）なら見ない
  if (a.reaction?.error) warnings.push(`決算の反応の日かを確認できず（${a.reaction.error}）。前の日の15時以降に決算が出ていないか確認を`)
  else if (a.reaction?.date && a.own !== false && !blocks.some(b => b.startsWith('決算の日'))) blocks.push(`決算の反応の日：${a.reaction.date} ${a.reaction.time} に「${a.reaction.title}」が出た。買う日が反応の日の候補は10年の検証で平均マイナス。今日は新しく買わない（11/21決定）`)
  const dl = a.dilution
  if (dl && (dl.has_ms_1y || dl.third_party_1y?.length)) {
    if (dl.recent_heavy?.length || dl.recent_done?.length) {
      const ev = [...(dl.recent_heavy || []).map(d => `${d} 大量行使`), ...(dl.recent_done || []).map(d => `${d} 行使完了`)].join('、')
      warnings.push(`株が増える資金調達（強い注意）：直近30日に新株予約権の行使が出ている（${ev}）。上がったところで新しい株が市場に売られた形で、急騰のあとはそのまま崩れやすい`)
    } else if (dl.active) warnings.push(`株が増える資金調達：行使価額修正条項付の新株予約権（MSワラント）などが残っている（最新 ${dl.latest?.date}）。株価が上がるほど新しい株が売られ、上値が重くなりやすい`)
    else if (dl.has_ms_1y) warnings.push(`株が増える資金調達：直近1年に MSワラントなどの開示あり（最新 ${dl.latest?.date}、行使は完了）。また出す会社か確認を`)
    if (dl.third_party_1y?.length) warnings.push(`第三者割当の新株発行：直近1年に ${dl.third_party_1y.join('、')}`)
    if (dl.series_5y >= 2) warnings.push(`MSワラントなどを5年で ${dl.series_5y}回 出している会社。資金が足りなくなるたびに株を増やす傾向`)
  } else if (dl === null) warnings.push('株が増える資金調達（MSワラント等）は確認できず')
  // 継続企業の前提（11/26〜）：会社が続くかどうかに注意が要る状態。上がったところで株を増やす資金調達が出やすい
  if (dl?.going_concern?.status === 'note') warnings.push(`継続企業の前提に注意（${dl.going_concern.date}「${dl.going_concern.title}」）：会社が続くかに注意が要る状態。急騰のあとに増資が出て崩れやすい`)

  const shares = lots2 || 0
  return {
    ok: blocks.length === 0,
    blocks,
    warnings,
    price,
    stop,
    stop_basis: '買う値段 − 1日の値幅の目安（ATR）× 2',
    loss_limit_jpy: lossLimit,
    position_limit_jpy: posLimit,
    limited_by: caps.length ? caps[0][0] : null,
    open_risk: a.openRisk || null,
    shares_100_unit: shares,
    cost_jpy: shares ? Math.round(shares * price) : 0,
    loss_if_stopped_jpy: shares && riskPerShare ? Math.round(shares * riskPerShare) : 0,
    mini_shares_max: ok(maxShares2) ? Math.max(0, maxShares2) : null,
    target_3r: ok(riskPerShare) ? tick(price + 3 * riskPerShare) : null,
    daily_range_pct: atrPct,
    correlations: (a.correlations || []).filter(c => c.code !== a.code),
    earnings_date: a.earningsDate || null,
    earnings_estimated: !!a.earningsEstimated,
    dilution: a.dilution ?? null
  }
}

/** 指定した銘柄の PTS と、PTS ランキング（上昇・下落の上位）を取る */
export async function fetchPts(codes, { ranking = true, pages = 2 } = {}) {
  const stocks = []
  for (const code of codes) {
    try {
      stocks.push({ code, ...parseKabutanStock(await fetchText(`https://kabutan.jp/stock/?code=${encodeURIComponent(code)}`)) })
    } catch (e) {
      stocks.push({ code, error: e.message })
    }
    await sleep(400)
  }
  const out = { source: '株探（株価は15分以上遅れ）', fetched_at: new Date().toISOString().slice(0, 19) + 'Z', stocks }
  if (ranking) {
    out.ranking = {}
    for (const [key, path] of [['up', 'pts_night_price_increase'], ['down', 'pts_night_price_decrease']]) {
      const all = { rows: [] }
      try {
        for (let pg = 1; pg <= pages; pg++) {
          const r = parseKabutanRanking(await fetchText(`https://kabutan.jp/warning/${path}?market=0&capitalization=-1&dispmode=normal&stc=&stm=0&page=${pg}`))
          Object.assign(all, { date: r.date, as_of: r.as_of, base: r.base })
          all.rows.push(...r.rows)
          await sleep(400)
        }
      } catch (e) {
        all.error = e.message
      }
      out.ranking[key] = all
    }
  }
  return out
}

/** Yahoo Finance から日足を取る。range は 3y（既定）や 10y など */
/**
 * 売買の通知表（12/22）。売り終わった1件を、もうけではなく「買い方・売り方が今の決まりどおりか」で採点する。
 * bars はその銘柄の日足。夜の PTS で買った記録の date は「買った夜の日付」と「次の営業日」の両方があるので、売った日と比べて決める
 * 返り値：buy・sell は ok / ng / none（決まりなし・確認できず）。plan＝決まりどおりだった場合の損益（上限より上の買いは「買わない」＝0円）。スイングは null
 */
export function tradeCard(t, bars) {
  const out = { id: t.id, code: t.code, name: t.name, date: t.date, exitDate: t.exitDate, style: t.style, rule: t.rule === 'no' ? 'no' : 'yes', pnl: Math.round((t.exit - t.entry) * t.qty), buy: 'none', sell: 'none', plan: null }
  const text = String(t.reason || '')
  const buyText = t.fills ? String(t.fills).split(/売り/)[0] : `${text} ${t.note || ''}`
  out.night = /PTS|夜間|夜/.test(buyText)
  const at = bars.findIndex(b => b.date >= t.date)
  if (at < 1 || !(t.entry > 0) || !(t.exit > 0) || !(t.qty > 0)) return out
  const bunbai = /立会外分売/.test(text)
  // refI＝上限の元になる終値の日、sellI＝1日勝負の売る日
  const evening = out.night && t.exitDate > t.date
  const refI = evening && bars[at].date === t.date ? at : at - 1
  const sellI = refI + 1
  const ref = bars[refI].c
  const up = (t.entry / ref - 1) * 100
  if (Math.abs(up) < 50) out.up_pct = round(up, 1)
  const rule = out.rule === 'yes'
  const mult = t.style === 'swing' || bunbai ? null : !rule ? (out.night ? 1.04 : null) : /★決算増配/.test(text) ? 1.1 : /小さめの会社/.test(text) ? 1.08 : /自社株買い/.test(text) ? 1.04 : /増配|配当|受注|上方修正|分割/.test(text) ? 1.02 : null
  if (mult && out.up_pct !== undefined) {
    out.limit = tickFloor(ref * mult)
    out.buy = t.entry <= out.limit + 0.05 ? 'ok' : 'ng'
  }
  if (t.style === 'swing') {
    if (ok(t.stop) && t.exit <= t.stop * 1.01) out.sell = 'ok'
    else if (ok(t.target) && t.exit >= t.target * 0.995) out.sell = 'ok'
    else if (t.holdUntil && t.exitDate >= t.holdUntil) out.sell = 'ok'
    else if (ok(t.stop) || ok(t.target)) out.sell = 'ng'
    return out
  }
  const day = bars[sellI]
  // 株式分割（5営業日持つ）と、昼に買って次の日に持ち越した分は、売り方の決まりをここでは決められない
  if (/分割/.test(text) || !day || (!evening && t.exitDate !== day.date)) return out
  out.planDate = day.date
  out.planClose = day.c
  out.sell = t.exitDate === day.date && Math.abs(t.exit / day.c - 1) < 0.001 ? 'ok' : 'ng'
  out.sell_diff = Math.round((t.exit - day.c) * t.qty)
  out.plan = out.buy === 'ng' ? 0 : Math.round((day.c - t.entry) * t.qty)
  return out
}

/**
 * 買った時の印（12/31）。記録帳の「自動で探したクセ」が使う。from_open＝その日の寄りから何%の所で買ったか（日中に買った分だけ）、
 * oku＝買う前の日までの20日の売買代金の平均（億円）。読めないものは入れない
 */
export function buyMark(t, bars) {
  const out = {}
  const at = bars.findIndex(b => b.date >= t.date)
  if (at < 0 || !(t.entry > 0)) return out
  const text = t.fills ? String(t.fills).split(/売り/)[0] : `${t.reason || ''} ${t.note || ''}`
  const b = bars[at]
  if (b.date === t.date && b.o > 0 && !/PTS|夜/.test(text) && t.entry >= b.l * 0.998 && t.entry <= b.h * 1.002) out.from_open = round((t.entry / b.o - 1) * 100, 1)
  const past = bars.slice(Math.max(0, at - 20), at)
  if (past.length === 20) out.oku = round(past.reduce((a, x) => a + x.c * x.v, 0) / 20 / 1e8, 2)
  return out
}

export async function fetchYahoo(ticker, range = '3y') {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=${range}&interval=1d`
  try {
    return parseYahoo(await fetchJson(url))
  } catch (e) {
    throw new Error(`${ticker}: 株価を取得できませんでした（${e.message}）`)
  }
}

async function main() {
  // プロキシ経由の環境（Claude Code のクラウド環境など）では、Node の fetch は
  // NODE_USE_ENV_PROXY=1 がないとプロキシを使わない。設定して自分を起動し直す。
  if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
    const r = spawnSync(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, NODE_USE_ENV_PROXY: '1', NODE_NO_WARNINGS: '1' } })
    process.exit(r.status ?? 1)
  }
  const args = process.argv.slice(2)
  const save = !args.includes('--no-save')
  // --paper-recheck 入力.json：{trades: [paper_trades の data], states: {base: settings/paper, aggr: …}} を日足で数え直し、{trades, states, report} を出す（12/12）
  if (args.includes('--paper-recheck')) {
    const inp = JSON.parse(readFileSync(args[args.indexOf('--paper-recheck') + 1], 'utf8'))
    const codes = [...new Set([...(inp.trades || []).map(t => t.code), ...Object.values(inp.states || {}).flatMap(s => (s?.positions || []).map(x => x.code))])]
    const daily = {}
    for (const c of codes) {
      try { daily[c] = (await fetchYahoo(`${c}.T`, '6mo')).bars } catch { daily[c] = [] }
    }
    const r = paperRecheck(inp.trades || [], inp.states || {}, c => daily[c])
    console.log(JSON.stringify(r))
    return
  }
  const evalAt = args.indexOf('--evaluate')
  if (evalAt >= 0) return evaluateFile(args[evalAt + 1])
  if (args.includes('--ipo') && !args.includes('--order-plan')) {
    try { console.log(JSON.stringify({ source: '楽天証券 IPO（現在取扱中）', ...parseRakutenIpo(await fetchText('https://www.rakuten-sec.co.jp/web/domestic/ipo/')) }, null, 2)) } catch (e) { console.log(JSON.stringify({ error: e.message })) }
    return
  }
  if (args.includes('--bunbai') && !args.includes('--order-plan')) {
    // 立会外分売：楽天の申込受付中と今後の予定（毎晩の記録用。買う決まりではない）
    console.log(JSON.stringify(await fetchBunbai(), null, 2))
    return
  }
  if (args.includes('--expect-check')) {
    // --expect-check nextday_stats.json cands_stats.json（記録帳の settings の data）
    const i = args.indexOf('--expect-check')
    const rd = f => { try { const j = JSON.parse(readFileSync(f, 'utf-8')); return j?.data ?? j } catch { return null } }
    console.log(JSON.stringify({ note: '範囲＝10年の検証の平均 ± 1.96×ばらつき÷√件数。外れていても1回で決めず、続くかを見る', rows: expectCheck(rd(args[i + 1]), rd(args[i + 2])) }, null, 2))
    return
  }
  if (args.includes('--order-plan')) {
    // --order-plan --cash cash.json --trades <trades のフォルダ> --settings main.json --events bb.json --scan scanw.json [--today YYYY-MM-DD]（上位20のスイング候補の決算日はここで取る）
    const get = k => (args.indexOf(k) >= 0 ? args[args.indexOf(k) + 1] : null)
    const rd = f => { try { return f ? JSON.parse(readFileSync(f, 'utf-8')) : null } catch { return null } }
    const dataOf = x => x?.data ?? x
    const tdir = get('--trades')
    const trades = tdir ? readdirSync(tdir).filter(f => f.endsWith('.json') && !f.startsWith('.')).map(f => { const j = rd(`${tdir}/${f}`); return j ? { id: j.id || f.replace(/\.json$/, ''), ...dataOf(j) } : null }).filter(Boolean) : []
    const today = get('--today') || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)
    const cn = rd(get('--cash'))
    if (!cn) { console.error('--cash（--cash-now の出力）が要ります'); process.exit(1) }
    const bb = rd(get('--events'))
    const scan = rd(get('--scan'))
    const earnings = {}
    const errs = []
    if (scan?.rows) {
      // 決算が近い候補を先に買う決まり（swingEarnFirst）があるときは、決算日を調べる候補を40まで広げる
      const st0 = dataOf(rd(get('--settings'))) || {}
      const top = scan.rows.filter(r => r.pass && r.date === today).sort((a, b) => (a.kind === 'GAP' ? 0 : 1) - (b.kind === 'GAP' ? 0 : 1) || (b.score ?? 0) - (a.score ?? 0)).slice(0, Array.isArray(st0.swingEarnFirst) ? 40 : 20)
      for (const r of top) {
        try { earnings[r.code] = await fetchNextEarnings(r.code) } catch (e) { errs.push(`${r.code} の決算日を確認できず`) }
        await sleep(300)
      }
    }
    // 12/20：SOX の20日の騰落（夜の時点で分かる最後の終値）
    let sox = null
    try {
      const j = JSON.parse(await fetchText(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent('^SOX')}?range=3mo&interval=1d`))
      const r = j.chart.result[0]
      const bars = r.timestamp.map((t, i) => ({ date: new Date((t - 5 * 3600) * 1000).toISOString().slice(0, 10), c: r.indicators.quote[0].close[i] }))
      sox = sox20(bars.filter(x => x.date < today))
    } catch (e) {
      errs.push('SOX の20日を確認できず（×1.5 は使わない）')
    }
    const plan = orderPlan({ cash: cn, settings: dataOf(rd(get('--settings'))) || {}, trades, events: bb?.rows || [], scan, earnings, today, bunbai: rd(get('--bunbai')), sox })
    // 12/25：企業の行動の取得に失敗した夜に「注文なし」と見えないようにする
    if (!bb?.rows || bb.error) errs.push(`企業の行動を確認できず（${bb?.error || '--events が無い'}）。注文が無いのではなく、分からない`)
    if (!bb?.rows || bb.error) plan.swing_note = ['企業の行動を確認できなかった夜。注文が無いのではなく、分からない。今夜の開示を自分でも見る', plan.swing_note].filter(Boolean).join('。')
    plan.errors = errs
    console.log(JSON.stringify(plan, null, 2))
    return
  }
  if (args.includes('--next-earnings')) {
    const codes = args.filter(a => isTseCode(a.toUpperCase())).map(a => a.toUpperCase())
    const out = []
    for (const c of codes) {
      out.push({ code: c, ...(await fetchNextEarnings(c)) })
      await sleep(300)
    }
    console.log(JSON.stringify(out, null, 2))
    return
  }
  if (args.includes('--matsui')) {
    const kind = args[args.indexOf('--matsui') + 1]
    console.log(JSON.stringify(await fetchMatsuiRanking(kind && !kind.startsWith('--') ? kind : undefined), null, 2))
    return
  }
  if (args.includes('--tdnet')) {
    const rest = args.slice(args.indexOf('--tdnet') + 1).filter(a => !a.startsWith('--'))
    const date = rest.find(a => /^\d{8}$/.test(a))
    const codes = rest.filter(a => isTseCode(a.toUpperCase())).map(a => a.toUpperCase())
    console.log(JSON.stringify(await fetchTdnet(date, { codes }), null, 2))
    return
  }
  if (args.includes('--world')) {
    // --world [YYYY-MM-DD]：その日の朝に分かっている海外の動きと目安（省略で今日）
    const d = args[args.indexOf('--world') + 1]
    const wb = worldBrief(await fetchWorld(), /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d : undefined)
    // 日経平均先物（CME・円建て）の今の値と、日経平均の最後の終値との差（日付を指定したときは今の値なので付けない）
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) wb.nkFut = await fetchNikkeiFut()
    // 11/25：データが古いとき（米国の最後の日が3営業日以上前）は stale を立てる。夜の点検はそのとき「海外の動きは確認できず」と書く
    wb.stale = wb.asOf && wb.date && businessDaysBetween(wb.asOf, wb.date) > 2 ? `海外のデータが ${wb.asOf} の分で古い` : null
    console.log(JSON.stringify(wb, null, 2))
    return
  }
  if (args.includes('--tanshin')) {
    // --tanshin <YYYYMMDD> [コード...]：その日の決算短信（訂正を除く）を全部読んで要点を出す。--tanshin <PDFのURL...> なら、その PDF だけ
    const rest = args.slice(args.indexOf('--tanshin') + 1).filter(a => !a.startsWith('--'))
    const urls = rest.filter(a => /^https:\/\/www\.release\.tdnet\.info\//.test(a))
    if (urls.length) {
      console.log(JSON.stringify(urls.map(fetchTanshin), null, 2))
      return
    }
    const date = rest.find(a => /^\d{8}$/.test(a))
    const codes = rest.filter(a => isTseCode(a.toUpperCase())).map(a => a.toUpperCase())
    const td = await fetchTdnet(date, { codes })
    if (td.error) {
      console.log(JSON.stringify({ date: td.date, error: td.error }))
      return
    }
    const rows = []
    for (const x of td.rows.filter(x => x.pdf && /決算短信/.test(x.title) && !/訂正/.test(x.title))) {
      rows.push({ code: x.code, name: x.name, time: x.time, title: x.title, ...fetchTanshin(x.pdf) })
      await sleep(300)
    }
    console.log(JSON.stringify({ date: td.date, count: rows.length, rows }, null, 2))
    return
  }
  if (args.includes('--scan-wide')) {
    const file = args[args.indexOf('--scan-wide') + 1]
    console.log(JSON.stringify(await scanCandidates(JSON.parse(readFileSync(file, 'utf-8'))), null, 2))
    return
  }
  if (args.includes('--health')) {
    // --health <ArtifactData の out_dir> [--today YYYY-MM-DD]：仕組みの自己点検。out_dir の下に settings・trades・considered・intraday・alerts・pts_watch・debates のフォルダ
    const dir = args[args.indexOf('--health') + 1]
    const read = col => {
      let names
      try { names = readdirSync(`${dir}/${col}`) } catch { return null }
      return names.filter(n => n.endsWith('.json') && !n.startsWith('.')).map(n => ({ ...JSON.parse(readFileSync(`${dir}/${col}/${n}`, 'utf-8')), id: n.replace(/\.json$/, '') }))
    }
    const st = read('settings')
    const trades = read('trades')
    if (!st || !trades) { console.log(JSON.stringify({ error: 'settings か trades のフォルダが無い' })); return }
    const today = args.includes('--today') ? args[args.indexOf('--today') + 1] : new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)
    const db = { settings: Object.fromEntries(st.map(d => [d.id, d])), trades }
    const missing = []
    for (const c of ['considered', 'intraday', 'alerts', 'pts_watch', 'debates']) { const r = read(c); if (r) db[c] = r; else missing.push(c) }
    console.log(JSON.stringify({ ...healthCheck(db, today), not_read: missing }, null, 2))
    return
  }
  if (args.includes('--trade-cards')) {
    // --trade-cards <trades のフォルダ> [--from YYYY-MM-DD]：売り終わった売買の通知表。放置の保有がある銘柄は除く
    const p = args[args.indexOf('--trade-cards') + 1]
    const from = args.includes('--from') ? args[args.indexOf('--from') + 1] : '2026-11-24'
    const all = readdirSync(p).filter(n => n.endsWith('.json') && !n.startsWith('.')).map(n => ({ ...JSON.parse(readFileSync(`${p}/${n}`, 'utf-8')), id: n.replace(/\.json$/, '') }))
    const frozen = new Set(all.filter(t => t.frozen).map(t => t.code))
    const list = all.filter(t => t.status === 'closed' && t.date >= from && !frozen.has(t.code)).sort((a, b) => (a.exitDate < b.exitDate ? 1 : -1))
    const rows = []
    const errors = []
    const cache = {}
    const done = all.filter(t => t.status === 'closed' && t.date)
    await Promise.all([...new Set(done.map(t => t.code))].map(async c => {
      try { cache[c] = (await fetchYahoo(`${c}.T`, '6mo')).bars } catch { errors.push(c) }
    }))
    for (const t of list) if (cache[t.code]) rows.push(tradeCard(t, cache[t.code]))
    // marks＝全部の売り終わった売買（放置の銘柄も入れる）の、買った時の印。「コード|買った日」ごと（同じ日に何回も買ったら最初の1つ）
    const marks = {}
    for (const t of done) if (cache[t.code] && !marks[`${t.code}|${t.date}`]) marks[`${t.code}|${t.date}`] = buyMark(t, cache[t.code])
    console.log(JSON.stringify({ made_at: new Date().toISOString(), from, rows, marks, errors }, null, 1))
    return
  }
  if (args.includes('--cash-now')) {
    // --cash-now settings.json trades.json（trades は配列か、ArtifactData の out_dir のフォルダ）
    const i = args.indexOf('--cash-now')
    const st = JSON.parse(readFileSync(args[i + 1], 'utf-8'))
    const p = args[i + 2]
    const trades = statSync(p).isDirectory()
      ? readdirSync(p).filter(n => n.endsWith('.json') && !n.startsWith('.')).map(n => ({ ...JSON.parse(readFileSync(`${p}/${n}`, 'utf-8')), id: n.replace(/\.json$/, '') }))
      : JSON.parse(readFileSync(p, 'utf-8'))
    console.log(JSON.stringify(cashNow(st, trades), null, 2))
    return
  }
  if (args.includes('--paper-replay')) {
    // 「もしも」の試算：--paper-replay <five-*.json のあるフォルダ> [--params '{"riskPct":5}'] [--base 練習口座の状態.json（その params から始めて --params で上書き）]
    const i = args.indexOf('--paper-replay')
    const dir = args[i + 1]
    let params = {}
    const bi = args.indexOf('--base')
    if (bi >= 0) params = { ...(JSON.parse(readFileSync(args[bi + 1], 'utf-8')).params || {}) }
    const pi2 = args.indexOf('--params')
    if (pi2 >= 0) params = { ...params, ...JSON.parse(args[pi2 + 1]) }
    const inputs = []
    const missing = []
    for (const f of readdirSync(dir).filter(f => /^five-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort()) {
      const inp = paperInputFromFive(JSON.parse(readFileSync(`${dir}/${f}`, 'utf-8')))
      if (inp) inputs.push(inp)
      else missing.push(f.slice(5, 15))
    }
    const r = paperReplay(inputs, params)
    console.log(JSON.stringify({ days: inputs.map(x => x.date), missing, params: r.params, summary: r.summary, open: r.open, history: r.history, trades: r.trades }, null, 2))
    return
  }
  if (args.includes('--archive-doc')) {
    // --archive-doc <collection> <YYYY-MM-DD> 新しい記録.json [--existing 既にあるまとめ.json] > まとめ.json（{col, date, count, records}。archive に set する中身）
    const i = args.indexOf('--archive-doc')
    const col = args[i + 1]
    const date = args[i + 2]
    const read = (p) => {
      try {
        const x = JSON.parse(readFileSync(p, 'utf-8'))
        return Array.isArray(x) ? x : x.records || []
      } catch {
        return []
      }
    }
    const ei = args.indexOf('--existing')
    const records = archiveMerge(ei >= 0 ? read(args[ei + 1]) : [], read(args[i + 3]))
    if (records.some(r => !r.id)) {
      console.error('id の無い記録があります（各記録に doc_id を id として入れてください）')
      process.exit(1)
    }
    console.log(JSON.stringify({ col, date, count: records.length, records, updatedAt: new Date().toISOString() }))
    return
  }
  if (args.includes('--signals-report')) {
    // 本体：配列の JSON か、ArtifactData の out_dir（1件1ファイル。ファイル名が id）。--also：まとめた記録（archive の doc）のフォルダかファイル
    // db_query・db_list の as_file で残る .txt（1行に1件の {id, data, …}）も、そのまま読める（12/31）
    const walk = d => (statSync(d).isDirectory() ? readdirSync(d).filter(n => !n.startsWith('.')).flatMap(n => walk(`${d}/${n}`)) : /\.(json|txt)$/.test(d) ? [d] : [])
    const load = p => walk(p).flatMap((fp) => {
      if (fp.endsWith('.txt')) return parseDbLines(readFileSync(fp, 'utf-8')).flatMap(x => (Array.isArray(x.records) ? x.records : [x]))
      const x = JSON.parse(readFileSync(fp, 'utf-8'))
      return Array.isArray(x) ? x : Array.isArray(x.records) ? x.records : [{ ...x, id: x.id || fp.split('/').pop().replace(/\.json$/, '') }]
    })
    const all = load(args[args.indexOf('--signals-report') + 1])
    const ai = args.indexOf('--also')
    if (ai >= 0) for (const p of args.slice(ai + 1)) { if (p.startsWith('--')) break; all.push(...load(p)) }
    // --progress <--evaluate の出力>：持っている途中の候補の今の値段を、記録に書かずにここで重ねる（12/31。毎晩 約750件の書き込みで、後ろの手順が抜けたため）
    const pi = args.indexOf('--progress')
    if (pi >= 0) overlayProgress(all, JSON.parse(readFileSync(args[pi + 1], 'utf-8')))
    const seen = new Set()
    console.log(JSON.stringify(signalsReport(all.filter(r => !r.id || (seen.has(r.id) ? false : seen.add(r.id)))), null, 2))
    return
  }
  if (args.includes('--next-day-result')) {
    // 企業の行動・夜のPTSの答え合わせ：recs.json＝[{id, code, date, ref, ref2?, limit?, hold?, group, final?, counted?}]、--stats 累計.json
    const recs = JSON.parse(readFileSync(args[args.indexOf('--next-day-result') + 1], 'utf-8'))
    let prev = null
    const si = args.indexOf('--stats')
    if (si >= 0) {
      try {
        prev = JSON.parse(readFileSync(args[si + 1], 'utf-8'))
      } catch {
        prev = null
      }
    }
    let bench = []
    try {
      bench = (await fetchYahoo('1306.T', '6mo')).bars
    } catch {
      bench = []
    }
    const cache = {}
    const records = []
    for (const r of recs) {
      if (r.final) {
        records.push({ ...r, updated: false })
        continue
      }
      try {
        cache[r.code] ||= (await fetchYahoo(`${r.code}.T`, '6mo')).bars
        const o = nextDayOutcome(cache[r.code], r, bench)
        const ai = evAiScore(cache[r.code], r.date, r.group)
        records.push({ ...r, ...o, ...(ai !== null ? { ai } : {}), updated: true })
      } catch (e) {
        records.push({ id: r.id, error: e.message })
      }
    }
    const stats = mergeNextDay(prev, records.filter(r => r.updated))
    for (const r of records) if (r.updated && r.final) r.counted = true
    console.log(JSON.stringify({ records, stats }, null, 2))
    return
  }
  if (args.includes('--considered-result')) {
    const file = args[args.indexOf('--considered-result') + 1]
    const si = args.indexOf('--stats')
    let prev = null
    if (si >= 0) {
      try {
        prev = JSON.parse(readFileSync(args[si + 1], 'utf-8'))
      } catch {
        prev = null
      }
    }
    console.log(JSON.stringify(await consideredResult(JSON.parse(readFileSync(file, 'utf-8')), prev), null, 2))
    return
  }
  if (args.includes('--kessan-result')) {
    const file = args[args.indexOf('--kessan-result') + 1]
    const si = args.indexOf('--stats')
    let prev = null
    if (si >= 0) {
      try {
        prev = JSON.parse(readFileSync(args[si + 1], 'utf-8'))
      } catch {
        prev = null
      }
    }
    console.log(JSON.stringify(await kessanResult(JSON.parse(readFileSync(file, 'utf-8')), prev), null, 2))
    return
  }
  if (args.includes('--card')) {
    // --card <コード...> [--past past_events.json]：会社カード。[{code, ...}]。取れない会社は error
    const pf = args.includes('--past') ? JSON.parse(readFileSync(args[args.indexOf('--past') + 1], 'utf-8')) : null
    const res = []
    for (const code of args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--past').map(a => a.toUpperCase()).filter(isTseCode)) {
      try {
        const fin = await fetchText(`https://kabutan.jp/stock/finance?code=${code}`); await sleep(400)
        const main = await fetchText(`https://kabutan.jp/stock/?code=${code}`); await sleep(400)
        const c = companyCard(fin, main, pf?.rows?.[code], pf?.to)
        res.push(c.pbr === null && !c.profits.length ? { code, error: '株探の決算ページを読めなかった' } : { code, ...c })
      } catch (e) { res.push({ code, error: e.message }) }
    }
    console.log(JSON.stringify(res, null, 1))
    return
  }
  if (args.includes('--card-result')) {
    // --card-result cards.json（記録帳の cards：[{id, code, date, x20}]）：20営業日たった分だけ [{id, r20, x20, r20_to}]
    const list = JSON.parse(readFileSync(args[args.indexOf('--card-result') + 1], 'utf-8')).map(x => ({ ...(x.data || x), id: x.id }))
    const due = list.filter(x => x.date && !ok(x.x20) && Date.now() - Date.parse(x.date) > 27 * 864e5), res = []
    if (due.length) {
      const bench = (await fetchYahoo('1306.T', '1y')).bars
      for (const x of due) { try { const r = cardResult(x.date, (await fetchYahoo(`${x.code}.T`, '1y')).bars, bench); if (r) res.push({ id: x.id, ...r }) } catch (e) { res.push({ id: x.id, error: e.message }) } await sleep(300) }
    }
    console.log(JSON.stringify(res))
    return
  }
  if (args.includes('--kessan-cal')) {
    // 決算発表の予定（前の日の夜にまとめる）。日付を省くと次の営業日
    const d = args[args.indexOf('--kessan-cal') + 1]
    let ymd = /^\d{8}$/.test(d || '') ? d : null
    if (!ymd) ymd = nextTradingDate(new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)).replace(/-/g, '')
    console.log(JSON.stringify(await fetchKessanCal(ymd), null, 2))
    return
  }
  if (args.includes('--kessan-react')) {
    const d = args[args.indexOf('--kessan-react') + 1]
    console.log(JSON.stringify(await fetchKessanReact(/^\d{8}$/.test(d || '') ? d : undefined), null, 2))
    return
  }
  if (args.includes('--kessan')) {
    const d = args[args.indexOf('--kessan') + 1]
    console.log(JSON.stringify(await fetchKessan(/^\d{8}$/.test(d || '') ? d : undefined), null, 2))
    return
  }
  if (args.includes('--intraday-result')) {
    const file = args[args.indexOf('--intraday-result') + 1]
    const si = args.indexOf('--stats')
    let prev = null
    if (si >= 0) {
      try {
        prev = JSON.parse(readFileSync(args[si + 1], 'utf-8'))
      } catch {
        prev = null
      }
    }
    console.log(JSON.stringify(await intradayResult(JSON.parse(readFileSync(file, 'utf-8')), prev), null, 2))
    return
  }
  if (args.includes('--msales-merge')) {
    // --msales-merge <--buyback の出力> <AI が読んだ数字の JSON>：読めなかった月次を足した --buyback の出力を出す（12/22〜 試し）
    const i = args.indexOf('--msales-merge')
    console.log(JSON.stringify(mergeMonthlyReads(JSON.parse(readFileSync(args[i + 1], 'utf-8')), JSON.parse(readFileSync(args[i + 2], 'utf-8'))), null, 2))
    return
  }
  if (args.includes('--buyback')) {
    // 自社株買い：その日の15:00以降の発表（決算と別の日）を、翌朝の寄指（終値×1.02 以下）の注文の形で出す
    const i = args.indexOf('--buyback')
    const d = /^\d{8}$/.test(args[i + 1] || '') ? args[i + 1] : null
    const ui = args.indexOf('--universe')
    const uni = ui >= 0 ? JSON.parse(readFileSync(args[ui + 1], 'utf-8')).map(x => x.code) : null
    // --small-min：universe に無い会社の自社株買い・増配も、20日平均の売買代金がこの額以上なら出す（既定 5,000万円。0 で今までどおり universe だけ）
    const smi = args.indexOf('--small-min')
    const smallMin = uni ? (smi >= 0 ? Number(args[smi + 1]) : 5e7) : 0
    const uniSet = uni ? new Set(uni) : null
    const td = await fetchTdnet(d)
    let rows = pickEvents(td.rows, smallMin ? null : uni).filter(r => !uniSet || uniSet.has(r.code) || ((r.kind === 'buyback' || r.kind === 'divup') && isTseCode(r.code)))
    // 12/11〜 本番：上方修正 +10〜20%（12/2〜12/10 は +10〜30% の試し）（同じ日に自社株買い・増配などが無いもの。15時以降）を企業の行動（kind: revup）として足す
    try {
      const offerSet = new Set((td.rows || []).filter(x => isOfferingTitle(x.title)).map(x => x.code))
      const kz = await fetchKessan(d)
      for (const x of kz.rows || []) {
        const pct = revupPct(x.title)
        const tm = String(x.time || '').slice(11, 16)
        if (pct === null || pct < REVUP_TRIAL.min || pct >= REVUP_TRIAL.max || tm < '15:00' || !isTseCode(x.code) || rows.some(r => r.code === x.code)) continue
        rows.push({ code: x.code, name: String(x.title).split('、')[0] || x.code, time: tm, title: x.title, kind: 'revup', revise_pct: pct, pdf: null, ...(offerSet.has(x.code) ? { offering: true } : {}) })
      }
    } catch { /* 株探の決算速報が取れなくても続ける */ }
    // 12/22〜 試し：月次の売上（時刻を問わない。いつもの銘柄だけ・決算と別の日・ほかの企業の行動が無い会社）。値段を付けてから読む
    const msSrc = []
    if (uniSet) {
      const ks = new Set((td.rows || []).filter(x => /決算短信|決算発表|四半期決算/.test(x.title)).map(x => x.code)), off = new Set((td.rows || []).filter(x => isOfferingTitle(x.title)).map(x => x.code))
      for (const x of td.rows || []) if (x.pdf && isMonthlySalesTitle(x.title) && uniSet.has(x.code) && !ks.has(x.code) && !msSrc.some(q => q.code === x.code) && !rows.some(q => q.code === x.code)) msSrc.push({ code: x.code, name: x.name, time: x.time, title: x.title, kind: 'msales', pdf: x.pdf, ...(off.has(x.code) ? { offering: true } : {}) })
      rows.push(...msSrc)
    }
    // 優待の廃止は記録だけ（skip。注文票には出さない）。同じ銘柄が企業の行動にもあれば足さない
    for (const y of pickYutaiEnd(td.rows, uni)) if (!rows.some(x => x.code === y.code)) rows.push(y)
    // 12/4〜 決算と同じ日の自社株買い・増配は参考の候補（skip）。決算の見出し（株探）を添える
    try {
      let kz = { rows: [] }
      try { kz = await fetchKessan(d) } catch { /* 見出しが取れなくても続ける */ }
      const kd = pickKdayEvents(td.rows, smallMin ? null : uni, kabutanDivUpCodes(kz.rows)).filter(k => isTseCode(k.code) && !rows.some(x => x.code === k.code))
      if (kd.length) {
        for (const k of kd) {
          const hs = (kz.rows || []).filter(x => x.code === k.code)
          const tone = hs.find(x => x.kind === 'REVISE_UP' || x.kind === 'REVISE_DOWN')?.kind || hs.find(x => x.kind === 'GOOD' || x.kind === 'BAD')?.kind || null
          // 12/10 本人の希望：決算の中身（短信の1ページ目）も読む。増配だけ（自社株買いは参考のまま）
          let tanshin = null
          const tp = k.kind === 'kday_divup' ? td.rows.find(x => x.code === k.code && x.pdf && /決算短信/.test(x.title) && !/訂正/.test(x.title)) : null
          if (tp) { try { tanshin = fetchTanshin(tp.pdf) } catch (e) { tanshin = { error: String(e.message || e) } } }
          rows.push({ ...k, kessan_title: hs.map(x => x.title).join(' / ') || null, kessan_tone: tone, ...(k.kind === 'kday_divup' ? { tanshin } : {}) })
        }
      }
    } catch { /* 参考なので失敗しても続ける */ }
    for (const r of rows) {
      try {
        const y = await fetchYahoo(`${r.code}.T`, '3mo')
        const last = y.bars[y.bars.length - 1]
        r.close_date = last.date
        r.close = last.c
        // 11/25 本人と決定：自社株買いだけ寄指を終値×1.03まで（10年の口座全体で前半・後半が上、年ごとプラス8/10年。12/15 に見直す）。増配・株式分割は×1.02のまま
        // 11/27 本人と決定：自社株買いの寄指は終値×1.04まで（10年の口座全体で×1.03・×1.05より3つの期間がそろう）
        r.limit = tickFloor(last.c * (r.kind === 'buyback' ? 1.04 : 1.02))
        const b20 = y.bars.slice(-20)
        r.turnover_avg = b20.length ? Math.round(b20.reduce((a, b) => a + b.c * b.v, 0) / b20.length) : null
        const c25 = y.bars.slice(-25).map(b => b.c)
        r.dev25 = c25.length === 25 ? round((last.c / (c25.reduce((a, b) => a + b, 0) / 25) - 1) * 100, 1) : null
        // 12/15 本人と決定（evDipFirst）：発表までの5日の騰落（終値どうし）。−5% 以下の株を注文票で先に買う
        r.r5 = y.bars.length >= 6 ? round((last.c / y.bars[y.bars.length - 6].c - 1) * 100, 1) : null
      } catch (e) {
        r.error = e.message
      }
      if (r.kind === 'buyback') {
        try {
          r.repeat = await fetchBuybackRepeat(r.code, td.date)
        } catch {
          r.repeat = null
        }
        Object.assign(r, buybackScore(r))
        // 取得の割合（開示 PDF）
        const bp = fetchBuybackPdf(r.pdf, td.date)
        r.size_pct = bp.pct ?? null
        // 目的と金額（11/27〜。判定にはまだ使わない。目的ごとの10年の成績を確かめてから本人が決める）
        r.purpose = bp.purpose ?? null
        r.amount_oku = bp.amount_oku ?? null
        r.method = bp.method ?? null
        r.period_days = bp.period?.n ?? null
        r.period_start = bp.period?.s ?? null
        r.pace_pct = buybackPace(r.amount_oku, r.period_days, r.turnover_avg)
        const PL = { comp: '目的：株式報酬・従業員持株など（還元ではない）', ma: '目的：株式交換・M&A', return: '目的：株主還元・資本効率', flex: '目的：機動的な資本政策（とだけ）', other: '目的：その他' }
        r.score_base = r.score
        r.score_with_size = r.score + (bp.pct >= 2 ? 1 : 0)
        // score は割合を足した数にする（夜の注文票の「良い条件◯つ」と、答え合わせの組 buyback_s0〜s2 が新しい決まりの数になるように。11/21〜。もとの数は score_base）
        r.score = r.score_with_size
        // 2026-11-21 本人と決定（本番）：取得の割合2%以上を良い条件の1つに数え、2つ以上のものだけ買う。PDF が読めず割合が分からないときは、もとの良い条件だけで数える
        // 11/27 本人と決定（本番）：これまでの条件（割合を含めて良い条件2つ以上）に加えて、目的が株主還元かM&Aで、良い条件（割合を数えない）が1つ以上なら買う
        r.purpose_add = r.score_with_size < 2 && (r.purpose === 'return' || r.purpose === 'ma') && (r.score_base ?? 0) >= 1
        r.skip = r.score_with_size < 2 && !r.purpose_add
        if (r.purpose_add) r.why = [...(r.why || []), '目的が株主還元（11/27〜：良い条件1つでも買う）']
        if (r.skip) r.why = [...(r.why || []), r.size_pct === null ? '取得の割合は読めず' : r.size_pct >= 2 ? `取得の割合は ${r.size_pct}% だが、ほかの良い条件（久しぶり・下げている など）が無い` : `取得の割合 ${r.size_pct}%（2%未満）`]
        else if (bp.pct >= 2) r.why = [...(r.why || []), `取得の割合 ${bp.pct}%（2%以上）`]
        r.expect_pct = r.score_with_size >= 2 ? 0.7 : r.purpose_add ? 0.3 : r.score_with_size === 1 ? 0.36 : -0.06
        // 2026-11-22 本人と決定（本番）：取得の割合2%以上で、20日平均の売買代金が3億円未満の自社株買いは、注文票の一番上に置く（同じ日にいくつも出たら先に買う）
        r.small_hot = !r.skip && isSmallHotBuyback(r.size_pct, r.turnover_avg)
        if (r.purpose) r.why = [...(r.why || []), PL[r.purpose] + (r.amount_oku ? `・総額 約${r.amount_oku}億円` : '')]
        if (r.small_hot) r.why = [...(r.why || []), '小さめの会社の大きい自社株買い（先に買う）']
        // 12/23 本人と決定（試し）：題名のちがう自社株買い（取得枠の設定など）は、割合2%以上・市場で買うものだけ。金額は半分・上限は終値×1.04・順番はほかの後・答え合わせの組も分ける
        if (r.waku) {
          const w = wakuCheck(bp)
          Object.assign(r, { skip: w.skip, small_hot: false, purpose_add: false, expect_pct: 0.35, size_mult: 0.5, badge: '自社株買い（取得枠など・試し）' })
          r.why = [w.why, ...(r.purpose ? [PL[r.purpose] + (r.amount_oku ? `・総額 約${r.amount_oku}億円` : '')] : [])]
        }
        // 12/24：会社が1日に買う量の目安（参考。決まりには使わない。study_bb_pace：1日10%以上は寄り→引け 約+0.9%、2%未満は 約+0.2%）
        if (r.pace_pct !== null) r.why = [...(r.why || []), `会社の1日の買いの目安：ふだんの売買代金の約${r.pace_pct}%（期間 約${r.period_days < 25 ? `${r.period_days}日` : `${Math.round(r.period_days / 30.4)}か月`}。参考）`]
        // 12/16 本人の指摘：夜の点検（settings.bbLimitHot＝1.08）と値段がずれていた。--buyback でも同じ上限を出す（記録帳の settings を変えたらここも合わせる）
        if (r.small_hot && r.close > 0) { r.limit = tickFloor(r.close * 1.08); r.limit_note = '小さめの会社の大きい自社株買いは終値×1.08（夜の点検と同じ。試し）' }
        r.sell = '同じ日の大引けで売り（楽天の「引け」の成行は11:30より後に出す。朝に出すと前場の引け（11:30）で売れてしまう）'
      } else if (r.kind === 'kday_buyback' || r.kind === 'kday_divup') {
        r.skip = true
        r.reference = true
        r.limit = r.close ? tickFloor(r.close * 1.02) : null
        r.expect_pct = kdayExpect(r.kind, r.kessan_tone)
        // 12/9 本人の希望：決算が良い日（見出しが良い・上方修正）の増配は「一応の候補」として注文票に入れる（試し）。順番はほかの企業の行動の後
        // 12/10 本人の希望：見出しだけでなく決算短信の中身も確かめる（営業減益なら外す。見出しがまだでも短信で増収・営業増益なら候補）
        const kc = r.kind === 'kday_divup' ? kdayContent(r.tanshin, r.kessan_tone) : null
        if (kc) { r.kessan_summary = kc.summary; r.kessan_check = kc.why; if (kc.worries.length) r.kessan_worries = kc.worries }
        if (kc && kc.ok) {
          if (kc.ok === 'check') r.kessan_need_look = true
          r.skip = false
          r.reference = false
          r.kday_trial = true
          // 12/10 本人と決定：決算と同じ日の増配（決算が良い日）は正式な候補。寄指（夜の PTS でも）の上限は終値×1.10、金額はいつもの半分
          // （10年の口座全体：年率 58.7／75.2／115.8% → 59.0／85.1／117.4%、一番下げ −20.1% → −20.7%。×1.10 をいつもの金額だと一番下げ −27.8%）
          if (r.close) r.limit = tickFloor(r.close * 1.10)
          r.size_mult = 0.5
        }
        const tn = { GOOD: '決算は良い', REVISE_UP: '上方修正', BAD: '決算は悪い', REVISE_DOWN: '下方修正' }[r.kessan_tone] || '決算の中身は見出しで分からず'
        r.why = [r.kday_trial ? '決算が良い日の増配（12/10 本人と決定：寄指・夜の PTS とも終値×1.10 まで、金額はいつもの半分。10年の口座全体で3つの期間とも今以上・一番下げはほぼ同じ。窓が+5%を超えても寄り→引けはプラス。ほかの企業の行動の後に入れる）' : '決算と同じ日（参考の候補。決まりの外：10年の口座全体の試算で3つの期間がそろわない）', `${tn}${r.kessan_title ? '：' + r.kessan_title : ''}`, `参考の点：1回の平均 ${r.expect_pct >= 0 ? '+' : ''}${r.expect_pct}%（2年。寄指×${r.kday_trial ? '1.10' : '1.02'}・引けで売る）`]
        if (kc) r.why.splice(2, 0, `決算の中身：${kc.summary}（${kc.why}${kc.worries.length ? '。心配：' + kc.worries.join('・') : ''}）`)
        r.sell = '買うなら同じ日の大引けで売り（引成は11:30より後に出す）'
      } else if (r.kind === 'yutai_end') {
        r.skip = true
        r.record_only = true
        r.why = ['優待の廃止（記録だけ。本番では買わない）']
        r.expect_pct = null
        r.sell = '同じ日の引成（記録だけ）'
      } else if (r.kind === 'msales') {
        const m = Number(r.turnover_avg) >= MSALES_TRIAL.minTurn ? await readMonthlySales(r, td.date) : { rep: null }
        Object.assign(r, m.error ? { ...m, ms_unread: true, skip: true } : monthlySalesEvent(r, m))
      } else if (r.kind === 'revup') {
        r.skip = false
        r.expect_pct = 0.6
        r.why = [...(r.why || []), `上方修正 +${r.revise_pct}%（増配なし。12/11 から本番）`]
        r.sell = '同じ日の大引けで売り（引成は11:30より後に出す）'
      } else if (r.kind === 'divup') {
        r.skip = false
        r.expect_pct = 0.48
        r.sell = '同じ日の大引けで売り（引成は11:30より後に出す）'
      } else if (r.kind === 'order') {
        // 受注（11/25 本人と決定）：いつもの銘柄（売買代金1億円以上）だけ。検証どおり寄指は終値×1.02
        r.skip = false
        // 中身（11/26 本人と決定：注文票に受注金額と売上の割合を出す。買い方は変えない）
        r.order_monthly = isMonthlyOrderTitle(r.title)
        if (r.order_monthly) {
          r.why = [...(r.why || []), '月次の受注実績（毎月の定例の報告。受注の大きさは分からない）']
          // 12/10 本人：受注は中身まで見る。月次は PDF の「前年同月比」を読み、前年より減った月は心配の印（C：PTS では買わない）
          if (r.pdf) {
            const pr = spawnSync('bash', ['-c', 'curl -sSL --fail --max-time 30 "$1" | pdftotext -layout -l 1 - -', '_', r.pdf], { encoding: 'utf-8', maxBuffer: 16 * 1024 * 1024 })
            const mo = pr.status === 0 ? parseMonthlyOrderPdf(pr.stdout) : { yoy: null }
            r.order_yoy = mo.yoy
            r.why = [...r.why, mo.yoy != null ? `受注 前年同月比 ${mo.yoy}%（${mo.yoy >= 100 ? '増えた' : '減った'}。${mo.line}）` : '受注速報の PDF の前年比を読めず（自分で中身を見てから）']
          }
        } else if (r.pdf) {
          const pr = spawnSync('bash', ['-c', 'curl -sSL --fail --max-time 30 "$1" | pdftotext -layout -l 2 - -', '_', r.pdf], { encoding: 'utf-8', maxBuffer: 16 * 1024 * 1024 })
          const op = pr.status === 0 ? parseOrderPdf(pr.stdout) : {}
          let sales = op.sales
          if (op.amount && !sales) {
            try {
              const q = ((await fetchFinance(r.code)).quarterly || []).filter(x => x.sales != null).slice(-4)
              if (q.length === 4) sales = q.reduce((a, x) => a + x.sales, 0) * 1e6
            } catch { /* 売上が取れなかった */ }
          }
          r.order_amount_oku = op.amount ? round(op.amount / 1e8, 1) : null
          r.order_sales_pct = op.amount && sales ? round(op.amount / sales * 100, 1) : op.ratio_direct ?? null
          const note = orderSizeNote(r.order_sales_pct)
          r.why = [...(r.why || []), r.order_amount_oku ? `受注 約${r.order_amount_oku}億円` : '受注金額は書いていない', ...(note ? [note] : [])]
        }
        r.expect_pct = 0.36
        r.sell = '同じ日の大引けで売り（引成は11:30より後に出す）'
      } else {
        r.skip = false
        r.expect_pct = 0.85
        r.sell = '5営業日後の引成'
      }
    }
    const msDone = rows.filter(r => r.kind === 'msales' && (r.ms_unread || r.skip))
    rows = rows.filter(r => !msDone.includes(r))
    const slim = r => ({ code: r.code, name: r.name, time: r.time, title: r.title, kind: r.kind, pdf: r.pdf, close: r.close, close_date: r.close_date, turnover_avg: r.turnover_avg, dev25: r.dev25, ...(r.offering ? { offering: true } : {}), rep: r.rep ?? null, ...(r.ms_unread ? { error: r.error, prev: r.prev || [] } : { lab: r.lab, yoy: r.yoy, prev3: r.prev3, change: r.change, why: r.why }) })
    const msales_unread = msDone.filter(r => r.ms_unread).map(slim), msales_read = msDone.filter(r => !r.ms_unread).map(slim)
    // 小さい会社まで（11/24 本人と決定）：universe に無い会社は、自社株買い・増配で20日平均の売買代金が smallMin 以上のものだけ残す
    rows = rows.filter(r => keepEventRow(r, !uniSet || uniSet.has(r.code), smallMin))
    // 11/28〜：発表の夜の PTS の値段を記録する（自社株買いを PTS で買う形を本番の数字で確かめるため。昔の PTS の値段は取れないので、ここからためる）
    if (args.includes('--with-pts') && rows.length) {
      try {
        const pt = await fetchPts(rows.map(r => r.code).slice(0, 20), { ranking: false })
        for (const r of rows) { const x = (pt.stocks || []).find(z => z.code === r.code); if (x && x.pts_price) { r.pts_price = x.pts_price; r.pts_time = x.pts_time; r.pts_pct = x.pts_vs_price_pct } }
      } catch { /* PTS が取れなくても続ける */ }
    }
    for (const r of rows) if (uniSet && !uniSet.has(r.code)) { r.small_company = Number(r.turnover_avg) < 1e8; r.why = [...(r.why || []), r.small_company ? '小さい会社（売買代金5,000万〜1億円。11/24から買う）' : 'いつもの銘柄の一覧に無い会社（11/24から買う）'] }
    // 12/17：--universe なしで動かすと売買代金5,000万円未満の会社が残り、決まりの候補に見えてしまう（イトクロ・ダブスタで2回）。外れることをはっきり出す
    if (!uniSet) for (const r of rows) if (['buyback', 'divup', 'revup'].includes(r.kind) && Number(r.turnover_avg) < 5e7) { r.out_of_rule = true; r.why = [...(r.why || []), `決まりの外：20日平均の売買代金 約${Math.round(Number(r.turnover_avg) / 1e4)}万円（5,000万円未満。--universe ありなら出ない）`] }
    // 12/1 本人と決定（12/2 直した）：同じ日の株式の売出しは見送る
    for (const r of rows) { const why = eventExtraSkip(r); if (why) { r.skip = true; r.small_hot = false; r.purpose_add = false; r.why = [...(r.why || []), why] } }
    // 12/24：見送りの自社株買いも、夜の PTS で安く買えるなら参考の候補（why の頭に出すので、夕方の速報の「見送り」の行にも出る）
    const isoTd = String(td.date || '').replace(/^(\d{4})-?(\d{2})-?(\d{2})$/, '$1-$2-$3')
    for (const r of rows) if (r.kind === 'buyback' && closeProvisional(isoTd, r.close_date)) r.close_prov = true
    for (const r of rows) { const pr = ptsRef(r); if (pr) { r.pts_ref = pr; r.why = [`夜の PTS で ${r.close_prov ? `終値+${pr.pct}%` : `${pr.limit.toLocaleString('ja-JP')}円（終値+${pr.pct}%）`}までなら参考の候補・翌日の引けで売る`, ...(r.why || [])] } }
    for (const r of rows) { const v = contentRef(r); if (v) { if (r.close_prov) { delete v.price; delete v.cap } r.content_ref = v; if (r.skip) r.why.splice(1, 0, contentText(v)); else r.why = [...(r.why || []), contentText(v)] } }
    for (const r of rows) if (!r.skip && r.kind !== 'msales') Object.assign(r, contentCapHow({ ...r, ...eventGrade(r) }))
    for (const r of rows) halfOrder(r)
    for (const r of rows) if (r.waku && !r.skip) r.grade_how = `${r.badge}｜金額はいつもの半分・上限は終値×1.04。${r.grade_how}`
    // 12/9 本人の希望：決算が良い日の増配（試し）には特別な印「★決算増配」を付ける（見出しの頭と grade_how の頭に出る）
    for (const r of rows) if (r.kday_trial && !r.skip) { r.badge = '★決算増配'; r.grade_how = `${r.badge}｜${r.kessan_need_look ? '短信を読めず：中身を見てから。' : ''}${r.grade_how}（上限は終値×1.10、金額はいつもの半分。寄りが終値×1.05 以上なら逆指値で残り半分＝満額。12/18〜 試し）｜決算：${r.kessan_summary || '—'}` }
    // 12/15 本人と決定（evDipFirst）：発表までの5日で −5% 以下の株を一番先に（10年の口座全体で前半・後半・直近とも良い 69.2／91.2／128.2 → 71.4／94.5／133.7%）
    for (const r of rows) if (!r.skip && !r.waku && isDipFirst(r)) r.why = [...(r.why || []), `発表までの5日で ${r.r5}%（下げていた株を先に買う。12/15〜）`]
    // 12/18 本人と決定（試し）：自社株買いの買い残の4週の増減（株探の銘柄ページ）。−10% 以下なら下げた株の次に先に買う
    for (const r of rows) {
      if (r.skip || r.kind !== 'buyback') continue
      try { const mg = parseKabutanMargin(await fetchText(`https://kabutan.jp/stock/?code=${encodeURIComponent(r.code)}`)); r.buy_chg4 = mg.buy_chg4; r.margin_weeks = mg.weeks } catch { r.buy_chg4 = null }
      if (!r.waku && isMarginFirst(r)) r.why = [...(r.why || []), `信用の買い残が4週で ${r.buy_chg4}%（減っている自社株買いを先に買う。12/18〜 試し）`]
    }
    rows.sort((a, b) => (a.skip - b.skip) || (!!a.waku - !!b.waku) || (isDipFirst(b) - isDipFirst(a)) || (isMarginFirst(b) - isMarginFirst(a)) || (!!a.kday_trial - !!b.kday_trial) || ((a.kind === 'msales') - (b.kind === 'msales')) || (!!b.small_hot - !!a.small_hot) || (b.skip ? -1 : b.expect_pct) - (a.skip ? -1 : a.expect_pct))
    // 題名のちがう自社株買いは種類を waku にして出す（答え合わせの組を分けるため）。条件に届かないものは waku_skipped に分ける
    const waku_skipped = rows.filter(r => r.waku && r.skip).map(r => ({ code: r.code, name: r.name, time: r.time, title: r.title, size_pct: r.size_pct ?? null, why: r.why }))
    rows = rows.filter(r => !(r.waku && r.skip))
    for (const r of rows) if (r.waku) r.kind = 'waku'
    // 12/24 本人の希望（17時までに記録帳に）：見送りの自社株買いの PTS の上限を、alerts にそのまま書ける形で出す。終値が今日の分のときだけ（16:46・18:46 の作業が使う）
    const isoD = String(td.date || '').replace(/^(\d{4})-?(\d{2})-?(\d{2})$/, '$1-$2-$3')
    // 12/24：決まりの候補にも「内容から見た目安」を足す（skip・上限・中身の文は書きかえない）
    const pts_refs = rows.filter(r => (r.pts_ref || (r.content_ref && !r.skip)) && r.close_date === isoD && !r.close_prov).map(r => ({
      doc_id: `${isoD}-${r.code}-buyback`,
      data: !r.pts_ref ? { close: r.close, content_ref: r.content_ref, ...(r.pts_cap && r.grade_how ? { grade_how: r.grade_how } : {}) } : { ...(r.content_ref ? { content_ref: r.content_ref } : {}), pts_ref: true, skip: true, close: r.close, pts_cap: r.pts_ref.limit, pts_cap_pct: r.pts_ref.pct, content: `取得の割合 ${r.size_pct}%${r.amount_oku ? `・総額 約${r.amount_oku}億円` : ''}${r.period_days ? `・期間 約${r.period_days < 25 ? `${r.period_days}日` : `${Math.round(r.period_days / 30.4)}か月`}` : ''}${r.pace_pct != null ? `・会社の1日の買いはふだんの売買の約${r.pace_pct}%` : ''}` },
      base: { date: isoD, code: r.code, name: r.name, kind: 'buyback', time: r.time, title: r.title, ...(r.skip ? {} : { skip: false, grade: r.grade ?? null, limit: r.limit }) }
    }))
    console.log(JSON.stringify({ date: td.date, total_disclosures: td.total, msales_unread, msales_read, waku_skipped, pts_refs, error: td.error || null, rule: '翌営業日に寄指（limit 以下なら寄りで買う。limit は自社株買い＝終値×1.04（11/27〜。小さめの会社の大きい自社株買い＝small_hot は×1.08）、増配・株式分割・受注＝終値×1.02）。order＝受注（11/25〜。同じ日の引成。いつもの銘柄だけ）。kind: buyback＝自社株買い（同じ日の引成で売る。良い条件＋取得の割合2%以上で2つ以上だけ買い、ほかは skip）、divup＝増配（同じ日の引成）、split＝株式分割（5営業日後の引成）、yutai_end＝株主優待の廃止（記録だけ。skip。11/21〜）。決算と同じ日の発表・立会外の取得は除く。expect_pct＝10年の検証での1回の平均（全体比の%）。small_hot（取得の割合2%以上・20日平均の売買代金3億円未満の自社株買い）を一番上に、あとは expect_pct の大きい順', rows }, null, 2))
    return
  }
  if (args.includes('--scan-now')) {
    const list = JSON.parse(readFileSync(args[args.indexOf('--scan-now') + 1], 'utf-8'))
    console.log(JSON.stringify(await scanIntradayNow(list), null, 2))
    return
  }
  if (args.includes('--mite')) {
    const [code, p] = String(args[args.indexOf('--mite') + 1] || '').toUpperCase().split(':')
    if (!isTseCode(code)) {
      console.error('使い方: node .claude/scripts/kabu-lens.mjs --mite <コード>[:今の値段] [--state 状態.json] [--stats-dir フォルダ] [--long 業績.json]')
      process.exit(1)
    }
    const read = (f) => {
      try {
        return JSON.parse(readFileSync(f, 'utf-8'))
      } catch {
        return null
      }
    }
    const si = args.indexOf('--state')
    const di = args.indexOf('--stats-dir')
    const li = args.indexOf('--long')
    const dir = di >= 0 ? args[di + 1] : null
    const stats = dir ? Object.fromEntries(['intraday_wide_stats', 'cands_stats', 'backtest'].map(k => [k, read(`${dir}/${k}.json`)])) : {}
    const r = await miteReport(code, { price: Number(p) > 0 ? Number(p) : null, state: si >= 0 ? read(args[si + 1]) : null, stats, long: li >= 0 ? read(args[li + 1]) : null })
    console.log(JSON.stringify(r, null, 2))
    return
  }
  if (args.includes('--intraday-wide')) {
    const i = args.indexOf('--intraday-wide')
    const list = JSON.parse(readFileSync(args[i + 1], 'utf-8'))
    const d = /^\d{4}-\d{2}-\d{2}$/.test(args[i + 2] || '') ? args[i + 2] : null
    const si = args.indexOf('--stats')
    let prev = null
    if (si >= 0) {
      try {
        prev = JSON.parse(readFileSync(args[si + 1], 'utf-8'))
      } catch {
        prev = null
      }
    }
    const fo = args.indexOf('--five-out')
    const pi = args.indexOf('--paper')
    // 練習口座のときは TOPIX 連動ETF（1306）も取る（相場全体の急落の翌日に ETF を買う形のため）
    const useList = pi >= 0 && !list.some(x => x.code === '1306') ? list.concat([{ code: '1306', name: 'TOPIX連動ETF' }]) : list
    const day = await fetchIntradayWide(useList, { date: d, keepLatest: fo >= 0, paper: pi >= 0 })
    // 練習口座：--paper 状態.json（無ければ新しく始める）--paper-cands 買い候補.json（cands の pass。配列）--paper-out 結果.json
    let paper = null
    let paperCands = []
    let paperBuybacks = []
    let paperUsBear = false
    if (pi >= 0 && day.paper) {
      let ps = null
      try {
        ps = JSON.parse(readFileSync(args[pi + 1], 'utf-8'))
      } catch {
        ps = null
      }
      if (!ps?.params) ps = paperNew()
      let cands = []
      const ci = args.indexOf('--paper-cands')
      if (ci >= 0) {
        try {
          cands = JSON.parse(readFileSync(args[ci + 1], 'utf-8'))
        } catch {
          cands = []
        }
      }
      // 前の営業日の15:00以降に出た自社株買い（TDnet）。--paper-buyback を付けたときだけ取る
      let buybacks = []
      if (args.includes('--paper-buyback') && day.paper.prevDate) {
        try {
          const td = await fetchTdnet(day.paper.prevDate.replace(/-/g, ''))
          // 11/24〜：いつもの銘柄に無い会社の自社株買い・増配も、5分足を取りに行き、売買代金5,000万円以上なら数える（本番と同じ）
          const inUni = new Set(list.map(x => x.code))
          buybacks = pickEvents(td.rows, null).filter(b => inUni.has(b.code) || ((b.kind === 'buyback' || b.kind === 'divup') && isTseCode(b.code))).filter(b => !b.waku) // 題名のちがう自社株買いは開示を読まないと決められないので、練習口座では買わない
          for (const b of buybacks) {
            if (inUni.has(b.code) || day.paper.stocks[b.code]) continue
            try {
              const ps = await fetchPaperStock(b.code, b.name, day.paper.date)
              if (ps && keepEventRow({ kind: b.kind, turnover_avg: ps.turnover }, false)) day.paper.stocks[b.code] = ps
            } catch {
              // 取れなければ数えない
            }
          }
          buybacks = buybacks.filter(b => inUni.has(b.code) || day.paper.stocks[b.code])
          for (const b of buybacks) {
            if (b.kind !== 'buyback') {
              b.expect = b.kind === 'divup' ? 0.48 : b.kind === 'order' ? 0.36 : 0.85
              continue
            }
            const ctx = day.paper.stocks[b.code]?.ctx
            b.dev25 = ctx?.prevClose > 0 && ctx?.ma25 > 0 ? round((ctx.prevClose / ctx.ma25 - 1) * 100, 1) : null
            try {
              b.repeat = await fetchBuybackRepeat(b.code, day.paper.prevDate)
            } catch {
              b.repeat = null
            }
            Object.assign(b, buybackScore(b))
            const bpd = fetchBuybackPdf(b.pdf)
            b.pct = bpd.pct ?? null
            b.purpose = bpd.purpose ?? null
            b.method = bpd.method ?? null
            b.expect = b.score >= 2 ? 0.7 : b.score === 1 ? 0.36 : -0.06
          }
          // 12/1（本番と同じ。12/2 直した）：同じ日の株式の売出しは見送る
          buybacks = buybacks.filter(b => (b.kind !== 'buyback' || b.score > 0) && !eventExtraSkip(b)).sort((a, b) => b.expect - a.expect)
          // 決算後のドリフト：前の営業日に予想を+20%以上上方修正した株（株探の決算速報）
          try {
            const kz = await fetchKessan(day.paper.prevDate.replace(/-/g, ''))
            const inList = new Set(list.map(x => x.code))
            for (const r of kz.rows) {
              if (r.kind !== 'REVISE_UP' || !(r.revise_pct >= 20) || !inList.has(r.code) || buybacks.some(b => b.code === r.code)) continue
              buybacks.push({ code: r.code, name: String(r.title).split(/[、，,]/)[0], kind: 'pead', revise_pct: r.revise_pct, title: r.title, expect: 1.3 })
            }
          } catch {
            // 決算速報が取れなくても、ほかは進める
          }
        } catch {
          buybacks = []
        }
      }
      // 米国の下げ相場か（その日の朝に分かっていた S&P500 の20日の変化）
      let usBear = false
      try {
        const wd = await fetchWorld()
        const wb = worldBrief(wd, day.paper.date)
        usBear = wb.usBear === true
      } catch {
        usBear = false
      }
      paperCands = Array.isArray(cands) ? cands : []
      paperBuybacks = buybacks
      paperUsBear = usBear
      const r = paperStep(ps, { date: day.paper.date, stocks: day.paper.stocks, cands: Array.isArray(cands) ? cands : [], buybacks, usBear })
      paper = { date: day.paper.date, buybacks, skipped: !!r.skipped, trades: r.trades, opened: r.opened, summary: paperSummary(r.state, r.trades), equity: r.state.history[r.state.history.length - 1] || null }
      const po = args.indexOf('--paper-out')
      if (po >= 0) writeFileSync(args[po + 1], JSON.stringify(r.state))
      paper.state_file = po >= 0 ? args[po + 1] : null
      // 2つ目の口座（攻めの口座など）：--paper2 状態.json --paper2-params '{"riskPct":5}' --paper2-out 新しい状態.json。同じ日の同じデータで動かす
      const p2 = args.indexOf('--paper2')
      if (p2 >= 0) {
        let s2 = null
        try {
          s2 = JSON.parse(readFileSync(args[p2 + 1], 'utf-8'))
        } catch {
          s2 = null
        }
        if (!s2?.params) {
          const pp = args.indexOf('--paper2-params')
          s2 = paperNew(pp >= 0 ? JSON.parse(args[pp + 1]) : {})
        }
        const r2 = paperStep(s2, { date: day.paper.date, stocks: day.paper.stocks, cands: Array.isArray(cands) ? cands : [], buybacks, usBear })
        const o2 = args.indexOf('--paper2-out')
        if (o2 >= 0) writeFileSync(args[o2 + 1], JSON.stringify(r2.state))
        paper.second = { skipped: !!r2.skipped, trades: r2.trades.map(t => ({ ...t, id: 'aggr-' + t.id, account: 'aggr' })), opened: r2.opened, summary: paperSummary(r2.state, r2.trades), equity: r2.state.history[r2.state.history.length - 1] || null, state_file: o2 >= 0 ? args[o2 + 1] : null }
      }
      // 3つ目・4つ目の口座（11/21 本人と決定：本番どおり・企業の行動だけ）：--paper3 状態.json --paper3-out 新しい状態.json --paper3-name live（--paper4 も同じ）
      // 5つ目（11/24 本人と決定：本番どおりでスイングを最長20日にした live20。今の相場で40日と比べる）：--paper5 も同じ形
      paper.others = []
      for (const n of ['3', '4', '5']) {
        const pn = args.indexOf(`--paper${n}`)
        if (pn < 0) continue
        let sn = null
        try {
          sn = JSON.parse(readFileSync(args[pn + 1], 'utf-8'))
        } catch {
          sn = null
        }
        if (!sn?.params) continue
        const nm = args.includes(`--paper${n}-name`) ? args[args.indexOf(`--paper${n}-name`) + 1] : `p${n}`
        const rn = paperStep(sn, { date: day.paper.date, stocks: day.paper.stocks, cands: Array.isArray(cands) ? cands : [], buybacks, usBear })
        const on = args.indexOf(`--paper${n}-out`)
        if (on >= 0) writeFileSync(args[on + 1], JSON.stringify(rn.state))
        paper.others.push({ name: nm, skipped: !!rn.skipped, trades: rn.trades.map(t => ({ ...t, id: nm + '-' + t.id, account: nm })), opened: rn.opened, summary: paperSummary(rn.state, rn.trades), equity: rn.state.history[rn.state.history.length - 1] || null, state_file: on >= 0 ? args[on + 1] : null })
      }
    }
    // 「もしも」の試算用に、その日の入力（5分足以外）を five にいっしょに入れる（毎晩 five-<日付>.json として記録帳に保存される）
    const paperIn = paper && day.paper ? paperInputOf({ ...day.paper, cands: paperCands, buybacks: paperBuybacks, usBear: paperUsBear }) : null
    delete day.paper
    let five = null
    if (fo >= 0 && day.latest && paperIn && paperIn.date === day.latest.date) day.latest.paper = paperIn
    if (fo >= 0 && day.latest) {
      // その日の5分足を保存（{date, bars: {code: [[分, 始, 高, 安, 終, 出来高], ...]}}。分は 9:00=540）
      writeFileSync(args[fo + 1], JSON.stringify(day.latest))
      five = { date: day.latest.date, stocks: Object.keys(day.latest.bars).length, file: args[fo + 1] }
    }
    delete day.latest
    // 引け前の目印の成績：--marks-stats 累計.json（無くてもよい）→ marks_stats に今日の分を足したもの
    const marks = day.marks || []
    delete day.marks
    let mprev = null
    const mi = args.indexOf('--marks-stats')
    if (mi >= 0) {
      try {
        mprev = JSON.parse(readFileSync(args[mi + 1], 'utf-8'))
      } catch {
        mprev = null
      }
    }
    const marks_stats = day.date && day.stocks > 0 ? mergeMarks(mprev, day.date, marks) : mprev
    // 今ためているデータで確かめること（11/25〜）：--live-stats 累計.json（無くてもよい）→ live_stats。その日の5分足と前の夜の候補・企業の行動から数える
    let live_stats = null
    const li = args.indexOf('--live-stats')
    if (fo >= 0 && day.stocks > 0) {
      let lprev = null
      if (li >= 0) {
        try {
          lprev = JSON.parse(readFileSync(args[li + 1], 'utf-8'))
        } catch {
          lprev = null
        }
      }
      try {
        const lf = JSON.parse(readFileSync(args[fo + 1], 'utf-8'))
        live_stats = mergeLiveStudy(lprev, liveStudyDay(lf))
      } catch {
        live_stats = lprev
      }
    }
    console.log(JSON.stringify({ day, stats: day.date && day.stocks > 0 ? mergeIntradayWide(prev, day) : prev, five, paper, marks, marks_stats, live_stats }, null, 2))
    return
  }
  if (args.includes('--intraday-replay')) {
    const i = args.indexOf('--intraday-replay')
    const code = String(args[i + 1] || '').toUpperCase()
    const date = args[i + 2]
    const [five, d] = await Promise.all([
      fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(code)}.T?range=1mo&interval=5m`),
      fetchYahoo(`${code}.T`, '6mo')
    ])
    const days = splitFiveMin(five)
    if (!days[date]) {
      console.error(`${date} の5分足がありません（Yahoo は直近60日まで）`)
      process.exit(1)
    }
    const r = intradayReplay(days[date].map(b => ({ ...b })), intradayContext(d.bars.filter(b => b.date < date)))
    console.log(JSON.stringify({ code, name: d.name, date, ...r, bars: days[date].map(b => [b.m, b.o, b.h, b.l, b.c, b.v]) }, null, 2))
    return
  }
  if (args.includes('--intraday')) {
    // 「コード」か「コード:今の値段」（例 4888:452）。今の値段は本人が楽天の画面で見たもの
    const items = args.slice(args.indexOf('--intraday') + 1).filter(a => !a.startsWith('--')).map(a => a.toUpperCase().split(':'))
    const codes = [...new Set(items.map(([c]) => c).filter(isTseCode))]
    const live = Object.fromEntries(items.filter(([c, p]) => isTseCode(c) && Number(p) > 0).map(([c, p]) => [c, Number(p)]))
    if (!codes.length) {
      console.error('使い方: node .claude/scripts/kabu-lens.mjs --intraday <銘柄コード> [...]')
      process.exit(1)
    }
    console.log(JSON.stringify(await fetchIntraday(codes, { live }), null, 2))
    return
  }
  if (args.includes('--check')) {
    const ci = args.indexOf('--check')
    const code = String(args[ci + 1] || '').toUpperCase()
    const price = Number(args[ci + 2])
    const si = args.indexOf('--state')
    if (!isTseCode(code) || !(price > 0) || si < 0) {
      console.error('使い方: node .claude/scripts/kabu-lens.mjs --check <銘柄コード> <買う値段> --state <状態.json>\n  状態.json: {"settings": {...}, "positions": [{"code","name","entry","last","qty"}], "buysToday": 0}')
      process.exit(1)
    }
    const state = JSON.parse(readFileSync(args[si + 1], 'utf-8'))
    let bench = []
    try {
      bench = (await fetchYahoo('1306.T')).bars
    } catch {
      bench = []
    }
    const d = await fetchYahoo(`${code}.T`)
    const pk = analyze(d.bars, bench, { symbol: `TSE:${code}`, name: d.name, currency: d.currency, benchmark: 'TSE:1306' })
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)
    const [ne, dilution] = await Promise.all([fetchNextEarnings(code, today), fetchDilution(code, today)])
    const correlations = []
    for (const pos of state.positions || []) {
      if (!pos.code || pos.code === code) continue
      try {
        correlations.push({ code: pos.code, name: pos.name, corr: returnCorrelation(d.bars, (await fetchYahoo(`${pos.code}.T`)).bars) })
      } catch {
        correlations.push({ code: pos.code, name: pos.name, corr: null })
      }
    }
    const reaction = await fetchReaction(code, today)
    const res = preTradeCheck({ code, price, atr: pk.volatility.atr, regime: pk.regime, overheat: pk.overheat.score, today, earningsDate: ne?.date || null, earningsEstimated: ne?.estimated, dilution, settings: state.settings, positions: state.positions, buysToday: state.buysToday, own: state.own, reaction, correlations })
    console.log(JSON.stringify({ code, name: d.name, as_of: pk.date_jst, last_close: pk.candle.close, regime: pk.regime, score: pk.scores.long, overheat: pk.overheat.score, buy_candidate: pk.buy_candidate, ...res, earnings_source: ne?.source || null }, null, 2))
    return
  }
  if (args.includes('--movers-result')) {
    const file = args[args.indexOf('--movers-result') + 1]
    const si = args.indexOf('--stats')
    let prev = null
    if (si >= 0) {
      try {
        prev = JSON.parse(readFileSync(args[si + 1], 'utf-8'))
      } catch {
        prev = null
      }
    }
    console.log(JSON.stringify(await moversResult(JSON.parse(readFileSync(file, 'utf-8')), prev), null, 2))
    return
  }
  if (args.includes('--movers')) {
    const openSlot = args.includes('--open')
    const up = await fetchChase([], { dir: 'up', open: openSlot })
    const dn = await fetchChase([], { dir: 'down', open: openSlot })
    let nikkei = null
    try {
      nikkei = parseYahooNow(await fetchJson('https://query1.finance.yahoo.com/v8/finance/chart/%5EN225?range=5d&interval=1d')).change_pct
    } catch {
      nikkei = null
    }
    let daytrade = null
    try {
      const mr = await fetchMatsuiRanking('day-trading-morning')
      daytrade = { as_of: mr.as_of, note: '松井証券のデイトレ適性ランキング（売買代金が大きく、1日の値動きも大きい株）。売り買いしやすさの目安で、上がりやすさではない', rows: mr.rows.slice(0, 20) }
      const set = new Set(mr.rows.map(x => x.code))
      for (const s of [...up.stocks, ...dn.stocks]) s.in_daytrade_ranking = set.has(s.code)
    } catch (e) {
      daytrade = { error: e.message }
    }
    console.log(JSON.stringify({
      nikkei_change_pct: nikkei,
      daytrade,
      slot: openSlot ? 'open' : 'noon',
      history_note: openSlot ? 'history は朝（9:15ごろ）に買って引けで売った場合の、直近60日の結果。昼より大きく下げる割合が高い' : 'history は昼（後場の寄り付き）に買って引けで売った場合の、過去3年の結果',
      market_wide_selloff: ok(nikkei) ? nikkei <= -2 : null,
      selloff_note: '日経平均が−2%以下の日は相場全体の崩れ。その日は値下がり株の点数があてにならない（過去は、日によって後場の結果が大きく違った）',
      up, down: dn
    }, null, 2))
    return
  }
  if (args.includes('--chase') || args.includes('--dip')) {
    const dipMode = args.includes('--dip')
    const chaseCodes = args.filter(a => !a.startsWith('--')).map(a => a.toUpperCase())
    const badChase = chaseCodes.filter(c => !isTseCode(c))
    if (badChase.length) {
      console.error(`銘柄コードの形が違います: ${badChase.join(', ')}（例: 7203, 285A）`)
      process.exit(1)
    }
    console.log(JSON.stringify(await fetchChase(chaseCodes, { dir: dipMode ? 'down' : 'up' }), null, 2))
    return
  }
  if (args.includes('--now')) {
    const nowCodes = args.filter(a => !a.startsWith('--')).map(a => a.toUpperCase())
    const badNow = nowCodes.filter(c => !isTseCode(c))
    if (badNow.length) {
      console.error(`銘柄コードの形が違います: ${badNow.join(', ')}（例: 7203, 285A）`)
      process.exit(1)
    }
    console.log(JSON.stringify(await fetchNow(nowCodes), null, 2))
    return
  }
  if (args.includes('--pts-watch')) {
    // 12/3 本人と決定（記録だけ。決まりは変えない）：好材料の夜の PTS の値段を時刻ごとに残し、翌朝の寄り・引けと比べる（「PTS の早い時間に買って翌朝の寄りで売る」を数える）
    // 対象：その日の15:00以降の企業の行動（自社株買い・増配・受注など、見送りも含む）と上方修正（大きさを問わない）、PTS の値上がりランキング上位（出来高1万株以上）
    // 出力：{ date, slot, rows: [{ doc_id, code, name, kind, close, pts, pts_time, pts_pct }] }。記録帳の pts_watch に、doc_id ごとに s<slot>（例 s1700）を update する
    const i = args.indexOf('--pts-watch')
    const d = /^\d{8}$/.test(args[i + 1] || '') ? args[i + 1] : null
    const si = args.indexOf('--slot')
    const now = new Date(Date.now() + 9 * 3600e3)
    const slot = si >= 0 ? args[si + 1] : now.toISOString().slice(11, 16)
    const want = new Map()
    try {
      const td = await fetchTdnet(d)
      for (const r of pickEvents(td.rows, null)) if (isTseCode(r.code) && String(r.time || '') >= '15:00') want.set(r.code, { name: r.name, kind: r.waku ? 'waku' : r.kind })
    } catch { /* 開示が取れなくても続ける */ }
    try {
      const kz = await fetchKessan(d)
      for (const x of kz.rows || []) {
        const pct = revupPct(x.title), tm = String(x.time || '').slice(11, 16)
        if (pct === null || tm < '15:00' || !isTseCode(x.code) || want.has(x.code)) continue
        want.set(x.code, { name: String(x.title).split('、')[0] || x.code, kind: 'revup', revise_pct: pct })
      }
    } catch { /* 株探が取れなくても続ける */ }
    // 12/30 本人と決定（記録だけ）：ストップ高で終わった株。夜の PTS で売るのと翌朝の寄りで売るのを比べる。一覧は今日の分だけなので、過去の日付では取らない
    const limitUp = new Set()
    if (!d || d === now.toISOString().slice(0, 10).replace(/-/g, '')) {
      try {
        for (let pg = 1; pg <= 3; pg++) {
          const m = parseKabutanMovers(await fetchText(`https://kabutan.jp/warning/?mode=3_1&market=0&capitalization=-1&stc=&stm=0&page=${pg}`))
          for (const r of limitUpClosed(m, now.toISOString().slice(0, 10))) {
            limitUp.add(r.code)
            if (!want.has(r.code)) want.set(r.code, { name: r.name, kind: 'limit_up' })
          }
          if (m.rows.length < 15) break
        }
      } catch { /* 取れなくても続ける */ }
    }
    const res = await fetchPts([...want.keys()].slice(0, 60), { ranking: true })
    for (const r of (res.ranking?.up?.rows || []).filter(x => (x.volume || 0) >= 10000 && isTseCode(x.code)).slice(0, 15)) {
      if (!want.has(r.code)) want.set(r.code, { name: r.name, kind: 'pts_up', close: r.close, pts: r.pts_price })
    }
    const ymd = d || now.toISOString().slice(0, 10).replace(/-/g, '')
    const date = `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`
    const q = new Map((res.stocks || []).map(x => [x.code, x]))
    const rows = []
    for (const [code, w] of want) {
      const x = q.get(code)
      const close = x?.price ?? w.close ?? null, pts = x?.pts_price ?? w.pts ?? null
      rows.push({ doc_id: `${date}-${code}`, code, name: x?.name || w.name, kind: w.kind, ...(limitUp.has(code) ? { limit_up: true } : {}), ...(w.revise_pct != null ? { revise_pct: w.revise_pct } : {}), close, pts, pts_time: x?.pts_time ?? null, pts_pct: close && pts ? Math.round((pts / close - 1) * 10000) / 100 : null })
    }
    console.log(JSON.stringify({ date, slot, field: 's' + slot.replace(':', ''), note: '株探の PTS は15分以上遅れ。翌日の夜に --now <コード> の open・high・low・price（引け後は終値）を next_open・next_high・next_low・next_close として足す', rows }, null, 2))
    return
  }
  if (args.includes('--pts')) {
    const ptsCodes = args.filter(a => !a.startsWith('--')).map(a => a.toUpperCase())
    const badPts = ptsCodes.filter(c => !isTseCode(c))
    if (badPts.length) {
      console.error(`銘柄コードの形が違います: ${badPts.join(', ')}（例: 7203, 285A）`)
      process.exit(1)
    }
    console.log(JSON.stringify(await fetchPts(ptsCodes, { ranking: !args.includes('--no-ranking') }), null, 2))
    return
  }
  const codes = args.filter(a => !a.startsWith('--')).map(a => a.toUpperCase())
  if (!codes.length) {
    console.error('使い方: node .claude/scripts/kabu-lens.mjs <銘柄コード...> [--no-save] [--backtest]\n        node .claude/scripts/kabu-lens.mjs --evaluate <signals.json>\n        node .claude/scripts/kabu-lens.mjs --pts <銘柄コード...> [--no-ranking]\n        node .claude/scripts/kabu-lens.mjs --now <銘柄コード...>\n        node .claude/scripts/kabu-lens.mjs --chase [銘柄コード...]')
    process.exit(1)
  }
  const bad = codes.filter(c => !isTseCode(c))
  if (bad.length) {
    console.error(`銘柄コードの形が違います: ${bad.join(', ')}（例: 7203, 285A）`)
    process.exit(1)
  }
  let bench = []
  try {
    bench = (await fetchYahoo('1306.T')).bars
  } catch (e) {
    console.error(`注意: 指数(1306)を取得できず、相対強度は null になります: ${e.message}`)
  }
  if (args.includes('--backtest')) return runBacktest(codes, bench, args.includes('--trades'))
  const out = []
  for (const code of codes) {
    try {
      const d = await fetchYahoo(`${code}.T`)
      const packet = analyze(d.bars, bench, { symbol: `TSE:${code}`, name: d.name, currency: d.currency, benchmark: 'TSE:1306' })
      packet.generated_at = new Date().toISOString().slice(0, 19) + 'Z'
      packet.unconfirmed_bar_dropped = d.droppedUnconfirmed
      if (save) {
        mkdirSync('kabu-lens/packets/latest', { recursive: true })
        writeFileSync(`kabu-lens/packets/latest/TSE_${code}_D.json`, JSON.stringify(packet, null, 2), 'utf-8')
      }
      out.push(packet)
    } catch (e) {
      out.push({ symbol: `TSE:${code}`, error: e.message })
    }
  }
  console.log(JSON.stringify(out.length === 1 ? out[0] : out, null, 2))
  if (out.some(p => p.error)) process.exitCode = 1
}

// 過去約3年の足で、買い候補のルールの成績を出す
async function runBacktest(codes, bench, withTrades) {
  const all = { passed: [], blocked: [] }
  const errors = []
  for (const code of codes) {
    try {
      const d = await fetchYahoo(`${code}.T`)
      const r = backtest(d.bars, bench)
      for (const k of ['passed', 'blocked']) all[k].push(...r[k].map(x => ({ code, ...x })))
    } catch (e) {
      errors.push(e.message)
    }
  }
  const by = (list, f) => Object.fromEntries([...new Set(list.map(f))].sort().map(k => [k, summarize(list.filter(x => f(x) === k))]))
  const out = {
    codes: codes.length,
    errors,
    assumptions: `翌営業日の始値で買う（終値より+${DEFAULTS.trackGapPct}%超なら見送り）。損切り=終値−${DEFAULTS.stopAtr}×ATR、目標=買値+損切り幅×${DEFAULTS.trackRR}、${DEFAULTS.trackMaxBars}営業日で決着しなければ終値で手じまい。手数料・税は含まない`,
    passed: summarize(all.passed),
    passed_by_kind: by(all.passed, x => x.kind),
    passed_by_kind_first_half: by(all.passed.filter(x => x.signalDate < '2022'), x => x.kind),
    passed_by_kind_second_half: by(all.passed.filter(x => x.signalDate >= '2022'), x => x.kind),
    passed_by_year: by(all.passed, x => x.signalDate.slice(0, 4)),
    blocked: summarize(all.blocked),
    blocked_by_reason: by(all.blocked, x => x.reason)
  }
  if (withTrades) out.trades = all
  console.log(JSON.stringify(out, null, 2))
}

// 記録した買い候補（[{id, code, date, stop, kind}]）が、その後どうなったかを出す
async function evaluateFile(file) {
  if (!file) {
    console.error('使い方: node .claude/scripts/kabu-lens.mjs --evaluate <signals.json>')
    process.exit(1)
  }
  const sigs = JSON.parse(readFileSync(file, 'utf-8'))
  const cache = new Map()
  const codes = [...new Set(sigs.map(sg => String(sg.code || '').toUpperCase()).filter(isTseCode))]
  for (let k = 0; k < codes.length; k += 8) {
    await Promise.all(codes.slice(k, k + 8).map(async (c) => {
      try {
        cache.set(c, (await fetchYahoo(`${c}.T`)).bars)
      } catch {
        /* あとで1件ずつ取り直す */
      }
    }))
  }
  const out = []
  for (const sg of sigs) {
    const code = String(sg.code || '').toUpperCase()
    try {
      if (!isTseCode(code)) throw new Error(`銘柄コードの形が違います: ${code}`)
      if (!cache.has(code)) cache.set(code, (await fetchYahoo(`${code}.T`)).bars)
      const bars = cache.get(code)
      const i = bars.findIndex(b => b.date === sg.date)
      if (i < 0) throw new Error(`${sg.date} の足が見つかりません`)
      if (!(sg.stop > 0)) throw new Error('stop がありません')
      const r = evaluateSignal(bars, i, Number(sg.stop), exitFor(sg.kind))
      delete r.exitIdx
      out.push({ id: sg.id, code, ...r })
    } catch (e) {
      out.push({ id: sg.id, code, error: e.message })
    }
  }
  console.log(JSON.stringify(out, null, 2))
}

// CLI として直接実行されたときだけ動く（テストから import されたときは動かない）
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch((e) => {
    console.error(e.message)
    process.exit(1)
  })
}
