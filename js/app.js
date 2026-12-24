// ==================== STATE ====================
let state = {
  orders: [],
  reviews: [],
  alipayWithdrawals: [],
  contentCreatorExpenses: [],
  settings: {
    yuanToByn: 4.5,
    yuanToBynExchange: 4.2,
    yuanToRub: 12.0,
    dollarToYuan: 7.0,
    autoPricePerKg: 6,
    autoTariffs: {
      standard: { priceUsdPerKg: 5.5, dollarToYuan: 7 },
      economy: { priceUsdPerKg: 3.9, dollarToYuan: 7 }
    },
    airTariffs: { standard: 120, economy: 110, fast: 100 }
  }
};

let db = null;
let useFirebase = false;
let selectedStatsMonth = getMonthKey(new Date());

// ==================== INIT ====================
document.addEventListener('DOMContentLoaded', () => {
  if (location.hostname === 'und33rrr.github.io') initFirebase();
  else setSyncStatus('Локальная копия', false);
  if(location.origin==='http://127.0.0.1:8765'){
    const link=document.createElement('a')
    link.href='/tests/demo.html'
    link.className='btn'
    link.textContent='Проверить Европочту на тестовых товарах'
    document.getElementById('parcels').before(link)
  }
  loadLocal();
  initNavigation();
  renderAll();
});

function initFirebase() {
  if (typeof firebaseConfig === 'undefined' || firebaseConfig.apiKey === 'YOUR_API_KEY') {
    useFirebase = false;
    setSyncStatus('Офлайн режим', false);
    return;
  }
  try {
    firebase.initializeApp(firebaseConfig);
    db = firebase.database();
    useFirebase = true;
    listenFirebase();
    setSyncStatus('Синхронизировано ✓', true);
  } catch (e) {
    useFirebase = false;
    setSyncStatus('Ошибка Firebase', false);
  }
}

function listenFirebase() {
  db.ref('orders').on('value', snap => {
    state.orders = snap.val() || [];
    renderAll();
    setSyncStatus('Синхронизировано ✓', true);
    saveLocal();
  });
  db.ref('reviews').on('value', snap => {
    state.reviews = snap.val() || [];
    renderAll();
    saveLocal();
  });
  db.ref('alipayWithdrawals').on('value', snap => {
    state.alipayWithdrawals = toArray(snap.val());
    renderAll();
    saveLocal();
  });
  db.ref('contentCreatorExpenses').on('value', snap => {
    state.contentCreatorExpenses = toArray(snap.val());
    renderAll();
    saveLocal();
  });
  db.ref('settings').on('value', snap => {
    if (snap.val()) {
      state.settings = mergeSettings(snap.val());
      loadSettingsForm();
      renderAll();
    }
  });
}

function setSyncStatus(text, ok) {
  const el = document.getElementById('syncStatus');
  if (el) {
    el.textContent = text;
    el.classList.toggle('synced', ok);
  }
}

// ==================== LOCAL STORAGE ====================
function saveLocal() {
  localStorage.setItem('underrbuy_crm', JSON.stringify(state));
}

function loadLocal() {
  const data = localStorage.getItem('underrbuy_crm');
  if (data) {
    const saved = JSON.parse(data);
    state = {
      ...state,
      ...saved,
      orders: toArray(saved.orders),
      reviews: toArray(saved.reviews),
      alipayWithdrawals: toArray(saved.alipayWithdrawals),
      contentCreatorExpenses: toArray(saved.contentCreatorExpenses),
      settings: mergeSettings(saved.settings)
    };
  }
  loadSettingsForm();
}

function mergeSettings(incoming = {}) {
  const incomingAutoTariffs = incoming.autoTariffs || {};
  return {
    ...state.settings,
    ...incoming,
    airTariffs: {
      ...state.settings.airTariffs,
      ...(incoming.airTariffs || {})
    },
    autoTariffs: {
      standard: {
        ...state.settings.autoTariffs.standard,
        ...(incomingAutoTariffs.standard || {})
      },
      economy: {
        ...state.settings.autoTariffs.economy,
        ...(incomingAutoTariffs.economy || {})
      }
    }
  };
}

// ==================== FIREBASE SAVE ====================
function firebaseSave(path, data) {
  if (!useFirebase || !db) return;
  if(path==='orders') data=data.map(({post,parcel,euTrack,...rest})=>rest);
  db.ref(path).set(data);
}

// ==================== NAVIGATION ====================
function initNavigation() {
  document.querySelectorAll('.nav-item, .bottom-nav-item').forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      const page = item.dataset.page;
      navigateTo(page);
    });
  });
}

function navigateTo(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item, .bottom-nav-item').forEach(n => n.classList.remove('active'));

  document.getElementById('page-' + page).classList.add('active');
  document.querySelectorAll(`[data-page="${page}"]`).forEach(n => n.classList.add('active'));
}

// ==================== RENDER ====================
function renderAll() {
  renderDashboard();
  renderOrders();
  renderReviews();
}

