# 図の JSON 形式

English: [json-format.md](json-format.md)

見本ファイルは [`examples/`](../examples/) にあります。
- `ecommerce-layers.json` — EC プラットフォーム (13 ノード・4 グループ・21 エッジ・4 レイヤー)
- `webapp-layers.json` — 架空の Web アプリ (3 レイヤー付き)
- `webapp.json` — 架空の Web アプリ (基本、`layout: "lr"`)
- `webapp-before.json` / `webapp-after.json` — 変更前・変更後の組 (`layout: "keep"`)

```json
{
  "id": "example-webapp",
  "title": "架空の Web アプリ",
  "source": {
    "repo": "example/webapp",
    "commit": "0123abc",
    "files": ["docs/architecture.md", "compose.yaml"]
  },
  "layers": [
    { "id": "flow", "label": "データの流れ", "color": "#2563eb" }
  ],
  "groups": [
    { "id": "g-web", "label": "Web 層" },
    { "id": "g-data", "label": "データ" }
  ],
  "nodes": [
    { "id": "user", "label": "ブラウザ", "kind": "actor", "h": 44 },
    { "id": "api", "label": "api", "sub": "REST API", "kind": "service", "group": "g-web" },
    { "id": "db", "label": "database", "sub": "RDB", "kind": "db", "group": "g-data" }
  ],
  "edges": [
    ["user", "api", "HTTPS"],
    { "id": "e1", "from": "api", "to": "db", "label": "SQL", "layers": ["flow"] }
  ]
}
```

## トップレベルの欄

