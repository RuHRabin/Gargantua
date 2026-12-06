// Icons are WebP alpha masks painted with the current text colour, so they follow CSS `color` like the old inline SVGs did.
import type { CSSProperties } from "react";
import settings from "../assets/icons/settings.webp";
import menu from "../assets/icons/menu.webp";
import close from "../assets/icons/close.webp";
import search from "../assets/icons/search.webp";
import check from "../assets/icons/check.webp";
import logo from "../assets/icons/logo.webp";
import arrow from "../assets/icons/arrow.webp";
import headphones from "../assets/icons/headphones.webp";
import star from "../assets/icons/star.webp";
import starLit from "../assets/icons/star-lit.webp";
import lock from "../assets/icons/lock.webp";

const ICONS = { settings, menu, close, search, check, logo, arrow, headphones, star, starLit, lock };
export type IconName = keyof typeof ICONS;

export function Icon({ name, size, className, style }: { name: IconName; size: number; className?: string; style?: CSSProperties }) {
  const url = `url(${ICONS[name]})`;
  return <i aria-hidden="true" className={className ? `ic ${className}` : "ic"} style={{ "--s": `${size}px`, WebkitMaskImage: url, maskImage: url, ...style } as CSSProperties} />;
}
