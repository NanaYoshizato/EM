import { describe, it, expect } from "vitest";
import { createEmployeeSchema, EmployeeListQuerySchema, updateEmployeeSchema } from "../types/employee.schema";

describe("updateEmployeeSchema — 空の更新", () => {
  it("更新する項目が1つも無ければ弾く", () => {
    expect(updateEmployeeSchema.safeParse({}).success).toBe(false);
  });

  it("スキーマに無い項目だけの場合も、取り除かれて空になるので弾く", () => {
    expect(updateEmployeeSchema.safeParse({ foo: 1 }).success).toBe(false);
  });

  it("項目が1つでもあれば通す", () => {
    expect(updateEmployeeSchema.safeParse({ name: "山田花子" }).success).toBe(true);
  });

  it("マイナンバーは登録のときだけ。更新では取り除かれる", () => {
    const result = updateEmployeeSchema.safeParse({ name: "山田花子", myNumber: "123456789012" });

    expect(result.data).toEqual({ name: "山田花子" });
  });

  it("マイナンバーだけの更新は、空になるので弾く", () => {
    expect(updateEmployeeSchema.safeParse({ myNumber: "123456789012" }).success).toBe(false);
  });

  it("メールアドレスは更新で受け付ける", () => {
    const result = updateEmployeeSchema.safeParse({ email: "a@test.com" });

    expect(result.data).toEqual({ email: "a@test.com" });
  });

  it("メールアドレスの形でなければ弾く", () => {
    expect(updateEmployeeSchema.safeParse({ email: "a@" }).success).toBe(false);
  });
});

describe("null（値を消す・値なし）", () => {
  it.each([
    "phone", "joinDate", "gitHub", "trainingEndDate", "previousCompany1Name", "previousCompany1EndDate",
    "monthlyEstimatedSalary", "postalCode", "hasSpouse", "salaryAccount", "email",
  ])("更新：任意の項目%sはnullを通す", (field) => {
    expect(updateEmployeeSchema.safeParse({ [field]: null }).success).toBe(true);
  });

  it.each(["name", "furigana", "birthDate", "gender", "specialty", "workStatus", "skills", "projects"])(
    "更新：登録で必須の項目%sはnullを弾く",
    (field) => {
      expect(updateEmployeeSchema.safeParse({ [field]: null }).success).toBe(false);
    },
  );

  it("登録：任意の項目のnullを通す", () => {
    const result = createEmployeeSchema.safeParse({
      email: "a@test.com",
      name: "山田太郎",
      furigana: "ヤマダタロウ",
      birthDate: "2000-01-01",
      gender: "MALE",
      specialty: "FE",
      workStatus: "WAITING",
      gitHub: null,
      phone: null,
      skills: [],
      projects: [
        {
          projectName: "案件A",
          factory: "現場A",
          skills: [],
          startDate: "2026-01-01",
          endDate: null,
          contracts: [{ startDate: "2026-01-01", unitPrice: 600000 }],
        },
      ],
    });
    expect(result.success).toBe(true);
  });
});


