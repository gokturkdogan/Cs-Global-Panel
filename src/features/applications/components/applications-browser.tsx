"use client";

import {
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  LoaderCircle,
  Plane,
  Plus,
  Search,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";

import { EmptyState } from "@/components/dashboard/empty-state";
import {
  EmptyFolderIllustration,
  SearchEmptyIllustration,
} from "@/components/illustrations/illustrations";
import { Button } from "@/components/ui/button";
import { DateRangePicker, formatDateRange } from "@/components/ui/date-range-picker";
import { SelectField, type SelectOption } from "@/components/ui/select";
import { TONE } from "@/components/ui/tone";
import { SEARCH_QUERY_MAX_LENGTH } from "@/config/constants";
import { CATALOG_SERVICES } from "@/config/service-catalog";
import { APPLICATION_STATUSES } from "@/config/statuses";
import { messages } from "@/lib/messages";
import { cn } from "@/lib/utils";

import { searchApplicationsAction } from "../actions";
import { APPLICATION_STATUS_PRESENTATION } from "../domain/status-labels";
import type { ApplicationList } from "../queries";
import {
  APPLICATION_PAGE_SIZES,
  applicationListFiltersSchema,
  normalizeStatusList,
  statusListParam,
  type ApplicationListFilters,
} from "../schemas";
import { MultiSelectField } from "@/components/ui/multi-select";

import { ApplicationTable } from "./application-table";
import { APPLICATION_STATUS_ICON } from "./status-visuals";

type Props = {
  readonly initial: ApplicationList;
  readonly filters: ApplicationListFilters;
};

/** Yazmayı bitirince arama kendiliğinden çalışır (Enter beklemeden hemen). */
const SEARCH_DEBOUNCE_MS = 300;

/** D-214: durum filtresi çoklu seçim; "Tüm durumlar" seçimsiz hâldir (menüde ayrı öğe). */
const STATUS_OPTIONS: readonly SelectOption[] = APPLICATION_STATUSES.map((status) => {
  const Icon = APPLICATION_STATUS_ICON[status];
  const { label, tone } = APPLICATION_STATUS_PRESENTATION[status];
  return {
    value: status,
    label,
    icon: <Icon aria-hidden="true" className={cn("size-4 shrink-0", TONE[tone].text)} />,
  };
});
const SERVICE_ICON = <Plane aria-hidden="true" className="size-4 shrink-0 text-primary" />;
const SERVICE_OPTIONS: readonly SelectOption[] = [
  {
    value: "",
    label: "Tüm hizmetler",
    icon: <LayoutGrid aria-hidden="true" className="size-4 shrink-0 text-subtle-foreground" />,
  },
  ...CATALOG_SERVICES.map((service) => ({
    value: service.key,
    label: service.name,
    icon: SERVICE_ICON,
  })),
];
const PAGE_SIZE_OPTIONS = APPLICATION_PAGE_SIZES.map((size) => ({
  value: String(size),
  label: `${size} / sayfa`,
}));

/** D-215: filtre seçiliyken kutu marka mavisi, içindeki metin ve ikonlar beyaz. */
const ACTIVE_TRIGGER =
  "border-primary bg-primary text-primary-foreground hover:border-primary-hover hover:bg-primary-hover [&_span]:text-primary-foreground [&_svg]:text-primary-foreground";

function urlFor(next: ApplicationListFilters) {
  const params = new URLSearchParams();
  if (next.status.length > 0) params.set("status", statusListParam(next.status));
  if (next.serviceKey !== "") params.set("serviceKey", next.serviceKey);
  if (next.createdFrom) params.set("from", next.createdFrom);
  if (next.createdTo) params.set("to", next.createdTo);
  if (next.page !== 1) params.set("page", String(next.page));
  if (next.pageSize !== 20) params.set("pageSize", String(next.pageSize));
  const value = params.toString();
  return value === "" ? "/dashboard/applications" : `/dashboard/applications?${value}`;
}

function filtersFromLocation(): ApplicationListFilters {
  const params = new URLSearchParams(window.location.search);
  const get = (name: string) => params.get(name) ?? undefined;
  return applicationListFiltersSchema.parse({
    status: get("status"),
    serviceKey: get("serviceKey"),
    createdFrom: get("from"),
    createdTo: get("to"),
    page: get("page"),
    pageSize: get("pageSize"),
  });
}

const sameFilters = (a: ApplicationListFilters, b: ApplicationListFilters) =>
  urlFor(a) === urlFor(b);

/** Kısa sayfa listesi: 1 … 4 5 6 … 12 (en fazla 7 düğme). */
function pageItems(page: number, count: number): (number | "gap")[] {
  if (count <= 7) return Array.from({ length: count }, (_, index) => index + 1);
  const wanted = [1, count, page - 1, page, page + 1].filter((n) => n >= 1 && n <= count);
  const sorted = [...new Set(wanted)].sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  for (const n of sorted) {
    const last = out[out.length - 1];
    if (typeof last === "number" && n - last > 1) out.push(n - last === 2 ? last + 1 : "gap");
    out.push(n);
  }
  return out;
}

/**
 * Başvuru listesi tarayıcısı. Arama, durum, hizmet, oluşturulma tarihi aralığı, sayfa ve sayfa boyutu TEK
 * istekte (Server Action) birlikte uygulanır; en son istek kazanır (eski yanıtlar yok sayılır), istek
 * sürerken mevcut liste soluk görünür ve üstte ilerleme çizgisi akar.
 * Kişisel veri içermeyen filtreler URL'ye `history.replaceState` ile yazılır (yenileme ve paylaşılan adres
 * aynı filtreyi açar); ad/telefon/e-posta içerebilen ARAMA metni URL'ye, geçmişe ve tarayıcı depolamasına
 * yazılmaz (D-085) — yalnızca istek gövdesindedir ve sayfa yenilenince sıfırlanır.
 */
export function ApplicationsBrowser({ initial, filters }: Props) {
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [result, setResult] = useState<ApplicationList>(initial);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState(filters);
  const [pending, startTransition] = useTransition();
  const request = useRef(0);

  function load(next: ApplicationListFilters, q = activeQuery) {
    setCurrent(next);
    setActiveQuery(q);
    setError(null);
    if (!sameFilters(next, filtersFromLocation())) {
      window.history.replaceState(window.history.state, "", urlFor(next));
    }
    const id = ++request.current;
    startTransition(async () => {
      const response = await searchApplicationsAction({
        q,
        status: next.status,
        serviceKey: next.serviceKey,
        page: next.page,
        pageSize: next.pageSize,
        createdFrom: next.createdFrom,
        createdTo: next.createdTo,
      });
      if (id !== request.current) return; // daha yeni bir istek var
      if (response.ok) setResult(response.data);
      else setError(response.error.message);
    });
  }

  // Geri/ileri ile dönüldüğünde önbellekteki çizim adres çubuğundaki filtrelerden eski olabilir: eşitle.
  const syncWithLocation = useEffectEvent(() => {
    const fromUrl = filtersFromLocation();
    if (!sameFilters(fromUrl, filters)) load(fromUrl, "");
  });
  useEffect(() => {
    const timer = window.setTimeout(syncWithLocation, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const searchAfterTyping = useEffectEvent((q: string) => {
    if (q !== activeQuery) load({ ...current, page: 1 }, q);
  });
  useEffect(() => {
    const q = query.trim();
    const timer = window.setTimeout(() => searchAfterTyping(q), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query]);

  function onSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    load({ ...current, page: 1 }, query.trim());
  }

  function clearSearch() {
    setQuery("");
    load({ ...current, page: 1 }, "");
  }

  const statusLabels = STATUS_OPTIONS.filter((option) =>
    (current.status as readonly string[]).includes(option.value),
  ).map((option) => option.label);
  const serviceOptions =
    current.serviceKey === "" || SERVICE_OPTIONS.some((o) => o.value === current.serviceKey)
      ? SERVICE_OPTIONS
      : // URL'deki anahtar katalogda yok (kaldırılmış hizmetin eski başvuruları): seçili değer görünür kalır.
        [
          ...SERVICE_OPTIONS,
          { value: current.serviceKey, label: "Katalog dışı hizmet", icon: SERVICE_ICON },
        ];
  const serviceOption = serviceOptions.find((option) => option.value === current.serviceKey);
  const dateRange = { from: current.createdFrom ?? "", to: current.createdTo ?? "" };
  const dateLabel = formatDateRange(dateRange);

  type ChipKey = "q" | "status" | "service" | "date";
  const chips: { key: ChipKey; label: ReactNode; name: string }[] = [];
  if (activeQuery !== "") {
    chips.push({
      key: "q",
      name: "Aramayı kaldır",
      label: (
        <>
          Arama: <span className="max-w-40 truncate font-medium">“{activeQuery}”</span>
        </>
      ),
    });
  }
  if (current.status.length > 0) {
    chips.push({
      key: "status",
      name: "Durum filtresini kaldır",
      label: (
        <>
          Durum: <span className="max-w-64 truncate font-medium">{statusLabels.join(", ")}</span>
        </>
      ),
    });
  }
  if (current.serviceKey !== "") {
    chips.push({
      key: "service",
      name: "Hizmet filtresini kaldır",
      label: (
        <>
          Hizmet: <span className="max-w-48 truncate font-medium">{serviceOption?.label}</span>
        </>
      ),
    });
  }
  if (dateLabel !== null) {
    chips.push({
      key: "date",
      name: "Tarih filtresini kaldır",
      label: (
        <>
          Oluşturulma: <span className="font-medium tabular-nums">{dateLabel}</span>
        </>
      ),
    });
  }
  const filtered = chips.length > 0;

  function removeChip(key: ChipKey) {
    if (key === "q") clearSearch();
    else if (key === "status") load({ ...current, status: [], page: 1 });
    else if (key === "service") load({ ...current, serviceKey: "", page: 1 });
    else load({ ...current, createdFrom: undefined, createdTo: undefined, page: 1 });
  }

  function clearAll() {
    setQuery("");
    load(
      {
        ...current,
        status: [],
        serviceKey: "",
        createdFrom: undefined,
        createdTo: undefined,
        page: 1,
      },
      "",
    );
  }

  return (
    <section
      aria-label="Başvuru listesi"
      aria-busy={pending}
      className="relative min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm"
    >
      <div className="grid gap-3 border-b bg-linear-to-b from-muted/50 to-muted/10 p-3 sm:p-4">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <form role="search" onSubmit={onSearch} className="relative min-w-0 flex-1">
            <label htmlFor="application-search" className="sr-only">
              Başvuru ara
            </label>
            {pending ? (
              <LoaderCircle
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 animate-spin text-primary motion-reduce:animate-none"
              />
            ) : (
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle-foreground"
              />
            )}
            <input
              id="application-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              maxLength={SEARCH_QUERY_MAX_LENGTH}
              placeholder="No, ad soyad, telefon, e-posta…"
              autoComplete="off"
              enterKeyHint="search"
              className="h-10 w-full min-w-0 rounded-lg border border-input bg-card pr-10 pl-9 text-base shadow-xs transition-[border-color,box-shadow] duration-(--duration-fast) outline-none placeholder:text-subtle-foreground hover:border-border-strong focus-visible:border-ring md:text-sm [&::-webkit-search-cancel-button]:hidden"
            />
            {query !== "" ? (
              <button
                type="button"
                aria-label="Aramayı temizle"
                onClick={clearSearch}
                className="absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-subtle-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            ) : null}
          </form>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:shrink-0">
            <MultiSelectField
              id="filter-status"
              options={STATUS_OPTIONS}
              value={current.status}
              allLabel="Tüm durumlar"
              manyLabel={(count) => `${count} durum`}
              leading={
                <span className="sr-only shrink-0 text-muted-foreground lg:not-sr-only">Durum</span>
              }
              className={cn("lg:w-62", current.status.length > 0 && ACTIVE_TRIGGER)}
              onValueChange={(values) =>
                load({ ...current, status: normalizeStatusList(values), page: 1 })
              }
            />
            <SelectField
              id="filter-service"
              options={serviceOptions}
              value={current.serviceKey}
              leading={
                <span className="sr-only shrink-0 text-muted-foreground lg:not-sr-only">
                  Hizmet
                </span>
              }
              className={cn("lg:w-56", current.serviceKey !== "" && ACTIVE_TRIGGER)}
              onValueChange={(value) => load({ ...current, serviceKey: value, page: 1 })}
            />
            <DateRangePicker
              id="filter-created"
              value={dateRange}
              className="col-span-2 sm:col-span-1 lg:w-64"
              onValueChange={({ from, to }) =>
                load({
                  ...current,
                  createdFrom: from || undefined,
                  createdTo: to || undefined,
                  page: 1,
                })
              }
            />
          </div>
        </div>
        {filtered ? (
          <div className="flex flex-wrap items-center gap-1.5" data-testid="active-filters">
            {chips.map((chip) => (
              <span
                key={chip.key}
                className="cs-pop-in inline-flex h-7 max-w-full items-center gap-1 rounded-full border border-primary/25 bg-card pr-1 pl-2.5 text-xs text-foreground shadow-xs"
              >
                <span className="flex min-w-0 items-center gap-1 text-muted-foreground [&>span]:text-foreground">
                  {chip.label}
                </span>
                <button
                  type="button"
                  aria-label={chip.name}
                  onClick={() => removeChip(chip.key)}
                  className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-subtle-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <X aria-hidden="true" className="size-3" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={clearAll}
              className="ml-1 rounded-md px-1.5 py-1 text-xs font-medium text-primary-dark hover:bg-primary-light focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              Tümünü temizle
            </button>
            <span className="ml-auto text-xs text-subtle-foreground tabular-nums">
              {result.total} sonuç
            </span>
          </div>
        ) : null}
      </div>

      <div aria-hidden="true" className="relative h-0.5">
        {pending ? <div className="cs-loading-bar absolute inset-0" /> : null}
      </div>

      <div
        className={cn(
          "transition-opacity duration-(--duration-fast)",
          pending && "pointer-events-none opacity-55",
        )}
      >
        {error ? (
          <p role="alert" className="px-4 py-6 text-center text-sm text-destructive-strong">
            {error}
          </p>
        ) : result.items.length === 0 ? (
          filtered ? (
            <EmptyState
              illustration={<SearchEmptyIllustration />}
              title={messages.applications.noResults}
              action={
                <Button variant="outline" onClick={clearAll}>
                  Filtreleri temizle
                </Button>
              }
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
      </div>

      <nav
        aria-label="Sayfalama"
        className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/20 px-3 py-2.5 text-sm sm:px-4"
      >
        <p className="text-muted-foreground tabular-nums" data-testid="pagination-summary">
          {result.total} kayıt · Sayfa {result.page} / {result.pageCount}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <SelectField
            id="filter-page-size"
            aria-label="Sayfa başına kayıt"
            options={PAGE_SIZE_OPTIONS}
            value={String(current.pageSize)}
            className="h-9 w-34"
            onValueChange={(value) =>
              load({
                ...current,
                pageSize: Number(value) as ApplicationListFilters["pageSize"],
                page: 1,
              })
            }
          />
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              className="size-9"
              aria-label="Önceki sayfa"
              disabled={result.page <= 1}
              onClick={() => load({ ...current, page: result.page - 1 })}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <ol className="hidden items-center gap-1 sm:flex">
              {pageItems(result.page, result.pageCount).map((item, index) =>
                item === "gap" ? (
                  <li
                    key={`gap-${index}`}
                    aria-hidden="true"
                    className="w-6 text-center text-subtle-foreground"
                  >
                    …
                  </li>
                ) : (
                  <li key={item}>
                    <button
                      type="button"
                      aria-label={`Sayfa ${item}`}
                      aria-current={item === result.page ? "page" : undefined}
                      onClick={() => item !== result.page && load({ ...current, page: item })}
                      className={cn(
                        "inline-flex h-9 min-w-9 items-center justify-center rounded-lg px-2 text-sm tabular-nums transition-colors duration-(--duration-fast) focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                        item === result.page
                          ? "bg-primary font-semibold text-primary-foreground shadow-xs"
                          : "text-foreground hover:bg-muted",
                      )}
                    >
                      {item}
                    </button>
                  </li>
                ),
              )}
            </ol>
            <Button
              variant="outline"
              size="icon-sm"
              className="size-9"
              aria-label="Sonraki sayfa"
              disabled={result.page >= result.pageCount}
              onClick={() => load({ ...current, page: result.page + 1 })}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      </nav>
    </section>
  );
}
