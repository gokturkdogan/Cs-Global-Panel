import type { NextRequest } from "next/server";

import { errorJson } from "@/features/documents/http";
import { handleUploadChunk } from "@/features/documents/upload-session-handlers";
import { messages } from "@/lib/messages";
import { getCurrentStaff } from "@/server/auth/staff";

/** Personel parçalı yükleme — ham ikili parça (≤ 4 000 000 bayt; PHASE 12.2). */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ requirementId: string; sessionId: string; index: string }> },
) {
  const staff = await getCurrentStaff();
  if (staff === null) return errorJson(401, "UNAUTHENTICATED", messages.files.unauthenticated);
  const { requirementId, sessionId, index } = await params;
  return handleUploadChunk(
    request,
    { kind: "STAFF", userId: staff.userId },
    requirementId,
    sessionId,
    index,
  );
}
