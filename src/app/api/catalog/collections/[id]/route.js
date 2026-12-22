import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-response";
import { getCollectionById } from "@/lib/zoho/catalog";

export async function GET(_request, { params }) {
  try {
    const { id } = await params;
    const collection = await getCollectionById(id);
    return NextResponse.json(collection);
  } catch (error) {
    return apiErrorResponse(error, "Failed to load collection.");
  }
}
