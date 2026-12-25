// 检测带格线的球队名单。坐标以原图为准，倾斜时取单元格内部的水平矩形。
function findRosterGrids({ data, width, height }) {
    // 分块估计纸张亮度，减少拍照阴影和灰底表头对投影的影响。
    const size = Math.max(16, Math.round(Math.min(width, height) / 18));
    const stride = Math.ceil(width / size);
    const light = new Float32Array(stride * Math.ceil(height / size));
    const pixels = new Uint32Array(light.length);
    const ink = new Uint8Array(width * height);
    for (let y = 0, p = 0; y < height; y++) {
        const offset = Math.floor(y / size) * stride;
        for (let x = 0; x < width; x++, p++) {
            const i = offset + Math.floor(x / size);
            ink[p] = data[p * 4 + 1];
            light[i] += ink[p];
            pixels[i]++;
        }
    }
    for (let i = 0; i < light.length; i++) light[i] /= pixels[i];
    let xs = new Uint16Array(ink.length), ys = new Uint16Array(ink.length), n = 0;
    for (let y = 0, p = 0; y < height; y++) {
        const offset = Math.floor(y / size) * stride;
        for (let x = 0; x < width; x++, p++) {
            ink[p] = ink[p] < light[offset + Math.floor(x / size)] * .82;
            if (ink[p]) { xs[n] = x; ys[n++] = y; }
        }
    }
    if (!n) return [];
    xs = xs.subarray(0, n);
    ys = ys.subarray(0, n);

    // 让横线在投影上尽量集中。先粗搜，再在最佳倾角附近细化。
    const pad = Math.ceil(Math.max(width, height) * .1);
    function project(a, b, n, slope, step = 1) {
        const bins = new Uint32Array(n + pad * 2 + 1);
        for (let i = 0; i < a.length; i += step) bins[Math.round(a[i] + b[i] * slope) + pad]++;
        return bins;
    }
    let slope = 0, best = 0;
    for (const [step, count] of [[.005, 16], [.0005, 6]]) {
        const center = slope;
        for (let k = -count; k <= count; k++) {
            const s = center + k * step;
            const rows = project(ys, xs, height, -s, Math.ceil(xs.length / 90000));
            let score = 0;
            for (const v of rows) score += v * v;
            if (score > best) { best = score; slope = s; }
        }
    }
    function lines(bins) {
        const limit = bins.reduce((max, n) => Math.max(max, n), 0) * .54;
        const result = [];
        for (let i = 0; i < bins.length; i++) {
            if (bins[i] < limit) continue;
            const start = i;
            while (bins[i + 1] >= limit) i++;
            result.push((start + i) / 2 - pad);
        }
        return result;
    }
    const h = lines(project(ys, xs, height, -slope));
    const v = lines(project(xs, ys, width, slope));
    if (h.length < 3 || !v.length) return [];

    // 表体行距相近，取最长的连续区间，跳过上方的日期、时间等独立表格。
    const gaps = h.slice(1).map((y, i) => y - h[i]).sort((a, b) => a - b);
    const pitch = gaps[Math.floor(gaps.length / 2)];
    // 单条格线因反光消失时，用两侧完整行的间距补回，避免只读到半张表。
    const regular = gap => Math.abs(gap - pitch) <= pitch * .16;
    for (let i = h.length - 2; i >= 2; i--) {
        if (regular((h[i] - h[i - 1]) / 2) && regular(h[i - 1] - h[i - 2]) && regular(h[i + 1] - h[i])) {
            h.splice(i, 0, (h[i] + h[i - 1]) / 2);
        }
    }
    let start = 0, end = 0;
    for (let i = 1, j = 0; i < h.length; i++) {
        if (!regular(h[i] - h[i - 1])) j = i;
        if (i - j > end - start) { start = j; end = i; }
    }
    if (pitch < 6 || end - start < 2) return [];
    // 截图可能裁去边框，只有剩余空间足够一格时才补边。
    const left = Math.max(0, slope * height), right = width + Math.min(0, slope * height);
    const top = Math.max(0, -slope * width), bottom = height + Math.min(0, -slope * width);
    const missingEdge = v.length < 3;
    if (missingEdge && v[0] - left > pitch) v.unshift(left);
    const afterName = v.at(-2) - v.at(-3) > 2 * (v.at(-1) - v.at(-2));
    if ((missingEdge || afterName) && right - v.at(-1) > pitch) v.push(right);
    if (start === 0 && Math.abs(h[start] - top - pitch) < pitch * .15) {
        h.unshift(top);
        end++;
    }
    if (end === h.length - 1 && Math.abs(bottom - h[end] - pitch) < pitch * .15) {
        h.push(bottom);
        end++;
    }

    function rect(left, right, top, bottom) {
        const factor = 1 + slope * slope;
        const cx = (left + right - slope * (top + bottom)) / (2 * factor);
        const cy = (top + bottom + slope * (left + right)) / (2 * factor);
        const dx = Math.abs(slope);
        const w = Math.floor((right - left - dx * (bottom - top)) / factor - pitch * .16);
        const h = Math.floor((bottom - top - dx * (right - left)) / factor - pitch * .14);
        const x = Math.max(0, Math.round(cx - w / 2));
        const y = Math.max(0, Math.round(cy - h / 2));
        return { x, y, w: Math.min(w, width - x), h: Math.min(h, height - y) };
    }
    function textWidth({x, y, w, h}) {
        let min = w, max = -1;
        for (let i = 0; i < w; i++) {
            let count = 0;
            for (let j = 0; j < h; j++) count += ink[(y + j) * width + x + i];
            if (count >= Math.max(2, h * .12)) { min = Math.min(min, i); max = i; }
        }
        return max - min + 1;
    }
    // 每队的最后两格为号码和位置。队间小间隔或两队共用的中线可分组。
    const teams = [];
    for (let i = 2; i < v.length; i++) {
        const a = v[i - 1] - v[i - 2], b = v[i] - v[i - 1];
        if (Math.min(a, b) < pitch || Math.max(a, b) > Math.min(a, b) * 2) continue;
        const atEnd = i === v.length - 1 || v[i + 1] - v[i] < pitch;
        const atCenter = i * 2 === v.length - 1 && Math.abs(v[i] * 2 - v[0] - v.at(-1)) < pitch;
        if (!atEnd && !atCenter) continue;
        const rows = [];
        for (let j = start; j < end; j++) {
            rows.push({
                number: rect(v[i - 2], v[i - 1], h[j], h[j + 1]),
                role: rect(v[i - 1], v[i], h[j], h[j + 1])
            });
        }
        if (rows.some(row => row.number.h <= 0 || row.role.h <= 0 || row.number.w <= 0 || row.role.w <= 0)) continue;
        // “号码”和“位置”文字通常均比球衣号、单个位置字母宽。
        let first = 0;
        rows.slice(0, 3).forEach(({number, role}, j) => {
            if (textWidth(number) > pitch && textWidth(role) > pitch * .85) first = j + 1;
        });
        while (rows.length && textWidth(rows.at(-1).number) <= 0 && textWidth(rows.at(-1).role) <= 0) rows.pop();
        if (first < rows.length) teams.push(rows.slice(first));
        i++;
    }
    return teams;
}
