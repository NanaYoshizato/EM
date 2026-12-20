// 権限の唯一の定義元。名称・ラベルを変更する場合はここだけを書き換える（idは配列の並び順＝権限の強い順）
export const ROLE_NAMES = [
  "admin",
  "system_admin",
  "sales",
  "mentor",
  "employee",
] as const;

export type RoleName = (typeof ROLE_NAMES)[number];

export const ROLE_LABELS: Record<RoleName, string> = {
  admin: "管理者",
  system_admin: "システム管理者",
  sales: "営業担当",
  mentor: "メンター",
  employee: "一般社員",
};

// Roleマスタテーブルの行データ（idは1始まりで配列の並び順。ロール名はDBに持たず、idから変換する）
export const ROLES = ROLE_NAMES.map((name, index) => ({
  id: index + 1,
  label: ROLE_LABELS[name],
}));

// ロール名からRoleマスタのidを引くためのマップ（seed等でのマジックナンバー利用を避ける）
export const ROLE_ID: Record<RoleName, number> = Object.fromEntries(
  ROLE_NAMES.map((name, index) => [name, index + 1]),
) as Record<RoleName, number>;

/** Roleマスタのidからロール名を引く（知らないidはDBとコードのずれなので例外にする） */
export const roleNameOf = (roleId: number): RoleName => {
  const name = ROLE_NAMES[roleId - 1];
  if (name === undefined) {
    throw new Error(`不明なロールidです: ${roleId}`);
  }
  return name;
};