function renderDashboard() {
  // Stats
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekStart = new Date(now);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  weekStart.setHours(0, 0, 0, 0);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const yearStart = new Date(now.getFullYear(), 0, 1);

  const calcProfit = (from, to) => state.orders
    .filter(o => o.createdAt >= from.getTime() && o.createdAt <= to.getTime())
    .reduce((sum, o) => sum + getProfitByn(o), 0);

  const todayProfit = calcProfit(todayStart, now);
  const weekProfit = calcProfit(weekStart, now);
  const monthGrossProfit = calcProfit(monthStart, now);
  const yearGrossProfit = calcProfit(yearStart, now);

  const rate = state.settings.yuanToBynExchange || state.settings.yuanToByn;
  const currentMonth = getMonthKey(now);
  const monthExpenses = getMonthExpenses(currentMonth)
    .reduce((sum, expense) => sum + getExpenseByn(expense), 0);
  const yearExpenses = state.contentCreatorExpenses
    .filter(expense => (expense.month || '').startsWith(String(now.getFullYear()) + '-'))
    .reduce((sum, expense) => sum + getExpenseByn(expense), 0);
  const monthNetProfit = monthGrossProfit - monthExpenses;
  const yearNetProfit = yearGrossProfit - yearExpenses;

  document.getElementById('statToday').textContent = formatMoney(todayProfit) + ' BYN';
  document.getElementById('statTodayYuan').textContent = '≈ ' + formatMoney(todayProfit / rate) + ' ¥';
  document.getElementById('statWeek').textContent = formatMoney(weekProfit) + ' BYN';
  document.getElementById('statWeekYuan').textContent = '≈ ' + formatMoney(weekProfit / rate) + ' ¥';
  document.getElementById('statMonth').textContent = formatMoney(monthNetProfit) + ' BYN';
  document.getElementById('statMonthYuan').textContent = 'До зарплат: ' + formatMoney(monthGrossProfit) + ' BYN';
  document.getElementById('statYear').textContent = formatMoney(yearNetProfit) + ' BYN';
  document.getElementById('statYearYuan').textContent = 'Зарплаты: ' + formatMoney(yearExpenses) + ' BYN';

  setValueTone(document.getElementById('statMonth'), monthNetProfit);
  setValueTone(document.getElementById('statYear'), yearNetProfit);
  renderMonthlyStatistics();

  // Alipay balance
  const totalEarned = state.orders.reduce((sum, o) => sum + getProfitYuan(o), 0);
  const totalWithdrawn = state.alipayWithdrawals.reduce((sum, w) => sum + (w.amountYuan || 0), 0);
  document.getElementById('alipayBalance').textContent = formatMoney(totalEarned - totalWithdrawn) + ' ¥';

  // Recent orders
  const recent = [...state.orders].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5);
  const container = document.getElementById('recentOrders');
  if (recent.length === 0) {
    container.innerHTML = '<div class="empty-state">Нет заказов</div>';
    return;
  }
  container.innerHTML = recent.map(o => renderOrderCard(o, true)).join('');
}

function getMonthKey(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthKey) {
  if (!/^\d{4}-\d{2}$/.test(monthKey || '')) return monthKey || '';
  const [year, month] = monthKey.split('-').map(Number);
  const label = new Intl.DateTimeFormat('ru-RU', {
    month: 'long',
    year: 'numeric'
  }).format(new Date(year, month - 1, 1));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function getExpenseRate(expense) {
  return expense.rateYuanToByn || state.settings.yuanToBynExchange || state.settings.yuanToByn;
}

function getExpenseByn(expense) {
  return (expense.amountYuan || 0) * getExpenseRate(expense);
}

function getMonthExpenses(monthKey) {
  return state.contentCreatorExpenses.filter(expense => expense.month === monthKey);
}

function getMonthSummary(monthKey) {
  const orders = state.orders.filter(order => getMonthKey(order.createdAt) === monthKey);
  const expenses = getMonthExpenses(monthKey);
  const grossByn = orders.reduce((sum, order) => sum + getProfitByn(order), 0);
  const expensesYuan = expenses.reduce((sum, expense) => sum + (expense.amountYuan || 0), 0);
  const expensesByn = expenses.reduce((sum, expense) => sum + getExpenseByn(expense), 0);

  return {
    ordersCount: orders.length,
    grossByn,
    expensesYuan,
    expensesByn,
    netByn: grossByn - expensesByn
  };
}

function getDailyStats(monthKey) {
  if (!/^\d{4}-\d{2}$/.test(monthKey || '')) return [];
  const [year, month] = monthKey.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const now = new Date();
  const lastDay = monthKey === getMonthKey(now) ? Math.min(now.getDate(), daysInMonth) : daysInMonth;
  const days = Array.from({ length: lastDay }, (_, index) => ({
    day: index + 1,
    date: new Date(year, month - 1, index + 1),
    ordersCount: 0,
    profitByn: 0
  }));

  state.orders
    .filter(order => getMonthKey(order.createdAt) === monthKey)
    .forEach(order => {
      const day = new Date(order.createdAt).getDate();
      const item = days[day - 1];
      if (!item) return;
      item.ordersCount += 1;
      item.profitByn += getProfitByn(order);
    });

  return days;
}

function formatDayLabel(date, withWeekday = false) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    ...(withWeekday ? { weekday: 'short' } : {})
  }).format(date);
}

function getStatsMonthKeys() {
  const keys = new Set();
  const cursor = new Date();
  cursor.setDate(1);
  for (let i = 0; i < 12; i += 1) {
    keys.add(getMonthKey(cursor));
    cursor.setMonth(cursor.getMonth() - 1);
  }
  state.orders.forEach(order => keys.add(getMonthKey(order.createdAt)));
  state.contentCreatorExpenses.forEach(expense => keys.add(expense.month));
  return [...keys].filter(key => /^\d{4}-\d{2}$/.test(key || '')).sort().reverse();
}

function renderMonthlyStatistics() {
  const monthInput = document.getElementById('monthlyStatsMonth');
  if (!monthInput) return;
  if (!/^\d{4}-\d{2}$/.test(selectedStatsMonth)) selectedStatsMonth = getMonthKey(new Date());
  monthInput.value = selectedStatsMonth;

  const summary = getMonthSummary(selectedStatsMonth);
  document.getElementById('monthlyGross').textContent = formatMoney(summary.grossByn) + ' BYN';
  document.getElementById('monthlyExpenses').textContent = '− ' + formatMoney(summary.expensesByn) + ' BYN';
  document.getElementById('monthlyExpensesYuan').textContent = formatMoney(summary.expensesYuan) + ' ¥';
  const netElement = document.getElementById('monthlyNet');
  netElement.textContent = formatMoney(summary.netByn) + ' BYN';
  setValueTone(netElement, summary.netByn);

  renderDailyStatistics();
  renderContentExpenses();

  const history = document.getElementById('monthlyHistory');
  history.innerHTML = `
    <div class="monthly-history-head">
      <span>Месяц</span><span>До зарплат</span><span>Зарплаты</span><span>Чистыми</span>
    </div>
    ${getStatsMonthKeys().map(monthKey => {
      const item = getMonthSummary(monthKey);
      return `
        <button class="monthly-history-row ${monthKey === selectedStatsMonth ? 'active' : ''}" onclick="changeStatsMonth('${monthKey}')">
          <span>${formatMonthLabel(monthKey)}<small>Заказов: ${item.ordersCount}</small></span>
          <span>${formatMoney(item.grossByn)}</span>
          <span>− ${formatMoney(item.expensesByn)}</span>
          <strong class="${item.netByn < 0 ? 'negative' : ''}">${formatMoney(item.netByn)} BYN</strong>
        </button>`;
    }).join('')}`;
}

