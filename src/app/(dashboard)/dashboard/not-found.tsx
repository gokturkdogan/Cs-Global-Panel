import Link from "next/link";

import { EmptyState } from "@/components/dashboard/empty-state";
import { CompassIllustration } from "@/components/illustrations/illustrations";
import { Button } from "@/components/ui/button";
import { messages } from "@/lib/messages";

export default function DashboardNotFound() {
  return (
    <div className="rounded-2xl border bg-card shadow-sm">
      <EmptyState
        illustration={<CompassIllustration />}
        title={messages.dashboard.notFoundTitle}
        description={messages.dashboard.notFoundDescription}
        action={
          <Button asChild variant="outline">
            <Link href="/dashboard">Genel Bakış&apos;a dön</Link>
          </Button>
        }
      />
    </div>
  );
}
