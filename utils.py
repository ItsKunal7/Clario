import requests
from bs4 import BeautifulSoup
from transformers import pipeline, AutoTokenizer, AutoModelForSeq2SeqLM
import spacy
from textblob import TextBlob
from datetime import datetime
import hashlib
import json
from typing import Dict, List, Optional
from urllib.parse import quote, urlparse
import re

# LAZY LOADING 
nlp = None
_summarizer = None
_summarizer_multi = None
_classifier = None
_entity_graph = {}  # In-memory semantic 

def get_nlp():
    global nlp
    if nlp is None:
        try:
            nlp = spacy.load("en_core_web_sm")
        except:
            # Offline fallback
            print("Warning: SpaCy model not found. Using basic NLP.")
            nlp = None
    return nlp

def get_summarizer():
    global _summarizer
    if _summarizer is None:
        try:
            _summarizer = pipeline("summarization", model="facebook/bart-large-cnn", device=-1)
        except Exception as e:
            print(f"Warning: BART model loading failed: {e}. Using offline fallback.")
            _summarizer = "offline"
    return _summarizer

def get_summarizer_multi():
    global _summarizer_multi
    if _summarizer_multi is None:
        try:
            # Using mt5 for multilingual support (more reliable than mBART)
            from transformers import AutoTokenizer, AutoModelForSeq2SeqLM
            
            tokenizer = AutoTokenizer.from_pretrained("google/mt5-small")
            model = AutoModelForSeq2SeqLM.from_pretrained("google/mt5-small")
            
            _summarizer_multi = pipeline(
                "summarization",
                model=model,
                tokenizer=tokenizer,
                device=-1
            )
            print("✅ MT5 multilingual model loaded successfully")
        except Exception as e:
            print(f"Warning: MT5 model loading failed: {e}")
            # Try simpler translation approach
            try:
                from transformers import MarianMTModel, MarianTokenizer
                _summarizer_multi = "translation"
                print("✅ Fallback to translation mode")
            except:
                _summarizer_multi = "offline"
    return _summarizer_multi

def get_classifier():
    global _classifier
    if _classifier is None:
        try:
            _classifier = pipeline("zero-shot-classification", model="facebook/bart-large-mnli", device=-1)
        except Exception as e:
            print(f"Warning: Classifier loading failed: {e}")
            _classifier = "offline"
    return _classifier

# FETCH TEXT 
def fetch_text_from_url(url: str) -> str:
    """Fetch and extract text content from URL"""
    try:
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
        response = requests.get(url, timeout=10, headers=headers)
        response.raise_for_status()
        soup = BeautifulSoup(response.text, "html.parser")
        
        # Remove script and style elements
        for script in soup(["script", "style", "nav", "footer", "header"]):
            script.decompose()
        
        # Extract text from paragraphs
        paragraphs = soup.find_all("p")
        text = " ".join([p.get_text().strip() for p in paragraphs if p.get_text().strip()])
        
        if not text:
            # Fallback to body text
            text = soup.get_text(separator=" ", strip=True)
        
        return text.strip()
    except Exception as e:
        return f"Error fetching URL: {str(e)}"

# SUMMARIZATION 
def summarize_text(text: str, target_sentences: int = 3) -> dict:
    """
    Abstractive summarization with dynamic length and offline fallback.
    Returns: {summary, highlights}
    """
    text = text.strip()
    if not text:
        return {"summary": "", "highlights": []}

    word_count = len(text.split())
    
    # Too short to summarize
    if word_count < 30:
        return {"summary": text, "highlights": []}

    # Calculate summary parameters
    approx_sentence_words = 22
    max_words = min(max(40, target_sentences * approx_sentence_words), word_count)
    max_length = max(30, min(300, int(max_words * 1.3)))
    min_length = max(10, int(max_length * 0.33))

    summarizer = get_summarizer()
    
    # Offline fallback
    if summarizer == "offline":
        return _extractive_fallback(text, target_sentences)
    
    try:
        if word_count > 700:
            text = " ".join(text.split()[:700])
        
        out = summarizer(
            text,
            max_length=max_length,
            min_length=min_length,
            do_sample=False,
            truncation=True
        )
        summary = out[0]["summary_text"].strip()
    except Exception as e:
        print(f"Summarization error: {e}. Using fallback.")
        return _extractive_fallback(text, target_sentences)

    # Extract highlights
    highlights = _extract_highlights(text)
    
    return {"summary": summary, "highlights": highlights}