function renderDailyStatistics() {
  const list = document.getElementById('dailyStatsList');
  if (!list) return;

  const days = getDailyStats(selectedStatsMonth);
  const activeDays = days.filter(day => day.ordersCount > 0);
  const bestDay = activeDays.reduce((best, day) => (!best || day.profitByn > best.profitByn) ? day : best, null);
  const worstDay = activeDays.reduce((worst, day) => (!worst || day.profitByn < worst.profitByn) ? day : worst, null);
  const bestValue = document.getElementById('dailyBestValue');
  const worstValue = document.getElementById('dailyWorstValue');

  document.getElementById('dailyPeriodLabel').textContent = formatMonthLabel(selectedStatsMonth);

  if (bestDay) {
    bestValue.textContent = formatMoney(bestDay.profitByn) + ' BYN';
    document.getElementById('dailyBestDate').textContent = `${formatDayLabel(bestDay.date)} · заказов: ${bestDay.ordersCount}`;
    worstValue.textContent = formatMoney(worstDay.profitByn) + ' BYN';
    document.getElementById('dailyWorstDate').textContent = `${formatDayLabel(worstDay.date)} · заказов: ${worstDay.ordersCount}`;
    setValueTone(bestValue, bestDay.profitByn);
    setValueTone(worstValue, worstDay.profitByn);
  } else {
    bestValue.textContent = '—';
    worstValue.textContent = '—';
    document.getElementById('dailyBestDate').textContent = 'Нет заказов';
    document.getElementById('dailyWorstDate').textContent = 'Нет заказов';
    setValueTone(bestValue, 0);
    setValueTone(worstValue, 0);
  }

  const maxAbsoluteProfit = Math.max(...days.map(day => Math.abs(day.profitByn)), 1);
  list.innerHTML = `
    <div class="daily-stats-head">
      <span>День</span><span>Прибыль</span>
    </div>
    ${[...days].reverse().map(day => {
      const width = day.profitByn === 0 ? 0 : Math.max(2, Math.abs(day.profitByn) / maxAbsoluteProfit * 100);
      return `
        <div class="daily-stats-row">
          <span class="daily-date">${formatDayLabel(day.date, true)}<small>Заказов: ${day.ordersCount}</small></span>
          <div class="daily-profit-track">
            <span class="daily-profit-bar ${day.profitByn < 0 ? 'negative-bar' : ''}" style="width:${width.toFixed(2)}%"></span>
          </div>
          <strong class="${day.profitByn < 0 ? 'negative' : ''}">${formatMoney(day.profitByn)} BYN</strong>
        </div>`;
    }).join('')}`;
}

function renderContentExpenses() {
  const container = document.getElementById('contentExpensesList');
  if (!container) return;
  const expenses = [...getMonthExpenses(selectedStatsMonth)].sort((a, b) => b.createdAt - a.createdAt);
  if (expenses.length === 0) {
    container.innerHTML = '<div class="empty-state empty-state-compact">Выплат пока нет</div>';
    return;
  }

  container.innerHTML = expenses.map(expense => `
    <div class="expense-row">
      <div>
        <strong>${formatMoney(expense.amountYuan)} ¥</strong>
        <span>${formatMoney(getExpenseByn(expense))} BYN по курсу ${formatMoney(getExpenseRate(expense))}</span>
        ${expense.comment ? `<small>${esc(expense.comment)}</small>` : ''}
      </div>
      <button class="card-delete" aria-label="Удалить выплату" onclick="deleteContentExpense('${expense.id}')"><svg class="icon" aria-hidden="true"><use href="#i-trash"/></svg></button>
    </div>`).join('');
}

function changeStatsMonth(monthKey) {
  if (!/^\d{4}-\d{2}$/.test(monthKey || '')) return;
  selectedStatsMonth = monthKey;
  renderMonthlyStatistics();
}

function setValueTone(element, value) {
  if (!element) return;
  element.classList.toggle('negative', value < 0);
}

function renderOrders() {
  const search = (document.getElementById('orderSearch')?.value || '').toLowerCase();
  const status = document.getElementById('filterStatus')?.value || '';
  const delivery = document.getElementById('filterDelivery')?.value || '';

  let filtered = [...state.orders];
  if (search) {
    filtered = filtered.filter(o =>
      (o.product || '').toLowerCase().includes(search) ||
      (o.telegram || '').toLowerCase().includes(search) ||
      [o.trackNumber, privatePost(o.id).euTrack,privatePost(o.id).cdekJob?.track,privatePost(o.id).cdekJob?.number].some(t => (t || '').toLowerCase().includes(search))
    );
  }
  if (status==='selected_ep'||status==='selected_cdek') {
    const selection=status==='selected_ep'?chosen:cdekChosen
    const records=readPost()
    filtered=filtered.filter(o=>selection.has(o.id)&&!records.get(o.id)?.parcel&&!records.get(o.id)?.euTrack)
  } else if (status) filtered = filtered.filter(o => o.status === status);
  if (delivery) filtered = filtered.filter(o => o.deliveryType === delivery);

  filtered.sort((a, b) => b.createdAt - a.createdAt);

  const container = document.getElementById('ordersList');
  refreshPost(filtered);
  if (filtered.length === 0) {
    container.innerHTML = '<div class="empty-state">Нет заказов</div>';
    return;
  }
  container.innerHTML = filtered.map(o => renderOrderCard(o, false)).join('');
}

