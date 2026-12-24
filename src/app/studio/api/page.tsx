import type { Metadata } from "next";
import { PlaygroundView } from "@/components/studio/playground/PlaygroundView";

export const metadata: Metadata = {
  title: "API Playground",
  description:
    "Send live requests against your isolated LedgerGuard sandbox, trigger 409/422 guards, and copy runnable cURL.",
};

export default function StudioApiPage() {
  return <PlaygroundView />;
}
