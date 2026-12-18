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
    appliedCoupon: null, // { code, bonusAmount, description }
    spareParts: [],
    spareCategories: ['All'],
    selectedGrade: 'All',
    selectedSpareCat: 'All',
    spareQuery: '',
    cart: [],
    bookingPhotoUrl: '',
    quickPhone: '',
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
    toastTimer = setTimeout(() => toastBox.classList.add('hidden'), 3600);
  }

  function formatMoney(num) {
    return `${state.currency} ${Math.round(Number(num || 0)).toLocaleString()}`;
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
    const btn = document.getElementById('header-auth-btn');
    if (!btn) return;
    if (state.user) {
      btn.classList.add('logged-in');
      const shortName = String(state.user.name || 'Account').split(' ')[0];
      const wallet = state.user.walletBalance ? ` • ${formatMoney(state.user.walletBalance)}` : '';
      btn.textContent = `${shortName} (${state.user.role})${wallet}`;
      btn.title = `${state.user.email} — Click to log out`;
    } else {
      btn.classList.remove('logged-in');
      btn.textContent = 'Login / Sign Up';
      btn.title = 'Log in or create verified email account';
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
    if (!state.token) {
      throw new Error('Please log in first to upload photos.');
    }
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
    } catch {
      // Ignore transient
    }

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

  async function loadCoupons() {
    try {
      const data = await api('/api/coupons');
      state.coupons = data.items || [];
    } catch {
      state.coupons = [];
    }
  }

  async function loadSpareParts() {
    const params = new URLSearchParams({
      grade: state.selectedGrade,
      category: state.selectedSpareCat,
      q: state.spareQuery,
    });
    const data = await api(`/api/spare-parts?${params.toString()}`);
    state.spareParts = data.items;
    state.spareCategories = data.categories;
  }

  async function loadAnalytics() {
    const data = await api('/api/analytics');
    state.analytics = data.stats;
  }

  function setActiveNav(view) {
    document.querySelectorAll('.nav-link').forEach((el) => {
      el.classList.toggle('active', el.dataset.nav === view);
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
      } catch {
        // silent poll
      }
    }, 6000);
  }

  async function navigate(view) {
    stopPolling();
    state.view = view;
    window.location.hash = `#${view}`;
    setActiveNav(view);
    document.getElementById('main-nav').classList.remove('open');

    if (view === 'home') {
      await Promise.all([loadRates(), loadAnalytics(), loadCoupons()]);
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

    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ===== Auth Modal Helpers =====
  function openAuthModal(tab = 'login') {
    const modal = document.getElementById('auth-modal');
    modal.classList.remove('hidden');
    switchAuthTab(tab);
  }

  function closeAuthModal() {
    document.getElementById('auth-modal').classList.add('hidden');
  }

  function switchAuthTab(tab) {
    document.querySelectorAll('.auth-tab').forEach((b) => {
      b.classList.toggle('active', b.dataset.authTab === tab);
    });
    document.getElementById('login-form').classList.toggle('hidden', tab !== 'login');
    document.getElementById('signup-form').classList.toggle('hidden', tab !== 'signup');
    document.getElementById('verify-email-form').classList.toggle('hidden', tab !== 'verify');
    document.getElementById('auth-tabs').classList.toggle('hidden', tab === 'verify');
    const title = document.getElementById('auth-modal-title');
    if (title) {
      title.textContent =
        tab === 'login' ? 'Log In with Email' : tab === 'signup' ? 'Create Verified Account' : 'Verify Your Email';
    }
  }

  // ===== Shared Cards =====
  function renderRateCard(item, showAddBtn = true) {
    const iconSvg = window.ReValoraIcons.getItemIcon(item.iconKey);
    const rateDisplay = formatMoney(item.effectiveRate || item.currentRate);
    return `
      <article class="rate-card">
        <div class="rate-card-top">
          ${item.badge ? `<span class="rate-badge">${escapeHtml(item.badge)}</span>` : '<span></span>'}
          ${item.spareBonusMax > 0 ? `<span class="bonus-chip">+${formatMoney(item.spareBonusMax)} spare bonus</span>` : ''}
        </div>
        <div class="rate-icon">${iconSvg}</div>
        <h4 class="rate-name">${escapeHtml(item.name)}</h4>
        <p class="rate-note">${escapeHtml(item.note || item.factoryOutput)}</p>
        <div class="rate-meta-line">Min qty: ${item.minQty || 1} ${escapeHtml(item.unit)} • Updated ${escapeHtml(item.updatedAgo || 'Today')}</div>
        ${item.rejectNote ? `<div class="rate-meta-line" style="color:#b91c1c">Note: ${escapeHtml(item.rejectNote)}</div>` : ''}
        <div class="rate-price-pill">
          <span class="old-price">${formatMoney(item.baseRate)}</span>
          <strong>${rateDisplay}/${escapeHtml(item.unit)}</strong>
        </div>
        ${
          showAddBtn
            ? `<button type="button" class="btn btn-outline btn-sm btn-add-rate" data-add-id="${escapeHtml(item.id)}">+ Add to Pickup</button>`
            : ''
        }
      </article>
    `;
  }

  function renderRejectStrip() {
    return `
      <div class="reject-strip">
        <strong>What we do NOT accept (Reject List):</strong>
        <div class="reject-pills">
          ${state.rejectList.map((r) => `<span class="reject-pill">✕ ${escapeHtml(r)}</span>`).join('')}
        </div>
      </div>
    `;
  }

  // ===== View 1: Home =====
  function renderHome() {
    const popular = state.rates.filter((r) => r.popular).slice(0, 6);
    const s = state.analytics || {
      totalPickups: 3,
      totalSellerPaid: 4059,
      sparePartSkus: 8,
      totalRateItems: 24,
    };

    return `
      <section class="hero-section">
        <div class="container hero-grid">
          <div class="hero-copy">
            <span class="eyebrow">
              <span class="freshness-chip"><span class="freshness-dot"></span>PKR Rates Updated ${escapeHtml(state.lastUpdatedAgo)}</span>
            </span>
            <h1>Sell Old Scrap at <span class="accent-teal">Fair PKR Rates</span> — We Supply <span class="accent-copper">Tested Factory Spares!</span></h1>
            <p class="hero-lead">
              Digital-scale doorstep pickup across Lahore, Karachi, Islamabad, Faisalabad, Sialkot &amp; Multan.
              Instant <strong>JazzCash, Easypaisa, Bank or Wallet</strong> payouts with full-split invoice receipts.
            </p>

            <form id="hero-quick-form" class="quick-phone-pill">
              <span class="country-code">+92</span>
              <input type="tel" id="hero-phone-input" placeholder="Enter WhatsApp / mobile number" value="${escapeHtml(state.quickPhone)}" required />
              <button type="submit" class="btn btn-primary">Schedule Pickup →</button>
            </form>

            ${state.coupons.length > 0 ? `
              <div class="promo-strip">
                ${state.coupons.map((c) => `<span class="promo-chip">🎁 Code ${escapeHtml(c.code)}: ${escapeHtml(c.description)}</span>`).join('')}
              </div>
            ` : ''}

            <div class="trust-row">
              <span><strong>4.9★</strong> Verified Scrap Heroes</span>
              <span><strong>${s.totalRateItems}+</strong> Live PKR Items</span>
              <span><strong>FREE</strong> Pickup above ${formatMoney(state.platformFeeWaiveAbove)}</span>
            </div>
          </div>

          <div class="hero-visual-card">
            <div class="scale-banner-top">
              <span class="badge-sand">100% Digital Scale Guarantee</span>
              <span class="badge-teal">Zero Hidden Cuts</span>
            </div>
            <div class="scale-svg-wrap">${window.ReValoraIcons.scaleIllustration}</div>
            <div class="circular-mini-flow">
              <div><strong>1. Book &amp; Lock Rate</strong><span>Snapshot guaranteed</span></div>
              <div><strong>2. OTP + Digital Weigh</strong><span>Confirm live on phone</span></div>
              <div><strong>3. Instant Payout</strong><span>Full-split PDF invoice</span></div>
            </div>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="container">
          <div class="section-head-row">
            <div>
              <span class="eyebrow">Today's Live Rate Card (${escapeHtml(state.city)})</span>
              <h2>Popular Scrap &amp; Reusable Items</h2>
            </div>
            <a href="#rates" data-nav="rates" class="link-teal">View all ${s.totalRateItems} rates →</a>
          </div>
          <div class="rate-grid">${popular.map((r) => renderRateCard(r)).join('')}</div>
          ${renderRejectStrip()}
        </div>
      </section>

      <section class="section section-alt">
        <div class="container dual-grid">
          <div class="segment-card">
            <span class="badge-teal">Households, Offices &amp; Workshops</span>
            <h3>Fair Payouts + Verified Invoice Split</h3>
            <p>Book a 2-hour doorstep slot, pick a free eco gift, apply promo codes like <strong>FIRST100</strong>, verify your picker with OTP/QR, and download a printable invoice receipt.</p>
            <button type="button" class="btn btn-primary" data-nav="pickup">Book Free Pickup →</button>
          </div>
          <div class="segment-card segment-card-dark">
            <span class="badge-sand">Factories &amp; Industries (B2B)</span>
            <h3>Tested Grade A/B/C Spare Parts</h3>
            <p>Source refurbished motors, HVAC compressors, copper winding coils, cotton wiping rags, and pressed OCC cardboard bales directly from our sorting hubs.</p>
            <button type="button" class="btn btn-copper" data-nav="factories">Browse Factory Spares (${s.sparePartSkus} SKUs) →</button>
          </div>
        </div>
      </section>
    `;
  }

  // ===== View 2: Rates =====
  function renderRatesView() {
    return `
      <section class="section">
        <div class="container">
          <div class="section-head-row">
            <div>
              <span class="eyebrow">Live Rate Discovery • Neon Postgres</span>
              <h2>Pakistan Scrap Rate Card (${escapeHtml(state.city)})</h2>
            </div>
            <span class="freshness-chip"><span class="freshness-dot"></span>Updated ${escapeHtml(state.lastUpdatedAgo)}</span>
          </div>

          <div class="filter-bar">
            <select id="rates-city-select">
              ${state.zones.map((z) => `<option value="${escapeHtml(z)}" ${z === state.city ? 'selected' : ''}>${escapeHtml(z)}</option>`).join('')}
            </select>
            <input type="search" id="rates-search-input" placeholder="Search akhbar, gatta, copper, loha, AC, laptop..." value="${escapeHtml(state.rateQuery)}" />
          </div>

          <div class="category-tabs">
            ${state.categories.map((cat) => `<button type="button" class="cat-tab ${cat === state.selectedCategory ? 'active' : ''}" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`).join('')}
          </div>

          <div class="rate-grid">
            ${state.rates.length > 0 ? state.rates.map((r) => renderRateCard(r)).join('') : '<p class="empty-msg">No items match your filter.</p>'}
          </div>
          ${renderRejectStrip()}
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
        <section class="section">
          <div class="container narrow-box">
            <div class="confirm-card">
              <span class="badge-teal">Pickup Confirmed &amp; Rate Locked!</span>
              <h2>Booking Code: <code>${escapeHtml(b.orderNo)}</code></h2>
              <p>Share this OTP / QR code with your Scrap Hero at the doorstep before weighing begins.</p>
              <div class="doorstep-verify-card">
                <div>
                  <div style="font-size:12px;opacity:.85">Doorstep Verification OTP</div>
                  <div class="otp-big">${escapeHtml(b.otpCode)}</div>
                </div>
                <div>
                  <div style="font-size:12px;opacity:.85">QR Token</div>
                  <div class="qr-badge">${escapeHtml(b.qrToken)}</div>
                </div>
              </div>
              <div class="fee-summary-box">
                <div class="fee-row"><span>Estimated Gross Value</span><strong>${formatMoney(b.estimatedTotal)}</strong></div>
                <div class="fee-row"><span>Upfront Platform Fee</span><strong>${b.platformFee > 0 ? '- ' + formatMoney(b.platformFee) : 'FREE'}</strong></div>
                ${b.couponDiscount > 0 ? `<div class="fee-row"><span>Coupon Bonus (${escapeHtml(b.couponCode)})</span><strong style="color:#158a24">+ ${formatMoney(b.couponDiscount)}</strong></div>` : ''}
                <div class="fee-row total"><span>Est. Net Payout (${escapeHtml(b.payoutMethod)})</span><span>${formatMoney(b.estimatedTotal + b.couponDiscount - b.platformFee)}</span></div>
              </div>
              <div class="picker-actions-row">
                <button type="button" class="btn btn-primary" id="view-created-track-btn">Track This Pickup →</button>
                <button type="button" class="btn btn-outline" id="book-another-btn">Book Another</button>
              </div>
            </div>
          </div>
        </section>
      `;
    }

    return `
      <section class="section">
        <div class="container pickup-layout">
          <div class="panel-card">
            <span class="eyebrow">Step 1 — Your Scrap Basket</span>
            <h2>Items for Doorstep Pickup</h2>
            <p class="muted">Rates are locked at booking. If market rate rises on pickup day, you get the HIGHER rate automatically!</p>

            ${
              state.cart.length === 0
                ? `<div class="empty-box">Your bag is empty. Add items from the rate list below or <a href="#rates" data-nav="rates" class="link-teal">browse full rates</a>.</div>`
                : `<div class="cart-list">
                    ${state.cart
                      .map(
                        (c, idx) => `
                        <div class="cart-row">
                          <div>
                            <strong>${escapeHtml(c.name)}</strong>
                            <div class="muted">${formatMoney(c.unitRate)}/${escapeHtml(c.unit)} (locked)</div>
                          </div>
                          <div class="cart-qty-wrap">
                            <input type="number" min="0.5" step="0.5" value="${c.estQty}" data-cart-idx="${idx}" class="cart-qty-input" />
                            <span>${escapeHtml(c.unit)}</span>
                            <button type="button" class="btn-icon-del" data-remove-idx="${idx}">✕</button>
                          </div>
                        </div>`
                      )
                      .join('')}
                  </div>`
            }

            <div class="quick-add-wrap" style="margin-top:14px">
              <label><span>Quick Add Item</span>
                <select id="quick-add-select">
                  <option value="">-- Select item to add --</option>
                  ${state.rates.map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)} (${formatMoney(r.effectiveRate)}/${escapeHtml(r.unit)})</option>`).join('')}
                </select>
              </label>
            </div>

            ${totalKg > 0 && totalKg < state.minFreePickupKg && gross < state.platformFeeWaiveAbove ? `
              <div class="warn-min-kg">⚠ Total weight is ${totalKg.toFixed(1)} kg (below ${state.minFreePickupKg} kg free pickup threshold). Add more items or total Rs. ${state.platformFeeWaiveAbove.toLocaleString()}+ to waive the Rs. ${state.platformFeeFlat} pickup fee!</div>
            ` : ''}

            <div style="margin-top:14px">
              <label><span>Have a Promo / Bonus Coupon?</span></label>
              <div class="coupon-row">
                <input type="text" id="coupon-code-input" placeholder="e.g. FIRST100, BULK10, CLEAN50" value="${escapeHtml(state.appliedCoupon ? state.appliedCoupon.code : '')}" />
                <button type="button" class="btn btn-outline btn-sm" id="apply-coupon-btn">Apply</button>
              </div>
              ${state.appliedCoupon ? `<div class="rate-meta-line" style="color:#158a24;font-weight:700">✓ Applied ${escapeHtml(state.appliedCoupon.code)}: +${formatMoney(state.appliedCoupon.bonusAmount)} extra bonus!</div>` : ''}
            </div>

            <div class="fee-summary-box">
              <div class="fee-row"><span>Estimated Scrap Value</span><strong>${formatMoney(gross)}</strong></div>
              <div class="fee-row"><span>Upfront Platform Fee (Free ≥ ${formatMoney(state.platformFeeWaiveAbove)})</span><strong>${fee > 0 ? '- ' + formatMoney(fee) : 'FREE'}</strong></div>
              ${couponBonus > 0 ? `<div class="fee-row"><span>Coupon Bonus</span><strong style="color:#158a24">+ ${formatMoney(couponBonus)}</strong></div>` : ''}
              <div class="fee-row total"><span>Estimated Net Payout</span><span>${formatMoney(netEstimate)}</span></div>
            </div>
          </div>

          <div class="panel-card">
            <span class="eyebrow">Step 2 — Address, Slot &amp; Payout</span>
            <h2>Schedule Pickup</h2>
            <form id="pickup-form" class="form-stack">
              <div class="form-row-2">
                <label><span>Your Name *</span><input type="text" id="pkp-name" required value="${escapeHtml(state.user ? state.user.name : '')}" placeholder="Full name" /></label>
                <label><span>Mobile (+92) *</span><input type="tel" id="pkp-phone" required value="${escapeHtml(state.quickPhone || (state.user && state.user.phone) || '')}" placeholder="+92 300 1234567" /></label>
              </div>
              <div class="form-row-2">
                <label><span>City *</span>
                  <select id="pkp-city">
                    ${state.serviceCities.map((c) => `<option value="${escapeHtml(c)}" ${c === state.city ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                  </select>
                </label>
                <label><span>Pickup Type *</span>
                  <select id="pkp-type">
                    <option value="home">Home Doorstep</option>
                    <option value="society_gate">Society Gate / Plaza</option>
                    <option value="office">Office Clearance</option>
                    <option value="workshop">Workshop / Bulk</option>
                  </select>
                </label>
              </div>
              <label><span>Complete Address *</span><input type="text" id="pkp-address" required placeholder="House/Plot, Street, Sector / Block" /></label>
              <div class="form-row-2">
                <label><span>Landmark</span><input type="text" id="pkp-landmark" placeholder="Near mosque / market" /></label>
                <label><span>Floor</span><input type="text" id="pkp-floor" placeholder="Ground / 2nd Floor" /></label>
              </div>
              <div class="form-row-2">
                <label><span>Pickup Date *</span><input type="date" id="pkp-date" required value="${tomorrow}" /></label>
                <label><span>2-Hour Slot *</span>
                  <select id="pkp-slot">
                    <option>09:00 AM - 11:00 AM</option>
                    <option selected>11:00 AM - 01:00 PM</option>
                    <option>02:00 PM - 04:00 PM</option>
                    <option>04:00 PM - 06:00 PM</option>
                  </select>
                </label>
              </div>
              <div class="form-row-2">
                <label><span>Instant Payout Method *</span>
                  <select id="pkp-payout">
                    ${state.payoutMethods.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('')}
                  </select>
                </label>
                <label><span>Account / Wallet No.</span><input type="text" id="pkp-account" placeholder="JazzCash / IBAN / mobile" /></label>
              </div>
              <label><span>Choose a Free Eco Gift</span>
                <select id="pkp-gift">
                  ${state.freeGifts.map((g) => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.label)}</option>`).join('')}
                </select>
              </label>
              <label class="checkbox-line">
                <input type="checkbox" id="pkp-spares" />
                <span>Include working tools / electronics / motors for <strong>extra spare-part bonus</strong></span>
              </label>
              ${state.blobConfigured && state.user ? `
                <label><span>Optional Photo of Scrap / Tools (Vercel Blob)</span>
                  <input type="file" id="pkp-photo-file" accept="image/*" />
                  ${state.bookingPhotoUrl ? `<img src="${escapeHtml(state.bookingPhotoUrl)}" class="scale-thumb" alt="Uploaded" style="margin-top:6px" />` : ''}
                </label>
              ` : ''}
              <label><span>Special Instructions</span><textarea id="pkp-notes" rows="2" placeholder="Gate code, heavy AC deinstallation, parking note..."></textarea></label>
              <button type="submit" class="btn btn-primary btn-block">Confirm Pickup &amp; Lock Rates</button>
            </form>
          </div>
        </div>
      </section>
    `;
  }

  // ===== View 4: Factory Spares (B2B) =====
  function renderFactoriesView() {
    return `
      <section class="section">
        <div class="container">
          <div class="section-head-row">
            <div>
              <span class="eyebrow">Circular B2B Industrial Supply</span>
              <h2>Tested Spare Parts &amp; Raw Feedstock for Factories</h2>
            </div>
            <button type="button" class="btn btn-outline btn-sm" data-nav="pickup">Sell Workshop Scrap →</button>
          </div>

          <div class="filter-bar">
            <select id="spare-grade-select">
              ${['All', 'Grade A', 'Grade B', 'Grade C'].map((g) => `<option value="${g}" ${g === state.selectedGrade ? 'selected' : ''}>${g}</option>`).join('')}
            </select>
            <input type="search" id="spare-search-input" placeholder="Search motors, compressor, copper, cardboard bales..." value="${escapeHtml(state.spareQuery)}" />
          </div>

          <div class="spare-grid">
            ${state.spareParts
              .map(
                (sp) => `
              <article class="spare-card">
                <div class="spare-head">
                  <span class="grade-badge grade-${sp.grade.slice(-1).toLowerCase()}">${escapeHtml(sp.grade)}</span>
                  <span class="sku-tag">${escapeHtml(sp.sku)}</span>
                </div>
                <h3>${escapeHtml(sp.title)}</h3>
                <p class="muted">${escapeHtml(sp.testedSpec)}</p>
                <div class="spare-meta">
                  <div><strong>Origin:</strong> ${escapeHtml(sp.sourceOrigin)}</div>
                  <div><strong>For:</strong> ${escapeHtml(sp.targetIndustry)}</div>
                  <div><strong>Stock:</strong> ${sp.availableQty.toLocaleString()} ${escapeHtml(sp.unit)} (MOQ: ${sp.minOrderQty})</div>
                </div>
                <div class="spare-footer">
                  <strong class="spare-price">${formatMoney(sp.pricePerUnit)} / ${escapeHtml(sp.unit)}</strong>
                  <button type="button" class="btn btn-copper btn-sm btn-open-rfq" data-part-id="${escapeHtml(sp.id)}">Request Quote</button>
                </div>
              </article>`
              )
              .join('')}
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
    const waText = encodeURIComponent(`Hey neighbours! I just scheduled a digital-scale scrap pickup on puranaKart (${p.orderNo}) for ${p.slotDate}. Join & earn extra!`);

    return `
      <div class="track-card" style="margin-bottom:20px">
        <div class="track-head">
          <div>
            <h3>${escapeHtml(p.orderNo)} — ${escapeHtml(p.sellerName)}</h3>
            <div class="muted">${escapeHtml(p.city)} • ${escapeHtml(p.slotDate)} (${escapeHtml(p.slotWindow)}) • ${escapeHtml(p.pickupType)}</div>
          </div>
          <span class="status-badge">${escapeHtml(p.statusLabel || p.status)}</span>
        </div>

        ${!isCancelled && steps.length > 0 ? `
          <div class="order-stepper">
            ${steps.map((st, idx) => `
              <div class="stepper-item ${idx < currentIdx ? 'done' : idx === currentIdx ? 'current' : ''}">
                <div class="stepper-dot">${idx < currentIdx ? '✓' : idx + 1}</div>
                <div class="stepper-label">${escapeHtml(st.label)}</div>
              </div>`).join('')}
          </div>` : ''}

        ${!isCancelled && p.status !== 'COMPLETED' ? `
          <div class="doorstep-verify-card">
            <div>
              <div style="font-size:12px;opacity:.85">Show this OTP to your Scrap Hero on arrival</div>
              <div class="otp-big">${escapeHtml(p.otpCode)}</div>
            </div>
            <div>
              <div style="font-size:12px;opacity:.85">QR Verification Token</div>
              <div class="qr-badge">${escapeHtml(p.qrToken)}</div>
            </div>
          </div>` : ''}

        ${p.picker ? `
          <div class="fee-summary-box" style="margin-bottom:12px">
            <strong>Assigned Scrap Hero:</strong> ${escapeHtml(p.picker.name)} • ${escapeHtml(p.picker.phone)} • ${escapeHtml(p.picker.vehicleNo)} • ★ ${p.picker.rating}
          </div>` : ''}

        <table class="data-table">
          <thead><tr><th>Item</th><th>Est. Qty</th><th>Actual Weight</th><th>Rate (Locked)</th><th>Proof</th></tr></thead>
          <tbody>
            ${p.items.map((it) => `
              <tr>
                <td>${escapeHtml(it.name)}</td>
                <td>${it.declaredQty} ${escapeHtml(it.unit)}</td>
                <td><strong>${it.actualQty !== null ? `${it.actualQty} ${escapeHtml(it.unit)}` : 'Pending'}</strong></td>
                <td>${formatMoney(it.finalRate ?? it.rateSnapshot)}</td>
                <td>${it.scalePhotoUrl ? `<a href="${escapeHtml(it.scalePhotoUrl)}" target="_blank"><img src="${escapeHtml(it.scalePhotoUrl)}" class="scale-thumb" alt="Scale proof" /></a>` : '—'}</td>
              </tr>`).join('')}
          </tbody>
        </table>

        ${p.status === 'WEIGHING' ? `
          <div class="verify-banner" style="margin-top:12px">
            <strong>Live Digital Weights Ready!</strong> Check the actual quantities and scale proof above, then confirm to receive your instant payout &amp; invoice.
            <div style="margin-top:8px">
              <button type="button" class="btn btn-primary btn-sm btn-confirm-weight" data-pickup-id="${escapeHtml(p.id)}">✓ Confirm Weight &amp; Get Paid Instantly</button>
            </div>
          </div>` : ''}

        ${p.invoice ? `
          <div class="invoice-split-card">
            <h4>Full-Split Invoice (${escapeHtml(p.invoice.invoiceNo)})</h4>
            <div class="fee-row"><span>Gross Scrap Value</span><strong>${formatMoney(p.invoice.grossAmount)}</strong></div>
            ${p.invoice.sparePartBonus > 0 ? `<div class="fee-row"><span>Spare-Part Bonus</span><strong style="color:#158a24">+ ${formatMoney(p.invoice.sparePartBonus)}</strong></div>` : ''}
            ${p.invoice.couponDiscount > 0 ? `<div class="fee-row"><span>Coupon Bonus</span><strong style="color:#158a24">+ ${formatMoney(p.invoice.couponDiscount)}</strong></div>` : ''}
            <div class="fee-row"><span>Platform Fee (Upfront)</span><strong>${p.invoice.platformFee > 0 ? '- ' + formatMoney(p.invoice.platformFee) : 'FREE'}</strong></div>
            ${(p.invoice.deductions || []).map((d) => `<div class="fee-row"><span>${escapeHtml(d.reason)}</span><strong style="color:#b91c1c">- ${formatMoney(d.amount)}</strong></div>`).join('')}
            <div class="fee-row total"><span>Net Paid (${escapeHtml(p.payoutMethod)})</span><span>${formatMoney(p.invoice.netPayout)}</span></div>
            ${p.payout ? `<div class="rate-meta-line">UTR / Ref: <code>${escapeHtml(p.payout.utr)}</code> • Status: <strong>${escapeHtml(p.payout.status)}</strong></div>` : ''}
            <div class="picker-actions-row">
              <a href="/api/invoices/${encodeURIComponent(p.orderNo)}/print" target="_blank" class="btn btn-primary btn-sm">🖨 Print / Save PDF Invoice</a>
              <a href="https://wa.me/?text=${waText}" target="_blank" class="btn btn-outline btn-sm">↗ Invite Neighbours (WhatsApp)</a>
            </div>
          </div>` : ''}

        <div class="picker-actions-row">
          ${p.canCancelFree ? `<button type="button" class="btn btn-danger btn-sm btn-cancel-pickup" data-pickup-id="${escapeHtml(p.id)}">Cancel Free</button>` : ''}
          ${p.canReschedule ? `<button type="button" class="btn btn-outline btn-sm btn-reschedule-pickup" data-pickup-id="${escapeHtml(p.id)}">Reschedule (${2 - p.rescheduleCount} left)</button>` : ''}
          ${p.status === 'COMPLETED' && !p.review ? `<button type="button" class="btn btn-copper btn-sm btn-review-pickup" data-pickup-id="${escapeHtml(p.id)}">★ Rate Scrap Hero</button>` : ''}
          ${p.review ? `<span class="freshness-chip">Rated ${p.review.rating}/5 ★</span>` : ''}
          ${!['CANCELLED_BY_USER', 'DISPUTED'].includes(p.status) ? `<button type="button" class="btn btn-outline btn-sm btn-dispute-pickup" data-pickup-id="${escapeHtml(p.id)}">Raise Dispute</button>` : ''}
        </div>

        ${p.events && p.events.length > 0 ? `
          <details style="margin-top:14px">
            <summary style="cursor:pointer;font-weight:700;font-size:13px;color:var(--teal)">View Order Audit Timeline (${p.events.length} events)</summary>
            <div class="timeline-list">
              ${p.events.map((e) => `
                <div class="timeline-item">
                  <strong>${escapeHtml(e.toLabel)}</strong> <span class="muted">(${escapeHtml(e.actorRole)})</span>
                  <div>${escapeHtml(e.note || '')}</div>
                  <div class="timeline-time">${new Date(e.createdAt).toLocaleString()}</div>
                </div>`).join('')}
            </div>
          </details>` : ''}
      </div>
    `;
  }

  function renderTrackView() {
    const listToShow = state.trackedPickups !== null ? state.trackedPickups : state.myPickups;
    return `
      <section class="section">
        <div class="container">
          <span class="eyebrow">Live Tracking &amp; Verification</span>
          <h2>Track Your Scrap Pickup</h2>
          <form id="track-form" class="filter-bar" style="max-width:680px">
            <input type="text" id="track-code-input" placeholder="Booking code (e.g. PKP-1001, PKP-1002)" />
            <input type="tel" id="track-phone-input" placeholder="Or mobile (+923001234567)" />
            <button type="submit" class="btn btn-primary">Track</button>
          </form>
          <p class="rate-meta-line">Sample codes: <code>PKP-1001</code> (Completed + Invoice), <code>PKP-1002</code> (Assigned), <code>PKP-1003</code> (New)</p>

          <div style="margin-top:20px">
            ${
              listToShow && listToShow.length > 0
                ? listToShow.map((p) => renderPickupTrackerCard(p)).join('')
                : `<div class="empty-box">${state.trackedPickups !== null ? 'No pickups matched your search.' : 'Enter a booking code above or log in to see your pickup history.'}</div>`
            }
          </div>
        </div>
      </section>
    `;
  }

  // ===== View 6: Picker Portal ("Scrap Heroes") =====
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
        <section class="section">
          <div class="container narrow-box">
            <div class="panel-card">
              <span class="eyebrow">Scrap Hero Field Portal</span>
              <h2>Picker Login Required</h2>
              <p class="muted">Log in with a verified Picker or Admin account to manage assigned doorstep pickups, verify OTP/QR, upload digital scale photos, and record live weights.</p>
              <button type="button" class="btn btn-primary" id="picker-open-login">Log In as Picker / Admin</button>
              <div class="auth-demo-hint" style="margin-top:14px">
                Demo Picker: <code>picker1@puranakart.pk</code> / <code>picker123</code>
              </div>
            </div>
          </div>
        </section>
      `;
    }

    return `
      <section class="section">
        <div class="container">
          <div class="section-head-row">
            <div>
              <span class="eyebrow">Scrap Hero Portal • ${escapeHtml(state.user.name)}</span>
              <h2>Assigned Pickups (${state.pickerOrders.length})</h2>
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="picker-refresh-btn">↻ Refresh</button>
          </div>

          ${
            state.pickerOrders.length === 0
              ? '<div class="empty-box">No active pickups assigned to you right now.</div>'
              : state.pickerOrders
                  .map(
                    (p) => `
                  <div class="picker-card">
                    <div class="track-head">
                      <div>
                        <h3>${escapeHtml(p.orderNo)} — ${escapeHtml(p.sellerName)}</h3>
                        <div class="muted">📞 ${escapeHtml(p.phone)} • ${escapeHtml(p.address)}, ${escapeHtml(p.city)} ${p.floor ? `(${escapeHtml(p.floor)})` : ''}</div>
                        <div class="rate-meta-line">Slot: ${escapeHtml(p.slotDate)} • ${escapeHtml(p.slotWindow)} • Payout: ${escapeHtml(p.payoutMethod)}</div>
                      </div>
                      <span class="status-badge">${escapeHtml(p.statusLabel)}</span>
                    </div>

                    <div class="picker-actions-row">
                      ${['ASSIGNED', 'CREATED'].includes(p.status) ? `<button type="button" class="btn btn-primary btn-sm btn-pk-status" data-id="${escapeHtml(p.id)}" data-status="PICKER_ON_THE_WAY">🚚 Start Trip (On the Way)</button>` : ''}
                      ${p.status === 'PICKER_ON_THE_WAY' ? `<button type="button" class="btn btn-primary btn-sm btn-pk-status" data-id="${escapeHtml(p.id)}" data-status="ARRIVED">📍 Mark Arrived</button>` : ''}
                    </div>

                    ${['ASSIGNED', 'PICKER_ON_THE_WAY', 'ARRIVED'].includes(p.status) ? `
                      <form class="coupon-row form-pk-verify" data-id="${escapeHtml(p.id)}" style="margin-top:12px">
                        <input type="text" name="otpOrQr" placeholder="Enter customer 4-digit OTP or QR token" required />
                        <button type="submit" class="btn btn-copper btn-sm">Verify Doorstep OTP/QR</button>
                      </form>` : ''}

                    ${['VERIFIED', 'WEIGHING', 'ARRIVED'].includes(p.status) ? `
                      <form class="form-pk-weigh" data-id="${escapeHtml(p.id)}" style="margin-top:14px;border-top:1px solid var(--border);padding-top:12px">
                        <strong>Digital Scale Entry (Live Weighment)</strong>
                        ${p.items.map((it) => `
                          <div class="form-row-2" style="margin-top:8px;align-items:center">
                            <span style="font-size:13px">${escapeHtml(it.name)} (est ${it.declaredQty} ${escapeHtml(it.unit)})</span>
                            <div style="display:flex;gap:6px">
                              <input type="number" step="0.1" min="0.1" name="qty_${it.itemId}" value="${it.actualQty ?? it.declaredQty}" required />
                              ${state.blobConfigured ? `<input type="file" accept="image/*" name="photo_${it.itemId}" title="Scale photo proof" style="max-width:140px;font-size:11px" />` : ''}
                            </div>
                          </div>`).join('')}
                        <div class="form-row-2" style="margin-top:10px">
                          <label><span>Working Spare Bonus (Rs.)</span><input type="number" min="0" name="bonus" value="${p.sparePartBonus || 0}" /></label>
                          <label><span>Moisture/Contamination Cut (Rs.)</span><input type="number" min="0" name="deduction" value="0" /></label>
                        </div>
                        <button type="submit" class="btn btn-primary btn-sm" style="margin-top:10px">Submit Weights for Customer Confirmation</button>
                      </form>` : ''}
                  </div>`
                  )
                  .join('')
          }
        </div>
      </section>
    `;
  }

  // ===== View 7: Admin Operations Hub =====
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
        <section class="section">
          <div class="container narrow-box">
            <div class="panel-card">
              <span class="eyebrow">Operations Control Center</span>
              <h2>Admin Login Required</h2>
              <p class="muted">Sign in with your administrator email to manage pickups, assign Scrap Heroes, update live PKR rates, resolve disputes, and review B2B Factory RFQs.</p>
              <button type="button" class="btn btn-primary" id="admin-open-login">Log In as Admin</button>
              <div class="auth-demo-hint" style="margin-top:14px">
                Demo Admin: <code>admin@puranakart.pk</code> / <code>admin123</code>
              </div>
            </div>
          </div>
        </section>
      `;
    }

    const s = state.adminStats || {};
    return `
      <section class="section">
        <div class="container">
          <div class="section-head-row">
            <div>
              <span class="eyebrow">puranaKart Ops Control • Neon Postgres</span>
              <h2>Admin Dashboard</h2>
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="admin-refresh-btn">↻ Refresh</button>
          </div>

          <div class="kpi-grid">
            <div class="kpi-card"><span>Today's Orders</span><strong>${s.todayOrders ?? 0}</strong></div>
            <div class="kpi-card"><span>Completion %</span><strong>${s.completionPct ?? 0}%</strong></div>
            <div class="kpi-card"><span>SLA &gt;2h Alerts</span><strong style="color:${(s.slaOverdue || 0) > 0 ? '#b91c1c' : 'var(--teal)'}">${s.slaOverdue ?? 0}</strong></div>
            <div class="kpi-card"><span>Total Paid (PKR)</span><strong>${formatMoney(s.totalPaidPkr)}</strong></div>
            <div class="kpi-card"><span>Total KG Collected</span><strong>${Number(s.totalKgCollected || 0).toFixed(1)} kg</strong></div>
            <div class="kpi-card"><span>Open Disputes</span><strong>${s.openDisputes ?? 0}</strong></div>
            <div class="kpi-card"><span>Pending RFQs</span><strong>${s.pendingRfqs ?? 0}</strong></div>
            <div class="kpi-card"><span>Online Pickers</span><strong>${s.onlinePickers ?? 0}</strong></div>
          </div>

          <div class="category-tabs" style="margin-top:20px">
            ${['pickups', 'rfqs', 'rates', 'coupons', 'disputes', 'audit'].map((t) => `<button type="button" class="cat-tab ${state.adminTab === t ? 'active' : ''}" data-admin-tab="${t}">${t.toUpperCase()}</button>`).join('')}
          </div>

          <div class="panel-card" style="margin-top:14px;overflow-x:auto">
            ${renderAdminTabContent()}
          </div>
        </div>
      </section>
    `;
  }

  function renderAdminTabContent() {
    if (state.adminTab === 'pickups') {
      return `
        <table class="data-table">
          <thead><tr><th>Order</th><th>Seller</th><th>City &amp; Slot</th><th>Status</th><th>Assign Scrap Hero</th><th>Invoice / Actions</th></tr></thead>
          <tbody>
            ${state.adminPickups.map((p) => `
              <tr>
                <td><strong>${escapeHtml(p.orderNo)}</strong>${p.slaOverdue ? '<br/><span class="sla-badge">SLA &gt; 2h</span>' : ''}</td>
                <td>${escapeHtml(p.sellerName)}<br/><span class="muted">${escapeHtml(p.phone)}</span></td>
                <td>${escapeHtml(p.city)}<br/><span class="muted">${escapeHtml(p.slotDate)}</span></td>
                <td><span class="status-badge">${escapeHtml(p.statusLabel)}</span></td>
                <td>
                  <select class="admin-assign-select" data-pickup-id="${escapeHtml(p.id)}">
                    <option value="">-- Assign --</option>
                    ${state.adminPickers.map((pk) => `<option value="${escapeHtml(pk.id)}" ${p.assignedPickerId === pk.id ? 'selected' : ''}>${escapeHtml(pk.name)} (${escapeHtml(pk.city)})</option>`).join('')}
                  </select>
                </td>
                <td>
                  ${p.invoice ? `<a href="/api/invoices/${encodeURIComponent(p.orderNo)}/print" target="_blank" class="link-teal">PDF (${formatMoney(p.invoice.netPayout)})</a>` : `<button type="button" class="btn btn-outline btn-sm btn-admin-complete" data-id="${escapeHtml(p.id)}">Mark Paid</button>`}
                </td>
              </tr>`).join('')}
          </tbody>
        </table>`;
    }

    if (state.adminTab === 'rfqs') {
      return `
        <table class="data-table">
          <thead><tr><th>RFQ</th><th>Company</th><th>Part Requested</th><th>Qty</th><th>Status</th></tr></thead>
          <tbody>
            ${state.adminRfqs.map((r) => `
              <tr>
                <td><strong>${escapeHtml(r.rfqCode)}</strong></td>
                <td>${escapeHtml(r.companyName)}<br/><span class="muted">${escapeHtml(r.contactPerson)} • ${escapeHtml(r.phone)}</span></td>
                <td>${escapeHtml(r.partTitle)}</td>
                <td>${r.requestedQty} ${escapeHtml(r.unit)}</td>
                <td>
                  <select class="admin-rfq-status" data-id="${escapeHtml(r.id)}">
                    ${['Under Review', 'Quoted', 'Approved & Dispatched', 'Rejected'].map((st) => `<option value="${st}" ${r.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                  </select>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>`;
    }

    if (state.adminTab === 'rates') {
      return `
        <table class="data-table">
          <thead><tr><th>Item</th><th>Category</th><th>Unit</th><th>Live Rate (Rs.)</th><th>Updated</th><th>Action</th></tr></thead>
          <tbody>
            ${state.rates.map((r) => `
              <tr>
                <td><strong>${escapeHtml(r.name)}</strong></td>
                <td>${escapeHtml(r.category)}</td>
                <td>${escapeHtml(r.unit)}</td>
                <td><input type="number" min="1" value="${r.currentRate}" class="admin-rate-input" data-id="${escapeHtml(r.id)}" style="width:90px" /></td>
                <td class="muted">${escapeHtml(r.updatedAgo || 'Today')}</td>
                <td><button type="button" class="btn btn-primary btn-sm btn-save-rate" data-id="${escapeHtml(r.id)}">Publish</button></td>
              </tr>`).join('')}
          </tbody>
        </table>`;
    }

    if (state.adminTab === 'coupons') {
      return `
        <form id="admin-coupon-form" class="form-row-2" style="margin-bottom:14px">
          <input type="text" id="ac-code" placeholder="CODE (e.g. EID200)" required />
          <select id="ac-type"><option value="flat">Flat (Rs.)</option><option value="percent">Percent (%)</option></select>
          <input type="number" id="ac-val" placeholder="Value" min="1" required />
          <input type="number" id="ac-min" placeholder="Min order (Rs.)" min="0" value="500" />
          <button type="submit" class="btn btn-primary btn-sm">Add / Update Coupon</button>
        </form>
        <table class="data-table">
          <thead><tr><th>Code</th><th>Type</th><th>Value</th><th>Min Order</th><th>Used</th></tr></thead>
          <tbody>
            ${state.adminCoupons.map((c) => `<tr><td><strong>${escapeHtml(c.code)}</strong></td><td>${escapeHtml(c.type)}</td><td>${c.value}</td><td>${formatMoney(c.min_order)}</td><td>${c.used_count || 0}</td></tr>`).join('')}
          </tbody>
        </table>`;
    }

    if (state.adminTab === 'disputes') {
      return state.adminDisputes.length === 0
        ? '<p class="muted">No disputes raised yet.</p>'
        : `<table class="data-table">
            <thead><tr><th>Order</th><th>Reason</th><th>Status</th><th>Resolve</th></tr></thead>
            <tbody>
              ${state.adminDisputes.map((d) => `
                <tr>
                  <td><strong>${escapeHtml(d.order_no)}</strong><br/><span class="muted">${escapeHtml(d.seller_name)}</span></td>
                  <td>${escapeHtml(d.reason)}</td>
                  <td><span class="status-badge">${escapeHtml(d.status)}</span></td>
                  <td>${d.status === 'OPEN' ? `<button type="button" class="btn btn-primary btn-sm btn-resolve-dispute" data-id="${d.id}">Resolve &amp; Credit Rs. 50</button>` : escapeHtml(d.resolution)}</td>
                </tr>`).join('')}
            </tbody>
          </table>`;
    }

    return `
      <table class="data-table">
        <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Entity</th></tr></thead>
        <tbody>
          ${state.adminAuditLogs.map((a) => `
            <tr>
              <td class="muted">${new Date(a.created_at).toLocaleString()}</td>
              <td>${escapeHtml(a.actor_email || 'system')}</td>
              <td><strong>${escapeHtml(a.action)}</strong></td>
              <td>${escapeHtml(a.entity_type)} #${escapeHtml(a.entity_id || '')}</td>
            </tr>`).join('')}
        </tbody>
      </table>`;
  }

  function render() {
    if (state.view === 'home') root.innerHTML = renderHome();
    else if (state.view === 'rates') root.innerHTML = renderRatesView();
    else if (state.view === 'pickup') root.innerHTML = renderPickupView();
    else if (state.view === 'factories') root.innerHTML = renderFactoriesView();
    else if (state.view === 'track') root.innerHTML = renderTrackView();
    else if (state.view === 'picker') root.innerHTML = renderPickerView();
    else if (state.view === 'admin') root.innerHTML = renderAdminView();
    else root.innerHTML = renderHome();
    bindViewEvents();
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

    const heroForm = document.getElementById('hero-quick-form');
    if (heroForm) {
      heroForm.addEventListener('submit', (e) => {
        e.preventDefault();
        state.quickPhone = document.getElementById('hero-phone-input').value.trim();
        navigate('pickup');
      });
    }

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

    // Pickup view bindings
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
          showToast('Please add at least one scrap item to your basket first.');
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

    // Factories bindings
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
        document.getElementById('rfq-part-banner').innerHTML = `<strong>${escapeHtml(part.title)}</strong> (${escapeHtml(part.grade)} • ${formatMoney(part.pricePerUnit)}/${escapeHtml(part.unit)})`;
        document.getElementById('rfq-qty').value = part.minOrderQty;
        document.getElementById('rfq-target-price').value = part.pricePerUnit;
        document.getElementById('rfq-modal').classList.remove('hidden');
      });
    });

    // Track bindings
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
      if (state.trackedPickups) {
        state.trackedPickups = state.trackedPickups.map((p) => (p.id === updated.id ? updated : p));
      }
      if (state.myPickups) {
        state.myPickups = state.myPickups.map((p) => (p.id === updated.id ? updated : p));
      }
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
        const newDate = prompt('Enter new date (YYYY-MM-DD):', new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10));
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
        const rating = Number(prompt('Rate your Scrap Hero (1-5 stars):', '5'));
        if (!rating) return;
        const comment = prompt('Short feedback (optional):', 'Accurate digital weighing & polite crew!') || '';
        try {
          const res = await api(`/api/pickups/${btn.dataset.pickupId}/review`, { method: 'POST', body: { rating, comment } });
          showToast('Thank you for your review!');
          await refreshTracked(res.pickup);
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    root.querySelectorAll('.btn-dispute-pickup').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const reason = prompt('Describe the issue with weight/rate/pickup:');
        if (!reason) return;
        try {
          const res = await api(`/api/pickups/${btn.dataset.pickupId}/dispute`, { method: 'POST', body: { reason } });
          showToast('Dispute logged — support team will review shortly.');
          await refreshTracked(res.pickup);
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    // Picker bindings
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
          showToast('Doorstep OTP/QR verified! You may now weigh items.');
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
              showToast(`Uploading scale photo for ${it.name}...`);
              scalePhotoUrl = await uploadPhotoFile(fileInp.files[0], 'scale-photos');
            }
            weights.push({ itemId: it.itemId, actualQty: qty, scalePhotoUrl });
          }
          const bonus = Number(form.querySelector('[name="bonus"]').value || 0);
          const dedAmt = Number(form.querySelector('[name="deduction"]').value || 0);
          const deductions = dedAmt > 0 ? [{ reason: 'Moisture / contamination deduction', amount: dedAmt }] : [];
          await api(`/api/picker/orders/${order.id}/weigh`, {
            method: 'POST',
            body: { weights, sparePartBonus: bonus, deductions },
          });
          showToast('Digital weights submitted! Waiting for customer confirmation.');
          await loadPickerData();
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    // Admin bindings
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
          showToast('Pickup completed & full-split invoice generated!');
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
  document.getElementById('header-cart-btn').addEventListener('click', () => navigate('pickup'));
  document.getElementById('mobile-menu-btn').addEventListener('click', () => {
    document.getElementById('main-nav').classList.toggle('open');
  });
  document.getElementById('float-share-btn').addEventListener('click', () => {
    const txt = encodeURIComponent('Check out puranaKart — fair PKR scrap rates, digital weighing & instant JazzCash/Easypaisa payouts!');
    window.open(`https://wa.me/?text=${txt}`, '_blank');
  });

  document.querySelectorAll('.site-header [data-nav], .site-footer [data-nav], .floating-dock [data-nav]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      navigate(el.dataset.nav);
    });
  });

  // Auth modal listeners
  document.getElementById('header-auth-btn').addEventListener('click', () => {
    if (state.user) {
      if (confirm(`Logged in as ${state.user.email} (${state.user.role}). Do you want to log out?`)) {
        saveAuth('', null);
        showToast('Logged out successfully.');
        render();
      }
    } else {
      openAuthModal('login');
    }
  });
  document.getElementById('auth-modal-close').addEventListener('click', closeAuthModal);
  document.querySelectorAll('.auth-tab').forEach((btn) => {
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
        ? `<strong>Verification Code Sent (Demo Mode):</strong><br/>No email provider key is set yet, so use code: <strong style="font-size:16px;font-family:monospace">${escapeHtml(res.demoVerificationCode)}</strong><br/><span style="font-size:11px">Add <code>RESEND_API_KEY</code> in Vercel for live inbox delivery.</span>`
        : `We sent a 6-digit verification code to <strong>${escapeHtml(email)}</strong>. Please check your inbox (expires in 10 minutes).`;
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
      showToast('Email verified! Account created successfully.');
      render();
    } catch (err) {
      showToast(err.message);
    }
  });

  // RFQ modal listeners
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
      showToast(`Factory RFQ ${res.rfq.rfqCode} submitted successfully!`);
    } catch (err) {
      showToast(err.message);
    }
  });

  // Boot app
  (async function init() {
    updateCartBadge();
    await loadHealthAndSession();
    const initialView = (window.location.hash || '#home').slice(1);
    const valid = ['home', 'rates', 'pickup', 'factories', 'track', 'picker', 'admin'];
    await navigate(valid.includes(initialView) ? initialView : 'home');
  })();
})();
