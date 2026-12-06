import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  CATALOG_SERVICES,
  findCatalogService,
  SERVICE_CATALOG,
  SERVICE_KEY_PATTERN,
  type CatalogNode,
} from "@/config/service-catalog";
import { formatPhoneForDisplay, normalizePhone } from "@/features/applications/domain/phone";
import {
  asApplicationNumber,
  buildApplicationSearchText,
  phoneDigitsQuery,
} from "@/features/applications/domain/search-text";
import { buildWhatsAppMessage, buildWhatsAppUrl } from "@/features/applications/domain/whatsapp";
import {
  accessLinkMutationSchema,
  applicationListFiltersSchema,
  applicationSearchSchema,
  statusListParam,
  createApplicationSchema,
  updateCustomerSchema,
} from "@/features/applications/schemas";
import { fieldErrorsOf } from "@/lib/field-errors";
import {
  AccessTokenCryptoError,
  buildAccessLink,
  decryptAccessToken,
  encryptAccessToken,
  generateAccessToken,
  hashAccessToken,
  isCanonicalAccessToken,
} from "@/server/access-tokens/crypto";
import { EnvValidationError, parseAccessTokenEnv } from "@/server/env";

const key = () => randomBytes(32);
const b64 = (buffer: Buffer) => buffer.toString("base64");

describe("erişim token'ı kriptografisi (SECURITY §3.2)", () => {
  const context = { applicationId: randomUUID(), tokenId: randomUUID() };
  const keys = new Map([["k1", key()]]);

  it("256 bit CSPRNG, base64url 43 karakter, kanonik ve benzersiz", () => {
    const tokens = new Set(Array.from({ length: 2000 }, generateAccessToken));
    expect(tokens.size).toBe(2000);
    for (const token of [...tokens].slice(0, 50)) {
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(Buffer.from(token, "base64url")).toHaveLength(32);
      expect(isCanonicalAccessToken(token)).toBe(true);
    }
    const source = readFileSync("src/server/access-tokens/crypto.ts", "utf8");
    expect(source).toContain("randomBytes(ACCESS_TOKEN_BYTES)");
    expect(source).not.toMatch(/Math\.random/);
  });

  it("kanonik olmayan/biçimsiz token reddedilir", () => {
    const token = generateAccessToken();
    const last = token.at(-1)!;
    // Son karakterin kullanılmayan bitleri değişirse aynı baytlar farklı metinle temsil edilir.
    const alias = token.slice(0, -1) + (last === "A" ? "B" : "A");
    expect(isCanonicalAccessToken(alias)).toBe(
      Buffer.from(alias, "base64url").toString("base64url") === alias,
    );
    for (const bad of [
      "",
      "kısa",
      `${token}=`,
      token.slice(0, 42),
      `${token.slice(0, 42)}+`,
      `${token}A`,
    ]) {
      expect(isCanonicalAccessToken(bad)).toBe(false);
    }
    expect(() => hashAccessToken("x", key())).toThrow(AccessTokenCryptoError);
  });

  it("HMAC-SHA256 hex; anahtara bağlı", () => {
    const token = generateAccessToken();
    const hmacKey = key();
    expect(hashAccessToken(token, hmacKey)).toBe(
      createHmac("sha256", hmacKey).update(token).digest("hex"),
    );
    expect(hashAccessToken(token, hmacKey)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashAccessToken(token, key())).not.toBe(hashAccessToken(token, hmacKey));
  });

  it("AES-256-GCM: tur, benzersiz IV, v1 biçimi; değiştirilmiş/yanlış anahtar/bağlam reddedilir", () => {
    const token = generateAccessToken();
    const a = encryptAccessToken(token, context, "k1", keys.get("k1")!);
    const b = encryptAccessToken(token, context, "k1", keys.get("k1")!);
    expect(a).not.toBe(b);
    expect(a).toMatch(/^v1:k1:[A-Za-z0-9_-]{16}:[A-Za-z0-9_-]{58}:[A-Za-z0-9_-]{22}$/);
    expect(a).not.toContain(token);
    expect(decryptAccessToken(a, context, keys)).toBe(token);

    const parts = a.split(":");
    const flip = (index: number) => {
      const copy = [...parts];
      const bytes = Buffer.from(copy[index]!, "base64url");
      bytes[0]! ^= 1;
      copy[index] = bytes.toString("base64url");
      return copy.join(":");
    };
    const cases = [
      flip(2), // IV
      flip(3), // şifreli metin
      flip(4), // tag
      a.replace("v1:", "v2:"),
      a.replace(":k1:", ":k9:"),
      "v1:k1:abc",
      `${a}:extra`,
    ];
    for (const value of cases)
      expect(() => decryptAccessToken(value, context, keys)).toThrow(AccessTokenCryptoError);
    expect(() => decryptAccessToken(a, context, new Map([["k1", key()]]))).toThrow(
      AccessTokenCryptoError,
    );
    expect(() => decryptAccessToken(a, { ...context, applicationId: randomUUID() }, keys)).toThrow(
      AccessTokenCryptoError,
    );
    expect(() => decryptAccessToken(a, { ...context, tokenId: randomUUID() }, keys)).toThrow(
      AccessTokenCryptoError,
    );
    try {
      decryptAccessToken(flip(3), context, keys);
    } catch (error) {
      expect(String(error)).not.toContain(token);
      expect(String(error)).not.toContain(parts[3]);
    }
  });

  it("bağlantı yalnızca APP_URL kökünden üretilir (yol/host girdisi etkilemez)", () => {
    const token = generateAccessToken();
    expect(buildAccessLink("https://panel.example.com", token)).toBe(
      `https://panel.example.com/b/${token}`,
    );
    expect(buildAccessLink("https://panel.example.com/alt/yol?x=1", token)).toBe(
      `https://panel.example.com/b/${token}`,
    );
    expect(() => buildAccessLink("https://panel.example.com", "../../etc")).toThrow(
      AccessTokenCryptoError,
    );
  });
});

