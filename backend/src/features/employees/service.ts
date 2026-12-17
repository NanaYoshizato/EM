import { scopeOf, type Actor, type Scope } from "@/constants/permissions";
import type { RoleName } from "@/constants/roles";
import {
  ConcurrentUpdateError,
  DuplicateFieldError,
  Employee,
  EmployeeError,
} from "./domain/employee";
import type {
  EmployeeAccessSetting,
  EmployeeAccessSettingRepository,
  EmployeeDetail,
  EmployeeListItem,
  EmployeeQueryRepository,
  EmployeeRepository,
  FieldGroup,
} from "./domain/types";
import { employeeAccessSettingRepository, findEmployeeSummaryByUserId } from "./repository";
import type {
  CreateEmployeeInput,
  EmployeeListQuery,
  UpdateEmployeeInput,
} from "./types/employee.schema";
import { FIELD_GROUPS, FIELD_GROUP_NAMES } from "./domain/fieldGroups";
import { groupScopeOf } from "./domain/accessSetting";

/** 同時実行の衝突（社員コードの採番・同じ社員の同時更新）時に、この回数までやり直す */
const MAX_RETRIES = 3;

/** 業務エラーの結果（文言はドメインのエラーが持つ） */
type ErrorResult = { code: EmployeeError["code"]; message: string };

// 新規登録
type CreateEmployeeResult =
  | { code: "SUCCESS"; employeeId: number; detail: EmployeeDetail | null }
  | { code: "FORBIDDEN" }
  | ErrorResult;

// 更新
type UpdateEmployeeResult =
  | { code: "SUCCESS"; detail: EmployeeDetail | null }
  | { code: "NOT_FOUND" }
  | { code: "FORBIDDEN" }
  | ErrorResult;

// 一覧
type GetEmployeeListResult = {
  code: "SUCCESS";
  page: { items: EmployeeListItem[]; total: number; currentPage: number; totalPage: number };
};

// 詳細
type GetEmployeeDetailResult =
  | { code: "SUCCESS"; detail: EmployeeDetail }
  | { code: "NOT_FOUND" };

const toErrorResult = ({ code, message }: EmployeeError): ErrorResult => ({
  code,
  message,
});

/** 送られてきた項目すべてを編集できるか（1つでも編集できなければfalse） */
const canEdit = (
  actor: Actor,
  setting: EmployeeAccessSetting,
  data: object,
  isSelf: boolean,
): boolean =>
  Object.keys(data).every((field) => {
    const group = FIELD_GROUPS[field as keyof typeof FIELD_GROUPS];
    return group !== undefined && canAccess(actor, setting, group, "edit", isSelf);
  });

/** 1つのまとまりを閲覧・編集できるか（ownは本人のときだけ許可） */
const canAccess = (
  actor: Actor,
  setting: EmployeeAccessSetting,
  group: FieldGroup,
  action: "view" | "edit",
  isSelf: boolean,
) => {
  const scope = groupScopeOf(actor.role, setting, group, action);
  return scope === "all" || (scope === "own" && isSelf);
};

/**
 * 社員登録の処理の流れ（今の最大の社員コードを読む→社員を作る→DBに保存）をここで組み立てる。
 */
export const createEmployee = async (
  repository: EmployeeRepository,
  queryRepository: EmployeeQueryRepository,
  accessSettingRepository: EmployeeAccessSettingRepository,
  actor: Actor,
  data: CreateEmployeeInput,
): Promise<CreateEmployeeResult> => {
  const { role, ...fields } = data;
  if (scopeOf(actor.role, "employee.create") !== "all") {
    return { code: "FORBIDDEN" };
  }
  // システム管理者は管理者を選べない
  if (actor.role === "system_admin" && role === "admin") {
    return { code: "FORBIDDEN" };
  }
  // 新しい社員は本人ではないので、他人として判定する
  const setting = await accessSettingRepository.findByUserId(actor.userId);
  if (!canEdit(actor, setting, fields, false)) {
    return { code: "FORBIDDEN" };
  }
  for (let attempt = 0; ; attempt++) {
    try {
      // 1. 今いちばん大きい社員コードを取得する
      const lastCode = await repository.findLastEmployeeCode();
      // 2. 社員を作る（次の社員コードを決め、業務ルールをチェックする）
      const employee = Employee.create(data, lastCode);
      // 3. 保存する
      const employeeId = await repository.insert(employee, actor.firebaseUid);
      // 4. 保存した社員を読み直す
      const detail = await readSaved(queryRepository, actor, setting, employeeId);
      return { code: "SUCCESS", employeeId, detail };
    } catch (error: unknown) {
      // 同時登録で社員コードが衝突した場合は、採番からやり直す
      if (
        error instanceof DuplicateFieldError &&
        error.field === "employeeCode" &&
        attempt < MAX_RETRIES
      ) {
        continue;
      }
      if (error instanceof EmployeeError) {
        return toErrorResult(error);
      }
      // 想定外のエラー（DB接続エラーなど）はcontrollerで500になる
      throw error;
    }
  }
};

/**
 * 社員更新の処理の流れ（DBから社員を読み込む→変更する→DBに保存）をここで組み立てる。
 * 読み込み後に他の更新が入っていたら、最新の内容を読み込み直してやり直す。
 */
