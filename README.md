# EM

社員管理システムのバックエンド（Hono・Prisma・PostgreSQL）

フロントエンドは別リポジトリ（EMS-OverTech-Team/employee-management-system）で開発します。

## 前提

- Docker Desktop
- Node.js 26.15.1（`backend/.nvmrc` に記載）。nvm を使う場合は次のとおり

```bash
cd backend
nvm install
nvm use
```

- pnpm（未導入の場合）

```bash
npm install -g pnpm
```

---

## Dockerでのセットアップ手順（PostgreSQL環境）

### 1. 環境変数ファイル（.env）の作成

```bash
cd backend
cp .env.example .env
```

### 2. コンテナのビルドと起動

- 2-1. Docker DeskTop起動

- 2-2. Dockerをビルドする

```bash
docker compose up --build -V
```

- `-V` は、依存パッケージ（`node_modules`）をイメージから入れ直す指定です。付けないと、前のコンテナの `node_modules` がそのまま使われ、バージョンアップ後も古いパッケージで動きます。`package.json` が変わったあとは必ず付けてください。
- **起動するサービス**:
  - バックエンド (Hono): [http://localhost:3001](http://localhost:3001)
  - データベース (PostgreSQL): `localhost:5432`
- バックエンドは起動のたびにマイグレーションを適用します（`prisma migrate deploy`）。

### 3. 初期データの登録（初回起動時のみ）

コンテナが正常に起動したら、別のターミナルタブを開き、プロジェクトのルートディレクトリで以下のコマンドを実行してテストデータを登録。

```bash
docker compose exec backend pnpm prisma db seed
```

### 4. テーブル構造を変えたとき、DBに変更を反映する(毎回必要)

```bash
pnpm db:migrate --name "適当な名前"
```

#### ※※SQLLiteで使用していた以下のコマンドはDocker側で自動的に実行されるので不要

schema.prismaを生成するコマンド

`cd backend`

`pnpm prisma generate`

DB作成するコマンド

`pnpm prisma db push`

#### ※※SQLite時代の `dev.db` が手元に残っている場合

`schema.prisma` は現在PostgreSQL指定になっているため、`backend/dev.db` ・ `backend/prisma/dev.db` は不要です（`.gitignore`対象のため削除してもgit上の変更にはなりません）。`backend`配下で`pnpm install`を実行すると`postinstall`で自動削除されますが、手動で消す場合は以下を実行してください。

```bash
cd backend
rm -f dev.db prisma/dev.db
```

### 5. 新しいSQLファイルをローカルPCにコピー

```bash
pnpm db:copy-migrations
```

### Dockerを使わずにバックエンドを起動する場合

DBだけDockerで起動し、バックエンドは手元のNode.jsで動かします。`backend/.env` の `DATABASE_URL` は `localhost:5432` を向けます。

```bash
docker compose up -d db
cd backend
nvm use
pnpm install
pnpm dev
```

---

## Firebase Auth エミュレータの起動手順

### 1. 前提条件（Java Runtime Environment）

エミュレータの実行には **Java (JRE/JDK 11以上)** が必要です。

```bash
# Ubuntu / Debian の場合
sudo apt update && sudo apt install -y default-jre
# Macの場合
brew install openjdk

# Javaがインストールされたか確認（11以上）
java -version
```

### 2. エミュレータの起動

```bash
pnpm emulator
```

- **Auth エミュレータ**: `http://127.0.0.1:9099`
- **Emulator UI**: `http://127.0.0.1:4000/auth`

---

## API仕様の確認・動作確認（Swagger UI）

バックエンド起動中（`docker compose up` または `cd backend && pnpm dev`）であれば、ブラウザから以下にアクセスするとAPI仕様の確認・実行ができます。

- **Swagger UI**: [http://localhost:3001/ui](http://localhost:3001/ui)
- **OpenAPIスキーマ（JSON）**: [http://localhost:3001/doc](http://localhost:3001/doc)

### ログインが必要なAPIを試す手順

社員API（`/api/employees`）・`/api/me`・`/api/logout` は、通行証（ログインAPIが返す`accessToken`）を`Authorization: Bearer`ヘッダーで送る必要があります。

- 1. Firebase Auth エミュレータを起動する（上記「Firebase Auth エミュレータの起動手順」）

- 2. エミュレータにユーザーを作る（初回のみ。uidは初期データ（`backend/prisma/seed.ts`）の`firebaseUid`と同じにする）

```bash
curl -s -X POST "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-em-project/accounts" \
  -H "Authorization: Bearer owner" -H "Content-Type: application/json" \
  -d '{"localId":"admin-firebase-uid","email":"admin@test.com","password":"password"}'
```

- 3. IDトークンを取得する（レスポンスの`idToken`）

```bash
curl -s -X POST "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key" \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@test.com","password":"password","returnSecureToken":true}'
```

- 4. Swagger UIの`POST /api/login`に`idToken`を入れて実行し、レスポンスの`accessToken`をコピーする（IDトークンの取得から5分以内に実行する）

- 5. Swagger UI右上の **Authorize** ボタンを押して`accessToken`を貼り付ける。以降のリクエストには`Authorization: Bearer`ヘッダーが自動で付く

#### ※エミュレータのユーザー・パスワードは開発用の仮のもの。本番のFirebaseには作らない
