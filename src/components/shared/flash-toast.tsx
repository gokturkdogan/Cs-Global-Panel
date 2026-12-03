"use client";

import { useEffect } from "react";

import { useToast } from "./toast";

/**
 * Sunucu bileşeninden gelen tek seferlik bildirim (ör. silme sonrası yönlendirme). Gösterildikten sonra
 * adres çubuğundan `param` kaldırılır; yenilemede tekrar çıkmaz.
 */
export function FlashToast({
  tone,
  text,
  param,
}: {
  readonly tone: "success" | "danger";
  readonly text: string;
  readonly param: string;
}) {
  const toast = useToast();
  useEffect(() => {
    toast(tone, text);
    const url = new URL(window.location.href);
    url.searchParams.delete(param);
    window.history.replaceState(window.history.state, "", url);
    // Yalnızca ilk görünümde çalışır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
