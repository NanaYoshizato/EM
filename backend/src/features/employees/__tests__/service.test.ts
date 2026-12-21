import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  createEmployee,
  updateEmployee,
  getEmployeeDetail,
  getEmployeeList,
  getAccessSettingByUserId,
} from "../service";

// 本物のリポジトリ（Prisma）を読み込まないようにする
vi.mock("../repository", () => ({
  findEmployeeSummaryByUserId: vi.fn(),
  employeeAccessSettingRepository: { findByUserId: vi.fn() },
}));
import { employeeAccessSettingRepository } from "../repository";

import { Gender, Specialty, WorkStatus } from "@prisma/client";
import { EmployeeListQuerySchema, type UpdateEmployeeInput } from "../types/employee.schema";
import {
  ConcurrentUpdateError,
  DuplicateFieldError,
  Employee,
  InvalidSkillIdError,
} from "../domain/employee";
import type {
  EmployeeAccessSetting,
  EmployeeAccessSettingRepository,
  EmployeeDetail,
  EmployeeQueryRepository,
  EmployeeRepository,
  FieldGroup,
} from "../domain/types";
import type { Actor } from "@/constants/permissions";
import type { RoleName } from "@/constants/roles";
import { DEFAULT_ACCESS_SETTING } from "../domain/accessSetting";

/** 操作する人（既存のテストは、権限で止まらない管理者で行う） */
const admin: Actor = { userId: 1, role: "admin", employeeId: 1, firebaseUid: "uid-admin" };
const systemAdmin: Actor = { userId: 2, role: "system_admin", employeeId: 2, firebaseUid: "uid-system-admin" };
const sales: Actor = { userId: 3, role: "sales", employeeId: 3, firebaseUid: "uid-sales" };
const mentor: Actor = { userId: 4, role: "mentor", employeeId: 4, firebaseUid: "uid-mentor" };
const employee: Actor = { userId: 5, role: "employee", employeeId: 5, firebaseUid: "uid-employee" };

/** テスト用の読み取りリポジトリ（ポートを満たす偽物） */
const queryRepository = {
  findDetail: vi.fn<EmployeeQueryRepository["findDetail"]>(),
  findList: vi.fn<EmployeeQueryRepository["findList"]>(),
};

/** テスト用の社員アクセス設定の読み取りリポジトリ（ポートを満たす偽物） */
const accessSettingRepository = {
  findByUserId: vi.fn<EmployeeAccessSettingRepository["findByUserId"]>(),
};

/** 保存後に読み直した社員詳細 */
const savedDetail = { employeeCode: "EMP006", name: "山田太郎" } as EmployeeDetail;

/** テスト用のリポジトリ（ポートを満たす偽物） */
const repository = {
  findLastEmployeeCode: vi.fn<EmployeeRepository["findLastEmployeeCode"]>(),
  findById: vi.fn<EmployeeRepository["findById"]>(),
  insert: vi.fn<EmployeeRepository["insert"]>(),
  update: vi.fn<EmployeeRepository["update"]>(),
};

const baseInput = {
  email: "test@example.com",
  name: "山田太郎",
  furigana: "ヤマダタロウ",
  birthDate: "1990-01-01",
  gender: Gender.MALE,
  specialty: Specialty.UNDECIDED,
  workStatus: WorkStatus.WAITING,
  skills: [],
  projects: [],
};

/** DBから読み込んだ社員（role：アカウントのロール。アカウントが無ければnull） */
const storedEmployee = (role: RoleName | null = "employee") =>
  Employee.reconstruct({
    id: 1,
    version: new Date("2026-10-01T00:00:00Z"),
    employeeCode: "EMP001",
    role,
    profile: {
      name: "山田太郎",
      furigana: "ヤマダタロウ",
      birthDate: "1990-01-01",
      gender: "MALE",
      specialty: "UNDECIDED",
      workStatus: "WAITING",
    },
    skills: [],
    projectHistories: [],
  });

beforeEach(() => {
  vi.clearAllMocks();
  repository.findLastEmployeeCode.mockResolvedValue(null);
  repository.insert.mockResolvedValue(1);
  // clearAllMocksは前のテストで設定した動き（mockRejectedValue等）を消さないので、毎回戻す
  repository.update.mockResolvedValue(undefined);
  queryRepository.findDetail.mockResolvedValue(savedDetail);
  accessSettingRepository.findByUserId.mockResolvedValue(DEFAULT_ACCESS_SETTING);
});

