import type { D1Database } from '@cloudflare/workers-types';
import { Hono } from 'hono';
import { randomHex, randomSixDigitCode, sha256Hex, timingSafeEqualStr } from './crypto.ts';
import {
  DEMAND_FREE_LEADS_LIMIT,
  DEMAND_MAX_RESPONSES,
  DEMAND_TAG_SET,
  diffIsoDays,
  safeJsonParseArray,
  slugifyBase,
} from './helpers.ts';
import { sendCloudflareEmail, sendCloudflareSms } from './mailer.ts';
import { safeExternalUrl } from './security.ts';
import type { CloudflareEnv } from './types.ts';

export const demandRoutes = new Hono<{ Bindings: CloudflareEnv }>();

async function serializePublicDemandD1(
  db: D1Database,
  row: Record<string, unknown>,
  includeDemoTokens = false
) {
  const demandId = Number(row.id);
  const [offersCnt, dispatchesCnt] = await Promise.all([
    db
      .prepare(`SELECT COUNT(*) as cnt FROM demand_offers WHERE demand_id = ?`)
      .bind(demandId)
      .first<{ cnt: number }>(),
    db
      .prepare(`SELECT COUNT(*) as cnt FROM demand_dispatches WHERE demand_id = ?`)
      .bind(demandId)
      .first<{ cnt: number }>(),
  ]);

  let demoDispatchToken: string | undefined;
  if (includeDemoTokens && String(row.status) === 'open') {
    const firstPending = await db
      .prepare(
        `SELECT dispatch_token FROM demand_dispatches
         WHERE demand_id = ? AND responded_at IS NULL
         ORDER BY id ASC LIMIT 1`
      )
      .bind(demandId)
      .first<{ dispatch_token: string }>();
    if (firstPending) demoDispatchToken = firstPending.dispatch_token;
  }

  return {
    id: demandId,
    region: String(row.region),
    date_from: String(row.date_from),
    date_to: String(row.date_to),
    nights: Number(row.nights),
    guests_count: Number(row.guests_count),
    pets_count: Number(row.pets_count || 0),
    budget_czk: Number(row.budget_czk),
    tags: safeJsonParseArray(row.tags_json),
    note: String(row.note || ''),
    status: String(row.status),
    responses_count: Number(offersCnt?.cnt || 0),
    max_responses: Number(row.max_responses || DEMAND_MAX_RESPONSES),
    matched_owners_count: Number(dispatchesCnt?.cnt || 0),
    created_at: String(row.created_at),
    ...(demoDispatchToken ? { demo_dispatch_token: demoDispatchToken } : {}),
  };
}

function getOwnerMonetizationState(propRow: Record<string, unknown>) {
  const plan = String(propRow.demand_plan || 'free');
  const freeLeadsUsed = Number(propRow.free_leads_used || 0);
  const leadCredits = Number(propRow.lead_credits || 0);
  const annualPassUntil = propRow.annual_pass_until ? String(propRow.annual_pass_until) : null;
  const hasAnnualPass = Boolean(
    plan === 'annual' && annualPassUntil && new Date(annualPassUntil).getTime() > Date.now()
  );
  const freeRemaining = Math.max(0, DEMAND_FREE_LEADS_LIMIT - freeLeadsUsed);
  const canRespondFree = freeRemaining > 0;
  const canRespond = hasAnnualPass || canRespondFree || leadCredits > 0;
  return {
    plan: hasAnnualPass ? 'annual' : leadCredits > 0 ? 'credits' : 'free',
    free_leads_used: freeLeadsUsed,
    free_leads_limit: DEMAND_FREE_LEADS_LIMIT,
    free_leads_remaining: freeRemaining,
    lead_credits: leadCredits,
    annual_pass_until: annualPassUntil,
    can_respond: canRespond,
    paywall_required: !canRespond,
  };
}

