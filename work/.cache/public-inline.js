
const form = document.getElementById('form');
const statusEl = document.getElementById('status');
const resultsEl = document.getElementById('results');
const historyEl = document.getElementById('history');
const activityInput = document.getElementById('activity');
const activityValue = document.getElementById('activity-value');
const cityInput = document.getElementById('city');
const styleInput = document.getElementById('style');
const fashionInput = document.getElementById('fashionStyle');
const submitButton = form.querySelector('button[type="submit"]');
const STORAGE_KEY = 'outfit-settings-v1';
const REQUEST_TIMEOUT_MS = 15000;
let requestInFlight = false;

const styleLabels = { plain: '안꾸', soft: '꾸안꾸', dressed: '꾸꾸' };
const fashionLabels = { masculine: '남성 스타일', feminine: '여성 스타일', unisex: '유니섹스' };

function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

function saveSettings() {
  const settings = {
    city: cityInput.value,
    activity: activityInput.value,
    style: styleInput.value,
    fashionStyle: fashionInput.value
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  return settings;
}

function applySettings(settings) {
  if (settings.city) cityInput.value = settings.city;
  if (settings.activity) {
    activityInput.value = settings.activity;
    activityValue.textContent = `${settings.activity}점`;
  }
  if (settings.style) styleInput.value = settings.style;
  if (settings.fashionStyle) fashionInput.value = settings.fashionStyle;
}

function updateSubmitState() {
  submitButton.disabled = requestInFlight || !fashionInput.value;
}

form.addEventListener('input', (event) => {
  if (event.target === activityInput) {
    activityValue.textContent = `${activityInput.value}점`;
  }
  saveSettings();
  updateSubmitState();
});

form.addEventListener('change', () => {
  saveSettings();
  updateSubmitState();
});

applySettings(loadSettings());
updateSubmitState();

function renderHistory(records) {
  if (!records.length) {
    historyEl.innerHTML = '<li class="muted">아직 고른 기록이 없어요.</li>';
    return;
  }
  historyEl.innerHTML = records.map((r) => {
    const when = r.date ? new Date(r.date).toLocaleDateString('ko-KR') : '날짜 없음';
    const fashion = r.fashionStyle ? fashionLabels[r.fashionStyle] : '스타일 정보 없음';
    const dress = r.dress ? styleLabels[r.dress] : '꾸밈 정보 없음';
    return `<li>${when}: ${fashion} · ${dress} · 기온 ${r.temperature ?? '-'}도, 바람 ${r.windSpeed ?? '-'}m/s, 강수 ${r.precipitation ?? 0}mm</li>`;
  }).join('');
}

function renderOptions(options) {
  if (!Array.isArray(options) || options.length === 0) throw new Error('invalid-options');
  const fragment = document.createDocumentFragment();
  options.forEach((option, index) => {
    if (!option || !Array.isArray(option.items) || !Array.isArray(option.reasons)) throw new Error('invalid-options');
    const card = document.createElement('div');
    card.className = 'option';
    const title = document.createElement('strong');
    title.textContent = `${index + 1}. ${option.name}`;
    const list = document.createElement('ul');
    option.items.forEach((item) => {
      const li = document.createElement('li');
      li.textContent = item;
      list.appendChild(li);
    });
    const reasons = document.createElement('ul');
    option.reasons.forEach((reason) => {
      const li = document.createElement('li');
      li.textContent = reason;
      reasons.appendChild(li);
    });
    card.append(title, list, reasons);
    fragment.appendChild(card);
  });
  resultsEl.replaceChildren(fragment);
}

async function loadHistory() {
  try {
    const res = await fetch('/api/history');
    if (!res.ok) throw new Error('history-http');
    const records = await res.json();
    if (!Array.isArray(records)) throw new Error('history-shape');
    renderHistory(records);
  } catch {
    historyEl.innerHTML = '<li class="muted">기록을 불러오지 못했어요. 추천 기능은 그대로 사용할 수 있어요.</li>';
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!fashionInput.value) {
    statusEl.textContent = '선호하는 패션 스타일을 선택해 주세요.';
    updateSubmitState();
    return;
  }
  if (requestInFlight) return;

  let settings;
  try {
    settings = saveSettings();
  } catch {
    settings = {
      city: cityInput.value,
      activity: activityInput.value,
      style: styleInput.value,
      fashionStyle: fashionInput.value
    };
  }

  requestInFlight = true;
  updateSubmitState();
  resultsEl.replaceChildren();
  statusEl.textContent = '예보를 가져오는 중이에요...';

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch('/api/recommend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        city: settings.city,
        activity: settings.activity,
        style: settings.style,
        fashion_style: settings.fashionStyle
      }),
      signal: controller.signal
    });

    let data;
    try {
      data = await res.json();
    } catch {
      throw new Error('invalid-json');
    }

    if (!res.ok) {
      if (res.status === 504) throw new Error('weather-timeout');
      throw new Error('request-failed');
    }
    if (!data.forecast || !Array.isArray(data.options)) throw new Error('invalid-options');

    renderOptions(data.options);
    statusEl.textContent = `${fashionLabels[settings.fashionStyle]} 기준, 지금 기온 ${data.forecast.temperature}도, 바람 ${data.forecast.windSpeed}m/s, 강수 ${data.forecast.precipitation}mm예요.`;
  } catch (err) {
    let message;
    if (timedOut || err.message === 'weather-timeout') {
      message = '날씨 정보를 가져오는 데 시간이 오래 걸리고 있어요. 잠시 후 다시 시도해 주세요.';
    } else if (err.name === 'TypeError') {
      message = '서비스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.';
    } else if (err.message === 'invalid-json' || err.message === 'invalid-options' || err.message === 'request-failed') {
      message = '옷차림 추천 결과를 불러오지 못했어요. 다시 시도해 주세요.';
    } else {
      message = '옷차림 추천 결과를 불러오지 못했어요. 다시 시도해 주세요.';
    }
    statusEl.textContent = message;
    resultsEl.replaceChildren();
  } finally {
    clearTimeout(timer);
    requestInFlight = false;
    updateSubmitState();
  }
});

loadHistory();