describe("token anahtarı ortam doğrulaması (D-081)", () => {
  const base = {
    APP_URL: "https://panel.example.com",
    ACCESS_TOKEN_HMAC_KEY: b64(key()),
    ACCESS_TOKEN_ENCRYPTION_KEYS: JSON.stringify({ k1: b64(key()), k0: b64(key()) }),
    ACCESS_TOKEN_ENCRYPTION_ACTIVE_KEY_ID: "k1",
    BETTER_AUTH_SECRET: "a".repeat(40),
  };

  it("geçerli yapılandırma: 32 baytlık anahtarlar, aktif anahtar haritada", () => {
    const env = parseAccessTokenEnv(base);
    expect(env.hmacKey).toHaveLength(32);
    expect([...env.encryptionKeys.keys()].sort()).toEqual(["k0", "k1"]);
    expect(env.activeKeyId).toBe("k1");
  });

  it.each([
    ["HMAC eksik", { ACCESS_TOKEN_HMAC_KEY: undefined }, "ACCESS_TOKEN_HMAC_KEY"],
    ["HMAC kısa", { ACCESS_TOKEN_HMAC_KEY: b64(randomBytes(16)) }, "ACCESS_TOKEN_HMAC_KEY"],
    ["HMAC base64 değil", { ACCESS_TOKEN_HMAC_KEY: "çok gizli değer!" }, "ACCESS_TOKEN_HMAC_KEY"],
    [
      "anahtarlar JSON değil",
      { ACCESS_TOKEN_ENCRYPTION_KEYS: "k1=abc" },
      "ACCESS_TOKEN_ENCRYPTION_KEYS",
    ],
    [
      "anahtar uzunluğu",
      { ACCESS_TOKEN_ENCRYPTION_KEYS: JSON.stringify({ k1: b64(randomBytes(31)) }) },
      "ACCESS_TOKEN_ENCRYPTION_KEYS",
    ],
    [
      "geçersiz anahtar kimliği",
      { ACCESS_TOKEN_ENCRYPTION_KEYS: JSON.stringify({ "k 1": b64(key()) }) },
      "ACCESS_TOKEN_ENCRYPTION_KEYS",
    ],
    ["boş harita", { ACCESS_TOKEN_ENCRYPTION_KEYS: "{}" }, "ACCESS_TOKEN_ENCRYPTION_KEYS"],
    [
      "aktif kimlik yok",
      { ACCESS_TOKEN_ENCRYPTION_ACTIVE_KEY_ID: "k7" },
      "ACCESS_TOKEN_ENCRYPTION_ACTIVE_KEY_ID",
    ],
  ])("%s → fail-closed, değer mesajda yok", (_name, override, variable) => {
    try {
      parseAccessTokenEnv({ ...base, ...override });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EnvValidationError);
      expect((error as EnvValidationError).variables).toContain(variable);
      expect(String(error)).not.toContain(base.ACCESS_TOKEN_HMAC_KEY);
    }
  });

  it("anahtarlar birbirinden ve auth secret'larından farklı olmalı", () => {
    const shared = b64(key());
    expect(() =>
      parseAccessTokenEnv({
        ...base,
        ACCESS_TOKEN_HMAC_KEY: shared,
        ACCESS_TOKEN_ENCRYPTION_KEYS: JSON.stringify({ k1: shared }),
      }),
    ).toThrow(EnvValidationError);
    expect(() =>
      parseAccessTokenEnv({ ...base, BETTER_AUTH_SECRET: base.ACCESS_TOKEN_HMAC_KEY }),
    ).toThrow(EnvValidationError);
  });
});

