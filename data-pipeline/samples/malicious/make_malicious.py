"""Writes hostile CSV files for the upload parser's security tests (app/src/data/security.test.ts).

Every file here must be REJECTED by the parser with a readable error. Run: python make_malicious.py
The returns are synthetic (fixed seed); only the hostile part of each file matters.
"""

import random
from pathlib import Path

HERE = Path(__file__).resolve().parent


def months(n):
    out, y, m = [], 2000, 1
    for _ in range(n):
        out.append(f"{y:04d}-{m:02d}")
        m += 1
        if m > 12:
            y, m = y + 1, 1
    return out


def rows(n, cols=1, seed=7):
    rnd = random.Random(seed)
    return [",".join([m] + [f"{rnd.gauss(0.006, 0.04):.6f}" for _ in range(cols)]) for m in months(n)]


def with_cell(body, month, value):
    """Replace the value of a one-column body in the row of `month`."""
    lines = body.split("\n")
    return "\n".join(f"{month},{value}" if line.startswith(month + ",") else line for line in lines)


def write(name, text):
    (HERE / name).write_bytes(text.encode("utf-8"))


def main():
    body = "\n".join(rows(120)) + "\n"
    two = "\n".join(rows(120, 2)) + "\n"
    write("formula_header_equals.csv", 'date,"=HYPERLINK(""http://evil.example"",""click"")"\n' + body)
    write("formula_header_plus.csv", "date,+cmd|' /C calc'!A0\n" + body)
    write("formula_header_minus.csv", "date,-2+3+cmd|' /C calc'!A0\n" + body)
    write("formula_header_at.csv", "date,@SUM(1+1)*cmd|' /C calc'!A0\n" + body)
    write("formula_header_tab.csv", 'date,"\t=1+1"\n' + body)
    write("formula_value_cell.csv", "date,stocks\n" + with_cell(body, "2000-03", "=1+1"))
    write("html_script_label.csv", "date,<img src=x onerror=alert(1)>\n" + body)
    write("bidi_override_label.csv", "date,stocks\u202egpj.exe\n" + body)
    write("control_char_label.csv", "date,sto\u0000cks\n" + body)
    write("zero_width_only_label.csv", "date,\u200b\u200b\n" + body)
    write("proto_label.csv", "date,__proto__,constructor\n" + two)
    write("prototype_label.csv", "date,prototype\n" + body)
    write("huge_label.csv", "date," + "A" * 5000 + "\n" + body)
    write("huge_value_cell.csv", "date,stocks\n" + with_cell(body, "2000-02", "0." + "1" * 5000))
    write("too_many_columns.csv", "date," + ",".join(f"c{i}" for i in range(60)) + "\n" + "\n".join(rows(24, 60)) + "\n")
    write("too_many_rows.csv", "date,stocks\n" + "\n".join(rows(12_100)) + "\n")
    write("unterminated_quote.csv", 'date,"stocks\n' + body)
    write("infinity_value.csv", "date,stocks\n" + with_cell(body, "2000-05", "1e999"))
    write("nan_value.csv", "date,stocks\n" + with_cell(body, "2000-05", "NaN"))


if __name__ == "__main__":
    main()
