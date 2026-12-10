import type { NextConfig } from "next";

const isRelease = process.env.VERCEL_ENV === "production";
const isCompactAudioPreview =
  process.env.VERCEL_ENV === "preview" &&
  process.env.VERCEL_GIT_COMMIT_REF === "chore/supabase-compact-audio";
const useCompactAudio =
  process.env.NEXT_PUBLIC_COMPACT_AUDIO !== "0" &&
  (isRelease || isCompactAudioPreview);

const nextConfig: NextConfig = {
  // Retain the legacy player as a rollback option during the transition.
  ...(useCompactAudio ? { env: { NEXT_PUBLIC_COMPACT_AUDIO: "1" } } : {}),
};

export default nextConfig;
