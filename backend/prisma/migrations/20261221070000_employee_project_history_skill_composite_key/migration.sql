-- 案件スキルは「案件履歴×スキル」で1行に決まるので、主キーを(project_history_id, skill_id)にして代理キーのidを消す。
-- 案件履歴と一緒に丸ごと作り直す中間テーブルなので、削除フラグと共通の列（登録者・登録日時・更新者・更新日時）も消す
-- DropIndex
DROP INDEX "employee_project_history_skill_project_history_id_skill_id_key";

-- AlterTable
ALTER TABLE "employee_project_history_skill" DROP CONSTRAINT "employee_project_history_skill_pkey",
DROP COLUMN "created_at",
DROP COLUMN "creator_id",
DROP COLUMN "id",
DROP COLUMN "is_delete",
DROP COLUMN "updated_at",
DROP COLUMN "updater_id",
ADD CONSTRAINT "employee_project_history_skill_pkey" PRIMARY KEY ("project_history_id", "skill_id");

