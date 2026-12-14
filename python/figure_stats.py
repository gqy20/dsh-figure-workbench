#!/usr/bin/env python3
"""Grouped statistics for the interactive figure workbench (stdlib only).

The workbench runs this file with `uv run --no-project python` and communicates
through one JSON request file and one JSON document on stdout. Nothing here
depends on the lesson-nine dataset: columns, group labels, sample numbering and
the comparison pair all come from the request.

Request shape (written by the Host, never by the browser):

    {
      "input": "C:/.../lesson9.csv",
      "mapping": {"sampleId": "sample_id", "group": "group", "value": "value"},
      "groups": ["A", "B", "C"],          # optional; empty means discover
      "exclude": ["S03"],                 # optional analysis exclusion
      "primaryPair": ["A", "B"]           # optional comparison to headline
    }

Response: ok flag, input hash, group summaries, every pairwise Welch test,
invalid records, exclusions, and the effective sample rows. Welch and the
regularized incomplete beta function follow the lesson-nine teaching script;
the additions are arbitrary mappings, arbitrary group labels, and explicit
constant-variance handling.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import platform
import sys
from datetime import datetime, timezone
from pathlib import Path

SCHEMA_VERSION = 1
SCRIPT_VERSION = "1.1.0"

INVALID_REASONS = {
    "missing_id": "样本编号为空",
    "missing_group": "分组为空",
    "missing_value": "取值为空",
    "non_numeric": "取值不是数字",
    "duplicate_id": "样本编号重复",
    "unknown_group": "分组不在任务配置中",
}


def betainc(a: float, b: float, x: float) -> float:
    """Regularized incomplete beta function I_x(a, b)."""
    if x <= 0.0:
        return 0.0
    if x >= 1.0:
        return 1.0

    def cf(a0: float, b0: float, x0: float) -> float:
        """Lentz continued fraction (Numerical Recipes `betacf`)."""
        qab, qap, qam = a0 + b0, a0 + 1.0, a0 - 1.0
        c = 1.0
        d = 1.0 - qab * x0 / qap
        d = 1.0 / (d if abs(d) > 1e-300 else 1e-300)
        h = d
        for m in range(1, 301):
            m2 = 2 * m
            step1 = m * (b0 - m) * x0 / ((qam + m2) * (a0 + m2))
            d = 1.0 + step1 * d
            d = 1.0 / (d if abs(d) > 1e-300 else 1e-300)
            c = 1.0 + step1 / c
            c = c if abs(c) > 1e-300 else 1e-300
            h *= d * c
            step2 = -(a0 + m) * (qab + m) * x0 / ((a0 + m2) * (qap + m2))
            d = 1.0 + step2 * d
            d = 1.0 / (d if abs(d) > 1e-300 else 1e-300)
            c = 1.0 + step2 / c
            c = c if abs(c) > 1e-300 else 1e-300
            delta = d * c
            h *= delta
            if abs(delta - 1.0) < 3e-12:
                break
        return h

    log_front = (
        math.lgamma(a + b)
        - math.lgamma(a)
        - math.lgamma(b)
        + a * math.log(x)
        + b * math.log1p(-x)
    )
    front = math.exp(log_front)
    if x < (a + 1.0) / (a + b + 2.0):
        return front * cf(a, b, x) / a
    return 1.0 - front * cf(b, a, 1.0 - x) / b


def t_pvalue(t: float, df: float) -> float:
    """Two-sided p value of Student's t with `df` degrees of freedom."""
    return betainc(df / 2.0, 0.5, df / (df + t * t))


def stars_of(p: float | None) -> str:
    if p is None:
        return "无法计算"
    if p < 0.001:
        return "***"
    if p < 0.01:
        return "**"
    if p < 0.05:
        return "*"
    return "无"


def mean(xs: list[float]) -> float:
    return sum(xs) / len(xs)


def sd(xs: list[float]) -> float:
    m = mean(xs)
    return math.sqrt(sum((x - m) ** 2 for x in xs) / (len(xs) - 1))


