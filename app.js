(() => {
  'use strict';

  const API_URL = 'https://api.weatherapi.com/v1/current.json';
  const API_KEY = window.SKYCRED_CONFIG && window.SKYCRED_CONFIG.WEATHER_API_KEY;
  const NETWORK_ERROR = 'Network error — could not reach the weather service.';
  const COPY_RESET_MS = 1200;
  const TRANSPARENT_PX = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
  const MOOD_TONES = {
    'Scorching Mode': 'hot',
    'Freeze Frame': 'cold',
    'Blissful & Breezy': 'bliss',
    'Sticky Situation': 'sticky',
    'Wild & Windy': 'windy',
    'Warm & Sunny': 'warm',
    'Cool & Crisp': 'cool',
    'Mild Mood': 'mild'
  };

  const $ = (selector, root = document) => root.querySelector(selector);

  const els = {
    form: $('#search-form'),
    input: $('#city-input'),
    searchButton: $('#search-button'),
    chips: $('#city-chips'),
    status: $('#status'),
    card: $('#weather-card'),
    jsonSection: $('#json-section'),
    cityName: $('#city-name'),
    cityRegion: $('#city-region'),
    localTime: $('#local-time'),
    temperature: $('#temperature'),
    feelsLike: $('#feels-like'),
    conditionIcon: $('#condition-icon'),
    conditionText: $('#condition-text'),
    moodPill: $('#mood-pill'),
    moodEmoji: $('#mood-emoji'),
    moodLabel: $('#mood-label'),
    moodAdvice: $('#mood-advice'),
    humidity: $('#humidity'),
    humidityMeter: $('#humidity-meter'),
    wind: $('#wind'),
    windMeter: $('#wind-meter'),
    uv: $('#uv'),
    uvMeter: $('#uv-meter'),
    jsonFormatted: $('#json-formatted'),
    jsonRaw: $('#json-raw'),
    tabFormatted: $('#tab-formatted'),
    tabRaw: $('#tab-raw'),
    panelFormatted: $('#panel-formatted'),
    panelRaw: $('#panel-raw'),
    copyButtons: Array.from(document.querySelectorAll('.copy-btn'))
  };

  const tabs = [els.tabFormatted, els.tabRaw];
  const copyTimers = new Map();

  let latestRequest = 0;
  let formattedJson = '';
  let rawJson = '';

  /**
   * The one original SKYCRED rule engine. Rules are checked top to bottom and
   * the first match wins. Uses the unrounded values, never the condition text.
   */
  function getMood(tempC, humidity, windKph) {
    if (tempC >= 36) {
      return { emoji: '🔥', label: 'Scorching Mode', advice: 'Blazing hot — hydrate and stay indoors.' };
    }
    if (tempC <= 8) {
      return { emoji: '🥶', label: 'Freeze Frame', advice: 'Bone-chilling cold — bundle up tight.' };
    }
    if (tempC >= 20 && tempC <= 28 && humidity < 60 && windKph < 15) {
      return { emoji: '😎', label: 'Blissful & Breezy', advice: 'Textbook perfect weather — go outside.' };
    }
    if (humidity >= 80) {
      return { emoji: '💦', label: 'Sticky Situation', advice: 'Heavy, humid air — expect some sweat.' };
    }
    if (windKph >= 30) {
      return { emoji: '🌪️', label: 'Wild & Windy', advice: 'Strong gusts — hold onto your hat.' };
    }
    if (tempC > 28) {
      return { emoji: '☀️', label: 'Warm & Sunny', advice: 'Pleasant warmth, light layers work.' };
    }
    if (tempC < 20) {
      return { emoji: '🧥', label: 'Cool & Crisp', advice: 'A light jacket will serve you well.' };
    }
    return { emoji: '🙂', label: 'Mild Mood', advice: 'Nothing extreme — a balanced day ahead.' };
  }

  function toNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function rounded(number) {
    return number === null ? '--' : String(Math.round(number));
  }

  function rawNumber(number) {
    return number === null ? '--' : String(number);
  }

  function clampPercent(value) {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(100, value));
  }

  function formatLocalTime(location) {
    const raw = typeof location.localtime === 'string' ? location.localtime.trim() : '';
    if (raw) return raw.slice(0, 16);

    if (location.tz_id) {
      try {
        const parts = new Intl.DateTimeFormat('en-GB', {
          timeZone: location.tz_id,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23'
        }).formatToParts(new Date());
        const part = (type) => {
          const found = parts.find((item) => item.type === type);
          return found ? found.value : '';
        };
        return `${part('year')}-${part('month')}-${part('day')} ${part('hour')}:${part('minute')}`;
      } catch (error) {
        // Fall through to the placeholder below.
      }
    }
    return '—';
  }

  function resolveIconUrl(icon) {
    if (typeof icon !== 'string') return '';
    const trimmed = icon.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('//')) return `https:${trimmed}`;
    return trimmed.replace(/^http:\/\//, 'https://');
  }

  function highlightJson(json) {
    const escaped = json
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    const tokenPattern = /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?)|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([{}\[\],:])/g;

    return escaped.replace(tokenPattern, (match, stringToken, colon, boolOrNull, numberToken) => {
      let className;
      if (stringToken) {
        className = colon ? 'tok-key' : 'tok-string';
      } else if (boolOrNull) {
        className = boolOrNull === 'null' ? 'tok-null' : 'tok-boolean';
      } else if (numberToken) {
        className = 'tok-number';
      } else {
        className = 'tok-punct';
      }
      return `<span class="${className}">${match}</span>`;
    });
  }

  function setActiveChip(city) {
    els.chips.querySelectorAll('.chip').forEach((chip) => {
      chip.setAttribute('aria-pressed', String(chip.dataset.city === city));
    });
  }

  function clearStatus() {
    els.status.replaceChildren();
  }

  function showLoading(city) {
    els.card.hidden = true;
    els.jsonSection.hidden = true;
    els.status.hidden = false;
    clearStatus();

    const wrapper = document.createElement('div');
    wrapper.className = 'status-loading';

    const spinner = document.createElement('span');
    spinner.className = 'spinner';
    spinner.setAttribute('aria-hidden', 'true');

    const title = document.createElement('p');
    title.className = 'status-title';
    title.append(document.createTextNode('Fetching weather for '));
    const cityStrong = document.createElement('strong');
    cityStrong.textContent = city;
    title.append(cityStrong, document.createTextNode('…'));

    wrapper.append(spinner, title);
    els.status.append(wrapper);
  }

  function showError(message) {
    els.card.hidden = true;
    els.jsonSection.hidden = true;
    els.status.hidden = false;
    clearStatus();

    const wrapper = document.createElement('div');
    wrapper.className = 'status-error';
    wrapper.innerHTML =
      '<div class="status-error-inner">' +
        '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
          '<path d="M10.3 4.9 3.1 17.4A2 2 0 0 0 4.8 20.4h14.4a2 2 0 0 0 1.7-3L13.7 4.9a2 2 0 0 0-3.4 0Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
          '<path d="M12 9v4.4M12 16.6v.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
        '</svg>' +
        '<p role="alert"></p>' +
      '</div>';

    const messageEl = wrapper.querySelector('p');
    messageEl.textContent = message;
    els.status.append(wrapper);
  }

  function resetJsonUi() {
    copyTimers.forEach((timer) => window.clearTimeout(timer));
    copyTimers.clear();
    els.copyButtons.forEach((button) => {
      button.classList.remove('is-copied');
      const label = button.querySelector('.copy-label');
      if (label) label.textContent = 'Copy';
      button.setAttribute('aria-label', button.dataset.baseLabel || 'Copy JSON');
    });
  }

  function activateTab(name, moveFocus) {
    const selectedName = name === 'raw' ? 'raw' : 'formatted';
    tabs.forEach((tab) => {
      const isSelected = tab.dataset.tab === selectedName;
      tab.setAttribute('aria-selected', String(isSelected));
      tab.tabIndex = isSelected ? 0 : -1;
      tab.classList.toggle('is-active', isSelected);
      if (isSelected && moveFocus) tab.focus();
    });
    els.panelFormatted.hidden = selectedName !== 'formatted';
    els.panelRaw.hidden = selectedName !== 'raw';
  }

  function renderWeather(data, requestedCity) {
    const location = data.location || {};
    const current = data.current || {};

    const tempC = toNumber(current.temp_c);
    const feelsC = toNumber(current.feelslike_c);
    const humidity = toNumber(current.humidity);
    const windKph = toNumber(current.wind_kph);
    const uv = toNumber(current.uv);

    const cityName = typeof location.name === 'string' && location.name.trim()
      ? location.name.trim()
      : requestedCity;
    els.cityName.textContent = cityName;

    const region = [location.region, location.country]
      .map((part) => (typeof part === 'string' ? part.trim() : ''))
      .filter(Boolean)
      .join(', ');
    els.cityRegion.textContent = region;
    els.cityRegion.hidden = !region;

    const localTime = formatLocalTime(location);
    els.localTime.textContent = localTime;
    els.localTime.dateTime = localTime.includes(' ') ? localTime.replace(' ', 'T') : localTime;

    els.temperature.textContent = rounded(tempC);
    els.feelsLike.textContent = rounded(feelsC);

    const conditionText = current.condition && typeof current.condition.text === 'string' && current.condition.text.trim()
      ? current.condition.text.trim()
      : 'Current conditions';
    els.conditionText.textContent = conditionText;

    const iconUrl = resolveIconUrl(current.condition && current.condition.icon);
    els.conditionIcon.style.opacity = '0';
    els.conditionIcon.alt = iconUrl ? `${conditionText} weather icon` : '';
    els.conditionIcon.src = iconUrl || TRANSPARENT_PX;

    const mood = getMood(tempC === null ? NaN : tempC, humidity === null ? NaN : humidity, windKph === null ? NaN : windKph);
    els.moodPill.dataset.tone = MOOD_TONES[mood.label] || 'mild';
    els.moodEmoji.textContent = mood.emoji;
    els.moodLabel.textContent = mood.label;
    els.moodAdvice.textContent = mood.advice;

    els.humidity.textContent = rawNumber(humidity);
    els.wind.textContent = rawNumber(windKph);
    els.uv.textContent = rawNumber(uv);

    els.humidityMeter.style.width = '0%';
    els.windMeter.style.width = '0%';
    els.uvMeter.style.width = '0%';

    formattedJson = JSON.stringify(data, null, 2);
    rawJson = JSON.stringify(data);
    els.jsonFormatted.innerHTML = highlightJson(formattedJson);
    els.jsonRaw.innerHTML = highlightJson(rawJson);
    els.jsonFormatted.scrollTop = 0;
    els.jsonFormatted.scrollLeft = 0;
    els.jsonRaw.scrollTop = 0;
    els.jsonRaw.scrollLeft = 0;

    resetJsonUi();
    activateTab('formatted', false);

    els.status.hidden = true;
    clearStatus();
    els.card.hidden = false;
    els.jsonSection.hidden = false;

    window.requestAnimationFrame(() => {
      els.humidityMeter.style.width = `${clampPercent(humidity === null ? 0 : humidity)}%`;
      els.windMeter.style.width = `${clampPercent((windKph === null ? 0 : windKph) / 60 * 100)}%`;
      els.uvMeter.style.width = `${clampPercent((uv === null ? 0 : uv) / 12 * 100)}%`;
    });
  }

  async function fetchWeather(rawCity) {
    const city = String(rawCity === undefined || rawCity === null ? '' : rawCity).trim();
    if (!city) return;

    const requestId = ++latestRequest;
    showLoading(city);

    if (!API_KEY) {
      showError('Weather service is not configured.');
      return;
    }

    const url = `${API_URL}?key=${API_KEY}&q=${encodeURIComponent(city)}`;

    let response;
    try {
      response = await fetch(url, { cache: 'no-store' });
    } catch (error) {
      if (requestId === latestRequest) showError(NETWORK_ERROR);
      return;
    }

    let data;
    try {
      data = await response.json();
    } catch (error) {
      if (requestId === latestRequest) showError(NETWORK_ERROR);
      return;
    }

    if (requestId !== latestRequest) return;

    if (!response.ok || (data && data.error)) {
      const apiMessage = data && data.error && typeof data.error.message === 'string'
        ? data.error.message.trim()
        : '';
      showError(apiMessage || `Weather service returned an error (HTTP ${response.status}).`);
      return;
    }

    if (!data || !data.location || !data.current) {
      showError('Unexpected response from the weather service.');
      return;
    }

    renderWeather(data, city);
  }

  function legacyCopy(text) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);

    let succeeded = false;
    try {
      succeeded = document.execCommand('copy');
    } catch (error) {
      succeeded = false;
    }
    textarea.remove();
    return succeeded;
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (error) {
        // Fall back to the selection-based copy below.
      }
    }
    return legacyCopy(text);
  }

  async function handleCopy(button) {
    const kind = button.dataset.copy === 'raw' ? 'raw' : 'formatted';
    const text = kind === 'raw' ? rawJson : formattedJson;
    if (!text) return;

    const succeeded = await copyText(text);
    const label = button.querySelector('.copy-label');
    const baseLabel = button.dataset.baseLabel || button.getAttribute('aria-label') || 'Copy JSON';
    const active = document.activeElement;

    if (copyTimers.has(button)) {
      window.clearTimeout(copyTimers.get(button));
      copyTimers.delete(button);
    }

    button.classList.toggle('is-copied', succeeded);
    if (label) label.textContent = succeeded ? 'Copied!' : 'Copy failed';
    button.setAttribute('aria-label', succeeded ? 'Copied!' : 'Copy failed');

    const timer = window.setTimeout(() => {
      button.classList.remove('is-copied');
      if (label) label.textContent = 'Copy';
      button.setAttribute('aria-label', baseLabel);
      copyTimers.delete(button);
    }, COPY_RESET_MS);
    copyTimers.set(button, timer);

    if (active && document.contains(active)) {
      active.focus({ preventScroll: true });
    }
  }

  function bindEvents() {
    els.form.addEventListener('submit', (event) => {
      event.preventDefault();
      const query = els.input.value.trim();
      if (!query) return;
      els.input.value = query;
      setActiveChip(null);
      fetchWeather(query);
    });

    els.chips.addEventListener('click', (event) => {
      const chip = event.target.closest('.chip[data-city]');
      if (!chip) return;
      const city = chip.dataset.city;
      els.input.value = city;
      setActiveChip(city);
      fetchWeather(city);
    });

    tabs.forEach((tab, index) => {
      tab.dataset.tab = index === 0 ? 'formatted' : 'raw';
      tab.addEventListener('click', () => activateTab(tab.dataset.tab, false));
      tab.addEventListener('keydown', (event) => {
        let nextIndex = null;
        if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
        if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
        if (event.key === 'Home') nextIndex = 0;
        if (event.key === 'End') nextIndex = tabs.length - 1;
        if (nextIndex === null) return;
        event.preventDefault();
        activateTab(tabs[nextIndex].dataset.tab, true);
      });
    });

    els.copyButtons.forEach((button) => {
      button.dataset.baseLabel = button.getAttribute('aria-label') || 'Copy JSON';
      button.addEventListener('click', () => handleCopy(button));
    });

    els.conditionIcon.addEventListener('load', () => {
      if (els.conditionIcon.getAttribute('src') !== TRANSPARENT_PX) {
        els.conditionIcon.style.opacity = '1';
      }
    });
    els.conditionIcon.addEventListener('error', () => {
      els.conditionIcon.style.opacity = '0';
    });
  }

  function init() {
    bindEvents();
    setActiveChip('Mumbai');
    fetchWeather('Mumbai');
  }

  // Expose the two named functions from the product spec for easier testing.
  window.getMood = getMood;
  window.fetchWeather = fetchWeather;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
