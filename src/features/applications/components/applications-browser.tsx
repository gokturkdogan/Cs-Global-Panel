"use client";

import { ChevronLeft, ChevronRight, Plus, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";

import { EmptyState } from "@/components/dashboard/empty-state";
import {
  EmptyFolderIllustration,
  SearchEmptyIllustration,
} from "@/components/illustrations/illustrations";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { SEARCH_QUERY_MAX_LENGTH } from "@/config/constants";
import { CATALOG_SERVICES } from "@/config/service-catalog";
import { messages } from "@/lib/messages";

import { searchApplicationsAction } from "../actions";
import { APPLICATION_STATUS_PRESENTATION } from "../domain/status-labels";
import type { ApplicationList } from "../queries";
import {
  APPLICATION_PAGE_SIZES,
  APPLICATION_STATUS_FILTERS,
  type ApplicationListFilters,
} from "../schemas";
import { ApplicationTable } from "./application-table";

type Props = {
  readonly initial: ApplicationList;
  readonly filters: ApplicationListFilters;
};

const STATUS_OPTIONS = APPLICATION_STATUS_FILTERS.map((status) => ({
  value: status,
  label: status === "ALL" ? "Tüm durumlar" : APPLICATION_STATUS_PRESENTATION[status].label,
}));
const SERVICE_OPTIONS = [
  { value: "", label: "Tüm hizmetler" },
  ...CATALOG_SERVICES.map((service) => ({ value: service.key, label: service.name })),
];
const PAGE_SIZE_OPTIONS = APPLICATION_PAGE_SIZES.map((size) => ({
  value: String(size),
  label: String(size),
}));
const filterLabel = "text-xs font-medium text-muted-foreground";

/**
 * Başvuru listesi tarayıcısı. Kişisel veri içermeyen filtreler (durum, hizmet, sayfa, sayfa boyutu)
 * URL'de; ad/telefon/e-posta içerebilen ARAMA metni URL'ye yazılmaz — Server Action gövdesiyle
 * gönderilir (tarayıcı geçmişi ve erişim loglarına sızmaz). Arama sonucu sayfa yenilenince sıfırlanır.
 * Sayfa, URL filtreleri değişince bileşeni `key` ile yeniden kurar (geri/ileri gezinmesi tutarlı).
 */
export function ApplicationsBrowser({ initial, filters }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [searchResult, setSearchResult] = useState<ApplicationList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState(filters);
  const [pending, startTransition] = useTransition();
  const request = useRef(0);

  const result = activeQuery !== "" && searchResult !== null ? searchResult : initial;

  function urlFor(next: ApplicationListFilters) {
    const params = new URLSearchParams();
    if (next.status !== "ALL") params.set("status", next.status);
    if (next.serviceKey !== "") params.set("serviceKey", next.serviceKey);
    if (next.page !== 1) params.set("page", String(next.page));
    if (next.pageSize !== 20) params.set("pageSize", String(next.pageSize));
    const value = params.toString();
    return value === "" ? "/dashboard/applications" : `/dashboard/applications?${value}`;
  }

  function load(next: ApplicationListFilters, q = activeQuery) {
    setCurrent(next);
    setError(null);
    if (q === "") {
      startTransition(() => router.push(urlFor(next)));
      return;
    }
    const id = ++request.current;
    startTransition(async () => {
      const response = await searchApplicationsAction({ q, ...next });
      if (id !== request.current) return; // daha yeni bir istek var
      if (response.ok) setSearchResult(response.data);
      else setError(response.error.message);
      // Arama modunda URL değiştirilmez (bileşen sıfırlanmasın; arama metni zaten URL'de değil).
    });
  }

  function onSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = query.trim();
    setActiveQuery(q);
    if (q === "") setSearchResult(null);
    load({ ...current, page: 1 }, q);
  }

  function clearSearch() {
    setQuery("");
    setActiveQuery("");
    setSearchResult(null);
    load({ ...current, page: 1 }, "");
  }

  const filtered = activeQuery !== "" || current.status !== "ALL" || current.serviceKey !== "";

  return (
    <section
      aria-label="Başvuru listesi"
      aria-busy={pending}
      className="min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm"
    >
      <div className="grid gap-3 border-b bg-muted/30 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="grid gap-1.5">
          <form role="search" onSubmit={onSearch} className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="application-search" className="sr-only">
              Başvuru ara
            </label>
            <div className="relative min-w-0 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle-foreground"
              />
              <Input
                id="application-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                maxLength={SEARCH_QUERY_MAX_LENGTH}
                placeholder="Başvuru no, ad soyad, telefon veya e-posta"
                autoComplete="off"
                aria-describedby="application-search-hint"
                className="pl-9"
              />
            </div>
            <div className="flex gap-2">
              <Button
                type="submit"
                variant="outline"
                disabled={pending}
                className="flex-1 sm:flex-none"
              >
                Ara
              </Button>
              {activeQuery !== "" ? (
                <Button type="button" variant="ghost" onClick={clearSearch} disabled={pending}>
                  <X aria-hidden="true" />
                  Temizle
                </Button>
              ) : null}
            </div>
          </form>
          <p id="application-search-hint" className="text-xs text-subtle-foreground">
            Arama metni adres çubuğuna yazılmaz; sayfa yenilenince arama sıfırlanır.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:flex lg:self-start">
          <div className="grid min-w-0 gap-1 lg:w-48">
            <label htmlFor="filter-status" className={filterLabel}>
              Durum
            </label>
            <SelectField
              id="filter-status"
              options={STATUS_OPTIONS}
              value={current.status}
              disabled={pending}
              onValueChange={(value) =>
                load({
                  ...current,
                  status: value as ApplicationListFilters["status"],
                  page: 1,
                })
              }
            />
          </div>
          <div className="grid min-w-0 gap-1 lg:w-60">
            <label htmlFor="filter-service" className={filterLabel}>
              Hizmet
            </label>
            <SelectField
              id="filter-service"
              options={
                current.serviceKey === "" ||
                SERVICE_OPTIONS.some((option) => option.value === current.serviceKey)
                  ? SERVICE_OPTIONS
                  : // URL'deki anahtar katalogda yok (kaldırılmış hizmetin eski başvuruları): seçili değer görünür kalır.
                    [
                      ...SERVICE_OPTIONS,
                      { value: current.serviceKey, label: "Katalog dışı hizmet" },
                    ]
              }
              value={current.serviceKey}
              disabled={pending}
              onValueChange={(value) => load({ ...current, serviceKey: value, page: 1 })}
            />
          </div>
        </div>
      </div>

      {error ? (
        <p role="alert" className="px-4 py-6 text-center text-sm text-destructive-strong">
          {error}
        </p>
      ) : result.items.length === 0 ? (
        filtered ? (
          <EmptyState
            illustration={<SearchEmptyIllustration />}
            title={messages.applications.noResults}
          />
        ) : (
          <EmptyState
            illustration={<EmptyFolderIllustration />}
            title={messages.applications.emptyTitle}
            description={messages.applications.emptyDescription}
            action={
              <Button asChild>
                <Link prefetch={false} href="/dashboard/applications/new">
                  <Plus aria-hidden="true" />
                  Yeni Başvuru
                </Link>
              </Button>
            }
          />
        )
      ) : (
        <ApplicationTable items={result.items} />
      )}
      <nav
        aria-label="Sayfalama"
        className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/20 px-4 py-3 text-sm sm:px-5"
      >
        <p className="text-muted-foreground tabular-nums" data-testid="pagination-summary">
          {result.total} kayıt · Sayfa {result.page} / {result.pageCount}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="filter-page-size" className="text-xs text-muted-foreground">
            Sayfa başına
          </label>
          <SelectField
            id="filter-page-size"
            options={PAGE_SIZE_OPTIONS}
            value={String(current.pageSize)}
            disabled={pending}
            className="h-9 w-20"
            onValueChange={(value) =>
              load({
                ...current,
                pageSize: Number(value) as ApplicationListFilters["pageSize"],
                page: 1,
              })
            }
          />
          <Button
            variant="outline"
            size="sm"
            className="h-9"
            disabled={pending || result.page <= 1}
            onClick={() => load({ ...current, page: result.page - 1 })}
          >
            <ChevronLeft aria-hidden="true" />
            Önceki
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-9"
            disabled={pending || result.page >= result.pageCount}
            onClick={() => load({ ...current, page: result.page + 1 })}
          >
            Sonraki
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </nav>
    </section>
  );
}
