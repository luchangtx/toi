// 双击 index.html 时浏览器不允许 fetch 本地模型。只在导入时加载打包的离线资源。
async function readRoster(file, signal, progress) {
    const image = await createImageBitmap(file);
    const source = document.createElement('canvas');
    const ratio = Math.min(1, 2200 / Math.max(image.width, image.height));
    const w = Math.round(image.width * ratio), h = Math.round(image.height * ratio);
    const ctx = source.getContext('2d', { willReadFrequently: true });
    function render(width, height, degrees) {
        const angle = degrees * Math.PI / 180;
        const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
        source.width = Math.round(width * cos + height * sin);
        source.height = Math.round(height * cos + width * sin);
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, source.width, source.height);
        ctx.translate(source.width / 2, source.height / 2);
        ctx.rotate(angle);
        ctx.drawImage(image, -width / 2, -height / 2, width, height);
        return ctx.getImageData(0, 0, source.width, source.height);
    }
    let teams;
    try {
        const scale = Math.min(1, 512 / Math.max(w, h));
        const tilt = rosterAngle(render(Math.round(w * scale), Math.round(h * scale), 0));
        // 四个方向都从原始图像取样，避免多次旋转让小字变糊。
        for (const turn of [0, 90, 180, 270]) {
            signal.throwIfAborted();
            teams = findRosterGrids(render(w, h, tilt + turn));
            if (teams.length) break;
        }
    } finally {
        image.close();
    }
    if (!teams.length) throw new Error('没找到名单表格。请正对纸面拍摄，保留号码、位置两列和完整格线。');
    const rows = teams.flatMap(team => team.rows);
    if (teams.length > 2 || teams.some(team => team.rows.length > 60)) throw new Error('表格过多，请裁剪到一支队伍的名单后重试。');

    if (!window.toiOcrAssets) {
        await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = './statics/ocr/tesseract.js';
            script.onload = resolve;
            script.onerror = () => reject(new Error('找不到离线识别文件，请检查 statics/ocr 目录。'));
            document.head.append(script);
        });
    }
    signal.throwIfAborted();
    const { source: core, wasm, eng } = window.toiOcrAssets;
    const code = new Blob([core, '\nself.onmessage = ', recognizeRows.toString()], { type: 'text/javascript' });
    const url = URL.createObjectURL(code);
    let worker;
    try {
        worker = new Worker(url);
        const values = await new Promise((resolve, reject) => {
            signal.addEventListener('abort', () => reject(signal.reason), { once: true });
            worker.onerror = reject;
            worker.onmessage = ({data}) => {
                if (data.error) reject(new Error(data.error));
                else if (data.values) resolve(data.values);
                else progress(data.done, rows.length);
            };
            const crop = ({x, y, w, h}) => ctx.getImageData(x, y, w, h);
            worker.postMessage({ wasm, eng, cells: rows.map(r => [crop(r.number), crop(r.role)]) });
        });
        // 两队共用一次引擎初始化，按原顺序分别取回结果。
        return teams.map(({ side, rows }) => ({
            side, source, rows, values: values.splice(0, rows.length)
        }));
    } finally {
        worker?.terminate();
        URL.revokeObjectURL(url);
    }
}

