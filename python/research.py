# /// script
# requires-python = ">=3.11,<3.15"
# dependencies = ["pydantic-monty==1.7.0", "openpyxl>=3.1.5,<4", "defusedxml==0.7.1", "matplotlib>=3.8,<4"]
# ///
"""Trusted adapter. Monty and AppContainer workers receive detached values only."""

import csv
import hashlib
import importlib.util
import io
import json
import math
import sys
import zipfile
from pathlib import Path

import pydantic_monty as monty

LIMIT = 10000


def tables(path, name):
    ext = Path(name).suffix.lower()
    if ext == ".xlsx":
        from openpyxl import load_workbook

        with zipfile.ZipFile(path) as archive:
            if sum(i.file_size for i in archive.infolist()) > 64 * 1024**2:
                raise ValueError("工作簿解压后超过 64 MiB")
        book = load_workbook(
            io.BytesIO(path.read_bytes()),
            read_only=True,
            data_only=False,
            keep_links=False,
        )
        try:
            for sheet in book:
                if (sheet.max_column or 0) > 256 or (sheet.max_row or 0) > LIMIT + 1:
                    raise ValueError("工作表范围超过限制")
                yield sheet.title, sheet.iter_rows(values_only=True)
        finally:
            book.close()
    elif ext in (".json", ".jsonl"):
        text = path.read_text(encoding="utf-8-sig")
        rows = (
            [json.loads(line) for line in text.splitlines() if line.strip()]
            if ext == ".jsonl"
            else json.loads(text)
        )
        if not isinstance(rows, list) or not all(isinstance(r, dict) for r in rows):
            raise ValueError("JSON 需要对象数组，JSONL 每条记录需要一个对象")
        keys = list(dict.fromkeys(key for row in rows for key in row))
        yield "", iter([keys] + [[row.get(k) for k in keys] for row in rows])
    elif ext in (".csv", ".tsv"):
        with path.open(encoding="utf-8-sig", newline="") as stream:
            yield (
                "",
                csv.reader(
                    stream, delimiter="\t" if ext == ".tsv" else ",", strict=True
                ),
            )
    else:
        raise ValueError("请使用 CSV、TSV、XLSX、JSON 或 JSONL")


def source_rows(base, files):
    rows, profiles = [], []
    for index, source in enumerate(files):
        path = base / f"input-{index}"
        if hashlib.sha256(path.read_bytes()).hexdigest() != source["sha256"]:
            raise ValueError(f"{source['name']} 原件指纹已变化")
        for sheet, values in tables(path, source["name"]):
            header = [str(k if k is not None else "").strip() for k in next(values, [])]
            if not header:
                continue
            if len(header) > 256 or not all(header) or len(header) != len(set(header)):
                raise ValueError(
                    f"{source['name']} {sheet} 表头为空、重复或超过 256 列"
                )
            start = len(rows)
            for line, cells in enumerate(
                values, 1 if source["name"].lower().endswith((".json", ".jsonl")) else 2
            ):
                if len(cells) > len(header):
                    raise ValueError(f"第 {line} 条记录超出表头列数")
                raw = {
                    k: "" if i >= len(cells) or cells[i] is None else str(cells[i])
                    for i, k in enumerate(header)
                }
                rows.append(
                    {
                        "id": len(rows) + 1,
                        "file": index,
                        "sheet": sheet,
                        "row": line,
                        "raw": raw,
                    }
                )
                if len(rows) > LIMIT:
                    raise ValueError(f"当前项目最多 {LIMIT} 条记录")
            profiles.append(
                {
                    "file": index,
                    "sheet": sheet,
                    "columns": header,
                    "count": len(rows) - start,
                    "missing": {
                        k: sum(not r["raw"][k].strip() for r in rows[start:])
                        for k in header
                    },
                }
            )
    if not rows:
        raise ValueError("没有可用数据行")
    return rows, profiles


def evaluate(pool, code, inputs):
    # Separate sessions prevent state, file or network access across records.
    with pool.checkout(
        limits={
            "max_feed_duration_secs": 0.4,
            "max_memory": 8_000_000,
            "max_recursion_depth": 64,
            "max_total_sleep_secs": 0,
        }
    ) as session:
        return session.feed_run(code, inputs=inputs, print_callback=lambda *_: None)