function renderOrderCard(order, compact) {
  const profit = getProfit(order);
  const profitYuan = getProfitYuan(order);
  const remaining = (order.clientPrice || 0) - (order.prepayment || 0);
  const currency = order.currency || 'BYN';
  const statusLabels = {
    awaiting: 'Ожидает',
    in_transit: 'В пути',
    received_by_me: 'Получен мной',
    sent_to_client: 'Отправлен клиенту',
    completed: 'Завершён'
  };
  const deliveryLabel = order.deliveryType === 'air'
    ? 'Авиа'
    : `Авто ${formatMoney(getOrderAutoPricePerKg(order))} $/кг`;

  let profitDisplay = `<span class="card-profit">${formatMoney(profit)} ${currency}</span>`;
  if (currency === 'BYN') {
    profitDisplay += ` <span class="card-profit-sub">(≈ ${formatMoney(profitYuan)} ¥)</span>`;
  } else {
    const profitByn = profitYuan * state.settings.yuanToBynExchange;
    profitDisplay += ` <span class="card-profit-sub">(≈ ${formatMoney(profitByn)} BYN | ≈ ${formatMoney(profitYuan)} ¥)</span>`;
  }

  if (compact) {
    return `
      <div class="card">
        <div class="card-header">
          <span class="card-title">${esc(order.product)}${order.comment ? ' <span class="comment-badge" title="Есть комментарий" role="img" aria-label="Есть комментарий"><svg class="icon" aria-hidden="true"><use href="#i-reviews"/></svg></span>' : ''}</span>
          <span class="recent-status">${statusLabels[order.status] || order.status}</span>
        </div>
        <div class="card-info">
          ${esc(order.telegram)} · ${deliveryLabel} · ${formatMoney(order.clientPrice)} ${currency}
        </div>
      </div>`;
  }

  return `
    <div class="card order-row">
      <div class="identity">
        <span class="card-title">${esc(order.product)}${order.comment ? ' <span class="comment-badge" title="Есть комментарий" role="img" aria-label="Есть комментарий"><svg class="icon" aria-hidden="true"><use href="#i-reviews"/></svg></span>' : ''}</span>
        <div class="card-info">${esc(order.telegram)} · ${deliveryLabel}</div>
      </div>
      <div class="delivery">
        <div class="card-status tone-${Object.hasOwn(statusLabels, order.status) ? order.status : "unknown"}">
          <select class="select" aria-label="Статус заказа" onchange="changeOrderStatus('${order.id}', this.value)">
          ${Object.entries(statusLabels).map(([k, v]) =>
            `<option value="${k}" ${order.status === k ? 'selected' : ''}>${v}</option>`
          ).join('')}
          </select>
        </div>
        ${order.trackNumber ? `<span class="track" title="Трек">${esc(order.trackNumber)}</span>` : ''}
      </div>
      <div class="money price">
        <strong>${formatMoney(order.clientPrice)} ${currency}</strong>
        ${remaining > 0
          ? `<small>Остаток ${formatMoney(remaining)} ${currency}</small>`
          : `<small class="card-prepaid">Оплачено</small>`}
      </div>
      <div class="money profit">${profitDisplay}</div>
      <div class="carriers">${postControls(order)}</div>
      <div class="actions">
        <button class="card-edit-bottom" title="Редактировать заказ" aria-label="Редактировать заказ" onclick="editOrder('${order.id}')"><svg class="icon" aria-hidden="true"><use href="#i-pen"/></svg></button>
        <button class="card-delete-corner" title="Удалить заказ" aria-label="Удалить заказ" onclick="deleteOrder('${order.id}')"><svg class="icon" aria-hidden="true"><use href="#i-trash"/></svg></button>
      </div>
    </div>`;
}

function renderReviews() {
  const search = (document.getElementById('reviewSearch')?.value || '').toLowerCase();
  const status = document.getElementById('filterReviewStatus')?.value || '';

  let filtered = [...state.reviews];
  if (search) {
    filtered = filtered.filter(r => (r.telegram || '').toLowerCase().includes(search));
  }
  if (status) filtered = filtered.filter(r => r.status === status);

  const container = document.getElementById('reviewsList');
  if (filtered.length === 0) {
    container.innerHTML = '<div class="empty-state">Нет клиентов</div>';
    return;
  }

  const statusLabels = {
    not_wrote: 'Ещё не написал',
    waiting: 'Жду',
    left: 'Оставил'
  };

  container.innerHTML = filtered.map(r => `
    <div class="card review-row">
      <div class="card-header">
        <span class="card-title">${esc(r.telegram)}</span>
      </div>
      <div class="card-status tone-${Object.hasOwn(statusLabels, r.status) ? r.status : "unknown"}">
        <select class="select" aria-label="Статус отзыва" onchange="changeReviewStatus('${r.id}', this.value)">
          ${Object.entries(statusLabels).map(([k, v]) =>
            `<option value="${k}" ${r.status === k ? 'selected' : ''}>${v}</option>`
          ).join('')}
        </select>
      </div>
      ${r.comment ? `<div class="card-info">${esc(r.comment)}</div>` : ''}
      <div class="actions">
        <button class="card-edit-bottom" title="Редактировать клиента" aria-label="Редактировать клиента" onclick="editReview('${r.id}')"><svg class="icon" aria-hidden="true"><use href="#i-pen"/></svg></button>
        <button class="card-delete-corner" title="Удалить клиента" aria-label="Удалить клиента" onclick="deleteReview('${r.id}')"><svg class="icon" aria-hidden="true"><use href="#i-trash"/></svg></button>
      </div>
    </div>`).join('');
}

// ==================== CALCULATIONS ====================
function getAutoTariffSettings(tariffKey = 'standard') {
  const tariffs = state.settings.autoTariffs || {};
  const configured = tariffs[tariffKey] || tariffs.standard || {};
  return {
    priceUsdPerKg: tariffKey === 'economy' ? 3.9 : 5.5,
    dollarToYuan: Number(configured.dollarToYuan) || state.settings.dollarToYuan || 7
  };
}

function getOrderAutoTariffKey(order) {
  if (order.autoTariffKey === 'economy' || order.autoTariffKey === 'standard') {
    return order.autoTariffKey;
  }
  return Math.abs(Number(order.autoPricePerKg) - 3.9) < 0.001 ? 'economy' : 'standard';
}

function getOrderAutoPricePerKg(order) {
  if (Number(order.autoPricePerKg) > 0) return Number(order.autoPricePerKg);
  if (order.autoTariffKey === 'economy') return 3.9;
  if (order.autoTariffKey === 'standard') return 6;
  return state.settings.autoPricePerKg || 6;
}

function getOrderAutoDollarToYuan(order) {
  if (Number(order.autoDollarToYuan) > 0) return Number(order.autoDollarToYuan);
  if (order.autoTariffKey) return getAutoTariffSettings(order.autoTariffKey).dollarToYuan;
  // Legacy orders were calculated with the former default rate. Keep their
  // historical profit stable when the new per-tariff rates are changed.
  return 7;
}

function getDeliveryYuan(order) {
  const w = order.weightKg || 0;
  if (order.deliveryType === 'auto') {
    return w * getOrderAutoPricePerKg(order) * getOrderAutoDollarToYuan(order);
  }
  const tariff = order.airTariff || state.settings.airTariffs.standard || 120;
  return w * tariff;
}

