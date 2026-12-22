import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Layers } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardTitle } from "@/components/ui/card";

export function CollectionCard({
  href,
  title,
  description = "",
  imageUrl = null,
  imageAlt = "",
  itemCount = null,
  kicker = null,
}) {
  return (
    <Link href={href} className="group block h-full">
      <Card className="h-full gap-0 py-0 shadow-(--storefront-shadow-card) transition-all duration-200 hover:ring-ring/60 hover:shadow-(--storefront-shadow-card-hover)">
        <div className="relative aspect-[16/10] w-full overflow-hidden bg-(--storefront-surface-media)">
          {imageUrl ? (
            <Image
              src={imageUrl}
              alt={imageAlt || title}
              fill
              unoptimized
              className="object-cover transition-transform duration-500 group-hover:scale-105"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-muted-foreground">
              <Layers className="size-8 opacity-40" />
            </div>
          )}

          {typeof itemCount === "number" && (
            <div className="absolute top-3 left-3">
              <Badge
                variant="secondary"
                className="bg-background/90 backdrop-blur-xs tabular-nums"
              >
                {itemCount} {itemCount === 1 ? "item" : "items"}
              </Badge>
            </div>
          )}
        </div>

        <CardContent className="flex items-start justify-between gap-3 px-(--card-spacing) py-(--card-spacing)">
          <div className="space-y-1">
            {kicker && <p className="storefront-kicker">{kicker}</p>}
            <CardTitle className="tracking-tight transition-colors group-hover:text-primary group-hover:underline group-hover:underline-offset-4">
              {title}
            </CardTitle>
            {description && (
              <p className="line-clamp-2 text-sm text-muted-foreground">
                {description}
              </p>
            )}
          </div>
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-(--storefront-radius-control) border border-border bg-secondary text-secondary-foreground transition-colors group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground">
            <ArrowUpRight className="size-4" />
          </span>
        </CardContent>
      </Card>
    </Link>
  );
}
