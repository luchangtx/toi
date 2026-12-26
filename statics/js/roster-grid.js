// 检测带格线的球队名单。坐标以原图为准，倾斜时取单元格内部的水平矩形。
function rosterInk({ data, width, height }) {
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
    const xs = new Uint16Array(ink.length), ys = new Uint16Array(ink.length);
    // 一条格线两侧都是纸面，忽略纸边和大片深色背景。
    const r = Math.max(3, Math.round(Math.max(width, height) / 220));
    let n = 0;
    for (let y = 0, p = 0; y < height; y++) {
        const offset = Math.floor(y / size) * stride;
        for (let x = 0; x < width; x++, p++) {
            ink[p] = ink[p] < light[offset + Math.floor(x / size)] * .82;
            if (!ink[p]) continue;
            const dark = data[4 * p + 1] + 28;
            const across = d => data[4 * (p - d) + 1] > dark && data[4 * (p + d) + 1] > dark;
            if ((x >= r && x < width - r && across(r)) || (y >= r && y < height - r && across(r * width))) {
                xs[n] = x; ys[n++] = y;
            }
        }
    }
    return { xs, ys, n, ink, r };
}

// 粗略检查整页倾角。格线对齐时，墨点投影最集中。用小图即可决定旋转角度。
function rosterAngle(image) {
    const { xs, ys, n } = rosterInk(image);
    const span = image.width + image.height;
    const bins = new Uint32Array(2 * span + 1);
    let best = 0, angle = 0;
    for (let deg = -45; deg < 45; deg++) {
        const a = deg * Math.PI / 180;
        const cos = Math.cos(a), sin = Math.sin(a);
        let score = 0;
        bins.fill(0);
        for (let i = 0; i < n; i++) score += bins[span + Math.round(ys[i] * cos + xs[i] * sin)]++;
        bins.fill(0);
        for (let i = 0; i < n; i++) score += bins[span + Math.round(xs[i] * cos - ys[i] * sin)]++;
        if (score > best) { best = score; angle = deg; }
    }
    return Math.abs(angle) < 3 ? 0 : angle;
}

