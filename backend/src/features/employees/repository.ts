import { prisma } from "@/lib/prisma";
import { Prisma, type PermissionScope } from "@prisma/client";
import {
  ConcurrentUpdateError,
  DuplicateFieldError,
  Employee,
  EMPLOYEE_CODE_PREFIX,
  InvalidSkillIdError,
  isOngoing,
  NoAccountError,
  type ProjectHistory,
  todayInJst,
} from "./domain/employee";
import type {
  EmployeeAccessSetting,
  EmployeeAccessSettingRepository,
  EmployeeDetail,
  EmployeeListCondition,
  EmployeeListItem,
  EmployeeQueryRepository,
  EmployeeRepository,
  FieldGroup,
  EmployeeSkill,
} from "./domain/types";
import { ROLE_ID, roleNameOf, type RoleName } from "@/constants/roles";
import type { Scope } from "@/constants/permissions";
import { DEFAULT_ACCESS_SETTING } from "./domain/accessSetting";
import { toKatakana } from "@/lib/kana";

// ----------------------
// 共通（日付の変換）
// ----------------------

/** "YYYY-MM-DD" → Date（値が無ければnull） */
const toDate = (value: string | undefined) =>
  value === undefined ? null : new Date(value);

/** Date → "YYYY-MM-DD" */
const toDateString = (date: Date) => date.toISOString().slice(0, 10);

/** Date | null → "YYYY-MM-DD" | null */
const toNullableDateString = (date: Date | null) =>
  date ? toDateString(date) : null;

/** Date | null → "YYYY-MM" | null（入社年月の表示用。入力と同じ形） */
const toNullableMonthString = (date: Date | null) =>
  date ? toDateString(date).slice(0, 7) : null;

// ----------------------
// 書き込み：登録・更新（POST /employees・PATCH /employees/{id}）
// ----------------------

/** 重複禁止の制約がかかったカラム名 → ドメインの項目名 */
const DUPLICATE_FIELDS = {
  email: "email",
  my_number: "myNumber",
  employee_code: "employeeCode",
} as const;

/** 重複禁止の制約違反（P2002）をDuplicateFieldErrorに変換する。それ以外のエラーはそのまま返す */
const toDomainError = (error: unknown): unknown => {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    // meta.targetには違反したカラム名の配列が入る（例：["my_number"]）
    const target = error.meta?.target;
    const column = String(Array.isArray(target) ? target[0] : target);
    // 想定しているカラムだけ変換する（hasOwnはtoStringなどの継承したキーを含めない）
    if (Object.hasOwn(DUPLICATE_FIELDS, column)) {
      return new DuplicateFieldError(
        DUPLICATE_FIELDS[column as keyof typeof DUPLICATE_FIELDS],
      );
    }
  }
  return error;
};

/** 社員スキルと案件で使ったスキルのIDを、重複なしで集める */
const collectSkillIds = (
  skills: ReadonlyArray<EmployeeSkill>,
  projectHistories: ReadonlyArray<ProjectHistory>,
) => {
  const ids = new Set(skills.map((skill) => skill.skillId));
  projectHistories.forEach((history) =>
    history.skillIds.forEach((skillId) => ids.add(skillId)),
  );
  return Array.from(ids);
};

/** 指定されたスキルIDがすべてskillテーブルにあるか確認する（1つでも無ければInvalidSkillIdError） */
const assertSkillIdsExist = async (
  tx: Prisma.TransactionClient,
  skillIds: number[],
) => {
  if (skillIds.length === 0) return;
  const found = await tx.skill.findMany({
    where: { id: { in: skillIds } },
    select: { id: true },
  });
  if (found.length !== skillIds.length) {
    throw new InvalidSkillIdError();
  }
};

/** アカウントのロール名（アカウントが無い・論理削除済みならnull） */
const roleOfAccount = (user: { roleId: number; isDelete: boolean } | null): RoleName | null =>
  user && !user.isDelete ? roleNameOf(user.roleId) : null;

