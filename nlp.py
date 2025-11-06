from transformers import pipeline
from langdetect import detect
import spacy

# Spacy NLP
_nlp = None
def get_nlp():
    global _nlp
    if _nlp is None:
        _nlp = spacy.load("en_core_web_sm")
    return _nlp

# Lazy load summarizers
_summarizer = None
def get_summarizer():
    global _summarizer
    if _summarizer is None:
        _summarizer = pipeline("summarization", model="facebook/bart-large-cnn")
    return _summarizer

_summarizer_multi = None
def get_summarizer_multi():
    global _summarizer_multi
    if _summarizer_multi is None:
        _summarizer_multi = pipeline("summarization", model="facebook/mbart-large-50")
    return _summarizer_multi

# Functions 

def summarize_text(text: str, length="medium", method="abstractive"):
    if method == "abstractive":
        summarizer = get_summarizer()
        max_len = {"short": 50, "medium": 100, "full": 200}[length]
        summary = summarizer(text, max_length=max_len, min_length=max_len//2)[0]["summary_text"]
    else:
        nlp = get_nlp()
        doc = nlp(text)
        sentences = [sent.text for sent in doc.sents][:3]  # top 3 sentences
        summary = " ".join(sentences)
    return summary

def summarize_multi(text: str, target_lang="en"):
    summarizer_multi = get_summarizer_multi()
    lang = detect(text)
    summary = summarizer_multi(
        text,
        max_length=100,
        min_length=50,
        forced_bos_token_id=summarizer_multi.tokenizer.lang_code_to_id.get(target_lang, None)
    )[0]["summary_text"]
    return summary

def extract_entities(text: str):
    nlp = get_nlp()
    doc = nlp(text)
    entities = [(ent.text, ent.label_) for ent in doc.ents]
    return entities