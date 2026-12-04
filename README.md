# KAIII — A Love Letter in Every Chapter

A storytelling platform for the writer Kaiii, built on Node.js + Express.
The story's 12 chapters live in `data/chapters.json` and are served live
through a small API — nothing is baked into the HTML, so the site is no
longer static.

## Project structure

```
kaiii/
├── server.js            Express server (static files + /api/chapters)
├── package.json
├── data/
│   └── chapters.json    The story content (safe to edit — no rebuild needed)
└── public/
    ├── index.html        The single-page app shell
    ├── css/style.css      Vintage glassmorphism design + the blooming flower animation
    └── js/app.js          Routing, chapter rendering, fetches /api/chapters
```

## Run it

```bash
npm install
npm start
```

Then open **http://localhost:3000**

## How it's dynamic now

- `GET /api/chapters` — returns the full story as JSON, read from disk on every request.
- `GET /api/chapters/:n` — returns a single chapter by number.
- The homepage's lily animation (opening bud → full bloom, on a loop) is pure CSS, driven by `public/css/style.css` — no JavaScript needed for it to move.

## Deploying

This runs anywhere Node is supported (Render, Railway, Fly.io, a VPS, etc.).
Vercel can host it too as a Node serverless function, but a platform built
for long-running Node servers (Render/Railway) is the simpler fit here.
