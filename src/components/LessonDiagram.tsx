// Science illustrations for the field guide. Each one is a pre-drawn WebP; the moving parts
// (the two clock hands and the 4D cube) are separate transparent layers animated with CSS.
import type { CSSProperties } from "react";
import type { Lesson } from "../game/learning";
import thrust from "../assets/diagrams/thrust.webp";
import orbit from "../assets/diagrams/orbit.webp";
import hole from "../assets/diagrams/hole.webp";
import light from "../assets/diagrams/light.webp";
import clock from "../assets/diagrams/clock.webp";
import clockHandDeep from "../assets/diagrams/clock-hand-0.webp";
import clockHandFar from "../assets/diagrams/clock-hand-1.webp";
import world from "../assets/diagrams/world.webp";
import cube from "../assets/diagrams/cube.webp";
import cubeShape from "../assets/diagrams/cube-shape.webp";

const BASE: Record<Lesson["diagram"], string> = { thrust, orbit, hole, light, clock, world, cube };

export function LessonDiagram({ type, clockRatio = 2.4 }: { type: Lesson["diagram"]; clockRatio?: number }) {
  return (
    <div className="lesson-diagram" role="img" aria-label={`${type} science illustration`}>
      <div className="lesson-diagram-frame">
        <img src={BASE[type]} alt="" width={600} height={200} decoding="async" />
        {type === "clock" && <>
          <img className="clock-hand" src={clockHandDeep} alt="" width={600} height={200} style={{ transformOrigin: "32.5% 45.5%" } as CSSProperties} />
          <img className="clock-hand fast" src={clockHandFar} alt="" width={600} height={200} style={{ transformOrigin: "67.5% 45.5%", animationDuration: `${12 / clockRatio}s` } as CSSProperties} />
        </>}
        {type === "cube" && <img className="diagram-cube" src={cubeShape} alt="" width={600} height={200} />}
      </div>
    </div>
  );
}
