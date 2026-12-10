import type { NextConfig } from "next";

const isCompactAudioPreview =
  process.env.VERCEL_ENV === "preview" &&
  process.env.VERCEL_GIT_COMMIT_REF === "chore/supabase-compact-audio";

const nextConfig: NextConfig = {
  // Exercise the new bucket on this preview only. Other builds keep the
  // existing behavior unless compact audio is explicitly enabled.
  ...(isCompactAudioPreview ? { env: { NEXT_PUBLIC_COMPACT_AUDIO: "1" } } : {}),
};

export default nextConfig;