// GET /api/demands
demandRoutes.get('/api/demands', async (c) => {
  const regionFilter = (c.req.query('region') || '').trim();
  const tagFilter = (c.req.query('tag') || '').trim();
  const statusFilter = (c.req.query('status') || 'all').trim();

  const clauses: string[] = [`status IN ('open', 'closed', 'matched')`];
  const binds: unknown[] = [];

  if (regionFilter && regionFilter !== 'all') {
    clauses.push('region = ?');
    binds.push(regionFilter);
  }
  if (statusFilter === 'open') {
    clauses.push(`status = 'open'`);
  }

  const rowsRes = await c.env.DB.prepare(
    `SELECT * FROM demands WHERE ${clauses.join(' AND ')}
     ORDER BY CASE WHEN status = 'open' THEN 0 ELSE 1 END, id DESC
     LIMIT 40`
  )
    .bind(...binds)
    .all<Record<string, unknown>>();

  let demands = await Promise.all(
    (rowsRes.results || []).map((r) => serializePublicDemandD1(c.env.DB, r, true))
  );
  if (tagFilter) {
    demands = demands.filter((d) => d.tags.includes(tagFilter));
  }

  const [statsRow, ownersRow] = await Promise.all([
    c.env.DB.prepare(
      `SELECT
        SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) as open_count,
        SUM(CASE WHEN status IN ('open', 'closed', 'matched') THEN budget_czk ELSE 0 END) as total_budget_czk
       FROM demands`
    ).first<{ open_count: number | null; total_budget_czk: number | null }>(),
    c.env.DB.prepare(`SELECT COUNT(*) as cnt FROM properties`).first<{ cnt: number }>(),
  ]);

  return c.json({
    demands,
    stats: {
      open_count: Number(statsRow?.open_count || 0),
      total_budget_czk: Number(statsRow?.total_budget_czk || 0),
      active_owners_count: Number(ownersRow?.cnt || 0),
    },
  });
});