function getCost(order) {
  const delivery = getDeliveryYuan(order);
  const totalYuan = (order.priceYuan || 0) + delivery;
  return totalYuan * (order.rateYuanToCurrency || state.settings.yuanToByn);
}

function getProfit(order) {
  return (order.clientPrice || 0) - getCost(order);
}

function getProfitYuan(order) {
  const profit = getProfit(order);
  if (order.currency === 'RUB') {
    return profit / (order.rateYuanToCurrency || state.settings.yuanToRub || 12);
  }
  return profit / (order.rateYuanToCurrency || state.settings.yuanToByn || 4.5);
}

function getProfitByn(order) {
  const profit = getProfit(order);
  if (order.currency === 'RUB') {
    return profit * (state.settings.yuanToByn / state.settings.yuanToRub);
  }
  return profit;
}

// ==================== ORDERS CRUD ====================
function saveOrder(...args) {
  return navigator.locks.request(postKey,()=>saveOrderLocked(...args))
}
function saveOrderLocked() {
  const autoTariffKey = document.getElementById('orderAutoTariff').value;
  const autoTariff = getAutoTariffSettings(autoTariffKey);
  const order = {
    id: 'ord_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
    product: document.getElementById('orderProduct').value.trim(),
    telegram: document.getElementById('orderTelegram').value.trim(),
    deliveryType: document.getElementById('orderDeliveryType').value,
    airTariff: parseInt(document.getElementById('orderAirTariff').value),
    autoTariffKey,
    autoPricePerKg: autoTariff.priceUsdPerKg,
    autoDollarToYuan: autoTariff.dollarToYuan,
    currency: document.getElementById('orderCurrency').value,
    priceYuan: parseFloat(document.getElementById('orderPriceYuan').value) || 0,
    weightKg: parseFloat(document.getElementById('orderWeight').value) || 0,
    rateYuanToCurrency: parseFloat(document.getElementById('orderRate').value) || state.settings.yuanToByn,
    clientPrice: parseFloat(document.getElementById('orderClientPrice').value) || 0,
    prepayment: parseFloat(document.getElementById('orderPrepayment').value) || 0,
    trackNumber: document.getElementById('orderTrack').value.trim(),
    comment: document.getElementById('orderComment').value.trim(),
    status: 'awaiting',
    createdAt: Date.now()
  };

  if (!order.product) return alert('Укажите товар');

  try {
    if (document.getElementById('orderCdek').value.trim()||document.getElementById('orderPost').value.trim()) storeAddress(order.id,'orderPost');
  } catch (error) {
    alert('Не удалось сохранить данные Европочты в браузере. Заказ не создан. Проверьте доступность хранилища и повторите.');
    console.error(error);
    return;
  }
  state.orders.push(order);
  saveLocal();
  firebaseSave('orders', state.orders);
  closeModal();
  clearOrderForm();
  renderAll();
}

function deleteOrder(...args) {
  return navigator.locks.request(postKey,()=>deleteOrderLocked(...args))
}
function deleteOrderLocked(id) {
  if(privatePost(id).cdekJob||privatePost(id).parcel) return alert("Заказ связан с посылкой");
  if (!confirm('Удалить заказ?')) return;
  state.orders = state.orders.filter(o => o.id !== id);
  saveLocal();
  firebaseSave('orders', state.orders);
  renderAll();
}

function changeOrderStatus(id, status) {
  const order = state.orders.find(o => o.id === id);
  if (order) {
    order.status = status;
    saveLocal();
    firebaseSave('orders', state.orders);
    renderAll();
  }
}

function editOrder(id) {
  const order = state.orders.find(o => o.id === id);
  if (!order) return;
  document.getElementById('editOrderId').value = order.id;
  document.getElementById('editOrderProduct').value = order.product || '';
  document.getElementById('editOrderTelegram').value = order.telegram || '';
  document.getElementById('editOrderDeliveryType').value = order.deliveryType || 'auto';
  document.getElementById('editOrderAirTariff').value = order.airTariff || 120;
  document.getElementById('editOrderAutoTariff').value = getOrderAutoTariffKey(order);
  document.getElementById('editOrderCurrency').value = order.currency || 'BYN';
  document.getElementById('editOrderPriceYuan').value = order.priceYuan || '';
  document.getElementById('editOrderWeight').value = order.weightKg || '';
  document.getElementById('editOrderRate').value = order.rateYuanToCurrency || state.settings.yuanToByn;
  document.getElementById('editOrderClientPrice').value = order.clientPrice || '';
  document.getElementById('editOrderPrepayment').value = order.prepayment || '';
  const trackField=document.getElementById('editOrderTrack');
  trackField.value=order.trackNumber || privatePost(id).euTrack || '';
  trackField.readOnly=!!privatePost(id).euTrack && !order.trackNumber;
  document.getElementById('editOrderPost').value = privatePost(id).post || '';
  previewPost(document.getElementById('editOrderPost'));
  document.getElementById('editOrderCdek').value=privatePost(id).cdekText||'';
  restoreCdekOptions('editOrderCdek',privatePost(id).cdekOptions);
  previewCdek(document.getElementById('editOrderCdek'));
  document.getElementById('editOrderComment').value = order.comment || '';
  toggleEditAirTariff();
  updateEditPreview();
  openModal('editOrder');
}

function toggleEditAirTariff() {
  const isAir = document.getElementById('editOrderDeliveryType').value === 'air';
  document.getElementById('editAirTariffGroup').style.display = isAir ? 'block' : 'none';
  document.getElementById('editAutoTariffGroup').style.display = isAir ? 'none' : 'block';
  updateEditPreview();
}

