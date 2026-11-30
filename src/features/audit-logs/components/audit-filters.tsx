"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { AUDIT_PAGE_SIZES } from "@/config/constants";
import { AUDIT_ACTOR_TYPES, AUDIT_RESOURCE_TYPES, type StaffRole } from "@/config/statuses";
import { messages } from "@/lib/messages";

import { resolveAuditApplicationAction } from "../actions";
import {
  AUDIT_ACTION_LABELS,
  AUDIT_ACTOR_LABELS,
  AUDIT_RESOURCE_LABELS,
  KNOWN_AUDIT_ACTIONS,
} from "../domain/labels";
import { auditUrl } from "../domain/url";
import type { AuditFilters } from "../schemas";

const fieldLabel = "text-xs font-medium text-muted-foreground";

const ACCOUNT_LABELS = { admin: "ADMIN", employee: "EMPLOYEE" } as const;

type Props = {
  readonly filters: AuditFilters;
  readonly staff: readonly { id: string; username: string; accountType: StaffRole }[];
  readonly applicationNumber: string | null;
};

export function AuditFiltersForm({ filters, staff, applicationNumber }: Props) {
  const router = useRouter();
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [number, setNumber] = useState(applicationNumber ?? "");
  // PHASE 11 (11.B): mobilde 7 alanlı form ilk ekranı kaplıyordu → < 1024px katlanır; etkin filtre
  // sayısı düğmede görünür. Masaüstünde her zaman açık.
  const activeCount = [
    filters.from,
    filters.to,
    filters.action,
    filters.actorType,
    filters.staffId,
    filters.resourceType,
    filters.applicationId,
  ].filter((value) => value !== undefined && value !== null && value !== "").length;
  const [expanded, setExpanded] = useState(false);
  const sortedActions = [...KNOWN_AUDIT_ACTIONS].sort((a, b) =>
    AUDIT_ACTION_LABELS[a].localeCompare(AUDIT_ACTION_LABELS[b], "tr"),
  );

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const from = String(data.get("from") ?? "");
    const to = String(data.get("to") ?? "");
    if (from !== "" && to !== "" && from > to) {
      setError(messages.auditLogs.invalidRange);
      return;
    }
    setError(null);
    const base = {
      from,
      to,
      action: String(data.get("action") ?? ""),
      actorType: String(data.get("actorType") ?? ""),
      staffId: String(data.get("staffId") ?? ""),
      resourceType: String(data.get("resourceType") ?? ""),
      pageSize: Number(data.get("pageSize") ?? 20),
    };
    const trimmed = number.trim();
    startTransition(async () => {
      if (trimmed === "") {
        router.push(auditUrl(base));
        return;
      }
      const result = await resolveAuditApplicationAction({ applicationNumber: trimmed });
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      router.push(auditUrl({ ...base, applicationId: result.data.applicationId }));
    });
  }

  return (
    <div className="grid gap-2">
      <Button
        type="button"
        variant="outline"
        className="justify-between lg:hidden"
        aria-expanded={expanded}
        aria-controls={`${id}-form`}
        onClick={() => setExpanded((value) => !value)}
        data-testid="audit-filters-toggle"
      >
        {expanded ? "Filtreleri gizle" : "Filtreleri göster"}
        {activeCount > 0 ? (
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary tabular-nums">
            {activeCount} etkin
          </span>
        ) : null}
      </Button>
      <form
        id={`${id}-form`}
        onSubmit={onSubmit}
        className={`${expanded ? "grid" : "hidden"} gap-x-3 gap-y-4 rounded-2xl border bg-card p-4 shadow-sm sm:grid-cols-2 lg:grid lg:grid-cols-4`}
        data-testid="audit-filters"
        aria-label="İşlem geçmişi filtreleri"
      >
        <div className="grid gap-1.5">
          <label className={fieldLabel} htmlFor={`${id}-from`}>
            Başlangıç tarihi
          </label>
          <DatePicker id={`${id}-from`} name="from" defaultValue={filters.from ?? ""} />
        </div>
        <div className="grid gap-1.5">
          <label className={fieldLabel} htmlFor={`${id}-to`}>
            Bitiş tarihi
          </label>
          <DatePicker id={`${id}-to`} name="to" defaultValue={filters.to ?? ""} />
        </div>
        <div className="grid gap-1.5">
          <label className={fieldLabel} htmlFor={`${id}-action`}>
            İşlem türü
          </label>
          <SelectField
            id={`${id}-action`}
            name="action"
            defaultValue={filters.action ?? ""}
            options={[
              { value: "", label: "Tümü" },
              ...sortedActions.map((action) => ({
                value: action,
                label: AUDIT_ACTION_LABELS[action],
              })),
            ]}
          />
        </div>
        <div className="grid gap-1.5">
          <label className={fieldLabel} htmlFor={`${id}-actor`}>
            Aktör türü
          </label>
          <SelectField
            id={`${id}-actor`}
            name="actorType"
            defaultValue={filters.actorType ?? ""}
            options={[
              { value: "", label: "Tümü" },
              ...AUDIT_ACTOR_TYPES.map((type) => ({
                value: type,
                label: AUDIT_ACTOR_LABELS[type],
              })),
            ]}
          />
        </div>
        <div className="grid gap-1.5">
          <label className={fieldLabel} htmlFor={`${id}-staff`}>
            Personel
          </label>
          <SelectField
            id={`${id}-staff`}
            name="staffId"
            defaultValue={filters.staffId ?? ""}
            options={[
              { value: "", label: "Tümü" },
              ...staff.map((member) => ({
                value: member.id,
                label: `${member.username} (${ACCOUNT_LABELS[member.accountType]})`,
              })),
            ]}
          />
        </div>
        <div className="grid gap-1.5">
          <label className={fieldLabel} htmlFor={`${id}-resource`}>
            Kayıt türü
          </label>
          <SelectField
            id={`${id}-resource`}
            name="resourceType"
            defaultValue={filters.resourceType ?? ""}
            options={[
              { value: "", label: "Tümü" },
              ...AUDIT_RESOURCE_TYPES.map((type) => ({
                value: type,
                label: AUDIT_RESOURCE_LABELS[type],
              })),
            ]}
          />
        </div>
        <div className="grid gap-1.5">
          <label className={fieldLabel} htmlFor={`${id}-number`}>
            Başvuru numarası
          </label>
          <Input
            id={`${id}-number`}
            value={number}
            onChange={(event) => setNumber(event.target.value)}
            placeholder="CS-2026-000001"
            autoComplete="off"
            maxLength={32}
          />
        </div>
        <div className="grid gap-1.5">
          <label className={fieldLabel} htmlFor={`${id}-size`}>
            Sayfa boyutu
          </label>
          <SelectField
            id={`${id}-size`}
            name="pageSize"
            defaultValue={String(filters.pageSize)}
            options={AUDIT_PAGE_SIZES.map((size) => ({ value: String(size), label: String(size) }))}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4">
          <Button type="submit" disabled={pending}>
            {pending ? "Uygulanıyor…" : "Filtrele"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => {
              setNumber("");
              setError(null);
              startTransition(() => router.push("/dashboard/audit-logs"));
            }}
          >
            Filtreleri temizle
          </Button>
          <p role="alert" aria-live="polite" className="text-sm text-destructive-strong">
            {error}
          </p>
        </div>
      </form>
    </div>
  );
}
