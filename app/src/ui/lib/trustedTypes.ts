// Trusted Types (SEC-05). The CSP says `require-trusted-types-for 'script'; trusted-types default`,
// so every string that reaches a script sink goes through this one "default" policy:
// - script URLs (only `new Worker(...)` in this app) are allowed when same-origin JavaScript or
//   TypeScript (dev) files;
// - HTML and script strings are never allowed (no createHTML / createScript), so any future
//   innerHTML / eval-like sink is blocked by the browser.
// Browsers without Trusted Types ignore the CSP directive, and this function does nothing.

interface TrustedTypePolicyFactoryLike {
  createPolicy(name: string, rules: { createScriptURL?: (input: string) => string }): unknown;
  defaultPolicy?: unknown;
}

/** The script-URL rule of the default policy (exported for tests). */
export function allowScriptUrl(input: string, base: string, origin: string): string {
  const url = new URL(input, base);
  if (url.origin !== origin || !/\.(m?js|ts)$/.test(url.pathname)) {
    throw new TypeError(`Trusted Types: script URL not allowed: ${url.href}`);
  }
  return url.href;
}

export function installTrustedTypesPolicy(): void {
  const tt = (globalThis as { trustedTypes?: TrustedTypePolicyFactoryLike }).trustedTypes;
  if (!tt || tt.defaultPolicy) return;
  tt.createPolicy("default", {
    createScriptURL: (input) => allowScriptUrl(input, document.baseURI, location.origin),
  });
}
