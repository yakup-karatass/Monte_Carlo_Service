"""Writes synthetic CSV files for manually testing the upload parser (docs/data_sources.md section 8).

The numbers are random (fixed seed), not real market history. Run: python make_samples.py
"""

import random
from pathlib import Path

HERE = Path(__file__).resolve().parent


def months(start_year, n):
    out, y, m = [], start_year, 1
    for _ in range(n):
        out.append(f"{y:04d}-{m:02d}")
        m += 1
        if m > 12:
            y, m = y + 1, 1
    return out


def series(n, seed):
    rnd = random.Random(seed)
    return [
        (rnd.gauss(0.007, 0.045), rnd.gauss(0.003, 0.015), rnd.gauss(0.0022, 0.002))
        for _ in range(n)
    ]


def write(name, lines):
    (HERE / name).write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")


def main():
    ms, rs = months(2005, 180), series(180, 1)
    rows = [f"{m},{a:.6f},{b:.6f},{c:.6f}" for m, (a, b, c) in zip(ms, rs)]
    write("valid_15y_two_assets_inflation.csv", ["date,stocks,bonds,inflation"] + rows)
    write("warn_short_5y.csv", ["date,stocks,bonds,inflation"] + rows[:60])
    write("warn_gap_missing_months.csv", ["date,stocks,bonds,inflation"] + rows[:40] + rows[43:])

    level, levels = 100.0, []
    for m, (a, _b, _c) in zip(ms, rs):
        level *= 1 + a
        levels.append(f"{m}-01,{level:.4f}")
    write("warn_price_levels.csv", ["date,fund_price"] + levels)

    write(
        "ok_semicolon_percent_signs.csv",
        ["date;Global Equity;Cash"] + [f"{m};{a * 100:.3f}%;{0.15:.2f}%" for m, (a, _b, _c) in zip(ms, rs)],
    )

    unsorted = rows[:]
    unsorted[10], unsorted[11] = unsorted[11], unsorted[10]
    write("invalid_unsorted_dates.csv", ["date,stocks,bonds,inflation"] + unsorted)
    write(
        "invalid_decimal_comma.csv",
        ["date;stocks"] + [f"{m};{a:.4f}".replace(".", ",") for m, (a, _b, _c) in zip(ms, rs)],
    )
    write("invalid_percent_as_numbers.csv", ["date,stocks"] + [f"{m},{a * 100:.3f}" for m, (a, _b, _c) in zip(ms, rs)])
    write("invalid_missing_date_header.csv", ["month,stocks"] + [f"{m},{a:.6f}" for m, (a, _b, _c) in zip(ms, rs)])


if __name__ == "__main__":
    main()