// POST /api/demands
demandRoutes.post('/api/demands', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const region = String(body.region || '').trim();
  const dateFrom = String(body.date_from || '').trim().slice(0, 10);
  const dateTo = String(body.date_to || '').trim().slice(0, 10);
  const guestsCount = Math.round(Number(body.guests_count || 0));
  const petsCount = Math.max(0, Math.min(10, Math.round(Number(body.pets_count || 0))));
  const budgetCzk = Math.round(Number(body.budget_czk || 0));
  const rawTags = Array.isArray(body.tags) ? body.tags.map(String) : [];
  const tags = rawTags.filter((t) => DEMAND_TAG_SET.has(t)).slice(0, 8);
  const note = String(body.note || '').trim().slice(0, 500);
  const guestName = String(body.guest_name || '').trim().slice(0, 80);
  const guestEmail = String(body.guest_email || '').trim().toLowerCase().slice(0, 120);
  const guestPhone = String(body.guest_phone || '').trim().slice(0, 30);

  if (!region) return c.json({ error: 'Vyberte lokalitu nebo kraj.' }, 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
    return c.json({ error: 'Vyberte platný termín pobytu.' }, 400);
  }
  const nights = diffIsoDays(dateFrom, dateTo);
  if (nights < 1 || nights > 30) {
    return c.json({ error: 'Termín musí mít 1 až 30 nocí.' }, 400);
  }
  if (!Number.isFinite(guestsCount) || guestsCount < 1 || guestsCount > 60) {
    return c.json({ error: 'Zadejte platný počet osob (1 až 60).' }, 400);
  }
  if (!Number.isFinite(budgetCzk) || budgetCzk < 1500 || budgetCzk > 500000) {
    return c.json({ error: 'Zadejte orientační rozpočet (min. 1 500 Kč).' }, 400);
  }
  if (guestName.length < 2 || !guestEmail.includes('@') || guestPhone.length < 7) {
    return c.json({ error: 'Vyplňte jméno, platný e-mail a telefon pro ověření.' }, 400);
  }

  const code = randomSixDigitCode();
  const codeHash = await sha256Hex(`zain-verify:${code}`);
  const verifyExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const guestToken = randomHex(20);

  const inserted = await c.env.DB.prepare(
    `INSERT INTO demands (
      region, date_from, date_to, nights, guests_count, pets_count, budget_czk,
      tags_json, note, guest_name, guest_email, guest_phone,
      verify_code_hash, verify_attempts, verify_expires_at, status, max_responses, guest_token
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'pending_verification', ?, ?)`
  )
    .bind(
      region,
      dateFrom,
      dateTo,
      nights,
      guestsCount,
      petsCount,
      budgetCzk,
      JSON.stringify(tags),
      note,
      guestName,
      guestEmail,
      guestPhone,
      codeHash,
      verifyExpiresAt,
      DEMAND_MAX_RESPONSES,
      guestToken
    )
    .run();

  const demandId = Number(inserted.meta.last_row_id);

  await Promise.all([
    sendCloudflareEmail(c.env, {
      to: guestEmail,
      subject: `Ověřovací kód pro poptávku na zain.cz: ${code}`,
      body: `Dobrý den ${guestName},\n\nváš 6místný ověřovací kód pro rozeslání poptávky (${region}, ${guestsCount} osob) je: ${code}.\nKód platí 15 minut.`,
    }),
    sendCloudflareSms(c.env, {
      phone: guestPhone,
      text: `zain.cz: Overovaci kod pro vasi poptavku je ${code} (plati 15 min).`,
    }),
  ]);

  const hasLiveEmail = Boolean((c.env.RESEND_API_KEY || '').trim());
  return c.json(
    {
      demand_id: demandId,
      guest_token: guestToken,
      verify_expires_at: verifyExpiresAt,
      ...(hasLiveEmail ? {} : { demo_verification_code: code }),
      message: 'Poslali jsme vám 6místný ověřovací kód. Po jeho zadání rozešleme poptávku jen vhodným majitelům.',
    },
    201
  );
});

