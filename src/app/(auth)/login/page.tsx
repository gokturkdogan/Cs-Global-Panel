import { FileSearch, KeyRound, Route } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { LoginIllustration } from "@/components/illustrations/illustrations";
import { Logo } from "@/components/shared/logo";
import { company } from "@/config/company";
import { LoginForm } from "@/features/auth/components/login-form";
import { getCurrentStaff } from "@/server/auth/staff";

export const metadata: Metadata = { title: "Personel Girişi | CS Global" };

/** Ürünün mevcut işlevleri (yalnızca tanıtım metni; yeni özellik değil). */
const HIGHLIGHTS = [
  { icon: FileSearch, text: "Evrak toplama ve inceleme tek yerde" },
  { icon: Route, text: "Her başvurunun aşamasını anında görün" },
  { icon: KeyRound, text: "Müşteriye özel, hesapsız güvenli bağlantı" },
] as const;

/**
 * Tek ortak personel giriş ekranı (ADMIN ve EMPLOYEE aynı ekranı kullanır — OD-24). PHASE 13.2: geniş ekranda
 * lacivert marka paneli + illüstrasyon; dar ekranda yalnızca form (başlık ve düğme ilk ekranda kalır).
 * Marka adı sayfada tek kez geçer (form sütunundaki logo).
 */
export default async function LoginPage() {
  if ((await getCurrentStaff()) !== null) redirect("/dashboard");

  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="cs-ink-surface relative hidden flex-col justify-between overflow-hidden p-10 lg:flex xl:p-14">
        <p className="text-xs font-semibold tracking-[0.1em] text-ink-accent uppercase">
          Personel çalışma alanı
        </p>
        <LoginIllustration className="mx-auto w-full max-w-md" />
        <div className="grid gap-5">
          <p className="max-w-md text-[1.75rem] leading-tight font-semibold tracking-tight text-balance">
            Başvurular, evraklar ve süreçler tek bir çalışma alanında.
          </p>
          <ul className="grid gap-3">
            {HIGHLIGHTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-sm text-ink-muted">
                <span
                  aria-hidden="true"
                  className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.08] text-ink-accent ring-1 ring-ink-line"
                >
                  <Icon className="size-4" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="flex items-center justify-center px-4 py-10 sm:px-6">
        <div className="cs-enter grid w-full max-w-sm gap-8">
          <Logo withTagline />
          <div className="grid gap-1.5">
            <p className="text-sm font-medium text-primary">{company.productName}</p>
            <h1 className="font-heading text-[1.75rem] leading-tight font-semibold tracking-tight text-foreground">
              Personel Girişi
            </h1>
            <p className="text-base text-muted-foreground">
              Kullanıcı adınız ve şifrenizle giriş yapın.
            </p>
          </div>
          <div className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
            <LoginForm />
          </div>
        </div>
      </div>
    </main>
  );
}
