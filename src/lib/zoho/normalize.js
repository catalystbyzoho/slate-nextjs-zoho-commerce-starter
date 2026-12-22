import { stripHtml } from "@/lib/format";

/**
 * Normalizes a Zoho image path (relative or absolute) into a full HTTPS URL.
 */
export function resolveZohoImageUrl(
  rawUrl,
  storeDomain,
  commerceBaseUrl = "https://commerce.zoho.in"
) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) {
    return rawUrl;
  }
  const cleanPath = rawUrl.startsWith("/") ? rawUrl : `/${rawUrl}`;
  if (storeDomain) {
    return `https://${storeDomain}${cleanPath}`;
  }
  return `${commerceBaseUrl}${cleanPath}`;
}

/**
 * Extracts Zoho Commerce image URLs from `documents`, preferring the CDN asset base
 * (`https://<cdn>/<orgId>/product-images/<productId>-<fileName>`) when available.
 */
function extractDocumentImages(
  documents,
  {
    entityId,
    folder = "product-images",
    fallbackAlt,
    storeDomain,
    commerceBaseUrl,
    cdnAssetBase,
  } = {}
) {
  if (!Array.isArray(documents) || documents.length === 0) return [];

  return [...documents]
    .sort(
      (a, b) =>
        Number(a.attachment_order ?? a.order ?? 0) -
        Number(b.attachment_order ?? b.order ?? 0)
    )
    .map((doc) => {
      const docId = doc?.document_id ? String(doc.document_id) : "";
      const fileName = doc?.file_name || doc?.name || "";
      if (!docId || !fileName) return null;

      let url = null;
      if (cdnAssetBase && entityId) {
        url = `${cdnAssetBase}/${folder}/${encodeURIComponent(
          `${entityId}-${fileName}`
        )}`;
      } else {
        const path = `/product-images/${encodeURIComponent(
          fileName
        )}/${encodeURIComponent(docId)}`;
        url = resolveZohoImageUrl(path, storeDomain, commerceBaseUrl);
      }

      return {
        id: docId,
        url,
        alt: doc.alter_text || doc.alternate_text || fallbackAlt || "",
        isFeatured: Boolean(
          doc.is_featured || Number(doc.attachment_order) === 1
        ),
      };
    })
    .filter((img) => Boolean(img?.url));
}

export function resolveLineItemImageUrl(
  item,
  { storeDomain, commerceBaseUrl, cdnAssetBase } = {}
) {
  const productId = item?.product_id ? String(item.product_id) : "";
  const variantId = item?.variant_id || item?.item_id ? String(item.variant_id || item.item_id) : "";
  const imageName = item?.image_name || "";

  if (cdnAssetBase && imageName && (productId || variantId)) {
    const folder = productId ? "product-images" : "variant-images";
    const entityId = productId || variantId;
    return `${cdnAssetBase}/${folder}/${encodeURIComponent(
      `${entityId}-${imageName}`
    )}`;
  }

  const rawImg =
    item?.image_url ||
    item?.image?.url ||
    (imageName && item?.image_document_id
      ? `/product-images/${encodeURIComponent(
          imageName
        )}/${encodeURIComponent(item.image_document_id)}`
      : null);

  return resolveZohoImageUrl(rawImg, storeDomain, commerceBaseUrl);
}

function toOptionalNumber(value, fallback = null) {
  return value !== undefined && value !== null && value !== ""
    ? Number(value)
    : fallback;
}

function normalizeExplicitImages(
  rawImages,
  { fallbackAlt = "", storeDomain, commerceBaseUrl } = {}
) {
  if (!Array.isArray(rawImages)) return [];
  return rawImages
    .map((img) => ({
      id: img?.id ? String(img.id) : "",
      url: resolveZohoImageUrl(
        typeof img === "string" ? img : img?.url || img?.image_url,
        storeDomain,
        commerceBaseUrl
      ),
      alt: img?.alternate_text || img?.title || fallbackAlt,
      isFeatured: Boolean(img?.is_featured),
    }))
    .filter((img) => Boolean(img.url));
}

/**
 * Normalizes a single variant from either Storefront API or Admin API shape.
 */