def numeric(value):
    if type(value) not in (float, int) or not math.isfinite(value):
        raise ValueError("y 和聚合结果必须是有限数值")
    return value


def cell(value):
    if value is None:
        return ""
    return str(value)


def fields(r):
    return {k: cell(v) for k, v in r.get("cleaned", r["raw"]).items()}


def write_stage(base, name, data):
    text = json.dumps(data, ensure_ascii=False, allow_nan=False)
    if len(text) > 16_000_000:
        raise ValueError("中间表过大，请拆分项目")
    (base / name).write_text(text, encoding="utf-8")


def safe_cell(value):
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def prepare_table(base, rows, files, plan, cached):
    # The runner, never agent code, owns row identity, source position and exclusions.
    code = plan.get("clean")
    previous = json.loads((base / "table.json").read_text(encoding="utf-8")) if cached else None
    table, keys, budget = [], {}, 0
    with monty.Monty(max_processes=1) as pool:
        for r in rows:
            values = r["raw"]
            if code:
                try:
                    values = previous[r["id"] - 1]["values"] if cached else evaluate(pool, code, {
                        "row": r["raw"], "file": files[r["file"]]["name"],
                        "sheet": r["sheet"], "index": r["id"]
                    })
                    if not isinstance(values, dict) or not 1 <= len(values) <= 256:
                        raise ValueError("清洗应返回包含字段的字典，不能删除记录")
                    for k, val in values.items():
                        if not isinstance(k, str) or not k.strip() or len(k)>200 or k != k.strip():
                            raise ValueError("列名须为非空文本，不能含首尾空格")
                        if val is not None and (type(val) not in (str, bool, int, float)
                             or (type(val)==float and not math.isfinite(val))
                             or (type(val)==int and abs(val)>2**53-1)):
                            raise ValueError("清洗字段须为文本、有限数值、布尔或空值，大整数请保留为文本")
                    budget += len(json.dumps(values, ensure_ascii=False))
                    if budget>16_000_000:
                        raise ValueError("清洗表过大")
                    if table and set(values)!=set(keys):
                        raise ValueError("清洗结果列不一致，缺失值请用 None 占位")
                    r["cleaned"] = values
                except Exception as error:
                    raise ValueError(f"清洗记录 {r['id']} · {error}") from error
            keys.update(dict.fromkeys(values))
            table.append({"id":r["id"], "file":r["file"], "sheet":r["sheet"], "row":r["row"], "values":values})
    write_stage(base, "table.json", table)
    if len(keys)*len(rows)>3_000_000:
        raise ValueError("清洗表过宽，请先统一字段")
    origin = "_record"
    while origin in keys:
        origin = "_" + origin
    with (base / "clean.csv").open("w", encoding="utf-8-sig", newline="") as out:
        writer = csv.writer(out)
        writer.writerow([origin, *map(safe_cell,keys)])
        for item in table:
            writer.writerow([item["id"], *(safe_cell(item["values"].get(k)) for k in keys)])


def verify_rules(rows, plan, check, points, dropped, analysis, statistics=None):
    with monty.Monty(max_processes=1) as pool:
        verdict = (
            evaluate(
                pool,
                check,
                {
                    "points": points,
                    "dropped": dropped,
                    "total": len(rows),
                    "statistics": statistics or {},
                    "table": [r.get("cleaned", r["raw"]) for r in rows] if "table" in check else [],
                    "plan": plan,
                    "analysis": analysis,
                },
            )
            if check.strip()
            else True
        )
        if verdict is not True and not (isinstance(verdict, str) and verdict.strip()):
            raise ValueError("导出规则应返回 True 或退回原因字符串")
        return verdict