describe("createEmployee", () => {
  it("最大コードの読み込み→社員を作る→DBに保存の順に呼び、決めた社員コードで保存する", async () => {
    repository.findLastEmployeeCode.mockResolvedValue("EMP005");
    repository.insert.mockResolvedValue(6);

    const result = await createEmployee(repository, queryRepository, accessSettingRepository, admin, baseInput);

    expect(result).toEqual({ code: "SUCCESS", employeeId: 6, detail: savedDetail });
    const saved = repository.insert.mock.calls[0]![0];
    expect(saved.employeeCode).toBe("EMP006");
    expect(saved.profile.name).toBe("山田太郎");
    // 登録した人のUIDを、登録者・更新者として渡す
    expect(repository.insert.mock.calls[0]![1]).toBe("uid-admin");
  });

  it("メールアドレス重複時に結果値として返す", async () => {
    repository.insert.mockRejectedValue(new DuplicateFieldError("email"));

    const result = await createEmployee(repository, queryRepository, accessSettingRepository, admin, baseInput);

    expect(result).toEqual({
      code: "DUPLICATE_EMAIL",
      message: "メールアドレスが既に使用されています",
    });
  });

  it("マイナンバー重複時に結果値として返す", async () => {
    repository.insert.mockRejectedValue(new DuplicateFieldError("myNumber"));

    const result = await createEmployee(repository, queryRepository, accessSettingRepository, admin, baseInput);

    expect(result).toEqual({
      code: "DUPLICATE_MY_NUMBER",
      message: "マイナンバーが既に使用されています",
    });
    expect(repository.insert).toHaveBeenCalledTimes(1);
  });

  it("存在しないskillIdの場合、結果値として返す", async () => {
    repository.insert.mockRejectedValue(new InvalidSkillIdError());

    const result = await createEmployee(repository, queryRepository, accessSettingRepository, admin, baseInput);

    expect(result).toEqual({
      code: "INVALID_SKILL_ID",
      message: "指定されたスキルが存在しません",
    });
  });

  it("スキルが重複している場合、DBに保存せずに結果値を返す", async () => {
    const result = await createEmployee(repository, queryRepository, accessSettingRepository, admin, {
      ...baseInput,
      skills: [
        { skillId: 1, years: 1 },
        { skillId: 1, years: 2 },
      ],
    });

    expect(result).toEqual({
      code: "DUPLICATE_SKILL",
      message: "スキルが重複して指定されています",
    });
    expect(repository.insert).not.toHaveBeenCalled();
  });

  it("契約単価の適用開始日が重複している場合、DBに保存せずに結果値を返す", async () => {
    const result = await createEmployee(repository, queryRepository, accessSettingRepository, admin, {
      ...baseInput,
      projects: [
        {
          projectName: "案件A",
          factory: "現場A",
          skills: [],
          startDate: "2026-01-01",
          contracts: [
            { startDate: "2026-01-01", unitPrice: 600000 },
            { startDate: "2026-01-01", unitPrice: 650000 },
          ],
        },
      ],
    });

    expect(result).toEqual({
      code: "DUPLICATE_CONTRACT_START_DATE",
      message: "契約単価の適用開始日が重複して指定されています",
    });
    expect(repository.insert).not.toHaveBeenCalled();
  });

  it("案件履歴の日付が不正な場合、DBに保存せずに結果値を返す", async () => {
    const result = await createEmployee(repository, queryRepository, accessSettingRepository, admin, {
      ...baseInput,
      projects: [
        {
          projectName: "案件A",
          factory: "現場A",
          skills: [],
          startDate: "2026-02-01",
          endDate: "2026-01-01",
          contracts: [],
        },
      ],
    });

    expect(result).toEqual({
      code: "INVALID_DATE_RANGE",
      message: "案件履歴の終了日は開始日以降である必要があります",
    });
    expect(repository.insert).not.toHaveBeenCalled();
  });

  it("社員コードの衝突時はリトライし、再取得した最新コードで採番し直して成功する", async () => {
    repository.findLastEmployeeCode
      .mockResolvedValueOnce("EMP001")
      .mockResolvedValueOnce("EMP002");
    repository.insert
      .mockRejectedValueOnce(new DuplicateFieldError("employeeCode"))
      .mockResolvedValueOnce(3);

    const result = await createEmployee(repository, queryRepository, accessSettingRepository, admin, baseInput);

    expect(result).toEqual({ code: "SUCCESS", employeeId: 3, detail: savedDetail });
    expect(repository.insert.mock.calls[1]![0].employeeCode).toBe("EMP003");
  });

  it("社員コードの衝突が上限回数を超えたら諦めて結果値を返す", async () => {
    repository.insert.mockRejectedValue(new DuplicateFieldError("employeeCode"));

    const result = await createEmployee(repository, queryRepository, accessSettingRepository, admin, baseInput);

    expect(result).toEqual({
      code: "DUPLICATE_EMPLOYEE_CODE",
      message: "社員コードが重複しました。もう一度お試しください",
    });
    expect(repository.insert).toHaveBeenCalledTimes(4);
  });

  it("想定外のエラーはそのまま投げる（controllerで500になる）", async () => {
    repository.findLastEmployeeCode.mockRejectedValue(new Error("DB接続エラー"));

    await expect(createEmployee(repository, queryRepository, accessSettingRepository, admin, baseInput)).rejects.toThrow(
      "DB接続エラー",
    );
  });
});