export function normalizeVariant(
  raw,
  { storeDomain, commerceBaseUrl, cdnAssetBase } = {}
) {
  if (!raw) return null;
  const variantId = String(raw.variant_id || raw.item_id || raw.id || "");
  const sellingPrice = Number(raw.selling_price ?? raw.rate ?? raw.price ?? 0);
  const labelPrice = Number(raw.label_price ?? raw.label_rate ?? raw.mrp ?? 0);

  const stockAvailable = toOptionalNumber(
    raw.stock_available ??
      raw.available_stock ??
      raw.actual_available_stock ??
      raw.stock_on_hand
  );

  const isOutOfStock =
    typeof raw.is_out_of_stock === "boolean"
      ? raw.is_out_of_stock
      : stockAvailable !== null
      ? stockAvailable <= 0
      : raw.status === "inactive";

  const options = Array.isArray(raw.options)
    ? raw.options.map((opt) => ({
        id: opt.id ? String(opt.id) : "",
        name: opt.name || "",
        value: opt.value || "",
        colorCode: opt.color_code || "",
      }))
    : extractAdminVariantOptions(raw);

  const explicitImages = normalizeExplicitImages(raw.images, {
    fallbackAlt: raw.name || "",
    storeDomain,
    commerceBaseUrl,
  });

  const documentImages = extractDocumentImages(raw.documents, {
    entityId: variantId,
    folder: "variant-images",
    fallbackAlt: raw.name || raw.variant_name,
    storeDomain,
    commerceBaseUrl,
    cdnAssetBase,
  });

  const images = explicitImages.length > 0 ? explicitImages : documentImages;

  return {
    variantId,
    sku: raw.sku || "",
    name: raw.name || raw.variant_name || "",
    sellingPrice: Number.isFinite(sellingPrice) ? sellingPrice : 0,
    labelPrice: Number.isFinite(labelPrice) ? labelPrice : 0,
    stockAvailable,
    isOutOfStock,
    isReturnable: Boolean(raw.is_returnable),
    options,
    images,
    customFields: Array.isArray(raw.custom_fields) ? raw.custom_fields : [],
  };
}

function extractAdminVariantOptions(raw) {
  const options = [];
  for (let i = 1; i <= 3; i += 1) {
    const name = raw[`attribute_name${i}`];
    const value = raw[`attribute_option_name${i}`];
    if (name && value) {
      options.push({
        id: String(raw[`attribute_option_id${i}`] || `${i}-${value}`),
        name,
        value,
        colorCode: "",
      });
    }
  }
  return options;
}

/**
 * Normalizes a product from Storefront API or Admin API into a consistent storefront shape.
 */
export function normalizeProduct(
  raw,
  { storeDomain, commerceBaseUrl, cdnAssetBase, currency = "INR" } = {}
) {
  if (!raw) return null;
  const productId = String(raw.product_id || raw.id || "");
  const variants = Array.isArray(raw.variants)
    ? raw.variants
        .map((v) =>
          normalizeVariant(v, { storeDomain, commerceBaseUrl, cdnAssetBase })
        )
        .filter(Boolean)
    : [];

  const firstVariant = variants[0] || null;
  const sellingPrice = Number(
    raw.selling_price ?? raw.min_price ?? firstVariant?.sellingPrice ?? 0
  );
  const labelPrice = Number(
    raw.label_price ?? raw.max_price ?? firstVariant?.labelPrice ?? 0
  );

  const productImages = normalizeExplicitImages(raw.images, {
    fallbackAlt: raw.name || "",
    storeDomain,
    commerceBaseUrl,
  });

  const documentImages = extractDocumentImages(raw.documents, {
    entityId: productId,
    folder: "product-images",
    fallbackAlt: raw.name,
    storeDomain,
    commerceBaseUrl,
    cdnAssetBase,
  });

  const variantImages = variants.flatMap((v) => v.images || []);
  const fallbackImageUrl = resolveZohoImageUrl(
    raw.image_url || raw.product_image_url,
    storeDomain,
    commerceBaseUrl
  );

  const images =
    productImages.length > 0
      ? productImages
      : documentImages.length > 0
      ? documentImages
      : variantImages.length > 0
      ? variantImages
      : fallbackImageUrl
      ? [
          {
            id: "primary",
            url: fallbackImageUrl,
            alt: raw.name || "",
            isFeatured: true,
          },
        ]
      : [];

  const totalStock = variants.reduce((sum, v) => {
    if (v.stockAvailable === null) return sum;
    return sum + Math.max(0, v.stockAvailable);
  }, 0);

  const hasTrackedStock = variants.some((v) => v.stockAvailable !== null);
  const isOutOfStock =
    typeof raw.is_out_of_stock === "boolean"
      ? raw.is_out_of_stock
      : variants.length > 0
      ? variants.every((v) => v.isOutOfStock)
      : false;

  return {
    productId,
    name: raw.name || "Untitled Product",
    handle: raw.handle || raw.seo_url || "",
    categoryId: raw.category_id ? String(raw.category_id) : "",
    categoryName: raw.category_name || "",
    shortDescription:
      raw.short_description || stripHtml(raw.description || "").slice(0, 160),
    descriptionHtml: raw.description || "",
    descriptionText: stripHtml(raw.description || raw.short_description || ""),
    sellingPrice: Number.isFinite(sellingPrice) ? sellingPrice : 0,
    labelPrice: Number.isFinite(labelPrice) ? labelPrice : 0,
    currency,
    isOutOfStock,
    stockAvailable: hasTrackedStock ? totalStock : null,
    showInStorefront: raw.show_in_storefront !== false,
    isReturnable: Boolean(raw.is_returnable),
    images,
    primaryImage: images[0]?.url || null,
    variants,
    createdTime: raw.created_time || null,
  };
}

