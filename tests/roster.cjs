// 仅使用合成表格，避免把真实名单放进仓库。运行时不需要网络。
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

// 模拟斜拍纸张。列线向下展开，横线倾角随行变化，检查两列是否仍包住各自的字。
function checkPerspectiveGrid(withHeaderBleed = false) {
    const count = 20;
    const canvas = new OffscreenCanvas(640, 740);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'black';
    ctx.lineWidth = 3;
    const row = (i, x) => 52 + 32 * i + (x - 260) * (-.06 + .005 * Math.max(0, i - 7));
    const col = (x, y) => x + y * (.02 + x / 10000);
    const dots = [];
    for (let i = 0; i <= count; i++) {
        ctx.moveTo(20, row(i, 20));
        ctx.lineTo(560, row(i, 560));
        if (i === count) break;
        dots.push([370, 470].map(x => {
            const cy = row(i + .5, x), cx = col(x, cy);
            // 模拟表头底边侵入第一名球员的号码、位置两格。
            if (withHeaderBleed && i === 0) ctx.fillRect(cx - 20, row(i, x) + 5, 40, 4);
            ctx.fillRect(cx - 4, cy - 4, 8, 8);
            return { cx, cy };
        }));
    }
    for (const x of [20, 120, 320, 420, 520]) {
        ctx.moveTo(col(x, row(0, x)), row(0, x));
        ctx.lineTo(col(x, row(count, x)), row(count, x));
    }
    ctx.stroke();
    const [team] = findRosterGrids(ctx.getImageData(0, 0, canvas.width, canvas.height));
    return team?.rows.length === count && team.rows.every(({number, role}, i) =>
        [number, role].every(({x, y, w, h}, j) => {
            const { cx, cy } = dots[i][j];
            return x < cx && cx < x + w && y < cy && cy < y + h;
        }));
}

async function test(browser) {
    const page = await browser.newPage({ offline: true, viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (/^https?:/.test(request.url())) errors.push(request.url()); });
    await page.goto(pathToFileURL(join(__dirname, '../index.html')).href);
    assert(await page.evaluate(checkPerspectiveGrid), '斜拍名单中号码或位置错行、错列');
    assert(await page.evaluate(checkPerspectiveGrid, true), '格线残留导致首名球员被当成表头');
    const players = [['30', 'G'], ['0', '0'], ['7', 'F'], ['12', 'D'], ['56', 'F'], ['8', 'D']];
    const photo = await page.evaluate(rows => {
        const canvas = document.createElement('canvas');
        const pitch = 48;
        canvas.width = 260;
        canvas.height = pitch * rows.length + 12;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = 'black';
        ctx.font = '24px Arial';
        ctx.lineWidth = 2;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        rows.forEach((values, i) => values.forEach((value, j) => {
            const x = 6 + 124 * j, y = 6 + pitch * i;
            ctx.strokeRect(x, y, 124, pitch);
            ctx.fillText(value, x + 62, y + pitch / 2);
        }));
        // 用同一张合成表格模拟摄像头，测试不会访问真实设备。
        navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'test' }];
        navigator.mediaDevices.getUserMedia = async ({ audio }) => {
            if (audio) throw new Error('拍照无需麦克风');
            if (window.denyCamera) throw new DOMException('Denied', 'NotAllowedError');
            const stream = canvas.captureStream();
            window.cameraTrack = stream.getVideoTracks()[0];
            requestAnimationFrame(() => ctx.fillRect(0, 0, 1, 1));
            return stream;
        };
        return canvas.toDataURL().split(',')[1];
    }, players);
    const locate = selector => page.locator(selector);
    const rows = locate('#rosterReview tbody tr');
    async function checkReview() {
        await locate('#rosterReview .sheet').waitFor({ state: 'visible', timeout: 10000 });
        const actual = await rows.evaluateAll(items => items.map(row =>
            Array.from(row.querySelectorAll('input[type=text]'), input => input.value)));
        assert.deepEqual(actual, players);
    }
    async function checkCameraClosed() {
        await locate('#cameraDialog').waitFor({ state: 'hidden' });
        await page.waitForFunction(() => window.cameraTrack.readyState === 'ended');
    }
    async function upload(button) {
        const chooser = page.waitForEvent('filechooser');
        await locate(button).click();
        await (await chooser).setFiles({ name: 'team.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') });
        await checkReview();
    }

    await locate('#openCamera').click();
    await locate('#takePhoto:enabled').waitFor();
    await locate('#cancelCamera').click();
    await checkCameraClosed();
    await locate('#openCamera').click();
    await locate('#takePhoto').click();
    await checkCameraClosed();
    await checkReview();
    await locate('#cancelRoster').click();

    await page.evaluate(() => { window.denyCamera = true; });
    await locate('#openCamera').click();
    await locate('#cameraStatus').filter({ hasText: /权限|拒绝|允许/ }).waitFor();
    assert(await locate('#takePhoto').isDisabled());
    await upload('#cameraUpload');
    await locate('#cancelRoster').click();
    await upload('#importRoster');
    const zero = rows.nth(1).locator('[type=checkbox]');
    assert.equal(await zero.isChecked(), false);
    await zero.check();
    const number = rows.first().locator('input').nth(1);
    await number.fill('12');
    assert(await locate('#applyRoster').isDisabled());
    await number.fill('31');
    await locate('#applyRoster').click();
    assert.equal(await locate('#input1').inputValue(), String(players.length));
    await locate('#submitButton').click();
    await locate('.card').first().click();
    await locate('.card').last().click();
    await locate('#changeButton').click();
    assert.deepEqual(await locate('.selected .number').allTextContents(), ['31']);
    assert.deepEqual(errors, []);
}

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    try { await test(browser); }
    finally { await browser.close(); }
})();