// POST /api/demands/:id/verify
demandRoutes.post('/api/demands/:id/verify', async (c) => {
  const demandId = Number(c.req.param('id'));
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const code = String(body.code || '').replace(/\s+/g, '');
  if (!Number.isFinite(demandId) || !/^\d{6}$/.test(code)) {
    return c.json({ error: 'Zadejte platný 6místný ověřovací kód.' }, 400);
  }

  const demand = await c.env.DB.prepare(`SELECT * FROM demands WHERE id = ?`)
    .bind(demandId)
    .first<Record<string, unknown>>();
  if (!demand) return c.json({ error: 'Poptávka nebyla nalezena.' }, 404);

  if (String(demand.status) !== 'pending_verification') {
    return c.json({
      ok: true,
      already_verified: true,
      guest_token: String(demand.guest_token),
    });
  }

  if (Number(demand.verify_attempts || 0) >= 5) {
    return c.json({ error: 'Příliš mnoho chybných pokusů. Odešlete prosím novou poptávku.' }, 429);
  }
  if (new Date(String(demand.verify_expires_at)).getTime() < Date.now()) {
    return c.json({ error: 'Platnost kódu vypršela. Odešlete prosím novou poptávku.' }, 410);
  }

  const incomingHash = await sha256Hex(`zain-verify:${code}`);
  if (!timingSafeEqualStr(incomingHash, String(demand.verify_code_hash || ''))) {
    await c.env.DB.prepare(`UPDATE demands SET verify_attempts = verify_attempts + 1 WHERE id = ?`)
      .bind(demandId)
      .run();
    return c.json({ error: 'Nesprávný kód. Zkontrolujte 6místné číslo a zkuste to znovu.' }, 400);
  }

  const nowIso = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE demands SET status = 'open', verified_at = ? WHERE id = ?`
  )
    .bind(nowIso, demandId)
    .run();

  // Smart matching: filter properties by region and capacity (fallback to broader capacity if region has few)
  const region = String(demand.region);
  const guestsCount = Number(demand.guests_count);
  let matchedProps = (
    await c.env.DB.prepare(
      `SELECT * FROM properties WHERE region = ? AND capacity >= ? ORDER BY id ASC LIMIT 25`
    )
      .bind(region, guestsCount)
      .all<Record<string, unknown>>()
  ).results || [];

  if (matchedProps.length === 0) {
    matchedProps = (
      await c.env.DB.prepare(
        `SELECT * FROM properties WHERE capacity >= ? ORDER BY id ASC LIMIT 12`
      )
        .bind(guestsCount)
        .all<Record<string, unknown>>()
    ).results || [];
  }

  const tags = safeJsonParseArray(demand.tags_json);
  const demoOwnerLinks: { property_name: string; dispatch_token: string }[] = [];

  for (const prop of matchedProps) {
    const dispatchToken = randomHex(24);
    await c.env.DB.prepare(
      `INSERT OR IGNORE INTO demand_dispatches (demand_id, property_id, dispatch_token, channel)
       VALUES (?, ?, ?, 'email_sms')`
    )
      .bind(demandId, Number(prop.id), dispatchToken)
      .run();

    demoOwnerLinks.push({ property_name: String(prop.name), dispatch_token: dispatchToken });

    await sendCloudflareEmail(c.env, {
      to: String(prop.owner_email),
      subject: `Poptávka: ${guestsCount} osob, ${region} (${String(demand.date_from)} až ${String(demand.date_to)})`,
      body: `Dobrý den, máte novou ověřenou poptávku pro ${String(prop.name)}: ${guestsCount} osob, ${region}, rozpočet ${Number(demand.budget_czk).toLocaleString('cs-CZ')} Kč.${tags.length ? ` Požadavky: ${tags.join(', ')}.` : ''} Odpovězte jedním kliknutím bez přihlášení. Poptávka se uzavře po ${DEMAND_MAX_RESPONSES} nabídkách.`,
      actionUrl: `/nabidnout?token=${dispatchToken}`,
      actionLabel: 'Mám volno, poslat nabídku',
    });
  }

  return c.json({
    ok: true,
    guest_token: String(demand.guest_token),
    matched_owners_count: matchedProps.length,
    demo_owner_links: demoOwnerLinks.slice(0, 5),
  });
});

// GET /api/demands/guest/:guestToken
demandRoutes.get('/api/demands/guest/:guestToken', async (c) => {
  const token = c.req.param('guestToken').trim();
  const demandRow = await c.env.DB.prepare(`SELECT * FROM demands WHERE guest_token = ?`)
    .bind(token)
    .first<Record<string, unknown>>();
  if (!demandRow) return c.json({ error: 'Poptávka nebyla nalezena.' }, 404);

  const demandId = Number(demandRow.id);
  const [baseDemand, offersRes, dispatchesRes] = await Promise.all([
    serializePublicDemandD1(c.env.DB, demandRow, false),
    c.env.DB.prepare(`SELECT * FROM demand_offers WHERE demand_id = ? ORDER BY price_czk ASC, id ASC`)
      .bind(demandId)
      .all<Record<string, unknown>>(),
    c.env.DB.prepare(
      `SELECT d.dispatch_token, d.responded_at, p.name as property_name
       FROM demand_dispatches d
       JOIN properties p ON p.id = d.property_id
       WHERE d.demand_id = ?
       ORDER BY d.id ASC LIMIT 6`
    )
      .bind(demandId)
      .all<Record<string, unknown>>(),
  ]);

  return c.json({
    demand: {
      ...baseDemand,
      guest_name: String(demandRow.guest_name),
      verified_at: demandRow.verified_at ? String(demandRow.verified_at) : null,
    },
    offers: (offersRes.results || []).map((o) => ({
      id: Number(o.id),
      demand_id: Number(o.demand_id),
      property_id: Number(o.property_id),
      property_name: String(o.property_name),
      property_url: String(o.property_url || ''),
      owner_name: String(o.owner_name),
      owner_email: String(o.owner_email),
      owner_phone: String(o.owner_phone),
      price_czk: Number(o.price_czk),
      message: String(o.message || ''),
      is_selected: Number(o.is_selected) === 1,
      created_at: String(o.created_at),
    })),
    demo_owner_links: (dispatchesRes.results || []).map((l) => ({
      property_name: String(l.property_name),
      dispatch_token: String(l.dispatch_token),
      responded: Boolean(l.responded_at),
    })),
  });
});

// POST /api/demands/guest/:guestToken/select
demandRoutes.post('/api/demands/guest/:guestToken/select', async (c) => {
  const token = c.req.param('guestToken').trim();
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const offerId = Number(body.offer_id);
  if (!Number.isFinite(offerId)) return c.json({ error: 'Vyberte konkrétní nabídku.' }, 400);

  const demandRow = await c.env.DB.prepare(`SELECT * FROM demands WHERE guest_token = ?`)
    .bind(token)
    .first<Record<string, unknown>>();
  if (!demandRow) return c.json({ error: 'Poptávka nebyla nalezena.' }, 404);

  const offerRow = await c.env.DB.prepare(
    `SELECT * FROM demand_offers WHERE id = ? AND demand_id = ?`
  )
    .bind(offerId, Number(demandRow.id))
    .first<Record<string, unknown>>();
  if (!offerRow) return c.json({ error: 'Nabídka nebyla nalezena.' }, 404);

  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE demand_offers SET is_selected = 0 WHERE demand_id = ?`).bind(
      Number(demandRow.id)
    ),
    c.env.DB.prepare(`UPDATE demand_offers SET is_selected = 1 WHERE id = ?`).bind(offerId),
    c.env.DB.prepare(`UPDATE demands SET status = 'matched' WHERE id = ?`).bind(Number(demandRow.id)),
  ]);

  await sendCloudflareEmail(c.env, {
    to: String(offerRow.owner_email),
    subject: `Host si vybral vaši nabídku pro ${String(offerRow.property_name)}`,
    body: `Dobrý den ${String(offerRow.owner_name)},\n\nhost ${String(demandRow.guest_name)} (${String(demandRow.guest_phone)}, ${String(demandRow.guest_email)}) si vybral vaši nabídku za ${Number(offerRow.price_czk).toLocaleString('cs-CZ')} Kč. Domluvte prosím detaily pobytu napřímo.`,
  });

  return c.json({
    ok: true,
    selected_offer_id: offerId,
    owner_contact: {
      owner_name: String(offerRow.owner_name),
      owner_email: String(offerRow.owner_email),
      owner_phone: String(offerRow.owner_phone),
      property_url: String(offerRow.property_url || ''),
    },
  });
});

