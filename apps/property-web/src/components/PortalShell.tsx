"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, type ReactNode } from "react";
import { Icon, Loading, useActiveNavItemInView } from "@platform/ui";
import { homeFor, useSession } from "@/lib/session";
import { LanguageSwitch } from "./LanguageSwitch";

/** Top bar for landlords and tenants: their home, account, language, and sign out. */
export function PortalShell({ children }: { children: ReactNode }) {
  const t = useTranslations("nav");
  const p = useTranslations("portal");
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
              <Icon name="home" size={18} />
            </span>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{t("portal")}</span>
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
          <nav ref={navRef} className="nav" aria-label={t("portal")}>
            <Link href={home} aria-current={pathname === home ? "page" : undefined}>
              <Icon name="home" size={16} />
              {p("home")}
            </Link>
            <Link href="/portal/account" aria-current={pathname === "/portal/account" ? "page" : undefined}>
              <Icon name="user" size={16} />
              {p("account")}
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