describe("telefon normalizasyonu (BR-07)", () => {
  it.each([
    ["0532 111 22 33", "+905321112233"],
    ["5321112233", "+905321112233"],
    ["+90 (532) 111-22-33", "+905321112233"],
    ["0212 555 12 34", "+902125551234"],
    ["+49 1512 3456789", "+4915123456789"],
    ["+1 202 555 0143", "+12025550143"],
  ])("%s → %s", (input, e164) => {
    expect(normalizePhone(input)?.e164).toBe(e164);
  });

  it.each(["123", "0532", "abc", "+90 000 000 00 00", "", "+999 1234567"])(
    "geçersiz: %j",
    (input) => {
      expect(normalizePhone(input)).toBeNull();
    },
  );

  it("arama biçimleri ve görüntüleme", () => {
    expect(normalizePhone("0532 111 22 33")?.searchForms).toEqual([
      "905321112233",
      "5321112233",
      "05321112233",
    ]);
    expect(formatPhoneForDisplay("+905321112233")).toBe("+90 532 111 22 33");
  });
});

describe("arama yardımcıları (BR-80)", () => {
  it("arama metni Türkçe katlanır; numara ve telefon sorguları", () => {
    expect(
      buildApplicationSearchText({
        firstName: "Çağla",
        lastName: "IŞIK",
        email: "c@example.invalid",
        phoneSearchForms: ["905321112233"],
      }),
    ).toBe("cagla isik c@example.invalid 905321112233");
    expect(asApplicationNumber(" cs-2026-000123 ")).toBe("CS-2026-000123");
    expect(asApplicationNumber("CS-26-1")).toBeNull();
    expect(phoneDigitsQuery("0532 111-22-33")).toBe("05321112233");
    expect(phoneDigitsQuery("+90")).toBeNull();
    expect(phoneDigitsQuery("ayşe")).toBeNull();
  });
});

describe("WhatsApp (OD-21, BR-160, BR-161)", () => {
  const input = {
    firstName: "Çağla",
    lastName: "Işık",
    serviceName: "Almanya Çalışma Vizesi",
    accessLink: "https://panel.example.com/b/TOKEN",
  };

  it("mesaj BUSINESS_RULES BR-161 şablonuyla birebir aynı", () => {
    const rules = readFileSync("docs/BUSINESS_RULES.md", "utf8");
    const block = /BR-161[\s\S]*?```\n([\s\S]*?)```/
      .exec(rules)![1]!
      .split("\n")
      .map((line) => line.replace(/^ {2}/, ""))
      .join("\n")
      .trimEnd()
      .replace("[FIRST_NAME]", input.firstName)
      .replace("[LAST_NAME]", input.lastName)
      .replace("[SERVICE_NAME]", input.serviceName)
      .replace("[APPLICATION_LINK]", input.accessLink);
    expect(buildWhatsAppMessage(input)).toBe(block);
  });

  it("wa.me biçimi: + olmadan rakamlar, URL-encoded metin; sabit alan adı", () => {
    const message = buildWhatsAppMessage(input);
    const url = buildWhatsAppUrl("+905321112233", message);
    expect(url.startsWith("https://wa.me/905321112233?text=")).toBe(true);
    expect(new URL(url).host).toBe("wa.me");
    expect(decodeURIComponent(url.split("?text=")[1]!)).toBe(message);
    expect(url).not.toMatch(/[\s\n]/);
    expect(() => buildWhatsAppUrl("05321112233", message)).toThrow();
    expect(() => buildWhatsAppUrl("+90 532", message)).toThrow();
  });
});

