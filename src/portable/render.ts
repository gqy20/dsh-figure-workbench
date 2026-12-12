import type { Bounds, Output, Plan, Region } from '../shared/research';

// Choose readable grid values and keep discrete record numbers integral.
function ticks(min: number, max: number, integers = false) {
  if (min === max) return [min];
  const raw = (max - min) / 6;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const ratio = raw / unit;
  const step = Math.max(integers ? 1 : 0, unit * (ratio < 1.5 ? 1 : ratio < 3.5 ? 2 : ratio < 7.5 ? 5 : 10));
  if (!step || !Number.isFinite(step)) return [min, max];
  const first = Math.ceil(min / step);
  const count = Math.min(12, Math.floor(max / step) - first + 1);
  return Array.from({ length: count }, (_, i) => (first + i) * step);
}

// One coordinate system for the exported SVG and all workbench hit targets.
export function render(out: Output, plan: Plan) {
  const { points } = out;
  const series = [...new Set(points.map((p) => p.series))];
  const labels = [...new Set(points.map((p) => String(p.x)))];
  const bars = plan.kind === 'bar',
    heat = plan.kind === 'heatmap';
  const categorical = bars || heat || points.some((p) => typeof p.x === 'string');
  if (series.length > 60 || (categorical && labels.length > 150))
    throw Error('分类过多，请改用数值横轴或先聚合');
  if (
    (bars || heat) &&
    new Set(points.map((p) => JSON.stringify([p.series, String(p.x)]))).size !== points.length
  )
    throw Error('同组同横坐标存在多条记录，请明确聚合方式或改用散点图');
  const colors = plan.colors?.length ? plan.colors : ['#2364ac', '#ce622c', '#128077', '#8650ad', '#a3385d'];
  const palette = (out.palette = series.map((_, i) => colors[i % colors.length]));
  if (!palette.every((c) => /^#[a-f0-9]{6}$/i.test(c))) throw Error('颜色须为 #RRGGBB');
  const width = 960,
    left = 120,
    right = 912,
    top = 82,
    bottom = 512;
  const legend = heat ? [] : series.filter(Boolean);
  const height = 640 + Math.ceil(legend.length / 5) * 34;
  const elements: string[] = [];
  const regions: Region[] = (out.regions = []);
  const bounds = (x: number, y: number, w: number, h: number): Bounds => [
    (x / width) * 100,
    (y / height) * 100,
    (w / width) * 100,
    (h / height) * 100,
  ];
  const label = (x: number, y: number, value: string, size = 15, attr = '', limit = 24) => {
    const text = (value.length > limit ? value.slice(0, limit - 1) + '…' : value)
      .replace(/[\u0000-\u001f]/g, ' ')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
    elements.push(
      '<text x="' + x + '" y="' + y + '" font-size="' + size + '" ' + attr + '>' + text + '</text>',
    );
  };
  const spanX = right - left,
    spanY = bottom - top;
  const xs = points.map((p) => Number(p.x)),
    ys = points.map((p) => p.y);
  const minX = Math.min(...xs),
    maxX = Math.max(...xs);
  let low = bars ? Math.min(0, ...ys) : Math.min(...ys),
    high = bars ? Math.max(0, ...ys) : Math.max(...ys);
  if (low === high) {
    low -= 1;
    high += 1;
  }
  const pad = (high - low) * 0.07;
  if (!heat) {
    if (!bars || low < 0) low -= pad;
    if (!bars || high > 0) high += pad;
  }
  if (!Number.isFinite(high - low) || low === high || (!categorical && !Number.isFinite(maxX - minX)))
    throw Error('数值范围过大，请转换量纲');
  const yOf = (y: number) => bottom - ((y - low) / (high - low)) * spanY;
  const category = spanX / labels.length;
  const xOf = (x: string | number) =>
    categorical
      ? left + category * (labels.indexOf(String(x)) + 0.5)
      : minX === maxX
        ? left + spanX / 2
        : left + 20 + ((Number(x) - minX) / (maxX - minX)) * (spanX - 40);
  const format = (n: number) => String(Number(n.toPrecision(5)));
  const grid = (y: number) =>
    elements.push('<path d="M' + left + ' ' + y + 'H' + right + '" stroke="#dfe6ee"/>');
  const rowHeight = spanY / series.length;
  if (heat) {
    series.forEach((name, i) => {
      if (i % Math.ceil(series.length / 18) === 0)
        label(left - 10, top + rowHeight * (i + 0.5), name, 14, 'text-anchor="end"', 8);
    });
    label(right - 94, 53, format(low) + ' → ' + format(high), 14);
    elements.push(
      '<defs><linearGradient id="scale"><stop stop-color="#eff6ff"/><stop offset="1" stop-color="#174795"/></linearGradient></defs><rect x="730" y="60" width="176" height="8" fill="url(#scale)"/>',
    );
  } else {
    for (const value of ticks(low, high)) {
      const y = yOf(value);
      grid(y);
      label(left - 12, y, format(value), 16, 'text-anchor="end"');
    }
  }
  if (categorical) {
    labels.forEach((s, i) => {
      if (i % Math.ceil(labels.length / 10) === 0) label(xOf(s), bottom + 26, s, 14, '', 9);
    });
  } else {
    for (const n of ticks(minX, maxX, xs.every(Number.isInteger))) label(xOf(n), bottom + 26, format(n), 16);
  }
  const mid = (left + right) / 2;
  label(mid, 33, plan.title, 23, 'font-weight="600"', 36);
  label(mid, 582, plan.xlabel, 17, '', 44);
  label(24, 297, plan.ylabel, 17, 'transform="rotate(-90 24 297)"', 24);
  regions.push(
    { role: 'title', bounds: bounds(140, 10, 680, 46) },
    { role: 'xlabel', bounds: bounds(170, 560, 660, 44) },
    { role: 'ylabel', bounds: bounds(3, 84, 42, 420) },
  );
  const data: string[] = [];
  for (const [i, name] of series.entries()) {
    const color = palette[i],
      path: { x: number; y: number }[] = [];
    for (const p of points.filter((p) => p.series === name)) {
      let x = xOf(p.x),
        y = yOf(p.y);
      if (heat || bars) {
        const w = heat ? category : (category * 0.8) / series.length;
        if (bars) x += w * (i - (series.length - 1) / 2);
        const start = heat ? top + i * rowHeight : Math.min(y, yOf(0));
        const h = heat ? rowHeight : Math.max(1, Math.abs(y - yOf(0)));
        const t = (p.y - low) / (high - low);
        const fill = heat
          ? 'rgb(' + [239 - 216 * t, 246 - 175 * t, 255 - 106 * t].map(Math.round).join(',') + ')'
          : color;
        data.push(
          '<rect x="' +
            (x - w / 2) +
            '" y="' +
            start +
            '" width="' +
            w +
            '" height="' +
            h +
            '" fill="' +
            fill +
            '" stroke="white" stroke-width=".7"/>',
        );
        p.bounds = bounds(x - w / 2, start, w, h);
        y = start + h / 2;
      } else {
        path.push({ x, y });
        data.push(
          '<circle cx="' +
            x +
            '" cy="' +
            y +
            '" r="6" fill="' +
            color +
            '" stroke="white" stroke-width="1.5"/>',
        );
      }
      p.left = (x / width) * 100;
      p.top = (y / height) * 100;
    }
    if (plan.kind === 'line')
      elements.push(
        '<polyline fill="none" stroke="' +
          color +
          '" stroke-width="2.5" points="' +
          path
            .sort((a, b) => a.x - b.x || b.y - a.y)
            .map((p) => p.x + ',' + p.y)
            .join(' ') +
          '"/>',
      );
    const j = legend.indexOf(name);
    if (j >= 0) {
      const x = mid + ((j % 5) - (Math.min(5, legend.length - Math.floor(j / 5) * 5) - 1) / 2) * 162 - 22,
        y = 632 + Math.floor(j / 5) * 34;
      elements.push('<circle cx="' + x + '" cy="' + y + '" r="6" fill="' + color + '"/>');
      label(x + 14, y, name, 14, 'text-anchor="start"', 10);
      regions.push({ role: 'series', series: name, bounds: bounds(x - 12, y - 15, 154, 30) });
    }
  }
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    '" height="' +
    height +
    '" viewBox="0 0 ' +
    width +
    ' ' +
    height +
    '" font-family="Segoe UI,Microsoft YaHei,sans-serif" fill="#25364a" text-anchor="middle" dominant-baseline="central"><rect width="100%" height="100%" fill="white"/>' +
    elements.join('') +
    data.join('') +
    '</svg>'
  );
}
