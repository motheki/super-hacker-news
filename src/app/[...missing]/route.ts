import { notFound } from "~/routes/respond";

// Unmatched paths use the same HTML as a missing story or profile.
export function GET() {
  return notFound();
}
