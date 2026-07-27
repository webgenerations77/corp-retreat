import { prisma } from "@/lib/prisma";

/**
 * Platform admin gate (ARCHITECTURE.md §5). Separate from org roles: the
 * comma-separated ADMIN_EMAILS env var is the ENTIRE model — no role column on
 * User. Used only by the /admin route.
 */
export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export async function isAdmin(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });
  if (!user?.email) return false;
  return adminEmails().includes(user.email.toLowerCase());
}
