(function () {
  const { CATEGORIES, STATUSES, THEMES, createSampleTrip } = window.TRAVEL_DEFAULTS;
  const AUTHOR_KEY = 'tripjournal_author_name_v1';

  const state = {
    trips: [],
    activeTripId: null,
    activeDayId: 'all', // 'all' or specific day id
    categoryFilter: 'all',
    searchQuery: '',
    readOnly: false,
    authorName: localStorage.getItem(AUTHOR_KEY) || '旅伴',
    selectedStopCategory: 'sight',
    selectedTripTheme: 'theme-kyoto',
    syncStatus: { mode: 'local', onlineCount: 1, cloudConfig: null }
  };

  const storage = new window.TripStorage();

  // ---------- DOM Shortcuts ----------
  const $ = (id) => document.getElementById(id);

  function uid(prefix = 'id') {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDateShort(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return dateStr;
    const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return `${d.getMonth() + 1}月${d.getDate()}日 · ${weekdays[d.getDay()]}`;
  }

  function formatDateCompact(dateStr) {
    if (!dateStr) return '';
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    return `${Number(parts[1])}/${Number(parts[2])}`;
  }

  function formatDateRange(start, end, dayCount) {
    if (start && end) {
      return `${start.replace(/-/g, '.')} - ${end.replace(/-/g, '.')}（${dayCount}天）`;
    }
    if (start) {
      return `${start.replace(/-/g, '.')} 出发（${dayCount}天）`;
    }
    return `共 ${dayCount} 天行程`;
  }

  function formatRelativeTime(iso) {
    if (!iso) return '刚刚';
    const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
    if (Number.isNaN(diffSec) || diffSec < 15) return '刚刚';
    if (diffSec < 60) return `${diffSec} 秒前`;
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
    const d = new Date(iso);
    return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function nextDateString(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return '';
    d.setDate(d.getDate() + 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function showToast(message) {
    const container = $('toastContainer');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 2800);
  }

  function getActiveTrip() {
    return state.trips.find((t) => t.id === state.activeTripId) || state.trips[0] || null;
  }

  function updateUrlParams(tripId) {
    try {
      const url = new URL(window.location.href);
      if (tripId) {
        url.searchParams.set('trip', tripId);
      }
      if (state.readOnly) {
        url.searchParams.set('mode', 'view');
      } else {
        url.searchParams.delete('mode');
      }
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore file:// URL errors
    }
  }

  // ---------- Persistence ----------
  async function persistActiveTrip(toastMsg) {
    const trip = getActiveTrip();
    if (!trip) return;
    try {
      const saved = await storage.saveTrip(trip, state.authorName);
      const idx = state.trips.findIndex((t) => t.id === saved.id);
      if (idx >= 0) {
        state.trips[idx] = saved;
      }
      renderAll();
      if (toastMsg) showToast(toastMsg);
    } catch (err) {
      console.error(err);
      showToast('保存失败：' + err.message);
    }
  }

  // ---------- Date & Time Helpers + Custom Popovers ----------
  const pickerState = {
    activeDateInput: null,
    viewYear: new Date().getFullYear(),
    viewMonth: new Date().getMonth(), // 0-11
    activeTimeInput: null
  };

  function normalizeDateString(raw) {
    const s = String(raw || '').trim().replace(/[/.年]/g, '-').replace(/月/g, '-').replace(/日/g, '');
    const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!m) return '';
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return '';
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  function normalizeTimeString(raw) {
    const s = String(raw || '').trim().replace('：', ':');
    const m = s.match(/^(\d{1,2}):(\d{1,2})$/);
    if (!m) return '';
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return '';
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }

  function formatYmd(dateObj) {
    return `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
  }

  function closePickers() {
    $('datePickerPopover').classList.add('hidden');
    $('timePickerPopover').classList.add('hidden');
    pickerState.activeDateInput = null;
    pickerState.activeTimeInput = null;
  }

  function positionPopover(popover, anchorEl) {
    const rect = anchorEl.getBoundingClientRect();
    popover.classList.remove('hidden');
    const popW = popover.offsetWidth || 284;
    const popH = popover.offsetHeight || 310;

    let left = rect.left;
    if (left + popW > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - popW - 12);
    }
    let top = rect.bottom + 6;
    if (top + popH > window.innerHeight - 12) {
      top = Math.max(12, rect.top - popH - 6);
    }
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  }

  function openDatePicker(inputEl) {
    if (!inputEl) return;
    $('timePickerPopover').classList.add('hidden');
    pickerState.activeTimeInput = null;
    pickerState.activeDateInput = inputEl;

    const normalized = normalizeDateString(inputEl.value);
    const base = normalized ? new Date(normalized + 'T00:00:00') : new Date();
    pickerState.viewYear = base.getFullYear();
    pickerState.viewMonth = base.getMonth();

    renderDatePicker();
    positionPopover($('datePickerPopover'), inputEl);
  }

  function renderDatePicker() {
    const popover = $('datePickerPopover');
    const year = pickerState.viewYear;
    const month = pickerState.viewMonth;
    const selected = normalizeDateString(pickerState.activeDateInput?.value || '');
    const todayStr = formatYmd(new Date());

    const firstDay = new Date(year, month, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7; // Monday = 0
    const gridStart = new Date(year, month, 1 - startWeekday);

    let daysHtml = '';
    for (let i = 0; i < 42; i++) {
      const cur = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      const ymd = formatYmd(cur);
      const isOther = cur.getMonth() !== month;
      const isToday = ymd === todayStr;
      const isSelected = ymd === selected;
      const cls = [
        'cal-day-btn',
        isOther ? 'other-month' : '',
        isToday ? 'is-today' : '',
        isSelected ? 'is-selected' : ''
      ]
        .filter(Boolean)
        .join(' ');
      daysHtml += `<button class="${cls}" type="button" data-cal-select="${ymd}">${cur.getDate()}</button>`;
    }

    popover.innerHTML = `
      <div class="cal-header">
        <div class="cal-nav-group">
          <button class="cal-nav-btn" type="button" data-cal-nav="-12" title="上一年">«</button>
          <button class="cal-nav-btn" type="button" data-cal-nav="-1" title="上一月">‹</button>
        </div>
        <span class="cal-title">${year}年 ${month + 1}月</span>
        <div class="cal-nav-group">
          <button class="cal-nav-btn" type="button" data-cal-nav="1" title="下一月">›</button>
          <button class="cal-nav-btn" type="button" data-cal-nav="12" title="下一年">»</button>
        </div>
      </div>
      <div class="cal-weekdays">
        <span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span>
      </div>
      <div class="cal-days">${daysHtml}</div>
      <div class="cal-footer">
        <button class="cal-foot-btn muted" type="button" data-cal-clear>清空</button>
        <button class="cal-foot-btn" type="button" data-cal-today="${todayStr}">今天</button>
      </div>
    `;
  }

  function openTimePicker(inputEl) {
    if (!inputEl) return;
    $('datePickerPopover').classList.add('hidden');
    pickerState.activeDateInput = null;
    pickerState.activeTimeInput = inputEl;

    renderTimePicker();
    positionPopover($('timePickerPopover'), inputEl);
  }

  function computeDurationLabel(startStr, endStr) {
    const s = normalizeTimeString(startStr);
    const e = normalizeTimeString(endStr);
    if (!s || !e) return '';
    const [sh, sm] = s.split(':').map(Number);
    const [eh, em] = e.split(':').map(Number);
    const diff = eh * 60 + em - (sh * 60 + sm);
    if (diff <= 0) return '';
    const h = Math.floor(diff / 60);
    const m = diff % 60;
    if (h > 0 && m > 0) return `${h}小时${m}分`;
    if (h > 0) return `${h}小时`;
    return `${m}分钟`;
  }

  function getDayTimeSummary(day) {
    const items = (day && day.items) || [];
    const start = day.startTime || (items[0] && items[0].time) || '';
    let end = day.endTime || '';
    if (!end && items.length > 0) {
      const last = items[items.length - 1];
      end = (last && (last.endTime || (items.length > 1 ? last.time : ''))) || '';
    }
    if (start && end && start !== end) {
      return { start, label: `${start} - ${end}` };
    }
    if (start) {
      return { start, label: start };
    }
    return { start: '', label: '' };
  }

  function renderTimePicker() {
    const popover = $('timePickerPopover');
    const normalized = normalizeTimeString(pickerState.activeTimeInput?.value || '') || '09:30';
    const [curH, curM] = normalized.split(':');
    const quickTimes = ['08:00', '09:30', '12:00', '14:30', '18:30', '20:00'];

    const hoursHtml = Array.from({ length: 24 }, (_, h) => {
      const hh = String(h).padStart(2, '0');
      return `<button class="time-opt-btn ${hh === curH ? 'active' : ''}" type="button" data-time-hour="${hh}">${hh} 时</button>`;
    }).join('');

    const minsHtml = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55']
      .map((mm) => `<button class="time-opt-btn ${mm === curM ? 'active' : ''}" type="button" data-time-min="${mm}">${mm} 分</button>`)
      .join('');

    popover.innerHTML = `
      <div class="time-quick-row">
        ${quickTimes
          .map((t) => `<button class="time-chip ${t === normalized ? 'active' : ''}" type="button" data-time-quick="${t}">${t}</button>`)
          .join('')}
      </div>
      <div class="time-cols">
        <div>
          <div class="time-col-label">小时</div>
          <div class="time-col-list">${hoursHtml}</div>
        </div>
        <div>
          <div class="time-col-label">分钟</div>
          <div class="time-col-list">${minsHtml}</div>
        </div>
      </div>
      <div class="cal-footer">
        <button class="cal-foot-btn muted" type="button" data-time-clear>清空</button>
        <button class="cal-foot-btn" type="button" data-time-done>确定</button>
      </div>
    `;
  }

  // ---------- Modals ----------
  function openModal(id) {
    closePickers();
    const el = $(id);
    if (el) el.classList.remove('hidden');
  }

  function closeModal(id) {
    closePickers();
    const el = $(id);
    if (el) el.classList.add('hidden');
  }

  function closeAllModals() {
    closePickers();
    document.querySelectorAll('.modal-backdrop').forEach((m) => m.classList.add('hidden'));
  }

  // ---------- Rendering ----------
  function renderSyncStatus() {
    const { mode, onlineCount } = state.syncStatus;
    const dot = $('syncDot');
    const text = $('syncText');
    dot.className = 'sync-dot';

    if (mode === 'cloudflare') {
      dot.classList.add('cloud');
      text.textContent = 'Cloudflare 云端协作';
    } else if (mode === 'supabase') {
      dot.classList.add('cloud');
      text.textContent = '云端实时协作';
    } else if (mode === 'server') {
      dot.classList.add('live');
      text.textContent = `实时协作 · ${onlineCount}人在线`;
    } else {
      dot.classList.add('local');
      text.textContent = '本地模式 · 点击配云端';
    }
  }

  function renderTopBar() {
    const trip = getActiveTrip();
    $('tripSwitcherLabel').textContent = trip ? trip.title : '暂无行程';
    $('authorNameLabel').textContent = state.authorName;
    if ($('textImportBtn')) {
      $('textImportBtn').classList.toggle('hidden', state.readOnly);
    }

    const readonlyBanner = $('readonlyBanner');
    if (state.readOnly) {
      readonlyBanner.classList.remove('hidden');
    } else {
      readonlyBanner.classList.add('hidden');
    }

    const listEl = $('tripDropdownList');
    listEl.innerHTML = state.trips
      .map((t) => {
        const isActive = trip && t.id === trip.id;
        const stopCount = (t.days || []).reduce((sum, d) => sum + (d.items || []).length, 0);
        return `
          <button class="trip-dropdown-item ${isActive ? 'active' : ''}" type="button" data-select-trip="${escapeHtml(t.id)}">
            <span class="trip-dropdown-item-info">
              <span class="trip-dropdown-item-title">${escapeHtml(t.title)}</span>
              <span class="trip-dropdown-item-meta">${escapeHtml(t.destination || '未填目的地')} · ${(t.days || []).length}天 · ${stopCount}项</span>
            </span>
            ${isActive ? '<span>✓</span>' : ''}
          </button>
        `;
      })
      .join('');
  }

  function renderCover() {
    const trip = getActiveTrip();
    if (!trip) return;

    const coverCard = $('coverCard');
    coverCard.className = `cover-card ${trip.theme || 'theme-kyoto'}`;

    const days = trip.days || [];
    const allItems = days.flatMap((d) => d.items || []);
    const doneCount = allItems.filter((i) => i.status === 'done').length;
    const totalCost = allItems.reduce((sum, i) => sum + (Number(i.cost) > 0 ? Number(i.cost) : 0), 0);

    $('coverDestination').textContent = trip.destination || '待定目的地';
    $('coverDates').textContent = formatDateRange(trip.startDate, trip.endDate, days.length);
    $('coverTitle').textContent = trip.title || '未命名旅行手账';
    $('coverSubtitle').textContent = trip.subtitle || '';
    $('coverSubtitle').classList.toggle('hidden', !trip.subtitle);

    const statsParts = [
      `${days.length} 天`,
      `${allItems.length} 项行程`,
      `已打卡 ${doneCount}/${allItems.length}`
    ];
    if (totalCost > 0) {
      statsParts.push(`预估 ¥${totalCost.toLocaleString()}`);
    }
    $('coverStats').innerHTML = statsParts
      .map((txt) => `<span class="cover-stat-item">${escapeHtml(txt)}</span>`)
      .join('<span class="stat-sep">·</span>');

    $('coverUpdated').textContent = `${trip.updatedBy || '旅伴'} 更新于 ${formatRelativeTime(trip.updatedAt)}`;
    $('editTripBtn').classList.toggle('hidden', state.readOnly);
  }

  function renderControls() {
    const trip = getActiveTrip();
    if (!trip) return;

    const days = trip.days || [];
    const dayTabsEl = $('dayTabs');
    const allActive = state.activeDayId === 'all';
    let tabsHtml = `<button class="day-tab ${allActive ? 'active' : ''}" type="button" data-day-tab="all">全部</button>`;

    days.forEach((day, idx) => {
      const active = state.activeDayId === day.id;
      const dateMini = day.date ? `<span class="day-tab-date">${escapeHtml(formatDateCompact(day.date))}</span>` : '';
      tabsHtml += `
        <button class="day-tab ${active ? 'active' : ''}" type="button" data-day-tab="${escapeHtml(day.id)}">
          <span>D${idx + 1}</span>
          ${dateMini}
        </button>
      `;
    });
    dayTabsEl.innerHTML = tabsHtml;
    $('addDayBtn').classList.toggle('hidden', state.readOnly);
    $('fabAddStopBtn').classList.toggle('hidden', state.readOnly);

    // Filter toggle indicator
    const hasFilter = state.categoryFilter !== 'all' || state.searchQuery.trim() !== '';
    const filterBtn = $('filterToggleBtn');
    if (filterBtn) {
      filterBtn.classList.toggle('has-filter', hasFilter);
      filterBtn.textContent = hasFilter ? '筛选·已选' : '筛选';
    }

    // Category filter chips (minimalist text-only)
    const chipsEl = $('categoryChips');
    const chips = [
      { key: 'all', label: '全部' },
      ...Object.values(CATEGORIES).map((c) => ({ key: c.key, label: c.label }))
    ];
    chipsEl.innerHTML = chips
      .map(
        (c) => `
        <button class="cat-chip ${state.categoryFilter === c.key ? 'active' : ''}" type="button" data-cat-filter="${c.key}">
          ${escapeHtml(c.label)}
        </button>
      `
      )
      .join('');
  }

  function matchesFilter(item) {
    if (state.categoryFilter !== 'all' && item.category !== state.categoryFilter) {
      return false;
    }
    const q = state.searchQuery.trim().toLowerCase();
    if (!q) return true;
    const haystack = [item.title, item.location, item.transport, item.detail, item.notes]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  }

  function renderDays() {
    const trip = getActiveTrip();
    const container = $('daysContainer');
    if (!trip) {
      container.innerHTML = '<div class="empty-state-global">还没有旅行计划，点击左上角新建一个吧！</div>';
      return;
    }

    const days = trip.days || [];
    if (days.length === 0) {
      container.innerHTML = `
        <div class="empty-state-global">
          <p>这份手账还没有安排天数，添加第一天开始规划吧 ✨</p>
          ${!state.readOnly ? '<button class="btn btn-primary" type="button" id="emptyAddFirstDayBtn">+ 添加 Day 1</button>' : ''}
        </div>
      `;
      const btn = $('emptyAddFirstDayBtn');
      if (btn) btn.addEventListener('click', () => openDayModal(null));
      return;
    }

    const visibleDays = state.activeDayId === 'all'
      ? days.map((d, i) => ({ day: d, index: i }))
      : days
          .map((d, i) => ({ day: d, index: i }))
          .filter(({ day }) => day.id === state.activeDayId);

    if (visibleDays.length === 0) {
      state.activeDayId = 'all';
      renderControls();
      renderDays();
      return;
    }

    const hasActiveFilter = state.categoryFilter !== 'all' || state.searchQuery.trim() !== '';

    container.innerHTML = visibleDays
      .map(({ day, index }) => {
        const rawItems = day.items || [];
        const filteredItems = rawItems.filter(matchesFilter);
        const dayCost = rawItems.reduce((sum, i) => sum + (Number(i.cost) > 0 ? Number(i.cost) : 0), 0);
        const dayTime = getDayTimeSummary(day);

        const timelineHtml =
          filteredItems.length === 0
            ? `
              <div class="empty-day-card">
                <p>${hasActiveFilter ? '当前筛选条件下没有匹配行程' : '暂无行程安排'}</p>
                ${
                  !state.readOnly && !hasActiveFilter
                    ? `<button class="btn btn-secondary btn-xs" type="button" data-add-stop-day="${escapeHtml(day.id)}">+ 添加行程</button>`
                    : ''
                }
              </div>
            `
            : `<div class="timeline-list">${filteredItems
                .map((item) => renderStopCard(day, item, rawItems))
                .join('')}</div>`;

        const metaParts = [];
        if (day.date) metaParts.push(`<span>${escapeHtml(formatDateShort(day.date))}</span>`);
        if (dayTime.label) metaParts.push(`<span class="day-time-badge">${escapeHtml(dayTime.label)}</span>`);
        metaParts.push(`<span>${rawItems.length} 项</span>`);
        if (dayCost > 0) metaParts.push(`<span>¥${dayCost.toLocaleString()}</span>`);

        return `
          <article class="day-section" data-day-section="${escapeHtml(day.id)}">
            <div class="day-header">
              <div class="day-header-main">
                <div class="day-stamp">
                  <span class="day-stamp-num">D${index + 1}</span>
                  ${day.date ? `<span class="day-stamp-date">${escapeHtml(formatDateCompact(day.date))}</span>` : ''}
                </div>
                <div class="day-title-group">
                  <div class="day-title-row">
                    <h2 class="day-title">${escapeHtml(day.title || `第 ${index + 1} 天`)}</h2>
                    ${
                      !state.readOnly
                        ? `
                          <div class="day-header-actions">
                            <button class="text-action-btn" type="button" data-edit-day="${escapeHtml(day.id)}">编辑</button>
                            <button class="text-action-btn accent" type="button" data-add-stop-day="${escapeHtml(day.id)}">+ 行程</button>
                          </div>
                        `
                        : ''
                    }
                  </div>
                  <div class="day-meta-inline">${metaParts.join('<span class="meta-dot">·</span>')}</div>
                  ${day.summary ? `<p class="day-summary">${escapeHtml(day.summary)}</p>` : ''}
                </div>
              </div>
            </div>
            ${timelineHtml}
          </article>
        `;
      })
      .join('');
  }

  function renderStopCard(day, item, allDayItems) {
    const dayId = day.id;
    const cat = CATEGORIES[item.category] || CATEGORIES.other;
    const status = STATUSES[item.status] || STATUSES.planned;
    const realIndex = allDayItems.findIndex((x) => x.id === item.id);
    const mapUrl = item.location
      ? `https://uri.amap.com/search?keyword=${encodeURIComponent(item.location)}`
      : '';
    const autoDur = item.duration || computeDurationLabel(item.time, item.endTime);
    const timeRangeText = item.endTime ? `${item.time || '--:--'}–${item.endTime}` : item.time || '--:--';

    const inlineMeta = [];
    if (item.transport) {
      inlineMeta.push(`<span class="meta-chip meta-transport">${escapeHtml(item.transport)}</span>`);
    }
    if (item.location) {
      inlineMeta.push(
        `<span class="meta-chip">${escapeHtml(item.location)} <a class="map-jump-link" href="${mapUrl}" target="_blank" rel="noopener">地图↗</a></span>`
      );
    }
    if (item.detail) {
      inlineMeta.push(`<span class="meta-chip">${escapeHtml(item.detail)}</span>`);
    }
    if (Number(item.cost) > 0) {
      inlineMeta.push(`<span class="cost-pill">¥${Number(item.cost).toLocaleString()}</span>`);
    }

    return `
      <div class="stop-row" data-stop-id="${escapeHtml(item.id)}">
        <div class="stop-time-col">
          <span class="stop-time">${escapeHtml(item.time || '--:--')}</span>
          ${item.endTime ? `<span class="stop-end-time">${escapeHtml(item.endTime)}</span>` : ''}
          ${autoDur ? `<span class="stop-duration">${escapeHtml(autoDur)}</span>` : ''}
        </div>

        <div class="stop-node-dot ${cat.cls}" title="${escapeHtml(cat.label)}"></div>

        <div class="stop-card ${item.status === 'done' ? 'is-done' : ''}">
          <div class="stop-card-top">
            <div class="stop-badges-left">
              <span class="stop-mobile-time">${escapeHtml(timeRangeText)}${autoDur ? ` <em>${escapeHtml(autoDur)}</em>` : ''}</span>
              <span class="cat-badge ${cat.cls}">${escapeHtml(cat.label)}</span>
              <button
                class="status-btn status-${escapeHtml(status.key)}"
                type="button"
                data-toggle-status="${escapeHtml(item.id)}"
                data-day-id="${escapeHtml(dayId)}"
                title="${state.readOnly ? status.label : '点击切换状态'}"
                ${state.readOnly ? 'disabled' : ''}
              >${escapeHtml(status.label)}</button>
            </div>

            ${
              !state.readOnly
                ? `
                  <div class="stop-card-tools">
                    <button class="icon-btn" type="button" data-move-stop="up" data-day-id="${escapeHtml(dayId)}" data-stop-id="${escapeHtml(item.id)}" title="上移" ${realIndex <= 0 ? 'disabled style="opacity:.3"' : ''}>↑</button>
                    <button class="icon-btn" type="button" data-move-stop="down" data-day-id="${escapeHtml(dayId)}" data-stop-id="${escapeHtml(item.id)}" title="下移" ${realIndex >= allDayItems.length - 1 ? 'disabled style="opacity:.3"' : ''}>↓</button>
                    <button class="icon-btn text-btn" type="button" data-edit-stop="${escapeHtml(item.id)}" data-day-id="${escapeHtml(dayId)}" title="编辑">改</button>
                    <button class="icon-btn danger" type="button" data-delete-stop="${escapeHtml(item.id)}" data-day-id="${escapeHtml(dayId)}" title="删除">×</button>
                  </div>
                `
                : ''
            }
          </div>

          <h3 class="stop-title">${escapeHtml(item.title)}</h3>

          ${
            inlineMeta.length > 0
              ? `<div class="stop-meta-line">${inlineMeta.join('')}</div>`
              : ''
          }

          ${
            item.notes
              ? `<div class="stop-notes">${escapeHtml(item.notes)}</div>`
              : ''
          }
        </div>
      </div>
    `;
  }

  function renderAll() {
    renderSyncStatus();
    renderTopBar();
    renderCover();
    renderControls();
    renderDays();
  }

  // ---------- Stop Modal ----------
  function renderStopCategoryPicker() {
    const picker = $('stopCategoryPicker');
    picker.innerHTML = Object.values(CATEGORIES)
      .map(
        (c) => `
        <button class="cat-pick-btn ${state.selectedStopCategory === c.key ? 'active' : ''}" type="button" data-pick-cat="${c.key}">
          <span>${escapeHtml(c.label)}</span>
        </button>
      `
      )
      .join('');
  }

  function openStopModal(dayId, stopId = null) {
    const trip = getActiveTrip();
    if (!trip || !trip.days || trip.days.length === 0) {
      openDayModal(null);
      return;
    }

    const daySelect = $('stopDaySelect');
    daySelect.innerHTML = trip.days
      .map(
        (d, idx) =>
          `<option value="${escapeHtml(d.id)}">Day ${idx + 1} · ${escapeHtml(d.title || `第${idx + 1}天`)}</option>`
      )
      .join('');

    const targetDayId = dayId && trip.days.some((d) => d.id === dayId) ? dayId : trip.days[0].id;
    daySelect.value = targetDayId;

    if (stopId) {
      const day = trip.days.find((d) => d.id === targetDayId);
      const stop = day && (day.items || []).find((i) => i.id === stopId);
      if (!stop) return;

      $('stopModalTitle').textContent = '编辑行程节点';
      $('stopIdInput').value = stop.id;
      $('stopTimeInput').value = stop.time || '09:30';
      $('stopEndTimeInput').value = stop.endTime || '';
      $('stopDurationInput').value = stop.duration || '';
      $('stopTitleInput').value = stop.title || '';
      $('stopStatusSelect').value = stop.status || 'planned';
      $('stopLocationInput').value = stop.location || '';
      $('stopCostInput').value = stop.cost || '';
      $('stopTransportInput').value = stop.transport || '';
      $('stopDetailInput').value = stop.detail || '';
      $('stopNotesInput').value = stop.notes || '';
      state.selectedStopCategory = stop.category || 'sight';
    } else {
      $('stopModalTitle').textContent = '添加行程节点';
      $('stopIdInput').value = '';
      $('stopTimeInput').value = suggestNextTime(trip.days.find((d) => d.id === targetDayId));
      $('stopEndTimeInput').value = '';
      $('stopDurationInput').value = '';
      $('stopTitleInput').value = '';
      $('stopStatusSelect').value = 'planned';
      $('stopLocationInput').value = '';
      $('stopCostInput').value = '';
      $('stopTransportInput').value = '';
      $('stopDetailInput').value = '';
      $('stopNotesInput').value = '';
      state.selectedStopCategory = 'sight';
    }

    renderStopCategoryPicker();
    openModal('stopModal');
    setTimeout(() => $('stopTitleInput').focus(), 40);
  }

  function suggestNextTime(day) {
    if (!day || !day.items || day.items.length === 0) return '09:30';
    const last = day.items[day.items.length - 1];
    if (!last || !last.time || !last.time.includes(':')) return '14:00';
    const [h, m] = last.time.split(':').map(Number);
    const nextH = Math.min(22, (Number.isNaN(h) ? 10 : h) + 2);
    return `${String(nextH).padStart(2, '0')}:${String(Number.isNaN(m) ? 0 : m).padStart(2, '0')}`;
  }

  async function handleSaveStop(e) {
    e.preventDefault();
    const trip = getActiveTrip();
    if (!trip) return;

    const stopId = $('stopIdInput').value;
    const targetDayId = $('stopDaySelect').value;
    const costRaw = $('stopCostInput').value.trim();

    const rawEndTime = $('stopEndTimeInput').value.trim();
    const endTime = rawEndTime ? normalizeTimeString(rawEndTime) : '';
    if (rawEndTime && !endTime) {
      showToast('结束时间格式不正确，请使用 HH:MM（如 11:30）');
      return;
    }

    const newItem = {
      id: stopId || uid('stop'),
      time: normalizeTimeString($('stopTimeInput').value) || '09:30',
      endTime,
      duration: $('stopDurationInput').value.trim(),
      category: state.selectedStopCategory,
      title: $('stopTitleInput').value.trim(),
      status: $('stopStatusSelect').value || 'planned',
      location: $('stopLocationInput').value.trim(),
      cost: costRaw ? Math.max(0, Number(costRaw)) : 0,
      transport: $('stopTransportInput').value.trim(),
      detail: $('stopDetailInput').value.trim(),
      notes: $('stopNotesInput').value.trim()
    };

    if (!newItem.title) return;

    // If editing, remove old copy from whichever day it was in
    let wasMovedOrTimeChanged = true;
    if (stopId) {
      for (const day of trip.days) {
        const idx = (day.items || []).findIndex((i) => i.id === stopId);
        if (idx >= 0) {
          const old = day.items[idx];
          if (day.id === targetDayId && old.time === newItem.time) {
            day.items[idx] = newItem;
            wasMovedOrTimeChanged = false;
          } else {
            day.items.splice(idx, 1);
          }
          break;
        }
      }
    }

    if (wasMovedOrTimeChanged) {
      const targetDay = trip.days.find((d) => d.id === targetDayId);
      if (targetDay) {
        targetDay.items = targetDay.items || [];
        targetDay.items.push(newItem);
        targetDay.items.sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
      }
    }

    closeModal('stopModal');
    await persistActiveTrip(stopId ? '已更新行程节点' : '已添加新的行程节点');
  }

  // ---------- Day Modal ----------
  function openDayModal(dayId = null) {
    const trip = getActiveTrip();
    if (!trip) return;

    if (dayId) {
      const day = trip.days.find((d) => d.id === dayId);
      if (!day) return;
      $('dayModalTitle').textContent = '编辑当天信息';
      $('dayIdInput').value = day.id;
      $('dayDateInput').value = day.date || '';
      $('dayStartTimeInput').value = day.startTime || '';
      $('dayEndTimeInput').value = day.endTime || '';
      $('dayTitleInput').value = day.title || '';
      $('daySummaryInput').value = day.summary || '';
      $('deleteDayBtn').classList.toggle('hidden', trip.days.length <= 1);
    } else {
      const nextNum = (trip.days || []).length + 1;
      const lastDay = trip.days && trip.days.length > 0 ? trip.days[trip.days.length - 1] : null;
      const autoDate = lastDay && lastDay.date ? nextDateString(lastDay.date) : trip.startDate || '';

      $('dayModalTitle').textContent = `添加 Day ${nextNum}`;
      $('dayIdInput').value = '';
      $('dayDateInput').value = autoDate;
      $('dayStartTimeInput').value = '';
      $('dayEndTimeInput').value = '';
      $('dayTitleInput').value = `第 ${nextNum} 天探索`;
      $('daySummaryInput').value = '';
      $('deleteDayBtn').classList.add('hidden');
    }

    openModal('dayModal');
    setTimeout(() => $('dayTitleInput').focus(), 40);
  }

  async function handleSaveDay(e) {
    e.preventDefault();
    const trip = getActiveTrip();
    if (!trip) return;

    const dayId = $('dayIdInput').value;
    const rawDate = $('dayDateInput').value.trim();
    const date = rawDate ? normalizeDateString(rawDate) : '';
    if (rawDate && !date) {
      showToast('日期格式不正确，请使用 YYYY-MM-DD 或点击日历选择');
      return;
    }
    const rawStartTime = $('dayStartTimeInput').value.trim();
    const rawEndTime = $('dayEndTimeInput').value.trim();
    const startTime = rawStartTime ? normalizeTimeString(rawStartTime) : '';
    const endTime = rawEndTime ? normalizeTimeString(rawEndTime) : '';
    if ((rawStartTime && !startTime) || (rawEndTime && !endTime)) {
      showToast('时间格式不正确，请点击时钟选择或输入 HH:MM（如 08:30）');
      return;
    }
    const title = $('dayTitleInput').value.trim();
    const summary = $('daySummaryInput').value.trim();
    if (!title) return;

    if (dayId) {
      const day = trip.days.find((d) => d.id === dayId);
      if (day) {
        day.date = date;
        day.startTime = startTime;
        day.endTime = endTime;
        day.title = title;
        day.summary = summary;
      }
    } else {
      const newDay = {
        id: uid('day'),
        date,
        startTime,
        endTime,
        title,
        summary,
        items: []
      };
      trip.days = trip.days || [];
      trip.days.push(newDay);
      if (state.activeDayId !== 'all') {
        state.activeDayId = newDay.id;
      }
    }

    closeModal('dayModal');
    await persistActiveTrip(dayId ? '已更新当天信息' : '已添加新的一天');
  }

  async function handleDeleteDay() {
    const trip = getActiveTrip();
    const dayId = $('dayIdInput').value;
    if (!trip || !dayId) return;
    if (!confirm('确定要删除这一天及其中的所有行程节点吗？')) return;

    trip.days = (trip.days || []).filter((d) => d.id !== dayId);
    if (state.activeDayId === dayId) {
      state.activeDayId = 'all';
    }
    closeModal('dayModal');
    await persistActiveTrip('已删除该日程');
  }

  // ---------- Trip Cover Modal ----------
  function renderThemePicker() {
    $('themePicker').innerHTML = THEMES.map(
      (t) => `
      <button class="theme-swatch ${state.selectedTripTheme === t.key ? 'active' : ''}" type="button" data-pick-theme="${t.key}">
        <span class="theme-dot" style="background: ${t.swatch}"></span>
        <span>${escapeHtml(t.label)}</span>
      </button>
    `
    ).join('');
  }

  function openTripModal(mode = 'edit') {
    const trip = getActiveTrip();
    $('tripModeInput').value = mode;

    if (mode === 'create') {
      $('tripModalTitle').textContent = '新建旅行手账';
      $('tripTitleInput').value = '';
      $('tripDestinationInput').value = '';
      $('tripStartDateInput').value = '';
      $('tripEndDateInput').value = '';
      $('tripSubtitleInput').value = '';
      state.selectedTripTheme = 'theme-okinawa';
      $('deleteTripBtn').classList.add('hidden');
      $('syncDayDatesWrap').classList.add('hidden');
    } else if (trip) {
      $('tripModalTitle').textContent = '编辑旅行封面';
      $('tripTitleInput').value = trip.title || '';
      $('tripDestinationInput').value = trip.destination || '';
      $('tripStartDateInput').value = trip.startDate || '';
      $('tripEndDateInput').value = trip.endDate || '';
      $('tripSubtitleInput').value = trip.subtitle || '';
      state.selectedTripTheme = trip.theme || 'theme-kyoto';
      $('deleteTripBtn').classList.toggle('hidden', state.trips.length <= 1);
      $('syncDayDatesWrap').classList.remove('hidden');
      $('syncDayDatesCheckbox').checked = true;
    }

    renderThemePicker();
    openModal('tripModal');
    setTimeout(() => $('tripTitleInput').focus(), 40);
  }

  async function handleSaveTrip(e) {
    e.preventDefault();
    const mode = $('tripModeInput').value;
    const title = $('tripTitleInput').value.trim();
    const destination = $('tripDestinationInput').value.trim();
    const rawStart = $('tripStartDateInput').value.trim();
    const rawEnd = $('tripEndDateInput').value.trim();
    const startDate = rawStart ? normalizeDateString(rawStart) : '';
    let endDate = rawEnd ? normalizeDateString(rawEnd) : '';
    const subtitle = $('tripSubtitleInput').value.trim();
    if (!title) return;
    if ((rawStart && !startDate) || (rawEnd && !endDate)) {
      showToast('日期格式不正确，请点击日历选择或输入 YYYY-MM-DD');
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      endDate = startDate;
    }

    if (mode === 'create') {
      const days = buildInitialDays(startDate, endDate);
      const newTrip = {
        id: uid('trip'),
        title,
        destination,
        startDate,
        endDate,
        subtitle,
        theme: state.selectedTripTheme,
        updatedAt: new Date().toISOString(),
        updatedBy: state.authorName,
        days
      };
      state.trips.unshift(newTrip);
      state.activeTripId = newTrip.id;
      state.activeDayId = 'all';
      updateUrlParams(newTrip.id);
      closeModal('tripModal');
      await persistActiveTrip('已创建新的旅行手账 ✨');
    } else {
      const trip = getActiveTrip();
      if (!trip) return;
      const shouldSyncDays = $('syncDayDatesCheckbox').checked && Boolean(startDate);
      trip.title = title;
      trip.destination = destination;
      trip.startDate = startDate;
      trip.endDate = endDate;
      trip.subtitle = subtitle;
      trip.theme = state.selectedTripTheme;
      if (shouldSyncDays && Array.isArray(trip.days)) {
        let cur = startDate;
        trip.days.forEach((day) => {
          day.date = cur;
          cur = nextDateString(cur);
        });
      }
      closeModal('tripModal');
      await persistActiveTrip('已更新封面与日期信息');
    }
  }

  function buildInitialDays(startDate, endDate) {
    if (startDate && endDate) {
      const start = new Date(startDate + 'T00:00:00');
      const end = new Date(endDate + 'T00:00:00');
      const diff = Math.round((end - start) / 86400000) + 1;
      if (diff >= 1 && diff <= 14) {
        const list = [];
        let cur = startDate;
        for (let i = 0; i < diff; i++) {
          list.push({
            id: uid('day'),
            date: cur,
            title: i === 0 ? '启程 · 抵达目的地' : i === diff - 1 ? '收尾 · 满载而归' : `第 ${i + 1} 天漫游`,
            summary: '',
            items: []
          });
          cur = nextDateString(cur);
        }
        return list;
      }
    }
    return [
      {
        id: uid('day'),
        date: startDate || '',
        title: 'Day 1 · 出发啦',
        summary: '',
        items: []
      }
    ];
  }

  async function handleDeleteTrip() {
    const trip = getActiveTrip();
    if (!trip || state.trips.length <= 1) return;
    if (!confirm(`确定要删除整个「${trip.title}」行程吗？此操作无法撤销。`)) return;

    try {
      await storage.deleteTrip(trip.id);
      state.trips = state.trips.filter((t) => t.id !== trip.id);
      state.activeTripId = state.trips[0]?.id || null;
      state.activeDayId = 'all';
      updateUrlParams(state.activeTripId);
      closeModal('tripModal');
      renderAll();
      showToast('已删除该旅行手账');
    } catch (err) {
      showToast('删除失败：' + err.message);
    }
  }

  // ---------- Share & Cloud Modal ----------
  function openShareModal(defaultTab = 'shareLinkTab') {
    const trip = getActiveTrip();
    if (!trip) return;

    const baseUrl = `${location.origin}${location.pathname}`;
    const collabUrl = `${baseUrl}?trip=${encodeURIComponent(trip.id)}`;
    const readonlyUrl = `${baseUrl}?trip=${encodeURIComponent(trip.id)}&mode=view`;

    $('collabLinkInput').value = collabUrl;
    $('readonlyLinkInput').value = readonlyUrl;
    $('snapshotLinkInput').value = '';

    const callout = $('shareModeCallout');
    if (state.syncStatus.mode === 'cloudflare') {
      callout.innerHTML =
        '☁️ <b>已开启 Cloudflare 云端多人协作！</b>把下方链接发给任何朋友，大家打开都能实时查看和共同编辑这份行程，修改会自动保存到云端。';
    } else if (state.syncStatus.mode === 'supabase') {
      callout.innerHTML =
        '☁️ <b>已开启云端实时协作！</b>把下方链接发给任何朋友，大家打开都能实时查看和共同编辑这份行程。';
    } else if (state.syncStatus.mode === 'server') {
      callout.innerHTML =
        '🟢 <b>已连接内置协作服务！</b>把链接发给同一网络（或部署后的公网域名）的朋友，大家打开即可实时查看和共同编辑，修改会即时同步到所有人的页面。';
    } else {
      callout.innerHTML =
        '🟡 <b>当前为本地预览模式。</b>如果你想让朋友直接打开链接并实时共同编辑，可以切换到「☁️ 免费云端同步」绑定免费 Supabase，或者使用下方的「免服务器快照链接」快速分享当前内容。';
    }

    const savedCloud = window.TripShareCodec.getSavedCloudConfig();
    $('supabaseUrlInput').value = savedCloud ? savedCloud.supabaseUrl : '';
    $('supabaseKeyInput').value = savedCloud ? savedCloud.supabaseAnonKey : '';

    switchShareTab(defaultTab);
    openModal('shareModal');
  }

  function switchShareTab(tabId) {
    document.querySelectorAll('.modal-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabId);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== tabId);
    });
  }

  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      const tmp = document.createElement('textarea');
      tmp.value = text;
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand('copy');
      tmp.remove();
      showToast(successMsg);
    }
  }

  // ---------- Text Quick Import ----------
  const CN_DAY_NUMS = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

  function resolveShortDate(month, day, baseDateStr) {
    const m = Number(month);
    const d = Number(day);
    if (m < 1 || m > 12 || d < 1 || d > 31) return '';
    let year = new Date().getFullYear();
    if (baseDateStr && /^\d{4}-\d{2}-\d{2}$/.test(baseDateStr)) {
      const [by, bm] = baseDateStr.split('-').map(Number);
      year = by;
      if (bm >= 11 && m <= 2) year = by + 1;
    }
    return `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  function detectCategoryFromText(text) {
    const s = String(text || '');
    if (/酒店|民宿|入住|退房|宾馆|青旅|寄存行李|行李寄存/.test(s)) return 'stay';
    if (/早饭|早餐|午饭|午餐|晚饭|晚餐|夜宵|餐厅|美食|火锅|奶茶|咖啡|小吃|蛋挞|猪扒包|茶餐厅|烧烤|烤肉|海鲜|面馆|探店|吃/.test(s)) return 'food';
    if (/机场|航班|飞机|高铁|动车|火车|地铁|公交|打车|顺风车|出租车|滴滴|过关|口岸|码头|坐船|轮渡|天星小轮|大巴|出发|返程|回程|转车|站/.test(s)) return 'transport';
    if (/逛街|购物|扫货|拍照|演出|温泉|游船|摩天轮|落日飞车|手作|体验|游乐|迪士尼|长隆|海洋公园/.test(s)) return 'activity';
    return 'sight';
  }

  function parseDayHeaderLine(line, baseDateStr) {
    const cleaned = line.replace(/^#+\s*/, '').replace(/^【(.*)】$/, '$1').trim();
    if (!cleaned) return null;

    // Pattern 1: Day 1 / D1 / 第1天 / 第一天
    let m = cleaned.match(/^(?:day|d)\s*(\d{1,2})(?:[\s:：·\-—]+(.*))?$/i);
    if (!m) {
      m = cleaned.match(/^第\s*(\d{1,2}|[一二三四五六七八九十])\s*天(?:[\s:：·\-—]+(.*))?$/);
    }
    if (m) {
      const rawNum = m[1];
      const dayNumber = /^\d+$/.test(rawNum) ? Number(rawNum) : CN_DAY_NUMS[rawNum] || null;
      let rest = (m[2] || '').trim();
      let date = '';

      const fullDate = rest.match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?/);
      if (fullDate) {
        date = normalizeDateString(`${fullDate[1]}-${fullDate[2]}-${fullDate[3]}`);
        rest = rest.replace(fullDate[0], '').trim();
      } else {
        const shortDate = rest.match(/(?:^|\s)(\d{1,2})[/.月](\d{1,2})日?(?:\s|$)/);
        if (shortDate) {
          date = resolveShortDate(shortDate[1], shortDate[2], baseDateStr);
          rest = rest.replace(shortDate[0], ' ').trim();
        }
      }
      rest = rest.replace(/^[:：·\-—\s]+/, '').trim();
      return {
        dayNumber,
        date,
        title: rest || (dayNumber ? `第 ${dayNumber} 天` : '行程日程')
      };
    }

    // Pattern 2: Standalone date header like "2026-12-31 澳门一日游" or "12月31日 澳门"
    const fullDateOnly = cleaned.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[\s:：·\-—]+(.*))?$/);
    if (fullDateOnly) {
      const date = normalizeDateString(`${fullDateOnly[1]}-${fullDateOnly[2]}-${fullDateOnly[3]}`);
      const rest = (fullDateOnly[4] || '').trim();
      if (date && !/^\d{1,2}:\d{2}/.test(rest)) {
        return { dayNumber: null, date, title: rest || formatDateShort(date) };
      }
    }

    const cnDateOnly = cleaned.match(/^(\d{1,2})月(\d{1,2})日(?:[\s:：·\-—]+(.*))?$/);
    if (cnDateOnly) {
      const date = resolveShortDate(cnDateOnly[1], cnDateOnly[2], baseDateStr);
      const rest = (cnDateOnly[3] || '').trim();
      if (date && !/^\d{1,2}:\d{2}/.test(rest)) {
        return { dayNumber: null, date, title: rest || formatDateShort(date) };
      }
    }

    return null;
  }

  function parseSingleStopLine(rawLine, prevTime) {
    let line = rawLine.trim().replace(/^[-*•·▪︎✅📌👉]\s*/, '').replace(/^\d+[.、)）]\s+/, '').trim();
    if (!line) return null;

    let time = '';
    let endTime = '';

    // 1. Time range: 08:30-10:00 / 8:30~10:00 / 8:30到10:00 / 8点半-10点
    const rangeMatch = line.match(
      /^(\d{1,2})[:：](\d{2})\s*[-~～—–到至]\s*(\d{1,2})[:：](\d{2})(?:[\s,，:：]+)?(.*)$/
    );
    if (rangeMatch) {
      time = normalizeTimeString(`${rangeMatch[1]}:${rangeMatch[2]}`);
      endTime = normalizeTimeString(`${rangeMatch[3]}:${rangeMatch[4]}`);
      line = (rangeMatch[5] || '').trim();
    } else {
      // 2. Single HH:MM
      const singleMatch = line.match(/^(\d{1,2})[:：](\d{2})(?:[\s,，:：]+)?(.*)$/);
      if (singleMatch) {
        time = normalizeTimeString(`${singleMatch[1]}:${singleMatch[2]}`);
        line = (singleMatch[3] || '').trim();
      } else {
        // 3. Chinese clock like "9点半" or "14点30" or "9点"
        const cnTime = line.match(/^(\d{1,2})点(半|\d{1,2}分?)?(?:[\s,，:：]+)?(.*)$/);
        if (cnTime) {
          const hh = Number(cnTime[1]);
          let mm = 0;
          if (cnTime[2] === '半') mm = 30;
          else if (cnTime[2]) mm = Number(cnTime[2].replace('分', ''));
          if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
            time = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
            line = (cnTime[3] || '').trim();
          }
        } else {
          // 4. Period keywords: 上午 / 中午 / 下午 / 傍晚 / 晚上
          const periodMap = {
            清晨: '08:00',
            早上: '08:30',
            上午: '09:30',
            中午: '12:00',
            下午: '14:30',
            傍晚: '17:30',
            晚上: '19:30',
            晚间: '20:00'
          };
          const pMatch = line.match(/^(清晨|早上|上午|中午|下午|傍晚|晚上|晚间)(?:[\s,，:：]+)?(.*)$/);
          if (pMatch) {
            time = periodMap[pMatch[1]];
            line = (pMatch[2] || '').trim();
          }
        }
      }
    }

    if (!line) return null;

    // Extract inline notes: 备注：... / 贴士：...
    let notes = '';
    const notesMatch = line.match(/(?:^|\s|[,，;；])(?:备注|贴士|说明|tips?)[:：]\s*(.+)$/i);
    if (notesMatch) {
      notes = notesMatch[1].trim();
      line = line.slice(0, notesMatch.index).trim();
    }

    // Extract inline location: 地址：... / 地点：...
    let location = '';
    const locMatch = line.match(/(?:^|\s|[,，;；])(?:地址|地点)[:：]\s*([^,，;；]+)$/);
    if (locMatch) {
      location = locMatch[1].trim();
      line = line.slice(0, locMatch.index).trim();
    }

    // Extract cost: ¥48 / ￥120 / 48元 / 80块 / 人均80
    let cost = 0;
    const costMatch =
      line.match(/[¥￥]\s*(\d+(?:\.\d+)?)/) ||
      line.match(/(?:人均|约|门票|费用)?\s*(\d+)\s*(?:元|块|rmb|hkd|mop)/i);
    if (costMatch) {
      cost = Math.round(Number(costMatch[1]) || 0);
      line = line.replace(costMatch[0], ' ').replace(/\s+/g, ' ').trim();
    }

    // Extract transport in parentheses or trailing keyword
    let transport = '';
    const parenTransport = line.match(/[（(]([^）)]*(?:顺风车|打车|出租车|滴滴|地铁|高铁|动车|飞机|航班|公交|大巴|轮渡|天星小轮|坐船|船|步行|自驾)[^）)]*)[）)]/);
    if (parenTransport) {
      transport = parenTransport[1].trim();
      line = line.replace(parenTransport[0], ' ').replace(/\s+/g, ' ').trim();
    } else {
      const explicitTrans = line.match(/(?:^|\s|[,，;；])交通[:：]\s*([^,，;；]+)$/);
      if (explicitTrans) {
        transport = explicitTrans[1].trim();
        line = line.slice(0, explicitTrans.index).trim();
      }
    }

    const title = line.replace(/^[:：\-—·\s]+|[,，;；\s]+$/g, '').trim();
    if (!title) return null;

    if (!time) {
      if (prevTime && prevTime.includes(':')) {
        const [ph, pm] = prevTime.split(':').map(Number);
        const nextH = Math.min(23, (Number.isNaN(ph) ? 9 : ph) + 1);
        time = `${String(nextH).padStart(2, '0')}:${String(Number.isNaN(pm) ? 0 : pm).padStart(2, '0')}`;
      } else {
        time = '09:30';
      }
    }

    return {
      id: uid('stop'),
      time,
      endTime,
      duration: '',
      category: detectCategoryFromText(`${title} ${transport}`),
      title,
      status: 'planned',
      location,
      cost,
      transport,
      detail: '',
      notes
    };
  }

  function parseItineraryText(rawText, baseDateStr) {
    const lines = String(rawText || '').split(/\r?\n/);
    const days = [];
    let currentDay = null;
    let hasExplicitDays = false;

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      const dayHeader = parseDayHeaderLine(line, baseDateStr);
      if (dayHeader) {
        hasExplicitDays = true;
        currentDay = {
          dayNumber: dayHeader.dayNumber,
          date: dayHeader.date,
          title: dayHeader.title,
          items: []
        };
        days.push(currentDay);
        continue;
      }

      // Attach follow-up metadata lines ("备注：...", "交通：...", "地址：...") to previous stop
      if (currentDay && currentDay.items.length > 0) {
        const attachNote = line.match(/^(?:备注|贴士|说明)[:：]\s*(.+)$/);
        if (attachNote) {
          const prev = currentDay.items[currentDay.items.length - 1];
          prev.notes = prev.notes ? `${prev.notes}\n${attachNote[1].trim()}` : attachNote[1].trim();
          continue;
        }
        const attachLoc = line.match(/^(?:地址|地点)[:：]\s*(.+)$/);
        if (attachLoc) {
          currentDay.items[currentDay.items.length - 1].location = attachLoc[1].trim();
          continue;
        }
        const attachTrans = line.match(/^交通[:：]\s*(.+)$/);
        if (attachTrans) {
          currentDay.items[currentDay.items.length - 1].transport = attachTrans[1].trim();
          continue;
        }
      }

      if (!currentDay) {
        currentDay = { dayNumber: null, date: '', title: '导入行程', items: [] };
        days.push(currentDay);
      }

      const prevTime = currentDay.items.length > 0 ? currentDay.items[currentDay.items.length - 1].time : '';
      const stop = parseSingleStopLine(line, prevTime);
      if (stop) {
        currentDay.items.push(stop);
      }
    }

    const nonEmptyDays = days.filter((d) => d.items.length > 0 || (hasExplicitDays && d.title));
    const totalItems = nonEmptyDays.reduce((sum, d) => sum + d.items.length, 0);
    return { days: nonEmptyDays, totalItems, hasExplicitDays };
  }

  function updateTextImportModeUi() {
    const mode = $('textImportModeSelect').value;
    $('textImportTargetDayWrap').classList.toggle('hidden', mode !== 'day');
    $('textImportNewTitleWrap').classList.toggle('hidden', mode !== 'new');
  }

  function renderTextImportPreview() {
    const trip = getActiveTrip();
    const raw = $('textImportInput').value;
    const parsed = parseItineraryText(raw, trip?.startDate || '');
    const previewEl = $('textImportPreview');
    const submitBtn = $('textImportSubmitBtn');

    if (parsed.totalItems === 0) {
      previewEl.innerHTML = '<div class="import-preview-empty">输入或粘贴行程文字后，这里会实时显示解析预览</div>';
      submitBtn.disabled = true;
      return;
    }

    // Auto-switch to "merge" if user pasted multiple explicit days while still on default "day"
    if (parsed.hasExplicitDays && parsed.days.length > 1 && $('textImportModeSelect').dataset.userChanged !== '1') {
      $('textImportModeSelect').value = 'merge';
      updateTextImportModeUi();
    }

    submitBtn.disabled = false;
    const summaryText = `已识别 ${parsed.days.length} 天 · 共 ${parsed.totalItems} 条行程`;
    const daysHtml = parsed.days
      .map((d, idx) => {
        const dayLabel = d.dayNumber ? `D${d.dayNumber} · ${d.title}` : d.title || `第 ${idx + 1} 天`;
        const dateTag = d.date ? ` (${formatDateCompact(d.date)})` : '';
        const itemsHtml = d.items
          .map((item) => {
            const cat = CATEGORIES[item.category] || CATEGORIES.other;
            const timeStr = item.endTime ? `${item.time}-${item.endTime}` : item.time;
            const extras = [item.transport, item.location, item.cost > 0 ? `¥${item.cost}` : '']
              .filter(Boolean)
              .join(' · ');
            return `
              <div class="import-preview-item">
                <span class="import-preview-time">${escapeHtml(timeStr)}</span>
                <span class="cat-badge ${cat.cls}">${escapeHtml(cat.label)}</span>
                <span>${escapeHtml(item.title)}</span>
                ${extras ? `<span class="import-preview-meta">${escapeHtml(extras)}</span>` : ''}
              </div>
            `;
          })
          .join('');
        return `
          <div class="import-preview-day">
            <div class="import-preview-day-title">${escapeHtml(dayLabel + dateTag)}</div>
            ${itemsHtml}
          </div>
        `;
      })
      .join('');

    previewEl.innerHTML = `<div class="import-preview-summary">${escapeHtml(summaryText)}</div>${daysHtml}`;
  }

  function openTextImportModal() {
    const trip = getActiveTrip();
    const select = $('textImportTargetDaySelect');
    const days = (trip && trip.days) || [];

    select.innerHTML = days
      .map((d, idx) => {
        const dt = d.date ? ` (${formatDateCompact(d.date)})` : '';
        return `<option value="${escapeHtml(d.id)}">D${idx + 1}${escapeHtml(dt)} · ${escapeHtml(d.title || `第${idx + 1}天`)}</option>`;
      })
      .join('');

    if (state.activeDayId !== 'all' && days.some((d) => d.id === state.activeDayId)) {
      select.value = state.activeDayId;
    } else if (days.length > 0) {
      select.value = days[0].id;
    }

    $('textImportInput').value = '';
    $('textImportNewTitleInput').value = '';
    $('textImportModeSelect').value = days.length > 0 ? 'day' : 'new';
    $('textImportModeSelect').dataset.userChanged = '0';
    updateTextImportModeUi();
    renderTextImportPreview();
    openModal('textImportModal');
    setTimeout(() => $('textImportInput').focus(), 40);
  }

  async function handleTextImportSubmit(e) {
    e.preventDefault();
    const trip = getActiveTrip();
    const raw = $('textImportInput').value;
    const parsed = parseItineraryText(raw, trip?.startDate || '');
    if (parsed.totalItems === 0) {
      showToast('没有识别到可导入的行程，请检查输入内容');
      return;
    }

    const mode = $('textImportModeSelect').value;

    if (mode === 'new' || !trip) {
      const customTitle = $('textImportNewTitleInput').value.trim();
      const firstDate = parsed.days.find((d) => d.date)?.date || '';
      const lastDate = [...parsed.days].reverse().find((d) => d.date)?.date || firstDate;
      const newTrip = {
        id: uid('trip'),
        title: customTitle || parsed.days[0]?.title || '导入的新行程',
        destination: '',
        startDate: firstDate,
        endDate: lastDate,
        subtitle: '',
        theme: 'theme-paris',
        updatedAt: new Date().toISOString(),
        updatedBy: state.authorName,
        days: parsed.days.map((d, idx) => ({
          id: uid('day'),
          date: d.date || '',
          startTime: '',
          endTime: '',
          title: d.title || `第 ${idx + 1} 天`,
          summary: '',
          items: d.items.sort((a, b) => String(a.time).localeCompare(String(b.time)))
        }))
      };
      state.trips.unshift(newTrip);
      state.activeTripId = newTrip.id;
      state.activeDayId = 'all';
      updateUrlParams(newTrip.id);
      closeModal('textImportModal');
      await persistActiveTrip(`已导入并创建新行程（共 ${parsed.totalItems} 项）`);
      return;
    }

    if (mode === 'day') {
      const targetDayId = $('textImportTargetDaySelect').value;
      const targetDay = trip.days.find((d) => d.id === targetDayId) || trip.days[0];
      if (!targetDay) return;
      const allItems = parsed.days.flatMap((d) => d.items);
      targetDay.items = targetDay.items || [];
      targetDay.items.push(...allItems);
      targetDay.items.sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
      state.activeDayId = targetDay.id;
      closeModal('textImportModal');
      await persistActiveTrip(`已导入 ${allItems.length} 条行程到「${targetDay.title}」`);
      return;
    }

    // mode === 'merge': match by dayNumber or date, otherwise append as new day
    trip.days = trip.days || [];
    for (const parsedDay of parsed.days) {
      let target = null;
      if (parsedDay.dayNumber && parsedDay.dayNumber >= 1 && parsedDay.dayNumber <= trip.days.length) {
        target = trip.days[parsedDay.dayNumber - 1];
      } else if (parsedDay.date) {
        target = trip.days.find((d) => d.date === parsedDay.date);
      }

      if (target) {
        if (parsedDay.title && /^第\s*\d+\s*天/.test(target.title || '')) {
          target.title = parsedDay.title;
        }
        target.items = target.items || [];
        target.items.push(...parsedDay.items);
        target.items.sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
      } else {
        const lastDay = trip.days[trip.days.length - 1];
        const autoDate = parsedDay.date || (lastDay && lastDay.date ? nextDateString(lastDay.date) : '');
        trip.days.push({
          id: uid('day'),
          date: autoDate,
          startTime: '',
          endTime: '',
          title: parsedDay.title || `第 ${trip.days.length + 1} 天`,
          summary: '',
          items: parsedDay.items.sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')))
        });
      }
    }

    closeModal('textImportModal');
    await persistActiveTrip(`已按天合并导入 ${parsed.totalItems} 条行程`);
  }

  // ---------- Action Handlers ----------
  async function handleToggleStopStatus(dayId, stopId) {
    if (state.readOnly) return;
    const trip = getActiveTrip();
    const day = trip && trip.days.find((d) => d.id === dayId);
    const stop = day && day.items.find((i) => i.id === stopId);
    if (!stop) return;

    const current = STATUSES[stop.status] || STATUSES.planned;
    stop.status = current.next;
    await persistActiveTrip(`已标记为：${STATUSES[stop.status].label}`);
  }

  async function handleMoveStop(dayId, stopId, direction) {
    if (state.readOnly) return;
    const trip = getActiveTrip();
    const day = trip && trip.days.find((d) => d.id === dayId);
    if (!day || !day.items) return;

    const idx = day.items.findIndex((i) => i.id === stopId);
    if (idx < 0) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= day.items.length) return;

    const [moved] = day.items.splice(idx, 1);
    day.items.splice(targetIdx, 0, moved);
    await persistActiveTrip('已调整行程顺序');
  }

  async function handleDeleteStop(dayId, stopId) {
    if (state.readOnly) return;
    const trip = getActiveTrip();
    const day = trip && trip.days.find((d) => d.id === dayId);
    if (!day || !day.items) return;
    const stop = day.items.find((i) => i.id === stopId);
    if (!stop) return;
    if (!confirm(`确定删除行程「${stop.title}」吗？`)) return;

    day.items = day.items.filter((i) => i.id !== stopId);
    await persistActiveTrip('已删除行程节点');
  }

  // ---------- Event Binding ----------
  function bindEvents() {
    // Trip dropdown toggle
    $('tripSwitcherBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      const dd = $('tripDropdown');
      const isOpen = !dd.classList.contains('hidden');
      dd.classList.toggle('hidden', isOpen);
      $('tripSwitcherBtn').setAttribute('aria-expanded', String(!isOpen));
    });

    document.addEventListener('click', (e) => {
      if (!$('tripSwitcher').contains(e.target)) {
        $('tripDropdown').classList.add('hidden');
        $('tripSwitcherBtn').setAttribute('aria-expanded', 'false');
      }
    });

    $('tripDropdownList').addEventListener('click', (e) => {
      const item = e.target.closest('[data-select-trip]');
      if (!item) return;
      state.activeTripId = item.dataset.selectTrip;
      state.activeDayId = 'all';
      $('tripDropdown').classList.add('hidden');
      updateUrlParams(state.activeTripId);
      renderAll();
    });

    $('createTripFromMenuBtn').addEventListener('click', () => {
      $('tripDropdown').classList.add('hidden');
      openTripModal('create');
    });

    $('syncStatusBtn').addEventListener('click', () => openShareModal('cloudSyncTab'));
    $('textImportBtn').addEventListener('click', openTextImportModal);
    $('shareBtn').addEventListener('click', () => openShareModal('shareLinkTab'));
    $('editTripBtn').addEventListener('click', () => openTripModal('edit'));
    $('printBtn').addEventListener('click', () => window.print());
    $('addDayBtn').addEventListener('click', () => openDayModal(null));

    $('textImportInput').addEventListener('input', renderTextImportPreview);
    $('textImportModeSelect').addEventListener('change', () => {
      $('textImportModeSelect').dataset.userChanged = '1';
      updateTextImportModeUi();
    });
    $('fillImportSampleBtn').addEventListener('click', () => {
      $('textImportInput').value = [
        'Day 2 12/31 澳门一日游',
        '09:00 拱北口岸过关',
        '10:30-12:00 大三巴牌坊 & 恋爱巷',
        '12:30 官也街吃猪扒包、蛋挞 ¥80 备注：试试安德鲁蛋挞',
        '15:30 威尼斯人、伦敦人拍照（打车）',
        '20:00 返程回珠海酒店（打车）'
      ].join('\n');
      renderTextImportPreview();
    });
    $('textImportForm').addEventListener('submit', handleTextImportSubmit);

    $('fabAddStopBtn').addEventListener('click', () => {
      const targetDay = state.activeDayId !== 'all' ? state.activeDayId : getActiveTrip()?.days?.[0]?.id;
      openStopModal(targetDay, null);
    });

    $('authorBtn').addEventListener('click', () => {
      $('authorNicknameInput').value = state.authorName;
      openModal('authorModal');
      setTimeout(() => $('authorNicknameInput').focus(), 40);
    });

    $('authorForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('authorNicknameInput').value.trim();
      if (!name) return;
      state.authorName = name;
      localStorage.setItem(AUTHOR_KEY, name);
      closeModal('authorModal');
      renderTopBar();
      showToast(`你好，${name}！`);
    });

    $('enableEditModeBtn').addEventListener('click', () => {
      state.readOnly = false;
      updateUrlParams(state.activeTripId);
      renderAll();
      showToast('已切换为共同编辑模式');
    });

    // Collapsible filter panel toggle
    $('filterToggleBtn').addEventListener('click', () => {
      const panel = $('filterPanel');
      const isHidden = panel.classList.toggle('hidden');
      $('filterToggleBtn').setAttribute('aria-expanded', String(!isHidden));
      if (!isHidden) {
        setTimeout(() => $('searchInput').focus(), 40);
      }
    });

    // Day tabs & category chips
    $('dayTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-day-tab]');
      if (!btn) return;
      state.activeDayId = btn.dataset.dayTab;
      renderControls();
      renderDays();
    });

    $('categoryChips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cat-filter]');
      if (!btn) return;
      state.categoryFilter = btn.dataset.catFilter;
      renderControls();
      renderDays();
    });

    $('searchInput').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderControls();
      renderDays();
    });

    // Timeline delegated clicks
    $('daysContainer').addEventListener('click', (e) => {
      const jumpChip = e.target.closest('[data-jump-stop]');
      if (jumpChip) {
        const row = document.querySelector(`[data-stop-id="${CSS.escape(jumpChip.dataset.jumpStop)}"]`);
        if (row) {
          row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return;
      }

      const addBtn = e.target.closest('[data-add-stop-day]');
      if (addBtn) {
        openStopModal(addBtn.dataset.addStopDay, null);
        return;
      }

      const editDayBtn = e.target.closest('[data-edit-day]');
      if (editDayBtn) {
        openDayModal(editDayBtn.dataset.editDay);
        return;
      }

      const statusBtn = e.target.closest('[data-toggle-status]');
      if (statusBtn) {
        handleToggleStopStatus(statusBtn.dataset.dayId, statusBtn.dataset.toggleStatus);
        return;
      }

      const moveBtn = e.target.closest('[data-move-stop]');
      if (moveBtn) {
        handleMoveStop(moveBtn.dataset.dayId, moveBtn.dataset.stopId, moveBtn.dataset.moveStop);
        return;
      }

      const editStopBtn = e.target.closest('[data-edit-stop]');
      if (editStopBtn) {
        openStopModal(editStopBtn.dataset.dayId, editStopBtn.dataset.editStop);
        return;
      }

      const delStopBtn = e.target.closest('[data-delete-stop]');
      if (delStopBtn) {
        handleDeleteStop(delStopBtn.dataset.dayId, delStopBtn.dataset.deleteStop);
      }
    });

    // Pickers & forms
    $('stopCategoryPicker').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-cat]');
      if (!btn) return;
      state.selectedStopCategory = btn.dataset.pickCat;
      renderStopCategoryPicker();
    });

    $('themePicker').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-theme]');
      if (!btn) return;
      state.selectedTripTheme = btn.dataset.pickTheme;
      renderThemePicker();
    });

    $('stopForm').addEventListener('submit', handleSaveStop);
    $('dayForm').addEventListener('submit', handleSaveDay);
    $('deleteDayBtn').addEventListener('click', handleDeleteDay);
    $('tripForm').addEventListener('submit', handleSaveTrip);
    $('deleteTripBtn').addEventListener('click', handleDeleteTrip);

    // Share modal tabs & actions
    document.querySelectorAll('.modal-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchShareTab(btn.dataset.tab));
    });

    $('copyCollabLinkBtn').addEventListener('click', () => {
      copyText($('collabLinkInput').value, '已复制协作链接，发给旅伴就能一起编辑！');
    });

    $('copyReadonlyLinkBtn').addEventListener('click', () => {
      copyText($('readonlyLinkInput').value, '已复制只读浏览链接');
    });

    $('generateSnapshotBtn').addEventListener('click', () => {
      const trip = getActiveTrip();
      if (!trip) return;
      const encoded = window.TripShareCodec.encodeTripSnapshot(trip);
      const snapshotUrl = `${location.origin}${location.pathname}#share=${encoded}`;
      $('snapshotLinkInput').value = snapshotUrl;
      copyText(snapshotUrl, '已生成并复制快照分享链接！');
    });

    $('copySqlBtn').addEventListener('click', () => {
      copyText($('sqlPreview').textContent, '已复制 Supabase 建表 SQL');
    });

    $('cloudConfigForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const url = $('supabaseUrlInput').value.trim();
      const key = $('supabaseKeyInput').value.trim();
      try {
        showToast('正在连接 Supabase 云端...');
        await storage.connectSupabase(url, key, state.trips);
        state.trips = await storage.listTrips();
        if (!state.trips.some((t) => t.id === state.activeTripId) && state.trips[0]) {
          state.activeTripId = state.trips[0].id;
        }
        renderAll();
        showToast('☁️ 已成功连接 Supabase 云端实时协作！');
        closeModal('shareModal');
      } catch (err) {
        showToast('连接失败，请检查 URL / Key 和是否已执行建表 SQL');
        console.error(err);
      }
    });

    $('disconnectCloudBtn').addEventListener('click', async () => {
      await storage.disconnectSupabase();
      state.trips = await storage.listTrips();
      if (state.trips.length === 0) {
        const sample = createSampleTrip();
        state.trips = [sample];
        await storage.saveTrip(sample, state.authorName);
      }
      state.activeTripId = state.trips[0].id;
      renderAll();
      showToast('已断开云端配置');
      closeModal('shareModal');
    });

    // Export / Import JSON
    $('exportJsonBtn').addEventListener('click', () => {
      const trip = getActiveTrip();
      if (!trip) return;
      const blob = new Blob([JSON.stringify(trip, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${trip.title || 'trip-journal'}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      showToast('已导出 JSON 文件');
    });

    $('importJsonInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || !parsed.title || !Array.isArray(parsed.days)) {
          throw new Error('JSON 格式不符合行程文件规范');
        }
        const imported = {
          ...parsed,
          id: parsed.id || uid('trip'),
          updatedAt: new Date().toISOString(),
          updatedBy: state.authorName
        };
        const existingIdx = state.trips.findIndex((t) => t.id === imported.id);
        if (existingIdx >= 0) {
          state.trips[existingIdx] = imported;
        } else {
          state.trips.unshift(imported);
        }
        state.activeTripId = imported.id;
        state.activeDayId = 'all';
        await persistActiveTrip(`已导入行程「${imported.title}」`);
        closeModal('shareModal');
      } catch (err) {
        showToast('导入失败：' + err.message);
      } finally {
        e.target.value = '';
      }
    });

    // Custom Date & Time Picker bindings
    document.querySelectorAll('[data-date-picker]').forEach((input) => {
      input.addEventListener('click', (e) => {
        e.stopPropagation();
        openDatePicker(input);
      });
      input.addEventListener('blur', () => {
        const norm = normalizeDateString(input.value);
        if (norm) input.value = norm;
      });
    });

    document.querySelectorAll('[data-open-date]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openDatePicker($(btn.dataset.openDate));
      });
    });

    document.querySelectorAll('[data-time-picker]').forEach((input) => {
      input.addEventListener('click', (e) => {
        e.stopPropagation();
        openTimePicker(input);
      });
      input.addEventListener('blur', () => {
        const norm = normalizeTimeString(input.value);
        if (norm) input.value = norm;
      });
    });

    document.querySelectorAll('[data-open-time]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openTimePicker($(btn.dataset.openTime));
      });
    });

    $('datePickerPopover').addEventListener('click', (e) => {
      e.stopPropagation();
      const navBtn = e.target.closest('[data-cal-nav]');
      if (navBtn) {
        const delta = Number(navBtn.dataset.calNav);
        const dt = new Date(pickerState.viewYear, pickerState.viewMonth + delta, 1);
        pickerState.viewYear = dt.getFullYear();
        pickerState.viewMonth = dt.getMonth();
        renderDatePicker();
        return;
      }
      const selectBtn = e.target.closest('[data-cal-select]');
      if (selectBtn && pickerState.activeDateInput) {
        pickerState.activeDateInput.value = selectBtn.dataset.calSelect;
        // If user just changed start date and end date is earlier, gently shift end date too
        if (pickerState.activeDateInput.id === 'tripStartDateInput') {
          const endInput = $('tripEndDateInput');
          if (endInput.value && endInput.value < selectBtn.dataset.calSelect) {
            const trip = getActiveTrip();
            const span = Math.max(0, (trip?.days?.length || 1) - 1);
            let shifted = selectBtn.dataset.calSelect;
            for (let i = 0; i < span; i++) shifted = nextDateString(shifted);
            endInput.value = shifted;
          }
        }
        closePickers();
        return;
      }
      const todayBtn = e.target.closest('[data-cal-today]');
      if (todayBtn && pickerState.activeDateInput) {
        pickerState.activeDateInput.value = todayBtn.dataset.calToday;
        closePickers();
        return;
      }
      if (e.target.closest('[data-cal-clear]') && pickerState.activeDateInput) {
        pickerState.activeDateInput.value = '';
        closePickers();
      }
    });

    $('timePickerPopover').addEventListener('click', (e) => {
      e.stopPropagation();
      const quick = e.target.closest('[data-time-quick]');
      if (quick && pickerState.activeTimeInput) {
        pickerState.activeTimeInput.value = quick.dataset.timeQuick;
        closePickers();
        return;
      }
      const hourBtn = e.target.closest('[data-time-hour]');
      if (hourBtn && pickerState.activeTimeInput) {
        const cur = normalizeTimeString(pickerState.activeTimeInput.value) || '09:30';
        const [, mm] = cur.split(':');
        pickerState.activeTimeInput.value = `${hourBtn.dataset.timeHour}:${mm}`;
        renderTimePicker();
        return;
      }
      const minBtn = e.target.closest('[data-time-min]');
      if (minBtn && pickerState.activeTimeInput) {
        const cur = normalizeTimeString(pickerState.activeTimeInput.value) || '09:30';
        const [hh] = cur.split(':');
        pickerState.activeTimeInput.value = `${hh}:${minBtn.dataset.timeMin}`;
        closePickers();
        return;
      }
      if (e.target.closest('[data-time-clear]') && pickerState.activeTimeInput) {
        pickerState.activeTimeInput.value = '';
        closePickers();
        return;
      }
      if (e.target.closest('[data-time-done]')) {
        closePickers();
      }
    });

    document.addEventListener('click', (e) => {
      if (
        !$('datePickerPopover').contains(e.target) &&
        !$('timePickerPopover').contains(e.target) &&
        !e.target.closest('[data-date-picker],[data-open-date],[data-time-picker],[data-open-time]')
      ) {
        closePickers();
      }
    });

    // Modal close buttons & backdrop click
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });

    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) {
          closePickers();
          backdrop.classList.add('hidden');
        }
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!$('datePickerPopover').classList.contains('hidden') || !$('timePickerPopover').classList.contains('hidden')) {
          closePickers();
        } else {
          closeAllModals();
        }
      }
    });
  }

  // ---------- Bootstrap ----------
  async function init() {
    bindEvents();

    const params = new URLSearchParams(location.search);
    const requestedTripId = params.get('trip');
    state.readOnly = params.get('mode') === 'view';

    storage.setListeners({
      onStatusChange(status) {
        state.syncStatus = status;
        renderSyncStatus();
      },
      onRemoteUpdate(updatedTrip, editor) {
        const idx = state.trips.findIndex((t) => t.id === updatedTrip.id);
        if (idx >= 0) {
          state.trips[idx] = updatedTrip;
        } else {
          state.trips.unshift(updatedTrip);
        }
        renderAll();
        if (updatedTrip.id === state.activeTripId) {
          showToast(`✨ ${editor} 刚刚更新了行程`);
        }
      },
      onRemoteDelete(deletedId) {
        state.trips = state.trips.filter((t) => t.id !== deletedId);
        if (state.activeTripId === deletedId) {
          state.activeTripId = state.trips[0]?.id || null;
          state.activeDayId = 'all';
        }
        renderAll();
        showToast('有旅伴删除了一份行程');
      }
    });

    await storage.init();

    try {
      state.trips = await storage.listTrips();
    } catch (err) {
      console.error(err);
      state.trips = [];
    }

    // Check if opened via #share=<snapshot>
    if (location.hash.startsWith('#share=')) {
      try {
        const encoded = location.hash.slice('#share='.length);
        const sharedTrip = window.TripShareCodec.decodeTripSnapshot(encoded);
        if (sharedTrip && sharedTrip.title && Array.isArray(sharedTrip.days)) {
          const existsIdx = state.trips.findIndex((t) => t.id === sharedTrip.id);
          if (existsIdx >= 0) {
            state.trips[existsIdx] = sharedTrip;
          } else {
            state.trips.unshift(sharedTrip);
          }
          state.activeTripId = sharedTrip.id;
          await storage.saveTrip(sharedTrip, sharedTrip.updatedBy || '分享链接');
          history.replaceState({}, '', `${location.pathname}?trip=${encodeURIComponent(sharedTrip.id)}`);
          showToast(`已载入分享行程「${sharedTrip.title}」`);
        }
      } catch (err) {
        console.warn('Invalid snapshot share hash:', err);
      }
    }

    // Seed initial trips on first visit (prefer bundled initial-trips.json, fallback to sample)
    if (state.trips.length === 0) {
      let seeded = [];
      try {
        const res = await fetch('./initial-trips.json', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.trips) && data.trips.length > 0) {
            seeded = data.trips;
          }
        }
      } catch {
        // Fallback to default sample trip
      }
      if (seeded.length === 0) {
        seeded = [createSampleTrip()];
      }
      state.trips = seeded;
      for (const t of seeded) {
        await storage.saveTrip(t, t.updatedBy || '初始行程');
      }
    }

    if (!state.activeTripId) {
      if (requestedTripId && state.trips.some((t) => t.id === requestedTripId)) {
        state.activeTripId = requestedTripId;
      } else {
        state.activeTripId = state.trips[0].id;
      }
    }

    updateUrlParams(state.activeTripId);
    renderAll();
  }

  init();
})();
