import type { Metadata } from "next";
import { WrappedPresentation } from "@/components/wrapped/WrappedPresentation";

export const instant = false;

export const metadata: Metadata = { title: "Água Awards Wrapped" };

export default function WrappedPage() {
  return <WrappedPresentation mode="participant" />;
}
