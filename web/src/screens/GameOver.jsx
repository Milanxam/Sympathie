import { useEffect, useMemo, useState } from "react";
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

function shareText(t, { rounds, ranked, storyCards }) {
  const lines = [t("over.shareLead"), t("over.subtitle", { rounds })];
  ranked.forEach((p, i) => {
    lines.push(`${i + 1}. ${displayName(p)} — ${t("over.points", { score: p.score })}`);
  });
  storyCards.forEach((card) => {
    lines.push(`${card.kicker}: ${card.title}`);
  });
  return lines.join("\n");
}

function wrapLines(ctx, text, maxWidth) {
  const value = String(text || "").trim();
  if (!value) return [];
  const words = value.split(/\s+/);
  const lines = [];
  let current = "";

  function pushChunk(chunk) {
    if (!chunk) return;
    if (ctx.measureText(chunk).width <= maxWidth) {
      if (!current) current = chunk;
      else if (ctx.measureText(`${current} ${chunk}`).width <= maxWidth) current = `${current} ${chunk}`;
      else {
        lines.push(current);
        current = chunk;
      }
      return;
    }
    if (current) {
      lines.push(current);
      current = "";
    }
    let piece = "";
    for (const ch of chunk) {
      const next = piece + ch;
      if (piece && ctx.measureText(next).width > maxWidth) {
        lines.push(piece);
        piece = ch;
      } else {
        piece = next;
      }
    }
    current = piece;
  }

  words.forEach(pushChunk);
  if (current) lines.push(current);
  return lines;
}

