import { t } from "../i18n";
// "100 futures": a 10×10 icon array. Filled dots reach the goal, hollow rings do not, so the
// picture reads by shape as well as color. Frequency formats are easier to read than percentages.

interface Props {
  outOf100: number;
  reachedLabel: string;
  missedLabel: string;
}

export function Futures({ outOf100, reachedLabel, missedLabel }: Props) {
  const n = Math.max(0, Math.min(100, Math.round(outOf100)));
  const cell = 26;
  const r = 9;
  return (
    <figure className="futures">
      <svg viewBox={`0 0 ${cell * 10} ${cell * 10}`} role="img" aria-label={t("{n} out of 100 simulated futures {reached}; {m} {missed}.", { n, m: 100 - n, reached: reachedLabel, missed: missedLabel })}>
        {Array.from({ length: 100 }, (_, i) => {
          const row = Math.floor(i / 10);
          const col = i % 10;
          const filled = i < n;
          return (
            <circle
              key={i}
              cx={col * cell + cell / 2}
              cy={row * cell + cell / 2}
              r={filled ? r : r - 1}
              fill={filled ? "var(--c-reached)" : "none"}
              stroke={filled ? "none" : "var(--c-missed)"}
              strokeWidth={filled ? 0 : 2}
            />
          );
        })}
      </svg>
      <figcaption>
        <ul className="legend">
          <li>
            <svg width="14" height="14" aria-hidden="true">
              <circle cx="7" cy="7" r="6" fill="var(--c-reached)" />
            </svg>
            {n} {reachedLabel}
          </li>
          <li>
            <svg width="14" height="14" aria-hidden="true">
              <circle cx="7" cy="7" r="5" fill="none" stroke="var(--c-missed)" strokeWidth="2" />
            </svg>
            {100 - n} {missedLabel}
          </li>
        </ul>
      </figcaption>
    </figure>
  );
}
