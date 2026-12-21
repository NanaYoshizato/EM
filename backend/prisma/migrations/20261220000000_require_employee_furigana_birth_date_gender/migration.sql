-- フリガナ・生年月日・性別を必須にする（登録APIで必須の項目に、DBも合わせる）
-- 空の行が残っていると失敗する。ローカルのDBは、seedを直したうえで prisma migrate reset で作り直す
ALTER TABLE "employee" ALTER COLUMN "furigana" SET NOT NULL,
ALTER COLUMN "birth_date" SET NOT NULL,
ALTER COLUMN "gender" SET NOT NULL;
