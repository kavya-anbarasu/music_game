'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useTodaysSongs } from '@/lib/useTodaysSongs';
import { audioPublicUrl, clipObjectPath, compactAudioPublicUrl } from '@/lib/storage';
import englishSongs from '@/data/english_songs.json';
import tamilSongs from '@/data/tamil_songs.json';
import { buildOptionPools } from '@/lib/gts/options';
import { CLIP_SECONDS, type ClipSeconds } from '@/lib/gts/constants';
import type { HintKey, Language, SongMeta, SongProgress } from '@/lib/gts/types';
import { useProgressMap } from '@/lib/gts/useProgressMap';
import { defaultProgress } from '@/lib/gts/defaults';
import { normalize } from '@/lib/gts/text';
import {
  todayPacific,
  loadFreePlayState,
  saveFreePlayState,
  loadLeaderboardAck,
  saveLeaderboardAck,
  type FreePlayState,
} from '@/lib/gts/progressStorage';
import { revealIndexFromSeconds, secondsFromRevealIndex } from '@/lib/gts/reveal';
import { matchSingerPick, matchTextExact } from '@/lib/gts/matchers';
import { scoreSong } from '@/lib/gts/scoring';
import { AudioSection } from './AudioSection';
import { CompactAudioSection } from './CompactAudioSection';
import { GuessSection } from './GuessSection';
import { HintsSection } from './HintsSection';
import { BonusSection } from './BonusSection';
import { SongNav } from './SongNav';
import { LeaderboardSection } from './LeaderboardSection';
import { ThemeToggle } from './ThemeToggle';
import { Button } from './ui/Button';
import { TextInput } from './ui/TextInput';
import { Card } from './ui/Card';
import { TodaysSetList } from './TodaysSetList';

