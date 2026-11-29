import type { NextRequest } from "next/server";

import { handleUploadInit } from "@/features/documents/upload-session-handlers";

import { resolveCustomerActor } from "@/app/api/portal/[context]/customer-actor";

/**
 * Müşteri parçalı PDF yüklemesi — oturum başlatma (PHASE 12.2, D-152). Kapsam yalnızca portal oturumundan
 * (D-095); bağlam uyuşmazlığı/iptal edilmiş bağlantı/silinen başvuru her istekte reddedilir.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ context: string; requirementId: string }> },
) {
  const { context, requirementId } = await params;
  const resolved = await resolveCustomerActor(context);
  if (!resolved.ok) return resolved.response;
  return handleUploadInit(request, resolved.actor, requirementId);
}
