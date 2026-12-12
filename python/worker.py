"""Inside the restricted child only. The parent rechecks coverage and grouping."""

import json
import runpy
import site
import sys
import traceback
from pathlib import Path


def run():
    site.addsitedir(sys.argv[1])
    records = json.loads(Path("records.json").read_text(encoding="utf-8"))
    scope = runpy.run_path("analysis.py", run_name="analysis")
    ids = [r["id"] for r in records]
    mapped = scope["transform"](records)
    if (
        not isinstance(mapped, dict)
        or any(type(k) is not int for k in mapped)
        or set(mapped) != set(ids)
    ):
        raise ValueError("transform 必须为每条输入返回一个整数记录编号，不得遗漏或新增")
    aggregate = scope.get("aggregate")
    groups = {}
    for i in ids:
        item = mapped[i]
        if "drop" in item:
            continue
        key = (str(item.get("series", "")), item["x"], None if aggregate else i)
        groups.setdefault(key, []).append(i)
    points = []
    for (series, x, _), group in groups.items():
        ys = [mapped[i]["y"] for i in group]
        y = aggregate(ys, x, series) if aggregate else ys[0]
        points.append(
            {
                "x": x,
                "series": series,
                "records": group,
                "y": y,
                "id": f"p{len(points) + 1}",
            }
        )
    summary = scope["summarize"](points) if "summarize" in scope else {}
    return {
        "mapped": mapped,
        "grouped": bool(aggregate),
        "points": points,
        "analysis": summary,
    }


if __name__ == "__main__":
    try:
        text = json.dumps(run(), ensure_ascii=False, allow_nan=False)
    except BaseException:  # noqa: BLE001 - report even a script-initiated exit to the parent
        text = json.dumps({"error": traceback.format_exc()[-1800:]})
    Path("output.json").write_text(text, encoding="utf-8")
