-- 社員コードはユニーク制約のインデックスがあるので重複。氏名の検索は部分一致でB-treeのインデックスが効かないので不要
-- DropIndex
DROP INDEX "employee_employee_code_idx";

-- DropIndex
DROP INDEX "employee_name_idx";
