import { memo } from "react";
import { Icon } from "./Icon";

export function OrbitMark({ size = 34 }: { size?: number }) {
  return <Icon name="logo" size={size} className="orbit-mark" />;
}

export const Intro = memo(function Intro({ onBegin, onGuide, ready, error, level }: {
  onBegin: () => void; onGuide: () => void; ready: boolean; error: string | null; level: number;
}) {
  return <main className="intro-composition">
    <div className="intro-center">
      <p className="hero-eyebrow reveal" style={{ animationDelay: ".2s" }}><span />An interactive science expedition<span /></p>
      <h1 className="hero-title">Gargantua</h1>
      <p className="hero-description reveal" style={{ animationDelay: ".65s" }}>Explore the unknown.<br />Understand the universe.</p>
      <div className="hero-actions reveal" style={{ animationDelay: ".95s" }}>
        <button className="primary-button hero-launch" disabled={!ready || !!error} onClick={onBegin}>
          {error ? "Flight systems unavailable" : !ready ? "Initializing instruments" : level > 1 ? "Continue expedition" : "Begin expedition"}
          {!ready && !error ? <span className="loading-orbit" /> : <Icon name="arrow" size={20} />}
        </button>
        <button className="text-button" onClick={onGuide}>Explore the field guide<span aria-hidden="true">+</span></button>
      </div>
      {error && <p className="render-error" role="status">{error} The complete field guide is still available.</p>}
      <ul className="intro-facts reveal" style={{ animationDelay: "1.15s" }}>
        <li><strong>01</strong><span>Fly three ways</span><em>Chemical burns, an ion drive that sips, and a solar sail that needs no fuel at all.</em></li>
        <li><strong>02</strong><span>Live on light</span><em>Arrays charge the battery. Surplus charge splits comet water into propellant.</em></li>
        <li><strong>03</strong><span>Learn as you go</span><em>Eight chapters, a space station, a star chart to fill and live NASA data.</em></li>
      </ul>
    </div>
    <footer className="intro-footer reveal" style={{ animationDelay: "1.3s" }}><span>Inspired by Interstellar. Driven by curiosity.</span><span className="footer-center">Fictional destinations. Real ideas.</span><span className="headphone-note"><Icon name="headphones" size={15} />Headphones recommended</span></footer>
  </main>;
});