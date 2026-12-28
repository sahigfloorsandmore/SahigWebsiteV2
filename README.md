# Sahig Design and Construction: new homepage

Homepage design for the new sahig.ca. This is a prototype and is not live yet.

## See it on your computer

Double-clicking `index.html` will not work, because the 3D scene needs a local web server. From this folder, run one of these:

    npx serve .
    python -m http.server 8000

Then open the address it shows, for example http://localhost:8000.

## What is here

| Path | What it holds |
| --- | --- |
| `index.html` | Page text, portfolio, search data |
| `style.css` | Colours, type, layout |
| `app.js` | Finish picker, portfolio filters and viewer, process steps, map |
| `scene.js` | The drawing-to-finished-home 3D animation |
| `portfolio/` | Photos and drawings of projects |
| `photos/`, `img/` | Design illustrations, made with AI, not finished projects |
| `logo/`, `favicon.ico` | Logo files the page uses |
| `brand/` | Full logo set for print, social media and email |
| `vendor/` | Three.js 0.185.0 (MIT licence, included) |

There is no build step.

## Before it goes live

- The estimate form does not send yet.
- The current sahig.ca runs on Next.js, so this design still has to be moved into that code.
- Confirm permission for the project photos and client designs.
- Confirm the postal code.

Photos, logo and text belong to Sahig Floors and More Ltd. or their owners. Please do not reuse them without permission.
