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

const NAV: Array<{ route: Exclude<Route, "notfound" | "landing">; label: string }> = [
  { route: "plan", label: "Plan" },
  { route: "results", label: "Results" },
  { route: "saved", label: "Saved" },
  { route: "methodology", label: "Methodology" },
  { route: "validation", label: "Validation" },
  { route: "about", label: "About" },
];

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
  const [menuOpen, setMenuOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const prevRoute = useRef(route);

  useEffect(() => {
    document.title = TITLES[route];
    setMenuOpen(false);
    // Compare with the previous route (not a first-run flag): StrictMode runs effects twice.
    if (prevRoute.current === route) return;
    prevRoute.current = route;
    window.scrollTo({ top: 0 });
    // Move focus to the new page so screen-reader and keyboard users start at its top.
    mainRef.current?.focus({ preventScroll: true });
  }, [route]);

  return (
    <>
      <a className="skip-link" href="#main" onClick={(e) => {
        e.preventDefault();
        mainRef.current?.focus();
      }}>
        Skip to content
      </a>
      <header className="site-header">
        <div className="wrap">
          <a className="brand" href={href("landing")}>
            <Logo />
            RiskLens
          </a>
          <button
            type="button"
            className="icon-btn menu-button"
            aria-expanded={menuOpen}
            aria-controls="main-nav-list"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <Icon name={menuOpen ? "x" : "menu"} />
          </button>
          <nav className={`main-nav${menuOpen ? " open" : ""}`} aria-label="Main">
            <ul id="main-nav-list">
              {NAV.filter((n) => n.route !== "results" || run.request !== null || route === "results").map((n) => (
                <li key={n.route}>
                  <a href={href(n.route)} aria-current={route === n.route ? "page" : undefined}>
                    {n.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <ThemeToggle />
        </div>
      </header>
      <main id="main" ref={mainRef} tabIndex={-1} style={{ outline: "none" }}>
        <Page route={route} />
      </main>
      <footer className="site-footer">
        <div className="wrap">
          <p>Educational simulation. Not investment advice. Everything runs in your browser; nothing you enter is sent anywhere.</p>
          <p>
            <a href={href("about")}>About and disclaimer</a>
          </p>
        </div>
      </footer>
    </>
  );
}