// Shift date-only values in UTC so daylight-saving changes cannot skip a calendar day.
function shiftPlayDate(value: string, offset: -1 | 1): string | null {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export default function GuessTheSongGame(props: { lang: Language }) {
  const { lang } = props;
  const [playDate, setPlayDate] = useState(todayPacific());
  const {
    songs, loading, error, sets, selectedSetId, setSelectedSetId,
    minPlayDate, maxPlayDate,
  } = useTodaysSongs(lang, playDate);
  const lastBrowseDate = maxPlayDate ?? todayPacific();
  const previousPlayDate = shiftPlayDate(playDate, -1);
  const nextPlayDate = shiftPlayDate(playDate, 1);
  const [mode, setMode] = useState<'daily' | 'free'>('daily');
  const [freePlayState, setFreePlayState] = useState<FreePlayState | null>(null);
  const [leaderboardAck, setLeaderboardAck] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const [songIndex, setSongIndex] = useState(0);
  const [revealIndex, setRevealIndex] = useState(0);

  const [guess, setGuess] = useState('');
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [isCorrect, setIsCorrect] = useState<boolean | null>(null);

  const [bonusInput, setBonusInput] = useState<Partial<Record<HintKey, string>>>({});
  const { progressMap, updateProgress } = useProgressMap(lang);

  const metaList = useMemo(() => {
    const raw = lang === 'english' ? (englishSongs as SongMeta[]) : (tamilSongs as SongMeta[]);
    return raw;
  }, [lang]);

  const metaById = useMemo(() => {
    const m = new Map<string, SongMeta>();
    metaList.forEach((s) => m.set(s.id, s));
    return m;
  }, [metaList]);

  const optionPools = useMemo(() => buildOptionPools(metaList), [metaList]);

  const dailySongIds = useMemo(() => new Set(songs.map((s) => s.song_id)), [songs]);

  const freePlayCandidates = useMemo(() => {
    return metaList.map((s) => s.id).filter((id) => !dailySongIds.has(id));
  }, [metaList, dailySongIds]);

  const freePlaySongs = useMemo(() => {
    if (!freePlayState) return [];
    return freePlayState.queue.map((songId, idx) => ({ song_id: songId, order_index: idx }));
  }, [freePlayState]);

  const activeSongs = mode === 'free' ? freePlaySongs : songs;
  const currentSongId = activeSongs?.[songIndex]?.song_id;
  const currentMeta = currentSongId ? metaById.get(currentSongId) : undefined;

  const progress: SongProgress = useMemo(() => {
    if (!currentSongId) return defaultProgress();
    return progressMap[currentSongId] ?? defaultProgress();
  }, [progressMap, currentSongId]);

  const locked = progress.status === 'solved' || progress.status === 'gave_up';
  const showBonus = locked;
  const showHints = !showBonus;
  const hasSongs = activeSongs.length > 0;
  const dailyComplete =
    songs.length > 0 &&
    songs.every((row) => {
      const status = progressMap[row.song_id]?.status;
      return status === 'solved' || status === 'gave_up';
    });
  const freePlayAvailable = freePlayCandidates.length > 0;
  const isToday = playDate === todayPacific();
  const freePlayEligible = isToday && dailyComplete && freePlayAvailable;
  const freePlayUnlocked = mode === 'daily' && freePlayEligible && leaderboardAck;
  const freePlayStats = useMemo(() => {
    let solved = 0;
    let passed = 0;
    let total = 0;
    if (!freePlayState) return { solved, passed, total };
    for (const id of freePlayState.queue) {
      const p = progressMap[id];
      if (!p) continue;
      if (p.status === 'solved') solved += 1;
      if (p.status === 'gave_up') passed += 1;
      if (p.status !== 'in_progress') total += scoreSong(p).total;
    }
    return { solved, passed, total };
  }, [freePlayState, progressMap]);


  useEffect(() => {
    setMode('daily');
    setFreePlayState(loadFreePlayState(lang, playDate));
    setLeaderboardAck(loadLeaderboardAck(lang, playDate));
  }, [lang, playDate]);

  useEffect(() => {
    if (mode !== 'daily') return;
    setSongIndex(0);
  }, [playDate, selectedSetId, mode]);

  useEffect(() => {
    if (mode !== 'free') return;
    setFreePlayState((prev) => {
      if (!prev || prev.index === songIndex) return prev;
      const next = { ...prev, index: songIndex };
      saveFreePlayState(lang, playDate, next);
      return next;
    });
  }, [songIndex, mode, lang, playDate]);

  useEffect(() => {
    if (!minPlayDate && !maxPlayDate) return;
    setPlayDate((prev) => {
      if (!prev) return minPlayDate ?? maxPlayDate ?? todayPacific();
      if (minPlayDate && prev < minPlayDate) return minPlayDate;
      if (maxPlayDate && prev > maxPlayDate) return maxPlayDate;
      return prev;
    });
  }, [minPlayDate, maxPlayDate]);

  useEffect(() => {
    if (!currentSongId) return;
    setRevealIndex(revealIndexFromSeconds(progress.revealedSeconds));
    setGuess('');
    setSubmitted(null);
    setIsCorrect(null);
    setBonusInput({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSongId]);

  function shuffle(list: string[]) {
    const arr = [...list];
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function enterFreePlay() {
    if (!freePlayEligible || !leaderboardAck) return;
    const existing = freePlayState;
    let nextState: FreePlayState | null = null;
    if (existing && existing.queue.length > 0) {
      const filteredQueue = existing.queue.filter((id) => freePlayCandidates.includes(id));
      if (filteredQueue.length > 0) {
        nextState = {
          queue: filteredQueue,
          index: Math.min(existing.index, filteredQueue.length - 1),
        };
      }
    }
    if (!nextState) {
      nextState = { queue: shuffle(freePlayCandidates), index: 0 };
    }
    setFreePlayState(nextState);
    saveFreePlayState(lang, playDate, nextState);
    setMode('free');
    setSongIndex(nextState.index);
  }

  function acknowledgeLeaderboard() {
    setLeaderboardAck(true);
    saveLeaderboardAck(lang, playDate, true);
  }


  function exitFreePlay() {
    setMode('daily');
    setSongIndex(0);
  }

  // If a song is finished, always let the user listen to the full 30s clip.
  useEffect(() => {
    if (!currentSongId) return;
    if (progress.status !== 'solved' && progress.status !== 'gave_up') return;
    if (progress.revealedSeconds >= 30) return;
    setRevealIndex(CLIP_SECONDS.length - 1);
    updateProgress(currentSongId, (p) => ({ ...p, revealedSeconds: 30 as ClipSeconds }));
  }, [currentSongId, progress.status, progress.revealedSeconds, updateProgress]);

  const seconds: ClipSeconds = CLIP_SECONDS[Math.min(revealIndex, CLIP_SECONDS.length - 1)];
  const isLastReveal = revealIndex >= CLIP_SECONDS.length - 1;

  const audioUrl = useMemo(() => {
    if (!currentSongId) return null;
    return audioPublicUrl(clipObjectPath(lang, currentSongId, seconds));
  }, [currentSongId, seconds, lang]);

  function handleRevealMore() {
    if (!currentSongId) return;
    const nextRevealIndex = Math.min(CLIP_SECONDS.length - 1, revealIndex + 1);
    const nextSeconds = secondsFromRevealIndex(nextRevealIndex);

    setRevealIndex(nextRevealIndex);
    updateProgress(currentSongId, (p) => ({
      ...p,
      revealedSeconds: Math.max(p.revealedSeconds, nextSeconds) as ClipSeconds,
    }));
  }

  function handleJump30() {
    if (!currentSongId) return;
    const idx = CLIP_SECONDS.length - 1;
    setRevealIndex(idx);
    updateProgress(currentSongId, (p) => ({
      ...p,
      revealedSeconds: Math.max(p.revealedSeconds, 30) as ClipSeconds,
    }));
  }

  function handleGiveUp() {
    if (!currentSongId) return;
    setSubmitted('(gave up)');
    setIsCorrect(false);
    setRevealIndex(CLIP_SECONDS.length - 1);
    updateProgress(currentSongId, (p) => ({
      ...p,
      status: 'gave_up',
      finalSeconds: (p.finalSeconds ?? seconds) as ClipSeconds,
      revealedSeconds: 30 as ClipSeconds,
    }));
  }

  function handleSubmitGuess() {
    if (!currentSongId) return;

    const answer = currentMeta?.title ?? '';
    const ok = normalize(guess) === normalize(answer);

    setSubmitted(guess);
    setIsCorrect(ok);

    updateProgress(currentSongId, (p) => {
      const nextGuesses = p.guesses + 1;

      if (ok) {
        const solvedAt = Math.max(p.revealedSeconds, seconds) as ClipSeconds;
        return {
          ...p,
          guesses: nextGuesses,
          status: 'solved',
          finalSeconds: solvedAt,
          revealedSeconds: 30 as ClipSeconds,
        };
      }

      const curIdx = revealIndexFromSeconds(p.revealedSeconds);
      const isMax = curIdx >= CLIP_SECONDS.length - 1;

      if (!isMax) {
        const nextIdx = Math.min(CLIP_SECONDS.length - 1, curIdx + 1);
        const nextSeconds = secondsFromRevealIndex(nextIdx);
        return {
          ...p,
          guesses: nextGuesses,
          revealedSeconds: Math.max(p.revealedSeconds, nextSeconds) as ClipSeconds,
        };
      }

      return { ...p, guesses: nextGuesses, status: 'gave_up' };
    });

    if (!ok) {
      if (!isLastReveal) setRevealIndex((i) => Math.min(CLIP_SECONDS.length - 1, i + 1));
    } else {
      setRevealIndex(CLIP_SECONDS.length - 1);
    }
  }

  function flipHint(h: HintKey) {
    if (!currentSongId) return;
    if (progress.status !== 'in_progress') return;

    updateProgress(currentSongId, (p) => ({
      ...p,
      revealedHints: { ...p.revealedHints, [h]: true },
    }));
  }

  function submitBonus(h: HintKey) {
    if (!currentSongId) return;
    const user = (bonusInput[h] ?? '').trim();

    let correct = false;
    if (h === 'album') correct = matchTextExact(user, currentMeta?.album);
    if (h === 'movie') correct = matchTextExact(user, currentMeta?.movie);
    if (h === 'music_director') correct = matchTextExact(user, currentMeta?.music_director);
    if (h === 'hero') correct = matchTextExact(user, currentMeta?.hero);
    if (h === 'heroine') correct = matchTextExact(user, currentMeta?.heroine);
    if (h === 'key') correct = matchTextExact(user, currentMeta?.key);
    if (h === 'singers') correct = matchSingerPick(user, currentMeta?.singers);

    updateProgress(currentSongId, (p) => ({
      ...p,
      bonus: { ...p.bonus, [h]: { answer: user, correct, passed: false } },
    }));
  }

  function passBonus(h: HintKey) {
    if (!currentSongId) return;
    updateProgress(currentSongId, (p) => ({
      ...p,
      bonus: { ...p.bonus, [h]: { answer: '', correct: false, passed: true } },
    }));
  }

  const answerTitle = currentMeta?.title ?? '(unknown title in metadata)';
  const answerAlbum = currentMeta?.album ?? '(none)';
  const answerMovie = currentMeta?.movie ?? '(none)';
  const answerMusicDirector = currentMeta?.music_director ?? '(none)';
  const answerHero = currentMeta?.hero ?? '(none)';
  const answerHeroine = currentMeta?.heroine ?? '(none)';
  const answerKey = currentMeta?.key ?? '(none)';
  const answerSingers = (currentMeta?.singers ?? []).join(', ') || '(none)';
  const solvedSeconds = progress.finalSeconds ?? progress.revealedSeconds;
  const solvedSecondsLabel = `${solvedSeconds} seconds`;

  const hintKeys: HintKey[] =
    lang === 'tamil'
      ? (['movie', 'album', 'music_director', 'singers', 'hero', 'heroine'] as HintKey[])
      : (['album', 'singers', 'key'] as HintKey[]);

  const availableHintKeys = hintKeys.filter((k) => {
    if (!currentMeta) return true;
    if (k === 'album') return !!currentMeta.album;
    if (k === 'movie') return !!currentMeta.movie;
    if (k === 'music_director') return !!currentMeta.music_director;
    if (k === 'hero') return !!currentMeta.hero;
    if (k === 'heroine') return !!currentMeta.heroine;
    if (k === 'key') return !!currentMeta.key;
    if (k === 'singers') return (currentMeta.singers ?? []).length > 0;
    return true;
  });

  const bonusKeys: HintKey[] = availableHintKeys.filter((k) => !progress.revealedHints[k]);
  const revealedHintKeys: HintKey[] = availableHintKeys.filter((k) => progress.revealedHints[k]);

  const emptyMessage =
    mode === 'free' ? 'No free play songs remaining.' : error ?? 'No songs to show for that date.';

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-xs uppercase tracking-wider text-white/50">
            {mode === 'free' ? 'Free Play' : 'Daily Mode'}
          </div>
          <h1 className="text-3xl font-semibold tracking-tight">Guess the Song</h1>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-white/70">
            {hasSongs && (
              <div>
                Song {songIndex + 1} / {activeSongs.length} • Clip: {seconds}s
              </div>
            )}
            <div role="group" aria-label="Browse game days" className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                className="h-11 w-11 shrink-0"
                aria-label="Previous game day"
                title="Previous game day"
                disabled={!previousPlayDate || (!!minPlayDate && previousPlayDate < minPlayDate)}
                onClick={() => previousPlayDate && setPlayDate(previousPlayDate)}
              >
                <span aria-hidden="true" className="text-xl leading-none">←</span>
              </Button>
              <TextInput
                type="date"
                value={playDate}
                min={minPlayDate ?? undefined}
                max={lastBrowseDate}
                onChange={(e) => setPlayDate(e.target.value)}
                aria-label="Play date"
                className="w-auto min-w-[150px] text-xs sm:text-sm"
              />
              <Button
                type="button"
                size="sm"
                className="h-11 w-11 shrink-0"
                aria-label="Next game day"
                title="Next game day"
                disabled={!nextPlayDate || nextPlayDate > lastBrowseDate}
                onClick={() => nextPlayDate && setPlayDate(nextPlayDate)}
              >
                <span aria-hidden="true" className="text-xl leading-none">→</span>
              </Button>
            </div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => setShowHelp(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-sm font-semibold hover:bg-white/10"
              aria-label="How to play"
            >
              ?
            </button>
            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm hover:bg-white/10"
            >
              Home
            </Link>
          </div>
          {sets.length > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-xs uppercase tracking-wide text-white/50">Set</span>
              <select
                className="w-auto min-w-[150px] rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm sm:text-base"
                value={selectedSetId ?? ''}
                onChange={(e) => setSelectedSetId(e.target.value)}
              >
                {sets.map((s, idx) => (
                  <option key={s.id} value={s.id}>
                    Set {idx + 1}
                  </option>
                ))}
              </select>
            </div>
          )}
          {!locked && (
            <div className="flex items-center gap-2">
              <Button onClick={handleRevealMore} disabled={isLastReveal} variant="primary" size="sm">
                Reveal more
              </Button>
              <Button onClick={handleJump30} disabled={isLastReveal} size="sm">
                Jump to 30s
              </Button>
            </div>
          )}
        </div>
      </header>

      {showHelp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4 py-6">
          <Card className="w-full max-w-lg space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-lg font-semibold">How to play</div>
                <div className="text-xs text-white/60">Daily rules, free play, and scoring.</div>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setShowHelp(false)}>
                Close
              </Button>
            </div>
            <div className="space-y-3 text-sm text-white/80">
              <div>
                <div className="font-semibold text-white/90">Daily mode</div>
                <div>Guess 5 songs for the day. Hints do not reduce your score.</div>
              </div>
              <div>
                <div className="font-semibold text-white/90">Free play</div>
                <div>
                  Unlocks after finishing today’s set and acknowledging the leaderboard (submit or skip). Songs are shuffled
                  per session and exclude the daily set.
                </div>
              </div>
              <div>
                <div className="font-semibold text-white/90">Scoring</div>
                <div className="mt-1 grid grid-cols-2 gap-2 text-xs text-white/70">
                  <div>1s: 100</div>
                  <div>3s: 90</div>
                  <div>5s: 75</div>
                  <div>10s: 50</div>
                  <div>20s: 35</div>
                  <div>30s: 20</div>
                </div>
                <div className="mt-2 text-xs text-white/60">Each bonus question is worth +10 points.</div>
                <div className="text-xs text-white/60">Bonus points still count if you give up on the song.</div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {mode === 'daily' && isToday && (dailyComplete || !freePlayAvailable) && (
        <div className="mb-5 rounded-2xl border border-white/10 bg-white/5 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-semibold">
                {freePlayAvailable ? (freePlayUnlocked ? 'Free play unlocked' : 'Free play') : 'Free play'}
              </div>
              <div className="text-xs text-white/60">
                {freePlayAvailable
                  ? leaderboardAck
                    ? 'Keep playing with the rest of the library.'
                    : 'Submit a score or skip the leaderboard to unlock free play.'
                  : 'No extra songs available for this language.'}
              </div>
            </div>
            <Button
              onClick={enterFreePlay}
              disabled={!freePlayUnlocked}
              size="md"
              variant="primary"
              className="px-5 py-3 text-base sm:text-lg shadow-[0_0_0_1px_rgba(129,140,248,0.4),0_12px_24px_rgba(79,70,229,0.25)]"
            >
              Enter free play
            </Button>
          </div>
        </div>
      )}
      {mode === 'free' && (
        <div className="mb-5 rounded-2xl border border-white/10 bg-white/5 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-semibold">Free play mode</div>
              <div className="text-xs text-white/60">You are in free play. Daily songs are paused.</div>
            </div>
            <Button onClick={exitFreePlay} size="sm" variant="ghost">
              Back to daily
            </Button>
          </div>
        </div>
      )}
      {mode === 'daily' && isToday && !dailyComplete && (
        <div className="mb-5 rounded-2xl border border-white/10 bg-white/5 p-4 sm:p-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-semibold">Daily mode</div>
              <div className="text-xs text-white/60">Free play is locked. Finish today’s songs to unlock it.</div>
            </div>
          </div>
        </div>
      )}

      {loading && !hasSongs && <div className="rounded-2xl border border-white/10 bg-white/5 p-6">Loading…</div>}
      {!loading && (!hasSongs || error) && (
        <div className="rounded-2xl border border-white/10 bg-white/5 p-6">{emptyMessage}</div>
      )}

      {!loading && !error && hasSongs && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_380px] lg:items-start">
          <div className="space-y-4">
            {progress.status === 'solved' && (
              <div className="rounded-2xl border border-green-400/20 bg-green-500/10 p-4 text-sm">
                <span className="font-semibold">Solved.</span> {solvedSecondsLabel} • {progress.guesses}{' '}
                {progress.guesses === 1 ? 'guess' : 'guesses'}
              </div>
            )}
            {progress.status === 'gave_up' && (
              <div className="rounded-2xl border border-yellow-400/20 bg-yellow-500/10 p-4 text-sm">
                <span className="font-semibold">Gave up.</span> {solvedSecondsLabel} • Answer: <b>{answerTitle}</b>
              </div>
            )}

            {process.env.NEXT_PUBLIC_COMPACT_AUDIO === '1' && currentSongId ? (
              <CompactAudioSection
                compactUrl={compactAudioPublicUrl(lang, currentSongId)}
                seconds={seconds}
                legacyUrl={audioUrl}
              />
            ) : (
              <AudioSection audioUrl={audioUrl} audioKey={`${currentSongId}-${seconds}`} />
            )}

            <GuessSection
              locked={locked}
              guess={guess}
              setGuess={(v) => {
                setGuess(v);
                setSubmitted(null);
                setIsCorrect(null);
              }}
              submitted={submitted}
              isCorrect={isCorrect}
              onSubmit={handleSubmitGuess}
              onGiveUp={handleGiveUp}
              answerTitle={answerTitle}
              titleOptions={optionPools.titles}
            />

            <HintsSection
              showHints={showHints}
              progress={progress}
              onFlip={flipHint}
              hintKeys={availableHintKeys}
              labels={{
                album: 'Album',
                movie: 'Movie',
                music_director: 'Music director',
                hero: 'Hero',
                heroine: 'Heroine',
                singers: lang === 'tamil' ? 'Singers' : 'Artist',
                key: 'Key',
              }}
              values={{
                album: answerAlbum,
                movie: answerMovie,
                music_director: answerMusicDirector,
                hero: answerHero,
                heroine: answerHeroine,
                singers: answerSingers,
                key: answerKey,
              }}
            />

            <BonusSection
              showBonus={showBonus}
              bonusKeys={bonusKeys}
              revealedHintKeys={revealedHintKeys}
              progress={progress}
              bonusInput={bonusInput}
              setBonusInput={setBonusInput}
              optionPools={optionPools}
              labels={{
                album: 'Album',
                movie: 'Movie',
                music_director: 'Music director',
                hero: 'Hero',
                heroine: 'Heroine',
                singers: lang === 'tamil' ? 'Singer' : 'Artist',
                key: 'Key',
              }}
              values={{
                album: answerAlbum,
                movie: answerMovie,
                music_director: answerMusicDirector,
                hero: answerHero,
                heroine: answerHeroine,
                singers: answerSingers,
                key: answerKey,
              }}
              onSubmitBonus={submitBonus}
              onPassBonus={passBonus}
            />

            <SongNav
              songIndex={songIndex}
              songCount={activeSongs.length}
              locked={locked}
              onPrev={() => setSongIndex((i) => Math.max(0, i - 1))}
              onNext={() => setSongIndex((i) => Math.min(activeSongs.length - 1, i + 1))}
              doneLabel={mode === 'free' ? 'Out of songs' : '🎉 Done!'}
            />
          </div>

          <div className="space-y-4">
            {mode === 'daily' && (
              <TodaysSetList
                songs={songs}
                songIndex={songIndex}
                progressMap={progressMap}
                lang={lang}
                playDate={playDate}
                isToday={isToday}
              />
            )}
            {mode === 'free' ? (
              <Card className="space-y-3">
                <div>
                  <div className="text-sm font-semibold">Free play stats</div>
                  <div className="text-xs opacity-70">Session totals for played songs.</div>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                    <div className="text-xs opacity-70">Guessed</div>
                    <div className="text-lg font-semibold">{freePlayStats.solved}</div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                    <div className="text-xs opacity-70">Passed</div>
                    <div className="text-lg font-semibold">{freePlayStats.passed}</div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                    <div className="text-xs opacity-70">Points</div>
                    <div className="text-lg font-semibold">{freePlayStats.total}</div>
                  </div>
                </div>
              </Card>
            ) : (
              <LeaderboardSection
                lang={lang}
                songs={songs}
                progressMap={progressMap}
                playDate={playDate}
                onAcknowledge={acknowledgeLeaderboard}
              />
            )}
          </div>
        </div>
      )}
    </main>
  );
}
