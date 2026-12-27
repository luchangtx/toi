const assert = require('node:assert/strict');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function test(browser) {
    const page = await browser.newPage({ offline: true });
    const errors = [], alerts = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => {
        if (dialog.type() === 'alert') alerts.push(dialog.message());
        return dialog.accept();
    });
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(10000);
    await page.goto(pathToFileURL(join(__dirname, '../index.html')).href);
    await page.evaluate(() => {
        document.execCommand = command => command === 'copy';
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } });
        document.querySelector('#input1').value = 2;
        document.querySelector('#input2').value = 2;
        document.querySelector('#submitButton').click();
        document.querySelector('.card').click();
        document.querySelector('#startButton').click();
    });
    const clock = page.locator('#globalTimer');
    const players = page.locator('.card .timer');
    const resumeTab = () => page.evaluate(() => {
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('focus'));
    });
    const pressPause = async () => {
        await page.hover('#pauseButton');
        const before = await clock.textContent();
        await page.mouse.down();
        assert.equal(await page.textContent('#runState'), '已暂停');
        await page.clock.runFor(130);
        await page.mouse.up();
        assert.equal(await clock.textContent(), before);
    };

    // 按下到松手跨过整秒，继续时仍保留按下时距下次跳秒的 40 ms。
    await page.clock.runFor(960);
    await pressPause();
    await page.click('#startButton');
    await page.clock.runFor(40);
    assert.equal(await clock.textContent(), '01:59');

    // 模拟切换应用，积压的定时器只获一次执行机会。
    await page.clock.fastForward(59000);
    await resumeTab();
    assert.equal(await clock.textContent(), '01:00');
    assert.equal(await players.first().textContent(), '01:00');
    await page.clock.runFor(100);
    assert.equal(await clock.textContent(), '59.9');
    await page.click('#addButton');
    assert.equal(await page.textContent('.goal-time'), '01:00');
    assert.equal(await players.first().textContent(), '01:00');

    await pressPause();
    await page.clock.fastForward(30000);
    await resumeTab();
    assert.equal(await clock.textContent(), '59.9');
    assert.equal(await page.textContent('#runState'), '已暂停');
    assert.equal(await page.locator('#globalTimer.is-paused').count(), 1);
    assert.equal(await page.locator('#rewindButton.disabled, #forwardButton.disabled').count(), 0);

    // 暂停期间单次调时和长按均保留小数，只同步在场球员，不恢复自动倒数。
    await page.click('#forwardButton');
    assert.equal(await clock.textContent(), '58.9');
    assert.deepEqual(await players.allTextContents(), ['00:59', '2:00']);
    await page.keyboard.press('ArrowLeft');
    assert.equal(await clock.textContent(), '59.9');
    await page.keyboard.down('ArrowRight');
    await page.clock.runFor(410);
    await page.keyboard.up('ArrowRight');
    assert.equal(await clock.textContent(), '56.9');
    await page.hover('#rewindButton');
    await page.mouse.down();
    await page.clock.runFor(410);
    await page.mouse.up();
    await page.clock.runFor(1500);
    assert.equal(await clock.textContent(), '59.9');
    assert.equal(await players.first().textContent(), '01:00');
    assert.equal(await page.textContent('#runState'), '已暂停');
    await page.click('#startButton');
    await page.clock.runFor(900);
    assert.equal(await clock.textContent(), '59.0');
    assert.equal(await players.first().textContent(), '00:59');
    assert.equal(await page.locator('#globalTimer.is-paused').count(), 0);

    await page.clock.runFor(200);
    assert.equal(await clock.textContent(), '58.8');
    await page.clock.fastForward(49300);
    assert.equal(await clock.textContent(), '9.5');
    await page.clock.fastForward(9400);
    await resumeTab();
    assert.equal(await clock.textContent(), '0.1');
    assert.equal(await page.textContent('#runState'), '进行中');
    assert.equal(await players.first().textContent(), '00:01');
    await page.clock.runFor(100);
    await resumeTab();
    assert.equal(await clock.textContent(), '0.0');
    assert.equal(await page.textContent('#runState'), '已结束');
    await page.clock.runFor(3500);
    assert.deepEqual(alerts, ['比赛结束']);
    assert.deepEqual((await page.locator('#resultsTable tbody td:last-child').allTextContents()).sort(), ['00:00', '02:00']);

    await page.click('#resetButton');
    assert.equal(await page.locator('#rewindButton.disabled, #forwardButton.disabled').count(), 2);
    await page.click('#forwardButton');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.textContent('#runState'), '待开始');
    assert.match(await clock.textContent(), /^0?2:00$/);
    assert.equal(await page.locator('#globalTimer.is-paused').count(), 0);

    // 本节还没跳秒就暂停，不能误显示为待开始。
    await players.first().click();
    await page.click('#startButton');
    await page.clock.runFor(250);
    await page.click('#pauseButton');
    assert.equal(await page.textContent('#runState'), '已暂停');
    await page.click('#startButton');

    // 模拟回到页面时，浏览器还没执行任何积压的定时回调。
    const skipCallbacks = async ms => page.clock.setSystemTime(await page.evaluate(() => Date.now()) + ms);
    await skipCallbacks(63000);
    await resumeTab();
    assert.equal(await clock.textContent(), '56.8');
    await skipCallbacks(2000);
    await players.first().click();
    await players.last().click();
    await skipCallbacks(4100);
    await page.click('#addButton');
    assert.equal(await page.textContent('.goal-time'), '03:09'); // 上一节 2 分钟 + 本节 69 秒
    assert.deepEqual(await players.allTextContents(), ['00:55', '01:56']);

    await skipCallbacks(2000);
    const exported = await page.evaluate(() => {
        let sheet;
        XLSX.writeFile = workbook => { sheet = workbook.Sheets['出场时间']; };
        document.querySelector('#exportButton').click();
        return [sheet.C2.v, sheet.C3.v];
    });
    assert.deepEqual(exported, ['01:05', '00:06']);
    await page.click('#endButton');
    assert.equal(await page.inputValue('#copyText'), '0105\n0006');

    // 按住快进时切走，丢失 keyup 也不能继续快进。
    await page.keyboard.down('ArrowRight');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.clock.runFor(1000);
    await page.keyboard.up('ArrowRight');
    assert.equal(await clock.textContent(), '46.7');

    // 暂停快进至零后快退可取消待执行的结算，不应启动倒数。
    await page.clock.fastForward(46300);
    await page.click('#pauseButton');
    await page.click('#forwardButton');
    assert.equal(await clock.textContent(), '0.0');
    await page.click('#rewindButton');
    await page.clock.runFor(2000);
    assert.equal(await clock.textContent(), '1.0');
    assert.equal(await page.textContent('#runState'), '已暂停');
    assert.deepEqual(alerts, ['比赛结束']);
    await page.click('#forwardButton');
    await page.clock.runFor(2000);
    assert.deepEqual(alerts, ['比赛结束', '比赛结束']);
    assert.deepEqual(errors, []);
}

(async () => {
    const browser = await chromium.launch({ channel: 'chrome' });
    try { await test(browser); }
    finally { await browser.close(); }
})();
