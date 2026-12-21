// =========================================================
// Services: Voice Coach + Wake Lock + Gemini AI + Google Drive Sync
// =========================================================

const isAndroidNative = () => !!(window.AndroidBridge && window.AndroidBridge.isAndroidApp && window.AndroidBridge.isAndroidApp());

const VoiceCoach = {
  enabled: true,
  wakeLock: null,
  audioCtx: null,
  unlocked: false,

  // Must be called synchronously inside a user tap to unlock iOS Safari audio & speech
  unlock() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        if (!this.audioCtx) this.audioCtx = new AC();
        if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
      }
      if (!isAndroidNative() && !this.unlocked && 'speechSynthesis' in window) {
        const u = new SpeechSynthesisUtterance('');
        u.volume = 0;
        window.speechSynthesis.speak(u);
        this.unlocked = true;
      }
    } catch (e) {}
  },

  speak(text) {
    if (!this.enabled || !text) return;
    if (isAndroidNative()) {
      try { window.AndroidBridge.speak(String(text)); return; } catch (e) {}
    }
    if (!('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-CN';
      utter.rate = 1.02;
      utter.pitch = 1.0;
      const voices = window.speechSynthesis.getVoices();
      const zhVoice = voices.find(v => v.lang && v.lang.toLowerCase().includes('zh'));
      if (zhVoice) utter.voice = zhVoice;
      window.speechSynthesis.speak(utter);
    } catch (e) {}
  },

  stop() {
    if (isAndroidNative()) {
      try { window.AndroidBridge.stopSpeak(); return; } catch (e) {}
    }
    try {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch (e) {}
  },

  beep(freq = 880, duration = 0.22) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.audioCtx) this.audioCtx = new AC();
      if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.16, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(this.audioCtx.destination);
      osc.start();
      osc.stop(this.audioCtx.currentTime + duration);
    } catch (e) {}
  },

  async acquireWakeLock() {
    if (isAndroidNative()) {
      try { window.AndroidBridge.setKeepScreenOn(true); return; } catch (e) {}
    }
    try {
      if ('wakeLock' in navigator) {
        this.wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch (e) {}
  },

  async releaseWakeLock() {
    if (isAndroidNative()) {
      try { window.AndroidBridge.setKeepScreenOn(false); return; } catch (e) {}
    }
    try {
      if (this.wakeLock) {
        await this.wakeLock.release();
        this.wakeLock = null;
      }
    } catch (e) {}
  }
};

// =========================================================
// Google Gemini REST API Service (Nutrition Parser & AI Coach)
// =========================================================
const GeminiService = {
  lastUsedModel: '',

  endpoint(model, apiKey) {
    const safeModel = encodeURIComponent(model || 'gemini-4-hydrogen');
    return `https://generativelanguage.googleapis.com/v1beta/models/${safeModel}:generateContent?key=${encodeURIComponent(apiKey)}`;
  },

  async _postOnce(model, parts, apiKey, jsonMode) {
    const body = {
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.2 }
    };
    if (jsonMode) {
      body.generationConfig.responseMimeType = 'application/json';
    }
    const res = await fetch(this.endpoint(model, apiKey), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  },

  async callGenerate(parts, settings, jsonMode = false) {
    const apiKey = (settings.geminiApiKey || '').trim();
    if (!apiKey) {
      throw new Error('请先在「设置」页面填入你的 Google Gemini API Key');
    }
    const requested = settings.geminiModel || 'gemini-4-neon';
    let resp = await this._postOnce(requested, parts, apiKey, jsonMode);
    let usedModel = requested;

    // If user chose paid-tier Neon/Carbon on a Free-tier key (429 limit:0), gracefully fall back to Gemini 4 Hydrogen
    if (!resp.ok && resp.status === 429 && (requested === 'gemini-4-neon' || requested === 'gemini-4-carbon')) {
      const fallback = 'gemini-4-hydrogen';
      const retry = await this._postOnce(fallback, parts, apiKey, jsonMode);
      if (retry.ok) {
        resp = retry;
        usedModel = fallback;
        if (window.showToast) window.showToast('Neon 免费层无配额，已自动用 Gemini 4 Hydrogen 完成');
      }
    }

    if (!resp.ok) {
      const msg = resp.data?.error?.message || `HTTP ${resp.status}`;
      throw new Error(`Gemini API 请求失败 (${usedModel})：${msg}`);
    }
    const text = resp.data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini 未返回有效内容');
    this.lastUsedModel = usedModel;
    return text;
  },

  async estimateMealNutrition({ mealLabel, text, imageBase64, mimeType, settings }) {
    const prompt = [
      '你是一名严谨的中国临床注册营养师。请根据用户描述的这一餐实际食物（及可选餐食照片），合理估算其总热量与三大营养素。',
      `餐次：${mealLabel}`,
      text ? `用户描述：${text}` : '用户上传了一张餐食照片，请根据照片中食物种类和份量合理估算。',
      '请严格只输出 JSON，不要包含 markdown 代码块或多余文字，字段必须为：',
      '{"kcal": 整数总热量, "protein": 整数蛋白质克数, "carbs": 整数碳水克数, "fat": 整数脂肪克数, "summary": "简短拆解如：鸡腿200g(320kcal/42g蛋白)+红薯150g(130kcal)", "tip": "一句话实用建议（不超过25字）"}'
    ].join('\n');

    const parts = [{ text: prompt }];
    if (imageBase64 && mimeType) {
      parts.push({ inline_data: { mime_type: mimeType, data: imageBase64 } });
    }

    const raw = await this.callGenerate(parts, settings, true);
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned);
    return {
      kcal: Math.max(0, Math.round(Number(parsed.kcal) || 0)),
      protein: Math.max(0, Math.round(Number(parsed.protein) || 0)),
      carbs: Math.max(0, Math.round(Number(parsed.carbs) || 0)),
      fat: Math.max(0, Math.round(Number(parsed.fat) || 0)),
      summary: String(parsed.summary || ''),
      tip: String(parsed.tip || '')
    };
  },

  async generateCoachReview(reportMarkdown, settings) {
    const prompt = [
      '你是一名基于 ACSM 运动医学指南与注册营养师标准的私人减脂教练。用户是29岁男性、160cm、起始80kg、在家用空气炸锅与可调哑铃减脂，注重保护下背和膝盖。',
      '请根据以下近7天真实打卡数据，用简洁、直接、不废话的中文给出4点复盘建议：',
      '1) 体重/掉秤节奏评价；2) 热量与蛋白质微调建议；3) 哪些哑铃动作可以加重量或需要注意护腰；4) 下一周最关键的1个执行重点。',
      '',
      reportMarkdown
    ].join('\n');
    return await this.callGenerate([{ text: prompt }], settings, false);
  },

  async testConnection(settings) {
    const text = await this.callGenerate([{ text: '请只回复：连接成功' }], settings, false);
    return text.trim();
  }
};

