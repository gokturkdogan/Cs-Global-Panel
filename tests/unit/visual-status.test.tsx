import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { InitialsAvatar, initialsOf } from "@/components/shared/initials-avatar";
import { SegmentedBar } from "@/components/shared/segmented-bar";
import { APPLICATION_STATUSES, DOCUMENT_STATUSES } from "@/config/statuses";
import {
  JourneyMeter,
  JourneyTrack,
  journeySummary,
} from "@/features/applications/components/application-journey";
import { CompletionRing } from "@/features/applications/components/completion-ring";
import { DocumentStatusBadge } from "@/features/applications/components/document-status-badge";
import {
  APPLICATION_STATUS_ICON,
  DOCUMENT_STATUS_ICON,
} from "@/features/applications/components/status-visuals";
import { documentKindOf } from "@/features/applications/domain/document-kind";
import { DOCUMENT_STATUS_PRESENTATION } from "@/features/applications/domain/document-status-labels";
import {
  APPLICATION_STATUS_PRESENTATION,
  APPLICATION_STATUS_STAFF_HINT,
} from "@/features/applications/domain/status-labels";
import { documentBreakdown, documentCompletion } from "@/features/customer-portal/domain/progress";
import {
  ReviewMarkIcon,
  UploadedFile,
  reviewMarkOf,
} from "@/features/documents/components/uploaded-file";

/**
 * PHASE 13.2 görsel statü ve ilerleme sistemi: görsel bileşenler yalnızca mevcut modeli (BR §11) çizer,
 * hesap üretmez; iptal/geri dönüş/onay durumları yanlış "tamamlandı" göstermez; sıfır payda güvenlidir.
 */
const count = (html: string, needle: string) => html.split(needle).length - 1;

describe("ortak statü eşlemesi", () => {
  it("her başvuru ve evrak statüsünün ikonu, tonu ve personel açıklaması var", () => {
    for (const status of APPLICATION_STATUSES) {
      expect(APPLICATION_STATUS_ICON[status]).toBeDefined();
      expect(APPLICATION_STATUS_PRESENTATION[status].tone).toBeTruthy();
      expect(APPLICATION_STATUS_STAFF_HINT[status].length).toBeGreaterThan(10);
    }
    for (const status of DOCUMENT_STATUSES) {
      expect(DOCUMENT_STATUS_ICON[status]).toBeDefined();
    }
  });

  it("anlam renkleri: onay yeşil, düzeltme amber, iptal kırmızı; 'Yüklendi' onay rengiyle karışmaz", () => {
    expect(APPLICATION_STATUS_PRESENTATION.COMPLETED.tone).toBe("success");
    expect(APPLICATION_STATUS_PRESENTATION.REVISION_REQUIRED.tone).toBe("warning");
    expect(APPLICATION_STATUS_PRESENTATION.CANCELLED.tone).toBe("destructive");
    expect(DOCUMENT_STATUS_PRESENTATION.APPROVED.tone).toBe("success");
    expect(DOCUMENT_STATUS_PRESENTATION.UPLOADED.tone).not.toBe("success");
    expect(DOCUMENT_STATUS_PRESENTATION.REVISION_REQUIRED.tone).toBe("warning");
  });

  it("evrak rozeti metin + dekoratif ikon içerir", () => {
    for (const status of DOCUMENT_STATUSES) {
      const html = renderToStaticMarkup(<DocumentStatusBadge status={status} />);
      expect(html).toContain(DOCUMENT_STATUS_PRESENTATION[status].label);
      expect(html).toContain('aria-hidden="true"');
    }
  });
});

