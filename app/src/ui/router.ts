// Hash router: works on any static host with base "./" (no server rewrites needed).
import { useEffect, useState } from "react";

export type Route = "landing" | "plan" | "results" | "saved" | "methodology" | "validation" | "about" | "notfound";

const PATHS: Record<string, Route> = {
  "": "landing",
  "/": "landing",
  "/plan": "plan",
  "/results": "results",
  "/saved": "saved",
  "/methodology": "methodology",
  "/validation": "validation",
  "/about": "about",
};

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, "").split("?")[0] ?? "";
  return PATHS[path] ?? "notfound";
}

export function href(route: Exclude<Route, "notfound">): string {
  return route === "landing" ? "#/" : `#/${route}`;
}

export function navigate(route: Exclude<Route, "notfound">): void {
  const target = href(route);
  if (window.location.hash !== target) window.location.hash = target;
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}
