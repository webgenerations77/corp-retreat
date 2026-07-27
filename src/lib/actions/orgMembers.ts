"use server";

import { revalidatePath } from "next/cache";
import { OrgRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { authorizeOrg } from "@/lib/authz";
import { requireUserId } from "@/lib/session";
import { runAction, requireString } from "@/lib/actions/helpers";

function parseRole(value: FormDataEntryValue | null): OrgRole {
  const v = String(value ?? "");
  if (v in OrgRole) return v as OrgRole;
  throw new Error(`Invalid role: ${v}`);
}

/**
 * Invite a member by email. Gate: manage_members (ADMIN).
 *
 * v1 pending-invite handling (§16.5): if a User with this email already exists
 * they are added immediately; otherwise a lightweight User row is created (no
 * accounts/sessions) that is claimed when they first sign in with that email.
 */
export async function inviteMember(orgId: string, formData: FormData) {
  return runAction(async () => {
    const actor = await requireUserId();
    await authorizeOrg(actor, orgId, "manage_members");

    const email = requireString(formData.get("email"), "Email").toLowerCase();
    const role = parseRole(formData.get("role"));

    const user = await prisma.user.upsert({
      where: { email },
      update: {},
      create: { email },
      select: { id: true },
    });

    await prisma.orgMember.upsert({
      where: { orgId_userId: { orgId, userId: user.id } },
      update: {},
      create: { orgId, userId: user.id, role },
    });

    revalidatePath(`/orgs/${orgId}/members`);
  });
}

/** Change a member's role. Gate: manage_members (ADMIN). */
export async function setRole(orgId: string, memberId: string, formData: FormData) {
  return runAction(async () => {
    const actor = await requireUserId();
    await authorizeOrg(actor, orgId, "manage_members");

    const role = parseRole(formData.get("role"));
    const member = await prisma.orgMember.findUniqueOrThrow({
      where: { id: memberId },
      select: { orgId: true, role: true },
    });
    if (member.orgId !== orgId) throw new Error("Member not in this org");

    // Guard: don't allow removing the last ADMIN.
    if (member.role === OrgRole.ADMIN && role !== OrgRole.ADMIN) {
      const adminCount = await prisma.orgMember.count({
        where: { orgId, role: OrgRole.ADMIN },
      });
      if (adminCount <= 1) throw new Error("An org must keep at least one ADMIN");
    }

    await prisma.orgMember.update({ where: { id: memberId }, data: { role } });
    revalidatePath(`/orgs/${orgId}/members`);
  });
}

/** Set a member's reporting manager (drives approval routing, §5). Gate: manage_members. */
export async function setReportsTo(
  orgId: string,
  memberId: string,
  formData: FormData,
) {
  return runAction(async () => {
    const actor = await requireUserId();
    await authorizeOrg(actor, orgId, "manage_members");

    const managerIdRaw = formData.get("managerId");
    const managerId = typeof managerIdRaw === "string" ? managerIdRaw.trim() : "";

    const member = await prisma.orgMember.findUniqueOrThrow({
      where: { id: memberId },
      select: { orgId: true },
    });
    if (member.orgId !== orgId) throw new Error("Member not in this org");

    if (memberId === managerId) throw new Error("A member cannot report to themselves");

    if (managerId) {
      const manager = await prisma.orgMember.findUniqueOrThrow({
        where: { id: managerId },
        select: { orgId: true },
      });
      if (manager.orgId !== orgId) throw new Error("Manager must be in the same org");
    }

    await prisma.orgMember.update({
      where: { id: memberId },
      data: { reportsToId: managerId || null },
    });
    revalidatePath(`/orgs/${orgId}/members`);
  });
}

/** Set a member's cost center. Gate: manage_members. */
export async function setMemberCostCenter(
  orgId: string,
  memberId: string,
  formData: FormData,
) {
  return runAction(async () => {
    const actor = await requireUserId();
    await authorizeOrg(actor, orgId, "manage_members");

    const ccRaw = formData.get("costCenterId");
    const costCenterId = typeof ccRaw === "string" ? ccRaw.trim() : "";

    const member = await prisma.orgMember.findUniqueOrThrow({
      where: { id: memberId },
      select: { orgId: true },
    });
    if (member.orgId !== orgId) throw new Error("Member not in this org");

    await prisma.orgMember.update({
      where: { id: memberId },
      data: { costCenterId: costCenterId || null },
    });
    revalidatePath(`/orgs/${orgId}/members`);
  });
}

/** Remove a member. Gate: manage_members. */
export async function removeMember(orgId: string, memberId: string) {
  return runAction(async () => {
    const actor = await requireUserId();
    await authorizeOrg(actor, orgId, "manage_members");

    const member = await prisma.orgMember.findUniqueOrThrow({
      where: { id: memberId },
      select: { orgId: true, role: true },
    });
    if (member.orgId !== orgId) throw new Error("Member not in this org");
    if (member.role === OrgRole.ADMIN) {
      const adminCount = await prisma.orgMember.count({
        where: { orgId, role: OrgRole.ADMIN },
      });
      if (adminCount <= 1) throw new Error("An org must keep at least one ADMIN");
    }

    await prisma.orgMember.delete({ where: { id: memberId } });
    revalidatePath(`/orgs/${orgId}/members`);
  });
}
