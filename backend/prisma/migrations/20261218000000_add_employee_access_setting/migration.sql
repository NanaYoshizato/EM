-- CreateEnum
CREATE TYPE "PermissionScope" AS ENUM ('NONE', 'OWN', 'ALL');

-- CreateTable
CREATE TABLE "employee_access_setting" (
    "user_id" INTEGER NOT NULL,
    "basic_edit" "PermissionScope" NOT NULL DEFAULT 'NONE',
    "previous_family_view" "PermissionScope" NOT NULL DEFAULT 'OWN',
    "previous_family_edit" "PermissionScope" NOT NULL DEFAULT 'NONE',
    "contact_view" "PermissionScope" NOT NULL DEFAULT 'OWN',
    "contact_edit" "PermissionScope" NOT NULL DEFAULT 'NONE',
    "project_history_view" "PermissionScope" NOT NULL DEFAULT 'OWN',
    "project_history_edit" "PermissionScope" NOT NULL DEFAULT 'NONE',
    "creater_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updater_id" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employee_access_setting_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "employee_access_setting_history" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "setting" VARCHAR(50) NOT NULL,
    "before_scope" "PermissionScope" NOT NULL,
    "after_scope" "PermissionScope" NOT NULL,
    "creater_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_access_setting_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "employee_access_setting_history_user_id_created_at_idx" ON "employee_access_setting_history"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "employee_access_setting" ADD CONSTRAINT "employee_access_setting_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employee_access_setting_history" ADD CONSTRAINT "employee_access_setting_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

