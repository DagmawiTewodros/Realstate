"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, type ReactNode } from "react";
import type { GymRole } from "@platform/shared";
import { Icon, Loading, type IconName, useActiveNavItemInView } from "@platform/ui";
import { homeFor, useSession } from "@/lib/session";
import { LanguageSwitch } from "./LanguageSwitch";

/** Menu per role. Hidden items are still blocked by the API (see apps/gym-api/API.md). */
export const DESK_MENU: Array<{ href: string; key: string; icon: IconName; roles: GymRole[] }> = [
  { href: "/desk/dashboard", key: "dashboard", icon: "chart", roles: ["OWNER", "GYM_MANAGER"] },
  { href: "/desk", key: "checkin", icon: "qr", roles: ["OWNER", "GYM_MANAGER", "FRONT_DESK"] },
  { href: "/desk/members", key: "members", icon: "users", roles: ["OWNER", "GYM_MANAGER", "FRONT_DESK"] },
  { href: "/desk/trainer", key: "mySchedule", icon: "calendar", roles: ["TRAINER"] },
  { href: "/desk/classes", key: "classes", icon: "calendar", roles: ["OWNER", "GYM_MANAGER", "FRONT_DESK", "TRAINER"] },
  { href: "/desk/plans", key: "plans", icon: "tag", roles: ["OWNER", "GYM_MANAGER"] },
  { href: "/desk/trainers", key: "trainers", icon: "dumbbell", roles: ["OWNER", "GYM_MANAGER"] },
  { href: "/desk/campaigns", key: "campaigns", icon: "message", roles: ["OWNER", "GYM_MANAGER"] },
  { href: "/desk/users", key: "users", icon: "shield", roles: ["OWNER"] },
  { href: "/desk/messages", key: "messages", icon: "message", roles: ["OWNER"] },
  { href: "/desk/settings", key: "settings", icon: "settings", roles: ["OWNER"] },
];

export function DeskShell({ children }: { children: ReactNode }) {
  const t = useTranslations("nav");
  const a = useTranslations("app");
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
  const items = DESK_MENU.filter((m) => m.roles.includes(user.role));
  const active = (href: string) => (href === "/desk" ? pathname === "/desk" : pathname.startsWith(href));
  return (
    <>
      <a className="skip-link" href="#main">
        {t("skip")}
      </a>
      <header className="topbar app">
        <div className="container">
          <Link href={homeFor(user.role)} className="brand">
            <span className="brand-mark">
              <Icon name="dumbbell" size={18} />
            </span>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{a("name")}</span>
          </Link>
          <div className="row">
            <Link href="/account" className="user-chip" title={`${user.name} · ${e(`ROLE.${user.role}`)}`}>
              <Icon name="user" size={16} />
              <span>{user.name}</span>
            </Link>
            <LanguageSwitch signedIn />
            <button type="button" className="icon-button" onClick={() => void logout()} aria-label={t("signOut")} title={t("signOut")}>
              <Icon name="logout" size={18} />
            </button>
          </div>
          <nav ref={navRef} className="nav" aria-label={a("name")}>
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

/** A simple top bar for members (and for the account page). */
export function MemberShell({ children }: { children: ReactNode }) {
  const t = useTranslations("nav");
  const a = useTranslations("app");
  const c = useTranslations("common");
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
  const home = homeFor(user.role);
  return (
    <>
      <a className="skip-link" href="#main">
        {t("skip")}
      </a>
      <header className="topbar app">
        <div className="container">
          <Link href={home} className="brand">
            <span className="brand-mark">
              <Icon name="dumbbell" size={18} />
            </span>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{a("name")}</span>
          </Link>
          <div className="row">
            <span className="user-chip">
              <Icon name="user" size={16} />
              <span>{user.name}</span>
            </span>
            <LanguageSwitch signedIn />
            <button type="button" className="icon-button" onClick={() => void logout()} aria-label={t("signOut")} title={t("signOut")}>
              <Icon name="logout" size={18} />
            </button>
          </div>
          <nav ref={navRef} className="nav" aria-label={a("name")}>
            <Link href={home} aria-current={pathname === home ? "page" : undefined}>
              <Icon name="home" size={16} />
              {t("home")}
            </Link>
            <Link href="/account" aria-current={pathname === "/account" ? "page" : undefined}>
              <Icon name="user" size={16} />
              {t("account")}
            </Link>
          </nav>
        </div>
      </header>
      <main id="main">
        <div className="container">{children}</div>
      </main>
    </>
  );
}
