# SKYCRED · Weather

> Check the sky’s credit score before you step out.

SKYCRED is a single-page, CRED-styled weather lookup. Type a city — or tap one of ten popular cities — and get current conditions on a dark, premium “credit card” with a plain-language weather mood, plus the raw API response for anyone who wants to look under the hood.

**Live app:** https://skycred-weather-six.vercel.app  
**Repo:** https://github.com/auroraborealis0521-web/weather-app

---

## What it does

- **One-tap weather** — search any city worldwide or pick from Mumbai, Delhi, Bengaluru, Hyderabad, Chennai, Kolkata, Pune, Ahmedabad, New York and London.
- **A credit-card style current-conditions card** — city, region/country, local time in the city’s own timezone, rounded temperature and feels-like, condition icon/text, humidity, wind and UV index.
- **Weather mood pill** — a client-side `getMood(tempC, humidity, windKph)` verdict that turns the numbers into something human.
- **Developer view** — switch between pretty-printed and minified JSON with one-click copy.
- **Mumbai by default** — the page opens with Mumbai’s card already loading, no taps required.

## Weather mood rules

Rules are checked top to bottom in `app.js`; the first match wins. Temperature is unrounded when matching, while the card shows the rounded value.

| # | Rule | Mood | Advice |
|---|------|------|--------|
| 1 | `temp >= 36°C` | 🔥 Scorching Mode | Blazing hot — hydrate and stay indoors. |
| 2 | `temp <= 8°C` | 🥶 Freeze Frame | Bone-chilling cold — bundle up tight. |
| 3 | `20–28°C`, humidity `< 60%`, wind `< 15 kph` | 😎 Blissful & Breezy | Textbook perfect weather — go outside. |
| 4 | `humidity >= 80%` | 💦 Sticky Situation | Heavy, humid air — expect some sweat. |
| 5 | `wind >= 30 kph` | 🌪️ Wild & Windy | Strong gusts — hold onto your hat. |
| 6 | `temp > 28°C` | ☀️ Warm & Sunny | Pleasant warmth, light layers work. |
| 7 | `temp < 20°C` | 🧥 Cool & Crisp | A light jacket will serve you well. |
| 8 | anything else | 🙂 Mild Mood | Nothing extreme — a balanced day ahead. |

## How it works

- **No framework, no build step, no backend, no storage.** Plain HTML, CSS and JavaScript served as static files.
- **Weather data:** browser-side `GET https://api.weatherapi.com/v1/current.json?key=…&q=<city>` via `fetch()`. The city query is trimmed and URL-encoded; `aqi` and `lang` are not sent. Requests use `cache: 'no-store'`.
- **API key:** WeatherAPI.com keys are visible to the browser in this architecture, so the key lives in the `SKYCRED_CONFIG` inline script in `index.html`. Use your own free WeatherAPI.com key for a fork. Vercel project credentials and local secrets are kept in a gitignored `.env` (see `.env.example` for variable names).
- **States:** loading (gold spinner + city name), success, API error (WeatherAPI’s own message, e.g. “No matching location found.”), and network error. Starting a new request hides the previous card and JSON.
- **Accessibility:** semantic landmarks, visible focus styles, ARIA tabs with arrow-key navigation, `aria-pressed` chips, live status messages, reduced-motion support and responsive layouts down to 320 px.

## Project structure

```text
.
├── index.html       # Markup, inline client config, card + developer panel skeletons
├── styles.css       # Complete CRED-inspired dark / gold / violet design system
├── app.js           # Search, fetch states, getMood(), rendering, JSON tabs and copy
├── favicon.svg      # Gradient cloud favicon
├── vercel.json      # Static Vercel config + security headers (CSP, HSTS, etc.)
├── .env.example     # Names of local credentials (no real secrets)
├── .gitignore
└── .vercelignore
```

## Run locally

No install or build required. Serve the folder with any static server, for example:

```bash
npx serve .
# or
python -m http.server 8080
```

Then open `http://localhost:3000` (or `http://localhost:8080`). Opening `index.html` directly usually works too, but clipboard copy is most reliable on `localhost` or HTTPS.

## Deploying

The repo is a static Vercel project. Import `auroraborealis0521-web/weather-app` into Vercel (or run `vercel deploy --prod` from the project root) — no framework preset, build command or output directory is needed. `.vercelignore` excludes `.env`, tooling and screenshots from uploads.

## Attribution

Powered by [WeatherAPI.com](https://www.weatherapi.com/). Not a real credit score, just vibes.