def transform(rows, files, plan, full=None):
    groups, dropped = {}, []
    grouped = (
        full["grouped"] if full is not None else bool(plan.get("reduce", "").strip())
    )
    excluded = {
        i: step["reason"]
        for step in plan.get("exclusions", [])
        for i in step["records"]
    }
    with monty.Monty(max_processes=1) as pool:
        for record in rows:
            if record["id"] in excluded:
                dropped.append({"id": record["id"], "reason": excluded[record["id"]]})
                continue
            try:
                item = (
                    full["mapped"][str(record["id"])]
                    if full is not None
                    else evaluate(
                        pool,
                        plan["map"],
                        {
                            "row": fields(record),
                            "cleaned": record.get("cleaned", {}),
                            "file": files[record["file"]]["name"],
                            "sheet": record["sheet"],
                            "index": record["id"],
                        },
                    )
                )
                if isinstance(item, dict) and "drop" in item:
                    reason = (
                        str(item["drop"]).strip()
                        if isinstance(item["drop"], str)
                        else ""
                    )
                    if not reason:
                        raise ValueError("跳过记录时必须说明原因")
                    dropped.append({"id": record["id"], "reason": reason[:500]})
                    continue
                if not isinstance(item, dict) or type(item.get("x")) not in (
                    str,
                    int,
                    float,
                ):
                    raise ValueError("每行返回 {x, y, series} 或 {drop: 原因}")
                x, y, series = (
                    item["x"],
                    numeric(item.get("y")),
                    str(item.get("series", ""))[:128],
                )
                if not isinstance(x, str):
                    numeric(x)
                if len(str(x)) > 200:
                    raise ValueError("横坐标文本过长")
                record["mapped"] = {"x": x, "y": y, "series": series}
                key = (
                    series,
                    x,
                    None if grouped else record["id"],
                )
                groups.setdefault(key, []).append(record)
            except Exception as error:
                raise ValueError(f"记录 {record['id']} · {error}") from error
        if not groups:
            raise ValueError("全部记录被过滤，请检查字段和处理脚本")
        if len(groups) > 3000:
            raise ValueError("超过 3000 个图形对象，请先聚合")
        if full is not None and len(groups) != len(full["points"]):
            raise ValueError("聚合结果数量与来源不一致")
        points = []
        for (series, x, _), group in groups.items():
            ys = [r["mapped"]["y"] for r in group]
            if full is not None:
                returned = full["points"][len(points)]
                if (
                    returned["records"] != [r["id"] for r in group]
                    or returned["series"] != series
                    or returned["x"] != x
                ):
                    raise ValueError("聚合结果与原始记录不一致")
                y = numeric(returned["y"])
                if not grouped and y != ys[0]:
                    raise ValueError("绘图值与映射结果不一致")
            elif grouped:
                y = numeric(
                    evaluate(pool, plan["reduce"], {"ys": ys, "x": x, "series": series})
                )
            else:
                y = ys[0]
            points.append(
                {
                    "id": "p" + str(len(points) + 1),
                    "x": x,
                    "y": y,
                    "series": series,
                    "records": [r["id"] for r in group],
                }
            )
        analysis = {}
        if full is not None or plan.get("analysis", "").strip():
            analysis = (
                full["analysis"]
                if full is not None
                else evaluate(
                    pool,
                    plan["analysis"],
                    {"points": points, "ys": [p["y"] for p in points]},
                )
            )
            if (
                not isinstance(analysis, dict)
                or len(analysis) > 100
                or not all(isinstance(k, str) and len(k) < 200 for k in analysis)
            ):
                raise ValueError("统计脚本须返回指标名到数值的字典（最多 100 项）")
            analysis = {k: numeric(v) for k, v in analysis.items()}
        return {
            "points": points,
            "dropped": dropped,
            "analysis": analysis,
        }