function fitLine(ctx, text, maxWidth) {
  const value = String(text || "");
  if (ctx.measureText(value).width <= maxWidth) return value;
  let cut = value;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

async function posterBlob({ brand, title, subtitle, ranked, storyCards, rtl }) {
  const width = 1080;
  const pad = 64;
  const inner = width - pad * 2;
  const measure = document.createElement("canvas").getContext("2d");
  const styles = getComputedStyle(document.documentElement);
  const bg = styles.getPropertyValue("--color-bg").trim() || "#ece3d0";
  const surface = styles.getPropertyValue("--color-surface").trim() || "#fbf7ec";
  const muted = styles.getPropertyValue("--color-surface-muted").trim() || "#f6f0e1";
  const text = styles.getPropertyValue("--color-text").trim() || "#2b271b";
  const accent = styles.getPropertyValue("--color-accent-text").trim() || "#6e5520";
  const faint = styles.getPropertyValue("--color-text-muted").trim() || "#5c5439";

  try {
    await document.fonts.load('700 64px "Melloida"');
  } catch {
    /* Keep the poster even if the display face is unavailable. */
  }

  measure.font = "800 34px sans-serif";
  const storyBlocks = storyCards.map((card) => {
    measure.font = "700 22px sans-serif";
    const kickerLines = wrapLines(measure, card.kicker, inner - 56);
    measure.font = "800 32px sans-serif";
    const titleLines = wrapLines(measure, card.title, inner - 56);
    measure.font = "600 24px sans-serif";
    const bodyLines = wrapLines(measure, card.body, inner - 56);
    const height = 36 + kickerLines.length * 28 + titleLines.length * 40 + (bodyLines.length ? 10 + bodyLines.length * 32 : 0) + 28;
    return { card, kickerLines, titleLines, bodyLines, height };
  });

  const headerH = 250;
  const rowH = 84;
  const storiesH = storyBlocks.reduce((sum, block) => sum + block.height + 16, 0);
  const height = headerH + ranked.length * rowH + storiesH + 72;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const align = rtl ? "right" : "left";
  const startX = rtl ? width - pad : pad;
  ctx.textAlign = align;
  ctx.fillStyle = text;
  ctx.font = '700 64px "Melloida", sans-serif';
  ctx.fillText(brand, startX, 100);

  ctx.fillStyle = accent;
  ctx.font = "700 32px sans-serif";
  ctx.fillText(title, startX, 158);

  ctx.fillStyle = faint;
  ctx.font = "600 26px sans-serif";
  ctx.fillText(subtitle, startX, 206);

  let y = headerH;
  ranked.forEach((p, i) => {
    ctx.fillStyle = surface;
    roundRect(ctx, pad - 16, y, width - (pad - 16) * 2, 68, 20);
    ctx.fill();
    ctx.fillStyle = muted;
    roundRect(ctx, pad - 4, y + 10, 48, 48, 16);
    ctx.fill();
    ctx.fillStyle = text;
    ctx.font = "800 28px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(i + 1), pad + 20, y + 44);
    ctx.textAlign = align;
    ctx.font = "700 30px sans-serif";
    const score = String(p.score ?? 0);
    const nameMax = inner - 140;
    const name = fitLine(ctx, displayName(p), nameMax);
    ctx.fillText(name, rtl ? width - pad - 64 : pad + 64, y + 44);
    ctx.font = "800 30px sans-serif";
    ctx.textAlign = rtl ? "left" : "right";
    ctx.fillText(score, rtl ? pad : width - pad, y + 44);
    y += rowH;
  });

  storyBlocks.forEach((block) => {
    y += 16;
    ctx.fillStyle = surface;
    roundRect(ctx, pad - 16, y, width - (pad - 16) * 2, block.height, 24);
    ctx.fill();
    let ty = y + 40;
    ctx.fillStyle = accent;
    ctx.font = "700 22px sans-serif";
    block.kickerLines.forEach((line) => {
      ctx.textAlign = "center";
      ctx.fillText(line, width / 2, ty);
      ty += 28;
    });
    ty += 8;
    ctx.fillStyle = text;
    ctx.font = "800 32px sans-serif";
    block.titleLines.forEach((line) => {
      ctx.textAlign = "center";
      ctx.fillText(line, width / 2, ty);
      ty += 40;
    });
    if (block.bodyLines.length) {
      ty += 6;
      ctx.fillStyle = faint;
      ctx.font = "600 24px sans-serif";
      block.bodyLines.forEach((line) => {
        ctx.textAlign = "center";
        ctx.fillText(line, width / 2, ty);
        ty += 32;
      });
    }
    y += block.height;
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

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export default function GameOver({ state, myId, isHost, nextRound, onLeave }) {
  const { t } = useI18n();
  const playerTones = usePlayerTones();
  const ranked = useMemo(() => seatedRanking(state.players), [state.players]);
  const stories = useMemo(() => tableStories(state.bonds, state.deckBonds), [state.bonds, state.deckBonds]);
  const storyCards = useMemo(
    () =>
      stories.map((story) => ({
        kicker: t(story.kicker, story.vars),
        title: t(story.title, story.vars),
        body: t(story.body, story.vars),
      })),
    [stories, t]
  );

  const me = ranked.find((p) => p.id === myId);
  const winner = ranked[0];
  const topScore = winner?.score ?? 0;
  const [revealed, setRevealed] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [shareNote, setShareNote] = useState("");
  const [posterUrl, setPosterUrl] = useState("");
  const [posterFile, setPosterFile] = useState(null);

  const text = shareText(t, { rounds: state.round, ranked, storyCards });
  const posterTitle = t("over.shareLead");
  const posterSubtitle = t("over.subtitle", { rounds: state.round });
  const rtl = typeof document !== "undefined" && document.documentElement.dir === "rtl";

  useEffect(() => {
    let cancelled = false;
    let url = "";
    posterBlob({
      brand: "Piko",
      title: posterTitle,
      subtitle: posterSubtitle,
      ranked,
      storyCards,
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
  }, [posterTitle, posterSubtitle, ranked, storyCards, rtl]);

  async function currentPoster() {
    if (posterFile) return posterFile;
    const blob = await posterBlob({
      brand: "Piko",
      title: posterTitle,
      subtitle: posterSubtitle,
      ranked,
      storyCards,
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
