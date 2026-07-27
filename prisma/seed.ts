import { PrismaClient, OrgRole, LoyaltyKind } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

// Seed (ARCHITECTURE.md §14 Phase 0): one org, four users covering all roles, a
// reporting line, cost centers, and the global loyalty catalog (§10). Sign in
// as any of these emails via the dev credentials provider.

async function main() {
  // ---- Global loyalty catalog (seeded once, §10) ----
  const loyaltyCatalog: { name: string; kind: LoyaltyKind }[] = [
    { name: "United MileagePlus", kind: LoyaltyKind.AIRLINE },
    { name: "Delta SkyMiles", kind: LoyaltyKind.AIRLINE },
    { name: "American AAdvantage", kind: LoyaltyKind.AIRLINE },
    { name: "Marriott Bonvoy", kind: LoyaltyKind.HOTEL },
    { name: "Hilton Honors", kind: LoyaltyKind.HOTEL },
    { name: "World of Hyatt", kind: LoyaltyKind.HOTEL },
    { name: "Hertz Gold Plus Rewards", kind: LoyaltyKind.RENTAL_CAR },
    { name: "Enterprise Plus", kind: LoyaltyKind.RENTAL_CAR },
  ];
  for (const p of loyaltyCatalog) {
    const existing = await prisma.loyaltyProgram.findFirst({ where: { name: p.name } });
    if (!existing) await prisma.loyaltyProgram.create({ data: p });
  }

  // ---- Users ----
  const users = [
    { email: "admin@acme.test", name: "Ada Admin" },
    { email: "finance@acme.test", name: "Fin Finance" },
    { email: "manager@acme.test", name: "Manny Manager" },
    { email: "traveler@acme.test", name: "Tara Traveler" },
  ];
  const userByEmail: Record<string, string> = {};
  for (const u of users) {
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { name: u.name },
      create: u,
      select: { id: true, email: true },
    });
    userByEmail[u.email] = user.id;
  }

  // ---- Org (idempotent by name) ----
  let org = await prisma.organization.findFirst({ where: { name: "Acme Corp" } });
  if (!org) {
    org = await prisma.organization.create({
      data: { name: "Acme Corp", aiBudgetCents: 500 },
    });
  }

  // Default policy (one per org)
  await prisma.expensePolicy.upsert({
    where: { orgId: org.id },
    update: {},
    create: { orgId: org.id },
  });

  // ---- Cost centers ----
  const eng = await prisma.costCenter.upsert({
    where: { orgId_code: { orgId: org.id, code: "ENG-100" } },
    update: { name: "Engineering" },
    create: { orgId: org.id, code: "ENG-100", name: "Engineering" },
  });
  const sales = await prisma.costCenter.upsert({
    where: { orgId_code: { orgId: org.id, code: "SALES-200" } },
    update: { name: "Sales" },
    create: { orgId: org.id, code: "SALES-200", name: "Sales" },
  });

  // ---- Members with roles ----
  const admin = await prisma.orgMember.upsert({
    where: { orgId_userId: { orgId: org.id, userId: userByEmail["admin@acme.test"] } },
    update: { role: OrgRole.ADMIN },
    create: { orgId: org.id, userId: userByEmail["admin@acme.test"], role: OrgRole.ADMIN, costCenterId: eng.id },
  });
  await prisma.orgMember.upsert({
    where: { orgId_userId: { orgId: org.id, userId: userByEmail["finance@acme.test"] } },
    update: { role: OrgRole.FINANCE },
    create: { orgId: org.id, userId: userByEmail["finance@acme.test"], role: OrgRole.FINANCE, costCenterId: sales.id },
  });
  const manager = await prisma.orgMember.upsert({
    where: { orgId_userId: { orgId: org.id, userId: userByEmail["manager@acme.test"] } },
    update: { role: OrgRole.MANAGER },
    create: { orgId: org.id, userId: userByEmail["manager@acme.test"], role: OrgRole.MANAGER, costCenterId: eng.id },
  });
  // Reporting line: traveler reports to manager.
  await prisma.orgMember.upsert({
    where: { orgId_userId: { orgId: org.id, userId: userByEmail["traveler@acme.test"] } },
    update: { role: OrgRole.TRAVELER, reportsToId: manager.id, costCenterId: eng.id },
    create: {
      orgId: org.id,
      userId: userByEmail["traveler@acme.test"],
      role: OrgRole.TRAVELER,
      reportsToId: manager.id,
      costCenterId: eng.id,
    },
  });

  // Manager reports to admin (so approvals routing has a full chain).
  await prisma.orgMember.update({
    where: { id: manager.id },
    data: { reportsToId: admin.id },
  });

  console.log("Seed complete:");
  console.log("  Org:", org.name, org.id);
  console.log("  Sign in (dev credentials) as any of:");
  for (const u of users) console.log("   -", u.email);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
