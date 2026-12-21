-- 社員の最寄駅を消す（APIで入力・表示とも使っていない。案件の最寄駅は残す）
ALTER TABLE "employee" DROP COLUMN "nearest_station";
