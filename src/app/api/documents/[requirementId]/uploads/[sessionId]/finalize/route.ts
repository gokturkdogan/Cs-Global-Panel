import type { NextRequest } from "next/server";

import { errorJson } from "@/features/documents/http";
import { handleUploadFinalize } from "@/features/documents/upload-session-handlers";
import { messages } from "@/lib/messages";
import { getCurrentStaff } from "@/server/auth/staff";

/** Personel parçalı yükleme — tamamlama (birleştirme, tam doğrulama, tek PUT; PHASE 12.2). */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ requirementId: string; sessionId: string }> },
) {
  const staff = await getCurrentStaff();
  if (staff === null) return errorJson(401, "UNAUTHENTICATED", messages.files.unauthenticated);
  const { requirementId, sessionId } = await params;
  return handleUploadFinalize(
    request,
    { kind: "STAFF", userId: staff.userId },
    requirementId,
    sessionId,
  );
}