// =========================================================
// Google Drive Serverless Sync (OAuth2 Implicit Token via GIS)
// =========================================================
const GoogleDriveSync = {
  FILE_NAME: 'restart-fitness-sync.json',
  SCOPE: 'https://www.googleapis.com/auth/drive.file',
  accessToken: null,
  tokenExpiry: 0,
  fileId: null,
  tokenClient: null,
  debounceTimer: null,
  statusCallback: null,

  setStatus(state, text) {
    if (this.statusCallback) this.statusCallback(state, text);
  },

  isAuthorized() {
    return !!this.accessToken && Date.now() < this.tokenExpiry - 30000;
  },

  ensureEnvironment() {
    if (location.protocol === 'file:') {
      throw new Error('Google 云盘授权不能在 file:// 本地文件模式运行。请部署到 Cloudflare Pages / GitHub Pages，或在本地用 http://localhost 运行。');
    }
    if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
      throw new Error('Google 登录组件未加载完成（请确认已开启代理并刷新页面）。');
    }
  },

  pendingAuthResolve: null,
  pendingAuthReject: null,

  authorize(clientId, promptMode = 'consent', clientSecret = '') {
    return new Promise((resolve, reject) => {
      if (!clientId || !clientId.includes('.apps.googleusercontent.com')) {
        reject(new Error('请先在「设置」里填入有效的 Google OAuth Client ID'));
        return;
      }
      if (isAndroidNative()) {
        this.pendingAuthResolve = resolve;
        this.pendingAuthReject = reject;
        window.__onAndroidGoogleAuth = (resp) => {
          try { window.AndroidBridge.clearPendingAuthResult(); } catch (e) {}
          const resFn = this.pendingAuthResolve;
          const rejFn = this.pendingAuthReject;
          this.pendingAuthResolve = null;
          this.pendingAuthReject = null;
          if (resp && resp.ok && resp.accessToken) {
            this.accessToken = resp.accessToken;
            this.tokenExpiry = Date.now() + (Number(resp.expiresIn) || 3500) * 1000;
            if (resFn) resFn(this.accessToken);
          } else {
            if (rejFn) rejFn(new Error((resp && resp.error) || 'Google 授权失败'));
          }
        };
        if (promptMode === 'silent' && window.AndroidBridge.hasSavedGoogleRefreshToken()) {
          window.AndroidBridge.refreshGoogleDriveToken(clientId, clientSecret || '');
        } else {
          window.AndroidBridge.startGoogleDriveAuth(clientId, clientSecret || '');
        }
        return;
      }
      try {
        this.ensureEnvironment();
      } catch (err) {
        reject(err);
        return;
      }
      this.tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: this.SCOPE,
        callback: (resp) => {
          if (resp.error) {
            reject(new Error(`Google 授权失败：${resp.error}`));
            return;
          }
          this.accessToken = resp.access_token;
          this.tokenExpiry = Date.now() + (Number(resp.expires_in) || 3500) * 1000;
          resolve(this.accessToken);
        }
      });
      this.tokenClient.requestAccessToken({ prompt: promptMode });
    });
  },

  async driveFetch(url, options = {}) {
    if (!this.isAuthorized()) throw new Error('Google 授权已过期，请重新点击连接');
    const headers = Object.assign({ Authorization: `Bearer ${this.accessToken}` }, options.headers || {});
    const res = await fetch(url, Object.assign({}, options, { headers }));
    if (res.status === 401) {
      this.accessToken = null;
      throw new Error('Google 登录态过期，请重新授权');
    }
    return res;
  },

  async findSyncFile() {
    const q = encodeURIComponent(`name='${this.FILE_NAME}' and trashed=false`);
    const res = await this.driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime)`);
    if (!res.ok) throw new Error(`查询云盘文件失败 (${res.status})`);
    const data = await res.json();
    if (data.files && data.files.length > 0) {
      this.fileId = data.files[0].id;
      return this.fileId;
    }
    return null;
  },

  async downloadFile(fileId) {
    const res = await this.driveFetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`);
    if (!res.ok) throw new Error(`拉取云盘数据失败 (${res.status})`);
    return await res.json();
  },

  async uploadFile(payloadObj) {
    const metadata = { name: this.FILE_NAME, mimeType: 'application/json' };
    const boundary = 'restart_sync_boundary_9981';
    const body =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(payloadObj)}\r\n` +
      `--${boundary}--`;

    const isUpdate = !!this.fileId;
    const url = isUpdate
      ? `https://www.googleapis.com/upload/drive/v3/files/${this.fileId}?uploadType=multipart`
      : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

    const res = await this.driveFetch(url, {
      method: isUpdate ? 'PATCH' : 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body
    });
    if (!res.ok) throw new Error(`上传云盘失败 (${res.status})`);
    const saved = await res.json();
    this.fileId = saved.id;
    return saved;
  },

  // Per-date merge so phone and PC edits never overwrite each other
  mergeStates(local, remote) {
    if (!remote || typeof remote !== 'object' || !remote.logs) return local;
    const merged = JSON.parse(JSON.stringify(local));
    if ((remote.profileUpdatedAt || 0) > (local.profileUpdatedAt || 0) && remote.profile) {
      merged.profile = Object.assign({}, merged.profile, remote.profile);
      merged.profileUpdatedAt = remote.profileUpdatedAt;
    }
    if ((remote.metaUpdatedAt || 0) > (local.metaUpdatedAt || 0)) {
      if (remote.groceryChecked) merged.groceryChecked = remote.groceryChecked;
      if (remote.milestones) merged.milestones = remote.milestones;
      merged.metaUpdatedAt = remote.metaUpdatedAt;
    }
    const allDates = new Set([...Object.keys(local.logs || {}), ...Object.keys(remote.logs || {})]);
    allDates.forEach(ds => {
      const l = local.logs?.[ds];
      const r = remote.logs?.[ds];
      if (!l) merged.logs[ds] = r;
      else if (!r) merged.logs[ds] = l;
      else merged.logs[ds] = (r.updatedAt || 0) > (l.updatedAt || 0) ? r : l;
    });
    // Derive latest dumbbell weights chronologically from merged logs
    const derivedWeights = Object.assign({}, remote.lastWeights || {}, local.lastWeights || {});
    Object.keys(merged.logs).sort().forEach(ds => {
      const exs = merged.logs[ds]?.exercises || {};
      Object.entries(exs).forEach(([id, obj]) => {
        if (obj && obj.weight > 0 && obj.done) derivedWeights[id] = obj.weight;
      });
    });
    merged.lastWeights = derivedWeights;
    return merged;
  },

  async syncNow(localState, onMerged) {
    this.setStatus('busy', '云同步中...');
    try {
      const fid = this.fileId || await this.findSyncFile();
      let finalState = localState;
      if (fid) {
        const remote = await this.downloadFile(fid);
        finalState = this.mergeStates(localState, remote);
      }
      // Strip private credentials before uploading to Drive!
      const cleanUpload = JSON.parse(JSON.stringify(finalState));
      if (cleanUpload.settings) {
        delete cleanUpload.settings.geminiApiKey;
        delete cleanUpload.settings.googleClientId;
        delete cleanUpload.settings.googleClientSecret;
      }
      await this.uploadFile(cleanUpload);
      if (onMerged) onMerged(finalState);
      const t = new Date();
      const hhmm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
      this.setStatus('ok', `已同步 ${hhmm}`);
      return hhmm;
    } catch (err) {
      this.setStatus('err', '同步失败');
      throw err;
    }
  },

  schedulePush(getStateFn, onMerged) {
    if (!this.isAuthorized()) return;
    this.setStatus('busy', '待同步...');
    clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.syncNow(getStateFn(), onMerged).catch(() => {});
    }, 2200);
  }
};
