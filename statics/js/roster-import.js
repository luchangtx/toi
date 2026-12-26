const rosterImport = (() => {
    const byId = id => document.getElementById(id);
    const setup = byId('myModal'), count = byId('input1');
    const open = byId('importRoster'), file = byId('rosterPhoto'), clear = byId('clearRoster');
    const dialog = byId('rosterReview'), status = byId('rosterStatus');
    const sheet = dialog.querySelector('.sheet'), body = dialog.querySelector('tbody');
    const apply = byId('applyRoster'), replace = byId('replacePhoto');
    const camera = byId('cameraDialog'), video = byId('cameraVideo');
    const shutter = byId('takePhoto'), device = byId('cameraDevice'), hint = byId('cameraStatus');
    const side = byId('input3'), reviewSide = byId('reviewSide');
    const sourceBox = byId('rosterSource'), tabs = byId('rosterTeams');
    let roster = [], saved = [], teams = [], current, scan, importedSide;

    function selection() {
        return Array.from(body.rows).filter(row => row.querySelector('input').checked).map(row => {
            const [, number, role] = row.querySelectorAll('input');
            return { number: number.value.trim(), role: role.value.trim().toUpperCase() };
        });
    }

    function validate() {
        const selected = selection();
        const numbers = selected.map(player => player.number);
        let issue = '';
        if (!numbers.length || numbers.length > Number(count.max)) issue = '请勾选 1–' + count.max + ' 名球员。';
        else if (numbers.some(n => !/^\d+$/.test(n))) issue = '请补齐或更正已选球员的号码。';
        else if (new Set(numbers).size !== numbers.length) issue = '号码重复，请修改或取消勾选重复行。';
        else if (selected.some(p => !/^[A-Z0-9]*$/.test(p.role))) issue = '位置请填写字母或数字，守门员填 G。';
        if (!tabs.hidden) teams.forEach((item, i) => {
            const button = tabs.children[i];
            const name = item.side === '1' ? '主队' : '客队';
            const selected = item.rows.filter(row => row.querySelector('input').checked).length;
            button.textContent = (i ? '右表' : '左表') + ' · ' + name + ' ' + selected + '人';
            button.setAttribute('aria-pressed', item === current);
        });
        let note = current.note;
        const warning = current.small ? '字太小，建议靠近或分队重拍。' : '';
        if (body.querySelector('.unsure')) note += '请检查橙框。';
        if (body.querySelector('.double-zero input[type=checkbox]:not(:checked)')) note += '双 0 行默认跳过，可勾回。';
        status.textContent = (issue || note) + warning;
        status.classList.toggle('error', Boolean(issue));
        apply.disabled = Boolean(issue);
        apply.textContent = '导入 ' + selected.length + ' 人';
    }

    function makeRow(number = {}, role = {}, source, cells) {
        const row = byId('rosterRow').content.firstElementChild.cloneNode(true);
        const [check, num, pos] = row.querySelectorAll('input');
        num.value = number.text || '';
        pos.value = role.text || '';
        check.checked = !(num.value === '0' && pos.value === '0');
        if (!check.checked) row.classList.add('double-zero');
        if (source) {
            const canvas = row.querySelector('canvas');
            const { x, y, w, h } = cells.number;
            canvas.width = w + cells.role.w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(source, x, y, w, h, 0, 0, w, h);
            const r = cells.role;
            ctx.drawImage(source, r.x, r.y, r.w, r.h, w, 0, r.w, h);
            num.classList.toggle('unsure', !num.value || number.confidence < 75);
            pos.classList.toggle('unsure', !pos.value || role.confidence < 75);
        } else row.cells[1].textContent = '补录';
        return row;
    }

    function showReview(team) {
        current = team;
        sourceBox.hidden = false;
        tabs.hidden = teams.length !== 2;
        reviewSide.value = team.side;
        body.replaceChildren(...team.rows);
        sheet.hidden = false;
        sheet.scrollTop = 0;
        validate();
        if (!dialog.open) dialog.showModal();
    }

    Array.from(tabs.children).forEach((button, i) => {
        button.onclick = () => showReview(teams[i]);
    });
    reviewSide.onchange = () => {
        const previous = current.side;
        for (const team of teams) {
            team.side = team === current ? reviewSide.value : previous;
            team.note = '已手动设置队伍，请核对人数。';
        }
        showReview(current);
    };

    // 移动整行，保留原图、勾选状态和输入值。切换队伍时也使用新的顺序。
    function moveRow(row, target) {
        if (!target || row === target) return;
        if (row.sectionRowIndex < target.sectionRowIndex) target.after(row);
        else target.before(row);
        current.rows = Array.from(body.rows);
    }

    body.onkeydown = event => {
        if (!event.target.matches('.row-handle')) return;
        const row = event.target.closest('tr');
        const targets = { ArrowUp: row.previousElementSibling, ArrowDown: row.nextElementSibling,
            Home: body.firstElementChild, End: body.lastElementChild };
        if (!(event.key in targets)) return;
        event.preventDefault();
        moveRow(row, targets[event.key]);
        event.target.focus({ preventScroll: true });
        row.scrollIntoView({ block: 'nearest' });
    };

    body.onpointerdown = event => {
        if (!event.target.matches('.row-handle') || !event.isPrimary || event.button !== 0) return;
        const row = event.target.closest('tr');
        // 由不参与移动的表体捕获指针，避免换行时丢失拖动。
        body.setPointerCapture(event.pointerId);
        row.classList.add('moving');
        let frame, y;
        function drag() {
            if (!dialog.open || sheet.hidden || !row.isConnected) return;
            const bounds = sheet.getBoundingClientRect();
            const top = bounds.top + sheet.querySelector('thead').offsetHeight;
            const edge = Math.min(row.offsetHeight / 2, (bounds.bottom - top) / 4);
            const direction = y < top + edge ? -1 : y > bounds.bottom - edge ? 1 : 0;
            const before = sheet.scrollTop;
            if (direction) sheet.scrollTop += direction * edge / 3;
            const target = current.rows.find(item => item.getBoundingClientRect().bottom > y);
            moveRow(row, target || body.lastElementChild);
            if (sheet.scrollTop !== before) frame = requestAnimationFrame(drag);
        }
        body.onpointermove = move => {
            if (move.pointerId !== event.pointerId) return;
            y = move.clientY;
            cancelAnimationFrame(frame);
            drag();
        };
        body.onlostpointercapture = () => {
            cancelAnimationFrame(frame);
            row.classList.remove('moving');
            body.onpointermove = body.onlostpointercapture = null;
        };
    };

    // 关闭对话框或切换设备时，迟到的授权结果也必须释放。
    let cameraSession = 0;
    function stopCamera() {
        cameraSession++;
        video.srcObject?.getTracks().forEach(track => track.stop());
        video.srcObject = null;
        video.hidden = true;
        shutter.disabled = true;
    }

    function cameraError(message) {
        stopCamera();
        hint.classList.add('error');
        hint.textContent = message;
    }

    async function startCamera(deviceId) {
        stopCamera();
        const session = cameraSession;
        const active = () => camera.open && session === cameraSession;
        hint.classList.remove('error');
        hint.textContent = '正在打开摄像头，请允许浏览器使用相机。';
        if (!navigator.mediaDevices?.getUserMedia) {
            return cameraError('当前页面无法使用摄像头。请用新版浏览器打开本地文件或 HTTPS 页面，也可选择图片导入。');
        }
        const constraints = { width: { ideal: 1920 }, height: { ideal: 1080 } };
        if (deviceId) constraints.deviceId = { exact: deviceId };
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: constraints, audio: false });
            if (!active()) return stream.getTracks().forEach(track => track.stop());
            video.srcObject = stream;
            const track = stream.getVideoTracks()[0];
            track.onended = () => {
                if (active()) cameraError('摄像头已断开，请重新连接或改用图片导入。');
            };
            video.hidden = false;
            await video.play();
            if (!active()) return;
            shutter.disabled = false;
            shutter.focus({ preventScroll: true });
            hint.textContent = '请将纸面正对镜头，拍清号码、位置和格线。按空格或点击下方按钮拍照。';
            const devices = await navigator.mediaDevices.enumerateDevices?.().catch(() => []);
            if (!active()) return;
            const inputs = devices?.filter(item => item.kind === 'videoinput') || [];
            device.hidden = inputs.length < 2;
            if (!device.hidden) {
                device.replaceChildren(...inputs.map((item, i) => new Option(item.label || '摄像头 ' + (i + 1), item.deviceId)));
                device.value = track.getSettings().deviceId || deviceId || inputs[0].deviceId;
            }
        } catch (error) {
            if (!active()) return;
            const reasons = {
                NotAllowedError: '没有摄像头权限。请在浏览器和系统设置中允许相机访问，或改用图片导入。',
                NotFoundError: '未找到摄像头，请连接设备或改用图片导入。',
                NotReadableError: '摄像头可能被占用，请关闭其他使用相机的程序后重试。'
            };
            cameraError(reasons[error.name] || '无法打开摄像头，请检查设备或改用图片导入。');
        }
    }

    function openCamera() {
        device.hidden = true;
        camera.showModal();
        startCamera();
    }

    function closeCamera() {
        stopCamera();
        camera.close();
    }

    byId('openCamera').onclick = openCamera;
    device.onchange = () => startCamera(device.value);
    byId('cancelCamera').onclick = closeCamera;
    byId('cameraUpload').onclick = () => { closeCamera(); file.click(); };
    camera.oncancel = stopCamera;
    window.addEventListener('pagehide', () => { if (camera.open) closeCamera(); });
    shutter.onclick = () => {
        if (!video.videoWidth || !video.videoHeight) return;
        const photo = document.createElement('canvas');
        photo.width = video.videoWidth;
        photo.height = video.videoHeight;
        photo.getContext('2d').drawImage(video, 0, 0);
        closeCamera();
        read(photo);
    };

    function setReplaceAction(captured) {
        replace.textContent = captured ? '重新拍照' : '换一张';
        replace.onclick = captured ? openCamera : () => file.click();
    }

    async function read(photo) {
        setReplaceAction(photo instanceof HTMLCanvasElement);
        scan?.abort();
        scan = new AbortController();
        const { signal } = scan;
        if (!dialog.open) dialog.showModal();
        sourceBox.hidden = true;
        sheet.hidden = true;
        apply.disabled = true;
        apply.textContent = '确认导入';
        status.classList.remove('error');
        status.textContent = '正在本机识别，照片不会上传…';
        try {
            const result = await readRoster(photo, signal, (done, total) => {
                status.textContent = '正在识别第 ' + done + ' / ' + total + ' 行…';
            });
            if (signal.aborted) return;
            teams = result.map(({ side, source, rows, values }) => ({
                side, small: values.some(pair => pair.some(cell => cell.small)),
                rows: values.flatMap(([number, role], i) => number.empty && role.empty
                    ? [] : [makeRow(number, role, source, rows[i])])
            })).filter(team => team.rows.length);
            if (!teams.length) throw new Error('没有识别到球员，请换一张清晰的名单照片。');
            if (teams.length === 2) {
                const [left, right] = teams;
                const known = left.side !== right.side;
                left.side = known && (left.side === '2' || right.side === '1') ? '2' : '1';
                right.side = left.side === '1' ? '2' : '1';
                left.note = right.note = known ? '请核对所选队伍和人数。' : '未辨明队别，暂按左主右客排列。';
            } else {
                const [team] = teams;
                team.note = team.side ? '已识别' + (team.side === '1' ? '主队' : '客队') + '，请核对人数。'
                    : '未辨明队别，沿用比赛设置。';
                team.side ||= side.value;
            }
            showReview(teams.find(t => t.side === side.value) || teams[0]);
        } catch (error) {
            if (signal.aborted) return;
            status.textContent = error.constructor === Error ? error.message : '无法读取照片，请换用清晰的 JPG 或 PNG 图片。';
            status.classList.add('error');
        }
    }

    function setRoster(players) {
        roster = players;
        const imported = roster.length > 0;
        if (imported) count.value = roster.length;
        for (const control of count.parentElement.children) control.disabled = imported;
        open.querySelector('span').textContent = imported ? '校对阵容' : '图片导入';
        clear.hidden = !imported;
        setup.querySelector('.count-label small').hidden = imported;
    }

    // 校对时使用副本，切换名单保留各自修改，取消不会改动已确认的阵容。
    function reopen(selected) {
        setReplaceAction(false);
        teams = saved.map(team => ({ ...team, rows: team.rows.map(row => {
            const copy = row.cloneNode(true);
            const original = row.querySelector('canvas');
            if (original) copy.querySelector('canvas').getContext('2d').drawImage(original, 0, 0);
            return copy;
        }) }));
        showReview(teams.find(t => t.side === selected));
    }
    open.onclick = () => roster.length ? reopen(side.value) : file.click();
    side.onchange = () => {
        if (!saved.length) return;
        if (saved.length === 1) {
            saved[0].side = side.value;
            saved[0].note = '请核对队伍和人数。';
        } else if (side.value !== importedSide) {
            const selected = side.value;
            side.value = importedSide;
            reopen(selected);
        }
    };
    file.onchange = () => {
        if (file.files[0]) read(file.files[0]);
        file.value = '';
    };
    document.addEventListener('paste', event => {
        if (setup.style.display === 'none') return;
        const image = Array.from(event.clipboardData.files).find(f => f.type.startsWith('image/'));
        if (image) {
            event.preventDefault();
            if (camera.open) closeCamera();
            read(image);
        }
    });
    dialog.onclose = () => {
        if (dialog.open) return;
        scan?.abort();
        body.replaceChildren();
        teams = [];
        current = null;
    };
    byId('cancelRoster').onclick = () => dialog.close();
    byId('addRosterRow').onclick = () => {
        const row = makeRow();
        current.rows.push(row);
        body.append(row);
        validate();
        row.querySelector('input[type=text]').focus();
    };
    body.oninput = event => { event.target.classList.remove('unsure'); validate(); };
    apply.onclick = () => {
        saved = teams;
        side.value = importedSide = current.side;
        setRoster(selection());
        dialog.close();
    };
    clear.onclick = () => { saved = []; setRoster([]); };
    return () => {
        saved = [];
        return roster;
    };
})();
