import type { Metadata } from "next";
import Link from "next/link";
import { ADMIN_LINK, FOUNDER_LINK, MORE_LINKS } from "@/lib/nav-links";
import { getFamilyContext } from "@/lib/data";
import { InstallAppButton } from "@/components/install-app";

export const metadata: Metadata = { title: "Plus" };

export default async function MorePage() {
  const { profile, access } = await getFamilyContext();
  const MORE = [
    ...MORE_LINKS,
    ...(profile.role === "admin" ? [ADMIN_LINK] : []),
    ...(access?.is_founder ? [FOUNDER_LINK] : []),
  ];
  return (
    <div className="space-y-6">
      <h1 className="page-title">Plus</h1>
      <InstallAppButton variant="tile" />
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
