import type { NextRequest } from "next/server";

import {
  handleUploadCancel,
  handleUploadStatus,
} from "@/features/documents/upload-session-handlers";

import { resolveCustomerActor } from "@/app/api/portal/[context]/customer-actor";

/** Müşteri parçalı yükleme oturumu: POST = durum sorgusu, DELETE = iptal (PHASE 12.2). */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = {
  params: Promise<{ context: string; requirementId: string; sessionId: string }>;
};

export async function POST(request: NextRequest, { params }: Params) {
  const { context, requirementId, sessionId } = await params;
  const resolved = await resolveCustomerActor(context);
  if (!resolved.ok) return resolved.response;
  return handleUploadStatus(request, resolved.actor, requirementId, sessionId);
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const { context, requirementId, sessionId } = await params;
  const resolved = await resolveCustomerActor(context);
  if (!resolved.ok) return resolved.response;
  return handleUploadCancel(request, resolved.actor, requirementId, sessionId);
}