describe("updateEmployeeSchema — 自由入力の文字の制限", () => {
  const parse = (data: Record<string, unknown>) => updateEmployeeSchema.safeParse(data);
  const project = (projectName: string) => ({
    projectName,
    factory: "株式会社A",
    skills: [],
    startDate: "2025-01-01",
    contracts: [],
  });

  it.each([
    ["NUL", "\u{0}"],
    ["改行", "\u{A}"],
    ["タブ", "\u{9}"],
    ["ESC", "\u{1B}"],
    ["DEL", "\u{7F}"],
    ["C1制御文字", "\u{85}"],
    ["双方向制御（RLO）", "\u{202E}"],
    ["双方向制御（RLI）", "\u{2067}"],
    ["アラビア文字マーク", "\u{61C}"],
    ["ゼロ幅スペース", "\u{200B}"],
    ["ゼロ幅接合子", "\u{200D}"],
    ["BOM", "\u{FEFF}"],
    ["ソフトハイフン", "\u{AD}"],
    ["行区切り", "\u{2028}"],
    ["段落区切り", "\u{2029}"],
    ["タグ文字", "\u{E0041}"],
    ["結合書記素接合子", "\u{34F}"],
    ["ハングルの空白文字", "\u{3164}"],
    ["点字の空白", "\u{2800}"],
    ["私用領域", "\u{E000}"],
    ["非文字", "\u{FFFF}"],
    ["片割れのサロゲート", "\uD800"],
    ["NBSP", "\u{A0}"],
    ["幅の違う空白", "\u{2003}"],
    ["異体字セレクタ", "\u{FE0F}"],
    ["漢字の異体字セレクタ", "\u{E0100}"],
    ["結合文字の積み重ね", "x\u{301}\u{302}\u{303}"],
  ])("%sを含む文字列は弾く", (_, char) => {
    expect(parse({ city: `港${char}区` }).success).toBe(false);
  });

  it("案件履歴の案件名も同じ制限がかかる", () => {
    expect(parse({ projects: [project("案件\u{202E}A")] }).success).toBe(false);
  });

  it.each([
    ["全角空白", "山田\u{3000}太郎"],
    ["半角空白", "Taro Yamada"],
    ["アクセント付きの文字", "José"],
    ["絵文字", "\u{1F363}"],
  ])("%sは通す", (_, name) => {
    expect(parse({ name }).success).toBe(true);
  });

  it("記号は自由入力では通す", () => {
    expect(parse({ previousCompany1Name: "A&B<商事>/'東京'" }).success).toBe(true);
  });

  it("分解された濁点はNFCで1文字にまとめる", () => {
    const result = parse({ furigana: "カ\u{3099}" });
    expect(result.success && result.data.furigana).toBe("ガ");
  });

  it("前後の空白は取り除く", () => {
    const result = parse({ city: "\u{3000}港区 " });
    expect(result.success && result.data.city).toBe("港区");
  });

  it.each(["name", "furigana", "emergencyContactName"])("人名（%s）は / と \\ を弾く", (field) => {
    expect(parse({ [field]: "../山田" }).success).toBe(false);
    expect(parse({ [field]: "山田\\太郎" }).success).toBe(false);
  });

  it("人名以外は / を通す", () => {
    expect(parse({ streetAddress: "1-2-3 ABCビル 5F/6F" }).success).toBe(true);
  });

  it.each(["octocat", "a-b", "a", "a".repeat(39), ""])("GitHubのユーザー名「%s」は通す", (gitHub) => {
    expect(parse({ gitHub }).success).toBe(true);
  });

  it.each(["../x", "a/b", "a?x=1", "-a", "a-", "a--b", "a_b", "a".repeat(40), "山田"])(
    "GitHubのユーザー名「%s」は弾く",
    (gitHub) => {
      expect(parse({ gitHub }).success).toBe(false);
    },
  );
});

describe("EmployeeListQuerySchema — 一覧の検索条件", () => {
  const parse = (params: Record<string, string>) => EmployeeListQuerySchema.safeParse(params);

  it("指定が無ければ、新しい順・1ページ目・12件", () => {
    expect(EmployeeListQuerySchema.parse({})).toEqual({ sort: "desc", page: 1, limit: 12 });
  });

  it("ページと件数は数字の文字列を数値にする", () => {
    expect(EmployeeListQuerySchema.parse({ page: "2", limit: "50" })).toMatchObject({ page: 2, limit: 50 });
  });

  it.each([
    ["件数が0", { limit: "0" }],
    ["件数が101（上限は100）", { limit: "101" }],
    ["ページが0", { page: "0" }],
    ["ページが小数", { page: "1.5" }],
    ["並び順がasc・desc以外", { sort: "new" }],
    ["専門領域が小文字", { specialtyFilter: "fe" }],
    ["専門領域が「ALL」（allは小文字だけ）", { specialtyFilter: "ALL" }],
    ["稼働ステータスが「All」（allは小文字だけ）", { workStatusFilter: "All" }],
    ["今月入社がtrue・false以外", { monthly: "1" }],
  ])("%s は受け付けない", (_, params) => {
    expect(parse(params).success).toBe(false);
  });

  it.each([
    ["専門領域", { specialtyFilter: "all" }],
    ["稼働ステータス", { workStatusFilter: "all" }],
  ])("%sの「all」は受け付ける", (_, params) => {
    expect(parse(params).success).toBe(true);
  });

  it.each(["1", "3,12", Array.from({ length: 20 }, (_, i) => i + 1).join(",")])(
    "スキルID「%s」は受け付ける",
    (skillsFilter) => {
      expect(parse({ skillsFilter }).success).toBe(true);
    },
  );

  it.each([
    ["空", ""],
    ["0", "0"],
    ["数字以外", "react"],
    ["末尾のカンマ", "3,"],
    ["空白入り", "3, 12"],
    ["21件（上限は20件）", Array.from({ length: 21 }, (_, i) => i + 1).join(",")],
    ["10桁（DBの整数を超えうる）", "1234567890"],
  ])("スキルIDが%sなら受け付けない", (_, skillsFilter) => {
    expect(parse({ skillsFilter }).success).toBe(false);
  });
});


