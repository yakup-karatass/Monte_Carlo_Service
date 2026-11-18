import { href } from "../router";
import { t } from "../i18n";

export function NotFound() {
  return (
    <div className="page">
      <div className="wrap">
        <h1>{t("Page not found")}</h1>
        <p>{t("This address does not match a page. Start from the home page or plan a simulation.")}</p>
        <div className="btn-row">
          <a className="btn btn-primary" href={href("plan")}>{t("Plan a simulation")}</a>
          <a className="btn btn-secondary" href={href("landing")}>{t("Go to the home page")}</a>
        </div>
      </div>
    </div>
  );
}