def render(base, result, plan):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib import font_manager

    matplotlib.rcParams.update(
        {
            "svg.hashsalt": "workbench",
            "svg.fonttype": "none",
            "text.parse_math": False,
            "axes.unicode_minus": False,
            "font.size": 11,
        }
    )
    fonts = {f.name for f in font_manager.fontManager.ttflist}
    for face in ["Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", "SimHei"]:
        if face in fonts:
            matplotlib.rcParams["font.family"] = [face, "DejaVu Sans"]
            break
    points = result["points"]
    kind = plan["kind"]
    if kind in ("bar", "heatmap") and len(
        {(p["series"], str(p["x"])) for p in points}
    ) != len(points):
        raise ValueError("同组同横坐标存在多条记录，请明确聚合方式或改用散点图")
    series = list(dict.fromkeys(p["series"] for p in points))
    labels = list(dict.fromkeys(str(p["x"]) for p in points))
    categorical = kind in ("bar", "heatmap") or any(
        isinstance(p["x"], str) for p in points
    )
    if len(series) > 60 or (categorical and len(labels) > 150):
        raise ValueError("分类过多，请改用数值横轴或先聚合")
    colors = plan.get("colors") or [
        "#2364ac",
        "#ce622c",
        "#128077",
        "#8650ad",
        "#a3385d",
    ]
    fig, ax = plt.subplots(figsize=(9, 5.6), dpi=100)
    fig.subplots_adjust(left=0.13, right=0.95, top=0.86, bottom=0.21)
    ax.spines[["top", "right"]].set_visible(False)
    ax.grid(axis="y", color="#e6eaf0", zorder=0)
    ax.set_axisbelow(True)
    ax.set(xlabel=plan["xlabel"], ylabel=plan["ylabel"], title=plan["title"])
    if categorical:
        stride = max(1, math.ceil(len(labels) / 12))
        ax.set_xticks(
            range(0, len(labels), stride), labels[::stride], rotation=22, ha="right"
        )
    if kind == "heatmap":
        ax.set_yticks(range(len(series)), series)
        ax.set_xlim(-0.5, len(labels) - 0.5)
        ax.set_ylim(-0.5, len(series) - 0.5)
        norm = matplotlib.colors.Normalize(
            min(p["y"] for p in points), max(p["y"] for p in points)
        )
        fig.colorbar(matplotlib.cm.ScalarMappable(norm=norm, cmap="viridis"), ax=ax)
    boxes = {}
    result["palette"] = [colors[i % len(colors)] for i in range(len(series))]
    for j, name in enumerate(series):
        group = [p for p in points if p["series"] == name]
        color = colors[j % len(colors)]
        width = 0.76 / len(series)
        for p in group:
            x = labels.index(str(p["x"])) if categorical else p["x"]
            y = p["y"]
            if kind == "bar":
                x += (j - (len(series) - 1) / 2) * width
                obj = ax.bar(x, y, width, color=color)[0]
            elif kind == "heatmap":
                y = j
                obj = ax.add_patch(
                    plt.Rectangle(
                        (x - 0.5, y - 0.5), 1, 1, color=plt.cm.viridis(norm(p["y"]))
                    )
                )
            else:
                obj = ax.plot(
                    x,
                    y,
                    marker=["o", "s", "^", "D"][j % 4],
                    ms=6,
                    color=color,
                    linestyle="none",
                    zorder=3,
                )[0]
            if kind in ("bar", "heatmap"):
                boxes[p["id"]] = obj
            obj.set_gid(p["id"])
            p["pos"] = [x, y]
        if kind == "line":
            coords = sorted(p["pos"] for p in group)
            ax.plot(*zip(*coords), color=color, lw=1.6)
        if name and kind != "heatmap":
            marker = ["o", "s", "^", "D"][j % 4] if kind != "bar" else "s"
            ax.plot([], [], marker=marker, color=color, linestyle="none", label=name)
    for i, label in enumerate(plan.get("labels", [])):
        matches = [p for p in points if p["records"] == label["records"]]
        if len(matches) != 1:
            raise ValueError("标注目标与当前数据不匹配，请重新选择")
        pt = matches[0]
        artist = ax.annotate(label["text"], pt["pos"], xytext=(0, 9), textcoords="offset points", ha="center")
        artist.set_gid("annotation-" + str(i))
    legend = ax.legend(frameon=False) if any(series) and kind != "heatmap" else None
    fig.canvas.draw()
    renderer = fig.canvas.get_renderer()
    w, h = fig.canvas.get_width_height()

    def bounds(artist):
        box = artist.get_window_extent(renderer)
        return [
            round(v * 100, 5)
            for v in (box.x0 / w, 1 - box.y1 / h, box.width / w, box.height / h)
        ]

    # Keep hit geometry in the same hashed result as its source record ids.
    regions = result["regions"] = []
    for role, text in [
        ("title", ax.title),
        ("xlabel", ax.xaxis.label),
        ("ylabel", ax.yaxis.label),
    ]:
        if text.get_text():
            regions.append({"role": role, "bounds": bounds(text)})
    if legend:
        for text, handle in zip(legend.get_texts(), legend.legend_handles):
            b = bounds(text)
            start = bounds(handle)[0]
            b[2] = round(b[0] + b[2] - start, 5)
            b[0] = start
            regions.append({"role": "series", "series": text.get_text(), "bounds": b})
    elif kind == "heatmap":
        for name, text in zip(series, ax.get_yticklabels()):
            if name:
                regions.append(
                    {"role": "series", "series": name, "bounds": bounds(text)}
                )
    for p in points:
        if p["id"] in boxes:
            p["bounds"] = bounds(boxes[p["id"]])
        px, py = ax.transData.transform(p.pop("pos"))
        p["left"], p["top"] = round(px * 100 / w, 4), round(100 - py * 100 / h, 4)
    fig.savefig(base / "figure.svg", metadata={"Date": None})
    plt.close(fig)