describe("家族の有無・稼働ステータスの値", () => {
  it.each([true, false])("家族の有無はboolean（%s）を通す", (hasSpouse) => {
    expect(updateEmployeeSchema.safeParse({ hasSpouse }).success).toBe(true);
  });

  it.each(["有", "無", "true"])("家族の有無の文字列「%s」は弾く", (hasSpouse) => {
    expect(updateEmployeeSchema.safeParse({ hasSpouse }).success).toBe(false);
  });

  it.each(["WORKING", "WAITING", "TRAINING", "IN_OFFICE", "BEFORE_JOIN", "LEAVE"])(
    "稼働ステータス%sを通す",
    (workStatus) => {
      expect(updateEmployeeSchema.safeParse({ workStatus }).success).toBe(true);
    },
  );

  it.each(["ASSIGNED", "CONTRACT_ENDED", "working"])("稼働ステータス%sは弾く", (workStatus) => {
    expect(updateEmployeeSchema.safeParse({ workStatus }).success).toBe(false);
  });
});

describe("フリガナ（全角カタカナに統一）・氏名の長さ", () => {
  const furiganaOf = (furigana: string) => {
    const result = updateEmployeeSchema.safeParse({ furigana });
    return result.success ? result.data.furigana : "NG";
  };

  it.each([
    ["ひらがなはカタカナにする", "やまだ たろう", "ヤマダ タロウ"],
    ["ひらがなとカタカナが混ざっていても揃える", "やまダ", "ヤマダ"],
    ["カタカナはそのまま", "ヤマダタロウ", "ヤマダタロウ"],
    ["長音・中黒・全角空白を通す", "ジョン・スミス　ルーシー", "ジョン・スミス　ルーシー"],
  ])("%s", (_, input, expected) => {
    expect(furiganaOf(input)).toBe(expected);
  });

  it.each(["山田", "Yamada", "ﾔﾏﾀﾞ", "ヤマダ1"])("カタカナ以外が残る「%s」は弾く", (furigana) => {
    expect(furiganaOf(furigana)).toBe("NG");
  });

  it.each([
    ["name", "山".repeat(30), true],
    ["name", "山".repeat(31), false],
    ["furigana", "ア".repeat(30), true],
    ["furigana", "ア".repeat(31), false],
  ])("%sは30文字まで（%s → %s）", (field, value, ok) => {
    expect(updateEmployeeSchema.safeParse({ [field]: value }).success).toBe(ok);
  });
});

describe("給与・単価・ページの上限", () => {
  const contractOf = (unitPrice: number) => ({
    projects: [
      {
        projectName: "案件A",
        factory: "現場A",
        skills: [],
        startDate: "2026-01-01",
        contracts: [{ startDate: "2026-01-01", unitPrice }],
      },
    ],
  });

  it.each([
    ["null", { startDate: "2026-01-01", unitPrice: null }],
    ["省略", { startDate: "2026-01-01" }],
    ["文字列", { startDate: "2026-01-01", unitPrice: "600000" }],
  ])("契約単価は数値で必須（%sは弾く）", (_, contract) => {
    const project = { projectName: "案件A", factory: "現場A", skills: [], startDate: "2026-01-01", contracts: [contract] };
    const required = { name: "山田太郎", furigana: "ヤマダタロウ", birthDate: "2000-01-01", gender: "MALE", specialty: "FE", workStatus: "WAITING", skills: [] };
    expect(createEmployeeSchema.safeParse({ ...required, projects: [project] }).success).toBe(false);
    expect(updateEmployeeSchema.safeParse({ projects: [project] }).success).toBe(false);
  });

  it("契約単価を入れれば、登録・更新とも通る", () => {
    const project = { projectName: "案件A", factory: "現場A", skills: [], startDate: "2026-01-01", contracts: [{ startDate: "2026-01-01", unitPrice: 600000 }] };
    const required = { name: "山田太郎", furigana: "ヤマダタロウ", birthDate: "2000-01-01", gender: "MALE", specialty: "FE", workStatus: "WAITING", skills: [] };
    expect(createEmployeeSchema.safeParse({ ...required, projects: [project] }).success).toBe(true);
    expect(updateEmployeeSchema.safeParse({ projects: [project] }).success).toBe(true);
  });

  it.each([
    ["月額見込給与 1,000万円", { monthlyEstimatedSalary: 10_000_000 }, true],
    ["月額見込給与 1,000万1円", { monthlyEstimatedSalary: 10_000_001 }, false],
    ["契約単価 1,000万円", contractOf(10_000_000), true],
    ["契約単価 1,000万1円", contractOf(10_000_001), false],
  ])("%s", (_, data, ok) => {
    expect(updateEmployeeSchema.safeParse(data).success).toBe(ok);
  });

  it.each([
    ["1000ページ", "1000", true],
    ["1001ページ", "1001", false],
  ])("%s", (_, page, ok) => {
    expect(EmployeeListQuerySchema.safeParse({ page }).success).toBe(ok);
  });
});

