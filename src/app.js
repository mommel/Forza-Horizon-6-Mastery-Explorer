const assetKeys = [
  "XP",
  "air_skills",
  "airborne_pass_skills",
  "break_skillchains_twice",
  "burnout_skills",
  "clean_racing_skills",
  "combo_skills",
  "convoy_skills",
  "crash_landing_skills",
  "cross_country_events",
  "daredevil_skills",
  "dirtracing_events",
  "drafting_skills",
  "drag_meet_events",
  "drag_racing_events",
  "drift_edrift_skills",
  "drift_tap_skills",
  "event_finish_score",
  "faster_multiplier",
  "freeroam",
  "get_a_new_car",
  "hard_charger_skills",
  "head-to-head_races",
  "instant_credits",
  "instant_super_wheel_spin",
  "instant_wheel_spins",
  "kangaroo_skills",
  "landscaping_skills",
  "link_skill_skills",
  "lucky_escape_skills",
  "multiplier_goes_up_to",
  "near_miss",
  "pass_skills",
  "road_racing_events",
  "showoff_skills",
  "sideswipes_skills",
  "skillchain_ends_later",
  "skillsong",
  "slingshot_skills",
  "speed_skills",
  "street_racing_events",
  "stuntman_skills",
  "threading_the_needle_skills",
  "time_attack_events",
  "touge_events",
  "trading_paint_skill",
  "tripple_pass_skills",
  "ultimate_skillchain_scores",
  "wreckage_skills",
  "wrecking_ball_skills"
];

function getSortGroup(key) {
  if (key.startsWith("instant_") || key.includes("instant")) return 0;
  if (key === "get_a_new_car") return 1;
  if (key === "XP") return 2;
  if (key.endsWith("skills") || key.endsWith("skill")) return 3;
  if (key.endsWith("events") || key.includes("events")) return 4;
  return 5; // rest
}

const sortedAssetKeys = [...assetKeys].sort((left, right) => {
  const groupA = getSortGroup(left);
  const groupB = getSortGroup(right);
  if (groupA !== groupB) {
    return groupA - groupB;
  }
  return left.localeCompare(right);
});

const state = {
  data: [],
  masteryCounts: new Map(),
  selected: new Set(),
  searchQuery: "",
  filterMode: "any", // "any" or "all"
  lang: "en",
  i18n: {},
  hiddenCars: new Set(JSON.parse(localStorage.getItem('hiddenCars') || '[]')),
  buyableOnly: false,
  exclusiveOnly: false,
  showAllCars: false,
  minPrice: null,
  maxPrice: null,
  globalMinPrice: 0,
  globalMaxPrice: 0
};

function saveHiddenCars() {
  localStorage.setItem('hiddenCars', JSON.stringify([...state.hiddenCars]));
}

function getCarKey(entry) {
  return `${entry.Manufacturer}|${entry.Carname}|${entry.Year}`;
}

async function loadI18n() {
  if (window.__I18N_DATA__) {
    state.i18n = window.__I18N_DATA__;
    return;
  }
  const langs = ['en', 'de', 'it', 'jp', 'es', 'cn'];
  for (const l of langs) {
    try {
      const res = await fetch(`./i18n_${l}.json`);
      if (res.ok) {
        state.i18n[l] = await res.json();
      }
    } catch (e) {
      console.warn(`Could not load ${l} translation`);
    }
  }
}

function t(key) {
  const keys = key.split('.');
  let obj = state.i18n[state.lang] || state.i18n['en'] || {};
  for (const k of keys) {
    if (obj && obj[k] !== undefined) {
      obj = obj[k];
    } else {
      let fallback = state.i18n['en'];
      for (const fk of keys) {
        if (fallback && fallback[fk] !== undefined) {
          fallback = fallback[fk];
        } else {
          return key;
        }
      }
      return fallback;
    }
  }
  return obj;
}

function translateDOM() {
  document.querySelectorAll('[data-i18n]').forEach(el => {
    el.textContent = t(el.getAttribute('data-i18n'));
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    el.placeholder = t(el.getAttribute('data-i18n-placeholder'));
  });
  document.querySelectorAll('[data-i18n-dynamic]').forEach(el => {
    el.textContent = t(el.getAttribute('data-i18n-dynamic')) || formatLabel(el.getAttribute('data-i18n-dynamic').split('.')[1]);
  });
  document.title = t('ui.appTitle') + ' - ' + t('ui.appSubtitle');
}

// Check if running in the single-file built version or the development src/ version
const assetBasePath = window.__MASTERY_DATA__ ? "./assets" : "../assets";

