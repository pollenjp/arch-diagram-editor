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
- `layout` が `"lr"` または `"keep"` であり、`"keep"` 時に全座標が揃っていること
- `frame` の 4 値が数値で `w > 0`・`h > 0` であること
