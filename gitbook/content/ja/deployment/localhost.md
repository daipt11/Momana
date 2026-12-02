# 🏠 ローカルホストデプロイメント

開発と個人利用のため、ローカルマシンでMomanaを実行。

---

## 📦 インストール

リポジトリから Momana をビルドします。

```bash
git clone https://github.com/daipt11/Momana.git
cd Momana
npm install && npm run build
```

**要件:**
- Node.js 20以上
- npm 9以上

---

## 🚀 サーバーの起動

一つのコマンドでMomanaを起動:

```bash
npm run start -- --port 20128
```

`http://localhost:20128` でダッシュボードを開きます。

**デフォルト設定:**
- **ダッシュボード**: `http://localhost:20128`
- **APIエンドポイント**: `http://localhost:20128/v1`
- **データディレクトリ**: `~/.momana`

---

## 🔧 設定

### カスタムデータディレクトリ

環境変数を使ってカスタムデータディレクトリを設定:

```bash
DATA_DIR=/path/to/data npm run start -- --port 20128
```

### カスタムポート

ダッシュボードと API は同じポートを使います。別のポートを使うには `npm run start -- --port 3000` を実行します。

---

## 🛑 サーバーの停止

Momanaが実行されているターミナルで `Ctrl+C` を押します。

```bash
# momanaを実行しているターミナル
^C  # Ctrl+Cを押す
```

サーバーはグレースフルにシャットダウンし、すべてのデータを保存します。

---

## 🔄 サーバーの再起動

起動コマンドを再度実行するだけです:

```bash
npm run start -- --port 20128
```

すべての設定、APIキー、コンボはデータディレクトリに保持されます。

---

## 📊 Momanaの更新

最新バージョンに更新:

```bash
git pull --ff-only
npm install && npm run build && npm run start -- --port 20128
```

現在のバージョンを確認:

```bash
node -p 'require("./package.json").version'
```

---

## 🔍 トラブルシューティング

### ポートがすでに使用されている

ポート20128または3000がすでに使用されている場合:

```bash
# ポートを使用しているプロセスを検索 (macOS/Linux)
lsof -i :20128
lsof -i :3000

# プロセスを終了
kill -9 <PID>
```

### データディレクトリの問題

データディレクトリにアクセスできない場合:

```bash
# 権限を確認
ls -la ~/.momana

# 権限を修正
chmod 755 ~/.momana
```

---

## 📁 データディレクトリ構造

```
~/.momana/
├── db.json           # メインデータベース (プロバイダー、コンボ、設定)
├── logs/             # アプリケーションログ
└── cache/            # 一時キャッシュファイル
```

**データのバックアップ:**

```bash
# バックアップ
cp -r ~/.momana ~/.momana.backup

# 復元
cp -r ~/.momana.backup ~/.momana
```

---

## 🔗 次のステップ

- [プロバイダーを接続](/providers/subscription.md)
- [コンボを作成](/features/combos.md)
- [CLIツールとの統合](/integration/cursor.md)
