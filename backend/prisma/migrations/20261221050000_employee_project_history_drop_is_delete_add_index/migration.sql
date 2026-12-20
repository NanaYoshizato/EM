-- 案件履歴は社員の更新で丸ごと消して作り直す（物理削除）ので、削除フラグを消す。社員ごとに読む・消すのでemployee_idのインデックスを足す
-- AlterTable
ALTER TABLE "employee_project_history" DROP COLUMN "is_delete";

-- CreateIndex
CREATE INDEX "employee_project_history_employee_id_idx" ON "employee_project_history"("employee_id");
