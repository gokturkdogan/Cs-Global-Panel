import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { findCatalogService, findDocumentTemplate } from "@/config/service-catalog";
import { TemplateLink } from "@/features/documents/components/template-link";
import { validatePdfIsolated } from "@/server/pdf/validate";

/** D-167: doldurulacak boş form şablonu (Amerika Vizesi — Emekli → DS-160 Ön Bilgi Formu). */
describe("evrak form şablonu", () => {
  const template = findDocumentTemplate("DS-160 Ön Bilgi Formu");

  it("zorunlu evrak olarak katalogda; şablon başlıkla bulunur, diğer evrakta yok", () => {
    const form = findCatalogService("vize-danismanlik/amerika-vizesi/emekli")!.documents.find(
      (document) => document.title === "DS-160 Ön Bilgi Formu",
    );
    expect(form?.isRequired).toBe(true);
    expect(template?.href).toBe("/forms/cs-global-ds160-on-bilgi-formu.pdf");
    expect(findDocumentTemplate("Pasaport fotoğrafı")).toBeNull();
  });

  it("şablon dosyası mevcut ve uygulamanın PDF doğrulamasından geçer (gömülü dosya/aktif içerik yok)", async () => {
    const path = join(process.cwd(), "public", template!.href);
    expect(existsSync(path)).toBe(true);
    const result = await validatePdfIsolated(new Uint8Array(readFileSync(path)));
    expect(result).toMatchObject({ ok: true });
  }, 30_000);

  it("bağlantı düz indirme; şablonsuz evrakta hiçbir şey çizilmez", () => {
    const html = renderToStaticMarkup(<TemplateLink title="DS-160 Ön Bilgi Formu" size="large" />);
    expect(html).toContain('href="/forms/cs-global-ds160-on-bilgi-formu.pdf"');
    expect(html).toContain('download=""');
    expect(renderToStaticMarkup(<TemplateLink title="Pasaport fotoğrafı" size="large" />)).toBe("");
  });
});