describe("createEmployee — 保存後の読み直し", () => {
  /** findDetailに渡した「読めるまとまり」 */
  const requestedGroups = () => [...(queryRepository.findDetail.mock.calls[0]?.[1] ?? [])].sort();

  it("保存したidで、登録した人が閲覧できるまとまりだけ読み直す（管理者は5つすべてとロール）", async () => {
    repository.insert.mockResolvedValue(6);

    await createEmployee(repository, queryRepository, accessSettingRepository, admin, baseInput);

    expect(queryRepository.findDetail).toHaveBeenCalledWith(6, expect.any(Set), true);
    expect(requestedGroups()).toEqual(["basic", "confidential", "contact", "previousFamily", "projectHistory"]);
  });

  it("システム管理者が登録した場合、機密とロールは読み直さない（応答ではnullになる）", async () => {
    repository.insert.mockResolvedValue(6);

    await createEmployee(repository, queryRepository, accessSettingRepository, systemAdmin, baseInput);

    expect(queryRepository.findDetail).toHaveBeenCalledWith(6, expect.any(Set), false);
    expect(requestedGroups()).toEqual(["basic", "contact", "previousFamily", "projectHistory"]);
  });

  it("社員アクセス設定は1回だけ読む（読み直しでは読まない）", async () => {
    await createEmployee(repository, queryRepository, accessSettingRepository, admin, baseInput);

    expect(accessSettingRepository.findByUserId).toHaveBeenCalledTimes(1);
    expect(accessSettingRepository.findByUserId).toHaveBeenCalledWith(1);
  });

  it("読み直しに失敗しても、登録は成功として返す（詳細はnull）", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    repository.insert.mockResolvedValue(6);
    queryRepository.findDetail.mockRejectedValue(new Error("DB接続エラー"));

    const result = await createEmployee(repository, queryRepository, accessSettingRepository, admin, baseInput);

    expect(result).toEqual({ code: "SUCCESS", employeeId: 6, detail: null });
    vi.mocked(console.error).mockRestore();
  });

  it("登録できなかった場合は読み直さない", async () => {
    repository.insert.mockRejectedValue(new DuplicateFieldError("email"));

    await createEmployee(repository, queryRepository, accessSettingRepository, admin, baseInput);

    expect(queryRepository.findDetail).not.toHaveBeenCalled();
  });

  it("権限が無い場合は読み直さない", async () => {
    await createEmployee(repository, queryRepository, accessSettingRepository, sales, baseInput);

    expect(queryRepository.findDetail).not.toHaveBeenCalled();
  });
});

describe("updateEmployee — 保存後の読み直し", () => {
  beforeEach(() => {
    repository.findById.mockResolvedValue(storedEmployee());
  });

  it("更新した社員のidで読み直して返す", async () => {
    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, admin, 1, { name: "山田花子" });

    expect(queryRepository.findDetail).toHaveBeenCalledWith(1, expect.any(Set), true);
    expect(result).toEqual({ code: "SUCCESS", detail: savedDetail });
    // 更新した人のUIDを、更新者として渡す
    expect(repository.update.mock.calls[0]![1]).toBe("uid-admin");
  });

  it("社員が見つからない場合は読み直さない", async () => {
    repository.findById.mockResolvedValue(null);

    await updateEmployee(repository, queryRepository, accessSettingRepository, admin, 999, { name: "山田花子" });

    expect(queryRepository.findDetail).not.toHaveBeenCalled();
  });
});

