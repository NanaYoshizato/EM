import { describe, it, expect } from "vitest";
import {
  DuplicateContractStartDateError,
  DuplicateFieldError,
  DuplicateSkillError,
  Employee,
  EmployeeError,
  ProjectHistory,
  InvalidDateRangeError,
  isOngoing,
  NoAccountError,
  todayInJst,
} from "../domain/employee";

describe("Employee.nextEmployeeCode", () => {
  it("直前のコードが無い場合、EMP001を返す", () => {
    expect(Employee.nextEmployeeCode(null)).toBe("EMP001");
  });

  it("直前のコードの次の番号を3桁ゼロ埋めで返す", () => {
    expect(Employee.nextEmployeeCode("EMP005")).toBe("EMP006");
  });

  it("3桁を超える場合はそのまま桁数が増える", () => {
    expect(Employee.nextEmployeeCode("EMP999")).toBe("EMP1000");
  });

  it("EMPで始まらない不正な形式の場合は例外を投げる", () => {
    expect(() => Employee.nextEmployeeCode("XXX001")).toThrow(
      "不正な社員コード形式です: XXX001",
    );
  });
});

describe("案件に参画中か（isOngoing）・日本時間の今日（todayInJst）", () => {
  it.each([
    ["終了日が無い", null, true],
    ["終了日が今日", "2026-12-21", true],
    ["終了日が明日以降", "2026-12-22", true],
    ["終了日が昨日以前", "2026-12-20", false],
  ])("%s → %s", (_, endDate, expected) => {
    expect(isOngoing(endDate, "2026-12-21")).toBe(expected);
  });

  it.each([
    ["UTCの14:59（日本時間23:59）は同じ日", "2026-12-20T14:59:59Z", "2026-12-20"],
    ["UTCの15:00（日本時間の翌日0:00）は翌日", "2026-12-20T15:00:00Z", "2026-12-21"],
  ])("%s", (_, now, expected) => {
    expect(todayInJst(new Date(now))).toBe(expected);
  });
});

describe("ProjectHistory.create", () => {
  const base = {
    projectName: "案件A",
    factory: "現場A",
    skills: [1, 2],
    contracts: [],
  };

  it("endDateが無い場合は生成できる", () => {
    const history = ProjectHistory.create({ ...base, startDate: "2026-01-01" });
    expect(history.startDate).toBe("2026-01-01");
    expect(history.endDate).toBeUndefined();
  });

  it("endDateがstartDateより後の場合は生成できる", () => {
    const history = ProjectHistory.create({
      ...base,
      startDate: "2026-01-01",
      endDate: "2026-02-01",
    });
    expect(history.endDate).toBe("2026-02-01");
  });

  it("endDateがstartDateより前の場合、InvalidDateRangeErrorを投げる", () => {
    expect(() =>
      ProjectHistory.create({
        ...base,
        startDate: "2026-02-01",
        endDate: "2026-01-01",
      }),
    ).toThrow(InvalidDateRangeError);
  });

  it("endDateとstartDateが同じ場合は許容する（即日参入・即日終了）", () => {
    expect(() =>
      ProjectHistory.create({
        ...base,
        startDate: "2026-01-01",
        endDate: "2026-01-01",
      }),
    ).not.toThrow();
  });

  it("skillIds・contractsがそのまま保持される", () => {
    const history = ProjectHistory.create({
      ...base,
      startDate: "2026-01-01",
      contracts: [{ startDate: "2026-01-01", unitPrice: 600000 }],
    });
    expect(history.skillIds).toEqual([1, 2]);
    expect(history.contracts).toEqual([
      { startDate: "2026-01-01", unitPrice: 600000 },
    ]);
  });

  it("skillsが重複している場合は例外を投げる", () => {
    expect(() =>
      ProjectHistory.create({ ...base, skills: [1, 1], startDate: "2026-01-01" }),
    ).toThrow(DuplicateSkillError);
  });

  it("契約単価の適用開始日が重複している場合は例外を投げる", () => {
    expect(() =>
      ProjectHistory.create({
        ...base,
        startDate: "2026-01-01",
        contracts: [
          { startDate: "2026-01-01", unitPrice: 600000 },
          { startDate: "2026-01-01", unitPrice: 650000 },
        ],
      }),
    ).toThrow(DuplicateContractStartDateError);
  });

  it("稼働中でも、過去の終了日を受理する", () => {
    expect(() =>
      ProjectHistory.create({
        ...base,
        startDate: "2020-01-01",
        endDate: "2020-02-01",
      }),
    ).not.toThrow();
  });
});

