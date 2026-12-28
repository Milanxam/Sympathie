import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ChevronDown, Crown, LogOut, RotateCcw, Share2, Star, Undo2 } from "lucide-react";
import { Screen, Brand, Button, Avatar, Pill, usePlayerTones } from "../components/ui.jsx";
import { CompatibilityHeatmap, KnowsRadar, RelationshipWeb } from "../components/ResultsChart.jsx";
import { useI18n } from "../i18n.js";
import { displayName, pct, seatedRanking, tableHighlights, tableStories } from "../ranking.js";
import { posterBlob } from "../resultsPoster.js";

function roundsLine(t, rounds) {
  const n = Number(rounds) || 0;
  return t(n === 1 ? "over.subtitleOne" : "over.subtitle", { rounds: n });
}

function ScoreBars({ ranked, tones }) {
  const top = Math.max(1, ...ranked.map((p) => p.score || 0));
  return (
    <ul className="mb-5 flex flex-col gap-2 rounded-3xl bg-surface p-3 pr-12 ring-1 ring-border">
      {ranked.map((p) => {
        const name = displayName(p);
        const width = Math.max(8, Math.round(((p.score || 0) / top) * 100));
        return (
          <li key={p.id} className="flex items-center gap-2">
            <span className="w-[5.5rem] shrink-0 truncate text-xs font-bold text-primary" title={name}>
              {name}
            </span>
            <span className="relative h-5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-muted">
              <span
                className="absolute inset-y-0 left-0 rounded-full"
                style={{
                  width: `${width}%`,
                  background: tones[p.id] || "var(--color-chart-0)",
                }}
              />
            </span>
            <span className="w-6 shrink-0 text-right text-xs font-black text-primary">{p.score}</span>
          </li>
        );
      })}
    </ul>
  );
}

function StoryCard({ kicker, title, body }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16, rotate: -1.5 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      className="rounded-3xl bg-surface p-5 text-center ring-1 ring-border"
    >
      <p className="text-xs font-bold uppercase tracking-widest text-accent">{kicker}</p>
      <p className="mt-2 text-xl font-black leading-snug text-primary">{title}</p>
      <p className="mt-2 text-sm text-muted">{body}</p>
    </motion.div>
  );
}

function HighlightCard({ kicker, title, body, tone }) {
  return (
    <div className="rounded-3xl p-4 text-center ring-1 ring-border" style={{ background: tone }}>
      <p className="text-xs font-bold uppercase tracking-widest text-accent">{kicker}</p>
      <p className="mt-1 text-lg font-black leading-snug text-primary">{title}</p>
      {body ? <p className="mt-1 text-sm text-muted">{body}</p> : null}
    </div>
  );
}

