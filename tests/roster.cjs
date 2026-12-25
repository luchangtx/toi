// 仅使用合成表格，避免把真实名单放进仓库。运行时不需要网络。
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function test(browser) {
    const page = await browser.newPage({ offline: true, viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (/^https?:/.test(request.url())) errors.push(request.url()); });
    await page.goto(pathToFileURL(join(__dirname, '../index.html')).href);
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
