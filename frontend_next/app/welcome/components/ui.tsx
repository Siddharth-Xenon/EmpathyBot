"use client";

/**
 * Shared building blocks for the /welcome landing: a Material Symbols icon,
 * motion variants, and small reveal/stagger wrappers built on `motion`.
 */

import { motion, useReducedMotion, type Variants } from "motion/react";
import type { CSSProperties, ReactNode } from "react";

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

/** Fades + lifts its children into view once, respecting reduced-motion. */
export function Reveal({
  children,
  className,
  style,
  variants = fadeUp,
  amount = 0.18,
  delay,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  variants?: Variants;
  amount?: number;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      style={style}
      initial={reduce ? false : "hidden"}
      whileInView="show"
      viewport={{ once: true, amount }}
      variants={variants}
      transition={delay ? { delay } : undefined}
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
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      style={style}
      initial={reduce ? false : "hidden"}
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