function shareText(t, { rounds, ranked, highlightCards, storyCards }) {
  const lines = [t("over.shareLead"), roundsLine(t, rounds)];
  ranked.forEach((p, i) => {
    lines.push(`${i + 1}. ${displayName(p)} — ${t("over.points", { score: p.score })}`);
  });
  highlightCards.forEach((card) => {
    lines.push(`${card.kicker}: ${card.title}`);
  });
  storyCards.forEach((card) => {
    lines.push(`${card.kicker}: ${card.title}`);
  });
  return lines.join("\n");
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

const HIGHLIGHT_TONES = ["#f8d0d8", "#dcefe6", "#efe6f0", "#f9e5d8", "#e2e8b8"];

function StatsFold({ title, children }) {
  return (
    <details className="group mt-5 rounded-3xl bg-surface ring-1 ring-border">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-bold text-soft [&::-webkit-details-marker]:hidden">
        <span>{title}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-accent transition group-open:rotate-180" aria-hidden />
      </summary>
      <div className="px-3 pb-4">{children}</div>
    </details>
  );
}

export default function GameOver({ state, myId, isHost, nextRound, returnToLobby, onLeave }) {
  const { t } = useI18n();
  const playerTones = usePlayerTones();
  const compare = state.mode === "personal";
  const ranked = useMemo(() => seatedRanking(state.players), [state.players]);
  const board = useMemo(
    () => tableHighlights({ mode: state.mode, players: state.players, bonds: state.bonds, myId }),
    [state.mode, state.players, state.bonds, myId]
  );
  const stories = useMemo(
    () => tableStories(state.bonds, state.deckBonds, { mode: state.mode, players: state.players }),
    [state.bonds, state.deckBonds, state.mode, state.players]
  );
  const highlightCards = useMemo(
    () =>
      board.highlights.map((item) => ({
        kicker: t(item.kicker, item.vars),
        title: t(item.title, item.vars),
        body: t(item.body, item.vars),
      })),
    [board.highlights, t]
  );
  const storyCards = useMemo(
    () =>
      stories.map((story) => ({
        kicker: t(story.kicker, story.vars),
        title: t(story.title, story.vars),
        body: t(story.body, story.vars),
      })),
    [stories, t]
  );

  const winner = ranked[0];
  const topScore = winner?.score ?? 0;
  const leaders = ranked.filter((p) => (p.score || 0) === topScore);
  const tied = leaders.length > 1;
  const [revealed, setRevealed] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [shareNote, setShareNote] = useState("");
  const [posterUrl, setPosterUrl] = useState("");
  const [posterFile, setPosterFile] = useState(null);

  const text = shareText(t, { rounds: state.round, ranked, highlightCards, storyCards });
  const posterTitle = t("over.shareLead");
  const posterSubtitle = roundsLine(t, state.round);
  const rtl = typeof document !== "undefined" && document.documentElement.dir === "rtl";
  const winnerLabel = compare ? t("over.winnerCompare") : t("over.winnerClassic");
  const pairLines = useMemo(() => {
    if (compare) {
      return (board.pairs || []).map((pair) => `${pair.aName} · ${pair.bName} · ${pct(pair.rate)}%`);
    }
    return (board.couples || []).flatMap((pair) => [
      t("over.coupleLine", { a: pair.aName, b: pair.bName, pct: pct(pair.aRate) }),
      t("over.coupleLine", { a: pair.bName, b: pair.aName, pct: pct(pair.bRate) }),
    ]);
  }, [board.couples, board.pairs, compare, t]);

  useEffect(() => {
    let cancelled = false;
    let url = "";
    posterBlob({
      title: posterTitle,
      subtitle: posterSubtitle,
      ranked,
      highlightCards,
      storyCards,
      chart: board.chart,
      pairLines,
      tones: playerTones,
      rtl,
    }).then((blob) => {
      if (cancelled || !blob) return;
      url = URL.createObjectURL(blob);
      setPosterUrl(url);
      setPosterFile(new File([blob], "piko-results.png", { type: "image/png" }));
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
      setPosterUrl("");
      setPosterFile(null);
    };
  }, [posterTitle, posterSubtitle, ranked, highlightCards, storyCards, board.chart, pairLines, playerTones, rtl]);

  async function currentPoster() {
    if (posterFile) return posterFile;
    const blob = await posterBlob({
      title: posterTitle,
      subtitle: posterSubtitle,
      ranked,
      highlightCards,
      storyCards,
      chart: board.chart,
      pairLines,
      tones: playerTones,
      rtl,
    });
    return blob ? new File([blob], "piko-results.png", { type: "image/png" }) : null;
  }

  function shareResults() {
    const file = posterFile;
    if (file && navigator.share) {
      const payload = { files: [file], title: "Piko" };
      if (!navigator.canShare || navigator.canShare(payload)) {
        navigator.share(payload).catch((err) => {
          if (err?.name === "AbortError") return;
          downloadBlob(file, "piko-results.png");
          setShareNote(t("over.imageSaved"));
        });
        return;
      }
    }
    if (file) {
      downloadBlob(file, "piko-results.png");
      setShareNote(t("over.imageSaved"));
      return;
    }
    currentPoster()
      .then((ready) => {
        if (!ready) {
          setShareNote(t("over.shareFail"));
          return;
        }
        downloadBlob(ready, "piko-results.png");
        setShareNote(t("over.imageSaved"));
      })
      .catch(() => setShareNote(t("over.shareFail")));
  }

  async function savePoster() {
    const file = await currentPoster();
    if (!file) return;
    downloadBlob(file, "piko-results.png");
    setShareNote(t("over.imageSaved"));
  }

  if (sharing) {
    return (
      <Screen>
        <div className="mb-4 text-center">
          <Brand small />
          <p className="mt-2 text-sm font-semibold uppercase tracking-widest text-faint">
            {t("over.shareScreen")}
          </p>
        </div>
        <div className="overflow-hidden rounded-3xl bg-surface ring-1 ring-border">
          {posterUrl ? (
            <img src={posterUrl} alt={posterTitle} className="block h-auto w-full" />
          ) : (
            <div className="p-5">
              <p className="text-center text-sm font-semibold uppercase tracking-widest text-accent">
                {posterTitle}
              </p>
              <p className="mt-1 text-center text-sm text-muted">{posterSubtitle}</p>
            </div>
          )}
        </div>
        {shareNote && <p className="mt-3 text-center text-sm font-semibold text-success">{shareNote}</p>}
        <div className="mt-5 flex flex-col gap-3 pb-4">
          <Button onClick={shareResults} disabled={!posterFile}>
            <Share2 className="h-5 w-5" /> {t("over.share")}
          </Button>
          <Button variant="secondary" onClick={savePoster} disabled={!posterFile}>
            {t("over.save")}
          </Button>
          <Button
            variant="ghost"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setShareNote(t("over.copied"));
              } catch {
                setShareNote(t("over.shareFail"));
              }
            }}
          >
            {t("over.copy")}
          </Button>
          <Button variant="ghost" onClick={() => setSharing(false)}>
            {t("over.closeShare")}
          </Button>
        </div>
      </Screen>
    );
  }

  return (
    <Screen wide>
      <div className="mb-4 text-center">
        <Brand small />
        <p className="mt-2 text-sm font-semibold uppercase tracking-widest text-faint">
          {roundsLine(t, state.round)}
        </p>
      </div>

      <p className="mb-2 text-sm font-bold text-soft">{t("over.overall")}</p>

      {winner && (
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="mb-5 rounded-3xl bg-surface p-6 text-center ring-1 ring-border"
        >
          <Crown className="mx-auto mb-2 h-10 w-10 text-warning" />
          <p className="text-sm font-semibold uppercase tracking-widest text-accent">{winnerLabel}</p>
          {tied ? (
            <div className="mt-2">
              <p className="text-2xl font-black text-primary">{leaders.map((p) => displayName(p)).join(" · ")}</p>
              <p className="text-sm text-warning">{t("over.tied")} · {t("over.points", { score: topScore })}</p>
            </div>
          ) : (
            <div className="mt-2 flex items-center justify-center gap-3">
              <Avatar name={displayName(winner)} id={winner.id} size="lg" />
              <div className="text-left">
                <p className="text-2xl font-black text-primary">{displayName(winner)}</p>
                <p className="text-sm text-warning">{t("over.points", { score: winner.score })}</p>
              </div>
            </div>
          )}
        </motion.div>
      )}

      {ranked.length > 0 && <ScoreBars ranked={ranked} tones={playerTones} />}

      <div className="flex-1">
        <ul className="flex flex-col gap-2">
          {ranked.map((p, i) => {
            const isWinner = p.score === topScore && topScore > 0;
            const name = displayName(p);
            return (
              <li
                key={p.id}
                style={{ "--paper": playerTones[p.id] }}
                className={`paper flex items-center gap-3 rounded-2xl px-4 py-3 ${
                  isWinner ? "ring-2 ring-[var(--color-accent-text)]" : ""
                }`}
              >
                <span className="w-5 text-center text-sm font-black text-soft">{i + 1}</span>
                <Avatar name={name} id={p.id} size="sm" />
                <span className="min-w-0 flex-1 truncate font-semibold text-primary">
                  {name}
                  {p.id === myId && <span className="text-soft"> {t("over.you")}</span>}
                </span>
                {p.connected === false && <Pill>{t("lobby.away")}</Pill>}
                {p.perfects > 0 && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#f3d77a] px-2 py-0.5 text-xs font-black text-[#4a3606] ring-1 ring-[#c9961a]">
                    <Star className="h-3 w-3 fill-current" /> {p.perfects}
                  </span>
                )}
                <span className="text-lg font-black text-accent">{p.score}</span>
              </li>
            );
          })}
        </ul>
      </div>

      {highlightCards.length > 0 && (
        <StatsFold title={t("over.highlights")}>
          <div className="grid gap-3 sm:grid-cols-2">
            {highlightCards.map((card, i) => (
              <HighlightCard key={board.highlights[i].id} {...card} tone={HIGHLIGHT_TONES[i % HIGHLIGHT_TONES.length]} />
            ))}
          </div>
        </StatsFold>
      )}

      {compare && board.mine?.length > 0 && (
        <StatsFold title={t("over.tasteKicker")}>
          <ul className="flex flex-col gap-2 px-1">
            {board.mine.map((row) => (
              <li key={row.id} className="flex items-center gap-3">
                <span className="min-w-0 flex-1 truncate font-semibold text-primary">{row.name}</span>
                <span className="relative h-3 w-28 overflow-hidden rounded-full bg-surface-muted">
                  <span
                    className="absolute inset-y-0 left-0 rounded-full bg-[#53bfcc]"
                    style={{ width: `${Math.max(8, pct(row.rate))}%` }}
                  />
                </span>
                <span className="w-12 text-right text-sm font-black text-accent">{pct(row.rate)}%</span>
              </li>
            ))}
          </ul>
        </StatsFold>
      )}

      {!compare && board.couples?.length > 0 && (
        <StatsFold title={t("over.coupleKicker")}>
          <ul className="flex flex-col gap-3">
            {board.couples.map((pair) => (
              <li key={`${pair.a}-${pair.b}`} className="rounded-2xl bg-surface-muted px-3 py-3">
                <p className="font-black text-primary">
                  {pair.aName} · {pair.bName}
                </p>
                <p className="mt-1 text-sm text-muted">
                  {t("over.coupleLine", { a: pair.aName, b: pair.bName, pct: pct(pair.aRate) })}
                </p>
                <p className="text-sm text-muted">
                  {t("over.coupleLine", { a: pair.bName, b: pair.aName, pct: pct(pair.bRate) })}
                </p>
              </li>
            ))}
          </ul>
        </StatsFold>
      )}

      {compare && board.pairs?.length > 0 && (
        <StatsFold title={t("over.tasteFactorKicker")}>
          <ul className="flex flex-col gap-2">
            {board.pairs.map((pair) => (
              <li key={`${pair.a}-${pair.b}`} className="flex items-center justify-between gap-3 rounded-2xl bg-surface-muted px-3 py-2">
                <span className="min-w-0 truncate font-semibold text-primary">
                  {pair.aName} · {pair.bName}
                </span>
                <span className="shrink-0 text-right font-black text-accent">
                  {pct(pair.rate)}%
                  <span className="mt-0.5 block text-xs font-semibold text-muted">{pair.matches} of {pair.spots}</span>
                </span>
              </li>
            ))}
          </ul>
        </StatsFold>
      )}

      {(board.chart?.people || []).length >= 2 && (
        <StatsFold title={compare ? t("over.chartHeat") : t("over.chartClassic")}>
          <p className="px-1 text-sm text-muted">{compare ? t("over.chartHintCompare") : t("over.chartHintClassic")}</p>
          <div className="mt-3">
            <CompatibilityHeatmap chart={board.chart} youLabel={myId} directed={!compare} />
            {!compare && (board.chart?.people || []).length >= 3 && (
              <div className="mt-4">
                <RelationshipWeb chart={board.chart} tones={playerTones} />
              </div>
            )}
          </div>
        </StatsFold>
      )}

      {!compare && <KnowsRadarBlock axes={board.radarAxes} t={t} />}

      <div className="mt-5">
        <p className="mb-2 text-sm font-bold text-soft">{t("over.stories")}</p>
        {storyCards.length === 0 ? (
          <p className="rounded-2xl bg-surface px-4 py-4 text-center text-sm text-muted ring-1 ring-border">
            {t("over.noStories")}
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {storyCards.slice(0, revealed).map((card) => (
              <StoryCard key={card.kicker} {...card} />
            ))}
            {revealed < storyCards.length && (
              <Button variant="secondary" onClick={() => setRevealed((n) => n + 1)}>
                {revealed === 0 ? t("over.reveal") : t("over.nextStory")}
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-col gap-3 pb-4">
        <Button variant="secondary" onClick={() => setSharing(true)}>
          <Share2 className="h-5 w-5" /> {t("over.shareScreen")}
        </Button>
        {isHost && (
          <Button onClick={nextRound}>
            <RotateCcw className="h-5 w-5" /> {t("over.again")}
          </Button>
        )}
        <Button variant="secondary" onClick={returnToLobby}>
          <Undo2 className="h-5 w-5" /> {t("over.lobby")}
        </Button>
        <Button variant="ghost" onClick={onLeave}>
          <LogOut className="h-5 w-5" /> {t("over.leave")}
        </Button>
      </div>
    </Screen>
  );
}

function KnowsRadarBlock({ axes, t }) {
  const usable = (axes || []).filter((axis) => axis.hasKnowsMe || axis.hasIKnow);
  if (usable.length < 3) return null;
  return (
    <StatsFold title={t("over.chartRadar")}>
      <p className="px-1 text-sm text-muted">{t("over.chartHintRadar")}</p>
      <div className="mt-2 flex justify-center gap-4 text-xs font-bold">
        <span className="text-[#2a7f8a]">{t("over.radarKnowsMe")}</span>
        <span className="text-[#a34468]">{t("over.radarIKnow")}</span>
      </div>
      <KnowsRadar axes={axes} />
    </StatsFold>
  );
}
