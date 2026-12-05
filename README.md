# Project Signal · Motion Lab

A standalone ~25-second React motion-design piece, *When data learns to speak*:
agent activity → evidence → COPs → independent verification → governance response → memory.

Built with React, Vite, SVG and Motion for React. No images, video, audio or external APIs.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5188
```

## Publish changes

Push to `main`. The GitHub Actions workflow in `.github/workflows/deploy.yml`
builds the app and deploys it to GitHub Pages.

## Structure

- `src/SignalStoryAnimation/config.js` — all timing, geometry and captions
- `src/SignalStoryAnimation/Scene.jsx` — the choreography (pure function of time)
- `src/SignalStoryAnimation/SignalStoryAnimation.jsx` — player: clock, controls, captions, reduced motion
