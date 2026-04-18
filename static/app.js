const appRoot = document.getElementById("app");
const RTL_LANGUAGES = new Set(["ar", "ur", "fa"]);
const LANGUAGE_OPTIONS = [
  { code: "ar", label: "العربية" },
  { code: "en", label: "English" },
  { code: "tr", label: "Turkce" },
  { code: "ur", label: "اردو" },
  { code: "fr", label: "Francais" },
  { code: "id", label: "Bahasa Indonesia" },
  { code: "es", label: "Espanol" },
  { code: "de", label: "Deutsch" },
  { code: "fa", label: "فارسی" },
  { code: "hi", label: "हिन्दी" },
  { code: "ru", label: "Русский" },
  { code: "zh-CN", label: "中文" },
];
const BASMALA_TEXT = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";
const WEEKLY_DEEDS = [
  {
    day: "يومياً (كل ليلة)",
    entries: [
      {
        surahNumber: 67,
        surahName: "سورة الملك",
        verseCount: 30,
        note: "سنة نبوية: المداومة عليها كل ليلة؛ للنجاة من عذاب القبر.",
      },
      {
        surahNumber: 56,
        surahName: "سورة الواقعة",
        verseCount: 96,
        note: "سنة نبوية: المداومة عليها كل ليلة؛ وسعة الرزق بإذن الله.",
      },
    ],
  },
  {
    day: "الجمعة",
    entries: [
      {
        surahNumber: 18,
        surahName: "سورة الكهف",
        verseCount: 110,
        note: "سنة نبوية: يُستحب قراءتها يوم الجمعة أو ليلتها؛ للنجاة من الفتن وإضاءة ما بين الجمعتين.",
      },
    ],
  },
  {
    day: "السبت",
    entries: [
      {
        surahNumber: 16,
        surahName: "سورة النحل",
        verseCount: 128,
        note: "سورة طويلة تناسب عطلة نهاية الأسبوع للتدبر والدعاء بالرزق.",
      },
    ],
  },
  {
    day: "الأحد",
    entries: [
      {
        surahNumber: 20,
        surahName: "سورة طه",
        verseCount: 135,
        note: "للدعاء بتيسير الأمور وبدايات الأسبوع.",
      },
    ],
  },
  {
    day: "الإثنين",
    entries: [
      {
        surahNumber: 54,
        surahName: "سورة القمر",
        verseCount: 55,
        note: "لتيسير الأمور المتعثرة وتثبيت القلب.",
      },
    ],
  },
  {
    day: "الثلاثاء",
    entries: [
      {
        surahNumber: 92,
        surahName: "سورة الليل",
        verseCount: 21,
        note: "للتوفيق في العمل والوظيفة والسعي اليومي.",
      },
    ],
  },
  {
    day: "الأربعاء",
    entries: [
      {
        surahNumber: 98,
        surahName: "سورة البينة",
        verseCount: 8,
        note: "للزواج أو قضاء الحوائج والدعاء بها.",
      },
    ],
  },
  {
    day: "الخميس",
    entries: [
      {
        surahNumber: 106,
        surahName: "سورة قريش",
        verseCount: 4,
        note: "للبركة في المال والسعة في الرزق.",
      },
    ],
  },
];

const state = {
  user: null,
  authMode: "login",
  loadingRoute: true,
  menuOpen: false,
  providers: null,
  preferences: {
    theme: "light",
    language: "ar",
  },
  dashboard: null,
  publicKhatmas: [],
  quranCatalog: [],
  siteStats: null,
  quranSearch: "",
  bookmarks: {},
  currentKhatma: null,
  reader: {
    open: false,
    loading: false,
    juzNumber: null,
    khatmaId: null,
    content: null,
    card: null,
  },
  quranReader: {
    open: false,
    loading: false,
    surahNumber: null,
    content: null,
    immersive: false,
  },
  confirmDialog: {
    open: false,
    step: 1,
  },
  toast: null,
};

let toastTimer = null;
let translateAttempts = 0;

window.googleTranslateElementInit = function googleTranslateElementInit() {
  if (!window.google?.translate?.TranslateElement) {
    return;
  }
  new window.google.translate.TranslateElement(
    {
      pageLanguage: "ar",
      autoDisplay: false,
    },
    "google_translate_element",
  );
  window.setTimeout(() => {
    applyLanguagePreference(false);
  }, 300);
};

window.addEventListener("popstate", () => {
  void loadRoute();
});

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) {
    return;
  }
  void handleAction(button.dataset.action, button);
});

document.addEventListener("submit", (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) {
    return;
  }
  if (form.id === "auth-form") {
    event.preventDefault();
    void submitAuth(form);
  }
  if (form.id === "create-khatma-form") {
    event.preventDefault();
    void createKhatma(form);
  }
  if (form.id === "join-code-form") {
    event.preventDefault();
    void joinByCode(form);
  }
});

document.addEventListener("change", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) {
    return;
  }
  if (target.id === "language-switcher") {
    setLanguage(target.value);
  }
});

document.addEventListener("input", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) {
    return;
  }
  if (target.id === "quran-search") {
    state.quranSearch = target.value;
    render();
    return;
  }
  if (target.id === "password" && state.authMode === "register") {
    updatePasswordHintMessage(target.value);
  }
});

document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && state.quranReader.open && !state.quranReader.immersive) {
    render();
  }
});

void boot();

async function boot() {
  loadPreferences();
  loadBookmarks();
  applyThemePreference();
  await refreshSession();
  await loadProviders();
  await refreshSiteStats(true);
  await loadRoute();
  handleAuthQueryMessage();
}

async function api(path, options = {}) {
  const config = {
    method: options.method || "GET",
    headers: options.headers || {},
    credentials: "same-origin",
  };
  if (options.body !== undefined) {
    config.headers = {
      "Content-Type": "application/json",
      ...config.headers,
    };
    config.body = JSON.stringify(options.body);
  }

  const response = await fetch(path, config);
  let payload = {};
  try {
    payload = await response.json();
  } catch (error) {
    payload = {};
  }

  if (!response.ok) {
    throw new Error(payload.error || "حدث خطأ غير متوقع.");
  }
  return payload;
}

async function loadProviders() {
  try {
    const payload = await api("/api/auth/providers");
    state.providers = payload.providers;
  } catch (error) {
    state.providers = {
      google: { enabled: false, startPath: "/auth/google/start" },
      facebook: { enabled: false, startPath: "/auth/facebook/start" },
    };
  }
}

function loadPreferences() {
  try {
    const savedTheme = window.localStorage.getItem("khatmati-theme");
    const savedLanguage = window.localStorage.getItem("khatmati-language");
    if (savedTheme === "dark" || savedTheme === "light") {
      state.preferences.theme = savedTheme;
    }
    if (savedLanguage) {
      state.preferences.language = savedLanguage;
    }
  } catch (error) {
    state.preferences.theme = "light";
    state.preferences.language = "ar";
  }
}

function savePreferences() {
  try {
    window.localStorage.setItem("khatmati-theme", state.preferences.theme);
    window.localStorage.setItem("khatmati-language", state.preferences.language);
  } catch (error) {
    // Ignore storage failures and keep the app usable.
  }
}

function loadBookmarks() {
  try {
    const raw = window.localStorage.getItem("khatmati-bookmarks");
    state.bookmarks = raw ? JSON.parse(raw) : {};
  } catch (error) {
    state.bookmarks = {};
  }
}

function saveBookmarks() {
  try {
    window.localStorage.setItem("khatmati-bookmarks", JSON.stringify(state.bookmarks));
  } catch (error) {
    // Ignore storage failures and keep the app usable.
  }
}