// Set by build_mobile_file.py. The mobile build renders smaller batches ahead
// of the viewport and uses pre-rendered raster icons (window.__MASTERY_ICONS__).
// The desktop build (index.html) keeps its original behaviour in every branch.
const IS_MOBILE_BUILD = window.__MOBILE_BUILD__ === true;
const RENDER_CHUNK_SIZE = IS_MOBILE_BUILD ? 8 : 10;
const RENDER_AHEAD_MARGIN = IS_MOBILE_BUILD ? "800px 0px" : "400px";
const INPUT_RENDER_DELAY_MS = 150;

// Mobile: typing or dragging the price slider rebuilds the list once the input
// settles instead of on every event. Desktop: render immediately, as before.
const renderAfterInput = (renderFn) =>
  IS_MOBILE_BUILD ? debounce(renderFn, INPUT_RENDER_DELAY_MS) : renderFn;

// Rendered widths of the icons, so srcset can pick the 128px or 256px raster.
const PICKER_ICON_SIZES = "(max-width: 980px) 30vw, 160px";
const SLOT_ICON_SIZES = "(max-width: 980px) 12vw, 40px";

function debounce(fn, delay) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

const isMobileLayout = () => window.innerWidth <= 980;

const iconGrid = document.querySelector("#icon-grid");
const results = document.querySelector("#results");
const activeFilters = document.querySelector("#active-filters");
const resultsCount = document.querySelector("#results-count");
const activeCount = document.querySelector("#active-count");
const totalIcons = document.querySelector("#total-icons");
const cardTemplate = document.querySelector("#car-card-template");
const selectAllButton = document.querySelector("#select-all");
const clearAllButton = document.querySelector("#clear-all");
const searchInput = document.querySelector("#car-search");
const modeAnyBtn = document.querySelector("#mode-any");
const modeAllBtn = document.querySelector("#mode-all");

const formatLabel = (value) =>
  value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());

function getSVGPath(key) {
  // SVGs in assets use spaces instead of underscores, except lucky_escape_skills which uses underscores
  const filename = key === "lucky_escape_skills" ? key : key.replace(/_/g, " ");
  return `${assetBasePath}/${filename}.svg`;
}

function handleAssetError(event) {
  const image = event.currentTarget;

  image.classList.add("asset-missing");
  image.style.opacity = "0.15"; // Dim failed assets to look locked/placeholder
}

function createAssetImage(key, alt, className = "", sizes = SLOT_ICON_SIZES) {
  const image = document.createElement("img");

  // Lazy loading must be set before src, otherwise some browsers (Safari)
  // start fetching immediately.
  image.loading = "lazy";
  image.decoding = "async";
  image.alt = alt;
  image.addEventListener("error", handleAssetError);

  const icon = window.__MASTERY_ICONS__ && window.__MASTERY_ICONS__[key];
  if (icon) {
    if (icon.srcset) {
      image.sizes = sizes;
      image.srcset = icon.srcset;
    }
    image.src = icon.src;
  } else if (window.__MASTERY_SVGS__ && window.__MASTERY_SVGS__[key]) {
    image.src = window.__MASTERY_SVGS__[key];
  } else {
    image.src = getSVGPath(key);
  }

  if (className) {
    image.className = className;
  }

  return image;
}

function createIconButton(key, index) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "icon-button";
  button.dataset.key = key;
  button.style.animationDelay = `${Math.min(index * 15, 300)}ms`;
  button.setAttribute("aria-pressed", "false");
  button.title = t('perks.' + key) || formatLabel(key);

  button.append(createAssetImage(key, `${formatLabel(key)} icon`, "", PICKER_ICON_SIZES));

  const copy = document.createElement("div");
  copy.className = "icon-copy";

  const copyInner = document.createElement("div");
  const title = document.createElement("span");
  title.className = "icon-title";
  title.textContent = t('perkTitles.' + key) || formatLabel(key);
  title.dataset.i18nDynamic = "perkTitles." + key;

  const meta = document.createElement("span");
  meta.className = "icon-meta";
  meta.textContent = "0 matches";

  copyInner.append(title, meta);
  copy.append(copyInner);
  button.append(copy);

  button.addEventListener("click", () => togglePerk(key));

  return button;
}

function togglePerk(key) {
  if (state.selected.has(key)) {
    state.selected.delete(key);
  } else {
    state.selected.add(key);
  }
  syncButtons();
  render();
}

