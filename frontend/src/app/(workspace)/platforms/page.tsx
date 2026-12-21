import { Suspense } from "react";
import { Platforms } from "@/components/platforms";
export default function PlatformsPage() { return <Suspense fallback={<p role="status">Loading content variants…</p>}><Platforms /></Suspense>; }
