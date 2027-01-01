import { motion } from 'framer-motion';
import { useCallback, useEffect, useState } from 'react';
import { RedPanda } from '@/components/red-panda';
import { SPRINGS } from '@/lib/motion';
import { preloadPoseAtlases } from '@/lib/pose-runtime';
import type { QuizReactionPose } from '@/lib/quiz-feedback';
import { useReducedMotion } from '@/lib/use-reduced-motion';

const REST_POSE: QuizReactionPose = 'idle';
const ATLAS_POSES: QuizReactionPose[] = ['idle', 'lightbulb', 'celebration', 'reassure', 'tired'];

const POSE_LABEL: Record<QuizReactionPose, string> = {
  idle: 'Pippin the red panda standing by',
  lightbulb: 'Pippin the red panda with a lightbulb idea',
  celebration: 'Pippin the red panda celebrating',
  reassure: 'Pippin the red panda giving a gentle shrug',
  tired: 'Pippin the red panda tired, asleep on books',
};

/**
 * One persistent Pippin actor for the quiz. Every pose Pippin has shown stays
 * mounted; changing the pose prop only cross-fades opacity/scale and pauses
 * or resumes the hidden layers. All five quiz atlases (idle, lightbulb,
 * celebration, reassure, tired) are preloaded once for the quiz. Checking
 * plays lightbulb (a once thinking reaction); right plays celebration (once,
 * holds); wrong plays reassure (once) with its code-drawn warm glow and
 * springs back to the resting idle pose when the clip finishes. Tired loops
 * on the low-score result screen. Layers are never remounted.
 */
export function QuizPippin({ pose, className = '' }: { pose: QuizReactionPose; className?: string }) {
  const reducedMotion = useReducedMotion();
  const [seen, setSeen] = useState<QuizReactionPose[]>([pose]);
  const [displayPose, setDisplayPose] = useState<QuizReactionPose>(pose);

  // Follow the requested pose (question/feedback change).
  useEffect(() => {
    setDisplayPose(pose);
  }, [pose]);

  // Lazy-load the quiz atlases when a quiz mounts so pose swaps never wait
  // on a fetch or flash a previous still.
  useEffect(() => {
    void preloadPoseAtlases(ATLAS_POSES);
  }, []);

  // Derive layered poses during render so a newly requested pose mounts in
  // the same commit; the seen list keeps every used layer mounted afterwards.
  const layers = seen.includes(displayPose) ? seen : [...seen, displayPose];
  useEffect(() => {
    setSeen((previous) => {
      const next = [...previous];
      let changed = false;
      for (const layerPose of [pose, displayPose]) {
        if (!next.includes(layerPose)) {
          next.push(layerPose);
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }, [pose, displayPose]);

  // Wrong-answer reassure and checking lightbulb play once, hold their last
  // frame and call onDone; spring back to the resting idle pose while the
  // feedback sheet / check stays on screen. Celebration holds its final frame.
  const handleLayerDone = useCallback((finishedPose: QuizReactionPose) => {
    if (finishedPose !== 'reassure' && finishedPose !== 'lightbulb') return;
    setDisplayPose((current) => (current === finishedPose ? REST_POSE : current));
  }, []);

  return (
    <div
      role="img"
      aria-label={POSE_LABEL[displayPose]}
      data-testid="quiz-pippin"
      data-pose={displayPose}
      data-requested-pose={pose}
      className={`relative select-none overflow-visible ${className}`}
    >
      {layers.map((layer) => {
        const active = layer === displayPose;
        return (
          <motion.div
            key={layer}
            data-pippin-layer={layer}
            data-active={active ? 'true' : 'false'}
            className="pointer-events-none absolute inset-0 flex items-end justify-center overflow-visible"
            initial={reducedMotion ? false : { opacity: 0, scale: 0.94 }}
            animate={{ opacity: active ? 1 : 0, scale: active ? 1 : 0.94 }}
            transition={reducedMotion ? { duration: 0 } : SPRINGS.snappy}
            aria-hidden
          >
            <RedPanda
              pose={layer}
              active={active}
              onDone={layer === 'reassure' || layer === 'lightbulb' ? () => handleLayerDone(layer) : undefined}
              className="h-full w-auto"
            />
          </motion.div>
        );
      })}
    </div>
  );
}