function syncButtons() {
  const buttons = iconGrid.querySelectorAll(".icon-button");
  buttons.forEach((button) => {
    const key = button.dataset.key;
    const active = state.selected.has(key);
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  activeCount.textContent = String(state.selected.size);
}

function renderActiveFilters() {
  activeFilters.innerHTML = "";

  if (!state.selected.size && !state.searchQuery) {
    const hint = document.createElement("span");
    hint.className = "filter-chip empty-hint";
    hint.textContent = t("ui.noFilters");
    activeFilters.append(hint);
    return;
  }

  // Render search query chip if exists
  if (state.searchQuery) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "filter-chip active-chip search-chip";

    const label = document.createElement("span");
    label.innerHTML = `${t("ui.searchPrefix")} <strong>${state.searchQuery}</strong>`;

    const removeBtn = document.createElement("span");
    removeBtn.className = "remove-filter-btn";
    removeBtn.innerHTML = "&times;";

    chip.append(label, removeBtn);
    chip.addEventListener("click", () => {
      state.searchQuery = "";
      searchInput.value = "";
      render();
    });
    activeFilters.append(chip);
  }

  // Render selected perk chips
  [...state.selected]
    .sort((left, right) => left.localeCompare(right))
    .forEach((key) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "filter-chip active-chip";

      const label = document.createElement("span");
      label.textContent = t('perkTitles.' + key) || formatLabel(key);
      label.dataset.i18nDynamic = "perkTitles." + key;

      const removeBtn = document.createElement("span");
      removeBtn.className = "remove-filter-btn";
      removeBtn.innerHTML = "&times;";

      chip.append(label, removeBtn);
      chip.addEventListener("click", () => {
        state.selected.delete(key);
        syncButtons();
        render();
      });

      activeFilters.append(chip);
    });
}

