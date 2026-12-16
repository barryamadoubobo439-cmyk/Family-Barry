"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons";
import { ADMIN_LINK, FOUNDER_LINK, MAIN_LINKS as MAIN, MORE_LINKS as MORE } from "@/lib/nav-links";

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export function SideNav({ isAdmin = false, isFounder = false }: { isAdmin?: boolean; isFounder?: boolean }) {
  const pathname = usePathname();
  const groups = [
    { title: "Au quotidien", links: MAIN },
    { title: "Organisation", links: MORE.filter((l) => l.href !== "/profil") },
    ...(isAdmin || isFounder
      ? [{ title: "Gestion", links: [...(isAdmin ? [ADMIN_LINK] : []), ...(isFounder ? [FOUNDER_LINK] : [])] }]
      : []),
  ];
  return (
    <nav aria-label="Navigation principale" className="flex flex-col gap-5">
      {groups.map((g) => (
        <div key={g.title}>
          <p className="eyebrow mb-1.5 px-3">{g.title}</p>
          <ul className="flex flex-col gap-0.5">
            {g.links.map((link) => {
              const active = isActive(pathname, link.href);
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    aria-current={active ? "page" : undefined}
                    className={`group flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-semibold transition duration-200 ${
                      active ? "bg-aurora text-white shadow-[0_10px_24px_-12px_rgba(106,62,240,0.8)]" : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                    }`}
                  >
                    <Icon
                      name={link.icon}
                      className={`h-5 w-5 transition ${active ? "" : "text-stone-400 group-hover:text-brand-600"}`}
                    />
                    {link.label}
                    {link.href === "/fondateur" && !active && (
                      <span className="badge ml-auto bg-amber-100 text-amber-800">★</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function BottomNav() {
  const pathname = usePathname();
  const moreActive = pathname === "/plus" || [...MORE, ADMIN_LINK, FOUNDER_LINK].some((l) => isActive(pathname, l.href));
  const links = [...MAIN, { href: "/plus", label: "Plus", icon: "grid" as const }];
  return (
    <nav
      aria-label="Navigation principale"
      className="bottom-nav fixed inset-x-0 bottom-0 z-20 px-3 pb-[max(env(safe-area-inset-bottom),0.6rem)] md:hidden"
    >
      <div className="glass mx-auto grid h-16 max-w-md grid-cols-5 rounded-[1.6rem] border hairline shadow-[0_16px_40px_-18px_rgba(28,27,45,0.45)]">
        {links.map((link) => {
          const active = link.href === "/plus" ? moreActive : isActive(pathname, link.href);
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold transition active:scale-90 ${
                active ? "text-brand-700" : "text-stone-500"
              }`}
            >
              <span
                className={`flex h-8 w-12 items-center justify-center rounded-full transition duration-300 ${
                  active ? "bg-aurora text-white shadow-[0_8px_18px_-8px_rgba(106,62,240,0.9)]" : ""
                }`}
              >
                <Icon name={link.icon} className="h-[21px] w-[21px]" />
              </span>
              {link.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
