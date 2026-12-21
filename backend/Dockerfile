# ベースイメージの設定
FROM node:26.15.1-alpine

# 環境変数の設定
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
# Node.js 25以降はcorepackが同梱されないため、npmで入れてから有効にする
RUN npm install -g corepack@0.37.0 && corepack enable

# 作業ディレクトリの設定
WORKDIR /app

# rootではなくnodeユーザー（UID 1000）で動かし、共有したフォルダに作るファイルの持ち主をホストのユーザーと揃える
RUN chown node:node /app
USER node

# 依存関係のファイルをコピー
COPY --chown=node:node package.json pnpm-lock.yaml ./

# 依存関係のインストール
RUN pnpm install --frozen-lockfile

# ソースコード全体のコピー
COPY --chown=node:node . .

# Prisma Clientの生成（DBにはつながないが、prisma.config.tsがDATABASE_URLを必須にしているので仮の値を渡す）
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" pnpm prisma generate

# ポート開放
EXPOSE 3001
ENV PORT=3001

# アプリケーションの起動コマンド
# 開発時はnode_modulesを別ボリュームに置くため、起動のたびにPrisma Clientを作り直してschema.prismaの変更を反映する
CMD ["sh", "-c", "pnpm prisma generate && pnpm prisma migrate deploy && pnpm dev"]
