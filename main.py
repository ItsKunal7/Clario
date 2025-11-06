from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional, Dict
from enum import Enum
from utils import (
    fetch_text_from_url,
    summarize_text,
    summarize_extractive,
    check_bias_factual,
    extract_entities,
    detect_sentiment,
    generate_citation,
    check_article_updates,
    create_shareable_summary,
    summarize_multilingual,
    store_entity_graph,
    get_entity_connections
)
from database import log_preference, get_user_preferences, init_db
import uvicorn

app = FastAPI(title="Clario API - Enhanced", version="1.0.0")

# Initialize database on startup
@app.on_event("startup")
async def startup_event():
    init_db()

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], 
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ENUMS 
class SummaryLength(str, Enum):
    short = "short"
    medium = "medium"
    full = "full"

class SummaryMethod(str, Enum):
    extractive = "extractive"
    abstractive = "abstractive"

class CitationStyle(str, Enum):
    apa = "APA"
    mla = "MLA"
    chicago = "Chicago"

class SharePlatform(str, Enum):
    clipboard = "clipboard"
    whatsapp = "whatsapp"
    email = "email"
    twitter = "twitter"
    facebook = "facebook"

# SCHEMAS 
class UrlInput(BaseModel):
    url: str
    length: Optional[SummaryLength] = SummaryLength.medium
    method: Optional[SummaryMethod] = SummaryMethod.abstractive
    language: Optional[str] = "en"

class UrlList(BaseModel):
    urls: List[str]
    length: Optional[SummaryLength] = SummaryLength.medium
    method: Optional[SummaryMethod] = SummaryMethod.abstractive

class TextInput(BaseModel):
    text: str
    length: Optional[SummaryLength] = SummaryLength.medium
    method: Optional[SummaryMethod] = SummaryMethod.abstractive

class MultilingualSummaryInput(BaseModel):
    text: str
    target_language: str = "en"  # codes: en, es, fr, de, zh, etc.
    length: Optional[SummaryLength] = SummaryLength.medium

class CitationInput(BaseModel):
    url: str
    style: CitationStyle = CitationStyle.apa
    author: Optional[str] = None
    title: Optional[str] = None
    date: Optional[str] = None

class ShareInput(BaseModel):
    summary: str
    platform: SharePlatform
    recipient: Optional[str] = None  # email address

class ClickInput(BaseModel):
    user_id: str
    action: str
    source_url: str
    reward: Optional[float] = 1.0  # Changed to float for decimal rewards

class PreferenceInput(BaseModel):
    user_id: str
    top_n: Optional[int] = 5

# ENDPOINTS 

@app.get("/")
def root():
    return {
        "message": "Clario API - Enhanced Version",
        "version": "1.0.0",
        "features": [
            "Multi-length summarization",
            "Extractive/Abstractive methods",
            "Multi-language support",
            "Citation generation",
            "Bias & fact checking",
            "User preference learning",
            "Entity extraction & graph",
            "Article update detection",
            "Share functionality"
        ]
    }

# SUMMARIZATION 

