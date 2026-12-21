// =========================================================
// Main Mobile Controller: AM/PM Workout Split, Phase Music & Countdown Player,
// Embedded Visuals/Video, AI Nutrition, Foreground OAuth & Diagnostics
// =========================================================

const STORAGE_KEY = 'restart_fitness_pwa_v1';

const MOTIVATION_QUOTES = [
  '🔥 趁午后暖和干完这一练，每组都在离 75kg 更近一步！',
  '⚡ 今天的哑铃多推一组，明年的自己就多一分底气！',
  '💪 上午没空没关系，把下午核心主训稳稳拿下就是胜利！',
  '🎯 护好腰膝、守住热量缺口，春节前稳稳拿下阶段目标！',
  '🚀 专注当下这一组，节奏音乐一响，状态自然拉满！'
];

function formatDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function parseLocalDate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}
function escAttr(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
function formatMMSS(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function defaultState() {
  return {
    version: 2,
    theme: 'ember',
    themeMigratedV13: true,
    voiceEnabled: true,
    musicEnabled: true,
    musicVolume: 0.42,
    profileUpdatedAt: Date.now(),
    metaUpdatedAt: Date.now(),
    profile: {
      heightCm: 160,
      age: 29,
      sex: '男',
      startWeight: 80.0,
      targetWeight: 75.0,
      cnyDate: '2027-02-06',
      calorieTarget: 1800,
      proteinTarget: 120,
      waterTargetMl: 2750
    },
    settings: {
      googleClientId: '',
      googleClientSecret: '',
      geminiApiKey: '',
      geminiModel: 'gemini-4-hydrogen'
    },
    logs: {},
    groceryChecked: {},
    milestones: {},
    lastWeights: {}
  };
}

let state = (function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    const def = defaultState();
    const merged = Object.assign(def, parsed, {
      profile: Object.assign(def.profile, parsed.profile || {}),
      settings: Object.assign(def.settings, parsed.settings || {})
    });
    // Upgrade legacy plain-white v1.2 users once to high-energy dark athletic theme
    if (!parsed.themeMigratedV13) {
      merged.theme = 'ember';
      merged.themeMigratedV13 = true;
    }
    return merged;
  } catch (e) {
    return defaultState();
  }
})();

let selectedDate = formatDate(new Date());
let activeView = 'today';
let activeProgressSeg = 'trends';
let openMealKey = null;
let pendingPhotoMealKey = null;
let pendingAudioPhase = null;
let pendingVideoVisualId = null;

function persist(triggerCloud = true) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (triggerCloud) {
    GoogleDriveSync.schedulePush(() => state, (merged) => {
      const localSettings = state.settings;
      state = merged;
      state.settings = localSettings;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      renderCurrent();
    });
  }
}

function getOrCreateLog(ds) {
  if (!state.logs[ds]) {
    const dow = parseLocalDate(ds).getDay();
    const plan = WEEKLY_WORKOUTS[dow];
    const choices = WEEKLY_MEALS[dow];
    state.logs[ds] = {
      updatedAt: Date.now(),
      mode: 'normal',
      weight: null,
      waist: null,
      sleepHours: null,
      waterMl: 0,
      bodyStatus: '状态极佳',
      pelvicFloorSets: 0,
      morningSkipped: false,
      afternoonSkipped: false,
      morningCardio: { done: false, minutes: plan.morningMin },
      afternoonCardio: { done: false, minutes: plan.afternoonMin },
      exercises: Object.fromEntries(plan.exercises.map(ex => [ex.id, {
        done: false,
        weight: ex.defaultW === 0 ? 0 : (state.lastWeights[ex.id] ?? ex.defaultW)
      }])),
      meals: Object.fromEntries(Object.entries(choices).map(([k, idx]) => [k, {
        done: false,
        recipeIdx: idx,
        actual: '',
        actualKcal: null,
        actualProtein: null,
        aiSummary: '',
        aiTip: ''
      }])),
      extraCalories: 0,
      rules: { noSugarDrink: false, dinnerBefore19: false, oilControl: false, noLateSnack: false },
      mood: 4,
      notes: ''
    };
  }
  const log = state.logs[ds];
  if (typeof log.morningSkipped !== 'boolean') log.morningSkipped = false;
  if (typeof log.afternoonSkipped !== 'boolean') log.afternoonSkipped = false;
  return log;
}

function touchLog(log) {
  log.updatedAt = Date.now();
}

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(window._toastT);
  window._toastT = setTimeout(() => el.classList.remove('show'), 2800);
}

function setDiagBox(elId, text, statusClass = '') {
  const el = document.getElementById(elId);
  if (!el) return;
  el.style.display = text ? 'block' : 'none';
  el.className = 'diag-box' + (statusClass ? ' ' + statusClass : '');
  el.textContent = text || '';
}

function guessCardioVisualId(taskText) {
  return (taskText || '').includes('拳击') ? 'cardio_boxing' : 'cardio_walk';
}

// =========================================================
// Calculations (AM / PM Split Aware)
// =========================================================
function calcMeals(log) {
  let kcal = log.extraCalories || 0;
  let protein = 0;
  ['breakfast', 'lunch', 'snack', 'dinner'].forEach(k => {
    const m = log.meals[k];
    if (m && m.done) {
      const r = RECIPES[k][m.recipeIdx] || RECIPES[k][0];
      kcal += m.actualKcal != null ? m.actualKcal : r.kcal;
      protein += m.actualProtein != null ? m.actualProtein : r.protein;
    }
  });
  return { kcal, protein };
}

function calcWorkout(log, dow) {
  const plan = WEEKLY_WORKOUTS[dow];
  if (log.mode !== 'normal') {
    const d = (log.morningCardio.done || log.afternoonCardio.done) ? 1 : 0;
    return { done: d, total: 1, pct: d * 100, morningSkipped: false, afternoonSkipped: false };
  }

  let morningTotal = plan.morningMin > 0 ? 1 : 0;
  let morningDone = (morningTotal && log.morningCardio.done) ? 1 : 0;
  let afternoonTotal = plan.exercises.length + (plan.afternoonMin > 0 ? 1 : 0);
  let afternoonDone = 0;
  plan.exercises.forEach(ex => { if (log.exercises[ex.id]?.done) afternoonDone++; });
  if (plan.afternoonMin > 0 && log.afternoonCardio.done) afternoonDone++;

  const activeTotal = (log.morningSkipped ? 0 : morningTotal) + (log.afternoonSkipped ? 0 : afternoonTotal);
  const activeDone = (log.morningSkipped ? 0 : morningDone) + (log.afternoonSkipped ? 0 : afternoonDone);

  return {
    done: activeDone,
    total: activeTotal,
    pct: activeTotal ? Math.round((activeDone / activeTotal) * 100) : (morningTotal + afternoonTotal > 0 ? 100 : 0),
    hasMorningPlan: morningTotal > 0,
    hasAfternoonPlan: afternoonTotal > 0,
    morningDone,
    morningTotal,
    afternoonDone,
    afternoonTotal,
    morningSkipped: !!log.morningSkipped,
    afternoonSkipped: !!log.afternoonSkipped
  };
}

function getLatestWeight() {
  const dates = Object.keys(state.logs).sort();
  for (let i = dates.length - 1; i >= 0; i--) {
    const w = state.logs[dates[i]].weight;
    if (w !== null && w !== undefined && !isNaN(w)) return w;
  }
  return state.profile.startWeight;
}

// =========================================================
// Navigation & Header
// =========================================================
function renderHeader() {
  const d = parseLocalDate(selectedDate);
  const dow = d.getDay();
  const isToday = selectedDate === formatDate(new Date());
  document.getElementById('hdrDateText').textContent = `${d.getMonth() + 1}月${d.getDate()}日 ${DOW_NAMES[dow]}${isToday ? ' · 今天' : ''}`;
  document.getElementById('hiddenDatePicker').value = selectedDate;
}

