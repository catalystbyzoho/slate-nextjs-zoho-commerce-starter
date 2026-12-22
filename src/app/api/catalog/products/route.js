import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api-response";
import { listCatalogProducts } from "@/lib/zoho/catalog";

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const result = await listCatalogProducts({
      search: searchParams.get("search") || "",
      categoryId: searchParams.get("categoryId") || "",
      sort: searchParams.get("sort") || "featured",
      inStockOnly: searchParams.get("inStockOnly") === "true",
      minPrice: searchParams.get("minPrice"),
      maxPrice: searchParams.get("maxPrice"),
      page: Number(searchParams.get("page") || 1),
      perPage: Number(searchParams.get("perPage") || 24),
    });

    return NextResponse.json(result);
  } catch (error) {
    return apiErrorResponse(error, "Failed to load products.");
  }
}