describe("Employee.assertValidPreviousCompanyDates", () => {
  it("何も指定が無ければ何もしない", () => {
    expect(() => Employee.assertValidPreviousCompanyDates({})).not.toThrow();
  });

  it("開始日だけ・終了日だけの片方欠けはチェックしない", () => {
    expect(() =>
      Employee.assertValidPreviousCompanyDates({
        previousCompany1StartDate: "2020-01-01",
      }),
    ).not.toThrow();
  });

  it("前職1社目の開始日＞終了日の場合、ラベル付きでエラーを投げる", () => {
    expect(() =>
      Employee.assertValidPreviousCompanyDates({
        previousCompany1StartDate: "2020-02-01",
        previousCompany1EndDate: "2020-01-01",
      }),
    ).toThrow("前職1社目の終了日は開始日以降である必要があります");
  });

  it("前職2・3社目もそれぞれ独立してチェックする", () => {
    expect(() =>
      Employee.assertValidPreviousCompanyDates({
        previousCompany2StartDate: "2020-02-01",
        previousCompany2EndDate: "2020-01-01",
      }),
    ).toThrow("前職2社目の終了日は開始日以降である必要があります");

    expect(() =>
      Employee.assertValidPreviousCompanyDates({
        previousCompany3StartDate: "2020-02-01",
        previousCompany3EndDate: "2020-01-01",
      }),
    ).toThrow("前職3社目の終了日は開始日以降である必要があります");
  });
});

const baseProfile = {
  name: "山田太郎",
  furigana: "ヤマダタロウ",
  birthDate: "1990-01-01",
  gender: "MALE",
  specialty: "UNDECIDED",
  workStatus: "WAITING",
} as const;

describe("Employee.create", () => {
  const baseData = {
    ...baseProfile,
    skills: [],
    projects: [],
  };

  it("直前の社員コードから次の社員コードを採番する", () => {
    const employee = Employee.create(baseData, "EMP005");
    expect(employee.employeeCode).toBe("EMP006");
  });

  it("直前の社員コードが無い場合、EMP001になる", () => {
    const employee = Employee.create(baseData, null);
    expect(employee.employeeCode).toBe("EMP001");
  });

  it("hasSpouse等が未指定の場合はundefinedのまま", () => {
    const employee = Employee.create(baseData, null);
    expect(employee.profile.hasSpouse).toBeUndefined();
    expect(employee.profile.hasChildren).toBeUndefined();
    expect(employee.profile.hasDependents).toBeUndefined();
  });

  it("idはnull（未登録）になる", () => {
    const employee = Employee.create(baseData, null);
    expect(employee.id).toBeNull();
  });

  it("基本情報・スキルを保持する", () => {
    const employee = Employee.create(
      { ...baseData, email: "a@example.com", skills: [{ skillId: 1, years: 2 }] },
      null,
    );
    expect(employee.profile.name).toBe("山田太郎");
    expect(employee.profile.email).toBe("a@example.com");
    expect(employee.skills).toEqual([{ skillId: 1, years: 2 }]);
  });

  it("hasSpouse等の家族の有無をbooleanのまま保持する", () => {
    const employee = Employee.create(
      { ...baseData, hasSpouse: true, hasChildren: false },
      null,
    );
    expect(employee.profile.hasSpouse).toBe(true);
    expect(employee.profile.hasChildren).toBe(false);
  });

  it("projectsをProjectHistoryの配列として保持する", () => {
    const employee = Employee.create(
      {
        ...baseData,
        projects: [
          {
            projectName: "案件A",
            factory: "現場A",
            skills: [1],
            startDate: "2026-01-01",
            contracts: [],
          },
        ],
      },
      null,
    );
    expect(employee.projectHistories).toHaveLength(1);
    expect(employee.projectHistories[0]).toBeInstanceOf(ProjectHistory);
    expect(employee.projectHistories[0]!.projectName).toBe("案件A");
  });

  it("案件履歴の日付が不正な場合、生成時にInvalidDateRangeErrorを投げる", () => {
    expect(() =>
      Employee.create(
        {
          ...baseData,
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
        },
        null,
      ),
    ).toThrow(InvalidDateRangeError);
  });

  it("前職の日付が不正な場合、生成時にInvalidDateRangeErrorを投げる", () => {
    expect(() =>
      Employee.create(
        {
          ...baseData,
          previousCompany1StartDate: "2020-02-01",
          previousCompany1EndDate: "2020-01-01",
        },
        null,
      ),
    ).toThrow(InvalidDateRangeError);
  });

  it("skillsが重複している場合、生成時に例外を投げる", () => {
    expect(() =>
      Employee.create(
        { ...baseData, skills: [{ skillId: 1, years: 1 }, { skillId: 1, years: 2 }] },
        null,
      ),
    ).toThrow(DuplicateSkillError);
  });
});

