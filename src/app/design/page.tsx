import type { Metadata } from "next";
import { DesignSystemPage } from "@/components/design-system/design-system-page";

export const metadata: Metadata = {
  title: "Design system · Dexponent dashboard",
  description: "Live style guide for the Dexponent dashboard: tokens, components, states and rules.",
  robots: { index: false },
};

/** Public live style guide. Not linked from the app navigation. */
export default function DesignPage() {
  return <DesignSystemPage />;
}
