/** Make a native, seekable preview with no audio after the unlocked sample. */
export function previewWav(samples: Float32Array, sampleRate: number, duration: number): ArrayBuffer {
  const count = Math.min(samples.length, Math.floor(sampleRate * duration));
  const buffer = new ArrayBuffer(44 + count * 2);
  const view = new DataView(buffer);

  function tag(offset: number, label: string) {
    for (let i = 0; i < label.length; i++) view.setUint8(offset + i, label.charCodeAt(i));
  }

  tag(0, 'RIFF');
  view.setUint32(4, 36 + count * 2, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono, matching the compact MP3
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, 'data');
  view.setUint32(40, count * 2, true);
  for (let i = 0; i < count; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return buffer;
}
