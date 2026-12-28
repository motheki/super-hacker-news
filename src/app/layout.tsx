import favicon32Dark from "~/assets/favicon-32-dark.png?url";
import favicon32 from "~/assets/favicon-32.png?url";
import { Navigation } from "~/client/navigation";
import { SITE_NAME } from "~/lib/site";
import { fontClasses } from "~/views/fonts";
import "~/styles/global.css";

export const dynamic = "force-dynamic";

export default function Layout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={fontClasses}>
      <head>
        <meta name="color-scheme" content="light dark" />
        <meta name="theme-color" content="#fffdf9" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)" />
        <meta name="application-name" content={SITE_NAME} />
        <link rel="icon" href="/super-hn-monochrome.ico" sizes="any" />
        <link rel="shortcut icon" href="/super-hn-monochrome.ico" />
        <link
          rel="icon"
          href={favicon32}
          media="(prefers-color-scheme: light)"
          sizes="32x32"
          type="image/png"
        />
        <link
          rel="icon"
          href={favicon32Dark}
          media="(prefers-color-scheme: dark)"
          sizes="32x32"
          type="image/png"
        />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />
        <link rel="manifest" href="/manifest.webmanifest" />
      </head>
      <body>
        <a className="skip-link" href="#content">
          Skip to content
        </a>
        <div className="site-shell">{children}</div>
        <Navigation />
      </body>
    </html>
  );
}
