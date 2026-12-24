import { redirect } from "~/routes/respond";

export function GET() {
  return redirect("/top", 302);
}
