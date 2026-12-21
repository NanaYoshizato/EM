-- 日付だけを持つ列を、時刻付き（TIMESTAMP）から日付（DATE）にする（時差の変換で日付がずれないように）
-- AlterTable
ALTER TABLE "employee" ALTER COLUMN "birth_date" SET DATA TYPE DATE,
ALTER COLUMN "join_date" SET DATA TYPE DATE,
ALTER COLUMN "training_end_date" SET DATA TYPE DATE,
ALTER COLUMN "previous_company1_start_date" SET DATA TYPE DATE,
ALTER COLUMN "previous_company1_end_date" SET DATA TYPE DATE,
ALTER COLUMN "previous_company2_start_date" SET DATA TYPE DATE,
ALTER COLUMN "previous_company2_end_date" SET DATA TYPE DATE,
ALTER COLUMN "previous_company3_start_date" SET DATA TYPE DATE,
ALTER COLUMN "previous_company3_end_date" SET DATA TYPE DATE;

-- AlterTable
ALTER TABLE "employee_project_contract" ALTER COLUMN "start_date" SET DATA TYPE DATE;

-- AlterTable
ALTER TABLE "employee_project_history" ALTER COLUMN "start_date" SET DATA TYPE DATE,
ALTER COLUMN "end_date" SET DATA TYPE DATE;
