import { href } from "../router";

export function Methodology() {
  return (
    <div className="page">
      <div className="wrap prose">
        <h1>Methodology</h1>
        <p>
          How the simulation works, what each number means, and where its limits are. This page summarises the project's
          methodology document.
        </p>

        <h2>The monthly loop</h2>
        <p>Every simulated path runs month by month, always in this order:</p>
        <ol>
          <li>Draw one month of returns for every asset from the chosen return model.</li>
          <li>Grow each holding by its return.</li>
          <li>Take one twelfth of the yearly fee.</li>
          <li>Add the monthly contribution, split by the target shares, or take the withdrawal proportionally. If the value would fall to zero or below, the path is marked as having run out.</li>
          <li>Rebalance to the target shares if the rule says so (every month, or in month 12 of each year).</li>
          <li>Track the running high and the largest fall from it, and store the value at each year end.</li>
        </ol>
        <p>
          When results are shown in today's money, the simulation uses real returns: nominal returns with inflation taken out,
          either from the same historical month (bootstrap) or at a fixed rate (lognormal with your own assumptions).
        </p>

        <h2>Return models</h2>
        <h3>Lognormal</h3>
        <p>
          Monthly log returns are drawn from a multivariate normal distribution, with correlations applied through a Cholesky
          factor. Your expected arithmetic yearly return <em>a</em> and volatility <em>s</em> are converted to monthly log
          parameters: σ² = ln(1 + s² / (1 + a)²) per year, mean = ln(1 + a) − σ²/2 per year, both divided by 12. Correlations
          you enter are applied to monthly log returns, which is an approximation. Antithetic pairs (each draw also run with its
          sign flipped) reduce the simulation error for the same number of paths. Weaknesses: thin tails, no volatility
          clustering.
        </p>
        <h3>Student-t (fat tails)</h3>
        <p>
          Like the lognormal model, but each month&apos;s shocks come from a Student-t distribution with ν degrees of freedom
          (5 unless stated otherwise), scaled so the volatility you entered is unchanged. One shared draw per month links the
          assets. The result: very large monthly moves, up and down, happen more often than in the lognormal model.
        </p>
        <h3>Historical bootstrap</h3>
        <p>
          Whole historical months are resampled, all assets and inflation from the same month together, so their relationships
          are kept. Blocks of consecutive months are used (stationary bootstrap, Politis and Romano 1994), which keeps
          short-term clustering. It cannot produce anything worse than the worst stretch in its data.
        </p>
        <p>
          The average block length is chosen from the data (Politis and White 2004, as corrected by Patton, Politis and White
          2009) and shown with the results.
        </p>
        <h3>Historical replay (stress test)</h3>
        <p>
          Your plan is run through every real past period of the chosen length, in the order the months happened. This shows
          what real sequences of good and bad years would have done to the plan. Neighbouring periods share most of their
          months, so the count of periods that reached the goal is a stress test, not a probability, and no simulation range is
          shown for it.
        </p>
        <h3>Why several models</h3>
        <p>
          No single model is right. Running several and showing the range ("roughly 52 to 58%, depending on the model") is
          more honest than one confident number.
        </p>

        <h2>What the numbers mean</h2>
        <div className="scroll-x">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Term</th>
                <th scope="col">Definition</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Goal probability</th>
                <td>Share of paths whose ending value is at or above the goal.</td>
              </tr>
              <tr>
                <th scope="row">Loss probability</th>
                <td>Share of paths whose ending value is below the total amount paid in.</td>
              </tr>
              <tr>
                <th scope="row">Worst-5% outcome</th>
                <td>The 5th percentile of ending values: 5 paths in 100 end below it.</td>
              </tr>
              <tr>
                <th scope="row">Average of the worst 5% (CVaR)</th>
                <td>The mean ending value of the worst 5% of paths.</td>
              </tr>
              <tr>
                <th scope="row">Maximum drawdown</th>
                <td>The largest fall from a running high on a path, measured monthly. Shown as the median and 95th percentile across paths.</td>
              </tr>
              <tr>
                <th scope="row">Ruin probability</th>
                <td>Share of paths that hit zero during withdrawals.</td>
              </tr>
              <tr>
                <th scope="row">Model agreement</th>
                <td>The lowest and highest value of a headline number across the models that were run.</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h2>The ranges next to each number</h2>
        <p>
          Probabilities use a 95% Wilson score interval. Percentiles use an order-statistic interval. Means use the sample mean
          ± 1.96 standard errors (over antithetic pair averages where pairs are used).
        </p>
        <p>
          <strong>These ranges cover simulation error only.</strong> They say how precisely the simulation has estimated the
          number under the model and inputs given. They do not cover model error (the real world is not lognormal, and history
          does not repeat) or estimation error in the inputs. The model agreement panel gives a rough sense of model error.
        </p>

        <h2>Reproducibility</h2>
        <p>
          Paths are simulated in batches of 1,000, each with its own generator seeded from the run's seed, and merged in batch
          order. The same inputs, seed, engine version and data therefore give the same numbers regardless of how many workers
          ran. Every result carries a SHA-256 fingerprint of those ingredients.
        </p>

        <h2>Limits</h2>
        <ul>
          <li>Taxes, behavior changes and regime shifts are not modeled.</li>
          <li>All returns are assumed to be in the chosen currency; currency risk is not modeled.</li>
          <li>Results are only as good as the assumptions or data behind them.</li>
        </ul>
        <p>
          See also the <a href={href("validation")}>validation report</a>, which checks the engine against known answers.
        </p>
      </div>
    </div>
  );
}
