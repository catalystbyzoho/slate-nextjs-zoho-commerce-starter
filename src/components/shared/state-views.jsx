import Link from "next/link";
import { AlertCircle, PackageOpen, Settings2 } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";

export function StorefrontError({
  title = "Unable to load store data",
  message,
  isConfigError = false,
  actionHref = "/products",
  actionLabel = "Browse catalog",
}) {
  return (
    <Alert variant={isConfigError ? "default" : "destructive"} className="my-6">
      {isConfigError ? (
        <Settings2 className="size-4" />
      ) : (
        <AlertCircle className="size-4" />
      )}
      <AlertTitle>
        {isConfigError ? "Zoho Commerce Configuration Required" : title}
      </AlertTitle>
      <AlertDescription className="mt-2 flex flex-col gap-3">
        <p className="text-sm leading-relaxed">
          {message ||
            "We could not reach Zoho Commerce right now. Please verify your store configuration and try again."}
        </p>
        {isConfigError && (
          <p className="text-xs text-muted-foreground">
            Add your Zoho Commerce India credentials (
            <code>ZOHO_STORE_DOMAIN</code>, <code>ZOHO_CLIENT_ID</code>,{" "}
            <code>ZOHO_CLIENT_SECRET</code>, and{" "}
            <code>ZOHO_REFRESH_TOKEN</code>) to <code>.env.local</code> and
            restart the server.
          </p>
        )}
        <div>
          <Link
            href={actionHref}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {actionLabel}
          </Link>
        </div>
      </AlertDescription>
    </Alert>
  );
}

export function EmptyState({
  icon,
  title = "Nothing found",
  description = "Try adjusting your filters or search query.",
  actionHref = "/products",
  actionLabel = "View all products",
}) {
  return (
    <Empty className="border bg-card/50 py-16">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          {icon || <PackageOpen />}
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {actionHref && (
        <EmptyContent>
          <Link
            href={actionHref}
            className={buttonVariants({ variant: "outline" })}
          >
            {actionLabel}
          </Link>
        </EmptyContent>
      )}
    </Empty>
  );
}

export function ProductGridSkeleton({ count = 8 }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="space-y-3">
          <Skeleton className="aspect-[4/5] w-full rounded-2xl" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/3" />
        </div>
      ))}
    </div>
  );
}