describe("案件履歴の参画中か（active）", () => {
  it("送られても受け取らない（終了日から計算する）", () => {
    const project = { active: true, projectName: "案件A", factory: "現場A", skills: [], startDate: "2025-01-01", contracts: [] };
    const result = updateEmployeeSchema.safeParse({ projects: [project] });

    expect(result.success).toBe(true);
    expect(result.data?.projects?.[0]).not.toHaveProperty("active");
  });
});

describe("スキルの経験年数（0以上50以下・小数1桁まで）", () => {
  const skillsOf = (years: number) => ({ skills: [{ skillId: 1, years }] });

  it.each([
    ["0年", 0, true],
    ["2.5年", 2.5, true],
    ["2.3年（小数1桁）", 2.3, true],
    ["50年", 50, true],
    ["50.1年（上限超え）", 50.1, false],
    ["-0.1年（マイナス）", -0.1, false],
    ["2.25年（小数2桁）", 2.25, false],
  ])("更新：%s", (_, years, ok) => {
    expect(updateEmployeeSchema.safeParse(skillsOf(years)).success).toBe(ok);
  });

  it.each([
    ["50年", 50, true],
    ["50.1年", 50.1, false],
    ["2.25年", 2.25, false],
  ])("登録：%s", (_, years, ok) => {
    const input = {
      name: "山田太郎",
      furigana: "ヤマダタロウ",
      birthDate: "2000-01-01",
      gender: "MALE",
      specialty: "FE",
      workStatus: "WAITING",
      projects: [],
      ...skillsOf(years),
    };

    expect(createEmployeeSchema.safeParse(input).success).toBe(ok);
  });

  it.each([
    ["null", { skillId: 1, years: null }],
    ["省略", { skillId: 1 }],
    ["空文字", { skillId: 1, years: "" }],
    ["文字列", { skillId: 1, years: "3" }],
  ])("数値で必須（%sは弾く）", (_, skill) => {
    const required = { name: "山田太郎", furigana: "ヤマダタロウ", birthDate: "2000-01-01", gender: "MALE", specialty: "FE", workStatus: "WAITING", projects: [] };
    expect(createEmployeeSchema.safeParse({ ...required, skills: [skill] }).success).toBe(false);
    expect(updateEmployeeSchema.safeParse({ skills: [skill] }).success).toBe(false);
  });
});

describe("ロール", () => {
  /** 登録の必須項目だけの入力 */
  const required = {
    email: "a@test.com",
    name: "山田太郎",
    furigana: "ヤマダタロウ",
    birthDate: "2000-01-01",
    gender: "MALE",
    specialty: "FE",
    workStatus: "WAITING",
    skills: [],
    projects: [],
  };

  it.each([
    ["省略", {}],
    ["null", { email: null }],
  ])("登録：メールアドレスは%sできる（入社前でまだ無い場合）", (_, email) => {
    const { email: _omit, ...withoutEmail } = required;

    expect(createEmployeeSchema.safeParse({ ...withoutEmail, ...email }).success).toBe(true);
  });

  it("登録：ロールは受け取らない（ロールはアカウントの権限なので、送られても捨てる）", () => {
    const result = createEmployeeSchema.safeParse({ ...required, role: "admin" });

    expect(result.success).toBe(true);
    expect(result.data).not.toHaveProperty("role");
  });

  it("更新：ロールだけの更新を通す", () => {
    expect(updateEmployeeSchema.safeParse({ role: "mentor" }).success).toBe(true);
  });

  it("更新：ロールのnullは弾く", () => {
    expect(updateEmployeeSchema.safeParse({ role: null }).success).toBe(false);
  });
});
