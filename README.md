# Gargantua: A Gravity Odyssey

A browser game inspired by Interstellar. Fly a small ship around a black hole, collect data, and get back to the Endurance before Earth runs out of time. Built with Three.js, React, and Vite.

**[Play Gargantua in your browser](https://ruhrbin.site/Gargantua/)** · [Case study](https://ruhrbin.site/projects/gargantua)

![Gargantua title screen: the black hole Gargantua with a glowing, lensed accretion disk under the game's title](.github/preview.webp)

The black hole is rendered in a fragment shader that ray-marches light paths through Schwarzschild-style curvature, so the lensing around the accretion disk is computed per pixel. Music and sound effects are generated live with the Web Audio API.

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

## Deploy

Pushing to `main` builds the site and publishes it to GitHub Pages through `.github/workflows/deploy.yml`. In the repository, open Settings > Pages and set Source to **GitHub Actions**.

## 🤝 Contributors
* **Claude** (AI Assistant by Anthropic) - Code generation & optimization.


## Author

Made by **Rakib Ul Hasan Rabin** ([ruhrbin.site](https://ruhrbin.site), [@RuHRabin](https://x.com/RuHRabin)). Want interactive 3D like this for your own site? See the [services](https://ruhrbin.site/#services).

## Disclaimer

Fan project. Not affiliated with or endorsed by the makers of Interstellar.
