import { createHmac, randomUUID } from "node:crypto";

import { drizzle } from "drizzle-orm/node-postgres";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { findCatalogService } from "@/config/service-catalog";
import { normalizePhone } from "@/features/applications/domain/phone";
import { listApplications } from "@/features/applications/queries";
import * as applications from "@/features/applications/service";
import type { Database } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { parseAccessTokenEnv, type AccessTokenEnv } from "@/server/env";

import { isIsolatedTestDatabase, ISOLATION_SKIP_REASON } from "../support/isolation";
import { connectOwner, createRuntimePool, TEST_SERVICE_KEY, testId } from "./helpers";

/**
 * Başvuru yönetimi ve müşteri bağlantısı (PHASE 06, D-078…D-086). Tümü commit eden testlerdir →
 * YALNIZCA izole geçici veritabanında (D-077). Hesap: geçici `test-` hesabı; token anahtarları
 * izole ortamın rastgele anahtarlarıdır. Test token'ları gerçek müşteri bağlantısı değildir.
 */

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Runner = Pick<Database, "transaction" | "select">;

describe.runIf(isIsolatedTestDatabase())(`başvuru yönetimi — ${ISOLATION_SKIP_REASON}`, () => {
  const pool = createRuntimePool(8);
  const db = drizzle({ client: pool, schema });
  let owner: pg.Client;
  let actor: applications.Actor;
  let env: AccessTokenEnv;

  beforeAll(async () => {
    owner = await connectOwner();
    env = parseAccessTokenEnv(process.env);
    const existing = await owner.query<{ id: string }>(
      "SELECT id FROM users ORDER BY role LIMIT 1",
    );
    let id = existing.rows[0]?.id;
    if (id === undefined) {
      id = testId();
      await owner.query(
        "INSERT INTO users (id, name, email, username, role) VALUES ($1, 'Test', $1 || '@staff.invalid', $2, 'employee')",
        [id, `t_${randomUUID().slice(0, 8)}`],
      );
    }
    actor = { userId: id };
  });

  afterAll(async () => {
    await owner.end();
    await pool.end();
  });

  const tag = () => randomUUID().slice(0, 6);
  const phone = (input: string) => {
    const value = normalizePhone(input);
    if (value === null) throw new Error("phone");
    return value;
  };

  /** OD-31: hizmet ve evrak listesi kod içi katalogdan (seçilebilir tek hizmet: Amerika Vizesi — Emekli). */
  const catalogService = findCatalogService(TEST_SERVICE_KEY)!;

  async function create(
    overrides: Partial<applications.CreateApplicationData> = {},
    runner: Runner = db,
  ) {
    return applications.createApplication(
      runner,
      actor,
      {
        firstName: "Çağla",
        lastName: "Işıkoğlu",
        phone: phone("0532 111 22 33"),
        email: "cagla.test@example.invalid",
        serviceKey: TEST_SERVICE_KEY,
        idempotencyKey: randomUUID(),
        ...overrides,
      },
      env,
    );
  }

  const count = async (sql: string, params: unknown[] = []) =>
    (await owner.query<{ n: number }>(sql, params)).rows[0]!.n;

  it("oluşturma: numara, ilk statü, katalogdan sıralı evrak snapshot'ı, geçmiş ve token tek seferde", async () => {
    const result = await create();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const created = result.data;
    const year = new Intl.DateTimeFormat("en", {
      timeZone: "Europe/Istanbul",
      year: "numeric",
    }).format(new Date());
    expect(created.applicationNumber).toMatch(new RegExp(`^CS-${year}-[0-9]{6}$`));
    expect(created).toMatchObject({
      status: "AWAITING_DOCUMENTS",
      replayed: false,
      customerFullName: "Çağla Işıkoğlu",
    });

    const app = (
      await owner.query(
        "SELECT status, customer_phone_e164, customer_email, search_text, service_key, service_name_snapshot, created_by_user_id, version FROM applications WHERE id = $1",
        [created.applicationId],
      )
    ).rows[0];
    expect(app).toMatchObject({
      status: "AWAITING_DOCUMENTS",
      customer_phone_e164: "+905321112233",
      customer_email: "cagla.test@example.invalid",
      created_by_user_id: actor.userId,
      version: 1,
      service_key: TEST_SERVICE_KEY,
      service_name_snapshot: "Amerika Vizesi — Emekli",
    });
    expect(created.serviceName).toBe("Amerika Vizesi — Emekli");
    expect(app.search_text).toContain("cagla isikoglu");
    expect(app.search_text).toContain("05321112233");

    const snap = await owner.query(
      "SELECT title, description, instructions, is_required, sort_order, status FROM application_document_requirements WHERE application_id = $1 ORDER BY sort_order",
      [created.applicationId],
    );
    expect(snap.rows).toEqual(
      catalogService.documents.map((document, index) => ({
        title: document.title,
        description: document.description ?? null,
        instructions: document.instructions ?? null,
        is_required: document.isRequired,
        sort_order: index,
        status: "NOT_UPLOADED",
      })),
    );
    expect(snap.rows).toHaveLength(11);
    expect(snap.rows.filter((row) => !row.is_required).map((row) => row.title)).toEqual([
      "Varsa eski vizeler ve giriş-çıkış damgaları",
      "Araç – tapu fotokopisi",
      "Evcil hayvan karnesi",
      "Türkiye'de devam eden kursu varsa belgesi",
    ]);

    // OD-33: statü geçmişi yok; oluşturan hesap ve ilk statü başvuru satırında.
    const own = await owner.query(
      "SELECT status, created_by_user_id, cancelled_from_status FROM applications WHERE id = $1",
      [created.applicationId],
    );
    expect(own.rows).toEqual([
      {
        status: "AWAITING_DOCUMENTS",
        created_by_user_id: actor.userId,
        cancelled_from_status: null,
      },
    ]);

    // Token: düz token hiçbir kolonda yok; hash = HMAC(token); şifreli kopya v1 biçiminde.
    const token = created.accessLink!.split("/b/")[1]!;
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(created.accessLink).toBe(`${new URL(env.appUrl).origin}/b/${token}`);
    const tokenRow = (
      await owner.query("SELECT * FROM application_access_tokens WHERE application_id = $1", [
        created.applicationId,
      ])
    ).rows;
    expect(tokenRow).toHaveLength(1);
    expect(tokenRow[0].token_hash).toBe(
      createHmac("sha256", env.hmacKey).update(token).digest("hex"),
    );
    expect(tokenRow[0].token_ciphertext).toMatch(
      new RegExp(`^v1:${env.activeKeyId}:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]+:[A-Za-z0-9_-]{22}$`),
    );
    expect(JSON.stringify(tokenRow)).not.toContain(token);
    expect(
      await count(
        "SELECT count(*)::int AS n FROM applications WHERE search_text LIKE '%' || $1 || '%' OR customer_email LIKE '%' || $1 || '%'",
        [token],
      ),
    ).toBe(0);
  });

  it("aynı gönderim tekrarlanırsa (sıralı ve eşzamanlı) tek başvuru; bilinçli ikinci başvuru serbest", async () => {
    const key = randomUUID();
    const first = await create({ idempotencyKey: key });
    const again = await create({ idempotencyKey: key });
    expect(first.ok && again.ok).toBe(true);
    if (!first.ok || !again.ok) return;
    expect(again.data).toMatchObject({
      applicationId: first.data.applicationId,
      replayed: true,
      accessLink: first.data.accessLink,
    });

    const raceKey = randomUUID();
    const [a, b] = await Promise.all([
      create({ idempotencyKey: raceKey }),
      create({ idempotencyKey: raceKey }),
    ]);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(a.data.applicationId).toBe(b.data.applicationId);
    expect(
      await count("SELECT count(*)::int AS n FROM applications WHERE idempotency_key = $1", [
        raceKey,
      ]),
    ).toBe(1);

    const second = await create();
    expect(second.ok && second.data.applicationId !== first.data.applicationId).toBe(true);
    expect(
      await count(
        "SELECT count(*)::int AS n FROM applications WHERE idempotency_key = ANY($1::uuid[])",
        [[key, raceKey]],
      ),
    ).toBe(2);
  });

  it("yakında olan, alt kategori ve bilinmeyen hizmet anahtarı reddedilir; hiçbir kayıt/sayaç değişmez", async () => {
    const before = await count(
      "SELECT coalesce(sum(last_value), 0)::int AS n FROM application_number_counters",
    );
    const rejected = [
      "vize-danismanlik/arabistan-vizesi",
      "vize-danismanlik/amerika-vizesi/isveren",
      "yabanci-danismanlik",
      "vize-danismanlik/amerika-vizesi",
      "vize-danismanlik",
      "olmayan/hizmet",
    ];
    for (const serviceKey of rejected) {
      expect(await create({ serviceKey })).toMatchObject({
        ok: false,
        error: { code: "VALIDATION", fieldErrors: { serviceKey: expect.any(String) } },
      });
    }
    expect(
      await count("SELECT count(*)::int AS n FROM applications WHERE service_key = ANY($1)", [
        rejected,
      ]),
    ).toBe(0);
    expect(
      await count("SELECT coalesce(sum(last_value), 0)::int AS n FROM application_number_counters"),
    ).toBe(before);
  });

  it("eşzamanlı 12 oluşturma: numaralar benzersiz ve ardışık", async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => create()));
    expect(results.every((result) => result.ok)).toBe(true);
    const numbers = results.map((result) => (result.ok ? result.data.applicationNumber : ""));
    expect(new Set(numbers).size).toBe(12);
    const sequence = numbers.map((n) => Number(n.split("-")[2])).sort((x, y) => x - y);
    expect(sequence.at(-1)! - sequence[0]!).toBe(11);
  });

  function failingInsert(target: unknown): Runner {
    return {
      select: db.select.bind(db),
      transaction: ((callback: (tx: Tx) => Promise<unknown>) =>
        db.transaction((tx) =>
          callback(
            new Proxy(tx, {
              get(object, property) {
                if (property === "insert") {
                  return (table: unknown) => {
                    if (table === target) throw new Error("simüle edilmiş hata");
                    return object.insert(table as typeof schema.applications);
                  };
                }
                const value: unknown = Reflect.get(object, property);
                return typeof value === "function" ? value.bind(object) : value;
              },
            }),
          ),
        )) as Runner["transaction"],
    } as Runner;
  }

  it.each([
    ["snapshot", schema.applicationDocumentRequirements],
    ["token", schema.applicationAccessTokens],
  ])(
    "%s yazılamazsa her şey geri alınır (başvuru, snapshot, token, sayaç)",
    async (_name, table) => {
      const idempotencyKey = randomUUID();
      const counters = await count(
        "SELECT coalesce(sum(last_value), 0)::int AS n FROM application_number_counters",
      );
      const original = console.error;
      console.error = () => undefined;
      try {
        expect(await create({ idempotencyKey }, failingInsert(table))).toMatchObject({
          ok: false,
          error: { code: "INTERNAL" },
        });
      } finally {
        console.error = original;
      }
      expect(
        await count("SELECT count(*)::int AS n FROM applications WHERE idempotency_key = $1", [
          idempotencyKey,
        ]),
      ).toBe(0);
      expect(
        await count(
          "SELECT coalesce(sum(last_value), 0)::int AS n FROM application_number_counters",
        ),
      ).toBe(counters);
      expect(
        await count(
          "SELECT count(*)::int AS n FROM application_access_tokens t LEFT JOIN applications a ON a.id = t.application_id WHERE a.id IS NULL",
        ),
      ).toBe(0);
    },
  );

  it("hizmet adı ve evrak listesi başvuruya kopyadır; liste filtresi katalog anahtarıyla çalışır", async () => {
    const created = await create();
    if (!created.ok) throw new Error("setup");
    // Katalogdan kaldırılmış/eski bir hizmetin başvurusu (sentetik): ad ve evraklar kopyadan okunur.
    const legacy = (
      await owner.query<{ id: string; application_number: string }>(
        `INSERT INTO applications (application_number, customer_first_name, customer_last_name, customer_phone_e164,
           customer_email, search_text, service_key, service_name_snapshot, created_by_user_id)
         VALUES ($1, 'Eski', 'Kayıt', '+905550000002', 'eski@example.invalid', 'eski kayit', 'eski/hizmet',
           'Eski Hizmet', $2) RETURNING id, application_number`,
        [`CS-2096-${String(Date.now() % 1_000_000).padStart(6, "0")}`, actor.userId],
      )
    ).rows[0]!;
    try {
      const list = (serviceKey: string, q: string) =>
        listApplications(db, { q, status: [], serviceKey, page: 1, pageSize: 20 });
      const numbers = async (serviceKey: string, q: string) =>
        (await list(serviceKey, q)).items.map((item) => item.applicationNumber);
      expect(await numbers(TEST_SERVICE_KEY, created.data.applicationNumber)).toEqual([
        created.data.applicationNumber,
      ]);
      expect(await numbers("", legacy.application_number)).toEqual([legacy.application_number]);
      expect(await numbers(TEST_SERVICE_KEY, legacy.application_number)).toEqual([]);
      const item = (await list("", legacy.application_number)).items[0]!;
      expect(item.serviceName).toBe("Eski Hizmet");
    } finally {
      await owner.query("DELETE FROM applications WHERE id = $1", [legacy.id]);
    }
  });

  it("müşteri düzenleme: yalnızca bu başvuru, version/çakışma, yalnızca değişen alan yazılır; iletişim değişince bağlantı yenilenir (D-218)", async () => {
    const first = await create();
    const other = await create();
    if (!first.ok || !other.ok) throw new Error("setup");
    const update = (expectedVersion: number, phoneInput: string, firstName = "Çağla") =>
      applications.updateCustomerInfo(
        db,
        actor,
        {
          applicationId: first.data.applicationId,
          expectedVersion,
          firstName,
          lastName: "Işıkoğlu",
          phone: phone(phoneInput),
          email: "cagla.test@example.invalid",
        },
        env,
      );
    expect(await update(1, "+49 1512 3456789")).toEqual({
      ok: true,
      data: { version: 2, changed: true, contactChanged: true },
    });
    expect(await update(1, "+49 1512 3456789", "Ayşe")).toMatchObject({
      ok: false,
      error: { code: "CONFLICT" },
    });
    expect(await update(2, "+49 1512 3456789")).toEqual({
      ok: true,
      data: { version: 2, changed: false, contactChanged: false },
    });
    // D-218: telefon değişti → eski token ROTATED, tek yeni aktif token; diğer başvurunun bağlantısı aynı.
    const tokenRows = await owner.query(
      "SELECT id, application_id, revoke_reason FROM application_access_tokens WHERE application_id = ANY($1::uuid[]) ORDER BY created_at",
      [[first.data.applicationId, other.data.applicationId]],
    );
    const firstTokens = tokenRows.rows.filter(
      (row) => row.application_id === first.data.applicationId,
    );
    expect(firstTokens).toHaveLength(2);
    expect(firstTokens.find((row) => row.id === first.data.accessTokenId)?.revoke_reason).toBe(
      "ROTATED",
    );
    expect(firstTokens.filter((row) => row.revoke_reason === null)).toHaveLength(1);
    expect(tokenRows.rows.filter((row) => row.application_id === other.data.applicationId)).toEqual(
      [expect.objectContaining({ id: other.data.accessTokenId, revoke_reason: null })],
    );
    const rows = await owner.query(
      "SELECT id, customer_phone_e164, search_text FROM applications WHERE id = ANY($1::uuid[])",
      [[first.data.applicationId, other.data.applicationId]],
    );
    const byId = new Map(rows.rows.map((row) => [row.id, row]));
    expect(byId.get(first.data.applicationId)).toMatchObject({
      customer_phone_e164: "+4915123456789",
    });
    expect(byId.get(first.data.applicationId).search_text).toContain("4915123456789");
    expect(byId.get(other.data.applicationId)).toMatchObject({
      customer_phone_e164: "+905321112233",
    });
  });

  it("arama (Türkçe, telefon, e-posta, numara), filtre, sayfalama ve belirleyici sıra", async () => {
    const unique = tag();
    const made: string[] = [];
    for (let i = 0; i < 12; i += 1) {
      const result = await create({
        firstName: i === 0 ? "Şükrü" : "Deneme",
        lastName: `Kişi${unique}`,
        phone: phone(
          i === 0
            ? "+90 (533) 444 55 66"
            : `0532 000 ${String(1000 + i).slice(-2)} ${String(10 + i)}`,
        ),
        email: i === 0 ? `sukru.${unique}@example.invalid` : `kisi${i}.${unique}@example.invalid`,
      });
      if (!result.ok) throw new Error(result.error.code);
      made.push(result.data.applicationNumber);
    }
    const search = (
      q: string,
      extra: Partial<{ page: number; pageSize: 10 | 20 | 50; status: "UNDER_REVIEW"[] }> = {},
    ) =>
      listApplications(db, {
        q,
        status: extra.status ?? [],
        serviceKey: TEST_SERVICE_KEY,
        page: extra.page ?? 1,
        pageSize: extra.pageSize ?? 20,
      });
    expect(
      (await search(`SUKRU KİŞİ${unique.toUpperCase()}`)).items.map(
        (item) => item.applicationNumber,
      ),
    ).toEqual([made[0]]);
    for (const q of [
      "0533 444 55 66",
      "+905334445566",
      "5334445566",
      `sukru.${unique}@example.invalid`,
      made[0]!.toLowerCase(),
    ]) {
      expect(
        (await search(q)).items.map((item) => item.applicationNumber),
        q,
      ).toEqual([made[0]]);
    }
    expect((await search("%")).total).toBe(0);
    expect((await search(unique, { status: ["UNDER_REVIEW"] })).total).toBe(0);

    const page1 = await search(unique, { pageSize: 10 });
    const page2 = await search(unique, { pageSize: 10, page: 2 });
    expect(page1).toMatchObject({ total: 12, pageCount: 2, page: 1 });
    expect(page1.items).toHaveLength(10);
    expect(page2.items).toHaveLength(2);
    const ordered = [...page1.items, ...page2.items].map((item) => item.applicationNumber);
    expect(ordered).toEqual([...made].reverse());
    expect((await search(unique, { pageSize: 10, page: 99 })).page).toBe(2); // sınır dışı sayfa son sayfaya
    // Bağlantı durumu: test başvurularının hepsi aktif bağlantılı (alt sorgu doğru bağlanmalı).
    const tokenIds = await owner.query<{ application_id: string; id: string }>(
      "SELECT application_id, id FROM application_access_tokens WHERE revoked_at IS NULL AND application_id = ANY($1::uuid[])",
      [page1.items.map((item) => item.id)],
    );
    const activeById = new Map(tokenIds.rows.map((row) => [row.application_id, row.id]));
    for (const item of page1.items) expect(item.activeTokenId).toBe(activeById.get(item.id));
    expect(page1.items.every((item) => item.activeTokenId !== null)).toBe(true);
    expect(Object.keys(page1.items[0]!).sort()).toEqual(
      [
        "activeTokenId",
        "applicationNumber",
        "createdAt",
        "customerName",
        "id",
        "serviceName",
        "status",
      ].sort(),
    );
  });

  it("oluşturulma tarihi aralığı: Europe/Istanbul gün sınırları dahil; diğer filtre ve aramayla birlikte", async () => {
    const unique = tag();
    // Yerel gün sınırları (UTC+3): 10 Mart 00:00 İstanbul = 9 Mart 21:00 UTC.
    const stamps = [
      "2026-03-09T20:59:59.999Z", // 9 Mart 23:59 (aralık dışı)
      "2026-03-09T21:00:00.000Z", // 10 Mart 00:00 (dahil)
      "2026-03-10T20:59:59.999Z", // 10 Mart 23:59 (dahil)
      "2026-03-10T21:00:00.000Z", // 11 Mart 00:00 (11 Mart)
    ];
    const ids: string[] = [];
    for (let i = 0; i < stamps.length; i += 1) {
      const result = await create({
        lastName: `Tarih${unique}`,
        email: `t${i}.${unique}@example.invalid`,
      });
      if (!result.ok) throw new Error(result.error.code);
      ids.push(result.data.applicationId);
      await owner.query("UPDATE applications SET created_at = $2 WHERE id = $1", [
        result.data.applicationId,
        stamps[i],
      ]);
    }
    const range = async (createdFrom?: string, createdTo?: string) =>
      (
        await listApplications(db, {
          q: `Tarih${unique}`,
          status: [],
          serviceKey: TEST_SERVICE_KEY,
          page: 1,
          pageSize: 20,
          createdFrom,
          createdTo,
        })
      ).items
        .map((item) => item.id)
        .sort();
    expect(await range("2026-03-10", "2026-03-10")).toEqual([ids[1], ids[2]].sort());
    expect(await range("2026-03-10")).toEqual([ids[1], ids[2], ids[3]].sort());
    expect(await range(undefined, "2026-03-09")).toEqual([ids[0]]);
    expect(await range("2026-03-11", "2026-03-10")).toEqual([]); // ters aralık → sonuç yok
    expect(await range()).toEqual([...ids].sort());
  });

  it("bağlantı: görüntüleme aynı bağlantıyı verir; iptal, eski onay, yeniden oluşturma, yenileme ve WhatsApp", async () => {
    const created = await create();
    if (!created.ok) throw new Error("setup");
    const applicationId = created.data.applicationId;
    const firstToken = created.data.accessTokenId!;

    expect(await applications.revealAccessLink(db, applicationId, env)).toEqual({
      ok: true,
      data: { accessLink: created.data.accessLink, accessTokenId: firstToken },
    });

    const share = await applications.prepareWhatsAppShare(db, applicationId, env);
    expect(share.ok).toBe(true);
    if (share.ok) {
      expect(share.data.whatsappUrl.startsWith("https://wa.me/905321112233?text=")).toBe(true);
      const text = decodeURIComponent(share.data.whatsappUrl.split("?text=")[1]!);
      expect(text).toBe(share.data.message);
      expect(
        text.startsWith(
          "Sayın Çağla Işıkoğlu,\n\nCS Global'i tercih ettiğiniz için teşekkür ederiz.",
        ),
      ).toBe(true);
      expect(text).toContain(`${created.data.serviceName} danışmanlık süreciniz için`);
      expect(text).toContain(`\n${created.data.accessLink}\n`);
    }

    // Eski kimlikle yenileme/iptal reddedilir.
    expect(
      await applications.revokeAccessLink(db, actor, {
        applicationId,
        expectedActiveTokenId: randomUUID(),
      }),
    ).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    const rotated = await applications.rotateAccessLink(
      db,
      actor,
      { applicationId, expectedActiveTokenId: firstToken },
      env,
    );
    expect(rotated.ok).toBe(true);
    if (!rotated.ok) return;
    expect(rotated.data.accessLink).not.toBe(created.data.accessLink);
    expect(
      await applications.revokeAccessLink(db, actor, {
        applicationId,
        expectedActiveTokenId: firstToken,
      }),
    ).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    expect(
      await applications.revokeAccessLink(db, actor, {
        applicationId,
        expectedActiveTokenId: rotated.data.accessTokenId,
      }),
    ).toMatchObject({ ok: true });
    expect(await applications.revealAccessLink(db, applicationId, env)).toEqual({
      ok: true,
      data: { accessLink: null, accessTokenId: null },
    });
    expect(await applications.prepareWhatsAppShare(db, applicationId, env)).toMatchObject({
      ok: false,
      error: { code: "CONFLICT" },
    });
    const recreated = await applications.rotateAccessLink(
      db,
      actor,
      { applicationId, expectedActiveTokenId: null },
      env,
    );
    expect(recreated).toMatchObject({ ok: true, data: { previousTokenId: null } });

    const rows = await owner.query(
      "SELECT id, revoke_reason, revoked_by_user_id FROM application_access_tokens WHERE application_id = $1 ORDER BY created_at",
      [applicationId],
    );
    expect(rows.rows.map((row) => row.revoke_reason)).toEqual(["ROTATED", "REVOKED", null]);
  });

  it("eşzamanlı yenileme ve iptal (aynı eski kimlik): yalnızca biri uygulanır, en fazla bir aktif bağlantı", async () => {
    for (let round = 0; round < 5; round += 1) {
      const created = await create();
      if (!created.ok) throw new Error("setup");
      const input = {
        applicationId: created.data.applicationId,
        expectedActiveTokenId: created.data.accessTokenId,
      };
      const results = await Promise.all([
        applications.rotateAccessLink(db, actor, input, env),
        applications.revokeAccessLink(db, actor, input),
        applications.rotateAccessLink(db, actor, input, env),
      ]);
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(
        await count(
          "SELECT count(*)::int AS n FROM application_access_tokens WHERE application_id = $1 AND revoked_at IS NULL",
          [created.data.applicationId],
        ),
      ).toBeLessThanOrEqual(1);
    }
  });

  it("yenileme sırasında yeni token yazılamazsa eski bağlantı aktif kalır", async () => {
    const created = await create();
    if (!created.ok) throw new Error("setup");
    const original = console.error;
    console.error = () => undefined;
    try {
      const result = await applications.rotateAccessLink(
        failingInsert(schema.applicationAccessTokens),
        actor,
        {
          applicationId: created.data.applicationId,
          expectedActiveTokenId: created.data.accessTokenId,
        },
        env,
      );
      expect(result).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
    } finally {
      console.error = original;
    }
    expect(await applications.revealAccessLink(db, created.data.applicationId, env)).toMatchObject({
      ok: true,
      data: { accessLink: created.data.accessLink },
    });
  });

  it("bozulmuş şifreli kopya veya yanlış anahtar: fail-closed, bağlantı dönmez", async () => {
    const created = await create();
    if (!created.ok) throw new Error("setup");
    const errors: unknown[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => errors.push(args);
    try {
      const wrongKeys: AccessTokenEnv = {
        ...env,
        encryptionKeys: new Map([[env.activeKeyId, Buffer.alloc(32, 7)]]),
      };
      expect(
        await applications.revealAccessLink(db, created.data.applicationId, wrongKeys),
      ).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
      await owner.query(
        "UPDATE application_access_tokens SET token_ciphertext = regexp_replace(token_ciphertext, ':[^:]+$', ':AAAAAAAAAAAAAAAAAAAAAA') WHERE application_id = $1",
        [created.data.applicationId],
      );
      expect(
        await applications.revealAccessLink(db, created.data.applicationId, env),
      ).toMatchObject({ ok: false, error: { code: "INTERNAL" } });
    } finally {
      console.error = original;
    }
    expect(JSON.stringify(errors)).not.toContain(created.data.accessLink!.split("/b/")[1]!);
  });

  it("silme talepli başvuru: listede yok; görüntüleme/yenileme/düzenleme reddedilir", async () => {
    const created = await create();
    if (!created.ok) throw new Error("setup");
    await owner.query(
      "UPDATE applications SET deletion_requested_at = now(), deletion_requested_by_user_id = $2 WHERE id = $1",
      [created.data.applicationId, actor.userId],
    );
    const applicationId = created.data.applicationId;
    expect(await applications.revealAccessLink(db, applicationId, env)).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    expect(
      await applications.rotateAccessLink(
        db,
        actor,
        { applicationId, expectedActiveTokenId: created.data.accessTokenId },
        env,
      ),
    ).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(
      await applications.updateCustomerInfo(
        db,
        actor,
        {
          applicationId,
          expectedVersion: 1,
          firstName: "A",
          lastName: "B",
          phone: phone("05321112233"),
          email: "a@example.invalid",
        },
        env,
      ),
    ).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    expect(
      (
        await listApplications(db, {
          q: created.data.applicationNumber,
          status: [],
          serviceKey: "",
          page: 1,
          pageSize: 20,
        })
      ).total,
    ).toBe(0);
  });
});