// 独立 Worker，只接收号码和位置的小图块。
async function recognizeRows({data: { wasm, eng, cells }}) {
    async function unpack(base64) {
        const bytes = Uint8Array.fromBase64 ? Uint8Array.fromBase64(base64)
            : Uint8Array.from(atob(base64), c => c.charCodeAt(0));
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
        return new Uint8Array(await new Response(stream).arrayBuffer());
    }
    try {
        const engine = await TesseractCore({ wasmBinary: await unpack(wasm) });
        engine.FS.writeFile('eng.traineddata', await unpack(eng));
        const api = new engine.TessBaseAPI();
        if (api.Init(null, 'eng', 1) !== 0) throw Error();
        const digits = '0123456789';
        api.SetPageSegMode(7); // 单行
        async function read(cell, alphabet) {
            const { width, height, data } = cell;
            // 按单元格局部亮度区分空格与文字，避免把暗处的白纸当作笔画。
            let sum = 0, dark = 255;
            for (let p = 1; p < data.length; p += 4) {
                sum += data[p];
                dark = Math.min(dark, data[p]);
            }
            const light = sum / (width * height);
            const threshold = (light + dark) / 2;
            let left = width, right = -1, top = height, bottom = -1, ink = 0;
            // 灰色表头的下边线或纸张折痕偶尔会伸入裁出的格子，忽略边缘残留。
            const inset = Math.round(height * .08);
            for (let y = inset; y < height - inset; y++) {
                for (let x = inset; x < width - inset; x++) {
                    if (data[(y * width + x) * 4 + 1] >= threshold) continue;
                    left = Math.min(left, x);
                    right = Math.max(right, x);
                    top = Math.min(top, y);
                    bottom = Math.max(bottom, y);
                    ink++;
                }
            }
            const h = bottom - top + 1;
            if (light - dark < 30 || h < height * .22 || ink < height * height * .012) return { empty: true };
            // 按每格纸面和笔画的亮度拉伸灰度，消除光线偏色并保留笔画边缘。
            for (let p = 1; p < data.length; p += 4) {
                const gray = 255 * (data[p] - dark) / (light - dark);
                data[p - 1] = data[p] = data[p + 1] = gray;
            }
            const bitmap = await createImageBitmap(cell);
            const w = right - left + 1;
            api.SetVariable('tessedit_char_whitelist', alphabet);

            // 单个字母或数字容易被当成噪点。拼成一行识别，三份结果一致才采纳。
            async function recognize(copies, textHeight) {
                const scale = textHeight / h;
                const pad = 16;
                const part = Math.round(w * scale) + pad;
                const canvas = new OffscreenCanvas(part * copies + pad, textHeight + 2 * pad);
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = 'white';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.imageSmoothingQuality = 'high';
                for (let i = 0; i < copies; i++) {
                    ctx.drawImage(bitmap, left - 1, top - 1, w + 2, h + 2,
                        pad + i * part - scale, pad - scale, part - pad + 2 * scale, textHeight + 2 * scale);
                }
                const png = await canvas.convertToBlob();
                engine.FS.writeFile('/input', new Uint8Array(await png.arrayBuffer()));
                if (api.SetImageFile(1, 0) !== 0) throw Error();
                return api.GetUTF8Text().replace(/\s/g, '');
            }
            // 小字放大过多会把边缘的压缩噪点识别为额外笔画。
            const small = h < 10;
            const size = small ? 32 : 40;
            const repeated = /^(.+)\1\1$/;
            const line = await recognize(3, size);
            const match = line.match(repeated);
            let text = match?.[1];
            // 窄小的号码可能被当作噪点。按原始文本行再读一次，仍要求三份一致。
            if (!text && w < h && alphabet === digits) {
                api.SetPageSegMode(13);
                text = (await recognize(3, size - 8)).match(repeated)?.[1];
                api.SetPageSegMode(7);
            }
            if (!text) text = await recognize(1, size);
            // 未读出时换字号重试。两次拼行均只读到同一个字母时，保留该字母供校对。
            if (!text) {
                const retry = await recognize(3, size + 8);
                text = retry.match(repeated)?.[1] || await recognize(1, size - 8);
                if (!text && line && retry && /^([A-Z])\1+$/.test(line + retry)) text = line[0];
            }
            bitmap.close();
            return { text, small, confidence: match && !small ? api.MeanTextConf() : 0 };
        }
        const values = [];
        for (const [number, role] of cells) {
            const jersey = await read(number, digits);
            // 双 0 为占位行，其他行限制为位置字母，减少把 D 读成 0 的情况。
            const position = await read(role, jersey.text === '0' ? 'GDFCLRW0' : 'GDFCLRW');
            values.push([jersey, position]);
            postMessage({ done: values.length });
        }
        postMessage({ values });
    } catch {
        postMessage({ error: '识别失败，请使用新版浏览器或更换清晰的名单照片。' });
    }
}