describe("updateEmployee", () => {
  beforeEach(() => {
    repository.findById.mockResolvedValue(storedEmployee());
  });

  it("DBから読み込む→変更→DBに保存する", async () => {
    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, admin, 1, { name: "山田花子" });

    expect(result).toEqual({ code: "SUCCESS", detail: savedDetail });
    expect(repository.findById).toHaveBeenCalledWith(1);
    const saved = repository.update.mock.calls[0]![0];
    expect(saved.profile.name).toBe("山田花子");
  });

  it("メールアドレスを変えて保存する", async () => {
    await updateEmployee(repository, queryRepository, accessSettingRepository, admin, 1, { email: "new@example.com" });

    const saved = repository.update.mock.calls[0]![0];
    expect(saved.profile.email).toBe("new@example.com");
  });

  it("メールアドレス重複時に結果値として返す", async () => {
    repository.update.mockRejectedValue(new DuplicateFieldError("email"));

    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, admin, 1, { email: "dup@example.com" });

    expect(result).toEqual({ code: "DUPLICATE_EMAIL", message: "メールアドレスが既に使用されています" });
    // 衝突ではないので、やり直さない
    expect(repository.update).toHaveBeenCalledTimes(1);
    expect(queryRepository.findDetail).not.toHaveBeenCalled();
  });

  it("読み込み後に他の更新が入っていたら、読み込み直してやり直す", async () => {
    repository.update
      .mockRejectedValueOnce(new ConcurrentUpdateError())
      .mockResolvedValueOnce(undefined);

    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, admin, 1, { name: "山田花子" });

    expect(result).toEqual({ code: "SUCCESS", detail: savedDetail });
    expect(repository.findById).toHaveBeenCalledTimes(2);
  });

  it("やり直しても衝突が続く場合、上限回数で諦めてCONFLICTを返す", async () => {
    repository.update.mockRejectedValue(new ConcurrentUpdateError());

    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, admin, 1, { name: "山田花子" });

    expect(result).toEqual({
      code: "CONFLICT",
      message: "他の更新と競合しました。もう一度お試しください",
    });
    expect(repository.update).toHaveBeenCalledTimes(4);
  });

  it("やり直す間に社員が削除されていた場合、NOT_FOUNDを返す", async () => {
    repository.findById
      .mockResolvedValueOnce(storedEmployee())
      .mockResolvedValueOnce(null);
    repository.update.mockRejectedValueOnce(new ConcurrentUpdateError());

    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, admin, 1, { name: "山田花子" });

    expect(result).toEqual({ code: "NOT_FOUND" });
  });

  it("存在しない社員の場合、NOT_FOUNDを返し更新しない", async () => {
    repository.findById.mockResolvedValue(null);

    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, admin, 999, { name: "山田花子" });

    expect(result).toEqual({ code: "NOT_FOUND" });
    expect(repository.update).not.toHaveBeenCalled();
  });

  it("前職の日付が保存済みの値と合わせて不正な場合、更新せずに結果値を返す", async () => {
    repository.findById.mockResolvedValue(
      Employee.reconstruct({
        id: 1,
        version: new Date("2026-10-01T00:00:00Z"),
        employeeCode: "EMP001",
        role: "employee",
        profile: {
          name: "山田太郎",
          furigana: "ヤマダタロウ",
          birthDate: "1990-01-01",
          gender: "MALE",
          specialty: "UNDECIDED",
          workStatus: "WAITING",
          previousCompany1StartDate: "2020-02-01",
        },
        skills: [],
        projectHistories: [],
      }),
    );

    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, admin, 1, {
      previousCompany1EndDate: "2020-01-01",
    });

    expect(result).toEqual({
      code: "INVALID_DATE_RANGE",
      message: "前職1社目の終了日は開始日以降である必要があります",
    });
    expect(repository.update).not.toHaveBeenCalled();
  });

  it("存在しないskillIdの場合、結果値として返す", async () => {
    repository.update.mockRejectedValue(new InvalidSkillIdError());

    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, admin, 1, {
      skills: [{ skillId: 999, years: 1 }],
    });

    expect(result).toEqual({
      code: "INVALID_SKILL_ID",
      message: "指定されたスキルが存在しません",
    });
  });

  it("スキルが重複している場合、DBに保存せずに結果値を返す", async () => {
    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, admin, 1, {
      skills: [
        { skillId: 2, years: 1 },
        { skillId: 2, years: 2 },
      ],
    });

    expect(result).toEqual({
      code: "DUPLICATE_SKILL",
      message: "スキルが重複して指定されています",
    });
    expect(repository.update).not.toHaveBeenCalled();
  });

  it("契約単価の適用開始日が重複している場合、DBに保存せずに結果値を返す", async () => {
    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, admin, 1, {
      projects: [
        {
          projectName: "案件A",
          factory: "現場A",
          skills: [],
          startDate: "2026-01-01",
          contracts: [
            { startDate: "2026-01-01", unitPrice: 600000 },
            { startDate: "2026-01-01", unitPrice: 650000 },
          ],
        },
      ],
    });

    expect(result).toEqual({
      code: "DUPLICATE_CONTRACT_START_DATE",
      message: "契約単価の適用開始日が重複して指定されています",
    });
    expect(repository.update).not.toHaveBeenCalled();
  });
});

