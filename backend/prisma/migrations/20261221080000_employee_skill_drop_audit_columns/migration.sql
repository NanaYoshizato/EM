-- 保有スキルは社員の更新で丸ごと作り直す中間テーブルなので、共通の列（登録者・登録日時・更新者・更新日時）を消す
-- AlterTable
ALTER TABLE "employee_skill" DROP COLUMN "created_at",
DROP COLUMN "creator_id",
DROP COLUMN "updated_at",
DROP COLUMN "updater_id";

