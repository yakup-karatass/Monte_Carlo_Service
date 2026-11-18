import { useEffect, useRef, useState } from "react";
import { href, useRoute, type Route } from "./router";
import { Icon, Logo, ThemeToggle } from "./components/common";
import { AppStateProvider } from "./state/AppState";
import { useAppState } from "./state/AppState";
import { Landing } from "./pages/Landing";
import { Wizard } from "./pages/Wizard";
import { Results } from "./pages/Results";
import { Saved } from "./pages/Saved";
import { Methodology } from "./pages/Methodology";
import { Validation } from "./pages/Validation";
import { About } from "./pages/About";
import { NotFound } from "./pages/NotFound";
import { LANGS, setLang, t, useLang } from "./i18n";

const NAV: Array<{ route: Exclude<Route, "notfound" | "landing">; label: string }> = [
  { route: "plan", label: "Plan" },
  { route: "results", label: "Results" },
  { route: "saved", label: "Saved" },
  { route: "methodology", label: "Methodology" },
  { route: "validation", label: "Validation" },
  { route: "about", label: "About" },
];

// Labels and titles are English source strings; t() translates them at render time.
const TITLES: Record<Route, string> = {
  landing: "RiskLens: see the range of outcomes before you invest",
  plan: "Plan a simulation | RiskLens",
  results: "Results | RiskLens",
  saved: "Saved scenarios | RiskLens",
  methodology: "Methodology | RiskLens",
  validation: "Validation | RiskLens",
  about: "About and disclaimer | RiskLens",
  notfound: "Page not found | RiskLens",
};

function Page({ route }: { route: Route }) {
  switch (route) {
    case "landing":
      return <Landing />;
    case "plan":
      return <Wizard />;
    case "results":
      return <Results />;
    case "saved":
      return <Saved />;
    case "methodology":
      return <Methodology />;
    case "validation":
      return <Validation />;
    case "about":
      return <About />;
    default:
      return <NotFound />;
  }
}

export function App() {
  const route = useRoute();
  return (
    <AppStateProvider>
      <AppShell route={route} />
    </AppStateProvider>
  );
}

function AppShell({ route }: { route: Route }) {
  const { run } = useAppState();
  const lang = useLang(); // re-renders the whole shell (and every page) on a language change
  const [menuOpen, setMenuOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const prevRoute = useRef(route);

  useEffect(() => {
    document.title = t(TITLES[route]);
    setMenuOpen(false);
    // Compare with the previous route (not a first-run flag): StrictMode runs effects twice.
    if (prevRoute.current === route) return;
    prevRoute.current = route;
    window.scrollTo({ top: 0 });
    // Move focus to the new page so screen-reader and keyboard users start at its top.
    mainRef.current?.focus({ preventScroll: true });
  }, [route, lang]);

  return (
    <>
      <a className="skip-link" href="#main" onClick={(e) => {
        e.preventDefault();
        mainRef.current?.focus();
      }}>
        {t("Skip to content")}
      </a>
      <header className="site-header">
        <div className="wrap">
          <a className="brand" href={href("landing")}>
            <Logo />{t("RiskLens")}</a>
          <button
            type="button"
            className="icon-btn menu-button"
            aria-expanded={menuOpen}
            aria-controls="main-nav-list"
            aria-label={menuOpen ? t("Close menu") : t("Open menu")}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <Icon name={menuOpen ? "x" : "menu"} />
          </button>
          <nav className={`main-nav${menuOpen ? " open" : ""}`} aria-label={t("Main")}>
            <ul id="main-nav-list">
              {NAV.filter((n) => n.route !== "results" || run.request !== null || route === "results").map((n) => (
                <li key={n.route}>
                  <a href={href(n.route)} aria-current={route === n.route ? "page" : undefined}>
                    {t(n.label)}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <LanguageSwitch />
          <ThemeToggle />
        </div>
      </header>
      <main id="main" ref={mainRef} tabIndex={-1} style={{ outline: "none" }}>
        <Page route={route} />
      </main>
      <footer className="site-footer">
        <div className="wrap">
          <p>{t("Educational simulation. Not investment advice. Everything runs in your browser; nothing you enter is sent anywhere.")}</p>
          <p>
            <a href={href("about")}>{t("About and disclaimer")}</a>
          </p>
        </div>
      </footer>
    </>
  );
}

/** EN | TR switch in the header. */
function LanguageSwitch() {
  const lang = useLang();
  return (
    <div className="lang-switch" role="group" aria-label={t("Language")}>
      {LANGS.map((l) => (
        <button
          type="button"
          key={l.id}
          className={`lang-btn${lang === l.id ? " is-current" : ""}`}
          aria-pressed={lang === l.id}
          lang={l.id}
          title={l.name}
          onClick={() => setLang(l.id)}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
