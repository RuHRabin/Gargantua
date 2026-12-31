# Gargantua: A Gravity Odyssey

A browser game inspired by Interstellar. Fly a small ship around a black hole, collect data, and get back to the Endurance before Earth runs out of time. Built with Three.js, React, and Vite.

**[Play Gargantua in your browser](https://ruhrbin.site/Gargantua/)** · [Case study](https://ruhrbin.site/projects/gargantua)

![Gargantua title screen: the black hole Gargantua with a glowing, lensed accretion disk under the game's title](.github/preview.webp)

The black hole is lensed per pixel. Each frame the game solves the Schwarzschild light-path equation once for the camera's distance (`src/game/geodesics.ts`), and the shader looks up where every pixel's ray meets the accretion disk, including the Doppler and gravitational shift of its light. Music and sound effects are synthesised with the Web Audio API: they are rendered into short buffers before launch, so playback stays clean on phones.

The campaign has 15 chapters, each with objectives and up to three stars. It also pulls in real data: NASA's Astronomy Picture of the Day and today's near-Earth asteroids.

![Gargantua in flight on level 1 of 15, with ship systems on the left, a gravitational clock ratio of 1.02 and the black hole in the centre](.github/flight.webp)

## Controls

| Input | Action |
| --- | --- |
| Mouse | Steer |
| W / Space / Click | Thrust |
| Shift | Boost |
| S | Retro burn |
| A / D | Roll |
| Esc | Pause |

On touch devices, hold the on-screen thrust button.

## Run locally

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
npm run preview
```

## Art pipeline

The spacecraft and debris are modelled by a Blender script, and the sky and planet maps are baked by a Python one. Both write into `src/assets/world`, which is committed, so you only need these to change the art:

```bash
pip install bpy numpy scipy pillow
python tools/build_models.py src/assets/world/models.bin preview.png
python tools/bake_maps.py <folder of source maps> src/assets/world
```

## Deploy

Pushing to `main` builds the site and publishes it to GitHub Pages through `.github/workflows/deploy.yml`. In the repository, open Settings > Pages and set Source to **GitHub Actions**.

## 🤝 Contributors
* **Claude** (AI Assistant by Anthropic) - Code generation & optimization.


## Author

Made by **Rakib Ul Hasan Rabin** ([ruhrbin.site](https://ruhrbin.site), [GitHub](https://github.com/RuHRabin), [X](https://x.com/RuHRabin)).

## Credits

- Milky Way and planet maps adapted from [Solar System Scope](https://www.solarsystemscope.com/textures/) textures, licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Montserrat and Space Mono are bundled under the SIL Open Font License (`src/assets/fonts/LICENSE.txt`).

## Disclaimer

Fan project. Not affiliated with or endorsed by the makers of Interstellar.