def js_text(value):
    if value is None:
        return ""
    if value is True:
        return "true"
    if value is False:
        return "false"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def welch_statistics(base, req, result):
    task = req["plan"]["welch"]
    columns = [task["mapping"]["sampleId"], task["mapping"]["group"], task["mapping"]["value"]]
    raw = [
        [
            js_text(
                (record["cleaned"] if record.get("cleaned") is not None else record["raw"]).get(
                    column
                )
            )
            for column in columns
        ]
        for record in result["rows"]
    ]
    configured = task.get("groupOrder") or []
    groups = (
        configured
        if configured
        else list(dict.fromkeys(cell[1].strip() for cell in raw if cell[1].strip()))
    )
    if not 2 <= len(groups) <= 60:
        raise ValueError("分组检验需要 2 至 60 个有效组名")
    if len(groups) > 2 and not task.get("primaryPair"):
        raise ValueError("存在多组数据，请指定主要比较的两个组")
    primary_pair = task.get("primaryPair") or [groups[0], groups[1]]
    if not all(group in groups for group in primary_pair):
        raise ValueError("主要比较组不属于当前数据")
    exclude = list(
        dict.fromkeys(
            sample
            for step in req["plan"].get("exclusions", [])
            for sample in step.get("samples", [])
        )
    )
    request = {
        "input": "welch.csv",
        "mapping": {"sampleId": "sample_id", "group": "group", "value": "value"},
        "groups": groups,
        "primaryPair": primary_pair,
        "exclude": exclude,
    }
    write_stage(base, "welch-request.json", request)
    script = base / "figure_stats.py"
    spec = importlib.util.spec_from_file_location("dshfw_figure_stats", script)
    module = importlib.util.module_from_spec(spec)
    prior = sys.dont_write_bytecode
    sys.dont_write_bytecode = True
    try:
        spec.loader.exec_module(module)
        report = module.analyze(request)
    except Exception as error:
        raise ValueError("统计脚本失败 · " + str(error)) from error
    finally:
        sys.dont_write_bytecode = prior
    if not report.get("ok"):
        raise ValueError(report.get("error", {}).get("message", "统计失败"))
    report["input"]["path"] = "welch.csv"
    write_stage(base, "statistics.json", report)
    if report["input"]["sha256"] != hashlib.sha256((base / "welch.csv").read_bytes()).hexdigest():
        raise ValueError("统计输入或脚本已变更")
    if report.get("runtime", {}).get("sourceSha256") != hashlib.sha256(script.read_bytes()).hexdigest():
        raise ValueError("统计输入或脚本已变更")
    primary = report.get("primary")
    if primary and primary.get("p") is not None:
        result["analysis"][primary["key"] + " · p"] = primary["p"]
    return {key: report[key] for key in ("groups", "primary", "pairs", "effective")}


