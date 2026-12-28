# Analyzing Sentimental Change Across Music Eras

Do song lyrics from different decades read differently? Songs were collected from Spotify playlists, lyrics from Genius, and scored with the VADER sentiment lexicon.

## Run

```bash
pip install -r requirements.txt
python sentiment_analysis.py        # rebuilds web/data.json from the CSVs
python -m http.server -d web 8000   # web app: library, song pages, era comparison, lyric analyser
```

## Method

1. Remove duplicate title and artist pairs.
2. Drop matched "lyrics" longer than 8,000 characters (book chapters and scripts returned by the lyrics search): 28 songs.
3. Score every lyric line with VADER; a song's score is the mean over its lines.
4. Group by release decade with 95% bootstrap intervals.

## Results (569 songs)

* 53% lean positive, 16% negative, 31% neutral.
* The 1980s score highest (+0.13). Other decades with enough songs sit between +0.05 and +0.07.
* 196 songs get a different label than under the original method (stop words, including "not", removed; one score per whole song).
* Logistic regression reproducing the VADER label: TF-IDF agrees 81.1% of the time against a 77.2% majority baseline. Bag of words and bigrams do no better than the baseline.

These are lexicon scores, not human judgements, and the sample is from playlists, mostly recent songs.

## Files

| File | Content |
|---|---|
| `Music scraping(Selenium+API)-checkpoint.ipynb` | Collection (needs the keys in `.env.example`) |
| `Data Processing-checkpoint.ipynb` | Merging and cleaning |
| `Sentimental_labellingsh-checkpoint.ipynb` | Original labelling and models, kept for reference |
| `sentiment_analysis.py` | Corrected analysis |
| `web/` | Static web app (landing page and workspace), no build step |

Authors: Hamza Khan and Shahzeb Faisal.
