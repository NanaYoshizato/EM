-- AlterTable
ALTER TABLE "employee" ADD COLUMN     "role_id" INTEGER NOT NULL DEFAULT 5;

-- AddForeignKey
ALTER TABLE "employee" ADD CONSTRAINT "employee_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- アカウントがある社員は、アカウントのロールを写す
UPDATE "employee" AS e SET "role_id" = u."role_id" FROM "user" AS u WHERE e."user_id" = u."id";