describe("hizmet kataloğu (OD-31, kod içi)", () => {
  const all = (nodes: readonly CatalogNode[], path: string[] = []): [string, CatalogNode][] =>
    nodes.flatMap((node) => {
      const key = [...path, node.key].join("/");
      return [
        [key, node] as [string, CatalogNode],
        ...(node.kind === "group" ? all(node.children, [...path, node.key]) : []),
      ];
    });

  it("iki ana kategori ve Product Owner'ın verdiği ağaç; yalnızca Amerika Vizesi — Emekli seçilebilir", () => {
    expect(SERVICE_CATALOG.map((node) => [node.name, node.kind])).toEqual([
      ["VİZE DANIŞMANLIK", "group"],
      ["YABANCI DANIŞMANLIK", "coming-soon"],
    ]);
    const visa = SERVICE_CATALOG[0]!;
    if (visa.kind !== "group") throw new Error("group");
    expect(visa.children.map((node) => node.name)).toEqual([
      "Amerika Vizesi",
      "Arabistan Vizesi",
      "Çin Vizesi",
      "D Tipi Ulusal Vize",
      "Kanada Vizesi",
      "Rusya Vizesi",
      "Schengen Vize",
      "UK Vize",
    ]);
    expect(visa.children.slice(1).every((node) => node.kind === "coming-soon")).toBe(true);
    const usa = visa.children[0]!;
    if (usa.kind !== "group") throw new Error("group");
    expect(usa.children.map((node) => [node.name, node.kind])).toEqual([
      ["Emekli", "service"],
      ["İşveren", "coming-soon"],
      ["Maaşlı", "coming-soon"],
      ["Memur", "coming-soon"],
    ]);
    expect(CATALOG_SERVICES.map((service) => [service.key, service.name])).toEqual([
      ["vize-danismanlik/amerika-vizesi/emekli", "Amerika Vizesi — Emekli"],
    ]);
  });

  it("Emekli evrak listesi: 11 evrak (DS-160 ön bilgi formu dahil), 4 isteğe bağlı; başlıklar DB kısıtlarına uygun", () => {
    const documents = findCatalogService("vize-danismanlik/amerika-vizesi/emekli")!.documents;
    expect(documents.map((document) => document.title)).toEqual([
      "DS-160 Ön Bilgi Formu",
      "Pasaport fotoğrafı",
      "Varsa eski vizeler ve giriş-çıkış damgaları",
      "Kimlik fotoğrafı",
      "E-devletten: Yerleşim yeri belgesi",
      "E-devletten: Vukuatlı nüfus kaydı",
      "E-devletten: SGK hizmet dökümü",
      "E-devletten: Emekli belgesi",
      "Araç – tapu fotokopisi",
      "Evcil hayvan karnesi",
      "Türkiye'de devam eden kursu varsa belgesi",
    ]);
    expect(documents.filter((document) => !document.isRequired)).toHaveLength(4);
    for (const service of CATALOG_SERVICES) {
      expect(service.documents.length, service.key).toBeGreaterThan(0);
      expect(new Set(service.documents.map((document) => document.title)).size).toBe(
        service.documents.length,
      );
      for (const { title } of service.documents) {
        expect(title.length >= 2 && title.length <= 150 && title === title.trim(), title).toBe(
          true,
        );
      }
    }
  });

  it("anahtarlar benzersiz ve DB CHECK biçiminde; yakında/kategori anahtarı hizmet değildir", () => {
    const entries = all(SERVICE_CATALOG);
    expect(new Set(entries.map(([key]) => key)).size).toBe(entries.length);
    for (const [key] of entries) expect(SERVICE_KEY_PATTERN.test(key), key).toBe(true);
    for (const [key, node] of entries) {
      expect(findCatalogService(key) !== null, key).toBe(node.kind === "service");
    }
    expect(findCatalogService("")).toBeNull();
    expect(findCatalogService("vize-danismanlik/amerika-vizesi/emekli/")).toBeNull();
  });
});

