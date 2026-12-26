const assert = require('node:assert/strict');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

// 生成两张并排的印刷表格。两队人数不同，末行留空，不使用真实名单。
function makePhoto({ teams, headers, turn }) {
    const canvas = document.createElement('canvas');
    const count = Math.max(...teams.map(t => t.length)) + 1;
    const pitch = 44, top = headers ? 62 : 10;
    canvas.width = 1360;
    canvas.height = top + (count + (headers ? 2 : 0)) * pitch + 10;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'black';
    ctx.lineWidth = 2;
    ctx.font = 'bold 21px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    function cell(x, y, w, text, h = pitch) {
        ctx.strokeRect(x, y, w, h);
        ctx.fillText(text, x + w / 2, y + h / 2);
    }
    if (headers) cell(10, 8, 1340, '比赛日期   2026/12/20      时间   18:05–19:00', 40);
    teams.forEach((team, i) => {
        const x = 10 + i * 680;
        let y = top;
        if (headers) {
            cell(x, y, 120, headers[i], pitch * 2);
            cell(x + 120, y, 320, '测试队');
            cell(x + 440, y, 120, '颜色');
            cell(x + 560, y, 100, i ? '白' : '黑');
            y += pitch;
            cell(x + 120, y, 320, '姓名');
            cell(x + 440, y, 120, '号码#');
            cell(x + 560, y, 100, '位置');
            y += pitch;
        }
        for (let j = 0; j < count; j++, y += pitch) {
            cell(x, y, 120, j + 1);
            cell(x + 120, y, 320, team[j] ? '测试球员' : '');
            cell(x + 440, y, 120, team[j]?.[0] || '');
            cell(x + 560, y, 100, team[j]?.[1] || '');
        }
    });
    if (turn) {
        const rotated = document.createElement('canvas');
        rotated.width = canvas.height;
        rotated.height = canvas.width;
        const view = rotated.getContext('2d');
        view.translate(rotated.width, 0);
        view.rotate(Math.PI / 2);
        view.drawImage(canvas, 0, 0);
        return rotated.toDataURL().split(',')[1];
    }
    return canvas.toDataURL().split(',')[1];
}

async function test(browser) {
    const page = await browser.newPage({ offline: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(pathToFileURL(join(__dirname, '../index.html')).href);
    const left = [['30', 'G'], ['7', 'F'], ['12', 'D'], ['56', 'F'], ['8', 'D']];
    const right = [['31', 'G'], ['26', 'F'], ['18', 'D'], ['33', 'D'], ['9', 'F'], ['21', 'F']];
    const side = page.locator('#reviewSide'), tabs = page.locator('#rosterTeams button');
    const rows = page.locator('#rosterReview tbody tr');
    async function upload(headers, turn = false) {
        const png = await page.evaluate(makePhoto, { teams: [left, right], headers, turn });
        await page.locator('#rosterPhoto').setInputFiles({
            name: 'teams.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64')
        });
        await tabs.first().waitFor({ state: 'visible', timeout: 10000 });
        assert.equal(await tabs.count(), 2);
    }
    async function check(team, expectedSide) {
        await page.locator('#rosterReview .sheet').waitFor({ state: 'visible' });
        assert.equal(await side.inputValue(), expectedSide);
        assert.deepEqual(await rows.evaluateAll(items => items.map(row =>
            Array.from(row.querySelectorAll('input[type=text]'), input => input.value))), team);
    }
    for (const headers of [undefined, ['主队', '客队']]) {
        await upload(headers, !headers);
        await check(left, '1');
        await rows.first().locator('input[type=text]').first().fill('98');
        await tabs.last().click();
        await check(right, '2');
        await tabs.first().click();
        await check([['98', 'G'], ...left.slice(1)], '1');
        await page.click('#cancelRoster');
        assert.equal(await page.inputValue('#input3'), '1');
    }

    await upload(['客队', '主队']);
    await check(right, '1');
    // 补录球员后拖到表格上缘。即使指针停在原地，长表也应自动滚动到首行。
    await page.setViewportSize({ width: 390, height: 620 });
    await page.click('#addRosterRow');
    await rows.last().locator('[aria-label="号码"]').fill('6');
    await rows.last().locator('[aria-label="位置"]').fill('G');
    const grip = rows.last().locator('.row-handle');
    await grip.scrollIntoViewIfNeeded();
    const { x, y, width, height } = await grip.boundingBox();
    const sheet = page.locator('#rosterReview .sheet');
    assert(await sheet.evaluate(node => node.scrollTop > 0));
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width / 2, (await sheet.boundingBox()).y + 4, { steps: 5 });
    await page.waitForFunction(() => document.querySelector('#rosterReview .sheet').scrollTop === 0);
    await page.mouse.up();
    right.unshift(['6', 'G']);
    await check(right, '1');
    // 识别行也能排序，切队后顺序和勾选状态应保留。
    await rows.nth(1).locator('input[type=checkbox]').uncheck();
    await rows.nth(1).locator('.row-handle').press('ArrowUp');
    await tabs.first().click();
    await check(left, '2');
    await tabs.last().click();
    await check([right[1], right[0], ...right.slice(2)], '1');
    assert.equal(await rows.first().locator('input[type=checkbox]').isChecked(), false);
    await rows.first().locator('input[type=checkbox]').check();
    await rows.first().locator('.row-handle').press('ArrowDown');
    await side.selectOption('2');
    await check(right, '2');
    await page.click('#applyRoster');
    assert.equal(await page.inputValue('#input3'), '2');
    assert.equal(await page.inputValue('#input1'), String(right.length));

    // 设置页改换记录队伍，应校对另一张表；取消后仍使用已确认的名单。
    await page.click('[data-side="1"]');
    await check(left, '1');
    await page.click('#cancelRoster');
    assert.equal(await page.inputValue('#input3'), '2');
    await page.click('#importRoster');
    await check(right, '2');
    await rows.first().locator('input[type=text]').first().fill('99');
    await side.selectOption('1');
    await page.click('#cancelRoster');
    assert.equal(await page.inputValue('#input3'), '2');
    await page.click('#submitButton');
    assert.deepEqual(await page.locator('.card .number').allTextContents(), right.map(([number]) => number));
    assert.deepEqual(errors, []);
}

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    try { await test(browser); }
    finally { await browser.close(); }
})();