/** 集約の基本情報をemployeeテーブルのカラムに変換する（値の無い項目はnullで保存する） */
const toEmployeeColumns = ({ profile }: Employee) => ({
  name: profile.name,
  furigana: profile.furigana,
  email: profile.email ?? null,
  birthDate: new Date(profile.birthDate),
  gender: profile.gender,
  phone: profile.phone ?? null,
  joinDate: toDate(profile.joinDate),
  specialty: profile.specialty,
  workStatus: profile.workStatus,
  gitHub: profile.gitHub ?? null,
  trainingEndDate: toDate(profile.trainingEndDate),
  previousCompany1Name: profile.previousCompany1Name ?? null,
  previousCompany1StartDate: toDate(profile.previousCompany1StartDate),
  previousCompany1EndDate: toDate(profile.previousCompany1EndDate),
  previousCompany2Name: profile.previousCompany2Name ?? null,
  previousCompany2StartDate: toDate(profile.previousCompany2StartDate),
  previousCompany2EndDate: toDate(profile.previousCompany2EndDate),
  previousCompany3Name: profile.previousCompany3Name ?? null,
  previousCompany3StartDate: toDate(profile.previousCompany3StartDate),
  previousCompany3EndDate: toDate(profile.previousCompany3EndDate),
  weeklyWorkHours: profile.weeklyWorkHours ?? null,
  monthlyEstimatedSalary: profile.monthlyEstimatedSalary ?? null,
  postalCode: profile.postalCode ?? null,
  prefecture: profile.prefecture ?? null,
  city: profile.city ?? null,
  streetAddress: profile.streetAddress ?? null,
  emergencyContactName: profile.emergencyContactName ?? null,
  emergencyContactRelationship: profile.emergencyContactRelationship ?? null,
  emergencyContactPhone: profile.emergencyContactPhone ?? null,
  hasSpouse: profile.hasSpouse ?? null,
  hasChildren: profile.hasChildren ?? null,
  hasDependents: profile.hasDependents ?? null,
  myNumber: profile.myNumber ?? null,
  employmentInsuranceNumber: profile.employmentInsuranceNumber ?? null,
  basicPensionNumber: profile.basicPensionNumber ?? null,
  salaryAccount: profile.salaryAccount ?? null,
});

/** 社員スキルテーブルの作成データ */
const toSkillsCreate = (employee: Employee) => ({
  create: employee.skills.map(({ skillId, years }) => ({ skillId, years })),
});

/** 案件履歴テーブル（＋案件スキル・契約）の作成データ */
const toProjectHistoriesCreate = (employee: Employee) => ({
  create: employee.projectHistories.map((history) => ({
    projectName: history.projectName,
    factory: history.factory,
    startDate: new Date(history.startDate),
    endDate: toDate(history.endDate),
    skills: {
      create: history.skillIds.map((skillId) => ({ skillId })),
    },
    contracts: {
      create: history.contracts.map((contract) => ({
        startDate: new Date(contract.startDate),
        unitPrice: contract.unitPrice ?? null,
      })),
    },
  })),
});

/**
 * 既存社員コードの最大値を取得する。
 */
const findLastEmployeeCode = async (): Promise<string | null> => {
  // 論理削除済みも対象にする（削除済みの社員のコードも、重複禁止の対象に残り続けるため）
  // 文字数→文字列の順に並べると、数値として大きい順になる（EMP1000がEMP999より先に来る）
  const pattern = `^${EMPLOYEE_CODE_PREFIX}[0-9]+$`;
  const rows = await prisma.$queryRaw<Array<{ employee_code: string }>>`
    SELECT employee_code FROM employee
    WHERE employee_code ~ ${pattern}
    ORDER BY LENGTH(employee_code) DESC, employee_code DESC
    LIMIT 1
  `;
  return rows[0]?.employee_code ?? null;
};

/**
 * DBから社員を読み込んで組み立てる（存在しない・論理削除済みならnull）。
 * 更新（PATCH）で変更する前の読み込みに使う。詳細画面（GET）ではfindDetailを使う
 */
