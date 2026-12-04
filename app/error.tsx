"use client";
import { useEffect } from "react";
import { ButtonLink, Page } from "@/components/ui/primitives";
import { ErrorState } from "@/components/ui/primitives";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <Page width="medium">
      <ErrorState error={error.message || "An unexpected error occurred."} onRetry={reset} />
      <div className="mt-4 text-center"><ButtonLink href="/" variant="ghost" icon="arrow-left">Back to overview</ButtonLink></div>
    </Page>
  );
}
