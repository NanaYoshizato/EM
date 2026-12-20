-- 契約単価は「案件履歴×適用開始日」で1行に決まるので、主キーを(project_history_id, start_date)にして代理キーのidを消す。
-- 案件履歴と一緒に丸ごと作り直す中間テーブルなので、削除フラグと共通の列（登録者・登録日時・更新者・更新日時）も消す。
-- 単価の無い行は単価の推移として意味を持たないので消してから、単価を必須にする
DELETE FROM "employee_project_contract" WHERE "unit_price" IS NULL;

-- 同じ案件履歴で適用開始日が重なる行は、主キーにできないので後から入れた行（idが大きい方）だけ残す
DELETE FROM "employee_project_contract" a
USING "employee_project_contract" b
WHERE a."project_history_id" = b."project_history_id"
  AND a."start_date" = b."start_date"
  AND a."id" < b."id";

-- AlterTable
ALTER TABLE "employee_project_contract" DROP CONSTRAINT "employee_project_contract_pkey",
DROP COLUMN "created_at",
DROP COLUMN "creator_id",
DROP COLUMN "id",
DROP COLUMN "is_delete",
DROP COLUMN "updated_at",
DROP COLUMN "updater_id",
ALTER COLUMN "unit_price" SET NOT NULL,
ADD CONSTRAINT "employee_project_contract_pkey" PRIMARY KEY ("project_history_id", "start_date");
