import { describe, expect, it } from "vitest";
import { hasAdminPermission } from "../lib/planCheck.js";

describe("named admin permission decisions", () => {
  const permission = "admin.eventos";

  it("allows a user while the exact permission is assigned", () => {
    expect(hasAdminPermission(false, [permission], permission)).toBe(true);
  });

  it("denies a user who was never assigned the permission", () => {
    expect(hasAdminPermission(false, ["admin.dashboard"], permission)).toBe(false);
  });

  it("denies a user immediately after the permission is revoked", () => {
    const beforeRevocation = [permission];
    const afterRevocation = beforeRevocation.filter((key) => key !== permission);

    expect(hasAdminPermission(false, afterRevocation, permission)).toBe(false);
  });

  it("keeps legacy super-admins unrestricted", () => {
    expect(hasAdminPermission(true, [], permission)).toBe(true);
  });
});