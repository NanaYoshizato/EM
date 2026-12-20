-- 参画中か（active）は終了日と今日の日付から計算できるので持たない（持つと終了日と食い違い、時間とともに古くなる）
-- AlterTable
ALTER TABLE "employee_project_history" DROP COLUMN "active";

-- 終了日は開始日以降（アプリでもチェックするが、ほかの経路で入るデータもDBで守る。Prismaのschemaでは書けないのでSQLで足す）
ALTER TABLE "employee_project_history" ADD CONSTRAINT "employee_project_history_date_range_check" CHECK ("end_date" IS NULL OR "end_date" >= "start_date");
