"""Scores a fixed set of lines with the reference vaderSentiment package, for tests/test.mjs.

    python tests/vader_cases.py > tests/vader_cases.json
"""
import json

from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

LINES = [
    "I love you", "I don't love you", "This is not good at all", "Nothing good survived", "The sun is VERY bright today!",
    "I am so happy!!!", "what a terrible, horrible night", "kind of sad but still hopeful", "never so alive", "without doubt the best",
    "No more pain", "you are barely okay", "Why do you hate me??", "The road was long and lonely", "we are not afraid",
    "extremely beautiful", "least favourite song", "she said goodbye", "GREAT day", "love hurts but love heals",
    "I can't stop smiling", "dead and gone", "sort of fun", "la la la", "freedom for everyone",
]
vader = SentimentIntensityAnalyzer()
print(json.dumps([[l, vader.polarity_scores(l)["compound"]] for l in LINES], indent=0))