describe("başvuru yolculuğu (stepper)", () => {
  it("aktif aşama aria-current ile; tamamlananlar yalnızca modeldeki kadar", () => {
    const html = renderToStaticMarkup(<JourneyTrack status="UNDER_REVIEW" layout="staff" />);
    expect(count(html, 'data-state="done"')).toBe(2);
    expect(count(html, 'aria-current="step"')).toBe(1);
    expect(html).toContain("Evrak İnceleme");
  });

  it("düzeltme: 2. aşama aktif + 'Düzeltme bekleniyor'; sonraki aşamalar tamamlanmış görünmez", () => {
    const html = renderToStaticMarkup(<JourneyTrack status="REVISION_REQUIRED" layout="portal" />);
    expect(count(html, 'data-state="done"')).toBe(1);
    expect(html).toContain("Düzeltme bekleniyor");
    expect(count(html, 'data-state="upcoming"')).toBe(9); // portal: 11 müşteri aşaması (D-219)
  });

  it("personel düzeni kompakt: adım altı durum metni yok; düzeltme amber düğüm + aria-current ile", () => {
    const html = renderToStaticMarkup(<JourneyTrack status="REVISION_REQUIRED" layout="staff" />);
    expect(html).toContain("cs-step-warning");
    expect(html).not.toContain("Düzeltme bekleniyor");
    expect(html).not.toContain("Sırada"); // ("Tamamlandı" son adımın adında geçer)
    expect(count(html, 'aria-current="step"')).toBe(1);
  });

  it("evraklar onaylandı: aktif aşama yok (sahte ilerleme yok), sıradaki aşama gösterilir", () => {
    const html = renderToStaticMarkup(<JourneyTrack status="DOCUMENTS_APPROVED" layout="staff" />);
    expect(html).not.toContain('aria-current="step"');
    expect(count(html, 'data-state="done"')).toBe(3);
    expect(journeySummary("DOCUMENTS_APPROVED")).toMatchObject({
      kind: "steps",
      done: 3,
      focus: "DS-160",
      focusIsCurrent: false,
    });
  });

  it("DS-160, Randevu Hesabı, Vize Harcı (OD-36/37): 4.–6. aşamalar sırayla aktif", () => {
    const ds160 = renderToStaticMarkup(<JourneyTrack status="DS160" layout="staff" />);
    expect(count(ds160, 'data-state="done"')).toBe(3);
    expect(count(ds160, 'aria-current="step"')).toBe(1);
    expect(journeySummary("DS160")).toMatchObject({ focus: "DS-160", focusIsCurrent: true });
    expect(journeySummary("APPOINTMENT_ACCOUNT")).toMatchObject({
      done: 4,
      focus: "Randevu Hesabı",
      focusIsCurrent: true,
    });
    expect(journeySummary("VISA_FEE")).toMatchObject({
      done: 5,
      focus: "Vize Harcı",
      focusIsCurrent: true,
    });
  });

  it("portal (D-219): Randevu Hesabı, Randevu Alma ve Geri Bildirim müşteriye görünmez", () => {
    const html = renderToStaticMarkup(
      <JourneyTrack status="APPOINTMENT_ACCOUNT" layout="portal" />,
    );
    expect(count(html, "<li")).toBe(11);
    expect(html).not.toContain("Randevu Hesabı");
    expect(html).not.toContain("Randevu Alma");
    expect(html).not.toContain("Geri Bildirim");
    expect(journeySummary("APPOINTMENT_ACCOUNT", "customer")).toMatchObject({
      done: 4,
      focus: "Vize Harcı",
      total: 11,
    });
    expect(journeySummary("APPOINTMENT_BOOKING", "customer")).toMatchObject({
      focus: "Randevu Tarihi",
    });
    expect(journeySummary("FOLLOW_UP", "customer")).toMatchObject({ focus: "Randevu Günü" });
  });

  it("iptal: adım göstergesi ve sayaç çizilmez (tamamlandı gibi görünmez)", () => {
    expect(renderToStaticMarkup(<JourneyTrack status="CANCELLED" layout="staff" />)).toBe("");
    expect(renderToStaticMarkup(<JourneyMeter status="CANCELLED" />)).toBe("");
    expect(journeySummary("CANCELLED")).toEqual({ kind: "cancelled" });
  });

  it("geri alınan/yeniden açılan başvuru mevcut statüsüne göre çizilir", () => {
    // Eski kayıt: DOCUMENTS_APPROVED'da 4. aşama aktif değildir.
    const reverted = renderToStaticMarkup(
      <JourneyTrack status="DOCUMENTS_APPROVED" layout="staff" />,
    );
    expect(count(reverted, 'data-state="done"')).toBe(3);
    // T28 (APPOINTMENT_DAY → RESERVATIONS) sonrası Randevu Günü tamamlanmış görünmez.
    const reopened = renderToStaticMarkup(<JourneyTrack status="RESERVATIONS" layout="staff" />);
    expect(count(reopened, 'data-state="done"')).toBe(10);
    expect(count(reopened, 'aria-current="step"')).toBe(1);
  });

  it("sayaç metni ve çubuk yalnızca tamamlanan aşama sayısını taşır; progressbar rolü yok", () => {
    const html = renderToStaticMarkup(<JourneyMeter status="AWAITING_DOCUMENTS" />);
    expect(html).toContain("11 aşamadan 1 tamamlandı"); // portal sayacı müşteri aşamaları (D-219)
    expect(html).toMatch(/width="9\.09\d*%"/);
    expect(html).not.toContain("progressbar");
    expect(renderToStaticMarkup(<JourneyMeter status="COMPLETED" />)).toContain(
      "Tüm aşamalar tamamlandı",
    );
    // Personel detayı: kompakt sayaç.
    const compact = renderToStaticMarkup(<JourneyMeter status="AWAITING_DOCUMENTS" compact />);
    expect(compact).toContain("1/14 aşama tamamlandı");
    expect(compact).not.toContain("Şu anki aşama");
  });
});