const findById = async (employeeId: number): Promise<Employee | null> => {
  // 社員は丸ごと読み込むので、子テーブルもまとめて読み込む（スキルはスキルidの順、案件履歴は保存した順に並べる）
  const row = await prisma.employee.findFirst({
    where: { id: employeeId, isDelete: false },
    include: {
      user: { select: { roleId: true, isDelete: true } },
      employeeSkills: { orderBy: { skillId: "asc" } },
      projectHistories: {
        orderBy: { id: "asc" },
        include: {
          skills: { orderBy: { skillId: "asc" } },
          contracts: { orderBy: { id: "asc" } },
        },
      },
    },
  });
  if (!row) return null;

  // DBの形（nullとDate）を、ドメインの形（undefinedと文字列）に変換して組み立てる
  return Employee.reconstruct({
    id: row.id,
    // 保存時に「他の人が先に更新していないか」を確かめるため、読み込んだ時点の更新日時を持たせる
    version: row.updatedAt,
    employeeCode: row.employeeCode,
    role: roleOfAccount(row.user),
    profile: {
      name: row.name,
      specialty: row.specialty,
      workStatus: row.workStatus,
      furigana: row.furigana,
      email: row.email ?? undefined,
      birthDate: toDateString(row.birthDate),
      gender: row.gender,
      phone: row.phone ?? undefined,
      joinDate: toNullableDateString(row.joinDate) ?? undefined,
      gitHub: row.gitHub ?? undefined,
      trainingEndDate: toNullableDateString(row.trainingEndDate) ?? undefined,
      previousCompany1Name: row.previousCompany1Name ?? undefined,
      previousCompany1StartDate: toNullableDateString(row.previousCompany1StartDate) ?? undefined,
      previousCompany1EndDate: toNullableDateString(row.previousCompany1EndDate) ?? undefined,
      previousCompany2Name: row.previousCompany2Name ?? undefined,
      previousCompany2StartDate: toNullableDateString(row.previousCompany2StartDate) ?? undefined,
      previousCompany2EndDate: toNullableDateString(row.previousCompany2EndDate) ?? undefined,
      previousCompany3Name: row.previousCompany3Name ?? undefined,
      previousCompany3StartDate: toNullableDateString(row.previousCompany3StartDate) ?? undefined,
      previousCompany3EndDate: toNullableDateString(row.previousCompany3EndDate) ?? undefined,
      weeklyWorkHours: row.weeklyWorkHours ?? undefined,
      monthlyEstimatedSalary: row.monthlyEstimatedSalary ?? undefined,
      postalCode: row.postalCode ?? undefined,
      prefecture: row.prefecture ?? undefined,
      city: row.city ?? undefined,
      streetAddress: row.streetAddress ?? undefined,
      emergencyContactName: row.emergencyContactName ?? undefined,
      emergencyContactRelationship: row.emergencyContactRelationship ?? undefined,
      emergencyContactPhone: row.emergencyContactPhone ?? undefined,
      hasSpouse: row.hasSpouse ?? undefined,
      hasChildren: row.hasChildren ?? undefined,
      hasDependents: row.hasDependents ?? undefined,
      myNumber: row.myNumber ?? undefined,
      employmentInsuranceNumber: row.employmentInsuranceNumber ?? undefined,
      basicPensionNumber: row.basicPensionNumber ?? undefined,
      salaryAccount: row.salaryAccount ?? undefined,
    },
    skills: row.employeeSkills.map(({ skillId, years }) => ({ skillId, years: years.toNumber() })),
    projectHistories: row.projectHistories.map((history) => ({
      projectName: history.projectName,
      factory: history.factory,
      skills: history.skills.map(({ skillId }) => skillId),
      startDate: toDateString(history.startDate),
      endDate: toNullableDateString(history.endDate) ?? undefined,
      contracts: history.contracts.map((contract) => ({
        startDate: toDateString(contract.startDate),
        unitPrice: contract.unitPrice ?? undefined,
      })),
    })),
  });
};

/**
 * チェック済みの社員をDBに保存する
 */