function ensureLocalBookmarkIdentity() {
  try {
    let ownerId = window.localStorage.getItem("khatmati-bookmark-owner");
    if (!ownerId) {
      ownerId = `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      window.localStorage.setItem("khatmati-bookmark-owner", ownerId);
    }
    return ownerId;
  } catch (error) {
    return "guest-local";
  }
}

function getBookmarkOwnerKey() {
  return state.user?.id ? `user:${state.user.id}` : `guest:${ensureLocalBookmarkIdentity()}`;
}

function getBookmarksForOwner() {
  const ownerKey = getBookmarkOwnerKey();
  const ownerBookmarks = state.bookmarks?.[ownerKey];
  if (ownerBookmarks && typeof ownerBookmarks === "object" && !Array.isArray(ownerBookmarks)) {
    return ownerBookmarks;
  }
  return {};
}

function getBookmarkScopeKey(surahNumber) {
  return `surah:${surahNumber}`;
}

function getBookmark(scopeKey) {
  return getBookmarksForOwner()[scopeKey] || null;
}

function isBookmarked(scopeKey, ayahNumber) {
  const bookmark = getBookmark(scopeKey);
  return Boolean(bookmark && bookmark.ayahNumber === ayahNumber);
}

function toggleBookmark(scopeKey, bookmark) {
  if (!scopeKey || !bookmark?.ayahNumber || !bookmark?.surahNumber) {
    return;
  }

  const ownerKey = getBookmarkOwnerKey();
  const nextOwnerBookmarks = { ...getBookmarksForOwner() };
  const currentBookmark = nextOwnerBookmarks[scopeKey];

  if (currentBookmark?.ayahNumber === bookmark.ayahNumber) {
    delete nextOwnerBookmarks[scopeKey];
    const nextBookmarks = { ...state.bookmarks };
    if (Object.keys(nextOwnerBookmarks).length) {
      nextBookmarks[ownerKey] = nextOwnerBookmarks;
    } else {
      delete nextBookmarks[ownerKey];
    }
    state.bookmarks = nextBookmarks;
    saveBookmarks();
    showToast("تم حذف المرجع الخاص بك من هذه الآية.");
    render();
    return;
  }

  nextOwnerBookmarks[scopeKey] = {
    surahNumber: bookmark.surahNumber,
    ayahNumber: bookmark.ayahNumber,
    savedAt: Date.now(),
  };
  state.bookmarks = {
    ...state.bookmarks,
    [ownerKey]: nextOwnerBookmarks,
  };
  saveBookmarks();
  showToast("تم وضع المرجع لك فقط، ولن يظهر لبقية المستخدمين.");
  render();
}

function normalizeSearchText(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
    .replace(/\u0640/g, "")
    .replace(/[\uFEFF]/g, "")
    .replace(/[آأإٱ]/g, "ا")
    .replace(/ؤ/g, "و")
    .replace(/[ئى]/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^0-9a-z\u0621-\u064A\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function filterQuranCatalog(catalog) {
  const query = normalizeSearchText(state.quranSearch);
  if (!query) {
    return catalog;
  }

  return catalog.filter((surah) => {
    const haystack = [
      surah.surahNumber,
      surah.surahName,
      surah.englishName,
      surah.verseCount,
    ]
      .map((value) => normalizeSearchText(value))
      .join(" ");
    return haystack.includes(query);
  });
}

function formatArabicNumber(value) {
  return new Intl.NumberFormat("ar-IQ-u-nu-arab").format(value);
}

function formatAyahMarker(value) {
  return `\uFD3F${formatArabicNumber(value)}\uFD3E`;
}

function shouldShowBasmalaBanner(section) {
  const firstAyah = section.ayahs?.[0];
  return Boolean(firstAyah && firstAyah.numberInSurah === 1 && section.surahNumber !== 1 && section.surahNumber !== 9);
}

function stripOpeningBasmala(text) {
  const cleanedText = String(text || "").replace(/^\uFEFF/, "").trim();
  if (!cleanedText.startsWith(BASMALA_TEXT)) {
    return cleanedText;
  }
  return cleanedText.slice(BASMALA_TEXT.length).trim() || cleanedText;
}

function buildRenderedAyahs(section) {
  const showBasmalaBanner = shouldShowBasmalaBanner(section);
  const ayahs = (section.ayahs || []).map((ayah, index) => {
    let displayText = String(ayah.text || "").replace(/^\uFEFF/, "").trim();
    if (showBasmalaBanner && index === 0 && ayah.numberInSurah === 1) {
      displayText = stripOpeningBasmala(displayText);
    }
    return {
      ...ayah,
      displayText,
    };
  });

  return {
    showBasmalaBanner,
    ayahs,
  };
}

function renderReaderClosing() {
  return `
    <div class="reader-closing">
      <span>صدق الله العلي العظيم</span>
    </div>
  `;
}

function passwordMeetsRule(password) {
  const value = String(password || "");
  const hasLetter = /[A-Za-z\u0621-\u064A]/.test(value);
  const hasNumber = /\d/.test(value);
  const onlyLettersAndNumbers = /^[A-Za-z\u0621-\u064A0-9]+$/.test(value);
  return value.length >= 6 && hasLetter && hasNumber && onlyLettersAndNumbers;
}

function updatePasswordHintMessage(password) {
  const hint = document.getElementById("password-rule-hint");
  if (!hint) {
    return;
  }
  const value = String(password || "");
  if (!value) {
    hint.textContent = "يجب أن تحتوي كلمة المرور على حروف وأرقام فقط بدون رموز. مثال: Ahmed123";
    hint.className = "helper";
    return;
  }
  if (passwordMeetsRule(value)) {
    hint.textContent = "الرمز قوي ومطابق للشروط.";
    hint.className = "helper helper-success";
    return;
  }
  hint.textContent = "تحذير: لازم الرمز يحتوي على حروف وأرقام فقط بدون رموز. مثال صحيح: Ahmed123";
  hint.className = "helper helper-warning";
}

function applyThemePreference() {
  document.documentElement.dataset.theme = state.preferences.theme;
}

function applyLanguagePreference(allowReload = false) {
  const { language } = state.preferences;
  document.documentElement.lang = language;
  document.documentElement.dir = RTL_LANGUAGES.has(language) ? "rtl" : "ltr";

  if (language === "ar") {
    clearGoogleTranslateCookie(allowReload);
    return;
  }
  triggerGoogleTranslate(language);
}

function triggerGoogleTranslate(language) {
  const combo = document.querySelector(".goog-te-combo");
  if (!combo) {
    if (translateAttempts > 10) {
      return;
    }
    translateAttempts += 1;
    window.setTimeout(() => triggerGoogleTranslate(language), 500);
    return;
  }
  translateAttempts = 0;
  if (combo.value !== language) {
    combo.value = language;
    combo.dispatchEvent(new Event("change"));
  }
}

function clearGoogleTranslateCookie(allowReload) {
  document.cookie =
    "googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  document.cookie =
    "googtrans=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=" +
    location.hostname;
  if (allowReload) {
    location.reload();
  }
}

function setLanguage(language) {
  state.preferences.language = language;
  savePreferences();
  applyLanguagePreference(language === "ar");
  render();
}

function setTheme(theme) {
  state.preferences.theme = theme;
  savePreferences();
  applyThemePreference();
  render();
}

function handleAuthQueryMessage() {
  const currentUrl = new URL(window.location.href);
  const oauthError = currentUrl.searchParams.get("oauth_error");
  if (!oauthError) {
    applyLanguagePreference(false);
    return;
  }
  showToast(
    oauthError === "cancelled"
      ? "تم إلغاء تسجيل الدخول الخارجي."
      : "تعذر إكمال تسجيل الدخول الخارجي.",
    "error",
  );
  currentUrl.searchParams.delete("oauth_error");
  history.replaceState({}, "", currentUrl.pathname + currentUrl.search);
  applyLanguagePreference(false);
}

async function refreshSession() {
  const payload = await api("/api/auth/me");
  state.user = payload.user;
}

async function refreshSiteStats(silent = false) {
  try {
    const payload = await api("/api/site-stats");
    state.siteStats = payload.stats || null;
  } catch (error) {
    if (!silent) {
      throw error;
    }
    state.siteStats = null;
  }
}

async function loadRoute() {
  state.loadingRoute = true;
  state.menuOpen = false;
  render();
  const path = normalizePath(location.pathname);

  try {
    if (path.startsWith("/khatma/")) {
      const khatmaId = path.split("/")[2];
      const payload = await api(`/api/khatmas/${khatmaId}`);
      state.currentKhatma = payload.khatma;
      state.publicKhatmas = [];
      state.quranCatalog = [];
      closeQuranReader(false);
      syncReaderCard();
    } else if (path === "/khatmas") {
      state.currentKhatma = null;
      state.dashboard = null;
      state.quranCatalog = [];
      closeReader(false);
      closeQuranReader(false);
      const payload = await api("/api/khatmas/public");
      state.publicKhatmas = payload.khatmas || [];
    } else if (path === "/quran") {
      state.currentKhatma = null;
      state.dashboard = null;
      state.publicKhatmas = [];
      closeReader(false);
      closeQuranReader(false);
      const payload = await api("/api/quran/catalog");
      state.quranCatalog = payload.surahs || [];
    } else {
      state.currentKhatma = null;
      state.publicKhatmas = [];
      state.quranCatalog = [];
      closeReader(false);
      closeQuranReader(false);
      if (
        (path === "/" || path === "/create-new") &&
        state.user &&
        !state.user.isGuest
      ) {
        const payload = await api("/api/dashboard");
        state.dashboard = payload.dashboard;
      } else {
        state.dashboard = null;
      }
    }
  } catch (error) {
    showToast(error.message, "error");
    state.dashboard = null;
    state.publicKhatmas = [];
    state.quranCatalog = [];
    if (path.startsWith("/khatma/")) {
      state.currentKhatma = null;
    }
  } finally {
    state.loadingRoute = false;
    render();
  }
}

function normalizePath(pathname) {
  if (!pathname || pathname === "/dashboard") {
    return "/";
  }
  const cleanPath =
    pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;
  return cleanPath === "/dashboard" ? "/" : cleanPath;
}

function navigate(path) {
  const target = normalizePath(path);
  state.menuOpen = false;
  if (target === normalizePath(location.pathname)) {
    render();
    return;
  }
  history.pushState({}, "", target);
  void loadRoute();
}

function render() {
  const path = normalizePath(location.pathname);
  const content = renderPage(path);

  appRoot.innerHTML = `
    <div class="shell">
      ${renderTopbar(path)}
      ${content}
      ${renderFooter()}
    </div>
    ${renderMenuDrawer(path)}
    ${renderReader()}
    ${renderQuranReader()}
    ${renderConfirmDialog()}
    ${renderToast()}
  `;
  window.setTimeout(() => {
    applyLanguagePreference(false);
  }, 0);
}

function renderFooter() {
  const year = new Date().getFullYear();
  return `
    <footer class="site-footer">
      <p>© ${year} ختمتي. جميع الحقوق محفوظة.</p>
      <p class="muted">يُمنع نسخ أو إعادة استخدام محتوى الموقع أو تصميمه دون إذن مسبق.</p>
    </footer>
  `;
}

function renderTopbar(path) {
  const homeLabel = state.user && !state.user.isGuest ? "لوحة التحكم" : "الصفحة الرئيسية";
  return `
    <header class="topbar">
      <div class="topbar-start">
        <button
          class="menu-toggle"
          data-action="toggle-menu"
          aria-label="فتح القائمة"
          aria-expanded="${state.menuOpen ? "true" : "false"}"
        >
          <span></span>
          <span></span>
          <span></span>
        </button>
        <button class="brand brand-button" data-action="navigate" data-path="/" aria-label="الرجوع إلى الصفحة الرئيسية">
          <div class="brand-mark">
            <img class="brand-logo" src="/static/logo-khatmati.svg" alt="" />
          </div>
          <div class="brand-copy">
            <h1>ختمتي</h1>
            <p>ختمات جماعية، حسابات مستخدمين، وإحصائيات واضحة</p>
          </div>
        </button>
      </div>
      <div class="topbar-links">
        <button class="link-chip ${path === "/" ? "is-current" : ""}" data-action="navigate" data-path="/">${homeLabel}</button>
        <button class="link-chip ${path === "/khatmas" ? "is-current" : ""}" data-action="navigate" data-path="/khatmas">الختمات</button>
        <button class="link-chip ${path === "/quran" ? "is-current" : ""}" data-action="navigate" data-path="/quran">القرآن الكريم</button>
        <button class="link-chip ${path === "/weekly-deeds" ? "is-current" : ""}" data-action="navigate" data-path="/weekly-deeds">أعمال الأسبوع المستحبة</button>
      </div>
      <div class="toolbar-controls">
        <button class="link-chip" data-action="toggle-theme">${state.preferences.theme === "dark" ? "☀️" : "🌙"}</button>
        <select class="select-pill" id="language-switcher" aria-label="Language">
          ${LANGUAGE_OPTIONS.map(
            (option) =>
              `<option value="${option.code}" ${state.preferences.language === option.code ? "selected" : ""}>${option.label}</option>`,
          ).join("")}
        </select>
      </div>
      <div class="nav-actions">
        ${
          state.user
            ? `
              <span class="user-chip">${state.user.isGuest ? `مشارك كضيف: ${escapeHtml(state.user.fullName)}` : `مرحباً، ${escapeHtml(state.user.fullName)}`}</span>
              ${state.user.isGuest ? `<button class="button-secondary" data-action="switch-auth" data-mode="register">إنشاء حساب</button>` : ""}
              <button class="button-ghost" data-action="logout">تسجيل خروج</button>
            `
            : `
              <button class="button-secondary" data-action="switch-auth" data-mode="login">دخول</button>
              <button class="button" data-action="switch-auth" data-mode="register">إنشاء حساب</button>
            `
        }
      </div>
    </header>
  `;
}

function getMenuItems() {
  return [
    {
      path: "/",
      label: state.user && !state.user.isGuest ? "لوحة التحكم" : "الصفحة الرئيسية",
      helper: "ارجع إلى البداية أو إلى لوحة متابعتك الشخصية.",
    },
    {
      path: "/khatmas",
      label: "الختمات",
      helper: "استعرض الختمات العامة وافتحها أو انسخ روابطها.",
    },
    {
      path: "/create-new",
      label: "إنشاء ختمة",
      helper: state.user && !state.user.isGuest
        ? "ابدأ ختمة جديدة ووزع الأجزاء فوراً."
        : "هذه الصفحة تبقى متاحة من هنا، لكن الإنشاء الفعلي يحتاج حساباً عادياً.",
    },
    {
      path: "/quran",
      label: "القرآن الكريم",
      helper: "افتح السور كاملة واقرأها مباشرة بدون تسجيل دخول.",
    },
    {
      path: "/weekly-deeds",
      label: "أعمال الأسبوع المستحبة",
      helper: "جدول أسبوعي مرتب بالمحتوى الذي طلبته من الصورة.",
    },
  ];
}

function renderMenuDrawer(path) {
  if (!state.menuOpen) {
    return "";
  }
  const menuNote = state.user
    ? state.user.isGuest
      ? `أنت الآن داخل كضيف باسم ${escapeHtml(state.user.fullName)}.`
      : `مرحباً ${escapeHtml(state.user.fullName)}، يمكنك التنقل من هنا بسرعة.`
    : "";
  return `
    <div class="menu-overlay">
      <aside class="menu-sheet">
        <div class="menu-head">
          <div class="section-copy">
            <h2>القائمة</h2>
            <p>تنقل سريع بين الصفحات الرئيسية داخل ختمتي.</p>
          </div>
          <button class="button-ghost" data-action="close-menu">إغلاق</button>
        </div>
        <div class="menu-list">
          ${getMenuItems()
            .map(
              (item) => `
                <button
                  class="menu-item ${path === item.path ? "active" : ""}"
                  data-action="navigate"
                  data-path="${item.path}"
                >
                  <strong>${item.label}</strong>
                  <span>${item.helper}</span>
                </button>
              `,
            )
            .join("")}
        </div>
        ${menuNote ? `<div class="menu-note">${menuNote}</div>` : ""}
      </aside>
    </div>
  `;
}

function renderPage(path) {
  if (state.loadingRoute) {
    return `<div class="loading-state" style="margin-top:28px;">جاري تجهيز الصفحة والبيانات...</div>`;
  }

  if (path === "/khatmas") {
    return renderPublicKhatmasPage();
  }

  if (path === "/quran") {
    return renderQuranPage();
  }

  if (path === "/weekly-deeds") {
    return renderWeeklyDeedsPage();
  }

  if (path === "/create-new") {
    return state.user && !state.user.isGuest ? renderCreatePage() : renderLandingPage();
  }

  if (path.startsWith("/khatma/")) {
    return renderKhatmaPage();
  }

  return state.user && !state.user.isGuest ? renderDashboardPage() : renderLandingPage();
}

function renderLandingPage() {
  const authTitle = state.user?.isGuest
    ? "حوّل مشاركتك إلى حساب دائم"
    : state.authMode === "register"
      ? "ابدأ بحساب جديد"
      : "ادخل إلى حسابك";
  const authText = state.user?.isGuest
    ? "أنت الآن داخل كضيف. إذا أحببت الاحتفاظ بختماتك ولوحتك الخاصة، أنشئ حساباً عادياً من هنا."
    : state.authMode === "register"
      ? "أنشئ حساباً، اصنع ختماتك، ووزّع الأجزاء مع متابعة دقيقة للتقدم."
      : "سجّل دخولك لتتابع الختمات، تقرأ الأجزاء، وتثبت الإنجاز بتأكيدين.";

  return `
    <main>
      <section class="hero-grid">
        <section class="hero-card">
        <h2 class="hero-title">أنشئ ختمات القرآن ووزّع الأجزاء مع قراءة فعلية وتأكيد مزدوج.</h2>
        <p class="hero-text">
          هذا التطبيق يجمع بين إنشاء ختمات جماعية، تسجيل دخول وحسابات للمستخدمين،
          إحصائيات واضحة للختمات، وصفحات قراءة لكل جزء من القرآن الكريم.
          عند انتهاء القارئ من الجزء، لا يعتمد الإنجاز إلا بعد تأكيد أول ثم تأكيد نهائي ثانٍ.
        </p>
        <div class="hero-actions">
          <button class="button" data-action="switch-auth" data-mode="register">إنشاء حساب الآن</button>
          <button class="button-secondary" data-action="switch-auth" data-mode="login">لدي حساب مسبقاً</button>
          <button class="button-ghost" data-action="navigate" data-path="/create-new">استعراض صفحة إنشاء ختمة</button>
        </div>
        <div class="mini-stats">
          <div class="mini-stat">
            <strong>30</strong>
            <span>جزء من القرآن لكل ختمة</span>
          </div>
          <div class="mini-stat">
            <strong>2</strong>
            <span>تأكيدان قبل اعتماد القراءة</span>
          </div>
          <div class="mini-stat">
            <strong>100%</strong>
            <span>لوحة متابعة وإحصائيات مباشرة</span>
          </div>
        </div>
        </section>
        <aside class="auth-card">
        <div class="section-head">
          <div class="section-copy">
            <h2>${authTitle}</h2>
            <p>${authText}</p>
          </div>
        </div>
        <div class="auth-tabs">
          <button class="tab-button ${state.authMode === "login" ? "active" : ""}" data-action="switch-auth" data-mode="login">دخول</button>
          <button class="tab-button ${state.authMode === "register" ? "active" : ""}" data-action="switch-auth" data-mode="register">حساب جديد</button>
        </div>
        <form id="auth-form" class="auth-form">
          ${
            state.authMode === "register"
              ? `
                <div class="field">
                  <label for="fullName">الاسم الكامل</label>
                  <input class="input" id="fullName" name="fullName" placeholder="مثال: أحمد علي" required />
                </div>
              `
              : ""
          }
          <div class="field">
            <label for="email">البريد الإلكتروني</label>
            <input class="input" id="email" name="email" type="email" placeholder="name@example.com" required />
          </div>
          <div class="field">
            <label for="password">كلمة المرور</label>
            <input
              class="input"
              id="password"
              name="password"
              type="password"
              placeholder="مثال: Ahmed123"
              ${state.authMode === "register" ? 'pattern="(?=.*[A-Za-z\\u0621-\\u064A])(?=.*\\d)[A-Za-z\\u0621-\\u064A0-9]{6,}" title="لازم الرمز يحتوي على حروف وأرقام فقط بدون رموز. مثال: Ahmed123"' : ""}
              required
            />
            <div id="password-rule-hint" class="helper" aria-live="polite">يجب أن تحتوي كلمة المرور على حروف وأرقام فقط بدون رموز. مثال: Ahmed123</div>
          </div>
          <button class="button" type="submit">${state.authMode === "register" ? "إنشاء الحساب" : "تسجيل الدخول"}</button>
        </form>
        <div class="stack" style="margin-top:18px;">
          <div class="feature-item" style="display:block;">
            <div style="margin-bottom:12px;">
              <strong>الدخول برمز الدعوة</strong>
              <span class="muted">إذا وصلك رمز، اكتبه هنا وسنفتح لك الختمة مباشرة حتى بدون تسجيل دخول.</span>
            </div>
            <form id="join-code-form" class="form-grid">
              <div class="field">
                <label for="inviteCode">رمز الدعوة</label>
                <input class="input" id="inviteCode" name="inviteCode" placeholder="مثال: A2B7KD" required />
              </div>
              <button class="button-secondary" type="submit">فتح الختمة</button>
            </form>
          </div>
        </div>
        <div class="stack" style="margin-top:18px;">
          <div class="feature-item">
            <div>
              <strong>إحصائيات كاملة</strong>
              <span class="muted">عدد الختمات، الأجزاء المنجزة، والتقدم نحو الختمة التالية.</span>
            </div>
          </div>
          <div class="feature-item">
            <div>
              <strong>قارئ لكل جزء</strong>
              <span class="muted">اضغط أي جزء ليظهر النص داخل نافذة قراءة مرتبة وواضحة.</span>
            </div>
          </div>
          <div class="feature-item">
            <div>
              <strong>تأكيدان قبل الاعتماد</strong>
              <span class="muted">التأكيد الأول يراجع قرارك، والثاني يثبت الإنجاز نهائياً.</span>
            </div>
          </div>
        </div>
        </aside>
      </section>
      ${renderSiteStatsSection("عداد تقريبي للموقع", "أرقام عامة تتغير مع كل تسجيل، ختمة جديدة، واعتماد قراءة داخل ختمتي.")}
    </main>
  `;
}

function renderPublicKhatmasPage() {
  const khatmas = state.publicKhatmas || [];
  return `
    <main>
      ${renderSiteStatsSection("لمحة عامة سريعة", "إحصائيات تقريبية تساعدك تفهم حجم النشاط داخل الموقع.", true)}
      <section class="dashboard-grid">
        <section class="panel">
        <div class="panel-head">
          <div class="panel-copy">
            <h2>الختمات العامة</h2>
            <p>هذه الصفحة تجمع الختمات المفتوحة للعامة. افتح أي ختمة لتشاهد الأجزاء، أو انضم إليها إذا كان لديك حساب.</p>
          </div>
          <div class="card-actions">
            ${
              state.user && !state.user.isGuest
                ? `<button class="button" data-action="navigate" data-path="/create-new">إنشاء ختمة جديدة</button>`
                : `<button class="button-secondary" data-action="switch-auth" data-mode="register">إنشاء حساب</button>`
            }
          </div>
        </div>
        ${
          khatmas.length
            ? `<div class="cards-grid">${khatmas.map(renderExploreKhatmaCard).join("")}</div>`
            : `<div class="empty-state">لا توجد ختمات عامة ظاهرة حالياً. يمكنك إنشاء واحدة جديدة أو الدخول عبر رمز دعوة لختمة خاصة.</div>`
        }
        </section>

        <aside class="panel stack">
        <div>
          <div class="panel-head">
            <div class="panel-copy">
              <h3>الدخول برمز الدعوة</h3>
              <p>الختمات الخاصة لا تظهر هنا، لكنها تُفتح فوراً عبر الرمز أو الرابط المباشر.</p>
            </div>
          </div>
          <form id="join-code-form" class="form-grid">
            <div class="field">
              <label for="inviteCode">رمز الدعوة</label>
              <input class="input" id="inviteCode" name="inviteCode" placeholder="مثال: A2B7KD" required />
            </div>
            <button class="button-secondary" type="submit">فتح الختمة بالرمز</button>
          </form>
        </div>
        <div class="feature-list">
          <div class="feature-item">
            <div>
              <strong>بدون تسجيل لقراءة الرابط الخاص</strong>
              <span class="muted">إذا أرسلك أحد إلى ختمة خاصة، يمكنك الدخول للرابط واختيار الجزء كضيف مباشرة.</span>
            </div>
          </div>
          <div class="feature-item">
            <div>
              <strong>القراءة ثم الحجز ثم التأكيدين</strong>
              <span class="muted">داخل الختمات، يفتح القارئ أولاً، ثم تختار الجزء، ثم تعتمد الإنجاز عبر تأكيدين منفصلين.</span>
            </div>
          </div>
          <div class="feature-item">
            <div>
              <strong>${khatmas.length}</strong>
              <span class="muted">عدد الختمات العامة الظاهرة حالياً في هذه الصفحة.</span>
            </div>
          </div>
        </div>
        </aside>
      </section>
    </main>
  `;
}

function renderQuranPage() {
  const catalog = state.quranCatalog || [];
  const filteredCatalog = filterQuranCatalog(catalog);
  const totalVerses = catalog.reduce((sum, surah) => sum + surah.verseCount, 0);
  const searchQuery = state.quranSearch.trim();

  return `
    <main>
      <section class="summary-banner">
        <div class="summary-head">
          <div class="section-copy">
            <h2>القرآن الكريم كاملاً</h2>
            <p>افتح أي سورة واقرأها مباشرة من داخل الموقع بدون تسجيل دخول، مع عرض مرتب وواضح للآيات.</p>
          </div>
          <div class="card-actions">
            <button class="button-secondary" data-action="navigate" data-path="/weekly-deeds">أعمال الأسبوع المستحبة</button>
          </div>
        </div>
        <div class="summary-tags">
          <span class="badge badge-accent">${formatArabicNumber(114)} سورة</span>
          <span class="badge badge-gold">${formatArabicNumber(totalVerses)} آية</span>
          <span class="badge badge-muted">متاح للقراءة دون تسجيل</span>
        </div>
      </section>
      ${renderSiteStatsSection("أرقام تقريبية داخل ختمتي", "عدادات عامة محدثة تقريباً للنشاط والقراءة داخل الموقع.", true)}

      <section class="panel">
        <div class="panel-head">
          <div class="panel-copy">
            <h3>فهرس السور</h3>
            <p>ابحث باسم السورة أو رقمها، ثم افتحها داخل قارئ واضح ومريح للعين.</p>
          </div>
        </div>
        <div class="quran-search-shell">
          <div class="field">
            <label for="quran-search">البحث داخل القرآن الكريم</label>
            <input
              class="input quran-search-input"
              id="quran-search"
              name="quranSearch"
              type="search"
              value="${escapeHtml(state.quranSearch)}"
              placeholder="مثال: الكهف أو 18 أو Baqara"
              autocomplete="off"
            />
          </div>
          <div class="search-feedback">
            <span class="muted">
              ${
                searchQuery
                  ? `نتائج البحث الحالية: ${formatArabicNumber(filteredCatalog.length)} سورة`
                  : "تقدر تبحث بسرعة باسم السورة بالعربي أو الإنجليزي أو برقمها."
              }
            </span>
            ${
              searchQuery
                ? `<button class="button-ghost search-clear-button" data-action="clear-quran-search">مسح البحث</button>`
                : ""
            }
          </div>
        </div>
        ${
          catalog.length
            ? filteredCatalog.length
              ? `<div class="surah-grid">${filteredCatalog.map(renderSurahCard).join("")}</div>`
              : `<div class="empty-state">لم نعثر على سورة تطابق بحثك حالياً. جرّب كتابة اسم أقصر أو رقم السورة.</div>`
            : `<div class="empty-state">تعذر تحميل فهرس السور حالياً.</div>`
        }
      </section>
    </main>
  `;
}

function renderWeeklyDeedsPage() {
  const totalEntries = WEEKLY_DEEDS.reduce(
    (sum, item) => sum + item.entries.length,
    0,
  );
  return `
    <main class="weekly-layout">
      <section class="panel">
        <div class="panel-head">
          <div class="panel-copy">
            <h2>أعمال الأسبوع المستحبة</h2>
          </div>
        </div>
        <div class="weekly-table-shell">
          <table class="weekly-table">
            <thead>
              <tr>
                <th>اليوم</th>
                <th>السورة</th>
                <th>عدد الآيات</th>
                <th>ملاحظات</th>
                <th>القراءة</th>
              </tr>
            </thead>
            <tbody>
              ${WEEKLY_DEEDS.map(renderWeeklyGroup).join("")}
            </tbody>
          </table>
        </div>
      </section>

      <section class="weekly-side-panels">
        <aside class="panel stack">
          <div>
            <div class="panel-head">
              <div class="panel-copy">
                <h3>ملحوظة مهمة</h3>
                <p>ما وُسم هنا بـ "سنة نبوية" هو المذكور في الصورة كفضل أو مداومة، وبقية العناصر مرتبة هنا بصياغة أوضح لتسهيل القراءة خلال الأسبوع.</p>
              </div>
            </div>
            <div class="feature-list">
              <div class="feature-item">
                <div>
                  <strong>العناصر الكلية</strong>
                  <span class="muted">${totalEntries} قراءة مرتبة على مدار الأسبوع.</span>
                </div>
              </div>
              <div class="feature-item">
                <div>
                  <strong>كل سورة قابلة للفتح</strong>
                  <span class="muted">زر "افتح الآن" يفتح السورة فوراً في القارئ العام بدون أي تسجيل دخول.</span>
                </div>
              </div>
            </div>
          </div>
        </aside>
        <aside class="panel stack">
          <div>
            <div class="panel-head">
              <div class="panel-copy">
                <h3>تنقل سريع</h3>
                <p>إذا أردت قراءة أكثر من السور المذكورة هنا، انتقل إلى فهرس القرآن الكامل.</p>
              </div>
            </div>
            <div class="card-actions">
              <button class="button" data-action="navigate" data-path="/quran">افتح القرآن الكريم</button>
              <button class="button-ghost" data-action="navigate" data-path="/khatmas">ارجع إلى الختمات</button>
            </div>
          </div>
        </aside>
      </section>
    </main>
  `;
}

function renderDashboardPage() {
  const dashboard = state.dashboard;
  if (!dashboard) {
    return `<div class="empty-state" style="margin-top:28px;">لا توجد بيانات للوحة التحكم حالياً.</div>`;
  }

  return `
    <main>
      <section class="summary-banner">
        <div class="summary-head">
          <div class="section-copy">
            <h2>لوحة التحكم</h2>
            <p>تابع ختماتك النشطة، أعد توزيع الأجزاء، وراقب إحصائياتك بسرعة.</p>
          </div>
          <div class="card-actions">
            <button class="button" data-action="navigate" data-path="/create-new">ختمة جديدة</button>
          </div>
        </div>
        <div class="stats-grid">
          ${renderStatCard("الختمات النشطة", dashboard.stats.activeKhatmas, "الختمات التي ما زالت مفتوحة")}
          ${renderStatCard("الختمات المكتملة", dashboard.stats.completedKhatmas, "الختمات التي وصلت 30/30")}
          ${renderStatCard("ما أنشأته أنت", dashboard.stats.createdKhatmas, "عدد الختمات التي فتحتها بنفسك")}
          ${renderStatCard("الأجزاء المنجزة", dashboard.stats.totalCompletedJuz, `نحو الختمة القادمة: ${dashboard.stats.towardNextKhatmaPercent}%`)}
        </div>
      </section>
      ${renderSiteStatsSection("عداد تقريبي عام", "إلى جانب لوحة حسابك، هذه لمحة عامة عن نشاط الموقع كله.", true)}

      <section class="dashboard-grid">
        <section class="panel">
          <div class="panel-head">
            <div class="panel-copy">
              <h3>ختماتك الحالية</h3>
              <p>كل ختمة تعرض نسبة الإنجاز وعدد المشاركين وما أنجزته داخلها.</p>
            </div>
          </div>
          ${
            dashboard.myKhatmas.length
              ? `<div class="cards-grid">${dashboard.myKhatmas.map(renderKhatmaCard).join("")}</div>`
              : `<div class="empty-state">لا توجد ختمات بعد. ابدأ بختمة جديدة أو انضم برمز دعوة.</div>`
          }
        </section>

        <aside class="panel stack">
          <div>
            <div class="panel-head">
              <div class="panel-copy">
                <h3>انضم برمز الدعوة</h3>
                <p>إذا وصلك رمز، أدخله مباشرةً للانضمام إلى الختمة.</p>
              </div>
            </div>
            <form id="join-code-form" class="form-grid">
              <div class="field">
                <label for="inviteCode">رمز الدعوة</label>
                <input class="input" id="inviteCode" name="inviteCode" placeholder="مثال: A2B7KD" required />
              </div>
              <button class="button-secondary" type="submit">انضم الآن</button>
            </form>
          </div>
          <div>
            <div class="panel-head">
              <div class="panel-copy">
                <h3>ختمات عامة متاحة</h3>
                <p>يمكنك استعراضها ثم فتح أي جزء والبدء بالقراءة.</p>
              </div>
            </div>
            ${
              dashboard.publicKhatmas.length
                ? `<div class="stack">${dashboard.publicKhatmas.slice(0, 4).map(renderKhatmaCardCompact).join("")}</div>`
                : `<div class="empty-state">لا توجد ختمات عامة جديدة حالياً.</div>`
            }
          </div>
          <div>
            <div class="panel-head">
              <div class="panel-copy">
                <h3>آخر النشاطات</h3>
                <p>متى اكتملت الأجزاء الأخيرة داخل ختماتك.</p>
              </div>
            </div>
            ${
              dashboard.recentActivity.length
                ? `<div class="activity-list">${dashboard.recentActivity.map(renderActivityItem).join("")}</div>`
                : `<div class="empty-state">حالما يُعتمد أي جزء سيظهر هنا.</div>`
            }
          </div>
        </aside>
      </section>
    </main>
  `;
}

function renderCreatePage() {
  const quick = state.dashboard?.stats;
  return `
    <main class="create-grid">
      <section class="panel">
        <div class="panel-head">
          <div class="panel-copy">
            <h2>إنشاء ختمة جديدة</h2>
            <p>نفس الفكرة الأساسية للموقع المرجعي مع توسيعها لنظام حسابات، إحصائيات، وقارئ أجزاء.</p>
          </div>
        </div>
        <form id="create-khatma-form" class="form-grid">
          <div class="field">
            <label for="title">عنوان الختمة</label>
            <input class="input" id="title" name="title" placeholder="مثال: ختمة رمضان للعائلة" required />
          </div>
          <div class="field">
            <label for="visibility">نوع الختمة</label>
            <select class="select" id="visibility" name="visibility">
              <option value="public">عامة ويمكن للآخرين العثور عليها</option>
              <option value="private">خاصة عبر الرابط أو رمز الدعوة</option>
            </select>
          </div>
          <div class="field">
            <label for="description">وصف مختصر</label>
            <textarea class="textarea" id="description" name="description" placeholder="اذكر نية الختمة، المجموعة المشاركة، أو أي ملاحظات مفيدة."></textarea>
          </div>
          <button class="button" type="submit">إنشاء الختمة</button>
        </form>
      </section>

      <aside class="panel stack">
        <div>
          <div class="panel-head">
            <div class="panel-copy">
              <h3>ماذا يحدث بعد الإنشاء؟</h3>
              <p>يتم توليد 30 جزءاً فوراً، مع رابط مشاركة ورمز دعوة وإحصائيات مباشرة.</p>
            </div>
          </div>
          <div class="feature-list">
            <div class="feature-item">
              <div>
                <strong>الأجزاء جاهزة مباشرة</strong>
                <span class="muted">كل جزء يظهر كبطاقة مستقلة قابلة للفتح والقراءة.</span>
              </div>
            </div>
            <div class="feature-item">
              <div>
                <strong>الرابط الخاص بدون تسجيل</strong>
                <span class="muted">أي شخص يدخل رابط الختمة الخاصة يمكنه المشاركة كضيف باسم يكتبه بنفسه.</span>
              </div>
            </div>
            <div class="feature-item">
              <div>
                <strong>تأكيدان قبل الاعتماد</strong>
                <span class="muted">لن يُسجَّل الجزء مكتملًا إلا بعد خطوتين من التأكيد.</span>
              </div>
            </div>
            <div class="feature-item">
              <div>
                <strong>إحصائيات ومشاركون</strong>
                <span class="muted">تعرف من قرأ، كم جزء اكتمل، وكم تبقى على تمام الختمة.</span>
              </div>
            </div>
          </div>
        </div>
        <div>
          <div class="panel-head">
            <div class="panel-copy">
              <h3>ملخص حسابك</h3>
              <p>لمحة سريعة عن أدائك الحالي داخل التطبيق.</p>
            </div>
          </div>
          ${
            quick
              ? `
                <div class="mini-stats" style="grid-template-columns:1fr;">
                  <div class="mini-stat">
                    <strong>${quick.activeKhatmas}</strong>
                    <span>ختمات نشطة</span>
                  </div>
                  <div class="mini-stat">
                    <strong>${quick.totalCompletedJuz}</strong>
                    <span>جزءاً أنجزته حتى الآن</span>
                  </div>
                  <div class="mini-stat">
                    <strong>${quick.towardNextKhatmaPercent}%</strong>
                    <span>نحو الختمة الشخصية التالية</span>
                  </div>
                </div>
              `
              : `<div class="empty-state">سيظهر هذا الملخص بعد تحميل بياناتك.</div>`
          }
        </div>
      </aside>
    </main>
  `;
}

function renderKhatmaPage() {
  const khatma = state.currentKhatma;
  if (!khatma) {
    return `<div class="empty-state" style="margin-top:28px;">تعذر العثور على هذه الختمة.</div>`;
  }

  return `
    <main>
      <section class="summary-banner">
        <div class="summary-head">
          <div class="section-copy">
            <h2>${escapeHtml(khatma.title)}</h2>
            <p>${escapeHtml(khatma.description || "ختمة قرآنية جاهزة للتوزيع والقراءة.")}</p>
          </div>
          <div class="card-actions">
            <button class="button-secondary" data-action="copy-share" data-value="${location.origin + khatma.sharePath}">نسخ الرابط</button>
            <button class="button-ghost" data-action="copy-share" data-value="${khatma.inviteCode}">نسخ رمز الدعوة</button>
          </div>
        </div>
        <div class="summary-tags">
          <span class="badge badge-accent">التقدم: ${khatma.progressPercent}%</span>
          <span class="badge badge-gold">المكتمل: ${khatma.completedCount} من 30</span>
          <span class="badge ${khatma.status === "completed" ? "badge-accent" : "badge-muted"}">${khatma.status === "completed" ? "ختمة مكتملة" : "ختمة نشطة"}</span>
          <span class="badge badge-muted">المشاركون: ${khatma.participantCount}</span>
          <span class="badge badge-muted">المنشئ: ${escapeHtml(khatma.ownerName)}</span>
          <span class="badge badge-muted">رمز الدعوة: ${escapeHtml(khatma.inviteCode)}</span>
          ${khatma.visibility === "private" ? `<span class="badge badge-gold">الرابط الخاص يسمح بالمشاركة بدون تسجيل</span>` : ""}
          ${state.user?.isGuest ? `<span class="badge badge-accent">أنت مشارك كضيف: ${escapeHtml(state.user.fullName)}</span>` : ""}
        </div>
        <div class="progress-shell" style="margin-top:18px;">
          <div class="progress-bar" style="width:${khatma.progressPercent}%"></div>
        </div>
      </section>

      <section class="khatma-grid">
        <section class="panel">
          <div class="panel-head">
            <div class="panel-copy">
              <h3>أجزاء الختمة</h3>
              <p>اضغط أي جزء ليفتح أمامك داخل القارئ. بعد الانتهاء استخدم تأكيد القراءة مرتين لاعتماد الإنجاز.</p>
            </div>
            <div class="card-actions">
              ${
                state.user && !state.user.isGuest && khatma.canJoin
                  ? `<button class="button" data-action="join-khatma" data-khatma-id="${khatma.id}">انضم إلى الختمة</button>`
                  : !state.user && khatma.visibility === "private"
                    ? `<span class="badge badge-gold">الدخول اختياري هنا، وتقدر تشارك كضيف من نفس الرابط</span>`
                    : !state.user
                    ? `<button class="button" data-action="switch-auth" data-mode="login">سجّل دخولك للمشاركة</button>`
                    : state.user?.isGuest
                      ? `<span class="badge badge-accent">يمكنك اختيار جزء والقراءة مباشرة كضيف</span>`
                    : ""
              }
            </div>
          </div>
          <div class="juz-grid">
            ${khatma.juzList.map(renderJuzCard).join("")}
          </div>
        </section>

        <aside class="panel stack">
          <div>
            <div class="panel-head">
              <div class="panel-copy">
                <h3>المشاركون</h3>
                <p>يظهر عدد الأجزاء التي أنجزها كل مشارك داخل هذه الختمة.</p>
              </div>
            </div>
            ${
              khatma.participants.length
                ? `<div class="participant-list">${khatma.participants.map(renderParticipantItem).join("")}</div>`
                : `<div class="empty-state">لا يوجد مشاركون بعد.</div>`
            }
          </div>
          <div>
            <div class="panel-head">
              <div class="panel-copy">
                <h3>آخر الإنجازات</h3>
                <p>آخر الأجزاء التي تم اعتمادها داخل الختمة.</p>
              </div>
            </div>
            ${
              khatma.recentActivity.length
                ? `<div class="activity-list">${khatma.recentActivity.map(renderKhatmaActivity).join("")}</div>`
                : `<div class="empty-state">حالما يتم اعتماد أول جزء، ستظهر التفاصيل هنا.</div>`
            }
          </div>
        </aside>
      </section>
    </main>
  `;
}

function renderReader() {
  if (!state.reader.open) {
    return "";
  }
  const card = state.reader.card;
  const content = state.reader.content;

  return `
    <div class="overlay">
      <div class="reader-sheet">
        <div class="reader-head">
          <div class="section-copy">
            <h2>الجزء ${state.reader.juzNumber}</h2>
            <p>${describeReaderState(card)}</p>
          </div>
          <button class="button-ghost" data-action="close-reader">إغلاق</button>
        </div>
        <div class="reader-comfort-strip">
          <span>وضع قراءة مريح للعين</span>
          <span>رؤوس السور ثابتة أثناء التمرير</span>
          <span>كل آية داخل بطاقة مستقلة لسهولة التتبع</span>
        </div>
        <div class="reader-body">
          ${
            state.reader.loading
              ? `<div class="loading-state">جاري تحميل نص الجزء...</div>`
              : content
                ? `
                  <div class="reader-content">
                    <div class="reader-meta reader-summary" style="margin-bottom:18px;">
                      <div class="info-row">
                        <span>عدد الآيات داخل الجزء</span>
                        <strong>${formatArabicNumber(content.verseCount)}</strong>
                      </div>
                      <div class="info-row">
                        <span>عدد السور التي يمر بها هذا الجزء</span>
                        <strong>${formatArabicNumber(content.sections.length)}</strong>
                      </div>
                    </div>
                    <div class="reader-tip">
                      اقرأ بهدوء وعلى مهل. أضف مرجعك الخاص على أي آية تريد الرجوع لها، وسيظهر لك وحدك على هذا الجهاز أو حسابك.
                    </div>
                    ${content.sections
                      .map((section) =>
                        renderReaderSection(section, {
                          scopeKey: getBookmarkScopeKey(section.surahNumber),
                        }),
                      )
                      .join("")}
                    ${renderReaderClosing()}
                  </div>
                `
                : `<div class="empty-state">تعذر تحميل الجزء حالياً.</div>`
          }
        </div>
        <div class="reader-footer">
          <div class="helper">${describeReaderFooter(card)}</div>
          <div class="reader-actions">
            ${renderReaderAction(card)}
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderQuranReader() {
  if (!state.quranReader.open) {
    return "";
  }
  const content = state.quranReader.content;
  const expandedLabel =
    state.quranReader.immersive || isQuranReaderFullscreen()
      ? "الخروج من العرض الكامل"
      : "عرض القرآن بملء الشاشة";
  return `
    <div class="overlay ${state.quranReader.immersive ? "overlay-immersive" : ""}">
      <div class="reader-sheet quran-reader-sheet ${state.quranReader.immersive ? "reader-sheet-immersive" : ""}">
        <div class="reader-head">
          <div class="section-copy">
            <h2>${content ? escapeHtml(content.surahName) : `السورة ${state.quranReader.surahNumber}`}</h2>
            <p>قراءة عامة مباشرة من داخل الموقع بدون الحاجة إلى تسجيل دخول.</p>
          </div>
          <div class="reader-head-actions">
            <button class="button-secondary" data-action="toggle-quran-fullscreen">${expandedLabel}</button>
            <button class="button-ghost" data-action="close-quran-reader">إغلاق</button>
          </div>
        </div>
        <div class="reader-comfort-strip">
          <span>عرض مريح وطويل للنظر</span>
          <span>بطاقات آيات أوضح في التتبع</span>
          <span>مناسب للقراءة من الهاتف والكمبيوتر</span>
        </div>
        <div class="reader-body">
          ${
            state.quranReader.loading
              ? `<div class="loading-state">جاري تحميل السورة...</div>`
              : content
                ? `
                  <div class="reader-content">
                    <div class="reader-meta quran-meta reader-summary" style="margin-bottom:18px;">
                      <div class="info-row">
                        <span>عدد الآيات</span>
                        <strong>${formatArabicNumber(content.verseCount)}</strong>
                      </div>
                      <div class="info-row">
                        <span>موضعها من الأجزاء</span>
                        <strong>${formatJuzRange(content)}</strong>
                      </div>
                      <div class="info-row">
                        <span>الاسم اللاتيني</span>
                        <strong>${escapeHtml(content.englishName || "-")}</strong>
                      </div>
                    </div>
                    <div class="reader-tip">
                      رتّبنا السورة لتكون أسهل في التتبع، ومعك مرجع شخصي يمكن وضعه على أي آية والرجوع له لاحقاً.
                    </div>
                    ${renderReaderSection(content, {
                      scopeKey: getBookmarkScopeKey(content.surahNumber),
                    })}
                    ${renderReaderClosing()}
                  </div>
                `
                : `<div class="empty-state">تعذر تحميل السورة حالياً.</div>`
          }
        </div>
        <div class="reader-footer">
          <div class="helper">هذا القارئ العام للقرآن الكريم متاح للجميع، ويمكنك الرجوع إلى صفحة الختمات عندما ترغب بالمشاركة وتسجيل الإنجاز.</div>
          <div class="reader-actions">
            <button class="button-secondary" data-action="navigate" data-path="/khatmas">الختمات</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function isQuranReaderFullscreen() {
  return Boolean(document.fullscreenElement?.classList?.contains("quran-reader-sheet"));
}

async function toggleQuranFullscreen() {
  const target = document.querySelector(".quran-reader-sheet");
  if (!(target instanceof HTMLElement)) {
    return;
  }

  if (state.quranReader.immersive) {
    state.quranReader.immersive = false;
    render();
    return;
  }

  if (document.fullscreenElement === target) {
    if (typeof document.exitFullscreen === "function") {
      await document.exitFullscreen();
    }
    return;
  }

  if (typeof target.requestFullscreen === "function") {
    try {
      if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
        await document.exitFullscreen();
      }
      await target.requestFullscreen();
      return;
    } catch (error) {
      // Fall back to immersive in-app mode on browsers that reject element fullscreen.
    }
  }

  state.quranReader.immersive = true;
  render();
  showToast("تم تفعيل وضع القراءة الكامل داخل الصفحة لهذا الجهاز.");
}

function renderConfirmDialog() {
  if (!state.confirmDialog.open || !state.reader.card) {
    return "";
  }

  const step = state.confirmDialog.step;
  const title = step === 1 ? "تأكيد أول" : "تأكيد نهائي";
  const text =
    step === 1
      ? `هل أنت متأكد أنك أنهيت قراءة الجزء ${state.reader.juzNumber} بالكامل؟`
      : `هذا هو التأكيد الثاني والأخير. هل تريد اعتماد الجزء ${state.reader.juzNumber} كمكتمل نهائياً؟`;

  return `
    <div class="overlay">
      <div class="confirm-sheet">
        <div class="confirm-head">
          <div class="section-copy">
            <h2>${title}</h2>
            <p>${text}</p>
          </div>
        </div>
        <div class="confirm-actions">
          <button class="button-secondary" data-action="cancel-confirm">تراجع</button>
          <button class="button" data-action="confirm-step">${step === 1 ? "أكمل إلى التأكيد الثاني" : "اعتماد الإنجاز الآن"}</button>
        </div>
      </div>
    </div>
  `;
}

function renderToast() {
  if (!state.toast) {
    return "";
  }
  return `<div class="toast ${state.toast.type === "error" ? "error" : ""}">${escapeHtml(state.toast.message)}</div>`;
}

function renderStatCard(title, value, subtitle) {
  return `
    <div class="stat-card">
      <small>${escapeHtml(title)}</small>
      <strong>${value}</strong>
      <div class="muted">${escapeHtml(subtitle)}</div>
    </div>
  `;
}

function buildSiteStatCards() {
  const stats = state.siteStats;
  if (!stats) {
    return [];
  }
  return [
    {
      title: "المستخدمون",
      value: stats.registeredUsers,
      subtitle: "حسابات مسجلة تقريباً حتى الآن",
    },
    {
      title: "الختمات",
      value: stats.totalKhatmas,
      subtitle: `${formatCount(stats.activeKhatmas)} نشطة حالياً`,
    },
    {
      title: "الختمات المكتملة",
      value: stats.completedKhatmas,
      subtitle: "ختمات وصلت 30 من 30",
    },
    {
      title: "الأجزاء المعتمدة",
      value: stats.completedJuz,
      subtitle: "قراءات أُنجزت بعد التأكيدين",
    },
    {
      title: "المشاركات",
      value: stats.participantRecords,
      subtitle: `${formatCount(stats.publicKhatmas)} ختمة عامة متاحة`,
    },
    {
      title: "القرآن المتاح",
      value: stats.surahCount,
      subtitle: `${formatCount(stats.verseCount)} آية داخل القارئ`,
    },
  ];
}

function renderSiteStatsSection(title, subtitle = "", compact = false) {
  const cards = buildSiteStatCards();
  if (!cards.length) {
    return "";
  }
  return `
    <section class="site-stats-section ${compact ? "compact" : ""}">
      <div class="panel-head">
        <div class="panel-copy">
          <h3>${escapeHtml(title)}</h3>
          ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ""}
        </div>
      </div>
      <div class="site-stats-grid">
        ${cards
          .map(
            (card) => `
              <article class="site-stat-card">
                <small>${escapeHtml(card.title)}</small>
                <strong>${formatCount(card.value)}</strong>
                <span>${escapeHtml(card.subtitle)}</span>
              </article>
            `,
          )
          .join("")}
      </div>
    </section>
  `;
}

function renderExploreKhatmaCard(khatma) {
  return `
    <article class="khatma-card">
      <div class="card-row">
        <span class="badge ${khatma.status === "completed" ? "badge-accent" : "badge-gold"}">${khatma.status === "completed" ? "مكتملة" : "نشطة"}</span>
        <span class="badge badge-muted">${khatma.joined ? "أنت منضم" : "عامة"}</span>
      </div>
      <div>
        <h3>${escapeHtml(khatma.title)}</h3>
        <p class="muted">${escapeHtml(khatma.description || "ختمة عامة مفتوحة للقراءة والتوزيع.")}</p>
      </div>
      <div class="progress-shell">
        <div class="progress-bar" style="width:${khatma.progressPercent}%"></div>
      </div>
      <div class="stack">
        <div class="info-row">
          <span>المشاركون</span>
          <strong>${khatma.participantCount}</strong>
        </div>
        <div class="info-row">
          <span>الأجزاء المكتملة</span>
          <strong>${khatma.completedCount}/30</strong>
        </div>
        <div class="info-row">
          <span>منشئ الختمة</span>
          <strong>${escapeHtml(khatma.ownerName)}</strong>
        </div>
      </div>
      <div class="card-actions">
        <button class="button" data-action="navigate" data-path="${khatma.sharePath}">فتح الختمة</button>
        ${
          state.user && !state.user.isGuest && !khatma.joined
            ? `<button class="button-secondary" data-action="join-khatma" data-khatma-id="${khatma.id}">انضم الآن</button>`
            : ""
        }
      </div>
    </article>
  `;
}

function renderKhatmaCard(khatma) {
  return `
    <article class="khatma-card">
      <div class="card-row">
        <span class="badge ${khatma.status === "completed" ? "badge-accent" : "badge-gold"}">${khatma.status === "completed" ? "مكتملة" : "نشطة"}</span>
        <span class="badge badge-muted">${khatma.visibility === "public" ? "عامة" : "خاصة"}</span>
      </div>
      <div>
        <h3>${escapeHtml(khatma.title)}</h3>
        <p class="muted">${escapeHtml(khatma.description || "بدون وصف إضافي.")}</p>
      </div>
      <div class="progress-shell">
        <div class="progress-bar" style="width:${khatma.progressPercent}%"></div>
      </div>
      <div class="split">
        <span class="muted">أنجزتَ داخلها ${khatma.myCompletedCount} جزء</span>
        <span class="muted">${khatma.completedCount}/30</span>
      </div>
      <div class="card-actions">
        <button class="button" data-action="navigate" data-path="${khatma.sharePath}">فتح الختمة</button>
        <button class="button-ghost" data-action="copy-share" data-value="${location.origin + khatma.sharePath}">نسخ الرابط</button>
      </div>
    </article>
  `;
}

function renderKhatmaCardCompact(khatma) {
  return `
    <div class="feature-item">
      <div>
        <strong>${escapeHtml(khatma.title)}</strong>
        <span class="muted">${khatma.completedCount}/30 مكتمل، المشاركون ${khatma.participantCount}</span>
      </div>
      <button class="button-secondary" data-action="navigate" data-path="${khatma.sharePath}">فتح</button>
    </div>
  `;
}

function renderActivityItem(item) {
  return `
    <div class="activity-item">
      <div>
        <strong>${escapeHtml(item.title)}</strong>
        <span class="muted">${escapeHtml(item.fullName)} أكمل الجزء ${item.juzNumber}</span>
      </div>
      <span class="muted">${formatDate(item.completedAt)}</span>
    </div>
  `;
}

function renderParticipantItem(item) {
  return `
    <div class="participant-item">
      <div>
        <strong>${escapeHtml(item.fullName)}</strong>
        <span class="muted">${item.role === "owner" ? "منشئ الختمة" : "مشارك"} • ${item.completedCount} جزء مكتمل</span>
      </div>
      <span class="muted">${formatDate(item.joinedAt)}</span>
    </div>
  `;
}

function renderKhatmaActivity(item) {
  return `
    <div class="activity-item">
      <div>
        <strong>${escapeHtml(item.fullName)}</strong>
        <span class="muted">اعتمد الجزء ${item.juzNumber}</span>
      </div>
      <span class="muted">${formatDate(item.completedAt)}</span>
    </div>
  `;
}

function renderJuzCard(card) {
  return `
    <button class="juz-card ${card.status}" data-action="open-reader" data-juz="${card.juzNumber}">
      <div class="card-row">
        <span class="badge ${juzBadgeClass(card.status)}">${juzBadgeText(card)}</span>
      </div>
      <div>
        <strong>الجزء ${card.juzNumber}</strong>
        <p>${escapeHtml(juzDescription(card))}</p>
      </div>
    </button>
  `;
}

function renderSurahCard(surah) {
  return `
    <article class="surah-card">
      <div class="card-row">
        <span class="badge badge-accent">سورة ${surah.surahNumber}</span>
        <span class="badge badge-muted">${formatJuzRange(surah)}</span>
      </div>
      <div>
        <h3>${escapeHtml(surah.surahName)}</h3>
        <p class="muted">${escapeHtml(surah.englishName || "قراءة مباشرة من داخل الموقع")}</p>
      </div>
      <div class="split">
        <span class="muted">${formatArabicNumber(surah.verseCount)} آية</span>
        <button class="button-secondary" data-action="open-surah-reader" data-surah="${surah.surahNumber}">
          افتح السورة
        </button>
      </div>
    </article>
  `;
}

function renderWeeklyGroup(group) {
  return group.entries
    .map(
      (entry, index) => `
        <tr data-day="${escapeHtml(group.day)}">
          ${
            index === 0
              ? `<td class="weekly-day" data-label="اليوم" rowspan="${group.entries.length}">${group.day}</td>`
              : ""
          }
          <td data-label="السورة">
            <strong>${entry.surahName}</strong>
          </td>
          <td data-label="عدد الآيات">${entry.verseCount} آية</td>
          <td data-label="ملاحظات">${escapeHtml(entry.note)}</td>
          <td data-label="القراءة">
            <button class="button-ghost weekly-open-button" data-action="open-surah-reader" data-surah="${entry.surahNumber}">
              افتح الآن
            </button>
          </td>
        </tr>
      `,
    )
    .join("");
}

function renderReaderSection(section, options = {}) {
  const scopeKey = options.scopeKey || getBookmarkScopeKey(section.surahNumber);
  const { showBasmalaBanner, ayahs } = buildRenderedAyahs(section);
  return `
    <section class="reader-surah">
      <div class="reader-surah-title">
        <h3>${escapeHtml(section.surahName || `سورة ${section.surahNumber}`)}</h3>
        <span class="muted">${formatArabicNumber(section.ayahs.length)} آية</span>
      </div>
      <div class="ayah-list">
        ${showBasmalaBanner ? `<div class="reader-basmala">${BASMALA_TEXT}</div>` : ""}
        ${ayahs
          .map(
            (ayah) => `
              <article class="ayah-card ${isBookmarked(scopeKey, ayah.numberInSurah) ? "bookmarked" : ""}">
                <div class="ayah-card-head">
                  <div class="ayah-head-start">
                    <span class="ayah-index">${formatAyahMarker(ayah.numberInSurah)}</span>
                    ${isBookmarked(scopeKey, ayah.numberInSurah) ? `<span class="bookmark-chip">مرجعك</span>` : ""}
                  </div>
                  <div class="ayah-tools">
                    ${ayah.page ? `<span class="ayah-page">صفحة ${formatArabicNumber(ayah.page)}</span>` : ""}
                    <button
                      class="ayah-bookmark-button ${isBookmarked(scopeKey, ayah.numberInSurah) ? "active" : ""}"
                      type="button"
                      data-action="toggle-bookmark"
                      data-scope="${scopeKey}"
                      data-surah="${section.surahNumber}"
                      data-ayah="${ayah.numberInSurah}"
                    >
                      ${isBookmarked(scopeKey, ayah.numberInSurah) ? "إزالة المرجع" : "ضع مرجعك"}
                    </button>
                  </div>
                </div>
                <p class="ayah-text">${escapeHtml(ayah.displayText)}</p>
              </article>
            `,
          )
          .join("")}
      </div>
    </section>
  `;
}

function juzBadgeClass(status) {
  if (status === "completed") {
    return "badge-accent";
  }
  if (status === "mine") {
    return "badge-gold";
  }
  if (status === "reading") {
    return "badge-danger";
  }
  return "badge-muted";
}

function juzBadgeText(card) {
  if (card.status === "completed") {
    return "مكتمل";
  }
  if (card.status === "mine") {
    return "معك الآن";
  }
  if (card.status === "reading") {
    return "محجوز";
  }
  return "متاح";
}

function juzDescription(card) {
  if (card.status === "completed") {
    return `أكمله ${card.completedByName || "أحد المشاركين"}`;
  }
  if (card.status === "mine") {
    return "هذا الجزء مفتوح باسمك وجاهز لاعتماد القراءة.";
  }
  if (card.status === "reading") {
    return `محجوز حالياً بواسطة ${card.claimedByName || "قارئ آخر"}.`;
  }
  return "اضغط لعرض النص والبدء بالقراءة.";
}

function describeReaderState(card) {
  if (!card) {
    return "وضع القراءة";
  }
  if (card.status === "completed") {
    return `تم اعتماد هذا الجزء بواسطة ${card.completedByName || "أحد المشاركين"}. يمكنك مراجعته قراءة فقط.`;
  }
  if (card.status === "mine") {
    return "الجزء الآن محجوز باسمك. بعد الإتمام استخدم تأكيد القراءة مرتين.";
  }
  if (card.status === "reading") {
    return `الجزء محجوز حالياً بواسطة ${card.claimedByName || "قارئ آخر"}، لكنه متاح لك للمراجعة فقط.`;
  }
  return "يمكنك قراءة الجزء أولاً، ثم اختياره باسمك قبل اعتماد الإنجاز.";
}

function describeReaderFooter(card) {
  if (!card) {
    return "";
  }
  if (!state.user && state.currentKhatma?.visibility === "private") {
    return "هذا رابط خاص، لذلك يمكنك اختيار الجزء والمشاركة كضيف بدون إنشاء حساب.";
  }
  if (!state.user) {
    return "يمكنك قراءة النص الآن، لكن يجب تسجيل الدخول قبل اعتماد أي جزء عام.";
  }
  if (state.user.isGuest && state.currentKhatma?.visibility !== "private") {
    return "المشاركة كضيف متاحة فقط داخل الختمات الخاصة التي تدخلها عبر الرابط المباشر.";
  }
  if (card.status === "available") {
    return state.user.isGuest
      ? "عند الضغط على زر الاختيار سيُحجز الجزء باسمك كضيف داخل هذه الختمة."
      : "عند الضغط على زر الاختيار سيُحجز الجزء باسمك داخل هذه الختمة.";
  }
  if (card.status === "mine") {
    return "سيظهر لك تأكيد أول ثم تأكيد نهائي ثاني قبل تسجيل الإنجاز في الإحصائيات.";
  }
  if (card.status === "reading") {
    return "لا يمكن اعتماد هذا الجزء لأن مستخدماً آخر حجزه بالفعل.";
  }
  return "هذا الجزء مكتمل بالفعل، ويمكنك الاطلاع عليه قراءةً فقط.";
}

function renderReaderAction(card) {
  if (!card) {
    return "";
  }
  if (!state.user && state.currentKhatma?.visibility === "private") {
    return `<button class="button" data-action="claim-reader">المشاركة كضيف</button>`;
  }
  if (!state.user) {
    return `<button class="button" data-action="switch-auth" data-mode="login">سجّل دخولك للمشاركة</button>`;
  }
  if (state.user.isGuest && state.currentKhatma?.visibility !== "private") {
    return `<button class="button-secondary" data-action="switch-auth" data-mode="register">أنشئ حساباً للمشاركة هنا</button>`;
  }
  if (card.status === "available") {
    return `<button class="button" data-action="claim-reader">اختيار هذا الجزء</button>`;
  }
  if (card.status === "mine") {
    return `<button class="button" data-action="start-confirm">تأكيد إتمام القراءة</button>`;
  }
  if (card.status === "reading") {
    return `<button class="button-danger" disabled>الجزء محجوز حالياً</button>`;
  }
  return `<button class="button-secondary" data-action="close-reader">إغلاق القارئ</button>`;
}

async function handleAction(action, button) {
  try {
    if (action === "toggle-menu") {
      state.menuOpen = !state.menuOpen;
      render();
      return;
    }

    if (action === "close-menu") {
      state.menuOpen = false;
      render();
      return;
    }

    if (action === "navigate") {
      navigate(button.dataset.path || "/");
      return;
    }

    if (action === "toggle-theme") {
      setTheme(state.preferences.theme === "dark" ? "light" : "dark");
      return;
    }

    if (action === "switch-auth") {
      state.authMode = button.dataset.mode || "login";
      if (
        normalizePath(location.pathname) !== "/" &&
        (!state.user || state.user.isGuest)
      ) {
        navigate("/");
      } else {
        render();
      }
      return;
    }

    if (action === "oauth-google" || action === "oauth-facebook") {
      const providerKey = action === "oauth-google" ? "google" : "facebook";
      const provider = state.providers?.[providerKey];
      if (!provider?.enabled) {
        showToast("هذا المزود يحتاج إعداد مفاتيح الدخول أولاً.", "error");
        return;
      }
      const next = encodeURIComponent(normalizePath(location.pathname));
      window.location.href = `${provider.startPath}?next=${next}`;
      return;
    }

    if (action === "clear-quran-search") {
      state.quranSearch = "";
      render();
      return;
    }

    if (action === "toggle-bookmark") {
      toggleBookmark(String(button.dataset.scope || ""), {
        surahNumber: Number(button.dataset.surah),
        ayahNumber: Number(button.dataset.ayah),
      });
      return;
    }

    if (action === "logout") {
      await api("/api/auth/logout", { method: "POST" });
      state.user = null;
      state.dashboard = null;
      state.currentKhatma = null;
      state.menuOpen = false;
      closeReader(false);
      closeQuranReader(false);
      showToast("تم تسجيل الخروج بنجاح.");
      navigate("/");
      return;
    }

    if (action === "copy-share") {
      await navigator.clipboard.writeText(button.dataset.value || "");
      showToast("تم النسخ إلى الحافظة.");
      return;
    }

    if (action === "join-khatma") {
      await joinCurrentKhatma(button.dataset.khatmaId);
      return;
    }

    if (action === "open-reader") {
      await openReader(Number(button.dataset.juz));
      return;
    }

    if (action === "open-surah-reader") {
      await openQuranReader(Number(button.dataset.surah));
      return;
    }

    if (action === "toggle-quran-fullscreen") {
      await toggleQuranFullscreen();
      return;
    }

    if (action === "close-reader") {
      closeReader();
      return;
    }

    if (action === "close-quran-reader") {
      closeQuranReader();
      return;
    }

    if (action === "claim-reader") {
      await claimCurrentReaderJuz();
      return;
    }

    if (action === "start-confirm") {
      state.confirmDialog.open = true;
      state.confirmDialog.step = 1;
      render();
      return;
    }

    if (action === "cancel-confirm") {
      state.confirmDialog.open = false;
      state.confirmDialog.step = 1;
      render();
      return;
    }

    if (action === "confirm-step") {
      if (state.confirmDialog.step === 1) {
        state.confirmDialog.step = 2;
        render();
      } else {
        await completeCurrentReaderJuz();
      }
    }
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function submitAuth(form) {
  const formData = new FormData(form);
  const body = {
    email: String(formData.get("email") || "").trim(),
    password: String(formData.get("password") || ""),
  };
  if (state.authMode === "register") {
    body.fullName = String(formData.get("fullName") || "").trim();
  }

  const endpoint =
    state.authMode === "register" ? "/api/auth/register" : "/api/auth/login";

  const payload = await api(endpoint, {
    method: "POST",
    body,
  });
  state.user = payload.user;
  await refreshSiteStats(true);
  showToast(state.authMode === "register" ? "تم إنشاء الحساب." : "تم تسجيل الدخول.");
  form.reset();
  await loadRoute();
}

async function createKhatma(form) {
  const formData = new FormData(form);
  const payload = await api("/api/khatmas", {
    method: "POST",
    body: {
      title: String(formData.get("title") || "").trim(),
      description: String(formData.get("description") || "").trim(),
      visibility: String(formData.get("visibility") || "public"),
    },
  });
  await refreshSiteStats(true);
  showToast("تم إنشاء الختمة بنجاح.");
  history.pushState({}, "", payload.khatma.sharePath);
  state.currentKhatma = payload.khatma;
  state.loadingRoute = false;
  render();
}

async function joinByCode(form) {
  const formData = new FormData(form);
  const payload = await api("/api/khatmas/join-by-code", {
    method: "POST",
    body: {
      inviteCode: String(formData.get("inviteCode") || "").trim().toUpperCase(),
    },
  });
  showToast(
    state.user && !state.user.isGuest
      ? "تم فتح الختمة والانضمام إليها عبر رمز الدعوة."
      : "تم فتح الختمة مباشرة برمز الدعوة.",
  );
  form.reset();
  if (state.user && !state.user.isGuest) {
    const dashboardPayload = await api("/api/dashboard");
    state.dashboard = dashboardPayload.dashboard;
  } else {
    state.dashboard = null;
  }
  await refreshSiteStats(true);
  history.pushState({}, "", payload.khatma.sharePath);
  state.currentKhatma = payload.khatma;
  render();
}

async function joinCurrentKhatma(khatmaId) {
  const payload = await api(`/api/khatmas/${khatmaId}/join`, {
    method: "POST",
  });
  state.currentKhatma = payload.khatma;
  if (state.user && !state.user.isGuest) {
    const dashboardPayload = await api("/api/dashboard");
    state.dashboard = dashboardPayload.dashboard;
  }
  await refreshSiteStats(true);
  showToast("تم انضمامك إلى الختمة.");
  history.pushState({}, "", payload.khatma.sharePath);
  render();
}

async function openReader(juzNumber) {
  closeQuranReader(false);
  const card = state.currentKhatma?.juzList.find((item) => item.juzNumber === juzNumber);
  state.reader = {
    open: true,
    loading: true,
    juzNumber,
    khatmaId: state.currentKhatma?.id || null,
    content: null,
    card: card || null,
  };
  state.confirmDialog.open = false;
  state.confirmDialog.step = 1;
  render();

  try {
    const payload = await api(`/api/juz/${juzNumber}`);
    state.reader.loading = false;
    state.reader.content = payload.juz;
    render();
  } catch (error) {
    state.reader.loading = false;
    state.reader.content = null;
    render();
    throw error;
  }
}

function closeReader(renderNow = true) {
  state.reader = {
    open: false,
    loading: false,
    juzNumber: null,
    khatmaId: null,
    content: null,
    card: null,
  };
  state.confirmDialog.open = false;
  state.confirmDialog.step = 1;
  if (renderNow) {
    render();
  }
}

async function openQuranReader(surahNumber) {
  if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) {
    showToast("رقم السورة غير صالح.", "error");
    return;
  }
  closeReader(false);
  state.quranReader = {
    open: true,
    loading: true,
    surahNumber,
    content: null,
    immersive: false,
  };
  render();

  try {
    const payload = await api(`/api/quran/surah/${surahNumber}`);
    state.quranReader.loading = false;
    state.quranReader.content = payload.surah;
    render();
  } catch (error) {
    state.quranReader.loading = false;
    state.quranReader.content = null;
    render();
    throw error;
  }
}

function closeQuranReader(renderNow = true) {
  if (isQuranReaderFullscreen() && typeof document.exitFullscreen === "function") {
    void document.exitFullscreen().catch(() => {});
  }
  state.quranReader = {
    open: false,
    loading: false,
    surahNumber: null,
    content: null,
    immersive: false,
  };
  if (renderNow) {
    render();
  }
}

async function claimCurrentReaderJuz() {
  if (!state.currentKhatma || !state.reader.juzNumber) {
    return;
  }
  const body = {
    juzNumber: state.reader.juzNumber,
  };
  if (!state.user && state.currentKhatma.visibility === "private") {
    const guestName = window.prompt("اكتب اسمك للمشاركة كضيف في هذه الختمة الخاصة:");
    if (guestName === null) {
      return;
    }
    body.guestName = guestName.trim();
  }
  const payload = await api(`/api/khatmas/${state.currentKhatma.id}/claim`, {
    method: "POST",
    body,
  });
  if (payload.user) {
    state.user = payload.user;
  }
  state.currentKhatma = payload.khatma;
  syncReaderCard();
  if (state.user && !state.user.isGuest) {
    const dashboardPayload = await api("/api/dashboard");
    state.dashboard = dashboardPayload.dashboard;
  }
  await refreshSiteStats(true);
  showToast(
    state.user?.isGuest
      ? `تم حجز الجزء ${state.reader.juzNumber} باسمك كضيف.`
      : `تم حجز الجزء ${state.reader.juzNumber} باسمك.`,
  );
  render();
}

async function completeCurrentReaderJuz() {
  if (!state.currentKhatma || !state.reader.juzNumber) {
    return;
  }
  const payload = await api(`/api/khatmas/${state.currentKhatma.id}/complete`, {
    method: "POST",
    body: {
      juzNumber: state.reader.juzNumber,
    },
  });
  state.currentKhatma = payload.khatma;
  if (state.user && !state.user.isGuest) {
    const dashboardPayload = await api("/api/dashboard");
    state.dashboard = dashboardPayload.dashboard;
  }
  await refreshSiteStats(true);
  state.confirmDialog.open = false;
  state.confirmDialog.step = 1;
  syncReaderCard();
  showToast(`تم اعتماد الجزء ${state.reader.juzNumber} بعد التأكيدين.`);
  render();
}

function syncReaderCard() {
  if (!state.reader.open || !state.currentKhatma) {
    return;
  }
  const latestCard = state.currentKhatma.juzList.find(
    (item) => item.juzNumber === state.reader.juzNumber,
  );
  state.reader.card = latestCard || null;
}

function showToast(message, type = "success") {
  state.toast = { message, type };
  render();
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    state.toast = null;
    render();
  }, 3400);
}

function formatDate(value) {
  try {
    return new Intl.DateTimeFormat("ar-IQ", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  } catch (error) {
    return value || "";
  }
}

function formatCount(value) {
  try {
    return new Intl.NumberFormat("ar-IQ").format(Number(value || 0));
  } catch (error) {
    return String(value || 0);
  }
}

function formatJuzRange(item) {
  if (!item?.firstJuz || !item?.lastJuz) {
    return "غير محدد";
  }
  if (item.firstJuz === item.lastJuz) {
    return `الجزء ${item.firstJuz}`;
  }
  return `من الجزء ${item.firstJuz} إلى ${item.lastJuz}`;
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