describe("başvuru şemaları", () => {
  const valid = {
    firstName: "  Çağla  Nur ",
    lastName: "O'Brien-Işık",
    phone: "0532 111 22 33",
    email: "  Cagla@Example.INVALID ",
    serviceKey: "vize-danismanlik/amerika-vizesi/emekli",
    idempotencyKey: randomUUID(),
  };

  it("adlar normalize; e-posta küçük harf; uluslararası adlar kabul", () => {
    const parsed = createApplicationSchema.parse(valid);
    expect(parsed).toMatchObject({
      firstName: "Çağla Nur",
      lastName: "O'Brien-Işık",
      email: "cagla@example.invalid",
    });
    for (const name of ["José", "Zoë", "李", "Jean-Luc", "Ömer Faruk", "D'Angelo"]) {
      expect(createApplicationSchema.safeParse({ ...valid, firstName: name }).success, name).toBe(
        true,
      );
    }
  });

  it.each([
    ["firstName", "", "Ad zorunludur."],
    ["firstName", "   ", "Ad zorunludur."],
    ["lastName", "Ali123", "Yalnızca harf"],
    ["lastName", "<script>", "Yalnızca harf"],
    ["firstName", "a".repeat(101), "En fazla 100"],
    ["phone", "", "Telefon numarası zorunludur."],
    ["phone", "0532;DROP", "Geçerli bir telefon"],
    ["email", "kullanici@", "Geçerli bir e-posta"],
    ["email", "a b@example.invalid", "Geçerli bir e-posta"],
    ["email", `${"a".repeat(250)}@example.invalid`, "Geçerli bir e-posta"],
  ])("%s=%j reddedilir", (field, value, message) => {
    const result = createApplicationSchema.safeParse({ ...valid, [field]: value });
    expect(result.success).toBe(false);
    if (!result.success) expect(fieldErrorsOf(result.error)[field]).toContain(message);
  });

  it.each([
    ["status", { status: "COMPLETED" }],
    ["serviceNameSnapshot", { serviceNameSnapshot: "Sahte" }],
    ["requirements", { requirements: [{ title: "Sahte evrak" }] }],
    ["actorUserId", { actorUserId: "baskasi" }],
    ["createdByUserId", { createdByUserId: "baskasi" }],
    ["accessToken", { accessToken: "x".repeat(43) }],
    ["applicationNumber", { applicationNumber: "CS-2026-000001" }],
  ])("mass assignment: %s reddedilir", (_name, extra) => {
    expect(createApplicationSchema.safeParse({ ...valid, ...extra }).success).toBe(false);
    expect(
      updateCustomerSchema.safeParse({
        applicationId: randomUUID(),
        expectedVersion: 1,
        firstName: "A",
        lastName: "B",
        phone: "05321112233",
        email: "a@example.invalid",
        ...extra,
      }).success,
    ).toBe(false);
  });

  it("hizmet anahtarı, token kimliği ve filtreler doğrulanır", () => {
    for (const serviceKey of ["1 OR 1=1", "", "Vize/Amerika", "a".repeat(201)]) {
      expect(createApplicationSchema.safeParse({ ...valid, serviceKey }).success, serviceKey).toBe(
        false,
      );
    }
    expect(createApplicationSchema.safeParse({ ...valid, serviceId: randomUUID() }).success).toBe(
      false,
    );
    expect(
      accessLinkMutationSchema.safeParse({
        applicationId: randomUUID(),
        expectedActiveTokenId: null,
      }).success,
    ).toBe(true);
    expect(accessLinkMutationSchema.safeParse({ applicationId: randomUUID() }).success).toBe(false);
    expect(
      applicationListFiltersSchema.parse({
        status: "HACK",
        serviceKey: "X Y/../",
        page: "-3",
        pageSize: "1000",
      }),
    ).toEqual({ status: [], serviceKey: "", page: 1, pageSize: 20 });
    // Filtre geçerli biçimdeki anahtarı kabul eder (katalogdan kaldırılmış hizmetin eski kayıtları dahil).
    for (const [serviceKey, expected] of [
      ["vize-danismanlik/amerika-vizesi/emekli", "vize-danismanlik/amerika-vizesi/emekli"],
      ["eski/hizmet", "eski/hizmet"],
      ["Eski Hizmet", ""],
      ["a".repeat(201), ""],
    ] as const) {
      expect(applicationListFiltersSchema.parse({ serviceKey }).serviceKey).toBe(expected);
    }
    expect(
      applicationListFiltersSchema.parse({ status: "UNDER_REVIEW", page: "3", pageSize: "50" }),
    ).toMatchObject({ status: ["UNDER_REVIEW"], page: 3, pageSize: 50 });
    // D-214: çoklu statü — geçersizler atlanır, tekrar tekilleşir, sıra süreç sırasına göre.
    expect(
      applicationListFiltersSchema.parse({
        status: "REVISION_REQUIRED,HACK,AWAITING_DOCUMENTS,REVISION_REQUIRED",
      }).status,
    ).toEqual(["AWAITING_DOCUMENTS", "REVISION_REQUIRED"]);
    expect(statusListParam(["REVISION_REQUIRED", "AWAITING_DOCUMENTS"])).toBe(
      "AWAITING_DOCUMENTS,REVISION_REQUIRED",
    );
    expect(
      applicationSearchSchema.safeParse({
        q: "",
        status: ["AWAITING_DOCUMENTS", "HACK"],
        serviceKey: "",
        page: 1,
        pageSize: 20,
      }).success,
    ).toBe(false);
    // Oluşturulma tarihi aralığı (URL `from`/`to`): yalnızca gerçek takvim günü kabul edilir.
    expect(
      applicationListFiltersSchema.parse({ createdFrom: "2026-11-01", createdTo: "2026-11-30" }),
    ).toMatchObject({ createdFrom: "2026-11-01", createdTo: "2026-11-30" });
    for (const bad of [
      "2026-02-30",
      "2026-13-01",
      "26-11-01",
      "1999-12-31",
      "2026-11-01T00:00",
      "x",
    ]) {
      expect(applicationListFiltersSchema.parse({ createdFrom: bad }).createdFrom, bad).toBe(
        undefined,
      );
    }
    expect(
      applicationSearchSchema.safeParse({
        q: "",
        status: [],
        serviceKey: "",
        page: 1,
        pageSize: 20,
        createdFrom: "2026-11-01",
        createdTo: undefined,
      }).success,
    ).toBe(true);
    expect(
      applicationSearchSchema.safeParse({
        q: "",
        status: [],
        serviceKey: "",
        page: 1,
        pageSize: 20,
        createdFrom: "2026-02-30",
      }).success,
    ).toBe(false);
    expect(
      applicationSearchSchema.safeParse({
        q: "x".repeat(101),
        status: [],
        serviceKey: "",
        page: 1,
        pageSize: 20,
      }).success,
    ).toBe(false);
    expect(
      applicationSearchSchema.safeParse({
        q: "a",
        status: [],
        serviceKey: "",
        page: 1,
        pageSize: 1000,
      }).success,
    ).toBe(false);
  });
});

