"use client";

import { Copy, KeyRound, Link2 } from "lucide-react";
import { WhatsAppIcon, WHATSAPP_BUTTON } from "@/components/icons/whatsapp-icon";
import { useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/clipboard";
import { formatDateTime } from "@/lib/format";
import { messages } from "@/lib/messages";

import { revealAccessLinkAction, rotateAccessLinkAction } from "../actions";
import { LinkStatusBadge } from "./link-status-badge";
import { WhatsAppShareDialog } from "./whatsapp-share-dialog";

type Props = {
  readonly applicationId: string;
  readonly applicationNumber: string;
  readonly activeLink: { readonly tokenId: string; readonly createdAt: string } | null;
  /** Sunucuda çözülmüş aktif bağlantı (OD-34: sürekli görünür); çözülemezse `null`. */
  readonly initialLink: string | null;
  readonly lastRevokedAt: string | null;
};

type Notice = { readonly kind: "status" | "alert"; readonly text: string };

/**
 * Müşteri bağlantısı yönetimi (BR-100…BR-107). OD-34: aktif bağlantı personel detayında sürekli görünür
 * (sunucuda çözülür, sayfa `no-store`). OD-35: "Bağlantıyı Yenile" ve "Bağlantıyı İptal Et" düğmeleri şimdilik
 * panelde yok — sunucu action'ları ve servisleri (`rotateAccessLinkAction`, `revokeAccessLinkAction`) korunur.
 * Aktif bağlantı yoksa "Yeni bağlantı oluştur" (yenileme action'ı) kalır.
 */
export function AccessLinkCard({
  applicationId,
  applicationNumber,
  activeLink,
  initialLink,
  lastRevokedAt,
}: Props) {
  const [revealed, setRevealed] = useState<{ link: string; tokenId: string } | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  // Sunucudaki aktif bağlantı değiştiyse (başka sekme/hesap) çözülmüş eski bağlantı gösterilmez.
  const shown =
    activeLink === null
      ? null
      : revealed !== null && revealed.tokenId === activeLink.tokenId
        ? revealed.link
        : initialLink;

  async function run<T>(work: () => Promise<T>): Promise<T | undefined> {
    if (busy.current) return undefined;
    busy.current = true;
    setPending(true);
    try {
      return await work();
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function reveal(): Promise<string | null> {
    if (shown !== null) return shown;
    const result = await revealAccessLinkAction({ applicationId });
    if (!result.ok) {
      setNotice({ kind: "alert", text: result.error.message });
      return null;
    }
    if (result.data.accessLink === null) {
      setNotice({ kind: "alert", text: messages.applications.linkUnavailable });
      return null;
    }
    setRevealed({ link: result.data.accessLink, tokenId: result.data.accessTokenId });
    return result.data.accessLink;
  }

  async function copy() {
    await run(async () => {
      const link = await reveal();
      if (link === null) return;
      setNotice(
        (await copyText(link))
          ? { kind: "status", text: messages.applications.linkCopied }
          : { kind: "alert", text: messages.applications.copyFailed },
      );
    });
  }

  async function rotate(): Promise<boolean> {
    const result = await rotateAccessLinkAction({
      applicationId,
      expectedActiveTokenId: activeLink?.tokenId ?? null,
    });
    if (!result.ok) {
      setNotice({ kind: "alert", text: result.error.message });
      return false;
    }
    setRevealed({ link: result.data.accessLink, tokenId: result.data.accessTokenId });
    setNotice({
      kind: "status",
      text: result.data.previousTokenId
        ? messages.applications.linkRotated
        : messages.applications.linkCreated,
    });
    return true;
  }

  return (
    <section
      aria-labelledby="access-link-title"
      className="grid content-start gap-4 rounded-2xl border bg-card p-5 shadow-sm"
      data-testid="access-link-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="access-link-title"
          className="flex items-center gap-2.5 text-base leading-6 font-semibold"
        >
          <span
            aria-hidden="true"
            className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-teal-soft text-[#0f6b62]"
          >
            <KeyRound className="size-4" />
          </span>
          Müşteri erişim bağlantısı
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="destructive">Yalnızca müşteriyle paylaşın</Badge>
          <LinkStatusBadge active={activeLink !== null} />
        </div>
      </div>

      {activeLink !== null ? (
        <>
          <div className="grid gap-1">
            <label htmlFor="access-link-value" className="text-sm font-medium">
              Bağlantı
            </label>
            <input
              id="access-link-value"
              readOnly
              value={shown ?? "Bağlantı şu anda gösterilemiyor"}
              onFocus={(event) => event.currentTarget.select()}
              className="h-10 w-full rounded-lg border border-input bg-muted/40 px-3 text-sm"
              data-sensitive="access-link"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button
              className="h-11 xl:h-10"
              disabled={pending}
              onClick={() => void copy()}
              aria-label="Bağlantıyı kopyala"
            >
              <Copy aria-hidden="true" />
              Kopyala
            </Button>
            <WhatsAppShareDialog
              applicationId={applicationId}
              applicationNumber={applicationNumber}
              trigger={
                <Button
                  className={`h-11 xl:h-10 ${WHATSAPP_BUTTON}`}
                  disabled={pending}
                  aria-label="WhatsApp ile paylaş"
                >
                  <WhatsAppIcon />
                  WhatsApp
                </Button>
              }
            />
          </div>
        </>
      ) : (
        <div className="grid gap-3">
          <p className="text-sm text-foreground">
            Bu başvurunun aktif bağlantısı yok.
            {lastRevokedAt ? (
              <>
                {" "}
                Son iptal: <time dateTime={lastRevokedAt}>{formatDateTime(lastRevokedAt)}</time>
              </>
            ) : null}
          </p>
          <Button className="h-11 w-fit" disabled={pending} onClick={() => void run(rotate)}>
            <Link2 aria-hidden="true" />
            Yeni bağlantı oluştur
          </Button>
        </div>
      )}
      {notice ? (
        <p
          role={notice.kind}
          className={
            notice.kind === "alert"
              ? "text-sm text-destructive-strong"
              : "text-sm text-primary-dark"
          }
        >
          {notice.text}
        </p>
      ) : null}
    </section>
  );
}
