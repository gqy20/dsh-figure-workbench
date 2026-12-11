"""数据表读取（贯穿案例共用）。仅 Python 标准库。

表格式：CSV，列 sample_id, group, value。坏记录原因：
missing_value / non_numeric / duplicate_id / unknown_group。
"""

from __future__ import annotations

import csv
from pathlib import Path

GROUPS = ("A", "B", "C")


def read_table(path: Path) -> tuple[list[dict], list[dict]]:
    """返回 (有效记录, 坏记录)。"""
    valid: list[dict] = []
    invalid: list[dict] = []
    seen: set[str] = set()
    with path.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            sid, group = row["sample_id"], row["group"]
            raw = (row["value"] or "").strip()
            if not raw:
                invalid.append({"sample_id": sid, "reason": "missing_value"})
                continue
            try:
                value = float(raw)
            except ValueError:
                invalid.append({"sample_id": sid, "reason": "non_numeric"})
                continue
            if sid in seen:
                invalid.append({"sample_id": sid, "reason": "duplicate_id"})
                continue
            if group not in GROUPS:
                invalid.append({"sample_id": sid, "reason": "unknown_group"})
                continue
            seen.add(sid)
            valid.append({"sample_id": sid, "group": group, "value": value})
    return valid, invalid


def exclude(valid: list[dict], drop: list[str]) -> tuple[list[dict], list[str]]:
    """按样本 ID 剔除记录，返回 (保留记录, 实际被剔除的 ID)。"""
    dropped = [r["sample_id"] for r in valid if r["sample_id"] in drop]
    return [r for r in valid if r["sample_id"] not in drop], dropped
