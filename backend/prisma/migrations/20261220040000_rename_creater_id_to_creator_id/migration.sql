-- 列名のつづり間違い（creater → creator）を直す。データを残すため、削除・追加ではなく名前の変更にする
ALTER TABLE "user" RENAME COLUMN "creater_id" TO "creator_id";
ALTER TABLE "employee_access_setting" RENAME COLUMN "creater_id" TO "creator_id";
ALTER TABLE "employee_access_setting_history" RENAME COLUMN "creater_id" TO "creator_id";
ALTER TABLE "role" RENAME COLUMN "creater_id" TO "creator_id";
ALTER TABLE "employee" RENAME COLUMN "creater_id" TO "creator_id";
ALTER TABLE "project" RENAME COLUMN "creater_id" TO "creator_id";
ALTER TABLE "project_assignment" RENAME COLUMN "creater_id" TO "creator_id";
ALTER TABLE "project_assignment_contract" RENAME COLUMN "creater_id" TO "creator_id";
ALTER TABLE "skill" RENAME COLUMN "creater_id" TO "creator_id";
ALTER TABLE "employee_skill" RENAME COLUMN "creater_id" TO "creator_id";
ALTER TABLE "employee_project_history" RENAME COLUMN "creater_id" TO "creator_id";
ALTER TABLE "employee_project_history_skill" RENAME COLUMN "creater_id" TO "creator_id";
ALTER TABLE "employee_project_contract" RENAME COLUMN "creater_id" TO "creator_id";
