import { describe, it, expect } from "vitest";
import { LoginAuthSchema, MeResponseSchema } from "../types/schemas";

describe("LoginAuthSchema — IDトークンの形式", () => {
  const parse = (idToken: unknown) => LoginAuthSchema.safeParse({ idToken });

  it.each([
    ["署名付きのJWT", "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl-_"],
    ["エミュレーターの署名なしJWT", "eyJhbGciOiJub25lIn0.eyJzdWIiOiIxIn0."],
  ])("%sは通す", (_, idToken) => {
    expect(parse(idToken).success).toBe(true);
  });

  it.each([
    ["空文字", ""],
    ["区切りが足りない", "abc.def"],
    ["区切りが多い", "a.b.c.d"],
    ["空白入り", "a.b .c"],
    ["改行入り", "a.b.c\n"],
    ["JWTで使わない記号", "a.b.c/../x"],
    ["長すぎる", `${"a".repeat(4093)}.b.c`],
    ["文字列以外", 123],
  ])("%sは弾く", (_, idToken) => {
    expect(parse(idToken).success).toBe(false);
  });
});

describe("MeResponseSchema — 社員情報の閲覧・編集の範囲", () => {
  const me = (scope: string) => ({
    email: "a@test.com",
    role: "employee",
    roleLabel: "一般社員",
    employee: null,
    accessSetting: {
      basic: { view: "all", edit: "none" },
      previousFamily: { view: "own", edit: "none" },
      contact: { view: scope, edit: "none" },
      projectHistory: { view: "own", edit: "none" },
      confidential: { view: "own", edit: "none" },
    },
  });

  it.each(["all", "own", "none"])("範囲%sは通す", (scope) => {
    expect(MeResponseSchema.safeParse(me(scope)).success).toBe(true);
  });

  it("廃止した担当者のみ（assigned）は弾く", () => {
    expect(MeResponseSchema.safeParse(me("assigned")).success).toBe(false);
  });
});
