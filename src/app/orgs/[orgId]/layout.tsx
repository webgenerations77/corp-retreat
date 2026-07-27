import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUserId } from "@/lib/session";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorizeOrg, orgRoleCan, AuthzError, type OrgAction } from "@/lib/authz";
import { TopBar } from "@/components/top-bar";

// Org shell (ARCHITECTURE.md §13). Gates view_org in the layout before any child
// page queries; renders role-aware navigation.
export default async function OrgLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  const userId = await requireUserId();
  const session = await auth();

  let role;
  try {
    const membership = await authorizeOrg(userId, orgId, "view_org");
    role = membership.role;
  } catch (err) {
    if (err instanceof AuthzError) redirect("/dashboard");
    throw err;
  }

  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: orgId },
    select: { name: true },
  });

  const allNavItems: { href: string; label: string; gate?: OrgAction }[] = [
    { href: `/orgs/${orgId}`, label: "Overview" },
    { href: `/orgs/${orgId}/approvals`, label: "Approvals", gate: "approve_expenses" },
    { href: `/orgs/${orgId}/exports`, label: "Exports", gate: "export_expenses" },
    { href: `/orgs/${orgId}/members`, label: "Members", gate: "manage_members" },
    { href: `/orgs/${orgId}/cost-centers`, label: "Cost centers", gate: "manage_cost_centers" },
    { href: `/orgs/${orgId}/policy`, label: "Policy", gate: "manage_policy" },
  ];
  const navItems = allNavItems.filter((item) => !item.gate || orgRoleCan(role, item.gate));

  return (
    <div>
      <TopBar email={session?.user?.email} />
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-6">
          <div className="flex items-center gap-1 overflow-x-auto">
            <span className="mr-3 py-3 text-sm font-semibold text-slate-900">{org.name}</span>
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="whitespace-nowrap rounded-md px-3 py-3 text-sm font-medium text-slate-600 hover:text-indigo-600"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  );
}
