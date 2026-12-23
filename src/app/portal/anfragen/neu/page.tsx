import { Suspense } from "react";
import { NewApplication } from "@/components/portal/views-applications";

export const metadata = { title: "Neue Anfrage" };

export default function Page() {
  return <Suspense><NewApplication /></Suspense>;
}
