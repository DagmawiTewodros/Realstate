import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { SiteSettings } from "@platform/shared";
import { Icon } from "@platform/ui";
import { publicGet } from "@/lib/server-api";
import { LanguageSwitch } from "@/components/LanguageSwitch";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("nav");
  const p = await getTranslations("public");
  const locale = (await getLocale()) as "am" | "en";
  const site = await publicGet<SiteSettings>("/public/settings").catch(() => null);
  const name = site?.companyName[locale] || site?.companyName.en || "Real estate";
  return (
    <>
      <a className="skip-link" href="#main">
        {p("skipToContent")}
      </a>
      <header className="topbar">
        <div className="container">
          <Link href="/" className="brand">
            <span className="brand-mark">
              <Icon name="home" size={18} />
            </span>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
          </Link>
          <nav className="nav" aria-label={p("mainMenu")}>
            <Link href="/listings">{t("listings")}</Link>
            <Link href="/about">{t("about")}</Link>
            <Link href="/contact">{t("contact")}</Link>
          </nav>
          <div className="actions row">
            <LanguageSwitch />
            <Link href="/login" className="btn small">
              {t("signIn")}
            </Link>
          </div>
        </div>
      </header>
      <main id="main">
        <div className="container">{children}</div>
      </main>
      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="stack" style={{ gap: 6 }}>
            <strong className="brand" style={{ minHeight: 0 }}>
              <span className="brand-mark">
                <Icon name="home" size={18} />
              </span>
              {name}
            </strong>
            {site?.about[locale] ? <span>{site.about[locale].slice(0, 160)}</span> : <span>{p("heroText")}</span>}
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <strong>{p("contactTitle")}</strong>
            {site?.phone ? (
              <a className="footer-item" href={`tel:${site.phone.replace(/\s/g, "")}`}>
                <Icon name="phone" size={16} />
                {site.phone}
              </a>
            ) : null}
            {site?.email ? (
              <a className="footer-item" href={`mailto:${site.email}`}>
                <Icon name="message" size={16} />
                {site.email}
              </a>
            ) : null}
            {site?.address[locale] ? (
              <span className="footer-item">
                <Icon name="pin" size={16} />
                {site.address[locale]}
              </span>
            ) : null}
          </div>
          <div className="stack" style={{ gap: 6 }}>
            {site?.openingHours[locale] ? (
              <>
                <strong>{p("hours")}</strong>
                <span className="footer-item">
                  <Icon name="clock" size={16} />
                  {site.openingHours[locale]}
                </span>
              </>
            ) : null}
            {site?.socialLinks?.length ? (
              <span className="row">
                {site.socialLinks.map((l) => (
                  <a key={l.url} href={l.url} rel="noopener noreferrer" target="_blank">
                    {l.label}
                  </a>
                ))}
              </span>
            ) : null}
          </div>
        </div>
      </footer>
    </>
  );
}
