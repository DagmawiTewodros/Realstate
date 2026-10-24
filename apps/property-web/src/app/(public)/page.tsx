import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { EmptyState, Icon } from "@platform/ui";
import { publicGet } from "@/lib/server-api";
import { ListingCard, type PublicUnit } from "@/components/ListingCard";
import { SearchForm } from "@/components/SearchForm";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const t = await getTranslations("public");
  const featured = await publicGet<{ items: PublicUnit[] }>("/public/featured", 60).catch(() => ({ items: [] }));
  const values = [
    { icon: "shield" as const, title: t("value1Title"), text: t("value1Text") },
    { icon: "globe" as const, title: t("value2Title"), text: t("value2Text") },
    { icon: "clock" as const, title: t("value3Title"), text: t("value3Text") },
  ];
  return (
    <div className="stack" style={{ gap: 28 }}>
      <section className="hero" aria-labelledby="hero-title">
        <span className="eyebrow">
          <Icon name="sparkles" size={14} />
          {t("eyebrow")}
        </span>
        <h1 id="hero-title">{t("heroTitle")}</h1>
        <p>{t("heroText")}</p>
        <div className="search-card">
          <SearchForm compact />
        </div>
      </section>

      <section className="value-strip" aria-label={t("whyUs")}>
        {values.map((v) => (
          <div key={v.title} className="value-item">
            <span className="icon-tile">
              <Icon name={v.icon} size={20} />
            </span>
            <div>
              <strong>{v.title}</strong>
              <span>{v.text}</span>
            </div>
          </div>
        ))}
      </section>

      <section className="stack" aria-labelledby="featured-title">
        <div className="section-head">
          <h2 id="featured-title">{t("featured")}</h2>
          <Link href="/listings" className="link-arrow">
            {t("viewAll")}
            <Icon name="arrowRight" size={16} />
          </Link>
        </div>
        {featured?.items.length ? (
          <div className="grid cols-3">
            {featured.items.map((u, i) => (
              <ListingCard key={u.id} unit={u} priority={i < 3} />
            ))}
          </div>
        ) : (
          <EmptyState title={t("noResults")} icon="building" />
        )}
      </section>
    </div>
  );
}