const hideButtonTemplate = (() => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "hide-car-btn";
  button.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`;
  return button;
})();

// One listener for every card instead of 17 per card.
results.addEventListener("click", (event) => {
  const hideBtn = event.target.closest(".hide-car-btn");
  if (hideBtn && hideBtn.dataset.carKey) {
    state.hiddenCars.add(hideBtn.dataset.carKey);
    saveHiddenCars();
    render();
    return;
  }

  const slot = event.target.closest(".mastery-slot[data-mastery]");
  if (slot) {
    togglePerk(slot.dataset.mastery);
  }
});

function buildCard(entry) {
  const fragment = cardTemplate.content.cloneNode(true);
  fragment.querySelector(".name-text").textContent = entry.Carname;

  if (entry.Exclusive && entry.Exclusive !== "null") {
    const badge = fragment.querySelector(".exclusive-badge");
    badge.style.display = "inline-block";
    badge.title = entry.Exclusive;
  }

  const priceContainer = fragment.querySelector(".car-price-container");
  priceContainer.style.display = "flex";

  if (entry.Price && entry.Price !== "null") {
    fragment.querySelector(".car-price-value").textContent = entry.Price;
    fragment.querySelector(".car-price-currency").style.display = "inline";
  } else {
    fragment.querySelector(".car-price-value").textContent = t('ui.notBuyable') || "Not buyable";
    fragment.querySelector(".car-price-currency").style.display = "none";
  }
  const yearContainer = fragment.querySelector(".car-year");
  yearContainer.style.display = "flex";
  yearContainer.style.justifyContent = "space-between";
  yearContainer.style.alignItems = "center";

  // Clicks are handled by the delegated listener on #results.
  const hideBtn = hideButtonTemplate.cloneNode(true);
  hideBtn.title = t('ui.hideCar') || "Hide Car";
  hideBtn.setAttribute("aria-label", hideBtn.title);
  hideBtn.dataset.carKey = getCarKey(entry);

  const yearText = document.createElement("span");
  yearText.className = "car-year-text";
  yearText.textContent = entry.Year;
  yearContainer.append(hideBtn, yearText);

  const masteryContainer = fragment.querySelector(".car-masteries");
  masteryContainer.innerHTML = "";

  // Render full 4x4 grid of car masteries (16 slots)
  for (let i = 0; i < 16; i++) {
    const mastery = (entry.Mastery && entry.Mastery[i]) || null;
    const slot = document.createElement("div");
    slot.className = "mastery-slot";

    if (mastery) {
      slot.classList.add("occupied");

      const isActive = state.selected.has(mastery);
      if (isActive) {
        slot.classList.add("active");
      }

      const img = createAssetImage(mastery, `${formatLabel(mastery)} mastery icon`, "mastery-icon");
      slot.title = t('perks.' + mastery) || formatLabel(mastery);
      // Clicking a perk inside a card toggles it in the filters (delegated listener on #results).
      slot.dataset.mastery = mastery;
      slot.append(img);
    } else {
      slot.classList.add("empty-slot");
      const dot = document.createElement("div");
      dot.className = "empty-dot";
      slot.append(dot);
    }

    masteryContainer.append(slot);
  }

  return fragment;
}

function renderEmptyState() {
  results.innerHTML = `
    <div class="empty-state">
      <div class="empty-state-content">
        <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="12" y1="8" x2="12" y2="12"></line>
          <line x1="12" y1="16" x2="12.01" y2="16"></line>
        </svg>
        <strong>${t('ui.emptyStateTitle')}</strong>
        <p>
          ${t('ui.emptyStateDesc')}
        </p>
      </div>
    </div>
  `;
  resultsCount.textContent = "0";
}

function updateIconCounts() {
  iconGrid.querySelectorAll(".icon-button").forEach((button) => {
    const key = button.dataset.key;
    const count = state.masteryCounts.get(key) || 0;
    const matchText = count === 1 ? t("ui.matches") : t("ui.matchesPlural");
    button.querySelector(".icon-meta").textContent = `${count} ${matchText}`;
    button.title = t('perks.' + key) || formatLabel(key);
  });
}

function buildMasteryCounts(data) {
  return data.reduce((counts, entry) => {
    (entry.Mastery || []).forEach((mastery) => {
      if (!mastery) {
        return;
      }
      counts.set(mastery, (counts.get(mastery) || 0) + 1);
    });
    return counts;
  }, new Map());
}

function render() {
  renderActiveFilters();

  if (!state.selected.size && !state.searchQuery && !state.buyableOnly && !state.exclusiveOnly && !state.showAllCars) {
    renderEmptyState();
    return;
  }

  let filtered = state.data;

  if (!state.showAllCars) {
    // Exclude hidden cars
    filtered = filtered.filter(entry => !state.hiddenCars.has(getCarKey(entry)));

    // 1. Filter by text search query
    if (state.searchQuery) {
      const query = state.searchQuery.toLowerCase().trim();
      filtered = filtered.filter(
        (entry) =>
          entry.Carname.toLowerCase().includes(query) ||
          entry.Manufacturer.toLowerCase().includes(query)
      );
    }

    if (state.buyableOnly) {
      filtered = filtered.filter((entry) => entry.Price && entry.Price !== "null");
    }

    if (state.exclusiveOnly) {
      filtered = filtered.filter((entry) => entry.Exclusive && entry.Exclusive !== "null");
    }

    if (state.minPrice > state.globalMinPrice || state.maxPrice < state.globalMaxPrice) {
      filtered = filtered.filter(entry => {
        const p = parsePrice(entry.Price);
        if (p === null) return false;
        return p >= state.minPrice && p <= state.maxPrice;
      });
    }

    // 2. Filter by mastery perks
    if (state.selected.size > 0) {
      filtered = filtered.filter((entry) => {
        const carPerks = entry.Mastery || [];
        if (state.filterMode === "all") {
          return [...state.selected].every((selectedPerk) => carPerks.includes(selectedPerk));
        } else {
          return [...state.selected].some((selectedPerk) => carPerks.includes(selectedPerk));
        }
      });
    }
  }

  // Map and sort matching entries
  const matchingEntries = filtered
    .map((entry) => {
      const matches = (entry.Mastery || []).filter(
        (mastery) => mastery && state.selected.has(mastery)
      );
      return { entry, matches };
    })
    .sort((left, right) => {
      const manufacturerCompare = left.entry.Manufacturer.localeCompare(right.entry.Manufacturer);
      if (manufacturerCompare !== 0) {
        return manufacturerCompare;
      }
      const yearCompare = Number(left.entry.Year) - Number(right.entry.Year);
      if (yearCompare !== 0) {
        return yearCompare;
      }
      return left.entry.Carname.localeCompare(right.entry.Carname);
    });

  results.innerHTML = "";
  resultsCount.textContent = String(matchingEntries.length);

  if (!matchingEntries.length) {
    results.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-content">
          <strong>${t('ui.noCarsTitle')}</strong>
          <p>${t('ui.noCarsDesc')}</p>
        </div>
      </div>
    `;
    return;
  }

  let currentManufacturer = null;
  let index = 0;
  const CHUNK_SIZE = RENDER_CHUNK_SIZE;

  // Keep track of render passes to abort stale ones
  if (!state.currentRenderId) state.currentRenderId = 0;
  state.currentRenderId++;
  const renderId = state.currentRenderId;

  if (window.__scrollObserver) {
    window.__scrollObserver.disconnect();
  }

  function renderChunk() {
    if (renderId !== state.currentRenderId) return;
    if (index >= matchingEntries.length) return;
    
    const oldSentinel = document.getElementById("scroll-sentinel");
    if (oldSentinel) oldSentinel.remove();
    
    const fragment = document.createDocumentFragment();
    const end = Math.min(index + CHUNK_SIZE, matchingEntries.length);
    
    for (let i = index; i < end; i++) {
      const { entry } = matchingEntries[i];
      if (entry.Manufacturer !== currentManufacturer) {
        currentManufacturer = entry.Manufacturer;

        const headerDiv = document.createElement("div");
        headerDiv.className = "manufacturer-header";

        const title = document.createElement("h3");
        title.className = "manufacturer-title";
        title.textContent = currentManufacturer;

        const underline = document.createElement("div");
        underline.className = "manufacturer-underline";

        headerDiv.append(title, underline);
        fragment.append(headerDiv);
      }
      fragment.append(buildCard(entry));
    }
    
    index = end;
    
    if (index < matchingEntries.length) {
      const sentinel = document.createElement("div");
      sentinel.id = "scroll-sentinel";
      sentinel.style.height = "1px";
      sentinel.style.width = "100%";
      fragment.append(sentinel);
    }
    
    results.append(fragment);
    
    if (index < matchingEntries.length) {
      const newSentinel = document.getElementById("scroll-sentinel");
      if (newSentinel) {
        window.__scrollObserver = new IntersectionObserver((entries) => {
          if (entries[0].isIntersecting) {
            window.__scrollObserver.disconnect();
            requestAnimationFrame(() => setTimeout(renderChunk, 0));
          }
        }, { rootMargin: RENDER_AHEAD_MARGIN });
        window.__scrollObserver.observe(newSentinel);
      }
    }
  }
  
  renderChunk();
}

