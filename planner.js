
    const STORAGE_KEY = 'daily_app_data_v5';
    const LEGACY_STORAGE_KEY = 'daily_app_data_v4';

    const EISENHOWER = {
        q1: { label: '重要且紧急', action: '立即做', base: 100, multiplier: 2.00, className: 'q1' },
        q2: { label: '重要不紧急', action: '计划做', base: 85, multiplier: 1.55, className: 'q2' },
        q3: { label: '紧急不重要', action: '尽量委派', base: 60, multiplier: 1.05, className: 'q3' },
        q4: { label: '不重要不紧急', action: '减少/删除', base: 20, multiplier: 0.65, className: 'q4' }
    };

    const defaultState = {
        settings: {
            dayStart: '10:00',
            mStart: '10:00', mEnd: '11:30',
            aStart: '14:30', aEnd: '17:30',
            maxMainRuns: 1,
            fragmentPenalty: 260,
            switchPenalty: 45,
            hardBreakPenalty: 110,
            peakPenalty: 2.2,
            unfinishedPenalty: 9,
            minStartWindow: 10,
            annealIterations: 7000
        },
        tasks: [],
        completed: []
    };

    function cloneDefaultState() {
        return JSON.parse(JSON.stringify(defaultState));
    }

    function normalizeAppData(raw) {
        const base = cloneDefaultState();
        const data = raw && typeof raw === 'object' ? raw : {};
        base.settings = { ...base.settings, ...(data.settings || {}) };
        base.tasks = Array.isArray(data.tasks) ? data.tasks.map(task => ({
            ...task,
            quadrant: EISENHOWER[task.quadrant] ? task.quadrant : 'q2',
            showSubtasks: Boolean(task.showSubtasks),
            subtasks: Array.isArray(task.subtasks) ? task.subtasks : []
        })) : [];
        base.completed = Array.isArray(data.completed) ? data.completed : [];
        return base;
    }

    const stored = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    let appData = normalizeAppData(stored ? JSON.parse(stored) : null);

    function save() {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(appData));
    }

    function resetDefaults() {
        if (confirm('确定要清空所有数据并恢复默认吗？')) {
            localStorage.removeItem(STORAGE_KEY);
            localStorage.removeItem(LEGACY_STORAGE_KEY);
            location.reload();
        }
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#039;');
    }

    function difficultyBonus(diff) {
        return diff === 'high' ? 10 : (diff === 'medium' ? 5 : 0);
    }

    function priorityScore(quadrant, difficulty) {
        const meta = EISENHOWER[quadrant] || EISENHOWER.q2;
        return meta.base + difficultyBonus(difficulty);
    }

    function packageIdFor(task, subtask = null) {
        return `${task.id}:${subtask ? subtask.id : 'main'}`;
    }

    function getTaskPackages(task) {
        if (task.subtasks && task.subtasks.length > 0) {
            return task.subtasks.map(st => ({
                packageId: packageIdFor(task, st),
                mainId: task.id,
                mainTitle: task.title,
                title: st.title ? `${task.title}：${st.title}` : task.title,
                duration: Math.max(0, Number(st.duration) || 0),
                difficulty: st.difficulty || task.difficulty || 'medium',
                quadrant: task.quadrant || 'q2'
            }));
        }
        return [{
            packageId: packageIdFor(task),
            mainId: task.id,
            mainTitle: task.title,
            title: task.title,
            duration: Math.max(0, Number(task.duration) || 0),
            difficulty: task.difficulty || 'medium',
            quadrant: task.quadrant || 'q2'
        }];
    }

    function completedSet() {
        return new Set((appData.completed || []).map(item => item.packageId));
    }

    function findPackageDescriptor(packageId) {
        for (const task of appData.tasks) {
            const found = getTaskPackages(task).find(pkg => pkg.packageId === packageId);
            if (found) return found;
        }
        return null;
    }

    function completePackage(packageId) {
        if (completedSet().has(packageId)) return;
        const pkg = findPackageDescriptor(packageId);
        if (!pkg) return;

        appData.completed.push({
            packageId: pkg.packageId,
            mainId: pkg.mainId,
            title: pkg.title,
            duration: pkg.duration,
            difficulty: pkg.difficulty,
            quadrant: pkg.quadrant,
            priority: priorityScore(pkg.quadrant, pkg.difficulty),
            completedAt: new Date().toISOString()
        });
        save();
        render();
        renderCompleted();
        generateSchedule({ fromNow: true, reason: '完成后自动重排' });
    }

    function undoComplete(packageId) {
        appData.completed = (appData.completed || []).filter(item => item.packageId !== packageId);
        save();
        render();
        renderCompleted();
        generateSchedule({ fromNow: true, reason: '撤销完成后重排' });
    }

    function renderCompleted() {
        const section = document.getElementById('completedSection');
        const list = document.getElementById('completedList');
        const records = [...(appData.completed || [])].sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt)));
        list.innerHTML = '';

        if (!records.length) {
            section.style.display = 'none';
            return;
        }

        section.style.display = 'block';
        records.forEach(item => {
            const meta = EISENHOWER[item.quadrant] || EISENHOWER.q2;
            const div = document.createElement('div');
            div.className = 'completed-item';
            const timeText = item.completedAt ? new Date(item.completedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
            div.innerHTML = `
                <div class="completed-main">
                    <div><strong>${escapeHtml(item.title)}</strong></div>
                    <div class="completed-meta">
                        <span class="priority-badge ${meta.className}">${meta.label} · ${meta.action}</span>
                        <span>优先级 ${Number(item.priority || priorityScore(item.quadrant, item.difficulty))}</span>
                        <span>${Number(item.duration) || 0} 分钟</span>
                        ${timeText ? `<span>${escapeHtml(timeText)} 完成</span>` : ''}
                    </div>
                </div>
                <button class="btn-sm" data-onclick="undoComplete('${item.packageId}')">撤销</button>
            `;
            list.appendChild(div);
        });
    }

    function initSettingsUI() {
        document.getElementById('dayStart').value = appData.settings.dayStart || '10:00';
        document.getElementById('mStart').value = appData.settings.mStart;
        document.getElementById('mEnd').value = appData.settings.mEnd;
        document.getElementById('aStart').value = appData.settings.aStart;
        document.getElementById('aEnd').value = appData.settings.aEnd;

        const defaults = defaultState.settings;
        ['maxMainRuns','fragmentPenalty','switchPenalty','hardBreakPenalty','peakPenalty','unfinishedPenalty','minStartWindow','annealIterations'].forEach(id => {
            document.getElementById(id).value = appData.settings[id] ?? defaults[id];
        });
    }

    function saveSettings() {
        appData.settings.dayStart = document.getElementById('dayStart').value;
        appData.settings.mStart = document.getElementById('mStart').value;
        appData.settings.mEnd = document.getElementById('mEnd').value;
        appData.settings.aStart = document.getElementById('aStart').value;
        appData.settings.aEnd = document.getElementById('aEnd').value;
        appData.settings.maxMainRuns = parseInt(document.getElementById('maxMainRuns').value) || 1;
        appData.settings.fragmentPenalty = parseFloat(document.getElementById('fragmentPenalty').value) || 0;
        appData.settings.switchPenalty = parseFloat(document.getElementById('switchPenalty').value) || 0;
        appData.settings.hardBreakPenalty = parseFloat(document.getElementById('hardBreakPenalty').value) || 0;
        appData.settings.peakPenalty = parseFloat(document.getElementById('peakPenalty').value) || 0;
        appData.settings.unfinishedPenalty = parseFloat(document.getElementById('unfinishedPenalty').value) || 0;
        appData.settings.minStartWindow = Math.max(0, parseInt(document.getElementById('minStartWindow').value) || 0);
        appData.settings.annealIterations = Math.max(500, parseInt(document.getElementById('annealIterations').value) || 7000);
        save();
    }

    function toggleOptimizerSettings() {
        const body = document.getElementById('optimizerBody');
        const toggle = document.getElementById('optimizerToggle');
        const open = body.style.display !== 'none';
        body.style.display = open ? 'none' : 'block';
        toggle.textContent = open ? '展开 ▾' : '收起 ▴';
    }

    function addMainTask() {
        const titleEl = document.getElementById('newTaskTitle');
        const durEl = document.getElementById('newTaskDur');
        const diffEl = document.getElementById('newTaskDiff');
        const quadrantEl = document.getElementById('newTaskQuadrant');
        if (!titleEl.value.trim()) return;

        appData.tasks.push({
            id: Date.now(),
            title: titleEl.value.trim(),
            duration: parseInt(durEl.value) || 30,
            difficulty: diffEl.value,
            quadrant: EISENHOWER[quadrantEl.value] ? quadrantEl.value : 'q2',
            showSubtasks: false,
            subtasks: []
        });

        titleEl.value = '';
        save();
        render();
    }

    function deleteMainTask(id) {
        appData.tasks = appData.tasks.filter(t => t.id !== id);
        appData.completed = (appData.completed || []).filter(item => item.mainId !== id);
        save();
        render();
        renderCompleted();
    }

    function updateMainTask(id, field, value) {
        const task = appData.tasks.find(t => t.id === id);
        if (!task) return;
        task[field] = field === 'duration' ? (parseInt(value) || 0) : value;
        save();
        render();
    }

    function addSubtask(taskId) {
        const task = appData.tasks.find(t => t.id === taskId);
        if (!task) return;

        const titleEl = document.getElementById(`new-sub-title-${taskId}`);
        const durEl = document.getElementById(`new-sub-dur-${taskId}`);
        const diffEl = document.getElementById(`new-sub-diff-${taskId}`);
        if (!titleEl.value.trim()) return;

        if (!task.subtasks || task.subtasks.length === 0) {
            const oldMainId = packageIdFor(task);
            appData.completed = (appData.completed || []).filter(item => item.packageId !== oldMainId);
        }

        task.subtasks.push({
            id: Date.now(),
            title: titleEl.value.trim(),
            duration: parseInt(durEl.value) || 15,
            difficulty: diffEl.value
        });

        titleEl.value = '';
        recalcTotalDuration(task);
        save();
        render();
        renderCompleted();
    }

    function updateSubtask(taskId, subId, field, value) {
        const task = appData.tasks.find(t => t.id === taskId);
        if (!task) return;
        const sub = task.subtasks.find(s => s.id === subId);
        if (!sub) return;
        sub[field] = field === 'duration' ? (parseInt(value) || 0) : value;
        recalcTotalDuration(task);
        save();
        render();
    }

    function moveSubtask(taskId, index, direction) {
        const task = appData.tasks.find(t => t.id === taskId);
        if (!task) return;
        const newIndex = index + direction;
        if (newIndex < 0 || newIndex >= task.subtasks.length) return;
        [task.subtasks[index], task.subtasks[newIndex]] = [task.subtasks[newIndex], task.subtasks[index]];
        save();
        render();
    }

    function deleteSubtask(taskId, subId) {
        const task = appData.tasks.find(t => t.id === taskId);
        if (!task) return;
        appData.completed = (appData.completed || []).filter(item => item.packageId !== packageIdFor(task, { id: subId }));
        task.subtasks = task.subtasks.filter(s => s.id !== subId);
        recalcTotalDuration(task);
        save();
        render();
        renderCompleted();
    }

    function toggleSubtasks(taskId) {
        const task = appData.tasks.find(t => t.id === taskId);
        if (!task) return;
        task.showSubtasks = !task.showSubtasks;
        save();
        render();
    }

    function recalcTotalDuration(task) {
        if (task.subtasks && task.subtasks.length > 0) {
            task.duration = task.subtasks.reduce((sum, s) => sum + (Number(s.duration) || 0), 0);
        }
    }

    function render() {
        const listEl = document.getElementById('taskList');
        listEl.innerHTML = '';
        const done = completedSet();

        appData.tasks.forEach(task => {
            task.quadrant = EISENHOWER[task.quadrant] ? task.quadrant : 'q2';
            recalcTotalDuration(task);
            const meta = EISENHOWER[task.quadrant];
            const packages = getTaskPackages(task);
            const doneCount = packages.filter(pkg => done.has(pkg.packageId)).length;
            const score = priorityScore(task.quadrant, task.difficulty);
            const card = document.createElement('div');
            card.className = `task-card ${doneCount === packages.length && packages.length ? 'task-all-done' : ''}`;

            let subtasksHTML = '';
            if (task.showSubtasks) {
                const rows = task.subtasks.map((st, idx) => {
                    const pid = packageIdFor(task, st);
                    const isDone = done.has(pid);
                    return `
                        <div class="subtask-row ${isDone ? 'subtask-done' : ''}">
                            <span style="font-weight:bold; color:#6B7280; font-size:0.75rem;">${idx + 1}.</span>
                            <input type="text" class="edit-input" style="flex:2;" value="${escapeHtml(st.title)}" data-onchange="updateSubtask(${task.id}, ${st.id}, 'title', this.value)">
                            <input type="number" class="edit-input" style="width:45px;" value="${Number(st.duration) || 0}" data-onchange="updateSubtask(${task.id}, ${st.id}, 'duration', this.value)">分钟
                            <select data-onchange="updateSubtask(${task.id}, ${st.id}, 'difficulty', this.value)">
                                <option value="high" ${st.difficulty === 'high' ? 'selected' : ''}>困难</option>
                                <option value="medium" ${st.difficulty === 'medium' ? 'selected' : ''}>中等</option>
                                <option value="low" ${st.difficulty === 'low' ? 'selected' : ''}>简单</option>
                            </select>
                            ${isDone ? '<span class="mini-done">已完成</span>' : ''}
                            <button class="btn-sm" data-onclick="moveSubtask(${task.id}, ${idx}, -1)">↑</button>
                            <button class="btn-sm" data-onclick="moveSubtask(${task.id}, ${idx}, 1)">↓</button>
                            <button class="btn-sm btn-del" data-onclick="deleteSubtask(${task.id}, ${st.id})">✕</button>
                        </div>
                    `;
                }).join('');

                subtasksHTML = `
                    <div class="task-body">
                        <div>${rows || '<div style="font-size:0.75rem; color:#9CA3AF;">无拆解步骤，将按主任务整体排期</div>'}</div>
                        <div style="display:flex; gap:5px; margin-top:8px; flex-wrap:wrap;">
                            <input type="text" id="new-sub-title-${task.id}" placeholder="添加步骤" style="flex:2; min-width:120px;">
                            <input type="number" id="new-sub-dur-${task.id}" placeholder="分钟" value="15" style="width:58px;">
                            <select id="new-sub-diff-${task.id}">
                                <option value="low">简单</option>
                                <option value="medium" selected>中等</option>
                                <option value="high">困难</option>
                            </select>
                            <button class="btn-sm" style="background:#4F46E5; color:white;" data-onclick="addSubtask(${task.id})">+ 步骤</button>
                        </div>
                    </div>
                `;
            }

            card.innerHTML = `
                <div class="task-header">
                    <input type="text" class="edit-input" style="flex:1; min-width:110px;" value="${escapeHtml(task.title)}" data-onchange="updateMainTask(${task.id}, 'title', this.value)">
                    <input type="number" class="edit-input" style="width:80px;" value="${Number(task.duration) || 0}" ${task.subtasks.length > 0 ? 'disabled' : ''} data-onchange="updateMainTask(${task.id}, 'duration', this.value)">分钟
                    <select data-onchange="updateMainTask(${task.id}, 'difficulty', this.value)">
                        <option value="high" ${task.difficulty === 'high' ? 'selected' : ''}>困难</option>
                        <option value="medium" ${task.difficulty === 'medium' ? 'selected' : ''}>中等</option>
                        <option value="low" ${task.difficulty === 'low' ? 'selected' : ''}>简单</option>
                    </select>
                    <select class="quadrant-select" data-onchange="updateMainTask(${task.id}, 'quadrant', this.value)">
                        <option value="q1" ${task.quadrant === 'q1' ? 'selected' : ''}>Q1 重要且紧急</option>
                        <option value="q2" ${task.quadrant === 'q2' ? 'selected' : ''}>Q2 重要不紧急</option>
                        <option value="q3" ${task.quadrant === 'q3' ? 'selected' : ''}>Q3 紧急不重要</option>
                        <option value="q4" ${task.quadrant === 'q4' ? 'selected' : ''}>Q4 不重要不紧急</option>
                    </select>
                    <span class="priority-badge ${meta.className}" title="Eisenhower 基础分 ${meta.base} + 难度加分 ${difficultyBonus(task.difficulty)}">P${score}</span>
                    ${packages.length ? `<span class="done-count">${doneCount}/${packages.length}</span>` : ''}
                    <button class="btn-sm" data-onclick="toggleSubtasks(${task.id})">${task.showSubtasks ? '收起拆解' : '拆解步骤'}</button>
                    <button class="btn-sm btn-del" data-onclick="deleteMainTask(${task.id})">删除</button>
                </div>
                ${subtasksHTML}
            `;
            listEl.appendChild(card);
        });
    }

    function timeToMin(timeStr) {
        const [h, m] = String(timeStr || '00:00').split(':').map(Number);
        return h * 60 + m;
    }

    function minToTime(mins) {
        const h = Math.floor(mins / 60).toString().padStart(2, '0');
        const m = (mins % 60).toString().padStart(2, '0');
        return `${h}:${m}`;
    }

    // 核心调度：子任务包顺序 + 模拟退火。
    // Eisenhower 通过两条路径进入成本：
    // 1) 高优先级任务越晚首次启动，成本越高；2) 高优先级任务未完成的成本更高。
    function generateSchedule(options = {}) {
        const timelineEl = document.getElementById('scheduleTimeline');
        const statsEl = document.getElementById('optimizerStats');
        timelineEl.innerHTML = ''; window.focusPlan = [];
        statsEl.style.display = 'none';

        saveSettings();
        const set = appData.settings;
        const defaults = defaultState.settings;
        const cfg = {
            maxMainRuns: Math.max(1, Number(set.maxMainRuns ?? defaults.maxMainRuns)),
            fragmentPenalty: Math.max(0, Number(set.fragmentPenalty ?? defaults.fragmentPenalty)),
            switchPenalty: Math.max(0, Number(set.switchPenalty ?? defaults.switchPenalty)),
            hardBreakPenalty: Math.max(0, Number(set.hardBreakPenalty ?? defaults.hardBreakPenalty)),
            peakPenalty: Math.max(0, Number(set.peakPenalty ?? defaults.peakPenalty)),
            unfinishedPenalty: Math.max(0, Number(set.unfinishedPenalty ?? defaults.unfinishedPenalty)),
            minStartWindow: Math.max(0, Number(set.minStartWindow ?? defaults.minStartWindow)),
            annealIterations: Math.max(500, Number(set.annealIterations ?? defaults.annealIterations))
        };

        const mS = timeToMin(set.mStart), mE = timeToMin(set.mEnd);
        const aS = timeToMin(set.aStart), aE = timeToMin(set.aEnd);
        const configuredStart = timeToMin(set.dayStart || '10:00');
        const now = new Date();
        const nowMinute = now.getHours() * 60 + now.getMinutes();
        const useNow = options.fromNow !== false;
        const dayStart = Math.max(configuredStart, useNow ? nowMinute : configuredStart);
        const endOfWorkDay = 1200;

        const fixedSlots = [
            { start: 690, end: 780, name: '🍱 午餐 & 午休', type: 'rest' },
            { start: 780, end: 810, name: '🧘 冥想 / 正念放松', type: 'rest' },
            { start: 1050, end: 1140, name: '🥗 晚餐 & 散步休整', type: 'rest' },
            { start: 1200, end: 1320, name: '🌙 关屏 / 远离光线 / 彻底休息', type: 'night' }
        ].sort((a, b) => a.start - b.start);

        const done = completedSet();
        const mainMap = new Map();
        appData.tasks.forEach((t, mainIndex) => {
            const source = (t.subtasks && t.subtasks.length > 0)
                ? t.subtasks.map(st => ({ ...st, packageId: packageIdFor(t, st), displayTitle: st.title || '' }))
                : [{ id: 'main', packageId: packageIdFor(t), displayTitle: '', duration: t.duration || 30, difficulty: t.difficulty }];

            const packages = source
                .filter(st => !done.has(st.packageId))
                .map((st, subIndex) => {
                    const quadrant = t.quadrant || 'q2';
                    const diff = st.difficulty || t.difficulty || 'medium';
                    return {
                        packageId: st.packageId,
                        mainId: t.id,
                        mainTitle: t.title,
                        mainIndex,
                        subIndex,
                        title: st.displayTitle || '',
                        duration: Math.max(0, Number(st.duration) || 0),
                        difficulty: diff,
                        quadrant,
                        priorityScore: priorityScore(quadrant, diff),
                        priorityMultiplier: (EISENHOWER[quadrant] || EISENHOWER.q2).multiplier
                    };
                })
                .filter(p => p.duration > 0);

            if (packages.length) {
                mainMap.set(t.id, { mainId: t.id, mainTitle: t.title, mainIndex, packages });
            }
        });

        const mains = [...mainMap.values()];
        if (!mains.length) {
            timelineEl.innerHTML = '<p class="empty-state">所有任务包都已完成，当前没有需要重新安排的内容。</p>';
            document.getElementById('unfinishedSection').style.display = 'none';
            statsEl.style.display = 'block';
            statsEl.innerHTML = `<strong>今日进度</strong>　已完成 ${(appData.completed || []).length} 项 · 当前无待排任务`;
            renderCompleted();
            return;
        }

        function groupedSequence(mainOrder) {
            const seq = [];
            mainOrder.forEach(id => {
                const m = mainMap.get(id);
                if (m) for (let i = 0; i < m.packages.length; i++) seq.push(id);
            });
            return seq;
        }

        function materializePackages(sequence) {
            const seen = new Map();
            const out = [];
            for (const mainId of sequence) {
                const m = mainMap.get(mainId);
                if (!m) continue;
                const idx = seen.get(mainId) || 0;
                if (idx < m.packages.length) {
                    out.push(m.packages[idx]);
                    seen.set(mainId, idx + 1);
                }
            }
            return out;
        }

        function countRuns(sequence) {
            const runs = new Map();
            let prev = null;
            for (const id of sequence) {
                if (id !== prev) runs.set(id, (runs.get(id) || 0) + 1);
                prev = id;
            }
            return runs;
        }

        function isPeak(minute) {
            return (minute >= mS && minute < mE) || (minute >= aS && minute < aE);
        }

        function activeFixed(minute) {
            return fixedSlots.find(f => f.type !== 'night' && minute >= f.start && minute < f.end);
        }

        function nextFixed(minute) {
            return fixedSlots.find(f => f.type !== 'night' && f.start > minute && f.start < endOfWorkDay);
        }

        function peakMismatchCost(diff, start, end) {
            let cost = 0;
            for (let t = start; t < end; t++) {
                const peak = isPeak(t);
                if (diff === 'high' && !peak) cost += cfg.peakPenalty;
                else if (diff === 'medium' && peak) cost += cfg.peakPenalty * 0.18;
                else if (diff === 'low' && peak) cost += cfg.peakPenalty * 0.75;
            }
            return cost;
        }

        function decode(sequence, renderSchedule = false) {
            const packages = materializePackages(sequence);
            const schedule = [];
            const remaining = new Map(packages.map(p => [p.packageId, p.duration]));
            const started = new Set();
            let curr = dayStart;
            let continuous = 0;
            let session = 0;
            let cost = 0;
            let hardSplits = 0;
            let tinyBuffers = 0;
            let hardInterruptionOpen = false;

            const push = (start, end, title, type, meta = {}) => {
                if (end <= start) return;
                if (renderSchedule) schedule.push({ start, end, time: `${minToTime(start)}-${minToTime(end)}`, title, type, ...meta });
            };

            const runs = countRuns(sequence);
            let switches = 0;
            for (let i = 1; i < sequence.length; i++) {
                if (sequence[i] !== sequence[i - 1]) switches++;
            }
            cost += switches * cfg.switchPenalty;

            let extraRuns = 0;
            let runViolations = 0;
            for (const [, r] of runs) {
                extraRuns += Math.max(0, r - 1);
                runViolations += Math.max(0, r - cfg.maxMainRuns);
            }
            cost += extraRuns * cfg.fragmentPenalty;
            cost += runViolations * 1000000;

            let pkgIndex = 0;
            while (pkgIndex < packages.length && curr < endOfWorkDay) {
                const pkg = packages[pkgIndex];
                let rem = remaining.get(pkg.packageId) || 0;
                if (rem <= 0) { pkgIndex++; continue; }
                let pkgWorkedBefore = false;

                while (rem > 0 && curr < endOfWorkDay) {
                    const fixed = activeFixed(curr);
                    if (fixed) {
                        const end = Math.min(fixed.end, endOfWorkDay);
                        if (!hardInterruptionOpen && pkgWorkedBefore && rem > 0) {
                            hardSplits++;
                            cost += cfg.hardBreakPenalty;
                            hardInterruptionOpen = true;
                        }
                        push(curr, end, fixed.name, fixed.type);
                        curr = end;
                        continuous = 0;
                        session = 0;
                        continue;
                    }
                    hardInterruptionOpen = false;

                    const nf = nextFixed(curr);
                    const hardBoundary = nf ? nf.start : endOfWorkDay;

                    if (session >= 90) {
                        const end = Math.min(curr + 15, hardBoundary, endOfWorkDay);
                        if (end > curr) {
                            const truncated = end - curr < 15;
                            push(curr, end, truncated ? '🧩 固定中断前缓冲 / 提前放松' : '🌿 深度放松 / 远眺活动 (90→15 大休)', truncated ? 'free' : 'break');
                            curr = end;
                            continuous = 0;
                            if (!truncated) session = 0;
                            continue;
                        }
                    }

                    if (continuous >= 25) {
                        const end = Math.min(curr + 5, hardBoundary, endOfWorkDay);
                        if (end > curr) {
                            const truncated = end - curr < 5;
                            push(curr, end, truncated ? '🧩 固定中断前缓冲 / 收尾' : '☕ 喝水 / 伸展放松 (25→5 短休)', truncated ? 'free' : 'break');
                            curr = end;
                            continuous = 0;
                            continue;
                        }
                    }

                    const toHard = hardBoundary - curr;
                    if (nf && toHard > 0 && toHard < cfg.minStartWindow && rem > toHard) {
                        push(curr, hardBoundary, '🧩 固定中断前缓冲 / 收尾整理', 'free');
                        tinyBuffers++;
                        curr = hardBoundary;
                        continuous = 0;
                        session = 0;
                        continue;
                    }

                    const maxChunk = Math.min(
                        rem,
                        Math.max(0, 25 - continuous),
                        Math.max(0, 90 - session),
                        Math.max(0, toHard),
                        endOfWorkDay - curr
                    );
                    if (maxChunk <= 0) break;

                    const start = curr;
                    const end = curr + maxChunk;
                    cost += peakMismatchCost(pkg.difficulty, start, end);

                    if (!started.has(pkg.packageId)) {
                        const delay = Math.max(0, start - dayStart);
                        cost += delay * pkg.priorityScore * 0.05;
                        started.add(pkg.packageId);
                    }

                    const title = pkg.title ? `${pkg.mainTitle}：${pkg.title}` : pkg.mainTitle;
                    push(start, end, title, isPeak(start) ? 'peak' : 'normal', {
                        mainId: pkg.mainId,
                        packageId: pkg.packageId,
                        quadrant: pkg.quadrant,
                        priorityScore: pkg.priorityScore
                    });

                    curr = end;
                    rem -= maxChunk;
                    pkgWorkedBefore = true;
                    remaining.set(pkg.packageId, rem);
                    continuous += maxChunk;
                    session += maxChunk;
                }

                if (rem <= 0) pkgIndex++;
                else break;
            }

            let unfinishedMins = 0;
            for (const pkg of packages) {
                const rem = remaining.get(pkg.packageId) || 0;
                if (rem > 0) {
                    unfinishedMins += rem;
                    const diffMult = pkg.difficulty === 'high' ? 1.2 : (pkg.difficulty === 'medium' ? 1.05 : 1.0);
                    cost += rem * cfg.unfinishedPenalty * diffMult * pkg.priorityMultiplier;
                }
            }

            packages.forEach((p, i) => { cost += Math.abs(i - p.mainIndex) * 0.03; });
            return { cost, schedule, remaining, packages, switches, extraRuns, runViolations, hardSplits, unfinishedMins, tinyBuffers, runs };
        }

        let seed = 2166136261 >>> 0;
        const seedText = JSON.stringify(appData.tasks.map(t => [
            t.id, t.duration, t.difficulty, t.quadrant,
            (t.subtasks || []).map(s => [s.id, s.duration, s.difficulty])
        ])) + JSON.stringify(cfg) + JSON.stringify([...done].sort()) + dayStart;
        for (let i = 0; i < seedText.length; i++) {
            seed ^= seedText.charCodeAt(i);
            seed = Math.imul(seed, 16777619) >>> 0;
        }
        function rnd() {
            seed ^= seed << 13; seed >>>= 0;
            seed ^= seed >>> 17; seed >>>= 0;
            seed ^= seed << 5; seed >>>= 0;
            return (seed >>> 0) / 4294967296;
        }
        function randInt(n) { return Math.floor(rnd() * n); }

        function splitIntoRuns(seq) {
            const runs = [];
            let i = 0;
            while (i < seq.length) {
                let j = i + 1;
                while (j < seq.length && seq[j] === seq[i]) j++;
                runs.push(seq.slice(i, j));
                i = j;
            }
            return runs;
        }

        function mutate(seq) {
            if (cfg.maxMainRuns === 1) {
                const runs = splitIntoRuns(seq);
                if (runs.length <= 1) return seq.slice();
                const outRuns = runs.map(r => r.slice());
                if (rnd() < 0.55) {
                    let a = randInt(outRuns.length), b = randInt(outRuns.length);
                    if (a === b) b = (b + 1) % outRuns.length;
                    [outRuns[a], outRuns[b]] = [outRuns[b], outRuns[a]];
                } else {
                    const from = randInt(outRuns.length);
                    const [block] = outRuns.splice(from, 1);
                    const to = randInt(outRuns.length + 1);
                    outRuns.splice(to, 0, block);
                }
                return outRuns.flat();
            }

            const out = seq.slice();
            if (out.length <= 1) return out;
            if (rnd() < 0.6) {
                let a = randInt(out.length), b = randInt(out.length);
                if (a === b) b = (b + 1) % out.length;
                [out[a], out[b]] = [out[b], out[a]];
            } else {
                const from = randInt(out.length);
                const [token] = out.splice(from, 1);
                const to = randInt(out.length + 1);
                out.splice(to, 0, token);
            }
            return out;
        }

        function anneal(initial) {
            let current = initial.slice();
            let curEval = decode(current, false);
            let best = current.slice();
            let bestEval = curEval;
            const iterations = Math.floor(cfg.annealIterations);
            const t0 = 180;
            const tEnd = 0.35;

            for (let i = 0; i < iterations; i++) {
                const progress = i / Math.max(1, iterations - 1);
                const temp = t0 * Math.pow(tEnd / t0, progress);
                const next = mutate(current);
                const nextEval = decode(next, false);
                const delta = nextEval.cost - curEval.cost;
                if (delta <= 0 || rnd() < Math.exp(-delta / temp)) {
                    current = next;
                    curEval = nextEval;
                }
                if (curEval.cost < bestEval.cost) {
                    best = current.slice();
                    bestEval = curEval;
                }
            }
            return { sequence: best, evaluation: bestEval };
        }

        const inputOrder = mains.map(m => m.mainId);
        const difficultyRank = { high: 3, medium: 2, low: 1 };
        const mainSummary = mains.map(m => ({
            id: m.mainId,
            avgDiff: m.packages.reduce((s, p) => s + difficultyRank[p.difficulty], 0) / m.packages.length,
            avgPriority: m.packages.reduce((s, p) => s + p.priorityScore, 0) / m.packages.length,
            total: m.packages.reduce((s, p) => s + p.duration, 0)
        }));

        const startOrders = [
            inputOrder.slice(),
            mainSummary.slice().sort((a, b) => b.avgPriority - a.avgPriority || b.avgDiff - a.avgDiff).map(x => x.id),
            mainSummary.slice().sort((a, b) => b.avgDiff - a.avgDiff || a.total - b.total).map(x => x.id),
            mainSummary.slice().sort((a, b) => a.total - b.total).map(x => x.id)
        ];
        for (let r = 0; r < 3; r++) {
            const arr = inputOrder.slice();
            for (let i = arr.length - 1; i > 0; i--) {
                const j = randInt(i + 1);
                [arr[i], arr[j]] = [arr[j], arr[i]];
            }
            startOrders.push(arr);
        }

        let globalBest = null;
        for (const order of startOrders) {
            const result = anneal(groupedSequence(order));
            if (!globalBest || result.evaluation.cost < globalBest.evaluation.cost) globalBest = result;
        }
        if (cfg.maxMainRuns > 1 && globalBest) {
            const refined = anneal(globalBest.sequence);
            if (refined.evaluation.cost < globalBest.evaluation.cost) globalBest = refined;
        }

        const best = decode(globalBest.sequence, true);
        const displaySchedule = [];
        for (const item of best.schedule) {
            const prev = displaySchedule[displaySchedule.length - 1];
            if (prev && item.packageId && prev.packageId === item.packageId && prev.title === item.title && prev.end === item.start && prev.type === item.type) {
                prev.end = item.end;
                prev.time = `${minToTime(prev.start)}-${minToTime(prev.end)}`;
            } else {
                displaySchedule.push({ ...item });
            }
        }

        const nightBlock = fixedSlots.find(f => f.type === 'night');
        if (nightBlock && nightBlock.start >= endOfWorkDay) {
            displaySchedule.push({
                start: nightBlock.start,
                end: nightBlock.end,
                time: `${minToTime(nightBlock.start)}-${minToTime(nightBlock.end)}`,
                title: nightBlock.name,
                type: 'night'
            });
        }

        window.focusPlan = displaySchedule;
        displaySchedule.forEach(item => {
            const div = document.createElement('div');
            let cls = '';
            if (item.type === 'peak') cls = 'slot-peak';
            if (item.type === 'rest') cls = 'slot-rest';
            if (item.type === 'break') cls = 'slot-break';
            if (item.type === 'night') cls = 'slot-night';
            div.className = `timeline-item ${cls}`;

            if (item.packageId) {
                const meta = EISENHOWER[item.quadrant] || EISENHOWER.q2;
                div.innerHTML = `
                    <div class="time-box">${item.time}</div>
                    <div class="timeline-content">
                        <strong>${escapeHtml(item.title)}</strong>
                        <div class="schedule-meta">
                            <span class="priority-badge ${meta.className}">${meta.label}</span>
                            <span>优先级 ${Number(item.priorityScore) || 0}</span>
                        </div>
                    </div>
                    <label class="schedule-check" title="不需要严格按时间顺序；完成了就直接勾选">
                        <input type="checkbox" data-onchange="completePackage('${item.packageId}')">
                        <span>完成</span>
                    </label>
                `;
            } else {
                div.innerHTML = `<div class="time-box">${item.time}</div><div class="timeline-content"><strong>${escapeHtml(item.title)}</strong></div>`;
            }
            if (item.packageId || ['break','rest','free'].includes(item.type)) {
                const b=document.createElement('button'); b.className='btn-sm focus-launch'; b.textContent=item.packageId?'专注':'休息'; b.addEventListener('click',()=>window.launchSlot(item)); div.appendChild(b);
            }
            timelineEl.appendChild(div);
        });

        statsEl.style.display = 'block';
        const runText = [...best.runs.entries()]
            .map(([id, r]) => `${escapeHtml(mainMap.get(id)?.mainTitle || id)}:${r}段`)
            .join(' · ');
        const reasonText = options.reason ? ` · ${escapeHtml(options.reason)}` : '';
        statsEl.innerHTML = `
            <strong>优化结果</strong>　从 ${minToTime(dayStart)} 起${reasonText} · 成本 ${best.cost.toFixed(1)} · 主任务切换 ${best.switches} 次 · 主动分裂 ${best.extraRuns} 次 · 固定长休切割 ${best.hardSplits} 次 · 未完成 ${best.unfinishedMins} 分钟<br>
            <span style="color:#64748B;">Eisenhower 优先级已计入“首次启动延迟”和“未完成惩罚”。${runText ? ` ${runText}` : ''}</span>
        `;

        const unfinishedContainer = document.getElementById('unfinishedSection');
        const unfinishedList = document.getElementById('unfinishedList');
        unfinishedList.innerHTML = '';
        const unfinishedTasks = [];
        best.packages.forEach(pkg => {
            const rem = best.remaining.get(pkg.packageId) || 0;
            if (rem > 0) {
                unfinishedTasks.push({
                    packageId: pkg.packageId,
                    title: pkg.title ? `${pkg.mainTitle}：${pkg.title}` : pkg.mainTitle,
                    duration: rem,
                    quadrant: pkg.quadrant,
                    priorityScore: pkg.priorityScore
                });
            }
        });

        if (unfinishedTasks.length > 0) {
            unfinishedContainer.style.display = 'block';
            unfinishedTasks.sort((a, b) => b.priorityScore - a.priorityScore);
            unfinishedTasks.forEach(item => {
                const meta = EISENHOWER[item.quadrant] || EISENHOWER.q2;
                const div = document.createElement('div');
                div.className = 'timeline-item';
                div.style.borderLeftColor = '#EF4444';
                div.style.background = '#FEF2F2';
                div.innerHTML = `
                    <div class="time-box" style="color:#EF4444;">剩余 ${item.duration} 分钟</div>
                    <div class="timeline-content">
                        <strong>${escapeHtml(item.title)}</strong>
                        <div class="schedule-meta"><span class="priority-badge ${meta.className}">${meta.label}</span><span>优先级 ${item.priorityScore}</span></div>
                    </div>
                    <label class="schedule-check" title="即使未排进今天，也可以在实际完成后直接勾选">
                        <input type="checkbox" data-onchange="completePackage('${item.packageId}')">
                        <span>完成</span>
                    </label>
                `;
                unfinishedList.appendChild(div);
            });
        } else {
            unfinishedContainer.style.display = 'none';
        }

        renderCompleted();
    }

    initSettingsUI();
    render();
    renderCompleted();

const plannerHandlers={resetDefaults,saveSettings,toggleOptimizerSettings,addMainTask,generateSchedule,undoComplete,updateSubtask,moveSubtask,deleteSubtask,addSubtask,updateMainTask,toggleSubtasks,deleteMainTask,completePackage};
for(const event of ['click','change']) document.addEventListener(event,e=>{const el=e.target.closest('[data-on'+event+']');if(!el)return;const m=el.getAttribute('data-on'+event).match(/^([A-Za-z]+)\((.*)\)$/);if(!m||!Object.hasOwn(plannerHandlers,m[1]))return;const args=m[2]?m[2].split(/,\s*/).map(v=>v==='this.value'?el.value:/^'[^']*'$/.test(v)?v.slice(1,-1):Number(v)):[];plannerHandlers[m[1]](...args);});
