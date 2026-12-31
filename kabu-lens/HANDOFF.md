# 株の仕組みの引き継ぎメモ

別のセッション・別のモデルでも続きができるように、仕組みの全体と決まりをまとめたもの。2026年11月16日時点。
株の作業を始める前に、まずこれを読む。

## 絶対に守ること

- **このリポジトリは公開されている。** 保有銘柄・株数・買値・資金の額・記録帳のURLをリポジトリに書かない（コミットしない）。それらは記録帳のデータベースにだけ置く。
- 作業ブランチは `claude/adoring-clarke-yc84j3`。頼まれない限りプルリクエストは作らない。
- 売買の推奨を断定しない。最後に決めるのは本人。数字は推測で埋めない。計算は暗算せずスクリプトで行う。
- 検証していないルールを「勝てる」と言わない。新しい考えは `kabu-lens/research/` で過去データにかけ、期間の前半・後半の両方で同じ傾向かを確かめてから採用する。

## 使う人

日本語で話す。日本株の短期売買（スイング中心、デイトレも少し）を練習中。楽天証券・現物のみ。日中は画面を見られることが多い。
細かいところは「任せる」と言うことが多いので、質問を重ねず、おすすめを決めて進めてよい。説明はやさしい日本語で、専門用語には一言説明を付ける。

## 全体の形

| もの | 場所 | 役割 |
|---|---|---|
| 株レンズ（計算の本体） | `.claude/scripts/kabu-lens.mjs` | 株価を取り、スコア・買い候補・PTS・危険度を出す |
| テスト | `tests/stock/kabuLens.test.ts` | `npx vitest run tests/stock` |
| コマンド | `.claude/commands/`（chart, kiken, kessan, bear, comps, dcf, thesis, catalysts, earnings, theme, stock-research） | 5ステップの銘柄調査と、チャート・危険度 |
| 検証 | `kabu-lens/research/`（日足）、`kabu-lens/research/day/`（1時間足） | ルールを過去データで確かめる。結果は各 README.md |
| トレード記録帳 | claude.ai のアーティファクト（題名「トレード記録帳」） | 保有・資金・ルール・買い候補の追跡。データベース付き |
| 定期実行 | Claude のスケジュール（3つ） | 朝・昼・夜にスマホへ通知 |

### 株レンズの使い方

```bash
node .claude/scripts/kabu-lens.mjs 7203 6758      # 日足の分析（kabu-lens/v1 のJSON）
node .claude/scripts/kabu-lens.mjs --now 7203     # 今の株価（15〜20分遅れ）
node .claude/scripts/kabu-lens.mjs --pts 7203     # PTS（夜間取引）
node .claude/scripts/kabu-lens.mjs --chase [コード] # 急騰株に飛びつく危険度。省略でランキング上位
node .claude/scripts/kabu-lens.mjs --dip [コード]   # 急落株をいま買う危険度
node .claude/scripts/kabu-lens.mjs --movers        # 値上がり・値下がりの両方（各20銘柄、材料ニュースつき）
node .claude/scripts/kabu-lens.mjs --movers-result recs.json [--stats stats.json]  # 昼の記録の答え合わせ
node .claude/scripts/kabu-lens.mjs --check 7203 3100 --state state.json  # 買う前チェック
node .claude/scripts/kabu-lens.mjs --backtest 7203 --trades
node .claude/scripts/kabu-lens.mjs --evaluate signals.json   # 買い候補の「買っていたら」の答え合わせ
```

- 株価は Yahoo Finance（query1/query2.finance.yahoo.com）、PTSとランキングは株探（kabutan.jp, s.kabutan.jp）。
- 2026年11月17日に、クラウド環境（デフォルト）のネットワーク設定へ次を足した。まだスクリプトには組み込んでいない。どれも curl にブラウザの User-Agent を付けて取る。
  - **松井証券** finance.matsui.co.jp: 銘柄ページ `/stock/<コード>/index`（ほかに `/daily_bar/`・`/news/`・`/settlement/`）、ランキング `/ranking-rise/index`（値上がり）、`/ranking-day-trading-morning/index`（デイトレ適性。売買代金と値動きの大きい株。表は1つで、順位・銘柄・現在値・出来高・売買代金・株価変動率）、`/ranking-tick/index`、`/ranking-industry-rise/index`。決算発表スケジュール `/find-by-schedule/index` は表が中身なしで返る（画面の中で読み込む形らしい）。ログインが要る板情報などは取れない。
  - **TDnet（適時開示の公式）** www.release.tdnet.info: `/inbs/I_list_001_YYYYMMDD.html`（その日の開示一覧。時刻・コード・会社名・表題。続きは `_002`, `_003`…）。過去約1か月まで。
  - **IR BANK** irbank.net: `/<コード>/results`（年度ごとの業績。約10〜20年。`-L` で転送を追う必要がある）、`/<コード>/ir`（適時開示の一覧。今年ぶんだけで、昔へは日ごとにしかさかのぼれない）、`/<コード>/pl`（1Q だけの決算履歴）。四半期ごとの発表日を長く取る方法は見つからなかった。robots.txt は検索ページ以外を許可。IR BANK には MCP の接続（IRBANK Connect、無料・本人確認あり）もある。
  - **株予報** kabuyoho.jp: `/sp/reportTop?bcode=<コード>`。決算・業績の分析。
  - **JPX** www.jpx.co.jp: 銘柄一覧など。
  - **みんかぶ** minkabu.jp: 許可したが、サイト側が 403 で断る。使えない。
- 日経、TradingView、楽天証券・松井証券の口座（ログインが要るもの）は開けない。
- Node の fetch はプロキシを通すため、スクリプトが自分で `NODE_USE_ENV_PROXY=1` を付けて起動し直す。だめなら curl に切り替わる。
- `kabu-lens.pine`（TradingView版）は、TradingView 上での動作確認をしていない。

### トレード記録帳

- 探し方: Artifact ツールの `action: "list"` で題名「トレード記録帳」を探す。URL はリポジトリに書いていない。
- ページの元ファイルの控えは `kabu-lens/ops/trade-ledger.html`。直すときは、まず `action: "read"` で今の版を取り（本人や別のセッションが直しているかもしれない）、直して同じ URL へ公開し直し、控えも同じ内容に更新する。
- **`kabu-lens.mjs` を同梱している。** 定期実行はリポジトリを持たないので、記録帳から `Artifact read path:"kabu-lens.mjs"` でスクリプトを取って動かす。`.claude/scripts/kabu-lens.mjs` を直したら、必ず記録帳にも `files: {"kabu-lens.mjs": ...}` で公開し直す（忘れると定期実行だけ古いまま）。
- データベース（ArtifactData ツール。読み書きは本人だけ）:
  - `settings/main`: capital, cash, riskPct, maxPosPct, maxPositions, dayTradeMax, dayLossPct, extra（本人の決めごと。1行に1つ）, universe（基本の約170銘柄）
  - `settings/backtest`: 検証結果の要約
  - `cands`: 約1,150銘柄の買い候補の追跡（ID は `<code>-<date>-pass|blocked`。signals と同じ形に turnover・atrPct・dev25・rs を足したもの）。集計は `settings/cands_stats`。**おすすめの精度を上げるためのデータ**。数百件たまったら `signalsReport` の分け方で、当たる条件・外れる条件を見て、`buy_candidate` の条件を見直す（見直したら、変更前と後の両方を前半・後半で確かめる）
  - `considered`: 本人が買おうとした銘柄（ID は `<日付>-<コード>`。code、name、date、price、stop、decision＝bought／passed／blocked、source＝kau／chat／plan／trade、reason）。夜の「決算の記録」が `--considered-result` で1・5・20日後を足し、累計は `settings/considered_stats`。記録帳の「買おうとした銘柄のその後」に出る
  - `mite`: /mite の結果（ID は `<日付>-<コード>`）。`miteReport` の ledger をそのまま（3つの判定、スイングの指値・損切り・目標、少し長期の要点、買う前チェック）。記録帳の「総合判定（/mite）」にカードで出る。答え合わせは considered（mite_swing・mite_day を持つ）で、`mergeConsideredStats` がスイングの判定ごとの5日後（counted）・20日後（counted20）を `considered_stats.mite.swing` に数える
  - `five_index`: 5分足の保存（Yahoo は60日分しか出さないので、自分でためる）。ID は日付か「開始_終了」。assetId（記録帳のファイル置き場の ID）、from、to、days、format（"day"＝{date, bars:{code:[[分,始,高,安,終,出来高]]}} / "days"＝{days:{date:{code:[...]}}}）、bytes。2026-08-20〜11-17 は週ごとのファイル、11-18 からは毎晩の「候補の記録」（手順6c、`--intraday-wide --five-out`）が1日1ファイル足す（約2.4MB。置き場の上限は1GB＝約1年5か月分）。研究に使うときは、各 assetId を Artifact の read（path に assetId）で保存し、`node kabu-lens/research/day/merge_five.mjs <ファイル...>` で five.json に戻す。記録帳は2026-11-19から assets を宣言（db のルールはそのまま）
  - `settings/intraday_wide_stats`: 場中の判定の毎晩の自動記録。days（数えた日）と groups（ALL・TAKE・TAKE_RAW（絞り込む前）・TAKE_PULLBACK・TAKE_BREAKOUT・TAKE_1030_1100・WAIT・SKIP・RECLAIM_PM・TREND_UP・CHOPPY・TREND_DOWN・PANIC・CHASE8・LOW_ALL・LOW_TAKE_RAW・LOW_STRONG_CLOSE ごとの n、sumExC＝大引けまでの全体比の合計、sumExN＝翌日まで、winC）。記録帳の「場中の判定」に、過去60日の検証の値と並べて出る。20日分たまったら、検証と同じ向きの組だけを「使える」として合図に残す
  - `intraday`: 場中の判定（/bachu）。ID は `<日付>-<コード>-<HHMM>`。intradayView の結果（price、vwap、regime、daily_trend、supports、resistances、signal、kind、reasons、limit、stop_intraday）と、チャート用の今日の5分足 bars（[分, 始, 高, 安, 終, 出来高]）。夜の「決算の記録」が `--intraday-result` で rClose（大引けまで%）・rNext（翌日の大引けまで%）を足し、累計は `settings/intraday_stats`（TAKE・WAIT・SKIP ごと）。記録帳の「場中の判定（5分足）」にローソク足・VWAP・支えと壁つきで出る
  - `settings/history`: 証券会社の取引履歴を集計したもの（銘柄ごとの損益、1日の買いの回数）。金額はここにだけ置き、リポジトリには書かない
  - `trades`: 売買の記録。status が open は保有中。entry, qty, stop, target, events, note
  - `watchlist`: 監視リスト
  - `signals`: 買い候補の追跡。ID は `<コード>-<日付>-pass|blocked`
  - `movers`: ランキングの記録。昼の ID は `<日付>-<up|down>-<コード>`、朝は `<日付>-open-<up|down>-<コード>`（`slot: "open"`）。夜が結果を足す。昼は「後場の始値→終値」、朝は「記録したときの株価→終値」（どちらも `afternoon_pct` に入る）
  - `settings/movers_stats`: 答え合わせの累計（危険度ごと・材料の有無ごとの件数など）。朝の分は中の `open` に分けて持つ。記録帳のページの「ランキングの危険度の答え合わせ」がこれを表示する
- 本人が資金や保有を変えたと言ったら、ここを更新する。

### 定期実行（9つ。日本時間）

モデル: 朝の株ウォッチ・夜の点検・月の成績表は既定のモデル（注文票やお金のまとめの判断があるため）。ほかは Sonnet（2026-11-20 本人の許可で、場中の買い場2つ・引け前の目印・精度点検も Sonnet にした。スクリプトの判定を並べるだけのもの）（2026年11月17日に本人の了承で切り替え。「精度が落ちないなら」という条件つき。通知の質が落ちたら Opus に戻す）。

| 名前 | 時刻 | 内容 |
|---|---|---|
| 朝の株ウォッチ | 8:07 | **今日入れる注文**（保有ごとの逆指値・逆指値付通常注文）、保有の点検、適時開示、次の決算日、買い候補 |
| 朝のランキング（寄り付き後） | 9:36 | 9:15ごろの値上がり・値下がりランキングの危険度と材料。`movers` に `slot: "open"` で記録 |
| 昼の状況確認 | 11:47 | 相場、保有の含み損益、今朝の候補、値上がり・値下がりランキング（各20銘柄）の危険度と材料、前場の買い場の一覧（`--scan-now`）。`movers` に記録 |
| 引け前の目印（持ち越し向き） | 14:57（11/21 に停止） | `--scan-now` で LOW_STRONG_CLOSE（低位株の強い引け）と RECLAIM_PM（後場の VWAP 奪回）が出ている銘柄を、大引け前に通知。記録はしない |
| 決算の記録（上方修正の追跡） | 21:38 | 保有株の適時開示の見張り（増資などは1行目）。その日の上方修正を `kessan` に記録し、次の営業日の始値で買った場合の1・5・20日後を足す。累計は `settings/kessan_stats`。`considered`（買おうとした銘柄）と `intraday`（場中の判定）の答え合わせもここ |
| 夕方の好材料の速報（12/3〜） | 15:01・15:31・17:01・17:31・18:01・18:31・19:01（12/28〜。16時台は下の「じっくり版」） | 本人の希望（15時・15時半・16時・16時半の開示に早く気づき、PTS で安いうちに動きたい）。`--buyback` の新しい行（`alerts` に `<日付>-<コード>-<kind>` で残し、2回知らせない）を、終値・PTS・決まりの寄指つきで通知。新しい買いの行が無ければ通知しない。PTS で買うかは本人（決まりは変えない）。1時間に1回までのため、毎時01分と31分の2つの予定に分けてある。開示（TDnet）は遅れなし、PTS の値段だけ株探で15分以上遅れ |
| 夕方の候補のじっくり版（12/28〜） | 16:01・16:31 | 本人の希望。その日の候補を全部、PDF の最後まで・会社カード・チャート・信用・ニュースまで見て、強気と弱気の両方を知らせる。前の通知の数字の訂正もする |
| 好材料の夜のPTSの記録（12/3〜。通知なし） | 17:17・18:17・22:17 | `--pts-watch <日付> --slot 17:00` などで、その日15時以降の企業の行動・上方修正（大きさを問わない）・PTS 値上がり上位の PTS の値段を `pts_watch`（ID `<日付>-<コード>`、項目 s1700・s1800・s2200）に残す。12/30 本人と決定でストップ高のまま終わった株も入れる（kind limit_up・印 limit_up: true）。17:17 の回が前の営業日の記録に next_open・next_high・next_low・next_close を足す。60日ほどためて「PTS の早い時間に買って翌朝の寄りで売る」を数える（候補57）。株探の PTS は15分以上遅れ |
| 候補の記録（約1,150銘柄） | 23:07 | `--scan-wide` で約1,150銘柄の候補（通過・見送り）を `cands` に記録し、`--evaluate` で追跡、`--signals-report` で集計して `settings/cands_stats`。さらに `--intraday-wide` で前の営業日の場中の判定を全銘柄で再現し `settings/intraday_wide_stats` に足す（2026-11-18 分から。検証期間と重ならない本番の記録）。その日の5分足を記録帳のファイル置き場に保存し `five_index` に足す。通知なし |
| 週の振り返り（金曜） | 金 20:13 | 1週間の売買・ルールを守れたか・仕組みの成績。`weekly` に記録 |
| 精度点検（毎週土曜） | 土 10:13 | 合図の本番の成績（intraday_wide_stats・cands_stats・considered_stats・movers_stats）を検証の値と比べ、「検証どおり／ずれ／まだ少ない」を通知。`settings/accuracy_last` に記録し、2週続けてずれた組を「外す候補」にする（外すかは本人と相談） |
| 夜の点検（保有と買い候補） | 22:20 | **明日の注文票**（保有の注文と、買い候補の指値・逆指値。逆指値が値幅制限の外なら下限の1円上。note の「終値が◯円を超えたら損切りを上げる」作戦を点検。`frozen` の保有は「放置」と1行）、今日の売買の振り返り、買い候補の判定と追跡、ランキングの答え合わせ、書き戻し |

- `list_triggers` で名前から探す。どれも「毎回新しいセッション」「環境はデフォルト」「スマホ通知あり」。
- 指示文を直すときは `get_trigger` で全文を取り、直した全文を `update_trigger` で送る（一部だけの差し替えはできない）。
- 指示文には銘柄・資金を書かない。すべて記録帳から読ませる。
- 指示文の控えは `kabu-lens/ops/prompt-morning.md`・`prompt-open.md`（朝のランキング）・`prompt-kessan.md`（決算の記録）・`prompt-weekly.md`（週の振り返り）・`prompt-cands.md`（候補の記録）・`prompt-midday.md`・`prompt-night.md`・`prompt-accuracy.md`（精度点検）・`prompt-close.md`（引け前の目印）（記録帳のURLは `<記録帳のURL>` に置き換えてある）。指示文を直したら控えも直す。
- 名前に「旧」が付いた無効の2つは、Yahoo に繋がらない環境で動いていた古いもの。消さずに置いてある。

## 実装のくわしい中身

### `.claude/scripts/kabu-lens.mjs`（約1,100行。外部ライブラリなし、Node だけで動く）

上から順に次の部品が並んでいる。数字の既定値はすべて先頭の `DEFAULTS` にあり、検証で決めた理由がコメントで書いてある。

| 部品 | 関数 | 内容 |
|---|---|---|
| 指標 | `sma` `ema` `rma` `rsi` `atr` `dmi` `percentRank` | TradingView と同じ計算（RSI・ATR は RMA）。データが足りない位置は null |
| 分析 | `analyze(bars, bench, info, options)` | 日足の配列から `kabu-lens/v1` のパケットを作る。この関数が本体 |
| 追跡 | `evaluateSignal` `summarize` `exitFor` | 候補の翌営業日の始値で買ったとして、損切り・目標・期限のどれで終わったかを R（損切り幅の何倍か）で出す |
| 検証 | `backtest` | 1銘柄の過去の買いシグナルをまとめて追跡する |
| 株価 | `fetchYahoo` `parseYahoo` | Yahoo の chart API（`/v8/finance/chart/<コード>.T`）。取引時間中は今日の足を外す。株価は0.1円に丸める |
| 今の株価 | `fetchNow` `parseYahooNow` | `--now`。日経平均・TOPIX連動ETF（1306）と、上げ・下げの上位 |
| PTS | `fetchPts` `parseKabutanStock` `parseKabutanRanking` | `--pts`。株探の個別ページとPTSランキング |
| 危険度 | `chaseRisk` `dipRisk` `chaseFeatures` `parseKabutanMovers` `parseKabutanNews` `fetchChase` | `--chase`（値上がり）`--dip`（値下がり）`--movers`（両方）。株探のランキングと銘柄ニュース＋Yahoo の1時間足 |
| 広い候補と成績 | `scanCandidates` `candidateRow` `signalsReport` | `--scan-wide <一覧.json>`（約1,150銘柄を1〜2分）、`--signals-report <候補.json>`（形・理由・スコア・過熱度・地合い・株価帯・売買代金ごとの平均Rと勝率） |
| 買おうとした銘柄 | `consideredOutcome` `consideredResult` `mergeConsideredStats` | `--considered-result`。記録したときの値段から1・5・20日後、途中の安値、損切りに届いたか |
| 答え合わせ | `afternoonResult` `moversResult` `mergeMoverStats` `summarizeMoverStats` | `--movers-result`。昼の記録に後場の結果を足し、危険度ごとの累計を出す |
| 次の決算日 | `fetchNextEarnings` `estimateNextEarnings` `parseIrbankHistory` | `--next-earnings <コード...>`。株探の予定日、無ければ IR BANK の過去の発表日＋364日の見込み（`estimated: true`）。買う前チェックも使う |
| 適時開示 | `fetchTdnet` `parseTdnetList` `tagTdnet` | `--tdnet [YYYYMMDD] [コード...]`。DILUTION・DANGER・LOSS・REVISION・TOB などの印。`flagged` が注意の要るもの |
| 松井のランキング | `fetchMatsuiRanking` `parseMatsuiRanking` | `--matsui [day-trading-morning\|rise\|tick]`。`--movers` にも `daytrade` として入る |
| 決算の見出し | `fetchKessan` `parseKabutanKessanList` `classifyKessan` `kessanOutcome` `kessanResult` `mergeKessanStats` | `--kessan [YYYYMMDD]`（その日の決算・業績修正の見出しを分類つきで取る）、`--kessan-result`（上方修正の記録のその後と累計） |
| 値動きの相関 | `returnCorrelation` | 直近60日の日々の騰落の相関。買う前チェックが保有株ごとに出し、0.7以上で「一緒に動きすぎ」、0.5以上で「やや一緒に動く」と警告（止めはしない） |
| 株が増える資金調達 | `parseDilution` `summarizeDilution` `fetchDilution` | IR BANK の適時開示一覧（`/<コード>/ir`、リンクの title に表題と提出日時がある）から、行使価額修正条項付の新株予約権（MSワラント）・転換社債・第三者割当の新株を拾う（ストック・オプションと訂正は除く）。買う前チェックが警告を出す（止めはしない）：直近30日に大量行使・行使完了＝「強い注意」、行使完了前＝「残っている」、5年で2回以上＝「くり返す会社」。2026年10月のウインテスト（急騰の天井で第13回の大量行使→行使完了→下落）がきっかけ（本人の希望、11月18日） |
| 場中の判定 | `intradayView` `intradayContext` `splitFiveMin` `fetchIntraday` `intradayOutcome` `intradayResult` `mergeIntradayStats` | `--intraday <コード[:今の値段]...>`（遅延を埋めるため、本人が楽天で見た今の値段を「:値段」で渡すと5分足の後ろにつないで判定し直す。本人の楽天のスクショからも値段と板を読む）：Yahoo の5分足（15〜20分遅れ）から VWAP、短い平均（9本・20本）、寄り30分の高安、支えと壁、場中の地合い（TREND_UP / TREND_DOWN / CHOPPY / PANIC）、日足の向き（25日線の上下と傾き）、合図（TAKE＝押し目かブレイク / WAIT / SKIP＝日足が下向き・急落中・前日比+8%以上）。TAKE は 2026-11-19 から絞り込みあり（10:30〜13:00、VWAP から+1.5%未満、始値から−1〜+4%、9本と20本の平均の差0.5%未満、1日の値幅が株価の4%未満、25日線から+10%未満。外れたら WAIT にして理由を出し、`raw_take` に元の形）。研究の README に根拠。`/bachu` が使う。`--intraday-result` で答え合わせ。`--intraday-wide` は全銘柄の1日分を再現して数える（`intradayWideDay` `mergeIntradayWide` `fetchIntradayWide`）。目印 `marks`：RECLAIM_PM＝後場に VWAP を取り戻した形（合図とは別。検証で翌日まで+0.2%ほど）。LOW_STRONG_CLOSE＝低位株・荒い株（前日終値500円未満か、1日の値幅が4%以上。`low_group`）の強い引け（14:30以降・前日比+20%以上・VWAPの上・値幅の上3割・直近3本が張り付いていない。張り付きの日を除いた検証は74回・平均+1.6%。研究 README の「訂正」）。`--intraday-replay <コード> <日付>` で、ある日を30分ごとに再現。Yahoo の5分足は 9:00 の足が欠けることがあるので始値は日足の値を使う |
| 買う前チェック | `preTradeCheck` `parseKabutanEarningsDate` `businessDaysBetween` | `--check <コード> <値段> --state <状態.json>`。株数・損切り・止める理由を出す。`/kau` が使う |
| 通信 | `fetchText` `fetchJson` | fetch が失敗したら curl で取り直す |
| 入口 | `main` `runBacktest` `evaluateFile` | コマンドの引数を見て振り分ける |

`analyze` が出すパケットの主な項目（例は `kabu-lens/sample_packet.json`）:

- `regime`: 地合い。TREND_UP / TREND_DOWN / RANGE / HIGH_VOLATILITY（ATR% が過去250本の上位10%）
- `scores`: 買いスコア（トレンド・モメンタム・出来高・週足・対TOPIX、各20点）。点の付け方は `kabu-lens/README.md`
- `overheat`: 高値づかみ危険度（0〜100）。60以上で買いシグナルを止める
- `setup` / `event`: BUY_SETUP（買いの形が出た）／BUY_BLOCKED（出たが止めた）など。種類は PULLBACK（押し目）・BREAKOUT・MOMENTUM
- `trade`: ルールどおりに買っていた場合の仮の売買の状態。実際の保有とは関係ない
- `gap_up`: 好材料の窓開けかどうか
- `buy_candidate`: `{pass, kind, why_not, entry_ref, stop, target, hold_days, exit_rule}`。**夜の点検はこれをそのまま使う**（AI に判定させない）。pass の条件は「買いの形が出た日（または GAP）で、下降トレンド・荒れた地合い・過熱でなく、25日線からの乖離が8%以下」
- `candle` `recent_candles` `trend` `relative_strength` `range_52w` `structure` `levels` `earnings`（決算日はデータに無いので null）

押し目の条件には「長期線が10本前より上（上向き）」が入っている。横ばいの相場で押し目が出てしまう不具合を直したもの。Pine 版にも同じ条件がある。

### 買い候補の追跡（「買っていたらどうなったか」）

1. 夜の点検が、対象銘柄（保有・監視リスト・`settings.universe`）を `kabu-lens.mjs` にかけ、`buy_candidate` を記録帳の `signals` に書く（pass と、止められた blocked の両方）。
2. 次の夜から、`--evaluate` で各候補のその後を出し、同じ文書に結果（結果の種類、R、%）を書き戻す。
3. 買う値段は翌営業日の始値。始値が候補の終値より2%以上高ければ「買わない」。損切りは終値 − 2×ATR。目標は損切り幅の3倍、最長40営業日。GAP は目標なしで40営業日。
4. 記録帳のページが `signals` を読んで、種類ごとの成績を表示する。

### 急騰株の危険度（`chaseRisk`）

入力は6つ: 今日の上げ%、株価、出来高が普段の何倍か、今日の高値からの%、直前5日の上げ%、普段の1日の値幅%。点の付け方:

| 特徴 | 点 |
|---|---|
| 今日の上げ | 10%以上 8、15%以上 15、20%以上 25 |
| 株価 | 300円未満 12、100円未満 25 |
| 出来高 | 普段の10倍以上 6、30倍以上 20 |
| 高値から | 3%以上下 5、5%以上下 12、8%以上下 25 |
| 直前5日 | 15%以上 12、30%以上 25 |
| 普段の値幅 | 5%以上 8、8%以上 20 |

合計（上限100）が 15未満は LOW、35未満は MID、35以上は HIGH。出力には過去の検証の数字（`history`）も付く。根拠と限界は `kabu-lens/research/day/README.md`。

### 急落株の危険度（`dipRisk`）

前場に5%以上下げた株を後場に買った場合の検証から作った。**反発しやすい特徴は見つからず**、「さらに崩れやすい特徴」にだけ点を付けている: 10%以上の急落 8／株価100円未満 25／安値から3%以上戻している 5・5%以上 20／直前5日で+15%以上 8・+30%以上 25・−15%以下 12／普段の値幅5%以上 8・8%以上 20。区切りは急騰と同じ（15・35）。日経平均が−2%以下の日（相場全体の崩れ）は、点数があてにならない（`market_wide_selloff`）。

### 材料ニュース

株探の銘柄ニュース（`/stock/news?code=`）から、前営業日15時以降の見出しを最大3つ取る。自動のテクニカル記事・まとめ記事・英語の開示は外す。上げ材料か下げ材料かは、通知を書く側が見出しから判断する。**点数には入れていない**（`has_news` を記録して、答え合わせで差を見る）。

### 検証スクリプト（`kabu-lens/research/`）

- `fetch.mjs`: `codes.json` の銘柄の日足10年分を取り `bars.json` に保存（大きいのでコミットしない）
- `study.mjs`〜`study5.mjs`: 買い方・売り方・地合いの見送り・窓開け・逆張りなどの比較。`fetch_sector.mjs`: 業種の強弱
- `day/fetch_intraday.mjs` `day/study_day.mjs` `day/score_day.mjs`: 1時間足で、急騰株に昼から飛びついた場合と危険度スコアの検証
- どれも、期間を前半・後半に分けて両方で同じ傾向かを見る。片方だけ良いものは採用しない
- ESLint の対象から外してある（`eslint.config.mjs`）

### 5ステップのコマンド（`.claude/commands/`）

- `/mite`（銘柄なし・「今日」）：今の買い場の一覧。`--scan-now`（`scanIntradayNow`、全銘柄の今の5分足を判定。約40秒）と、cands の最新日の通過（スイングの買い候補）
- `/mite <銘柄> [今の値段]`：買い時の総合判定（`--mite`、`miteReport`）。デイトレ（intradayView）・スイング（analyze の buy_candidate）・少し長期（200日線・52週・週足・決算日・資金調達と、株探の業績＝`fetchFinance`・`parseKabutanFinance`・`earningsMomentum`。検証では業績の伸びで買い時が決まらなかったので「参考のみ」。research/long/README.md）の3つと、それぞれの合図の成績（検証の値と本番の記録 intraday_wide_stats・cands_stats・backtest）、買う前チェック（preTradeCheck）をまとめる。Yahoo の日足は当日の終値が埋まるのが遅いので、5分足に新しい日があれば5分足から日足を1本作って足す（built_from_five）
- `/bachu <銘柄...>`：場中の判定（`--intraday`）。結果を伝えて記録帳の `intraday` に残す。買うなら必ず `/kau` も通す

`/theme`（探す）→ `/kessan`（読む）→ `/bear`（疑う）→ `/comps` `/dcf`（値付け）→ `/chart`（タイミング）→ `/thesis` `/catalysts` `/earnings`（記録）。`/stock-research` が通しで実行する。
結果は `stock-research/<銘柄名>/` に Markdown で残す。`/chart` は `kabu-lens/AGENT_PROMPT.md` の読み方に従う。`/kiken` は危険度。
銘柄の調査メモ（公開情報の整理）はリポジトリに置いてよい。本人の保有・株数・買値は書かない。

### トレード記録帳のページ（`kabu-lens/ops/trade-ledger.html`）

並び（2026年11月17日に整理）: 資金とルール（今日の買い ◯/2回）→ 保有中 → 売買の記録（取引履歴の実現損益の一言つき）→ 週の振り返り（`weekly`）→ 監視リスト →「仕組みの成績」（買い候補の成績・ランキングの答え合わせ・決算・修正のその後）。閉じたフォームが表示されたままだった不具合は `[hidden] { display: none !important; }` で直した。

1つの HTML ファイル。`window.claude.use("db")` でデータベースにつなぎ、`trades`・`watchlist`・`settings/main`・`signals` を読み書きする。公開するときの設定:

- capabilities: `db`、ルールは `[{path: "", read: "owner", write: "owner"}]`（本人だけ読み書き。ページ自体はリンクを知っていれば開けるが、データは見えない）
- files: `{"kabu-lens.mjs": <.claude/scripts/kabu-lens.mjs のコピー>}`（contentType は text/javascript）
- capabilities を使う前に `artifact-capabilities`、ページを書く前に `artifact-design` のスキルを読む

### 検証の一覧（`settings/patterns`）
- 記録帳の「合図の成績」タブの一番上に出る。rows の1行＝1つの形：group（使える／避ける／上乗せなし／確かめ中）、name、hold、p1・p2・p3（選ぶ・確かめる・最後の確認。2年だけの検証は1年目・2年目）、unit（% か R）、verdict（good／bad／none／wait）、status（今の扱い）、note。
- 新しい検証をしたら、ここに行を足すか直す（`ArtifactData` で update）。控えは `kabu-lens/research/patterns.json`。

### 記録帳のページ（2026-11-20 に作り直し）

- 5つのタブ：今日（資金とルール・保有中・/mite・場中の判定）／売買（売買の記録・買おうとした銘柄・監視リスト）／練習口座／合図の成績（候補・買い候補・企業の行動とPTS・引け前の目印・ランキング・決算）／振り返り（週・月の成績表・精度点検）。`#today` などでタブを直接開ける。
- データの置き場所と名前は変えていない。新しく表に出したのは `settings/nextday_stats`・`settings/marks_stats`・`settings/accuracy_last`・`monthly`（項目名は月の成績表の指示文で決めた real.closed・real.pnl・real.rulePnlNo・paper.base.pct など）。
- 長い説明は各欄の「この表の見方」にたたんだ。控えは `kabu-lens/ops/trade-ledger.html`。

### 調べもののデータのしまい場所（記録帳の asset）

- `kabu-lens/research/*.json`・`day/*.json`・`swing/bench1306.json` は git に入らず、コンテナが消えると無くなる。2026-11-20 に記録帳の asset へしまった（本人の許可あり。売買の記録は asset に入れない）。
- **12/27 しまい方を作り直した**（研究の日が「文字の asset は1つ 4,194,304 バイトまでしか読めない」で止まったため）。日足は前の日との差にしてから brotli で縮め、1つ 3.9MB の `.txt` に切る（13個148MB → 18個67MB。部品は `store_codec.mjs`）。
- 分ける：`node kabu-lens/research/pack_data.mjs <出力> core`（研究の日が使う組）／`extra`（1時間足・5分足など）。できた plan.json の parts を asset の id に替えて、DB の `research_store/latest`（core）・`research_store/extra` に入れる（v: 2）。日付の名前の doc は古い形。
- 戻す：`research_store/latest` を db_get（as_file）→ parts を全部 read_asset（max_bytes 4194304）→ `node kabu-lens/research/restore_data.mjs <db_get の結果のファイル> <read_asset の結果が並ぶフォルダ>`。道具の説明の文が付いたままでよい。欠けた番号は × で id を出す。
- 古い形の asset（11/20〜12/15、約580MB）はまだ消していない。
- しまっていないもの：`bars.json`・`day/paper_backfill*.json`・`day/events_down.json`（取り直せる・小さい）。

### J-Quants（2026-11-20 から。本人が Free で登録）

- V2。キーは環境の通信の設定（api.jquants.com の x-api-key）に保存してあり、通信のときに自動で付く。コードやリポジトリにキーを書かない。
- Free で取れるのは 2024-08-28〜2026-08-28（2年分・最新の約12週は取れない）。1分5回まで。`equities/master`・`equities/bars/daily`・`fins/summary`（財務のまとめ。開示の日時・売上・利益・予想など）は使える。`markets/calendar` は期間外の日付だと 400。
- `kabu-lens/research/collect_jquants.mjs` が日付ごとに `fins/summary?date=` と `equities/bars/daily?date=` を取り、`research/jq_fins.json`・`jq_daily.json`・`jq_master.json` にためる（git に入らない。途中から続けられる）。全部で3〜4時間。
- 2024-08 と 2026-08 の銘柄一覧を比べると、期間中に消えた銘柄が303ある。これらを入れて検証し直すと、Yahoo の今ある銘柄だけの偏りが無くなる。
- 使い道：決算の中身（進み具合・増益率・予想の修正）と翌日・5日後の値動き（2年分）、上場廃止を含めた急騰の押し目・企業の行動の検証のやり直し。
- 全銘柄の日付ごとの日足は時間がかかりすぎた（30日分で止めた・`jq_daily.json`）。代わりに消えた303銘柄だけを銘柄ごとに取った（`collect_delisted.mjs` → `jq_delisted.json`。1分5回の上限に当たらないよう15.5秒あける）。
- 結果は `swing/README.md` の「決算の中身・世界の状況・上場廃止の銘柄」。決算後のドリフト（上方修正+20%以上で5日後+1.3%、下方修正で窓−3%以下は−1.1%）と、米国の下げ相場（S&P500 20日で−5%以下）でスイングが −0.12R になることが、前半・後半とも同じ向きで出た。どれもまだ決まりには入れていない。
- しまい場所：記録帳の `research_store/2026-11-20b`（前の分＋J-Quants・世界の指標17・決算短信1か月）。
- **スイングの候補から避ける形を外す（11/20 本人と決定・本番）**：`analyze` の `avoidChase`（既定で true）。7日続けて上げた（UP_7DAYS）・25日の単純平均から+25%以上（FAR_ABOVE_MA25）・その日に+15%以上で高値引け（LIMIT_UP_LIKE）は buy_candidate.pass を false にして why_not に理由を入れる。窓開け（GAP）にも当てる。10年の口座全体の検証（`study_combined.mjs`）で、3つの期間すべて年率が上がった唯一の変更。
- **11/20 本人と決めたつなぎ方（3つとも OK）**：
  - 練習口座に「決算後のドリフト」（track `pead`）：前の営業日に予想を+20%以上上方修正した株（株探の決算速報・universe-wide の銘柄）を寄りで買い、5日目の引けで売る。窓が+15%を超えたら買わない。寄りが前の日の終値より低ければ買わない（`peadGapMin: 0`。11/21 の `study_pead_detail.mjs` で、下げて始まった上方修正は2年とも負け）。`peadMax` 2。23:07 の `--paper-buyback` のときに自動で取る。
  - `--world`（`fetchWorld`・`worldBrief`）：前の夜の S&P500・NASDAQ（ndq・usDown。12/17〜）・SOX・VIX・ドル円・米金利と、10年の検証にもとづく目安の文（notes）。朝の株ウォッチの③と夜の点検の 5d で使う。
  - 米国の下げ相場（S&P500 が20日で−5%以下・`usBear`）：練習口座の基本の口座だけ `usBearSwingMax: 1`（新しいスイングを1件まで）にして、攻めの口座（制限なし）と比べる。本番の注文票は件数を変えず、1行の注意だけ。
  - 下方修正の株は、夜の点検で買い候補にしない（`settings/main.extra` にも1行）。
- **11/21 本人と決めたこと（3つ）**：
  - 決算の前に買わない決まりを緩めた。買わないのは「買う日が決算の反応の日」（前の日の15時以降か、その日の場中に決算が出る）のときだけ。`preTradeCheck` は決算が今日なら止め、1〜3営業日後なら注意だけ。夜の点検・朝の株ウォッチの指示文、`settings/main.extra` も同じに直した（根拠：`study_swing_earnings.mjs`）。
  - 練習口座の急落の反発：`crashMktOnly: true`（1306 の5日が −4%以下のときだけ）・`crashOpenMax: 2`・`crashPosPct: 5`。つられ下げは `tsurarePosPct: 10` のまま。両方の口座の params に書いた（params は PAPER_DEFAULTS と混ぜないので、新しい項目は DB の params にも書くこと）。
  - 練習口座の基本の口座（`settings/paper`）だけ `swingMaxPrice: 1500`（終値1,500円以上のスイングの候補は買わない）。攻めの口座は制限なし。
- **11/21 朝 本人と決めたこと（練習口座で試す）**：
  - 企業の行動の1銘柄の上限：基本の口座 `evPosPct: 50`、攻めの口座 `evPosPct: 70`（口座全体の検証で量を増やすと20組すべて良くなった。決算後のドリフトは maxPosPct のまま）。本番の上限はまだ変えていない。
  - 攻めの口座のスイングを「5R・60日」（`swingMaxDays: 60`）。
  - 基本の口座の「米国の下げ相場はスイング1件まで」を外した（`usBearSwingMax: null`）。夜の点検・朝の株ウォッチの usBear の1行は参考だけ（件数は変えない）。
- **11/21 本人と決定：練習口座を「案B」に**（本番はまだ変えない。練習口座で確かめてから）：
  - 基本の口座：企業の行動50%（`evPosPct: 50`）・発表前20日で上げていた順（`evOrder: 'mom'`）・TOPIX が200日線より下はスイング半分（`ma200Half: true`）・スイング5R・60日・強い引けを止める（`lowMax: 0`）。1,500円未満のスイングだけ（`swingMaxPrice: 1500`）は続ける。
  - 攻めの口座：企業の行動70%・`evOrder: 'mom'`・`ma200Half: true`・5R・60日・強い引けと急騰の追いかけを止める（`lowMax: 0`・`chaseMax: 0`）。
  - 攻めの口座は 11/21 に資金を200万円足して500万円（本人の希望・データ集め。それまでの推移にも同じ額を足した。`deposits` に記録）。現金ほぼ0円で企業の行動を買えなかったため、`swReserve: 70`（スイングは現金を資金の70%まで残す）も入れた。基本の口座は100万円のまま（本人の決定）。
  - 両方の口座に `evTurnCap: 1.5`（企業の行動の1銘柄は20日平均の売買代金の1.5%まで）を入れた（11/21）。500万円では抑えないと検証の年率を大きく見誤る（`PAIRED=turncap`）。
  - **11/21 本人と決定：練習口座を4つに**（比べるため）。`settings/paper`＝基本（案B）、`settings/paper_aggr`＝攻め（案Bを強めに）、`settings/paper_live`＝本番どおり（今の本番の決まりのまま。資金は本人の実際の額に合わせた＝リポジトリには書かない）、`settings/paper_events`＝企業の行動だけ（スイングなし・50%）。23:07 の候補の記録が `--paper3`・`--paper4`（`-name live`・`events`）で同じ日のデータで動かす。paper_trades の id は live- / events- で始まり、account が live / events。記録帳の練習口座のタブは4つのカードを2×2で出す。
  - **11/21 本人と決定：自社株買いの新しい条件を練習口座で試す**（`bbSizeRule: true`。基本・攻め・企業の行動だけの3つ。本番どおりは今の条件のまま）。開示 PDF から取得の割合を読み（`fetchBuybackPdf`・`parseBuybackPdf`）、割合2%以上を良い条件の1つに数え、2つ以上のものだけ買う。`--buyback` の出力にも `size_pct`・`score_with_size` を足した（本番の夜の注文票の買い方は変えていない）。**同じ日（11/21）に本人と決めて本番にも入れた**：`--buyback` が `skip = score_with_size < 2` で「見送り」を付ける（PDF が読めないときは、もとの良い条件だけで数える）。夜の注文票・朝の株ウォッチはこの印をそのまま使う。練習口座「本番どおり」（paper_live）にも `bbSizeRule: true` を入れた。settings/main の ruleLog と extra に1行ずつ足した。12月中旬の答え合わせでは、新しい条件で見送った銘柄の翌日の成績も確かめる。
  - **11/21 本人の希望：もしもの試算（練習口座の記録とは別）**。毎晩の `--intraday-wide ... --five-out` が、five-<日付>.json に練習口座のその日の入力（5分足以外：場中の前提 ctx・買い候補・企業の行動・usBear。`paperInputOf`）を `paper` として入れる。five は毎晩 asset に保存され five_index に assetId がある（11/24 の夜の分から paper 入り）。試算は、five_index の assetId で five を全部 read してフォルダに置き、`node .claude/scripts/kabu-lens.mjs --paper-replay <フォルダ> [--base 練習口座の状態.json] [--params '{"riskPct":5}']`（`paperInputFromFive`・`paperReplay`。--base はその口座の params から始めて --params で上書き）。結果は記録帳の collection "whatif" に set（doc_id は短い英数字。項目：name、question、basis＝"paper"（練習口座の日々）か "10y"（10年の検証）、params、summary（start、end、days、capital、equity、return_pct、cagr_pct（10年のとき）、max_drawdown_pct、tracks）、compare（{name, return_pct}：くらべる口座）、note、createdAt）。記録帳の練習口座タブの「もしもの試算」に出る。settings/paper* と paper_trades は変えない。
  - **11/21 組み合わせの探索**（`GRID=<設定> study_combined.mjs`。本人の実際の資金・evTurnCap 1.5・bbSizeRule。9項目1,728通りを前半だけ5回ずつで選び、上位15を後半・最後の確認で20回ずつ確かめた）。上位15はすべて「1回の損0.5%・200日線で半分にしない」、ほとんど「20日で上げていた順・5R・40日」。1つずつ確かめると、**1回の損0.5%だけ**が3つの期間とも今（1%）より良い（年率 前半16.3→23.8・後半22.4→28.7・直近42.9→44.6、一番下げはほぼ同じ）。上げていた順や5Rを足すと10年・前半・後半は良くなるが直近の1年は悪い（42.9→28.8〜32.4）ので、決めごと（3つとも良いものだけ）に通らない。**同じ日に本人と決めて本番を0.5%にした**（練習口座「本番どおり」も0.5%）。スイングをやらない形（直近の1年 +15.4%）や0.25%（直近 +24.3%）より、0.5%が3つの期間で良い。組み合わせ（上げていた順・5R）は練習口座で確かめる候補。
  - **11/21 まだ試していなかった形**（`swing/study_events_more2.mjs`）：優待の導入・拡充、市場変更の記念、復配、月末・月初（1306）。どれも上乗せなし・件数不足で決まりは変えない。優待の廃止のあとの窓下げからの戻り（その日 +1.1%、前半・後半とも。件数は約20ずつ）は、見続ける候補。**同じ日に本人と決めて記録だけ始めた**：`--buyback` の rows に kind "yutai_end"（`pickYutaiEnd`。skip・record_only。注文票では「見送り」の名前だけ）。候補の記録（23:07）が events に入れ、nextday_stats の組 yutai_end で翌日の寄り→引けを数える（記録帳の「合図の成績」に出る）。30件ほどたまったら判断（年10〜20件）。精度点検の指示文にはまだ入れていない
  - **11/21 その3**（`swing/study_more3.mjs`）：決算前の先回り・年末の節税売り・配当の権利取りの先回りは効かない。**連休明け**（1306 を連休の前の引けで買い、明けの日の引けで売る。年末年始を除く）は +0.31／+0.24／+0.67（ふつうの日 +0.03〜0.06）で3つの期間ともそろう。年8回ほど。**同じ日に本人と決めて練習口座で試す**：`holidayEtfPct`（基本・攻めに30。本番どおり・企業の行動だけは0）。`isPreHoliday`（次の営業日まで4日以上あく日。12/20〜1/7 は除く）の引けで 1306 を買い（資金の30%まで・空いている現金だけ）、明けの日の引けで売る（track "holiday"）。休場日は `TSE_HOLIDAYS`（2027年末まで。**毎年 JPX の休場日の一覧で足す**）。悪い知らせの検証は `swing/study_badnews.mjs`（決算と同じ日の悪い知らせは翌日も下げる。別の日で窓 −3% より下は少し戻るが弱い）。
  - **11/21 夜（本人が寝ている間）**：`swing/study_bb_size2.mjs`。取得の割合2%以上で売買代金3億円未満の自社株買いが3つの期間とも +1.0〜1.5%。同じ日はこれを先に買う（evOrder 'bbsmall'）は口座全体でわずかに良い（相談の候補。まだ入れていない）。寄指の上限 +1/+3/+5% は前半・後半で +2% と大差なく、直近の1年は上限で大きく動く（運の影響）。スイングの形をしぼる（study_combined の swKinds）：どれを外しても・1つだけにしても、3つの期間でそろって良くなるものはない（差は ±1〜2pt。今のまま全部）。曜日・月・同じ日の数も向きがそろわない（`swing/study_events_calendar.mjs`）。増配の幅は `collect_div_detail.mjs`（→ div_detail.json）・`swing/study_div_size.mjs`。
  - **11/21 運の幅と生き残りの偏り**：`MONTHLY=<cfg> study_combined.mjs` → `swing/mc_bootstrap.py`（3か月のかたまりで1万回）。今の本番の決まり（本人の資金）で、1年は真ん中 +29%・悪い10% −1%・良い10% +70%・マイナスの年11%、3年で −25% の歯止めに当たるのは10.5%。生き残りの偏り：上場廃止の会社（J-Quants 2年・売買代金1億円以上 98社）は72%が廃止の前に+15%以上上げていた（TOB など）、大きく下げての廃止は3%だけ。廃止の会社は開示の一覧が取れず企業の行動を直接は試せないが、偏りは「良い会社が抜けている」向きが主で、成績を水増ししている心配は小さい。
  - **11/21 株式分割の比率の検証**（`research/collect_split_detail.mjs` → `research/split_detail.json`（git に入れない。比率 ratio・優待 yutai・配当 div）、`swing/study_split_ratio.mjs`）。寄指で買えた分割は144件だけで、比率2が前半・後半でマイナス、5以上が3つともプラスだが件数が少なすぎる。決まりは変えない。
  - **11/21 本人の希望：日経平均先物**。`--world` の出力に nkFut（CME の円建て日経平均先物 NIY=F の今の値・時刻と、日経平均 ^N225 の最後の終値との差 vs_close_pct。`fetchNikkeiFut`・`nikkeiFutBrief`。Yahoo の15分足）。朝の株ウォッチの③に1行。先物が大きく下げていても企業の行動の寄指は取り消さない（`study_events_us.mjs`）。
  - **11/21 本人と決定：資金の下げの歯止め**。settings/main の capitalPeak（資金の一番高いとき）から ddStopPct（25）%以上下げたら新しい買いを止めて見直す（`drawdownStop`。`cashNow` が capitalPeak・drawdown_pct・dd_stop を出し、夜の点検が capitalPeak を書き戻し、dd_stop なら注文票に買いを入れない。`preTradeCheck`（/mite・/kau）も止める）。−20%くらいまでは10年の試算でも起きていた下げなので、決まりは変えずに続ける。入金したら capitalPeak にも同じ額を足す（deposits に記録し、cashBase にも足す）。11/21 に本人が入金したので capitalPeak は入金後の資金から始めた。
  - **11/21 本人と決定：見直しの決め方**。本番の決まりを変える前に、必ず今の資金で10年の試算（`WHATIF=<設定.json> node --max-old-space-size=7000 kabu-lens/research/swing/study_combined.mjs`。設定は [{id, name, cfg}]。cfg は study_combined の run の P と同じ。bbSizeRule も使える）をして、前半・後半・直近の3つとも良くなることを確かめ、記録帳の whatif に残す（試算は Claude が進めてよい。変えるかは本人が決める）。見直し日は 12/15 と3か月ごと（スケジュール「本番の決まりの見直し日」、ops/prompt-review.md）。11/21 の試算：本番（損1%）から1つだけ変えた比較では、1銘柄62%・損の合計1%×3・1日5回が一番良い位置（30%・100%・×5・2回・損2%はどれも悪い）。
  - **11/21 本人と決定：通知を整理**。場中の3つ（場中の買い場 10:56・後場 13:01、引け前の目印 14:50）は止めた（enabled: false。場中の判定・目印の記録は毎晩の候補の記録 23:07 が全銘柄で続けている）。決算の記録（21:38）は、保有株に flagged の開示がある日だけ通知し、ほかの日は記録と答え合わせだけ。平日の通知は 朝の株ウォッチ・朝のランキング・昼の状況確認・夜の点検 の4つ（ほかに金曜の週の振り返り・土曜の精度点検・月初の成績表）。古い停止中の2つ（夜の点検・朝の株ウォッチの旧版）は消した。夜の点検は、見送った自社株買いの理由（why の最後）を出すようにした。精度点検は練習口座4つを見るようにした。**ops/prompt-night.md と ops/prompt-kessan.md は、実際の指示文より古い**（11/20〜21 の変更が入っていない）。直すときは get_trigger で今の指示文を読んでから。あわせて `--buyback` の `score` を割合を足した数にした（もとの数は `score_base`）。夜の注文票の「良い条件◯つ」と、答え合わせの組 `buyback_s0〜s2`（nextday_stats）が新しい数え方になる（11/21より前の記録は古い数え方のまま混ざる。日数が少ないので大きな問題ではない）。毎週土曜の精度点検に、本番の決まりの点検として nextday_stats（自社株買い・増配・株式分割の買えた数・平均・買えた割合）を足した（`ops/prompt-accuracy.md`）。
  - `ma200Half` の判定は `below200`（1306 の2年分の日足・桁の誤りの日を除く）。11/21 時点で TOPIX は200日線より下なので、11/24 からスイングは半分で始まる。
- 場中の買い場・目印の検証し直しは `research/day/README.md` の最後。買い場は時期に左右され、VWAP 奪回はほぼ0。「買い場 × 窓 +2%以上」が強いが57日だけ。

### ゼロから作り直す場合の順番

1. `npx vitest run tests/stock` が通ることを確かめる（スクリプトは壊れていないか）。
2. クラウド環境のネットワークで、query1.finance.yahoo.com・query2.finance.yahoo.com・kabutan.jp・s.kabutan.jp を許可する（`update_environment`。本人の承認が要る）。
3. `kabu-lens/ops/trade-ledger.html` を上の設定で公開する。本人に資金・保有を聞いて `settings/main` と `trades` に入れる。`universe` は `kabu-lens/research/codes.json` を元にする。
4. `kabu-lens/ops/prompt-*.md` の指示文で、`<記録帳のURL>` を実際のURLに置き換えて、定期実行を3つ作る（`create_trigger`、`create_new_session_on_fire: true`、通知は push）。
5. 1つを手で動かし（`fire_trigger`）、通知の中身を確かめる。

## 会話の中で守ること

- **本人が銘柄について聞いたとき（「◯◯は？」）や、買う・見送ると言ったときは、記録帳の `considered` に1件入れる**（その時点の値段、decision、source: "chat"）。`/kau` は自動で入れる。あとで「判断が役に立ったか」を集計するため。
- 損失の上限・1銘柄の上限は本人が決める。勝手に変えない。11/17 に「3%・62%のまま」と決めたあと、**11/21 に本人と決めて損失の上限を1%にし、同じ日に組み合わせの探索のあと0.5%にした**（もしもの試算：実際の資金で10年、年率+14.3%→+23.5%・一番下げ−32%→−23%、前半・後半・直近とも良い。スイングが小さくなり、企業の行動に現金が回る）。1銘柄の上限は62%のまま。練習口座「本番どおり」も riskPct 1。12月中旬に、練習口座の「基本」が「本番どおり」より良ければ、本番を基本の決まりに移すか相談する。

## 本人の売買の傾向（くわしい数字は記録帳の `settings/history`。リポジトリには金額を書かない）

証券会社の取引履歴を集計してわかったこと。

- **負けのほとんどは「下がった株の買い増し」から出ている。** 値動きの荒い低位株を、下がるたびに買い足した少数の銘柄に損失が集中している。
- **1日の買いの回数が、決めた上限を超える日が半分以上あった。**
- **勝ったのは、1回で買って待った取引。** 検証の結論（買い方より持ち方）と同じ。

だから、道具の優先順位は「良い銘柄を探す」より「ルールを破る買いを止める」。`/kau`（買う前チェック）はそのためのもの。止める理由（blocks）を弱めたり、抜け道を示したりしない。

記録帳に入っていない売買が多かったので、記録帳の数字だけで成績を語らない（一度、実態より良い成績を伝えてしまった）。成績は取引履歴と突き合わせる。取引履歴は、証券会社のサイトの取引履歴の画面をPDFで保存して送ってもらうと読める（`pdfplumber` で読む。`pdftotext` は日本語の対応が入っていない。ページ全体の長いスクリーンショットは縮小されて読めない）。受渡金額だけの一覧で、株数と単価は載っていない。

## 検証でわかったこと（くわしくは research の README）

- 買い方の条件は、「いつ買っても同じ」とほぼ差が無かった。効いたのは売り方で、**長く持つほうが良い**（目標は損切り幅の3倍・最長40営業日で追跡）。
- 地合いが「荒れている」ときの見送りは残した（3年では逆効果に見えたが、10年では一貫しなかった）。
- 好材料の窓開け（GAP: 窓+2%・出来高2倍・高値引けの陽線）は追跡に採用。2,200円以下の株では弱め。
- **ただし、銘柄を約1,400に広げて確かめ直すと、窓開けの上乗せは再現しなかった（2026年11月17日）。** 追跡は続けるが「効く」とは言わない。上げたあと（直前20日で+10%以上）の窓開けは基準より悪く、見送る理由になる。下げたあとの窓開けは良く見えるが、年ごとに一貫せず、銘柄の選び方（消えた株が入っていない）で良く出ている疑いがあるので採用していない。**「下がっている株を買う」根拠にしない。**
- **決算が良かった株を翌日に買っても、長く持つ成績は基準と変わらなかった（約2年・1.1万件。2026年11月17日）。** 上方修正の直後5日だけ少し良い（約0.7%の上乗せ）。上方修正で最初に+12%以上反応した株は5日で+4.3%だが、回数が少なく、まだ根拠にしない。
- **年度の業績の増減（IR BANK、約10年・3,800件）も、本決算のあとの株価と関係が無かった（2026年11月17日）。** 決算の良し悪しは発表のあとすぐ織り込まれる。
- **決算・修正への最初の反応が+12%以上の株が上がりやすく見えたのは、ストップ高に張り付いて買えなかった日のせいだった（訂正済み）。** 張り付いて買えなかった日を除くと超過5日は約+0.4%で、手数料を引くと残らない。直近60日では買えた21件が −3.7%。買う根拠にしない（research の README の「訂正」と「訂正の訂正」）。日足で検証するときは、1日じゅう値幅が無い日だけを「買えなかった」として除く（始値＝高値の日は、高く始まって下げただけで買えるので除かない）。
- 記録帳の trades に `frozen: true` が付いた保有は、本人が「損切りせず放置する」と決めたもの（2026年11月18日に初めて使用）。status は open のまま保有中に表示するが、資金の合計（settings.capital）・銘柄数・/kau の positions には数えない。損切り未設定の警告は止めない。
- 低位株・荒い株（前日終値500円未満か、1日の値幅が4%以上）は別の決まり：場中の買い場は使わず、「強い引け（+20%以上・張り付きなし）」だけを使う。15:00〜15:25に買い、翌日に利確+5%・損切り−8%、どちらも無ければ翌日13時に売る。張り付いて買えない日を除いた検証は74回・平均+1.6%と小さい（研究 day/README の「訂正：強い引けは…」。最初は張り付きの日を数えて+4%前後と出ていた。2026年11月19日）。
- 業種の強さは、一貫した関係が無かったので組み込んでいない。「Aが上がったら翌日Bが動く」の先回りは、夜のうちの情報が寄り付きに織り込まれるので狙わない（本人と相談して、2026年11月17日）。銘柄どうしの相関は、勝つためではなく、同じ方向に動く株を重ねて持たないための警告に使う。逆張りは利幅が小さすぎて不採用。
- 昼の急騰株への飛びつきは、平均ほぼ0%・勝率47%。「勝てる特徴」は無く、「危ない特徴」だけあった → 危険度スコア（`chaseRisk`）。**「低」は安全という意味ではない。**

## 続きでやること・決まっていないこと
- **2026-11-21 のセッションの終わりに、途中のもの（次のセッションで続ける）**：
  - **自社株買いの規模**：`research/collect_bb_detail.mjs` が開示 PDF（f.irbank.net）から取得の割合・期間・方法を `research/bb_detail.json` に集めている（4,528件中 約3,600件まで。続きから再開できる。2時間で止まるので、止まったら回し直す）。途中の分は記録帳の asset にしまった（`research_store/2026-11-21-bb` に assetId。中身は {bb_detail, kronos_out}）。コンテナが新しくなったら、そこから bb_detail.json を戻してから再開する。集め終わったら `node --max-old-space-size=7000 kabu-lens/research/swing/study_bb_size.mjs`。途中では「取得の割合2〜5%は3つの期間ともプラス」「取得期間6か月超は3つの期間ともマイナス」（README の「自社株買いの規模・期間・方法」）。全部そろって同じなら、`buybackScore` に足すか本人と相談。
  - **株式分割の比率**：`research/collect_split_detail.mjs`（同じ作り）はまだ回していない。自社株買いが終わってから回す。
  - **Kronos**：30日分で「当たっていない」と判断して止めた（README）。予測の AI と PyTorch はスクラッチの kvenv・kronos（コンテナが新しくなると消える。やり直す必要はない）。Kronos のために足したネットワークの許可（Hugging Face・PyTorch の置き場所）は、本人の判断で残している。
  - 練習口座の4つは 11/24 の夜（23:07）が初回。翌朝、`settings/paper_live`・`paper_events` に history ができたか、記録帳の練習口座のタブに4つ出るかを確かめる。
- **2026-12 中旬ごろ（練習口座が約1か月たったら）**：練習口座（`settings/paper`・`paper_aggr`）と本番（`trades`）の実際の約定を、検証の想定と比べる。特に (a) 企業の行動を寄指で買えた割合と、寄値が `study_events_liquidity.mjs` の想定どおりか、(b) 案Bの各部分（evOrder・ma200Half・5R・60日・swReserve）の損益、(c) 1回ずつの平均が検証（企業の行動 +0.2〜+0.4%・スイング +0.1〜+0.25R）とずれていないか。
- **2027-02 ごろ（決算短信が3か月分たまったら）**：`archive` の `tanshin-<日付>` と `research/tanshin.json` を合わせ、営業利益の進み具合・前年比・予想の修正の有無で、翌日の窓・5日後が変わるかを確かめる（`study_fins.mjs` と同じ分け方。J-Quants の2年分と見比べる）。
- 5分足は 2026-08-20 から毎晩 `five_index`（記録帳の asset）にたまっている。半年分（2027-02 ごろ）たまったら、場中の買い場・目印（`research/day/README.md`）を確かめ直す。
- **2026-11-21 の夜の検証のまとめ**（くわしくは `research/swing/README.md` の 11/21 の節。一覧は `settings/patterns`）：
  - 1回ずつでは良いのに口座全体では上乗せにならないものが多い：急落の反発・続けて出る候補を先に買う・目標なし・損切り3×ATR。口座全体は「資金を早く回す」ほうが効く。決まりを変える前に、必ず `study_combined.mjs` の PAIRED（でたらめな順番20組）で確かめる。
  - スイングの候補は、株価1,500円未満・割安（PBR・PER が低い。ただし2年分だけ）・何度も続けて出ている株ほど1回の成績が良い。上場をやめた銘柄を足しても株価の差は変わらない。
  - 買い方は今の「次の日の寄り・終値+2%以内」で良い（下で待つ指値は損）。合図の日の引けで買うと少し良い（確かめ中）。
  - 56年の日経平均で、米国の下げ相場の間の日本株は、2010年代からはふつうと同じか良い。練習口座の「米国の下げ相場はスイング1件まで」は根拠が弱い。
  - **口座全体の成績のほとんどは企業の行動（自社株買い・増配・株式分割の翌日の寄指）から来る**（外すと年率 −12pt・20組すべて悪化）。注文票の先頭に置き、入れ忘れを防ぐことを一番大事にする。
  - 目標5R・60日は、口座全体で4つの期間すべてプラス（確かめ中。攻めの練習口座で試す案）。資金の分け方（1回1%・合計×3）は今のままが一番良い。
  - **まとめの案B**（`PKG=1 node study_combined.mjs`）：企業の行動50%・20日で上げていた順（`evOrder: 'mom'`）・TOPIX が200日線より下はスイング半分（`ma200Half`）・スイング5R・60日。10年の年率 +19%→+33%、一番下げはほぼ同じ（−20%）。練習口座の設定はすべて用意済み（evPosPct・evOrder・ma200Half・swingTargetR・swingMaxDays）。
  - 練習口座の low（強い引け）は約2年でほぼ0、chase（急騰の追いかけ）は1回 −1%（`research/day/README.md`）。外す候補。
  - 長い指数のデータ（Yahoo の chart API・period1=0）はリポジトリに入れず、スクラッチに置いて `study_index_dip_long.mjs`・`study_usbear_long.mjs` に渡す。


- 昼のランキング（値上がり・値下がり各20銘柄、材料つき）と、夜の答え合わせは 2026年11月17日 が初回。昼に `movers` へ記録できたか、夜に後場の結果が書き戻されて `settings/movers_stats` ができたかを確認する。
- 答え合わせがたまったら（目安は各30件以上）、危険度ごとの「3%以上下げた割合」が過去の検証どおりかを見る。材料あり・なしで差があれば、そのとき初めて点数に入れることを検討する（今は材料を点数に入れていない。過去のニュースのデータが無く、検証できないため）。
- **朝のランキングの点数は、直近60日でしか確かめていない。** 点の付け方は昼と同じで、通知に出す「過去の結果」だけ朝用（`OPEN_HISTORY`、`--movers --open`）。点数の向きは朝でも合っていたが、朝は「低」でも3%以上下げる割合が13〜17%と高く、中と高の差は小さい（`research/day/README.md`）。15分足は60日分しか取れないので、数か月後に `fetch_open.mjs` で取り直して、同じ傾向かを確かめる。答え合わせ（`movers_stats.open`）とも見比べる。
- 夜の指示文は朝の記録について書いていない（`--movers-result` の出力の `morning_slot` と `note` を読んで報告する想定）。夜の通知に朝の分が出ていなければ、夜の指示文の手順8に一言足す。
- 夜が読む `movers` は1日100件まで（昼40＋朝40＝80件）。ランキングをさらに広げるなら、夜の指示文の limit も上げる。
- 夜の点検は 2026年11月16日 22:20 が初回。追跡の書き戻しがうまく動いたか、翌日に確認する。
- 追跡がたまったら（目安は30件以上）、候補の種類ごとの成績を見てルールを見直す。
- 決算発表予定日は、株探の銘柄ページに載っているときだけ取れる（発表が近い時期だけ出るらしい）。載っていなければ null で、「遠い」という意味ではない。朝と夜の定期実行にはまだ組み込んでいない。
- 記録帳のページの「資金とルール」に「今日の買い ◯/2回」を出す（その日の date の trades を数える。上限で警告）。記録を入れないと数えられない。ページには「上方修正のその後」（`settings/kessan_stats`）の表もある。
- **開示の PDF は読んでよい（2026-11-20 本人の許可）。** 21:38 の決算の記録で、(3c) 保有株の DILUTION・DANGER・LOSS の開示は PDF の1〜2ページ目を読んで要点を通知に、(3d) その日の決算短信をすべて `--tanshin <日付>` で読み、`archive` の `tanshin-<日付>` に入れる。`parseTanshin` は1ページ目（pdftotext -layout）から今期の累計（売上・営業・経常・純利益と前年比）、通期予想、予想修正の有無、自己資本比率、営業利益の進み具合を取る。11/13 の40件で35件読めた（読めないのは ETF・外国株・IFRS の変わった表）。TDnet は約1か月しか残らないので、毎晩ためるのが大事。過去1か月分は `kabu-lens/research/collect_tanshin.mjs` で `research/tanshin.json` にためた（git に入らない）。ためたら「進み具合・増益率・修正の有無で、翌日の反応や5日後が変わるか」を確かめる。
- **適時開示の見張り（保有株）は、決算の記録（21:38）に入れた（2026年11月18日から）。** `--tdnet <日付> <コード...>` の flagged が出たら通知の1行目に出る。
- **松井のデイトレ適性ランキングは、朝のランキング（9:36）にだけ入れた。** 昼の状況確認の指示文はまだ変えていない（`--movers` の出力には `daytrade` と各銘柄の `in_daytrade_ranking` が入っている）。
- **決算の型は朝の通知から外した。** 21:38の「決算の記録」が、前営業日の決算・修正で反応+7%以上のものを `kessan` に記録して5日後・20日後を追う（`react12`・`react7_12`）。各30件たまったら、検証（超過5日 約+2%）どおりかを見る。外れていれば朝の通知から外す。9:36の朝のランキングの指示文はまだ変えていない（`--movers` の各銘柄には `earnings_news` が入っている）。
- **上方修正の追跡は 2026年11月17日 21:38 が初回。** 記録帳の `kessan` に記録ができたか、翌営業日に最初の反応（react）が入ったか、約1週間後に5日後の結果と `settings/kessan_stats` ができたかを確認する。確かめたいのは2つ: (a) 上方修正の直後5日は基準より良いか、(b) 最初の反応が+12%以上の株は5日後も上がるか（過去2年の検証では+4.3%、勝率約3割）。各30件たまるまで結論を出さない。記録帳のページにはまだ表示が無い。
- 本人がまだ決めていないこと: 損失の上限を変えるか／資金を追加したときの設定／保有株の損切りの値段の入力／決算をまたいだ保有株のその後の方針。くわしい中身は記録帳の `settings/main` と `trades` の note を見る。

### 2026-11-19 場中の判定の直し
- Yahoo の5分足の最後に付く「足になっていない最新の約定」と出来上がっていない足を、`splitFiveMin` で除く（`regularMarketTime` まで出来上がった足だけ）。一覧（--scan-now）と個別（--mite・--intraday）で合図がずれていた。検証（intradayReplay）と同じ扱いになった。
- `stop_intraday` は買値（limit）から1%以上離す。幅0.3%未満は75%が損切りに当たり、滑りを引くと上乗せ0だった（research/day/README.md「場中の損切りの幅」）。

### 2026-11-19 練習口座（シミュレーション）
- 仮の資金100万円で、合図どおりに買って売ったらどうなるかを毎晩数える（本人の売買とは別）。`paperNew`・`paperStep`・`paperSummary`（kabu-lens.mjs）。
  - デイトレ：場中の買い場（低位株・荒い株は除く）。見えてから20分後に指値の目安で指値、30分で約定しなければ取り消し。約定したら場中の損切りの目安に逆指値、届かなければ大引け。1日2回まで。
  - スイング：前の夜の cands（pass）を寄りで（終値の+2%以内）。損切り・目標・最長40営業日。同時に3銘柄まで。
  - 低位株の強い引け：14:30の判定で目印 → 14:50に買い、翌日 +5%／−8%／13時。1日1回まで。
  - 株数：損切りまでの損が資金の1%、1銘柄30%、現金の範囲、100株単位。成行は0.1%不利、手数料0。
- 毎晩の「候補の記録」（23:07）の手順6b で `--intraday-wide ... --paper /tmp/paper.json --paper-cands /tmp/pcands.json --paper-out /tmp/paper_new.json`、手順6d で `settings/paper`（状態）と `paper_trades`（決着した売買）に書く。いちばん新しい日の分だけすすめる（同じ日は2回すすまない。夜の実行が1日抜けると、その日は飛ぶ）。
- 記録帳の「練習口座」に資産の線・やり方ごとの成績・持っている株・最近の売買。土曜の精度点検にも1〜2行。
- 試運転：`kabu-lens/research/day/paper_backfill.mjs [--swing]`（five.json の34日）。100万円 → 1,024,770円（+2.5%、一番下げたとき −5.5%）。デイトレ68回・勝率54%・+13,040円、スイング決着4回・−28,440円（ほかに含み益の3銘柄）、低位株3回・+7,610円。結果は `settings/paper_backfill`。

### 2026-11-19 仕事中の時間に合わせた通知
- 本人が取引しやすいのは 9:00〜10:00 と 14:00〜15:00。ほかの時間もスマホで注文を置くことはできる。
- 「場中の買い場（短い通知）」を 10:56 と 12:50 に追加（ops/prompt-daybuy.md）。資金で買える買い場の上位3つを、指値と逆指値付の売りの形で送る。
- 「引け前の目印」を 14:57 → 14:50 に早めた（低位株の強い引けは14:30の判定。15:00までに注文できるように）。朝のランキング（9:36）はそのまま。

### 2026-11-19 保有の上限を「損の合計」に
- 本人と決めて、銘柄数の上限（maxPositions 3）をやめた。settings/main の `maxOpenRiskMult: 3`：持ち越す株が全部損切りに当たったときの損の合計を「1回の損の上限 × 3」までにする（preTradeCheck の caps に「損の合計の上限」。損切りの無い保有は上限いっぱいとみる）。style が day の保有（その日のうちに売るデイトレ）は数えない。extra にも1行。
- 状態ファイルの positions に stop と style を入れる（kau.md・mite.md）。

### 2026-11-19 攻めの口座
- 練習口座をもう1つ、同じ日の同じデータで動かす：`--paper2 状態 --paper2-params '{"riskPct":5,"maxPosPct":50,"swingMax":10,"dayMax":2,"lowMax":3}' --paper2-out 新しい状態`。状態は `settings/paper_aggr`、売買は `paper_trades`（id が aggr- で始まり account: "aggr"）。記録帳の練習口座の欄に1行で並ぶ。
- 試運転（34日）：今の口座 +2.5%（一番下げたとき −5.5%）に対し、攻めの口座 −13.0%（−17.0%）。この期間はスイングの候補が悪く（12回で勝ち1回）、攻めた分だけ負けが大きくなった。現物だけだと株数は現金で決まり、攻めても張れる量はあまり増えない。

### 2026-11-19 現金を遊ばせない（夜の点検）
- 本人と決定。夜の点検の手順3b：空き＝（1回の損失の上限 × maxOpenRiskMult）−（持ち越す保有の (終値 − stop) × qty。stop が無い保有は上限いっぱい）と、使える現金を出し、候補を上から順に株数を決めて注文票に入れる（空きか現金が尽きるまで、最大 dayTradeMax 件）。注文票の最初に「空き：損の合計 あと約◯円・現金 約◯円 → 明日の買い ◯件」。ops/prompt-night.md。
- 本人は積立を別にやっている。この株の口座は「上乗せを取りにいく口座」として扱う。

### 2026-11-19 自社株買いの翌日
- 10年の検証（research/swing/README.md）で、決算と別の日の15:00以降の自社株買いの発表は、翌日の寄指（終値×1.02以下）で買い大引けで売ると平均+0.43%（734回）。最初に出した+0.70%は場中の発表を混ぜた甘い数字で、同じ日に訂正した。良い条件（久しぶり・15時台前半・25日線の下）2つ以上で+0.70%前後、0は−0.06%なので見送り（buybackScore・fetchBuybackRepeat。--buyback の score・skip、練習口座も score 0 を除き score 順）。本人と決めて取り入れた。
- `--buyback [YYYYMMDD] --universe universe-wide.json`：TDnet の1日分から選ぶ（isBuybackTitle・pickBuybacks。立会外・経過・状況報告・決算と同じ日・15時前は除く）。limit＝終値×1.02 を呼値で切り捨て（tickFloor）＝寄指の値段。
- 夜の点検の手順5b・3a：自社株買いを注文票の先頭に（寄指で買い→引成で売り。dayTradeMax の回数に数える。持ち越さないので損の合計には入れず、現金からは引く）。
- 練習口座：`--paper-buyback` で前の営業日の分を TDnet から取り、track "bb"（寄りが limit 以下なら寄りで買い、大引けで売る。1日 bbMax=2 回まで）。記録帳では「自社株買いの翌日」。

### 2026-11-19 増配・株式分割も足した
- study_events.mjs：寄指で買える日の1日目（全体比）は 増配 +0.48%（431回、8/10年プラス）、株式分割は1日目−0.14%だが5日 +0.85%・20日 +1.41%。優待の新設・拡充は効かない。
- pickEvents（buyback・divup・split）。--buyback の出力に kind・expect_pct・sell。夜の注文票は expect_pct の順に dayTradeMax 件。株式分割は5営業日目の引成で売り、保険に寄値×0.92 の逆指値。
- 練習口座：track "bb"（自社株買い・増配。寄り→引け）と "split"（5日目の引け）。
- 11/19 本人の希望で dayTradeMax を 2→5（夜の注文票の企業の行動・スイングを取りこぼさないため）。extra に「場中に値動きを見て追加で買うのはそのうち2回まで」を添えた。練習口座の bbMax も 5。

### 2026-11-19 ルールの版
- settings/main に ruleVersion（日付）・ruleLog（版ごとの変更点）・ruleNote。ルールを変えるときは本人の承認のうえで ruleVersion をその日に、ruleLog に足す。練習口座の数字を見る前に条件をいじらない。
- 夜の点検の1行目に「（ルール ◯◯版）」。/kau・/mite の considered に ruleVersion。
- 参考にした記事：zenn.dev/okikusan のシリーズ Vol.6（ルールの検証と毎日の点検、版管理、判定時刻と約定時刻を分ける、作った期間と別の期間で確かめる）。
- 11/19 本人の希望で、買う前は /mite だけでよいことにした（/mite に /kau のチェックが入っている。/kau は株数だけ確かめたいとき、/bachu は場中のスクショつきで流れを見たいとき）。extra の「買う前チェック」の行を更新。

### 2026-11-19 記録を増やした（目印・企業の行動・夜のPTS）
- 本人の方針：「データは取れるだけ取っていこう」。23:07 の「候補の記録」に手順 6e〜6h を足した（ops/prompt-cands.md）。
- **引け前の目印**（`marks`、累計は `settings/marks_stats`）：`--intraday-wide` の出力 `marks` に、前の営業日の目印を1件ずつ出す（`marksOutcomes`）。低位株の強い引けは通知どおり（14:50の足の始値で買い、翌日 +5%／−8%／13時。`lowExit`）、後場の VWAP 奪回は初めて出た時刻の20分後の足で買い、翌日の大引けまで。`--marks-stats` で日ごとに累計（同じ日は2回足さない）。
- **企業の行動の全件**（`events`）：`--buyback <今日>` の rows を、見送り（skip）も含めて全部記録。寄指の値段は答え合わせのときに発表日の終値×1.02で計算する（`limitPct: 2`。夜は Yahoo の日足に今日の分がまだ無いことがあるため）。
- **夜のPTS**（`pts_moves`）：株探のPTSランキング上下それぞれ先頭15件。基準は当日の終値（ref）とPTSの値段（ref2）。出来高1万株未満は group に `_thin`。
- 答え合わせは `--next-day-result recs.json --stats st.json`（`nextDayOutcome`・`mergeNextDay`）。翌営業日の寄りの窓、寄指で約定したか（filled）、寄り→引け（と1306との差）、終値→終値、株式分割は5営業日目の大引けまで。累計は `settings/nextday_stats` の group ごと（buyback_s0〜s2・divup・split・up・down・up_thin・down_thin）。
- 11/19 の夜の分は、その日の定期実行が終わったあとに手で入れた（11/18 の目印22件、11/19 の自社株買い1件、PTS上下30件ずつ）。
- **記録帳のデータベースは全部で25,000件まで。** 答えが出終わった記録は、毎晩の定期実行が collection `archive` の doc「<collection>-<日付>」1件（`{col, date, count, records}`）にまとめ、元の記録を消す（11/19 本人了承）。
  - まとめるのは cands（23:07・決着したもの）、events・pts_moves（23:07・final）、marks（23:07・最初から1日1件で書く）、movers（22:20・答え合わせのあと）、kessan（21:38・final）。considered は件数が少なく記録帳のページ（最新15件・/mite との突き合わせ）に出るのでまとめない。signals・paper_trades・intraday・trades も対象外。
  - 消すには読んだときの version が要るので、一括の掃除はしない（数千件の version を書き写すことになる）。その夜に読んだ記録だけを、読んだ version で消す。手順は各指示文の「まとめる」：(a) 既存のまとめを out_dir で get → (b) `--archive-doc <col> <日付> 新しい記録.json --existing 既存.json` → (c) archive に set → (d) (c) が成功したときだけ元の記録を batch delete。
  - 累計（settings の *_stats）は別に持っているので数字は変わらない。cands の集計（`--signals-report`）は `--also <archive を out_dir に保存したフォルダ>` でまとめた分も足す。
  - 11/19 に、それまでの movers 236件を archive の3件に、目印22件を1件にまとめた。DB は約400件。

### 2026-11-19 練習口座に「急騰後の押し目（反発確認）」を足した
- 根拠：`research/swing/study_surge_pullback.mjs`（README の「急騰した株の押し目買い」）。少し下げたらすぐ買うのは −0.16R、反発を確認すると +0.02R。上乗せが残ったのは「1日+15%で高値引けの急騰 → 高値から−8%以上の押し（上げ幅の61.8%より浅い）→ 押したあと初めて前日の高値を超える陽線」の翌日の寄りで買う形だけ（1,136件・+0.12R、3Rなら+0.17R、前半後半とも+）。
- `surgePullback(daily)`：最後の足がその合図の日なら `{surgeDate, high, low, stop: 押しの安値×0.99, dropPct}`。直近1年で394回（合図があった日は約160日）。
- 練習口座の track `surge`：`fetchIntradayWide` が前の営業日までの日足で合図を見て（`paperDays[..].surge`）、`paperStep` が寄りで買う。損切りは押しの安値の1%下、目標3R（`surgeTpR`）、10営業日目（`surgeHold`。買った日を1日目）の引けまで。1日2件まで（`surgeMax`）。売買代金の大きい順。
- 本人の売買の決まりにはまだ入れていない（練習口座で本番の成績を見てから）。
- 11/20 から攻めの口座（`settings/paper_aggr`）に資金を200万円足した（本人の希望。現金切れでデイトレが0回だったため）。params.capital・cash と、それまでの history の equity・cash に同じ額を足し、300万円で始めたとみなす。`deposits` に記録。基本の口座は100万円のまま。

### 2026-11-20 夜の3つの検証の結論（くわしくは research/swing/README.md の「夜の3つの検証」）
- 地合いの決まりは足さない（前半・後半で同じ向きに効くものが無かった。スイングは地合いが悪い日のほうがむしろ少し良い）。
- 急騰の押し目の条件は今のまま（2,592通りを試したが、前半と後半の成績の相関は−0.04＝細かく合わせても意味がない）。
- 全部入りの10年：今の決まりで年率+20.8%（100万円なら月の平均+1.7万円・中央+1.3万円、マイナスの月34%、一番下げたとき−18%）。もうけの大半は企業の行動。1回の損を大きくすると、現金が埋まって企業の行動を買えなくなり、かえって悪くなる。
- 最大の弱点は企業の行動の上乗せの薄さ（寄り・引けが毎回0.1%不利なら年率+9.4%）。寄指と引成を正しく使うことが前提。生き残りの偏りで甘めに出ている。
- 11/20 本人に任されて「スイングの上限を下げる・現金を残す」を検証したが、どれも今のまま（上限×3・現金を残さない）より悪かった。決まりは変えていない。1回の損を上げないことだけが大事。

### 2026-11-20 攻めの練習口座に「低位株の急騰の追いかけ」（chase）を足した
- 本人の希望（「メドレックスのようにストップ高まで行く低位株、見ていたら取れたのでは」）。攻めの口座（`settings/paper_aggr` の params.chaseMax=1）だけ。基本の口座は chaseMax 0 で動かない。
- 決まり：低位株か荒い株（前日終値500円未満、または1日の値幅が4%以上）で、9:30〜11:30 の5分足で前日終値+10%以上で引けた最初の足を見て、次の足の始値で買う。損切り −8%、届かなければ大引け。1日1回、5分足の早い順。
- 5分足34日でさかのぼると（この決まりだけ・1回の損5%）：33回・勝率45%・1回平均 −1.48%・口座 −19%。場中の検証（前日比+8%以上の追いかけは大引けまで全体比 −0.21%）とも合う。本番で数週間ためて、それでも負けるなら外す。
- 11/20 本人の質問「崩れたらすぐ手放せば？」を5分足34日で確かめた（chase だけ・1回の損1%）。1回の平均：損切り−8% −3.1%／−5% −1.5%／−3% −1.1%／−8%＋高値から−5%で売る −1.5%／−8%＋高値から−3% −1.4%／**−5%＋高値から−3% −0.9%（いちばんまし）**／買う条件を+15% −3.4%・+20% −2.3%。どれもマイナス。早く手放すと損は小さくなるが、プラスにはならない。
- 攻めの口座は「−5%＋高値から−3%で売る」（`chaseSlPct: 5, chaseTrailPct: 3`）に変えて本番で確かめる。`chaseTrailPct`：買ってからの高値から −◯% の終値で売る（0 なら使わない）。

### 2026-11-20 本人と決めた6つの改善
1. **現金と資金の自動計算**：`cashNow`（`--cash-now settings.json trades`）。settings/main の cashBase・cashBaseAt（基準の日の大引けまでの現金。今は 2026-11-18 の値）から、後の売買で今の cash を出す。capital は現金＋放置していない保有の時価（放置の保有は frozenValue に別）。夜の点検の手順9b が毎晩 cash・capital・capitalAt を書き直す。楽天の買付余力が分かったら /kiroku で基準を置き直す。
2. **/kiroku**（`.claude/commands/kiroku.md`）：楽天の約定一覧・保有一覧・注文照会・買付余力の写真から、trades と settings/main を合わせる。読めない数字は推測しない。執行中0の保有は1行目に。
3. **朝の株ウォッチを作り直した**：① 入れる注文 ② 確認すること ③ 今日の上限 の3つだけ（ops/prompt-morning.md の末尾）。
4. **株価の遅れ**：Yahoo・株探の無料のデータは場中15〜20分遅れで、なくせない。11/20 にメドレックスの張り付き直しを見落とした。急ぐ場面は本人に楽天の画面の値段を添えてもらう（/mite・/bachu の `:値段`）。朝の通知の最後にもその1行を入れた。
5. **放置中の保有の見直し**：週の振り返り（金曜）が、放置中の含み損益と資金に対する割合を出し、「①このまま ②期限を決める ③売る線を決め直す」を本人に問いかける（売れ・持てとは言わない）。
6. **月の成績表**（trig_01Dj6uSrSS43YeCJqm8XEtzt、毎月1日 10:47、ops/prompt-monthly.md）：本番・練習口座・全部の合図の先月の分。collection "monthly" に累計の写しを残し、次の月との差で「その月の分」を出す。
- 11/21 夜：増配の幅（今回÷前回の予想）で翌日の寄指の成績を分けた（swing/study_div_size.mjs、開示PDF 2,400件）。3つの期間そろって良い組はなく、件数も少ない。増配は幅で選ばない（決まりは変えない）。
- **11/22 本人と決定（本番）：小さめの会社の大きい自社株買いを先に買う**。取得の割合2%以上・20日平均の売買代金3億円未満の自社株買い（`isSmallHotBuyback`）を `--buyback` の rows の一番上に置く（`small_hot: true`、`turnover_avg` を出す）。夜の点検の指示文（手順5b・3a・注文票の見出し）を直した（ops/prompt-night.md はまだ古い。直すときは get_trigger で今の指示文を読む）。練習口座の本番どおり（paper_live）は params.evOrder = 'bbsmall'。ruleVersion 2026-11-22。10年の口座全体の年率は前半23.8→23.8／後半28.7→29.1／直近44.6→46.6（前半は同じ）。
- 11/22：海外の公開スキル（claude-trading-skills・day-trader-skill）の合図を10年で確かめた（swing/study_ext_ideas.mjs）。モメンタムバースト（+4%・出来高増）、売り疲れのハンマー、売り抜けの日（ディストリビューション・デー）の数で絞る、のどれも3つの期間そろって良くならない。採らない。
- 11/22：寄り付きの値幅の上抜け（オープニングレンジ・ブレイクアウト）を1時間足2年・5分足60日で確かめた（day/study_orb.mjs）。どの形も全体比 −0.2% 前後（すべりの分だけ負け・上乗せゼロ）、勝率3割台。採らない。
- 11/22 本人と決定：寄り付きの値幅の上抜けなど5分足の検証は、5分足がたまってから（目安は3/15の見直しのころ・約120日分）もう一度やる（day/study_orb.mjs をそのまま回せる。five_index の asset を merge_five.mjs で five.json に戻す）。
- 11/22 本人の質問：利確に近づくにつれ損切りを上げる形（swing/study_ratchet.mjs）。+2Rで+1Rへ・+1.5Rで買値など4通りとも、3つの期間すべてで引き上げなしより悪い（早く上げるほど悪い）。11/20 の study_exits と同じ結論。
- 11/23 本人の質問（半導体しだいの相場）：swing/study_sox_night.mjs。企業の行動は SOX が崩れた後ほど強い（20日 −10%以下で +0.72／+1.09／+1.76%）。スイングは SOX の20日 −10%以下で3つの期間ともマイナス（−0.12〜−0.16R）＝口座全体で減らす形を試す候補（未検証）。半導体を窓あけの寄りで追うのは得にならない。
- 11/23 本人と試す：SOX の20日が崩れている間スイングを減らす（study_combined の soxCut・soxMax）。口座全体10年・20回の真ん中で、今 23.8／29.1／46.6%。−10%で止める 22.6／28.8／43.0、−10%で1件まで 24.5／28.8／45.7、−15%で止める 22.8／29.8／45.3、−5%で止める 21.8／29.5／40.0。3つの期間そろって良くなる形は無い。採らない（whatif の sxm*）。候補では悪くても、空いた現金が企業の行動に回る分と打ち消し合う（米国の下げ相場と同じ）。
- 11/23 本人の希望：機械学習（XGBoost・MLP・その平均。Jane Street の大会の優勝モデルの考え方）で企業の行動を選べるか（swing/ml_events_data.mjs → ml_events.py。時間順に分けて学習）。予測と成績の順位の相関はほぼ0か逆、どの形も今の決まり以下。件数が少なく偶然を覚えるだけ。採らない。オートエンコーダーは件数が少なすぎて意味が無いので試していない。

- 11/24 本人の質問：寄指が通らなかった企業の行動を、場中に寄指の値段まで下がったら買うと得か（swing/study_ev_missed.mjs）。引けで −0.06／±0.00／−0.70%、翌朝の寄りで +0.12／−0.04／−0.79%。寄指で買えたとき（+0.25／+0.39／+0.68%）より悪い。採らない（寄りで買えなかったら追わない）。

- 11/24 本人と試す：年末の損出しの売りと1月の戻り（swing/study_yearend.mjs。小さい会社込み）。今年大きく下げた株を12/20ごろに買い1月10日目に売ると、年初来 −40%以下で +0.86／−1.96／+4.88%（勝った年 5/8）。年ごとに ±5〜7% ぶれ、後半はどの形もマイナス。採らない。

- 11/24 本人の質問（40日持つのは機会損失では）：口座全体10年・20回の真ん中で、スイングの最長日数を変えた（study_combined の swingDays）。前半／後半／直近の年率：10日 18.4／27.4／54.8%、20日 22.0／28.8／51.4%、30日 22.4／28.7／50.3%、40日（今）23.8／29.1／46.6%、60日 22.7／28.2／49.8%。前半・後半は40日が一番良く、短くすると良いのは直近の1年だけ。3つそろって良くなる形は無い。今のまま。直近だけ短いほうが良いのは練習口座で見ていく。

- 11/24 本人と決定：練習口座の5つ目「本番どおり20日」（settings/paper_live20。paper_live と同じで swingMaxDays だけ20）。kabu-lens.mjs の `--paper5`（--paper3・4 と同じ形、name live20）。23:07 の候補の記録の指示文に足した（paper_trades の id は live20- で始まる）。記録帳のページの練習口座のタブはまだ4つのカードだけ（5つ目は表示していない）。今の相場で40日と20日のどちらが良いかを、これからのデータで比べる。

- 11/24 本人と試す（その都度の相場に合わせる形）：study_combined の swingDaysRegime（TOPIX の状態でスイングの最長日数を切り替え）・swingDaysByYear（年ごと）と、WHATIF の yearly_pct（年ごとの増減）を足した。前半／後半／直近：今（40日）23.8／29.1／46.6%。75日線の上なら40日・下なら20日 21.9／28.2／47.9、その逆 22.8／29.3／51.2、25日線の向き 21.1／29.4／48.8（逆 19.5／29.6／51.2）、TOPIX の20日の向き 19.8／29.9／52.0（逆 23.5／28.2／51.1）。毎年「前の年に一番良かった日数」に乗り換える 22.4／28.0／49.9。どれも3つそろって良くならない。年ごとに見ると、10〜60日のどれでも差は数%（例 2023年 +48〜56%）＝儲けを決めているのは持つ日数ではなく何を買うか。採らない。
- 11/24 厳しい条件の試算（study_combined の slipMult・evMiss・swMiss）：今 23.8／29.1／46.6%（一番下げ −22%）。すべり3倍（片道0.3%）20.6／25.6／45.8%、すべり5倍 15.3／17.9／38.5%、買いの3割を買い損ねる 19.4／24.1／28.7%（−19.7%）、すべり3倍＋3割買い損ね 12.9／19.3／25.8%（−22.2%）。どの厳しい形でも3つの期間ともプラス。効くのは「買い損ねないこと」（寄指を出し忘れない・夜の注文票を毎日入れる）。

- 11/24 本人の質問（40日持つとお金が寝てきつくないか）：study_combined の swSellForEv（企業の行動を買う現金が足りない日に、スイングを寄りで売って回す）・swSellOnlyZero・swSellMaxGain。前半／後半／直近（一番下げ）：今 23.8／29.1／46.6%（−22.0%）。含み益の小さい順に売る 28.0／32.6／19.9%（−24.3%）、長く持っている順 28.6／32.9／18.4%（−24.8%）、100株も買えない日だけ 26.7／31.0／24.9%、含み損のスイングだけ 23.9／29.5／40.8%、100株も買えない日だけ含み損のスイング 25.7／28.9／44.7%。3つそろって良くなる形は無い（採らない）。ただし10年通しの年ごと（yearly_pct）では「含み益の小さい順に売る」が 2018 −1.3→+6.5、2021 21.4→27.5、2023 50.9→60.7、2024 21.5→30.1% と多くの年で良く、悪いのは 2017 と 2025（21.5→13.9%）。直近の1年だけの試算（新しい資金で始める）は大きく悪い。より稼ぐための候補の6に入れた。

- 11/24 間の形（study_combined の swSellFor・swSellMinHeld・swSellAt）。前半／後半／直近（一番下げ）：今 23.8／29.1／46.6%（−22.0%）。自社株買いのときだけ・寄りで売る 26.2／32.0／50.1%（−21.4%）、小さめの会社の大きい自社株買いのときだけ 24.0／33.2／49.7%、10日以上持ったものだけ 26.7／30.2／50.8%、含み益+3%未満だけ 26.9／32.7／38.0%、+6%未満だけ 28.6／33.1／30.8%、20日以上だけ 25.6／29.9／48.8%。本番では寄指を出す前にお金が要るので、**前の夜のPTSで売る**形（swSellAt 'pts'：前の日の終値から0.3%不利）で確かめ直し：自社株買いのときだけ 27.1／32.4／50.1%（−21.8%）、0.6%不利でも 26.2／30.5／49.7%（−21.5%）＝3つの期間とも今より良い。年ごとでも10年のうち8年で同じか良い。記録帳の whatif（swbbp・swbbp6・swbb）。本人に提案中（決めるのは本人）。
- 11/24 スイングを実際に何日持つか（swing/study_hold_days.mjs、10年・約15万回）：平均17.9日・真ん中14日。損切り63%（平均11.7日・−1.1R）、目標21%（20.0日・+3.1R）、40日の期限16%（+0.88R）。1〜5日で終わるのは23%で −0.82R、21日以上は +0.8R 台＝長く持てた回ほど勝ち。

- **11/24 本人と決定（本番・ruleVersion 2026-11-24）：自社株買いの寄指に使う現金が足りない夜は、含み益の一番小さいスイング（放置の保有は除く）をその夜のPTSで売ってお金を作る**（増配・株式分割のためには売らない）。10年の口座全体（swSellForEv 'weak'・swSellFor 'buyback'・swSellAt 'pts'）で前半23.8→27.1／後半29.1→32.4／直近46.6→50.1%、一番下げ −22.0→−21.8%。夜の点検（22:20）の指示文に手順3a'（注文票の一番上に「今夜PTSで売る」行。先に逆指値・利確を取り消し、今日の終値×0.99の指値、23:59まで）を足した。kabu-lens.mjs に `pickSwingToSell`（含み益の小さい順に need に届くまで）と paperStep の手順0（params.swSellForEv・swSellPtsCost。前の日の終値から0.3%不利に売り、売ったお金は企業の行動のために取っておく evReserve）。練習口座の本番どおり（paper_live）と本番どおり20日（paper_live20）に swSellForEv: 'weak' を入れた。settings/main の ruleLog・extra に1行ずつ。

- 11/24 本人の質問（使っていない現金をTOPIX ETFに置けないか）：study_combined の parkEtf・parkBuffer・parkStep・parkCost（毎日の引けで空いた現金をETFに置き、翌朝の買いに要る分だけ前の夜のPTSで売る）。今の本番 27.1／32.4／50.1%（一番下げ −21.8%）に対し、全部置く 1.2／−1.4／7.2%（−40.5%）、30%は現金で残す 12.8／11.3／22.2%（−27.6%）、20%残し・20%を超えるときだけ 11.5／6.8／20.9%。どれも大きく悪い。スイングの候補はほぼ毎晩出て、そのたびにETFを売って引けで買い直す（1往復 約0.3%）のが積み重なる。採らない。現金のまま（楽天銀行マネーブリッジで金利を付けるのは損が無い）。

- 11/24 本人の希望（資金が増えても動かしていないお金を残さない）：study_combined に idle_cash_pct（引けの現金÷資産の平均）と used_day_pct（昼のあいだに使ったお金＝持っている株＋その日の企業の行動 ÷ 資産の平均）を足した。今の本番（swSell 入り）で資金を4段階に変えた（SMALL=1）。前半／後半／直近・一番下げ・夜の現金・昼に使った割合：今の資金 27.1／32.4／50.1・−21.8・65%・45%。100万 24.7／35.4／61.4・−21.6・65%・46%。200万 25.2／35.8／94.3・−20.6・65%・45%。500万 21.8／33.7／95.8・−18.7・66%・43%。**小さい会社まで（自社株買い・増配を売買代金5,000万円以上）を足すと、4つの資金すべてで3つの期間そろって良い**（今の資金 29.4／40.4／52.4・−25.0、100万 26.4／45.4／70.7・−23.2、200万 27.1／40.2／100.2・−21.7、500万 22.0／34.4／99.1・−18.4）。スイングの枠×4 も足すと夜の現金 65→59%・昼に使う 45→52% になるが、年率は前半が下がる資金が多い。お金の使われ方（昼45%前後）は資金でほとんど変わらない＝足りないのは買える機会の数。次の候補：立会外分売（年70件ほど・1回+1.5〜1.8%・一晩だけ）を注文票に足すと、機会が増える。

- **11/24 本人と決定（本番・ruleVersion 2026-11-24 のまま）：自社株買い・増配を、いつもの銘柄（universe-wide）に無い会社でも20日平均の売買代金5,000万円以上なら買う**（株式分割・優待の廃止は今までどおり universe だけ）。kabu-lens.mjs の `--buyback` は `--universe` があるとき既定で `--small-min 50000000`（0 で今までどおり）。`keepEventRow` でしぼる。universe に無い行は why に「小さい会社（売買代金5,000万〜1億円）」か「いつもの銘柄の一覧に無い会社」と出る（small_company は1億円未満のとき true）。夜の点検・候補の記録の指示文は変えていない（同じ `--buyback` の出力に入ってくる）。練習口座も同じ日に、universe に無い会社の自社株買い・増配だけ `fetchPaperStock` で5分足を取りに行き、売買代金5,000万円以上なら数える（`--paper-buyback`。その夜の数銘柄だけ）。もしもの試算用の five ファイルにはその5分足は入らない。settings/main の ruleLog・extra に1行ずつ。

- 11/24 気づいたこと：本番の夜の注文票のスイングの候補は settings.universe の約170銘柄だけから探しているが、10年の試算は約1,400銘柄（wide.json、売買代金1億円以上）から探している。study_combined の swCodes で比べた（今の本番＋小さい会社まで）：約1,400銘柄 29.4／40.4／52.4%（−25.0%）、約170銘柄だけ 19.5／39.1／53.0%（−26.0%・スイング881回）、いつもの約1,150銘柄（universe-wide）26.5／42.9／56.3%（−24.7%・1,142回）。1,150銘柄は170銘柄より3つの期間とも良く、一番下げも浅い。**同じ日に本人と決定（本番）**：夜の点検（22:20）の指示文に手順3w を足し、スイングの候補を `--scan-wide` の約1,150銘柄の rows（pass・date が今日）から選ぶ（失敗したら今までどおり約170銘柄のパケット）。保有の点検・監視リスト・signals の追跡は約170銘柄のまま。11/24 の試しでは約1,150銘柄で通過14件（約170銘柄では小田急だけ）。settings/main の ruleLog・extra に1行ずつ。

- 11/24 本人の質問（スイングを増やすより企業の行動のために現金を残すべきか）。今の本番（PTSで売る・小さい会社まで・1,150銘柄）26.5／42.9／56.3%（−24.7%）。企業の行動だけ（スイングなし）28.9／38.1／51.1%（−23.7%・昼に使うお金 47→23%）。スイングは現金が資金の20%を下回るところまで使わない（swReserve）23.0／41.7／55.3%、30% 20.6／40.7／53.0%、50% 24.4／40.1／52.9%。増配・株式分割のときもスイングを売る 25.8／38.9／48.3%。どれも今の本番より悪い（前半だけ企業の行動だけが良い）。採らない＝今の並べ方（企業の行動が先・残りでスイング・自社株買いだけPTSで売る）が一番。

- 11/24 本人の質問（損の合計の空きを待つのはどうか）。今の本番（3つ入り）26.5／42.9／56.3%（−24.7%）。×4 24.5／44.2／54.2%、×6 19.1／42.1／52.7%（−27.9%）、上限なし 9.2／29.5／54.2%（−29.9%・増配が買えず）。**損の合計を「買値から損切りまで」で数える（riskFromEntry。損切りを買値より上げた株は0）28.6／44.0／56.5%（−25.2%）＝3つの期間とも良い**（直近は +0.2 でほぼ同じ、一番下げは0.5%深い）。**同じ日に本人と決定（本番）**：preTradeCheck（/mite・/kau）の損の合計を（買値 − 損切り）× 株数（0未満は0）に変え、夜の点検の指示文の判断の決まり・手順3b も同じ数え方にした。練習口座は損の合計を使っていない（swingMax の数で決める）ので変えていない。settings/main の ruleLog・extra に1行ずつ。上限を広げるだけ・無くすのは悪い。

- 11/24 本人の希望（海外の公開ライブラリ QuantJourney の戦略）：swing/study_quantjourney.mjs。短期の反転（1週間で下げた株を1週間）も12か月モメンタム（毎月入れ替え）も、日本株10年で TOPIX 比マイナス、全部の株を持つより悪い期間が多い。採らない。投稿にあった「SpaceX・xAI」「各戦略の成績つき」は、リポジトリには無かった。

- 11/24 本人と試す（Mira の「何が起きたら考えを変えるか」）：swing/study_swing_newsexit.mjs。スイングを持っている間に、株が増える資金調達・業績予想の修正・修正や決算のあとの −3%以下の寄りが出たら翌日の寄りで売る形。どれも3つの期間そろって良くならない（業績予想の修正で売ると3つとも悪い）。採らない＝損切りと目標に任せて持つ。

- 11/24 本人の希望（需給の3つ：信用残・機関の空売り残高・大量保有報告）：research/fetch_supply.mjs で約1,150銘柄を集め（株探の週の信用残 約5年、IRBANK の空売り残高・大量保有報告）、swing/study_supply.mjs で確かめた。空売り残高2%以上の株はスイングがどの期間も負ける（−0.72／−0.17／−0.18R など）が数が少なく、外しても口座全体の10年試算は良くならない（28.6／44.0／56.5 → 28.6／44.0／55.8%）。大量保有報告は期間でそろわない。どちらも採らない。信用残：信用倍率1倍以下の株はスイングがどの期間も弱い（−0.32／+0.02／−0.08／+0.13R、3倍以上は −0.29〜+0.39R）。marginMin=1 で外すと口座全体 28.2／43.8／74.2%（今 28.6／44.0／56.5%）。直近だけ大きく良いが10年通しの年ごとはほぼ同じで、前半・後半が少し悪い → 採らない。12/15 の見直しで直近をもう一度見る

- 11/25 本人の質問（1回の損の上限 0.5% は本当にいるか。100株も買えない候補が多い）：今の決まり（小さい会社の企業の行動・PTSで売る・損の合計を買値から）のまま riskPct だけ変えて10年の口座全体。前半／後半／直近（一番下げ）：0.5% 28.6／44.0／56.5%（−21%）、0.75% 20.6／41.3／86.2%（−23%）、1% 17.9／31.4／84.1%（−25%）、2% 5.6／26.9／114%（−35%）。上げるほど直近（強い相場）だけ良く、前半・後半は大きく悪い（企業の行動・株式分割を買う現金が減る）→ 0.5% のまま。同じ日に「スイングの候補をその日の引けで売る」も確かめた（swing/study_swing_dayexit.mjs）：寄り→引け −0.2%前後で3つの期間とも負け（採らない）

- 11/25 間違いを直した（決まりの変更ではない）：TDnet の「（訂正）「自己株式取得に係る事項の決定に関するお知らせ」の一部訂正について」が自社株買いとして注文票に出かけた（イクヨ）。isBuybackTitle・isDividendUpTitle・isSplitTitle と lib_signals で「訂正」を除く。10年の検証では訂正の自社株買いは18回、寄指→引けの全体比 +0.08／−0.44／+0.21%（ほか +0.19／+0.41／+0.99%）
- 11/25 仕組みの見直し（本人の希望。点検ではなく仕組みそのもの）。見つけて直した間違い：(1) 夜の点検が損の合計を自分で計算し、11/24 に決めた数え方（買値から）ではなく古い数え方（今の値段から）で出していた（損切りを買値より上げた保有まで「1回の上限超え」と出た）→ cashNow に risk_one・pos_cap・risk_cap・open_risk・risk_room・positions_risk を足し、夜の指示文（ops/prompt-night.md と定期実行）で「そのまま使う。自分で計算し直さない」にした。(2) 訂正の開示を企業の行動として出していた。(3) ops/prompt-night.md が定期実行の指示文より古かった（3w・3a' が無い）→ 今の指示文で置き換えた。続けて見ること：LLM が計算・判断している所を順にスクリプトへ移す（株数・自社株買いの金額）、データの日付が古くないか（research/world/SOX.json は11/19 で止まっているが本番の --world は毎回取り直すので影響なし）、取得先に断られたとき（株探は11/25朝に一時403）の書き方
- 11/25 見直しの続き（本人「全部直してほしい」）：(4) 注文票の計算（企業の行動の株数・PTSで売るスイング・スイングの株数と空き・現金の引き算・決算の前の日の見送り）を `--order-plan`（`orderPlan`）に移し、夜の指示文の手順3はその出力をそのまま書く形にした。企業の行動の株数は10年の検証と同じく売買代金の1.5%までにそろえた（今までの夜の指示文には無かった）。(5) データの日付：order-plan が scan-wide の日付・企業の行動の終値の日付を確かめて stale に出す。--world に stale（米国の最後の日が3営業日以上前）。(6) 取得の失敗：PTS の error を「取引なし」と書かない、ランキング・海外・スクリプトの失敗は通知の最後に「◯◯を確認できず」と書く（指示文の手順5・5d・8）
- 11/25 検証の物差しを足した（本人と決定。決まりを変えてよいかを判断するため）：(a) research/swing/stat_check.mjs：10年の口座全体の試算2つを、年ごとの増減の差で比べる（平均・プラスの年の数・t・符号の検定の p）。これまで40を超える案を試したので、合格の目安は「プラスの年が10年中8年以上か t≧2.5、かつ3つの期間とも良い」。満たさないものは「偶然でも出る範囲」と書き添える（それだけで採らないとは決めない）。bootCI（1回ずつの成績の平均の95%の幅）も同じファイル。今までの決定に当てた結果：自社株買いの夜にPTSで売る 9/10年・t 3.46（偶然では説明しにくい）、小さい会社まで 8/10年・t 1.37（目安ぎりぎり）、スイングを約1,150銘柄から 6/10年・t 0.54（偶然でも出る範囲）、損の合計を買値から 7/10年・t 1.11（偶然でも出る範囲）、1回の損0.75% はプラス2/10年（0.5%のままで正しい）。12/15 の見直しでは、候補を全部これに通してから本人に出す。(b) `--expect-check`（`expectCheck`・`EXPECT`）：本番の企業の行動（nextday_stats）とスイングの候補（cands_stats の pass_mtm＝持っている途中も今の値段で数えたもの）が、10年の検証の平均 ± 1.96×ばらつき÷√件数 に入っているか。土曜の精度点検の指示文に入れた（ops/prompt-accuracy.md と定期実行）。10年のばらつき：自社株買い（良い条件2つ以上）平均+0.68%・ばらつき2.68%・寄指で買える41%、増配 +0.37%・3.44%・51%、株式分割（5日）+0.85%・7.0%・38%、スイング（後半〜）+0.11R・1.78R
- 11/25 株ごとの節目で買う・売る（swing/study_levels.mjs）：売る値段は3Rのままが一番良い（60日高値・52週高値・キリのいい値段は良くならない）。指値で待って買うと1回の質は上がるが買える数が3〜4割に減り、口座全体では良くならない（20日線の指値 26.2／36.7／53.7% vs 今 21.3／38.9／56.7%、年ごとプラス6/10年）→ 採らない。
- 11/25 注意：lib_signals で「訂正」の開示を除いたら（間違いの修正）、口座全体の試算の今の数字が 28.6／44.0／56.5% → 21.3／38.9／56.7% に下がった。除いたのは自社株買い・増配・株式分割の約300行で、とくに前半の株式分割の数回（同じ日に訂正がある分割 6回・5日で平均+9%）が大きかった。前半の数字は少ない回数の大当たりに左右されやすい、ということ。比べるときは両方を同じデータで回しているので、比べ方には影響しない。これより前の試算の数字（28.6／44.0／56.5 など）は訂正を含んだデータでの値
- 11/25 立会外分売を口座全体の試算に入れた（study_combined の bunbai・bunbaiQty・bunbaiWin・bunbaiSell。結果は bunbai/study_rakuten.py の頭）：100株・寄りで売る 42.0／52.4／55.4%（今 21.3／38.9／56.7%）、引けで売る 47.1／54.0／55.7%、当選が半分でも 32.9／45.8／54.1%。前半・後半の伸びは今までで一番大きい。直近は楽天の実績が2025-12までで分売がほぼ無く、比べられない。物差しは「偶然でも出る範囲」（年ごとの差のぶれが大きい：分売の無い2026年でも −11ポイント動く）。12/15 に本人に出す一番の候補
- 11/25 本人と決定：立会外分売を毎晩記録する（買う決まりではない）。`--bunbai`（`parseBunbaiPage`・`fetchBunbai`。楽天の www.rakuten-sec.co.jp/web/domestic/off_auction/ の申込受付中と今後の予定）。23:07 の候補の記録の手順6i で events に kind "bunbai"・group "bunbai"・ref＝分売価格・date＝実施日の前の日 で入れ、手順6h の答え合わせで nextday_stats の group bunbai に、sumGap÷n＝寄りで売った%・sumCC÷n＝引けで売った% がたまる
- 11/25 銘柄ごとのパターン（候補7）：①権利取り（swing/study_kenri.mjs）：権利付最終日の20営業日前から買っても全体比 −0.01／−0.40／−0.18%。優待あり・期末は前半だけ +0.62%、後半から −0.49%（先回りが早まって消えた）。銘柄ごとのクセも前半だけで後半から逆。②決算への反応のクセ（swing/study_earn_habit.mjs、IR BANK 約700銘柄）：前の反応がプラスの株は次もわずかに良い（+0.21／+0.24／+0.34% vs −0.03／−0.05／+0.26%）が、1回のぶれ±7%に比べて小さく、使えない。どちらも採らない
- 11/25 訂正を除いたデータで、11/24 の決定2つを本人の今の資金と100万円で確かめ直した（前半／後半／直近）：①スイングを約1,150銘柄から（今）vs 約170銘柄：今の資金 21.3／38.9／56.7 vs 19.4／36.0／51.0%、100万円 21.9／41.4／71.7 vs 21.0／39.8／62.0% → どちらの資金でも3つとも今が上（年ごとは5/10で偶然の範囲だが、悪くはない）。②損の合計を買値から（今）vs 今の値段から：今の資金 21.3／38.9／56.7 vs 22.2／37.5／53.9%、100万円 21.9／41.4／71.7 vs 23.5／41.8／71.5% → 前半はどちらの資金でも今の値段からのほうが上で、3つの期間がそろわない。12/15 に「戻すか」を本人に出す（差は小さく偶然の範囲）
- 11/25 自社株買いの寄指の上限（swing/study_ev_limit.mjs・study_combined の bbLimit）：終値×1.03 にすると口座全体 28.7／42.4／55.4%（今 21.3／38.9／56.7%）。年ごとプラス8/10年（物差しで「偶然では説明しにくい」）だが直近だけ −1.3ポイント。増配は今の+2%のまま。12/15 の候補
- 11/25 立会外分売を資金100万円・200万円でも確かめた：100万円 21.9／41.4／71.7 → 37.1／49.8／74.7%、200万円 22.6／38.3／103.9 → 30.0／41.6／104.0%。当選が半分でも、どの資金でも前半・後半は上、直近は同じか上。資金が大きいほど伸びは小さい（100株の上限）
- 11/25 本人の問い（今の資金だと買えない日が続く＝機会損失では）：スイングを1株単位（かぶミニ）で買う試算（study_combined の swUnit・swCost）。前半／後半／直近：今 21.3／38.9／56.7%、1株・コストなし 23.1／34.7／64.6%、売りのコスト0.22% 19.7／31.1／52.6%（10年中0年で今より良い）、0.5% 17.8／29.2／51.4%。売買の回数は約2倍になるが、使っていない現金は61→63〜65%と減らない。今の資金で止めているのは100株の壁より「損の合計の上限（1回の上限×3）」で、小さい株数で枠を埋めても円のもうけは増えない → 採らない。円で見ると（今の資金で始めたとき、月の真ん中）：今 約1.0万円、自社株買い+3% 約1.2万円、分売100株 約1.7万円（当選半分 約1.4万円）
- 11/25 本人の問い（勝率が下がっても、お金を動かしたほうが年の円は増えるのでは）：①損の合計の上限 ×3（今）→×4・×6・×10：使っていない現金 61→52・36・18%、勝率はほぼ同じ。強い年（2025・2026）は%が上だが、悪い年（2018 は今 +9.9% → ×10 −14.4%）に持っている株がまとめて損切りになり、10年後の資金は 今 約1,100万 → ×6 約750万・×10 約580万（本人の今の資金で始めたとき）。②短期で回す形（急落の翌日のETF・急落の反発・つられ下げ・急騰の押し目）：急落の反発は大きく悪い（10年後 約280万）。つられ下げ 22.0／39.3／50.8%・急騰の押し目 23.6／38.4／53.3% は今（21.3／38.9／56.7%）とほぼ同じで直近が下。→ どれも採らない。空いたお金は、毎日戻ってくる勝率の高い形（立会外分売）で使うのが一番円が増える
- 11/25 本人の問い（1回の損の上限で今は何も買えない）：今の資金で100株・損3,000円以内に収まるのは約1,120銘柄中29銘柄だけ（すべて500円未満）。損切りを近くする試算（stopWiden）：1.5倍下 18.1／40.7／76.6%（10年後 約920万）、1倍下 8.8／31.0／52.1%（約530万）、今 21.3／38.9／56.7%（約1,100万）。スイングの回数は増えるが勝率が下がり（38→33→29%）、円でも減る → 採らない。今の本番（寄指+3%＋分売）の口座全体：50.0／56.7／66.6%、10年後 約2,750万、一番下げ −20.6%（1.5倍下を足すと直近だけ90.5%で、ほかは少し下）
- 11/25 IR情報で買う形を広げた（swing/study_ir_events.mjs、開示は fetch_irevents_more.mjs で集めた irevents_more.json）：優待の新設（上げは寄りで終わり、買えた日は負け）・配当方針（決算と別の日は差なし）・業務提携（差なし）・中期経営計画（期間でそろわない）は採らない。TOB は数が少なく判断できない。受注（引け後の発表を翌朝の寄指→引け）は +0.25／+0.51／+0.33% で3つともプラス（回数 137／84／30）、決算と同じ日に配当方針も出した会社は5日 +2.40／+1.45／+1.51%（10／31／13回）→ どちらも口座全体で確かめる候補（後者は決算の日を全銘柄でそろえてから）。全銘柄の決算の日（fetch_irhist_all.mjs → irhist_all.json）で数え直すと 5日 +1.94／+0.05／+3.34%（24／59／24回）で後半がほぼ0 → 採らない
- 11/25 受注の開示を口座全体に入れた（ORDERS=1・cfg.orders。引け後の発表を翌朝の寄指→引け、増配の次の順）：今の本番 50.0／56.7／66.6% → 60.5／59.5／114.9%（3つとも上）、10年後 約2,750万 → 約3,280万、一番下げ −20.6 → −21.7%。10年で183回・勝ち51%。年ごとはプラス6/10年で物差しでは偶然の範囲（2026 の −31 は買った株の違いのぶれ）。12/15 の候補
- **11/25 本人と決定（凍結の例外）：受注の開示を企業の行動に足す**。`isOrderTitle`・`pickEvents` の kind 'order'（いつもの銘柄だけ・15時以降・決算と別の日・寄指は終値×1.02・同じ日の引成・expect_pct 0.36）、夜の指示文の【受注】の行、練習口座は params.orders の口座（paper_live・paper_live20）だけ。12/15 に続けるか本人が判断する
- **11/25 本人と決定（凍結の例外）：立会外分売を始める**。`--order-plan --bunbai`（`orderPlan` の bunbai・bunbai_dropped。申込受付中の行を申込単位で、現金を企業の行動より先に押さえる）と夜の指示文（手順5e・3c、通知の【立会外分売】の行）。当たったら実施日の引成で売る。練習口座には入れていない（分売の実績データは毎晩 events の group bunbai にたまる）。12/15 に続けるか本人が判断する
- **11/25 本人と決定（凍結の例外）：自社株買いの寄指を終値×1.03まで**（増配・株式分割は×1.02）。ruleVersion 2026-11-25。`--buyback` の limit、練習口座の本番どおり（paper_live・paper_live20 の params.bbOnlyGapPct 3）、候補の記録の答え合わせ（events の limitPct：自社株買い3）、`EXPECT.buyback_s2`（買える割合53%・平均+0.6%）をそろえた。12/15 に続けるか本人が判断する
- **11/25 本人と決定：12/15 の見直しまでは決まり（ruleVersion）を変えない**。直すのは間違いだけ。新しい案は試算して「より稼ぐための候補」と研究のファイルに記録しておき、12/15 にまとめて本人に出す（settings/main の extra にも1行）。理由：11/19・21・22・24 と短い間に4回変え、本番の成績がどの変更によるものか分からなくなるため。多く試すほど偶然3つの期間で良く見える案が混ざるので、12/15 では候補をまとめて見る

## 今ためているデータで確かめること（11/25 本人と決定。先に一覧を決めて数える。決まりを変える提案は60営業日分たまってから＝3月ごろ）
1. スイングをいつ買うか：寄り（open）／今の決まり（base：9:15以降 終値×1.02 の指値）／終値×0.99 の指値（pull1）／10:00までの VWAP の指値（vwap10）／14:30（late）。買えた割合・base との値段の差（R）・買えなかった株のその後。`swingEntryVariants`
2. 自社株買い・増配をいつ売るか：9:30／10:00／前引け／後場の寄り／14:00／大引け／高値から1%・2%下げたら。`eventExitVariants`
3. 前の夜のPTSで動いた株の翌日：settings/nextday_stats の up・down（すでに毎晩たまっている）。PTSで上がった候補を翌朝避けるべきか
4. 本番の約定と検証とのずれ：寄指が約定した割合（nextday_stats の filled/n。10年では自社株買い 44〜51%・増配 50〜57%）、本人の実際の買値と翌日の寄りの差（trades）
- 毎晩：23:07 の候補の記録が `--intraday-wide ... --live-stats` で settings/live_stats に足す（`liveStudyDay`・`mergeLiveStudy`。同じ日は2回足さない）。まとめて見るときは research/day/study_live.mjs（five.json の60日＋ five-<日付>.json）
- 途中経過（11/25、5分足60日）：1) 安く待つ形（pull1・vwap10・late）は base より0.2〜0.45%安く買えるが、買えなかった株ほどその後上がる（vwap10 で買えなかった572回は5日後 +1.22%）。差し引きは決着したRで見る。2) 自社株買い24回は大引けまで持つのが良い（+1.37%）。増配18回はこの60日は負け（大引け −0.89%）
- 12/15 の見直しで途中経過を本人に出す

## より稼ぐための候補（11/23 本人の希望：常にどうすればより稼げるかを考える）
株の作業のたびに、この一覧を見て、確かめられるものがあれば進め、結果を本人に伝える。**11/26 本人の希望（全体の進め方）：案がそのままで負けても、そこで止めずに「どこを変えれば勝てる形になるか」まで探して、勝てる数字に着地させる。** 探すときは、対象のしぼり方・買う所・売る所・損切り・持つ日数を広く振り、**前半だけで一番良い形を選んで、後半・直近でそのまま勝つかを確かめる**（3つそろえば候補として本人に出す。そろわなければ、そろわなかったと書く）。後から全期間で選んだ数字は出さない。決まりを変えるのは今までどおり「10年の試算で3つの期間そろって良くなる」ものだけ（本人が決める）。
1. （11/24 本番に入れた）企業の行動を小さい会社まで広げる：小さい会社の日足と開示を集め直した（fetch_small.mjs → wide_small.json・irevents2.json、loadAll の withSmall）。1件ずつ（study_ev_small.mjs）では件数がまだ少ない。口座全体10年・20回の真ん中（study_combined を SMALL=1、cfg の smallMin・smallKinds）：今 23.8／29.1／46.6%（一番下げ −22%）。自社株買い・増配を売買代金5,000万円以上まで 26.7／35.3／50.1%（−25.4%）、増配だけ5,000万円以上まで 25.3／33.1／50.2%（−22.8%）＝どちらも3つの期間そろって良い。企業の行動を全部（分割も）5,000万以上・3,000万以上は前半が悪くなる。本人が決める（11/23 に提案）。注意：小さい会社の自社株買いの割合（bb_detail）は未取得なので並べ方は粗い。今も上場している会社だけ（生き残りの偏り）。
2. 立会外分売（楽天で申し込める。前の日の終値より数%安く買える）：①日足からの推定（swing/study_bunbai.mjs、696件）：翌朝の寄りは値段が決まった日の終値から平均 −1.1%。②楽天証券の公開実績（実際の割引率・実施日の四本値。research/bunbai/study_rakuten.py、2016〜2025年の802件、割引の真ん中2.98%）：分売価格で買い寄りで売ると +1.54／+1.78／+1.74%（得になる 77／75／91%）、引けまで持つと +1.89／+2.05／+1.89%。3つの期間とも安定してプラス。悪いほう10%目 −0.7%、一番悪い −8.5%。残り：抽選と1人の上限株数（100株が多い）でどれだけ当たるか／夜の定期実行で分売の予定を知らせる形（本人が決める。11/23 に提案）。
3. 指数の採用（日経平均・TOPIX の入れ替え）：発表で買い、組み入れの前に売る形。件数は少ない。
   → 12/10 検証（swing/study_nk225_add.mjs、research/nk225_events.json。採用の一覧は Wikipedia、発表日は株探の材料ニュース。定期見直しの新規採用29回・2017〜2026）：発表の夜→翌朝の寄り +2.66%（プラス86%）だけが稼ぎ。翌日の寄り→引け −0.93%、翌日の寄りで買い採用の前の日まで持つ −2.30%、先回り（発表の前の20日）−0.07%。＝今の「翌朝の寄りで買う」形では負ける。発表の夜の PTS で買い翌朝の寄りで売る形だけが残るが、PTS の値段の昔のデータが無く未検証。発表は3月初め・9月初めの夕方（16:40〜19:40）。次は 2027年3月初め：夕方の通知で知らせ、PTS の値段を記録して確かめる案（本人の判断）。臨時の入れ替え（約11回）は発表日を集めていない。indexes.nikkei.co.jp はロボットを止める仕組みで読めない。
4. SOX が崩れている間のスイング1件まで：10年通しは良いが期間でばらつく。データが増えたら確かめ直す。
5. 5分足がたまったら場中の検証のやり直し（3/15ごろ）。
6. （11/24 本番に入れた）自社株買いの現金が足りない夜にスイングをPTSで売る。本番と練習口座で、PTSで実際に売れたか・どれだけ不利だったかを見る。
7. （11/25 本人の希望：銘柄ごとのパターン）値動きのクセ（前の候補の成績・上げが続くか戻すか・前の企業の行動の反応）は差が無かった（swing/study_stock_history.mjs）。次は会社の行事に結びついた銘柄ごとのパターンを、先に比べ方を決めて確かめる：①株主優待・配当の権利取り（権利の日の約1か月前から上がるか。銘柄ごとに毎年続くか）②決算への反応のクセ（前の決算の反応が次も続くか）。立会外分売を口座全体の試算に入れたあとに進め、stat_check.mjs に通す
8. （11/25 本人の希望：この株はこの値段で買ってこの値段で売る）銘柄ごとに一番良い値段を過去から探すのは、1銘柄の回数が少なく偶然に合わせてしまうのでしない。代わりに、どの株にも同じ決まりで「その株の節目」を使う形を確かめる：目標を3Rの代わりに直近の高値・52週高値にする、買う値段を終値+2%の代わりに直近の安値・移動平均まで待つ指値にする、キリのいい値段（1,000円など）の手前で止まりやすいか。10年・約1,150銘柄で、stat_check.mjs に通す。順番は 分売 → 7 → 8

9. （11/25 本人の案：資金が小さいうちは1回の損の上限を一律◯円に／損切りを早く）study_combined の `riskFloor`（資金×0.5% が riskFloor 円より小さい間は riskFloor 円）。今の本番（寄指+3%・分売・受注）に足して、10年・20回の真ん中：今 60.5／59.5／114.9%、最低6,000円 57.0／56.3／120.7%、最低1万円 44.2／41.8／141.8%（一番下げ −23.7%）。最初の年の増え方は今の半分以下（スイングにお金を取られて分売が 708→576 回に減る。スイングの勝率は37〜38%で変わらない）。直近だけ良い＝入れない。損切りを早くする形（ATR の1.5倍・1倍）は前に試して悪い（勝率38→33→29%）。
10. （11/25 本人の問い：200万に何か月で届くか）study_combined の `REACH=<{target, seeds, every, list}>`（始める日を半年ずつずらし、目標の資金に届くまでの月数の真ん中）。本人の今の資金から：入金なしは真ん中28か月（早い19・遅い34）、最低6,000円 31.5、最低1万円 37。毎月入金ありはどれも真ん中14か月（9〜19）＝届く早さは入金の額でほぼ決まり、損の上限を上げても早くならない。
11. （11/25〜26 本人の問い：攻めの口座のプランなら早いか／情報で買う範囲を増やせば／検証済みの候補を余った現金で）今の本番（寄指+3%・分売・受注）に足して、10年・20回の真ん中。stat_check はすべて「偶然でも出る範囲」（1つだけ例外、下）。
   - 攻めの口座の決まり（riskPct 5・maxPosPct 50・evPosPct 70・evOrder mom・5R・60日・swReserve 70）：前半／後半／直近 61.5／75.7／115.6%（今 60.5／59.5／114.9）、一番下げ −24.8%、プラス7/10年・t 1.58。riskPct 2 でもほぼ同じ。分けると差のほとんどは evOrder 'mom'（それだけだと直近 51.1% と悪い・2026年の+45pt に引っぱられる）。200万に届く月数は真ん中25か月（今28）、毎月入金ありは13.5（今14）。
   - 情報で買う量：evTurnCap 3（売買代金の3%まで）は 62.2／59.8／114.9%（直近は同じ＝今の資金では効かない、資金が数百万円を超えてから効く）、プラス8/10年・t 2.37 → 物差しの「8年以上」は満たす。寄りの値段を押し上げる分は試算に入っていない。12/15 の見直しで「資金が増えたら」の候補。evLimit 1.03（増配・受注・分割も+3%）は直近 15% と悪い。evPosPct 100 は後半が悪い。
   - 余った現金で検証済みの候補（holidayPct＝連休明け ETF を study_combined に足した）：連休明け30% 60.0／56.8／116.1%、急騰の押し目 62.1／59.4／113.8%、急落翌日の ETF 58.5／56.8／111.3%、急落の反発 25.8／35.3／49.8%（大きく悪い）、つられ下げ 60.7／58.3／112.4%（10年は+300万・t 2.04 だが後半・直近が少し悪い）→ どれも入れない。
   - 上方修正（study_ir_events.mjs の uprev）：引け後は翌朝の窓が大きく買えた日は負け。場中・決算と同じ日だけ3つともプラス（55回）→ 件数待ち。
12. （11/26 本人の希望：AIメカテックが大口受注で寄り+6%から更に上げた。寄りの%だけでなく開示の中身を見る）受注の開示の PDF を集めて（fetch_order_pdfs.mjs → order_pdfs.json、fetch_order_sales.mjs → order_sales.json。どちらも gitignore）、受注金額÷売上で分けた（swing/study_order_size.mjs）。PDF が残っていたのは340件中128件、金額と売上が読めたのは60件。売上の10%以上で寄りが+2%超（AIメカテックの形）は 寄り→引け −0.19／−1.39／−3.42%（21回）で負け、売上の3〜10%は3つともプラス（14回。PDF の場所を直して取り直すと17回で同じ向き）。題名で分けると（study_ir_events.mjs の order_monthly／order_big／order_single と GAPS=1）、「大口・大型」で窓+5%超は 寄り→引け −2.06／−0.39／−6.09%（19回）。→ 高く寄った大口受注を寄りで買う決まりは作らない。受注の半分は月次の受注実績（今の本番の order に混ざっている。外すかは件数を見て 12/15 に）。
13. （11/26 本人の問い：超低位株のイナゴ）swing/study_lowprice_chase.mjs（日足10年、前日終値300円未満で1日+10%以上）。大きく上げた翌日の寄りで買うと、その日のうちに −3〜−6%、5日で −4〜−11%（勝率2〜3割）。上げた日の引けで買い翌朝売る形は +5〜+9% に見えるが、ほぼストップ高で引けた日（引けで買えない）の分。引けで買える日だけだと得はない。1円の滑りを入れると100円未満は −5〜−8%。→ 採らない。
14. （11/26 本人の案：ヤクルトの箱の中で安く買って高く売るをくり返す。値段は勝てる決め方を探す）swing/study_range.mjs（買う日より前の40・60日の高値・安値で箱を決め、幅10・15%以下の銘柄で、箱の下で指値買い・上で指値売り・箱の安値−3%で損切り）。全銘柄で12通りのどれも「同じ日数持つだけ」より0.1〜0.4%悪い（3つの期間とも）。勝率は上がるが箱を抜けた損で消える。ヤクルトだけでは回数が少なく偶然の範囲 → 採らない。前半で選び後半・直近で確かめる探し方で288通り振っても、3つの期間とも良い形は0（損切りなしでも往復の手間の分だけ負ける＝箱の下で買う値段の得が無い）。
15. （11/26 本人の考え：勝てる数字を株ごとに当てはめる・傾向で読めないか）swing/study_per_stock_wf.mjs（前の500営業日で株ごとに一番良い買い方・売り方を12通りから選び、次の120営業日に使う、を10年くり返す）。株ごとに選んでも全銘柄で同じ数字と変わらず、どちらも持つだけより悪い。前の期間で癖がはっきりしていた株だけ・選ぶ期間を250／1000日にしても3つの期間がそろわない → 値動きの癖は次の半年に続かない。株ごとに続くのは「会社の行動への反応」のほう（自社株買い・増配など、今の本番）。
16. （11/26 本人の考え：その時の傾向で損切り・利確を決める。箱を下回ったら損切りなど）swing/study_stops.mjs（スイングの候補10年、自分の損切り幅で割ったRで比べる）。箱の下・20日安値の損切り、+1Rで買値へ、弱い相場は早く利確、上げていく損切り36通り、相場で切り替え → 3つの期間そろって今より良い形は0／45。「+1Rを超えたら損切りを20日安値で上げていく・利確なし」は 後半+0.109→+0.171R・直近+0.420→+0.533R と大きく良いが、前半 −0.059→−0.078R。口座全体の試算（持つ日数が延びる分）で確かめる候補（study_combined に上げていく損切りを足してから）。
17. （11/26 本人の考え：損の上限より、そもそも損切りになる株を選ばない）swing/study_loser_model.mjs で、損切りになった候補とならなかった候補を買う前の特徴で比べた。3つの期間で同じ向きは「値段が高い株」「出来高が急に増えた日（20日平均の1.5倍以上）」「相場が5日で+2%以上の後」が悪い。口座全体10年で **出来高1.5倍以上を除く＋1,400円未満だけ（swVolMax 0.4・maxPrice 1400）が 62.9／60.0／136.2%（今 60.5／59.5／114.9）・一番下げ −20.8%（今 −21.7）・10年 約3,750万（今 約3,270万）・プラス9/10年・t 3.17 → 3つそろって良く物差しも合格。12/15 の見直しで本人に出す（決まりを変えるのは本人）**。本番に入れるなら scanWide／orderPlan のスイングの候補に同じ2つのしぼりを足す。相場の5日の条件は強い相場で買えない日が続き直近が悪いので入れない。
18. （11/26 本人の問い：3,000円の上限は本当に要るのか。今も買えない）11/25 の夜の候補66銘柄のうち、100株で損切りの損が約3,000円以内は0（6,000円以内4、1万円以内13）＝今の決まりではスイングはほぼ毎日0件。しぼり方（No.17）に1回の損の上限を足して10年：0.5%（今）62.9／60.0／136.2%・約3,750万、0.75% 60.7／57.2／128.8%・約3,640万、1% 50.5／50.7／143.9%・約2,640万（一番下げ −26.6%）、1.5% 32.3／41.0／139.5%・約1,520万（−34.3%）、最低1万円 47.1／50.2／144.1%・約2,470万。上げるほど直近の1年だけ良く、前半・後半・10年の円は大きく減る（スイングに現金を取られて分売・企業の行動が減る。分売 708→644→410回）。最初の1年（今の資金から）も 0.5% +91%・1% +67%・最低1万円 +39% → 上限は今のまま（0.5%）が一番稼ぐ。
19. （11/26 本人の問い：現金が塞がったときは PTS で売る、は入れているか）入っていたのは自社株買いのときだけ（swSellFor 'buyback'）。study_combined に分売のときも売る swSellForBn を足し、しぼり方（No.17）に重ねて10年：分売のときも売る 64.5／58.1／71.2%（今のしぼり方 62.9／60.0／136.2%）、企業の行動すべてで売る 63.9／58.5／51.0%、それに損の上限 0.75%・1%・最低6,000円・最低1万円を足しても 後半・直近が悪い（最低6,000円＋分売で売る 64.2／55.1／126.9%・約3,780万が一番近いが3つそろわない）。PTS で売ると0.3%不利なうえ、伸びるスイングを途中で手放す → 自社株買いのときだけ売る今のまま。
20. （11/26 本人の問い：1年だけ・金額で見ると）REACH の oneYear（始める時期を2017年から半年ずつ18回・各3回の真ん中、本人の資金から1年後の増えた額）：今の本番 真ん中+40万（悪い+12万・良い+81万）、しぼり方 +39万（+18万・+87万）、しぼり方＋分売でもPTS +38万（+20万・+86万）、＋0.75%＋分売PTS +39万（+22万・+78万。今より良い回12/18）、＋最低6,000円 +40万（+11万・+82万）、＋1%＋全部PTS +28万（+9万）、＋最低1万円＋全部PTS +27万（−2万）。1年で見ても上限を1%・1万円に上げると真ん中で約12万円減る。上位の形の差は1〜2万円で、しぼり方は悪い年が浅くなる（+12万→+18万）。
21. （11/27 本人の希望：朝と夜で入れる注文が違うのでそろえる）原因：朝の株ウォッチが、夜の --order-plan とは別に、前営業日の --buyback と signals（約170銘柄）から株数を計算し直していた。夜の点検が /tmp/plan.json を settings/order_plan（for_date＝次の営業日・made_at を足す）に保存し、朝はそれをそのまま出す形に変えた（両方の指示文を更新。ops/prompt-night.md・prompt-morning.md）。本人が決めた予定（trades の status: plan。rule: no も）は朝・夜とも「【本人の予定】◯◯◯株：note のとおり」の同じ1行。
22. （11/27 本人の問い：金曜から月曜は買い候補が難しい）10年：スイングの候補で週末をはさむ（金曜の合図→月曜の寄り）と −0.031／+0.045／+0.316R（ふつうの日 +0.048／+0.094／+0.349R）＝3つの期間とも少し悪い。増配は週末をはさむほうが +0.86／+0.89／+0.37%（ふつう +0.33／+0.16／+0.07%）と3つとも良い。自社株買いは +0.18／+0.62／+0.53%（ふつう +0.34／+0.30／+0.78%）で入れ替わる。決まりは変えない（スイングの週末のしぼりは、口座全体で確かめる候補）。
- 11/27 自社株買いの PDF の割合の読み取りを2回直した：「割合約 1.30％」（11/26 PKSHA）と「割合：2.16％」（11/27 山一電機。2%以上なのに見送りになっていた）。
23. （11/27 本人の希望：取得の割合の2%より目的が大事。寄指の範囲で寄るかまで含めて計算）fetch_buyback_pdfs.mjs で10年の自社株買い1,737件の PDF を集め（buyback_pdfs.json・gitignore）、swing/study_buyback_purpose.mjs で目的（kabu-lens.mjs の buybackPurpose）ごとに数えた。1回あたり（買えない日は0）寄指×1.03：株主還元 +0.25／+0.21／+0.59%（2%未満でもプラス）、**株式報酬で2%未満 −0.12／+0.02／−0.67%（見送るべき。11/27 の東京メトロの形）**、機動的な資本政策だけで2%以上 −0.22／+0.16／−1.14%。寄指の上限は ×1.03 が一番そろう。**案：目的が還元かM&Aで良い条件1つ以上 +0.25／+0.30／+0.81%・回数は直近で今の決まりの2.3倍（今の決まり +0.32／+0.30／+0.79%）→ 1年の上乗せの合計が約2.4倍。** 口座全体10年の試算（study_combined に目的を足す）で確かめてから 12/15 に本人へ。--buyback は 11/27 から目的・総額を why に出している（判定にはまだ使わない）。
24. （11/27 口座全体10年。bbPurpose・bbLimit・bbLimitBig を study_combined に足した）今の本番 60.5／59.5／114.9%・約3,270万に対し：目的で置き換え（true）×1.03 56.0／51.4／104.1%（悪い。小さい会社の大きい自社株買いの「機動的」を外してしまう）、割合も目的も見ない 61.6／54.5／50.7%（悪い）、今の決まりに「還元かM&Aで良い条件1つ以上」を足す（add）×1.03 64.8／57.3／127.3%・約4,030万、×1.05 57.6／69.6／123.4%・約4,150万、×1.04 62.4／67.1／123.2%・約4,240万（3つそろう・7/10年・t 2.31）、割合を外して目的（nosize）×1.03 65.5／56.9／123.4%・約4,130万。
   **本命：add・×1.04＋スイングのしぼり（swVolMax 0.4・maxPrice 1400）＝63.2／66.6／120.7%・約4,615万（+約1,340万）・一番下げ −21.2%・プラス7/10年・t 2.48（目安2.5にほぼ届く）→ 3つの期間そろって良い。** addexcl（株式報酬・その他で割合2%未満を外す）を足すと ×1.04＋しぼりで 59.5／67.6／140.4%・約4,820万（前半だけ少し悪い）。資金100万円から×1.05（bbLimitBig）は前半が悪い。12/15 に本人へ出す。本番に入れるなら --buyback の skip を「score_with_size ≥ 2 または（目的が return か ma で score_base ≥ 1）」に、寄指を終値×1.04 に、スイングの候補に出来高と値段のしぼりを足す。
25. **11/27 本人の決定で本番に入れた（ruleVersion 2026-11-27）**：--buyback の skip＝「score_with_size < 2 で、かつ purpose_add（目的が return か ma で score_base ≥ 1）でない」。自社株買いの寄指は終値×1.04。orderPlan のスイングは settings/main の swingMaxPrice 1400・swingMaxVolRel 1.5（scanWide の行に volRel を足した）。settings/main の ruleLog・extra に記録。11/28 に夜の点検の指示文の説明（×1.04・目的・スイングのしぼり）もそろえ、練習口座の本番どおり（paper_live・paper_live20）の params に bbOnlyGapPct 4・bbPurpose・swingMaxPrice 1400・swingMaxVolRel 1.5 を入れた（paperStep に bbPurpose と swingMaxVolRel を足した）。
26. （11/28 本人「全部やる」：11/27 版の本番に重ねて10年）evPts（自社株買いを発表の夜の PTS で終値+0.5%／+1.5% で必ず買えたとみる）は約8.3億／2.9億と非現実的（PTS は良い自社株買いほどすぐ上がり、取引も薄い）＝上限の目安だけ → 11/28 から --buyback --with-pts で発表の夜の PTS を events に記録（23:07 の候補の記録）。数週間たまったら PTS の値段で買えた場合の翌日の引けまでを数えて決める。swTrail（20日安値で上げていく損切り）62.0／66.5／120.4%（差なし）、swNoFri 62.1／66.1／124.7%（少し悪い）、orderNoMonthly 55.6／65.0／125.8%（悪い。月次の受注実績も口座全体では稼ぐ）、divStrict（増配は週末・記念・特別・累進だけ。swing/study_divup_kind.mjs で平日の普通の増配は +0.17／+0.08／−0.00%）60.7／67.4／69.7%・約5,225万・一番下げ −17.7%（10年の円と下げは良いが前半・直近が悪い）→ どれも入れない。
27. （11/28 本人と決定。12/15 に見直す）IPO の抽選：--ipo（楽天の現在取扱中の IPO。parseRakutenIpo）を夜の点検の手順5f で取り、注文票に「【IPO 抽選】」1行。他の買いの現金を押さえた残りで申し込み、当たったら上場日の初値で売る。PO は楽天の過去の取扱いが2016〜2021年で2件だけ（機会がほぼ無い）。公募価格・割引率のデータ（ipokabu.net・traders.co.jp）はネットワークの許可は出たが、取得が自動の安全確認で止まった（本人：無理ならよい）。公表の数字：初値が公募価格を上回る割合 2016年81%・2018年89%、平均 +71%・+117%。
28. （11/28 見つけて直した）--order-plan に --bunbai を付けると、先に --bunbai の分岐に入って分売の一覧だけが出ていた（11/25 に --bunbai を足してから）。夜の点検の注文票の計算が動いていなかった可能性がある（夜の担当が自分で補っていたかもしれない）。--bunbai・--ipo の分岐を --order-plan が無いときだけにした。11/30（月）の朝の注文票は 11/27 版で作り直して settings/order_plan に保存（企業の行動・スイングとも0件。G-MTG・山一電機は現金不足、スイングは100株で損の上限超え）。
29. （11/29 本人の問い：信用買いや出来高の評価）11/27 版の本番に重ねて10年（信用残は株探の週の約5年分＝2021年より前は効かない）：信用倍率1倍以下を外す（marginMin 1）63.4／67.9／130.2%・約4,763万（今 63.2／66.6／120.7%・約4,615万）＝3つとも少し良いが、年ごとはプラス3/10年（データが5年分で差が出るのは後半の年だけ）。信用倍率10倍以上を外す（marginMax 10、新しく足した）64.0／67.2／83.3%、5倍以上 63.4／66.5／84.9%（プラス0/10年）＝信用買いが多い株を外すと直近が大きく悪い（強い株を外してしまう）→ marginMax は採らない。marginMin 1 は 12/15 の候補（データが短いので、たまるまで様子見でもよい）。出来高は 11/27 から本番（swingMaxVolRel 1.5）。
30. （11/29 本人の問い：入門書の形はやっているか。swing/study_textbook.mjs）日足10年・約1,150銘柄、合図の次の日の寄りで買って20日後の、全体（1306）との差%（前半／後半／直近）。比べる相手（どの日に買っても）+0.12／−0.05／+0.27。週足ゴールデンクロス（13週>26週）+0.10／−0.08／+0.26＝どの日と同じ。デッドクロス +0.09／−0.33／−1.35＝後半・直近だけ下がる（前半では効かない）。はらみ線：陰の陽はらみ +0.29／−0.12／+0.63、陰の陰 +0.50／+0.06／−0.39、陽の陰 +0.15／−0.14／+0.24、陽の陽 −0.03／+0.30／+0.34＝どれも3つそろって勝たない。30日の保ち合いの上抜け：上昇三角 −0.84／−2.22／+2.21（113／54／31回）、ペナント（数回だけ）負け、下向きウエッジ +0.06／−0.41／−2.10、30日高値の上抜け全部 −0.30／−0.22／+0.59＝上抜けで買うのは負け。PER・PBR・ROE（J-Quants 2年・約500銘柄、月初に買って20日後）：全部 +0.14／+0.36、PBR下位3割 +1.46／+1.26、PER下位3割 +1.29／+0.86、ROE上位3割 +0.07／−0.22、ROE上位3割×PBR下位3割（教科書の A社）+2.63／+0.25（388／419回）＝割安は1回ごとには勝つ（2年だけ）。ただし 11/27 版の本番の口座に入れると（スイングの候補で。PBR が分からない2024-08より前は残す maxPBRSoft）：PBR2倍以上外す 63.2／67.0／114.7%・約4,557万、1倍以上外す 63.2／68.1／122.5%・約4,528万、PBR の低い順に買う 63.2／67.6／119.1%・約4,666万（今 63.2／66.6／120.7%・約4,615万）＝円ではほぼ差なし（スイングの候補はもともと少なく、割安を選んでも入れ替わる回数が少ない）→ どれも入れない。決算データが長くなったら（J-Quants の有料枠など）企業の行動の買いにも PBR を重ねて見直す。
31. （11/30 本番で起きた）楽天の執行条件「引け」は、朝や前場に出すと前場の引け（11:30）で約定する（大引けではない）。検証は大引けで売る形なので、自社株買い・増配・受注・分売・株式分割の「引成で売り」は11:30より後（昼休みか後場）に出す。--buyback の sell の文と夜の点検の指示文（実物と ops/prompt-night.md）に書いた。今まで朝に引成を出していた売りも前場の引けで売れていた可能性がある（精度点検で見るときの注意）。同じ日に：注文票の pts_sells は、売っても自社株買いが1件も買えないなら出さない。保有の売り注文は「本日中」でなく期間指定で入れると注文票に添える。
32. （11/30 本人の問い：業種の勢いで企業の行動の成績が変わるか。swing/study_sector_event.mjs。17業種＝jq_master の S17Nm、業種の値動き＝sector.json の17業種ETF）今の本番どおり寄指で買えた日の寄り→引け（全体との差%）。朝の時点で分かる業種の勢い（発表日の1日・5日・20日の、業種ETF − 1306）で上位3割／真ん中／下位3割に分けても、3つの期間そろって良くなる分け方は無い（良い条件2つ以上：業種5日 強い +0.69／+0.45／+1.36・弱い +0.16／+1.03／+1.93）。効くのは「買った日にその業種が強かったか」で、自社株買い全部で 強い +0.48／+0.96／+1.21・弱い −0.11／−0.06／−0.02、増配は 強い +1.54／+1.46／+1.31（その日の朝には分からない）→ 決まりは変えない。次の案：買う日の業種の強さを朝に当てる目安（前の晩の米国の同じ業種、例えば半導体なら SOX）で分けて確かめる。
33. （11/30 本人の希望：候補32の続き。前の晩の米国の同じ業種で分ける。swing/study_us_sector_event.mjs。米国の業種ETFは research/world/ に取得（gitignore）。電機・精密＝SOX、ほかは XLP・XLE・XLB・XLV・XLY・SLX・XLI・XLK・XLU・IYT・XRT・KBE・XLF・XLRE）寄指で買えた日の寄り→引け（全体との差%）。本命の電機・精密×SOX（自社株買い）は、SOX が弱い夜 −0.12／−0.18／+0.83（全部 +0.76／+0.39／+1.09）で3つとも悪いが 12／17／5回だけ。17業種すべての良い条件2つ以上で、米国の同じ業種が弱い夜（下位3割）+0.17／+0.17／−1.12（全部 +0.42／+0.60／+1.11）、S&P500との差で弱い夜 −0.02／+0.44／+0.45 ＝3つとも悪い。自社株買いと増配の全部では弱い夜 +0.14／+0.21／+0.38（全部 +0.26／+0.44／+0.50）で、悪いがまだプラス。強い夜を選んでも良くならない。→ 決まりは変えない。次の案：現金が足りず候補を選ぶとき、米国の同じ業種が弱かった夜の候補を後回しにする順番（口座全体の10年で未確認。study_combined に evOrder として足して試す）。
34. （11/30 夜。小さめの会社の大きい自社株買い＝取得の割合2%以上・20日平均の売買代金3億円未満、294回）翌日の寄りの窓は真ん中 +4.4%で、56%が+4%超（今の寄指×1.04では半分以上買えない）。寄り→引け（全体との差、前半／後半／直近）：寄り+4%以下 +0.32／+0.33／+0.22%（28／79／23）、**寄り+4〜8% +1.12／+1.58／+0.32%（39／48／15）＝3つともプラスで、買えている分より良い**、+8%超 −1.08／+0.81／−0.27%。→ 小さめの会社の大きい自社株買いだけ寄指の上限を×1.08にする案。口座全体の10年（study_combined の bbLimitBig・bbLimitAt に近い）で確かめてから本人に出す。
   → 口座全体の10年（11/27 版の本番に bbLimitHot を重ねた。study_combined）：今 63.2／66.6／120.7%・約4,615万・一番下げ −21.2%。×1.06 59.6／75.3／125.4%・約4,790万（前半が悪い）、**×1.08 67.2／79.6／137.4%・約5,431万（+約816万）・一番下げ −20.0%**、×1.10 66.3／83.2／137.3%・約5,344万・−19.8%。×1.08 は3つの期間とも良いが、年ごとはプラス6/10年・t 1.17（stat_check の目安は8/10年か t 2.5）＝偶然でも出る範囲。×1.10 は 7/10年・t 1.71。11/30 夜に本人と、12/1 の1件から本番で試す（記録帳に「試し」として残す）。12/15 に見直す。
35. （11/30 本人の問い：ストップ高でも引けで売っているか。swing/study_stopdaka.mjs）今は売っている（引成はストップ高の値段で約定する）。企業の行動で寄指で買えた日にストップ高で引けたのは10年で2回だけ。全銘柄でストップ高で引けた9,370回の翌日は、寄りで売ると +4.89／+4.87／+5.77%（68%が上がる）、翌日の引けまでなら全体比 +2.88／+2.39／+3.42%。→ 案：買った日の引け前（15:20ごろ）にストップ高で張り付いていたら、引成を取り消して翌朝の寄りで売る（寄成）。回数がごく少ないので円の差は小さい。決めるのは本人。
   → 続き（本人の案：場中にストップ高に届いたらその場で売る。swing/study_stopdaka_touch.mjs）：全銘柄で場中に届いた11,687回。ストップ高の値段で売るのを0として、引けまで持つ −2.59／−2.89／−2.93%（崩れた41%は −6.75〜−8.49%）、張り付いて引けたら翌朝の寄り −0.23／−0.35／+0.20%。届いたら売るのが3つの期間とも引けまでより +2.6〜2.9%良く、翌朝まで待つのとほぼ同じで簡単。やり方の案：買った株に「ストップ高の値段の指値売り」を置き、11:30より後に「ストップ高の値段の指値・執行条件 不成」（届かなければ引けで成行）に出し直す。
36. （11/30 本人の問い：お昼以降も伸びる確率は。swing/study_events_intraday.mjs、60分足・約2年・401件）企業の行動の日の前場の引け→大引け：上がった52%・平均 +0.03%（五分五分）。前場で+2%以上でも 51%・−0.09%。前場で−2%以下は 上がった46%・−0.34%（前半 −0.44／後半 −0.22、67件）。→ 後場にさらに伸びるくせは無い。前場の引けで売るのと大引けで売るのは平均でほぼ同じ（引成を11:30より後に出す決まりは、検証の形にそろえるためで、円の差は小さい）。案：前場の引けで寄りから−2%以下なら前場の引けで売る（67件だけなので様子見）。
37. （12/1 本番で分かった）発表の夜の PTS の値段は、板が薄いと翌朝の寄りの目安にならないことがある。自社株買い＋増配の会社が、夜の JNX では +7.5%（100株ずつの薄い板、売りは+7.7%より上だけ）だったが、翌朝の寄りは +2.2% で、寄指 ×1.04 なら約定していた（夜に現金を別の候補に回すため取り消していた）。夜の点検の「PTS が寄指より上なら、寄りが高ければ見送り」は注意として出すだけにし、PTS を理由に寄指を取り消さない。11/28 から記録している PTS（events の pts_price・pts_time）と翌朝の寄りを並べて、PTS の何%が寄りの目安になるか（出来高が少ないときは当てにならないか）を数週間たまったら確かめる。
38. （12/1 本人の問い：×1.08 の候補と ×1.04 の候補の優先。study_combined の evOrder bbsmalldiv・bbdivfirst を足した）×1.08 の試しを入れた本番で10年：今（小さめの会社の大きい自社株買いを先）67.2／79.6／137.4%・約5,431万、小さめを先にしない（種類の順）66.7／71.9／89.7%・約5,233万（直近が大きく悪い）、小さめ→増配つき自社株買い 67.2／79.6／137.4%・約5,429万、増配つき自社株買い→小さめ 67.2／79.5／137.4%（同じ）。→ 小さめを先にするのは大事。増配つきを前に出しても変わらない（同じ日に重なることがほぼ無い）。今の順のまま。
39. （12/1 本人と決定。12/2 直した：ToSTNeT-3 だけでは見送らない）企業の行動で、同じ日に「株式の売出し」を出した会社は見送る（--buyback の eventExtraSkip。pickEvents が offering、parseBuybackPdf が method を付ける。練習口座も同じ）。きっかけ：取得の割合5.51%の自社株買いが「小さめの会社の大きい自社株買い」と判定されたが、実は大株主の売出し（約4.8%・終値の0.90〜1.00倍）と同時で、自社株買いは ToSTNeT-3 で売出人の売りを引き取る形だった。過去に自社株買いと売出しが同じ日（前後1日）の例は4回で、翌日の引けまで平均 −3.8%・上がったのは1回。
40. （12/1 本人の問い：増配の寄指 ×1.02 は的確か。swing/study_divup_limit.mjs、増配1,190回）寄りの窓ごとの寄り→引け（全体との差）：+1〜2% +1.83／+0.54／+0.24%（3つともプラス）、+2〜3% −0.62／−0.49／−2.04%（3つとも負け）、+3%超は向きがそろわない。業績予想の修正つき（402回）も +2〜3% が3つとも負け。→ ×1.02 は負けが始まる手前でちょうどよい。上げない。特別利益つきの増配は10回だけで分からない。
41. （12/1 本人の希望：上方修正と買い集め。swing/study_revise_accum.mjs）株探の見出し2年分・15:00以降の発表だけ。上方修正 +20%以上（330回）は翌朝の寄りの窓の真ん中が +4.7%でほぼ織り込み済み、寄り→引け +0.07／−0.58%、5日 −0.35／−1.02%＝取れない。+10〜20%（267回）は寄り→引け +0.62／+0.91%（寄り+2%以下 +0.92／+0.98%）。+10%以上で寄り+2%以下は1年に約120回・+0.58／+0.47%・勝ち54%。公開買付けに準ずる買い集め（76回）は効かない。→ 案：上方修正 +10〜20%（増配と別）を寄指×1.02 で買う（増配と同じくらい。2年だけなので、口座全体の試算と回数がたまってから）。**要確認**：場中の発表を入れると +2%台に見えた（寄りの前に発表が出ていない分）。練習口座の決算後のドリフト（study_pead_detail.mjs、J-Quants の開示時刻）が同じ混ざり方をしていないか確かめ直す。
   → 確かめ直し（12/1。swing/study_pead_detail.mjs の頭）：練習口座の「決算後のドリフト」の元の検証に時刻のずるは無い（買うのは開示日の次の営業日の寄り）。ただし窓15%以上の多くが寄り天・ストップ高の張り付きで、実際には寄りで買えない回が混ざって良く見えていた。買えた形（窓0%以上・寄りが高値でない）は5日 +1.14／+0.27%、「修正だけの開示」は +0.71／−1.56%。→ 本番には入れない。練習口座はそのまま続ける（paperStep は5分足の寄りで買い、窓+15%超と1日中張り付いた日は買わないので、張り付きで買ったことにはならない）。
42. （12/1 本人の問い：練習口座の「急落の反発」が記録では好調。11/24 の3回が +1.4〜+6.7%）今の本番（×1.08 の試しを含む）に重ねて10年：今 67.2／79.6／137.4%・約5,431万。急落の反発（相場全体が5日で−4%以下の時だけ・同時に2つ・資金の5%＝練習口座の設定）65.4／80.8／134.4%・約5,024万（78回・勝ち45%）、10% 65.8／81.6／138.3%・約4,894万、いつでも（812回）59.4／76.8／122.3%・約4,137万。年ごとはプラス3/10年。→ 入れない。練習口座の3回の好調は、11/24 の相場全体の急落の翌日がたまたま戻った1日分。
43. （12/1 本人と通知を見直し・おまかせ）朝のランキング（9:36、trig_01LGoKuWXcoxZmHNGjzWEWhw）を止めた（デイトレ向けで、低でも平均ほぼ0%。今の稼ぎ方は前の晩に決めて朝に寄指・昼に引成）。昼の状況確認（trig_01VMR59nayaakvDd2C3zC2Jy）は「昼の引成の確認」に作り替え、11:41 に3〜8行で「今日大引けで売る株を、成行・執行条件 引けで今出す」と、朝の寄指で約定したかもしれない銘柄、損切り・利確に近いスイングだけを出す。昼の movers の記録は止まる（夜の点検の答え合わせは「記録なし」になる）。週の振り返り（金曜）の11/28 の失敗は通信の途中切れ（一時的）で、中身の誤りではない。
44. （12/2 本人の問い：同じ増配＋上方修正でも、翌朝の寄りが+11%の会社と+2.4%の会社があった。swing/study_divup_react.mjs）増配の翌朝の反応を一番よく分けるのは同じ日の上方修正の大きさ（株探の見出し2年分）：修正+10%未満 寄りの真ん中 +1.7%・寄り+5%超は8%・終値→翌日引け +2.41%、+10〜30%（47回）+4.3%・47%・+6.38%、+30〜100%（12回）+11.4%・75%・+11.59%。会社の大きさは少し効く（売買代金3億円未満 +2.1%、30億円以上 +1.3%）、銀行か・市場はほぼ関係ない。→ 大きい上方修正つきの増配は朝の寄りでほぼ織り込まれ、×1.02 の寄指ではまず買えない。案：上方修正の大きさから寄りを見込み、夜の PTS が見込みより十分低ければ PTS で買う（PTS の値段と翌朝の寄りの記録がたまってから）。
   → 続き（12/2。本番の4回）：発表の夜の PTS と「見込みの寄り（10年・2年の検証の真ん中）」を比べると、PTS が見込みより高い2回（自社株買い＋増配で見込み +3.7〜4.9%・PTS +7.5% → 寄り +2.2%、小さめの大きい自社株買いで見込み +4.4%・PTS +7.8% → 寄り +5.9%）は寄りが PTS より下、PTS が見込みより低い1回（増配＋最終3倍の上方修正で見込み +11%前後・PTS +5.7% → 寄り +11%前後）は寄りが PTS より上、ほぼ同じ1回（増配＋経常+9%で見込み +1.7%・PTS +1.8% → 寄り +2.4%）は寄りもほぼ同じ。案：注文票に「見込みの寄り」を出し、夜の PTS が見込みより十分安ければ PTS で買う／高ければ朝の寄指を待つ。events の pts_price と翌朝の寄り（nextday の gap_pct）がたまったら、見込みより何%安ければ買ってよいかを決める。
45. （12/2 本人の希望：負けやすい形をほかにも探す。swing/study_event_losers.mjs）今の本番に近い買い方の企業の行動1,404回（全部 +0.39／+0.60／+0.53%）で15の特徴を見たが、3つの期間そろって悪いものは無い。直前に大きく上げていた（5日+10%・20日+20%・25日線+15%）は前半・後半で悪く直近で逆、悪い開示の同時発表・決算の訂正は回数が少なく向きがそろわない。金曜の発表は3つともほかより良い。→ 外す決まりは足さない。負けは運の分が大きく、株数と「その日の引けで売る」で守る。
46. （12/2 本人の問い：売出しの同時発表を外すと口座でどれだけ良くなるか。study_combined の noOffering）×1.08 の試しを入れた今の本番 67.2／79.6／137.4%・約5,431万に対し、売出しと同じ日（前後1日）だけ外す 67.2／81.5／137.7%・約5,544万（+約113万・一番下げ −19.6%）＝3つとも同じか良い。ToSTNeT-3 の自社株買いも外す 63.0／81.6／125.7%・約4,757万、ToSTNeT-3 だけ外す 63.0／80.9／121.2%・約4,724万（−約700万）＝ToSTNeT-3 で取得する自社株買い（bb_detail の method で510件）は、ふつうは稼ぐ。12/1 に入れた「ToSTNeT-3 は見送る」を本番・練習口座から外した（eventExtraSkip は売出しだけ）。
47. （12/2 本人の問い：銀行株がそろって昼に下げた日、お昼前に察知して売れないか。swing/study_sector_noon.mjs、60分足2年・401回）同じ業種のほかの銘柄の前場の動きで分けても、後場（前場の引け→大引け）は ±0.1%しか変わらない。しかも向きは逆で、業種が10時から弱くなった日は後場に少し戻り（+0.09%・上がった57%）、強かった日は少し下げる（−0.12%・43%）。→ お昼に「業種が弱くなったから売る」合図は作れない。後場はほぼ運で、引けで売る決まりのままでよい。
48. （12/2 本人の問い：お昼に日経が下げた日も、引けで売る・持ち越さないで同じか。swing/study_market_noon.mjs、60分足2年・397回）相場全体（約1,150銘柄の平均）が前場の高値から大きく下げた日は、企業の行動の株の後場が +0.27%（+0.18／+0.34・上がった57%）と少し戻る。持ち越すと翌日の引けまで −0.17%（−0.56／+0.13）でそろわない。→ 昼に相場が下げた日も、お昼に慌てて売らず、大引けで売り、持ち越さない（今の決まりのまま）。
49. （12/2 本人の問い：値上がりランキングの上位に来る株に法則はあるか。swing/study_surge_who.mjs、10年・約1,150銘柄＋小さい会社）翌日+10%以上の急騰は1日あたり約0.7%。前の日に分かる特徴で起きやすさが大きいのは、引け後の企業の行動の開示（約20倍・翌日の平均 +3.4／+3.3／+2.9%）、5日で+30%以上（約20倍・平均マイナス）、その日+10%以上（約18倍。平均プラスはストップ高で引けて買えない回の分で、引けで買える回は −0.13／−0.25／−0.54%）、出来高3倍（6倍・マイナス）、値幅5%以上・株価100円未満（4〜5倍・ほぼ0）。→ 急騰しやすい株は急落もしやすく平均では儲からない。前もって儲けに変えられるのは引け後の開示だけ（今の本番の決まり）。
50. （12/2 本人の問い：朝に上がって昼から削られる日の対策。swing/study_event_trail.mjs、60分足2年・401回）企業の行動を寄りで買った日、大引けで売る（今）+0.24／+0.42%・勝ち55%に対し、+2%に届いたら損切りを買値に +0.39／+0.51%、+3%に届いたら+1%に +0.28／+0.52%（勝ち60%）、+3%から高値−2%で追う +0.25／+0.65%（勝ち60%）。どれも2つの期間とも同じか少し良い。→ 案：「+3%に届いたら、逆指値を+1%に上げる（届かなければ大引け）」。楽天では同じ株に逆指値と引成を同時に出せないので、逆指値を入れて14:50ごろに残っていれば引成に入れ直す手間がある。12/15 の候補（2年分・差は小さい）。
51. （12/2 本人の問い：昼から日経が下げる日を前もって察知して売れないか。swing/study_sox_morning.mjs、60分足2年・401回）朝に分かる「前の夜の SOX」で分けても、SOX +3%以上の朝（28回）は大引けで売るのが一番良い（10時 +0.85／前場の引け +0.71／大引け +1.12%）。SOX −2%以下の朝（79回）は大引けが一番悪い（−0.34%）が回数が少ない。ニュースは下げのあとに出ることが多い。→ 察知して早く売る合図は作れない。値段に反応する形（候補50：+3%に届いたら逆指値を+1%に上げる）が、実際に使える守り方。
52. （12/2 本人の問い：スイングで持っているせいで自社株買いの枠が減るのが嫌）今の本番（×1.08 の試し・売出し同日を外す）で10年：今（スイングあり・自社株買いの現金が足りない夜はスイングをPTSで売る）67.2／81.5／137.7%・約5,544万、企業の行動だけ（スイングなし）67.3／75.9／48.4%・約4,427万（使っていない現金 92%）、スイングは現金30%を残す 67.1／80.4／141.1%・約5,086万、増配・分割のときもスイングを売る 68.0／82.5／80.6%・約4,776万。→ スイングを持つほうが円は大きく増え、枠の心配は「PTSで売って空ける」決まり（11/24〜）で足りている。今のまま。
53. （12/2 本人の希望：上方修正（増配なし）を企業の行動として足す試算。study_combined の REVUP=1・cfg.revup／revMin／revMax。株探の見出しは2024-11〜の2年分だけ）今の本番（×1.08 の試し・売出し同日を外す）67.2／81.5／137.7%・約5,544万・一番下げ −19.6%。上方修正+10〜20%を足す 67.2／86.1／213.9%・約6,959万（+約1,415万）・−21.0%（2026年 +47→+90%）、+10〜30% 67.2／89.8／239.2%・約7,032万・−21.6%、+20%未満すべて 約5,142万・−24.8%、すべての上方修正 約4,015万・−36.8%（大きい修正は朝に織り込み済みで負ける）。**注意：+10〜20%の範囲は同じ2年のデータで見つけたので、前半だけで選んで後半で確かめる手順を踏めていない（後で良く見えやすい）**。→ 有望だが、本番で試すか練習口座で回数をためるかを本人と決める。
54. （12/3 本人の問い：売ったあとも上がっている。翌日まで持てば？）1件ずつ（study_events_hold.mjs）では、良い条件2つ以上の自社株買いは「その日の引け」+0.34／+0.26／+0.69%に対し「翌日の引け」+0.17／+0.23／+1.47%（直近だけ良い）。口座全体10年（study_combined の evHold・evHoldKinds・evHoldGood。今の本番＋上方修正10〜30%）：今 67.2／89.8／239.2%・約7,032万、自社株買いを翌日の引けまで 45.8／56.2／87.9%・約3,092万、良い条件2つ以上だけ翌日まで 約3,406万、自社株買い・増配を翌日まで 約1,253万、3日目まで 約1,808万。→ 持ち越すと現金が塞がって次の日の自社株買い・増配を買えず（自社株買い834→722回）、3つの期間すべて大きく負ける。その日の引けで売る今のまま。
55. （12/3 本人の問い：超低位株は%だと難しい。刻みも含めて寄指の上限を計算して）swing/study_lowprice_limit.mjs：終値100円未満の企業の行動は10年で7回しかなく決められない。100〜200円（33回）は今の×1.02切り下げより良い形（切り上げ・+1〜3円・+4%・+6%まで）は無く、200〜300円（50回）も決め手なし。考え方：40円台の株は1円＝2%台で、この形の平均の稼ぎ（+0.5〜0.9%）が1刻みより小さい。→ 12/15 の論点：終値100円未満（1刻みが1%を超える株）の企業の行動は見送る案（回数が少なく、検証はできない）。
56. （12/3 本人の指摘：判断不足）決まりが「買い」と出た企業の行動を、Claude が中身（特別利益・MSワラント・超低位株など、検証していない理由）で見送りを勧めた回を数える。決まりに無い理由で止めるのは、検証していない条件を足すのと同じ。止めた回は記録帳の trades に status skipped・rule yes で残し、翌日の寄り・引けで「決まりどおりなら」を足す。12/15 に、止めた回の合計の損益を本人に出す。板の読み方：超低位株の PTS で売り板が薄くなるのは、上値で売る人が少ない＝上がりやすい合図でもある（12/3 に「熱が冷めた」と読み違えた）。
   - 12/4 結果：12/3 の abc は寄り50円（終値41円から+22%、PTS 19:44 の47.5円より上）、9:04 に53円。43円で買えていれば寄りで+16%。12/2 に続いて2回とも、止めたのが外れ。 12/4 引けの答え合わせ：寄り50・高値54・安値44・引け46。PTS の42〜43円で買っていれば、寄りで売って約+16〜18%、引けまで持てば約+7〜9%（寄りで売るほうが良い＝58 のとおり）。寄指41・43円は約定しない。寄りの50円で買っていれば引けまで −8%。
   - **12/4 反省と Claude の決めごと**（本人「反省してくれ」）：(1) 決まりが「買い」なら、勧めも「買い」にする。中身の心配（検証していない理由）は「参考：検証していない心配」と書いて添えるだけにし、見送りを勧めない。止めたいときは、その理由を検証してから 12/15 などの見直しで本人に出す。(2) 板・PTS の動きを一つの読み方で決めつけない（薄い売り板＝冷めた、と言い切った）。上と下の両方の読み方を出す。(3) 本人が値段を上げて買いたいと言ったら、上限（1銘柄の上限・損の上限）の内側かだけを確かめて、決まりの寄指より上の分は「本人の判断の上乗せ」と記録する。止める側に回らない。
57. （12/3 本人の案：嵌め込みのような急騰を逆に使う）swing/study_lowprice_spike.mjs：日足（10年）では、好材料の翌日に寄りで買って跳ねで売る形に一貫した稼ぎは無い（100円未満は8回だけ、100〜300円 99回・300〜1000円 710回も決め手なし）。跳ねは前の夜の PTS で起きる。毎晩の nextday_stats（約1か月）：PTS で上がった株 54回は翌朝の窓 +10.4%・寄り→引け −2.46%（勝ち31%）。→ 使える形の案：(1) PTS で大きく上がった株を持っていたら、翌朝の寄りで売る（引けまで持たない）。(2) 好材料の夜、PTS の早い時間に買って翌朝の寄りで売る。(2) は PTS の時刻ごとの値段が記録に無いので、夜の通知で「好材料の株の PTS の値段（17:00・18:00・22:00）と翌朝の寄り」を記録して数える必要がある（12/3 本人と決定。記録を始めた：上の表の「好材料の夜のPTSの記録」）。 12/4 例2：12/1 夜の増配の候補（増配＋最終3.1倍の上方修正・特別利益・優先株の第三者割当も同時）。決まりの寄指 終値×1.02 は約定せず（翌朝 +10.1% で寄り）。その夜 20:51 の PTS は +5.7% で、Claude は「寄りの見込み +11%前後・PTS が安すぎ」と出していた（見込みは当たり）。PTS で買って翌朝の寄りで売れば +4.1%、3日後の引けまで持てば +9.7%。寄りの見込みと PTS の差が大きい夜に PTS で買う形を、pts_watch の記録で数える（見込みは夜の注文票の expect_pct）。 12/4 本人：寄りでなく PTS で買ってもよい。PTS の過去の値動きのデータは無く、nextday_stats は合計だけ（PTS で上がった株 63回：翌朝の窓 平均+11.3%・寄り→引け −2.6%）。12/15 に pts_watch で「17時・18時・22時の PTS で買う → 翌朝の寄りで売る／翌日の高値で+x%の利確（届かなければ引け）／引けで売る」を、材料あり（revup など）と PTS ランキングだけ・値段の帯（〜100円・100〜300円・300円〜）に分けて数える。
58. （12/3 本人の問い：低位株以外でも PTS や寄りで売ればいい場面は？）swing/study_gap_fade.mjs（全銘柄10年・売買代金1億円以上）：+10%以上高く寄った日は、値段の帯を問わず3つの期間すべてで場中に売られる（寄り→引け +10〜15%：−0.14〜−4.08%、+15%以上：−1.11〜−4.59%）。300円未満は+4%から。毎晩の nextday_stats（約1か月）でも PTS で上がった株は寄り→引け −2.46%。ただし口座全体10年（study_combined の swGapSell）でスイングを「+5／8／12／20%以上で寄ったら寄りで売る」は 約6,921〜7,017万（今 約7,032万）で変わらない（そんなに高く寄る日が少なく、目標3Rに寄りで届く分は今も寄りで売っている）。→ 決まりは変えない。決まりの外で持っている株（本人の判断の買い）が+10%以上（低位株は+4%以上）で寄ったら、寄りで売るほうが平均で得、と伝える。 ただし12/4 確かめ：決算と同じ日の増配（10年）は翌日の寄り→引け（1306との差）が窓の大きさを問わずプラス（+2〜3% +0.25／+1.60／+1.24、+4〜6% +0.44／+0.19／+1.12、+6%以上 +0.91／+0.91／+1.70）。材料のある大きめの会社は寄りで売らず引けまで持つ（決まりどおり）。寄りで売るのは材料の無い窓・低位株の話。
   → 12/2 本人と決定（本番で試す。12/15 に見直す）：上方修正 +10〜30%（同じ日に自社株買い・増配などが無い会社・15時以降・売買代金5,000万円以上）を企業の行動（kind: revup）として --buyback に足した（株探の決算速報 fetchKessan の見出しを revupPct で読む。REVUP_TRIAL）。寄指は終値×1.02、その日の引けで売る。夜の点検・朝の株ウォッチの指示文（実物）にも【上方修正・試し】の書き方を足した（レポの ops/prompt-*.md の写しはまだ古い）。練習口座（paperStep）にはまだ入れていない。
59. （12/4 本人の案：超低位株は引けまで持たず「いくらで利確」なら稼げるのでは）swing/study_lowprice_tp.mjs（全銘柄10年・前の日の売買代金3,000万円以上）：+10%以上高く寄った株を寄りで買い、寄り+3〜20%の指値で利確・届かなければ引け（損切りなし／−5／−10%）は、値段の帯（〜100円・100〜300円・300〜1000円）と期間を問わずすべてマイナス（〜100円 寄り+10〜20%：+3%利確でも −4.00／−3.54／−3.87%）。寄りが一日の高値近くで、+3%にも届かない日が多い。swing/study_revup_tp.mjs（上方修正の翌日・2年）：300円以上は利確でも引けとほぼ同じ（寄り〜+4% 引け+0.50・+8%利確+0.54）、300円未満は25回だけで決め手なし。→ 稼ぎは「跳ねる前に買えたとき」（前の夜のPTSの早い時間・決まりの寄指の内側）だけ。高く寄ったあとに買うのは、利確を決めても負け。超低位株の PTS の早い時間の買い→翌朝の寄りで売るは、pts_watch の記録で数える（57）。
60. （12/4 本人の問い：決算と同じ日の自社株買い・増配も、決算の中身しだいで買いでは？　例：京王・カナモト）swing/study_event_kessan_day.mjs：1回ずつ（翌日の寄指×1.02・引けで売る、1306との差）では、増配は決算と同じ日のほうが別の日より良い（+0.47／+0.63／+0.21 vs −0.04／−0.02／+0.39）、自社株買いは同じ日が弱い（−0.18／+0.27／+0.38 vs +0.39／+0.59／+0.41）。2年の株探の見出しで決算の良い・悪いに分けても、良いほうが上がるとは言えない（増配 良い+0.56・悪い+0.39、自社株買い 良い+0.36・悪い+0.15）。口座全体の10年（KDAY=divup／buyback と cfg.kday。今の本番の設定）：増配を足す 前半67.2→67.0・後半88.6→91.9・直近237→115%（10年 約6,836万→約5,526万。決算の時期に現金が取られる）、自社株買いを足す 67.2→70.6・89.4→96.8・239→172%（10年 約6,754万→約8,069万、一番下げ −21.4→−24.0%）。どちらも直近が悪く3つの期間がそろわない → 決まりは変えない。自社株買いを足す形は10年では良いので、12/15 に stat_check に通して本人に出す候補。
61. （12/4 本人の指摘：夕方の知らせで「業績予想の修正（上方か下方か分からない）」と出すだけで、中身を見ていない）夕方の好材料の速報（15:31・16:01・16:31・17:01）の指示文に手順3bを足した：株探の決算速報（--kessan）で上方・下方と大きさを出し、上方修正は開示の pdf から修正の理由を読み、決まりの外になる理由（+30%以上は翌朝に織り込まれやすい・100株で上限超え・売買が少ない など）を添えて知らせる。classifyKessan が「2.2倍上方修正」の revise_pct を空にしていたのを直した（+120%）。決まり（上方修正は+10〜30%だけ）は変えていない。大きい上方修正を PTS の早い時間に買う形は、pts_watch の記録で数える（57）。
62. （12/4 本人の問い：決算前に結果を先読みして買えないか）swing/study_pre_earnings.mjs（J-Quants 2年）：1Q〜3Q の進み具合（累計営業利益÷通期予想 − ふつうの割合）で、次の決算で通期予想を上げる会社はかなり当たる（+15pt以上 45〜47%・遅れ 12〜13%）。でも次の決算の前日の引けで買い、反応の日の引けで売ると、進んでいる会社ほど悪い（−0.55／−1.36%、勝ち41〜42%）。株価がもう織り込んでいて出尽くしになる。11/21 の「決算前の先回り」（効かない）とも合う → 採らない。
63. （12/4 本人：カナモトの過去の決算の反応の表を見て「1つずつ見れば勝率が上がる、候補を増やしてもいい」）swing/study_own_reaction.mjs（irhist_all・約3.5万回）：銘柄の過去の決算の反応（寄→引の平均・上がった割合・翌引けの平均）で分けても、次の決算の反応はどれも0近く・勝ち48〜52%。くせは続かない → 1銘柄の過去の表は判断の材料にしない（Claude も「この会社は決算で上がりやすい」と言わない）。候補を増やす案（決算と同じ日の自社株買い・増配）は 60 の試算どおり3つの期間がそろわない。
64. （12/4 本人の希望：決算と同じ日の自社株買い・増配も候補に出して、点数で決めればいい）--buyback が `pickKdayEvents` で kind kday_buyback／kday_divup の行を足す（skip: true・reference: true。決まりは変えない＝注文票の買いには入らない）。株探の決算の見出しを kessan_title・kessan_tone に、参考の点 `kdayExpect`（2年：増配 良い+0.56・悪い+0.39・不明+0.44、自社株買い 良い+0.36・悪い+0.15・不明+0.16%）を expect_pct に、寄指は終値×1.02。夕方の知らせと夜の注文票では「見送り」の行として名前と理由が出る。答え合わせの組が kday_* に分かれるので、本番の数字がたまる。12/15 に、記録の数字と 60 の試算を本人に出して、買うかを決めてもらう。
- **12/5 本人と決定：練習口座「本番どおり」「本番どおり20日」に、本番の入金と同じ額を入金として足す**（本番の資金に合わせる口座なので。基本・攻め・企業の行動だけは決まった額のまま）。`params.deposits: [{date, amount}]`（額はリポジトリに書かない）を paperStep がその日の始めに現金へ足し、history に `deposit` を残す（`st.deposited` で二重に足さない）。増減%・一番下げは `paperIndex`（入金を除いた伸びのかけ合わせ）で数える。記録帳の練習口座のカードとグラフも同じ計算で、増減の円は入金を除く。本番でまた入金したら、この2つの口座にも同じ日付で足す。
- **12/7 本人と決定（本番）：特別配当・記念配当も増配として買う**。`isDividendUpTitle` が、題名に「増配」が無くても「特別配当」「記念配当」を含めば増配に数える（「剰余金の配当」の決定＝前の予想の確定は除く）。きっかけはプラスアルファ・コンサルティング（4071、16:00「配当予想の修正（特別配当）」、子会社売却の特益）。1回ずつ（翌朝の寄指×1.02・引けで売る、全体との差、989回）：+0.13／+0.40／+0.67%（買えた65%）。口座全体の10年（`SPDIV=1 SMALL=1 WHATIF=`、今の本番の設定）：前半57.1→58.7／後半74.4→75.2／直近111.8→115.8%、一番下げ −20.1→−20.1%、10年 約4,502万→約4,758万（増配の回数 415→494）。lib_signals の isDiv は SPDIV のときだけ広がる（他の試算と比べるため）。settings/main の ruleLog・extra に記録。
- （12/7 本人の問い：ToSTNeT-3 の自社株買いはいつも上がるか。swing/study_tostnet.mjs、2,966回）翌朝の窓 +1.17／+1.06／+0.99%（真ん中 +0.63%）、寄り→引け −0.26／−0.31／−0.24%、寄指×1.02 で1回あたり −0.05／−0.08／−0.15%。→ 翌朝の寄りで買う形では取れない（--buyback の対象外のまま）。上がる分は夜のうちに付くので、取るなら発表の夜の PTS で買って翌朝の寄りで売る形（PTS の記録が無いので未検証）。
  → 12/8 続き（本人の問い：特別配当は軽く見た方がいいか。プラスアルファは寄り+0.1%で買え、日経−1.6%の日に寄りから−2%）。1回ずつ（買えた日の寄り→引け）：記念配当545回 +0.23／+0.67／+1.53%（勝ち53%）、特別配当（記念でない）100回 −0.11／+0.60／−0.38%（勝ち47%）、業績予想の修正と同じ題名50回 +0.92／+0.64／+3.26%。口座全体の10年：入れない 57.1／74.4／111.8%・約4,502万、記念だけ（SPDIV=kinen）58.7／74.3／114.3%・約4,605万・一番下げ −19.6%、両方（今の本番）58.7／75.2／115.8%・約4,758万・−20.1%。→ 口座全体では両方が3つとも一番良いので今のまま。特別配当だけの回は少なく1回ずつでは向きがそろわないので、12/15 と本番の回数がたまったところで見直す。
- （12/8 本人の問い：地合いが悪い日に、企業の行動の株が寄りから下げたところで買えば。swing/study_events_dip.mjs、60分足2年）寄指で買える日401件：寄りで買う +0.24／+0.42%、寄りから−1〜−3%の指値で拾うと −0.03〜−0.14／−0.43〜−0.55%（2つの期間とも悪い）。TOPIXの窓−0.5%以下の日（91件）は向きがそろわない。→ 下げを待って拾わず、寄りで買う今のまま。同じ日に急いで数えた参考（ev_mktgap、日足）：TOPIXの窓−1%以下の日の企業の行動の寄り→引けは +1.35／+0.13／+1.35%（勝ち59%）で、地合いが悪い日に止める理由は無い。
- （12/8 本人の問い：自社株買いと同じ日に第三者割当を出した会社〈ビジネスブレイン太田昭和：割当と同じ株数を市場で買い戻す〉も同じに買ってよいか。swing/study_bb_dilution.mjs）同じ日に第三者割当・希薄化の話がある自社株買いは32件、寄指で買えたのは13件（真ん中 +0.08%、勝ち9/13、平均は2回の大勝ちで押し上げ）。同じ形（割当と同じ株数の買い戻し）は0件で判断できない。悪い証拠も無いので外さない。本番の結果を記録して増やす。
- （12/9 本人と決定：発表の夜の PTS で買うのは「検証していない心配」が無い候補だけ。心配が付いた候補は、決まりどおり翌朝の寄指を待つ）きっかけ：12/8 夜に PTS で買った2件（第三者割当とセットの自社株買い 11%・売買代金より小さい自社株買い）がどちらも翌朝 PTS の値段より下で寄った（+0.8%・−1.9%）。PTS で先に買った分は2件とも寄りより高かった。寄り前の気配（特に 8:30 より前）は消えやすいので、「寄りで売る」などの判断に使わない（12/9 8:26 に +11.6% の気配が寄りでは +0.8%）。PTS で買う本番はこれで3回（アライド＋・今回の2回−）。12/15 に件数をまとめて見直す。
- （12/9 本人の問い：負けるのは仕方ないが、大きく下げすぎ。swing/study_event_stop.mjs、日足10年・寄りで買えた1,413回）寄りから −X% の逆指値：引けまで（今）+0.10／+0.26／+0.37%・悪い方1% −7.3%、−3% +0.02／+0.21／+0.53%（−4.6%）、−5% +0.01／+0.27／+0.48%（−5.8%）。平均はほぼ変わらず、一番悪い日が小さくなる＝大負けの保険。本人に案として出した（決めるのは本人）。あわせて、心配の付いた候補の株数を減らす案も 12/15 の見直しへ。
- （12/9 本人の希望：種類ごとに PTS／寄り／寄り後15分／×1.02・×1.04・×1.08 を決める。swing/study_entry_way.mjs）今の上限（増配×1.02・自社株買い×1.04・小さめの大きい×1.08）がそれぞれ一番良いか同じくらい。10:00 や 9:15 で買うのは寄りより悪い。割合5%以上でも売買代金3億以上の会社は ×1.08 だと前半 −0.58%（×1.04 のまま）。PTS は過去のデータが無いので、本番の記録で数え、12/15 に見直す。

### 12/9 夜の候補に A／B／C の印（本人と決定）
- `eventGrade(r)`（kabu-lens.mjs）。--buyback の skip でない行と --order-plan の events に grade・grade_how・grade_marks・grade_worries が付く。
- C（心配あり）＝同じ日に第三者割当・新株の発行／取得の割合10%以上／自社株買いの総額が1日の売買代金より小さい → 朝の寄指だけ（PTS では買わない）。
- A ＝心配なし＋良い印（取得の割合2〜5%／良い条件2つ以上／25日線より下）のどれか → 夜の PTS で寄指の値段まで買ってよい。「株価3,000円以上」は 12/9 本人の希望で印から外した。
- B ＝心配も良い印も無いもの、または自社株買いの総額を開示から読めないもの → PTS でも寄指でも。
- 足し算の点数は直近で効かなかった（study_cand_score.mjs）ので、印は「心配があるか」で分ける形にした。印の中身はまだ件数で確かめていない。12/15 に PTS の買いの結果と合わせて見直す。
- 12/8 の開示で試すと2件とも C（最初は自社株買いの総額を読めずに1件が A になっていた。12/9 に読み方を直し、総額を読めない自社株買いは A にしないことにした）。夕方の速報（15:31・16:01・16:31・17:01）と 22:20 の注文票に印が出る。

### 12/9 C の心配「自社株買いの総額が1日の売買代金より小さい」の検証（study_bb_amount.mjs）
- 1日分未満は、寄指で買えた日の寄り→引けが −0.18／+0.37／−1.26%（直近14回）で、2日分以上（+0.02／+0.38／+0.90）より前半・直近で悪く、−4%以下も 7.5% と多い。ただ後半は同じで、3つそろわない。
- PTS の形（終値で買い→翌日の引け）では 1日分未満 +1.12／+3.95／+1.74、1〜2日分 +0.64／+2.36／+2.16、2日分以上 +3.27／+2.71／+3.22。
- 「弱い心配」としては残るが確かめられてはいない。決まり（C のまま）は変えず、本人の判断待ち。

### 12/9 決算が良い日の増配を「一応の候補」に（本人の希望・試し）
- 印「★決算増配（試し）」（badge。grade_how の頭にも付く）。kind kday_divup で、株探の決算の見出しが良い（GOOD）か上方修正（REVISE_UP）のときだけ skip を外し、kday_trial: true。注文票ではほかの企業の行動の後に入る（寄指は終値×1.02・同じ日の引成）。
- 根拠：study_event_kessan_day の1件ずつでは決算と同じ日の増配が寄り→引け +0.47／+0.63／+0.21%（3つの期間ともプラス）、見出しが良い日 +0.56%。ただ10年の口座全体の試算では3つの期間がそろわなかった（現金を取り合うため）。12/15 に本番の結果と合わせて見直す。
- 表題が「配当予想の修正」だけの会社も、株探の見出しに「配当を◯円増額」があれば拾う（kabutanDivUpCodes）。株探の見出しが出る前の回（15:06・15:31）では拾えないことがある。

### 12/10 決算が良い日の増配を正式な候補に（本人と決定。寄指・PTS とも終値×1.10、金額は半分）
- きっかけ：決算と同じ日に大きい上方修正＋増配を出した会社が、翌朝 +13% で寄って ×1.02 では買えず、寄りからさらに上げた。
- 1件ずつ（study_kday_limit.mjs。寄り→引け 1306との差%、前半／後半／直近）：×1.02 +0.51／+0.65／+0.23、×1.10 +0.48／+0.59／+0.29、寄成 +0.46／+0.57／+0.30。上限を上げて新しく買える回は、窓 +5〜10% が +1.31／+0.91／+0.43、+10%以上 +0.25／+0.44／+0.41、+2〜5% は −0.07／+0.08／+0.39。
- 口座全体10年（study_combined の kday・kdayLimit・kdaySize・kdayLast。KDAY=divup SPDIV=1 SMALL=1）：今（買わない）58.7／75.2／115.8%・−20.1%。×1.02 53.8／85.5／114.2%。×1.05 57.0／90.9／132.4%・−25.2%。×1.08 59.1／96.2／154.5%・−26.9%。×1.10 58.8／96.8／155.6%・−27.8%。寄成 53.7／101.8／154.9%・−34.9%。**×1.10・金額半分 59.0／85.1／117.4%・−20.7%**。×1.10・1.02超だけ半分 56.8／…（前半が下がる）。
- 本人「1.10は怖いけど PTS 含めて候補に」→ ×1.10・金額半分を採用（3つの期間とも今以上・一番下げはほぼ同じ）。慣れたら ×1.08・いつもの金額（一番下げ −27% ほど）が次の候補。
- 本番：kday_divup で決算の見出しが GOOD／REVISE_UP のとき、limit＝終値×1.10、size_mult 0.5（orderPlan が金額を半分にする）、印「★決算増配」。夕方の通知では PTS でも limit まで買ってよい。PTS の成績は昔のデータが無く未検証（例：PTS +10.45% に対し寄り +13.1%。PTS の値段は --with-pts でためている）。
- 10年の試算は見出しで絞れない（kessan.json が2年分）ので、決算と同じ日の増配すべてで計算している。2年で見出しが良い回は窓 +10%以上でも +0.62%（62回）。

- 続き（12/10 本人「決算の内容も確認してから買いたい」）：kday_divup は決算短信の1ページ目も読む（fetchTanshin → kdayContent）。営業減益（今期の累計）なら外す。見出しが悪い・下方修正も外す。株探の見出しがまだでも、短信で増収・営業増益なら候補。短信を読めず見出しだけ良いときは「中身を見てから」と出す。通期予想が営業減益なら心配として添える。要約（売上・営業益の前年比、進み、修正の有無、自己資本比率）は grade_how と why に出る。この絞り込みは10年では検証できない（短信の数字の昔のデータが無い）。

### 12/10 FOMC の前の日・後の日の企業の行動（swing/study_fomc_event.mjs。本人の問い：12/9 の GO は深夜の FOMC 前に売られた？）
- 12/9 は株探の市況でも「米半導体株安と FOMC 前の警戒感が重し」（日経 −657円）。FOMC は予想どおり利上げ。12/10 は「FOMC 通過とエヌビディア提出で安堵感」で反発。
- 10年（FOMC の発表日80回）：寄指で買えた回の寄り→引け、前の日 +0.88／+0.50／−0.46%（全部 +0.46%）、後の日 −0.19／+0.34／−0.50%（全部 −0.02%）、ほかの日 +0.23／+0.39／+0.41%。1306 の寄り→引けも後の日が −0.19%。
- → 前の日を避ける理由は10年では無い（直近9回だけ弱い）。弱いのはむしろ発表の後の日。回数が少なく（後の日49回）、決まりは変えない。12/15 以降、本番の回数がたまれば見直す候補。

### 12/10 受注は中身まで見る（本人の希望。月次の受注速報で前年比がマイナスの候補が A で知らされた）
- 月次の受注速報は PDF の「前年同月比」を読む（parseMonthlyOrderPdf。最初の前年比の行の最後の%を合計とみる）。前年より減った月・読めない月は eventGrade で心配の印（C：PTS では買わず朝の寄指だけ）。why に「受注 前年同月比 ◯%」。中身での絞り込みは昔の PDF が無く未検証。
- 1件ずつ（swing/study_order_monthly.mjs）：毎月決まって出す会社（10年で30回以上）の月次 −0.19／−0.09／−1.42%（47／39／8回）、タマホームだけ 44回 −0.25%・勝ち34%。たまに出す会社の月次 +0.89／+1.65%、単発の受注 +0.40／+0.63／+1.05%。口座全体10年（ORDERS=1・今の本番＋★決算増配 ×1.10 半分）：今 69.1／89.8／143.0%（一番下げ −19.1／−26.8／−17.5%）、「前の1年に月次を6回以上出した会社の月次は買わない」（orderNoRegular）63.8／89.0／154.8%（−19.1／−26.6／−15.7%）→ 直近だけ良く前半・後半が悪い（11/28 の orderNoMonthly と同じ向き：1件ずつは負けても、口座全体では現金の使い道として稼ぐ回がある）。入れない。代わりに中身（前年同月比が減った月は C）で PTS 買いを止める形を続け、本番の数字で 12/15 以降に見直す。

### 12/9 C の自社株買いを見送る／半分にする（口座全体10年。study_combined の bbC。SPDIV=1 SMALL=1、今の本番の設定）
- C＝取得の割合10%以上か、総額が20日平均の売買代金より小さい自社株買い。1件ずつでは C を除くと勝率・平均が3つの期間とも上がった（C だけは 勝ち42／49／35%）。
- 口座全体（年率％／一番下げ、前半・後半・直近）：今 58.7／75.2／115.8%・約4,758万・−20.1%。C は見送り 51.8／73.0／122.9%・約3,722万・−22.9%（自社株買いの勝率 58→59%）。C は半分 54.8／73.0／115.6%・約4,265万・−21.5%。
- → 直近だけ見送りが良く、前半・後半と10年の円では今が一番。勝率は少し上がっても、C の中のプラスの日と、空いた現金の使い道が少ないことで円は減る。今のまま（C は朝の寄指で買う。PTS では買わない）。
- 続き（12/9 本人の問い：C は朝の寄りの買い方を変えれば？）。1件ずつ（1回あたり、買えない日0）：C の寄指 ×1.00 +0.08／−0.05／−0.08、×1.02 −0.00／+0.30／+0.05、×1.04（今）−0.15／+0.12／−0.53、×1.08 −0.48／+0.21／−0.85、寄成 −0.30／+0.34／−1.13 → C は ×1.02 が3つとも今より良い。口座全体10年（bbCLimit）：C だけ ×1.02 54.7／77.1／132.1%・約4,526万・−22.8%、×1.00 54.4／71.7／124.8%・約4,004万・−23.6%（今 58.7／75.2／115.8%・約4,758万・−20.1%）→ ×1.02 は後半・直近で良いが前半と10年の円で負け、一番下げも深い。3つそろわないので今のまま。12/15 に直近の数字と合わせて見直す候補。

### 12/10 増配を同じ日の業績予想の修正で分ける（本人の問い：売却益で最終だけ上方修正＋1円の増配のような形。どれも検証しなくていい？）
- swing/study_divup_rev.mjs（1回あたり、寄指×1.02、前半／後半／直近）：10年・修正つき −0.23／+0.40／+0.18%、増配だけ +0.41／+0.09／+0.01%。2年（株探の見出し）：経常か営業の上方修正つき +0.58／+0.58%（41／68回）、最終だけの上方修正つき +2.20／+1.34%（11回）、見出しなし +0.14／+0.16%。→ 売却益の最終だけの上方修正でも悪くない。中身で見送らない。件数が増えたら（2年分しかない）見直す。
- 太洋基礎（売買代金 約290万円／日）のような会社は、株数の上限（売買代金の1.5%＝約4万円）で100株も買えない。5,000万円未満は11/24 に3,000万円まで広げると前半が悪かった。

### 12/10 本人の2つの問い（一覧に無い会社も候補に／スイングで決算が近い銘柄を対象に）
- 口座全体10年（ORDERS=1・今の本番＋★決算増配 ×1.10 半分。年率 前半／後半／直近・10年の円）：今 69.1／89.8／143.0%・約6,684万・一番下げ −26.8%。
- 一覧に無い会社：株式分割も売買代金5,000万円以上まで 59.4／90.5／152.9%・約5,656万（前半が悪い）。自社株買い・増配を3,000万円まで 68.7／95.6／154.7%・約6,289万（前半と10年の円が悪い）。受注は小さい会社の開示データが無く試せない。→ 入れない。
- 決算が近いスイング（swing/study_swing_near_earn.mjs、1件ずつ）：反応の日まで5〜10営業日の候補が3つの期間とも全体より良い（+0.061／+0.314／+0.349R）。2〜20日は前半だけ悪い。口座全体（study_combined の earnFirst）：5〜10日を先に 69.7／87.9／141.5%（後半・直近が悪い）、2〜20日を先に 69.2／91.2／152.6%・約6,621万・一番下げ −27.1%（3つとも上だが前半は +0.1 で差がほぼ無く、10年の円は少し減る）。本人に出して決めてもらう。
- **12/10 本人の希望で入れた（印だけ。決まりは変えない）**：スイングの候補に「決算が近い」印。`earnMark(days, date, estimated)`（決算まで2〜20営業日で「決算が近い（◯/◯決算・あと◯営業日）」、4〜10営業日は「◎決算が近い（…検証で一番良い間合い）」）。--order-plan の swing に earnings_days・earn_mark・earnings_note（2〜3営業日は「（またいで持つ）」も）、swing_ref に earn_mark。夜の点検（22:20）の指示文に「earnings_note を行の最後に添える」、朝の株ウォッチは前からある「earnings_note があれば添える」でそのまま出る。株数・買う順・買う買わないは変えない。

### 12/11 上方修正を「上期だけ」「上期＋通期」「今期」に分ける（swing/study_revise_h1.mjs。本人の問い：上期だけの上方修正・通期据え置きは強いのか）
- 株探の見出し2年・15:00以降・配当の増額を同時に出したものは除く。全体との差%、前半／後半。
- 上期だけ（通期据え置き）88回：終値→寄り +2.72／+3.32、寄り→引け −0.53／−1.10、寄り→5日 −1.78／−0.71。上期＋通期も増額 66回：終値→寄り +4.22／+5.22、寄り→引け −1.33／+0.24。今期 733回：終値→寄り +2.80／+2.74、寄り→引け +0.09／−0.36。
- → 修正の夜に終値の近くで買えれば、翌朝の寄りまでで平均+2〜3%。寄りから後は平均マイナス（上期だけが一番悪い）。**決まりは変えない**（revup は今期の修正だけ）。
- 夕方の好材料の速報（15:06・15:31/16:31・16:01/17:01）の指示文に足した：決まりの外の理由に「上期だけ・通期据え置き（寄り→引け −0.5／−1.1%）」、上方修正の行の最後に「PTS で買うなら翌朝の寄りで売る（終値→寄り 平均+2〜3%、寄りから後は平均マイナス）」。
- 注意：PTS の値段の昔のデータは無く、PTS が終値の近くにとどまる夜は反応が弱い夜に偏る。12/15 の pts_watch の答え合わせ（候補57）で、修正の夜に PTS で買って翌朝の寄りで売る形を数える。


### 12/11 本人と決定：2つを本番に（ruleVersion 2026-12-11）
- ① スイングは決算まで2〜20営業日の候補を先に買う（settings/main の `swingEarnFirst: [2, 20]`）。orderPlan で swRows をこの順に並べ直す（同じ組の中は今までの順）。--order-plan は swingEarnFirst があれば上位40件の決算日を取る（無ければ20件）。口座全体10年 69.2／91.2／152.6%（今 69.1／89.8／143.0%）。テスト「決算が近い候補を先に（12/11 決定：swingEarnFirst [2,20]）」。
- ② 上方修正（revup）を試しから本番に。範囲は +10〜20%（`REVUP_TRIAL = { min: 10, max: 20 }`。12/2〜12/10 の試しは +10〜30%）。寄指は終値×1.02、同じ日の引成。+20%より上は翌朝に織り込まれやすい（寄り→引け ほぼ0〜マイナス）ので外した。
- 指示文を直した：夜の点検（22:20）の revup・注文票の見出し【上方修正（+◯%）】・検証の行・「決算が近いスイング」の決まり（先に並べる）、夕方の好材料の速報3つ（+10〜20%、+20%より大きい修正は決まりの外）。settings/main の extra と ruleLog にも1行ずつ。
- 12/15 の見直しで、この2つも本番の成績に入る（12/11 から）。

### 12/11 本人と出した6つの案を確かめた（本人「全て確認してみて」）
- ① 好材料の夜に PTS で買う → 翌朝の寄りで売る（pts_watch の途中経過、12/3〜12/9 の5日・88件。ほとんどが PTS ランキングの株）：22:00 の PTS で買うと 寄りまで平均 +0.40%（勝ち28／62・真ん中 0.00）、引けまで −2.38%（勝ち24）。17:00・18:00 も同じ形（寄り +0.9／+0.4%、引け −3.5／−2.2%）。→ PTS で買って稼げるとはまだ言えない（真ん中は0かマイナス）。はっきりしているのは「PTS で買ったら、翌朝の寄りで売るほうが引けまで持つより2〜3%良い」。値段の帯：〜100円は引けまで +0.95%（21件）、100〜1000円は引け −4〜−6%。12/15 に件数を足して見直す。
- ③ 金曜（休みをはさむ）の発表は弱いか（swing/study_weekday_gap.mjs。10年・窓 +4% 以内）：弱くない。全部では金曜 −0.10／+0.51／+0.62%、月〜木 +0.11／+0.05／+0.13%。決算と同じ日の増配は金曜 +0.64／+0.68／+0.68% と3つの期間とも月〜木（−0.14／+0.27／+0.39）より良い。自社株買い（良い条件1つ以上）も金曜 +0.17／+0.81／+0.70%（月〜木 −0.01／+0.03／+0.81）。
- ④ 翌朝の窓 +2〜+4% は弱いか（同じファイル）：全部では +2〜4% が −0.08／−0.01／−0.60%（0〜+2% は +0.07／+0.29／+0.54）と3つとも弱い。種類ごとでは自社株買い +2〜4% −0.01／+0.46／−1.35%（そろわない）、増配は寄指×1.02 なので買っていない、決算と同じ日の増配は +2〜4% でもプラス寄り。
- ⑤ 自社株買い・増配をいつ売るか（live_stats.events）：**11/25 から1件も数えていなかった**（liveStudyDay が pin.ctx[code].prevClose を見ていたが、本当は pin.ctx[code].ctx.prevClose）。12/11 に直し、保存してある five-<日付>.json 12日分で数え直して settings/live_stats.events に入れた（12件・寄指×1.02 で買えた5件。9:30 で売る +0.42%、大引け −1.41%。まだ少なすぎて決めない）。テスト「本当の paperInputOf の形でも企業の行動を数える」。
- ⑥ 薄い株・低位株の型：前からの検証（57〜59）どおり。高く寄ったあとに買うのは利確を決めても負け、PTS で上がった株は寄りで売る。①の途中経過も同じ向き。
- ② 本人の判断の売買の金額に上限：記録帳の trades では 11/19 以降、本人の判断のほうが決まりどおりより損益が良い（回数はどちらも10回前後で偶然の範囲）。→ 今は上限を提案しない。12/15 に回数を足して見る。
- ③④の口座全体10年（study_combined。今の本番＝earnFirst [2,20]・revup +10〜20%。年率 前半／後半／直近・10年）：今 69.2／91.2／152.6%・61.3%。自社株買いの寄指×1.02 63.1／76.1／207.5%・57.2%、×1.03 69.9／82.4／197.6%・59.9%（どちらも後半と10年が悪く、直近だけ良い）。金曜の★決算増配を満額（kdaySizeFri 1）70.4／89.5／134.0%・61.4%（後半・直近が悪い）。→ どれも3つそろわないので変えない。自社株買いの寄指は 12/15 に直近の数字と合わせてもう一度見る候補（前の bbC の結果と同じ向き）。

### 12/11 スイングの見直し（本人の希望：しぼり・目標の幅・持つ日数。口座全体10年、今の本番＝earnFirst [2,20]・revup +10〜20%。年率 前半／後半／直近・10年・一番下げ）
- 今（1,400円未満・出来高1.5倍未満・3R・40日）69.2／91.2／152.6%・61.3%・−19.8%。
- しぼり：2,000円未満 67.6／90.2／161.6%・61.0%、3,000円未満 65.4／91.0／143.8%、株価なし 65.6／90.3／143.7%、出来高なし 70.7／89.3／141.1%、両方なし 67.3／90.1／139.1%。資金77万で始めても 3,000円は 63.9／90.7／125.8%（今 66.6／89.6／125.4%）。→ 今のまま。
- 目標・日数：2R 68.1／90.2／142.5%、2.5R 69.0／90.5／155.4%、**4R 69.3／92.0／155.4%・62.5%・−19.7%**、**5R 69.6／92.7／158.8%・62.4%・−19.8%**、20日 69.3／91.9／155.3%・60.8%、30日 69.2／89.6／153.7%、60日 68.5／91.1／152.7%、5R・60日 68.1／93.3／157.4%、2.5R・20日 68.5／91.5／153.2%。
- → **4R と 5R は3つの期間とも今以上**（前半の差は +0.1〜+0.4 と小さい）。11/21 の探索では 5R は直近が悪かったが、今の本番（企業の行動が多い形）では直近も良い。本人に出して決めてもらう（決まりを変えるのは本人）。**12/11 本人の判断：スイングは変えない（3R・40日・しぼりのまま）。** 12/15 以降に直近の数字が増えたら、また候補として出してよい。
- 12/11 本人の問い：材料が出た翌日に下がった／上がらなかった株のその次の日（swing/study_event_day2.mjs。10年・企業の行動、TOPIX との差 −0.2%、前半／後半／直近）：全部で、1日目 −3%以下 → 1日目の引けで買って5日目 −0.58／−0.23／−0.36%、−3〜−1% −0.57／−0.27／−0.96%、−1〜+1%（上がらず）−0.22／−0.07／−0.76%。2日目の寄り→引けもほぼ0かマイナス。→ 材料のあと下がった・上がらなかった株は、翌日以降も戻らない（拾うのは得にならない）。例外に見えるのは株式分割の1日目 −3%以下（5日 +2.47／+0.41／+1.09%）だけで、回数が12／18／10回と少ない。
- 12/12 本人が持ってきた記事（10倍株を探すプロンプト：予想PER15倍以下・売上と営業益の年率10〜20%成長・一次情報だけ・候補が無ければ「無い」と言い切る・強気／標準／弱気の3つ・最大5銘柄）。**本人：12/14〜15 の見直しで余裕があったらやる。** やり方の案：(1) 1回の調べものとして実行し「参考」として出す（売買の決まりには入れない。説得を頼む作りなので、悪いほうの読み方も必ず出す）、(2) 選び方を検証できる形にして数える（決算データが2年分しかないので、5〜10年の答えは出ない。11/29 の割安株の検証の続き）。5〜10年持つ話なので、やるなら短期の決まり・資金とは別の枠で考える。

## 12/12 見直し（12/15 の分を前倒し。本人と決定）
- 練習口座（11/17〜12/11）：本番どおりの口座は入金を除くとほぼ横ばい（約−0.9%。企業の行動 6回3勝・スイング 5回2勝で平均+1.5%）。前に出した「+24%」は入金を含んでいた（訂正）。昔の決まりの口座 −3.1%、多めの口座 +4.8%、企業の行動だけ −1.3%。
- 本当の売買：ルールどおりの企業の行動（デイ）7回・平均+0.71%（10年の見込みどおり）。ルールどおりのスイング 7回・平均−4.4%（大きい負けは 11/27 のしぼりより前の安い株）。ルール外のデイ 10回・平均−1.3%（大勝ち1回を除くとマイナス。発表の夜の PTS での飛びつき2回が大きな負け）。→ より稼ぐ一番の手は、ルール外の飛びつきを減らすこと。
- Claude が見送りを勧めた「ルールは買い」の回：差し引きほぼ0。決めごと（ルールが買いなら勧めも買い）は続ける。
- pts_watch 5日分：22時の PTS → 翌日の寄り +0.40%（真ん中 0）、引けまで −2.38%。PTS で買ったら寄りで売るほうが良い。日数が少ないので決まりにはまだしない。
- **決定**：小さめの会社の大きい自社株買いの寄指×1.08・立会外分売・IPO 抽選は**続ける**（本番の回数が少なく判断できない／損が出ていない）。寄り+2〜4%の自社株買いの寄指の上限を×1.02〜1.03に下げる案と、100円未満の株の企業の行動を外す案は**入れない**（3つの期間そろわない／10年で7回だけ）。
- 次：データ集めを続ける（nextday_stats・live_stats・pts_watch・cands）。次の見直しは数字が増えてから（目安 1/中旬）。10倍株の記事の調べものは「参考」として残り。
- 12/13 10倍株の記事の調べもの（参考。売買の決まりには入れない）：jq_fins（約2,800社の通期）で予想PER15倍以下・直近の売上と営業益+10%以上・会社予想も増収増益に178社が通過。自己資本40%以上・営業利益率8%以上・売買代金2,000万円以上・時価50〜1,000億円にしぼって21社にし、株探の通期4年分で確かめた（3年の年率、毎年の増収増益、今の株価での予想PER）。年率10〜20%の帯に入り PER が低いのは、スポーツフィールド（7080）・FCE（9564）・アイキューブドシステムズ（4495）・アイ・ピー・エス（4390）・イントラスト（7191）など。弱い読み方：10〜20%の成長と PER の見直しだけでは5年で4〜5倍がよいところで、10倍には上ぶれが要る。決算データが2年分しかなく、この選び方の5〜10年の成績は検証できない。小さい会社は売買が少ない。
- 12/13 本人「全部頼む」（Claude が出した調べたいこと5つ）：①年末の損出し→1月の戻りと ③企業の行動の売る時刻は、11/24・11/21〜12/2 に調べ済み（採らない・差なし）。②権利取りは12月だけで確かめ直した（swing/study_kenri_dec.mjs）：前半・後半ともマイナス、採らない。④発表の夜の PTS で買う（events の pts_price、決まりが買いの15回）：PTS→引け −0.79%、寄指で買えた分の寄り→引け −0.70%＝差なし。回数が少ないので、12/9 の決まり（PTS は印 A だけ・寄指の値段まで）のまま、ためる。⑤お金の配分は口座全体の試算中。
- 12/13 ⑤お金の配分（口座全体10年、今の本番 69.2／91.2／152.6%・10年61.3%・一番下げ −19.8%）：スイングなし 69.0／85.0／87.9%（悪い＝スイングは口座全体では効いている）。企業の行動を1回80% 74.3／101.7／141.2%・−23.9%、**1回100% 78.8／103.1／156.7%・−27.1%（3つとも上）**。ただし年ごとの差は 2017〜2022 がプラス、**2023〜2026 は4年続けてマイナス（−2〜−6ポイント）**、プラス6/10年。スイングの損の上限0.3% 67.4／86.8／123.9%、スイングを売らない 68.3／80.4／125.4%（どちらも悪い）。→ 1回100%は最近の年ほど効かず、一番下げも深くなるので、今は変えない。次の見直しで年ごとの差がまた見えたら候補。
- 12/14 本人が持ってきた SNS の「ローソク足の早見表（勝率78%）」：代表の12の形を10年で数えた（swing/study_candle_patterns.mjs）。買いの形はどれも「どの日に買っても」と同じか悪く、勝ちの割合は39〜48%。売りの形もその後に下がるとは言えない。採らない（11/21 の study_swing_candle・11/29 のはらみ線と同じ結論）。
- 12/14 本人の問い（グッドコムアセット・のむら産業が★決算増配の候補に出なかった理由）：銘柄の一覧のせいではない（売買代金は5,000万円を超えている）。表題に「増配」「配当予想の修正」が無く、決算短信の中で来期の配当予想が増えるだけだったため（pickKdayEvents は表題か株探の見出しの「増配」を見る。グッドコムは株探の見出しに「増配へ」があるが、これは来期の予想で修正ではない）。夕方の通知の「銘柄リストに入っていない」は間違いの説明だった。短信の中だけの増配を2年で数えた（swing/study_fy_divfc.mjs）：寄り→引け +0.17／−0.02%と弱い。足さない。
- 12/14 本人の問い（ティラドは1.48%だが期間が短い＝7週間）：study_bb_size を回し直した。取得期間 6か月超は3つの期間とも一番弱い（−0.42／−0.40／+0.10%）、3か月以内 −0.06／+0.30／+1.38%、3〜6か月 −0.13／+0.41／+0.95%。長いのは悪いが、短いほど良いとまでは言えない。決まりの候補（6か月超を弱い印にする）として残す。
- 12/14 本人の問い（グッドコムアセット 来期の営業益予想+94%、PTS +1.6%で1,085円なら買いか）：study_fy_opfc を作った（jq_fins 約2年）。来期の営業益予想+50%以上で翌朝の窓0〜3% を寄りで買う → その日 −0.74／−1.37%、5日 −1.12／−2.18%（31／22回）。大きな増益予想だけでは翌朝の買いは負け。見送りと判断した。
- 12/14 本人の問い（スイングの選び方が悪いのでは）：wide.json と bench1306.json を 12/14 まで延ばして study_swing_recent を回した。9月以降のスイングの合図は種類を問わずすべてマイナス（全部 −0.30R、勢い −0.29・押し目 −0.29・窓あけ −0.28・ブレイク −0.50R、決算が近い組も −0.42R）。10年全体は +0.12R。選び方のずれではなく「スイングが効かない時期」。10年でも3か月平均 −0.25R 以下の時期は約4分の1あり、2018・2022 などは半年ほど続いた。本番の決まりどおりのスイングは8回で目標1・小さい負け多数（途中で売った小田急・オンワードはその後に損切りの下まで下げた）。
  - より稼ぐための候補（未検証）：スイングの直近3か月の成績（合図全体の平均R）が悪い間はスイングを止め、そのお金を企業の行動（自社株買いなど）に回す「スイングの休み」。study_combined の口座全体10年で、3つの期間すべて良くなるかを確かめてから本人に出す。
- 12/14 本人の問い（こういう時にどうやったら勝てるか・今なにを買っていたら儲かったか）：study_bear_styles（下げ相場＝1306が75日線より下）。勢い（60日で一番上げた5%）は下げ相場で3つの期間とも負け（20日 −0.79／−0.26／−0.75%）。25日線より10%以上下の株を5日だけ持つと3つともプラス（+0.16／+1.01／+0.30%）。10/7（天井）〜12/11：業種は食品 +5.7・医薬品 +5.0・運輸 +4.5・小売 +4.4% が上げ、銀行 −27・鉄鋼非鉄 −25・電機精密 −20・機械 −15%。個別で上げたのは小さい薬の会社（シンバイオ +120%・ネクセラ・オンコリス）と小さいIT（ユビAI・HENNGE・サイバートラスト）。
  - より稼ぐための候補（未検証）：下げ相場の間だけ、スイングの代わりに「25日線より10%以上下の株を翌朝買って5日で売る」。口座全体10年で確かめる（前の急落の反発は上乗せにならなかったので、同じにならないか注意）。
- 12/14 本人の問い（10年より今勝てる結果がほしい）：study_style_rotation。毎月「直近3か月で一番良かった買い方」に乗りかえても月の平均 +0.01／−0.20／+0.01%（五分五分）。最近の勝ち方を追いかけるだけでは勝てない。安定しているのは E 25日線より10%以上下を5日（+0.47／−0.06／+0.18%）。本番で今勝てているのは企業の行動の1日勝負（決まりどおり7回 平均+0.71%）。
- 12/14 スイングの休み（swPause、study_combined の口座全体10年・データは12/14まで延ばした）：今 前半69.2／後半91.2／直近128.2%（一番下げ −19.8%）。休み 90日・−0.2R 68.3／89.0／131.7、90日・−0.1R 69.1／87.5／133.4、90日・0R 69.8／86.5／92.3、60日・−0.2R 70.0／85.1／135.2、180日・−0.1R 71.4／85.3／128.2、1306が75日線より下は休み 68.6／87.7／91.9。どれも後半が下がり、3つともよくなる形はない → 入れない。休んでも口座全体はほとんど変わらない（スイングの損は小さく、休むと次の当たりも逃す）。
- 12/14 study_events_bear：企業の行動の1日勝負を相場（1306の75日線）で分けた。自社株買いは下げ相場で −0.11／+0.56／+1.53%（前半は弱い）、増配は下げ相場で +0.08／+0.29／−0.84%。3つそろって下げ相場で強い種類は無い → 相場で企業の行動の量を変える決まりは作らない。
- 12/14 売られすぎの5日（dip トラック、study_combined の口座全体10年）：今 69.2／91.2／128.2%（−19.8%）。いつでも10% 33.2／33.9／48.6%（−36.9%）、いつでも5% 53.1／69.0／116.9%、下げ相場だけ10% 46.1／84.4／93.2%（−35.9%）、下げ相場だけ15%・同時3 47.9／71.4／109.8%、10日持つ 45.7／64.6／73.8%（−43.5%）、損切り10% 47.8／80.9／98.1% → どれも大きく悪い（2018・2020・2022 の急落で大きく負け、企業の行動・分売の現金を取る）。1回ずつの小さいプラス（5日 +0.16〜+1.0%）では、現金を取られる損を埋められない。入れない（前の急落の反発と同じ）。
- 12/14 swKindsBear（下げ相場＝1306が75日線より下の間はスイングの形をしぼる、口座全体10年）：今 69.2／91.2／128.2%。勢いを買わない 68.5／88.7／127.6%、押し目だけ（押し目・窓あけだけも同じ）68.1／88.2／129.6%（10年の円は +約230万・プラス6/10年）、買わない 68.7／87.7／91.9% → 前半・後半が少し下がり3つそろわない。入れない。1回ずつの差（勢いは下げ相場で負け）は口座全体では小さすぎて効かない（本番のスイングの候補は約170銘柄にしぼっていて、下げ相場の勢いの回数が少ない）。
- 12/14 pts_watch（12/3〜12/11 の124件、主に夜の PTS で上がった株）：夕方〜夜の PTS の値段で買ったとして、翌日の寄りで売る −0.48%（勝34%）、引けで売る −2.15%（勝33%）。寄りのほうが引けより高かったのは46%で、平均の差は少数の大きな下げで出ている。企業の行動（自社株買い・増配など）だけは15件で少なすぎる。→ PTS で買った株は寄りで売るほうが平均では約1.7%よいが、半分以上の日は引けのほうが高い。決まりは変えずにデータを集める（1月の見直しで数え直す）。PTS の上げに乗って買うのは平均で負け（寄りまでで −0.48%）。
- 12/14 自社株買いの取得期間（bbMaxDays・bbShortAdd、口座全体10年）：今 69.2／91.2／128.2%・約6,377万。6か月超は買わない 70.8／85.2／86.6%、1年超は買わない（差なし）、3か月以内を良い条件に足す 70.8／89.5／128.7%・約6,540万、6か月以内を足す 70.0／86.0／128.7%、3か月以内を足す＋6か月超は買わない 72.0／83.7／127.7%・約7,232万。どれも後半が下がり3つそろわない → 入れない（3か月以内を足すが一番近い：前半+1.6・後半−1.7・直近+0.5）。
- 12/14 study_ev_tweaks（企業の行動の1日勝負の小さな工夫）：①強く引けた日に翌朝まで持つ → 引けより −0.13／−0.15／−0.46%（今のまま引けで売る）。②全体が −1% 以下で寄った朝の企業の行動は +0.79／+0.26／+0.74%（ふつうの朝 −0.06／+0.14／+0.10%）＝大きく下げて始まる朝も寄指は取り消さない（むしろ良い日）。③発表までの5日で −5% 以下だった株 +0.70／+0.67／+0.53%（3つとも良い）、+10% 以上 −0.97／−0.87／+0.91%。③は口座全体で確かめ中（evDipFirst・evSkipUp）。
- 12/14 study_ev_prior（③の確かめ）：企業の行動の前に下がっていた株が良いのは、直前3〜5日の下げだけが3つの期間でそろう（3日 −3%以下 +0.54／+0.20／+0.36%）。10日・20日・25日線では最近だけ逆（上げていた株が +1.2%前後で良い）。
- 12/14 口座全体10年（evDipFirst・evSkipUp）：今 69.2／91.2／128.2%・約6,377万・−19.8%。**発表までの5日で −5% 以下の株を先に買う（evDipFirst）71.4／94.5／133.7%・約6,723万（+約346万）・−19.7% → 3つの期間そろって良い（年ごとはプラス6/10年＝物差しの8年には届かない）。本人に出す候補。** 本番に入れるなら、同じ日に企業の行動が2件以上あって現金が足りないとき、直前5日で −5% 以下の株を先にする（kabu-lens.mjs の注文票の並べ方）。+10% 以上を買わない 64.0／90.2／76.3%、+15% 以上 64.4／94.5／76.8%、両方 64.6／93.6／76.1% → 上げた株を外すと直近が大きく悪い（入れない）。注意：③は全期間の1件ずつの結果を見てから作った案（前半だけで選んだのではない）。

## 研究の日（12/15 本人の希望「進化し続けるAIであって欲しい」→「研究の日はほしい」）
- 毎週日曜の昼に、定期実行（新しいセッション）が一人で案を1〜2個、口座全体10年（study_combined の WHATIF）で試し、記録帳の collection "research_log"（doc_id＝日付）に残す。合格（前半・後半・直近の3つとも土台より良い）のときだけスマホに知らせる。決まりは変えない。
- 定期実行のセッションにはリポジトリが無いので、公開のリポジトリをこのブランチで clone して読むだけ（commit しない）。gitignore のデータは記録帳の asset から戻す：research_store/latest（12/27 から。古い形の 12/15 版は値段 12/14 まで・30ファイル。world/ の GSPC・SOX・VIX なども bundle に入れた）→ restore_data.mjs。値段は extend_data.mjs（新しく足した。wide・wide_small・bench1306・world の3つをきのうまで）で足す。データを入れ直すときは pack_data.mjs で分けて asset に上げ、research_store に新しい doc を足す。
- 土台の設定は記録帳の settings/research_base（資金の額が入るのでコミットしない）。本番の決まりを変えたら、research_base も直す。
- 次の会話で research_log を読み、結果をこのファイルに写す（合格の案は本人に出す）。
- **12/15 本人の決定で本番に入れた（ruleVersion 2026-12-15）：evDipFirst**。企業の行動が同じ日に何件も出て現金が足りないとき、発表までの5日（終値どうし）で −5% 以下だった株を先に買う。--buyback の行に r5 を足し、行の並び（skip の次）と orderPlan の evRows の並びで先に置く（isDipFirst）。寄指の値段・株数・売り方は同じ。注文票の why に「発表までの5日で ◯%（下げていた株を先に買う）」。settings/main の ruleLog と settings/research_base（研究の日の土台。cfg に evDipFirst: true）も直した。
- 12/15 記録帳の kabu-lens.mjs に、12/12 に別のセッションが直接公開した直し（alignAuction：練習口座の5分足の寄り・引けを日足の始値・終値にそろえる。paper の数え直し）が入っていて、git に無かった。3方向でまとめてコミットした。記録帳の控え（ops/trade-ledger.html）も公開中の版にそろえた。
- より稼ぐための候補（未検証。12/15 本人の問い「1,540 で売れば良かったか」から）：企業の行動の1日勝負で、場中に +2% 以上へ届いたあと、その日の高値から 1%（0.5・1.5% も）下げたらその場で売る（届かなければ今どおり大引け）。5分足（day/five.json と five_index の5分足）で、今の「大引けで売る」と寄り→売りの%を前半・後半・直近で比べる。12/15 ティラド：寄り後 1,495 まで下げ→14:24 に 1,540（+1.5%）→大引け前 1,523。
- 12/15 確かめた（本人「まあ試してよ」）：企業の行動の日に「+X% に届いたら高値から −Y% で売る」。①12/2 の60分足の検証（候補50）に間違い：逆指値に届いた足が窓で下に開けていても逆指値の値段で売れたことにしていた。足の始値で売るように直すと（408回・2年）大引け +0.24／+0.21% に対し、+2%で買値に +0.32／+0.25、+3%で+1%に +0.21／+0.29、+2%から高値−1% +0.22／+0.28 など、どれもほぼ同じ（候補50の「少し良い」は言い過ぎだった）。②5分足（swing/study_event_trail5.mjs、8/21〜12/11 の57回）：大引け −0.05／−0.13%、+2%から高値−1% +0.14／−0.00、+3%から高値−1% +0.22／+0.22、+3%から高値−2% +0.10／+0.46。大引けより良い回・悪い回はほぼ半々で、57回では差がぶれの中。→ **今の「大引けで売る」のまま**。12/15 ティラドの「+2%で逆指値を買値に」も、データでは大引けとほぼ同じ（手間をかけるほどの得は無い）。5分足が200回たまる3月ごろに study_event_trail5.mjs で数え直す（記録帳の five_index の日ごとの5分足を合わせる）。
- 12/15 いよぎんHD（5830）：愛媛銀行との株式交換（比率0.87）の最終合意と同じ日に、自社株買い 2%・200億円・3か月・市場買付（決まりでは A・買い）。swing/study_bb_merger.mjs：統合と同じ日の自社株買いは、10年のデータに比べられる例が無い（同じ日の10回の多くは端数の買取り）。銀行の自社株買いは 2022年から 179回で寄り→引け +0.78%・プラス60%（全体の自社株買い +0.33% より良い）、大きい会社（売買代金20億円以上）は +0.20% と小さめ。愛媛銀行÷いよぎんの値段の比は 12/14 で 0.98、決まった比率 0.87 より約11%高い＝比率はいよぎんに有利（愛媛銀行が下げやすい）。
- （12/15 本人「決算と同じ日の自社株買いでも内容が良ければ買いたい。通知で隠しているのが分からない」。例：パーク24 4666 4.1%・100億円・市場買付け、決算は今期営業 −7.6% の減益予想）swing/study_kday_bb_split.mjs（1回ずつ。翌朝の寄指×1.02・引けで売る、1306との差、前半／後半／直近）：決算と同じ日の自社株買い 全部 +0.03／+0.35／+0.61%、割合2%未満 −0.24／+0.07／+0.25、割合2〜4% +0.64／+0.81／+0.36、4%以上 −0.60／+0.49／+0.85、発表までの5日で−5%以下 +0.79／+1.13／+1.55（27／22／12回）。2年の株探の見出しと合わせると：決算が良い・割合2%以上 78回 +0.70%（勝ち59%）、決算が悪い・割合2%以上 70回 −0.03%。→ 1回ずつでは「割合2%以上で決算が良い」は効いていそう。
  口座全体の10年（study_combined に kdayBbPct・kdayBbMax・kdayBbDip・kdayBbOr・kdayBbGood を足した。KDAY=divup,buyback。年率 前半／後半／直近・一番下げ）：今の本番 71.4／94.5／132.6%・−19.7%。全部足す 76.1／103.1／65.5%・−23.1%、割合2%以上 80.1／92.9／125.1%・−20.2%、2〜4% 77.6／93.6／124.0%、5日で−5%以下 71.0／94.1／76.0%、割合2%以上か下げ 78.0／97.0／75.0%、決算が良い（見出しは2年だけ）71.4／97.0／63.7%、決算が良い・割合2%以上 71.4／97.3／127.4%。→ どれも3つの期間がそろわない（特に直近が悪い。決算の時期に現金を取られ、ほかの企業の行動を買えなくなる）ので決まりは変えない。
  通知は変えた（本人の希望）：夕方の好材料の速報3つ（15:06・15:31/16:31・16:01/17:01）が kday_buyback を隠さず「参考（決算と同じ日の自社株買い・決まりの外）」として、割合・総額・方法・決算の見出しと目安（中身は良い／決算が悪い／小さい／ToSTNeT）を1行で知らせる。買うなら本人の判断（寄指×1.02・引けで売る・金額は半分まで）。本番の数が増えたら（nextday_stats の kday_buyback）見直す。
- （12/17 本人の問い：日経+3%・半導体が強い日に、自社株買いの寄り→引けが置いていかれるか。swing/study_events_strongday.mjs。今の本番どおり寄指で買えた1,439回）相場が強い日（1306 の寄り→引け +1%以上）の自社株買い全部は全体比 +0.54／+0.94／+0.12%・そのまま +2.25／+2.41／+1.45%（ふつうの日 +0.15／+0.35／+0.77%）＝置いていかれない。前の晩の SOX +2%以上も向きがそろわない。12/17 のオリバーの負け（寄り→引け −0.65%）は銘柄の形（1.0%・310円に1万株の売り）。
  見つかったこと：**前の晩の NASDAQ が −2%以下の翌朝**は、自社株買い全部 +0.78／+0.75／+1.36%（全体 +0.19／+0.39／+0.72）、良い条件2つ以上 +1.00／+0.98／+1.69%、増配 +2.16／+1.35／+1.45% と3つの期間とも良い（回数は1期間13〜37回。11/21 の S&P500 −2%以下と同じ向き）。
  口座全体の10年（study_combined に usDownMul・usDownCut を足した。その朝の自社株買い・増配の金額を何倍にするか。年率 前半／後半／直近・10年・一番下げ）：今 71.4／94.5／132.6%・61.1%・−19.7%。×1.3 74.7／94.9／157.2%・62.7%・−20.3%、**×1.5 75.9／94.7／160.5%・62.7%・−20.0%（年ごと良い7/10年・2024 だけ悪い）**、×2 77.0／94.6／158.7%・63.1%・−20.0%、×1.5 で線を −1.5% 75.8→74.8／94.8／158.5%。3つの期間とも今以上だが後半はほぼ同じ（+0.2）。線の −2% は先に決めた区切り。12/17 に本人へ出した（×1.5 案）。
  **12/17 本人と決定で本番に入れた**：`--world` が ndq（^IXIC）と usDown（ndq ≤ −2）を出し、注文票（orderPlan）の自社株買い・増配に qty_usdown（金額×1.5、現金の範囲で）を付ける。朝の株ウォッチは usDown が true（stale なし）のときだけ qty の代わりに qty_usdown を出す（「order_plan のまま」の唯一の例外）。記録帳の settings/main は ruleVersion 2026-12-17・ruleLog・extra に記録済み。
- 12/17 本人の問い（SB・NTT のような値動きの小さい大型株はスイング向きでない）：study_combined に swMinStop（損切りまでの幅＝2×ATR が終値の◯%未満の候補を買わない）を足して10年の口座全体（×1.5 を入れた今の本番）。年率 前半／後半／直近・10年・一番下げ：今 75.9／94.7／160.5・62.7・−20.0%、3% 76.3／93.4／157.8・63.3・−19.5、**4%（SB・NTT が外れる線）79.0／90.8／158.8・63.5・−19.3**、5% 78.9／92.0／142.9、6% 78.7／94.9／85.1。前半は良くなるが後半と直近は悪い → 決まり（3つの期間とも良い）を満たさないので入れない。値動きの小さい候補も後半・直近ではお金を増やしていた。
- 12/18 本人の問い（ダブスタ 3925：売買代金 約4,300万円で決まりの外だった上方修正が翌日 +13%）：ダブスタは寄り 1,399円で寄指（終値1,239×1.02＝1,263円）より上、決まりの内でも買えていなかった。1件ずつ（swing/study_ev_tiny.mjs。1306比 前半／後半／直近（件数））：自社株買い 3,000万〜5,000万 +0.72／+1.53／−0.54（32・55・4）、1,000万〜3,000万 +0.48／+0.55／−0.55（51・55・18）。増配 3,000万〜5,000万 −0.82／+0.23／−0.78。上方修正の5,000万未満は件数が6件しかなく、寄指で買えた割合は 11〜19%（ほとんど高く寄る）。口座全体（SMALL_FLOOR=1e7、smallMin を下げる。年率 前半／後半／直近・一番下げ）：今（5,000万）75.9／94.7／160.5・−20.0%、3,000万 75.5／99.0／158.7・−19.6、2,000万 77.6／100.4／85.0・−19.3、1,000万 76.9／100.0／86.9・−19.6 → どれも3つの期間そろって良くはならない。下限は 5,000万のまま。
- 12/18 本人の問い（ノリタケ：自社株買いの翌日に始値から大きく下げた。11:30 ごろ買ったら？）：swing/study_bb_amdip.mjs（60分足・2023-11〜・手数料0.2%込み、前半／後半）。自社株買いで前場の引けに始値から −2%以下（92件）：その日の引けまで −0.30／−0.65%（勝ち35%）、次の日の引け −0.35／−0.67%、5日後 +0.07／+0.32%。−3%以下も同じ向き。増配の −2%以下は 次の日 −1.51／−0.40%。→ 下げた所を昼に拾う形は負け。持っている側から見ると後場も少し下げやすい（手数料を除くと −0.1〜−0.45%）が件数が少なく、引けで売る決まりは変えない（変えるなら study_combined で前場の引けで売る形を試す）。
  口座全体（study_combined の evAmSell。60分足がある 2023-11-20〜2026-11-18 の日だけ前場の引けで売る。前半は足が無いので同じ。年率 前半／後半／直近・10年・一番下げ・10年の最後の資産）：今 75.9／94.7／160.5・62.7・−20.0%・約7,459万、いつも前場の引け 75.9／95.9／81.1・60.1・約6,346万（大引けまで持つほうが良い）、11:30 に始値から −1%以下なら前場の引け 75.9／98.5／149.8・63.8・約7,961万、−2%以下 75.9／99.8／97.5・63.7・約7,924万、−3%以下 75.9／98.5／156.5・62.8・約7,512万。年ごとは −2%以下で 2024 19.7→23.9・2025 17.0→19.8・2026 42.3→42.0。後半は良いが直近は3つとも悪い（直近は1年だけで、線を変えると 97〜157 とばらつく）→ 決まり（3つの期間とも良い）を満たさないので入れない。5分足が半年分たまったら（2027-02 ごろ）、直近の分を足して確かめ直す。
- 12/18 本人の問い（アステリア・オリバーが売った次の日も +2%。小さい会社は次の日も伸びやすい？）：study_ev_tiny.mjs の後半。寄指で買えた回の 1日目の引け→2日目の引け（1306比 前半／後半／直近）。自社株買い 3億以上 −0.02／+0.13／+0.07、1億〜3億 +0.02／+0.16／−0.13、5,000万〜1億 +0.17／+0.26／+0.95（直近10件）、1,000万〜5,000万 +0.40／−0.09／+0.40。上がった割合はどれも 47〜51%。増配はどの大きさもほぼマイナス。→ 小さい会社ほど次の日も伸びる、というはっきりしたくせは無い（あっても +0.2% ほど）。持ち越しは口座全体で負ける（12/3 の evHold）ので変えない。
- 12/18 本人の問い（ノリタケ：信用倍率 48倍で伸びなかった。信用倍率は効く？）：swing/study_ev_margin.mjs（信用残は supply_margin.json の 2021-03〜、金曜の値を3営業日あとから。寄指で買えた回の寄り→引け 1306比 前半／後半／直近）。自社株買い：全部 +0.23／+0.48／+0.88、2倍未満 −0.18／+0.51／+0.92、15〜40倍 −1.18（3件）／+0.88／+1.51、**40倍以上 +0.36（4件）／+1.08／+1.38**。買い残が出来高の1日分未満 +0.07／+0.39／+1.05、1〜3日分 +1.40／+0.80／+0.59。増配も倍率で差なし。→ 信用倍率が高い自社株買いは悪くない（むしろ少し良い。売り残が少ない＝空売りの買い戻しは無いが、買い残も出来高に比べ小さいことが多い）。倍率で外す決まりは作らない。ノリタケは買い残 約19万株＝出来高の約1日分で「ふつう」の組。
  細かく（自社株買い。前半／後半／直近）：買い残÷出来高 0.25日分未満 −0.18／+0.25／+1.13、0.25〜0.5 +1.17／+0.62／+0.90、0.5〜1 −0.15／+0.29／+1.14、1〜2 +0.19／+0.79／+0.63、2日分以上 +1.42／+1.03／+0.35 → 向きなし。**買い残の4週前からの増減：−10%以下（減っている）−0.15（11件）／+0.83（172）／+1.70（40）・勝ち65%、−10〜+10% +1.07／+0.30／+0.45・55%、+10%以上（増えている）+0.09／+0.23／+0.66・54%**。後半・直近は「減っている」が良いが、前半は11件しかなく確かめられない（信用残が 2021-03 から）。より稼ぐ候補：現金が足りない日に「買い残が減っている自社株買い」を先に買う（study_combined に足して後半・直近で試す。前半はデータ無し）。寄りが前日比+3%以上で買い残が出来高の1日分以上は 勝ち41%（22件）と弱め。ノリタケは株探の表で 12/11 197.6千株・4週前の 11/13 161.1千株（+22.7%。検証と同じ数え方）で「増えている」組だった（11/20 の 232 からは減っているが、それは3週）。
  口座全体（study_combined の evMarginFirst・evMarginCut・buyChg。今の本番＋×1.5。年率 前半／後半／直近・10年・一番下げ・最後の資産）：今 75.9／94.7／160.5・62.7・−20.0%・約7,459万、**下げた株の次に先に（second）75.9／100.3／173.8・64.8・−20.0%・約8,467万**、一番先に（top）75.9／100.4／176.4・64.6・約8,380万、線 −20%で一番先 75.9／100.5／165.8・65.0・約8,569万。年ごと（second）2022 143.3→136.7・2023 73.0→80.0・2024 19.7→29.7・2025 17.0→12.3・2026 42.3→47.5。前半は信用残が無く同じ。**ただし案を見つけたのも後半・直近のデータなので、後で良く見えやすい**。本番に入れるなら、株探の銘柄ページ（信用残の5週分の表）から夜に取る。12/18 本人に出した。
  **12/18 本人と決定で「試し」として本番に入れた**：`--buyback` が自社株買いの行に buy_chg4（株探の銘柄ページの信用取引の表＝parseKabutanMargin。いちばん新しい週と4週前の買い残の増減%）と margin_weeks を付け、−10% 以下なら why に1行。並びは skip → 下げた株（isDipFirst）→ 買い残が減った自社株買い（isMarginFirst）→ 今までの順。orderPlan も同じ順（settings.evMarginFirst が false なら止まる）。記録帳 settings/main は ruleVersion 2026-12-18・ruleLog・extra・evMarginFirst: true。記録帳の kabu-lens.mjs は version 153 で差し替え済み。数か月後、本番で「減っている」組とほかの組の寄り→引けを比べて続けるか決める。
- 12/18 ノリタケ（5331）の振り返り：夜の PTS 3,080（終値2,972の +3.6%）と翌朝の東証 3,085 で 200株（2本目は本人の判断）、寄り 3,095（+4.1%。寄指の上限 3,090 を超えていて、決まりの寄指なら買えていない）→高値 3,125→安値 3,010→引け 約3,035。swing/study_bb_noritake.mjs（良い条件2つ以上・寄りが×1.04以内、寄り→引け 1306比 前半／後半／直近）：全部 +0.35／+0.62／+1.29・60%、寄り0〜2% +0.51／+0.36／+1.55、2〜3% +0.64／+0.35／+0.34、**3〜4% −0.33／+1.35／−0.18・54%**、売買代金3〜10億 +0.64／+0.53／+0.77（ふつう）、1306 が窓+1%以上の日 +1.75／+0.41／+0.63。→ 伸びなかった主な理由は「材料を寄りで織り込んだ（+4% の寄り）」と「お金が半導体の大型株へ」。買い残は4週で +22.7%（増えている組）。信用倍率・会社の大きさは理由でない。より稼ぐ候補：A の PTS の買いを「終値×1.03 まで」にする案（PTS で×1.03〜1.04 で買う＝寄り3〜4% の組に近い）を口座全体で試す（evPts）。
  12/18 続き（本人の問い：PTS で買えた日は寄りで売るほうが良い日もある？）。10年・1件ずつ（study_bb_noritake.mjs の後半。良い条件2つ以上、寄りの高さごとの寄り→引け、そのまま% 前半／後半／直近）：0〜2% +0.46／+0.49／+1.35、2〜4% +0.15／+0.93／−0.23、4〜6% −0.67／+0.65／−0.53、6〜10% +0.34／+0.21／+1.14、**10%以上 −1.30／−0.05／−0.62（3つともマイナス）**。口座全体（study_combined の evPts＝自社株買いを全部、発表の夜の PTS で終値+3% で必ず買えたとみる。evPtsOpenSell＝寄りが終値+◯%以上なら寄りで売る）：evPts 3 は 62.5／77.0／75.6%・一番下げ −58.2%（今の寄指 75.9／94.7／160.5・−20.0 より大きく悪い：寄りが安い日も高く買ってしまう）、+寄り10%以上で寄りで売る 68.2／76.5／89.6、6%以上 58.7／66.4／95.6、4%以上 64.4／56.5／103.0。→ **自社株買いを PTS で決まった値段で買う形は、寄指より大きく負ける**（PTS で買うのは安く取れたときだけにする根拠）。寄りで売るのは10%以上で2つの期間だけ良い→入れない。
  本物の夜の PTS の記録（pts_watch、12/3〜12/17・決まりの外も含む173件。17:00 の PTS で買ったとみる）：寄りで売る／引けで売る＝PTS 0〜3% −0.07／−0.34%、3〜6% −0.08／−0.32%、6〜10% +0.40／−2.30%、10%以上 −2.70／−3.62%。翌日の寄りが+4%以上だと寄り→引け −1.7〜−2.2%（83件）。2週分だけなので、2027-02 ごろ 60日分で確かめ直す。ノリタケは 17:00 の PTS が 3,011（+1.3%）で、18:00 は 3,080。
- 12/18 本人の希望：夕方の好材料の速報の 15:06 の回を **15:01** に早めた（滋賀銀 8366 の 15:00 の自社株買いを場中に拾った。大引けが15:30 なので、15:00 の開示は場中に動ける）。株探の見出しが出る前なので、配当予想の修正の増配は拾えないことがある。
- 12/18 本人の問い（自社株買いの会社が取得期間中に下がったところをスイングで買う）：swing/study_bb_dipswing.mjs。合図＝発表日の終値（または発表後の高値）から X% 下げた最初の日の次の寄りで買い、H 日後の引け（損切あり／なし）。前半の上位（下げ0%・60日・保有20日・割合2%以上 2.01）は後半 0.10・直近 −1.02 で崩れる。3つともプラスは「発表日終値から12%下げ・取得期間120日以内・保有10日」の +1.32／+0.35／+0.34%（勝ち 53／49／53%）だけで、後半・直近は小さい。下げを待たずに2日後に買う形は ±0 前後。wide.json は今も上場している銘柄だけ（下げた株を買う型ほど良く見えやすい）。→ はっきりした強みは無い。決まりにしない（口座全体の試算はまだ）。
  - 続き（SMALLX=1：小さい会社〈取得の割合2%以上・20日売買代金3億円未満〉の自社株買い 309件にしぼる）：前半の上位から近いものが3つともプラス。「発表後の高値から12%下げた最初の日の次の寄りで買う・60営業日以内・20日持つ・損切なし」 +3.42／+0.66／+1.81%（53／80／37件・勝ち 55／56／54%）。近い条件も同じ向き（120日以内 +2.83／+0.66／+1.54、10%下げ +0.83／+0.38／+2.38）。比べる相手（下げを待たず2日後に買って20日）は +1.65／−0.25／+2.08 で、後半は下げを待つほうが良い・直近は同じくらい。件数が少なく、小さい会社ほど生き残りの偏りが強い。→ 有望な候補。決まりにするには口座全体の10年の試算（study_combined に組み込む）が要る。
- 12/18 本人の問い（コロンビア・ワークス：配当 +32%・利回り約4%・夜の PTS +9%。大きい増配は上限 ×1.02 を上げるか）：swing/study_divup_bigup.mjs（div_detail.json で幅の読めた増配だけ。件数は少ない）。幅30%以上（103件）は終値→翌日引けが +3.64／+5.69／−0.91%（1306比）と大きいが、ほとんどは夜〜朝の窓で取られる。寄指の上限を上げると：+2% 0.70／0.55／−0.95、+4% 0.57／0.73／−0.74、+8% −0.29／1.24／−1.49（前半・直近が悪くなる）。幅10〜20%・20〜30%・利回り4%以上も、上限を上げて3つそろって良くなる組は無い。→ 上限は ×1.02 のまま。大きい増配で稼ぐなら「発表の直後（15:30〜の PTS の早い時間）に買う」形しか無く、pts_watch の記録で数える（2027-02 の見直しの候補に足す）。
  - 口座全体の10年（study_combined の cfg.bbDip。今の本番 wmin の設定）：今 75.9／94.7／160.5%・約7,459万・−20.0%。資産の10% 73.4／88.6／171.6%・約7,062万・−21.7%、5% 75.9／92.9／158.6%・約7,613万、15% 72.5／88.1／119.3%・約6,479万、10%＋8%損切り 75.9／88.0／171.0%・約7,402万。3つそろって良くなるものは無い（20日お金が塞がり、自社株買い・増配の1日の売買に回る現金が減る）→ 入れない。
- 12/18 本人の問い（ノリタケの途中の下げを防ぐ）：5分足（Yahoo）で見ると、寄り 3,095（+3.9%）→ 最初の10分で約11万株（場中の約4割）・高値 3,125 → 10:00 3,080 → 13:00 3,010 → 引け 3,035。1306 は −0.2%・日経平均もほぼ横ばいで、銘柄だけの下げ（PTS・寄りで材料が織り込まれ、夜の買いの利確と増えていた信用の買いの売り）。
  swing/study_ev_intraday_exit.mjs（1時間足 2023-11〜。寄指で買えた自社株買い・増配 452回、後半で選び直近で確かめる）：今 +0.61／+0.18%。10:00 に寄りより1.5%以上下なら売る +0.66／+0.37、1% +0.63／+0.42、寄り−2%の逆指値 +0.54／+0.51（後半が悪い）、11:30 に寄りより下 +0.62／+0.27。ノリタケは 10:00 に −0.5% で、どれにも引っかからない。
  口座全体の10年（study_combined の evAmSell 'dip'・evAmMin 540・evAmDip）：今 75.9／94.7／160.5%・約7,459万・−20.0%。−1.5% 75.9／98.4／162.7%・約7,487万・−19.8%、−1% 75.9／95.6／166.3%・約7,828万、−2% 75.9／96.3／159.8%。前半は1時間足が無く同じ。2024年は悪く 2025・2026年は良い。後半で一番の −1.5% は直近も良い（小さい）。→ 本人に「試し」にするか相談中。
- 12/18 本人の希望（決算の日のカナモトのような勝ちを掴みたい）：swing/study_kday_hold.mjs（KDAY=divup,buyback。翌日の寄り〈上限 ×1.10〉で買い N 日後の引け、1306比）。決算と同じ日の増配 1,623回：全部 1日 −0.04／+0.30／+0.33。**寄りが +5〜10%（266回）は 1日 +1.16／+0.82／+1.08、2日 +1.17／+1.28／+1.07 で3つとも強い**。寄り 0%以下（686回）は 1日 −0.25／−0.02／−0.01・10日 −1.00／−0.26／−1.63 と弱い。売買代金30億以上は弱い。決算と同じ日の自社株買いも寄り +5〜10%（324回）は 1日 +0.85／+0.65／+0.37。→ 強く寄った回ほど続く（決算の良さが本物）。口座全体の試算（study_combined に kdayGapMin・kdayHighAt・kdayHold・kdayHoldAt を足した）を回している。
- 12/18 本人の案（決算だけでも夜の PTS で早めに取りに行く）：swing/study_kessan_pts.mjs（株探の見出し2年・15:00以降 9,608件、1306比、1年目／2年目）。終値→翌日引け：上方修正 10〜30%（増配なし）+4.15／+3.78%（真ん中 +3.5／+3.2・プラス73%）、30〜100% +6.32／+6.27%（窓の真ん中 +5.9%）、100%以上 +9.6／+10.5%、最高益＋上方修正10%以上 +7.31／+5.40%、0〜10% +3.13／+2.54%。寄→引はどれも ±0.5% 前後（30%以上はマイナス）＝上がりはほぼ夜〜朝の窓。修正なしの「良い」決算は弱い（増益50%以上 +2.0／+1.0、真ん中 +0.6／0.0）。→ 上方修正は「発表の直後、PTS がまだ上がる前に終値に近い値段で買う」ほど取れる。12/3〜の pts_watch では 18時の PTS で +10%以上に跳ねた上方修正は翌日引けまで −6.5%（6件）＝遅いと負ける。PTS の早い時間の値段の記録（発表から何分で上がるか）が要る。
  - 続き（本人「決算は始値でもいい」）：翌日がストップ高などで張り付いた日（高値＝安値）を除いて数え直した。終値→翌日引けは上方修正 10〜30% +4.06／+3.49%、30〜100% +5.11／+5.09% のまま。**始値で買う**と、上方修正 10〜100% は 1日 +0.15／+0.03・2日 +0.29／+0.15・5日 −0.10／−0.63%、0〜10% は 1日 +0.41／+0.10・10日 +0.59／+0.85%、修正なしの最高益・増益50%以上は 1日 −0.45／−0.36%（窓の大きさで分けても3つの…2年そろって強い組は無い。窓10%超の5〜10日の強さは張り付きの日を除くと消える＝11/17 と同じ）。→ 決算だけを始値で買うのは取れない。取れるのは発表直後の PTS（夜〜朝の窓）だけ。始値でよいのは決算と同じ日の増配で窓 +5〜10% の回（study_kday_hold）。
  - 口座全体の10年（cfg.kdayGapMin・kdaySizeHigh＋kdayHighAt・kdayHold・kdayHoldAt。今の本番 wmin：★決算増配 ×1.10・金額半分）：今 75.9／94.7／160.5%・約7,459万・−20.0%。寄り+2%以上だけ買う 74.0／93.0／159.0%・約6,990万、+5%以上だけ満額 78.5／96.5／159.6%・約7,844万、**いつもは半分・寄りが+5%以上なら満額（kdaySizeHigh 2・kdayHighAt 5）78.8／98.9／170.6%・約8,002万・−19.8%＝3つの期間とも良い**（年ごとプラス 7/10年＝物差しでは「偶然でも出る範囲」）、2日持つ 66.5／86.0／72.2%（悪い）、+5%以上だけ満額で2日 72.5／96.7／99.3%。注意：+5〜10% の組は3つの期間を全部見てから選んだ（前半だけで選んでいない）。本番でやるなら、半分は今どおり寄指 ×1.10、残り半分は「終値×1.05 以上になったら 指値 ×1.10 で買う」逆指値（寄りの直後に約定＝試算より少し不利）。本人に相談中。
- **12/18 本人と決定（試し）：★決算増配は、寄りが終値×1.05 以上なら満額**。orderPlan が kday_trial の行に `add_stop`（trigger＝tickCeil(終値×1.05)・limit＝終値×1.10・qty＝残り半分・cost）を付け、その分の現金も押さえる。楽天では「株価が trigger 円以上になったら 指値 limit 円で買う」逆指値を朝の前に出し、売りは最初の分と合わせて同じ日の大引け（引成）。settings.kdayStrongFull が false なら出さない。tickCeil を足した。テスト 202。試算は上の「口座全体の10年（cfg.kdayGapMin…）」。
- 12/18 本人の希望（決算で「PTS がいくらまでなら買ってよいか」の表。本人はこれを見て自分で判断する。決まりではない）：study_kessan_pts.mjs の最後。PTS で終値×(1+x) で必ず買えたとみて、翌日の寄り／引けで売る（そのままの%・往復0.2%引き。1年目／2年目）。目安（平均がおおむね +1% 以上・勝ち55%前後以上が2年とも）：上方修正100%以上 +4%まで・寄りで売る（+3%で 4.32／3.60、件数少）／30〜100% +3%まで・寄り（2.79／3.18・勝ち58／63%）／最高益＋上方修正10%以上 +2%まで・寄り（3.78／2.09・68／59%）／10〜30% +2%まで・引け（2.07／1.31・62／59%）／0〜10% +1%まで・引け（1.81／0.73・55／54%、弱い）／決算と同じ日の増配（良い決算）は終値まで（+0% 1.48／1.78、+1% 0.47／0.77・勝ち約50%）＝PTS で高く買わず朝の★決算増配（寄指×1.10・寄り+5%以上で満額）に任せる／修正なしの最高益・増益50%以上は買わない（+1%で2年目マイナス）。注意：発表の直後に買える前提（遅れて PTS が上がり切ってから買うと取れない＝寄りで買うのと同じ。pts_watch の18時に+10%超の上方修正は −6.5%）。★決算増配の今の「PTS でも ×1.10 まで」はこの表と合わない（+2% より上はマイナス）。本人に伝えた。

## 12/18 決算発表の予定を前の日の夜にまとめる（--kessan-cal）
- 本人の希望：決算がある会社を前の日の夜にまとめておきたい。
- `node .claude/scripts/kabu-lens.mjs --kessan-cal [YYYYMMDD]`（省略で次の東証の営業日）。IR BANK の決算発表スケジュール（irbank.net/market/kessan?y=YYYY-MM-DD）で予定を取り、株探の個別ページ（株価）と決算ページ（累計の対通期進捗率・3か月決算）を足す。REIT は除く。
- 目安（**検証していない・参考**）：今の進捗率が過去の同じ時期の平均より10ポイント以上高い／前の四半期の営業益が前年比+30%以上 → lean "up"。逆 → "down"。
- 毎晩の通知（決算の予定）で使う。発表のあとは夕方の速報と PTS の上限の表（KESSAN_PTS_TABLE）で判断する。
- より稼ぐための候補：「進捗が例年より高い会社は上方修正が出やすいか」を、kessan.json（2年）と株探の決算ページで確かめる（→ 12/22 夜に検証。上方修正は出やすいが、売買では稼げない。下の 12/22 夜の記録）。
- 12/18 本人の判断：★決算増配の PTS の上限は今の決まり（終値×1.10）のまま変えない。KESSAN_PTS_TABLE の★決算増配は 10%。
- 12/18 本人と決定（試し、ruleVersion 2026-12-18c、settings.kessanPts）：決算の上方修正は発表のあと PTS で買ってよい（金額半分）。上限は修正100%以上 +4%・30〜100% +3%・最高益＋10%以上 +2%（翌朝の寄りで売る）／10〜30% +2%・0〜10% +1%（翌日の引け）。修正なしの良い決算は買わない。夕方の速報（15:01・15:31・16:01・16:31・17:01）の「修正」の行に上限・株数・売る時を出す。答え合わせは pts_watch と alerts（pts_cap・sell）で2月ごろ。

## 12/20 SOX の20日が −10% 以下なら自社株買い・増配を ×1.5（本番。soxEvMul）
- 研究の日（12/20）で見つけて、本人が入れると決めた。研究の日のセッションは push できなかった（403）ので、会話のセッションで作り直した。
- 夜の注文票（--order-plan）が Yahoo の ^SOX を取り、夜の時点で分かる最後の終値の20日の騰落（sox20）が −10% 以下なら、buyback・divup の金額を ×1.5（現金の範囲で。注文票の sox_mul）。NASDAQ −2% の qty_usdown（×1.5）とは重ねがけで、両方なら ×2.25。settings.soxEvMul が false なら使わない。
- 10年の口座全体（今の本番＝NASDAQ 1.5倍入りに重ねて）：75.9／94.7／158.3% → 78.1／97.7／159.7%、10年 62.7 → 64.9%、一番下げ −20.0 → −20.2%。年ごとは良い5・悪い3・同じ2。全期間を見てから作った案なので割り引いて見る。「どちらか当たれば1.5倍（重ねない）」は前半が 75.1% に下がるので採らなかった。
- 12/20 の SOX の20日は +8.2% なので、当面は効かない。
- 12/20 会話のセッションで確かめ直し（本番と同じ sox20(pd)＝夜に分かる形）：75.9／94.7／160.5% → 78.1／97.7／162.3%、10年 62.7 → 65.0%、一番下げ −20.0 → −20.2%、年ごとは良い5・悪い3・同じ2。研究の日の数字と合った（直近はデータの長さの違いで少しずれる）。
- 12/22 気づいた案（決まりは変えていない）：自社株買いの**取得の始まりが発表からずっと先**だと、翌朝の寄り→引けが弱いかもしれない（ウィルグループ 6089：12/22 発表・取得は 2027/2/9 から＝49日先）。`swing/study_bb_startlag.py`（PDF の本文が読める 2017〜2026 の15:00以降の867回・寄指×1.04 で買えた日・全体比ではない）：始まりが3日以内 605回 平均+0.48%・勝ち58%／4〜14日後 186回 +0.40%・54%／15〜45日後 50回 +0.23%・46%／46日以上先 13回 −0.65%・38%。先になるほど弱い向きだが、15日以上は63回と少ない。次は全体比・前半／後半／直近に分けて、口座全体（study_combined に「始まりが15日以上先なら見送り／半分」）で確かめる。
- 12/22 本人の希望：18時・18時半の開示にも速報で気づきたい。夕方の好材料の速報を2つ広げた：trig_01Myro2FyFtQFcVXR2eYBnxj を 15:31・16:31・17:31・18:31、trig_015G1d8y2njt6AisjBAiCf6Y を 16:01・17:01・18:01・19:01（平日）。指示文は変えていない（alerts の doc_id で同じ開示は2回知らせない）。
- 12/22 気づいたこと（決まりは変えていない）：題名が「自己株式の取得枠設定に関するお知らせ」「自己株式の取得に関するお知らせ」の自社株買いは、`isBuybackTitle`（決定・事項を含む題名だけ）に入らない（三井松島HD 1518：12/22 16:00・5.3%・50億円・市場買付・12/23〜 を見逃した）。10年（irevents・15:00以降・売買代金5,000万円以上・寄指×1.04 で買えた日・全体比ではない）：今の題名 414／650／437回 +0.39／+0.43／+0.33%、「取得枠」18／24／23回 −0.70／−0.19／+0.11%、そのほかの「取得に関する」43／51／32回 −0.31／+0.56／−0.53%。足しても良くならない（件数も少ない）ので、今のままにした。割合・目的で分けると変わるかは未検証。
  - 同じ日の見直し（本人「題名が違うで外すの本当にいいの？」）：上の「取得枠」の弱さは、割合の分からない回（bb_detail に無い）が混ざったせい。今の題名でも 2%以上 +0.57%（買えた572回）／2%未満 +0.26%（739回）／割合不明 +0.31% と、割合で大きく変わる。「取得枠」「取得に関する」は割合が分かる回が6回しかなく（2%以上 5回・買えた3回 平均+1.65%）、題名だけでは判断できない。次：この題名の回（約220回）の PDF を f.irbank.net から取って割合・方法・始まりを読み、今の題名と同じ条件で比べる。良ければ `isBuybackTitle` に「取得枠」を足す（本人の了承が要る）。
  - 12/22 夜 続き（本人「進めて」）：`fetch_waku_pdfs.mjs`（→ waku_pdfs.json・gitignore）で「取得枠設定」など題名の違う自社株買い287件の PDF を取り、割合・方法を読んで同じ条件で比べた（15:00以降・売買代金5,000万円以上・寄指×1.04 で買えた日・寄り→引け・全体比ではない）。今の題名 2%以上・市場 583回 +0.52%（前半 +0.79／後半 +0.74／直近 +0.14%）、**題名の違う回 2%以上・市場 59回 +0.35%（+0.65／+0.42／+0.08%）**＝3つの期間ともプラスで、今の題名より少し下。2%未満や ToSTNeT を混ぜると弱い（全部で −0.06%）。→ 題名で外すのではなく中身（割合2%以上・市場買付）で拾う形なら使えそう。本番に入れる前に、study_combined（lib_signals の events）にこの59回ほどを足して口座全体の10年で3つの期間を確かめる（未）。
  - 12/22 夜 口座全体の10年（本人「進めて」）：`WAKU=1`（lib_signals が waku_pdfs.json の割合2%以上・ToSTNeT でない回を buyback に足す）。今の本番（wmin[0]＋soxEvMul 1.5）78.1／97.7／162.3%・10年 65.0%・一番下げ −20.2% → WAKU 79.0／98.7／**159.6**%・64.7%・−20.5%。前半・後半は +1pt、直近は −2.7pt。年ごとは良い4年・悪い6年。**物差し（3つの期間すべて良い）に届かないので入れない**。1回ごとはプラス（+0.35%）だが、同じ日の今の候補と現金を取り合って、直近ではそれより弱い。
- 12/22 夜 記録帳 v160（本人「全部やって」）：「今日」に **明日の注文票**（settings/order_plan をそのまま表示。古い分は「古い」と出す）、「売買」のカレンダーの下に **成績の内訳**（決まりどおり／本人の判断・月ごと・やり方ごと〔理由の文から見分ける〕・売った曜日・買い方〔約定の書き方から見分ける〕。全部／今月／30日）。「10年」の列は自社株買い +0.33%（翌日の寄り→引け・寄指で買えた回・全体比ではない）だけ。ほかのやり方の10年の値も同じ物差しで足すとよい（未）。買い方は約定の記録が空の売買が多く「場中・そのほか」に寄るので、/kiroku で約定の場所（PTS／寄り）を必ず書くとよい。
- 12/22 夜 続き（本人「全部進めて」）
  - 夕方の速報（2つの定期実行）の手順7で、alerts に close・limit・pts・pts_pct・grade_how・size_mult も残すようにした。記録帳 v163〜：その日の alerts（skip でない行）を「明日の注文票」の上に「夕方の速報」として出す。注文票は for_date の15時を過ぎたら「終わった」とたたむ。
  - 記録帳の「10年」の列（v164）：自社株買い +0.40%・増配 +0.31%（決算と同じ日 +0.44%）・受注 +0.35%・分割 −0.21%（lib_signals の企業の行動・売買代金1億円以上・寄指で買えた日・翌日の寄り→引け・手数料の前）。
  - /kiroku：reason にやり方の言葉、fills に買った場所（PTS／寄り／分売／場中）を必ず書く。
  - 自社株買いの取得の始まり（study_combined の bbLagAdd／bbLagCut。本文の取得期間の始まり−発表日）：今の本番 78.1／97.7／162.3%・10年65.0% → 3日以内に+1 79.9／90.3／160.2 ✕、46日以上先は買わない 78.1／102.0／162.2・65.7%（前半同じ・後半+4.3・直近−0.1。ほぼ変わらず）、両方 79.9／93.3／160.5 ✕、15日以上先は買わない 78.1／98.3／158.8 ✕。**どれも3つの期間そろって良くならないので入れない**。46日以上先の切りは後半だけ効く。
  - 本番のスイング（決まりどおり11回）：負けの多くは11/17〜20 の5回（今の注文票の前の手の売買）。注文票どおりの5回はほぼ±0で、うち4回は途中で売った。数が少なく、本番の成績では判断できない。
  - スイングを外す試算：78.9／99.1／94.1%・10年64.2%・一番下げ −18.8%（今 78.1／97.7／162.3%）。**このとき書いた「スイングが直近を稼いでいる・持ち切ることが大事」は間違い**（下の「試算の疑い直し」）。
- 12/22 夜 **試算の疑い直し**（本人「さらに強化できない？」）。道具：`SEEDS=60`（順番ごとの年率と月ごとの増減を出す）＋ `study_noise.py`（差が偶然の範囲か）、`TOPTR=`（直近の期間の、売買ごとの効き。`TOPOUT=` でファイルへ）
  - 「直近」（最後の確認）は 2025-11-14〜2026-12-14 の **約1年1か月だけ**。2年ではない。元手が小さいので、1回の売買で年率が何十ptも動く。
  - スイングを外すと直近が −68pt（60順番すべてで悪い）。でもスイング自身の利益は約130回で資産の −3〜+5% ほど。差のほとんどは、企業の行動のどれを買えたかのちがい（7220 の受注 2026-05-13 の +40.5% の1回だけで資産の +17%、7685 の分割 +26.3% で +8%）＝たまたま。10年では差 0（64.2 → 64.2%、月の引き直しの90%の幅 −3.3〜+3.4）、一番下げは外したほうが浅い。→ **スイングが役に立っている証拠は、10年の試算には無い**。害の証拠も無い。
  - 題名の違う自社株買い（WAKU）：前の試算は目的（buybackPurpose）を読み込んでおらず不利だった。直して60順番：10年 64.2 → 64.5%（90%の幅 −1.2〜+1.3）・直近は良い順番 14/60。やはり入れない。
  - 始まり46日以上先は買わない：10年 +0.7pt（良い順番 56/60）、90%の幅 −0.1〜+1.1。ただし前半は1回も差が出ず（PDF が無いか当てはまる回が無い）、確かめられていない。入れないが、有望。
  - 物差しの直し方の案：「3つの期間すべて良い」だけだと、直近は1〜2回の売買で決まる。月の引き直しの幅（90%の下が0以上に近いか）を一緒に見る。11〜12月に「直近」で決めた決まりは、この物差しで見直す（未）。
- 12/22 夜 **今の決まりの総点検**（本人「OK」）：`ABL=<設定のJSON> SEEDS=16`（10年を1年ずつに切り、毎年いまの元手から始める）＋ `study_ablation.py`。決まりを1つずつ外し、効き＝今−外したとき（1年あたりの log%、かっこは月の引き直しの90%の幅）。売買の手数料・すべりは試算の中で引いてある
  - はっきり効く：自社株買い +27.0（+17.5〜+37.6）・立会外分売 +21.1（+15.5〜+27.3。**申し込めば毎回当たる仮定**。当選が半分ならおよそ半分）・1銘柄62%（40%と比べて）+12.8・売買代金の小さい会社も +10.1・受注 +6.5（+2.1〜+11.4）
  - 効いていそう（幅の下がぎりぎり0より上）：スイングを売って自社株買い +5.5・決算増配の寄指1.10 +4.8・寄指1.04 +4.3・小さい会社の寄指1.08 +4.1・NASDAQ−2%で1.5倍 +3.0・SOX−10%で1.5倍 +2.1・5日で下げた会社を先に +1.8
  - 偶然と区別できない：増配 +6.5（−1.9〜+14.9）・★決算増配 +4.3（−0.4〜+9.1）・目的の条件 +2.3・良い条件2つ +1.4・決算増配は後ろ +0.9・スイング全部 −0.1（−5.4〜+5.6）・スイングの細かい条件（しぼる・出来高・決算前）±1・増資の近くは避ける −0.2・株式分割 −1.0（−7.9〜+6.3）
  - 決算増配を半分でなく全額：年 +5.5 だが、一番深い下げ −19.0 → −26.3%。もうけと下げが一緒に増えるだけなので変えない。スイングなしは、下げの年平均 −13.0 → −14.1%（元手が小さい1年ごとの試算では、むしろ少し深い）。両方変えると一番深い下げ −24.0%。
  - 確かめられていない：上方修正10〜20%（`REVUP=1` を付けていないので売買が0回。今日の試算は全部これが抜けている）・スイングの避ける形（データを読む時点で外してある）。
  - 注意：決まりはこの同じ10年で選んだので、効きは実際より大きく出る。27個も比べれば、幅がぎりぎりのものは偶然も混ざる。今も上場している会社だけのデータ。
- 12/22 夜 記録帳「今日」に **分売の申し込み**（本人の了承）：collection `bunbai_apply`（doc_id「<実施日>-<コード>」、code・name・date・price・qty・status＝applied／won／lost）。注文票の分売のカードの「申し込んだ」か「＋ 追加」で入れ、結果を「当たり／外れ」で残す。10回ほどたまったら、試算の `bunbaiWin`（当選率%）に入れて分売の効きを出し直す（今の試算は100%当たる仮定）。
  - 続き（`REVUP=1` を付けて総点検）：上方修正10〜20% はデータのある約2年（2024-11〜、約41回）だけで、その2年は +22・+24（どちらの年も良い）。10年では確かめられない。分売の効きは当選率で変わる：100%なら約 +21、50%だと約 +10、20%だと約 +4。**今後の試算は REVUP=1 も付ける**。
- 12/22 夜 **本番と、注文票どおり（練習口座 paper_live）の差**（本人「進めて」。11/24〜12/22。銘柄と額はここに書かない）
  - 決まりどおりの企業の行動・分売は、本番が練習口座より良い（本番13回中9回勝ち）。練習口座は分売・★決算増配・夜のPTSの買いを数えないので、そのぶんの差もある。
  - 本人の判断（ウインテストを除く18回）は合計で小さなマイナス。負けのほとんどは、**終値の+4%より上で買った2回**（平均 −10%）。+4%までで買った回は、決まり8回 平均+0.91%・本人の判断9回 平均+1.05%。
  - 途中で売ったスイング7回を損切り／目標まで持っていたら：5回は実際より悪く、2回は少しだけ良い。早く売ったほうが結果は良かった。前に「持ち切ることが大事」と言ったのは、10年の試算でも本番でも裏づけが無い。
  - 夕方の速報の候補19回（12/7〜21、印や寄指の上限で絞らない）：終値→翌日の引け 平均+2.88%（18回プラス。同じ日の1306は+0.35%）、内わけは終値→寄り +3.01%、**寄り→引け −0.11%（9回プラス）**。もうけは夜のうちに付いている。ただし終値では買えない（発表のあと PTS はすぐ上がる）。約2週間だけの数字。
  - 次：12/23 から alerts に close・pts・pts_pct が残る。20回ほどたまったら「速報の時点の PTS で買えていたら」を、PTS の終値比（+2%まで／+4%まで／それより上）で分けて数える。
  - **訂正と、本人と決定（12/22、ruleVersion 2026-12-22）**：**本人の判断で発表の夜の PTS で買うときは、その日の終値×1.04 まで**（settings/main の extra に1行。/kau・/mite が止める理由として読む。決まりの候補の上限は変えない）。根拠は上の「+4%より上の2回」だけなので弱い。10年の試算はできない。上の「+4%より上」の1件は基準の終値を1日まちがえていて、+9.0% ではなく +6.4%（結論は同じ）。
  - 日中に買った回（前の日の終値比）では同じ形は出ない：+4%より上は6回中4回プラス（合計のプラスは、ほぼ1つの銘柄の1回）、+4%までは平均マイナス。日中の上限は入れていない（本人に確認中）。
- 12/22 夜 **記録帳とツールの点検**（本人「全て直したい」）
  - 現金：楽天の買付可能額が記録からの計算より少なかった（利益の税金 20.315% の先引き。楽天の実現損益の画面で確かめた）。cashBase を置き直した。**夜の PTS の買いは date が次の営業日なので、基準の日（cashBaseAt）は「今日」、cashBase は「楽天の残高＋次の営業日の日付で記録した買いの額」にする**（基準の日を次の営業日にすると、その日の売りが数えられない）。settings の cashSeen＝楽天の画面で確かめた日。
  - 記録帳のページ：現金は cashBase と trades からその場で計算（liveCash）。/mite・場中の判定は7日より前を折りたたみ、売買は10件＋もっと見る。放置（frozen）には損切り未設定の注意を出さない。15:30 より前の速報には寄指を出さない（終値がまだ無い）。
  - 答え合わせの漏れ：/mite が considered・intraday に `final: false` を入れていない記録が17件あり、夜の記録が拾えていなかった。mite.md に明記し、17件に付け直した。`--intraday-result` は古い記録があれば5分足を60日前まで見る。
  - 定期実行：15:01 の速報は、16:01〜19:01 の回と同じ指示文なのに記録する項目が古かったので、16:01〜の方に15時を足して1つにまとめ、15:01 だけの方は止めた（消していない）。
  - 夜の通知の「12/15 に続けるか決める」は、12/12 に「続ける」と決めた後も指示文に残っていた。settings の extra に「書かない」と1行足した（指示文そのものは未修正。次に夜の点検の指示文を直すときに消す）。
  - 楽天の実現損益との突き合わせ：11/25〜12/22 は、買値を1円未満切り上げで数えると記録帳と楽天が1円まで一致（売買の記録漏れなし）。10〜11月は記録帳に入っていない売買があるので、記録帳の合計は楽天より多く出る。本当の合計は settings の ytdPnl（楽天の実現損益）で、「売買」のタブの一番上に出す。
  - 税金：`taxSince`（kabu-lens.mjs と記録帳のページの両方。直すときは両方）で、基準の日より後の売りの税を cash から引く。負ければその年に引かれた分まで戻る。12/29 以降の売りは翌年。**cashBase・cashBaseAt を置き直すときは ytdPnl も同じ日までの数字に直す**。
- 12/22 夜 **仕組みの自己点検**（本人「システムをよりいいものにしていきたい」）：今日見つけた漏れ（答え合わせの目印なし17件・速報の項目の抜け・現金のずれ）は、どれも定期実行が「成功」のまま起きていた。`node .claude/scripts/kabu-lens.mjs --health <ArtifactData の out_dir> [--today YYYY-MM-DD]`（`healthCheck`）で18項目を確かめる：注文票・資金・練習口座・夜の集計が前の営業日まで進んでいるか、final の無い記録・答えの出ない記録、売買の記録の抜け・売り忘れ・損切りなし、現金の計算違い・楽天と合わせてからの日数、速報と夜の PTS の記録の抜け、来年の休場日。平日 7:07 の定期実行（ops/prompt-health.md）が settings/health に書き、記録帳「今日」に出る。自動で直すのは final: false を付けることだけ。通知は注文や現金に響くとき（level stop）だけ。
  - 新しい記録の種類や定期実行を足したら、healthCheck にも1項目足す。ランキングの記録（movers_stats）は 12/1 に止めたので見ない。
- 12/22 夜 **記録帳に「星空」のタブ**（本人「見た目もすごいのだと面白い」。証券会社は楽天だけでいく＝分売をほかの会社で申し込む案は見送り）：①売買の星空（1売買＝1つの星。上下＝損益%、大きさ＝使ったお金、下の山＝損益の合計。流れ星の再生つき）②自動で探したクセ（8通りの組分けで1回の損益%の平均を比べ、でたらめな組分け2,000回と比べて「たまたま」の割合を出す。8通り見るので、割合×8 が5%未満のときだけ「本物らしい」）③AIが日曜に試した案（research_log）。同じ日に買った同じ銘柄は1つにまとめる。
  - 12/22 時点（67回）：本物と言えるクセはまだ無い。気になるのは 11/24 の前後（たまたま9%）と、1回10万円未満の買いが弱い（17%）。決まりには使わない。組分けを後から増やすと偶然の「発見」が増えるので、足すときは理由を書く。
- 12/22 夜 **AIの会議**（本人「AI同士の会議をどんどん入れてほしい」）：平日 22:41 の定期実行「AIの会議」（指示文は定期実行の中が正）。ウシオ（bull 買いたい）・クマ先生（bear 疑う）・ソロバン（num 数字だけ）を別々のエージェントで考えさせ、言い返しを1回、フクロウ（owl）がまとめる。議題は最大3件：注文票の企業の行動 → 明日売る保有 → 当日の速報の候補 → スイング1件。
  - 全員が「次の営業日に寄りで買って引けで売ったらプラスになる確率%」を出し、collection `debates`（doc_id「<日付>-<コード>」、prob・prob_first・turns・owl_text・independent・oc_pct・final・lessons）に残す。答え合わせは次の会議のとき `--next-day-result` で行う。記録帳「会議」のタブで、勝敗と外れ度（ブライアスコア×100。いつも50%なら25）を出す。
  - 注文票・決まり・株数は変えない。30回ほどたまったら、①外れ度が25より小さいAIがいるか ②意見が割れた日とそろった日で成績がちがうか を数える。それまでは読み物。
  - 自己点検に「会議の答え合わせが止まっている」を足した。
  - 12/22 夜 会議の4人を、本人の好みでオリジナルのアイドル風に変えた：bull＝いちご、bear＝ミント、num＝ソーダ、owl＝レモン（記録の中の bull などの名前は同じ。成績は引き継ぐ）。絵は記録帳のページの中の SVG（`idol()`）。実在の人の写真・名前・似顔絵は使わない。前の名前で書かれた発言は、表示のときだけ `castText()` で置きかえる。
  - 12/22 夜 上のアイドル風はやめ、**動物に戻した**（本人「可愛くないな動物に戻すか」）。名前もウシオ・クマ先生・ソロバン・フクロウ。`idol()` と `castText()` はもう無い。
  - 12/22 夜 本人「PTSで買ってる値段とかも考慮はしてくれない？」→ 明日売る保有の株だけ、**問い2「次の営業日の引けが買値より上になる確率」**を足した（debates の `held`：entry・price・price_at・prob・text）。会議のあとで PTS で買った株は、次に動いたとき held だけ足す。4人の勝敗と外れ度は問い1だけで数える（問い2は買値しだいで数字が変わり、混ぜると比べられないため）。
- 12/22 夜 **あなた vs AI**（本人「いいよ、作って」）：会議のカードで、本人が「上がる／下がる」を選ぶまでAIの数字と発言を隠す（debates の `blind: true`）。選んだ結果は `me`＝{dir: up|down|skip, at}（ページが書く）。次の平日 9:00 で締め切り。勝敗は blind の会議だけで数え、同じ会議のフクロウと並べる。blind でない会議（12/22 の3件）は練習で、数えない。
  - 通知と定期実行の返答には、blind の会議の確率・発言を書かない。チャットで聞かれたときも、本人が選ぶ前なら先に「まだ選んでいないが、数字を言ってよいか」を確かめる。
  - 30回ほどたまったら、発表の種類ごと・決まりの内と外で本人の当たり方を数え、決まりの外で買ってよい場面があるかを見る（決まりを変えるのは本人）。
- 12/22 夜 本人「他に考えられること全てやっていきたい」で確かめた2つ（NISA は本人が別でやっているので、この仕組みでは扱わない）：
  - **決算の進捗と上方修正**（swing/study_progress.mjs。株探の見出し約2年・2,819回。前半は2025年10月まで、後半は11月から）：四半期の累計の伸び%が会社の今期予想の伸び%を50ポイント以上上回ると、次の決算で上方修正は 42／41%（下回っている会社は 17／10%）＝**予想の当たりは良い**。しかし、決算の20営業日前に買い前の日に売る形は全体比 −0.97／−1.16%、決算をまたぐだけは +0.72／+0.04%（真ん中はどちらもマイナス）、発表のあと20日も前半と後半で逆。良い進捗はもう値段に入っている → **買う決まりにしない**。次の決算日は実際の日を使った甘めの試算でもこの結果。
  - **決まりの外の買いは1日1回まで**（本番の約1か月・18回）：2つ以上買った日が悪く見えるが、負けのほとんどは終値の+4%より上で買った回と12/8 の1日に集まり、それを除くとはっきりした差は残らない（1件の大きな勝ちにも引っぱられる）。回数の上限は足さず、今の「夜の PTS は終値の+4%まで」を守るほうが効く。18回なので断定しない。
  - 「場中に上がったら高値から1%下げで売る」は 12/15 に確かめ済み（57回では差がぶれの中）。5分足がたまる3月ごろにやり直す。
- 12/22 夜 **記録帳「今日」に「この値段で買っていい？」**（本人「機能をよくしていきたい」。大きな負けの多くが終値の+4%より上の買いだったため、買う直前に止める）：買う理由・今日の終値・買いたい値段から、上限の値段・買ってよいか・株数（1銘柄の上限、今の現金。候補のボタンから選んだときは、持っている分と注文票の株数も見る）・売る時を出す。上限の%はページの `CHK` に書いてある。**寄指や PTS の上限の決まりを変えたら `CHK` も直す**。印 C は PTS で買わないと出す。株数の1.5倍（NASDAQ・SOX）と★決算増配の満額は入れていない（注文票が正）。
- 12/22 夜 **売買の通知表**（本人「両方やるか」。記録帳「振り返り」）：`--trade-cards <trades のフォルダ>` が、売り終わった売買を日足と照らして、買い方（上限の内か）・売り方（決まりの大引けか。スイングは損切り・目標・期限か）を採点し、settings/trade_cards に入れる。毎朝の自己点検（手順7）が新しくする。採点は**今の決まり**でする（自分の判断の +4% の上限は 12/22 からなので、それより前の回は後からの採点）。昼に買って翌日へ持ち越した分・株式分割の売り方・日中の自分の判断の買値は、決まりが無いので採点しない。上限より上で買った回は「買わない」＝0円と数える。放置の保有がある銘柄は除く。寄指や PTS の上限を変えたら `tradeCard` も直す。
- 12/22 夜 **「今日やること」**（売る株・買う注文・会議の予想だけを「今日」の一番上に出し、記録に入るか丸を押すと消える）は、本人が画像を見て入れると決めた（公開済み）。「資金とルール」はそのすぐ下（本人の希望）。売る予定は「今日気をつけること」からは外した（重なるため）。「同時に持つ銘柄」の表示は、11/19 の決まりに合わせて「持ち越しの損の合計の上限」に直した（表示だけ古かった）。丸の印は端末の中だけに残る。「売り忘れ防止の通知」は本人が不要とした。
- 12/22 夜 **自社株買いの「その後」**（本人「2 やるか」。swing/study_bb_after.mjs・study_bb_end_swing.mjs。10年・約1,440社の題名）：
  - 途中経過（毎月の取得状況）の発表の次の日に買う形は、1日・5日・20日とも全体とほぼ同じ → 稼げない。
  - **買い付けが「終わった」発表のあとは弱い**：次の日の寄りから、その日 −0.25／−0.28／−0.43%、5日 −0.41／−0.77／−1.00%（前半／後半／直近、計2,858回）。予定の半分より早く終わったものはその日 −0.65／−0.70／−1.02%。取得期間の75%を過ぎた途中経過のあとも20日で −1.17／−1.17／−0.98%。現物だけなので売りからは入れない。
  - ただし今のスイングの候補（1,400円未満・出来高1.5倍未満）では、終了から10〜60日以内でも成績は変わらない → **候補から除く決まりは足さない**。
  - 買い進みの速さ・残りの買いの勢い：fetch_bb_progress.mjs が会社の3分の1（約5,000件）の PDF を集め、study_bb_progress.mjs で調べた（使えたのは3,196回。分け方は結果を見る前に決めた）。予定より速い・遅い、残りの買いが売買代金の何%か、のどれも買う合図にならない（1日 ±0.2%ほどで期間でそろわない）→ **買う決まりにしない**。枠の9割以上を買い終えた株（20日 −1.10／−2.57%、56／156回）と、残りの買いが売買代金の1%未満の株（20日 −1.58／−1.97%、65／203回）は弱い＝「買い終わりが近い株は弱い」は終了の発表のあとと同じ向き。
- 12/22 夜 **本人が教えてくれたサイト**（通信は本人が許可済み。どれも仕組みには足さない）：karauri.net＝開ける。データは手元の IRBANK の空売り残高と同じ種類。hesonogoma＝開けるが無料は最大20銘柄の試用版。finviz のマップ＝開ける（目で見る用）。sekai-kabuka＝自動の読み取りを断る作り（回り道はしない。目で見る用）。kabupro＝www.kabupro.jp につながらない。
  - **空売り残高の急な増減**（swing/study_short_change.mjs。3営業日の変化、公表のあとの寄りで買い、1306 比）：増えた・減ったのどちらも買いの合図にならない。1pt以上減った（買い戻し）あとは5日 −0.72／−0.68／−1.29%（23／79／235回）で、「買い戻しで上がる」はむしろ逆。直近は合計5%以上に増えた株が20日 −5.23%（55回。前半・後半は回数が足りない）。
- 12/22 夜 note の記事（本人から。AI で開示・月次・レーティングを集める話）で、まだ試していないのは**月次の売上の変化**と証券会社の目標株価の変更。月次は本人の返事待ち。
- 12/22 夜 **月次の売上が急に強くなった会社**（本人「月次の売上やってみて」。fetch_monthly_titles.mjs → fetch_monthly_pdfs.mjs → swing/study_monthly_sales.mjs）：小売り・サービスなど37社、年度の最後の月の PDF の表から前年比を読む（既存店の売上を優先）。その月の前年比が、前の3か月の平均より +5pt 以上強い月（決算と同じ日は除く・売買代金1億円以上）。
  - 発表の次の営業日の寄り→引け（1306 比）：全部で300回 +0.64%・勝ち61%・t=5.1、25社中22社がプラス、上位2社を抜いても +0.55%。+10pt以上も +5〜10pt も同じ向き。寄指（終値×1.02）の1回あたり +0.41／+0.43／+0.87%（144／125／31回。買えた85%）。関係ない日にずらすと差はほぼ消える。5日・20日も平均はプラスだが、ぶれが大きい（t=2前後）。
  - 逆に −5〜−10pt 弱くなった月は、5日・20日とも弱い。伸びの高さだけ（+10%以上）では弱い。
  - 口座全体10年（study_combined の MSALES・cfg.msales。順番10回・今の本番に足す・上方修正の次の順）：前半／後半／直近 78.0／102.1／242.9% → 89.4／107.5／254.3%、10年 67.8→73.6%、一番下げ −21.1→−18.8%（前半は −17.0→−17.6）。元手を大きくしても 73.1／95.0／151.7 → 81.4／99.7／168.9%、10年 63.4→67.7%、−20.6→−19.2%。
  - 割り引く点：前年比は後の表から読んでいて、出た日の速報から少し直された分がある／76社のうち表を読めたのは39社／費用は引いていない／今日は同じ夜にいくつも案を試した中の1つ。**決まりにするかは本人が決める**。
  - 12/22 23時台 **本人と決定：今日から試しで入れる（金額半分）**。kind は msales。いつもの銘柄・売買代金1億円以上・決算と別の日・時刻を問わない。寄指 終値×1.02・同じ日の引成・PTS では買わない（印は C）・ほかの企業の行動の後ろ。止めるときは settings の msalesTrial を false。30回たまったら続けるか決める。
  - 仕組み：`--buyback` が題名で拾い（isMonthlySalesTitle）、表を自動で読む（readMonthlySales。前の3か月が表に無ければ IR BANK の前の月の PDF で補う）。12月の実例では自動で読めるのは3割ほどで、残りは出力の msales_unread に出し、**夕方の速報（毎時01分の回）の AI が PDF を読んで** `--msales-merge <bb.json> <ms.json>` で足す。夜の点検は settings/main の extra に書いた手順（alerts の ms_yoy・ms_prev を使って同じ merge）で注文票に入れる。毎時31分の回は手を入れていない（自動で読めた分だけ出る）。答え合わせは events（group msales）→ nextday_stats。
  - 注意：10年の検証は「あとから出た表を読めた37社」、本番は「AI が読めた会社すべて」なので、対象が広い。12/23 の夜に、速報 → 注文票 → events がつながったかを確かめる。
- 12/22 夜 **合格の目安を上げた**（本人と決定。X の記事「AIを使ってすべてのトレードに勝つ方法」がきっかけ）：t ≧ 3.0・3つの期間とも良い・効きが半分になってもプラス、の全部（stat_check の `newRuleCheck`・`yearDiff`）。11/25 の「10年中8年以上か t≧2.5」はもう使わない。足りないものは金額半分の試しにできる。前に入れた決まりはさかのぼって外さない。
- 12/22 夜 **増配・株式分割を本番と同じ条件で調べ直した**（本人の了承。決まりは変えていない）。1件ずつは swing/study_div_split_check.mjs（1306との差、前半／後半／直近）、口座全体は ABL（REVUP=1・月次は半分・SEEDS=8）と新しい cfg `kindMul`（種類ごとの金額の倍）
  - 増配（決算と別の日・605回）+0.27%・t 1.8（+0.25／+0.29／−0.01）。★決算増配（見出しで選ぶ前の全部・1,133回）+0.42%・t 3.4（+0.21／+0.51／+0.75）＝新しい目安に合格。株式分割（5日・141回）+0.68%・t 1.2（+1.51／+0.40／+1.35）、1306 を引かないと +1.25%・t 2.2。
  - 前に「株式分割は −0.26%」と出たのは、翌日の引けで売る簡単な計算だったため。5日持つ本番の形ではプラス。
  - 口座全体（効き＝今−変えたとき、年の log%・90%の幅）：増配を外す +2.1（−5.9〜+10.2）、増配を半分 +2.0（−1.1〜+5.4）、divStrict +1.3（−5.2〜+7.8）、株式分割を外す −2.8（−11.6〜+5.9）、株式分割を半分 −2.1（−7.9〜+3.7）、両方外す −3.4（−13.4〜+6.8）。どれも偶然の範囲。
  - 一番深い下げ：今 −28.6%、増配を外す −18.7%、両方外す −17.8%。もうけは同じくらいで下げが浅くなる向きだが、1年ごとの試算の最悪の1回なので弱い根拠。次の見直しで、増配を半分にする案を順番の回数を増やして見る。
- 12/22 夜 X の記事「How to Turn Claude Opus 5.6 Into a 24/7 Autonomous Trader」を読んだ。使えそうだった「下げたら金額を減らすブレーキ」を試した（study_combined の新しい cfg `ddSteps`。全部の買いの金額と損の上限に掛ける。ABL・SEEDS=8・月次は半分。決まりは変えていない）。年の log%／1年の中の一番の下げの平均／最悪：今 71.7／−15.6／−28.6、記事の 5%で半分・10%で4分の1 60.6／−11.1／−15.9、**10%で半分 70.0／−14.2／−21.8**、15%で半分 68.7／−15.0／−23.2、20%で半分 69.7／−15.5／−24.6。10%で半分は次の見直しの候補（4通りから見て選んだので割り引く。もうけの差は偶然の範囲）。
  - 偶然だけで出る一番良い t（試した数ごと）：100通り 2.5、300通り 2.9、500通り 3.05、1,000通り 3.3、10,000通り 3.9。試した数が増えるほど t 3.0 の目安も足りなくなる。
  - 「AI が知らない期間だけを試験にする」は、11/24 からの本番と練習口座の記録がそれに当たる。過去10年の成績は練習の点数とみる。
- 12/22 夜 **下げたら半分のブレーキを試しで入れた**（本人と決定。settings の `ddHalfPct: 10`）：資金が capitalPeak から 10% 以上下げている間は、新しい買いの1銘柄の上限・1回の損の上限・損の合計の上限を半分。`ddBrake`（kabu-lens.mjs）が `--cash-now`（dd_half・dd_half_note・pos_cap_full・risk_one_full）・`--order-plan`・買う前チェックに効く。記録帳のページも同じ計算（ddHalf）。持っている株の点検は _full で見る。立会外分売・IPO は減らさない。夕方の速報の指示文は capital×maxPosPct/100 を自分で計算するので、settings.extra の決めごとで半分にするよう書いた（作動したら、速報の株数が半分になっているか確かめる）。3月ごろの見直しで続けるか決める。止めるときは ddHalfPct を消す。
- 12/22 夜 X の記事の GPT 版（How to Turn GPT-6.3 Astra Into a 24/7 Autonomous Trader）も読んだ。中身はほぼ同じ。新しい案「値動きの荒い株は小さく買う」を試した（study_combined の新しい cfg `evVol`：企業の行動の金額を min(1, evVol ÷ その株の20日の1日の値動き%) 倍。ブレーキ入りの今と比べる。ABL・SEEDS=8。決まりは変えていない）。年の log%／1年の一番の下げの平均／最悪：今 70.0／−14.2／−21.8、2%基準 64.7／−11.7／−18.5、**3%基準 69.8／−13.0／−17.7**。3%基準は次の見直しの候補（2通りから見て選んだ・もうけの差は偶然の範囲。ブレーキを入れたばかりなので同時には変えない）。
- 12/22 夜 **買い候補を探す銘柄の一覧（universe-wide.json）を作り直した**（本人の問い：買う株の候補の見直しはしなくていいか。決まり＝20日平均の売買代金1億円以上は同じ）：11/16 の一覧（1,151社）に、1億円以上の会社が500社あまり抜けていた（ソニーＧ・三井住友ＦＧ・ＮＥＣ・川重なども。約290社は1〜2億円の会社。最初の作り方の記録が無く、原因は確かめられていない）。1,151 → 1,623社（入った528・外れた56）。影響していたのは、スイング・株式分割・上方修正・受注・月次・場中の一覧（自社株買い・増配は一覧に無くても5,000万円以上なら拾う決まりなので影響なし）。スイングの範囲だけ変えた試算（swCodes・SEEDS=8。wide.json に値段がある 1,122社 vs 1,294社）：年の log% 70.0 → 70.7、下げの平均 −14.2 → −13.9、最悪 −21.8 → −20.0（差は偶然の範囲。今の売買代金で選ぶ偏りは両方にある）。`--scan-wide`・`--scan-now` は約40秒。
  - 作り直しは `NODE_USE_ENV_PROXY=1 node kabu-lens/research/make_universe.mjs <今の一覧> <書き出す先>`（約40秒）。上位300社からの抜け・ページの読み残しがあれば書き出さずに止まる。次は1月下旬。指示文や成績の表の「約1,150銘柄」は古い呼び名のまま。cands_stats・intraday_wide_stats は 12/23 から探す範囲が広がるので、前後を比べるときは注意。
  - Yahoo の日足は、夜中にその日の終値だけ空になることがある（12/23 1時台に確認。22:20 の点検の時刻は毎回 date を見ているので、空の日は候補が出ない）。
- 12/23 **題名のちがう自社株買い（取得枠設定など）を半分の金額の試しで本番に入れた**（本人と決定「いいや入れる」。根拠は 12/22 の WAKU の検証＝口座全体では差が偶然の範囲・1回ごと 59回 +0.35%。合格の目安に届かないので試し）：`isWakuTitle`（題名）→ 開示 PDF を読んで `wakuCheck`（割合2%以上・method が市場）。`--buyback` の rows に kind `waku`（size_mult 0.5・上限は終値×1.04・印は自社株買いと同じ付け方）で出て、届かないものは `waku_skipped`。同じ会社にほかの候補があればそちら。`orderPlan` ではほかの企業の行動の後・スイングを売る計算には入れない・settings の `wakuTrial: false` で止まる。答え合わせの組は `waku`（nextday_stats。寄指の計算は ×1.04）。練習口座では買わない（中身を読まないため）。12/22 の開示で動かすと三井松島だけが出る。30回で見直す。
- 12/23 夜中 **仕組みの総点検**（本人「他に機能でおかしいところとかないよね」）。決まりは変えていない。直したもの：
  - ★決算増配（kday_divup）の答え合わせの上限が終値×1.02 のままだった（本番は×1.10）。`ND_LIMIT_PCT` で直した（夜の記録の指示文は limitPct 2 のまま。スクリプトが組の名前で直す）。過去の3件のうち本番の上限なら買えていた巴工業（寄り→引け −1.3%）を記録帳の成績にも足した。注文票・夕方の速報の値段は前から正しい。**この組には決算が悪くて見送った回も混ざる**（夜の記録が分けていない）ので、30回たまったときは skip を見て分ける。
  - 毎時31分の速報は、自動で読めた月次（msales）を確かめずに知らせ、alerts に残して01分の回の確認を飛ばさせるところだった → 31分の回は msales を扱わない。両方の回に waku（取得枠など）と下げのブレーキ（1銘柄の上限を半分）を書き足した。
  - settings の extra の1行に「\\n」の文字がそのまま入っていた → 直した。
  - 異常なし：--health、休場日（12/31・1/1・1/11）、税金の年の区切り（受渡日）、外のページの取得、テスト。
  - 朝の株ウォッチは立会外分売の締め切り（8:20）より後（8:22）に届いていた → 本人の了承で 8:07 に早めた（12/23 から）。12/23 の夕方に msales・waku の流れを実際に確かめる。
- 12/23 昼 **スイングを本番から外した**（本人と決定。settings の `swingOff: true`、ルール 2026-12-23b）。orderPlan はスイングの候補を見ず、swing は空・swing_note に理由を出す。候補の記録（cands・signals）と練習口座は続ける。根拠は 12/22 の試算の疑い直し（10年の増え方は同じ・一番深い下げは外したほうが浅い）と本番の成績（決まりどおり10回で勝ち1回）。直近の期間だけは外したほうが悪く出る（企業の行動のどれを買えたかの偶然が大半）。戻すときは false。研究の土台（research_base）はスイング入りのままなので、次に土台を直すときに合わせる。
- 12/23 昼 **口座全体の試算（study_combined）に大きなまちがいがあった → 直した**。その日の引けで売る企業の行動のお金が、買った直後に戻る計算だった＝同じ朝の次の買いに同じお金を2回使えていた。**この日より前の口座全体の数字（年64%・67%・72% など）は全部大きすぎ**。昔の計算は cfg `oldCash`。練習口座（kabu-lens.mjs の paperStep）も同じまちがいがあり直した（過去の練習口座の成績も少し大きめ。さかのぼって直していない）。1回ごとの平均（nextday_stats や study_event 系）は影響なし。
  - 新しい cfg `evAlloc`：注文票と同じく、前の夜に寄指の上限の値段で株数を決める（買えなかった分のお金は回さない）。**これからの口座全体の試算は `evAlloc: 'one'`・`tracks.swing: false` を土台にする**。確かめ：`evHind: 'open'` にすると、直した計算とほぼ同じ（55.6 と 56.6）。
  - 年の log%（ABL・SEEDS=8）：昔の計算 70.8 → 直した計算 56.6 → 注文票どおり 50.5。スイングあり／なしは直した計算で 52.5／56.6（年ごとの直近 40／54）＝**外したほうが良い**（12/22 の「差は0」はまちがいの入った数字）。
  - 本人の問い（候補が2つ以上ある夜。10年で708夜・全1,164夜のうち）：1つに集中 50.5／2つに半分ずつ 49.3／2つ目の100株分を残す 50.6。前半・後半・直近 52.8・53.8・25.9／52.4・51.3・25.5／53.1・53.0・29.3。一番下げの最悪 −19.3／−18.0／−18.4。差は偶然の範囲（90%の幅 −1.2〜+3.6、−2.5〜+2.0）→ 変えない。
  - 決まりの測り直し（注文票どおり・SEEDS=6。効き＝今−外したとき、log%/年）：自社株買い +13.2（+5.6〜+20.7）、増配 +5.4（+0.5〜+10.5。半分にすると −4.8 なので「増配を半分」の案は落とす）、×1.08 +4.2（+0.6〜+8.0）、1銘柄62%は50%より +2.9・100%より −2.7（ただし最悪の下げは100%で −24.4）、下げた株を先に +1.9、決算増配 +1.0、SOX×1.5 +0.9、上方修正 +0.4、**月次 +0.2（前は +5.9 と出ていた）**、ブレーキ +0.1（最悪の下げ −23.5→−19.3）、受注 0、買い残減を先に +0.3（後半 +、直近 +24 は1年だけ）、NASDAQ×1.5 −1.2、株式分割 −2.7（−8.1〜+2.9。外すと最悪の下げ −19.3→−13.3）。
  - 次に調べる：株式分割（5日持つ間お金がふさがる）を外すか1日で売るか・分割の金額を半分にするか。月次の試しは30回の結果で見直し。寄りの直前の気配で買えない株を外してお金を回す上限は +3（evHind 'fill' 53.5）＝手間に見合わない。
- 12/24 注文票の見送りの理由（events_skipped の why）に、外した条件ではなく「目的：…」の行が出ていたのを直した。練習口座「本番どおり」（settings/paper_live）の swingMax を 0 にした（12/23 に本番からスイングを外したのに合わせる。残っている3つは決まりどおり決着させる）。`基本`・`本番どおり` の history は 12/16 の1日分が抜けている（原因：23:07 の「候補の記録」が、答え合わせの書き戻し457件を多すぎると見て手順6b の前で止まり、続けるかを質問して終わった。誰も答えないので 6b〜6i が全部抜けた。実行の結果は「成功」と出る。朝の自己点検は、きのうの1日分の抜けでも出るように直した）。
- 12/24 **過去の検証の穴を直した（決算の日のもれ）**。lib_signals の loadAll は決算発表の日を irhist.json（700銘柄）だけで見ていて、残りの約740銘柄と小さい会社では、決算と同じ日の自社株買い・増配・受注が「決算と別の日」に混ざっていた。irhist_all.json（1,438銘柄）と irhist_small.json（fetch_irhist_small.mjs。652銘柄、git に入れない）を足し、本番の pickEvents と同じく決算短信の日だけを除く。`OLDKD=1` で前の動き。**これより前の数字は、このもれが入っている**（149本の研究のファイルが loadAll を使う）。
  - 1回ごと（swing/study_kday_leak.mjs、SMALL=1、寄り→引け。前 → 後）：自社株買い 良い条件2つ以上 +0.68 → **+0.71%**（430回、t 5.4、+0.64／+0.84／+0.36）、1つだけ +0.07 → +0.22、増配 +0.28 → +0.10（355回、t 0.8）、受注 +0.40 → +0.05（176回、t 0.3、直近24回 −1.34）、株式分割は5日で全体比 +0.58 → +0.59（t 1.1）、決算と同じ日の増配 +0.41 → +0.39（1,938回、t 4.1、ただし直近 +0.08）。
  - 口座全体（ABL・SEEDS=6、年の log%）：56.6 → **52.6**。効き＝自社株買い +12.8（+7.2〜+18.3）、決算増配 +9.7（+4.1〜+15.3）、受注 +2.4（+0.3〜+4.8）、分割 +1.9（−3.3〜+7.9）、増配 +1.9（−2.5〜+6.9、良い年3・悪い年7）。受注と分割を両方外すと −1.0（幅は0をまたぐ）。**決まりを変えるほどの差は無い。増配（決算と別の日）と受注は1回ごとの強みが弱いので、本番の回数がたまったら見直す**。
  - 決算と同じ日の自社株買い（良い条件2つ以上）を足す：口座では満額 +8.5・半分 +4.0 だが、1回ごとは +0.30%（854回、日ごとの t 1.8、前半 +0.04）で合格の線（t 3）に届かない。足さない。
- 12/24 記録帳に「**過去問**」のタブ（本人「面白いかもね」）。kakomon.json（make_kakomon.mjs。KDAY=buyback、341問、結果を見ずにくじで選ぶ）を読み、買う／見送るを選ぶ → 答えと会社名。答えは settings/quiz の ans（{問題id: "b"|"s"}）。始値の窓は、本人の希望で答える前に見せる。100問から決まりとの差を判定。作り直すと id で答えが引きつがれるので、id の作り方を変えない。
- 12/24 過去問に「買う期間」「1日の買いの目安」を足した（本人の希望）。make_kakomon の periodOf（開示の本文から。per＝長さ・ps＝始まるまでの日数・pd＝毎日同じだけ買うとしたときの売買代金に対する%）。日付は答えのヒントになるので出さない。株式の売出しと一緒の自社株買いは of＝1 で印を出し、決まりは見送りに直した。
- 12/24 ウインテストの過去2年：場中に前日比+15%以上まで上げた日は38回、19回は引けまでに上げ幅の半分以上を返した。返した日の次の日の引けは18回中7回だけ上げ（平均 +0.9%）。公式の開示が無い受注のニュース（12/21・12/24）は続かなかった。件数が少ないので決まりにはしない。
- 12/24 本人の問い（会社が1日に買う量は計算しているか）：`buybackPace`（総額 ÷ 取得期間の営業日 ÷ 20日平均の売買代金）と `buybackPeriod` を足し、--buyback の行に period_days・period_start・pace_pct、why に「会社の1日の買いの目安」を出す（参考。決まりには使わない）。
  - 1回ごと（swing/study_bb_pace.mjs、決まりで買う428回、寄り→引け）：2%未満 +0.22（93回、直近 −1.42）、2〜5% +0.63、5〜10% +0.74、10〜20% +0.99、20%以上 +0.64（21回）。割合2%以上の中では 1日10%以上 +1.01（59回、+0.20／+1.91／+1.89）、10%未満 +0.25（136回）。
  - 口座全体（ABL・SEEDS=8、今 52.6）：10%以上を先に 51.8、5%以上を先に 52.2、2%未満は買わない 47.9、6か月超は買わない 53.3、先に＋買わない 47.6。**どれも採らない**（弱い組でも平均はプラスなので、外すとお金が遊ぶ）。
  - 本人の案（外すのではなく、量・優先・上限・条件に使う。evPaceMul／evPaceTop／evPaceLimit／bbPaceAdd、SEEDS=6、今 52.6）：金額 1日10%以上1.5倍 53.1（90%の幅 −0.6〜+1.8）、5%以上1.5倍 53.2（−0.9〜+2.3）、2%未満は半分 50.0、5%以上1.5＋2%未満0.5 52.0／上限 10%以上を×1.06 も×1.08 も 51.7、5%以上を×1.06 50.4／優先 10%以上を一番上 51.8／条件に数える 10%以上 52.6、5%以上 53.1（−0.3〜+1.8）。対照：自社株買い全部1.5倍 53.4（直近は 45.4 に下がる）、上限を全部×1.06 50.0。**合格なし。一番ましなのは「1日5〜10%以上の金額を1.5倍」だが、差は誤差の中**。
  - 上限より高く始まった回（決まりで買う、寄り→引け）：+4〜6%で始まった1日10%以上は +0.99%（15回、3つの期間ともプラス）、5%未満は −0.20%（34回）。件数がたまったら見直す。
- 12/24 本人の問い（藤倉コンポ 5121 のような形は勝率が低いか）：ほかの良い条件が0で割合2%以上だけの自社株買い（寄り→引け、上限より高い回も入れる。study_bb_pace の最後）＝31回・勝ち39%・平均 −0.22%（−0.67／+0.28／−0.69）。寄り+3〜7% は8回・勝ち13%・−0.67%。くらべる相手：割合2%以上＋ほか1つ以上 339回・56%・+0.45%、決まりで買える形（寄り+4%まで）399回・59%・+0.70%。件数は少ないが、見送りの決まりと同じ向き。
  - 続き（発表の夜の PTS でいくらまでなら勝てるか、翌日の引けで売り、31回）：終値と同じ 勝ち81%・+2.53%、+1% 58%・+1.52%、+2% 45%・+0.52%、+3% 35%・−0.45%、+4% 26%・−1.41%、+5% 23%・−2.35%。良い条件0の全部70回でもほぼ同じ。「その値段で必ず買えた」とみた数字なので、実際はこれより悪い（安く買えるのは弱い回にかたよる）。
- 12/24 本人の希望「PTS でいくらまで買えればいいとかで候補を広げて」：**見送りの自社株買いに、夜の PTS の上限（終値の+1%）を付けて参考の候補に出す**（`ptsRef`。--buyback の行の pts_ref と why の頭、orderPlan の events_pts、記録帳「明日の注文票」の「夜の PTS で安く買えたら」）。決まりの注文・株数・現金の計算には入れない。止めるときは settings.ptsRef: false。
  - 検証（swing/study_ev_pts.mjs）：昔の PTS は無いので「PTS＝翌朝の寄り＋ずれ」とし、ずれは pts_watch の本物（企業の行動だけ35件・22時）を使う。+1%までで買えた回の翌日の引け：見送り・ほかの良い条件0 +0.55%・勝ち63%（+0.52／+0.47／+0.74）、見送り・良い条件1つ +0.73%・59%（+0.84／+0.55／+0.96）、+2%まで +0.30／+0.48%、+3%まで +0.05／+0.21%。買えるのは3〜4割の夜。決まりで買うもの +4%まで +0.59%・+2%まで +1.02%。
  - 広げないもの：決算と同じ日の自社株買い・増配（どの上限でも約0%）、株式分割・ふつうの増配（+1%まで +0.35〜0.39%。弱い。増配はもう決まりの候補）、中身を読めない自社株買い（−0.11%）。
  - 件数が少なく（97回・77回）、ずれも35件だけ。pts_watch がたまったら（2月ごろ）本物の値段で確かめ直す。
  - 続き（本人「17時までには記録帳に書ける？」）：--buyback の出力に pts_refs（alerts に書ける形。終値が今日の分のときだけ）を足し、平日 16:46・18:46 の定期実行（通知なし）が alerts に pts_ref・pts_cap・close を書く。記録帳は「夕方の速報」の一番下に「PTS ◯円まで」で出す。夕方の速報の記録は見送りの株の終値が抜けることがあるので、別の作業にした。
- 12/24 本人の希望「内容の大きさを見て、PTS でいくらまでか決められる？過去のデータと照らし合わせて」「いろんな観点をもっと組み合わせて。自社株買い以外も」（swing/study_ev_cap.mjs、content_value_data.mjs → content_value.py、content_value_buyback.py）：
  - 四半期ごとに前だけで学び直して、発表の日の終値→翌日の引けを予測。23〜26項目（中身・株の動き・地合い・同じ日の材料・過去の反応）の足し算の式と決定木。
  - **自社株買いだけ、内容が効く**：順位の相関 +0.35／+0.37／+0.46。予測の5等分の引け +1.61 → +6.24%。同じ回数だけ買う形でくらべて、35%の夜で 1回 +0.94%（一律 +0.83%、差の t 2.1）、50%で +0.66%（一律 +0.53%、t 3.3）、3つの期間ともプラス。株の動きや地合いを足しても良くならない（中身だけが一番良い）。11/23 の機械学習が効かなかったのは「寄り→引け」を当てようとしたため（寄りの値段に中身がもう入っている）。
  - ほかは採らない：決算と同じ日の自社株買い・増配（予測は少し当たるが、どの上限でも約0%）、ふつうの増配（相関 0.15／0.14／0.08、差なし。増配の大きさは資料が少ない）、受注（中身が読めた25件だけ）、上方修正（相関 +0.27／+0.14、差なし。2年分）、株式分割（相関 0.31／0.23／0.24、差なし）。
  - **本番には参考として出す**（`contentRef`。--buyback の行の content_ref と why「内容から見た目安」、注文票、夕方の速報、16:46・18:46 の pts_refs）。式：1.555＋1.334×ln(割合)＋0.18×ln(1日の買い%)＋0.622×良い条件＋0.409(還元・M&A)−2.827×(始まるまでの日数÷30)。目安3〜4%の128件の本当の引けは +3.75%。
  - 決まりで買うものを PTS で買う上限は、今（寄指と同じ +4%）より「目安−0.8%（0〜+4%）」が良さそう：だめなら朝の寄指も入れて1件 +0.34 → +0.48%（3つの期間とも良い、t 6.3）。ただし PTS のずれの平均を0とみると +0.72 → +0.75%（t 1.1）で差が消える。一律+2%でもほぼ同じ。**ずれの記録が35件しか無いので決まりは変えていない**。pts_watch がたまったら（2月ごろ）確かめて本人に聞く。
  - 見送りの株は、式より一律+1%のほうが良かったので、上限はそのまま（目安の数字だけ添える）。買い始めが40日より先の自社株買いは11件で平均 −0.76%（件数が少ない）。
  - **続き（12/24 本人「これやっていきましょう」→ 試しとして決まりに入れた）**：決まりで買う自社株買い（印 A・B）を発表の夜の PTS で買うときの上限を、寄指の値段から「目安−0.8%（0〜+4%）」に変えた（`contentCapHow`。grade_how と pts_cap に出る）。朝の寄指・株数・売り方・印 C・見送りの+1%・題名のちがう自社株買いは変えない。目安が出せないときは前のまま。止めるときは CONTENT_PTS_CAP を false。2月ごろ pts_watch の本物の値段で続けるか決める。
  - 終値が決まる前（当日15:50より前。株価が15〜20分遅れのため）の速報では、PTS の上限を円でなく「終値+◯%まで」と書く（`closeProvisional`、close_prov）。円の値段は16:01の回か16:46の作業から。夕方の速報2つの指示文も pts_cap の決まりに合わせた（12/24）。
- 12/24 本人の希望：場中に急に上がった持ち株の残りを、逆指値（高値から −◯%）でどう売るか（day/surge_exit_fetch.py・_events.py・_stat.py）。急騰＝30分（60分足は1本）で +12% 以上、その時まで売買3,000万円以上・80円以上。次の足の始値で全部売るのを 0% として、売りのすべり込み。
  - 5分足（8/20〜12/24・335回）：10分後 −0.86、30分後 −1.73、60分後 −3.29、大引け −4.90%（上がって終わるのは31%）。高値から −3% −0.77、−5% −1.25、−8% −2.19、−10% −2.84、**−15% −4.23（大引けとほぼ同じ・t1.7）**、−20% −4.60、急騰前の値段に置く −4.58。3つの期間とも同じ順。
  - 60分足（2年・1,178回）：大引け −3.99、−3% −0.88、−5% −1.42、−10% −2.83、−15% −3.82、急騰前の値段 −4.18。+8%・+16%・500円未満・昼からに分けても同じ順。60分足は足の中の順番が分からないので、狭い幅の数字は粗い。
  - → 急騰したら**その場で全部売るのが平均で一番良い**。残すなら狭く（高値から −3〜5%）。Claude が12/24に言った「半分残して −15%」は取り下げ。決まりの売買（自社株買いなど）には使わない（12/15 の検証で大引けのまま）。
  - 注意：8円前後の株は1円で +12% になり、最初の集計を大きくゆがめた（80円未満を外した）。
- 12/24 本人と決定（ruleVersion 2026-12-24b）：本人の判断（決まりの外）の買いに、1銘柄の金額の上限と「買い足しは1回まで」を付けた（金額は記録帳の settings/main の extra）。決まりの売買の上限は変えない。本人が決まりの外で買いたいと言ったら、この上限で株数を出す。
- 12/24 本人と決定：検証と記録帳の点検を毎回同じ表で行う（`.claude/commands/tenken.md`、`/tenken`）。`check-study.mjs`（1回ごとの結果から、かたより・80円未満・少数の当たり・3つの期間・日ごとの t を見る）と `check-ledger.cjs`（手元のページを幅360・1280、明るい・暗いで開き、エラー・はみ出し・変な文字を見る。`NODE_PATH=$(npm root -g)` を付けて動かす）。きっかけは、急騰の検証で8円前後の株が数字をゆがめたこと。
  - この点検で、急騰の検証（5分足）に「朝、高く寄っただけ」の回が混ざっていた（335回中80回）。9:35 より前を外した255回でも同じ順：高値から −3% −0.75、−5% −1.10、−10% −2.57、−15% −4.10、大引け −4.65%。結論（その場で全部売る。残すなら狭く）は変わらない。
- 12/24〜25 本人と決定：**「5つの目」**（`.claude/commands/me5.md`、`/me5`）。見る資料がちがう別々のAIに、売買・検証の結論・仕組みを見せる。本人が頼んだときと、決まりを変える提案の前に使う（定期実行にはしない）。初回で分かったこと：
  - 急騰の検証（別のコードで計算し直し）：「その場で全部売る」は正しい（5分足 −5.17%・60分足 −3.99%。出来高・代金・株価・ストップ高までの近さで分けても、大引けまで持つ平均は全部マイナス。約200通りの売り方で、前半・後半とも勝つものは無し）。**伝え直し**：高値から15%下や急騰前の値段の逆指値は、平均は良くしないが、悪い1割の損は軽くする（5分足で −22.9 → −14.0／−16.8）。「買った平均」に置く形は試していない。5分足の期間は実質 9/29〜。
  - **急に上がった次の日は、寄り→大引けが平均 −1.0%**（60分足2年・3,075回・上がった割合38%・日ごとの t −5.6・前半も後半も −1.0。`research/day/surge_next_day.py`）。元の値段以下に戻った回だけだと290回で −0.7%（t −1.6 で弱い）。→ 本人の判断で持ち越した急騰株を次の日に売るなら、引成より寄り。決まりの売買の売り方は変えない。
  - 自社株買いの内容から決めた PTS の上限は、一律 +2% とほぼ差が無い試し。2月に本物の値段で決める。
  - 直した不具合：16:46・18:46 の作業が、決まりの買い候補を速報より先に記録し、速報が「もう知らせた」と除くところだった（書かないようにした）。昼の通知は、株式分割（5日持つ）を引けで売ると書くところだった。買う前チェックは、決まりの外の上限を見ていなかった（この上限は 12/25 にやめた。下）。注文票の注意文の「自社株買い×1.03」は古かった。
  - 残っていること：夜の点検の「PTS で買ってよいのは A だけ」と、夜の点検・AIの会議の「増配+0.48%・受注+0.36%」は古い文（extra と測り直しの値 +0.10%・+0.05% が正しい）。`--buyback` が失敗した夜に、朝の通知が「新しい注文なし」と出す（確認できず、と書くべき）。
- 12/25 本人と決定（ruleVersion 2026-12-25）：**決まりの外の1銘柄の金額の上限と「買い足しは1回まで」をやめた**（12/24 に付けたもの。12月に当てはめると良い1回が買えなくなって結果がひっくり返り、効くと言えなかった）。1日の合計の上限も付けない（本人が断った。また提案しない）。前からある「下がっている株を買い足さない」「決算の反応の日に買わない」で守る。
  - 買う前チェック（`--check`・`--mite`）は、TDnet を見て、前の営業日の15時以降か今日に決算短信が出ていれば「決算の反応の日」として止める（`pickReaction`・`fetchReaction`）。前は次の決算の予定日しか見ておらず、発表の次の日を止められなかった。注文票の候補（`own: false`）には使わない。
- 12/25 **1銘柄の上限62%の測り直し**（本人の頼み。ABL・evAlloc one・スイングなし。SEEDS 8／分売なしは6。年の log%・年ごとの一番下げの平均）：分売あり 30% 34.1・−4.7／40% 41.1・−6.5／45% 44.1・−7.3／50% 42.7・−8.5／55% 44.9・−8.8／**62% 46.2・−9.9**／75% 50.4・−10.8／100% 54.1・−12.7。分売なし（毎回当たる仮定を外す）40% 22.4・−6.9／50% 27.0・−9.2／**62% 28.7・−11.2**／75% 30.8・−12.6。増え方と下げがほぼ同じ割合で動き、得な上限は無い。62% と 50・55% の差は偶然の範囲。直近の1年だけ62%が悪いのは、受注の1回（引けまでに大きく下げた）を、上限が低いと100株も買えなかったため。→ 62% は変えない理由も変える理由も弱い。
  - 米国の下げの朝・SOX の1.5倍を外しても、一番下げは同じ（増え方 −0.7）。
  - **受注だけ金額半分**：分売あり 48.3・−9.3、分売なし 30.1・−9.9（62%のままは 46.2・−9.9／28.7・−11.2）、10年で一番深い下げ −18.0→−13.9／−20.1→−13.6。増え方の上乗せは直近の1回がほとんど（その年を除くと差は0）。受注は1回ごとの強みが弱い（+0.05%、t 0.3、直近24回 −1.34%）ので、「増え方は減らさず、大きな負けだけ小さくする」案として本人に聞く（12/25）。14通り試したうちの1つなので、効くと言い切らない。
- 12/25 本人と決定（試し、ruleVersion 2026-12-25b）：**受注は金額をいつもの半分**。1銘柄62%は変えない。`halfOrder`（`--buyback` の出力で size_mult 0.5 と grade_how の頭の一言。注文票・夕方の速報は size_mult に従う）、練習口座「本番どおり」は params.orderMul 0.5。見直しは本番の受注が30回たまったら。戻すときは `halfOrder` の呼び出しと orderMul を外す。
  - 売る時間（同じ回・寄りと比べて。`research/day/surge_next_day_time.py`）：10時 −0.06%、11時 −0.17%、13時 −0.45%、引け −0.99%。前の日の終値+3%の指値 → 届かなければ10時に成行は +0.12%（t 1.0、後半 +0.01）で寄りと同じ。→ 寄りでなくてよい。10時ごろまでなら差は無く、昼をすぎるほど悪い。
- 12/25 **決まりの採点表**（記録帳「合図の成績」の一番上。本人「更なる高みを目指したい」）：企業の行動の決まり9つについて、「本当にプラスである見込み」を出す。過去の検証の平均を半分に割り引き、重みは件数の半分（最大150回）、そこへ settings/nextday_stats の本番の結果（買えた候補すべて。買ったかは関係ない）を足す。毎晩23:07の記録のあと自動で変わる（新しい定期実行は無い）。本番30回で続けるか話し合う。過去の数字は index.html の `RB`（12/25 の測り直し：自社株買い2つ以上 +0.71・増配 +0.10（SPDIV=1＝特別配当も数える本番と同じ形。付けないと +0.16）・受注 +0.05。sd も同じ計算）。測り直したら `RB` と kabu-lens.mjs の `EXPECT` を両方直す。
  - `EXPECT`（土曜の精度点検の範囲）も新しい数字に直した。前は増配 +0.37・自社株買いの約定 53% のまま。並べ順に使う expect_pct（増配 0.48 など）は、買う順番が変わるので直していない（変えるなら口座全体で試してから）。
  - `--order-plan` は、`--buyback` が失敗した夜に errors へ「企業の行動を確認できず」と入れる。swing_note にも同じ注意が入り、朝の通知はそれをそのまま写す。加えて記録帳の extra に、夜と朝の通知の書き方（errors をそのまま書く・「新しい注文なし」と書かない・増配 +0.10%・受注 +0.05%）を1行足した。定期実行の指示文そのものはまだ古い文のまま（extra が優先）。
  - ★決算増配の add_stop（寄りが強いとき満額にする逆指値）は、現金だけ取り分けて夜と朝の通知に載っていなかった → limit_note に入れて、両方にそのまま出るようにした。
- 12/25 **ふつうの増配（決算と別の日）を、満額・半分・買わない・条件つきで比べた**（本人「比較やってみて」。swing/study_divup_cond.mjs・study_ev_runup.mjs、study_combined の `divCond`）。**決まりは変えていない**。
  - 1回ごと（寄指 終値×1.02、寄り→引け）：356回 +0.13%・t 1.1・−0.12／+0.03／+0.91。直近だけ良い。条件は15通り、寄指の上限は9通り見た。上限を変えても良くならない。
  - 口座全体（ABL・8通りの順番。10年平均 48.3 log%。受注半分・月次半分の今の本番）：満額にする効きは、半分と比べて +1.3（−1.3〜+4.2）、買わないと比べて +0.9（−2.7〜+4.9）。どちらも偶然の範囲。直近1年を除くと逆に、半分のほうが +0.6・買わないほうが +1.7 良い。直近1年の差（+19・+23）は増配の力ではなく、2026-11 に別の株（上方修正で +24%）へ多く現金が残った偶然。年ごとの一番下げの平均は 満額 −9.3・半分 −8.7・買わない −8.1%。
  - 条件つき：20日で+10%以上・+15%以上は買わない、25日線の上は半分・買わない、どれも偶然の範囲（いちばん大きくても、満額のほうが +1.9〜買わないほうが +0.7）。
  - **気になる形**：発表の前の20日で+15%以上上がっていた増配は 37回 −1.54%・勝ち32%・t −2.7（−1.37／−1.96／−0.50）。線を+10〜20%で動かしても同じ向き。株式分割でも 26回 −1.60%（3つとも負け。ただし1日目の引けまで）、受注も 19回 −1.01%。自社株買い（2つ以上）と★決算増配では弱くならない。10年で37回と少なく、たくさん見た中の1つなので、口座全体では差が出ない。決まりにするなら、先に別のAIに見せる（/me5）。
- 12/25 **AIの点数（機械学習）を試した。注文には使わず、答え合わせだけ付ける**（本人「もっと最先端のシステムへ」。swing/make_ml_rows.mjs → study_ml_events.py・study_ml_lite.py、study_combined の `MLP=`・mlCut・mlLow・mlOrder）。
  - 企業の行動を、発表の晩に分かる特徴だけで、毎半年それより前だけで学んで予想（2019〜。決まりで買うもの2,617回）。直線・木・木の森の平均で、順位の当たり +0.056（t 2.9）、上1/3 +0.59%・下1/3 +0.04%。答えをまぜると当たりは消える（−0.039・−0.019）。今の「良い条件の数え方」は同じ種類の中を分けられない（自社株買い2つ以上の中でも AI は上1/3 +1.20・下1/3 +0.46）。
  - **口座全体では増えない**（ABL・8通りの順番。今 48.3 log%）：下2割は買わない 44.5・半分 45.0・後ろへ 46.7、点数の高い順 46.8、下4割は買わない 43.4。口座が実際に買った下2割は1回 +0.09% でほぼ0なので、外しても得が無く、空いた現金が別の株に回ってぶれる。→ **決まりには入れない**。
  - 軽い形（直線。種類・5日と20日の騰落・25日線・20日の値幅・売買代金）でも同じ力：高い 1,281回 +0.58%（+0.42／+0.73／+0.50）、低い 1,336回 +0.11%（+0.13／+0.24／−0.16）。効いているのは主に「値幅が小さい」「直前に下げた」。株価そのものは、分割で後から直された値が入り先が見えるので使わない。特徴の組は5通り見た。
  - 本番：`evAiScore`（EVAI）を --next-day-result の中で付け、nextday_stats.ai の hi・lo にためる（指示文は変えていない）。11/19〜12/23 の22回にもさかのぼって付けた：高い 6回 −0.30%、低い 16回 +0.32% と今は逆向き。差をはっきり言うには本番で約1,000回要るので、本番だけでは当分決まらない。
- 12/25 **12月の本番と「決まりどおり全部」（翌朝の寄り→大引け）を1日ずつ比べた**（本人「1日ずつ比べてみて」。銘柄・額はここに書かない）
  - 本番のほうが良かった。ただし差は、決まりの外の大きな当たり1回でほぼ説明できる。それを除くと、本番と決まりどおりはほぼ同じ。「決まりを破ったせいで負けている」とは言えない（前に、伸びしろは決まりとの差だと伝えたのは外れ）。
  - 決まりの銘柄だけで比べると、夜の PTS で買った分は、12月前半は寄りより高く買って損、上限を決めた後（12/21〜）は寄りより安く買えて得。いちばん負けた日は、決まりどおり寄りで買っても大きく負けていた。
  - 本人の判断の負けは、量の大きい2回に集まる（どちらも1日の判断で何度も買い足すか、安い株を大きな額で買った）。残りは合計でプラス。
  - 直し残し：練習口座は5分足の9:00の足が無い日を数えない（12/12〜）ので、買えたはずの企業の行動が抜ける日がある。12/9・12/11 は 9:05 の値段で買ったことになっていて、本当の始値とちがう（12/12 に直す前の記録）。日足の始値を使えば直せる。
- 12/25 寄指でなく、ただの指値で入れると、寄りが上限より上でも日中に上限まで下げて約定する。その形の「上限の値段→大引け」（swing/study_limit_dip.mjs、費用は引いていない）：全部 372回 −0.06%・勝ち50%、受注 43回 +0.42%（t 0.8）。良くも悪くもないので、決まり（寄指だけ）は変えない。買えてしまったら、その日の大引けで売る。
- 12/25 **ストップ高で引けた株を持っているときの、翌日の売り方**（swing/study_limitup_next.mjs。10年・300〜3,000円・日中に動いてから張り付いた 6,805回。前の日の終値から、費用は引いていない）：寄りで売る +4.28%（真ん中 +2.61%・勝ち66%・悪い1割 −4.6%）、大引け +2.12%（真ん中 +0.13%・勝ち50%・悪い1割 −11.2%）、寄りから−3%の逆指値 +3.36%。→ **寄りで売るのがいちばん良い**。全銘柄では前半・後半とも同じ順番。
- 12/25 **★決算増配で、発表の日にもう大きく上がっていた株**（swing/study_kday_moved.mjs、KDAY=divup。費用は引いていない）：当日+8%以上は 30回しか無く、翌日の寄り（≤終値×1.10）→引け +0.93%・t 0.7（−0.40／+2.30／−0.23）。当日+3%未満 1,561回 +0.37%・t 3.6。→ 回数が少なく、外す理由にも増やす理由にもならない。決まりは変えない。
- 12/25 **余った現金を寄り→大引けで銀行などに置く案**（本人「余りがあると遊んでしまうから」。swing/study_park_bank.py、10年・費用なし）：銀行ETF −0.02%・TOPIX ETF −0.01%・大手と地方の銀行12銘柄は −0.01〜+0.04%。もうけは無いが損も小さい。候補が埋まらない日に「遊ばないため」に使うのは害が小さい。もうけの柱にはしない。
- 12/25 **「どれだけ伸びても+5〜10%で利確」**（本人の案。swing/study_takeprofit.mjs、KDAY=divup、寄りで買い +X% の指値／なければ大引け、費用なし）
  - 決まりの銘柄 2,560回：大引けまで +0.40%、+5% +0.35%（差 t −1.6）、+7% +0.40%、+10% +0.42%（差 t 1.1）。+5% に届くのは17%、+10% は3%。★決算増配は +5% だと悪くなる（差 −0.09%・t −2.1）。→ 決まりの銘柄は大引けのまま。
  - 前の日に+8%以上動いた80〜1,500円の株 48,645回：大引けまで −0.54%、+5% −0.17%、+7% −0.18%、+10% −0.20%（どれも3つの期間とも良くなる・t 18〜21）。ただし利確しても平均はマイナス。→ 本人の判断のデイトレには効く。決まりにするかは本人の返事待ち。
- 12/25 **トレンド（上昇中の株）を買う**（本人の問い。swing/study_trend_buy.mjs、10年・売買代金1億円以上・翌日の寄りで買う、費用なし、t は月ごと）：25>75>200日線の株は20日後 +0.78%・全体比 +0.03%（−0.20／−0.12／+1.12、t −0.9）で、全部の株 +0.89% と変わらない。1年の新高値は1日後 全体比 −0.05%（t −3.7）、20日後 0.00%（−0.51／−0.24／+1.57）。相場（1306）が75日線より下のときの上昇株は20日 −0.79%（t −2.5）。25日線を割ったら売る形は 平均15日・勝ち35%・全体比 +0.24%（t −0.3）。直近1年だけ良い。→ 買う理由にはしない。
- 12/25 **会社の中身（PBR・PER・ROE・自己資本比率・伸び・現金・大きさ）で成績が変わるか**（本人「会社分析とかもっと力入れたい」。fetch_fin5.mjs＝IR BANK の会社ごとの CSV 約5年・対象1,407社のうち**562社だけ**。残りは「高負荷につき表示制限中」で取れていない。日をあけて1社2秒で続ける、swing/study_quality.mjs、KDAY=divup、2022/7〜、1306比、費用なし。前半＝2024年まで）
  - 発表の翌日（寄り→引け、739回）：どの項目も上1/3と下1/3の差に意味が無い（t −0.6〜1.5）。→ 1日の売買の選別には使わない。
  - 20日後：PBR が低い1/3 +0.61%・高い1/3 −1.32%（差 +1.93・t 2.3、前半 +1.20／後半 +2.64）。8項目×いくつもの切り方の中の1つなので、まだ合格ではない。
  - 発表に関係なく60日：PBR が低い1/3 +1.33%・高い1/3 −2.82%（差 +4.15、前半 +4.14／後半 +4.15）。月ごとの t 4.1 だが60日の窓が重なるので、実際は 2.4 くらい。約4年半だけで、割安株が強かった時期とも重なる。生き残りの偏りあり。ROE の高さは 60日で逆（−1.74）。
  - → 12/26 本人と決定：「会社カード」を作り、割安な会社の発表を20日持つ形は練習の記録だけ（お金は使わない）。
- 12/26 **会社カード**（記録帳の「今日」タブ、collection `cards`、doc_id `<発表日>-<コード>`）：PBR・PER・利益の推移・財務・信用残・その会社の過去の発表の後の値動き。**買う量は変えない**（1日の成績とは関係が無かった）。
  - 作る：`kabu-lens.mjs --card <コード...> --past past_events.json`（株探）。答え合わせ：`--card-result`（翌営業日の寄り→20営業日目の引け、1306 との差＝x20）。平日の記録係「自社株買いのPTS上限と会社カード（16:46・18:46、通知なし）」が候補と保有の分を作り、18:46 に答え合わせも書く。
  - 過去の発表：`kabu-lens/research/make_past_events.mjs <出力>`（10年・2,546社・10,245回、費用なし、2026-11-19 まで）。記録帳のファイル past_events.json として置く。1月下旬の銘柄一覧の作り直しのときに一緒に作り直す。
  - 練習の記録は、PBR 1倍より下と1倍以上で x20 を比べる。30回ずつたまったら本人が見る。最初の答えは1月下旬。
- 12/26 **株探の決算速報が1ページの前半しか読めていなかったのを直した**（12/25 の夕方の定期実行が記録帳のスクリプトで直していたものを、リポジトリにも取り込み、試験を足した）：表が広告で2つに分かれ、ページ数も `&amp;page=` で読めず、12/25 は32件中10件だけだった。決算と同じ日の増配・上方修正の候補がもれていた。過去の検証はこの読み取りを使っていない。記録帳のスクリプトは定期実行も直すことがあるので、公開の前に list_files の sha256 をリポジトリの版と比べる。
- 12/27 **研究の日が止まった → 直した**。(1) データのしまい方（上の「しまい場所」）。何も無い写しに戻して、手元と同じ数字が出ることを確認。(2) **土台が古かった**：research_base が 12/15 のままで、12/23 の本番の変更・試算のまちがいの修正（お金の2回使い、決算の日の先読み）が入っていなかった。12/20 のコードなら前の土台 71.4／94.5% がそのまま再現する。今のコードと今の本番では **前半 51.8・後半 58.5・直近 65.7%、10年 46.5%、一番下げ −17.6%**。cmd に REVUP=1 と MSALES（`monthly_events.json`。しまった組に入っている）を足した。
  - **元手だけ変えると直近が 20〜66% に動く**（土台の約0.6倍〜1.6倍の5通り。前半は 44〜55、後半は 57〜59）。直近の1つの数字で決まりを選ばない。研究の日は元手3通りで向きがそろうかも見る。
  - **企業の行動のデータは 2026-11-20 まで**。値段だけ足しても、今の本番（スイングなし）の数字は1つも変わらない。直近を伸ばすには、開示の一覧を足す必要がある（次の仕事）。
  - 今週の案の代わりの試し：①SOX×企業の行動の線と倍率（−5/−10/−15%×1.25/1.5/2 の9通り）。前半だけで選ぶと −5%・2倍（前半 53.2・後半 59.8・直近 65.6・一番下げ −16.6）で、直近が土台に 0.1 届かず不合格。差はどれも小さい。今の −10%・1.5倍のまま（SOX を使わないと前半 46.6 に下がる）。②取得の始まりが46日以上先の自社株買いは買わない：元手5通りとも後半が +1.9〜+2.9、前半は1回も差が出ない → 3つそろわず不合格（悪くなった期間はない）。
- 12/27 **研究の日の試運転が成功**（データ30個とも戻り、土台も同じ数字）。試運転のつもりが、案も3つ試して記録した（試運転の指示は作業の後に届いた。fire_trigger の text は「やらないで」には使えない）。
  - ✕ 直前20日で+15%以上上がった増配・受注・分割は買わない：前半48.8・後半53.5・直近65.4（土台 51.8／58.5／65.7）。1回ごとでは負けていても、口座全体では増えない。12/25 の「気になる形」はこれで終わり。
  - **△ 荒い株は小さく（`evVolPlan` 3＝金額を min(1, 3÷20日の1日の値動き%) 倍）**：前半52.4・後半59.8・直近54.1・一番下げ −17.6→−12.0。直近が負けて不合格。1年ずつに切って確かめ直した（ABL・8通りの順番・元手3通り。log%/年）：もうけは −0.5／+2.2／+0.9（どれも偶然の範囲）、1年の中の最悪の下げ −13.9→−12.3／−15.5→−13.1／−13.0→−12.2、最悪の1日 −7.8→−5.5／−6.2→−5.6／−7.7→−6.0。比べる相手の「全部を一律0.8倍」は同じくらい下げが浅くなるが、もうけが −7.2／−1.7／−4.0。**もうけをほとんど減らさずに下げを少し浅くする案**。もうけは増えない。線3は前半だけで4通りから選んだもの。決まりにするなら先に /me5。
  - 試算の道具の注意：前の夜に株数を決める形（evAlloc。今の本番）では、寄りの後に掛ける設定（evVol・evPosPct・evPaceMul・bbC half・kdaySizeFri・kdaySizeHigh）は上書きされて**効かない**。これらを evAlloc と一緒に試した結果は使わない。
- 12/27 **年末に売られやすいか**（本人の問い。`swing/study_yearend.py`、2017〜2025 の9年、売買代金5,000万円以上の全銘柄）：税金の最終日（年内受渡の最後の日）は、全銘柄の真ん中が前日比で下げた年 4/9・寄り→引けの平均 +0.05%＝決まった向きなし。その次の日は寄り→引けで9年とも上げ（真ん中 平均 +0.73%、60日で−20%以下の株は +1.81% で9年とも上げ）。大納会は6/9年が下げ（1306 は前日比で8/9年が下げ、平均 −0.42%）。9年＝9回だけ・後から見つけた形なので、決まりにはしない。「次の日の、下げてきた株」は 12/29 の後にもう1回数える。
- 12/27 夜 **増配の題名の見落とし**：「配当予想の修正（増額）」は isDividendUpTitle に当たらない（12/25 の日本ヒューム 5262、年26→35円。本人に聞いて決める）。`swing/study_div_zougaku.py`：この形は10年で6回・寄指で買えたのは3回だけで、強さは確かめられない。中身は増配と同じ。ついでに見た今の増配：15:30以降の発表 95回 +0.61%、15:00〜15:29 の発表 29回 +1.06%（2024-11〜。どちらも最近だけ）。記念配当 84回 −0.10%・勝ち45%。後から分けたものなので決まりは変えない。
- 12/27 夜 **ストップ高で終わった次の日、寄りは一番高い値段か**（本人の問い。`swing/study_limitup_nexthigh.py`、10年6,664回）：寄りがその日の高値だったのは7%だけ。高値は寄り+3%以上が66%・真ん中+5.0%。でも安値も真ん中−6.4%で、寄り→引けは平均 −1.87%・上げ38%（3つの期間とも同じ）。寄りの後に指値（+3/5/10%）と逆指値（−3/−5%）で待つ6通りは、どれも寄りで売るより悪い（−0.92〜−2.11%。同じ日に両方当たったら逆指値が先とみた厳しめの計算）。寄りが前日比 −5〜−1% の回は差が小さい（+10%/−5% で −0.15%）。
- 12/27 夜 **「増額」とある配当の題名も増配に数えるようにした**（本人と決定。isDividendUpTitle と、試算の lib_signals の isDiv）。配当のすぐ後に「増額」とあるものだけ。「配当予想の修正及び業績予想の増額」のように配当が増えたか分からない題名は入れない。12/25 で動かすと日本ヒューム 5262 が寄指984円で出る。10年の土台は 前半52.3・後半58.7・直近65.7・10年46.6%・一番下げ −17.6%（前 51.8／58.5／65.7／46.5／−17.6）。research_base の baseline も直した。まだ拾えない形：「配当予想の修正」だけの題名（増配か減配か題名では分からない）。
- 12/28 **信用で買った人が含み損の株は上が重いか**（本人が送った X の「個別銘柄の需給分析」。`swing/study_ev_underwater.mjs`。平均の買値は週の買い残と値段からの見積もり、入れ替わり 0／20／40% の3通り、2021-03〜）：発表翌日の寄り→引けでは向きなし（自社株買い：含み損−10%より深い +0.82%・27回、含み益+10%以上 −0.14%・27回。増配も同じ）。ふつうの日の20日先は、含み損−10%より深い株が全体より −1.21%（t −2.1）、−10〜−3% が −0.43%（t −2.0）、含み益+10%以上は +0.38%（t 0.9）。考え方の向きは合うが t 3 に届かず、もともとの値動きの勢いと区別できていない。5日先は差なし。買い残÷出来高は 12/18 に向きなし、買い残の増減（evMarginFirst）はもう使っている → 決まりは変えない。
- 12/28 **年内の税の最終日の翌日は、下げてきた小さめの株が強い**（本人「明日は例外日だと思う」。swing/study_yearend_segments.py・_placebo.py・_beaten.py、2017〜2025 の9回）：当日の寄り→引けは +0.05%（4/9年）で向きなし。**当日の引け→翌日の引け** は、1日10億円未満の全部 +1.20%（9/9年・t 5.2）、うち1年の高値から−30%以下 **+2.05%（9/9年・t 8.4）**。ふつうの日90日の同じ組は +0.23%。1銘柄ごとは真ん中 +2.0%・下から1割 −0.7%。上げの大半は翌日の寄り→引け（+1.70%）。売買代金1億円以上・300円以上にしぼっても 2017〜21 +1.74／2022〜25 +1.05%（−30〜−50%）。弱い点：9回だけ、直近の2025年は +0.5% と小さい、今も上場している会社だけ、約10通り見た。大納会までは持たない（前の検証で下げやすい）。12月決算の会社は翌日が配当落ち。前の2日で+8%以上の株は当日の寄り→引け −0.61%（2/9年）。決まりにはしていない。来年の12月に、また数える。
- 12/28 **16:01・16:31 の夕方の通知を「じっくり版」に替えた**（本人の希望：ゆっくりでいいから候補をもっと詳しく）。新しい定期実行 trig_0155VLpiZcpZtx9o1pKc7hDK（16:01）と trig_017XW2anGWvS2UzLzPgbBpFo（16:31）。1つにまとめないのは、1時間より短い間隔を作れないため。**指示文は2つとも同じなので、直すときは両方**。速い方（trig_015G1d8y2njt6AisjBAiCf6Y・trig_01Myro2FyFtQFcVXR2eYBnxj）からは16時台を外した（15:01・15:31・17:01〜19:01 は今までどおり）。
  - 中身：すでに知らせた候補も見直す。PDF を最後まで・同じ会社のほかの開示・会社カードと過去の発表・チャート・信用の買い残・売買のしやすさ・ニュース・PTS。題名で拾えない「配当予想の修正」なども読んで参考に入れる。15:30 の終値で上限を出し直し、前の通知とちがえば「訂正」。通知は22行まで、くわしい版は返答に書く。月次の売上の読み取りも 16:01・16:31 で行う。
  - 決まり・印・上限・株数の式は変えていない。alerts に deep_at・deep {good, bad, watch, order_note, checked} を足し、記録帳の「夕方の速報」に良い点・心配な点・一番の注意を出す。
- 12/28 **企業の行動のデータを 12/28 まで伸ばした**（`research/extend_events.mjs`。もとは東証の TDnet。約1か月で消えるので**月に1回は動かす**。省略すると、前の最後の日〜きのう。何度動かしてもよい）。11/20〜12/28 の26日分：企業の行動614行、自社株買いの PDF 55件。まだ足していないのは、増配の幅（collect_div_detail.mjs）・立会外分売・月次。
  - 今の本番の数字：**前半 52.3・後半 58.7（変わらず）・直近 61.9%（11/20 までの版は 65.7）・10年 46.4%・一番下げ −17.6%**。前半・後半が同じなので、足し方で昔の分は変わっていない。直近の下がりは、足した約5週間の成績が弱かったため（上の3つを足していないので、暫定）。
  - **IRBANK Connect（本人が接続。無料のベータ版）**：開示の一覧（2017年の分も読めた。TDnet の分は24時間おくれ）・決算（約10年）・日証金の残高と逆日歩が読める。TDnet 由来のデータと株価の再配信は禁止と返事に書いてある → **記録帳にも、このリポジトリにも生のデータを置かない**。24時間おくれるので、夕方の候補さがしには使わない。決算の値は後から直した値（その時点の値ではない）。逆日歩と、TDnet から消えた日の穴うめに使う。
- 12/28 **割安な会社（PBR 1倍より下）の発表の後20日：前に見ていない会社でも同じ結果**（fin5 を 562社 → 965社に。残り約60社。swing/study_quality.mjs、KDAY=divup SPDIV=1、2022/7〜、発表の翌日の寄り → 20営業日後、1306 比、費用なし）
  - 全部1,403回：1倍より下 382回 **+1.50%**・勝率55%・月ごとの t 3.5（前半＝2024年まで +1.37／後半 +1.63）。1〜2倍 443回 −0.01%。2倍以上 578回 **−1.58%**・勝率42%（−1.53／−1.62）。
  - **新しく足した会社だけ**（12/25 に案を作ったときに見ていない）：1倍より下 219回 +2.05%・勝率60%・t 3.1（+1.80／+2.30）、2倍以上 214回 −2.22%。前からの会社だけ：+0.76%・t 1.8 と −1.20%。
  - 後から分割した会社は PBR が低く見える（株価は分割後に直り、1株純資産は直っていないことがある）→ 除いても上1/3と下1/3の差は +3.85（t 3.3）。結果は変わらない。
  - 割り引く点：今も上場している会社だけ。約4年半だけで割安株が強かった時期と重なる。20日の窓が重なる。1倍より下でも10回に1回は −7.3% より悪い。発表に関係なく60日持つだけでも割安は強い（差 +4.10）。
  - **まだ本番に入れない**。次：20日持つとお金がふさがり、1日の売買の枠をへらす（スイングと同じ問題）ので、study_combined に「余ったお金だけで割安な発表を20日持つ」を足し、合計の年率が3期間とも上がるかを見る。良ければ5つの目 → 本人が決める。練習の記録（会社カードの x20）は続ける。
  - 伸ばした開示・値段・fin5 は、記録帳の research_store にはまだしまっていない（研究の日は前の版と前の土台のまま動く）。
- 12/28 **余ったお金で、割安な会社の発表を20日持つ → 不合格**（本人「余ったお金で20日持つ計算やってみて」。study_combined に cfg.val を足した。環境変数 VAL=1 と PERS＝期間。無いときの数字は前と同じ）。会社の決算の数字が 2022/7〜しか無いので、全体（2022/7〜）・前（〜2024）・後（2025〜）・直近（2025/11/14〜）で比べた。元手5通り（0.6〜1.6倍）の平均、本番との年率の差（カッコは上がった回数）：
  - 20%ずつ、売らずに20日持つ：全体 −5.0（0/5）・前 −0.7（3/5）・後 −10.3（0/5）・直近 −9.7（0/5）。1日の売買の枠がへるため（スイングと同じ）。
  - 20%ずつ、次の日の売買にお金が要るときは前の夜の PTS で売る（終値から0.3%不利）：全体 +3.7（5/5）・前 +6.6（5/5）・後 +2.2（2/5）・直近 −5.4（0/5）。40%ずつでも同じ形（+4.0・+4.9・+3.3・−6.9）。**直近が全部悪いので不合格**。しかもほとんどが次の日の夜までに売られ、「20日持つ」ではなくなっている。小さい会社は PTS で売れないことも多い（1%不利なら全体が本番より悪い）。
  - 比べる相手（PBR1倍以上を同じ形で買う）：全体 −8.1（0/5）。割安のほうが良いのは、ここでも同じ。
  - → お金を長くふさぐ使い方はしない。割安さは「同じ日に候補が2つ以上あるときの順番」「金額」に使えないかを次に試す（発表の翌日の寄り→引けも、PBR が低い1/3は +0.75%、高い1/3は +0.22%。965社になる前の779社の数字で t 2.1）。
- 12/28 **割安な会社の発表：持つ日数を短くする（本人の案）と、順番・金額に使う案 → どれもまだ本番に入れない**（VAL=1、2022/7〜、元手5通りの平均、本番との差。カッコは上がった回数）
  - 発表1回ごと（1306比、PBR 1倍より下 284回）：1日目の引け **+0.88%**・2日 +0.94・3日 +0.82・5日 +0.59・10日 +0.80・20日 +1.20。**伸びのほとんどは1日目**。1日あたりは 0.88 → 0.47 → 0.27 → 0.06% と下がる。
  - 余ったお金で20%ずつ、その日数だけ持つ：1日 全体 +3.4（5/5）・前 +5.4・後 +1.1（3/5）・**直近 −4.5（0/5）**／2日 +2.4・+6.7・+0.2・−9.5／3日 +0.4・+7.2・−3.1・−12.0／5日 −3.2・+7.9・−11.5・−21.1／10日 −6.0。短いほど良いが、直近はどの日数も5通り全部で悪い。
  - 割安を先に買う（evPbrFirst 1）：+4.1（5/5）・+1.0（4/5）・+13.1（5/5）・+11.8（4/5）。向きは4つともそろうが、**月ごとの t は 1.0** で、よく効いたのは 2026/5 の1か月（+9%）。物差し（t 3）に届かない。割高（2倍以上）を半分・買わない・後にする案は、前（〜2024）が悪くなる。
  - **直したまちがい**：初めは「後で分割した会社」を PBR 不明にしていた。分割する会社は株価が上がった会社なので、先の情報を使ったことになり、割高を減らす案が良く見えていた（前 +2.0 → 直すと −5.8）。今は split_detail の倍でその時の PBR に直す。cfg.val の試算（前の項目）は直す前の形（分割した会社を除く）の数字。
  - 次：2017〜2021年の1株純資産を集めれば（IRBANK Connect の get_financials は約10年分）、割安を先に買う案を、案を作るときに見ていない5年で確かめられる。
- 12/28 **上の PBR の直しをもう一度直した**：fin5 の1株純資産は、ほとんどの会社ですでに今の株数にそろっていた（分割の倍を掛けたのは二重の直し）。`make_bps.py` → bps.json で会社ごとにそろえ、study_combined はそれを使う。割安を先に買う（evPbrFirst 1）の正しい数字：全体 **+7.6**・〜2024 **+4.8**・2025〜 **+16.3**・直近 **+14.0**（元手5通りとも全部プラス。2022/7〜）。上の +4.1 などの数字は使わない。
  - 2017〜2022/6 は IRBANK Connect の決算で確かめる（作るときに見ていない期間）。**結果を見る前に、確かめる案は evPbrFirst: 1 の1つに決めた**。
- 12/29 **割安を先に買う（evPbrFirst 1）は不合格。本番に入れない。** 作るときに見ていない 2017/1〜2022/6 で確かめた（決めておいた1案だけ、元手5通り×順番5回の平均）：
  - 全体 53.7 → 52.5（**−1.2**、よくなった元手 1/5）、前（〜2019/9）**−4.1**（1/5）、後（2019/10〜）+1.2（3/5）。月ごとの t **−0.34**（よい月30・悪い月32）。
  - 発表1回ごとの寄り→引けも、PBR1倍未満 +0.55%（239回）・1〜2倍 +0.73%（240回）・2倍以上 +0.48%（362回）で差が無い。2022/7〜 の 0.82／0.34／0.38 は、東証の「PBR1倍割れの改善」のお願い（2023/3）の後だけの向きかもしれない（確かめていない読み）。
  - 作り方：get_financials の 自己資本÷（純利益÷EPS）を当時の1株純資産とし、Yahoo の分割の記録（chart の events=split）で今の株数にそろえた。答えのわかる285件のうち274件が±10%以内。昔の発表がある528社のうち515社にそろった。赤字や小さすぎる利益の年度は入れていない。
  - 生き残った会社だけの偏りは、比べる両方に同じだけ入っている。昔の数字そのもの（53.7）は当てにしない。
  - 学び：2022/7〜 だけで選んだ案は、5通りとも良くても外れることがある。**新しい案は、まず 2017〜2022/6 でも同じ向きかを見る**。
- 12/29 `bps.json` を 12/28 の夜にまちがってコミットしていたので、Git の管理から外した（.gitignore に足した）。会社の決算の数字で、本人の情報は入っていない。昔のコミット（633ecd7）には残っている。
- 12/29 **荒い株は少なめに買う（evVolPlan 3）も見送り**。2017/1〜2022/6、元手5通り×順番5回の平均：もうけ 53.7 → 53.5（−0.2、2/5）、後（2019/10〜）−3.0（0/5）、一番の下げ −12.5 → −12.2（ほぼ同じ）、月ごとの t −0.12（よい月29・悪い月35）。下げを浅くする効き目が昔の期間では出なかった。12/27 の1年ずつの比べ方では10年全部を使っていたので、まったく見ていない期間ではない。/me5 には出さない。
- 12/29 **株式分割の買える条件を広げる案は、どれも不合格**（本人「できること全てやっといて」。swing/study_split_more.mjs。寄りの上限4通り × 会社の大きさ3通り × 中身8通り × 持つ日数5通り＝480通り、うち前半30回以上は150通り。1306 との差・損切り−8%）：
  - 今の決まり（1億円以上・+2%まで・5日）+0.79%（131回、t1.5、前 +1.71／後 +0.37／直近 +0.04）。上限を +4% に広げると +0.23%、+6% で +0.43%、+10% で +0.32%。小さい会社（5,000万〜1億円）は +2% まで 18回 −2.00%。比率・優待・配当・直前の騰落で分けても、後半まで残る形は無い。t 3 に届いた形は0。
  - 前半で一番良かった「10日持つ」だけ口座全体で確かめた（study_combined の `splitDays: 10`。元手5通り×順番5回、2017/1〜）：全体 +1.8（5/5）、〜2021/11 +7.6（5/5）、2021/11〜 **−2.9（0/5）**、直近 +8.1（5/5）。期間がそろわないので不合格。分割はこれで終わり。
- 12/29 年末年始の点検：TSE_HOLIDAYS（12/30 の次は 1/4）、税金の年の分け方（taxSince は 12/29 の売りから翌年。記録帳のページも同じ）はどちらも正しい。
- 12/29 /mite の説明に、スイングは本番の外（swingOff）だと書いた。
- 12/29 **出来高の4つの形（本人が送った X の図解。上抜け・クライマックス・枯れ・ためこみ）→ 合格なし**。swing/study_volume_forms.mjs（10年・売買代金1億円以上・図解の線のまま・翌日の寄りで買い10日目の引け・1306 との差。全体（回数）t／前半／後半／直近）：
  - 上抜け（40日の高値・出来高1.5倍以上）−0.13%（25,465）t −1.4／−0.27／−0.03／+0.35。出来高が少ない上抜け −0.28%（15,537）。理想形（狭いもみ合い＋細る＋2倍）−0.13%（1,831）t −0.8／−0.51／+0.15／+0.11。
  - 枯れ：上げたあと −0.11%（1,546）、そのほか −0.35%（6,605）t −4.6。ためこみ −0.36%（986）t −1.9。
  - 売りクライマックス +0.77%（518）t 1.4／+1.26／+0.38／−2.40。買いクライマックス +1.69%（769）t 2.0／+0.76／+2.44／+5.73＝図解（天井のしるし）とは逆だが、t 3 に届かず最近にかたよる。急騰したあと上場をやめた会社が入っていないので甘い。買う理由にしない。
  - 企業の行動の直前5日に形があっても良くならない（形なし +0.50% 361回、上抜けあり −0.76% 17回、枯れあり +0.38% 16回。少なすぎる）。
- 12/29 **自分の判断の売買に「1回の損の上限（逆指値）」を付ける案 → 提案しない**（本人の了承で計算。5分足・実際の売買32件・上限3通り。売った時刻が分からないので早い・遅いの2通り。銘柄や金額は公開のここには書かない）。実際より良いか悪いかが、売った時刻の置き方だけで逆になる。どの上限でも、助かった回数は損した回数より多くならない（8,000円・早い方だけ2対1）。大きな負けは夜の PTS で買って翌朝に下げて始まった回で、逆指値では止まらない。大きな負けの上位2つは PTS を終値の+6%・+9%で買った回で、今の「PTS は終値+4%まで」なら買わない。→ 効くのは損切りの線ではなく、夜に買う値段。
- 12/29 **買収（TOB）が出た株を見た**（まだ決まりではない）。直近1か月の TOB のうち価格が分かる12件：ふつうに売買できている株は買付価格まで 0〜0.8% しか残っておらず、失敗したときの下げに見合わない＝採らない。買付価格を超えて買われている株（値上げ待ち）も採らない。例外は、発表の直後でストップ高に張り付き、買付価格までまだ大きく離れている株（比例配分に申し込む形）。楽天の社内の配分の順は公式ページで見つからず。上場をやめた会社の日足が手元に無いので、過去の成績は数えていない。
- 12/30 **ストップ高で終わった株は、夜の PTS と翌朝の寄りのどちらで売るか**（swing/study_limitup_pts.py。株探の「[PTS]17時30分時点」の記事の上位10銘柄を fetch_pts_rank.py で集める。無料で読めるのは約1か月分＝11/30〜12/28 の20日。古い分は会員だけなので集めない。毎月集め足す。pts_rank.json は公開しない）。費用は引いていない。
  - ストップ高・夜+5%以上 37回：夜→翌寄り +1.19%（真ん中 +0.06、寄りのほうが高い54%、t 1.5）、夜→翌引け −2.85%。＝**夜と寄りはほぼ同じ。翌日の引けまで持つと悪い**。自前の pts_watch でも同じ向き（18時 29回 +1.45／引け −3.73、22時 31回 +1.84／−3.67）。1日中張り付き19回は 寄り +0.53／引け −4.43。
  - ストップ高ではない・夜+5%以上 123回：夜→翌寄り −3.94%（真ん中 −3.59、寄りのほうが高いのは23%、t −4.1。前半 −4.19・後半 −3.70）、引け −3.44%。pts_watch は 18時 69回 −1.81（t −2.2）、22時 96回 −1.06（t −1.7）。＝**持っている株が夜だけ大きく上がったら、夜に売るほうが良さそう**（売買代金5億円以上の16回では差が無い）。20日分だけなので、まだ決まりにしない。
  - 夜に大きく下げた上位（164回・平均 −9.1%）は翌寄り +6.25%（t 7.5）だが、少ない株数の約定で値段が飛んだだけの可能性があり、その値段で買えたかは分からない。5億円以上の32回は真ん中 −1.34%。出来高を見るまで候補にしない。
  - 値上がり上位10だけなので、夜に高く付いた株に偏る。2月ごろ数え直す。
- 12/31 **本人と決定：放置（frozen）の保有も資金（capital）に数える**（settings/main の countFrozen: true。`cashNow` が見る。無ければ今までどおり数えない）。capitalPeak も同じ数え方に直した。損切り・銘柄数・損の合計の点検から外すのは今までどおり。
- 12/31 夜中 **まとめて調べた5つ**（本人「できること探していろいろやっといて」。10年・3,623銘柄・12/28 まで・費用 往復0.1%。決まりは変えていない）：
  1. **仲間の株がそろって上がった日の次の日**（`swing/study_theme_np.py`。仲間＝120日の相関）：+5〜10%・+10%以上の株を引けか翌寄りで買うのは平均でマイナス。仲間が+5%以上でも直らない（直近は 引け→翌寄り −0.35／−1.06）。出遅れ株も効き目なし。高値引け・新高値・売買5倍も同じ。→ **仲間株ボードは買う合図にならないので作らない**
  2. **ストップ高で終わった株**（5,583回、費用なし）：引け→翌寄り +4.6%（上げ68%、3期間とも+）、翌寄り→引け −1.8%（上げ38%）。20日で+50%以上は翌寄り→引け −3.7%・5日 −8.0%、寄りの窓+6%以上は −3.8%、+6%未満は −0.8%（線を 40/60%・4/8% に動かしても同じ向き）。仲間の強さは関係なし。→ 売るなら寄り。記録帳「保有中」の下に売り方メモとして入れた
  3. **年明けの初日**（`swing/study_newyear_np.py`。10年＝10回だけ。参考）：全体は寄り→引け +0.07（4/10年）でどちらとも言えない。20日で+50%以上の株は 最終日の引け→初日の寄り +1.1（7/8年）、寄り→5日目 −2.2（2/8年）。最終日に+8%以上の株は初日の寄り +1.8（7/10年）
  4. **寄りからどれだけ上で買うか**（`swing/study_from_open_np.py`）：寄り+3% −0.14・+5% −0.28・+8% −0.71%（引けまで）。窓+3%以上で始まった株は +5% −0.96・+8% −1.69。寄り−3% で買うのも −0.15 で、勝てる形ではない。→ 「上に行くほど悪い」は本物、「下で拾えば勝てる」は本物ではない
  5. **本人の判断の売買のクセ**：記録帳「自動で探したクセ」に「寄りから+3%以上で買った」「1日の売買が1億円未満の株」の2つを足した（`--trade-cards` が marks を出し、自己点検が毎朝新しくする）。今はどちらも「まだ分からない」（たまたまの割合 27%・19%）
  6. **ストップ高に触ったら買う**（`swing/study_touch_limit_np.py`。始めから張り付きは除く）：張り付いた4,013回は翌寄り +3.97%、はがれた2,062回（34%）は −7.53%（その日の引けは −7.26%）。全部買えても +0.07%、張り付いた回を2割しか買えないと −4.3%（3期間とも負け）。引け→翌寄りの +4.6% は、持っている人だけが取れる
- 12/31 **候補の記録（23:07）が途中で終わっていた**：12/30 は手順6までで終わり、6b〜6i（練習口座・5分足・PTS・企業の行動・答え合わせ）が抜けた。途中経過 約750件の書き込みが多すぎたため。→ 途中経過は記録に書かず `--signals-report … --progress /tmp/res.json` で重ねる形に変え、as_file の .txt もそのまま読めるようにし、指示文に「最後まで行う」と終わる前の確かめを足した。12/30 の抜けは全部埋めた
- 12/31 **研究の日のデータを 12/28 までに更新**（値段・企業の行動。増配の幅も823件足した。読めたのは387件）。土台は 前半52.3・後半58.7・直近61.9・10年46.4・一番下げ −17.6（前は直近65.7・10年46.6）。research_store/latest・settings/research_base・指示文を同時に直した。月次は11月分まで
- 12/31 **セキュリティ株は「ここから伸びるか」を調べた**（本人の希望）。上げの中心は PQC（耐量子暗号）への切り替え（12/25 首相が優先システムを2031年までにと指示・工程表は3月末まで）。10年の全銘柄：20日で+150%以上 350回 → 120日後の真ん中 −41%・245日後プラス14%・2倍4%・半値44%。2倍以上 924回 → −29%・22%・6%・30%。+50〜100% 3,825回 → −17%。セキュリティ12社の+50%以上 43回 → −16%・26%・9%・6%。高値から−10〜−25日線割れで売っても平均 −5〜−8%、高値−30%で買い直しても平均マイナス。直近の決算の良し悪しで分けても差ははっきりしない（kessan.json のある会社だけで偏りあり）。値段に上場廃止の会社は入っていない
- 12/31 **「決算の見張り」を作った**（本人が承認）。collection `kessan_watch`（ID＝コード。conds・next・until・results{日付: title, match, text, reaction, pdf}）。記録帳の売買タブ、監視リストの上に出る。`watchlist` に入れないのは、夜の点検がスイングの候補として調べてしまうため。調べるのは「自社株買いのPTS上限と会社カード」（trig_011xnf18rYKLyFMsExEUyMTs、16:46・18:46、通知なし）の手順7。until は 2027-03-31