@app.post("/summarize_text")
def summarize_text_endpoint(input: TextInput):
    """
    Summarize text with configurable length and method.
    Supports both extractive and abstractive summarization.
    """
    try:
        if input.method == SummaryMethod.extractive:
            result = summarize_extractive(input.text, length=input.length.value)
        else:
            # Map length to target sentences
            length_map = {"short": 2, "medium": 3, "full": 5}
            result = summarize_text(input.text, target_sentences=length_map[input.length.value])
        
        return {"status": "success", "method": input.method.value, **result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/summarize_url")
def summarize_url_endpoint(input: UrlInput):
    """
    Fetch and summarize content from a URL with language support.
    """
    try:
        text = fetch_text_from_url(input.url)
        if text.startswith("Error"):
            raise HTTPException(status_code=400, detail=text)
        
        # Multi-language support
        if input.language != "en":
            result = summarize_multilingual(text, target_language=input.language)
            return {
                "status": "success",
                "url": input.url,
                "language": input.language,
                **result
            }
        
        # Standard summarization
        if input.method == SummaryMethod.extractive:
            result = summarize_extractive(text, length=input.length.value)
        else:
            length_map = {"short": 2, "medium": 3, "full": 5}
            result = summarize_text(text, target_sentences=length_map[input.length.value])
        
        return {
            "status": "success",
            "url": input.url,
            "method": input.method.value,
            **result
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/summarize_urls")
def summarize_urls(input: UrlList):
    """
    Summarize multiple URLs with preference learning support.
    """
    results = []
    for url in input.urls:
        try:
            text = fetch_text_from_url(url)
            if input.method == SummaryMethod.extractive:
                res = summarize_extractive(text, length=input.length.value)
            else:
                length_map = {"short": 2, "medium": 3, "full": 5}
                res = summarize_text(text, target_sentences=length_map[input.length.value])
            results.append({"url": url, "status": "success", **res})
        except Exception as e:
            results.append({"url": url, "status": "error", "error": str(e)})
    
    return {"status": "success", "summaries": results}

@app.post("/summarize_multilingual")
def summarize_multilingual_endpoint(input: MultilingualSummaryInput):
    """
    Summarize text in multiple languages using mBERT/XLM-R models.
    Supports: en, es, fr, de, zh, ja, ar, hi, pt, ru, and more.
    """
    try:
        result = summarize_multilingual(
            input.text,
            target_language=input.target_language
        )
        return {
            "status": "success",
            "target_language": input.target_language,
            **result
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# BIAS & FACT CHECKING 

@app.post("/check_bias")
def check_bias_endpoint(input: TextInput):
    """
    Enhanced bias and fact checking with percentage scores.
    Returns: factual_percentage, biased_percentage, analysis
    """
    try:
        result = check_bias_factual(input.text)
        return {"status": "success", **result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ENTITY EXTRACTION & GRAPH 

@app.post("/extract_entities")
def extract_entities_endpoint(input: TextInput):
    """
    Extract entities and store in semantic network graph.
    """
    try:
        entities = extract_entities(input.text)
        
        # Store in semantic graph for cross-referencing
        graph_id = store_entity_graph(entities, input.text[:100])
        
        return {
            "status": "success",
            "entities": entities,
            "graph_id": graph_id
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/entity_connections/{entity_name}")
def get_entity_connections_endpoint(entity_name: str):
    """
    Get cross-referenced connections for an entity from semantic graph.
    """
    try:
        connections = get_entity_connections(entity_name)
        return {
            "status": "success",
            "entity": entity_name,
            "connections": connections
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# CITATION GENERATION 

@app.post("/generate_citation")
def generate_citation_endpoint(input: CitationInput):
    """
    Auto-generate citations in APA, MLA, or Chicago format.
    Extracts metadata from URL if not provided.
    """
    try:
        citation = generate_citation(
            url=input.url,
            style=input.style.value,
            author=input.author,
            title=input.title,
            date=input.date
        )
        return {
            "status": "success",
            "style": input.style.value,
            "citation": citation
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# UPDATE DETECTION 

@app.post("/check_updates")
def check_updates_endpoint(input: UrlInput):
    """
    Check if article has been updated since original publication.
    Uses Last-Modified headers and metadata extraction.
    """
    try:
        updates = check_article_updates(input.url)
        return {"status": "success", **updates}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# SHARE FUNCTIONALITY 

@app.post("/share_summary")
def share_summary_endpoint(input: ShareInput):
    """
    Create shareable links/formats for summaries.
    Supports: Clipboard, WhatsApp, Email, Twitter, Facebook
    """
    try:
        result = create_shareable_summary(
            summary=input.summary,
            platform=input.platform.value,
            recipient=input.recipient
        )
        return {"status": "success", **result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# USER PREFERENCE LEARNING 

@app.post("/log_click")
def log_click_endpoint(input: ClickInput):
    """
    Log user interactions for reinforcement learning.
    Tracks clicks, reads, and source preferences.
    """
    try:
        log_preference(
            user_id=input.user_id,
            action=input.action,
            reward=input.reward,
            source_url=input.source_url
        )
        return {
            "status": "success",
            "message": "Preference logged successfully"
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/get_preferences")
def get_preferences_endpoint(input: PreferenceInput):
    """
    Get user's preferred sources based on reinforcement learning.
    Returns prioritized list of sources.
    """
    try:
        preferences = get_user_preferences(
            user_id=input.user_id,
            top_n=input.top_n
        )
        return {
            "status": "success",
            "user_id": input.user_id,
            "preferences": preferences
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# LEGACY ENDPOINTS 

@app.post("/fetch_url")
def fetch_url(input: UrlInput):
    """Legacy endpoint - fetch raw text from URL"""
    return {"text": fetch_text_from_url(input.url)}

@app.post("/detect_sentiment")
def detect_sentiment_endpoint(input: TextInput):
    """Sentiment analysis endpoint"""
    return detect_sentiment(input.text)

@app.get("/health")
def health_check():
    """Health check endpoint"""
    return {"status": "ok", "version": "1.0.0"}

# RUN 
if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)