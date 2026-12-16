"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ADMIN_LINK, FOUNDER_LINK, MAIN_LINKS as MAIN, MORE_LINKS as MORE } from "@/lib/nav-links";


const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export function SideNav({ isAdmin = false, isFounder = false }: { isAdmin?: boolean; isFounder?: boolean }) {
  const pathname = usePathname();
  const links = [
    ...MAIN,
    ...MORE.filter((l) => l.href !== "/profil"),
    ...(isAdmin ? [ADMIN_LINK] : []),
    ...(isFounder ? [FOUNDER_LINK] : []),
  ];
  return (
    <nav aria-label="Navigation principale" className="flex flex-col gap-1">
      {links.map((link) => {
        const active = isActive(pathname, link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${
              active ? "bg-brand-100 text-brand-900" : "text-stone-600 hover:bg-stone-100"
            }`}
          >
            <span aria-hidden>{link.icon}</span>
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function BottomNav() {
  const pathname = usePathname();
  const moreActive =
    pathname === "/plus" || [...MORE, ADMIN_LINK].some((l) => isActive(pathname, l.href));
  const links = [...MAIN, { href: "/plus", label: "Plus", icon: "☰" }];
  return (
    <nav
      aria-label="Navigation principale"
      className="bottom-nav fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      {links.map((link) => {
        const active = link.href === "/plus" ? moreActive : isActive(pathname, link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${
              active ? "text-brand-700" : "text-stone-500"
            }`}
          >
            <span aria-hidden className="text-xl leading-none">
              {link.icon}
            </span>
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
