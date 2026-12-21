-- 権限はアカウント（user.role_id）だけに持つ。消す前に、アカウントのある社員の権限をアカウント側へそろえる
UPDATE "user" SET "role_id" = "employee"."role_id"
FROM "employee"
WHERE "employee"."user_id" = "user"."id" AND "employee"."role_id" <> "user"."role_id";

-- DropForeignKey
ALTER TABLE "employee" DROP CONSTRAINT "employee_role_id_fkey";

-- AlterTable
ALTER TABLE "employee" DROP COLUMN "role_id";

-- ログインのメールアドレスは認証サービス（Firebase）が持つので、DBには持たない
-- DropIndex
DROP INDEX "user_email_key";

-- AlterTable
ALTER TABLE "user" DROP COLUMN "email";
