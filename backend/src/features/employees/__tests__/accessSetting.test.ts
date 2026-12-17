import { describe, it, expect } from "vitest";
import { DEFAULT_ACCESS_SETTING, groupScopeOf } from "../domain/accessSetting";
import type { EmployeeAccessSetting, FieldGroup } from "../domain/types";
import type { RoleName } from "@/constants/roles";
import type { Scope } from "@/constants/permissions";

/** すべての列を全員にした設定（固定のルールが設定より優先されることを確かめる） */
const allSetting: EmployeeAccessSetting = {
  basicEdit: "all",
  previousFamilyView: "all",
  previousFamilyEdit: "all",
  contactView: "all",
  contactEdit: "all",
  projectHistoryView: "all",
  projectHistoryEdit: "all",
};

/** 列ごとに違う値にした設定（どの列を読んだかを確かめる） */
const mixedSetting: EmployeeAccessSetting = {
  basicEdit: "own",
  previousFamilyView: "all",
  previousFamilyEdit: "own",
  contactView: "none",
  contactEdit: "all",
  projectHistoryView: "own",
  projectHistoryEdit: "none",
};

describe("groupScopeOf", () => {
  it.each<[string, RoleName, EmployeeAccessSetting, FieldGroup, "view" | "edit", Scope]>([
    ["管理者は設定に関係なく全員（機密の編集も）", "admin", DEFAULT_ACCESS_SETTING, "confidential", "edit", "all"],
    ["管理者は設定に関係なく全員（連絡先の閲覧）", "admin", DEFAULT_ACCESS_SETTING, "contact", "view", "all"],
    ["システム管理者は機密を閲覧できない", "system_admin", allSetting, "confidential", "view", "none"],
    ["システム管理者は機密を編集できない", "system_admin", allSetting, "confidential", "edit", "none"],
    ["システム管理者は機密以外を全員", "system_admin", DEFAULT_ACCESS_SETTING, "previousFamily", "edit", "all"],
    ["機密の閲覧は、設定に関係なく本人", "sales", allSetting, "confidential", "view", "own"],
    ["機密の編集は、設定に関係なく不可", "mentor", allSetting, "confidential", "edit", "none"],
    ["基本情報の閲覧は、設定に関係なく全員", "employee", DEFAULT_ACCESS_SETTING, "basic", "view", "all"],
    ["基本情報の編集は設定の値", "employee", mixedSetting, "basic", "edit", "own"],
    ["前職・家族の閲覧は設定の値", "employee", mixedSetting, "previousFamily", "view", "all"],
    ["前職・家族の編集は設定の値", "employee", mixedSetting, "previousFamily", "edit", "own"],
    ["連絡先の閲覧は設定の値", "sales", mixedSetting, "contact", "view", "none"],
    ["連絡先の編集は設定の値", "sales", mixedSetting, "contact", "edit", "all"],
    ["案件履歴の閲覧は設定の値", "mentor", mixedSetting, "projectHistory", "view", "own"],
    ["案件履歴の編集は設定の値", "mentor", mixedSetting, "projectHistory", "edit", "none"],
  ])("%s", (_, role, setting, group, action, expected) => {
    expect(groupScopeOf(role, setting, group, action)).toBe(expected);
  });
});