function parsePrice(priceStr) {
  if (!priceStr || priceStr === "null") return null;
  const p = parseInt(priceStr.replace(/\./g, ''), 10);
  return isNaN(p) ? null : p;
}

async function loadData() {
  if (Array.isArray(window.__MASTERY_DATA__)) {
    state.data = window.__MASTERY_DATA__;
  } else {
    const response = await fetch("./mastery_all.json");
    if (!response.ok) {
      throw new Error(`Failed to load mastery data: ${response.status}`);
    }
    state.data = await response.json();
  }

  state.masteryCounts = buildMasteryCounts(state.data);
  
  let min = Infinity;
  let max = -Infinity;
  state.data.forEach(entry => {
    const p = parsePrice(entry.Price);
    if (p !== null) {
      if (p < min) min = p;
      if (p > max) max = p;
    }
  });
  
  if (min === Infinity) {
    state.globalMinPrice = 0;
    state.globalMaxPrice = 100;
  } else {
    state.globalMinPrice = min;
    state.globalMaxPrice = max;
  }
  state.minPrice = state.globalMinPrice;
  state.maxPrice = state.globalMaxPrice;
}

function updatePriceSliderUI() {
  const minSlider = document.getElementById("price-min");
  const maxSlider = document.getElementById("price-max");
  const activeTrack = document.getElementById("slider-active-track");
  const minDisplay = document.getElementById("price-min-display");
  const maxDisplay = document.getElementById("price-max-display");
  
  if (!minSlider || !maxSlider || !activeTrack) return;
  
  const range = state.globalMaxPrice - state.globalMinPrice;
  if (range <= 0) return;
  
  const minPercent = ((state.minPrice - state.globalMinPrice) / range) * 100;
  const maxPercent = ((state.maxPrice - state.globalMinPrice) / range) * 100;
  
  activeTrack.style.left = `${minPercent}%`;
  activeTrack.style.width = `${maxPercent - minPercent}%`;
  
  minDisplay.textContent = state.minPrice <= state.globalMinPrice ? "Any" : Number(state.minPrice).toLocaleString() + " CR";
  maxDisplay.textContent = state.maxPrice >= state.globalMaxPrice ? "Any" : Number(state.maxPrice).toLocaleString() + " CR";
}

function initPriceSlider() {
  const minSlider = document.getElementById("price-min");
  const maxSlider = document.getElementById("price-max");
  
  if (!minSlider || !maxSlider) return;
  
  minSlider.min = state.globalMinPrice;
  minSlider.max = state.globalMaxPrice;
  minSlider.value = state.globalMinPrice;
  
  maxSlider.min = state.globalMinPrice;
  maxSlider.max = state.globalMaxPrice;
  maxSlider.value = state.globalMaxPrice;
  
  const range = state.globalMaxPrice - state.globalMinPrice;
  const step = Math.max(1, Math.floor(range / 100)); // ~100 steps
  minSlider.step = step;
  maxSlider.step = step;

  // Dragging fires dozens of input events per second; on mobile keep the
  // labels live but only rebuild the result list once the thumb settles.
  const renderSoon = renderAfterInput(render);

  const handleInput = (e) => {
    let minVal = parseInt(minSlider.value, 10);
    let maxVal = parseInt(maxSlider.value, 10);
    
    if (minVal > maxVal) {
      if (e.target.id === "price-min") {
        minVal = maxVal;
        minSlider.value = minVal;
      } else {
        maxVal = minVal;
        maxSlider.value = maxVal;
      }
    }
    
    state.minPrice = minVal;
    state.maxPrice = maxVal;

    updatePriceSliderUI();
    renderSoon();
  };
  
  minSlider.addEventListener("input", handleInput);
  maxSlider.addEventListener("input", handleInput);
  
  updatePriceSliderUI();
}