function findRosterGrids(image) {
    const { data, width, height } = image;
    const { xs, ys, n, ink, r } = rosterInk(image);
    if (!n) return [];

    // 拍照时每条格线的倾角可能不同。在画面中心轴上比较不同斜率的投影，
    // 每条线独立保留覆盖墨点最多的角度，避免将下半张表投影到错误行。
    function lines(a, b, length, span, minCoverage) {
        const peak = new Uint32Array(length);
        const angles = new Float32Array(length);
        const bins = new Uint32Array(length);
        const step = Math.ceil(n / 90000);
        const maxSlope = .16;
        // 相邻斜率在画面边缘相差约一个像素。
        const limit = Math.ceil(span * maxSlope / 2);
        for (let k = -limit; k <= limit; k++) {
            const slope = k * maxSlope / limit;
            bins.fill(0);
            for (let i = 0; i < n; i += step) {
                const pos = Math.round(a[i] - slope * (b[i] - span / 2));
                if (pos >= 0 && pos < length) bins[pos]++;
            }
            for (let i = 0; i < length; i++) {
                if (bins[i] > peak[i]) {
                    peak[i] = bins[i];
                    angles[i] = slope;
                }
            }
        }
        const threshold = Math.max(...peak) * minCoverage;
        const result = [];
        for (let i = 0; i < length; i++) {
            if (peak[i] < threshold) continue;
            const start = i;
            let best = i;
            while (peak[i + 1] >= threshold) {
                i++;
                if (peak[i] > peak[best]) best = i;
            }
            const last = result.at(-1);
            if (last && start - last.pos < r * .8) continue;
            result.push({ pos: (start + i) / 2, slope: angles[best] });
        }
        return result;
    }
    // 表头下方的横线常与灰底相连，允许它比其他横线短。
    const h = lines(ys, xs, height, width, .4);
    const v = lines(xs, ys, width, height, .55);
    if (h.length < 3 || !v.length) return [];

    // 表体行距相近，取最长的连续区间，跳过上方的日期、时间等独立表格。
    const gaps = h.slice(1).map((line, i) => line.pos - h[i].pos).sort((a, b) => a - b);
    const pitch = gaps[Math.floor(gaps.length / 2)];
    // 单条格线因反光消失时，用两侧完整行的间距补回，避免只读到半张表。
    const regular = gap => Math.abs(gap - pitch) <= pitch * .16;
    for (let i = h.length - 2; i >= 2; i--) {
        const a = h[i - 1], b = h[i];
        if (regular((b.pos - a.pos) / 2) && regular(a.pos - h[i - 2].pos) && regular(h[i + 1].pos - b.pos)) {
            h.splice(i, 0, { pos: (a.pos + b.pos) / 2, slope: (a.slope + b.slope) / 2 });
        }
    }
    let start = 0, end = 0;
    for (let i = 1, j = 0; i < h.length; i++) {
        if (!regular(h[i].pos - h[i - 1].pos)) j = i;
        if (i - j > end - start) { start = j; end = i; }
    }
    if (pitch < 6 || end - start < 2) return [];
    // 截图可能裁去边框，只有剩余空间足够一格时才补边。
    const missingEdge = v.length < 3;
    if (missingEdge && v[0].pos > pitch) v.unshift({ pos: 0, slope: 0 });
    // 姓名列通常较宽。倒置照片的两列窄格在最左侧，不能把序号后的纸边补成位置列。
    const startsWithName = v.length < 5 || v[2].pos - v[1].pos > 2 * (v[1].pos - v[0].pos);
    const afterName = startsWithName && v.length >= 3 &&
        v.at(-2).pos - v.at(-3).pos > 2 * (v.at(-1).pos - v.at(-2).pos);
    if ((missingEdge || afterName) && width - v.at(-1).pos > pitch) v.push({ pos: width, slope: 0 });
    if (start === 0 && regular(h[0].pos)) {
        h.unshift({ pos: 0, slope: 0 });
        end++;
    }
    if (end === h.length - 1 && regular(height - h[end].pos)) {
        h.push({ pos: height, slope: 0 });
        end++;
    }

    // 根据行列交点取四条边内侧的矩形，排除边线。
    function corner(row, col) {
        const a = col.pos - col.slope * height / 2;
        const b = row.pos - row.slope * width / 2;
        const x = (a + b * col.slope) / (1 - row.slope * col.slope);
        return { x, y: b + row.slope * x };
    }
    // 逐列找最深的横线，避免把灰底表头与边线合并，切进球员首行。
    function boundary(x, w, y, slope, direction) {
        let strongest = 0, center = y;
        const radius = Math.round(pitch * .24);
        for (let i = Math.max(0, Math.round(y) - radius); i <= Math.min(height - 1, y + radius); i++) {
            let count = 0, darkness = 0;
            for (let j = 0; j < w; j++) {
                const row = i + Math.round(slope * (j - w / 2));
                if (row < 0 || row >= height) continue;
                const p = row * width + x + j;
                count += ink[p];
                darkness += 255 - data[p * 4 + 1];
            }
            if (count >= w * .72 && darkness > strongest) {
                strongest = darkness;
                center = i;
            }
        }
        const inset = Math.abs(slope) * w / 2 + pitch * .08;
        return Math.round(center + direction * inset);
    }
    function rect(left, right, top, bottom) {
        const tl = corner(top, left), tr = corner(top, right);
        const bl = corner(bottom, left), br = corner(bottom, right);
        const dx = (tr.x - tl.x) * .1;
        const x = Math.max(0, Math.round(Math.max(tl.x, bl.x) + dx));
        const w = Math.min(width, Math.round(Math.min(tr.x, br.x) - dx)) - x;
        const y = Math.max(0, boundary(x, w, (tl.y + tr.y) / 2, top.slope, 1));
        const h = Math.min(height, boundary(x, w, (bl.y + br.y) / 2, bottom.slope, -1)) - y;
        return { x, y, w, h };
    }
    function textWidth({x, y, w, h}) {
        // 只在中部估计文字宽度，防止残留的上下格线把单个数字和字母判成表头。
        const margin = Math.round(h * .2);
        let min = w, max = -1;
        for (let i = 0; i < w; i++) {
            let count = 0;
            for (let j = margin; j < h - margin; j++) count += ink[(y + j) * width + x + i];
            if (count >= Math.max(2, h * .12)) { min = Math.min(min, i); max = i; }
        }
        return max - min + 1;
    }
    // 每队的最后两格为号码和位置。队间小间隔或两队共用的中线可分组。
    const teams = [];
    for (let i = 2; i < v.length; i++) {
        const a = v[i - 1].pos - v[i - 2].pos, b = v[i].pos - v[i - 1].pos;
        if (Math.min(a, b) < pitch || Math.max(a, b) > Math.min(a, b) * 2) continue;
        // 表格外侧的纸边也可能被检测为长直线。
        const gap = i + 1 < v.length ? v[i + 1].pos - v[i].pos : 0;
        const atEnd = gap < pitch || (i === v.length - 2 && gap > 2 * Math.max(a, b));
        const atCenter = i * 2 === v.length - 1 && Math.abs(v[i].pos * 2 - v[0].pos - v.at(-1).pos) < pitch;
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
            if (textWidth(number) > pitch * .8 && textWidth(role) > pitch * .7) first = j + 1;
        });
        while (rows.length && textWidth(rows.at(-1).number) <= 0 && textWidth(rows.at(-1).role) <= 0) rows.pop();
        if (first >= rows.length) continue;
        // 仅拍到两列时，倒置会让号码落在位置列；位置一般只有一个字母。
        if (v.length === 3) {
            const widths = key => rows.slice(first).reduce((sum, row) => sum + Math.max(0, textWidth(row[key])), 0);
            if (widths('role') > widths('number') * 1.4) continue;
        }
        // 序号列上方通常是跨两行的主客队标记，日期等独立横线不参与定位。
        const base = h[start + first];
        const label = i >= 4 && rect(v[i - 4], v[i - 3], { ...base, pos: base.pos - 2 * pitch }, base);
        const side = label && label.h > pitch && label.w > pitch
            ? teamLabel({ data, width }, label) : undefined;
        teams.push({ rows: rows.slice(first), side });
        i++;
    }
    return teams;
}