const insert = async (employee: Employee, firebaseUid: string): Promise<number> => {
  try {
    return await prisma.$transaction(async (tx) => {
      await assertSkillIdsExist(
        tx,
        collectSkillIds(employee.skills, employee.projectHistories),
      );

      // 本体と子テーブル（スキル・案件履歴・案件スキル・契約）を1回のcreateでまとめて作る
      const created = await tx.employee.create({
        data: {
          employeeCode: employee.employeeCode,
          ...toEmployeeColumns(employee),
          creatorId: firebaseUid,
          updaterId: firebaseUid,
          employeeSkills: toSkillsCreate(employee),
          projectHistories: toProjectHistoriesCreate(employee),
        },
      });
      return created.id;
    });
  } catch (error) {
    // Prismaのエラーをドメインのエラーに変換して投げ直す（それ以外はそのまま）
    throw toDomainError(error);
  }
};

/**
 * 保存済みの社員を更新する。
 */
const update = async (employee: Employee, firebaseUid: string): Promise<void> => {
  const { id: employeeId, version, skillsReplaced, projectHistoriesReplaced } =
    employee;
  if (employeeId === null || version === null) {
    throw new Error("未登録の社員は更新できません");
  }

  try {
    await prisma.$transaction(async (tx) => {
      // 1. 基本情報を更新する。読み込んだ時点のupdatedAtのままのときだけ更新され、
      //    変わっていれば（他の更新・削除が入っていれば）更新件数が0になる
      const { count } = await tx.employee.updateMany({
        where: { id: employeeId, isDelete: false, updatedAt: version },
        data: { ...toEmployeeColumns(employee), updaterId: firebaseUid },
      });
      if (count === 0) {
        throw new ConcurrentUpdateError();
      }

      // 2. 差し替えた子テーブルのスキルだけ、存在を確認する
      await assertSkillIdsExist(
        tx,
        collectSkillIds(
          skillsReplaced ? employee.skills : [],
          projectHistoriesReplaced ? employee.projectHistories : [],
        ),
      );

      // 3. 差し替えた子テーブルを物理削除する（外部キーがあるので、案件スキル・契約→案件履歴の順に消す）
      if (skillsReplaced) {
        await tx.employeeSkill.deleteMany({ where: { employeeId } });
      }
      if (projectHistoriesReplaced) {
        const ofThisEmployee = { projectHistory: { employeeId } };
        await tx.employeeProjectHistorySkill.deleteMany({ where: ofThisEmployee });
        await tx.employeeProjectContract.deleteMany({ where: ofThisEmployee });
        await tx.employeeProjectHistory.deleteMany({ where: { employeeId } });
      }

      // 4. 差し替えた子テーブルを作り直す
      if (skillsReplaced || projectHistoriesReplaced) {
        await tx.employee.update({
          where: { id: employeeId },
          data: {
            ...(skillsReplaced && { employeeSkills: toSkillsCreate(employee) }),
            ...(projectHistoriesReplaced && {
              projectHistories: toProjectHistoriesCreate(employee),
            }),
          },
        });
      }

      // 5. ロールを変えた場合は、アカウントのロールを変える（ロールはアカウントだけが持つ）
      if (employee.roleChanged && employee.role !== null) {
        const { count } = await tx.user.updateMany({
          where: { employee: { id: employeeId }, isDelete: false },
          data: { roleId: ROLE_ID[employee.role], updaterId: firebaseUid },
        });
        // 読み込んだ後にアカウントが外れた・論理削除されたら、ロールを変えられないので全体を取り消す
        if (count === 0) {
          throw new NoAccountError();
        }
      }
    });
  } catch (error) {
    throw toDomainError(error);
  }
};

/** EmployeeRepository（ポート）のPrisma実装 */
export const employeeRepository: EmployeeRepository = {
  findLastEmployeeCode,
  findById,
  insert,
  update,
};

// ----------------------
// 読み取り：社員詳細（GET /employees/{id}）
// ----------------------

/** 基本情報の列（詳細では必ず読む） */
const BASIC_SELECT = {
  employeeCode: true,
  name: true,
  furigana: true,
  specialty: true,
  joinDate: true,
  workStatus: true,
  trainingEndDate: true,
  gitHub: true,
  employeeSkills: {
    orderBy: { skillId: "asc" },
    select: { skillId: true, years: true, skill: { select: { name: true } } },
  },
} satisfies Prisma.EmployeeSelect;

