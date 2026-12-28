"""Re-runs the study from the CSVs in this folder and writes web/data.json.

    pip install -r requirements.txt
    python sentiment_analysis.py
"""
import json
import re
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.feature_extraction.text import CountVectorizer, TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_val_predict
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score
from sklearn.pipeline import make_pipeline
from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

ROOT = Path(__file__).parent
KEY = ["Song_title", "artist_name"]
vader = SentimentIntensityAnalyzer()
# The lyrics search sometimes matched a book chapter or script instead of a song (up to 534,000 characters).
MAX_LYRIC_CHARS = 8000


def read(name):
    return pd.read_csv(ROOT / name, encoding="utf-8", encoding_errors="replace")


def lyric_lines(raw):
    """Drop the Genius page header and [Chorus] markers, keep every word (negations included)."""
    text = re.sub(r"^.*?Lyrics(?=\S|\s)", "", raw, count=1, flags=re.S) if "Contributor" in raw[:80] else raw
    text = re.sub(r"\[[^\]]*\]", "", text)
    text = re.sub(r"\d*\s*Embed\s*$", "", text)
    return [line.strip() for line in text.split("\n") if line.strip()]


def label(score):
    return "positive" if score >= 0.05 else "negative" if score <= -0.05 else "neutral"


def main():
    songs = read("processed_data.csv").drop_duplicates(KEY).reset_index(drop=True)
    rows_in_file = len(read("processed_data.csv"))
    lyrics = read("Spotify_song_with_lyrics.csv").drop_duplicates(KEY)
    songs = songs.merge(lyrics, on=KEY, how="left")
    wrong_match = songs["Lyrics"].str.len() > MAX_LYRIC_CHARS
    songs = songs[~wrong_match].reset_index(drop=True)

    # Line-by-line mean: VADER's compound score saturates near +/-1 on whole songs.
    arcs = []
    for row in songs.itertuples():
        lines = lyric_lines(row.Lyrics) if isinstance(row.Lyrics, str) else [row.processed_lyrics]
        arcs.append([vader.polarity_scores(l)["compound"] for l in lines or [""]])
    songs["score"] = [float(np.mean(a)) for a in arcs]
    songs["arc"] = [[int(round(v * 100)) for v in a] for a in arcs]
    songs["playlist"] = songs["Playlist_name"]
    songs["label"] = songs["score"].map(label)

    # What the original pipeline did: stop words (including "not" and "no") removed, then one score per song.
    songs["original_label"] = songs["processed_lyrics"].map(lambda t: label(vader.polarity_scores(t)["compound"]))

    songs["decade"] = (songs["Release_year"] // 10) * 10
    rng = np.random.default_rng(42)
    decades = []
    for decade, g in songs.groupby("decade"):
        boot = [rng.choice(g["score"], len(g)).mean() for _ in range(2000)]
        decades.append({
            "decade": int(decade), "songs": len(g), "mean": round(float(g["score"].mean()), 4),
            "low": round(float(np.percentile(boot, 2.5)), 4), "high": round(float(np.percentile(boot, 97.5)), 4),
            "positive": int((g.label == "positive").sum()), "neutral": int((g.label == "neutral").sum()),
            "negative": int((g.label == "negative").sum()),
        })

    # Models learn to reproduce the VADER label; this is agreement with VADER, not human-judged accuracy.
    data = songs[songs.label != "neutral"]
    X, y = data["processed_lyrics"], data["label"]
    cv = StratifiedKFold(5, shuffle=True, random_state=42)
    models = []
    for name, vec in [("Bag of words (1-4 grams)", CountVectorizer(ngram_range=(1, 4), binary=True)),
                      ("TF-IDF (1-4 grams)", TfidfVectorizer(ngram_range=(1, 4))),
                      ("Bigrams only", CountVectorizer(ngram_range=(2, 2), binary=True))]:
        pred = cross_val_predict(make_pipeline(vec, LogisticRegression(max_iter=2000, class_weight="balanced")), X, y, cv=cv)
        models.append({"name": name, "accuracy": float(accuracy_score(y, pred)),
                       "macro_f1": float(f1_score(y, pred, average="macro")),
                       "confusion": confusion_matrix(y, pred, labels=["negative", "positive"]).tolist()})

    out = {
        "rows_in_file": rows_in_file, "songs": len(songs), "wrong_matches": int(wrong_match.sum()),
        "labels": songs.label.value_counts().to_dict(),
        "changed_by_stopword_removal": int((songs.label != songs.original_label).sum()),
        "baseline": float((y == y.mode()[0]).mean()), "model_rows": len(data),
        "decades": decades, "models": models,
        "tracks": [[r.Song_title, r.artist_name, int(r.Release_year), round(r.score, 3), r.arc, r.playlist] for r in songs.itertuples()],
    }
    (ROOT / "web").mkdir(exist_ok=True)
    (ROOT / "web" / "data.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for key in ("rows_in_file", "songs", "wrong_matches", "labels", "changed_by_stopword_removal", "baseline", "model_rows"):
        print(key, out[key])
    for d in decades:
        print(d["decade"], d["songs"], d["mean"], d["low"], d["high"])
    for m in models:
        print(m["name"], round(m["accuracy"], 3), round(m["macro_f1"], 3))


if __name__ == "__main__":
    main()
