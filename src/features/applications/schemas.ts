import { z } from "zod";

import { SEARCH_QUERY_MAX_LENGTH } from "@/config/constants";
import { SERVICE_KEY_MAX_LENGTH, SERVICE_KEY_PATTERN } from "@/config/service-catalog";
import { APPLICATION_STATUSES, type ApplicationStatus } from "@/config/statuses";
import { messages } from "@/lib/messages";

/**
 * Başvuru girdileri (PHASE 06). İstemci ve sunucu ortak; sunucu doğrulaması zorunludur. Telefonun
 * geçerliliği ve E.164 normalizasyonu yalnızca sunucuda (`domain/phone.ts`, libphonenumber-js) yapılır.
 * Tüm nesneler `.strict()`: statü, hizmet snapshot'ı, evrak listesi, aktör, token alanı gönderilirse
 * girdi bütünüyle reddedilir (mass assignment).
 */

const m = messages.applications.validation;
const codePoints = (value: string) => [...value].length;

// Ad/soyad: Türkçe ve uluslararası harfler, birleşik işaretler, boşluk, kesme, tire, nokta.
const PERSON_NAME_PATTERN = /^\p{L}[\p{L}\p{M} '’.-]*$/u;

function personName(required: string, invalid: string) {
  return z
    .string({ error: required })
    .transform((value) => value.normalize("NFC").replace(/\s+/g, " ").trim())
    .superRefine((value, ctx) => {
      if (value === "") ctx.addIssue({ code: "custom", message: required });
      else if (codePoints(value) > 100) ctx.addIssue({ code: "custom", message: m.nameLength });
      else if (!PERSON_NAME_PATTERN.test(value)) ctx.addIssue({ code: "custom", message: invalid });
    });
}

const phoneInput = z
  .string({ error: m.phoneRequired })
  .transform((value) => value.trim())
  .superRefine((value, ctx) => {
    if (value === "") ctx.addIssue({ code: "custom", message: m.phoneRequired });
    else if (value.length > 32 || !/^[0-9+()\-.\s]+$/.test(value))
      ctx.addIssue({ code: "custom", message: m.phoneInvalid });
  });

const emailInput = z
  .string({ error: m.emailRequired })
  .transform((value) => value.trim().toLowerCase())
  .superRefine((value, ctx) => {
    if (value === "") ctx.addIssue({ code: "custom", message: m.emailRequired });
    else if (
      value.length > 254 ||
      !z.email().safeParse(value).success ||
      !/^[^@\s]+@[^@\s]+$/.test(value)
    )
      ctx.addIssue({ code: "custom", message: m.emailInvalid });
  });

const id = z.uuid();

export const customerFieldsSchema = z
  .object({
    firstName: personName(m.firstNameRequired, m.nameInvalid),
    lastName: personName(m.lastNameRequired, m.nameInvalid),
    phone: phoneInput,
    email: emailInput,
  })
  .strict();

const serviceKeyInput = z
  .string({ error: m.serviceRequired })
  .min(1, { error: m.serviceRequired })
  .max(SERVICE_KEY_MAX_LENGTH)
  .regex(SERVICE_KEY_PATTERN, { error: m.serviceRequired });

/**
 * Liste filtresi: boş (tümü) veya geçerli biçimde bir hizmet anahtarı. Menü yalnızca katalog hizmetlerini
 * sunar; katalogdan kaldırılmış bir hizmetin eski başvuruları da URL ile filtrelenebilir (parametreli sorgu).
 */
const serviceKeyFilter = z
  .string()
  .max(SERVICE_KEY_MAX_LENGTH)
  .regex(SERVICE_KEY_PATTERN)
  .or(z.literal(""));

export const createApplicationSchema = customerFieldsSchema
  .extend({
    /** Formun tekrar gönderiminde (çift tıklama, ağ hatası) aynı başvuruyu döndürmek için. */
    idempotencyKey: id,
    /** Kod içi katalog anahtarı (OD-31); katalogda seçilebilir olduğu sunucuda doğrulanır. */
    serviceKey: serviceKeyInput,
  })
  .strict();

export const updateCustomerSchema = customerFieldsSchema
  .extend({ applicationId: id, expectedVersion: z.number().int().min(1) })
  .strict();

export const applicationRefSchema = z.object({ applicationId: id }).strict();

/** İptal/yenileme: istemcinin gördüğü aktif token kimliği (yoksa null) — eski onay yeni bağlantıyı iptal edemez. */
export const accessLinkMutationSchema = z
  .object({ applicationId: id, expectedActiveTokenId: id.nullable() })
  .strict();

/**
 * Oluşturulma tarihi filtresi: `yyyy-mm-dd` (Europe/Istanbul takvim günü, uçlar dahil). Kişisel veri
 * değildir → URL'de taşınabilir (`from`, `to`). Geçersiz/var olmayan gün reddedilir.
 */
const dayFilter = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const [y, m, d] = value.split("-").map(Number) as [number, number, number];
    const date = new Date(Date.UTC(y, m - 1, d));
    return y >= 2000 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  });

export const APPLICATION_PAGE_SIZES = [10, 20, 50] as const;
/**
 * D-214: durum filtresi birden çok statü alır (boş = tüm durumlar). URL'de `status=A,B` (kişisel veri
 * değil); geçersiz değerler atlanır, tekrarlar tekilleşir, sıra süreç sırasına göre (kararlı URL).
 */
export function normalizeStatusList(values: readonly string[]): ApplicationStatus[] {
  const picked = new Set(values);
  return APPLICATION_STATUSES.filter((status) => picked.has(status));
}

export function statusListParam(statuses: readonly ApplicationStatus[]): string {
  return normalizeStatusList(statuses).join(",");
}

const statusListFilter = z
  .string()
  .optional()
  .transform((value) => normalizeStatusList(value ? value.split(",") : []))
  .catch([]);

/** URL'de tutulan, kişisel veri içermeyen filtreler. Geçersiz değerler varsayılana döner. */
export const applicationListFiltersSchema = z.object({
  status: statusListFilter,
  serviceKey: serviceKeyFilter.catch(""),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
  pageSize: z.coerce
    .number()
    .refine((value): value is (typeof APPLICATION_PAGE_SIZES)[number] =>
      (APPLICATION_PAGE_SIZES as readonly number[]).includes(value),
    )
    .catch(20),
  createdFrom: dayFilter.optional().catch(undefined),
  createdTo: dayFilter.optional().catch(undefined),
});
export type ApplicationListFilters = z.output<typeof applicationListFiltersSchema>;

/** Arama (kişisel veri içerebilir): URL'ye yazılmaz, Server Action gövdesinde gelir. */
export const applicationSearchSchema = z
  .object({
    q: z
      .string()
      .transform((value) => value.trim())
      .pipe(z.string().max(SEARCH_QUERY_MAX_LENGTH)),
    status: z
      .array(z.enum(APPLICATION_STATUSES))
      .max(APPLICATION_STATUSES.length)
      .transform((values) => normalizeStatusList(values)),
    serviceKey: serviceKeyFilter,
    page: z.number().int().min(1).max(100_000),
    pageSize: z.union([z.literal(10), z.literal(20), z.literal(50)]),
    createdFrom: dayFilter.optional(),
    createdTo: dayFilter.optional(),
  })
  .strict();

export type CreateApplicationInput = z.input<typeof createApplicationSchema>;
export type UpdateCustomerInput = z.input<typeof updateCustomerSchema>;
export type ApplicationSearchInput = z.input<typeof applicationSearchSchema>;
