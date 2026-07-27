import { redirect } from "next/navigation";
import { currentUserId } from "@/lib/session";
import { GoogleSignInButton, DevSignInForm } from "@/components/auth-buttons";
import { Card, CardBody } from "@/components/ui";

// Marketing / sign-in (ARCHITECTURE.md §13). Authenticated users go to /dashboard.
export default async function HomePage() {
  const userId = await currentUserId();
  if (userId) redirect("/dashboard");

  const googleEnabled = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
  const devEnabled = process.env.NODE_ENV === "development";
  const devEmails = devEnabled
    ? ["admin@acme.test", "finance@acme.test", "manager@acme.test", "traveler@acme.test"]
    : [];

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col items-center justify-center px-6 py-16">
      <div className="grid w-full gap-10 md:grid-cols-2 md:items-center">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-indigo-600">
            Corporate Retreat
          </p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight text-slate-900">
            A business-travel operating system.
          </h1>
          <p className="mt-4 text-lg text-slate-600">
            Plan corporate trips, capture expenses with receipt-OCR, route them through
            manager approval, and export clean batches to Concur, Expensify, QuickBooks,
            or CSV — with a full audit trail.
          </p>
          <ul className="mt-6 space-y-2 text-sm text-slate-600">
            <li>• Snap a receipt — AI pre-fills the expense form.</li>
            <li>• Lightweight expense policy, enforced at approval time.</li>
            <li>• Two-tier roles: organizations and trips.</li>
          </ul>
        </div>

        <Card>
          <CardBody className="space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Sign in</h2>
              <p className="text-sm text-slate-500">Access your organizations and trips.</p>
            </div>
            {googleEnabled ? (
              <GoogleSignInButton />
            ) : (
              <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Google OAuth is not configured. Set <code>AUTH_GOOGLE_ID</code> and{" "}
                <code>AUTH_GOOGLE_SECRET</code> to enable it.
              </p>
            )}
            {devEnabled && (
              <>
                <div className="relative py-1 text-center">
                  <span className="bg-white px-2 text-xs uppercase tracking-wide text-slate-400">
                    or, in development
                  </span>
                </div>
                <DevSignInForm emails={devEmails} />
              </>
            )}
          </CardBody>
        </Card>
      </div>
    </main>
  );
}
