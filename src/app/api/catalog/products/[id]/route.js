import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-response";
import { getProductById } from "@/lib/zoho/catalog";

export async function GET(_request, { params }) {
  try {
    const { id } = await params;
    const product = await getProductById(id);
    return NextResponse.json({ product });
  } catch (error) {
    return apiErrorResponse(error, "Failed to load product details.");
  }
}