describe("createEmployee — 権限", () => {
  it.each([
    ["管理者（機密あり）", "SUCCESS", admin, { ...baseInput, myNumber: "123456789012" }],
    ["システム管理者", "SUCCESS", systemAdmin, baseInput],
    ["システム管理者（機密あり）", "FORBIDDEN", systemAdmin, { ...baseInput, myNumber: "123456789012" }],
    ["営業", "FORBIDDEN", sales, baseInput],
    ["メンター", "FORBIDDEN", mentor, baseInput],
    ["一般社員", "FORBIDDEN", employee, baseInput],
  ])("%s が登録すると %s", async (_, expected, actor, data) => {
    const result = await createEmployee(repository, queryRepository, accessSettingRepository, actor, data);

    expect(result.code).toBe(expected);
  });

  it("登録したばかりの社員はアカウントが無いので、ロール無し（null）で保存する", async () => {
    await createEmployee(repository, queryRepository, accessSettingRepository, admin, baseInput);

    expect(repository.insert.mock.calls[0]![0].role).toBeNull();
  });

  it("権限が無い場合、DBを読む前に止める", async () => {
    await createEmployee(repository, queryRepository, accessSettingRepository, sales, baseInput);

    expect(accessSettingRepository.findByUserId).not.toHaveBeenCalled();
    expect(repository.findLastEmployeeCode).not.toHaveBeenCalled();
    expect(repository.insert).not.toHaveBeenCalled();
  });
});