export function normalizeCategory(raw) {
  if (!raw) return null;
  return {
    categoryId: String(raw.category_id || raw.id || ""),
    name: raw.name || raw.category_name || "Category",
    description: stripHtml(raw.description || ""),
    handle: raw.handle || raw.seo_url || "",
    parentCategoryId: raw.parent_category_id
      ? String(raw.parent_category_id)
      : null,
    productCount: typeof raw.product_count === "number" ? raw.product_count : null,
  };
}

export function normalizeCart(
  payload,
  { storeDomain, cdnAssetBase, currency = "INR" } = {}
) {
  const rawItems =
    Array.isArray(payload?.line_items) && payload.line_items.length > 0
      ? payload.line_items
      : Array.isArray(payload?.items)
      ? payload.items
      : [];

  const items = rawItems.map((item) => {
    const stockAvailable = toOptionalNumber(
      item.stock_available ?? item.available_stock
    );
    const sellingPrice = Number(item.selling_price ?? item.rate ?? 0);
    const quantity = Number(item.quantity) || 1;
    const maxOrderQty = toOptionalNumber(item.maximum_order_quantity);
    const minOrderQty = toOptionalNumber(item.minimum_order_quantity, 1);
    const totalPrice = Number(
      item.total_price ??
        item.item_total ??
        item.approximate_total ??
        sellingPrice * quantity
    );

    return {
      variantId: String(
        item.variant_id || item.product_variant_id || item.item_id || ""
      ),
      productId: item.product_id ? String(item.product_id) : "",
      name: item.name || "Product",
      sku: item.sku || "",
      quantity,
      minimumOrderQuantity: minOrderQty,
      maximumOrderQuantity: maxOrderQty,
      sellingPrice,
      labelPrice: Number(item.label_price ?? item.label_rate ?? 0),
      totalPrice,
      discountAmount: Number(item.discount_amount ?? 0),
      stockAvailable,
      isOutOfStock:
        typeof item.is_out_of_stock === "boolean"
          ? item.is_out_of_stock
          : stockAvailable !== null
          ? stockAvailable <= 0
          : false,
      isReturnable: Boolean(item.is_returnable),
      imageUrl: resolveLineItemImageUrl(item, { storeDomain, cdnAssetBase }),
    };
  });

  const subTotal = Number(payload?.sub_total ?? payload?.bcy_sub_total ?? 0);
  const totalPrice = Number(payload?.total_price ?? subTotal);

  return {
    cartId: payload?.cart_id || payload?.cart?.cart_id || null,
    count: items.reduce((acc, i) => acc + i.quantity, 0),
    currency: payload?.code || payload?.currency_code || currency,
    symbol: payload?.symbol || payload?.currency_symbol || "₹",
    subTotal,
    subTotalFormatted: payload?.sub_total_formatted || null,
    totalPrice,
    checkoutUrl: payload?.checkout_url || "/checkout",
    items,
  };
}
