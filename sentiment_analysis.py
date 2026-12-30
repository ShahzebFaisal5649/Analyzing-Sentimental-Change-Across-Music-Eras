"""Re-runs the study from the CSVs in this folder and writes web/data.json.

    pip install -r requirements.txt
    python sentiment_analysis.py
"""
import json
import re
import unicodedata
from collections import Counter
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
# Tracks on these playlists have no words, so whatever the search returned belongs to something else.
INSTRUMENTAL = {"Peaceful Piano"}


def read(name):
    return pd.read_csv(ROOT / name, encoding="utf-8", encoding_errors="replace")


SECTION = re.compile(r"^\[\s*(intro|verse|pre-chorus|post-chorus|chorus|bridge|refrain|hook|outro|interlude)", re.I)
# Text the lyrics page adds around the song. "You might also like" sat inside every file and was scored as a positive line.
PAGE_NOISE = re.compile(r"You might also like|See [^\n]{1,80}? Live|Get tickets as low as \$\d+")


def lyric_lines(raw):
    """Return (lines, sections): the lyric lines without page text, and [line number, part name] markers."""
    text = re.sub(r"^.*?Lyrics(?=\S|\s)", "", raw, count=1, flags=re.S) if "Contributor" in raw[:80] else raw
    text = PAGE_NOISE.sub("\n", text)
    text = re.sub(r"\d*\s*Embed\s*$", "", text)
    lines, sections = [], []
    for line in text.split("\n"):
        found = SECTION.match(line.strip())
        if found:
            sections.append([len(lines), found.group(1).lower()])
        line = re.sub(r"\[[^\]]*\]", "", line).strip()
        if line:
            lines.append(line)
    return lines, [s for s in sections if s[0] < len(lines)]


def plain(title):
    title = unicodedata.normalize("NFKD", title.replace("&", "and")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"\(.*?\)|\[.*?\]| - .*$| feat.*$|[^a-z0-9]", "", title)


def match_problem(title, raw):
    """The lyrics page starts with its own title. If that is not this song, the wrong text was fetched."""
    found = re.match(r"^\d+\s*Contributors?(.*?)Lyrics", raw, re.S)
    if not found:
        return None
    header = found.group(1).strip()
    if "translation)" in header.lower():
        return "A translation was fetched, not the original words", header
    wanted, got = plain(title), plain(header)
    whole = plain(header.replace(" - ", " "))  # "Artist - Title" headers
    if not wanted or wanted in whole or (got and (wanted in got or got in wanted)):
        return None
    return "The words belong to a different title", header


# Counted in the scores like any other word, but not printed on a public page.
NOT_LISTED = re.compile(r"fuck|shit|bitch|nigg|\bass\b|asshole|damn|dick|pussy|whore|slut|hoe|cunt|bastard|piss|fag|sex|cum|rape|porn")


def sentiment_words(lines):
    """The twelve sentiment words that weigh most in a song, as [word, times used, lexicon value]."""
    counts = Counter()
    for line in lines:
        for token in line.lower().replace("\u2019", "'").split():
            word = token.strip("!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~\u201c\u201d\u2018\u2026\u2014")
            if word.isalpha() and word in vader.lexicon and not NOT_LISTED.search(word):
                counts[word] += 1
    top = sorted(counts.items(), key=lambda x: -x[1] * abs(vader.lexicon[x[0]]))[:12]
    return [[w, n, vader.lexicon[w]] for w, n in top]


def other_methods(lines):
    """The same song scored two other ways: repeated lines counted once, and without the word "like"."""
    mean = lambda ls: float(np.mean([vader.polarity_scores(l)["compound"] for l in ls])) if ls else 0.0
    once = list(dict.fromkeys(l.lower() for l in lines))
    kept = {l.lower(): l for l in reversed(lines)}
    return [round(mean([kept[k] for k in once]), 3), round(mean([re.sub(r"\blike\b", "", l, flags=re.I) for l in lines]), 3)]


def label(score):
    return "positive" if score >= 0.05 else "negative" if score <= -0.05 else "neutral"


def main():
    songs = read("processed_data.csv").drop_duplicates(KEY).reset_index(drop=True)
    rows_in_file = len(read("processed_data.csv"))
    lyrics = read("Spotify_song_with_lyrics.csv").drop_duplicates(KEY)
    songs = songs.merge(lyrics, on=KEY, how="left")
    wrong_match = songs["Lyrics"].str.len() > MAX_LYRIC_CHARS
    excluded = [[r.Song_title, r.artist_name, int(r.Release_year), r.Playlist_name, "Not lyrics: a book chapter or script", ""]
                for r in songs[wrong_match].itertuples()]
    songs = songs[~wrong_match].reset_index(drop=True)
    problems = [match_problem(r.Song_title, r.Lyrics) if isinstance(r.Lyrics, str) else None for r in songs.itertuples()]
    excluded += [[r.Song_title, r.artist_name, int(r.Release_year), r.Playlist_name, p[0], p[1][:80]]
                 for r, p in zip(songs.itertuples(), problems) if p]
    songs = songs[[p is None for p in problems]].reset_index(drop=True)
    silent = songs["Playlist_name"].isin(INSTRUMENTAL)
    excluded += [[r.Song_title, r.artist_name, int(r.Release_year), r.Playlist_name, "From an instrumental playlist", ""]
                 for r in songs[silent].itertuples()]
    songs = songs[~silent].reset_index(drop=True)

    # Line-by-line mean: VADER's compound score saturates near +/-1 on whole songs.
    arcs, parts, words, others = [], [], [], []
    for row in songs.itertuples():
        lines, sections = lyric_lines(row.Lyrics) if isinstance(row.Lyrics, str) else ([row.processed_lyrics], [])
        arcs.append([vader.polarity_scores(l)["compound"] for l in lines or [""]])
        parts.append(sections)
        words.append(sentiment_words(lines))
        others.append(other_methods(lines or [""]))
    songs["sections"] = parts
    songs["words"] = words
    songs["others"] = others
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
        "rows_in_file": rows_in_file, "songs": len(songs), "wrong_matches": len(excluded), "excluded": excluded,
        "labels": songs.label.value_counts().to_dict(),
        "changed_by_stopword_removal": int((songs.label != songs.original_label).sum()),
        "baseline": float((y == y.mode()[0]).mean()), "model_rows": len(data),
        "decades": decades, "models": models,
        "tracks": [[r.Song_title, r.artist_name, int(r.Release_year), round(r.score, 3), r.arc, r.playlist, r.sections, r.words, r.others] for r in songs.itertuples()],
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