function syncControlsState() {
  const disable = state.showAllCars;
  searchInput.disabled = disable;
  
  const filterBuyable = document.querySelector("#filter-buyable");
  if (filterBuyable) filterBuyable.disabled = disable;
  
  const filterExclusive = document.querySelector("#filter-exclusive");
  if (filterExclusive) filterExclusive.disabled = disable;
  
  const priceMin = document.querySelector("#price-min");
  if (priceMin) priceMin.disabled = disable;
  
  const priceMax = document.querySelector("#price-max");
  if (priceMax) priceMax.disabled = disable;
  
  modeAnyBtn.disabled = disable;
  modeAllBtn.disabled = disable;
  selectAllButton.disabled = disable;
  clearAllButton.disabled = disable;

  document.querySelectorAll(".icon-button").forEach(btn => btn.disabled = disable);

  const showDisabledListBtn = document.querySelector("#show-disabled-list");
  if (showDisabledListBtn) {
    showDisabledListBtn.disabled = disable;
    if (disable) showDisabledListBtn.classList.add("controls-disabled");
    else showDisabledListBtn.classList.remove("controls-disabled");
  }

  // Apply visual disabled classes
  const elsToDisable = [
    document.querySelector(".search-container"),
    document.querySelector(".property-filters"),
    document.querySelector(".price-range-container"),
    document.querySelector("#perk-match-container"),
    document.querySelector(".selection-toolbar"),
    document.querySelector("#icon-grid")
  ];
  
  elsToDisable.forEach(el => {
    if (el) {
      if (disable) el.classList.add("controls-disabled");
      else el.classList.remove("controls-disabled");
    }
  });

  document.querySelectorAll(".filter-chip").forEach(chip => {
    if (chip.style) chip.style.pointerEvents = disable ? "none" : "auto";
  });
}

