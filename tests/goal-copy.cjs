const assert = require('node:assert/strict');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function test(browser) {
    const page = await browser.newPage({ offline: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(10000);
    await page.goto(pathToFileURL(join(__dirname, '../index.html')).href);
    // 两种复制方式都只写入测试页，保护系统剪贴板。
    await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', {
            value: { writeText: async text => { window.copied = text; } }
        });
        document.execCommand = command => {
            if (command !== 'copy') return false;
            window.copied = window.getSelection().toString();
            return true;
        };
        document.querySelector('#input1').value = 6;
        document.querySelector('#input2').value = 20;
        document.querySelector('[data-side="2"]').click();
        document.querySelector('#submitButton').click();
        document.querySelector('#batchButton').click();
        const numbers = [1, 10, 12, 19, 30, 92];
        document.querySelectorAll('#batchTable input[type=number]').forEach((input, i) => input.value = numbers[i]);
        document.querySelector('#batchSubmitButton').click();
        document.querySelector('#resetButton').click();
        document.querySelectorAll('.card').forEach(card => card.click());
        document.querySelector('#startButton').click();
        document.querySelector('#reduceButton').click();
    });
    for (let i = 0; i < 10; i++) {
        await page.clock.runFor(2000);
        await page.locator('#addButton').click();
    }
    await page.clock.runFor((7 * 60 + 29 - 20) * 1000);
    await page.locator('#addButton').click();
    await page.locator('.card').last().click();
    await page.clock.runFor(2000);
    await page.locator('#reduceButton').click();
    const copy = page.locator('.copy-goal');
    await copy.nth(1).click();
    assert.equal(await page.evaluate(() => window.copied), '客队得分 1:11\n时间：27:29\n球员: 1, 10, 12, 19, 30, 92');
    assert.equal(await copy.nth(1).textContent(), '已复制');

    await page.locator('.edit-goal').last().click();
    await page.locator('#switchGoal').click();
    await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('denied'); }; });
    await copy.first().click();
    assert.equal(await page.evaluate(() => window.copied), '客队失分 1:12\n时间：27:31\n球员: 1, 10, 12, 19, 30');
    await page.evaluate(() => { document.execCommand = () => false; });
    await copy.first().click();
    assert.equal(await copy.first().textContent(), '复制失败');
    await page.locator('.goal-result').evaluateAll(scores => {
        scores[0].textContent = '5:1';
        scores[1].textContent = '123:123';
    });
    for (const width of [320, 390, 1024, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        assert(await page.evaluate(() => [...document.querySelectorAll('#goals-display, .goal-row, .goal-meta, .goal-players, .goal-result, .goal-row button')]
            .every(el => el.scrollWidth <= el.clientWidth)), `${width}px 进球记录横向溢出`);
        assert(await page.locator('.goal-row').evaluateAll(rows => rows.every(row => {
            const rect = selector => row.querySelector(selector).getBoundingClientRect();
            const center = box => box.top + box.height / 2;
            const score = rect('.goal-result'), copy = rect('.copy-goal'), edit = rect('.edit-goal');
            return copy.left - score.right >= 14 &&
                [copy, edit].every(button => Math.abs(center(score) - center(button)) <= 1);
        })), `${width}px 比分与按钮未居中对齐或间距不足`);
    }
    await page.clock.runFor(2000);
    assert.equal(await copy.first().textContent(), '复制');
    assert.deepEqual(errors, []);
}

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    try { await test(browser); }
    finally { await browser.close(); }
})();
