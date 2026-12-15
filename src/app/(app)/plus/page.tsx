import type { Metadata } from "next";
import Link from "next/link";
import { MORE_LINKS as MORE } from "@/lib/nav-links";

export const metadata: Metadata = { title: "Plus" };

export default function MorePage() {
  return (
    <div className="space-y-6">
      <h1 className="page-title">Plus</h1>
      <ul className="grid grid-cols-2 gap-3">
        {MORE.map((link) => (
          <li key={link.href}>
            <Link href={link.href} className="card flex flex-col items-center gap-2 py-6 hover:border-brand-300">
              <span aria-hidden className="text-3xl">
                {link.icon}
              </span>
              <span className="font-medium">{link.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
