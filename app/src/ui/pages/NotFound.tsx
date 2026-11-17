import { href } from "../router";

export function NotFound() {
  return (
    <div className="page">
      <div className="wrap">
        <h1>Page not found</h1>
        <p>This address does not match a page. Start from the home page or plan a simulation.</p>
        <div className="btn-row">
          <a className="btn btn-primary" href={href("plan")}>
            Plan a simulation
          </a>
          <a className="btn btn-secondary" href={href("landing")}>
            Go to the home page
          </a>
        </div>
      </div>
    </div>
  );
}
