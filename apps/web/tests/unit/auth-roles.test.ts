import { describe, expect, it } from "vitest";
import { AREA_ROLES, ROLES, ROLE_HOME, isRole } from "@/lib/auth/roles";
import { STAFF_ROLES, navFor } from "@/lib/backoffice/nav";

describe("角色清单（手册第 5 章）", () => {
  it("7 种角色齐全，无多余", () => {
    expect(ROLES).toEqual(["customer", "factory", "warehouse", "finance", "cs", "cs_lead", "admin"]);
  });

  it("isRole 只认合法角色", () => {
    expect(isRole("customer")).toBe(true);
    expect(isRole("admin")).toBe(true);
    expect(isRole("superadmin")).toBe(false);
    expect(isRole(undefined)).toBe(false);
    expect(isRole("")).toBe(false);
  });
});

describe("各端允许角色（AREA_ROLES）", () => {
  it("客户端只有 customer", () => {
    expect(AREA_ROLES.customer).toEqual(["customer"]);
  });

  it("内部端允许本角色 + admin（1.1：管理员看全部）", () => {
    expect(AREA_ROLES.factory).toEqual(["factory", "admin"]);
    expect(AREA_ROLES.warehouse).toEqual(["warehouse", "admin"]);
    expect(AREA_ROLES.finance).toEqual(["finance", "admin"]);
    expect(AREA_ROLES.admin).toEqual(["admin"]);
  });

  it("客服端允许 cs / cs_lead / admin", () => {
    expect(AREA_ROLES.cs).toEqual(["cs", "cs_lead", "admin"]);
  });

  it("每个端都不允许无关角色进入（越权拦截的基础）", () => {
    // 客户不能进工厂端
    expect(AREA_ROLES.factory).not.toContain("customer");
    // 工厂不能进财务端
    expect(AREA_ROLES.finance).not.toContain("factory");
    // 仓库不能进客服端
    expect(AREA_ROLES.cs).not.toContain("warehouse");
    // finance 不能进 admin 端
    expect(AREA_ROLES.admin).not.toContain("finance");
  });
});

describe("登录后跳转入口（ROLE_HOME，T04）", () => {
  it("7 种角色都有各自入口，且落在允许其访问的端", () => {
    for (const role of ROLES) {
      expect(ROLE_HOME[role]).toBeTruthy();
    }
    // 入口路径与其所属端前缀一致
    expect(ROLE_HOME.customer).toBe("/orders");
    // 2026-12-02：内部角色统一先进后台工作台 /admin（负责人要求“客户以外的角色从后台登录”）
    for (const role of ["factory", "warehouse", "finance", "cs", "cs_lead", "admin"] as const) {
      expect(ROLE_HOME[role]).toBe("/admin");
    }
  });

  it("内部角色入口是后台工作台，由 (staff) 布局按内部角色守卫", () => {
    expect(STAFF_ROLES).not.toContain("customer");
    for (const role of STAFF_ROLES) expect(ROLE_HOME[role]).toBe("/admin");
  });

  it("后台导航：admin 看到运营管理，其他角色只看到自己的区块", () => {
    const areas = (r: Parameters<typeof navFor>[0]) => navFor(r).map((s) => s.area);
    expect(areas("admin")).toContain("admin");
    expect(areas("finance")).toEqual(["home", "finance"]);
    expect(areas("warehouse")).toEqual(["home", "warehouse"]);
    expect(areas("factory")).toEqual(["home", "factory"]);
    expect(areas("cs")).toEqual(["home", "cs"]);
    expect(areas("cs_lead")).toEqual(["home", "cs"]);
  });
});