def welch(xs: list[float], ys: list[float]) -> dict:
    """Welch t test with exact zero-variance handling and scale-safe maths.

    Moving a table to another unit must not change p. Both samples are divided
    by one common scale before variances and the Welch-Satterthwaite denominator
    are computed, so very small or very large values neither underflow nor trip
    a fixed absolute threshold. Constant groups are detected by exact equality.
    """
    n1, n2 = len(xs), len(ys)
    if n1 < 2 or n2 < 2:
        return {
            "t": None,
            "df": None,
            "p": None,
            "stars": "无法计算",
            "reason": "insufficient-n",
            "degenerate": None,
        }
    m1, m2 = mean(xs), mean(ys)
    constant1 = all(value == xs[0] for value in xs)
    constant2 = all(value == ys[0] for value in ys)
    if constant1 and constant2:
        # The standard error is exactly zero, so no t statistic exists. Report
        # the reason; never publish a fabricated p of 0 or 1 as a result.
        same = m1 == m2
        return {
            "t": None,
            "df": None,
            "p": None,
            "stars": "无法计算",
            "reason": "zero-standard-error",
            "degenerate": "zero-variance-both",
            "note": (
                "两组均值相同，但方差均为 0，Welch 标准误为 0，p 不可计算"
                if same
                else "两组方差均为 0，Welch 标准误为 0，p 不可计算"
            ),
        }

    scale = max([abs(value) for value in xs + ys] + [1.0])
    sx = [value / scale for value in xs]
    sy = [value / scale for value in ys]
    sm1, sm2 = mean(sx), mean(sy)
    v1 = sd(sx) ** 2 / n1
    v2 = sd(sy) ** 2 / n2
    se2 = v1 + v2
    if se2 <= 0.0:
        return {
            "t": None,
            "df": None,
            "p": None,
            "stars": "无法计算",
            "reason": "zero-standard-error",
            "degenerate": "zero-variance-both",
        }
    t = (sm1 - sm2) / math.sqrt(se2)
    denominator = v1 * v1 / (n1 - 1) + v2 * v2 / (n2 - 1)
    if denominator <= 0.0:
        return {
            "t": None,
            "df": None,
            "p": None,
            "stars": "无法计算",
            "reason": "degenerate-df",
            "degenerate": "zero-variance",
        }
    df = se2 * se2 / denominator
    p = t_pvalue(t, df)
    return {
        "t": round(t, 3),
        "df": round(df, 2),
        "p": round(p, 4),
        "stars": stars_of(p),
        "reason": None,
        "degenerate": "zero-variance-one-side" if (v1 <= 0.0 or v2 <= 0.0) else None,
    }


def read_table(path: Path, mapping: dict, groups: list[str]) -> tuple[list[dict], list[dict], list[str]]:
    """Return (valid rows, invalid rows, header)."""
    sample_key = mapping["sampleId"]
    group_key = mapping["group"]
    value_key = mapping["value"]

    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.reader(handle)
        try:
            raw_header = next(reader)
        except StopIteration:
            raise ValueError("empty-table")
        header = [cell.strip() for cell in raw_header]
        missing = [key for key in (sample_key, group_key, value_key) if key not in header]
        if missing:
            raise KeyError(",".join(missing))
        index = {name: position for position, name in enumerate(header)}
        if len(set(header)) != len(header):
            raise ValueError("duplicate-column")

        known_groups = set(groups)
        valid: list[dict] = []
        invalid: list[dict] = []
        seen: set[str] = set()
        for line_number, cells in enumerate(reader, start=2):
            if not cells or all(cell.strip() == "" for cell in cells):
                continue

            def cell(key: str) -> str:
                position = index[key]
                if position >= len(cells):
                    return ""
                return cells[position].strip()

            sample_id = cell(sample_key)
            group = cell(group_key)
            raw_value = cell(value_key)

            if sample_id == "":
                invalid.append({"row": line_number, "sampleId": "", "reason": "missing_id"})
                continue
            if group == "":
                invalid.append({"row": line_number, "sampleId": sample_id, "reason": "missing_group"})
                continue
            if known_groups and group not in known_groups:
                invalid.append({"row": line_number, "sampleId": sample_id, "reason": "unknown_group"})
                continue
            if raw_value == "":
                invalid.append({"row": line_number, "sampleId": sample_id, "reason": "missing_value"})
                continue
            try:
                value = float(raw_value)
            except ValueError:
                invalid.append({"row": line_number, "sampleId": sample_id, "reason": "non_numeric"})
                continue
            if not math.isfinite(value):
                invalid.append({"row": line_number, "sampleId": sample_id, "reason": "non_numeric"})
                continue
            if sample_id in seen:
                invalid.append({"row": line_number, "sampleId": sample_id, "reason": "duplicate_id"})
                continue
            seen.add(sample_id)
            valid.append(
                {
                    "sampleId": sample_id,
                    "group": group,
                    "value": value,
                    "row": line_number,
                }
            )
    return valid, invalid, header