// GET /api/demands/respond/:dispatchToken
demandRoutes.get('/api/demands/respond/:dispatchToken', async (c) => {
  const token = c.req.param('dispatchToken').trim();
  const row = await c.env.DB.prepare(
    `SELECT d.id as dispatch_id, d.demand_id, d.property_id, d.responded_at,
            p.name as property_name, p.owner_name, p.owner_email, p.owner_phone, p.owner_url,
            p.default_night_price, p.demand_plan, p.free_leads_used, p.lead_credits, p.annual_pass_until
     FROM demand_dispatches d
     JOIN properties p ON p.id = d.property_id
     WHERE d.dispatch_token = ?`
  )
    .bind(token)
    .first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'Odkaz pro odpověď nebyl nalezen.' }, 404);

  const demandRow = await c.env.DB.prepare(`SELECT * FROM demands WHERE id = ?`)
    .bind(Number(row.demand_id))
    .first<Record<string, unknown>>();
  if (!demandRow) return c.json({ error: 'Poptávka nebyla nalezena.' }, 404);

  const [demandPublic, existingOffer] = await Promise.all([
    serializePublicDemandD1(c.env.DB, demandRow, false),
    c.env.DB.prepare(
      `SELECT * FROM demand_offers WHERE demand_id = ? AND property_id = ?`
    )
      .bind(Number(row.demand_id), Number(row.property_id))
      .first<Record<string, unknown>>(),
  ]);

  const suggestedPrice = Math.max(
    1500,
    Math.min(
      Number(demandRow.budget_czk),
      Math.round((Number(row.default_night_price || 4000) * Number(demandRow.nights || 2)) / 100) * 100
    )
  );

  return c.json({
    demand: demandPublic,
    property: {
      id: Number(row.property_id),
      name: String(row.property_name),
      owner_name: String(row.owner_name),
      owner_url: String(row.owner_url || ''),
      suggested_price_czk: suggestedPrice,
    },
    monetization: getOwnerMonetizationState(row),
    already_responded: Boolean(existingOffer),
    my_offer: existingOffer
      ? {
          id: Number(existingOffer.id),
          price_czk: Number(existingOffer.price_czk),
          property_url: String(existingOffer.property_url || ''),
          message: String(existingOffer.message || ''),
          created_at: String(existingOffer.created_at),
        }
      : null,
  });
});