describe("Employee — ロール", () => {
  const baseData = { ...baseProfile, skills: [], projects: [] };
  /** DBから読み込んだ社員（role：アカウントのロール。アカウントが無ければnull） */
  const restore = (role: "employee" | null) =>
    Employee.reconstruct({
      id: 1,
      version: new Date("2026-10-01T00:00:00Z"),
      employeeCode: "EMP001",
      role,
      profile: baseProfile,
      skills: [],
      projectHistories: [],
    });

  it("登録したばかりの社員はアカウントが無いので、ロールはnull", () => {
    const employee = Employee.create(baseData, null);

    expect(employee.role).toBeNull();
    expect(employee.profile).not.toHaveProperty("role");
  });

  it("アカウントがある社員は、更新でロールを送ったときだけ変え、変えたことを覚える", () => {
    const employee = restore("employee");
    employee.update({ name: "山田花子" });
    expect(employee.roleChanged).toBe(false);

    employee.update({ role: "mentor" });

    expect(employee.role).toBe("mentor");
    expect(employee.roleChanged).toBe(true);
    expect(employee.profile).not.toHaveProperty("role");
  });

  it("アカウントが無い社員のロールを変えようとするとエラーになり、一緒に送った項目も変えない", () => {
    const employee = restore(null);

    expect(() => employee.update({ role: "mentor", name: "山田花子" })).toThrow(NoAccountError);
    expect(employee.role).toBeNull();
    expect(employee.roleChanged).toBe(false);
    expect(employee.profile.name).toBe(baseProfile.name);
  });
});

describe("Employee.reconstruct", () => {
  it("保存済みの値をそのまま組み立て、案件履歴をチェックしない", () => {
    const employee = Employee.reconstruct({
      id: 1,
      version: new Date("2026-10-01T00:00:00Z"),
      employeeCode: "EMP001",
      role: "employee",
      profile: baseProfile,
      skills: [{ skillId: 1, years: 1 }],
      projectHistories: [
        {
          // createなら弾かれる「終了日が開始日より前」の案件
          projectName: "案件A",
          factory: "現場A",
          skills: [],
          startDate: "2020-02-01",
          endDate: "2020-01-01",
          contracts: [],
        },
      ],
    });

    expect(employee.id).toBe(1);
    expect(employee.version).toEqual(new Date("2026-10-01T00:00:00Z"));
    expect(employee.employeeCode).toBe("EMP001");
    expect(employee.projectHistories[0]).toBeInstanceOf(ProjectHistory);
    expect(employee.skillsReplaced).toBe(false);
    expect(employee.projectHistoriesReplaced).toBe(false);
  });
});

