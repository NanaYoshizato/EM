import { type RoleName } from "./roles";

export type Actor = {
    userId: number;
    role: RoleName;
    /** 本人かどうかの判定に使う（社員が紐づいていなければnull） */
    employeeId: number | null;
    firebaseUid: string;
};

/**
 * 権限の範囲
 * all=全員 ／ own=本人 ／ none=不可
 */
export const SCOPE_NAMES = ["all", "own", "none"] as const;

export type Scope = (typeof SCOPE_NAMES)[number];

// ロールで決まる権限（1行＝操作1つ）。社員情報のまとまりごとの権限は社員アクセス設定で決まる
const PERMISSION_TABLE = {
    "employee.create": { admin: "all", system_admin: "all", sales: "none", mentor: "none", employee: "none" },
    "employee.delete": { admin: "all", system_admin: "all", sales: "none", mentor: "none", employee: "none" },
    // 社員のロール（登録後に変えられるのは管理者だけ。詳細で返すのも同じ）
    "employee.role.edit": { admin: "all", system_admin: "none", sales: "none", mentor: "none", employee: "none" },
} as const satisfies Record<string, Record<RoleName, Scope>>;

// 権限の一覧は、表の行（キー）から作る
export type Permission = keyof typeof PERMISSION_TABLE;

/** そのロールが、その権限をどの範囲で持っているか */
export const scopeOf = (role: RoleName, permission: Permission): Scope => PERMISSION_TABLE[permission][role];
