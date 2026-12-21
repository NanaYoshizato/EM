import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/firebase", () => ({ authAdmin: { verifySessionCookie: vi.fn() } }));
vi.mock("../repository", () => ({ findUserByFirebaseUid: vi.fn() }));
vi.mock("../../employees/service", () => ({
  getEmployeeSummaryByUserId: vi.fn(),
  getAccessSettingByUserId: vi.fn(),
}));

import { meService } from "../service";
import { authAdmin } from "@/lib/firebase";
import { findUserByFirebaseUid } from "../repository";
import { getAccessSettingByUserId, getEmployeeSummaryByUserId } from "../../employees/service";

/** getAccessSettingByUserIdが返す範囲 */
const accessSetting = {
  basic: { view: "all", edit: "none" },
  previousFamily: { view: "own", edit: "none" },
  contact: { view: "all", edit: "none" },
  projectHistory: { view: "own", edit: "none" },
  confidential: { view: "own", edit: "none" },
} as const;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(authAdmin.verifySessionCookie).mockResolvedValue({ sub: "uid-3" } as never);
  vi.mocked(findUserByFirebaseUid).mockResolvedValue({
    id: 3,
    firebaseUid: "uid-3",
    isDelete: false,
    roleId: 3,
    role: { id: 3, label: "営業担当" },
    employee: null,
  } as never);
  vi.mocked(getEmployeeSummaryByUserId).mockResolvedValue(null);
  vi.mocked(getAccessSettingByUserId).mockResolvedValue(accessSetting);
});

describe("meService", () => {
  it("ログインしたアカウントのidとロールで範囲を求め、accessSettingとして返す", async () => {
    const me = await meService("session-cookie");

    expect(getAccessSettingByUserId).toHaveBeenCalledWith(3, "sales");
    expect(me).toEqual({
      role: "sales",
      roleLabel: "営業担当",
      employee: null,
      accessSetting,
    });
    // ログインのメールアドレスは認証サービスが持つので、DBからは返さない
    expect(me).not.toHaveProperty("email");
  });

  it("ログインしていなければ、範囲を求めずnullを返す", async () => {
    expect(await meService(undefined)).toBeNull();
    expect(getAccessSettingByUserId).not.toHaveBeenCalled();
  });
});
