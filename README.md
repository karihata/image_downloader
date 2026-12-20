# Page Image Downloader

現在開いている Web ページ内の画像をアイコン（サムネイル）で一覧表示し、選択した画像をまとめてダウンロードできる Chrome 拡張機能（Manifest V3）です。

## 主な機能

- **ページ内の画像を自動収集**
  - `<img>` 要素（`currentSrc` / `src` / `data-src` / `data-original`）および CSS の `background-image` から画像 URL（`http:` / `https:` / `data:image/`）を重複排除して取得します。
- **アイコン一覧表示**
  - サムネイルをグリッド表示し、1行あたりの列数（拡張機能版: 2〜6列、Tampermonkey 版: 自動 / 2〜8列）を設定できます。各カードに解像度と画像形式のバッジを表示します。
  - 透過画像も見やすいチェッカーボード背景を採用しています。
  - **ホバーで拡大**: オプションがオンのとき、画像にマウスカーソルを乗せると拡大プレビューを表示します。
- **フィルタリング**
  - **最小サイズ**: すべて / 50px以上 / 100px以上 / 200px以上 / 400px以上 / 600px以上
  - **形式**: すべて / JPG / PNG / WebP / GIF / SVG
  - **キーワード検索**: 画像の URL や `alt` 属性で絞り込み
- **選択と一括ダウンロード**
  - カードクリックまたはチェックボックスで個別に選択できるほか、「表示中をすべて選択」「選択解除」が可能です。
  - **ZIPでまとめる**: 選択した画像を 1 つの `.zip` ファイルにまとめてダウンロードできます（Android Firefox では確認ダイアログが 1 回で済みます）。
  - 保存先のサブフォルダ（任意）を指定してまとめてダウンロードできます。

## インストール方法

### Chrome 拡張機能版（開発版）

1. このリポジトリをクローンまたはダウンロードします。
   ```bash
   git clone https://github.com/karihata/image_downloader.git
   ```
2. Chrome で `chrome://extensions/` を開きます。
3. 右上の **「デベロッパー モード」** をオンにします。
4. **「パッケージ化されていない拡張機能を読み込む」** をクリックし、このフォルダを選択します。

### Tampermonkey 版（Android Firefox / PC 対応）

1. Android 版 Firefox（または PC ブラウザ）に **Tampermonkey** 拡張機能をインストールします。
2. 以下の Raw URL をブラウザで開き、Tampermonkey のインストール画面で「インストール」をタップします。
   - https://github.com/karihata/image_downloader/raw/main/page-image-downloader.user.js
3. ページ右下に表示される青い画像アイコンボタン、または Tampermonkey メニューの **「画像一覧を開く」** から起動できます。
   - モバイルでは各カードの右上にある虫眼鏡アイコンからタップで拡大表示できます。

## 使い方

1. 画像を取得したい Web ページを開きます。
2. Chrome 拡張機能版はツールバーのアイコンを、Tampermonkey 版は右下のボタン（または Tampermonkey メニュー）をタップ/クリックします。
3. 必要に応じてサイズ・形式・キーワードで絞り込み、ダウンロードしたい画像を選択します。
4. 必要であれば保存先のサブフォルダ名（例: `page-images`）を入力し、**「選択した画像をダウンロード」** をクリックします。

## ファイル構成

```text
.
├── manifest.json                 # Chrome 拡張機能のマニフェスト (Manifest V3)
├── popup.html                    # ポップアップ画面の HTML
├── popup.css                     # ポップアップ画面のスタイル
├── popup.js                      # 画像収集・フィルタリング・ダウンロード処理
├── page-image-downloader.user.js # Tampermonkey 用ユーザースクリプト (Android Firefox 対応)
└── icons/                        # 拡張機能アイコン (16px / 48px / 128px)
```

## 注意事項

- `chrome://` や `edge://` などのブラウザ内部ページ、および Chrome Web Store 等の保護されたページでは仕様上動作しません。
- `blob:` URL の画像は収集対象外です。