describe("updateEmployee — 権限", () => {
  /** 連絡先・前職と家族・案件履歴を全員分編集できる設定 */
  const editsAll: EmployeeAccessSetting = {
    ...DEFAULT_ACCESS_SETTING,
    basicEdit: "all",
    previousFamilyEdit: "all",
    contactEdit: "all",
    projectHistoryEdit: "all",
  };
  /** 連絡先・前職と家族・案件履歴を本人の分だけ編集できる設定 */
  const editsOwn: EmployeeAccessSetting = {
    ...DEFAULT_ACCESS_SETTING,
    basicEdit: "own",
    previousFamilyEdit: "own",
    contactEdit: "own",
    projectHistoryEdit: "own",
  };

  beforeEach(() => {
    repository.findById.mockResolvedValue(storedEmployee());
  });

  it.each<[string, string, Actor, EmployeeAccessSetting, UpdateEmployeeInput]>([
    ["管理者・機密", "SUCCESS", admin, DEFAULT_ACCESS_SETTING, { salaryAccount: "口座" }],
    ["システム管理者・基本情報", "SUCCESS", systemAdmin, DEFAULT_ACCESS_SETTING, { workStatus: "WORKING" }],
    ["システム管理者・前職と家族", "SUCCESS", systemAdmin, DEFAULT_ACCESS_SETTING, { hasSpouse: true }],
    ["システム管理者・連絡先", "SUCCESS", systemAdmin, DEFAULT_ACCESS_SETTING, { postalCode: "1000001" }],
    ["システム管理者・案件履歴", "SUCCESS", systemAdmin, DEFAULT_ACCESS_SETTING, { projects: [] }],
    ["システム管理者・機密", "FORBIDDEN", systemAdmin, DEFAULT_ACCESS_SETTING, { salaryAccount: "口座" }],
    ["システム管理者・基本情報と機密", "FORBIDDEN", systemAdmin, DEFAULT_ACCESS_SETTING, { name: "山田花子", salaryAccount: "口座" }],
    ["設定が既定値（編集は不可）・基本情報", "FORBIDDEN", mentor, DEFAULT_ACCESS_SETTING, { name: "山田花子" }],
    ["設定が全員・基本情報", "SUCCESS", mentor, editsAll, { name: "山田花子" }],
    ["設定が全員・前職と家族", "SUCCESS", sales, editsAll, { previousCompany1Name: "前職A" }],
    ["設定が全員・連絡先", "SUCCESS", sales, editsAll, { postalCode: "1000001" }],
    ["設定が全員・案件履歴", "SUCCESS", sales, editsAll, { projects: [] }],
    ["設定が全員でも機密は不可", "FORBIDDEN", sales, editsAll, { salaryAccount: "口座" }],
    ["設定が本人・他人の連絡先", "FORBIDDEN", employee, editsOwn, { postalCode: "1000001" }],
    ["設定が全員・メールアドレス（連絡先）", "SUCCESS", sales, editsAll, { email: "new@example.com" }],
    ["設定が既定値・メールアドレス（連絡先）", "FORBIDDEN", mentor, DEFAULT_ACCESS_SETTING, { email: "new@example.com" }],
  ])("%s を更新すると %s", async (_, expected, actor, setting, data) => {
    accessSettingRepository.findByUserId.mockResolvedValue(setting);

    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, actor, 1, data);

    expect(result.code).toBe(expected);
  });

  it.each<[string, string, Actor]>([
    ["管理者", "SUCCESS", admin],
    ["システム管理者", "FORBIDDEN", systemAdmin],
    ["一般社員（本人の分も）", "FORBIDDEN", employee],
  ])("ロールを変えられるのは管理者だけ（%s は %s）", async (_, expected, actor) => {
    accessSettingRepository.findByUserId.mockResolvedValue(editsAll);

    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, actor, actor.employeeId ?? 1, { role: "mentor" });

    expect(result.code).toBe(expected);
  });

  it("管理者が送ったロールを社員に持たせて保存する", async () => {
    await updateEmployee(repository, queryRepository, accessSettingRepository, admin, 1, { role: "mentor" });

    const saved = repository.update.mock.calls[0]![0];
    expect(saved.role).toBe("mentor");
    expect(saved.roleChanged).toBe(true);
  });

  it("アカウントが無い社員のロールを変えようとした場合、NO_ACCOUNTを返し保存しない", async () => {
    repository.findById.mockResolvedValue(storedEmployee(null));

    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, admin, 1, { role: "mentor" });

    expect(result).toEqual({ code: "NO_ACCOUNT", message: "アカウントが無い社員のロールは変更できません" });
    expect(repository.update).not.toHaveBeenCalled();
  });

  it("設定が本人なら、自分の社員は編集できる", async () => {
    accessSettingRepository.findByUserId.mockResolvedValue(editsOwn);

    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, employee, 5, {
      postalCode: "1000001",
      projects: [],
    });

    expect(result.code).toBe("SUCCESS");
  });

  it("設定が本人なら、自分のメールアドレスを変えて保存できる", async () => {
    accessSettingRepository.findByUserId.mockResolvedValue(editsOwn);

    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, employee, 5, { email: "me@example.com" });

    expect(result.code).toBe("SUCCESS");
    expect(repository.update.mock.calls[0]![0].profile.email).toBe("me@example.com");
  });

  it("ログインした人の設定を読んで判定する", async () => {
    await updateEmployee(repository, queryRepository, accessSettingRepository, mentor, 1, { name: "山田花子" });

    expect(accessSettingRepository.findByUserId).toHaveBeenCalledWith(4);
  });

  it("社員アクセス設定は1回だけ読む（衝突でやり直しても、読み直しでも読まない）", async () => {
    repository.update.mockRejectedValueOnce(new ConcurrentUpdateError());

    const result = await updateEmployee(repository, queryRepository, accessSettingRepository, admin, 1, { name: "山田花子" });

    expect(result.code).toBe("SUCCESS");
    expect(repository.update).toHaveBeenCalledTimes(2);
    expect(accessSettingRepository.findByUserId).toHaveBeenCalledTimes(1);
  });

  it("権限が無い場合、社員を読む前に止める", async () => {
    await updateEmployee(repository, queryRepository, accessSettingRepository, systemAdmin, 1, { salaryAccount: "口座" });

    expect(repository.findById).not.toHaveBeenCalled();
    expect(repository.update).not.toHaveBeenCalled();
  });
});

