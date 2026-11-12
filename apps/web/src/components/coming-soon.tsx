import { PageHeader } from "./page-header";
import { EmptyState } from "./states";

/** Temporary page body for screens built in later phases. */
export function ComingSoon({ title, phase }: { title: string; phase: number }) {
  return (
    <>
      <PageHeader title={title} />
      <EmptyState title="Not built yet" description={`This screen arrives in phase ${phase}.`} />
    </>
  );
}
