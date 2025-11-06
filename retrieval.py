import requests
from bs4 import BeautifulSoup
from transformers import pipeline
import spacy
from textblob import TextBlob

# Load SpaCy model for entity recognition
nlp = spacy.load("en_core_web_sm")

# Helper Functions 

def fetch_text_from_url(url: str) -> str:
    try:
        res = requests.get(url, timeout=5)
        soup = BeautifulSoup(res.text, "html.parser")
        text = " ".join([p.get_text() for p in soup.find_all("p")])
        return text if text else "No text found on this page."
    except Exception as e:
        return f"Error fetching URL: {str(e)}"

def retrieve_summary_from_urls(urls: list) -> list:
    summarizer = pipeline("summarization")
    results = []
    for url in urls:
        text = fetch_text_from_url(url)
        summary = summarizer(text, max_length=130, min_length=30, do_sample=False)[0]["summary_text"]
        results.append({"url": url, "summary": summary})
    return results

def check_bias_text(text: str) -> str:
    # Placeholder bias check
    # Real implementation can use a model or rule-based system
    return "50% biased"

def extract_entities_from_text(text: str) -> list:
    doc = nlp(text)
    return [[ent.text, ent.label_] for ent in doc.ents]

def fact_check_text(text: str) -> str:
    # Placeholder: implement fact-checking against knowledge base or APIs
    return "No direct contradiction found in known fact databases."

def check_updates_on_url(url: str) -> str:
    # Placeholder: you can integrate with RSS feeds or news APIs
    return "No updates found."

def get_references_for_url(url: str) -> list:
    # Placeholder: return example references
    return [f"{url} - Example Reference 1", f"{url} - Example Reference 2"]

def detect_sentiment_text(text: str) -> tuple:
    blob = TextBlob(text)
    sentiment = "POSITIVE" if blob.sentiment.polarity >= 0 else "NEGATIVE"
    return sentiment, round(blob.sentiment.polarity, 3)

def analyze_trends_from_urls(urls: list) -> list:
    all_text = " ".join([fetch_text_from_url(url) for url in urls])
    words = [word.lower() for word in all_text.split() if word.isalpha()]
    freq = {}
    for word in words:
        freq[word] = freq.get(word, 0) + 1
    top_keywords = sorted(freq.items(), key=lambda x: x[1], reverse=True)[:5]
    return top_keywords