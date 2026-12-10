'use client';

import { useEffect, useRef, useState } from 'react';
import { previewWav } from '@/lib/compactAudio';
import { AudioSection } from './AudioSection';

async function fetchRecording(url: string): Promise<AudioBuffer> {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Could not load compact clip.');
  const data = await response.arrayBuffer();
  const context = new AudioContext();
  try {
    return await context.decodeAudioData(data);
  } finally {
    await context.close().catch(() => {});
  }
}

export function CompactAudioSection({
  compactUrl,
  seconds,
  legacyUrl,
}: {
  compactUrl: string;
  seconds: number;
  legacyUrl: string | null;
}) {
  const cache = useRef<{ url: string; audio: Promise<AudioBuffer> } | null>(null);
  const [clip, setClip] = useState<{ key: string; url: string | null } | null>(null);
  const key = `${compactUrl}#${seconds}`;

  useEffect(() => {
    if (cache.current?.url !== compactUrl) {
      cache.current = { url: compactUrl, audio: fetchRecording(compactUrl) };
    }
    const recording = cache.current;
    let active = true;
    let objectUrl: string | null = null;
    recording.audio.then((source) => {
      if (!active) return;
      const bytes = previewWav(source.getChannelData(0), source.sampleRate, seconds);
      objectUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
      setClip({ key, url: objectUrl });
    }).catch(() => {
      if (cache.current === recording) cache.current = null;
      if (active) setClip({ key, url: null });
    });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [compactUrl, key, seconds]);

  const current = clip?.key === key ? clip : null;
  return (
    <AudioSection
      audioUrl={current ? (current.url ?? legacyUrl) : null}
      audioKey={key}
      loading={!current}
    />
  );
}
