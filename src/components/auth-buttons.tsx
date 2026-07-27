"use client";

import { useState } from "react";
import { signIn, signOut } from "next-auth/react";
import { btnPrimary, btnSecondary, inputClass, labelClass } from "@/components/ui";

export function GoogleSignInButton() {
  return (
    <button
      type="button"
      className={btnPrimary}
      onClick={() => signIn("google", { callbackUrl: "/dashboard" })}
    >
      Continue with Google
    </button>
  );
}

export function SignOutButton() {
  return (
    <button type="button" className={btnSecondary} onClick={() => signOut({ callbackUrl: "/" })}>
      Sign out
    </button>
  );
}

/**
 * Dev-only credentials sign-in (email only). Rendered only when the "dev"
 * provider is enabled (NODE_ENV=development). Signs in as a seeded user.
 */
export function DevSignInForm({ emails }: { emails: string[] }) {
  const [email, setEmail] = useState(emails[0] ?? "");
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        signIn("dev", { email, callbackUrl: "/dashboard" });
      }}
    >
      <label className="block">
        <span className={labelClass}>Dev sign-in (email only)</span>
        {emails.length > 0 ? (
          <select
            className={inputClass}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          >
            {emails.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>
        ) : (
          <input
            className={inputClass}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        )}
      </label>
      <button type="submit" className={btnSecondary}>
        Dev sign in
      </button>
    </form>
  );
}