def summarize_extractive(text: str, length: str = "medium") -> dict:
    """
    Extractive summarization - select top N sentences.
    Length: short (2 sentences), medium (3-4), full (5-7)
    """
    text = text.strip()
    if not text:
        return {"summary": "", "highlights": []}
    
    # Length mapping
    length_map = {
        "short": 2,
        "medium": 4,
        "full": 7
    }
    target_sentences = length_map.get(length, 3)
    
    nlp_model = get_nlp()
    if nlp_model is None:
        # Basic sentence splitting fallback
        sentences = text.split('. ')[:target_sentences]
        summary = '. '.join(sentences)
        if not summary.endswith('.'):
            summary += '.'
        return {"summary": summary, "highlights": []}
    
    # Use SpaCy for sentence extraction
    doc = nlp_model(text)
    sentences = [sent.text.strip() for sent in doc.sents]
    
    # Score sentences by position and keyword density
    scored_sentences = []
    for i, sent in enumerate(sentences[:20]): 
        score = 0
        score += (20 - i) / 20
        words = len(sent.split())
        if 10 < words < 30:
            score += 0.5
        scored_sentences.append((sent, score))
    
    # Sort by score and take top N
    scored_sentences.sort(key=lambda x: x[1], reverse=True)
    top_sentences = [s[0] for s in scored_sentences[:target_sentences]]
    
    summary = " ".join(top_sentences)
    highlights = _extract_highlights(text)
    
    return {"summary": summary, "highlights": highlights}

def _extractive_fallback(text: str, target_sentences: int) -> dict:
    """Offline fallback for summarization"""
    sentences = text.split('. ')[:target_sentences]
    summary = '. '.join(sentences)
    if not summary.endswith('.'):
        summary += '.'
    return {"summary": summary, "highlights": []}

def _extract_highlights(text: str) -> List[str]:
    """Extract key highlights (entities and noun chunks)"""
    highlights = []
    nlp_model = get_nlp()
    
    if nlp_model is None:
        return highlights
    
    try:
        doc = nlp_model(text)
        
        # Get named entities
        ents = [ent.text for ent in doc.ents if len(ent.text) > 3][:3]
        
        # Get noun chunks
        noun_chunks = [nc.text for nc in doc.noun_chunks if len(nc.text) > 3][:3]
        
        candidates = ents + noun_chunks
        seen = set()
        
        for c in candidates:
            key = c.lower()
            if key not in seen and len(highlights) < 6:
                seen.add(key)
                highlights.append(c[:120]) 
        
        return highlights[:3]
    except Exception as e:
        print(f"Highlights extraction error: {e}")
        return []

# MULTI-LANGUAGE SUPPORT 
def summarize_multilingual(text: str, target_language: str = "en") -> dict:
    """
    Multilingual summarization using translation + summarization approach.
    First summarizes in English, then translates to target language.
    Supports: en, es, fr, de, zh, ja, ar, hi, pt, ru, etc.
    """
    
    # If target is English, just summarize normally
    if target_language == "en":
        return summarize_extractive(text, length="medium")
    
    # Step 1: Summarize in English first
    english_summary = summarize_text(text, target_sentences=3)
    summary_text = english_summary.get("summary", text[:200])
    
    # Step 2: Translate summary to target language
    try:
        from transformers import MarianMTModel, MarianTokenizer
        
        # Language code mapping for Helsinki-NLP models
        lang_pairs = {
            "es": "en-es",   # English to Spanish
            "fr": "en-fr",   # English to French
            "de": "en-de",   # English to German
            "pt": "en-pt",   # English to Portuguese
            "ru": "en-ru",   # English to Russian
            "zh": "en-zh",   # English to Chinese
            "ja": "en-jap",  # English to Japanese
            "ar": "en-ar",   # English to Arabic
            "hi": "en-hi",   # English to Hindi
        }
        
        lang_pair = lang_pairs.get(target_language, "en-es")
        model_name = f"Helsinki-NLP/opus-mt-{lang_pair}"
        
        print(f"Loading translation model: {model_name}")
        
        tokenizer = MarianTokenizer.from_pretrained(model_name)
        model = MarianMTModel.from_pretrained(model_name)
        
        # Translate the summary
        inputs = tokenizer(summary_text, return_tensors="pt", padding=True, truncation=True, max_length=512)
        translated = model.generate(**inputs)
        translated_text = tokenizer.decode(translated[0], skip_special_tokens=True)
        
        print(f"✅ Translated to {target_language}: {translated_text[:100]}...")
        
        return {
            "summary": translated_text,
            "highlights": english_summary.get("highlights", []),
            "language": target_language,
            "original_summary": summary_text
        }
        
    except Exception as e:
        print(f"Translation error: {e}")
        # Fallback: return English summary with language indicator
        return {
            "summary": f"[Translation to {target_language} unavailable] {summary_text}",
            "highlights": english_summary.get("highlights", []),
            "language": "en",
            "error": str(e)
        }

