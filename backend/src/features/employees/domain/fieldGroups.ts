import type { EmployeeDetail, FieldGroup, NewEmployeeInput } from "./types";

/**
 * 項目がどのまとまりに属するか（権限の判定に使う）
 * 社員アクセス設定の列（basic_edit・contact_viewなど）のまとまりを項目に設定（ロールはまとまりではなく、ロールで決まる）
 *  */
export const FIELD_GROUPS: Record<Exclude<keyof NewEmployeeInput, "role">, FieldGroup> = {
    // 基本情報（一覧に出る項目を含む）
    name: "basic",
    furigana: "basic",
    specialty: "basic",
    skills: "basic",
    joinDate: "basic",
    workStatus: "basic",
    trainingEndDate: "basic",
    gitHub: "basic",

    // 前職・家族
    previousCompany1Name: "previousFamily",
    previousCompany1StartDate: "previousFamily",
    previousCompany1EndDate: "previousFamily",
    previousCompany2Name: "previousFamily",
    previousCompany2StartDate: "previousFamily",
    previousCompany2EndDate: "previousFamily",
    previousCompany3Name: "previousFamily",
    previousCompany3StartDate: "previousFamily",
    previousCompany3EndDate: "previousFamily",
    hasSpouse: "previousFamily",
    hasChildren: "previousFamily",
    hasDependents: "previousFamily",

    // 連絡先
    email: "contact",
    phone: "contact",
    birthDate: "contact",
    gender: "contact",
    postalCode: "contact",
    prefecture: "contact",
    city: "contact",
    streetAddress: "contact",
    emergencyContactName: "contact",
    emergencyContactRelationship: "contact",
    emergencyContactPhone: "contact",

    // 案件履歴
    projects: "projectHistory",

    // 機密情報
    myNumber: "confidential",
    salaryAccount: "confidential",
    employmentInsuranceNumber: "confidential",
    basicPensionNumber: "confidential",
    weeklyWorkHours: "confidential",
    monthlyEstimatedSalary: "confidential",
};

/** まとまりの呼び名 */
export const FIELD_GROUP_LABELS: Record<FieldGroup, string> = {
    basic: "基本情報",
    previousFamily: "前職・家族",
    contact: "連絡先",
    projectHistory: "案件履歴",
    confidential: "機密情報",
};

/** まとまりの一覧 */
export const FIELD_GROUP_NAMES = Object.keys(FIELD_GROUP_LABELS) as FieldGroup[];

/** 詳細の項目がどのまとまりに属するか（ロールはまとまりではなく、ロールを編集できる人にだけ返す） */
export const DETAIL_FIELD_GROUPS: Record<Exclude<keyof EmployeeDetail, "role">, FieldGroup> = {
    ...FIELD_GROUPS,
    employeeCode: "basic",
};