function updateEditPreview() {
  const priceYuan = parseFloat(document.getElementById('editOrderPriceYuan').value) || 0;
  const weight = parseFloat(document.getElementById('editOrderWeight').value) || 0;
  const rate = parseFloat(document.getElementById('editOrderRate').value) || state.settings.yuanToByn;
  const clientPrice = parseFloat(document.getElementById('editOrderClientPrice').value) || 0;
  const deliveryType = document.getElementById('editOrderDeliveryType').value;
  const currency = document.getElementById('editOrderCurrency').value;

  let deliveryYuan;
  if (deliveryType === 'auto') {
    const selectedAutoTariffKey = document.getElementById('editOrderAutoTariff').value;
    const existingOrder = state.orders.find(order => order.id === document.getElementById('editOrderId').value);
    const autoTariff = existingOrder && getOrderAutoTariffKey(existingOrder) === selectedAutoTariffKey
      ? {
          priceUsdPerKg: getOrderAutoPricePerKg(existingOrder),
          dollarToYuan: getOrderAutoDollarToYuan(existingOrder)
        }
      : getAutoTariffSettings(selectedAutoTariffKey);
    deliveryYuan = weight * autoTariff.priceUsdPerKg * autoTariff.dollarToYuan;
  } else {
    const tariff = parseInt(document.getElementById('editOrderAirTariff').value) || 120;
    deliveryYuan = weight * tariff;
  }

  const totalYuan = priceYuan + deliveryYuan;
  const cost = totalYuan * rate;
  const profit = clientPrice - cost;

  document.getElementById('editPreviewDelivery').textContent = formatMoney(deliveryYuan) + ' ¥';
  document.getElementById('editPreviewCost').textContent = formatMoney(cost) + ' ' + currency;
  const profitEl = document.getElementById('editPreviewProfit');
  profitEl.textContent = formatMoney(profit) + ' ' + currency;
  profitEl.style.color = profit >= 0 ? 'var(--black)' : '#c00';
}

function updateOrder(...args) {
  return navigator.locks.request(postKey,()=>updateOrderLocked(...args))
}
function updateOrderLocked() {
  const id = document.getElementById('editOrderId').value;
  const order = state.orders.find(o => o.id === id);
  if (!order) return;

  if((privatePost(id).cdekJob&&!privatePost(id).cdekJob.track)||privatePost(id).parcel&&!privatePost(id).euTrack) return alert("Сначала завершите оформление или уберите черновик");
  if(!document.getElementById('editOrderProduct').value.trim()) return alert('Укажите товар');
  storeAddress(id,'editOrderPost');
  const previous = JSON.stringify(order);
  order.product = document.getElementById('editOrderProduct').value.trim();
  order.telegram = document.getElementById('editOrderTelegram').value.trim();
  order.deliveryType = document.getElementById('editOrderDeliveryType').value;
  order.airTariff = parseInt(document.getElementById('editOrderAirTariff').value);
  const previousAutoTariffKey = getOrderAutoTariffKey(order);
  const selectedAutoTariffKey = document.getElementById('editOrderAutoTariff').value;
  const autoTariff = previousAutoTariffKey === selectedAutoTariffKey
    ? {
        priceUsdPerKg: getOrderAutoPricePerKg(order),
        dollarToYuan: getOrderAutoDollarToYuan(order)
      }
    : getAutoTariffSettings(selectedAutoTariffKey);
  order.autoTariffKey = selectedAutoTariffKey;
  order.autoPricePerKg = autoTariff.priceUsdPerKg;
  order.autoDollarToYuan = autoTariff.dollarToYuan;
  order.currency = document.getElementById('editOrderCurrency').value;
  order.priceYuan = parseFloat(document.getElementById('editOrderPriceYuan').value) || 0;
  order.weightKg = parseFloat(document.getElementById('editOrderWeight').value) || 0;
  order.rateYuanToCurrency = parseFloat(document.getElementById('editOrderRate').value) || state.settings.yuanToByn;
  order.clientPrice = parseFloat(document.getElementById('editOrderClientPrice').value) || 0;
  order.prepayment = parseFloat(document.getElementById('editOrderPrepayment').value) || 0;
  if(!document.getElementById("editOrderTrack").readOnly) order.trackNumber = document.getElementById('editOrderTrack').value.trim();

  order.comment = document.getElementById('editOrderComment').value.trim();

  if (!order.product) return alert('Укажите товар');

  if(previous===JSON.stringify(order)){closeModal();renderAll();return}
  saveLocal();
  firebaseSave('orders', state.orders);
  closeModal();
  renderAll();
}

function clearOrderForm() {
  document.getElementById('orderPostPreview').textContent='';
  restoreCdekOptions('orderCdek');
  document.getElementById('orderCdek').value='';
  previewCdek(document.getElementById('orderCdek'));
  ['orderProduct', 'orderTelegram', 'orderPriceYuan', 'orderWeight',
   'orderClientPrice', 'orderPrepayment', 'orderTrack', 'orderPost', 'orderComment'].forEach(id => {
    document.getElementById(id).value = '';
  });
  document.getElementById('orderDeliveryType').value = 'auto';
  document.getElementById('orderAutoTariff').value = 'standard';
  document.getElementById('orderCurrency').value = 'BYN';
  toggleAirTariff();
  updateOrderPreview();
}

// ==================== REVIEWS CRUD ====================
function saveReview() {
  const review = {
    id: 'rev_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
    telegram: document.getElementById('reviewTelegram').value.trim(),
    status: document.getElementById('reviewStatus').value,
    comment: document.getElementById('reviewComment').value.trim(),
    createdAt: Date.now()
  };

  if (!review.telegram) return alert('Укажите Telegram');

  state.reviews.push(review);
  saveLocal();
  firebaseSave('reviews', state.reviews);
  closeModal();
  document.getElementById('reviewTelegram').value = '';
  document.getElementById('reviewComment').value = '';
  renderAll();
}

function deleteReview(id) {
  if (!confirm('Удалить клиента?')) return;
  state.reviews = state.reviews.filter(r => r.id !== id);
  saveLocal();
  firebaseSave('reviews', state.reviews);
  renderAll();
}

function changeReviewStatus(id, status) {
  const review = state.reviews.find(r => r.id === id);
  if (review) {
    review.status = status;
    saveLocal();
    firebaseSave('reviews', state.reviews);
    renderAll();
  }
}

function editReview(id) {
  const review = state.reviews.find(r => r.id === id);
  if (!review) return;
  document.getElementById('editReviewId').value = review.id;
  document.getElementById('editReviewTelegram').value = review.telegram || '';
  document.getElementById('editReviewStatus').value = review.status || 'not_wrote';
  document.getElementById('editReviewComment').value = review.comment || '';
  openModal('editReview');
}

function updateReview() {
  const id = document.getElementById('editReviewId').value;
  const review = state.reviews.find(r => r.id === id);
  if (!review) return;

  review.telegram = document.getElementById('editReviewTelegram').value.trim();
  review.status = document.getElementById('editReviewStatus').value;
  review.comment = document.getElementById('editReviewComment').value.trim();

  if (!review.telegram) return alert('Укажите Telegram');

  saveLocal();
  firebaseSave('reviews', state.reviews);
  closeModal();
  renderAll();
}

