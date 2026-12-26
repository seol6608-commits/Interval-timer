/* Interval 1.5 — 6 cohesive themes, offline-first PWA, timer and PiP preview.
   Client-side only. Storage migration from interval.app.v1 keeps prior sessions and records. */
(() => {
  'use strict';

  // Keep the 1.1 storage key so previous local records and running sessions survive upgrades.
  const KEY = 'interval.app.v1.1';
  const THEMES = {
    white: { name:'화이트', desc:'밝고 명료한 기본 테마', bg:'#f3f4f6', shell:'#ffffff', side:'#f9fafb', card:'#ffffff', panel:'#f3f5f7', ink:'#243247', muted:'#7d899a', line:'#e3e8ee', accent:'#e98b50', pale:'#fff0e6', onAccent:'#ffffff', track:'#f7eae2' },
    ivory: { name:'아이보리', desc:'따뜻한 종이 색감', bg:'#f5f0e8', shell:'#fdfbf7', side:'#f4eee2', card:'#fffdf9', panel:'#f0eadf', ink:'#4b443c', muted:'#827568', line:'#e4d9cb', accent:'#b18a64', pale:'#eee0cd', onAccent:'#ffffff', track:'#e9dfd1' },
    sky: { name:'스카이', desc:'청량한 연한 블루', bg:'#eaf3fc', shell:'#f8fbff', side:'#edf5fc', card:'#ffffff', panel:'#e2effa', ink:'#284764', muted:'#617f9a', line:'#ccdeef', accent:'#5b91d5', pale:'#dcecfb', onAccent:'#ffffff', track:'#dce8f5' },
    sage: { name:'세이지', desc:'잔잔한 그린 톤', bg:'#eef5ee', shell:'#fafcf8', side:'#f0f7f0', card:'#ffffff', panel:'#e5efe6', ink:'#365448', muted:'#688074', line:'#d1e0d3', accent:'#71a38b', pale:'#e0f0e4', onAccent:'#173a2d', track:'#daecde' },
    lavender: { name:'라벤더', desc:'부드러운 퍼플 톤', bg:'#f0eef9', shell:'#fcfbff', side:'#f6f3fd', card:'#ffffff', panel:'#ece8fa', ink:'#494061', muted:'#7d7194', line:'#dfd6ee', accent:'#9984c9', pale:'#eee7fa', onAccent:'#ffffff', track:'#e6dff3' },
    peach: { name:'피치', desc:'화사한 살구빛', bg:'#fff0e8', shell:'#fffaf7', side:'#fff3eb', card:'#ffffff', panel:'#fce6d8', ink:'#584239', muted:'#8e756b', line:'#efdace', accent:'#e99370', pale:'#fde5d6', onAccent:'#4c2c1e', track:'#f7e0d2' }
  };
  const themeKeys = Object.keys(THEMES);
  const normalizeTheme = name => Object.prototype.hasOwnProperty.call(THEMES, name) ? name : 'white';
  const activePalette = () => THEMES[normalizeTheme(data.theme)];
  const LEGACY_KEY = 'interval.app.v1';
  const DEFAULTS = [
    { id: 'study', name: '기본 타이머', minutes: 15, repeats: 3 },
    { id: 'break', name: '짧은 휴식', minutes: 5, repeats: 1 },
    { id: 'focus', name: '집중 세션', minutes: 25, repeats: 4 }
  ];
  const $ = id => document.getElementById(id);
  const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
  const id = () => (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') ? crypto.randomUUID() : `p-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  // Integer seconds are canonical; the legacy minutes field is retained for compatibility.
  const MAX_DURATION_SEC = 720 * 60;
  const durationSeconds = p => {
    const raw = Number(p?.durationSec ?? Number(p?.minutes) * 60);
    return Number.isFinite(raw) && raw > 0 ? clamp(Math.round(raw), 1, MAX_DURATION_SEC) : 900;
  };
  const durationLabel = seconds => {
    const n = Math.max(0, Math.round(Number(seconds)||0));
    const m = Math.floor(n/60), sec = n%60;
    return [m ? `${m}분` : '', sec || !m ? `${sec}초` : ''].filter(Boolean).join(' ');
  };
  const copyPreset = p => ({ id: p.id, name: p.name, durationSec: durationSeconds(p), minutes: durationSeconds(p)/60, repeats: p.repeats, ...(p.temporary ? { temporary: true } : {}) });
  const safePreset = p => ({
    id: String(p?.id || id()),
    name: String(p?.name || '새 타이머').slice(0, 28),
    durationSec: durationSeconds(p),
    minutes: durationSeconds(p)/60,
    repeats: clamp(Math.round(Number(p?.repeats) || 1), 1, 99),
    ...(p?.temporary ? { temporary: true } : {})
  });
  const ALERT_MODES = { combo: '복합 경고', screen: '전체 화면 점멸', edge: '테두리 경고등', wave: '확장 파동', off: '사용 안 함' };
  const normalizeAlert = value => Object.prototype.hasOwnProperty.call(ALERT_MODES, value) ? value : 'combo';
  const createFresh = () => ({ presets: DEFAULTS.map(copyPreset), selected: 'study', records: [], session: null, lastResult: null, theme: 'white', alertMode: 'combo' });

  function restoreData() {
    let raw, wasLegacy = false;
    try {
      raw = JSON.parse(localStorage.getItem(KEY));
      if (!raw || !Array.isArray(raw.presets)) {
        raw = JSON.parse(localStorage.getItem(LEGACY_KEY));
        wasLegacy = !!(raw && Array.isArray(raw.presets));
      }
    } catch (_) { raw = null; }
    if (!raw || !Array.isArray(raw.presets)) return { data: createFresh(), migrated: false };

    const presets = raw.presets.map(safePreset);
    if (wasLegacy) {
      const starter = presets.find(p => p.id === 'study');
      if (starter?.name === '반복 공부') starter.name = '기본 타이머';
    }
    const selected = presets.some(p => p.id === raw.selected) ? raw.selected : (presets[0]?.id ?? null);
    const records = Array.isArray(raw.records) ? raw.records.filter(r => r && typeof r === 'object').slice(0, 500) : [];
    let session = null;
    if (raw.session && typeof raw.session === 'object') {
      const legacy = raw.session;
      const originalPreset = legacy.preset || presets.find(p => p.id === legacy.presetId) || presets.find(p => p.id === selected);
      if (originalPreset && Number.isFinite(Number(legacy.anchor)) && Number.isFinite(Number(legacy.elapsedMs))) {
        session = {
          presetId: String(legacy.presetId || originalPreset.id),
          preset: safePreset(originalPreset),
          startedAt: Number(legacy.startedAt) || Date.now(),
          anchor: Number(legacy.anchor),
          elapsedMs: Math.max(0, Number(legacy.elapsedMs)),
          running: !!legacy.running,
          totalSec: clamp(Number(legacy.totalSec) || durationSeconds(originalPreset) * originalPreset.repeats, 1, MAX_DURATION_SEC * 99),
          bonusSec: Math.max(0, Number(legacy.bonusSec) || 0),
          skippedSec: Math.max(0, Number(legacy.skippedSec) || 0),
          skips: Array.isArray(legacy.skips) ? legacy.skips.filter(e => Number.isInteger(e?.phase) && e.phase >= 1 && e.phase <= originalPreset.repeats).slice(0, originalPreset.repeats) : []
        };
      }
    }
    const lastResult = raw.lastResult?.preset ? {
      preset: safePreset(raw.lastResult.preset),
      completedAt: Number(raw.lastResult.completedAt) || Date.now(),
      totalSec: Math.max(0, Number(raw.lastResult.totalSec) || 0),
      completed: Number.isFinite(Number(raw.lastResult.completed)) ? Number(raw.lastResult.completed) : Number(raw.lastResult.preset?.repeats) || 0,
      skipped: Math.max(0, Number(raw.lastResult.skipped) || 0),
      actualSec: Math.max(0, Number(raw.lastResult.actualSec) || Number(raw.lastResult.totalSec) || 0),
      status: String(raw.lastResult.status || '완료')
    } : null;
    return { data: { presets, selected, records, session, lastResult, theme: normalizeTheme(raw.theme), alertMode: normalizeAlert(raw.alertMode) }, migrated: wasLegacy };
  }

  const restored = restoreData();
  const data = restored.data;
  let toastTimeout;
  let pipStream = null;
  let pipStatus = '시작 전';
  let previousDialogFocus = null;
  let draggedPresetId = null;
  let lastScreenTick = -1;
  let storageWarned = false;
  let alertTimer = null, alertStartedAt = 0, alertDuration = 3000, alertKind = 'off', alertLabel = '';
  let watchedSession = null, observedCompleted = 0;
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function stopRoundAlert() {
    clearTimeout(alertTimer);
    $('roundAlert').hidden = true;
    document.body.removeAttribute('data-round-alert');
    alertStartedAt = 0;
    alertKind = 'off';
  }
  function showRoundAlert(label, kind = data.alertMode, pulses = 3) {
    if (kind === 'off') return;
    // Never overlap or restart an active burst.
    if (alertStartedAt && Date.now() - alertStartedAt < alertDuration) {
      // A delayed tick may cross a short boundary during a burst. Update the label, not the flash cadence.
      alertLabel = label; $('alertMessage').textContent = label; return;
    }
    stopRoundAlert();
    alertLabel = label; alertKind = kind; alertStartedAt = Date.now();
    pulses = clamp(Math.round(pulses), 1, 3); alertDuration = pulses * 1000;
    document.body.style.setProperty('--alert-pulses', String(pulses));
    // Force a fresh CSS animation after a previous short burst.
    void $('roundAlert').offsetWidth;
    $('alertMessage').textContent = label;
    $('roundAlert').dataset.kind = kind;
    $('roundAlert').classList.toggle('preview', !$('dialogLayer').classList.contains('hidden'));
    $('roundAlert').hidden = false;
    document.body.dataset.roundAlert = kind;
    alertTimer = setTimeout(stopRoundAlert, alertDuration);
  }
  function syncRoundWatch(now = Date.now(), notify = true) {
    const s = data.session;
    if (!s) { watchedSession = null; observedCompleted = 0; return; }
    const completed = normalCompletions(s, Math.min(fullSeconds(s), virtualSeconds(s, now)));
    if (watchedSession !== s) { watchedSession = s; observedCompleted = completed; return; }
    if (completed > observedCompleted && notify) {
      const pip = $('pipVideo');
      const visible = !document.hidden || document.pictureInPictureElement === pip || pip.webkitPresentationMode === 'picture-in-picture';
      const last = virtualSeconds(s, now) + .0001 >= fullSeconds(s);
      if (visible) showRoundAlert(last ? '타이머 종료 · 정상 회차 완료!' : `${Math.min(s.preset.repeats, Math.floor(virtualSeconds(s, now) / durationSeconds(s.preset)))}회차 완료! · 다음 회차 시작`, data.alertMode, last ? 3 : Math.min(3,durationSeconds(s.preset)));
    }
    observedCompleted = completed;
  }
  function alertDialog() {
    openDialog(`<h3 id="dialogTitle">회차 알림 설정</h3><p class="help">정상 종료 시 최대 3초간 시각 효과를 표시합니다. 1~2초 반복은 회차 길이에 맞게 줄입니다. 수동 건너뛰기에는 발생하지 않습니다.</p>
      <div class="alert-options">${Object.entries(ALERT_MODES).map(([key,label]) => `<label class="alert-choice"><input type="radio" name="alertMode" value="${key}" ${key===data.alertMode?'checked':''}> <span>${label}</span></label>`).join('')}</div>
      <div class="dialog-foot"><button class="btn" id="closeDialog" type="button">취소</button><button class="btn" id="previewAlert" type="button">효과 체험</button><button class="btn primary" id="saveAlert" type="button">저장</button></div>`);
    const chosen = () => document.querySelector('input[name="alertMode"]:checked').value;
    $('previewAlert').addEventListener('click', () => { stopRoundAlert(); showRoundAlert('회차 완료! · 알림 미리보기', chosen()); });
    $('saveAlert').addEventListener('click', () => { data.alertMode = chosen(); stopRoundAlert(); save(); closeDialog(); toast('회차 알림 설정을 저장했습니다.'); });
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      return true;
    } catch (_) {
      if (!storageWarned) { storageWarned = true; toast('브라우저 저장소를 사용할 수 없습니다. 기록이 보존되지 않을 수 있습니다.'); }
      return false;
    }
  }
  function toast(text) {
    const el = $('toast');
    el.textContent = text;
    el.classList.remove('hidden');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => el.classList.add('hidden'), 3800);
  }
  const selected = () => data.presets.find(p => p.id === data.selected) || null;
  const current = () => data.session?.preset || data.lastResult?.preset || selected();
  const fullSeconds = s => s.totalSec + s.bonusSec;
  const elapsedSeconds = (s, now = Date.now()) => Math.max(0, s.elapsedMs + (s.running ? Math.max(0, now - s.anchor) : 0)) / 1000;
  const timeText = n => {
    const v = Math.max(0, Math.ceil(n));
    const h = Math.floor(v / 3600), m = Math.floor((v % 3600) / 60), s = v % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };
  const localDay = t => {
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  // Real elapsed time and virtual timeline position are deliberately separate.
  // Each skip advances only the virtual timeline; it never adds to actual study time.
  const virtualSeconds = (s, now = Date.now()) => elapsedSeconds(s, now) + (s.skippedSec || 0);
  const normalCompletions = (s, virtual) => clamp(
    (virtual + .0001 >= fullSeconds(s) ? s.preset.repeats : Math.min(s.preset.repeats - 1, Math.floor((virtual + .0001) / durationSeconds(s.preset)))) - (s.skips?.length || 0),
    0, s.preset.repeats - (s.skips?.length || 0)
  );
  function stats(now = Date.now()) {
    const p = current();
    if (!p) return null;
    const s = data.session;
    const done = !s && !!data.lastResult;
    const phaseDuration = durationSeconds(p);
    const total = s ? fullSeconds(s) : (done ? data.lastResult.totalSec : phaseDuration * p.repeats);
    const passed = s ? clamp(virtualSeconds(s, now), 0, total) : (done ? total : 0);
    const skipped = s ? (s.skips?.length || 0) : (done ? data.lastResult.skipped || 0 : 0);
    const completed = s ? normalCompletions(s, passed) : (done ? data.lastResult.completed : 0);
    const actual = s ? Math.min(elapsedSeconds(s, now), Math.max(0, total - (s.skippedSec || 0))) : (done ? data.lastResult.actualSec : 0);
    const phase = done || passed >= total ? p.repeats : Math.min(p.repeats, Math.floor(passed / phaseDuration) + 1);
    const phaseStart = (phase - 1) * phaseDuration;
    const phaseEnd = phase === p.repeats ? total : phase * phaseDuration;
    const leftPhase = done || passed >= total ? 0 : Math.max(0, phaseEnd - passed);
    const phasePct = done || passed >= total ? 1 : clamp((passed - phaseStart) / Math.max(1, phaseEnd - phaseStart), 0, 1);
    return { p, s, done, total, passed, skipped, completed, actual, phase, leftPhase,
      remaining: Math.max(0, total - passed), pct: total ? Math.round(passed * 100 / total) : 0,
      actualPct: total ? Math.round(actual * 100 / total) : 0, phasePct };
  }

  function recordSession(status, now = Date.now()) {
    const s = data.session;
    if (!s) return;
    const p = s.preset;
    const total = fullSeconds(s);
    const actual = Math.min(elapsedSeconds(s, now), Math.max(0, total - (s.skippedSec || 0)));
    const virtual = Math.min(total, virtualSeconds(s, now));
    if (actual < 1 && !(s.skips?.length) && status === '중단') return;
    const endTime = (status === '완료' || status === '일부 건너뜀') && s.running
      ? Math.min(now, Math.round(s.anchor + (total - (s.skippedSec || 0)) * 1000 - s.elapsedMs))
      : now;
    const record = {
      id: id(), name: p.name, minutes: durationSeconds(p)/60, durationSec: durationSeconds(p), repeats: p.repeats, ...(p.temporary ? {temporary:true} : {}),
      completed: normalCompletions(s, virtual), skipped: s.skips?.length || 0,
      skips: (s.skips || []).map(item => ({ phase:item.phase, actualSec:item.actualSec })),
      elapsedSec: Math.round(actual), start: s.startedAt, end: endTime, status
    };
    data.records.unshift(record);
    data.records = data.records.slice(0, 500);
  }

  function finalizeSession(now = Date.now()) {
    const s = data.session;
    if (!s) return;
    const status = (s.skips?.length || 0) ? '일부 건너뜀' : '완료';
    const actual = Math.min(elapsedSeconds(s, now), Math.max(0, fullSeconds(s) - (s.skippedSec || 0)));
    const completed = normalCompletions(s, fullSeconds(s));
    recordSession(status, now);
    data.lastResult = { preset: copyPreset(s.preset), completedAt: now, totalSec: fullSeconds(s),
      completed, skipped: s.skips?.length || 0, actualSec: actual, status };
    data.session = null;
    if (!selected()) data.selected = data.presets[0]?.id ?? null;
    save(); renderPresets(); render(true);
    toast(status === '완료' ? '모든 회차가 완료되었습니다. 기록이 저장되었습니다.' : '세션이 종료되었습니다. 건너뛴 회차와 실제 시간이 기록되었습니다.');
  }
  function finishIfNeeded() {
    const s = data.session;
    if (!s || !s.running) return;
    syncRoundWatch();
    if (virtualSeconds(s) < fullSeconds(s)) return;
    finalizeSession();
  }

  function skipPhase() {
    finishIfNeeded();
    const s = data.session;
    if (!s || s.preset.repeats === 1) return;
    const x = stats();
    if (!x || x.done || x.leftPhase <= 0) return;
    if (x.phase === s.preset.repeats) {
      openDialog(`<h3 id="dialogTitle">마지막 회차 건너뛰기</h3>
        <p class="help">현재 마지막 회차를 건너뛰면 타이머가 종료됩니다. 이 회차는 <strong>정상 완료가 아닌 건너뜀</strong>으로 기록되며, 실제 실행한 시간만 저장됩니다.</p>
        <div class="dialog-foot"><button class="btn" id="closeDialog" type="button">취소</button><button class="btn primary" id="confirmLastSkip" type="button">건너뛰고 종료</button></div>`);
      $('confirmLastSkip').addEventListener('click', () => { closeDialog(); applySkip(); });
      return;
    }
    applySkip();
  }
  function applySkip() {
    finishIfNeeded();
    const s = data.session;
    if (!s) return;
    const now = Date.now();
    const x = stats(now);
    if (!x || x.leftPhase <= 0) return;
    const phaseAlreadySpent = x.passed - (x.phase - 1) * durationSeconds(s.preset);
    s.skips ||= [];
    if (s.skips.some(e => e.phase === x.phase)) return;
    s.skips.push({ phase: x.phase, actualSec: Math.max(0, Math.round(phaseAlreadySpent)) });
    s.skippedSec = (s.skippedSec || 0) + x.leftPhase;
    syncRoundWatch(now, false);
    if (virtualSeconds(s, now) + .001 >= fullSeconds(s)) {
      finalizeSession(now);
    } else {
      save(); render(true); drawPip();
      toast(`${x.phase}회차를 건너뛰었습니다. ${x.phase + 1}회차로 이동했습니다.`);
    }
  }

  function beginSession(p, now = Date.now()) {
    stopRoundAlert();
    data.lastResult = null;
    data.session = { presetId: p.id, preset: copyPreset(p), startedAt: now, anchor: now, elapsedMs: 0, running: true, totalSec: durationSeconds(p) * p.repeats, bonusSec: 0, skippedSec: 0, skips: [] };
    syncRoundWatch(now, false);
  }
  function startPause() {
    finishIfNeeded();
    const now = Date.now();
    if (!data.session) {
      if (data.lastResult?.preset?.temporary) return quickStartDialog();
      const p = selected();
      if (!p) return toast('먼저 타이머를 추가해주세요.');
      beginSession(p, now);
    } else if (data.session.running) {
      data.session.elapsedMs += Math.max(0, now - data.session.anchor);
      data.session.running = false;
    } else {
      data.session.anchor = now;
      data.session.running = true;
    }
    save(); render(true);
  }
  function reset() {
    finishIfNeeded(); stopRoundAlert();
    if (data.session) recordSession('중단');
    data.session = null;
    data.lastResult = null;
    save(); renderPresets(); render(true);
    toast('타이머를 초기화했습니다. 진행된 시간은 중단 기록으로 남겼습니다.');
  }
  function addMinute() {
    if (!data.session) return toast('타이머를 시작한 뒤 1분을 추가할 수 있습니다.');
    data.session.bonusSec += 60;
    save(); render(true); toast('마지막 회차에 1분을 추가했습니다.');
  }

  function choosePreset(presetId) {
    finishIfNeeded();
    if (data.session?.presetId === presetId) return;
    if (!data.session && data.selected === presetId && !data.lastResult) return;
    if (data.session && !window.confirm('현재 타이머를 중단하고 다른 타이머를 선택할까요?\n진행된 시간은 중단 기록으로 남습니다.')) return;
    if (data.session) recordSession('중단');
    stopRoundAlert();
    data.session = null;
    data.lastResult = null;
    data.selected = presetId;
    save(); renderPresets(); render(true);
  }

  function renderPresets() {
    const list = $('presets');
    list.textContent = '';
    $('presetCount').textContent = `${data.presets.length}개`;
    if (!data.presets.length) {
      list.innerHTML = '<div class="empty-presets">저장된 타이머가 없습니다.<br>위의 <strong>새로운 타이머</strong>를 눌러 추가하세요.</div>';
      return;
    }
    for (const p of data.presets) {
      const row = document.createElement('div');
      row.className = 'preset' + ((data.session ? data.session.presetId : data.lastResult?.preset?.temporary ? null : data.selected) === p.id ? ' active' : '');
      row.dataset.id = p.id;
      row.draggable = true;
      row.innerHTML = `<button type="button" class="preset-main" aria-label="${escapeHtml(p.name)} 선택"><span class="dot"></span><span class="ptext"><span class="pname">${escapeHtml(p.name)}</span><span class="sub">${p.repeats===1?`${durationLabel(durationSeconds(p))} · 단일`:`${durationLabel(durationSeconds(p))} × ${p.repeats}회`}</span></span></button><button type="button" class="preset-menu" aria-label="${escapeHtml(p.name)} 관리: 수정, 복제, 삭제, 순서 변경">⋯</button>`;
      row.querySelector('.preset-main').addEventListener('click', () => choosePreset(p.id));
      row.querySelector('.preset-menu').addEventListener('click', () => presetActions(p.id));
      row.addEventListener('dragstart', e => {
        draggedPresetId = p.id;
        row.classList.add('dragging');
        if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', p.id); }
      });
      row.addEventListener('dragend', () => { draggedPresetId = null; row.classList.remove('dragging'); document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over')); });
      row.addEventListener('dragover', e => { e.preventDefault(); row.classList.add('drag-over'); if(e.dataTransfer) e.dataTransfer.dropEffect='move'; });
      row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
      row.addEventListener('drop', e => {
        e.preventDefault(); row.classList.remove('drag-over');
        const from = draggedPresetId || e.dataTransfer?.getData('text/plain');
        reorderTo(from, p.id);
      });
      list.appendChild(row);
    }
  }

  function movePreset(presetId, amount) {
    const i = data.presets.findIndex(p => p.id === presetId);
    if (i < 0) return;
    const j = clamp(i + amount, 0, data.presets.length - 1);
    if (j === i) return;
    const [preset] = data.presets.splice(i, 1);
    data.presets.splice(j, 0, preset);
    save(); renderPresets(); toast('타이머 순서를 변경했습니다.');
  }
  function reorderTo(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return;
    const start = data.presets.findIndex(p => p.id === fromId), dest = data.presets.findIndex(p => p.id === toId);
    if (start < 0 || dest < 0) return;
    const [preset] = data.presets.splice(start, 1);
    data.presets.splice(dest, 0, preset);
    save(); renderPresets(); toast('타이머 순서를 변경했습니다.');
  }

  function openDialog(html, focusSelector = '#closeDialog') {
    previousDialogFocus = document.activeElement;
    $('dialog').innerHTML = html;
    $('dialogLayer').classList.remove('hidden');
    $('closeDialog')?.addEventListener('click', closeDialog);
    requestAnimationFrame(() => $(focusSelector.replace('#', ''))?.focus() || $('closeDialog')?.focus());
  }
  function closeDialog() {
    if ($('roundAlert').classList.contains('preview')) stopRoundAlert();
    $('dialogLayer').classList.add('hidden');
    $('dialog').textContent = '';
    if (previousDialogFocus?.isConnected) previousDialogFocus.focus();
    previousDialogFocus = null;
  }
  $('dialogLayer').addEventListener('click', e => { if (e.target === $('dialogLayer')) closeDialog(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('dialogLayer').classList.contains('hidden')) closeDialog(); });

  function modeFields(p) {
    const repeat = p.repeats > 1, duration = durationSeconds(p);
    return `<fieldset class="mode-field"><legend>실행 모드</legend><div class="mode-toggle">
      <label><input type="radio" name="timerMode" value="single" ${repeat?'':'checked'}><span>단일 모드</span></label>
      <label><input type="radio" name="timerMode" value="repeat" ${repeat?'checked':''}><span>반복 모드</span></label></div></fieldset>
      <div class="duration-label" id="minutesLabel">${repeat?'회차당 시간':'타이머 시간'}</div>
      <div class="duration-fields"><div class="field"><label for="pMinutes">분</label><input id="pMinutes" type="number" inputmode="numeric" min="0" max="720" step="1" value="${Math.floor(duration/60)}"></div>
      <div class="field"><label for="pSeconds">초</label><input id="pSeconds" type="number" inputmode="numeric" min="0" max="59" step="1" value="${duration%60}"></div></div>
      <div class="field" id="repeatField" ${repeat?'':'hidden'}><label for="pRepeats">반복 횟수 (회)</label><input id="pRepeats" type="number" inputmode="numeric" min="2" max="99" step="1" value="${repeat?p.repeats:3}" ${repeat?'required':'disabled'}></div>
      <div class="timer-total">총 실행 시간 <strong id="timerTotal"></strong></div>`;
  }
  function bindModeFields() {
    const isRepeat = () => document.querySelector('input[name="timerMode"]:checked').value === 'repeat';
    const values = () => {
      const minutes = Number($('pMinutes').value), seconds = Number($('pSeconds').value);
      const durationSec = Number.isInteger(minutes) && minutes >= 0 && minutes <= 720 && Number.isInteger(seconds) && seconds >= 0 && seconds <= 59 ? minutes*60+seconds : NaN;
      return { durationSec, repeats: isRepeat()?Number($('pRepeats').value):1 };
    };
    const sync = () => {
      const repeat = isRepeat();
      $('repeatField').hidden = !repeat; $('pRepeats').disabled = !repeat; $('pRepeats').required = repeat;
      $('minutesLabel').textContent = repeat?'회차당 시간':'타이머 시간';
      const {durationSec,repeats} = values();
      $('timerTotal').textContent = validTimer(durationSec,repeats) ? durationLabel(durationSec*repeats) : '—';
    };
    document.querySelectorAll('input[name="timerMode"]').forEach(el=>el.addEventListener('change',sync));
    $('pMinutes').addEventListener('input',sync); $('pSeconds').addEventListener('input',sync); $('pRepeats').addEventListener('input',sync); sync();
    return values;
  }
  const validTimer = (durationSec,repeats) => Number.isInteger(durationSec) && durationSec>=1 && durationSec<=MAX_DURATION_SEC && Number.isInteger(repeats) && repeats>=1 && repeats<=99;
  function quickStartDialog() {
    openDialog(`<h3 id="dialogTitle">⚡ 빠른 시작</h3><p class="help">목록에 타이머를 추가하지 않고 즉시 실행합니다. 실행 기록은 유지됩니다.</p>
      <form id="quickForm"><div class="field"><label for="pName">타이머 이름 (선택)</label><input id="pName" maxlength="28" autocomplete="off" placeholder="일회성 타이머"></div>
      ${modeFields({minutes:15,repeats:1})}
      <div class="dialog-foot"><button class="btn" type="button" id="closeDialog">취소</button><button class="btn primary" type="submit">▶ 바로 시작</button></div></form>`, '#pMinutes');
    const values = bindModeFields();
    $('quickForm').addEventListener('submit', e => {
      e.preventDefault();
      const {durationSec,repeats} = values();
      if (!validTimer(durationSec,repeats)) return toast('시간과 반복 횟수를 확인해주세요.');
      finishIfNeeded();
      if (data.session && !window.confirm('현재 타이머를 중단하고 빠른 시작을 실행할까요? 진행된 시간은 기록으로 남습니다.')) return;
      if (data.session) recordSession('중단');
      const name = $('pName').value.trim() || '일회성 타이머';
      closeDialog(); beginSession({id:id(), name, durationSec, minutes:durationSec/60, repeats, temporary:true});
      save(); renderPresets(); render(true); drawPip();
    });
  }
  function editPreset(presetId = null) {
    const original = data.presets.find(p => p.id === presetId);
    const editing = !!original;
    const p = original || { name: '', minutes: 15, repeats: 1 };
    openDialog(`<h3 id="dialogTitle">${editing ? '타이머 수정' : '새 타이머 추가'}</h3>
      <p class="help">단일 실행 또는 반복 실행을 선택합니다.${editing && data.session?.presetId === p.id ? '<br>진행 중인 타이머에는 수정 내용이 적용되지 않고, 다음 실행부터 적용됩니다.' : ''}</p>
      <form id="presetForm">
        <div class="field"><label for="pName">타이머 이름</label><input id="pName" required maxlength="28" autocomplete="off" placeholder="예: 수학 공부" value="${escapeHtml(p.name)}"></div>
        ${modeFields(p)}
        <div class="dialog-foot"><button type="button" class="btn" id="closeDialog">취소</button><button type="submit" class="btn primary">${editing ? '변경 저장' : '타이머 추가'}</button></div>
      </form>`, '#pName');
    const values = bindModeFields();
    $('presetForm').addEventListener('submit', e => {
      e.preventDefault();
      const name = $('pName').value.trim();
      const {durationSec,repeats} = values();
      if (!name || !validTimer(durationSec,repeats)) return toast('이름, 회차 시간(1초~720분), 반복 횟수(2~99회)를 확인해주세요.');
      if (editing) Object.assign(original, { name, durationSec, minutes:durationSec/60, repeats });
      else {
        const next = { id: id(), name, durationSec, minutes:durationSec/60, repeats };
        data.presets.push(next);
        if (!data.session) { data.selected = next.id; data.lastResult = null; }
      }
      save(); renderPresets(); render(true); closeDialog();
      toast(editing ? '타이머 설정을 저장했습니다.' : '새 타이머를 추가했습니다.');
    });
  }

  function duplicatePreset(presetId) {
    const i = data.presets.findIndex(p => p.id === presetId);
    if (i < 0) return;
    const source = data.presets[i];
    const copy = { ...copyPreset(source), id: id(), name: `${source.name.slice(0, 23)} 복사본` };
    data.presets.splice(i + 1, 0, copy);
    if (!data.session) { data.selected = copy.id; data.lastResult = null; }
    save(); closeDialog(); renderPresets(); render(true); toast('타이머를 복제했습니다.');
  }

  function presetActions(presetId) {
    const p = data.presets.find(p => p.id === presetId);
    if (!p) return;
    const i = data.presets.indexOf(p);
    openDialog(`<h3 id="dialogTitle">타이머 관리</h3>
      <p class="help"><strong>${escapeHtml(p.name)}</strong><br>${durationLabel(durationSeconds(p))} × ${p.repeats}회</p>
      <div class="row-label">수정 · 복제 · 삭제</div>
      <div class="action-grid">
        <button id="actionEdit" class="action" type="button">✎ 수정<span class="hint">시간·이름·횟수 변경</span></button>
        <button id="actionCopy" class="action" type="button">▢ 복제<span class="hint">동일 설정으로 추가</span></button>
        <button id="actionUp" class="action" type="button" ${i === 0 ? 'disabled' : ''}>↑ 위로<span class="hint">목록 순서 변경</span></button>
        <button id="actionDown" class="action" type="button" ${i === data.presets.length - 1 ? 'disabled' : ''}>↓ 아래로<span class="hint">목록 순서 변경</span></button>
        <button id="actionDelete" class="action danger" type="button" style="grid-column:1/-1">⌫ 삭제<span class="hint">기록은 남기고 프리셋만 제거</span></button>
      </div><div class="dialog-foot"><button class="btn" id="closeDialog">닫기</button></div>`);
    $('actionEdit').addEventListener('click', () => editPreset(presetId));
    $('actionCopy').addEventListener('click', () => duplicatePreset(presetId));
    $('actionUp').addEventListener('click', () => { movePreset(presetId, -1); closeDialog(); });
    $('actionDown').addEventListener('click', () => { movePreset(presetId, 1); closeDialog(); });
    $('actionDelete').addEventListener('click', () => confirmDelete(presetId));
  }

  function confirmDelete(presetId) {
    const p = data.presets.find(x => x.id === presetId);
    if (!p) return closeDialog();
    const isActive = data.session?.presetId === presetId;
    openDialog(`<h3 id="dialogTitle" class="danger-text">타이머 삭제</h3>
      <p class="help"><strong>${escapeHtml(p.name)}</strong>을(를) 목록에서 삭제하시겠습니까?</p>
      <div class="muted-detail">• 과거 기록은 삭제되지 않습니다.<br>• ${isActive ? '현재 실행 중인 타이머는 그대로 계속 작동합니다.' : '다른 타이머에는 영향을 주지 않습니다.'}<br>• 삭제한 프리셋 설정은 복구되지 않습니다.</div>
      <div class="dialog-foot"><button class="btn" id="closeDialog" type="button">취소</button><button class="btn danger-btn" id="confirmDelete" type="button">삭제하기</button></div>`);
    $('confirmDelete').addEventListener('click', () => {
      data.presets = data.presets.filter(x => x.id !== presetId);
      if (data.selected === presetId) data.selected = isActive ? null : (data.presets[0]?.id ?? null);
      // Session owns an immutable snapshot, so deletion does not stop its countdown.
      save(); closeDialog(); renderPresets(); render(true);
      toast('타이머를 삭제했습니다. 기존 기록은 유지됩니다.');
    });
  }

  function renderRecordSummary() {
    const day = localDay(Date.now());
    const rows = data.records.filter(r => localDay(r.start) === day);
    const total = rows.reduce((sum, r) => sum + (Number(r.elapsedSec) || 0), 0);
    $('recordSum').textContent = rows.length ? `${rows.length}세션 · ${durationLabel(total)} 기록` : '아직 기록이 없습니다';
  }

  function render(force = false) {
    const tick = Math.floor(Date.now() / 200);
    if (!force && lastScreenTick === tick) return;
    lastScreenTick = tick;
    const x = stats();
    const circle = 2 * Math.PI * 146;
    $('dialProgress').style.strokeDasharray = String(circle);
    $('skipPhase').hidden = !x || x.p.repeats === 1;
    $('editSelected').disabled = !!x?.p.temporary || !(data.presets.some(p => p.id === (data.session?.presetId || data.selected)));
    if (!x) {
      $('currentName').textContent = '타이머가 없습니다';
      $('currentSpec').textContent = '왼쪽에서 새로운 타이머를 추가하세요';
      $('clock').textContent = '--:--'; $('phase').textContent = '설정 대기';
      $('finish').textContent = '새 타이머를 만들어 시작하세요';
      $('completeCount').textContent = '0 / 0'; $('totalLeft').textContent = '00:00';
      $('roundSummary').textContent = '0회 · 0회'; $('actualTime').textContent = '실제 실행 00:00';
      $('pct').textContent = '0%'; $('progressBar').style.width = '0%';
      $('dialProgress').style.strokeDashoffset = String(circle);
      $('startPause').disabled = true; $('startPause').textContent = '▶ 시작';
      $('reset').disabled = true; $('addMinute').disabled = true; $('skipPhase').disabled = true;
      $('stateBadge').textContent = '대기'; $('stateBadge').className = 'state-chip paused';
      $('status').textContent = '타이머 추가는 왼쪽의 ＋ 버튼에서 할 수 있습니다.';
      renderRecordSummary(); return;
    }
    const { p, s, done } = x;
    $('currentName').textContent = p.name;
    $('currentSpec').textContent = `${p.temporary?'일회성 · ':''}${p.repeats===1?`단일 모드 · ${durationLabel(durationSeconds(p))}`:`${durationLabel(durationSeconds(p))} × ${p.repeats}회 · 기본 ${durationLabel(durationSeconds(p)*p.repeats)}`}`;
    $('clock').textContent = timeText(x.leftPhase);
    $('phase').textContent = `${x.phase} / ${p.repeats}회차`;
    $('finish').textContent = done ? (data.lastResult?.skipped ? '건너뛴 회차 포함 · 종료' : '모든 회차 완료') : s?.running
      ? `종료 예정 ${new Date(Date.now() + x.remaining * 1000).toLocaleTimeString('ko-KR', { hour:'2-digit', minute:'2-digit' })}`
      : s ? '일시정지 중' : '시작 대기 중';
    $('completeCount').textContent = `${x.completed} / ${p.repeats}`;
    $('roundSummary').textContent = `${x.completed}회 · ${x.skipped}회`;
    $('actualTime').textContent = `실제 실행 ${timeText(Math.floor(x.actual))} · 시간 달성률 ${x.actualPct}%`;
    $('totalLeft').textContent = timeText(x.remaining);
    $('pct').textContent = `${x.pct}%`;
    $('progressBar').style.width = `${x.pct}%`;
    $('dialProgress').style.strokeDashoffset = String(circle * (1 - x.phasePct));
    $('startPause').disabled = !s && !selected() && !p.temporary;
    $('startPause').textContent = s?.running ? 'Ⅱ 일시정지' : s ? '▶ 재개' : p.temporary ? '⚡ 빠른 시작' : '▶ 시작';
    $('reset').disabled = !s && !done;
    $('addMinute').disabled = !s;
    $('skipPhase').disabled = !s || p.repeats===1;
    $('stateBadge').textContent = done ? (data.lastResult?.skipped ? '부분 완료' : '완료') : s?.running ? '진행 중' : s ? '일시정지' : '대기';
    $('stateBadge').className = 'state-chip' + (done ? ' done' : (s?.running ? '' : ' paused'));
    $('status').textContent = done ? '종료 기록이 저장되었습니다. 다시 시작하려면 시작 버튼을 누르세요.'
      : s?.running ? '실제 시각을 기준으로 시간과 회차를 계산합니다.'
      : s ? '정지된 시간은 경과 시간에 포함되지 않습니다.'
      : '시작 버튼을 눌러 타이머를 실행하세요.';
    renderRecordSummary();
  }

  function recordsDialog() {
    const rows = data.records.map(r => {
      const start = Number(r.start) || Date.now();
      const dt = new Date(start).toLocaleString('ko-KR', { month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit' });
      return `<div class="record-row"><div><div class="record-title">${escapeHtml(r.name || '타이머')}</div><div class="record-sub">${escapeHtml(dt)} · ${durationLabel(r.durationSec ?? Number(r.minutes)*60)} × ${Number(r.repeats)||0}회 · 실제 ${timeText(Number(r.elapsedSec)||0)}<br>정상 완료 ${Number(r.completed)||0}/${Number(r.repeats)||0} · 건너뜀 ${Number(r.skipped)||0}회</div></div><span class="tag ${r.status === '완료' ? '' : 'partial'}">${escapeHtml(r.status || '기록')}</span></div>`;
    }).join('');
    openDialog(`<h3 id="dialogTitle">타이머 기록</h3><p class="help">완료·중단한 세션을 현재 기기에 저장합니다. 삭제한 프리셋의 기록도 유지됩니다.</p>
      <div style="max-height:48vh;overflow:auto">${rows || '<p style="color:#8793a3">아직 저장된 기록이 없습니다.</p>'}</div>
      <div class="dialog-foot"><button class="btn" id="csvExport" type="button" ${data.records.length ? '' : 'disabled'}>CSV 내보내기</button><button class="btn primary" id="closeDialog" type="button">닫기</button></div>`);
    $('csvExport').addEventListener('click', exportCSV);
  }
  function exportCSV() {
    const headers = ['상태', '타이머', '시작시각', '종료시각', '설정분', '반복횟수', '완료횟수', '실제초', '건너뛴횟수', '건너뛴회차정보', '설정초'];
    const rows = data.records.map(r => [r.status, r.name, new Date(r.start).toISOString(), new Date(r.end).toISOString(), r.minutes, r.repeats, r.completed, r.elapsedSec, Number(r.skipped)||0, (r.skips||[]).map(e => `${e.phase}회차:${e.actualSec}초`).join('; '), r.durationSec ?? Math.round(Number(r.minutes)*60)]);
    const csv = [headers, ...rows].map(row => row.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'Interval-records.csv'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function roundRect(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, width, height, radius);
    else ctx.rect(x, y, width, height);
  }
  function drawPip() {
    const canvas = $('pipCanvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const x = stats();
    const p = x?.p;
    const palette = activePalette();
    ctx.fillStyle = palette.shell; ctx.fillRect(0, 0, 640, 360);
    ctx.textAlign = 'left'; ctx.fillStyle = palette.ink;
    ctx.font = '600 32px -apple-system, sans-serif'; ctx.fillText('Interval', 52, 70);
    if (!x) {
      ctx.textAlign = 'center'; ctx.font = 'bold 48px -apple-system, sans-serif'; ctx.fillText('타이머 없음', 320, 211);
      return;
    }
    ctx.textAlign = 'right'; ctx.fillStyle = palette.accent;
    ctx.font = '600 29px -apple-system, sans-serif'; ctx.fillText(`${x.phase} / ${p.repeats}회차`, 590, 70);
    ctx.textAlign = 'center'; ctx.fillStyle = palette.ink;
    ctx.font = 'bold 112px -apple-system, sans-serif'; ctx.fillText(timeText(x.leftPhase), 320, 228);
    ctx.fillStyle = palette.track; roundRect(ctx, 52, 291, 536, 11, 6); ctx.fill();
    ctx.fillStyle = palette.accent; const width = 536 * x.phasePct;
    if (width > 0) { roundRect(ctx, 52, 291, Math.max(3, width), 11, 6); ctx.fill(); }
    const alertElapsed = Date.now() - alertStartedAt;
    if (alertStartedAt && alertElapsed < alertDuration) {
      const fraction = (alertElapsed % 1000) / 1000;
      const pulse = reducedMotion() ? 0 : Math.max(0, Math.sin(fraction * Math.PI));
      ctx.save();
      if (alertKind === 'screen' || alertKind === 'combo') { ctx.globalAlpha = pulse * .43; ctx.fillStyle = '#ffb34b'; ctx.fillRect(0,0,640,360); }
      if (alertKind === 'edge' || alertKind === 'combo') { ctx.globalAlpha=pulse; ctx.strokeStyle='#f18a21'; ctx.lineWidth=18; ctx.strokeRect(9,9,622,342); }
      if ((alertKind==='wave'||alertKind==='combo') && !reducedMotion()) { ctx.globalAlpha=1-fraction; ctx.strokeStyle='#f18a21'; ctx.lineWidth=10; ctx.beginPath(); ctx.arc(320,180,65+fraction*290,0,Math.PI*2); ctx.stroke(); }
      ctx.globalAlpha=1; ctx.fillStyle='#a94d18'; ctx.fillRect(0,0,640,40);
      ctx.fillStyle='#fff'; ctx.font='600 22px -apple-system,sans-serif'; ctx.textAlign='center'; ctx.fillText(alertLabel,320,28); ctx.restore();
    }
  }
  function pipInfo() {
    const video = $('pipVideo');
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    return {
      standalone,
      canvas: typeof $('pipCanvas').captureStream === 'function',
      webkit: typeof video.webkitSetPresentationMode === 'function',
      standard: typeof video.requestPictureInPicture === 'function',
      mode: video.webkitPresentationMode || '미확인'
    };
  }
  function pipDialog(message = '') {
    const info = pipInfo();
    openDialog(`<h3 id="dialogTitle">PiP 미니 타이머</h3>
      <p class="help">아이패드 Safari에서 실행한 뒤 다른 앱으로 이동해 시간과 회차가 갱신되는지 확인해주세요.</p>
      <canvas id="pipPreview" class="pip-preview" width="640" height="360"></canvas>
      <div class="diagnostic">${message ? `<b>${escapeHtml(message)}</b><br>` : ''}환경: ${info.standalone ? '홈 화면 앱(PWA)' : 'Safari / 브라우저'}<br>
      Canvas 영상: ${info.canvas ? '지원' : '미지원'} · Safari PiP: ${info.webkit ? '지원 API 존재' : 'API 없음'}<br>표준 PiP: ${info.standard ? 'API 존재' : 'API 없음'}<br>상태: ${escapeHtml(pipStatus)}</div>
      <p class="tip">PiP는 영상 표시 기능입니다. 다른 앱에서 초 단위 갱신이 계속되는지 실제 아이패드에서 확인해주세요. 미니 화면에는 별도의 HTML 조작 버튼을 넣지 않았습니다.</p>
      <div class="dialog-foot"><button type="button" class="btn" id="closeDialog">닫기</button><button type="button" class="btn primary" id="launchPip">PiP 실행</button></div>`);
    drawPip(); $('pipPreview').getContext('2d').drawImage($('pipCanvas'), 0, 0);
    $('launchPip').addEventListener('click', launchPip);
  }
  async function launchPip() {
    const video = $('pipVideo'); const canvas = $('pipCanvas');
    if (typeof canvas.captureStream !== 'function') { pipStatus = 'Canvas captureStream 미지원'; pipDialog(pipStatus); return; }
    try {
      drawPip();
      if (!pipStream) { pipStream = canvas.captureStream(5); video.srcObject = pipStream; }
      video.muted = true; video.playsInline = true;
      await video.play();
      const isSafariSupported = video.webkitSupportsPresentationMode?.('picture-in-picture') === true;
      if (isSafariSupported) {
        video.webkitSetPresentationMode('picture-in-picture');
        pipStatus = 'Safari PiP 진입 요청 완료';
        toast('PiP 실행을 요청했습니다. 작은 창이 나타나는지 확인하세요.');
      } else if (typeof video.requestPictureInPicture === 'function' && document.pictureInPictureEnabled) {
        await video.requestPictureInPicture(); pipStatus = '표준 PiP 진입 완료'; toast('PiP를 실행했습니다.');
      } else { pipStatus = '현재 환경에서는 PiP 실행 불가'; toast('현재 환경에서 PiP를 지원하지 않습니다.'); }
      if (!$('dialogLayer').classList.contains('hidden')) pipDialog();
    } catch (err) {
      pipStatus = `실패: ${err.name || 'Error'} — ${err.message || '알 수 없는 오류'}`;
      pipDialog(pipStatus);
    }
  }

  function applyTheme() {
    const t = activePalette();
    const root = document.documentElement;
    const vars = { 'app-bg': t.bg, 'shell': t.shell, 'sidebar': t.side, 'card': t.card,
      'panel': t.panel, 'ink': t.ink, 'muted': t.muted, 'line': t.line,
      'accent': t.accent, 'accent-pale': t.pale, 'accent-text': t.onAccent,
      'track': t.track };
    for (const [name, value] of Object.entries(vars)) root.style.setProperty(`--${name}`, value);
    root.dataset.theme = normalizeTheme(data.theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.shell);
    $('themeName').textContent = t.name;
    $('themeButton').setAttribute('aria-label', `테마 선택 (현재 ${t.name})`);
    $('mobileThemeButton').setAttribute('aria-label', `테마 선택 (현재 ${t.name})`);
    drawPip();
  }
  function themeDialog() {
    const options = themeKeys.map(key => {
      const t = THEMES[key], isActive = normalizeTheme(data.theme) === key;
      return `<button type="button" class="theme-option${isActive ? ' selected' : ''}" data-theme="${key}" aria-pressed="${isActive}">
        <span class="theme-sample" style="background:${t.shell};border-color:${t.line}">
          <span class="theme-mini-panel" style="background:${t.panel}">
            <span class="theme-mini-line" style="background:${t.ink}"></span>
            <span class="theme-mini-line half" style="background:${t.muted}"></span>
          </span>
          <span class="theme-mini-accent" style="background:${t.accent}"></span>
        </span><span class="theme-option-title">${t.name}${isActive ? ' ✓' : ''}</span>
        <span class="theme-option-desc">${t.desc}</span>
      </button>`;
    }).join('');
    openDialog(`<h3 id="dialogTitle">테마 선택</h3>
      <p class="help">테마를 선택하면 배경·버튼·진행 링·프리셋·PiP가 모두 함께 변경됩니다.</p>
      <div class="theme-grid">${options}</div>
      <div class="dialog-foot"><button class="btn" id="closeDialog" type="button">닫기</button></div>`);
    document.querySelectorAll('.theme-option').forEach(button => button.addEventListener('click', () => {
      data.theme = normalizeTheme(button.dataset.theme);
      applyTheme(); save(); closeDialog();
      toast(`${activePalette().name} 테마가 적용되었습니다.`);
    }));
  }

  // Offline shell readiness is about cached assets, not current connectivity.
  async function updateOfflineStatus() {
    const el = $('offlineStatus');
    if (!el) return;
    if (!('serviceWorker' in navigator) || !('caches' in window)) {
      el.textContent = '오프라인 설치 미지원 환경'; el.dataset.state = 'warn'; return;
    }
    try {
      const cache = await caches.open('interval-shell-1.5.0');
      const must = ['./index.html', './styles.css?v=1.5.0', './app.js?v=1.5.0'];
      const checks = await Promise.all(must.map(path => cache.match(path)));
      const ready = checks.every(Boolean);
      el.textContent = ready ? '오프라인 사용 준비 완료' : '오프라인 파일 저장 중';
      el.dataset.state = ready ? 'ready' : 'pending';
    } catch (_) { el.textContent = '오프라인 저장 확인 불가'; el.dataset.state = 'warn'; }
  }

  $('pipVideo').addEventListener('webkitpresentationmodechanged', () => { pipStatus = `Safari 표시 모드: ${$('pipVideo').webkitPresentationMode}`; });
  $('pipVideo').addEventListener('enterpictureinpicture', () => { pipStatus = 'PiP 진입 성공'; });
  $('pipVideo').addEventListener('leavepictureinpicture', () => { pipStatus = 'PiP 종료'; });
  $('quickStart').addEventListener('click', quickStartDialog);
  $('mobileQuickStart').addEventListener('click', quickStartDialog);
  $('alertSettings').addEventListener('click', alertDialog);
  $('stopAlert').addEventListener('click', stopRoundAlert);
  $('addPreset').addEventListener('click', () => editPreset());
  $('editSelected').addEventListener('click', () => editPreset(data.session?.presetId || data.selected));
  $('startPause').addEventListener('click', startPause);
  $('reset').addEventListener('click', reset);
  $('addMinute').addEventListener('click', addMinute);
  $('skipPhase').addEventListener('click', skipPhase);
  $('recordsButton').addEventListener('click', recordsDialog);
  $('pipButton').addEventListener('click', () => pipDialog());
  $('themeButton').addEventListener('click', themeDialog);
  $('mobileThemeButton').addEventListener('click', themeDialog);

  // Complete an expired session on return; always use wall-clock elapsed time, never tick counts.
  applyTheme();
  syncRoundWatch(Date.now(), false);
  finishIfNeeded();
  if (restored.migrated) { save(); }
  renderPresets(); render(true); drawPip();
  setInterval(() => {
    finishIfNeeded(); render(); drawPip();
    const preview = $('pipPreview');
    if (preview) preview.getContext('2d').drawImage($('pipCanvas'), 0, 0);
  }, 250);
  document.addEventListener('visibilitychange', () => { syncRoundWatch(Date.now(), false); finishIfNeeded(); render(true); drawPip(); save(); });
  window.addEventListener('pageshow', () => { syncRoundWatch(Date.now(), false); finishIfNeeded(); render(true); drawPip(); });
  window.addEventListener('beforeunload', save);
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.addEventListener('controllerchange', updateOfflineStatus);
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
      .then(reg => { reg.update().catch(() => {}); return navigator.serviceWorker.ready; })
      .then(() => updateOfflineStatus())
      .catch(() => { $('offlineStatus').textContent = '오프라인 준비 실패 — 다시 온라인에서 열어주세요'; });
    updateOfflineStatus();
  } else {
    $('offlineStatus').textContent = 'HTTPS 배포 후 오프라인 이용 가능';
  }
})();
