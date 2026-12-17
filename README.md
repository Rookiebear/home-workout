# home-workout
家トレ記録アプリ（iPhone向けPWA）

可変式ダンベルとアジャスタブルベンチで行う「家トレ再開メニュー（ダンベル）」専用。Day A→B→C を週3日、1日ずつ空けて回し、記録から次回の重量と回数を提案する。データは端末内（IndexedDB）だけに保存し、JSONで書き出し・読み込みできる。

ジム用の [workout-app](https://github.com/Rookiebear/workout-app)（Phase 2 時点）をもとに、メニュー自動生成を外して固定メニューに作り替えた。

## できること

- **再開の段階**：1週目 全種目2セット・余力3〜4回、2週目 2セット・余力2〜3回、3週目以降 表のセット数・余力1〜3回。全セットで回数の上限に届いたら1段階上げる（1・2週目は据え置き）
- **24kg（いちばん重い段階）に届いたら**：回数を20〜30回へ伸ばし、3秒かけて下ろす方向に切り替える
- **ダンベルの段階**：設定で重さのリストを入力（初期値は2.5kg刻み＋24kg）。提案はその段階に丸め、ちょうどがなければ軽い方。「×2個」「×1個（片手）」「×1個（両手）」を区別して表示
- **A1/A2**：2種目を交互に記録し、休憩は1組ごと。左右別の種目は両側が終わってから休憩
- **痛み**：関節ごとに記録し、負担のかかる種目を軽くするか外す。腰が中程度以上ならルーマニアンデッドリフトを外す。セッション中の「痛む」からその場で外せる
- **ブランク復帰**：2週以上空いたら、1週目からやり直すか確認。各種目の最初の1回は空白に応じて重量を下げる
- **デロード提案**：6週ごと、または伸びなしの種目が3分の1を超えたら
- **持ち時間**：超える日は単関節種目のセット → 単関節種目 → 多関節種目のセットの順に削る
- **安全面の注意**：開始前と種目ごとに表示。ルーマニアンデッドリフトには腰痛の注意書き
- **フォーム**：各種目に MuscleWiki などの動画・解説へのリンク。動きの画像は free-exercise-db（パブリックドメイン）の開始・終了の2枚を交互に切り替えて見せる。自分で用意した GIF・動画を種目ごとに追加できる（端末内に保存、バックアップにも含む）

## 使い方（iPhone）

1. `https://rookiebear.github.io/home-workout/` を Safari で開く
2. 共有 → ホーム画面に追加
3. ダンベルの段階を確かめて「この段階で始める」。最初のトレーニングの日が1週目の初日になる

## 開発

```sh
npm install
npm run dev      # http://localhost:5173/home-workout/
npm test         # ロジックの単体テスト（Vitest）
npm run build    # 型チェック + 本番ビルド（dist/）
npm run preview  # ビルド結果を http://localhost:4173/home-workout/ で確認
node scripts/fetch-media.mjs   # 種目の画像を free-exercise-db から取り直す
```

ローカルが Node 16 でも動くよう、Vite 4 系と `workbox-build@7.0.0`（overrides）に固定している。CI は Node 20。

## 構成

| 場所 | 内容 |
| --- | --- |
| `src/config/program.ts` | ドキュメントのメニュー（種目・重量・回数・休憩・ポイント・リンク・安全面の注意） |
| `src/config/defaults.ts` | 段階・復帰・痛み・デロード・所要時間の数値 |
| `src/logic/` | 純粋関数。段階と重量提案（`progress.ts`）・痛み/復帰/デロード（`adjust.ts`）・持ち時間（`budget.ts`）・1日分の組み立てと A1/A2 の順番（`day.ts`） |
| `src/logic/logic.test.ts` | ロジックのテスト |
| `src/db/db.ts` | IndexedDB（Dexie）。settings / sessions / pains / media |
| `src/ui/` | Preact の画面（今日・記録・メニュー・履歴・設定） |
| `public/media/` | 種目の画像（free-exercise-db、`CREDITS.txt` に出典） |

## 公開（GitHub Pages）

`main` に push すると GitHub Actions がテスト・ビルドして Pages に公開する（`.github/workflows/deploy.yml`）。リポジトリの Settings → Pages で Source を「GitHub Actions」にしておく。