// ==================== ALIPAY ====================
function saveWithdraw() {
  const amount = parseFloat(document.getElementById('withdrawAmount').value);
  if (!amount || amount <= 0) return alert('Укажите сумму');

  const withdrawal = {
    id: 'w_' + Date.now(),
    amountYuan: amount,
    comment: document.getElementById('withdrawComment').value.trim(),
    createdAt: Date.now()
  };

  state.alipayWithdrawals.push(withdrawal);
  saveLocal();
  firebaseSave('alipayWithdrawals', state.alipayWithdrawals);
  document.getElementById('withdrawAmount').value = '';
  document.getElementById('withdrawComment').value = '';
  renderWithdrawals();
  renderDashboard();
}

function deleteWithdraw(id) {
  if (!confirm('Удалить вывод?')) return;
  state.alipayWithdrawals = state.alipayWithdrawals.filter(w => w.id !== id);
  saveLocal();
  firebaseSave('alipayWithdrawals', state.alipayWithdrawals);
  renderWithdrawals();
  renderDashboard();
}

function renderWithdrawals() {
  const container = document.getElementById('withdrawalsList');
  if (!container) return;
  const list = [...state.alipayWithdrawals].sort((a, b) => b.createdAt - a.createdAt);
  if (list.length === 0) {
    container.innerHTML = '<div class="empty-state">Нет выводов</div>';
    return;
  }
  container.innerHTML = list.map(w => `
    <div class="card" style="margin-bottom:8px">
      <div class="card-header">
        <span class="card-title">${formatMoney(w.amountYuan)} ¥</span>
        <button class="card-delete" aria-label="Удалить вывод" onclick="deleteWithdraw('${w.id}')"><svg class="icon" aria-hidden="true"><use href="#i-trash"/></svg></button>
      </div>
      ${w.comment ? `<div class="card-info">${esc(w.comment)}</div>` : ''}
      <div class="card-info">${new Date(w.createdAt).toLocaleDateString('ru')}</div>
    </div>`).join('');
}

// ==================== CONTENT CREATOR EXPENSES ====================
function openContentExpenseModal() {
  document.getElementById('contentExpenseMonth').value = selectedStatsMonth;
  document.getElementById('contentExpenseAmount').value = '';
  document.getElementById('contentExpenseRate').value = state.settings.yuanToBynExchange || state.settings.yuanToByn;
  document.getElementById('contentExpenseComment').value = '';
  updateContentExpensePreview();
  openModal('contentExpense');
}

function updateContentExpensePreview() {
  const amountYuan = parseFloat(document.getElementById('contentExpenseAmount').value) || 0;
  const rate = parseFloat(document.getElementById('contentExpenseRate').value) || 0;
  document.getElementById('contentExpensePreview').textContent = formatMoney(amountYuan * rate) + ' BYN';
}

function saveContentExpense() {
  const month = document.getElementById('contentExpenseMonth').value;
  const amountYuan = parseFloat(document.getElementById('contentExpenseAmount').value);
  const rateYuanToByn = parseFloat(document.getElementById('contentExpenseRate').value);

  if (!/^\d{4}-\d{2}$/.test(month || '')) return alert('Выберите месяц');
  if (!amountYuan || amountYuan <= 0) return alert('Укажите сумму выплаты');
  if (!rateYuanToByn || rateYuanToByn <= 0) return alert('Укажите курс ¥ → BYN');

  state.contentCreatorExpenses.push({
    id: 'salary_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
    month,
    amountYuan,
    rateYuanToByn,
    comment: document.getElementById('contentExpenseComment').value.trim(),
    createdAt: Date.now()
  });

  selectedStatsMonth = month;
  saveLocal();
  firebaseSave('contentCreatorExpenses', state.contentCreatorExpenses);
  closeModal();
  renderDashboard();
}

function deleteContentExpense(id) {
  if (!confirm('Удалить выплату контентмейкеру?')) return;
  state.contentCreatorExpenses = state.contentCreatorExpenses.filter(expense => expense.id !== id);
  saveLocal();
  firebaseSave('contentCreatorExpenses', state.contentCreatorExpenses);
  renderDashboard();
}

// ==================== SETTINGS ====================
function loadSettingsForm() {
  const s = state.settings;
  document.getElementById('setYuanToByn').value = s.yuanToByn;
  document.getElementById('setYuanToBynExchange').value = s.yuanToBynExchange;
  document.getElementById('setYuanToRub').value = s.yuanToRub;
  document.getElementById('setAutoStandardDollarToYuan').value = getAutoTariffSettings('standard').dollarToYuan;
  document.getElementById('setAutoEconomyDollarToYuan').value = getAutoTariffSettings('economy').dollarToYuan;
  document.getElementById('setAirStandard').value = s.airTariffs.standard;
  document.getElementById('setAirEconomy').value = s.airTariffs.economy;
  document.getElementById('setAirFast').value = s.airTariffs.fast;
  updateAutoTariffLabels();
}

function updateAutoTariffLabels() {
  const standard = getAutoTariffSettings('standard');
  const economy = getAutoTariffSettings('economy');
  ['orderAutoTariff', 'editOrderAutoTariff'].forEach(id => {
    const select = document.getElementById(id);
    if (!select) return;
    select.querySelector('option[value="standard"]').textContent = `5.50 $/кг · курс ${formatMoney(standard.dollarToYuan)} ¥/$`;
    select.querySelector('option[value="economy"]').textContent = `3.9 $/кг · курс ${formatMoney(economy.dollarToYuan)} ¥/$`;
  });
}

function saveSettings() {
  const standardDollarToYuan = parseFloat(document.getElementById('setAutoStandardDollarToYuan').value) || 7;
  const economyDollarToYuan = parseFloat(document.getElementById('setAutoEconomyDollarToYuan').value) || 7;
  state.settings = {
    yuanToByn: parseFloat(document.getElementById('setYuanToByn').value) || 4.5,
    yuanToBynExchange: parseFloat(document.getElementById('setYuanToBynExchange').value) || 4.2,
    yuanToRub: parseFloat(document.getElementById('setYuanToRub').value) || 12,
    dollarToYuan: standardDollarToYuan,
    autoPricePerKg: state.settings.autoPricePerKg || 6,
    autoTariffs: {
      standard: { priceUsdPerKg: 5.5, dollarToYuan: standardDollarToYuan },
      economy: { priceUsdPerKg: 3.9, dollarToYuan: economyDollarToYuan }
    },
    airTariffs: {
      standard: parseInt(document.getElementById('setAirStandard').value) || 120,
      economy: parseInt(document.getElementById('setAirEconomy').value) || 110,
      fast: parseInt(document.getElementById('setAirFast').value) || 100
    }
  };
  updateAutoTariffLabels();
  saveLocal();
  firebaseSave('settings', state.settings);
  renderAll();
}

