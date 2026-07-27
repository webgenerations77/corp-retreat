import Link from "next/link";
import { SignOutButton } from "@/components/auth-buttons";

export function TopBar({ email }: { email?: string | null }) {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
        <Link href="/dashboard" className="flex items-center gap-2">
          <span className="text-lg font-semibold tracking-tight text-slate-900">
            Corporate Retreat
          </span>
        </Link>
        <div className="flex items-center gap-4">
          <Link href="/profile" className="text-sm text-slate-600 hover:text-slate-900">
            {email ?? "Profile"}
          </Link>
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