// 只区分两个固定的表头词。用系统字体生成参照，比较归一化后的笔画分布。
// 缺少中文字体、文字被裁掉或分数接近时，留给校对步骤确认。
function teamLabel({ data, width }, { x, y, w, h }) {
    function shape(data, width, x, y, w, h) {
        let sum = 0, left = w, right = -1, top = h, bottom = -1;
        const ink = [];
        for (let i = y; i < y + h; i++) {
            for (let j = x; j < x + w; j++) sum += data[4 * (i * width + j) + 1];
        }
        const threshold = .56 * sum / (w * h);
        for (let i = y; i < y + h; i++) {
            for (let j = x; j < x + w; j++) {
                if (data[4 * (i * width + j) + 1] >= threshold) continue;
                left = Math.min(left, j - x);
                right = Math.max(right, j - x);
                top = Math.min(top, i - y);
                bottom = Math.max(bottom, i - y);
                ink.push([j - x, i - y]);
            }
        }
        const dx = right - left + 1, dy = bottom - top + 1;
        if (dy < 7 || dx / dy < 1.55 || dx / dy > 2.65) return;
        const bins = new Float32Array(10 * 5);
        for (const [u, v] of ink) {
            bins[Math.floor((u - left + .5) * 10 / dx) + 10 * Math.floor((v - top + .5) * 5 / dy)]++;
        }
        const avg = ink.length / bins.length;
        const norm = Math.sqrt(bins.reduce((s, value) => s + (value - avg) ** 2, 0));
        if (norm) return bins.map(value => (value - avg) / norm);
    }
    const target = shape(data, width, Math.round(x + w * .09), Math.round(y + h * .18),
        Math.round(w * .82), Math.round(h * .64));
    if (!target) return;
    const ctx = new OffscreenCanvas(128, 64).getContext('2d', { willReadFrequently: true });
    ctx.font = 'bold 48px "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const [home, away] = ['主队', '客队'].map(text => {
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, 128, 64);
        ctx.fillStyle = 'black';
        ctx.fillText(text, 64, 32);
        const ref = shape(ctx.getImageData(0, 0, 128, 64).data, 128, 0, 0, 128, 64);
        return ref?.reduce((s, value, i) => s + value * target[i], 0) || 0;
    });
    if (Math.max(home, away) > .47 && Math.abs(home - away) > .07) return home > away ? '1' : '2';
}