// Auto-save settings on input
document.addEventListener('input', (e) => {
  if (e.target.closest('#page-settings')) {
    clearTimeout(window._settingsTimer);
    window._settingsTimer = setTimeout(saveSettings, 500);
  }
});

// ==================== EXPORT / IMPORT ====================
function exportData() {
  const data = JSON.stringify(state, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `underrbuy_backup_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importData(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      if (data.orders) state.orders = data.orders;
      if (data.reviews) state.reviews = data.reviews;
      if (data.alipayWithdrawals) state.alipayWithdrawals = data.alipayWithdrawals;
      if (data.contentCreatorExpenses) state.contentCreatorExpenses = toArray(data.contentCreatorExpenses);
      if (data.settings) state.settings = mergeSettings(data.settings);
      saveLocal();
      firebaseSave('orders', state.orders);
      firebaseSave('reviews', state.reviews);
      firebaseSave('alipayWithdrawals', state.alipayWithdrawals);
      firebaseSave('contentCreatorExpenses', state.contentCreatorExpenses);
      firebaseSave('settings', state.settings);
      loadSettingsForm();
      renderAll();
      alert('Данные импортированы');
    } catch (err) {
      alert('Ошибка чтения файла');
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

// ==================== MODALS ====================
// Keep the sheet inside the visible area when an iOS keyboard opens.
let modalTrigger;
function fitSheet() {
  const view = window.visualViewport;
  const sheet = document.querySelector('.modal.active');
  if (!sheet || !view || view.scale !== 1) return;
  sheet.style.setProperty('--visible-height', view.height + 'px');
  sheet.style.setProperty('--visible-top', view.offsetTop + 'px');
}

function openModal(type) {
  modalTrigger = document.activeElement;
  document.getElementById('modalOverlay').classList.add('active');
  document.getElementById('modal-' + type).classList.add('active');
  if (type === 'newOrder') {
    document.getElementById('orderDeliveryType').value = 'auto';
    document.getElementById('orderAutoTariff').value = 'standard';
    document.getElementById('orderCurrency').value = 'BYN';
    document.getElementById('orderRate').value = state.settings.yuanToByn;
    toggleAirTariff();
  }
  if (type === 'withdraw') {
    renderWithdrawals();
  }
  document.body.style.overflow = 'hidden';
  document.querySelectorAll('body > nav, main').forEach(el => { el.inert = true; });
  const sheet = document.getElementById('modal-' + type);
  sheet.scrollTop = 0;
  sheet.focus({preventScroll:true});
  fitSheet();
  window.visualViewport?.addEventListener('resize', fitSheet);
  window.visualViewport?.addEventListener('scroll', fitSheet);
}

function closeModal() {
  document.getElementById('modalOverlay').classList.remove('active');
  document.querySelectorAll('.modal').forEach(m => m.classList.remove('active'));
  document.body.style.overflow = '';
  window.visualViewport?.removeEventListener('resize', fitSheet);
  window.visualViewport?.removeEventListener('scroll', fitSheet);
  document.querySelectorAll('body > nav, main').forEach(el => { el.inert = false; });
  modalTrigger?.focus({preventScroll:true});
  modalTrigger = null;
}

// ==================== ORDER PREVIEW ====================
function toggleAirTariff() {
  const isAir = document.getElementById('orderDeliveryType').value === 'air';
  document.getElementById('airTariffGroup').style.display = isAir ? 'block' : 'none';
  document.getElementById('autoTariffGroup').style.display = isAir ? 'none' : 'block';
  updateOrderPreview();
}

function updateOrderPreview() {
  const priceYuan = parseFloat(document.getElementById('orderPriceYuan').value) || 0;
  const weight = parseFloat(document.getElementById('orderWeight').value) || 0;
  const rate = parseFloat(document.getElementById('orderRate').value) || state.settings.yuanToByn;
  const clientPrice = parseFloat(document.getElementById('orderClientPrice').value) || 0;
  const deliveryType = document.getElementById('orderDeliveryType').value;
  const currency = document.getElementById('orderCurrency').value;

  let deliveryYuan;
  if (deliveryType === 'auto') {
    const autoTariff = getAutoTariffSettings(document.getElementById('orderAutoTariff').value);
    deliveryYuan = weight * autoTariff.priceUsdPerKg * autoTariff.dollarToYuan;
  } else {
    const tariff = parseInt(document.getElementById('orderAirTariff').value) || 120;
    deliveryYuan = weight * tariff;
  }

  const totalYuan = priceYuan + deliveryYuan;
  const cost = totalYuan * rate;
  const profit = clientPrice - cost;

  document.getElementById('previewDelivery').textContent = formatMoney(deliveryYuan) + ' ¥';
  document.getElementById('previewCost').textContent = formatMoney(cost) + ' ' + currency;
  const profitEl = document.getElementById('previewProfit');
  profitEl.textContent = formatMoney(profit) + ' ' + currency;
  profitEl.style.color = profit >= 0 ? 'var(--black)' : '#c00';
}

// ==================== UTILITIES ====================
function formatMoney(n) {
  return parseFloat(n || 0).toFixed(2).replace(/\.00$/, '').replace(/(\d)(?=(\d{3})+\.)/g, '$1,');
}

function toArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value.filter(Boolean) : Object.values(value).filter(Boolean);
}

function esc(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

function uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

// A text search also fires change on blur. Replacing the list on that event
// would remove the button between pointerdown and click.
document.addEventListener('DOMContentLoaded', () => {
  function bindFilter(id, render) {
    const field = document.getElementById(id);
    let lastInput;
    field.addEventListener('input', () => {
      lastInput = field.value;
      render();
    });
    field.addEventListener('change', () => {
      if (field.value !== lastInput) render();
      lastInput = undefined;
    });
  }
  ['orderSearch', 'filterStatus', 'filterDelivery'].forEach(id => bindFilter(id, renderOrders));
  ['reviewSearch', 'filterReviewStatus'].forEach(id => bindFilter(id, renderReviews));
});
