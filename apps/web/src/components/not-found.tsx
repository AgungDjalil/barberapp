import { Link } from "react-router";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";

export function NotFound() {
  return (
    <EmptyState
      title="Page not found"
      description="This page doesn't exist."
      action={
        <Button asChild variant="outline">
          <Link to="/">Go to Home</Link>
        </Button>
      }
    />
  );
}