describe("getEmployeeDetail — 権限", () => {
  const detail = { name: "山田太郎" } as EmployeeDetail;
  /** 本人以外の社員のid */
  const otherId = 9;
  /** 閲覧をすべて全員にした設定 */
  const viewsAll: EmployeeAccessSetting = {
    ...DEFAULT_ACCESS_SETTING,
    previousFamilyView: "all",
    contactView: "all",
    projectHistoryView: "all",
  };

  beforeEach(() => {
    queryRepository.findDetail.mockResolvedValue(detail);
  });

  /** findDetailに渡した「閲覧できるまとまり」 */
  const requestedGroups = () => [...(queryRepository.findDetail.mock.calls[0]?.[1] ?? [])].sort();

  it.each<[string, Actor, EmployeeAccessSetting, number, FieldGroup[]]>([
    ["管理者", admin, DEFAULT_ACCESS_SETTING, otherId, ["basic", "confidential", "contact", "previousFamily", "projectHistory"]],
    ["システム管理者", systemAdmin, DEFAULT_ACCESS_SETTING, otherId, ["basic", "contact", "previousFamily", "projectHistory"]],
    ["設定が既定値（本人）・自分", employee, DEFAULT_ACCESS_SETTING, 5, ["basic", "confidential", "contact", "previousFamily", "projectHistory"]],
    ["設定が既定値（本人）・他人は基本情報だけ", employee, DEFAULT_ACCESS_SETTING, otherId, ["basic"]],
    ["営業・他人は基本情報だけ", sales, DEFAULT_ACCESS_SETTING, otherId, ["basic"]],
    ["設定が全員・他人は機密以外", mentor, viewsAll, otherId, ["basic", "contact", "previousFamily", "projectHistory"]],
    ["連絡先だけ全員・他人", sales, { ...DEFAULT_ACCESS_SETTING, contactView: "all" }, otherId, ["basic", "contact"]],
    ["設定が不可・自分でも基本情報と機密だけ", employee, { ...DEFAULT_ACCESS_SETTING, previousFamilyView: "none", contactView: "none", projectHistoryView: "none" }, 5, ["basic", "confidential"]],
    ["社員が紐づいていないアカウントは基本情報だけ", { userId: 6, role: "employee", employeeId: null, firebaseUid: "uid-6" }, DEFAULT_ACCESS_SETTING, otherId, ["basic"]],
  ])("%s は閲覧できるまとまりだけをDBから読む", async (_, actor, setting, employeeId, groups) => {
    accessSettingRepository.findByUserId.mockResolvedValue(setting);

    const result = await getEmployeeDetail(queryRepository, accessSettingRepository, actor, employeeId);

    expect(result).toEqual({ code: "SUCCESS", detail });
    expect(accessSettingRepository.findByUserId).toHaveBeenCalledWith(actor.userId);
    expect(queryRepository.findDetail).toHaveBeenCalledWith(employeeId, expect.any(Set), expect.any(Boolean));
    expect(requestedGroups()).toEqual(groups);
  });

  it.each<[string, Actor, boolean]>([
    ["管理者", admin, true],
    ["システム管理者", systemAdmin, false],
    ["営業", sales, false],
    ["メンター", mentor, false],
    ["一般社員", employee, false],
  ])("ロールは編集できる人にだけ返す（%s は %s）", async (_, actor, readsRole) => {
    await getEmployeeDetail(queryRepository, accessSettingRepository, actor, otherId);

    expect(queryRepository.findDetail.mock.calls[0]?.[2]).toBe(readsRole);
  });

  it("社員アクセス設定は1回だけ読む", async () => {
    await getEmployeeDetail(queryRepository, accessSettingRepository, employee, otherId);

    expect(accessSettingRepository.findByUserId).toHaveBeenCalledTimes(1);
  });

  it("存在しない・論理削除済みの社員は NOT_FOUND", async () => {
    queryRepository.findDetail.mockResolvedValue(null);

    const result = await getEmployeeDetail(queryRepository, accessSettingRepository, admin, 999);

    expect(result.code).toBe("NOT_FOUND");
  });
});