def main(base, mode):
    req = json.loads((base / "request.json").read_text(encoding="utf-8"))
    if mode == "preview":
        # Evaluate candidate rules against frozen inputs without running the analysis again.
        outcomes = []
        for index in range(req["count"]):
            case = json.loads((base / f"case-{index}.json").read_text(encoding="utf-8"))
            result = case["result"]
            args = (result["points"], result["dropped"], result["analysis"], case["statistics"])
            outcomes.append([
                verify_rules(result["rows"], case["plan"], code, *args)
                for code in (req["active"], req["candidate"])
            ])
        print(json.dumps(outcomes))
        return
    if mode == "check":
        # Welch rules must see the actual final groups and primary comparison.
        result = json.loads((base / "result.json").read_text(encoding="utf-8"))
        report = json.loads((base / "statistics.json").read_text(encoding="utf-8"))
        statistics = {key: report[key] for key in ("groups", "primary", "pairs", "effective")}
        primary = statistics["primary"]
        if primary and primary.get("p") is not None:
            result["analysis"][primary["key"] + " · p"] = primary["p"]
        verdict = verify_rules(
            result["rows"], req["plan"], req["check"], result["points"],
            result["dropped"], result["analysis"], statistics,
        )
        print(json.dumps(verdict))
        return
    rows, profiles = source_rows(base, req["files"])
    result = {"rows": rows, "profiles": profiles}
    if mode != "inspect":
        import platform
        from importlib.metadata import version

        result["runtime"] = {
            "python": platform.python_version(),
            **{n: version(n) for n in ("matplotlib", "openpyxl", "pydantic-monty")},
        }
        plan = req["plan"]
        reuse = "--workdir" in sys.argv
        prepare_table(base, rows, req["files"], plan, reuse and (base / "table.json").exists())
        full = None
        if plan.get("mode") == "full":
            from project_env import run_full

            excluded = {
                i for step in plan.get("exclusions", []) for i in step["records"]
            }
            inputs = [
                {**r, "raw":fields(r), "file": req["files"][r["file"]]["name"]}
                for r in rows
                if r["id"] not in excluded
            ]
            if (base / "analysis.py").read_text(encoding="utf-8") != plan["script"]:
                raise ValueError("项目脚本与运行计划不一致")
            full, result["environment"] = run_full(base, inputs)
            result["grouped"] = full["grouped"]
        if plan["kind"] == "table":
            excluded = {i:step["reason"] for step in plan.get("exclusions",[]) for i in step["records"]}
            data = {"points":[], "analysis":{}, "dropped":[{"id":i, "reason":reason} for i,reason in excluded.items()]}
        elif reuse and (base / "analysis.json").exists():
            stage = json.loads((base / "analysis.json").read_text(encoding="utf-8"))
            data = stage["result"]
            for r,mapped in zip(rows, stage["mapped"], strict=True):
                if mapped is not None:
                    r["mapped"] = mapped
        else:
            data = transform(rows, req["files"], plan, full)
        write_stage(base, "analysis.json", {"result":data, "mapped":[r.get("mapped") for r in rows]})
        result.update(data)
        result.setdefault("analysis", {})
        if plan.get("welch"):
            mapping=plan["welch"]["mapping"]
            with (base / "welch.csv").open("w", encoding="utf-8", newline="") as stream:
                writer=csv.writer(stream, lineterminator="\n", quoting=csv.QUOTE_ALL)
                writer.writerow(["sample_id","group","value"])
                for record in rows:
                    source=fields(record)
                    writer.writerow([source[mapping[k]] for k in ("sampleId","group","value")])
            statistics = welch_statistics(base, req, result)
            result["verdict"] = verify_rules(
                rows, plan, req["check"], result["points"],
                result["dropped"], result["analysis"], statistics,
            )
        else:
            result["verdict"] = verify_rules(rows, plan, req["check"], **data)
        if plan["kind"] != "table" and not plan.get("welch"):
            render(base, result, plan)
    text = json.dumps(result, ensure_ascii=False, allow_nan=False)
    if len(text) > 16000000:
        raise ValueError("结果过大，请拆分项目")
    (base / "result.json").write_text(text, encoding="utf-8")


if __name__ == "__main__":
    try:
        main(
            Path.cwd() if "--workdir" in sys.argv else Path(__file__).resolve().parent,
            sys.argv[1] if len(sys.argv) > 1 else "run",
        )
    except Exception as exc:  # noqa: BLE001 - report adapter errors at the CLI boundary
        print(str(exc)[-1500:], file=sys.stderr)
        sys.exit(1)