# BIAS & FACT CHECKING 
def check_bias_factual(text: str) -> dict:
    """
    Enhanced bias and fact checking with percentage scores.
    Returns factual_percentage and biased_percentage.
    """
    classifier = get_classifier()
    
    # Keyword-based bias indicators
    bias_keywords = [
        "always", "never", "obviously", "clearly", "undeniable",
        "everyone knows", "it's obvious", "without a doubt",
        "absolutely", "definitely", "certainly", "no question"
    ]
    
    emotional_words = [
        "terrible", "horrible", "amazing", "incredible", "shocking",
        "outrageous", "disgusting", "wonderful", "perfect", "awful"
    ]
    
    lower_text = text.lower()
    
    # Count indicators
    bias_count = sum(lower_text.count(word) for word in bias_keywords)
    emotional_count = sum(lower_text.count(word) for word in emotional_words)
    
    word_count = len(text.split())
    
    # Bias score 
    bias_score = min(100, (bias_count * 15 + emotional_count * 10))
    
    # Classifier 
    if classifier != "offline":
        try:
            result = classifier(
                text[:500], 
                candidate_labels=["factual", "biased", "neutral"]
            )
            
            labels = result['labels']
            scores = result['scores']
            
            factual_idx = labels.index("factual") if "factual" in labels else 0
            factual_score = int(scores[factual_idx] * 100)
            bias_score = 100 - factual_score
        except Exception as e:
            print(f"Classifier error: {e}")
    
    factual_percentage = max(0, 100 - bias_score)
    
    # Analysis text
    if factual_percentage >= 70:
        analysis = "High factual content with minimal bias."
    elif factual_percentage >= 50:
        analysis = "Moderate factual content with some bias detected."
    else:
        analysis = "High bias detected. Multiple opinion-based statements found."
    
    return {
        "factual_percentage": factual_percentage,
        "biased_percentage": bias_score,
        "analysis": analysis,
        "bias_indicators": bias_count + emotional_count
    }

# ENTITY EXTRACTION & GRAPH
def extract_entities(text: str) -> List[List[str]]:
    """Extract named entities using SpaCy"""
    nlp_model = get_nlp()
    if nlp_model is None:
        return []
    
    doc = nlp_model(text)
    return [[ent.text, ent.label_] for ent in doc.ents]

def store_entity_graph(entities: List[List[str]], context: str) -> str:
    """
    Store entities in semantic network graph for cross-referencing.
    Returns graph_id for retrieval.
    """
    global _entity_graph
    
    graph_id = hashlib.md5(context.encode()).hexdigest()[:8]
    
    for entity, label in entities:
        entity_key = entity.lower()
        if entity_key not in _entity_graph:
            _entity_graph[entity_key] = {
                "name": entity,
                "type": label,
                "contexts": [],
                "related": set()
            }
        
        _entity_graph[entity_key]["contexts"].append({
            "id": graph_id,
            "snippet": context
        })
        
        # Link related entities
        for other_entity, other_label in entities:
            if other_entity != entity:
                _entity_graph[entity_key]["related"].add(other_entity.lower())
    
    return graph_id

def get_entity_connections(entity_name: str) -> dict:
    """Get cross-referenced connections for an entity"""
    global _entity_graph
    
    entity_key = entity_name.lower()
    if entity_key not in _entity_graph:
        return {"found": False, "message": "Entity not found in graph"}
    
    entity_data = _entity_graph[entity_key]
    
    return {
        "found": True,
        "name": entity_data["name"],
        "type": entity_data["type"],
        "contexts": entity_data["contexts"][:5],  # Limit to 5
        "related_entities": list(entity_data["related"])[:10]
    }

# CITATION GENERATION 
def generate_citation(url: str, style: str = "APA", author: str = None, 
                     title: str = None, date: str = None) -> str:
    """
    Auto-generate citations in APA, MLA, or Chicago format.
    Extracts metadata from URL if not provided.
    """
    # Extract metadata if not provided
    if not (author and title and date):
        metadata = _extract_metadata(url)
        author = author or metadata.get("author", "Unknown Author")
        title = title or metadata.get("title", "Untitled")
        date = date or metadata.get("date", datetime.now().strftime("%Y-%m-%d"))
    
    # Parse date
    try:
        date_obj = datetime.strptime(date, "%Y-%m-%d")
        year = date_obj.year
        month = date_obj.strftime("%B")
        day = date_obj.day
    except:
        year = datetime.now().year
        month = datetime.now().strftime("%B")
        day = datetime.now().day
    
    # Get domain
    domain = urlparse(url).netloc
    
    # Format citation based 
    if style == "APA":
        return f"{author}. ({year}). {title}. {domain}. Retrieved from {url}"
    
    elif style == "MLA":
        return f'{author}. "{title}." {domain}, {day} {month}. {year}, {url}.'
    
    elif style == "Chicago":
        return f'{author}. "{title}." {domain}. {month} {day}, {year}. {url}.'
    
    else:
        return f"{author} ({year}). {title}. URL: {url}"

