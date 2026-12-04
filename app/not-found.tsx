import { ButtonLink, Card, EmptyState, Page } from "@/components/ui/primitives";

export default function NotFound() {
  return (
    <Page width="medium">
      <Card>
        <EmptyState icon="search" title="Page not found" body="That page doesn't exist, or it has moved."
          action={<ButtonLink href="/" icon="arrow-left">Back to overview</ButtonLink>} />
      </Card>
    </Page>
  );
}
