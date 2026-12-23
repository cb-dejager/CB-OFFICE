import { Suspense } from "react";
import { Messages } from "@/components/portal/views-messages";

export const metadata = { title: "Postfach" };

export default function Page() {
  return <Suspense><Messages /></Suspense>;
}