def _extract_metadata(url: str) -> dict:
    """Extract metadata (author, title, date) from URL"""
    try:
        response = requests.get(url, timeout=5)
        soup = BeautifulSoup(response.text, "html.parser")
        
        # Extract title
        title = None
        if soup.find("meta", property="og:title"):
            title = soup.find("meta", property="og:title")["content"]
        elif soup.find("title"):
            title = soup.find("title").text.strip()
        
        # Extract author
        author = None
        if soup.find("meta", attrs={"name": "author"}):
            author = soup.find("meta", attrs={"name": "author"})["content"]
        
        # Extract date
        date = None
        if soup.find("meta", property="article:published_time"):
            date = soup.find("meta", property="article:published_time")["content"][:10]
        
        return {
            "title": title or "Untitled",
            "author": author or "Unknown Author",
            "date": date or datetime.now().strftime("%Y-%m-%d")
        }
    except Exception as e:
        print(f"Metadata extraction error: {e}")
        return {
            "title": "Untitled",
            "author": "Unknown Author",
            "date": datetime.now().strftime("%Y-%m-%d")
        }

# UPDATE DETECTION 
def check_article_updates(url: str) -> dict:
    """
    Check if article has been updated since publication.
    Uses Last-Modified header and metadata.
    """
    try:
        response = requests.head(url, timeout=5, allow_redirects=True)
        last_modified = response.headers.get("Last-Modified")
        
        # Get metadata
        metadata = _extract_metadata(url)
        published_date = metadata.get("date")
        
        result = {
            "url": url,
            "last_modified": last_modified or "Not available",
            "published_date": published_date,
            "has_updates": False,
            "message": "No update information available"
        }
        
        if last_modified and published_date:
            try:
                modified_dt = datetime.strptime(last_modified, "%a, %d %b %Y %H:%M:%S %Z")
                published_dt = datetime.strptime(published_date, "%Y-%m-%d")
                
                if modified_dt.date() > published_dt.date():
                    result["has_updates"] = True
                    result["message"] = f"Article updated on {modified_dt.date()}"
                else:
                    result["message"] = "No updates detected"
            except Exception as e:
                print(f"Date parsing error: {e}")
        
        return result
    except Exception as e:
        return {
            "url": url,
            "error": str(e),
            "message": "Unable to check for updates"
        }

# SHARE FUNCTIONALITY 
def create_shareable_summary(summary: str, platform: str, recipient: str = None) -> dict:
    """
    Create shareable links/formats for different platforms.
    """
    encoded_summary = quote(summary)
    
    if platform == "clipboard":
        return {
            "platform": "clipboard",
            "content": summary,
            "instructions": "Copy this text to clipboard"
        }
    
    elif platform == "whatsapp":
        # WhatsApp deep link
        phone = recipient or ""
        whatsapp_url = f"https://wa.me/{phone}?text={encoded_summary}"
        return {
            "platform": "whatsapp",
            "url": whatsapp_url,
            "instructions": "Click to share via WhatsApp"
        }
    
    elif platform == "email":
        # mailto link
        subject = "Article Summary"
        mailto_url = f"mailto:{recipient}?subject={quote(subject)}&body={encoded_summary}"
        return {
            "platform": "email",
            "url": mailto_url,
            "instructions": "Click to open email client"
        }
    
    elif platform == "twitter":
        # Twitter share link
        tweet = summary[:250] + "..." if len(summary) > 250 else summary
        twitter_url = f"https://twitter.com/intent/tweet?text={quote(tweet)}"
        return {
            "platform": "twitter",
            "url": twitter_url,
            "instructions": "Click to share on Twitter"
        }
    
    elif platform == "facebook":
        # Facebook share link
        facebook_url = f"https://www.facebook.com/sharer/sharer.php?quote={encoded_summary}"
        return {
            "platform": "facebook",
            "url": facebook_url,
            "instructions": "Click to share on Facebook"
        }
    
    else:
        return {
            "platform": "unknown",
            "content": summary,
            "error": "Platform not supported"
        }

# SENTIMENT ANALYSIS 
def detect_sentiment(text: str) -> dict:
    """Sentiment analysis using TextBlob"""
    blob = TextBlob(text)
    polarity = blob.sentiment.polarity
    sentiment = "POSITIVE" if polarity > 0 else "NEGATIVE" if polarity < 0 else "NEUTRAL"
    return {
        "sentiment": sentiment,
        "score": round(abs(polarity), 6),
        "polarity": round(polarity, 6)
    }