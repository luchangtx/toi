function setWatermark(text) {
            // 先移除已有的水印
            const existingWatermark = document.querySelector('.watermark');
            if (existingWatermark) {
                existingWatermark.remove();
            }
            
            const watermark = document.createElement('div');
            watermark.textContent = text;
            watermark.classList.add('watermark');
            document.body.appendChild(watermark);
        }

        // 获取弹出框
        var modal = document.getElementById("myModal");
        var players = 22;
        var initMinutes = 12;
        document.getElementById("submitButton").addEventListener("click", function () {
            const playersDom = document.getElementById("input1")
            const initMinutesDom = document.getElementById("input2")
            const titleDom = document.getElementById("input3")
            setWatermark(setTitle(titleDom.value));

            players = parseInt(playersDom.value);
            initMinutes = parseInt(initMinutesDom.value);
            if (players > 30 || players <= 0) {
                alert("请设置正确的队员人数");
                return;
            }
            if (initMinutes > 20 || initMinutes <= 0) {
                alert("请设置正确的比赛时长");
                return;
            }
            init(players, initMinutes, rosterImport())
            commCloseModal(modal);
        });
        modal.addEventListener('keydown', function (event) {
            if (event.keyCode === 13 && !event.target.closest("button")) {
                document.getElementById("submitButton").click();
            }
        });

        function setTitle(selectedOption) {
            return selectedOption === '1' ? "主 队" : "客 队";
        }
        commShowModal(modal);
        document.getElementById("input1").focus();

        //运动员对象
        const Player = {
            init: function (serial, number, role, period, score) {
                this.number = number;
                this.serial = serial;
                this.role = role;
                this.period = period;
                this.score = score;
                return this;
            }
        };

        // 显示弹出框
        function commShowModal(modalDom) {
            modalDom.style.display = "block";
        }

        function commCloseModal(modalDom) {
            modalDom.style.display = "none";
            if (modalDom.getAttribute('id') == 'scoreModal') {
                scoreContext.innerHTML = '';
            }
        }

        function init(players, initMinutes, roster) {
            const globalTimer = document.getElementById('globalTimer');
            globalTimer.textContent = initMinutes + ':00';

            const container = document.querySelector('.container');
            const startButton = document.getElementById('startButton');
            const pauseButton = document.getElementById('pauseButton');
            const changeButton = document.getElementById('changeButton');
            const endButton = document.getElementById('endButton');
            const batchButton = document.getElementById('batchButton');
            const resetButton = document.getElementById('resetButton');
            const resultsTable = document.getElementById('resultsTable');
            const batchTable = document.getElementById('batchTable');
            const exportButton = document.getElementById('exportButton');
            const addButton = document.getElementById('addButton');
            const reduceButton = document.getElementById('reduceButton');
            const scoreModal = document.getElementById('scoreModal');
            const scoreTitle = document.getElementById('scoreTitle');
            const scoreContext = document.getElementById('scoreContext');
            const scoreSubmitButton = document.getElementById('scoreSubmitButton');
            const goalsDisplay = document.getElementById('goals-display');
            const goalsList = document.getElementById('goals-list');

            const rewindButton = document.getElementById('rewindButton');
            const forwardButton = document.getElementById('forwardButton');

            const numbers = Array.from({length: players}, (_, i) => roster[i]?.number ?? String(i + 1));
            const duration = initMinutes * 60;
            let remaining = duration;
            let clockInterval = null;
            let finishTimeout = null;
            const countdownTimes = new Map();
            const goals = [];
            let isRunning = false;
            let keyHoldInterval = null;
            let fastForwardInterval = null;
            let fastRewindInterval = null;

            var batchModal = document.getElementById("batchModal");
            var span = document.getElementsByClassName("close");

            document.getElementById("batchModal").addEventListener('keydown', function (event) {
                if (event.keyCode === 13) {
                    document.getElementById("batchSubmitButton").click();
                }
            });

            let lastClickTime = 0;
            document.addEventListener('keydown', function (event) {
                if (goalEditor.open) return;
                // 空格键切换开始/暂停
                if (event.keyCode === 32) {
                    event.preventDefault();
                    const currentClickTime = new Date().getTime();
                    const delta = currentClickTime - lastClickTime;
                    if (delta < 500) {
                        if (isRunning) {
                            pauseButton.click();
                        } else {
                            startButton.click();
                        }
                    }
                    lastClickTime = currentClickTime;
                }
                
                // 左右方向键调整时间
                if (event.keyCode === 37) { // 左方向键 - 快退
                    event.preventDefault();
                    if (isRunning) {
                        clearInterval(keyHoldInterval);
                        adjustTime(1); // 快退：增加倒计时时间
                        keyHoldInterval = setInterval(() => {
                            adjustTime(1);
                        }, 200);
                    }
                } else if (event.keyCode === 39) { // 右方向键 - 快进
                    event.preventDefault();
                    if (isRunning) {
                        clearInterval(keyHoldInterval);
                        adjustTime(-1); // 快进：减少倒计时时间
                        keyHoldInterval = setInterval(() => {
                            adjustTime(-1);
                        }, 200);
                    }
                } 
                // 记分快捷键避开编辑框、浏览器缩放及长按重复事件。
                else if ([187, 107, 189, 109].includes(event.keyCode)) {
                    if (event.metaKey || event.ctrlKey || event.altKey ||
                        batchModal.style.display === 'block' || scoreModal.style.display === 'block') return;
                    event.preventDefault();
                    if (event.repeat) return;
                    const scoringButton = [187, 107].includes(event.keyCode) ? addButton : reduceButton;
                    scoringButton.click();
                }
            });

            document.addEventListener('keyup', function(event) {
                if (event.keyCode === 37 || event.keyCode === 39) {
                    clearInterval(keyHoldInterval);
                }
            });

            // 快退按钮功能
            rewindButton.addEventListener('mousedown', function() {
                if (isRunning) {
                    adjustTime(1); // 快退：增加倒计时时间
                    fastRewindInterval = setInterval(() => {
                        adjustTime(1);
                    }, 200);
                }
            });

            rewindButton.addEventListener('mouseup', function() {
                clearInterval(fastRewindInterval);
            });

            rewindButton.addEventListener('mouseleave', function() {
                clearInterval(fastRewindInterval);
            });

            // 快进按钮功能
            forwardButton.addEventListener('mousedown', function() {
                if (isRunning) {
                    adjustTime(-1); // 快进：减少倒计时时间
                    fastForwardInterval = setInterval(() => {
                        adjustTime(-1);
                    }, 200);
                }
            });

            forwardButton.addEventListener('mouseup', function() {
                clearInterval(fastForwardInterval);
            });

            forwardButton.addEventListener('mouseleave', function() {
                clearInterval(fastForwardInterval);
            });

            // 比赛和球员共用同一次跳秒。暂停、换人和调时都不会截断某名球员的更新。
            function moveClock(direction) {
                const next = Math.max(0, Math.min(duration, remaining + direction));
                const elapsed = remaining - next;
                if (elapsed === 0) return;

                container.querySelectorAll('.card.selected').forEach(card => {
                    const player = countdownTimes.get(card.getAttribute('serial'));
                    player.period = Math.max(0, Math.min(duration, player.period + elapsed));
                    card.querySelector('.timer').textContent = formatElapsedTime(duration - player.period);
                });
                remaining = next;
                globalTimer.textContent = formatElapsedTime(remaining);

                if (remaining === 0) {
                    clearInterval(clockInterval);
                    clearInterval(keyHoldInterval);
                    clearInterval(fastForwardInterval);
                    finishTimeout = setTimeout(() => {
                        alert('比赛结束');
                        endButton.click();
                    }, 1500);
                }
            }

            function restartClock() {
                clearInterval(clockInterval);
                if (remaining > 0) {
                    clearTimeout(finishTimeout);
                    clockInterval = setInterval(() => moveClock(-1), 1000);
                }
            }

            function adjustTime(direction) {
                if (!isRunning) return;
                moveClock(direction);
                restartClock();
            }

            for (var i = 0; i < span.length; i++) {
                span[i].onclick = function () {
                    commCloseModal(this.parentNode.parentNode)
                }
            }

            document.getElementById("batchSubmitButton").addEventListener("click", function () {
                const trs = batchTable.querySelector('tbody').getElementsByTagName('tr');
                for (var i = 0; i < trs.length; i++) {
                    const tr = trs[i];
                    const inputs = tr.getElementsByTagName('input');
                    const serial = tr.getAttribute('serial');
                    const number = inputs[0].value;
                    const role = inputs[1].value.toUpperCase();
                    const player = countdownTimes.get(serial);
                    player.number = number;
                    player.role = role;

                    const numberDiv = container.querySelector(`.number[serial='${serial}']`);
                    const roleDiv = container.querySelector(`.role[serial='${serial}']`);
                    numberDiv.textContent = number;
                    roleDiv.textContent = role;

                    countdownTimes.set(serial, player);
                    numbers[parseInt(serial) - 1] = number;
                }
                commCloseModal(batchModal);
            });

            function createCard(number, index) {
                const serial = String(index + 1);
                const role = roster[index]?.role || '';
                const card = document.createElement('div');
                card.className = 'card';
                const m = initMinutes + ':00';
                card.innerHTML = `
                    <div class="number" serial='${serial}'></div>
                    <div class="role" serial='${serial}'></div>
                    <div class="timer">${m}</div>
                    <div class="score" serial='${serial}'></div>
                    <button class="edit-button">✏</button>
                `;
                card.setAttribute('serial', serial);
                card.querySelector('.number').textContent = number;
                card.querySelector('.role').textContent = role;
                container.appendChild(card);
                countdownTimes.set(serial, Object.create(Player).init(serial, number, role, 0, ''));

                card.addEventListener('click', (event) => {
                    if (!event.target.classList.contains('edit-button')) {
                        card.classList.toggle('selected');
                    }
                });

                const editButton = card.querySelector('.edit-button');
                editButton.addEventListener('click', (event) => {
                    event.stopPropagation();
                    const serial = card.querySelector('.number').getAttribute('serial');
                    const player = countdownTimes.get(serial);
                    scoreTitle.textContent = '编辑球员信息';
                    scoreContext.innerHTML = `
                        <table>
                            <tr>
                                <td>号码:</td>
                                <td><input type="number" id="editNumber" value="${player.number}"></td>
                                <td>位置:</td>
                                <td><input type="text" id="editRole" value="${player.role}"></td>
                            </tr>
                        </table>
                    `;
                    scoreContext.setAttribute('serial', serial);
                    commShowModal(scoreModal);
                });
            }

            numbers.forEach(createCard);

            function updateButtons() {
                if (isRunning) {
                    startButton.classList.add('disabled');
                    pauseButton.classList.remove('disabled');
                    rewindButton.classList.remove('disabled');
                    forwardButton.classList.remove('disabled');
                } else {
                    startButton.classList.remove('disabled');
                    pauseButton.classList.add('disabled');
                    rewindButton.classList.add('disabled');
                    forwardButton.classList.add('disabled');
                    clearInterval(fastForwardInterval);
                    clearInterval(fastRewindInterval);
                }
            }

            function formatElapsedTime(seconds) {
                const minutes = Math.floor(seconds / 60);
                const remainingSeconds = seconds % 60;
                const format = (minutes < 10) ? '0' + minutes : minutes;
                return `${format}:${String(remainingSeconds).padStart(2, '0')}`;
            }

            function sortTimes(itemCountdownTimes) {
                return new Map([...itemCountdownTimes.entries()].sort((a, b) => {
                    const v1 = a[1];
                    const v2 = b[1];
                    const number1 = v1.number;
                    const number2 = v2.number;
                    const role1 = v1.role;
                    const role2 = v2.role;

                    if (role1 == 'G' && role2 != 'G') return -1;
                    if (role2 == 'G' && role1 != 'G') return 1;
                    return number1 - number2;
                }));
            }

            function convertTimeFormat(isoTimeStr, newFormat) {
                const date = new Date(isoTimeStr);
                const year = date.getFullYear();
                const month = (date.getMonth() + 1).toString().padStart(2, '0');
                const day = date.getDate().toString().padStart(2, '0');
                const hours = date.getHours().toString().padStart(2, '0');
                const minutes = date.getMinutes().toString().padStart(2, '0');
                const seconds = date.getSeconds().toString().padStart(2, '0');

                return newFormat
                    .replace('YYYY', year)
                    .replace('MM', month)
                    .replace('DD', day)
                    .replace('HH', hours)
                    .replace('mm', minutes)
                    .replace('ss', seconds);
            }

            function generateExcel() {
                const data = [];
                const sortedCountdownTimes = sortTimes(countdownTimes);
                sortedCountdownTimes.forEach((elapsedSeconds, serial) => {
                    const role = elapsedSeconds.role;
                    const period = elapsedSeconds.period;
                    const number = elapsedSeconds.number;
                    data.push([number, role, formatElapsedTime(period)]);
                });

                const worksheet = XLSX.utils.aoa_to_sheet([['号码', '位置', '经过时长 (分:秒)'], ...data]);
                worksheet['!cols'] = [
                    {wpx: 100},
                    {wpx: 100},
                    {wch: 50}
                ];

                const workbook = XLSX.utils.book_new();
                const suffix = convertTimeFormat(new Date().toISOString(), 'YYYYMMDDHHmmss');
                XLSX.utils.book_append_sheet(workbook, worksheet, '出场时间');
                XLSX.writeFile(workbook, '出场记录' + suffix + '.xlsx');
            }

            let total = 0;
            const team = document.getElementById('input3').selectedOptions[0];
            const isHome = team.value === '1';
            const teamName = team.label;
            const goalRow = document.getElementById('goalRow');
            const goalEditor = document.getElementById('goalEditor');
            const tip = document.getElementById('tipModal');
            const flipLastGoal = document.getElementById('flipLastGoal');
            const undoGoal = document.getElementById('undoGoal');
            let tipTimeout;

            // 每球保存当时的时间和阵容。改判或撤销后从头累计，后续每一行的比分随之更新。
            function renderGoals() {
                let home = 0;
                let away = 0;
                const rows = document.createDocumentFragment();
                for (const goal of goals) {
                    if (goal.forUs === isHome) home++;
                    else away++;

                    const row = goalRow.content.firstElementChild.cloneNode(true);
                    const action = teamName + (goal.forUs ? '得分' : '失分');
                    const score = home + ':' + away;
                    const lineup = '球员: ' + goal.players;
                    row.querySelector('strong').textContent = action;
                    row.querySelector('.goal-time').textContent = goal.time;
                    row.querySelector('.goal-players').textContent = lineup;
                    row.querySelector('.goal-result').textContent = score;
                    const copy = row.querySelector('.copy-goal');
                    let feedback;
                    copy.onclick = async () => {
                        const text = `${action} ${score}\n时间：${goal.time}\n${lineup}`;
                        let copied;
                        try {
                            await navigator.clipboard.writeText(text);
                            copied = true;
                        } catch {
                            copied = copyFromTextarea(text);
                        }
                        copy.textContent = copied ? '已复制' : '复制失败';
                        clearTimeout(feedback);
                        feedback = setTimeout(() => copy.textContent = '复制', 1800);
                    };
                    row.querySelector('.edit-goal').onclick = () => editGoal(goal);
                    rows.prepend(row);
                }
                goalsList.replaceChildren(rows);
                goalsDisplay.style.display = goals.length ? 'block' : 'none';
                document.getElementById('homeScore').textContent = home;
                document.getElementById('awayScore').textContent = away;
            }

            function hideTip() {
                clearTimeout(tipTimeout);
                tip.classList.remove('show');
            }

            function showTip(goal, restore) {
                hideTip();
                const action = goal.forUs ? '得分' : '失分';
                document.getElementById('tipText').textContent = (restore ? '已撤销' : '') + teamName + action + ' · ' + goal.time;
                flipLastGoal.hidden = !!restore;
                flipLastGoal.classList.toggle('to-loss', goal.forUs);
                flipLastGoal.textContent = goal.forUs ? '改为失分' : '改为得分';
                flipLastGoal.onclick = () => flipGoal(goal);
                undoGoal.textContent = restore ? '恢复' : '撤销';
                undoGoal.onclick = restore || (() => removeGoal(goal));
                tip.classList.add('show');
                tipTimeout = setTimeout(hideTip, 5000);
            }

            function flipGoal(goal) {
                goal.forUs = !goal.forUs;
                renderGoals();
                showTip(goal);
            }

            function removeGoal(goal) {
                const index = goals.indexOf(goal);
                if (index === -1) return;
                goals.splice(index, 1);
                renderGoals();
                showTip(goal, () => {
                    goals.splice(index, 0, goal);
                    renderGoals();
                    showTip(goal);
                });
            }

            function editGoal(goal) {
                hideTip();
                document.getElementById('goalSummary').textContent =
                    goal.time + ' · ' + teamName + (goal.forUs ? '得分' : '失分');
                document.getElementById('goalLineup').textContent = '在场球员  ' + goal.players;
                const switchGoal = document.getElementById('switchGoal');
                switchGoal.textContent = goal.forUs ? '改为失分' : '改为得分';
                switchGoal.onclick = () => {
                    goalEditor.close();
                    flipGoal(goal);
                };
                document.getElementById('removeGoal').onclick = () => {
                    goalEditor.close();
                    removeGoal(goal);
                };
                goalEditor.showModal();
            }

            document.getElementById('cancelGoal').onclick = () => goalEditor.close();

            function recordGoal(forUs) {
                const now = Date.now();
                // 每次有效记分后都拦截同一按钮的连点，撤销后可以立即重新记分。
                if (goals.some(goal => goal.forUs === forUs && now - goal.createdAt <= 1000)) return;
                const selected = container.querySelectorAll('.card.selected .number');
                if (!selected.length) {
                    alert('没有在场的队员');
                    return;
                }
                const goal = {
                    forUs,
                    createdAt: now,
                    time: formatElapsedTime(total * duration + duration - remaining),
                    players: Array.from(selected, number => number.textContent).join(', ')
                };
                goals.push(goal);
                renderGoals();
                goalsDisplay.scrollTop = 0;
                showTip(goal);
            }

            addButton.addEventListener('click', () => recordGoal(true));
            reduceButton.addEventListener('click', () => recordGoal(false));

            startButton.addEventListener('click', () => {
                const selectedCard = container.querySelectorAll('.selected');
                if (selectedCard.length == 0) {
                    alert("请选择上场的运动员");
                    return;
                }
                const countMap = new Map(numbers.map(item => [item, 0]));
                if (countMap.size != numbers.length) {
                    numbers.forEach(item => countMap.set(item, (countMap.get(item) || 0) + 1));
                    const keys = [...countMap.keys()];
                    const repeatKeys = keys.filter(x => countMap.get(x) > 1);
                    alert("存在重复的号码，请确认：\n" + repeatKeys.join('、'));
                    return;
                }
                if (isRunning) return;
                isRunning = true;
                updateButtons();
                restartClock();
            });

            pauseButton.addEventListener('click', () => {
                if (!isRunning) return;
                isRunning = false;
                updateButtons();
                clearInterval(clockInterval);
                clearInterval(keyHoldInterval);
            });

            endButton.addEventListener('click', () => {
                const tbody = resultsTable.querySelector('tbody');
                tbody.innerHTML = '';

                const sortedCountdownTimes = sortTimes(countdownTimes);
                sortedCountdownTimes.forEach((elapsedSeconds, serial) => {
                    const role = elapsedSeconds.role;
                    const period = elapsedSeconds.period;
                    const row = document.createElement('tr');
                    const number = elapsedSeconds.number;
                    const periodFormat = formatElapsedTime(period);
                    row.innerHTML = `<td>${number}</td><td>${role}</td><td>${periodFormat}</td>`;
                    tbody.appendChild(row);
                });
                resultsTable.style.display = 'table';

                copyToClipboard();
            });

            function copyToClipboard() {
                const sortedCountdownTimes = sortTimes(countdownTimes);
                var copyArr = [];
                sortedCountdownTimes.forEach((elapsedSeconds, serial) => {
                    const role = elapsedSeconds.role;
                    const period = elapsedSeconds.period;
                    const number = elapsedSeconds.number;
                    const periodFormat = formatElapsedTime(period);
                    copyArr.push(periodFormat);
                });

                copyFromTextarea(copyArr.join('\n').replaceAll(':', ''));
            }

            // 本地文件或浏览器没有开放 Clipboard API 时复用出场时间的复制方式。
            function copyFromTextarea(text) {
                const previous = document.activeElement;
                const field = document.getElementById('copyText');
                field.value = text;
                field.select();
                try {
                    return document.execCommand('copy');
                } catch {
                    return false;
                } finally {
                    previous?.focus({ preventScroll: true });
                }
            }

            function resetSecondConfirm() {
                if (confirm("确认重置之后，所有记录都将清空，请谨慎操作！")) {
                    if (isRunning) pauseButton.click();
                    clearTimeout(finishTimeout);
                    remaining = duration;
                    countdownTimes.forEach((player, serial) => {
                        player.period = 0;
                    });
                    var cards = container.querySelectorAll('.card');

                    cards.forEach(function (child) {
                        child.classList.remove('selected');
                        var timerOne = child.querySelector('.timer');
                        timerOne.textContent = initMinutes + ':00'
                        var scoreOne = child.querySelector('.score');
                        scoreOne.textContent = '';
                    });
                    hideTip();
                    total++;
                    globalTimer.textContent = initMinutes + ':00';
                    const tbody = resultsTable.querySelector('tbody');
                    tbody.innerHTML = '';
                    resultsTable.style.display = 'none';
                    document.getElementById('copyText').value = '';
                }
            }

            resetButton.addEventListener('click', () => {
                resetSecondConfirm();
            });

            exportButton.addEventListener('click', () => {
                generateExcel();
            });

            changeButton.addEventListener('click', () => {
                const selectedCard = container.querySelectorAll('.selected');
                selectedCard.forEach(x => {
                    const role = x.querySelector('.role').textContent;
                    if (role !== 'G') {
                        x.click();
                    }
                });
            });

            batchButton.addEventListener('click', () => {
                const tbody = batchTable.querySelector('tbody');
                tbody.innerHTML = '';
                countdownTimes.forEach((player, serial) => {
                    const role = player.role;
                    const row = document.createElement('tr');
                    row.setAttribute('serial', serial);
                    const number = player.number;
                    row.innerHTML = `<td><input type="number" value="${number}"/></td><td><input type="text" value="${role}"/></td>`;
                    tbody.appendChild(row);
                });
                batchTable.style.display = 'table';
                commShowModal(batchModal);
            });

            scoreSubmitButton.addEventListener('click', () => {
                const title = scoreTitle.textContent;
                if (title === '编辑球员信息') {
                    const serial = scoreContext.getAttribute('serial');
                    const number = document.getElementById('editNumber').value;
                    const role = document.getElementById('editRole').value.toUpperCase();
                    
                    const player = countdownTimes.get(serial);
                    player.number = number;
                    player.role = role;
                    countdownTimes.set(serial, player);
                    
                    const numberDiv = container.querySelector(`.number[serial='${serial}']`);
                    const roleDiv = container.querySelector(`.role[serial='${serial}']`);
                    numberDiv.textContent = number;
                    roleDiv.textContent = role;
                    
                    numbers[parseInt(serial) - 1] = number;
                    commCloseModal(scoreModal);
                } else {
                    const selectedScoreCard = scoreContext.querySelector('.selected');
                    if (!selectedScoreCard || selectedScoreCard.length == 0) {
                        alert('请选择' + title + '队员');
                        return;
                    }
                    const serial = selectedScoreCard.getAttribute('serial');
                    const outCardSelector = `.score[serial='${serial}']`;
                    const outScoreDiv = container.querySelector(outCardSelector);
                    var outScore = outScoreDiv.textContent;
                    if (!outScore || outScore == '') {
                        outScore = '0';
                    }
                    var realScore = parseInt(outScore);
                    if (title == '得分') {
                        realScore = realScore + 1;
                    }
                    outScoreDiv.textContent = (realScore == 0 ? '' : realScore);
                    countdownTimes.get(serial).score = realScore;
                    commCloseModal(scoreModal);
                }
            });

            updateButtons();
        }

        // 禁用返回按钮
        history.pushState(null, null, location.href);
        window.onpopstate = function () {
            history.go(1);
        };

        // 禁用刷新
        window.addEventListener('beforeunload', function (e) {
            var confirmationMessage = '确定要离开此页面吗？';
            e.returnValue = confirmationMessage;
            return confirmationMessage;
        });
