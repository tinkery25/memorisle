import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { RedPanda } from '@/components/red-panda';
import { SPRINGS } from '@/lib/motion';
import type { QuizReactionPose } from '@/lib/quiz-feedback';
import { useReducedMotion } from '@/lib/use-reduced-motion';

const POSE_LABEL: Record<QuizReactionPose, string> = {
  lightbulb: 'Pippin the red panda with a lightbulb idea',
  celebration: 'Pippin the red panda celebrating',
  encourage: 'Pippin the red panda holding a keep going banner',
  tired: 'Pippin the red panda tired, asleep on books',
};

/**
 * One persistent Pippin actor for the quiz. Every pose Pippin has shown stays
 * mounted; changing the `pose` prop only cross-fades opacity/scale and pauses
 * or resumes the hidden Lottie layer. Nothing remounts or re-fetches between
 * questions and feedback.
 */
export function QuizPippin({ pose, className = '' }: { pose: QuizReactionPose; className?: string }) {
  const reducedMotion = useReducedMotion();
  const [seen, setSeen] = useState<QuizReactionPose[]>([pose]);
  // Derive the layers during render so a newly needed pose fades in on the same
  // frame as the state change; the effect keeps it mounted from then on.
  const layers = seen.includes(pose) ? seen : [...seen, pose];

  useEffect(() => {
    setSeen((previous) => (previous.includes(pose) ? previous : [...previous, pose]));
  }, [pose]);

  return (
    <div
      role="img"
      aria-label={POSE_LABEL[pose]}
      data-testid="quiz-pippin"
      data-pose={pose}
      className={`relative select-none ${className}`}
    >
      {layers.map((layer) => {
        const active = layer === pose;
        return (
          <motion.div
            key={layer}
            data-pippin-layer={layer}
            data-active={active ? 'true' : 'false'}
            className="pointer-events-none absolute inset-0 flex items-end justify-center"
            initial={reducedMotion ? false : { opacity: 0, scale: 0.94 }}
            animate={{ opacity: active ? 1 : 0, scale: active ? 1 : 0.94 }}
            transition={reducedMotion ? { duration: 0 } : SPRINGS.snappy}
            aria-hidden
          >
            <RedPanda
              pose={layer}
              active={active}
              className="h-full w-auto drop-shadow-[0_8px_10px_rgba(34,47,42,.14)]"
            />
          </motion.div>
        );
      })}
    </div>
  );
}
