# /// script
# requires-python = ">=3.11"
# dependencies = ["matplotlib>=3.8,<4"]
# ///
"""用 uv run plot.py 绘制当前保存版本，输出 SVG 到当前目录。"""
import json
from pathlib import Path

import matplotlib.pyplot as plt

MARKERS = {"circle": "o", "triangle-open": "^", "square": "s", "diamond": "D"}


def jitter(sample_id):
    """与工作台相同的稳定偏移，使同一样本在重画时保持位置。"""
    value = 2166136261
    data = sample_id.encode("utf-16-le")
    for i in range(0, len(data), 2):
        value = ((value ^ int.from_bytes(data[i:i + 2], "little")) * 16777619) & 0xffffffff
    return (value % 10000 / 10000 - 0.5) * 0.5


def draw(snapshot):
    plt.rcParams["svg.hashsalt"] = "dsh-figure-workbench"
    plt.rcParams["font.sans-serif"] = ["Microsoft YaHei", "Noto Sans CJK SC", "DejaVu Sans"]
    groups = snapshot["groups"]
    style = snapshot["figure"]
    excluded = set(style["exclude"])
    samples = [row for row in snapshot["samples"] if row["sampleId"] not in excluded]
    low, high = snapshot["domain"]
    marginal = style["marginals"]
    fig = plt.figure(figsize=(9.6, 5.6), layout="constrained")
    widths = [6] + ([0.6] * len(groups) if marginal else [])
    grid = fig.add_gridspec(1, len(widths), width_ratios=widths)
    ax = fig.add_subplot(grid[0])
    labels, histograms = [], []
    for i, group in enumerate(groups):
        rows = [row for row in samples if row["group"] == group]
        values = [row["value"] for row in rows]
        x = [i + jitter(row["sampleId"]) for row in rows]
        marker = MARKERS[style["markers"][group]]
        color = snapshot["colors"][group]
        ax.scatter(x, values, marker=marker, edgecolors=color,
                   facecolors="none" if marker == "^" else color, s=32)
        labels.append(f"{group}  n={len(rows)}")
        for xpos, row in zip(x, rows):
            sid = row["sampleId"]
            if sid in style["annotations"]:
                offset = style["labels"].get(sid, {"dx": 12, "dy": -16})
                ax.annotate(style["annotations"][sid], (xpos, row["value"]),
                            xytext=(offset["dx"] * 0.75, -offset["dy"] * 0.75),
                            textcoords="offset points")
        if marginal:
            panel = fig.add_subplot(grid[i + 1], sharey=ax)
            panel.hist(values, bins=marginal["bins"], range=(low, high),
                       density=bool(values) and marginal["show"] == "density",
                       orientation="horizontal", color=color, alpha=0.45)
            panel.set_title(group)
            panel.tick_params(left=False, labelleft=False)
            histograms.append(panel)
    if histograms:
        right = max(panel.get_xlim()[1] for panel in histograms)
        for panel in histograms:
            panel.set_xlim(0, right)
    ax.set(xlim=(-0.5, len(groups) - 0.5), ylim=(low, high))
    ax.set_xticks(range(len(groups)), labels)
    ax.spines[["top", "right"]].set_visible(False)
    ax.set_title(snapshot["title"], loc="left")
    if snapshot["comparison"]:
        ax.set_title(snapshot["comparison"], loc="right", fontsize=10)
    return fig


# 当前保存版本的材料与配置。统计值取自同一版本的回执。
SNAPSHOT_JSON = "{}"

if __name__ == "__main__":
    snapshot = json.loads(SNAPSHOT_JSON)
    figure = draw(snapshot)
    output = Path(f"figure-{snapshot['version']}.svg")
    figure.savefig(output, metadata={"Date": None})
    print(output.resolve())
