import { describe, it, expect } from "vitest";
import { orgRoleCan, tripRoleCan } from "@/lib/authz";

// Tests for the static role→action maps (ARCHITECTURE.md §5 tables). These are
// the security-critical tables, so pin every cell.

describe("orgRoleCan — Tier 1 table (§5)", () => {
  it("ADMIN can do everything", () => {
    for (const action of [
      "view_org",
      "manage_members",
      "manage_cost_centers",
      "manage_policy",
      "create_trip",
      "view_all_trips",
      "view_all_expenses",
      "approve_expenses",
      "export_expenses",
      "manage_org_settings",
    ] as const) {
      expect(orgRoleCan("ADMIN", action)).toBe(true);
    }
  });

  it("FINANCE cannot manage members or org settings", () => {
    expect(orgRoleCan("FINANCE", "manage_members")).toBe(false);
    expect(orgRoleCan("FINANCE", "manage_org_settings")).toBe(false);
    expect(orgRoleCan("FINANCE", "manage_cost_centers")).toBe(true);
    expect(orgRoleCan("FINANCE", "manage_policy")).toBe(true);
    expect(orgRoleCan("FINANCE", "view_all_expenses")).toBe(true);
    expect(orgRoleCan("FINANCE", "approve_expenses")).toBe(true);
    expect(orgRoleCan("FINANCE", "export_expenses")).toBe(true);
  });

  it("MANAGER can approve but not view-all or export", () => {
    expect(orgRoleCan("MANAGER", "approve_expenses")).toBe(true);
    expect(orgRoleCan("MANAGER", "create_trip")).toBe(true);
    expect(orgRoleCan("MANAGER", "view_all_trips")).toBe(false);
    expect(orgRoleCan("MANAGER", "view_all_expenses")).toBe(false);
    expect(orgRoleCan("MANAGER", "export_expenses")).toBe(false);
    expect(orgRoleCan("MANAGER", "manage_members")).toBe(false);
  });

  it("TRAVELER can only view org and create trips", () => {
    expect(orgRoleCan("TRAVELER", "view_org")).toBe(true);
    expect(orgRoleCan("TRAVELER", "create_trip")).toBe(true);
    expect(orgRoleCan("TRAVELER", "approve_expenses")).toBe(false);
    expect(orgRoleCan("TRAVELER", "view_all_expenses")).toBe(false);
    expect(orgRoleCan("TRAVELER", "export_expenses")).toBe(false);
    expect(orgRoleCan("TRAVELER", "manage_members")).toBe(false);
  });

  it("all four roles can view_org and create_trip", () => {
    for (const role of ["ADMIN", "FINANCE", "MANAGER", "TRAVELER"] as const) {
      expect(orgRoleCan(role, "view_org")).toBe(true);
      expect(orgRoleCan(role, "create_trip")).toBe(true);
    }
  });
});

describe("tripRoleCan — Tier 2 table (§5)", () => {
  it("ORGANIZER can edit, manage attendees, delete", () => {
    expect(tripRoleCan("ORGANIZER", "edit_trip")).toBe(true);
    expect(tripRoleCan("ORGANIZER", "manage_attendees")).toBe(true);
    expect(tripRoleCan("ORGANIZER", "delete_trip")).toBe(true);
    expect(tripRoleCan("ORGANIZER", "add_booking")).toBe(true);
    expect(tripRoleCan("ORGANIZER", "submit_expense")).toBe(true);
    expect(tripRoleCan("ORGANIZER", "view_trip")).toBe(true);
  });

  it("ATTENDEE can view, add bookings, submit expenses — but not edit/manage/delete", () => {
    expect(tripRoleCan("ATTENDEE", "view_trip")).toBe(true);
    expect(tripRoleCan("ATTENDEE", "add_booking")).toBe(true);
    expect(tripRoleCan("ATTENDEE", "submit_expense")).toBe(true);
    expect(tripRoleCan("ATTENDEE", "edit_trip")).toBe(false);
    expect(tripRoleCan("ATTENDEE", "manage_attendees")).toBe(false);
    expect(tripRoleCan("ATTENDEE", "delete_trip")).toBe(false);
  });
});
