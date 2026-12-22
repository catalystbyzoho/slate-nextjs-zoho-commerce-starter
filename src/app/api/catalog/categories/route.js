import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-response";
import { listCategories } from "@/lib/zoho/catalog";

export async function GET() {
  try {
    const categories = await listCategories();
    return NextResponse.json({ categories });
  } catch (error) {
    return apiErrorResponse(error, "Failed to load categories.");
  }
}
