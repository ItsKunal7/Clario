from transformers import pipeline
import requests

# Lazy loading
_classifier = None

def get_classifier():
    global _classifier
    if _classifier is None:
        _classifier = pipeline("sentiment-analysis", model="roberta-base")
    return _classifier

def check_bias(text: str):
    """
    Analyze the text for bias using sentiment analysis.
    Returns a dictionary with a bias score.
    """
    classifier = get_classifier()
    sentiment = classifier(text)[0]
    score = sentiment["score"]
    bias = "factual" if sentiment["label"] == "POSITIVE" else "biased"
    return {"bias_score": f"{int(score*100)}% {bias}"}

def check_updates(url: str):
    """
    Get the 'Last-Modified' header of the URL to check for updates.
    """
    try:
        response = requests.get(url, timeout=5)
        last_modified = response.headers.get("Last-Modified", "No updates")
        return {"last_updated": last_modified}
    except:
        return {"last_updated": "Invalid URL"}