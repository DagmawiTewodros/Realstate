"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, type ReactNode } from "react";
import { Icon, Loading, type IconName, useActiveNavItemInView } from "@platform/ui";
import { useSession, type SessionUser } from "@/lib/session";
import { LanguageSwitch } from "./LanguageSwitch";

type Role = SessionUser["role"];

/** Menu items per role. Hidden items are still blocked by the API (see docs/PERMISSIONS-property.md). */
export const STAFF_MENU: Array<{ href: string; key: string; icon: IconName; roles: Role[] }> = [
  { href: "/staff", key: "myDay", icon: "calendar", roles: ["SALES_MANAGER", "BROKER"] },
  { href: "/staff/dashboard", key: "dashboard", icon: "chart", roles: ["OWNER", "SALES_MANAGER", "PROPERTY_MANAGER"] },
  { href: "/staff/pipeline", key: "pipeline", icon: "funnel", roles: ["OWNER", "SALES_MANAGER", "BROKER"] },
  { href: "/staff/leads", key: "leads", icon: "list", roles: ["OWNER", "SALES_MANAGER", "BROKER"] },
  { href: "/staff/sale-payments", key: "salePayments", icon: "receipt", roles: ["OWNER", "SALES_MANAGER", "BROKER"] },
  { href: "/staff/customers", key: "customers", icon: "users", roles: ["OWNER", "SALES_MANAGER", "BROKER", "PROPERTY_MANAGER"] },
  { href: "/staff/units", key: "units", icon: "building", roles: ["OWNER", "SALES_MANAGER", "BROKER", "PROPERTY_MANAGER"] },
  { href: "/staff/projects", key: "projects", icon: "home", roles: ["OWNER", "SALES_MANAGER"] },
  { href: "/staff/leases", key: "rentals", icon: "key", roles: ["OWNER", "PROPERTY_MANAGER", "SALES_MANAGER"] },
  { href: "/staff/landlords", key: "landlords", icon: "user", roles: ["OWNER", "PROPERTY_MANAGER", "SALES_MANAGER"] },
  { href: "/staff/maintenance", key: "maintenance", icon: "wrench", roles: ["OWNER", "PROPERTY_MANAGER"] },
  { href: "/staff/arrears", key: "arrears", icon: "alert", roles: ["OWNER", "PROPERTY_MANAGER"] },
  { href: "/staff/imports", key: "imports", icon: "upload", roles: ["OWNER", "SALES_MANAGER", "PROPERTY_MANAGER"] },
  { href: "/staff/users", key: "users", icon: "shield", roles: ["OWNER"] },
  { href: "/staff/messages", key: "messages", icon: "message", roles: ["OWNER"] },
  { href: "/staff/settings", key: "settings", icon: "settings", roles: ["OWNER"] },
];

export function StaffShell({ children }: { children: ReactNode }) {
  const t = useTranslations("nav");
  const c = useTranslations("common");
  const e = useTranslations("enums");
  const { user, loading, logout } = useSession();
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);
  useActiveNavItemInView(navRef, `${pathname}:${user ? user.id : ""}`);

  if (loading || !user) {
    return (
      <main>
        <div className="container">
          <Loading label={c("loading")} />
        </div>
      </main>
    );
  }

  const items = STAFF_MENU.filter((m) => m.roles.includes(user.role));
  const active = (href: string) => (href === "/staff" ? pathname === "/staff" : pathname.startsWith(href));

  return (
    <>
      <a className="skip-link" href="#main">
        {t("skip")}
      </a>
      <header className="topbar app">
        <div className="container">
          <Link href="/staff" className="brand">
            <span className="brand-mark">
              <Icon name="home" size={18} />
            </span>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{t("staff")}</span>
          </Link>
          <div className="row">
            <Link href="/staff/account" className="user-chip" title={`${user.name} · ${e(`ROLE.${user.role}`)}`}>
              <Icon name="user" size={16} />
              <span>{user.name}</span>
            </Link>
            <LanguageSwitch signedIn />
            <button type="button" className="icon-button" onClick={() => void logout()} aria-label={t("signOut")} title={t("signOut")}>
              <Icon name="logout" size={18} />
            </button>
          </div>
          <nav ref={navRef} className="nav" aria-label={t("staff")}>
            {items.map((m) => (
              <Link key={m.href} href={m.href} aria-current={active(m.href) ? "page" : undefined}>
                <Icon name={m.icon} size={16} />
                {t(m.key)}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main id="main">
        <div className="container">{children}</div>
      </main>
    </>
  );
}
