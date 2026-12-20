import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Crown, LogOut, RotateCcw, Share2, Star } from "lucide-react";
import { Screen, Brand, Button, Avatar, usePlayerTones } from "../components/ui.jsx";
import { useI18n } from "../i18n.js";
import { displayName, seatedRanking, tableStories } from "../ranking.js";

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

function shareText(t, { rounds, ranked, stories }) {
  const lines = [t("over.shareLead"), t("over.subtitle", { rounds })];
  ranked.forEach((p, i) => {
    lines.push(`${i + 1}. ${displayName(p)} — ${t("over.points", { score: p.score })}`);
  });
  if (stories.knows) {
    lines.push(
      `${t("over.knowsKicker")}: ${t("over.knowsTitle", {
        a: stories.knows.knowerName,
        b: stories.knows.knownName,
      })}`
    );
  }
  if (stories.most) {
    lines.push(
      `${t("over.syncKicker")}: ${t("over.syncTitle", { a: stories.most.aName, b: stories.most.bName })}`
    );
  }
  if (stories.least) {
    lines.push(
      `${t("over.driftKicker")}: ${t("over.driftTitle", { a: stories.least.aName, b: stories.least.bName })}`
    );
  }
  return lines.join("\n");
}

async function posterBlob({ title, subtitle, ranked, stories, t }) {
  const canvas = document.createElement("canvas");
  const width = 1080;
  const row = 78;
  const storyH = 150;
  const storyCount = [stories.knows, stories.most, stories.least].filter(Boolean).length;
  const height = 280 + ranked.length * row + storyCount * storyH + 80;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const styles = getComputedStyle(document.documentElement);
  const bg = styles.getPropertyValue("--color-bg").trim() || "#ece3d0";
  const surface = styles.getPropertyValue("--color-surface").trim() || "#fbf7ec";
  const text = styles.getPropertyValue("--color-text").trim() || "#2b271b";
  const accent = styles.getPropertyValue("--color-accent-text").trim() || "#6e5520";
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = text;
  ctx.font = "700 36px sans-serif";
  ctx.fillText("Sympathie", 64, 90);
  ctx.fillStyle = accent;
  ctx.font = "700 28px sans-serif";
  ctx.fillText(title, 64, 140);
  ctx.fillStyle = text;
  ctx.font = "600 24px sans-serif";
  ctx.fillText(subtitle, 64, 180);

  let y = 220;
  ranked.forEach((p, i) => {
    ctx.fillStyle = surface;
    roundRect(ctx, 48, y, width - 96, 64, 18);
    ctx.fill();
    ctx.fillStyle = text;
    ctx.font = "700 28px sans-serif";
    ctx.fillText(`${i + 1}`, 76, y + 42);
    ctx.fillText(displayName(p), 130, y + 42);
    ctx.font = "800 28px sans-serif";
    const score = String(p.score ?? 0);
    ctx.fillText(score, width - 80 - ctx.measureText(score).width, y + 42);
    y += row;
  });

  const cards = [];
  if (stories.knows) {
    cards.push([
      t("over.knowsKicker"),
      t("over.knowsTitle", { a: stories.knows.knowerName, b: stories.knows.knownName }),
    ]);
  }
  if (stories.most) {
    cards.push([t("over.syncKicker"), t("over.syncTitle", { a: stories.most.aName, b: stories.most.bName })]);
  }
  if (stories.least) {
    cards.push([t("over.driftKicker"), t("over.driftTitle", { a: stories.least.aName, b: stories.least.bName })]);
  }
  cards.forEach(([kicker, line]) => {
    y += 16;
    ctx.fillStyle = surface;
    roundRect(ctx, 48, y, width - 96, 120, 22);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.font = "700 22px sans-serif";
    ctx.fillText(kicker, 76, y + 42);
    ctx.fillStyle = text;
    ctx.font = "800 30px sans-serif";
    ctx.fillText(line, 76, y + 86);
    y += storyH;
  });

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export default function GameOver({ state, myId, isHost, nextRound, onLeave }) {
  const { t } = useI18n();
  const playerTones = usePlayerTones();
  const ranked = useMemo(() => seatedRanking(state.players), [state.players]);
  const stories = useMemo(() => tableStories(state.bonds), [state.bonds]);
  const storyCards = useMemo(() => {
    const cards = [];
    if (stories.knows) {
      cards.push({
        kicker: t("over.knowsKicker"),
        title: t("over.knowsTitle", { a: stories.knows.knowerName, b: stories.knows.knownName }),
        body: t("over.knowsBody", { n: stories.knows.matches, total: stories.knows.spots }),
      });
    }
    if (stories.most) {
      cards.push({
        kicker: t("over.syncKicker"),
        title: t("over.syncTitle", { a: stories.most.aName, b: stories.most.bName }),
        body: t("over.syncBody", { n: stories.most.matches, total: stories.most.spots }),
      });
    }
    if (stories.least) {
      cards.push({
        kicker: t("over.driftKicker"),
        title: t("over.driftTitle", { a: stories.least.aName, b: stories.least.bName }),
        body: t("over.driftBody", { n: stories.least.matches, total: stories.least.spots }),
      });
    }
    return cards;
  }, [stories, t]);

  const me = ranked.find((p) => p.id === myId);
  const winner = ranked[0];
  const topScore = winner?.score ?? 0;
  const [revealed, setRevealed] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [shareNote, setShareNote] = useState("");

  const text = shareText(t, { rounds: state.round, ranked, stories });

  async function shareResults() {
    const blob = await posterBlob({
      title: t("over.shareScreen"),
      subtitle: t("over.subtitle", { rounds: state.round }),
      ranked,
      stories,
      t,
    });
    const file = blob ? new File([blob], "sympathie-results.png", { type: "image/png" }) : null;
    try {
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: t("over.shareLead"), text, files: [file] });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: t("over.shareLead"), text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setShareNote(t("over.copied"));
    } catch (err) {
      if (err?.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(text);
        setShareNote(t("over.shareFail"));
      } catch {
        setShareNote(t("over.shareFail"));
      }
    }
  }

  async function savePoster() {
    const blob = await posterBlob({
      title: t("over.shareScreen"),
      subtitle: t("over.subtitle", { rounds: state.round }),
      ranked,
      stories,
      t,
    });
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "sympathie-results.png";
    link.click();
    URL.revokeObjectURL(url);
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
        <div className="rounded-3xl bg-surface p-5 ring-1 ring-border">
          <p className="text-center text-sm font-semibold uppercase tracking-widest text-accent">
            {t("over.shareLead")}
          </p>
          <p className="mt-1 text-center text-sm text-muted">
            {t("over.subtitle", { rounds: state.round })}
          </p>
          {winner && (
            <div className="mt-4 text-center">
              <Crown className="mx-auto h-8 w-8 text-warning" />
              <p className="mt-1 text-2xl font-black text-primary">{displayName(winner)}</p>
              <p className="text-sm text-warning">{t("over.points", { score: winner.score })}</p>
            </div>
          )}
          <ol className="mt-4 flex flex-col gap-2">
            {ranked.map((p, i) => (
              <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-surface-muted px-3 py-2">
                <span className="w-5 text-center text-sm font-black text-soft">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-semibold text-primary">{displayName(p)}</span>
                <span className="font-black text-accent">{p.score}</span>
              </li>
            ))}
          </ol>
          <div className="mt-4 flex flex-col gap-2">
            {storyCards.map((card) => (
              <div key={card.kicker} className="rounded-2xl bg-surface-muted px-3 py-3 text-center">
                <p className="text-xs font-bold uppercase tracking-widest text-accent">{card.kicker}</p>
                <p className="mt-1 font-black text-primary">{card.title}</p>
              </div>
            ))}
          </div>
        </div>
        {shareNote && <p className="mt-3 text-center text-sm font-semibold text-success">{shareNote}</p>}
        <div className="mt-5 flex flex-col gap-3 pb-4">
          <Button onClick={shareResults}>
            <Share2 className="h-5 w-5" /> {t("over.share")}
          </Button>
          <Button variant="secondary" onClick={savePoster}>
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
    <Screen>
      <div className="mb-4 text-center">
        <Brand small />
        <p className="mt-2 text-sm font-semibold uppercase tracking-widest text-faint">
          {t("over.subtitle", { rounds: state.round })}
        </p>
      </div>

      {me && (
        <div className="mb-5 rounded-3xl bg-surface-muted p-6 text-center ring-1 ring-accent-strong">
          <p className="text-sm font-semibold uppercase tracking-widest text-accent">{t("over.yours")}</p>
          <div className="mt-2 flex items-center justify-center gap-3">
            <Avatar name={displayName(me)} id={me.id} size="lg" />
            <div className="text-left">
              <p className="text-2xl font-black text-primary">
                {displayName(me)}
                <span className="text-base font-semibold text-faint"> {t("over.you")}</span>
              </p>
              <p className="text-sm text-warning">{t("over.points", { score: me.score })}</p>
            </div>
          </div>
        </div>
      )}

      <p className="mb-2 text-sm font-bold text-soft">{t("over.overall")}</p>

      {winner && (
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="mb-5 rounded-3xl bg-surface p-6 text-center ring-1 ring-border"
        >
          <Crown className="mx-auto mb-2 h-10 w-10 text-warning" />
          <p className="text-sm font-semibold uppercase tracking-widest text-accent">{t("over.winner")}</p>
          <div className="mt-2 flex items-center justify-center gap-3">
            <Avatar name={displayName(winner)} id={winner.id} size="lg" />
            <div className="text-left">
              <p className="text-2xl font-black text-primary">{displayName(winner)}</p>
              <p className="text-sm text-warning">{t("over.points", { score: winner.score })}</p>
            </div>
          </div>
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
              <Button
                variant="secondary"
                onClick={() => setRevealed((n) => n + 1)}
              >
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
        <Button variant="ghost" onClick={onLeave}>
          <LogOut className="h-5 w-5" /> {t("over.leave")}
        </Button>
      </div>
    </Screen>
  );
}
