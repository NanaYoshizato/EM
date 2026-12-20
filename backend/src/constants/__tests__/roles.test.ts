import { describe, it, expect } from "vitest";
import { ROLES, ROLE_ID, ROLE_NAMES, roleNameOf } from "../roles";

describe("roleNameOf", () => {
  it.each([
    [1, "admin"],
    [2, "system_admin"],
    [3, "sales"],
    [4, "mentor"],
    [5, "employee"],
  ])("id %i は %s", (id, name) => {
    expect(roleNameOf(id)).toBe(name);
  });

  it.each([0, 6, -1])("知らないid %i は例外にする（DBとコードのずれ）", (id) => {
    expect(() => roleNameOf(id)).toThrow("不明なロールidです");
  });

  it("ROLE_IDと逆向きで一致する", () => {
    for (const name of ROLE_NAMES) {
      expect(roleNameOf(ROLE_ID[name])).toBe(name);
    }
  });
});

describe("ROLES（Roleマスタの行データ）", () => {
  it("idと表示名だけを持つ（ロール名はDBに持たない）", () => {
    expect(ROLES).toEqual([
      { id: 1, label: "管理者" },
      { id: 2, label: "システム管理者" },
      { id: 3, label: "営業担当" },
      { id: 4, label: "メンター" },
      { id: 5, label: "一般社員" },
    ]);
  });
});
