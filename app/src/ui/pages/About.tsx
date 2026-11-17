import { href } from "../router";
import { Disclaimer } from "../components/common";

export function About() {
  return (
    <div className="page">
      <div className="wrap prose">
        <h1>About and disclaimer</h1>
        <Disclaimer />
        <h2>What this is</h2>
        <p>
          RiskLens is an educational tool. It simulates many possible futures for an investment plan and shows the range of
          outcomes under the assumptions you enter. It does not know your situation, it does not predict markets, and it does
          not tell anyone what to invest in.
        </p>
        <h2>How to read the results</h2>
        <ul>
          <li>Every number holds only under the assumptions shown next to it. Different assumptions give different numbers.</li>
          <li>The ranges next to each number cover simulation error only, not whether the model or the inputs are right.</li>
          <li>Past data and entered assumptions may not describe the future.</li>
          <li>Taxes, fees you did not enter, and changes in behavior are not included.</li>
        </ul>
        <h2>Privacy</h2>
        <p>
          The simulation runs in your browser. Nothing you enter, and no file you upload, is sent to a server. There are no
          cookies, accounts, analytics or trackers. Saved scenarios are kept in this browser's storage only.
        </p>
        <h2>Data and licenses</h2>
        <p>
          Bundled data is used only where its license allows redistribution, and each result names its data source and
          license. If you upload your own data, you are responsible for its license.
        </p>
        <p>
          More detail: <a href={href("methodology")}>methodology</a> and <a href={href("validation")}>validation</a>.
        </p>
      </div>
    </div>
  );
}