function switchView(viewName) {
  activeView = viewName;
  document.querySelectorAll('.nav-tab').forEach(b => b.classList.toggle('active', b.dataset.view === viewName));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${viewName}`));
  renderCurrent();
  document.querySelector('.main-scroll').scrollTop = 0;
}

function switchProgressSeg(seg) {
  activeProgressSeg = seg;
  document.querySelectorAll('.seg-btn[data-seg]').forEach(b => b.classList.toggle('active', b.dataset.seg === seg));
  document.querySelectorAll('.seg-panel').forEach(p => p.style.display = p.id === `seg-${seg}` ? 'block' : 'none');
}

function selectDate(ds) { if (!ds) return; selectedDate = ds; renderCurrent(); }
function shiftDate(delta) {
  const d = parseLocalDate(selectedDate);
  d.setDate(d.getDate() + delta);
  selectedDate = formatDate(d);
  renderCurrent();
}

function renderCurrent() {
  renderHeader();
  if (activeView === 'today') renderToday();
  if (activeView === 'diet') renderDiet();
  if (activeView === 'workout') renderWorkoutView();
  if (activeView === 'progress') renderProgress();
  if (activeView === 'settings') renderSettings();
}

// =========================================================
// View 1: Today
// =========================================================
function renderToday() {
  const log = getOrCreateLog(selectedDate);
  const d = parseLocalDate(selectedDate);
  const dow = d.getDay();
  const plan = WEEKLY_WORKOUTS[dow];

  // Week Strip
  const mondayOffset = dow === 0 ? -6 : 1 - dow;
  const mon = new Date(d);
  mon.setDate(d.getDate() + mondayOffset);
  let stripHtml = '';
  for (let i = 0; i < 7; i++) {
    const cur = new Date(mon);
    cur.setDate(mon.getDate() + i);
    const ds = formatDate(cur);
    const l = state.logs[ds];
    let dot = '';
    if (l) {
      const wp = calcWorkout(l, cur.getDay());
      const md = Object.values(l.meals).filter(m => m.done).length;
      if ((wp.total === 0 || wp.pct >= 80) && md >= 3) dot = 'full';
      else if (wp.done > 0 || md > 0 || l.weight !== null || (l.pelvicFloorSets || 0) > 0) dot = 'part';
    }
    stripHtml += `<div class="w-cell ${ds === selectedDate ? 'selected' : ''}" onclick="selectDate('${ds}')">
      <div class="w-dow">${DOW_NAMES[cur.getDay()]}</div>
      <div class="w-num">${cur.getDate()}</div>
      <div class="w-dot ${dot}"></div>
    </div>`;
  }
  document.getElementById('weekStrip').innerHTML = stripHtml;

  const noticeEl = document.getElementById('modeNoticeArea');
  noticeEl.innerHTML = MODE_NOTICES[log.mode] ? `<div class="notice-bar">${MODE_NOTICES[log.mode]}</div>` : '';

  // Hero Card
  const latestW = getLatestWeight();
  const { targetWeight, calorieTarget, proteinTarget, cnyDate } = state.profile;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((parseLocalDate(cnyDate) - today) / 86400000);
  const mt = calcMeals(log);
  const wp = calcWorkout(log, dow);

  document.getElementById('heroPlanKicker').textContent = `今日计划 · ${plan.short}${log.mode !== 'normal' ? '（特殊模式）' : ''}`;
  document.getElementById('heroWeightText').textContent = `${latestW.toFixed(1)} kg`;
  document.getElementById('heroCnyCountdown').textContent = diffDays > 0 ? `距春节 ${diffDays} 天` : '春节快乐';
  document.getElementById('heroTargetDelta').textContent = `年前目标 ${targetWeight} kg`;
  document.getElementById('heroMotivationQuote').textContent = MOTIVATION_QUOTES[d.getDate() % MOTIVATION_QUOTES.length];
  document.getElementById('heroCalVal').textContent = `${mt.kcal} / ${calorieTarget}`;
  document.getElementById('heroProVal').textContent = `${mt.protein} / ${proteinTarget}g`;
  document.getElementById('heroWoVal').textContent = (wp.hasMorningPlan || wp.hasAfternoonPlan || log.mode !== 'normal')
    ? `${wp.pct}%${wp.morningSkipped ? ' (上午休)' : ''}`
    : '休息日';

  const aftBtn = document.getElementById('heroStartAfternoonBtn');
  const morBtn = document.getElementById('heroStartMorningBtn');
  if (!wp.hasAfternoonPlan && !wp.hasMorningPlan && log.mode === 'normal') {
    aftBtn.textContent = '🛒 今日全休 · 查看超市备餐';
    aftBtn.onclick = () => { switchView('progress'); switchProgressSeg('grocery'); };
    morBtn.style.display = 'none';
  } else {
    aftBtn.style.display = 'flex';
    aftBtn.textContent = wp.afternoonSkipped
      ? '下午已跳过 · 点此恢复'
      : (wp.afternoonTotal > 0 && wp.afternoonDone >= wp.afternoonTotal ? '✓ 下午主训完成 · 复练' : '🔥 下午主训（音乐＋语音）');
    aftBtn.onclick = () => {
      if (wp.afternoonSkipped) { toggleSessionSkip('afternoon'); return; }
      startGuidedWorkout('afternoon');
    };

    if (wp.hasMorningPlan && log.mode === 'normal') {
      morBtn.style.display = 'flex';
      morBtn.textContent = wp.morningSkipped ? '上午已跳' : (wp.morningDone ? '✓ 上午完成' : '☀️ 上午有氧');
      morBtn.onclick = () => {
        if (wp.morningSkipped) { switchView('workout'); return; }
        startGuidedWorkout('morning');
      };
    } else {
      morBtn.style.display = 'none';
    }
  }

  // Body & Water
  document.getElementById('modeSelect').value = log.mode;
  document.getElementById('inWeight').value = log.weight !== null ? log.weight : '';
  document.getElementById('inWaist').value = log.waist !== null ? log.waist : '';
  document.getElementById('inSleep').value = log.sleepHours !== null ? log.sleepHours : '';
  document.getElementById('inBodyStatus').value = log.bodyStatus || '状态极佳';

  const water = log.waterMl || 0;
  const wt = state.profile.waterTargetMl;
  document.getElementById('waterLabel').textContent = `${water} / ${wt} ml`;
  document.getElementById('waterBar').style.width = `${Math.min(100, Math.round((water / wt) * 100))}%`;

  // Rules
  document.getElementById('rulesGrid').innerHTML = IRON_RULES.map(r => {
    const on = !!log.rules[r.key];
    return `<div class="rule-chip ${on ? 'checked' : ''}" onclick="toggleRule('${r.key}')">
      <span>${on ? '✓' : '○'}</span><span>${r.label}</span>
    </div>`;
  }).join('');

  document.getElementById('inMood').value = log.mood || 4;
  document.getElementById('inNotes').value = log.notes || '';
}

// =========================================================
// View 2: Diet (AI Nutrition & Air Fryer)
// =========================================================
function renderDiet() {
  const log = getOrCreateLog(selectedDate);
  const { kcal, protein } = calcMeals(log);
  const { calorieTarget, proteinTarget } = state.profile;

  document.getElementById('dietRatioText').textContent = `${kcal} / ${calorieTarget} kcal · 蛋白 ${protein} / ${proteinTarget}g`;
  document.getElementById('dietBar').style.width = `${Math.min(100, Math.round((kcal / calorieTarget) * 100))}%`;
  document.getElementById('inExtraCal').value = log.extraCalories || '';

  const defs = [
    { key: 'breakfast', label: '早餐 · 08:00' },
    { key: 'lunch', label: '午餐 · 12:00' },
    { key: 'snack', label: '加餐 · 练前/练后' },
    { key: 'dinner', label: '晚餐 · 19:00 前' }
  ];

  document.getElementById('mealCardsContainer').innerHTML = defs.map(def => {
    const m = log.meals[def.key];
    const list = RECIPES[def.key];
    const r = list[m.recipeIdx] || list[0];
    const showKcal = m.actualKcal != null ? m.actualKcal : r.kcal;
    const showPro = m.actualProtein != null ? m.actualProtein : r.protein;
    const opts = list.map((it, idx) => `<option value="${idx}" ${idx === m.recipeIdx ? 'selected' : ''}>${it.name}（${it.kcal} kcal）</option>`).join('');

    return `<div class="meal-card ${m.done ? 'is-done' : ''}">
      <div class="meal-header">
        <label class="meal-check-label">
          <input type="checkbox" ${m.done ? 'checked' : ''} onchange="updateMeal('${def.key}', 'done', this.checked)" />
          <span>${def.label}</span>
        </label>
        <span class="meal-macro-tag">${showKcal} kcal · ${showPro}g蛋白</span>
      </div>
      <div class="meal-plan-name">推荐：${r.name}</div>

      <div class="meal-ai-row">
        <input type="text" id="mealInput-${def.key}" value="${escAttr(m.actual)}" placeholder="填实际吃的，点右侧 AI 自动算热量" oninput="updateMealActualOnly('${def.key}', this.value)" />
        <button class="btn btn-sm" title="拍餐食照让 AI 算热量" onclick="triggerMealPhoto('${def.key}')">📷</button>
        <button class="btn btn-sm btn-primary" id="aiBtn-${def.key}" onclick="runMealAI('${def.key}')">✨ AI算</button>
      </div>

      ${(m.aiSummary || m.aiTip) ? `
        <div class="ai-feedback">
          ${m.aiSummary ? `<div><strong>AI 营养拆解：</strong>${escAttr(m.aiSummary)}</div>` : ''}
          ${m.aiTip ? `<div style="margin-top:2px; color:var(--volt);">建议：${escAttr(m.aiTip)}</div>` : ''}
        </div>` : ''}

      <details class="clean-details" ${openMealKey === def.key ? 'open' : ''} ontoggle="if(this.open){openMealKey='${def.key}'}else if(openMealKey==='${def.key}'){openMealKey=null}">
        <summary>查看空气炸锅做法 / 换菜 / 手动改数值</summary>
        <div class="detail-panel">
          <div style="margin-bottom:8px;">
            <select onchange="updateMeal('${def.key}', 'recipeIdx', Number(this.value))" style="font-size:12.5px; padding:6px 8px;">${opts}</select>
          </div>
          <div><strong>食材：</strong>${r.ingredients}</div>
          <div style="margin-top:4px;"><strong>做法：</strong>${r.how}</div>
          <div class="grid-2" style="margin-top:10px; padding-top:8px; border-top:1px solid var(--border);">
            <div class="field"><label>手动覆写热量 (kcal)</label><input type="number" placeholder="${r.kcal}" value="${m.actualKcal ?? ''}" onchange="updateMeal('${def.key}', 'actualKcal', this.value===''?null:Number(this.value))" /></div>
            <div class="field"><label>手动覆写蛋白 (g)</label><input type="number" placeholder="${r.protein}" value="${m.actualProtein ?? ''}" onchange="updateMeal('${def.key}', 'actualProtein', this.value===''?null:Number(this.value))" /></div>
          </div>
        </div>
      </details>
    </div>`;
  }).join('');
}

async function runMealAI(mealKey, imageBase64 = null, mimeType = null) {
  const log = getOrCreateLog(selectedDate);
  const m = log.meals[mealKey];
  const r = RECIPES[mealKey][m.recipeIdx] || RECIPES[mealKey][0];
  const text = (m.actual || '').trim() || (imageBase64 ? '' : `${r.name}（${r.ingredients}）`);

  const btn = document.getElementById(`aiBtn-${mealKey}`);
  const oldLabel = btn ? btn.textContent : '✨ AI算';
  if (btn) { btn.disabled = true; btn.textContent = '计算中...'; }

  try {
    const mealNames = { breakfast: '早餐', lunch: '午餐', snack: '加餐', dinner: '晚餐' };
    const result = await GeminiService.estimateMealNutrition({
      mealLabel: mealNames[mealKey],
      text,
      imageBase64,
      mimeType,
      settings: state.settings
    });
    m.actualKcal = result.kcal;
    m.actualProtein = result.protein;
    m.aiSummary = result.summary;
    m.aiTip = result.tip;
    if (!m.actual && imageBase64 && result.summary) m.actual = result.summary;
    m.done = true;
    touchLog(log);
    persist(true);
    renderDiet();
    showToast(`✓ 已更新：${result.kcal} kcal / ${result.protein}g 蛋白`);
  } catch (err) {
    showToast(err.message || 'AI 计算失败');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = oldLabel; }
  }
}

function triggerMealPhoto(mealKey) {
  pendingPhotoMealKey = mealKey;
  document.getElementById('mealPhotoInput').click();
}

function handleMealPhotoSelected(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file || !pendingPhotoMealKey) return;
  const mealKey = pendingPhotoMealKey;

  const img = new Image();
  const reader = new FileReader();
  reader.onload = () => {
    img.onload = () => {
      const maxDim = 960;
      let w = img.width, h = img.height;
      if (w > maxDim || h > maxDim) {
        const ratio = Math.min(maxDim / w, maxDim / h);
        w = Math.round(w * ratio);
        h = Math.round(h * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      const base64 = dataUrl.split(',')[1];
      runMealAI(mealKey, base64, 'image/jpeg');
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

// =========================================================
// View 3: Workout Checklist (Explicit Morning / Afternoon Split + Visual Guides)
// =========================================================
function toggleSessionSkip(session) {
  const log = getOrCreateLog(selectedDate);
  if (session === 'morning') {
    log.morningSkipped = !log.morningSkipped;
    showToast(log.morningSkipped ? '已标记跳过今日上午场（上班日安心专注下午）' : '已恢复今日上午场计划');
  } else {
    log.afternoonSkipped = !log.afternoonSkipped;
    showToast(log.afternoonSkipped ? '已标记跳过今日下午场，好好休息' : '已恢复今日下午场计划');
  }
  touchLog(log);
  persist(true);
  renderCurrent();
}

function renderWorkoutView() {
  const log = getOrCreateLog(selectedDate);
  const dow = parseLocalDate(selectedDate).getDay();
  const plan = WEEKLY_WORKOUTS[dow];
  const special = log.mode !== 'normal';

  document.getElementById('woViewTitle').textContent = plan.title;
  document.getElementById('woViewDesc').textContent = special
    ? MODE_NOTICES[log.mode]
    : (plan.exercises.length || plan.morningMin || plan.afternoonMin
      ? '上午与下午完全拆分，上班日可一键跳过上午，趁下午暖和做完核心主训，避开寒冷夜晚。'
      : '今日为完整休息日，专注吃够蛋白与超市备餐。');

  document.getElementById('kegelSetsSelect').value = String(log.pelvicFloorSets || 0);

  const area = document.getElementById('workoutSessionsArea');
  if (special) {
    area.innerHTML = `<div class="session-card afternoon-card">
      <div class="card-head">
        <span class="card-title">特殊恢复模式</span>
        <button class="btn btn-sm btn-primary" onclick="startGuidedWorkout('all')">▶ 温和散步计时</button>
      </div>
      <label class="list-row ${log.morningCardio.done ? 'is-done' : ''}" style="cursor:pointer; border:none; padding:4px 0;">
        <input type="checkbox" ${log.morningCardio.done ? 'checked' : ''} onchange="updateCardio('morningCardio', this.checked)" />
        <div class="row-body"><div class="row-title">遵医嘱或按体感轻松散步 15–20 分钟</div></div>
      </label>
    </div>`;
    return;
  }

  let html = '';

  // ---- SESSION 1: MORNING CARDIO (OPTIONAL / SKIPPABLE) ----
  if (plan.morningMin > 0) {
    const mVisId = guessCardioVisualId(plan.morningTask);
    const badge = log.morningSkipped
      ? '<span class="session-badge badge-skip">今天不练 · 已跳过</span>'
      : (log.morningCardio.done ? '<span class="session-badge badge-done">✓ 已完成</span>' : '<span class="session-badge badge-morning">☀️ 上午场 · 可选</span>');

    html += `<div class="session-card morning-card ${log.morningSkipped ? 'is-skipped' : ''}">
      <div class="card-head">
        <div>
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <span class="card-title">☀️ 上午场（上班日可跳过）</span>
            ${badge}
          </div>
          <div class="row-meta">建议 08:30–10:30 · 离职前上班没空可直接点右侧跳过</div>
        </div>
      </div>

      <div style="display:flex; gap:8px; margin-bottom:10px;">
        <button class="btn btn-sm btn-volt" style="flex:1;" ${log.morningSkipped ? 'disabled style="flex:1;opacity:0.45;"' : ''} onclick="startGuidedWorkout('morning')">▶ 开始上午带练（音乐＋倒数）</button>
        <button class="btn btn-sm" onclick="toggleSessionSkip('morning')">${log.morningSkipped ? '↩ 恢复上午' : '⏭ 今天不练'}</button>
      </div>

      ${log.morningSkipped ? '<div class="row-meta">已跳过今日上午有氧，不会扣减今日训练完成率。</div>' : `
        <div class="list-group">
          <div class="list-row ${log.morningCardio.done ? 'is-done' : ''}" style="border-bottom:none; padding-bottom:4px;">
            <input type="checkbox" ${log.morningCardio.done ? 'checked' : ''} onchange="updateCardio('morningCardio', this.checked)" />
            <div class="row-body">
              <div class="row-top">
                <span class="row-title">${plan.morningTask}（${plan.morningMin} 分钟）</span>
                <a href="${biliSearchUrl(plan.morningVideo)}" target="_blank" rel="noopener" style="font-size:12px; color:var(--cyan); text-decoration:none; font-weight:700;">B站 ↗</a>
              </div>
              <div class="row-meta">${plan.morningTip}</div>
              <details class="clean-details" ontoggle="if(this.open) hydrateVisualSlot('vis-morning-${mVisId}', '${mVisId}')">
                <summary>▸ 展开内嵌动作动画 / 绑定本地视频</summary>
                <div class="detail-panel" style="margin-top:6px;">
                  <div class="visual-stage" id="vis-morning-${mVisId}"></div>
                  <div style="display:flex; gap:8px;">
                    <button class="btn btn-sm" onclick="triggerCustomVideo('${mVisId}')">📹 绑定本地参考视频 (.mp4)</button>
                    <button class="btn btn-sm" onclick="clearCustomVideo('${mVisId}')">恢复动画</button>
                  </div>
                </div>
              </details>
            </div>
          </div>
        </div>
      `}
    </div>`;
  }

  // ---- SESSION 2: AFTERNOON MAIN STRENGTH + FINISHER ----
  if (plan.exercises.length > 0 || plan.afternoonMin > 0) {
    const aftBadge = log.afternoonSkipped
      ? '<span class="session-badge badge-skip">今天不练 · 已跳过</span>'
      : '<span class="session-badge badge-afternoon">🔥 下午主训 · 避开冷夜</span>';

    html += `<div class="session-card afternoon-card ${log.afternoonSkipped ? 'is-skipped' : ''}">
      <div class="card-head">
        <div>
          <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <span class="card-title">🔥 下午场（核心力量＋燃脂收尾）</span>
            ${aftBadge}
          </div>
          <div class="row-meta">建议 14:30–17:30（一天最暖和时段，练完洗个热水澡吃晚饭）</div>
        </div>
      </div>

      <div style="display:flex; gap:8px; margin-bottom:10px;">
        <button class="btn btn-primary" style="flex:1;" ${log.afternoonSkipped ? 'disabled style="flex:1;opacity:0.45;"' : ''} onclick="startGuidedWorkout('afternoon')">🔥 开始下午主训（动感音乐＋倒数）</button>
        <button class="btn btn-sm" onclick="toggleSessionSkip('afternoon')">${log.afternoonSkipped ? '↩ 恢复下午' : '⏭ 跳过下午'}</button>
      </div>`;

    if (log.afternoonSkipped) {
      html += '<div class="row-meta">已标记今日下午休息，明早继续稳步推进。</div>';
    } else {
      html += '<div class="list-group">';
      plan.exercises.forEach(ex => {
        const entry = log.exercises[ex.id] || { done: false, weight: ex.defaultW };
        const vUrl = biliSearchUrl(EXERCISE_VIDEO_KEYWORDS[ex.id] || (ex.name + ' 标准动作 教学'));
        html += `<div class="list-row ${entry.done ? 'is-done' : ''}">
          <input type="checkbox" ${entry.done ? 'checked' : ''} onchange="updateExercise('${ex.id}', 'done', this.checked)" />
          <div class="row-body">
            <div class="row-top">
              <span class="row-title">${ex.name}</span>
              <a href="${vUrl}" target="_blank" rel="noopener" style="font-size:12px; color:var(--accent); text-decoration:none; font-weight:700;">B站教学 ↗</a>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:4px; gap:8px;">
              <span class="row-meta" style="margin:0;">${ex.sets}</span>
              ${ex.defaultW > 0
                ? `<span style="display:inline-flex; align-items:center; gap:4px; font-size:12px; font-weight:700;"><input type="number" step="0.5" style="width:60px; padding:3px 6px; text-align:center;" value="${entry.weight}" onchange="updateExercise('${ex.id}', 'weight', parseFloat(this.value)||0)" /> kg/只</span>`
                : `<span class="row-meta" style="margin:0;">徒手 / 护腰</span>`}
            </div>
            <details class="clean-details" ontoggle="if(this.open) hydrateVisualSlot('vis-ex-${ex.id}', '${ex.id}')">
              <summary>▸ 动作动画演示 / 护腰要点 / 嵌入本地视频</summary>
              <div class="detail-panel" style="margin-top:6px;">
                <div class="visual-stage" id="vis-ex-${ex.id}"></div>
                <div style="margin-bottom:8px;"><strong>护腰要点：</strong>${ex.tip}</div>
                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                  <button class="btn btn-sm" onclick="triggerCustomVideo('${ex.id}')">📹 绑定本地参考视频 (.mp4)</button>
                  <button class="btn btn-sm" onclick="clearCustomVideo('${ex.id}')">恢复矢量动画</button>
                </div>
              </div>
            </details>
          </div>
        </div>`;
      });

      if (plan.afternoonMin > 0) {
        const aVisId = guessCardioVisualId(plan.afternoonTask);
        html += `<div class="list-row ${log.afternoonCardio.done ? 'is-done' : ''}" style="border-bottom:none; padding-bottom:4px;">
          <input type="checkbox" ${log.afternoonCardio.done ? 'checked' : ''} onchange="updateCardio('afternoonCardio', this.checked)" />
          <div class="row-body">
            <div class="row-top">
              <span class="row-title">收尾燃脂：${plan.afternoonTask}（${plan.afternoonMin} 分钟）</span>
              <a href="${biliSearchUrl(plan.afternoonVideo)}" target="_blank" rel="noopener" style="font-size:12px; color:var(--accent); text-decoration:none; font-weight:700;">B站 ↗</a>
            </div>
            <div class="row-meta">力量练完接着做低冲击有氧，燃脂效率翻倍。</div>
            <details class="clean-details" ontoggle="if(this.open) hydrateVisualSlot('vis-aft-${aVisId}', '${aVisId}')">
              <summary>▸ 展开收尾动作动画 / 绑定本地视频</summary>
              <div class="detail-panel" style="margin-top:6px;">
                <div class="visual-stage" id="vis-aft-${aVisId}"></div>
                <div style="display:flex; gap:8px;">
                  <button class="btn btn-sm" onclick="triggerCustomVideo('${aVisId}')">📹 绑定本地视频</button>
                  <button class="btn btn-sm" onclick="clearCustomVideo('${aVisId}')">恢复动画</button>
                </div>
              </div>
            </details>
          </div>
        </div>`;
      }
      html += '</div>';
    }
    html += '</div>';
  }

  if (!html) {
    html = `<div class="card"><div class="row-meta" style="text-align:center; padding:16px 0;">周日完整休息日：不用打卡力量，去超市买齐下周平价鸡胸/红薯/蔬菜即可！</div></div>`;
  }
  area.innerHTML = html;
}

function hydrateVisualSlot(domId, visualId) {
  const el = document.getElementById(domId);
  if (el && window.ExerciseVisuals) {
    ExerciseVisuals.renderInto(el, visualId);
  }
}

function triggerCustomVideo(visualId) {
  pendingVideoVisualId = visualId;
  document.getElementById('customVideoInput').click();
}

async function handleCustomVideoSelected(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file || !pendingVideoVisualId) return;
  try {
    await MediaStore.save('video_' + pendingVideoVisualId, file, file.name);
    showToast(`✓ 已将该视频离线嵌入动作（${file.name}）`);
    if (document.getElementById('playerOverlay').classList.contains('open')) {
      const st = player.steps[player.idx];
      if (st && st.visualId === pendingVideoVisualId) {
        ExerciseVisuals.renderInto(document.getElementById('playerVisualBox'), st.visualId);
      }
    }
    renderWorkoutView();
  } catch (err) {
    showToast('保存本地视频失败：' + (err.message || err));
  }
}

async function clearCustomVideo(visualId) {
  await MediaStore.remove('video_' + visualId);
  showToast('已恢复内置矢量动作动画');
  if (document.getElementById('playerOverlay').classList.contains('open')) {
    const st = player.steps[player.idx];
    if (st && st.visualId === visualId) {
      ExerciseVisuals.renderInto(document.getElementById('playerVisualBox'), st.visualId);
    }
  }
  renderWorkoutView();
}

// =========================================================
// FULL-SCREEN GUIDED WORKOUT PLAYER (PHASE MUSIC + COUNTDOWN ALERTS + VISUALS)
// =========================================================
let player = {
  mode: 'workout', // 'workout' | 'kegel'
  scope: 'afternoon',
  steps: [],
  idx: 0,
  currentSet: 1,
  phase: 'work', // 'work' | 'rest'
  secLeft: 0,
  totalSec: 0,
  endAt: 0,
  lastAnnouncedSec: -1,
  running: false,
  timerId: null
};

function startGuidedWorkout(scope = 'afternoon') {
  VoiceCoach.unlock();
  const log = getOrCreateLog(selectedDate);
  const dow = parseLocalDate(selectedDate).getDay();
  const plan = WEEKLY_WORKOUTS[dow];

  const steps = [];
  if (log.mode !== 'normal') {
    steps.push({
      kind: 'cardio',
      sessionLabel: '恢复场',
      musicPhase: 'warmup',
      visualId: 'cardio_walk',
      cardioKey: 'morningCardio',
      title: '温和散步恢复',
      subtitle: '特殊模式 · 计划 20 分钟',
      durationSec: 20 * 60,
      tip: MODE_NOTICES[log.mode],
      videoUrl: ''
    });
  } else {
    const wantMorning = (scope === 'morning' || scope === 'all') && plan.morningMin > 0 && !log.morningSkipped;
    const wantAfternoon = (scope === 'afternoon' || scope === 'all') && !log.afternoonSkipped;

    if (wantMorning) {
      steps.push({
        kind: 'cardio',
        sessionLabel: '上午场',
        musicPhase: 'cardio',
        visualId: guessCardioVisualId(plan.morningTask),
        cardioKey: 'morningCardio',
        title: plan.morningTask,
        subtitle: `上午有氧 · 计划 ${plan.morningMin} 分钟`,
        durationSec: plan.morningMin * 60,
        tip: plan.morningTip,
        videoUrl: biliSearchUrl(plan.morningVideo)
      });
    }

    if (wantAfternoon) {
      if (plan.exercises.length > 0) {
        // Add a quick 2-minute guided warmup before strength
        steps.push({
          kind: 'warmup',
          sessionLabel: '下午场 · 激活',
          musicPhase: 'warmup',
          visualId: 'cardio_walk',
          title: '2 分钟关节动态热身',
          subtitle: '绕肩＋原地高抬膝摆臂，把体温拉起来！',
          durationSec: 120,
          tip: '长沙冬天冷，先热身 2 分钟让肩肘和膝关节分泌润滑液，再抓哑铃更安全。',
          videoUrl: ''
        });
      }
      plan.exercises.forEach(ex => {
        const entry = log.exercises[ex.id] || { done: false, weight: ex.defaultW };
        steps.push({
          kind: 'strength',
          sessionLabel: '下午场',
          musicPhase: 'strength',
          visualId: ex.id,
          exId: ex.id,
          title: ex.name,
          subtitle: `目标：${ex.sets}`,
          totalSets: ex.totalSets || 3,
          restSec: ex.restSec || 60,
          timedSec: ex.timedSec || 0,
          defaultW: ex.defaultW,
          weight: entry.weight,
          tip: ex.tip,
          videoUrl: biliSearchUrl(EXERCISE_VIDEO_KEYWORDS[ex.id] || (ex.name + ' 标准动作 教学'))
        });
      });
      if (plan.afternoonMin > 0) {
        steps.push({
          kind: 'cardio',
          sessionLabel: '下午场 · 收尾',
          musicPhase: 'cardio',
          visualId: guessCardioVisualId(plan.afternoonTask),
          cardioKey: 'afternoonCardio',
          title: plan.afternoonTask,
          subtitle: `收尾燃脂 · 计划 ${plan.afternoonMin} 分钟`,
          durationSec: plan.afternoonMin * 60,
          tip: '高燃节拍已开启！保持顺畅呼吸，练完及时补水 300ml。',
          videoUrl: biliSearchUrl(plan.afternoonVideo)
        });
      }
    }
  }

  if (!steps.length) {
    showToast(scope === 'morning' ? '今天上午无计划或已跳过' : '今天下午无训练计划（或已跳过）');
    return;
  }

  let startIdx = steps.findIndex(st => {
    if (st.kind === 'warmup') return true;
    if (st.kind === 'cardio') return !log[st.cardioKey]?.done;
    return !log.exercises[st.exId]?.done;
  });
  if (startIdx < 0) startIdx = 0;

  player = { mode: 'workout', scope, steps, idx: startIdx, currentSet: 1, phase: 'work', secLeft: 0, totalSec: 0, endAt: 0, lastAnnouncedSec: -1, running: false, timerId: null };
  document.body.style.overflow = 'hidden';
  document.getElementById('playerOverlay').classList.add('open');
  VoiceCoach.acquireWakeLock();
  loadPlayerStep(true);
}

function startKegelPlayer() {
  VoiceCoach.unlock();
  WorkoutMusic.stop();
  const steps = [
    { kind: 'kegel', visualId: 'kegel', title: '准备：腹式呼吸与放松', subtitle: '仰卧屈膝或坐姿靠背，自然呼吸', durationSec: 30, voiceStart: '准备开始盆底肌训练，先做 30 秒腹式呼吸，放松腹部、臀部和大腿。', tip: '想象轻轻收住尿意和排气感，不要夹臀、不要憋气。' }
  ];
  for (let i = 1; i <= 8; i++) {
    steps.push({ kind: 'kegel', visualId: 'kegel', title: `慢速凯格尔 · 第 ${i}/8 次`, subtitle: '轻柔向上收紧（保持呼吸）', durationSec: 3, voiceStart: `慢速第 ${i} 次，轻柔收紧，3、2、1`, tip: '只收会阴与盆底，不要抬屁股或收肚子憋气。' });
    steps.push({ kind: 'kegel', visualId: 'kegel', isRelax: true, title: `彻底放松 · 第 ${i}/8 次`, subtitle: '完全松开盆底肌', durationSec: 6, voiceStart: '彻底放松，6秒', tip: '感受盆底完全沉下来、彻底松开，放松和收缩一样重要。' });
  }
  for (let i = 1; i <= 5; i++) {
    steps.push({ kind: 'kegel', visualId: 'kegel', title: `快速凯格尔 · 第 ${i}/5 次`, subtitle: '轻快收紧 1 秒', durationSec: 1, voiceStart: `快速第 ${i} 次，收紧`, tip: '短促轻快收缩，马上放松。' });
    steps.push({ kind: 'kegel', visualId: 'kegel', isRelax: true, title: `快速放松 · 第 ${i}/5 次`, subtitle: '松开 3 秒', durationSec: 3, voiceStart: '放松', tip: '保持自然呼吸。' });
  }
  steps.push({ kind: 'kegel', visualId: 'kegel', isRelax: true, title: '练后充分放松', subtitle: '自然腹式呼吸 30 秒', durationSec: 30, voiceStart: '所有收缩已完成，最后做 30 秒自然呼吸彻底放松。', tip: '不要主动向下用力，完成后可起身走动。' });

  player = { mode: 'kegel', scope: 'kegel', steps, idx: 0, currentSet: 1, phase: 'work', secLeft: 30, totalSec: 30, endAt: 0, lastAnnouncedSec: -1, running: false, timerId: null };
  document.body.style.overflow = 'hidden';
  document.getElementById('playerOverlay').classList.add('open');
  VoiceCoach.acquireWakeLock();
  loadPlayerStep(true);
  togglePlayerTimer();
}

function updatePlayerMusicUI(phase) {
  const btn = document.getElementById('playerMusicBtn');
  if (btn) btn.textContent = WorkoutMusic.enabled ? '🎵 开' : '🔇 音乐关';
  const lbl = document.getElementById('playerMusicPhaseLabel');
  if (lbl) {
    if (player.mode === 'kegel') {
      lbl.textContent = '🧘 盆底肌专注模式（静音背景）';
    } else if (!WorkoutMusic.enabled) {
      lbl.textContent = '🔇 动感音乐已静音（点右上角开启）';
    } else {
      lbl.textContent = '🎵 ' + WorkoutMusic.getPhaseLabel();
    }
  }
}

function loadPlayerStep(announce = true) {
  clearInterval(player.timerId);
  player.running = false;
  const st = player.steps[player.idx];
  const ring = document.getElementById('playerRing');
  ring.classList.remove('resting', 'ending');

  document.getElementById('playerHeaderProgress').textContent = `步骤 ${player.idx + 1} / ${player.steps.length}`;
  document.getElementById('playerVoiceBtn').textContent = VoiceCoach.enabled ? '🔊 开' : '🔇 静';
  document.getElementById('playerTitle').textContent = st.title;
  document.getElementById('playerSubtitle').textContent = st.subtitle;
  document.getElementById('playerTipText').textContent = st.tip || '';

  // Hydrate embedded form animation or user's attached local MP4 video
  const visBox = document.getElementById('playerVisualBox');
  if (visBox && window.ExerciseVisuals) {
    ExerciseVisuals.renderInto(visBox, st.visualId || 'cardio_walk');
  }

  let vidRowHtml = '';
  if (st.videoUrl) {
    vidRowHtml += `<a href="${st.videoUrl}" target="_blank" rel="noopener" style="color:var(--accent); font-weight:800; text-decoration:none; font-size:12.5px;">B站真人示范 ↗</a>`;
  }
  if (st.visualId && st.kind !== 'kegel') {
    vidRowHtml += `<button class="btn btn-sm" style="min-height:26px; padding:2px 8px; font-size:11.5px;" onclick="triggerCustomVideo('${st.visualId}')">📹 替换本地视频</button>`;
  }
  document.getElementById('playerVideoRow').innerHTML = vidRowHtml;

  const weightBox = document.getElementById('playerWeightBox');
  const pBtn = document.getElementById('playerPrimaryBtn');
  const sBtn = document.getElementById('playerSecondaryBtn');

  if (st.kind === 'kegel') {
    WorkoutMusic.stop();
    weightBox.style.display = 'none';
    player.phase = st.isRelax ? 'rest' : 'work';
    player.secLeft = st.durationSec;
    player.totalSec = st.durationSec;
    ring.classList.toggle('resting', !!st.isRelax);
    document.getElementById('playerKicker').textContent = '男性盆底肌语音跟练';
    document.getElementById('playerClock').textContent = formatMMSS(player.secLeft);
    document.getElementById('playerClockLabel').textContent = st.isRelax ? '彻底放松中' : '轻柔收紧中';
    pBtn.textContent = '暂停 / 继续';
    sBtn.textContent = '下一步';
    updatePlayerMusicUI('rest');
    if (announce && st.voiceStart) VoiceCoach.speak(st.voiceStart);
  } else if (st.kind === 'cardio' || st.kind === 'warmup') {
    WorkoutMusic.stop();
    weightBox.style.display = 'none';
    player.phase = 'work';
    player.secLeft = st.durationSec;
    player.totalSec = st.durationSec;
    document.getElementById('playerKicker').textContent = `${st.sessionLabel || '有氧'} · ${st.kind === 'warmup' ? '动态热身' : '低冲击室内有氧'}`;
    document.getElementById('playerClock').textContent = formatMMSS(player.secLeft);
    document.getElementById('playerClockLabel').textContent = '点下方开始倒计时（自动起音乐）';
    pBtn.textContent = st.kind === 'warmup' ? '▶ 开始 2 分钟热身（启动热身律动）' : '▶ 开始有氧倒计时（启动高燃电音）';
    sBtn.textContent = '跳过 / 下一步';
    WorkoutMusic.phase = st.musicPhase || 'cardio';
    updatePlayerMusicUI(st.musicPhase || 'cardio');
    if (announce) VoiceCoach.speak(`准备开始${st.title}，点击开始按钮将同步播放动感音乐并倒计时。`);
  } else {
    // Strength
    weightBox.style.display = st.defaultW > 0 ? 'block' : 'none';
    if (st.defaultW > 0) document.getElementById('playerWeightVal').textContent = `${st.weight} kg`;
    document.getElementById('playerKicker').textContent = `${st.sessionLabel || '力量'} · 第 ${player.currentSet} / ${st.totalSets} 组`;

    if (player.phase === 'rest') {
      ring.classList.add('resting');
      player.secLeft = st.restSec;
      player.totalSec = st.restSec;
      document.getElementById('playerClock').textContent = formatMMSS(player.secLeft);
      document.getElementById('playerClockLabel').textContent = '组间回气休息中';
      pBtn.textContent = `跳过休息，立刻开始第 ${player.currentSet} 组`;
      sBtn.textContent = '下一个动作';
      WorkoutMusic.start('rest').then(() => updatePlayerMusicUI('rest'));
      startCountdownInterval();
    } else if (st.timedSec > 0) {
      WorkoutMusic.stop();
      player.secLeft = st.timedSec;
      player.totalSec = st.timedSec;
      document.getElementById('playerClock').textContent = formatMMSS(player.secLeft);
      document.getElementById('playerClockLabel').textContent = `计时保持 ${st.timedSec} 秒`;
      pBtn.textContent = `▶ 开始第 ${player.currentSet} 组计时（启动重拍音乐）`;
      sBtn.textContent = '跳过本动作';
      WorkoutMusic.phase = 'strength';
      updatePlayerMusicUI('strength');
      if (announce) VoiceCoach.speak(`${st.title}，第${player.currentSet}组，保持${st.timedSec}秒，准备好点开始。`);
    } else {
      document.getElementById('playerClock').textContent = `${player.currentSet}/${st.totalSets}`;
      document.getElementById('playerClockLabel').textContent = '力量重拍律动中 · 稳控发力';
      pBtn.textContent = player.currentSet < st.totalSets
        ? `✓ 完成第 ${player.currentSet} 组，休息 ${st.restSec} 秒`
        : '✓ 完成最后一组，进入下一动作';
      sBtn.textContent = '跳过本动作';
      WorkoutMusic.start('strength').then(() => updatePlayerMusicUI('strength'));
      if (announce) {
        const wText = st.defaultW > 0 ? `，单只哑铃 ${st.weight} 公斤` : '';
        VoiceCoach.speak(`${st.title}${wText}，开始第 ${player.currentSet} 组！`);
      }
    }
  }
}

function tickPlayerCountdown() {
  if (!player.running) return;
  const remaining = Math.max(0, Math.ceil((player.endAt - Date.now()) / 1000));
  if (remaining === player.secLeft && remaining > 0) return;
  player.secLeft = remaining;
  document.getElementById('playerClock').textContent = formatMMSS(player.secLeft);

  const st = player.steps[player.idx];
  const ring = document.getElementById('playerRing');

  if (st.kind !== 'kegel' && player.secLeft !== player.lastAnnouncedSec) {
    player.lastAnnouncedSec = player.secLeft;

    // Visual urgency pulse in final 5 seconds
    ring.classList.toggle('ending', player.secLeft > 0 && player.secLeft <= 5);

    if (player.secLeft === 15 && player.totalSec >= 35) {
      VoiceCoach.speak(player.phase === 'rest' ? '休息还剩 15 秒，准备拿稳哑铃！' : '还剩最后 15 秒，保持呼吸节奏！', 2200);
    } else if (player.secLeft === 10 && player.totalSec >= 20) {
      VoiceCoach.speak(player.phase === 'rest' ? '最后 10 秒，准备开练！' : '最后 10 秒，坚持住，别放弃！', 2000);
    } else if (player.secLeft <= 5 && player.secLeft > 0) {
      VoiceCoach.beepCountdown(player.secLeft);
      VoiceCoach.speak(String(player.secLeft), 900);
    }
  }

  if (player.secLeft <= 0) {
    clearInterval(player.timerId);
    player.running = false;
    ring.classList.remove('ending');
    VoiceCoach.beepFinish();

    if (st.kind === 'kegel') {
      if (player.idx < player.steps.length - 1) {
        player.idx++;
        loadPlayerStep(true);
        startCountdownInterval();
      } else {
        finishKegelSession();
      }
    } else if (st.kind === 'warmup') {
      VoiceCoach.speak('热身完成，身体热起来了，正式进入力量主训！');
      advancePlayerStep();
    } else if (st.kind === 'cardio') {
      markPlayerStepDone(st);
      VoiceCoach.speak('有氧倒计时结束，漂亮！');
      advancePlayerStep();
    } else if (player.phase === 'rest') {
      player.phase = 'work';
      VoiceCoach.speak(`休息结束，开始第 ${player.currentSet} 组！`);
      loadPlayerStep(false);
    } else if (st.timedSec > 0) {
      completeCurrentStrengthSet();
    }
  }
}

function startCountdownInterval() {
  clearInterval(player.timerId);
  player.running = true;
  player.endAt = Date.now() + player.secLeft * 1000;
  player.lastAnnouncedSec = -1;
  player.timerId = setInterval(tickPlayerCountdown, 200);
}

function togglePlayerTimer() {
  const st = player.steps[player.idx];
  if (player.running) {
    player.secLeft = Math.max(0, Math.ceil((player.endAt - Date.now()) / 1000));
    clearInterval(player.timerId);
    player.running = false;
    document.getElementById('playerRing').classList.remove('ending');
    document.getElementById('playerClockLabel').textContent = '已暂停';
    if (st.kind !== 'kegel') WorkoutMusic.stop();
  } else {
    document.getElementById('playerClockLabel').textContent = player.phase === 'rest' ? '休息倒计时中' : '节奏进行中';
    if (st.kind !== 'kegel') {
      const mPhase = player.phase === 'rest' ? 'rest' : (st.musicPhase || 'cardio');
      WorkoutMusic.start(mPhase).then(() => updatePlayerMusicUI(mPhase));
    }
    startCountdownInterval();
  }
}

function handlePlayerPrimary() {
  VoiceCoach.unlock();
  const st = player.steps[player.idx];
  if (st.kind === 'kegel') {
    togglePlayerTimer();
    return;
  }
  if (st.kind === 'cardio' || st.kind === 'warmup') {
    togglePlayerTimer();
    document.getElementById('playerPrimaryBtn').textContent = player.running ? '⏸ 暂停倒计时与音乐' : '▶ 继续倒计时';
    if (player.running) VoiceCoach.speak(st.kind === 'warmup' ? '热身开始，跟着节拍动起来！' : '开始计时，跟着节拍保持呼吸！');
    return;
  }
  // Strength
  if (player.phase === 'rest') {
    clearInterval(player.timerId);
    player.running = false;
    player.phase = 'work';
    loadPlayerStep(true);
    return;
  }
  if (st.timedSec > 0 && player.secLeft > 0) {
    if (!player.running) {
      if (player.secLeft === st.timedSec) VoiceCoach.speak('3、2、1，开始保持！');
      WorkoutMusic.start('strength').then(() => updatePlayerMusicUI('strength'));
      startCountdownInterval();
      document.getElementById('playerPrimaryBtn').textContent = '⏸ 暂停计时';
      document.getElementById('playerClockLabel').textContent = '计时保持中';
    } else {
      togglePlayerTimer();
      document.getElementById('playerPrimaryBtn').textContent = '▶ 继续计时';
    }
    return;
  }
  completeCurrentStrengthSet();
}

function completeCurrentStrengthSet() {
  const st = player.steps[player.idx];
  if (player.currentSet < st.totalSets) {
    const finished = player.currentSet;
    player.currentSet++;
    player.phase = 'rest';
    VoiceCoach.beep(880, 0.2);
    VoiceCoach.speak(`第 ${finished} 组完成，休息 ${st.restSec} 秒，回气音乐开启。`);
    loadPlayerStep(false);
  } else {
    markPlayerStepDone(st);
    VoiceCoach.beepFinish();
    VoiceCoach.speak(`${st.title} 全部完成！`);
    advancePlayerStep();
  }
}

function markPlayerStepDone(st) {
  const log = getOrCreateLog(selectedDate);
  if (st.kind === 'cardio') {
    log[st.cardioKey].done = true;
  } else if (st.kind === 'strength') {
    if (!log.exercises[st.exId]) log.exercises[st.exId] = { done: false, weight: st.weight };
    log.exercises[st.exId].done = true;
    log.exercises[st.exId].weight = st.weight;
    if (st.defaultW > 0) state.lastWeights[st.exId] = st.weight;
  }
  touchLog(log);
  persist(true);
}

function handlePlayerSecondary() {
  const st = player.steps[player.idx];
  if (st.kind === 'cardio') markPlayerStepDone(st);
  advancePlayerStep();
}

function advancePlayerStep() {
  clearInterval(player.timerId);
  player.running = false;
  if (player.idx < player.steps.length - 1) {
    player.idx++;
    player.currentSet = 1;
    player.phase = 'work';
    loadPlayerStep(true);
    if (player.mode === 'kegel') startCountdownInterval();
  } else if (player.mode === 'kegel') {
    finishKegelSession();
  } else {
    WorkoutMusic.stop();
    VoiceCoach.beepFinish();
    VoiceCoach.speak('恭喜你！本场训练计划全部拿下，记得补充蛋白质和温水！');
    showToast('🎉 本场训练全部完成并保存！');
    closePlayer();
  }
}

function finishKegelSession() {
  const log = getOrCreateLog(selectedDate);
  log.pelvicFloorSets = Math.min(3, (log.pelvicFloorSets || 0) + 1);
  touchLog(log);
  persist(true);
  VoiceCoach.speak('本组盆底肌训练完成，非常棒！');
  showToast(`✓ 已完成并记录第 ${log.pelvicFloorSets} 组凯格尔训练`);
  closePlayer();
}

function playerPrevStep() {
  clearInterval(player.timerId);
  player.running = false;
  if (player.idx > 0) {
    player.idx--;
    player.currentSet = 1;
    player.phase = 'work';
    loadPlayerStep(true);
  }
}

function adjustPlayerWeight(delta) {
  const st = player.steps[player.idx];
  if (!st || st.kind !== 'strength') return;
  st.weight = Math.max(0, Math.round((st.weight + delta) * 2) / 2);
  document.getElementById('playerWeightVal').textContent = `${st.weight} kg`;
  const log = getOrCreateLog(selectedDate);
  if (!log.exercises[st.exId]) log.exercises[st.exId] = { done: false, weight: st.weight };
  log.exercises[st.exId].weight = st.weight;
  state.lastWeights[st.exId] = st.weight;
  touchLog(log);
  persist(true);
}

function closePlayer() {
  clearInterval(player.timerId);
  player.running = false;
  WorkoutMusic.stop();
  VoiceCoach.stop();
  VoiceCoach.releaseWakeLock();
  document.body.style.overflow = '';
  document.getElementById('playerOverlay').classList.remove('open');
  renderCurrent();
}

// =========================================================
// View 4: Progress, Grocery & 7-Day Schedule
// =========================================================
function renderProgress() {
  const pts = Object.keys(state.logs).sort()
    .filter(ds => state.logs[ds].weight !== null && !isNaN(state.logs[ds].weight))
    .map(ds => ({ date: ds, weight: state.logs[ds].weight }));
  const { startWeight, targetWeight } = state.profile;
  const box = document.getElementById('weightSvgBox');

  if (!pts.length) {
    document.getElementById('chartDeltaSub').textContent = `目标 ${targetWeight} kg`;
    box.innerHTML = `<div class="row-meta" style="text-align:center; padding:24px 0;">在「今日」录入空腹体重后，这里会自动绘制体重曲线。</div>`;
  } else {
    const last = pts[pts.length - 1].weight;
    const diff = (last - startWeight).toFixed(1);
    document.getElementById('chartDeltaSub').textContent = `较起始 ${diff > 0 ? '+' : ''}${diff}kg · 目标 ${targetWeight}kg`;
    const W = 440, H = 175, pL = 36, pR = 16, pT = 18, pB = 24;
    const ys = pts.map(p => p.weight).concat([targetWeight, startWeight]);
    const minW = Math.floor(Math.min(...ys) - 1);
    const maxW = Math.ceil(Math.max(...ys) + 1);
    const yOf = v => pT + ((maxW - v) / Math.max(1, maxW - minW)) * (H - pT - pB);
    const xOf = i => pts.length === 1 ? (pL + W - pR) / 2 : pL + (i / (pts.length - 1)) * (W - pL - pR);
    const ty = yOf(targetWeight);
    const poly = pts.map((p, i) => `${xOf(i).toFixed(1)},${yOf(p.weight).toFixed(1)}`).join(' ');
    const dots = pts.map((p, i) => `<circle cx="${xOf(i).toFixed(1)}" cy="${yOf(p.weight).toFixed(1)}" r="4.5" fill="var(--volt)" stroke="var(--surface)" stroke-width="2" />
      ${(i === 0 || i === pts.length - 1 || pts.length <= 7) ? `<text x="${xOf(i).toFixed(1)}" y="${(yOf(p.weight) - 8).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--ink)">${p.weight}</text>` : ''}`).join('');
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%; height:auto; display:block;">
      <line x1="${pL}" y1="${ty}" x2="${W - pR}" y2="${ty}" stroke="var(--accent)" stroke-dasharray="4,4" stroke-width="1.2" />
      <text x="${W - pR}" y="${ty - 5}" text-anchor="end" font-size="10" fill="var(--accent)">目标 ${targetWeight}kg</text>
      <text x="${pL - 6}" y="${pT + 4}" text-anchor="end" font-size="10" fill="var(--ink-muted)">${maxW}</text>
      <text x="${pL - 6}" y="${H - pB + 4}" text-anchor="end" font-size="10" fill="var(--ink-muted)">${minW}</text>
      ${pts.length > 1 ? `<polyline fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" points="${poly}" />` : ''}
      ${dots}
      <text x="${pL}" y="${H - 5}" font-size="10" fill="var(--ink-muted)">${pts[0].date.slice(5)}</text>
      ${pts.length > 1 ? `<text x="${W - pR}" y="${H - 5}" text-anchor="end" font-size="10" fill="var(--ink-muted)">${pts[pts.length - 1].date.slice(5)}</text>` : ''}
    </svg>`;
  }

  const today = new Date();
  let cHtml = '';
  for (let i = 27; i >= 0; i--) {
    const d = new Date(today); d.setDate(today.getDate() - i);
    const ds = formatDate(d);
    const l = state.logs[ds];
    let cls = '', sub = '—';
    if (l) {
      const wp = calcWorkout(l, d.getDay());
      const md = Object.values(l.meals).filter(m => m.done).length;
      if (d.getDay() === 0 || l.mode !== 'normal') { cls = 'rest'; sub = l.weight ? l.weight : '休'; }
      else if ((wp.total === 0 || wp.pct >= 80) && md >= 3) { cls = 'full'; sub = l.weight ? l.weight : '全勤'; }
      else if (wp.done > 0 || md > 0 || l.weight) { cls = 'part'; sub = l.weight ? l.weight : '已记'; }
    }
    cHtml += `<div class="cal-cell ${cls}" onclick="selectedDate='${ds}';switchView('today')"><div>${d.getMonth() + 1}/${d.getDate()}</div><div style="font-size:10px;opacity:0.85;">${sub}</div></div>`;
  }
  document.getElementById('calGrid').innerHTML = cHtml;

  let msDone = 0;
  document.getElementById('milestoneContainer').innerHTML = MILESTONES.map(m => {
    const ck = !!state.milestones[m.id];
    if (ck) msDone++;
    return `<label class="list-row ${ck ? 'is-done' : ''}" style="cursor:pointer;">
      <input type="checkbox" ${ck ? 'checked' : ''} onchange="toggleMilestone('${m.id}', this.checked)" />
      <span class="row-title" style="font-size:13px; font-weight:500;">${m.text}</span>
    </label>`;
  }).join('');
  document.getElementById('msProgressSub').textContent = `${msDone} / ${MILESTONES.length}`;

  document.getElementById('groceryContainer').innerHTML = GROCERY_LIST.map((g, gi) => {
    const rows = g.items.map((it, ii) => {
      const k = `g_${gi}_${ii}`;
      const ck = !!state.groceryChecked[k];
      return `<label class="list-row ${ck ? 'is-done' : ''}" style="cursor:pointer; padding:9px 0;">
        <input type="checkbox" ${ck ? 'checked' : ''} onchange="toggleGrocery('${k}', this.checked)" />
        <span class="row-title" style="font-size:13px; font-weight:400;">${it}</span>
      </label>`;
    }).join('');
    return `<div style="margin-bottom:14px;"><div style="font-size:13px; font-weight:700; color:var(--accent); margin-bottom:6px;">${g.cat}</div><div class="list-group">${rows}</div></div>`;
  }).join('');

  const order = [1, 2, 3, 4, 5, 6, 0];
  document.getElementById('scheduleListContainer').innerHTML = order.map(dow => {
    const p = WEEKLY_WORKOUTS[dow];
    const exLinks = p.exercises.length
      ? p.exercises.map(e => `<div style="margin-top:3px;">• <a href="${biliSearchUrl(EXERCISE_VIDEO_KEYWORDS[e.id] || e.name)}" target="_blank" rel="noopener" style="color:var(--ink);">${e.name} ↗</a> <span style="color:var(--ink-muted);">(${e.sets}${e.defaultW > 0 ? `, ${e.defaultW}kg` : ''})</span></div>`).join('')
      : `<div class="row-meta">适度休息恢复（无力量）</div>`;
    return `<div style="padding:12px 0; border-bottom:1px solid var(--border);">
      <div style="font-weight:800; font-size:14px; color:var(--volt);">${p.title}</div>
      ${p.morningMin ? `<div class="row-meta" style="color:var(--cyan);">☀️ 上午可选：<a href="${biliSearchUrl(p.morningVideo)}" target="_blank" rel="noopener" style="color:var(--cyan); text-decoration:none;">${p.morningTask} ${p.morningMin}分 ↗</a></div>` : ''}
      <div style="font-size:12.5px; margin:4px 0;"><strong style="color:var(--accent);">🔥 下午主训：</strong>${exLinks}</div>
      ${p.afternoonMin ? `<div class="row-meta">收尾：<a href="${biliSearchUrl(p.afternoonVideo)}" target="_blank" rel="noopener" style="color:var(--accent); text-decoration:none;">${p.afternoonTask} ${p.afternoonMin}分 ↗</a></div>` : ''}
    </div>`;
  }).join('');
}

async function runAICoachReview() {
  const out = document.getElementById('aiCoachOutput');
  out.textContent = 'AI 教练正在分析你近 7 天的体重、营养和哑铃记录...';
  try {
    const report = buildWeeklyReport(7);
    const reply = await GeminiService.generateCoachReview(report, state.settings);
    out.textContent = reply;
    showToast(`✓ AI 教练复盘完成 (${GeminiService.lastUsedModel})`);
  } catch (err) {
    out.textContent = err.message || '复盘失败，请检查 Gemini API Key 和网络代理';
  }
}

// =========================================================
// View 5: Settings, Diagnostics, OAuth, Music & Theme
// =========================================================
async function renderSettings() {
  document.getElementById('cfgDriveClientId').value = state.settings.googleClientId || '';
  document.getElementById('cfgDriveClientSecret').value = state.settings.googleClientSecret || '';
  document.getElementById('cfgGeminiKey').value = state.settings.geminiApiKey || '';
  document.getElementById('cfgGeminiModel').value = state.settings.geminiModel || 'gemini-4-hydrogen';
  document.getElementById('voiceToggleBtn').textContent = state.voiceEnabled ? '已开启' : '已静音';
  document.getElementById('musicToggleSettingsBtn').textContent = WorkoutMusic.enabled ? '音乐已开' : '音乐已关';
  const volPct = Math.round((state.musicVolume || 0.42) * 100);
  document.getElementById('cfgMusicVol').value = volPct;
  document.getElementById('musicVolLabel').textContent = `${volPct}%`;
  document.getElementById('driveStatusLabel').textContent = GoogleDriveSync.isAuthorized() ? '已连接 Google 云盘' : '未连接';

  document.getElementById('cfgStartW').value = state.profile.startWeight;
  document.getElementById('cfgTargetW').value = state.profile.targetWeight;
  document.getElementById('cfgCalTarget').value = state.profile.calorieTarget;
  document.getElementById('cfgProTarget').value = state.profile.proteinTarget;

  ['ember', 'volt', 'light'].forEach(t => {
    const b = document.getElementById(`themeBtn-${t}`);
    if (b) b.classList.toggle('active', (state.theme || 'ember') === t);
  });

  await renderMusicSlots();
}

async function renderMusicSlots() {
  const container = document.getElementById('musicSlotsContainer');
  if (!container) return;
  const phases = [
    { key: 'warmup', name: '热身阶段 (112 BPM)' },
    { key: 'strength', name: '力量主训 (126 BPM)' },
    { key: 'cardio', name: '有氧燃脂 (140 BPM)' },
    { key: 'rest', name: '组间休息 (88 BPM)' }
  ];
  let html = '';
  for (const ph of phases) {
    const rec = await MediaStore.get('music_' + ph.key);
    const statusText = rec ? `已导入：${escAttr(rec.name)}` : '内置动感合成电音';
    html += `<div class="music-slot-row">
      <div style="min-width:0; flex:1;">
        <div style="font-size:13px; font-weight:700;">${ph.name}</div>
        <div class="row-meta" style="margin:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${statusText}</div>
      </div>
      <div style="display:flex; gap:5px; flex-shrink:0;">
        <button class="btn btn-sm" onclick="previewPhaseMusic('${ph.key}')">▶ 试听</button>
        <button class="btn btn-sm btn-soft" onclick="triggerCustomAudio('${ph.key}')">导入</button>
        ${rec ? `<button class="btn btn-sm" onclick="clearCustomAudio('${ph.key}')">删</button>` : ''}
      </div>
    </div>`;
  }
  container.innerHTML = html;
}

function previewPhaseMusic(phase) {
  VoiceCoach.unlock();
  if (WorkoutMusic.playing && WorkoutMusic.phase === phase) {
    WorkoutMusic.stop();
    showToast('已停止试听');
  } else {
    WorkoutMusic.enabled = true;
    state.musicEnabled = true;
    WorkoutMusic.start(phase);
    showToast(`正在试听：${MUSIC_PHASES[phase].label}（再点停止）`);
  }
}

function triggerCustomAudio(phase) {
  pendingAudioPhase = phase;
  document.getElementById('customAudioInput').click();
}

async function handleCustomAudioSelected(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file || !pendingAudioPhase) return;
  try {
    await MediaStore.save('music_' + pendingAudioPhase, file, file.name);
    showToast(`✓ 已导入 ${file.name} 到该运动阶段`);
    renderMusicSlots();
  } catch (err) {
    showToast('导入音频失败：' + (err.message || err));
  }
}

async function clearCustomAudio(phase) {
  await MediaStore.remove('music_' + phase);
  WorkoutMusic.stop();
  showToast('已恢复该阶段内置动感电音');
  renderMusicSlots();
}

function setMusicVolumeUI(val) {
  const v = Number(val) / 100;
  state.musicVolume = v;
  WorkoutMusic.setVolume(v);
  document.getElementById('musicVolLabel').textContent = `${val}%`;
  persist(false);
}

function toggleWorkoutMusic() {
  state.musicEnabled = !state.musicEnabled;
  WorkoutMusic.enabled = state.musicEnabled;
  persist(false);
  if (!WorkoutMusic.enabled) {
    WorkoutMusic.stop();
  } else if (document.getElementById('playerOverlay').classList.contains('open') && player.mode === 'workout') {
    const st = player.steps[player.idx];
    const mPhase = player.phase === 'rest' ? 'rest' : (st.musicPhase || 'strength');
    WorkoutMusic.start(mPhase);
  }
  updatePlayerMusicUI(WorkoutMusic.phase);
  const sb = document.getElementById('musicToggleSettingsBtn');
  if (sb) sb.textContent = WorkoutMusic.enabled ? '音乐已开' : '音乐已关';
  showToast(WorkoutMusic.enabled ? '🎵 已开启运动动感音乐' : '🔇 已关闭背景音乐');
}

function syncSettingsFromInputs() {
  const idEl = document.getElementById('cfgDriveClientId');
  const secEl = document.getElementById('cfgDriveClientSecret');
  const keyEl = document.getElementById('cfgGeminiKey');
  const modEl = document.getElementById('cfgGeminiModel');
  let changed = false;
  if (idEl && idEl.value.trim() !== (state.settings.googleClientId || '')) {
    state.settings.googleClientId = idEl.value.trim();
    changed = true;
  }
  if (secEl && secEl.value.trim() !== (state.settings.googleClientSecret || '')) {
    state.settings.googleClientSecret = secEl.value.trim();
    changed = true;
  }
  if (keyEl && keyEl.value.trim() !== (state.settings.geminiApiKey || '')) {
    state.settings.geminiApiKey = keyEl.value.trim();
    changed = true;
  }
  if (modEl && modEl.value && modEl.value !== state.settings.geminiModel) {
    state.settings.geminiModel = modEl.value;
    changed = true;
  }
  if (changed) persist(false);
}

function runNetworkDiagnosticsUI() {
  setDiagBox('netDiagOutput', '正在检测本机 App 到 Google 三大服务的直连状态（最多 6 秒）...', '');
  if (isAndroidNative() && typeof window.AndroidBridge.runNetworkDiagnostics === 'function') {
    window.AndroidBridge.runNetworkDiagnostics();
  } else {
    NativeHttp.request('https://generativelanguage.googleapis.com/v1beta/models')
      .then(r => setDiagBox('netDiagOutput', `✓ Gemini 连通正常 (HTTP ${r.status})`, 'ok'))
      .catch(e => setDiagBox('netDiagOutput', `✕ 无法连接 Google：${e.message}`, 'err'));
  }
}

window.__onNetworkDiagResult = (rep) => {
  const items = [rep.gemini, rep.oauth, rep.drive].filter(Boolean);
  const allOk = items.every(x => x.ok);
  const lines = items.map(x => x.ok
    ? `✓ ${x.label}：连通正常 (${x.ms}ms, HTTP ${x.status})`
    : `✕ ${x.label}：失败 (${x.ms}ms)\n  原因：${x.error || '超时'}`
  );
  if (!allOk) {
    lines.push('\n👉 解决方法：打开手机代理软件（Clash / v2rayNG / Shadowrocket 等），开启「全局/TUN 模式」或进入「分应用代理」勾选「重启日志」，再重新测试！');
  }
  setDiagBox('netDiagOutput', lines.join('\n'), allOk ? 'ok' : 'err');
};

window.__onNetworkDiagResultB64 = (b64) => {
  try { window.__onNetworkDiagResult(JSON.parse(decodeB64Utf8(b64))); } catch (e) {}
};

async function connectGoogleDrive() {
  syncSettingsFromInputs();
  setDiagBox('driveDiagOutput', '正在拉起浏览器进行 Google 授权；点击同意后会自动跳回本 App 前台完成连接...', '');
  try {
    await GoogleDriveSync.authorize(state.settings.googleClientId, 'consent', state.settings.googleClientSecret);
    const hhmm = await GoogleDriveSync.syncNow(state, (merged) => {
      const localSettings = state.settings;
      state = merged;
      state.settings = localSettings;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    });
    document.getElementById('driveLastSyncText').textContent = `最近同步：今天 ${hhmm}（云盘文件：restart-fitness-sync.json）`;
    setDiagBox('driveDiagOutput', `✓ Google 云盘已授权并同步成功（${hhmm}）`, 'ok');
    renderCurrent();
    showToast('☁️ Google 云盘已连接并完成双向同步！');
  } catch (err) {
    const msg = err.message || 'Google 云盘连接失败';
    setDiagBox('driveDiagOutput', `✕ ${msg}`, 'err');
    showToast(msg);
  }
}

function submitManualOAuthUrl() {
  const inp = document.getElementById('manualOAuthUrlInput');
  const url = (inp?.value || '').trim();
  if (!url) { showToast('请先粘贴浏览器回调链接'); return; }
  if (isAndroidNative() && typeof window.AndroidBridge.completeOAuthFromUrl === 'function') {
    setDiagBox('driveDiagOutput', '正在解析回调链接并在前台换取令牌...', '');
    window.AndroidBridge.completeOAuthFromUrl(url);
  } else {
    showToast('仅在 Android App 内需要手动回调');
  }
}

async function manualDriveSync() {
  syncSettingsFromInputs();
  setDiagBox('driveDiagOutput', '正在与 Google 云盘双向同步...', '');
  try {
    if (!GoogleDriveSync.isAuthorized()) {
      await GoogleDriveSync.authorize(state.settings.googleClientId, 'silent', state.settings.googleClientSecret);
    }
    const hhmm = await GoogleDriveSync.syncNow(state, (merged) => {
      const localSettings = state.settings;
      state = merged;
      state.settings = localSettings;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    });
    document.getElementById('driveLastSyncText').textContent = `最近同步：今天 ${hhmm}`;
    setDiagBox('driveDiagOutput', `✓ 双向同步成功（${hhmm}）`, 'ok');
    renderCurrent();
    showToast(`☁️ 同步成功 (${hhmm})`);
  } catch (err) {
    const msg = err.message || '同步失败';
    setDiagBox('driveDiagOutput', `✕ ${msg}`, 'err');
    showToast(msg);
  }
}

function handleSyncPillClick() {
  if (GoogleDriveSync.isAuthorized() || (state.settings.googleClientId || '').includes('.apps.googleusercontent.com')) {
    manualDriveSync();
  } else {
    switchView('settings');
    showToast('在设置里配置 Google Client ID 即可开启云同步');
  }
}

async function testGeminiConnection() {
  syncSettingsFromInputs();
  setDiagBox('geminiDiagOutput', '正在通过原生安全通道测试 Gemini API（若主模型繁忙将自动尝试 5 个免费模型）...', '');
  try {
    const res = await GeminiService.testConnection(state.settings);
    setDiagBox('geminiDiagOutput', `✓ 连接成功！\n实际响应模型：${res.model}\n耗时：${res.ms} ms\n模型回复：${res.text.slice(0, 40)}`, 'ok');
    showToast(`✓ Gemini 已连通 (${res.model})`);
  } catch (err) {
    const msg = err.message || '连接失败';
    setDiagBox('geminiDiagOutput', `✕ 测试失败：\n${msg}`, 'err');
    showToast('Gemini 测试失败，请看下方详情');
  }
}

// =========================================================
// Field Updaters & Report/Backup
// =========================================================
function updateLogField(k, v) {
  const log = getOrCreateLog(selectedDate);
  log[k] = v;
  if (k === 'mode' && v === 'wisdom_tooth') {
    Object.entries(SOFT_MEALS).forEach(([mk, idx]) => { log.meals[mk].recipeIdx = idx; });
    showToast('已切换拔智齿静养，自动匹配温凉软食');
  }
  touchLog(log);
  persist(true);
  renderCurrent();
}

function updateTodayMetricQuiet(k, v) {
  const log = getOrCreateLog(selectedDate);
  log[k] = (typeof v === 'number' && isNaN(v)) ? null : v;
  touchLog(log);
  persist(true);
  if (k === 'weight') {
    document.getElementById('heroWeightText').textContent = `${getLatestWeight().toFixed(1)} kg`;
  }
}

function addWater(delta) {
  const log = getOrCreateLog(selectedDate);
  log.waterMl = Math.max(0, Math.min(6000, (log.waterMl || 0) + delta));
  touchLog(log);
  persist(true);
  renderToday();
}

function toggleRule(k) {
  const log = getOrCreateLog(selectedDate);
  log.rules[k] = !log.rules[k];
  touchLog(log);
  persist(true);
  renderToday();
}

function updateMeal(mealKey, k, v) {
  const log = getOrCreateLog(selectedDate);
  log.meals[mealKey][k] = v;
  touchLog(log);
  persist(true);
  renderDiet();
}

function updateMealActualOnly(mealKey, val) {
  const log = getOrCreateLog(selectedDate);
  log.meals[mealKey].actual = val;
  touchLog(log);
  persist(true);
}

function updateCardio(key, done) {
  const log = getOrCreateLog(selectedDate);
  log[key].done = done;
  touchLog(log);
  persist(true);
  renderWorkoutView();
}

function updateExercise(id, k, v) {
  const log = getOrCreateLog(selectedDate);
  if (!log.exercises[id]) log.exercises[id] = { done: false, weight: 0 };
  log.exercises[id][k] = v;
  if (k === 'weight') state.lastWeights[id] = v;
  touchLog(log);
  persist(true);
  renderWorkoutView();
}

function updatePelvicFloor(sets) {
  const log = getOrCreateLog(selectedDate);
  log.pelvicFloorSets = sets;
  touchLog(log);
  persist(true);
  showToast(sets ? `已记录盆底肌 ${sets} 组` : '已重置盆底肌记录');
}

function toggleGrocery(k, v) {
  state.groceryChecked[k] = v;
  state.metaUpdatedAt = Date.now();
  persist(true);
  renderProgress();
}
function resetGrocery() {
  state.groceryChecked = {};
  state.metaUpdatedAt = Date.now();
  persist(true);
  renderProgress();
  showToast('已清空采购勾选');
}
function toggleMilestone(id, v) {
  state.milestones[id] = v;
  state.metaUpdatedAt = Date.now();
  persist(true);
  renderProgress();
}

function saveSettingQuiet(k, v) {
  state.settings[k] = v;
  persist(false);
}

function saveSetting(k, v) {
  state.settings[k] = v;
  persist(false);
  showToast('配置已保存至本机');
}

function updateProfile(k, v) {
  if (isNaN(v)) return;
  state.profile[k] = v;
  state.profileUpdatedAt = Date.now();
  persist(true);
  showToast('目标参数已更新');
}

function toggleVoice() {
  state.voiceEnabled = !state.voiceEnabled;
  VoiceCoach.enabled = state.voiceEnabled;
  persist(false);
  const pb = document.getElementById('playerVoiceBtn');
  if (pb) pb.textContent = VoiceCoach.enabled ? '🔊 开' : '🔇 静';
  if (activeView === 'settings') renderSettings();
  showToast(VoiceCoach.enabled ? '已开启语音带练' : '已切换为静音');
}

function applyTheme() {
  document.documentElement.setAttribute('data-theme', state.theme || 'ember');
}
function setTheme(themeName) {
  state.theme = themeName;
  state.themeMigratedV13 = true;
  applyTheme();
  persist(false);
  renderSettings();
  showToast(themeName === 'ember' ? '🔥 已切换：暗夜燃脂橙' : (themeName === 'volt' ? '⚡ 已切换：极客电光黑' : '☀️ 已切换：清冽晨光'));
}

function buildWeeklyReport(days = 7) {
  const all = Object.keys(state.logs).sort();
  const slice = all.slice(-days);
  const lines = [
    `【重启日志 · 近 ${slice.length || 1} 天打卡数据】`,
    `基本参数：29岁男 / 160cm / 起始 ${state.profile.startWeight}kg → 目标 ${state.profile.targetWeight}kg / 当前最新 ${getLatestWeight()}kg`,
    `每日目标：${state.profile.calorieTarget} kcal | 蛋白 ${state.profile.proteinTarget}g | 饮水 ${state.profile.waterTargetMl}ml`,
    ''
  ];
  if (!slice.length) {
    lines.push('暂无历史记录。');
  } else {
    slice.forEach(ds => {
      const l = state.logs[ds];
      const dow = parseLocalDate(ds).getDay();
      const plan = WEEKLY_WORKOUTS[dow];
      const mt = calcMeals(l);
      const wp = calcWorkout(l, dow);
      const exs = plan.exercises.map(e => {
        const obj = l.exercises?.[e.id];
        return obj?.done ? `${e.name}(${obj.weight > 0 ? obj.weight + 'kg' : '徒手'})` : null;
      }).filter(Boolean).join('、') || '无';
      const skipTag = [l.morningSkipped ? '跳过上午' : '', l.afternoonSkipped ? '跳过下午' : ''].filter(Boolean).join('/');
      lines.push(`- ${ds} (${DOW_NAMES[dow]}·${plan.short}${skipTag ? '·' + skipTag : ''}) | 体重:${l.weight ?? '未测'}kg | 热量:${mt.kcal}kcal 蛋白:${mt.protein}g | 饮水:${l.waterMl}ml | 训练:${wp.pct}% [${exs}] | 盆底肌:${l.pelvicFloorSets || 0}组 | 体感:${l.bodyStatus}${l.notes ? ' | 备注:' + l.notes : ''}`);
    });
  }
  return lines.join('\n');
}

function copyWeeklyReport() {
  const txt = buildWeeklyReport(7);
  if (isAndroidNative()) {
    try { window.AndroidBridge.shareText('重启日志 · 近7天减脂打卡报告', txt); return; } catch (e) {}
  }
  if (navigator.clipboard) {
    navigator.clipboard.writeText(txt).then(() => showToast('已复制近 7 天复盘报告'));
  } else {
    showToast('当前环境不支持自动复制，请改用导出 JSON');
  }
}

function exportJSONBackup() {
  const clean = JSON.parse(JSON.stringify(state));
  if (clean.settings) { delete clean.settings.geminiApiKey; delete clean.settings.googleClientId; delete clean.settings.googleClientSecret; }
  const filename = `restart-fitness-backup-${formatDate(new Date())}.json`;
  const jsonStr = JSON.stringify(clean, null, 2);
  if (isAndroidNative()) {
    try { window.AndroidBridge.exportJsonFile(filename, jsonStr); return; } catch (e) {}
  }
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  showToast('已导出 JSON 备份');
}

function importJSONBackup(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!parsed.logs) throw new Error('无效格式');
      const localSettings = state.settings;
      state = Object.assign(defaultState(), parsed, { settings: localSettings });
      persist(true);
      renderCurrent();
      showToast('✓ 备份已导入恢复');
    } catch (err) {
      showToast('导入失败：JSON 格式无效');
    }
  };
  reader.readAsText(file);
}

function resetAllData() {
  if (!confirm('确定清空本机所有打卡记录吗？')) return;
  const localSettings = state.settings;
  state = defaultState();
  state.settings = localSettings;
  persist(false);
  renderCurrent();
  showToast('已清空本机打卡数据');
}

// =========================================================
// Boot & Android Foreground Callbacks
// =========================================================
GoogleDriveSync.statusCallback = (st, text) => {
  const dot = document.getElementById('syncDot');
  const txt = document.getElementById('syncText');
  if (dot) dot.className = `sync-dot ${st}`;
  if (txt) txt.textContent = text;
};

// Pre-fill public Android OAuth Client ID and migrate off legacy Desktop OAuth client
if (isAndroidNative()) {
  try {
    const defId = window.AndroidBridge.getDefaultGoogleClientId();
    const defSecret = window.AndroidBridge.getDefaultGoogleClientSecret();
    const defGemini = window.AndroidBridge.getDefaultGeminiApiKey();
    let changed = false;
    const isLegacyDesktop = !!(state.settings.googleClientSecret && state.settings.googleClientSecret.startsWith('GOCSPX-'));
    if ((!state.settings.googleClientId || isLegacyDesktop) && defId) {
      state.settings.googleClientId = defId;
      state.settings.googleClientSecret = '';
      changed = true;
    } else if (!state.settings.googleClientId && defSecret) {
      state.settings.googleClientSecret = defSecret;
    }
    if (!state.settings.geminiApiKey && defGemini) {
      state.settings.geminiApiKey = defGemini;
      changed = true;
    }
    if (!state.settings.geminiModel || ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-pro', 'gemini-4-neon', 'gemini-4-carbon', 'gemini-3.8-flash'].includes(state.settings.geminiModel)) {
      state.settings.geminiModel = 'gemini-4-hydrogen';
      changed = true;
    }
    if (changed) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {}
}

VoiceCoach.enabled = state.voiceEnabled !== false;
WorkoutMusic.enabled = state.musicEnabled !== false;
WorkoutMusic.setVolume(state.musicVolume || 0.42);
applyTheme();
renderCurrent();

// Foreground OAuth progress & completion handlers (Base64 UTF-8 safe)
window.__onAndroidOAuthProgress = (msg) => {
  setDiagBox('driveDiagOutput', `⏳ ${msg}`, '');
  showToast(msg);
};
window.__onAndroidOAuthProgressB64 = (b64) => {
  try { window.__onAndroidOAuthProgress(decodeB64Utf8(b64)); } catch (e) {}
};
window.__onAndroidGoogleAuthB64 = (b64) => {
  try { window.__onAndroidGoogleAuth(JSON.parse(decodeB64Utf8(b64))); } catch (e) {}
};

window.__onAndroidGoogleAuth = (resp) => {
  try { window.AndroidBridge.clearPendingAuthResult(); } catch (e) {}
  const resFn = GoogleDriveSync.pendingAuthResolve;
  const rejFn = GoogleDriveSync.pendingAuthReject;
  GoogleDriveSync.pendingAuthResolve = null;
  GoogleDriveSync.pendingAuthReject = null;

  if (resp && resp.ok && resp.accessToken) {
    GoogleDriveSync.accessToken = resp.accessToken;
    GoogleDriveSync.tokenExpiry = Date.now() + (Number(resp.expiresIn) || 3500) * 1000;
    if (resFn) {
      resFn(resp.accessToken);
    } else {
      setDiagBox('driveDiagOutput', '已换取令牌，正在同步 Google 云盘...', '');
      GoogleDriveSync.syncNow(state, (merged) => {
        const localSettings = state.settings;
        state = merged;
        state.settings = localSettings;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        renderCurrent();
      }).then((hhmm) => {
        const el = document.getElementById('driveLastSyncText');
        if (el) el.textContent = `最近同步：今天 ${hhmm}（云盘文件：restart-fitness-sync.json）`;
        setDiagBox('driveDiagOutput', `✓ Google 云盘授权并同步成功（${hhmm}）`, 'ok');
        showToast('☁️ Google 云盘已授权并完成同步！');
      }).catch((err) => {
        setDiagBox('driveDiagOutput', `✕ ${err.message || '云盘同步失败'}`, 'err');
        showToast(err.message || '云盘同步失败');
      });
    }
  } else {
    const errMsg = (resp && resp.error) || 'Google 授权失败';
    setDiagBox('driveDiagOutput', `✕ ${errMsg}`, 'err');
    if (rejFn) rejFn(new Error(errMsg));
    else showToast(errMsg);
  }
};

window.__handleAndroidBack = () => {
  if (document.getElementById('playerOverlay').classList.contains('open')) {
    closePlayer();
    return true;
  }
  if (activeView !== 'today') {
    switchView('today');
    return true;
  }
  return false;
};

// Auto-restore saved access token OR silent-refresh Google Drive on startup
if (isAndroidNative() && state.settings.googleClientId) {
  let restored = false;
  try {
    const savedJson = window.AndroidBridge.getSavedAccessTokenJson();
    if (savedJson) {
      const tok = JSON.parse(savedJson);
      if (tok.accessToken) {
        GoogleDriveSync.accessToken = tok.accessToken;
        GoogleDriveSync.tokenExpiry = Date.now() + (Number(tok.expiresIn) || 3000) * 1000;
        restored = true;
        GoogleDriveSync.syncNow(state, (merged) => {
          const localSettings = state.settings;
          state = merged;
          state.settings = localSettings;
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
          renderCurrent();
        }).catch(() => {});
      }
    }
  } catch (e) {}

  if (!restored && window.AndroidBridge.hasSavedGoogleRefreshToken()) {
    GoogleDriveSync.authorize(state.settings.googleClientId, 'silent', state.settings.googleClientSecret)
      .then(() => GoogleDriveSync.syncNow(state, (merged) => {
        const localSettings = state.settings;
        state = merged;
        state.settings = localSettings;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        renderCurrent();
      }))
      .catch(() => {});
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (player.running) tickPlayerCountdown();
    if (document.getElementById('playerOverlay').classList.contains('open')) {
      VoiceCoach.acquireWakeLock();
    }
    if (GoogleDriveSync.isAuthorized()) {
      GoogleDriveSync.syncNow(state, (merged) => {
        const localSettings = state.settings;
        state = merged;
        state.settings = localSettings;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        renderCurrent();
      }).catch(() => {});
    }
  }
});