describe("yüklenmiş dosya satırı ve inceleme işareti (D-166)", () => {
  it("onay ✓, düzeltme ✗, diğerleri bekliyor ⧗; işaret statü etiketiyle adlandırılır", () => {
    expect(reviewMarkOf("APPROVED")).toBe("approved");
    expect(reviewMarkOf("REVISION_REQUIRED")).toBe("rejected");
    expect(reviewMarkOf("UPLOADED")).toBe("pending");
    expect(reviewMarkOf("PENDING_REVIEW")).toBe("pending");
    const html = renderToStaticMarkup(<ReviewMarkIcon status="APPROVED" size="compact" />);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Onaylandı"');
  });

  it("yalnızca ad + indirme: görüntüleme, versiyon, boyut, tarih yok", () => {
    const html = renderToStaticMarkup(
      <UploadedFile
        filename="pasaport.pdf"
        downloadHref="/api/files/x?disposition=attachment"
        size="compact"
        testId="file"
      />,
    );
    expect(html).toContain("pasaport.pdf");
    expect(html).toContain('href="/api/files/x?disposition=attachment"');
    expect(html).toContain('download=""');
    const text = html.replace(/<[^>]+>/g, " ");
    expect(text).not.toMatch(/Görüntüle|\bv\d|KB|MB|Yüklendi:/);
  });
});