describe("başvuru katmanı statik güvenceleri", () => {
  const actions = readFileSync("src/features/applications/actions.ts", "utf8");
  const service = readFileSync("src/features/applications/service.ts", "utf8");
  const queries = readFileSync("src/features/applications/queries.ts", "utf8");

  it("her action requireStaff + Zod ile başlar", () => {
    const bodies = actions.split("export async function ").slice(1);
    expect(bodies).toHaveLength(7);
    for (const body of bodies) {
      expect(body).toMatch(/await requireStaff\(\);/);
      expect(body).toMatch(/Schema\.safeParse\(input\)/);
    }
  });

  it("token/bağlantı/kişisel veri log'a yazılmaz; ayrı işlem kaydı (audit) tutulmaz (OD-32)", () => {
    expect(service).not.toMatch(/writeAuditLog|auditLogs|metadata:/);
    for (const source of [actions, service, queries]) {
      expect(source).not.toMatch(/console\.(log|info|debug)/);
      // Log çağrılarının veri kısmı (sabit etiket metni hariç) yalnızca hata kodu/değişken adı içerir.
      for (const call of source.matchAll(/console\.error\(\s*(?:`[^`]*`|"[^"]*"),([^;]*)\);/g)) {
        expect(call[1]).not.toMatch(/token|accessLink|phone|email|firstName|message|input/i);
      }
    }
  });

  it("listede token hash'i/şifreli kopya/arama metni istemciye gitmez", () => {
    const listBlock = queries.slice(
      queries.indexOf("export async function listApplications"),
      queries.indexOf("// ---------------------------------------------------------------- Detay"),
    );
    expect(listBlock).not.toMatch(/tokenHash|tokenCiphertext|searchText: applications/);
  });

  it("istemci bileşenleri sunucu modüllerini (yalnızca tip dışında) içe aktarmaz", () => {
    const dir = "src/features/applications/components";
    for (const file of readdirSync(dir)) {
      const source = readFileSync(join(dir, file), "utf8");
      if (!source.startsWith('"use client"')) continue;
      expect(source, file).not.toMatch(
        /^import (?!type)[^;]*from "(?:@\/server\/|\.\.\/service|\.\.\/queries|\.\.\/domain\/phone)/m,
      );
    }
  });
});
