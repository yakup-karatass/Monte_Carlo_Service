import { href } from "../router";
import { Disclaimer } from "../components/common";
import { t } from "../i18n";

export function About() {
  return (
    <div className="page">
      <div className="wrap prose">
        <h1>{t("About and disclaimer")}</h1>
        <Disclaimer />
        <h2>{t("What this is")}</h2>
        <p>{t("RiskLens is an educational tool. It simulates many possible futures for an investment plan and shows the range of outcomes under the assumptions you enter. It does not know your situation, it does not predict markets, and it does not tell anyone what to invest in.")}</p>
        <h2>{t("How to read the results")}</h2>
        <ul>
          <li>{t("Every number holds only under the assumptions shown next to it. Different assumptions give different numbers.")}</li>
          <li>{t("The ranges next to each number cover simulation error only, not whether the model or the inputs are right.")}</li>
          <li>{t("Past data and entered assumptions may not describe the future.")}</li>
          <li>{t("Taxes, fees you did not enter, and changes in behavior are not included.")}</li>
        </ul>
        <h2>{t("Privacy")}</h2>
        <p>{t("The simulation runs in your browser. Nothing you enter, and no file you upload, is sent to a server. There are no cookies, accounts, analytics or trackers. Saved scenarios are kept in this browser's storage only.")}</p>
        <h2>{t("Data and licenses")}</h2>
        <p>{t("Bundled data is used only where its license allows redistribution, and each result names its data source and license. If you upload your own data, you are responsible for its license.")}</p>
        <p>{t("More detail:")}{" "}<a href={href("methodology")}>{t("methodology")}</a>{" "}{t("and")}{" "}<a href={href("validation")}>{t("validation")}</a>.
        </p>
      </div>
    </div>
  );
}