/** 前職・家族の列 */
const PREVIOUS_FAMILY_SELECT = {
  previousCompany1Name: true,
  previousCompany1StartDate: true,
  previousCompany1EndDate: true,
  previousCompany2Name: true,
  previousCompany2StartDate: true,
  previousCompany2EndDate: true,
  previousCompany3Name: true,
  previousCompany3StartDate: true,
  previousCompany3EndDate: true,
  hasSpouse: true,
  hasChildren: true,
  hasDependents: true,
} satisfies Prisma.EmployeeSelect;

/** 連絡先の列 */
const CONTACT_SELECT = {
  email: true,
  phone: true,
  birthDate: true,
  gender: true,
  postalCode: true,
  prefecture: true,
  city: true,
  streetAddress: true,
  emergencyContactName: true,
  emergencyContactRelationship: true,
  emergencyContactPhone: true,
} satisfies Prisma.EmployeeSelect;

/** 案件履歴の列 */
const PROJECT_HISTORY_SELECT = {
  projectHistories: {
    orderBy: { id: "asc" },
    select: {
      projectName: true,
      factory: true,
      startDate: true,
      endDate: true,
      skills: {
        orderBy: { skillId: "asc" },
        select: { skillId: true, skill: { select: { name: true } } },
      },
      contracts: {
        orderBy: { id: "asc" },
        select: { startDate: true, unitPrice: true },
      },
    },
  },
} satisfies Prisma.EmployeeSelect;

/** 機密情報の列 */
const CONFIDENTIAL_SELECT = {
  myNumber: true,
  salaryAccount: true,
  employmentInsuranceNumber: true,
  basicPensionNumber: true,
  weeklyWorkHours: true,
  monthlyEstimatedSalary: true,
} satisfies Prisma.EmployeeSelect;

/** ロールの列（アカウントのロールのidを読み、ロール名に変換する） */
const ROLE_SELECT = {
  user: { select: { roleId: true, isDelete: true } },
} satisfies Prisma.EmployeeSelect;

/** selectで読んだ1行の型 */
type RowOf<S extends Prisma.EmployeeSelect> = Prisma.EmployeeGetPayload<{ select: S }>;

/** 読めないまとまりの項目を、すべてnullにしたもの */
const nullsOf = <S extends object>(select: S) =>
  Object.fromEntries(Object.keys(select).map((key) => [key, null])) as {
    [K in keyof S]: null;
  };

const toBasicDetail = (row: RowOf<typeof BASIC_SELECT>) => ({
  employeeCode: row.employeeCode,
  name: row.name,
  furigana: row.furigana,
  specialty: row.specialty,
  joinDate: toNullableMonthString(row.joinDate),
  workStatus: row.workStatus,
  trainingEndDate: toNullableDateString(row.trainingEndDate),
  gitHub: row.gitHub,
  skills: row.employeeSkills.map(({ skillId, years, skill }) => ({
    skillId,
    name: skill.name,
    years: years.toNumber(),
  })),
});

const toPreviousFamilyDetail = (row: RowOf<typeof PREVIOUS_FAMILY_SELECT>) => ({
  previousCompany1Name: row.previousCompany1Name,
  previousCompany1StartDate: toNullableDateString(row.previousCompany1StartDate),
  previousCompany1EndDate: toNullableDateString(row.previousCompany1EndDate),
  previousCompany2Name: row.previousCompany2Name,
  previousCompany2StartDate: toNullableDateString(row.previousCompany2StartDate),
  previousCompany2EndDate: toNullableDateString(row.previousCompany2EndDate),
  previousCompany3Name: row.previousCompany3Name,
  previousCompany3StartDate: toNullableDateString(row.previousCompany3StartDate),
  previousCompany3EndDate: toNullableDateString(row.previousCompany3EndDate),
  hasSpouse: row.hasSpouse,
  hasChildren: row.hasChildren,
  hasDependents: row.hasDependents,
});

