import { NextResponse } from "next/server";
import { readRuntimeControls } from "@/lib/emergency-controls";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await readRuntimeControls(), { headers: { "Cache-Control": "private, no-store" } });
}
