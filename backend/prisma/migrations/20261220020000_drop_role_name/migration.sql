-- ロール名を消す（idとロール名の対応はコードが持ち、DBからはidだけを読む）
DROP INDEX "role_name_key";
ALTER TABLE "role" DROP COLUMN "name";
