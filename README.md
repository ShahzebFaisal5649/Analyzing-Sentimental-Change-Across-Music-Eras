# Liner Notes: sentimental change across music eras

Do song lyrics from different decades read differently? Songs were collected from Spotify playlists, lyrics from Genius, and every lyric line was scored with the VADER sentiment lexicon. The results are a static web app.

Live: https://liner-notes-music.vercel.app · Documentation: [PDF](docs/LinerNotes-Documentation.pdf)

![Home page](docs/home.jpg)

## Features

| Page | What it does |
|---|---|
| Home | A playing record deck that raises one pin per song on request (distance from the centre is the decade, height the strength), a guided tour, and one sleeve per decade |
| Library, Artists | Search, filter by playlist, decade and mood, sort, save, export, open a random song |
| Song | Line-by-line arc, verse against chorus, the words that moved it, running average, similar songs |
| Decades | Sleeve per decade, and a head-to-head test (bootstrap intervals, permutation p), optionally within one playlist; the ranking re-run under six ways of scoring |
| Words | Which sentiment words build the scores, decade by decade |
| Playlists | Which decades each playlist supplies, and scores per playlist |
| Compare songs | Two songs side by side, with both mood curves |
| Setlists | Order songs to build up, wind down or peak; save on the device, share by link, export CSV |
| Analyser | Score your own words: lines, sections, words that moved the score, repeated lines, rank against the collection, two-draft comparison, CSV and print |
| Data check | Every song left out, and why |

![Decades](docs/decades.jpg)
![Head to head](docs/head-to-head.jpg)

## Results (555 songs)

* 50% lean positive, 18% negative, 32% neutral.
* The 1980s have the highest mean (+0.12, 95% interval +0.08 to +0.17). Other decades sit between +0.04 and +0.06.
* The 1980s stay highest under all six scoring choices (median line, repeated lines counted once, without the word "like", and others). "Like" is the most frequent scoring word, even where it means "similar to".
* **Decade and playlist are tangled.** All 1960s and 1970s songs, and 28 of 29 from the 1980s, come from one playlist (Rock Classics). Within that playlist, 1980s against 1990s gives a permutation p of about 0.10: not a clear difference.
* 195 songs get a different label than under the original method (stop words, including "not", removed; one score per whole song).
* Logistic regression reproducing the VADER label: TF-IDF agrees 78.0% of the time against a 74.0% majority baseline. Bag of words and bigrams do no better than the baseline.

## Corrections in this version

The figures differ from the earlier ones (569 songs, 53% positive) because of two faults:

1. Each lyrics file contained the page's own "You might also like" line, which was scored as a positive lyric.
2. Some songs had been given another title's words or a translation, and instrumental tracks had been given text at all. 42 songs are now left out; see the Data check page.

## Run

```bash
pip install -r requirements.txt
python sentiment_analysis.py        # rebuilds web/data.json from the CSVs
python -m http.server -d web 8000   # then open http://localhost:8000
node --test tests/test.mjs          # scorer parity, figures, statistics
```

`tests/vader_cases.json` is written by `python tests/vader_cases.py`.

No build step, no server code and no CDN: three.js 0.170.0 and the fonts are served from `web/`. Saved songs, setlists and analyses stay in the browser.

## Deploy

`vercel.json` serves `web/` as a static site. No environment variables.

## Files

| File | Content |
|---|---|
| `Music scraping(Selenium+API)-checkpoint.ipynb` | Collection (needs the keys in `.env.example`) |
| `Data Processing-checkpoint.ipynb` | Merging and cleaning |
| `Sentimental_labellingsh-checkpoint.ipynb` | Original labelling and models, kept for reference |
| `sentiment_analysis.py` | Corrected analysis |
| `web/` | The web app; asset sources in `web/assets/SOURCES.md` |

## Lyrics and copyright

Song lyrics belong to their writers and publishers. `Spotify_song_with_lyrics.csv`, `processed_data.csv` and possibly
the notebooks' saved output hold lyric text gathered from Genius for this analysis. No licence to copy or reuse that
text is given or claimed here. The web app publishes scores and word counts only, not the lyrics.

## Limits

A playlist sample, not a chart history. VADER reads English words, so irony, metaphor, slang and other languages are often missed. There are no human labels, so no accuracy against real feeling is claimed. Release years come from Spotify, so a reissue may carry its reissue year. The title check cannot catch a wrong text whose title happens to match. The browser scorer matched the Python package on 2,998 of 3,000 sampled lines.

Authors: Hamza Khan and Shahzeb Faisal.
