(function () {
  const state = {
    view: 'home',
    currency: 'Rs.',
    city: 'Lahore',
    zones: ['All Cities', 'Lahore', 'Karachi', 'Islamabad / Rawalpindi', 'Faisalabad', 'Sialkot'],
    rates: [],
    categories: ['All'],
    selectedCategory: 'All',
    rateQuery: '',
    spareParts: [],
    spareCategories: ['All'],
    selectedGrade: 'All',
    selectedSpareCat: 'All',
    spareQuery: '',
    cart: [], // { rateId, name, unit, unitRate, estQty, spareBonusMax }
    quickPhone: '',
    lastBooking: null,
    trackedPickups: null,
    analytics: null,
    adminToken: localStorage.getItem('puranakart_admin_token') || '',
    adminTab: 'pickups',
    adminPickups: [],
    adminRfqs: [],
  };

  const root = document.getElementById('app-root');
  const toastBox = document.getElementById('toast-box');
  let toastTimer = null;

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
    toastTimer = setTimeout(() => toastBox.classList.add('hidden'), 3200);
  }

  async function api(url, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.admin && state.adminToken) {
      headers.Authorization = `Bearer ${state.adminToken}`;
    }
    const res = await fetch(url, { ...options, headers });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Request failed');
    }
    return data;
  }

  function formatMoney(num) {
    return `${state.currency} ${Number(num || 0).toLocaleString()}`;
  }

  function updateCartBadge() {
    document.getElementById('cart-count-badge').textContent = String(state.cart.length);
  }

  function addToCart(rateItem, qty = 5) {
    const existing = state.cart.find((c) => c.rateId === rateItem.id);
    if (existing) {
      existing.estQty += qty;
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

  async function navigate(view) {
    const scrollToAbout = view === 'about';
    state.view = scrollToAbout ? 'home' : (view || 'home');
    const targetHash = scrollToAbout ? '#about' : `#${state.view}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setActiveNav(scrollToAbout ? 'about' : state.view);
    document.getElementById('main-nav').classList.remove('open');

    if (state.view === 'home') {
      await Promise.all([loadRates(), loadAnalytics()]);
    } else if (state.view === 'rates') {
      await loadRates();
    } else if (state.view === 'pickup') {
      if (state.rates.length === 0) await loadRates();
    } else if (state.view === 'factories') {
      await loadSpareParts();
    } else if (state.view === 'admin') {
      await Promise.all([loadRates(), loadSpareParts(), loadAnalytics()]);
      if (state.adminToken) {
        await loadAdminOperations();
      }
    }

    render();
    if (scrollToAbout) {
      const aboutEl = document.getElementById('about-us');
      if (aboutEl) {
        aboutEl.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function loadAdminOperations() {
    try {
      const [pickupsRes, rfqsRes] = await Promise.all([
        api('/api/pickups', { admin: true }),
        api('/api/factory-rfqs', { admin: true }),
      ]);
      state.adminPickups = pickupsRes.items;
      state.adminRfqs = rfqsRes.items;
    } catch {
      state.adminToken = '';
      localStorage.removeItem('puranakart_admin_token');
    }
  }

  function renderRateCard(item, showAddBtn = true) {
    const effective = item.effectiveRate || item.currentRate;
    return `
      <article class="rate-card">
        <div>
          <div class="rate-card-top">
            <span class="rate-category-tag">${escapeHtml(item.category)}</span>
            ${item.badge ? `<span class="rate-badge">${escapeHtml(item.badge)}</span>` : ''}
          </div>
          <div class="rate-icon-box">${window.ReValoraIcons.getItemIcon(item.iconKey)}</div>
          <h3>${escapeHtml(item.name)}</h3>
          <p class="rate-note">${escapeHtml(item.note || '')}</p>
          <div class="rate-factory-tag">
            <strong>Factory Use:</strong> ${escapeHtml(item.factoryOutput)}
          </div>
        </div>
        <div class="rate-price-pill">
          <div>
            <span class="price-old">${formatMoney(item.baseRate)}</span>
            <span class="price-now">${formatMoney(effective)}/${escapeHtml(item.unit)}</span>
          </div>
          ${
            showAddBtn
              ? `<button type="button" class="btn btn-primary btn-sm add-rate-btn" data-id="${escapeHtml(item.id)}">+ Add</button>`
              : ''
          }
        </div>
      </article>
    `;
  }

  function renderHome() {
    const popular = state.rates.filter((r) => r.popular).slice(0, 6);
    const stats = state.analytics || { totalCategories: 10, totalRateItems: 24, sparePartSkus: 8 };
    const categoryHighlights = [
      { name: 'Newspapers', desc: 'Clean daily broadsheets & stacks', icon: 'newspaper' },
      { name: 'Books & Pages', desc: 'Textbooks, notebooks, A4 pages', icon: 'books' },
      { name: 'Boxes & Packaging', desc: 'Corrugated cartons & duplex', icon: 'boxes' },
      { name: 'Clothes & Textiles', desc: 'Cotton, denim & bulk garments', icon: 'clothes' },
      { name: 'Tools & Hardware', desc: 'Drills, wrenches, motors & bolts', icon: 'power-tool' },
      { name: 'Electronics & E-Waste', desc: 'CPUs, laptops, UPS, batteries', icon: 'cpu' },
      { name: 'Home Appliances', desc: 'ACs, fridges, washers & ovens', icon: 'ac' },
      { name: 'Metals & Plastics', desc: 'Copper, iron, brass & HDPE', icon: 'metal' },
    ];

    return `
      <section class="hero">
        <div class="floating-chip chip-tl">📰 Newspapers &amp; Books</div>
        <div class="floating-chip chip-tr">🔧 Tools &amp; Spare Parts</div>
        <div class="floating-chip chip-bl">👕 Clothes &amp; Cartons</div>
        <div class="floating-chip chip-br">💻 Electronics &amp; Metals</div>

        <div class="container hero-inner">
          <span class="hero-kicker">♻️ Recycle • Reuse • Renew — Fair Scrap Buying &amp; Factory Spare Parts</span>
          <h1>Sell Old Goods &amp; Scrap at <span>Fair, Profitable Prices!</span></h1>
          <p class="hero-sub">
            puranaKart buys your old newspapers, books, boxes, clothes, tools, and electronics from your doorstep
            with 100% digital weighing — and supplies sorted, tested spare parts &amp; raw materials to trusted factories.
          </p>

          <div class="hero-cta-row">
            <a href="#about" data-nav="about" class="btn btn-primary">About puranaKart ↓</a>
            <a href="#rates" data-nav="rates" class="btn btn-copper">Check Live Scrap Rates →</a>
            <a href="#factories" data-nav="factories" class="btn btn-outline">Factory Spares (B2B)</a>
          </div>

          <div class="trust-strip">
            <span class="trust-badge">★ 4.8 Seller Rating</span>
            <span class="trust-badge">⚖️ 100% Digital Scale</span>
            <span class="trust-badge">⚡ Instant Cash / Bank Payout</span>
            <span class="trust-badge">🏭 Verified Manufacturing Partners</span>
          </div>
        </div>
      </section>

      <section class="section section-alt" id="about-us">
        <div class="container">
          <div class="section-head">
            <div>
              <span class="eyebrow">About Us</span>
              <h2 class="section-title">What is puranaKart &amp; Why We Exist</h2>
            </div>
            <a href="#pickup" data-nav="pickup" class="btn btn-primary btn-sm">Schedule Free Pickup →</a>
          </div>

          <div class="about-grid">
            <div class="about-story-card">
              <div>
                <h3 style="margin-top:0; color:var(--teal-dark); font-size:1.3rem;">
                  Fair Profit for Everyday Sellers. Reliable Spare Parts for Industries.
                </h3>
                <p>
                  Most households, offices, bookshops, and workshops sell valuable old items at throwaway prices because
                  traditional scrap buyers underweigh loads and treat reusable tools or electronics as plain junk.
                </p>
                <p>
                  <strong>puranaKart</strong> solves both sides of the problem: we buy <strong>clothes, tools, electronics,
                  book pages, newspapers, boxes, metals, and appliances</strong> at transparent live rates with digital scales
                  so sellers earn genuine profit — and at our hub, we extract and bench-test working components to supply
                  <strong>trusted factories &amp; manufacturing industries</strong> as affordable spare parts and clean feedstock.
                </p>
              </div>
              <div class="weighing-points" style="margin-top:8px;">
                <span style="background:var(--cream); color:var(--teal); border-color:var(--border);">✓ ${stats.totalCategories} Item Categories Covered</span>
                <span style="background:var(--cream); color:var(--teal); border-color:var(--border);">✓ ${stats.sparePartSkus} Active Factory Spare SKUs</span>
                <span style="background:var(--cream); color:var(--teal); border-color:var(--border);">✓ Zero Middleman Cuts</span>
              </div>
            </div>

            <div class="about-pillars">
              <div class="about-pillar">
                <h3>1. Transparent Seller Buyback</h3>
                <p>Published per-kg and per-unit rates, calibrated digital scales at your doorstep, and instant payout via Bank, Wallet, or Cash.</p>
              </div>
              <div class="about-pillar" style="border-left-color:var(--copper);">
                <h3>2. Everything Covered Under One Roof</h3>
                <p>From newspapers, textbooks &amp; cardboard boxes to clothes, hand/power tools, CPUs, ACs, and workshop hardware.</p>
              </div>
              <div class="about-pillar">
                <h3>3. Direct Factory &amp; Industry Supply</h3>
                <p>Tested Grade A/B spare parts (motors, compressors, copper coils, bearings, PCBs) and Grade C raw bales delivered to verified plants.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="container">
          <div class="section-head">
            <div>
              <span class="eyebrow">Live Transparent Pricing</span>
              <h2 class="section-title">Popular Scrap &amp; Spare-Part Rates</h2>
            </div>
            <a href="#rates" data-nav="rates" class="btn btn-outline btn-sm">View all ${stats.totalRateItems} items →</a>
          </div>

          <div class="popular-strip">
            ${popular
              .map(
                (item) => `
              <div class="rate-card">
                <div class="rate-icon-box">${window.ReValoraIcons.getItemIcon(item.iconKey)}</div>
                <h3>${escapeHtml(item.name)}</h3>
                <div class="rate-price-pill">
                  <span class="price-now">${formatMoney(item.effectiveRate || item.currentRate)}/${escapeHtml(item.unit)}</span>
                  <button type="button" class="btn btn-copper btn-sm add-rate-btn" data-id="${escapeHtml(item.id)}">+</button>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
          <p class="section-subtitle">*Rates adjust by city and increase 2x–3x when tools or electronics contain reusable factory spare parts.</p>
        </div>
      </section>

      <section class="section" style="padding-top: 0;">
        <div class="container">
          <div class="promo-banner">
            <div>
              <span class="eyebrow">Seller Profit Guarantee</span>
              <h3>Get up to 25% Extra Spare-Part Bonus on Working Tools, Motors &amp; Electronics!</h3>
              <p>Plus a complimentary eco-kit or extra loyalty payout on pickups above Rs. 1,500.</p>
            </div>
            <a href="#pickup" data-nav="pickup" class="btn btn-primary">Book Pickup Now →</a>
          </div>

          <div class="weighing-card">
            <div>
              <span class="eyebrow" style="color:#D8EDE0;">Smart Scale Technology</span>
              <h2>100% Weighing Accuracy Guaranteed</h2>
              <p>
                Our trained crew brings calibrated digital scales to your doorstep and inspects tools,
                motors, and electronics transparently so you earn full scrap + spare-part profit before we leave.
              </p>
              <div class="weighing-points">
                <span>✓ Calibrated Digital Scale</span>
                <span>✓ Instant SMS/WhatsApp Receipt</span>
                <span>✓ Zero Hidden Deductions</span>
              </div>
            </div>
            <div style="text-align:center;">${window.ReValoraIcons.scaleIllustration}</div>
          </div>
        </div>
      </section>

      <section class="section section-alt">
        <div class="container">
          <div class="section-head-center">
            <span class="eyebrow">Fast &amp; Hassle-Free</span>
            <h2 class="section-title">Best Value for Your Scrap in 3 Simple Steps</h2>
          </div>
          <div class="steps-grid">
            <div class="step-card">
              <div class="step-ring">📅</div>
              <span class="step-num">Step 1</span>
              <h3>Schedule Pickup</h3>
              <p>Pick your items from Newspapers, Books, Boxes, Clothes, Tools, or Electronics and choose a 2-hour slot.</p>
            </div>
            <div class="step-card">
              <div class="step-ring">🚚</div>
              <span class="step-num">Step 2</span>
              <h3>Trained Crew Weighs &amp; Inspects</h3>
              <p>We weigh bulk scrap digitally and test motors, tools, and CPUs to unlock higher spare-part payouts.</p>
            </div>
            <div class="step-card">
              <div class="step-ring">💸</div>
              <span class="step-num">Step 3</span>
              <h3>Instant Payment Before We Leave</h3>
              <p>Receive immediate payment via Bank Transfer, Mobile Wallet, or Cash right at your doorstep.</p>
            </div>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="container">
          <div class="section-head-center">
            <span class="eyebrow">All-In-One Coverage</span>
            <h2 class="section-title">Recyclables &amp; Spare-Source Items We Pick</h2>
            <p class="section-subtitle">Newspapers | Books &amp; Pages | Boxes | Clothes | Tools | Electronics | Appliances | Metals | Plastics</p>
          </div>

          <div class="popular-strip" style="margin-bottom:24px;">
            ${categoryHighlights
              .map(
                (cat) => `
              <div class="rate-card" style="text-align:center;">
                <div class="rate-icon-box">${window.ReValoraIcons.getItemIcon(cat.icon)}</div>
                <h3>${escapeHtml(cat.name)}</h3>
                <p class="rate-note" style="margin-bottom:0;">${escapeHtml(cat.desc)}</p>
              </div>
            `
              )
              .join('')}
          </div>

          <div style="text-align:center;">
            <a href="#rates" data-nav="rates" class="btn btn-primary">See Full Price List →</a>
          </div>
        </div>
      </section>

      <section class="section section-alt">
        <div class="container">
          <div class="section-head-center">
            <span class="eyebrow">Circular Supply Chain</span>
            <h2 class="section-title">From Your Doorstep to Trusted Manufacturing Industries</h2>
          </div>

          <div class="journey-grid" style="margin-bottom:28px;">
            <div class="journey-card">
              <span class="journey-step-tag">01 Collection</span>
              <h4>Fair Seller Buyback</h4>
              <p>Collected cleanly from homes, offices, bookshops, and workshops with full digital receipts.</p>
            </div>
            <div class="journey-card">
              <span class="journey-step-tag">02 Dismantling</span>
              <h4>Spare-Part Extraction</h4>
              <p>Hub technicians extract working motors, compressors, bearings, copper windings, and PCBs.</p>
            </div>
            <div class="journey-card">
              <span class="journey-step-tag">03 Grading</span>
              <h4>Quality Bench Testing</h4>
              <p>Every item is graded (Grade A Working Spare, Grade B Salvage, Grade C Sorted Raw Feedstock).</p>
            </div>
            <div class="journey-card">
              <span class="journey-step-tag">04 Factory Supply</span>
              <h4>Direct Industry Dispatch</h4>
              <p>Supplied to verified factories and mills at 30–60% lower cost than virgin OEM parts.</p>
            </div>
          </div>

          <div class="audience-grid">
            <div class="audience-card">
              <span class="eyebrow">For Households, Shops &amp; Workshops</span>
              <h3>Earn Maximum Profit on Old Items</h3>
              <ul class="audience-list">
                <li>Transparent live rates per kg and per unit across all 10 categories</li>
                <li>Working tools, drills, motors, and electronics pay extra spare-part bonus</li>
                <li>Free AC deinstallation and doorstep heavy appliance pickup</li>
              </ul>
              <a href="#pickup" data-nav="pickup" class="btn btn-copper">Schedule a Pickup →</a>
            </div>

            <div class="audience-card audience-card-factory">
              <span class="eyebrow" style="color:#D8EDE0;">For Factories &amp; Manufacturing Plants</span>
              <h3>Source Tested Spare Parts &amp; Bulk Feedstock</h3>
              <ul class="audience-list">
                <li>${stats.sparePartSkus}+ active graded SKUs: AC motors, HVAC compressors, copper coils, bearings</li>
                <li>Bulk pressed OCC cardboard bales, white book pulp, &amp; cotton wiping rags</li>
                <li>Verified quality specs, bulk RFQ pricing, and recurring monthly contracts</li>
              </ul>
              <a href="#factories" data-nav="factories" class="btn btn-sand">Explore Factory Spares Portal →</a>
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderRatesView() {
    return `
      <section class="section">
        <div class="container">
          <div class="section-head">
            <div>
              <span class="eyebrow">Live Area-Wise Rate Card</span>
              <h1 class="section-title">Scrap &amp; Reusable Item Rates</h1>
              <p class="section-subtitle">Select items to estimate your instant payout and add them directly to your pickup bag.</p>
            </div>
            <a href="#pickup" data-nav="pickup" class="btn btn-copper">Go to Pickup Bag (${state.cart.length}) →</a>
          </div>

          <div class="filter-bar">
            <div class="filter-controls">
              <input
                type="search"
                id="rate-search-input"
                class="input"
                style="min-width:240px; flex:1;"
                placeholder="Search Newspaper, Books, Clothes, Drill, CPU, Boxes..."
                value="${escapeHtml(state.rateQuery)}"
              />
              <select id="rate-city-select">
                ${state.zones
                  .map(
                    (z) =>
                      `<option value="${escapeHtml(z)}" ${z === state.city ? 'selected' : ''}>City: ${escapeHtml(z)}</option>`
                  )
                  .join('')}
              </select>
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="otp-quick-btn">Quick Seller OTP Verify</button>
          </div>

          <div class="tabs-row">
            ${state.categories
              .map(
                (cat) => `
              <button type="button" class="tab-pill rate-cat-tab ${cat === state.selectedCategory ? 'active' : ''}" data-cat="${escapeHtml(cat)}">
                ${escapeHtml(cat)}
              </button>
            `
              )
              .join('')}
          </div>

          ${
            state.rates.length === 0
              ? `<div class="panel-card"><p>No matching items found. Try clearing your search filter.</p></div>`
              : `<div class="rates-grid">${state.rates.map((r) => renderRateCard(r, true)).join('')}</div>`
          }
        </div>
      </section>
    `;
  }

  function renderPickupView() {
    const subtotal = state.cart.reduce((sum, item) => sum + item.unitRate * item.estQty, 0);
    const potentialBonus = state.cart.reduce(
      (sum, item) => sum + Math.round((item.spareBonusMax || 0) * Math.min(item.estQty, 3) * 0.5),
      0
    );
    const today = new Date().toISOString().slice(0, 10);

    return `
      <section class="section">
        <div class="container">
          <div class="section-head">
            <div>
              <span class="eyebrow">Doorstep Collection</span>
              <h1 class="section-title">Schedule Your Scrap &amp; Spare-Part Pickup</h1>
            </div>
            <a href="#rates" data-nav="rates" class="btn btn-outline btn-sm">+ Browse More Items</a>
          </div>

          ${
            state.lastBooking
              ? `
            <div class="promo-banner" style="margin-bottom:24px;">
              <div>
                <span class="eyebrow">Booking Confirmed</span>
                <h3>Booking Code: ${escapeHtml(state.lastBooking.bookingCode)}</h3>
                <p>
                  Scheduled for <strong>${escapeHtml(state.lastBooking.slotDate)}</strong> (${escapeHtml(state.lastBooking.slotWindow)}) in
                  <strong>${escapeHtml(state.lastBooking.city)}</strong>. Estimated Payout:
                  <strong>${formatMoney(state.lastBooking.estimatedTotal + state.lastBooking.sparePartBonus)}</strong>
                </p>
              </div>
              <button type="button" class="btn btn-primary track-this-btn" data-code="${escapeHtml(state.lastBooking.bookingCode)}">Track Booking →</button>
            </div>
          `
              : ''
          }

          <div class="two-col-layout">
            <div class="panel-card">
              <h2 style="margin-top:0; color:var(--teal-dark);">1. Seller &amp; Address Details</h2>
              <form id="pickup-booking-form" class="form-stack">
                <div class="form-row-2">
                  <label>
                    <span>Your Full Name / Shop Name *</span>
                    <input type="text" id="pkp-name" required placeholder="e.g. Hamza Tariq / Al-Noor Books" />
                  </label>
                  <label>
                    <span>Mobile Number *</span>
                    <input type="tel" id="pkp-phone" required value="${escapeHtml(state.quickPhone)}" placeholder="+92 300 1234567" />
                  </label>
                </div>

                <div class="form-row-2">
                  <label>
                    <span>City *</span>
                    <select id="pkp-city">
                      ${state.zones
                        .filter((z) => z !== 'All Cities')
                        .map((z) => `<option value="${escapeHtml(z)}" ${z === state.city ? 'selected' : ''}>${escapeHtml(z)}</option>`)
                        .join('')}
                    </select>
                  </label>
                  <label>
                    <span>Preferred Payout Method *</span>
                    <select id="pkp-payout">
                      <option value="Bank Transfer">Instant Bank Transfer</option>
                      <option value="Mobile Wallet">JazzCash / Easypaisa Wallet</option>
                      <option value="Cash">Cash on Spot</option>
                    </select>
                  </label>
                </div>

                <label>
                  <span>Full Pickup Address *</span>
                  <input type="text" id="pkp-address" required placeholder="House / Shop #, Street, Block / Sector" />
                </label>

                <div class="form-row-2">
                  <label>
                    <span>Pickup Date *</span>
                    <input type="date" id="pkp-date" required min="${today}" value="${today}" />
                  </label>
                  <label>
                    <span>Time Window *</span>
                    <select id="pkp-slot">
                      <option value="09:00 AM - 11:00 AM">09:00 AM - 11:00 AM</option>
                      <option value="11:00 AM - 01:00 PM" selected>11:00 AM - 01:00 PM</option>
                      <option value="02:00 PM - 04:00 PM">02:00 PM - 04:00 PM</option>
                      <option value="04:00 PM - 06:00 PM">04:00 PM - 06:00 PM</option>
                    </select>
                  </label>
                </div>

                <label style="flex-direction:row; align-items:center; gap:10px; background:var(--cream); padding:12px; border-radius:12px; border:1px solid var(--sand);">
                  <input type="checkbox" id="pkp-spares-flag" checked />
                  <span>My items include working/reusable <strong>tools, motors, or electronics</strong> (unlock spare-part bonus evaluation)</span>
                </label>

                <label>
                  <span>Notes for Crew (Optional)</span>
                  <textarea id="pkp-notes" rows="2" placeholder="e.g. 2nd floor, need AC deinstallation, or 20 kg old textbooks"></textarea>
                </label>

                <button type="submit" class="btn btn-primary">Confirm Free Doorstep Pickup →</button>
              </form>
            </div>

            <div class="panel-card">
              <h2 style="margin-top:0; color:var(--teal-dark);">2. Your Pickup Bag (${state.cart.length})</h2>
              <div style="display:flex; gap:8px; margin-bottom:14px;">
                <select id="quick-add-rate-select" style="flex:1;">
                  <option value="">-- Quick Add Item --</option>
                  ${state.rates
                    .map(
                      (r) =>
                        `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)} (${formatMoney(r.effectiveRate || r.currentRate)}/${escapeHtml(r.unit)})</option>`
                    )
                    .join('')}
                </select>
                <button type="button" class="btn btn-copper btn-sm" id="quick-add-rate-btn">Add</button>
              </div>

              ${
                state.cart.length === 0
                  ? `<p class="section-subtitle">Your pickup bag is empty. Quick-add items above or browse the <a href="#rates" data-nav="rates" style="color:var(--copper-dark); font-weight:700;">Scrap Rates page</a>.</p>`
                  : `
                  <div>
                    ${state.cart
                      .map(
                        (item, idx) => `
                      <div class="basket-item-row">
                        <div>
                          <strong style="font-size:0.9rem;">${escapeHtml(item.name)}</strong>
                          <div style="font-size:0.78rem; color:var(--muted);">${formatMoney(item.unitRate)} / ${escapeHtml(item.unit)}</div>
                        </div>
                        <div class="qty-control">
                          <input type="number" min="1" step="0.5" class="cart-qty-input" data-idx="${idx}" value="${item.estQty}" />
                          <span style="font-size:0.8rem;">${escapeHtml(item.unit)}</span>
                          <button type="button" class="modal-close cart-remove-btn" data-idx="${idx}" title="Remove">✕</button>
                        </div>
                      </div>
                    `
                      )
                      .join('')}
                  </div>

                  <div class="part-meta-box" style="margin-top:16px;">
                    <div><strong>Base Scrap Estimate:</strong> ${formatMoney(subtotal)}</div>
                    <div><strong>Est. Spare-Part Bonus:</strong> + ${formatMoney(potentialBonus)}</div>
                    <div style="font-size:1.05rem; color:var(--teal-dark); margin-top:6px;">
                      <strong>Total Potential Payout: ${formatMoney(subtotal + potentialBonus)}</strong>
                    </div>
                  </div>
                `
              }
            </div>
          </div>
        </div>
      </section>
    `;
  }

  function renderFactoriesView() {
    return `
      <section class="section">
        <div class="container">
          <div class="weighing-card" style="margin-bottom:26px;">
            <div>
              <span class="eyebrow" style="color:#D8EDE0;">B2B Manufacturing &amp; Industrial Supply</span>
              <h2>Tested Spare Parts &amp; Sorted Raw Feedstock for Factories</h2>
              <p>
                Every lot collected from sellers is sorted, dismantled, and quality-graded at our central hub.
                Factories source tested motors, compressors, copper windings, bearings, cotton wiping rags, and baled OCC cardboard at 30–60% savings.
              </p>
              <div class="weighing-points">
                <span>Grade A: Bench-Tested Working</span>
                <span>Grade B: Refurbishable Spares</span>
                <span>Grade C: Clean Raw Feedstock</span>
              </div>
            </div>
            <div class="panel-card" style="color:var(--text);">
              <strong style="color:var(--teal-dark);">Trusted Factory Verification</strong>
              <p style="font-size:0.84rem; color:var(--muted); margin:6px 0 12px;">
                All B2B buyers receive QA test sheets, moisture/purity checks, and tax invoices.
              </p>
              <a href="#home" data-nav="home" class="btn btn-sand btn-sm">How Our Circular Hub Works</a>
            </div>
          </div>

          <div class="filter-bar">
            <div class="filter-controls">
              <input
                type="search"
                id="spare-search-input"
                class="input"
                style="min-width:240px; flex:1;"
                placeholder="Search SKU, motor, compressor, copper, cotton rags, cardboard bales..."
                value="${escapeHtml(state.spareQuery)}"
              />
              <select id="spare-grade-select">
                ${['All', 'Grade A', 'Grade B', 'Grade C']
                  .map((g) => `<option value="${g}" ${g === state.selectedGrade ? 'selected' : ''}>${g === 'All' ? 'All Quality Grades' : g}</option>`)
                  .join('')}
              </select>
            </div>
          </div>

          <div class="tabs-row">
            ${state.spareCategories
              .map(
                (cat) => `
              <button type="button" class="tab-pill spare-cat-tab ${cat === state.selectedSpareCat ? 'active' : ''}" data-cat="${escapeHtml(cat)}">
                ${escapeHtml(cat)}
              </button>
            `
              )
              .join('')}
          </div>

          <div class="parts-grid">
            ${state.spareParts
              .map((part) => {
                const gradeCls = part.grade === 'Grade A' ? 'grade-a' : part.grade === 'Grade B' ? 'grade-b' : 'grade-c';
                return `
                  <article class="part-card">
                    <div>
                      <div class="rate-card-top">
                        <span class="grade-badge ${gradeCls}">${escapeHtml(part.grade)}</span>
                        <span class="rate-category-tag">${escapeHtml(part.sku)}</span>
                      </div>
                      <h3 style="margin:6px 0; color:var(--teal-dark); font-size:1.02rem;">${escapeHtml(part.title)}</h3>
                      <p class="rate-note"><strong>Source:</strong> ${escapeHtml(part.sourceOrigin)}</p>

                      <div class="part-meta-box">
                        <div><strong>Target Industry:</strong> ${escapeHtml(part.targetIndustry)}</div>
                        <div><strong>QA Spec:</strong> ${escapeHtml(part.testedSpec)}</div>
                        <div><strong>In Stock:</strong> ${part.availableQty} ${escapeHtml(part.unit)} (Min Order: ${part.minOrderQty})</div>
                      </div>
                    </div>

                    <div class="rate-price-pill">
                      <div>
                        <span style="font-size:0.75rem; color:var(--muted); display:block;">B2B Wholesale</span>
                        <span class="price-now">${formatMoney(part.pricePerUnit)}/${escapeHtml(part.unit)}</span>
                      </div>
                      <button type="button" class="btn btn-copper btn-sm open-rfq-btn" data-part-id="${escapeHtml(part.id)}">Request Quote</button>
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        </div>
      </section>
    `;
  }

  function renderTrackView() {
    return `
      <section class="section">
        <div class="container" style="max-width:860px;">
          <div class="section-head-center">
            <span class="eyebrow">Real-Time Pickup Status</span>
            <h1 class="section-title">Track Your Pickup &amp; Digital Scale Receipt</h1>
            <p class="section-subtitle">Try sample demo codes: <strong>PKP-1001</strong>, <strong>PKP-1002</strong>, or <strong>PKP-1003</strong>.</p>
          </div>

          <div class="panel-card" style="margin-bottom:22px;">
            <form id="track-form" class="filter-controls">
              <input type="text" id="track-query-input" class="input" style="flex:1;" placeholder="Enter Booking Code (e.g. PKP-1001) or Mobile Number" required />
              <button type="submit" class="btn btn-primary">Track Now</button>
            </form>
          </div>

          ${
            state.trackedPickups === null
              ? ''
              : state.trackedPickups.length === 0
              ? `<div class="panel-card"><p>No pickup bookings matched that Booking Code or Mobile Number.</p></div>`
              : state.trackedPickups
                  .map(
                    (p) => `
                  <div class="panel-card" style="margin-bottom:16px;">
                    <div class="rate-card-top">
                      <div>
                        <strong style="font-size:1.1rem; color:var(--teal-dark);">${escapeHtml(p.bookingCode)}</strong>
                        <span style="margin-left:8px; color:var(--muted); font-size:0.86rem;">${escapeHtml(p.city)} • ${escapeHtml(p.slotDate)} (${escapeHtml(p.slotWindow)})</span>
                      </div>
                      <span class="status-pill ${p.status === 'Paid & Completed' ? 'status-completed' : ''}">${escapeHtml(p.status)}</span>
                    </div>
                    <p style="margin:6px 0; font-size:0.9rem;"><strong>Seller:</strong> ${escapeHtml(p.sellerName)} (${escapeHtml(p.phone)}) — ${escapeHtml(p.address)}</p>
                    <p style="margin:6px 0 12px; font-size:0.86rem; color:var(--muted);"><strong>Crew / Hub Note:</strong> ${escapeHtml(p.crewNote)}</p>

                    <div class="table-wrap">
                      <table class="data-table">
                        <thead>
                          <tr>
                            <th>Item</th>
                            <th>Est. Qty</th>
                            <th>Digital Scale Qty</th>
                            <th>Rate</th>
                          </tr>
                        </thead>
                        <tbody>
                          ${p.items
                            .map(
                              (it) => `
                            <tr>
                              <td>${escapeHtml(it.name)}</td>
                              <td>${it.estQty} ${escapeHtml(it.unit)}</td>
                              <td>${it.actualQty !== null ? `<strong>${it.actualQty} ${escapeHtml(it.unit)}</strong>` : 'Pending weighing'}</td>
                              <td>${formatMoney(it.unitRate)}/${escapeHtml(it.unit)}</td>
                            </tr>
                          `
                            )
                            .join('')}
                        </tbody>
                      </table>
                    </div>

                    <div class="part-meta-box" style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:10px; margin-top:12px;">
                      <span><strong>Estimated Total:</strong> ${formatMoney(p.estimatedTotal)}</span>
                      <span><strong>Spare-Part Bonus:</strong> ${formatMoney(p.sparePartBonus)}</span>
                      <span><strong>Final Paid (${escapeHtml(p.payoutMethod)}):</strong> ${p.finalPayout !== null ? formatMoney(p.finalPayout) : 'Upon doorstep weighing'}</span>
                    </div>
                  </div>
                `
                  )
                  .join('')
          }
        </div>
      </section>
    `;
  }

  function renderAdminView() {
    if (!state.adminToken) {
      return `
        <section class="section">
          <div class="container" style="max-width:480px;">
            <div class="panel-card">
              <span class="eyebrow">Operations &amp; Sorting Hub</span>
              <h1 class="section-title" style="margin-bottom:10px;">Admin Hub Login</h1>
              <p class="section-subtitle" style="margin-bottom:16px;">
                Demo Credentials: <code>admin@puranakart.local</code> / <code>admin123</code>
              </p>
              <form id="admin-login-form" class="form-stack">
                <label>
                  <span>Admin Email</span>
                  <input type="email" id="admin-email" value="admin@puranakart.local" required />
                </label>
                <label>
                  <span>Password</span>
                  <input type="password" id="admin-password" value="admin123" required />
                </label>
                <button type="submit" class="btn btn-primary">Sign In to Operations Hub</button>
              </form>
            </div>
          </div>
        </section>
      `;
    }

    const stats = state.analytics || {};
    return `
      <section class="section">
        <div class="container">
          <div class="section-head">
            <div>
              <span class="eyebrow">Live Hub Control</span>
              <h1 class="section-title">Admin &amp; Sorting Hub Dashboard</h1>
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="admin-logout-btn">Sign Out</button>
          </div>

          <div class="kpi-grid">
            <div class="kpi-card"><span>Total Pickup Orders</span><strong>${stats.totalPickups || 0}</strong></div>
            <div class="kpi-card"><span>Total Seller Payouts</span><strong>${formatMoney(stats.totalSellerPaid || 0)}</strong></div>
            <div class="kpi-card"><span>B2B Spare-Part Stock Value</span><strong>${formatMoney(stats.totalSpareValue || 0)}</strong></div>
            <div class="kpi-card"><span>Factory RFQs (${stats.approvedRfqs || 0} Approved)</span><strong>${stats.activeRfqs || 0}</strong></div>
          </div>

          <div class="tabs-row">
            <button type="button" class="tab-pill admin-tab-btn ${state.adminTab === 'pickups' ? 'active' : ''}" data-tab="pickups">Pickup Dispatch &amp; Weighing</button>
            <button type="button" class="tab-pill admin-tab-btn ${state.adminTab === 'rates' ? 'active' : ''}" data-tab="rates">Manage Scrap Rates</button>
            <button type="button" class="tab-pill admin-tab-btn ${state.adminTab === 'spares' ? 'active' : ''}" data-tab="spares">Hub Spare-Parts Inventory</button>
            <button type="button" class="tab-pill admin-tab-btn ${state.adminTab === 'rfqs' ? 'active' : ''}" data-tab="rfqs">Factory RFQs (B2B)</button>
          </div>

          ${renderAdminTabContent()}
        </div>
      </section>
    `;
  }

  function renderAdminTabContent() {
    if (state.adminTab === 'pickups') {
      return `
        <div class="panel-card table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Seller &amp; City</th>
                <th>Items</th>
                <th>Status</th>
                <th>Spare Bonus (Rs.)</th>
                <th>Final Payout</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              ${state.adminPickups
                .map(
                  (p) => `
                <tr>
                  <td><strong>${escapeHtml(p.bookingCode)}</strong><br><small>${escapeHtml(p.slotDate)}</small></td>
                  <td>${escapeHtml(p.sellerName)}<br><small>${escapeHtml(p.phone)} • ${escapeHtml(p.city)}</small></td>
                  <td>${p.items.map((i) => `${escapeHtml(i.name)} (${i.estQty} ${escapeHtml(i.unit)})`).join('<br>')}</td>
                  <td>
                    <select class="admin-pkp-status" data-id="${escapeHtml(p.id)}">
                      ${['Scheduled', 'Crew Assigned', 'Weighed & Inspected', 'Paid & Completed', 'Cancelled']
                        .map((s) => `<option value="${s}" ${s === p.status ? 'selected' : ''}>${s}</option>`)
                        .join('')}
                    </select>
                  </td>
                  <td><input type="number" class="admin-pkp-bonus" data-id="${escapeHtml(p.id)}" value="${p.sparePartBonus || 0}" style="width:90px;" /></td>
                  <td>${p.finalPayout !== null ? formatMoney(p.finalPayout) : `Est. ${formatMoney(p.estimatedTotal)}`}</td>
                  <td><button type="button" class="btn btn-primary btn-sm admin-pkp-save" data-id="${escapeHtml(p.id)}">Save</button></td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    if (state.adminTab === 'rates') {
      return `
        <div class="two-col-layout">
          <div class="panel-card table-wrap">
            <h3 style="margin-top:0;">Live Rate Items</h3>
            <table class="data-table">
              <thead><tr><th>Item</th><th>Category</th><th>Live Rate (Rs.)</th><th>Save</th></tr></thead>
              <tbody>
                ${state.rates
                  .map(
                    (r) => `
                  <tr>
                    <td><strong>${escapeHtml(r.name)}</strong><br><small>Unit: /${escapeHtml(r.unit)}</small></td>
                    <td>${escapeHtml(r.category)}</td>
                    <td><input type="number" class="admin-rate-input" data-id="${escapeHtml(r.id)}" value="${r.currentRate}" style="width:95px;" /></td>
                    <td><button type="button" class="btn btn-copper btn-sm admin-rate-save" data-id="${escapeHtml(r.id)}">Update</button></td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>

          <div class="panel-card">
            <h3 style="margin-top:0;">Add New Scrap / Tool Item</h3>
            <form id="admin-add-rate-form" class="form-stack">
              <label><span>Item Name *</span><input type="text" id="new-rate-name" required placeholder="e.g. Heavy Electric Grinder" /></label>
              <label>
                <span>Category *</span>
                <select id="new-rate-cat">
                  <option>Newspapers</option>
                  <option>Books &amp; Pages</option>
                  <option>Boxes &amp; Packaging</option>
                  <option>Clothes &amp; Textiles</option>
                  <option>Tools &amp; Hardware</option>
                  <option>Electronics &amp; E-Waste</option>
                  <option>Home Appliances</option>
                  <option>Metals</option>
                  <option>Plastics</option>
                  <option>Vehicles &amp; Heavy Scrap</option>
                </select>
              </label>
              <div class="form-row-2">
                <label><span>Unit</span><select id="new-rate-unit"><option value="kg">per kg</option><option value="unit">per unit</option></select></label>
                <label><span>Current Rate (Rs.) *</span><input type="number" id="new-rate-price" required min="1" /></label>
              </div>
              <label><span>Max Spare-Part Bonus (Rs.)</span><input type="number" id="new-rate-bonus" value="0" min="0" /></label>
              <label><span>Factory Use Output</span><input type="text" id="new-rate-output" placeholder="e.g. Motor rewinding & steel foundries" /></label>
              <button type="submit" class="btn btn-primary">+ Publish New Rate</button>
            </form>
          </div>
        </div>
      `;
    }

    if (state.adminTab === 'spares') {
      return `
        <div class="two-col-layout">
          <div class="panel-card table-wrap">
            <h3 style="margin-top:0;">Hub Graded Spare Parts</h3>
            <table class="data-table">
              <thead><tr><th>SKU</th><th>Part / Material</th><th>Grade</th><th>Price</th><th>Stock</th></tr></thead>
              <tbody>
                ${state.spareParts
                  .map(
                    (s) => `
                  <tr>
                    <td><strong>${escapeHtml(s.sku)}</strong></td>
                    <td>${escapeHtml(s.title)}<br><small>${escapeHtml(s.targetIndustry)}</small></td>
                    <td>${escapeHtml(s.grade)}</td>
                    <td>${formatMoney(s.pricePerUnit)}/${escapeHtml(s.unit)}</td>
                    <td>${s.availableQty} ${escapeHtml(s.unit)}</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>

          <div class="panel-card">
            <h3 style="margin-top:0;">Add Extracted Spare Part</h3>
            <form id="admin-add-spare-form" class="form-stack">
              <label><span>Part / Feedstock Title *</span><input type="text" id="new-part-title" required placeholder="e.g. Tested 1HP Drill Armatures" /></label>
              <div class="form-row-2">
                <label><span>Grade</span><select id="new-part-grade"><option>Grade A</option><option>Grade B</option><option>Grade C</option></select></label>
                <label><span>Unit</span><select id="new-part-unit"><option value="unit">unit</option><option value="kg">kg</option></select></label>
              </div>
              <div class="form-row-2">
                <label><span>Wholesale Price (Rs.) *</span><input type="number" id="new-part-price" required min="1" /></label>
                <label><span>Stock Qty *</span><input type="number" id="new-part-qty" required min="1" /></label>
              </div>
              <label><span>Target Factory Industry</span><input type="text" id="new-part-industry" placeholder="Power tool assembly / Steel mill" /></label>
              <button type="submit" class="btn btn-copper">+ Add to B2B Catalog</button>
            </form>
          </div>
        </div>
      `;
    }

    return `
      <div class="panel-card table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>RFQ Code</th><th>Factory &amp; Contact</th><th>Requested Spare / Material</th><th>Qty &amp; City</th><th>Status</th><th>Update</th></tr>
          </thead>
          <tbody>
            ${state.adminRfqs
              .map(
                (r) => `
              <tr>
                <td><strong>${escapeHtml(r.rfqCode)}</strong></td>
                <td>${escapeHtml(r.companyName)}<br><small>${escapeHtml(r.contactPerson)} (${escapeHtml(r.phone)})</small></td>
                <td>${escapeHtml(r.partTitle)}<br><small>Target: ${formatMoney(r.targetPrice)}/${escapeHtml(r.unit)}</small></td>
                <td>${r.requestedQty} ${escapeHtml(r.unit)}<br><small>${escapeHtml(r.deliveryCity)}</small></td>
                <td>
                  <select class="admin-rfq-status" data-id="${escapeHtml(r.id)}">
                    ${['Under Review', 'Quoted', 'Approved & Dispatched', 'Rejected']
                      .map((s) => `<option value="${s}" ${s === r.status ? 'selected' : ''}>${s}</option>`)
                      .join('')}
                  </select>
                </td>
                <td><button type="button" class="btn btn-primary btn-sm admin-rfq-save" data-id="${escapeHtml(r.id)}">Save</button></td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function render() {
    if (state.view === 'home') root.innerHTML = renderHome();
    else if (state.view === 'rates') root.innerHTML = renderRatesView();
    else if (state.view === 'pickup') root.innerHTML = renderPickupView();
    else if (state.view === 'factories') root.innerHTML = renderFactoriesView();
    else if (state.view === 'track') root.innerHTML = renderTrackView();
    else if (state.view === 'admin') root.innerHTML = renderAdminView();
    bindViewEvents();
  }

  function bindViewEvents() {
    // Add rate to pickup bag
    document.querySelectorAll('.add-rate-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = state.rates.find((r) => r.id === btn.dataset.id);
        if (item) addToCart(item);
      });
    });

    // Hero phone submit
    const heroForm = document.getElementById('hero-pickup-form');
    if (heroForm) {
      heroForm.addEventListener('submit', (e) => {
        e.preventDefault();
        state.quickPhone = document.getElementById('hero-phone-input').value.trim();
        navigate('pickup');
      });
    }

    // Rates filters
    const searchInput = document.getElementById('rate-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', async (e) => {
        state.rateQuery = e.target.value;
        await loadRates();
        render();
        const el = document.getElementById('rate-search-input');
        if (el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
      });
    }

    const citySelect = document.getElementById('rate-city-select');
    if (citySelect) {
      citySelect.addEventListener('change', async (e) => {
        state.city = e.target.value;
        await loadRates();
        render();
      });
    }

    document.querySelectorAll('.rate-cat-tab').forEach((tab) => {
      tab.addEventListener('click', async () => {
        state.selectedCategory = tab.dataset.cat;
        await loadRates();
        render();
      });
    });

    const otpBtn = document.getElementById('otp-quick-btn');
    if (otpBtn) {
      otpBtn.addEventListener('click', async () => {
        const phone = prompt('Enter your mobile number for instant OTP login (demo):', state.quickPhone || '+923001234567');
        if (!phone) return;
        try {
          const res = await api('/api/auth/otp/request', {
            method: 'POST',
            body: JSON.stringify({ phone }),
          });
          const entered = prompt(`Demo OTP sent! Enter code (${res.demoOtp}):`, res.demoOtp);
          if (!entered) return;
          await api('/api/auth/otp/verify', {
            method: 'POST',
            body: JSON.stringify({ phone, code: entered }),
          });
          state.quickPhone = phone;
          showToast('Mobile verified! Neighborhood & spare-part bonus rates unlocked.');
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    // Pickup view events
    const quickAddBtn = document.getElementById('quick-add-rate-btn');
    if (quickAddBtn) {
      quickAddBtn.addEventListener('click', () => {
        const id = document.getElementById('quick-add-rate-select').value;
        const item = state.rates.find((r) => r.id === id);
        if (item) {
          addToCart(item);
          render();
        }
      });
    }

    document.querySelectorAll('.cart-qty-input').forEach((inp) => {
      inp.addEventListener('change', (e) => {
        const idx = Number(inp.dataset.idx);
        const val = Math.max(0.5, Number(e.target.value) || 1);
        if (state.cart[idx]) {
          state.cart[idx].estQty = val;
          render();
        }
      });
    });

    document.querySelectorAll('.cart-remove-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.idx);
        state.cart.splice(idx, 1);
        updateCartBadge();
        render();
      });
    });

    const bookingForm = document.getElementById('pickup-booking-form');
    if (bookingForm) {
      bookingForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (state.cart.length === 0) {
          showToast('Please add at least one item to your pickup bag first.');
          return;
        }
        try {
          const payload = {
            sellerName: document.getElementById('pkp-name').value.trim(),
            phone: document.getElementById('pkp-phone').value.trim(),
            city: document.getElementById('pkp-city').value,
            payoutMethod: document.getElementById('pkp-payout').value,
            address: document.getElementById('pkp-address').value.trim(),
            slotDate: document.getElementById('pkp-date').value,
            slotWindow: document.getElementById('pkp-slot').value,
            workingSparesIncluded: document.getElementById('pkp-spares-flag').checked,
            notes: document.getElementById('pkp-notes').value.trim(),
            items: state.cart.map((c) => ({ rateId: c.rateId, estQty: c.estQty })),
          };
          const res = await api('/api/pickups', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          state.lastBooking = res.pickup;
          state.cart = [];
          updateCartBadge();
          showToast(`Pickup ${res.pickup.bookingCode} scheduled!`);
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    document.querySelectorAll('.track-this-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const res = await api(`/api/pickups?code=${encodeURIComponent(btn.dataset.code)}`);
        state.trackedPickups = res.items;
        navigate('track');
      });
    });

    // Factories view events
    const spareSearch = document.getElementById('spare-search-input');
    if (spareSearch) {
      spareSearch.addEventListener('input', async (e) => {
        state.spareQuery = e.target.value;
        await loadSpareParts();
        render();
        const el = document.getElementById('spare-search-input');
        if (el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
      });
    }

    const gradeSelect = document.getElementById('spare-grade-select');
    if (gradeSelect) {
      gradeSelect.addEventListener('change', async (e) => {
        state.selectedGrade = e.target.value;
        await loadSpareParts();
        render();
      });
    }

    document.querySelectorAll('.spare-cat-tab').forEach((tab) => {
      tab.addEventListener('click', async () => {
        state.selectedSpareCat = tab.dataset.cat;
        await loadSpareParts();
        render();
      });
    });

    document.querySelectorAll('.open-rfq-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const part = state.spareParts.find((p) => p.id === btn.dataset.partId);
        if (!part) return;
        document.getElementById('rfq-part-id').value = part.id;
        document.getElementById('rfq-qty').value = part.minOrderQty;
        document.getElementById('rfq-qty').min = part.minOrderQty;
        document.getElementById('rfq-target-price').value = part.pricePerUnit;
        document.getElementById('rfq-part-banner').innerHTML = `
          <strong>${escapeHtml(part.sku)}</strong> — ${escapeHtml(part.title)}<br>
          <span>Wholesale Rate: <strong>${formatMoney(part.pricePerUnit)}/${escapeHtml(part.unit)}</strong> • Min Order: ${part.minOrderQty} ${escapeHtml(part.unit)}</span>
        `;
        document.getElementById('rfq-modal').classList.remove('hidden');
      });
    });

    // Track view events
    const trackForm = document.getElementById('track-form');
    if (trackForm) {
      trackForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const q = document.getElementById('track-query-input').value.trim();
        const isCode = /^pkp-/i.test(q);
        const param = isCode ? `code=${encodeURIComponent(q)}` : `phone=${encodeURIComponent(q)}`;
        try {
          const res = await api(`/api/pickups?${param}`);
          state.trackedPickups = res.items;
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    // Admin view events
    const adminLoginForm = document.getElementById('admin-login-form');
    if (adminLoginForm) {
      adminLoginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const res = await api('/api/auth/admin-login', {
            method: 'POST',
            body: JSON.stringify({
              email: document.getElementById('admin-email').value.trim(),
              password: document.getElementById('admin-password').value,
            }),
          });
          state.adminToken = res.token;
          localStorage.setItem('puranakart_admin_token', res.token);
          await Promise.all([loadAdminOperations(), loadAnalytics()]);
          showToast('Signed in to puranaKart Operations Hub.');
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    const logoutBtn = document.getElementById('admin-logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        state.adminToken = '';
        localStorage.removeItem('puranakart_admin_token');
        render();
      });
    }

    document.querySelectorAll('.admin-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.adminTab = btn.dataset.tab;
        render();
      });
    });

    document.querySelectorAll('.admin-pkp-save').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id;
        const status = document.querySelector(`.admin-pkp-status[data-id="${id}"]`).value;
        const sparePartBonus = Number(document.querySelector(`.admin-pkp-bonus[data-id="${id}"]`).value || 0);
        try {
          await api(`/api/pickups/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            admin: true,
            body: JSON.stringify({ status, sparePartBonus }),
          });
          await Promise.all([loadAdminOperations(), loadAnalytics()]);
          showToast('Pickup updated & payout calculated.');
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    document.querySelectorAll('.admin-rate-save').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id;
        const currentRate = Number(document.querySelector(`.admin-rate-input[data-id="${id}"]`).value);
        try {
          await api(`/api/rates/${encodeURIComponent(id)}`, {
            method: 'PUT',
            admin: true,
            body: JSON.stringify({ currentRate }),
          });
          await loadRates();
          showToast('Live scrap rate updated.');
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    const addRateForm = document.getElementById('admin-add-rate-form');
    if (addRateForm) {
      addRateForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api('/api/rates', {
            method: 'POST',
            admin: true,
            body: JSON.stringify({
              name: document.getElementById('new-rate-name').value.trim(),
              category: document.getElementById('new-rate-cat').value,
              unit: document.getElementById('new-rate-unit').value,
              currentRate: Number(document.getElementById('new-rate-price').value),
              spareBonusMax: Number(document.getElementById('new-rate-bonus').value || 0),
              factoryOutput: document.getElementById('new-rate-output').value.trim(),
            }),
          });
          await loadRates();
          showToast('New item published to live rate card.');
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    const addSpareForm = document.getElementById('admin-add-spare-form');
    if (addSpareForm) {
      addSpareForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await api('/api/spare-parts', {
            method: 'POST',
            admin: true,
            body: JSON.stringify({
              title: document.getElementById('new-part-title').value.trim(),
              grade: document.getElementById('new-part-grade').value,
              unit: document.getElementById('new-part-unit').value,
              pricePerUnit: Number(document.getElementById('new-part-price').value),
              availableQty: Number(document.getElementById('new-part-qty').value),
              targetIndustry: document.getElementById('new-part-industry').value.trim(),
            }),
          });
          await Promise.all([loadSpareParts(), loadAnalytics()]);
          showToast('New spare part added to Factory B2B Portal.');
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    document.querySelectorAll('.admin-rfq-save').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.id;
        const status = document.querySelector(`.admin-rfq-status[data-id="${id}"]`).value;
        try {
          await api(`/api/factory-rfqs/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            admin: true,
            body: JSON.stringify({ status }),
          });
          await Promise.all([loadAdminOperations(), loadSpareParts(), loadAnalytics()]);
          showToast('Factory RFQ status updated.');
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
    });

    // Global nav links inside rendered content
    root.querySelectorAll('[data-nav]').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        navigate(link.dataset.nav);
      });
    });
  }

  function initShell() {
    document.querySelectorAll('[data-nav]').forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        navigate(link.dataset.nav);
      });
    });

    document.getElementById('header-cart-btn').addEventListener('click', () => navigate('pickup'));
    document.getElementById('mobile-menu-btn').addEventListener('click', () => {
      document.getElementById('main-nav').classList.toggle('open');
    });

    document.getElementById('float-share-btn').addEventListener('click', () => {
      showToast('Link ready! Share puranaKart with sellers and factory buyers.');
    });

    const closeModal = () => document.getElementById('rfq-modal').classList.add('hidden');
    document.getElementById('rfq-modal-close').addEventListener('click', closeModal);
    document.getElementById('rfq-cancel-btn').addEventListener('click', closeModal);

    document.getElementById('rfq-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/factory-rfqs', {
          method: 'POST',
          body: JSON.stringify({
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
          }),
        });
        closeModal();
        document.getElementById('rfq-form').reset();
        showToast(`Factory RFQ ${res.rfq.rfqCode} submitted! Our B2B desk will contact you.`);
      } catch (err) {
        showToast(err.message);
      }
    });

    window.addEventListener('hashchange', () => {
      const target = (window.location.hash || '#home').replace('#', '');
      if (target !== state.view) navigate(target);
    });

    const initial = (window.location.hash || '#home').replace('#', '');
    navigate(initial || 'home');
  }

  initShell();
})();