describe("evrak dökümü (BR-110…BR-112)", () => {
  const docs = [
    { isRequired: true, status: "APPROVED" },
    { isRequired: true, status: "PENDING_REVIEW" },
    { isRequired: true, status: "UPLOADED" },
    { isRequired: true, status: "REVISION_REQUIRED" },
    { isRequired: true, status: "NOT_UPLOADED" },
    { isRequired: false, status: "APPROVED" },
    { isRequired: false, status: "NOT_UPLOADED" },
  ] as const;

  it("gruplar ayrık, toplamı zorunlu evrak sayısı; isteğe bağlı ayrı sayılır", () => {
    const breakdown = documentBreakdown(docs);
    expect(breakdown).toEqual({
      approved: 1,
      inReview: 2,
      revision: 1,
      missing: 1,
      optionalTotal: 2,
      optionalUploaded: 1,
    });
    const completion = documentCompletion(docs);
    expect(breakdown.approved + breakdown.inReview).toBe(completion.requiredUploaded);
    expect(breakdown.approved + breakdown.inReview + breakdown.revision + breakdown.missing).toBe(
      completion.requiredTotal,
    );
  });

  it("yükleme ve onay ayrı değerlerdir (tek yüzdede birleşmez)", () => {
    const completion = documentCompletion(docs);
    expect(completion.percent).toBe(60);
    expect(completion.requiredApproved).toBe(1);
  });

  it("sıfır evrak: NaN/yüzde üretilmez, segment çubuğu çizilmez", () => {
    expect(documentBreakdown([])).toEqual({
      approved: 0,
      inReview: 0,
      revision: 0,
      missing: 0,
      optionalTotal: 0,
      optionalUploaded: 0,
    });
    expect(documentCompletion([]).percent).toBeNull();
    expect(
      renderToStaticMarkup(
        <SegmentedBar
          label="x"
          total={0}
          segments={[{ key: "a", label: "A", value: 0, tone: "info" }]}
        />,
      ),
    ).toBe("");
  });
});

describe("SVG göstergeler", () => {
  it("segment çubuğu gerçek oranları nitelikle çizer, satır içi stil yok", () => {
    const html = renderToStaticMarkup(
      <SegmentedBar
        label="Durumlar"
        total={4}
        segments={[
          { key: "a", label: "A", value: 1, tone: "success" },
          { key: "b", label: "B", value: 3, tone: "info" },
          { key: "c", label: "C", value: 0, tone: "warning" },
        ]}
      />,
    );
    expect(html).toContain('x="0%" width="25%"');
    expect(html).toContain('x="25%" width="75%"');
    expect(html).not.toContain("style=");
    expect(html).toContain('aria-label="Durumlar"');
  });

  it("ilerleme halkası sınırlanır ve dekoratiftir", () => {
    const html = renderToStaticMarkup(<CompletionRing percent={140} caption="yüklendi" />);
    expect(html).toContain("%100");
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("NaN");
    expect(html).not.toContain("style=");
  });
});

describe("evrak türü ikonu ve avatar (yalnızca görsel)", () => {
  it("başlık anahtar kelimelerinden tür; eşleşme yoksa genel", () => {
    expect(documentKindOf("Pasaport fotoğrafı")).toBe("passport");
    expect(documentKindOf("Kimlik fotoğrafı")).toBe("identity");
    expect(documentKindOf("E-devletten: Vukuatlı nüfus kaydı")).toBe("family");
    expect(documentKindOf("E-devletten: SGK hizmet dökümü")).toBe("employment");
    expect(documentKindOf("Banka Dökümü")).toBe("bank");
    expect(documentKindOf("Varsa eski vizeler ve giriş-çıkış damgaları")).toBe("visa");
    expect(documentKindOf("Ek Belge")).toBe("generic");
    // D-217: personel belgeleri ve formlar.
    expect(documentKindOf("DS-160 Ön Bilgi Formu")).toBe("form");
    expect(documentKindOf("DS-160 Onay Belgesi")).toBe("confirmation");
    expect(documentKindOf("Randevu Onay Belgesi")).toBe("confirmation");
    expect(documentKindOf("Dilekçe")).toBe("petition");
    expect(documentKindOf("Otel Rezervasyonu")).toBe("hotel");
    expect(documentKindOf("Uçak Bileti Rezervasyonu")).toBe("travel");
    expect(documentKindOf("Seyahat Sağlık Sigortası")).toBe("insurance");
  });

  it("baş harfler Türkçe kurala uyar; avatar dekoratif ve yerel", () => {
    expect(initialsOf("ismail çelik")).toBe("İÇ");
    expect(initialsOf("Ada")).toBe("A");
    expect(initialsOf("  ")).toBe("?");
    const html = renderToStaticMarkup(<InitialsAvatar name="Ayşe Çelik" />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toMatch(/<img|https?:/);
  });
});
