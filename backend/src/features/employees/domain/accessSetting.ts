/**
 * 社員アクセス設定（アカウントごとに、社員情報のまとまりを閲覧・編集できる範囲）
 */

import type { RoleName } from "@/constants/roles";
import type { Scope } from "@/constants/permissions";
import type { EmployeeAccessSetting, FieldGroup } from "./types";

/** 設定の行が無いアカウントの範囲（DBの列の既定値と同じ） */
export const DEFAULT_ACCESS_SETTING: EmployeeAccessSetting = {
	basicEdit: "none",
	previousFamilyView: "own",
	previousFamilyEdit: "none",
	contactView: "own",
	contactEdit: "none",
	projectHistoryView: "own",
	projectHistoryEdit: "none",
};

/**
 * まとまりを閲覧・編集できる範囲（上から順に決める）
 * 1.管理者は全員 2.システム管理者は機密が不可・ほかは全員 3.機密は閲覧が本人・編集は不可 4.基本情報の閲覧は全員 5.それ以外は設定の値
 */
export const groupScopeOf = (
	role: RoleName,
	setting: EmployeeAccessSetting,
	group: FieldGroup,
	action: "view" | "edit",
): Scope => {
	if (role === "admin") return "all";
	if (role === "system_admin") return group === "confidential" ? "none" : "all";
	switch (group) {
		case "confidential":
			return action === "view" ? "own" : "none";
		case "basic":
			return action === "view" ? "all" : setting.basicEdit;
		case "previousFamily":
			return action === "view" ? setting.previousFamilyView : setting.previousFamilyEdit;
		case "contact":
			return action === "view" ? setting.contactView : setting.contactEdit;
		case "projectHistory":
			return action === "view" ? setting.projectHistoryView : setting.projectHistoryEdit;
	}
};
