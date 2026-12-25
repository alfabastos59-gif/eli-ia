import { useEffect, useState } from "react";
import { motion } from "motion/react";
import type { EliState } from "@/hooks/useVoiceAssistant";
import { THEO_AVATAR_POSTER } from "@/lib/eli/theo-avatar-poster-data";

const LABEL: Record<EliState, string> = {
  standby: "Em espera", listening: "Ouvindo", processing: "Processando", speaking: "Falando", executing: "Executando", error: "Erro",
};

export function EnergyCore({ state, level, onClick }: { state: EliState; level: number; onClick: () => void }) {
  const speaking = state === "speaking";
  const err = state === "error";
  const spin = state === "processing" || state === "executing";
  const [reducedMotion, setReducedMotion] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [videoSrc, setVideoSrc] = useState<string | null>(null);

  // O vídeo do avatar é um módulo de dados grande (data URI); carrega depois
  // da primeira pintura, com o poster segurando a tela até ele chegar.
  useEffect(() => {
    let alive = true;
    import("@/lib/eli/theo-avatar-video-data")
      .then((m) => { if (alive) setVideoSrc(m.THEO_AVATAR_VIDEO); })
      .catch(() => { if (alive) setVideoFailed(true); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const showPoster = reducedMotion || videoFailed || !videoSrc;

  return (
    <button onClick={onClick} aria-label={`Avatar THEO — ${LABEL[state]}`} className="group relative grid size-64 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring sm:size-80">
      <motion.div className={`absolute inset-0 rounded-full ${err ? "bg-destructive/20" : "bg-neon/10"} blur-3xl`}
        animate={{ scale: speaking ? [1, 1.25 + level * 0.4, 1] : state === "listening" ? [1, 1.08, 1] : 1, opacity: state === "standby" ? 0.5 : 1 }}
        transition={{ duration: speaking ? 0.6 : 2.4, repeat: Infinity, ease: "easeInOut" }} />
      <motion.div className={`absolute inset-4 rounded-full border ${err ? "border-destructive/60" : "border-lilac/45"} border-dashed`}
        animate={{ rotate: reducedMotion ? 0 : 360 }} transition={{ duration: spin ? 3 : 24, repeat: Infinity, ease: "linear" }} />
      <motion.div className={`absolute inset-8 rounded-full border-2 ${err ? "border-destructive/70" : state === "listening" || speaking ? "border-neon" : "border-neon/60"}`}
        style={{ borderTopColor: "transparent", borderBottomColor: "transparent" }}
        animate={{ rotate: reducedMotion ? 0 : -360 }} transition={{ duration: spin ? 1.4 : 12, repeat: Infinity, ease: "linear" }} />
      <motion.div
        className={`absolute inset-11 overflow-hidden rounded-full border ${err ? "border-destructive/70" : "border-neon/40"} shadow-core`}
        animate={{
          scale: speaking ? 1 + level * 0.05 : state === "listening" && !reducedMotion ? [1, 1.02, 1] : 1,
          opacity: state === "standby" ? 0.92 : 1,
        }}
        transition={speaking ? { duration: 0.08 } : { duration: 1.6, repeat: Infinity }}
      >
        {showPoster ? (
          <img src={THEO_AVATAR_POSTER} alt="" className="size-full object-cover" draggable={false} />
        ) : (
          <video
            src={videoSrc ?? undefined}
            poster={THEO_AVATAR_POSTER}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            aria-hidden="true"
            className="size-full object-cover"
            onError={() => setVideoFailed(true)}
          />
        )}
      </motion.div>
      <div className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full border border-neon/30 bg-background/75 px-4 py-1 text-center backdrop-blur sm:bottom-7">
        <span className="font-display text-sm font-bold tracking-[0.3em] text-foreground">THEO</span>
        <span className="ml-2 font-mono text-[10px] uppercase tracking-[0.25em] text-muted-foreground">{LABEL[state]}</span>
      </div>
    </button>
  );
}