const toContactDetail = (row: RowOf<typeof CONTACT_SELECT>) => ({
  email: row.email,
  phone: row.phone,
  birthDate: toNullableDateString(row.birthDate),
  gender: row.gender,
  postalCode: row.postalCode,
  prefecture: row.prefecture,
  city: row.city,
  streetAddress: row.streetAddress,
  emergencyContactName: row.emergencyContactName,
  emergencyContactRelationship: row.emergencyContactRelationship,
  emergencyContactPhone: row.emergencyContactPhone,
});

const toProjectHistoryDetail = (row: RowOf<typeof PROJECT_HISTORY_SELECT>, today: string) => ({
  projects: row.projectHistories.map((history) => ({
    active: isOngoing(toNullableDateString(history.endDate), today),
    projectName: history.projectName,
    factory: history.factory,
    startDate: toDateString(history.startDate),
    endDate: toNullableDateString(history.endDate),
    skills: history.skills.map(({ skillId, skill }) => ({ skillId, name: skill.name })),
    contracts: history.contracts.map((contract) => ({
      startDate: toDateString(contract.startDate),
      unitPrice: contract.unitPrice,
    })),
  })),
});

const toConfidentialDetail = (row: RowOf<typeof CONFIDENTIAL_SELECT>) => ({
  myNumber: row.myNumber,
  salaryAccount: row.salaryAccount,
  employmentInsuranceNumber: row.employmentInsuranceNumber,
  basicPensionNumber: row.basicPensionNumber,
  weeklyWorkHours: row.weeklyWorkHours,
  monthlyEstimatedSalary: row.monthlyEstimatedSalary,
});

/**
 * 読めるまとまりなら列をそのまま、読めないならfalse（DBに要求しない）にする。
 * 型は「読む場合」として扱う（読まなかったまとまりの列には、findDetailの変換で触らない）
 */
const selectIf = <S extends Prisma.EmployeeSelect>(select: S, reads: boolean) =>
  Object.fromEntries(Object.entries(select).map(([key, value]) => [key, reads && value])) as S;

/**
 * 社員詳細を読み込む。
 */
const findDetail = async (
  employeeId: number,
  groups: Set<FieldGroup>,
  readsRole: boolean,
): Promise<EmployeeDetail | null> => {
  const readsPreviousFamily = groups.has("previousFamily");
  const readsContact = groups.has("contact");
  const readsProjectHistory = groups.has("projectHistory");
  const readsConfidential = groups.has("confidential");

  const row = await prisma.employee.findFirst({
    where: { id: employeeId, isDelete: false },
    select: {
      ...BASIC_SELECT,
      ...selectIf(PREVIOUS_FAMILY_SELECT, readsPreviousFamily),
      ...selectIf(CONTACT_SELECT, readsContact),
      ...selectIf(PROJECT_HISTORY_SELECT, readsProjectHistory),
      ...selectIf(CONFIDENTIAL_SELECT, readsConfidential),
      ...selectIf(ROLE_SELECT, readsRole),
    },
  });
  if (!row) return null;

  return {
    ...toBasicDetail(row),
    role: readsRole ? roleOfAccount(row.user) : null,
    ...(readsPreviousFamily ? toPreviousFamilyDetail(row) : nullsOf(PREVIOUS_FAMILY_SELECT)),
    ...(readsContact ? toContactDetail(row) : nullsOf(CONTACT_SELECT)),
    // 参画中かは、日本時間の今日と終了日で決める
    ...(readsProjectHistory ? toProjectHistoryDetail(row, todayInJst(new Date())) : { projects: null }),
    ...(readsConfidential ? toConfidentialDetail(row) : nullsOf(CONFIDENTIAL_SELECT)),
  };
};

// ----------------------
// 読み取り：社員一覧（GET /employees）
// ----------------------

/** 一覧の列（基本情報の一部） */
const LIST_SELECT = {
  id: true,
  employeeCode: true,
  name: true,
  furigana: true,
  specialty: true,
  joinDate: true,
  employeeSkills: { orderBy: { skillId: "asc" }, select: { skill: { select: { name: true } } } },
} satisfies Prisma.EmployeeSelect;

/** "YYYY-MM"の月に入るかの条件（翌月1日より前） */
const inMonth = (month: string): Prisma.DateTimeNullableFilter => {
  const start = new Date(`${month}-01`);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  return { gte: start, lt: end };
};

