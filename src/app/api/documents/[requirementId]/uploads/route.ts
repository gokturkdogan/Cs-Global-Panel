import type { NextRequest } from "next/server";

import { errorJson } from "@/features/documents/http";
import { handleUploadInit } from "@/features/documents/upload-session-handlers";
import { messages } from "@/lib/messages";
import { getCurrentStaff } from "@/server/auth/staff";

/**
 * Personel parçalı PDF yüklemesi — oturum başlatma (PHASE 12.2, D-152). Yalnızca 4 000 000 bayttan büyük
 * dosyalar; JSON gövde (expectedVersion, sizeBytes, sha256, filename). Oturum her istekte doğrulanır.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ requirementId: string }> },
) {
  const staff = await getCurrentStaff();
  if (staff === null) return errorJson(401, "UNAUTHENTICATED", messages.files.unauthenticated);
  const { requirementId } = await params;
  return handleUploadInit(request, { kind: "STAFF", userId: staff.userId }, requirementId);
}