describe("Employee.update", () => {
  const restore = (profile: Partial<Parameters<typeof Employee.reconstruct>[0]["profile"]> = {}) =>
    Employee.reconstruct({
      id: 1,
      version: new Date("2026-10-01T00:00:00Z"),
      employeeCode: "EMP001",
      role: "employee",
      profile: { ...baseProfile, phone: "090-0000-0000", ...profile },
      skills: [{ skillId: 1, years: 1 }],
      projectHistories: [],
    });

  it("送られてきた項目だけを変更し、送られてこなかった項目は保存済みの値を残す", () => {
    const employee = restore();
    employee.update({ name: "山田花子", phone: undefined });

    expect(employee.profile.name).toBe("山田花子");
    expect(employee.profile.phone).toBe("090-0000-0000");
    expect(employee.skills).toEqual([{ skillId: 1, years: 1 }]);
    expect(employee.skillsReplaced).toBe(false);
    expect(employee.projectHistoriesReplaced).toBe(false);
  });

  it("hasSpouse等の家族の有無をbooleanのまま保持する", () => {
    const employee = restore();
    employee.update({ hasSpouse: true });
    expect(employee.profile.hasSpouse).toBe(true);
  });

  it("skills・projectsが送られてきたら差し替え、差し替えたことを記録する", () => {
    const employee = restore();
    employee.update({
      skills: [{ skillId: 2, years: 3 }],
      projects: [
        {
          projectName: "案件B",
          factory: "現場B",
          skills: [2],
          startDate: "2026-01-01",
          contracts: [],
        },
      ],
    });

    expect(employee.skills).toEqual([{ skillId: 2, years: 3 }]);
    expect(employee.skillsReplaced).toBe(true);
    expect(employee.projectHistories[0]!.projectName).toBe("案件B");
    expect(employee.projectHistoriesReplaced).toBe(true);
  });

  it("前職の終了日だけ送られてきた場合、保存済みの開始日と合わせてチェックする", () => {
    const employee = restore({ previousCompany1StartDate: "2020-02-01" });
    expect(() =>
      employee.update({ previousCompany1EndDate: "2020-01-01" }),
    ).toThrow("前職1社目の終了日は開始日以降である必要があります");
  });

  it("保存済みの前職日付が不正でも、両方とも新しい値で上書きされればチェックを通る", () => {
    const employee = restore({
      previousCompany1StartDate: "2020-02-01",
      previousCompany1EndDate: "2020-01-01",
    });
    expect(() =>
      employee.update({
        previousCompany1StartDate: "2019-01-01",
        previousCompany1EndDate: "2019-12-31",
      }),
    ).not.toThrow();
  });

  it("チェックに失敗した場合、値を何も変えない", () => {
    const employee = restore();
    expect(() =>
      employee.update({
        name: "山田花子",
        skills: [{ skillId: 2, years: 1 }],
        projects: [
          {
            projectName: "案件B",
            factory: "現場B",
            skills: [],
            startDate: "2026-02-01",
            endDate: "2026-01-01",
            contracts: [],
          },
        ],
      }),
    ).toThrow(InvalidDateRangeError);

    expect(employee.profile.name).toBe("山田太郎");
    expect(employee.skills).toEqual([{ skillId: 1, years: 1 }]);
    expect(employee.skillsReplaced).toBe(false);
  });

  it("skillsが重複している場合は例外を投げる", () => {
    const employee = restore();
    expect(() =>
      employee.update({
        skills: [
          { skillId: 2, years: 1 },
          { skillId: 2, years: 2 },
        ],
      }),
    ).toThrow(DuplicateSkillError);
  });

  it("nullが送られてきた項目は、保存済みの値を消す", () => {
    const employee = restore({ hasSpouse: true });
    employee.update({ phone: null, hasSpouse: null });

    expect(employee.profile.phone).toBeUndefined();
    expect(employee.profile.hasSpouse).toBeUndefined();
    expect(employee.profile.name).toBe("山田太郎");
  });

  it("メールアドレスは後から入れられ、nullで消せる（入社前は無い）", () => {
    const employee = restore();
    employee.update({ email: "a@example.com" });
    expect(employee.profile.email).toBe("a@example.com");

    employee.update({ email: null });
    expect(employee.profile.email).toBeUndefined();
  });

  it("前職の終了日をnullで消した場合、日付の前後チェックをしない", () => {
    const employee = restore({
      previousCompany1StartDate: "2020-02-01",
      previousCompany1EndDate: "2020-03-01",
    });
    expect(() => employee.update({ previousCompany1EndDate: null })).not.toThrow();
    expect(employee.profile.previousCompany1EndDate).toBeUndefined();
  });

  it("案件の終了日がnullでも受け付ける（詳細の応答をそのまま送り返せる）", () => {
    const employee = restore();
    employee.update({
      projects: [
        {
          projectName: "案件C",
          factory: "現場C",
          skills: [],
          startDate: "2026-01-01",
          endDate: null,
          contracts: [{ startDate: "2026-01-01", unitPrice: 600000 }],
        },
      ],
    });

    expect(employee.projectHistories[0]!.endDate).toBeUndefined();
  });
});

describe("DuplicateFieldError", () => {
  it("重複した項目ごとに、結果コードと文言を持つ", () => {
    const error = new DuplicateFieldError("myNumber");
    expect(error).toBeInstanceOf(EmployeeError);
    expect(error.name).toBe("DuplicateFieldError");
    expect(error.code).toBe("DUPLICATE_MY_NUMBER");
    expect(error.message).toBe("マイナンバーが既に使用されています");
  });
});