| 欄 | 要否 | 中身 |
| --- | --- | --- |
| `id` | 推奨 | ブラウザの `localStorage` 保存キー (`arch-diagram-editor:<id>`)。省略時は `title`、それも無ければ `default`。 |
| `title` | 推奨 | ページタイトル・ヘッダー・「変更点を出す」の見出しに表示。 |
| `source` | 任意 | 元の図の出どころ。文字列または `{ "repo", "commit", "files", "note" }`。 |
| `kinds` | 任意 | ノードの種類。指定すると既定の 8 種を丸ごと置き換える ([種類](#種類-kinds))。 |
| `layers` | 任意 | レイヤー定義の配列 `[{ "id", "label", "color"? }]` ([レイヤー](#レイヤー-layers))。 |
| `frame` | 任意 | 画像書き出し範囲 `{ "x", "y", "w", "h" }` (`w > 0`, `h > 0`) で、省略時は中身 (箱・グループ・関節) の外接矩形 + 余白 30px を、線のラベルが切れる所だけ広げたもの。 |
| `layout` | 任意 | `"lr"` (左→右の自動配置) または `"keep"` (指定座標のまま)。省略時は全要素に `x`/`y` があれば `"keep"`、無ければ `"lr"`。 |
| `groups` | 任意 | グループの配列 ([グループ](#グループ-groups))。 |
| `nodes` | **必須** | ノードの配列 ([ノード](#ノード-nodes))。 |
| `edges` | 任意 | エッジの配列 ([エッジ](#エッジ-edges))。 |

## グループ (`groups`)

| 欄 | 中身 |
| --- | --- |
| `id` | **必須。** 重複不可。 |
| `label` | 上部の帯に表示する名前。 |
| `x`, `y`, `w`, `h` | 座標とサイズ (`layout: "keep"` 時に必須)。 |
| `note` | メモ (変更点 Markdown に出力)。 |

## ノード (`nodes`)

| 欄 | 中身 |
| --- | --- |
| `id` | **必須。** 重複不可。エッジの `from` / `to` から参照する。 |
| `label` | 表示名 (省略時は `id`)。 |
| `sub` | 補足 (`\n` で複数行表示)。 |
| `kind` | `kinds` のキー (省略時は先頭の種類)。未定義の種類はエラー。 |
| `group` | `"lr"` 配置時の所属グループ `id`。配置後は中心座標から所属を判定する。 |
| `x`, `y` | 座標 (`layout: "keep"` 時に必須)。 |
| `w`, `h` | サイズ (既定 `170` × `60`)。 |
| `status` | 変更の印: `"keep"` (既定)・`"new"`・`"change"`・`"remove"`。 |
| `layers` | 所属レイヤー `id` の配列 (複数指定可)。省略または空配列は「共通」扱い。 |
| `note` | メモ (意図・理由など)。 |
| `detail` | 説明。箱を押したときに図の右の欄に開く ([説明](#説明-detail))。空または省略は説明なし。 |
| `detailFormat` | `detail` の出し方: `"text"` (既定) または `"html"`。 |

## エッジ (`edges`)

短縮配列 `[from, to, label?, dashed?]` またはオブジェクトで記述する。

```json
{
  "id": "e-flow-1",
  "from": "web",
  "to": "api",
  "label": "1. 投稿送信",
  "dashed": false,
  "status": "keep",
  "layers": ["flow"],
  "note": "",
  "pts": [{ "x": 360, "y": 140 }, { "x": 420, "y": 140 }]
}
```

- `from` / `to`: `nodes` に存在する `id` を指定。
- `id`: 省略時は `e<番号>`。変更点 Markdown の対応付けに使う。
- `label`: 線の横に出す字で、置き場所はエディタと画像の書き出しが箱・ほかのラベル・グループの題を避けて決める (置き場所は保存しない)。
- `dashed`: `true` で破線 (間接・任意の流れ)。
- `pts`: 中間の関節座標 `[{ "x", "y" }, ...]`。

## 説明 (`detail`)

箱には `detail` で長めの説明を持たせられる。テキスト (既定) か HTML で書く:

```json
"nodes": [
  { "id": "api", "label": "api", "kind": "service",
    "detail": "/v1/* を受け持つ。\n手順書: https://example.com/runbooks/api" },
  { "id": "db", "label": "database", "kind": "db", "detailFormat": "html",
    "detail": "<h3>表</h3><ul><li><code>orders</code></li><li><code>users</code></li></ul>" }
]
```

- **開き方と閉じ方**
  - 説明のある箱は、左上に 📄 の印が付く。
  - 印の付いた箱を (動かさずに) 押すと、図の右の欄に説明が開く。
  - ✕・`Esc`・図の空いた所を押す・ほかを選ぶと閉じる。
  - HTML の説明の中にフォーカスがあると `Esc` は枠の中に届くので、枠の外を押すか ✕ で閉じる。
  - 幅 760px 以下では、欄は列を足さずに図の上に重ねて開く。
  - 箱を選んだときの右の編集欄で説明 (形式と本文) を書け、**「説明の欄で見る」** で開ける。
- **`"text"`**
  - 文字のまま出す (改行と空白は残し、HTML としては読まない)。
  - `http://`・`https://` の URL は、新しいタブで開く (referrer を送らない) リンクにする。
- **`"html"`**
  - HTML は閉じた枠 (`<iframe sandbox srcdoc>`) の中だけに出し、エディタのページには入れない。
  - 枠の sandbox に許すのは、リンクが新しいタブを開くための `allow-popups` と `allow-popups-to-escape-sandbox` だけ: スクリプトも、エディタへの手出し (`allow-same-origin`) も、フォーム・ダイアログ・ダウンロードも、エディタの画面を移すことも無し。
  - 枠の頭に CSP を入れ、外から何も読ませない: `default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'`。
  - 枠に入れる前に、それでも外へつなぐ・枠から出る物を抜く (`<script>`・`<noscript>`・`<iframe>`・`<object>`・`<embed>`・`<link>`・`<meta>`・`<base>`・`<template>` などと、フォームの行き先)。
  - 見た目は `<style>` か `style` 属性で、画像は `data:` の URL か `<svg>` で書く。
- **`"html"` の中のリンク**
  - `http://`・`https://`・`mailto:` で始まる (絶対の) 行き先のリンクは、`"text"` と同じく、押すと新しいタブで開く。
  - 開いたタブは普通のページになり、referrer も、エディタや枠への手出しも渡さない (エディタがそのリンクに `target="_blank"` と `rel="noopener noreferrer"` を付ける)。
  - ほかの行き先 (相対パス・`#…`・`javascript:`・`data:` など) は外し、リンクは文字を残して、行き先はカーソルを合わせると出る。
  - リンクの文字と行き先は違うことがあるので、カーソルを合わせて、ブラウザが窓の下に出す行き先を確かめる。
  - どのページのリンクとも同じく、押した時点 (離す前) でブラウザが行き先へつなぎ始める (名前を引いて接続を張るが、要求は送らない) ことがあり、説明は枠いっぱいのリンクも作れる。
- **`"html"` の中のスクリプト**
  - 既定ではスクリプトを止めておく: 枠に `allow-scripts` は無く、`<script>` は枠に入れる前に抜く。
  - HTML にスクリプト (`<script>` か `on…` のイベント属性) があると、説明の欄の上に **「スクリプトを実行する」** のボタンと、動かすと残る危うさの短い文が出る。
  - ボタンを押すと、枠を `allow-scripts` 付きで作り直し、CSP に `script-src 'unsafe-inline'` を足して、inline のスクリプトとイベント属性を動かす。
  - ボタンは、ダブルクリックの 2 回目以降と、出た直後の押下を受け付けない (箱の置き場所は図が決めるので、1 回目の後にボタンが出る所へ箱を置かれうる)。
  - `allow-same-origin` は付けないので、動いたスクリプトもエディタ・図・このページの保存・ほかの箱には触れない。
  - 許可はこのブラウザ (`localStorage`) に、図の名前と説明の本文そのもの (SHA-256 のハッシュ) の組で覚える。
  - 図の名前は `id`、無ければ `title` で、JSON が決める (どちらも無い図は 1 つの名前を共有する)。
  - **「スクリプトを止める」** で許可を取り消す (同じ説明を開いているほかのタブでも止まる)。
  - 本文を変える (1 文字でも)・形式を変える・箱を消すと許可は消え、元に戻す (Ctrl+Z) でも戻らない。
  - 図の JSON では許可できない: `"allowScripts": true` のような欄は形式に無く、読むときに捨て、「JSON を出す」にも許可は入らない。
  - スクリプトを動かしている間も、説明そのものは CSP で外から何も読めず (`fetch`・`XMLHttpRequest`・WebSocket・画像・フォント・スクリプト・スタイルシート・worker・フォームの送信)、動くのは inline のスクリプトだけ (`src` も `eval` も無し)。
  - そのときも `<script src>`・import map・speculation rules・`<noscript>` は抜き、`javascript:` のリンクは動かず (sandbox の枠では無視される)、フォームは送られず、`alert()`・`confirm()`・`prompt()` も出ないので、ボタンのクリックと `input` のイベントで書く。
  - 許可はページの origin の保存に置くので、同じ origin のほかのページ (同じ GitHub Pages のほかの project や、Chromium なら `file://` で開いた手元のどのファイルも) は、保存した図と同じく許可も読み書きできる。
- **動いたスクリプトにまだできること** (Chromium で測った)
  - 枠の中の物と、開いたことを外へ送れる: 枠ごと別のアドレスへ移る (`location = …`) か、自分で作った `<link rel="preconnect">`・`<link rel="dns-prefetch">`・`<link rel="prerender">`・入れ子の枠・WebRTC から。
  - 枠に出す物を、持ち主がいつでも変えられるほかのサイトに置き換えられる (Chromium 系のブラウザは、枠の `csp` 属性でそのページにも同じ CSP を求め、従わなければ出さないが、ほかのブラウザは求めない)。
  - 枠の中に偽の画面 (ログインの欄など) を出せる。
  - 枠の中を押したときに新しいタブを開け、独自のスキームのアドレスでアプリを開こうともできる (たいていブラウザが先に聞く)。
  - 枠の中でコピーした中身を差し替え、枠に落としたファイルを読める。
  - スクリプトは、信頼できる説明でだけ動かす。
  - 「画像を出す」と「変更点を出す」ではスクリプトを動かさない (画像には説明を入れず、変更点は説明を変えたことだけを書く)。
- **書き出し**
  - 「JSON を出す」と「JSON を読む」は `detail` と `detailFormat` を残す (既定の `"text"` は省く)。
  - 「画像を出す」(SVG / PNG) には、説明も 📄 の印も入れない。
  - 「変更点を出す」は、説明を足した・消した・変えた (形式を変えた) ことだけを書き、本文は出さない。

## レイヤー (`layers`)

```json
"layers": [
  { "id": "auth", "label": "権限・認可", "color": "#9333ea" },
  { "id": "flow", "label": "データの流れ", "color": "#2563eb" }
]
```

- `id`: **必須。** 重複不可。ノード・エッジの `layers` と `--layers` から参照する。
- `label`: レイヤーバー・右パネル・変更点 Markdown の表示名。
- `color`: 任意の CSS 色。`keep` エッジの線・矢印とノード左下の色ドットに適用。

レイヤー絞り込み時、表示対象エッジの両端にある対象外ノードは **「端点」** として自動強調されるため、接続先を見失わずに読める。

## 種類 (`kinds`)

```json
"kinds": {
  "svc": { "name": "サービス", "color": "#e0eaff", "dark": "#1e3157" },
  "store": { "name": "保管", "color": "#fbf3dc", "dark": "#3f3418", "round": true }
}
```

`kinds` 省略時の既定 8 種: `actor`・`entry`・`service`・`job`・`db` (`round: true`)・`ai`・`unused`・`ext`。

## 書き出し枠 (`frame`) と位置揃え

変更前・変更後の図に同じ `frame` を設定すると、同じ座標の箱が SVG・PNG 書き出しでまったく同じ画素に重なる。

- PNG サイズは `round(w × 倍率)` × `round(h × 倍率)`。
- `scripts/export.sh --align before.json after.json` で全図の和集合となる `frame` を計算し、各 JSON に書き戻せる。

## バリデーション

埋め込み JSON・読み込み JSON とも、以下を検証する。
- オブジェクト形式であり、`nodes` 配列を持つこと
- `layers`・`groups`・`nodes`・`edges` それぞれで `id` が空でなく重複しないこと
- `kind`・`group`・`from`/`to`・`layers` の参照先がすべて定義済みであること
- レイヤーの `color` が安全な CSS 色であること
- ノードの `detail` が文字列で、`detailFormat` が `"text"` または `"html"` であること
- `layout` が `"lr"` または `"keep"` であり、`"keep"` 時に全座標が揃っていること
- `frame` の 4 値が数値で `w > 0`・`h > 0` であること
