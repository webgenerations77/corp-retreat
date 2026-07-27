import { cache } from "react";
import { OrgRole, TripRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// ============================================================================
// The ONLY permission enforcement point in the app (ARCHITECTURE.md §4.2, §5).
// Role permissions are checked HERE and nowhere else. To add a capability, add
// an action string to the maps below — never inline a role check elsewhere.
// ============================================================================

export type OrgAction =
  | "view_org"
  | "manage_members"
  | "manage_cost_centers"
  | "manage_policy"
  | "create_trip"
  | "view_all_trips"
  | "view_all_expenses"
  | "approve_expenses"
  | "export_expenses"
  | "manage_org_settings";

export type TripAction =
  | "view_trip"
  | "edit_trip"
  | "manage_attendees"
  | "add_booking"
  | "submit_expense"
  | "delete_trip";

// Org role → allowed actions (ARCHITECTURE.md §5, Tier 1 table).
const ORG_ROLE_ACTIONS: Record<OrgRole, OrgAction[]> = {
  ADMIN: [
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
  ],
  FINANCE: [
    "view_org",
    "manage_cost_centers",
    "manage_policy",
    "create_trip",
    "view_all_trips",
    "view_all_expenses",
    "approve_expenses",
    "export_expenses",
  ],
  MANAGER: ["view_org", "create_trip", "approve_expenses"],
  TRAVELER: ["view_org", "create_trip"],
};

// Trip role → allowed actions (ARCHITECTURE.md §5, Tier 2 table).
// Note: `delete_trip` is ADMIN-only among the inherited org roles — enforced
// specially in authorize() below.
const TRIP_ROLE_ACTIONS: Record<TripRole, TripAction[]> = {
  ORGANIZER: [
    "view_trip",
    "edit_trip",
    "manage_attendees",
    "add_booking",
    "submit_expense",
    "delete_trip",
  ],
  ATTENDEE: ["view_trip", "add_booking", "submit_expense"],
};

export class AuthzError extends Error {
  constructor(message = "Not authorized") {
    super(message);
    this.name = "AuthzError";
  }
}

export function orgRoleCan(role: OrgRole, action: OrgAction): boolean {
  return ORG_ROLE_ACTIONS[role].includes(action);
}

export function tripRoleCan(role: TripRole, action: TripAction): boolean {
  return TRIP_ROLE_ACTIONS[role].includes(action);
}

export type OrgMembership = {
  memberId: string;
  orgId: string;
  role: OrgRole;
  costCenterId: string | null;
  reportsToId: string | null;
};

/**
 * Tier 1 — Organization authorization. Deduped per request via React cache().
 * Throws AuthzError on failure; returns the caller's OrgMember on success.
 */
export const authorizeOrg = cache(
  async (
    userId: string,
    orgId: string,
    action: OrgAction,
  ): Promise<OrgMembership> => {
    const member = await prisma.orgMember.findUnique({
      where: { orgId_userId: { orgId, userId } },
      select: {
        id: true,
        orgId: true,
        role: true,
        costCenterId: true,
        reportsToId: true,
      },
    });
    if (!member) {
      throw new AuthzError("Not a member of this organization");
    }
    if (!orgRoleCan(member.role, action)) {
      throw new AuthzError(`Role ${member.role} cannot ${action}`);
    }
    return {
      memberId: member.id,
      orgId: member.orgId,
      role: member.role,
      costCenterId: member.costCenterId,
      reportsToId: member.reportsToId,
    };
  },
);

export type TripAccess = {
  tripId: string;
  orgId: string;
  /** Effective trip role, or "INHERITED_ORG" for org ADMIN/FINANCE with no TripMember row. */
  via: TripRole | "INHERITED_ORG";
  orgRole: OrgRole | null;
};

/**
 * Tier 2 — Trip authorization (ARCHITECTURE.md §5). Resolves the trip's org
 * FIRST: an org ADMIN or FINANCE inherits access to any trip in their org as an
 * implicit ORGANIZER (except delete_trip, which is ADMIN-only). Otherwise a
 * TripMember row + trip-role map lookup is required. Deduped per request.
 */
export const authorize = cache(
  async (
    userId: string,
    tripId: string,
    action: TripAction,
  ): Promise<TripAccess> => {
    const trip = await prisma.trip.findUniqueOrThrow({
      where: { id: tripId },
      select: { id: true, orgId: true },
    });

    // Org ADMIN/FINANCE inherit trip access.
    const orgMember = await prisma.orgMember.findUnique({
      where: { orgId_userId: { orgId: trip.orgId, userId } },
      select: { role: true },
    });

    if (
      orgMember &&
      (orgMember.role === OrgRole.ADMIN || orgMember.role === OrgRole.FINANCE)
    ) {
      // Inherited ORGANIZER access, but delete_trip is ADMIN-only.
      if (action === "delete_trip" && orgMember.role !== OrgRole.ADMIN) {
        // fall through to explicit TripMember check below
      } else {
        return {
          tripId: trip.id,
          orgId: trip.orgId,
          via: "INHERITED_ORG",
          orgRole: orgMember.role,
        };
      }
    }

    // Otherwise require an explicit TripMember row.
    const tripMember = await prisma.tripMember.findUnique({
      where: { tripId_userId: { tripId, userId } },
      select: { role: true },
    });
    if (!tripMember) {
      throw new AuthzError("No access to this trip");
    }
    if (!tripRoleCan(tripMember.role, action)) {
      throw new AuthzError(`Trip role ${tripMember.role} cannot ${action}`);
    }
    return {
      tripId: trip.id,
      orgId: trip.orgId,
      via: tripMember.role,
      orgRole: orgMember?.role ?? null,
    };
  },
);
