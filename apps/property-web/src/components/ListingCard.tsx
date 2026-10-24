import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { formatMoney } from "@platform/shared";
import { Icon } from "@platform/ui";

export interface PublicUnit {
  id: string;
  code: string;
  type: string;
  purpose: string;
  bedrooms: number | null;
  areaSqm: number | null;
  floor: number | null;
  priceMinor: number;
  description: string | null;
  projectName: string;
  area: string;
  photoId: string | null;
}

export async function ListingCard({ unit, priority = false }: { unit: PublicUnit; priority?: boolean }) {
  const t = await getTranslations("public");
  const e = await getTranslations("enums");
  const locale = (await getLocale()) as "am" | "en";
  const title = `${e(`UNIT_TYPE.${unit.type}`)} · ${unit.projectName}`;
  return (
    <Link href={`/listings/${unit.id}`} className="card listing-card">
      <div className="media">
        {unit.photoId ? (
          // Plain img: photos come from the API proxy; width and height prevent layout shift.
          <img
            className="photo"
            src={`/api/public/photos/${unit.photoId}?size=thumb`}
            alt={t("photoOf", { name: title })}
            width={640}
            height={480}
            loading={priority ? "eager" : "lazy"}
            decoding="async"
          />
        ) : (
          <div className="photo photo-placeholder" aria-hidden="true">
            <Icon name="building" size={40} />
          </div>
        )}
        <span className={`badge ${unit.purpose === "RENT" ? "brand" : "ok"}`}>{e(`UNIT_PURPOSE.${unit.purpose}`)}</span>
      </div>
      <div className="body">
        <span className="title">{title}</span>
        <span className="meta">
          <span>
            <Icon name="pin" size={15} />
            {unit.area}
          </span>
          {unit.bedrooms ? (
            <span>
              <Icon name="bed" size={15} />
              {t("bedroomsShort", { count: unit.bedrooms })}
            </span>
          ) : null}
          {unit.areaSqm ? (
            <span>
              <Icon name="ruler" size={15} />
              {t("sqm", { value: unit.areaSqm })}
            </span>
          ) : null}
        </span>
        <span className="price">
          {formatMoney(unit.priceMinor, locale)}
          {unit.purpose === "RENT" ? <span className="per"> {t("perMonth")}</span> : null}
        </span>
      </div>
    </Link>
  );
}
