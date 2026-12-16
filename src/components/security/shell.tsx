import type { ReactNode } from "react";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { Wordmark } from "@/components/logo";

/** Mise en page des écrans hors application (sécurité, suspension). */
export function SecurityShell({ title, children, icon }: { title: string; children: ReactNode; icon?: IconName }) {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      <div aria-hidden className="bg-aurora pointer-events-none absolute -top-24 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full opacity-20 blur-3xl" />
      <div className="relative w-full max-w-sm">
        <Link href="/" className="rise mb-8 flex justify-center">
          <Wordmark />
        </Link>
        <div className="card rise space-y-4 p-6 sm:p-7" style={{ "--i": 1 } as React.CSSProperties}>
          {icon && (
            <p className="bg-aurora mx-auto flex h-16 w-16 items-center justify-center rounded-3xl text-white shadow-[0_12px_28px_-12px_rgb(106_62_240/0.8)]" aria-hidden>
              <Icon name={icon} className="h-8 w-8" />
            </p>
          )}
          <h1 className="text-center font-display text-2xl font-bold tracking-tight">{title}</h1>
          {children}
        </div>
      </div>
    </main>
  );
}