// POST /api/demands/respond/:dispatchToken
demandRoutes.post('/api/demands/respond/:dispatchToken', async (c) => {
  const token = c.req.param('dispatchToken').trim();
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const priceCzk = Math.round(Number(body.price_czk || 0));
  const message = String(body.message || '').trim().slice(0, 600);
  const customUrl = safeExternalUrl(body.property_url);

  if (!Number.isFinite(priceCzk) || priceCzk < 1000 || priceCzk > 500000) {
    return c.json({ error: 'Zadejte platnou cenu pobytu v Kč.' }, 400);
  }

  const row = await c.env.DB.prepare(
    `SELECT d.id as dispatch_id, d.demand_id, d.property_id,
            p.name as property_name, p.owner_name, p.owner_email, p.owner_phone, p.owner_url,
            p.demand_plan, p.free_leads_used, p.lead_credits, p.annual_pass_until
     FROM demand_dispatches d
     JOIN properties p ON p.id = d.property_id
     WHERE d.dispatch_token = ?`
  )
    .bind(token)
    .first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'Odkaz pro odpověď nebyl nalezen.' }, 404);

  const demandId = Number(row.demand_id);
  const propertyId = Number(row.property_id);

  const demandRow = await c.env.DB.prepare(`SELECT * FROM demands WHERE id = ?`)
    .bind(demandId)
    .first<Record<string, unknown>>();
  if (!demandRow || String(demandRow.status) !== 'open') {
    return c.json({ error: 'Tato poptávka už je uzavřená (dosažen limit 5 nabídek).' }, 409);
  }

  const countRow = await c.env.DB.prepare(
    `SELECT COUNT(*) as cnt FROM demand_offers WHERE demand_id = ?`
  )
    .bind(demandId)
    .first<{ cnt: number }>();
  const maxResponses = Number(demandRow.max_responses || DEMAND_MAX_RESPONSES);
  if (Number(countRow?.cnt || 0) >= maxResponses) {
    await c.env.DB.prepare(`UPDATE demands SET status = 'closed' WHERE id = ?`).bind(demandId).run();
    return c.json({ error: 'Tato poptávka právě dosáhla limitu 5 nabídek a uzavřela se.' }, 409);
  }

  const existing = await c.env.DB.prepare(
    `SELECT id FROM demand_offers WHERE demand_id = ? AND property_id = ?`
  )
    .bind(demandId, propertyId)
    .first();
  if (existing) {
    return c.json({ error: 'Na tuto poptávku jste už nabídku poslali.' }, 409);
  }

  const mon = getOwnerMonetizationState(row);
  if (mon.paywall_required) {
    return c.json(
      {
        error: 'Vyčerpali jste 3 poptávky zdarma na zkoušku. Pro další reakce zvolte roční paušál nebo balíček kreditů.',
        paywall_required: true,
        monetization: mon,
      },
      402
    );
  }

  const propertyUrl = customUrl || String(row.owner_url || '');
  const nowIso = new Date().toISOString();

  const statements = [
    c.env.DB.prepare(
      `INSERT INTO demand_offers (
        demand_id, property_id, dispatch_id, property_name, property_url,
        owner_name, owner_email, owner_phone, price_czk, message
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      demandId,
      propertyId,
      Number(row.dispatch_id),
      String(row.property_name),
      propertyUrl,
      String(row.owner_name),
      String(row.owner_email),
      String(row.owner_phone),
      priceCzk,
      message
    ),
    c.env.DB.prepare(`UPDATE demand_dispatches SET responded_at = ? WHERE id = ?`).bind(
      nowIso,
      Number(row.dispatch_id)
    ),
  ];

  if (mon.plan !== 'annual') {
    if (mon.free_leads_remaining > 0) {
      statements.push(
        c.env.DB.prepare(`UPDATE properties SET free_leads_used = free_leads_used + 1 WHERE id = ?`).bind(
          propertyId
        )
      );
    } else if (mon.lead_credits > 0) {
      statements.push(
        c.env.DB.prepare(
          `UPDATE properties SET lead_credits = MAX(0, lead_credits - 1) WHERE id = ?`
        ).bind(propertyId)
      );
    }
  }

  await c.env.DB.batch(statements);

  const afterCnt = await c.env.DB.prepare(
    `SELECT COUNT(*) as cnt FROM demand_offers WHERE demand_id = ?`
  )
    .bind(demandId)
    .first<{ cnt: number }>();
  const newCount = Number(afterCnt?.cnt || 0);
  if (newCount >= maxResponses) {
    await c.env.DB.prepare(`UPDATE demands SET status = 'closed' WHERE id = ?`).bind(demandId).run();
  }

  await sendCloudflareEmail(c.env, {
    to: String(demandRow.guest_email),
    subject: `Nová nabídka (${newCount}/${maxResponses}): ${String(row.property_name)} za ${priceCzk.toLocaleString('cs-CZ')} Kč`,
    body: `Dobrý den ${String(demandRow.guest_name)},\n\nmajitel ${String(row.property_name)} má ve vašem termínu volno a nabízí pobyt za ${priceCzk.toLocaleString('cs-CZ')} Kč.`,
    actionUrl: `/poptavka?token=${String(demandRow.guest_token)}`,
    actionLabel: 'Porovnat nabídky',
  });

  return c.json(
    {
      ok: true,
      responses_count: newCount,
      max_responses: maxResponses,
      closed: newCount >= maxResponses,
    },
    201
  );
});

// POST /api/demands/respond/:dispatchToken/upgrade
demandRoutes.post('/api/demands/respond/:dispatchToken/upgrade', async (c) => {
  const token = c.req.param('dispatchToken').trim();
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const plan = String(body.plan || '').trim();

  const row = await c.env.DB.prepare(
    `SELECT property_id FROM demand_dispatches WHERE dispatch_token = ?`
  )
    .bind(token)
    .first<{ property_id: number }>();
  if (!row) return c.json({ error: 'Odkaz nebyl nalezen.' }, 404);

  if (plan === 'annual') {
    const until = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    await c.env.DB.prepare(
      `UPDATE properties SET demand_plan = 'annual', annual_pass_until = ? WHERE id = ?`
    )
      .bind(until, row.property_id)
      .run();
  } else if (plan === 'credits_5' || plan === 'credits_15') {
    const addCredits = plan === 'credits_15' ? 15 : 5;
    await c.env.DB.prepare(
      `UPDATE properties SET demand_plan = 'credits', lead_credits = lead_credits + ? WHERE id = ?`
    )
      .bind(addCredits, row.property_id)
      .run();
  } else {
    return c.json({ error: 'Neplatný tarif.' }, 400);
  }

  const updatedProp = await c.env.DB.prepare(`SELECT * FROM properties WHERE id = ?`)
    .bind(row.property_id)
    .first<Record<string, unknown>>();
  return c.json({
    ok: true,
    monetization: updatedProp ? getOwnerMonetizationState(updatedProp) : null,
  });
});

// POST /api/demands/quick-owner
demandRoutes.post('/api/demands/quick-owner', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = String(body.name || '').trim().slice(0, 120);
  const region = String(body.region || '').trim();
  const capacity = Math.max(1, Math.min(80, Math.round(Number(body.capacity || 4))));
  const ownerEmail = String(body.owner_email || '').trim().toLowerCase().slice(0, 120);
  const ownerPhone = String(body.owner_phone || '').trim().slice(0, 30);
  const ownerUrl = safeExternalUrl(body.owner_url);
  const rawTags = Array.isArray(body.tags) ? body.tags.map(String) : [];
  const tags = rawTags.filter((t) => DEMAND_TAG_SET.has(t));

  if (name.length < 2 || !region || !ownerEmail.includes('@')) {
    return c.json({ error: 'Vyplňte název objektu, kraj a platný e-mail.' }, 400);
  }

  const slug = `${slugifyBase(name) || 'objekt'}-${randomHex(3)}`;
  const ownerToken = randomHex(20);
  const icalExportToken = randomHex(16);

  const inserted = await c.env.DB.prepare(
    `INSERT INTO properties (
      slug, name, public_title, property_type, region, city, address, description,
      capacity, default_night_price, mood_tags, amenities, images_json,
      owner_name, owner_email, owner_phone, owner_url, booking_mode,
      ical_export_token, owner_token, demand_plan, free_leads_used, lead_credits
    ) VALUES (?, ?, ?, 'Chalupa', ?, ?, ?, ?, ?, 4500, '[]', ?, '[]', ?, ?, ?, ?, 'instant', ?, ?, 'free', 0, 0)`
  )
    .bind(
      slug,
      name,
      name,
      region,
      region,
      region,
      `Rychlý profil objektu ${name} pro příjem poptávek hostů.`,
      capacity,
      JSON.stringify(tags),
      name,
      ownerEmail,
      ownerPhone || '+420 000 000 000',
      ownerUrl,
      icalExportToken,
      ownerToken
    )
    .run();

  const propertyId = Number(inserted.meta.last_row_id);

  // Dispatch existing open matching demands right away
  const openDemands = (
    await c.env.DB.prepare(
      `SELECT id FROM demands WHERE status = 'open' AND region = ? AND guests_count <= ? ORDER BY id DESC LIMIT 5`
    )
      .bind(region, capacity)
      .all<{ id: number }>()
  ).results || [];

  let firstDispatchToken: string | null = null;
  for (const d of openDemands) {
    const dt = randomHex(24);
    await c.env.DB.prepare(
      `INSERT OR IGNORE INTO demand_dispatches (demand_id, property_id, dispatch_token, channel)
       VALUES (?, ?, ?, 'email_sms')`
    )
      .bind(d.id, propertyId, dt)
      .run();
    if (!firstDispatchToken) firstDispatchToken = dt;
  }

  return c.json(
    {
      ok: true,
      property_id: propertyId,
      free_leads_limit: DEMAND_FREE_LEADS_LIMIT,
      first_dispatch_token: firstDispatchToken,
      message:
        'Jste v databázi. První 3 poptávky máte zdarma na zkoušku. Odpovídáte jedním kliknutím bez přihlášení.',
    },
    201
  );
});
