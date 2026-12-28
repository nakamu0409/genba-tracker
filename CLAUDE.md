# genba-tracker

Nuxt のアプリに加えて、日本株の調査・売買の練習用の仕組み（株レンズ、定期実行、トレード記録帳）が入っている。

- 株に関する作業（`kabu-lens/`、`.claude/scripts/kabu-lens.mjs`、`.claude/commands/`、`stock-research/`、定期実行、トレード記録帳）を始める前に、[kabu-lens/HANDOFF.md](kabu-lens/HANDOFF.md) を読む。
- このリポジトリは公開されている。保有銘柄・株数・買値・資金の額・記録帳のURLをコミットしない。
- 株のテスト: `npx vitest run tests/stock`
- 株の作業では、常に「どうすればより稼げるか」を考える。HANDOFF の「より稼ぐための候補」を進め、新しい案は足していく（決まりを変えるのは本人）。
- 検証の数字を伝える前、記録帳を公開する前、決まりや指示文を変えた後は、[.claude/commands/tenken.md](.claude/commands/tenken.md) の点検を毎回通す（12/24 本人と決定）。
- 決まりを変える提案をする前と、本人が「5つの目で見て」と言ったときは、[.claude/commands/me5.md](.claude/commands/me5.md) の形で、見る資料がちがう別々のAIに見せる（12/24 本人と決定）。
