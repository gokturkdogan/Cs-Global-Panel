import type { NextRequest } from "next/server";

import { errorJson } from "@/features/documents/http";
import {
  handleUploadCancel,
  handleUploadStatus,
} from "@/features/documents/upload-session-handlers";
import { messages } from "@/lib/messages";
import { getCurrentStaff } from "@/server/auth/staff";

/** Personel parçalı yükleme oturumu: POST = durum sorgusu, DELETE = iptal (PHASE 12.2). */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Params = { params: Promise<{ requirementId: string; sessionId: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  const staff = await getCurrentStaff();
  if (staff === null) return errorJson(401, "UNAUTHENTICATED", messages.files.unauthenticated);
  const { requirementId, sessionId } = await params;
  return handleUploadStatus(
    request,
    { kind: "STAFF", userId: staff.userId },
    requirementId,
    sessionId,
  );
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const staff = await getCurrentStaff();
  if (staff === null) return errorJson(401, "UNAUTHENTICATED", messages.files.unauthenticated);
  const { requirementId, sessionId } = await params;
  return handleUploadCancel(
    request,
    { kind: "STAFF", userId: staff.userId },
    requirementId,
    sessionId,
  );
}
