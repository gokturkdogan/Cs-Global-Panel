/**
 * Ortak anlamsal ton sistemi (PHASE 13.2 — DESIGN_SYSTEM §0.4). Rozet, ikon karosu, nokta, SVG segment ve
 * metin aynı tondan beslenir; böylece bir statü her ekranda aynı renk ve ikonla görünür. Renk tek başına
 * anlam taşımaz: her kullanımda metin etiketi de bulunur (WCAG 1.4.1).
 */
export type Tone = "neutral" | "info" | "processing" | "success" | "warning" | "destructive";

type ToneStyle = {
  /** Yumuşak zemin + güçlü metin (rozet, bilgi şeridi). */
  readonly soft: string;
  /** İkon karosu (yuvarlak). */
  readonly tile: string;
  /** Küçük durum noktası. */
  readonly dot: string;
  /** SVG dolgu (segmentli çubuk, halka). */
  readonly fill: string;
  /** SVG çizgi. */
  readonly stroke: string;
  /** Güçlü metin. */
  readonly text: string;
};

export const TONE: Record<Tone, ToneStyle> = {
  neutral: {
    soft: "bg-muted text-muted-foreground ring-foreground/10",
    tile: "bg-muted text-muted-foreground",
    dot: "bg-subtle-foreground",
    fill: "fill-border-strong",
    stroke: "stroke-border-strong",
    text: "text-muted-foreground",
  },
  info: {
    soft: "bg-info-soft text-info-strong ring-info-strong/20",
    tile: "bg-info-soft text-info-strong",
    dot: "bg-info",
    fill: "fill-info",
    stroke: "stroke-info",
    text: "text-info-strong",
  },
  processing: {
    soft: "bg-processing-soft text-processing-strong ring-processing-strong/20",
    tile: "bg-processing-soft text-processing-strong",
    dot: "bg-processing",
    fill: "fill-processing",
    stroke: "stroke-processing",
    text: "text-processing-strong",
  },
  success: {
    soft: "bg-success-soft text-success-strong ring-success-strong/20",
    tile: "bg-success-soft text-success-strong",
    dot: "bg-success",
    fill: "fill-success",
    stroke: "stroke-success",
    text: "text-success-strong",
  },
  warning: {
    soft: "bg-warning-soft text-warning-strong ring-warning-strong/25",
    tile: "bg-warning-soft text-warning-strong",
    dot: "bg-warning",
    fill: "fill-warning",
    stroke: "stroke-warning",
    text: "text-warning-strong",
  },
  destructive: {
    soft: "bg-destructive-soft text-destructive-strong ring-destructive-strong/20",
    tile: "bg-destructive-soft text-destructive-strong",
    dot: "bg-destructive",
    fill: "fill-destructive",
    stroke: "stroke-destructive",
    text: "text-destructive-strong",
  },
};
