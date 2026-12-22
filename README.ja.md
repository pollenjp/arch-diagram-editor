# pJPD (pollenJP Diagram)

English: [README.md](README.md)

**ライブデモ:** **[https://pollenjp.github.io/pjpd/](https://pollenjp.github.io/pjpd/)**

**pJPD**（*pollenJP Diagram*）は、回路基板風の直交自動配線とマルチレイヤー管理を備えた、外部依存ゼロ・1 ファイル構成のインタラクティブ構成図エディタです。Web アプリを開いて手元の `.json` を読み込むだけで（ファイル選択・ドラッグ＆ドロップ・貼り付け対応）、ブラウザ上でノード配置やレイヤーを対話的に編集し、変更点 Markdown・JSON・SVG・PNG を出力できます。

> **すべてブラウザ内で完結します。** 読み込んだ JSON や編集内容が外部サーバーへ送信されることは一切ありません。ページが外へつなぎに行くのは、public な GitHub の repo の図を開くときと、ページに入っていない見本を選んだときだけで、そのときもそのファイルを取ってくるだけです。エディタ右上の緑の **🔒 LOCAL ONLY** にカーソルを合わせる（フォーカスする・タップする）と、この説明が出ます。

![ブラウザ内で完結する構成図エディタ pJPD (pollenJP Diagram) の動作イメージ。手元の JSON から 4 レイヤー構成の EC プラットフォーム図を読み込み、回路基板風の直交自動配線で整えたあと、Order Flow レイヤーを単独表示して対象外ノードを薄くし、接続先の共通ノードに「端点」タグを自動強調して全体表示へ戻る流れ。](docs/images/readme-hero.ja.svg)

## 主な機能

- **1 ファイル完結・外部依存ゼロ** — エディタ本体は [`index.html`](index.html) 1 ファイルのみ（純 Vanilla HTML/CSS/JS）。GitHub Pages・ローカルの `file://`・JSON 埋め込み HTML のいずれでもそのまま動作します。
- **手元の JSON の読み込み・保存** — **「JSON を読む」**（ファイル選択・貼り付け・public な GitHub の repo のファイルの URL）またはキャンバスへの **ドラッグ＆ドロップ** で `.json` を読み込めます。「新しい図として開く」（メタ情報・カスタム `kinds`・差分基準も切替）と「現在の図を上書き」（元の図を維持・`Ctrl+Z` 可）を切り替え可能。**「JSON を出す」** からコピーまたは `.json` 保存できます。出す JSON の先頭には、このエディタの名前・repo・license（[`editor`](docs/json-format.ja.md#エディタ-editor)）が入ります。
- **自動配置** — 図の JSON は座標を全部省き、並べ方を選べます。グループを左から右へ列にする（`"lr"`）、グループを上から下へ行にする（`"tb"`）、線を根から下へたどって木にする（`"tree"`。ネットワーク・組織図・呼び出しの木向けで、グループは 1 つの塊のまま）の 3 つです。エディタの **「左→右に並べ直す」**・**「上→下に並べ直す」**・**「木の形に並べ直す」** も同じに並べ、`"tb"` と `"tree"` では自動配線が線を箱の下から出して上へ入れます。詳しくは「[自動配置](docs/json-format.ja.md#自動配置-layout)」。
- **回路基板 (PCB) 風の直交自動配線** — **「配線を整える」**（および **「自動配線」** トグル）で、ノード辺へのピン分散・障害物回避の直交グリッド A* 探索・平行バス分離を自動実行し、箱を貫通しない読みやすい配線に整えます。線の終わりには矢印の三角より長い直線（26px。少なくとも 20px、前に箱があれば空いている分）を残し、矢印だと分かる形にします。
- **箱に重ならない線のラベル** — ラベルは描く字体で幅を測り、線の横に置きます。横の区間なら上か下、縦の区間なら右か左（線と矢じりを隠さない）に、箱・ほかのラベル・グループの題を避けて置きます。自動配線の後もラベルが箱に重なる線は、箱の上・下・横を回る経路を探し直し、ラベルの入るまっすぐな区間を作ります。
- **マルチレイヤー管理** — 権限・データの流れ・API 呼び出し・監視など複数の観点でノードやエッジを色分け管理できます。単独表示・重ね表示・共通要素の切替・「薄く表示 / 完全に隠す」に対応し、表示中エッジの接続先ノードは **「端点」** として自動強調されます。
- **レイヤーごとの配置** — 観点の違うレイヤーを 1 つの図に重ねても、レイヤーを 1 つだけ選んだときは、そのレイヤーの配置（`layerPos`）で描きます。そこで動かした箱・グループ・線の関節はそのレイヤーだけに残り、ほかの見え方は全体の配置のままです。「完全に隠す」で隠した箱は画像の範囲を広げず、レイヤーを 1 つだけ選んでいればグループの枠も見えている箱に合わせて縮みます。詳しくは「[レイヤーごとの配置](docs/json-format.ja.md#レイヤーごとの配置-layerpos)」。
- **手順で 1 つずつ辿る** — 図に `steps`（手順ごとの題・本文と、その手順で扱う箱と線）を持たせると、読む順に沿って図を辿れます。手順のバー（◀ ▶・つまみ・`←` `→` キー）で送ると、今の手順の箱と線に蛍光ペンの印が付いてほかは薄くなり、積み上げ（前の手順も見えたまま）か今だけかを切り替えられます。手順の本文は図の横に出ます。手順はレイヤーの上で動き、URL の `#step=N` でその手順を開いた状態で開けます。詳しくは「[手順](docs/json-format.ja.md#手順-steps)」。
- **箱と線の説明（テキスト・HTML・コード）** — `detail` で箱と線に長めの説明を持たせられます。説明のある箱と線には 📄 の印が付き、押すと図の右の欄に説明が開きます（✕・`Esc`・図の空いた所を押すと閉じます）。テキストは文字のまま出し（URL は新しいタブで開くリンクにします）、コード（`"detailFormat": "code"`）は等幅で出し、IAM のポリシーのような JSON は字下げして色分けし、`Allow` と `Deny` を目立たせます。HTML は外への通信を止めた閉じた枠（sandbox の iframe）の中だけに出します。HTML の中のリンクは新しいタブで開き、スクリプトは見る人が欄の上の **「スクリプトを実行する」** を押したときだけ動きます（その図のその本文に限って、このブラウザに覚えます）。詳しくは「[説明](docs/json-format.ja.md#説明-detail)」。
- **畳める右の欄** — 説明の欄と編集の欄は、それぞれ左の端に三角の入った半丸のつまみを持ちます。▶ で欄を畳んで図を広げ、◀ で出します。畳んだ欄は、説明のある箱か線を押す（説明の欄）・何かを選ぶ（編集の欄）と自分で出てきます。つまみの下の鍵（lock。説明の欄は欄の頭にもあります）を掛けると畳んだままになり、説明や選んだ物が待っている間はつまみに点が付き、つまみを押すと出ます。手順の本文は説明の欄と一緒に畳みます。欄ごとの畳んだ状態と lock はこのブラウザに覚え、図の JSON には入れません。狭い画面では、つまみは編集の欄の上に横に並び、下向き・上向きになります。
- **線の種類・札・アイコン** — `edgeKinds` で線に色・線種・太さ・両端の印（✕・開いた矢じり・丸・両側の矢印など）を持たせ、アクセスの許可と拒否・信頼（AssumeRole）・ポリシーの付与を 1 枚の図で描き分けられます。線の種類は横の欄でも選べます。`badges` で箱に色つきの小さな札（暗号化・公開・MFA など）を付け、`icon` で SVG のマークアップか `data:` の URI の絵を箱の左に出せます（絵は画像としてだけ描き、外から何も読みません）。詳しくは「[線の種類](docs/json-format.ja.md#線の種類-edgekinds)」「[札](docs/json-format.ja.md#札-badges)」「[アイコン](docs/json-format.ja.md#アイコンと公式アイコンパック-icon-iconkey)」。
- **公式アイコンパックのローカル読込（`iconKey`・`.zip` / `.svg`）** — 箱・`kinds`・`groupKinds` に任意の識別キー `iconKey`（`"gcp/cloud-run"`・`"aws/ec2"`・`"azure/aks"`・`"k8s/ing"` など）を付けられます。手元にダウンロードした各ベンダーの公式アイコンパック（`.zip` または `.svg`。複数追加マージ・画面へのドラッグ＆ドロップ対応）をツールバーの **「アイコンパック」** から読み込むと、**ブラウザ内だけで展開**して `iconKey` に自動適用します（外部通信ゼロ。IndexedDB が使える環境ではこのブラウザ内に保持）。Google Cloud（Core > Category > Legacy の優先順で統合）・AWS・Azure・Kubernetes（unlabeled 優先）に対応し、未読込時は図に内蔵された自作の MIT SVG（`icon`）へそのままフォールバックします。**「画像を出す」** は適用中の公式アイコン付きで描き、**「JSON を出す」** は意図しない他社アイコンの再配布を防ぐため既定では `iconKey` と元の自作 `icon` のみを書き出します（手元共有・オフライン保存用に `data:image/svg+xml;base64,…` で埋め込む任意チェックボックス付き）。詳しくは「[アイコンと公式アイコンパック](docs/json-format.ja.md#アイコンと公式アイコンパック-icon-iconkey)」。
- **入れ子のグループと境界の種類** — グループの中にグループを置けます（`parent` は自動配置に置き場所を伝え、画面ではほかの枠に丸ごと入ったグループがその中にあります）。アカウントの中にリージョン、リージョンの中に VPC、VPC の中に AZ とサブネットを描けます。グループを動かすと中のグループも動き、**G** は一番内のグループの中に囲み、「変更点を出す」は置き場所を `アカウント › リージョン › VPC` で書きます。`groupKinds` でグループの枠に色・塗り・線種と左上のアイコンを持たせられます。詳しくは「[入れ子のグループ](docs/json-format.ja.md#入れ子のグループ)」「[境界の種類](docs/json-format.ja.md#境界の種類-groupkinds)」。
- **凡例** — 図が使う境界・箱・線の種類、色のあるレイヤー、変更の印を並べた凡例を、キャンバスの右下に出し（ツールバーの **「凡例」** で出し入れ）、書き出す画像の下にも足せます（`--legend`）。線の種類か境界の種類を使う図では既定で出し、`"legend"` があればそれに従います。ほかの図の見た目と書き出しは前と同じです。詳しくは「[凡例](docs/json-format.ja.md#凡例-legend)」。
- **直感的な編集操作** — ノード移動（5px スナップ）・グループ移動（帯のドラッグで中の箱ごと移動）・範囲選択・`Shift`+クリック複数選択・線の接続（`E`）・グループ作成/囲み（`G`）・線端の付け替え・ダブルクリックでの関節追加/削除・複製（`Ctrl+D`）・元に戻す（`Ctrl+Z`）に対応。
- **変更点 Markdown & SVG / PNG 書き出し** — 元の図との差分を会話に貼れる Markdown で出力する **「変更点を出す」**、白背景のクリーンな SVG/PNG を保存する **「画像を出す」**（同一 `frame` での before/after 画素一致対応）を備えています。
- **日英切替対応 (UI・見本とも EN / JA)** — `?lang=ja|en`・保存済み設定・ブラウザ言語から自動判定し、画面右上の **LANG** メニュー（`LANG: JA ▾`）からいつでも切り替えられます。未編集の見本を表示している間は `JA ⇄ EN` の切り替えに合わせて見本の図も同じ言語版へ自動で切り替わります（1 つでも編集した後や手元の JSON を開いているときは編集内容を壊さず UI だけを切り替えます）。`go tool export --compare` が書き出す見比べ用の `compare.html` にも同じメニューがあります。
- **ライト / ダークテーマ切替** — 既定は OS の設定に追従（**システム**）し、**LANG** の隣のテーマメニュー（または `?theme=system|light|dark`）からいつでも **ライト** / **ダーク** へ切り替えられます。選択は `localStorage` で `compare.html` と共有され、SVG/PNG 書き出し画像は常に白背景のライト配色を保ちます。
- **1 行に収まるツールバー** — ツールバーは折り返しません。入りきらないボタンは右端の **▾** の先にあり、押すと下の行に全部並びます（広げたかどうかはこのブラウザに残ります）。
- **URL で図を渡して開く** — 図の JSON を持つ script や道具（図の JSON を書いたコーディングエージェントなど）は、URL の fragment（`#load=…`）に図を入れて、読み込んだ状態のエディタを開けます。手元のファイルを指す口（`#file=…`）と、public な GitHub の repo のファイルを指す口（`#gh=…`）もあります。fragment はブラウザの外へ出ません。詳しくは「[URL で図を渡して開く](#url-で図を渡して開く)」と「[public な GitHub の repo の図を開く](#public-な-github-の-repo-の図を開く)」。
- **見本ギャラリー** — ヘッダーの **「見本を選ぶ…」** から、[`examples/`](examples/) の全 12 種類の見本図（英語版 `examples/<id>.json` と日本語版 `examples/<id>.ja.json` の計 24 ファイル。既定は 9 ノード・3 グループ・11 エッジの基本の Web アプリ）を切り替えられます。**「Web アプリ (手順つき)」** は写真を 1 枚上げる流れを 6 つの手順で辿る見本、**「Web アプリ (レイヤーごとの配置)」** はレイヤー「非同期の処理」だけを選ぶとそのレイヤーの配置に並び替わる見本、**「拠点のネットワーク (木の形)」** はネットワークを木の形に並べた見本で、2D 密集配置のクラウド・コンテナ構成図（**Google Cloud の Vaultwarden 構成**・**Google Cloud の Matrix チャット基盤**・**Kubernetes アプリ基盤**）では入れ子の境界・月額試算・マニフェスト例とともに `iconKey` による公式アイコンパック差し替えを試せます。ページには既定の見本が日英とも入っていて、ほかは選んだときに UI の言語に合わせて GitHub から読みます（「[見本](#見本)」）。
- **ローカルデスクトップアプリ (任意・Windows / Tauri v2)** — [`app/`](app/) をビルドすると、Windows エクスプローラーから `.pjpdjson`（および pJPD の `.json`）をダブルクリックで直接開き、そのまま上書き保存（`Ctrl+S` / `Ctrl+Shift+S`、1 ファイル = 1 ウィンドウ）できます。見本はインストール先の日英 `examples/*.pjpdjson` からオフラインで読取専用ロードされます。詳しくは「[デスクトップアプリ (Windows / Tauri v2)](#デスクトップアプリ-windows--tauri-v2)」。

## 使い方

### ブラウザですぐ使う (推奨)

1. **[https://pollenjp.github.io/pjpd/](https://pollenjp.github.io/pjpd/)** を開きます（ローカルに clone した `index.html` を直接開いても動作します）。
2. **「JSON を読む」** を押すか、手元の `.json` ファイルを画面へドラッグ＆ドロップします（ボタンが見当たらないときは、ツールバー右端の **▾** で全部のボタンを表示できます）。
3. キャンバス上で対話的に編集します:
   - 箱やグループの帯をドラッグして移動。空いた所のダブルクリックでノードを追加。
   - **「配線を整える」** で線を直交配線に整列。
   - レイヤーバーのチップをクリックして観点を絞り込み（ダブルクリック / `Alt`+クリックで単独表示）。
   - 📄 の付いた箱を押して説明を読む。説明は箱を選んだときの右の編集欄で書ける。
   - 説明の欄・編集の欄は、境の半丸のつまみ（▶ / ◀）で畳める。lock を掛けると、箱を押して回っても畳んだまま。
   - 手順のある図では、`→`（か手順のバー）で 1 つずつ辿る。
4. **「JSON を出す」**（コピー / `.json` 保存）、**「変更点を出す」**（Markdown）、**「画像を出す」**（SVG / PNG）で成果物を出力します。

### クエリパラメータ

- `?lang=ja` / `?lang=en` — 初期表示の UI 言語を指定します。
- `?theme=system` / `?theme=light` / `?theme=dark` — 初期表示のカラーテーマを指定します（既定: `system`）。

### URL で図を渡して開く

図の JSON を持つ script や道具（図の JSON を書いたばかりのコーディングエージェントなど）は、その図を読み込んだ状態のエディタを開けます。図は URL の fragment（`#` の後ろ）に入れます。ブラウザは fragment をサーバーへ送らないので、図は手元から出ません。

| fragment | すること |
| --- | --- |
| `#load=<payload>` | `<payload>` の図を開きます。`<payload>` は UTF-8 の JSON を gzip し、base64url（RFC 4648 §5。`+` と `/` の代わりに `-` と `_`、`=` の詰め物なし）にしたものです。gzip しない JSON をそのまま base64url にしたものも読めます（手で試すとき用）。 |
| `#file=<path>` | URL に入りきらない大きな図のための保険です。`<path>` は手元の `.json` ファイルの絶対パスを `encodeURIComponent` したものです。Web ページはパスから手元のファイルを読めないので、エディタは帯 **「このファイルを読む: `<path>`」** を出します。**「パスを写してファイルを選ぶ」** を押すと、パスがクリップボードに写り、ファイル選択が開きます。ファイル選択にパスを貼り、`Enter` を押してください。帯には OS ごとのキーが出ます。Windows では `Alt+N` で **「ファイル名」** の欄に移り、`Ctrl+V` と `Enter` を押します（ファイル選択は、`Ctrl+V` の効かないフォルダの一覧に focus がある状態で開くことがあります）。macOS では `⌘⇧G` で場所の欄を開き、`⌘V` と `Return` を押します。Linux（GTK のファイル選択）では `Ctrl+L` で場所の欄を開き、`Ctrl+V` と `Enter` を押します。Windows のキーは Edge で確かめました。macOS と Linux のキーはそれぞれのファイル選択の一般の手で、まだ確かめていません。そのため帯には、うまくいかなければフォルダを辿るようにも書いています。選んだファイルの名前が URL のパスの名前と違えば帯で知らせますが、読み込みは止めません。 |
| `#gh=<owner>/<repo>/<ref>/<path>` | **public** な GitHub の repo の `.json` を開きます（github.com か raw.githubusercontent.com の URL も可）。ほかと違い、ページが GitHub からそのファイルを取ってきます。詳しくは「[public な GitHub の repo の図を開く](#public-な-github-の-repo-の図を開く)」。 |
| `#step=<N>` | [手順](docs/json-format.ja.md#手順-steps)のある図を、手順 `N` を開いた状態で開きます。`1` が最初の手順、`0` が全体で、手順のバーと同じ番号です。単独なら今開いている図に効き、`#load=`・`#file=`・`#gh=` の後ろに `&` でつなぐと、そこで渡した図に効きます（`#file=` ならファイルを選んだ後）。その図の手順に無い番号なら、位置は変えずにエラーを出します。 |

```text
https://pollenjp.github.io/pjpd/?lang=ja#load=<payload>
https://pollenjp.github.io/pjpd/?lang=ja#file=<encodeURIComponent した絶対パス>
https://pollenjp.github.io/pjpd/?lang=ja#gh=<owner>/<repo>/<ref>/<path>
https://pollenjp.github.io/pjpd/?lang=ja#load=<payload>&step=2
```

振る舞い:

- 図は **「JSON を読む」** の「新しい図として開く」と同じに開きます（メタ情報・カスタム `kinds`・差分の基準も切り替わります）。
- 読んだら（失敗しても）`history.replaceState` でアドレス欄から fragment（`#step=` も）を消します。再読み込みで同じ図を読み直しません。`?lang=` は残ります。
- このブラウザに同じ `id` の図の編集が残っていて、受け取った図と違うときは、黙って捨てません。その編集を出したまま帯で **「受け取った図で開く」**（`Ctrl+Z` で戻せます）か **「前の編集を続ける」** かを選ばせます。どちらでも **「変更点を出す」** は受け取った図と比べます。
- `&step=N` は、その選択を待ちます。**「受け取った図で開く」** なら受け取った図を手順 N で開き、**「前の編集を続ける」** なら前の編集にその手順があるときだけ手順 N へ移ります。組み直した HTML を保存した編集の上で `#step=N` 付きで開いたときも同じです（**「新しい元の図から始め直す」**）。
- 壊れた payload・誤った JSON は **「JSON を読む」** と同じ誤りの一覧で出し、今の図はそのまま残ります。
- 誤りはページの中の知らせに出ます。文は選んで写せ、**「コピー」** で知らせの文の全体をクリップボードに入れます (ブラウザが断ったときは文を選んだ状態にするので `Ctrl+C` で写せます)。**「閉じる」** か `Esc` で閉じます。
- `?lang=` が無ければ、言語はいつもどおり（保存した設定、次にブラウザの言語）で決まります。開いているタブの fragment だけを替えても、新しい図を読みます。
- 手元の写しでも同じに動きます。`file://` で開いた `index.html` と、`go tool build` で組んだ HTML（そのタブでは受け取った図が埋め込みの図に代わります。fragment なしで開き直すと埋め込みの図に戻ります）。

`#load=` の URL を作る:

```sh
# Linux (GNU coreutils)
payload=$(gzip -c diagram.json | basenc --base64url -w0 | tr -d =)
xdg-open "https://pollenjp.github.io/pjpd/?lang=ja#load=${payload}"

# macOS (basenc が無い)
payload=$(gzip -c diagram.json | base64 | tr '+/' '-_' | tr -d '=\n')
open "https://pollenjp.github.io/pjpd/?lang=ja#load=${payload}"
```

```powershell
# Windows (PowerShell 5.1 / 7)
$bytes = [IO.File]::ReadAllBytes((Resolve-Path 'diagram.json'))
$ms = [IO.MemoryStream]::new()
$gz = [IO.Compression.GZipStream]::new($ms, [IO.Compression.CompressionMode]::Compress)
$gz.Write($bytes, 0, $bytes.Length); $gz.Dispose()
$payload = [Convert]::ToBase64String($ms.ToArray()).TrimEnd('=').Replace('+', '-').Replace('/', '_')
Start-Process "https://pollenjp.github.io/pjpd/?lang=ja#load=$payload"
```

`#file=` の URL を作る:

```sh
path=$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$PWD/diagram.json")
xdg-open "https://pollenjp.github.io/pjpd/?lang=ja#file=${path}"
```

```powershell
$path = [Uri]::EscapeDataString((Resolve-Path 'diagram.json').Path)
Start-Process "https://pollenjp.github.io/pjpd/?lang=ja#file=$path"
```

ブラウザは長い URL を受けます（Chrome と Edge は 2 MB まで）が、URL をブラウザへ渡すコマンドや OS の API がずっと短く切ることがあります。`#load=` の URL で図が開かなければ `#file=` を使ってください。

> **`#load=` の URL は図そのものです。** URL を人に渡すと図の中身も全部渡り、URL を記録した所（ブラウザの履歴・shell の履歴・チャットのログ）にも残りえます。`#file=` の URL に入るのはパスだけですが、ユーザー名やフォルダ名が分かることはあります。

### public な GitHub の repo の図を開く

**public** な GitHub の repo に置いた図の JSON は、手元に落とさずに URL で開けます。

- エディタから: **「JSON を読む」** → **「GitHub の URL」** に URL を貼る → **「GitHub から開く」**（か `Enter`）。
- リンクから: `#gh=<owner>/<repo>/<ref>/<path>`（上の表）。図を置いた repo の README などに貼れます。

受ける URL:

| 形 | 例 |
| --- | --- |
| `https://github.com/<owner>/<repo>/blob/<ref>/<path>`（GitHub のファイルのページ。`/raw/` も可） | `https://github.com/example/diagrams/blob/main/docs/system.json` |
| `https://raw.githubusercontent.com/<owner>/<repo>/<ref>/<path>` | `https://raw.githubusercontent.com/example/diagrams/main/docs/system.json` |
| `<owner>/<repo>/<ref>/<path>`（`#gh=` だけ） | `example/diagrams/main/docs/system.json` |

```text
https://pollenjp.github.io/pjpd/?lang=ja#gh=example/diagrams/main/docs/system.json
https://pollenjp.github.io/pjpd/?lang=ja#gh=example/diagrams/main/docs/system.json&step=2
https://pollenjp.github.io/pjpd/?lang=ja#gh=https://github.com/example/diagrams/blob/main/docs/system.json
```

- `<ref>` は branch・tag・commit の SHA で、GitHub の URL と同じ位置に置きます。`HEAD` は既定の branch です。`/` を含む branch 名（`feature/new-flow`）もそのまま使えます。写した URL の末尾の `?plain=1`・`#L10` は無視します。`#gh=` には URL 全体を `encodeURIComponent` したものも置けます。短い形では、空白などの文字は `%20` のように書きます。
- 読めるのは **public** な repo だけです。エディタは token を送らず、GitHub へのログインも持ちません（OAuth も personal access token も扱いません）。GitHub は private な repo のファイルにも、無いファイルと同じく 404 を返すので、誤りの文は「読めるのは public な repo のファイルだけ」と書き、repo・branch・パスの綴りも確かめるよう促します。
- 開いた図は `#load=` と同じに扱います。新しい図として開き、同じ `id` の編集が残っていれば帯で選ばせ、`&step=N` も効き、誤りも同じ知らせに出ます。
- **ページが外へつなぎに行くとき。** `#gh=` か **「GitHub から開く」** のとき（と、ページに入っていない見本を選んだとき。「[見本](#見本)」）だけ、ページが `raw.githubusercontent.com` からその 1 つのファイルを取ってきます（cookie も referrer も送りません）。図のデータは送りません。取りに行く先は owner・repo・ref・パスから組み立てるので、ほかの URL は取りに行く前に断ります。その URL を開くかボタンを押すまでは何も取りに行きません。push して数分のうちは、GitHub が前の版を返すことがあります（GitHub 側のキャッシュ）。

### 見本

**「見本を選ぶ…」** は [`examples/`](examples/) の全 12 種類の見本図（英語版 `examples/<id>.json`・日本語版 `examples/<id>.ja.json`）を開きます。ページには最初の **「Web アプリ (基本)」**（`examples/webapp.json` と `examples/webapp.ja.json`）が日英とも入っており、初回アクセス時は通信ゼロで UI の言語に合わせた方をすぐ表示します。ほかの見本は、選んだとき（または未編集の見本の表示中に `JA ⇄ EN` を切り替えたとき）に UI の言語に合わせてこの repo の GitHub から、`#gh=` と同じ道で読みます。

| ページ | ほかの見本を読む所 |
| --- | --- |
| [GitHub Pages](https://pollenjp.github.io/pjpd/) | `https://raw.githubusercontent.com/pollenjp/pjpd/<commit>/examples/<id>[.ja].json`。commit はそのページを出した commit なので、一覧とファイルが食い違わない |
| clone した `index.html` をファイルとして開いたとき（`file://`） | 同じアドレスの `main` |
| `go tool build` で組んだ HTML | どこにも取りに行かない。`examples/*.json`（日英 24 ファイルすべて）を持っているので、ネットにつながらなくても選択と言語追従が動く |

- **未編集の見本** を表示している間に **LANG**（`JA ⇄ EN`）を切り替えると、選択中のレイヤーや手順の位置を保ったまま同じ見本の切替先言語版へ自動で差し替わります。図を 1 つでも編集した後や手元の JSON を開いているときは、編集内容を壊さないよう UI の文言だけを切り替えます。
- 見本を取ってくる間は、選ぶ欄が止まって **「見本を読み込み中…」** と出ます。届くまで、画面の図はそのままです。
- 一度読んだ言語の見本は、ページを読み込み直すまで、ネットにつながずに開けます。
- ネットにつながらない（GitHub に届かない）ときは、ドロップダウンから選んだ場合は誤りを出し、言語切替の自動追従では誤りを出さずに今の図をそのまま保ちます。
- 見本を選んでも、手元の図は何も送りません。public なファイルを 1 つ、cookie も referrer も付けずに取ってくるだけです。

**「拠点のネットワーク (木の形)」**（[`examples/network-site.ja.json`](examples/network-site.ja.json) / 英語 [`examples/network-site.json`](examples/network-site.json)）は、左→右の並べ方が合わない図の例です。インターネットからゲートウェイ・スイッチを通って、仮想化のホストと VM・作業端末・家電までの配線を木の形（`"layout": "tree"`）に並べ、VLAN をグループで、物理の配線と VPN で届く先をレイヤーで分けています。[GitHub Pages で開く](https://pollenjp.github.io/pjpd/?lang=ja#gh=pollenjp/pjpd/main/examples/network-site.ja.json)。

**「AWS アカウントと IAM の権限 (入れ子の境界)」**（[`examples/aws-iam.ja.json`](examples/aws-iam.ja.json) / 英語 [`examples/aws-iam.json`](examples/aws-iam.json)）は、架空の AWS アカウント（AWS の文書の例のアカウント `111122223333`）の図です。アカウント › リージョン › VPC › AZ › サブネットを種類のある入れ子のグループで描き（`parent` だけで並べています）、IAM の信頼（AssumeRole）・許可・拒否を線の種類とレイヤーで分け、信頼ポリシー・アイデンティティベースのポリシー・バケットポリシーをコードの説明に持たせています。手順では、リクエストから AssumeRole を経て S3 を読むまでと、開発者が VPC エンドポイントの外からバケットを読めないわけを辿れます。アイコンは自作の簡単な図形です（ベンダーのアイコンは入れていません）。[GitHub Pages で開く](https://pollenjp.github.io/pjpd/?lang=ja#gh=pollenjp/pjpd/main/examples/aws-iam.ja.json)。

**「Google Cloud の Vaultwarden 構成と月額試算」**（[`examples/gcp-vaultwarden.ja.json`](examples/gcp-vaultwarden.ja.json) / 英語 [`examples/gcp-vaultwarden.json`](examples/gcp-vaultwarden.json)）と **「Google Cloud の Matrix チャット基盤と月額試算」**（[`examples/matrix-gcp.ja.json`](examples/matrix-gcp.ja.json) / 英語 [`examples/matrix-gcp.json`](examples/matrix-gcp.json)）は、上下・左右の空間を活かした 2D 密集配置（約 16:9）で描いた架空のセルフホスト構成図です。プロジェクト › リージョン › VPC › サブネットの入れ子境界、サービスごとの月額コスト札と内訳表（HTML の説明）、レイヤー絞り込みと手順を備えています。既定では自作の MIT SVG アイコンを表示しつつ `gcp/*` の `iconKey` を持っており、手元の Google Cloud 公式アイコン ZIP を **「アイコンパック」** から読み込むと公式アイコンへ切り替わります。[Vaultwarden を GitHub Pages で開く](https://pollenjp.github.io/pjpd/?lang=ja#gh=pollenjp/pjpd/main/examples/gcp-vaultwarden.ja.json) ・ [Matrix を GitHub Pages で開く](https://pollenjp.github.io/pjpd/?lang=ja#gh=pollenjp/pjpd/main/examples/matrix-gcp.ja.json)。

**「Kubernetes アプリ基盤 (RBAC・NetworkPolicy)」**（[`examples/k8s-platform.ja.json`](examples/k8s-platform.ja.json) / 英語 [`examples/k8s-platform.json`](examples/k8s-platform.json)）は、長い横断配線を抑えた 2D 密集配置の架空の Kubernetes クラスタ構成図（`Cluster › Namespace / Control Plane`）です。Ingress、ステートレス API Deployment + HPA、Valkey キューを介した非同期 Worker と日次 CronJob、PostgreSQL StatefulSet + PVC、専用 ServiceAccount と最小権限 Role/RoleBinding、Default-Deny NetworkPolicy、GitOps OIDC 同期と監視基盤を含み、箱の説明（`code`）で YAML マニフェスト例を、**「アイコンパック」** で Kubernetes 公式アイコン（`k8s/*`）への自動差し替えを確かめられます。[GitHub Pages で開く](https://pollenjp.github.io/pjpd/?lang=ja#gh=pollenjp/pjpd/main/examples/k8s-platform.ja.json)。

## 図の JSON 形式

詳しいスキーマとバリデーション規約は [docs/json-format.ja.md](docs/json-format.ja.md)、具体例は [`examples/`](examples/) を参照してください。

最小例:

```json
{
  "editor": {
    "name": "pJPD",
    "url": "https://github.com/pollenjp/pjpd",
    "license": "MIT"
  },
  "id": "my-service",
  "title": "サンプル Web サービス",
  "layers": [
    { "id": "flow", "label": "リクエストの流れ", "color": "#2563eb" }
  ],
  "groups": [
    { "id": "g-app", "label": "アプリ層" },
    { "id": "g-data", "label": "データ層" }
  ],
  "nodes": [
    { "id": "user", "label": "ブラウザ", "kind": "actor", "h": 44 },
    { "id": "api", "label": "API", "sub": "REST", "kind": "service", "group": "g-app",
      "detail": "/v1/* を受け持つ。\n手順書: https://example.com/runbooks/api" },
    { "id": "db", "label": "Database", "sub": "PostgreSQL", "kind": "db", "group": "g-data",
      "detailFormat": "html", "detail": "<h3>表</h3><ul><li><code>orders</code></li><li><code>users</code></li></ul>" }
  ],
  "edges": [
    { "id": "e-https", "from": "user", "to": "api", "label": "HTTPS", "layers": ["flow"] },
    { "id": "e-sql", "from": "api", "to": "db", "label": "SQL", "layers": ["flow"] }
  ],
  "steps": [
    { "id": "call", "title": "API を呼ぶ", "text": "ブラウザが HTTPS で要求を送る。", "edges": ["e-https"] },
    { "id": "store", "title": "データを書く", "text": "api が SQL で行を書く。", "edges": ["e-sql"] }
  ]
}
```

先頭の `editor` は、JSON だけを渡された人に向けて、この JSON を開くエディタの名前・repo・license（図の中身ではなく、エディタの license）を示します。エディタは書き出す JSON のすべてで先頭に書き（**「JSON を出す」** と、下の `go tool export` の `--align`・`--write-json`）、読むときは見ないので、手やエージェントで書く JSON にも先頭に書いてください（「[エディタ](docs/json-format.ja.md#エディタ-editor)」）。

`detail` は箱（や線）を押したときに開く説明（任意）です。既定はテキストで、`"detailFormat": "html"` にすると HTML として閉じた枠（sandbox の iframe）の中だけに出し（スクリプトは見る人が許したときだけ動きます）、`"detailFormat": "code"` にするとコードとして出します（JSON は字下げして色分け）。`edgeKinds` と線の `kind` で線を種類（許可・拒否・信頼など）ごとに描き、`badges` と `icon` で箱に印を付け、`legend` で凡例を出せます（「[線の種類](docs/json-format.ja.md#線の種類-edgekinds)」）。`steps` は図を 1 つずつ辿る手順（任意）です。座標が無ければ箱は左→右に並び、`"layout": "tb"` か `"layout": "tree"` にすると上→下か木の形に並びます（「[自動配置](docs/json-format.ja.md#自動配置-layout)」）。

## デスクトップアプリ (Windows / Tauri v2)

`app/` には、Rust と Tauri v2（Windows の WebView2 を利用）で動く任意のローカルデスクトップアプリを同梱しています（Node.js / npm は不要）。バイナリにはルートの [`index.html`](index.html) のみを埋め込み、ルートの [`examples/*.json`](examples/) は外部ファイル `examples/*.pjpdjson` として配置して起動後に読取専用で動的ロードします。

### ワークスペースのバイナリ

| バイナリ | 役割 |
| --- | --- |
| `pjpd-app.exe` | ネイティブデスクトップエディタ（1 ファイル = 1 ウィンドウ、`Ctrl+O` で開く、`Ctrl+S` で上書き保存、`Ctrl+Shift+S` で別名保存、ドラッグ＆ドロップ、読取専用の見本ロード）。 |
| `pjpd-open.exe` | コンソール画面を出さない `.json` ディスパッチャ。`*.pjpdjson`・`*.pjpd.json` および先頭 16 KiB に `"editor": {"name": "pJPD"}` を持つ通常の `.json` を `pjpd-app.exe` で開き、その他の `.json` は退避済みの既定アプリへ転送します（無限ループ防止ガードと Windows「プログラムから開く」フォールバック付き）。 |
| `pjpd.exe` | ユーザー単位（`HKCU`・管理者権限不要）の関連付け管理 CLI（`register` / `unregister` / `status` / `open <file>`）。 |

### GitHub Releases からダウンロード (推奨)

ビルド済みの Windows x64 配布物を **[GitHub Releases](https://github.com/pollenjp/pjpd/releases)** で公開しています。まったく同じ 1:1 のファイル構成（`pjpd-app.exe`・`pjpd-open.exe`・`pjpd.exe`・`examples/*.pjpdjson`・`README.md`・`README.ja.md`・`LICENSE`）を持つ 2 形式を用意しており、それぞれに `.sha256` チェックサムファイルを添付しています:

- **`pjpd-windows-x86_64.msi`** — ユーザー単位の Windows インストーラ（管理者権限不要・UAC 画面なし・既定のインストール先は `%LOCALAPPDATA%\Programs\pJPD`・未署名）。
  - カスタムインストール画面で各機能を選択できます: **pJPD**（本体・見本・`.pjpdjson` および `.json` の「プログラムから開く」登録・必須）、**Register `.json` dispatcher**（**既定で ON** — `pjpd.exe register --json-dispatcher` を実行し既存の `.json` ハンドラを `%APPDATA%\pjpd\dispatcher.json` へ退避。`.pjpdjson` と右クリックのみにしたい場合はチェックを外せます）、**Add to user PATH**（既定で ON）、**Start Menu shortcut**（既定で ON）、**Desktop shortcut**（任意）。
  - **Register `.json` dispatcher** を有効にしてインストールしたあと、Windows 10/11 では **設定 → アプリ → 既定のアプリ → `.json`** で **pJPD JSON Dispatcher** を 1 回選択してください（Windows が `.json` の `UserChoice` をハッシュ保護しているため、既定アプリの切替は設定画面での 1 回の操作が必要です）。
- **`pjpd-windows-x86_64.zip`** — 同一ファイル構成のポータブル版アーカイブ。任意のフォルダへ展開して利用できます。エクスプローラー関連付けが必要な場合は `pjpd.exe register`（または `pjpd.exe register --json-dispatcher`）を実行してください。

ダウンロードした配布物を実行する前に、PowerShell で SHA-256 チェックサムを検証してください:

```powershell
$file = 'pjpd-windows-x86_64.msi' # または 'pjpd-windows-x86_64.zip'
$expected = ((Get-Content -LiteralPath "$file.sha256") -split '\s+')[0].ToLower()
$actual = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLower()
if ($actual -ne $expected) { throw "SHA-256 mismatch: expected $expected, got $actual" }
"SHA-256 OK: $actual"
```

### アンインストール (Windows)

- **MSI 版**: **設定 → アプリ → インストールされているアプリ → pJPD → アンインストール** から削除します。アンインストール時に `pjpd.exe unregister` が自動実行され、`HKCU` のファイル関連付け・ユーザー `PATH`・ショートカット・本体ファイルがまとめて削除されます（再インストールに備え `%APPDATA%\pjpd\dispatcher.json` は保持されます）。
- **ポータブル ZIP 版**: 関連付けを登録していた場合は先に `pjpd.exe unregister` を実行し、そのあと展開フォルダを削除してください。

### ソースからビルド (Windows)

```powershell
cargo build --manifest-path app/Cargo.toml --release --workspace
```

### Windows エクスプローラー関連付けの登録 (`HKCU`)

```powershell
# 書き込まずに予定の HKCU レジストリ項目を確認
.\app\target\release\pjpd.exe register --dry-run

# .pjpdjson 直接関連付け・.json の「プログラムから開く」候補・右クリック「Open with pJPD」を登録
.\app\target\release\pjpd.exe register

# 任意: .json ディスパッチャも登録 (既存の .json 既定アプリを %APPDATA%\pjpd\dispatcher.json へ自動退避)
.\app\target\release\pjpd.exe register --json-dispatcher

# 登録・フォールバック状態の確認 / pJPD の HKCU 登録を削除
.\app\target\release\pjpd.exe status
.\app\target\release\pjpd.exe unregister
```

Windows 10/11 では、`pjpd register --json-dispatcher` の実行後に **設定 → アプリ → 既定のアプリ** で `.json` の既定アプリに **pJPD JSON Dispatcher** を 1 回選択してください（`--open-settings` で設定画面を開けます）。フォールバック先が未設定または無効な場合、`pjpd-open.exe` は Windows 標準の「プログラムから開く」ダイアログを開きます（候補に **pJPD** も表示されます）。

## ローカル CLI ツール (任意)

純 Go（`CGO_ENABLED=0`）の CLI ツールにより、Linux・macOS・Windows で同じ `go tool` コマンド（Go 1.24 以降。`mise.toml` で版固定）を使って 1 ファイル HTML の組み立てやヘッドレス書き出しができます。

### 1 ファイル HTML を組む

```sh
# Linux / macOS / Windows
go tool build examples/ecommerce-layers.json out.html
```

組んだ HTML には、repo の `examples/*.json` も全部見本として入るので、見本を取りにネットへ出ません。

### ヘッドレスで SVG / PNG / 比較 HTML / GIF を書き出す

```sh
# SVG と 2 倍 PNG を書き出す (Linux / macOS は Chromium / Chrome、Windows は Edge / Chrome を自動検出)
go tool export --out dist examples/ecommerce-layers.json

# 特定レイヤーを薄表示 (dim) で書き出す
go tool export --layers flow --no-base --hidden dim --out dist examples/ecommerce-layers.json

# before / after の枠を揃えて compare.html と compare.gif を生成する
go tool export --align --compare --gif --out dist examples/webapp-before.json examples/webapp-after.json

# 配線を整えてから書き出し、整えた関節を図の JSON に書き戻す（2 回目からは JSON を書き換えない）
go tool export --route --write-json --out dist my-diagram.json

# レイヤーを 1 つだけ: そのレイヤーの配置で描き、隠した箱の分の空白を残さず、関節は layerPos に書き戻す
go tool export --layers jobs --hidden hide --route --write-json --out dist/jobs my-diagram.json

# 画像の下に凡例を描く（--no-legend で描かない）
go tool export --legend --out dist my-diagram.json
```

- **`--route`** — 書き出す見え方で「配線を整える」と同じ処理を当ててから描きます（`--align` の枠も、整えた後で測ります）。
- **`--write-json`（`--route` と組む）** — 整えた関節を元の JSON に書き戻します。
  - 全体の見え方なら各線の `pts` に、レイヤーを 1 つだけ選んだ見え方ならそのレイヤーの `layerPos.<id>.pts` に書きます。
  - 中身が変わったときだけ書き、隣に `<名前>.html` があれば組み直します（`--align` の枠と同じ）。
  - 書くときは `--align` と同じく、最上位の欄ごと・配列の要素ごとに 1 行の形で書き直します。
  - `layout: "lr"`・`"tb"`・`"tree"` の図には、配線した座標と `layout: "keep"` も書きます（これらの配置は読むたびに関節を消すため）。`"tb"` と `"tree"` には `"direction": "tb"` も書き、上→下の配線を保ちます。
  - 書き戻した JSON をエディタで開くと、書き出した画像と同じ配線で描きます。
  - 配線は線のラベルの字の幅でも変わるので、書き戻しは同じ環境（ブラウザとフォント）で流してください（`nix/` の devShell はフォントを固定します）。
- **`editor`** — `--align` と `--write-json` が書き戻す JSON の先頭には、「JSON を出す」と同じく [`editor`](docs/json-format.ja.md#エディタ-editor) が入ります。
  - `editor` の無い JSON・ほかの値を持つ JSON には、ほかに変わる所が無くても 1 回だけ書きます。
- **`--legend` / `--no-legend`** — 画像の下に[凡例](docs/json-format.ja.md#凡例-legend)を描く・描かないを決めます。
  - どちらも無ければ、図に `"legend": true` があるか、`legend` が無くて線の種類か境界の種類を使う図のときに凡例を描きます。
  - 画像は凡例の分だけ広がります。見比べる画像（`--align`・`--compare`・`--gif`）には、`--legend` が無ければ描きません（枠の大きさのままにするため）。
- **`--hidden hide`** — 隠した箱・グループ・線は、画像の範囲に入りません。
  - `--layers` にレイヤーを 1 つだけ渡すと、そのレイヤーの配置（[`layerPos`](docs/json-format.ja.md#レイヤーごとの配置-layerpos)）で描き、グループの枠を見えている箱に合わせて縮めます。

Linux・macOS では、`PATH` に Chromium が無くても [Nix](https://nixos.org/) があれば `go tool export` と `go tool test` は [`nix/`](nix/) の devShell (`nix develop path:./nix`) へ自動で入り直します。

## 開発・テスト

```sh
# 単体テスト (見本 JSON・テンプレート予約語・Go CLI パッケージの検証)
CGO_ENABLED=0 go test -v ./...

# README 用の動く SVG が生成ツールと一致するか確認
go tool make-readme-svgs --check

# Go 静的解析・Windows クロスビルド (ツール版は mise.toml で固定)
test -z "$(gofmt -l .)"
go vet ./...
golangci-lint run
govulncheck ./...
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build ./...

# ヘッドレス Chromium/Edge・セキュリティ NetLog/CDP・CLI 書き出しの全自動テスト
go tool test

# Rust デスクトップアプリのワークスペース検証 (フォーマット・静的解析・テスト・Windows リリースビルド)
cargo fmt --manifest-path app/Cargo.toml --all --check
cargo clippy --manifest-path app/Cargo.toml --workspace --all-targets -- -D warnings
cargo test --manifest-path app/Cargo.toml --workspace
cargo build --manifest-path app/Cargo.toml --release --workspace
```

## ライセンス

MIT License — [LICENSE](LICENSE) を参照してください。
