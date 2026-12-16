import type { ReactNode } from "react";
import Link from "next/link";
import { Logo } from "@/components/logo";

/** Mise en page des écrans hors application (sécurité, suspension). */
export function SecurityShell({ title, children, icon }: { title: string; children: ReactNode; icon?: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-8 flex items-center justify-center gap-2">
          <Logo className="h-10 w-10" />
          <span className="text-xl font-bold">Family Barry</span>
        </Link>
        <div className="card space-y-4">
          {icon && (
            <p className="text-center text-4xl" aria-hidden>
              {icon}
            </p>
          )}
          <h1 className="text-center text-xl font-bold">{title}</h1>
          {children}
        </div>
      </div>
    </main>
  );
}
