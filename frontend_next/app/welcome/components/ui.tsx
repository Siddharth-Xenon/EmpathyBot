"use client";

/**
 * Shared building blocks for the landing page: a Material Symbols icon, motion
 * variants, and reveal/stagger wrappers.
 *
 * Hydration note: framer-motion's `initial` styles are server-rendered as inline
 * opacity/transform, which won't match React's client render and throws a
 * hydration mismatch. So the motion wrappers below only switch on AFTER the
 * client has mounted — the server and first client render are identical plain
 * markup, and the animations are a progressive enhancement.
 */

import { motion, useReducedMotion, type Variants } from "motion/react";
import { useSyncExternalStore, type CSSProperties, type ReactNode } from "react";

const EASE = [0.2, 0.7, 0.2, 1] as const;

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 26 },
  show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: EASE } },
};

export const staggerParent: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.05 } },
};

/** Tiles "fly in" — a little lift + scale, staggered by the parent. */
export const tileIn: Variants = {
  hidden: { opacity: 0, y: 30, scale: 0.94 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.6, ease: EASE } },
};

/** A Google Material Symbols (outlined) glyph. */
export function Icon({
  name,
  size = 18,
  color,
  fill,
  className,
  style,
}: {
  name: string;
  size?: number;
  color?: string;
  fill?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      className={className ? `msi ${className}` : "msi"}
      aria-hidden="true"
      style={{
        fontSize: size,
        color,
        ...(fill ? { fontVariationSettings: "'FILL' 1" } : null),
        ...style,
      }}
    >
      {name}
    </span>
  );
}

/** True only once mounted on the client and the user hasn't asked to reduce motion. */
const subscribeToMount = () => () => {};
const clientMounted = () => true;
const serverMounted = () => false;

function useAnimateReady() {
  const reduce = useReducedMotion();
  const mounted = useSyncExternalStore(subscribeToMount, clientMounted, serverMounted);
  return mounted && !reduce;
}

/** Fades + lifts its children into view once, respecting reduced-motion. */
export function Reveal({
  children,
  className,
  style,
  variants = fadeUp,
  amount = 0.18,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  variants?: Variants;
  amount?: number;
}) {
  const ready = useAnimateReady();
  if (!ready) return <div className={className} style={style}>{children}</div>;
  return (
    <motion.div
      className={className}
      style={style}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, amount }}
      variants={variants}
    >
      {children}
    </motion.div>
  );
}

/** Parent that staggers its <Tile> children as they scroll into view. */
export function Stagger({
  children,
  className,
  style,
  amount = 0.2,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  amount?: number;
}) {
  const ready = useAnimateReady();
  if (!ready) return <div className={className} style={style}>{children}</div>;
  return (
    <motion.div
      className={className}
      style={style}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, amount }}
      variants={staggerParent}
    >
      {children}
    </motion.div>
  );
}

/** A single child of <Stagger>. Defaults to the fly-in tile motion. */
export function Tile({
  children,
  className,
  style,
  variants = tileIn,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  variants?: Variants;
}) {
  const ready = useAnimateReady();
  if (!ready) return <div className={className} style={style}>{children}</div>;
  return (
    <motion.div className={className} style={style} variants={variants}>
      {children}
    </motion.div>
  );
}

/** Smooth-scroll to an in-page anchor (used by header + hero CTAs). */
export function scrollToId(e: { preventDefault: () => void }, id: string) {
  e.preventDefault();
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export { motion, useReducedMotion };
