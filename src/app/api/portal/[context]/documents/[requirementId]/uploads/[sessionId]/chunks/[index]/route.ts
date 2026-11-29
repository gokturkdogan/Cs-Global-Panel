import type { NextRequest } from "next/server";

import { handleUploadChunk } from "@/features/documents/upload-session-handlers";

import { resolveCustomerActor } from "@/app/api/portal/[context]/customer-actor";

/** Müşteri parçalı yükleme — ham ikili parça (≤ 4 000 000 bayt; PHASE 12.2). */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PUT(
  request: NextRequest,
  {
    params,
  }: {
    params: Promise<{ context: string; requirementId: string; sessionId: string; index: string }>;
  },
) {
  const { context, requirementId, sessionId, index } = await params;
  const resolved = await resolveCustomerActor(context);
  if (!resolved.ok) return resolved.response;
  return handleUploadChunk(request, resolved.actor, requirementId, sessionId, index);
}
