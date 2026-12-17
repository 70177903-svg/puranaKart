const config = require('../config');
const { sendJson, sendError, parseJsonBody } = require('../utils/http');
const {
  signToken,
  verifyToken,
  getBearerToken,
  issueOtp,
  verifyOtp,
} = require('../utils/auth');

function normalizePhone(phone) {
  return String(phone || '').replace(/[\s()-]/g, '').trim();
}

function requireAdmin(req, res) {
  const token = getBearerToken(req);
  const user = verifyToken(token);
  if (!user || user.role !== 'admin') {
    sendError(res, 401, 'Admin authentication required.');
    return null;
  }
  return user;
}

function computeZoneMultiplier(city) {
  const map = {
    'All Cities': 1,
    Lahore: 1,
    Karachi: 1.04,
    'Islamabad / Rawalpindi': 1.02,
    Faisalabad: 1.01,
    Sialkot: 1.03,
  };
  return map[city] || 1;
}

function createApiHandler(store) {
  return async function handleApi(req, res, parsedUrl) {
    const pathname = parsedUrl.pathname;
    const method = req.method.toUpperCase();

    try {
      // 1. Health & Meta
      if (pathname === '/api/health' && method === 'GET') {
        const db = store.read();
        return sendJson(res, 200, {
          ok: true,
          service: db.meta.brandName,
          theme: config.THEME,
          counts: {
            rates: db.rates.length,
            spareParts: db.spareParts.length,
            pickups: db.pickups.length,
            rfqs: db.rfqs.length,
          },
        });
      }

      // 2. Auth: Admin Login & Seller OTP
      if (pathname === '/api/auth/admin-login' && method === 'POST') {
        const body = await parseJsonBody(req);
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        if (email !== config.ADMIN_EMAIL.toLowerCase() || password !== config.ADMIN_PASSWORD) {
          return sendError(res, 401, 'Invalid admin email or password.');
        }
        const token = signToken({ role: 'admin', email });
        return sendJson(res, 200, {
          ok: true,
          token,
          user: { role: 'admin', email, name: 'Hub Operations Admin' },
        });
      }

      if (pathname === '/api/auth/otp/request' && method === 'POST') {
        const body = await parseJsonBody(req);
        const phone = normalizePhone(body.phone);
        if (phone.length < 7) {
          return sendError(res, 400, 'Please enter a valid mobile number.');
        }
        const demoOtp = issueOtp(phone);
        return sendJson(res, 200, {
          ok: true,
          phone,
          message: 'Verification OTP sent.',
          demoOtp,
        });
      }

      if (pathname === '/api/auth/otp/verify' && method === 'POST') {
        const body = await parseJsonBody(req);
        const phone = normalizePhone(body.phone);
        const code = String(body.code || '').trim();
        if (!verifyOtp(phone, code)) {
          return sendError(res, 401, 'Invalid or expired OTP code.');
        }
        const token = signToken({ role: 'seller', phone });
        return sendJson(res, 200, {
          ok: true,
          token,
          user: { role: 'seller', phone },
        });
      }

      // 3. Scrap Rates Catalog
      if (pathname === '/api/rates' && method === 'GET') {
        const db = store.read();
        const category = parsedUrl.searchParams.get('category') || '';
        const q = (parsedUrl.searchParams.get('q') || '').trim().toLowerCase();
        const city = parsedUrl.searchParams.get('city') || 'All Cities';
        const popularOnly = parsedUrl.searchParams.get('popular') === 'true';
        const multiplier = computeZoneMultiplier(city);

        let items = db.rates.map((r) => ({
          ...r,
          effectiveRate: Math.round(r.currentRate * multiplier),
          city,
        }));

        if (category && category !== 'All') {
          items = items.filter((r) => r.category === category);
        }
        if (popularOnly) {
          items = items.filter((r) => r.popular);
        }
        if (q) {
          items = items.filter(
            (r) =>
              r.name.toLowerCase().includes(q) ||
              r.category.toLowerCase().includes(q) ||
              (r.note && r.note.toLowerCase().includes(q)) ||
              (r.factoryOutput && r.factoryOutput.toLowerCase().includes(q))
          );
        }

        const categories = ['All', ...new Set(db.rates.map((r) => r.category))];
        return sendJson(res, 200, {
          ok: true,
          currency: config.CURRENCY_SYMBOL,
          city,
          zones: db.zones,
          categories,
          items,
        });
      }

      if (pathname === '/api/rates' && method === 'POST') {
        if (!requireAdmin(req, res)) return;
        const body = await parseJsonBody(req);
        const name = String(body.name || '').trim();
        const category = String(body.category || '').trim();
        const unit = body.unit === 'unit' ? 'unit' : 'kg';
        const currentRate = Number(body.currentRate);
        const baseRate = Number(body.baseRate || Math.round(currentRate * 0.85));
        const spareBonusMax = Math.max(0, Number(body.spareBonusMax || 0));

        if (!name || !category || !Number.isFinite(currentRate) || currentRate <= 0) {
          return sendError(res, 400, 'Name, category, and a positive currentRate are required.');
        }

        const created = store.update((db) => {
          const seq = db.meta.nextRateSeq++;
          const newRate = {
            id: `rate-${seq}`,
            name,
            category,
            unit,
            baseRate,
            currentRate,
            spareBonusMax,
            badge: String(body.badge || 'Updated').trim(),
            note: String(body.note || '').trim(),
            factoryOutput: String(body.factoryOutput || 'Sorted industrial feedstock').trim(),
            iconKey: String(body.iconKey || 'tools').trim(),
            popular: Boolean(body.popular),
          };
          db.rates.unshift(newRate);
          return newRate;
        });

        return sendJson(res, 201, { ok: true, item: created });
      }

      const rateMatch = pathname.match(/^\/api\/rates\/([^/]+)$/);
      if (rateMatch && (method === 'PUT' || method === 'PATCH')) {
        if (!requireAdmin(req, res)) return;
        const rateId = decodeURIComponent(rateMatch[1]);
        const body = await parseJsonBody(req);
        const updated = store.update((db) => {
          const idx = db.rates.findIndex((r) => r.id === rateId);
          if (idx === -1) return null;
          const prev = db.rates[idx];
          const next = {
            ...prev,
            name: body.name !== undefined ? String(body.name).trim() : prev.name,
            category: body.category !== undefined ? String(body.category).trim() : prev.category,
            unit: body.unit === 'unit' || body.unit === 'kg' ? body.unit : prev.unit,
            baseRate: body.baseRate !== undefined ? Number(body.baseRate) : prev.baseRate,
            currentRate: body.currentRate !== undefined ? Number(body.currentRate) : prev.currentRate,
            spareBonusMax:
              body.spareBonusMax !== undefined ? Math.max(0, Number(body.spareBonusMax)) : prev.spareBonusMax,
            badge: body.badge !== undefined ? String(body.badge).trim() : prev.badge,
            note: body.note !== undefined ? String(body.note).trim() : prev.note,
            factoryOutput:
              body.factoryOutput !== undefined ? String(body.factoryOutput).trim() : prev.factoryOutput,
            popular: body.popular !== undefined ? Boolean(body.popular) : prev.popular,
          };
          db.rates[idx] = next;
          return next;
        });
        if (!updated) return sendError(res, 404, 'Rate item not found.');
        return sendJson(res, 200, { ok: true, item: updated });
      }

      if (rateMatch && method === 'DELETE') {
        if (!requireAdmin(req, res)) return;
        const rateId = decodeURIComponent(rateMatch[1]);
        const removed = store.update((db) => {
          const idx = db.rates.findIndex((r) => r.id === rateId);
          if (idx === -1) return null;
          return db.rates.splice(idx, 1)[0];
        });
        if (!removed) return sendError(res, 404, 'Rate item not found.');
        return sendJson(res, 200, { ok: true, deleted: removed });
      }

      // 4. Pickups (Schedule & Track)
      if (pathname === '/api/pickups' && method === 'GET') {
        const db = store.read();
        const token = getBearerToken(req);
        const user = verifyToken(token);
        const code = (parsedUrl.searchParams.get('code') || '').trim().toUpperCase();
        const phone = normalizePhone(parsedUrl.searchParams.get('phone') || '');

        if (user && user.role === 'admin') {
          return sendJson(res, 200, { ok: true, items: db.pickups });
        }

        if (!code && !phone) {
          return sendError(res, 400, 'Provide booking code or mobile number to look up pickups.');
        }

        const matches = db.pickups.filter((p) => {
          if (code && p.bookingCode.toUpperCase() === code) return true;
          if (phone && normalizePhone(p.phone).endsWith(phone.slice(-10))) return true;
          return false;
        });

        return sendJson(res, 200, { ok: true, items: matches });
      }

      if (pathname === '/api/pickups' && method === 'POST') {
        const body = await parseJsonBody(req);
        const sellerName = String(body.sellerName || '').trim();
        const phone = normalizePhone(body.phone);
        const city = String(body.city || 'Lahore').trim();
        const address = String(body.address || '').trim();
        const slotDate = String(body.slotDate || '').trim();
        const slotWindow = String(body.slotWindow || '11:00 AM - 01:00 PM').trim();
        const payoutMethod = String(body.payoutMethod || 'Cash').trim();
        const workingSparesIncluded = Boolean(body.workingSparesIncluded);
        const rawItems = Array.isArray(body.items) ? body.items : [];

        if (!sellerName || phone.length < 7 || !address || !slotDate || rawItems.length === 0) {
          return sendError(
            res,
            400,
            'Seller name, valid phone, address, slot date, and at least one scrap item are required.'
          );
        }

        const created = store.update((db) => {
          const multiplier = computeZoneMultiplier(city);
          const resolvedItems = [];
          let estimatedTotal = 0;
          let maxBonus = 0;

          for (const entry of rawItems) {
            const rate = db.rates.find((r) => r.id === entry.rateId);
            const qty = Number(entry.estQty);
            if (!rate || !Number.isFinite(qty) || qty <= 0) continue;
            const unitRate = Math.round(rate.currentRate * multiplier);
            estimatedTotal += Math.round(unitRate * qty);
            if (workingSparesIncluded && rate.spareBonusMax > 0) {
              maxBonus += Math.round(rate.spareBonusMax * Math.min(qty, 5));
            }
            resolvedItems.push({
              rateId: rate.id,
              name: rate.name,
              unit: rate.unit,
              estQty: qty,
              actualQty: null,
              unitRate,
            });
          }

          if (resolvedItems.length === 0) {
            return null;
          }

          const seq = db.meta.nextPickupSeq++;
          const now = new Date().toISOString();
          const pickup = {
            id: `pkp-${Date.now()}`,
            bookingCode: `PKP-${seq}`,
            sellerName,
            phone,
            city,
            address,
            slotDate,
            slotWindow,
            payoutMethod,
            workingSparesIncluded,
            status: 'Scheduled',
            items: resolvedItems,
            estimatedTotal,
            sparePartBonus: workingSparesIncluded ? Math.round(maxBonus * 0.5) : 0,
            finalPayout: null,
            crewNote: String(body.notes || 'Pending crew assignment & digital scale inspection.').trim(),
            createdAt: now,
            updatedAt: now,
          };

          db.pickups.unshift(pickup);
          return pickup;
        });

        if (!created) {
          return sendError(res, 400, 'No valid scrap items with positive quantity were provided.');
        }

        return sendJson(res, 201, { ok: true, pickup: created });
      }

      const pickupMatch = pathname.match(/^\/api\/pickups\/([^/]+)$/);
      if (pickupMatch && method === 'PATCH') {
        if (!requireAdmin(req, res)) return;
        const idOrCode = decodeURIComponent(pickupMatch[1]);
        const body = await parseJsonBody(req);

        const updated = store.update((db) => {
          const idx = db.pickups.findIndex(
            (p) => p.id === idOrCode || p.bookingCode.toUpperCase() === idOrCode.toUpperCase()
          );
          if (idx === -1) return null;
          const prev = db.pickups[idx];
          const allowedStatuses = [
            'Scheduled',
            'Crew Assigned',
            'Weighed & Inspected',
            'Paid & Completed',
            'Cancelled',
          ];
          const status = allowedStatuses.includes(body.status) ? body.status : prev.status;
          const sparePartBonus =
            body.sparePartBonus !== undefined ? Math.max(0, Number(body.sparePartBonus)) : prev.sparePartBonus;

          let nextItems = prev.items;
          if (Array.isArray(body.actualWeights)) {
            nextItems = prev.items.map((item) => {
              const found = body.actualWeights.find((w) => w.rateId === item.rateId);
              if (!found || !Number.isFinite(Number(found.actualQty))) return item;
              return { ...item, actualQty: Number(found.actualQty) };
            });
          }

          let finalPayout = prev.finalPayout;
          if (body.finalPayout !== undefined && body.finalPayout !== null && body.finalPayout !== '') {
            finalPayout = Math.max(0, Number(body.finalPayout));
          } else if (status === 'Paid & Completed' || status === 'Weighed & Inspected') {
            const baseSum = nextItems.reduce(
              (sum, it) => sum + Math.round((it.actualQty ?? it.estQty) * it.unitRate),
              0
            );
            finalPayout = baseSum + sparePartBonus;
          }

          const next = {
            ...prev,
            status,
            items: nextItems,
            sparePartBonus,
            finalPayout,
            crewNote: body.crewNote !== undefined ? String(body.crewNote).trim() : prev.crewNote,
            updatedAt: new Date().toISOString(),
          };
          db.pickups[idx] = next;
          return next;
        });

        if (!updated) return sendError(res, 404, 'Pickup order not found.');
        return sendJson(res, 200, { ok: true, pickup: updated });
      }

      // 5. Factory Spare Parts & Industrial Raw Material Catalog
      if (pathname === '/api/spare-parts' && method === 'GET') {
        const db = store.read();
        const grade = parsedUrl.searchParams.get('grade') || '';
        const category = parsedUrl.searchParams.get('category') || '';
        const q = (parsedUrl.searchParams.get('q') || '').trim().toLowerCase();

        let items = [...db.spareParts];
        if (grade && grade !== 'All') {
          items = items.filter((p) => p.grade === grade);
        }
        if (category && category !== 'All') {
          items = items.filter((p) => p.category === category);
        }
        if (q) {
          items = items.filter(
            (p) =>
              p.title.toLowerCase().includes(q) ||
              p.sku.toLowerCase().includes(q) ||
              p.targetIndustry.toLowerCase().includes(q) ||
              p.sourceOrigin.toLowerCase().includes(q)
          );
        }

        const categories = ['All', ...new Set(db.spareParts.map((p) => p.category))];
        return sendJson(res, 200, {
          ok: true,
          currency: config.CURRENCY_SYMBOL,
          categories,
          grades: ['All', 'Grade A', 'Grade B', 'Grade C'],
          items,
        });
      }

      if (pathname === '/api/spare-parts' && method === 'POST') {
        if (!requireAdmin(req, res)) return;
        const body = await parseJsonBody(req);
        const title = String(body.title || '').trim();
        const category = String(body.category || 'Motors & Mechanical').trim();
        const grade = ['Grade A', 'Grade B', 'Grade C'].includes(body.grade) ? body.grade : 'Grade A';
        const pricePerUnit = Number(body.pricePerUnit);
        const availableQty = Number(body.availableQty);

        if (!title || !Number.isFinite(pricePerUnit) || pricePerUnit <= 0 || !Number.isFinite(availableQty)) {
          return sendError(res, 400, 'Title, valid pricePerUnit, and availableQty are required.');
        }

        const created = store.update((db) => {
          const seq = db.meta.nextPartSeq++;
          const part = {
            id: `part-${seq}`,
            sku: String(body.sku || `SP-HUB-${300 + seq}`).trim().toUpperCase(),
            title,
            category,
            grade,
            sourceOrigin: String(body.sourceOrigin || 'Extracted & tested at puranaKart Sorting Hub').trim(),
            targetIndustry: String(body.targetIndustry || 'Manufacturing & Industrial Plants').trim(),
            unit: body.unit === 'kg' ? 'kg' : 'unit',
            pricePerUnit,
            availableQty: Math.max(0, availableQty),
            minOrderQty: Math.max(1, Number(body.minOrderQty || 1)),
            testedSpec: String(body.testedSpec || 'Inspected & graded by hub engineers').trim(),
          };
          db.spareParts.unshift(part);
          return part;
        });

        return sendJson(res, 201, { ok: true, item: created });
      }

      // 6. Factory RFQs / Bulk Supply Inquiries
      if (pathname === '/api/factory-rfqs' && method === 'GET') {
        if (!requireAdmin(req, res)) return;
        const db = store.read();
        return sendJson(res, 200, { ok: true, items: db.rfqs });
      }

      if (pathname === '/api/factory-rfqs' && method === 'POST') {
        const body = await parseJsonBody(req);
        const companyName = String(body.companyName || '').trim();
        const contactPerson = String(body.contactPerson || '').trim();
        const phone = normalizePhone(body.phone);
        const email = String(body.email || '').trim();
        const industryType = String(body.industryType || '').trim();
        const partId = String(body.partId || '').trim();
        const requestedQty = Number(body.requestedQty);
        const deliveryCity = String(body.deliveryCity || 'Lahore').trim();

        if (!companyName || !contactPerson || phone.length < 7 || !partId || !Number.isFinite(requestedQty) || requestedQty <= 0) {
          return sendError(
            res,
            400,
            'Company name, contact person, valid phone, part selection, and positive quantity are required.'
          );
        }

        const created = store.update((db) => {
          const part = db.spareParts.find((p) => p.id === partId);
          if (!part) return null;
          const seq = db.meta.nextRfqSeq++;
          const rfq = {
            id: `rfq-${Date.now()}`,
            rfqCode: `RFQ-${seq}`,
            companyName,
            contactPerson,
            phone,
            email,
            industryType: industryType || 'Manufacturing Industry',
            partId: part.id,
            partTitle: part.title,
            requestedQty,
            unit: part.unit,
            targetPrice: Number(body.targetPrice || part.pricePerUnit),
            deliveryCity,
            notes: String(body.notes || '').trim(),
            status: 'Under Review',
            createdAt: new Date().toISOString(),
          };
          db.rfqs.unshift(rfq);
          return rfq;
        });

        if (!created) return sendError(res, 404, 'Selected spare part was not found.');
        return sendJson(res, 201, { ok: true, rfq: created });
      }

      const rfqMatch = pathname.match(/^\/api\/factory-rfqs\/([^/]+)$/);
      if (rfqMatch && method === 'PATCH') {
        if (!requireAdmin(req, res)) return;
        const rfqId = decodeURIComponent(rfqMatch[1]);
        const body = await parseJsonBody(req);
        const allowed = ['Under Review', 'Quoted', 'Approved & Dispatched', 'Rejected'];
        if (!allowed.includes(body.status)) {
          return sendError(res, 400, 'Invalid RFQ status.');
        }

        const updated = store.update((db) => {
          const idx = db.rfqs.findIndex((r) => r.id === rfqId || r.rfqCode === rfqId);
          if (idx === -1) return null;
          const rfq = db.rfqs[idx];
          if (body.status === 'Approved & Dispatched' && rfq.status !== 'Approved & Dispatched') {
            const part = db.spareParts.find((p) => p.id === rfq.partId);
            if (part) {
              part.availableQty = Math.max(0, part.availableQty - rfq.requestedQty);
            }
          }
          rfq.status = body.status;
          return rfq;
        });

        if (!updated) return sendError(res, 404, 'RFQ not found.');
        return sendJson(res, 200, { ok: true, rfq: updated });
      }

      // 7. Hub Analytics (Public summary + Admin detailed)
      if (pathname === '/api/analytics' && method === 'GET') {
        const db = store.read();
        const completedPickups = db.pickups.filter((p) => p.status === 'Paid & Completed');
        const totalSellerPaid = completedPickups.reduce((acc, p) => acc + (p.finalPayout || p.estimatedTotal), 0);
        const totalSpareValue = db.spareParts.reduce(
          (acc, s) => acc + s.pricePerUnit * s.availableQty,
          0
        );
        const approvedRfqs = db.rfqs.filter((r) => r.status === 'Approved & Dispatched').length;

        return sendJson(res, 200, {
          ok: true,
          stats: {
            totalCategories: new Set(db.rates.map((r) => r.category)).size,
            totalRateItems: db.rates.length,
            totalPickups: db.pickups.length,
            completedPickups: completedPickups.length,
            totalSellerPaid,
            sparePartSkus: db.spareParts.length,
            totalSpareValue,
            activeRfqs: db.rfqs.length,
            approvedRfqs,
          },
        });
      }

      return sendError(res, 404, `API route not found: ${method} ${pathname}`);
    } catch (err) {
      if (err.message === 'INVALID_JSON') {
        return sendError(res, 400, 'Malformed JSON request body.');
      }
      if (err.message === 'PAYLOAD_TOO_LARGE') {
        return sendError(res, 413, 'Request body exceeds 1 MB limit.');
      }
      return sendError(res, 500, 'Internal server error.');
    }
  };
}

module.exports = { createApiHandler };
