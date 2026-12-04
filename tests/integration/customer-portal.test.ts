import { randomUUID } from "node:crypto";

import { drizzle } from "drizzle-orm/node-postgres";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { findCatalogService } from "@/config/service-catalog";
import { normalizePhone } from "@/features/applications/domain/phone";
import * as applications from "@/features/applications/service";
import { getCustomerPortalView } from "@/features/customer-portal/queries";
import { checkCustomerAccess, resolveAccessToken } from "@/server/customer-session/access";
import { createSessionValue, newContextId } from "@/server/customer-session/session";
import * as schema from "@/server/db/schema";
import { parseAccessTokenEnv, parseCustomerSessionEnv } from "@/server/env";

import { isIsolatedTestDatabase, ISOLATION_SKIP_REASON } from "../support/isolation";
import { connectOwner, createRuntimePool, insertFile, TEST_SERVICE_KEY, testId } from "./helpers";

/**
 * Müşteri portalı erişimi (PHASE 07, D-087…D-092). Commit eden testler → YALNIZCA izole veritabanı.
 * Sentetik müşteri verisi; test token'ları gerçek bağlantı değildir.
 */
describe.runIf(isIsolatedTestDatabase())(`müşteri portalı — ${ISOLATION_SKIP_REASON}`, () => {
  const pool = createRuntimePool(6);
  const db = drizzle({ client: pool, schema });
  let owner: pg.Client;
  let actor: applications.Actor;
  const tokenEnv = parseAccessTokenEnv(process.env);
  const sessionEnv = parseCustomerSessionEnv(process.env);

  beforeAll(async () => {
    owner = await connectOwner();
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

  async function newApplication(firstName = "Ayşe") {
    const created = await applications.createApplication(
      db,
      actor,
      {
        firstName,
        lastName: "Yıldız",
        phone: normalizePhone("0532 777 88 99")!,
        email: `portal.${randomUUID().slice(0, 6)}@example.invalid`,
        serviceKey: TEST_SERVICE_KEY,
        idempotencyKey: randomUUID(),
      },
      tokenEnv,
    );
    if (!created.ok) throw new Error(created.error.code);
    return { ...created.data, token: created.data.accessLink!.split("/b/")[1]! };
  }

  const cookieFor = (
    applicationId: string,
    tokenId: string,
    contextId = newContextId(),
    nowSeconds?: number,
  ) => ({
    contextId,
    value: createSessionValue({ applicationId, tokenId, contextId }, sessionEnv.secret, nowSeconds)
      .value,
  });

  const state = async (applicationId: string) =>
    (
      await owner.query(
        `SELECT a.status, a.version, a.updated_at, (SELECT json_agg(json_build_object('id', t.id, 'revoked', t.revoked_at) ORDER BY t.created_at) FROM application_access_tokens t WHERE t.application_id = a.id) AS tokens
       FROM applications a WHERE a.id = $1`,
        [applicationId],
      )
    ).rows[0];

  it("token çözümleme: geçerli → başvuru/token; biçimsiz, kanonik olmayan, bilinmeyen → null; okuma hiçbir şeyi değiştirmez", async () => {
    const app = await newApplication();
    const before = await state(app.applicationId);
    expect(await resolveAccessToken(db, app.token, tokenEnv.hmacKey)).toEqual({
      applicationId: app.applicationId,
      tokenId: app.accessTokenId,
    });
    for (const bad of [
      "",
      "kısa",
      `${app.token}A`,
      app.token.slice(0, 42) + "+",
      "A".repeat(43),
      randomUUID(),
    ]) {
      expect(await resolveAccessToken(db, bad, tokenEnv.hmacKey)).toBeNull();
    }
    // Son karakteri farklı ama aynı baytlara çözülen (kanonik olmayan) biçim reddedilir.
    const last = app.token.at(-1)!;
    const alias = app.token.slice(0, -1) + String.fromCharCode(last.charCodeAt(0) ^ 1);
    if (Buffer.from(alias, "base64url").equals(Buffer.from(app.token, "base64url"))) {
      expect(await resolveAccessToken(db, alias, tokenEnv.hmacKey)).toBeNull();
    }
    for (let i = 0; i < 3; i += 1) await resolveAccessToken(db, app.token, tokenEnv.hmacKey);
    expect(await state(app.applicationId)).toEqual(before); // GET/çözümleme yan etkisiz (BR-105)
  });

  it("oturum: geçerli; bağlam uyuşmazlığı, değiştirilmiş, süresi dolmuş, eksik → reddedilir", async () => {
    const app = await newApplication();
    const { contextId, value } = cookieFor(app.applicationId, app.accessTokenId!);
    expect(await checkCustomerAccess(contextId, value, sessionEnv, db)).toMatchObject({
      ok: true,
      access: { applicationId: app.applicationId, tokenId: app.accessTokenId },
    });
    expect(await checkCustomerAccess(newContextId(), value, sessionEnv, db)).toEqual({
      ok: false,
      reason: "context_mismatch",
    });
    expect(
      await checkCustomerAccess(contextId, `${value.slice(0, -2)}AA`, sessionEnv, db),
    ).toMatchObject({ ok: false });
    expect(await checkCustomerAccess(contextId, undefined, sessionEnv, db)).toEqual({
      ok: false,
      reason: "missing",
    });
    expect(await checkCustomerAccess("geçersiz", value, sessionEnv, db)).toEqual({
      ok: false,
      reason: "missing",
    });
    const old = cookieFor(
      app.applicationId,
      app.accessTokenId!,
      newContextId(),
      Math.floor(Date.now() / 1000) - 8 * 86400,
    );
    expect(await checkCustomerAccess(old.contextId, old.value, sessionEnv, db)).toEqual({
      ok: false,
      reason: "expired",
    });
    // Başka başvurunun token kimliğiyle eşleştirilmiş (sahte) oturum reddedilir.
    const other = await newApplication("Mehmet");
    const forged = cookieFor(app.applicationId, other.accessTokenId!);
    expect(await checkCustomerAccess(forged.contextId, forged.value, sessionEnv, db)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("iptal: bu token'a bağlı TÜM oturumlar (farklı tarayıcılar) bir sonraki istekte reddedilir; yeniden oluşturulan bağlantı çalışır", async () => {
    const app = await newApplication();
    const sessions = [
      cookieFor(app.applicationId, app.accessTokenId!),
      cookieFor(app.applicationId, app.accessTokenId!),
    ];
    for (const session of sessions)
      expect((await checkCustomerAccess(session.contextId, session.value, sessionEnv, db)).ok).toBe(
        true,
      );
    await applications.revokeAccessLink(db, actor, {
      applicationId: app.applicationId,
      expectedActiveTokenId: app.accessTokenId,
    });
    for (const session of sessions)
      expect(await checkCustomerAccess(session.contextId, session.value, sessionEnv, db)).toEqual({
        ok: false,
        reason: "invalid",
      });
    expect(await resolveAccessToken(db, app.token, tokenEnv.hmacKey)).toBeNull();
    const recreated = await applications.rotateAccessLink(
      db,
      actor,
      { applicationId: app.applicationId, expectedActiveTokenId: null },
      tokenEnv,
    );
    if (!recreated.ok) throw new Error("rotate");
    expect(
      await resolveAccessToken(db, recreated.data.accessLink.split("/b/")[1]!, tokenEnv.hmacKey),
    ).toEqual({ applicationId: app.applicationId, tokenId: recreated.data.accessTokenId });
  });

  it("yenileme: eski token ve eski oturumlar reddedilir; yeni token çalışır", async () => {
    const app = await newApplication();
    const session = cookieFor(app.applicationId, app.accessTokenId!);
    const rotated = await applications.rotateAccessLink(
      db,
      actor,
      { applicationId: app.applicationId, expectedActiveTokenId: app.accessTokenId },
      tokenEnv,
    );
    if (!rotated.ok) throw new Error("rotate");
    expect(await checkCustomerAccess(session.contextId, session.value, sessionEnv, db)).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(await resolveAccessToken(db, app.token, tokenEnv.hmacKey)).toBeNull();
    const fresh = await resolveAccessToken(
      db,
      rotated.data.accessLink.split("/b/")[1]!,
      tokenEnv.hmacKey,
    );
    expect(fresh?.tokenId).toBe(rotated.data.accessTokenId);
  });

  it("silme sürecindeki başvuru: token çözülmez, oturum reddedilir", async () => {
    const app = await newApplication();
    const session = cookieFor(app.applicationId, app.accessTokenId!);
    await owner.query(
      "UPDATE applications SET deletion_requested_at = now(), deletion_requested_by_user_id = $2 WHERE id = $1",
      [app.applicationId, actor.userId],
    );
    expect(await resolveAccessToken(db, app.token, tokenEnv.hmacKey)).toBeNull();
    expect(await checkCustomerAccess(session.contextId, session.value, sessionEnv, db)).toEqual({
      ok: false,
      reason: "invalid",
    });
  });

  it("portal görünümü: yalnızca kendi başvurusu, snapshot, sıra; iç not/telefon/e-posta/token/kimlik yok; düzeltme açıklaması yalnızca müşteriye yönelik metin", async () => {
    const app = await newApplication("Zeynep");
    const other = await newApplication("Başkası");
    const noteMarker = `IC-NOT-${randomUUID()}`;
    await owner.query(
      "INSERT INTO application_internal_notes (application_id, body, author_user_id) VALUES ($1, $2, $3)",
      [app.applicationId, noteMarker, actor.userId],
    );

    // Evrak talimatı düz metindir; işaretleme içerse de render'da etkisizdir (sentetik talimat).
    await owner.query(
      "UPDATE application_document_requirements SET instructions = $2 WHERE application_id = $1 AND title = 'Pasaport fotoğrafı'",
      [app.applicationId, "Pasaport talimatı\n<script>alert(1)</script>"],
    );

    // Düzeltme: snapshot evrakı REVISION_REQUIRED + müşteri açıklamalı inceleme kaydı (PHASE 09 verisi simülasyonu).
    const requirement = (
      await owner.query<{ id: string }>(
        "SELECT id FROM application_document_requirements WHERE application_id = $1 AND title = 'Pasaport fotoğrafı'",
        [app.applicationId],
      )
    ).rows[0]!;
    const file = await insertFile(owner, {
      applicationId: app.applicationId,
      requirementId: requirement.id,
      userId: actor.userId,
      status: "ACTIVE",
    });
    await owner.query(
      "INSERT INTO document_reviews (application_id, requirement_id, file_id, decision, customer_message, reviewed_by_user_id) VALUES ($1, $2, $3, 'REVISION_REQUIRED', 'Sayfa okunaklı değil, lütfen yeniden tarayın.', $4)",
      [app.applicationId, requirement.id, file.rows[0]!.id, actor.userId],
    );
    await owner.query(
      "UPDATE application_document_requirements SET status = 'REVISION_REQUIRED' WHERE id = $1",
      [requirement.id],
    );

    const view = await getCustomerPortalView(db, {
      applicationId: app.applicationId,
      tokenId: app.accessTokenId!,
    });
    expect(view).not.toBeNull();
    expect(view!.customer).toEqual({ firstName: "Zeynep", lastName: "Yıldız" });
    expect(view!.application).toMatchObject({
      number: app.applicationNumber,
      serviceName: app.serviceName,
      status: "AWAITING_DOCUMENTS",
    });
    expect(view!.documents.map((item) => [item.title, item.isRequired])).toEqual(
      findCatalogService(TEST_SERVICE_KEY)!.documents.map((item) => [item.title, item.isRequired]),
    );
    const passport = view!.documents.find((item) => item.requirementId === requirement.id)!;
    expect(passport).toMatchObject({
      status: "REVISION_REQUIRED",
      revisionMessage: "Sayfa okunaklı değil, lütfen yeniden tarayın.",
    });
    expect(
      view!.documents.find((item) => item.requirementId !== requirement.id)!.revisionMessage,
    ).toBeNull();
    expect(passport.instructions).toContain("<script>alert(1)</script>"); // düz metin; render'da inert
    // PHASE 08 (D-091 güncellemesi): kendi evrak kimliği/sürümü ve yalnızca ACTIVE dosyanın görünen
    // bilgileri DTO'dadır; storage anahtarı, sağlayıcı versiyonu, SHA-256 ve yükleyen bilgisi yoktur.
    expect(passport.requirementId).toBe(requirement.id);
    expect(Object.keys(passport.activeFile ?? {}).sort()).toEqual([
      "id",
      "name",
      "sizeBytes",
      "uploadedAt",
    ]);
    const serialized = JSON.stringify(view);
    for (const forbidden of [
      noteMarker,
      "+905327778899",
      "example.invalid",
      app.token,
      app.applicationId,
      app.accessTokenId!,
      "applications/",
      "test-version-",
      "sha256",
      other.applicationNumber,
      "Başkası",
      "blob",
      actor.userId,
    ]) {
      expect(serialized, forbidden).not.toContain(forbidden);
    }
  });
});
