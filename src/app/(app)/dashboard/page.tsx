import { redirect } from "next/navigation";

/** The overview moved to Mijn Post; existing links and bookmarks keep working. */
export default function DashboardPage() {
  redirect("/mijn-post");
}