export const updateEmployee = async (
  repository: EmployeeRepository,
  queryRepository: EmployeeQueryRepository,
  accessSettingRepository: EmployeeAccessSettingRepository,
  actor: Actor,
  employeeId: number,
  data: UpdateEmployeeInput,
): Promise<UpdateEmployeeResult> => {
  const { role, ...fields } = data;
  if (role !== undefined && scopeOf(actor.role, "employee.role.edit") !== "all") {
    return { code: "FORBIDDEN" };
  }
  const setting = await accessSettingRepository.findByUserId(actor.userId);
  if (!canEdit(actor, setting, fields, actor.employeeId === employeeId)) {
    return { code: "FORBIDDEN" };
  }

  for (let attempt = 0; ; attempt++) {
    try {
      // 1. DBから社員を読み込む
      const employee = await repository.findById(employeeId);
      if (!employee) {
        return { code: "NOT_FOUND" };
      }
      // 2. 送られてきた項目を変更する（業務ルールのチェックも行う）
      employee.update(data);
      // 3. 保存する
      await repository.update(employee, actor.firebaseUid);
      // 4. 保存した社員を読み直す
      const detail = await readSaved(queryRepository, actor, setting, employeeId);
      return { code: "SUCCESS", detail };
    } catch (error: unknown) {
      // 読み込み後に他の更新が入った場合は、最新の内容を読み込み直してやり直す
      if (error instanceof ConcurrentUpdateError && attempt < MAX_RETRIES) {
        continue;
      }
      if (error instanceof EmployeeError) {
        return toErrorResult(error);
      }
      throw error;
    }
  }
};

/**
 * 社員詳細の処理の流れ（社員アクセス設定を読む→閲覧できるまとまりだけDBから読む）をここで組み立てる。
 */
export const getEmployeeDetail = async (
  queryRepository: EmployeeQueryRepository,
  accessSettingRepository: EmployeeAccessSettingRepository,
  actor: Actor,
  employeeId: number,
): Promise<GetEmployeeDetailResult> => {
  const setting = await accessSettingRepository.findByUserId(actor.userId);
  const detail = await readDetail(queryRepository, actor, setting, employeeId);
  if (!detail) {
    return { code: "NOT_FOUND" };
  }
  return { code: "SUCCESS", detail };
};

/** 閲覧できるまとまりだけDBから読む（基本情報は全員が閲覧できる。存在しなければnull） */
const readDetail = (
  queryRepository: EmployeeQueryRepository,
  actor: Actor,
  setting: EmployeeAccessSetting,
  employeeId: number,
): Promise<EmployeeDetail | null> => {
  const isSelf = actor.employeeId === employeeId;
  const groups = new Set(
    FIELD_GROUP_NAMES.filter((group) => canAccess(actor, setting, group, "view", isSelf)),
  );
  return queryRepository.findDetail(employeeId, groups, scopeOf(actor.role, "employee.role.edit") === "all");
};

/** 保存した社員を詳細と同じ形で読み直す（読めなければnull） */
const readSaved = async (
  queryRepository: EmployeeQueryRepository,
  actor: Actor,
  setting: EmployeeAccessSetting,
  employeeId: number,
): Promise<EmployeeDetail | null> => {
  try {
    return await readDetail(queryRepository, actor, setting, employeeId);
  } catch (error: unknown) {
    console.error(error);
    return null;
  }
};

/** 日本時間の今月（"YYYY-MM"） */
const currentMonthInJst = (now: Date): string =>
  new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 7);

/** 社員一覧（検索条件に変換→DBから読む→ページ情報を付ける。基本情報だけなので全員が見られる） */
export const getEmployeeList = async (
  queryRepository: EmployeeQueryRepository,
  query: EmployeeListQuery,
  now: Date = new Date(),
): Promise<GetEmployeeListResult> => {
  const { page, limit } = query;
  const { items, total } = await queryRepository.findList({
    employeeCode: query.employeeCode,
    name: query.name,
    specialty: query.specialtyFilter,
    workStatus: query.workStatusFilter,
    skillIds: query.skillsFilter?.split(",").map(Number),
    joinedMonth: query.monthly === "true" ? currentMonthInJst(now) : undefined,
    sort: query.sort,
    page,
    limit,
  });
  // 該当が0件でも総ページ数は1
  const totalPage = Math.max(Math.ceil(total / limit), 1);
  return { code: "SUCCESS", page: { items, total, currentPage: page, totalPage } };
};


/**
 * ユーザーidから社員情報を取得するサービス
 * @param userId
 * @returns 社員番号, 氏名
 */
export const getEmployeeSummaryByUserId = (userId: number) => {
  return findEmployeeSummaryByUserId(userId);
};

/**
 * ユーザーが社員情報の各まとまりを閲覧・編集できる範囲（/meで返す。固定のルールを当てはめた後の値）
 * @param userId
 * @param role
 * @returns まとまりごとの閲覧・編集の範囲
 */
export const getAccessSettingByUserId = async (userId: number, role: RoleName) => {
  const setting = await employeeAccessSettingRepository.findByUserId(userId);
  return Object.fromEntries(
    FIELD_GROUP_NAMES.map((group) => [
      group,
      { view: groupScopeOf(role, setting, group, "view"), edit: groupScopeOf(role, setting, group, "edit") },
    ]),
  ) as Record<FieldGroup, { view: Scope; edit: Scope }>;
};

