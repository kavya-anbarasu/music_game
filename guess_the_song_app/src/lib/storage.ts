export function audioPublicUrl(objectPath: string) {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const clean = objectPath.replace(/^\/+/, "");
    const encoded = clean.split("/").map(encodeURIComponent).join("/");
    return `${base}/storage/v1/object/public/audio/${encoded}`;
  }

  export function clipObjectPath(lang: "english" | "tamil", songId: string, seconds: 1|3|5|10|20|30) {
    return `${lang}/${songId}/clip_${seconds}s.mp3`;
  }

// Encode the original object key losslessly so the dashboard can upload a
// batch without needing to recreate each individual song folder.
export function compactAudioPublicUrl(lang: "english" | "tamil", songId: string) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/+$/, "");
  const originalKey = clipObjectPath(lang, songId, 30);
  const filename = Array.from(new TextEncoder().encode(originalKey),
    (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${base}/storage/v1/object/public/audio-compact/${filename}.mp3`;
}