describe("getEmployeeList", () => {
  /** 検索条件（URLのクエリをZodで検証した後の形。既定値も入る） */
  const queryOf = (params: Record<string, string> = {}) => EmployeeListQuerySchema.parse(params);

  /** findListに渡した検索条件 */
  const conditionArg = () => queryRepository.findList.mock.calls[0]?.[0];

  const item = {
    employeeId: 1,
    employeeCode: "EMP001",
    name: "山田太郎",
    furigana: "ヤマダタロウ",
    specialty: "BE" as const,
    joinDate: "2026-04",
    skills: ["TypeScript"],
  };

  beforeEach(() => {
    queryRepository.findList.mockResolvedValue({ items: [item], total: 1 });
  });

  it("指定が無ければ、入社年月の新しい順・1ページ目・12件で読む", async () => {
    await getEmployeeList(queryRepository, queryOf());

    expect(conditionArg()).toEqual({
      employeeCode: undefined,
      name: undefined,
      specialty: undefined,
      workStatus: undefined,
      skillIds: undefined,
      joinedMonth: undefined,
      sort: "desc",
      page: 1,
      limit: 12,
    });
  });

  it("クエリの名前を検索条件の名前に置き換え、スキルIDは数値の配列にする", async () => {
    await getEmployeeList(
      queryRepository,
      queryOf({
        employeeCode: "EMP",
        name: "やまだ",
        specialtyFilter: "FE",
        workStatusFilter: "WAITING",
        skillsFilter: "3,12",
        sort: "asc",
        page: "2",
        limit: "20",
      }),
    );

    expect(conditionArg()).toMatchObject({
      employeeCode: "EMP",
      name: "やまだ",
      specialty: "FE",
      workStatus: "WAITING",
      skillIds: [3, 12],
      sort: "asc",
      page: 2,
      limit: 20,
    });
  });

  it("専門領域・稼働ステータスの「all」は条件なしとして読む", async () => {
    await getEmployeeList(queryRepository, queryOf({ specialtyFilter: "all", workStatusFilter: "all" }));

    expect(conditionArg()).toMatchObject({ specialty: undefined, workStatus: undefined });
  });

  it("ページ情報を付けて返す（該当25件・12件ずつなら3ページ）", async () => {
    queryRepository.findList.mockResolvedValue({ items: [item], total: 25 });

    const result = await getEmployeeList(queryRepository, queryOf({ page: "3" }));

    expect(result).toEqual({
      code: "SUCCESS",
      page: { items: [item], total: 25, currentPage: 3, totalPage: 3 },
    });
  });

  it("件数とページがずれても（最後のページより後を指定しても）エラーにせず、空の一覧を返す", async () => {
    queryRepository.findList.mockResolvedValue({ items: [], total: 13 });

    const result = await getEmployeeList(queryRepository, queryOf({ page: "3" }));

    expect(result).toEqual({
      code: "SUCCESS",
      page: { items: [], total: 13, currentPage: 3, totalPage: 2 },
    });
  });

  it("該当が0件でも総ページ数は1", async () => {
    queryRepository.findList.mockResolvedValue({ items: [], total: 0 });

    const result = await getEmployeeList(queryRepository, queryOf());

    expect(result).toEqual({
      code: "SUCCESS",
      page: { items: [], total: 0, currentPage: 1, totalPage: 1 },
    });
  });

  it.each([
    ["日本時間で月の初日の0時（UTCではまだ前月）", "2026-11-30T15:00:00Z", "2026-12"],
    ["日本時間で月末の23時59分", "2026-11-30T14:59:00Z", "2026-11"],
  ])("今月入社（monthly=true）は、%sでも日本時間の月で絞り込む", async (_, now, month) => {
    await getEmployeeList(queryRepository, queryOf({ monthly: "true" }), new Date(now));

    expect(conditionArg()?.joinedMonth).toBe(month);
  });

  it("monthly=falseなら入社月で絞り込まない", async () => {
    await getEmployeeList(queryRepository, queryOf({ monthly: "false" }));

    expect(conditionArg()?.joinedMonth).toBeUndefined();
  });

  it("権限の判定をしない（稼働ステータスでの絞り込みも、誰でもできる）", async () => {
    const result = await getEmployeeList(queryRepository, queryOf({ workStatusFilter: "WAITING" }));

    expect(result.code).toBe("SUCCESS");
    expect(conditionArg()?.workStatus).toBe("WAITING");
  });
});

describe("getAccessSettingByUserId（/meで返す範囲）", () => {
  beforeEach(() => {
    vi.mocked(employeeAccessSettingRepository.findByUserId).mockResolvedValue({
      ...DEFAULT_ACCESS_SETTING,
      contactView: "all",
      projectHistoryEdit: "own",
    });
  });

  it("固定のルールを当てはめた後の範囲を、まとまりごとに返す", async () => {
    const result = await getAccessSettingByUserId(3, "sales");

    expect(employeeAccessSettingRepository.findByUserId).toHaveBeenCalledWith(3);
    expect(result).toEqual({
      basic: { view: "all", edit: "none" },
      previousFamily: { view: "own", edit: "none" },
      contact: { view: "all", edit: "none" },
      projectHistory: { view: "own", edit: "own" },
      confidential: { view: "own", edit: "none" },
    });
  });

  it("管理者は設定に関係なく、すべて全員", async () => {
    const result = await getAccessSettingByUserId(1, "admin");

    for (const access of Object.values(result)) {
      expect(access).toEqual({ view: "all", edit: "all" });
    }
  });
});
