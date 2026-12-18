(function () {
  const state = {
    view: 'home',
    currency: 'Rs.',
    city: 'Lahore',
    zones: ['All Cities', 'Lahore', 'Karachi', 'Islamabad / Rawalpindi', 'Faisalabad', 'Sialkot', 'Multan'],
    serviceCities: ['Lahore', 'Karachi', 'Islamabad / Rawalpindi', 'Faisalabad', 'Sialkot', 'Multan'],
    payoutMethods: ['Cash', 'JazzCash', 'Easypaisa', 'Bank Transfer', 'Wallet'],
    freeGifts: [
      { id: 'none', label: 'No gift (max cash payout)' },
      { id: 'jute-bag', label: 'Reusable Eco Jute Bag (Free)' },
      { id: 'plant-seed', label: 'Kitchen Herb Seed Kit (Free)' },
      { id: 'steel-bottle', label: 'Mini Eco Voucher Rs. 50 off next order' },
    ],
    rejectList: [
      'Thermocol / Styrofoam packaging',
      'Wet or rotting wood & tree waste',
      'Ceramics, broken tiles & pottery',
      'Construction debris, cement & rubble',
      'Medical, chemical & hazardous waste',
    ],
    platformFeeFlat: 100,
    platformFeeWaiveAbove: 2500,
    minFreePickupKg: 10,
    lastUpdatedAgo: 'Just now',
    blobConfigured: false,
    rates: [],
    categories: ['All'],
    selectedCategory: 'All',
    rateQuery: '',
    coupons: [],
    appliedCoupon: null,
    spareParts: [],
    selectedGrade: 'All',
    spareQuery: '',
    cart: [],
    bookingPhotoUrl: '',
    lastBooking: null,
    trackedPickups: null,
    trackedQuery: '',
    myPickups: [],
    analytics: null,
    token: localStorage.getItem('puranakart_token') || '',
    user: null,
    pendingSignupEmail: '',
    pickerOrders: [],
    adminTab: 'pickups',
    adminStats: null,
    adminPickups: [],
    adminPickers: [],
    adminRfqs: [],
    adminDisputes: [],
    adminAuditLogs: [],
    adminCoupons: [],
  };

  const root = document.getElementById('app-root');
  const toastBox = document.getElementById('toast-box');
  let toastTimer = null;
  let pollTimer = null;
  let animCleanups = [];

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    toastBox.textContent = msg;
    toastBox.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastBox.classList.add('hidden'), 3400);
  }

  function formatMoney(num) {
    return `${state.currency} ${Math.round(Number(num || 0)).toLocaleString()}`;
  }

  function cleanupAnimations() {
    while (animCleanups.length) {
      const fn = animCleanups.pop();
      try { fn(); } catch {}
    }
  }

  async function api(url, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.body && typeof options.body !== 'string') {
      options.body = JSON.stringify(options.body);
    }
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (state.token && !options.noAuth) {
      headers.Authorization = `Bearer ${state.token}`;
    }
    const res = await fetch(url, { ...options, headers });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Request failed');
    }
    return data;
  }

  function saveAuth(token, user) {
    state.token = token || '';
    state.user = user || null;
    if (token) localStorage.setItem('puranakart_token', token);
    else localStorage.removeItem('puranakart_token');
    updateAuthHeader();
  }

  function updateAuthHeader() {
    const slot = document.getElementById('authHeaderSlot');
    const mobSlot = document.getElementById('mobileAuthMenuSlot');
    if (state.user) {
      const first = escapeHtml(String(state.user.name || 'User').split(' ')[0]);
      const walletTxt = state.user.walletBalance ? ` · ${formatMoney(state.user.walletBalance)}` : '';
      if (slot) {
        slot.innerHTML = `
          <button type="button" id="header-user-btn" class="hk-pill hk-pill-sm is-active" title="${escapeHtml(state.user.email)}">
            <span>${first} (${escapeHtml(state.user.role)})${walletTxt}</span>
          </button>
          <button type="button" id="header-logout-btn" class="hk-pill hk-pill-sm">
            <span>Log out</span>
          </button>
        `;
        document.getElementById('header-user-btn').addEventListener('click', () => {
          if (state.user.role === 'admin') navigate('admin');
          else if (state.user.role === 'picker') navigate('picker');
          else navigate('track');
        });
        document.getElementById('header-logout-btn').addEventListener('click', () => {
          saveAuth('', null);
          showToast('Logged out successfully.');
          render();
        });
      }
      if (mobSlot) {
        mobSlot.innerHTML = `
          <div class="hk-menu-divider"></div>
          <button type="button" class="hk-menu-item" id="mob-logout-btn"><span>Log out (${first})</span></button>
        `;
        document.getElementById('mob-logout-btn').addEventListener('click', () => {
          closeMoreMenu();
          saveAuth('', null);
          showToast('Logged out successfully.');
          render();
        });
      }
    } else {
      if (slot) {
        slot.innerHTML = `
          <button type="button" id="header-signin-btn" class="hk-pill hk-pill-sm">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
            <span>Sign in</span>
          </button>
          <button type="button" id="header-signup-btn" class="hk-pill hk-pill-sm">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/></svg>
            <span>Create Account</span>
          </button>
        `;
        document.getElementById('header-signin-btn').addEventListener('click', () => openAuthModal('login'));
        document.getElementById('header-signup-btn').addEventListener('click', () => openAuthModal('signup'));
      }
      if (mobSlot) {
        mobSlot.innerHTML = '';
      }
    }
  }

  function updateCartBadge() {
    const el = document.getElementById('cart-count-badge');
    if (el) el.textContent = String(state.cart.length);
  }

  function addToCart(rateItem, qty = 5) {
    const existing = state.cart.find((c) => c.rateId === rateItem.id);
    if (existing) {
      existing.estQty += rateItem.unit === 'unit' ? 1 : qty;
    } else {
      state.cart.push({
        rateId: rateItem.id,
        name: rateItem.name,
        unit: rateItem.unit,
        unitRate: rateItem.effectiveRate || rateItem.currentRate,
        estQty: rateItem.unit === 'unit' ? 1 : qty,
        spareBonusMax: rateItem.spareBonusMax || 0,
      });
    }
    updateCartBadge();
    showToast(`Added "${rateItem.name}" to your pickup bag.`);
  }

  function getCartTotals() {
    const gross = state.cart.reduce((s, c) => s + Math.round(c.estQty * c.unitRate), 0);
    const totalKg = state.cart.reduce((s, c) => (c.unit === 'kg' ? s + Number(c.estQty) : s), 0);
    const fee = gross <= 0 ? 0 : gross >= state.platformFeeWaiveAbove ? 0 : state.platformFeeFlat;
    const couponBonus = state.appliedCoupon ? Number(state.appliedCoupon.bonusAmount || 0) : 0;
    const netEstimate = Math.max(0, gross + couponBonus - fee);
    return { gross, totalKg, fee, couponBonus, netEstimate };
  }

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function uploadPhotoFile(file, folder = 'scale-photos') {
    if (!state.token) throw new Error('Please sign in first to upload photos.');
    const dataUrl = await fileToDataUrl(file);
    const res = await api('/api/uploads/photo', {
      method: 'POST',
      body: { dataUrl, folder, fileName: file.name || 'photo' },
    });
    return res.url;
  }

  async function loadHealthAndSession() {
    try {
      const h = await api('/api/health', { noAuth: true });
      state.platformFeeFlat = h.platformFeeFlat ?? 100;
      state.platformFeeWaiveAbove = h.platformFeeWaiveAbove ?? 2500;
      state.minFreePickupKg = h.minFreePickupKg ?? 10;
      state.serviceCities = h.serviceCities || state.serviceCities;
      state.payoutMethods = h.payoutMethods || state.payoutMethods;
      state.freeGifts = h.freeGifts || state.freeGifts;
      state.rejectList = h.rejectList || state.rejectList;
      state.blobConfigured = Boolean(h.blobConfigured);
    } catch {}

    if (state.token) {
      try {
        const me = await api('/api/auth/me');
        state.user = me.user;
      } catch {
        saveAuth('', null);
      }
    }
    updateAuthHeader();
  }

  async function loadRates() {
    const params = new URLSearchParams({
      city: state.city,
      category: state.selectedCategory,
      q: state.rateQuery,
    });
    const data = await api(`/api/rates?${params.toString()}`);
    state.rates = data.items;
    state.categories = data.categories;
    state.zones = data.zones;
    state.lastUpdatedAgo = data.lastUpdatedAgo || 'Just now';
  }

  async function loadSpareParts() {
    const params = new URLSearchParams({
      grade: state.selectedGrade,
      q: state.spareQuery,
    });
    const data = await api(`/api/spare-parts?${params.toString()}`);
    state.spareParts = data.items;
  }

  async function loadAnalytics() {
    try {
      const data = await api('/api/analytics');
      state.analytics = data.stats;
    } catch {}
  }

  async function loadCoupons() {
    try {
      const data = await api('/api/coupons');
      state.coupons = data.items || [];
    } catch {
      state.coupons = [];
    }
  }

  function setActiveNav(view) {
    document.querySelectorAll('.hk-nav .hk-pill').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.nav === view);
    });
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function startTrackPolling() {
    stopPolling();
    if (state.view !== 'track' || !state.trackedQuery) return;
    pollTimer = setInterval(async () => {
      try {
        const res = await api(`/api/pickups?${state.trackedQuery}`);
        state.trackedPickups = res.items;
        if (state.view === 'track') render();
      } catch {}
    }, 6000);
  }

  // "..." Menu Controls
  const moreMenuBtn = document.getElementById('moreMenuBtn');
  const moreMenuPopover = document.getElementById('moreMenuPopover');

  function closeMoreMenu() {
    if (!moreMenuPopover || !moreMenuBtn) return;
    moreMenuPopover.classList.add('hidden');
    moreMenuBtn.setAttribute('aria-expanded', 'false');
  }

  if (moreMenuBtn && moreMenuPopover) {
    moreMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = moreMenuPopover.classList.contains('hidden');
      moreMenuPopover.classList.toggle('hidden', !willOpen);
      moreMenuBtn.setAttribute('aria-expanded', String(willOpen));
    });
    document.addEventListener('click', (e) => {
      if (!moreMenuPopover.classList.contains('hidden') && !e.target.closest('#moreMenuWrap')) {
        closeMoreMenu();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !moreMenuPopover.classList.contains('hidden')) {
        closeMoreMenu();
      }
    });
  }

  // Auth Modal
  function openAuthModal(tab = 'login') {
    document.getElementById('auth-modal').classList.remove('hidden');
    switchAuthTab(tab);
  }

  function closeAuthModal() {
    document.getElementById('auth-modal').classList.add('hidden');
  }

  function switchAuthTab(tab) {
    document.querySelectorAll('.hk-auth-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.authTab === tab);
    });
    document.getElementById('login-form').classList.toggle('hidden', tab !== 'login');
    document.getElementById('signup-form').classList.toggle('hidden', tab !== 'signup');
    document.getElementById('verify-email-form').classList.toggle('hidden', tab !== 'verify');
    document.getElementById('auth-tabs').classList.toggle('hidden', tab === 'verify');
    document.getElementById('auth-modal-title').textContent =
      tab === 'login' ? 'Sign in with Email' : tab === 'signup' ? 'Create Verified Account' : 'Verify Your Email';
  }

  const ITEM_PHOTO_MAP = {
    newspaper: '/assets/items/newspaper.jpg',
    books: '/assets/items/books.jpg',
    boxes: '/assets/items/boxes.jpg',
    clothes: '/assets/items/clothes.jpg',
    tools: '/assets/items/power-tool.jpg',
    'power-tool': '/assets/items/power-tool.jpg',
    gym: '/assets/items/power-tool.jpg',
    cpu: '/assets/items/electronics.jpg',
    laptop: '/assets/items/electronics.jpg',
    metal: '/assets/items/metal.jpg',
  };

  const CITY_CARDS = [
    { name: 'Lahore', label: 'Central Sorting Hub', img: '/assets/cities/lahore.jpg' },
    { name: 'Karachi', label: 'SITE Industrial Hub', img: '/assets/cities/karachi.jpg' },
    { name: 'Islamabad / Rawalpindi', display: 'Islamabad', label: 'I-9 Industrial Area', img: '/assets/cities/islamabad.jpg' },
    { name: 'Multan', label: 'Doorstep Pickup Zone', img: '/assets/cities/multan.jpg' },
  ];

  const STEP_DETAILS = [
    {
      num: '01',
      title: 'Book & Lock PKR Rate',
      desc: 'Select your scrap items, choose a 2-hour doorstep slot, and lock today’s live PKR rate automatically.',
      badge: 'Rate Protection Active',
      detail: 'If live market rates rise on your pickup day, you automatically receive the higher rate.',
    },
    {
      num: '02',
      title: 'OTP Verify & Digital Weigh',
      desc: 'Share your 4-digit OTP with our Scrap Hero and watch every kg weighed live on a calibrated scale.',
      badge: '100% Scale Verified',
      detail: 'Scale photos upload securely via Vercel Blob and require your confirmation before invoicing.',
    },
    {
      num: '03',
      title: 'Instant Payout & PDF Receipt',
      desc: 'Get paid on the spot via Cash, JazzCash, Easypaisa, Bank, or Wallet with a full-split printable invoice.',
      badge: 'Zero Hidden Deductions',
      detail: 'Track every transaction reference (UTR), bonus coupon, and spare-part payout inside your receipt.',
    },
  ];

  function renderLoadingState(label = 'Loading live data from Neon Postgres...') {
    root.innerHTML = `
      <section class="hk-section">
        <div class="container">
          <div class="hk-loader-wrap">
            <div class="hk-spinner" aria-hidden="true"></div>
            <span>${escapeHtml(label)}</span>
          </div>
        </div>
      </section>
    `;
  }

  async function navigate(view) {
    stopPolling();
    cleanupAnimations();
    closeMoreMenu();
    state.view = view;
    window.location.hash = `#${view}`;
    setActiveNav(view);

    // Show crisp loader immediately so page never flashes blank white
    if (
      (view === 'home' && state.rates.length === 0) ||
      (view === 'rates' && state.rates.length === 0) ||
      (view === 'factories' && state.spareParts.length === 0) ||
      view === 'picker' ||
      view === 'admin'
    ) {
      renderLoadingState();
    }

    try {
      if (view === 'home') {
        await Promise.all([loadRates(), loadSpareParts(), loadAnalytics()]);
      } else if (view === 'rates') {
        await loadRates();
      } else if (view === 'pickup') {
        await Promise.all([loadRates(), loadCoupons()]);
      } else if (view === 'factories') {
        await loadSpareParts();
      } else if (view === 'track') {
        if (state.user) {
          try {
            const mine = await api('/api/pickups?mine=true');
            state.myPickups = mine.items || [];
          } catch {
            state.myPickups = [];
          }
        }
        startTrackPolling();
      } else if (view === 'picker') {
        await loadPickerData();
      } else if (view === 'admin') {
        await loadAdminData();
      }
    } catch (err) {
      console.error('[Navigate Error]', view, err);
      showToast(err.message || 'Could not refresh live data.');
    }

    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ===== Reusable Cards =====
  function renderRateVisual(item) {
    const photoUrl = ITEM_PHOTO_MAP[item.iconKey];
    if (photoUrl) {
      return `<img src="${photoUrl}" alt="${escapeHtml(item.name)}" class="hk-rate-photo" loading="lazy" />`;
    }
    return window.ReValoraIcons.getItemIcon(item.iconKey);
  }

  function renderRateCard(item) {
    const rateDisplay = formatMoney(item.effectiveRate || item.currentRate);
    return `
      <article class="hk-rate-card">
        <div class="hk-rate-icon-box">
          ${item.badge ? `<span class="hk-rate-badge">${escapeHtml(item.badge)}</span>` : ''}
          ${renderRateVisual(item)}
        </div>
        <h3 class="hk-rate-title">${escapeHtml(item.name)}</h3>
        <p class="hk-rate-note">${escapeHtml(item.note || item.factoryOutput)}</p>
        <div class="hk-rate-meta">Min ${item.minQty || 1} ${escapeHtml(item.unit)} · ${escapeHtml(item.updatedAgo || 'Today')}</div>
        <div class="hk-rate-footer">
          <div class="hk-rate-price">
            <span class="hk-rate-old">${formatMoney(item.baseRate)}</span>
            <span class="hk-rate-current">${rateDisplay}/${escapeHtml(item.unit)}</span>
          </div>
          <button type="button" class="hk-pill hk-pill-sm" data-add-id="${escapeHtml(item.id)}">+ Add</button>
        </div>
      </article>
    `;
  }

  function renderSpareCard(sp) {
    const gradeClass = sp.grade === 'Grade A' ? 'hk-grade-a' : sp.grade === 'Grade B' ? 'hk-grade-b' : 'hk-grade-c';
    return `
      <article class="hk-spare-card">
        <div class="hk-spare-top">
          <span class="hk-grade-pill ${gradeClass}">${escapeHtml(sp.grade)}</span>
          <span class="hk-sku-pill">${escapeHtml(sp.sku)}</span>
        </div>
        <h3 class="hk-spare-title">${escapeHtml(sp.title)}</h3>
        <p class="hk-spare-spec">${escapeHtml(sp.testedSpec)}</p>
        <div class="hk-spare-meta">
          <div><strong>For:</strong> ${escapeHtml(sp.targetIndustry)}</div>
          <div><strong>Stock:</strong> ${sp.availableQty.toLocaleString()} ${escapeHtml(sp.unit)} (MOQ ${sp.minOrderQty})</div>
        </div>
        <div class="hk-spare-footer">
          <span class="hk-spare-price">${formatMoney(sp.pricePerUnit)}/${escapeHtml(sp.unit)}</span>
          <button type="button" class="hk-pill hk-pill-sm btn-open-rfq" data-part-id="${escapeHtml(sp.id)}">Request Quote</button>
        </div>
      </article>
    `;
  }

  function renderRejectBox() {
    return `
      <div class="hk-reject-box">
        <strong>Items we do not accept</strong>
        <div class="hk-reject-pills">
          ${state.rejectList.map((r) => `<span class="hk-reject-pill">✕ ${escapeHtml(r)}</span>`).join('')}
        </div>
      </div>
    `;
  }

  // ===== View 1: Home (Centered Hero + City Photos + Photo Rate Cards + Animated 3-Step Pipeline) =====
  function renderHome() {
    // Prefer items that have crisp studio photographs on the Home preview (all 7 unique photos + 1 electronics/metal)
    const homePreferredIds = ['rate-1', 'rate-2', 'rate-3', 'rate-4', 'rate-6', 'rate-7', 'rate-15', 'rate-5'];
    const popularRates = homePreferredIds
      .map((id) => state.rates.find((r) => r.id === id))
      .filter(Boolean);
    const previewRates = popularRates.length >= 6 ? popularRates : state.rates.slice(0, 8);
    const previewSpares = state.spareParts.slice(0, 4);
    const s = state.analytics || { totalRateItems: 24, sparePartSkus: 8, totalPickups: 3 };

    return `
      <!-- HERO SECTION (Clean Centered Headline & Subtext — No Portrait Image) -->
      <section class="hk-hero">
        <div class="container">
          <div class="hk-hero-center">
            <div class="hk-pill hk-pill-sm">
              <span class="hk-dot-pulse"></span>
              <span>Trusted across Pakistan · Digital Scale Verified</span>
            </div>

            <h1 class="hero-heading">
              Fair PKR scrap prices<br/>
              <span class="accent">at your doorstep!</span>
            </h1>

            <p class="hero-subtext">
              Calibrated digital-scale weighing, instant JazzCash &amp; Easypaisa payouts, and tested Grade A/B/C spare parts supplied directly to factories.
            </p>

            <div class="hero-cta-row">
              <button type="button" class="hk-btn-primary" data-nav="pickup">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><path d="m9 16 2 2 4-4"/></svg>
                <span>Schedule Pickup</span>
              </button>
              <button type="button" class="hk-pill" data-nav="rates">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                <span>View Scrap Rates</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- SECTION 2: LIVE ACROSS PAKISTAN (4 Real City Photographs) -->
      <section class="hk-featured-section">
        <div class="container hk-reveal">
          <span class="hk-pill">Live across Pakistan</span>
          <div class="pk-cities-grid">
            ${CITY_CARDS.map((c) => `
              <article class="pk-city-card" data-city-pick="${escapeHtml(c.name)}" title="View live PKR rates in ${escapeHtml(c.display || c.name)}">
                <img src="${c.img}" alt="${escapeHtml(c.display || c.name)}, Pakistan" loading="lazy" />
                <div class="pk-city-overlay">
                  <strong>${escapeHtml(c.display || c.name)}</strong>
                  <span>${escapeHtml(c.label)}</span>
                </div>
              </article>
            `).join('')}
          </div>
        </div>
      </section>

      <!-- SECTION 3: OUR PROMISE (3 Stat Cards) -->
      <section id="why-us" class="hk-section hk-section-muted">
        <div class="container hk-reveal">
          <div class="hk-section-head">
            <span class="hk-pill">Our Promise</span>
            <h2 class="hk-section-title">No more haggling with local kabadiwalas.</h2>
            <p class="hk-section-desc">Every pickup uses a calibrated digital scale, locked PKR rates, OTP doorstep verification, and a full-split printable invoice.</p>
          </div>

          <div class="hk-stats-grid">
            <div class="hk-stat-card">
              <div class="hk-stat-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
              </div>
              <div>
                <p class="hk-stat-val">${s.totalRateItems}<span>+</span></p>
                <p class="hk-stat-label">Live PKR scrap rate items</p>
              </div>
            </div>

            <div class="hk-stat-card">
              <div class="hk-stat-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
              </div>
              <div>
                <p class="hk-stat-val">100<span>%</span></p>
                <p class="hk-stat-label">Digital scale verified weights</p>
              </div>
            </div>

            <div class="hk-stat-card">
              <div class="hk-stat-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>
              </div>
              <div>
                <p class="hk-stat-val">${s.sparePartSkus}<span>+</span></p>
                <p class="hk-stat-label">Tested factory spare-part SKUs</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- SECTION 4: SCRAP RATES CARDS PREVIEW -->
      <section class="hk-section">
        <div class="container hk-reveal">
          <div class="hk-section-head-row">
            <div style="max-width:38rem">
              <span class="hk-pill">Live Scrap Rates</span>
              <h2 class="hk-section-title">Transparent PKR rates.</h2>
              <p class="hk-section-desc">Updated ${escapeHtml(state.lastUpdatedAgo)} · Free pickup above ${formatMoney(state.platformFeeWaiveAbove)} · Rate lock protects your payout.</p>
            </div>
            <button type="button" class="hk-pill" data-nav="rates">See all ${s.totalRateItems} items →</button>
          </div>

          <div class="hk-rates-grid">
            ${previewRates.map((r) => renderRateCard(r)).join('')}
          </div>
        </div>
      </section>

      <!-- SECTION 5: ANIMATED 3-STEP INTERACTIVE PROGRESS PIPELINE (Original Animation) -->
      <section id="how-it-works" class="pk-steps-band" aria-label="Sell scrap in 3 simple steps">
        <div class="container hk-reveal">
          <div class="pk-steps-head">
            <span class="hk-pill" style="background:rgba(255,255,255,0.08);border-color:rgba(255,255,255,0.18);color:#d1fae5">How It Works</span>
            <h2 class="pk-steps-title">SELL SCRAP &amp; EARN<br/><span>IN 3 SIMPLE STEPS</span></h2>
            <p class="pk-steps-sub">A transparent, digital-first pickup flow built for households, offices &amp; workshops across Pakistan.</p>
          </div>

          <div class="pk-steps-rail-wrap" id="pkStepsWrap">
            <div class="pk-steps-rail-bg" aria-hidden="true">
              <div class="pk-steps-rail-fill" id="pkStepsRailFill"></div>
            </div>

            <div class="pk-steps-grid">
              ${STEP_DETAILS.map((st, idx) => `
                <button type="button" class="pk-step-card ${idx === 0 ? 'is-active' : ''}" data-step-idx="${idx}">
                  <div class="pk-step-num">${st.num}</div>
                  <h3>${escapeHtml(st.title)}</h3>
                  <p>${escapeHtml(st.desc)}</p>
                  <span class="pk-step-bar" aria-hidden="true"></span>
                </button>
              `).join('')}
            </div>

            <div class="pk-steps-preview" id="pkStepsPreview">
              <div class="pk-steps-preview-copy" id="pkStepsPreviewCopy">
                <strong>${escapeHtml(STEP_DETAILS[0].badge)}</strong>
                <span>${escapeHtml(STEP_DETAILS[0].detail)}</span>
              </div>
              <button type="button" class="hk-btn-green" data-nav="pickup">Schedule Pickup →</button>
            </div>
          </div>
        </div>
      </section>

      <!-- SECTION 6: FACTORY SPARES (B2B) CARDS PREVIEW -->
      <section class="hk-section">
        <div class="container hk-reveal">
          <div class="hk-section-head-row">
            <div style="max-width:38rem">
              <span class="hk-pill">Factory Spares (B2B)</span>
              <h2 class="hk-section-title">Tested spare parts &amp; raw feedstock.</h2>
              <p class="hk-section-desc">Collected, dismantled, bench-tested &amp; supplied directly to Pakistani manufacturing industries.</p>
            </div>
            <button type="button" class="hk-pill" data-nav="factories">Browse all SKUs →</button>
          </div>

          <div class="hk-spares-grid">
            ${previewSpares.map((sp) => renderSpareCard(sp)).join('')}
          </div>
        </div>
      </section>

      <!-- SECTION 7: CLIENT TESTIMONIALS MARQUEE -->
      <section class="hk-section hk-section-muted">
        <div class="container hk-reveal">
          <div class="reviews-ref-panel">
            <span class="reviews-ref-watermark" aria-hidden="true">“</span>
            <div style="text-align:center;max-width:36rem;margin:0 auto 24px;position:relative;z-index:2">
              <span class="hk-pill">Our Testimonials</span>
              <p style="margin:12px 0 0;font-size:15px;color:var(--zinc-600)">Trusted by households, workshops &amp; factories across Pakistan.</p>
            </div>

            <div id="reviewsViewport" class="reviews-marquee-viewport">
              <div id="reviewsTrack" class="reviews-marquee-track">
                <article class="ref-review-card">
                  <div class="ref-review-avatar">T</div>
                  <strong style="font-size:14px">Tariq Mehmood</strong>
                  <span style="font-size:11px;color:var(--zinc-500)">Lahore</span>
                  <p class="ref-quote-box">“Digital scale weight matched exactly and JazzCash payment hit my phone before the rider left. Best akhbar rate in Johar Town.”</p>
                </article>
                <article class="ref-review-card">
                  <div class="ref-review-avatar">A</div>
                  <strong style="font-size:14px">Ayesha Siddiqui</strong>
                  <span style="font-size:11px;color:var(--zinc-500)">Karachi</span>
                  <p class="ref-quote-box">“Booked in 2 minutes, got a 4-digit OTP on screen, and received a clean printable invoice with zero hidden cuts.”</p>
                </article>
                <article class="ref-review-card">
                  <div class="ref-review-avatar">K</div>
                  <strong style="font-size:14px">Engr. Kamran Raza</strong>
                  <span style="font-size:11px;color:var(--zinc-500)">Faisalabad</span>
                  <p class="ref-quote-box">“We buy refurbished induction motors and cotton wiping rags monthly. Huge cost saving with verified QA specs.”</p>
                </article>
                <article class="ref-review-card">
                  <div class="ref-review-avatar">S</div>
                  <strong style="font-size:14px">Sanaullah Khan</strong>
                  <span style="font-size:11px;color:var(--zinc-500)">Lahore</span>
                  <p class="ref-quote-box">“Consistent moisture-checked OCC cardboard bales delivered on schedule. Finally an organized scrap partner.”</p>
                </article>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- SECTION 8: FAQ ACCORDION -->
      <section id="faqs" class="hk-section">
        <div class="container hk-reveal">
          <div class="hk-section-head">
            <span class="hk-pill">FAQ</span>
            <h2 class="hk-section-title">Frequently Asked Questions</h2>
            <p class="hk-section-desc">Everything you need to know about selling scrap or sourcing factory spare parts.</p>
          </div>

          <div class="faq-list">
            <div class="faq-item active">
              <button type="button" class="faq-button">
                <span>How does the Rate Lock Guarantee work?</span>
                <span class="faq-icon">+</span>
              </button>
              <div class="faq-content">
                Your PKR rate is locked when you book a pickup. If the live market rate goes up on your pickup day, you automatically receive the HIGHER rate — always in your favor.
              </div>
            </div>
            <div class="faq-item">
              <button type="button" class="faq-button">
                <span>How is weight verified at my doorstep?</span>
                <span class="faq-icon">+</span>
              </button>
              <div class="faq-content">
                Our Scrap Hero verifies your 4-digit OTP or QR token before weighing on a calibrated digital scale. You confirm every item's weight right on your phone before instant payout is triggered.
              </div>
            </div>
            <div class="faq-item">
              <button type="button" class="faq-button">
                <span>Which payout methods do you support in Pakistan?</span>
                <span class="faq-icon">+</span>
              </button>
              <div class="faq-content">
                We support instant Cash at doorstep, JazzCash, Easypaisa, Bank Transfer (IBAN), and puranaKart Wallet — with a full-split printable invoice and transaction reference.
              </div>
            </div>
            <div class="faq-item">
              <button type="button" class="faq-button">
                <span>Can factories buy tested spare parts in bulk?</span>
                <span class="faq-icon">+</span>
              </button>
              <div class="faq-content">
                Yes! Browse Grade A/B/C items in the Factory Spares tab and submit an RFQ. Our hub engineers supply tested motors, HVAC compressors, copper coils, wiping rags, and OCC bales.
              </div>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  // ===== View 2: Full Scrap Rates (Cards) =====
  function renderRatesView() {
    return `
      <section class="hk-section">
        <div class="container">
          <div class="hk-section-head-row">
            <div>
              <span class="hk-pill"><span class="hk-dot-pulse"></span><span>Updated ${escapeHtml(state.lastUpdatedAgo)}</span></span>
              <h2 class="hk-section-title">Scrap Rate Card (${escapeHtml(state.city)})</h2>
              <p class="hk-section-desc">Free pickup on orders ≥ ${formatMoney(state.platformFeeWaiveAbove)}. All prices in Pakistani Rupees (PKR).</p>
            </div>
            <button type="button" class="hk-btn-primary" data-nav="pickup">Schedule Pickup (${state.cart.length})</button>
          </div>

          <div class="hk-filter-row">
            <select id="rates-city-select" class="hk-select">
              ${state.zones.map((z) => `<option value="${escapeHtml(z)}" ${z === state.city ? 'selected' : ''}>${escapeHtml(z)}</option>`).join('')}
            </select>
            <input type="search" id="rates-search-input" class="hk-input" placeholder="Search akhbar, gatta, copper, loha, AC, laptop..." value="${escapeHtml(state.rateQuery)}" />
          </div>

          <div class="hk-cat-strip">
            ${state.categories.map((cat) => `<button type="button" class="hk-pill hk-pill-sm ${cat === state.selectedCategory ? 'is-active' : ''}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`).join('')}
          </div>

          <div class="hk-rates-grid">
            ${state.rates.length > 0 ? state.rates.map((r) => renderRateCard(r)).join('') : '<div class="hk-empty" style="grid-column:1/-1">No items match your filter.</div>'}
          </div>

          ${renderRejectBox()}
        </div>
      </section>
    `;
  }

  // ===== View 3: Schedule Pickup =====
  function renderPickupView() {
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const { gross, totalKg, fee, couponBonus, netEstimate } = getCartTotals();

    if (state.lastBooking) {
      const b = state.lastBooking;
      return `
        <section class="hk-section">
          <div class="container hk-narrow">
            <div class="hk-panel">
              <span class="hk-status-badge">Pickup Confirmed · Rate Locked</span>
              <h2 class="hk-section-title" style="font-size:26px">Order <code>${escapeHtml(b.orderNo)}</code></h2>
              <p class="hk-section-desc" style="font-size:14.5px">Share this OTP or QR token with your Scrap Hero at the doorstep before weighing begins.</p>
              <div class="hk-verify-card">
                <div>
                  <div style="font-size:11px;opacity:.85;margin-bottom:4px">Doorstep OTP</div>
                  <div class="hk-otp-big">${escapeHtml(b.otpCode)}</div>
                </div>
                <div>
                  <div style="font-size:11px;opacity:.85;margin-bottom:4px">QR Token</div>
                  <div class="hk-qr-badge">${escapeHtml(b.qrToken)}</div>
                </div>
              </div>
              <div class="hk-summary-box">
                <div class="hk-summary-row"><span>Estimated Gross Value</span><strong>${formatMoney(b.estimatedTotal)}</strong></div>
                <div class="hk-summary-row"><span>Upfront Platform Fee</span><strong>${b.platformFee > 0 ? '- ' + formatMoney(b.platformFee) : 'FREE'}</strong></div>
                ${b.couponDiscount > 0 ? `<div class="hk-summary-row"><span>Coupon Bonus (${escapeHtml(b.couponCode)})</span><strong style="color:var(--pk-green)">+ ${formatMoney(b.couponDiscount)}</strong></div>` : ''}
                <div class="hk-summary-row total"><span>Est. Net Payout (${escapeHtml(b.payoutMethod)})</span><span>${formatMoney(b.estimatedTotal + b.couponDiscount - b.platformFee)}</span></div>
              </div>
              <div class="hk-actions-row">
                <button type="button" class="hk-btn-primary" id="view-created-track-btn">Track This Pickup →</button>
                <button type="button" class="hk-btn-outline" id="book-another-btn">Book Another</button>
              </div>
            </div>
          </div>
        </section>
      `;
    }

    return `
      <section class="hk-section hk-section-muted">
        <div class="container">
          <div class="hk-section-head">
            <span class="hk-pill">Doorstep Collection</span>
            <h2 class="hk-section-title">Schedule a scrap pickup.</h2>
            <p class="hk-section-desc">Add items, lock live PKR rates, apply a promo code at checkout, and pick your 2-hour slot.</p>
          </div>

          <div class="hk-pickup-layout">
            <div class="hk-panel">
              <h3 style="font-size:17px;font-weight:700">1. Your Pickup Bag</h3>
              <p style="font-size:13px;color:var(--zinc-500);margin:4px 0 0">Rates are locked at booking and always adjusted upward if market rates rise.</p>

              ${
                state.cart.length === 0
                  ? `<div class="hk-empty" style="margin-top:16px">Your bag is empty. Quick-add below or <a href="#rates" data-nav="rates" style="color:var(--pk-green);font-weight:600">browse rate cards</a>.</div>`
                  : `<div class="hk-cart-list">
                      ${state.cart
                        .map(
                          (c, idx) => `
                        <div class="hk-cart-row">
                          <div>
                            <strong style="font-size:13.5px">${escapeHtml(c.name)}</strong>
                            <div style="font-size:12px;color:var(--zinc-500)">${formatMoney(c.unitRate)}/${escapeHtml(c.unit)}</div>
                          </div>
                          <div class="hk-cart-qty">
                            <input type="number" min="0.5" step="0.5" value="${c.estQty}" data-cart-idx="${idx}" class="cart-qty-input" />
                            <span style="font-size:12px;color:var(--zinc-600)">${escapeHtml(c.unit)}</span>
                            <button type="button" class="hk-icon-del" data-remove-idx="${idx}" aria-label="Remove">✕</button>
                          </div>
                        </div>`
                        )
                        .join('')}
                    </div>`
              }

              <div class="hk-field" style="margin-top:16px">
                <span>Quick Add Item</span>
                <select id="quick-add-select" class="hk-select">
                  <option value="">-- Select item to add --</option>
                  ${state.rates.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)} (${formatMoney(r.effectiveRate)}/${escapeHtml(r.unit)})</option>`).join('')}
                </select>
              </div>

              ${totalKg > 0 && totalKg < state.minFreePickupKg && gross < state.platformFeeWaiveAbove ? `
                <div class="hk-warn">Total weight ${totalKg.toFixed(1)} kg is below ${state.minFreePickupKg} kg free pickup threshold. Add more items or reach ${formatMoney(state.platformFeeWaiveAbove)} to waive the ${formatMoney(state.platformFeeFlat)} fee.</div>
              ` : ''}

              <div class="hk-field" style="margin-top:16px">
                <span>Promo Code (Optional: FIRST100, BULK10, CLEAN50)</span>
                <div style="display:flex;gap:8px">
                  <input type="text" id="coupon-code-input" class="hk-input" style="flex:1" placeholder="Enter coupon code" value="${escapeHtml(state.appliedCoupon ? state.appliedCoupon.code : '')}" />
                  <button type="button" class="hk-btn-outline" id="apply-coupon-btn">Apply</button>
                </div>
                ${state.appliedCoupon ? `<div style="font-size:12px;color:var(--pk-green);font-weight:600">✓ ${escapeHtml(state.appliedCoupon.code)} applied (+${formatMoney(state.appliedCoupon.bonusAmount)})</div>` : ''}
              </div>

              <div class="hk-summary-box">
                <div class="hk-summary-row"><span>Estimated Scrap Value</span><strong>${formatMoney(gross)}</strong></div>
                <div class="hk-summary-row"><span>Platform Fee (Free ≥ ${formatMoney(state.platformFeeWaiveAbove)})</span><strong>${fee > 0 ? '- ' + formatMoney(fee) : 'FREE'}</strong></div>
                ${couponBonus > 0 ? `<div class="hk-summary-row"><span>Coupon Bonus</span><strong style="color:var(--pk-green)">+ ${formatMoney(couponBonus)}</strong></div>` : ''}
                <div class="hk-summary-row total"><span>Estimated Net Payout</span><span>${formatMoney(netEstimate)}</span></div>
              </div>
            </div>

            <div class="hk-panel">
              <h3 style="font-size:17px;font-weight:700;margin-bottom:14px">2. Address, Slot &amp; Payout</h3>
              <form id="pickup-form" class="hk-form-stack">
                <div class="hk-form-row-2">
                  <label class="hk-field"><span>Your Name *</span><input type="text" id="pkp-name" class="hk-input" required value="${escapeHtml(state.user ? state.user.name : '')}" placeholder="Full name" /></label>
                  <label class="hk-field"><span>Mobile (+92) *</span><input type="tel" id="pkp-phone" class="hk-input" required value="${escapeHtml((state.user && state.user.phone) || '')}" placeholder="+92 300 1234567" /></label>
                </div>
                <div class="hk-form-row-2">
                  <label class="hk-field"><span>City *</span>
                    <select id="pkp-city" class="hk-select">
                      ${state.serviceCities.map((c) => `<option value="${escapeHtml(c)}" ${c === state.city ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                    </select>
                  </label>
                  <label class="hk-field"><span>Pickup Type *</span>
                    <select id="pkp-type" class="hk-select">
                      <option value="home">Home Doorstep</option>
                      <option value="society_gate">Society Gate / Plaza</option>
                      <option value="office">Office Clearance</option>
                      <option value="workshop">Workshop / Bulk</option>
                    </select>
                  </label>
                </div>
                <label class="hk-field"><span>Complete Address *</span><input type="text" id="pkp-address" class="hk-input" required placeholder="House/Plot, Street, Sector / Block" /></label>
                <div class="hk-form-row-2">
                  <label class="hk-field"><span>Landmark</span><input type="text" id="pkp-landmark" class="hk-input" placeholder="Near mosque / market" /></label>
                  <label class="hk-field"><span>Floor</span><input type="text" id="pkp-floor" class="hk-input" placeholder="Ground / 2nd Floor" /></label>
                </div>
                <div class="hk-form-row-2">
                  <label class="hk-field"><span>Pickup Date *</span><input type="date" id="pkp-date" class="hk-input" required value="${tomorrow}" /></label>
                  <label class="hk-field"><span>2-Hour Slot *</span>
                    <select id="pkp-slot" class="hk-select">
                      <option>09:00 AM - 11:00 AM</option>
                      <option selected>11:00 AM - 01:00 PM</option>
                      <option>02:00 PM - 04:00 PM</option>
                      <option>04:00 PM - 06:00 PM</option>
                    </select>
                  </label>
                </div>
                <div class="hk-form-row-2">
                  <label class="hk-field"><span>Instant Payout Method *</span>
                    <select id="pkp-payout" class="hk-select">
                      ${state.payoutMethods.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('')}
                    </select>
                  </label>
                  <label class="hk-field"><span>Account / Wallet No.</span><input type="text" id="pkp-account" class="hk-input" placeholder="JazzCash / IBAN / mobile" /></label>
                </div>
                <label class="hk-field"><span>Free Eco Gift</span>
                  <select id="pkp-gift" class="hk-select">
                    ${state.freeGifts.map((g) => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.label)}</option>`).join('')}
                  </select>
                </label>
                <label class="hk-checkbox">
                  <input type="checkbox" id="pkp-spares" />
                  <span>Include working tools / motors for extra spare-part bonus</span>
                </label>
                ${state.blobConfigured && state.user ? `
                  <label class="hk-field"><span>Optional Photo (Vercel Blob)</span>
                    <input type="file" id="pkp-photo-file" accept="image/*" />
                    ${state.bookingPhotoUrl ? `<img src="${escapeHtml(state.bookingPhotoUrl)}" class="hk-scale-thumb" alt="Uploaded" />` : ''}
                  </label>
                ` : ''}
                <label class="hk-field"><span>Instructions</span><textarea id="pkp-notes" class="hk-textarea" rows="2" placeholder="Gate note, AC deinstallation, parking..."></textarea></label>
                <button type="submit" class="hk-btn-primary btn-block">Confirm Pickup &amp; Lock Rates</button>
              </form>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  // ===== View 4: Factory Spares (B2B Cards) =====
  function renderFactoriesView() {
    return `
      <section class="hk-section">
        <div class="container">
          <div class="hk-section-head-row">
            <div>
              <span class="hk-pill">Circular B2B Supply</span>
              <h2 class="hk-section-title">Factory Spares &amp; Raw Feedstock</h2>
              <p class="hk-section-desc">Graded, bench-tested industrial components &amp; baled materials ready for dispatch across Pakistan.</p>
            </div>
            <button type="button" class="hk-btn-outline" data-nav="pickup">Sell Workshop Scrap →</button>
          </div>

          <div class="hk-filter-row">
            <select id="spare-grade-select" class="hk-select">
              ${['All', 'Grade A', 'Grade B', 'Grade C'].map((g) => `<option value="${g}" ${g === state.selectedGrade ? 'selected' : ''}>${g}</option>`).join('')}
            </select>
            <input type="search" id="spare-search-input" class="hk-input" placeholder="Search motors, compressors, copper, cardboard bales..." value="${escapeHtml(state.spareQuery)}" />
          </div>

          <div class="hk-spares-grid">
            ${state.spareParts.length > 0 ? state.spareParts.map((sp) => renderSpareCard(sp)).join('') : '<div class="hk-empty" style="grid-column:1/-1">No spare parts matched your search.</div>'}
          </div>
        </div>
      </section>
    `;
  }

  // ===== View 5: Track Pickup =====
  function renderPickupTrackerCard(p) {
    const steps = p.stepperSteps || [];
    const currentIdx = p.stepIndex ?? 0;
    const isCancelled = ['CANCELLED_BY_USER', 'REJECTED'].includes(p.status);
    const waText = encodeURIComponent(`Scheduled my digital-scale scrap pickup on puranaKart (${p.orderNo}) for ${p.slotDate}!`);

    return `
      <div class="hk-panel" style="margin-bottom:20px">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:12px">
          <div>
            <h3 style="font-size:18px;font-weight:700">${escapeHtml(p.orderNo)} — ${escapeHtml(p.sellerName)}</h3>
            <p style="margin:4px 0 0;font-size:13px;color:var(--zinc-500)">${escapeHtml(p.city)} · ${escapeHtml(p.slotDate)} (${escapeHtml(p.slotWindow)}) · ${escapeHtml(p.pickupType)}</p>
          </div>
          <span class="hk-status-badge">${escapeHtml(p.statusLabel || p.status)}</span>
        </div>

        ${!isCancelled && steps.length > 0 ? `
          <div class="hk-order-stepper">
            ${steps.map((st, idx) => `
              <div class="hk-step ${idx < currentIdx ? 'done' : idx === currentIdx ? 'current' : ''}">
                <div class="hk-step-dot">${idx < currentIdx ? '✓' : idx + 1}</div>
                <div class="hk-step-lbl">${escapeHtml(st.label)}</div>
              </div>`).join('')}
          </div>` : ''}

        ${!isCancelled && p.status !== 'COMPLETED' ? `
          <div class="hk-verify-card">
            <div>
              <div style="font-size:11px;opacity:.85;margin-bottom:4px">Show this OTP to your Scrap Hero on arrival</div>
              <div class="hk-otp-big">${escapeHtml(p.otpCode)}</div>
            </div>
            <div>
              <div style="font-size:11px;opacity:.85;margin-bottom:4px">QR Token</div>
              <div class="hk-qr-badge">${escapeHtml(p.qrToken)}</div>
            </div>
          </div>` : ''}

        ${p.picker ? `
          <div class="hk-summary-box" style="margin-top:0;margin-bottom:14px">
            <strong>Assigned Scrap Hero:</strong> ${escapeHtml(p.picker.name)} · ${escapeHtml(p.picker.phone)} · ${escapeHtml(p.picker.vehicleNo)} · ★ ${p.picker.rating}
          </div>` : ''}

        <div style="overflow-x:auto">
          <table class="hk-table">
            <thead><tr><th>Item</th><th>Est. Qty</th><th>Actual Weight</th><th>Rate (Locked)</th><th>Proof</th></tr></thead>
            <tbody>
              ${p.items.map((it) => `
                <tr>
                  <td>${escapeHtml(it.name)}</td>
                  <td>${it.declaredQty} ${escapeHtml(it.unit)}</td>
                  <td><strong>${it.actualQty !== null ? `${it.actualQty} ${escapeHtml(it.unit)}` : 'Pending'}</strong></td>
                  <td>${formatMoney(it.finalRate ?? it.rateSnapshot)}</td>
                  <td>${it.scalePhotoUrl ? `<a href="${escapeHtml(it.scalePhotoUrl)}" target="_blank"><img src="${escapeHtml(it.scalePhotoUrl)}" class="hk-scale-thumb" alt="Scale proof" /></a>` : '—'}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>

        ${p.status === 'WEIGHING' ? `
          <div class="hk-warn">
            <strong>Digital weights ready!</strong> Confirm below to generate your invoice and trigger instant payout.
            <div style="margin-top:10px">
              <button type="button" class="hk-btn-green btn-confirm-weight" data-pickup-id="${escapeHtml(p.id)}">Confirm Weight &amp; Get Paid</button>
            </div>
          </div>` : ''}

        ${p.invoice ? `
          <div class="hk-invoice-box">
            <strong style="font-size:14px;color:var(--pk-forest)">Full-Split Invoice (${escapeHtml(p.invoice.invoiceNo)})</strong>
            <div class="hk-summary-row" style="margin-top:8px"><span>Gross Scrap Value</span><strong>${formatMoney(p.invoice.grossAmount)}</strong></div>
            ${p.invoice.sparePartBonus > 0 ? `<div class="hk-summary-row"><span>Spare-Part Bonus</span><strong style="color:var(--pk-green)">+ ${formatMoney(p.invoice.sparePartBonus)}</strong></div>` : ''}
            ${p.invoice.couponDiscount > 0 ? `<div class="hk-summary-row"><span>Coupon Bonus</span><strong style="color:var(--pk-green)">+ ${formatMoney(p.invoice.couponDiscount)}</strong></div>` : ''}
            <div class="hk-summary-row"><span>Platform Fee</span><strong>${p.invoice.platformFee > 0 ? '- ' + formatMoney(p.invoice.platformFee) : 'FREE'}</strong></div>
            ${(p.invoice.deductions || []).map((d) => `<div class="hk-summary-row"><span>${escapeHtml(d.reason)}</span><strong style="color:#dc2626">- ${formatMoney(d.amount)}</strong></div>`).join('')}
            <div class="hk-summary-row total"><span>Net Paid (${escapeHtml(p.payoutMethod)})</span><span>${formatMoney(p.invoice.netPayout)}</span></div>
            ${p.payout ? `<div style="font-size:12px;color:var(--zinc-500);margin-top:6px">UTR / Ref: <code>${escapeHtml(p.payout.utr)}</code> · Status: <strong>${escapeHtml(p.payout.status)}</strong></div>` : ''}
            <div class="hk-actions-row">
              <a href="/api/invoices/${encodeURIComponent(p.orderNo)}/print" target="_blank" class="hk-btn-primary">Print / Save PDF Invoice</a>
              <a href="https://wa.me/?text=${waText}" target="_blank" class="hk-btn-outline">Share on WhatsApp</a>
            </div>
          </div>` : ''}

        <div class="hk-actions-row">
          ${p.canCancelFree ? `<button type="button" class="hk-btn-danger btn-cancel-pickup" data-pickup-id="${escapeHtml(p.id)}">Cancel Free</button>` : ''}
          ${p.canReschedule ? `<button type="button" class="hk-pill hk-pill-sm btn-reschedule-pickup" data-pickup-id="${escapeHtml(p.id)}">Reschedule (${2 - p.rescheduleCount} left)</button>` : ''}
          ${p.status === 'COMPLETED' && !p.review ? `<button type="button" class="hk-pill hk-pill-sm btn-review-pickup" data-pickup-id="${escapeHtml(p.id)}">★ Rate Scrap Hero</button>` : ''}
          ${p.review ? `<span class="hk-status-badge">Rated ${p.review.rating}/5 ★</span>` : ''}
          ${!['CANCELLED_BY_USER', 'DISPUTED'].includes(p.status) ? `<button type="button" class="hk-pill hk-pill-sm btn-dispute-pickup" data-pickup-id="${escapeHtml(p.id)}">Raise Dispute</button>` : ''}
        </div>

        ${p.events && p.events.length > 0 ? `
          <details style="margin-top:16px">
            <summary style="cursor:pointer;font-size:13px;font-weight:600;color:var(--zinc-700)">Order Timeline (${p.events.length} events)</summary>
            <div class="hk-timeline">
              ${p.events.map((e) => `
                <div class="hk-timeline-item">
                  <strong>${escapeHtml(e.toLabel)}</strong> <span style="color:var(--zinc-500)">(${escapeHtml(e.actorRole)})</span>
                  <div style="color:var(--zinc-600)">${escapeHtml(e.note || '')}</div>
                  <div style="font-size:11px;color:var(--zinc-400)">${new Date(e.createdAt).toLocaleString()}</div>
                </div>`).join('')}
            </div>
          </details>` : ''}
      </div>
    `;
  }

  function renderTrackView() {
    const list = state.trackedPickups !== null ? state.trackedPickups : state.myPickups;
    return `
      <section class="hk-section hk-section-muted">
        <div class="container">
          <div class="hk-section-head">
            <span class="hk-pill">Live Tracking</span>
            <h2 class="hk-section-title">Track your scrap pickup.</h2>
            <p class="hk-section-desc">Enter your booking code (sample: <code>PKP-1001</code>, <code>PKP-1002</code>, <code>PKP-1003</code>) or mobile number.</p>
          </div>

          <form id="track-form" class="hk-filter-row" style="max-width:720px;margin-bottom:28px">
            <input type="text" id="track-code-input" class="hk-input" placeholder="Booking code (e.g. PKP-1001)" />
            <input type="tel" id="track-phone-input" class="hk-input" placeholder="Or mobile (+923001234567)" />
            <button type="submit" class="hk-btn-primary">Track Pickup</button>
          </form>

          ${list && list.length > 0 ? list.map((p) => renderPickupTrackerCard(p)).join('') : `<div class="hk-empty">No pickups to show yet. Enter a code above or sign in to view your orders.</div>`}
        </div>
      </section>
    `;
  }

  // ===== View 6: Picker Portal =====
  async function loadPickerData() {
    if (!state.user || !['picker', 'admin'].includes(state.user.role)) {
      state.pickerOrders = [];
      return;
    }
    const res = await api('/api/picker/orders');
    state.pickerOrders = res.items || [];
  }

  function renderPickerView() {
    if (!state.user || !['picker', 'admin'].includes(state.user.role)) {
      return `
        <section class="hk-section hk-section-muted">
          <div class="container hk-narrow">
            <div class="hk-panel">
              <span class="hk-pill">Scrap Hero Portal</span>
              <h2 class="hk-section-title" style="font-size:26px">Picker Sign in Required</h2>
              <p class="hk-section-desc" style="font-size:14.5px;margin-bottom:20px">Sign in with your verified Picker account to manage assigned visits, verify customer OTP/QR, and submit live digital weights.</p>
              <button type="button" class="hk-btn-primary" id="picker-open-login">Sign in as Picker</button>
              <div class="hk-demo-hint">Demo Picker: <code>picker1@puranakart.pk</code> / <code>picker123</code></div>
            </div>
          </div>
        </section>
      `;
    }

    return `
      <section class="hk-section hk-section-muted">
        <div class="container">
          <div class="hk-section-head-row">
            <div>
              <span class="hk-pill">Scrap Hero Field Portal</span>
              <h2 class="hk-section-title">Assigned Pickups (${state.pickerOrders.length})</h2>
            </div>
            <button type="button" class="hk-btn-outline" id="picker-refresh-btn">↻ Refresh</button>
          </div>

          ${
            state.pickerOrders.length === 0
              ? '<div class="hk-empty">No active pickups assigned to you right now.</div>'
              : state.pickerOrders
                  .map(
                    (p) => `
                  <div class="hk-panel" style="margin-bottom:18px">
                    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px">
                      <div>
                        <h3 style="font-size:17px;font-weight:700">${escapeHtml(p.orderNo)} — ${escapeHtml(p.sellerName)}</h3>
                        <p style="font-size:13px;color:var(--zinc-500);margin:4px 0 0">${escapeHtml(p.phone)} · ${escapeHtml(p.address)}, ${escapeHtml(p.city)} ${p.floor ? `(${escapeHtml(p.floor)})` : ''}</p>
                        <p style="font-size:12px;color:var(--zinc-400);margin:2px 0 0">${escapeHtml(p.slotDate)} · ${escapeHtml(p.slotWindow)} · ${escapeHtml(p.payoutMethod)}</p>
                      </div>
                      <span class="hk-status-badge">${escapeHtml(p.statusLabel)}</span>
                    </div>

                    <div class="hk-actions-row">
                      ${['ASSIGNED', 'CREATED'].includes(p.status) ? `<button type="button" class="hk-btn-primary btn-pk-status" data-id="${escapeHtml(p.id)}" data-status="PICKER_ON_THE_WAY">Start Trip (On the Way)</button>` : ''}
                      ${p.status === 'PICKER_ON_THE_WAY' ? `<button type="button" class="hk-btn-primary btn-pk-status" data-id="${escapeHtml(p.id)}" data-status="ARRIVED">Mark Arrived</button>` : ''}
                    </div>

                    ${['ASSIGNED', 'PICKER_ON_THE_WAY', 'ARRIVED'].includes(p.status) ? `
                      <form class="form-pk-verify" data-id="${escapeHtml(p.id)}" style="display:flex;gap:8px;margin-top:14px">
                        <input type="text" name="otpOrQr" class="hk-input" style="flex:1" placeholder="Enter customer 4-digit OTP or QR token" required />
                        <button type="submit" class="hk-btn-green">Verify OTP/QR</button>
                      </form>` : ''}

                    ${['VERIFIED', 'WEIGHING', 'ARRIVED'].includes(p.status) ? `
                      <form class="form-pk-weigh" data-id="${escapeHtml(p.id)}" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--zinc-100)">
                        <strong style="font-size:13.5px">Live Digital Scale Entry</strong>
                        ${p.items.map((it) => `
                          <div class="hk-form-row-2" style="margin-top:10px;align-items:center">
                            <span style="font-size:13px">${escapeHtml(it.name)} (est ${it.declaredQty} ${escapeHtml(it.unit)})</span>
                            <div style="display:flex;gap:8px;align-items:center">
                              <input type="number" step="0.1" min="0.1" name="qty_${it.itemId}" class="hk-input" style="width:100px" value="${it.actualQty ?? it.declaredQty}" required />
                              ${state.blobConfigured ? `<input type="file" accept="image/*" name="photo_${it.itemId}" style="font-size:11px;max-width:150px" />` : ''}
                            </div>
                          </div>`).join('')}
                        <div class="hk-form-row-2" style="margin-top:12px">
                          <label class="hk-field"><span>Spare Bonus (Rs.)</span><input type="number" min="0" name="bonus" class="hk-input" value="${p.sparePartBonus || 0}" /></label>
                          <label class="hk-field"><span>Moisture Cut (Rs.)</span><input type="number" min="0" name="deduction" class="hk-input" value="0" /></label>
                        </div>
                        <button type="submit" class="hk-btn-primary" style="margin-top:12px">Submit Weights for Confirmation</button>
                      </form>` : ''}
                  </div>`
                  )
                  .join('')
          }
        </div>
      </section>
    `;
  }

  // ===== View 7: Admin Hub =====
  async function loadAdminData() {
    if (!state.user || state.user.role !== 'admin') return;
    const [statsRes, pkpRes, pickersRes, rfqRes, dispRes, auditRes, cpnRes] = await Promise.all([
      api('/api/admin/dashboard'),
      api('/api/pickups'),
      api('/api/admin/pickers'),
      api('/api/factory-rfqs'),
      api('/api/admin/disputes'),
      api('/api/admin/audit-logs'),
      api('/api/coupons'),
    ]);
    await loadRates();
    state.adminStats = statsRes.stats;
    state.adminPickups = pkpRes.items || [];
    state.adminPickers = pickersRes.items || [];
    state.adminRfqs = rfqRes.items || [];
    state.adminDisputes = dispRes.items || [];
    state.adminAuditLogs = auditRes.items || [];
    state.adminCoupons = cpnRes.items || [];
  }

  function renderAdminView() {
    if (!state.user || state.user.role !== 'admin') {
      return `
        <section class="hk-section hk-section-muted">
          <div class="container hk-narrow">
            <div class="hk-panel">
              <span class="hk-pill">Operations Control</span>
              <h2 class="hk-section-title" style="font-size:26px">Admin Sign in Required</h2>
              <p class="hk-section-desc" style="font-size:14.5px;margin-bottom:20px">Sign in with your admin email to assign pickers, publish PKR rates, resolve disputes &amp; manage B2B Factory RFQs.</p>
              <button type="button" class="hk-btn-primary" id="admin-open-login">Sign in as Admin</button>
              <div class="hk-demo-hint">Demo Admin: <code>admin@puranakart.pk</code> / <code>admin123</code></div>
            </div>
          </div>
        </section>
      `;
    }

    const s = state.adminStats || {};
    return `
      <section class="hk-section hk-section-muted">
        <div class="container">
          <div class="hk-section-head-row">
            <div>
              <span class="hk-pill">Admin Hub · Neon Postgres</span>
              <h2 class="hk-section-title">Operations Dashboard</h2>
            </div>
            <button type="button" class="hk-btn-outline" id="admin-refresh-btn">↻ Refresh</button>
          </div>

          <div class="hk-kpi-grid">
            <div class="hk-kpi-card"><span>Today's Orders</span><strong>${s.todayOrders ?? 0}</strong></div>
            <div class="hk-kpi-card"><span>Completion %</span><strong>${s.completionPct ?? 0}%</strong></div>
            <div class="hk-kpi-card"><span>SLA &gt;2h Alerts</span><strong style="color:${(s.slaOverdue || 0) > 0 ? '#dc2626' : 'var(--zinc-900)'}">${s.slaOverdue ?? 0}</strong></div>
            <div class="hk-kpi-card"><span>Total Paid (PKR)</span><strong>${formatMoney(s.totalPaidPkr)}</strong></div>
            <div class="hk-kpi-card"><span>KG Collected</span><strong>${Number(s.totalKgCollected || 0).toFixed(1)} kg</strong></div>
            <div class="hk-kpi-card"><span>Open Disputes</span><strong>${s.openDisputes ?? 0}</strong></div>
            <div class="hk-kpi-card"><span>Pending RFQs</span><strong>${s.pendingRfqs ?? 0}</strong></div>
            <div class="hk-kpi-card"><span>Online Pickers</span><strong>${s.onlinePickers ?? 0}</strong></div>
          </div>

          <div class="hk-cat-strip" style="margin-top:24px">
            ${['pickups', 'rfqs', 'rates', 'coupons', 'disputes', 'audit'].map((t) => `<button type="button" class="hk-pill hk-pill-sm ${state.adminTab === t ? 'is-active' : ''}" data-admin-tab="${t}">${t.toUpperCase()}</button>`).join('')}
          </div>

          <div class="hk-panel" style="overflow-x:auto">
            ${renderAdminTabContent()}
          </div>
        </div>
      </section>
    `;
  }

  function renderAdminTabContent() {
    if (state.adminTab === 'pickups') {
      return `
        <table class="hk-table">
          <thead><tr><th>Order</th><th>Seller</th><th>City &amp; Slot</th><th>Status</th><th>Assign Picker</th><th>Invoice</th></tr></thead>
          <tbody>
            ${state.adminPickups.map((p) => `
              <tr>
                <td><strong>${escapeHtml(p.orderNo)}</strong>${p.slaOverdue ? '<br/><span class="hk-sla-badge">SLA &gt; 2h</span>' : ''}</td>
                <td>${escapeHtml(p.sellerName)}<br/><span style="font-size:12px;color:var(--zinc-500)">${escapeHtml(p.phone)}</span></td>
                <td>${escapeHtml(p.city)}<br/><span style="font-size:12px;color:var(--zinc-500)">${escapeHtml(p.slotDate)}</span></td>
                <td><span class="hk-status-badge">${escapeHtml(p.statusLabel)}</span></td>
                <td>
                  <select class="hk-select admin-assign-select" data-pickup-id="${escapeHtml(p.id)}" style="height:34px;font-size:12px">
                    <option value="">-- Assign --</option>
                    ${state.adminPickers.map((pk) => `<option value="${escapeHtml(pk.id)}" ${p.assignedPickerId === pk.id ? 'selected' : ''}>${escapeHtml(pk.name)}</option>`).join('')}
                  </select>
                </td>
                <td>
                  ${p.invoice ? `<a href="/api/invoices/${encodeURIComponent(p.orderNo)}/print" target="_blank" style="color:var(--pk-green);font-weight:600">PDF (${formatMoney(p.invoice.netPayout)})</a>` : `<button type="button" class="hk-pill hk-pill-sm btn-admin-complete" data-id="${escapeHtml(p.id)}">Mark Paid</button>`}
                </td>
              </tr>`).join('')}
          </tbody>
        </table>`;
    }

    if (state.adminTab === 'rfqs') {
      return `
        <table class="hk-table">
          <thead><tr><th>RFQ</th><th>Company</th><th>Part</th><th>Qty</th><th>Status</th></tr></thead>
          <tbody>
            ${state.adminRfqs.map((r) => `
              <tr>
                <td><strong>${escapeHtml(r.rfqCode)}</strong></td>
                <td>${escapeHtml(r.companyName)}<br/><span style="font-size:12px;color:var(--zinc-500)">${escapeHtml(r.phone)}</span></td>
                <td>${escapeHtml(r.partTitle)}</td>
                <td>${r.requestedQty} ${escapeHtml(r.unit)}</td>
                <td>
                  <select class="hk-select admin-rfq-status" data-id="${escapeHtml(r.id)}" style="height:34px;font-size:12px">
                    ${['Under Review', 'Quoted', 'Approved & Dispatched', 'Rejected'].map((st) => `<option value="${st}" ${r.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                  </select>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>`;
    }

    if (state.adminTab === 'rates') {
      return `
        <table class="hk-table">
          <thead><tr><th>Item</th><th>Category</th><th>Unit</th><th>Live Rate (Rs.)</th><th>Updated</th><th>Action</th></tr></thead>
          <tbody>
            ${state.rates.map((r) => `
              <tr>
                <td><strong>${escapeHtml(r.name)}</strong></td>
                <td>${escapeHtml(r.category)}</td>
                <td>${escapeHtml(r.unit)}</td>
                <td><input type="number" min="1" value="${r.currentRate}" class="hk-input admin-rate-input" data-id="${escapeHtml(r.id)}" style="width:92px;height:34px" /></td>
                <td style="font-size:12px;color:var(--zinc-500)">${escapeHtml(r.updatedAgo || 'Today')}</td>
                <td><button type="button" class="hk-btn-primary btn-save-rate" data-id="${escapeHtml(r.id)}" style="min-height:32px;padding:4px 12px;font-size:12px">Publish</button></td>
              </tr>`).join('')}
          </tbody>
        </table>`;
    }

    if (state.adminTab === 'coupons') {
      return `
        <form id="admin-coupon-form" class="hk-filter-row" style="margin-bottom:18px">
          <input type="text" id="ac-code" class="hk-input" placeholder="CODE (e.g. EID200)" required style="max-width:160px" />
          <select id="ac-type" class="hk-select"><option value="flat">Flat (Rs.)</option><option value="percent">Percent (%)</option></select>
          <input type="number" id="ac-val" class="hk-input" placeholder="Value" min="1" required style="max-width:110px" />
          <input type="number" id="ac-min" class="hk-input" placeholder="Min order" min="0" value="500" style="max-width:120px" />
          <button type="submit" class="hk-btn-primary">Save Coupon</button>
        </form>
        <table class="hk-table">
          <thead><tr><th>Code</th><th>Type</th><th>Value</th><th>Min Order</th><th>Used</th></tr></thead>
          <tbody>
            ${state.adminCoupons.map((c) => `<tr><td><strong>${escapeHtml(c.code)}</strong></td><td>${escapeHtml(c.type)}</td><td>${c.value}</td><td>${formatMoney(c.min_order)}</td><td>${c.used_count || 0}</td></tr>`).join('')}
          </tbody>
        </table>`;
    }

    if (state.adminTab === 'disputes') {
      return state.adminDisputes.length === 0
        ? '<div class="hk-empty">No disputes raised yet.</div>'
        : `<table class="hk-table">
            <thead><tr><th>Order</th><th>Reason</th><th>Status</th><th>Resolve</th></tr></thead>
            <tbody>
              ${state.adminDisputes.map((d) => `
                <tr>
                  <td><strong>${escapeHtml(d.order_no)}</strong></td>
                  <td>${escapeHtml(d.reason)}</td>
                  <td><span class="hk-status-badge">${escapeHtml(d.status)}</span></td>
                  <td>${d.status === 'OPEN' ? `<button type="button" class="hk-btn-green btn-resolve-dispute" data-id="${d.id}" style="min-height:32px;padding:4px 12px;font-size:12px">Resolve + Rs. 50</button>` : escapeHtml(d.resolution)}</td>
                </tr>`).join('')}
            </tbody>
          </table>`;
    }

    return `
      <table class="hk-table">
        <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Entity</th></tr></thead>
        <tbody>
          ${state.adminAuditLogs.map((a) => `
            <tr>
              <td style="font-size:12px;color:var(--zinc-500)">${new Date(a.created_at).toLocaleString()}</td>
              <td>${escapeHtml(a.actor_email || 'system')}</td>
              <td><strong>${escapeHtml(a.action)}</strong></td>
              <td>${escapeHtml(a.entity_type)} #${escapeHtml(a.entity_id || '')}</td>
            </tr>`).join('')}
        </tbody>
      </table>`;
  }

  // ===== Home Keepr Animations (Marquees, 3D Ring, Scroll Reveal, FAQ) =====
  function initMarquee(viewportId, trackId, speedPx = 50) {
    const viewport = document.getElementById(viewportId);
    const track = document.getElementById(trackId);
    if (!viewport || !track) return;

    const originals = Array.from(track.children);
    const origCount = originals.length;
    if (!origCount) return;

    originals.forEach((item) => {
      const clone = item.cloneNode(true);
      clone.setAttribute('aria-hidden', 'true');
      track.appendChild(clone);
    });

    let loopWidth = 0;
    const measure = () => {
      const firstClone = track.children[origCount];
      if (firstClone && track.children[0]) {
        loopWidth = firstClone.offsetLeft - track.children[0].offsetLeft;
      }
    };
    measure();
    window.addEventListener('resize', measure);

    let offset = 0;
    let paused = false;
    let lastT = performance.now();
    let rafId = null;

    const onEnter = () => { paused = true; };
    const onLeave = () => { paused = false; lastT = performance.now(); };
    viewport.addEventListener('mouseenter', onEnter);
    viewport.addEventListener('mouseleave', onLeave);

    function step(now) {
      const dt = Math.min((now - lastT) / 1000, 0.1);
      lastT = now;
      if (!loopWidth) measure();
      if (!paused && loopWidth > 0) {
        offset = (offset + speedPx * dt) % loopWidth;
        track.style.transform = `translate3d(${(-offset).toFixed(2)}px, 0, 0)`;
      }
      rafId = requestAnimationFrame(step);
    }
    rafId = requestAnimationFrame(step);

    animCleanups.push(() => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', measure);
      viewport.removeEventListener('mouseenter', onEnter);
      viewport.removeEventListener('mouseleave', onLeave);
    });
  }

  function initStepsPipeline() {
    const wrap = document.getElementById('pkStepsWrap');
    const railFill = document.getElementById('pkStepsRailFill');
    const copyEl = document.getElementById('pkStepsPreviewCopy');
    if (!wrap || !railFill || !copyEl) return;

    const cards = Array.from(wrap.querySelectorAll('.pk-step-card'));
    let active = 0;
    let paused = false;

    const applyStep = (idx) => {
      active = idx;
      cards.forEach((c, i) => {
        c.classList.remove('is-active');
        if (i === active) {
          // Force animation restart for the glowing timer bar
          void c.offsetWidth;
          c.classList.add('is-active');
        }
      });
      const pct = active === 0 ? 0 : active === 1 ? 50 : 100;
      railFill.style.width = `${pct}%`;

      const detail = STEP_DETAILS[active];
      copyEl.innerHTML = `<strong>${escapeHtml(detail.badge)}</strong><span>${escapeHtml(detail.detail)}</span>`;
      copyEl.style.animation = 'none';
      void copyEl.offsetWidth;
      copyEl.style.animation = '';
    };

    cards.forEach((card, i) => {
      card.addEventListener('click', () => applyStep(i));
    });

    const onEnter = () => { paused = true; };
    const onLeave = () => { paused = false; };
    wrap.addEventListener('mouseenter', onEnter);
    wrap.addEventListener('mouseleave', onLeave);

    applyStep(0);
    const timer = setInterval(() => {
      if (!paused) applyStep((active + 1) % cards.length);
    }, 3400);

    animCleanups.push(() => {
      clearInterval(timer);
      wrap.removeEventListener('mouseenter', onEnter);
      wrap.removeEventListener('mouseleave', onLeave);
    });
  }

  function initScrollReveals() {
    const els = root.querySelectorAll('.hk-reveal');
    if (!els.length) return;
    if (!('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('is-visible');
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.08 }
    );
    els.forEach((el) => io.observe(el));
    animCleanups.push(() => io.disconnect());
  }

  function initHomeInteractions() {
    initMarquee('reviewsViewport', 'reviewsTrack', 40);
    initStepsPipeline();
    initScrollReveals();

    root.querySelectorAll('[data-city-pick]').forEach((card) => {
      card.addEventListener('click', () => {
        state.city = card.dataset.cityPick;
        navigate('rates');
      });
    });

    const faqItems = root.querySelectorAll('.faq-item');
    faqItems.forEach((item) => {
      const btn = item.querySelector('.faq-button');
      if (btn) {
        btn.addEventListener('click', () => {
          const isActive = item.classList.contains('active');
          faqItems.forEach((i) => i.classList.remove('active'));
          if (!isActive) item.classList.add('active');
        });
      }
    });
  }

  function render() {
    cleanupAnimations();
    if (state.view === 'home') root.innerHTML = renderHome();
    else if (state.view === 'rates') root.innerHTML = renderRatesView();
    else if (state.view === 'pickup') root.innerHTML = renderPickupView();
    else if (state.view === 'factories') root.innerHTML = renderFactoriesView();
    else if (state.view === 'track') root.innerHTML = renderTrackView();
    else if (state.view === 'picker') root.innerHTML = renderPickerView();
    else if (state.view === 'admin') root.innerHTML = renderAdminView();
    else root.innerHTML = renderHome();

    bindViewEvents();
    if (state.view === 'home') initHomeInteractions();
  }

  function bindViewEvents() {
    root.querySelectorAll('[data-nav]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        navigate(el.dataset.nav);
      });
    });

    root.querySelectorAll('[data-add-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = state.rates.find((r) => r.id === btn.dataset.addId);
        if (item) addToCart(item);
      });
    });

    // Rates filters
    const ratesCity = document.getElementById('rates-city-select');
    if (ratesCity) {
      ratesCity.addEventListener('change', async () => {
        state.city = ratesCity.value;
        await loadRates();
        render();
      });
    }
    const ratesSearch = document.getElementById('rates-search-input');
    if (ratesSearch) {
      ratesSearch.addEventListener('change', async () => {
        state.rateQuery = ratesSearch.value.trim();
        await loadRates();
        render();
      });
    }
    root.querySelectorAll('[data-cat]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        state.selectedCategory = btn.dataset.cat;
        await loadRates();
        render();
      });
    });

    // Pickup view
    root.querySelectorAll('.cart-qty-input').forEach((inp) => {
      inp.addEventListener('change', () => {
        const idx = Number(inp.dataset.cartIdx);
        state.cart[idx].estQty = Math.max(0.5, Number(inp.value) || 1);
        state.appliedCoupon = null;
        render();
      });
    });
    root.querySelectorAll('[data-remove-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.cart.splice(Number(btn.dataset.removeIdx), 1);
        state.appliedCoupon = null;
        updateCartBadge();
        render();
      });
    });
    const quickAdd = document.getElementById('quick-add-select');
    if (quickAdd) {
      quickAdd.addEventListener('change', () => {
        const item = state.rates.find((r) => r.id === quickAdd.value);
        if (item) {
          addToCart(item);
          render();
        }
      });
    }
    const applyCouponBtn = document.getElementById('apply-coupon-btn');
    if (applyCouponBtn) {
      applyCouponBtn.addEventListener('click', async () => {
        const code = document.getElementById('coupon-code-input').value.trim();
        const { gross } = getCartTotals();
        try {
          const res = await api('/api/coupons/validate', { method: 'POST', body: { code, grossAmount: gross } });
          state.appliedCoupon = res.coupon;
          showToast(`Coupon ${res.coupon.code} applied (+${formatMoney(res.coupon.bonusAmount)})!`);
          render();
        } catch (err) {
          state.appliedCoupon = null;
          showToast(err.message);
        }
      });
    }
    const pkpPhoto = document.getElementById('pkp-photo-file');
    if (pkpPhoto) {
      pkpPhoto.addEventListener('change', async () => {
        const file = pkpPhoto.files[0];
        if (!file) return;
        try {
          showToast('Uploading photo to Vercel Blob...');
          state.bookingPhotoUrl = await uploadPhotoFile(file, 'item-photos');
          showToast('Photo uploaded!');
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    }
    const pickupForm = document.getElementById('pickup-form');
    if (pickupForm) {
      pickupForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (state.cart.length === 0) {
          showToast('Please add at least one scrap item to your bag first.');
          return;
        }
        try {
          const res = await api('/api/pickups', {
            method: 'POST',
            body: {
              sellerName: document.getElementById('pkp-name').value.trim(),
              phone: document.getElementById('pkp-phone').value.trim(),
              city: document.getElementById('pkp-city').value,
              pickupType: document.getElementById('pkp-type').value,
              address: document.getElementById('pkp-address').value.trim(),
              landmark: document.getElementById('pkp-landmark').value.trim(),
              floor: document.getElementById('pkp-floor').value.trim(),
              slotDate: document.getElementById('pkp-date').value,
              slotWindow: document.getElementById('pkp-slot').value,
              payoutMethod: document.getElementById('pkp-payout').value,
              payoutAccount: document.getElementById('pkp-account').value.trim(),
              giftChoice: document.getElementById('pkp-gift').value,
              workingSparesIncluded: document.getElementById('pkp-spares').checked,
              couponCode: state.appliedCoupon ? state.appliedCoupon.code : null,
              notes: document.getElementById('pkp-notes').value.trim(),
              itemPhotoUrl: state.bookingPhotoUrl || null,
              items: state.cart.map((c) => ({ rateId: c.rateId, estQty: c.estQty })),
            },
          });
          state.lastBooking = res.pickup;
          state.cart = [];
          state.appliedCoupon = null;
          state.bookingPhotoUrl = '';
          updateCartBadge();
          showToast(`Pickup ${res.pickup.orderNo} confirmed!`);
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    }
    const viewCreatedBtn = document.getElementById('view-created-track-btn');
    if (viewCreatedBtn && state.lastBooking) {
      viewCreatedBtn.addEventListener('click', () => {
        state.trackedQuery = `code=${encodeURIComponent(state.lastBooking.orderNo)}`;
        state.trackedPickups = [state.lastBooking];
        state.lastBooking = null;
        navigate('track');
      });
    }
    const bookAnotherBtn = document.getElementById('book-another-btn');
    if (bookAnotherBtn) {
      bookAnotherBtn.addEventListener('click', () => {
        state.lastBooking = null;
        render();
      });
    }

    // Factories filters & RFQ
    const spGrade = document.getElementById('spare-grade-select');
    if (spGrade) {
      spGrade.addEventListener('change', async () => {
        state.selectedGrade = spGrade.value;
        await loadSpareParts();
        render();
      });
    }
    const spSearch = document.getElementById('spare-search-input');
    if (spSearch) {
      spSearch.addEventListener('change', async () => {
        state.spareQuery = spSearch.value.trim();
        await loadSpareParts();
        render();
      });
    }
    root.querySelectorAll('.btn-open-rfq').forEach((btn) => {
      btn.addEventListener('click', () => {
        const part = state.spareParts.find((p) => p.id === btn.dataset.partId);
        if (!part) return;
        document.getElementById('rfq-part-id').value = part.id;
        document.getElementById('rfq-part-banner').innerHTML = `<strong>${escapeHtml(part.title)}</strong><br/><span style="font-size:12px;color:var(--zinc-500)">${escapeHtml(part.grade)} · ${formatMoney(part.pricePerUnit)}/${escapeHtml(part.unit)}</span>`;
        document.getElementById('rfq-qty').value = part.minOrderQty;
        document.getElementById('rfq-target-price').value = part.pricePerUnit;
        document.getElementById('rfq-modal').classList.remove('hidden');
      });
    });

    // Track
    const trackForm = document.getElementById('track-form');
    if (trackForm) {
      trackForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const code = document.getElementById('track-code-input').value.trim();
        const phone = document.getElementById('track-phone-input').value.trim();
        if (!code && !phone) {
          showToast('Enter a booking code or phone number.');
          return;
        }
        const qs = code ? `code=${encodeURIComponent(code)}` : `phone=${encodeURIComponent(phone)}`;
        try {
          state.trackedQuery = qs;
          const res = await api(`/api/pickups?${qs}`);
          state.trackedPickups = res.items;
          startTrackPolling();
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    const refreshTracked = async (updated) => {
      if (state.trackedPickups) state.trackedPickups = state.trackedPickups.map((p) => (p.id === updated.id ? updated : p));
      if (state.myPickups) state.myPickups = state.myPickups.map((p) => (p.id === updated.id ? updated : p));
      if (state.token) {
        try {
          const me = await api('/api/auth/me');
          state.user = me.user;
          updateAuthHeader();
        } catch {}
      }
      render();
    };

    root.querySelectorAll('.btn-confirm-weight').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const res = await api(`/api/pickups/${btn.dataset.pickupId}/confirm-weight`, { method: 'POST', body: {} });
          showToast('Weights confirmed & instant payout issued!');
          await refreshTracked(res.pickup);
        } catch (err) {
          showToast(err.message);
        }
      });
    });
    root.querySelectorAll('.btn-cancel-pickup').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const reason = prompt('Reason for cancellation (optional):', 'Plans changed');
        if (reason === null) return;
        try {
          const res = await api(`/api/pickups/${btn.dataset.pickupId}/cancel`, { method: 'POST', body: { reason } });
          showToast('Pickup cancelled free of charge.');
          await refreshTracked(res.pickup);
        } catch (err) {
          showToast(err.message);
        }
      });
    });
    root.querySelectorAll('.btn-reschedule-pickup').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const newDate = prompt('New date (YYYY-MM-DD):', new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10));
        if (!newDate) return;
        try {
          const res = await api(`/api/pickups/${btn.dataset.pickupId}/reschedule`, { method: 'POST', body: { slotDate: newDate } });
          showToast(`Rescheduled to ${newDate}.`);
          await refreshTracked(res.pickup);
        } catch (err) {
          showToast(err.message);
        }
      });
    });
    root.querySelectorAll('.btn-review-pickup').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const rating = Number(prompt('Rate your Scrap Hero (1-5):', '5'));
        if (!rating) return;
        const comment = prompt('Short feedback (optional):', 'Accurate digital weighing!') || '';
        try {
          const res = await api(`/api/pickups/${btn.dataset.pickupId}/review`, { method: 'POST', body: { rating, comment } });
          showToast('Thank you for your rating!');
          await refreshTracked(res.pickup);
        } catch (err) {
          showToast(err.message);
        }
      });
    });
    root.querySelectorAll('.btn-dispute-pickup').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const reason = prompt('Describe the issue with weight, rate or visit:');
        if (!reason) return;
        try {
          const res = await api(`/api/pickups/${btn.dataset.pickupId}/dispute`, { method: 'POST', body: { reason } });
          showToast('Dispute logged — team will review shortly.');
          await refreshTracked(res.pickup);
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    // Picker
    const pkLogin = document.getElementById('picker-open-login');
    if (pkLogin) pkLogin.addEventListener('click', () => openAuthModal('login'));
    const pkRefresh = document.getElementById('picker-refresh-btn');
    if (pkRefresh) pkRefresh.addEventListener('click', async () => { await loadPickerData(); render(); });

    root.querySelectorAll('.btn-pk-status').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(`/api/picker/orders/${btn.dataset.id}/status`, { method: 'POST', body: { status: btn.dataset.status } });
          showToast(`Updated to ${btn.dataset.status}`);
          await loadPickerData();
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    });
    root.querySelectorAll('.form-pk-verify').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const val = form.querySelector('[name="otpOrQr"]').value.trim();
        const payload = val.toUpperCase().startsWith('PKQ-') ? { qrToken: val } : { otpCode: val };
        try {
          await api(`/api/picker/orders/${form.dataset.id}/verify`, { method: 'POST', body: payload });
          showToast('Doorstep OTP/QR verified!');
          await loadPickerData();
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    });
    root.querySelectorAll('.form-pk-weigh').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const order = state.pickerOrders.find((p) => p.id === form.dataset.id);
        if (!order) return;
        const weights = [];
        try {
          for (const it of order.items) {
            const qty = Number(form.querySelector(`[name="qty_${it.itemId}"]`).value);
            let scalePhotoUrl = null;
            const fileInp = form.querySelector(`[name="photo_${it.itemId}"]`);
            if (fileInp && fileInp.files && fileInp.files[0]) {
              showToast(`Uploading photo for ${it.name}...`);
              scalePhotoUrl = await uploadPhotoFile(fileInp.files[0], 'scale-photos');
            }
            weights.push({ itemId: it.itemId, actualQty: qty, scalePhotoUrl });
          }
          const bonus = Number(form.querySelector('[name="bonus"]').value || 0);
          const dedAmt = Number(form.querySelector('[name="deduction"]').value || 0);
          const deductions = dedAmt > 0 ? [{ reason: 'Moisture / contamination cut', amount: dedAmt }] : [];
          await api(`/api/picker/orders/${order.id}/weigh`, {
            method: 'POST',
            body: { weights, sparePartBonus: bonus, deductions },
          });
          showToast('Weights submitted for customer confirmation!');
          await loadPickerData();
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    // Admin
    const admLogin = document.getElementById('admin-open-login');
    if (admLogin) admLogin.addEventListener('click', () => openAuthModal('login'));
    const admRefresh = document.getElementById('admin-refresh-btn');
    if (admRefresh) admRefresh.addEventListener('click', async () => { await loadAdminData(); render(); });

    root.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.adminTab = btn.dataset.adminTab;
        render();
      });
    });
    root.querySelectorAll('.admin-assign-select').forEach((sel) => {
      sel.addEventListener('change', async () => {
        if (!sel.value) return;
        try {
          await api(`/api/admin/pickups/${sel.dataset.pickupId}/assign`, { method: 'POST', body: { pickerId: sel.value } });
          showToast('Scrap Hero assigned!');
          await loadAdminData();
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    });
    root.querySelectorAll('.btn-admin-complete').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(`/api/pickups/${btn.dataset.id}`, { method: 'PATCH', body: { status: 'COMPLETED' } });
          showToast('Marked completed & invoice issued!');
          await loadAdminData();
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    });
    root.querySelectorAll('.admin-rfq-status').forEach((sel) => {
      sel.addEventListener('change', async () => {
        try {
          await api(`/api/factory-rfqs/${sel.dataset.id}`, { method: 'PATCH', body: { status: sel.value } });
          showToast(`RFQ updated to ${sel.value}`);
          await loadAdminData();
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    });
    root.querySelectorAll('.btn-save-rate').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const inp = root.querySelector(`.admin-rate-input[data-id="${btn.dataset.id}"]`);
        try {
          await api(`/api/rates/${btn.dataset.id}`, { method: 'PATCH', body: { currentRate: Number(inp.value) } });
          showToast('New live PKR rate published!');
          await loadAdminData();
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    });
    const acForm = document.getElementById('admin-coupon-form');
    if (acForm) {
      acForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api('/api/admin/coupons', {
            method: 'POST',
            body: {
              code: document.getElementById('ac-code').value.trim(),
              type: document.getElementById('ac-type').value,
              value: Number(document.getElementById('ac-val').value),
              minOrder: Number(document.getElementById('ac-min').value || 0),
            },
          });
          showToast('Coupon saved!');
          await loadAdminData();
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    }
    root.querySelectorAll('.btn-resolve-dispute').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(`/api/admin/disputes/${btn.dataset.id}/resolve`, {
            method: 'POST',
            body: { resolution: 'Reviewed and credited goodwill adjustment.', walletCredit: 50 },
          });
          showToast('Dispute resolved & Rs. 50 credited!');
          await loadAdminData();
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    });
  }

  // ===== Global Listeners =====
  document.querySelectorAll('.hk-header [data-nav], .hk-footer [data-nav]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      navigate(el.dataset.nav);
    });
  });

  const faqLink = document.getElementById('menu-faq-link');
  if (faqLink) {
    faqLink.addEventListener('click', async () => {
      closeMoreMenu();
      if (state.view !== 'home') await navigate('home');
      const el = document.getElementById('faqs');
      if (el) el.scrollIntoView({ behavior: 'smooth' });
    });
  }

  // Auth modal wiring
  document.getElementById('auth-modal-close').addEventListener('click', closeAuthModal);
  document.querySelectorAll('.hk-auth-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchAuthTab(btn.dataset.authTab));
  });
  document.getElementById('verify-back-btn').addEventListener('click', () => switchAuthTab('signup'));

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/auth/login', {
        method: 'POST',
        body: {
          email: document.getElementById('login-email').value.trim(),
          password: document.getElementById('login-password').value,
        },
        noAuth: true,
      });
      saveAuth(res.token, res.user);
      closeAuthModal();
      showToast(`Welcome back, ${res.user.name}!`);
      if (res.user.role === 'picker') navigate('picker');
      else if (res.user.role === 'admin') navigate('admin');
      else render();
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('signup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('signup-email').value.trim();
    try {
      const res = await api('/api/auth/signup/request-code', {
        method: 'POST',
        body: {
          name: document.getElementById('signup-name').value.trim(),
          email,
          phone: document.getElementById('signup-phone').value.trim(),
          city: document.getElementById('signup-city').value,
          password: document.getElementById('signup-password').value,
        },
        noAuth: true,
      });
      state.pendingSignupEmail = email;
      const banner = document.getElementById('verify-email-banner');
      banner.innerHTML = res.demoVerificationCode
        ? `<strong>Verification Code (Demo Mode):</strong> <code style="font-size:16px">${escapeHtml(res.demoVerificationCode)}</code><br/><span style="font-size:11px">Add RESEND_API_KEY in Vercel for live email delivery.</span>`
        : `We sent a 6-digit code to <strong>${escapeHtml(email)}</strong>. Expires in 10 minutes.`;
      switchAuthTab('verify');
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('verify-email-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/auth/signup/verify', {
        method: 'POST',
        body: {
          email: state.pendingSignupEmail,
          code: document.getElementById('verify-code-input').value.trim(),
        },
        noAuth: true,
      });
      saveAuth(res.token, res.user);
      closeAuthModal();
      showToast('Email verified! Account created.');
      render();
    } catch (err) {
      showToast(err.message);
    }
  });

  // RFQ modal wiring
  document.getElementById('rfq-modal-close').addEventListener('click', () => document.getElementById('rfq-modal').classList.add('hidden'));
  document.getElementById('rfq-cancel-btn').addEventListener('click', () => document.getElementById('rfq-modal').classList.add('hidden'));
  document.getElementById('rfq-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/factory-rfqs', {
        method: 'POST',
        body: {
          partId: document.getElementById('rfq-part-id').value,
          companyName: document.getElementById('rfq-company').value.trim(),
          contactPerson: document.getElementById('rfq-contact').value.trim(),
          phone: document.getElementById('rfq-phone').value.trim(),
          email: document.getElementById('rfq-email').value.trim(),
          industryType: document.getElementById('rfq-industry').value.trim(),
          deliveryCity: document.getElementById('rfq-city').value,
          requestedQty: Number(document.getElementById('rfq-qty').value),
          targetPrice: Number(document.getElementById('rfq-target-price').value),
          notes: document.getElementById('rfq-notes').value.trim(),
        },
      });
      document.getElementById('rfq-modal').classList.add('hidden');
      showToast(`Factory RFQ ${res.rfq.rfqCode} submitted!`);
    } catch (err) {
      showToast(err.message);
    }
  });

  // Boot
  (async function init() {
    updateCartBadge();
    await loadHealthAndSession();
    const initialView = (window.location.hash || '#home').slice(1);
    const valid = ['home', 'rates', 'pickup', 'factories', 'track', 'picker', 'admin'];
    await navigate(valid.includes(initialView) ? initialView : 'home');
  })();
})();
