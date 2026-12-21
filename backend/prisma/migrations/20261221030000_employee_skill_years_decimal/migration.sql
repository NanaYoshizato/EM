-- 経験年数を浮動小数から小数1桁の数値にする（2.1のような値を正確に持つ）。範囲（0以上50以下）はチェック制約で守る
-- AlterTable
ALTER TABLE "employee_skill" ALTER COLUMN "years" SET DATA TYPE DECIMAL(3,1);

ALTER TABLE "employee_skill" ADD CONSTRAINT "employee_skill_years_check" CHECK ("years" >= 0 AND "years" <= 50);
