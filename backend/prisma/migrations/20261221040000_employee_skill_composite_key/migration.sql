-- 保有スキルは「社員×スキル」で1行に決まるので、主キーを(employee_id, skill_id)にして代理キーのidを消す。
-- スキルを外すときは行を消す（物理削除）ので、削除フラグも消す。一覧のスキルの絞り込み用にskill_idのインデックスを足す
-- DropIndex
DROP INDEX "employee_skill_employee_id_skill_id_key";

-- AlterTable
ALTER TABLE "employee_skill" DROP CONSTRAINT "employee_skill_pkey",
DROP COLUMN "id",
DROP COLUMN "is_delete",
ADD CONSTRAINT "employee_skill_pkey" PRIMARY KEY ("employee_id", "skill_id");

-- CreateIndex
CREATE INDEX "employee_skill_skill_id_idx" ON "employee_skill"("skill_id");
