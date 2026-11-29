import type { NextRequest } from "next/server";

import { handleUploadFinalize } from "@/features/documents/upload-session-handlers";

import { resolveCustomerActor } from "@/app/api/portal/[context]/customer-actor";

/** Müşteri parçalı yükleme — tamamlama (birleştirme, tam doğrulama, tek PUT; PHASE 12.2). */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ context: string; requirementId: string; sessionId: string }> },
) {
  const { context, requirementId, sessionId } = await params;
  const resolved = await resolveCustomerActor(context);
  if (!resolved.ok) return resolved.response;
  return handleUploadFinalize(request, resolved.actor, requirementId, sessionId);
}