/** 一覧の絞り込み条件をPrismaの条件にする */
const toListWhere = (condition: EmployeeListCondition): Prisma.EmployeeWhereInput => {
  const where: Prisma.EmployeeWhereInput = { isDelete: false };
  if (condition.employeeCode) {
    where.employeeCode = { contains: condition.employeeCode, mode: "insensitive" };
  }
  if (condition.name) {
    // 氏名かフリガナの部分一致（ひらがなでもカタカナのフリガナに当たる）
    where.OR = [
      { name: { contains: condition.name, mode: "insensitive" } },
      { furigana: { contains: toKatakana(condition.name), mode: "insensitive" } },
    ];
  }
  if (condition.specialty) {
    where.specialty = condition.specialty;
  }
  if (condition.workStatus) {
    where.workStatus = condition.workStatus;
  }
  if (condition.skillIds && condition.skillIds.length > 0) {
    // 指定したスキルのいずれかを持つ社員
    where.employeeSkills = { some: { skillId: { in: condition.skillIds } } };
  }
  if (condition.joinedMonth) {
    where.joinDate = inMonth(condition.joinedMonth);
  }
  return where;
};

/** 社員一覧を読み込む（該当件数と、指定したページの社員） */
const findList = async (
  condition: EmployeeListCondition,
): Promise<{ items: EmployeeListItem[]; total: number }> => {
  const where = toListWhere(condition);
  const [total, rows] = await Promise.all([
    prisma.employee.count({ where }),
    prisma.employee.findMany({
      where,
      select: LIST_SELECT,
      // 入社年月の順（未入力は最後）。同じ日付はid順
      orderBy: [{ joinDate: { sort: condition.sort, nulls: "last" } }, { id: "asc" }],
      skip: (condition.page - 1) * condition.limit,
      take: condition.limit,
    }),
  ]);
  const items = rows.map((row) => ({
    employeeId: row.id,
    employeeCode: row.employeeCode,
    name: row.name,
    furigana: row.furigana,
    specialty: row.specialty,
    joinDate: toNullableMonthString(row.joinDate),
    skills: row.employeeSkills.map(({ skill }) => skill.name),
  }));
  return { items, total };
};

/** EmployeeQueryRepository（読み取り専用ポート）のPrisma実装 */
export const employeeQueryRepository: EmployeeQueryRepository = {
  findDetail,
  findList,
};

// ----------------------
// 読み取り：社員アクセス設定（詳細・登録・更新の権限の判定に使う）
// ----------------------

/** DBの範囲 → コードの範囲 */
const SCOPES = {
  NONE: "none",
  OWN: "own",
  ALL: "all",
} as const satisfies Record<PermissionScope, Scope>;

/** アカウントの社員アクセス設定を読む（行が無ければ既定値） */
const findByUserId = async (userId: number): Promise<EmployeeAccessSetting> => {
  const row = await prisma.employeeAccessSetting.findUnique({ where: { userId } });
  if (!row) return DEFAULT_ACCESS_SETTING;
  return {
    basicEdit: SCOPES[row.basicEdit],
    previousFamilyView: SCOPES[row.previousFamilyView],
    previousFamilyEdit: SCOPES[row.previousFamilyEdit],
    contactView: SCOPES[row.contactView],
    contactEdit: SCOPES[row.contactEdit],
    projectHistoryView: SCOPES[row.projectHistoryView],
    projectHistoryEdit: SCOPES[row.projectHistoryEdit],
  };
};

/** EmployeeAccessSettingRepository（読み取り専用ポート）のPrisma実装 */
export const employeeAccessSettingRepository: EmployeeAccessSettingRepository = {
  findByUserId,
};

// ----------------------
// 読み取り：ログインユーザーの社員情報（GET /me。authから使う）
// ----------------------

/** ユーザーidから社員の社員番号・氏名を取得する（論理削除済みは除く） */
export const findEmployeeSummaryByUserId = async (userId: number) => {
  return await prisma.employee.findFirst({
    where: { userId, isDelete: false },
    select: { employeeCode: true, name: true },
  })
}
