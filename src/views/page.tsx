import type { ReactNode } from "react";
import socialImage from "~/assets/super-hn-social.png?url";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "~/lib/site";
import type { Markup } from "~/lib/template";
import { Header } from "./header";

const WEBSITE_DATA = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  description: SITE_DESCRIPTION,
  name: SITE_NAME,
  url: SITE_URL,
};

interface PageProps {
  canonical: string;
  title?: string;
  description?: string;
  noindex?: boolean;
  openGraphType?: "article" | "profile" | "website";
  structuredData?: unknown;
  children: ReactNode;
}

// Emit dense, already escaped lists and comment trees as one string in Flight.
// Only the server's HTML template tag can supply Markup here.
export function Content({ markup }: { markup: Markup }) {
  return <main id="content" dangerouslySetInnerHTML={{ __html: markup.value }} />;
}

export function Page({
  canonical,
  title,
  description = SITE_DESCRIPTION,
  noindex,
  openGraphType = "website",
  structuredData = WEBSITE_DATA,
  children,
}: PageProps) {
  const pageTitle = title === undefined ? SITE_NAME : `${title} | ${SITE_NAME}`;
  const canonicalUrl = new URL(canonical, SITE_URL).href;
  const socialImageUrl = new URL(socialImage, SITE_URL).href;
  const jsonLd = JSON.stringify(structuredData).replaceAll("<", "\\u003c");

  return (
    <>
      <title>{pageTitle}</title>
      <meta name="description" content={description} />
      {noindex && <meta name="robots" content="noindex, follow" />}
      <meta property="og:type" content={openGraphType} />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:title" content={pageTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={canonicalUrl} />
      <meta property="og:image" content={socialImageUrl} />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={pageTitle} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={socialImageUrl} />
      <link rel="canonical" href={canonicalUrl} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <Header path={canonical} />
      {children}
    </>
  );
}