def analyze(request: dict) -> dict:
    mapping = request.get("mapping") or {}
    for key in ("sampleId", "group", "value"):
        if not isinstance(mapping.get(key), str) or mapping[key].strip() == "":
            return failure("bad-mapping", f"列映射缺少 {key}")
    mapping = {key: str(value).strip() for key, value in mapping.items()}

    raw_input = request.get("input")
    if not isinstance(raw_input, str) or raw_input.strip() == "":
        return failure("bad-input", "没有给出数据表路径")
    input_path = Path(raw_input)
    if not input_path.is_file():
        return failure("input-unreadable", f"读不到数据表：{input_path.name}", {"path": str(input_path)})

    groups_requested = request.get("groups")
    if groups_requested is None:
        groups_requested = []
    if not isinstance(groups_requested, list) or not all(isinstance(item, str) for item in groups_requested):
        return failure("bad-groups", "groups 必须是字符串数组")
    groups = [item.strip() for item in groups_requested if item.strip()]

    exclude = request.get("exclude") or []
    if not isinstance(exclude, list) or not all(isinstance(item, str) for item in exclude):
        return failure("bad-exclude", "exclude 必须是字符串数组")
    exclude = [item.strip() for item in exclude if item.strip()]

    primary_pair = request.get("primaryPair")
    if primary_pair is not None:
        if (
            not isinstance(primary_pair, list)
            or len(primary_pair) != 2
            or not all(isinstance(item, str) and item.strip() for item in primary_pair)
        ):
            return failure("bad-primary-pair", "primaryPair 必须是两个分组名")

    try:
        valid, invalid, header = read_table(input_path, mapping, groups)
    except KeyError as error:
        return failure(
            "missing-column",
            f"数据表没有列：{error}",
            {"missing": str(error).split(","), "header": header_of(input_path)},
        )
    except ValueError as error:
        code = str(error)
        if code == "empty-table":
            return failure("empty-table", "数据表没有表头")
        if code == "duplicate-column":
            return failure("duplicate-column", "数据表存在重复列名")
        return failure("bad-table", f"数据表读取失败：{code}")

    if not groups:
        groups = []
        for row in valid:
            if row["group"] not in groups:
                groups.append(row["group"])
    configured = set(groups) if groups_requested else set()
    # Rows from a group outside the configured list are invalid, not silently kept.
    if configured:
        kept: list[dict] = []
        for row in valid:
            if row["group"] not in configured:
                invalid.append({"row": row["row"], "sampleId": row["sampleId"], "reason": "unknown_group"})
            else:
                kept.append(row)
        valid = kept

    requested = set(exclude)
    dropped = [row["sampleId"] for row in valid if row["sampleId"] in requested]
    dropped_set = set(dropped)
    kept = [row for row in valid if row["sampleId"] not in dropped_set]
    missing_exclusions = [sample for sample in exclude if sample not in set(row["sampleId"] for row in valid)]

    group_stats: dict[str, dict] = {}
    for group in groups:
        values = [row["value"] for row in kept if row["group"] == group]
        entry: dict = {
            "n": len(values),
            "mean": None,
            "sd": None,
            "min": None,
            "max": None,
            "constant": False,
        }
        if len(values) >= 2:
            spread = sd(values)
            entry.update(
                {
                    "mean": round(mean(values), 2),
                    "sd": round(spread, 2),
                    "min": round(min(values), 3),
                    "max": round(max(values), 3),
                    "constant": all(value == values[0] for value in values),
                }
            )
        elif len(values) == 1:
            entry.update({"mean": round(values[0], 2), "min": round(values[0], 3), "max": round(values[0], 3)})
        group_stats[group] = entry

    pairs: dict[str, dict] = {}
    degenerate: list[dict] = []
    for first_index, first in enumerate(groups):
        for second in groups[first_index + 1 :]:
            xs = [row["value"] for row in kept if row["group"] == first]
            ys = [row["value"] for row in kept if row["group"] == second]
            result = welch(xs, ys)
            entry = {
                "n1": len(xs),
                "n2": len(ys),
                "t": result["t"],
                "df": result["df"],
                "p": result["p"],
                "stars": result["stars"],
                "reason": result["reason"],
                "degenerate": result["degenerate"],
                "test": "welch",
            }
            if result.get("note"):
                entry["note"] = result["note"]
            if result["degenerate"] is not None or result["reason"] == "insufficient-n":
                degenerate.append({"pair": f"{first}-{second}", **entry})
            pairs[f"{first}-{second}"] = entry

    primary = None
    if primary_pair is not None:
        first_group, second_group = primary_pair[0], primary_pair[1]
        if first_group not in groups or second_group not in groups:
            primary = {
                "key": f"{first_group}-{second_group}",
                "n1": 0,
                "n2": 0,
                "t": None,
                "df": None,
                "p": None,
                "stars": "无法计算",
                "test": "welch",
                "reason": "pair-not-configured",
                "degenerate": None,
            }
        else:
            # Compute in the configured direction so a reversed primary pair
            # (B, A) reports its own n1/n2 and signed t, not a relabelled A-B.
            xs = [row["value"] for row in kept if row["group"] == first_group]
            ys = [row["value"] for row in kept if row["group"] == second_group]
            result = welch(xs, ys)
            primary = {
                "key": f"{first_group}-{second_group}",
                "n1": len(xs),
                "n2": len(ys),
                "t": result["t"],
                "df": result["df"],
                "p": result["p"],
                "stars": result["stars"],
                "test": "welch",
                "reason": result["reason"],
                "degenerate": result["degenerate"],
            }
            if result.get("note"):
                primary["note"] = result["note"]
            if (result["degenerate"] is not None or result["reason"] == "insufficient-n") and not any(
                entry["pair"] == primary["key"] for entry in degenerate
            ):
                degenerate.append({"pair": primary["key"], **primary})

    excluded_rows = [row for row in valid if row["sampleId"] in dropped_set]
    samples = [
        {
            "sampleId": row["sampleId"],
            "group": row["group"],
            "value": row["value"],
            "row": row["row"],
            "excluded": row["sampleId"] in dropped_set,
        }
        for row in valid
    ]

    payload_bytes = input_path.read_bytes()
    return {
        "ok": True,
        "schemaVersion": SCHEMA_VERSION,
        "scriptVersion": SCRIPT_VERSION,
        "runtime": {"python": platform.python_version(), "implementation": platform.python_implementation(),
                    "platform": platform.platform(), "sourceSha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest()},
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "input": {
            "name": input_path.name,
            "path": str(input_path),
            "sha256": hashlib.sha256(payload_bytes).hexdigest(),
            "bytes": len(payload_bytes),
            "header": header,
        },
        "mapping": mapping,
        "groupOrder": groups,
        "groups": group_stats,
        "pairs": pairs,
        "primary": primary,
        "samples": samples,
        "excluded": excluded_rows,
        "dropped": dropped,
        "missingExclusions": missing_exclusions,
        "invalid": invalid,
        "invalidReasons": INVALID_REASONS,
        "degenerate": degenerate,
        "effective": {
            "samples": len(kept),
            "groups": len(groups),
            "excluded": len(excluded_rows),
            "invalid": len(invalid),
        },
    }


def header_of(path: Path) -> list[str]:
    try:
        with path.open("r", encoding="utf-8-sig", newline="") as handle:
            return [cell.strip() for cell in next(csv.reader(handle))]
    except (OSError, StopIteration, csv.Error):
        return []


def failure(code: str, message: str, details: dict | None = None) -> dict:
    return {
        "ok": False,
        "schemaVersion": SCHEMA_VERSION,
        "scriptVersion": SCRIPT_VERSION,
        "error": {"code": code, "message": message, "details": details or {}},
    }


def main() -> int:
    # Keep JSON output UTF-8 on every platform; Windows pipes may default to a
    # legacy code page (cp1252/cp936) that cannot represent Chinese labels.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="Grouped Welch statistics for the figure workbench")
    parser.add_argument("--request", required=True, help="Path to the JSON request file")
    args = parser.parse_args()
    try:
        request = json.loads(Path(args.request).read_text(encoding="utf-8"))
        if not isinstance(request, dict):
            raise ValueError("request-not-object")
    except (OSError, ValueError, json.JSONDecodeError) as error:
        json.dump(failure("bad-request", f"统计请求无法读取：{error}"), sys.stdout, ensure_ascii=False)
        return 0
    try:
        result = analyze(request)
    except Exception as error:  # noqa: BLE001 - report, never dump a traceback to the panel
        result = failure("internal-error", f"统计脚本内部错误：{error}")
    json.dump(result, sys.stdout, ensure_ascii=False)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
