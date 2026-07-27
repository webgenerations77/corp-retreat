import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";

/**
 * Returns the current user's id, or null if unauthenticated.
 * Server actions and RSC pages derive userId from here — NEVER from client input.
 */
export async function currentUserId(): Promise<string | null> {
  const session = await auth();
  return session?.user?.id ?? null;
}

/** Like currentUserId but redirects to sign-in when unauthenticated. */
export async function requireUserId(): Promise<string> {
  const userId = await currentUserId();
  if (!userId) redirect("/");
  return userId;
}
