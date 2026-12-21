-- ロールの削除フラグを消す（ロールは固定のコード値で、参照されている行は消せないため、論理削除はしない）
ALTER TABLE "role" DROP COLUMN "is_delete";
