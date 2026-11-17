// Applies the saved theme before first paint. Storage may be blocked (private windows).
try {
  var t = localStorage.getItem("risklens-theme");
  if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
} catch (e) {
  /* ignore */
}
