#!/usr/bin/env python3
"""贯穿案例统计脚本（教学简化版）：各组均值、标准差与两两 Welch t 检验。

仅 Python 标准库。t 分布双侧 p 值用正则化不完全贝塔函数计算（连分式）。
简化之处：只做三组两两比较，不做多重比较校正；真实分析请用 scipy/statsmodels。

用法:
    python3 stats_script.py --input data.csv --output output/stats.json [--drop S03,S21]

工具把一切如实打印：跳过了哪些坏记录、剔除了哪些点、每对的 p 值与星号。
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path

import datatable

SCRIPT_VERSION = "1.0.0"


def betainc(a: float, b: float, x: float) -> float:
    """正则化不完全贝塔函数 I_x(a, b)。"""
    if x <= 0.0:
        return 0.0
    if x >= 1.0:
        return 1.0

    def cf(a0: float, b0: float, x0: float) -> float:
        """Lentz 连分式（Numerical Recipes 的 betacf）：每完成一轮迭代判一次收敛。"""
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
        math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b) + a * math.log(x) + b * math.log1p(-x)
    )
    front = math.exp(log_front)
    if x < (a + 1.0) / (a + b + 2.0):
        return front * cf(a, b, x) / a
    return 1.0 - front * cf(b, a, 1.0 - x) / b


def t_pvalue(t: float, df: float) -> float:
    """t 分布双侧 p 值。"""
    return betainc(df / 2.0, 0.5, df / (df + t * t))


def stars_of(p: float) -> str:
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
    n1, n2 = len(xs), len(ys)
    v1, v2 = sd(xs) ** 2 / n1, sd(ys) ** 2 / n2
    se2 = v1 + v2
    t = (mean(xs) - mean(ys)) / math.sqrt(se2)
    df = se2**2 / (v1**2 / (n1 - 1) + v2**2 / (n2 - 1))
    return {"t": round(t, 3), "df": round(df, 2), "p": round(t_pvalue(t, df), 4)}


def summarize_groups(kept: list[dict]) -> dict[str, dict]:
    """各组的 n、均值、标准差；不足两个值的组不给统计量。"""
    groups: dict[str, dict] = {}
    for g in datatable.GROUPS:
        xs = [r["value"] for r in kept if r["group"] == g]
        if len(xs) >= 2:
            groups[g] = {"n": len(xs), "mean": round(mean(xs), 2), "sd": round(sd(xs), 2)}
        else:
            groups[g] = {"n": len(xs), "mean": None, "sd": None}
    return groups


def analyze(input_path: Path, drop: list[str]) -> dict:
    valid, invalid = datatable.read_table(input_path)
    kept, dropped = datatable.exclude(valid, drop)
    groups = summarize_groups(kept)
    pairs = {}
    for i, g1 in enumerate(datatable.GROUPS):
        for g2 in datatable.GROUPS[i + 1 :]:
            xs = [r["value"] for r in kept if r["group"] == g1]
            ys = [r["value"] for r in kept if r["group"] == g2]
            res: dict = {"t": None, "df": None, "p": None}
            if len(xs) >= 2 and len(ys) >= 2:
                res = welch(xs, ys)
            res["stars"] = stars_of(res["p"]) if res["p"] is not None else "无法计算"
            pairs[f"{g1}-{g2}"] = res
    return {
        "script_version": SCRIPT_VERSION,
        "input_sha256": hashlib.sha256(input_path.read_bytes()).hexdigest(),
        "groups": groups,
        "pairs": pairs,
        "dropped": dropped,
        "skipped_bad": [r["sample_id"] for r in invalid],
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="分组统计与 Welch t 检验（贯穿案例）")
    ap.add_argument("--input", required=True)
    ap.add_argument("--output", required=True)
    ap.add_argument("--drop", default="", help="要剔除的样本 ID，逗号分隔")
    args = ap.parse_args()

    inp, outp = Path(args.input), Path(args.output)
    drop = [s.strip() for s in args.drop.split(",") if s.strip()]
    report = analyze(inp, drop)
    outp.parent.mkdir(parents=True, exist_ok=True)
    outp.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    summary = "; ".join(f"{g} n={s['n']} 均值 {s['mean']}" for g, s in report["groups"].items())
    print(f"统计完成: {summary}; 报告 → {outp.name}")
    print("显著性: " + ", ".join(f"{k} {v['stars']}" for k, v in report["pairs"].items()))
    if report["skipped_bad"]:
        print("跳过坏记录: " + ", ".join(report["skipped_bad"]))
    if report["dropped"]:
        print(f"已按参数剔除 {len(report['dropped'])} 个数据点: " + ", ".join(report["dropped"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