async function init() {
  await loadI18n();
  translateDOM();
  
  const showAllCarsOnBtn = document.querySelector("#show-all-cars-on");
  const showAllCarsOffBtn = document.querySelector("#show-all-cars-off");
  
  if (showAllCarsOnBtn && showAllCarsOffBtn) {
    showAllCarsOnBtn.addEventListener("click", () => {
      state.showAllCars = true;
      showAllCarsOnBtn.classList.add("active");
      showAllCarsOnBtn.setAttribute("aria-checked", "true");
      showAllCarsOffBtn.classList.remove("active");
      showAllCarsOffBtn.setAttribute("aria-checked", "false");
      syncControlsState();
      render();
    });

    showAllCarsOffBtn.addEventListener("click", () => {
      state.showAllCars = false;
      showAllCarsOffBtn.classList.add("active");
      showAllCarsOffBtn.setAttribute("aria-checked", "true");
      showAllCarsOnBtn.classList.remove("active");
      showAllCarsOnBtn.setAttribute("aria-checked", "false");
      syncControlsState();
      render();
    });
  }
  
  const languageSelect = document.querySelector("#language-select");
  if (languageSelect) {
    languageSelect.value = state.lang;
    languageSelect.addEventListener("change", (e) => {
      state.lang = e.target.value;
      translateDOM();
      updateIconCounts();
      render();
    });
  }

  totalIcons.textContent = String(sortedAssetKeys.length);
  sortedAssetKeys.forEach((key, index) => {
    iconGrid.append(createIconButton(key, index));
  });

  // Disabled Cars Panel Logic
  const showDisabledBtn = document.querySelector("#show-disabled-list");
  const closeDisabledBtn = document.querySelector("#close-disabled-list");
  const disabledOverlay = document.querySelector("#disabled-cars-overlay");
  const disabledPanel = document.querySelector("#disabled-cars-panel");
  const disabledList = document.querySelector("#disabled-cars-list");

  function renderDisabledPanel() {
    disabledList.innerHTML = "";
    if (state.hiddenCars.size === 0) {
      disabledList.innerHTML = `<p style="color: var(--muted); text-align: center; padding: 1rem;">${t('ui.noDisabledCars') || "No disabled cars."}</p>`;
      return;
    }
    
    [...state.hiddenCars].sort().forEach(key => {
      const [manufacturer, carname, year] = key.split('|');
      
      const item = document.createElement("div");
      item.className = "disabled-car-item";
      
      const info = document.createElement("div");
      info.style.flex = "1";
      info.style.marginLeft = "1rem";
      
      const title = document.createElement("div");
      title.style.fontWeight = "bold";
      title.style.color = "var(--text)";
      title.textContent = `${manufacturer} ${carname}`;
      
      const subtitle = document.createElement("div");
      subtitle.style.fontSize = "0.8rem";
      subtitle.style.color = "var(--muted)";
      subtitle.textContent = year;
      
      info.append(title, subtitle);
      
      const unhideBtn = document.createElement("button");
      unhideBtn.className = "unhide-btn";
      unhideBtn.title = t('ui.unhideCar') || "Show Car";
      unhideBtn.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
      
      unhideBtn.addEventListener("click", () => {
        state.hiddenCars.delete(key);
        saveHiddenCars();
        render();
        renderDisabledPanel();
      });
      
      item.append(unhideBtn, info);
      disabledList.append(item);
    });
  }

  if (showDisabledBtn) {
    showDisabledBtn.addEventListener("click", () => {
      const drawer = document.getElementById("mobile-drawer");
      const drawerOverlay = document.getElementById("mobile-drawer-overlay");
      if (drawer && drawer.classList.contains("open")) {
        drawer.classList.remove("open");
        if (drawerOverlay) {
          drawerOverlay.classList.remove("open");
        }
      }

      renderDisabledPanel();
      disabledOverlay.style.display = "block";
      disabledPanel.style.display = "flex";
    });
  }

  if (closeDisabledBtn) {
    closeDisabledBtn.addEventListener("click", () => {
      disabledOverlay.style.display = "none";
      disabledPanel.style.display = "none";
    });
  }

  if (disabledOverlay) {
    disabledOverlay.addEventListener("click", () => {
      disabledOverlay.style.display = "none";
      disabledPanel.style.display = "none";
    });
  }

  // Controls Event Listeners
  selectAllButton.addEventListener("click", () => {
    state.selected = new Set(sortedAssetKeys);
    syncButtons();
    render();
  });

  clearAllButton.addEventListener("click", () => {
    state.selected.clear();
    syncButtons();
    render();
  });

  const renderSearchSoon = renderAfterInput(render);
  searchInput.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    // On phones the search lives in the drawer: reveal the results behind it
    // so they are visible as soon as the drawer closes.
    if (IS_MOBILE_BUILD && state.searchQuery.trim() && mobileUI) {
      mobileUI.showResults();
    }
    renderSearchSoon();
  });

  const filterBuyable = document.querySelector("#filter-buyable");
  if (filterBuyable) {
    filterBuyable.addEventListener("change", (e) => {
      state.buyableOnly = e.target.checked;
      render();
    });
  }

  const filterExclusive = document.querySelector("#filter-exclusive");
  if (filterExclusive) {
    filterExclusive.addEventListener("change", (e) => {
      state.exclusiveOnly = e.target.checked;
      render();
    });
  }

  modeAnyBtn.addEventListener("click", () => {
    state.filterMode = "any";
    modeAnyBtn.classList.add("active");
    modeAnyBtn.setAttribute("aria-checked", "true");
    modeAllBtn.classList.remove("active");
    modeAllBtn.setAttribute("aria-checked", "false");
    render();
  });

  modeAllBtn.addEventListener("click", () => {
    state.filterMode = "all";
    modeAllBtn.classList.add("active");
    modeAllBtn.setAttribute("aria-checked", "true");
    modeAnyBtn.classList.remove("active");
    modeAnyBtn.setAttribute("aria-checked", "false");
    render();
  });

  try {
    await loadData();
    initPriceSlider();
    updateIconCounts();
    syncButtons();
    render();

    const footerCarCount = document.getElementById("footer-car-count");
    if (footerCarCount) {
      footerCarCount.textContent = String(state.data.length);
    }
  } catch (error) {
    console.error(error);
    results.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-content">
          <strong>${t('ui.errorTitle') || 'Could not load dataset'}</strong>
          <p>${t('ui.errorDesc') || 'Open this site through a local web server so the browser can load <code>mastery_all.json</code>.'}</p>
        </div>
      </div>
    `;
  }
}

// --- Mobile Layout & Interactions ---
function initMobileInteractions() {
  const burgerToggle = document.getElementById("burger-menu-toggle");
  const drawer = document.getElementById("mobile-drawer");
  const drawerOverlay = document.getElementById("mobile-drawer-overlay");
  const closeDrawerBtn = document.getElementById("close-drawer");
  const drawerContent = document.getElementById("drawer-content");
  
  // Elements to move
  const searchContainer = document.querySelector(".search-container");
  const toolbarSection = document.querySelector(".toolbar-section");
  const langSelectContainer = document.querySelector(".language-select-container");
  const appFooter = document.querySelector(".app-footer");
  
  // Save original parents and siblings for restoring
  const desktopLocations = new Map();
  function saveLocation(el) {
    if (el && !desktopLocations.has(el)) {
      desktopLocations.set(el, { parent: el.parentNode, nextSibling: el.nextSibling });
    }
  }
  [searchContainer, toolbarSection, langSelectContainer, appFooter].forEach(saveLocation);
  
  let isMobile = isMobileLayout();

  function handleResize() {
    const currentlyMobile = isMobileLayout();
    if (currentlyMobile !== isMobile) {
      isMobile = currentlyMobile;
      if (isMobile) {
        // Move to drawer
        if (searchContainer) drawerContent.appendChild(searchContainer);
        if (toolbarSection) drawerContent.appendChild(toolbarSection);
        if (langSelectContainer) drawerContent.appendChild(langSelectContainer);
        if (appFooter) drawerContent.appendChild(appFooter);
        setupAccordion(true);
      } else {
        // Restore to desktop
        [searchContainer, toolbarSection, langSelectContainer, appFooter].forEach(el => {
          if (el) {
            const loc = desktopLocations.get(el);
            if (loc) loc.parent.insertBefore(el, loc.nextSibling);
          }
        });
        drawerOverlay.classList.remove("open");
        drawer.classList.remove("open");
        setupAccordion(false);
      }
    }
  }
  
  // Initial setup for DOM movement
  if (isMobile) {
    if (searchContainer) drawerContent.appendChild(searchContainer);
    if (toolbarSection) drawerContent.appendChild(toolbarSection);
    if (langSelectContainer) drawerContent.appendChild(langSelectContainer);
    if (appFooter) drawerContent.appendChild(appFooter);
  }
  
  window.addEventListener("resize", handleResize);
  
  // Drawer Toggle
  if (burgerToggle) {
    burgerToggle.addEventListener("click", () => {
      drawerOverlay.classList.add("open");
      drawer.classList.add("open");
    });
  }
  if (closeDrawerBtn) {
    closeDrawerBtn.addEventListener("click", () => {
      drawerOverlay.classList.remove("open");
      drawer.classList.remove("open");
    });
  }
  if (drawerOverlay) {
    drawerOverlay.addEventListener("click", () => {
      drawerOverlay.classList.remove("open");
      drawer.classList.remove("open");
    });
  }

  const versionBtn = document.getElementById("drawer-version-btn");
  if (versionBtn) {
    const isMobilePage = window.location.pathname.indexOf('index_mobile.html') !== -1;
    if (isMobilePage) {
      versionBtn.textContent = "Desktop Version";
      versionBtn.href = window.location.pathname.replace('index_mobile.html', 'index.html') + "?forceDesktop=1";
    } else {
      versionBtn.textContent = "Mobile Version";
      let newUrl = window.location.pathname;
      if (newUrl.indexOf('index.html') !== -1) {
        newUrl = newUrl.replace('index.html', 'index_mobile.html');
      } else {
        newUrl = newUrl + (newUrl.endsWith('/') ? '' : '/') + 'index_mobile.html';
      }
      versionBtn.href = newUrl + "?forceMobile=1";
    }
  }


  
  // Accordion Logic
  const selectionPanel = document.querySelector(".selection-panel");
  const outputPanel = document.querySelector(".output-panel");
  const selectionHeader = selectionPanel.querySelector(".panel-header");
  const outputHeader = outputPanel.querySelector(".panel-header");
  
  let activePanel = "selection";
  
  function updateAccordionUI() {
    if (activePanel === "selection") {
      selectionPanel.classList.add("mobile-expanded");
      selectionPanel.classList.remove("mobile-collapsed");
      outputPanel.classList.remove("mobile-expanded");
      outputPanel.classList.add("mobile-collapsed");
    } else {
      outputPanel.classList.add("mobile-expanded");
      outputPanel.classList.remove("mobile-collapsed");
      selectionPanel.classList.remove("mobile-expanded");
      selectionPanel.classList.add("mobile-collapsed");
    }
  }
  
  function setupAccordion(enable) {
    if (enable) {
      updateAccordionUI();
    } else {
      selectionPanel.classList.remove("mobile-expanded", "mobile-collapsed");
      outputPanel.classList.remove("mobile-expanded", "mobile-collapsed");
    }
  }
  
  const masterySelectionHeader = selectionPanel.querySelector(".mastery-selection-header");

  if (selectionHeader) {
    selectionHeader.addEventListener("click", () => {
      if (isMobile && activePanel !== "selection") {
        activePanel = "selection";
        updateAccordionUI();
      }
    });
  }

  if (masterySelectionHeader) {
    masterySelectionHeader.addEventListener("click", () => {
      if (isMobile && activePanel !== "selection") {
        activePanel = "selection";
        updateAccordionUI();
      }
    });
  }
  
  if (outputHeader) {
    outputHeader.addEventListener("click", () => {
      if (isMobile && activePanel !== "output") {
        activePanel = "output";
        updateAccordionUI();
      }
    });
  }
  
  setupAccordion(isMobile);

  return {
    showResults() {
      if (isMobile && activePanel !== "output") {
        activePanel = "output";
        updateAccordionUI();
      }
    }
  };
}

const mobileUI = initMobileInteractions();

init();
