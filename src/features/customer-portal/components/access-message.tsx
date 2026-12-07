import {
  BrokenLinkIllustration,
  CompassIllustration,
} from "@/components/illustrations/illustrations";
import { messages } from "@/lib/messages";

import { ContactCard } from "./contact-card";
import { ReloadButton } from "./reload-button";

export type AccessMessageKind = "invalid" | "expired" | "context_mismatch" | "unavailable";

const COPY: Record<AccessMessageKind, { title: string; description: string }> = {
  invalid: {
    title: messages.portal.invalidTitle,
    description: messages.portal.invalidDescription,
  },
  expired: {
    title: messages.portal.expiredTitle,
    description: messages.portal.expiredDescription,
  },
  context_mismatch: {
    title: messages.portal.contextTitle,
    description: messages.portal.contextDescription,
  },
  unavailable: {
    title: messages.portal.unavailableTitle,
    description: messages.portal.unavailableDescription,
  },
};

/**
 * Erişim yoksa gösterilen genel ekran: başvuru/müşteri bilgisi, token veya hata ayrıntısı içermez.
 * PHASE 13.2: illüstrasyon (bağlantı sorunları için ayrık halkalar; diğerleri pusula) — tümü dekoratif.
 */
export function AccessMessage({ kind }: { readonly kind: AccessMessageKind }) {
  const { title, description } = COPY[kind];
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-5" data-portal-state={kind}>
      <section className="cs-enter grid justify-items-center gap-3 rounded-3xl border bg-card px-5 py-10 text-center shadow-sm">
        {kind === "invalid" || kind === "expired" ? (
          <BrokenLinkIllustration />
        ) : (
          <CompassIllustration />
        )}
        <h1 className="text-2xl leading-8 font-semibold tracking-tight text-foreground">{title}</h1>
        <p className="max-w-md text-base text-muted-foreground">{description}</p>
        {kind === "unavailable" ? <ReloadButton /> : null}
      </section>
      <ContactCard />
    </div>
  );
}
